import 'package:flutter/foundation.dart';

import 'package:stacktask_mobile/src/core/models/diary_entry.dart';
import 'package:stacktask_mobile/src/core/repositories/diary_repository.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/diary_service.dart';

class DiaryViewModel extends ChangeNotifier {
  static const int anchorPage = 10000;

  final DiaryRepository _repository;
  final DiaryService _service;
  final DateTime _anchorDay;

  int _page;
  String? _loadedDayKey;
  bool _isLoading = false;
  ErrorCode? _lastError;
  int _loadToken = 0;

  DiaryViewModel({
    required DiaryRepository repository,
    DiaryService? service,
    DateTime? now,
    int? initialPage,
  })  : _repository = repository,
        _service = service ?? DiaryService(),
        _anchorDay = DiaryService.localDay(now ?? DateTime.now()),
        _page = initialPage ?? anchorPage;

  DateTime get today => _anchorDay;
  int get page => _page;
  DateTime get selectedDay => DiaryService.dayForOffset(_anchorDay, _page - anchorPage);
  String get selectedDayKey => DiaryService.formatDayKey(selectedDay);
  String? get loadedDayKey => _loadedDayKey;
  List<DiaryEntry> get entries => _service.entries;
  bool get isLoading => _isLoading;
  ErrorCode? get lastError => _lastError;
  bool get hasError => _lastError != null;

  DateTime dayForPage(int page) =>
      DiaryService.dayForOffset(_anchorDay, page - anchorPage);

  String labelForDay(DateTime day) =>
      DiaryService.formatDayLabel(day, _anchorDay);

  void clearError() {
    if (_lastError == null) return;
    _lastError = null;
    notifyListeners();
  }

  Future<void> loadVisibleDay() async {
    final dayKey = selectedDayKey;
    final token = ++_loadToken;
    _isLoading = true;
    notifyListeners();

    final result = await _repository.listByDay(dayKey);
    if (token != _loadToken) return;

    _isLoading = false;
    switch (result) {
      case Success(value: final entries):
        _service.replaceAll(entries);
        _loadedDayKey = dayKey;
        _lastError = null;
      case Failure(error: final error):
        _lastError = error;
    }
    notifyListeners();
  }

  Future<void> setPage(int page) async {
    if (page == _page) return;
    _page = page;
    notifyListeners();
    await loadVisibleDay();
  }

  Future<bool> send(String raw) async {
    final normalized = DiaryService.normalizeContent(raw);
    final String content;
    switch (normalized) {
      case Success(value: final value):
        content = value;
      case Failure(error: final error):
        _setError(error);
        return false;
    }

    final dayKey = selectedDayKey;
    final result = await _repository.create(
      day: dayKey,
      content: content,
      createdAt: DateTime.now().toUtc(),
    );
    switch (result) {
      case Success(value: final entry):
        if (dayKey == selectedDayKey) {
          _service.add(entry);
          _loadedDayKey = dayKey;
        }
        _lastError = null;
        notifyListeners();
        return true;
      case Failure(error: final error):
        _setError(error);
        return false;
    }
  }

  Future<bool> edit(String id, String raw) async {
    final normalized = DiaryService.normalizeContent(raw);
    final String content;
    switch (normalized) {
      case Success(value: final value):
        content = value;
      case Failure(error: final error):
        _setError(error);
        return false;
    }

    final result = await _repository.update(
      id: id,
      content: content,
      updatedAt: DateTime.now().toUtc(),
    );
    switch (result) {
      case Success(value: final entry):
        _service.update(entry);
        _lastError = null;
        notifyListeners();
        return true;
      case Failure(error: final error):
        _setError(error);
        return false;
    }
  }

  Future<bool> delete(String id) async {
    final result = await _repository.softDelete(
      id: id,
      deletedAt: DateTime.now().toUtc(),
    );
    switch (result) {
      case Success():
        _service.remove(id);
        _lastError = null;
        notifyListeners();
        return true;
      case Failure(error: final error):
        _setError(error);
        return false;
    }
  }

  void _setError(ErrorCode error) {
    _lastError = error;
    notifyListeners();
  }
}
