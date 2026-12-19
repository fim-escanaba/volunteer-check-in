//! Radios handed out at the check-in desk: which radio each volunteer has,
//! and when it came back. Every checkout is kept in `radio_checkouts`.

use axum::extract::{Path, State};
use axum::routing::{post, put};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::CurrentUser;
use crate::app::error::{AppError, AppResult};
use crate::volunteers::api::{Volunteer, fetch_volunteer};

const MAX_RADIO_NUMBER_CHARS: usize = 20;

pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/volunteers/{id}/radio-checkout", post(check_out))
        .route("/volunteers/{id}/radio-checkout/return", put(return_radio))
}

/// A volunteer's latest radio checkout.
#[derive(Debug, Serialize)]
pub struct RadioCheckout {
    /// The number on the radio.
    pub radio_number: String,
    pub checked_out_at: String,
    pub checked_out_by: String,
    /// Null while the radio is still out.
    pub returned_at: Option<String>,
    pub returned_by: Option<String>,
}

/// The radio number as typed, trimmed, or why it can't be used.
fn clean_radio_number(number: &str) -> AppResult<&str> {
    let number = number.trim();
    if number.is_empty() {
        return Err(AppError::BadRequest("enter the radio's number".into()));
    }
    if number.chars().count() > MAX_RADIO_NUMBER_CHARS {
        return Err(AppError::BadRequest(format!(
            "the radio number can be at most {MAX_RADIO_NUMBER_CHARS} characters"
        )));
    }
    Ok(number)
}

#[derive(Debug, Deserialize)]
struct CheckOutRequest {
    radio_number: String,
}

/// Hands a radio to a volunteer. Any volunteer can have one, not only those
/// whose role gets a radio.
async fn check_out(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
    Json(req): Json<CheckOutRequest>,
) -> AppResult<Json<Volunteer>> {
    let number = clean_radio_number(&req.radio_number)?;
    let volunteer = fetch_volunteer(&pool, id).await?;
    if let Some(out) = volunteer
        .radio_checkout
        .as_ref()
        .filter(|c| c.returned_at.is_none())
    {
        return Err(AppError::Conflict(format!(
            "{} {} already has radio {}",
            volunteer.first_name, volunteer.last_name, out.radio_number
        )));
    }
    let holder: Option<(String, String)> = sqlx::query_as(
        "SELECT v.first_name, v.last_name
         FROM radio_checkouts rc JOIN volunteers v ON v.id = rc.volunteer_id
         WHERE rc.radio_number = ?1 COLLATE NOCASE AND rc.returned_at IS NULL",
    )
    .bind(number)
    .fetch_optional(&pool)
    .await?;
    if let Some((first, last)) = holder {
        return Err(AppError::Conflict(format!(
            "radio {number} is already out to {first} {last}"
        )));
    }

    sqlx::query(
        "INSERT INTO radio_checkouts (volunteer_id, radio_number, checked_out_by)
         VALUES (?1, ?2, ?3)",
    )
    .bind(id)
    .bind(number)
    .bind(&user.username)
    .execute(&pool)
    .await
    .map_err(|e| match e {
        // Someone else checked out the same radio or volunteer at the same moment.
        sqlx::Error::Database(db) if db.is_unique_violation() => AppError::Conflict(
            "that radio or volunteer was just checked out; refresh the page".into(),
        ),
        e => e.into(),
    })?;
    tracing::info!(volunteer_id = id, radio = number, by = %user.username, "radio checked out");
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

/// Marks the volunteer's radio as returned.
async fn return_radio(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
) -> AppResult<Json<Volunteer>> {
    let result = sqlx::query(
        "UPDATE radio_checkouts
         SET returned_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), returned_by = ?2
         WHERE volunteer_id = ?1 AND returned_at IS NULL",
    )
    .bind(id)
    .bind(&user.username)
    .execute(&pool)
    .await?;
    if result.rows_affected() == 0 {
        // Unknown volunteer (404), or one without a radio out.
        fetch_volunteer(&pool, id).await?;
        return Err(AppError::BadRequest(
            "this volunteer doesn't have a radio out".into(),
        ));
    }
    tracing::info!(volunteer_id = id, by = %user.username, "radio returned");
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

#[cfg(test)]
mod tests {
    use super::clean_radio_number;

    #[test]
    fn radio_numbers() {
        assert_eq!(clean_radio_number(" 12 ").unwrap(), "12");
        assert_eq!(clean_radio_number("A-7").unwrap(), "A-7");
        assert!(clean_radio_number("   ").is_err());
        assert!(clean_radio_number(&"9".repeat(21)).is_err());
    }
}
