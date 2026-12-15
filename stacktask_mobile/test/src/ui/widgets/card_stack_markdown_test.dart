import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/task_card.dart';
import 'package:stacktask_mobile/src/ui/widgets/card_stack_widget2.dart';
import 'package:stacktask_mobile/src/ui/widgets/markdown_view.dart';
import 'package:url_launcher/url_launcher.dart';

void main() {
  tearDown(() {
    markdownLinkLauncher = launchUrl;
    markdownCanLaunchUrl = canLaunchUrl;
  });

  TaskCard card({required String title, required String description}) {
    return TaskCard(
      id: '1',
      title: title,
      description: description,
      tag: 'dev',
      createdAt: DateTime(2025, 1, 1),
    );
  }

  testWidgets('list item renders markdown and keeps plain text', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            height: 600,
            width: 400,
            child: CardStackWidget2(
              cards: [
                card(
                  title: 'Plain title',
                  description: '**bold** `code` [link](https://example.com)',
                ),
              ],
            ),
          ),
        ),
      ),
    );

    expect(find.text('Plain title'), findsOneWidget);
    expect(find.textContaining('bold'), findsOneWidget);
    expect(find.textContaining('code'), findsOneWidget);
    expect(find.textContaining('link'), findsOneWidget);
  });

  testWidgets('plain description still renders', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            height: 600,
            width: 400,
            child: CardStackWidget2(
              cards: [
                card(title: 'Task', description: 'just plain text'),
              ],
            ),
          ),
        ),
      ),
    );

    expect(find.text('just plain text'), findsOneWidget);
  });

  testWidgets('tapping markdown link in list item uses existing launch flow', (tester) async {
    Uri? launchedUri;
    var tappedCard = false;
    markdownCanLaunchUrl = (_) async => true;
    markdownLinkLauncher = (uri, {mode = LaunchMode.platformDefault}) async {
      launchedUri = uri;
      return true;
    };

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            height: 600,
            width: 400,
            child: CardStackWidget2(
              cards: [
                card(
                  title: 'Task',
                  description: 'See [docs](https://example.com/docs)',
                ),
              ],
              onCardTap: (_) => tappedCard = true,
            ),
          ),
        ),
      ),
    );

    final richTextFinder = find.byWidgetPredicate((w) =>
        w is RichText && w.text.toPlainText().contains('docs'));
    expect(richTextFinder, findsOneWidget);
    final richText = tester.widget<RichText>(richTextFinder);
    richText.text.visitChildren((span) {
      if (span is TextSpan && span.text == 'docs') {
        final recognizer = span.recognizer;
        if (recognizer is TapGestureRecognizer) {
          recognizer.onTap?.call();
        }
      }
      return true;
    });
    await tester.pump();

    expect(launchedUri, Uri.parse('https://example.com/docs'));
    expect(tappedCard, isFalse);
  });
}
