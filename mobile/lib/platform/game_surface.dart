import 'package:flutter/widgets.dart';

/// Superficie donde corre el motor 3D (WebView en el teléfono, iframe en la web).
abstract class GameSurface {
  /// Llama a `window.Game.<method>(...args)` dentro del motor.
  Future<void> call(String method, List<Object> args);

  Widget build();
}
