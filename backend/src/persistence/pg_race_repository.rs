//! `PgRaceRepository`: implementación de `RaceRepository` sobre PostgreSQL.
//!
//! Se usan consultas en tiempo de ejecución (`query_as`) en lugar de las macros
//! `query!` para que el proyecto compile sin una base de datos disponible.

use std::future::Future;

use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::business::{DriverBest, InsertResult, Lap, RaceRepository, RepositoryError};

#[derive(Clone)]
pub struct PgRaceRepository {
    pool: PgPool,
}

impl PgRaceRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

/// Fila de la tabla `laps`. Es privada: el mapeo fila ⇄ dominio es un detalle
/// de esta capa y el resto del sistema solo ve `business::Lap`.
#[derive(FromRow)]
struct LapRow {
    id: Uuid,
    driver_id: String,
    driver_name: String,
    track_id: String,
    lap_ms: i64,
    recorded_at: DateTime<Utc>,
    received_at: DateTime<Utc>,
}

impl From<LapRow> for Lap {
    fn from(r: LapRow) -> Self {
        Lap {
            id: r.id,
            driver_id: r.driver_id,
            driver_name: r.driver_name,
            track_id: r.track_id,
            lap_ms: r.lap_ms,
            recorded_at: r.recorded_at,
            received_at: r.received_at,
        }
    }
}

#[derive(FromRow)]
struct DriverBestRow {
    driver_id: String,
    driver_name: String,
    best_lap_id: Uuid,
    best_lap_ms: i64,
    best_recorded_at: DateTime<Utc>,
    laps_count: i64,
}

impl From<DriverBestRow> for DriverBest {
    fn from(r: DriverBestRow) -> Self {
        DriverBest {
            driver_id: r.driver_id,
            driver_name: r.driver_name,
            best_lap_id: r.best_lap_id,
            best_lap_ms: r.best_lap_ms,
            best_recorded_at: r.best_recorded_at,
            laps_count: r.laps_count,
        }
    }
}

/// Traduce el error de sqlx al error neutral del negocio.
fn db_err(e: sqlx::Error) -> RepositoryError {
    tracing::error!(error = %e, "error de PostgreSQL");
    RepositoryError(e.to_string())
}

impl RaceRepository for PgRaceRepository {
    fn insert_if_absent(
        &self,
        lap: Lap,
    ) -> impl Future<Output = Result<InsertResult, RepositoryError>> + Send {
        async move {
            // `ON CONFLICT (id) DO NOTHING` hace que la comprobación y el insert sean
            // una sola operación atómica: dos peticiones simultáneas con el mismo
            // UUID nunca crean dos filas (la PRIMARY KEY lo garantiza).
            let inserted: Option<LapRow> = sqlx::query_as(
                r#"
                INSERT INTO laps (id, driver_id, driver_name, track_id, lap_ms, recorded_at, received_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (id) DO NOTHING
                RETURNING id, driver_id, driver_name, track_id, lap_ms, recorded_at, received_at
                "#,
            )
            .bind(lap.id)
            .bind(&lap.driver_id)
            .bind(&lap.driver_name)
            .bind(&lap.track_id)
            .bind(lap.lap_ms)
            .bind(lap.recorded_at)
            .bind(lap.received_at)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?;

            if let Some(row) = inserted {
                return Ok(InsertResult::Inserted(row.into()));
            }

            // Ya existía: se devuelve la fila guardada para que el NEGOCIO decida si
            // es un reintento válido o un conflicto (esa decisión no es de esta capa).
            let existing: LapRow = sqlx::query_as(
                r#"
                SELECT id, driver_id, driver_name, track_id, lap_ms, recorded_at, received_at
                FROM laps WHERE id = $1
                "#,
            )
            .bind(lap.id)
            .fetch_one(&self.pool)
            .await
            .map_err(db_err)?;

            Ok(InsertResult::AlreadyExists(existing.into()))
        }
    }

    fn best_laps_by_track(
        &self,
        track_id: &str,
    ) -> impl Future<Output = Result<Vec<DriverBest>, RepositoryError>> + Send {
        let track_id = track_id.to_string();
        async move {
            // DISTINCT ON se queda con la primera fila de cada piloto según el ORDER BY,
            // es decir, su vuelta más rápida. La ventana COUNT(*) se calcula antes.
            let rows: Vec<DriverBestRow> = sqlx::query_as(
                r#"
                SELECT DISTINCT ON (driver_id)
                       driver_id,
                       driver_name,
                       id          AS best_lap_id,
                       lap_ms      AS best_lap_ms,
                       recorded_at AS best_recorded_at,
                       COUNT(*) OVER (PARTITION BY driver_id) AS laps_count
                FROM laps
                WHERE track_id = $1
                ORDER BY driver_id, lap_ms ASC, recorded_at ASC
                "#,
            )
            .bind(track_id)
            .fetch_all(&self.pool)
            .await
            .map_err(db_err)?;

            Ok(rows.into_iter().map(Into::into).collect())
        }
    }

    fn last_change(
        &self,
        track_id: &str,
    ) -> impl Future<Output = Result<Option<DateTime<Utc>>, RepositoryError>> + Send {
        let track_id = track_id.to_string();
        async move {
            let (last,): (Option<DateTime<Utc>>,) =
                sqlx::query_as("SELECT MAX(received_at) FROM laps WHERE track_id = $1")
                    .bind(track_id)
                    .fetch_one(&self.pool)
                    .await
                    .map_err(db_err)?;
            Ok(last)
        }
    }
}
