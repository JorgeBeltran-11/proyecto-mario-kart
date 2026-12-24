import 'package:flutter/foundation.dart';

/// URL inicial del backend; se puede cambiar dentro de la app (icono de servidor).
/// `10.0.2.2` es el "localhost" del PC visto desde el emulador
/// de Android. En un teléfono físico usa la IP de tu PC en la red local:
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.50:8080
/// En el navegador el backend está en el propio PC (`localhost`).
const String apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: kIsWeb ? 'http://localhost:8080' : 'http://10.0.2.2:8080',
);

/// Vueltas por petición. El backend acepta hasta 500 (`MAX_BATCH_SIZE` en
/// presentation/handlers.rs); 100 mantiene cada envío pequeño en redes lentas.
const int syncBatchSize = 100;

/// Multiplicador del "modo demo": 1 s real = 10 s de cronómetro. Permite registrar
/// en clase una vuelta válida (> 40 s) conduciendo unos 5 segundos.
const int demoTimeScale = 10;

/// Solo para avisar en la UI. La regla real vive en el backend (business/):
/// el móvil NO decide si una vuelta es válida, solo la guarda y la envía.
const int serverMinLapMsHint = 40000;
