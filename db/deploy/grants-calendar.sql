-- ============================================================================
--  캘린더 테이블 앱 계정 권한 (taskmgr_app): GRANT 단일 소스
--  MySQL 8.0.16+ / taskmgr DB. 지금(개인 PC)·나중(서버) 동일하게 실행.
-- ----------------------------------------------------------------------------
--  선행 조건 두 가지. 어기면 이 파일은 그 줄에서 시끄럽게 멈춘다:
--    1) 계정이 있을 것    (db/deploy/create-app-user.sql 이 CREATE USER 를 한다)
--    2) cal_* 테이블이 있을 것 (db/deploy/schema-calendar.sql 이 만든다. 개수는 그 파일의
--       CREATE TABLE 목록이 정본이다. 여기에 숫자를 적으면 표가 늘 때마다 뒤처진다)
--       배포 순서: schema-calendar.sql → 이 파일.
--  ※ 2026-08-11 결정으로 감사 트리거(triggers-calendar.sql)는 폐지됐다. 예전에는 '트리거가 먼저
--    적용돼 있을 것'이 세 번째 선행 조건이자 아래 DELETE 부여의 근거였다. 그 근거는 이제 없다.
--    무엇이 그 자리를 대신하는지는 아래 ★★ 절에 정직하게 적어 두었다.
--  ※ 이 파일은 계정을 만들지 않는다. 비밀번호를 여기 다시 박지 않기 위해서다
--    (비번이 두 파일에 흩어지면 둘이 어긋난 채로 배포되는 사고가 난다).
--
--  ★ 가드(계정/테이블 존재 확인)를 일부러 넣지 않았다. MySQL 이 이미 시끄럽게 실패한다.
--    실측(MySQL 8.4.9): 없는 테이블에 GRANT → ERROR 1146,
--                      없는 계정에 GRANT → ERROR 1410,
--    두 경우 모두 배치 실행이 그 줄에서 중단되고 뒤 문장은 실행되지 않는다.
--    taskmgr-company-data/05-grants.sql 은 '계정 없으면 조용히 건너뜀' 패턴이지만
--    여기서는 따르지 않는다. 캘린더는 권한이 하나만 빠져도 앱이 런타임 ERROR 1142 로
--    죽고, 그건 사용자가 자기 일정을 저장하지 못한 뒤에야 드러난다.
--    배포 중에 시끄럽게 실패하는 쪽이 훨씬 싸다.
-- ----------------------------------------------------------------------------
--  ★★ 이 파일은 create-app-user.sql 의 관례를 의도적으로 깬다. DELETE 를 준다.
--
--    create-app-user.sql:7-8 은 "앱이 실제로 쓰는 SQL 동사 = SELECT/INSERT/UPDATE,
--    소프트삭제는 UPDATE is_active=0 이라 DELETE 불필요" 라고 적었다.
--    그 근거는 과제 테이블(project/customer/…)에만 성립한다. 거기엔 is_active 가 있다.
--    캘린더 테이블에는 소프트삭제가 없다. 일정, 할일, 과제, 회의실, 공수, 예외일, 커밋은
--    전부 '행을 지우는' 것이 정상 동작이고, 값 0/빈 문자열은 0 저장이 아니라 행 삭제다.
--    → 그 관례를 글자대로 캘린더에 옮기면 앱의 모든 삭제 UI 가 ERROR 1142 로 실패한다.
--    그래서 아래에는 테이블마다 '왜 그 동사를 주는지 / 왜 DELETE 를 안 주는지'를
--    실제 코드 위치와 함께 한 줄씩 남긴다. 근거 없이 동사를 늘리지 말 것.
--
--    ★ 위험과 상쇄를 정직하게 적는다(2026-08-11 갱신).
--
--    - DELETE 를 주는 진짜 이유는 '삭제가 정상 동작이라서' 다. 감사로 상쇄되니까 준 것이 아니다.
--      안 주면 앱의 모든 삭제 UI 가 런타임 ERROR 1142 로 죽고, 그건 사용자가 자기 일정을
--      지우려다 실패한 뒤에야 드러난다. 즉 DELETE 는 선택이 아니라 이 앱이 동작하기 위한 최소치다.
--
--    - 위험은 그대로다: 계정 비밀번호는 배포본에 담겨 전 사용자 PC 에 퍼진다(노출 전제).
--      노출된 자격으로 붙은 사람은 자기 것이든 남의 것이든 캘린더 행을 지울 수 있다.
--
--    - 그 위험을 상쇄하는 것은 무엇인가. **주간 mysqldump 백업 + binlog** 뿐이다.
--      한때는 §7.5 감사 트리거(DEFINER 로 cal_audit_trash 에 삭제/수정 전 이미지를 적재)가
--      상쇄 근거였다. 2026-08-11 에 폐지했다: 휴지통이 감사 대상과 같은 DB 안에 있어 서버가
--      죽으면 함께 죽고(복구에 무력), schema-calendar.sql 을 다시 돌릴 때마다 DROP TABLE 이
--      트리거를 경고 없이 함께 지워 '보호받는 줄 알았는데 아닌' 상태가 조용히 만들어졌다.
--      ★ 그러므로 지금 상태를 있는 그대로 적으면 이렇다:
--          '지운 흔적'을 실시간으로 남기는 장치는 없다. 되돌리는 수단만 있다(백업·binlog).
--          누가 지웠는지는 알 수 없고, 무엇이 언제 사라졌는지는 덤프 대조로만 알 수 있다.
--      없는 방어를 있다고 적지 않기 위해 이 문단을 남긴다. 실시간 감사가 필요해지면 그 자리는
--      이 DB 가 아니라 API 서버 계층이다(앱이 DB 에 직접 붙는 구조에서는 둘 데가 없다).
--      ※ binlog 는 서버 설정이라 이 파일이 보장하지 못한다. 배포 서버에서 직접 확인할 것:
--          SELECT @@log_bin, @@binlog_expire_logs_seconds;   -- 1 / 2592000(=30일) 이어야 한다
--        (개발 PC MySQL 8.4.9 에서는 1 / 2592000 으로 실측. 배포 서버는 별개다. 반드시 다시 볼 것)
-- ----------------------------------------------------------------------------
--  호스트 제한 (설계 §7.3: 아직 '%' 다. 배포 시 사내 대역으로 좁힐 것):
--    이 파일의 계정 표기는 전부 'taskmgr_app'@'%' 한 형태로만 쓴다. 배포 스크립트가
--    한 줄로 치환할 수 있게 하기 위해서다:
--      $sql = (Get-Content grants-calendar.sql -Raw) -replace "@'%'", "@'$AppHost'"
--      $sql | Set-Content grants-calendar.applied.sql -Encoding utf8
--    주의 1) 호스트가 다르면 MySQL 에서는 아예 다른 계정이다
--            ('taskmgr_app'@'%' ≠ 'taskmgr_app'@'192.168.0.%').
--            create-app-user.sql 의 CREATE USER 호스트도 같이 바꿔야 한다.
--    주의 2) 서버 PC 자신에서 돌릴 이관/배치 도구용으로 @'localhost' 계정을 따로 둘지는
--            아직 정해지지 않았다(미결, 사내 대역과 함께 사람이 결정).
-- ----------------------------------------------------------------------------
--  ★ 2026-08-24 키 전환(login_id/문자열 id → user_id/<표>_no)과 이 파일의 관계
--    schema-calendar.sql 머리말이 *"컬럼 단위 부여가 있다면 컬럼 이름이 바뀌었다. 배포 전에 그
--    파일을 직접 열 것"* 이라며 가리키는 파일이 여기다. **직접 열어 확인한 답: 컬럼 단위 GRANT 는
--    0건이다.** 아래 부여는 전부 `ON taskmgr.<표>` 표 단위라, 키가 바뀌어도 고칠 GRANT 문이 없다.
--    실측(2026-08-24, 실 taskmgr):
--      information_schema.COLUMN_PRIVILEGES WHERE GRANTEE LIKE '%taskmgr_app%'  → 0행
--      mysql.columns_priv                   WHERE User='taskmgr_app'           → 0행
--    바뀐 것은 **주석뿐**이고 이번 라운드에 전수 고쳤다(cal_entry_except 의 PK 표기, rev ODKU 의
--    키 컬럼, app_user 를 읽는 근거, cal_task_hours 의 FK 판정).
--    ※ 앞으로도 컬럼 단위(`GRANT SELECT (col) ON …`)로 내려가지 말 것. 키가 한 번 더 바뀌면 GRANT 가
--      없는 컬럼을 가리키게 되는데, 그건 배포 때 실패하지 않고 앱이 첫 조회에서 ERROR 1142 로 죽는다.
--      표 단위를 유지하면 이 문제 자체가 생기지 않는다.
-- ============================================================================
SET NAMES utf8mb4;

-- ---------- 과제(카테고리) ----------
-- DELETE 필요: 개인 과제 삭제(deleteCategory, task-calendar-prototype.html:4511-4526)와
--   공식 과제 구독 해제(unsubscribeDbCat, :4280-4287) 두 경로가 실재한다.
--   설계 §7.3 표는 이 테이블을 DELETE 금지 대상에 넣었지만, 글자대로 부여하면 두 UI 가
--   ERROR 1142 로 실패한다 → 문서보다 코드를 따른다. (설계 §7.3 의 금지를 뒤집는 근거는 '이 UI 가
--   실재한다'이지 '감사로 상쇄된다'가 아니다. 상쇄 얘기는 머리말 ★★ 절을 볼 것)
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_category TO 'taskmgr_app'@'%';

-- ---------- 일정 ----------
-- DELETE 필요: deleteEntry(:4483) 호출부 6곳 + 가져오기 '교체'/초기화의 전량 삭제.
--   (git 재수집 경로는 2026-10-26 Git, SVN 삭제로 없어졌다)
-- UPDATE 는 일정 편집뿐 아니라 과제 삭제 시 소속 일정의 categoryId(DB 컬럼 이름은 cal_entry.cat_no 다)를
--   NULL 로 미는 데도 쓴다(:4512).
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_entry TO 'taskmgr_app'@'%';

-- ---------- 반복 일정의 예외일 ----------
-- UPDATE 를 주지 않는다: PK(user_id, entry_no, except_date) 가 곧 행의 전부라 '수정'이라는
--   개념이 없다. 날짜를 바꾸는 것은 삭제 후 삽입이다. 없는 동사를 주면 나중에 누군가
--   UPDATE 경로를 만들어 낙관적 잠금을 우회할 여지만 생긴다.
--   ※ 2026-08-24 정정. 여기에는 PK(login_id, entry_id, except_date) 라고 적혀 있었다. 키 전환 전
--     표기다. 컬럼 이름만 바뀌었고 '행 전체가 곧 키' 라는 근거는 그대로다
--     (실측: PK = user_id, entry_no, except_date).
-- DELETE 필요: 예외 추가(:10152/:10493)의 반대 동작 + 반복 주기가 바뀌면 기존 예외가
--   의미를 잃어 전량 비운다(:5671-5675).
GRANT SELECT, INSERT, DELETE ON taskmgr.cal_entry_except TO 'taskmgr_app'@'%';

-- ---------- (커밋 목록: 폐지) ----------
-- cal_entry_commit 은 2026-10-26 Git, SVN 삭제(구조 번호 18, 이관 조각 v18-remove-git.sql)로 표째 없앴다. 권한도 주지 않는다.
--   이미 이 표에 권한을 준 DB(개발 PC 의 최소 권한 앱 계정)는 root 가 그 표 권한을 거두어 정리한다
--   (표가 지워져도 표 권한 줄은 남는다. 남아도 해는 없다).

-- ---------- 할 일 ----------
-- DELETE 필요: deleteTodo(:8809) 호출부 3곳. (완료 토글·본문 수정은 UPDATE)
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_todo TO 'taskmgr_app'@'%';

-- ---------- 기간 할일의 날짜별 설명 ----------
-- DELETE 필요: normalizeTodoDayNotes(:8757-8766)가 updateTodo 마다 빈 값과 기한 범위를
--   벗어난 날짜를 탈락시킨다. 부모 할일은 살아 있는데 자식 행만 사라지는 경우가 정상 경로다.
--   (부모를 지울 때의 자식 정리는 FK ON DELETE CASCADE 가 하므로 이 권한과 무관하다)
-- UPDATE 는 주지 않는다(2026-10-15, §8-3). 호스트는 할 일의 날짜별 설명을 지운 뒤 다시 넣는다(CalendarWriteDb.cs).
GRANT SELECT, INSERT, DELETE ON taskmgr.cal_todo_day_note TO 'taskmgr_app'@'%';

-- ---------- 장소(회의실) 목록 ----------
-- cal_room 은 2026-10-21 에 없앴다(회의실 공용화, 구조 번호 15, docs/SHARED-ROOMS.md). 회사 공용 목록 room_code 는
--   cal_* 가 아니라 과제 트랙 코드표라 그 권한은 create-app-user.sql(과 server-app-account.sql)에 있다.

-- ---------- (날짜 × 과제) 투입 시간 ----------
-- cal_task_hours 는 구조 22(2026-11-06, docs/DB-V22-REPORT-HOURS.md)에서 표째 지웠다. 권한 줄도 뺐다.
--   지운 표의 표 단위 권한 줄은 mysql.tables_priv 에 남을 수 있으나 동작에는 영향이 없다(정리는 root 가 따로, 선택).

-- ---------- 날짜별 근태·초과시간 ----------
-- ★ DELETE 필요: '미기록으로 되돌리기' 가 UPDATE 가 아니라 **행 삭제**다.
--   setAttendance() 는 빈 값·미지 코드가 오면 `delete m[date]` 로 그 날 기록을 지운다
--   (드롭다운의 '(미기록)' 을 고르는 것이 정확히 이 경로다. 일상 조작이지 예외 경로가 아니다).
--   chk_cal_attendance_status 가 ''를 3819 로 거부하므로 "status=''로 UPDATE" 는 대안이 될 수 없고,
--   DELETE 가 막히면 사용자는 한 번 적은 근태를 영영 못 지운다. 그 값은 회사 일간보고로 나간다.
--   INSERT/UPDATE 는 근태를 새로 적거나 코드·초과시간을 바꾸는 통상 경로다.
-- ※ 옛 cal_task_hours(구조 22 에서 지움)의 '0 = 행 삭제' 와 같은 근거였다.
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_attendance TO 'taskmgr_app'@'%';

-- ---------- 사용자당 1행 설정(보고서 서식) ----------
-- cal_user_pref 는 구조 22 에서 표째 지웠다(보고 글꼴은 계정별 localStorage). 권한 줄도 뺐다.

-- ---------- 동시성 감시점(rev) ----------
-- INSERT 와 UPDATE 를 둘 다 줘야 한다: §3.1 의 쓰기 트랜잭션 첫 문장이 ODKU 한 문장이라
--   두 권한이 모두 필요하다:
--   INSERT INTO cal_user_rev(user_id, rev) VALUES(?, 1) ON DUPLICATE KEY UPDATE rev = rev + 1;
-- ★ 2026-08-24 부터 이 한 문장이 하는 일이 하나 더 늘었다. 계약 H-1 의 **번호 발급**
--   (cat_no, entry_no, todo_no 를 MAX()+1 로 뽑는 일)이 이 락 안에서 이뤄진다. 그러므로 여기서
--   INSERT/UPDATE 를 회수하면 rev 만 멈추는 것이 아니라 **새 행을 만드는 모든 경로**가 함께 죽는다.
-- DELETE 는 금지: rev 는 단조증가여야 삭제까지 감지할 수 있고, 행이 사라지면 그 사용자의
--   직렬화가 통째로 풀린다. §8 의 '교체' 이관도 이 테이블만은 전량 삭제 대상에서 제외한다.
--   ★ 2026-09-10 예외 하나: 휴지통의 계정 영구 삭제(DeleteTrashAsync)가 app_user 행을
--     지우기 직전에 그 사용자의 rev 행을 같은 트랜잭션에서 지운다. 사용자 자체가 사라지므로 '단조증가' 규칙이
--     지켜야 할 대상도 함께 사라진다. 다른 DELETE 경로는 여전히 0건이다.
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_user_rev TO 'taskmgr_app'@'%';

-- ---------- 이관 1회성 마커 ----------
-- cal_migration_log 는 구조 22 에서 관리자 도구 xml-to-db 와 함께 지웠다. 권한 줄도 뺐다.

-- ---------- 보고 기록 (§5.9) ----------
-- 캘린더가 보낸 일간보고·작성한 주간보고를 남긴다. 공수계산기의 원천이다.
-- ★ DELETE 를 주는 이유: cal_report_hours 는 재전송 시 그 날짜 행을 비우고 다시 넣는다.
--   줄 구성 자체가 바뀔 수 있어(과제 추가·삭제) 행 단위 UPSERT 로는 '사라진 줄'이 남는다.
--   ReportDb.SaveDailyAsync 가 DELETE→INSERT 를 한 트랜잭션으로 묶는다.
-- ★ cal_report_daily 에도 DELETE 를 주는 이유는 없다. 보고한 사실은 지우는 대상이 아니다.
--   재전송은 UPDATE(덮어쓰기)로 끝난다. 그래서 INSERT·UPDATE 까지만 준다.
--   (cal_report_hours 의 FK 는 ON DELETE CASCADE 라 상위 행을 지울 일이 생기면 그것은 관리 작업이다)
GRANT SELECT, INSERT, UPDATE ON taskmgr.cal_report_daily  TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_report_hours TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON taskmgr.cal_report_weekly TO 'taskmgr_app'@'%';
-- ★ cal_report_weekly_hours(주간 과제투입시간, 구조 20, 2026-10-30 결정 14)에 DELETE 를 주는 이유는 cal_report_hours 와 같다.
--   다시 보내면 그 주의 줄을 지우고 새로 넣는다(주간보고 행과 한 트랜잭션). 부모 cal_report_weekly 에는 여전히 DELETE 가 없다.
-- ★ 배포 SQL(release-v<버전>.sql)은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄을 root 로 따로 돌린다.
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_report_weekly_hours TO 'taskmgr_app'@'%';

-- ---------- 스키마 버전 행 (§5.5) ----------
-- SELECT 만 준다. 앱은 접속 프리앰블에서 한 줄을 읽어 자기 빌드 상수와 비교하고, 다르면
--   파괴적 연산(가져오기 '교체', 이관, 전량 삭제)만 막는다(schema-calendar.sql:451-455).
-- ★ INSERT/UPDATE/DELETE 를 주면 안 되는 이유: 낡은 클라이언트를 막으려고 두는 행인데
--   그 클라이언트 자신이 값을 올릴 수 있으면 차단이 성립하지 않는다. 값을 올리는 것은
--   구조를 바꾸는 migrate-*.sql 의 몫이고, 그건 관리 계정으로 돈다.
--   (버전을 올려야 할 사람이 앱이라면 애초에 이 게이트가 필요 없다는 뜻이다)
GRANT SELECT ON taskmgr.cal_schema_meta TO 'taskmgr_app'@'%';

-- ---------- 과제 캘린더(공용 트랙, 구조 번호 16, docs/PROJECT-CALENDAR-PLAN.md §4.6) ----------
-- 두 표 모두 DELETE 를 주지 않는다. 앱(ProjectCalendarDb)의 DELETE 문은 아래 예외일 표 하나에만 있다.
--   cal_project_event   SELECT, INSERT, UPDATE  삭제는 소프트 삭제(is_deleted = 1)라 UPDATE 다
--   cal_project_change  SELECT, INSERT          지우지 않는 기록. 고치지도 않는다
-- ★ 과제 영구 삭제(휴지통)는 공용 일정이 없을 때만 된다(그때는 이 표들에 그 과제의 행이 없다).
-- ★ 배포 SQL(release-v<버전>.sql)은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄들을 root 로 따로 돌린다.
GRANT SELECT, INSERT, UPDATE ON taskmgr.cal_project_event  TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT ON taskmgr.cal_project_change TO 'taskmgr_app'@'%';
-- ★ cal_project_event_except(과제 반복 일정의 예외일, 구조 20, 2026-11-02 docs/PC-RECUR.md)는 개인 cal_entry_except 와 같은 SELECT, INSERT, DELETE.
--   "이 날짜만 삭제" 가 넣고, 반복 종류를 바꾸거나 끈 저장이 그 일정의 날짜를 지운다(날짜가 뜻을 잃는다). 일정 행 자체는 여전히 지우지 않는다.
-- ★ 배포 SQL 은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄을 root 로 따로 돌린다(개발 PC 는 dist/rehearsal/apply-v20c-dev.sql).
GRANT SELECT, INSERT, DELETE ON taskmgr.cal_project_event_except TO 'taskmgr_app'@'%';
-- ★ cal_project_watch(과제 탭 보기만 목록, 구조 21, 2026-11-04 docs/PC-WATCH.md)는 SELECT, INSERT, DELETE. 고칠 칸이 없어 UPDATE 는 없다.
--   [보기]가 넣고 [빼기]와 퇴사자 영구 삭제(휴지통)가 지운다. 이 줄이 없으면 표마다 권한을 주는 환경에서 모든 사람의 영구 삭제가 1142 로 실패한다.
-- ★ 배포 SQL 은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄을 root 로 따로 돌린다.
GRANT SELECT, INSERT, DELETE ON taskmgr.cal_project_watch TO 'taskmgr_app'@'%';
-- ★ cal_project_event_member(과제 일정 참여자, 구조 23, 2026-11-19 docs/PC-EVENT-INLINE.md)는 SELECT, INSERT, DELETE. 고칠 칸이 없어 UPDATE 는 없다.
--   참여자 고치기(projectCalendarPatch, projectCalendarSave)가 뺀 사람을 지우고 새 사람을 넣는다.
-- ★ 배포 SQL 은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄을 root 로 따로 돌린다(안 주면 1142).
GRANT SELECT, INSERT, DELETE ON taskmgr.cal_project_event_member TO 'taskmgr_app'@'%';

-- ---------- 알림 종(구조 번호 25, 2026-12-04, docs/NOTIFY-BELL.md §5.3) ----------
--   cal_notice       SELECT, INSERT, UPDATE, DELETE  UPDATE 는 안 읽은 변경 알림 합치기. DELETE 는 합친 값이 원래대로 돌아온 줄과
--                                                  지움이 대신한 안 읽은 변경 줄을 지울 때만(키 칸 notice_id WHERE). 호스트 NoticeDb 한 곳
--   cal_notice_recv  SELECT, INSERT, UPDATE, DELETE  UPDATE 는 읽음과 합칠 때 받은 시각 올리기. 행은 사건 행의 CASCADE 로, 또는 휴지통에서 그 사람을 지울 때 함께 지워진다(DELETE)
-- ★ 배포 SQL 은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄들을 root 로 따로 돌린다(안 주면 1142).
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_notice      TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_notice_recv TO 'taskmgr_app'@'%';

-- ---------- 휴가 계산기(구조 번호 27, 2026-12-10, docs/LEAVE-CALC.md) ----------
--   cal_leave_kind  SELECT                          휴가 종류는 읽기만 한다(새 종류는 관리자가 INSERT 한 줄, docs/LEAVE-CALC.md 3.1)
--   cal_leave_year  SELECT, INSERT, UPDATE          전체 일수 넣기와 바꾸기(INSERT ... ON DUPLICATE KEY UPDATE). 행을 지우지 않는다. 호스트 LeaveDb 한 곳
--   cal_leave_day   SELECT, INSERT, UPDATE, DELETE  날짜 줄 넣기와 바꾸기(같은 꼴, 계산기와 일간 보고 저장), 지우기(키 칸 user_id 와 leave_date WHERE)
-- ★ 배포 SQL 은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄들을 root 로 따로 돌린다(안 주면 1142).
--   cal_leave_day 를 주지 않으면 일간 보고의 휴가 기록만 빠지고 보고 저장은 그대로다(세이브포인트, widget/LeaveReportHook.cs).
GRANT SELECT ON taskmgr.cal_leave_kind TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON taskmgr.cal_leave_year   TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.cal_leave_day TO 'taskmgr_app'@'%';

-- ---------- 월간보고 개발 일정 그림(구조 번호 17, docs/MONTHLY-REPORT-PLAN.md §6.4) ----------
-- project_schedule_image 는 이름이 cal_ 로 시작하지 않지만 schema-calendar.sql 이 만드는 표라 권한도 이 파일이 정본이다.
--   SELECT, INSERT, UPDATE, DELETE  자기 그림의 추가, 순서 바꾸기(UPDATE seq), 삭제(실제 행 삭제, 휴지통 없음). ScheduleImageDb 한 곳.
--   그림은 사람마다 따로다(user_id 주인, 2026-10-23). 주인만 보게 하는 것은 앱이 모든 SQL 에 세션의 사람을 거는 것으로 한다
--   (권한은 표 단위라 행을 가르지 못한다).
-- ★ 과제 영구 삭제(휴지통) 때는 FK CASCADE 가 함께 지운다(FK 동작은 권한 검사를 받지 않는다).
-- ★ 배포 SQL(release-v<버전>.sql)은 GRANT 를 하지 않는다. 표마다 권한을 주는 환경은 이 줄을 root 로 따로 돌린다.
GRANT SELECT, INSERT, UPDATE, DELETE ON taskmgr.project_schedule_image TO 'taskmgr_app'@'%';

-- ---------- 이 파일에 '없는' 동사(의도적으로 주지 않는 것들) ----------
-- ※ 옛 cal_audit_trash(감사 휴지통) 절이 여기 있었다. 그 표는 2026-08-11 결정으로 폐지됐고
--   스키마에도 없다. 그러므로 지금 이 파일이 만드는 cal_* 권한 표에는 '권한 0줄' 대상이 없다.
--   schema-calendar.sql 이 만드는 cal_* **전부**에 GRANT 가 한 줄씩 붙어야 한다(아래 확인 2b).
-- ※ TRIGGER 권한은 이 파일 어디에도 없다(의도). 감사와 무관하게 지금도 주면 안 된다:
--   TRIGGER 는 앱 계정이 자기 표에 임의 트리거를 만들 수 있게 하는 권한이라, 노출된 자격으로
--   붙은 사람이 '모든 INSERT 를 조용히 바꿔치기하는' 코드를 서버 안에 심을 수 있다.
--   앱은 트리거를 만들지도 지우지도 않으므로 이 권한이 필요한 경로 자체가 없다.
-- ※ DROP/ALTER/CREATE 도 없다(같은 이유, 앱에 그 경로가 없다).

-- ---------- 기존 테이블: 캘린더가 추가로 요구하는 읽기 권한 ----------
-- 아래 세 줄은 '새 권한'이 아니라 배포 스크립트의 결손을 메우는 것이다.
--   실서버에는 이미 걸려 있고(taskmgr-company-data/05-grants.sql 이 부여),
--   db/deploy/create-app-user.sql:21-24 에는 없다. 즉 db/deploy 만으로 서버를 재구축하면
--   쓰기 권한 판정(widget/ProjectDb.cs:102)·타인 일정 열람(view_scope)·rev 시딩 게이트가
--   통째로 깨진다. 캘린더 배포가 이 파일 하나로 자족하도록 여기서 다시 부여한다.
--   (GRANT 는 누적이라 이미 있는 권한을 다시 줘도 무해하고, project 의 INSERT/UPDATE 도 유지된다)
--
-- ★ 2026-09-10. app_user 의 권한 분포가 바뀌었다. 여기 적힌 SELECT 는 **이 파일이 필요로 하는
--   최소치**이지 그 표의 전부가 아니다. 실제 분포는 이렇다:
--     app_user   SELECT + **INSERT, UPDATE, DELETE**     ← 관리자가 앱에서 직원을 등록, 수정, 퇴사 처리하고,
--                                                          휴지통에서 기록 0건 계정을 지운다
--                                                          (docs/USER-ADMIN.md, docs/TRASH-DELETE.md,
--                                                           관문은 ProjectDb.OpenAdminAsync)
--     org_unit   SELECT + **INSERT, UPDATE**     ← 2026-09-18 직급·소속 관리(docs/ORG-TITLE-ADMIN.md §6):
--     title_code SELECT + **INSERT, UPDATE**        관리자가 앱에서 직급과 조직을 추가, 개명, 숨김/복구, 재배치한다.
--                                                   DELETE 는 **주지 않는다**. 숨김(is_active=0)까지고 행은 남는다.
--     app_user 의 DELETE 는 휴지통 관문(ProjectDb.DeleteTrashAsync) 한 곳뿐이다. 퇴사는 is_active=0 이고 행은 남으며, 기록 0건인 계정만 관리자가 지운다(TRASH-DELETE §3.2)
--     (cal_* 11개 표가 RESTRICT 로 붙들고 있어 기록이 한 건이라도 있으면 DELETE 는 ERROR 1451 이다.
--      그래서 호스트가 미리 9개 표를 세어 거부하고, 최후 보증은 이 FK 다).
--   그 쓰기 동사를 **여기서 부여하지 않는 이유**: 이 파일은 캘린더(cal_*) 배포의 GRANT 단일
--   소스이고, app_user 는 캘린더가 만든 표가 아니라 사용자·조직 도메인의 표다. 같은 표의 권한을
--   두 파일이 각각 늘리면 어느 쪽이 정본인지 알 수 없게 된다. 그 도메인의 정본은
--   taskmgr-company-data/05-grants.sql 이다.
--   ※ 그래서 db/deploy 만으로 세운 서버에서는 **직원 관리 화면이 ERROR 1142 로 실패한다.**
--     그 경로로 서버를 세웠다면 05-grants.sql 을 함께 돌릴 것(없는 자족성을 있다고 적지 않는다).
GRANT SELECT ON taskmgr.app_user TO 'taskmgr_app'@'%';   -- login_id → user_id 해석(cal_* 의 소유자 키), view_scope/edit_role 판정, rev 시딩 대상
-- ★ 2026-09-18. 이 두 표는 **쓰기 동사까지** 여기서 함께 준다(app_user 와 다르다). 이유는 둘이다:
--   이 파일이 이미 SELECT 를 주고 있던 표이고(바로 위 자족성 문단), DEPLOY.md §0-5 가 세 파일을
--   **같은 목록**으로 다시 돌리게 해 두었다. 목록이 갈리면 한쪽만 돌린 서버에서 '직급·소속 관리'의
--   첫 쓰기가 ERROR 1142 로 죽는다(휴지통이 2026-09-10 에 겪은 그 사고와 같은 모양이다).
GRANT SELECT, INSERT, UPDATE ON taskmgr.org_unit   TO 'taskmgr_app'@'%';   -- 조직 트리 조회(widget/ProjectDb.cs:364) + '직급·소속 관리' 쓰기(DELETE 없음)
GRANT SELECT, INSERT, UPDATE ON taskmgr.title_code TO 'taskmgr_app'@'%';   -- 직급 목록 조회 + 같은 화면의 쓰기(DELETE 없음)
GRANT SELECT ON taskmgr.project  TO 'taskmgr_app'@'%';   -- §6 공식 과제 이름 해석 + db_gone 파생 LEFT JOIN

FLUSH PRIVILEGES;

-- ============================================================================
--  확인: 배포 후 root 로 실행할 것 (이 파일이 성공했다고 끝난 게 아니다)
-- ----------------------------------------------------------------------------
--  1) 권한 전체 눈으로 보기
--     SHOW GRANTS FOR 'taskmgr_app'@'%';
--
--  2) 캘린더 테이블 **전부**에 권한이 붙었는지 (기대값 = schema-calendar.sql 의 CREATE TABLE 개수.
--     이제 '권한 0줄' 대상 표가 없으므로 예외가 하나도 없다)
--     ※ 여기에 숫자도 표 이름 목록도 적지 않는다. 예전에는 '기대값 13' 과 표 이름 13개를 함께
--       적어 두고 '사본은 반드시 뒤처진다'고 스스로 경고했는데, 2026-08-31 에 cal_report_daily,
--       cal_report_hours, cal_report_weekly 가 늘자 정확히 그대로 뒤처졌다. 사본을 지운다.
--     ※ 명부 대조는 사람이 아니라 init-calendar.ps1 이 한다. 그 스크립트가 schema-calendar.sql 의
--       CREATE TABLE 목록과 이 파일의 GRANT 대상 표를 **이름까지** 맞춰 보고, 권한이 0줄인 cal_* 가
--       하나라도 있으면 Die 한다($calUngranted). 2026-09-02 격리 DB 실측으로 전수 일치 확인.
--     ※ 아래 2b) 의 차집합 쿼리가 사람이 손으로 보는 정본이다. 숫자를 세지 말 것.
--       숫자가 뒤처지면 '권한이 통째로 빠진 새 테이블'이 그대로 통과한다(실제로 두 번 겪었다:
--       cal_schema_meta 를 더할 때, 그리고 cal_report_* 를 더할 때).
--     SELECT COUNT(DISTINCT TABLE_NAME) FROM information_schema.TABLE_PRIVILEGES
--      WHERE GRANTEE LIKE '%taskmgr_app%' AND TABLE_SCHEMA = 'taskmgr'
--        AND TABLE_NAME LIKE 'cal\_%';
--
--     2b) 위 숫자 대신 '차집합'으로 보는 편이 낫다. 스키마가 정본이고 사람이 세지 않는다.
--         권한이 0줄인 cal_* 가 **한 행도 없어야** 한다(옛날에는 cal_audit_trash 한 행이 정상이었다)
--     SELECT t.TABLE_NAME FROM information_schema.TABLES t
--       LEFT JOIN (SELECT DISTINCT TABLE_NAME FROM information_schema.TABLE_PRIVILEGES
--                   WHERE GRANTEE LIKE '%taskmgr_app%' AND TABLE_SCHEMA='taskmgr') p
--              ON p.TABLE_NAME = t.TABLE_NAME
--      WHERE t.TABLE_SCHEMA='taskmgr' AND t.TABLE_NAME LIKE 'cal\_%' AND p.TABLE_NAME IS NULL;
--
--  3) ★ cal_* 에 트리거가 하나도 없는지 (기대값 0, 2026-08-11 결정으로 감사 트리거를 폐지했다)
--     0 이 아니면 누군가 이 배포 키트 밖에서 트리거를 심은 것이다. 본문을 먼저 확인할 것.
--     SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE, EVENT_MANIPULATION FROM information_schema.TRIGGERS
--      WHERE TRIGGER_SCHEMA='taskmgr' AND EVENT_OBJECT_TABLE LIKE 'cal\_%';
--
--  4) ★ DELETE 를 주면 안 되는 테이블에 DELETE 가 없는지 (기대값 0)
--     SELECT COUNT(*) FROM information_schema.TABLE_PRIVILEGES
--      WHERE GRANTEE LIKE '%taskmgr_app%' AND TABLE_SCHEMA = 'taskmgr'
--        AND TABLE_NAME IN ('cal_user_rev','cal_schema_meta')
--        AND PRIVILEGE_TYPE = 'DELETE';
--
--     4b) ★ cal_schema_meta 에 쓰기 권한이 하나도 없는지 (기대값 0. 하나라도 있으면
--         낡은 클라이언트 차단이 무의미해진다. 앱이 자기 통과증을 발급하는 셈이다)
--     SELECT COUNT(*) FROM information_schema.TABLE_PRIVILEGES
--      WHERE GRANTEE LIKE '%taskmgr_app%' AND TABLE_SCHEMA = 'taskmgr'
--        AND TABLE_NAME = 'cal_schema_meta'
--        AND PRIVILEGE_TYPE IN ('INSERT','UPDATE','DELETE');
--
--  5) DB 단위·전역 권한이 새어 들어오지 않았는지 (기대: USAGE 한 줄뿐)
--     SELECT * FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE LIKE '%taskmgr_app%';
--     SELECT * FROM information_schema.USER_PRIVILEGES   WHERE GRANTEE LIKE '%taskmgr_app%';
--     ※ 여기에 DB 단위 권한이 있으면 4)의 '표별 정확 일치'는 아무 의미가 없다.
--       DELETE 를 안 준 표도 DB 단위 DELETE 로 지워진다.
--       전역(*.*)이 DB 단위보다 한 단계 더 위다. USER_PRIVILEGES 를 빼먹지 말 것.
--     ※ TRIGGER 권한이 여기에 보이면 앱 계정이 서버 안에 임의 코드를 심을 수 있다는 뜻이다(위 절 참조).
--
--  6) ★ 백업이 실제로 돌고 있는지. 이제 삭제를 되돌릴 수단이 이것뿐이다.
--     (감사 트리거가 있던 자리다. 폐지 근거는 머리말 ★★ 절)
--     - 주간 mysqldump 산출물이 최근 7일 안에 실재하는지 사람이 직접 확인할 것(파일 날짜·크기).
--     - binlog 가 켜져 있고 보존 기간이 충분한지:
--       SELECT @@log_bin, @@binlog_expire_logs_seconds;   -- 1 / 2592000(=30일) 기대
--     둘 다 아니면 지금 이 계정은 '되돌릴 수 없는 DELETE 를 전 PC 에 배포한' 상태다.
--
--  7) ★ 앱 계정으로 직접 접속해 거부되는지 (둘 다 ERROR 1142 여야 한다. 실측으로 볼 것)
--     mysql -u taskmgr_app -p taskmgr
--       UPDATE cal_schema_meta SET v='999' WHERE k='db_structure_version';  -- 1142 (SELECT 만 줬다)
--       DELETE FROM cal_user_rev;                                     -- 1142 (rev 는 단조증가)
-- ============================================================================
