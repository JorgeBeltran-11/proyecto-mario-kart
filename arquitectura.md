# Arquitectura

## Vista general

```mermaid
flowchart TB
  subgraph movil["App móvil (Flutter)"]
    G["Motor 3D (three.js en WebView)"] -->|"mensaje lap"| UI["ui/"]
    UI --> R["LapRepository"]
    UI --> SY["SyncService"]
    R --> DB[("SQLite")]
    SY --> DB
    SY --> API["ApiClient"]
  end
  subgraph servidor["Backend (Rust, Docker Compose)"]
    PRE["presentation (axum, serde)"] --> BUS["business (reglas)"]
    PER["persistence (sqlx)"] -.->|"implementa RaceRepository"| BUS
    PER --> PG[("PostgreSQL")]
  end
  API -->|"HTTP + JSON"| PRE
```

## Backend en 3 capas

Las dependencias apuntan hacia el negocio. `RaceRepository` es un trait definido en `business/` y `persistence/` lo implementa, así que el negocio no conoce la base de datos. `main.rs` es el único archivo que conoce las tres capas.

```mermaid
classDiagram
  class RaceService {
    +register_lap(NewLap) RegisterOutcome
    +sync_batch(laps) BatchItemResult[]
    +leaderboard(track_id, updated_after) Leaderboard
  }
  class RaceRepository {
    <<trait>>
    +insert_if_absent(Lap) InsertResult
    +best_laps_by_track(track_id) DriverBest[]
    +last_change(track_id) DateTime
  }
  class PgRaceRepository
  class InMemoryRaceRepository
  class Handlers
  Handlers --> RaceService : presentation usa business
  RaceService --> RaceRepository : depende de la abstracción
  PgRaceRepository ..|> RaceRepository : persistence
  InMemoryRaceRepository ..|> RaceRepository : pruebas
```

### Qué regla vive dónde

| Regla | Capa | Motivo |
|---|---|---|
| Rutas, JSON y códigos HTTP | `presentation` | Son el protocolo. Cambian con el framework, no con el juego |
| Máximo de 500 vueltas por lote | `presentation` | Protege al servidor; no es una regla de carrera |
| `lap_ms` ≥ 40 000 | `business` | Regla del juego. Vale igual para `/laps` y `/sync/batch`, y se prueba sin base de datos |
| Mismo UUID: ¿reintento o conflicto? | `business` | Decidir qué significa un id repetido es negocio |
| Que dos peticiones a la vez no creen dos filas | `persistence` | Solo la base de datos lo garantiza: `PRIMARY KEY` y `ON CONFLICT DO NOTHING` |
| Orden, desempate y puntos 25-18-15-12-10-8-6-4-2-1 | `business` | Reglas de competición |
| Mejor vuelta de cada piloto | `persistence` | Agrupar datos es eficiente en SQL y no decide nada |
| Crear el UUID y guardar como `pending` | App | La vuelta existe antes de que haya conexión |

La app avisa cuando una vuelta dura menos de 40 s, pero la guarda y la envía igual. La decisión es del servidor.

## Registrar y sincronizar

```mermaid
sequenceDiagram
  actor P as Piloto
  participant G as Motor 3D
  participant A as App
  participant L as SQLite
  participant S as API
  participant D as PostgreSQL
  Note over P,L: Modo avión
  P->>G: cruza la meta o pulsa Registrar vuelta
  G->>A: lap con lapMs
  A->>L: INSERT con UUID nuevo, pending
  Note over P,D: Con conexión
  P->>A: Sincronizar
  A->>L: lee las pending
  A->>S: POST /sync/batch
  loop cada vuelta
    S->>S: valida las reglas
    S->>D: INSERT ON CONFLICT DO NOTHING
  end
  S-->>A: accepted, duplicate o rejected
  A->>L: marca synced o rejected
  loop cada circuito
    A->>S: GET /leaderboard con updated_after
    S-->>A: changed, cursor y entries
    A->>L: reemplaza la caché en una transacción
  end
  A->>L: lee la clasificación
  A-->>P: muestra la clasificación
```

### Estados de una vuelta en el teléfono

```mermaid
stateDiagram-v2
  [*] --> pending: se guarda en SQLite
  pending --> pending: sin red, se reintenta
  pending --> synced: accepted o duplicate
  pending --> rejected: rompe una regla
  synced --> [*]
  rejected --> [*]
```

Una vuelta rechazada no se reenvía: el resultado sería el mismo.

### Idempotencia

```mermaid
flowchart TD
  A["Llega una vuelta"] --> B{"¿Cumple las reglas?"}
  B -->|no| R["422 / rejected"]
  B -->|sí| C["INSERT ON CONFLICT DO NOTHING"]
  C --> D{"¿Se insertó?"}
  D -->|sí| N["201 / accepted"]
  D -->|"no, el id existe"| E{"¿Mismos datos?"}
  E -->|sí| U["200 / duplicate"]
  E -->|no| X["409 / rejected"]
```

### Descarga incremental

El cursor `updated_after` es el último `received_at` del circuito: la hora de llegada al servidor, no la de la vuelta. Si hay cambios se devuelve la clasificación completa del circuito, porque una sola vuelta puede mover todas las posiciones. Si no los hay, `changed` es `false` y la app conserva su copia.

**Límite conocido:** dos vueltas del mismo circuito que lleguen en el mismo microsegundo, o que se confirmen en distinto orden del que llegaron, podrían quedar fuera de una descarga incremental hasta la siguiente vuelta de ese circuito. Para el volumen de este juego es aceptable. Con más carga convendría un número de secuencia asignado por la base de datos.

## Datos

```mermaid
erDiagram
  PG_LAPS {
    uuid id PK "creado en el móvil"
    text driver_id
    text driver_name
    text track_id
    bigint lap_ms "CHECK mayor que 0"
    timestamptz recorded_at "reloj del móvil"
    timestamptz received_at "reloj del servidor"
  }
  SQLITE_LAPS {
    text id PK
    text driver_id
    text driver_name
    text track_id
    integer lap_ms
    text recorded_at
    text sync_status "pending, synced, rejected"
    text reject_reason
  }
  LEADERBOARD_CACHE {
    text track_id PK
    text driver_id PK
    text driver_name
    integer position
    integer best_lap_ms
    integer laps_count
    integer points
  }
  SYNC_CURSOR {
    text track_id PK
    text cursor
    text synced_at
  }
  SETTINGS {
    text key PK
    text value
  }
  SQLITE_LAPS }o--|| PG_LAPS : "mismo UUID"
  SYNC_CURSOR ||--o{ LEADERBOARD_CACHE : "por circuito"
```

`PG_LAPS` es la tabla `laps` de PostgreSQL. Las demás están en el SQLite del teléfono.

## Motor 3D

El motor solo mide tiempos. No conoce SQLite ni la red, y se comunica con Flutter por un único canal, `GameBridge`.

```mermaid
flowchart LR
  T["tracks.js: forma y ambiente"] --> RA["race.js: física, rivales y vueltas"]
  C["controls.js: joystick, teclado y mando"] --> RA
  RA --> M["main.js: cámara, HUD y puente"]
  T --> W["world.js: escenario"]
  W --> M
  B["Blender: 6 trineos .glb"] --> M
  M <-->|"start, registerLap / lap, finished"| F["game_view.dart"]
```

- **La física no depende de la pantalla.** `race.js` no importa three.js, por lo que `npm test` corre carreras completas en los 5 circuitos.
- **No se puede atajar.** La vuelta cuenta metros recorridos sobre la pista, no el cruce de una línea. Ir marcha atrás resta.
- **Una vuelta completa nunca baja de 40 s.** Todos los circuitos miden al menos 1700 m, que son más de 40 s incluso con turbo permanente. Así el mínimo del servidor no castiga a nadie que juegue limpio.
- **Funciona en modo avión.** El motor y los modelos van dentro de la app.

## Decisiones

| Decisión | Alternativa | Por qué |
|---|---|---|
| three.js en un WebView | Motor nativo de Flutter | Motor maduro, con sombras e iluminación, y el juego se puede probar en un navegador |
| El motor solo informa tiempos | Que guarde las vueltas él mismo | "Primero SQLite" queda en un solo sitio, `LapRepository` |
| Versión web con el mismo código | Grabar o mostrar solo el motor 3D | La app completa se abre con `flutter run -d chrome` y Playwright puede manejarla. Lo que cambia está aislado en `lib/platform/` |
| CORS abierto en `presentation/` | Servir la web desde el API | Es un asunto de HTTP, no del negocio. El API no usa cookies ni credenciales |
| UUID creado en el móvil | Id asignado por el servidor | Permite reintentar sin duplicar |
| Resultado por vuelta dentro del lote | Rechazar el lote entero | Una vuelta mala no bloquea a las buenas |
| Repositorio en memoria en `business/` | Simular la base de datos | Las pruebas ejercitan el mismo contrato que PostgreSQL |
