const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// Normalized per-item rows for each BookBundle with individual prepared, remaining, and issued quantities
const BookBundleItem = sequelize.define('BookBundleItem', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  bundle_id: {
    type: DataTypes.INTEGER,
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
  item_type: {
    type: DataTypes.STRING,
    defaultValue: 'BOOK'
  },
  subject: {
    type: DataTypes.STRING,
    allowNull: true
  },
  price: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0
  },
  qty_per_bundle: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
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
  }
}, {
  tableName: 'book_bundle_items',
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ['bundle_id', 'item_id']
    }
  ]
});

module.exports = BookBundleItem;
