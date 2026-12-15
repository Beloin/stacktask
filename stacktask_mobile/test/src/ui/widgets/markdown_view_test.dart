import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/ui/widgets/markdown_view.dart';
import 'package:url_launcher/url_launcher.dart';

void main() {
  tearDown(() {
    markdownLinkLauncher = launchUrl;
    markdownCanLaunchUrl = canLaunchUrl;
  });

  testWidgets('MarkdownView renders markdown text', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: MarkdownView(data: '**bold** and `code` and [link](https://example.com)'),
        ),
      ),
    );

    expect(find.textContaining('bold'), findsOneWidget);
    expect(find.textContaining('code'), findsOneWidget);
    expect(find.textContaining('link'), findsOneWidget);
  });

  testWidgets('link tap invokes existing launch flow when launchable', (tester) async {
    Uri? launchedUri;
    LaunchMode? launchedMode;
    markdownCanLaunchUrl = (_) async => true;
    markdownLinkLauncher = (uri, {mode = LaunchMode.platformDefault}) async {
      launchedUri = uri;
      launchedMode = mode;
      return true;
    };

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: MarkdownView(data: '[open](https://example.com/path)'),
        ),
      ),
    );

    await tester.tap(find.text('open'));
    await tester.pump();

    expect(launchedUri, Uri.parse('https://example.com/path'));
    expect(launchedMode, LaunchMode.inAppBrowserView);
  });

  testWidgets('non-launchable link fails gracefully', (tester) async {
    var launchCalled = false;
    markdownCanLaunchUrl = (_) async => false;
    markdownLinkLauncher = (uri, {mode = LaunchMode.platformDefault}) async {
      launchCalled = true;
      return true;
    };

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: MarkdownView(data: '[bad](not-a-real-scheme://x)'),
        ),
      ),
    );

    await tester.tap(find.text('bad'));
    await tester.pump();

    expect(launchCalled, isFalse);
  });
}
