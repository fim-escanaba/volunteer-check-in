//! Roles held by volunteers on the active list, for the admin pages that set
//! rules per role (badge abbreviations, radios).

pub mod abbreviations;
pub mod radio;

use std::collections::BTreeMap;

use sqlx::SqlitePool;

use crate::app::error::AppResult;

/// Each volunteer's roles on the active list, split from "Referee, Field Reset".
pub async fn active_role_lists(pool: &SqlitePool) -> AppResult<Vec<Vec<String>>> {
    let rows: Vec<Option<String>> = sqlx::query_scalar(
        "SELECT role FROM volunteers WHERE list_id = (SELECT MAX(id) FROM volunteer_lists)",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|roles| {
            roles
                .unwrap_or_default()
                .split(',')
                .map(str::trim)
                .filter(|r| !r.is_empty())
                .map(str::to_owned)
                .collect()
        })
        .collect())
}

/// One row of a per-role settings page.
pub struct RoleRow {
    /// Display name: as first seen on the list, or as in the defaults.
    pub role: String,
    /// Volunteers on the active list who hold every part of this role.
    pub volunteer_count: i64,
}

/// Every role to list, keyed by `key` so spellings of the same role appear
/// once: roles on the active list first, then `extra` (defaults and saved
/// settings). `parts` splits a key into the single roles it may be made of,
/// so a combined role counts the volunteers who hold all of them.
pub fn collect_roles(
    role_lists: &[Vec<String>],
    extra: impl IntoIterator<Item = String>,
    key: impl Fn(&str) -> String,
    parts: impl Fn(&str) -> Vec<String>,
) -> BTreeMap<String, RoleRow> {
    let mut rows: BTreeMap<String, RoleRow> = BTreeMap::new();
    for role in role_lists.iter().flatten().cloned().chain(extra) {
        rows.entry(key(&role)).or_insert(RoleRow {
            role,
            volunteer_count: 0,
        });
    }
    let held: Vec<Vec<String>> = role_lists
        .iter()
        .map(|roles| roles.iter().map(|r| key(r)).collect())
        .collect();
    for (k, row) in rows.iter_mut() {
        let needed = parts(k);
        row.volunteer_count = held
            .iter()
            .filter(|roles| roles.contains(k) || needed.iter().all(|p| roles.contains(p)))
            .count() as i64;
    }
    rows
}
