-- Title sponsor logos uploaded for name badges. At most one is selected; with
-- none selected, badges use the logo built into the app.
CREATE TABLE sponsor_logos (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    -- 'image/png' or 'image/jpeg'.
    content_type  TEXT NOT NULL,
    data          BLOB NOT NULL,
    selected      INTEGER NOT NULL DEFAULT 0,
    uploaded_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    uploaded_by   TEXT NOT NULL
);

CREATE UNIQUE INDEX sponsor_logos_one_selected ON sponsor_logos (selected) WHERE selected = 1;
