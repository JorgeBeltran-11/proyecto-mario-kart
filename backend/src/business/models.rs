//! Modelos de dominio. Son structs "puros": sin `#[derive(Serialize)]` ni
//! `#[derive(sqlx::FromRow)]`. El formato JSON es asunto de `presentation`
//! (DTOs) y el formato de fila es asunto de `persistence` (row structs).
//! Así un cambio en la API pública o en el esquema SQL no obliga a cambiar el dominio.

use chrono::{DateTime, Utc};
use uuid::Uuid;

/// Vuelta tal como la envía un cliente (todavía sin validar).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NewLap {
    /// UUID generado en el móvil: es la clave de idempotencia.
    pub id: Uuid,
    pub driver_id: String,
    pub driver_name: String,
    pub track_id: String,
    pub lap_ms: i64,
    /// Momento en que se corrió la vuelta (reloj del dispositivo).
    pub recorded_at: DateTime<Utc>,
}

/// Vuelta ya validada y aceptada por el negocio.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Lap {
    pub id: Uuid,
    pub driver_id: String,
    pub driver_name: String,
    pub track_id: String,
    pub lap_ms: i64,
    pub recorded_at: DateTime<Utc>,
    /// Momento en que el servidor la recibió (reloj del servidor).
    pub received_at: DateTime<Utc>,
}

impl Lap {
    /// ¿Dos vueltas con el mismo id describen el mismo hecho?
    /// Se usa para distinguir un reintento legítimo (idempotente) de un conflicto
    /// (mismo id con datos distintos = cliente corrupto o malicioso).
    /// `received_at` se ignora a propósito: un reintento llega en otro instante.
    pub fn same_payload(&self, other: &Lap) -> bool {
        self.id == other.id
            && self.driver_id == other.driver_id
            && self.track_id == other.track_id
            && self.lap_ms == other.lap_ms
            && self.recorded_at == other.recorded_at
    }
}

/// Resultado de registrar una vuelta.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RegisterOutcome {
    /// Primera vez que se ve este id.
    Created(Lap),
    /// El id ya existía con los mismos datos: reintento, no se duplica.
    AlreadyExists(Lap),
}

impl RegisterOutcome {
    pub fn lap(&self) -> &Lap {
        match self {
            RegisterOutcome::Created(lap) | RegisterOutcome::AlreadyExists(lap) => lap,
        }
    }
}

/// Estado de cada vuelta dentro de un lote de sincronización.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BatchItemStatus {
    Accepted,
    Duplicate,
    Rejected(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BatchItemResult {
    pub id: Uuid,
    pub status: BatchItemStatus,
}

/// Mejor vuelta de un piloto en un circuito (lo que devuelve el repositorio).
/// El repositorio solo agrega datos; el ORDEN y los PUNTOS los decide el negocio.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DriverBest {
    pub driver_id: String,
    pub driver_name: String,
    pub best_lap_id: Uuid,
    pub best_lap_ms: i64,
    pub best_recorded_at: DateTime<Utc>,
    pub laps_count: i64,
}

/// Una fila de la clasificación final.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LeaderboardEntry {
    pub position: u32,
    pub driver_id: String,
    pub driver_name: String,
    pub best_lap_ms: i64,
    pub laps_count: i64,
    pub points: u32,
}

/// Clasificación de un circuito con información para sincronización incremental.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Leaderboard {
    pub track_id: String,
    /// `false` si no hubo cambios desde `updated_after`: el móvil conserva su caché.
    pub changed: bool,
    /// Marca que el móvil debe enviar como `updated_after` en la próxima consulta.
    pub cursor: Option<DateTime<Utc>>,
    /// Vacío cuando `changed == false`.
    pub entries: Vec<LeaderboardEntry>,
}
