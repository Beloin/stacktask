import 'dart:convert';

import 'package:http/http.dart' as http;

import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';

class SyncClient {
  static const _defaultBaseUrl = String.fromEnvironment(
    'STACKTASK_API_URL',
    defaultValue: 'http://localhost:8080',
  );

  final String baseUrl;
  final http.Client _httpClient;

  SyncClient({String? baseUrl, http.Client? httpClient})
      : baseUrl = (baseUrl ?? _defaultBaseUrl).replaceAll(RegExp(r'/+$'), ''),
        _httpClient = httpClient ?? http.Client();

  Future<Result<DiarySyncResponse, ErrorCode>> diarySync({
    required String day,
    required DiarySyncRequest request,
    String? accessToken,
    bool retryOn401 = false,
    Future<String?> Function()? onUnauthorized,
  }) async {
    http.Response response;
    try {
      response = await _send(day, request, accessToken);
    } catch (e) {
      return Failure(ErrorCode.fromString(
        code: ErrorCode.networkError,
        message: 'Network error: $e',
      ));
    }

    if (response.statusCode == 401 && retryOn401 && onUnauthorized != null) {
      final nextToken = await onUnauthorized();
      if (nextToken != null && nextToken.isNotEmpty) {
        try {
          response = await _send(day, request, nextToken);
        } catch (e) {
          return Failure(ErrorCode.fromString(
            code: ErrorCode.networkError,
            message: 'Network error: $e',
          ));
        }
      }
    }

    return _decode(day, response);
  }

  Future<http.Response> _send(
    String day,
    DiarySyncRequest request,
    String? accessToken,
  ) {
    return _httpClient.post(
      Uri.parse('$baseUrl/diary/$day/sync'),
      headers: {
        'Content-Type': 'application/json',
        if (accessToken != null && accessToken.isNotEmpty)
          'Authorization': 'Bearer $accessToken',
      },
      body: jsonEncode(request.toJson()),
    );
  }

  Result<DiarySyncResponse, ErrorCode> _decode(String day, http.Response response) {
    final status = response.statusCode;
    dynamic payload;
    final body = response.body;
    if (body.isNotEmpty) {
      try {
        payload = jsonDecode(body);
      } catch (_) {
        payload = body;
      }
    }

    if (payload is Map<String, dynamic> && payload['error'] is String) {
      final message = payload['error'] as String;
      return Failure(_errorForStatus(status, message));
    }
    if (payload is String) {
      return Failure(_errorForStatus(status, payload));
    }

    if (status != 200 || payload is! Map<String, dynamic>) {
      return Failure(_errorForStatus(status, 'HTTP $status'));
    }

    try {
      return Success(DiarySyncResponse.fromJson(day, payload));
    } catch (e) {
      return Failure(ErrorCode.fromString(
        code: ErrorCode.networkError,
        message: 'Invalid sync response: $e',
      ));
    }
  }

  ErrorCode _errorForStatus(int status, String message) {
    if (status == 401) {
      return ErrorCode.fromString(
        code: ErrorCode.authError,
        message: message,
      );
    }
    if (status == 404) {
      return ErrorCode.fromString(
        code: ErrorCode.notFound,
        message: message,
      );
    }
    if (status == 409) {
      return ErrorCode.fromString(code: ErrorCode.conflict, message: message);
    }
    return ErrorCode.fromString(
      code: ErrorCode.networkError,
      message: message,
      extraData: {'status': status},
    );
  }
}
