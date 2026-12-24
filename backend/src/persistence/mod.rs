//! Capa de PERSISTENCIA.
//!
//! Único lugar del proyecto que conoce SQL y `sqlx`. Implementa el puerto
//! `business::RaceRepository` para PostgreSQL. No contiene reglas de negocio:
//! no sabe que 40 000 ms es el mínimo ni cuántos puntos da cada posición;
//! solo guarda, busca y agrega datos de forma eficiente y atómica.

mod pg_race_repository;

pub use pg_race_repository::PgRaceRepository;
