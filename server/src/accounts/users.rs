//! Account management for admins: list, add and delete users, and set
//! passwords.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{delete, get, put};
use axum::{Json, Router};
use axum_extra::extract::CookieJar;
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::{self, AdminUser, Role};
use crate::app::error::{AppError, AppResult};

const MAX_USERNAME_CHARS: usize = 50;
const MIN_PASSWORD_CHARS: usize = 8;
const MAX_PASSWORD_CHARS: usize = 200;

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/", get(list_users).post(create_user))
        .route("/{id}", delete(delete_user))
        .route("/{id}/password", put(set_password))
}

#[derive(Debug, Serialize)]
pub struct User {
    pub id: i64,
    pub username: String,
    pub role: Role,
    pub created_at: String,
    /// Still using the password it was created with on first start.
    pub default_password: bool,
}

#[derive(sqlx::FromRow)]
struct UserRow {
    id: i64,
    username: String,
    role: Role,
    created_at: String,
    password_hash: String,
}

impl UserRow {
    async fn into_user(self) -> User {
        let default_password = match auth::DEFAULT_USERS
            .iter()
            .find(|(name, _, _)| name.eq_ignore_ascii_case(&self.username))
        {
            Some((_, password, _)) => {
                auth::verify_password((*password).to_owned(), self.password_hash).await
            }
            None => false,
        };
        User {
            id: self.id,
            username: self.username,
            role: self.role,
            created_at: self.created_at,
            default_password,
        }
    }
}

macro_rules! select_user {
    ($where:literal) => {
        concat!(
            "SELECT id, username, role, created_at, password_hash FROM users ",
            $where
        )
    };
}

async fn list_users(
    _admin: AdminUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<Vec<User>>> {
    let rows = sqlx::query_as::<_, UserRow>(select_user!("ORDER BY username COLLATE NOCASE"))
        .fetch_all(&pool)
        .await?;
    let mut users = Vec::with_capacity(rows.len());
    for row in rows {
        users.push(row.into_user().await);
    }
    Ok(Json(users))
}

#[derive(Debug, Deserialize)]
struct NewUser {
    username: String,
    password: String,
    role: Role,
}

fn validate_username(username: &str) -> AppResult<()> {
    if username.is_empty() {
        return Err(AppError::BadRequest("enter a username".into()));
    }
    if username.chars().count() > MAX_USERNAME_CHARS {
        return Err(AppError::BadRequest(format!(
            "the username can be at most {MAX_USERNAME_CHARS} characters"
        )));
    }
    if !username
        .chars()
        .all(|c| c.is_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err(AppError::BadRequest(
            "the username can only use letters, numbers, '.', '_' and '-'".into(),
        ));
    }
    Ok(())
}

fn validate_password(password: &str) -> AppResult<()> {
    let len = password.chars().count();
    if len < MIN_PASSWORD_CHARS {
        return Err(AppError::BadRequest(format!(
            "the password must be at least {MIN_PASSWORD_CHARS} characters"
        )));
    }
    if len > MAX_PASSWORD_CHARS {
        return Err(AppError::BadRequest(format!(
            "the password can be at most {MAX_PASSWORD_CHARS} characters"
        )));
    }
    Ok(())
}

async fn create_user(
    AdminUser(admin): AdminUser,
    State(pool): State<SqlitePool>,
    Json(req): Json<NewUser>,
) -> AppResult<(StatusCode, Json<User>)> {
    let username = req.username.trim();
    validate_username(username)?;
    validate_password(&req.password)?;

    let taken: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users WHERE username = ?1)")
        .bind(username)
        .fetch_one(&pool)
        .await?;
    if taken {
        return Err(AppError::Conflict(format!(
            "there is already a user named {username}"
        )));
    }

    let hash = auth::hash_password(req.password).await?;
    let row = sqlx::query_as::<_, UserRow>(
        "INSERT INTO users (username, password_hash, role) VALUES (?1, ?2, ?3)
         RETURNING id, username, role, created_at, password_hash",
    )
    .bind(username)
    .bind(hash)
    .bind(req.role)
    .fetch_one(&pool)
    .await?;
    tracing::info!(username, by = %admin.username, "created user");
    Ok((StatusCode::CREATED, Json(row.into_user().await)))
}

#[derive(Debug, Deserialize)]
struct NewPassword {
    password: String,
}

/// Sets a user's password and signs them out everywhere, except the admin's
/// own current session when they change their own password.
async fn set_password(
    AdminUser(admin): AdminUser,
    State(pool): State<SqlitePool>,
    jar: CookieJar,
    Path(id): Path<i64>,
    Json(req): Json<NewPassword>,
) -> AppResult<Json<User>> {
    validate_password(&req.password)?;
    let hash = auth::hash_password(req.password).await?;
    let row = sqlx::query_as::<_, UserRow>(
        "UPDATE users SET password_hash = ?2 WHERE id = ?1
         RETURNING id, username, role, created_at, password_hash",
    )
    .bind(id)
    .bind(hash)
    .fetch_optional(&pool)
    .await?
    .ok_or(AppError::NotFound)?;

    let current = jar
        .get(auth::COOKIE_NAME)
        .map(|c| auth::token_hash(c.value()))
        .unwrap_or_default();
    sqlx::query("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2")
        .bind(id)
        .bind(current)
        .execute(&pool)
        .await?;

    tracing::info!(username = %row.username, by = %admin.username, "changed password");
    Ok(Json(row.into_user().await))
}

async fn delete_user(
    AdminUser(admin): AdminUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<StatusCode> {
    if id == admin.id {
        return Err(AppError::BadRequest(
            "you can't delete the account you're signed in with".into(),
        ));
    }
    let row = sqlx::query_as::<_, UserRow>(select_user!("WHERE id = ?1"))
        .bind(id)
        .fetch_optional(&pool)
        .await?
        .ok_or(AppError::NotFound)?;
    // Sessions are removed by ON DELETE CASCADE. Records the user made keep
    // their username as text.
    sqlx::query("DELETE FROM users WHERE id = ?1")
        .bind(id)
        .execute(&pool)
        .await?;
    tracing::info!(username = %row.username, by = %admin.username, "deleted user");
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usernames() {
        assert!(validate_username("scorekeeper-2").is_ok());
        assert!(validate_username("j.smith_1").is_ok());
        assert!(validate_username("").is_err());
        assert!(validate_username("two words").is_err());
        assert!(validate_username(&"a".repeat(51)).is_err());
    }

    #[test]
    fn passwords() {
        assert!(validate_password("volunteer").is_ok());
        assert!(validate_password("short").is_err());
        assert!(validate_password(&"a".repeat(201)).is_err());
    }
}
