ALTER TABLE bookings
  ADD COLUMN extended_from_id integer REFERENCES bookings(id),
  ADD COLUMN extension_count smallint NOT NULL DEFAULT 0,
  ADD COLUMN extended_at timestamptz,
  ADD CONSTRAINT valid_extension CHECK (
    (extended_from_id IS NULL AND extension_count = 0 AND extended_at IS NULL)
    OR (extended_from_id IS NOT NULL AND extended_from_id <> id AND extension_count BETWEEN 1 AND 2
        AND extended_at IS NOT NULL AND extended_at < start_at)
  );

CREATE UNIQUE INDEX bookings_one_successor ON bookings(extended_from_id)
  WHERE extended_from_id IS NOT NULL AND status <> 'CANCELLED';
