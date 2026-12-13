-- Set once the "Ask if they need a … hat." reminder has been added to a
-- volunteer's notes, so a later upload doesn't add it again after someone
-- has deleted it.
ALTER TABLE volunteers ADD COLUMN hat_note_added INTEGER NOT NULL DEFAULT 0;
