import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';

class DiaryService {
  static final RegExp _dayPattern = RegExp(r'^\d{4}-\d{2}-\d{2}$');

  final List<DiaryEntry> _entries = [];

  List<DiaryEntry> get entries => List.unmodifiable(_entries);

  bool get isEmpty => _entries.isEmpty;

  static bool isValidDay(String day) {
    if (!_dayPattern.hasMatch(day)) return false;
    final parts = day.split('-');
    final year = int.parse(parts[0]);
    final month = int.parse(parts[1]);
    final dayNumber = int.parse(parts[2]);
    if (year < 1 || month < 1 || month > 12 || dayNumber < 1) return false;
    final date = DateTime.utc(year, month, dayNumber);
    return date.year == year && date.month == month && date.day == dayNumber;
  }

  static String formatDayKey(DateTime date) {
    final month = date.month.toString().padLeft(2, '0');
    final day = date.day.toString().padLeft(2, '0');
    return '${date.year}-$month-$day';
  }

  static DateTime localDay(DateTime date) =>
      DateTime(date.year, date.month, date.day);

  static DateTime dayForOffset(DateTime anchor, int offset) =>
      DateTime(anchor.year, anchor.month, anchor.day + offset);

  static int dayOffset(DateTime day, DateTime anchor) {
    final a = DateTime.utc(anchor.year, anchor.month, anchor.day);
    final b = DateTime.utc(day.year, day.month, day.day);
    return b.difference(a).inDays;
  }

  static String formatDayLabel(DateTime day, DateTime anchor) {
    return switch (dayOffset(day, anchor)) {
      0 => 'Today',
      -1 => 'Yesterday',
      _ => _formatCalendarDay(day),
    };
  }

  static String _formatCalendarDay(DateTime day) {
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    return '${weekdays[day.weekday - 1]}, '
        '${months[day.month - 1]} ${day.day}, ${day.year}';
  }

  static Result<String, ErrorCode> normalizeContent(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) {
      return Failure(
        ErrorCode.fromString(message: 'Diary entry cannot be empty'),
      );
    }
    return Success(trimmed);
  }

  static Result<String, ErrorCode> validateDay(String day) {
    if (!isValidDay(day)) {
      return Failure(ErrorCode.fromString(message: 'Invalid diary day: $day'));
    }
    return Success(day);
  }

  void replaceAll(List<DiaryEntry> entries) {
    _entries
      ..clear()
      ..addAll(entries);
  }

  void add(DiaryEntry entry) {
    _entries.add(entry);
  }

  void update(DiaryEntry entry) {
    final i = _entries.indexWhere((e) => e.id == entry.id);
    if (i >= 0) _entries[i] = entry;
  }

  void remove(String id) {
    _entries.removeWhere((e) => e.id == id);
  }

  void clear() {
    _entries.clear();
  }
}
