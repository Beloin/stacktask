import 'dart:io';
import 'dart:typed_data';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import 'package:stacktask_mobile/src/core/result/result_barrel.dart';

class FileService {
  static const String fileScheme = 'file';

  const FileService();

  AsyncResult<Uint8List, ErrorCode> read(String uri) async {
    final parsed = Uri.tryParse(uri);
    if (parsed == null || !parsed.hasScheme || parsed.scheme != fileScheme) {
      return Failure(
        ErrorCode.fromString(message: 'Unsupported wallpaper scheme: $uri'),
      );
    }
    try {
      final bytes = await File.fromUri(parsed).readAsBytes();
      if (bytes.isEmpty) {
        return Failure(
          ErrorCode.fromString(message: 'Wallpaper file is empty: $uri'),
        );
      }
      return Success(bytes);
    } catch (e) {
      return Failure(ErrorCode.fromString(message: 'Failed to read file: $e'));
    }
  }

  AsyncResult<String, ErrorCode> saveWallpaper({
    required String groupId,
    required String sourcePath,
  }) async {
    final source = File(sourcePath);
    if (!await source.exists()) {
      return Failure(
        ErrorCode.fromString(message: 'Picked image not found: $sourcePath'),
      );
    }
    try {
      final dir = await getApplicationDocumentsDirectory();
      var extension = p.extension(sourcePath).toLowerCase();
      if (extension.isEmpty) extension = '.png';
      final target = p.join(dir.path, 'wallpaper-$groupId$extension');
      await source.copy(target);
      return Success(File(target).uri.toString());
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to save wallpaper: $e'),
      );
    }
  }

  AsyncResult<void, ErrorCode> delete(String uri) async {
    final parsed = Uri.tryParse(uri);
    if (parsed == null || !parsed.hasScheme || parsed.scheme != fileScheme) {
      return Failure(
        ErrorCode.fromString(message: 'Unsupported wallpaper scheme: $uri'),
      );
    }
    try {
      final file = File.fromUri(parsed);
      if (await file.exists()) {
        await file.delete();
      }
      return const Success(null);
    } catch (e) {
      return Failure(
        ErrorCode.fromString(message: 'Failed to delete file: $e'),
      );
    }
  }
}
