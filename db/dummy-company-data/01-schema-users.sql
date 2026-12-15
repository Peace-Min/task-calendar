-- =====================================================================
--  가짜 회사 데이터 01: 사용자, 조직, 직급 표의 구조
--  MySQL 8.4 / InnoDB / utf8mb4_0900_ai_ci.
--
--  ★ 이 폴더(db/dummy-company-data)는 개발 PC 와 시험용 가짜 명부다. README.md 참고.
--    이 파일은 구조만 담는다. 열, 키, 제약, 표 COMMENT 는 실제 회사 데이터 폴더의 같은 파일과
--    글자까지 같아야 한다(tests/code-ids-db.test.mjs, tests/user-admin.test.mjs 가 이관 경로와 대조한다).
--    주석만 이 저장소에서 새로 썼다.
--
--  설계 요약
--   - 인증은 사내 보고 사이트가 하고, 이 표는 인가(무엇을 할 수 있나)만 맡는다. 비밀번호 열이 없다.
--   - 권한 축은 둘이고 서로 독립이다.
--       view_scope  남의 캘린더를 어디까지 보나 (self / unit_tree / all)
--       edit_role   과제 DB 를 고칠 수 있나     (viewer / editor / admin)
--     unit_tree 는 자기 소속 조직과 그 아래 전체다.
--   - 직급(title_code)은 표시와 정렬 전용이다. 권한 판정에 쓰지 않는다.
--   - 정체성은 이름이 아니라 번호다: app_user.user_id, org_unit.org_id, title_code.title_id.
--     이름(login_id, 조직 이름, 직급 이름)은 UNIQUE 로 남겨 로그인과 표시에 쓴다.
--   - 소속을 말하는 열은 org_unit.parent_id 와 app_user.org_id 둘뿐이다(이름 사본 없음).
--   - app_user.sort_order(명부 서열)는 앱이 관리한다. 시드는 값을 넣지 않고,
--     setup-taskcalendar 가 시딩 직후 직급 서열과 이름 순으로 한 번 채운다.
--   - view_scope, edit_role 은 앱이 분기하는 값이라 코드표가 아니라 CHECK 로 묶는다.
-- =====================================================================
SET NAMES utf8mb4;

-- 다시 돌려도 되게: 참조하는 쪽부터 지운다
DROP TABLE IF EXISTS app_user;
DROP TABLE IF EXISTS org_unit;
DROP TABLE IF EXISTS title_code;

-- ---------- 조직 (자기참조 트리) ----------
-- 번호(org_id)가 기본키라서 개명은 이 표의 name 한 행만 바꾸면 끝난다.
-- 번호는 02-seed-org.sql 이 명시 배정한다(AUTO_INCREMENT 는 새 조직을 더할 때의 편의일 뿐).
CREATE TABLE org_unit (
  org_id      SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(50)  NOT NULL,
  parent_id   SMALLINT UNSIGNED NULL DEFAULT NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (org_id),
  UNIQUE KEY uq_org_unit_name (name),
  KEY fk_org_parent_id (parent_id),
  CONSTRAINT fk_org_parent_id FOREIGN KEY (parent_id) REFERENCES org_unit(org_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
-- 아래 표 COMMENT 는 이관 경로가 만드는 COMMENT 와 글자까지 같아야 한다(구조 대조가 information_schema 로 본다).
  COMMENT='조직 트리. PK=org_id(내부 정체성) · name=UNIQUE. 계층 정본은 parent_id 하나 — 이름 미러 없음.';

-- ---------- 직급 (표시와 정렬 전용) ----------
-- 번호(title_id)가 기본키이고 name 은 UNIQUE 라벨이다. app_user.title_id 가 번호로 가리킨다.
-- 번호는 02-seed-org.sql 이 명시 배정한다.
CREATE TABLE title_code (
  title_id    SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(30)  NOT NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (title_id),
  UNIQUE KEY uq_title_code_name (name),
  CONSTRAINT chk_title_code_name   CHECK (name <> ''),
  CONSTRAINT chk_title_code_active CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='직급 코드. PK=title_id, name=UNIQUE 라벨. 표시와 정렬 전용, 권한 판정에 쓰지 않는다.';

-- ---------- 사용자 (비밀번호 없음) ----------
-- user_id 는 캘린더 표(cal_*)가 사람을 가리키는 번호다. 타입이 cal_* 의 user_id 와 정확히 같아야 FK 가 선다.
-- login_id 는 로그인에 쓰는 값이고 UNIQUE 다. sort_order 는 title_id 바로 뒤에 둔다(이관 경로와 열 순서가 같아야 한다).
CREATE TABLE app_user (
  user_id     SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  login_id    VARCHAR(50)  NOT NULL,
  name        VARCHAR(50)  NOT NULL,
  title_id    SMALLINT UNSIGNED NULL DEFAULT NULL,
  sort_order  INT UNSIGNED      NULL DEFAULT NULL,
  org_id      SMALLINT UNSIGNED NULL DEFAULT NULL,
  view_scope  VARCHAR(20)  NOT NULL DEFAULT 'self',
  edit_role   VARCHAR(20)  NOT NULL DEFAULT 'viewer',
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_app_user_login_id (login_id),
  KEY fk_user_org_id (org_id),
  KEY ix_user_active (is_active),
  KEY ix_user_title_id (title_id),
  CONSTRAINT fk_user_title_id FOREIGN KEY (title_id) REFERENCES title_code(title_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_user_org_id FOREIGN KEY (org_id) REFERENCES org_unit(org_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_view_scope CHECK (view_scope IN ('self','unit_tree','all')),
  CONSTRAINT chk_edit_role  CHECK (edit_role  IN ('viewer','editor','admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
-- 위 org_unit 과 같은 이유로 이 표 COMMENT 도 이관 경로와 글자까지 같다(그래서 손대지 않는다).
  COMMENT='사용자. 인증은 netcus, 여기는 인가만. 비밀번호 컬럼 없음. 소속 정본은 org_id 하나 — 이름 미러 없음.';

-- user_id 는 다시 발급하지 않는다. 03-seed-users.sql 이 번호를 명시해 넣는다.
-- 새 사람은 03 에 지금 최대값 + 1 을 손으로 적는다(AUTO_INCREMENT 에 맡기면 중간 삽입이 뒷번호를 민다).
