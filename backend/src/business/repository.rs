//! Puerto de persistencia (inversión de dependencias).
//!
//! El negocio DEFINE qué necesita guardar/consultar; la persistencia lo IMPLEMENTA.
//! Por eso el trait está aquí y no en `persistence/`: la flecha de dependencia
//! apunta hacia el negocio, y `PgRaceRepository` o `InMemoryRaceRepository`
//! son intercambiables.
//!
//! Se usa `impl Future + Send` en lugar de `async fn` para garantizar que los
//! futures se pueden mover entre hilos (axum/tokio lo exige) sin depender de
//! la crate `async-trait`.

use std::future::Future;

use chrono::{DateTime, Utc};

use super::errors::RepositoryError;
use super::models::{DriverBest, Lap};

/// Resultado de un insert idempotente.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum InsertResult {
    Inserted(Lap),
    /// Ya había una vuelta con ese id; se devuelve la almacenada.
    AlreadyExists(Lap),
}

pub trait RaceRepository: Send + Sync {
    /// Inserta la vuelta solo si su id no existe, de forma ATÓMICA.
    /// La atomicidad es responsabilidad de la implementación (p. ej. `ON CONFLICT DO NOTHING`):
    /// dos peticiones simultáneas con el mismo id nunca deben crear dos filas.
    fn insert_if_absent(
        &self,
        lap: Lap,
    ) -> impl Future<Output = Result<InsertResult, RepositoryError>> + Send;

    /// Mejor vuelta de cada piloto en el circuito (sin orden garantizado).
    fn best_laps_by_track(
        &self,
        track_id: &str,
    ) -> impl Future<Output = Result<Vec<DriverBest>, RepositoryError>> + Send;

    /// Último `received_at` de una vuelta en el circuito (`None` si no hay vueltas).
    fn last_change(
        &self,
        track_id: &str,
    ) -> impl Future<Output = Result<Option<DateTime<Utc>>, RepositoryError>> + Send;
}
