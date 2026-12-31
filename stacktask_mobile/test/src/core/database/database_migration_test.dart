import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/database/migrations/migrations_barrel.dart';
import 'package:stacktask_mobile/src/core/models/task_group.dart';

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  group('DatabaseHelper migration v2 -> v3', () {
    test('adds task_groups, inserts Default, backfills group_id', () async {
      final path = '${inMemoryDatabasePath}_v2';
      final v2 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 2,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.tasksTable} (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                tag TEXT NOT NULL,
                time_estimate TEXT,
                priority INTEGER NOT NULL DEFAULT 1,
                is_done INTEGER NOT NULL DEFAULT 0,
                position INTEGER NOT NULL,
                created_at TEXT NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.changesTable} (
                id TEXT PRIMARY KEY,
                task_id TEXT,
                change_type TEXT NOT NULL,
                payload TEXT NOT NULL,
                timestamp TEXT NOT NULL
              )
            ''');
          },
        ),
      );

      await v2.insert(DatabaseHelper.tasksTable, {
        'id': 'm-1',
        'title': 'Legacy task A',
        'description': '',
        'tag': 'dev',
        'time_estimate': null,
        'priority': 1,
        'is_done': 0,
        'position': 0,
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await v2.insert(DatabaseHelper.tasksTable, {
        'id': 'm-2',
        'title': 'Legacy task B',
        'description': '',
        'tag': 'bug',
        'time_estimate': null,
        'priority': 2,
        'is_done': 0,
        'position': 1,
        'created_at': DateTime(2025, 1, 2).toIso8601String(),
      });
      await v2.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final groups = await upgraded.query(DatabaseHelper.groupsTable);
      expect(groups.length, 1);
      expect(groups.first['id'], TaskGroup.defaultId);
      expect(groups.first['name'], TaskGroup.defaultName);

      final tasks = await upgraded.query(DatabaseHelper.tasksTable);
      expect(tasks.length, 2);
      for (final row in tasks) {
        expect(row['group_id'], TaskGroup.defaultId);
      }

      final columns = await upgraded.rawQuery('PRAGMA table_info(tasks)');
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, contains('group_id'));

      final notNull = columns.firstWhere((c) => c['name'] == 'group_id');
      expect(notNull['notnull'], 1);

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });

    test('migration is idempotent when re-run on a v3 DB', () async {
      final path = '${inMemoryDatabasePath}_v3';
      final v3 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 3,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.groupsTable} (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
              )
            ''');
            await db.insert(DatabaseHelper.groupsTable, {
              'id': TaskGroup.defaultId,
              'name': TaskGroup.defaultName,
              'created_at': DateTime.now().toIso8601String(),
            });
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.tasksTable} (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                tag TEXT NOT NULL,
                time_estimate TEXT,
                priority INTEGER NOT NULL DEFAULT 1,
                is_done INTEGER NOT NULL DEFAULT 0,
                position INTEGER NOT NULL,
                group_id TEXT NOT NULL,
                created_at TEXT NOT NULL
              )
            ''');
          },
        ),
      );
      await v3.close();

      final helper = DatabaseHelper.instance;
      final reopened = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final groups = await reopened.query(DatabaseHelper.groupsTable);
      expect(groups.length, 1);
      expect(groups.first['id'], TaskGroup.defaultId);

      await reopened.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });
  });

  group('DatabaseHelper migration v3 -> v4', () {
    test('converts is_done to status and preserves data', () async {
      final path = '${inMemoryDatabasePath}_v3_to_v4';
      final v3 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 3,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.groupsTable} (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
              )
            ''');
            await db.insert(DatabaseHelper.groupsTable, {
              'id': TaskGroup.defaultId,
              'name': TaskGroup.defaultName,
              'created_at': DateTime.now().toIso8601String(),
            });
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.tasksTable} (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                tag TEXT NOT NULL,
                time_estimate TEXT,
                priority INTEGER NOT NULL DEFAULT 1,
                is_done INTEGER NOT NULL DEFAULT 0,
                position INTEGER NOT NULL,
                group_id TEXT NOT NULL,
                created_at TEXT NOT NULL
              )
            ''');
          },
        ),
      );

      await v3.insert(DatabaseHelper.tasksTable, {
        'id': 't-1',
        'title': 'Active task',
        'description': '',
        'tag': 'dev',
        'time_estimate': null,
        'priority': 1,
        'is_done': 0,
        'position': 0,
        'group_id': TaskGroup.defaultId,
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await v3.insert(DatabaseHelper.tasksTable, {
        'id': 't-2',
        'title': 'Done task',
        'description': '',
        'tag': 'bug',
        'time_estimate': null,
        'priority': 2,
        'is_done': 1,
        'position': 1,
        'group_id': TaskGroup.defaultId,
        'created_at': DateTime(2025, 1, 2).toIso8601String(),
      });
      await v3.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final columns = await upgraded.rawQuery('PRAGMA table_info(tasks)');
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, contains('status'));
      expect(colNames, isNot(contains('is_done')));

      final tasks = await upgraded.query(DatabaseHelper.tasksTable);
      expect(tasks.length, 2);
      final byId = {for (final row in tasks) row['id'] as String: row};
      expect(byId['t-1']!['status'], 'doing');
      expect(byId['t-2']!['status'], 'done');
      expect(byId['t-2']!['title'], 'Done task');
      expect(byId['t-2']!['priority'], 2);
      expect(byId['t-2']!['group_id'], TaskGroup.defaultId);

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });

    test('preserves status data when reopening a v4 DB', () async {
      final path = '${inMemoryDatabasePath}_v4';
      final helper = DatabaseHelper.instance;
      final db = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );
      await db.execute('''
        CREATE TABLE IF NOT EXISTS ${DatabaseHelper.groupsTable} (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL
        )
      ''');
      await db.insert(DatabaseHelper.groupsTable, {
        'id': TaskGroup.defaultId,
        'name': TaskGroup.defaultName,
        'created_at': DateTime.now().toIso8601String(),
      }, conflictAlgorithm: ConflictAlgorithm.ignore);
      await db.execute('''
        CREATE TABLE IF NOT EXISTS ${DatabaseHelper.tasksTable} (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          tag TEXT NOT NULL,
          time_estimate TEXT,
          priority INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'doing',
          position INTEGER NOT NULL,
          group_id TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      ''');
      await db.insert(DatabaseHelper.tasksTable, {
        'id': 'v4-1',
        'title': 'V4 task',
        'description': '',
        'tag': 'dev',
        'time_estimate': null,
        'priority': 1,
        'status': 'ignored',
        'position': 0,
        'group_id': TaskGroup.defaultId,
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await db.close();

      final reopened = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );
      final tasks = await reopened.query(DatabaseHelper.tasksTable);
      expect(tasks.length, 1);
      expect(tasks.first['status'], 'ignored');

      await reopened.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });
  });

  group('DatabaseHelper migration v4 -> v5', () {
    test('adds notes table and preserves groups and tasks', () async {
      final path = '${inMemoryDatabasePath}_v4_to_v5';
      final v4 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 4,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.groupsTable} (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
              )
            ''');
            await db.insert(DatabaseHelper.groupsTable, {
              'id': TaskGroup.defaultId,
              'name': TaskGroup.defaultName,
              'created_at': DateTime.now().toIso8601String(),
            });
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.tasksTable} (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                tag TEXT NOT NULL,
                time_estimate TEXT,
                priority INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'doing',
                position INTEGER NOT NULL,
                group_id TEXT NOT NULL,
                created_at TEXT NOT NULL
              )
            ''');
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.changesTable} (
                id TEXT PRIMARY KEY,
                task_id TEXT,
                change_type TEXT NOT NULL,
                payload TEXT NOT NULL,
                timestamp TEXT NOT NULL
              )
            ''');
          },
        ),
      );

      await v4.insert(DatabaseHelper.groupsTable, {
        'id': 'g-mig',
        'name': 'Migration Group',
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await v4.insert(DatabaseHelper.tasksTable, {
        'id': 't-mig',
        'title': 'Surviving task',
        'description': '',
        'tag': 'dev',
        'time_estimate': null,
        'priority': 1,
        'status': 'doing',
        'position': 0,
        'group_id': 'g-mig',
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await v4.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final columns = await upgraded.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.notesTable})',
      );
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, containsAll([
        'id', 'title', 'description', 'group_id', 'created_at',
      ]));

      final groups = await upgraded.query(DatabaseHelper.groupsTable);
      expect(groups.length, 2);
      expect(groups.any((g) => g['id'] == 'g-mig'), isTrue);

      final tasks = await upgraded.query(DatabaseHelper.tasksTable);
      expect(tasks.length, 1);
      expect(tasks.first['id'], 't-mig');
      expect(tasks.first['title'], 'Surviving task');
      expect(tasks.first['group_id'], 'g-mig');

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });

    test('reopening a v5 DB keeps the notes table', () async {
      final path = '${inMemoryDatabasePath}_v5';
      final helper = DatabaseHelper.instance;
      final db = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );
      await db.insert(DatabaseHelper.notesTable, {
        'id': 'note-1',
        'title': 'Persisted note',
        'description': '',
        'group_id': TaskGroup.defaultId,
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await db.close();

      final reopened = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );
      final columns = await reopened.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.notesTable})',
      );
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, containsAll([
        'id', 'title', 'description', 'group_id', 'created_at',
      ]));

      final notes = await reopened.query(DatabaseHelper.notesTable);
      expect(notes.length, 1);
      expect(notes.first['title'], 'Persisted note');

      await reopened.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });
  });

  group('DatabaseHelper migration v5 -> v6', () {
    test('adds position column and backfills by created_at DESC', () async {
      final path = '${inMemoryDatabasePath}_v5_to_v6';
      final v5 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 5,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.groupsTable} (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
              )
            ''');
            await db.insert(DatabaseHelper.groupsTable, {
              'id': TaskGroup.defaultId,
              'name': TaskGroup.defaultName,
              'created_at': DateTime.now().toIso8601String(),
            });
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.notesTable} (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                group_id TEXT NOT NULL,
                created_at TEXT NOT NULL
              )
            ''');
          },
        ),
      );

      await v5.insert(DatabaseHelper.notesTable, {
        'id': 'note-old',
        'title': 'Old note',
        'description': '',
        'group_id': TaskGroup.defaultId,
        'created_at': DateTime(2025, 1, 1).toIso8601String(),
      });
      await v5.insert(DatabaseHelper.notesTable, {
        'id': 'note-new',
        'title': 'New note',
        'description': '',
        'group_id': TaskGroup.defaultId,
        'created_at': DateTime(2025, 1, 2).toIso8601String(),
      });
      await v5.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final columns = await upgraded.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.notesTable})',
      );
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, contains('position'));

      final notes = await upgraded.query(
        DatabaseHelper.notesTable,
        orderBy: 'position ASC',
      );
      expect(notes.length, 2);
      expect(notes.first['id'], 'note-new');
      expect(notes.last['id'], 'note-old');

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });
  });

  group('DatabaseHelper migration v6 -> v7', () {
    test('adds wallpaper columns with defaults to task_groups', () async {
      final path = '${inMemoryDatabasePath}_v6_to_v7';
      final v6 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 6,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.groupsTable} (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
              )
            ''');
            await db.insert(DatabaseHelper.groupsTable, {
              'id': TaskGroup.defaultId,
              'name': TaskGroup.defaultName,
              'created_at': DateTime.now().toIso8601String(),
            });
          },
        ),
      );

      await v6.insert(DatabaseHelper.groupsTable, {
        'id': 'g-existing',
        'name': 'Existing',
        'created_at': DateTime.now().toIso8601String(),
      });
      await v6.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final columns = await upgraded.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.groupsTable})',
      );
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, containsAll([
        'wallpaper_uri',
        'blur_enabled',
        'blur_strength',
        'darkening',
      ]));

      final rows = await upgraded.query(
        DatabaseHelper.groupsTable,
        where: 'id = ?',
        whereArgs: ['g-existing'],
      );
      expect(rows, hasLength(1));
      expect(rows.first['wallpaper_uri'], isNull);
      expect(rows.first['blur_enabled'], 0);
      expect(rows.first['blur_strength'], 10.0);
      expect(rows.first['darkening'], 0.35);

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });
  });

  group('DatabaseHelper migration v7 -> v9', () {
    test('adds diary_entries table and indexes while preserving groups', () async {
      final path = '${inMemoryDatabasePath}_v7_to_v9';
      final v7 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 7,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.groupsTable} (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                wallpaper_uri TEXT,
                blur_enabled INTEGER NOT NULL DEFAULT 0,
                blur_strength REAL NOT NULL DEFAULT 10.0,
                darkening REAL NOT NULL DEFAULT 0.35
              )
            ''');
          },
        ),
      );
      await v7.insert(DatabaseHelper.groupsTable, {
        'id': 'g-existing',
        'name': 'Existing',
        'created_at': DateTime.now().toIso8601String(),
      });
      await v7.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final columns = await upgraded.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryEntriesTable})',
      );
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, containsAll([
        'id', 'day', 'content', 'created_at', 'updated_at', 'deleted_at',
      ]));

      final indexes = await upgraded.rawQuery(
        'PRAGMA index_list(${DatabaseHelper.diaryEntriesTable})',
      );
      final indexNames = indexes.map((i) => i['name'] as String).toList();
      expect(indexNames, containsAll([
        'idx_diary_entries_day_created',
        'idx_diary_entries_updated',
      ]));

      final dayCreated = await upgraded.rawQuery(
        'PRAGMA index_info(idx_diary_entries_day_created)',
      );
      expect(dayCreated.map((c) => c['name']).toList(), ['day', 'created_at']);

      final groups = await upgraded.query(DatabaseHelper.groupsTable);
      expect(groups.length, 1);
      expect(groups.first['id'], 'g-existing');

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });

    test('fresh v9 database creates diary_entries and indexes', () async {
      final path = '${inMemoryDatabasePath}_fresh_v9';
      final db = await DatabaseHelper.instance.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final columns = await db.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryEntriesTable})',
      );
      final colNames = columns.map((c) => c['name'] as String).toList();
      expect(colNames, containsAll([
        'id', 'day', 'content', 'created_at', 'updated_at', 'deleted_at',
      ]));

      final indexes = await db.rawQuery(
        'PRAGMA index_list(${DatabaseHelper.diaryEntriesTable})',
      );
      final indexNames = indexes.map((i) => i['name'] as String).toList();
      expect(indexNames, containsAll([
        'idx_diary_entries_day_created',
        'idx_diary_entries_updated',
      ]));

      await db.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });
  });

  group('DatabaseHelper migration v9 -> v10', () {
    test('adds diary sync tables and indexes while preserving entries',
        () async {
      final path = '${inMemoryDatabasePath}_v9_to_v10';
      final v9 = await databaseFactoryFfi.openDatabase(
        path,
        options: OpenDatabaseOptions(
          version: 9,
          onCreate: (db, _) async {
            await db.execute('''
              CREATE TABLE ${DatabaseHelper.diaryEntriesTable} (
                id TEXT PRIMARY KEY,
                day TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT,
                deleted_at TEXT
              )
            ''');
          },
        ),
      );
      await v9.insert(DatabaseHelper.diaryEntriesTable, {
        'id': 'e-1',
        'day': '2026-12-30',
        'content': 'Kept',
        'created_at': DateTime.now().toIso8601String(),
      });
      await v9.close();

      final helper = DatabaseHelper.instance;
      final upgraded = await helper.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final cursorColumns = await upgraded.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryDaySyncTable})',
      );
      expect(
        cursorColumns.map((c) => c['name'] as String).toList(),
        containsAll(['day', 'cursor']),
      );

      final changeColumns = await upgraded.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryChangesTable})',
      );
      expect(changeColumns.map((c) => c['name'] as String).toList(), containsAll([
        'id', 'day', 'entity_id', 'change_type', 'payload', 'created_at',
      ]));

      final indexes = await upgraded.rawQuery(
        'PRAGMA index_list(${DatabaseHelper.diaryChangesTable})',
      );
      final indexNames = indexes.map((i) => i['name'] as String).toList();
      expect(indexNames, containsAll([
        'idx_diary_changes_day',
        'idx_diary_changes_entity',
      ]));

      final entries = await upgraded.query(DatabaseHelper.diaryEntriesTable);
      expect(entries, hasLength(1));
      expect(entries.first['id'], 'e-1');

      await upgraded.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });

    test('fresh v10 database creates diary sync tables', () async {
      final path = '${inMemoryDatabasePath}_fresh_v10';
      final db = await DatabaseHelper.instance.openForTesting(
        path: path,
        factory: databaseFactoryFfi,
      );

      final cursorColumns = await db.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryDaySyncTable})',
      );
      expect(
        cursorColumns.map((c) => c['name'] as String).toList(),
        containsAll(['day', 'cursor']),
      );

      final changeColumns = await db.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryChangesTable})',
      );
      expect(changeColumns.map((c) => c['name'] as String).toList(), containsAll([
        'id', 'day', 'entity_id', 'change_type', 'payload', 'created_at',
      ]));

      await db.close();
      await databaseFactoryFfi.deleteDatabase(path);
    });

    test('v10 migration is idempotent when re-run', () async {
      final db = await databaseFactoryFfi.openDatabase(inMemoryDatabasePath);
      const migration = V10AddDiarySyncTables();
      await migration.up(db);
      await migration.up(db);

      final cursorColumns = await db.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryDaySyncTable})',
      );
      expect(cursorColumns, isNotEmpty);
      final changeColumns = await db.rawQuery(
        'PRAGMA table_info(${DatabaseHelper.diaryChangesTable})',
      );
      expect(changeColumns, isNotEmpty);

      await db.close();
    });
  });
}
