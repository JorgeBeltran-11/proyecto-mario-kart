//! Handlers HTTP: delgados a propósito. Cada uno solo
//! 1) extrae y deserializa la petición, 2) llama a UN caso de uso de `RaceService`,
//! 3) convierte el resultado en respuesta HTTP. Nada de reglas de negocio aquí.

use std::sync::Arc;

use axum::Json;
use axum::extract::{Query, State};
use axum::http::StatusCode;

use super::dto::*;
use super::error::ApiError;
use crate::business::{NewLap, RaceRepository, RaceService, RegisterOutcome};

/// Límite de protocolo (no de negocio): protege al servidor de peticiones gigantes.
/// El móvil divide sus pendientes en trozos de este tamaño.
pub const MAX_BATCH_SIZE: usize = 500;

type Svc<R> = State<Arc<RaceService<R>>>;

pub async fn health() -> &'static str {
    "ok"
}

/// POST /laps — idempotente por `id`.
/// 201 si se creó; 200 si ya existía con los mismos datos (reintento seguro);
/// 409 si el id existe con datos distintos; 422 si rompe una regla del juego.
pub async fn post_lap<R: RaceRepository + 'static>(
    State(service): Svc<R>,
    Json(req): Json<LapRequest>,
) -> Result<(StatusCode, Json<LapResponse>), ApiError> {
    let outcome = service.register_lap(NewLap::from(req)).await?;
    let response = match &outcome {
        RegisterOutcome::Created(lap) => (StatusCode::CREATED, LapResponse::from_lap(lap, false)),
        RegisterOutcome::AlreadyExists(lap) => (StatusCode::OK, LapResponse::from_lap(lap, true)),
    };
    Ok((response.0, Json(response.1)))
}

/// POST /sync/batch — lote de vueltas pendientes del móvil.
/// Siempre 200 con un resultado por vuelta (accepted / duplicate / rejected),
/// para que el móvil sepa exactamente qué marcar como `synced` o `rejected`.
pub async fn post_sync_batch<R: RaceRepository + 'static>(
    State(service): Svc<R>,
    Json(req): Json<SyncBatchRequest>,
) -> Result<Json<SyncBatchResponse>, ApiError> {
    if req.laps.len() > MAX_BATCH_SIZE {
        return Err(ApiError::BatchTooLarge { max: MAX_BATCH_SIZE, got: req.laps.len() });
    }
    let laps = req.laps.into_iter().map(NewLap::from).collect();
    let results = service.sync_batch(laps).await?;
    Ok(Json(SyncBatchResponse {
        results: results.into_iter().map(Into::into).collect(),
    }))
}

/// GET /leaderboard?track_id=...&updated_after=...
pub async fn get_leaderboard<R: RaceRepository + 'static>(
    State(service): Svc<R>,
    Query(q): Query<LeaderboardQuery>,
) -> Result<Json<LeaderboardResponse>, ApiError> {
    let board = service.leaderboard(&q.track_id, q.updated_after).await?;
    Ok(Json(board.into()))
}
