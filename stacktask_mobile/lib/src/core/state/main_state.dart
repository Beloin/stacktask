import 'package:stacktask_mobile/src/core/state/json_serializable.dart';

class MainState implements JsonSerializable {
  final String? group;
  final String? archiveGroupFilter;

  const MainState({this.group, this.archiveGroupFilter});

  @override
  Map<String, dynamic> toJson() => {
        'group': group,
        'archiveGroupFilter': archiveGroupFilter,
      };

  factory MainState.fromJson(Map<String, dynamic> json) => MainState(
        group: json['group'] as String?,
        archiveGroupFilter: json['archiveGroupFilter'] as String?,
      );

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is MainState &&
          group == other.group &&
          archiveGroupFilter == other.archiveGroupFilter;

  @override
  int get hashCode => Object.hash(group, archiveGroupFilter);
}
