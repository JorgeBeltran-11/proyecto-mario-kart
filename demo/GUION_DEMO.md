# Guion de demo en clase (unos 6 minutos)

## Antes de clase

1. En el PC: `docker compose up -d --build` y comprobar `curl.exe http://localhost:8080/health` → `ok`.
2. Teléfono y PC en la misma red wifi. Buscar la IP del PC con `ipconfig` (por ejemplo `192.168.1.50`).
3. Desde el navegador del teléfono abrir `http://192.168.1.50:8080/health`. Si no carga, permitir el puerto 8080 en el Firewall de Windows.
4. En la app, icono de servidor (arriba a la derecha) → `http://192.168.1.50:8080` → **Guardar**. En el emulador no hace falta: ya usa `http://10.0.2.2:8080`.

## 1. Dos vueltas en modo avión

| Acción | Qué se ve | Qué explicar |
|---|---|---|
| Activar el **modo avión** | | A partir de aquí no hay red |
| Elegir a **Nova Rocket** y **Páramo Helado**, activar **Modo demo**, **Iniciar carrera** | Cuenta atrás y carrera 3D | El motor 3D va dentro de la app |
| Conducir con el joystick más de 5 s y pulsar **Registrar vuelta** | Aviso con el tiempo (más de 0:40) | El cronómetro corre ×10 en modo demo |
| Repetir otra vez: segunda vuelta de más de 5 s | Segundo aviso | |
| **Salir** | Dos vueltas **pendiente** y un `2` en la nube | UUID creado en el móvil, `sync_status = 'pending'` |
| Pestaña **Clasificación** → **Sincronizar** | "Sin conexión con el servidor…" | No se pierde nada: siguen pendientes |

## 2. Un tiempo inválido

Aún sin red, iniciar otra carrera y pulsar **Registrar vuelta** a los 2 segundos (unos 20 s de cronómetro). La app la guarda y avisa de que será rechazada.

> El móvil no decide si la vuelta vale: esa regla vive en `backend/src/business/race_service.rs`. Si se cambia el mínimo, no hay que publicar otra app.

## 3. Reconectar y sincronizar

1. Quitar el modo avión y esperar al wifi.
2. **Clasificación** → elegir **Páramo Helado** → **Sincronizar**.
3. Mensaje esperado: `Enviadas 3 (nuevas 2, ya existían 0, rechazadas 1)`.
4. Nova aparece primero con 25 puntos. En **Carrera** hay dos vueltas **sincronizada** y una **rechazada** con su motivo.
5. Pulsar **Sincronizar** otra vez: `Enviadas 0`. Ya no queda nada pendiente.

## 4. Idempotencia y validación, a la vista

```powershell
powershell -ExecutionPolicy Bypass -File demo\demo_api.ps1
```

El script envía dos veces el mismo UUID (201 y luego 200), intenta cambiarle el tiempo (409), manda 39 999 ms (422) y reenvía un lote completo. Para verlo en la base de datos:

```powershell
docker compose exec db psql -U turbo -d turbo_rally -c "SELECT id, driver_id, track_id, lap_ms FROM laps ORDER BY received_at DESC LIMIT 5;"
```

## 5. Las reglas se prueban sin base de datos

En PowerShell (no en Git Bash, que trae otro programa llamado `link`):

```powershell
cd backend
cargo test
cd ..
```

22 pruebas en verde. PostgreSQL no interviene: `RaceService` trabaja con `InMemoryRaceRepository`.

## Preguntas probables

- **¿Y si se corta la red justo después de enviar?** La vuelta sigue pendiente, se reenvía con el mismo UUID y el servidor contesta `duplicate`. Está probado en `mobile/test/offline_sync_test.dart`.
- **¿Por qué `updated_after` usa la hora de llegada y no la de la vuelta?** Una vuelta corrida sin red puede llegar días después; con su hora original, los demás móviles nunca la verían.
- **¿Por qué los puntos no se calculan en SQL?** Son una regla del juego, no del almacenamiento.
