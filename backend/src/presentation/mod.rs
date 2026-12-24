//! Capa de PRESENTACIÓN (HTTP).
//!
//! Responsabilidades, y solo estas:
//! * Rutas y verbos HTTP (`axum`).
//! * Formato JSON de entrada/salida (DTOs con `serde`).
//! * CORS, para que la versión web de la app pueda llamar al API.
//! * Límites de protocolo (tamaño máximo de lote).
//! * Traducir `RaceError` → código HTTP.
//!
//! No valida reglas del juego: un `lap_ms` de 10 ms es JSON perfectamente válido;
//! que sea una trampa lo decide `business::RaceService`.

mod dto;
mod error;
mod handlers;

#[cfg(test)]
mod tests;

use std::sync::Arc;

use axum::Router;
use axum::http::{Method, header};
use axum::routing::{get, post};
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

use crate::business::{RaceRepository, RaceService};

/// Construye el router. Es genérico sobre el repositorio para poder probar la
/// API HTTP con el repositorio en memoria, sin PostgreSQL.
pub fn router<R: RaceRepository + 'static>(service: Arc<RaceService<R>>) -> Router {
    // El navegador exige CORS porque la app web se sirve desde otro puerto. Se admite
    // cualquier origen: el API no usa cookies ni credenciales que otra web pueda aprovechar.
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([header::CONTENT_TYPE]);

    Router::new()
        .route("/health", get(handlers::health))
        .route("/laps", post(handlers::post_lap::<R>))
        .route("/sync/batch", post(handlers::post_sync_batch::<R>))
        .route("/leaderboard", get(handlers::get_leaderboard::<R>))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(service)
}
