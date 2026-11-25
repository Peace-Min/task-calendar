-- @migration from=23 to=24
-- =====================================================================
--  v24-weekly-notendwork.sql: 이관 조각, DB 구조 번호 23 에서 24 로
--  주간보고 과제별 입력(docs/WEEKLY-BLOCKS.md W9, 2026-11-25 사용자 결정, 회의 14번).
--  cal_report_weekly 에 미처리사항 칸(notendwork)을 더한다.
-- =====================================================================
--
--  이 파일은 혼자 실행하지 않는다.
--    installer/publish-update.ps1(installer/release-sql.ps1)이 이 폴더의 조각을 구조 번호 순서로 이어 붙여
--    dist/installer/release-v<버전>.sql 하나를 만든다. 운영자는 그 파일만 받아 Workbench 에서 한 번 실행한다.
--    release SQL 이 확인과 닫기(db_updating = 1)를 한 뒤 조각을 돌리고, 끝에서 한 트랜잭션으로 연다.
--    조각은 닫지도 열지도 않는다(DB-RELEASE-OPS §5). 닫히지 않은 DB 에서 이 조각만 돌리면 첫 확인에서 멈춘다.
--
--  바꾸는 것:
--    1) cal_report_weekly.notendwork MEDIUMTEXT NULL 을 meeting 뒤(composed_at 앞)에 더한다. 정본 schema-calendar.sql 과 같은 자리, 같은 형.
--       주간 편집의 과제별 입력이 보낸 미처리사항(회사 주간 폼의 notendwork)을 같은 글로 남긴다(SaveWeeklyAsync).
--       NULL 의 뜻: 이 앱이 그 주의 미처리사항을 다루지 않았다(자유 입력으로 보낸 주, 이 칸이 생기기 전에 작성한 주). 빈 글('')과 구별한다.
--       기존 행은 건드리지 않는다(새 칸이 NULL 로 생길 뿐 값 채우기가 없다).
--       ALGORITHM=INSTANT 라 즉시 변경이 안 되는 서버면 표를 복사하지 않고 실패한다(DB-RELEASE-OPS §5.1).
--       과제별 원본(블록 구조)은 저장하지 않는다(W9). 다시 열면 저장된 글을 [과제명] 머리 줄로 나눈다(W10).
--       미처리사항 칸에는 인덱스를 더하지 않는다. 미처리사항으로 찾는 조회가 없다.
--    2) 검증(information_schema): 새 칸이 있고 mediumtext, NULL 허용이며 meeting 바로 뒤에 있다.
--    3) 구조 번호 24.
--
--  이 조각에는 DELETE 가 없고 UPDATE 는 끝의 구조 번호 갱신 하나다(키 칸 조건 WHERE, Workbench 안전 갱신 모드 1175 를 피한다).
--
--  권한: 이 조각은 권한을 주거나 거두지 않는다(배포 SQL 에서 금지, DB-RELEASE-OPS §5).
--    새 칸은 표가 그대로라 앱 계정의 SELECT, INSERT, UPDATE 가 새 칸에도 닿는다.
--
--  다시 돌리기: 안전하다.
--    - 구조 번호가 이미 24 이상이면 아무것도 하지 않는다(건너뛴 배포를 몰아서 올릴 때, 끝난 뒤 다시 돌릴 때).
--    - 앞선 실행이 중간에 멈췄으면 이어서 끝낸다. 칸은 information_schema 로 있는지 보고 없을 때만 더한다.
--    - 23 도 24 이상도 아니면 멈춘다(앞 판이 빠졌거나 손댄 값).
--
--  멈추는 방법: 저장 프로그램을 쓰지 않는다. 조건으로 실행할 문장을 고르고(PREPARE/EXECUTE),
--    조건이 틀리면 없는 표 이름을 SELECT 해 ERROR 1146 을 낸다. 그 표 이름이 멈춘 이유다.
--
--  앱 쪽 짝: DbGate.AppStructureVersion 24, 정본 schema-calendar.sql 의 cal_report_weekly(notendwork)와 시딩 24
--    (tests/release-sql.test.mjs, tests/weekly-blocks.test.mjs, tests/version-gate-host.test.mjs).
--  조각 규칙(DB-RELEASE-OPS §5.2): 변수는 @go, @skip, @g, @s 와 @m_ 만 쓴다(@r_ 는 감싸개 몫).
--    잠금 대기 상한(lock_wait_timeout)은 release SQL 맨 위에서 한 번 건다. 조각은 걸지 않는다.
-- =====================================================================

-- 1) 확인: 23 이면 올리고, 24 이상이면 건너뛴다. 올릴 때는 닫힌 상태(db_updating = 1)여야 한다
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @m_upd := (SELECT v FROM cal_schema_meta WHERE k = 'db_updating');
SET @go := (@m_cur <=> '23');
SET @skip := (@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 24);
SET @g := IF(@go OR @skip, 'DO 0',
             'SELECT 1 FROM `중단: v24 조각 - 구조 번호가 23 도 24 이상도 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(NOT @go OR @m_upd <=> '1', 'DO 0',
             'SELECT 1 FROM `중단: v24 조각 - 닫히지 않았다 - release SQL 로만 돌린다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '23 에서 24 로 올린다(주간보고 미처리사항)', '이미 24 이상이다. 건너뛴다') AS `v24 조각`;

-- 2) cal_report_weekly.notendwork: 없을 때만 더한다(MySQL 에는 ADD COLUMN IF NOT EXISTS 가 없다)
--    구조 변경 문장이라 트랜잭션으로 묶지 않는다(자동 확정된다). 중간에 멈추면 다시 돌릴 때 여기서 건너뛴다.
SET @m_ncol := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_report_weekly' AND COLUMN_NAME = 'notendwork');
SET @s := IF(@go AND @m_ncol = 0,
  'ALTER TABLE cal_report_weekly ADD COLUMN notendwork MEDIUMTEXT NULL AFTER meeting, ALGORITHM=INSTANT',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 3) 검증: 칸(형, NULL 허용, 자리). 틀리면 db_updating = 1 인 채로 멈춘다(앱은 계속 기다린다).
--    information_schema 로 다시 보는 이유: 이름이 같은 다른 모양의 칸이 이미 있으면 위 단계가 건너뛰기 때문이다.
SET @m_nty := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_report_weekly' AND COLUMN_NAME = 'notendwork'
                  AND COLUMN_TYPE = 'mediumtext' AND IS_NULLABLE = 'YES');
SET @m_npos := (SELECT COUNT(*) FROM information_schema.COLUMNS a JOIN information_schema.COLUMNS b
                   ON b.TABLE_SCHEMA = a.TABLE_SCHEMA AND b.TABLE_NAME = a.TABLE_NAME AND b.ORDINAL_POSITION = a.ORDINAL_POSITION + 1
                 WHERE a.TABLE_SCHEMA = DATABASE() AND a.TABLE_NAME = 'cal_report_weekly' AND a.COLUMN_NAME = 'meeting' AND b.COLUMN_NAME = 'notendwork');
SET @g := IF(NOT @go OR (@m_nty = 1 AND @m_npos = 1), 'DO 0',
             'SELECT 1 FROM `중단: v24 조각 검증 실패 - 미처리사항 칸의 형이나 자리가 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '주간보고에 미처리사항 칸을 더했다', '만들 것이 없다') AS `v24 미처리사항 칸`;

-- 4) 구조 번호 올리기: 23 일 때만 24 로. 이미 24 이상이면 0행이다.
--    db_updating 은 그대로 1 이다. 앱은 release SQL 의 마지막 열기까지 계속 기다린다.
UPDATE cal_schema_meta SET v = '24', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '23';

-- 5) 끝 확인: 구조 번호 24 이상
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @g := IF(@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 24, 'DO 0',
             'SELECT 1 FROM `중단: v24 조각 끝 확인 실패 - 구조 번호가 24 이상이 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
