// Modelos del lado móvil y su mapeo a SQLite (toMap) y a JSON (toJson).

enum SyncStatus {
  /// Guardada solo en el teléfono, falta enviarla.
  pending,

  /// El servidor la confirmó (accepted o duplicate).
  synced,

  /// El servidor la rechazó por una regla de negocio; no se reintenta.
  rejected;

  static SyncStatus parse(String value) =>
      SyncStatus.values.firstWhere((s) => s.name == value, orElse: () => pending);
}

class Lap {
  final String id; // UUID v4 generado en el móvil
  final String driverId;
  final String driverName;
  final String trackId;
  final int lapMs;
  final DateTime recordedAt; // UTC
  final SyncStatus syncStatus;
  final String? rejectReason;

  const Lap({
    required this.id,
    required this.driverId,
    required this.driverName,
    required this.trackId,
    required this.lapMs,
    required this.recordedAt,
    this.syncStatus = SyncStatus.pending,
    this.rejectReason,
  });

  Map<String, Object?> toMap() => {
        'id': id,
        'driver_id': driverId,
        'driver_name': driverName,
        'track_id': trackId,
        'lap_ms': lapMs,
        'recorded_at': recordedAt.toUtc().toIso8601String(),
        'sync_status': syncStatus.name,
        'reject_reason': rejectReason,
      };

  factory Lap.fromMap(Map<String, Object?> m) => Lap(
        id: m['id'] as String,
        driverId: m['driver_id'] as String,
        driverName: m['driver_name'] as String,
        trackId: m['track_id'] as String,
        lapMs: m['lap_ms'] as int,
        recordedAt: DateTime.parse(m['recorded_at'] as String).toUtc(),
        syncStatus: SyncStatus.parse(m['sync_status'] as String),
        rejectReason: m['reject_reason'] as String?,
      );

  /// Contrato de `LapRequest` del backend (presentation/dto.rs).
  Map<String, Object?> toJson() => {
        'id': id,
        'driver_id': driverId,
        'driver_name': driverName,
        'track_id': trackId,
        'lap_ms': lapMs,
        'recorded_at': recordedAt.toUtc().toIso8601String(),
      };
}

class LeaderboardEntry {
  final String trackId;
  final int position;
  final String driverId;
  final String driverName;
  final int bestLapMs;
  final int lapsCount;
  final int points;

  const LeaderboardEntry({
    required this.trackId,
    required this.position,
    required this.driverId,
    required this.driverName,
    required this.bestLapMs,
    required this.lapsCount,
    required this.points,
  });

  factory LeaderboardEntry.fromJson(String trackId, Map<String, dynamic> j) =>
      LeaderboardEntry(
        trackId: trackId,
        position: j['position'] as int,
        driverId: j['driver_id'] as String,
        driverName: j['driver_name'] as String,
        bestLapMs: j['best_lap_ms'] as int,
        lapsCount: j['laps_count'] as int,
        points: j['points'] as int,
      );

  Map<String, Object?> toMap() => {
        'track_id': trackId,
        'position': position,
        'driver_id': driverId,
        'driver_name': driverName,
        'best_lap_ms': bestLapMs,
        'laps_count': lapsCount,
        'points': points,
      };

  factory LeaderboardEntry.fromMap(Map<String, Object?> m) => LeaderboardEntry(
        trackId: m['track_id'] as String,
        position: m['position'] as int,
        driverId: m['driver_id'] as String,
        driverName: m['driver_name'] as String,
        bestLapMs: m['best_lap_ms'] as int,
        lapsCount: m['laps_count'] as int,
        points: m['points'] as int,
      );
}

/// 83456 ms → "1:23.456"
String formatLapMs(int ms) {
  final minutes = ms ~/ 60000;
  final seconds = (ms % 60000) ~/ 1000;
  final millis = ms % 1000;
  return '$minutes:${seconds.toString().padLeft(2, '0')}.${millis.toString().padLeft(3, '0')}';
}
