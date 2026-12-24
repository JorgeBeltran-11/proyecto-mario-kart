# Turbo Rally — Telemetría y tiempos de vuelta (Rust 3 capas + Flutter offline-first)

> Juego **original** de carreras de trineos navideños (6 pilotos, 5 circuitos y modelos 3D
> propios hechos en Blender), con tiempos de vuelta y puntuación estilo Fórmula 1.
>
> Cómo ejecutarlo: [README.md](README.md) · Diagramas y decisiones: [arquitectura.md](arquitectura.md) ·
> Demo de clase: [demo/GUION_DEMO.md](demo/GUION_DEMO.md)

---

## 1. Árbol de carpetas

```
proyecto-23-diciembre/
├── docker-compose.yml              # PostgreSQL + API
├── plan.md
├── backend/                        # Rust: axum + sqlx + PostgreSQL
│   ├── Cargo.toml
│   ├── Dockerfile
│   ├── migrations/
│   │   └── 0001_create_laps.sql
│   └── src/
│       ├── main.rs                 # raíz de composición (une las 3 capas)
│       ├── lib.rs
│       ├── presentation/           # CAPA 1: HTTP (axum, serde)
│       │   ├── mod.rs              #   router
│       │   ├── handlers.rs         #   POST /laps, POST /sync/batch, GET /leaderboard
│       │   ├── dto.rs              #   contrato JSON
│       │   ├── error.rs            #   RaceError → código HTTP
│       │   └── tests.rs            #   pruebas HTTP con repo en memoria
│       ├── business/               # CAPA 2: reglas (sin axum ni sqlx)
│       │   ├── mod.rs
│       │   ├── models.rs           #   Lap, NewLap, Leaderboard...
│       │   ├── errors.rs           #   RaceError, RepositoryError
│       │   ├── repository.rs       #   trait RaceRepository (puerto)
│       │   ├── race_service.rs     #   RaceService + invariantes
│       │   ├── points.rs           #   puntos F1 25-18-15-12-10-8-6-4-2-1
│       │   ├── in_memory_repository.rs
│       │   └── tests.rs            #   pruebas unitarias (cargo test, sin BD)
│       └── persistence/            # CAPA 3: PostgreSQL (sqlx)
│           ├── mod.rs
│           └── pg_race_repository.rs   # PgRaceRepository: impl RaceRepository
├── demo/                           # guion de clase y demo_api.ps1
└── mobile/                         # Flutter + sqflite (solo frontend)
    ├── pubspec.yaml
    ├── android/ · ios/             # proyectos nativos (permiso de red ya configurado)
    ├── blender/
    │   ├── generate_karts.py       # kart original: base del diseño
    │   ├── generate_sleds.py       # 6 trineos navideños → .glb
    │   └── trineo_navideno.blend   # escena para abrir en Blender
    ├── assets/models/              # sled_<piloto>.glb
    ├── assets/game/                # motor 3D compilado (index.html + game.js)
    ├── game3d/                     # código del motor 3D
    │   ├── src/tracks.js           #   5 circuitos
    │   ├── src/race.js             #   física, rivales y vueltas (sin gráficos)
    │   ├── src/world.js            #   escenario
    │   ├── src/controls.js         #   joystick, teclado y mando
    │   ├── src/main.js             #   cámara, HUD y puente con Flutter
    │   └── test/
    ├── lib/
    │   ├── main.dart               # composición de dependencias
    │   ├── config.dart             # URL inicial del API, tamaño de lote, modo demo
    │   ├── domain/                 # catálogo de pilotos y circuitos, modelos
    │   ├── data/
    │   │   ├── local/app_database.dart   # SQLite: laps, leaderboard_cache, sync_cursor, settings
    │   │   ├── remote/api_client.dart    # HTTP al backend
    │   │   ├── lap_repository.dart       # registrar vuelta = solo SQLite (offline-first)
    │   │   └── sync_service.dart         # subir pendientes + bajar cambios
    │   └── ui/
    │       ├── race_screen.dart          # selector + carrera + Registrar vuelta
    │       ├── game_view.dart            # puente con el motor 3D
    │       └── leaderboard_screen.dart   # clasificación local + Sincronizar
    └── test/                       # flujo offline con SQLite real y pantalla de carrera
```

---

## 2. ¿Qué regla vive en qué capa y por qué?

| Regla / responsabilidad | Capa | Motivo |
|---|---|---|
| Rutas, verbos, JSON, códigos HTTP | `presentation` | Es el protocolo de transporte; cambia si cambiamos de framework, no si cambian las reglas del juego |
| Tamaño máximo de lote (500) | `presentation` | Protege al servidor; es un límite técnico, no del juego |
| `lap_ms >= 40000` (anti-trampas) | `business` | Es una regla del juego; debe cumplirse igual en `/laps` y en `/sync/batch` y se prueba sin BD |
| Mismo UUID ⇒ no duplicar; mismo UUID con datos distintos ⇒ conflicto | `business` (decide) + `persistence` (atomicidad con `ON CONFLICT DO NOTHING`) | El negocio decide qué es un reintento; la BD garantiza que dos peticiones simultáneas no creen dos filas |
| Orden por mejor tiempo y desempate | `business` | Regla de competición |
| Puntos F1 | `business` | Regla de competición; se puede cambiar sin tocar SQL |
| Mejor vuelta por piloto (`DISTINCT ON`) | `persistence` | Es agregación eficiente de datos, no una decisión |
| `CHECK (lap_ms > 0)` y `PRIMARY KEY (id)` | Base de datos | Integridad física del dato (última red de seguridad) |
| Generar UUID y guardar como `pending` | Móvil | Offline-first: la identidad de la vuelta nace en el dispositivo |

**Dirección de dependencias:** `presentation → business ← persistence`. El trait `RaceRepository`
está en `business`, y `PgRaceRepository` lo implementa (inversión de dependencias). Así el negocio
se prueba con `InMemoryRaceRepository`.

---

## 3. API

| Método | Ruta | Respuesta |
|---|---|---|
| POST | `/laps` | `201` creada · `200` ya existía (idempotente, `duplicate: true`) · `409` mismo id con datos distintos · `422` regla rota |
| POST | `/sync/batch` | `200` con `results: [{id, status: accepted\|duplicate\|rejected, reason?}]` |
| GET | `/leaderboard?track_id=..&updated_after=..` | `{track_id, changed, cursor, entries:[{position, driver_id, driver_name, best_lap_ms, laps_count, points}]}` |
| GET | `/health` | `ok` |

`updated_after` se compara con `received_at` (cuándo llegó la vuelta al servidor), no con
`recorded_at`, porque una vuelta corrida offline puede llegar días después. Si no hubo cambios,
la respuesta trae `changed: false` y la lista vacía, y el móvil conserva su caché.

---

## 4. Flujo offline-first del móvil

1. **Registrar vuelta:** se genera un UUID v4, se hace `INSERT` en SQLite con `sync_status='pending'`. No se hace ninguna llamada de red, así que funciona en modo avión.
2. **Leaderboard:** se lee siempre de `leaderboard_cache` (SQLite). Debajo se muestran las vueltas pendientes.
3. **Sincronizar:**
   - Las pendientes se envían en lotes a `POST /sync/batch`. Las respuestas `accepted` y `duplicate` pasan a `synced`; las `rejected` pasan a `rejected` y guardan el motivo.
   - Por cada circuito se llama a `GET /leaderboard?updated_after=<cursor>`. Si la respuesta trae `changed`, se reemplaza la caché y el cursor en una sola transacción.
   - Si la red se cae a mitad, lo no confirmado sigue `pending` y se puede reenviar sin duplicar.
