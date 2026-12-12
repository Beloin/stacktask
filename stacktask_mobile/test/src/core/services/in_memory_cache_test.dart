import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/file_service.dart';
import 'package:stacktask_mobile/src/core/services/in_memory_cache.dart';

class _FakeFileService extends FileService {
  final Map<String, Uint8List> files;
  int readCount = 0;

  _FakeFileService(this.files);

  @override
  AsyncResult<Uint8List, ErrorCode> read(String uri) async {
    readCount++;
    final bytes = files[uri];
    if (bytes == null) {
      return Failure(ErrorCode.fromString(message: 'File not found: $uri'));
    }
    return Success(bytes);
  }
}

void main() {
  final bytesA = Uint8List.fromList([1, 2, 3]);
  final bytesB = Uint8List.fromList([9, 8]);

  group('InMemoryCache', () {
    test('fetches from file service on miss', () async {
      final fileService = _FakeFileService({'file:///a.png': bytesA});
      final cache = InMemoryCache(fileService: fileService);

      final result = await cache.fetch('file:///a.png');
      expect(result, isA<Success<Uint8List, ErrorCode>>());
      expect((result as Success<Uint8List, ErrorCode>).value, bytesA);
      expect(fileService.readCount, 1);
    });

    test('serves hits from memory without touching file service', () async {
      final fileService = _FakeFileService({'file:///a.png': bytesA});
      final cache = InMemoryCache(fileService: fileService);

      await cache.fetch('file:///a.png');
      await cache.fetch('file:///a.png');
      final result = await cache.fetch('file:///a.png');
      expect((result as Success<Uint8List, ErrorCode>).value, bytesA);
      expect(fileService.readCount, 1);
    });

    test('invalidate forces a refetch', () async {
      final fileService = _FakeFileService({'file:///a.png': bytesA});
      final cache = InMemoryCache(fileService: fileService);

      await cache.fetch('file:///a.png');
      cache.invalidate('file:///a.png');
      await cache.fetch('file:///a.png');
      expect(fileService.readCount, 2);
    });

    test('entry expires after 30 days', () async {
      var now = DateTime(2025, 1, 1);
      final fileService = _FakeFileService({'file:///a.png': bytesA});
      final cache = InMemoryCache(fileService: fileService, clock: () => now);

      await cache.fetch('file:///a.png');
      now = now.add(const Duration(days: 30, hours: 1));
      final result = await cache.fetch('file:///a.png');
      expect((result as Success<Uint8List, ErrorCode>).value, bytesA);
      expect(fileService.readCount, 2);
    });

    test('entry within 30 days is served from memory', () async {
      var now = DateTime(2025, 1, 1);
      final fileService = _FakeFileService({'file:///a.png': bytesA});
      final cache = InMemoryCache(fileService: fileService, clock: () => now);

      await cache.fetch('file:///a.png');
      now = now.add(const Duration(days: 29));
      await cache.fetch('file:///a.png');
      expect(fileService.readCount, 1);
    });

    test('failures are not cached', () async {
      final fileService = _FakeFileService({});
      final cache = InMemoryCache(fileService: fileService);

      final failed = await cache.fetch('file:///missing.png');
      expect(failed, isA<Failure<Uint8List, ErrorCode>>());

      fileService.files['file:///missing.png'] = bytesB;
      final result = await cache.fetch('file:///missing.png');
      expect((result as Success<Uint8List, ErrorCode>).value, bytesB);
      expect(fileService.readCount, 2);
    });

    test('clear removes all entries', () async {
      final fileService = _FakeFileService({
        'file:///a.png': bytesA,
        'file:///b.png': bytesB,
      });
      final cache = InMemoryCache(fileService: fileService);

      await cache.fetch('file:///a.png');
      await cache.fetch('file:///b.png');
      cache.clear();
      await cache.fetch('file:///a.png');
      expect(fileService.readCount, 3);
    });
  });
}
