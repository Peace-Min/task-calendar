# 과제 일정 바로 고치기, 결과, 참여자 (PC-EVENT-INLINE)

상태: 기획(2026-11-19). 근거 줄 번호는 daca889(feat/db-app) 기준. 브랜치 feat/pc-event-inline.
출처: 11/18 검토 회의 요청 4번(결과 남기기)과 사용자 결정(2026-11-19). 5번(알림)은 이번 범위 밖이고, 이번에 저장하는 참여자가 그때 받는 사람이 된다.
시안: `docs/prototypes/pc-result.html`(바로 고치기, 결과), `docs/prototypes/pc-people-c.html`(참여자). `pc-people.html` 은 비교했던 A~D 안이다(C 로 정함).

## 1. 왜

- 회의 요구의 핵심은 **결과 칸이 아니라 수정 창을 거치지 않고 바로 고치기**다. 지금은 메모 한 줄을 고치려면 상세 창, [수정], 수정 창(과제, 제목, 날짜, 시간, 반복, 장소, 메모), 메모 칸 찾기, [저장]을 거친다.
- 일정 뒤에 있었던 일(결과, 이슈)을 메모와 따로 남기고 나중에 검색으로 찾는다. 성공, 실패 같은 상태 값은 회의에서 미뤘다.
- 사용자들이 메모에 "참여자: 김아무개, 민아무개" 처럼 적고 있다. 사람을 칸으로 저장해 두면 5번 알림이 그 위에 얹힌다.

## 2. 정한 것

| # | 정한 것 |
|---|---|
| D1 | 과제 일정 **상세 창**에서 메모, 결과, 참여자를 그 자리에서 고친다. 수정 창은 열지 않는다. |
| D2 | 새 칸 **"결과"**(메모와 따로). 일정 뒤 결과와 있었던 일. 상태 값 없음. |
| D3 | 새 칸 **"참여자"**. 이 과제의 참여자 명단(과제 탭 n명 명단과 같은 사람)에서만 고른다. |
| D4 | 저장 방식: 메모와 결과는 머리의 [저장](Ctrl+Enter), [취소](Esc). 참여자는 고르기 창을 닫을 때 한 번 저장(사용자 확인 "오키"). |
| D5 | 안내 글(placeholder)과 "없음" 같은 빈 상태 글을 두지 않는다. 내가 쓴 글처럼 읽힌다. 개인 일정 입력 창 메모(`#qaMemo`, 3664)와 과제 일정 수정 창 메모(`#pcfMemo`, 5221)의 안내 글도 뺀다. |
| D6 | 과제에서 나간 사람이 예전 일정의 참여자로 남으면 **문구 없이 흐리게**만 구분한다(4.4). |
| D7 | 결과와 참여자는 등록 창과 수정 창에도 같은 칸으로 둔다(한 곳에서 다 고치고 싶을 때). |
| D8 | 반복 일정은 일정 하나에 결과 하나, 참여자 한 벌(회차별 아님). |
| D9 | 개인 일정에 등록(복사)은 지금처럼 제목, 날짜, 시간, 장소, 메모만 복사한다. 결과와 참여자는 복사하지 않는다(개인 일정에 칸이 없다). |
| D10 | 과제 일정 검색(projectCalendarSearch)에 결과 글도 넣는다(제목, 장소, 메모, 결과). |

## 3. 상세 창 화면 규칙

### 3.1 순서
과제 이름, 제목, 날짜/반복/시간/장소/글쓴이/마지막 수정(지금 그대로), 그 아래 **참여자, 메모, 결과** 세 칸. 각 칸은 머리 줄(칸 이름, 오른쪽 연필 아이콘)과 몸으로 되어 있다. 아래 단추 줄(삭제, 개인 일정에 등록, 수정, 닫기)은 지금 그대로.

### 3.2 0px 규칙(사용자가 가장 민감하게 본 것)
- **보기와 고치기가 같은 상자**다. 몸은 `margin:0 -8px; padding:3px 7px; border:1px solid transparent; font-size:14px; line-height:1.65; min-height:32px`. 고칠 때는 textarea 가 같은 값을 쓰고 테두리 색과 바깥 1px 그림자만 들어온다. 글자 위치, 칸 폭, 칸 높이, 아래 칸 위치가 0px 차이(시안에서 잼).
- 머리 줄 높이 고정(31px, padding-bottom 4px, align-items center). 연필(26px)과 [취소][저장](26px)이 바뀌어도 머리 줄이 그대로다. [취소][저장]은 아래 새 줄이 아니라 머리의 연필 자리에 나온다.
- 입력 칸 높이는 글에 맞춰 늘고 준다(scrollHeight, 최대 180px 뒤 칸 안 스크롤). 처음 높이는 보기 상태와 같다.
- 참여자 칸은 **늘 한 줄(높이 32px)**. 들어가는 만큼 칩, 남은 사람은 `+n` 칩. 고르는 동안 사람이 늘어도 칸 높이가 그대로라 고르기 창과 아래 메모가 움직이지 않는다.

### 3.3 메모, 결과(글 칸)
- 열기: 몸(글)을 누르거나 머리의 연필. 마우스를 올리면 몸 바탕이 `--hover-bg` 로 바뀐다. 키보드는 몸에 tabindex 0, Enter 나 Space.
- 비어 있으면 몸은 글 없이 32px 빈 자리. 안내 글, "없음", "메모 없음" 없음(지금의 `pcd-memo none` "메모 없음" 도 뺀다).
- 한 번에 한 칸만 연다. 하나를 고치는 동안 다른 칸의 연필은 흐리고(disabled) 몸은 눌리지 않는다. 참여자 고르기 창이 열려 있는 동안도 같다.
- [저장]/Ctrl+Enter: 그 칸만 보낸다(5.2). 값이 그대로면 보내지 않고 닫는다. 앞뒤 공백은 지금 메모 저장과 같은 규칙.
- [취소]/Esc: 고친 글을 버리고 닫는다. 확인 창 없음. 창(상세 창)을 닫아도 버린다.
- 저장 중에는 [저장]을 흐리게 하고 다시 누르지 못하게 한다. 실패하면 칸을 연 채 두고(글 보존) 지금 상세 창의 오류 띠 방식으로 알린다.
- 결과 머리 오른쪽(연필 왼쪽)에 마지막으로 적은 사람과 시각(`김연구, 11월 19일 17:42`, 메타 글씨). 결과가 비면 안 보인다. 메모는 지금처럼 일정의 "마지막 수정" 줄이 맡는다.
- 상한: 메모 8000자(지금), 결과 2000자(새 Limits.Result). maxlength 로 막는다.
- 링크: 보기 상태의 메모, 결과는 지금 메모처럼 linkifyHtml.

### 3.4 참여자 칸
- 몸은 이름 칩만(× 없음). 칩 순서는 **명단 순서**(소속 순서, 소속 안은 관리자가 정한 순서). 고른 순서가 아니다(고를 때마다 앞 칩이 바뀌지 않게).
- 칩 최대 폭 약 9em, 넘치면 말줄임. 칩과 `+n`, 몸에 마우스를 올리면 title 로 전체 이름.
- 머리에 사람 수(`3명`, 메타 글씨). 0명이면 없음.
- 열기: 몸을 누르거나 연필. 몸에 테두리 색이 들어오고 몸 **바로 아래**에 고르기 창(위에 덮임, 아래를 밀지 않음). 아래 자리가 모자라면 위로 연다.

### 3.5 참여자 고르기 창
- **과제 탭 참여자 명단 창(`#pcMembersModal`, `.pcm-*`)과 같은 모양**을 재사용한다: 찾기 칸(명단 창과 같은 안내 글 "이름, 소속, 직급으로 찾기", 이름, 소속, 직급으로 좁힘), 소속별 작은 머리(`.pcm-grp`), 줄마다 이름, 나 표시(`.pcm-me`), 오른쪽 직급(`.pcm-title`).
- 더하는 것은 둘뿐: 줄 앞 체크, 찾기 칸 아래 [전체 선택] [전체 해제](글자 단추, 오른쪽 끝에 `n명 고름`). 명단 창 위 안내 문장(.pcm-sub)은 넣지 않는다. 트리, 경로, 조직 전원 체크 없음.
- 명단은 열 때마다 서버에서 읽는다(지금 명단 창과 같은 projectCalendarMembers). 읽는 중, 실패(다시 시도)는 명단 창 처리 그대로.
- [전체 선택]/[전체 해제]는 지금 보이는(찾기로 걸러진) 사람에게만. [전체 선택]은 4.4 의 흐린 사람을 다시 넣지 않는다.
- 줄 아무 데나 누르면 체크가 바뀌고 칸의 칩이 바로 바뀐다. 창은 닫히지 않는다.
- 닫기: Esc, 바깥 누르기, 연필 다시 누르기. 닫을 때 열 때와 다르면 한 번 저장(5.2). 저장 실패면 칩을 열 때 상태로 되돌리고 오류를 알린다.
- 한글 입력: 찾기 칸에 칠 때는 찾기 칸을 다시 그리지 않는다(목록만). 조합 중(isComposing, keyCode 229)의 키는 처리하지 않는다.
- 너비: 참여자 몸과 같은 폭(상세 창 폭). 목록 최대 높이 300px.

### 3.6 과제에서 나간 사람(D6)
- 고르기 창 목록 = **과제 참여자 명단 ∪ 이 일정의 지금 참여자**. 명단에 없는 사람만 흐리게(이름, 직급 `--faint-text`, 이름 굵기 보통) 그린다. 그 사람은 원래 소속 묶음의 원래 자리(명단 순서 규칙)에 나온다. 소속을 모르면 맨 끝 묶음.
- 칸의 칩도 흐린 칩(`background:#f0f1f4; color:var(--faint-text)` 계열, 테마 토큰으로).
- 문구 없음. 체크를 풀고 닫으면 저장되어 다음부터 목록에 없다. 창이 열려 있는 동안은 풀어도 줄이 남는다(열 때 정한 목록).
- 계정이 꺼진 사람(퇴사)도 같은 경로다.

### 3.7 권한
- 쓰기 = 지금 [수정]을 누를 수 있는 사람(writable: 내 과제이고 숨기지 않음). 관심 과제, 숨긴 과제는 연필이 없고 몸도 눌리지 않는다(읽기만). 참여자 칩과 결과는 보인다.

### 3.8 등록 창과 수정 창(D7)
- 메모 아래에 결과 칸(textarea, 2000자), 그 아래 참여자 칸(같은 한 줄 칩 + 같은 고르기 창, 과제를 고르기 전에는 흐리게, 과제를 바꾸면 그 과제 명단 기준으로 비운다). 등록 창의 저장 단추가 함께 보낸다(지금 projectCalendarSave 에 필드를 더함).
- 수정 창에서 결과나 참여자를 고치면 결과 메타(적은 사람, 시각)는 결과 글이 바뀐 경우에만 갱신한다.

## 4. DB(구조 23, 이관 조각 v23)

### 4.1 cal_project_event 에 칸 셋
```
result         TEXT          NULL                 COMMENT '결과(앱 상한 2,000자). NULL 이면 없음'
result_by_name VARCHAR(200)  NOT NULL DEFAULT ''  COMMENT '결과를 마지막으로 적은 사람 이름'
result_at      DATETIME(3)   NULL DEFAULT NULL    COMMENT '결과를 마지막으로 적은 시각(UTC)'
```
위치는 memo 다음. 빈 결과는 NULL 로 저장한다(빈 문자열 금지, 호스트가 맞춤).

### 4.2 새 표 cal_project_event_member
```
event_id  INT UNSIGNED      NOT NULL  COMMENT '과제 일정(cal_project_event.event_id)'
user_id   SMALLINT UNSIGNED NOT NULL  COMMENT '참여자(app_user.user_id)'
added_at  DATETIME(3)       NOT NULL  COMMENT '넣은 시각(UTC)'
PRIMARY KEY (event_id, user_id), KEY ix_..._user (user_id)
FK event_id → cal_project_event(event_id) ON DELETE CASCADE ON UPDATE RESTRICT
FK user_id  → app_user(user_id)           ON DELETE RESTRICT ON UPDATE RESTRICT
```
- 순서는 저장하지 않는다(보일 때 명단 순서로 정렬).
- 정본 `db/deploy/schema-calendar.sql` 에 표와 칸을 더하고 DROP 목록(자식 먼저: cal_project_event_member 는 cal_project_event 보다 앞)도 고친다. 권한 정본 `grants-calendar.sql` 에 SELECT, INSERT, DELETE.

### 4.3 이관 조각 `db/deploy/migrations/v23-pc-event-inline.sql`
- v21(새 표), v20/v22(ADD COLUMN) 조각의 틀과 규칙 그대로: from=22 to=23, 22 이면 올리고 23 이상이면 건너뜀, 닫힌 상태 확인, PREPARE/EXECUTE, 멈춤은 없는 표 SELECT(1146), 변수 @go @skip @g @s @m_ 만, 권한문 없음, DELETE 없음, UPDATE 는 끝 구조 번호 하나(키 칸 WHERE, 1175 회피).
- ADD COLUMN 은 칸이 없을 때만(information_schema 로 보고 고름, 다시 돌려도 안전). 표는 IF NOT EXISTS. 끝에서 칸 셋과 표 모양(열 수, PK 열 수, FK 둘과 규칙)을 information_schema 로 검증.
- 옮길 데이터 없음. 메모의 "참여자:" 글은 옮기지 않는다(동명이인, 표기 차이로 틀리기 쉽다).
- `DbGate.AppStructureVersion` 23. 구조 번호 정확 일치 규칙(메모리: 10/21 확정) 그대로.

## 5. 호스트(widget/ProjectCalendarDb.cs, MainWindow.xaml.cs)

### 5.1 읽기
- LoadAsync 등 일정 행을 돌려주는 곳(EventCols 와 행 변환)에 `result`, `resultBy`, `resultAt` 와 `members: [{ loginId, name, title, unitName?, inProject }]` 를 싣는다. members 는 **cal_project_event_member 에서 app_user 로 바로 이어** 이름을 얻는다(과제 명단과 엮지 않는다. 나간 사람, 꺼진 계정도 이름이 나와야 한다). inProject 는 그 과제 명단(MembersAsync 와 같은 기준)에 있는지.
- 한 번에 여러 일정을 읽을 때 사람 목록은 IN 으로 한 번에 모은다(일정마다 따로 묻지 않는다).
- 웹이 보내는 사람 값은 loginId 다(다른 명령과 같음). 호스트가 user_id 로 바꾼다.

### 5.2 새 명령 `projectCalendarPatch`
- 요청: `{ projectUid, eventUid, field: 'memo'|'result'|'members', expected, value, mutationUid }`.
  - memo, result: expected = 칸을 열 때의 글, value = 새 글.
  - members: expected = 열 때의 loginId 배열, value = 새 loginId 배열.
- 판정과 잠금은 지금 저장(projectCalendarSave)과 같다: BeginSharedWriteAsync(신원, 내 과제, 쓰기 가능, 과제 행 FOR SHARE), 일정 행 FOR UPDATE, 멱등(같은 mutationUid 이력이 있으면 그 결과), CommitWithGateAsync.
- **칸 단위 충돌**: row_version 이 아니라 그 칸의 지금 값을 expected 와 비교한다. 다르면 conflict(MsgConflict)와 최신 행. 다른 칸이 그사이 바뀐 것은 충돌이 아니다.
- 성공하면: 그 칸만 바꾸고 `row_version + 1`, `updated_by_name`, `updated_at` 갱신(수정 창이 들고 있던 판은 낡게 되어 수정 창 저장은 지금 규칙대로 충돌한다). result 는 `result_by_name`, `result_at` 도. members 는 지운 사람 DELETE, 새 사람 INSERT(이 일정 행 잠금 안에서).
- members 검증: 새로 **더하는** 사람은 이 과제 명단에 있어야 한다(없으면 invalid). 이미 있던 사람(나간 사람)을 남기는 것은 허용. 모르는 loginId 는 invalid.
- 이력(cal_project_change): action 'update', before_json/after_json 에 바뀐 칸만(`result`, `memo`, `members` 는 이름 배열). 최근 변경 목록이 "결과", "참여자" 를 칸 이름으로 보이게 웹도 고친다.
- 상한 넘으면 자르지 않고 invalid.
- `Commands` 배열, 웹 `PCAL_CMDS`, MainWindow 스위치, 허용 목록(메인 창만)에 더한다. 명령 수 주석 고침.

### 5.3 저장(projectCalendarSave)
- 등록과 수정 요청에 `result`, `members` 를 더한다. 수정은 지금처럼 row_version 으로 전체 충돌. 결과 메타는 결과 글이 바뀔 때만. members 검증은 5.2 와 같다.

### 5.4 검색(projectCalendarSearch)
- LIKE 대상에 result 를 더한다(ESCAPE '!' 규칙 그대로). 회신 줄에 무엇으로 맞았는지 표시하는 칸이 있으면 결과도.

## 6. 웹(task-calendar-prototype.html)

- pcRenderDetail(26241): 메모 블록을 3장 규칙의 세 칸으로 바꾼다. 상태는 PCAL.detailEdit(열린 칸, 초안, 저장 중) 같은 한 곳에 둔다. 상세 창 Esc 처리: 칸이 열려 있으면 그 칸 취소가 먼저, 고르기 창이 열려 있으면 닫기(저장)가 먼저, 그다음 상세 창 닫기.
- 상세 창이 다시 그려질 때(다른 사람 변경을 읽어 와서 pcRenderDetail 이 다시 불릴 때) 열린 칸의 초안을 잃지 않는다.
- 참여자 고르기 창: 명단 창의 목록 그리기(소속 묶음, 정렬)를 함수로 빼서 명단 창과 고르기 창이 같이 쓴다(새로 그리지 않는다, 메모리 "Reuse existing UI").
- pcOpenForm/저장: 결과 칸, 참여자 칸 더하기(3.8). `#pcfMemo`, `#qaMemo` 의 placeholder 삭제.
- 최근 변경 목록의 칸 이름에 결과, 참여자.
- 아이콘: 연필은 ICON 에 `pencil` 로 더한다(앱 선 굵기 규칙, svgIc).
- 다크 테마와 다른 테마에서 흐린 칩, 칸 테두리 색이 토큰으로 맞는지.

## 7. 시험

- 웹(새 파일 `tests/pc-event-inline.test.mjs` 와 기존 고침):
  - 보기와 고치기 0px: 글 칸 열기 전후 글자 위치, 칸 폭/높이, 아래 칸 위치(jsdom 은 크기를 못 재므로 CSS 규칙 대조, 실위젯에서 잰다).
  - 한 칸만 열림, 다른 칸 연필 disabled.
  - 저장 요청 모양(field, expected, value), 값이 같으면 안 보냄, 취소는 안 보냄, 실패면 초안 보존.
  - 참여자: 칩 명단 순서, +n, 고르기 창 목록(명단 ∪ 지금 참여자, 나간 사람 흐림), 전체 선택이 나간 사람 제외, 닫을 때 한 번 저장, 바뀌지 않으면 안 보냄.
  - 관심 과제 읽기만: 연필 없음, 몸 안 눌림.
  - placeholder 두 개 없음, "메모 없음" 글 없음.
- 호스트(`tests/project-calendar-host.test.mjs` 등): 명령 목록, 칸 상한, 패치 충돌(칸 단위), members 검증, 이력 모양, 검색에 result.
- DB: release SQL 조각 시험(`tests/release-sql.test.mjs`)에 v23, 정본 DDL 과 조각 정의 글자 대조, 구조 번호 23(version-gate 시험).
- 실DB 루프: `tests/loop-project-calendar.mjs` 에 바로 고치기(메모, 결과), 참여자 넣고 빼기, 두 계정 칸 단위 충돌, 나간 사람 흐림 시나리오를 더한다(루프 안에서 만든 일정만 쓰고 지운다).

## 8. QA

- 관련 시험 → 실위젯(CDP): 0px 측정(글 칸 넷 경우, 참여자 칸 0/2/9명과 긴 이름), 고르기 창 위치 고정, 한글 입력, 키보드만으로 끝까지, 관심 과제 → 실DB 이관(개발 DB 에 v23 조각 적용, 다시 돌리기 안전) → 실DB 루프 run-loops 전체 → 전체 strict.
- 배포 산출물(Setup, release SQL)은 이 작업에서 만들지 않는다(버전 갱신 때).

## 9. 위키

- `docs/wiki/과제-캘린더.md`: 상세 창 바로 고치기, 결과, 참여자, 검색에 결과. CHANGELOG.

## 10. QA 결과(2026-11-20)

- 게이트: projectCalendarPatch 는 칸 단위 비교(메모, 결과는 글자, 참여자는 login_id 집합), 저장과 같은 판정과 잠금 순서(과제 행 FOR SHARE, 일정 행 FOR UPDATE), 멱등, 바뀐 것이 없으면 아무것도 쓰지 않음, 이력은 바뀐 칸만. 기획과 맞다.
- 개발 뒤 보완: 수정 창과 등록 창의 닫기 확인이 참여자 변경도 잡는다(숨은 칸 #pcfPplIds). 표 명부 문서(db/CALENDAR-TABLE-DESIGN.md) 구조 23.
- 실DB 이관: 개발 DB(구조 22)를 복사한 시험 DB 에서 v23 조각을 돌렸다. 열린 DB 에서는 1146 으로 멈춤, 닫고 돌리면 23 으로 오르고 칸 셋이 memo 바로 뒤(result, result_by_name, result_at, 형과 NULL 과 기본값이 정본대로), 참여자 표의 키와 FK 둘이 정본과 같다. 한 번 더 돌리면 "이미 23 이상이다. 건너뛴다". 시험 DB 는 지웠다.
- 실DB 루프 run-loops 37개 모두 통과. loop-project-calendar 39/0(P10~P14 포함). 첫 실행에서 관리자 루프 15개가 앞선 판들과 같은 원인(위젯 로그인 잃음)으로 판정 없음, 위젯을 다시 켜 다시 돌려 user-admin 285/0, trash 300/0, org-title 190/0 을 시드 1~5. 결과 dist/rehearsal/loops-20261120-100208.txt.
- 실위젯(CDP, 참여자 10명 중 1명은 명단에 없는 사람을 DB 에 직접 넣어 만든 시험 일정, 끝에 지움):
  - **고친 것**: 참여자가 많을 때 끝의 +n 칩이 500px 로 늘어나 칸 밖으로 잘렸다. 칩 class "more" 가 달력 칸 "+n" 용 전역 `.more{width:100%}` 를 물려받은 탓. class 를 `pcd-more` 로 바꾸고, 칩 폭은 창 열림 애니메이션(mdIn, scale .97)의 영향을 받지 않는 offsetWidth 로 잰다. 시험 결과W⓪ 로 막는다.
  - 고친 뒤: 칩 7개와 +3 이 칸 안(넘침 없음), 칸 높이 32px, 나간 사람은 흐린 칩(class gone)과 고르기 창의 흐린 줄 1개.
  - 결과 칸(빈 칸, 적힌 칸) 열기 전후: 글자 가로 0, 세로 0.09px, 폭 0, 높이 -0.19px, 아래 단추 줄 -0.09px(소수점 반올림, 눈에 안 보임). 저장 뒤 머리에 적은 사람과 시각.
  - 고르기 창: 체크를 여섯 번 바꾸는 동안 창 위치 0px, 칸 높이 32px. Esc 로 닫으면 상세 창은 열린 채.
  - 메모 칸 0px, 결과 Ctrl+Enter 저장, 고르기 창 위치(칸 바로 아래, 칸과 같은 폭)는 루프 P10~P12 가 실위젯에서 잰다.
- 전체 strict(TC_TEST_STRICT=1): 개발 직후 3894 통과, 실패 0, 건너뜀 0. +n 칩 고침 뒤 다시 돌림(아래 커밋 메시지에 수).
- 정한 것(사용자, 2026-11-20): 참여자로 들어간 계정은 휴지통 영구 삭제가 막히고 퇴사(숨김)로만 남는다(UserRecordTables). 참여자를 부속(먼저 지우고 지나감)으로 바꾸는 일은 실제 퇴사자가 나올 때 다시 본다.
