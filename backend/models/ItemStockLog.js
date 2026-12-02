const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// Audit log tracking every inventory stock addition, adjustment, upload, and sale
const ItemStockLog = sequelize.define('ItemStockLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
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
    defaultValue: 'STOCK_ADDED'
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
  tableName: 'item_stock_logs',
  timestamps: true
});

module.exports = ItemStockLog;
