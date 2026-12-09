-- @migration from=26 to=27
-- =====================================================================
--  v27-leave.sql: 이관 조각, DB 구조 번호 26 에서 27 로
--  휴가 계산기(docs/LEAVE-CALC.md, 2026-12-09 사용자 결정).
--  새 표 둘 cal_leave_year(사람별 해마다 전체 휴가 일수)와 cal_leave_adjust(직접 보정 줄)를 더한다.
-- =====================================================================
--
--  이 파일은 혼자 실행하지 않는다.
--    installer/publish-update.ps1(installer/release-sql.ps1)이 이 폴더의 조각을 구조 번호 순서로 이어 붙여
--    dist/installer/release-v<버전>.sql 하나를 만든다. 운영자는 그 파일만 받아 Workbench 에서 한 번 실행한다.
--    release SQL 이 확인과 닫기(db_updating = 1)를 한 뒤 조각을 돌리고, 끝에서 한 트랜잭션으로 연다.
--    조각은 닫지도 열지도 않는다(DB-RELEASE-OPS §5). 닫히지 않은 DB 에서 이 조각만 돌리면 첫 확인에서 멈춘다.
--
--  바꾸는 것:
--    1) 새 표 cal_leave_year 를 만든다. 없을 때만(IF NOT EXISTS).
--       정의는 정본 db/deploy/schema-calendar.sql 의 cal_leave_year 와 글자까지 같다(작은따옴표만 두 겹. 시험이 대조한다).
--       기본 키는 (user_id, leave_year). 사람 FK 는 RESTRICT. 행이 없는 해는 앱 기본값 12일로 본다(행을 미리 넣지 않는다).
--    2) 새 표 cal_leave_adjust 를 만든다. 없을 때만(IF NOT EXISTS).
--       정의는 정본의 cal_leave_adjust 와 글자까지 같다. 기본 키는 번호 하나(adj_no). 사람 FK 는 RESTRICT.
--       옮길 데이터는 없다(두 표 모두 빈 표로 생긴다). 쓴 일수는 저장하지 않는다(보낸 일간 보고 cal_report_daily 에서 읽을 때 센다).
--    3) 검증(information_schema): 두 표의 열 수, 기본 키 열 수, FK 수와 그 대상과 규칙.
--    4) 구조 번호 27.
--
--  이 조각에는 DELETE 가 없고 UPDATE 는 끝의 구조 번호 갱신 하나다(키 칸 조건 WHERE, Workbench 안전 갱신 모드 1175 를 피한다).
--
--  권한: 이 조각은 권한을 주거나 거두지 않는다(배포 SQL 에서 금지, DB-RELEASE-OPS §5).
--    새 표: 폐쇄망 서버 앱 계정은 taskcalendar 전체 권한이라 바로 쓴다. 표마다 권한을 주는 환경(개발 PC 의 최소 권한 앱 계정)은
--    정본 권한 파일(grants-calendar.sql)의 cal_leave_year(SELECT, INSERT, UPDATE), cal_leave_adjust(SELECT, INSERT, DELETE) 줄을
--    root 로 따로 준다(안 주면 1142).
--
--  다시 돌리기: 안전하다.
--    - 구조 번호가 이미 27 이상이면 아무것도 하지 않는다(건너뛴 배포를 몰아서 올릴 때, 끝난 뒤 다시 돌릴 때).
--    - 앞선 실행이 중간에 멈췄으면 이어서 끝낸다(표는 IF NOT EXISTS 로 만든다).
--    - 26 도 27 이상도 아니면 멈춘다(앞 판이 빠졌거나 손댄 값).
--
--  멈추는 방법: 저장 프로그램을 쓰지 않는다. 조건으로 실행할 문장을 고르고(PREPARE/EXECUTE),
--    조건이 틀리면 없는 표 이름을 SELECT 해 ERROR 1146 을 낸다. 그 표 이름이 멈춘 이유다.
--
--  앱 쪽 짝: DbGate.AppStructureVersion 27, 정본 schema-calendar.sql 의 cal_leave_year, cal_leave_adjust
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

-- 2) 해마다 전체 휴가 일수 표: 없을 때만 만든다(정본 schema-calendar.sql 의 cal_leave_year 와 글자까지 같은 정의).
--    구조 변경 문장이라 트랜잭션으로 묶지 않는다. 중간에 멈추면 다시 돌릴 때 IF NOT EXISTS 로 이어 간다.
--    부모 app_user 는 이 DB 에 이미 있다.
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

-- 3) 직접 보정 표: 없을 때만 만든다(정본 schema-calendar.sql 의 cal_leave_adjust 와 글자까지 같은 정의).
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_leave_adjust (
  adj_no      INT UNSIGNED      NOT NULL AUTO_INCREMENT COMMENT ''보정 줄 번호'',
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT ''사람(app_user.user_id)'',
  leave_year  SMALLINT UNSIGNED NOT NULL COMMENT ''해. adj_date 의 해와 같다'',
  adj_date    DATE              NOT NULL COMMENT ''보정 날짜'',
  days        DECIMAL(4,1)      NOT NULL COMMENT ''사용에 더하는 일수(빼면 음수). -30 이상 30 이하, 0 아님, 0.5 단위'',
  memo        VARCHAR(60)       NOT NULL DEFAULT '''' COMMENT ''내용(앱 상한 40자, 빈 값 가능)'',
  created_at  DATETIME(3)       NOT NULL COMMENT ''넣은 시각(UTC)'',
  PRIMARY KEY (adj_no),
  KEY ix_cal_leave_adjust_user (user_id, leave_year),
  CONSTRAINT fk_cal_leave_adjust_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_cal_leave_adjust_days CHECK (days >= -30 AND days <= 30 AND days <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''휴가 직접 보정 줄(docs/LEAVE-CALC.md). 근태에서 센 일수에 더한다. 주인만 넣고 지운다''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 4) 검증: 두 표의 모양(열 수, 기본 키 열 수, FK 수와 그 대상과 규칙). 틀리면 db_updating = 1 인 채로 멈춘다(앱은 계속 기다린다).
--    IF NOT EXISTS 는 이름이 같은 다른 모양의 표를 그대로 두므로, 모양을 information_schema 로 다시 본다(v25 와 같은 수법).
SET @m_yc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year');
SET @m_yp := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_yf := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year');
SET @m_yu := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_year' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_yc = 4 AND @m_yp = 2 AND @m_yf = 1 AND @m_yu = 1), 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 검증 실패 - 전체 휴가 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SET @m_ac := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_adjust');
SET @m_ap := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_adjust' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_af := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_adjust');
SET @m_au := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_leave_adjust' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_ac = 7 AND @m_ap = 1 AND @m_af = 1 AND @m_au = 1), 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 검증 실패 - 직접 보정 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '전체 휴가 표와 직접 보정 표를 만들었다', '만들 것이 없다') AS `v27 휴가 표`;

-- 5) 구조 번호 올리기: 26 일 때만 27 로. 이미 27 이상이면 0행이다.
--    db_updating 은 그대로 1 이다. 앱은 release SQL 의 마지막 열기까지 계속 기다린다.
UPDATE cal_schema_meta SET v = '27', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '26';

-- 6) 끝 확인: 구조 번호 27 이상
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @g := IF(@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 27, 'DO 0',
             'SELECT 1 FROM `중단: v27 조각 끝 확인 실패 - 구조 번호가 27 이상이 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
