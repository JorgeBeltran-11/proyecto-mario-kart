import 'package:path/path.dart';
import 'package:sqflite/sqflite.dart';

import '../../domain/models.dart';

/// Base de datos SQLite local: es la FUENTE DE VERDAD de la app.
/// Toda la UI lee de aquí; la red solo sirve para enviar y actualizar esta copia.
class AppDatabase {
  static const _fileName = 'turbo_rally.db';
  static const _version = 2;

  /// Ruta alternativa (las pruebas usan una base en memoria).
  final String? overridePath;

  AppDatabase({this.overridePath});

  Database? _db;

  Future<Database> get database async => _db ??= await _open();

  Future<Database> _open() async {
    final path = overridePath ?? join(await getDatabasesPath(), _fileName);
    return openDatabase(
      path,
      version: _version,
      onCreate: (db, version) async {
        // Vueltas corridas en este teléfono.
        await db.execute('''
          CREATE TABLE laps (
            id            TEXT PRIMARY KEY,
            driver_id     TEXT NOT NULL,
            driver_name   TEXT NOT NULL,
            track_id      TEXT NOT NULL,
            lap_ms        INTEGER NOT NULL,
            recorded_at   TEXT NOT NULL,
            sync_status   TEXT NOT NULL DEFAULT 'pending'
                          CHECK (sync_status IN ('pending', 'synced', 'rejected')),
            reject_reason TEXT
          )
        ''');
        await db.execute('CREATE INDEX idx_laps_sync ON laps (sync_status)');

        // Copia local de la clasificación oficial que calcula el servidor.
        await db.execute('''
          CREATE TABLE leaderboard_cache (
            track_id    TEXT NOT NULL,
            position    INTEGER NOT NULL,
            driver_id   TEXT NOT NULL,
            driver_name TEXT NOT NULL,
            best_lap_ms INTEGER NOT NULL,
            laps_count  INTEGER NOT NULL,
            points      INTEGER NOT NULL,
            PRIMARY KEY (track_id, driver_id)
          )
        ''');

        // Cursor `updated_after` por circuito para la descarga incremental.
        await db.execute('''
          CREATE TABLE sync_cursor (
            track_id  TEXT PRIMARY KEY,
            cursor    TEXT,
            synced_at TEXT NOT NULL
          )
        ''');
        await _createSettings(db);
      },
      // v1 → v2: se añaden los ajustes sin tocar las vueltas ya guardadas.
      onUpgrade: (db, from, to) async {
        if (from < 2) await _createSettings(db);
      },
    );
  }

  static Future<void> _createSettings(Database db) =>
      db.execute('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

  // ------------------------------------------------------------------ ajustes

  Future<String?> setting(String key) async {
    final db = await database;
    final rows = await db.query('settings', where: 'key = ?', whereArgs: [key]);
    return rows.isEmpty ? null : rows.first['value'] as String;
  }

  Future<void> saveSetting(String key, String value) async {
    final db = await database;
    await db.insert('settings', {'key': key, 'value': value},
        conflictAlgorithm: ConflictAlgorithm.replace);
  }

  /// Otro servidor = otra clasificación: se descartan la caché y los cursores.
  /// Las vueltas del teléfono no se tocan.
  Future<void> clearServerCache() async {
    final db = await database;
    await db.transaction((txn) async {
      await txn.delete('leaderboard_cache');
      await txn.delete('sync_cursor');
    });
  }

  // ------------------------------------------------------------------ vueltas

  Future<void> insertLap(Lap lap) async {
    final db = await database;
    // Si el usuario pulsa dos veces muy rápido no se crea un duplicado.
    await db.insert('laps', lap.toMap(), conflictAlgorithm: ConflictAlgorithm.ignore);
  }

  Future<List<Lap>> pendingLaps({int? limit}) async {
    final db = await database;
    final rows = await db.query(
      'laps',
      where: 'sync_status = ?',
      whereArgs: [SyncStatus.pending.name],
      orderBy: 'recorded_at ASC',
      limit: limit,
    );
    return rows.map(Lap.fromMap).toList();
  }

  Future<int> pendingCount() async {
    final db = await database;
    final result = await db.rawQuery(
      'SELECT COUNT(*) AS c FROM laps WHERE sync_status = ?',
      [SyncStatus.pending.name],
    );
    return Sqflite.firstIntValue(result) ?? 0;
  }

  Future<List<Lap>> recentLaps({String? trackId, int limit = 20}) async {
    final db = await database;
    final rows = await db.query(
      'laps',
      where: trackId == null ? null : 'track_id = ?',
      whereArgs: trackId == null ? null : [trackId],
      orderBy: 'recorded_at DESC',
      limit: limit,
    );
    return rows.map(Lap.fromMap).toList();
  }

  Future<void> markSynced(List<String> ids) async {
    if (ids.isEmpty) return;
    final db = await database;
    final batch = db.batch();
    for (final id in ids) {
      batch.update(
        'laps',
        {'sync_status': SyncStatus.synced.name, 'reject_reason': null},
        where: 'id = ?',
        whereArgs: [id],
      );
    }
    await batch.commit(noResult: true);
  }

  Future<void> markRejected(Map<String, String> reasonsById) async {
    if (reasonsById.isEmpty) return;
    final db = await database;
    final batch = db.batch();
    reasonsById.forEach((id, reason) {
      batch.update(
        'laps',
        {'sync_status': SyncStatus.rejected.name, 'reject_reason': reason},
        where: 'id = ?',
        whereArgs: [id],
      );
    });
    await batch.commit(noResult: true);
  }

  // ------------------------------------------------------------------ clasificación

  Future<List<LeaderboardEntry>> leaderboard(String trackId) async {
    final db = await database;
    final rows = await db.query(
      'leaderboard_cache',
      where: 'track_id = ?',
      whereArgs: [trackId],
      orderBy: 'position ASC',
    );
    return rows.map(LeaderboardEntry.fromMap).toList();
  }

  /// Reemplaza la clasificación de un circuito y guarda el nuevo cursor en UNA
  /// transacción: o se actualiza todo o nada (nunca una tabla a medias).
  Future<void> replaceLeaderboard(
    String trackId,
    List<LeaderboardEntry> entries,
    String? cursor,
  ) async {
    final db = await database;
    await db.transaction((txn) async {
      await txn.delete('leaderboard_cache', where: 'track_id = ?', whereArgs: [trackId]);
      for (final e in entries) {
        await txn.insert('leaderboard_cache', e.toMap());
      }
      await _saveCursor(txn, trackId, cursor);
    });
  }

  Future<void> touchCursor(String trackId, String? cursor) async {
    final db = await database;
    await _saveCursor(db, trackId, cursor);
  }

  Future<void> _saveCursor(DatabaseExecutor ex, String trackId, String? cursor) {
    return ex.insert(
      'sync_cursor',
      {
        'track_id': trackId,
        'cursor': cursor,
        'synced_at': DateTime.now().toUtc().toIso8601String(),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<String?> cursor(String trackId) async {
    final db = await database;
    final rows = await db.query('sync_cursor', where: 'track_id = ?', whereArgs: [trackId]);
    return rows.isEmpty ? null : rows.first['cursor'] as String?;
  }

  Future<DateTime?> lastSyncedAt(String trackId) async {
    final db = await database;
    final rows = await db.query('sync_cursor', where: 'track_id = ?', whereArgs: [trackId]);
    if (rows.isEmpty) return null;
    return DateTime.parse(rows.first['synced_at'] as String).toLocal();
  }
}
