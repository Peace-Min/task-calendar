# 휴가 계산기 (LEAVE-CALC)

2026-12-09 사용자 결정. 0.33.0 에 싣는다(서버 DB 구조 27). 지금 폐쇄망은 0.32.0, 구조 26 이다.
시안: `dist/proto/leave-calc/cases.html`(안 B).

## 1. 무엇을 하나

사람마다 그해(1월부터 12월) 휴가를 몇 일 썼고 몇 일 남았는지 본다.

- 전체 일수는 본인이 계산기에서 적는다. 0 부터 99.5 까지, 0.5 단위.
- 적지 않은 해는 **기본 12일**로 본다(호스트 `LeaveRules.DefaultTotal`, 웹 `LEAVE_DEFAULT_DAYS`). "안 적음" 상태는 화면에 없다. 다른 값을 저장하면 그해 행이 생긴다.
- 쓴 일수는 본인이 보낸 일간 보고에서 저절로 센다. 휴가 1일, 반차 0.5일. 보고할 때 따로 묻지 않는다.
- 근태로 세지 못하는 것(경조사 같은 예외)은 직접 보정 줄로 "사용"에 더하거나 뺀다.
- 작년에서 넘어온 날(이월)은 보정 줄이 아니라 그해 **전체**를 고쳐 적는다(12 에 2일 이월이면 14).

## 2. 화면

### 2.1 단추

- 메인 창 상단바의 "내 과제" 단추 바로 뒤에 **"휴가 2.5/12"** 꼴의 단추(사용/전체, 올해).
- 읽기 전에는 "휴가"만 보인다.
- 단추 폭은 숫자와 상관없이 110px 로 고정이다(가장 긴 꼴 "휴가 99.5/99.5" 가 들어가는 폭). 수가 바뀌어도 이웃 단추가 밀리지 않는다.
- 창이 599px 이하이거나 1030-1164px 이면 단추는 ⋯ 메뉴의 "휴가 2.5/12" 항목으로 들어간다(상단바가 한 줄 더 늘지 않게). 누르면 같은 단추를 누른 것과 같고, 계산기는 ⋯ 단추 아래에 뜬다.
- 메인 창에만 있다. 열람 프레임, 다른 사람 일정 창, 관리 창, 근태 창, 브라우저 단독에서는 단추와 ⋯ 항목을 지운다(`lvInit`).

### 2.2 계산기(팝오버)

단추를 누르면 단추 아래(오른쪽 끝 맞춤)에 뜬다. 다른 사람 일정 고르기와 같은 틀(`.pk-pop`, `popHeadEl`)이고 표는 전체 메시지 목록 표(`.bc-tbl`)를 쓴다.

- 머리줄 "휴가 계산기"와 닫기 ×. 바깥을 누르거나 Esc 로도 닫힌다.
- 해 바꾸기 ‹ 2027 ›(2000 부터 2100 까지). 열 때는 올해.
- 상자 셋: **전체**(고칠 수 있는 칸. 바꾸고 칸을 떠나거나 Enter 로 저장), **사용**, **남음**(전체 빼기 사용).
- 표: 날짜 | 종류 | 일수 | 출처. 최근 날짜가 위. 같은 날은 근태 줄이 먼저, 보정은 나중에 넣은 것이 위.
  - 근태 줄: 종류 "휴가" 또는 "반차", 출처 "근태". 읽기만 한다.
  - 직접 보정 줄: 종류 칸에 내용(비었으면 "직접 보정"), 일수는 부호를 붙인다(+2, -1), 출처 "직접"과 ✕.
- 표 아래 "+ 직접 보정"을 누르면 표 맨 위에 입력 줄이 생긴다: 날짜(올해를 보고 있으면 오늘, 아니면 그해 1월 1일), 내용(40자까지, 비워도 된다), 일수, [넣기]. Enter 나 [넣기]로 넣고, 넣은 뒤 입력 줄은 비워져 이어 넣을 수 있다.
- 확인 창은 없다. ✕ 도 바로 지운다.
- 틀린 값은 토스트로 알리고 보내지 않는다. 전체 칸은 원래 값으로 되돌린다.
- 편집 잠금(서버 연결 끊김, 저장 안 됨, 버전 관문)일 때는 쓰기를 보내지 않는다(`guardEdit`, 평소 잠금 토스트).

### 2.3 다시 읽기

- 켤 때(부팅 주입 `__applyState`)와 계정이 바뀔 때(`applyUser`). 계정이 바뀌면 앞 사람 수를 지우고 닫는다.
- 팝오버를 열 때와 해를 바꿀 때.
- 일간 보고를 보낸 뒤(`__reportDailySaved`). 그날이 올해면 단추를, 열린 해면 표를 다시 읽는다.
- 쓰기 셋의 회신은 그해의 새 상태라 따로 다시 읽지 않는다.

## 3. DB(구조 27)

이관 조각 `db/deploy/migrations/v27-leave.sql`(26 에서 27). 정본 `db/deploy/schema-calendar.sql` 18절과 글자까지 같다.

### 3.1 `cal_leave_year`(해마다 전체 일수)

| 칸 | 형 | 뜻 |
|---|---|---|
| user_id | SMALLINT UNSIGNED | 사람(app_user, RESTRICT) |
| leave_year | SMALLINT UNSIGNED | 해 |
| total_days | DECIMAL(4,1) | 전체 일수. CHECK 0 이상 99.5 이하 |
| updated_at | DATETIME(3) | 고친 시각(UTC) |

기본 키 (user_id, leave_year). 행이 없으면 기본 12. 행을 지우지 않는다.

### 3.2 `cal_leave_adjust`(직접 보정 줄)

| 칸 | 형 | 뜻 |
|---|---|---|
| adj_no | INT UNSIGNED AUTO_INCREMENT | 기본 키 |
| user_id | SMALLINT UNSIGNED | 사람(app_user, RESTRICT) |
| leave_year | SMALLINT UNSIGNED | 해(adj_date 의 해와 같다) |
| adj_date | DATE | 보정 날짜 |
| days | DECIMAL(4,1) | 사용에 더하는 일수. CHECK -30 이상 30 이하, 0 아님 |
| memo | VARCHAR(60) NOT NULL DEFAULT '' | 내용(앱 상한 40자) |
| created_at | DATETIME(3) | 넣은 시각(UTC) |

색인 (user_id, leave_year). 고치지 않고 넣고 지우기만 한다.

### 3.3 쓴 일수는 저장하지 않는다

읽을 때마다 센다.

```
SELECT work_date, status FROM cal_report_daily
 WHERE user_id=@me AND work_date >= @from AND work_date < @to AND status IN ('6','12')
```

- `cal_report_daily`(보낸 일간 보고, PK user_id, work_date)의 `status`(근태 코드, VARCHAR(2) utf8mb4_bin).
- `'6'` 휴가 1일, `'12'` 반차 0.5일. 다른 코드는 세지 않는다.
- 사용 = 근태에서 센 합 + 직접 보정 일수의 합(부호 그대로).

### 3.4 권한(`db/deploy/grants-calendar.sql`)

- `cal_leave_year`: SELECT, INSERT, UPDATE(넣기 또는 바꾸기 `INSERT ... ON DUPLICATE KEY UPDATE`).
- `cal_leave_adjust`: SELECT, INSERT, DELETE(키 칸 adj_no 와 user_id 로 지우기).
- 조각은 권한을 주지 않는다. 폐쇄망 서버 앱 계정은 스키마 전체 권한이라 할 일이 없다. 표마다 권한이면 root 로 두 줄을 따로 준다(`docs/DB-RELEASE-OPS.md` 4.2).

### 3.5 사람 지우기

두 표는 사람의 기록이다(`ProjectDb.UserRecordTables`). 휴가 기록이 있는 사람은 휴지통에서 영구 삭제하지 않는다(FK RESTRICT 와 같은 뜻).

## 4. 호스트

- 판정 `widget/LeaveDb.cs` 의 `LeaveRules`(순수 함수), SQL 은 같은 파일의 `ProjectCalendarDb` 조각, 배선 `widget/LeaveHost.cs`.
- 명령 넷, 메인 창 전용(열람 창, 관리 창, 근태 창 허용 목록에 없다).

| 명령 | 요청 | 하는 일 |
|---|---|---|
| leaveGet | { year } | 그해 상태 |
| leaveSetTotal | { year, total } | 전체 넣기 또는 바꾸기 |
| leaveAdjAdd | { year, date, days, memo } | 보정 줄 넣기(한 해 200줄까지) |
| leaveAdjDel | { year, no } | 내 보정 줄 지우기(이미 없으면 그대로 성공) |

- 회신(성공): `{ ok: true, year, total, totalSet, defaultTotal, used, rows }`. rows 는 `{ date, kind, days, src: 'att' }` 또는 `{ date, kind: '직접 보정', days, src: 'adj', no, memo }`.
- 회신(실패): `{ ok: false, error: { kind, message } }`. 틀린 값은 `invalid`.
- 확인: 해 2000~2100, 숫자 칸은 JSON 숫자만(글자 숫자 거절), 전체 0~99.5 와 0.5 단위, 보정 일수 -30~30 이고 0 아님과 0.5 단위, 날짜는 yyyy-MM-dd 이고 고른 해 안, 내용은 제어 문자를 공백으로 바꾸고 앞뒤 공백을 걷은 뒤 40자(코드 포인트)를 넘으면 거절(자르지 않는다).
- 사람은 늘 세션 신원(`SessionLoginId`, `IdentityAsync`). 웹이 보낸 사용자 값은 받지 않는다.
- 쓰기는 한 트랜잭션: 신원, 쓰기, 새 상태 읽기, 관문 커밋(`CommitWithGateAsync`). 실패하면 되돌린다.

## 5. 시험

- 웹: `tests/leave-web.test.mjs`(jsdom). 단추 글자와 기본 12, 화면, 전체 저장, 보정 넣기와 지우기, 값 확인, 해 바꾸기, 근태 줄 읽기만, 다른 창에 없음, 편집 잠금, 다시 읽기. 검사마다 변이 짝.
- 호스트와 배포 정적: `tests/leave-host.test.mjs`. 판정, 명령과 창, 입력 확인, SQL(근태 읽기, 키 칸 DELETE, 관문 커밋), 정본과 권한, 기록 표.
- 배포 SQL 흉내: `tests/release-sql.test.mjs` 의 ③w, ③w2, ③w3(26 에서 27, 검증 실패, 조각 정적).
- MySQL 리허설: `tools/db-rehearsal/rehearse-upgrade-24-27.mjs`(26 에서 27 폐쇄망 경로, 24 에서 27, 실패 경로).
- 실DB 루프: `tests/loop-leave.mjs`(`dist/rehearsal/run-loops.ps1` 의 한 번 도는 목록).

## 6. 남은 판단

- 직접 보정은 "사용"에 더하거나 뺀다(부호 그대로, 시안의 계산 0.5 + 1 - 1 + 2 = 2.5). 이월은 보정 줄로 적지 않고 전체를 고친다(2026-12-09 사용자 확인, 코드는 그대로).
- 상단바 폭(12/09 실위젯, CDP 폭 훑기 360-1920px, 세 탭): 단추가 들어오기 전과 머리 높이가 모든 폭에서 같다. 경계와 근거는 본문 CSS "휴가 단추의 폭 예산" 주석(👥 라벨 1399, 검색과 문의 라벨 1030-1299, 내 과제 라벨 1030-1219, 단추 접기 599 이하와 1030-1164).
