import 'package:uuid/uuid.dart';

import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_sync_repository.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/diary_service.dart';
import 'package:stacktask_mobile/src/core/services/sync_client.dart';

class DiarySyncService {
  // Sign-in and manual sync cover today plus the 7 most recent days with
  // pending diary changes, so the sign-in sync cost stays flat as history
  // grows. Older days are covered when the user opens them or syncs the
  // days explicitly via syncDiaryDays.
  static const int maxRecentPendingDays = 7;

  final SyncClient _client;
  final DiarySyncRepository _repository;
  final Uuid _uuid;
  final Future<String?> Function()? _accessToken;
  final Future<String?> Function()? _onUnauthorized;
  final DateTime Function()? _now;

  final List<DiaryConflict> _conflicts = [];

  DiarySyncService({
    required SyncClient client,
    required DiarySyncRepository repository,
    Uuid? uuid,
    Future<String?> Function()? accessToken,
    Future<String?> Function()? onUnauthorized,
    DateTime Function()? now,
  })  : _client = client,
        _repository = repository,
        _uuid = uuid ?? const Uuid(),
        _accessToken = accessToken,
        _onUnauthorized = onUnauthorized,
        _now = now;

  List<DiaryConflict> get conflicts => List.unmodifiable(_conflicts);

  static DiaryEntryDelta foldPendingChanges(List<DiaryChange> changes) {
    final byEntity = <String, DiaryChange>{};
    for (final change in changes) {
      final prev = byEntity[change.entityId];
      if (prev == null) {
        byEntity[change.entityId] = change;
      } else if (change.changeType == DiaryChangeType.delete) {
        byEntity[change.entityId] = change;
      } else if (prev.changeType == DiaryChangeType.insert) {
        byEntity[change.entityId] = DiaryChange(
          id: change.id,
          day: change.day,
          entityId: change.entityId,
          changeType: DiaryChangeType.insert,
          payload: change.payload,
          createdAt: change.createdAt,
        );
      } else if (prev.changeType != DiaryChangeType.delete) {
        byEntity[change.entityId] = change;
      }
    }

    final added = <DiaryEntry>[];
    final updated = <DiaryEntry>[];
    final deleted = <String>[];
    for (final change in byEntity.values) {
      if (change.changeType == DiaryChangeType.delete) {
        deleted.add(change.entityId);
        continue;
      }
      final payload = change.entryPayload;
      if (payload == null) continue;
      if (change.changeType == DiaryChangeType.insert) {
        added.add(payload);
      } else {
        updated.add(payload);
      }
    }
    return DiaryEntryDelta(added: added, updated: updated, deleted: deleted);
  }

  Future<Result<DiarySyncResult, ErrorCode>> syncDiaryDay(String day) async {
    final validated = DiaryService.validateDay(day);
    return switch (validated) {
      Success(value: final validDay) => _syncValidDay(validDay),
      Failure(error: final error) => Failure(error),
    };
  }

  Future<Result<DiarySyncResult, ErrorCode>> _syncValidDay(String day) async {
    final token = await _accessToken?.call();
    if (token == null || token.isEmpty) {
      return Failure(ErrorCode.fromString(
        code: ErrorCode.authError,
        message: 'Not signed in',
      ));
    }

    final pending = await _repository.pendingChangesForDay(day);
    final List<DiaryChange> changes;
    switch (pending) {
      case Success(value: final value):
        changes = value;
      case Failure(error: final error):
        return Failure(error);
    }

    final delta = foldPendingChanges(changes);
    final version = await _repository.cursorForDay(day);
    final request = DiarySyncRequest(
      requestId: _uuid.v4(),
      version: version,
      entries: delta.isEmpty ? null : delta,
    );

    // Always call the endpoint so server deltas are pulled even when the
    // local day has no pending changes.
    final response = await _client.diarySync(
      day: day,
      request: request,
      accessToken: token,
      retryOn401: _onUnauthorized != null,
      onUnauthorized: _onUnauthorized,
    );

    switch (response) {
      case Failure(error: final error):
        return Failure(error);
      case Success(value: final res):
        final conflictedIds = res.conflicts
                ?.map((c) => c.id)
                .toSet() ??
            const <String>{};
        final applied = await _repository.applyDiaryResponse(
          day: day,
          response: res,
          skipEntityIds: conflictedIds,
          fallbackVersion: version,
        );
        switch (applied) {
          case Failure(error: final error):
            return Failure(error);
          case Success():
            _recordConflicts(res.conflicts);
            return Success(DiarySyncResult(
              version: res.version ?? version,
              conflicts: res.conflicts ?? const [],
            ));
        }
    }
  }

  Future<Result<void, ErrorCode>> syncDiaryDays(Iterable<String> days) async {
    final seen = <String>{};
    for (final day in days) {
      if (!seen.add(day)) continue;
      final result = await syncDiaryDay(day);
      switch (result) {
        case Success():
          continue;
        case Failure(error: final error):
          return Failure(error);
      }
    }
    return const Success(null);
  }

  Future<Result<void, ErrorCode>> syncRecentDiaryDays() async {
    final pending = await _repository.pendingDays(
      limit: maxRecentPendingDays,
    );
    switch (pending) {
      case Success(value: final days):
        final now = _now?.call() ?? DateTime.now();
        final today = DiaryService.formatDayKey(now);
        return syncDiaryDays([today, ...days]);
      case Failure(error: final error):
        return Failure(error);
    }
  }

  Future<Result<void, ErrorCode>> resolveConflict(
    DiaryConflict conflict, {
    required bool keepLocal,
  }) async {
    if (keepLocal) {
      // The pending change stays recorded so the next sync resends it with
      // a fresh request_id.
      _removeConflict(conflict);
      return const Success(null);
    }
    final applied = await _repository.applyConflictResolution(conflict);
    switch (applied) {
      case Success():
        _removeConflict(conflict);
        return const Success(null);
      case Failure(error: final error):
        return Failure(error);
    }
  }

  void _recordConflicts(List<DiaryConflict>? newConflicts) {
    if (newConflicts == null || newConflicts.isEmpty) return;
    _conflicts.removeWhere(
      (existing) => newConflicts.any(
        (fresh) => fresh.id == existing.id && fresh.day == existing.day,
      ),
    );
    _conflicts.insertAll(0, newConflicts);
  }

  void _removeConflict(DiaryConflict conflict) {
    _conflicts.removeWhere(
      (existing) => existing.id == conflict.id && existing.day == conflict.day,
    );
  }
}
