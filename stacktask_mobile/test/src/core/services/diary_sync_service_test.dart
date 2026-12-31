import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_repository.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_sync_repository.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/diary_sync_service.dart';
import 'package:stacktask_mobile/src/core/services/sync_client.dart';

import '../../test_helpers.dart';

final _openDatabases = <Database>[];

Future<Database> _createTestDatabase() async {
  final db = await databaseFactoryFfi.openDatabase(inMemoryDatabasePath);
  _openDatabases.add(db);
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

class SyncHarness {
  final Database db;
  final DiaryRepository diaryRepository;
  final DiarySyncRepository syncRepository;
  final List<http.BaseRequest> requests = [];
  final List<Map<String, dynamic>> bodies = [];
  final List<String?> authHeaders = [];
  final List<String> days = [];
  late final DiarySyncService service;

  SyncHarness({
    required this.db,
    required this.diaryRepository,
    required this.syncRepository,
  });

  int get calls => requests.length;
}

Future<SyncHarness> makeHarness({
  String? token = 'token-1',
  Future<String?> Function()? onUnauthorized,
  DateTime Function()? now,
  Future<http.Response> Function(int callIndex, http.Request request)?
      handler,
}) async {
  final db = await _createTestDatabase();
  final harness = SyncHarness(
    db: db,
    diaryRepository: DiaryRepository(database: db),
    syncRepository: DiarySyncRepository(database: db),
  );

  final client = SyncClient(
    baseUrl: 'http://api.test',
    httpClient: MockClient((request) async {
      final index = harness.requests.length;
      harness.requests.add(request);
      harness.authHeaders.add(request.headers['Authorization']);
      harness.bodies.add(jsonDecode(request.body) as Map<String, dynamic>);
      harness.days.add(request.url.pathSegments[1]);
      if (handler == null) {
        return http.Response(jsonEncode({'version': 1}), 200);
      }
      return handler(index, request);
    }),
  );

  harness.service = DiarySyncService(
    client: client,
    repository: harness.syncRepository,
    accessToken: () async => token,
    onUnauthorized: onUnauthorized,
    now: now,
  );

  return harness;
}

final uuidV4 = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
);

void main() {
  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  tearDown(() async {
    for (final db in _openDatabases) {
      await db.close();
    }
    _openDatabases.clear();
  });

  Future<String> createEntry(
    SyncHarness harness,
    String day, {
    String content = 'Local entry',
  }) async {
    final result = await harness.diaryRepository.create(
      day: day,
      content: content,
      createdAt: DateTime.now().toUtc(),
    );
    return result.when(
      success: (entry) => entry.id,
      failure: (error) => fail('Should not fail: $error'),
    );
  }

  DiaryChange change(
    String entityId,
    DiaryChangeType type, {
    String day = '2026-12-30',
    String? payload,
    int ordinal = 0,
  }) {
    final entry = DiaryEntry(
      id: entityId,
      day: day,
      content: 'Content $ordinal',
      createdAt: DateTime.utc(2026, 12, 30, 9),
      updatedAt: type == DiaryChangeType.update
          ? DateTime.utc(2026, 12, 30, 10)
          : null,
      deletedAt: type == DiaryChangeType.delete
          ? DateTime.utc(2026, 12, 30, 11)
          : null,
    );
    return DiaryChange(
      id: 'c-$entityId-$ordinal',
      day: day,
      entityId: entityId,
      changeType: type,
      payload: payload ?? jsonEncode(entry.toMap()),
      createdAt: DateTime.utc(2026, 12, 30, 9, 0, 0, ordinal * 1000),
    );
  }

  group('foldPendingChanges', () {
    test('insert wins as added with the latest payload', () {
      final folded = DiarySyncService.foldPendingChanges([
        change('e-1', DiaryChangeType.insert, ordinal: 1),
        change('e-1', DiaryChangeType.update, ordinal: 2),
      ]);
      expect(folded.added, hasLength(1));
      expect(folded.updated, isEmpty);
      expect(folded.deleted, isEmpty);
      expect(folded.added.first.content, 'Content 2');
    });

    test('keeps the latest update as updated', () {
      final folded = DiarySyncService.foldPendingChanges([
        change('e-1', DiaryChangeType.update, ordinal: 1),
        change('e-1', DiaryChangeType.update, ordinal: 2),
      ]);
      expect(folded.added, isEmpty);
      expect(folded.updated, hasLength(1));
      expect(folded.updated.first.content, 'Content 2');
    });

    test('tombstone wins as deleted', () {
      final folded = DiarySyncService.foldPendingChanges([
        change('e-1', DiaryChangeType.insert, ordinal: 1),
        change('e-1', DiaryChangeType.update, ordinal: 2),
        change('e-1', DiaryChangeType.delete, ordinal: 3),
      ]);
      expect(folded.added, isEmpty);
      expect(folded.updated, isEmpty);
      expect(folded.deleted, ['e-1']);
    });

    test('changes after a delete are ignored', () {
      final folded = DiarySyncService.foldPendingChanges([
        change('e-1', DiaryChangeType.delete, ordinal: 1),
        change('e-1', DiaryChangeType.insert, ordinal: 2),
      ]);
      expect(folded.deleted, ['e-1']);
      expect(folded.added, isEmpty);
    });

    test('folds each entity independently and skips bad payloads', () {
      final folded = DiarySyncService.foldPendingChanges([
        change('e-1', DiaryChangeType.insert, ordinal: 1),
        change('e-2', DiaryChangeType.update, ordinal: 2),
        change('e-3', DiaryChangeType.insert, payload: 'broken', ordinal: 3),
      ]);
      expect(folded.added, hasLength(1));
      expect(folded.updated, hasLength(1));
      expect(folded.added.first.id, 'e-1');
      expect(folded.updated.first.id, 'e-2');
    });
  });

  group('DiarySyncService.syncDiaryDay', () {
    test('sends folded pending changes with a fresh request_id and applies the response',
        () async {
      final serverEntry = DiaryEntry(
        id: 'srv-1',
        day: '2026-12-30',
        content: 'From server',
        createdAt: DateTime.utc(2026, 12, 30, 8),
      );
      final harness = await makeHarness(
        handler: (index, request) async {
          return http.Response(jsonEncode({
            'version': 5,
            'entries': {'added': [serverEntry.toMap()]},
          }), 200);
        },
      );
      final firstId = await createEntry(harness, '2026-12-30', content: 'One');
      final secondId = await createEntry(harness, '2026-12-30', content: 'Two');
      await harness.syncRepository.setDayCursor('2026-12-30', 4);

      final result = await harness.service.syncDiaryDay('2026-12-30');
      expect(result, isA<Success>());

      final body = harness.bodies.single;
      expect(body['version'], 4);
      expect(uuidV4.hasMatch(body['request_id'] as String), isTrue);
      final entries = body['entries'] as Map<String, dynamic>;
      final added = entries['added'] as List<dynamic>;
      expect(added, hasLength(2));
      expect(added.map((e) => e['id']).toList(), containsAll([firstId, secondId]));

      expect(await harness.syncRepository.cursorForDay('2026-12-30'), 5);
      final rows = await harness.db.query(DatabaseHelper.diaryEntriesTable);
      expect(rows.map((r) => r['id']), contains('srv-1'));
      final pending =
          await harness.syncRepository.pendingChangesForDay('2026-12-30');
      pending.when(
        success: (changes) => expect(changes, isEmpty),
        failure: (error) => fail('Should not fail: $error'),
      );
    });

    test('pure refresh omits entries and still applies the server delta',
        () async {
      final serverEntry = DiaryEntry(
        id: 'srv-2',
        day: '2026-12-29',
        content: 'Pulled',
        createdAt: DateTime.utc(2026, 12, 29, 8),
      );
      final harness = await makeHarness(
        handler: (index, request) async {
          return http.Response(jsonEncode({
            'version': 2,
            'entries': {'added': [serverEntry.toMap()]},
          }), 200);
        },
      );

      final result = await harness.service.syncDiaryDay('2026-12-29');
      expect(result, isA<Success>());
      expect(harness.bodies.single.containsKey('entries'), isFalse);
      expect(harness.days.single, '2026-12-29');
      expect(await harness.syncRepository.cursorForDay('2026-12-29'), 2);

      final rows = await harness.db.query(DatabaseHelper.diaryEntriesTable);
      expect(rows.map((r) => r['id']), contains('srv-2'));
    });

    test('rejects an invalid day without any backend call', () async {
      final harness = await makeHarness();
      final result = await harness.service.syncDiaryDay('not-a-day');
      expect(result, isA<Failure>());
      expect(harness.calls, 0);
    });

    test('signed out makes zero backend calls and keeps local data',
        () async {
      final harness = await makeHarness(token: null);
      await createEntry(harness, '2026-12-30', content: 'Local only');

      final result = await harness.service.syncDiaryDay('2026-12-30');
      expect(result, isA<Failure>());
      switch (result) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.authError);
        case Success():
          fail('Should not succeed');
      }
      expect(harness.calls, 0);

      await harness.service.syncRecentDiaryDays();
      expect(harness.calls, 0);

      final rows = await harness.db.query(DatabaseHelper.diaryEntriesTable);
      expect(rows, hasLength(1));
      expect(rows.first['content'], 'Local only');
    });

    test('partial-ack: keeps conflicted pending, acks the rest', () async {
      final ids = <String>[];
      final harness = await makeHarness(
        handler: (index, request) async {
          final conflictedId = ids.first;
          return http.Response(jsonEncode({
            'version': 2,
            'conflicts': [
              {
                'kind': 'diary_entry',
                'id': conflictedId,
                'reason': 'concurrent_edit',
                'server': {
                  'id': conflictedId,
                  'day': '2026-12-30',
                  'content': 'Server content',
                  'created_at': '2026-12-30T08:00:00.000Z',
                  'updated_at': '2026-12-30T10:00:00.000Z',
                  'deleted_at': null,
                },
              },
            ],
          }), 200);
        },
      );
      ids.add(await createEntry(harness, '2026-12-30', content: 'Kept'));
      ids.add(await createEntry(harness, '2026-12-30', content: 'Acked'));

      final result = await harness.service.syncDiaryDay('2026-12-30');
      expect(result, isA<Success>());

      final pending =
          await harness.syncRepository.pendingChangesForDay('2026-12-30');
      pending.when(
        success: (changes) {
          expect(changes.map((c) => c.entityId).toList(), [ids.first]);
        },
        failure: (error) => fail('Should not fail: $error'),
      );

      final serverRows = await harness.db.query(
        DatabaseHelper.diaryEntriesTable,
        where: 'id = ?',
        whereArgs: [ids.first],
      );
      expect(serverRows.single['content'], 'Kept');

      expect(harness.service.conflicts, hasLength(1));
      final conflict = harness.service.conflicts.single;
      expect(conflict.kind, DiaryConflict.kindDiaryEntry);
      expect(conflict.id, ids.first);
      expect(conflict.day, '2026-12-30');
      expect(conflict.server!.content, 'Server content');
    });

    test('keep-local leaves the pending change for the next attempt',
        () async {
      final ids = <String>[];
      final harness = await makeHarness(
        handler: (index, request) async {
          return http.Response(jsonEncode({
            'version': 2,
            'conflicts': [
              {
                'kind': 'diary_entry',
                'id': ids.first,
                'reason': 'concurrent_edit',
                'server': null,
              },
            ],
          }), 200);
        },
      );
      ids.add(await createEntry(harness, '2026-12-30', content: 'Local wins'));

      await harness.service.syncDiaryDay('2026-12-30');
      final conflict = harness.service.conflicts.single;

      final resolved = await harness.service.resolveConflict(
        conflict,
        keepLocal: true,
      );
      expect(resolved, isA<Success>());
      expect(harness.service.conflicts, isEmpty);

      final pending =
          await harness.syncRepository.pendingChangesForDay('2026-12-30');
      pending.when(
        success: (changes) => expect(changes, hasLength(1)),
        failure: (error) => fail('Should not fail: $error'),
      );

      await harness.service.syncDiaryDay('2026-12-30');
      expect(harness.bodies, hasLength(2));
      final resent = harness.bodies[1]['entries'] as Map<String, dynamic>;
      expect(resent['added'], hasLength(1));
      expect(
        harness.bodies[0]['request_id'],
        isNot(harness.bodies[1]['request_id']),
      );
    });

    test('keep-server drops the pending change and applies the server record',
        () async {
      final ids = <String>[];
      final harness = await makeHarness(
        handler: (index, request) async {
          return http.Response(jsonEncode({
            'version': 2,
            'conflicts': [
              {
                'kind': 'diary_entry',
                'id': ids.first,
                'reason': 'concurrent_edit',
                'server': {
                  'id': ids.first,
                  'day': '2026-12-30',
                  'content': 'Server wins',
                  'created_at': '2026-12-30T08:00:00.000Z',
                  'updated_at': '2026-12-30T10:00:00.000Z',
                  'deleted_at': null,
                },
              },
            ],
          }), 200);
        },
      );
      ids.add(await createEntry(harness, '2026-12-30', content: 'Local loses'));

      await harness.service.syncDiaryDay('2026-12-30');
      final conflict = harness.service.conflicts.single;

      final resolved = await harness.service.resolveConflict(
        conflict,
        keepLocal: false,
      );
      expect(resolved, isA<Success>());
      expect(harness.service.conflicts, isEmpty);

      final pending =
          await harness.syncRepository.pendingChangesForDay('2026-12-30');
      pending.when(
        success: (changes) => expect(changes, isEmpty),
        failure: (error) => fail('Should not fail: $error'),
      );
      final rows = await harness.db.query(
        DatabaseHelper.diaryEntriesTable,
        where: 'id = ?',
        whereArgs: [ids.first],
      );
      expect(rows.single['content'], 'Server wins');
    });

    test('keep-server with no server record tombstones the local entry',
        () async {
      final ids = <String>[];
      final harness = await makeHarness(
        handler: (index, request) async {
          return http.Response(jsonEncode({
            'version': 2,
            'conflicts': [
              {
                'kind': 'diary_entry',
                'id': ids.first,
                'reason': 'deleted',
                'server': null,
              },
            ],
          }), 200);
        },
      );
      ids.add(await createEntry(harness, '2026-12-30', content: 'Doomed'));

      await harness.service.syncDiaryDay('2026-12-30');
      final conflict = harness.service.conflicts.single;

      final resolved = await harness.service.resolveConflict(
        conflict,
        keepLocal: false,
      );
      expect(resolved, isA<Success>());

      final rows = await harness.db.query(
        DatabaseHelper.diaryEntriesTable,
        where: 'id = ?',
        whereArgs: [ids.first],
      );
      expect(rows.single['deleted_at'], isNotNull);
    });

    test('refreshes the token on 401 and retries the same request',
        () async {
      final harness = await makeHarness(
        token: 'stale-token',
        onUnauthorized: () async => 'fresh-token',
        handler: (index, request) async {
          if (index == 0) {
            return http.Response(jsonEncode({'error': 'invalid token'}), 401);
          }
          return http.Response(jsonEncode({'version': 7}), 200);
        },
      );

      final result = await harness.service.syncDiaryDay('2026-12-30');
      expect(result, isA<Success>());
      expect(harness.authHeaders, ['Bearer stale-token', 'Bearer fresh-token']);
      expect(harness.bodies, hasLength(2));
      expect(
        harness.bodies[0]['request_id'],
        harness.bodies[1]['request_id'],
      );
      expect(await harness.syncRepository.cursorForDay('2026-12-30'), 7);
    });

    test('returns the auth failure when the refresh has no token', () async {
      final harness = await makeHarness(
        token: 'stale-token',
        onUnauthorized: () async => null,
        handler: (index, request) async {
          return http.Response(jsonEncode({'error': 'invalid token'}), 401);
        },
      );

      final result = await harness.service.syncDiaryDay('2026-12-30');
      expect(result, isA<Failure>());
      expect(harness.calls, 1);
    });
  });

  group('DiarySyncService.syncRecentDiaryDays', () {
    test('syncs today plus the 7 most recent pending days', () async {
      final harness = await makeHarness(
        now: () => DateTime(2026, 12, 31),
      );
      for (var i = 20; i <= 28; i++) {
        final day = '2026-12-$i';
        await harness.diaryRepository.create(
          day: day,
          content: 'Entry $i',
          createdAt: DateTime.now().toUtc(),
        );
      }

      final result = await harness.service.syncRecentDiaryDays();
      expect(result, isA<Success>());
      expect(harness.days, [
        '2026-12-31',
        '2026-12-28',
        '2026-12-27',
        '2026-12-26',
        '2026-12-25',
        '2026-12-24',
        '2026-12-23',
        '2026-12-22',
      ]);
    });

    test('skips duplicate days', () async {
      final harness = await makeHarness(now: () => DateTime(2026, 12, 31));
      await harness.diaryRepository.create(
        day: '2026-12-31',
        content: 'Today entry',
        createdAt: DateTime.now().toUtc(),
      );

      final result = await harness.service.syncRecentDiaryDays();
      expect(result, isA<Success>());
      expect(harness.days, ['2026-12-31']);
    });

    test('stops at the first failing day', () async {
      final harness = await makeHarness(
        handler: (index, request) async {
          if (index == 1) {
            return http.Response(jsonEncode({'error': 'boom'}), 500);
          }
          return http.Response(jsonEncode({'version': 1}), 200);
        },
      );
      final result = await harness.service.syncDiaryDays(
        ['2026-12-28', '2026-12-29', '2026-12-30'],
      );
      expect(result, isA<Failure>());
      expect(harness.days, ['2026-12-28', '2026-12-29']);
    });
  });
}
