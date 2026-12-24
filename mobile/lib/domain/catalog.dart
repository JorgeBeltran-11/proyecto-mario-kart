import 'package:flutter/material.dart';

/// Catálogo fijo: 6 pilotos y 5 circuitos originales de Turbo Rally.
/// Los ids deben coincidir con los del motor 3D (game3d/src/tracks.js y main.js).
/// Va embebido en la app para que el selector funcione sin red.

class Driver {
  final String id;
  final String name;
  final Color color; // el mismo color de su trineo (blender/generate_sleds.py)

  const Driver(this.id, this.name, this.color);

  }

class Track {
  final String id;
  final String name;
  final String description;

  const Track(this.id, this.name, this.description);
}

const drivers = <Driver>[
  Driver('nova', 'Nova Rocket', Color(0xFFFF7A1A)),
  Driver('brix', 'Brix Bolt', Color(0xFFD81B1B)),
  Driver('tico', 'Tico Turbo', Color(0xFF1A9AF2)),
  Driver('mara', 'Mara Volt', Color(0xFF33BF4D)),
  Driver('pola', 'Pola Glaciar', Color(0xFF8E5BE8)),
  Driver('kilo', 'Kilo Nieve', Color(0xFFFFC21A)),
];

const tracks = <Track>[
  Track('volcan_cuyabeno', 'Volcán Cuyabeno', 'Nieve de ceniza y ríos de lava'),
  Track('bahia_neon', 'Bahía de Neón', 'Ciudad nocturna junto al mar congelado'),
  Track('mercado_flotante', 'Mercado Flotante', 'Pista estrecha entre puestos navideños'),
  Track('paramo_helado', 'Páramo Helado', 'Pinos, muñecos de nieve y rectas veloces'),
  Track('glaciar_aurora', 'Glaciar Aurora', 'El más largo y resbaladizo, bajo la aurora'),
];

Driver driverById(String id) =>
    drivers.firstWhere((d) => d.id == id, orElse: () => drivers.first);

Track trackById(String id) =>
    tracks.firstWhere((t) => t.id == id, orElse: () => tracks.first);
