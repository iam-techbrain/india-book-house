const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx');
const { Op } = require('sequelize');
const {
  sequelize,
  Item,
  School,
  Student,
  StudentItem,
  ItemStockLog,
  BookBundleItem,
  ItemType,
  ClassGrade,
  Subject,
  AuthorPublisher,
  Curriculum
} = require('../models');
const { sendSuccess, sendError } = require('../utils/response');
const { extractActorName, recordStockLog } = require('../utils/inventoryStock');
const { resolveItemStatus } = require('../utils/studentItemsHelper');

// Memory storage for Excel file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

// Helper to normalize class input to numeric classId and string classGrade
function parseClassInfo(input) {
  if (!input) return { classId: 1, classGrade: 'Class 1' };
  const num = parseInt(input.toString().replace(/[^0-9]/g, '')) || 1;
  return {
    classId: num,
    classGrade: `Class ${num}`
  };
}

// Resolve optional school assignment from ID, code, or name
async function resolveSchool(schoolInput) {
  if (schoolInput === undefined || schoolInput === null) return null;
  const raw = schoolInput.toString().trim();
  if (!raw || raw.toUpperCase() === 'ALL' || raw.toUpperCase() === 'GLOBAL' || raw.toUpperCase() === 'NONE') {
    return null;
  }
  const numId = Number(raw);
  if (!isNaN(numId) && numId > 0) {
    const byId = await School.findByPk(numId);
    if (byId) return byId;
  }
  const byCode = await School.findOne({ where: { code: raw.toUpperCase() } });
  if (byCode) return byCode;
  const byName = await School.findOne({ where: { name: raw } });
  return byName || null;
}

// Fetch inventory items with class, item_type, curriculum, school, date, and text filters
router.get('/', async (req, res) => {
  try {
    const { class_id, item_type, curriculum, school_id, start_date, end_date, search } = req.query;
    const andConditions = [];

    if (class_id !== undefined && class_id !== '') {
      const parsed = parseClassInfo(class_id);
      andConditions.push({
        [Op.or]: [
          { class_id: parsed.classId },
          { class_grade: parsed.classGrade }
        ]
      });
    }

    if (item_type && item_type.trim() !== '') {
      andConditions.push({ item_type: item_type.trim().toUpperCase() });
    }

    if (curriculum && curriculum.trim() !== '') {
      andConditions.push({ curriculum: curriculum.trim() });
    }

    if (school_id !== undefined && school_id !== '' && school_id !== 'ALL') {
      const cleanSchool = school_id.toString().trim().toUpperCase();
      if (cleanSchool === 'GLOBAL' || cleanSchool === 'NONE' || cleanSchool === '0') {
        andConditions.push({ school_id: null });
      } else {
        const parsedSchoolId = parseInt(school_id);
        if (!isNaN(parsedSchoolId)) {
          andConditions.push({ school_id: parsedSchoolId });
        }
      }
    }

    if (start_date && start_date.trim() !== '') {
      const start = new Date(`${start_date.trim()}T00:00:00.000`);
      if (!isNaN(start.getTime())) {
        andConditions.push({ createdAt: { [Op.gte]: start } });
      }
    }

    if (end_date && end_date.trim() !== '') {
      const end = new Date(`${end_date.trim()}T23:59:59.999`);
      if (!isNaN(end.getTime())) {
        andConditions.push({ createdAt: { [Op.lte]: end } });
      }
    }

    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      andConditions.push({
        [Op.or]: [
          { item_code: { [Op.like]: q } },
          { name: { [Op.like]: q } },
          { subject: { [Op.like]: q } },
          { author_publisher: { [Op.like]: q } },
          { curriculum: { [Op.like]: q } },
          { school_name: { [Op.like]: q } }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};

    const [items, allStudents, allStudentItems] = await Promise.all([
      Item.findAll({
        where: whereClause,
        order: [['class_id', 'ASC'], ['item_type', 'ASC'], ['id', 'ASC']]
      }),
      Student.findAll({ attributes: ['id', 'due_amount', 'payment_status'], raw: true }),
      StudentItem.findAll({ attributes: ['student_pk', 'school_id', 'item_code', 'qty', 'status'], raw: true })
    ]);

    const studentPaymentDueMap = new Map();
    for (const st of allStudents) {
      studentPaymentDueMap.set(st.id, (parseFloat(st.due_amount) || 0) > 0 || st.payment_status !== 'PAID');
    }

    // Aggregate sold and due quantities from student_items SQL table
    const soldBySchoolCode = {};
    const soldByGlobalCode = {};
    const dueBySchoolCode = {};
    const dueByGlobalCode = {};
    const payDueBySchoolCode = {};
    const payDueByGlobalCode = {};

    for (const entry of allStudentItems) {
      const code = (entry.item_code || '').toString().trim().toUpperCase();
      if (!code) continue;
      const qty = Math.max(1, parseInt(entry.qty) || 1);
      const sKey = `${entry.school_id}::${code}`;
      const st = resolveItemStatus(entry);
      const hasPaymentDue = studentPaymentDueMap.get(entry.student_pk) || false;

      if (st === 'ISSUED') {
        soldBySchoolCode[sKey] = (soldBySchoolCode[sKey] || 0) + qty;
        soldByGlobalCode[code] = (soldByGlobalCode[code] || 0) + qty;
        if (hasPaymentDue) {
          payDueBySchoolCode[sKey] = (payDueBySchoolCode[sKey] || 0) + qty;
          payDueByGlobalCode[code] = (payDueByGlobalCode[code] || 0) + qty;
        }
      } else if (st === 'PENDING') {
        dueBySchoolCode[sKey] = (dueBySchoolCode[sKey] || 0) + qty;
        dueByGlobalCode[code] = (dueByGlobalCode[code] || 0) + qty;
      }
    }

    const enrichedItems = items.map((it) => {
      const json = it.toJSON();
      const code = (json.item_code || '').toUpperCase();
      const sKey = `${json.school_id}::${code}`;
      const soldQty = json.school_id ? (soldBySchoolCode[sKey] || 0) : (soldByGlobalCode[code] || 0);
      const dueQty = json.school_id ? (dueBySchoolCode[sKey] || 0) : (dueByGlobalCode[code] || 0);
      const paymentDueQty = json.school_id ? (payDueBySchoolCode[sKey] || 0) : (payDueByGlobalCode[code] || 0);
      const remainingQty = parseInt(json.stock_qty) || 0;
      return {
        ...json,
        sold_qty: soldQty,
        due_qty: dueQty,
        payment_due_qty: paymentDueQty,
        remaining_qty: remainingQty,
        total_qty: remainingQty + soldQty
      };
    });

    const totalStock = enrichedItems.reduce((acc, it) => acc + it.remaining_qty, 0);
    const totalSold = enrichedItems.reduce((acc, it) => acc + it.sold_qty, 0);
    const totalDue = enrichedItems.reduce((acc, it) => acc + it.due_qty, 0);
    const totalValuation = enrichedItems.reduce((acc, it) => acc + (it.remaining_qty * (parseFloat(it.price) || 0)), 0);

    return sendSuccess(res, enrichedItems, 'Inventory items fetched successfully', 200, {
      total: enrichedItems.length,
      total_stock_units: totalStock,
      total_sold_units: totalSold,
      total_due_units: totalDue,
      total_units: totalStock + totalSold,
      total_inventory_valuation: totalValuation
    });
  } catch (error) {
    return sendError(res, 'Failed to fetch items', 500, error.message);
  }
});

// Download standardized Excel upload template (Main Warehouse items only, no school column)
router.get('/template', (req, res) => {
  try {
    const templateData = [
      {
        "Item Code": "BK-C1-01",
        "Item Name": "Marigold (English)",
        "Item Type": "BOOK",
        "Class ID": 1,
        "Subject": "English",
        "Author / Publisher": "NCERT",
        "Price": 65,
        "Stock Qty": 30,
        "Curriculum": "NCERT"
      },
      {
        "Item Code": "COPY-C1-01",
        "Item Name": "4-Line English Notebook (120 Pgs)",
        "Item Type": "COPY",
        "Class ID": 1,
        "Subject": "",
        "Author / Publisher": "Classmate",
        "Price": 40,
        "Stock Qty": 100,
        "Curriculum": "NCERT"
      },
      {
        "Item Code": "PEN-01",
        "Item Name": "Tri-Grip Blue Ball Pen Box (10 Pcs)",
        "Item Type": "PEN",
        "Class ID": 1,
        "Subject": "",
        "Author / Publisher": "Reynolds",
        "Price": 60,
        "Stock Qty": 80,
        "Curriculum": "NCERT"
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    ws['!cols'] = [
      { wch: 15 },
      { wch: 34 },
      { wch: 14 },
      { wch: 12 },
      { wch: 18 },
      { wch: 22 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Items Template");

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="India_Book_House_Items_Template.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return res.send(buffer);
  } catch (error) {
    return sendError(res, 'Failed to generate template', 500, error.message);
  }
});

// Fetch stock addition/movement history for a single inventory item
router.get('/:id/history', async (req, res) => {
  try {
    const item = await Item.findByPk(req.params.id);
    if (!item) {
      return sendError(res, 'Item not found', 404);
    }

    const logs = await ItemStockLog.findAll({
      where: { item_id: item.id },
      order: [['createdAt', 'DESC'], ['id', 'DESC']]
    });

    const totalAdded = logs.reduce((acc, l) => acc + (l.qty_change > 0 ? l.qty_change : 0), 0);
    const totalDeducted = logs.reduce((acc, l) => acc + (l.qty_change < 0 ? Math.abs(l.qty_change) : 0), 0);

    return sendSuccess(res, {
      item,
      summary: {
        total_added: totalAdded,
        total_deducted: totalDeducted,
        entries_count: logs.length
      },
      logs
    }, 'Item stock history fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch item stock history', 500, error.message);
  }
});

// Add additional stock units to an existing item and record history
router.post('/:id/add-stock', async (req, res) => {
  try {
    const item = await Item.findByPk(req.params.id);
    if (!item) {
      return sendError(res, 'Item not found', 404);
    }

    const addQty = parseInt(req.body.add_qty);
    if (isNaN(addQty) || addQty <= 0) {
      return sendError(res, 'Please enter a valid positive stock quantity to add', 400);
    }

    const previousStock = parseInt(item.stock_qty) || 0;
    const newStock = previousStock + addQty;
    const remarks = req.body.remarks ? req.body.remarks.toString().trim() : `Added +${addQty} units`;

    await item.update({ stock_qty: newStock });

    const logEntry = await recordStockLog({
      item,
      actionType: 'STOCK_ADDED',
      qtyChange: addQty,
      previousStock,
      newStock,
      performedBy: extractActorName(req),
      remarks
    });

    return sendSuccess(res, { item, log: logEntry }, `Added +${addQty} units to "${item.name}". New Stock: ${newStock}`, 200);
  } catch (error) {
    return sendError(res, 'Failed to add stock', 500, error.message);
  }
});

// Fetch single inventory item by ID
router.get('/:id', async (req, res) => {
  try {
    const item = await Item.findByPk(req.params.id);
    if (!item) {
      return sendError(res, 'Item not found', 404);
    }
    return sendSuccess(res, item, 'Item details fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch item details', 500, error.message);
  }
});

// Add new inventory item (Book, Copy, Pen or Kit)
router.post('/', async (req, res) => {
  try {
    const {
      item_code,
      name,
      title,
      item_type,
      class_id,
      class_grade,
      subject,
      curriculum,
      author_publisher,
      price,
      stock_qty,
      status,
      school_id
    } = req.body;

    const actualCode = (item_code || '').trim().toUpperCase();
    const actualName = (name || title || '').trim();

    if (!actualCode || !actualName) {
      return sendError(res, 'item_code and name (item title) are required', 400);
    }

    const classInfo = parseClassInfo(class_id || class_grade);

    // Check duplicate item code
    const existing = await Item.findOne({ where: { item_code: actualCode } });
    if (existing) {
      return sendError(res, `Item with code "${actualCode}" already exists (${existing.name})`, 409);
    }

    const targetSchool = await resolveSchool(school_id);

    const newItem = await Item.create({
      item_code: actualCode,
      name: actualName,
      item_type: item_type ? item_type.trim().toUpperCase() : 'BOOK',
      class_id: classInfo.classId,
      class_grade: classInfo.classGrade,
      subject: subject ? subject.trim() : null,
      curriculum: curriculum ? curriculum.trim() : 'NCERT',
      author_publisher: author_publisher ? author_publisher.trim() : null,
      price: parseFloat(price) >= 0 ? parseFloat(price) : 0,
      stock_qty: parseInt(stock_qty) >= 0 ? parseInt(stock_qty) : 0,
      status: status ? status.trim().toUpperCase() : 'ACTIVE',
      school_id: targetSchool ? targetSchool.id : null,
      school_name: targetSchool ? targetSchool.name : null
    });

    await recordStockLog({
      item: newItem,
      actionType: 'NEW_ITEM',
      qtyChange: newItem.stock_qty,
      previousStock: 0,
      newStock: newItem.stock_qty,
      performedBy: extractActorName(req),
      remarks: req.body.remarks || 'New book/item created with opening stock'
    });

    return sendSuccess(res, newItem, `${newItem.item_type} "${newItem.name}" added successfully to inventory`, 201);
  } catch (error) {
    return sendError(res, 'Failed to add item', 500, error.message);
  }
});

// Update inventory item details or stock
router.put('/:id', async (req, res) => {
  try {
    const item = await Item.findByPk(req.params.id);
    if (!item) {
      return sendError(res, 'Item not found', 404);
    }

    const {
      item_code,
      name,
      item_type,
      class_id,
      class_grade,
      subject,
      curriculum,
      author_publisher,
      price,
      stock_qty,
      status,
      school_id
    } = req.body;

    // Check duplicate code if changed
    if (item_code && item_code.trim().toUpperCase() !== item.item_code) {
      const codeCheck = await Item.findOne({ where: { item_code: item_code.trim().toUpperCase() } });
      if (codeCheck) {
        return sendError(res, `Item code "${item_code}" is already in use`, 409);
      }
    }

    const classInfo = (class_id || class_grade) ? parseClassInfo(class_id || class_grade) : null;

    let nextSchoolId = item.school_id;
    let nextSchoolName = item.school_name;
    if (school_id !== undefined) {
      const resolvedSchool = await resolveSchool(school_id);
      nextSchoolId = resolvedSchool ? resolvedSchool.id : null;
      nextSchoolName = resolvedSchool ? resolvedSchool.name : null;
    }

    const previousStock = parseInt(item.stock_qty) || 0;

    await item.update({
      item_code: item_code ? item_code.trim().toUpperCase() : item.item_code,
      name: name ? name.trim() : item.name,
      item_type: item_type ? item_type.trim().toUpperCase() : item.item_type,
      class_id: classInfo ? classInfo.classId : item.class_id,
      class_grade: classInfo ? classInfo.classGrade : item.class_grade,
      subject: subject !== undefined ? (subject ? subject.trim() : null) : item.subject,
      curriculum: curriculum !== undefined ? (curriculum ? curriculum.trim() : null) : item.curriculum,
      author_publisher: author_publisher !== undefined ? (author_publisher ? author_publisher.trim() : null) : item.author_publisher,
      price: price !== undefined ? parseFloat(price) : item.price,
      stock_qty: stock_qty !== undefined ? parseInt(stock_qty) : item.stock_qty,
      status: status ? status.trim().toUpperCase() : item.status,
      school_id: nextSchoolId,
      school_name: nextSchoolName
    });

    const updatedStock = parseInt(item.stock_qty) || 0;
    const stockDiff = updatedStock - previousStock;
    if (stockDiff !== 0) {
      await recordStockLog({
        item,
        actionType: stockDiff > 0 ? 'STOCK_ADDED' : 'STOCK_ADJUSTED',
        qtyChange: stockDiff,
        previousStock,
        newStock: updatedStock,
        performedBy: extractActorName(req),
        remarks: req.body.remarks || 'Updated via item edit'
      });
    }

    return sendSuccess(res, item, `Item "${item.name}" updated successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to update item', 500, error.message);
  }
});

// Delete inventory item by ID (blocked if included in any BookBundle)
router.delete('/:id', async (req, res) => {
  try {
    const item = await Item.findByPk(req.params.id);
    if (!item) {
      return sendError(res, 'Item not found', 404);
    }

    const bundleUsageCount = await BookBundleItem.count({
      where: {
        [Op.or]: [
          { item_id: item.id },
          { item_code: item.item_code }
        ]
      }
    });
    if (bundleUsageCount > 0) {
      return sendError(
        res,
        `DELETION BLOCKED: Cannot delete "${item.name}" (${item.item_code}) because it is included in ${bundleUsageCount} Book Bundle(s). Please delete those bundle(s) in Manage School > Bundles first.`,
        409,
        `Used in ${bundleUsageCount} book bundle(s)`
      );
    }

    const itemName = item.name;
    await ItemStockLog.destroy({ where: { item_id: item.id } });
    await item.destroy();

    return sendSuccess(res, null, `Item "${itemName}" deleted successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to delete item', 500, error.message);
  }
});

// Bulk upload and synchronize inventory items from Excel spreadsheet
router.post('/upload-excel', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return sendError(res, 'Please attach an Excel file with field name "file"', 400);
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

    if (!rawRows || rawRows.length === 0) {
      return sendError(res, 'The uploaded Excel sheet is empty', 400);
    }

    const [itemTypes, classes, subjects, publishers, curriculums] = await Promise.all([
      ItemType.findAll({ order: [['id', 'ASC']] }),
      ClassGrade.findAll({ order: [['id', 'ASC']] }),
      Subject.findAll({ order: [['name', 'ASC']] }),
      AuthorPublisher.findAll({ order: [['name', 'ASC']] }),
      Curriculum.findAll({ order: [['id', 'ASC']] })
    ]);

    const itemTypeMap = new Map();
    itemTypes.forEach((t) => itemTypeMap.set(t.name.trim().toUpperCase(), t));

    const subjectMap = new Map();
    subjects.forEach((s) => {
      subjectMap.set(s.name.trim().toLowerCase(), s);
      if (s.code) subjectMap.set(s.code.trim().toLowerCase(), s);
    });

    const publisherMap = new Map();
    publishers.forEach((p) => publisherMap.set(p.name.trim().toLowerCase(), p));

    const curriculumMap = new Map();
    curriculums.forEach((c) => curriculumMap.set(c.name.trim().toLowerCase(), c));

    const findMatchingClass = (rawVal) => {
      if (rawVal === undefined || rawVal === null) return null;
      const str = rawVal.toString().trim();
      if (!str) return null;
      const lower = str.toLowerCase();

      const byName = classes.find((c) => c.name.trim().toLowerCase() === lower);
      if (byName) return byName;

      const numericOnly = /^\d+$/.test(str) ? parseInt(str, 10) : null;
      if (numericOnly !== null) {
        return classes.find((c) => c.class_number === numericOnly || c.id === numericOnly) || null;
      }

      const classMatch = lower.match(/^class\s*[-:]?\s*(\d+)$/);
      if (classMatch) {
        const num = parseInt(classMatch[1], 10);
        return classes.find((c) => c.class_number === num || c.id === num) || null;
      }

      return null;
    };

    const errors = [];
    const preparedRows = [];
    const seenCodes = new Map();
    let totalNonEmptyRows = 0;

    rawRows.forEach((row, index) => {
      const rowNumber = index + 2;
      const norm = {};
      Object.entries(row).forEach(([k, v]) => {
        if (k !== undefined && k !== null) {
          norm[k.toString().trim().toLowerCase().replace(/[\s_/\-]+/g, '')] = v;
        }
      });

      const code = (norm.itemcode || norm.bookcode || row['Item Code'] || row['Book Code'] || '').toString().trim().toUpperCase();
      const name = (norm.itemname || norm.booktitle || norm.name || norm.title || row['Item Name'] || '').toString().trim();
      const rawType = (norm.itemtype || norm.type || row['Item Type'] || '').toString().trim();
      const rawClass = norm.classid ?? norm.class ?? norm.grade ?? row['Class ID'] ?? '';
      const rawSubject = (norm.subject || row['Subject'] || '').toString().trim();
      const rawCurriculum = (norm.curriculum || row['Curriculum'] || '').toString().trim();
      const rawAuthorPub = (norm.authorpublisher || norm.author || norm.publisher || row['Author / Publisher'] || '').toString().trim();
      const rawPrice = norm.price ?? row['Price'] ?? '';
      const rawStock = norm.stockqty ?? norm.stock ?? row['Stock Qty'] ?? '';

      const isBlankRow = !code && !name && !rawType && String(rawClass).trim() === '' && !rawSubject && !rawAuthorPub && String(rawPrice).trim() === '' && String(rawStock).trim() === '';
      if (isBlankRow) return;

      totalNonEmptyRows += 1;
      const rowErrors = [];

      const pushErr = (field, value, reason) => {
        rowErrors.push({
          row_number: rowNumber,
          item_code: code || '(missing)',
          item_name: name || '(missing)',
          field,
          value: value === undefined || value === null || String(value).trim() === '' ? '(empty)' : String(value).trim(),
          reason
        });
      };

      if (!code) {
        pushErr('Item Code', '', 'Item Code is required');
      } else if (seenCodes.has(code)) {
        pushErr('Item Code', code, `Duplicate Item Code in Excel (already used at row ${seenCodes.get(code)})`);
      } else {
        seenCodes.set(code, rowNumber);
      }

      if (!name) {
        pushErr('Item Name', '', 'Item Name is required');
      }

      // 1. Validate Item Type against ItemType Master
      let matchedType = null;
      if (!rawType) {
        pushErr('Item Type', '', 'Item Type is required and must match Master Item Types');
      } else {
        matchedType = itemTypeMap.get(rawType.toUpperCase()) || null;
        if (!matchedType) {
          pushErr('Item Type', rawType, `"${rawType}" does not exist in Master Item Types`);
        }
      }

      // 2. Validate Class ID against ClassGrade Master
      let matchedClass = null;
      if (rawClass === undefined || rawClass === null || String(rawClass).trim() === '') {
        pushErr('Class ID', '', 'Class ID is required and must match Master Classes');
      } else {
        matchedClass = findMatchingClass(rawClass);
        if (!matchedClass) {
          pushErr('Class ID', String(rawClass), `"${rawClass}" does not exist in Master Classes`);
        }
      }

      // 3. Validate Subject against Subject Master when provided
      let resolvedSubject = null;
      if (rawSubject) {
        const matchedSubject = subjectMap.get(rawSubject.toLowerCase()) || null;
        if (!matchedSubject) {
          pushErr('Subject', rawSubject, `"${rawSubject}" does not exist in Master Subjects`);
        } else {
          resolvedSubject = matchedSubject.name;
        }
      }

      // 4. Validate Author / Publisher against AuthorPublisher Master when provided
      let resolvedAuthorPub = null;
      if (rawAuthorPub) {
        const matchedPub = publisherMap.get(rawAuthorPub.toLowerCase()) || null;
        if (!matchedPub) {
          pushErr('Author / Publisher', rawAuthorPub, `"${rawAuthorPub}" does not exist in Master Authors / Publishers`);
        } else {
          resolvedAuthorPub = matchedPub.name;
        }
      }

      // Optional Curriculum check against Curriculum Master
      let resolvedCurriculum = curriculums[0]?.name || 'NCERT';
      if (rawCurriculum) {
        if (curriculumMap.size > 0) {
          const matchedCurr = curriculumMap.get(rawCurriculum.toLowerCase()) || null;
          if (!matchedCurr) {
            pushErr('Curriculum', rawCurriculum, `"${rawCurriculum}" does not exist in Master Curriculums`);
          } else {
            resolvedCurriculum = matchedCurr.name;
          }
        } else {
          resolvedCurriculum = rawCurriculum;
        }
      }

      const parsedPrice = String(rawPrice).trim() === '' ? 0 : Number(rawPrice);
      if (isNaN(parsedPrice) || parsedPrice < 0) {
        pushErr('Price', String(rawPrice), 'Price must be a valid non-negative number');
      }

      const parsedStock = String(rawStock).trim() === '' ? 0 : parseInt(rawStock, 10);
      if (isNaN(parsedStock) || parsedStock < 0) {
        pushErr('Stock Qty', String(rawStock), 'Stock Qty must be a valid non-negative integer');
      }

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
      } else {
        preparedRows.push({
          code,
          name,
          item_type: matchedType.name,
          class_id: matchedClass.id,
          class_grade: matchedClass.name,
          subject: resolvedSubject,
          curriculum: resolvedCurriculum,
          author_publisher: resolvedAuthorPub,
          price: parsedPrice,
          stock_qty: parsedStock
        });
      }
    });

    if (totalNonEmptyRows === 0) {
      return sendError(res, 'The uploaded Excel sheet has no data rows', 400);
    }

    const MAX_EXCEL_ROWS = 500;
    if (totalNonEmptyRows > MAX_EXCEL_ROWS) {
      return sendError(
        res,
        `Excel upload blocked: Maximum ${MAX_EXCEL_ROWS} rows allowed per upload (this sheet has ${totalNonEmptyRows} rows). Please split the sheet into batches of ${MAX_EXCEL_ROWS} rows and try again.`,
        400,
        `Row limit exceeded (${totalNonEmptyRows} > ${MAX_EXCEL_ROWS})`,
        {
          uploaded: false,
          total_rows: totalNonEmptyRows,
          max_rows: MAX_EXCEL_ROWS,
          valid_count: 0,
          error_count: 1,
          errors: [
            {
              row_number: MAX_EXCEL_ROWS + 1,
              item_code: 'LIMIT',
              item_name: 'Batch Row Limit',
              field: 'Sheet Rows',
              value: `${totalNonEmptyRows} rows`,
              reason: `Maximum ${MAX_EXCEL_ROWS} rows allowed per Excel upload`
            }
          ]
        }
      );
    }

    if (errors.length > 0) {
      const detailLines = errors
        .slice(0, 8)
        .map((e) => `Row #${e.row_number} (${e.item_code}) -> ${e.field}: "${e.value}" (${e.reason})`);
      const extraNote = errors.length > 8 ? `\n...and ${errors.length - 8} more error(s)` : '';
      const detailedMessage = `Excel upload blocked (${errors.length} error(s) found, 0 saved):\n${detailLines.join('\n')}${extraNote}`;

      return sendError(
        res,
        detailedMessage,
        400,
        'Master data mismatch found in Excel sheet',
        {
          uploaded: false,
          total_rows: totalNonEmptyRows,
          valid_count: preparedRows.length,
          error_count: errors.length,
          errors,
          masters_reference: {
            item_types: itemTypes.map((t) => t.name),
            classes: classes.map((c) => `${c.name} (ID: ${c.class_number ?? c.id})`),
            subjects: subjects.map((s) => s.name),
            authors_publishers: publishers.map((p) => p.name)
          }
        }
      );
    }

    const actorName = extractActorName(req);
    let inserted = 0;
    let updated = 0;

    await sequelize.transaction(async (transaction) => {
      for (const itemRow of preparedRows) {
        const existing = await Item.findOne({ where: { item_code: itemRow.code }, transaction });
        if (existing) {
          const prevStock = parseInt(existing.stock_qty) || 0;
          await existing.update({
            name: itemRow.name,
            item_type: itemRow.item_type,
            class_id: itemRow.class_id,
            class_grade: itemRow.class_grade,
            subject: itemRow.subject !== null ? itemRow.subject : existing.subject,
            curriculum: itemRow.curriculum || existing.curriculum || 'NCERT',
            author_publisher: itemRow.author_publisher !== null ? itemRow.author_publisher : existing.author_publisher,
            price: itemRow.price,
            stock_qty: itemRow.stock_qty
          }, { transaction });
          if (itemRow.stock_qty !== prevStock) {
            await ItemStockLog.create({
              item_id: existing.id,
              item_code: existing.item_code,
              item_name: existing.name,
              action_type: 'EXCEL_UPLOAD',
              qty_change: itemRow.stock_qty - prevStock,
              previous_stock: prevStock,
              new_stock: itemRow.stock_qty,
              performed_by: actorName,
              remarks: 'Stock updated via Excel bulk upload'
            }, { transaction });
          }
          updated++;
        } else {
          const createdItem = await Item.create({
            item_code: itemRow.code,
            name: itemRow.name,
            item_type: itemRow.item_type,
            class_id: itemRow.class_id,
            class_grade: itemRow.class_grade,
            subject: itemRow.subject,
            curriculum: itemRow.curriculum || 'NCERT',
            author_publisher: itemRow.author_publisher,
            price: itemRow.price,
            stock_qty: itemRow.stock_qty,
            school_id: null,
            school_name: null
          }, { transaction });
          await ItemStockLog.create({
            item_id: createdItem.id,
            item_code: createdItem.item_code,
            item_name: createdItem.name,
            action_type: 'EXCEL_UPLOAD',
            qty_change: itemRow.stock_qty,
            previous_stock: 0,
            new_stock: itemRow.stock_qty,
            performed_by: actorName,
            remarks: 'Item added via Excel bulk upload'
          }, { transaction });
          inserted++;
        }
      }
    });

    return sendSuccess(res, {
      uploaded: true,
      total_rows: totalNonEmptyRows,
      valid_count: preparedRows.length,
      inserted_count: inserted,
      updated_count: updated,
      errors: []
    }, `Items Excel processed: ${inserted} added, ${updated} updated.`, 200);
  } catch (error) {
    return sendError(res, 'Failed to process Excel file', 500, error.message);
  }
});

module.exports = router;
