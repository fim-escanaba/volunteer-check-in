-- Radios handed out at the check-in desk. One row per checkout, kept after the
-- radio comes back, so a volunteer can check one out again on a later day.
CREATE TABLE radio_checkouts (
    id               INTEGER PRIMARY KEY,
    volunteer_id     INTEGER NOT NULL REFERENCES volunteers (id) ON DELETE CASCADE,
    -- The number on the radio, as typed.
    radio_number     TEXT NOT NULL,
    checked_out_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    checked_out_by   TEXT NOT NULL,
    -- NULL while the radio is still out.
    returned_at      TEXT,
    returned_by      TEXT
);

-- A volunteer has at most one radio out, and a radio is out to at most one volunteer.
CREATE UNIQUE INDEX radio_checkouts_one_per_volunteer
    ON radio_checkouts (volunteer_id) WHERE returned_at IS NULL;
CREATE UNIQUE INDEX radio_checkouts_one_per_radio
    ON radio_checkouts (radio_number COLLATE NOCASE) WHERE returned_at IS NULL;
