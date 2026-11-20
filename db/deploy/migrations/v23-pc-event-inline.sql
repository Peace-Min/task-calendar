-- @migration from=22 to=23
-- =====================================================================
--  v23-pc-event-inline.sql: 이관 조각, DB 구조 번호 22 에서 23 으로
--  과제 일정 바로 고치기, 결과, 참여자(docs/PC-EVENT-INLINE.md, 2026-11-19 사용자 결정).
--  cal_project_event 에 결과 칸 셋을 더하고, 새 표 cal_project_event_member(일정, 참여자, 넣은 시각)를 더한다.
-- =====================================================================
--
--  이 파일은 혼자 실행하지 않는다.
--    installer/publish-update.ps1(installer/release-sql.ps1)이 이 폴더의 조각을 구조 번호 순서로 이어 붙여
--    dist/installer/release-v<버전>.sql 하나를 만든다. 운영자는 그 파일만 받아 Workbench 에서 한 번 실행한다.
--    release SQL 이 확인과 닫기(db_updating = 1)를 한 뒤 조각을 돌리고, 끝에서 한 트랜잭션으로 연다.
--    조각은 닫지도 열지도 않는다(DB-RELEASE-OPS §5). 닫히지 않은 DB 에서 이 조각만 돌리면 첫 확인에서 멈춘다.
--
--  바꾸는 것:
--    1) cal_project_event 에 칸 셋을 memo 뒤에 더한다(없을 때만, INSTANT): result TEXT NULL, result_by_name VARCHAR(200) NOT NULL DEFAULT '',
--       result_at DATETIME(3) NULL. 정의는 정본 db/deploy/schema-calendar.sql 의 그 줄과 글자까지 같다(작은따옴표만 두 겹. 시험이 대조한다).
--       있는 일정은 결과 NULL, 적은 사람 '', 시각 NULL 로 생길 뿐 값 채우기가 없다.
--    2) 새 표 cal_project_event_member 를 만든다. 없을 때만(IF NOT EXISTS).
--       정의는 정본 schema-calendar.sql 의 cal_project_event_member 와 글자까지 같다(작은따옴표만 두 겹. 시험이 대조한다).
--       기본 키는 숫자 둘(event_id, user_id). 일정 FK 는 CASCADE, 사람 FK 는 RESTRICT.
--       옮길 데이터는 없다(빈 표로 생긴다). 메모에 적힌 "참여자:" 글은 옮기지 않는다(동명이인, 표기 차이로 틀리기 쉽다).
--    3) 검증(information_schema): 칸 셋의 형, NULL 허용, 기본값과 자리(memo, result, result_by_name, result_at 순서),
--       표의 열 수(3), 기본 키 열 수(2), FK 수(2: cal_project_event 를 CASCADE 로, app_user 를 RESTRICT 로).
--    4) 구조 번호 23.
--
--  이 조각에는 DELETE 가 없고 UPDATE 는 끝의 구조 번호 갱신 하나다(키 칸 조건 WHERE, Workbench 안전 갱신 모드 1175 를 피한다).
--
--  권한: 이 조각은 권한을 주거나 거두지 않는다(배포 SQL 에서 금지, DB-RELEASE-OPS §5).
--    새 칸은 표가 그대로라 앱 계정의 SELECT, INSERT, UPDATE 가 닿는다.
--    새 표: 폐쇄망 서버 앱 계정은 taskcalendar 전체 권한이라 바로 쓴다. 표마다 권한을 주는 환경(개발 PC 의 최소 권한 앱 계정)은
--    정본 권한 파일(grants-calendar.sql)의 cal_project_event_member 줄(SELECT, INSERT, DELETE)을 root 로 따로 준다(안 주면 1142).
--
--  다시 돌리기: 안전하다.
--    - 구조 번호가 이미 23 이상이면 아무것도 하지 않는다(건너뛴 배포를 몰아서 올릴 때, 끝난 뒤 다시 돌릴 때).
--    - 앞선 실행이 중간에 멈췄으면 이어서 끝낸다. 칸은 information_schema 로 있는지 보고 없을 때만 더하고, 표는 IF NOT EXISTS 로 만든다.
--    - 22 도 23 이상도 아니면 멈춘다(앞 판이 빠졌거나 손댄 값).
--
--  멈추는 방법: 저장 프로그램을 쓰지 않는다. 조건으로 실행할 문장을 고르고(PREPARE/EXECUTE),
--    조건이 틀리면 없는 표 이름을 SELECT 해 ERROR 1146 을 낸다. 그 표 이름이 멈춘 이유다.
--
--  앱 쪽 짝: DbGate.AppStructureVersion 23, 정본 schema-calendar.sql 의 cal_project_event(result, result_by_name, result_at)와
--    cal_project_event_member(tests/release-sql.test.mjs, tests/pc-event-inline.test.mjs, tests/version-gate-host.test.mjs).
--  조각 규칙(DB-RELEASE-OPS §5.2): 변수는 @go, @skip, @g, @s 와 @m_ 만 쓴다(@r_ 는 감싸개 몫).
--    잠금 대기 상한(lock_wait_timeout)은 release SQL 맨 위에서 한 번 건다. 조각은 걸지 않는다.
-- =====================================================================

-- 1) 확인: 22 면 올리고, 23 이상이면 건너뛴다. 올릴 때는 닫힌 상태(db_updating = 1)여야 한다
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @m_upd := (SELECT v FROM cal_schema_meta WHERE k = 'db_updating');
SET @go := (@m_cur <=> '22');
SET @skip := (@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 23);
SET @g := IF(@go OR @skip, 'DO 0',
             'SELECT 1 FROM `중단: v23 조각 - 구조 번호가 22 도 23 이상도 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(NOT @go OR @m_upd <=> '1', 'DO 0',
             'SELECT 1 FROM `중단: v23 조각 - 닫히지 않았다 - release SQL 로만 돌린다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '22 에서 23 으로 올린다(과제 일정 결과와 참여자)', '이미 23 이상이다. 건너뛴다') AS `v23 조각`;

-- 2) cal_project_event 결과 칸 셋: 없을 때만 더한다(MySQL 에는 ADD COLUMN IF NOT EXISTS 가 없다). 정본의 그 줄과 같은 정의, 같은 자리.
--    구조 변경 문장이라 트랜잭션으로 묶지 않는다(하나씩 자동 확정된다). 중간에 멈추면 다시 돌릴 때 있는 칸은 건너뛴다.
--    INSTANT 라 즉시 변경이 안 되는 서버면 표를 복사하지 않고 실패한다(DB-RELEASE-OPS §5.1).
SET @m_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME = 'result');
SET @s := IF(@go AND @m_col = 0,
  'ALTER TABLE cal_project_event ADD COLUMN result TEXT NULL COMMENT ''결과(앱 상한 2,000자). NULL 이면 없음'' AFTER memo, ALGORITHM=INSTANT',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

SET @m_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME = 'result_by_name');
SET @s := IF(@go AND @m_col = 0,
  'ALTER TABLE cal_project_event ADD COLUMN result_by_name VARCHAR(200) NOT NULL DEFAULT '''' COMMENT ''결과를 마지막으로 적은 사람 이름'' AFTER result, ALGORITHM=INSTANT',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

SET @m_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME = 'result_at');
SET @s := IF(@go AND @m_col = 0,
  'ALTER TABLE cal_project_event ADD COLUMN result_at DATETIME(3) NULL DEFAULT NULL COMMENT ''결과를 마지막으로 적은 시각(UTC)'' AFTER result_by_name, ALGORITHM=INSTANT',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 3) 과제 일정 참여자 표: 없을 때만 만든다(정본 schema-calendar.sql 의 cal_project_event_member 와 글자까지 같은 정의).
--    부모 cal_project_event(구조 16 부터)와 app_user 는 이 DB 에 이미 있다.
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_project_event_member (
  event_id  INT UNSIGNED      NOT NULL COMMENT ''과제 일정(cal_project_event.event_id)'',
  user_id   SMALLINT UNSIGNED NOT NULL COMMENT ''참여자(app_user.user_id)'',
  added_at  DATETIME(3)       NOT NULL COMMENT ''넣은 시각(UTC)'',
  PRIMARY KEY (event_id, user_id),
  KEY ix_cal_project_event_member_user (user_id),
  CONSTRAINT fk_cal_project_event_member_event FOREIGN KEY (event_id) REFERENCES cal_project_event (event_id) ON DELETE CASCADE  ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_project_event_member_user  FOREIGN KEY (user_id)  REFERENCES app_user (user_id)           ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''과제 일정 참여자. PK=(event_id,user_id). 순서는 저장하지 않는다(화면이 과제 명단 순서로 정렬)''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 4) 검증. 틀리면 db_updating = 1 인 채로 멈춘다(앱은 계속 기다린다).
--    칸이 있어도 이름이 같은 다른 모양일 수 있고(위 단계는 이름만 보고 건너뛴다) IF NOT EXISTS 는 다른 모양의 표를 그대로 두므로
--    모양을 information_schema 로 다시 본다(v20, v21, v22 와 같은 수법).
--    a) 결과 칸 셋: 형, NULL 허용, 기본값, 그리고 memo 바로 뒤에 result, result_by_name, result_at 순서(v20 의 반복 칸과 같은 수법)
SET @m_vr := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME = 'result'
                  AND COLUMN_TYPE = 'text' AND IS_NULLABLE = 'YES' AND COLUMN_DEFAULT IS NULL);
SET @m_vb := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME = 'result_by_name'
                  AND COLUMN_TYPE = 'varchar(200)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = '');
SET @m_va := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME = 'result_at'
                  AND COLUMN_TYPE = 'datetime(3)' AND IS_NULLABLE = 'YES' AND COLUMN_DEFAULT IS NULL);
SET @m_vp1 := (SELECT COUNT(*) FROM information_schema.COLUMNS a JOIN information_schema.COLUMNS b
                  ON b.TABLE_SCHEMA = a.TABLE_SCHEMA AND b.TABLE_NAME = a.TABLE_NAME AND b.ORDINAL_POSITION = a.ORDINAL_POSITION + 1
                WHERE a.TABLE_SCHEMA = DATABASE() AND a.TABLE_NAME = 'cal_project_event' AND a.COLUMN_NAME = 'memo' AND b.COLUMN_NAME = 'result');
SET @m_vp2 := (SELECT COUNT(*) FROM information_schema.COLUMNS a JOIN information_schema.COLUMNS b
                  ON b.TABLE_SCHEMA = a.TABLE_SCHEMA AND b.TABLE_NAME = a.TABLE_NAME AND b.ORDINAL_POSITION = a.ORDINAL_POSITION + 1
                WHERE a.TABLE_SCHEMA = DATABASE() AND a.TABLE_NAME = 'cal_project_event' AND a.COLUMN_NAME = 'result' AND b.COLUMN_NAME = 'result_by_name');
SET @m_vp3 := (SELECT COUNT(*) FROM information_schema.COLUMNS a JOIN information_schema.COLUMNS b
                  ON b.TABLE_SCHEMA = a.TABLE_SCHEMA AND b.TABLE_NAME = a.TABLE_NAME AND b.ORDINAL_POSITION = a.ORDINAL_POSITION + 1
                WHERE a.TABLE_SCHEMA = DATABASE() AND a.TABLE_NAME = 'cal_project_event' AND a.COLUMN_NAME = 'result_by_name' AND b.COLUMN_NAME = 'result_at');
SET @g := IF(NOT @go OR (@m_vr = 1 AND @m_vb = 1 AND @m_va = 1 AND @m_vp1 = 1 AND @m_vp2 = 1 AND @m_vp3 = 1), 'DO 0',
             'SELECT 1 FROM `중단: v23 조각 검증 실패 - 과제 일정 결과 칸의 형이나 자리가 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--    b) 참여자 표: 열 수, 기본 키 열 수, FK 수와 그 대상과 규칙
SET @m_mc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event_member');
SET @m_mp := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event_member' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_mf := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event_member');
SET @m_me := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event_member' AND REFERENCED_TABLE_NAME = 'cal_project_event' AND DELETE_RULE = 'CASCADE' AND UPDATE_RULE = 'RESTRICT');
SET @m_mu := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event_member' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_mc = 3 AND @m_mp = 2 AND @m_mf = 2 AND @m_me = 1 AND @m_mu = 1), 'DO 0',
             'SELECT 1 FROM `중단: v23 조각 검증 실패 - 과제 일정 참여자 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '과제 일정에 결과 칸 셋과 참여자 표를 더했다', '만들 것이 없다') AS `v23 결과와 참여자`;

-- 5) 구조 번호 올리기: 22 일 때만 23 으로. 이미 23 이상이면 0행이다.
--    db_updating 은 그대로 1 이다. 앱은 release SQL 의 마지막 열기까지 계속 기다린다.
UPDATE cal_schema_meta SET v = '23', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '22';

-- 6) 끝 확인: 구조 번호 23 이상
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @g := IF(@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 23, 'DO 0',
             'SELECT 1 FROM `중단: v23 조각 끝 확인 실패 - 구조 번호가 23 이상이 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
