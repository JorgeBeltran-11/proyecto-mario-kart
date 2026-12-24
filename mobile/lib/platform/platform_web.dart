import 'dart:convert';
import 'dart:js_interop';
import 'dart:ui_web' as ui_web;

import 'package:flutter/widgets.dart';
import 'package:sqflite/sqflite.dart';
import 'package:sqflite_common_ffi_web/sqflite_ffi_web.dart';
import 'package:web/web.dart' as web;

import 'game_surface.dart';

/// En el navegador se usa el mismo SQLite compilado a WebAssembly (web/sqlite3.wasm),
/// que guarda el archivo en IndexedDB: las vueltas sobreviven a recargar la página.
void setUpDatabase() => databaseFactory = databaseFactoryFfiWeb;

GameSurface createGameSurface(void Function(String) onMessage) => _IFrameSurface(onMessage);

/// El mismo `assets/game/index.html` del teléfono, dentro de un iframe.
/// Los mensajes van con `postMessage` y solo se aceptan del propio juego.
class _IFrameSurface implements GameSurface {
  static const _viewType = 'turbo-rally-game';
  final _frame = web.HTMLIFrameElement()
    ..src = ui_web.assetManager.getAssetUrl('assets/game/index.html')
    ..title = 'Juego 3D';

  _IFrameSurface(void Function(String) onMessage) {
    _frame.style
      ..border = '0'
      ..width = '100%'
      ..height = '100%';
    ui_web.platformViewRegistry.registerViewFactory(_viewType, (int _) => _frame);
    web.window.addEventListener(
      'message',
      (web.MessageEvent e) {
        final data = e.data;
        if (e.origin == web.window.location.origin &&
            e.source == _frame.contentWindow &&
            data.isA<JSString>()) {
          onMessage((data as JSString).toDart);
        }
      }.toJS,
    );
  }

  @override
  Future<void> call(String method, List<Object> args) async {
    _frame.contentWindow?.postMessage(
      jsonEncode({'method': method, 'args': args}).toJS,
      web.window.location.origin.toJS,
    );
  }

  @override
  Widget build() => const HtmlElementView(viewType: _viewType);
}
