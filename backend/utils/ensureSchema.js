const { DataTypes, Op } = require('sequelize');
const { normalizeItemsArray } = require('./inventoryStock');

// Safely drop a legacy column in SQLite using native ALTER TABLE DROP COLUMN first, with QueryInterface fallback
async function safeDropColumn(sequelize, queryInterface, tableName, colName) {
  try {
    await sequelize.query(`ALTER TABLE "${tableName}" DROP COLUMN "${colName}"`);
  } catch (nativeErr) {
    console.warn(`Native DROP COLUMN notice (${tableName}.${colName}):`, nativeErr.message);
  }

  try {
    const desc = await queryInterface.describeTable(tableName);
    if (desc[colName]) {
      await queryInterface.removeColumn(tableName, colName);
    }
  } catch (fallbackErr) {
    console.warn(`Fallback removeColumn notice (${tableName}.${colName}):`, fallbackErr.message);
  }
}

// Backfill normalized SQL child tables from legacy JSON columns before dropping JSON columns
async function migrateLegacyJsonColumns(sequelize) {
  const queryInterface = sequelize.getQueryInterface();
  const { BookBundleItem, StudentItem, Item } = sequelize.models || {};

  // 1. Migrate book_bundles.items_json -> book_bundle_items & drop items_json
  try {
    const bundleDesc = await queryInterface.describeTable('book_bundles');
    if (bundleDesc.items_json && BookBundleItem) {
      const [rawBundles] = await sequelize.query(
        'SELECT id, items_json, prepared_qty, remaining_qty, issued_qty FROM book_bundles'
      );
      for (const b of rawBundles) {
        const existingCount = await BookBundleItem.count({ where: { bundle_id: b.id } });
        if (existingCount === 0) {
          const parsedItems = normalizeItemsArray(b.items_json);
          for (const it of parsedItems) {
            if (!it || !it.item_id) continue;
            const qtyPer = Math.max(1, parseInt(it.qty_per_bundle || it.qty) || 1);
            await BookBundleItem.create({
              bundle_id: b.id,
              item_id: it.item_id,
              item_code: (it.item_code || it.code || '').toString().toUpperCase(),
              item_name: it.name || it.item_name || it.item_code,
              item_type: it.item_type || 'BOOK',
              subject: it.subject || null,
              price: parseFloat(it.price) || 0,
              qty_per_bundle: qtyPer,
              prepared_qty: (parseInt(b.prepared_qty) || 0) * qtyPer,
              remaining_qty: (parseInt(b.remaining_qty) || 0) * qtyPer,
              issued_qty: (parseInt(b.issued_qty) || 0) * qtyPer
            });
          }
        }
      }
      await safeDropColumn(sequelize, queryInterface, 'book_bundles', 'items_json');
    }
  } catch (err) {
    console.warn('Migration notice (book_bundles.items_json):', err.message);
  }

  // 2. Migrate students.items_json -> student_items & drop items_json
  try {
    const stuDesc = await queryInterface.describeTable('students');
    if (stuDesc.items_json && StudentItem) {
      const [rawStudents] = await sequelize.query(
        'SELECT id, student_id, school_id, class_id, bundle_id, bundle_code, items_json FROM students'
      );
      const allDbItems = Item ? await Item.findAll({ attributes: ['id', 'item_code'], raw: true }) : [];
      const itemIdMap = {};
      allDbItems.forEach((it) => { itemIdMap[(it.item_code || '').toUpperCase()] = it.id; });

      for (const st of rawStudents) {
        const existingCount = await StudentItem.count({ where: { student_pk: st.id } });
        if (existingCount === 0) {
          const parsedItems = normalizeItemsArray(st.items_json);
          for (const entry of parsedItems) {
            if (!entry) continue;
            const code = (entry.code || entry.item_code || '').toString().trim().toUpperCase();
            if (!code) continue;
            const rawSt = (entry.item_status || entry.status || '').toString().trim().toUpperCase();
            const status = (rawSt === 'ISSUED' || entry.purchased === true || rawSt === 'YES')
              ? 'ISSUED'
              : (rawSt === 'DECLINED' ? 'DECLINED' : 'PENDING');
            const qty = Math.max(1, parseInt(entry.qty) || 1);
            const price = parseFloat(entry.price) || 0;
            const sourceType = entry.source_type === 'OTHER' ? 'OTHER' : 'BUNDLE';

            await StudentItem.findOrCreate({
              where: { student_pk: st.id, item_code: code },
              defaults: {
                student_pk: st.id,
                student_id: st.student_id,
                school_id: st.school_id,
                class_id: st.class_id,
                bundle_id: sourceType === 'BUNDLE' ? (entry.bundle_id || st.bundle_id || null) : null,
                bundle_code: sourceType === 'BUNDLE' ? (entry.bundle_code || st.bundle_code || null) : null,
                item_id: entry.item_id || itemIdMap[code] || null,
                item_code: code,
                item_name: entry.name || entry.item_name || code,
                item_type: entry.item_type || 'BOOK',
                subject: entry.subject || null,
                source_type: sourceType,
                qty,
                price,
                status,
                subtotal: status === 'ISSUED' ? (parseFloat(entry.subtotal) || price * qty) : 0
              }
            });
          }
        }
      }
      await safeDropColumn(sequelize, queryInterface, 'students', 'items_json');
    }
  } catch (err) {
    console.warn('Migration notice (students.items_json):', err.message);
  }
}

// Remove stale orphan references left behind from earlier school or book deletions
async function cleanupOrphanedReferences(sequelize) {
  const {
    School,
    Item,
    User,
    BookBundle,
    Student,
    ItemStockLog
  } = sequelize.models || {};

  if (!School || !Item) return;

  try {
    const [schools, items] = await Promise.all([
      School.findAll({ attributes: ['id'], raw: true }),
      Item.findAll({ attributes: ['id'], raw: true })
    ]);

    const validSchoolIds = schools.map((s) => s.id);
    const validItemIds = items.map((i) => i.id);

    const missingSchoolWhere = validSchoolIds.length > 0
      ? { [Op.notIn]: validSchoolIds }
      : { [Op.ne]: null };
    const missingItemWhere = validItemIds.length > 0
      ? { [Op.notIn]: validItemIds }
      : { [Op.ne]: null };

    if (User) {
      await User.update(
        { assigned_school_id: null, assigned_school_name: null },
        {
          where: {
            assigned_school_id: validSchoolIds.length > 0
              ? { [Op.ne]: null, [Op.notIn]: validSchoolIds }
              : { [Op.ne]: null }
          }
        }
      );
    }

    if (Student) {
      await Student.destroy({ where: { school_id: missingSchoolWhere } });
    }

    if (BookBundle) {
      await BookBundle.destroy({ where: { school_id: missingSchoolWhere } });
    }

    const { BookBundleLog, BookBundleItem, StudentItem } = sequelize.models || {};
    if (BookBundleLog) {
      await BookBundleLog.destroy({ where: { school_id: missingSchoolWhere } });
    }
    if (BookBundleItem) {
      const validBundleIds = BookBundle
        ? (await BookBundle.findAll({ attributes: ['id'], raw: true })).map((b) => b.id)
        : [];
      const missingBundleWhere = validBundleIds.length > 0
        ? { [Op.notIn]: validBundleIds }
        : { [Op.ne]: null };
      await BookBundleItem.destroy({ where: { bundle_id: missingBundleWhere } });
    }
    if (StudentItem) {
      const validStudentPks = Student
        ? (await Student.findAll({ attributes: ['id'], raw: true })).map((st) => st.id)
        : [];
      const missingStudentWhere = validStudentPks.length > 0
        ? { [Op.notIn]: validStudentPks }
        : { [Op.ne]: null };
      await StudentItem.destroy({ where: { student_pk: missingStudentWhere } });
    }

    if (ItemStockLog) {
      await ItemStockLog.destroy({ where: { item_id: missingItemWhere } });
    }
  } catch (err) {
    console.warn('Orphan cleanup notice:', err.message);
  }
}

// Safely add new columns to existing SQLite tables without losing data
async function ensureSchemaColumns(sequelize) {
  const queryInterface = sequelize.getQueryInterface();

  try {
    const itemsDesc = await queryInterface.describeTable('items');
    if (!itemsDesc.school_id) {
      await queryInterface.addColumn('items', 'school_id', {
        type: DataTypes.INTEGER,
        allowNull: true
      });
    }
    if (!itemsDesc.school_name) {
      await queryInterface.addColumn('items', 'school_name', {
        type: DataTypes.STRING,
        allowNull: true
      });
    }
  } catch (err) {
    console.warn('Schema migration notice (items):', err.message);
  }

  try {
    const usersDesc = await queryInterface.describeTable('users');
    if (!usersDesc.assigned_school_id) {
      await queryInterface.addColumn('users', 'assigned_school_id', {
        type: DataTypes.INTEGER,
        allowNull: true
      });
    }
    if (!usersDesc.assigned_school_name) {
      await queryInterface.addColumn('users', 'assigned_school_name', {
        type: DataTypes.STRING,
        allowNull: true
      });
    }
    if (!usersDesc.assigned_class_ids) {
      await queryInterface.addColumn('users', 'assigned_class_ids', {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: []
      });
    }
  } catch (err) {
    console.warn('Schema migration notice (users):', err.message);
  }

  try {
    const studentsDesc = await queryInterface.describeTable('students');
    if (!studentsDesc.bundle_id) {
      await queryInterface.addColumn('students', 'bundle_id', {
        type: DataTypes.INTEGER,
        allowNull: true
      });
    }
    if (!studentsDesc.bundle_code) {
      await queryInterface.addColumn('students', 'bundle_code', {
        type: DataTypes.STRING,
        allowNull: true
      });
    }
    if (!studentsDesc.bundle_name) {
      await queryInterface.addColumn('students', 'bundle_name', {
        type: DataTypes.STRING,
        allowNull: true
      });
    }
  } catch (err) {
    console.warn('Schema migration notice (students):', err.message);
  }

  try {
    const bundleItemsDesc = await queryInterface.describeTable('book_bundle_items');
    if (!bundleItemsDesc.prepared_qty) {
      await queryInterface.addColumn('book_bundle_items', 'prepared_qty', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      });
    }
    if (!bundleItemsDesc.remaining_qty) {
      await queryInterface.addColumn('book_bundle_items', 'remaining_qty', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      });
    }
    if (!bundleItemsDesc.issued_qty) {
      await queryInterface.addColumn('book_bundle_items', 'issued_qty', {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      });
    }
  } catch (err) {
    console.warn('Schema migration notice (book_bundle_items):', err.message);
  }

  try {
    const studentItemsDesc = await queryInterface.describeTable('student_items');
    if (!studentItemsDesc.due_paid) {
      await queryInterface.addColumn('student_items', 'due_paid', {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      });
    }
  } catch (err) {
    console.warn('Schema migration notice (student_items):', err.message);
  }

  // Drop deprecated tables replaced by the clean Items -> Bundles -> Students flow
  for (const deprecatedTable of ['master_roles', 'school_stocks', 'school_dispatch_logs']) {
    try {
      await queryInterface.dropTable(deprecatedTable);
    } catch (err) {
      console.warn(`Table cleanup notice (${deprecatedTable}):`, err.message);
    }
  }

  await migrateLegacyJsonColumns(sequelize);
  await cleanupOrphanedReferences(sequelize);
}

module.exports = { ensureSchemaColumns };
