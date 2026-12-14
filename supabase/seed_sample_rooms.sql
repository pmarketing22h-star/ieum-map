-- Optional: seed the eight demo Seoul rooms once (skip if already present)
-- cover_url left null here; local demo uses /covers/*.svg via SAMPLE_ROOMS only.

insert into public.rooms (id, name, topic, category, intro, lat, lng, created_by_nickname, occupant_count, cover_url)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '홍대 WAVE', '오늘 들을 플리 공유', 'K-POP / 아이돌', '홍대 거리에서 흘러나오는 비트처럼, 지금 꽂힌 트랙을 나눠요.', 37.5563, 126.9236, 'pixel_mina', 7, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '성수 아틀리에', '봄 룩북 스케치', '패션 / 디자인', '성수 카페 창가에서 실루엣을 이야기해요. IEUM 감성 환영.', 37.5446, 127.0559, 'thread_jun', 4, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', '강남 런웨이', '스트릿 핏 체크', '패션 / 디자인', '가로수길·압구정 사이, 오늘의 아웃핏을 가볍게 자랑하는 방.', 37.5219, 127.0227, 'fit_aria', 11, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', '이태원 FRAME', '주말 영화 한 편', '음악 / 영화', '다국적 취향이 모이는 골목. 보고 싶은 영화 투표부터.', 37.5345, 126.9946, 'reel_hao', 5, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa5', '잠실 코트', '농구·러닝 메이트', '스포츠', '한강·잠실 쪽 운동 메이트 구해요. 택하면 바로 합류.', 37.5133, 127.1001, 'sprint_leo', 3, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa6', '여의도 BREEZE', '퇴근 후 산책 수다', '일상 / 취미', '한강 바람 맞으며 하루 마무리. 가벼운 일상 토크 환영.', 37.5284, 126.9326, 'soft_yoon', 6, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa7', '북촌 ECHO', '자유 주제 라운지', '자유 주제', '한옥 골목 감성으로 무엇이든. 오늘의 관심사를 던져보세요.', 37.5826, 126.9831, 'echo_kim', 2, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa8', '동대문 PULSE', '야간 쇼핑 레이드', '패션 / 디자인', '야시장 리듬으로 아이템 추천·사이즈 팁을 교환해요.', 37.5665, 127.0092, 'pulse_sue', 9, null)
on conflict (id) do nothing;
