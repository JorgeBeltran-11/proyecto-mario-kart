import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/widgets.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'game_surface.dart';

/// En Android/iOS `sqflite` ya usa el SQLite del sistema.
void setUpDatabase() {}

GameSurface createGameSurface(void Function(String) onMessage) => _WebViewSurface(onMessage);

class _WebViewSurface implements GameSurface {
  final WebViewController _web;

  _WebViewSurface(void Function(String) onMessage) : _web = WebViewController() {
    _web
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0A1428))
      ..addJavaScriptChannel('GameBridge', onMessageReceived: (m) => onMessage(m.message))
      // Todo va embebido en la app: el juego arranca también en modo avión.
      ..loadFlutterAsset('assets/game/index.html');
  }

  @override
  Future<void> call(String method, List<Object> args) =>
      _web.runJavaScript('Game.$method(${args.map(jsonEncode).join(', ')})');

  @override
  Widget build() => WebViewWidget(
        controller: _web,
        // El joystick necesita recibir todos los gestos, sin que Flutter los intercepte.
        gestureRecognizers: {Factory<EagerGestureRecognizer>(EagerGestureRecognizer.new)},
      );
}
