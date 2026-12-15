-- =====================================================================
--  가짜 회사 데이터 03: 사람 시드 89명(번호 명시)
--  ★ 이 폴더(db/dummy-company-data)는 개발 PC 와 시험용 가짜 명부다. 실존 인물, 실제 조직, 실제 로그인 ID 가 없다.
--    실제 회사 데이터로 DB 를 세울 때는 setup-taskcalendar 에 -CompanyDataDir 로 실제 폴더를 준다(README.md).
--  user_id 1~89 을 빈 번호 없이 명시한다. 개발 PC 의 run-loops 가 옛 DB(taskmgr)의 캘린더 기록을 같은 user_id 로
--  옮겨 오므로 번호가 다 있어야 한다(이름, 로그인 ID, 소속 이름은 그 DB 와 상관없는 가짜다).
--  로그인 ID: zzd + 세 자리 번호(zzd001~zzd089). 시험 루프가 지우는 접두(zzU, zzT, zzP, zzC, zzO, zzJ, zz_)와 겹치지 않는다.
--  이름: 한글 세 글자. 가나다표 한 줄에서 이어진 세 글자다(가나다, 거너더 같은 꼴, tests/dummy-company-data.test.mjs).
--  같은 이름 두 명: user_id 36 과 72(소속이 다르다). 직급 없는 사람: 88.
--  직급은 이름으로 적고 title_code 에서 번호로 바꿔 넣는다(BINARY 비교). 권한과 재직 상태는 04 가 정한다.
--  다시 돌려도 된다: 없는 번호만 넣고, 같은 번호나 로그인 ID 가 다른 내용으로 있으면 멈춘다.
-- =====================================================================
SET NAMES utf8mb4;

DROP TEMPORARY TABLE IF EXISTS _user_seed;
CREATE TEMPORARY TABLE _user_seed (
  user_id  SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  login_id VARCHAR(50) NOT NULL,
  name     VARCHAR(50) NOT NULL,
  title    VARCHAR(30) NULL,
  org_id   SMALLINT UNSIGNED NULL
);
INSERT INTO _user_seed (user_id, login_id, name, title, org_id) VALUES
  (1, 'zzd001', '가나다', '대표', 1),
  (2, 'zzd002', '나다라', '전무', 2),
  (3, 'zzd003', '다라마', '상무', 3),
  (4, 'zzd004', '라마바', '이사', 4),
  (5, 'zzd005', '마바사', '이사', 5),
  (6, 'zzd006', '바사아', '수석', 6),
  (7, 'zzd007', '사아자', '수석', 7),
  (8, 'zzd008', '아자차', '수석', 8),
  (9, 'zzd009', '자차카', '수석', 9),
  (10, 'zzd010', '차카타', '수석', 10),
  (11, 'zzd011', '카타파', '수석', 11),
  (12, 'zzd012', '타파하', '수석', 12),
  (13, 'zzd013', '파하가', '책임', 6),
  (14, 'zzd014', '하가나', '책임', 7),
  (15, 'zzd015', '거너더', '책임', 8),
  (16, 'zzd016', '너더러', '책임', 9),
  (17, 'zzd017', '더러머', '책임', 10),
  (18, 'zzd018', '러머버', '책임', 11),
  (19, 'zzd019', '머버서', '책임', 12),
  (20, 'zzd020', '버서어', '부장', 6),
  (21, 'zzd021', '서어저', '부장', 7),
  (22, 'zzd022', '어저처', '부장', 8),
  (23, 'zzd023', '저처커', '부장', 9),
  (24, 'zzd024', '처커터', '부장', 10),
  (25, 'zzd025', '커터퍼', '부장', 11),
  (26, 'zzd026', '터퍼허', '부장', 12),
  (27, 'zzd027', '퍼허거', '선임', 6),
  (28, 'zzd028', '허거너', '선임', 7),
  (29, 'zzd029', '고노도', '선임', 8),
  (30, 'zzd030', '노도로', '선임', 9),
  (31, 'zzd031', '도로모', '선임', 10),
  (32, 'zzd032', '로모보', '선임', 11),
  (33, 'zzd033', '모보소', '선임', 12),
  (34, 'zzd034', '보소오', '연구원', 6),
  (35, 'zzd035', '소오조', '연구원', 7),
  (36, 'zzd036', '오조초', '연구원', 8),
  (37, 'zzd037', '조초코', '연구원', 9),
  (38, 'zzd038', '초코토', '연구원', 10),
  (39, 'zzd039', '코토포', '연구원', 11),
  (40, 'zzd040', '토포호', '연구원', 12),
  (41, 'zzd041', '포호고', '대리', 6),
  (42, 'zzd042', '호고노', '대리', 7),
  (43, 'zzd043', '구누두', '대리', 8),
  (44, 'zzd044', '누두루', '대리', 9),
  (45, 'zzd045', '두루무', '대리', 10),
  (46, 'zzd046', '루무부', '대리', 11),
  (47, 'zzd047', '무부수', '대리', 12),
  (48, 'zzd048', '부수우', '사원', 6),
  (49, 'zzd049', '수우주', '사원', 7),
  (50, 'zzd050', '우주추', '사원', 8),
  (51, 'zzd051', '주추쿠', '사원', 9),
  (52, 'zzd052', '추쿠투', '사원', 10),
  (53, 'zzd053', '쿠투푸', '사원', 11),
  (54, 'zzd054', '투푸후', '사원', 12),
  (55, 'zzd055', '푸후구', '책임', 6),
  (56, 'zzd056', '후구누', '책임', 7),
  (57, 'zzd057', '기니디', '책임', 8),
  (58, 'zzd058', '니디리', '책임', 9),
  (59, 'zzd059', '디리미', '책임', 10),
  (60, 'zzd060', '리미비', '책임', 11),
  (61, 'zzd061', '미비시', '책임', 12),
  (62, 'zzd062', '비시이', '부장', 6),
  (63, 'zzd063', '시이지', '부장', 7),
  (64, 'zzd064', '이지치', '부장', 8),
  (65, 'zzd065', '지치키', '부장', 9),
  (66, 'zzd066', '치키티', '부장', 10),
  (67, 'zzd067', '키티피', '부장', 11),
  (68, 'zzd068', '티피히', '부장', 12),
  (69, 'zzd069', '피히기', '선임', 6),
  (70, 'zzd070', '히기니', '선임', 7),
  (71, 'zzd071', '그느드', '선임', 8),
  (72, 'zzd072', '오조초', '선임', 9),
  (73, 'zzd073', '드르므', '선임', 10),
  (74, 'zzd074', '르므브', '선임', 11),
  (75, 'zzd075', '므브스', '선임', 12),
  (76, 'zzd076', '브스으', '연구원', 6),
  (77, 'zzd077', '스으즈', '연구원', 7),
  (78, 'zzd078', '으즈츠', '연구원', 8),
  (79, 'zzd079', '즈츠크', '연구원', 9),
  (80, 'zzd080', '츠크트', '연구원', 10),
  (81, 'zzd081', '크트프', '연구원', 11),
  (82, 'zzd082', '트프흐', '연구원', 12),
  (83, 'zzd083', '프흐그', '대리', 6),
  (84, 'zzd084', '흐그느', '대리', 7),
  (85, 'zzd085', '개내대', '대리', 8),
  (86, 'zzd086', '내대래', '대리', 9),
  (87, 'zzd087', '대래매', '대리', 10),
  (88, 'zzd088', '래매배', NULL, 11),
  (89, 'zzd089', '매배새', '대리', 12)
;

-- G1: 직급 이름이 title_code 에 없으면 멈춘다(조용히 NULL 로 들어가지 않게)
SET @bad := (SELECT COUNT(*) FROM _user_seed s LEFT JOIN title_code t ON CAST(t.name AS BINARY) = CAST(s.title AS BINARY)
              WHERE s.title IS NOT NULL AND t.title_id IS NULL);
SET @g := IF(@bad = 0, 'DO 0',
  'SELECT 1 FROM `중단: 이 파일의 직급 이름이 title_code 에 없다(02 먼저)`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- G2: 소속 번호가 org_unit 에 없으면 멈춘다
SET @bad := (SELECT COUNT(*) FROM _user_seed s LEFT JOIN org_unit o ON o.org_id = s.org_id
              WHERE s.org_id IS NOT NULL AND o.org_id IS NULL);
SET @g := IF(@bad = 0, 'DO 0',
  'SELECT 1 FROM `중단: 이 파일의 소속 번호가 org_unit 에 없다(02 먼저)`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- G3: 같은 번호나 같은 로그인 ID 가 다른 내용으로 이미 있으면 멈춘다(덮지 않는다). 직급은 번호로 비교한다.
SET @bad := (SELECT COUNT(*) FROM app_user u
               JOIN _user_seed s ON u.user_id = s.user_id OR CAST(u.login_id AS BINARY) = CAST(s.login_id AS BINARY)
               LEFT JOIN title_code t ON CAST(t.name AS BINARY) = CAST(s.title AS BINARY)
              WHERE u.user_id <> s.user_id
                 OR CAST(u.login_id AS BINARY) <> CAST(s.login_id AS BINARY)
                 OR CAST(u.name AS BINARY) <> CAST(s.name AS BINARY)
                 OR NOT (u.org_id <=> s.org_id)
                 OR NOT (u.title_id <=> t.title_id));
SET @g := IF(@bad = 0, 'DO 0',
  'SELECT 1 FROM `중단: app_user 에 이 파일과 다른 사람이 이미 있다(03 확인)`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

INSERT INTO app_user (user_id, login_id, name, title_id, org_id)
SELECT s.user_id, s.login_id, s.name, t.title_id, s.org_id FROM _user_seed s
  LEFT JOIN title_code t ON CAST(t.name AS BINARY) = CAST(s.title AS BINARY)
 WHERE NOT EXISTS (SELECT 1 FROM app_user u WHERE u.user_id = s.user_id)
 ORDER BY s.user_id;
DROP TEMPORARY TABLE _user_seed;
