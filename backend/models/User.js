const { DataTypes } = require('sequelize');
const sequelize = require('../database');

// User model for authentication, profile and role management
const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
    validate: { isEmail: true }
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false
  },
  role: {
    type: DataTypes.STRING,
    defaultValue: 'admin'
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  mobile_no: {
    type: DataTypes.STRING,
    allowNull: true
  },
  message_email: {
    type: DataTypes.STRING,
    allowNull: true
  },
  assigned_school_id: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  assigned_school_name: {
    type: DataTypes.STRING,
    allowNull: true
  },
  assigned_class_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: []
  },
  reset_token: {
    type: DataTypes.STRING,
    allowNull: true
  },
  reset_token_expiry: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'users',
  timestamps: true
});

module.exports = User;
