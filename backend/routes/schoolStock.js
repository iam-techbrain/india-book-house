const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { sequelize, School, Item, SchoolStock, SchoolDispatchLog, ItemStockLog } = require('../models');
const { sendSuccess, sendError } = require('../utils/response');
const { extractActorName } = require('../utils/inventoryStock');

// Fetch school-wise allocated stock balances
router.get('/', async (req, res) => {
  try {
    const { school_id, class_id, search } = req.query;
    const andConditions = [];

    if (school_id && school_id !== 'ALL') {
      const parsedSchoolId = parseInt(school_id);
      if (!isNaN(parsedSchoolId)) andConditions.push({ school_id: parsedSchoolId });
    }

    if (class_id) {
      const parsedClassId = parseInt(class_id.toString().replace(/[^0-9]/g, ''));
      if (!isNaN(parsedClassId)) andConditions.push({ class_id: parsedClassId });
    }

    if (search && search.trim() !== '') {
      const q = `%${search.trim()}%`;
      andConditions.push({
        [Op.or]: [
          { item_code: { [Op.like]: q } },
          { item_name: { [Op.like]: q } },
          { school_name: { [Op.like]: q } }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};

    const stocks = await SchoolStock.findAll({
      where: whereClause,
      order: [['school_id', 'ASC'], ['class_id', 'ASC'], ['item_code', 'ASC']]
    });

    const summary = stocks.reduce((acc, s) => {
      acc.total_dispatched += parseInt(s.dispatched_qty) || 0;
      acc.total_remaining += parseInt(s.remaining_qty) || 0;
      acc.total_sold += parseInt(s.sold_qty) || 0;
      acc.total_returned += parseInt(s.returned_qty) || 0;
      return acc;
    }, {
      total_titles: stocks.length,
      total_dispatched: 0,
      total_remaining: 0,
      total_sold: 0,
      total_returned: 0
    });

    return sendSuccess(res, { summary, stocks }, 'School stock fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch school stock', 500, error.message);
  }
});

// Dispatch one or multiple items from Main Warehouse to a School
router.post('/dispatch', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { school_id, items, item_id, qty, staff_name, challan_no, remarks } = req.body;

    const parsedSchoolId = parseInt(school_id);
    if (isNaN(parsedSchoolId)) {
      await transaction.rollback();
      return sendError(res, 'Please select a valid target school', 400);
    }

    const school = await School.findByPk(parsedSchoolId, { transaction });
    if (!school) {
      await transaction.rollback();
      return sendError(res, 'Selected school not found', 404);
    }

    const dispatchList = Array.isArray(items) && items.length > 0
      ? items
      : (item_id ? [{ item_id, qty }] : []);

    const validEntries = dispatchList
      .map((entry) => ({
        item_id: parseInt(entry.item_id),
        qty: parseInt(entry.qty)
      }))
      .filter((entry) => !isNaN(entry.item_id) && !isNaN(entry.qty) && entry.qty > 0);

    if (validEntries.length === 0) {
      await transaction.rollback();
      return sendError(res, 'Please add at least one book/item with quantity > 0', 400);
    }

    const actor = extractActorName(req);
    const cleanStaff = staff_name ? staff_name.toString().trim() : null;
    const cleanChallan = challan_no ? challan_no.toString().trim() : null;
    const cleanRemarks = remarks ? remarks.toString().trim() : null;

    const results = [];

    for (const entry of validEntries) {
      const item = await Item.findByPk(entry.item_id, { transaction });
      if (!item) {
        await transaction.rollback();
        return sendError(res, `Item #${entry.item_id} not found in warehouse`, 404);
      }

      const warehouseStock = parseInt(item.stock_qty) || 0;
      if (warehouseStock < entry.qty) {
        await transaction.rollback();
        return sendError(
          res,
          `Insufficient warehouse stock for "${item.name}" (${item.item_code}). Available: ${warehouseStock}, Requested: ${entry.qty}`,
          400
        );
      }

      // 1. Deduct from Main Warehouse & log DISPATCH_OUT
      const nextWarehouseStock = warehouseStock - entry.qty;
      await item.update({ stock_qty: nextWarehouseStock }, { transaction });

      const godownNoteParts = [`Sent to ${school.name}`];
      if (cleanStaff) godownNoteParts.push(`Staff: ${cleanStaff}`);
      if (cleanChallan) godownNoteParts.push(`Challan: ${cleanChallan}`);
      if (cleanRemarks) godownNoteParts.push(cleanRemarks);

      await ItemStockLog.create({
        item_id: item.id,
        item_code: item.item_code,
        item_name: item.name,
        action_type: 'DISPATCH_OUT',
        qty_change: -entry.qty,
        previous_stock: warehouseStock,
        new_stock: nextWarehouseStock,
        performed_by: actor,
        remarks: godownNoteParts.join(' | ')
      }, { transaction });

      // 2. Upsert SchoolStock & log DISPATCH_IN
      let schoolStock = await SchoolStock.findOne({
        where: { school_id: school.id, item_id: item.id },
        transaction
      });

      const prevSchoolRem = schoolStock ? (parseInt(schoolStock.remaining_qty) || 0) : 0;
      const nextSchoolRem = prevSchoolRem + entry.qty;

      if (schoolStock) {
        await schoolStock.update({
          school_name: school.name,
          item_code: item.item_code,
          item_name: item.name,
          item_type: item.item_type,
          class_id: item.class_id,
          class_grade: item.class_grade,
          price: parseFloat(item.price) || 0,
          dispatched_qty: (parseInt(schoolStock.dispatched_qty) || 0) + entry.qty,
          remaining_qty: nextSchoolRem
        }, { transaction });
      } else {
        schoolStock = await SchoolStock.create({
          school_id: school.id,
          school_name: school.name,
          item_id: item.id,
          item_code: item.item_code,
          item_name: item.name,
          item_type: item.item_type,
          class_id: item.class_id,
          class_grade: item.class_grade,
          price: parseFloat(item.price) || 0,
          dispatched_qty: entry.qty,
          remaining_qty: nextSchoolRem,
          sold_qty: 0,
          returned_qty: 0
        }, { transaction });
      }

      await SchoolDispatchLog.create({
        school_id: school.id,
        school_name: school.name,
        item_id: item.id,
        item_code: item.item_code,
        item_name: item.name,
        action_type: 'DISPATCH_IN',
        qty_change: entry.qty,
        previous_stock: prevSchoolRem,
        new_stock: nextSchoolRem,
        staff_name: cleanStaff,
        challan_no: cleanChallan,
        performed_by: actor,
        remarks: cleanRemarks || 'Dispatched from main warehouse'
      }, { transaction });

      results.push(schoolStock);
    }

    await transaction.commit();
    return sendSuccess(
      res,
      results,
      `Dispatched ${results.length} item(s) to ${school.name} successfully`,
      201
    );
  } catch (error) {
    await transaction.rollback();
    return sendError(res, 'Failed to dispatch books to school', 500, error.message);
  }
});

// Return unsold books from a School back to Main Warehouse
router.post('/return', async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { school_id, item_id, qty, staff_name, challan_no, remarks } = req.body;
    const parsedSchoolId = parseInt(school_id);
    const parsedItemId = parseInt(item_id);
    const returnQty = parseInt(qty);

    if (isNaN(parsedSchoolId) || isNaN(parsedItemId) || isNaN(returnQty) || returnQty <= 0) {
      await transaction.rollback();
      return sendError(res, 'Valid school_id, item_id, and positive return qty are required', 400);
    }

    const schoolStock = await SchoolStock.findOne({
      where: { school_id: parsedSchoolId, item_id: parsedItemId },
      transaction
    });
    if (!schoolStock) {
      await transaction.rollback();
      return sendError(res, 'No allocated stock found for this book at the selected school', 404);
    }

    const prevSchoolRem = parseInt(schoolStock.remaining_qty) || 0;
    if (prevSchoolRem < returnQty) {
      await transaction.rollback();
      return sendError(
        res,
        `Cannot return ${returnQty} units. School remaining stock is only ${prevSchoolRem}.`,
        400
      );
    }

    const item = await Item.findByPk(parsedItemId, { transaction });
    if (!item) {
      await transaction.rollback();
      return sendError(res, 'Warehouse item not found', 404);
    }

    const actor = extractActorName(req);
    const cleanStaff = staff_name ? staff_name.toString().trim() : null;
    const cleanChallan = challan_no ? challan_no.toString().trim() : null;
    const cleanRemarks = remarks ? remarks.toString().trim() : null;

    // 1. Deduct from SchoolStock & log RETURN_OUT
    const nextSchoolRem = prevSchoolRem - returnQty;
    await schoolStock.update({
      remaining_qty: nextSchoolRem,
      returned_qty: (parseInt(schoolStock.returned_qty) || 0) + returnQty
    }, { transaction });

    await SchoolDispatchLog.create({
      school_id: schoolStock.school_id,
      school_name: schoolStock.school_name,
      item_id: schoolStock.item_id,
      item_code: schoolStock.item_code,
      item_name: schoolStock.item_name,
      action_type: 'RETURN_OUT',
      qty_change: -returnQty,
      previous_stock: prevSchoolRem,
      new_stock: nextSchoolRem,
      staff_name: cleanStaff,
      challan_no: cleanChallan,
      performed_by: actor,
      remarks: cleanRemarks || 'Returned unsold stock to warehouse'
    }, { transaction });

    // 2. Restore back to Main Warehouse & log RETURN_IN
    const prevWarehouseStock = parseInt(item.stock_qty) || 0;
    const nextWarehouseStock = prevWarehouseStock + returnQty;
    await item.update({ stock_qty: nextWarehouseStock }, { transaction });

    const returnNoteParts = [`Returned from ${schoolStock.school_name}`];
    if (cleanStaff) returnNoteParts.push(`Staff: ${cleanStaff}`);
    if (cleanChallan) returnNoteParts.push(`Challan: ${cleanChallan}`);
    if (cleanRemarks) returnNoteParts.push(cleanRemarks);

    await ItemStockLog.create({
      item_id: item.id,
      item_code: item.item_code,
      item_name: item.name,
      action_type: 'RETURN_IN',
      qty_change: returnQty,
      previous_stock: prevWarehouseStock,
      new_stock: nextWarehouseStock,
      performed_by: actor,
      remarks: returnNoteParts.join(' | ')
    }, { transaction });

    await transaction.commit();
    return sendSuccess(
      res,
      schoolStock,
      `Returned ${returnQty} unit(s) of "${schoolStock.item_name}" from ${schoolStock.school_name} to warehouse`,
      200
    );
  } catch (error) {
    await transaction.rollback();
    return sendError(res, 'Failed to return stock to warehouse', 500, error.message);
  }
});

// Fetch chronological School Dispatch, Sale, and Return audit logs
router.get('/logs', async (req, res) => {
  try {
    const { school_id, item_id, action_type, start_date, end_date, search } = req.query;
    const andConditions = [];

    if (school_id && school_id !== 'ALL') {
      const parsedSchoolId = parseInt(school_id);
      if (!isNaN(parsedSchoolId)) andConditions.push({ school_id: parsedSchoolId });
    }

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
          { school_name: { [Op.like]: q } },
          { staff_name: { [Op.like]: q } },
          { challan_no: { [Op.like]: q } },
          { performed_by: { [Op.like]: q } },
          { remarks: { [Op.like]: q } }
        ]
      });
    }

    const whereClause = andConditions.length > 0 ? { [Op.and]: andConditions } : {};

    const logs = await SchoolDispatchLog.findAll({
      where: whereClause,
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      limit: 500
    });

    const summary = logs.reduce((acc, l) => {
      if (l.action_type === 'DISPATCH_IN') acc.total_dispatched_in += Math.abs(l.qty_change);
      else if (l.action_type === 'RETURN_OUT') acc.total_returned_out += Math.abs(l.qty_change);
      else if (l.action_type === 'STUDENT_SALE') acc.total_sold += Math.abs(l.qty_change);
      else if (l.action_type === 'STUDENT_RETURN') acc.total_sold = Math.max(0, acc.total_sold - Math.abs(l.qty_change));
      return acc;
    }, {
      logs_count: logs.length,
      total_dispatched_in: 0,
      total_returned_out: 0,
      total_sold: 0
    });

    return sendSuccess(res, { summary, logs }, 'School dispatch logs fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch school dispatch logs', 500, error.message);
  }
});

// Remove a school stock allocation row once remaining stock at school is 0
router.delete('/:id', async (req, res) => {
  try {
    const schoolStock = await SchoolStock.findByPk(req.params.id);
    if (!schoolStock) {
      return sendError(res, 'School stock record not found', 404);
    }

    const remaining = parseInt(schoolStock.remaining_qty) || 0;
    if (remaining > 0) {
      return sendError(
        res,
        `DELETION BLOCKED: Cannot remove "${schoolStock.item_name}" from ${schoolStock.school_name} because ${remaining} unsold unit(s) remain at school. First use "Return" to send remaining stock back to Main Warehouse.`,
        409,
        `Remaining stock at school: ${remaining}`,
        null,
        { blocked: true, remaining_qty: remaining }
      );
    }

    const itemName = schoolStock.item_name;
    const schoolName = schoolStock.school_name;
    await SchoolDispatchLog.destroy({
      where: {
        school_id: schoolStock.school_id,
        item_id: schoolStock.item_id
      }
    });
    await schoolStock.destroy();

    return sendSuccess(res, null, `Removed "${itemName}" from ${schoolName}`, 200);
  } catch (error) {
    return sendError(res, 'Failed to remove school stock record', 500, error.message);
  }
});

module.exports = router;
