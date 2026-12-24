//! Traducción de errores de negocio a respuestas HTTP.
//!
//! El negocio dice QUÉ salió mal (`LapTooShort`, `IdConflict`...); aquí se decide
//! CÓMO se comunica por HTTP. Otro adaptador (gRPC, CLI) haría su propia traducción.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde_json::json;

use crate::business::RaceError;

pub enum ApiError {
    Domain(RaceError),
    BatchTooLarge { max: usize, got: usize },
}

impl From<RaceError> for ApiError {
    fn from(e: RaceError) -> Self {
        ApiError::Domain(e)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            ApiError::BatchTooLarge { max, got } => (
                StatusCode::PAYLOAD_TOO_LARGE,
                "batch_too_large",
                format!("el lote tiene {got} vueltas; máximo {max}"),
            ),
            ApiError::Domain(e) => match &e {
                RaceError::IdConflict(_) => (StatusCode::CONFLICT, "id_conflict", e.to_string()),
                RaceError::Repository(_) => (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "internal_error",
                    // No se filtran detalles internos de la BD al cliente.
                    "error interno, reintenta más tarde".to_string(),
                ),
                RaceError::LapTooShort { .. }
                | RaceError::LapTooLong { .. }
                | RaceError::EmptyField(_)
                | RaceError::FieldTooLong { .. }
                | RaceError::FutureTimestamp => {
                    (StatusCode::UNPROCESSABLE_ENTITY, "invalid_lap", e.to_string())
                }
            },
        };

        (status, Json(json!({ "error": code, "message": message }))).into_response()
    }
}
