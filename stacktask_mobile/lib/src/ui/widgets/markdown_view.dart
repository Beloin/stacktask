import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:stacktask_mobile/src/core/theme/app_theme.dart';
import 'package:url_launcher/url_launcher.dart';

Future<bool> Function(Uri uri, {LaunchMode mode}) markdownLinkLauncher =
    launchUrl;
Future<bool> Function(Uri uri) markdownCanLaunchUrl = canLaunchUrl;

Future<void> launchMarkdownLink(
  String? href, {
  VoidCallback? onLinkHandled,
}) async {
  if (href == null || href.isEmpty) return;
  final uri = Uri.tryParse(href);
  if (uri == null) return;
  if (!await markdownCanLaunchUrl(uri)) return;
  onLinkHandled?.call();
  await markdownLinkLauncher(uri, mode: LaunchMode.inAppBrowserView);
}

MarkdownStyleSheet buildMarkdownStyle(BuildContext context) {
  final base = MarkdownStyleSheet.fromTheme(Theme.of(context));
  return base.copyWith(
    p: const TextStyle(
      color: Colors.white,
      fontSize: 15,
      fontWeight: FontWeight.w400,
      height: 1.5,
    ),
    h1: const TextStyle(
      color: Colors.white,
      fontSize: 24,
      fontWeight: FontWeight.w800,
      height: 1.3,
    ),
    h2: const TextStyle(
      color: Colors.white,
      fontSize: 20,
      fontWeight: FontWeight.w700,
      height: 1.3,
    ),
    h3: const TextStyle(
      color: Colors.white,
      fontSize: 17,
      fontWeight: FontWeight.w700,
      height: 1.3,
    ),
    h4: const TextStyle(
      color: Colors.white,
      fontSize: 15,
      fontWeight: FontWeight.w700,
    ),
    h5: const TextStyle(
      color: Colors.white,
      fontSize: 14,
      fontWeight: FontWeight.w700,
    ),
    h6: const TextStyle(
      color: Colors.white,
      fontSize: 13,
      fontWeight: FontWeight.w700,
    ),
    strong: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
    em: const TextStyle(fontStyle: FontStyle.italic),
    code: const TextStyle(
      color: AppColors.accentLight,
      fontFamily: 'monospace',
      fontSize: 13,
      backgroundColor: AppColors.inputFill,
    ),
    blockquote: const TextStyle(color: AppColors.textMuted),
    blockquoteDecoration: BoxDecoration(
      color: Colors.white.withValues(alpha: 0.06),
      borderRadius: BorderRadius.circular(8),
    ),
    codeblockDecoration: BoxDecoration(
      color: AppColors.inputFill,
      borderRadius: BorderRadius.circular(8),
    ),
    a: const TextStyle(color: AppColors.accentLight),
    listIndent: 24.0,
  );
}

class MarkdownView extends StatelessWidget {
  final String data;

  const MarkdownView({super.key, required this.data});

  @override
  Widget build(BuildContext context) {
    return MarkdownBody(
      data: data,
      selectable: true,
      styleSheet: buildMarkdownStyle(context),
      onTapLink: (text, href, title) => launchMarkdownLink(href),
    );
  }
}
