import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_repository.dart';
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
    CREATE INDEX IF NOT EXISTS idx_diary_entries_day_created
    ON ${DatabaseHelper.diaryEntriesTable} (day, created_at)
  ''');
  await db.execute('''
    CREATE INDEX IF NOT EXISTS idx_diary_entries_updated
    ON ${DatabaseHelper.diaryEntriesTable} (updated_at)
  ''');
  return db;
}

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  group('DiaryRepository', () {
    late Database db;
    late DiaryRepository repository;

    setUp(() async {
      db = await _createTestDatabase();
      repository = DiaryRepository(database: db);
    });

    tearDown(() async {
      await db.close();
    });

    Future<void> insertEntry(DiaryEntry entry) async {
      await db.insert(DatabaseHelper.diaryEntriesTable, entry.toMap());
    }

    test('create stores entry with UTC created_at', () async {
      final createdAt = DateTime(2025, 3, 10, 14, 5, 6, 789);
      final result = await repository.create(
        day: '2025-03-10',
        content: 'Hello diary',
        createdAt: createdAt,
      );
      expect(result, isA<Success>());
      result.when(
        success: (entry) {
          expect(entry.id, isNotEmpty);
          expect(entry.day, '2025-03-10');
          expect(entry.content, 'Hello diary');
          expect(entry.createdAt, createdAt.toUtc());
          expect(entry.updatedAt, isNull);
          expect(entry.deletedAt, isNull);
        },
        failure: (error) => fail('Should not fail: $error'),
      );
    });

    test('listByDay returns active entries ordered by created_at then id', () async {
      final t1 = DateTime.utc(2025, 3, 10, 9);
      final t2 = DateTime.utc(2025, 3, 10, 10);
      await insertEntry(DiaryEntry(
        id: 'b', day: '2025-03-10', content: 'Second', createdAt: t2,
      ));
      await insertEntry(DiaryEntry(
        id: 'a', day: '2025-03-10', content: 'First tie', createdAt: t1,
      ));
      await insertEntry(DiaryEntry(
        id: 'c', day: '2025-03-10', content: 'First tie', createdAt: t1,
      ));
      await insertEntry(DiaryEntry(
        id: 'other', day: '2025-03-11', content: 'Other day', createdAt: t1,
      ));
      await insertEntry(DiaryEntry(
        id: 'deleted', day: '2025-03-10', content: 'Gone', createdAt: t1,
        deletedAt: DateTime.utc(2025, 3, 10, 12),
      ));

      final result = await repository.listByDay('2025-03-10');
      expect(result, isA<Success>());
      result.when(
        success: (entries) {
          expect(entries.map((e) => e.id).toList(), ['a', 'c', 'b']);
        },
        failure: (error) => fail('Should not fail: $error'),
      );
    });

    test('update changes content and updated_at but keeps day and created_at',
        () async {
      final createdAt = DateTime.utc(2025, 3, 10, 9);
      await insertEntry(DiaryEntry(
        id: 'd-1', day: '2025-03-10', content: 'Before', createdAt: createdAt,
      ));
      final updatedAt = DateTime.utc(2025, 3, 10, 11);
      final result = await repository.update(
        id: 'd-1',
        content: 'After',
        updatedAt: updatedAt,
      );
      expect(result, isA<Success>());
      result.when(
        success: (entry) {
          expect(entry.content, 'After');
          expect(entry.day, '2025-03-10');
          expect(entry.createdAt, createdAt);
          expect(entry.updatedAt, updatedAt);
          expect(entry.deletedAt, isNull);
        },
        failure: (error) => fail('Should not fail: $error'),
      );
    });

    test('softDelete sets tombstone and updated_at and hides entry', () async {
      await insertEntry(DiaryEntry(
        id: 'd-1',
        day: '2025-03-10',
        content: 'Bye',
        createdAt: DateTime.utc(2025, 3, 10, 9),
      ));
      final deletedAt = DateTime.utc(2025, 3, 10, 12);
      final result = await repository.softDelete(id: 'd-1', deletedAt: deletedAt);
      expect(result, isA<Success>());

      final rows = await db.query(DatabaseHelper.diaryEntriesTable);
      expect(rows, hasLength(1));
      expect(rows.first['deleted_at'], deletedAt.toIso8601String());
      expect(rows.first['updated_at'], deletedAt.toIso8601String());

      final visible = await repository.listByDay('2025-03-10');
      visible.when(
        success: (entries) => expect(entries, isEmpty),
        failure: (error) => fail('Should not fail: $error'),
      );
    });

    test('update and softDelete fail when entry is missing', () async {
      final now = DateTime.utc(2025, 3, 10, 12);
      final updated = await repository.update(
        id: 'missing', content: 'Nope', updatedAt: now,
      );
      expect(updated, isA<Failure>());
      final deleted = await repository.softDelete(id: 'missing', deletedAt: now);
      expect(deleted, isA<Failure>());
    });
  });
}
