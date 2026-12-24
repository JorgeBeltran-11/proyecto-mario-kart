# Turbo Rally: carreras de trineos

Juego de carreras de trineos navideños en 3D con tiempos de vuelta y clasificación. Funciona sin conexión: las vueltas se guardan en el teléfono y se envían al servidor cuando hay red.

- **Backend:** Rust (axum, serde, sqlx, uuid, chrono) y PostgreSQL, en 3 capas y con Docker Compose.
- **App:** Flutter y sqflite, con un motor 3D (three.js) incluido en la app.
- **Contenido propio:** 5 circuitos, 6 pilotos y sus trineos, modelados en Blender.

El porqué de cada decisión está en [arquitectura.md](arquitectura.md) y la demo de clase en [demo/GUION_DEMO.md](demo/GUION_DEMO.md).

**Video de funcionamiento, con la validación incluida:** [demo/video-turbo-rally.mp4](demo/video-turbo-rally.mp4)

```mermaid
flowchart LR
  J["Joystick y motor 3D"] -->|tiempo en ms| F["App Flutter"]
  F -->|"guarda como pending"| S[("SQLite")]
  S -->|"botón Sincronizar"| A["API en Rust"]
  A --> P[("PostgreSQL")]
  A -->|"clasificación"| S
```

## Puesta en marcha

### 1. Backend

Requiere Docker Desktop. Desde la raíz del proyecto:

```powershell
docker compose up -d --build
curl.exe http://localhost:8080/health
```

### 2. App

**Con Flutter instalado** (3.44 o superior), en el navegador y sin emulador:

```powershell
cd mobile
flutter pub get
flutter run -d chrome
```

En un emulador o teléfono Android es igual, con `flutter run`. También funciona en BlueStacks 5 (Android 9): arrastra el APK a su ventana. La versión web usa el mismo código y el mismo SQLite (compilado a WebAssembly); solo cambia `lib/platform/`.

**Sin instalar Flutter**, el APK se compila con Docker y queda en `mobile/turbo-rally.apk`. Está firmado con la clave de depuración: sirve para la demo, no para publicarlo en una tienda.

```powershell
docker run --rm -v "${PWD}\mobile:/src" ghcr.io/cirruslabs/flutter:stable bash -c "cp -r /src /work && cd /work && flutter build apk --release && cp build/app/outputs/flutter-apk/app-release.apk /src/turbo-rally.apk"
```

En Android la app busca el servidor en `http://10.0.2.2:8080`, que es el PC visto desde el emulador; en el navegador, en `http://localhost:8080`. En un teléfono físico pulsa el icono de servidor y escribe `http://IP-de-tu-PC:8080`.

### 3. Solo el juego 3D, en el navegador

Abre `mobile/assets/game/index.html?start=1&track=glaciar_aurora&driver=brix` en Chrome. Aquí las vueltas no se guardan: eso lo hace Flutter.

## Cómo se juega

| Control | Táctil | Teclado | Mando |
|---|---|---|---|
| Girar | Joystick a los lados | ← → o A D | Palanca izquierda |
| Acelerar | Joystick arriba o a los lados | ↑ o W | Gatillo derecho |
| Frenar | Joystick abajo | ↓ o S | Gatillo izquierdo |
| Turbo | Botón TURBO | Espacio | Botón A |

Una carrera son 3 vueltas contra 5 rivales. Los cristales dorados recargan el turbo y la nieve blanda del borde frena. La vuelta se registra al cruzar la meta o con **Registrar vuelta**. El **modo demo** acelera el cronómetro ×10.

| Circuito | `track_id` | Longitud | Carácter |
|---|---|---|---|
| Volcán Cuyabeno | `volcan_cuyabeno` | 1860 m | Nieve de ceniza y ríos de lava |
| Bahía de Neón | `bahia_neon` | 1780 m | Ciudad nocturna |
| Mercado Flotante | `mercado_flotante` | 1700 m | El más estrecho |
| Páramo Helado | `paramo_helado` | 1720 m | Rectas veloces entre pinos |
| Glaciar Aurora | `glaciar_aurora` | 1950 m | El más largo y resbaladizo |

| Piloto | Trineo | Gorro |
|---|---|---|
| Nova Rocket | Naranja | Astas de reno |
| Brix Bolt | Rojo | Gorro navideño |
| Tico Turbo | Azul | Sombrero de copa |
| Mara Volt | Verde | Gorro de elfo |
| Pola Glaciar | Violeta | Estrella |
| Kilo Nieve | Amarillo | Gorro con pompón |

## API

| Método y ruta | Respuestas |
|---|---|
| `POST /laps` | `201` creada · `200` ya existía · `409` mismo id con otros datos · `422` rompe una regla |
| `POST /sync/batch` | `200` con `accepted`, `duplicate` o `rejected` por vuelta · `413` más de 500 vueltas |
| `GET /leaderboard?track_id=…&updated_after=…` | `200` con `changed`, `cursor` y `entries` ordenadas por mejor tiempo |
| `GET /health` | `ok` |

## Pruebas

| Qué | Cómo |
|---|---|
| Reglas de negocio y HTTP, sin PostgreSQL | `cd backend` y `cargo test` |
| API en marcha | `powershell -ExecutionPolicy Bypass -File demo\demo_api.ps1` |
| Flujo offline y pantalla de carrera | `cd mobile` y `flutter test` |
| Física, vueltas y circuitos | `cd mobile/game3d`, `npm ci` y `npm test` |

## Validación para las tiendas

Se usa [app-store-compliance](https://github.com/mjmirza/app-store-compliance), que busca causas de rechazo de App Store y Google Play:

```powershell
git clone https://github.com/mjmirza/app-store-compliance demo/video/app-store-compliance
& "C:\Program Files\Git\bin\bash.exe" demo/video/app-store-compliance/agent-os/hooks/app-store-compliance-guard.sh mobile
```

| | Críticos | Altos | Medios | Resultado |
|---|---|---|---|---|
| [Antes](demo/validacion/antes.txt) | 1 | 5 | 2 | BLOCKED |
| [Después](demo/validacion/despues.txt) | 0 | 0 | 2 | CLEAR |

Se corrigió: manifiesto de privacidad y declaración de cifrado en iOS, [política de privacidad](PRIVACIDAD.md) accesible desde la app y R8 en Android. Los dos avisos medios son trámites de las cuentas de Apple y Google (clasificación por edades y prueba cerrada con 12 personas), no del código. CLEAR no garantiza la aprobación.

## Grabar el video

Playwright abre la app web, la maneja y ejecuta los comandos reales del panel. Necesita Chrome y el backend en marcha:

```powershell
cd mobile
flutter build web --release --no-web-resources-cdn
cd ../demo/video
npm ci
npm run grabar     # crea demo/video-turbo-rally.webm
```

La grabación sale sin sonido. La narración y la música, que es original, las genera `demo/video/narracion.py`; los pasos para unirlas al video están al inicio de ese archivo.

## Windows y cargo

En Windows, `cargo` necesita Visual Studio con "Desarrollo para el escritorio con C++" **y el SDK de Windows**. Sin ellos, usa Docker:

```powershell
docker run --rm -v "${PWD}\backend:/app" -v turbo_cargo_target:/target -e CARGO_TARGET_DIR=/target -w /app rust:1-bookworm cargo test
```

## Carpetas

```
├── docker-compose.yml         PostgreSQL + API
├── README.md · arquitectura.md · plan.md
├── demo/                      guion de clase, video, validación y script de comprobación
│   └── video/                 grabador con Playwright
├── backend/
│   ├── migrations/            tabla laps
│   └── src/
│       ├── presentation/      HTTP y JSON (axum, serde)
│       ├── business/          reglas, RaceService, trait RaceRepository, pruebas
│       ├── persistence/       PgRaceRepository (sqlx)
│       └── main.rs            une las tres capas
└── mobile/
    ├── lib/
    │   ├── domain/            pilotos, circuitos y modelos
    │   ├── data/              SQLite, cliente HTTP y sincronización
    │   ├── platform/          lo que cambia entre teléfono y navegador
    │   └── ui/                carrera, clasificación y puente con el motor 3D
    ├── game3d/                código del motor 3D (JavaScript, three.js)
    ├── assets/game/           motor 3D compilado, incluido en la app
    ├── assets/models/         trineos .glb
    ├── blender/               scripts que generan los modelos y escena .blend
    ├── android/ · ios/ · web/ proyectos de cada plataforma
    └── test/                  pruebas de Flutter
```

### Cambiar los modelos o el juego

```powershell
cd mobile
blender --background --python blender/generate_sleds.py   # crea los .glb
cd game3d
npm ci
npm run build                                             # crea assets/game/game.js
```
