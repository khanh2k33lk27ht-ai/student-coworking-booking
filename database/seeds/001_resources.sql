INSERT INTO spaces(name,location,description,rules,opens_at,closes_at)
VALUES ('Không gian mẫu A','Khuôn viên trường','Dữ liệu mẫu để phát triển','Giữ trật tự','08:00','18:00')
ON CONFLICT(name) DO NOTHING;
INSERT INTO desks(space_id,code) SELECT id,'B01' FROM spaces WHERE name='Không gian mẫu A' ON CONFLICT(space_id,code) DO NOTHING;
INSERT INTO seats(desk_id,code)
SELECT d.id,s.code FROM desks d JOIN spaces sp ON sp.id=d.space_id CROSS JOIN (VALUES ('G01'),('G02'),('G03')) s(code)
WHERE sp.name='Không gian mẫu A' AND d.code='B01' ON CONFLICT(desk_id,code) DO NOTHING;
INSERT INTO amenities(name) VALUES ('Wi-Fi'),('Ổ điện'),('Điều hòa'),('Máy chiếu') ON CONFLICT(name) DO NOTHING;
INSERT INTO space_amenities(space_id,amenity_id)
SELECT s.id,a.id FROM spaces s CROSS JOIN amenities a WHERE s.name='Không gian mẫu A' AND a.name IN ('Wi-Fi','Ổ điện') ON CONFLICT DO NOTHING;
INSERT INTO time_slots(space_id,start_local,end_local)
SELECT s.id, g.t::time, (g.t+interval '1 hour')::time FROM spaces s
CROSS JOIN generate_series(timestamp '2000-01-01 08:00:00',timestamp '2000-01-01 17:00:00',interval '1 hour') g(t)
WHERE s.name='Không gian mẫu A' ON CONFLICT(space_id,start_local) DO NOTHING;
-- TV1/TV2: bổ sung seed admin + 2 student có password hash thật, không lưu mật khẩu thật trong repo.

-- Không gian mẫu B để kiểm thử nhiều phòng và nhiều loại tài nguyên.
INSERT INTO spaces(name,location,description,rules,opens_at,closes_at)
VALUES ('Phòng học B','Tầng 2','Phòng yên tĩnh cho nhóm nhỏ','Không gây tiếng ồn','07:00','21:00')
ON CONFLICT(name) DO NOTHING;
INSERT INTO desks(space_id,code)
SELECT id,'B02' FROM spaces WHERE name='Phòng học B'
ON CONFLICT(space_id,code) DO NOTHING;
INSERT INTO seats(desk_id,code)
SELECT d.id,s.code FROM desks d JOIN spaces sp ON sp.id=d.space_id
CROSS JOIN (VALUES ('G01'),('G02')) s(code)
WHERE sp.name='Phòng học B' AND d.code='B02'
ON CONFLICT(desk_id,code) DO NOTHING;
INSERT INTO space_amenities(space_id,amenity_id)
SELECT s.id,a.id FROM spaces s CROSS JOIN amenities a
WHERE s.name='Phòng học B' AND a.name IN ('Wi-Fi','Điều hòa')
ON CONFLICT DO NOTHING;
INSERT INTO time_slots(space_id,start_local,end_local)
SELECT s.id,g.t::time,(g.t+interval '1 hour')::time
FROM spaces s CROSS JOIN generate_series(timestamp '2000-01-01 07:00:00',timestamp '2000-01-01 20:00:00',interval '1 hour') g(t)
WHERE s.name='Phòng học B'
ON CONFLICT(space_id,start_local) DO NOTHING;
