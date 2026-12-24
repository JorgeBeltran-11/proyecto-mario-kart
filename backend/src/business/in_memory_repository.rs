//! Implementación en memoria de `RaceRepository`.
//!
//! Sirve para las pruebas unitarias del negocio (`cargo test` sin PostgreSQL) y
//! demuestra que el negocio depende de una abstracción y no de la base de datos.
//! Está en `business/` porque solo usa la biblioteca estándar: no contamina la
//! capa con infraestructura.

use std::collections::HashMap;
use std::future::{Future, ready};
use std::sync::Mutex;

use chrono::{DateTime, Utc};
use uuid::Uuid;

use super::errors::RepositoryError;
use super::models::{DriverBest, Lap};
use super::repository::{InsertResult, RaceRepository};

#[derive(Default)]
pub struct InMemoryRaceRepository {
    laps: Mutex<HashMap<Uuid, Lap>>,
}

impl InMemoryRaceRepository {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn count(&self) -> usize {
        self.laps.lock().expect("mutex envenenado").len()
    }
}

impl RaceRepository for InMemoryRaceRepository {
    fn insert_if_absent(
        &self,
        lap: Lap,
    ) -> impl Future<Output = Result<InsertResult, RepositoryError>> + Send {
        // El Mutex hace que "buscar + insertar" sea atómico, igual que
        // `ON CONFLICT DO NOTHING` en PostgreSQL. El lock se suelta antes del await.
        let mut laps = self.laps.lock().expect("mutex envenenado");
        let result = match laps.get(&lap.id) {
            Some(existing) => InsertResult::AlreadyExists(existing.clone()),
            None => {
                laps.insert(lap.id, lap.clone());
                InsertResult::Inserted(lap)
            }
        };
        ready(Ok(result))
    }

    fn best_laps_by_track(
        &self,
        track_id: &str,
    ) -> impl Future<Output = Result<Vec<DriverBest>, RepositoryError>> + Send {
        let laps = self.laps.lock().expect("mutex envenenado");
        let mut by_driver: HashMap<&str, DriverBest> = HashMap::new();

        for lap in laps.values().filter(|l| l.track_id == track_id) {
            by_driver
                .entry(lap.driver_id.as_str())
                .and_modify(|best| {
                    best.laps_count += 1;
                    let faster = lap.lap_ms < best.best_lap_ms
                        || (lap.lap_ms == best.best_lap_ms
                            && lap.recorded_at < best.best_recorded_at);
                    if faster {
                        best.best_lap_id = lap.id;
                        best.best_lap_ms = lap.lap_ms;
                        best.best_recorded_at = lap.recorded_at;
                        best.driver_name = lap.driver_name.clone();
                    }
                })
                .or_insert_with(|| DriverBest {
                    driver_id: lap.driver_id.clone(),
                    driver_name: lap.driver_name.clone(),
                    best_lap_id: lap.id,
                    best_lap_ms: lap.lap_ms,
                    best_recorded_at: lap.recorded_at,
                    laps_count: 1,
                });
        }

        ready(Ok(by_driver.into_values().collect()))
    }

    fn last_change(
        &self,
        track_id: &str,
    ) -> impl Future<Output = Result<Option<DateTime<Utc>>, RepositoryError>> + Send {
        let laps = self.laps.lock().expect("mutex envenenado");
        let last = laps
            .values()
            .filter(|l| l.track_id == track_id)
            .map(|l| l.received_at)
            .max();
        ready(Ok(last))
    }
}
