-- =====================================================================
--  과제 트랙 구조 DDL(배포와 새 DB 구축용, 더미 시드 없음)
--  MySQL 8.0.16+ / InnoDB / utf8mb4. setup-taskcalendar.ps1 의 [2] 가 이 파일을 그대로 흘려 넣는다.
--  ※ 데이터는 이 파일이 채우지 않는다(코드표 기본 행만 넣는다). 과제는 setup 이 원본 taskmgr 에서 옮긴다.
--  ※ 과제 트랙 구조의 정본은 이 파일 하나다(옛 db/schema.sql 은 2026-10-15 에 지웠다).
--  ※ 2026-10-15 코드표 번호 키 전환(docs/CODE-TABLE-IDS.md, schema_version 13):
--     발주처, 구분, 상태는 번호(customer_id, section_id, status_id)가 기본키이고 이름은 UNIQUE 라벨이다.
--     project 는 번호로 가리킨다. 개명은 그 표의 name 한 행만 바꾸면 되고 화면은 조인으로 따라온다.
--     같은 전환을 이미 데이터가 있는 DB 에 하는 것은 migrate-2026-10-15-code-ids.sql 이다.
--     두 경로의 결과(열, 인덱스, 외래키, CHECK, 표 COMMENT)는 글자까지 같아야 한다.
--  ※ 2026-10-21 회의실 공용화(docs/SHARED-ROOMS.md, 구조 번호 15): 회사 공용 회의실 목록 room_code 를 둔다.
--     사람마다 따로 두던 cal_room 을 대신한다. 어떤 표도 가리키지 않는다(일정의 장소는 글자로 저장된다).
--     같은 변경을 이미 데이터가 있는 DB 에 하는 것은 이관 조각 migrations/v15-shared-rooms.sql 이다.
--  ※ 2026-10-22 월간보고(docs/MONTHLY-REPORT-PLAN.md §6.5, 구조 번호 17): project.dev_start_date(개발시작일)를
--     end_date 와 dev_end_date 사이에 두고, 둘 다 있을 때 시작이 종료보다 늦지 않게 CHECK 를 건다.
--     같은 변경을 이미 데이터가 있는 DB 에 하는 것은 이관 조각 migrations/v17-monthly-report.sql 이다.
--     과제별 개발 일정 그림 표(project_schedule_image)는 app_user 도 가리켜서 schema-calendar.sql 에 있다(16번 표).
--  ※ 2026-10-26 과제 순서(docs/PROJECT-ADMIN-UX.md §1.1, 구조 번호 19): project.sort_no(그 구분 안의 순서)를 status_id 와
--     note 사이에 둔다. 구분, 상태와 날짜는 서로 묶이지 않는다(§1.4). 코드표 표 설명에서 고정 번호 문구를 지웠다.
--     같은 변경을 이미 데이터가 있는 DB 에 하는 것은 이관 조각 migrations/v19-project-order.sql 이다.
--  ※ 2026-12-04 과제 표시 이름(docs/SAME-NAME-IDENT.md 3절, 구조 번호 26, 12/07 표시 이름으로 바꿈): project.ident_name(앱 화면에서 통상명칭 대신 보이는 이름)을
--     common_name 바로 뒤에 둔다. 빈 값은 '' 이고(그때는 통상명칭) 30자 상한은 앱과 호스트가 지킨다. 인덱스와 UNIQUE 는 없다.
--     같은 변경을 이미 데이터가 있는 DB 에 하는 것은 이관 조각 migrations/v26-project-ident.sql 이다.
--  주의: 맨 위 DROP 은 처음부터 다시 짓기 위한 것이다. 데이터가 있는 DB 에 다시 돌리면 지워진다.
-- =====================================================================
SET NAMES utf8mb4;

DROP VIEW  IF EXISTS v_calendar_category;
DROP VIEW  IF EXISTS v_project_label;
DROP VIEW  IF EXISTS v_project_full;
DROP TABLE IF EXISTS project;          -- customer/section_code/status_code를 FK로 참조하므로 먼저 삭제
DROP TABLE IF EXISTS project_status;
DROP TABLE IF EXISTS project_type;
DROP TABLE IF EXISTS customer;
DROP TABLE IF EXISTS section_code;
DROP TABLE IF EXISTS status_code;
DROP TABLE IF EXISTS room_code;        -- 참조하는 표가 없다(순서 무관)

-- ---------- 발주처 마스터 ----------
CREATE TABLE customer (
  customer_id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT, -- 발주처 번호(기본키). project.customer_id 가 가리킨다
  name        VARCHAR(100) NOT NULL,             -- 발주처 이름(라벨). UNIQUE, 개명은 이 한 행만 바꾼다
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,   -- 소프트 삭제(0=숨김)
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (customer_id),
  UNIQUE KEY uq_customer_name (name),            -- 옛 기본키(name)가 하던 중복 막기(ai_ci, 대소문자만 다른 이름도 막는다)
  CONSTRAINT chk_customer_name   CHECK (name <> ''),
  CONSTRAINT chk_customer_active CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='발주처 마스터. PK=customer_id, name=UNIQUE 라벨. Admin 관리.';

-- ---------- 구분(section) 코드표. project.section_id 가 가리킨다 ----------
--  번호는 기본 행만 정해 둔다(아래 시드). 2026-10-26 부터 어느 번호에도 동작이 묶이지 않는다(PROJECT-ADMIN-UX §1.4).
CREATE TABLE section_code (
  section_id  SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(50)  NOT NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (section_id),
  UNIQUE KEY uq_section_code_name (name),
  CONSTRAINT chk_section_code_name   CHECK (name <> ''),
  CONSTRAINT chk_section_code_active CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='구분 코드. PK=section_id, name=UNIQUE 라벨. Admin 관리.';

-- ---------- 상태(status) 코드표. project.status_id 가 가리킨다 ----------
--  번호는 기본 행만 정해 둔다(아래 시드). 앱은 번호로 색만 정한다(1 진행중 초록, 2 종료 회색, 3 1차 납품완료 파랑). 숨기거나 지울 수 있다.
CREATE TABLE status_code (
  status_id   SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(50)  NOT NULL,
  sort_order  INT          NOT NULL DEFAULT 0,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (status_id),
  UNIQUE KEY uq_status_code_name (name),
  CONSTRAINT chk_status_code_name   CHECK (name <> ''),
  CONSTRAINT chk_status_code_active CHECK (is_active IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='상태 코드. PK=status_id, name=UNIQUE 라벨. Admin 관리.';

-- ---------- 회의실(room) 코드표. 회사 공용 장소 추천 목록(2026-10-21, docs/SHARED-ROOMS.md) ----------
--  관리자만 관리 화면에서 고친다(ProjectDb 의 회의실 쓰기는 OpenAdminAsync). 일반 사용자는 loadCodes 로 읽기만 한다.
--  ★ 어떤 표도 이 번호를 가리키지 않는다. 일정의 장소(cal_entry.location)는 자유 글자다. 그래서 숨김(is_active)과
--    휴지통이 없고, 지우면 바로 지운다(이미 적힌 일정의 장소 글자는 그대로 남는다).
CREATE TABLE room_code (
  room_id     SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT, -- 회의실 번호(기본키). 관리 화면의 이름변경, 삭제, 순서가 이 번호로 가리킨다
  name        VARCHAR(40)  NOT NULL,             -- 회의실 이름(라벨). UNIQUE(ai_ci: 대소문자만 다른 이름도 막는다)
  sort_order  INT          NOT NULL,             -- 장소 칸 추천 순서(10, 20, 30 …). 추가는 MAX+10
  created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (room_id),
  UNIQUE KEY uq_room_code_name (name),
  CONSTRAINT chk_room_code_name CHECK (name <> '')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='회의실 코드. PK=room_id, name=UNIQUE 라벨. 회사 공용 장소 추천 목록. Admin 관리.';

-- ---------- 과제(핵심 엔티티) ----------
CREATE TABLE project (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,  -- 내부 PK(대리키)
  uid           CHAR(36)     NOT NULL DEFAULT (UUID()), -- 외부 안정 참조키(assign-once). 일정은 db-<uid>로 참조
  section_id    SMALLINT UNSIGNED NOT NULL,            -- 구분 (FK -> section_code.section_id)
  customer_id   SMALLINT UNSIGNED NOT NULL,            -- 발주처 (FK -> customer.customer_id)
  project_name  VARCHAR(200) NOT NULL,                 -- 사업명
  contract_name VARCHAR(200) NOT NULL DEFAULT '',      -- 계약명(빈값=''; NULL 금지)
  common_name   VARCHAR(200) NOT NULL DEFAULT '',      -- 통상명칭(빈값=''; NULL 금지)
  ident_name    VARCHAR(40)  NOT NULL DEFAULT '',      -- 표시 이름(구조 26). 적으면 앱 화면에서 통상명칭 대신 보인다(관리자 입력, 30자, 빈값=''). 회사로 나가는 글에는 쓰지 않는다
  start_date    DATE         NULL,                     -- 계약시작일(미정=NULL)
  end_date      DATE         NULL,                     -- 계약종료일(미정=NULL)
  dev_start_date DATE        NULL,                     -- 개발시작일(월간보고 과제 수행 기간의 시작. 계약시작일과 별개. 미정=NULL)
  dev_end_date  DATE         NULL,                     -- 개발종료일(개발 완료 목표·실제. 계약종료일과 별개. 미정=NULL)
  status_id     SMALLINT UNSIGNED NULL DEFAULT NULL,   -- 상태 (FK -> status_code.status_id; NULL 은 상태 없음)
  sort_no       INT UNSIGNED NULL,                     -- 그 구분 안의 순서(1 부터, 화면 No). NULL 은 맨 뒤. 새 과제, 구분을 바꾼 과제, 되살린 과제는 맨 뒤(앱)
  note          VARCHAR(500) NOT NULL DEFAULT '',      -- 비고(관리 화면 전용; 캘린더·보고서 미노출). 빈값=''
  is_active     TINYINT(1)   NOT NULL DEFAULT 1,       -- 소프트 삭제(0=숨김)
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_project_uid (uid),                     -- 외부 참조 무결성(assign-once). 과제 정체성은 uid
  -- 이름 기반 하드 유니크 없음(실데이터 정당 중복 다수). 실수 중복은 앱 소프트 경고로. 근거: db/TABLE-DESIGN.md §4(ADR-21).
  KEY ix_project_customer_id (customer_id),            -- 발주처 조회와 소프트경고 후보 조회, FK 받침
  KEY ix_project_section_id  (section_id),
  KEY ix_project_status_id   (status_id),
  KEY ix_project_active      (is_active),
  -- 번호는 바뀌지 않으므로 갱신 전파(CASCADE)가 필요 없다. 코드 행 삭제는 쓰는 과제가 있으면 막는다.
  CONSTRAINT fk_project_customer_id FOREIGN KEY (customer_id) REFERENCES customer(customer_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_project_section_id FOREIGN KEY (section_id) REFERENCES section_code(section_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_project_status_id FOREIGN KEY (status_id) REFERENCES status_code(status_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_project_active CHECK (is_active IN (0,1)),
  -- 개발 기간 순서: 둘 다 있을 때만 본다(한쪽이 미정이면 통과). 이관 조각 v17 과 글자까지 같다.
  CONSTRAINT chk_project_dev_dates CHECK (dev_start_date IS NULL OR dev_end_date IS NULL OR dev_start_date <= dev_end_date)
  -- 계약일 순서 CHECK(start_date <= end_date)는 아직 걸지 않는다. 실데이터를 확인한 뒤 정한다(CODE-TABLE-IDS §8-4).
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='과제 마스터. DB 원본. 코드는 번호 참조(customer_id, section_id, status_id), is_active=소프트삭제.';

-- 코드표 시드(참조 데이터, 더미 아님). project INSERT 전에 있어야 FK 가 성립한다.
--  ★ 번호를 명시한다(org_id 와 같은 방식). 2026-10-26 부터 앱은 상태 번호로 색만 정한다(PROJECT-ADMIN-UX §1.4).
--    이름은 바꿀 수 있고, 행을 숨기거나 지울 수도 있다.
--  ★ setup-taskcalendar.ps1 과 migrate-2026-10-15-code-ids.sql 이 이 두 줄을 고정 번호 지도로 쓴다.
--    번호나 이름을 고칠 때는 세 곳이 함께 움직인다(tests/code-ids-db.test.mjs 가 대조한다).
INSERT INTO section_code (section_id, name, sort_order) VALUES
  (1, '일반계약', 10), (2, '선진행', 20), (3, '사업부관리', 30);
INSERT INTO status_code (status_id, name, sort_order) VALUES
  (1, '진행중', 10), (2, '종료', 20), (3, '1차 납품완료', 30), (4, '미정', 40);
