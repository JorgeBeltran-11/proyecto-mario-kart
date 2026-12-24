import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:turbo_rally/data/lap_repository.dart';
import 'package:turbo_rally/data/local/app_database.dart';
import 'package:turbo_rally/data/remote/api_client.dart';
import 'package:turbo_rally/data/sync_service.dart';
import 'package:turbo_rally/domain/catalog.dart';
import 'package:turbo_rally/domain/models.dart';

/// Flujo offline-first con SQLite real y un servidor simulado.
/// Con --dart-define=LIVE_API=http://host:8080 se prueba también el backend real.
void main() {
  sqfliteFfiInit();
  databaseFactory = databaseFactoryFfiNoIsolate;

  late AppDatabase db;
  late LapRepository repo;
  setUp(() {
    db = AppDatabase(overridePath: inMemoryDatabasePath);
    repo = LapRepository(db);
  });
  tearDown(() async => (await db.database).close());

  test('catálogo: 6 pilotos y 5 circuitos', () {
    expect(drivers.map((d) => d.id).toSet().length, 6);
    expect(tracks.map((t) => t.id).toSet().length, 5);
  });

  test('sin red: la vuelta queda pending y no se pierde', () async {
    final sync = SyncService(
        db, ApiClient('http://x', client: MockClient((_) => throw const SocketException('avión'))));
    await repo.recordLap(driver: drivers[0], track: tracks[0], lapMs: 55000);
    await expectLater(sync.synchronize(), throwsA(isA<OfflineException>()));
    final laps = await repo.recentLaps();
    expect(laps.single.syncStatus, SyncStatus.pending);
    expect(laps.single.id, matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4')));
  });

  test('al reconectar: synced / rejected, y la clasificación queda en SQLite', () async {
    final server = _FakeServer();
    final sync = SyncService(db, ApiClient('http://x', client: MockClient(server.handle)));
    await repo.recordLap(driver: drivers[0], track: tracks[0], lapMs: 55000);
    await repo.recordLap(driver: drivers[1], track: tracks[0], lapMs: 9000);

    final report = await sync.synchronize();
    expect([report.accepted, report.rejected], [1, 1]);
    expect(await repo.pendingCount(), 0);
    expect((await repo.leaderboard(tracks[0].id)).single.points, 25);

    await sync.synchronize();
    expect(server.updatedAfter.last, server.cursor, reason: 'la 2ª descarga es incremental');
    expect((await repo.leaderboard(tracks[0].id)), isNotEmpty, reason: 'changed=false no borra');
  });

  test('respuesta perdida: se reenvía el mismo UUID y vuelve como duplicate', () async {
    final server = _FakeServer()..loseNextResponse = true;
    final sync = SyncService(db, ApiClient('http://x', client: MockClient(server.handle)));
    await repo.recordLap(driver: drivers[0], track: tracks[0], lapMs: 55000);
    await expectLater(sync.synchronize(), throwsA(isA<OfflineException>()));
    expect(await repo.pendingCount(), 1);
    final report = await sync.synchronize();
    expect(report.duplicates, 1);
    expect(server.stored.length, 1);
  });

  const live = String.fromEnvironment('LIVE_API');
  test('contra el backend real', () async {
    final sync = SyncService(db, ApiClient(live));
    final track = Track('test_${DateTime.now().millisecondsSinceEpoch}', 'Prueba', '');
    final lap = await repo.recordLap(driver: drivers[0], track: track, lapMs: 55000);
    await repo.recordLap(driver: drivers[1], track: track, lapMs: 9000);
    final first = await sync.synchronize();
    expect([first.accepted, first.rejected], [1, 1]);

    // Se fuerza un reenvío: el servidor debe reconocer el UUID.
    await (await db.database).update('laps', {'sync_status': 'pending'},
        where: 'id = ?', whereArgs: [lap.id]);
    expect((await sync.synchronize()).duplicates, 1);
    final board = await ApiClient(live).leaderboard(track.id);
    expect(board.entries.single.lapsCount, 1);
    expect(board.entries.single.points, 25);
    expect((await ApiClient(live).leaderboard(track.id, updatedAfter: board.cursor)).changed, false);
  }, skip: live.isEmpty ? 'define LIVE_API para ejecutarla' : false);
}

class _FakeServer {
  final stored = <String, Map<String, dynamic>>{};
  final updatedAfter = <String?>[];
  final cursor = '2026-12-23T12:00:00Z';
  bool loseNextResponse = false;

  Future<http.Response> handle(http.Request req) async {
    if (req.url.path == '/sync/batch') {
      final laps = (jsonDecode(req.body)['laps'] as List).cast<Map<String, dynamic>>();
      final results = [
        for (final l in laps)
          if ((l['lap_ms'] as int) < 40000)
            {'id': l['id'], 'status': 'rejected', 'reason': 'corta'}
          else
            {
              'id': l['id'],
              'status': stored.putIfAbsent(l['id'] as String, () => l) == l ? 'accepted' : 'duplicate',
            }
      ];
      if (loseNextResponse) {
        loseNextResponse = false;
        throw const SocketException('se cortó la red después de enviar');
      }
      return http.Response(jsonEncode({'results': results}), 200);
    }
    final track = req.url.queryParameters['track_id'];
    final after = req.url.queryParameters['updated_after'];
    final laps = stored.values.where((l) => l['track_id'] == track).toList();
    if (laps.isNotEmpty) updatedAfter.add(after);
    final changed = after == null || (laps.isNotEmpty && after != cursor);
    return http.Response(
        jsonEncode({
          'track_id': track,
          'changed': changed,
          'cursor': laps.isEmpty ? null : cursor,
          'entries': [
            if (changed)
              for (final l in laps)
                {
                  'position': 1, 'driver_id': l['driver_id'], 'driver_name': l['driver_name'],
                  'best_lap_ms': l['lap_ms'], 'laps_count': 1, 'points': 25,
                }
          ],
        }),
        200);
  }
}
