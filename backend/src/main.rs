//! Raíz de composición: el ÚNICO archivo que conoce las tres capas a la vez.
//! Crea el pool de PostgreSQL (persistencia), lo inyecta en `RaceService`
//! (negocio) y monta el router HTTP (presentación).

use std::sync::Arc;
use std::time::Duration;

use sqlx::postgres::PgPoolOptions;
use tracing_subscriber::EnvFilter;

use turbo_rally_backend::business::RaceService;
use turbo_rally_backend::persistence::PgRaceRepository;
use turbo_rally_backend::presentation;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| "info,tower_http=info".into()),
        )
        .init();

    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://turbo:turbo@localhost:5432/turbo_rally".into());
    let bind_addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:8080".into());

    let pool = connect_with_retry(&database_url).await?;
    // Las migraciones se embeben en el binario en tiempo de compilación.
    sqlx::migrate!("./migrations").run(&pool).await?;

    // Inyección de dependencias: negocio ← persistencia.
    let service = Arc::new(RaceService::new(PgRaceRepository::new(pool)));
    let app = presentation::router(service);

    let listener = tokio::net::TcpListener::bind(&bind_addr).await?;
    tracing::info!("Turbo Rally API escuchando en http://{bind_addr}");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

/// En Docker Compose PostgreSQL puede tardar unos segundos en aceptar conexiones.
async fn connect_with_retry(url: &str) -> Result<sqlx::PgPool, sqlx::Error> {
    let mut attempt = 1;
    loop {
        match PgPoolOptions::new()
            .max_connections(10)
            .acquire_timeout(Duration::from_secs(5))
            .connect(url)
            .await
        {
            Ok(pool) => return Ok(pool),
            Err(e) if attempt < 10 => {
                tracing::warn!("PostgreSQL no disponible (intento {attempt}/10): {e}");
                attempt += 1;
                tokio::time::sleep(Duration::from_secs(2)).await;
            }
            Err(e) => return Err(e),
        }
    }
}
