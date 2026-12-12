import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/task_card.dart';
import 'package:stacktask_mobile/src/ui/widgets/card_stack_widget2.dart';

void main() {
  final cards = List.generate(
    10,
    (i) => TaskCard(
      id: 't-$i',
      title: 'Task $i',
      tag: 'dev',
      createdAt: DateTime(2025, 1, 1),
    ),
  );

  Future<void> pumpStack(WidgetTester tester, ValueNotifier<double> scroll) {
    return tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            height: 600,
            width: 400,
            child: CardStackWidget2(
              cards: cards,
              scrollOffsetNotifier: scroll,
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('fling travel is capped at five slots', (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 60),
      9000,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(5 * 40.0, 0.001));
    scroll.dispose();
  });

  testWidgets('moderate fling travels a bounded slot count', (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 60),
      500,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(4 * 40.0, 0.001));
    scroll.dispose();
  });

  testWidgets('light release snaps to the nearest slot', (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 170),
      100,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(4 * 40.0, 0.001));
    scroll.dispose();
  });

  testWidgets('fling up scrolls back toward the front card', (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 60),
      9000,
    );
    await tester.pumpAndSettle();
    expect(scroll.value, closeTo(5 * 40.0, 0.001));

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, -60),
      9000,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(0.0, 0.001));
    scroll.dispose();
  });

  testWidgets('fling is clamped to the last card', (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 900),
      9000,
    );
    await tester.pumpAndSettle();

    final maxScroll = (cards.length - 1) * 40.0;
    expect(scroll.value, closeTo(maxScroll, 0.001));
    scroll.dispose();
  });
}
