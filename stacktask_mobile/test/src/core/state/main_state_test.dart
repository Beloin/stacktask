import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/state/main_state.dart';

void main() {
  group('MainState', () {
    test('toJson serializes group and archiveGroupFilter', () {
      const state = MainState(group: 'g-1', archiveGroupFilter: 'g-2');
      expect(state.toJson(), {'group': 'g-1', 'archiveGroupFilter': 'g-2'});
    });

    test('toJson serializes nulls', () {
      const state = MainState();
      expect(state.toJson(), {'group': null, 'archiveGroupFilter': null});
    });

    test('fromJson reads fields', () {
      final state = MainState.fromJson({
        'group': 'g-2',
        'archiveGroupFilter': 'g-3',
      });
      expect(state.group, 'g-2');
      expect(state.archiveGroupFilter, 'g-3');
    });

    test('fromJson handles missing fields', () {
      final state = MainState.fromJson({});
      expect(state.group, isNull);
      expect(state.archiveGroupFilter, isNull);
    });

    test('round-trips through json', () {
      const original = MainState(group: 'g-3', archiveGroupFilter: 'g-4');
      final restored = MainState.fromJson(original.toJson());
      expect(restored, original);
    });

    test('equality compares group and archiveGroupFilter', () {
      const a = MainState(group: 'x', archiveGroupFilter: 'y');
      const b = MainState(group: 'x', archiveGroupFilter: 'y');
      const c = MainState(group: 'x', archiveGroupFilter: 'z');
      const d = MainState(group: 'w', archiveGroupFilter: 'y');
      expect(a, equals(b));
      expect(a, isNot(equals(c)));
      expect(a, isNot(equals(d)));
    });

    test('hashCode is consistent with equality', () {
      const a = MainState(group: 'x', archiveGroupFilter: 'y');
      const b = MainState(group: 'x', archiveGroupFilter: 'y');
      expect(a.hashCode, b.hashCode);
    });
  });
}
