import 'dart:convert';

import 'package:stacktask_mobile/src/core/models/diary_entry.dart';

enum DiaryChangeType { insert, update, delete }

class DiaryChange {
  const DiaryChange({
    required this.id,
    required this.day,
    required this.entityId,
    required this.changeType,
    required this.payload,
    required this.createdAt,
  });

  final String id;
  final String day;
  final String entityId;
  final DiaryChangeType changeType;
  final String payload;
  final DateTime createdAt;

  DiaryEntry? get entryPayload {
    final dynamic decoded;
    try {
      decoded = jsonDecode(payload);
    } catch (_) {
      return null;
    }
    if (decoded is! Map<String, dynamic>) return null;
    try {
      return DiaryEntry.fromMap(decoded);
    } catch (_) {
      return null;
    }
  }

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'day': day,
      'entity_id': entityId,
      'change_type': changeType.name,
      'payload': payload,
      'created_at': createdAt.toIso8601String(),
    };
  }

  factory DiaryChange.fromMap(Map<String, dynamic> map) {
    return DiaryChange(
      id: map['id'] as String,
      day: map['day'] as String,
      entityId: map['entity_id'] as String,
      changeType: DiaryChangeType.values.firstWhere(
        (e) => e.name == map['change_type'],
        orElse: () => DiaryChangeType.update,
      ),
      payload: map['payload'] as String,
      createdAt: DateTime.parse(map['created_at'] as String),
    );
  }

  @override
  String toString() =>
      'DiaryChange(id: $id, day: $day, entityId: $entityId, '
      'changeType: $changeType, createdAt: $createdAt)';
}

class DiaryEntryDelta {
  const DiaryEntryDelta({
    this.added = const [],
    this.updated = const [],
    this.deleted = const [],
  });

  final List<DiaryEntry> added;
  final List<DiaryEntry> updated;
  final List<String> deleted;

  bool get isEmpty =>
      added.isEmpty && updated.isEmpty && deleted.isEmpty;

  Map<String, dynamic> toJson() {
    return {
      if (added.isNotEmpty) 'added': added.map((e) => e.toMap()).toList(),
      if (updated.isNotEmpty) 'updated': updated.map((e) => e.toMap()).toList(),
      if (deleted.isNotEmpty) 'deleted': List<String>.from(deleted),
    };
  }

  factory DiaryEntryDelta.fromJson(Map<String, dynamic> map) {
    List<DiaryEntry> parseEntries(Object? raw) {
      if (raw is! List) return const [];
      final entries = <DiaryEntry>[];
      for (final item in raw) {
        if (item is! Map<String, dynamic>) continue;
        final day = item['day'];
        if (day is! String) continue;
        final id = item['id'];
        final content = item['content'];
        final createdAt = item['created_at'];
        if (id is! String ||
            content is! String ||
            createdAt is! String) {
          continue;
        }
        try {
          entries.add(DiaryEntry.fromMap(item));
        } catch (_) {
          continue;
        }
      }
      return entries;
    }

    List<String> parseIds(Object? raw) {
      if (raw is! List) return const [];
      return raw.whereType<String>().toList();
    }

    return DiaryEntryDelta(
      added: parseEntries(map['added']),
      updated: parseEntries(map['updated']),
      deleted: parseIds(map['deleted']),
    );
  }
}

class DiarySyncRequest {
  const DiarySyncRequest({
    required this.requestId,
    required this.version,
    this.entries,
  });

  final String requestId;
  final int version;
  final DiaryEntryDelta? entries;

  Map<String, dynamic> toJson() {
    return {
      'request_id': requestId,
      'version': version,
      if (entries != null && !entries!.isEmpty) 'entries': entries!.toJson(),
    };
  }
}

class DiaryConflict {
  const DiaryConflict({
    required this.kind,
    required this.id,
    required this.reason,
    required this.day,
    this.server,
  });

  static const kindDiaryEntry = 'diary_entry';
  static const reasonConcurrentEdit = 'concurrent_edit';
  static const reasonDeleted = 'deleted';
  static const reasonRecreated = 'recreated';

  final String kind;
  final String id;
  final String reason;
  final String day;
  final DiaryEntry? server;

  factory DiaryConflict.fromJson(String day, Map<String, dynamic> map) {
    final rawServer = map['server'];
    DiaryEntry? server;
    if (rawServer is Map<String, dynamic>) {
      server = DiaryEntry.fromMap(rawServer);
    }
    return DiaryConflict(
      kind: map['kind'] is String ? map['kind'] as String : kindDiaryEntry,
      id: map['id'] is String ? map['id'] as String : '',
      reason: map['reason'] is String ? map['reason'] as String : '',
      day: day,
      server: server,
    );
  }
}

class DiarySyncResponse {
  const DiarySyncResponse({
    required this.version,
    this.entries,
    this.conflicts,
  });

  final int? version;
  final DiaryEntryDelta? entries;
  final List<DiaryConflict>? conflicts;

  factory DiarySyncResponse.fromJson(String day, Map<String, dynamic> map) {
    final rawVersion = map['version'];
    int? version;
    if (rawVersion is int) {
      version = rawVersion;
    } else if (rawVersion is num) {
      version = rawVersion.toInt();
    }

    DiaryEntryDelta? entries;
    final rawEntries = map['entries'];
    if (rawEntries is Map<String, dynamic>) {
      entries = DiaryEntryDelta.fromJson(rawEntries);
    }

    List<DiaryConflict>? conflicts;
    final rawConflicts = map['conflicts'];
    if (rawConflicts is List) {
      conflicts = [
        for (final item in rawConflicts)
          if (item is Map<String, dynamic>)
            DiaryConflict.fromJson(day, item),
      ];
    }

    return DiarySyncResponse(
      version: version,
      entries: entries,
      conflicts: conflicts,
    );
  }
}

class DiarySyncResult {
  const DiarySyncResult({
    required this.version,
    required this.conflicts,
  });

  final int version;
  final List<DiaryConflict> conflicts;
}
