import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:stacktask_mobile/src/core/database/database_helper.dart';
import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_repository.dart';
import 'package:stacktask_mobile/src/ui/screens/diary_screen.dart';
import 'package:stacktask_mobile/src/ui/view_models/diary_view_model.dart';

const MethodChannel _urlChannel = MethodChannel('plugins.flutter.io/url_launcher');

void main() {
  final now = DateTime(2026, 3, 10);
  final launchedUrls = <String?>[];
  late Database db;
  late DiaryViewModel vm;

  setUpAll(() {
    sqfliteFfiInit();
    databaseFactory = databaseFactoryFfi;
  });

  setUp(() async {
    launchedUrls.clear();
    db = await databaseFactoryFfi.openDatabase(inMemoryDatabasePath);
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
    vm = DiaryViewModel(
      repository: DiaryRepository(database: db),
      now: now,
    );
    await vm.loadVisibleDay();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      _urlChannel,
      (call) async {
        if (call.method == 'launch') {
          launchedUrls.add(call.arguments['url'] as String?);
          return true;
        }
        if (call.method == 'canLaunch') return true;
        return null;
      },
    );
  });

  tearDown(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(_urlChannel, null);
    vm.dispose();
    await db.close();
  });

  Future<void> flushAsync(
    WidgetTester tester,
    bool Function() done,
  ) async {
    await tester.runAsync(() async {
      for (var i = 0; i < 100 && !done(); i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
    });
  }

  Future<void> pumpScreen(WidgetTester tester) async {
    await tester.pumpWidget(MaterialApp(home: DiaryScreen(viewModel: vm)));
    await tester.pumpAndSettle();
  }

  Future<void> sendEntry(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.tap(find.byTooltip('Send'));
    if (text.trim().isNotEmpty) {
      await flushAsync(tester, () => vm.entries.isNotEmpty);
    }
    await tester.pumpAndSettle();
  }

  testWidgets('opens on today with empty state', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Diary'), findsOneWidget);
    expect(find.text('Today'), findsOneWidget);
    expect(find.text('No entries for this day'), findsOneWidget);
  });

  testWidgets('send adds entry and rejects empty input', (tester) async {
    await pumpScreen(tester);

    await sendEntry(tester, '   ');
    expect(vm.entries, isEmpty);

    await sendEntry(tester, '  **Bold** entry  ');
    expect(vm.entries, hasLength(1));
    expect(vm.entries.first.content, '**Bold** entry');
    expect(vm.entries.first.day, '2026-03-10');
    expect(find.text('Bold entry', findRichText: true), findsOneWidget);
    expect(find.text('No entries for this day'), findsNothing);
  });

  testWidgets('markdown renders and links launch through mocked channel',
      (tester) async {
    await tester.runAsync(() async {
      await db.insert(DatabaseHelper.diaryEntriesTable, DiaryEntry(
        id: 'link-1',
        day: '2026-03-10',
        content: 'See [docs](https://example.com)',
        createdAt: DateTime.utc(2026, 3, 10, 9),
      ).toMap());
      await vm.loadVisibleDay();
    });

    await pumpScreen(tester);

    expect(find.text('See docs', findRichText: true), findsOneWidget);
    final rect = tester.getRect(find.text('See docs', findRichText: true));
    await tester.tapAt(Offset(rect.center.dx + rect.width / 4, rect.center.dy));
    await tester.pumpAndSettle();
    expect(launchedUrls, contains('https://example.com'));
  });

  testWidgets('swipe left moves to next day, swipe right to previous',
      (tester) async {
    await pumpScreen(tester);

    await tester.fling(
      find.byType(PageView),
      const Offset(-400, 0),
      1000,
    );
    await tester.pumpAndSettle();
    await flushAsync(tester, () => vm.loadedDayKey == '2026-03-11');
    await tester.pumpAndSettle();
    expect(find.text('Today'), findsNothing);
    expect(find.text('Wed, Mar 11, 2026'), findsOneWidget);
    expect(find.text('No entries for this day'), findsOneWidget);

    await tester.fling(
      find.byType(PageView),
      const Offset(400, 0),
      1000,
    );
    await tester.pumpAndSettle();
    await flushAsync(tester, () => vm.loadedDayKey == '2026-03-10');
    await tester.pumpAndSettle();
    expect(find.text('Today'), findsOneWidget);

    await tester.fling(
      find.byType(PageView),
      const Offset(400, 0),
      1000,
    );
    await tester.pumpAndSettle();
    await flushAsync(tester, () => vm.loadedDayKey == '2026-03-09');
    await tester.pumpAndSettle();
    expect(find.text('Yesterday'), findsOneWidget);
  });

  testWidgets('prev and next arrows change day', (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.byTooltip('Previous day'));
    await flushAsync(tester, () => vm.loadedDayKey == '2026-03-09');
    await tester.pumpAndSettle();
    expect(find.text('Yesterday'), findsOneWidget);

    await tester.tap(find.byTooltip('Next day'));
    await flushAsync(tester, () => vm.loadedDayKey == '2026-03-10');
    await tester.pumpAndSettle();
    expect(find.text('Today'), findsOneWidget);
  });

  testWidgets('long-press edit updates content and shows edited marker',
      (tester) async {
    await pumpScreen(tester);
    await sendEntry(tester, 'Original text');

    await tester.longPress(find.text('Original text', findRichText: true));
    await tester.pumpAndSettle();
    expect(find.text('Edit'), findsOneWidget);
    await tester.tap(find.text('Edit'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField).last, 'Updated text');
    await tester.tap(find.text('Save'));
    await flushAsync(
        tester, () => vm.entries.isNotEmpty && vm.entries.first.isEdited);
    await tester.pumpAndSettle();

    expect(find.text('Updated text', findRichText: true), findsOneWidget);
    expect(find.text('edited'), findsOneWidget);
    expect(vm.entries.first.day, '2026-03-10');
  });

  testWidgets('long-press delete with confirmation removes entry',
      (tester) async {
    await pumpScreen(tester);
    await sendEntry(tester, 'Delete me');

    await tester.longPress(find.text('Delete me', findRichText: true));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete'));
    await tester.pumpAndSettle();
    expect(find.text('Delete entry?'), findsOneWidget);
    await tester.tap(find.text('Delete').last);
    await flushAsync(tester, () => vm.entries.isEmpty);
    await tester.pumpAndSettle();

    expect(find.text('Delete me', findRichText: true), findsNothing);
    expect(find.text('No entries for this day'), findsOneWidget);
    final rows = await tester.runAsync(
      () => db.query(DatabaseHelper.diaryEntriesTable),
    );
    expect(rows!.first['deleted_at'], isNotNull);
    expect(rows.first['updated_at'], isNotNull);
  });

  testWidgets('long-press delete cancel keeps entry', (tester) async {
    await pumpScreen(tester);
    await sendEntry(tester, 'Keep me');

    await tester.longPress(find.text('Keep me', findRichText: true));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Delete'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(find.text('Keep me', findRichText: true), findsOneWidget);
    expect(vm.entries, hasLength(1));
  });
}
