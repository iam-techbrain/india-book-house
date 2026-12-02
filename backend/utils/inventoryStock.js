const jwt = require('jsonwebtoken');
const { Item, ItemStockLog } = require('../models');

const JWT_SECRET = process.env.JWT_SECRET || 'india-book-house-secret-key-2026';

// Extract logged-in user name/email from Authorization header if available
function extractActorName(req) {
  try {
    const authHeader = req && req.headers ? req.headers.authorization : null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const decoded = jwt.verify(token, JWT_SECRET);
      return decoded.name || decoded.email || 'Admin';
    }
  } catch (e) {
    // Fallback cleanly when request is unauthenticated or token expired
  }
  return 'Admin';
}

// Create an audit entry in item_stock_logs
async function recordStockLog({
  item,
  actionType = 'STOCK_ADDED',
  qtyChange = 0,
  previousStock = 0,
  newStock = 0,
  performedBy = 'Admin',
  remarks = null
}) {
  if (!item) return null;
  try {
    return await ItemStockLog.create({
      item_id: item.id,
      item_code: item.item_code,
      item_name: item.name,
      action_type: actionType,
      qty_change: parseInt(qtyChange) || 0,
      previous_stock: parseInt(previousStock) || 0,
      new_stock: parseInt(newStock) || 0,
      performed_by: performedBy || 'Admin',
      remarks: remarks || null
    });
  } catch (err) {
    console.warn('Stock log notice:', err.message);
    return null;
  }
}

// Normalize items_json into an array regardless of storage format
function normalizeItemsArray(rawItems) {
  if (Array.isArray(rawItems)) return rawItems;
  if (typeof rawItems === 'string') {
    try {
      const parsed = JSON.parse(rawItems);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }
  return [];
}

// Build map of { item_code: total_purchased_qty } from a student's checklist (optionally skipping BUNDLE items managed by book_bundle_items)
function buildPurchasedQtyMap(items, skipBundleSource = false) {
  const map = {};
  for (const item of normalizeItemsArray(items)) {
    const isPurchased = item && (item.purchased === true || item.status === 'YES' || item.item_status === 'ISSUED');
    if (!isPurchased) continue;
    if (skipBundleSource && (item.source_type || '').toString().toUpperCase() === 'BUNDLE') continue;
    const code = (item.code || item.item_code || '').toString().trim().toUpperCase();
    if (!code) continue;
    const qty = Math.max(1, parseInt(item.qty) || 1);
    map[code] = (map[code] || 0) + qty;
  }
  return map;
}

// Adjust Main Warehouse Item.stock_qty directly for unbundled / OTHER student items
async function syncStockDelta(schoolId, oldItems, newItems, meta = {}) {
  const skipBundleSource = Boolean(meta.skipBundleSource);
  const oldMap = buildPurchasedQtyMap(oldItems, skipBundleSource);
  const newMap = buildPurchasedQtyMap(newItems, skipBundleSource);
  const allCodes = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);

  for (const code of allCodes) {
    const delta = (newMap[code] || 0) - (oldMap[code] || 0);
    if (delta === 0) continue;

    const item = await Item.findOne({ where: { item_code: code } });
    if (!item) continue;

    const currentStock = parseInt(item.stock_qty) || 0;
    const nextStock = Math.max(0, currentStock - delta);
    if (nextStock !== currentStock) {
      await item.update({ stock_qty: nextStock });
      await recordStockLog({
        item,
        actionType: delta > 0 ? 'STUDENT_SALE' : 'STUDENT_RETURN',
        qtyChange: nextStock - currentStock,
        previousStock: currentStock,
        newStock: nextStock,
        performedBy: meta.performedBy || 'Staff',
        remarks: meta.remarks || (delta > 0 ? 'Sold via student checklist' : 'Returned via student checklist')
      });
    }
  }
}

module.exports = {
  extractActorName,
  recordStockLog,
  normalizeItemsArray,
  buildPurchasedQtyMap,
  syncStockDelta
};
