const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// Audit log tracking bundle creation, packing additions, student issuance, and reversions
const BookBundleLog = sequelize.define('BookBundleLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  bundle_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  bundle_code: {
    type: DataTypes.STRING,
    allowNull: false
  },
  bundle_name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  school_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  school_name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  class_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  class_grade: {
    type: DataTypes.STRING,
    allowNull: false
  },
  action_type: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'BUNDLE_PACKED'
  },
  qty_change: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  previous_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  new_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  student_pk: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  student_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  student_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  staff_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  performed_by: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Admin'
  },
  remarks: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'book_bundle_logs',
  timestamps: true
});

module.exports = BookBundleLog;
