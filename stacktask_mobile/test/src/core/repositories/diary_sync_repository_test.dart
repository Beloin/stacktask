import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_sync_repository.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';

import '../../test_helpers.dart';

Future<Database> _createTestDatabase() async {
  final db = await databaseFactoryFfi.openDatabase(inMemoryDatabasePath);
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
  return db;
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  final createdAt = DateTime.utc(2026, 12, 30, 9);

  DiaryEntry entry(String id, {String content = 'Hi', String day = '2026-12-30'}) {
    return DiaryEntry(
      id: id,
      day: day,
      content: content,
      createdAt: createdAt,
    );
  }

  Future<void> insertChange(
    Database db,
    String id,
    String day,
    String entityId,
    DiaryChangeType type,
    int ordinal,
  ) async {
    await db.insert(DatabaseHelper.diaryChangesTable, {
      'id': id,
      'day': day,
      'entity_id': entityId,
      'change_type': type.name,
      'payload': jsonEncode(entry(entityId, content: id).toMap()),
      'created_at': DateTime.utc(2026, 12, 30, 9, 0, 0, ordinal * 1000)
          .toIso8601String(),
    });
  }

  group('DiarySyncRepository', () {
    late Database db;
    late DiarySyncRepository repository;

    setUp(() async {
      db = await _createTestDatabase();
      repository = DiarySyncRepository(database: db);
    });

    tearDown(() async {
      await db.close();
    });

    group('day cursor', () {
      test('defaults to 0 for an unknown day', () async {
        expect(await repository.cursorForDay('2026-12-30'), 0);
      });

      test('setDayCursor stores and replaces the cursor', () async {
        await repository.setDayCursor('2026-12-30', 4);
        expect(await repository.cursorForDay('2026-12-30'), 4);
        await repository.setDayCursor('2026-12-30', 9);
        expect(await repository.cursorForDay('2026-12-30'), 9);
        expect(await repository.cursorForDay('2026-12-31'), 0);
      });
    });

    group('pending changes', () {
      test('returns only the requested day, ordered by created_at', () async {
        await insertChange(db, 'c-3', '2026-12-30', 'e-3', DiaryChangeType.update, 2);
        await insertChange(db, 'c-1', '2026-12-30', 'e-1', DiaryChangeType.insert, 1);
        await insertChange(db, 'c-2', '2026-12-31', 'e-2', DiaryChangeType.insert, 3);

        final result = await repository.pendingChangesForDay('2026-12-30');
        result.when(
          success: (changes) {
            expect(changes.map((c) => c.id).toList(), ['c-1', 'c-3']);
            expect(changes.every((c) => c.day == '2026-12-30'), isTrue);
          },
          failure: (error) => fail('Should not fail: $error'),
        );
      });

      test('pendingDays returns distinct days newest first with limit',
          () async {
        for (var i = 1; i <= 10; i++) {
          final day = '2026-12-${i.toString().padLeft(2, '0')}';
          await insertChange(db, 'c-$i', day, 'e-$i', DiaryChangeType.insert, i);
          await insertChange(db, 'c-${i}b', day, 'e-${i}b', DiaryChangeType.update, i);
        }

        final result = await repository.pendingDays(limit: 7);
        result.when(
          success: (days) {
            expect(days, hasLength(7));
            expect(days.first, '2026-12-10');
            expect(days.last, '2026-12-04');
          },
          failure: (error) => fail('Should not fail: $error'),
        );
      });
    });

    group('applyDiaryResponse', () {
      test('applies the server delta, acks pending rows and advances cursor',
          () async {
        await insertChange(db, 'c-1', '2026-12-30', 'e-1', DiaryChangeType.insert, 1);
        await db.insert(
          DatabaseHelper.diaryEntriesTable,
          entry('e-1').toMap(),
        );
        await db.insert(
          DatabaseHelper.diaryEntriesTable,
          entry('e-2', content: 'Old').toMap(),
        );

        final response = DiarySyncResponse(
          version: 3,
          entries: DiaryEntryDelta(
            added: [entry('srv-1', content: 'Server added')],
            updated: [entry('e-2', content: 'Server updated')],
            deleted: ['e-2'],
          ),
        );

        final applied = await repository.applyDiaryResponse(
          day: '2026-12-30',
          response: response,
          skipEntityIds: const {},
          fallbackVersion: 0,
        );
        expect(applied, isA<Success>());

        final rows = await db.query(DatabaseHelper.diaryEntriesTable);
        final byId = {
          for (final row in rows) row['id'] as String: row,
        };
        expect(byId['srv-1']!['content'], 'Server added');
        expect(byId['e-1'], isNotNull);

        final pending = await repository.pendingChangesForDay('2026-12-30');
        pending.when(
          success: (changes) => expect(changes, isEmpty),
          failure: (error) => fail('Should not fail: $error'),
        );
        expect(await repository.cursorForDay('2026-12-30'), 3);
      });

      test('tombstones locally deleted ids', () async {
        await db.insert(
          DatabaseHelper.diaryEntriesTable,
          entry('e-2').toMap(),
        );
        final response = DiarySyncResponse(
          version: 2,
          entries: const DiaryEntryDelta(deleted: ['e-2']),
        );

        await repository.applyDiaryResponse(
          day: '2026-12-30',
          response: response,
          skipEntityIds: const {},
          fallbackVersion: 0,
        );

        final rows = await db.query(
          DatabaseHelper.diaryEntriesTable,
          where: 'id = ?',
          whereArgs: ['e-2'],
        );
        expect(rows.single['deleted_at'], isNotNull);
      });

      test('keeps conflicted pending rows and skips conflicted delta',
          () async {
        await insertChange(db, 'c-1', '2026-12-30', 'e-1', DiaryChangeType.insert, 1);
        await insertChange(db, 'c-2', '2026-12-30', 'e-2', DiaryChangeType.update, 2);

        final response = DiarySyncResponse(
          version: 5,
          entries: DiaryEntryDelta(
            updated: [entry('e-1', content: 'Server version')],
          ),
          conflicts: [
            DiaryConflict(
              kind: DiaryConflict.kindDiaryEntry,
              id: 'e-1',
              reason: DiaryConflict.reasonConcurrentEdit,
              day: '2026-12-30',
            ),
          ],
        );

        await repository.applyDiaryResponse(
          day: '2026-12-30',
          response: response,
          skipEntityIds: {'e-1'},
          fallbackVersion: 0,
        );

        final pending = await repository.pendingChangesForDay('2026-12-30');
        pending.when(
          success: (changes) {
            expect(changes.map((c) => c.entityId).toList(), ['e-1']);
          },
          failure: (error) => fail('Should not fail: $error'),
        );

        final rows = await db.query(
          DatabaseHelper.diaryEntriesTable,
          where: 'id = ?',
          whereArgs: ['e-1'],
        );
        expect(rows, isEmpty);
      });

      test('keeps the current cursor when the response has no version',
          () async {
        await repository.setDayCursor('2026-12-30', 7);
        final response = DiarySyncResponse(version: null);

        await repository.applyDiaryResponse(
          day: '2026-12-30',
          response: response,
          skipEntityIds: const {},
          fallbackVersion: 7,
        );

        expect(await repository.cursorForDay('2026-12-30'), 7);
      });

      test('ignores delta entries for a different day', () async {
        final response = DiarySyncResponse(
          version: 2,
          entries: DiaryEntryDelta(
            added: [entry('wrong-day', day: '2026-12-31')],
          ),
        );

        await repository.applyDiaryResponse(
          day: '2026-12-30',
          response: response,
          skipEntityIds: const {},
          fallbackVersion: 0,
        );

        final rows = await db.query(DatabaseHelper.diaryEntriesTable);
        expect(rows, isEmpty);
      });
    });

    group('applyConflictResolution', () {
      test('drops pending rows and applies the server record', () async {
        await insertChange(db, 'c-1', '2026-12-30', 'e-1', DiaryChangeType.update, 1);
        await db.insert(
          DatabaseHelper.diaryEntriesTable,
          entry('e-1', content: 'Local edit').toMap(),
        );

        final result = await repository.applyConflictResolution(
          DiaryConflict(
            kind: DiaryConflict.kindDiaryEntry,
            id: 'e-1',
            reason: DiaryConflict.reasonConcurrentEdit,
            day: '2026-12-30',
            server: entry('e-1', content: 'Server wins'),
          ),
        );

        expect(result, isA<Success>());
        final pending = await repository.pendingChangesForDay('2026-12-30');
        pending.when(
          success: (changes) => expect(changes, isEmpty),
          failure: (error) => fail('Should not fail: $error'),
        );
        final rows = await db.query(
          DatabaseHelper.diaryEntriesTable,
          where: 'id = ?',
          whereArgs: ['e-1'],
        );
        expect(rows.single['content'], 'Server wins');
      });

      test('tombstones the local entry when the server has no record',
          () async {
        await db.insert(
          DatabaseHelper.diaryEntriesTable,
          entry('e-1').toMap(),
        );

        final result = await repository.applyConflictResolution(
          DiaryConflict(
            kind: DiaryConflict.kindDiaryEntry,
            id: 'e-1',
            reason: DiaryConflict.reasonDeleted,
            day: '2026-12-30',
          ),
        );

        expect(result, isA<Success>());
        final rows = await db.query(
          DatabaseHelper.diaryEntriesTable,
          where: 'id = ?',
          whereArgs: ['e-1'],
        );
        expect(rows.single['deleted_at'], isNotNull);
      });
    });
  });
}
