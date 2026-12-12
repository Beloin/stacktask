class TaskGroup {
  static const double defaultBlurStrength = 10.0;
  static const double defaultDarkening = 0.35;

  const TaskGroup({
    required this.id,
    required this.name,
    required this.createdAt,
    this.wallpaperUri,
    this.blurEnabled = false,
    this.blurStrength = defaultBlurStrength,
    this.darkening = defaultDarkening,
  });

  static const String defaultId = '00000000-0000-0000-0000-000000000001';
  static const String defaultName = 'Default';

  static const _unset = Object();

  final String id;
  final String name;
  final DateTime createdAt;
  final String? wallpaperUri;
  final bool blurEnabled;
  final double blurStrength;
  final double darkening;

  bool get hasWallpaper => wallpaperUri != null;

  TaskGroup copyWith({
    String? id,
    String? name,
    DateTime? createdAt,
    Object? wallpaperUri = _unset,
    bool? blurEnabled,
    double? blurStrength,
    double? darkening,
  }) {
    return TaskGroup(
      id: id ?? this.id,
      name: name ?? this.name,
      createdAt: createdAt ?? this.createdAt,
      wallpaperUri: identical(wallpaperUri, _unset)
          ? this.wallpaperUri
          : wallpaperUri as String?,
      blurEnabled: blurEnabled ?? this.blurEnabled,
      blurStrength: blurStrength ?? this.blurStrength,
      darkening: darkening ?? this.darkening,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'name': name,
      'created_at': createdAt.toIso8601String(),
      'wallpaper_uri': wallpaperUri,
      'blur_enabled': blurEnabled ? 1 : 0,
      'blur_strength': blurStrength,
      'darkening': darkening,
    };
  }

  factory TaskGroup.fromMap(Map<String, dynamic> map) {
    return TaskGroup(
      id: map['id'] as String,
      name: map['name'] as String,
      createdAt: DateTime.parse(map['created_at'] as String),
      wallpaperUri: map['wallpaper_uri'] as String?,
      blurEnabled: (map['blur_enabled'] as int? ?? 0) == 1,
      blurStrength: (map['blur_strength'] as num?)?.toDouble() ?? defaultBlurStrength,
      darkening: (map['darkening'] as num?)?.toDouble() ?? defaultDarkening,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is TaskGroup &&
          id == other.id &&
          name == other.name &&
          createdAt == other.createdAt &&
          wallpaperUri == other.wallpaperUri &&
          blurEnabled == other.blurEnabled &&
          blurStrength == other.blurStrength &&
          darkening == other.darkening;

  @override
  int get hashCode => Object.hash(
        id,
        name,
        createdAt,
        wallpaperUri,
        blurEnabled,
        blurStrength,
        darkening,
      );

  @override
  String toString() => 'TaskGroup(id: $id, name: $name)';
}
