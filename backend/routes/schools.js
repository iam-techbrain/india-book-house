const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { School, Student, Item, User, BookBundle, BookBundleLog } = require('../models');
const { sendSuccess, sendError } = require('../utils/response');

// Fetch all registered schools with real enrolled student counts and dispatch metrics
router.get('/', async (req, res) => {
  try {
    const schools = await School.findAll({ order: [['id', 'ASC']] });

    const enrichedSchools = await Promise.all(
      schools.map(async (school) => {
        const schoolJson = school.toJSON();
        const studentsCount = await Student.count({ where: { school_id: school.id } });
        const deliveredCount = await Student.count({
          where: {
            school_id: school.id,
            [Op.or]: [
              { delivery_status: 'DELIVERED' },
              { payment_status: 'PAID' }
            ]
          }
        });

        return {
          ...schoolJson,
          students_count: studentsCount,
          delivered_books_count: deliveredCount
        };
      })
    );

    return sendSuccess(res, enrichedSchools, 'Schools fetched successfully', 200, { total: enrichedSchools.length });
  } catch (error) {
    return sendError(res, 'Failed to fetch schools', 500, error.message);
  }
});

// Fetch single school details by numeric ID
router.get('/:id', async (req, res) => {
  try {
    const school = await School.findByPk(req.params.id);
    if (!school) {
      return sendError(res, 'School not found', 404);
    }
    return sendSuccess(res, school, 'School details fetched successfully', 200);
  } catch (error) {
    return sendError(res, 'Failed to fetch school details', 500, error.message);
  }
});

// Register a new school profile
router.post('/', async (req, res) => {
  try {
    const { code, name, address, board_type, curriculum, status, date } = req.body;

    if (!code || !name) {
      return sendError(res, 'School code and school name are required', 400);
    }

    const cleanCode = code.trim().toUpperCase();

    // Check duplicate school code
    const existing = await School.findOne({ where: { code: cleanCode } });
    if (existing) {
      return sendError(res, `School with code "${cleanCode}" already exists (${existing.name})`, 409);
    }

    const newSchool = await School.create({
      code: cleanCode,
      name: name.trim(),
      address: address ? address.trim() : null,
      board_type: board_type ? board_type.trim().toUpperCase() : 'CBSE',
      curriculum: curriculum ? curriculum.trim() : 'NCERT',
      status: status ? status.trim().toUpperCase() : 'ACTIVE',
      entry_date: date || new Date().toISOString().split('T')[0]
    });

    return sendSuccess(res, newSchool, 'School registered successfully', 201);
  } catch (error) {
    return sendError(res, 'Failed to register school', 500, error.message);
  }
});

// Update school profile
router.put('/:id', async (req, res) => {
  try {
    const school = await School.findByPk(req.params.id);
    if (!school) {
      return sendError(res, 'School not found', 404);
    }

    const { code, name, address, board_type, curriculum, status } = req.body;

    // Check duplicate code if changed
    if (code && code.trim().toUpperCase() !== school.code) {
      const existing = await School.findOne({ where: { code: code.trim().toUpperCase() } });
      if (existing) {
        return sendError(res, `School with code "${code.trim().toUpperCase()}" already exists`, 409);
      }
    }

    const oldName = school.name;
    const nextName = name ? name.trim() : school.name;

    await school.update({
      code: code ? code.trim().toUpperCase() : school.code,
      name: nextName,
      address: address !== undefined ? address : school.address,
      board_type: board_type ? board_type.trim().toUpperCase() : school.board_type,
      curriculum: curriculum ? curriculum.trim() : school.curriculum,
      status: status ? status.trim().toUpperCase() : school.status
    });

    if (nextName !== oldName) {
      await Promise.all([
        Item.update({ school_name: nextName }, { where: { school_id: school.id } }),
        Student.update({ school_name: nextName }, { where: { school_id: school.id } }),
        User.update({ assigned_school_name: nextName }, { where: { assigned_school_id: school.id } }),
        BookBundle.update({ school_name: nextName }, { where: { school_id: school.id } }),
        BookBundleLog.update({ school_name: nextName }, { where: { school_id: school.id } })
      ]);
    }

    return sendSuccess(res, school, `School "${school.name}" updated successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to update school', 500, error.message);
  }
});

// Delete school profile by ID (blocked if students, assigned staff, or school stock exist)
router.delete('/:id', async (req, res) => {
  try {
    const school = await School.findByPk(req.params.id);
    if (!school) {
      return sendError(res, 'School not found', 404);
    }

    const [studentsCount, assignedUsers, legacyItemsCount, bundlesCount] = await Promise.all([
      Student.count({ where: { school_id: school.id } }),
      User.findAll({ where: { assigned_school_id: school.id }, attributes: ['id', 'name', 'email'] }),
      Item.count({ where: { school_id: school.id } }),
      BookBundle.count({ where: { school_id: school.id } })
    ]);

    const blockers = [];
    if (studentsCount > 0) {
      blockers.push(`${studentsCount} enrolled student(s) (delete from Manage Students)`);
    }
    if (assignedUsers.length > 0) {
      const staffNames = assignedUsers.map((u) => u.name).slice(0, 3).join(', ');
      const extra = assignedUsers.length > 3 ? ` +${assignedUsers.length - 3} more` : '';
      blockers.push(`${assignedUsers.length} assigned staff user(s) [${staffNames}${extra}] (unassign or delete in Manage Staff & Users)`);
    }
    if (bundlesCount > 0) {
      blockers.push(`${bundlesCount} book bundle(s) (delete in Manage School > Bundles)`);
    }
    if (legacyItemsCount > 0) {
      blockers.push(`${legacyItemsCount} inventory item(s) directly linked to this school`);
    }

    if (blockers.length > 0) {
      return sendError(
        res,
        `DELETION BLOCKED: School "${school.name}" (${school.code}) cannot be deleted until linked records are removed: ${blockers.join(' • ')}`,
        409,
        'School has linked students, assigned staff, or bundle records',
        null,
        {
          blocked: true,
          students_count: studentsCount,
          assigned_staff_count: assignedUsers.length,
          legacy_items_count: legacyItemsCount
        }
      );
    }

    const schoolName = school.name;
    await BookBundleLog.destroy({ where: { school_id: school.id } });
    await school.destroy();

    return sendSuccess(res, null, `School "${schoolName}" deleted successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to delete school', 500, error.message);
  }
});

module.exports = router;
