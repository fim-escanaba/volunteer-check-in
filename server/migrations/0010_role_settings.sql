-- Admin changes to the built-in role rules. A role without a row here follows
-- the defaults in the server code; a row overrides them for that role.

-- What a role prints as on name badges. An empty abbreviation prints the
-- role's full name.
CREATE TABLE role_abbreviations (
    -- Normalized role name (see abbreviations::role_key).
    role_key      TEXT PRIMARY KEY,
    role          TEXT NOT NULL,
    abbreviation  TEXT NOT NULL,
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_by    TEXT NOT NULL
);

-- Whether a role gets a radio. NULL channel: no radio.
CREATE TABLE radio_roles (
    -- Normalized role name (see radio::normalize).
    role_key    TEXT PRIMARY KEY,
    role        TEXT NOT NULL,
    channel     INTEGER CHECK (channel BETWEEN 1 AND 99),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_by  TEXT NOT NULL
);
