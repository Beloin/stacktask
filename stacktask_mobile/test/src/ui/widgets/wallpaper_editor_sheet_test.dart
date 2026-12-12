import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/task_group.dart';
import 'package:stacktask_mobile/src/ui/widgets/wallpaper_editor_sheet.dart';

void main() {
  final now = DateTime(2025, 1, 15);
  final pngBytes = Uint8List.fromList(base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
    'AAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ));

  Future<void> pumpSheet(
    WidgetTester tester, {
    required TaskGroup group,
    required WallpaperSaveCallback onSave,
    Future<Uint8List?> Function(TaskGroup group)? previewLoader,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: FilledButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => Scaffold(
                      body: WallpaperEditorSheet(
                        group: group,
                        previewLoader: previewLoader ?? (_) async => null,
                        onSave: onSave,
                      ),
                    ),
                  ),
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  testWidgets('save passes the group defaults untouched', (tester) async {
    final calls = <({String? path, bool remove, bool blur})>[];
    await pumpSheet(
      tester,
      group: TaskGroup(id: 'g-1', name: 'Work', createdAt: now),
      onSave: ({
        required groupId,
        newImageSourcePath,
        removeImage = false,
        required blurEnabled,
        required blurStrength,
        required darkening,
      }) async {
        calls.add((
          path: newImageSourcePath,
          remove: removeImage,
          blur: blurEnabled,
        ));
        return true;
      },
    );

    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(calls, hasLength(1));
    expect(calls.single.path, isNull);
    expect(calls.single.remove, isFalse);
    expect(calls.single.blur, isFalse);
  });

  testWidgets('blur toggle propagates to save', (tester) async {
    final calls = <({String? path, bool remove, bool blur})>[];
    await pumpSheet(
      tester,
      group: TaskGroup(id: 'g-1', name: 'Work', createdAt: now),
      onSave: ({
        required groupId,
        newImageSourcePath,
        removeImage = false,
        required blurEnabled,
        required blurStrength,
        required darkening,
      }) async {
        calls.add((
          path: newImageSourcePath,
          remove: removeImage,
          blur: blurEnabled,
        ));
        return true;
      },
    );

    await tester.tap(find.byType(SwitchListTile));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(calls.single.blur, isTrue);
  });

  testWidgets('remove clears the preview and saves removeImage', (tester) async {
    final calls = <({String? path, bool remove, bool blur})>[];
    await pumpSheet(
      tester,
      group: TaskGroup(
        id: 'g-1',
        name: 'Work',
        createdAt: now,
        wallpaperUri: 'file:///documents/wallpaper-g-1.png',
      ),
      previewLoader: (_) async => pngBytes,
      onSave: ({
        required groupId,
        newImageSourcePath,
        removeImage = false,
        required blurEnabled,
        required blurStrength,
        required darkening,
      }) async {
        calls.add((
          path: newImageSourcePath,
          remove: removeImage,
          blur: blurEnabled,
        ));
        return true;
      },
    );

    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();
    expect(find.text('No wallpaper set'), findsOneWidget);

    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(calls.single.remove, isTrue);
  });

  testWidgets('blur toggle applies blur to the preview live', (tester) async {
    await pumpSheet(
      tester,
      group: TaskGroup(
        id: 'g-1',
        name: 'Work',
        createdAt: now,
        wallpaperUri: 'file:///documents/wallpaper-g-1.png',
      ),
      previewLoader: (_) async => pngBytes,
      onSave: ({
        required groupId,
        newImageSourcePath,
        removeImage = false,
        required blurEnabled,
        required blurStrength,
        required darkening,
      }) async =>
          true,
    );

    expect(find.byType(ImageFiltered), findsNothing);

    await tester.tap(find.byType(SwitchListTile));
    await tester.pumpAndSettle();

    expect(find.byType(ImageFiltered), findsOneWidget);
  });

  testWidgets('existing wallpaper is previewed from bytes', (tester) async {
    await pumpSheet(
      tester,
      group: TaskGroup(
        id: 'g-1',
        name: 'Work',
        createdAt: now,
        wallpaperUri: 'file:///documents/wallpaper-g-1.png',
      ),
      previewLoader: (_) async => pngBytes,
      onSave: ({
        required groupId,
        newImageSourcePath,
        removeImage = false,
        required blurEnabled,
        required blurStrength,
        required darkening,
      }) async =>
          true,
    );

    final imageFinder = find.byType(Image);
    expect(imageFinder, findsOneWidget);
    final image = tester.widget<Image>(imageFinder);
    expect(image.image, isA<MemoryImage>());
    final memoryImage = image.image as MemoryImage;
    expect(memoryImage.bytes, pngBytes);
  });
}
