//! Which volunteer roles get a radio, and on which channel. Built-in defaults
//! below; admins change any role on the Radio Allocation page, and those
//! changes are stored in `radio_roles`.

use std::collections::HashMap;

use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::AdminUser;
use crate::app::error::{AppError, AppResult};
use crate::roles;

const MAX_CHANNEL: u8 = 99;

/// Default (channel, role names). From the MIESC Radio Allocation & Channel
/// Assignment sheet, plus Event Manager, Pit Administration and Queuer; only
/// these roles get a radio unless an admin changes it. Each role is listed with the names it may have in the
/// volunteer export. Matching ignores case, spacing and punctuation but is
/// otherwise exact, so "Robot Inspector" does not match "Lead Robot Inspector".
const RADIO_ROLES: &[(u8, &[&str])] = &[
    (1, &["Event Coordinator", "Event Manager"]),
    (1, &["Volunteer Coordinator"]),
    (
        1,
        &[
            "Event Assistant/Co-Coordinator",
            "Event Assistant",
            "Co-Coordinator",
            "Event Co-Coordinator",
        ],
    ),
    (
        1,
        &[
            "Pit Administration Supervisor",
            "Pit Admin Supervisor",
            "Pit Administration",
            "Pit Admin",
        ],
    ),
    (1, &["Judge Advisor Assistant"]),
    (
        1,
        &[
            "A/V Attendant",
            "Audio/Visual Attendant",
            "Audio Visual Attendant",
        ],
    ),
    (1, &["First Aid/EMT", "First Aid", "EMT"]),
    (2, &["Pit Queuing", "Pit Queuer", "Queuer"]),
    (2, &["Lead Queuer"]),
    (3, &["FIRST Technical Advisor", "FTA"]),
    (
        3,
        &[
            "FIRST Technical Advisor Assistant",
            "FIRST Technical Advisors Assistant",
            "FTAA",
        ],
    ),
    (3, &["Scorekeeper"]),
    (
        3,
        &["Control System Advisor", "Control Systems Advisor", "CSA"],
    ),
    (3, &["Lead Robot Inspector", "LRI"]),
];

fn normalize(role: &str) -> String {
    role.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The default channel for one role (already normalized), if it gets a radio.
fn default_channel(key: &str) -> Option<u8> {
    RADIO_ROLES
        .iter()
        .find(|(_, names)| names.iter().any(|n| normalize(n) == key))
        .map(|(channel, _)| *channel)
}

/// The defaults with an admin's changes on top.
#[derive(Debug, Default)]
pub struct RadioRules {
    /// Normalized role -> channel, or None for no radio.
    changes: HashMap<String, Option<u8>>,
}

impl RadioRules {
    pub async fn load(pool: &SqlitePool) -> AppResult<Self> {
        let rows: Vec<(String, Option<i64>)> =
            sqlx::query_as("SELECT role_key, channel FROM radio_roles")
                .fetch_all(pool)
                .await?;
        Ok(RadioRules {
            changes: rows
                .into_iter()
                .map(|(key, channel)| (key, channel.and_then(|c| u8::try_from(c).ok())))
                .collect(),
        })
    }

    fn role_channel(&self, key: &str) -> Option<u8> {
        match self.changes.get(key) {
            Some(changed) => *changed,
            None => default_channel(key),
        }
    }

    /// The radio channel for a volunteer whose roles (comma-separated when
    /// they hold several) include a radio role, or None if they don't need a
    /// radio. With several radio roles, the lowest channel wins.
    pub fn channel(&self, roles: Option<&str>) -> Option<u8> {
        roles?
            .split(',')
            .filter_map(|r| self.role_channel(&normalize(r)))
            .min()
    }
}

pub fn router() -> Router<SqlitePool> {
    Router::new().route("/", get(list).put(save))
}

#[derive(Debug, Serialize)]
struct RadioRole {
    role: String,
    /// The channel, or null for no radio.
    channel: Option<u8>,
    default_channel: Option<u8>,
    /// Set by an admin rather than the default.
    customized: bool,
    volunteer_count: i64,
}

/// Every role on the active list or with radio settings, A-Z.
async fn list(
    _admin: AdminUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<Vec<RadioRole>>> {
    let rules = RadioRules::load(&pool).await?;
    let saved: Vec<String> = sqlx::query_scalar("SELECT role FROM radio_roles")
        .fetch_all(&pool)
        .await?;
    let role_lists = roles::active_role_lists(&pool).await?;
    // Each default group by its first name; other spellings only if on the list.
    let extra = RADIO_ROLES
        .iter()
        .map(|(_, names)| names[0].to_owned())
        .chain(saved);
    let rows = roles::collect_roles(&role_lists, extra, normalize, |k| vec![k.to_owned()]);

    let mut result: Vec<RadioRole> = rows
        .into_iter()
        .map(|(key, row)| RadioRole {
            role: row.role,
            channel: rules.role_channel(&key),
            default_channel: default_channel(&key),
            customized: rules.changes.contains_key(&key),
            volunteer_count: row.volunteer_count,
        })
        .collect();
    result.sort_by_key(|r| r.role.to_lowercase());
    Ok(Json(result))
}

#[derive(Debug, Deserialize)]
struct SaveRequest {
    role: String,
    /// The channel, or null for no radio. Ignored with `reset`.
    channel: Option<u8>,
    /// Go back to the default for this role.
    #[serde(default)]
    reset: bool,
}

async fn save(
    AdminUser(admin): AdminUser,
    State(pool): State<SqlitePool>,
    Json(req): Json<SaveRequest>,
) -> AppResult<()> {
    let role = req.role.trim();
    let key = normalize(role);
    if key.is_empty() {
        return Err(AppError::BadRequest("the role is empty".into()));
    }
    if req.reset {
        sqlx::query("DELETE FROM radio_roles WHERE role_key = ?1")
            .bind(&key)
            .execute(&pool)
            .await?;
    } else {
        if req.channel.is_some_and(|c| c == 0 || c > MAX_CHANNEL) {
            return Err(AppError::BadRequest(format!(
                "the channel must be from 1 to {MAX_CHANNEL}"
            )));
        }
        sqlx::query(
            "INSERT INTO radio_roles (role_key, role, channel, updated_by) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (role_key) DO UPDATE
             SET channel = excluded.channel, updated_by = excluded.updated_by,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
        )
        .bind(&key)
        .bind(role)
        .bind(req.channel)
        .bind(&admin.username)
        .execute(&pool)
        .await?;
    }
    tracing::info!(role, channel = ?req.channel, reset = req.reset, by = %admin.username, "radio role saved");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::RadioRules;

    fn radio_channel(roles: Option<&str>) -> Option<u8> {
        RadioRules::default().channel(roles)
    }

    #[test]
    fn radio_roles() {
        assert_eq!(radio_channel(Some("Volunteer Coordinator")), Some(1));
        assert_eq!(radio_channel(Some("Lead Queuer")), Some(2));
        assert_eq!(radio_channel(Some("Control System Advisor")), Some(3));
        assert_eq!(radio_channel(Some("FIRST Technical Advisor")), Some(3));
        assert_eq!(radio_channel(Some("A/V Attendant")), Some(1));
        assert_eq!(
            radio_channel(Some("Scorekeeper, Judge Advisor Assistant")),
            Some(1)
        );
        assert_eq!(radio_channel(Some("Queuer")), Some(2));
        assert_eq!(radio_channel(Some("Pit Administration")), Some(1));
        assert_eq!(radio_channel(Some("Event Manager")), Some(1));
    }

    #[test]
    fn other_roles_get_no_radio() {
        assert_eq!(radio_channel(None), None);
        assert_eq!(radio_channel(Some("Robot Inspector")), None);
        assert_eq!(radio_channel(Some("Judge Advisor")), None);
        assert_eq!(radio_channel(Some("Field Reset, Referee")), None);
    }

    #[test]
    fn changes_override_defaults() {
        let mut rules = RadioRules::default();
        rules.changes.insert("judgeadvisor".into(), Some(4));
        rules.changes.insert("scorekeeper".into(), None);
        assert_eq!(rules.channel(Some("Judge Advisor")), Some(4));
        assert_eq!(rules.channel(Some("Scorekeeper")), None);
        // Other roles keep their defaults, and the lowest channel still wins.
        assert_eq!(rules.channel(Some("Scorekeeper, Lead Queuer")), Some(2));
        assert_eq!(
            rules.channel(Some("Judge Advisor, Volunteer Coordinator")),
            Some(1)
        );
    }
}
