import 'package:sqflite/sqflite.dart';

import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';

class DiarySyncRepository {
  final Database _db;

  DiarySyncRepository({required Database database}) : _db = database;

  Future<int> cursorForDay(String day) async {
    final rows = await _db.query(
      DatabaseHelper.diaryDaySyncTable,
      columns: ['cursor'],
      where: 'day = ?',
      whereArgs: [day],
      limit: 1,
    );
    if (rows.isEmpty) return 0;
    return (rows.first['cursor'] as int?) ?? 0;
  }

  AsyncResult<void, ErrorCode> setDayCursor(String day, int version) async {
    try {
      await _db.insert(
        DatabaseHelper.diaryDaySyncTable,
        {'day': day, 'cursor': version},
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
      return const Success(null);
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to set diary day cursor: $e'),
      );
    }
  }

  AsyncResult<List<DiaryChange>, ErrorCode> pendingChangesForDay(String day) async {
    try {
      final maps = await _db.query(
        DatabaseHelper.diaryChangesTable,
        where: 'day = ?',
        whereArgs: [day],
        orderBy: 'created_at ASC, rowid ASC',
      );
      return Success(maps.map(DiaryChange.fromMap).toList());
    } catch (e) {
      return Failure(
        ErrorCode.fromString(
          message: 'Failed to load pending diary changes: $e',
        ),
      );
    }
  }

  AsyncResult<List<String>, ErrorCode> pendingDays({int limit = 100}) async {
    try {
      final rows = await _db.rawQuery(
        'SELECT DISTINCT day FROM ${DatabaseHelper.diaryChangesTable} '
        'ORDER BY day DESC LIMIT ?',
        [limit],
      );
      return Success(rows.map((r) => r['day'] as String).toList());
    } catch (e) {
      return Failure(
        ErrorCode.fromString(
          message: 'Failed to list pending diary days: $e',
        ),
      );
    }
  }

  AsyncResult<void, ErrorCode> applyDiaryResponse({
    required String day,
    required DiarySyncResponse response,
    required Set<String> skipEntityIds,
    required int fallbackVersion,
  }) async {
    try {
      await _db.transaction((txn) async {
        final delta = response.entries;
        if (delta != null) {
          for (final entry in delta.added) {
            await _upsertEntry(txn, entry, day, skipEntityIds);
          }
          for (final entry in delta.updated) {
            await _upsertEntry(txn, entry, day, skipEntityIds);
          }
          final now = DateTime.now().toUtc().toIso8601String();
          for (final id in delta.deleted) {
            if (skipEntityIds.contains(id)) continue;
            await txn.update(
              DatabaseHelper.diaryEntriesTable,
              {'deleted_at': now, 'updated_at': now},
              where: 'id = ? AND deleted_at IS NULL',
              whereArgs: [id],
            );
          }
        }

        if (skipEntityIds.isEmpty) {
          await txn.delete(
            DatabaseHelper.diaryChangesTable,
            where: 'day = ?',
            whereArgs: [day],
          );
        } else {
          final placeholders = List.filled(skipEntityIds.length, '?').join(',');
          await txn.delete(
            DatabaseHelper.diaryChangesTable,
            where: 'day = ? AND entity_id NOT IN ($placeholders)',
            whereArgs: [day, ...skipEntityIds],
          );
        }

        await txn.insert(
          DatabaseHelper.diaryDaySyncTable,
          {'day': day, 'cursor': response.version ?? fallbackVersion},
          conflictAlgorithm: ConflictAlgorithm.replace,
        );
      });
      return const Success(null);
    } catch (e) {
      return Failure(
        ErrorCode.fromString(
          message: 'Failed to apply diary sync response: $e',
        ),
      );
    }
  }

  Future<void> _upsertEntry(
    DatabaseExecutor txn,
    DiaryEntry entry,
    String day,
    Set<String> skipEntityIds,
  ) async {
    if (skipEntityIds.contains(entry.id)) return;
    if (entry.day != day) return;
    await txn.insert(
      DatabaseHelper.diaryEntriesTable,
      entry.toMap(),
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  AsyncResult<void, ErrorCode> applyConflictResolution(
    DiaryConflict conflict,
  ) async {
    try {
      await _db.transaction((txn) async {
        await txn.delete(
          DatabaseHelper.diaryChangesTable,
          where: 'entity_id = ?',
          whereArgs: [conflict.id],
        );
        final server = conflict.server;
        if (server != null) {
          await txn.insert(
            DatabaseHelper.diaryEntriesTable,
            server.toMap(),
            conflictAlgorithm: ConflictAlgorithm.replace,
          );
        } else {
          final now = DateTime.now().toUtc().toIso8601String();
          await txn.update(
            DatabaseHelper.diaryEntriesTable,
            {'deleted_at': now, 'updated_at': now},
            where: 'id = ? AND deleted_at IS NULL',
            whereArgs: [conflict.id],
          );
        }
      });
      return const Success(null);
    } catch (e) {
      return Failure(
        ErrorCode.fromString(
          message: 'Failed to resolve diary conflict: $e',
        ),
      );
    }
  }
}
