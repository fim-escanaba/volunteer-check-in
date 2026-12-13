-- Free-form, timestamped notes on the Notes page, shared by everyone signed in.
CREATE TABLE event_notes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    body        TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    created_by  TEXT NOT NULL
);
