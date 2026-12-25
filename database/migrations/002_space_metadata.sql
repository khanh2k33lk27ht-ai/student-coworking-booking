-- 002: metadata for room cards, filters and seat-map layouts, plus a quota lookup index.
-- Additive and idempotent: it never drops, truncates or rewrites existing rows.
-- Existing rooms keep working with space_type GENERAL and layout STANDARD until an admin edits them.
ALTER TABLE spaces ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE spaces ADD COLUMN IF NOT EXISTS space_type text NOT NULL DEFAULT 'GENERAL';
ALTER TABLE spaces ADD COLUMN IF NOT EXISTS building text;
ALTER TABLE spaces ADD COLUMN IF NOT EXISTS floor integer;
ALTER TABLE spaces ADD COLUMN IF NOT EXISTS layout_type text NOT NULL DEFAULT 'STANDARD';

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'spaces_space_type_check'
                 AND conrelid = 'spaces'::regclass) THEN
    ALTER TABLE spaces ADD CONSTRAINT spaces_space_type_check
      CHECK (space_type IN ('SILENT','GROUP','OPEN','COMPUTER','WINDOW','FOCUS','GENERAL'));
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'spaces_layout_type_check'
                 AND conrelid = 'spaces'::regclass) THEN
    ALTER TABLE spaces ADD CONSTRAINT spaces_layout_type_check
      CHECK (layout_type IN ('STANDARD','INDIVIDUAL_ROWS','TEAM_CLUSTERS','LONG_TABLES','COMPUTER_LAB','WINDOW_LOUNGE','FOCUS_PODS'));
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'spaces_code_format_check'
                 AND conrelid = 'spaces'::regclass) THEN
    ALTER TABLE spaces ADD CONSTRAINT spaces_code_format_check
      CHECK (code IS NULL OR code ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname = 'spaces_floor_check'
                 AND conrelid = 'spaces'::regclass) THEN
    ALTER TABLE spaces ADD CONSTRAINT spaces_floor_check CHECK (floor IS NULL OR floor BETWEEN -5 AND 99);
  END IF;
END $$;

-- NULL codes stay allowed for rooms created before 002; non-null codes are unique.
CREATE UNIQUE INDEX IF NOT EXISTS spaces_code_key ON spaces(code);
-- Daily quota and calendar lookups read one student's bookings by start time.
CREATE INDEX IF NOT EXISTS bookings_user_start_idx ON bookings(user_id, start_at);
