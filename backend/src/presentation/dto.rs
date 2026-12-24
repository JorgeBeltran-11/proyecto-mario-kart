//! DTOs: el contrato JSON público de la API.
//!
//! Están separados de los modelos de negocio para que el JSON pueda evolucionar
//! (renombrar campos, versionar) sin tocar el dominio, y viceversa.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::business::{
    BatchItemResult, BatchItemStatus, Lap, Leaderboard, LeaderboardEntry, NewLap,
};

// ------------------------------------------------------------------ entrada

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct LapRequest {
    pub id: Uuid,
    pub driver_id: String,
    pub driver_name: String,
    pub track_id: String,
    pub lap_ms: i64,
    pub recorded_at: DateTime<Utc>,
}

impl From<LapRequest> for NewLap {
    fn from(r: LapRequest) -> Self {
        NewLap {
            id: r.id,
            driver_id: r.driver_id,
            driver_name: r.driver_name,
            track_id: r.track_id,
            lap_ms: r.lap_ms,
            recorded_at: r.recorded_at,
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
pub struct SyncBatchRequest {
    pub laps: Vec<LapRequest>,
}

#[derive(Debug, Deserialize)]
pub struct LeaderboardQuery {
    pub track_id: String,
    pub updated_after: Option<DateTime<Utc>>,
}

// ------------------------------------------------------------------ salida

#[derive(Debug, Serialize, Deserialize)]
pub struct LapResponse {
    pub id: Uuid,
    pub driver_id: String,
    pub driver_name: String,
    pub track_id: String,
    pub lap_ms: i64,
    pub recorded_at: DateTime<Utc>,
    pub received_at: DateTime<Utc>,
    /// `true` si era un reintento y no se creó nada nuevo.
    pub duplicate: bool,
}

impl LapResponse {
    pub fn from_lap(lap: &Lap, duplicate: bool) -> Self {
        LapResponse {
            id: lap.id,
            driver_id: lap.driver_id.clone(),
            driver_name: lap.driver_name.clone(),
            track_id: lap.track_id.clone(),
            lap_ms: lap.lap_ms,
            recorded_at: lap.recorded_at,
            received_at: lap.received_at,
            duplicate,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SyncItemResponse {
    pub id: Uuid,
    /// "accepted" | "duplicate" | "rejected"
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl From<BatchItemResult> for SyncItemResponse {
    fn from(r: BatchItemResult) -> Self {
        let (status, reason) = match r.status {
            BatchItemStatus::Accepted => ("accepted", None),
            BatchItemStatus::Duplicate => ("duplicate", None),
            BatchItemStatus::Rejected(reason) => ("rejected", Some(reason)),
        };
        SyncItemResponse { id: r.id, status: status.to_string(), reason }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SyncBatchResponse {
    pub results: Vec<SyncItemResponse>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LeaderboardEntryResponse {
    pub position: u32,
    pub driver_id: String,
    pub driver_name: String,
    pub best_lap_ms: i64,
    pub laps_count: i64,
    pub points: u32,
}

impl From<LeaderboardEntry> for LeaderboardEntryResponse {
    fn from(e: LeaderboardEntry) -> Self {
        LeaderboardEntryResponse {
            position: e.position,
            driver_id: e.driver_id,
            driver_name: e.driver_name,
            best_lap_ms: e.best_lap_ms,
            laps_count: e.laps_count,
            points: e.points,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct LeaderboardResponse {
    pub track_id: String,
    pub changed: bool,
    pub cursor: Option<DateTime<Utc>>,
    pub entries: Vec<LeaderboardEntryResponse>,
}

impl From<Leaderboard> for LeaderboardResponse {
    fn from(b: Leaderboard) -> Self {
        LeaderboardResponse {
            track_id: b.track_id,
            changed: b.changed,
            cursor: b.cursor,
            entries: b.entries.into_iter().map(Into::into).collect(),
        }
    }
}
