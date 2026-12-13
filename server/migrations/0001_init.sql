-- Initial schema.
--
-- Once a release has been installed anywhere, never edit this file: sqlx
-- checksums applied migrations and the server will refuse to start. Add a new
-- numbered migration instead.

-- ---------------------------------------------------------------------------
-- Sign-in
-- ---------------------------------------------------------------------------

CREATE TABLE users (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    username       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    -- Argon2id PHC string.
    password_hash  TEXT NOT NULL,
    role           TEXT NOT NULL CHECK (role IN ('admin', 'volunteer')),
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE sessions (
    -- SHA-256 of the session cookie value; the raw token is never stored.
    token_hash  TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    expires_at  TEXT NOT NULL
);

CREATE INDEX sessions_user ON sessions (user_id);

-- ---------------------------------------------------------------------------
-- Volunteers
-- ---------------------------------------------------------------------------

-- Every uploaded volunteer list. The newest one is the active list.
CREATE TABLE volunteer_lists (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    filename         TEXT NOT NULL,
    uploaded_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    uploaded_by      TEXT NOT NULL,
    volunteer_count  INTEGER NOT NULL,
    -- Rows skipped, or imported with a warning.
    issue_count      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE volunteers (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name      TEXT NOT NULL,
    last_name       TEXT NOT NULL,
    -- Stored trimmed and lowercased; used to match people across uploads.
    email           TEXT,
    phone           TEXT,
    pronouns        TEXT,
    role            TEXT,
    shirt_size      TEXT,
    -- Edited in the app; kept when a new list is uploaded.
    notes           TEXT,
    -- Comma-separated day codes, e.g. 'thu,sat'.
    scheduled_days  TEXT NOT NULL DEFAULT '',
    -- The most recent list this volunteer appeared in. Volunteers are kept
    -- (with their notes and check-ins) when a newer list drops them, but only
    -- those on the active list are shown.
    list_id         INTEGER REFERENCES volunteer_lists (id),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE UNIQUE INDEX volunteers_email_unique ON volunteers (email) WHERE email IS NOT NULL;
CREATE INDEX volunteers_name ON volunteers (last_name, first_name);
CREATE INDEX volunteers_list ON volunteers (list_id);

CREATE TABLE check_ins (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    volunteer_id    INTEGER NOT NULL REFERENCES volunteers (id) ON DELETE CASCADE,
    checked_in_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    checked_out_at  TEXT
);

CREATE INDEX check_ins_volunteer ON check_ins (volunteer_id);
-- At most one open check-in per volunteer.
CREATE UNIQUE INDEX check_ins_one_open ON check_ins (volunteer_id) WHERE checked_out_at IS NULL;
