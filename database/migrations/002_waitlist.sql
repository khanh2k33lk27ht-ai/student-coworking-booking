-- Run in one transaction with V1 writers stopped. bookings is the public reservation.
ALTER TABLE bookings DROP CONSTRAINT bookings_check,
  ADD CONSTRAINT bookings_duration CHECK (
    end_at > start_at AND end_at <= start_at + interval '4 hours'
    AND mod(extract(epoch FROM end_at - start_at),3600)=0
  );

CREATE TABLE waitlists (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users,
  space_id integer NOT NULL REFERENCES spaces,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'WAITING'
    CHECK (status IN ('WAITING','OFFERED','ACCEPTED','DECLINED','EXPIRED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  end_reason text,
  CHECK (end_at > start_at AND end_at <= start_at + interval '4 hours'
         AND mod(extract(epoch FROM end_at - start_at),3600)=0),
  CHECK ((status IN ('WAITING','OFFERED')) = (ended_at IS NULL))
);
CREATE UNIQUE INDEX waitlists_active ON waitlists(user_id,space_id,start_at,end_at)
  WHERE status IN ('WAITING','OFFERED');
CREATE INDEX waitlists_fifo ON waitlists(space_id,created_at,id) WHERE status='WAITING';
CREATE INDEX waitlists_owner ON waitlists(user_id,id DESC);

CREATE TABLE waitlist_offers (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  waitlist_id integer NOT NULL UNIQUE REFERENCES waitlists,
  seat_id integer NOT NULL REFERENCES seats,
  booking_id integer UNIQUE REFERENCES bookings,
  status text NOT NULL DEFAULT 'OFFERED' CHECK (status IN ('OFFERED','ACCEPTED','DECLINED','EXPIRED','CANCELLED')),
  offered_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > offered_at),
  responded_at timestamptz,
  CHECK ((status='OFFERED') = (responded_at IS NULL)),
  CHECK ((status='ACCEPTED') = (booking_id IS NOT NULL))
);
CREATE INDEX offers_due ON waitlist_offers(expires_at) WHERE status='OFFERED';

-- One common inventory for direct bookings and offers. Accept keeps the same slot IDs.
CREATE TABLE booking_slots (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id integer REFERENCES bookings ON DELETE CASCADE,
  offer_id integer REFERENCES waitlist_offers,
  user_id integer NOT NULL REFERENCES users,
  seat_id integer NOT NULL REFERENCES seats,
  slot_id integer NOT NULL REFERENCES time_slots,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL CHECK (end_at-start_at=interval '1 hour'),
  status text NOT NULL CHECK (status IN ('HELD','RELEASED','PENDING','CONFIRMED','IN_USE',
    'CANCELLED','REJECTED','EXPIRED','NO_SHOW','COMPLETED')),
  CHECK ((status IN ('HELD','RELEASED')) = (booking_id IS NULL)),
  CHECK (booking_id IS NOT NULL OR offer_id IS NOT NULL),
  UNIQUE(booking_id,slot_id),
  UNIQUE(offer_id,slot_id)
);
INSERT INTO booking_slots(booking_id,user_id,seat_id,slot_id,start_at,end_at,status)
  SELECT id,user_id,seat_id,slot_id,start_at,end_at,status FROM bookings;
CREATE UNIQUE INDEX slots_active_seat ON booking_slots(seat_id,start_at)
  WHERE status IN ('HELD','PENDING','CONFIRMED','IN_USE');
CREATE UNIQUE INDEX slots_active_user ON booking_slots(user_id,start_at)
  WHERE status IN ('HELD','PENDING','CONFIRMED','IN_USE');
CREATE INDEX slots_daily ON booking_slots(user_id,start_at);

CREATE TABLE notifications (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users,
  waitlist_id integer NOT NULL REFERENCES waitlists,
  offer_id integer REFERENCES waitlist_offers,
  type text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  read_at timestamptz,
  UNIQUE(waitlist_id,type)
);
CREATE INDEX notifications_owner ON notifications(user_id,id DESC);
