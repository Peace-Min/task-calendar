-- =====================================================================
--  가짜 회사 데이터 05: 앱 계정(taskmgr_app)에 사용자, 조직, 직급 표 권한을 준다
--  선행: 01-schema-users.sql (표가 있어야 GRANT 할 수 있다)
--
--  ★ 이 폴더(db/dummy-company-data)는 개발 PC 와 시험용 가짜 명부다. README.md 참고.
--    권한은 구조라서 실제 회사 데이터 폴더의 같은 파일과 문장(GRANT 대상, 권한 종류)이 같아야 한다.
--    tests/user-admin.test.mjs, tests/org-title-host.test.mjs, tests/trash-host.test.mjs 가 이 파일을 읽는다.
--
--  권한 분포
--   - app_user: SELECT, INSERT, UPDATE, DELETE.
--       등록, 수정, 퇴사 처리는 관리자가 앱에서 한다(docs/USER-ADMIN.md).
--       DELETE 는 휴지통 관문(ProjectDb.DeleteTrashAsync) 한 곳을 위한 것이다. 퇴사는 is_active=0 이고 행은 남는다.
--       캘린더 기록이 한 건이라도 있는 사람은 FK(RESTRICT) 때문에 애초에 지워지지 않는다(docs/TRASH-DELETE.md).
--   - org_unit, title_code: SELECT, INSERT, UPDATE. DELETE 는 주지 않는다(숨김 is_active=0 까지, docs/ORG-TITLE-ADMIN.md).
--
--  스키마는 DATABASE() 로 잡는다. 대상 DB 를 고른 채 돌린다(setup-taskcalendar 가 그렇게 돌린다).
--  taskmgr_app 이 아직 없는 서버에서는 아무것도 하지 않고 지나간다.
-- =====================================================================
SET NAMES utf8mb4;

SET @has_app := (SELECT COUNT(*) FROM mysql.user WHERE user = 'taskmgr_app' AND host = '%');

-- app_user: 직원 관리(등록, 수정, 퇴사)와 휴지통 삭제
SET @sql := IF(@has_app > 0,
  CONCAT('GRANT SELECT, INSERT, UPDATE, DELETE ON `', DATABASE(), '`.app_user   TO ''taskmgr_app''@''%'''), 'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

-- org_unit, title_code: 직급과 소속 관리(추가, 개명, 숨김과 복구, 순서). 삭제 권한 없음
SET @sql := IF(@has_app > 0,
  CONCAT('GRANT SELECT, INSERT, UPDATE ON `', DATABASE(), '`.org_unit   TO ''taskmgr_app''@''%'''), 'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

SET @sql := IF(@has_app > 0,
  CONCAT('GRANT SELECT, INSERT, UPDATE ON `', DATABASE(), '`.title_code TO ''taskmgr_app''@''%'''), 'DO 0');
PREPARE st FROM @sql; EXECUTE st; DEALLOCATE PREPARE st;

FLUSH PRIVILEGES;

-- 확인
--   SHOW GRANTS FOR 'taskmgr_app'@'%';
