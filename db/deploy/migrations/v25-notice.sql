-- @migration from=24 to=25
-- =====================================================================
--  v25-notice.sql: 이관 조각, DB 구조 번호 24 에서 25 로
--  알림 종(과제 일정 참여자 알림과 관리자 전체 메시지, docs/NOTIFY-BELL.md, 2026-12-04 사용자 결정).
--  새 표 둘 cal_notice(알림 사건)와 cal_notice_recv(사람별 받음과 읽음)를 더한다.
-- =====================================================================
--
--  이 파일은 혼자 실행하지 않는다.
--    installer/publish-update.ps1(installer/release-sql.ps1)이 이 폴더의 조각을 구조 번호 순서로 이어 붙여
--    dist/installer/release-v<버전>.sql 하나를 만든다. 운영자는 그 파일만 받아 Workbench 에서 한 번 실행한다.
--    release SQL 이 확인과 닫기(db_updating = 1)를 한 뒤 조각을 돌리고, 끝에서 한 트랜잭션으로 연다.
--    조각은 닫지도 열지도 않는다(DB-RELEASE-OPS §5). 닫히지 않은 DB 에서 이 조각만 돌리면 첫 확인에서 멈춘다.
--
--  바꾸는 것:
--    1) 새 표 cal_notice 를 만든다. 없을 때만(IF NOT EXISTS).
--       정의는 정본 db/deploy/schema-calendar.sql 의 cal_notice 와 글자까지 같다(작은따옴표만 두 겹. 시험이 대조한다).
--       기본 키는 번호 하나(notice_id). 일으킨 사람 FK 는 RESTRICT. 대상(일정)과 과제에는 FK 를 걸지 않는다(대상이 지워져도 알림은 남는다).
--    2) 새 표 cal_notice_recv 를 만든다. 없을 때만(IF NOT EXISTS). 부모 cal_notice 다음에 만든다.
--       정의는 정본의 cal_notice_recv 와 글자까지 같다. 기본 키는 숫자 둘(user_id, notice_id).
--       알림 사건 FK 는 CASCADE(합친 변경 알림이 원래 값으로 돌아와 사건 행을 지우면 받음 행도 함께 사라진다), 사람 FK 는 RESTRICT.
--       옮길 데이터는 없다(두 표 모두 빈 표로 생긴다).
--    3) 검증(information_schema): 두 표의 열 수, 기본 키 열 수, FK 수와 그 대상과 규칙.
--    4) 구조 번호 25.
--
--  이 조각에는 DELETE 가 없고 UPDATE 는 끝의 구조 번호 갱신 하나다(키 칸 조건 WHERE, Workbench 안전 갱신 모드 1175 를 피한다).
--
--  권한: 이 조각은 권한을 주거나 거두지 않는다(배포 SQL 에서 금지, DB-RELEASE-OPS §5).
--    새 표: 폐쇄망 서버 앱 계정은 taskcalendar 전체 권한이라 바로 쓴다. 표마다 권한을 주는 환경(개발 PC 의 최소 권한 앱 계정)은
--    정본 권한 파일(grants-calendar.sql)의 cal_notice, cal_notice_recv 줄(SELECT, INSERT, UPDATE, DELETE)을 root 로 따로 준다(안 주면 1142).
--
--  다시 돌리기: 안전하다.
--    - 구조 번호가 이미 25 이상이면 아무것도 하지 않는다(건너뛴 배포를 몰아서 올릴 때, 끝난 뒤 다시 돌릴 때).
--    - 앞선 실행이 중간에 멈췄으면 이어서 끝낸다(표는 IF NOT EXISTS 로 만든다).
--    - 24 도 25 이상도 아니면 멈춘다(앞 판이 빠졌거나 손댄 값).
--
--  멈추는 방법: 저장 프로그램을 쓰지 않는다. 조건으로 실행할 문장을 고르고(PREPARE/EXECUTE),
--    조건이 틀리면 없는 표 이름을 SELECT 해 ERROR 1146 을 낸다. 그 표 이름이 멈춘 이유다.
--
--  앱 쪽 짝: DbGate.AppStructureVersion 25, 정본 schema-calendar.sql 의 cal_notice, cal_notice_recv
--    (tests/release-sql.test.mjs, tests/notice-host.test.mjs, tests/version-gate-host.test.mjs).
--  조각 규칙(DB-RELEASE-OPS §5.2): 변수는 @go, @skip, @g, @s 와 @m_ 만 쓴다(@r_ 는 감싸개 몫).
--    잠금 대기 상한(lock_wait_timeout)은 release SQL 맨 위에서 한 번 건다. 조각은 걸지 않는다.
-- =====================================================================

-- 1) 확인: 24 면 올리고, 25 이상이면 건너뛴다. 올릴 때는 닫힌 상태(db_updating = 1)여야 한다
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @m_upd := (SELECT v FROM cal_schema_meta WHERE k = 'db_updating');
SET @go := (@m_cur <=> '24');
SET @skip := (@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 25);
SET @g := IF(@go OR @skip, 'DO 0',
             'SELECT 1 FROM `중단: v25 조각 - 구조 번호가 24 도 25 이상도 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(NOT @go OR @m_upd <=> '1', 'DO 0',
             'SELECT 1 FROM `중단: v25 조각 - 닫히지 않았다 - release SQL 로만 돌린다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '24 에서 25 로 올린다(알림 종)', '이미 25 이상이다. 건너뛴다') AS `v25 조각`;

-- 2) 알림 사건 표: 없을 때만 만든다(정본 schema-calendar.sql 의 cal_notice 와 글자까지 같은 정의).
--    구조 변경 문장이라 트랜잭션으로 묶지 않는다. 중간에 멈추면 다시 돌릴 때 IF NOT EXISTS 로 이어 간다.
--    부모 app_user 는 이 DB 에 이미 있다.
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_notice (
  notice_id      BIGINT UNSIGNED   NOT NULL AUTO_INCREMENT COMMENT ''알림 사건 번호'',
  kind           VARCHAR(20)       CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT ''pe_added, pe_removed, pe_changed, pe_deleted, broadcast. 정본은 호스트 NoticeKinds'',
  actor_user_id  SMALLINT UNSIGNED NOT NULL COMMENT ''일으킨 사람(app_user.user_id). 전체 메시지는 보낸 관리자'',
  target_type    VARCHAR(20)       CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT ''pevent(과제 일정) 또는 broadcast'',
  target_id      INT UNSIGNED      NOT NULL COMMENT ''과제 일정 event_id. 전체 메시지는 0'',
  occ_date       DATE              NULL DEFAULT NULL COMMENT ''반복 일정 회차 날짜. 회차가 아니면 NULL'',
  project_id     INT UNSIGNED      NULL DEFAULT NULL COMMENT ''과제 번호(project.id). FK 없음(과제가 지워져도 알림은 남는다)'',
  title_snap     VARCHAR(200)      NOT NULL DEFAULT '''' COMMENT ''그때의 일정 제목 또는 전체 메시지 제목'',
  detail         MEDIUMTEXT        NOT NULL COMMENT ''JSON(v 1). 일정 알림은 snap, 변경은 changes 와 hist, 전체 메시지는 body'',
  actor_extra    SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''합친 변경 알림의 다른 고친 사람 수(외 n명)'',
  created_at     DATETIME(3)       NOT NULL COMMENT ''만든 시각(UTC)'',
  updated_at     DATETIME(3)       NOT NULL COMMENT ''고친 시각(UTC). 안 읽은 변경 알림을 합칠 때만 바뀐다'',
  PRIMARY KEY (notice_id),
  KEY ix_cal_notice_target (target_type, target_id),
  KEY ix_cal_notice_kind (kind, notice_id),
  KEY ix_cal_notice_actor (actor_user_id),
  CONSTRAINT fk_cal_notice_actor FOREIGN KEY (actor_user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''알림 사건(docs/NOTIFY-BELL.md). 변경 알림은 받는 사람마다 한 행이고 안 읽은 줄에 합친다. 대상에는 FK 를 걸지 않는다''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 3) 사람별 받음과 읽음 표: 없을 때만 만든다(정본 schema-calendar.sql 의 cal_notice_recv 와 글자까지 같은 정의). 부모 cal_notice 다음이다.
SET @s := IF(@go,
  'CREATE TABLE IF NOT EXISTS cal_notice_recv (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT ''받는 사람(app_user.user_id)'',
  notice_id   BIGINT UNSIGNED   NOT NULL COMMENT ''알림 사건(cal_notice.notice_id)'',
  read_at     DATETIME(3)       NULL DEFAULT NULL COMMENT ''읽은 시각(UTC). NULL 이면 안 읽음'',
  created_at  DATETIME(3)       NOT NULL COMMENT ''받은 시각(UTC). 변경 알림을 합칠 때 올린다. 목록 순서와 90일 판정에 쓴다'',
  PRIMARY KEY (user_id, notice_id),
  KEY ix_cal_notice_recv_list (user_id, created_at, notice_id),
  KEY ix_cal_notice_recv_unread (user_id, read_at, created_at),
  KEY ix_cal_notice_recv_notice (notice_id),
  CONSTRAINT fk_cal_notice_recv_notice FOREIGN KEY (notice_id) REFERENCES cal_notice (notice_id) ON DELETE CASCADE  ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_notice_recv_user   FOREIGN KEY (user_id)   REFERENCES app_user (user_id)     ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT=''사람별 받음과 읽음. PK=(user_id,notice_id). 알림 사건이 지워지면 함께 지워진다(CASCADE)''',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 4) 검증: 두 표의 모양(열 수, 기본 키 열 수, FK 수와 그 대상과 규칙). 틀리면 db_updating = 1 인 채로 멈춘다(앱은 계속 기다린다).
--    IF NOT EXISTS 는 이름이 같은 다른 모양의 표를 그대로 두므로, 모양을 information_schema 로 다시 본다(v21, v23 과 같은 수법).
SET @m_nc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice');
SET @m_np := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_nf := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice');
SET @m_nu := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_nc = 12 AND @m_np = 1 AND @m_nf = 1 AND @m_nu = 1), 'DO 0',
             'SELECT 1 FROM `중단: v25 조각 검증 실패 - 알림 사건 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SET @m_rc := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice_recv');
SET @m_rp := (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice_recv' AND CONSTRAINT_NAME = 'PRIMARY');
SET @m_rf := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice_recv');
SET @m_rn := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice_recv' AND REFERENCED_TABLE_NAME = 'cal_notice' AND DELETE_RULE = 'CASCADE' AND UPDATE_RULE = 'RESTRICT');
SET @m_ru := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_notice_recv' AND REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT');
SET @g := IF(NOT @go OR (@m_rc = 4 AND @m_rp = 2 AND @m_rf = 2 AND @m_rn = 1 AND @m_ru = 1), 'DO 0',
             'SELECT 1 FROM `중단: v25 조각 검증 실패 - 받음 표의 모양이 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '알림 사건 표와 받음 표를 만들었다', '만들 것이 없다') AS `v25 알림 표`;

-- 5) 구조 번호 올리기: 24 일 때만 25 로. 이미 25 이상이면 0행이다.
--    db_updating 은 그대로 1 이다. 앱은 release SQL 의 마지막 열기까지 계속 기다린다.
UPDATE cal_schema_meta SET v = '25', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '24';

-- 6) 끝 확인: 구조 번호 25 이상
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @g := IF(@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 25, 'DO 0',
             'SELECT 1 FROM `중단: v25 조각 끝 확인 실패 - 구조 번호가 25 이상이 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
