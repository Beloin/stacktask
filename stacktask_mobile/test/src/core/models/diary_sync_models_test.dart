import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';

void main() {
  final createdAt = DateTime.utc(2026, 12, 30, 9, 30);

  DiaryEntry entry({
    String id = 'e-1',
    String day = '2026-12-30',
    String content = '**hello**',
    DateTime? updated,
    DateTime? deleted,
  }) {
    return DiaryEntry(
      id: id,
      day: day,
      content: content,
      createdAt: createdAt,
      updatedAt: updated,
      deletedAt: deleted,
    );
  }

  group('DiaryChange', () {
    test('toMap and fromMap round-trip', () {
      final change = DiaryChange(
        id: 'c-1',
        day: '2026-12-30',
        entityId: 'e-1',
        changeType: DiaryChangeType.update,
        payload: jsonEncode(entry(updated: createdAt).toMap()),
        createdAt: DateTime.utc(2026, 12, 30, 10),
      );

      final restored = DiaryChange.fromMap(change.toMap());
      expect(restored.id, 'c-1');
      expect(restored.day, '2026-12-30');
      expect(restored.entityId, 'e-1');
      expect(restored.changeType, DiaryChangeType.update);
      expect(restored.createdAt, change.createdAt);
    });

    test('entryPayload parses a stored entry', () {
      final change = DiaryChange(
        id: 'c-2',
        day: '2026-12-30',
        entityId: 'e-1',
        changeType: DiaryChangeType.insert,
        payload: jsonEncode(entry(content: 'Stored').toMap()),
        createdAt: createdAt,
      );
      final payload = change.entryPayload;
      expect(payload, isNotNull);
      expect(payload!.content, 'Stored');
    });

    test('entryPayload returns null for malformed payload', () {
      final bad = DiaryChange(
        id: 'c-3',
        day: '2026-12-30',
        entityId: 'e-1',
        changeType: DiaryChangeType.insert,
        payload: 'not json',
        createdAt: createdAt,
      );
      expect(bad.entryPayload, isNull);
    });
  });

  group('DiaryEntryDelta', () {
    test('isEmpty when no changes', () {
      expect(const DiaryEntryDelta().isEmpty, isTrue);
      expect(
        DiaryEntryDelta(added: [entry()]).isEmpty,
        isFalse,
      );
    });

    test('toJson omits empty sections', () {
      final json = const DiaryEntryDelta().toJson();
      expect(json.containsKey('added'), isFalse);
      expect(json.containsKey('updated'), isFalse);
      expect(json.containsKey('deleted'), isFalse);
    });

    test('fromJson parses entries and deleted ids', () {
      final json = {
        'added': [entry(id: 'a-1').toMap()],
        'updated': [entry(id: 'u-1', content: 'New').toMap()],
        'deleted': ['d-1'],
      };
      final delta = DiaryEntryDelta.fromJson(json);
      expect(delta.added, hasLength(1));
      expect(delta.added.first.id, 'a-1');
      expect(delta.updated, hasLength(1));
      expect(delta.updated.first.content, 'New');
      expect(delta.deleted, ['d-1']);
    });

    test('fromJson tolerates missing sections and bad rows', () {
      final delta = DiaryEntryDelta.fromJson({
        'added': [
          entry(id: 'ok').toMap(),
          {'id': 3},
          'garbage',
        ],
        'deleted': [1, 'd-1'],
      });
      expect(delta.added, hasLength(1));
      expect(delta.deleted, ['d-1']);
    });
  });

  group('DiarySyncRequest', () {
    test('toJson omits entries for a pure refresh', () {
      final request = DiarySyncRequest(
        requestId: 'req-1',
        version: 5,
      );
      final json = request.toJson();
      expect(json['request_id'], 'req-1');
      expect(json['version'], 5);
      expect(json.containsKey('entries'), isFalse);
    });

    test('toJson includes only non-empty sections', () {
      final request = DiarySyncRequest(
        requestId: 'req-2',
        version: 0,
        entries: DiaryEntryDelta(added: [entry()], deleted: ['x']),
      );
      final json = request.toJson();
      final entries = json['entries'] as Map<String, dynamic>;
      expect(entries['added'], hasLength(1));
      expect(entries.containsKey('updated'), isFalse);
      expect(entries['deleted'], ['x']);
    });
  });

  group('DiarySyncResponse', () {
    test('fromJson parses version, delta and conflicts', () {
      final serverEntry = entry(
        id: 'conflicted',
        content: 'Server version',
        updated: createdAt,
      );
      final json = {
        'version': 8,
        'entries': {
          'added': [entry(id: 'srv-1').toMap()],
          'deleted': ['srv-2'],
        },
        'conflicts': [
          {
            'kind': 'diary_entry',
            'id': 'conflicted',
            'reason': 'concurrent_edit',
            'server': serverEntry.toMap(),
          },
          {
            'kind': 'diary_entry',
            'id': 'gone',
            'reason': 'deleted',
            'server': null,
          },
        ],
      };

      final response = DiarySyncResponse.fromJson('2026-12-30', json);
      expect(response.version, 8);
      expect(response.entries!.added.first.id, 'srv-1');
      expect(response.entries!.deleted, ['srv-2']);
      expect(response.conflicts, hasLength(2));

      final first = response.conflicts!.first;
      expect(first.kind, DiaryConflict.kindDiaryEntry);
      expect(first.id, 'conflicted');
      expect(first.reason, DiaryConflict.reasonConcurrentEdit);
      expect(first.day, '2026-12-30');
      expect(first.server!.content, 'Server version');

      final second = response.conflicts![1];
      expect(second.server, isNull);
      expect(second.reason, DiaryConflict.reasonDeleted);
    });

    test('fromJson tolerates a bare response', () {
      final response = DiarySyncResponse.fromJson('2026-12-30', {'version': 3});
      expect(response.version, 3);
      expect(response.entries, isNull);
      expect(response.conflicts, isNull);
    });
  });
}
