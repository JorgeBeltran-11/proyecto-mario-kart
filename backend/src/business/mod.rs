//! Capa de NEGOCIO.
//!
//! Regla de oro de esta capa: **prohibido importar `axum` o `sqlx`**.
//! Aquí solo hay Rust estándar + tipos de valor (`uuid`, `chrono`) + `thiserror`.
//!
//! ¿Por qué? Porque las reglas del juego (vuelta mínima válida, no duplicar ids,
//! puntos F1, orden de la clasificación) deben ser ciertas sin importar si los datos
//! llegan por HTTP, por una cola de mensajes o por una prueba unitaria, y sin
//! importar si se guardan en PostgreSQL, en SQLite o en memoria. Si mañana cambiamos
//! axum por otro framework o PostgreSQL por otra BD, este módulo no se toca.

pub mod errors;
pub mod in_memory_repository;
pub mod models;
pub mod points;
pub mod race_service;
pub mod repository;

#[cfg(test)]
mod tests;

pub use errors::{RaceError, RepositoryError};
pub use models::*;
pub use race_service::RaceService;
pub use repository::{InsertResult, RaceRepository};
