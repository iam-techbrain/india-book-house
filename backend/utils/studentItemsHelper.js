const { BookBundleItem, BookBundle, StudentItem, Item } = require('../models');
const { normalizeItemsArray } = require('./inventoryStock');

// Resolve canonical 3-state English status for a student checklist entry
function resolveItemStatus(entry) {
  if (!entry) return 'PENDING';
  const rawItemStatus = (entry.item_status || '').toString().trim().toUpperCase();
  const rawStatus = (entry.status || '').toString().trim().toUpperCase();

  // Prefer explicit item_status when provided so UI 3-state switches stay authoritative
  if (rawItemStatus === 'ISSUED' || rawItemStatus === 'TAKEN' || rawItemStatus === 'YES') {
    return 'ISSUED';
  }
  if (rawItemStatus === 'DECLINED' || rawItemStatus === 'NOT_TAKEN' || rawItemStatus === 'CUT') {
    return 'DECLINED';
  }
  if (rawItemStatus === 'PENDING' || rawItemStatus === 'DUE' || rawItemStatus === 'OUT_OF_STOCK') {
    return 'PENDING';
  }

  if (rawStatus === 'ISSUED' || rawStatus === 'TAKEN' || entry.purchased === true || rawStatus === 'YES') {
    return 'ISSUED';
  }
  if (rawStatus === 'DECLINED' || rawStatus === 'NOT_TAKEN' || rawStatus === 'CUT') {
    return 'DECLINED';
  }
  return 'PENDING';
}

// Convert a StudentItem database row into the unified checklist shape expected by frontend modals/reports
function formatStudentItemRow(row) {
  const plain = typeof row.toJSON === 'function' ? row.toJSON() : row;
  const canonicalStatus = resolveItemStatus(plain);
  const isIssued = canonicalStatus === 'ISSUED';
  const isDuePaid = canonicalStatus === 'PENDING' && Boolean(plain.due_paid);
  const isOut = (plain.remarks || '').toString().toLowerCase().includes('out of stock');
  const price = parseFloat(plain.price) || 0;
  const qty = Math.max(1, parseInt(plain.qty) || 1);

  return {
    id: plain.id,
    item_id: plain.item_id || null,
    code: (plain.item_code || '').toString().toUpperCase(),
    name: plain.item_name || plain.item_code,
    item_type: plain.item_type || 'BOOK',
    subject: plain.subject || '-',
    source_type: plain.source_type === 'OTHER' ? 'OTHER' : 'BUNDLE',
    bundle_id: plain.bundle_id || null,
    bundle_code: plain.bundle_code || null,
    qty,
    price,
    purchased: isIssued,
    due_paid: isDuePaid,
    item_status: canonicalStatus,
    status: isIssued ? 'YES' : (canonicalStatus === 'DECLINED' ? 'DECLINED' : (isOut ? 'OUT_OF_STOCK' : 'NO')),
    reason: plain.remarks || (isIssued ? 'Issued' : (canonicalStatus === 'DECLINED' ? 'Not Taken (Declined)' : (isDuePaid ? 'Due (Advance Paid)' : 'Due (Pending)'))),
    subtotal: (isIssued || isDuePaid) ? (parseFloat(plain.subtotal) || price * qty) : 0
  };
}

// Normalize student checklist entries with 3-state English status and BUNDLE vs OTHER grouping
function normalizeChecklistWithStatus(rawItems, bundleCodesSet = new Set(), defaultBundleMeta = null) {
  const list = normalizeItemsArray(rawItems);
  const seen = new Set();
  const normalized = [];

  for (const entry of list) {
    if (!entry) continue;
    const code = (entry.code || entry.item_code || '').toString().trim().toUpperCase();
    if (!code || seen.has(code)) continue;
    seen.add(code);

    const canonicalStatus = resolveItemStatus(entry);
    const isOutOfStock = (entry.status || '').toString().trim().toUpperCase() === 'OUT_OF_STOCK';
    const qty = Math.max(1, parseInt(entry.qty) || 1);
    const price = parseFloat(entry.price) || 0;

    let sourceType = (entry.source_type || '').toString().trim().toUpperCase();
    if (sourceType !== 'BUNDLE' && sourceType !== 'OTHER') {
      if (bundleCodesSet.size > 0) {
        sourceType = bundleCodesSet.has(code) ? 'BUNDLE' : 'OTHER';
      } else {
        sourceType = (entry.item_type || 'BOOK').toString().trim().toUpperCase() === 'BOOK' ? 'BUNDLE' : 'OTHER';
      }
    }

    const isIssued = canonicalStatus === 'ISSUED';
    const isDuePaid = canonicalStatus === 'PENDING' && Boolean(entry.due_paid);
    const legacyStatus = isIssued
      ? 'YES'
      : (canonicalStatus === 'DECLINED' ? 'DECLINED' : (isOutOfStock ? 'OUT_OF_STOCK' : 'NO'));

    let reason = entry.reason;
    if (isIssued) reason = 'Issued';
    else if (canonicalStatus === 'DECLINED') reason = 'Declined by Student';
    else if (isDuePaid) reason = 'Due (Advance Paid)';
    else if (isOutOfStock) reason = 'Out of Stock';
    else reason = 'Pending Delivery';

    normalized.push({
      ...entry,
      code,
      name: entry.name || entry.item_name || code,
      item_id: entry.item_id || null,
      item_type: (entry.item_type || 'BOOK').toString().trim().toUpperCase(),
      source_type: sourceType,
      qty,
      price,
      purchased: isIssued,
      due_paid: isDuePaid,
      item_status: canonicalStatus,
      status: legacyStatus,
      reason,
      bundle_id: sourceType === 'BUNDLE' ? (entry.bundle_id || defaultBundleMeta?.id || null) : null,
      bundle_code: sourceType === 'BUNDLE' ? (entry.bundle_code || defaultBundleMeta?.bundle_code || null) : null,
      subtotal: (isIssued || isDuePaid) ? price * qty : 0
    });
  }

  return normalized;
}

// Compute concise English status counts for a student's bucket
function summarizeChecklistStatuses(rawItems) {
  const list = normalizeItemsArray(rawItems);
  let issued = 0;
  let pending = 0;
  let declined = 0;
  let bundleIssued = 0;
  let otherIssued = 0;

  for (const it of list) {
    const st = resolveItemStatus(it);
    const src = (it?.source_type || 'BUNDLE').toString().toUpperCase();
    if (st === 'ISSUED') {
      issued += 1;
      if (src === 'OTHER') otherIssued += 1;
      else bundleIssued += 1;
    } else if (st === 'DECLINED') {
      declined += 1;
    } else {
      pending += 1;
    }
  }

  return {
    issued_count: issued,
    pending_count: pending,
    declined_count: declined,
    bundle_issued_count: bundleIssued,
    other_issued_count: otherIssued
  };
}

// Batch fetch normalized student items from student_items table indexed by student_pk
async function getStudentItemsMap(studentPks = []) {
  const ids = Array.isArray(studentPks) ? studentPks.filter(Boolean) : [];
  const whereClause = ids.length > 0 ? { student_pk: ids } : {};
  const rows = await StudentItem.findAll({
    where: whereClause,
    order: [['id', 'ASC']],
    raw: true
  });

  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.student_pk)) map.set(r.student_pk, []);
    map.get(r.student_pk).push(formatStudentItemRow(r));
  }
  return map;
}

// Replace all SQL rows in student_items for one student
async function replaceStudentItemsRows(student, normalizedItems, { actorName = 'Admin', transaction } = {}) {
  if (!student || !student.id) return [];
  const rows = normalizeItemsArray(normalizedItems);
  const codes = rows.map((r) => (r.code || r.item_code || '').toString().trim().toUpperCase()).filter(Boolean);

  const itemIdMap = {};
  if (codes.length > 0) {
    const dbItems = await Item.findAll({
      where: { item_code: codes },
      attributes: ['id', 'item_code'],
      transaction
    });
    dbItems.forEach((it) => {
      itemIdMap[(it.item_code || '').toUpperCase()] = it.id;
    });
  }

  await StudentItem.destroy({
    where: { student_pk: student.id },
    transaction
  });

  if (rows.length === 0) return [];

  const now = new Date();
  const payload = rows.map((entry) => {
    const code = (entry.code || entry.item_code || '').toString().trim().toUpperCase();
    const st = resolveItemStatus(entry);
    const isDuePaid = st === 'PENDING' && Boolean(entry.due_paid);
    const qty = Math.max(1, parseInt(entry.qty) || 1);
    const price = parseFloat(entry.price) || 0;
    return {
      student_pk: student.id,
      student_id: student.student_id,
      school_id: student.school_id,
      class_id: student.class_id,
      bundle_id: entry.source_type === 'OTHER' ? null : (entry.bundle_id || student.bundle_id || null),
      bundle_code: entry.source_type === 'OTHER' ? null : (entry.bundle_code || student.bundle_code || null),
      item_id: entry.item_id || itemIdMap[code] || null,
      item_code: code,
      item_name: entry.name || entry.item_name || code,
      item_type: entry.item_type || 'BOOK',
      subject: entry.subject || null,
      source_type: entry.source_type === 'OTHER' ? 'OTHER' : 'BUNDLE',
      qty,
      price,
      status: st,
      due_paid: isDuePaid,
      subtotal: (st === 'ISSUED' || isDuePaid) ? (parseFloat(entry.subtotal) || price * qty) : 0,
      issued_at: st === 'ISSUED' ? now : null,
      updated_by: actorName || 'Admin',
      remarks: entry.reason || null
    };
  });

  const created = await StudentItem.bulkCreate(payload, { transaction });
  return created.map(formatStudentItemRow);
}

// Batch fetch normalized bundle line items from book_bundle_items table indexed by bundle_id
async function getBundleItemsMap(bundleIds = []) {
  const ids = Array.isArray(bundleIds) ? bundleIds.filter(Boolean) : [];
  const whereClause = ids.length > 0 ? { bundle_id: ids } : {};
  const rows = await BookBundleItem.findAll({
    where: whereClause,
    order: [['id', 'ASC']],
    raw: true
  });

  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.bundle_id)) map.set(r.bundle_id, []);
    map.get(r.bundle_id).push({
      id: r.id,
      bundle_id: r.bundle_id,
      item_id: r.item_id,
      item_code: r.item_code,
      name: r.item_name,
      item_name: r.item_name,
      item_type: r.item_type,
      subject: r.subject || '-',
      price: parseFloat(r.price) || 0,
      qty_per_bundle: parseInt(r.qty_per_bundle) || 1,
      prepared_qty: parseInt(r.prepared_qty) || 0,
      remaining_qty: parseInt(r.remaining_qty) || 0,
      issued_qty: parseInt(r.issued_qty) || 0
    });
  }
  return map;
}

// Replace SQL rows in book_bundle_items when creating a BookBundle
async function replaceBookBundleItemsRows(bundle, bundleItems, { preparedQty = 0, transaction } = {}) {
  if (!bundle || !bundle.id) return [];
  await BookBundleItem.destroy({
    where: { bundle_id: bundle.id },
    transaction
  });

  const rows = normalizeItemsArray(bundleItems);
  if (rows.length === 0) return [];

  const created = await BookBundleItem.bulkCreate(
    rows.map((it) => {
      const qtyPer = Math.max(1, parseInt(it.qty_per_bundle || it.qty) || 1);
      const totalUnitQty = (parseInt(preparedQty) || 0) * qtyPer;
      return {
        bundle_id: bundle.id,
        item_id: it.item_id,
        item_code: (it.item_code || it.code || '').toString().trim().toUpperCase(),
        item_name: it.name || it.item_name,
        item_type: it.item_type || 'BOOK',
        subject: it.subject || null,
        price: parseFloat(it.price) || 0,
        qty_per_bundle: qtyPer,
        prepared_qty: totalUnitQty,
        remaining_qty: totalUnitQty,
        issued_qty: 0
      };
    }),
    { transaction }
  );
  return created;
}

// Adjust per-item remaining_qty and issued_qty inside book_bundle_items when a student's items change
async function syncBundlePerItemDelta(bundleId, oldItems, newItems, { transaction } = {}) {
  if (!bundleId) return;

  const bundleItems = await BookBundleItem.findAll({
    where: { bundle_id: bundleId },
    transaction
  });
  if (bundleItems.length === 0) return;

  const mapIssued = (list) => {
    const m = {};
    for (const entry of normalizeItemsArray(list)) {
      if (resolveItemStatus(entry) !== 'ISSUED') continue;
      const code = (entry.code || entry.item_code || '').toString().trim().toUpperCase();
      if (!code) continue;
      m[code] = (m[code] || 0) + Math.max(1, parseInt(entry.qty) || 1);
    }
    return m;
  };

  const oldIssued = mapIssued(oldItems);
  const newIssued = mapIssued(newItems);

  let minRemainingSets = Infinity;
  let anyBundleItemFound = false;

  for (const bItem of bundleItems) {
    const code = (bItem.item_code || '').toUpperCase();
    const delta = (newIssued[code] || 0) - (oldIssued[code] || 0);
    let nextRem = parseInt(bItem.remaining_qty) || 0;
    let nextIssued = parseInt(bItem.issued_qty) || 0;

    if (delta !== 0) {
      nextRem = Math.max(0, nextRem - delta);
      nextIssued = Math.max(0, nextIssued + delta);
      await bItem.update({
        remaining_qty: nextRem,
        issued_qty: nextIssued
      }, { transaction });
    }

    const qtyPer = Math.max(1, parseInt(bItem.qty_per_bundle) || 1);
    minRemainingSets = Math.min(minRemainingSets, Math.floor(nextRem / qtyPer));
    anyBundleItemFound = true;
  }

  // Keep parent BookBundle remaining_qty aligned with minimum complete kit sets available
  if (anyBundleItemFound && minRemainingSets !== Infinity) {
    const bundle = await BookBundle.findByPk(bundleId, { transaction });
    if (bundle) {
      await bundle.update({ remaining_qty: Math.max(0, minRemainingSets) }, { transaction });
    }
  }
}

module.exports = {
  resolveItemStatus,
  formatStudentItemRow,
  normalizeChecklistWithStatus,
  summarizeChecklistStatuses,
  getStudentItemsMap,
  replaceStudentItemsRows,
  getBundleItemsMap,
  replaceBookBundleItemsRows,
  syncBundlePerItemDelta
};
