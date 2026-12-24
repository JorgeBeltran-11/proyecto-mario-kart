//! `RaceService`: casos de uso y reglas de negocio.
//!
//! Todas las invariantes del dominio se aplican AQUÍ y solo aquí:
//! * `lap_ms >= MIN_VALID_LAP_MS` (40 000 ms) para descartar trampas/corrupción.
//! * Un mismo UUID nunca genera dos vueltas (idempotencia).
//! * Orden de la clasificación y puntos F1.
//!
//! ¿Por qué no en presentación? Porque entonces `/laps` y `/sync/batch` tendrían que
//! duplicar la validación y un tercer punto de entrada futuro podría olvidarla.
//! ¿Por qué no en la BD? Porque son reglas del juego, no de integridad del almacén,
//! y queremos probarlas con `cargo test` sin levantar PostgreSQL.

use chrono::{DateTime, Duration, DurationRound, TimeDelta, Utc};

use super::errors::RaceError;
use super::models::*;
use super::points::points_for_position;
use super::repository::{InsertResult, RaceRepository};

/// Vuelta mínima válida. Ningún circuito del juego se completa en menos de 40 s.
pub const MIN_VALID_LAP_MS: i64 = 40_000;
/// Vuelta máxima válida (30 min): por encima es casi seguro un cronómetro colgado.
pub const MAX_VALID_LAP_MS: i64 = 30 * 60 * 1000;
/// Tolerancia de desfase entre el reloj del móvil y el del servidor.
pub const MAX_CLOCK_SKEW_MINUTES: i64 = 5;
/// Longitud máxima de los identificadores de texto.
pub const MAX_TEXT_LEN: usize = 64;

/// Reloj inyectable: en producción `Utc::now`, en pruebas un instante fijo.
pub type Clock = fn() -> DateTime<Utc>;

pub struct RaceService<R> {
    repo: R,
    clock: Clock,
}

impl<R: RaceRepository> RaceService<R> {
    pub fn new(repo: R) -> Self {
        Self::with_clock(repo, Utc::now)
    }

    pub fn with_clock(repo: R, clock: Clock) -> Self {
        Self { repo, clock }
    }

    pub fn repository(&self) -> &R {
        &self.repo
    }

    /// Caso de uso: registrar una vuelta (idempotente por `id`).
    pub async fn register_lap(&self, new_lap: NewLap) -> Result<RegisterOutcome, RaceError> {
        let now = (self.clock)();
        let lap = self.validate(new_lap, now)?;

        match self.repo.insert_if_absent(lap.clone()).await? {
            InsertResult::Inserted(stored) => Ok(RegisterOutcome::Created(stored)),
            // Mismo id y mismos datos: es un reintento (p. ej. el móvil perdió la
            // respuesta y reenvía). Se responde OK sin duplicar.
            InsertResult::AlreadyExists(stored) if stored.same_payload(&lap) => {
                Ok(RegisterOutcome::AlreadyExists(stored))
            }
            // Mismo id con datos distintos: no se sobrescribe nunca.
            InsertResult::AlreadyExists(_) => Err(RaceError::IdConflict(lap.id)),
        }
    }

    /// Caso de uso: sincronizar un lote de vueltas pendientes del móvil.
    ///
    /// Cada vuelta se evalúa de forma independiente: una vuelta inválida se marca
    /// `Rejected` y el resto del lote sigue. Un error de infraestructura aborta
    /// todo el lote; el móvil puede reintentarlo entero sin riesgo porque
    /// `register_lap` es idempotente.
    pub async fn sync_batch(&self, laps: Vec<NewLap>) -> Result<Vec<BatchItemResult>, RaceError> {
        let mut results = Vec::with_capacity(laps.len());
        for new_lap in laps {
            let id = new_lap.id;
            let status = match self.register_lap(new_lap).await {
                Ok(RegisterOutcome::Created(_)) => BatchItemStatus::Accepted,
                Ok(RegisterOutcome::AlreadyExists(_)) => BatchItemStatus::Duplicate,
                Err(e) if e.is_infrastructure() => return Err(e),
                Err(e) => BatchItemStatus::Rejected(e.to_string()),
            };
            results.push(BatchItemResult { id, status });
        }
        Ok(results)
    }

    /// Caso de uso: clasificación de un circuito con sincronización incremental.
    ///
    /// Si `updated_after` es igual o posterior al último cambio del circuito,
    /// responde `changed = false` sin filas: el móvil conserva su caché local.
    /// Se devuelve la tabla completa (no solo las filas nuevas) porque una sola
    /// vuelta nueva puede cambiar las posiciones y puntos de todos los pilotos.
    pub async fn leaderboard(
        &self,
        track_id: &str,
        updated_after: Option<DateTime<Utc>>,
    ) -> Result<Leaderboard, RaceError> {
        let track_id = track_id.trim();
        require_text("track_id", track_id)?;

        let last_change = self.repo.last_change(track_id).await?;
        let changed = match (updated_after, last_change) {
            (None, _) => true,
            (Some(_), None) => false,
            (Some(after), Some(last)) => last > after,
        };

        let entries = if changed {
            let bests = self.repo.best_laps_by_track(track_id).await?;
            rank(bests)
        } else {
            Vec::new()
        };

        Ok(Leaderboard {
            track_id: track_id.to_string(),
            changed,
            // El cursor es el último cambio REAL en datos, no "ahora": así el móvil
            // no se salta vueltas que se estuvieran insertando en este instante.
            cursor: last_change.or(updated_after),
            entries,
        })
    }

    /// Valida y normaliza una vuelta entrante.
    fn validate(&self, new_lap: NewLap, now: DateTime<Utc>) -> Result<Lap, RaceError> {
        let driver_id = new_lap.driver_id.trim().to_string();
        let driver_name = new_lap.driver_name.trim().to_string();
        let track_id = new_lap.track_id.trim().to_string();

        require_text("driver_id", &driver_id)?;
        require_text("driver_name", &driver_name)?;
        require_text("track_id", &track_id)?;

        // Invariante principal anti-trampas.
        if new_lap.lap_ms < MIN_VALID_LAP_MS {
            return Err(RaceError::LapTooShort {
                lap_ms: new_lap.lap_ms,
                min: MIN_VALID_LAP_MS,
            });
        }
        if new_lap.lap_ms > MAX_VALID_LAP_MS {
            return Err(RaceError::LapTooLong {
                lap_ms: new_lap.lap_ms,
                max: MAX_VALID_LAP_MS,
            });
        }

        if new_lap.recorded_at > now + Duration::minutes(MAX_CLOCK_SKEW_MINUTES) {
            return Err(RaceError::FutureTimestamp);
        }

        // Se normaliza a milisegundos: el móvil trabaja en ms y PostgreSQL en µs.
        // Sin esto, un reintento podría parecer "datos distintos" por nanosegundos.
        let recorded_at = new_lap
            .recorded_at
            .duration_trunc(TimeDelta::milliseconds(1))
            .unwrap_or(new_lap.recorded_at);

        Ok(Lap {
            id: new_lap.id,
            driver_id,
            driver_name,
            track_id,
            lap_ms: new_lap.lap_ms,
            recorded_at,
            received_at: now,
        })
    }
}

fn require_text(field: &'static str, value: &str) -> Result<(), RaceError> {
    if value.is_empty() {
        return Err(RaceError::EmptyField(field));
    }
    if value.chars().count() > MAX_TEXT_LEN {
        return Err(RaceError::FieldTooLong {
            field,
            max: MAX_TEXT_LEN,
        });
    }
    Ok(())
}

/// Ordena por mejor tiempo y asigna posiciones y puntos F1.
/// Desempate: quien marcó el tiempo primero va delante (como en la clasificación
/// real de F1); si aun así empatan, orden alfabético para que sea determinista.
fn rank(mut bests: Vec<DriverBest>) -> Vec<LeaderboardEntry> {
    bests.sort_by(|a, b| {
        a.best_lap_ms
            .cmp(&b.best_lap_ms)
            .then(a.best_recorded_at.cmp(&b.best_recorded_at))
            .then(a.driver_id.cmp(&b.driver_id))
    });

    bests
        .into_iter()
        .enumerate()
        .map(|(i, best)| {
            let position = i as u32 + 1;
            LeaderboardEntry {
                position,
                driver_id: best.driver_id,
                driver_name: best.driver_name,
                best_lap_ms: best.best_lap_ms,
                laps_count: best.laps_count,
                points: points_for_position(position),
            }
        })
        .collect()
}
