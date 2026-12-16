-- When the volunteer's name badge was marked as printed, and by whom. Kept when
-- a new list is uploaded, unless the name, pronouns or role on it changed.
ALTER TABLE volunteers ADD COLUMN badge_printed_at TEXT;
ALTER TABLE volunteers ADD COLUMN badge_printed_by TEXT;
