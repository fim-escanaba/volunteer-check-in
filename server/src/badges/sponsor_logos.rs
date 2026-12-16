//! Title sponsor logos for name badges, on the Name Badge Generator page.
//! Admins upload and delete them; anyone signed in can see them and choose
//! which one badges use. The choice is shared by every computer; with none
//! chosen, badges use the logo built into the frontend.

use axum::extract::{DefaultBodyLimit, Multipart, Path, State};
use axum::http::header;
use axum::response::IntoResponse;
use axum::routing::{delete, get, put};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::{AdminUser, CurrentUser};
use crate::app::error::{AppError, AppResult};

const MAX_LOGO_BYTES: usize = 5 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 100;

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route(
            "/",
            get(list)
                .post(upload)
                .layer(DefaultBodyLimit::max(MAX_LOGO_BYTES + 64 * 1024)),
        )
        .route("/selected", put(select))
        .route("/{id}", delete(remove))
        .route("/{id}/image", get(image))
}

#[derive(Debug, Serialize, sqlx::FromRow)]
struct SponsorLogo {
    id: i64,
    name: String,
    selected: bool,
    /// ISO timestamp (UTC).
    uploaded_at: String,
    uploaded_by: String,
}

/// Oldest first.
async fn list(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<Vec<SponsorLogo>>> {
    let logos = sqlx::query_as::<_, SponsorLogo>(
        "SELECT id, name, selected, uploaded_at, uploaded_by FROM sponsor_logos ORDER BY id",
    )
    .fetch_all(&pool)
    .await?;
    Ok(Json(logos))
}

/// The image's type from its first bytes; only PNG and JPEG can go in a PDF.
fn image_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"\xFF\xD8\xFF") {
        Some("image/jpeg")
    } else {
        None
    }
}

/// Multipart form with `file` (PNG or JPEG) and `name`. The new logo becomes
/// the selected one, since it was most likely uploaded to be used.
async fn upload(
    AdminUser(user): AdminUser,
    State(pool): State<SqlitePool>,
    mut multipart: Multipart,
) -> AppResult<Json<SponsorLogo>> {
    let (mut file, mut name) = (None, None);
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?
    {
        match field.name() {
            Some("file") => {
                let fallback = field.file_name().map(str::to_owned);
                let bytes = field
                    .bytes()
                    .await
                    .map_err(|e| AppError::BadRequest(e.to_string()))?;
                file = Some(bytes);
                name = name.or(fallback);
            }
            Some("name") => {
                name = Some(
                    field
                        .text()
                        .await
                        .map_err(|e| AppError::BadRequest(e.to_string()))?,
                );
            }
            _ => {}
        }
    }
    let bytes = file.ok_or_else(|| AppError::BadRequest("no 'file' field in upload".into()))?;
    let content_type = image_type(&bytes)
        .ok_or_else(|| AppError::BadRequest("the logo must be a PNG or JPEG image".into()))?;
    let name = name.as_deref().map(str::trim).unwrap_or("").to_owned();
    if name.is_empty() {
        return Err(AppError::BadRequest("the logo needs a name".into()));
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(AppError::BadRequest(format!(
            "the name can be at most {MAX_NAME_CHARS} characters"
        )));
    }

    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE sponsor_logos SET selected = 0 WHERE selected = 1")
        .execute(&mut *tx)
        .await?;
    let logo = sqlx::query_as::<_, SponsorLogo>(
        "INSERT INTO sponsor_logos (name, content_type, data, selected, uploaded_by)
         VALUES (?1, ?2, ?3, 1, ?4)
         RETURNING id, name, selected, uploaded_at, uploaded_by",
    )
    .bind(&name)
    .bind(content_type)
    .bind(bytes.as_ref())
    .bind(&user.username)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    tracing::info!(logo_id = logo.id, name = %logo.name, by = %user.username, "sponsor logo uploaded");
    Ok(Json(logo))
}

#[derive(Debug, Deserialize)]
struct SelectRequest {
    /// The logo to use, or null for the built-in one.
    id: Option<i64>,
}

async fn select(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Json(req): Json<SelectRequest>,
) -> AppResult<Json<Vec<SponsorLogo>>> {
    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE sponsor_logos SET selected = 0 WHERE selected = 1")
        .execute(&mut *tx)
        .await?;
    if let Some(id) = req.id {
        let result = sqlx::query("UPDATE sponsor_logos SET selected = 1 WHERE id = ?1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
        if result.rows_affected() == 0 {
            return Err(AppError::NotFound);
        }
    }
    tx.commit().await?;
    tracing::info!(logo_id = ?req.id, by = %user.username, "sponsor logo selected");
    list(user, State(pool)).await
}

async fn remove(
    AdminUser(user): AdminUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM sponsor_logos WHERE id = ?1")
        .bind(id)
        .execute(&pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    tracing::info!(logo_id = id, by = %user.username, "sponsor logo deleted");
    Ok(())
}

async fn image(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<impl IntoResponse> {
    let (content_type, data): (String, Vec<u8>) =
        sqlx::query_as("SELECT content_type, data FROM sponsor_logos WHERE id = ?1")
            .bind(id)
            .fetch_optional(&pool)
            .await?
            .ok_or(AppError::NotFound)?;
    // A logo never changes under its id, so it can be cached.
    Ok((
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, "private, max-age=86400".to_owned()),
        ],
        data,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_png_and_jpeg() {
        assert_eq!(image_type(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(image_type(b"\xFF\xD8\xFF\xE0rest"), Some("image/jpeg"));
        assert_eq!(image_type(b"<svg xmlns="), None);
        assert_eq!(image_type(b"GIF89a"), None);
        assert_eq!(image_type(b""), None);
    }
}
