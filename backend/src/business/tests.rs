//! Pruebas unitarias de la capa de negocio con el repositorio en memoria.
//! Se ejecutan con `cargo test` SIN PostgreSQL ni Docker.

use chrono::{DateTime, Duration, TimeZone, Utc};
use uuid::Uuid;

use super::in_memory_repository::InMemoryRaceRepository;
use super::points::{F1_POINTS, points_for_position};
use super::race_service::{MIN_VALID_LAP_MS, RaceService};
use super::*;

fn fixed_now() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, 23, 12, 0, 0).unwrap()
}

fn service() -> RaceService<InMemoryRaceRepository> {
    RaceService::with_clock(InMemoryRaceRepository::new(), fixed_now)
}

fn lap(driver: &str, track: &str, lap_ms: i64) -> NewLap {
    NewLap {
        id: Uuid::new_v4(),
        driver_id: driver.to_string(),
        driver_name: driver.to_uppercase(),
        track_id: track.to_string(),
        lap_ms,
        recorded_at: fixed_now() - Duration::hours(1),
    }
}

// ---------------------------------------------------------------- invariantes

#[tokio::test]
async fn registra_una_vuelta_valida() {
    let svc = service();
    let outcome = svc.register_lap(lap("nova", "volcan", 80_000)).await.unwrap();

    assert!(matches!(outcome, RegisterOutcome::Created(_)));
    assert_eq!(outcome.lap().received_at, fixed_now());
    assert_eq!(svc.repository().count(), 1);
}

#[tokio::test]
async fn rechaza_vuelta_menor_al_minimo() {
    let svc = service();
    let err = svc
        .register_lap(lap("nova", "volcan", MIN_VALID_LAP_MS - 1))
        .await
        .unwrap_err();

    assert_eq!(
        err,
        RaceError::LapTooShort { lap_ms: 39_999, min: 40_000 }
    );
    assert_eq!(svc.repository().count(), 0, "una vuelta inválida no se guarda");
}

#[tokio::test]
async fn acepta_exactamente_el_minimo() {
    let svc = service();
    assert!(svc.register_lap(lap("nova", "volcan", MIN_VALID_LAP_MS)).await.is_ok());
}

#[tokio::test]
async fn rechaza_vuelta_absurdamente_larga() {
    let svc = service();
    let err = svc.register_lap(lap("nova", "volcan", 31 * 60 * 1000)).await.unwrap_err();
    assert!(matches!(err, RaceError::LapTooLong { .. }));
}

#[tokio::test]
async fn rechaza_campos_vacios() {
    let svc = service();
    let err = svc.register_lap(lap("   ", "volcan", 80_000)).await.unwrap_err();
    assert_eq!(err, RaceError::EmptyField("driver_id"));
}

#[tokio::test]
async fn rechaza_fecha_en_el_futuro() {
    let svc = service();
    let mut l = lap("nova", "volcan", 80_000);
    l.recorded_at = fixed_now() + Duration::hours(2);
    assert_eq!(svc.register_lap(l).await.unwrap_err(), RaceError::FutureTimestamp);
}

// ---------------------------------------------------------------- idempotencia

#[tokio::test]
async fn mismo_uuid_dos_veces_no_duplica() {
    let svc = service();
    let l = lap("nova", "volcan", 80_000);

    let first = svc.register_lap(l.clone()).await.unwrap();
    let second = svc.register_lap(l).await.unwrap();

    assert!(matches!(first, RegisterOutcome::Created(_)));
    assert!(matches!(second, RegisterOutcome::AlreadyExists(_)));
    assert_eq!(svc.repository().count(), 1);
}

#[tokio::test]
async fn mismo_uuid_con_datos_distintos_es_conflicto() {
    let svc = service();
    let original = lap("nova", "volcan", 80_000);
    svc.register_lap(original.clone()).await.unwrap();

    let mut tampered = original.clone();
    tampered.lap_ms = 45_000; // alguien intenta "mejorar" su tiempo reusando el id

    let err = svc.register_lap(tampered).await.unwrap_err();
    assert_eq!(err, RaceError::IdConflict(original.id));
    let board = svc.leaderboard("volcan", None).await.unwrap();
    assert_eq!(board.entries[0].best_lap_ms, 80_000, "el dato original no se sobrescribe");
}

// ---------------------------------------------------------------- lote de sincronización

#[tokio::test]
async fn sync_batch_procesa_cada_vuelta_por_separado() {
    let svc = service();
    let ok = lap("nova", "volcan", 80_000);
    let short = lap("brix", "volcan", 10_000);
    let batch = vec![ok.clone(), short.clone(), ok.clone()]; // `ok` repetido en el mismo lote

    let results = svc.sync_batch(batch).await.unwrap();

    assert_eq!(results.len(), 3);
    assert_eq!(results[0].status, BatchItemStatus::Accepted);
    assert!(matches!(results[1].status, BatchItemStatus::Rejected(_)));
    assert_eq!(results[1].id, short.id);
    assert_eq!(results[2].status, BatchItemStatus::Duplicate);
    assert_eq!(svc.repository().count(), 1);
}

#[tokio::test]
async fn reenviar_el_mismo_lote_es_seguro() {
    let svc = service();
    let batch = vec![lap("nova", "volcan", 80_000), lap("tico", "volcan", 82_000)];

    svc.sync_batch(batch.clone()).await.unwrap();
    let again = svc.sync_batch(batch).await.unwrap();

    assert!(again.iter().all(|r| r.status == BatchItemStatus::Duplicate));
    assert_eq!(svc.repository().count(), 2);
}

// ---------------------------------------------------------------- clasificación y puntos

#[test]
fn tabla_de_puntos_f1() {
    assert_eq!(F1_POINTS, [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]);
    assert_eq!(points_for_position(1), 25);
    assert_eq!(points_for_position(10), 1);
    assert_eq!(points_for_position(11), 0);
    assert_eq!(points_for_position(0), 0);
}

#[tokio::test]
async fn clasificacion_usa_la_mejor_vuelta_de_cada_piloto() {
    let svc = service();
    svc.register_lap(lap("nova", "volcan", 90_000)).await.unwrap();
    svc.register_lap(lap("nova", "volcan", 70_000)).await.unwrap(); // mejor de nova
    svc.register_lap(lap("brix", "volcan", 75_000)).await.unwrap();
    svc.register_lap(lap("tico", "bahia", 50_000)).await.unwrap(); // otro circuito

    let board = svc.leaderboard("volcan", None).await.unwrap();

    assert!(board.changed);
    assert_eq!(board.entries.len(), 2);
    assert_eq!(board.entries[0].driver_id, "nova");
    assert_eq!(board.entries[0].best_lap_ms, 70_000);
    assert_eq!(board.entries[0].laps_count, 2);
    assert_eq!(board.entries[0].points, 25);
    assert_eq!(board.entries[1].driver_id, "brix");
    assert_eq!(board.entries[1].points, 18);
}

#[tokio::test]
async fn solo_los_diez_primeros_puntuan() {
    let svc = service();
    for i in 0..12 {
        svc.register_lap(lap(&format!("piloto{i:02}"), "volcan", 60_000 + i * 1_000))
            .await
            .unwrap();
    }

    let board = svc.leaderboard("volcan", None).await.unwrap();
    let points: Vec<u32> = board.entries.iter().map(|e| e.points).collect();

    assert_eq!(points, vec![25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0, 0]);
}

#[tokio::test]
async fn empate_lo_gana_quien_marco_primero() {
    let svc = service();
    let mut late = lap("brix", "volcan", 70_000);
    late.recorded_at = fixed_now() - Duration::minutes(10);
    let mut early = lap("nova", "volcan", 70_000);
    early.recorded_at = fixed_now() - Duration::minutes(30);

    svc.register_lap(late).await.unwrap();
    svc.register_lap(early).await.unwrap();

    let board = svc.leaderboard("volcan", None).await.unwrap();
    assert_eq!(board.entries[0].driver_id, "nova");
}

// ---------------------------------------------------------------- updated_after

#[tokio::test]
async fn updated_after_sin_cambios_no_devuelve_filas() {
    let svc = service();
    svc.register_lap(lap("nova", "volcan", 80_000)).await.unwrap();

    let first = svc.leaderboard("volcan", None).await.unwrap();
    let cursor = first.cursor.expect("debe haber cursor");

    let second = svc.leaderboard("volcan", Some(cursor)).await.unwrap();
    assert!(!second.changed);
    assert!(second.entries.is_empty());
    assert_eq!(second.cursor, Some(cursor));
}

#[tokio::test]
async fn updated_after_detecta_vueltas_nuevas() {
    let svc = service();
    svc.register_lap(lap("nova", "volcan", 80_000)).await.unwrap();
    let old_cursor = fixed_now() - Duration::minutes(1);

    let board = svc.leaderboard("volcan", Some(old_cursor)).await.unwrap();
    assert!(board.changed);
    assert_eq!(board.entries.len(), 1);
}

#[tokio::test]
async fn circuito_sin_vueltas() {
    let svc = service();
    let board = svc.leaderboard("paramo", None).await.unwrap();
    assert!(board.changed);
    assert!(board.entries.is_empty());
    assert_eq!(board.cursor, None);
}
