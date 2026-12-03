const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// Individual per-student book/stationery item tracking (ISSUED, PENDING, or DECLINED)
const StudentItem = sequelize.define('StudentItem', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  student_pk: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  student_id: {
    type: DataTypes.STRING,
    allowNull: false
  },
  school_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  class_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  bundle_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  bundle_code: {
    type: DataTypes.STRING,
    allowNull: true
  },
  item_id: {
    type: DataTypes.INTEGER,
    allowNull: true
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
  source_type: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'BUNDLE'
  },
  qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1
  },
  price: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'PENDING'
  },
  due_paid: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  subtotal: {
    type: DataTypes.FLOAT,
    allowNull: false,
    defaultValue: 0
  },
  issued_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  updated_by: {
    type: DataTypes.STRING,
    allowNull: true
  },
  remarks: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'student_items',
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ['student_pk', 'item_code']
    },
    {
      fields: ['school_id', 'class_id']
    },
    {
      fields: ['status']
    }
  ]
});

module.exports = StudentItem;
