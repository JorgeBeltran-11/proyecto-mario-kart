import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../domain/models.dart';

class ApiException implements Exception {
  final String message;
  ApiException(this.message);
  @override
  String toString() => message;
}

class SyncItemResult {
  final String id;
  final String status; // accepted | duplicate | rejected
  final String? reason;
  SyncItemResult(this.id, this.status, this.reason);
}

class LeaderboardDelta {
  final bool changed;
  final String? cursor;
  final List<LeaderboardEntry> entries;
  LeaderboardDelta(this.changed, this.cursor, this.entries);
}

/// Cliente HTTP del backend. Solo traduce JSON ⇄ modelos; no decide nada.
class ApiClient {
  /// Se puede cambiar desde la app (en un teléfono físico es la IP del PC).
  String baseUrl;
  final http.Client _http;
  static const _timeout = Duration(seconds: 10);

  ApiClient(this.baseUrl, {http.Client? client}) : _http = client ?? http.Client();

  /// POST /sync/batch
  Future<List<SyncItemResult>> syncBatch(List<Lap> laps) async {
    final res = await _http
        .post(
          Uri.parse('$baseUrl/sync/batch'),
          headers: {'content-type': 'application/json'},
          body: jsonEncode({'laps': laps.map((l) => l.toJson()).toList()}),
        )
        .timeout(_timeout);

    if (res.statusCode != 200) {
      throw ApiException('El servidor respondió ${res.statusCode}: ${res.body}');
    }
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    return (body['results'] as List)
        .cast<Map<String, dynamic>>()
        .map((r) => SyncItemResult(
              r['id'] as String,
              r['status'] as String,
              r['reason'] as String?,
            ))
        .toList();
  }

  /// GET /leaderboard?track_id=...&updated_after=...
  Future<LeaderboardDelta> leaderboard(String trackId, {String? updatedAfter}) async {
    // `Uri` codifica los parámetros (el "+" de una zona horaria pasa a %2B).
    final uri = Uri.parse('$baseUrl/leaderboard').replace(queryParameters: {
      'track_id': trackId,
      'updated_after': ?updatedAfter,
    });
    final res = await _http.get(uri).timeout(_timeout);

    if (res.statusCode != 200) {
      throw ApiException('El servidor respondió ${res.statusCode}: ${res.body}');
    }
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    return LeaderboardDelta(
      body['changed'] as bool,
      body['cursor'] as String?,
      (body['entries'] as List)
          .cast<Map<String, dynamic>>()
          .map((e) => LeaderboardEntry.fromJson(trackId, e))
          .toList(),
    );
  }
}
