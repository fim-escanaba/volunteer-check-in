//! What roles print as on name badges ("Safety Manager" -> "Safety Mgr.").
//! Built-in defaults below; admins change any role on the Role Abbreviations
//! page, and those changes are stored in `role_abbreviations`. Everyone signed
//! in can read them, since badges are made in the browser.

use std::collections::HashMap;

use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::{AdminUser, CurrentUser};
use crate::app::error::{AppError, AppResult};
use crate::roles;

const MAX_CHARS: usize = 100;

/// Built-in abbreviations. A role written "A / B" applies to a volunteer who
/// holds both A and B, in either order.
const DEFAULTS: &[(&str, &str)] = &[
    (
        "Event Manager / Volunteer Coordinator",
        "Event/Volunteer Coordinator",
    ),
    ("FIRST Technical Advisor Assistant", "FTAA"),
    ("Pit Administration Supervisor", "Pit Admin Supervisor"),
    ("Event Operations Assistant", "Event Operations Asst."),
    ("Volunteer Room Assistant", "Volunteer Room Asst."),
    ("Control System Advisor", "Control System Advsr."),
    ("Safety Manager", "Safety Mgr."),
    ("Event Manager", "Event Coordinator"),
];

pub fn router() -> Router<SqlitePool> {
    Router::new().route("/", get(list).put(save))
}

/// Matches a role however it's written: case, spacing and the order of the
/// parts of a combined role don't matter. The frontend's `roleKey` must match.
pub fn role_key(role: &str) -> String {
    let mut parts: Vec<String> = role
        .split('/')
        .map(|p| {
            p.split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase()
        })
        .filter(|p| !p.is_empty())
        .collect();
    parts.sort();
    parts.join(" / ")
}

fn key_parts(key: &str) -> Vec<String> {
    key.split(" / ").map(str::to_owned).collect()
}

fn defaults() -> HashMap<String, &'static str> {
    DEFAULTS
        .iter()
        .map(|(role, short)| (role_key(role), *short))
        .collect()
}

#[derive(Debug, Serialize)]
struct RoleAbbreviation {
    role: String,
    /// What the role prints as; empty for its full name.
    abbreviation: String,
    /// The built-in abbreviation, if there is one.
    default_abbreviation: Option<String>,
    /// Set by an admin rather than the default.
    customized: bool,
    volunteer_count: i64,
}

/// Every role on the active list or with an abbreviation, A-Z.
async fn list(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<Vec<RoleAbbreviation>>> {
    let saved: Vec<(String, String, String)> =
        sqlx::query_as("SELECT role_key, role, abbreviation FROM role_abbreviations")
            .fetch_all(&pool)
            .await?;
    let saved_by_key: HashMap<&str, &str> = saved
        .iter()
        .map(|(k, _, a)| (k.as_str(), a.as_str()))
        .collect();
    let defaults = defaults();

    let role_lists = roles::active_role_lists(&pool).await?;
    let extra = DEFAULTS
        .iter()
        .map(|(role, _)| (*role).to_owned())
        .chain(saved.iter().map(|(_, role, _)| role.clone()));
    let rows = roles::collect_roles(&role_lists, extra, role_key, key_parts);

    let mut result: Vec<RoleAbbreviation> = rows
        .into_iter()
        .map(|(key, row)| {
            let default = defaults.get(&key).map(|s| (*s).to_owned());
            let saved = saved_by_key.get(key.as_str()).map(|s| (*s).to_owned());
            RoleAbbreviation {
                role: row.role,
                customized: saved.is_some(),
                abbreviation: saved.or_else(|| default.clone()).unwrap_or_default(),
                default_abbreviation: default,
                volunteer_count: row.volunteer_count,
            }
        })
        .collect();
    result.sort_by_key(|r| r.role.to_lowercase());
    Ok(Json(result))
}

#[derive(Debug, Deserialize)]
struct SaveRequest {
    role: String,
    /// What the role prints as ("" for its full name), or null to go back to
    /// the default.
    abbreviation: Option<String>,
}

async fn save(
    AdminUser(admin): AdminUser,
    State(pool): State<SqlitePool>,
    Json(req): Json<SaveRequest>,
) -> AppResult<()> {
    let role = req.role.trim();
    let key = role_key(role);
    if key.is_empty() {
        return Err(AppError::BadRequest("the role is empty".into()));
    }
    match req.abbreviation.as_deref().map(str::trim) {
        None => {
            sqlx::query("DELETE FROM role_abbreviations WHERE role_key = ?1")
                .bind(&key)
                .execute(&pool)
                .await?;
        }
        Some(abbreviation) => {
            if abbreviation.chars().count() > MAX_CHARS {
                return Err(AppError::BadRequest(format!(
                    "abbreviations can be at most {MAX_CHARS} characters"
                )));
            }
            sqlx::query(
                "INSERT INTO role_abbreviations (role_key, role, abbreviation, updated_by)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT (role_key) DO UPDATE
                 SET abbreviation = excluded.abbreviation, updated_by = excluded.updated_by,
                     updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
            )
            .bind(&key)
            .bind(role)
            .bind(abbreviation)
            .bind(&admin.username)
            .execute(&pool)
            .await?;
        }
    }
    tracing::info!(role, abbreviation = ?req.abbreviation, by = %admin.username, "role abbreviation saved");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::role_key;

    #[test]
    fn keys_ignore_case_spacing_and_order() {
        assert_eq!(role_key("Safety  Manager"), "safety manager");
        assert_eq!(role_key(" SAFETY manager "), "safety manager");
        assert_eq!(
            role_key("Volunteer Coordinator/Event Manager"),
            role_key("Event Manager / Volunteer Coordinator")
        );
        assert_eq!(role_key(""), "");
    }
}
