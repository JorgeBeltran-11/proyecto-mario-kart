import 'package:uuid/uuid.dart';

import '../domain/catalog.dart';
import '../domain/models.dart';
import 'local/app_database.dart';

/// Repositorio offline-first de la app.
///
/// Registrar una vuelta NUNCA toca la red: se guarda al instante en SQLite con un
/// UUID nuevo y `sync_status = 'pending'`. Así funciona igual en modo avión,
/// en un túnel o con el servidor caído. El envío lo hace `SyncService` después.
class LapRepository {
  final AppDatabase _db;
  final Uuid _uuid;

  LapRepository(this._db, {Uuid? uuid}) : _uuid = uuid ?? const Uuid();

  Future<Lap> recordLap({
    required Driver driver,
    required Track track,
    required int lapMs,
  }) async {
    final lap = Lap(
      // El UUID se genera AQUÍ: es la clave de idempotencia de POST /laps y
      // /sync/batch. Si el envío se repite, el servidor reconoce la misma vuelta.
      id: _uuid.v4(),
      driverId: driver.id,
      driverName: driver.name,
      trackId: track.id,
      lapMs: lapMs,
      recordedAt: DateTime.now().toUtc(),
      syncStatus: SyncStatus.pending,
    );
    await _db.insertLap(lap);
    return lap;
  }

  Future<List<Lap>> recentLaps({String? trackId}) => _db.recentLaps(trackId: trackId);

  Future<int> pendingCount() => _db.pendingCount();

  /// La clasificación se lee SIEMPRE de SQLite primero: se muestra al instante,
  /// con o sin conexión.
  Future<List<LeaderboardEntry>> leaderboard(String trackId) => _db.leaderboard(trackId);

  Future<DateTime?> lastSyncedAt(String trackId) => _db.lastSyncedAt(trackId);
}
