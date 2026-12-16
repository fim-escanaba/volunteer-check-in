//! Username/password sign-in with server-side sessions.
//!
//! A successful login sets an HttpOnly `vci_session` cookie holding a random
//! token; the database stores only its SHA-256 hash. Handlers require a
//! signed-in user by taking a [`CurrentUser`] (any role) or [`AdminUser`]
//! argument.

use argon2::Argon2;
use argon2::password_hash::phc::PasswordHash;
use argon2::password_hash::{PasswordHasher, PasswordVerifier};
use axum::extract::{FromRef, FromRequestParts, State};
use axum::http::request::Parts;
use axum::routing::{get, post};
use axum::{Json, Router};
use axum_extra::extract::CookieJar;
use axum_extra::extract::cookie::{Cookie, SameSite};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;

use crate::app::error::{AppError, AppResult};

pub(crate) const COOKIE_NAME: &str = "vci_session";
/// Check-in stations stay signed in for the length of an event.
const SESSION_DAYS: i64 = 7;

/// Accounts created on first start, when the users table is empty.
pub(crate) const DEFAULT_USERS: &[(&str, &str, Role)] = &[
    ("volunteer", "volunteer", Role::Volunteer),
    ("admin", "Admin123!", Role::Admin),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "lowercase")]
#[sqlx(rename_all = "lowercase")]
pub enum Role {
    Admin,
    Volunteer,
}

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct CurrentUser {
    pub id: i64,
    pub username: String,
    pub role: Role,
}

/// A signed-in user with the admin role.
#[derive(Debug, Clone)]
pub struct AdminUser(pub CurrentUser);

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/me", get(me))
}

pub async fn seed_default_users(pool: &SqlitePool) -> anyhow::Result<()> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
        .fetch_one(pool)
        .await?;
    if count > 0 {
        return Ok(());
    }
    for &(username, password, role) in DEFAULT_USERS {
        let hash = hash_password(password.to_owned()).await?;
        sqlx::query("INSERT INTO users (username, password_hash, role) VALUES (?1, ?2, ?3)")
            .bind(username)
            .bind(hash)
            .bind(role)
            .execute(pool)
            .await?;
        tracing::info!(username, "created default user");
    }
    Ok(())
}

pub(crate) async fn hash_password(password: String) -> anyhow::Result<String> {
    tokio::task::spawn_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes())
            .map(|h| h.to_string())
            .map_err(|e| anyhow::anyhow!("hashing password: {e}"))
    })
    .await?
}

pub(crate) async fn verify_password(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&hash)
            .map(|parsed| {
                Argon2::default()
                    .verify_password(password.as_bytes(), &parsed)
                    .is_ok()
            })
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

pub(crate) fn token_hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

fn new_token() -> anyhow::Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| anyhow::anyhow!("generating session token: {e}"))?;
    Ok(hex::encode(bytes))
}

#[derive(Debug, Deserialize)]
struct LoginRequest {
    username: String,
    password: String,
}

#[derive(sqlx::FromRow)]
struct UserRow {
    id: i64,
    username: String,
    role: Role,
    password_hash: String,
}

async fn login(
    State(pool): State<SqlitePool>,
    jar: CookieJar,
    Json(req): Json<LoginRequest>,
) -> AppResult<(CookieJar, Json<CurrentUser>)> {
    let user = sqlx::query_as::<_, UserRow>(
        "SELECT id, username, role, password_hash FROM users WHERE username = ?1",
    )
    .bind(req.username.trim())
    .fetch_optional(&pool)
    .await?;

    // Verify against a dummy hash when the user doesn't exist, so the response
    // time doesn't reveal which usernames are valid.
    let (user, hash) = match user {
        Some(u) => {
            let hash = u.password_hash.clone();
            (Some(u), hash)
        }
        None => (None, DUMMY_HASH.to_owned()),
    };
    let valid = verify_password(req.password, hash).await;
    let user = match (user, valid) {
        (Some(u), true) => u,
        _ => {
            return Err(AppError::Unauthorized(
                "incorrect username or password".into(),
            ));
        }
    };

    let token = new_token()?;
    sqlx::query(
        "INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?3))",
    )
    .bind(token_hash(&token))
    .bind(user.id)
    .bind(format!("+{SESSION_DAYS} days"))
    .execute(&pool)
    .await?;
    // Opportunistic cleanup of expired sessions.
    sqlx::query("DELETE FROM sessions WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now')")
        .execute(&pool)
        .await?;

    tracing::info!(username = %user.username, "signed in");
    let cookie = Cookie::build((COOKIE_NAME, token))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Strict)
        .max_age(time_days(SESSION_DAYS))
        .build();
    Ok((
        jar.add(cookie),
        Json(CurrentUser {
            id: user.id,
            username: user.username,
            role: user.role,
        }),
    ))
}

fn time_days(days: i64) -> time::Duration {
    time::Duration::days(days)
}

/// Argon2id hash of a random password, used only to equalize login timing.
const DUMMY_HASH: &str = "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$J3aGqb6mQ0rOjVvZ5mF3cE0xqW2Zb6y0nW9QkzD7G1k";

async fn logout(State(pool): State<SqlitePool>, jar: CookieJar) -> AppResult<CookieJar> {
    if let Some(cookie) = jar.get(COOKIE_NAME) {
        sqlx::query("DELETE FROM sessions WHERE token_hash = ?1")
            .bind(token_hash(cookie.value()))
            .execute(&pool)
            .await?;
    }
    Ok(jar.remove(Cookie::build(COOKIE_NAME).path("/")))
}

async fn me(user: CurrentUser) -> Json<CurrentUser> {
    Json(user)
}

impl<S> FromRequestParts<S> for CurrentUser
where
    SqlitePool: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar
            .get(COOKIE_NAME)
            .ok_or_else(|| AppError::Unauthorized("not signed in".into()))?;
        let pool = SqlitePool::from_ref(state);
        sqlx::query_as::<_, CurrentUser>(
            "SELECT u.id, u.username, u.role
             FROM sessions s JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?1
               AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
        )
        .bind(token_hash(token.value()))
        .fetch_optional(&pool)
        .await?
        .ok_or_else(|| AppError::Unauthorized("session expired; sign in again".into()))
    }
}

impl<S> FromRequestParts<S> for AdminUser
where
    SqlitePool: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let user = CurrentUser::from_request_parts(parts, state).await?;
        if user.role != Role::Admin {
            return Err(AppError::Forbidden);
        }
        Ok(AdminUser(user))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn password_round_trip() {
        let hash = hash_password("Admin123!".into()).await.unwrap();
        assert!(verify_password("Admin123!".into(), hash.clone()).await);
        assert!(!verify_password("admin123!".into(), hash).await);
    }

    #[tokio::test]
    async fn dummy_hash_parses_and_rejects() {
        assert!(PasswordHash::new(DUMMY_HASH).is_ok());
        assert!(!verify_password("volunteer".into(), DUMMY_HASH.into()).await);
    }

    #[test]
    fn tokens_are_unique_and_hashed() {
        let a = new_token().unwrap();
        let b = new_token().unwrap();
        assert_ne!(a, b);
        assert_eq!(a.len(), 64);
        assert_ne!(token_hash(&a), a);
    }
}
