const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// Dedicated school challan/dispatch log tracking dispatches, student sales, and returns
const SchoolDispatchLog = sequelize.define('SchoolDispatchLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  school_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  school_name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  item_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  item_code: {
    type: DataTypes.STRING,
    allowNull: false
  },
  item_name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  action_type: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'DISPATCH_IN'
  },
  qty_change: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  previous_stock: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  new_stock: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  staff_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  challan_no: {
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
  tableName: 'school_dispatch_logs',
  timestamps: true
});

module.exports = SchoolDispatchLog;
