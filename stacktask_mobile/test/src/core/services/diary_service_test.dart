import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/diary_service.dart';
import '../../test_helpers.dart';

void main() {
  group('DiaryService', () {
    final anchor = DateTime(2026, 3, 8);

    test('isValidDay accepts real calendar dates and rejects malformed ones',
        () {
      expect(DiaryService.isValidDay('2025-03-10'), isTrue);
      expect(DiaryService.isValidDay('2024-02-29'), isTrue);
      for (final day in [
        '', '2025-3-1', '2025-02-29', '2025-13-01', '2025-00-10',
        '2025-03-32', '2025/03/10', '2025-03-10T00:00:00Z',
      ]) {
        expect(DiaryService.isValidDay(day), isFalse, reason: 'Should reject $day');
      }
    });

    test('formatDayKey uses local date components', () {
      expect(DiaryService.formatDayKey(DateTime(2025, 1, 2, 23, 59)),
          '2025-01-02');
    });

    test('dayForOffset and dayOffset handle month/year boundaries', () {
      expect(DiaryService.formatDayKey(DiaryService.dayForOffset(anchor, -1)),
          '2026-03-07');
      expect(DiaryService.formatDayKey(DiaryService.dayForOffset(anchor, 1)),
          '2026-03-09');
      expect(DiaryService.dayOffset(DateTime(2026, 3, 7), anchor), -1);
      expect(DiaryService.dayOffset(DateTime(2026, 3, 9), anchor), 1);
      expect(DiaryService.dayOffset(DateTime(2027, 1, 1), anchor), 299);
    });

    test('formatDayLabel uses Today, Yesterday and calendar format', () {
      expect(DiaryService.formatDayLabel(anchor, anchor), 'Today');
      expect(DiaryService.formatDayLabel(DateTime(2026, 3, 7), anchor),
          'Yesterday');
      expect(DiaryService.formatDayLabel(DateTime(2025, 12, 25), anchor),
          'Thu, Dec 25, 2025');
    });

    test('normalizeContent trims and rejects empty strings', () {
      DiaryService.normalizeContent('  hello  ').when(
        success: (value) => expect(value, 'hello'),
        failure: (error) => fail('Should not fail: $error'),
      );
      expect(DiaryService.normalizeContent('  \n '), isA<Failure>());
    });

    test('validateDay returns failure for invalid day keys', () {
      expect(DiaryService.validateDay('2025-03-10'), isA<Success>());
      expect(DiaryService.validateDay('bad'), isA<Failure>());
    });

    test('in-memory entries support replace, add, update, remove, clear', () {
      final service = DiaryService();
      final first = DiaryEntry(
        id: '1', day: '2025-03-10', content: 'First',
        createdAt: DateTime.utc(2025, 3, 10),
      );
      final second = first.copyWith(id: '2', content: 'Second');
      service.replaceAll([first, second]);
      expect(service.entries.map((e) => e.id).toList(), ['1', '2']);
      expect(() => service.entries.add(first), throwsUnsupportedError);

      service.update(first.copyWith(content: 'Edited'));
      expect(service.entries.first.content, 'Edited');

      service.remove('1');
      expect(service.entries.map((e) => e.id).toList(), ['2']);

      service.clear();
      expect(service.isEmpty, isTrue);
    });
  });
}
