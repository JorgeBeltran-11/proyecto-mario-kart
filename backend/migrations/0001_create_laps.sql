-- Tabla única de vueltas registradas.
--
-- Notas de diseño:
-- * `id` es un UUID generado en el MÓVIL (no en el servidor). Así la misma vuelta
--   tiene la misma identidad tanto en SQLite local como en PostgreSQL, y la
--   PRIMARY KEY garantiza a nivel de almacenamiento que nunca se duplica.
-- * La regla "lap_ms >= 40000" NO está aquí: es una regla de negocio del juego
--   (podría cambiar por circuito o temporada) y vive en `business/`. El CHECK
--   `lap_ms > 0` es solo una red de seguridad de integridad física del dato.
-- * `recorded_at` = cuándo se corrió la vuelta (reloj del móvil, puede ser antiguo
--   si estuvo offline). `received_at` = cuándo la recibió el servidor; es el que
--   se usa para la sincronización incremental (`updated_after`), porque una vuelta
--   offline puede llegar días después con un `recorded_at` viejo.
CREATE TABLE IF NOT EXISTS laps (
    id          UUID        PRIMARY KEY,
    driver_id   TEXT        NOT NULL,
    driver_name TEXT        NOT NULL,
    track_id    TEXT        NOT NULL,
    lap_ms      BIGINT      NOT NULL CHECK (lap_ms > 0),
    recorded_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Mejor vuelta por piloto en un circuito (DISTINCT ON ... ORDER BY lap_ms).
CREATE INDEX IF NOT EXISTS idx_laps_track_driver_ms ON laps (track_id, driver_id, lap_ms);
-- Último cambio por circuito (MAX(received_at)) para `updated_after`.
CREATE INDEX IF NOT EXISTS idx_laps_track_received ON laps (track_id, received_at);
