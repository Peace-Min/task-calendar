-- @migration from=26 to=27
-- =====================================================================
--  v27-leave.sql: 이관 조각, DB 구조 번호 26 에서 27 로
--  휴가 계산기(docs/LEAVE-CALC.md, 2026-12-10 사용자 결정. 0.33.0 배포 전에 다시 짰다).
--  새 표 셋 cal_leave_kind(휴가 종류), cal_leave_year(사람별 해마다 전체 휴가 일수), cal_leave_day(휴가 기록, 하루 한 줄)를 더하고
--  휴가 종류 두 줄(연차, 반차)을 넣는다.
-- =====================================================================
--
--  이 파일은 혼자 실행하지 않는다.
--    installer/publish-update.ps1(installer/release-sql.ps1)이 이 폴더의 조각을 구조 번호 순서로 이어 붙여
--    dist/installer/release-v<버전>.sql 하나를 만든다. 운영자는 그 파일만 받아 Workbench 에서 한 번 실행한다.
--    release SQL 이 확인과 닫기(db_updating = 1)를 한 뒤 조각을 돌리고, 끝에서 한 트랜잭션으로 연다.
--    조각은 닫지도 열지도 않는다(DB-RELEASE-OPS §5). 닫히지 않은 DB 에서 이 조각만 돌리면 첫 확인에서 멈춘다.
--
--  바꾸는 것:
--    1) 새 표 cal_leave_kind 를 만든다. 없을 때만(IF NOT EXISTS). 종류 FK 의 부모라 먼저 만든다.
--    2) 휴가 종류 두 줄(1 연차 1일 8시간, 2 반차 0.5일 4시간)을 넣는다. 이미 있는 번호는 그대로 둔다(ON DUPLICATE KEY UPDATE kind_code = kind_code).
--       새 종류(반반차)는 나중에 INSERT 한 줄로 더한다(docs/LEAVE-CALC.md 3.1). 이 조각을 고치지 않는다.
--    3) 새 표 cal_leave_year 를 만든다. 없을 때만. 행이 없는 해는 앱 기본값 12일로 본다(행을 미리 넣지 않는다).
--    4) 새 표 cal_leave_day 를 만든다. 없을 때만. 기본 키 (user_id, leave_date). 사람 FK 와 종류 FK 는 RESTRICT.
--       정의 셋과 종류 두 줄은 정본 db/deploy/schema-calendar.sql 18절과 글자까지 같다(작은따옴표만 두 겹. 시험이 대조한다).
--       옮길 데이터는 없다. 쓴 일수는 저장하지 않는다(읽을 때 그해 cal_leave_day 줄의 종류 일수를 더한다).
--    5) 검증(information_schema 와 종류 표): 세 표의 열 수, 기본 키 열 수, FK 수와 그 대상과 규칙, 종류 두 줄.
--       27 이상이라 건너뛸 때도 세 표가 있고 종류 표에 줄이 있는지 본다. 없으면 멈춘다
--       (구조 27 인데 새 휴가 표가 없으면 다시 짜기 전의 옛 0.33.0 빌드가 돈 DB 다. 개발자에게 묻는다).
--    6) 구조 번호 27.
--
--  이 조각에는 DELETE 가 없고 UPDATE 는 끝의 구조 번호 갱신 하나다(키 칸 조건 WHERE, Workbench 안전 갱신 모드 1175 를 피한다).
--    종류 두 줄의 ON DUPLICATE KEY UPDATE 는 키 칸(kind_code)이 겹칠 때만 도는 넣기 문장이라 1175 와 상관없다.
--
--  권한: 이 조각은 권한을 주거나 거두지 않는다(배포 SQL 에서 금지, DB-RELEASE-OPS §5).
--    새 표: 폐쇄망 서버 앱 계정은 taskcalendar 전체 권한이라 바로 쓴다. 표마다 권한을 주는 환경(개발 PC 의 최소 권한 앱 계정)은
--    정본 권한 파일(grants-calendar.sql)의 cal_leave_kind(SELECT), cal_leave_year(SELECT, INSERT, UPDATE),
--    cal_leave_day(SELECT, INSERT, UPDATE, DELETE) 줄을 root 로 따로 준다(안 주면 1142).
--
--  다시 돌리기: 안전하다.
--    - 구조 번호가 이미 27 이상이면 아무것도 바꾸지 않는다(건너뛴 배포를 몰아서 올릴 때, 끝난 뒤 다시 돌릴 때).
--      다만 세 표와 종류 줄이 있는지는 본다(5).
--    - 앞선 실행이 중간에 멈췄으면 이어서 끝낸다(표는 IF NOT EXISTS, 종류 두 줄은 이미 있으면 그대로).
--    - 26 도 27 이상도 아니면 멈춘다(앞 판이 빠졌거나 손댄 값).
--
--  멈추는 방법: 저장 프로그램을 쓰지 않는다. 조건으로 실행할 문장을 고르고(PREPARE/EXECUTE),
--    조건이 틀리면 없는 표 이름을 SELECT 해 ERROR 1146 을 낸다. 그 표 이름이 멈춘 이유다.
--
--  앱 쪽 짝: DbGate.AppStructureVersion 27, 정본 schema-calendar.sql 의 cal_leave_kind, cal_leave_year, cal_leave_day
--    (tests/release-sql.test.mjs, tests/leave-host.test.mjs, tests/version-gate-host.test.mjs).
--  조각 규칙(DB-RELEASE-OPS §5.2): 변수는 @go, @skip, @g, @s 와 @m_ 만 쓴다(@r_ 는 감싸개 몫).
--    잠금 대기 상한(lock_wait_timeout)은 release SQL 맨 위에서 한 번 건다. 조각은 걸지 않는다.
-- =====================================================================

-- 1) 확인: 26 이면 올리고, 27 이상이면 건너뛴다. 올릴 때는 닫힌 상태(db_updating = 1)여야 한다
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @m_upd := (SELECT v FROM cal_schema_meta WHERE k = 'db_updating');
SET @go := (@m_cur <=> '26');
SET @skip := (@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 27);
SET @g := IF(@go OR @skip, 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 - 구조 번호가 26 도 27 이상도 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(NOT @go OR @m_upd <=> '1', 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 - 닫히지 않았다 - release SQL 로만 돌린다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '26 에서 27 로 올린다(휴가 계산기)', '이미 27 이상이다. 건너뛴다') AS `v27 조각`;

-- 2) 휴가 종류 표: 없을 때만 만든다(정본 schema-calendar.sql 의 cal_leave_kind 와 글자까지 같은 정의).
--    구조 변경 문장이라 트랜잭션으로 묶지 않는다. 중간에 멈추면 다시 돌릴 때 IF NOT EXISTS 로 이어 간다.
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_leave_kind (
  kind_code   TINYINT UNSIGNED  NOT NULL COMMENT ''휴가 종류 번호(1 연차, 2 반차, 더하는 종류는 3 부터)'',
  name        VARCHAR(20)       NOT NULL COMMENT ''화면 이름(종류 단추, 목록 꼬리표)'',
  days        DECIMAL(3,2)      NOT NULL COMMENT ''하루에 쓰는 휴가 일수(연차 1, 반차 0.5)'',
  hours       DECIMAL(4,2)      NOT NULL COMMENT ''일간 보고 [휴가] 시간이 이 값과 같으면 이 종류로 넣는다(연차 8, 반차 4)'',
  sort_order  SMALLINT UNSIGNED NOT NULL COMMENT ''단추 순서(작은 것이 앞)'',
  is_active   TINYINT UNSIGNED  NOT NULL DEFAULT 1 COMMENT ''1 쓴다, 0 안 쓴다(옛 줄에만 남는다)'',
  PRIMARY KEY (kind_code),
  UNIQUE KEY uq_cal_leave_kind_name (name),
  CONSTRAINT chk_cal_leave_kind_days CHECK (days > 0 AND days <= 1),
  CONSTRAINT chk_cal_leave_kind_hours CHECK (hours > 0 AND hours <= 24),
  CONSTRAINT chk_cal_leave_kind_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''휴가 종류(docs/LEAVE-CALC.md). 새 종류는 INSERT 한 줄. 앱은 읽기만 한다''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 3) 휴가 종류 두 줄: 이미 있는 번호는 그대로 둔다(정본과 글자까지 같은 넣기). @go 일 때만.
SET @s := IF(@go,
  'INSERT INTO cal_leave_kind (kind_code, name, days, hours, sort_order, is_active) VALUES
  (1, ''연차'', 1.00, 8.00, 10, 1),
  (2, ''반차'', 0.50, 4.00, 20, 1)
  ON DUPLICATE KEY UPDATE kind_code = kind_code',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 4) 해마다 전체 휴가 일수 표: 없을 때만 만든다(정본의 cal_leave_year 와 글자까지 같은 정의). 부모 app_user 는 이 DB 에 이미 있다.
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_leave_year (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT ''사람(app_user.user_id)'',
  leave_year  SMALLINT UNSIGNED NOT NULL COMMENT ''해(1월부터 12월)'',
  total_days  DECIMAL(4,1)      NOT NULL COMMENT ''그해 전체 휴가 일수. 본인이 적는다. 0 이상 99.5 이하, 0.5 단위'',
  updated_at  DATETIME(3)       NOT NULL COMMENT ''고친 시각(UTC)'',
  PRIMARY KEY (user_id, leave_year),
  CONSTRAINT fk_cal_leave_year_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_cal_leave_year_total CHECK (total_days >= 0 AND total_days <= 99.5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''사람별 해마다 전체 휴가 일수(docs/LEAVE-CALC.md). 행이 없는 해는 앱 기본값 12일''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 5) 휴가 기록 표: 없을 때만 만든다(정본의 cal_leave_day 와 글자까지 같은 정의). 부모 cal_leave_kind 는 2) 가 만들었다.
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_leave_day (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT ''사람(app_user.user_id)'',
  leave_date  DATE              NOT NULL COMMENT ''휴가 날짜(하루 한 줄)'',
  kind_code   TINYINT UNSIGNED  NOT NULL COMMENT ''휴가 종류(cal_leave_kind.kind_code)'',
  memo        VARCHAR(60)       NOT NULL DEFAULT '''' COMMENT ''메모(앱 상한 40자, 빈 값 가능)'',
  src         TINYINT UNSIGNED  NOT NULL COMMENT ''1 근태(보낸 일간 보고가 넣었다), 2 직접(계산기에서 넣거나 고쳤다)'',
  created_at  DATETIME(3)       NOT NULL COMMENT ''넣은 시각(UTC)'',
  updated_at  DATETIME(3)       NOT NULL COMMENT ''고친 시각(UTC)'',
  PRIMARY KEY (user_id, leave_date),
  KEY ix_cal_leave_day_kind (kind_code),
  CONSTRAINT fk_cal_leave_day_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_leave_day_kind FOREIGN KEY (kind_code) REFERENCES cal_leave_kind (kind_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_cal_leave_day_src CHECK (src IN (1, 2))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''사람별 휴가 기록, 하루 한 줄(docs/LEAVE-CALC.md). 쓴 일수는 읽을 때 종류 일수를 더한다''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 6) 검증: 세 표의 모양(열 수, 기본 키 열 수, FK 수와 그 대상과 규칙)과 종류 두 줄. 틀리면 db_updating = 1 인 채로 멈춘다(앱은 계속 기다린다).
--    IF NOT EXISTS 는 이름이 같은 다른 모양의 표를 그대로 두므로, 모양을 information_schema 로 다시 본다(v25 와 같은 수법).
--    종류 줄 수(@m_kn)는 @go 이거나, 27 이상이라 건너뛰는데 종류 표가 있을 때만 센다(없는 표를 읽으면 이유 없는 1146 이 난다).
SET @m_kc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_kind');
SET @m_kp := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_kind' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_kf := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_kind');
SET @m_kn := 0;
SET @s := IF(@go OR (@skip AND @m_kc > 0), 'SELECT COUNT(*) INTO @m_kn FROM cal_leave_kind WHERE kind_code IN (1, 2)', 'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;
SET @g := IF(NOT @go OR (@m_kc = 6 AND @m_kp = 1 AND @m_kf = 0 AND @m_kn = 2), 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 검증 실패 - 휴가 종류 표의 모양이나 두 줄이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SET @m_yc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year');
SET @m_yp := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_yf := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year');
SET @m_yu := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_yc = 4 AND @m_yp = 2 AND @m_yf = 1 AND @m_yu = 1), 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 검증 실패 - 전체 휴가 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SET @m_dc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_day');
SET @m_dp := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_day' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_df := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_day');
SET @m_du := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_day' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @m_dk := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_day' AND REFERENCED_TABLE_NAME = 'cal_leave_kind' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_dc = 7 AND @m_dp = 2 AND @m_df = 2 AND @m_du = 1 AND @m_dk = 1), 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 검증 실패 - 휴가 기록 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--    27 이상이라 건너뛸 때: 세 표가 있고(열 수 > 0) 종류 표에 줄이 있어야 한다. 구조 27 인데 새 휴가 표가 없으면
--    다시 짜기 전의 옛 0.33.0 빌드(cal_leave_adjust)가 돈 DB 다. 고치지 않고 멈춘다. 개발자에게 묻는다.
SET @g := IF(NOT @skip OR (@m_kc > 0 AND @m_yc > 0 AND @m_dc > 0 AND @m_kn > 0), 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 - 구조 27 인데 새 휴가 표가 없다(옛 0.33.0 빌드) - 개발자에게 묻는다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '휴가 종류 표, 전체 휴가 표, 휴가 기록 표를 만들었다', '만들 것이 없다') AS `v27 휴가 표`;

-- 7) 구조 번호 올리기: 26 일 때만 27 로. 이미 27 이상이면 0행이다.
--    db_updating 은 그대로 1 이다. 앱은 release SQL 의 마지막 열기까지 계속 기다린다.
UPDATE cal_schema_meta SET v = '27', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '26';

-- 8) 끝 확인: 구조 번호 27 이상
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @g := IF(@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 27, 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 끝 확인 실패 - 구조 번호가 27 이상이 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
