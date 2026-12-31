import 'package:sqflite/sqflite.dart';

import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/database/migrations/migration.dart';

class V9AddDiaryEntries extends Migration {
  const V9AddDiaryEntries();

  @override
  int get version => 9;

  @override
  String get description => 'Add diary_entries table with day and updated indexes';

  @override
  Future<void> up(Database db) async {
    await db.execute('''
      CREATE TABLE IF NOT EXISTS ${DatabaseHelper.diaryEntriesTable} (
        id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT,
        deleted_at TEXT
      )
    ''');
    await db.execute('''
      CREATE INDEX IF NOT EXISTS idx_diary_entries_day_created
      ON ${DatabaseHelper.diaryEntriesTable} (day, created_at)
    ''');
    await db.execute('''
      CREATE INDEX IF NOT EXISTS idx_diary_entries_updated
      ON ${DatabaseHelper.diaryEntriesTable} (updated_at)
    ''');
  }
}
