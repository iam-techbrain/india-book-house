const sequelize = require('../database');
const User = require('./User');
const School = require('./School');
const BookBundle = require('./BookBundle');
const BookBundleItem = require('./BookBundleItem');
const BookBundleLog = require('./BookBundleLog');
const Item = require('./Item');
const ItemStockLog = require('./ItemStockLog');
const Student = require('./Student');
const StudentItem = require('./StudentItem');
const {
  ItemType,
  ClassGrade,
  Subject,
  AuthorPublisher,
  BoardType,
  Curriculum
} = require('./masters');

// Export all active database models and connection instance
module.exports = {
  sequelize,
  User,
  School,
  BookBundle,
  BookBundleItem,
  BookBundleLog,
  Item,
  ItemStockLog,
  Student,
  StudentItem,
  ItemType,
  ClassGrade,
  Subject,
  AuthorPublisher,
  BoardType,
  Curriculum
};
