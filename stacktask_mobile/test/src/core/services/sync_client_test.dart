import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:stacktask_mobile/src/core/models/diary_sync_models.dart';
import 'package:stacktask_mobile/src/core/result/result_barrel.dart';
import 'package:stacktask_mobile/src/core/services/sync_client.dart';

void main() {
  final request = DiarySyncRequest(requestId: 'req-1', version: 4);

  Map<String, dynamic> okBody({int version = 5}) =>
      {'version': version, 'entries': {'added': []}};

  SyncClient client(http.Client httpClient) =>
      SyncClient(baseUrl: 'http://api.test', httpClient: httpClient);

  group('SyncClient.diarySync', () {
    test('posts to /diary/{day}/sync with bearer token and JSON body',
        () async {
      http.BaseRequest? captured;
      final syncClient = client(MockClient((request) async {
        captured = request;
        return http.Response(jsonEncode(okBody()), 200);
      }));

      final result = await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 'token-1',
      );

      expect(result, isA<Success>());
      expect(captured!.url.toString(), 'http://api.test/diary/2026-12-30/sync');
      expect(captured!.method, 'POST');
      final capturedRequest = captured as http.Request;
      expect(capturedRequest.headers['Authorization'], 'Bearer token-1');
      expect(capturedRequest.headers['Content-Type'], 'application/json');
      final body = jsonDecode(capturedRequest.body) as Map<String, dynamic>;
      expect(body['request_id'], 'req-1');
      expect(body['version'], 4);
    });

    test('parses a successful response', () async {
      final syncClient = client(MockClient((request) async {
        return http.Response(jsonEncode({
          'version': 9,
          'entries': {'deleted': ['e-1']},
        }), 200);
      }));

      final result = await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 'token-1',
      );

      switch (result) {
        case Success(value: final response):
          expect(response.version, 9);
          expect(response.entries!.deleted, ['e-1']);
        case Failure(error: final error):
          fail('Should not fail: $error');
      }
    });

    test('maps 401 to auth error without retry', () async {
      var calls = 0;
      final syncClient = client(MockClient((request) async {
        calls++;
        return http.Response(jsonEncode({'error': 'invalid token'}), 401);
      }));

      final result = await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 'token-1',
      );

      expect(calls, 1);
      switch (result) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.authError);
          expect(error.message, 'invalid token');
        case Success():
          fail('Should not succeed');
      }
    });

    test('retries once with a refreshed token on 401', () async {
      final tokens = <String?>[];
      final syncClient = client(MockClient((req) async {
        tokens.add(req.headers['Authorization']);
        if (tokens.length == 1) {
          return http.Response(jsonEncode({'error': 'invalid token'}), 401);
        }
        return http.Response(jsonEncode(okBody(version: 6)), 200);
      }));

      final result = await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 'stale-token',
        retryOn401: true,
        onUnauthorized: () async => 'fresh-token',
      );

      expect(tokens, [
        'Bearer stale-token',
        'Bearer fresh-token',
      ]);
      switch (result) {
        case Success(value: final response):
          expect(response.version, 6);
        case Failure(error: final error):
          fail('Should not fail: $error');
      }
    });

    test('does not retry when the refresh yields no token', () async {
      var calls = 0;
      final syncClient = client(MockClient((request) async {
        calls++;
        return http.Response(jsonEncode({'error': 'invalid token'}), 401);
      }));

      final result = await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 'stale-token',
        retryOn401: true,
        onUnauthorized: () async => null,
      );

      expect(calls, 1);
      expect(result, isA<Failure>());
    });

    test('maps 404 to not_found and 409 to conflict', () async {
      final notFound = client(MockClient((request) async {
        return http.Response(jsonEncode({'error': 'day not found'}), 404);
      }));
      final conflict = client(MockClient((request) async {
        return http.Response(jsonEncode({'error': 'conflict'}), 409);
      }));

      switch (await notFound.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 't',
      )) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.notFound);
        case Success():
          fail('Should not succeed');
      }

      switch (await conflict.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 't',
      )) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.conflict);
        case Success():
          fail('Should not succeed');
      }
    });

    test('maps server errors to network error with status', () async {
      final syncClient = client(MockClient((request) async {
        return http.Response(jsonEncode({'error': 'sync failed'}), 500);
      }));

      switch (await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 't',
      )) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.networkError);
          expect(error.extraData!['status'], 500);
        case Success():
          fail('Should not succeed');
      }
    });

    test('maps transport errors to network error', () async {
      final syncClient = client(MockClient((request) async {
        throw Exception('connection refused');
      }));

      switch (await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 't',
      )) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.networkError);
        case Success():
          fail('Should not succeed');
      }
    });

    test('fails on a 200 with an invalid body', () async {
      final syncClient = client(MockClient((request) async {
        return http.Response('not json', 200);
      }));

      switch (await syncClient.diarySync(
        day: '2026-12-30',
        request: request,
        accessToken: 't',
      )) {
        case Failure(error: final error):
          expect(error.code, ErrorCode.networkError);
        case Success():
          fail('Should not succeed');
      }
    });
  });
}
