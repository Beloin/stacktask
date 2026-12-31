import 'package:sqflite/sqflite.dart';

import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/database/migrations/migration.dart';

class V10AddDiarySyncTables extends Migration {
  const V10AddDiarySyncTables();

  @override
  int get version => 10;

  @override
  String get description => 'Add per-day diary sync cursor and pending change tables';

  @override
  Future<void> up(Database db) async {
    await db.execute('''
      CREATE TABLE IF NOT EXISTS ${DatabaseHelper.diaryDaySyncTable} (
        day TEXT PRIMARY KEY,
        cursor INTEGER NOT NULL DEFAULT 0
      )
    ''');
    await db.execute('''
      CREATE TABLE IF NOT EXISTS ${DatabaseHelper.diaryChangesTable} (
        id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        change_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      )
    ''');
    await db.execute('''
      CREATE INDEX IF NOT EXISTS idx_diary_changes_day
      ON ${DatabaseHelper.diaryChangesTable} (day, created_at)
    ''');
    await db.execute('''
      CREATE INDEX IF NOT EXISTS idx_diary_changes_entity
      ON ${DatabaseHelper.diaryChangesTable} (entity_id)
    ''');
  }
}
