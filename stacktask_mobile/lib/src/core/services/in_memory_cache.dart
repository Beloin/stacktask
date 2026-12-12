import 'dart:typed_data';

import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/file_service.dart';

class InMemoryCache {
  static const Duration expiry = Duration(days: 30);

  final FileService _fileService;
  final DateTime Function() _clock;
  final Map<String, _CacheEntry> _entries = {};

  InMemoryCache({
    required FileService fileService,
    DateTime Function()? clock,
  })  : _fileService = fileService,
        _clock = clock ?? DateTime.now;

  AsyncResult<Uint8List, ErrorCode> fetch(String uri) async {
    final entry = _entries[uri];
    if (entry != null && !entry.isExpired(_clock())) {
      return Success(entry.bytes);
    }
    return _fetchAndStore(uri);
  }

  AsyncResult<Uint8List, ErrorCode> _fetchAndStore(String uri) async {
    final result = await _fileService.read(uri);
    switch (result) {
      case Success(:final value):
        _entries[uri] = _CacheEntry(bytes: value, cachedAt: _clock());
        return Success(value);
      case Failure():
        _entries.remove(uri);
        return result;
    }
  }

  void invalidate(String uri) {
    _entries.remove(uri);
  }

  void clear() {
    _entries.clear();
  }
}

class _CacheEntry {
  final Uint8List bytes;
  final DateTime cachedAt;

  const _CacheEntry({required this.bytes, required this.cachedAt});

  bool isExpired(DateTime now) => now.difference(cachedAt) > InMemoryCache.expiry;
}
