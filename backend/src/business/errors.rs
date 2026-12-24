//! Errores del dominio. No tienen códigos HTTP: decidir que una vuelta corta es
//! un `422` es una decisión de la capa de presentación, no del negocio.

use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum RaceError {
    #[error("lap_ms={lap_ms} es menor que el mínimo válido de {min} ms (posible trampa o dato corrupto)")]
    LapTooShort { lap_ms: i64, min: i64 },

    #[error("lap_ms={lap_ms} supera el máximo válido de {max} ms")]
    LapTooLong { lap_ms: i64, max: i64 },

    #[error("el campo '{0}' es obligatorio")]
    EmptyField(&'static str),

    #[error("el campo '{field}' supera {max} caracteres")]
    FieldTooLong { field: &'static str, max: usize },

    #[error("recorded_at está en el futuro respecto al reloj del servidor")]
    FutureTimestamp,

    #[error("ya existe una vuelta con id {0} pero con datos distintos")]
    IdConflict(Uuid),

    #[error(transparent)]
    Repository(#[from] RepositoryError),
}

impl RaceError {
    /// Errores de infraestructura (BD caída, etc.) vs. errores de reglas del juego.
    /// En un lote, una regla rota rechaza solo esa vuelta; un fallo de
    /// infraestructura aborta el lote para que el cliente lo reintente completo.
    pub fn is_infrastructure(&self) -> bool {
        matches!(self, RaceError::Repository(_))
    }
}

/// Error genérico que cualquier implementación de `RaceRepository` puede devolver.
/// La persistencia convierte su `sqlx::Error` en esto; así el negocio no depende de sqlx.
#[derive(Debug, Error, PartialEq, Eq)]
#[error("error de repositorio: {0}")]
pub struct RepositoryError(pub String);
