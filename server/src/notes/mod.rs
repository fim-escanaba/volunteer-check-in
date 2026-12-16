//! The Notes page: a shared log of free-form notes, each stamped with when
//! and by whom it was written.

use axum::extract::{Path, State};
use axum::routing::{delete, get};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::CurrentUser;
use crate::app::error::{AppError, AppResult};

const MAX_NOTE_CHARS: usize = 10_000;
const MAX_NAME_CHARS: usize = 100;

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/", get(list).post(create))
        .route("/{id}", delete(remove))
}

#[derive(Debug, Serialize, sqlx::FromRow)]
struct EventNote {
    id: i64,
    body: String,
    /// Name typed by the writer, if any.
    author_name: Option<String>,
    /// ISO timestamp (UTC).
    created_at: String,
    created_by: String,
}

/// Newest first.
async fn list(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<Vec<EventNote>>> {
    let notes = sqlx::query_as::<_, EventNote>(
        "SELECT id, body, author_name, created_at, created_by FROM event_notes ORDER BY id DESC",
    )
    .fetch_all(&pool)
    .await?;
    Ok(Json(notes))
}

#[derive(Debug, Deserialize)]
struct NewNote {
    body: String,
    #[serde(default)]
    author_name: Option<String>,
}

async fn create(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Json(req): Json<NewNote>,
) -> AppResult<Json<EventNote>> {
    let body = req.body.trim();
    if body.is_empty() {
        return Err(AppError::BadRequest("the note is empty".into()));
    }
    if body.chars().count() > MAX_NOTE_CHARS {
        return Err(AppError::BadRequest(format!(
            "notes can be at most {MAX_NOTE_CHARS} characters"
        )));
    }
    let author_name = req
        .author_name
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty());
    if author_name.is_some_and(|n| n.chars().count() > MAX_NAME_CHARS) {
        return Err(AppError::BadRequest(format!(
            "the name can be at most {MAX_NAME_CHARS} characters"
        )));
    }
    let note = sqlx::query_as::<_, EventNote>(
        "INSERT INTO event_notes (body, author_name, created_by) VALUES (?1, ?2, ?3)
         RETURNING id, body, author_name, created_at, created_by",
    )
    .bind(body)
    .bind(author_name)
    .bind(&user.username)
    .fetch_one(&pool)
    .await?;
    Ok(Json(note))
}

async fn remove(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM event_notes WHERE id = ?1")
        .bind(id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    tracing::info!(note_id = id, by = %user.username, "event note deleted");
    Ok(())
}
