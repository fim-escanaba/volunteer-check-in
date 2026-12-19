use axum::extract::{DefaultBodyLimit, Multipart, Path, State};
use axum::routing::{get, put};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::accounts::auth::{AdminUser, CurrentUser};
use crate::app::error::{AppError, AppResult};
use crate::roles::radio::RadioRules;
use crate::volunteers::import::{self, RowError, Weekday};
use crate::volunteers::radio_checkout::{self, RadioCheckout};
use crate::volunteers::{coi, hats};

const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;
const MAX_NOTE_CHARS: usize = 2000;

/// The volunteer list and the check-in desk's changes to it.
pub fn router() -> Router<SqlitePool> {
    Router::new()
        .route("/volunteers", get(list_volunteers))
        .route("/volunteers/{id}/notes", put(update_notes))
        .route("/volunteers/{id}/coi", put(update_coi))
        .route("/volunteers/badge-printed", put(set_badges_printed))
        .merge(radio_checkout::router())
        .route(
            "/volunteers/{id}/days/{day}/check-in",
            put(set_day_check_in),
        )
        .route(
            "/volunteer-lists",
            get(list_volunteer_lists)
                .post(upload_volunteer_list)
                .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES)),
        )
}

// ---------------------------------------------------------------------------
// Volunteers on the active list
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize)]
pub struct Volunteer {
    pub id: i64,
    pub first_name: String,
    pub last_name: String,
    pub pronouns: Option<String>,
    pub role: Option<String>,
    pub shirt_size: Option<String>,
    pub notes: Option<String>,
    /// Day codes, e.g. ["thu", "sat"].
    pub scheduled_days: Vec<String>,
    /// Day codes the volunteer has been checked in for.
    pub checked_in_days: Vec<String>,
    /// One of the volunteer's roles requires a conflict of interest form.
    pub needs_coi: bool,
    /// The COI form has been marked as received.
    pub coi_confirmed: bool,
    pub years_of_service: Option<i64>,
    /// Radio channel, if one of the volunteer's roles gets a radio.
    pub radio_channel: Option<u8>,
    /// When the name badge was marked as printed, if it has been.
    pub badge_printed_at: Option<String>,
    /// The volunteer's latest radio checkout, returned or not.
    pub radio_checkout: Option<RadioCheckout>,
}

#[derive(sqlx::FromRow)]
struct VolunteerRow {
    id: i64,
    first_name: String,
    last_name: String,
    pronouns: Option<String>,
    role: Option<String>,
    shirt_size: Option<String>,
    notes: Option<String>,
    scheduled_days: String,
    checked_in_days: Option<String>,
    coi_confirmed_at: Option<String>,
    years_of_service: Option<i64>,
    badge_printed_at: Option<String>,
    radio_number: Option<String>,
    radio_checked_out_at: Option<String>,
    radio_checked_out_by: Option<String>,
    radio_returned_at: Option<String>,
    radio_returned_by: Option<String>,
}

impl Volunteer {
    fn from_row(r: VolunteerRow, radio: &RadioRules) -> Self {
        let radio_checkout = match (
            r.radio_number,
            r.radio_checked_out_at,
            r.radio_checked_out_by,
        ) {
            (Some(radio_number), Some(checked_out_at), Some(checked_out_by)) => {
                Some(RadioCheckout {
                    radio_number,
                    checked_out_at,
                    checked_out_by,
                    returned_at: r.radio_returned_at,
                    returned_by: r.radio_returned_by,
                })
            }
            _ => None,
        };
        Volunteer {
            radio_checkout,
            needs_coi: coi::needs_coi(r.role.as_deref()),
            coi_confirmed: r.coi_confirmed_at.is_some(),
            radio_channel: radio.channel(r.role.as_deref()),
            years_of_service: r.years_of_service,
            badge_printed_at: r.badge_printed_at,
            id: r.id,
            first_name: r.first_name,
            last_name: r.last_name,
            pronouns: r.pronouns,
            role: r.role,
            shirt_size: r.shirt_size,
            notes: r.notes,
            scheduled_days: split_codes(&r.scheduled_days),
            checked_in_days: split_codes(r.checked_in_days.as_deref().unwrap_or("")),
        }
    }
}

/// "thu,sat" -> ["thu", "sat"]
fn split_codes(codes: &str) -> Vec<String> {
    codes
        .split(',')
        .filter(|d| !d.is_empty())
        .map(str::to_owned)
        .collect()
}

macro_rules! select_volunteer {
    () => {
        "SELECT v.id, v.first_name, v.last_name, v.pronouns, v.role, v.shirt_size, v.notes,
                v.scheduled_days, v.coi_confirmed_at, v.years_of_service, v.badge_printed_at,
                (SELECT GROUP_CONCAT(d.day) FROM day_check_ins d WHERE d.volunteer_id = v.id)
                    AS checked_in_days,
                rc.radio_number, rc.checked_out_at AS radio_checked_out_at,
                rc.checked_out_by AS radio_checked_out_by, rc.returned_at AS radio_returned_at,
                rc.returned_by AS radio_returned_by
         FROM volunteers v
         LEFT JOIN radio_checkouts rc
             ON rc.id = (SELECT MAX(id) FROM radio_checkouts WHERE volunteer_id = v.id) "
    };
}

macro_rules! active_list_id {
    () => {
        "(SELECT MAX(id) FROM volunteer_lists)"
    };
}

macro_rules! select_list {
    () => {
        concat!(
            "SELECT id, filename, uploaded_at, uploaded_by, volunteer_count, issue_count,
                    id = ",
            active_list_id!(),
            " AS active
             FROM volunteer_lists "
        )
    };
}

#[derive(Debug, Serialize)]
struct ActiveVolunteers {
    /// The active list, or null if no list has been uploaded yet.
    list: Option<VolunteerList>,
    volunteers: Vec<Volunteer>,
}

async fn list_volunteers(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<ActiveVolunteers>> {
    let list = sqlx::query_as::<_, VolunteerList>(concat!(
        select_list!(),
        "WHERE id = ",
        active_list_id!()
    ))
    .fetch_optional(&pool)
    .await?;
    let volunteers = sqlx::query_as::<_, VolunteerRow>(concat!(
        select_volunteer!(),
        "WHERE v.list_id = ",
        active_list_id!(),
        " ORDER BY v.last_name COLLATE NOCASE, v.first_name COLLATE NOCASE"
    ))
    .fetch_all(&pool)
    .await?;
    Ok(Json(ActiveVolunteers {
        list,
        volunteers: {
            let radio = RadioRules::load(&pool).await?;
            volunteers
                .into_iter()
                .map(|r| Volunteer::from_row(r, &radio))
                .collect()
        },
    }))
}

pub(super) async fn fetch_volunteer(pool: &SqlitePool, id: i64) -> AppResult<Volunteer> {
    let radio = RadioRules::load(pool).await?;
    sqlx::query_as::<_, VolunteerRow>(concat!(select_volunteer!(), "WHERE v.id = ?1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .map(|r| Volunteer::from_row(r, &radio))
        .ok_or(AppError::NotFound)
}

#[derive(Debug, Deserialize)]
struct NotesRequest {
    notes: String,
}

async fn update_notes(
    _user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
    Json(req): Json<NotesRequest>,
) -> AppResult<Json<Volunteer>> {
    let notes = req.notes.trim();
    if notes.chars().count() > MAX_NOTE_CHARS {
        return Err(AppError::BadRequest(format!(
            "notes can be at most {MAX_NOTE_CHARS} characters"
        )));
    }
    let result = sqlx::query(
        "UPDATE volunteers
         SET notes = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ?1",
    )
    .bind(id)
    .bind((!notes.is_empty()).then_some(notes))
    .execute(&pool)
    .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

#[derive(Debug, Deserialize)]
struct CoiRequest {
    confirmed: bool,
}

async fn update_coi(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path(id): Path<i64>,
    Json(req): Json<CoiRequest>,
) -> AppResult<Json<Volunteer>> {
    let volunteer = fetch_volunteer(&pool, id).await?;
    if !volunteer.needs_coi {
        return Err(AppError::BadRequest(
            "this volunteer's role does not need a COI form".into(),
        ));
    }
    sqlx::query(
        "UPDATE volunteers
         SET coi_confirmed_at = CASE WHEN ?2 THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END,
             coi_confirmed_by = CASE WHEN ?2 THEN ?3 END,
             updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ?1",
    )
    .bind(id)
    .bind(req.confirmed)
    .bind(&user.username)
    .execute(&pool)
    .await?;
    tracing::info!(volunteer_id = id, confirmed = req.confirmed, by = %user.username, "COI updated");
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

#[derive(Debug, Deserialize)]
struct BadgesPrintedRequest {
    ids: Vec<i64>,
    printed: bool,
}

/// Marks volunteers' name badges as printed, or as not printed (to print again).
/// Returns those volunteers; unknown ids are skipped.
async fn set_badges_printed(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Json(req): Json<BadgesPrintedRequest>,
) -> AppResult<Json<Vec<Volunteer>>> {
    let mut tx = pool.begin().await?;
    for &id in &req.ids {
        sqlx::query(
            "UPDATE volunteers
             SET badge_printed_at = CASE WHEN ?2 THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END,
                 badge_printed_by = CASE WHEN ?2 THEN ?3 END
             WHERE id = ?1",
        )
        .bind(id)
        .bind(req.printed)
        .bind(&user.username)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    tracing::info!(count = req.ids.len(), printed = req.printed, by = %user.username, "badges marked");

    let mut volunteers = Vec::with_capacity(req.ids.len());
    for &id in &req.ids {
        match fetch_volunteer(&pool, id).await {
            Ok(v) => volunteers.push(v),
            Err(AppError::NotFound) => {}
            Err(e) => return Err(e),
        }
    }
    Ok(Json(volunteers))
}

#[derive(Debug, Deserialize)]
struct DayCheckInRequest {
    checked_in: bool,
}

/// Checks a volunteer in for one scheduled day, or undoes it.
async fn set_day_check_in(
    user: CurrentUser,
    State(pool): State<SqlitePool>,
    Path((id, day)): Path<(i64, String)>,
    Json(req): Json<DayCheckInRequest>,
) -> AppResult<Json<Volunteer>> {
    let day = Weekday::parse(&day)
        .filter(|d| d.code() == day)
        .ok_or_else(|| AppError::BadRequest(format!("unknown day '{day}'")))?;
    let volunteer = fetch_volunteer(&pool, id).await?;
    if req.checked_in {
        if !volunteer.scheduled_days.iter().any(|d| d == day.code()) {
            return Err(AppError::BadRequest(
                "this volunteer is not scheduled that day".into(),
            ));
        }
        sqlx::query(
            "INSERT INTO day_check_ins (volunteer_id, day, checked_in_by) VALUES (?1, ?2, ?3)
             ON CONFLICT (volunteer_id, day) DO NOTHING",
        )
        .bind(id)
        .bind(day.code())
        .bind(&user.username)
        .execute(&pool)
        .await?;
    } else {
        sqlx::query("DELETE FROM day_check_ins WHERE volunteer_id = ?1 AND day = ?2")
            .bind(id)
            .bind(day.code())
            .execute(&pool)
            .await?;
    }
    tracing::info!(
        volunteer_id = id,
        day = day.code(),
        checked_in = req.checked_in,
        by = %user.username,
        "day check-in updated"
    );
    Ok(Json(fetch_volunteer(&pool, id).await?))
}

// ---------------------------------------------------------------------------
// Volunteer lists (admin)
// ---------------------------------------------------------------------------

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct VolunteerList {
    id: i64,
    filename: String,
    uploaded_at: String,
    uploaded_by: String,
    volunteer_count: i64,
    issue_count: i64,
    active: bool,
}

async fn list_volunteer_lists(
    _admin: AdminUser,
    State(pool): State<SqlitePool>,
) -> AppResult<Json<Vec<VolunteerList>>> {
    let lists = sqlx::query_as::<_, VolunteerList>(concat!(select_list!(), "ORDER BY id DESC"))
        .fetch_all(&pool)
        .await?;
    Ok(Json(lists))
}

#[derive(Debug, Serialize)]
struct UploadSummary {
    list: VolunteerList,
    /// Volunteers new to the system.
    created: usize,
    /// Volunteers matched to someone from an earlier list (notes are kept).
    updated: usize,
    /// Rows skipped, or imported with a warning.
    issues: Vec<RowError>,
}

async fn upload_volunteer_list(
    AdminUser(admin): AdminUser,
    State(pool): State<SqlitePool>,
    mut multipart: Multipart,
) -> AppResult<Json<UploadSummary>> {
    let mut upload = None;
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|e| AppError::BadRequest(e.to_string()))?
    {
        if field.name() == Some("file") {
            let filename = field.file_name().unwrap_or("upload").to_owned();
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

    let parse_name = filename.clone();
    let parsed = tokio::task::spawn_blocking(move || import::parse(&parse_name, &bytes))
        .await
        .map_err(anyhow::Error::from)?
        .map_err(|e| AppError::BadRequest(e.to_string()))?;
    if parsed.volunteers.is_empty() {
        return Err(AppError::BadRequest(
            "no volunteers found in the file; the active list was not changed".into(),
        ));
    }

    // All-or-nothing: a failure part way through leaves the active list untouched.
    let mut tx = pool.begin().await?;
    let list_id: i64 = sqlx::query_scalar(
        "INSERT INTO volunteer_lists (filename, uploaded_by, volunteer_count, issue_count)
         VALUES (?1, ?2, ?3, ?4) RETURNING id",
    )
    .bind(&filename)
    .bind(&admin.username)
    .bind(parsed.volunteers.len() as i64)
    .bind(parsed.errors.len() as i64)
    .fetch_one(&mut *tx)
    .await?;

    let (mut created, mut updated) = (0, 0);
    for v in &parsed.volunteers {
        let existing: Option<i64> = match &v.email {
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
                     ORDER BY id DESC LIMIT 1",
                )
                .bind(&v.first_name)
                .bind(&v.last_name)
                .fetch_optional(&mut *tx)
                .await?
            }
        };
        let id = match existing {
            Some(id) => {
                // The new list is authoritative for everything it contains.
                // Notes are edited in the app, so a file only fills in a blank note.
                // A printed badge needs printing again if what's on it changed;
                // on the right of SET, columns still hold their old values.
                sqlx::query(
                    "UPDATE volunteers
                     SET first_name = ?2, last_name = ?3, phone = ?4, pronouns = ?5, role = ?6,
                         shirt_size = ?7, notes = COALESCE(notes, ?8), scheduled_days = ?9,
                         list_id = ?10, years_of_service = COALESCE(?11, years_of_service),
                         badge_printed_at = CASE WHEN first_name IS ?2 AND last_name IS ?3
                             AND pronouns IS ?5 AND role IS ?6 THEN badge_printed_at END,
                         badge_printed_by = CASE WHEN first_name IS ?2 AND last_name IS ?3
                             AND pronouns IS ?5 AND role IS ?6 THEN badge_printed_by END,
                         updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
                     WHERE id = ?1",
                )
                .bind(id)
                .bind(&v.first_name)
                .bind(&v.last_name)
                .bind(&v.phone)
                .bind(&v.pronouns)
                .bind(&v.role)
                .bind(&v.shirt_size)
                .bind(&v.notes)
                .bind(v.days_csv())
                .bind(list_id)
                .bind(v.years_of_service)
                .execute(&mut *tx)
                .await?;
                updated += 1;
                id
            }
            None => {
                let id: i64 = sqlx::query_scalar(
                    "INSERT INTO volunteers (first_name, last_name, email, phone, pronouns, role,
                                             shirt_size, notes, scheduled_days, list_id,
                                             years_of_service)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                     RETURNING id",
                )
                .bind(&v.first_name)
                .bind(&v.last_name)
                .bind(&v.email)
                .bind(&v.phone)
                .bind(&v.pronouns)
                .bind(&v.role)
                .bind(&v.shirt_size)
                .bind(&v.notes)
                .bind(v.days_csv())
                .bind(list_id)
                .bind(v.years_of_service)
                .fetch_one(&mut *tx)
                .await?;
                created += 1;
                id
            }
        };

        // Hat reminder, added to the top of the notes once per volunteer.
        if let Some(hat_note) = hats::hat_note(v.role.as_deref()) {
            sqlx::query(
                "UPDATE volunteers
                 SET notes = CASE WHEN notes IS NULL OR notes = '' THEN ?2
                                  ELSE ?2 || char(10) || notes END,
                     hat_note_added = 1
                 WHERE id = ?1 AND hat_note_added = 0",
            )
            .bind(id)
            .bind(hat_note)
            .execute(&mut *tx)
            .await?;
        }
    }

    let list = sqlx::query_as::<_, VolunteerList>(concat!(select_list!(), "WHERE id = ?1"))
        .bind(list_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;

    tracing::info!(
        list_id,
        filename = %filename,
        uploaded_by = %admin.username,
        created,
        updated,
        issues = parsed.errors.len(),
        "volunteer list uploaded"
    );
    Ok(Json(UploadSummary {
        list,
        created,
        updated,
        issues: parsed.errors,
    }))
}
