import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/models/task_group.dart';

void main() {
  group('TaskGroup', () {
    final now = DateTime(2025, 1, 15, 10, 30);
    final group = TaskGroup(
      id: 'g-1',
      name: 'Work',
      createdAt: now,
    );

    test('stores all fields', () {
      expect(group.id, 'g-1');
      expect(group.name, 'Work');
      expect(group.createdAt, now);
    });

    test('copyWith preserves unspecified fields', () {
      final renamed = group.copyWith(name: 'Personal');
      expect(renamed.id, group.id);
      expect(renamed.name, 'Personal');
      expect(renamed.createdAt, group.createdAt);
    });

    test('toMap and fromMap round-trip', () {
      final map = group.toMap();
      final restored = TaskGroup.fromMap(map);
      expect(restored.id, group.id);
      expect(restored.name, group.name);
      expect(restored.createdAt, group.createdAt);
    });

    test('equality works for identical groups', () {
      final same = TaskGroup(
        id: 'g-1',
        name: 'Work',
        createdAt: now,
      );
      expect(group, equals(same));
    });

    test('inequality when fields differ', () {
      final other = group.copyWith(name: 'Other');
      expect(group, isNot(equals(other)));
    });

    test('hashCode is consistent with equality', () {
      final same = TaskGroup(
        id: 'g-1',
        name: 'Work',
        createdAt: now,
      );
      expect(group.hashCode, same.hashCode);
    });

    test('toString contains id and name', () {
      expect(group.toString(), contains('g-1'));
      expect(group.toString(), contains('Work'));
    });

    test('defaultId and defaultName are stable', () {
      expect(TaskGroup.defaultId, '00000000-0000-0000-0000-000000000001');
      expect(TaskGroup.defaultName, 'Default');
    });

    test('wallpaper defaults', () {
      expect(group.wallpaperUri, isNull);
      expect(group.blurEnabled, isFalse);
      expect(group.blurStrength, TaskGroup.defaultBlurStrength);
      expect(group.darkening, TaskGroup.defaultDarkening);
      expect(group.hasWallpaper, isFalse);
    });

    test('copyWith clears wallpaperUri when passed null', () {
      final withWallpaper = group.copyWith(wallpaperUri: 'file:///w.png');
      expect(withWallpaper.wallpaperUri, 'file:///w.png');
      expect(withWallpaper.hasWallpaper, isTrue);

      final cleared = withWallpaper.copyWith(wallpaperUri: null);
      expect(cleared.wallpaperUri, isNull);
      expect(cleared.hasWallpaper, isFalse);
    });

    test('copyWith keeps wallpaperUri when unspecified', () {
      final withWallpaper = group.copyWith(
        wallpaperUri: 'file:///w.png',
        blurEnabled: true,
        blurStrength: 4,
        darkening: 0.6,
      );
      final renamed = withWallpaper.copyWith(name: 'Personal');
      expect(renamed.wallpaperUri, 'file:///w.png');
      expect(renamed.blurEnabled, isTrue);
      expect(renamed.blurStrength, 4);
      expect(renamed.darkening, 0.6);
    });

    test('toMap and fromMap round-trip wallpaper fields', () {
      final withWallpaper = group.copyWith(
        wallpaperUri: 'file:///documents/wallpaper-g-1.png',
        blurEnabled: true,
        blurStrength: 18,
        darkening: 0.5,
      );
      final restored = TaskGroup.fromMap(withWallpaper.toMap());
      expect(restored.wallpaperUri, withWallpaper.wallpaperUri);
      expect(restored.blurEnabled, isTrue);
      expect(restored.blurStrength, 18);
      expect(restored.darkening, 0.5);
      expect(restored, equals(withWallpaper));
    });

    test('fromMap applies defaults for missing wallpaper columns', () {
      final restored = TaskGroup.fromMap({
        'id': 'g-1',
        'name': 'Work',
        'created_at': now.toIso8601String(),
      });
      expect(restored.wallpaperUri, isNull);
      expect(restored.blurEnabled, isFalse);
      expect(restored.blurStrength, TaskGroup.defaultBlurStrength);
      expect(restored.darkening, TaskGroup.defaultDarkening);
    });
  });
}
