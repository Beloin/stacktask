import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart';

import 'package:stacktask_mobile/src/core/database/migrations/migrations_barrel.dart';
import 'package:stacktask_mobile/src/core/models/task_group.dart';

class DatabaseHelper {
  static const _dbName = 'stacktasks.db';
  static const _dbVersion = 10;

  static const tasksTable = 'tasks';
  static const changesTable = 'task_changes';
  static const groupsTable = 'task_groups';
  static const notesTable = 'notes';
  static const diaryEntriesTable = 'diary_entries';
  static const diaryDaySyncTable = 'diary_day_sync';
  static const diaryChangesTable = 'diary_changes';

  static const List<Migration> _migrations = [
    V2AddIsDoneToTasks(),
    V3AddTaskGroups(),
    V4AddStatusToTasks(),
    V5AddNotes(),
    V6AddNotePosition(),
    V7AddGroupWallpaper(),
    V9AddDiaryEntries(),
    V10AddDiarySyncTables(),
  ];

  DatabaseHelper._();
  static final DatabaseHelper instance = DatabaseHelper._();

  Database? _database;

  Future<Database> get database async {
    if (_database != null) return _database!;
    _database = await _initDatabase();
    return _database!;
  }

  Future<Database> _initDatabase() async {
    final dbPath = await getDatabasesPath();
    final path = join(dbPath, _dbName);
    return openDatabase(
      path,
      version: _dbVersion,
      onCreate: _onCreate,
      onUpgrade: _onUpgrade,
    );
  }

  Future<Database> openForTesting({
    required String path,
    required DatabaseFactory factory,
  }) {
    return factory.openDatabase(
      path,
      options: OpenDatabaseOptions(
        version: _dbVersion,
        onCreate: _onCreate,
        onUpgrade: _onUpgrade,
      ),
    );
  }

  Future<void> _onCreate(Database db, int version) async {
    await db.execute('''
      CREATE TABLE $groupsTable (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        wallpaper_uri TEXT,
        blur_enabled INTEGER NOT NULL DEFAULT 0,
        blur_strength REAL NOT NULL DEFAULT 10.0,
        darkening REAL NOT NULL DEFAULT 0.35
      )
    ''');

    await db.insert(groupsTable, {
      'id': TaskGroup.defaultId,
      'name': TaskGroup.defaultName,
      'created_at': DateTime.now().toIso8601String(),
    });

    await db.execute('''
      CREATE TABLE $tasksTable (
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
      CREATE TABLE $changesTable (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        change_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        timestamp TEXT NOT NULL
      )
    ''');

    await db.execute('''
      CREATE TABLE $notesTable (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        group_id TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )
    ''');

    await db.execute('''
      CREATE TABLE $diaryEntriesTable (
        id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT,
        deleted_at TEXT
      )
    ''');
    await db.execute('''
      CREATE INDEX idx_diary_entries_day_created
      ON $diaryEntriesTable (day, created_at)
    ''');
    await db.execute('''
      CREATE INDEX idx_diary_entries_updated
      ON $diaryEntriesTable (updated_at)
    ''');
    await db.execute('''
      CREATE TABLE $diaryDaySyncTable (
        day TEXT PRIMARY KEY,
        cursor INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute('''
      CREATE TABLE $diaryChangesTable (
        id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        change_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    ''');
    await db.execute('''
      CREATE INDEX idx_diary_changes_day
      ON $diaryChangesTable (day, created_at)
    ''');
    await db.execute('''
      CREATE INDEX idx_diary_changes_entity
      ON $diaryChangesTable (entity_id)
    ''');
  }

  Future<void> _onUpgrade(Database db, int oldVersion, int newVersion) async {
    for (final migration in _migrations) {
      if (oldVersion < migration.version) {
        await migration.up(db);
      }
    }
  }

  Future<void> close() async {
    if (_database != null) {
      await _database!.close();
      _database = null;
    }
  }
}
