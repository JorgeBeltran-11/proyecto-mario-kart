import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:pointer_interceptor/pointer_interceptor.dart';

import '../config.dart';
import '../data/lap_repository.dart';
import '../domain/catalog.dart';
import '../domain/models.dart';
import 'game_view.dart';

/// Elegir piloto y circuito, correr con el joystick y registrar vueltas.
/// Cada vuelta que informa el motor 3D se guarda en SQLite al instante.
class RaceScreen extends StatefulWidget {
  final LapRepository repository;
  final GameController game;

  /// Construye la vista 3D. Se inyecta para poder probar la pantalla sin WebView.
  final Widget Function(GameController) gameViewBuilder;

  /// `false` cuando se está viendo la otra pestaña: el motor 3D se pausa.
  final bool active;

  /// Avisa a la pantalla principal de que hay datos nuevos en SQLite.
  final ValueNotifier<int> dataRevision;
  final ValueChanged<bool> onRacingChanged;

  const RaceScreen({
    super.key,
    required this.repository,
    required this.game,
    required this.active,
    required this.dataRevision,
    required this.onRacingChanged,
    this.gameViewBuilder = _defaultView,
  });

  static Widget _defaultView(GameController c) => GameView(controller: c);

  @override
  State<RaceScreen> createState() => _RaceScreenState();
}

class _RaceScreenState extends State<RaceScreen> {
  Driver _driver = drivers.first;
  Track _track = tracks.first;
  bool _racing = false;
  bool _finished = false;
  bool _demo = false;
  List<Lap> _recent = [];

  @override
  void initState() {
    super.initState();
    widget.game.onLap = _saveLap;
    widget.game.onFinished = () => setState(() => _finished = true);
    widget.game.ready.addListener(_preview);
    widget.dataRevision.addListener(_loadRecent);
    _loadRecent();
  }

  @override
  void didUpdateWidget(RaceScreen old) {
    super.didUpdateWidget(old);
    if (old.active != widget.active) widget.game.setPaused(!widget.active);
  }

  @override
  void dispose() {
    widget.game.ready.removeListener(_preview);
    widget.dataRevision.removeListener(_loadRecent);
    super.dispose();
  }

  void _preview() {
    if (!_racing) widget.game.preview(_driver.id, _track.id);
  }

  Future<void> _loadRecent() async {
    final laps = await widget.repository.recentLaps();
    if (mounted) setState(() => _recent = laps);
  }

  void _start() {
    setState(() {
      _racing = true;
      _finished = false;
    });
    widget.onRacingChanged(true);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    widget.game.start(_driver.id, _track.id, timeScale: _demo ? demoTimeScale : 1);
  }

  void _exit() {
    setState(() => _racing = false);
    widget.onRacingChanged(false);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    widget.game.stop();
  }

  Future<void> _saveLap(GameLap measured) async {
    // Guardado local inmediato: no se espera a la red, funciona en modo avión.
    // Las vueltas demasiado cortas TAMBIÉN se guardan: decidir si una vuelta es
    // válida es una regla de negocio del servidor, aquí solo se avisa.
    final lap =
        await widget.repository.recordLap(driver: _driver, track: _track, lapMs: measured.lapMs);
    widget.dataRevision.value++;
    if (!mounted || lap.lapMs >= serverMinLapMsHint) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      duration: const Duration(seconds: 2),
      content: Text('${formatLapMs(lap.lapMs)} guardada. Dura menos de '
          '${serverMinLapMsHint ~/ 1000} s: el servidor la rechazará.'),
    ));
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !_racing,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _exit();
      },
      child: SafeArea(child: LayoutBuilder(builder: (context, box) {
        final wide = box.maxWidth > box.maxHeight;
        // El orden de los hijos no cambia nunca: así el WebView se conserva al
        // empezar o terminar la carrera y no hay que volver a cargar el juego.
        return Flex(
          direction: wide ? Axis.horizontal : Axis.vertical,
          children: [
            Expanded(
              flex: 5,
              child: Stack(fit: StackFit.expand, children: [
                widget.gameViewBuilder(widget.game),
                if (_racing) _raceButtons(wide),
              ]),
            ),
            if (!_racing) Expanded(flex: 6, child: _setupPanel()),
          ],
        );
      })),
    );
  }

  /// Horizontal: arriba, entre el cronómetro y el puesto. Vertical: bajo el minimapa.
  Widget _raceButtons(bool wide) => Padding(
        padding: EdgeInsets.only(top: wide ? 8 : 188),
        child: Align(
          alignment: Alignment.topCenter,
          // En la web, sin esto el iframe del juego se quedaría con los clics.
          child: PointerInterceptor(
              child: Wrap(spacing: 8, children: [
            FilledButton.tonalIcon(
              onPressed: _exit,
              icon: const Icon(Icons.arrow_back),
              label: const Text('Salir'),
            ),
            if (!_finished)
              FilledButton.icon(
                onPressed: widget.game.registerLap,
                icon: const Icon(Icons.flag),
                label: const Text('Registrar vuelta'),
              )
            else
              FilledButton.icon(
                onPressed: _start,
                icon: const Icon(Icons.replay),
                label: const Text('Otra carrera'),
              ),
          ])),
        ),
      );

  Widget _setupPanel() {
    final text = Theme.of(context).textTheme;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Piloto: ${_driver.name}', style: text.titleMedium),
        const SizedBox(height: 8),
        Wrap(spacing: 10, children: [
          for (final d in drivers)
            Semantics(
              button: true,
              selected: d == _driver,
              label: d.name,
              child: InkWell(
                key: ValueKey('driver-${d.id}'),
                customBorder: const CircleBorder(),
                onTap: () {
                  setState(() => _driver = d);
                  _preview();
                },
                child: Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: d.color,
                    shape: BoxShape.circle,
                    border: Border.all(
                      width: 4,
                      color: d == _driver ? Colors.white : Colors.transparent,
                    ),
                  ),
                ),
              ),
            ),
        ]),
        const SizedBox(height: 16),
        DropdownButtonFormField<Track>(
          initialValue: _track,
          decoration: InputDecoration(
            labelText: 'Circuito',
            helperText: _track.description,
            border: const OutlineInputBorder(),
          ),
          items: [for (final t in tracks) DropdownMenuItem(value: t, child: Text(t.name))],
          onChanged: (t) {
            setState(() => _track = t!);
            _preview();
          },
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Modo demo'),
          subtitle: const Text('El cronómetro corre ×$demoTimeScale'),
          value: _demo,
          onChanged: (v) => setState(() => _demo = v),
        ),
        const SizedBox(height: 8),
        ValueListenableBuilder<bool>(
          valueListenable: widget.game.ready,
          builder: (_, ready, _) => FilledButton.icon(
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(56)),
            icon: const Icon(Icons.play_arrow),
            label: const Text('Iniciar carrera'),
            onPressed: ready ? _start : null,
          ),
        ),
        const SizedBox(height: 24),
        Text('Últimas vueltas en este teléfono', style: text.titleMedium),
        if (_recent.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 12),
            child: Text('Aún no hay vueltas. Inicia una carrera para registrar la primera.'),
          ),
        for (final lap in _recent) _LapTile(lap: lap),
      ],
    );
  }
}

class _LapTile extends StatelessWidget {
  final Lap lap;
  const _LapTile({required this.lap});

  @override
  Widget build(BuildContext context) {
    final (icon, color, label) = switch (lap.syncStatus) {
      SyncStatus.pending => (Icons.cloud_upload_outlined, Colors.orange, 'pendiente'),
      SyncStatus.synced => (Icons.cloud_done, Colors.green, 'sincronizada'),
      SyncStatus.rejected => (Icons.block, Colors.redAccent, 'rechazada'),
    };
    final track = trackById(lap.trackId).name;
    return ListTile(
      dense: true,
      contentPadding: EdgeInsets.zero,
      leading: CircleAvatar(radius: 10, backgroundColor: driverById(lap.driverId).color),
      title: Text('${formatLapMs(lap.lapMs)} · ${lap.driverName}'),
      subtitle: Text(lap.rejectReason == null ? track : '$track\n${lap.rejectReason}'),
      trailing: Chip(
        avatar: Icon(icon, size: 16, color: color),
        label: Text(label),
        visualDensity: VisualDensity.compact,
      ),
    );
  }
}
