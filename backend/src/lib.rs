//! Turbo Rally — backend de tiempos de vuelta en arquitectura de 3 capas.
//!
//! Dirección de las dependencias (nunca al revés):
//!
//! ```text
//!   presentation  ──▶  business  ◀──  persistence
//!   (axum, serde)      (reglas)       (sqlx, PostgreSQL)
//! ```
//!
//! * `business` es el núcleo: no conoce HTTP ni SQL. Define el trait
//!   `RaceRepository` (un "puerto") que la persistencia implementa.
//! * `presentation` traduce HTTP/JSON ⇄ tipos de negocio y errores ⇄ códigos HTTP.
//! * `persistence` traduce tipos de negocio ⇄ filas de PostgreSQL.
//! * `main.rs` es la raíz de composición: el único lugar que conoce las 3 capas
//!   y las conecta (inyección de dependencias).

pub mod business;
pub mod persistence;
pub mod presentation;
