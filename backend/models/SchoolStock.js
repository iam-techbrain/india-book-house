const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// Tracks books/items allocated and dispatched from the main warehouse to each school
const SchoolStock = sequelize.define('SchoolStock', {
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
  item_type: {
    type: DataTypes.STRING,
    defaultValue: 'BOOK'
  },
  class_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  class_grade: {
    type: DataTypes.STRING,
    allowNull: true
  },
  price: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0
  },
  dispatched_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  remaining_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  sold_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  returned_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  }
}, {
  tableName: 'school_stocks',
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ['school_id', 'item_id']
    }
  ]
});

module.exports = SchoolStock;
