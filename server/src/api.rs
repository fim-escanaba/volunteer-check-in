use axum::extract::{DefaultBodyLimit, Multipart, Path, Query, State};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::auth::{self, AdminUser, CurrentUser};
use crate::error::{AppError, AppResult};
use crate::import::{self, RowError};

const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/health", get(health))
        .nest("/auth", auth::router())
        .route("/volunteers", get(list_volunteers))
        .route("/volunteers/{id}/check-in", post(check_in))
        .route("/volunteers/{id}/check-out", post(check_out))
        .route(
            "/import",
            post(import_file).layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES)),
        )
}

async fn health() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok", "version": env!("CARGO_PKG_VERSION") }))
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Volunteer {
    pub id: i64,
    pub first_name: String,
    pub last_name: String,
    pub email: Option<String>,
    pub phone: Option<String>,
    pub role: Option<String>,
    pub notes: Option<String>,
    /// Set when the volunteer is currently checked in.
    pub checked_in_at: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ListParams {
    q: Option<String>,
}

macro_rules! select_volunteer {
    () => {
        "SELECT v.id, v.first_name, v.last_name, v.email, v.phone, v.role, v.notes,
           c.checked_in_at
    FROM volunteers v
    LEFT JOIN check_ins c ON c.volunteer_id = v.id AND c.checked_out_at IS NULL "
    };
}

async fn list_volunteers(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
    Query(params): Query<ListParams>,
) -> AppResult<Json<Vec<Volunteer>>> {
    let q = params.q.unwrap_or_default();
    let pattern = format!("%{}%", q.trim());
    const SQL: &str = concat!(
        select_volunteer!(),
        "WHERE ?1 = '%%'
            OR v.first_name LIKE ?1 OR v.last_name LIKE ?1
            OR (v.first_name || ' ' || v.last_name) LIKE ?1
            OR v.email LIKE ?1 OR v.phone LIKE ?1
         ORDER BY v.last_name COLLATE NOCASE, v.first_name COLLATE NOCASE"
    );
    let rows = sqlx::query_as::<_, Volunteer>(SQL)
        .bind(pattern)
        .fetch_all(&pool)
        .await?;
    Ok(Json(rows))
}

async fn fetch_volunteer(pool: &SqlitePool, id: i64) -> AppResult<Volunteer> {
    sqlx::query_as::<_, Volunteer>(concat!(select_volunteer!(), "WHERE v.id = ?1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(AppError::NotFound)
}

async fn check_in(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<Json<Volunteer>> {
    let volunteer = fetch_volunteer(&pool, id).await?;
    if volunteer.checked_in_at.is_some() {
        return Err(AppError::Conflict("volunteer is already checked in".into()));
    }
    sqlx::query("INSERT INTO check_ins (volunteer_id) VALUES (?1)")
        .bind(id)
        .execute(&pool)
        .await?;
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

async fn check_out(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<Json<Volunteer>> {
    let result = sqlx::query(
        "UPDATE check_ins SET checked_out_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE volunteer_id = ?1 AND checked_out_at IS NULL",
    )
    .bind(id)
    .execute(&pool)
    .await?;
    if result.rows_affected() == 0 {
        // Distinguish "no such volunteer" from "not checked in".
        fetch_volunteer(&pool, id).await?;
        return Err(AppError::Conflict("volunteer is not checked in".into()));
    }
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

#[derive(Debug, Serialize)]
struct ImportSummary {
    created: usize,
    updated: usize,
    errors: Vec<RowError>,
}

async fn import_file(
    _admin: AdminUser,
    State(pool): State<SqlitePool>,
    mut multipart: Multipart,
) -> AppResult<Json<ImportSummary>> {
    let mut upload = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?
    {
        if field.name() == Some("file") {
            let filename = field.file_name().unwrap_or_default().to_owned();
            let bytes = field
                .bytes()
                .await
                .map_err(|e| AppError::BadRequest(e.to_string()))?;
            upload = Some((filename, bytes));
            break;
        }
    }
    let (filename, bytes) =
        upload.ok_or_else(|| AppError::BadRequest("no 'file' field in upload".into()))?;

    let parsed = tokio::task::spawn_blocking(move || import::parse(&filename, &bytes))
        .await
        .map_err(anyhow::Error::from)?
        .map_err(|e| AppError::BadRequest(e.to_string()))?;

    let mut summary = ImportSummary {
        created: 0,
        updated: 0,
        errors: parsed.errors,
    };

    // All-or-nothing: a failure part way through leaves the database untouched.
    let mut tx = pool.begin().await?;
    for row in parsed.rows {
        let existing: Option<i64> = match &row.email {
            Some(email) => {
                sqlx::query_scalar("SELECT id FROM volunteers WHERE email = ?1")
                    .bind(email)
                    .fetch_optional(&mut *tx)
                    .await?
            }
            // Without an email, fall back to an exact (case-insensitive) name
            // match among volunteers who also have no email.
            None => {
                sqlx::query_scalar(
                    "SELECT id FROM volunteers
                 WHERE email IS NULL
                   AND first_name = ?1 COLLATE NOCASE AND last_name = ?2 COLLATE NOCASE
                 LIMIT 1",
                )
                .bind(&row.first_name)
                .bind(&row.last_name)
                .fetch_optional(&mut *tx)
                .await?
            }
        };
        match existing {
            Some(id) => {
                sqlx::query(
                    "UPDATE volunteers
                     SET first_name = ?2, last_name = ?3, phone = COALESCE(?4, phone),
                         role = COALESCE(?5, role), notes = COALESCE(?6, notes),
                         updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
                     WHERE id = ?1",
                )
                .bind(id)
                .bind(&row.first_name)
                .bind(&row.last_name)
                .bind(&row.phone)
                .bind(&row.role)
                .bind(&row.notes)
                .execute(&mut *tx)
                .await?;
                summary.updated += 1;
            }
            None => {
                sqlx::query(
                    "INSERT INTO volunteers (first_name, last_name, email, phone, role, notes)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                )
                .bind(&row.first_name)
                .bind(&row.last_name)
                .bind(&row.email)
                .bind(&row.phone)
                .bind(&row.role)
                .bind(&row.notes)
                .execute(&mut *tx)
                .await?;
                summary.created += 1;
            }
        }
    }
    tx.commit().await?;

    tracing::info!(
        created = summary.created,
        updated = summary.updated,
        errors = summary.errors.len(),
        "import finished"
    );
    Ok(Json(summary))
}
