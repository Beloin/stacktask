import 'package:sqflite/sqflite.dart';

import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/database/migrations/migration.dart';

class V7AddGroupWallpaper extends Migration {
  const V7AddGroupWallpaper();

  @override
  int get version => 7;

  @override
  String get description =>
      'Add wallpaper_uri, blur_enabled, blur_strength and darkening columns to task_groups';

  @override
  Future<void> up(Database db) async {
    final columns = await db.rawQuery(
      'PRAGMA table_info(${DatabaseHelper.groupsTable})',
    );
    final hasWallpaperUri =
        columns.any((row) => row['name'] == 'wallpaper_uri');
    if (hasWallpaperUri) return;

    await db.execute(
      'ALTER TABLE ${DatabaseHelper.groupsTable} '
      'ADD COLUMN wallpaper_uri TEXT',
    );
    await db.execute(
      'ALTER TABLE ${DatabaseHelper.groupsTable} '
      'ADD COLUMN blur_enabled INTEGER NOT NULL DEFAULT 0',
    );
    await db.execute(
      'ALTER TABLE ${DatabaseHelper.groupsTable} '
      'ADD COLUMN blur_strength REAL NOT NULL DEFAULT 10.0',
    );
    await db.execute(
      'ALTER TABLE ${DatabaseHelper.groupsTable} '
      'ADD COLUMN darkening REAL NOT NULL DEFAULT 0.35',
    );
  }
}
