const express = require('express');
const router = express.Router();
const multer = require('multer');
const XLSX = require('xlsx');
const { Op } = require('sequelize');
const {
  Student,
  StudentItem,
  Item,
  School,
  ClassGrade,
  BookBundle,
  BookBundleItem,
  BookBundleLog
} = require('../models');
const { sendSuccess, sendError } = require('../utils/response');
const { syncStockDelta, extractActorName } = require('../utils/inventoryStock');
const { applyBundleToStudentRecord } = require('./bundles');
const {
  resolveItemStatus,
  normalizeChecklistWithStatus,
  summarizeChecklistStatuses,
  getStudentItemsMap,
  replaceStudentItemsRows,
  getBundleItemsMap,
  syncBundlePerItemDelta
} = require('../utils/studentItemsHelper');

// Memory storage for Excel file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

// Helper to convert class input to numeric class ID and name
function parseClass(input) {
  if (!input) return { id: 1, name: 'Class 1' };
  const num = parseInt(input.toString().replace(/[^0-9]/g, '')) || 1;
  return { id: num, name: `Class ${num}` };
}

// Helper to convert section input to numeric ID and letter
function parseSection(input) {
  if (!input) return { id: 1, letter: 'A' };
  const str = input.toString().trim().toUpperCase();
  if (str === 'A' || str === '1') return { id: 1, letter: 'A' };
  if (str === 'B' || str === '2') return { id: 2, letter: 'B' };
  if (str === 'C' || str === '3') return { id: 3, letter: 'C' };
  if (str === 'D' || str === '4') return { id: 4, letter: 'D' };
  return { id: 1, letter: str };
}

// Download standardized student roster upload template
router.get('/template', (req, res) => {
  try {
    const templateData = [
      {
        "Student ID": "DPS-C1-001",
        "Student Name": "Aarav Sharma",
        "Father Name": "Rajesh Sharma",
        "Class": 1,
        "Section": "A",
        "Email": "aarav@example.com",
        "Auto Check All Books": "NO"
      },
      {
        "Student ID": "DPS-C1-002",
        "Student Name": "Diya Patel",
        "Father Name": "Suresh Patel",
        "Class": 1,
        "Section": "A",
        "Email": "diya@example.com",
        "Auto Check All Books": "NO"
      },
      {
        "Student ID": "DPS-C2-001",
        "Student Name": "Rohan Gupta",
        "Father Name": "Anil Gupta",
        "Class": 2,
        "Section": "B",
        "Email": "rohan@example.com",
        "Auto Check All Books": "YES"
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    ws['!cols'] = [
      { wch: 18 },
      { wch: 25 },
      { wch: 25 },
      { wch: 10 },
      { wch: 10 },
      { wch: 25 },
      { wch: 22 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Student Roster Template");

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="India_Book_House_Student_Roster_Template.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return res.send(buffer);
  } catch (error) {
    return sendError(res, 'Failed to generate student roster template', 500, error.message);
  }
});

// Bulk upload and enroll students for a school from Excel spreadsheet
router.post('/upload-excel', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return sendError(res, 'Please attach an Excel file with field name "file"', 400);
    }

    if (!req.body.school_id) {
      return sendError(res, 'Please select a valid school. No school selected.', 400);
    }

    const schoolId = parseInt(req.body.school_id);
    if (isNaN(schoolId)) {
      return sendError(res, 'Invalid school ID provided.', 400);
    }

    const school = await School.findByPk(schoolId);
    if (!school) {
      return sendError(res, `School #${schoolId} not found. Please register or select an active school.`, 404);
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

    if (!rawRows || rawRows.length === 0) {
      return sendError(res, 'The uploaded Excel sheet is empty', 400);
    }

    const nonEmptyRows = rawRows.filter((row) =>
      Object.values(row || {}).some((val) => val !== undefined && val !== null && String(val).trim() !== '')
    );

    const MAX_EXCEL_ROWS = 500;
    if (nonEmptyRows.length > MAX_EXCEL_ROWS) {
      return sendError(
        res,
        `Excel upload blocked: Maximum ${MAX_EXCEL_ROWS} student rows allowed per upload (this sheet has ${nonEmptyRows.length} rows). Please split the file into batches of ${MAX_EXCEL_ROWS} rows and try again.`,
        400,
        `Row limit exceeded (${nonEmptyRows.length} > ${MAX_EXCEL_ROWS})`
      );
    }

    const classesMaster = await ClassGrade.findAll({ order: [['id', 'ASC']] });

    const findMatchingClass = (rawVal) => {
      if (rawVal === undefined || rawVal === null) return null;
      const str = rawVal.toString().trim();
      if (!str) return null;
      const lower = str.toLowerCase();

      const byName = classesMaster.find((c) => c.name.trim().toLowerCase() === lower);
      if (byName) return byName;

      const numericOnly = /^\d+$/.test(str) ? parseInt(str, 10) : null;
      if (numericOnly !== null) {
        return classesMaster.find((c) => c.class_number === numericOnly || c.id === numericOnly) || null;
      }

      const classMatch = lower.match(/^(?:class|std|standard|grade)?\s*[-:]?\s*(\d+)\s*(?:st|nd|rd|th)?$/);
      if (classMatch) {
        const num = parseInt(classMatch[1], 10);
        return classesMaster.find((c) => c.class_number === num || c.id === num) || null;
      }

      return null;
    };

    const errors = [];
    const preparedRows = [];
    const seenStudentIds = new Map();

    rawRows.forEach((rawRow, idx) => {
      const rowNumber = idx + 2;
      const hasAnyValue = Object.values(rawRow || {}).some((val) => val !== undefined && val !== null && String(val).trim() !== '');
      if (!hasAnyValue) return;

      // Build normalized key map for ultra-flexible column matching
      const norm = {};
      for (const [k, v] of Object.entries(rawRow)) {
        if (k !== undefined && k !== null) {
          norm[k.toString().trim().toLowerCase().replace(/[\s_\-]+/g, '')] = v;
        }
      }

      const studentId = (
        norm['studentid'] || norm['rollno'] || norm['rollnumber'] ||
        norm['id'] || norm['admissionno'] || norm['enrollmentno'] ||
        rawRow['Student ID'] || rawRow['Roll No'] || rawRow['ID'] || ''
      ).toString().trim();

      const studentName = (
        norm['studentname'] || norm['name'] || norm['fullname'] ||
        norm['candidate'] || norm['candidatename'] ||
        rawRow['Student Name'] || rawRow['Name'] || ''
      ).toString().trim();

      const fatherName = (
        norm['fathername'] || norm['father'] || norm['fathersname'] ||
        norm['parent'] || norm['guardian'] || rawRow['Father Name'] || ''
      ).toString().trim();

      const rawClass = norm['class'] ?? norm['classid'] ?? norm['grade'] ?? norm['standard'] ?? rawRow['Class'] ?? '';
      const rawSection = norm['section'] || norm['sec'] || rawRow['Section'] || 'A';
      const sectionInfo = parseSection(rawSection);

      const email = (norm['email'] || norm['emailid'] || norm['mail'] || rawRow['Email'] || '').toString().trim();
      const autoCheckStr = (norm['autocheckallbooks'] || norm['autocheckall'] || norm['autocheck'] || rawRow['Auto Check All Books'] || '').toString().trim().toUpperCase();
      const autoCheckAll = autoCheckStr === 'YES' || autoCheckStr === 'TRUE' || autoCheckStr === '1';

      const rowErrors = [];
      const pushErr = (field, value, reason) => {
        rowErrors.push({
          row_number: rowNumber,
          student_id: studentId || '(missing)',
          student_name: studentName || '(missing)',
          field,
          value: value === undefined || value === null || String(value).trim() === '' ? '(empty)' : String(value).trim(),
          reason
        });
      };

      if (!studentId) {
        pushErr('Student ID', '', 'Student ID is required');
      } else if (seenStudentIds.has(studentId.toUpperCase())) {
        pushErr('Student ID', studentId, `Duplicate Student ID in Excel (already used at row ${seenStudentIds.get(studentId.toUpperCase())})`);
      } else {
        seenStudentIds.set(studentId.toUpperCase(), rowNumber);
      }

      if (!studentName) {
        pushErr('Student Name', '', 'Student Name is required');
      }

      let matchedClass = null;
      if (rawClass === undefined || rawClass === null || String(rawClass).trim() === '') {
        pushErr('Class', '', 'Class is required and must match Master Classes');
      } else {
        matchedClass = findMatchingClass(rawClass);
        if (!matchedClass) {
          pushErr('Class', String(rawClass), `"${rawClass}" does not exist in Master Classes`);
        }
      }

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
      } else {
        preparedRows.push({
          studentId,
          studentName,
          fatherName,
          classInfo: { id: matchedClass.id, name: matchedClass.name },
          sectionInfo,
          email,
          autoCheckAll
        });
      }
    });

    if (errors.length > 0) {
      const detailLines = errors
        .slice(0, 8)
        .map((e) => `Row #${e.row_number} (${e.student_id}) -> ${e.field}: "${e.value}" (${e.reason})`);
      const extraNote = errors.length > 8 ? `\n...and ${errors.length - 8} more error(s)` : '';
      return sendError(
        res,
        `Student upload blocked (${errors.length} error(s) found, 0 saved):\n${detailLines.join('\n')}${extraNote}`,
        400,
        'Class validation failed in Student Excel sheet',
        {
          uploaded: false,
          total_rows: nonEmptyRows.length,
          valid_count: preparedRows.length,
          error_count: errors.length,
          errors,
          allowed_classes: classesMaster.map((c) => `${c.name} (ID: ${c.class_number ?? c.id})`)
        }
      );
    }

    let inserted = 0;
    let updated = 0;

    for (const rowEntry of preparedRows) {
      const { studentId, studentName, fatherName, classInfo, sectionInfo, email, autoCheckAll } = rowEntry;

      // Auto-fetch inventory items for this student's class (school-specific + global items)
      const classItems = await Item.findAll({
        where: {
          [Op.and]: [
            {
              [Op.or]: [
                { class_id: classInfo.id },
                { class_grade: classInfo.name }
              ]
            },
            {
              [Op.or]: [
                { school_id: school.id },
                { school_id: null }
              ]
            }
          ]
        },
        order: [['item_type', 'ASC'], ['id', 'ASC']]
      });

      const packageItems = classItems.map((it) => {
        const effectiveStock = parseInt(it.stock_qty) || 0;
        const inStock = effectiveStock > 0;
        const isPurchased = autoCheckAll && inStock;
        const itemPrice = parseFloat(it.price) || 0;

        return {
          item_id: it.id,
          code: it.item_code,
          name: it.name,
          item_type: it.item_type,
          subject: it.subject || '-',
          price: itemPrice,
          qty: 1,
          stock_qty: effectiveStock,
          purchased: isPurchased,
          status: isPurchased ? 'YES' : (inStock ? 'NO' : 'OUT_OF_STOCK'),
          reason: inStock ? (isPurchased ? 'Purchased' : 'Pending Selection') : 'Out of stock in library',
          subtotal: isPurchased ? itemPrice : 0
        };
      });

      const calculatedTotal = packageItems.reduce((acc, it) => acc + (parseFloat(it.subtotal) || 0), 0);
      const paymentStatus = (calculatedTotal === 0 && autoCheckAll) ? 'UNPAID' : (autoCheckAll && calculatedTotal > 0 ? 'PAID' : 'UNPAID');

      const existing = await Student.findOne({
        where: {
          school_id: school.id,
          student_id: studentId
        }
      });

      const studentData = {
        entry_date: new Date().toISOString().split('T')[0],
        school_id: school.id,
        school_name: school.name,
        class_id: classInfo.id,
        class_grade: classInfo.name,
        section_id: sectionInfo.id,
        section: sectionInfo.letter,
        student_id: studentId,
        student_name: studentName,
        father_name: fatherName || null,
        email: email || null,
        total_payment: calculatedTotal,
        concession: 0,
        concession_reason: null,
        net_payable: calculatedTotal,
        paid_amount: autoCheckAll ? calculatedTotal : 0,
        due_amount: autoCheckAll ? 0 : calculatedTotal,
        payment_status: paymentStatus
      };

      let oldItems = [];
      if (existing) {
        const existingMap = await getStudentItemsMap([existing.id]);
        oldItems = existingMap.get(existing.id) || [];
      }
      const normalizedPkg = normalizeChecklistWithStatus(packageItems);

      let savedStudent = existing;
      if (existing) {
        await existing.update(studentData);
        updated++;
      } else {
        savedStudent = await Student.create(studentData);
        inserted++;
      }

      const actorName = extractActorName(req);
      await replaceStudentItemsRows(savedStudent, normalizedPkg, { actorName });

      await syncStockDelta(school.id, oldItems, normalizedPkg, {
        performedBy: actorName,
        skipBundleSource: Boolean(savedStudent.bundle_id),
        remarks: `Excel roster upload: ${studentName} (${studentId})`
      });
      if (savedStudent.bundle_id) {
        await syncBundlePerItemDelta(savedStudent.bundle_id, oldItems, normalizedPkg);
      }
    }

    if (inserted === 0 && updated === 0) {
      return sendError(res, `No valid student records found (${nonEmptyRows.length} rows read). Please ensure Excel sheet has columns "Student ID", "Student Name", and valid "Class".`, 400);
    }

    return sendSuccess(res, {
      school_id: school.id,
      school_name: school.name,
      total_rows: nonEmptyRows.length,
      inserted_count: inserted,
      updated_count: updated
    }, `Students roster uploaded for ${school.name}: ${inserted} added, ${updated} updated.`, 200);
  } catch (error) {
    console.error('[Student Upload Excel Error]:', error);
    return sendError(res, `Failed to process student Excel file: ${error.message}`, 500, error.message);
  }
});

// Fetch class-section roster filtered strictly by school_id, class_id, and section_id
router.get('/', async (req, res) => {
  try {
    const { school_id, class_id, section_id, payment_status, search } = req.query;
    const whereClause = {};

    // Filter by numeric school ID
    let schoolObj = null;
    if (school_id !== undefined && school_id !== '') {
      const parsedSchoolId = parseInt(school_id);
      if (!isNaN(parsedSchoolId)) {
        whereClause.school_id = parsedSchoolId;
        schoolObj = await School.findByPk(parsedSchoolId);
      }
    }

    // Filter by numeric class ID
    const classInfo = class_id !== undefined && class_id !== '' ? parseClass(class_id) : parseClass(1);
    whereClause[Op.or] = [
      { class_id: classInfo.id },
      { class_grade: classInfo.name }
    ];

    // Filter by numeric section ID
    if (section_id !== undefined && section_id !== '') {
      const sectionInfo = parseSection(section_id);
      whereClause.section = sectionInfo.letter;
    }

    // Optional payment status filter
    if (payment_status && payment_status.trim() !== '') {
      whereClause.payment_status = payment_status.trim().toUpperCase();
    }

    // Optional text search by student name, student ID, or father name
    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      whereClause[Op.and] = [
        {
          [Op.or]: [
            { student_name: { [Op.like]: q } },
            { student_id: { [Op.like]: q } },
            { father_name: { [Op.like]: q } }
          ]
        }
      ];
    }

    // Auto-fetch all curriculum items (Books, Copies, Pens) mapped for this class and school
    const itemAndConditions = [
      {
        [Op.or]: [
          { class_id: classInfo.id },
          { class_grade: classInfo.name }
        ]
      }
    ];
    if (schoolObj) {
      itemAndConditions.push({
        [Op.or]: [
          { school_id: schoolObj.id },
          { school_id: null }
        ]
      });
    }

    const classItems = await Item.findAll({
      where: { [Op.and]: itemAndConditions },
      order: [['item_type', 'ASC'], ['id', 'ASC']]
    });

    const masterItemList = classItems.map((it) => {
      const effectiveStock = parseInt(it.stock_qty) || 0;
      return {
        item_code: it.item_code,
        name: it.name,
        item_type: it.item_type,
        subject: it.subject || '-',
        author_publisher: it.author_publisher || 'NCERT',
        price: parseFloat(it.price) || 0,
        stock_qty: effectiveStock,
        is_in_stock: effectiveStock > 0
      };
    });

    const packageCostPerStudent = masterItemList.reduce((sum, it) => sum + it.price, 0);

    // Query enrolled students matching filter
    const students = await Student.findAll({
      where: whereClause,
      order: [['section_id', 'ASC'], ['student_name', 'ASC']]
    });

    // Calculate section-wide financial statistics
    let grandTotalPayment = 0;
    let grandConcession = 0;
    let grandNetPayable = 0;
    let grandPaidAmount = 0;
    let grandDueAmount = 0;

    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;

    const bundleWhere = { class_id: classInfo.id, status: 'ACTIVE' };
    if (schoolObj) bundleWhere.school_id = schoolObj.id;
    const rawBundles = await BookBundle.findAll({
      where: bundleWhere,
      order: [['id', 'DESC']]
    });
    const [bundleItemsMap, studentItemsMap] = await Promise.all([
      getBundleItemsMap(rawBundles.map((b) => b.id)),
      getStudentItemsMap(students.map((s) => s.id))
    ]);

    const availableBundles = rawBundles.map((b) => {
      const childItems = bundleItemsMap.get(b.id) || [];
      return {
        ...b.toJSON(),
        items: childItems,
        items_json: childItems
      };
    });

    // Build Bundle item code set for active class bundle so items clearly separate into BUNDLE vs OTHER
    const primaryBundle = availableBundles[0] || null;
    const primaryBundleCodes = new Set(
      (primaryBundle?.items_json || []).map((b) => (b.item_code || b.code || '').toString().trim().toUpperCase()).filter(Boolean)
    );

    const studentList = students.map((s) => {
      grandTotalPayment += (parseFloat(s.total_payment) || 0);
      grandConcession += (parseFloat(s.concession) || 0);
      grandNetPayable += (parseFloat(s.net_payable) || 0);
      grandPaidAmount += (parseFloat(s.paid_amount) || 0);
      grandDueAmount += (parseFloat(s.due_amount) || 0);

      if (s.payment_status === 'PAID') paidCount++;
      else if (s.payment_status === 'PARTIAL') partialCount++;
      else unpaidCount++;

      let rawItems = studentItemsMap.get(s.id) || [];
      if (rawItems.length === 0) {
        rawItems = masterItemList.map((it) => ({
          code: it.item_code,
          name: it.name,
          item_type: it.item_type,
          subject: it.subject,
          price: it.price,
          qty: 1,
          stock_qty: it.stock_qty,
          purchased: false,
          item_status: 'PENDING',
          status: it.is_in_stock ? 'NO' : 'OUT_OF_STOCK',
          reason: it.is_in_stock ? 'Pending Delivery' : 'Out of Stock',
          subtotal: 0
        }));
      }

      const items = normalizeChecklistWithStatus(
        rawItems,
        primaryBundleCodes,
        s.bundle_id ? { id: s.bundle_id, bundle_code: s.bundle_code } : primaryBundle
      );
      const statusCounts = summarizeChecklistStatuses(items);
      const outOfStockItems = items.filter((it) => it.status === 'OUT_OF_STOCK');

      return {
        id: s.id,
        entry_date: s.entry_date,
        school_id: s.school_id,
        school_name: s.school_name,
        class_id: s.class_id,
        class_grade: s.class_grade,
        section_id: s.section_id,
        section: s.section,
        bundle_id: s.bundle_id || null,
        bundle_code: s.bundle_code || null,
        bundle_name: s.bundle_name || null,
        student_id: s.student_id,
        student_name: s.student_name,
        father_name: s.father_name,
        email: s.email,
        total_items_count: items.length,
        purchased_items_count: statusCounts.issued_count,
        issued_items_count: statusCounts.issued_count,
        pending_items_count: statusCounts.pending_count,
        declined_items_count: statusCounts.declined_count,
        status_counts: statusCounts,
        out_of_stock_count: outOfStockItems.length,
        total_payment: parseFloat(s.total_payment) || 0,
        concession: parseFloat(s.concession) || 0,
        concession_reason: s.concession_reason,
        net_payable: parseFloat(s.net_payable) || 0,
        paid_amount: parseFloat(s.paid_amount) || 0,
        due_amount: parseFloat(s.due_amount) || 0,
        payment_status: s.payment_status,
        delivery_status: s.delivery_status,
        remarks: s.remarks,
        items_checklist: items
      };
    });

    return sendSuccess(res, {
      filters_applied: {
        school_id: school_id !== undefined ? parseInt(school_id) : 'All',
        class_id: classInfo.id,
        class_name: classInfo.name,
        section_id: section_id !== undefined ? parseSection(section_id).id : 'All',
        section_name: section_id !== undefined ? parseSection(section_id).letter : 'All',
        payment_status: payment_status ? payment_status.toUpperCase() : 'All'
      },
      class_curriculum: {
        curriculum: schoolObj ? schoolObj.curriculum : 'NCERT',
        class_id: classInfo.id,
        class_name: classInfo.name,
        total_package_items_count: masterItemList.length,
        full_package_cost_per_student: packageCostPerStudent,
        master_items: masterItemList,
        available_bundles: availableBundles
      },
      section_financial_summary: {
        total_students_in_roster: studentList.length,
        grand_total_payment: grandTotalPayment,
        grand_concession_given: grandConcession,
        grand_net_payable: grandNetPayable,
        grand_paid_collected: grandPaidAmount,
        grand_due_balance: grandDueAmount,
        collection_rate: grandNetPayable > 0 ? `${Math.round((grandPaidAmount / grandNetPayable) * 100)}%` : '0%',
        status_breakdown: {
          paid_students: paidCount,
          partial_students: partialCount,
          unpaid_students: unpaidCount
        }
      },
      students: studentList
    }, 'Class section roster fetched successfully', 200, {
      total: studentList.length
    });
  } catch (error) {
    return sendError(res, 'Failed to fetch class section roster', 500, error.message);
  }
});

// Register student in a class section with auto-populated NCERT kit
router.post('/', async (req, res) => {
  try {
    const {
      entry_date,
      school_id,
      school_name,
      class_id,
      class_grade,
      section_id,
      section,
      student_id,
      student_name,
      name,
      father_name,
      email,
      auto_check_all,
      bundle_id,
      item_statuses,
      concession,
      concession_reason,
      paid_amount,
      remarks
    } = req.body;

    const actualName = (student_name || name || '').trim();
    const actualStudentId = (student_id || '').trim();

    if (!actualStudentId || !actualName) {
      return sendError(res, 'student_id and student_name are required', 400);
    }

    const parsedSchoolId = parseInt(school_id) || 1;
    const classInfo = parseClass(class_id || class_grade);
    const sectionInfo = parseSection(section_id || section);

    // Fetch school name if not provided in payload
    let actualSchoolName = school_name;
    if (!actualSchoolName) {
      const sch = await School.findByPk(parsedSchoolId);
      actualSchoolName = sch ? sch.name : 'TGS Public School';
    }

    // Auto-fetch curriculum items for this class and school (school-specific + global)
    const classItems = await Item.findAll({
      where: {
        [Op.and]: [
          {
            [Op.or]: [
              { class_id: classInfo.id },
              { class_grade: classInfo.name }
            ]
          },
          {
            [Op.or]: [
              { school_id: parsedSchoolId },
              { school_id: null }
            ]
          }
        ]
      },
      order: [['item_type', 'ASC'], ['id', 'ASC']]
    });

    const isDefaultChecked = auto_check_all === true;
    const packageItems = classItems.map((it) => {
      const effectiveStock = parseInt(it.stock_qty) || 0;
      const inStock = effectiveStock > 0;
      const isPurchased = isDefaultChecked && inStock;
      const itemPrice = parseFloat(it.price) || 0;

      return {
        item_id: it.id,
        code: it.item_code,
        name: it.name,
        item_type: it.item_type,
        subject: it.subject || '-',
        price: itemPrice,
        qty: 1,
        stock_qty: effectiveStock,
        purchased: isPurchased,
        status: isPurchased ? 'YES' : (inStock ? 'NO' : 'OUT_OF_STOCK'),
        reason: inStock ? (isPurchased ? 'Purchased' : 'Pending Selection') : 'Out of stock in library',
        subtotal: isPurchased ? itemPrice : 0
      };
    });

    const calculatedTotal = packageItems.reduce((acc, it) => acc + (parseFloat(it.subtotal) || 0), 0);
    const parsedConcession = Math.max(0, parseFloat(concession) || 0);
    const calculatedNet = Math.max(0, calculatedTotal - parsedConcession);
    const parsedPaid = Math.max(0, parseFloat(paid_amount) || 0);
    const calculatedDue = Math.max(0, calculatedNet - parsedPaid);

    let paymentStatus = 'UNPAID';
    if (calculatedDue === 0 && calculatedNet > 0) paymentStatus = 'PAID';
    else if (parsedPaid > 0 && calculatedDue > 0) paymentStatus = 'PARTIAL';

    // Upsert student record
    let student = await Student.findOne({
      where: {
        school_id: parsedSchoolId,
        student_id: actualStudentId
      }
    });

    const studentData = {
      entry_date: entry_date || new Date().toISOString().split('T')[0],
      school_id: parsedSchoolId,
      school_name: actualSchoolName,
      class_id: classInfo.id,
      class_grade: classInfo.name,
      section_id: sectionInfo.id,
      section: sectionInfo.letter,
      student_id: actualStudentId,
      student_name: actualName,
      father_name: father_name ? father_name.trim() : null,
      email: email ? email.trim() : null,
      total_payment: calculatedTotal,
      concession: parsedConcession,
      concession_reason: concession_reason ? concession_reason.trim() : null,
      net_payable: calculatedNet,
      paid_amount: parsedPaid,
      due_amount: calculatedDue,
      payment_status: paymentStatus,
      remarks: remarks ? remarks.trim() : null
    };

    let oldItems = [];
    if (student) {
      const existingMap = await getStudentItemsMap([student.id]);
      oldItems = existingMap.get(student.id) || [];
    }
    const normalizedRegItems = normalizeChecklistWithStatus(packageItems);

    if (student) {
      await student.update(studentData);
    } else {
      student = await Student.create(studentData);
    }

    const actorName = extractActorName(req);
    await replaceStudentItemsRows(student, normalizedRegItems, { actorName });

    await syncStockDelta(parsedSchoolId, oldItems, normalizedRegItems, {
      performedBy: actorName,
      remarks: `Student registration: ${actualName} (${actualStudentId})`
    });

    if (bundle_id) {
      const bundle = await BookBundle.findByPk(parseInt(bundle_id));
      if (bundle && Number(bundle.school_id) === parsedSchoolId && Number(bundle.class_id) === classInfo.id) {
        await applyBundleToStudentRecord({
          bundle,
          student,
          actorName,
          itemStatuses: item_statuses || null
        });
      }
    }

    const finalMap = await getStudentItemsMap([student.id]);
    return sendSuccess(
      res,
      { ...student.toJSON(), items_checklist: finalMap.get(student.id) || [] },
      `Student registered in Class ${classInfo.id} Section ${sectionInfo.letter}`,
      201
    );
  } catch (error) {
    return sendError(res, 'Failed to save student', 500, error.message);
  }
});

// Update student checklist, auto-recalculating totals, concessions, and due balances
router.patch('/:id/checklist', async (req, res) => {
  try {
    const student = await Student.findByPk(req.params.id);
    if (!student) {
      return sendError(res, 'Student record not found', 404);
    }

    const { checked_items, items, concession, concession_reason, paid_amount, remarks } = req.body;

    const existingMap = await getStudentItemsMap([student.id]);
    const existingRows = existingMap.get(student.id) || [];
    const oldItems = existingRows.map((it) => ({ ...it }));
    let currentItems = existingRows.map((it) => ({ ...it }));

    // If student had 0 SQL rows yet, seed checklist from class catalog items
    if (currentItems.length === 0) {
      const classItems = await Item.findAll({
        where: {
          [Op.and]: [
            { [Op.or]: [{ class_id: student.class_id }, { class_grade: student.class_grade }] },
            { [Op.or]: [{ school_id: student.school_id }, { school_id: null }] }
          ]
        },
        order: [['item_type', 'ASC'], ['id', 'ASC']]
      });
      currentItems = classItems.map((it) => ({
        item_id: it.id,
        code: it.item_code,
        name: it.name,
        item_type: it.item_type,
        subject: it.subject || '-',
        source_type: 'BUNDLE',
        price: parseFloat(it.price) || 0,
        qty: 1,
        purchased: false,
        item_status: 'PENDING',
        status: 'NO',
        reason: 'Pending Delivery',
        subtotal: 0
      }));
    }

    const updates = checked_items || items || [];

    if (Array.isArray(updates) && updates.length > 0) {
      const updatedMap = new Map();
      updates.forEach((u) => {
        if (!u) return;
        const uCode = (u.code || u.item_code || '').toString().trim().toUpperCase();
        if (uCode) updatedMap.set(uCode, u);
      });

      const seenExisting = new Set();
      currentItems = currentItems.map((item) => {
        const iCode = (item.code || item.item_code || '').toString().trim().toUpperCase();
        seenExisting.add(iCode);
        const match = (iCode && updatedMap.get(iCode)) || updates.find((u) => u.name && u.name === item.name);
        if (match) {
          const nextStatus = resolveItemStatus(match);
          const isIssued = nextStatus === 'ISSUED';
          const isDuePaid = nextStatus === 'PENDING' && Boolean(match.due_paid);
          const itemPrice = parseFloat(match.price !== undefined ? match.price : item.price) || 0;
          const itemQty = Math.max(1, parseInt(match.qty !== undefined ? match.qty : item.qty) || 1);

          return {
            ...item,
            code: iCode || item.code,
            qty: itemQty,
            price: itemPrice,
            source_type: match.source_type || item.source_type || 'BUNDLE',
            purchased: isIssued,
            due_paid: isDuePaid,
            item_status: nextStatus,
            status: isIssued ? 'YES' : (nextStatus === 'DECLINED' ? 'DECLINED' : (match.status === 'OUT_OF_STOCK' ? 'OUT_OF_STOCK' : 'NO')),
            reason: match.reason !== undefined ? match.reason : (isIssued ? 'Issued' : (nextStatus === 'DECLINED' ? 'Declined by Student' : (isDuePaid ? 'Due (Advance Paid)' : 'Pending Delivery'))),
            subtotal: (isIssued || isDuePaid) ? (itemPrice * itemQty) : 0
          };
        }
        return item;
      });

      // Append any extra OTHER items added directly on the student bucket
      for (const u of updates) {
        if (!u) continue;
        const uCode = (u.code || u.item_code || '').toString().trim().toUpperCase();
        if (!uCode || seenExisting.has(uCode)) continue;
        seenExisting.add(uCode);
        const nextStatus = resolveItemStatus(u);
        const isIssued = nextStatus === 'ISSUED';
        const isDuePaid = nextStatus === 'PENDING' && Boolean(u.due_paid);
        const itemPrice = parseFloat(u.price) || 0;
        const itemQty = Math.max(1, parseInt(u.qty) || 1);
        currentItems.push({
          item_id: u.item_id || null,
          code: uCode,
          name: u.name || uCode,
          item_type: u.item_type || 'STATIONERY',
          subject: u.subject || '-',
          source_type: u.source_type || 'OTHER',
          price: itemPrice,
          qty: itemQty,
          purchased: isIssued,
          due_paid: isDuePaid,
          item_status: nextStatus,
          status: isIssued ? 'YES' : (nextStatus === 'DECLINED' ? 'DECLINED' : 'NO'),
          reason: isIssued ? 'Issued' : (nextStatus === 'DECLINED' ? 'Declined by Student' : (isDuePaid ? 'Due (Advance Paid)' : 'Pending Delivery')),
          subtotal: (isIssued || isDuePaid) ? (itemPrice * itemQty) : 0
        });
      }
    }

    let activeBundleCodes = new Set();
    let studentBundleMeta = student.bundle_id ? { id: student.bundle_id, bundle_code: student.bundle_code } : null;
    if (student.bundle_id) {
      const bRows = await BookBundleItem.findAll({
        where: { bundle_id: student.bundle_id },
        attributes: ['item_code'],
        raw: true
      });
      bRows.forEach((b) => {
        const bc = (b.item_code || '').toString().trim().toUpperCase();
        if (bc) activeBundleCodes.add(bc);
      });
    }

    currentItems = normalizeChecklistWithStatus(currentItems, activeBundleCodes, studentBundleMeta);
    const statusCounts = summarizeChecklistStatuses(currentItems);

    const newTotalPayment = currentItems.reduce((acc, it) => acc + (parseFloat(it.subtotal) || 0), 0);
    const newConcession = concession !== undefined ? Math.max(0, parseFloat(concession) || 0) : student.concession;
    const newNetPayable = Math.max(0, newTotalPayment - newConcession);
    const newPaidAmount = paid_amount !== undefined ? Math.max(0, parseFloat(paid_amount) || 0) : student.paid_amount;
    const newDueAmount = Math.max(0, newNetPayable - newPaidAmount);

    let paymentStatus = 'UNPAID';
    if (newDueAmount === 0 && newNetPayable > 0) paymentStatus = 'PAID';
    else if (newPaidAmount > 0 && newDueAmount > 0) paymentStatus = 'PARTIAL';

    await student.update({
      total_payment: newTotalPayment,
      concession: newConcession,
      concession_reason: concession_reason !== undefined ? concession_reason : student.concession_reason,
      net_payable: newNetPayable,
      paid_amount: newPaidAmount,
      due_amount: newDueAmount,
      payment_status: paymentStatus,
      remarks: remarks !== undefined ? remarks : student.remarks
    });

    const actorName = extractActorName(req);
    await replaceStudentItemsRows(student, currentItems, { actorName });

    await syncStockDelta(student.school_id, oldItems, currentItems, {
      performedBy: actorName,
      skipBundleSource: Boolean(student.bundle_id),
      remarks: `Checklist updated: ${student.student_name} (${student.student_id})`
    });

    if (student.bundle_id) {
      await syncBundlePerItemDelta(student.bundle_id, oldItems, currentItems);
    }

    return sendSuccess(res, {
      student_id: student.student_id,
      student_name: student.student_name,
      school_id: student.school_id,
      class_id: student.class_id,
      section_id: student.section_id,
      bundle_id: student.bundle_id,
      bundle_code: student.bundle_code,
      items_checked_count: `${statusCounts.issued_count}/${currentItems.length}`,
      status_counts: statusCounts,
      total_payment: newTotalPayment,
      concession: newConcession,
      net_payable: newNetPayable,
      paid_amount: newPaidAmount,
      due_amount: newDueAmount,
      payment_status: paymentStatus,
      items: currentItems
    }, `Checklist updated for ${student.student_name}! Issued: ${statusCounts.issued_count}, Pending: ${statusCounts.pending_count}, Declined: ${statusCounts.declined_count}. Total: ₹${newTotalPayment}`, 200);
  } catch (error) {
    return sendError(res, 'Failed to update checklist', 500, error.message);
  }
});

// Fetch school-wise student directory across all classes/sections with book receipt counts
router.get('/school-list', async (req, res) => {
  try {
    const { school_id, class_id, section_id, payment_status, search } = req.query;
    const andConditions = [];

    if (school_id !== undefined && school_id !== '' && school_id !== 'ALL') {
      const parsedSchoolId = parseInt(school_id);
      if (!isNaN(parsedSchoolId)) {
        andConditions.push({ school_id: parsedSchoolId });
      }
    }

    if (class_id !== undefined && class_id !== '') {
      const classInfo = parseClass(class_id);
      andConditions.push({
        [Op.or]: [
          { class_id: classInfo.id },
          { class_grade: classInfo.name }
        ]
      });
    }

    if (section_id !== undefined && section_id !== '') {
      const sectionInfo = parseSection(section_id);
      andConditions.push({ section: sectionInfo.letter });
    }

    if (payment_status && payment_status.trim() !== '') {
      andConditions.push({ payment_status: payment_status.trim().toUpperCase() });
    }

    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      andConditions.push({
        [Op.or]: [
          { student_name: { [Op.like]: q } },
          { student_id: { [Op.like]: q } },
          { father_name: { [Op.like]: q } },
          { school_name: { [Op.like]: q } }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};

    const students = await Student.findAll({
      where: whereClause,
      order: [['school_name', 'ASC'], ['class_id', 'ASC'], ['section_id', 'ASC'], ['student_name', 'ASC']]
    });

    const studentItemsMap = await getStudentItemsMap(students.map((s) => s.id));

    let totalBooksReceived = 0;
    let totalPendingBooks = 0;
    let totalDeclinedBooks = 0;
    let totalNetPayable = 0;
    let totalPaid = 0;
    let totalDue = 0;

    const list = students.map((s) => {
      const items = normalizeChecklistWithStatus(
        studentItemsMap.get(s.id) || [],
        new Set(),
        s.bundle_id ? { id: s.bundle_id, bundle_code: s.bundle_code } : null
      );
      const statusCounts = summarizeChecklistStatuses(items);
      const purchasedItems = items.filter((it) => it.item_status === 'ISSUED');
      const purchasedQtyTotal = purchasedItems.reduce((sum, it) => sum + (parseInt(it.qty) || 1), 0);

      totalBooksReceived += purchasedQtyTotal;
      totalPendingBooks += statusCounts.pending_count;
      totalDeclinedBooks += statusCounts.declined_count;
      totalNetPayable += parseFloat(s.net_payable) || 0;
      totalPaid += parseFloat(s.paid_amount) || 0;
      totalDue += parseFloat(s.due_amount) || 0;

      return {
        id: s.id,
        entry_date: s.entry_date,
        school_id: s.school_id,
        school_name: s.school_name,
        class_id: s.class_id,
        class_grade: s.class_grade,
        section_id: s.section_id,
        section: s.section,
        bundle_id: s.bundle_id || null,
        bundle_code: s.bundle_code || null,
        bundle_name: s.bundle_name || null,
        student_id: s.student_id,
        student_name: s.student_name,
        father_name: s.father_name,
        email: s.email,
        total_items_count: items.length,
        purchased_items_count: statusCounts.issued_count,
        purchased_qty_total: purchasedQtyTotal,
        pending_books_count: statusCounts.pending_count,
        declined_books_count: statusCounts.declined_count,
        status_counts: statusCounts,
        purchased_books: purchasedItems.map((it) => ({
          code: it.code || it.item_code,
          name: it.name,
          qty: parseInt(it.qty) || 1,
          item_type: it.item_type || 'BOOK',
          source_type: it.source_type || 'BUNDLE',
          price: parseFloat(it.price) || 0
        })),
        items_checklist: items,
        total_payment: parseFloat(s.total_payment) || 0,
        concession: parseFloat(s.concession) || 0,
        concession_reason: s.concession_reason,
        net_payable: parseFloat(s.net_payable) || 0,
        paid_amount: parseFloat(s.paid_amount) || 0,
        due_amount: parseFloat(s.due_amount) || 0,
        payment_status: s.payment_status,
        delivery_status: s.delivery_status,
        remarks: s.remarks
      };
    });

    return sendSuccess(res, {
      summary: {
        total_students: list.length,
        total_books_received: totalBooksReceived,
        total_pending_books: totalPendingBooks,
        total_declined_books: totalDeclinedBooks,
        total_net_payable: totalNetPayable,
        total_paid: totalPaid,
        total_due: totalDue
      },
      students: list
    }, 'School-wise student list fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch school-wise student list', 500, error.message);
  }
});

// Fetch single student record by numeric ID
router.get('/:id', async (req, res) => {
  try {
    const student = await Student.findByPk(req.params.id);
    if (!student) {
      return sendError(res, 'Student not found', 404);
    }
    const itemsMap = await getStudentItemsMap([student.id]);
    return sendSuccess(res, {
      ...student.toJSON(),
      items_checklist: itemsMap.get(student.id) || []
    }, 'Student details fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch student', 500, error.message);
  }
});

// Update student profile details (and rebuild class checklist if school/class changed)
router.put('/:id', async (req, res) => {
  try {
    const student = await Student.findByPk(req.params.id);
    if (!student) {
      return sendError(res, 'Student not found', 404);
    }

    const {
      school_id,
      class_id,
      class_grade,
      section_id,
      section,
      student_id,
      student_name,
      father_name,
      email,
      remarks
    } = req.body;

    const nextStudentId = (student_id !== undefined ? student_id : student.student_id || '').toString().trim();
    const nextStudentName = (student_name !== undefined ? student_name : student.student_name || '').toString().trim();

    if (!nextStudentId || !nextStudentName) {
      return sendError(res, 'Student ID and Student Name are required', 400);
    }

    const nextSchoolId = school_id !== undefined ? (parseInt(school_id) || student.school_id) : student.school_id;
    const schoolObj = await School.findByPk(nextSchoolId);
    if (!schoolObj) {
      return sendError(res, 'Selected school not found', 404);
    }

    let nextClassId = student.class_id;
    let nextClassGrade = student.class_grade;
    if (class_id !== undefined || class_grade !== undefined) {
      const parsedCls = parseClass(class_id || class_grade);
      const masterClass = await ClassGrade.findOne({
        where: {
          [Op.or]: [
            { id: parsedCls.id },
            { class_number: parsedCls.id },
            { name: parsedCls.name }
          ]
        }
      });
      nextClassId = masterClass ? masterClass.id : parsedCls.id;
      nextClassGrade = masterClass ? masterClass.name : parsedCls.name;
    }

    const nextSectionInfo = (section_id !== undefined || section !== undefined)
      ? parseSection(section_id || section)
      : { id: student.section_id || 1, letter: student.section || 'A' };

    const duplicate = await Student.findOne({
      where: {
        school_id: schoolObj.id,
        student_id: nextStudentId,
        id: { [Op.ne]: student.id }
      }
    });
    if (duplicate) {
      return sendError(
        res,
        `Student ID "${nextStudentId}" already exists in ${schoolObj.name} (${duplicate.student_name})`,
        409
      );
    }

    const schoolOrClassChanged = Number(nextSchoolId) !== Number(student.school_id)
      || Number(nextClassId) !== Number(student.class_id);

    const updatePayload = {
      school_id: schoolObj.id,
      school_name: schoolObj.name,
      class_id: nextClassId,
      class_grade: nextClassGrade,
      section_id: nextSectionInfo.id,
      section: nextSectionInfo.letter,
      student_id: nextStudentId,
      student_name: nextStudentName,
      father_name: father_name !== undefined ? (father_name ? father_name.trim() : null) : student.father_name,
      email: email !== undefined ? (email ? email.trim() : null) : student.email,
      remarks: remarks !== undefined ? (remarks ? remarks.trim() : null) : student.remarks
    };

    let freshItemsForSync = null;
    if (schoolOrClassChanged) {
      const existingMap = await getStudentItemsMap([student.id]);
      const oldItems = existingMap.get(student.id) || [];
      await syncStockDelta(student.school_id, oldItems, [], {
        performedBy: extractActorName(req),
        skipBundleSource: Boolean(student.bundle_id),
        remarks: `Student moved class/school: ${nextStudentName} (${nextStudentId})`
      });
      if (student.bundle_id) {
        await syncBundlePerItemDelta(student.bundle_id, oldItems, []);
      }

      const classItems = await Item.findAll({
        where: {
          [Op.and]: [
            {
              [Op.or]: [
                { class_id: nextClassId },
                { class_grade: nextClassGrade }
              ]
            },
            {
              [Op.or]: [
                { school_id: schoolObj.id },
                { school_id: null }
              ]
            }
          ]
        },
        order: [['item_type', 'ASC'], ['id', 'ASC']]
      });

      freshItemsForSync = classItems.map((it) => {
        const effectiveStock = parseInt(it.stock_qty) || 0;
        const inStock = effectiveStock > 0;
        return {
          item_id: it.id,
          code: it.item_code,
          name: it.name,
          item_type: it.item_type,
          subject: it.subject || '-',
          source_type: 'BUNDLE',
          price: parseFloat(it.price) || 0,
          qty: 1,
          stock_qty: effectiveStock,
          purchased: false,
          item_status: 'PENDING',
          status: inStock ? 'NO' : 'OUT_OF_STOCK',
          reason: inStock ? 'Pending Delivery' : 'Out of stock in library',
          subtotal: 0
        };
      });

      updatePayload.bundle_id = null;
      updatePayload.bundle_code = null;
      updatePayload.bundle_name = null;
      updatePayload.total_payment = 0;
      updatePayload.concession = 0;
      updatePayload.concession_reason = null;
      updatePayload.net_payable = 0;
      updatePayload.paid_amount = 0;
      updatePayload.due_amount = 0;
      updatePayload.payment_status = 'UNPAID';
    }

    await student.update(updatePayload);
    if (freshItemsForSync !== null) {
      await replaceStudentItemsRows(student, freshItemsForSync, { actorName: extractActorName(req) });
    }
    return sendSuccess(res, student, `Student "${student.student_name}" updated successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to update student', 500, error.message);
  }
});

// Delete student record by ID
router.delete('/:id', async (req, res) => {
  try {
    const student = await Student.findByPk(req.params.id);
    if (!student) {
      return sendError(res, 'Student not found', 404);
    }

    const actorName = extractActorName(req);
    const existingMap = await getStudentItemsMap([student.id]);
    const oldItems = existingMap.get(student.id) || [];

    await syncStockDelta(student.school_id, oldItems, [], {
      performedBy: actorName,
      skipBundleSource: Boolean(student.bundle_id),
      remarks: `Student deleted: ${student.student_name} (${student.student_id})`
    });

    if (student.bundle_id) {
      await syncBundlePerItemDelta(student.bundle_id, oldItems, []);
      const bundle = await BookBundle.findByPk(student.bundle_id);
      if (bundle) {
        const prevRem = parseInt(bundle.remaining_qty) || 0;
        const issuedAfter = Math.max(0, (parseInt(bundle.issued_qty) || 0) - 1);
        await bundle.update({ issued_qty: issuedAfter });
        await BookBundleLog.create({
          bundle_id: bundle.id,
          bundle_code: bundle.bundle_code,
          bundle_name: bundle.bundle_name,
          school_id: bundle.school_id,
          school_name: bundle.school_name,
          class_id: bundle.class_id,
          class_grade: bundle.class_grade,
          action_type: 'STUDENT_REVERTED',
          qty_change: 1,
          previous_qty: prevRem,
          new_qty: prevRem,
          student_pk: student.id,
          student_id: student.student_id,
          student_name: student.student_name,
          performed_by: actorName,
          remarks: `Student deleted (${student.student_name}): bundle items reverted`
        });
      }
    }

    await StudentItem.destroy({ where: { student_pk: student.id } });
    await student.destroy();
    return sendSuccess(res, null, 'Student deleted successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to delete student', 500, error.message);
  }
});

module.exports = router;
