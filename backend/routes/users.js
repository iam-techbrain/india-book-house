const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { User, School } = require('../models');
const { sendSuccess, sendError } = require('../utils/response');

// Normalize class_ids into a sorted array of unique positive integers
function normalizeClassIds(raw) {
  let list = raw;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (e) { list = []; }
  }
  if (!Array.isArray(list)) return [];
  const unique = new Set();
  for (const val of list) {
    const num = parseInt(val);
    if (!isNaN(num) && num > 0) unique.add(num);
  }
  return Array.from(unique).sort((a, b) => a - b);
}

// Fetch all users / staff with their assigned school and classes
router.get('/', async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: [
        'id',
        'name',
        'email',
        'role',
        'mobile_no',
        'address',
        'assigned_school_id',
        'assigned_school_name',
        'assigned_class_ids',
        'createdAt'
      ],
      order: [['id', 'ASC']]
    });

    const formatted = users.map((u) => {
      const json = u.toJSON();
      return {
        ...json,
        assigned_class_ids: normalizeClassIds(json.assigned_class_ids)
      };
    });

    return sendSuccess(res, formatted, 'Users fetched successfully', 200, { total: formatted.length });
  } catch (error) {
    return sendError(res, 'Failed to fetch users', 500, error.message);
  }
});

// Create a new user / staff account with school and class assignment
router.post('/', async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role,
      mobile_no,
      address,
      assigned_school_id,
      assigned_class_ids
    } = req.body;

    if (!name || !email || !password) {
      return sendError(res, 'Name, email, and password are required', 400);
    }

    const cleanEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ where: { email: cleanEmail } });
    if (existing) {
      return sendError(res, `User with email "${cleanEmail}" already exists`, 409);
    }

    let schoolObj = null;
    if (assigned_school_id) {
      const parsedSid = parseInt(assigned_school_id);
      if (!isNaN(parsedSid) && parsedSid > 0) {
        schoolObj = await School.findByPk(parsedSid);
      }
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const created = await User.create({
      name: name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      role: role ? role.toLowerCase().trim() : 'staff',
      mobile_no: mobile_no ? mobile_no.trim() : null,
      address: address ? address.trim() : null,
      message_email: cleanEmail,
      assigned_school_id: schoolObj ? schoolObj.id : null,
      assigned_school_name: schoolObj ? schoolObj.name : null,
      assigned_class_ids: normalizeClassIds(assigned_class_ids)
    });

    return sendSuccess(res, {
      id: created.id,
      name: created.name,
      email: created.email,
      role: created.role,
      mobile_no: created.mobile_no,
      address: created.address,
      assigned_school_id: created.assigned_school_id,
      assigned_school_name: created.assigned_school_name,
      assigned_class_ids: normalizeClassIds(created.assigned_class_ids)
    }, `User "${created.name}" created successfully`, 201);
  } catch (error) {
    return sendError(res, 'Failed to create user', 500, error.message);
  }
});

// Update user profile, role, password, assigned school, and assigned classes
router.put('/:id', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    const {
      name,
      email,
      password,
      role,
      mobile_no,
      address,
      assigned_school_id,
      assigned_class_ids
    } = req.body;

    let nextEmail = user.email;
    if (email && email.toLowerCase().trim() !== user.email) {
      nextEmail = email.toLowerCase().trim();
      const dup = await User.findOne({ where: { email: nextEmail } });
      if (dup) {
        return sendError(res, `Email "${nextEmail}" is already registered`, 409);
      }
    }

    let nextSchoolId = user.assigned_school_id;
    let nextSchoolName = user.assigned_school_name;
    if (assigned_school_id !== undefined) {
      if (!assigned_school_id) {
        nextSchoolId = null;
        nextSchoolName = null;
      } else {
        const parsedSid = parseInt(assigned_school_id);
        const sch = !isNaN(parsedSid) ? await School.findByPk(parsedSid) : null;
        nextSchoolId = sch ? sch.id : null;
        nextSchoolName = sch ? sch.name : null;
      }
    }

    let nextPassword = user.password;
    if (password && password.toString().trim() !== '') {
      const salt = await bcrypt.genSalt(10);
      nextPassword = await bcrypt.hash(password.toString(), salt);
    }

    await user.update({
      name: name ? name.trim() : user.name,
      email: nextEmail,
      password: nextPassword,
      role: role ? role.toLowerCase().trim() : user.role,
      mobile_no: mobile_no !== undefined ? (mobile_no ? mobile_no.trim() : null) : user.mobile_no,
      address: address !== undefined ? (address ? address.trim() : null) : user.address,
      assigned_school_id: nextSchoolId,
      assigned_school_name: nextSchoolName,
      assigned_class_ids: assigned_class_ids !== undefined
        ? normalizeClassIds(assigned_class_ids)
        : normalizeClassIds(user.assigned_class_ids)
    });

    return sendSuccess(res, {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      mobile_no: user.mobile_no,
      address: user.address,
      assigned_school_id: user.assigned_school_id,
      assigned_school_name: user.assigned_school_name,
      assigned_class_ids: normalizeClassIds(user.assigned_class_ids)
    }, `User "${user.name}" updated successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to update user', 500, error.message);
  }
});

// Delete user / staff account
router.delete('/:id', async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) {
      return sendError(res, 'User not found', 404);
    }

    if (user.role === 'admin') {
      const adminCount = await User.count({ where: { role: 'admin' } });
      if (adminCount <= 1) {
        return sendError(res, 'Cannot delete the last administrator account', 400);
      }
    }

    const userName = user.name;
    await user.destroy();
    return sendSuccess(res, null, `User "${userName}" deleted successfully`, 200);
  } catch (error) {
    return sendError(res, 'Failed to delete user', 500, error.message);
  }
});

module.exports = router;
