-- Check-ins are per scheduled day: a volunteer is checked in (or not) for
-- each day they work. Replaces the single open/closed check-in record, which
-- the app never used.
DROP TABLE check_ins;

CREATE TABLE day_check_ins (
    volunteer_id   INTEGER NOT NULL REFERENCES volunteers (id) ON DELETE CASCADE,
    -- Day code, e.g. 'thu'.
    day            TEXT NOT NULL CHECK (day IN ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')),
    checked_in_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    checked_in_by  TEXT NOT NULL,
    PRIMARY KEY (volunteer_id, day)
);
