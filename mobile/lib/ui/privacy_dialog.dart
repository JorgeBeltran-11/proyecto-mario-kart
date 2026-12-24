import 'package:flutter/material.dart';

/// Política de privacidad accesible desde la app (Apple 5.1.1 y Google Play lo exigen).
/// Va embebida para que se pueda leer sin conexión. Mismo texto que PRIVACIDAD.md.
const privacyPolicy = '''
Turbo Rally no pide cuenta, nombre, correo, ubicación ni contactos. No tiene anuncios, compras ni herramientas de seguimiento.

Qué se guarda en este dispositivo
Las vueltas (piloto del juego, circuito, tiempo y fecha), la última clasificación descargada y la dirección del servidor.

Qué se envía
Solo al pulsar "Sincronizar": las vueltas, con un identificador aleatorio por vuelta. Van al servidor que indiques en la app. No se envía ningún dato que identifique a la persona o al dispositivo.

Cómo borrarlo
Al desinstalar la app se borra todo lo guardado en el dispositivo. Para borrar vueltas ya enviadas, pídelo a quien administre el servidor.''';

Future<void> showPrivacyPolicy(BuildContext context) => showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Privacidad'),
        content: const SingleChildScrollView(child: Text(privacyPolicy)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cerrar')),
        ],
      ),
    );
