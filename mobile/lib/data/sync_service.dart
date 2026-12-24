import 'dart:async';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../config.dart';
import '../domain/catalog.dart';
import 'local/app_database.dart';
import 'remote/api_client.dart';

class SyncReport {
  int accepted = 0;
  int duplicates = 0;
  int rejected = 0;
  int tracksUpdated = 0;

  int get sent => accepted + duplicates + rejected;

  @override
  String toString() =>
      'Enviadas $sent (nuevas $accepted, ya existían $duplicates, rechazadas $rejected). '
      'Clasificaciones actualizadas: $tracksUpdated';
}

class OfflineException implements Exception {
  @override
  String toString() => 'Sin conexión con el servidor. Tus vueltas siguen guardadas como pendientes.';
}

/// Sincronización en dos fases, disparada por el botón "Sincronizar".
///
/// 1. SUBIDA: envía las vueltas `pending` en lotes a POST /sync/batch y marca cada
///    una según la respuesta del servidor:
///      accepted / duplicate → synced   (el servidor la tiene)
///      rejected             → rejected (rompe una regla de negocio; no reintentar)
///    Si la red falla a mitad, las no confirmadas siguen `pending` y se reenvían
///    la próxima vez sin riesgo de duplicar, porque el servidor es idempotente por UUID.
///
/// 2. BAJADA: por cada circuito pide GET /leaderboard?updated_after=cursor.
///    Si `changed` es false, no se toca la caché; si es true se reemplaza entera.
class SyncService {
  final AppDatabase _db;
  final ApiClient _api;
  bool _running = false;

  static const _urlKey = 'api_base_url';

  SyncService(this._db, this._api);

  String get serverUrl => _api.baseUrl;

  Future<void> loadServerUrl() async {
    _api.baseUrl = await _db.setting(_urlKey) ?? _api.baseUrl;
  }

  Future<void> setServerUrl(String url) async {
    final clean = url.trim().replaceAll(RegExp(r'/+$'), '');
    if (clean == _api.baseUrl) return;
    _api.baseUrl = clean;
    await _db.saveSetting(_urlKey, clean);
    await _db.clearServerCache();
  }

  Future<SyncReport> synchronize() async {
    if (_running) throw StateError('Ya hay una sincronización en curso');
    _running = true;
    try {
      final report = SyncReport();
      await _upload(report);
      await _download(report);
      return report;
    } on SocketException {
      throw OfflineException();
    } on TimeoutException {
      throw OfflineException();
    } on HttpException {
      throw OfflineException();
    } on http.ClientException {
      // package:http envuelve aquí los fallos de red.
      throw OfflineException();
    } finally {
      _running = false;
    }
  }

  Future<void> _upload(SyncReport report) async {
    while (true) {
      final pending = await _db.pendingLaps(limit: syncBatchSize);
      if (pending.isEmpty) return;

      final results = await _api.syncBatch(pending);

      final synced = <String>[];
      final rejected = <String, String>{};
      for (final r in results) {
        switch (r.status) {
          case 'accepted':
            report.accepted++;
            synced.add(r.id);
          case 'duplicate':
            report.duplicates++;
            synced.add(r.id);
          case 'rejected':
            report.rejected++;
            rejected[r.id] = r.reason ?? 'rechazada por el servidor';
        }
      }
      await _db.markSynced(synced);
      await _db.markRejected(rejected);

      // Protección contra un bucle infinito si el servidor no devolvió nada útil.
      if (synced.isEmpty && rejected.isEmpty) return;
    }
  }

  Future<void> _download(SyncReport report) async {
    for (final track in tracks) {
      final cursor = await _db.cursor(track.id);
      final delta = await _api.leaderboard(track.id, updatedAfter: cursor);
      if (delta.changed) {
        await _db.replaceLeaderboard(track.id, delta.entries, delta.cursor);
        report.tracksUpdated++;
      } else {
        await _db.touchCursor(track.id, delta.cursor ?? cursor);
      }
    }
  }
}
