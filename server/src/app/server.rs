use std::future::Future;

use axum::Router;
use tower_http::trace::TraceLayer;

use crate::accounts::auth;
use crate::api;
use crate::app::config::Config;
use crate::app::{db, web};

/// Opens the database, runs migrations and serves HTTP until `shutdown` resolves.
pub async fn run(
    config: Config,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> anyhow::Result<()> {
    std::fs::create_dir_all(&config.data_dir)?;
    let pool = db::connect(&config.database_path()).await?;
    auth::seed_default_users(&pool).await?;

    let app = Router::new()
        .nest("/api", api::router())
        .fallback(web::serve)
        .layer(TraceLayer::new_for_http())
        .with_state(pool.clone());

    let listener = tokio::net::TcpListener::bind(config.addr).await?;
    tracing::info!(
        addr = %config.addr,
        data_dir = %config.data_dir.display(),
        "MIESC Volunteer Check-In server listening"
    );
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown)
        .await?;

    pool.close().await;
    tracing::info!("server stopped");
    Ok(())
}
