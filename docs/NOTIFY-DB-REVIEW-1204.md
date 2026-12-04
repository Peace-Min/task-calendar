# 알림 종 DB 설계 검토(2026-12-04)

검토 대상: docs/NOTIFY-BELL.md 5절, db/deploy/migrations/v25-notice.sql, db/deploy/schema-calendar.sql 17절, widget/NoticeDb.cs, widget/NoticeRules.cs, 호출 자리(widget/ProjectCalendarDb.cs), 계정 영구 삭제(widget/ProjectDb.cs), db/deploy/grants-calendar.sql. 아직 커밋되지 않은 작업 트리를 읽었다. 어떤 DB 에도 붙지 않았으므로 EXPLAIN 은 머리로 돌린 추정이다. 코드로 확인한 것은 파일:줄을 붙였고, 추정은 "추정"이라고 적었다.

## 요약

1. **배포해도 된다.** 표 나누기, 색인, 격리 수준, 이관 조각의 다시 돌리기와 안전 갱신 모드 대응이 모두 맞게 되어 있다. 배포를 막을 결함은 찾지 못했다.
2. **배포 전에 꼭 할 것은 권한 확인 하나다.** 앱 계정이 표 단위 권한이면 grants 두 줄이 없을 때 참여자가 있는 과제 일정 저장이 전부 1142 로 실패한다(알림이 저장과 같은 트랜잭션이라서).
3. **지금 고치면 싼 것 셋**: kind, target_type 을 utf8mb4_bin 으로(저장소 자체 규칙 위반), 변경 합치기 SELECT 의 읽는 순서를 사건 표 쪽으로 고정(교착 여지 차단, 추정), 문서 어긋남 세 군데.
4. 보관(지우지 않음)은 1년은 문제없다. 3년이면 cal_notice 가 DB 에서 가장 큰 표가 될 수 있어, 1년 안에 정리 작업을 만들어 두는 것이 좋다. 분할(파티션)은 FK 때문에 쓸 수 없고 필요도 없다.

## 1. 정규화와 표 나누기

**사건과 받음을 두 표로 나눈 것: 좋음.**
사건 하나를 여러 사람이 받는 다대다라서 두 표가 정석이다. 전체 메시지는 사건 1행에 받음 약 90행(NoticeDb.cs:559-563)이고, 본문을 90번 복사하지 않는다. 읽음 상태는 사람마다 다르므로 받음 표에 있는 것이 맞다(v25-notice.sql:88-101).

**변경 알림만 받는 사람마다 사건 한 행: 좋음(이 규모에서는).**
합치기가 받는 사람마다 다르게 진행되므로(누구는 읽었고 누구는 안 읽음) 합친 상태를 사람별로 둘 곳이 필요하다. 그 상태를 사건 행(detail)에 두고 사건을 사람마다 나눈 것이다(NoticeDb.cs:167-202). 대가는 다음과 같다.
- 참여자 n 명인 일정의 한 번 수정이 사건 n 행을 만든다. snap 과 changes 가 n 번 복사된다. 참여자가 보통 한 자리 수라 감당할 만하다.
- "안 읽은 pe_changed 는 (사람, 일정)마다 하나" 라는 불변식을 DB 제약으로 막을 수 없다(사람은 받음 표에, 일정은 사건 표에 있다). 지금은 같은 일정 저장이 일정 행 FOR UPDATE 로 줄 서기 때문에 지켜진다(ProjectCalendarDb.cs:40-42, 596-599). 코드가 지키는 불변식이라는 점을 기억해 둘 것.

대안과 득실:
- 대안 A, 합친 상태를 받음 행에 두기(cal_notice_recv 에 detail 칸). 사건은 저장 한 번에 1행이 되지만 받음 표가 넓어지고, 사건과 받음의 내용이 갈라져 broadcastList 같은 집계가 어색해진다. 지금 안보다 낫지 않다.
- 대안 B, 사건 표에 받는 사람 칸(recv_user_id, pe_changed 일 때만 값)을 더하기. 합치기 조회가 조인 없이 `(recv_user_id, target_id, kind)` 색인 하나로 끝나고, 불변식을 생성 열과 UNIQUE 로 막을 수도 있다. 칸 하나 늘고 종류에 따라 의미가 달라지는 칸이 생긴다. 지금 꼭 할 일은 아니다.
- 대안 C, 이미 있는 cal_project_change(바뀐 칸만 담는 이력, schema-calendar.sql:1850-1871)를 읽는 시점에 합치기. 저장 중복이 없지만 "표시 글자는 서버가 한 번 만든다"(NOTIFY-BELL.md 2.2)와 맞지 않고 사람별 읽은 지점 표가 따로 필요하다. 이 규모에서 얻는 것이 없다.

## 2. 칸 형과 크기

**BIGINT 와 SMALLINT: 좋음.**
notice_id BIGINT UNSIGNED 는 cal_project_change.change_no 와 같은 선택이다(schema-calendar.sql:1851). INT UNSIGNED(약 42억)로도 충분하지만 받음 PK 와 보조 색인에 4바이트씩 더 붙는 정도라 바꿀 이유가 없다. user_id SMALLINT UNSIGNED 는 app_user.user_id 와 같아야 FK 가 서므로 맞다(cal_project_event_member 도 같다, schema-calendar.sql:1835). target_id INT UNSIGNED 는 cal_project_event.event_id 와 같다(1765).

**detail 을 MEDIUMTEXT 로 둔 것: 좋음, JSON 형은 고려.**
- 크기 근거는 확인했다. hist 는 20개까지(NoticeRules.cs:72)이고 한 칸에 제목 전후(200자씩), 장소 전후(200자씩)가 들어갈 수 있다. JSON 은 한글을 이스케이프하지 않고 쓴다(NoticeRules.cs:81, UnsafeRelaxedJsonEscaping). 한글 3바이트로 한 칸 최대 약 2.4KB, 20칸이면 약 48KB 에 snap 과 changes 가 더해진다. 이모지(4바이트)가 섞이면 TEXT 상한 65,535바이트를 넘을 수 있다. MEDIUMTEXT 가 맞다.
- MySQL JSON 형과 비교: JSON 형은 넣을 때 형식을 검사하고, 이진 저장이라 크기가 비슷하거나 조금 크다. 앱은 detail 을 SQL 안에서 꺼내 쓰지 않고 통째로 쓰고 통째로 읽는다(NoticeDb.cs:196, 317-327). 그래서 JSON 형의 이점은 "깨진 글이 들어가지 않는다" 하나뿐이고, 읽는 쪽은 이미 깨진 detail 을 견딘다(NoticeDb.cs:327). JSON 형은 키 순서를 바꿔 저장하므로 Workbench 에서 사람이 읽을 때 모양이 달라진다는 작은 단점도 있다.
- 다만 같은 파일의 cal_project_change 는 JSON 형이다(schema-calendar.sql:1858-1859). 일관성만 보면 JSON 형이 낫다. 배포 전이라 지금 바꾸면 싸지만, 바꿀 만큼의 이득은 없다고 본다. 판정은 고려(그대로 두어도 된다).

**title_snap VARCHAR(200): 좋음.**
일정 제목 상한(cal_project_event.title VARCHAR(200), schema-calendar.sql:1768), 이력의 title_snapshot(1857)과 같다. 자르기는 문자 단위이고 서로게이트 쌍을 가르지 않는다(NoticeRules.cs:290-301). 전체 메시지 제목도 200자로 막는다(NoticeDb.cs:547).

**DATETIME(3) UTC: 좋음.**
쓰기 연결은 세션 time_zone '+00:00' 이고(ProjectCalendarDb.cs:134-137), 90일 판정도 UtcNow 로 만든다(NoticeDb.cs:260). 다른 표와 같은 관례다. TIMESTAMP 의 2038년 문제도 없다. 밀리초까지 있어 같은 사람의 받음끼리 시각이 겹칠 일이 드물고, 겹쳐도 notice_id 로 순서를 정한다.

**문자셋과 콜레이션: 고칠 것(가벼움).**
- 표 기본값 utf8mb4, utf8mb4_0900_ai_ci 는 다른 표와 같다(v25-notice.sql:81, 99).
- 그러나 kind 와 target_type 은 값 집합이 정해진 글자 열인데 표 기본 ai_ci 를 그대로 물려받는다(v25-notice.sql:65, 67). 같은 정본 파일이 "값 집합이 고정된 문자열 컬럼은 COLLATE utf8mb4_bin 이다(테이블 기본 utf8mb4_0900_ai_ci 상속 금지)" 라고 정해 두었고(schema-calendar.sql:734), 비슷한 칸인 cal_project_change.action 도 _bin 이다(1855). ai_ci 에서는 'PE_CHANGED' 나 전각 글자도 `kind='pe_changed'` 비교를 통과하고, 웹은 글자를 정확히 비교한다.
- 지금은 호스트만 이 칸을 쓰므로 실제 사고 가능성은 낮다. 그래도 아직 데이터가 없는 지금이 가장 싸게 고칠 때다. 두 칸에 `CHARACTER SET utf8mb4 COLLATE utf8mb4_bin` 을 붙이고, 정본과 조각을 글자 일치로 함께 고친다. CHECK 는 걸지 않는다(모르는 종류를 받는 설계, NOTIFY-BELL.md 2.3).

**그 밖의 칸: 좋음.** occ_date DATE NULL, project_id INT UNSIGNED NULL(FK 없음), actor_extra SMALLINT UNSIGNED 모두 쓰임에 맞다.

## 3. 색인

색인 목록(v25-notice.sql:76-79, 93-96). InnoDB 보조 색인 끝에는 PK 가 붙으므로 실제 모양을 괄호로 적었다.
- cal_notice: PK(notice_id), ix_target(target_type, target_id [, notice_id]), ix_kind(kind, notice_id), ix_actor(actor_user_id [, notice_id])
- cal_notice_recv: PK(user_id, notice_id), ix_list(user_id, created_at, notice_id), ix_unread(user_id, read_at, created_at [, notice_id]), ix_notice(notice_id [, user_id])

쿼리마다 추정한 접근 경로:

| 쿼리 | 위치 | 타는 색인(추정) | 판정 |
|---|---|---|---|
| noticeCount 수 | NoticeDb.cs:272-274 | ix_unread 범위(user_id 같음, read_at IS NULL, created_at 이상), 색인만 읽기, 100에서 멈춤 | 좋음 |
| noticeCount top | NoticeDb.cs:281-283 | ix_unread 역방향, LIMIT 1. 끝에 붙은 notice_id 까지 정렬에 쓰여 filesort 없음 | 좋음 |
| noticeList | NoticeDb.cs:374-376, 299-311 | 받음 ix_list 역방향 범위, 31건에서 멈춤. 사건, app_user, project, 일정은 PK 로 한 건씩, 예외일 EXISTS 는 PK | 좋음 |
| noticeList 값 커서 | NoticeDb.cs:375 | `created_at < @ca OR (created_at = @ca AND notice_id < @b)` 를 ix_list 위 범위 둘로 푼다. (created_at DESC, notice_id DESC) 정렬과 정확히 맞다 | 좋음 |
| 옛 커서 찾기 | NoticeDb.cs:366 | 받음 PK 한 건 | 좋음 |
| noticeGet 읽음 + 한 줄 | NoticeDb.cs:403-408 | 받음 PK 한 건, 사건 PK | 좋음 |
| noticeRead | NoticeDb.cs:492-493 | 받음 PK 한 건 | 좋음 |
| noticeReadAll(범위) | NoticeDb.cs:506-507 | ix_unread 범위. 인자가 없으면 그 사람의 안 읽은 줄 전부(90일 밖 포함) | 좋음 |
| broadcastList | NoticeDb.cs:579-584 | ix_kind(kind='broadcast') 역방향. GROUP BY 때문에 임시 표를 쓸 수 있지만 전체 메시지 수가 연 수십 건이라 상관없음. 받음은 ix_notice | 좋음 |
| 활성 사용자 거르기 | NoticeDb.cs:94 | app_user PK IN | 좋음 |
| 지움이 대신하는 변경 줄 찾기 | NoticeDb.cs:149-151 | 아래 합치기와 같은 문제 | 고려 |
| 변경 합치기 찾기 | NoticeDb.cs:173-175 | 둘 중 하나. (가) 사건 ix_target(pevent, 일정)에서 시작해 받음 PK(user_id, notice_id) 한 건씩. (나) 받음 ix_unread(그 사람, 안 읽음)에서 시작해 사건 PK 로 kind, target 을 거름 | 고칠 것(작음) |
| 계정 영구 삭제의 받음 지우기 | ProjectDb.cs:2774 | 받음 PK 앞부분(user_id) | 좋음 |

**변경 합치기의 경로가 정해져 있지 않은 것: 고칠 것(작음).** 두 경로 모두 행 수가 적어 옵티마이저가 통계에 따라 어느 쪽이든 고를 수 있다(추정). (가)면 잠그는 행이 그 일정의 사건 행과 정확한 받음 한 건이라 다른 일정의 저장과 겹치지 않는다. (나)면 그 사람의 안 읽은 받음 행을 훑으며 잠그는데, 다른 일정을 저장하는 트랜잭션이 같은 사람에게 막 넣은 받음 행에 걸릴 수 있다(5절의 교착 시나리오). 고치는 방법은 둘 중 하나다.
- SQL 을 `FROM cal_notice n STRAIGHT_JOIN cal_notice_recv r ...` 로 바꿔 사건 표부터 읽게 고정한다. 코드 두 곳(NoticeDb.cs:149, 173)이다.
- 또는 ix_target 을 (target_type, target_id, kind) 로 넓혀 (가)가 확실히 싸 보이게 한다. 구조 변경이라 정본과 조각을 같이 고쳐야 한다.
앞의 것이 싸다. 고친 뒤 리허설 DB 에서 EXPLAIN 으로 type 이 ref(사건) 다음 eq_ref(받음)인지 한 번 본다.

**빠진 색인: 지금은 없음.** 나중에 정리 작업(6절)을 만들 때 cal_notice 에 시각 색인이 필요할 수 있지만 notice_id 가 만든 순서와 같아 PK 범위로 대신할 수 있다.

**쓸모없는 색인: 없음.** ix_actor 는 FK 받침이고 계정 영구 삭제의 기록 세기에 쓰인다(ProjectDb.cs:2270). ix_notice 는 받음 FK 받침이자 CASCADE 와 broadcastList 에 쓰인다. ix_list 와 ix_unread 는 "전체" 와 "안 읽음" 두 화면을 하나씩 맡아 둘 다 필요하다. ix_list 의 마지막 notice_id 는 InnoDB 가 어차피 붙이는 칸이라 적어도 손해가 없고 뜻이 분명해진다.

**쓰기 부담: 좋음.** 받음 행은 PK 와 보조 색인 셋을 가진다. 읽음은 ix_unread 하나, 합치기의 받은 시각 올리기는 ix_list 와 ix_unread 둘을 고친다. 하루 수백 건 수준이라 신경 쓸 일이 아니다.

**90명 x 60초 조회 부하: 좋음, 연결은 고려.**
- noticeCount 한 번은 연결 열기, 프리앰블, 스냅샷 시작, 신원 조회, 수, top 으로 대략 문장 5개 안팎이다(NoticeDb.cs:268-283, ProjectCalendarDb.cs:426-431). 90명이 60초마다면 초당 1.5회, 문장으로 초당 10개 미만이다. 두 쿼리 모두 한 사람의 색인 범위 몇 행만 읽으므로 데이터가 늘어도 비용이 그대로다.
- 연결 풀을 끄고 있어서(ProjectCalendarDb.cs:123, Pooling = false) 조회마다 새 TCP 연결과 인증을 한다. 하루 약 13만 번 연결이다. MySQL 8.4 에는 가벼운 양이지만, 같은 주기로 도는 다른 조회가 있다면 나중에 한 요청으로 묶는 것을 고려한다. 지금 고칠 일은 아니다.

## 4. 제약

**사람 FK 를 RESTRICT 로, 받음의 사건 FK 를 CASCADE 로: 좋음.**
- 받음은 사건 없이는 뜻이 없으므로 CASCADE 가 맞다(v25-notice.sql:97). 합친 줄을 지울 때 사건 한 행만 지우면 된다(NoticeDb.cs:192).
- 사람 FK RESTRICT 는 저장소의 통일 규칙이다(cal_project_event_member 와 같다, schema-calendar.sql:1839).

**일정과 과제에 FK 를 걸지 않은 것: 좋음.**
일정은 소프트 삭제라 행이 남지만(schema-calendar.sql:1753), 과제 영구 삭제는 실제로 행을 지운다. FK 를 걸면 과제 영구 삭제가 알림에 막히거나(RESTRICT) 알림이 사라진다(CASCADE). 알림은 snap 으로 혼자 그릴 수 있게 설계되어 있으니(NOTIFY-BELL.md 2.2) FK 없는 쪽이 맞다. 목록은 LEFT JOIN 으로 없어진 대상을 target_gone 으로 표시한다(NoticeDb.cs:303-310).

**계정 영구 삭제 흐름과의 정합: 좋음, 단 하나 고려.**
- 받음은 부속 행으로 같은 트랜잭션에서 먼저 지운다(ProjectDb.cs:2774). 일으킨 알림은 기록으로 센다(ProjectDb.cs:2270). 전체 메시지가 모든 사람에게 받음을 쓰므로 받음을 기록으로 세면 아무도 지울 수 없게 된다는 판단이 맞다.
- 고려: 알림을 지우지 않으므로(5.3 보관) 과제 일정을 한 번이라도 고친 사람, 전체 메시지를 보낸 관리자는 영원히 영구 삭제가 막힌다. 실제로는 그런 사람 대부분이 다른 기록(근태, 일정)도 가지고 있어 차이가 작을 것이다(추정). 정리 작업(6절)이 생기면 자연히 풀린다. 이력 표 cal_project_change 는 사람 FK 없이 이름만 둔다는 점(schema-calendar.sql:1856)도 참고로 적는다.
- 지운 사람이 유일한 받는 사람이던 pe_changed 사건 행은 받음 없이 남는다. 해가 없고 정리 작업이 함께 치운다.

**드문 경합 하나(고려, 고칠 필요 없음).** 활성 사용자 거르기는 잠그지 않고 읽는다(NoticeDb.cs:94). 그 사이에 관리자가 그 사람을 끄고 휴지통에서 영구 삭제까지 하면, 휴지통 트랜잭션의 app_user 삭제가 FK 1451 로 실패할 수 있다. 몇 밀리초 창이고 다시 하면 된다.

**문서 어긋남(고칠 것, 글만).** 정본 17절 머리말은 "두 표는 그 사람의 기록이다(ProjectDb.UserRecordTables)" 라고 적는다(schema-calendar.sql:1953). 코드와 NOTIFY-BELL.md 5.2 는 받음을 기록이 아닌 부속 행으로 본다(ProjectDb.cs:2258-2263). 정본 주석을 코드에 맞춘다. 이 줄은 CREATE TABLE 밖 주석이라 글자 일치 시험에 걸리지 않는다(추정, release-sql 시험이 정의 부분만 대조한다고 이해했다).

## 5. 동시성

**일정 저장 트랜잭션 안에서 알림을 쓰는 것: 좋음.**
커밋(CommitWithGateAsync) 바로 앞에서 부른다(ProjectCalendarDb.cs:645-646, 686-687, 790-791, 854-855, 869-870). 알림 없이 저장되는 일이 없다. 대가는 두 가지다.
- 알림 쓰기가 실패하면 저장도 실패한다. 권한(7절)이 빠지면 피해가 크다.
- 트랜잭션이 길어진다. 변경 받는 사람 한 명마다 SELECT FOR UPDATE, 그리고 INSERT 둘 또는 UPDATE 둘이 돌아(NoticeDb.cs:75-76, 167-202) 참여자 n 명이면 왕복 약 3n 번이다. 사내 LAN 에서 30명이어도 수십 밀리초라 문제는 아니다. 그동안 일정 행 잠금과 과제 행 공유 잠금을 쥐고 있다는 점만 기억한다.

**격리 수준: 좋음(확인함).** 쓰기 연결은 READ-COMMITTED, 잠금 대기 5초다(ProjectCalendarDb.cs:134-137). 읽기(noticeCount, noticeList, broadcastList)는 REPEATABLE-READ 한 스냅샷, READ ONLY 다(ProjectCalendarDb.cs:426-431). READ-COMMITTED 라 검색에 갭 잠금이 없어, 빈 범위를 FOR UPDATE 로 읽고 같은 틈에 넣는 고전적인 교착은 생기지 않는다.

**잠금 순서: 좋음.** 과제 행(공유), 일정 행(배타), 그다음 알림이다. 받는 사람 목록은 정렬되어 있어(NoticeRules.cs:151, 163) 같은 경로를 도는 트랜잭션끼리 같은 순서로 잠근다. 한 저장 안의 순서는 넣음, 뺌, 지움, 변경(사람 순)이다(NoticeDb.cs:59-77).

**같은 일정을 두 사람이 동시에 고칠 때: 좋음.** 뒤에 온 쪽은 일정 행 FOR UPDATE 에서 기다리고(최대 5초), 들어오면 row_version 이 달라 충돌로 끝난다(ProjectCalendarDb.cs:663). 알림은 앞선 저장 것 하나만 생긴다. 합치기의 "안 읽은 줄 하나" 불변식도 이 줄 세우기 덕에 지켜진다.

**교착 가능성: 다른 일정 둘, 교차한 참여자(추정, 드묾).** 3절의 합치기 경로가 (나)일 때만 생긴다.
- 일정 A 저장(트랜잭션 1)이 사람 u 를 새 참여자로 넣고(u 의 받음 행 INSERT), 이어서 v 의 변경 줄을 찾으려고 v 의 안 읽은 받음을 훑는다.
- 같은 순간 일정 B 저장(트랜잭션 2)이 v 를 새로 넣고(v 의 받음 행 INSERT), 이어서 u 의 안 읽은 받음을 훑는다.
- 각자 상대가 막 넣은, 아직 커밋되지 않은 받음 행에서 기다리므로 순환이 된다. InnoDB 가 하나를 1213 으로 되돌리고, 앱은 "바쁨" 문구를 보인다(NoticeDb.cs:250 과 같은 처리를 저장 쪽도 한다고 추정). 저장이 통째로 취소되니 사용자는 다시 눌러야 한다.
- 90명 규모에서 두 저장이 밀리초 안에 겹쳐야 하므로 드물다. 그래도 합치기 SELECT 를 사건 표부터 읽게 고정하면(3절) 경로 자체가 사라진다. 그래서 "지금 고칠 것" 에 넣었다.

**읽음과 합치기가 엇갈릴 때(고려).** noticeRead(NoticeDb.cs:492-493)는 번호만으로 읽음 처리한다. 합치기가 그 줄에 새 변경을 더한 직후에 화면이 예전 내용을 보고 읽음을 보내면, 사용자가 보지 못한 변경까지 읽음이 된다. noticeGet 은 같은 트랜잭션에서 최신 내용을 돌려주므로 이 문제가 없고, noticeReadAll 은 받은 시각 커서로 막는다(NoticeDb.cs:506-507). noticeRead 를 실제로 어디서 쓰는지에 따라 무시해도 되는 수준이다. 막으려면 화면이 본 createdAt 을 넘겨 `AND created_at <= @seen` 을 더한다.

**전체 메시지 보내기: 좋음.** READ-COMMITTED 의 INSERT ... SELECT 는 원본 app_user 를 잠그지 않고 읽는다. FK 검사로 받는 사람 app_user 행마다 공유 잠금을 잠깐 잡는데, 일정 저장도 공유 잠금이라 서로 막지 않는다. 관리자의 사용자 수정(배타 잠금)과는 최대 5초 기다릴 수 있다.

## 6. 증가와 보관

가정(추정, 실측 아님): 활성 89명, 근무일 연 250일, 전체 메시지 월 4건, 알림을 만드는 과제 일정 저장 하루 20건(적게)에서 100건(많게), 한 저장의 받는 사람 평균 3명, detail 평균 0.5KB(적게)에서 2KB(많게, hist 가 긴 변경 줄).

| 기간 | 사건 행 | 받음 행 | cal_notice 데이터 |
|---|---|---|---|
| 1년 | 약 1만~6만 | 약 2만~8만 | 약 5MB~120MB |
| 3년 | 약 3만~18만 | 약 6만~24만 | 약 15MB~360MB |

- 전체 메시지 몫은 연 48건, 받음 약 4,300행으로 작다. 행 수의 대부분은 일정 알림이다.
- 받음 행은 색인 넷을 다 쳐도 한 행에 수백 바이트라, 24만 행이어도 수십 MB 다.
- 조회 성능은 늘어난 행 수와 무관하다. 모든 화면 쿼리가 한 사람의 색인 범위를 90일로 자른다(3절).
- 정본에 적힌 2026년 DB 크기 기록이 34MB 수준이라(schema-calendar.sql:359), 많게 잡은 경우 1~2년 안에 cal_notice 가 가장 큰 표가 되고 Workbench 백업(DB-RELEASE-OPS.md:110)이 그만큼 느려진다.

**정리 작업이 필요한 때(고려, 다음 판 이후).** 배포 뒤 1년, 또는 cal_notice 가 100MB 를 넘을 때 중 이른 쪽. 방식은 다음과 같이 권한다.
- 기준은 사건의 updated_at 이 1년 넘게 지난 것(화면은 90일이라 그 사이는 여유).
- notice_id 가 만든 순서와 같으므로 먼저 `SELECT MAX(notice_id) FROM cal_notice WHERE created_at < @cut` 로 경계를 구하고, `DELETE FROM cal_notice WHERE notice_id <= @x AND updated_at < @cut LIMIT 2000` 을 0행이 될 때까지 되풀이한다. 키 칸 WHERE 라 안전 갱신 모드도 통과하고, 받음은 CASCADE 로 함께 지워진다.
- 앱 안의 관리 화면 작업이면 한 번에 짧은 트랜잭션 여럿으로 끊는다. 큰 DELETE 한 번은 되돌림 로그를 키운다.
- 정리하면 4절의 "일으킨 사람이 영구 삭제되지 않는 문제" 도 같이 풀린다.

**분할(파티션): 하지 말 것.** InnoDB 파티션 표는 FK 를 가질 수도, FK 대상이 될 수도 없다. 두 표 모두 FK 가 있다. 위 규모에서는 필요도 없다.

## 7. 이관 조각의 안전성

**다시 돌리기: 좋음.** 구조 번호가 24 일 때만 일하고 25 이상이면 건너뛴다(v25-notice.sql:46-55). 표는 IF NOT EXISTS 로 만들고(63, 88), 같은 이름의 다른 모양 표를 잡으려고 열 수, PK 열 수, FK 수와 규칙을 information_schema 로 다시 본다(106-121). 열 수 12와 4는 정의와 맞다. 리허설이 처음 돌리기, 다시 돌리기, 중간 멈춤 셋을 확인했다(rehearse-upgrade-24-25.mjs 머리말 (c), (d), (f)). 검증이 열의 형과 색인까지는 보지 않는 것은 다른 조각과 같은 수준이라 받아들일 만하다.

**안전 갱신 모드: 좋음.** UPDATE 는 끝의 구조 번호 하나이고 PK 칸 k 조건이다(v25-notice.sql:127-128). DELETE 는 없다. 리허설이 `sql_safe_updates = 1` 로 돌렸다(rehearse-upgrade-24-25.mjs 머리말 (b)).

**메타데이터 잠금(고려).** app_user 를 가리키는 FK 를 가진 표를 만들 때 MySQL 8 은 부모 app_user 에도 메타데이터 잠금을 건다. 배포 중에 app_user 를 읽는 열린 트랜잭션(닫히기 전에 시작한 위젯의 읽기, 운영자의 다른 Workbench 탭)이 있으면 CREATE 가 기다린다. release SQL 이 맨 위에서 lock_wait_timeout 을 건다고 적혀 있어(v25-notice.sql:42) 무한정 멈추지는 않는다. 멈추면 다시 돌리면 이어진다.

**표 단위 권한일 때 실패 지점: 고칠 것(절차, 코드 아님).**
- (1) 운영자가 release SQL 을 표 단위 권한만 가진 계정으로 돌리면 2단계 CREATE TABLE 에서 1142 로 멈춘다. 그 전에 닫기(db_updating = 1)가 끝났으므로 모든 위젯이 기다린다. CREATE 권한만 있고 app_user 에 대한 REFERENCES 권한이 없어도 FK 줄에서 같은 1142 가 난다. 복구는 DDL 권한이 있는 계정으로 같은 파일을 다시 돌리는 것이고, 이어서 끝난다.
- (2) 구조는 올라갔는데 앱 계정에 cal_notice, cal_notice_recv 권한이 없으면 피해가 더 크다. 참여자가 있는 과제 일정의 저장, 수정, 삭제가 전부 실패한다(알림이 같은 트랜잭션). 참여자가 없거나 알림 대상이 없는 저장은 NoticeApplyAsync 가 일찍 돌아가 성공한다(NoticeDb.cs:46). 그 밖에 60초마다 noticeCount 가 실패하고, 휴지통 영구 삭제가 받음 DELETE 에서 실패한다(ProjectDb.cs:2774). 1142 는 auth 로 분류되어(DbErrors.cs:35) 사용자에게는 권한이나 연결 문제처럼 보인다.
- 그래서 배포 전에 `SHOW GRANTS FOR 'taskmgr_app'@'%'` 를 반드시 보고, 스키마 단위가 아니면 grants-calendar.sql:216-217 두 줄을 root 로 먼저 준다(NOTIFY-BELL.md 5.3 에 이미 적혀 있다). 이 확인을 RELEASE QA 문서의 필수 항목으로 올릴 것. v22 때처럼 읽기만 하는 사전 점검 SQL 을 함께 주면 더 좋다(DB-RELEASE-OPS.md:109 방식).
- 스키마 이름 표기가 문서마다 다르다. 조각 머리말은 "taskcalendar 전체 권한"(v25-notice.sql:28), NOTIFY-BELL.md 5.3 은 "taskmgr.*", grants 파일은 `taskmgr.<표>`(grants-calendar.sql:216), 운영 문서는 `taskcalendar.*`(DB-RELEASE-OPS.md:28)다. grants 파일의 표기는 이번 작업 전부터 있던 관례다. 운영자가 SHOW GRANTS 결과를 볼 때 "실제 스키마 이름 전체 권한인가" 를 보라고 한 문장으로 통일해 두면 헷갈리지 않는다.

**롤백 방법: 좋음(앞으로만 고친다).** 운영 규칙이 "되돌리기는 항상 더 높은 번호로 고쳐 올린다" 이다(DB-RELEASE-OPS.md:91). 이 조각은 새 표 둘만 더하므로 기존 데이터를 건드리지 않는다. 구조 번호 정확 일치 관문 때문에 구조 24 앱은 25 DB 에 붙지 못하므로, 표를 지우고 번호를 24 로 내리는 되돌리기는 옛 Setup 재배포까지 필요해 실익이 없다. 문제가 나면 권한 부여(위 (2)) 또는 다음 패치 판으로 고친다. 굳이 손으로 되돌려야 한다면 닫은 상태에서 `DROP TABLE cal_notice_recv; DROP TABLE cal_notice;` 와 `UPDATE cal_schema_meta SET v='24' WHERE k='db_structure_version' AND v='25';` 이고, 받은 알림은 사라진다. 이 절차는 문서로만 두고 배포 묶음에 넣지 않는다.

## 8. 그 밖에

**지금 고칠 것(배포 전, 싸다).**
- kind, target_type 을 utf8mb4_bin 으로(2절). 정본과 조각을 글자 일치로 함께, 리허설 한 번 더.
- 합치기와 지움 대신하기의 SELECT 를 사건 표부터 읽게 고정(3절, 5절). STRAIGHT_JOIN 두 곳.
- 문서 셋: 정본 17절 머리말의 "두 표는 그 사람의 기록"(schema-calendar.sql:1953)을 코드에 맞게, NOTIFY-BELL.md 5.1 의 detail 형 "TEXT" 를 MEDIUMTEXT 로(정의는 v25-notice.sql:72), 권한 확인 문장의 스키마 이름 통일(7절).
- 배포 QA 에 앱 계정 권한 확인을 필수 항목으로(7절).

**다음 판에 해도 되는 것.**
- 정리 작업(6절)과 그때 필요하면 시각 색인.
- noticeRead 에 본 시각 조건(5절).
- 받는 사람이 많은 일정의 변경 알림을 사람마다 왕복하지 않고 묶어 쓰기(5절). 지금 규모에서는 효과가 작다.
- noticeCount 를 다른 주기 조회와 한 연결로 묶기(3절).

**잘 된 점(유지할 것).**
- 값 커서를 (받은 시각, 번호) 두 값으로 받아 합쳐져 위로 올라간 줄이 있어도 쪽 넘김이 끊기지 않는다(NoticeDb.cs:351-353, 375).
- 모두 읽음이 화면이 본 지점까지만 읽음으로 한다(NoticeDb.cs:506-507).
- 수 세기를 100에서 멈춘다(NoticeDb.cs:273-274). 배지가 9+ 라 그 이상은 낭비다.
- 조각에 GRANT 가 없고, 멈출 때 없는 표 이름으로 이유를 드러내는 기존 수법을 그대로 따랐다.

## 표: 지금 고칠 것, 다음 판, 하지 말 것

| 구분 | 항목 | 근거 |
|---|---|---|
| 지금 고칠 것 | 배포 전 앱 계정 권한 확인을 QA 필수 항목으로, 표 단위면 grants 두 줄을 root 로 먼저 | 7절, grants-calendar.sql:216-217 |
| 지금 고칠 것 | kind, target_type 을 utf8mb4_bin 으로(정본과 조각 함께, 리허설 다시) | 2절, schema-calendar.sql:734, v25-notice.sql:65, 67 |
| 지금 고칠 것 | 합치기와 지움 대신하기 SELECT 에 STRAIGHT_JOIN(사건 표 먼저), 리허설 DB 에서 EXPLAIN 확인 | 3절, 5절, NoticeDb.cs:149, 173 |
| 지금 고칠 것 | 문서 어긋남 셋(정본 17절 머리말, NOTIFY-BELL 5.1 의 TEXT, 스키마 이름) | 4절, 7절 |
| 다음 판 | 1년 지난 알림 정리 작업(notice_id 경계, LIMIT 끊어 지우기, CASCADE) | 6절 |
| 다음 판 | noticeRead 에 본 받은 시각 조건 | 5절 |
| 다음 판 | 변경 알림 묶어 쓰기, noticeCount 연결 묶기 | 3절, 5절 |
| 하지 말 것 | 파티션(FK 와 함께 쓸 수 없고 규모상 필요 없음) | 6절 |
| 하지 말 것 | 일정, 과제에 FK 걸기(과제 영구 삭제와 충돌, snap 설계와 어긋남) | 4절 |
| 하지 말 것 | kind 를 ENUM 이나 CHECK 로 묶기(모르는 종류를 견디는 설계, 종류 추가마다 구조 변경) | 2절, NOTIFY-BELL.md 2.3 |
| 하지 말 것 | 받음 행을 사람의 기록(UserRecordTables)으로 세기 | 4절, ProjectDb.cs:2258-2263 |
| 하지 말 것 | 25 에서 24 로 내리는 되돌리기 SQL 을 배포 묶음에 넣기 | 7절, DB-RELEASE-OPS.md:91 |
