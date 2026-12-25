-- Official StudySpace sample data: 6 rooms, 128 seats, 7 amenities and 60-minute slots.
-- Requires migration 002. Safe to re-run: rows are matched by stable identifiers
-- (room code, desk code within room, seat code within desk, amenity name, slot start).
-- Nothing is deleted or deactivated, so existing rooms, bookings and history are kept.
-- On an empty database it produces exactly 6 rooms and 128 seats.

-- Earlier sample data called the power-socket amenity 'Ổ điện'. Rename it in place
-- (keeping its id and links) instead of creating a second amenity for the same thing.
UPDATE amenities SET name = 'Ổ cắm điện'
WHERE name = 'Ổ điện' AND NOT EXISTS (SELECT FROM amenities WHERE name = 'Ổ cắm điện');

INSERT INTO amenities(name) VALUES
  ('Wi-Fi'), ('Ổ cắm điện'), ('Điều hòa'), ('Bảng trắng'),
  ('Máy tính'), ('Ánh sáng tự nhiên'), ('Không gian yên tĩnh')
ON CONFLICT (name) DO NOTHING;

CREATE TEMP TABLE seed_rooms (
  code text PRIMARY KEY, name text, space_type text, layout_type text,
  building text, floor integer, opens_at time, closes_at time,
  description text, rules text,
  desk_prefix text, desk_count integer, seats_per_desk integer, amenities text[]
) ON COMMIT DROP;

INSERT INTO seed_rooms VALUES
  ('A101', 'Silent Study', 'SILENT', 'INDIVIDUAL_ROWS', 'A', 1, '07:00', '22:00',
   '24 vị trí học cá nhân có vách ngăn thấp, phù hợp ôn thi và đọc tài liệu.',
   'Giữ im lặng tuyệt đối. Điện thoại để chế độ rung.',
   'H', 4, 6, ARRAY['Wi-Fi','Ổ cắm điện','Điều hòa','Không gian yên tĩnh']),
  ('A102', 'Team Study', 'GROUP', 'TEAM_CLUSTERS', 'A', 1, '07:00', '21:00',
   '4 bàn nhóm 6 người có bảng trắng, mỗi sinh viên đặt một ghế riêng.',
   'Trao đổi nhỏ tiếng. Lau bảng sau khi dùng.',
   'T', 4, 6, ARRAY['Wi-Fi','Ổ cắm điện','Điều hòa','Bảng trắng']),
  ('B201', 'Open Workspace', 'OPEN', 'LONG_TABLES', 'B', 2, '06:00', '22:00',
   'Không gian mở với 4 bàn dài 8 chỗ, nhiều ánh sáng và lối đi rộng.',
   'Giữ lối đi thông thoáng. Không để đồ giữ chỗ.',
   'L', 4, 8, ARRAY['Wi-Fi','Ổ cắm điện','Ánh sáng tự nhiên','Bảng trắng']),
  ('B202', 'Computer Lab', 'COMPUTER', 'COMPUTER_LAB', 'B', 2, '08:00', '20:00',
   '20 máy tính cấu hình văn phòng chia 4 dãy, phù hợp làm bài tập và tra cứu.',
   'Không cài phần mềm lạ. Đăng xuất tài khoản trước khi rời máy.',
   'M', 4, 5, ARRAY['Wi-Fi','Ổ cắm điện','Điều hòa','Máy tính']),
  ('C301', 'Window Lounge', 'WINDOW', 'WINDOW_LOUNGE', 'C', 3, '07:00', '19:00',
   'Hai dãy bàn dọc cửa kính, có lối đi trung tâm và ánh sáng tự nhiên.',
   'Kéo rèm khi nắng gắt để không ảnh hưởng người khác.',
   'W', 2, 8, ARRAY['Wi-Fi','Ổ cắm điện','Ánh sáng tự nhiên']),
  ('C302', 'Focus Zone', 'FOCUS', 'FOCUS_PODS', 'C', 3, '07:00', '22:00',
   '12 khoang học độc lập có vách ngăn cao, hạn chế tối đa xao nhãng.',
   'Mỗi khoang một người. Không nói chuyện trong khu vực.',
   'K', 12, 1, ARRAY['Wi-Fi','Ổ cắm điện','Điều hòa','Không gian yên tĩnh']);

-- Match by code; if a room with the same name already exists without a code, adopt it.
UPDATE spaces s SET code = r.code
FROM seed_rooms r
WHERE s.name = r.name AND s.code IS NULL
  AND NOT EXISTS (SELECT FROM spaces x WHERE x.code = r.code);

-- Insert missing rooms. Existing rooms get their descriptive metadata refreshed,
-- but not their opening hours or active flag, which an admin may have changed.
INSERT INTO spaces(code, name, location, description, rules, opens_at, closes_at,
                   space_type, layout_type, building, floor)
SELECT code, name, 'Tòa ' || building || ' · Tầng ' || floor, description, rules,
       opens_at, closes_at, space_type, layout_type, building, floor
FROM seed_rooms
ON CONFLICT (code) DO UPDATE SET
  space_type = EXCLUDED.space_type, layout_type = EXCLUDED.layout_type,
  building = EXCLUDED.building, floor = EXCLUDED.floor,
  description = COALESCE(spaces.description, EXCLUDED.description),
  rules = COALESCE(spaces.rules, EXCLUDED.rules);

-- Desks: H1..H4, T1..T4, L1..L4, M1..M4, W1..W2, K01..K12.
INSERT INTO desks(space_id, code)
SELECT s.id, r.desk_prefix || CASE WHEN r.desk_count > 9 THEN lpad(n::text, 2, '0') ELSE n::text END
FROM seed_rooms r
JOIN spaces s ON s.code = r.code
CROSS JOIN LATERAL generate_series(1, r.desk_count) AS n
ON CONFLICT (space_id, code) DO NOTHING;

-- Seats: '<desk>-<nn>' (H1-01 … H1-06); a single-seat pod reuses its desk code (K07).
INSERT INTO seats(desk_id, code)
SELECT d.id, CASE WHEN r.seats_per_desk = 1 THEN d.code ELSE d.code || '-' || lpad(n::text, 2, '0') END
FROM seed_rooms r
JOIN spaces s ON s.code = r.code
JOIN desks d ON d.space_id = s.id
  AND d.code ~ ('^' || r.desk_prefix || '[0-9]+$')
  AND substring(d.code FROM length(r.desk_prefix) + 1)::int BETWEEN 1 AND r.desk_count
CROSS JOIN LATERAL generate_series(1, r.seats_per_desk) AS n
ON CONFLICT (desk_id, code) DO NOTHING;

INSERT INTO space_amenities(space_id, amenity_id)
SELECT s.id, a.id
FROM seed_rooms r
JOIN spaces s ON s.code = r.code
JOIN amenities a ON a.name = ANY(r.amenities)
ON CONFLICT DO NOTHING;

-- One 60-minute slot per opening hour, never past closing time.
INSERT INTO time_slots(space_id, start_local, end_local)
SELECT s.id, g::time, (g + interval '1 hour')::time
FROM seed_rooms r
JOIN spaces s ON s.code = r.code
CROSS JOIN LATERAL generate_series(timestamp '2000-01-01' + r.opens_at,
                                   timestamp '2000-01-01' + r.closes_at - interval '1 hour',
                                   interval '1 hour') AS g
ON CONFLICT (space_id, start_local) DO NOTHING;
