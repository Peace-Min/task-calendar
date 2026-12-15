-- =====================================================================
--  가짜 회사 데이터 02: 직급과 조직 시드(번호 명시)
--  ★ 이 폴더(db/dummy-company-data)는 개발 PC 와 시험용 가짜 명부다. 실존 인물, 실제 조직, 실제 로그인 ID 가 없다.
--    실제 회사 데이터로 DB 를 세울 때는 setup-taskcalendar 에 -CompanyDataDir 로 실제 폴더를 준다(README.md).
--  순서: 직급(title_code) 다음 조직(org_unit). 둘 다 01-schema-users.sql 다음, 03-seed-users.sql 앞에 돌린다.
--  번호(title_id, org_id)를 명시한다. 그 번호가 app_user 와 cal_* 가 가리키는 번호다.
--  대상 DB 를 고른 채 돌린다(setup-taskcalendar 가 그렇게 돌린다).
--  다시 돌려도 된다: 이미 있는 번호는 건드리지 않고 없는 번호만 넣는다. 다만 같은 번호에 다른 이름이 있거나
--  같은 이름이 다른 번호로 있으면 덮지 않고 멈춘다(아래 가드).
--
--  직급 11개는 개발 PC 의 옛 DB 를 옮기는 이관 SQL(db/deploy/migrate-2026-10-15-code-ids.sql)의 고정 번호 지도와 같다.
--  tests/code-ids-db.test.mjs 가 둘을 대조한다. 회사와 상관없는 일반 직급 이름이다.
--  조직 12개: 1 = 맨 위, 2~5 = 본부, 6~12 = 팀. 이름은 전부 시험용 가짜다.
-- =====================================================================
SET NAMES utf8mb4;

-- ---------- 직급 ----------
DROP TEMPORARY TABLE IF EXISTS _title_seed;
CREATE TEMPORARY TABLE _title_seed (
  title_id   SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  name       VARCHAR(30) NOT NULL,
  sort_order INT NOT NULL
);
INSERT INTO _title_seed (title_id, name, sort_order) VALUES
  (1, '대표', 10),
  (2, '전무', 20),
  (3, '상무', 30),
  (4, '이사', 40),
  (5, '수석', 50),
  (6, '책임', 60),
  (7, '부장', 70),
  (8, '선임', 80),
  (9, '연구원', 90),
  (10, '대리', 100),
  (11, '사원', 110);

-- 가드: 같은 번호에 다른 이름, 같은 이름에 다른 번호가 DB 에 있으면 멈춘다(덮지 않는다)
SET @bad := (SELECT COUNT(*) FROM title_code t JOIN _title_seed s
               ON t.title_id = s.title_id OR CAST(t.name AS BINARY) = CAST(s.name AS BINARY)
              WHERE t.title_id <> s.title_id OR CAST(t.name AS BINARY) <> CAST(s.name AS BINARY));
SET @g := IF(@bad = 0, 'DO 0',
  'SELECT 1 FROM `중단: 직급 번호와 이름이 DB 와 어긋난다(02 확인)`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

INSERT INTO title_code (title_id, name, sort_order)
SELECT s.title_id, s.name, s.sort_order FROM _title_seed s
 WHERE NOT EXISTS (SELECT 1 FROM title_code t WHERE t.title_id = s.title_id)
 ORDER BY s.title_id;
DROP TEMPORARY TABLE _title_seed;

-- ---------- 조직 ----------
-- parent_id 는 부모의 org_id. 부모가 먼저 들어가도록 번호 순으로 넣는다(부모 번호가 늘 더 작다).
DROP TEMPORARY TABLE IF EXISTS _org_seed;
CREATE TEMPORARY TABLE _org_seed (
  org_id     SMALLINT UNSIGNED NOT NULL PRIMARY KEY,
  name       VARCHAR(50) NOT NULL,
  parent_id  SMALLINT UNSIGNED NULL,
  sort_order INT NOT NULL
);
INSERT INTO _org_seed (org_id, name, parent_id, sort_order) VALUES
  (1, '시험총괄', NULL, 10),
  (2, '시험1본부', 1, 20),
  (3, '시험2본부', 1, 30),
  (4, '시험3본부', 1, 40),
  (5, '시험지원본부', 1, 50),
  (6, '시험1팀', 2, 60),
  (7, '시험2팀', 2, 70),
  (8, '시험3팀', 3, 80),
  (9, '시험4팀', 3, 90),
  (10, '시험5팀', 4, 100),
  (11, '시험6팀', 4, 110),
  (12, '시험7팀', 5, 120);

SET @bad := (SELECT COUNT(*) FROM org_unit o JOIN _org_seed s
               ON o.org_id = s.org_id OR CAST(o.name AS BINARY) = CAST(s.name AS BINARY)
              WHERE o.org_id <> s.org_id OR CAST(o.name AS BINARY) <> CAST(s.name AS BINARY)
                 OR NOT (o.parent_id <=> s.parent_id));
SET @g := IF(@bad = 0, 'DO 0',
  'SELECT 1 FROM `중단: 조직 번호와 이름이 DB 와 어긋난다(02 확인)`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

INSERT INTO org_unit (org_id, name, parent_id, sort_order)
SELECT s.org_id, s.name, s.parent_id, s.sort_order FROM _org_seed s
 WHERE NOT EXISTS (SELECT 1 FROM org_unit o WHERE o.org_id = s.org_id)
 ORDER BY s.org_id;
DROP TEMPORARY TABLE _org_seed;
