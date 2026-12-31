import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';

import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';

class DiaryRepository {
  final Database _db;
  final Uuid _uuid;

  DiaryRepository({required Database database, Uuid? uuid})
      : _db = database,
        _uuid = uuid ?? const Uuid();

  AsyncResult<List<DiaryEntry>, ErrorCode> listByDay(String day) async {
    try {
      final maps = await _db.query(
        DatabaseHelper.diaryEntriesTable,
        where: 'day = ? AND deleted_at IS NULL',
        whereArgs: [day],
        orderBy: 'created_at ASC, id ASC',
      );
      return Success(maps.map(DiaryEntry.fromMap).toList());
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to load diary entries: $e'),
      );
    }
  }

  AsyncResult<DiaryEntry, ErrorCode> create({
    required String day,
    required String content,
    required DateTime createdAt,
  }) async {
    final entry = DiaryEntry(
      id: _uuid.v4(),
      day: day,
      content: content,
      createdAt: createdAt.toUtc(),
    );
    try {
      await _db.insert(DatabaseHelper.diaryEntriesTable, entry.toMap());
      return Success(entry);
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to create diary entry: $e'),
      );
    }
  }

  AsyncResult<DiaryEntry, ErrorCode> update({
    required String id,
    required String content,
    required DateTime updatedAt,
  }) async {
    final timestamp = updatedAt.toUtc().toIso8601String();
    try {
      final count = await _db.update(
        DatabaseHelper.diaryEntriesTable,
        {'content': content, 'updated_at': timestamp},
        where: 'id = ? AND deleted_at IS NULL',
        whereArgs: [id],
      );
      if (count == 0) {
        return Failure(
          ErrorCode.fromString(message: 'Diary entry not found'),
        );
      }
      final maps = await _db.query(
        DatabaseHelper.diaryEntriesTable,
        where: 'id = ?',
        whereArgs: [id],
        limit: 1,
      );
      return Success(DiaryEntry.fromMap(maps.first));
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to update diary entry: $e'),
      );
    }
  }

  AsyncResult<void, ErrorCode> softDelete({
    required String id,
    required DateTime deletedAt,
  }) async {
    final timestamp = deletedAt.toUtc().toIso8601String();
    try {
      final count = await _db.update(
        DatabaseHelper.diaryEntriesTable,
        {'deleted_at': timestamp, 'updated_at': timestamp},
        where: 'id = ? AND deleted_at IS NULL',
        whereArgs: [id],
      );
      if (count == 0) {
        return Failure(
          ErrorCode.fromString(message: 'Diary entry not found'),
        );
      }
      return const Success(null);
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to delete diary entry: $e'),
      );
    }
  }
}
