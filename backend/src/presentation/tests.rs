//! Pruebas de la API HTTP con el repositorio en memoria (sin PostgreSQL).
//! Verifican el contrato HTTP: rutas, códigos de estado y formato JSON.

use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;
use uuid::Uuid;

use crate::business::RaceService;
use crate::business::in_memory_repository::InMemoryRaceRepository;

fn app() -> Router {
    super::router(Arc::new(RaceService::new(InMemoryRaceRepository::new())))
}

fn lap_json(id: Uuid, driver: &str, lap_ms: i64) -> Value {
    json!({
        "id": id,
        "driver_id": driver,
        "driver_name": driver.to_uppercase(),
        "track_id": "volcan_cuyabeno",
        "lap_ms": lap_ms,
        "recorded_at": "2026-01-01T10:00:00.000Z"
    })
}

async fn send(app: &Router, method: &str, uri: &str, body: Option<Value>) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", "application/json")
        .body(body.map_or(Body::empty(), |b| Body::from(b.to_string())))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

#[tokio::test]
async fn post_laps_es_idempotente() {
    let app = app();
    let id = Uuid::new_v4();

    let (s1, b1) = send(&app, "POST", "/laps", Some(lap_json(id, "nova", 80_000))).await;
    let (s2, b2) = send(&app, "POST", "/laps", Some(lap_json(id, "nova", 80_000))).await;

    assert_eq!(s1, StatusCode::CREATED);
    assert_eq!(b1["duplicate"], false);
    assert_eq!(s2, StatusCode::OK);
    assert_eq!(b2["duplicate"], true);
}

#[tokio::test]
async fn post_laps_rechaza_vuelta_corta_con_422() {
    let (status, body) = send(&app(), "POST", "/laps", Some(lap_json(Uuid::new_v4(), "nova", 1_000))).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["error"], "invalid_lap");
}

#[tokio::test]
async fn post_laps_mismo_id_datos_distintos_409() {
    let app = app();
    let id = Uuid::new_v4();
    send(&app, "POST", "/laps", Some(lap_json(id, "nova", 80_000))).await;
    let (status, _) = send(&app, "POST", "/laps", Some(lap_json(id, "nova", 41_000))).await;
    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn sync_batch_y_leaderboard() {
    let app = app();
    let batch = json!({ "laps": [
        lap_json(Uuid::new_v4(), "nova", 75_000),
        lap_json(Uuid::new_v4(), "brix", 72_000),
        lap_json(Uuid::new_v4(), "tico", 5_000)
    ]});

    let (status, body) = send(&app, "POST", "/sync/batch", Some(batch)).await;
    assert_eq!(status, StatusCode::OK);
    let statuses: Vec<&str> = body["results"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["status"].as_str().unwrap())
        .collect();
    assert_eq!(statuses, vec!["accepted", "accepted", "rejected"]);

    let (status, board) = send(&app, "GET", "/leaderboard?track_id=volcan_cuyabeno", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(board["changed"], true);
    assert_eq!(board["entries"][0]["driver_id"], "brix");
    assert_eq!(board["entries"][0]["points"], 25);
    assert_eq!(board["entries"][1]["points"], 18);

    // Con el cursor devuelto no hay cambios.
    let cursor = board["cursor"].as_str().unwrap().replace('+', "%2B");
    let uri = format!("/leaderboard?track_id=volcan_cuyabeno&updated_after={cursor}");
    let (_, again) = send(&app, "GET", &uri, None).await;
    assert_eq!(again["changed"], false);
    assert_eq!(again["entries"].as_array().unwrap().len(), 0);
}

/// La versión web de la app llama desde otro puerto: el navegador pregunta antes (preflight).
#[tokio::test]
async fn cors_permite_la_app_web() {
    let app = app();
    let request = Request::builder()
        .method("OPTIONS")
        .uri("/sync/batch")
        .header("origin", "http://localhost:5000")
        .header("access-control-request-method", "POST")
        .header("access-control-request-headers", "content-type")
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["access-control-allow-origin"], "*");
}
