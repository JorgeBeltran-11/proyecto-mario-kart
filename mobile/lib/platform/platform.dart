/// Lo único que cambia entre el teléfono y el navegador: dónde se dibuja el motor 3D
/// y qué implementación de SQLite se usa. El resto de la app es idéntico.
/// El compilador elige el archivo según la plataforma.
library;

export 'platform_native.dart' if (dart.library.js_interop) 'platform_web.dart';
