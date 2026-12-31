import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_repository.dart';
import 'package:stacktask_mobile/src/core/services/diary_service.dart';
import 'package:stacktask_mobile/src/ui/view_models/diary_view_model.dart';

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

  group('DiaryViewModel', () {
    late Database db;
    late DiaryRepository repository;
    late DiaryViewModel vm;
    final today = DateTime(2026, 3, 10);

    setUp(() async {
      db = await _createTestDatabase();
      repository = DiaryRepository(database: db);
      vm = DiaryViewModel(repository: repository, now: today);
      await vm.loadVisibleDay();
    });

    tearDown(() async {
      vm.dispose();
      await db.close();
    });

    test('defaults to today page and empty entries', () {
      expect(vm.page, DiaryViewModel.anchorPage);
      expect(vm.selectedDayKey, '2026-03-10');
      expect(vm.labelForDay(vm.selectedDay), 'Today');
      expect(vm.entries, isEmpty);
    });

    test('send trims content, rejects empty and persists on selected day',
        () async {
      expect(await vm.send('   '), isFalse);
      expect(vm.entries, isEmpty);
      expect(vm.hasError, isTrue);

      vm.clearError();
      expect(await vm.send('  First entry  '), isTrue);
      expect(vm.entries, hasLength(1));
      expect(vm.entries.first.content, 'First entry');
      expect(vm.entries.first.day, '2026-03-10');
      expect(vm.hasError, isFalse);
    });

    test('setPage loads only the visible day', () async {
      await db.insert(DatabaseHelper.diaryEntriesTable, {
        'id': 'today-1',
        'day': '2026-03-10',
        'content': 'Today note',
        'created_at': DateTime.utc(2026, 3, 10, 9).toIso8601String(),
      });
      await db.insert(DatabaseHelper.diaryEntriesTable, {
        'id': 'prev-1',
        'day': '2026-03-09',
        'content': 'Yesterday note',
        'created_at': DateTime.utc(2026, 3, 9, 9).toIso8601String(),
      });
      await vm.loadVisibleDay();
      expect(vm.entries.map((e) => e.id).toList(), ['today-1']);

      await vm.setPage(DiaryViewModel.anchorPage - 1);
      expect(vm.selectedDayKey, '2026-03-09');
      expect(vm.labelForDay(vm.selectedDay), 'Yesterday');
      expect(vm.entries.map((e) => e.id).toList(), ['prev-1']);

      await vm.send('Another yesterday');
      expect(vm.entries, hasLength(2));
      expect(vm.entries.every((e) => e.day == '2026-03-09'), isTrue);

      await vm.setPage(DiaryViewModel.anchorPage + 1);
      expect(vm.selectedDayKey, '2026-03-11');
      expect(vm.entries, isEmpty);
    });

    test('edit keeps day and created_at and marks updated_at', () async {
      expect(await vm.send('Original'), isTrue);
      final entry = vm.entries.first;
      vm.clearError();

      expect(await vm.edit(entry.id, '  Edited  '), isTrue);
      final edited = vm.entries.first;
      expect(edited.content, 'Edited');
      expect(edited.day, entry.day);
      expect(edited.createdAt, entry.createdAt);
      expect(edited.updatedAt, isNotNull);
      expect(edited.isEdited, isTrue);
    });

    test('edit rejects empty content', () async {
      expect(await vm.send('Original'), isTrue);
      final id = vm.entries.first.id;
      expect(await vm.edit(id, '   '), isFalse);
      expect(vm.entries.first.content, 'Original');
    });

    test('delete writes tombstone and removes entry from visible day', () async {
      expect(await vm.send('Delete me'), isTrue);
      final id = vm.entries.first.id;

      expect(await vm.delete(id), isTrue);
      expect(vm.entries, isEmpty);

      final rows = await db.query(DatabaseHelper.diaryEntriesTable);
      expect(rows, hasLength(1));
      expect(rows.first['deleted_at'], isNotNull);
      expect(rows.first['updated_at'], isNotNull);
      expect(DiaryService.formatDayKey(vm.selectedDay), '2026-03-10');
    });
  });
}
