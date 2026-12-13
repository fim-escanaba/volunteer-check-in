-- Conflict of interest (COI) form status, for roles that require one.
-- Set when someone marks the COI as received; kept when a new list is uploaded.
ALTER TABLE volunteers ADD COLUMN coi_confirmed_at TEXT;
ALTER TABLE volunteers ADD COLUMN coi_confirmed_by TEXT;
