-- =====================================================================
--  캘린더(cal_*) 테이블 DDL (단일 소스)
--  MySQL 8.0.13+ / InnoDB / utf8mb4.  (실측·검증 대상: MySQL 8.4.9, STRICT_TRANS_TABLES)
--  ※ 8.0.13 미만 불가. memo/note/body/subject(전부 MEDIUMTEXT) 가 식 DEFAULT ('') 를 쓴다.
--  ※ 설계 근거는 db/CALENDAR-TABLE-DESIGN.md. 문서와 이 파일이 어긋나면 이 파일이 정본이다.
--
--  ★★ 2026-08-24 키 전환(schema_version 3): 이 파일에서 가장 크게 바뀐 것 ★★
--     cal_* 13표의 소유자 키가 login_id(VARCHAR) 에서 **user_id(SMALLINT UNSIGNED, app_user 의 대리키)** 로,
--     각 표의 문자열 id 가 **PK 자리에서 내려와 uid 컬럼 + UNIQUE(user_id, uid)** 로 바뀌었다.
--     PK 는 전부 (user_id, <표>_no) 꼴의 대리키다(cat_no, entry_no, todo_no, …).
--     왜: login_id 는 netcus 가 소유한 외부 값인데 참조가 다중경로라 ON UPDATE CASCADE 를 걸 수 없었고
--       (실측 1451/1452), 그래서 RESTRICT 로 갔고, 그 결과 **개명이 영구히 막혔다**(실측: UPDATE 5가지
--       순서 전부 ERROR 1451). 퇴사자 ID 재발급이 오면 '전임자 행 재사용'이 유일한 조치가 되어
--       신입이 전임자 근태를 상속하고 그 값이 netcus 일간보고로 회사에 나간다.
--       user_id 로 옮기면 개명은 app_user 한 행의 UPDATE 로 끝나고 cal_* 는 손댈 필요가 없다.
--     ★ 손대지 않은 것: project, customer, section_code, status_code(과제 트랙, 운영 중),
--       org_unit, title_code(개명이 ON UPDATE CASCADE 로 실제 전파되는 것을 실측 확인).
--       코드테이블은 값을 우리가 정하고 참조가 한 갈래라 같은 결함이 없다.
--     ★ db/deploy/rename-login-id.sql 은 이제 필요 없다(그 파일은 애초에 없었다. 설계 §5.2 가
--       '문장으로만 존재하는 대안 절차'라고 스스로 적어 두었던 그것이다).
--
--  ⚠️ 재실행 경고: 데이터가 든 DB 에 다시 돌리면 캘린더 데이터가 전부 사라진다.
--     아래 DROP TABLE 이 cal_* 를 자식→부모 순으로 지운다(개수는 여기 적지 않는다.
--     그 DROP 목록과 아래 CREATE TABLE 목록 자신이 정본이다). 일정, 할일, 공수, 근태,
--     보고서 서식, 보고 기록, 이관 마커가 모두 날아가고 되돌릴 수 없다.
--     ★ 되돌릴 수단은 이 DB 안에 없다. 복구 경로는 '주간 mysqldump + binlog' 하나뿐이다
--       (2026-08-11 결정: 감사 트리거·cal_audit_trash 폐지. 같은 DB 안에 둔 휴지통은 서버가
--        통째로 죽는 사고에 함께 사라져 복구에 무력했고, 이 파일을 다시 돌릴 때 DROP TABLE 이
--        경고 한 줄 없이 그 트리거까지 지워 '보호받는 줄 알았는데 아니었던' 상태를 만들었다).
--       → 데이터가 있는 DB 라면 이 파일을 돌리기 전에 mysqldump 를 먼저 뜰 것.
--       배포 순서(고정):
--         - 신규 DB : 01-schema-users.sql(→02·03…) → schema-calendar.sql → grants-calendar.sql
--         - 기존 DB : migrate-2026-08-24-user-id.sql → schema-calendar.sql → grants-calendar.sql
--           (2026-10-15: 그 이관 파일은 지웠다(git 이력에 있다). 옛 키 DB 는 더 옮기지 않고, 새 DB 는
--            setup-taskcalendar.ps1 이 01-schema-users.sql → 이 파일 → grants-calendar.sql 순서로 만든다.)
--       ★ 기존 DB 에서 마이그레이션을 건너뛰면 이 파일은 **DROP 에 도달하기 전에** 멈춘다
--         (아래 SET NAMES 바로 다음의 '0. 선행조건 가드'). 그 가드가 없던 시절에는 DROP 이
--         전부 실행된 뒤 첫 CREATE TABLE 이 ERROR 3734 로 죽어 cal_* 가 0개 남았다(실측).
--       (사람이 먼저 여는 파일이 이것이라 여기에도 둔다. 두 파일이 같은 순서를 각자 적어 두고 있으므로
--        한 곳을 고치면 나머지도 함께 볼 것. 순서는 GRANT 가 표의 실재를 전제하기 때문에 정해진다.)
--     이 파일은 '최초 1회 구축' 전용이다. 운영 중 구조 변경은 별도 migrate-*.sql 로 할 것.
--
--  ⚠️ 이 파일은 cal_* 만 만든다.
--     app_user / org_unit / title_code / project / customer / section_code / status_code 는
--     FK 로 참조만 하고 DROP, CREATE, ALTER 를 하지 않는다(사내 실데이터 89명분이 들어 있다).
--     선행 조건: app_user 가 이미 존재하고 **user_id SMALLINT UNSIGNED 를 PK 로** 갖고 있어야 한다.
--       없거나 타입·부호가 다르면 FK 생성이 errno 1824/3780 으로 실패한다.
--       ★ 이 선행 조건은 이제 말로만 있지 않다. 아래 '0. 선행조건 가드'가 DROP 보다 먼저 실제로 검사한다.
--         가드는 PRIMARY 를 요구한다(UNIQUE 만으로도 FK 자체는 서지만, 그건
--         migrate-2026-08-24-user-id.sql 이 2단계에서 멈춘 반쯤 된 상태라서 통과시키면 안 된다. 실측 g3b).
--       (app_user 쪽 DDL 은 이 파일의 범위가 아니다: migrate-2026-08-24-user-id.sql / 01-schema-users.sql.)
--
--  시각 컬럼 규약(중요). ★ 2026-09-09 정정:
--     이 자리에는 *"서버 DEFAULT CURRENT_TIMESTAMP(3) 도, ON UPDATE CURRENT_TIMESTAMP(3) 도
--     일부러 쓰지 않았다"* 라고 적혀 있었다. **이 파일 안에서 이미 거짓이었다**.
--     아래 cal_report_daily·cal_report_weekly 의 created_at/updated_at 이 둘 다 쓴다(1654·1704 부근).
--     동작이 틀린 것이 아니라 머리말이 낡은 것이었다(값은 실제로 UTC 로 들어간다. 아래 근거).
--     낡은 머리말을 그냥 두면 다음 사람이 '규약과 코드 중 어느 쪽이 진짜냐'를 매번 다시 판정해야 한다.
--
--     지금의 규약은 이렇다:
--       - **이 DB 의 시각 값은 전부 UTC 다.** 예외 없다.
--       - cal_* 대부분은 앱이 UTC 로 계산해 '명시 대입'한다(created_at/updated_at/completed_at).
--         updated_at 은 동시에 낙관적 잠금 토큰이라, 쓰기 주체가 둘이면 토큰 자체가 무너지기 때문이다.
--       - 예외가 둘 있다: cal_report_daily·cal_report_weekly 의 created_at/updated_at 은
--         **서버 기본값을 쓴다**(그 두 표는 '보낸 사실'을 담을 뿐이고 낙관적 잠금 대상이 아니다).
--       - 그것이 안전한 이유는 하나뿐이다: **DB 에 접근하는 모든 호스트 코드가 접속 프리앰블에서
--         SET SESSION time_zone='+00:00' 을 건다.** 그래서 CURRENT_TIMESTAMP 도 UTC 로 평가된다.
--         (CalendarDb.ReadPreambleSql, CalendarWriteDb/ReportDb.WritePreambleSql,
--          ProjectDb 의 읽기/쓰기 프리앰블. 마지막 것은 2026-09-09 에 신설했다.)
--       - 그 전제는 말이 아니라 **계약으로 지킨다**: tests/schema-integrity.test.mjs 의
--         '계약①: 프리앰블' 이 widget/ 의 .cs 를 디렉터리로 열거해, DB 접속 문자열을 만드는 파일에
--         time_zone='+00:00' 이 있는지 검사한다(새 파일도 자동 편입된다).
--       - 프리앰블 없는 쓰기 주체를 새로 만들면 그 순간 한 컬럼에 KST 와 UTC 가 섞이고,
--         DATETIME 은 사후에 둘을 구분할 수단이 없다(복구 불가). 실제로 그렇게 됐던 적이 있다.
--         ProjectDb 에 프리앰블이 없어 project, customer, section_code, status_code 의 감사 컬럼이
--         KST 로 적혀 왔고, migrate-2026-09-09-integrity.sql (5)가 그 행들을 1회 정규화했다.
--
--  =====================================================================
--  ★★ DB 어댑터 계약: 여덟 부류(A~F 는 앱→DB, G 는 DB→앱, H 는 양방향 키 해석).
--      여덟 다 '선택'이 아니다.
--  =====================================================================
--     왜 한 절로 묶는가: 병이 하나다. data.xml 의 값을 **그대로** INSERT 하면 둘 중 하나가 난다:
--       (1) 이관이 그 자리에서 멈추고 단일 트랜잭션이라 그 사용자의 이관 전체가 롤백되거나,
--       (2) 에러도 경고도 없이 값이 다른 값으로 바뀐다(사후 구분 불가).
--     A~D 가 그 둘이고, E·F 는 다른 병이다. E 는 XML 에 원본이 없어 어댑터가 만들어야 하는 값이고,
--     F 는 XML 에 있는데 앱은 만들지 않는 값이다. 여섯을 어댑터 단일 함수로 강제하고,
--     런타임 저장 경로와 이관 도구가 같은 함수를 쓴다.
--     H 는 2026-08-24 키 전환으로 새로 생긴 부류다. 앱은 문자열 id 만 알고 DB 는 번호만 아는데,
--     그 사이를 잇는 코드가 없으면 **모든 쓰기가 그 자리에서 멈춘다.** A~G 를 다 지켜도 소용없다.
--     대상 목록은 task-calendar-prototype.html 을 직접 읽어 전수 확인한 것이다.
--
--     ※ 앱 코드를 가리킬 때는 함수 이름·요소 id 로 가리킨다(줄번호를 쓰지 않는다).
--       저 파일은 1.5MB 짜리 단일 HTML 이라 한 줄만 늘어도 이 파일의 모든 줄번호가 어긋나고,
--       근거를 확인하려 열면 딴 내용이 나와 '실측 근거'가 검증 불가능해진다. 이름은 안 썩는다.
--       같은 이유로 이 파일은 형제 SQL 파일(grants)의 줄번호도, 그 파일의 '현재 상태'도
--       베끼지 않는다. 제약·GRANT 는 전부 이름으로 가리킨다.
--
--  ── A. '' → NULL ─────────────────────────────────────────────────────
--     앱은 '값 없음'을 JS 빈 문자열로 들고 있고 XML 에도 그대로 나간다. 아래 7개 컬럼이 그 대상이다.
--
--     ① 무음 오염 2건 (TIME). 가장 위험하다. 에러도 경고도 없이 값이 바뀐다.
--        실측(8.4.9, 같은 세션에서 SHOW WARNINGS 확인): '' 삽입 → 경고 0건, 저장값 00:00:00.
--        즉 '시각 없음'이 '자정'으로 조용히 바뀌고, 사후에 구분할 수단이 없다.
--          cal_entry.start_time        ← addEntry() `d.startTime||''`, fromXML() 의 validTime() 이 ''를 낸다
--          cal_entry.end_time          ← 같은 곳. toXML() 은 entry 의 startTime/endTime 을 빈 값도 속성으로 항상 기록한다
--          (세 번째였던 cal_entry_commit.commit_time 은 2026-10-26 Git, SVN 삭제(구조 18)로 표째 없어졌다)
--
--     ② 시끄러운 실패 5건. 이관이 그 자리에서 멈춘다(전체 롤백). 위험도는 낮지만 이관을 못 끝낸다.
--          cal_entry.end_date    DATE      ERROR 1292  ← rangeFields() `endDate:''`
--          cal_todo.due          DATE      ERROR 1292  ← addTodo() / updateTodo()
--          cal_todo.end_date     DATE      ERROR 1292  ← addTodo() / updateTodo()
--          cal_todo.completed_at DATETIME  ERROR 1292  ← toggleTodo() (완료 해제 시 ''), fromXML() 의 todo 매핑
--          cal_entry.recur_until CHAR(10)  ERROR 3819  ← normRecur() `until:''`
--             ★ recur_until 만 타입 검사를 통과하고 CHECK 단계에서 걸린다. 가장 놓치기 쉽다.
--
--     ③ 목록에 넣지 않은 것 (직접 확인한 결과 '' 를 만들지 않는다. 받아쓰지 말 것):
--          categoryId (entry·todo 양쪽). 앱은 전 경로가 `|| null` 이다:
--            addEntry() / addTodo() / fromXML() 의 entry·todo 매핑 (`getAttribute(...) || null`).
--            빈 속성 categoryId="" 도 `'' || null` 로 null 이 된다.
--            ★ 키 전환 후 이 값이 들어가는 자리는 **cal_entry.cat_no / cal_todo.cat_no(INT UNSIGNED)** 다.
--              문자열이 애초에 들어갈 수 없으므로 옛 'ERROR 1452' 실측은 더 이상 재현되지 않는다.
--              대신 H 절의 해석 실패로 나타난다(미존재 과제 id → cat_no 를 만들 수 없다).
--          remind: 미입력은 '' 가 아니라 null 이다(normRemind()).
--          (entry@hours 는 아예 대응 컬럼이 없다. 아래 ★ '이관이 버리는 XML 속성' 참조)
--          cal_attendance.status: '' 를 NULL 로 바꾸는 게 아니라 **행 자체를 넣지 않는다.**
--            앱의 setAttendance() 가 빈 값·미지 코드면 그 날의 키를 delete 한다(getAttendance() 는
--            미기록에 null 을 돌려준다. 커밋 8adb1ab 규약). cal_task_hours 의 '0 = 행 삭제' 와 같은 부류다.
--            NOT NULL + chk_cal_attendance_status 의 IN 목록에 '' 가 없어 구조로도 막힌다(ERROR 3819).
--          cal_user_pref.report_marker_custom: '' 가 정상값이다(= 직접 입력 안 함). NULL 로 바꾸지 말 것.
--            report_font_family 도 마찬가지로 '' = 기본 글꼴이다(NOT NULL DEFAULT '').
--          ★ uid: 세 표(cal_category, cal_entry, cal_todo)의 uid 는 NOT NULL 이고 '' 를 허용하지 않는다
--            (chk_*_uid). 앱의 id 는 safeId() 를 거쳐 항상 1자 이상이다. '' 가 오면 그건 값이 아니라 버그다.
--
--     ★ 별개 위험(''와 무관, 어댑터가 아니라 이관 도구가 막아야 한다):
--        fromXML() 은 존재하지 않는 과제를 가리키는 categoryId 를 그대로 남긴다(주석 "미존재 참조는 표시 시
--        '미분류'로 안전 처리"). 앱은 무해하지만 DB 는 그 id 로 cat_no 를 만들 수 없다.
--        이관 도구가 사전에 '실재하지 않는 categoryId → NULL' 정리를 하고 그 건수를 보고해야 한다(H-3).
--
--  ── B. 시각 형식 ─────────────────────────────────────────────────────
--     앱은 시각을 JS `new Date().toISOString()` 산출물로 들고 있고(nowIso()), toXML() 이 그 문자열을
--     아무 가공 없이 XML 속성에 그대로 쓴다. 즉 data.xml 안의 모든 시각이 '2026-08-10T02:33:44.123Z' 형태다.
--     (직접 확인한 기록 지점. 전부 `e.createdAt || ''` 꼴로 원문 대입이다)
--       toXML(): category@createdAt / entry@createdAt·@updatedAt / todo@createdAt, @updatedAt, @completedAt
--         (todo@completedAt 만 `if(t.done && t.completedAt)` 조건부라 속성이 아예 없을 수 있다 → 그때는
--          NULL 로 보낸다. 위 ② 의 completed_at '' 항목과 한 쌍으로 읽을 것. 없거나 '' 면 NULL,
--          있으면 아래 형식 변환. 부재 처리 전반은 아래 C 를 볼 것.)
--       ※ fromXML() 도 속성이 없으면 nowIso() 로 채운다. 구파일도 같은 형태가 된다.
--       ※ 루트 @exportedAt 도 같은 형태지만 대응 컬럼이 없다. 저장하지 않는다(대상 목록에 넣지 말 것).
--
--     대상 컬럼은 아래 7개다(DATETIME(3) 10개 중 XML 에서 값이 오는 것 전부. information_schema 로 전수 대조함):
--       cal_category.created_at, cal_category.updated_at    ← updated_at 은 created_at 복사(위 이관 규칙 참조)
--       cal_entry.created_at,    cal_entry.updated_at
--       cal_todo.created_at,     cal_todo.updated_at,       cal_todo.completed_at
--     나머지 3개는 XML 을 안 거치므로 이 계약 대상이 아니다.
--     cal_schema_meta.updated_at 은 UTC_TIMESTAMP(3) 로 서버가 만들고, cal_user_pref.updated_at 과
--     cal_migration_log.migrated_at 은 이관 도구가 만든다. ★ 단 그 도구가 값을 JS Date 로 만든다면
--     같은 함정을 그대로 밟는다. 도구도 아래 형식으로 내보낼 것.
--
--     변환 규칙: 'T' 와 'Z' 를 벗겨 `yyyy-MM-dd HH:mm:ss.fff` 로 보낸다. 소수는 **정확히 3자리**.
--
--     실측(8.4.9, STRICT_TRANS_TABLES, SET SESSION time_zone='+00:00'):
--       '2026-08-10T02:33:44.123Z' → ERROR 1292 (Incorrect datetime value)  ← XML 원형 그대로
--       '2026-08-10 02:33:44.123'  → 통과, 저장값 동일                        ← 변환 후
--       '2026-08-10T02:33:44.123'  → 통과 (T 만 남기면 8.4.9 는 받아준다)
--     ★ 1292 를 내는 범인은 'T' 가 아니라 끝의 'Z' 다. 'Z' 만 지워도 당장은 통과하므로 그 반쪽 수정이
--       나오기 쉬운데, 그건 문서화되지 않은 관용 파싱에 기대는 것이다. 두 글자를 모두 벗겨 정규형으로 보낼 것.
--     이관 도구가 XML 속성을 그대로 INSERT 하면 첫 행에서 1292 로 멈추고, 이관은 단일 트랜잭션이라
--     그 사용자의 이관 전체가 롤백된다(위 ② '시끄러운 실패' 와 같은 부류다).
--
--     ★ 소수가 정확히 3자리여야 하는 이유: 4자리 이상은 1292 가 아니라 '조용히 반올림'된다.
--       실측: '2026-08-10 02:33:44.6789' → 경고 0건으로 통과, 저장값 .679.
--              '2026-08-10 02:33:59.9996' → 저장값 02:34:00.000 (초 경계까지 넘는다).
--       updated_at 은 §3.3 낙관적 잠금 토큰이다. 이관 직후 앱이 자기가 보낸 원문(.6789)을 @prev 로
--       들고 UPDATE 하면 DB 에 있는 값(.679)과 안 맞는다. 실측으로 확인:
--         UPDATE … AND updated_at='…44.6789' → ROW_COUNT()=0   ← 사용자에게는 '다른 사람이 먼저 고쳤습니다'
--         UPDATE … AND updated_at='…44.679'  → ROW_COUNT()=1
--       즉 아무도 건드리지 않았는데 첫 편집이 전부 충돌로 거부된다. 에러가 아니라 오탐이라 원인 추적이
--       매우 어렵다. 3자리 초과를 만들지 말고, 만들었다면 그 값을 그대로 @prev 로 재사용하지 말 것.
--       (JS toISOString() 은 항상 3자리를 내므로 앱 경로는 안전하다. 위험한 쪽은 다른 언어로 짠 이관 도구다.)
--
--  ── C. 속성 부재 → 파서 기본값 ───────────────────────────────────────
--     toXML() 은 '값이 기본값이면 속성을 아예 쓰지 않는다'(기존 파일과 byte 동일성을 지키려는 설계).
--     그래서 XML 에 속성이 없다는 것은 '값 없음'이 아니라 '기본값'이다. 이관 도구가 XML 속성을
--     그대로 읽어 없으면 NULL 을 넣으면, 그 기본값이 통째로 사라진다.
--
--     ★ 가장 흔한 사고: '매주 반복' 일정은 `<recur freq="weekly"/>` 한 줄로 나간다.
--       toXML() 이 `if((e.recur.interval||1) > 1)` 와 `if(e.recur.count)` 로 감싸 두었기 때문이다.
--       그대로 읽으면 recur_interval=NULL, recur_count=NULL 이 되고 chk_cal_entry_recur 가 3819 로
--       거부한다. 이관은 단일 트랜잭션이라 그 사용자의 이관 **전체**가 롤백된다.
--       실측(8.4.9): freq='weekly' 만 넣은 INSERT → ERROR 3819 (chk_cal_entry_recur).
--                    정상 행에 UPDATE 로 recur_interval=NULL → 같은 ERROR 3819 (UPDATE 경로도 막힌다).
--                    파서 기본값(interval=1, count=0)을 채워 넣으면 통과.
--       ★ 해소는 CHECK 를 푸는 것이 아니다. 반쪽 반복(전개 로직 무한 루프/0회 반복)을 막는 것이
--         chk_cal_entry_recur 의 존재 이유다. 해소는 **이관 도구가 normRecur() 와 같은 기본값을
--         적용하는 것**이다. CHECK 완화 제안이 나오면 이 줄을 근거로 거절할 것.
--
--     전수 목록: toXML() 에서 `if(...)` 로 감싼 setAttribute / 조건부 자식 요소 전부.
--     대응 컬럼이 있는 것만 적는다. 대응 컬럼이 없는 것은 두 부류로 갈라 아래 ★ 두 절에 따로 적었다:
--       - 버린다(값이 사라져도 된다): entry@hours, lsMigrated, 루트 @version/@generator/@exportedAt, dbGone
--       - 버린다(구조 18, Git, SVN 삭제): category@gitRepo / @svnRepo, entry@source 와 <commits>, root@gitAuthor / @svnAuthor,
--         prefs@gitCommitBody. 아래 '(없앤 절) 로컬에 남기던 값' 참조
--       - 버린다(구조 22, docs/DB-V22-REPORT-HOURS.md): <taskHours>(cal_task_hours), <prefs> 의 서식과 글꼴(cal_user_pref).
--         두 표와 cal_migration_log 는 구조 22 에서 지웠다. 이 머리말에 남은 그 세 표의 대응과 규칙은 옛 기록이다.
--       XML(부재 시)                    → 컬럼                          → 넣을 값(파서 기본값)
--       ------------------------------------------------------------------------------------
--       recur@interval                    cal_entry.recur_interval        1        ← ★ NOT NULL 아님에도 CHECK 가 요구
--       recur@count                       cal_entry.recur_count           0        ← ★ 같은 CHECK
--       recur@until                       cal_entry.recur_until           NULL     (A 와 동일 처리)
--       <recur> 요소 자체 부재            recur_freq/interval/until/count 전부 NULL (= 반복 없음)
--       entry@location                    cal_entry.location              ''       ← NOT NULL. NULL 이면 ERROR 1048
--       entry@categoryId                  cal_entry.cat_no                NULL     ★ 컬럼 이름·타입이 바뀌었다(H 절)
--       entry@remind                      cal_entry.remind                NULL     (normRemind() 가 null)
--       entry@endDate                     cal_entry.end_date              NULL
--       entry 의 <title> 부재/빈값        cal_entry.title                 '(제목 없음)'  ← NOT NULL
--       entry 의 <memo> 부재              cal_entry.memo                  ''       ← NOT NULL
--       todo@prio                         cal_todo.prio                   'normal' ← NOT NULL. NULL 이면 ERROR 1048
--       todo@due / todo@endDate           cal_todo.due / .end_date        NULL
--       todo@completedAt                  cal_todo.completed_at           NULL
--       todo 의 <note> 요소 부재          cal_todo.note                   ''       ← NOT NULL
--       todo 의 <dayNotes> 요소 부재      cal_todo_day_note               행 없음
--       category@source                   cal_category.source             'local'  ← NOT NULL. NULL 이면 ERROR 1048
--       category 의 <name> 부재/빈값      cal_category.name               '(이름 없음)' ← NOT NULL
--       category 의 <description> 부재    cal_category.description        ''       ← NOT NULL
--       entry/todo 의 @createdAt·@updatedAt 부재  각 표의 created_at·updated_at  이관 시각(UTC), 파서도 nowIso() 로 채운다
--         ※ cal_category.updated_at 은 예외다. XML 에 그 속성이 아예 없으므로 '부재'가 아니라
--           '원본 없음'이고, created_at 을 복사한다(아래 1. cal_category 의 이관 규칙이 정본).
--       <taskHours> 요소 부재             cal_task_hours                  행 없음
--       <attendance> 요소 부재            cal_attendance                  행 없음
--       ─ 보고서 서식(<prefs>): 요소 자체가 없는 구버전 XML 이 흔하다. 전부 아래 기본값 ────────
--       <prefs> 요소 자체 부재            cal_user_pref 의 서식 11컬럼    전부 아래 각 줄의 기본값
--       prefs@reportMarker                cal_user_pref.report_marker          '-'   ← NOT NULL
--       prefs@reportMarkerCustom          cal_user_pref.report_marker_custom   ''    ← NOT NULL
--       prefs@reportIndent                cal_user_pref.report_indent          2     ← NOT NULL
--       prefs@reportMarker_daily          cal_user_pref.report_marker_daily    ★ '-' 가 아니다. 아래 ※ 참조
--       prefs@reportMarkerCustom_daily    …_marker_custom_daily                ''
--       prefs@reportIndent_daily          …_indent_daily                       ★ 아래 ※ 참조
--       prefs@reportMarker_weekly         …_marker_weekly / _custom_weekly / _indent_weekly  (daily 와 동일 규칙)
--       prefs@fontFamily                  cal_user_pref.report_font_family     ''    ← '' = 기본 글꼴
--       prefs@fontSize                    cal_user_pref.report_font_size       0     ← 0 = 기본 크기
--
--     ※ ★ 종류별(_daily/_weekly) 3속성의 기본값은 '-'·2 가 **아니다.** fromXML() 의
--       readReportFormatPref(key) 는 세 속성이 모두 없으면 null 을 돌려주고, normalizeReportFormatPrefs()
--       가 그 자리를 **전역값(reportMarker/reportMarkerCustom/reportIndent)으로** 채운다.
--       즉 전역이 '•'/4 인 구파일을 이관하면서 종류별에 '-'/2 를 넣으면, 사용자가 보던 서식이
--       이관 순간 조용히 바뀐다(에러도 경고도 없다). 반대로 세 속성 중 **하나라도** 있으면 그때는
--       marker·indent 만 전역값으로 메우고, ★ markerCustom 은 전역이 아니라 '' 이 된다
--       (readReportFormatPref 가 `(rmc || '')` 를 돌려주고, normalizeReportFormatPref 가 그 ''를
--        문자열로 인정해 폴백을 타지 않는다. 직접 읽어 확인한 비대칭이다. 셋을 같은 규칙으로 적지 말 것).
--     ※ 전역 3값(report_marker/_custom/_indent)은 '종류별과 독립인 별도 설정'이 아니라
--       **마지막으로 본 모드의 거울**이다(syncLegacyReportFormatFields() 가 모드 전환마다 덮어쓴다).
--       그래서 전역과 daily/weekly 가 서로 달라도 정상이다. 어긋난다고 '고쳐서' 넣지 말 것.
--       존치 이유는 하나뿐이다: 종류별 속성이 없는 구파일의 폴백 원본이라 버리면 위 ※ 가 성립하지 않는다.
--
--     ※ 실측(8.4.9, STRICT): 위 'NOT NULL' 표시 컬럼에 NULL 을 넣으면 전부 ERROR 1048
--       (cal_entry.memo/location, cal_todo.prio, cal_category.source 로 확인. 구조 18 전에는 cal_entry.source,
--        cal_entry_commit.hash 로도 확인했다). 즉 이 부류는 대체로 '시끄럽게' 실패한다. 조용히 틀리는 것은
--       recur 두 컬럼(3819 로 전체 롤백) 쪽이다.
--
--     ★★ 이 표에 sort_order 가 없는 것은 빠뜨린 게 아니다. **C 가 아니라 E 다.** 여기가 가장 헷갈리는
--       자리라 못박아 둔다. C 의 규칙은 '속성이 없다 = 파서 기본값' 인데, sort_order 에는 대응 XML
--       속성이 **애초에 없다.** 그래서 '부재 → DEFAULT 0' 으로 처리하면 규칙을 지킨 것 같은데 실제로는
--       배열 순서가 통째로 사라진다. `NOT NULL DEFAULT 0` 이 C 부류처럼 보이는 것이 함정이다.
--       계약: **이관 도구는 sort_order 셋(cal_category, cal_entry, cal_todo)을 XML 문서
--             순서(= fromXML() 배열 인덱스)로 직접 채운다.** 상세와 실측 근거는 계약 E 를 볼 것.
--             값을 안 주고 컬럼 DEFAULT 에 맡기면 오류도 경고도 없이 전 행이 0 이 된다.
--
--     ※ `<rooms>` 요소는 2026-10-21 부터 읽지 않는다(회의실 공용화, 아래 7. 참조). 파서도 이관 도구도 무시한다.
--
--     ※ ★ 근태만은 '미지 값'을 버리지 않고 흡수한다. 이 파일에서 유일한 예외다.
--       fromXML() 의 attendance 매핑은 `ATTEND_STATUS_SET.has(String(st)) ? String(st) : '1'` 이라
--       미지 코드·빈 속성을 **'1'(정근)으로 바꿔** 그 날을 살려 둔다. 같은 값을 setAttendance() 에
--       넣으면 반대로 그 날 기록이 삭제된다(위 A ③ 참조). 두 경로가 서로 다르다.
--       계약: 이관 도구는 파서 쪽을 따른다(F 절의 '파서 결과만 넣는다' 와 일관). 다만 그렇게 들어간
--       '1' 은 사용자가 적은 값이 아니므로 **건수를 사람에게 보고**할 것. 회사 일간보고로 그대로
--       나가는 값이고, netcus 에 손으로 적어 둔 휴가·병가를 '정근'으로 덮을 수 있다(커밋 8adb1ab 가
--       런타임 경로에서 막은 바로 그 사고다). toXML() 도 같은 흡수를 하므로 정상 앱이 만든 파일에는
--       이 경우가 나오지 않는다. 손으로 고친 XML·구버전 파일에서만 나온다.
--
--     ※ undefined ↔ 'local' (cal_category.source) 의 반대 방향: 앱은 개인 과제에 source 키를 만들지
--       않는다(코드 전역에 'local' 문자열 0건). DB 표기를 정본으로 삼되, DB→XML 재생성 시 'local' 이면
--       속성을 쓰지 않아 byte 동일성을 지킨다.
--
--  ── (없앤 절) '로컬에 남기던' 값: category@gitRepo / @svnRepo ─────────────────────
--     그 PC 의 Git 저장소, SVN 작업복사본 경로였다(DB 에 올리지 않고 %APPDATA%\TaskCalendar\repo-paths.json 에 두었다).
--     2026-10-26 Git, SVN 기능을 지우면서(구조 18, docs/GIT-SVN-REMOVAL.md) 앱도 이관도 이 값을 읽지 않는다.
--     사용자 PC 의 repo-paths.json 은 그대로 둔다(읽는 곳이 없어 무해하다). 같은 때 함께 버리는 것:
--     entry@source 와 <commits>(커밋 기록은 가져오지 않는다), root@gitAuthor / @svnAuthor, prefs@gitCommitBody.

--  ── ★ 이관이 버리는 XML 속성: entry@hours 외 (대응 컬럼 없음. 오류가 아니다) ──────
--     data.xml 에는 지금도 <entry hours="120"> 이 들어 있다(toXML 이 여전히 쓴다). 그런데 DB 에는
--     그 값을 받을 컬럼이 없다. 2026-08-11 결정으로 cal_entry.hours_min 을 폐지했기 때문이다.
--     근거: 그 값을 채우는 UI 도 자동계산도 없었고, 소비처는 연구노트용 캘린더 md 의 '일정' 줄
--       ('· 2시간' 표기) 하나뿐이었다. 과제별 분 합계는 계산만 하고 읽는 코드가 없었고 회사(netcus)
--       일간보고에도 들어가지 않는다. 공수의 단일 소스는 cal_task_hours(날짜×과제) 하나다.
--     ★ 계약: 이관 도구는 entry@hours 를 **읽지 않고 그냥 버린다.** 건수 보고도 필요 없다.
--       이 줄이 없으면 도구가 '대응 컬럼이 없다'며 멈추거나, 사람이 컬럼을 다시 만든다.
--       (루트 @exportedAt 과 같은 부류다. 위 B 의 ※ 참조. 대상 목록에 넣지 말 것)
--     ※ 되살릴 조건: 일정 단위 공수를 실제로 입력·소비하는 화면이 생기면 그때 컬럼을 다시 만들고
--       cal_task_hours 와의 단위 차이(분 vs 시간)를 먼저 정할 것. 그때까지는 만들지 않는다.
--
--     같은 부류(읽지 않고 버린다. 대응 컬럼을 만들지 말 것):
--       root@lsMigrated: 구 localStorage(tc_taskHours/tc_attendance) → XML 1회 이관의 종료 마커다.
--         그 이관은 이미 끝났고(migrateLocalStores 는 마커가 서면 재실행하지 않는다), DB 이관의
--         재실행 방지는 cal_migration_log 가 따로 맡는다. 두 마커를 한 컬럼에 겹쳐 두면 'XML 이관
--         완료'와 'DB 이관 완료'가 구분되지 않는다.
--       root@version / @generator / @exportedAt: 파일 메타다(파일이 언제 어느 프로그램에서 나왔나).
--         DB 는 파일이 아니라 사용자별 행의 집합이라 대응 개념이 없다. @exportedAt 은 위 B 의 ※ 도 참조.
--       category@dbGone: toXML 이 쓰지만 조회 시 LEFT JOIN project 로 파생한다(§6). 저장하면
--         DB 의 현재 상태와 어긋난 옛 판정이 굳는다.
--
--  ── D. 불리언 문자열 'true'/'false' → 1/0 ────────────────────────────
--     toXML() 은 두 값을 **문자열**로 쓴다: `el.setAttribute('allDay', e.allDay ? 'true' : 'false')` 와
--     todo 의 같은 꼴 `done`. 대상 컬럼은 TINYINT(1) NOT NULL 이다.
--     전수 확인: 'true'/'false' 표기를 쓰는 XML 속성은 정확히 이 둘뿐이다.
--       cal_entry.all_day ← entry@allDay      cal_todo.done ← todo@done
--
--     ※ 옛 세 번째 불리언 cal_user_pref.git_commit_body('1' 만 쓰는 C 부류)는 구조 18 에서 지웠다.
--       dbGone·lsMigrated 도 같은 '1' 표기지만 대응 컬럼이 없다(위 두 ★ 절 참조).
--     ※ 그래서 'TINYINT 컬럼 = D 부류' 로 세지 말 것. TINYINT 계열에는 불리언이 아닌 것이 섞여 있다
--       (report_indent, report_indent_daily, report_indent_weekly, report_font_size, attendance.overtime).
--       D 부류는 위 둘뿐이고, 나머지는 전부 C(속성 부재 → 기본값)로 처리한다.
--     실측(8.4.9, STRICT): all_day='true' → ERROR 1366, done='false' → ERROR 1366.
--     ★ 그런데 이 부류는 IGNORE 와 만나면 '조용히 틀린 값'이 된다. 아래를 볼 것.
--
--  ── ★ 이관 INSERT/UPDATE 에 IGNORE 를 쓰지 말 것 ────────────────────
--     위 A~D 의 안전 논리는 전부 '실패가 시끄럽다(1292, 1366, 1406, 1452, 3819 로 멈추고 단일 트랜잭션이라
--     전체 롤백되니 사람이 알아챈다)'에 기대고 있다. IGNORE 는 그 전제를 통째로 무너뜨린다.
--     실측(8.4.9, STRICT_TRANS_TABLES, --show-warnings):
--       INSERT IGNORE + chk_cal_entry_recur 위반 → ERROR 가 아니라 Warning 3819, **그 행만 사라지고**
--         트랜잭션은 정상 COMMIT. 같은 문장에 정상 행 2건 + 위반 행 1건을 넣으면 정상 2건만 남았다.
--       UPDATE IGNORE 로 정상 행을 반쪽 반복으로 깨뜨리기 → Warning 3819, 행은 옛 값 그대로(변경 무시).
--       INSERT IGNORE + all_day='true'(D 부류) → Warning 1366 인데 **행은 들어가고 all_day=0 이 된다**.
--         즉 '하루 종일'이 '하루 종일 아님'으로 조용히 뒤집힌다. 이게 가장 나쁜 경우다.
--     ★ 키 전환으로 위험이 하나 늘었다. UNIQUE(user_id, uid) 위반(1062)도 IGNORE 가 삼킨다.
--       그러면 '같은 uid 를 두 번 넣으려던 행'이 조용히 사라지고, 어댑터의 uid→_no 맵에는
--       먼저 들어간 행의 번호가 남아 **두 앱 객체가 같은 DB 행을 가리키게 된다**(H-2 참조).
--     → 이관 도구는 IGNORE 없이 INSERT/UPDATE 하고, 첫 오류에서 롤백한 뒤 사람에게 보고한다.
--     ※ 이 파일 맨 아래 cal_user_rev 시딩의 `INSERT IGNORE` 와 혼동하지 말 것. 그쪽은 목적이 다르다.
--       무시 대상이 CHECK 위반이 아니라 '이미 있는 PK(ERROR 1062)' 하나이고, 재실행 가능성이 요구사항이며,
--       무시된 행은 '이미 올바른 값이 들어 있는 행'이다. 이관에서 무시되는 행은 '데이터가 사라진 행'이다.
--
--  ── E. 파생 컬럼: XML 에 원본이 없다. 어댑터가 '만들어' 넣는다 ──────────
--     A~D 는 전부 'XML 의 값을 어떻게 바꿔 넣나' 였다. 이 부류는 다르다. XML 에 대응하는 것이
--     아예 없고, 어댑터가 문맥에서 계산해야 한다. 그래서 A~D 를 다 지켜도 여기서 조용히 틀린다.
--       컬럼                         XML 의 원본            안 채우면
--       ---------------------------------------------------------------------------------
--       cal_category.sort_order      <category> 문서 순서    ★ 조용히 전 행 0 → 표시 순서 영구 소실
--       cal_entry.sort_order         <entry> 문서 순서       ★ 조용히 전 행 0 → 일정 배열 순서 영구 소실
--       cal_todo.sort_order          <todo> 문서 순서        ★ 조용히 전 행 0 → 할 일 배열 순서 영구 소실
--       cal_category.cat_no          없음(대리키)            ERROR 1364 (아래 ★ 참조)
--       cal_entry.entry_no           없음(대리키)            ERROR 1364
--       cal_todo.todo_no             없음(대리키)            ERROR 1364
--
--     ★ 대리키 3개(cat_no, entry_no, todo_no)도 이 부류다. 2026-08-24 키 전환으로 새로 들어왔다.
--       DEFAULT 도 AUTO_INCREMENT 도 없으므로 안 채우면 STRICT 에서 그 자리에 1364 로 멈춘다(시끄러운 쪽).
--       할당 규칙과 그것이 왜 경합에 안전한지는 아래 H-1 과 11. cal_user_rev 의 주석에 있다.
--       ※ AUTO_INCREMENT 를 붙이지 않은 것은 취향이 아니라 실측 결정이다. 붙이면 MySQL 이 그 컬럼을
--         어떤 인덱스의 선두로 요구해 불필요한 KEY 가 강제되고, 실측에서 보조 인덱스 합이
--         25.59MB → 34.13MB 로 늘었다. 되돌리자는 제안이 나오면 이 줄을 근거로 거절할 것.
--
--     ★ 위험한 것은 sort_order **셋**이다(2026-08-27 에 cal_entry·cal_todo 가 합류해 넷이었다가 2026-10-21 cal_room 폐지로 셋).
--       NOT NULL **DEFAULT 0** 이라 안 채워도 INSERT 가 성공한다.
--       오류도 경고도 없고 CHECK 도 게이트도 못 잡는다. 값이 '틀린' 게 아니라 '전부 같은' 상태가
--       되기 때문이다. 실측(8.4.9): sort_order 를 뺀 3행 INSERT → 성공, 세 행 모두 0.
--     ★★ 계약(이관 도구): **세 표 모두 sort_order 를 XML 문서 순서로 채운다.** 빼먹으면 조용히 0 이 된다.
--       cal_category ← <categories> 안의 <category> 등장 순서
--       cal_entry    ← <entries> 안의 <entry> 등장 순서 (= fromXML 이 만든 state.entries 배열 인덱스)
--       cal_todo     ← <todos> 안의 <todo> 등장 순서   (= 빈 text 를 filter 로 버린 **뒤**의 배열 인덱스)
--       ※ 값은 0,1,2… 로 건너뛰지 말 것(아래 ※ 규칙). 순서만 맞으면 되지만, 재이관 왕복 서명이
--         값 자체를 비교하므로 규칙을 고정해 둔다.
--       ※ '문서 순서' 의 정본은 XML 텍스트가 아니라 **fromXML() 이 돌려준 배열의 인덱스**다.
--         파서가 버리는 항목이 있어서(계약 F: 빈 <todo>·범위 밖 dayNote) 두 순서가
--         어긋날 수 있다. 계약 F 의 '파서를 통과한 결과만 넣는다' 와 짝을 이루는 줄이다.
--     ※ sort_order 의 조용함을 DEFAULT 를 빼서 메우려 하지 말 것. DEFAULT 0 을 빼면 '순서 없음'을
--       표현하던 기존 행과 ALTER 백필이 전부 깨진다(설계 §5.5 의 '추가 컬럼은 DEFAULT 필수' 규칙).
--       조용한 쪽은 DB 가 아니라 계약과 §8 서명으로 막는다. (DEFAULT 없이 1364 로 시끄럽게 멈추던 대비 예였던
--       cal_entry_commit.seq 는 구조 18 에서 표째 없어졌다)
--       설계 §5.3 이 이 컬럼을 둔 이유가 그거다. 화면 순서는 배열 순서인데 created_at 이 대부분
--       같은 밀리초라(실측 37개 중 33개) 대체할 수단이 없다. 안 채우면 이관 순간 순서가 사라지고,
--       사용자는 '순서가 뒤죽박죽'으로만 느낀다. 원본이 없으니 사후 복구도 안 된다.
--       ★ 2026-08-27 에 cal_entry·cal_todo 가 **정확히 같은 상황**임이 실측으로 확인됐다(사용자 실 data.xml):
--         일정 23건 중 22건, 할 일 7건 중 5건이 같은 밀리초(2026-06-23T04:45:32.051Z)다.
--         (entry_date, created_at) 쌍으로 묶어도 동률 그룹이 2개 남고, 그중 한 그룹(2026-06-22 의 3건)은
--         두 값이 완전히 같아 어떤 보조정렬로도 갈라지지 않는다. 문서 순서 [wk3, e22a, e22b] 가
--         이관 후 [e22a, e22b, wk3] 로 뒤바뀌는 것을 게이트가 재현했다(tests/calendar-adapter.mjs).
--         ※ '화면이 렌더할 때 다시 정렬하니 괜찮다' 는 반론은 실측으로 기각됐다. 그 정렬(entrySort·sortS)도
--           created_at 에서 끝나고 JS sort 는 안정 정렬이라, 동률이면 배열 순서가 그대로 화면에 나온다.
--     ★ sort_order 를 cat_no, entry_no, todo_no 로 대체하려 하지 말 것. 둘은 다른 값이다. 번호는 '한 번
--       정해지면 안 변하는 신원'이고 sort_order 는 '사용자가 끌어 옮기면 바뀌는 표시 순서'다. 순서를 번호
--       로 표현하면 재정렬이 곧 PK 변경(=자식 재배선)이 되어, 키 전환으로 없앤 문제가 되돌아온다.
--       게다가 번호는 MAX()+1 이라 **재사용된다**(H-1). 마지막 행을 지우고 새로 만들면 그 항목이
--       배열 끝이 아니라 옛 자리로 돌아간다.
--     ※ 규칙: 문서에 나타난 순서대로 0,1,2… (건너뛰지 말 것. 앱은 값의 크기가 아니라 정렬 결과만 본다).
--     ※ 이 부류는 §8 의 이관 왕복 서명에 반드시 포함시킬 것. 서명에서 빠지면 순서가 통째로
--       뒤집혀도 게이트가 초록불을 낸다(설계 §8 이 카테고리 서명에 sort_order 를 넣은 이유).
--       ★ 단 cat_no, entry_no, todo_no 는 서명에 **넣지 말 것.** 그 번호는 이 DB 안에서만 뜻이 있고
--         같은 XML 을 두 번 이관하면 다른 번호가 나오는 것이 정상이다. 서명에 넣으면 정상 왕복이
--         전부 불일치로 보고된다. 서명의 신원 축은 uid 다.
--
--  ── F. 파서가 '버리는' 값 (XML 에 있는데 앱은 안 만드는 것) ──────────────
--     C 는 '속성이 없을 때' 였고 이건 정반대다. 속성이 **있는데** fromXML() 이 그 항목을 버린다.
--     그대로 넣으면 앱이라면 존재하지 않았을 행이 DB 에 생긴다. DB 는 대체로 막지 못한다.
--
--       XML 에 있는 것                     fromXML() 의 처리            그대로 넣으면
--       ---------------------------------------------------------------------------------
--       <text> 가 빈 <todo>                `.filter(t => t.text)`       cal_todo 에 todo_text='' 행.
--                                          항목 자체를 폐기              CHECK 없음 → 통과. 유령 할일
--       due 범위 밖 <dayNote>              normalizeTodoDayNotes() 가   cal_todo_day_note 에 부모 기간
--       (date < due 또는 > endDate)        탈락시킴                      밖 행. DB 로는 표현 불가한 제약
--       due 가 아예 없는 todo 의 dayNote   같은 함수가 전부 버림         같은 유령 행
--       <rooms> 의 <room> 전부             2026-10-21 부터 읽지 않는다    넣을 표가 없다(cal_room 폐지)
--       중복 <except date>                 dedup 안 함(A 부류 아님)      PK(user_id,entry_no,except_date)
--                                                                        가 1062 → 이관 전체 롤백
--       실재하지 않는 날짜의                fromXML 이 isRealDate(date)   cal_attendance 에 2026-02-30
--       <attendance day date="2026-02-30"> 로 그 날을 통째로 버림        같은 행. DATE 컬럼이 STRICT 에서
--                                                                        1292 로 막으므로 여기는 시끄럽다
--       <taskHours> 의 같은 경우           같은 isRealDate 검사           cal_task_hours 도 동일
--       ★ 중복 <category id>                fromXML 은 dedup 하지 않는다  UNIQUE(user_id,uid) 가 1062.
--         / 중복 <entry id> / <todo id>     (앱은 나중 것이 배열에 그냥   entry·todo 도 같다.
--                                            더 붙는다)                   → 2026-08-24 키 전환으로 새로 생긴 줄
--
--     ★ 계약: 이관 도구와 런타임 저장은 **fromXML() 을 통과한 결과만** DB 에 넣는다. XML 을 직접
--       파싱해 INSERT 하지 말 것. 그러면 이 부류가 통째로 해소된다(파서가 이미 다 버렸으므로).
--       그게 불가능한 도구라면 위 줄들을 손으로 구현하고, 버린 건수를 사람에게 보고할 것.
--       ※ 마지막 줄(중복 id)만은 파서를 통과시켜도 해소되지 않는다. 파서가 dedup 을 하지 않기 때문이다.
--         옛 스키마에서는 PK(login_id,id) 가 같은 1062 를 냈으므로 위험도는 그대로다(새로 생긴 위험이
--         아니라, 막는 제약의 이름이 PRIMARY 에서 uq_*_uid 로 바뀐 것뿐이다). 장애 대응 때 제약 이름으로
--         원인을 찾는 절차가 있다면 그 이름을 함께 고칠 것.
--     ※ 왜 '보고'가 필요한가: 버리는 게 정상이지만 '몇 개를 버렸는지'는 사용자가 알아야 한다.
--       빈 할일 200개를 조용히 버리면 '이관에서 데이터가 샜다'는 의심을 나중에 못 푼다.
--
--     ★★ 예외 하나: 근태(<attendance>)는 fromXML() 을 통과시키면 안 된다.
--       위 계약('파서 통과 결과만 넣는다')이 근태에서만은 정반대로 작동한다. 실측(앱 코드 직접 확인):
--         getAttendance()  무효·미기록 → null       ← 2026-08-11 커밋에서 고친 것
--         setAttendance()  무효·빈 값 → 그 날 기록 삭제  ← 같은 커밋
--         fromXML()        무효 status → '1'(정근)으로 흡수  ★ 안 고쳐졌다
--         toXML()          무효 status → '1' 로 흡수        ★ 안 고쳐졌다
--       즉 이관 도구가 fromXML() 결과를 그대로 쓰면, 손편집·구버전 XML 의 무효 status 가 전부
--       '정근' 행으로 DB 에 굳는다. 그 커밋이 고친 결함(미기록을 정근으로 흡수)이 이번엔
--       **영구 데이터로** 재현되는 것이다. 앱 버그는 화면만 틀리지만 이건 되돌릴 원본이 없다.
--
--       계약: <attendance><day> 는 XML 에서 직접 읽고, status 가 코드 목록에 없으면
--             **행을 만들지 않는다**(NULL 도 '' 도 아니다. 행 부재가 곧 '미기록'이다).
--             chk_cal_attendance_status 가 '' 를 막으므로 실수하면 3819 로 시끄럽게 실패한다.
--             버린 날짜 수를 사람에게 보고할 것(위 ※ 와 같은 이유).
--       ※ toXML() 쪽 흡수는 DB→XML 내보내기에서 같은 왜곡을 만든다. 다만 DB 에는 무효 status 가
--         애초에 들어갈 수 없으므로(CHECK) 그 경로는 발화하지 않는다. 앱 코드를 고칠 필요는 없다.
--         고치려면 '미기록 = day 요소를 쓰지 않는다' 가 되어야 하고, 그건 XML 포맷 변경이다.
--
--
--  ══ G. DB → 앱 (읽기 경로, 위 A~F 의 반대 방향) ═══════════════════════
--     A~F 는 전부 'XML/앱 → DB' 였다. 부팅 조회는 반대로 가고, 규칙이 대칭이 아니다.
--     목표는 하나다: **fromXML() 이 돌려주던 것과 똑같은 모양의 객체**를 만든다.
--     앱 전체를 고치지 않고 재료만 바꾸는 것이므로, 모양이 한 군데라도 다르면 그 자리에서
--     화면이 깨지거나(터지면 다행) 조용히 다르게 그려진다.
--
--     최상위 반환 객체(fromXML() 의 return 과 키가 정확히 같아야 한다):
--       { categories, entries, todos, taskHours, attendance,
--         reportMarker, reportMarkerCustom, reportIndent,
--         reportFormatPrefs, reportFont }
--     ★ 최상위 키는 **늘지 않는다.** 늘려야 할 것 같으면 그건 대개 원소의 키다.
--       (15키에서 세 번 줄었다: 2026-09-01 lsMigrated, 2026-10-21 rooms(회의실 공용화),
--        2026-10-26 gitAuthor, svnAuthor, gitCommitBody(Git, SVN 삭제, 구조 18). 지금은 10키다.)
--
--     ※ (없앤 예외) 2026-08-27 에 categories 원소에 usesRepo(boolean)를 붙였던 의도된 예외는
--       2026-10-26 Git, SVN 삭제(구조 18)로 없앴다. 원소의 키 집합은 다시 fromXML() 과 같다
--       (source·dbGone 의 '있을 때만 키' 규칙은 G-6).

--  ── G-1. 이름이 다르다 ────────────────────────────────────────────────
--     DB 는 snake_case, 앱은 camelCase 인데 단순 변환으로 안 되는 것들이 있다.
--       cal_category.description      → category.desc        ★ description 아님
--       cal_todo.todo_text            → todo.text            ★ todoText 아님
--       cal_entry.entry_date          → entry.date           ★ entryDate 아님
--       cal_entry.all_day             → entry.allDay
--       cal_attendance.work_date      → attendance 맵의 키
--
--     ★★ 2026-08-24 키 전환으로 여기가 크게 늘었다. **uid ↔ 앱의 id** 대응이 핵심이다.
--       어댑터는 조회 결과의 uid 를 state 객체의 **id** 로 되돌려야 한다. 번호(_no)가 아니다.
--       cal_category.uid              → category.id          ★ 앱은 이 값으로 과제를 가리킨다
--       cal_entry.uid                 → entry.id             ★ 반복 일정의 시리즈 id 로도 쓰인다
--       cal_todo.uid                  → todo.id
--       cal_entry.cat_no              → entry.categoryId     ★ **번호가 아니라 그 과제의 uid 로 되돌린다**
--       cal_todo.cat_no               → todo.categoryId      ★ 같음
--       cal_task_hours.cat_no         → taskHours 맵의 **안쪽 키**(= 그 과제의 uid)
--     ★ cat_no 를 그대로 state 에 넣으면 무슨 일이 나는가: 앱은 `e.categoryId === c.id` 로 비교하는데
--       한쪽은 숫자 7, 다른 쪽은 문자열 'c-…' 라 **어떤 일정도 어떤 과제에도 안 붙는다.** 전부 '미분류'로
--       그려지고, 오류는 하나도 안 난다. 색, 필터, 과제별 보고서가 통째로 비는데 원인은 안 보인다.
--     ★ 반대로 uid 만 있고 번호를 안 들고 있으면 **쓰기를 못 한다**(H-2). 어댑터는 둘 다 들고 있어야 한다.
--       state 에는 uid 만, 별도 맵에는 uid↔_no 를 둔다.
--       cal_entry_except.entry_no / cal_todo_day_note.todo_no
--         → 앱 객체에 대응이 **없다.** 부모 객체 안으로 접히는 값이라 state 에 나타나지 않는다
--           (G-5 의 접는 규칙 참조). 이 둘을 state 에 흘리지 말 것.
--       cal_*.user_id → 앱 객체에 대응이 **없다.** state 는 항상 '나 한 사람'이라 소유자 축이 없다.
--         조회 결과에서 걷어낼 것. 넣으면 toXML() 이 모르는 키를 만나고, §8 왕복 서명도 어긋난다.
--     나머지는 snake→camel 로 기계 변환이 되지만, 위 표에 있는 것은 표를 보고 쓸 것.
--
--  ── G-2. NULL → '' (A 의 역방향) ──────────────────────────────────────
--     앱은 '값 없음'을 빈 문자열로 들고 있다. NULL 을 그대로 넘기면 `if(e.startTime)` 류 검사가
--     통과하는 것까지는 같지만, 문자열 메서드(.slice·.localeCompare)에서 터진다.
--       start_time, end_time, end_date(entry·todo), due, recur_until
--       - completed_at
--     ※ 반대로 NULL 을 유지해야 하는 것도 있다. cat_no(앱의 categoryId 는 `|| null` 로 다룬다.
--       NULL 인 cat_no 는 '' 가 아니라 **null** 로 되돌린다),
--       remind(null = '기본 사다리', 0 = '알림 없음'. ''로 바꾸면 두 상태가 뭉개진다).
--
--  ── G-3. DATETIME(3) → ISO 'Z' (B 의 역방향) ──────────────────────────
--     앱의 시각은 전부 nowIso() = toISOString() 산출물 형태다. DB 값은 UTC 이므로
--     'yyyy-MM-dd HH:mm:ss.fff' → 'yyyy-MM-ddTHH:mm:ss.fffZ' 로 되돌린다.
--     대상: category.createdAt, entry.createdAt/updatedAt, todo.createdAt/updatedAt/completedAt
--     ※ completed_at 은 NULL 이면 '' 다(G-2). ISO 변환은 값이 있을 때만.
--     ★ 낙관적 잠금 토큰은 이 변환을 거친 값이 아니다. §3.3 이 요구하는 @prev 는
--       **DB 가 준 원문 문자열**이다. state 에 넣지 말고 어댑터가 따로 보관할 것(G-6).
--
--  ── G-4. TINYINT → boolean (D 의 역방향) ──────────────────────────────
--     all_day → entry.allDay(true/false), done → todo.done
--     ※ 0/1 을 그대로 넘기지 말 것. 앱은 `e.allDay ? …` 로 쓰므로 당장은 같게 동작하지만,
--       toXML() 이 `e.allDay ? 'true' : 'false'` 로 쓰기 때문에 내보내기에서만 값이 달라진다.
--
--  ── G-5. 정렬 컬럼 → 배열 순서 / 행 → 맵 (E 의 역방향) ────────────────
--     DB 는 행 집합이고 앱은 배열·객체다. 접는 규칙이 표마다 다르다.
--       cal_category    ORDER BY sort_order, uid → categories 배열. sort_order·cat_no 는 state 에 넣지 않는다
--       cal_entry       ORDER BY sort_order, uid → entries 배열. sort_order·entry_no 는 state 에 넣지 않는다
--       cal_todo        ORDER BY sort_order, uid → todos 배열. sort_order·todo_no 는 state 에 넣지 않는다
--       cal_entry_except ORDER BY except_date → entry.recurExcept 문자열 배열
--       cal_todo_day_note → todo.dayNotes = { 'YYYY-MM-DD': '설명' }   (배열 아님)
--       cal_task_hours    → taskHours   = { 'YYYY-MM-DD': { 과제uid: 시간 } }  (2단 중첩)
--                            ★ 안쪽 키는 cat_no 가 아니라 그 과제의 **uid** 다(G-1).
--                              JOIN cal_category 로 되돌리거나, 이미 만든 _no→uid 맵을 쓴다.
--       cal_attendance    → attendance  = { 'YYYY-MM-DD': { status, overtime } }
--     ★ ORDER BY 를 빠뜨리면 MySQL 이 어떤 순서를 주는지 보장이 없다. '대체로 맞게' 나오다가
--       행이 늘거나 실행계획이 바뀌면 순서가 뒤집힌다. 화면 순서가 이유 없이 달라진다.
--     ★ ORDER BY 에 cat_no, entry_no, todo_no 를 쓰지 말 것. 번호는 '만들어진 순서'일 뿐이고
--       삭제 후 재사용되므로(11. cal_user_rev 주석) 표시 순서의 근거가 되지 못한다.
--     ★★ 2026-08-27 에 cal_entry·cal_todo 의 정렬키가 확정됐다(그 전에는 cal_todo 줄이 '…' 로 열려
--        있었고, 어댑터가 created_at 을 임시 정렬키로 쓰고 있었다). **created_at 은 정렬키가 아니다.**
--        근거는 계약 E 의 실측이다. 일정 23건 중 22건, 할 일 7건 중 5건이 같은 밀리초라 순서를
--        결정하지 못한다. 배열 순서의 유일한 근거는 sort_order 다.
--     ★★ 같은 날 cal_entry 에서 **entry_date 를 정렬키에서 뺐다.** 이 줄은 원래 'ORDER BY entry_date'
--        였다. 정정이므로 근거를 남긴다.
--        - 이 절의 목표는 'fromXML() 이 돌려주던 것과 똑같은 모양' 인데, fromXML 의 entries 배열은
--          **문서 순서이고 날짜순이 아니다.** entry_date 를 1차 키로 두면 그 배열을 재현할 방법이
--          아예 없다(게이트 실측: real 픽스처 23자리 중 22자리가 어긋난다).
--        - 옛 'ORDER BY entry_date' 는 sort_order 가 없던 시절의 대용품이었다. 뜻은 '무순서를 두지
--          말라' 였고, 이제 그 자리를 sort_order 가 정확히 채운다.
--        - 화면은 달라지지 않는다(앱 코드 직접 확인): state.entries 를 날짜순으로 신뢰하는 곳이 없다.
--          entriesOn()·groupByDateHtml() 이 **먼저 날짜로 묶은 뒤** entrySort 로 정렬하고, 작업일지는
--          rows.sort(date,time) 한다. 배열 순서가 새어 나오는 곳은 entrySort 의 동률뿐인데 그건 언제나
--          '같은 날짜 안' 이라, 날짜로 먼저 정렬하든 안 하든 같은 날짜 안의 상대 순서는 **동일**하다.
--        ★ 되돌리자는 제안이 나오면 이 세 줄을 근거로 거절할 것. 되돌리는 순간 게이트가 다시 빨간불이 된다.
--     ★ 마지막 티브레이커가 uid 인 이유(세 표 공통: category=uid, entry=uid, todo=uid. 옛 cal_room 은 name 이었다):
--        sort_order 가 동률인 상태는 정상이 아니지만(계약 E 가 0,1,2… 를 요구한다), 이관이 그 값을
--        빠뜨리면 **전 행이 0** 이 되어 실제로 벌어진다. 그때 티브레이커가 없으면 MySQL 이 매 부팅
--        다른 순서를 줄 수 있다. '순서가 틀렸다' 보다 '순서가 매번 바뀐다' 가 훨씬 나쁜 증상이고
--        재현이 안 돼 원인 추적도 막힌다. uid 는 UNIQUE(user_id, uid) 라 순서를 완전히 결정한다.
--        ※ 이 티브레이커의 대가는 인덱스로 정렬을 끝낼 수 없다는 것이다(실측: 넣는 순간 filesort).
--          사용자당 수십 행이라 무시할 수 있다. 근거와 EXPLAIN 은 cal_entry 의 인덱스 주석에 있다.
--        ※ _no 를 티브레이커로 쓰지 말 것. 위 ★ 과 같은 이유(재사용되는 번호)다.
--     ★ cal_attendance 는 **행이 없는 날짜의 키를 만들지 않는다.** 그게 '미기록' 이다
--       (getAttendance() 가 그 자리에서 null 을 돌려준다). 빈 객체나 status:'' 를 넣지 말 것.
--
--  ── G-6. DB 에 없는 것을 무엇으로 채우나 ★ 가장 위험한 절 ─────────────
--     아래는 조회 결과에 없다. 안 채우면 undefined 가 되고, undefined 는 대부분의 검사를
--     조용히 통과하므로 **터지지 않고 다르게 동작한다.**
--
--       entry.hours          → null 로 채운다.
--                              컬럼을 폐지했다(위 '이관이 버리는 XML 속성' 참조). undefined 로 두면
--                              `e.hours != null` 이 우연히 같게 동작하지만 명시가 낫다.
--
--       (category.gitRepo, category.svnRepo, category.usesRepo 는 2026-10-26 Git, SVN 삭제(구조 18)로 없앴다.
--        로컬 repo-paths.json 과 cal_category.uses_repo 를 읽던 절이었다. 이제 채우지도 싣지도 않는다)

--       category.dbGone      → source='db' 인 행만, LEFT JOIN project 로 파생한다(§6).
--                              컬럼으로 저장하지 않는다. 파생값 캐시라 ADR-18 과 충돌한다.
--
--       category.source      → 'db' 일 때만 키를 만든다. 'local' 이면 **키 자체를 넣지 않는다**
--                              (앱은 개인 과제에 source 키를 만들지 않는다. 계약 C 의 역방향).
--
--       state.lsMigrated     → ★★ 반드시 **true**. 이게 이 절에서 제일 위험하다.
--                              false 나 undefined 면 migrateLocalStores() 가 실행되어
--                              WebView2 의 localStorage(tc_taskHours, tc_attendance)를 읽어
--                              state 에 병합하고 save() 한다. DB 모드에서는 그 좀비 데이터가
--                              **DB 로 들어간다.** 게다가 mergeLegacyStores() 는 무효 근태 코드를
--                              유효 코드로 정규화하므로, 방금 구조로 막은 '미기록 → 정근' 이
--                              그 경로로 되살아난다. 함수 주석 자신이 "재실행하면 사용자가 지운
--                              값이 되살아난다(좀비)" 라고 적고 있다.
--                              DB 모드는 그 이관이 이미 끝난 세계이므로 true 가 사실이기도 하다.
--                              ★ 그 좀비 taskHours 의 과제 id 는 대부분 이미 없는 과제를 가리킨다.
--                                키 전환 후에는 cat_no 로 해석조차 안 되므로 H-3 의 중단 경로를 탄다.
--                                즉 증상이 '조용한 오염'에서 '요란한 저장 실패'로 바뀔 뿐, 원인은 같다.
--
--       낙관적 잠금 토큰      → state 에 넣지 않는다. 어댑터가 별도 맵으로 보관한다:
--                              Map<'표:<표>_no' → DB 가 준 updated_at 원문>.
--                              ★ 키에서 login_id 가 빠졌다. 한 세션은 한 사용자이고(user_id 고정)
--                                _no 는 그 사용자 안에서 유일하므로 소유자 축이 필요 없다.
--                                옛 키 '표:login_id:id' 를 그대로 쓰면 login_id 가 개명된 뒤
--                                맵이 통째로 미스가 되어 첫 편집이 전부 충돌 오탐이 된다.
--                              §3.3 이 앱의 entry.updatedAt 을 쓰지 말라고 한 이유는 JS 가
--                              편집마다 nowIso() 로 덮기 때문이다. 저장할 때 이 맵에서 꺼내
--                              @prev 로 쓰고, 성공 응답의 새 값으로 갱신한다.
--                              ※ cal_category·cal_user_pref 는 state 에 updatedAt 키가 아예
--                                없으므로(fromXML 확인) 이 맵이 유일한 보관처다.
--
--  ── G-7. (없앤 절) 커밋 ────────────────────────────────────────────────
--     커밋 목록(cal_entry_commit → entry.commits)을 어떻게 읽을지 정하던 절이었다(2026-09-01 에 부팅 전량 읽기로 개정).
--     2026-10-26 Git, SVN 삭제(구조 18)로 표도 키도 없어졌다. 부팅 조회와 타인 열람은 커밋을 읽지 않고,
--     entry 에는 commits 와 source 키가 없다.

--  ══ H. 대리키 해석: 앱의 문자열 id ↔ DB 의 번호 (2026-08-24 신설, 양방향) ═══
--     앱은 과제, 일정, 할일을 **문자열 id** 로만 가리킨다(c-<uuid>, e-<uuid>, t-<uuid>, db-<project.uid>).
--     DB 는 2026-08-24 부터 그것들을 **번호**로 가리킨다(cat_no, entry_no, todo_no).
--     그 사이를 잇는 코드가 어댑터에 없으면 조회는 되는데 **모든 쓰기가 그 자리에서 멈춘다.**
--     A~G 를 다 지켜도 소용없으므로 별도 부류로 둔다.
--
--  ── H-1. 번호는 누가, 어떻게 매기나 ───────────────────────────────────
--     ★ AUTO_INCREMENT 를 쓰지 않는다(위 E 절의 근거: 강제 인덱스로 보조 인덱스 합 25.59→34.13MB).
--     ★ 시퀀스 표도 두지 않는다. 사용자별 카운터를 **쓰기 트랜잭션 안에서** 계산한다:
--
--         -- (1) 모든 쓰기 트랜잭션의 첫 문장(§3.1). 이 순서는 불변이다.
--         INSERT INTO cal_user_rev (user_id, rev) VALUES (?, 1)
--           ON DUPLICATE KEY UPDATE rev = rev + 1;
--         -- (2) 그 뒤에 새 행의 번호를 뽑는다.
--         SELECT COALESCE(MAX(entry_no), 0) + 1 FROM cal_entry WHERE user_id = ?;
--
--     왜 이것이 경합에 안전한가(실측으로 확인할 것. 아래 ※ 참조):
--       (1) 의 ODKU 는 **이미 있는 행**을 갱신하므로 그 사용자의 cal_user_rev 행에 배타 락을 잡고
--       트랜잭션이 끝날 때까지 놓지 않는다. cal_user_rev 는 배포 시 app_user 전원 시딩이 강제라
--       (이 파일 맨 아래) 그 행은 항상 존재한다. 따라서 **같은 user_id 의 쓰기는 (1) 에서 이미
--       직렬화**되어 있고, (2) 의 MAX() 와 그 뒤의 INSERT 사이에 다른 세션이 끼어들 수 없다.
--       다른 user_id 는 다른 행이라 서로 막지 않는다(경합 없음).
--       ※ 이 안전성은 (1) 을 **정말로 먼저** 실행할 때만 성립한다. (1) 을 건너뛰고 (2) 부터 하면
--         두 세션이 같은 MAX() 를 읽어 같은 번호로 INSERT 하고, 한쪽이 1062(PRIMARY)로 죽는다.
--         조용히 틀리지는 않지만 사용자에게는 '가끔 저장이 실패한다'로 보인다.
--       ※ ★★ '먼저' 는 문장 순서만의 문제가 아니다. **리드뷰(read view)가 언제 굳는가**의 문제다.
--         이 계약에는 격리수준 의존이 숨어 있었다. 이제 조건으로 명시한다.
--           - REPEATABLE READ 에서 리드뷰는 그 트랜잭션의 **첫 일관읽기** 시점에 굳는다.
--             (1) 의 ODKU 는 잠금읽기라 리드뷰를 만들지 않는다 → (1) 이 정말 첫 문장이면 (2) 의
--             MAX() 가 첫 일관읽기가 되어 최신 커밋을 본다(안전).
--           - 그런데 (1) **앞에** 일관읽기가 한 줄이라도 있으면 리드뷰가 거기서 굳는다.
--             그 뒤 다른 자리가 커밋한 행을 (2) 가 **못 보고**, 낡은 MAX() 로 발번해 1062 로 죽는다.
--             ★ 그 '한 줄' 은 cal_entry 를 읽을 필요도 없다. **무관한 표 한 줄이면 충분하다.**
--         2026-08-24 실측(8.4.9, 격리 DB, 두 연결. A=발번 세션, B=그 사이에 끼어들어 커밋하는 세션.
--         cal_entry 에 entry_no=1 하나만 둔 상태에서 시작):
--           - RR + (1) 앞에 cal_entry 일관읽기 1줄  → A 가 2를 발번 → **ERROR 1062 (PRIMARY '1-2')**
--           - RR + (1) 앞에 app_user  일관읽기 1줄  → A 가 2를 발번 → **ERROR 1062** (표가 달라도 같다)
--           - RR + (1) 이 정말 첫 문장             → A 가 3을 발번 → 성공
--           - READ COMMITTED + (1) 앞에 읽기 1줄   → A 가 3을 발번 → 성공(문장마다 리드뷰를 새로 뜬다)
--         ⇒ **계약 조건 두 가지. 둘 중 하나만 지켜도 안전하지만, 둘 다 지킬 것.**
--           ㄱ) 쓰기 연결은 READ COMMITTED 다(설계 §3.2). 이 격리수준이면 (2) 는 항상 최신을 본다.
--           ㄴ) 그 위에서도 (1) 앞에는 어떤 SELECT 도 두지 않는다(어댑터가 '현재 상태 확인' 한 줄을
--               습관처럼 앞에 붙이기 쉽다. 그 한 줄이 정확히 이 사고다).
--         ★ 설계 §3.2 의 READ COMMITTED 는 이제 '이웃 사용자 차단(1205) 회피' 만이 아니라
--           **번호 유일성의 전제**이기도 하다. 두 절이 이 한 줄로 묶였다. §3.2 를 '성능 이야기'로
--           읽고 빼면 번호가 깨진다.
--         ※ 다행히 조용히 틀리지는 않는다(1062 로 시끄럽게 죽고, 재시도하면 성공한다).
--           바로 그래서 오래 남기 쉽다. '가끔 저장이 실패하는' 산발적 증상으로만 보인다.
--       ※ cal_user_rev 에 별도 카운터 컬럼(next_entry_no …)을 두는 안은 기각했다. 표당 한 컬럼씩
--         13개가 붙고, 그 값이 실제 행과 어긋나는 경로(부분 복구, 손수정, 표 단위 재적재)가 생기면
--         1062 이거나 **번호 재사용**이 된다. MAX()+1 은 데이터 자신이 근거라 어긋날 수가 없다.
--     ★ 번호는 **재사용된다**(MAX 기준이므로 마지막 행을 지우면 그 번호가 다음에 다시 나온다).
--       안전한 이유: 앱은 번호를 보지 않고(uid 로 본다), 자식 표는 부모 삭제 시 ON DELETE CASCADE 로
--       함께 사라지며(except, day_note), 유일하게 CASCADE 가 아닌 참조인 cal_task_hours 는
--       RESTRICT 라 과제가 남아 있는 동안에만 존재한다. 즉 '지워진 번호를 가리키는 행'이 남을 수 없다.
--       ★ 다만 어댑터의 uid→_no 맵은 예외다. 삭제한 행의 항목을 **반드시 즉시 지울 것.**
--         남겨 두면 나중에 같은 번호를 받은 **다른** 행을 가리키게 되고, 그 오염은 조용하다.
--     ★ 이 규칙은 이관 도구에도 그대로 적용된다. 이관은 사용자별 단일 트랜잭션이므로 도구가
--       메모리에서 1,2,3… 을 붙여도 되지만, 그때도 (1) 을 먼저 실행해야 한다(다른 자리에서
--       같은 사용자가 앱을 켜 놓았을 수 있다).
--
--  ── H-1b. 새 항목의 sort_order 는 무엇으로 주나 (쓰기 계층 계약) ───────
--     ※ 2026-08-27 신설. 쓰기 계층은 아직 없다. 만들 때 이 절을 구현할 것.
--     대상: cal_category, cal_entry, cal_todo (sort_order 를 가진 세 표 전부. cal_room 은 2026-10-21 폐지).
--
--     ★ 값: 그 사용자 안에서 **MAX(sort_order) + 1**. 즉 새 항목은 배열의 **끝**에 붙는다.
--       근거: 앱이 실제로 그렇게 한다(state.entries.push / state.todos.push / categories.push).
--       ※ 0-base 라 빈 표에서 0 이 나와야 한다 → `COALESCE(MAX(sort_order), -1) + 1`.
--         `COALESCE(MAX(...), 0) + 1` 로 쓰면 첫 항목이 1 이 되어 값 규칙(0,1,2…)이 어긋나고,
--         §8 왕복 서명이 sort_order 값 자체를 비교하므로 재이관 대조가 전부 틀어진다.
--
--     ★ 자리: **<표>_no 를 뽑는 그 자리에서, 같은 문장으로 함께 뽑는다.** 위 (2) 를 이렇게 쓴다:
--         SELECT COALESCE(MAX(entry_no), 0) + 1, COALESCE(MAX(sort_order), -1) + 1
--           FROM cal_entry WHERE user_id = ?;
--       왜 같은 자리여야 하는가: 둘 다 '그 사용자의 현재 최댓값' 이라 (1) 의 rev 락이 직렬화해 주는
--       구간 안에서 읽어야 한다는 조건이 **정확히 같다.** 락 밖에서 읽으면 두 세션이 같은 값을 본다.
--       ★★ 그런데 결과는 정반대다. entry_no 충돌은 1062 로 **시끄럽게** 죽지만, sort_order 충돌은
--         UNIQUE 가 없어 **아무 일도 안 일어난다.** 두 항목이 같은 sort_order 를 갖고, 순서는 G-5 의
--         uid 티브레이커가 임의로 정한다. 즉 sort_order 쪽이 더 위험하다(조용하다).
--         그래서 '번호는 락 안에서, 순서는 나중에 대충' 이 성립하지 않는다. 한 문장으로 묶어 둘 것.
--       ※ 두 값을 같은 수로 쓰지 말 것. _no 는 1-base 신원이고 sort_order 는 0-base 표시 순서다.
--         한 번의 삭제나 재정렬로 곧바로 갈라진다(계약 E 의 ★: 둘은 다른 값이다).
--
--     ★ 재정렬(드래그) 은 다른 경로다. 두 행만 맞바꾸지 말고, 그 사용자의 그 표 전체를 배열 순서대로
--       **0..n-1 로 다시 쓴다.** 앱이 배열을 통째로 들고 있으므로 그게 가능하고, 부분 UPDATE 는
--       삭제로 생긴 구멍(아래 ※)과 겹쳐 조용히 동률을 만든다.
--     ※ 삭제가 남긴 구멍(0,1,3,4…)은 메우지 않아도 된다. 앱은 값의 크기가 아니라 정렬 결과만 본다.
--       그래서 MAX+1 은 단조 증가하지만 INT 상한까지 여유가 있다(한 사용자의 일생 생성 건수다).
--
--  ── H-2. 어댑터가 들고 있어야 하는 맵 ─────────────────────────────────
--     state 에는 uid 만 들어간다(G-1). 그런데 UPDATE/DELETE 와 자식 조회의 조건절은 번호다.
--     그래서 어댑터는 부팅 조회 때 아래 세 맵을 함께 만들어 세션이 끝날 때까지 유지한다:
--       Map<category.id → cat_no>   Map<entry.id → entry_no>   Map<todo.id → todo_no>
--     (반대 방향 _no→uid 도 필요하다. cal_task_hours 를 접을 때 쓴다. G-5)
--     ★ 새 행을 INSERT 한 직후 반드시 맵에 넣을 것. 빠뜨리면 '방금 만든 일정을 곧바로 수정'하는
--       가장 흔한 흐름이 실패한다. 반대로 DELETE 직후에는 반드시 빼야 한다(H-1 의 ★).
--     ★ 맵의 수명은 세션이다. 다른 자리에서 만든 행의 번호는 이 맵에 없으므로, 조회를 다시 하기
--       전에는 그 행을 수정할 수 없다. 그건 결함이 아니라 §3.1 이 이미 전제한 것이다(rev 로 감지).
--
--  ── H-3. 해석 실패: id 는 있는데 번호가 없을 때 ──────────────────────
--     실재하지 않는 과제를 가리키는 categoryId 는 앱에서는 무해하다(fromXML 이 그대로 남기고
--     화면은 '미분류'로 그린다). DB 에서는 **번호를 만들 수 없다.**
--       - 런타임 저장: 그 값을 NULL(미분류)로 바꿔 저장하고, 사람에게 알린다.
--         조용히 저장하면 사용자가 보던 '미분류'와 결과가 같아 보이지만, 원본 id 가 영구히 사라진다.
--       - 이관 도구: **중단하고 사람에게 보고한다**(§8 "버리지 않는다"). 실재하지 않는 categoryId 의
--         건수와 값을 먼저 보여 주고, 사람이 '미분류로 정리' 를 승인한 뒤에 다시 돌린다.
--     ★ cal_task_hours 는 다르다. cat_no 가 NOT NULL 이라 '미분류 공수' 라는 상태가 없다.
--       해석 실패 시 그 행은 **버릴 수밖에 없다.** 반드시 건수, 날짜, 과제 id 를 보고할 것.
--       이 값은 회사(netcus) 일간보고에 그대로 나가는 숫자다. 조용히 버리면 보고 숫자가 줄어든다.
--       ※ 이 부류가 실제로 존재한다: fromXML() 의 taskHours 파싱은 `cat` 이 실재 과제인지 검사하지
--         않는다(빈 문자열만 거른다. 직접 확인). 옛 localStorage 승격분·손편집 XML 에서 나온다.
--
--  ── H-4. 공식 과제는 uid 가 89명 전부 같다 ────────────────────────────
--     공식 과제 id 는 'db-<project.uid>' 라(mapDbRows()), 같은 과제를 구독한 사람이 **전원 같은 uid** 를
--     갖는다. 그래서 uid 는 **전역 UNIQUE 가 아니라 UNIQUE(user_id, uid)** 다.
--     ★ 전역 UNIQUE 로 만들면 표 생성은 되지만 두 번째 사람의 구독에서 ERROR 1062 가 난다.
--       (설계 §5.2 근거① 과 같은 사실이다. 실측 검증 항목에 포함되어 있다. 서로 다른 두 user_id 가
--        같은 uid 를 각각 INSERT 할 수 있어야 한다.)
--     ★ 반대로 cat_no 는 같지 않다. 사람마다 자기 카운터로 받은 번호라 같은 공식 과제가
--       A 에게는 3, B 에게는 11 일 수 있다. **cat_no 로 '같은 과제인지'를 판정하지 말 것**.
--       그 판정의 근거는 uid(또는 project_uid)다.
--
--  ══ I. (없앤 절) cal_category.uses_repo ══════════════════════════════
--     '저장소를 쓰는 과제인가' 한 비트를 누가 세우고 지우는지 정하던 절이었다(2026-08-27 신설).
--     2026-10-26 Git, SVN 삭제(구조 18, 이관 조각 db/deploy/migrations/v18-remove-git.sql)로 칸과 CHECK 를 지웠다.

--  값 집합이 고정된 문자열 컬럼은 COLLATE utf8mb4_bin 이다(테이블 기본 utf8mb4_0900_ai_ci 상속 금지).
--     실측: ai_ci 는 대소문자뿐 아니라 전각/반각까지 같게 본다. 'DB', 'Db', 전각 'ｄｂ' 가 CHECK 를
--     전부 통과하고 입력 그대로 저장됐다. 앱은 `source === 'db'` 로 정확 비교하므로 그런 행은
--     조용히 개인 과제로 취급된다. 대상: cal_category.source, cal_entry.recur_freq,
--     cal_todo.prio, cal_schema_meta.k/v, cal_attendance.status, cal_user_pref.report_font_family.
--     ★ uid 3개(cal_category, cal_entry, cal_todo)도 같은 이유로 _bin 이다. 앱 id 는 대소문자를 구분하고
--       (safeId 가 [A-Za-z0-9_-] 를 그대로 통과시킨다), ai_ci 면 'c-AB…' 와 'c-ab…' 가 UNIQUE 충돌로
--       1062 를 내거나 서로를 덮는다. 옛 PK 컬럼(id)이 _bin 이던 것과 같은 판정이다.
--     ※ 반대로 cal_user_pref 의 머리기호 3컬럼(report_marker, _daily, _weekly)과 report_marker_custom 은
--       _bin 이 **아니다.** 값 집합이 고정되어 있지 않기 때문이다. 드롭다운 프리셋 말고도 fromXML() 이
--       임의 문자열(길이 8 이하)을 그대로 받아들이고, 앱은 이 값을 비교하지 않고 그냥 앞에 붙여 출력한다.
--       ai_ci(NO PAD)를 그대로 상속시키는 편이 안전하다. _bin 은 PAD SPACE 라 공백만으로 된 머리기호가
--       chk_..._marker(<> '') 에 걸린다(옛 cal_room.name 에서 실제로 그렇게 동작하는 것을 확인했다).
--     ★ _bin 은 절반만 막는다. 2026-08-21 실측으로 확인한 구멍이다. utf8mb4_bin 은 PAD SPACE 라
--       '값+뒤공백' 이 IN 목록을 그대로 통과한다(실측: 'db ' 도, '1 ' 도 통과. HEX 로 확인).
--       앱은 정확 비교라 그 행을 '다른 값'으로 읽으므로, ai_ci 의 'Db' 사고와 결과가 똑같다.
--       바꿔 끼우는 것으로는 해결되지 않는다. ai_ci(NO PAD)는 뒤공백을 막는 대신 전각을 통과시킨다.
--       → 새로 만드는 값집합 CHECK 에는 `AND <컬럼> NOT LIKE '% '` 를 함께 적는다(LIKE 는 PAD 접기를
--         하지 않는다). cal_attendance.status 와 cal_user_pref.report_font_family 가 그렇게 되어 있다.
--       ※ 먼저 만든 세 컬럼(cal_category.source, cal_entry.recur_freq, cal_todo.prio)에는 아직 그 한 줄이
--         없다(넷째였던 cal_entry.source 는 구조 18 에서 지웠다). 이 파일은 '최초 1회 구축' 전용이라 여기서 고치면
--         이미 배포된 DB 와 어긋나므로, 보완은 migrate-*.sql 로 할 것(아직 안 함. 미해결로 적어 둔다).
--       ※ uid 는 이 부류가 아니다. 값 집합이 고정이 아니라 '앱이 만든 원문 보존'이 목적이라
--         뒤공백도 원문의 일부다. 대신 chk_*_uid 가 '' 만 막는다(_bin PAD SPACE 라 공백만인 값도 함께
--         막힌다. 옛 cal_room.name 과 같은 동작이었다. 실측 항목).
--     ※ color 와 recur_until 은 REGEXP CHECK 라 이미 폭에 안전하다(실측: 전각 입력 ERROR 3819).
--       대소문자는 색상 표기가 원래 양쪽을 허용하므로(앱 /^#[0-9a-fA-F]{6}$/) 의도된 통과다 → _bin 불필요.
--
--  이 파일에 없는 것: 앱 계정 GRANT(create-app-user.sql / grants-calendar.sql 계열). 별도 파일이다.
--  ★ 2026-08-24 키 전환은 GRANT 파일에도 영향이 있다. 컬럼 단위 부여가 있다면 컬럼 이름이 바뀌었다.
--     이 파일은 그 파일의 현재 상태를 적지 않는다(아래 ※ 와 같은 이유). 배포 전에 그 파일을 직접 열 것.
--  ★ 감사 트리거(trg_cal_*)와 cal_audit_trash 는 2026-08-11 결정으로 폐지됐다. 이 스키마에는
--     트리거가 하나도 없어야 한다. init-calendar.ps1 의 게이트가 'cal_* 트리거 0개'를 확인한다.
--     되살릴 자리는 이 DB 가 아니라 API 서버 계층이다(같은 DB 안의 휴지통은 그 DB 가 죽으면 함께 죽는다).
--  ★ cal_schema_meta 는 앱 계정에 SELECT 만 주어야 한다(§5.5). 앱이 버전 행을 올릴 수 있으면
--     버전 관문(VERSION-GATE)이 성립하지 않는다. 그 부여의 단일 소스는 grants-calendar.sql 이다.
--     ※ 여기에 그 파일의 '현재 상태'(있다/없다)를 적지 않는다. 한때 "지금은 그 GRANT 가 없다" 고
--       적혀 있었는데 그 사이 추가돼 이 파일만 거짓말을 하고 있었다. 다른 파일의 상태는 그 파일에서
--       확인한다. 배포 후 확인 절차는 grants-calendar.sql 꼬리의 검증 쿼리 4b) 가 갖고 있다.
-- =====================================================================
SET NAMES utf8mb4;

-- =====================================================================
--  0. ★★ 선행조건 가드: 반드시 아래 DROP 보다 **먼저** 있어야 한다 ★★
-- =====================================================================
--  왜 있는가 (2026-08-24 신설):
--    이 파일은 cal_* 를 먼저 DROP 하고 그다음 CREATE 한다. 그런데 첫 CREATE TABLE
--    (cal_category) 의 fk_cal_category_user 가 app_user(user_id) 를 참조한다. user_id 가 없는
--    DB(즉 아직 migrate-2026-08-24-user-id.sql 을 안 돌린 기존 DB)에서는 그 CREATE 가
--    ERROR 1824/3734 로 죽는다. DDL 은 롤백이 없다. 이미 지나간 DROP 은 되돌아오지 않는다.
--    → cal_* 가 0개 남는 반파 상태가 되고, 실 taskmgr 기준 cal_user_rev 89행
--      (§3.1 동시성과 계약 H-1 번호발급의 전제)이 그 자리에서 소실된다.
--    그래서 '지우기 전에' 멈춘다. 아래 세 가드가 통과해야만 DROP 에 도달한다.
--
--  ★ 방식: MySQL 은 스토어드 프로그램 밖에서 IF/THEN 도 SIGNAL 도 못 쓴다
--    (실측: PREPARE 로 SIGNAL 을 감싸면 ERROR 1295 'not supported in the prepared statement
--     protocol yet'). 그래서 information_schema 를 읽어 **실행할 문장 자체를 문자열로 고른** 뒤
--    PREPARE/EXECUTE 한다. 조건 충족이면 'DO 0'(무해한 no-op), 불충족이면 존재하지 않는
--    테이블명을 SELECT 하는 문장을 골라 일부러 ERROR 1146 을 낸다. 테이블명 자리에 넣은
--    한국어 문장이 그대로 에러 메시지로 나온다(실측).
--    ※ 식별자 64자 제한. ※ Windows(lower_case_table_names=1)는 ASCII 를 소문자로 바꿔 출력한다.
--
--  ★★ 실행할 때 --force 를 붙이지 말 것. mysql 클라이언트는 기본적으로 에러에서 멈추지만
--    --force 는 계속 진행시킨다. 그러면 이 가드가 무력화되고 DROP 이 그대로 돈다.
--    (init-calendar.ps1 등 이 파일을 돌리는 모든 러너에 해당한다.)
-- ---------------------------------------------------------------------

-- 가드 1) app_user 가 있는가
SET @g_has_app_user := (SELECT COUNT(*) FROM information_schema.TABLES
                         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'app_user');
SET @g := IF(@g_has_app_user = 1, 'DO 0',
             'SELECT 1 FROM `중단: app_user 가 없다 - 01-schema-users.sql 을 먼저 돌릴 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- 가드 2) app_user.user_id 컬럼이 있는가 (= 대리키 전환이 끝났는가)
SET @g_has_user_id := (SELECT COUNT(*) FROM information_schema.COLUMNS
                        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'app_user'
                          AND COLUMN_NAME = 'user_id');
SET @g := IF(@g_has_user_id = 1, 'DO 0',
             'SELECT 1 FROM `중단: app_user.user_id 없음 - 01-schema-users.sql 로 다시 만들 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- 가드 3) 타입과 인덱스가 FK 를 받을 수 있는 모양인가
--   - COLUMN_TYPE 이 아래 각 표(cal_schema_meta 를 뺀 전부)의 user_id 와 **글자까지 같아야**
--     FK 가 선다(ERROR 3780). 여기에도 개수를 적지 않는다. 아래 CREATE TABLE 목록이 정본이다.
--   - 참조 컬럼은 인덱스의 선두여야 한다(ERROR 1822). 설계상 그 인덱스는 PRIMARY 다.
SET @g_type_ok := (SELECT COUNT(*) FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'app_user'
                      AND COLUMN_NAME = 'user_id' AND COLUMN_TYPE = 'smallint unsigned');
SET @g_pk_ok := (SELECT COUNT(*) FROM information_schema.STATISTICS
                  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'app_user'
                    AND INDEX_NAME = 'PRIMARY' AND SEQ_IN_INDEX = 1 AND COLUMN_NAME = 'user_id');
SET @g := IF(@g_type_ok = 1 AND @g_pk_ok = 1, 'DO 0',
             'SELECT 1 FROM `중단: app_user.user_id 가 smallint unsigned PK 가 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- 가드 4) project.id 가 과제 캘린더 표(14~15)의 FK 를 받을 수 있는가(2026-10-22, 구조 번호 16)
--   cal_project_event, cal_project_change, cal_project_watch 가 project(id) 를 가리킨다. project 는 schema-structure.sql 이
--   먼저 만든다(setup-taskcalendar.ps1 순서). 없거나 모양이 다르면 아래 DROP 이 지나간 뒤 CREATE 가 죽으므로 여기서 먼저 멈춘다.
SET @g_proj_type := (SELECT COUNT(*) FROM information_schema.COLUMNS
                       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project'
                         AND COLUMN_NAME = 'id' AND COLUMN_TYPE = 'int unsigned');
SET @g_proj_pk := (SELECT COUNT(*) FROM information_schema.STATISTICS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project'
                      AND INDEX_NAME = 'PRIMARY' AND SEQ_IN_INDEX = 1 AND COLUMN_NAME = 'id');
SET @g := IF(@g_proj_type = 1 AND @g_proj_pk = 1, 'DO 0',
             'SELECT 1 FROM `중단: project.id 가 int unsigned PK 가 아니다`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;


-- ---------- 멱등 재구축용 DROP: 자식(FK 참조하는 쪽) → 부모 순 ----------
-- 위 경고를 다시 읽을 것. 아래 DROP 줄들이 캘린더 데이터를 지운다.
--
-- ★ DROP 목록은 CREATE TABLE 목록보다 **길다**(폐지된 cal_audit_trash 를 더 지우므로). 짧으면
--   그 자체가 결함이다. 빠진 표가 있으면 재적용 2회차가 DROP 을 다 지나간 뒤 그 표의 CREATE 에서
--   ERROR 1050 으로 죽고, 그때는 앞의 표들이 이미 지워진 뒤다(DDL 은 롤백이 없다). 빈 DB 에 새로
--   짓는 경로에서는 드러나지 않으니, 표를 더할 때 여기를 같이 고치는 것을 잊지 말 것.
--   (2026-08-31 에 cal_report_* 세 표를 더하면서 실제로 그 상태가 됐고, 재적용 2회차 오류 0 을
--    실측해 닫았다. 자식→부모 순이라 cal_report_hours 가 cal_report_daily 보다 먼저다.)
--
-- ★ 폐지된 표도 지운다. cal_audit_trash 는 감사 트리거와 함께 폐기됐지만(설계 §7.5),
--   그 전에 이 키트를 한 번이라도 돌린 DB 에는 실물이 남아 있다. '안 만든다'만으로는
--   사라지지 않는다. 지우는 문장이 없으면 고아 표로 살아남아 DB 의 cal_* 가 명부보다 하나 많아지고,
--   문서, GRANT, 게이트는 명부 개수를 정본으로 삼아 서로 어긋난다.
--   ※ 숫자를 여기 적지 않는다. 명부는 늘어난다(2026-08-11 12개 → 2026-08-21 13개). 숫자를 박아 두면
--     다음 사람이 '정본 파일이 13을 고장난 상태라고 하네' 하고 게이트를 거꾸로 되돌린다. 실제로
--     이 주석이 한 라운드 동안 그 상태로 남아 있었다. 정본은 아래 CREATE TABLE 목록 자신이다.
--   지운 뒤 다시 만들지 않으므로 이 줄은 영구히 남는다(재적용마다 무해하게 반복).
-- ★ cal_task_hours 가 2026-08-24 부터 cal_category 를 FK 로 참조한다. DROP 순서에서 cal_category
--   **앞**에 있어야 한다. 아래는 이미 그 순서다(cal_task_hours 가 위쪽). 순서를 정리한답시고
--   알파벳순으로 바꾸면 재적용이 ERROR 3730 으로 죽는다.
DROP TABLE IF EXISTS cal_audit_trash;   -- 폐지(§7.5). 옛 배포분 정리용. 재생성하지 않는다
DROP TABLE IF EXISTS cal_leave_adjust;     -- 폐지(0.33.0 배포 전 설계 변경, 2026-12-10). 개발 DB 정리용. 재생성하지 않는다
DROP TABLE IF EXISTS cal_leave_day;        -- 휴가 기록(구조 27). cal_leave_kind, app_user 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_leave_year;       -- 해마다 전체 휴가(구조 27). app_user 를 참조(이 파일이 지우지 않는다)
DROP TABLE IF EXISTS cal_leave_kind;       -- 휴가 종류(구조 27). 자식은 바로 위 cal_leave_day
DROP TABLE IF EXISTS cal_notice_recv;      -- 알림 받음(구조 25). cal_notice, app_user 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_notice;           -- 알림 사건(구조 25). app_user 를 참조(이 파일이 지우지 않는다)
DROP TABLE IF EXISTS cal_project_watch;    -- 과제 탭 보기만 목록(구조 21). app_user, project 를 참조(둘 다 이 파일이 지우지 않는다)
DROP TABLE IF EXISTS project_schedule_image; -- 월간보고 개발 일정 그림(구조 17). project, app_user 를 참조(둘 다 이 파일이 지우지 않는다)
DROP TABLE IF EXISTS cal_project_change;    -- 과제 캘린더(구조 16). cal_project_event 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_project_event_except; -- 과제 반복 일정의 예외일(구조 20). cal_project_event 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_project_event_member; -- 과제 일정 참여자(구조 23). cal_project_event, app_user 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_project_event;     -- project 를 참조(project 는 이 파일이 지우지 않는다)
DROP TABLE IF EXISTS cal_schema_meta;   -- FK 없음, 순서 무관
DROP TABLE IF EXISTS cal_migration_log;      -- 폐지(구조 22). 옛 배포분 정리용. 재생성하지 않는다
DROP TABLE IF EXISTS cal_user_rev;
DROP TABLE IF EXISTS cal_report_hours;      -- cal_report_daily 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_report_daily;
DROP TABLE IF EXISTS cal_report_weekly_hours; -- 주간 과제투입시간(구조 20). cal_report_weekly 를 참조, 자식 먼저
DROP TABLE IF EXISTS cal_report_weekly;     -- 자식은 바로 위 cal_report_weekly_hours
DROP TABLE IF EXISTS cal_user_pref;          -- 폐지(구조 22). 옛 배포분 정리용. 재생성하지 않는다
DROP TABLE IF EXISTS cal_attendance;
DROP TABLE IF EXISTS cal_task_hours;         -- 폐지(구조 22). 옛 배포분 정리용. cal_category 를 참조해 그보다 먼저. 재생성하지 않는다
DROP TABLE IF EXISTS cal_todo_day_note;      -- cal_todo 를 참조
DROP TABLE IF EXISTS cal_todo;
DROP TABLE IF EXISTS cal_entry_commit;       -- 폐지(구조 18, Git, SVN 삭제). 옛 배포분 정리용. cal_entry 를 참조해 그보다 먼저. 재생성하지 않는다
DROP TABLE IF EXISTS cal_entry_except;       -- cal_entry 를 참조
DROP TABLE IF EXISTS cal_entry;              -- cal_category 를 참조
DROP TABLE IF EXISTS cal_category;

-- =====================================================================
--  1. cal_category: 과제(카테고리)
-- =====================================================================
-- 개인 과제와 공식(DB project 유래) 과제를 source 로 갈라 한 테이블에 담는다(§6).
-- db_gone 은 조회 시 LEFT JOIN project 로 파생하므로 컬럼이 없다. (저장소 칸 uses_repo 는 구조 18 에서 지웠다)
--
-- ★ 2026-08-24 키 전환: PK 가 (login_id, id) → (user_id, cat_no) 로 바뀌었고, 옛 id 는
--   uid 컬럼 + uq_cal_category_uid(user_id, uid) 로 내려왔다. 앱이 보는 신원은 여전히 uid 다(G-1).
CREATE TABLE cal_category (
  user_id      SMALLINT UNSIGNED NOT NULL,   -- 소유자(app_user.user_id). 개명은 app_user 한 행의 UPDATE 로 끝난다. 이 표는 손대지 않는다
  cat_no       INT UNSIGNED      NOT NULL,   -- 사용자 안에서 유일한 과제 번호. AUTO_INCREMENT 아님. 할당 규칙은 계약 H-1
  -- 앱이 만든 문자열 id 원문. 개인=c-<uuid>(38자), 공식=db-<project.uid>(39자). 대소문자 구분(_bin).
  -- ★ 전역 UNIQUE 가 아니다. 공식 과제 id 는 89명이 같은 값을 갖는다(계약 H-4). UNIQUE(user_id, uid) 다.
  uid          VARCHAR(80)  CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,          -- 앱의 category.id 원문
  -- 값 집합이 고정된 컬럼이라 _bin 이다. 테이블 기본(0900_ai_ci)을 상속하면 'DB', 'Db', 전각 'ｄｂ' 가
  -- CHECK 를 통과해 그대로 저장되고, 앱의 `source === 'db'` 정확 비교에서 개인 과제로 오분류된다(실측).
  source       VARCHAR(8)   CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'local', -- 과제 출처. local=개인 과제, db=공식 과제. XML 속성 부재가 local 에 대응
  -- 폭 200 의 근거: 공식 과제명은 project.common_name/project_name(둘 다 VARCHAR(200))에서 온다(mapDbRows()).
  -- 개인 과제는 폼 #cName maxlength=60. 두 생산 경로 모두 200 이하다.
  -- ★ 다만 fromXML() `name: txt(c,'name')` 에는 절단이 없다. 사람이 손으로 고친 XML 만 초과할 수 있고,
  --   그때는 ERROR 1406 으로 이관 전체가 롤백된다. 이관 도구가 사전 스캔으로 사람에게 먼저 보여줄 것.
  name         VARCHAR(200) NOT NULL,                                                   -- 과제명. 공식 과제도 저장(소프트삭제 시 라벨 스냅샷 폴백)
  color        CHAR(7)      NOT NULL DEFAULT '#5b6b7d',                                 -- 과제 색 #rrggbb. 공식 과제도 색은 사용자 소유. REGEXP CHECK 라 _bin 불필요(전각은 이미 3819, 대소문자는 의도적 허용)
  description  VARCHAR(200) NOT NULL DEFAULT '',                                        -- 과제 설명. 폼 #cDesc maxlength=200 과 정확히 같다(fromXML 절단 없음, name 과 같은 단서)
  -- ★ 값의 출처 = uid 접두 제거. XML 에 대응 속성이 전혀 없어 이관 도구가 파생해야 한다(§8).
  --   규칙: source='db' 이면 project_uid = SUBSTRING(uid, 4).
  --   단 uid 가 'db-' 로 시작하고 나머지가 정확히 36자일 때만(공식 과제 id 는 'db-'+project.uid, mapDbRows()).
  --   조건에 안 맞는 source='db' 행은 조용히 버리지 말고 이관 도구가 사람에게 보고하고 중단한다(§8 "버리지 않는다").
  --   왜 중단인가: fromXML 의 safeId(/^[A-Za-z0-9_-]{1,80}$/)가 id 를 재발급하면 접두가 사라져
  --   복원 근거가 영구 소실되는데, 그 상태로 넣으면 아래 chk_cal_category_projuid 가 3819 를 내고
  --   그 과제에 달린 일정·공수까지 함께 이관이 막힌다. 사람이 원본 XML 을 보고 정해야 하는 문제다.
  --   ※ cat_no 로는 이 파생을 할 수 없다. 번호에는 접두가 없다. 근거는 언제나 uid 다.
  project_uid  CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NULL DEFAULT NULL, -- 공식 과제가 가리키는 project.uid. FK 걸지 않음(§5.2). 콜레이션은 project.uid 와 일치해야 조인 가능
  sort_order   INT          NOT NULL DEFAULT 0,                                         -- 화면 표시 순서. XML 문서 순서를 박제한 유일한 근거. ★ cat_no 와 다른 값이다(계약 E 의 ★)
  created_at   DATETIME(3)  NOT NULL,                                                   -- 생성 시각(UTC). 앱이 계산해 보낸다
  -- ★ 이관 규칙: updated_at = created_at 을 그대로 복사한다(원본이 없다).
  --   근거: toXML 의 category 직렬화에 updatedAt 속성이 없고 fromXML 이 만드는 객체에도 updatedAt 키가 없다.
  --   NOT NULL 무DEFAULT 라 이관 INSERT 가 그 자리에서 ERROR 1364 로 멈춘다.
  --   왜 '이관 시각'이 아닌가: 그러면 전 사용자의 모든 과제가 '방금 수정됨'이 되어, 부팅 직후 사용자가
  --   들고 있는 @prev 와 어긋나 첫 편집이 전부 낙관적 잠금 충돌 오탐이 된다.
  updated_at   DATETIME(3)  NOT NULL,                                                   -- 수정 시각(UTC). 낙관적 잠금 토큰. 서버 자동 갱신 없음
  PRIMARY KEY (user_id, cat_no),
  -- ★ 이 UNIQUE 가 옛 PK(login_id, id) 의 역할을 그대로 이어받는다. 같은 사람이 같은 과제 id 를
  --   두 번 만들 수 없다는 계약. 전역 UNIQUE 로 바꾸지 말 것(계약 H-4: 공식 과제는 89명이 같은 uid).
  UNIQUE KEY uq_cal_category_uid (user_id, uid),
  KEY ix_cal_category_user_sort (user_id, sort_order),
  -- 부모 방향 FK 의 자식 인덱스는 PK 의 선두(user_id)가 겸한다. 별도 KEY 를 만들지 말 것(불필요한 인덱스).
  CONSTRAINT fk_cal_category_user FOREIGN KEY (user_id) REFERENCES app_user(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,                 -- 사람이 지워질 때 캘린더가 조용히 사라지면 안 된다(퇴사 처리는 app_user.is_active=0)
  -- ★ 이 제약은 아래 chk_cal_category_projuid 에 포섭되어 단독 발화하지 않는다. source 가 두 값이 아니면
  --   projuid 쪽 두 분기가 먼저 모두 FALSE 가 되기 때문이다. 잘못된 source 는 실제로 'chk_cal_category_projuid'
  --   위반으로 보고된다(실측). 장애 대응 때 project_uid 문제로 오진하지 말 것.
  CONSTRAINT chk_cal_category_source  CHECK (source IN ('local','db')),
  CONSTRAINT chk_cal_category_color   CHECK (color REGEXP '^#[0-9a-fA-F]{6}$'),
  -- uid 는 NOT NULL 이므로 이 식은 NULL 을 낳지 않는다. _bin(PAD SPACE)이라 공백만인 값도 함께 막힌다.
  CONSTRAINT chk_cal_category_uid     CHECK (uid <> ''),
  -- 공식 과제인데 project_uid 가 없으면 §6 의 LEFT JOIN 이 항상 db_gone 을 뱉는다. 반대로 개인 과제에
  -- project_uid 가 붙으면 남의 과제명을 끌어다 쓰게 된다. 두 방향을 다 막는다.
  --
  -- ★ 2026-08-24 강화: 예전에는 source='db' 일 때 project_uid 의 **NULL 여부만** 봤다.
  --   그래서 uid='db-aaaa…' 인데 project_uid='ffff…' 인 **어긋난 쌍**이 조용히 들어갔고(실측: 통과),
  --   그 행은 §6 의 LEFT JOIN 에서 **남의 과제명**을 끌어온다. 위 주석이 이미 정본 규칙
  --   (source='db' → project_uid = SUBSTRING(uid,4))을 적어 두었는데 검사만 없던 상태였다.
  --   이제 그 규칙을 CHECK 로 직접 강제한다. 실측으로 가능함을 확인했고, 세는 함정이 있었다:
  --     ① 콜레이션이 서로 다르다(uid=utf8mb4_bin, project_uid=utf8mb4_0900_ai_ci). 그냥 '=' 로 써도
  --        CREATE 는 되지만 어느 쪽 콜레이션이 이기는지가 암묵 규칙에 달린다(실측상 _bin 이 이겨
  --        대소문자를 구분했다). 암묵에 기대지 않으려고 COLLATE 를 **명시**한다.
  --     ② PAD SPACE 구멍: utf8mb4_bin 으로 비교하면 uid 끝의 공백이 접혀
  --        uid='db-<35자> ' + project_uid='<35자>' 조합이 **통과한다**(실측: 통과 = 구멍).
  --        utf8mb4_0900_bin(NO PAD)으로 비교하면 막힌다(실측: ERROR 3819). 그래서 0900_bin 이다.
  --     ③ 길이·접두를 따로 본다. 등호만으로는 uid 가 'db-' 로 시작하지 않아도(예: 'xx-…')
  --        SUBSTRING(uid,4) 가 우연히 맞을 수 있다. 정본 규칙의 단서('db-' + 정확히 36자)를 그대로 옮긴다.
  --   ★ 이 식은 NULL 을 낳지 않는다. source·uid 는 NOT NULL 이고 project_uid 는 비교 **전에**
  --     IS NOT NULL 로 걸러진다. 'MySQL CHECK 는 NULL 이면 통과' 함정에 해당하지 않는다.
  --     실측 전수(8.4.9, 격리 DB): INSERT 9종, UPDATE 9종. 특히 UPDATE 로 한 컬럼씩 미는 경로가
  --     전부 3819 다: project_uid 만 바꾸기, uid 만 바꾸기, source 만 바꾸기, project_uid 만 NULL 로.
  --     정상 경로(uid 와 project_uid 를 짝 맞춰 함께 UPDATE / local↔db 승격)는 통과한다.
  --   ※ 왜 migrate-*.sql 이 아니라 이 파일에서 고치는가: 이 CHECK 가 붙은 표는 이번 키 전환으로
  --     어차피 통째로 다시 만들어진다(schema_version 3). v3 로 만들어진 DB 는 아직 없으므로
  --     '이미 배포된 DB 와 어긋난다' 는 이 파일의 금기에 해당하지 않는다. v3 가 한 번이라도 배포된
  --     뒤에 이 식을 또 바꾸고 싶어지면 그때는 migrate-*.sql 이다.
  CONSTRAINT chk_cal_category_projuid CHECK (
       (source = 'db'
        AND project_uid IS NOT NULL
        AND CHAR_LENGTH(uid) = 39
        AND SUBSTRING(uid, 1, 3) = 'db-'
        AND project_uid COLLATE utf8mb4_0900_bin = SUBSTRING(uid, 4))
    OR (source = 'local' AND project_uid IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='캘린더 과제(카테고리). source=local(개인)/db(공식). PK=(user_id,cat_no), 앱 id 는 uid(user_id 안에서 UNIQUE).';

-- =====================================================================
--  2. cal_entry: 일정
-- =====================================================================
-- XML <entry> 대응(반복 규칙은 recur_* 컬럼으로 평탄화).
-- §3.3 낙관적 잠금의 기준 행이자 except 자식의 잠금 단위.
CREATE TABLE cal_entry (
  user_id        SMALLINT UNSIGNED NOT NULL,  -- 소유자(app_user.user_id)
  entry_no       INT UNSIGNED      NOT NULL,  -- 사용자 안에서 유일한 일정 번호. 할당 규칙은 계약 H-1
  uid            VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,  -- 앱의 entry.id 원문. e-<uuid>(38자). 반복 일정의 시리즈 id 로도 쓰인다
  -- NULL = 미분류. 앱은 '' 를 만들지 않는다(전 경로 `|| null`). 헤더 A ③ 참조.
  -- ★ 단 fromXML 은 실재하지 않는 과제 id 를 그대로 남긴다. 그 id 로는 cat_no 를 만들 수 없으므로
  --   해석 실패가 되고, 처리 규칙은 계약 H-3 에 있다(런타임=NULL 로 낮추고 알림, 이관=중단·보고).
  cat_no         INT UNSIGNED NULL DEFAULT NULL,                                          -- 소속 과제 번호. NULL = 미분류. 앱으로 돌려줄 때는 그 과제의 uid 로 되돌린다(G-1)
  entry_date     DATE         NOT NULL,                    -- 시작일(반복이면 시리즈 기준일). 파서가 실재 날짜만 통과시키므로 DATE 안전
  end_date       DATE         NULL DEFAULT NULL,           -- 기간 일정 종료일(포함). 단일일이면 NULL. 반드시 entry_date 보다 커야 함
  all_day        TINYINT(1)   NOT NULL DEFAULT 0,          -- 하루 종일 일정 여부. 1이면 시각 두 개가 모두 NULL 이어야 함
  start_time     TIME         NULL DEFAULT NULL,           -- 시작 시각 HH:mm. 앱의 '' 는 반드시 NULL 로 변환. ''를 그대로 보내면 00:00:00 으로 무음 오염
  end_time       TIME         NULL DEFAULT NULL,           -- 종료 시각 HH:mm. '' ↔ NULL 매핑 규칙 동일
  -- 폭 재판정(§5.3 '실측 최대가 아니라 코드가 허용하는 상한 이상'): VARCHAR(2000) → MEDIUMTEXT.
  -- 근거: 폼 #fTitle/#qaTitle 은 maxlength=200 이지만 그건 사람 입력만 막는다. 예전 git 수집 경로는 커밋 제목을
  --   절단 없이 넣었고(2026-10-26 Git, SVN 삭제로 그 경로는 없어졌다) 손으로 고친 XML 도 같다. 코드상 상한이 없다.
  -- ★ TEXT 가 아니라 MEDIUMTEXT 인 이유: memo, note 와 같은 판정이다('코드상 상한 0'). 구조 18 에서도 그대로 둔다
  --   (형을 줄이면 표를 다시 만들어야 하고 얻는 것이 없다).
  -- 왜 그때 고쳤나: 이관은 단일 트랜잭션이라 긴 제목 한 건이 그 사용자의 이관 전체를 롤백시킨다(1406).
  title          MEDIUMTEXT   NOT NULL,                    -- 일정 제목
  -- 폭 재판정: TEXT(65,535바이트 ≈ 한글 21,845자) → MEDIUMTEXT. 메모 textarea(#fMemo / #qaMemo)에
  --   maxlength 가 없어 로그 붙여넣기로 실제 도달 가능한 경계다. '앱에 상한이 없어 TEXT' 는 근거가 거꾸로였다.
  memo           MEDIUMTEXT   NOT NULL DEFAULT (''),       -- 메모(여러 줄). 앱에 길이 상한이 없다
  -- ※ 일정 단위 공수(옛 hours_min)는 컬럼이 없다. 2026-08-11 결정: 공수는 cal_task_hours 하나로
  --   단일화했다. XML 의 entry@hours 는 버린다(헤더 '★ 이관이 버리는 XML 속성' 참조).
  location       VARCHAR(200) NOT NULL DEFAULT '',         -- 장소(회의실 등). 앱이 200자로 절단
  remind         SMALLINT UNSIGNED NULL DEFAULT NULL,      -- 알림 리드타임(분). NULL=기본 사다리 60/30/10/5, 0=알림 없음, n=n분 전 1회
  recur_freq     VARCHAR(8)   CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL DEFAULT NULL,     -- 반복 주기. NULL=반복 없음. weekly/monthly 두 값뿐. _bin. 'WEEKLY'·전각 'ｗｅｅｋｌｙ' 가 통과하면 앱의 freq==='weekly' 분기가 조용히 빗나간다
  recur_interval INT UNSIGNED NULL DEFAULT NULL,           -- 반복 간격(N주/N개월). 반복이 있으면 1 이상 필수
  recur_until    CHAR(10)     NULL DEFAULT NULL,           -- 반복 종료일 YYYY-MM-DD. ★DATE 아님. 파서가 형식만 검사해 2026-02-31 같은 값이 실재하므로 문자열로 보존
  recur_count    INT UNSIGNED NULL DEFAULT NULL,           -- 반복 횟수 제한. 0=제한 없음
  -- ★ 왜 두는가. §5.3 이 cal_category 에 sort_order 를 둔 것과 **정확히 같은 상황**이다.
  --   '배열 순서는 created_at 으로 복원하면 된다' 는 가정이 실측에서 깨졌다(사용자 실 data.xml, 2026-08-27):
  --     - 일정 23건 중 **22건이 같은 밀리초**다(2026-06-23T04:45:32.051Z, 옛 localStorage 승격분이 한 번에 찍혔다).
  --     - (entry_date, created_at) 쌍으로 묶어도 동률 그룹이 2개 남는다: 2026-06-22 의 3건, 2026-06-23 의 2건.
  --       그 3건은 두 값이 **완전히 같아** 어떤 보조정렬로도 갈라지지 않는다. 문서 순서 [wk3, e22a, e22b] 가
  --       이관 후 [e22a, e22b, wk3] 로 뒤바뀌는 것을 재현했다(tests/calendar-adapter.mjs).
  --   ★ '화면이 렌더할 때 다시 정렬하니 배열 순서는 아무래도 좋다' 는 반론은 틀렸다. 그 정렬(entrySort)도
  --     created_at 에서 끝나고 JS sort 는 **안정 정렬**이라, 동률이면 배열 순서가 그대로 화면에 새어 나온다.
  --   ★ entry_no 로 대체하지 말 것. 번호는 '만들어진 순서'이고 삭제 후 재사용된다(H-1). 계약 G-5 가 금지한다.
  --   ★ entry_date 로 대체할 수도 없다. fromXML 의 entries 배열은 문서 순서이고 날짜순이 아니다.
  --     그래서 이 컬럼이 생기면서 부팅 조회의 ORDER BY 에서 entry_date 가 빠졌다(G-5 의 2026-08-27 정정).
  sort_order     INT          NOT NULL DEFAULT 0,          -- 화면 표시 순서(= state.entries 배열 순서). XML 문서 순서를 박제한 유일한 근거. ★ entry_no 와 다른 값이다(계약 E 의 ★)
  created_at     DATETIME(3)  NOT NULL,                    -- 생성 시각(UTC)
  updated_at     DATETIME(3)  NOT NULL,                    -- 수정 시각(UTC). 낙관적 잠금 토큰. 자식 테이블 변경 시에도 같은 트랜잭션에서 올린다
  PRIMARY KEY (user_id, entry_no),
  UNIQUE KEY uq_cal_entry_uid (user_id, uid),              -- 옛 PK(login_id,id) 의 유일성 계약을 이어받는다
  -- ★ 이 인덱스는 **부팅 조회용이 아니다.** 부팅 조회는 ORDER BY sort_order, uid 이고 entry_date 를
  --   정렬키로 쓰지 않는다(G-5 의 2026-08-27 정정). 이건 월/주 화면의 날짜 범위 조회용으로 남는다.
  KEY ix_cal_entry_user_date (user_id, entry_date),        -- 월/주 화면의 날짜 범위 조회
  -- ★ 순서 전용 인덱스((user_id, sort_order))를 새로 만들지 말 것. 부팅 조회의 ORDER BY 가
  --   sort_order, **uid** 로 끝나기 때문에 인덱스로는 정렬이 끝나지 않는다.
  --   실측(8.4.9, 90명×60건 = 5,400행, ANALYZE 후 EXPLAIN): 후보 인덱스를 만들어도
  --   key=PRIMARY, **Using filesort** 그대로였다. 이득을 보려면 uid 티브레이커를 버려야 하는데,
  --   그건 G-5 의 ★(결정성)을 버리는 거래라 하지 않는다. 사용자당 수십 행의 filesort 는 무시할 수 있고,
  --   인덱스는 쓰기마다 유지 비용을 문다.
  --   ※ 선례(cal_category)의 ix_cal_category_user_sort 도 같은 이유로 부팅 조회에서는 쓰이지 않는다(실측:
  --     그 인덱스가 있는데도 key=PRIMARY, Using filesort). 대칭으로 만들면 아무도 안 쓰는 인덱스만 는다.
  KEY ix_cal_entry_user_cat  (user_id, cat_no),            -- 과제별 조회 + 아래 복합 FK 의 자식 인덱스
  CONSTRAINT fk_cal_entry_user FOREIGN KEY (user_id) REFERENCES app_user(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  -- 부모(과제) 방향은 RESTRICT. 과제를 지우면 그 일정도 같이 사라지는 게 아니라, 앱이 먼저
  -- 일정의 cat_no 를 정리하도록 강제한다(CASCADE/RESTRICT 혼동이 사고의 원인이었다).
  -- 앱의 deleteCategory() 는 2026-10-07 부터 그 과제의 일정, 할 일, 공수를 같은 저장에서 **함께 지운다**
  -- (docs/DEFAULT-TASKS.md §4.5. 예전에는 `e.categoryId = null` 로 풀었다). 그래서 지우는 저장에 참조가 남지 않는다.
  -- cat_no 가 NULL 허용인 것은 그대로다(스키마 변경 없음). 앱은 '과제 없음' 기록을 더 만들지 않는다(기본 과제 기타).
  CONSTRAINT fk_cal_entry_category FOREIGN KEY (user_id, cat_no) REFERENCES cal_category(user_id, cat_no)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_cal_entry_uid      CHECK (uid <> ''),
  CONSTRAINT chk_cal_entry_allday01 CHECK (all_day IN (0,1)),
  -- 아래 3개의 NULL 통과는 전부 '의도'다(NULL 이 곧 정상 상태를 뜻한다). 식이 NULL 을 낳지 않도록
  -- 나머지 항은 NOT NULL 컬럼이거나 IS NULL 판정이라, chk_cal_entry_recur 가 겪은 무음 통과가 없다.
  CONSTRAINT chk_cal_entry_enddate  CHECK (end_date IS NULL OR end_date > entry_date),          -- end_date NULL = 단일일 일정
  CONSTRAINT chk_cal_entry_allday   CHECK (all_day = 0 OR (start_time IS NULL AND end_time IS NULL)),  -- 시각 NULL = '시각 없음'(종일 일정의 정상 상태)
  CONSTRAINT chk_cal_entry_remind   CHECK (remind IS NULL OR remind BETWEEN 0 AND 10080),       -- NULL = 기본 사다리(60/30/10/5). 0 = 알림 없음
  -- 반복은 '전부 NULL' 이거나 '주기+간격+횟수가 갖춰진' 두 상태만 허용한다. 반쪽짜리 반복이 들어오면
  -- 전개 로직이 무한 루프거나 0회 반복이 된다.
  -- ★ IS NOT NULL 을 반드시 명시해야 한다. MySQL CHECK 는 결과가 FALSE 일 때만 거부하고 NULL(UNKNOWN)이면
  --   통과시킨다. 명시하기 전 식은 첫 분기 FALSE, 둘째 분기 NULL → 'FALSE OR NULL = NULL' 로 전부 통과했다
  --   (실측: freq만/freq+interval/interval만/freq+count/until만/count만 6종 전부 성공, UPDATE 로 정상 행을
  --   반쪽으로 깨뜨리는 경로도 무저항). 방어가 있는 것처럼 보이면서 검증이 0인 상태였다.
  -- recur_count 를 NOT NULL 로 요구하는 근거: normRecur()가 `count:(cn>0?cn:0)` 으로 항상 정수를
  --   만들고 0=제한 없음이다. 즉 앱에 '횟수 미정' 상태가 존재하지 않는다. recur_until 만 선택값이다.
  -- ★ recur_freq 에도 IS NOT NULL 이 필요하다. 이 한 줄이 없으면 UPDATE 로 freq 만 NULL 로 만드는 경로가
  --   그대로 통과한다(실측: freq=NULL, interval=2, count=0 → 둘째 분기가 'NULL AND TRUE…' = NULL → 통과).
  --   INSERT 만 시험하면 안 보인다. 그때는 interval/count 도 함께 NULL 이라 IS NOT NULL 이 FALSE 를 만들어
  --   막히기 때문이다. 세 개를 모두 명시해야 식이 UNKNOWN 을 내지 않는다.
  CONSTRAINT chk_cal_entry_recur    CHECK ((recur_freq IS NULL AND recur_interval IS NULL AND recur_count IS NULL AND recur_until IS NULL)
                                        OR (recur_freq     IS NOT NULL AND recur_freq IN ('weekly','monthly')
                                            AND recur_interval IS NOT NULL AND recur_interval >= 1
                                            AND recur_count    IS NOT NULL AND recur_count    >= 0)),
  -- NULL 통과는 의도다. recur_until NULL = '종료일 없는 반복'. 반복 자체가 없는데 until 만 있는 조합은
  -- 위 chk_cal_entry_recur 의 '전부 NULL' 분기가 막는다(둘이 한 쌍으로만 성립한다).
  -- 전각 숫자('２０２６-…')는 REGEXP 가 이미 막는다(실측 3819). ai_ci 라도 REGEXP 는 폭을 접지 않는다.
  CONSTRAINT chk_cal_entry_until    CHECK (recur_until IS NULL OR recur_until REGEXP '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
  -- (출처 칸 source 와 CHECK chk_cal_entry_source, chk_cal_entry_git 은 2026-10-26 Git, SVN 삭제(구조 18)로 지웠다)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='일정. PK=(user_id,entry_no), 앱 id 는 uid. 반복은 recur_* 로 평탄화. updated_at=낙관적 잠금 토큰.';

-- =====================================================================
--  3. cal_entry_except: 반복 일정의 예외일(삭제된 회차)
-- =====================================================================
-- XML <recur><except> 대응. 날짜 자체가 값이라 UPDATE 개념이 없다(추가/삭제만).
-- ★ 이 표는 자기 번호(_no)도 uid 도 갖지 않는다. 부모 일정 안으로 접히는 값이고(G-5),
--   앱에는 entry.recurExcept 문자열 배열로만 나타난다. 신원은 (부모, 날짜) 로 충분하다.
CREATE TABLE cal_entry_except (
  user_id     SMALLINT UNSIGNED NOT NULL,   -- 소유자 (부모에서 전파)
  entry_no    INT UNSIGNED      NOT NULL,   -- 부모 일정 번호
  except_date DATE NOT NULL,                                                          -- 건너뛸 발생 시작일. 파서가 실재 날짜만 통과시킴
  -- 중복 예외일은 의미가 없다(같은 날짜를 두 번 건너뛰어도 결과가 같다). 그래서 PK 로 못 박았고, 중복이
  -- 들어오면 ERROR 1062 다. ★ 이건 이관 전용 문제가 아니다. 런타임 저장 경로도 같은 1062 를 맞는다.
  -- → 계약: **어댑터가 저장 직전 항상 dedup 한다**(이관 도구도 같은 함수를 쓴다). '이관 도구가 사전에
  --   제거한다'로는 부족하다. 아래가 직접 읽고 확인한 근거다(task-calendar-prototype.html):
  --     - append 지점 2곳 모두 `includes` 가드가 없다. 있는 값을 그대로 다시 붙인다:
  --         bind() 의 캘린더 '이 날짜만 삭제' : e.recurExcept = [...(e.recurExcept||[]), occDate]
  --         bind() 의 보고서 '이 날짜만 삭제' : e.recurExcept = [...(e.recurExcept||[]), from]
  --       ★ 보고서 쪽 `from` 은 그 발생일이 아니라 $('#rptFrom').value(보고 기간 시작일)라, 주간 보고에서
  --         같은 반복 일정의 서로 다른 행을 두 번 지우면 **같은 문자열이 두 번 들어간다**.
  --         (코드 경로로 확인. 브라우저로 재현해 보지는 않았다. 미확인.)
  --     - 정규화 경로 3곳은 전부 '형식 필터'일 뿐 dedup 이 없다:
  --         load()       .filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s))
  --         rangeFields() 같은 정규식 필터
  --         fromXML()    .filter(isRealDate)   ← 손으로 고친/구버전 XML 의 중복이 그대로 살아 들어온다
  --     - saveEntryFromForm() 의 편집 저장 경로는 보존만 한다(__entryRecurExcept 를 그대로 되돌려 놓음).
  --     - dedup 처럼 보이는 expandOccurrences() 의 includes 가드는 저장이 아니라 **전개(표시)** 단계다. 화면에서는
  --       중복이 안 보이므로 앱만 써서는 이 결함을 눈치챌 수 없다. DB 를 붙이는 순간 1062 로 드러난다.
  --   근본 해법은 앱의 append 지점에 가드를 넣는 것이지만 그건 이 파일 범위 밖이다. 그때까지는 어댑터가 막는다.
  PRIMARY KEY (user_id, entry_no, except_date),
  -- CASCADE 인 이유: 예외일은 부모 일정 없이는 뜻이 없는 값이고, 앱은 일정을 지울 때 이 행들을
  -- 따로 지우지 않는다. recurExcept 는 entry 객체 **안에** 든 배열이고 deleteEntry() 는 그 객체를
  -- state.entries 에서 걷어내는 한 줄이 전부다(직접 확인). 즉 어댑터는 cal_entry 에 DELETE 한 문장만
  -- 낸다. RESTRICT 로 두면 그 한 문장이
  -- ERROR 1451 로 실패한다. 부모 방향(category)의 RESTRICT 와 혼동하지 말 것. 여기는 부모 일정과
  -- 생사를 같이한다.  ※ 예전 근거였던 '§7.5 부모 트리거가 자식을 JSON 으로 흡수한다'는 2026-08-11
  -- 감사 트리거 폐지로 사라졌다. CASCADE 결정 자체는 위 이유로 그대로 유지된다.
  -- ★ PK 의 선두 (user_id, entry_no) 가 이 FK 의 자식 인덱스를 겸한다. 별도 KEY 불필요.
  CONSTRAINT fk_cal_entry_except_entry FOREIGN KEY (user_id, entry_no) REFERENCES cal_entry(user_id, entry_no)
    ON UPDATE RESTRICT ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='반복 일정의 예외일. PK=(user_id,entry_no,except_date). 부모 삭제 시 CASCADE. UPDATE 없음.';

-- =====================================================================
--  4. (cal_entry_commit: 폐지. 2026-10-26 Git, SVN 삭제, 구조 번호 18. 번호를 주지 않는다)
-- =====================================================================
-- 일정에 붙은 git/svn 커밋 목록(XML <commits><commit>)이었다. Git, SVN 기능을 전부 지우면서(docs/GIT-SVN-REMOVAL.md)
-- 이 표도 없앴다. 여기에 '왜 없는지'를 남기는 이유는 옛 설계 문서를 읽은 사람이 다시 만드는 것을 막기 위해서다.
--   지운 방법: 이관 조각 db/deploy/migrations/v18-remove-git.sql 이 커밋 기록(cal_entry.source = 'git')을 지우고
--     (예외일과 커밋 목록은 FK CASCADE), 이 표를 지우고, cal_entry.source, cal_category.uses_repo,
--     cal_user_pref 의 작성자와 커밋 본문 칸과 그 CHECK 를 지웠다. 커밋 기록은 일반 기록으로 바꾸지 않았다(사용자 결정).
--   부팅 조회(CalendarDb)와 저장(CalendarWriteDb)은 커밋을 다루지 않는다.
--   되살리지 말 것: 2026-10-26 사용자 결정으로 없앴다.

-- =====================================================================
--  5. cal_todo: 할 일
-- =====================================================================
-- XML <todo> 대응. end_date 유무로 단일/기간 할일이 갈리고 설명 저장소가 note ↔ day_note 로 바뀐다.
CREATE TABLE cal_todo (
  user_id      SMALLINT UNSIGNED NOT NULL,   -- 소유자(app_user.user_id)
  todo_no      INT UNSIGNED      NOT NULL,   -- 사용자 안에서 유일한 할 일 번호. 할당 규칙은 계약 H-1
  uid          VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,   -- 앱의 todo.id 원문. t-<uuid>(38자)
  cat_no       INT UNSIGNED NULL DEFAULT NULL,             -- 연결된 과제 번호. NULL 허용(미분류). 앱으로는 uid 로 되돌린다(G-1)
  todo_text    VARCHAR(200) NOT NULL,                     -- 할 일 본문 한 줄(공백 축약·trim). 빈 값이면 앱이 항목 자체를 폐기. 폼 #todoInput/.te-text maxlength=200 과 정확히 같다(fromXML 절단 없음, name 과 같은 단서)
  -- 폭 재판정: TEXT → MEDIUMTEXT. 할일 설명 textarea(#qaMemo)에 maxlength 가 없다(memo 와 같은 이유).
  note         MEDIUMTEXT   NOT NULL DEFAULT (''),        -- 단일 할일의 전역 설명(여러 줄). 기간 할일이면 항상 ''
  due          DATE         NULL DEFAULT NULL,            -- 기한(단일) 또는 시작일(기간). NULL=기한없음
  end_date     DATE         NULL DEFAULT NULL,            -- 기간 할일 종료일. due 가 있고 due 보다 클 때만 존재
  done         TINYINT(1)   NOT NULL DEFAULT 0,           -- 완료 여부
  prio         VARCHAR(8)   CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'normal',  -- 중요 표시 2단계. XML 은 normal 을 기록하지 않음(속성 부재=normal). _bin: 'HIGH' 가 통과하면 앱의 prio==='high' 가 조용히 '보통'으로 읽는다
  completed_at DATETIME(3)  NULL DEFAULT NULL,            -- 완료 시각(UTC). done=0 이면 반드시 NULL. 보고서 '한 일' 기간 필터 키
  -- ★ 왜 두는가. cal_entry.sort_order 와 같은 근거이고, 여기가 더 심하다.
  --   실측(사용자 실 data.xml, 2026-08-27): 할 일 **7건 중 5건이 같은 밀리초**다(2026-06-23T04:45:32.051Z).
  --   일정은 그나마 entry_date 라는 1차 정렬키가 동률 그룹을 잘게 쪼개 주지만, 할 일에는 그런 축이 없다.
  --   due 는 NULL(기한 없음)이 정상 상태라 정렬키로 못 쓴다(계약 G-5 의 cal_todo 줄이 '…' 로 열려 있던 이유).
  --   즉 sort_order 가 없으면 할 일 배열 순서는 **복원 수단이 아예 없다.**
  --   ★ 화면의 sortS() 도 created_at 에서 끝나고 JS sort 는 안정 정렬이라, 동률이면 배열 순서가 그대로 보인다.
  --   ★ todo_no 로 대체하지 말 것. 재사용되는 번호다(H-1, G-5 ★).
  sort_order   INT          NOT NULL DEFAULT 0,           -- 화면 표시 순서(= state.todos 배열 순서). XML 문서 순서를 박제한 유일한 근거. ★ todo_no 와 다른 값이다(계약 E 의 ★)
  created_at   DATETIME(3)  NOT NULL,                     -- 생성 시각(UTC)
  updated_at   DATETIME(3)  NOT NULL,                     -- 수정 시각(UTC). 낙관적 잠금 토큰이자 day_note 자식의 잠금 단위
  PRIMARY KEY (user_id, todo_no),
  UNIQUE KEY uq_cal_todo_uid (user_id, uid),              -- 옛 PK(login_id,id) 의 유일성 계약을 이어받는다
  KEY ix_cal_todo_user_due (user_id, due),
  -- ★ ix_cal_todo_user_sort (user_id, sort_order) 를 만들지 말 것. cal_category 에는 있지만
  --   여기서는 쓰이지 않는다. 부팅 조회의 ORDER BY 가 sort_order, **uid** 라 인덱스로 정렬이 끝나지 않고,
  --   실측(8.4.9, 90명×40건 = 3,600행, ANALYZE 후 EXPLAIN)에서 그 인덱스를 만들어도 key=PRIMARY,
  --   **Using filesort** 그대로였다(전 컬럼 조회 모양·축약 모양 둘 다). 근거는 cal_entry 의 같은 ★ 를 볼 것.
  -- ※ ix_cal_todo_user_due 도 부팅 조회용이 아니다. due 는 정렬키가 아니다(NULL=기한 없음이 정상 상태).
  KEY ix_cal_todo_user_cat (user_id, cat_no),             -- 아래 복합 FK 의 자식 인덱스 겸용
  CONSTRAINT fk_cal_todo_user FOREIGN KEY (user_id) REFERENCES app_user(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_cal_todo_category FOREIGN KEY (user_id, cat_no) REFERENCES cal_category(user_id, cat_no)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_cal_todo_uid     CHECK (uid <> ''),
  CONSTRAINT chk_cal_todo_prio    CHECK (prio IN ('normal','high')),
  CONSTRAINT chk_cal_todo_done01  CHECK (done IN (0,1)),
  -- 일정(cal_entry)과 기준 컬럼이 다르다. 여기는 due 기준. 이름만 보고 복붙하면 정상 데이터가 3819 로 막힌다.
  -- NULL 통과는 의도(end_date NULL = 단일 할일). due IS NOT NULL 이 이미 명시돼 있어 무음 통과가 없다.
  CONSTRAINT chk_cal_todo_enddate CHECK (end_date IS NULL OR (due IS NOT NULL AND end_date > due)),
  -- 미완료인데 완료시각이 남아 있으면 보고서 '한 일' 집계가 유령 항목을 만든다.
  -- ★ 반대 방향(done=1 인데 completed_at NULL)은 일부러 허용한다. 완료 시각이 없는 구파일이 실재한다
  --   (fromXML() `completedAt: (done && comp) ? comp : ''`). 여기를 조이면 정상 데이터가 3819 로 막힌다.
  CONSTRAINT chk_cal_todo_comp    CHECK (done = 1 OR completed_at IS NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='할 일. PK=(user_id,todo_no), 앱 id 는 uid. end_date 유무로 단일/기간이 갈린다.';

-- =====================================================================
--  6. cal_todo_day_note: 기간 할일의 날짜별 설명
-- =====================================================================
-- XML <dayNotes><dayNote> 대응. 보고서 '한 일' 라인의 원천. 빈 값 저장 = 행 삭제 계약.
-- ★ 자기 번호(_no)·uid 없음. 부모 안의 맵이고 신원은 (부모, 날짜) 다(G-5).
CREATE TABLE cal_todo_day_note (
  user_id   SMALLINT UNSIGNED NOT NULL,   -- 소유자 (부모에서 전파)
  todo_no   INT UNSIGNED      NOT NULL,   -- 부모 할 일 번호
  note_date DATE NOT NULL,                                                          -- 설명이 붙는 날짜. 앱이 due <= date <= (end_date||due) 범위를 강제(DB 로는 표현 불가)
  -- 폭 재판정: TEXT → MEDIUMTEXT. 이 화면의 편집 textarea 는 maxlength=500 이지만 그게 상한이 아니다.
  --   addTodo()가 단일→기간 전환 시 무제한 note 를 통째로 dayNotes[due] 로 옮긴다. note 와 상한이 같아야 한다.
  note_text MEDIUMTEXT NOT NULL,                                                    -- 그 날짜의 설명(trim 된 값). 빈 문자열이면 행을 두지 않는다
  PRIMARY KEY (user_id, todo_no, note_date),
  CONSTRAINT fk_cal_todo_day_note_todo FOREIGN KEY (user_id, todo_no) REFERENCES cal_todo(user_id, todo_no)
    ON UPDATE RESTRICT ON DELETE CASCADE,
  -- DEFAULT ('') 를 주지 않은 이유: 빈 값은 '빈 설명'이 아니라 '행 삭제'다(normalizeTodoDayNotes).
  -- 기본값이 있으면 실수로 빈 행이 생겨 보고서에 빈 줄이 찍힌다.
  -- ★ 아래 CHECK 는 옛 cal_room(2026-10-21 폐지)의 chk_cal_room_name 과 **모양이 같았지만 동작이 달랐다.**
  --   이 컬럼은 테이블 기본 utf8mb4_0900_ai_ci(NO PAD)라 공백을 접지 않는다. 옛 cal_room.name 은
  --   utf8mb4_bin(PAD SPACE)이라 접었다. 실측(8.4.9):
  --     `' ' <> '' COLLATE utf8mb4_bin` = 0(같다고 본다) / `COLLATE utf8mb4_0900_ai_ci` = 1(다르다고 본다)
  --     옛 cal_room.name = '   ' 삽입 → ERROR 3819 (chk_cal_room_name)
  --     note_text      = '   ' 삽입 → **통과**, 저장값 LENGTH=3
  --   판정: 이대로 둔다(실害 없음). 앱은 이 값을 만드는 세 경로가 전부 JS trim 후 빈 값을 버린다:
  --     fromXML() 의 dayNote 매핑(`String(...).trim()` 후 `&& v`), normalizeTodoDayNotes(), toXML()
  --     (`!String(text||'').trim()` 이면 요소를 안 쓴다). 즉 공백만 남은 행을 만드는 코드 경로가 없다.
  --   ★ CHECK 를 `TRIM(note_text) <> ''` 로 바꿔 두 표를 맞추려 하지 말 것. 실측으로 반쪽이다.
  --     MySQL TRIM() 은 **공백만** 벗기므로 `'\n\t'` 는 그 CHECK 도 통과한다(실측: 통과·저장됨).
  --     JS trim() 은 개행·탭까지 벗긴다. 즉 DB CHECK 로는 앱의 계약을 재현할 수 없고, 바꾸면
  --     '이제 DB 가 막아 준다'는 잘못된 안심만 생긴다. 공백류 제거 책임은 어댑터(JS trim)에 둔다.
  CONSTRAINT chk_cal_todo_day_note_text CHECK (note_text <> '')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='기간 할일의 날짜별 설명. PK=(user_id,todo_no,note_date). 빈 값=행 삭제. 부모 삭제 시 CASCADE.';

-- =====================================================================
--  7. (cal_room: 폐지. 2026-10-21 회의실 공용화, 구조 번호 15. 번호를 주지 않는다)
-- =====================================================================
-- 사람마다 따로 두던 회의실 목록(XML <rooms><room>)이었다. 회사 공용 목록 하나(room_code, 정본은
-- schema-structure.sql)로 바꾸고 이 표는 없앴다(docs/SHARED-ROOMS.md). 여기에 '왜 없는지'를 남기는 이유는
-- 설계 문서의 옛 절을 읽은 사람이 '스키마가 표를 빠뜨렸다'고 판단해 다시 만드는 것을 막기 위해서다.
--   옮긴 방법: 이관 조각 db/deploy/migrations/v15-shared-rooms.sql 이 모든 사용자의 이름을 모아(앞뒤 공백
--     정리, 중복 제거) room_code 에 넣고 이 표를 지웠다. 일정의 장소(cal_entry.location)는 처음부터 글자라
--     바뀐 것이 없다.
--   부팅 조회(CalendarDb)와 저장(CalendarWriteDb)은 더 이상 회의실을 다루지 않는다. 공용 목록은
--     발주처, 구분, 상태와 같은 읽기 경로(loadCodes)로 받는다.
--   되살리지 말 것: 개인 회의실 목록은 2026-10-21 사용자 결정으로 없앴다(회의실 관리는 관리자만).

-- =====================================================================
--  (8. cal_task_hours: 구조 22 에서 지웠다. 번호는 비워 둔다)
-- =====================================================================
-- 0.24.0 까지 보고서 창 일간 작성의 '작성 중 시간'(날짜 x 과제)이었다. 0.25.0 부터 입력 화면이 없었고 앱 어디에서도 읽지 않았다.
-- 2026-11-06 사용자 결정으로 이관 조각 db/deploy/migrations/v22-report-hours.sql 이 표째 지웠다(docs/DB-V22-REPORT-HOURS.md 2).
-- 실제로 보고한 시간은 cal_report_hours(일간)와 cal_report_weekly_hours(주간)에 있다. 배포 전 백업에는 남는다.
--   되살리지 말 것. 위 DROP TABLE IF EXISTS 줄은 옛 배포 DB 를 새로 깔 때 지우는 몫이라 남긴다.

-- =====================================================================
--  9. cal_attendance: 날짜별 근태·초과시간
-- =====================================================================
-- XML <attendance><day date status overtime/> 대응. 회사 일간보고(netcus) 전송용 보조 메타다.
--
-- ★★ 가장 중요한 계약: **미기록 = 행 없음.** status='' 를 저장하지 않는다.
--   앱 쪽 정본은 setAttendance() 다. 빈 값이거나 ATTEND_STATUS_SET 밖의 코드가 오면 값을 저장하는
--   대신 `delete m[date]` 로 그 날 기록을 지운다. 읽는 쪽 getAttendance() 는 기록이 없으면
--   status:null 을 돌려주고(정근 '1' 로 흡수하지 않는다), 호스트(NetcusService)는 null 을 받으면
--   회사 사이트의 기존 근태를 건드리지 않는 경로를 탄다.
--   → 그러므로 DB 에서도 '그 날은 미기록' 의 표현은 **행의 부재 하나뿐**이다. status='' 인 행은
--     '미기록'이 아니라 '알 수 없는 제3의 상태'가 되어, 조회한 앱이 그것을 유효 코드로 착각하거나
--     반대로 미기록으로 흡수해 버린다. 어느 쪽이든 netcus 에 직접 적어 둔 휴가·병가가 캘린더
--     일간보고 전송으로 '정근' 에 덮이는 사고(커밋 8adb1ab 가 고친 그 사고)로 되돌아간다.
--   → 어댑터·런타임 저장은 '미기록으로 되돌리기' 를 UPDATE 가 아니라 **DELETE** 로 구현한다.
--     이것이 이 표에 DELETE 권한이 필요한 유일한 이유다(grants-calendar.sql 이 같은 근거를 적는다).
--   cal_task_hours 의 '0 = 행 삭제' 와 정확히 같은 규약이다. 두 표를 같은 코드 경로로 다룰 것.
--   ※ 구조로도 막는다. status 는 NOT NULL 이고 chk_cal_attendance_status 의 IN 목록에 '' 가 없다.
--     실측(8.4.9): status='' INSERT → ERROR 3819. 정상 행을 ''로 바꾸는 UPDATE → 같은 3819.
--
-- ★ 왜 DB 로 올리는가(설계 §4 의 '보류' 판정을 2026-08-21 뒤집었다):
--   옛 근거는 "12개 중 민감도 최고인데 타인 열람 요구 0" 이었는데 앞부분이 사실과 다르다.
--   회사 일간보고 URL 이 pjm_work_view.jsp?y&m&d&id 라 id 만 바꾸면 남의 것이 열리고, 좌측
--   조직도에 전 인원의 id 가 들어 있다(widget/NetcusService.cs, taskmgr-company-data/README.md).
--   즉 근태는 사내에 이미 열려 있는 값이라 '노출'이 뺄 이유가 되지 못한다. 반대로 올려서 얻는 것:
--   다른 자리 PC 에서도 근태가 유지되고, 로컬 data.xml 에만 있던 탓에 생기던 미기록/정근 혼동이
--   근본적으로 완화되며, 주·월 단위 근태 집계가 가능해진다.
--
-- ★ 이 표는 과제를 참조하지 않는다(근태는 날짜 단위다). 앱의 deleteCategory() 도 근태에는
--   손대지 않는다. "근태는 날짜 단위라 그대로 둔다" 는 그 함수의 주석이 근거다.
--
-- ★ updated_at 이 있다: §3.3 낙관적 잠금 대상이다(2026-08-26 부터, cal_task_hours 와 같다. 아래 updated_at 컬럼 주석).
--   키 (user_id, work_date) 로 주소지정되는 값 행이지만 근태는 회사 보고로 나가는 숫자라 조용한 덮어쓰기를 막는다.
--   (2026-10-15 정정: 예전 머리 주석은 "updated_at 을 일부러 두지 않는다, 마지막 쓰기가 이긴다" 였다. 컬럼을
--    넣은 2026-08-26 부터 틀린 문장이었다.)
CREATE TABLE cal_attendance (
  user_id   SMALLINT UNSIGNED NOT NULL,   -- 소유자(app_user.user_id)
  work_date DATE NOT NULL,                                                          -- 대상 날짜. 하루에 한 행
  -- 값 집합이 고정된 문자열이라 _bin 이다(헤더의 그 규칙). 테이블 기본(0900_ai_ci)을 상속하면
  -- 전각 '１' 이 CHECK 를 통과해 그대로 저장되고, 회사 사이트로 그 값이 그대로 전송된다.
  -- ★ 코드값은 netcus 근태 select 의 value 를 **그대로** 쓴다(앱이 가공 없이 전송한다). 임의로 채우지 말 것.
  --   앱의 ATTEND_STATUS 배열을 직접 읽어 옮긴 전수 목록이고, ★ 8 이 없다(**드롭다운에** 그 코드가 없다).
  --   1=정근 2=야근 3=특근 4=외근 5=출장 6=휴가 12=반차 7=조퇴 9=지각 10=지각+야근 11=병가
  -- ★ 2026-08-26 에 주간보고 시스템의 실제 코드표(workstatus_tbl)를 검토자에게서 받아 대조했다. 두 가지가 다르다:
  --   ① **8=결근 은 그쪽 DB 에 실재한다.** 위 '없다' 는 드롭다운 기준이 맞다(자기 결근을 스스로 고르지
  --      않으므로 화면에 없다). 우리는 **쓰기만** 하므로 지금은 무해하다. 다만 나중에 그쪽 근태를
  --      **읽어오는** 경로를 만들면 8 이 이 IN 목록에 없어 3819 로 막힌다. 그때 함께 넓힐 것.
  --   ② **12 를 그쪽 코드표는 '야근+식사' 라 적고 있다.** 우리(=드롭다운)는 '반차' 다. 실데이터가
  --      우리 쪽을 지지한다. phmin 2026-08-19 행이 status=12, overtime=0 인데 content 가
  --      '[휴가] : 4  - 오후 반차(08.19)' 다(야근이 0시간인데 '야근+식사' 일 수 없다). 그리고 앱 배열의
  --      순서가 '… 6=휴가 → 12 → 7=조퇴 …' 로 숫자순이 아닌 것이 **화면 순서를 그대로 베꼈다는 증거**다.
  --      → **코드표(workstatus_tbl)의 이름을 신뢰하지 말 것.** 이름의 정본은 드롭다운(=ATTEND_STATUS)이다.
  --      (참고: 그 표는 PK 도 UNIQUE 도 없어 '11 병가' 가 중복 적재돼 있다. 13행/12코드.)
  status    VARCHAR(2) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,          -- 근태 코드. ''(미기록)은 저장 금지(위 ★★ 계약). 미기록은 행을 지운다
  overtime  TINYINT NOT NULL DEFAULT 0,                                             -- 초과시간(시간 단위 정수). 0..11. 0 은 '초과 없음'이고 미기록이 아니다(status 와 달리 삭제 신호가 아니다)
  -- ★ 2026-08-26 신설. §3.3 낙관적 잠금 토큰. 이 표는 엔티티가 아니라 '값 칸' 이라
  --   cal_entry·cal_todo 와 달리 타임스탬프가 없었다. 그런데 **덮어쓰기 사고는 값 칸에서도 똑같이 난다**.
  --   토큰이 없으면 PK 만으로 무조건 덮어쓰므로, 다른 환경에서 적은 값이 흔적 없이 사라지고
  --   사라졌다는 사실을 알 방법도 없다. 근태·공수는 회사 보고로 나가는 숫자라 조용한 유실이 특히 나쁘다.
  --   ※ 지금은 클라이언트가 위젯 하나뿐이라 발화하지 않는다. 브라우저가 붙는 순간부터 일한다.
  --     그때 컬럼을 추가하려면 실제 ALTER 가 되므로, 0행인 지금 미리 둔다.
  --   ★ 기본값·ON UPDATE 에 서버 함수(NOW(3)·CURRENT_TIMESTAMP)를 달지 않는다(§5.3 '시각' 규칙).
  --     세션 time_zone 이 SYSTEM(KST)이면 앱이 보내는 UTC 값과 9시간이 한 컬럼에 영구 혼재되고
  --     DATETIME 은 사후 구분이 불가능하다. cal_entry·cal_todo 와 같이 **앱이 UTC 로 계산해 명시 대입**한다.
  updated_at  DATETIME(3) NOT NULL,
  PRIMARY KEY (user_id, work_date),
  CONSTRAINT fk_cal_attendance_user FOREIGN KEY (user_id) REFERENCES app_user(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  -- ★ 이 IN 목록이 곧 '미기록 = 행 없음' 의 구조적 강제다. '' 가 목록에 없으므로 INSERT 도 UPDATE 도
  --   3819 로 거부된다. 목록을 넓힐 때 ''(또는 NULL 허용)를 끼워 넣지 말 것. 사이트에 코드가 늘어나면
  --   앱의 ATTEND_STATUS 와 이 줄을 **함께** 고친다(한쪽만 고치면 앱이 만든 값이 이관에서 3819 로 막힌다).
  -- ★★ `AND status NOT LIKE '% '` 은 군더더기가 아니다. 없으면 IN 목록만으로 '1 '(뒤 공백)이 통과한다.
  --   실측(8.4.9): utf8mb4_bin 은 PAD SPACE 라 '1 ' IN ('1',…) 가 TRUE 다. 그렇게 들어간 행은
  --   HEX 가 3120 이고, 앱의 ATTEND_STATUS_SET.has('1 ') 는 false 라 getAttendance() 가 미기록으로
  --   읽는다. 즉 '있는데 없는 것처럼 보이는' 행이 되고, 이 표의 계약(미기록=행 없음)이 깨진다.
  --   ai_ci 로 바꾸는 것은 해법이 아니다(NO PAD 라 뒤 공백은 막지만 전각 '１' 이 통과한다. 실측 확인).
  --   LIKE 는 PAD SPACE 접기를 하지 않으므로 이 한 줄로 닫힌다(실측: '1 ' NOT LIKE '% ' → 0 = 거부).
  --   앞 공백 ' 1' 은 IN 이 이미 막는다(첫 글자가 다르다, 실측 3819).
  CONSTRAINT chk_cal_attendance_status   CHECK (status IN ('1','2','3','4','5','6','7','9','10','11','12')
                                            AND status NOT LIKE '% '),
  -- 앱의 검증 규약과 같다: `if(!(ot >= 0 && ot <= 11)) ot = 0` (setAttendance, fromXML, toXML 세 곳 동일).
  -- 부호 있는 TINYINT 로 두는 이유: UNSIGNED 면 음수가 1264(범위 초과)로 걸려 CHECK 이름이 안 나온다.
  CONSTRAINT chk_cal_attendance_overtime CHECK (overtime >= 0 AND overtime <= 11)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='날짜별 근태·초과시간(netcus 일간보고용). PK=(user_id,work_date). ★미기록=행 없음 — 되돌리기는 DELETE.';
-- =====================================================================
--  cal_report_daily / cal_report_hours: **캘린더가 보낸** 일간보고 기록
-- =====================================================================
--  ★ 2026-08-31 정정. 이 자리에는 *"netcus 일간보고 **사본**. 원본은 사이트다"* 라고 적혀
--    있었다. 사본이 아니다. 사이트는 무효화 신호를 주지 않으므로 *"지금 사이트의 그 날 보고는
--    무엇인가"* 는 이 표가 답할 수 있는 질문이 아니다. 담는 것은 우리가 아는 사실 하나뿐이다:
--    **우리가 무엇을 보냈는가**(설계 §5.9.2. migrate-2026-08-31-sent-only.sql 이 같은 이유로
--    content_from 을 지우고 content_at 을 sent_at 으로 바꿨다).
--  사용자는 캘린더로 초안을 만든 뒤 netcus 에서 상세를 직접 고친다(2026-08-31 사용자 확인).
--  그러므로 이 표의 값은 사이트의 최종본이 아니다. 그 대가는 설계 §5.9.8 이 명시해 두었다.
--
--  ★★ cal_report_hours 는 실제로 보고된 시간 = **확정**(공수 집계의 원천)이다.
--     작성 중 시간을 담던 cal_task_hours 는 구조 22 에서 지웠다(0.25.0 부터 입력 화면이 없었다).
--
--  ★ 왜 일간만 있고 주간이 없나
--    일간은 주소가 (사번, 날짜)로 결정된다(pjm_work_view.jsp?y&m&d&id). 검색이 아니라
--    직접 주소라 "그 날의 최종본"에 확답이 된다. 레거시 workpaper_tbl 도 하루 한 행이다.
--    주간은 게시판이라 글을 뒤져서 추측한다(작성일 창 ±7일, 기간 겹침, 상한 60건).
--    한 주에 글이 2개면 어느 게 최종인지 코드가 정하지 못한다. 그래서 주간은
--    그래서 사이트를 되읽지 않고, cal_report_weekly 는 **캘린더가 작성한 것**만 담는다(아래).
-- =====================================================================
CREATE TABLE cal_report_daily (
  user_id      SMALLINT UNSIGNED NOT NULL,                                  -- 소유자(app_user.user_id)
  work_date    DATE              NOT NULL,                                  -- 보고 대상 날짜. 하루 한 행(사이트가 그렇다)
  status       VARCHAR(2) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT '',
                                                                            -- 근태 코드. cal_attendance.status 와 같은 타입이라 대조 가능
  overtime     TINYINT           NOT NULL DEFAULT 0,                        -- 초과시간(정수). cal_attendance 와 같음
  content      MEDIUMTEXT        NOT NULL,                                  -- 본문 전체(회사에 실제로 보낸 글 원본). 레거시 workpaper_tbl.content 와 같은 크기. 공식 과제 연결 뒤에도 바꾸지 않는다
  -- ★ 구조 22(2026-11-06, docs/DB-V22-REPORT-HOURS.md 1-2). 옛 보고와 새 보고는 날짜마다 memo IS NULL 로 가른다.
  --   NULL 이면 옛 보고라 content 를 해석하고, NULL 이 아니면 새 보고라 블록은 그날 cal_report_hours 줄이다(0줄일 수 있다).
  --   이 줄은 이관 조각 v22-report-hours.sql 의 ADD COLUMN 과 글자까지 같다(시험이 대조한다).
  memo MEDIUMTEXT NULL COMMENT '근태 일간 작성의 자유 메모(구조 22). NULL 은 이 칸이 생기기 전의 옛 보고(content 를 해석한다)',
  sent_at      DATETIME(3)       NOT NULL,                                  -- 보낸 시각. 이 표는 '보낸 것'만 담는다
  created_at   DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at   DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, work_date),
  -- ★ 2026-09-09 CASCADE → RESTRICT (migrate-2026-09-09-integrity.sql (1)).
  --   grants-calendar.sql 은 이 표에 DELETE 권한을 주지 않는다("보고한 사실은 지우는 대상이 아니다").
  --   그런데 FK 가 CASCADE 라, 퇴사자 정리에서 app_user 행을 지우는 순간 보고 이력이
  --   **DELETE 권한 없이도** 함께 사라졌다. FK 의 참조 동작은 GRANT 검사를 거치지 않는다.
  --   두 장치의 의도가 반대였고 FK 쪽이 GRANT 의 방어를 우회했다. 소유자 FK 11개 중 나머지가
  --   전부 RESTRICT 인 것도 같은 이유다. 멈추는 것이 답이다.
  CONSTRAINT fk_crd_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  -- ★ 2026-09-09 신설. 쌍둥이 cal_attendance 의 규율을 이식했다(migrate-…-integrity.sql (3)).
  --   두 컬럼은 "cal_attendance 와 같은 타입이라 대조 가능" 을 노리고 만들었는데 값의 규율이
  --   한쪽에만 있었다. 한쪽에만 들어갈 수 있는 값이 있으면 대조 자체가 성립하지 않는다.
  --   ★ '' 가 목록에 있는 것이 cal_attendance 와의 **유일한 차이이고 의도된 차이**다:
  --     그쪽은 '미기록 = 행 없음' 이라 '' 가 필요 없지만, 이 표는 보고를 보내면 하루 한 행이
  --     반드시 생기므로 '근태 미기재' 를 표현할 값이 필요하다. 게다가 ReportDb 는 Clamp2 로
  --     길이만 자르고 값을 검증하지 않아, '' 를 막으면 근태 미기재일의 보고 저장이 통째로 3819 로 죽는다.
  --   NOT LIKE '% ' 의 근거는 위 chk_cal_attendance_status 주석에 적혀 있다(PAD SPACE 구멍).
  CONSTRAINT chk_crd_status   CHECK (status IN ('','1','2','3','4','5','6','7','9','10','11','12')
                                 AND status NOT LIKE '% '),
  CONSTRAINT chk_crd_overtime CHECK (overtime >= 0 AND overtime <= 11)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='캘린더가 보낸 일간보고. 사이트의 현재 상태가 아니다';

-- ── 2단계: cal_report_hours(구조 22 에서 바꿈, 2026-11-06, docs/DB-V22-REPORT-HOURS.md) ──────────
--   근태 일간보고의 과제별 줄이다(사람, 날짜, 과제마다 한 줄). 주간보고 [일간 불러오기], 근태 [이전 보고], 공수 집계,
--   공식 과제 이관이 이 표를 읽는다. cal_report_daily.content 는 회사에 보낸 글 원본 기록으로 따로 남는다(결정 A).
--   주간의 cal_report_weekly + cal_report_weekly_hours 와 같은 모양이다.
--   ★ 과제는 id 로 찾는다(cat_uid = cal_category.uid 원문, 개인 c-<uuid>, 공식 db-<project.uid>). 이관과 불러오기는 과제 이름을
--     비교하지 않는다. task_name 은 보낸 이름 그대로의 기록(화면 표시)이지 찾는 열쇠가 아니다.
--   ★ 과제에 FK 를 걸지 않는다(cat_uid, project_uid 모두). 과제를 지워도 보고 줄은 남아야 한다.
--     구조 21 까지의 cat_no 와 fk_crh_cat(cal_category RESTRICT)은 v22 가 지웠다. 앱은 cat_no 를 늘 NULL 로 썼고,
--     RESTRICT FK 는 과제 삭제의 걸림돌이었다. 번호(cat_no) 재사용 문제는 문자열 id(uid)라 생기지 않는다.
--   ★ hours 는 0 이상 24 이하(구조 21 까지는 0 초과). 내용이 있는 0시간 블록도 줄로 남긴다.
--     앱은 0시간 블록을 body 가 비어 있지 않을 때만 줄로 쓴다. 같은 날 같은 cat_uid 블록은 저장할 때 한 줄로 합친다(UNIQUE 는 두지 않는다).
--   ★ 색인: 공식 과제별 집계 ix_crh_project(project_uid, work_date)(주간 ix_crwh_project 와 같은 모양),
--     공식 과제 이관 때 그 사람의 옛 과제 줄 찾기 ix_crh_cat(user_id, cat_uid).
--   ★ 새 칸 셋(cat_uid, project_uid, body)과 두 색인, 시간 제약, 표 설명은 이관 조각 db/deploy/migrations/v22-report-hours.sql 의
--     ADD COLUMN, ADD INDEX, ADD CONSTRAINT, COMMENT 와 글자까지 같다(tests/release-sql.test.mjs 가 대조한다).
--     MySQL 8.4 에서 새로 깐 DB 와 21 에서 올린 DB 를 information_schema 로 견주는 리허설은 tools/db-rehearsal/rehearse-v22.mjs.
CREATE TABLE cal_report_hours (
  user_id    SMALLINT UNSIGNED NOT NULL,
  work_date  DATE              NOT NULL,
  line_no    SMALLINT UNSIGNED NOT NULL,                                    -- 그날 블록 순서(0부터). 순서 보존 + 좁은 키
  task_name  VARCHAR(200)      NOT NULL,                                    -- 보낸 과제 이름 그대로(화면 표시). 과제명이 바뀌어도 과거는 안 흔들린다. 찾는 열쇠가 아니다
  cat_uid VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL COMMENT '그 블록의 앱 과제 id 원문(cal_category.uid 와 같은 정의). NULL 은 캘린더 과제와 이어지지 않은 블록. FK 없음',
  project_uid CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NULL COMMENT '공식 과제 id(project.uid). 개인 과제는 NULL. 과제가 지워져도 남도록 FK 없음',
  hours      DECIMAL(4,2)      NOT NULL,                                    -- 그날 그 과제의 시간. 0 이상 24 이하. 소수 2자리는 파서의 Math.round(x*100)/100 과 정확히 같다
  body MEDIUMTEXT NULL COMMENT '그 과제의 그날 내용(보낸 그대로의 줄바꿈과 들여쓰기). 새 앱은 NULL 을 쓰지 않는다(없으면 빈 글)',
  PRIMARY KEY (user_id, work_date, line_no),
  KEY ix_crh_project (project_uid, work_date),                              -- 공식 과제별 기간 집계(89명 공수)
  KEY ix_crh_cat (user_id, cat_uid),                                        -- 공식 과제 이관: 그 사람의 옛 과제 줄 찾기
  CONSTRAINT fk_crh_daily FOREIGN KEY (user_id, work_date)
    REFERENCES cal_report_daily (user_id, work_date) ON DELETE CASCADE ON UPDATE CASCADE,
  -- ★ 상한 24 가 없으면 파서가 잘못 읽은 240 이 그대로 회사 보고 집계에 들어간다.
  --   ★ 앱과 짝이다. ReportDb.cs 의 일간 시간 검사가 `< 0` 을 막고 0 은 받아야 한다(한쪽만 고치면 저장 트랜잭션이 죽는다).
  --     그 짝을 tests/schema-integrity.test.mjs 의 '계약④: 공수 상한' 이 기계로 붙잡는다.
  CONSTRAINT chk_crh_hours CHECK (hours >= 0 AND hours <= 24)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='근태 일간보고 과제별 줄. 주간 불러오기, 이전 보고, 공수 집계, 공식 과제 이관의 원천';

-- =====================================================================
--  cal_report_weekly: 캘린더가 작성한 주간보고
-- =====================================================================
--  ★ 이 표는 사이트의 현재 상태가 아니다
--    위젯은 주간을 **전송하지 않는다**(NetcusService.cs:666, 폼만 채우고 사용자가 직접 제출).
--    사용자가 폼에서 보완한 내용(problem, 차주계획 등)은 여기 담기지 않는다. 미처리사항(notendwork)은 과제별 입력으로 채운 값만 남는다(구조 24).
--    우리가 아는 사실은 '캘린더가 이걸 작성했다'까지다. 그래서 composed_at 이다.
--
--  ★ 키가 (user_id, period_start) 인 이유
--    사이트 글번호(view_no)는 **크롤링해야 얻는 값**이라 쓸 수 없다.
--    캘린더는 기간을 스스로 정하므로 기간이 곷 식별자다. 재작성하면 덮어쓴다.
-- =====================================================================
CREATE TABLE cal_report_weekly (
  user_id      SMALLINT UNSIGNED NOT NULL,                                  -- 소유자(app_user.user_id)
  period_start DATE              NOT NULL,                                  -- 캘린더가 정한 기간 시작(WeekFill 의 sdate)
  period_end   DATE              NOT NULL,                                  -- 기간 끝(edate)
  subject      VARCHAR(200)      NOT NULL DEFAULT '',                       -- 캘린더가 만든 제목('8월 셋째주')
  content      MEDIUMTEXT        NOT NULL,                                  -- 과제투입시간(회사 폼에 넣은 글 그대로). 집계 원천은 cal_report_weekly_hours(결정 14)
  endwork      MEDIUMTEXT        NOT NULL,                                  -- 진행사항
  plan         MEDIUMTEXT        NOT NULL,                                  -- 차주계획(캘린더가 만든 머리표)
  meeting      MEDIUMTEXT        NULL,                                      -- 회의내용(구조 20, 2026-10-29). NULL = 이 칸이 생기기 전에 작성한 주
  notendwork   MEDIUMTEXT        NULL,                                      -- 미처리사항(구조 24, 2026-11-25). NULL = 이 앱이 미처리사항을 다루지 않은 주(자유 입력 또는 구조 24 전)
  composed_at  DATETIME(3)       NOT NULL,                                  -- 캘린더가 이 주간보고를 작성한 시각
  created_at   DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at   DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, period_start),
  -- ★ 2026-09-09 CASCADE → RESTRICT. 근거는 위 fk_crd_user 와 같다(GRANT 는 DELETE 를 안 주는데
  --   FK 가 지웠다). 소유자 FK 는 이 DB 에서 전부 RESTRICT 로 통일한다.
  CONSTRAINT fk_crw_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_crw_period CHECK (period_start <= period_end)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='캘린더가 작성한 주간보고. 사이트의 현재 상태가 아니다 - 사용자가 폼에서 보완한 내용은 담기지 않는다';
--  ★ composed_at 이지 sent_at 이 아닌 이유: 위젯은 주간을 **전송하지 않는다**(NetcusService.cs:666
--    "폼을 채웠습니다 - 보완 후 열린 창에서 직접 '제출'하세요"). 우리가 아는 사실은 '작성했다'까지다.
--  ★ 2026-10-30 결정 14: content 칸 주석은 원래 "집계는 일간 원자로 한다(이중 계산 방지)" 였다. 뒤집혔다.
--    맨먼스(MM) 집계의 원천은 아래 cal_report_weekly_hours 다(일간을 쓰지 않는 사람의 공수는 주간에만 있다).

-- ── 2단계: cal_report_weekly_hours(구조 20, 2026-10-30 결정 14, docs/ATTENDANCE-PLAN.md §14.4) ─────
--   주간보고의 과제투입시간을 과제별 줄로 남긴다. 맨먼스(MM) 집계의 원천이다.
--   ★ 왜 따로 두나: 일간을 쓰지 않는 사람의 공수는 주간에만 있다. 주간 시간을 글(content)로만 두면
--     표에서 합산할 수 없다. 그렇다고 글을 파싱하지 않는다. 웹이 [{name, projectUid, hours}] 를 구조로 넘기고
--     호스트가 cal_report_weekly 행과 이 줄들을 **한 트랜잭션**으로 쓴다. 다시 보내면 그 주 줄을 지우고 새로 넣는다
--     (일간 cal_report_hours 와 같은 방식. 줄 구성이 바뀌면 행 단위 UPSERT 로는 사라진 줄이 남는다). 0 시간 줄은 남기지 않는다.
--   ★ 일간 cal_report_hours 와 이중으로 세지 않는다. 주간이 원천이고, 일간 표는 주간을 채우는 재료로만 쓴다.
--   ★ 자식 FK(user_id, period_start) → cal_report_weekly 는 CASCADE 다. 일간 fk_crh_daily 와 같은 결이다.
--     줄은 그 주 보고의 일부라 혼자 살아남을 이유가 없다. 소유자(app_user) FK 는 부모 cal_report_weekly 가
--     RESTRICT 로 이미 붙들고 있어 여기에 따로 두지 않는다(퇴사자 정리가 이 줄을 지우지 못하는 것도 부모 덕이다).
--   ★ project_uid 에 FK 를 걸지 않는다. 과제는 숨기거나(is_active = 0) 휴지통에서 영구 삭제할 수 있는데,
--     한 번 보고한 공수는 그 뒤에도 남아야 한다. RESTRICT 면 공수를 한 번이라도 보고한 과제는 영구 삭제가 막히고,
--     CASCADE 나 SET NULL 이면 지난 공수가 사라지거나 주인을 잃는다. 그래서 글자(CHAR(36))로 남기고 과제명도 함께 둔다.
--     번호(project.id)가 아니라 uid 인 이유: uid 가 과제의 정체성(assign-once, schema-structure.sql uq_project_uid)이고
--     웹이 이미 db-<uid> 로 들고 다닌다. 과제 이름이 바뀌어도 사람 간 합산이 끊기지 않는다.
--     콜레이션은 project.uid 와 같은 utf8mb4_0900_ai_ci(표 기본값)라 집계에서 project 와 이을 때 인덱스를 그대로 쓴다.
--     개인 과제는 NULL 이다(빈 글이 아니다. 호스트가 빈 projectUid 를 NULL 로 바꾼다).
--   ★ hours 는 DECIMAL(5,2), 0 초과 168 이하(한 주 = 168 시간). 0 은 '기록할 것이 없다' 라 행을 두지 않는다(chk_crh_hours 와 같은 뜻).
--     일간의 24 대신 168 인 것은 한 줄이 한 과제의 **한 주 합계**이기 때문이다.
--   ★ 인덱스: 과제별 기간 집계용 ix_crwh_project(project_uid, period_start), 공식 과제 이관 때 그 사람의 옛 과제 줄 찾기용
--     ix_crwh_cat(user_id, cat_uid, 구조 22).
--     사람별 기간 집계용 (user_id, period_start) 는 따로 만들지 않는다. PK 의 앞 두 열이 정확히 그것이라
--     MySQL 이 PK 로 범위를 읽고, FK fk_crwh_weekly 의 받침 인덱스도 PK 가 맡는다. 같은 열의 보조 인덱스는 쓰기 비용만 늘린다.
--   ★ cat_uid(구조 22, docs/DB-V22-REPORT-HOURS.md 1-3): 그 줄의 앱 과제 id 원문(cal_category.uid). 공식 과제 연결 이관은 이 칸으로만 찾는다.
--     구조 21 까지 쌓인 줄은 v22 조각이 한 번 채웠다(공식 과제 줄은 db-<project_uid>, 개인 과제 줄은 이름이 글자까지 같은 개인 과제가
--     하나뿐일 때만 그 uid, 아니면 NULL).
--   ★ 이 정의에서 cat_uid 줄과 ix_crwh_cat 줄을 뺀 것은 이관 조각 db/deploy/migrations/v20-weekly-meeting.sql 의 CREATE TABLE IF NOT EXISTS 와
--     **글자까지 같다**(작은따옴표만 두 겹). 두 줄은 v22 조각의 ADD COLUMN, ADD INDEX 와 같다(tests/release-sql.test.mjs 가 대조한다).
--     그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다(과제 캘린더 14~15 와 같은 규칙).
--   ★ 앱 계정 권한(grants-calendar.sql): SELECT, INSERT, UPDATE, DELETE. 다시 보내기가 그 주 줄을 지우고 넣기 때문이다.
CREATE TABLE cal_report_weekly_hours (
  user_id      SMALLINT UNSIGNED NOT NULL    COMMENT '주인(cal_report_weekly.user_id)',
  period_start DATE              NOT NULL    COMMENT '주간보고 기간 시작(cal_report_weekly.period_start)',
  line_no      SMALLINT UNSIGNED NOT NULL    COMMENT '과제투입시간 안의 줄 순서(0부터)',
  task_name    VARCHAR(200)      NOT NULL    COMMENT '보낸 과제명 그대로. 과제 이름이 바뀌어도 지난 줄은 그대로다',
  cat_uid VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL COMMENT '그 줄의 앱 과제 id 원문(cal_category.uid 와 같은 정의). NULL 은 캘린더 과제와 이어지지 않은 줄. FK 없음',
  project_uid  CHAR(36)          NULL        COMMENT '공식 과제 id(project.uid). 개인 과제는 NULL. 과제가 지워져도 남도록 FK 없음',
  hours        DECIMAL(5,2)      NOT NULL    COMMENT '그 주 그 과제의 시간. 0 초과 168 이하',
  PRIMARY KEY (user_id, period_start, line_no),
  KEY ix_crwh_project (project_uid, period_start),
  KEY ix_crwh_cat (user_id, cat_uid),
  CONSTRAINT fk_crwh_weekly FOREIGN KEY (user_id, period_start)
    REFERENCES cal_report_weekly (user_id, period_start) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT chk_crwh_hours CHECK (hours > 0 AND hours <= 168)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='주간보고 과제투입시간(과제별 줄). 맨먼스 집계의 원천. 주간보고 행과 한 트랜잭션으로 쓰고 다시 보내면 그 주 줄을 바꾼다';




-- =====================================================================
--  (10. cal_user_pref: 구조 22 에서 지웠다. 번호는 비워 둔다)
-- =====================================================================
-- 옛 보고서 창의 서식(머리기호, 들여쓰기의 공통, 일간, 주간 9칸)과 보고 글꼴 2칸을 사용자당 1행으로 담던 표다.
-- 근태 탭은 서식 칸을 쓰지 않고, 글꼴만 [취합] 미리 보기가 썼다. 글꼴은 계정별 localStorage(tc_rptFont:<계정>)로 옮겼고
-- 기존 값은 옮기지 않았다(기본 글꼴로 시작). 2026-11-06 사용자 결정으로 v22 조각이 표째 지웠다(docs/DB-V22-REPORT-HOURS.md 2).
--   되살리지 말 것. 위 DROP TABLE IF EXISTS 줄은 옛 배포 DB 를 새로 깔 때 지우는 몫이라 남긴다.

-- =====================================================================
--  11. cal_user_rev: 동시성·동기화 단일 감시점(§3.1)
-- =====================================================================
-- 모든 쓰기 트랜잭션의 첫 문장이 이 행을 ODKU 로 잡아 같은 사용자의 쓰기를 직렬화하고 삭제까지 감지한다.
-- XML 원본 없음. DELETE 권한을 주지 않는다. rev 는 단조증가여야 한다.
-- ★ 사용자당 1행이므로 PK 는 (user_id) 다.
--
-- ★★ 2026-08-24 판정: 여기에 <표>_no 카운터 컬럼을 두지 **않는다.**
--   대안이었던 것: next_cat_no / next_entry_no / next_todo_no … 를 이 표에 두고 ODKU 로 함께 올리는 안.
--   기각 근거:
--     ① 값이 실제 행과 어긋날 수 있는 경로가 실재한다: 표 단위 부분 복구, 손수정, mysqldump 를
--        표별로 골라 넣는 복구. 카운터가 실제 MAX 보다 **낮아지면** 다음 INSERT 가 1062 로 죽거나,
--        더 나쁘게는 다른 표의 자식이 이미 지워진 뒤라면 **번호가 재사용되어 조용히 남의 행을 가리킨다.**
--        MAX()+1 은 데이터 자신이 근거라 그런 상태가 성립하지 않는다.
--     ② 컬럼이 표 수만큼 늘고(번호를 갖는 표 3개 + 앞으로 늘 때마다), 표를 하나 추가할 때마다
--        이 표를 ALTER 해야 한다. 결합이 잘못된 방향이다.
--     ③ 성능 이득이 없다. MAX(<표>_no) 는 PK (user_id, <표>_no) 의 오른쪽 끝을 한 번 읽는
--        인덱스 역방향 탐색이고, 어차피 같은 트랜잭션이 이 행의 락을 이미 쥐고 있어 직렬 실행이다.
--   ★ 그래서 이 표의 유일한 역할은 그대로다: **락과 rev.** 번호 발급의 안전성은 그 락에서 나온다.
--     구체적 문장과 근거는 계약 H-1 에 있다. 요지: (1) 아래 ODKU 가 그 사용자의 행에 배타 락을 잡고
--     COMMIT 까지 놓지 않으므로, (2) 그 뒤의 SELECT MAX(<표>_no)+1 과 INSERT 사이에 같은 사용자의
--     다른 세션이 끼어들 수 없다. 전원 시딩이 강제라 그 행은 항상 존재하고, 따라서 (1) 은 항상
--     '있는 행의 UPDATE'(= 확실한 락)이지 '중복키 삽입 경합'이 아니다. 아래 시딩 절의 첫째 이유와 같다.
CREATE TABLE cal_user_rev (
  user_id  SMALLINT UNSIGNED NOT NULL,   -- 소유자(app_user.user_id). 배포 시 app_user 전원 시딩 필수
  rev      BIGINT UNSIGNED NOT NULL DEFAULT 0,                                     -- 단조증가 리비전. 시딩값 0, 상시 문장은 신규 행을 1로 만든다
  PRIMARY KEY (user_id),
  CONSTRAINT fk_cal_user_rev_user FOREIGN KEY (user_id) REFERENCES app_user(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='사용자별 동시성 감시점. 쓰기 첫 문장이 ODKU 로 잡는 행 — 번호 발급도 이 락에 기댄다(H-1). DELETE 금지.';

-- =====================================================================
--  (12. cal_migration_log: 구조 22 에서 지웠다. 번호는 비워 둔다)
-- =====================================================================
-- data.xml 에서 DB 로 옮기는 관리자 도구(db/deploy/xml-to-db)의 재실행 방지 마커였다. 앱 안 XML 가져오기는 파일 이름 바꾸기로
-- 재실행을 막으므로 이 표를 쓰지 않는다. 2026-11-06 사용자 결정으로 도구와 함께 지웠다(v22 조각, docs/DB-V22-REPORT-HOURS.md 2).
--   되살리지 말 것. 위 DROP TABLE IF EXISTS 줄은 옛 배포 DB 를 새로 깔 때 지우는 몫이라 남긴다.

-- =====================================================================
--  (cal_audit_trash: 폐지. 번호를 주지 않는다. 옛 명부에서는 12번이었다)
-- =====================================================================
-- 2026-08-11 결정으로 감사 휴지통과 감사 트리거(trg_cal_*)를 통째로 걷어냈다. 여기에 '왜 없는지'를
-- 남기는 이유는, 이 표를 요구하던 설계 §7.5 를 읽은 사람이 '스키마가 표를 빠뜨렸다'고 판단해
-- 다시 만드는 것을 막기 위해서다.
--   왜 폐지했나: 서버 장애 복구에 무력했다. 휴지통이 감사 대상과 같은 DB 안에 있어 그 DB 가
--     죽으면 함께 죽는다. 게다가 이 파일의 DROP TABLE 이 그 표에 걸린 트리거를 경고 없이 함께
--     지워, 재구축할 때마다 '보호받는 줄 알았는데 아닌' 상태가 조용히 만들어졌다.
--   대신 무엇을 하나: 표준 복구 경로(주간 mysqldump + binlog). 감사가 정말 필요해지면 그 자리는
--     API 서버 계층이다(앱이 DB 에 직접 붙는 지금 구조에서는 어차피 DEFINER 트리거밖에 둘 데가 없었다).
--   되살리지 말 것: 이 DB 안에 트리거를 다시 넣으면 init-calendar.ps1 의 '트리거 0개' 게이트가 실패한다.

-- =====================================================================
--  13. cal_schema_meta: 버전 관문 값 다섯 개 (docs/DB-RELEASE-OPS.md §2, docs/VERSION-GATE.md)
-- =====================================================================
-- 버전 관문의 저장소 측 절반이다. 2026-10-21(구조 번호 14)부터 키 다섯 개를 둔다:
--   db_structure_version  DB 표 구조 번호. 표가 바뀔 때만 1씩 오른다. 앱 상수(DbGate.AppStructureVersion)와
--                         **같아야 동작**한다. 다르면 앱이 읽기와 쓰기를 모두 막고 안내를 띄운다
--   db_updating           '0' / '1'. 1 이면 DB 갱신 중이라 모든 앱이 잠시 기다린다(이관 SQL 이 세우고 내린다)
--   app_latest_version    지금 배포 중인 최신 앱 버전. 빈 값이면 새 버전 없음
--   app_installer_file    공유 폴더에서 받을 Setup 파일 이름
--   app_installer_sha256  받은 파일 대조용 해시(64자. v VARCHAR(64) 에 꼭 맞는다)
-- 옛 키 schema_version(13 까지)은 이관 조각 db/deploy/migrations/v14-version-gate.sql 이 지웠다.
--
-- 사용 규약(위젯 측):
--   - 연결을 열 때마다 관문(DbGate.OpenAsync)이 SELECT k, v FROM cal_schema_meta WHERE k IN (...) 를 한 번 읽는다.
--   - db_updating 이 먼저, 그다음 구조 번호를 정수로 비교한다. 행이 없거나 숫자가 아니면 막는다.
--   - 업데이트 확인은 판정 없이 app_ 세 키만 읽는다(막힌 상태에서도 업데이트 버튼이 동작해야 한다).
--   - 앱 계정에는 SELECT 만 준다. 앱이 이 행을 올릴 수 있으면 차단 자체가 무의미해진다(헤더 참조).
--     잠금 읽기(FOR SHARE)를 쓰지 않는 이유도 이것이다(MySQL 8 은 SELECT 말고 권한을 더 요구한다).
--
-- 사용자별 데이터가 아니라 user_id 도 FK 도 없다. 값 집합이 고정된 토큰이라 두 컬럼 모두 _bin.
CREATE TABLE cal_schema_meta (
  k          VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,  -- 메타 키. 위 다섯 개. 앱이 정확 비교하므로 _bin
  v          VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,  -- 값. db_structure_version 은 단조증가 정수 문자열
  updated_at DATETIME(3) NOT NULL,                                            -- 갱신 시각(UTC). 아래 시딩은 UTC_TIMESTAMP(3) 명시. CURRENT_TIMESTAMP 는 세션 tz 로 평가되므로 쓰지 않는다
  PRIMARY KEY (k)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='구조 번호와 배포 정보(키-값). 앱은 SELECT 만, 연결마다 구조 번호를 비교해 다르면 읽기와 쓰기를 막는다(VERSION-GATE).';

-- 시딩: 구조를 바꾸는 migrate-*.sql 은 반드시 이 값을 함께 올려야 한다(올리지 않으면 게이트가 죽은 문자가 된다).
-- ★ 2026-08-21: 1 → 2. cal_attendance 신설 + cal_user_pref 서식 12컬럼 = 명백한 구조 변경이다.
-- ★ 2026-08-24: 2 → 3. **cal_* 13표 전부의 키가 바뀌었다**(login_id/문자열 id → user_id/대리키).
--   이번 판은 '새 컬럼을 모르는 구버전' 정도가 아니라 구버전 클라이언트의 모든 SQL 이 아예 성립하지
--   않는 변경이다. 그런데도 이 행을 올려야 하는 이유는 같다. 구버전이 붙었을 때 **파괴적 연산이
--   먼저 막히는 것**이 게이트의 목적이고, 올리지 않으면 그 게이트가 죽은 문자가 된다.
-- ★ 2026-08-27: 3 → 4. cal_entry·cal_todo 에 sort_order 신설(배열=문서 순서 박제).
--   컬럼 추가라 구버전 SELECT 가 깨지지는 않는다. 그래도 올리는 이유는 위와 같다. 올리지 않으면
--   이 숫자가 '어떤 변경에도 안 움직이는 값'이 되어 게이트가 죽는다.
--   실 DB 반영은 migrate-2026-08-27-sort-order.sql 이 한다(이 파일은 새로 짓는 경로다).
-- ★ 2026-08-27: 4 → 5. cal_category 에 uses_repo 신설('저장소를 쓰는 과제' 플래그, 설계 §4).
--   같은 날 두 번째 판이다. sort-order(3→4) 를 **먼저** 적용해야 한다(4→5 가드가 그 순서를 강제한다).
--   실 DB 반영은 migrate-2026-08-27-repo-flag.sql 이 한다.
-- ★ 2026-08-31: 5 → 6 → 7 → 8. 보고 기록 3표(cal_report_daily, cal_report_hours,
--   cal_report_weekly)가 늘었다(설계 §5.9). 한 판이 아니라 세 판인 이유는 결정이 그 순서로
--   좁혀졌기 때문이다: 6 = 일간 2표 신설(migrate-2026-08-31-report-daily.sql),
--   7 = 주간 1표 신설(-report-weekly.sql), 8 = **'캘린더가 만든 것만 담는다'로 좁힘**
--   (-sent-only.sql. content_from 폐기, content_at → sent_at, 주간 재작성).
--   세 파일은 반드시 이 순서로 적용한다. 각 파일의 가드가 앞 버전(5, 6, 7)을 요구한다.
-- ★ 2026-09-09: 8 → 9. 무결성 규칙 통일 + 감사 시각 1회 정규화(migrate-2026-09-09-integrity.sql).
--   소유자 FK 두 개를 CASCADE→RESTRICT, cal_report_hours 에 fk_crh_cat 신설,
--   cal_report_daily 에 chk_crd_status/chk_crd_overtime 신설, hours 를 DECIMAL(4,2)/>0..24 로 좁힘,
--   project, section_code, status_code 표 주석 드리프트 복구, 7표 감사 컬럼 KST→UTC 시프트.
--   ★ 그 마이그레이션은 **재실행 안전이 아니다**(시각 시프트). v8 에서만 적용된다.
-- ★ 2026-09-10: 9 → 10. project 에 dev_end_date(개발종료일) 신설(migrate-2026-09-10-dev-end-date.sql).
--   컬럼 추가라 구버전 SELECT 가 깨지지는 않지만, **위젯이 새 컬럼을 SELECT 한다**. 구버전 DB 에
--   새 위젯이 붙으면 1054 로 죽는다. 그 짝 어긋남을 게이트가 먼저 잡으라고 올린다
--   (widget/CalendarDb.cs 의 ExpectedSchemaVersion 도 같은 배포에서 10 이다).
-- ★ 2026-09-10: 10 → 11. app_user 에 sort_order(전 직원 명부 서열) 신설
--   (migrate-2026-09-10-user-sort-order.sql, docs/USER-ADMIN.md §3).
--   같은 날 두 번째 판이다. dev-end-date(9→10) 를 **먼저** 적용해야 한다(10→11 가드가 그 순서를 강제한다).
--   컬럼 추가라 구버전 SELECT 가 깨지지는 않지만, **새 위젯의 명부 조회가 그 컬럼을 SELECT·ORDER BY 한다**.
--   v10 DB 에 새 위젯이 붙으면 구성원 명부가 1054 로 통째로 비고, 직원 관리 화면의 저장이 전부 죽는다.
--   그 짝 어긋남을 게이트가 먼저 잡으라고 올린다(widget/CalendarDb.cs 의 ExpectedSchemaVersion 도 11).
--   ※ 이 컬럼은 db/deploy 가 만드는 표가 아니다(app_user 는 taskmgr-company-data/01-schema-users.sql
--     소관). 그래도 판번호는 여기가 정본이라 이 줄이 여기 있다. 두 저장소가 같은 창에 나가야 한다.
--   ※ 이 아래 시딩값을 고칠 때는 이 목록도 함께 늘릴 것. 2026-08-31 에 값만 8 로 오르고
--     이 목록이 5 에서 멈춰 있어, 파일 안에서 '무엇이 8 을 만들었는지'를 읽을 수 없었다.
--   ※ 이 값과 db/deploy 의 최신 migrate-*.sql 이 올리는 값이 어긋나면
--     tests/schema-integrity.test.mjs 의 '계약⑥: 버전 정합' 이 실패한다(둘이 갈라지지 않게).
--   - 12 (2026-09-10): app_user.sort_order SMALLINT→INT UNSIGNED (migrate-2026-09-10-user-sort-order-int.sql)
--       10 간격 6,553명 천장(SMALLINT 65,535) 제거. 부하 실측 뒤 배포 전에 넓혔다.
--   - 13 (2026-10-15): 코드표 넷(customer, section_code, status_code, title_code)을 번호 키로
--       (migrate-2026-10-15-code-ids.sql, docs/CODE-TABLE-IDS.md). 이 파일의 cal_* 는 바뀌지 않았지만
--       판번호의 정본이 여기라 이 줄이 여기 있다. 위젯 ExpectedSchemaVersion 도 같은 배포에서 13 이다.
--     ※ 2026-10-15 에 지난 migrate-2026-*.sql(위 3~12)은 지웠다(git 이력에 있다). 남은 이관 파일은 13 하나다.
--   - 14 (2026-10-21): 버전 관문(이관 조각 migrations/v14-version-gate.sql, docs/VERSION-GATE.md). 표 구조는 그대로이고
--       이 표의 키가 schema_version 하나에서 위 다섯 개로 바뀌었다. 앱 상수는 DbGate.AppStructureVersion(14).
--       이 판부터 구조 변경은 이관 조각(db/deploy/migrations)으로 내고 release-v<버전>.sql 하나에 담긴다(DB-RELEASE-OPS §5),
--       판 올림은 UPDATE ... WHERE k = 'db_structure_version' AND v = '<앞 판>' 한 줄이다.
--   - 15 (2026-10-21): 회의실 공용화(이관 조각 db/deploy/migrations/v15-shared-rooms.sql, docs/SHARED-ROOMS.md).
--       사람마다 두던 cal_room 을 지우고 회사 공용 room_code(정본 schema-structure.sql)를 둔다. 표 수는 그대로다.
--       이 판부터 이관은 조각(db/deploy/migrations/v<번호>-*.sql)으로 쓰고 배포 SQL(release-v<버전>.sql)에 들어간다.
--   - 16 (2026-10-22): 과제 캘린더(이관 조각 db/deploy/migrations/v16-project-calendar.sql, docs/PROJECT-CALENDAR-PLAN.md).
--       공용 트랙 두 표(cal_project_event, cal_project_change)를 더한다(아래 14~15).
--       기존 표는 바뀌지 않는다. 앱 상수는 DbGate.AppStructureVersion(16).
--   - 17 (2026-10-22): 월간보고(이관 조각 db/deploy/migrations/v17-monthly-report.sql, docs/MONTHLY-REPORT-PLAN.md §6).
--       과제별 개발 일정 그림 표 project_schedule_image(아래 16)와 project.dev_start_date(정본 schema-structure.sql)를 더한다.
--       앱 상수는 DbGate.AppStructureVersion(17).
--   - 18 (2026-10-26): Git, SVN 삭제(이관 조각 db/deploy/migrations/v18-remove-git.sql, docs/GIT-SVN-REMOVAL.md).
--       커밋 기록(cal_entry.source = 'git')과 cal_entry_commit 을 지우고, cal_entry.source, cal_category.uses_repo,
--       cal_user_pref.git_author, svn_author, git_commit_body 와 그 CHECK 넷을 지운다(위 4. 참조). 표 수가 하나 준다.
--       앱 상수는 DbGate.AppStructureVersion(18).
--   - 19 (2026-10-26): 과제 순서(이관 조각 db/deploy/migrations/v19-project-order.sql, docs/PROJECT-ADMIN-UX.md).
--       project.sort_no(그 구분 안의 순서, 정본 schema-structure.sql)를 더하고 section_code, status_code 의 표 설명에서
--       고정 번호 문구를 지운다. 이 파일의 cal_* 는 바뀌지 않았다. 앱 상수는 DbGate.AppStructureVersion(19).
--   - 20 (2026-10-29): 주간보고 회의내용(이관 조각 db/deploy/migrations/v20-weekly-meeting.sql, docs/ATTENDANCE-PLAN.md §13.4).
--       cal_report_weekly.meeting(MEDIUMTEXT NULL, plan 뒤)을 더한다. 기존 행은 NULL 로 두고 앱은 빈 글로 읽는다.
--       2026-10-30 결정 14(docs/ATTENDANCE-PLAN.md §14.4)로 같은 판에 주간 과제투입시간 표 cal_report_weekly_hours 를 더했다
--       (MM 집계의 원천. 구조 20 은 운영 배포 전이라 번호를 올리지 않고 같은 조각에 합쳤다). 표 수가 하나 는다.
--       2026-11-02(docs/PC-RECUR.md)로 같은 판에 과제 일정 반복 칸 cal_project_event.recur_freq 와 예외일 표
--       cal_project_event_except(아래 14-2)를 더했다(같은 조각, 번호 그대로). 표 수가 하나 더 는다.
--       앱 상수는 DbGate.AppStructureVersion(20).
--   - 21 (2026-11-04): 과제 탭 다른 과제 보기(이관 조각 db/deploy/migrations/v21-project-watch.sql, docs/PC-WATCH.md).
--       보기만 과제 목록 표 cal_project_watch(아래 15-2)를 더한다. 표 수가 하나 는다. 앱 상수는 DbGate.AppStructureVersion(21).
--   - 22 (2026-11-06): 일간보고 과제별 줄과 안 쓰는 표 정리(이관 조각 db/deploy/migrations/v22-report-hours.sql, docs/DB-V22-REPORT-HOURS.md).
--       cal_report_hours 의 옛 줄을 지우고 cat_no, fk_crh_cat, idx_crh_cat 을 걷은 뒤 cat_uid, project_uid, body 와 색인 둘을 더하고
--       시간 제약을 0 이상으로 넓힌다. cal_report_daily.memo, cal_report_weekly_hours.cat_uid(기존 줄 채우기)와 ix_crwh_cat 을 더한다.
--       안 쓰는 표 셋(cal_task_hours, cal_migration_log, cal_user_pref)을 지운다. 표 수가 셋 준다. 앱 상수는 DbGate.AppStructureVersion(22).
--   - 23 (2026-11-19): 과제 일정 바로 고치기, 결과, 참여자(이관 조각 db/deploy/migrations/v23-pc-event-inline.sql, docs/PC-EVENT-INLINE.md).
--       cal_project_event 에 result, result_by_name, result_at(memo 뒤)을 더하고 참여자 표 cal_project_event_member(아래 14-3)를 더한다.
--       옮길 데이터는 없다. 표 수가 하나 는다. 앱 상수는 DbGate.AppStructureVersion(23).
--   - 24 (2026-11-25): 주간보고 미처리사항(이관 조각 db/deploy/migrations/v24-weekly-notendwork.sql, docs/WEEKLY-BLOCKS.md W9).
--       cal_report_weekly.notendwork(MEDIUMTEXT NULL, meeting 뒤)를 더한다. 기존 행은 NULL(미처리사항을 다루지 않은 주)이다.
--       표 수는 그대로다. 앱 상수는 DbGate.AppStructureVersion(24).
--   - 25 (2026-12-04): 알림 종(이관 조각 db/deploy/migrations/v25-notice.sql, docs/NOTIFY-BELL.md).
--       알림 사건 표 cal_notice 와 사람별 받음 표 cal_notice_recv(아래 17)를 더한다. 옮길 데이터는 없다.
--       표 수가 둘 는다. 앱 상수는 DbGate.AppStructureVersion(25).
--   - 26 (2026-12-04): 과제 표시 이름(이관 조각 db/deploy/migrations/v26-project-ident.sql, docs/SAME-NAME-IDENT.md 3절).
--       과제 트랙 표 project 에 ident_name(VARCHAR(40) NOT NULL DEFAULT '', common_name 뒤)을 더한다. 정의는 schema-structure.sql.
--       있던 과제는 빈 값이다. 표 수는 그대로다. 앱 상수는 DbGate.AppStructureVersion(26).
--   - 27 (2026-12-10): 휴가 계산기(이관 조각 db/deploy/migrations/v27-leave.sql, docs/LEAVE-CALC.md).
--       휴가 종류 표 cal_leave_kind(연차, 반차 두 줄), 해마다 전체 휴가 표 cal_leave_year, 휴가 기록 표 cal_leave_day(아래 18)를 더한다.
--       옮길 데이터는 없다. 표 수가 셋 는다. 앱 상수는 DbGate.AppStructureVersion(27).
--   ★ app_ 세 키는 빈 값으로 시딩한다(새 버전 없음). 배포 때 release-v<버전>.sql 이 채운다(DB-RELEASE-OPS §4).
--   ★ 첫 줄(db_structure_version)의 모양을 바꾸지 말 것. setup-taskcalendar.ps1 과 시험이 이 줄에서 기대값을 읽는다.
INSERT INTO cal_schema_meta (k, v, updated_at) VALUES ('db_structure_version', '27', UTC_TIMESTAMP(3)),
  ('db_updating', '0', UTC_TIMESTAMP(3)),
  ('app_latest_version', '', UTC_TIMESTAMP(3)),
  ('app_installer_file', '', UTC_TIMESTAMP(3)),
  ('app_installer_sha256', '', UTC_TIMESTAMP(3));

-- =====================================================================
--  cal_user_rev 전원 시딩 (§3.1): 구조 생성 직후 반드시 함께 실행
-- =====================================================================
-- 왜 '전원'인가(부분 시딩 금지):
--   - 상시 문장(아래 ODKU)이 행을 만들어 주긴 한다. 하지만 그 경우 직렬화 지점이
--     '이미 있는 행의 UPDATE' 가 아니라 '중복키 삽입 경합' 이 되어, §3.1 이 전제한 락 획득
--     순서가 사용자마다 달라진다. 같은 사용자가 두 자리(PC 2대)에서 동시에 첫 쓰기를 하는
--     상황이 바로 이 설계가 막으려던 케이스다.
--     ★ 2026-08-24 부터 이유가 하나 더 늘었다: **번호 발급(H-1)이 이 락에 기대고 있다.**
--       행이 없어 (1) 이 삽입 경합이 되면 MAX()+1 두 개가 같은 값을 읽을 창이 생긴다.
--       즉 전원 시딩은 이제 '동시성 설계의 전제' 이자 '번호 유일성의 전제' 다.
--   - 아래 릴리스 게이트('누락 0')가 배포 검증의 유일한 수단인데, 일부만 시딩하면 그 게이트가
--     통과 여부를 판정할 기준을 잃는다.
--   - is_active=0(휴직·퇴사 처리) 사용자도 빼지 말 것. 빼면 복직 시 조용히 누락 상태가 된다.
--   - INSERT IGNORE 인 이유: 재실행 가능해야 하고(신규 입사자 추가 후 다시 돌림), 이미 rev 가 올라간
--     사용자의 값을 0 으로 되돌리면 안 되기 때문. 기각된 것은 'INSERT IGNORE 후 FOR UPDATE' 조합이지
--     INSERT IGNORE 자체가 아니다.
INSERT IGNORE INTO cal_user_rev (user_id, rev)
SELECT user_id, 0 FROM app_user;

-- 릴리스 게이트. 아래 쿼리 결과가 반드시 0 이어야 배포 완료다(0 이 아니면 시딩을 다시 돌릴 것):
--   SELECT COUNT(*) FROM app_user u
--     LEFT JOIN cal_user_rev r ON r.user_id = u.user_id
--    WHERE r.user_id IS NULL;
--
-- 참고. 앱의 상시 문장(모든 쓰기 트랜잭션의 첫 문장. 이 파일에서 실행하지 않는다):
--   INSERT INTO cal_user_rev (user_id, rev) VALUES (?, 1)
--     ON DUPLICATE KEY UPDATE rev = rev + 1;
--   시딩값 0 과 상시 시작값 1 의 차이는 무해하다(신규 행이 1로 생성될 뿐).
--   ★ 이 문장 뒤에 오는 것이 계약 H-1 의 번호 발급이다. 순서를 바꾸지 말 것.

-- =====================================================================
--  14~15. 과제 캘린더(공용 트랙) 두 표: 구조 번호 16 (2026-10-22, docs/PROJECT-CALENDAR-PLAN.md §4)
-- =====================================================================
-- 공식 과제마다 공용 캘린더를 둔다. 개인 캘린더(cal_entry, cal_category)와 **별도 데이터**다.
--   개인 표에 가짜 소유자나 user_id=0 을 넣지 않는다. 공용 일정을 개인 일정으로 옮기는 길은 명시적 복사 하나다.
--   복사는 한 번 찍어 두는 사본이다(대응표 없음). 복사본은 평범한 개인 일정이 되고 원본과 어느 쪽으로도 이어지지 않는다.
-- ★ 외래키가 가리키는 기본키는 번호다(project.id, event_id. docs/CODE-TABLE-IDS.md). 웹과 호스트 사이는
--   projectUid, eventUid 로 주고받고 호스트(ProjectCalendarDb)가 번호로 바꾼다.
-- ★ 사람은 **이름 글자로만** 남긴다(사용자 FK 없음). 직원 퇴사, 휴지통 영구 삭제와 엮이지 않는다.
-- ★ 시각은 모두 UTC DATETIME(3). 앱이 UTC 로 계산해 명시 대입한다(서버 기본값 없음).
-- ★ 글자 상한: 메모만 8,000자, 나머지 글자 칸은 200자. 화면, 호스트(ProjectCalendarDb.Limits), 이 DDL 의 칸 폭이
--   같은 숫자를 쓰고, 어긋나면 tests/project-calendar-host.test.mjs 가 실패한다. 넘으면 자르지 않고 거절한다.
-- ★ 이 두 표의 정의는 이관 조각 db/deploy/migrations/v16-project-calendar.sql 의 CREATE TABLE IF NOT EXISTS 와
--   **글자까지 같다**(작은따옴표만 두 겹). 한쪽만 고치면 시험이 실패한다. 그래서 정의 안에 -- 주석을 두지 않고
--   설명은 COMMENT 로 적는다.
-- ★ 앱 계정 권한(grants-calendar.sql): event 는 SELECT, INSERT, UPDATE(DELETE 없음, 소프트 삭제),
--   change 는 SELECT, INSERT(지우지 않는 기록). 반복 예외일 표(14-2, 구조 20)는 SELECT, INSERT, DELETE.
-- ★ 과제별 감시점 표는 두지 않는다(2026-10-22 저녁 결정, 처음의 cal_project_rev 는 배포 전에 뺐다). 동시 수정은 일정 행의
--   row_version 이, 재시도 중복은 이력의 (project_id, mutation_uid) UNIQUE 가, 과제 영구 삭제와의 경합은 FK RESTRICT 가 막는다.

-- ---------------------------------------------------------------------
--  14. cal_project_event: 과제 일정
-- ---------------------------------------------------------------------
-- 범위 조회 조건: start_date <= @to AND COALESCE(end_date, start_date) >= @from.
-- 종료일과 시각 규칙은 개인 cal_entry 와 같다: 하루 일정은 end_date NULL, 시각은 하루 일정에서만 둘 다 있거나 둘 다 없다.
-- 삭제는 is_deleted = 1(행을 지우지 않는다). 이력이 이 번호를 RESTRICT 로 붙든다.
-- ★ 반복 recur_freq(구조 20, 2026-11-02, docs/PC-RECUR.md): 개인 일정의 반복 폼과 같은 두 값(매주, 매월)이고 끝 날짜, 횟수, 간격은 두지 않는다
--   (폼이 쓰지 않는다. 개인 cal_entry 의 recur_interval, recur_until, recur_count 는 여기 없다). 회차는 화면이 펼친다.
--   반복 일정의 범위 조회는 start_date <= @to 만 본다(끝이 없어 종료일로 거를 수 없다).
--   ★ 이 칸은 v16 조각의 CREATE 에 없다. v20 조각이 memo 뒤에 ALTER 로 더한다(INSTANT). 그래서 v16 조각의 정의는 이 정의에서
--     recur_freq 줄 하나를 뺀 것과 글자까지 같고, v20 조각의 ADD COLUMN 은 이 줄과 같다(tests/project-calendar-host.test.mjs,
--     tests/pc-recur.test.mjs 가 대조한다).
-- ★ 결과 칸 셋 result, result_by_name, result_at(구조 23, 2026-11-19, docs/PC-EVENT-INLINE.md): 메모와 따로인 일정 뒤 결과다. 상태 값은 없다.
--   빈 결과는 NULL 로 둔다(빈 글자를 쓰지 않는다, 호스트가 맞춘다). 적은 사람과 시각은 결과 글이 바뀔 때만 바뀐다.
--   ★ 이 셋도 v16 조각의 CREATE 에 없다. v23 조각이 memo 뒤에 ALTER 로 더한다(INSTANT). 그래서 v16 조각의 정의는 이 정의에서
--     recur_freq 줄과 이 세 줄을 뺀 것과 글자까지 같고, v23 조각의 ADD COLUMN 은 이 세 줄과 같다(tests/pc-event-inline.test.mjs 가 대조한다).
CREATE TABLE cal_project_event (
  event_id         INT UNSIGNED    NOT NULL AUTO_INCREMENT                                      COMMENT '내부 번호. 이력이 가리킨다',
  uid              CHAR(36)        CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL           COMMENT '클라이언트가 만든 안정 id. 생성 재시도의 멱등 키',
  project_id       INT UNSIGNED    NOT NULL                                                     COMMENT '과제 번호(project.id)',
  title            VARCHAR(200)    NOT NULL                                                     COMMENT '제목(앱 상한 200자)',
  start_date       DATE            NOT NULL                                                     COMMENT '시작일',
  end_date         DATE            NULL DEFAULT NULL                                            COMMENT '종료일(포함). 하루 일정은 NULL',
  start_time       TIME            NULL DEFAULT NULL                                            COMMENT '시작 시각. 날짜만 있는 일정은 NULL',
  end_time         TIME            NULL DEFAULT NULL                                            COMMENT '종료 시각. 날짜만 있는 일정은 NULL',
  location         VARCHAR(200)    NOT NULL DEFAULT ''                                          COMMENT '장소(앱 상한 200자)',
  memo             TEXT            NOT NULL                                                     COMMENT '메모(앱 상한 8,000자)',
  result           TEXT            NULL                                                         COMMENT '결과(앱 상한 2,000자). NULL 이면 없음',
  result_by_name   VARCHAR(200)    NOT NULL DEFAULT ''                                          COMMENT '결과를 마지막으로 적은 사람 이름',
  result_at        DATETIME(3)     NULL DEFAULT NULL                                            COMMENT '결과를 마지막으로 적은 시각(UTC)',
  recur_freq       ENUM('weekly','monthly') NULL DEFAULT NULL                                   COMMENT '반복(구조 20). NULL 이면 반복 아님. 끝 없이 반복하고 예외일은 cal_project_event_except',
  row_version      BIGINT UNSIGNED NOT NULL DEFAULT 1                                           COMMENT '낙관적 잠금 판. 저장과 삭제마다 1씩 오른다',
  is_deleted       TINYINT(1)      NOT NULL DEFAULT 0                                           COMMENT '소프트 삭제. 행을 지우지 않는다',
  created_by_name  VARCHAR(200)    NOT NULL                                                     COMMENT '글쓴이 이름(사용자 FK 없음)',
  updated_by_name  VARCHAR(200)    NOT NULL                                                     COMMENT '마지막 수정자 이름',
  created_at       DATETIME(3)     NOT NULL                                                     COMMENT '만든 시각(UTC)',
  updated_at       DATETIME(3)     NOT NULL                                                     COMMENT '마지막 수정 시각(UTC)',
  deleted_at       DATETIME(3)     NULL DEFAULT NULL                                            COMMENT '삭제 시각(UTC)',
  PRIMARY KEY (event_id),
  UNIQUE KEY uq_cal_project_event_uid (uid),
  KEY ix_cal_project_event_range (project_id, is_deleted, start_date, end_date),
  KEY ix_cal_project_event_updated (project_id, updated_at, event_id),
  CONSTRAINT fk_cal_project_event_project FOREIGN KEY (project_id) REFERENCES project(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_cal_project_event_uid     CHECK (uid <> ''),
  CONSTRAINT chk_cal_project_event_title   CHECK (title <> ''),
  CONSTRAINT chk_cal_project_event_enddate CHECK (end_date IS NULL OR end_date > start_date),
  CONSTRAINT chk_cal_project_event_time    CHECK ((start_time IS NULL AND end_time IS NULL)
                                               OR (end_date IS NULL AND start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)),
  CONSTRAINT chk_cal_project_event_deleted CHECK (is_deleted IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='과제 일정(과제 캘린더 공용 트랙). PK=event_id, 웹과의 정체성은 uid. 소프트 삭제, row_version 낙관적 잠금.';

-- ---------------------------------------------------------------------
--  14-2. cal_project_event_except: 과제 반복 일정의 예외일(구조 20, 2026-11-02, docs/PC-RECUR.md)
-- ---------------------------------------------------------------------
-- 반복 일정의 "이 날짜만 삭제" 가 더하는 날짜다. 개인 cal_entry_except 와 같은 결: 자기 번호가 없고 (부모, 날짜) 가 신원이다.
-- ★ 날짜는 실제 회차만 들어간다(호스트 ProjectCalendarDb 가 반복 규칙으로 거른다). 화면은 이 날짜의 회차를 펼치지 않는다.
-- ★ 행은 더하기만 한다. 지우는 길은 반복 종류를 바꾸거나 끈 저장 하나다(날짜가 뜻을 잃는다. 개인 폼의 recurExcept 규칙과 같다).
--   그래서 앱 계정 권한은 SELECT, INSERT, DELETE(grants-calendar.sql, 개인 cal_entry_except 와 같다).
-- ★ 소프트 삭제된 일정의 예외일은 그대로 둔다. FK 가 CASCADE 인 이유는 cal_entry_except 와 같다(부모 없이는 뜻이 없는 값).
--   부모 행은 이력(cal_project_change)이 RESTRICT 로 붙들고 있어 실제로 지워질 일은 거의 없다.
-- ★ PK 의 선두(event_id)가 FK 의 받침 인덱스를 겸한다. 따로 KEY 를 두지 않는다.
-- ★ 이 정의는 이관 조각 db/deploy/migrations/v20-weekly-meeting.sql 의 CREATE TABLE IF NOT EXISTS 와 **글자까지 같다**
--   (작은따옴표만 두 겹). 그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다.
CREATE TABLE cal_project_event_except (
  event_id     INT UNSIGNED    NOT NULL    COMMENT '과제 일정 번호(cal_project_event.event_id)',
  except_date  DATE            NOT NULL    COMMENT '건너뛸 회차 날짜. 실제 회차만(호스트가 거른다)',
  PRIMARY KEY (event_id, except_date),
  CONSTRAINT fk_cal_project_event_except_event FOREIGN KEY (event_id) REFERENCES cal_project_event (event_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='과제 반복 일정의 예외일(이 날짜만 삭제). PK=(event_id,except_date). 부모 삭제 시 CASCADE';

-- ---------------------------------------------------------------------
--  14-3. cal_project_event_member: 과제 일정 참여자(구조 23, 2026-11-19, docs/PC-EVENT-INLINE.md)
-- ---------------------------------------------------------------------
-- 과제 일정 하나에 참여한 사람들이다. 그 과제의 참여자 명단(cal_category source='db')에서만 더한다(호스트 ProjectCalendarDb 가 거른다).
-- ★ 자기 번호가 없고 (일정, 사람) 이 신원이다. 순서는 저장하지 않는다(화면이 과제 명단 순서로 정렬한다).
-- ★ 일정 FK 는 CASCADE(부모 없이는 뜻이 없는 값. 부모 행은 이력이 RESTRICT 로 붙들고 있다). 사람 FK 는 RESTRICT(기존 통일 규칙)이고
--   이 표는 그 사람의 기록이다(ProjectDb.UserRecordTables). 과제에서 나간 사람과 꺼진 계정도 그대로 남아 이름이 보인다.
-- ★ 고치기는 지울 사람 DELETE, 새 사람 INSERT 다(그 일정 행 잠금 안에서). 고칠 칸이 없어 UPDATE 권한이 필요 없다.
-- ★ 이 정의는 이관 조각 db/deploy/migrations/v23-pc-event-inline.sql 의 CREATE TABLE IF NOT EXISTS 와 **글자까지 같다**
--   (작은따옴표만 두 겹). 그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다.
-- ★ 앱 계정 권한(grants-calendar.sql): SELECT, INSERT, DELETE.
CREATE TABLE cal_project_event_member (
  event_id  INT UNSIGNED      NOT NULL COMMENT '과제 일정(cal_project_event.event_id)',
  user_id   SMALLINT UNSIGNED NOT NULL COMMENT '참여자(app_user.user_id)',
  added_at  DATETIME(3)       NOT NULL COMMENT '넣은 시각(UTC)',
  PRIMARY KEY (event_id, user_id),
  KEY ix_cal_project_event_member_user (user_id),
  CONSTRAINT fk_cal_project_event_member_event FOREIGN KEY (event_id) REFERENCES cal_project_event (event_id) ON DELETE CASCADE  ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_project_event_member_user  FOREIGN KEY (user_id)  REFERENCES app_user (user_id)           ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='과제 일정 참여자. PK=(event_id,user_id). 순서는 저장하지 않는다(화면이 과제 명단 순서로 정렬)';

-- ---------------------------------------------------------------------
--  15. cal_project_change: 과제 일정 변경 이력(지우지 않는 기록)
-- ---------------------------------------------------------------------
-- 한 저장의 여러 필드 변경은 한 행이다. before_json, after_json 에는 **바뀐 필드만** 담는다
--   (create 는 after 만, delete 는 before 만). 바뀐 것이 없는 저장은 행을 만들지 않는다.
-- (project_id, mutation_uid) UNIQUE 가 응답 유실 뒤 재시도의 멱등 키다.
CREATE TABLE cal_project_change (
  change_no       BIGINT UNSIGNED NOT NULL AUTO_INCREMENT                                       COMMENT '안정 정렬과 커서',
  project_id      INT UNSIGNED    NOT NULL                                                      COMMENT '과제 번호(project.id)',
  event_id        INT UNSIGNED    NOT NULL                                                      COMMENT '과제 일정 번호(cal_project_event.event_id)',
  mutation_uid    CHAR(36)        CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL            COMMENT '재시도 멱등 키. 과제 안에서 UNIQUE',
  action          VARCHAR(8)      CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL            COMMENT 'create, update, delete',
  actor_name      VARCHAR(200)    NOT NULL                                                      COMMENT '바꾼 사람 이름',
  title_snapshot  VARCHAR(200)    NOT NULL                                                      COMMENT '그때의 제목(삭제 뒤에도 보인다)',
  before_json     JSON            NULL                                                          COMMENT '바뀐 필드의 앞 값. create 는 NULL',
  after_json      JSON            NULL                                                          COMMENT '바뀐 필드의 뒤 값. delete 는 NULL',
  changed_at      DATETIME(3)     NOT NULL                                                      COMMENT '바꾼 시각(UTC)',
  PRIMARY KEY (change_no),
  UNIQUE KEY uq_cal_project_change_mutation (project_id, mutation_uid),
  KEY ix_cal_project_change_project (project_id, changed_at, change_no),
  KEY ix_cal_project_change_event (event_id, changed_at, change_no),
  CONSTRAINT fk_cal_project_change_project FOREIGN KEY (project_id) REFERENCES project(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_cal_project_change_event FOREIGN KEY (event_id) REFERENCES cal_project_event(event_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_cal_project_change_mutation CHECK (mutation_uid <> ''),
  CONSTRAINT chk_cal_project_change_action   CHECK (action IN ('create','update','delete'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='과제 일정 변경 이력(지우지 않는 기록). 한 저장의 바뀐 필드만 한 행. 바뀐 것이 없으면 행이 없다.';

-- ---------------------------------------------------------------------
--  15-2. cal_project_watch: 과제 탭 보기만 목록(구조 21, 2026-11-04, docs/PC-WATCH.md)
-- ---------------------------------------------------------------------
-- 활성 사용자 누구나 모든 공식 과제의 과제 캘린더를 읽기 전용으로 본다. 어떤 과제를 보는지는 계정에 저장한다(다른 PC 에서도 이어진다).
-- ★ 보기만 과제는 내 과제(cal_category)가 아니다. 근태, 보고, 취합, 개인 달력 필터, 일정 입력 창의 과제 목록에 들어가지 않는다.
--   쓰기 판정(ProjectCalendarDb.EligibleSql)은 이 표를 보지 않는다. 이 표는 읽기 목록 하나만 만든다.
-- ★ PK 는 숫자 둘(user_id, project_id). 이 표를 가리키는 표가 없어 자기 번호를 두지 않는다(cal_project_event_except, cal_user_pref 와 같은 결).
-- ★ 넣기는 평범한 INSERT ... SELECT 다(IGNORE 와 ON DUPLICATE KEY UPDATE 금지: 위 323행 규칙). 1062 는 이미 보는 중(멱등 성공),
--   1452 와 0행은 과제가 사라지거나 숨겨짐. 빼기는 DELETE 한 줄이고 고칠 칸이 없어 UPDATE 권한이 필요 없다.
-- ★ 과제 FK 는 CASCADE(휴지통의 공식 과제 영구 삭제를 보는 줄이 막지 않는다). 사람 FK 는 RESTRICT(기존 통일 규칙)라
--   퇴사자 영구 삭제 때 휴지통이 이 사람의 보는 줄을 먼저 지운다(ProjectDb 의 부속 표. 기록이 아니라 화면 설정이라 UserRecordTables 에는 없다).
-- ★ 상한 50개는 넣을 때만 앱이 센다(두 PC 동시 넣기의 경합은 받아들인다).
-- ★ 이 정의는 이관 조각 db/deploy/migrations/v21-project-watch.sql 의 CREATE TABLE IF NOT EXISTS 와 **글자까지 같다**
--   (작은따옴표만 두 겹). 그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다.
-- ★ 앱 계정 권한(grants-calendar.sql): SELECT, INSERT, DELETE.
CREATE TABLE cal_project_watch (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT '보는 사람(app_user.user_id)',
  project_id  INT UNSIGNED      NOT NULL COMMENT '보는 공식 과제(project.id)',
  added_at    DATETIME(3)       NOT NULL COMMENT '넣은 시각(UTC)',
  PRIMARY KEY (user_id, project_id),
  KEY ix_cal_project_watch_project (project_id),
  CONSTRAINT fk_cal_project_watch_user    FOREIGN KEY (user_id)    REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_project_watch_project FOREIGN KEY (project_id) REFERENCES project (id)       ON DELETE CASCADE  ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='과제 탭 관심 과제 목록. 내 과제(cal_category)가 아니다. 근태, 보고, 필터 과제 목록에 들어가지 않는다';

-- =====================================================================
--  16. project_schedule_image: 과제별 개발 일정 그림(구조 번호 17, 2026-10-22, docs/MONTHLY-REPORT-PLAN.md §6)
-- =====================================================================
-- 월간보고 양식의 '개발 일정' 칸에 넣는 그림이다(제안서나 계획서의 간트 차트를 잘라 만든 것). **사람마다 따로** 둔다
--   (사용자 결정 2026-10-23): 그림마다 주인(user_id)이 하나고, 주인만 자기 그림을 보고 넣고 지우고 순서를 바꾼다.
--   DOCX 에도 저장하는 사람의 그림만 들어간다. 같은 과제를 쓰는 다른 사람의 그림은 보이지 않는다(관리자 검사 없음).
-- ★ 이름이 cal_ 로 시작하지 않지만 이 파일에 둔다. project(schema-structure.sql)와 app_user(회사 01-schema-users.sql)를
--   둘 다 FK 로 가리키는데, 새 서버 구축 순서(setup-taskcalendar.ps1: structure, users, calendar)에서 두 부모가 모두 있는
--   파일은 여기 하나다. init-calendar.ps1 의 명부와 허용 목록에 이 이름 하나를 따로 적어 두었다.
-- ★ project 를 지우면(휴지통 영구 삭제) 그림도 함께 지워진다(CASCADE). 주인은 RESTRICT 다: 그림이 있는 계정은
--   '기록이 있는 계정'이라 휴지통에서 지우지 않고 퇴사(숨김)로만 둔다(ProjectDb.UserRecordTables 에 '표.열' 로 들어 있다).
--   지우려면 그 사람의 기록(그림 포함)을 먼저 지운다.
-- ★ seq 는 주인의 그 과제 안 순서(1부터)다. UNIQUE (user_id, project_id, seq). 앱이 사람마다 과제당 5장까지 받고(같은 그림은
--   같은 사람, 같은 과제 안에서만 거절), 지우면 1..n 으로 다시 매긴다. 순서를 바꾸는 동안 잠깐 101 이상을 쓰므로
--   (UNIQUE 를 피해 두 번에 나눠 옮긴다) CHECK 는 1 이상만 본다. 과제 FK 는 UNIQUE 의 맨 앞 열이 아니라 따로 색인을 둔다.
-- ★ 바이트는 MEDIUMBLOB(16MB 한도), 앱은 장당 5MB 로 막는다. 덤프는 mysqldump --hex-blob(backup-taskmgr.ps1).
-- ★ 이 정의는 이관 조각 db/deploy/migrations/v17-monthly-report.sql 의 CREATE TABLE IF NOT EXISTS 와 **글자까지 같다**
--   (작은따옴표만 두 겹). 그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다.
-- ★ 앱 계정 권한(grants-calendar.sql): SELECT, INSERT, UPDATE, DELETE(실제 행 삭제, 휴지통 없음).
CREATE TABLE project_schedule_image (
  id           INT UNSIGNED      NOT NULL AUTO_INCREMENT                                    COMMENT '그림 번호',
  user_id      SMALLINT UNSIGNED NOT NULL                                                   COMMENT '그림 주인(app_user.user_id). 이 사람만 보고 고치며 이 사람 문서에만 들어간다',
  project_id   INT UNSIGNED      NOT NULL                                                   COMMENT '과제 번호(project.id)',
  seq          TINYINT UNSIGNED  NOT NULL                                                   COMMENT '주인의 그 과제 안 순서(1부터)',
  mime         VARCHAR(20)       CHARACTER SET ascii COLLATE ascii_bin NOT NULL             COMMENT 'image/png 또는 image/jpeg',
  bytes        MEDIUMBLOB        NOT NULL                                                   COMMENT '그림 원본(앱 상한 5MB)',
  width_px     SMALLINT UNSIGNED NOT NULL                                                   COMMENT '가로 화소',
  height_px    SMALLINT UNSIGNED NOT NULL                                                   COMMENT '세로 화소',
  sha256       CHAR(64)          CHARACTER SET ascii COLLATE ascii_bin NOT NULL             COMMENT '바이트의 SHA-256(소문자 16진수). PC 사본 확인용',
  uploaded_at  DATETIME(3)       NOT NULL                                                   COMMENT '등록 시각(UTC)',
  PRIMARY KEY (id),
  UNIQUE KEY uq_project_schedule_image_seq (user_id, project_id, seq),
  KEY ix_project_schedule_image_project (project_id),
  CONSTRAINT fk_project_schedule_image_user FOREIGN KEY (user_id) REFERENCES app_user(user_id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_project_schedule_image_project FOREIGN KEY (project_id) REFERENCES project(id)
    ON UPDATE RESTRICT ON DELETE CASCADE,
  CONSTRAINT chk_project_schedule_image_mime CHECK (mime IN ('image/png','image/jpeg')),
  CONSTRAINT chk_project_schedule_image_seq  CHECK (seq >= 1),
  CONSTRAINT chk_project_schedule_image_size CHECK (width_px >= 1 AND height_px >= 1),
  CONSTRAINT chk_project_schedule_image_sha  CHECK (sha256 REGEXP '^[0-9a-f]{64}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='사람별 과제 개발 일정 그림(월간보고). 주인만 보고 고친다. 과제 삭제 때 함께 지워진다. 주인은 RESTRICT. 앱이 사람마다 과제당 5장, 장당 5MB 로 막는다.';

-- =====================================================================
--  17. 알림 종: 구조 번호 25 (2026-12-04, docs/NOTIFY-BELL.md §5)
-- =====================================================================
-- 과제 일정 참여자 알림(넣음, 뺌, 바뀜, 지움)과 관리자 전체 메시지를 담는다. 표는 둘이다.
--   cal_notice       알림 사건 하나. 넣기, 빼기, 지움, 전체 메시지는 사건 하나에 받음 여러 행이다.
--                    바뀜(pe_changed)만 받는 사람마다 사건 한 행이다(안 읽은 줄에 다음 변경을 합치려고, NOTIFY-BELL §4).
--   cal_notice_recv  사람별 받음과 읽음. 읽음은 자기 user_id 조건으로만 바꾼다.
-- ★ 종류(kind)와 대상 종류(target_type)는 글자 열이고 값이 정해진 코드라 utf8mb4_bin 이다(위 공통 규칙). ENUM 이면 종류를 더할 때마다 구조가 바뀐다. 허용 값은 호스트 NoticeKinds 한 곳이다.
-- ★ 대상(일정)과 과제에는 FK 를 걸지 않는다. 일정이 지워지거나 과제가 사라져도 알림은 남고 화면은 detail 의 snap 으로 그린다.
-- ★ 사람 FK 는 둘 다 RESTRICT(기존 통일 규칙)다. 그 사람의 기록으로 세는 것은 cal_notice.actor_user_id 하나다(ProjectDb.UserRecordTables).
--   받음(cal_notice_recv)은 부속 표라, 휴지통에서 계정을 영구 삭제할 때 그 사람의 받음 줄을 먼저 지운다(키 WHERE).
-- ★ 고치는 길은 둘뿐이다(호스트 NoticeDb). 읽음(read_at), 그리고 안 읽은 변경 알림 합치기(detail, actor_user_id, actor_extra,
--   updated_at 과 받음의 created_at). 합친 값이 모두 원래대로 돌아오면 그 사건 행을 지운다(키 칸 WHERE, 받음은 CASCADE).
--   지움(pe_deleted)이 오면 그 일정의 안 읽은 변경 알림 행을 같은 방법으로 지운다.
-- ★ 보관: 저절로 지우지 않는다. 화면은 받은 지 90일 안만 읽는다(정리는 나중에 관리 화면 작업).
--   사용자는 내 목록에서 자기 받음 줄을 지울 수 있다(호스트 noticeDelete, noticeDeleteAll, user_id 조건). 사건 행은 남는다(2026-12-09).
-- ★ 이 두 정의는 이관 조각 db/deploy/migrations/v25-notice.sql 의 CREATE TABLE IF NOT EXISTS 와 **글자까지 같다**
--   (작은따옴표만 두 겹). 그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다.
-- ★ 앱 계정 권한(grants-calendar.sql): 두 표 모두 SELECT, INSERT, UPDATE, DELETE.

-- ---------------------------------------------------------------------
--  17-1. cal_notice: 알림 사건
-- ---------------------------------------------------------------------
-- detail 은 JSON 글이다(v 1, NOTIFY-BELL §2.2). 일정 알림은 snap(그때 일정 모습), 변경은 changes(처음 값과 최신 값)와 hist(최대 20),
--   전체 메시지는 body. 값은 서버가 만든 표시 글자다. 합친 기록이 길어질 수 있어 MEDIUMTEXT 다.
CREATE TABLE cal_notice (
  notice_id      BIGINT UNSIGNED   NOT NULL AUTO_INCREMENT COMMENT '알림 사건 번호',
  kind           VARCHAR(20)       CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'pe_added, pe_removed, pe_changed, pe_deleted, broadcast. 정본은 호스트 NoticeKinds',
  actor_user_id  SMALLINT UNSIGNED NOT NULL COMMENT '일으킨 사람(app_user.user_id). 전체 메시지는 보낸 관리자',
  target_type    VARCHAR(20)       CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'pevent(과제 일정) 또는 broadcast',
  target_id      INT UNSIGNED      NOT NULL COMMENT '과제 일정 event_id. 전체 메시지는 0',
  occ_date       DATE              NULL DEFAULT NULL COMMENT '반복 일정 회차 날짜. 회차가 아니면 NULL',
  project_id     INT UNSIGNED      NULL DEFAULT NULL COMMENT '과제 번호(project.id). FK 없음(과제가 지워져도 알림은 남는다)',
  title_snap     VARCHAR(200)      NOT NULL DEFAULT '' COMMENT '그때의 일정 제목 또는 전체 메시지 제목',
  detail         MEDIUMTEXT        NOT NULL COMMENT 'JSON(v 1). 일정 알림은 snap, 변경은 changes 와 hist, 전체 메시지는 body',
  actor_extra    SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '합친 변경 알림의 다른 고친 사람 수(외 n명)',
  created_at     DATETIME(3)       NOT NULL COMMENT '만든 시각(UTC)',
  updated_at     DATETIME(3)       NOT NULL COMMENT '고친 시각(UTC). 안 읽은 변경 알림을 합칠 때만 바뀐다',
  PRIMARY KEY (notice_id),
  KEY ix_cal_notice_target (target_type, target_id),
  KEY ix_cal_notice_kind (kind, notice_id),
  KEY ix_cal_notice_actor (actor_user_id),
  CONSTRAINT fk_cal_notice_actor FOREIGN KEY (actor_user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='알림 사건(docs/NOTIFY-BELL.md). 변경 알림은 받는 사람마다 한 행이고 안 읽은 줄에 합친다. 대상에는 FK 를 걸지 않는다';

-- ---------------------------------------------------------------------
--  17-2. cal_notice_recv: 사람별 받음과 읽음
-- ---------------------------------------------------------------------
-- PK (user_id, notice_id) 가 같은 사건이 같은 사람에게 두 번 생기지 않게 막는다.
-- 목록은 ix_cal_notice_recv_list(받은 시각 내림차순, 30건씩), 안 읽은 수는 ix_cal_notice_recv_unread(100 에서 멈춘다)로 읽는다.
CREATE TABLE cal_notice_recv (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT '받는 사람(app_user.user_id)',
  notice_id   BIGINT UNSIGNED   NOT NULL COMMENT '알림 사건(cal_notice.notice_id)',
  read_at     DATETIME(3)       NULL DEFAULT NULL COMMENT '읽은 시각(UTC). NULL 이면 안 읽음',
  created_at  DATETIME(3)       NOT NULL COMMENT '받은 시각(UTC). 변경 알림을 합칠 때 올린다. 목록 순서와 90일 판정에 쓴다',
  PRIMARY KEY (user_id, notice_id),
  KEY ix_cal_notice_recv_list (user_id, created_at, notice_id),
  KEY ix_cal_notice_recv_unread (user_id, read_at, created_at),
  KEY ix_cal_notice_recv_notice (notice_id),
  CONSTRAINT fk_cal_notice_recv_notice FOREIGN KEY (notice_id) REFERENCES cal_notice (notice_id) ON DELETE CASCADE  ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_notice_recv_user   FOREIGN KEY (user_id)   REFERENCES app_user (user_id)     ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='사람별 받음과 읽음. PK=(user_id,notice_id). 알림 사건이 지워지면 함께 지워진다(CASCADE)';

-- =====================================================================
--  18. 휴가 계산기: 구조 번호 27 (2026-12-10, docs/LEAVE-CALC.md)
-- =====================================================================
-- 사람마다 해(1월부터 12월)의 휴가를 센다. 표는 셋이다.
--   cal_leave_kind  휴가 종류(연차 1일 8시간, 반차 0.5일 4시간). 데이터라서 반반차 같은 새 종류는 INSERT 한 줄이다(아래 18-1 끝, docs/LEAVE-CALC.md 3.1).
--   cal_leave_year  그해 전체 휴가 일수(본인이 적는다). 행이 없는 해는 앱 기본값 12일(호스트 LeaveRules.DefaultTotal, 웹 LEAVE_DEFAULT_DAYS).
--   cal_leave_day   휴가 기록. 사람과 날짜마다 한 줄(종류, 메모, 출처). 쓴 일수는 저장하지 않고 읽을 때 그해 줄의 종류 일수를 더한다.
-- ★ 한 방향이다. 일간 보고를 저장하는 트랜잭션이 그날 [휴가] 시간이 종류의 hours 와 꼭 같으면 그날 줄을 넣거나 바꾼다(출처 1 근태,
--   widget/LeaveReportHook.cs). 계산기는 보고를 읽지 않는다. 계산기에서 넣거나 고친 줄은 출처 2 직접이다.
-- ★ 사람 FK 는 RESTRICT(기존 통일 규칙)다. cal_leave_year 와 cal_leave_day 는 그 사람의 기록으로 센다(ProjectDb.UserRecordTables).
--   종류 FK 도 RESTRICT 다. 쓰던 종류는 지우지 않고 is_active 를 0 으로 둔다(옛 줄은 이름이 그대로 보인다).
-- ★ 앱이 고치는 길(호스트 LeaveDb): 전체 일수 넣기와 바꾸기(INSERT ... ON DUPLICATE KEY UPDATE, 키 칸), 날짜 줄 넣기와 바꾸기(같은 꼴),
--   날짜 줄 지우기(DELETE ... WHERE user_id AND leave_date, 키 칸). 종류 표는 읽기만 한다. 전체 일수 행은 지우지 않는다.
-- ★ 이 세 정의와 종류 두 줄은 이관 조각 db/deploy/migrations/v27-leave.sql 의 것과 **글자까지 같다**
--   (작은따옴표만 두 겹). 그래서 정의 안에 -- 주석을 두지 않고 설명은 COMMENT 로 적는다.
-- ★ 앱 계정 권한(grants-calendar.sql): cal_leave_kind SELECT. cal_leave_year SELECT, INSERT, UPDATE. cal_leave_day SELECT, INSERT, UPDATE, DELETE.

-- ---------------------------------------------------------------------
--  18-1. cal_leave_kind: 휴가 종류
-- ---------------------------------------------------------------------
-- 일간 보고 [휴가] 시간은 쓰는 종류(is_active 1) 가운데 hours 가 꼭 같은 것으로 넣는다(같은 시간이 둘이면 sort_order 가 작은 것).
CREATE TABLE cal_leave_kind (
  kind_code   TINYINT UNSIGNED  NOT NULL COMMENT '휴가 종류 번호(1 연차, 2 반차, 더하는 종류는 3 부터)',
  name        VARCHAR(20)       NOT NULL COMMENT '화면 이름(종류 단추, 목록 꼬리표)',
  days        DECIMAL(3,2)      NOT NULL COMMENT '하루에 쓰는 휴가 일수(연차 1, 반차 0.5)',
  hours       DECIMAL(4,2)      NOT NULL COMMENT '일간 보고 [휴가] 시간이 이 값과 같으면 이 종류로 넣는다(연차 8, 반차 4)',
  sort_order  SMALLINT UNSIGNED NOT NULL COMMENT '단추 순서(작은 것이 앞)',
  is_active   TINYINT UNSIGNED  NOT NULL DEFAULT 1 COMMENT '1 쓴다, 0 안 쓴다(옛 줄에만 남는다)',
  PRIMARY KEY (kind_code),
  UNIQUE KEY uq_cal_leave_kind_name (name),
  CONSTRAINT chk_cal_leave_kind_days CHECK (days > 0 AND days <= 1),
  CONSTRAINT chk_cal_leave_kind_hours CHECK (hours > 0 AND hours <= 24),
  CONSTRAINT chk_cal_leave_kind_active CHECK (is_active IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='휴가 종류(docs/LEAVE-CALC.md). 새 종류는 INSERT 한 줄. 앱은 읽기만 한다';

-- 처음 두 종류. 이미 있으면 그대로 둔다(다시 돌려도 같다). 반반차를 더하려면 이 꼴로 한 줄을 넣는다(docs/LEAVE-CALC.md 3.1):
--   INSERT INTO cal_leave_kind (kind_code, name, days, hours, sort_order, is_active) VALUES (3, '반반차', 0.25, 2.00, 30, 1);
INSERT INTO cal_leave_kind (kind_code, name, days, hours, sort_order, is_active) VALUES
  (1, '연차', 1.00, 8.00, 10, 1),
  (2, '반차', 0.50, 4.00, 20, 1)
  ON DUPLICATE KEY UPDATE kind_code = kind_code;

-- ---------------------------------------------------------------------
--  18-2. cal_leave_year: 해마다 전체 휴가 일수
-- ---------------------------------------------------------------------
CREATE TABLE cal_leave_year (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT '사람(app_user.user_id)',
  leave_year  SMALLINT UNSIGNED NOT NULL COMMENT '해(1월부터 12월)',
  total_days  DECIMAL(4,1)      NOT NULL COMMENT '그해 전체 휴가 일수. 본인이 적는다. 0 이상 99.5 이하, 0.5 단위',
  updated_at  DATETIME(3)       NOT NULL COMMENT '고친 시각(UTC)',
  PRIMARY KEY (user_id, leave_year),
  CONSTRAINT fk_cal_leave_year_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_cal_leave_year_total CHECK (total_days >= 0 AND total_days <= 99.5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='사람별 해마다 전체 휴가 일수(docs/LEAVE-CALC.md). 행이 없는 해는 앱 기본값 12일';

-- ---------------------------------------------------------------------
--  18-3. cal_leave_day: 휴가 기록(하루 한 줄)
-- ---------------------------------------------------------------------
-- 그해 목록은 기본 키(user_id, leave_date) 범위로 읽는다. 종류 FK 의 색인은 ix_cal_leave_day_kind 가 맡는다.
CREATE TABLE cal_leave_day (
  user_id     SMALLINT UNSIGNED NOT NULL COMMENT '사람(app_user.user_id)',
  leave_date  DATE              NOT NULL COMMENT '휴가 날짜(하루 한 줄)',
  kind_code   TINYINT UNSIGNED  NOT NULL COMMENT '휴가 종류(cal_leave_kind.kind_code)',
  memo        VARCHAR(60)       NOT NULL DEFAULT '' COMMENT '메모(앱 상한 40자, 빈 값 가능)',
  src         TINYINT UNSIGNED  NOT NULL COMMENT '1 근태(보낸 일간 보고가 넣었다), 2 직접(계산기에서 넣거나 고쳤다)',
  created_at  DATETIME(3)       NOT NULL COMMENT '넣은 시각(UTC)',
  updated_at  DATETIME(3)       NOT NULL COMMENT '고친 시각(UTC)',
  PRIMARY KEY (user_id, leave_date),
  KEY ix_cal_leave_day_kind (kind_code),
  CONSTRAINT fk_cal_leave_day_user FOREIGN KEY (user_id) REFERENCES app_user (user_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT fk_cal_leave_day_kind FOREIGN KEY (kind_code) REFERENCES cal_leave_kind (kind_code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT chk_cal_leave_day_src CHECK (src IN (1, 2))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='사람별 휴가 기록, 하루 한 줄(docs/LEAVE-CALC.md). 쓴 일수는 읽을 때 종류 일수를 더한다';
