const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Item, School, Student, StudentItem, ItemStockLog, BookBundle, BookBundleItem } = require('../models');
const { sendSuccess, sendError } = require('../utils/response');
const { resolveItemStatus } = require('../utils/studentItemsHelper');

// School-wise Books Report: Total Books, Remaining Stock (from Bundles), Sold Books, Due Books
router.get('/school-books', async (req, res) => {
  try {
    const { school_id, class_id } = req.query;
    const filterSchoolId = school_id && school_id !== 'ALL' ? school_id : null;
    const filterClassId = class_id ? parseInt(class_id.toString().replace(/[^0-9]/g, '')) || null : null;

    const [schools, allItems, allBundles, allBundleItems, allStudents, allStudentItems] = await Promise.all([
      School.findAll({ order: [['id', 'ASC']] }),
      Item.findAll({ order: [['class_id', 'ASC'], ['item_type', 'ASC'], ['id', 'ASC']] }),
      BookBundle.findAll({ raw: true }),
      BookBundleItem.findAll({ raw: true }),
      Student.findAll({
        attributes: ['id', 'school_id', 'class_id', 'net_payable', 'paid_amount', 'due_amount', 'payment_status'],
        order: [['school_id', 'ASC'], ['id', 'ASC']],
        raw: true
      }),
      StudentItem.findAll({
        attributes: ['student_pk', 'school_id', 'class_id', 'item_code', 'qty', 'price', 'status', 'subtotal'],
        raw: true
      })
    ]);

    const filteredItems = filterClassId
      ? allItems.filter((it) => Number(it.class_id) === filterClassId)
      : allItems;

    const bundleMetaById = new Map();
    for (const b of allBundles) {
      bundleMetaById.set(b.id, b);
    }

    // Aggregate packed bundle inventory per (school_id, item_code) from book_bundle_items
    const bundleStockBySchool = new Map();
    for (const bi of allBundleItems) {
      const parent = bundleMetaById.get(bi.bundle_id);
      if (!parent) continue;
      if (filterClassId && Number(parent.class_id) !== filterClassId) continue;

      const sid = Number(parent.school_id);
      if (!bundleStockBySchool.has(sid)) bundleStockBySchool.set(sid, new Map());
      const itemMap = bundleStockBySchool.get(sid);
      const code = (bi.item_code || '').toString().trim().toUpperCase();
      if (!code) continue;

      const cur = itemMap.get(code) || {
        item_id: bi.item_id,
        item_code: code,
        item_name: bi.item_name,
        item_type: bi.item_type,
        class_id: parent.class_id,
        class_grade: parent.class_grade,
        price: parseFloat(bi.price) || 0,
        prepared_qty: 0,
        remaining_qty: 0,
        issued_qty: 0
      };
      cur.prepared_qty += parseInt(bi.prepared_qty) || 0;
      cur.remaining_qty += parseInt(bi.remaining_qty) || 0;
      cur.issued_qty += parseInt(bi.issued_qty) || 0;
      itemMap.set(code, cur);
    }

    // Aggregate per-(schoolId, itemCode) and per-school student metrics directly from StudentItem + Student SQL rows
    const usageBySchoolItem = {};
    const schoolFinancials = {};
    const studentPaymentDueMap = new Map();

    const ensureSchoolFin = (sid) => {
      if (!schoolFinancials[sid]) {
        schoolFinancials[sid] = {
          total_students: 0,
          net_payable: 0,
          paid_amount: 0,
          due_amount: 0
        };
      }
      return schoolFinancials[sid];
    };

    const ensureUsage = (sid, code) => {
      const key = `${sid}::${code}`;
      if (!usageBySchoolItem[key]) {
        usageBySchoolItem[key] = {
          sold_qty: 0,
          sale_amount: 0,
          pending_qty: 0,
          declined_qty: 0,
          payment_due_qty: 0
        };
      }
      return usageBySchoolItem[key];
    };

    for (const student of allStudents) {
      if (filterClassId && Number(student.class_id) !== filterClassId) continue;

      const sid = Number(student.school_id);
      const fin = ensureSchoolFin(sid);
      fin.total_students += 1;
      fin.net_payable += parseFloat(student.net_payable) || 0;
      fin.paid_amount += parseFloat(student.paid_amount) || 0;
      fin.due_amount += parseFloat(student.due_amount) || 0;

      const hasPaymentDue = (parseFloat(student.due_amount) || 0) > 0 || student.payment_status !== 'PAID';
      studentPaymentDueMap.set(student.id, hasPaymentDue);
    }

    for (const entry of allStudentItems) {
      if (filterClassId && Number(entry.class_id) !== filterClassId) continue;
      const code = (entry.item_code || '').toString().trim().toUpperCase();
      if (!code) continue;

      const sid = Number(entry.school_id);
      const qty = Math.max(1, parseInt(entry.qty) || 1);
      const itemStatus = resolveItemStatus(entry);
      const price = parseFloat(entry.price) || 0;
      const subtotal = parseFloat(entry.subtotal) || (itemStatus === 'ISSUED' ? price * qty : 0);
      const hasPaymentDue = studentPaymentDueMap.get(entry.student_pk) || false;

      const su = ensureUsage(sid, code);

      if (itemStatus === 'ISSUED') {
        su.sold_qty += qty;
        su.sale_amount += subtotal;
        if (hasPaymentDue) {
          su.payment_due_qty += qty;
        }
      } else if (itemStatus === 'DECLINED') {
        su.declined_qty += qty;
      } else {
        su.pending_qty += qty;
      }
    }

    const itemByCode = {};
    for (const it of filteredItems) {
      itemByCode[(it.item_code || '').toUpperCase()] = it;
    }

    // Build report rows per registered school
    const schoolReports = [];

    for (const school of schools) {
      if (filterSchoolId && filterSchoolId !== 'GLOBAL' && Number(filterSchoolId) !== school.id) {
        continue;
      }
      if (filterSchoolId === 'GLOBAL') continue;

      const schoolBundleMap = bundleStockBySchool.get(school.id) || new Map();
      const bundleCodes = new Set(schoolBundleMap.keys());

      // Legacy school-linked items (if any) + global catalog items used directly (OTHER) by this school's students
      const legacyAssignedItems = filteredItems.filter(
        (it) => Number(it.school_id) === school.id && !bundleCodes.has((it.item_code || '').toUpperCase())
      );
      const legacyCodes = new Set(legacyAssignedItems.map((it) => (it.item_code || '').toUpperCase()));

      const referencedGlobalCodes = new Set();
      Object.keys(usageBySchoolItem).forEach((key) => {
        const [sidStr, code] = key.split('::');
        if (Number(sidStr) === school.id && !bundleCodes.has(code) && !legacyCodes.has(code)) {
          referencedGlobalCodes.add(code);
        }
      });

      const bookBreakdown = [];
      let totalBooks = 0;
      let dispatchedBooks = 0;
      const returnedBooks = 0;
      let remainingBooks = 0;
      let soldBooks = 0;
      let pendingIssueBooks = 0;
      let declinedBooks = 0;
      let paymentDueBooks = 0;
      let saleAmount = 0;

      // 1. Packed Bundle Inventory from BookBundleItem (Primary School-Wise Bundle Stock)
      for (const bi of schoolBundleMap.values()) {
        const code = bi.item_code;
        const u = usageBySchoolItem[`${school.id}::${code}`] || {
          sold_qty: 0,
          sale_amount: 0,
          pending_qty: 0,
          declined_qty: 0,
          payment_due_qty: 0
        };
        const catalogItem = itemByCode[code];
        const rem = bi.remaining_qty;
        const soldCount = Math.max(bi.issued_qty, u.sold_qty);
        const tot = rem + soldCount;

        dispatchedBooks += bi.prepared_qty;
        remainingBooks += rem;
        soldBooks += soldCount;
        totalBooks += tot;
        pendingIssueBooks += u.pending_qty;
        declinedBooks += (u.declined_qty || 0);
        paymentDueBooks += u.payment_due_qty;
        saleAmount += u.sale_amount > 0 ? u.sale_amount : (soldCount * bi.price);

        bookBreakdown.push({
          id: bi.item_id,
          item_code: bi.item_code,
          name: bi.item_name,
          item_type: bi.item_type,
          class_id: bi.class_id,
          class_grade: bi.class_grade,
          subject: catalogItem?.subject || '-',
          curriculum: school.curriculum || 'NCERT',
          price: bi.price,
          is_global: false,
          dispatched_qty: bi.prepared_qty,
          returned_qty: 0,
          school_sold_qty: bi.issued_qty,
          total_books: tot,
          remaining_books: rem,
          sold_books: soldCount,
          due_books: u.pending_qty,
          pending_issue_books: u.pending_qty,
          declined_books: u.declined_qty || 0,
          payment_due_books: u.payment_due_qty,
          sale_amount: u.sale_amount > 0 ? u.sale_amount : (soldCount * bi.price)
        });
      }

      // 2. Legacy directly assigned items (backward compatibility)
      for (const it of legacyAssignedItems) {
        const code = it.item_code.toUpperCase();
        const u = usageBySchoolItem[`${school.id}::${code}`] || {
          sold_qty: 0,
          sale_amount: 0,
          pending_qty: 0,
          declined_qty: 0,
          payment_due_qty: 0
        };
        const rem = parseInt(it.stock_qty) || 0;
        const tot = rem + u.sold_qty;

        remainingBooks += rem;
        soldBooks += u.sold_qty;
        totalBooks += tot;
        pendingIssueBooks += u.pending_qty;
        declinedBooks += (u.declined_qty || 0);
        paymentDueBooks += u.payment_due_qty;
        saleAmount += u.sale_amount;

        bookBreakdown.push({
          id: it.id,
          item_code: it.item_code,
          name: it.name,
          item_type: it.item_type,
          class_id: it.class_id,
          class_grade: it.class_grade,
          subject: it.subject || '-',
          curriculum: it.curriculum || 'NCERT',
          price: parseFloat(it.price) || 0,
          is_global: false,
          total_books: tot,
          remaining_books: rem,
          sold_books: u.sold_qty,
          due_books: u.pending_qty,
          pending_issue_books: u.pending_qty,
          declined_books: u.declined_qty || 0,
          payment_due_books: u.payment_due_qty,
          sale_amount: u.sale_amount
        });
      }

      // 3. Direct student sales/pending from Main Warehouse (without separate dispatch)
      for (const code of referencedGlobalCodes) {
        const u = usageBySchoolItem[`${school.id}::${code}`];
        const it = itemByCode[code];
        if (!u || !it) continue;

        soldBooks += u.sold_qty;
        totalBooks += u.sold_qty;
        pendingIssueBooks += u.pending_qty;
        declinedBooks += (u.declined_qty || 0);
        paymentDueBooks += u.payment_due_qty;
        saleAmount += u.sale_amount;

        bookBreakdown.push({
          id: it ? it.id : null,
          item_code: code,
          name: it ? it.name : code,
          item_type: it ? it.item_type : 'BOOK',
          class_id: it ? it.class_id : null,
          class_grade: it ? it.class_grade : '-',
          subject: it ? (it.subject || '-') : '-',
          curriculum: it ? (it.curriculum || 'NCERT') : 'NCERT',
          price: it ? (parseFloat(it.price) || 0) : 0,
          is_global: true,
          total_books: u.sold_qty,
          remaining_books: 0,
          sold_books: u.sold_qty,
          due_books: u.pending_qty,
          pending_issue_books: u.pending_qty,
          declined_books: u.declined_qty || 0,
          payment_due_books: u.payment_due_qty,
          sale_amount: u.sale_amount
        });
      }

      const fin = schoolFinancials[school.id] || {
        total_students: 0,
        net_payable: 0,
        paid_amount: 0,
        due_amount: 0
      };

      schoolReports.push({
        school_id: school.id,
        school_code: school.code,
        school_name: school.name,
        board_type: school.board_type,
        curriculum: school.curriculum,
        status: school.status,
        is_global_bucket: false,
        total_students: fin.total_students,
        total_titles: bookBreakdown.length,
        assigned_titles_count: schoolBundleMap.size + legacyAssignedItems.length,
        dispatched_books: dispatchedBooks,
        returned_books: returnedBooks,
        total_books: totalBooks,
        remaining_books: remainingBooks,
        sold_books: soldBooks,
        due_books: pendingIssueBooks,
        pending_issue_books: pendingIssueBooks,
        declined_books: declinedBooks,
        payment_due_books: paymentDueBooks,
        sale_amount: saleAmount,
        paid_amount: fin.paid_amount,
        due_amount: fin.due_amount,
        books: bookBreakdown
      });
    }

    // Main Warehouse row tracks unsent godown inventory only (student sales are attributed to each school)
    const warehouseItems = filteredItems.filter((it) => !it.school_id);
    if ((!filterSchoolId || filterSchoolId === 'GLOBAL') && warehouseItems.length > 0) {
      let gRem = 0;

      const globalBreakdown = warehouseItems.map((it) => {
        const rem = parseInt(it.stock_qty) || 0;
        gRem += rem;

        return {
          id: it.id,
          item_code: it.item_code,
          name: it.name,
          item_type: it.item_type,
          class_id: it.class_id,
          class_grade: it.class_grade,
          subject: it.subject || '-',
          curriculum: it.curriculum || 'NCERT',
          price: parseFloat(it.price) || 0,
          is_global: true,
          total_books: rem,
          remaining_books: rem,
          sold_books: 0,
          due_books: 0,
          pending_issue_books: 0,
          payment_due_books: 0,
          sale_amount: 0
        };
      });

      schoolReports.push({
        school_id: null,
        school_code: 'WAREHOUSE',
        school_name: 'Main Warehouse (Unsent Godown Stock)',
        board_type: 'ALL',
        curriculum: 'ALL',
        status: 'ACTIVE',
        is_global_bucket: true,
        total_students: 0,
        total_titles: globalBreakdown.length,
        assigned_titles_count: globalBreakdown.length,
        dispatched_books: 0,
        returned_books: 0,
        total_books: gRem,
        remaining_books: gRem,
        sold_books: 0,
        due_books: 0,
        pending_issue_books: 0,
        payment_due_books: 0,
        sale_amount: 0,
        paid_amount: 0,
        due_amount: 0,
        books: globalBreakdown
      });
    }

    // Calculate summary across filtered scope without double counting
    const schoolOnlyReports = schoolReports.filter((r) => !r.is_global_bucket);
    const warehouseBucket = schoolReports.find((r) => r.is_global_bucket);

    const summaryRemaining = filterSchoolId === 'GLOBAL'
      ? (warehouseBucket?.remaining_books || 0)
      : (filterSchoolId
        ? schoolOnlyReports.reduce((sum, r) => sum + r.remaining_books, 0)
        : (warehouseBucket?.remaining_books || 0) + schoolOnlyReports.reduce((sum, r) => sum + r.remaining_books, 0));

    const summarySold = filterSchoolId === 'GLOBAL'
      ? (warehouseBucket?.sold_books || 0)
      : schoolOnlyReports.reduce((sum, r) => sum + r.sold_books, 0);
    const summaryPending = filterSchoolId === 'GLOBAL'
      ? (warehouseBucket?.pending_issue_books || 0)
      : schoolOnlyReports.reduce((sum, r) => sum + r.pending_issue_books, 0);
    const summaryDeclined = filterSchoolId === 'GLOBAL'
      ? 0
      : schoolOnlyReports.reduce((sum, r) => sum + (r.declined_books || 0), 0);
    const summaryPaymentDueBooks = filterSchoolId === 'GLOBAL'
      ? (warehouseBucket?.payment_due_books || 0)
      : schoolOnlyReports.reduce((sum, r) => sum + r.payment_due_books, 0);
    const summarySaleAmount = filterSchoolId === 'GLOBAL'
      ? (warehouseBucket?.sale_amount || 0)
      : schoolOnlyReports.reduce((sum, r) => sum + r.sale_amount, 0);
    const summaryDueAmount = schoolOnlyReports.reduce((sum, r) => sum + r.due_amount, 0);

    return sendSuccess(res, {
      summary: {
        total_schools: schools.length,
        total_titles: (filterSchoolId && filterSchoolId !== 'GLOBAL')
          ? (schoolReports[0]?.total_titles || 0)
          : filteredItems.length,
        total_books: summaryRemaining + summarySold,
        remaining_books: summaryRemaining,
        sold_books: summarySold,
        due_books: summaryPending,
        pending_issue_books: summaryPending,
        declined_books: summaryDeclined,
        payment_due_books: summaryPaymentDueBooks,
        total_sale_amount: summarySaleAmount,
        total_due_amount: summaryDueAmount
      },
      schools: schoolReports
    }, 'School-wise book report generated successfully', 200);
  } catch (error) {
    console.error('[Reports Route Error - School Books]:', error);
    return sendError(res, 'Failed to generate school-wise book report', 500, error.message);
  }
});

// Stock addition & movement audit history across all warehouse items
router.get('/stock-logs', async (req, res) => {
  try {
    const { item_id, action_type, start_date, end_date, search } = req.query;
    const andConditions = [];

    if (item_id) {
      const parsedItemId = parseInt(item_id);
      if (!isNaN(parsedItemId)) andConditions.push({ item_id: parsedItemId });
    }

    if (action_type && action_type !== 'ALL') {
      andConditions.push({ action_type: action_type.trim().toUpperCase() });
    }

    if (start_date && start_date.trim() !== '') {
      const start = new Date(`${start_date.trim()}T00:00:00.000`);
      if (!isNaN(start.getTime())) andConditions.push({ createdAt: { [Op.gte]: start } });
    }

    if (end_date && end_date.trim() !== '') {
      const end = new Date(`${end_date.trim()}T23:59:59.999`);
      if (!isNaN(end.getTime())) andConditions.push({ createdAt: { [Op.lte]: end } });
    }

    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      andConditions.push({
        [Op.or]: [
          { item_code: { [Op.like]: q } },
          { item_name: { [Op.like]: q } },
          { performed_by: { [Op.like]: q } },
          { remarks: { [Op.like]: q } }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};

    const logs = await ItemStockLog.findAll({
      where: whereClause,
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      limit: 500
    });

    const totalAdded = logs.reduce((acc, l) => acc + (l.qty_change > 0 ? l.qty_change : 0), 0);
    const totalDeducted = logs.reduce((acc, l) => acc + (l.qty_change < 0 ? Math.abs(l.qty_change) : 0), 0);

    return sendSuccess(res, {
      summary: {
        logs_count: logs.length,
        total_added_units: totalAdded,
        total_deducted_units: totalDeducted
      },
      logs
    }, 'Stock logs fetched successfully', 200);
  } catch (error) {
    console.error('[Reports Route Error - Stock Logs]:', error);
    return sendError(res, 'Failed to fetch stock logs', 500, error.message);
  }
});

// Student-Wise Bundle Book Status Report (Taken = Normal, Not Taken = Strikethrough, Due = Due Sign)
router.get('/student-bundle-books', async (req, res) => {
  try {
    const { school_id, class_id, section_id, bundle_id, status_filter, search } = req.query;
    const andConditions = [];

    if (school_id && school_id !== 'ALL' && school_id !== 'GLOBAL') {
      const parsedSid = parseInt(school_id);
      if (!isNaN(parsedSid)) andConditions.push({ school_id: parsedSid });
    }
    if (class_id) {
      const parsedCid = parseInt(class_id.toString().replace(/[^0-9]/g, ''));
      if (!isNaN(parsedCid)) andConditions.push({ class_id: parsedCid });
    }
    if (section_id) {
      const secStr = section_id.toString().trim().toUpperCase();
      if (['A', 'B', 'C', 'D'].includes(secStr)) {
        andConditions.push({ section: secStr });
      } else {
        const parsedSec = parseInt(secStr);
        if (!isNaN(parsedSec)) andConditions.push({ section_id: parsedSec });
      }
    }
    if (bundle_id && bundle_id !== 'ALL') {
      if (bundle_id === 'UNASSIGNED') {
        andConditions.push({ bundle_id: null });
      } else {
        const parsedBid = parseInt(bundle_id);
        if (!isNaN(parsedBid)) andConditions.push({ bundle_id: parsedBid });
      }
    }
    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      andConditions.push({
        [Op.or]: [
          { student_name: { [Op.like]: q } },
          { student_id: { [Op.like]: q } },
          { father_name: { [Op.like]: q } },
          { school_name: { [Op.like]: q } },
          { bundle_name: { [Op.like]: q } },
          { bundle_code: { [Op.like]: q } }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};

    const [students, allBundles, allBundleItems] = await Promise.all([
      Student.findAll({
        where: whereClause,
        order: [['school_name', 'ASC'], ['class_id', 'ASC'], ['section_id', 'ASC'], ['student_name', 'ASC']],
        raw: true
      }),
      BookBundle.findAll({
        order: [['school_id', 'ASC'], ['class_id', 'ASC'], ['id', 'DESC']],
        raw: true
      }),
      BookBundleItem.findAll({
        order: [['id', 'ASC']],
        raw: true
      })
    ]);

    const studentPks = students.map((s) => s.id);
    const studentItemsRows = studentPks.length > 0
      ? await StudentItem.findAll({
          where: { student_pk: studentPks },
          order: [['id', 'ASC']],
          raw: true
        })
      : [];

    const studentItemsByPk = new Map();
    for (const row of studentItemsRows) {
      if (!studentItemsByPk.has(row.student_pk)) studentItemsByPk.set(row.student_pk, []);
      studentItemsByPk.get(row.student_pk).push(row);
    }

    const bundleById = new Map();
    for (const b of allBundles) bundleById.set(b.id, b);

    const bundleItemsByBundleId = new Map();
    for (const bi of allBundleItems) {
      if (!bundleItemsByBundleId.has(bi.bundle_id)) bundleItemsByBundleId.set(bi.bundle_id, []);
      bundleItemsByBundleId.get(bi.bundle_id).push(bi);
    }

    let totalBooksTaken = 0;
    let totalBooksNotTaken = 0;
    let totalBooksDue = 0;
    let bundleAssignedStudents = 0;
    let studentsWithDue = 0;
    let studentsWithNotTaken = 0;

    const studentReportRows = [];

    for (const st of students) {
      const rawItems = studentItemsByPk.get(st.id) || [];
      const itemByCode = new Map();
      for (const r of rawItems) {
        const code = (r.item_code || '').toString().trim().toUpperCase();
        if (code) itemByCode.set(code, r);
      }

      const assignedBundle = st.bundle_id ? bundleById.get(st.bundle_id) : null;
      const templateBundleItems = st.bundle_id ? (bundleItemsByBundleId.get(st.bundle_id) || []) : [];
      const seenCodes = new Set();
      const books = [];

      // 1. Include all books belonging to the student's assigned bundle in bundle order
      for (const bi of templateBundleItems) {
        const code = (bi.item_code || '').toString().trim().toUpperCase();
        if (!code || seenCodes.has(code)) continue;
        seenCodes.add(code);

        const match = itemByCode.get(code);
        const itemStatus = match ? resolveItemStatus(match) : 'PENDING';
        const isDuePaid = itemStatus === 'PENDING' && Boolean(match?.due_paid);
        const qty = match ? Math.max(1, parseInt(match.qty) || 1) : Math.max(1, parseInt(bi.qty_per_bundle) || 1);
        const price = match ? (parseFloat(match.price) || 0) : (parseFloat(bi.price) || 0);

        books.push({
          item_code: code,
          item_name: match?.item_name || bi.item_name || code,
          item_type: match?.item_type || bi.item_type || 'BOOK',
          subject: match?.subject || bi.subject || '-',
          source_type: 'BUNDLE',
          qty,
          price,
          item_status: itemStatus,
          due_paid: isDuePaid,
          reason: match?.remarks || (itemStatus === 'ISSUED' ? 'Taken' : (itemStatus === 'DECLINED' ? 'Not Taken' : (isDuePaid ? 'Due (Advance Paid)' : 'Due')))
        });
      }

      // 2. Include remaining StudentItem rows (e.g. bundle items if bundle was deleted, or OTHER extra items)
      for (const r of rawItems) {
        const code = (r.item_code || '').toString().trim().toUpperCase();
        if (!code || seenCodes.has(code)) continue;
        seenCodes.add(code);

        const itemStatus = resolveItemStatus(r);
        const isDuePaid = itemStatus === 'PENDING' && Boolean(r.due_paid);
        books.push({
          item_code: code,
          item_name: r.item_name || code,
          item_type: r.item_type || 'BOOK',
          subject: r.subject || '-',
          source_type: r.source_type === 'OTHER' ? 'OTHER' : 'BUNDLE',
          qty: Math.max(1, parseInt(r.qty) || 1),
          price: parseFloat(r.price) || 0,
          item_status: itemStatus,
          due_paid: isDuePaid,
          reason: r.remarks || (itemStatus === 'ISSUED' ? 'Taken' : (itemStatus === 'DECLINED' ? 'Not Taken' : (isDuePaid ? 'Due (Advance Paid)' : 'Due')))
        });
      }

      const takenCount = books.filter((b) => b.item_status === 'ISSUED').length;
      const notTakenCount = books.filter((b) => b.item_status === 'DECLINED').length;
      const dueCount = books.filter((b) => b.item_status === 'PENDING').length;
      const duePaidCount = books.filter((b) => b.item_status === 'PENDING' && b.due_paid).length;
      const dueUnpaidCount = dueCount - duePaidCount;

      // Apply optional status_filter
      const sf = (status_filter || 'ALL').toString().toUpperCase();
      if (sf === 'HAS_DUE' && dueCount === 0) continue;
      if (sf === 'HAS_DECLINED' && notTakenCount === 0) continue;
      if (sf === 'COMPLETE' && (books.length === 0 || dueCount > 0)) continue;
      if (sf === 'ASSIGNED_ONLY' && !st.bundle_id) continue;

      if (st.bundle_id) bundleAssignedStudents += 1;
      if (dueCount > 0) studentsWithDue += 1;
      if (notTakenCount > 0) studentsWithNotTaken += 1;
      totalBooksTaken += takenCount;
      totalBooksNotTaken += notTakenCount;
      totalBooksDue += dueCount;

      studentReportRows.push({
        id: st.id,
        student_id: st.student_id,
        student_name: st.student_name,
        father_name: st.father_name,
        school_id: st.school_id,
        school_name: st.school_name,
        class_id: st.class_id,
        class_grade: st.class_grade,
        section: st.section,
        bundle_id: st.bundle_id || null,
        bundle_code: st.bundle_code || assignedBundle?.bundle_code || null,
        bundle_name: st.bundle_name || assignedBundle?.bundle_name || null,
        total_books_count: books.length,
        taken_count: takenCount,
        not_taken_count: notTakenCount,
        due_count: dueCount,
        due_paid_count: duePaidCount,
        due_unpaid_count: dueUnpaidCount,
        has_due: dueCount > 0,
        payment_status: st.payment_status,
        net_payable: parseFloat(st.net_payable) || 0,
        paid_amount: parseFloat(st.paid_amount) || 0,
        due_amount: parseFloat(st.due_amount) || 0,
        books
      });
    }

    // Filter bundles dropdown to match school/class filter if provided
    const filteredBundles = allBundles.filter((b) => {
      if (school_id && school_id !== 'ALL' && school_id !== 'GLOBAL' && Number(b.school_id) !== parseInt(school_id)) {
        return false;
      }
      if (class_id) {
        const parsedCid = parseInt(class_id.toString().replace(/[^0-9]/g, ''));
        if (!isNaN(parsedCid) && Number(b.class_id) !== parsedCid) return false;
      }
      return true;
    });

    return sendSuccess(res, {
      summary: {
        total_students: studentReportRows.length,
        bundle_assigned_students: bundleAssignedStudents,
        total_books_taken: totalBooksTaken,
        total_books_not_taken: totalBooksNotTaken,
        total_books_due: totalBooksDue,
        students_with_due_count: studentsWithDue,
        students_with_not_taken_count: studentsWithNotTaken
      },
      bundles: filteredBundles,
      students: studentReportRows
    }, 'Student bundle book report generated successfully', 200);
  } catch (error) {
    console.error('[Reports Route Error - Student Bundle Books]:', error);
    return sendError(res, 'Failed to generate student bundle book report', 500, error.message);
  }
});

module.exports = router;
