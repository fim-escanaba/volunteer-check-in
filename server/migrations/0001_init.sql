CREATE TABLE volunteers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name  TEXT NOT NULL,
    last_name   TEXT NOT NULL,
    -- Stored trimmed and lowercased; used to match rows on re-import.
    email       TEXT,
    phone       TEXT,
    role        TEXT,
    notes       TEXT,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE UNIQUE INDEX volunteers_email_unique ON volunteers (email) WHERE email IS NOT NULL;
CREATE INDEX volunteers_name ON volunteers (last_name, first_name);

CREATE TABLE check_ins (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    volunteer_id    INTEGER NOT NULL REFERENCES volunteers (id) ON DELETE CASCADE,
    checked_in_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    checked_out_at  TEXT
);

CREATE INDEX check_ins_volunteer ON check_ins (volunteer_id);
-- At most one open check-in per volunteer.
CREATE UNIQUE INDEX check_ins_one_open ON check_ins (volunteer_id) WHERE checked_out_at IS NULL;
