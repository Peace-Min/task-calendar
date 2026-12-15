-- =====================================================================
--  가짜 회사 데이터 04: 권한(view_scope, edit_role)과 재직 상태
--  ★ 이 폴더(db/dummy-company-data)는 개발 PC 와 시험용 가짜 명부다. 실존 인물, 실제 조직, 실제 로그인 ID 가 없다.
--    실제 회사 데이터로 DB 를 세울 때는 setup-taskcalendar 에 -CompanyDataDir 로 실제 폴더를 준다(README.md).
--  03 이 넣은 사람에게 UPDATE 한다. 모든 UPDATE 는 키 열(user_id) 조건이 있다(Workbench 안전 갱신 모드 1175 방지).
--  먼저 시드 범위(1~89) 전원을 기본값(self, viewer, 재직)으로 되돌린 뒤 아래 경우만 바꾼다. 다시 돌리면 같은 상태가 된다.
--
--   관리자(전체 보기, admin)        : 58      (개발 PC 위젯의 로그인 계정 zzd058, 시험 루프가 이 계정으로 돈다)
--                                     관리자는 이 한 명뿐이어야 한다. loop-user-admin C17 이 '활성 관리자 1명' 순간을 만든다.
--   본부 편집자(조직 이하, editor)   : 2, 3, 4, 5
--   팀장 열람(조직 이하, viewer)     : 6, 7, 8, 9, 10, 11, 12
--   일반 편집자(본인, editor)        : 20, 41, 66
--   전체 열람(전체 보기, viewer)     : 1, 50
--   퇴사(is_active 0)                : 15, 44, 77, 89
--   나머지                           : 본인만 보기, viewer
-- =====================================================================
SET NAMES utf8mb4;

UPDATE app_user SET view_scope = 'self', edit_role = 'viewer', is_active = 1 WHERE user_id BETWEEN 1 AND 89;

UPDATE app_user SET view_scope = 'all',       edit_role = 'admin'  WHERE user_id IN (58);
UPDATE app_user SET view_scope = 'unit_tree', edit_role = 'editor' WHERE user_id IN (2, 3, 4, 5);
UPDATE app_user SET view_scope = 'unit_tree', edit_role = 'viewer' WHERE user_id IN (6, 7, 8, 9, 10, 11, 12);
UPDATE app_user SET view_scope = 'self',      edit_role = 'editor' WHERE user_id IN (20, 41, 66);
UPDATE app_user SET view_scope = 'all',       edit_role = 'viewer' WHERE user_id IN (1, 50);

UPDATE app_user SET is_active = 0 WHERE user_id IN (15, 44, 77, 89);

-- 가드: 재직 중인 관리자가 한 명도 없으면 멈춘다(아무도 관리 화면에 못 들어간다)
SET @adm := (SELECT COUNT(*) FROM app_user WHERE edit_role = 'admin' AND is_active = 1);
SET @g := IF(@adm > 0, 'DO 0',
  'SELECT 1 FROM `중단: 재직 중인 관리자가 없다(04 확인)`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
