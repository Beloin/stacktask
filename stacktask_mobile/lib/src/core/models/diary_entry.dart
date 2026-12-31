class DiaryEntry {
  const DiaryEntry({
    required this.id,
    required this.day,
    required this.content,
    required this.createdAt,
    this.updatedAt,
    this.deletedAt,
  });

  final String id;
  final String day;
  final String content;
  final DateTime createdAt;
  final DateTime? updatedAt;
  final DateTime? deletedAt;

  bool get isEdited => updatedAt != null;
  bool get isDeleted => deletedAt != null;

  DiaryEntry copyWith({
    String? id,
    String? day,
    String? content,
    DateTime? createdAt,
    DateTime? updatedAt,
    bool clearUpdatedAt = false,
    DateTime? deletedAt,
    bool clearDeletedAt = false,
  }) {
    return DiaryEntry(
      id: id ?? this.id,
      day: day ?? this.day,
      content: content ?? this.content,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: clearUpdatedAt ? null : (updatedAt ?? this.updatedAt),
      deletedAt: clearDeletedAt ? null : (deletedAt ?? this.deletedAt),
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'day': day,
      'content': content,
      'created_at': createdAt.toUtc().toIso8601String(),
      'updated_at': updatedAt?.toUtc().toIso8601String(),
      'deleted_at': deletedAt?.toUtc().toIso8601String(),
    };
  }

  factory DiaryEntry.fromMap(Map<String, dynamic> map) {
    final updated = map['updated_at'] as String?;
    final deleted = map['deleted_at'] as String?;
    return DiaryEntry(
      id: map['id'] as String,
      day: map['day'] as String,
      content: map['content'] as String,
      createdAt: DateTime.parse(map['created_at'] as String),
      updatedAt: updated == null ? null : DateTime.parse(updated),
      deletedAt: deleted == null ? null : DateTime.parse(deleted),
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is DiaryEntry &&
          id == other.id &&
          day == other.day &&
          content == other.content &&
          createdAt == other.createdAt &&
          updatedAt == other.updatedAt &&
          deletedAt == other.deletedAt;

  @override
  int get hashCode =>
      Object.hash(id, day, content, createdAt, updatedAt, deletedAt);

  @override
  String toString() =>
      'DiaryEntry(id: $id, day: $day, content: $content, createdAt: $createdAt)';
}
