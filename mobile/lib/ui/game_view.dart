import 'dart:convert';

import 'package:flutter/material.dart';

import '../platform/game_surface.dart';
import '../platform/platform.dart';

/// Vuelta medida por el motor 3D.
class GameLap {
  final int lapMs;

  /// `true` si cruzó la meta; `false` si se pulsó "Registrar vuelta".
  final bool crossedFinish;
  const GameLap(this.lapMs, {required this.crossedFinish});
}

/// Puente con el motor 3D (three.js, código en game3d/, compilado en assets/game/).
///
/// El motor solo mide tiempos y los comunica; NO sabe de SQLite ni de red. Así la
/// regla "toda vuelta se guarda primero en el teléfono" vive en un único sitio
/// (LapRepository) y el motor se puede cambiar sin tocar la capa de datos.
class GameController {
  late final GameSurface surface;
  final ValueNotifier<bool> ready = ValueNotifier(false);

  void Function(GameLap lap)? onLap;
  VoidCallback? onFinished;

  GameController() {
    surface = createGameSurface(handleMessage);
  }

  /// Sin WebView: para pruebas de widgets.
  @visibleForTesting
  GameController.fake();

  void handleMessage(String raw) {
    final msg = jsonDecode(raw) as Map<String, dynamic>;
    switch (msg['type']) {
      case 'ready':
        ready.value = true;
      case 'lap':
        onLap?.call(GameLap((msg['lapMs'] as num).round(), crossedFinish: msg['source'] == 'finish'));
      case 'finished':
        onFinished?.call();
    }
  }

  Future<void> _call(String method, [List<Object> args = const []]) async {
    if (ready.value) await surface.call(method, args);
  }

  Future<void> preview(String driverId, String trackId) => _call('preview', [driverId, trackId]);

  Future<void> start(String driverId, String trackId, {int timeScale = 1}) =>
      _call('start', [driverId, trackId, timeScale]);

  Future<void> registerLap() => _call('registerLap');
  Future<void> stop() => _call('stop');
  Future<void> setPaused(bool paused) => _call('setPaused', [paused]);
}

class GameView extends StatelessWidget {
  final GameController controller;
  const GameView({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: controller.ready,
      builder: (context, ready, _) => Stack(
        fit: StackFit.expand,
        children: [
          controller.surface.build(),
          if (!ready)
            const ColoredBox(
              color: Color(0xFF0A1428),
              child: Center(child: CircularProgressIndicator()),
            ),
        ],
      ),
    );
  }
}
