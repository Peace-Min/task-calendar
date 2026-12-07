-- @migration from=25 to=26
-- =====================================================================
--  v26-project-ident.sql: 이관 조각, DB 구조 번호 25 에서 26 으로
--  과제의 표시 이름(docs/SAME-NAME-IDENT.md 3절, 2026-12-04 사용자 결정, 12/07 표시 이름으로 바꿈).
--  과제 표에 표시 이름 칸(ident_name)을 통상명칭 바로 뒤에 더한다.
-- =====================================================================
--
--  이 파일은 혼자 실행하지 않는다.
--    installer/publish-update.ps1(installer/release-sql.ps1)이 이 폴더의 조각을 구조 번호 순서로 이어 붙여
--    dist/installer/release-v<버전>.sql 하나를 만든다. 운영자는 그 파일만 받아 Workbench 에서 한 번 실행한다.
--    release SQL 이 확인과 닫기(db_updating = 1)를 한 뒤 조각을 돌리고, 끝에서 한 트랜잭션으로 연다.
--    조각은 닫지도 열지도 않는다(DB-RELEASE-OPS §5). 닫히지 않은 DB 에서 이 조각만 돌리면 첫 확인에서 멈춘다.
--
--  바꾸는 것:
--    1) project.ident_name VARCHAR(40) NOT NULL DEFAULT '' 를 common_name 바로 뒤에 더한다. 정본 schema-structure.sql 과 같은 자리, 같은 형.
--       적으면 앱 화면에서 통상명칭 대신 보이는 이름이다(관리자 입력, 30자, 빈 값은 ''이고 그때는 통상명칭). 회사로 나가는 글에는 쓰지 않는다.
--       DB 폭 40 은 여유다. 30자 상한은 앱과 호스트가 지킨다. 콜레이션은 표 기본(사람이 읽는 글이다). 인덱스는 더하지 않는다.
--       있던 과제는 모두 빈 값('')으로 생긴다. 옮길 데이터가 없다.
--       ALGORITHM=INSTANT 라 즉시 변경이 안 되는 서버면 표를 복사하지 않고 실패한다(DB-RELEASE-OPS §5.1).
--    2) 검증(information_schema): 새 칸이 있고 varchar(40), NULL 을 막고 기본값이 빈 값('')이며 common_name 바로 뒤에 있다.
--    3) 구조 번호 26.
--
--  이 조각에는 DELETE 가 없고 UPDATE 는 끝의 구조 번호 갱신 하나다(키 칸 조건 WHERE, Workbench 안전 갱신 모드 1175 를 피한다).
--
--  권한: 이 조각은 권한을 주거나 거두지 않는다(배포 SQL 에서 금지). 앱 계정은 이미 project 의 SELECT, INSERT, UPDATE 가 있다.
--    과제 최신화 도구(db/deploy/project-refresh)는 정해진 칸만 고치므로 ident_name 을 덮지 않는다. 새로 들어온 과제는 빈 값이다.
--
--  다시 돌리기: 안전하다.
--    - 구조 번호가 이미 26 이상이면 아무것도 하지 않는다(건너뛴 배포를 몰아서 올릴 때, 끝난 뒤 다시 돌릴 때).
--    - 앞선 실행이 중간에 멈췄으면 이어서 끝낸다. 칸은 information_schema 로 있는지 보고 없을 때만 더한다.
--    - 25 도 26 이상도 아니면 멈춘다(앞 판이 빠졌거나 손댄 값).
--
--  멈추는 방법: 저장 프로그램을 쓰지 않는다. 조건으로 실행할 문장을 고르고(PREPARE/EXECUTE),
--    조건이 틀리면 없는 표 이름을 SELECT 해 ERROR 1146 을 낸다. 그 표 이름이 멈춘 이유다.
--
--  앱 쪽 짝: DbGate.AppStructureVersion 26, 정본 schema-calendar.sql 의 시딩 26, schema-structure.sql 의 project
--    (tests/release-sql.test.mjs, tests/same-name-ident.test.mjs, tests/version-gate-host.test.mjs).
--  조각 규칙(DB-RELEASE-OPS §5.2): 변수는 @go, @skip, @g, @s 와 @m_ 만 쓴다(@r_ 는 감싸개 몫).
--    잠금 대기 상한(lock_wait_timeout)은 release SQL 맨 위에서 한 번 건다. 조각은 걸지 않는다.
-- =====================================================================

-- 1) 확인: 25 면 올리고, 26 이상이면 건너뛴다. 올릴 때는 닫힌 상태(db_updating = 1)여야 한다
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @m_upd := (SELECT v FROM cal_schema_meta WHERE k = 'db_updating');
SET @go := (@m_cur <=> '25');
SET @skip := (@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 26);
SET @g := IF(@go OR @skip, 'DO 0',
             'SELECT 1 FROM `중단: v26 조각 - 구조 번호가 25 도 26 이상도 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(NOT @go OR @m_upd <=> '1', 'DO 0',
             'SELECT 1 FROM `중단: v26 조각 - 닫히지 않았다 - release SQL 로만 돌린다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '25 에서 26 으로 올린다(과제 표시 이름)', '이미 26 이상이다. 건너뛴다') AS `v26 조각`;

-- 2) project.ident_name: 없을 때만 더한다(MySQL 에는 ADD COLUMN IF NOT EXISTS 가 없다)
--    구조 변경 문장이라 트랜잭션으로 묶지 않는다(자동 확정된다). 중간에 멈추면 다시 돌릴 때 여기서 건너뛴다.
SET @m_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project' AND COLUMN_NAME = 'ident_name');
SET @s := IF(@go AND @m_col = 0,
  'ALTER TABLE project ADD COLUMN ident_name VARCHAR(40) NOT NULL DEFAULT '''' AFTER common_name, ALGORITHM=INSTANT',
  'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;

-- 3) 검증: 칸(형, NULL 막음, 기본값 '', 자리). 틀리면 db_updating = 1 인 채로 멈춘다(앱은 계속 기다린다).
--    information_schema 로 다시 보는 이유: 이름이 같은 다른 모양의 칸이 이미 있으면 위 단계가 건너뛰기 때문이다.
SET @m_ity := (SELECT COUNT(*) FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project' AND COLUMN_NAME = 'ident_name'
                  AND COLUMN_TYPE = 'varchar(40)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = '');
SET @m_ipos := (SELECT COUNT(*) FROM information_schema.COLUMNS a JOIN information_schema.COLUMNS b
                  ON b.TABLE_SCHEMA = a.TABLE_SCHEMA AND b.TABLE_NAME = a.TABLE_NAME AND b.ORDINAL_POSITION = a.ORDINAL_POSITION + 1
                WHERE a.TABLE_SCHEMA = DATABASE() AND a.TABLE_NAME = 'project' AND a.COLUMN_NAME = 'common_name' AND b.COLUMN_NAME = 'ident_name');
SET @g := IF(NOT @go OR (@m_ity = 1 AND @m_ipos = 1), 'DO 0',
             'SELECT 1 FROM `중단: v26 조각 검증 실패 - 표시 이름 칸의 형, 기본값이나 자리가 다르다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SELECT IF(@go, '과제 표시 이름 칸을 더했다', '만들 것이 없다') AS `v26 표시 이름 칸`;

-- 4) 구조 번호 올리기: 25 일 때만 26 으로. 이미 26 이상이면 0행이다.
--    db_updating 은 그대로 1 이다. 앱은 release SQL 의 마지막 열기까지 계속 기다린다.
UPDATE cal_schema_meta SET v = '26', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '25';

-- 5) 끝 확인: 구조 번호 26 이상
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @g := IF(@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= 26, 'DO 0',
             'SELECT 1 FROM `중단: v26 조각 끝 확인 실패 - 구조 번호가 26 이상이 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
