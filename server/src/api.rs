//! The HTTP API, served under `/api`: each feature area brings its own routes.

use axum::routing::get;
use axum::{Json, Router};
use sqlx::SqlitePool;

use crate::accounts::{auth, users};
use crate::badges::sponsor_logos;
use crate::notes;
use crate::roles::{abbreviations, radio};
use crate::volunteers;

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/health", get(health))
        .nest("/auth", auth::router())
        .nest("/notes", notes::router())
        .nest("/users", users::router())
        .nest("/sponsor-logos", sponsor_logos::router())
        .nest("/role-abbreviations", abbreviations::router())
        .nest("/radio-roles", radio::router())
        .merge(volunteers::api::router())
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok", "version": env!("CARGO_PKG_VERSION") }))
}
