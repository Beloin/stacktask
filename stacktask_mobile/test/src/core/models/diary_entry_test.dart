import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';

void main() {
  group('DiaryEntry', () {
    final created = DateTime.utc(2025, 3, 10, 12, 30);

    test('toMap and fromMap round trip including nullable timestamps', () {
      final entry = DiaryEntry(
        id: 'd-1',
        day: '2025-03-10',
        content: 'Hello **world**',
        createdAt: created,
      );
      final map = entry.toMap();
      expect(map['updated_at'], isNull);
      expect(map['deleted_at'], isNull);
      expect(DiaryEntry.fromMap(map), entry);
    });

    test('fromMap parses updated and deleted timestamps', () {
      final entry = DiaryEntry(
        id: 'd-1',
        day: '2025-03-10',
        content: 'Edited',
        createdAt: created,
        updatedAt: created.add(const Duration(minutes: 5)),
        deletedAt: created.add(const Duration(minutes: 10)),
      );
      expect(DiaryEntry.fromMap(entry.toMap()), entry);
      expect(entry.isEdited, isTrue);
      expect(entry.isDeleted, isTrue);
    });

    test('copyWith clears nullable timestamps', () {
      final entry = DiaryEntry(
        id: 'd-1',
        day: '2025-03-10',
        content: 'Entry',
        createdAt: created,
        updatedAt: created.add(const Duration(minutes: 5)),
        deletedAt: created.add(const Duration(minutes: 10)),
      );
      final cleared = entry.copyWith(
        clearUpdatedAt: true,
        clearDeletedAt: true,
      );
      expect(cleared.updatedAt, isNull);
      expect(cleared.deletedAt, isNull);
      expect(cleared.day, entry.day);
      expect(cleared.createdAt, entry.createdAt);
    });
  });
}
