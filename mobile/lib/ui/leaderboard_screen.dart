import 'package:flutter/material.dart';

import '../data/lap_repository.dart';
import '../data/sync_service.dart';
import '../domain/catalog.dart';
import '../domain/models.dart';

/// Clasificación por circuito. Lee SIEMPRE primero de SQLite (se ve al instante,
/// aun sin red). El botón "Sincronizar" sube pendientes y descarga cambios.
class LeaderboardScreen extends StatefulWidget {
  final LapRepository repository;
  final SyncService syncService;
  final ValueNotifier<int> dataRevision;

  const LeaderboardScreen({
    super.key,
    required this.repository,
    required this.syncService,
    required this.dataRevision,
  });

  @override
  State<LeaderboardScreen> createState() => _LeaderboardScreenState();
}

class _LeaderboardScreenState extends State<LeaderboardScreen> {
  Track _track = tracks.first;
  List<LeaderboardEntry> _entries = [];
  List<Lap> _localPending = [];
  DateTime? _lastSync;
  bool _syncing = false;

  @override
  void initState() {
    super.initState();
    widget.dataRevision.addListener(_loadLocal);
    _loadLocal();
  }

  @override
  void dispose() {
    widget.dataRevision.removeListener(_loadLocal);
    super.dispose();
  }

  Future<void> _loadLocal() async {
    final entries = await widget.repository.leaderboard(_track.id);
    final laps = await widget.repository.recentLaps(trackId: _track.id);
    final lastSync = await widget.repository.lastSyncedAt(_track.id);
    if (!mounted) return;
    setState(() {
      _entries = entries;
      _localPending = laps.where((l) => l.syncStatus == SyncStatus.pending).toList();
      _lastSync = lastSync;
    });
  }

  Future<void> _sync() async {
    setState(() => _syncing = true);
    String message;
    try {
      final report = await widget.syncService.synchronize();
      message = report.toString();
    } catch (e) {
      message = e.toString();
    }
    widget.dataRevision.value++; // todas las pantallas releen SQLite
    if (!mounted) return;
    setState(() => _syncing = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: RefreshIndicator(
        onRefresh: _loadLocal,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            DropdownButtonFormField<Track>(
              initialValue: _track,
              decoration:
                  const InputDecoration(labelText: 'Circuito', border: OutlineInputBorder()),
              items: [for (final t in tracks) DropdownMenuItem(value: t, child: Text(t.name))],
              onChanged: (t) {
                setState(() => _track = t!);
                _loadLocal();
              },
            ),
            const SizedBox(height: 8),
            Text(
              _lastSync == null
                  ? 'Nunca sincronizado: mostrando solo datos locales'
                  : 'Datos locales · última sincronización ${_fmtDate(_lastSync!)}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 12),
            if (_entries.isEmpty)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Text('Sin clasificación en caché. Pulsa "Sincronizar" cuando tengas red.'),
                ),
              )
            else
              Card(
                child: Column(children: [
                  const ListTile(
                    dense: true,
                    title: Text('Piloto'),
                    trailing: Text('Mejor vuelta · Pts'),
                  ),
                  for (final e in _entries)
                    ListTile(
                      leading: CircleAvatar(
                        backgroundColor: driverById(e.driverId).color,
                        child: Text('${e.position}',
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                      ),
                      title: Text(e.driverName),
                      subtitle: Text('${e.lapsCount} vueltas'),
                      trailing: Text('${formatLapMs(e.bestLapMs)} · ${e.points}',
                          style: const TextStyle(fontWeight: FontWeight.bold)),
                    ),
                ]),
              ),
            if (_localPending.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('Pendientes de enviar (${_localPending.length})',
                  style: Theme.of(context).textTheme.titleMedium),
              const Text('Aún no cuentan en la clasificación oficial.',
                  style: TextStyle(fontSize: 12)),
              for (final l in _localPending)
                ListTile(
                  dense: true,
                  leading: const Icon(Icons.cloud_upload_outlined, color: Colors.orange),
                  title: Text('${formatLapMs(l.lapMs)} · ${l.driverName}'),
                ),
            ],
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _syncing ? null : _sync,
        icon: _syncing
            ? const SizedBox(
                width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.sync),
        label: Text(_syncing ? 'Sincronizando…' : 'Sincronizar'),
      ),
    );
  }

  String _fmtDate(DateTime d) =>
      '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')} '
      '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
}
