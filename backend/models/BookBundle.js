const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// School + Class book package/bundle header (line items stored cleanly in book_bundle_items table)
const BookBundle = sequelize.define('BookBundle', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  bundle_code: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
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
  bundle_price: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0
  },
  prepared_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  remaining_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  issued_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'ACTIVE'
  }
}, {
  tableName: 'book_bundles',
  timestamps: true
});

module.exports = BookBundle;
