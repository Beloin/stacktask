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
  final maxScroll = (cards.length - 1) * 40.0;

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

  testWidgets('strong fling reaches the last card and stays slot-aligned',
      (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 60),
      9000,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(maxScroll, 0.001));
    scroll.dispose();
  });

  testWidgets('moderate fling ends slot-aligned within the stack',
      (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 60),
      1000,
    );
    await tester.pumpAndSettle();

    expect(scroll.value % 40.0, closeTo(0.0, 0.001));
    expect(scroll.value, greaterThanOrEqualTo(0.0));
    expect(scroll.value, lessThanOrEqualTo(maxScroll));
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

  testWidgets('fling up returns to rest from the end', (tester) async {
    final scroll = ValueNotifier<double>(0);
    await pumpStack(tester, scroll);

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 60),
      9000,
    );
    await tester.pumpAndSettle();
    expect(scroll.value, closeTo(maxScroll, 0.001));

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, -60),
      9000,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(0.0, 0.001));
    scroll.dispose();
  });

  testWidgets('strong upward fling returns to rest from mid-stack',
      (tester) async {
    final deepCards = List.generate(
      30,
      (i) => TaskCard(
        id: 'd-$i',
        title: 'Deep $i',
        tag: 'dev',
        createdAt: DateTime(2025, 1, 1),
      ),
    );
    final scroll = ValueNotifier<double>(0);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            height: 600,
            width: 400,
            child: CardStackWidget2(
              cards: deepCards,
              scrollOffsetNotifier: scroll,
            ),
          ),
        ),
      ),
    );

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, 420),
      1000,
    );
    await tester.pumpAndSettle();
    expect(scroll.value, closeTo(15 * 40.0, 0.001));

    await tester.fling(
      find.byType(CardStackWidget2),
      const Offset(0, -60),
      9000,
    );
    await tester.pumpAndSettle();

    expect(scroll.value, closeTo(0.0, 0.001));
    scroll.dispose();
  });
}
