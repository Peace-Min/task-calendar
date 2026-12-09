# CHANGELOG · 개발 이력 — 수행과제 캘린더

> **목적**: 이 저장소만 받아도(작업 메모리 없이) **무엇이 언제 왜 바뀌었는지**를 개발자 관점에서 따라갈 수 있게 한다. 최신 항목을 위에 둔다.
> **사용자 관점 변경 안내는 여기가 아니라 [RELEASE_NOTES.md](RELEASE_NOTES.md)** 다(앱 안 「변경사항」과 같은 내용). 이 문서는 그 짝으로 **스키마 변경·계약 개정·breaking·마이그레이션 파일**을 남긴다.
> **지금 어디에 있고 다음이 무엇인가**는 [docs/ROADMAP.md](docs/ROADMAP.md)가 정본이다 — 이 문서는 과거만 말한다.
> 의사결정 근거 보고서: [docs/research/근본원인-진단-등록흐름.md](docs/research/근본원인-진단-등록흐름.md) · [docs/research/UX-RESEARCH-우측뷰어탭.md](docs/research/UX-RESEARCH-우측뷰어탭.md) · [docs/research/창모드-조사-보고서.md](docs/research/창모드-조사-보고서.md)(+`docs/prototypes/창모드-비교-시각.html`). 반출 XML 포맷: [SPEC.md](SPEC.md) §3. 운영 이슈: [ISSUES.md](ISSUES.md).

---

## 🆕 2026-12-09, v0.33.0: 휴가 계산기, 알림 목록 정리와 지우기

DB 구조 26 → 27(이관 조각 `db/deploy/migrations/v27-leave.sql`). 기획은 [docs/LEAVE-CALC.md](docs/LEAVE-CALC.md), 알림은 [docs/NOTIFY-BELL.md](docs/NOTIFY-BELL.md).

- DB: 새 표 `cal_leave_year`(사람별 해마다 전체 일수, 행이 없으면 기본 12) 와 `cal_leave_adjust`(직접 보정 줄). 쓴 일수는 저장하지 않고 `cal_report_daily.status` 휴가 '6'(1일), 반차 '12'(0.5일)로 읽을 때 센다. 조각에 DELETE, GRANT 는 없고 UPDATE 는 구조 번호 한 줄. 표마다 권한을 주는 서버는 두 표 권한이 먼저 필요하다(DB-RELEASE-OPS 4.2).
- 호스트: `widget/LeaveDb.cs`, `widget/LeaveHost.cs`(leaveGet, leaveSetTotal, leaveAdjAdd, leaveAdjDel, 메인 창만). 알림 지우기 `noticeDelete`, `noticeDeleteAll`(값 커서까지, 안 읽은 것도) 은 내 받음 줄(`cal_notice_recv`)만 지우고 `cal_notice` 는 그대로 둔다.
- 웹: 상단바 "휴가 사용/전체" 단추와 계산기 팝오버. 알림 목록 줄은 제목과 시각만(관리자 메시지는 "관리자" 표시), 자세히 제목 아래 "누가 무엇을 했는지" 한 줄, 단추 이름 [이 일정 달력에서 찾기], 줄마다 ✕ 와 [모두 지우기].
- 리허설: `tools/db-rehearsal/rehearse-upgrade-24-27.mjs`(26 에서 27, 24 에서 27). 실DB 루프 `tests/loop-leave.mjs` 를 run-loops 목록에.

---

## 🆕 2026-12-04, v0.32.0: 과제 표시 이름(1단계, 2단계 근태, 12/07 식별명 꼬리표에서 표시 이름으로)

DB 구조 25 → 26(이관 조각 `db/deploy/migrations/v26-project-ident.sql`). 기획과 결정은 [docs/SAME-NAME-IDENT.md](docs/SAME-NAME-IDENT.md). 1단계는 3, 4, 5, 7절, 2단계는 근태(6절)다.
아래 12/04 항목의 "식별명" 꼬리표 설명(6자, 진한 꼬리표, `[식별명]` 고르기 글자, "모두 식별명이 있을 때만" 분리)은 12/07 표시 이름 항목이 대신하고, 근태 분리는 12/07 둘째 결정(늘 한 묶음)이 다시 대신한다.

- DB: `project.ident_name VARCHAR(40) NOT NULL DEFAULT ''`(12/07 에 20 에서 넓힘) 를 `common_name` 바로 뒤에(`ALGORITHM=INSTANT`). 있던 과제는 모두 빈 값. 조각에 DELETE 는 없고 UPDATE 는 끝의 구조 번호 한 줄(키 WHERE)이다. 권한 변경 없음. 리허설 도구 `tools/db-rehearsal/rehearse-upgrade-24-26.mjs`(24 에서 26, 25 에서 26).
- 호스트: 과제 목록 읽기와 저장에 식별명(`ProjectDb.IdentNameProblem`, 6자와 줄바꿈 거절, 추가는 빈 값, 수정은 보내지 않으면 지금 값). 목록 정렬은 통상명칭 다음에 식별명. 과제 캘린더 DTO 의 `identName`(`name` 은 통상명칭 그대로), 알림 목록과 일정의 `projectIdent`(snap 은 통상명칭 그대로, 화면이 지금 값을 붙인다), 동료 일정 보기 과제 줄의 `ident`.
- 웹: 표시 함수 하나(`projName`, `catLabel` 글자 판과 `projNameHtml`, `catLabelHtml` HTML 판). 식별명이 앞이고 진한 꼬리표(12/07 실화면 시안 B, 월간 칩에는 없음, 근태 가져오기 목록 머리에도), 좁은 곳은 통상명칭이 먼저 말줄임. `state.categories[].name` 과 `dbCatalog` 의 `name` 은 통상명칭 그대로 두고 식별명은 `ident` 로 따로 싣는다. 5절의 붙이는 곳(칩과 title, 카드 배지, 일정 패널, 할 일 묶음 머리, 필터, 과제 select, 내 과제 창, 과제 추가 창, 재연결, 공식 과제 상세, 검색, 과제 탭 전부, 알림 화면, 토스트와 확인 문구, aria-label, 근태 블록 머리, 추가 메뉴, 주간 왼쪽 목록과 범례)에 썼다. 과제 탭 주간 이름 칸은 한 줄 말줄임. 회사 글, 월간, Excel, 보고 기록의 과제명은 그대로(통상명칭).
- 관리 화면: 공식 과제 창에 같은 이름 체크(관리 화면에서만, 기억하지 않음)와 식별명이 빈 같은 이름 과제 수, 식별명 열(같은 이름인데 비면 "비어 있음"), 식별명 검색, 편집 창 식별명 칸(6자). Excel 추출에는 식별명 열을 더하지 않았다(회사로 나가는 문서).
- 과제 최신화 도구: 적용 뒤 화면 이름이 겹치는 과제를 한 줄로 알린다("식별명을 적을 과제"). SQL 틀은 그대로.
- 근태(2단계, 결정 6, 7): 같은 통상명칭 과제가 둘 이상이고 **모두 식별명이 있으면** 분리 상태다. 분리 상태 과제는 근태 목록, 과제 추가 메뉴, 미정 블록 고르기, 주간 왼쪽 목록, 고정 과제, 색에서 과제마다 따로 나오고 블록도 과제별이다(머리는 굵은 식별명 + 통상명칭). 하나라도 식별명이 비면 지금처럼 이름 하나(앞 과제)다. 근태 창 payload 의 과제 목록에 `ident` 를 실어 창도 같은 판정을 한다.
  - 회사로 나가는 글(일간 글과 인트라넷 전송, 주간 진행사항, 미처리사항, 차주계획, 과제투입시간과 미리보기 폼)은 같은 통상명칭 블록을 첫 자리에서 한 머리로 합친다. 시간은 더하고 내용은 블록 순서대로 잇는다(주간 머리 글은 서로 다른 것만). 식별명은 글에 들어가지 않는다.
  - 저장은 과제별이다: 일간 `cal_report_hours` 와 주간 `cal_report_weekly_hours` 는 과제마다 한 줄(`cat_uid`, `project_uid`), `task_name` 은 통상명칭. 되살리기(새 보고의 줄, 임시 저장, 주간 시간 줄, 주간 가져오기 시간)는 과제 id 로 과제별 블록이 돌아온다. 호스트 `ReportDb.ComposeDaily`(저장 뒤 견주기)도 같은 이름 줄을 합친 꼴로 견준다. DB 구조 변경 없음.
  - 회사 글을 다시 읽을 때(옛 보고, 이전 보고 글, 주간 [과제명] 나누기) 분리 상태 이름은 과제를 정할 수 없어 일간은 과제 미정 블록(고르기 칸에 식별명 이름)이고, 주간 [과제명] 나누기(완료한 주 되살리기, 자유 입력에서 처음 과제별로, 가져오기)는 [통상명칭] 아래 글을 그 묶음의 첫 과제(블록 순서, 이미 있는 과제 먼저)에 둔다. 그래서 다시 조립한 글이 처음 글과 같다. 개인 일정 가져오기와 주간 일간 보고 가져오기는 과제 id 로 나뉜다.
  - 월간: 실적 글(인트라넷 주간, 이 앱 주간보고 기록 모두 글에서 [과제] 머리로 나눈다)의 분리 상태 통상명칭 머리는 미식별 항목으로 가고, 미식별 고르기 칸은 식별명 + 통상명칭이다. 과제마다 다른 사업명 머리는 그대로 맞춘다. 문서의 과제명은 통상명칭.
  - 분리 상태가 아닌 묶음에서 과제 id 가 다른 같은 이름 블록이 생기면(뒤 과제의 개인 일정을 가져올 때, 전부터 있던 일) 회사 글에서 한 머리로 합쳐진다. 전에는 같은 머리가 두 번 나갔다.
  - QA 고침(12/04): 분리가 풀린 뒤 같은 이름 주간 시간 줄은 더한다(되살리기, 가져오기). DB 에서 사라진 과제(식별명을 모른다)는 분리 판정에서 빼서 남은 과제의 분리 상태를 풀지 않는다. 분리 전에 쓴 자유 입력 임시 저장의 통상명칭은 그 묶음의 첫 과제(과제 id)로 간다. 과제 탭 주간 이름 칸 줄이기는 통상명칭 칸만 줄이고 굵은 식별명을 지킨다. 관심 과제 동그라미 뒤 이름이 칸을 넘지 않는다. 과제 합치기 창 안내에 식별명. 식별명 6자는 웹과 호스트 모두 NFC 코드 포인트로 센다(이모지, 풀어 쓴 한글). v26 조각 검증이 기본값 빈 값도 본다.
- 12/07 표시 이름으로 바꿈(사용자 결정, 꼬리표 안이 깨지기 쉬워 기각, 시안 `dist/proto/same-name/displayname-draft.html`): 칸의 뜻이 **표시 이름**이다. 적으면 앱 화면에서 통상명칭 **대신** 보이고 비우면 통상명칭(구조 26 이전과 같다). 꼬리표, 괄호, 둘째 칸, 따로 둔 CSS 를 뺐다(`.pjn`, `.pjn-id`, `identBoldHtml` 삭제). 고르기 목록 글자도 화면 이름 그대로. 근태 가져오기 목록 머리는 분리 상태 과제만 `[표시 이름]`.
  - 길이: 30자(웹 `identNorm`, 호스트 `ProjectDb.IdentNameMax`, 거절 문구 "표시 이름은 30자까지 적을 수 있습니다."), DB 칸 `VARCHAR(40)`(조각, 정본, 리허설 도구, 시험 기대값). 구조 26 은 배포 전이라 조각을 그대로 고쳤다.
  - 근태 분리(결정 7 바꿈): 같은 통상명칭 묶음의 화면 이름(표시 이름, 비면 통상명칭)이 서로 모두 다르면 분리. 하나만 비어도 갈리고, 둘 다 비거나 표시 이름이 겹치면 한 블록(머리는 표시 이름 없이 통상명칭). 회사 글, 보고 기록, 월간 문서, Excel 은 그대로 통상명칭.
  - 관리 화면: 열과 편집 칸 이름 "표시 이름"(maxlength 30, 안내 글), 같은 이름 체크 옆 수는 화면 이름이 겹쳐 아직 못 가르는 과제 수. 최신화 도구 알림 문구 "표시 이름을 적을 과제". 실DB 루프 `tests/loop-same-name.mjs` 도 새 뜻으로 고쳤다(돌리지 않음).
  - 검증: strict 4296/0/0(exit 0), C# Release 빌드 오류 0. 실DB 루프와 리허설은 돌리지 않았다.
- 12/07 둘째 결정, 근태 같은 통상명칭 늘 한 묶음(시안 `dist/proto/same-name/attend-merge-draft.html`, `attend-addmenu-draft.html` B 안): 위 12/04, 12/07 의 근태 분리(결정 7, `atSplitNames`)를 없앴다. 근태에서는 앞뒤 공백을 뺀 통상명칭이 같으면 표시 이름과 상관없이 입력할 때부터 한 블록이다(일간, 주간, 메인 창, 근태 창). 근태 밖 화면은 과제별 표시 이름 그대로.
  - 대표 과제: 관리자 공식 순서(`dbCatalog` 순서) 맨 앞, 모르면 목록 순서, 사라진 과제는 빼고. 시간 payload(`atHoursPayload`), 주간 과제별 시간, 블록 해석은 대표 과제 id 로 간다(`atRepKey`). 묶음의 어느 과제 id 로 저장된 기록도, 통상명칭 이름만 있는 옛 블록도 묶음 블록으로 되살린다. 근태 창 payload 에 `ord`, `gone` 을 싣고 다시 정리해도 묶음 정보(`mem`)가 남는다.
  - 화면: 블록 머리, 가져오기 카드 머리, 주간 왼쪽 목록과 과제투입시간, 주간 편집 머리는 통상명칭과 개수 알약(`atGroupBadge`, title 에 묶인 과제의 화면 이름). 과제 추가 메뉴(일간, 주간)는 묶음 줄 아래 흐린 글자로 과제마다 한 줄, 찾기는 표시 이름으로도. 일정에서 가져오기는 묶음마다 한 카드. 과제가 하나뿐인 묶음은 보통 과제.
  - 월간: 같은 통상명칭은 한 줄(`rptMRows`). 제목 통상명칭, 기간은 묶인 과제 기간의 합, 실적 글은 공식 순서로 이어 붙임(같은 줄 거르기 없음). 고르기, 이미지, 미식별 고르기도 줄 단위.
  - 없앤 것: `atSplitNames`, 분리 열쇠와 회사 글 이름 되돌리기, 주간 분리 머리 별칭(`awSplitAlias`, `awSplitHeads`, `awNamesByKey`), 월간 미식별 분리 막기. 회사 글 모양은 그대로(`atComposeParts` 의 같은 이름 합치기는 안전망으로 남김).
  - 알려진 한계: DB 시간은 대표 과제 id 에만 쌓여 계약별 투입시간은 볼 수 없다.
  - 검증: strict 4289/0/0(exit 0). C# 은 고치지 않았다. 실DB 루프 `tests/loop-same-name.mjs` 는 새 규칙으로 고쳤고 돌리지 않았다.
- 검증: strict 4272/0/0. 24 에서 26, 25 에서 26 이관 리허설(tools/db-rehearsal/rehearse-upgrade-24-26.mjs) 32/32. 실DB 루프 같은 이름 14/0. 실위젯 근태 창: 같은 이름 과제 둘이 굵은 식별명 블록 둘로 서고, 글로 보기는 통상명칭 한 블록에 시간 합, 내부 열쇠 글자 노출 없음. 화면 점검(식별명 2, 4, 6, 10자와 창 폭 480, 720, 1240)으로 6자 상한. 구현 Opus(1단계, 2단계, 검토 고침), 검토와 위키 Fable.
  - 분리 아닌 묶음의 과제 id 가 다른 같은 이름 블록은 합치지 않는다: 합치면 뒤 과제의 시간이 앞 과제 id 줄로 저장되어 과제별 기록과 공식 과제 이관이 틀어진다. 회사 글은 이미 한 머리로 합쳐진다.
- 시험: 새 `tests/same-name-ident.test.mjs`, `tests/same-name-attend.test.mjs`, 실DB 루프 `tests/loop-same-name.mjs`(근태 확인 SL6, SL7 은 저장과 보내기 없이 함수로).

---

## 🆕 2026-12-04, v0.32.0: 알림(종, 알림 화면, 토스트, 관리자 전체 메시지)

DB 구조 24 → 25(이관 조각 `db/deploy/migrations/v25-notice.sql`). 기획과 결정은 [docs/NOTIFY-BELL.md](docs/NOTIFY-BELL.md), 시안 `dist/proto/notify-bell/index.html`. 구조가 바뀌므로 모두 업데이트를 한 번 눌러야 한다(Setup 먼저 올리고 release SQL).

- 알림을 만드는 것은 둘: 내가 참여자인 과제 일정에 생긴 일(`pe_added`, `pe_removed`, `pe_changed`, `pe_deleted`)과 관리자 전체 메시지(`broadcast`). 변경은 날짜, 시각, 제목, 장소만 알린다. 고친 사람 자신, 비활성 사용자, 저장 전과 뒤 둘 다 끝난 일정, 메모와 결과만 바뀐 저장, 개인 일정, 근태는 알리지 않는다. 한 번 저장에 한 사람이 받는 알림은 하나.
- DB: 새 표 둘. `cal_notice`(사건: kind, actor_user_id, target, occ_date, project_id, title_snap, detail JSON, actor_extra)와 `cal_notice_recv`(사람별 받음과 읽음). 조각은 `CREATE TABLE IF NOT EXISTS` 뿐이고 DELETE, UPDATE 가 없다. taskmgr_app 에 두 표 SELECT, INSERT, UPDATE, DELETE. 알림 쓰기는 일정 저장과 같은 트랜잭션이라 알림이 실패하면 저장도 되돌린다.
- 합치기: 같은 일정의 안 읽은 `pe_changed` 는 새 줄을 만들지 않고 그 줄을 고친다(처음 값 → 최신 값, "2번 바꿨습니다", 다른 사람이면 "외 1명", 받은 시각을 올림). 원래 값으로 돌아와 남는 칸이 없으면 줄을 지운다. 회마다 `detail.hist` 에 붙인다(최대 20). `pe_deleted` 는 안 읽은 변경 줄을 대신한다. 그래서 변경 알림은 받는 사람마다 한 행이다.
- 호스트(`widget/NoticeDb.cs`, `NoticeHost.cs`, `NoticeRules.cs`): `noticeCount`(90일 안, 100 까지, 가장 최근 안 읽은 받음 top), `noticeList`(30건씩, 받은 시각과 id 커서), `noticeGet`(읽음도 같이, 지금 일정과 inCalendar), `noticeRead`, `noticeReadAll`(화면에 읽어 둔 데까지), `broadcastSend`, `broadcastList`(관리자만, 최근 100건). 종류는 DB 글자, C# `NoticeKind`, 웹 `NOTICE_KINDS` 가 같은 이름을 쓴다. 모르는 종류는 버리지 않고 메시지 틀로 그린다.
- 웹: 종 `#btnBell` 은 사용자 단추 왼쪽, 배지 1~9 와 9+, 549px 아래는 ⋯ 의 "알림 n"(`#btnBellFold`). 종을 누르면 팝오버 없이 좌우 패널 알림 화면 `#noticeModal`(왼쪽 목록, 오른쪽 자세히, 가장 최근 안 읽은 알림을 고름, [전체] [안 읽음], [모두 읽음]). 오른쪽은 `NOTICE_KINDS` 의 블록(머리, 요약, 바뀐 내용 표, 일정, 바꾼 기록, 본문, [달력에서 보기])을 켜고 끈다. [달력에서 보기](`ntGo`)는 일정이 살아 있고 그 과제가 과제 탭 목록에 있을 때만 있고, 반복 일정 전체는 오늘 또는 그 뒤 첫 회차로 간다. 720px 아래는 한 칸(목록, 고르면 자세히, [<]).
- 받았을 때: 종류와 관계없이 하단 토스트 한 번(1건은 문장, 여러 건은 "새 알림 n건", [보기], 6초). 트레이에서 돌아올 때와 켤 때 그동안 온 것을 묶어 한 번. 알린 번호는 계정별로 최근 200개를 적어 두 번 알리지 않는다. 알림 화면, 로그인 창, 버전 관문 카드가 떠 있으면 배지만. 미리알림 창, 트레이 풍선, 작업표시줄 깜박임은 쓰지 않는다. 조회는 창이 보이면 60초, 트레이면 5분, 다시 보이면 바로.
- 관리 화면에 묶음 "알림" 과 항목 "전체 메시지"(`#bcModal`): 제목, 내용, 받는 사람은 보낼 때의 활성 사용자 전체(보낸 사람 빼고, 고르기 없음). 보낸 목록에 읽음 n/m. 보낸 메시지는 고치거나 지우지 않는다. 시간 초과로 끝나면 보낸 목록을 읽어 2분 안의 같은 제목이면 보낸 것으로 친다(두 번 가지 않게).
- 보관: 화면은 90일, 지우지 않는다. 계정 영구 삭제(휴지통)는 그 계정의 받음 행을 같은 트랜잭션에서 먼저 지운다(받은 알림은 기록으로 세지 않는다. 일으킨 알림 `cal_notice.actor_user_id` 는 기록).
- 하지 않는 것: 개인 일정 알림, 메일, 종류별 끄기, 사용자의 알림 지우기, 멘션 칸(참여자 칸이 곧 알림 대상).
- 위키: 새 쪽 `docs/wiki/알림.md`, 사이드바와 홈, 과제 캘린더, 관리 화면, 창 버튼과 트레이에 한두 줄.
- 검증: strict 4201/0/0. 실DB 루프 알림 31/0(참여자 넣기, 두 번 고쳐 한 줄로 합침, 지우면 안 읽은 변경을 대신하고 top 이 바뀜, 화면 자동 선택과 읽음, 달력 이동과 강조, 전체 메시지 88명), 휴지통 300/0. 24 에서 25 이관 리허설(tools/db-rehearsal/rehearse-upgrade-24-25.mjs) 29/29. 실위젯: 종 배지, 토스트, 좌우 패널, 트레이로 숨기면 화면 숨김 상태, 상단바는 세 탭 모두 1030px 이상 한 줄. 구현 Opus(호스트, 웹, 상단바 폭, 검토 고침), 검토와 위키 Fable.
- DB 전문 검토([docs/NOTIFY-DB-REVIEW-1204.md](docs/NOTIFY-DB-REVIEW-1204.md), 판정 배포 가능)에서 바로 고친 것: `kind`, `target_type` 을 `utf8mb4_bin`(값이 정해진 글자 칸 규칙, 정본과 조각 함께), 안 읽은 변경 줄을 잠그는 SELECT 두 곳을 `STRAIGHT_JOIN`(늘 `cal_notice` 부터 잠가 교착 1213 예방, EXPLAIN 확인), 정본 17절 머리말과 NOTIFY-BELL 의 detail 형(MEDIUMTEXT), 배포 절차 4.2 에 구조 25 권한 확인(`SHOW GRANTS`, 표 단위면 두 줄). 정리 작업과 읽음의 본 시각 조건은 다음 판. 다시 확인: strict 4201/0/0, 리허설 29/29, 알림 루프 31/0.
- 구현 Opus, QA 검토와 위키 Fable.

---

## 🆕 2026-12-03, v0.32.0: 근태 탭에서도 다른 사람 일정 단추

- 사용자 지적: 근태 탭에서 다른 사람 일정이 안 보여 검색만 동떨어짐. 독립 기능인데 왜 숨기나.
- 경위: 근태 탭을 처음 만들 때(`f368ec8`) 상단바의 개인 화면 단추(이동 줄, 검색, 다른 사람 일정 등)를 한꺼번에 숨겼다. 그 뒤 검색(F15, `94bad39`)과 이동 줄(11/26)은 되살렸고, 과제 탭은 11/18 사용자 결정으로 다른 사람 일정을 보이게 했는데 근태 탭만 남았다. 0.31.0 출렁임 고침(`82e81e5`)은 숨김을 자리 남기기로 바꿨을 뿐이다.
- `body.at-on #btnPeerPick{visibility:hidden}` 과 ⋯ 접기 `.mm-fold-pk` 숨김을 뺌. 위젯은 따로 창이라 탭과 무관하다. 시험 topbar-nav-search(숨기면 실패, 변이 둘), ui-shift-fix 11번. 관련 94/0, 실위젯 세 탭 단추 자리 같음(검색 x 1302, 다른 사람 일정 x 1387), 근태 탭에서 사람 고르기 열림.

---

## 🆕 2026-12-02, v0.32.0: 과제 탭 왼쪽 목록 이름을 자르지 않고, 목록 폭 끌개

DB 구조 변경 없음(24 그대로). 사용자 지적: 'AAAA 통합시험시스템' 도 '통합시...' 로 잘리고 좌우 폭을 못 바꿈.

- `.pc-name` 두 줄 제한과 `.pc-sub` 말줄임을 빼고 줄바꿈(keep-all, anywhere). `pcRender` 가 이름을 '앞 … 끝 8자' 로 줄이던 `catFitName` 호출과 그 높이 고정을 뺌.
- 끌개 공용 `bindSplitter(sp, o)`(끌기, ←/→ 16px, Shift 64px, Home/End, aria, 저장). 개인 탭 `setupSplitter` 도 이것을 쓴다(`--dpw`, `taskCalendar.panelW` 그대로). 과제 탭은 `.pc-main` 안 `.pc-side` 와 `#pcArea` 사이 `.splitter.pc-split`, `--pcsw` 기본 232px, 최소 200px, 최대 45% 와 달력 480px 남기기 중 작은 값, 저장 `tc_pcSideW`, 왼쪽 목록이라 → 가 넓히기. 창이 좁아지면 보이는 값만 묶고 저장값은 그대로. 좁은 창(서랍)에는 없음. 나란히 보기 규칙은 `.splitter` 대신 `#splitter` 만 숨김.
- 시험: pc-side-resize 새로(정적 3, jsdom 3, 변이 5), scroll-stability S2. 끌개 관련 12파일 291/0, 실위젯(긴 이름 두 개, 끌기 +160px, ← 두 번, 다시 그려도 끌개 하나).
- 구현 Opus.

---

## 🆕 2026-12-02, v0.31.0: 배포 전 점검(docs/RELEASE-0.31.0-QA.md)과 버전 갱신

DB 구조 변경 없음(24 그대로). 배포 SQL 은 판 정보만.

- 웹 검토 P1: 일간 `#atAddQ`, 주간 `#awAddQ` 검색 칸 Enter 가 맞는 첫 과제를 넣고 빼기를 오가서, 내용 있는 블록이 확인 없이 지워질 수 있었다(이번 판에 체크 해제가 바로 빼기로 바뀐 탓). Enter 는 넣기만, 이미 있으면 그 줄로 초점, 한글 조합 중 Enter 무시. 시험 attendance-web, attendance-weekly-web(되돌리는 변이로 실패 확인).
- 호스트 검토 P2: `KeepInstallerCopy` 가 `.part` 에 쓰고 다 쓴 뒤 이름 바꿈, 실패하면 `.part` 지움(반쯤 쓴 Setup 이 최신으로 남지 않게). 시험 installer-folder-monthly-lost 에 변이 "바로 Setup 이름에 씀".
- 구조 그대로인 판의 배포 SQL 리허설 `tools/db-rehearsal/rehearse-same-structure.mjs`(DB-RELEASE-OPS 7절).
- 버전 0.31.0: csproj, `APP_VERSION`, 패치노트 모달, RELEASE_NOTES, 인스톨러. 이 판 CHANGELOG 머리 "다음 판" 을 "v0.31.0" 으로, 위키 "0.31.0 부터".

---

## 🆕 2026-12-02, v0.31.0: 할 일 목록 과제 소제목 '가장 오래됨 M/D' 를 'M/D부터' 로

- 사용자 지시. 기한 초과 묶음의 과제 소제목 끝(`ta-pj-old`). 시험 pc-watch-7, 위키 개인-달력-패널. 관련 시험 44/0, 실위젯 캡처(dist/qa-morning/todo-wording-1202/after-popup.png).

---

## 🆕 2026-12-02, v0.31.0: "밀린 할 일" 을 "할 일 목록" 으로, "지남" 을 "기한 초과" 로(docs/TODO-LIST-WORDING-1202.md)

DB 구조 변경 없음(24 그대로). 사용자 지적 "밀린 할 일 / 지남 이것도 AI slop 문구 같다", 사용자가 확인한 표 그대로.

- 패널 맨 아래 줄(`dayFootHtml`): 왼쪽 "할 일 목록", 오른쪽은 기한 초과가 있으면 "기한 초과 n건 ›"(숫자는 그대로 `.dp-foot-n.od` 빨간 고정 폭), 없으면 "›" 만. 기한 없음 개수와 둘 다 0 일 때의 흐린 "밀린 할 일 없음" 은 뺐다. 그래서 `todoNoDateCount` 와 `.dp-foot-mute` 를 지웠다. 줄 틀(`.dp-foot-t`, `.dp-foot-r`)은 세 경우 모두 같다.
- 팝업(`#todoAllModal`) 제목 "할 일 목록", 묶음 label "기한 초과"(기한 없음, 완료 그대로). 판정(`todoIsOverdue`)은 그대로.
- 도움말: 오른쪽 패널, 6. 할 일 문장을 새 이름으로, "지난 기한의 미완료 할 일은 '지남'으로 강조됩니다." 는 지금 화면과 맞지 않아 지웠다. 처음 쓰는 사람 안내도 새 이름. 지난 판 패치노트(#patchModal), RELEASE_NOTES 는 그대로.
- 코드 주석, docs/PERSONAL-PANEL.md, 위키(개인-달력-패널, 과제-필터, 다른-사람-일정-보기, Home), USAGE.md, README.md 를 새 이름으로. 사용법 영상은 다시 녹화가 필요해 이번 범위 밖.
- 시험: personal-panel 맨 아래 줄 세 경우(기한 초과 있음, 기한 없는 것만, 둘 다 없음) 글자와 같은 틀, 화면 문자열(주석, 지난 패치노트 제외)에 "밀린 할 일" 과 "지남" 없음, 도움말 지남 문장 없음. 변이 셋 새로(기한 없음 개수 되살림, 흐린 모양 되살림, 옛 문구 되살림). peer-view-full, pc-watch-7, filter-multi, ui-shift-fix, day-panel-fold 와 loop-peer-frame, loop-ui-visual 은 문구만. strict 4077/0/0.

---

## 🆕 2026-12-02, v0.31.0: 값에 따라 UI 자리가 움직이던 15곳 고침(docs/UI-SHIFT-FIX-1202.md)

DB 구조 변경 없음(24 그대로). 근거는 실위젯 점검 docs/UI-SHIFT-AUDIT-1202.md(밀림 14곳, 잘림 1곳).

- 바쁨 단추: 일하는 동안 단추 글자를 바꾸지 않는다(`disabled` 흐림만). 근태 일간과 주간 [보고](`atSetBusy`, `awSetBusy`), 월간 [DOCX 저장](`rptMSave`), [Excel 추출], [인트라넷에서 확인](`intraBtnRender`). 진행은 그 화면 안내 줄(`#atMsg`, `#awMsg`, `#offMsg`). `intraOpen` 은 여는 동안 안내 줄에 "인트라넷 여는 중…" 을 쓰고 열리면 그 전 글로 되돌린다(새 인자 msgEl). 알릴 다른 자리가 없는 [로그인](`#lgMsg` 는 실패 자리)과 일정 폼 [저장](`#pcfErr` 는 오류 자리)은 글자를 그대로 바꾸고 그 폭을 `min-width:6em` 으로 잡았다.
- 숫자 고정 폭: 근태 머리 날짜(`atDateLabelHtml`, `.dp-num`), 월간 [작성 ▾](`asDtSync`), 이 달 합계(`.at-sum-d` 2ch, `.at-sum-h` 4.5ch), 과제 탭 n/m(7ch), n명(7ch), 지남 n(3ch), 시간 칩 시각(4.5ch, 좁은 칸 문턱 103, 89 그대로).
- 자리 예약: [폴더 열기](`#rptmOpenDir.hidden{visibility:hidden}`), 근태 탭의 [다른 사람 일정](`visibility:hidden`), 과제 탭 확인 시각(9ch, 빈 값도), 주간보고 카드 기간(12ch), 연결 끊김 띠 상태 글(`#dbUnsavedSt` inline-block 13em).
- 근태 창 바닥 줄: 안내 글이 남는 폭 칸(`flex:1 1 0`, 말줄임, `title` 에 전체), 빈 칸 `.spacer` 는 `flex:none` 이라 [인트라넷에서 확인]은 늘 [닫기] 바로 왼쪽.
- 개인 패널 머리: 날짜와 요일을 `.dp-dm`(줄지 않음)으로 묶고 공휴일 이름만 말줄임, 날짜 칸과 이름 칸에 title. 기본 패널 폭(239px)에서는 이름 칸이 0 폭이다.
- 시험: ui-shift-fix 새로(22개: 정적 15, 변이 3, jsdom 4), attendance-web, attendance-weekly-web, monthly-report, topbar-nav-search, dp-head-fixed-width 를 새 규칙으로. loop-attendance A7, loop-attendance-weekly W6 도(단추 글자 그대로, 안내 줄 진행).

---

## 🆕 2026-12-02, v0.31.0: 개인 달력 흐린 칸을 눌러도 달 그대로(docs/PERSONAL-OUTMONTH-SELECT.md)

- 사용자 피드백: 11월 달력에 보이는 12/1 을 누르면 12월로 넘어간다, 11월 화면에서 그 날을 고르고 싶다.
- `selectDate(ds, opt)`: `opt.stay` 이고 월 화면이고 그 칸이 `#grid` 에 있으면 `view` 를 바꾸지 않고 선택 표시만 옮긴다. stay 는 달력에서 직접 고르는 8곳(칸, 일정 칩, 할 일 칩, +n, 칸 Enter와 Space, 나란히 보기 오른쪽의 칩, +n, 칸)만. 검색 `goto`, 할 일 전체 목록, 끌어 놓기, 키보드 달 이동은 그대로.
- `setCalView('week')`: 월 화면에 보이던 다른 달 칸을 골라 둔 채 주간으로 바꾸면 그 날을 지키고 `view` 를 그 날의 달로(예전에는 보는 달의 오늘이나 1일로 바뀌었다).
- 개인 패널 머리: 달과 날 숫자를 `.dp-num`(inline-block, min-width:2ch, 오른쪽 맞춤, tabular-nums)에 넣어 날짜 자릿수에 따라 요일 자리가 움직이지 않게(사용자 지적 12/02). 시험 dp-head-fixed-width.
- 시험: personal-outmonth-select 새로(정적, O1~O7, 변이 셋), range-chip-click K3 와 B4 를 새 규칙으로, loop-range-chip K3 도.

---

## 🆕 2026-12-02, v0.31.0: 설치 파일 폴더와 월간 빠진 글(docs/INSTALLER-FOLDER-AND-MONTHLY-LOST.md)

DB 구조 변경 없음(24 그대로).

- 호스트 `Update.cs`: 해시를 통과한 Setup 을 실행 전에 `%LOCALAPPDATA%\TaskCalendar\installer` 에 복사(`KeepInstallerCopy`, 최신 하나만, 실패해도 업데이트 계속). 명령 `openInstallerFolder`(메인 창만, 폴더 만들고 explorer). 웹 ⋯ 메뉴 `#btnInstallerDir` "설치 파일 폴더"(늘 켜짐, 호스트 없으면 숨김).
- 월간: `parseNetcusWeekly` 가 버리던 글(첫 머리 앞 글, 머리 없거나 글이 `-` 뿐인 과제의 0 보다 큰 시간 줄)을 `lost: [{ period, text }]` 로 돌려준다. 미식별 칸 아래 `#rptmLost` "빠진 글"(주 기간과 원문, 골라 복사), 결과 줄 `, 빠진 글 k주`. 문서와 DOCX 에는 넣지 않는다.
- 설명 붙은 첫 머리(docs/MONTHLY-HEAD-MAPPING.md 끝 절): 그 주 첫 머리 자리에서만, 대괄호 이름이 그 주 과제투입시간에 있으면 꼬리(설명)가 있어도 머리(`weekHourNames`), 설명은 그 과제 본문 첫 줄(`firstTail`). 인트라넷 88명으로 머리 앞 글 155줄이 73줄, 본문 중간 자르기 0.
- 시험: installer-folder-monthly-lost 새로, loop-monthly-report M6(시험용 주간 기록 한 건을 넣고 지움).
- 실제 인트라넷(내 주간보고 6개월, 읽기만): 주 31개 모두 읽힘, 빠진 글 0주. 이 개발 PC 의 내 과제는 시험용 이름이라 자동 식별은 휴가, 기타 정도이고 실제 과제 머리는 미식별로 나온다(폐쇄망 실제 내 과제로 다시 볼 것).

---

## 🆕 2026-12-01, v0.31.0: 일정 입력 창 배치와 화면 문구 정리(docs/FORM-COPY-1201.md, docs/UI-COPY-AUDIT-1201.md)

DB 구조 변경 없음(24 그대로). 동작은 바꾸지 않고 문구와 배치만.

- 일정 입력 창(개인 `#quickAdd`, 과제 `#pcFormModal`): 종일을 따로 한 줄에서 `종료 시각` 이름표 줄 오른쪽 끝으로(`.qa-end-lb`). 과제 칸을 위로(개인은 제목 아래, 과제 일정은 제목, 참여자, 과제, 날짜, 시각. 11/27 F19 순서를 바꿈). 칸 아래 안내 줄 `#qaRangeHint`, `#qaTimeHint`, `#qaRemHint` 와 할 일 기한 안내 삭제(재알림 순서는 놓침 방지 단추 title). 제목 placeholder 삭제(두 창 같게). 창 높이는 열 때 재는 값이라 자동으로 줄었다.
- 화면 문구 전체(점검 표 삭제 73, 줄임 76): 설명 문장, 둘째 문장, 화살표 단추 글자, 장식 이모지(관리 묶음과 항목, ⚠, 🗑 등), 화면에 안 나오던 offEditGuard 둘째 인자, 낡은 도움말 절. 구성원 창 예고 줄은 글이 없으면 줄째 뺌(`.mb-soon-off`, 빈 줄 자리 없음).
- 시험: form-copy-1201 새로(정적 6, 변이 6), 문구를 단언하던 시험 약 30곳을 새 문구나 "없다" 로. 실DB 루프 문구 단언(loop-admin-hub, loop-attendance, loop-attendance-weekly, loop-org-title).

---

## 🆕 2026-12-01, v0.31.0: 근태 보고 설정 2차와 시험이 끝나지 않던 것(docs/ATTEND-SETTINGS.md 7절)

DB 구조 변경 없음(24 그대로).

- 설정 창 560 x 400 고정(오른쪽 칸만 스크롤), 고른 선택지 굵게 뺌. 주간 `자동 가져오기`(일간 보고, 이전 보고, 미사용, `awAutoImport`, `awAutoNone`, `awAutoPrev`). 공통 `고정 과제` 의 `선택 n개` 단추와 캘린더 보기 모양 팝업(`#atsPinPop`, `fbFill` 재사용).
- 공용 데이터: 고정 과제는 `atPinLoad`, `atPinSave` 만, 다시 칠하기는 `atPinChanged` 하나(일간, 주간 핀, 과제 추가 목록, 설정 창, 팝업), storage 받기, 계정은 `atPrefWho` 하나(모르면 쓰지 않음, `me` 키 금지).
- 한 주 주간 기록 읽기 `awWeekRead`(같은 편집 세대에서 같은 약속 공유): 자동 가져오기와 가져오기 패널이 지난주를 두 번 묻던 것을 한 번으로(실DB 루프 W6e 에서 찾음).
- 시험이 끝나지 않던 것: app-context 가 부팅한 jsdom 창을 닫지 않아 요약 뒤에도 node 가 남았다(하위 에이전트의 시험 반복문이 4시간 멈춘 원인, strict 가 늘 124). 끝에서 창 닫기, `run-tests.mjs` 는 요약 뒤 출력을 다 쓰고 스스로 끝냄.
- 날짜 의존 시험 하나 더: topbar-nav-search 이동R⑤ 가 12/1 에 ▶ 로 2027-01 을 보며 끝 줄 규칙과 어긋남, 그 시험만 오늘 고정. month-todo-close 비모달 팝업 목록에 `#atsPinPop`.

---

## 🆕 2026-11-30, v0.31.0: 근태 보고 설정 창과 체크 목록 해제(docs/ATTEND-SETTINGS.md)

DB 구조 변경 없음(24 그대로).

- 일간과 주간 편집 머리의 톱니(`#atGear`, `#awGear`)가 `근태 보고 설정` 창(`#atsModal`)을 연다. 왼쪽 분류(일간, 주간), 오른쪽 항목. 항목 목록 `ATS_DEFS`, 저장 `tc_attSet:<계정>`(`atsGet`, `atsSet`), 옛 `tc_awForm` 은 처음 읽을 때 옮겨 담음. 주간 톱니 메뉴(`#awGearMenu`)는 없앴다. 근태 창 숨김 허용 목록에 `#atsModal`.
- 일간 `자동 가져오기`(개인 일정, 이전 보고, 미사용): 보고하지 않았고 임시 저장도 없는 날을 열 때와 작성 취소의 처음 블록. 이전 보고는 다 읽은 뒤 한 번에 채운다(`atInitWaitArm`, `atInitFill`). 고정 과제 빈 블록은 셋 모두.
- 일간 과제 추가와 주간 과제별 체크 목록: 내용이 있어도 체크를 풀면 블록을 뺀다(`c794f02`, 잠금 삭제). 전체 해제는 빈 블록만.
- 시험: attend-settings 새로, weekly-blocks, attendance-weekly-web, writing-assist, popup-placement, report-preset 의 톱니 메뉴 단언을 새 창으로, loop-attendance A3d, loop-attendance-weekly W6b.

---

## 🆕 2026-11-30, v0.30.0(배포 전 추가): 과제 일정 칩을 누르면 바로 상세 창(docs/PC-CHIP-DETAIL.md)

DB 구조 변경 없음(24 그대로).

- 과제 탭 월 칩, 여러 날 막대, 주 칩을 누르면 그날 목록 대신 그 일정 상세 창(반복은 누른 회차). 누른 칸 날짜는 지금처럼 고른다. 날짜 칸 빈 곳, 날짜 숫자, +n 은 그대로 그날 목록. 2026-10-23 결정(무엇을 누르든 그날 목록)을 칩에 대해 바꿈(PROJECT-CAL-DAY-POPUP-DECISIONS 에 메모).
- 쓰이지 않던 그날 목록 `hit` 를 정리. 시험 pc-chip-detail 새로, project-calendar-web, hover-tip, loop-project-calendar P4 를 새 규칙으로.

---

## 🆕 2026-11-30, v0.30.0(배포 전 추가): 마우스 올림 말풍선 공용 부품과 과제 일정 말풍선(docs/HOVER-TIP.md)

DB 구조 변경 없음(24 그대로).

- 근태 일간 달력 칸 말풍선(`atShowTip`, `atMoveTip`, `atHideTip`, `#atTip`, `.at-tip`)을 공용 부품 `tipShow`, `tipMove`, `tipHide`, `tipBind`(`#hoverTip`, `.hover-tip`)로 옮겼다. 커서를 따라가고 마우스를 받지 않으며, 높이 상한은 창 높이 - 16px, 넘치면 아래 흐림과 `…`. 스크롤, 창 크기, Esc, 누름, 나감에 닫힌다. 근태 일간이 보이는 내용은 그대로.
- 과제 탭 월 칩, 주 칩, 그날 일정 목록 줄에 같은 말풍선: 과제, 제목, 언제, 장소, 참여자(부서가 둘 이상이면 부서별 줄, 나는 굵게 맨 앞, 빠진 사람 흐림), 메모와 결과 전부. 이름표는 왼쪽 칸 정렬(`.ht-row`). 칩과 목록 줄, 메모 표시의 `title` 은 뺐다(aria-label 은 그대로).
- 0.30.0 추가분 배포 전 검토(docs/RELEASE-0.30.0-QA.md 추가분 절) P2 셋: 근태 달력을 다시 그리기 전에 말풍선 닫기(`atRenderMonth`), 창이 포커스를 잃으면 닫기(`blur`), 끝 시각 없는 시각 일정은 물결 없이.
- 터치 판단은 이벤트의 `pointerType` 만 본다. 위젯 WebView2 는 마우스가 있어도 `(hover: none)` 을 참으로 보고해, 그것을 쓰면 말풍선이 아예 뜨지 않았다(실위젯 QA 에서 찾음).
- 시험: `tests/hover-tip.test.mjs` 새로(공용 부품 자리와 닫기, 과제 말풍선 내용, 변이), `loop-project-calendar` P12b, attendance-web 과 project-calendar-web 의 id 와 title 단언 갱신. docs/POPUP-PLACEMENT.md 표에 `#hoverTip` 한 줄(열 때 한 번 규칙의 예외, 커서 따라감).

---

## 🆕 2026-11-26, v0.30.0: 사용자 피드백 F1~F6(docs/FEEDBACK-1126.md)

브랜치 feat/feedback-1126. DB 구조 변경 없음(24 그대로).

- F1 과제 일정 상세 창의 메모, 결과: 고치는 중 다른 곳을 누르거나 Tab 으로 칸을 벗어나면, 바뀐 경우에만 [저장]과 같은 길로 저장하고 닫는다. 다른 칸의 연필은 막지 않고, 누르면 지금 칸을 저장한 뒤 그 칸을 연다. 고치는 중 창을 닫아도(×) 먼저 저장한다. [취소]와 Esc 는 버린다. 다른 프로그램으로 넘어가는 것(창 blur)은 저장하지 않는다. 저장에 실패하면 칸을 연 채 글을 지키고 오류 띠로 알린다(docs/PC-EVENT-INLINE.md 3.3).
- F2 과제 일정 등록, 수정 창의 참여자 칸: 다른 입력 칸과 같은 테두리 상자 한 줄(이름 칩과 `+n`, 가로 스크롤 없음), 오른쪽 끝 사람 추가 아이콘, 라벨 옆 `n명`. 상자나 아이콘을 누르면(Enter, Space 포함) 상세 창과 같은 고르기 창. 과제를 고르기 전에는 꺼짐(docs/PC-EVENT-INLINE.md 3.8).
- F3 근태 탭이 맨 위 이동 줄을 개인, 과제 탭과 같이 쓴다: `‹ 오늘 › 제목 [일간|주간|월간]`. 근태 탭 안의 둘째 줄(`.at-bar`)은 없앴다. 주간, 월간 화면은 날짜 이동이 없어 ‹ 오늘 › 과 제목을 자리만 남기고 감춘다. '이 달 앱으로 보고 n일, 초과 합계 n시간'은 탭 줄 오른쪽 끝으로 옮기고 일간 달력에서만 보인다. 창 폭 440px 아래에서는 단추가 일 | 주 | 월. 2026-11-18 의 "근태 탭 제외" 결정(TOPBAR-NAV-SEARCH D1)을 뒤집은 것이다(docs/TOPBAR-NAV-SEARCH.md 11절).
- F4 XML 가져오기 삭제: ⋯ 메뉴 항목, 가져오기 창, 빈 캘린더 안내, 미이관 표시, 호스트의 파일 고르기와 이전 기록 감지(`LegacyXmlProbe.cs`, `pickImportXml`, `legacyXmlProbe`, `readLegacyXml`), 관련 시험과 루프(`legacy-xml-prompt`, `loop-import-ui`). 위키 `XML-가져오기` 는 `지운-기능` 으로 옮겼다.
- F5 열린 채 고르는 팝업은 열 때 한 번만 자리, 높이, 위아래 방향을 정하고 열려 있는 동안 다시 붙이지 않는다. 다시 잡는 것은 창 크기가 바뀔 때뿐(docs/POPUP-PLACEMENT.md). 고친 곳: 근태 일간과 주간의 [+ 과제 추가](`#atAddMenu`, `#awAddMenu`), 다른 사람 일정 고르기(`#peerPicker`), 일정 참여자 고르기(`#pcPk`, 명단 상자 높이 고정), 시각 고르기(`.tf-pop`, 바깥이 스크롤되면 닫는다), 장소 목록(`.loc-pop`), 보기 팝업(`#fbPop`).
- F6 공용 표 칸(`.dt-c`)이 `작성 중` 같은 뱃지와 글자 아래쪽을 자르던 것을 고쳤다. 잘림 경계만 위아래로 넓히고 같은 만큼 음수 여백으로 상쇄해 줄 높이는 그대로다.
- 주간 보고 과제별: 블록 머리의 `비우기` 단추를 없앴다(과제 빼기 ✕ 옆이라 지저분). 칸마다 `×` 는 마우스를 올리지 않아도 늘 보이고 그 칸만 비운다.
- F8 주간 보고 편집 머리를 한 줄로: `[‹ 목록] | 주간 보고 ‹ [기간 ▾] › 제목 … 전체 초기화 [수준][문단 모양][프리셋][톱니]`. 둘째 줄(기간, 제목, 전체 초기화)은 없앴고, 기간 단추는 전과 같은 주 고르기 달력을 열어 기간과 제목을 정한다(달에 걸친 주는 보고 있는 달 기준). 과제별에서도 기간 단추와 제목이 보이고 전체 초기화만 감춘다. 좁은 창에서는 한 줄을 지키며 제목 칸이 줄고 `주간 보고`, `제목` 글자를 감춘다(docs/WEEKLY-BLOCKS.md W12).
- F11 주간 보고 과제별: 전체 가져오기 뒤에는 목록 맨 앞 과제를 고른다(회의내용 화면이나 전체 초기화 뒤 빈 목록에서 가져와도 회의내용에 머물지 않는다).
- F12 주간 보고 가져오기에 일간 보고를 다시 넣었다(11/25 에 뺐던 것). 주 칸 줄 왼쪽의 굵은 글자 단추 `주간 보고 ▾` 를 누르면 두 줄 메뉴(`주간 보고`, `일간 보고`, 고른 줄 ✓)가 열리고, 고른 출처는 이 PC 에 계정별로 기억한다(처음은 주간 보고). 주간 보고는 전과 같다(편집 중인 주보다 앞선 주, 기본 지난주). 일간 보고는 편집 중인 주까지 고를 수 있고(기본 이번 주, 뒤 주는 꺼짐), 읽기 전용 폼에 제목 `<주 제목> 일간 보고 n일`, 진행사항(자유 메모 다음 과제마다 `[과제명]` 과 그 주 일간 글, 날짜 순, 같은 줄은 한 번이되 새 하위 줄이 따르는 머리 줄은 남김), 과제투입시간(과제별 합계와 합계)을 보여 준다. `← 전체 가져오기` 는 진행사항만 넣는다: 자유 입력은 진행사항 끝, 과제별은 과제마다 진행사항 끝(목록에 없는 과제는 블록을 더하고 시간은 이번 주 일간 합계, 못 찾은 글은 맨 앞 과제, 넣은 뒤 맨 앞 과제를 고름). 시간, 미처리사항, 차주계획, 회의내용은 그대로. 그 주 일간 보고가 없으면 `없음` 과 단추 꺼짐, 바닥 줄 `11/23~11/28 일간 보고 넣음`. 처음 여는 주의 자동 채움은 그대로다(docs/WEEKLY-BLOCKS.md W7).
- F13 근태 주간, 월간의 기간 단추를 맨 위 이동 줄의 날짜 자리로 올렸다(일간은 그대로 `‹ 오늘 › 제목`, `[일간|주간|월간]` 자리와 줄 높이는 그대로). 월간은 `실적 10/1 ~ 10/31 ▾` 를 첫 줄에서 옮겼고(누르면 전과 같은 날짜 칸 둘) 첫 줄에는 `[캘린더|인트라넷]`, `읽어 오기`, 읽은 결과만 남는다. 주간 목록은 기간 선택 상자(최근 3개월, 올해, 전체, 직접 지정)와 날짜 칸 둘을 없애고 글자 단추 `기간 8/26 ~ 11/26 ▾`(전체면 `기간 전체 ▾`)로 바꿨다. 누르면 띄움 칸에 빠른 고르기 세 줄(`최근 3개월`, `올해`, `전체`, 고른 줄 ✓, 누르면 바로 적용하고 닫힘)과 `직접` 날짜 칸 둘(바꾸면 바로 적용, ✓ 없어짐). 목록 줄은 `주간보고 n건`, 찾기, `작성`. 근태 창(상단바 없음)에서는 기간 단추가 목록 줄의 찾기 앞에 있고, 근태 탭 안에서 주간 보고를 편집하는 동안에는 숨는다(docs/TOPBAR-NAV-SEARCH.md 12절).
- F14, F15 주간 목록 기간과 근태 검색: F13 의 주간 글자 단추 `기간 … ▾` 와 띄움 칸을 걷고 그 자리(맨 위 날짜 자리, 근태 창은 찾기 앞)에 개인, 과제 탭과 같은 `⚲ 보기 전체 ▾` 필터를 뒀다(월간 실적 단추는 그대로). 주간 목록에 들어올 때마다 전체에서 시작하고 기억하지 않으며, 보고에서 목록으로 돌아올 때는 그대로다. 누르면 `목록에 보일 것`(`처음대로`, ×)의 `기간` 칸에서 `[전체 | 최근 3개월 | 올해]` 나 `직접` 날짜 칸 둘로 바로 거르고(창은 열린 채, 끝을 비우면 오늘까지, 시작을 비우면 처음 기록부터), 거르는 동안 단추에 조건(`최근 3개월`, `올해`, `3/2~4/30`)이 보이며 강조된다. 맨 위 `검색`(좁으면 ⋯ 의 검색)은 근태 탭에서도 보이고 `보고 검색` 창을 연다: 내 일간 보고(자유 메모, 과제별 줄의 과제명과 내용, 옛 보고는 보낸 글)와 주간 보고(제목, 진행사항, 미처리사항, 차주계획, 회의내용, 과제투입시간 과제명)에서 찾아 최근 것부터 보여 주고(날짜나 `주 제목, M/D ~ M/D`, `일간`/`주간` 표, 찾은 줄 강조, 주간은 `진행사항:` 같은 칸 이름), 누르면 검색 창을 닫고 그날 일간 보고나 그 주 주간 보고를 연다. 브라우저에서는 결과가 없다(docs/TOPBAR-NAV-SEARCH.md 13절, 14절).
- F16, F17, F18 작은 손질: 주간 목록 `목록에 보일 것` 창에서 `처음대로` 를 뺐다(머리에는 제목과 × 만, 다시 다 보려면 `[전체]`. 개인, 과제 탭 `달력에 보일 것` 의 처음대로는 그대로). 보고 입력 칸(일간 보고 칸, 주간 자유 입력, 과제별 칸, 회의내용)에서 Enter 를 연달아 눌러 줄이 늘 때 칸이나 목록이 커서 줄을 따라 내려가지 않던 것을 고쳤다(이미 보이면 움직이지 않는다). 과제 일정 등록, 수정 창은 제목 바로 아래 옅은 상자에 `과제`(고르기)와 `참여자`(이름 칩, `n명`, 사람 추가 아이콘) 두 줄을 왼쪽 라벨과 함께 뒀다. 과제 안내 글은 상자 바로 아래, 그 아래로 시작일, 종료일, 종일, 시각, 반복, 장소, 메모, 결과 순서다. 참여자는 전처럼 과제를 고르기 전에는 꺼져 있고 `n명` 은 참여자 칸 안 오른쪽에 붙는다(0명이면 숨김).
- F19, F20, F21: 과제 일정 등록, 수정 창을 사용자가 고른 시안 A 로 다시 만들었다(F18 은 시안 사진 이름을 헷갈려 다른 안을 만든 것). 상자 없이 모든 칸이 위 라벨이고 순서는 제목, 참여자, 시작일과 종료일, 과제, 종일과 시각, 반복, 장소, 메모, 결과다. 과제 칸 아래 안내 글과 바닥의 `이 과제를 내 과제에 넣은 사람 모두에게 보입니다` 를 뺐고 등록 알림도 `등록했습니다.` 만 나온다. 주간 보고 `← 전체 가져오기` 가 시간도 가져온다: 주간 보고 출처는 그 주 과제투입시간, 일간 보고 출처는 과제별 합계. 이미 있는 과제는 가져온 값으로 바꾸고(더하지 않음) 없는 과제는 그 시간으로 넣으며, 가져온 쪽에 없는 과제의 시간은 그대로다. 글 없이 시간만 있는 일간 보고 주도 가져올 수 있다(docs/WEEKLY-BLOCKS.md W7). 주간 보고 과제별의 빈 머리 글 줄을 없애고 블록 머리 줄(핀 앞)에 작은 글자 단추 `+ 머리 글` 을 뒀다. 누르면 진행사항 위에 다른 칸과 같은 모양의 한 줄 `머리 글` 칸(오른쪽 `×`)이 생기고 커서가 간다. 머리 글이 있는 과제는 칸이 보이고 단추는 숨는다. `×` 는 머리 글을 비우고 칸을 닫고, Enter 는 글을 둔 채 칸에 머물고, Esc 는 칸에 들어올 때 값으로 되돌린다. 이 PC 계정별 기억과 진행사항 `[과제명]` 위에 붙는 것은 그대로다(W4).
- F22 화면 머리 줄 통일: 과제 탭, 근태 주간 목록, 근태 월간 첫 줄이 공용 머리 줄(.scr-head) 하나를 쓴다. 세 줄이 같은 자리에서 높이 37px, 제목 18px 굵게와 옆 건수, 단추와 찾기 칸 37px, 주간 목록 `작성` 은 `+ 일정 등록` 과 같은 주요 단추(docs/TOPBAR-NAV-SEARCH.md 15절).
- F23 근태 [주간]이 목록 표 대신 한 달 화면(2026-11-27): 맨 위 줄이 일간처럼 `‹ 오늘 › 2026년 11월`(←, →, Home 으로 달 이동, 근태 창은 목록 머리 줄 맨 앞에 같은 ‹ 오늘 › 과 달 제목). 머리 줄은 `주간보고 n주`(그 달에서 보낸 보고나 임시 저장이 있는 주 수)와 `작성`(이번 주). 그 달 달력 줄마다 주 카드 하나(월~토): 제목, `M/D ~ M/D`, 상태(완료, 작성 중, 미작성), 과제별 시간 막대(주 합계가 막대 전체, 많은 순 5개까지 따로, 나머지와 5% 미만은 회색 `그 외 n개`, 이름은 들어갈 때만, 올리면 이름과 시간), 범례(긴 이름 말줄임, 두 줄까지와 `+n`, `그 외` 나 `+n` 을 누르면 그 주 과제별 시간 전체가 카드 안에 펼쳐짐), 오른쪽 큰 합계 `32 시간`. 쓰지 않은 주는 막대 대신 `작성`, 글만 있고 시간이 없으면 흐린 `시간 없음`. 카드를 누르면 그 주 보고가 열리고 위아래 화살표와 Enter 로도 연다. 달 합계는 없다. 달에 걸친 주는 두 달에 다 보이고 같은 보고라 제목, 상태, 시간이 같다. 처음 쓰는 걸친 주는 연 달을 따라 제목이 정해지고(12월 카드면 `12월 첫째주`, 11월 카드면 `11월 다섯째주`), 한 번 쓴 뒤에는 저장된 제목이 어디서 열어도 그대로이며, 바꾸려면 편집 화면 기간 달력에서 같은 주를 다른 달로 다시 고른다(정책 docs/CALENDAR-COMMON.md 2.1). 주간 목록 표와 쪽 넘기기, F14 의 `⚲ 보기` 필터, 목록 찾기 칸은 걷었고 여러 달 찾기는 맨 위 `검색`(보고 검색, F15)으로 한다(docs/TOPBAR-NAV-SEARCH.md 16절).
- 창을 옮긴 뒤(같은 화면 안이나 다른 배율 모니터로) 처음 여는 콤보 목록이 버튼에서 떨어져 뜨던 문제를 고쳤다. 위젯이 창 위치가 바뀔 때마다 WebView2 에 알린다(메인 창과 열람, 관리, 근태 창. docs/WEBVIEW-MOVE-NOTIFY.md).
- 반복 일정 삭제 확인 창(개인, 과제 탭)에서 버튼 셋이 한 줄에 못 들어가 둘째 줄로 밀리던 것을 고쳤다. 세 갈래 확인 창은 취소 단추를 숨기고 ×, Esc, 창 바깥 누르기로 닫는다(docs/CONFIRM-WRAP.md).
- F24~F27(docs/FEEDBACK-1126.md 3차): 새로 넣는 과제(공식 과제 추가, 일반 과제 만들기)의 처음 색은 내 과제들이 아직 안 쓴 팔레트 색 중 첫 색, 다 쓰였으면 가장 적게 쓴 색(이미 있는 과제의 색과 사용자가 고른 색은 그대로). 공식 과제의 과제 수정 창은 맨 위에 과제 이름을 굵게 한 번, 그 아래 사업명, 계약명, 발주처, 구분, 상태, 계약기간, 개발기간을 읽기 전용 줄로 보이고(사업명, 계약명이 과제 이름과 같으면 숨김, 빈 값은 미정, 색 뱃지 없음) 가는 선 아래 색상, 메모. 일간 보고 가져오기에서 [이전 보고]의 처음 날짜는 보고 날짜의 전날([개인 일정]은 보고 날짜), 고른 날짜는 창이 열려 있는 동안 유지하고 작성 취소 때 되돌린다. 근무시간 확인 기준은 정근 8, 야근 8, 반차 8(휴가 4 + 일정 4), 휴가 8(휴가 8)에 초과시간, 그 밖의 근태는 보지 않는다.
- F9, F10 주간 보고: `전체 초기화` 가 과제별에서도 보인다. 과제별에서는 과제 블록(시간 포함)을 모두 빼고 회의내용을 비우며, 자유 입력 쪽 글과 머리 글은 그대로다. 비어 있으면 꺼지고 확인 창과 되돌리기는 없다. 가져오기 탭의 주 칸은 `‹ [11/16~11/21 ▾] ›` 로, 가운데 단추가 맨 위 기간 단추와 같은 주 고르기 달력을 연다. 편집 중인 주보다 앞선 주는 모두 고를 수 있고(8주 하한 없앰) 편집 중인 주와 그 뒤는 꺼진다. ‹ › 는 한 주씩 옮기고 › 는 지난주에서 멈춘다. 기본은 지난주, 가져오기 달력은 제목을 고르지 않는다(docs/WEEKLY-BLOCKS.md W7, W12).
- 시험: 새 tests/popup-placement.test.mjs, tests/dt-cell-clip.test.mjs. 지움 legacy-xml-prompt, loop-import-ui. 고침 att-ui, scroll-stability, pc-event-inline, peer-picker, peer-picker-org 등.

## 🆕 2026-11-25, v0.30.0: 회의 14, 15번 주간 보고 과제별 입력과 가져오기(docs/WEEKLY-BLOCKS.md)

화면 기준 시안 docs/prototypes/weekly-ref-daily.html, 결정 이력 docs/FEEDBACK-1118-WEEKLY.md. DB 구조 23 에서 24(이관 조각 필요).

- 주간 편집에 입력 방식 둘: 자유 입력(지금 그대로)과 과제별. [프리셋] 옆 설정(톱니) 단추의 메뉴에서 고르고 이 PC 계정별로 기억한다(`tc_awForm:<계정>`, 처음은 자유 입력).
- 과제별 화면은 목록 + 편집: 왼쪽 과제 목록(색 점, 이름, 시간), [+ 과제 추가], 회의내용 한 줄, 합계. 가운데는 고른 과제 하나(핀, 시간 칸, ✕, [비우기])와 머리 글 한 줄, 진행사항, 미처리사항, 차주계획 세 칸. 칸의 × 는 마우스를 올리거나 포커스일 때만.
- 머리 글은 과제마다 이 PC 계정별 기억(`tc_awHead:<계정>`)이고 조립할 때 진행사항의 `[과제명]` 위에 붙는다.
- 가져오기(두 입력 방식 공용, 같은 날 둘째 판으로 단순화): 주 칸 `‹ 11/09~11/14 ›`(기본 지난주, ‹ › 로 8주 안), 그 주에 저장된 주간 보고를 미리보기와 같은 인트라넷 폼 모양으로 읽기만, 바닥에 `← 전체 가져오기` 하나. 누르면 그 주의 진행사항, 미처리사항, 차주계획, 회의내용을 이름이 같은 칸 끝에 붙인다. 과제별은 `[과제명]` 으로 나눠 과제마다(목록에 없는 과제는 더하고, 과제를 못 찾은 글은 첫 과제에), 자유 입력은 미처리사항을 넣지 않는다. 시간은 건드리지 않고 중복 거르기, 되돌리기, 확인 창이 없다. 그 주 보고가 없으면 `없음` 과 단추 꺼짐. 처음 판의 출처 [일간 보고 | 주간 보고], 칸별 [넣기] 단추, 주 칸의 8주 목록은 걷어냈다. 일간 보고는 처음 여는 주의 자동 채움으로만 들어온다. 예전 `← 이번 주 일간 보고`, `← 지난주 차주계획` 두 단추는 두 방식 모두에서 없어졌다.
- 미처리사항은 과제별로 보낼 때만 인트라넷 폼과 DB 에 쓴다. 자유 입력은 건드리지 않는다.
- 보낸 주를 과제별로 다시 열면 저장된 글을 `[과제명]` 머리 줄로 나눈다(`awSplitByTask`). 과제를 못 찾은 글은 그 칸 맨 앞 공통 글로 둔다. 과제별 원본(블록 구조)은 DB 에 저장하지 않는다.
- 기획과 다르게 구현한 것(사용자 수용)
  - 0시간이고 글도 없는 과제는 조립한 보고에서 뺀다.
  - 과제별에서는 기간, 제목 줄과 [전체 초기화]를 숨긴다. 주는 머리의 ‹ › 로 옮기고 과제마다 [비우기].
  - 처음 여는 주는 두 방식의 상태를 함께 만든다(자유 입력은 일간 보고와 지난주 차주계획, 과제별은 이번 주 일간 보고의 진행사항과 시간만).
  - 과제별에서 [+ 과제 추가]로 넣은 과제는 시간만 받는다(글은 빈칸).
- DB 구조 24: `cal_report_weekly.notendwork MEDIUMTEXT NULL`(meeting 뒤). NULL = 이 앱이 그 주의 미처리사항을 다루지 않았다(자유 입력으로 보낸 주, 구조 24 전). 정본 schema-calendar.sql, `DbGate.AppStructureVersion` 24, 데모 스크립트 구조 번호.
- 이관 조각 `db/deploy/migrations/v24-weekly-notendwork.sql`(23 에서 24, v20 과 같은 틀, 칸이 없을 때만 ADD COLUMN INSTANT, information_schema 로 형과 자리 검증, 다시 돌려도 안전, 옮길 데이터 없음, DELETE 와 GRANT 없음).
- `ReportDb.SaveWeeklyAsync` 에 `notendwork` 인자. null 이면 `COALESCE(VALUES(notendwork), notendwork)` 로 있던 값을 지킨다(회의내용과 같은 규칙). 주간 읽기 회신에 `notendwork`(NULL 은 null 그대로, 웹이 빈 글과 구별).
- `NetcusService`: `NetcusWeekReq.Notendwork`(null = 건드리지 않음), `WeekFill` 과 `INetcusHost.SaveWeeklyReport` 에 인자 하나, 새 글 채우기에 `set('notendwork', …)` 는 값이 있을 때만. `NetcusText.WeekModifyFillJs` 는 notendwork 가 null 이 아니면 수정 화면의 미처리사항 칸도 채우고, 길이 읽기에 notendwork 를 더했다. `MainWindow.xaml.cs` 는 웹 요청의 `notendwork`(문자열일 때만)를 넘긴다.
- 웹: 설정 메뉴 `awGear*`, `awSetForm`, 과제별 `awBlkRender`, `awBlkCompose`, `awBlkFromDaily`, `awBlkFromSaved`, 가져오기 `awImRender`, `awImAll`. 블록 머리, 시간 칸, 핀, 추가 목록은 일간 보고 창 부품을 다시 쓴다.
- 임시 저장 v3: v2 에 `form`('free' | 'blk')과 과제별 상태 `blk`(`{ tasks:[{catUid, name, prog, todo, plan, hours}] }`). v1, v2 는 그대로 읽고 자유 입력으로 연다. 두 방식의 초안은 따로, 회의내용은 같이 쓴다.
- 시험: 새 tests/weekly-blocks.test.mjs. 고침 attendance-host, attendance-weekly-web, weekly-upsert, release-sql, release-sql-sim, version-gate-host, code-ids-db, report-wiring, writing-assist, pc-event-inline, 실DB 루프 loop-attendance-weekly.

## 🆕 2026-11-20, v0.30.0: 근태 일간 보고 회의 피드백 7~12번(docs/FEEDBACK-1118-ATTEND.md, docs/ATTEND-DAILY-STATES.md)

별도 세션이 코드 기준 5c842f5 에서 만든 변경분을 feat/pc-event-inline 위에 커밋 909bb6c 로 옮겨 얹었다(글자 충돌 없음, 병합 절은 FEEDBACK-1118-ATTEND.md 끝). DB 구조 변경 없음.

- 7: 일간 보고 창 가져오기 출처 이름 "캘린더" 를 "개인 일정" 으로.
- 8: [전체 초기화] 자리에 [작성 취소](그날 임시 저장을 버리고 처음 상태로). 날짜 옆 상태 표시(작성 중, 완료, 수정 중)는 해당할 때만.
- 9: 일간 미리보기 탭 삭제(주간 미리보기는 그대로). 브라우저에서는 [보고]가 보낼 글을 클립보드에 복사.
- 10: 근태 선택지에서 조퇴, 지각, 지각+야근, 병가를 숨김(값과 저장, 검증은 그대로).
- 11: 고정 과제 핀(블록 머리와 [+ 과제 추가] 목록). 이 PC 계정별 localStorage 에 기억, 창을 열 때 빈 0시간 블록으로 깔림.
- 12: 0시간이고 내용 없는 블록은 보내지 않음(기타 포함).
- 상태 모델(미보고, 작성 중, 보고함, 보고 후 고치는 중)과 전이는 docs/ATTEND-DAILY-STATES.md 가 정본.
- 시험: attend-window-reuse, attendance-web, category-list-groups, report-wiring, scroll-stability, loop-attendance 고침.

## 🆕 2026-11-19, v0.30.0: 과제 일정 바로 고치기, 결과, 참여자(docs/PC-EVENT-INLINE.md)

시안 docs/prototypes/pc-result.html, pc-people-c.html. DB 구조 22 에서 23(이관 조각 필요).

- 과제 일정 상세 창에 참여자, 메모, 결과 세 칸. 수정 창을 열지 않고 그 자리에서 고친다. 글이나 머리 줄의 연필을 누르면 열리고 한 번에 한 칸만 열린다. 보기와 고치기가 같은 상자라 창과 아래 칸이 움직이지 않는다.
- 메모, 결과: [저장](Ctrl+Enter)이 그 칸만 보내고 [취소](Esc)는 묻지 않고 버린다. 값이 그대로면 보내지 않는다. 실패하면 칸을 연 채 글을 남긴다. 결과는 새 칸(2,000자)이고 머리 줄에 마지막으로 적은 사람과 시각이 보인다.
- 참여자: 그 과제의 참여자 명단에서만 고른다. 칸은 늘 한 줄(명단 순서 칩, 넘치면 +n). 고르기 창은 참여자 명단 창과 같은 목록에 체크와 [전체 선택] [전체 해제]를 더한 것이고, 닫을 때 달라졌으면 한 번 저장한다. 과제에서 나간 사람은 글 없이 흐린 칩과 흐린 줄로 남고 [전체 선택]에 들지 않는다.
- 등록 창과 수정 창에도 결과, 참여자 칸(과제를 바꾸면 참여자를 비운다). 과제 일정 검색이 결과도 찾는다. 최근 변경에 결과, 참여자 칸. 개인 일정에 등록은 결과와 참여자를 복사하지 않는다. 반복 일정은 일정 하나에 결과 하나, 참여자 한 벌.
- 관심 과제와 숨긴 과제는 읽기만(연필 없음). 빈 칸의 '메모 없음'과 메모 칸 안내 글(`#pcfMemo`, `#qaMemo` placeholder)을 없앴다.
- DB 구조 23: `cal_project_event` 에 `result`, `result_by_name`, `result_at`, 새 표 `cal_project_event_member`(event_id, user_id, added_at). 정본 schema-calendar.sql, grants-calendar.sql(SELECT, INSERT, DELETE). `DbGate.AppStructureVersion` 23.
- 이관 조각 `db/deploy/migrations/v23-pc-event-inline.sql`(22 에서 23, 다시 돌려도 안전, 옮길 데이터 없음, 끝에서 칸과 표 모양 검증).
- 호스트 새 명령 `projectCalendarPatch`(명령 열셋): `{ projectUid, eventUid, field: memo|result|members, expected, value, mutationUid }`. 판정, 잠금, 멱등은 projectCalendarSave 와 같다.
- 칸 단위 충돌: row_version 이 아니라 그 칸의 지금 값을 expected 와 비교한다. 다른 칸이 그사이 바뀐 것은 충돌이 아니다. 성공하면 row_version 이 오르므로 먼저 열어 둔 수정 창 저장은 지금 규칙대로 충돌한다.
- 읽기 회신에 `result`, `resultBy`, `resultAt`, `members`(inProject 포함). projectCalendarSave 에 result, members. 새로 더하는 참여자는 과제 명단에 있어야 하고(아니면 invalid) 이미 있던 사람을 남기는 것은 허용. projectCalendarSearch 의 LIKE 대상에 result. 이력(cal_project_change)은 바뀐 칸만, members 는 이름 배열.
- 웹: `pcDeOpen`, `pcDeSave`, `pcPatch`, 고르기 창 `pcPk*`, 칩 `pcChipsFit`, 나간 사람 끼우기 `pcRosterMerge`, 명단 창과 같이 쓰는 `pcmListHtml`, 아이콘 `ICON.pencil`.
- 시험: 새 tests/pc-event-inline.test.mjs. 고침 project-calendar-host, project-calendar-web, release-sql, version-gate-host, 실DB 루프 loop-project-calendar.

## 🆕 2026-11-19, v0.30.0: 사용자 피드백 묶음(docs/FEEDBACK-1118.md)

DB 구조, 배포 SQL, 호스트(C#) 그대로.

- 과제 고르기 상자(일정, 할 일 입력 #qaCat, 찾기 #sCatSelect, 내보내기 #expCat)를 optgroup 으로 공식 과제, 일반 과제, 기본 묶음(`catOptgroupsHtml`). 10/01 에 optgroup 을 걷은 이유(섞인 순서)는 묶음 순 고정(0.29.0)으로 사라졌다.
- 시각 고르기 `TF_STEP` 5 에서 10. 10분 단위가 아닌 예전 값은 그대로 보이고 저장된다.
- 하루 시간 일정 칩: 색 점 + 투명 바탕(!important)을 없애고 종일과 같은 띠. 개인 월간 막대, 열람 창 칩, 주간 과제별 줄, 과제 탭(`.pc-ev.timed`, `.pc-edot` 삭제). 시각 접기 문턱 112 에서 103(막대 칩은 자기 내용 폭이라 89). 관심 과제 시간 일정도 회색 점선 칸이 보인다(예전엔 투명이 덮었다).
- 사람 고르기 내 부서: 즐겨찾기, 최근에 나온 팀원도 빼지 않는다(G2 중복 제거 삭제). 다시 그린 뒤 포커스는 같은 구역(data-where) 먼저.

## 🆕 2026-11-17, v0.30.0: 공용 표(dtCreate)와 코드표 폭

docs/DATA-TABLE.md, 조사와 설계 docs/DATA-TABLE-RESEARCH.md. DB 구조, 배포 SQL, 호스트(C#) 그대로.

- 1단계 `dtFitWidth`: 상태, 구분 칸 폭을 코드표 이름 전부로 잰다(최대 160px, 걸러도 그대로). 과제 추가 창, 보기 모드, 관리 화면 공식 과제 목록, 연결 과제 고르기. 상태 점 색 규칙(`offStatusKind`: run, end, none, p0, p1, p2).
- 2, 3단계 `dtCreate`: 앱 안 공용 표(내용 폭 열, 머리 한 열 정렬, 두 열 사이 경계 끌기와 두 번 클릭 되돌림, 기억 안 함, 680과 360 열 줄이기, 묶음과 펼침 줄, 거르기는 hidden 만). 과제 추가 창, 관심 과제 추가 창, 공식 과제로 연결을 옮겼다. 관리 화면 공식 과제 목록의 전체 이전은 미룸.
- 병합 전 검토 고침: 단추 칸 포커스 테두리 잘림, 창이 포커스를 잃을 때 끄는 중이 남던 것, 연결 표의 잡히지 않는 경계선.
- 2차 범위: 관리 화면 공식 과제 목록(좁은 창 두 줄 카드를 열 줄이기로), 내 과제(정렬과 경계 끌기 없이 같은 부품), 근태 주간보고 목록(table 을 공용 표로, 정렬은 쪽 나누기 전 전체에)을 옮겼다. dtCreate 옵션 headAttrs, group.noFold, view, onSort, 열 attrs, rowHtml, dtGhostFix.
- 시안 E(2026-11-18 사용자 확정, 토스페이먼츠 개발자센터 표와 같은 꼴): 세로선 없음(머리줄에 마우스를 올렸을 때만 끌 수 있는 경계 선), 칸 사이 24px(680 미만 12px), 흡수 열 160~340px 와 내용 폭 열, 남는 폭은 오른쪽 끝, 줄 마우스 올림 강조. 표 단위 정렬 스위치 sortable(기본 끔, 내 과제와 연결은 끔). 본문 세로선 기능(vlines) 삭제.
- 실위젯 QA 고침: 오른쪽 맞춤 정렬 머리 마우스 올림 때 머리줄 높이 출렁임, 자리가 모자랄 때 계약기간이 먼저 잘리던 것(tightAlloc), 숨는 열 옆 경계선, 번호 열 정렬(주간보고 번호, 관리 목록 No, 관심 과제 No). 관리 목록은 정렬 중 끌기 손잡이를 흐리게 남기고 끌기는 막는다.
- 상단바 공유 이동 줄과 과제 일정 검색(2026-11-18 사용자 확정, docs/TOPBAR-NAV-SEARCH.md). 과제 탭만, 근태 탭은 그대로.
  - 상단바 `.nav`(#btnPrev, #btnToday, #btnNext, #btnTitle 과 #jumpMonth, #calViewSeg) DOM 하나를 개인 탭과 과제 탭이 같이 쓴다. 디스패치는 `navPrev`, `navNext`, `navToday`, `navSetView`, `navKey`, `navJumpValue`, `navJumpTo` 가 `PCAL.tab` 으로 가르고, 제목과 눌림과 ◀ ▶ 이름은 `navSync` 가 지금 탭으로 맞춘다(개인 renderGrid, 과제 pcRender). 과제 탭에서 #filterbar 는 visibility 로 자리를 남기고 감춘다(두 탭 상단바 자리가 같게). 다른 사람 일정(#btnPeerPick)은 과제 탭에서도 보인다. #btnSearch 와 ⋯ 접기 규칙은 두 탭이 같다.
  - 과제 화면 안 `.pc-bar2`(◀ 오늘 ▶, 연월, 월간 주간)를 없애고 메모 첫 줄 표시, 확인 시각, 새로고침을 `.pc-bar1` 의 [최근 변경] 앞으로. `pcSetView` 새로, `pcKeyNav` 는 `navKey` 를 부른다.
  - 과제 일정 검색: 과제 탭의 [검색]이 #searchModal 을 과제 모드로 연다(`srchShape`, `pcsOpen`, 왼쪽 과제 고르기 칸 #sProjSelect). 300ms 쉬고 `projectCalendarSearch`, 옛 회신 버림, 반복 일정은 오늘 이후 첫 회차(`pcsGoDate`), 결과 누름은 과제 달력 이동과 상세 창(`pcsGo`).
  - 호스트 새 명령 `projectCalendarSearch`(ProjectCalendarDb.SearchAsync, 명령 열둘): 읽기 스냅샷, 읽기 판정(ReadableProjectsAsync) 다시, SELECT 만, IN 과 찾을 말과 상한은 매개변수, LIKE ESCAPE '!'(LikeContains), 반복 먼저 최신순, 200건과 truncated. DB 구조, 색인, 권한, 배포 SQL 그대로.
  - 시험: 새 tests/topbar-nav-search.test.mjs. 고침 project-calendar-web, project-calendar-host, pc-recur, pc-watch, pc-watch-2, nav-layout-c, scroll-stability, 실위젯 루프 loop-project-calendar(과제 화면 안 이동 단추가 상단바로).

## 🆕 2026-11-16, v0.29.0: 보고 창 피드백 묶음(내 과제 열기, 근무시간 경고, 주간 보낸 뒤 다시 열기, 일정/할 일 창 고정)

docs/REPORT-FEEDBACK-1116.md. DB 구조, 배포 SQL 그대로. 호스트(C#)는 주석만.
- 일간, 주간 과제 추가 목록의 "+ 캘린더에 새 과제 만들기"를 "내 과제 열기"로 바꾸고 내 과제 창만 연다(과제 추가 창은 안 연다).
- 일간 [보고]: 정근, 야근 8, 반차 4 에 초과시간을 더한 근무시간이 과제 시간 합계와 다르면 confirmBox 로 한 번 묻는다(`AT_WORK_HOURS`, `atHoursMismatch`, 보내기는 `atSubmitGo` 로 분리). 막지 않는다.
- 주간 결함: [보고] 성공 직후 [목록], 창 닫기가 보낸 모양의 임시 저장을 지웠고(`awDraftFlushNow`), DB 기록 알림(`__reportWeeklySaved`, 호스트 Task.Run 저장과 재시도) 전에 다시 열면 처음 여는 주처럼 일간 가져오기 기본 목록으로 열려 더한 과제가 빠졌다. 알림까지 임시 저장을 남기고(`awSentKeep`), 다시 열면 그것을 처음 상태로, 성공 때 목록 캐시를 비운다. 알림의 임시 저장 비교가 제목 차이로 늘 어긋나던 것도 고쳤다.
- 일정/할 일 창: 새 기록 창을 열 때 일정 모양 높이로 min-height 를 묶어(`qaLockHeight`, `.qa-lock`) 유형을 바꿔도 크기와 자리가 그대로.
- 시험: attendance-web, attendance-weekly-web, attendance-host, task-add, personal-improve, report-hours-v22, ui-clarity, 실위젯 루프 loop-attendance A7.
- 일간 [← 불러오기](4-2): `ATE.blocks = atLoadBlocks()` 통째 교체를 `atLoadMerge` 로. 같은 과제(둘 다 catId 면 id, 아니면 이름) 블록만 덮고, 같은 과제 여러 블록은 첫 블록 하나로, 없던 과제는 넣고 `atSortBlocks` 가 자리, 불러오지 않은 과제와 과제 미정 블록은 그대로. 불러온 과제 미정 블록은 내용이 같은 왼쪽 미정 블록이 있으면 시간만 맞춰 두 번 눌러도 늘지 않는다. 덮이거나 들어간 블록은 반짝인다(`atFlash`). 주간 불러오기는 그대로 전체 교체.
- 근무시간 확인 창이 떠 있는 사이 날짜가 바뀌거나(창 복귀 새로고침, 다른 날짜 열기) 막는 블록이 생기면 [보내기]여도 보내지 않는다(0.29.0 배포 전 검토 P2-1).
- 실위젯 루프 loop-attendance, loop-attendance-weekly 를 지금 동작으로 고침(근태 창은 닫으면 숨김, 보고서 창과 `__rptSendArmed` 삭제, 구조 22 줄 payload, 주간 목록 기간 거르기, 월~토 제목, 보낸 뒤 `awSentKeep`).

## 🆕 2026-11-16, v0.29.0: 과제 목록 묶음 머리(보기 팝업, 근태 일간 주간 과제 추가, 월간 상자)

docs/CATEGORY-LIST-GROUPS.md(시안 docs/prototypes/category-lists-groups.html, 조사 docs/CATEGORY-LIST-SCREENS.md). DB 구조, 호스트(C#), 배포 SQL 그대로.
- 보기 팝업(개인, 다른 사람 일정 보기): 기록 수 순(`filterSorted`, 0건 구분선 `fb-gap`)을 없애고 `state.categories` 순서와 묶음 머리(`.fb-cgrp`). 머리는 `.fb-opt` 가 아니라 화살표, 전체 선택, 누름에서 빠진다. 공용 `catGroupWithHeads(items, gOf)`(찾기 뒤 보이는 줄로 개수, 번호 없는 줄이 있으면 머리 없음), `catGroupHeadHtml` 에 class 인자.
- 근태 일간 `atAddRender`, 주간 `awAddRender`: `atCkGrouped` 로 머리(`.at-grp`). 근태 창 payload 의 과제에 묶음 번호 `g`(`atBuildProjects`, `atNormProjects` 는 0~3 정수만 남김). 번호가 없는 옛 payload 는 머리 없이.
- 월간: 과제 상자 머리 `.as-boxh.grp-off`(라벨 `.check` 의 `!important` 글자색을 같은 힘으로 덮음, 실위젯 QA 에서 찾음), 기타 상자 일반 다음 첫 기본 과제 줄 `.rptm-it.defgap`. 보고서 내용 불변.
- 결함 후보 셋(내보내기와 보기 팝업의 삭제된 공식, 근태 이름 중복 거름)은 의도 또는 이름 키 구조라 고치지 않음(기획 §2).
- 시험: 새 tests/category-list-groups.test.mjs, 고침 filter-multi, pc-watch-2, attend-summary, attendance-web. report-hours-v22 의 임시 저장 시각 고정값(11-01)이 14일 보관(AT_DRAFT_KEEP_DAYS)을 넘겨 날짜에 따라 실패하던 것을 지금 시각으로.

## 🆕 2026-11-13, v0.29.0: 내 과제 묶음(공식, 일반, 기본), 같은 묶음 안에서만 순서 바꾸기, 휴가와 기타 고정과 합치기 막기

docs/CATEGORY-GROUPS.md(시안 docs/prototypes/category-groups.html 의 A'). DB 구조 22 그대로, 호스트(C#)와 인스톨러는 그대로. 배포 SQL 에 판 데이터 단계 하나를 더한다.

- 순서 규칙: `state.categories` 는 늘 공식(`source === 'db'`), 일반, 휴가, 기타 순이고 묶음 안은 배열 순서 그대로다. 묶음 번호 `catGroupRank(c)`(0 공식, 1 일반, 2 휴가, 3 기타. 이름은 앞뒤 공백을 뺀 `catNameKey`, 과제 하나만 보고 정한다), 정리 `catGroupNormalize(s)`(안정 분할, 제자리, 바뀌었나를 돌려준다, 멱등), 묶음 끝 넣기 `catGroupInsert(s, c)`, 묶음 범위 `catGroupRange(id)`, `catOrderable(c)`(공식과 일반만). 이 묶음은 `let state = …load()` 앞에 있다.
  - 이름이 휴가, 기타인 개인 과제가 둘 이상인 옛 데이터도 이름 묶음에 모은다. 앞의 것(기본 과제)이 늘 앞이라 정리를 거듭해도 기본 과제가 바뀌며 순서가 오가지 않는다.
  - 정리 자리: `ensureDefaultTasks` 끝(부팅 `__applyState`, 다시 읽기 reloadState 도 같은 주입, `load`, 가져오기 `applyImport` 의 정리, 초기화)이라 바뀌었으면 `__bootDefaultsDirty` 로 부팅 뒤 한 번 저장. 열람 창은 저장 없이 `catGroupNormalize(state)` 만. 일반 과제 추가(`addCategory`)와 공식 과제 편입(`subscribeDbCat`, 추가와 공식 과제로 연결 모두)은 `catGroupInsert`. 옛 중복 줄의 이름을 바꾸면 `updateCategory` 가 같은 저장에 정리를 싣는다.
- 내 과제 창(A'): 묶음 머리 줄 `.cat-grp`(`off` 옅은 파랑, `own` 표 머리 회색, `def` 바탕 없이 위 2px 선, 글은 "공식 과제 n" 꼴), 줄의 "공식" 표 없앰("삭제됨"만 남음). 휴가와 기타 줄은 ⠿ 와 ⋯ 자리를 빈 칸으로 둔다(격자 그대로). 줄은 `data-grp` 를 갖는다.
- 순서 바꾸기는 묶음 안에서만: 끌기는 `ordDragInit` 의 `rows(src)` 가 같은 `data-grp` 줄만 주고 `canStart` 가 휴가, 기타를 막는다(다른 묶음 위는 선 없음, 놓아도 그대로). ⋯ 순서 단추는 묶음 끝에서 꺼지고(`catGroupRange`), `catReorder` 는 묶음 안으로 자르며, 묶음 끝으로 옮긴 줄은 다음 묶음 머리 줄 위에 선다. `moveCategory` 가 마지막 관문(다른 묶음, 휴가와 기타 거부). 키보드 단축키는 없다(⋯ 메뉴와 Enter 만).
- 합치기, 옮기기, 연결 양쪽 막기: `openCatMoveModal`(출발이 휴가, 기타면 열지 않음, 대상에서 뺌), `moveCategoryData`(출발이나 대상이 기본 과제면 null), `catMenuOpen`, `catMenuHtml`(기본 과제는 합치기 항목 없음), `openRelinkPick`, `rlpChoose`(기본 과제에 짝을 짓지 않음). `renderRelink` 와 `runRelink` 는 이미 거른다. 공식 과제로 연결의 대상은 공식 과제뿐이라 휴가, 기타가 대상이 될 수 없다.
- 판 데이터 단계 `db/deploy/data/0.29.0-category-groups.sql`(계획 판 0.29.0, 배포 판이 다르면 파일 이름과 머리를 그 판으로): `cal_category.sort_order` 를 사람마다 묶음(`source = 'db'` 0, `TRIM(name) = '휴가'` 2, `'기타'` 3, 그 밖 1), `sort_order`, `uid` 순으로 0 부터. 순서가 바뀌는 사람만 `cal_user_rev` +1(먼저, 같은 트랜잭션), 키 칸 WHERE, 한 표 UPDATE 와 창 함수 파생 표, 임시 표와 저장 프로그램 없음(0.28.0 과 같은 꼴). 리허설은 DB-RELEASE-OPS §5.4.
- 시험: 새 `category-groups`(§4 의 소비처, 묶음 끝, 휴가와 기타, 합치기와 연결 양쪽, 새 과제 자리, 부팅 정리 멱등, 열람 창, 가져오기와 변이 8개). `category-order`, `my-tasks-ui`, `task-add`, `default-tasks` 를 묶음 순서로 고쳤다(공식 표 시험은 "표 없음"으로, 기본 과제 ⋯ 메뉴 시험은 "⋯ 없음"으로). `release-sql` 에 데이터 단계e~g 와 변이 R60~R62.

## 🆕 2026-11-13, v0.29.0: 자정에 달력의 오늘 표시 옮기기, 켜 둔 채 날이 바뀌면 알림 목록 다시 보내기

docs/DAY-ROLLOVER-FABLE.md(구현 기준, docs/DAY-ROLLOVER.md 는 보류). DB 구조, 호스트(C#), 인스톨러는 그대로.

- 오늘 표시: `todayYmd` 옆에 `DAY_CELLS`, `dayMark`, `dayArm`, `daySync`, `dayTick`, `dayInstall`. 칸을 다시 그리지 않고 이미 그려진 칸의 `today` 클래스와 읽어 주는 이름의 날짜 부분(`calAria(ds, '')` 와 `calAria(ds, ds)` 의 앞부분 바꿔 끼우기, 앞부분이 다르면 이름은 그대로)만 옮긴다. 대상은 개인 월간 `.cell`, 개인 주간 머리 `.wr-hd`, 과제 월간 `.pc-day`, 과제 주간 머리 `.pc-whday`(`data-hdate`), 근태 일간 `.at-day` 이고 주간 몸통(`wr-c`, `pc-wday`)과 주 고르기 달력(`cal-pkc`)은 뺀다. 계기는 다음 자정 + 1초(하한 1초) 타이머 하나(걸기 전에 늘 지운다, 예약을 먼저 걸고 맞추기는 try/catch)와 창 복귀(`visibilitychange` 보임, `focus`, `pageshow`), `pagehide` 는 예약을 지운다. 부팅 끝에서 `dayInstall()` 한 번, 따로 뜨는 창(`SUBWIN`)은 안 한다(메인 창, 브라우저, 열람 프레임만). `calCellCls` 에 "오늘 표시를 받는 칸을 더하면 DAY_CELLS 도 고친다" 주석. 시험 새 `today-mark`(문서의 시험 13개와 변이 9개, 기준은 "표시만 옮긴 칸이 같은 날짜로 새로 그린 칸과 같다").
- 알림 끊김: 웹은 오늘부터 모레까지의 알림 목록을 부팅, 저장, 재연결, 테마 변경 때만 보내서, 편집 없이 켜 두면 그 뒤 일정의 알림이 뜨지 않았다. `pushReminders` 가 메인 창에서 보낸 날을 `dayRemSent` 에 적고, 자정 타이머와 창 복귀의 `dayRemCheck` 가 그 날과 오늘이 다르면 한 번 다시 보낸다. 열람 프레임과 따로 뜨는 창은 적지도 보내지도 않는다. 호스트는 같은 키의 단계, 창, 확인을 지키므로(Reminders.cs `reminderSync`) 알림이 겹치지 않는다. 기간 +7일은 절전 실측 뒤에 정한다. 시험 `today-mark` R1~R3 과 변이 둘.

## 🆕 2026-11-11, v0.28.0: 일정과 할 일 순서 바꾸기(⠿ 끌기, Alt+↑↓), 배너 [변경내역] 없앰(F1), 그림 넣은 뒤 포커스(F6)

docs/ITEM-ORDER.md(시안 docs/prototypes/day-panel-order.html 손잡이 자리 1번). DB 구조 22 그대로(`cal_entry.sort_order`, `cal_todo.sort_order` 가 이미 배열 자리를 저장한다).

- 순서 규칙은 배열 자리 하나: `itemOrderCmp(kind, a, b)`(`ordKey`, `ordIndexOf`). 발생 복제본도 id 로 원래 자리를 찾고, 내 겹(`_mine`)은 열쇠를 따로 둔다. 자리표는 배열이 바뀌면(찾은 자리의 항목이 다르면) 다시 만든다.
  - `entrySort`, `todoZoneCmp` 를 이것으로 바꿨다(호출부는 그대로). 종일 먼저, 시각순, 중요 먼저, 끝낸 것 아래가 없어졌다.
  - `pmCellCmp` 는 일정 다음 할 일(각각 배열), `segSort` 는 여러 날 막대 위 그대로이고 나머지는 일정 다음 할 일(배열). 주간 줄(`renderWeekRows`)은 `pmCellCmp`, 검색 결과(`groupByDateHtml`)와 날짜 패널은 `entrySort`(배열). 날짜 패널의 따로 정렬(`slice().sort(entrySort)`)을 뺐다.
  - 일간보고 [캘린더 가져오기](`collectReportData`)는 원래 배열 순서로 돈다(손대지 않음).
- 날짜 패널 손잡이 ⠿(`dpGripHtml`, 열람 창 없음): 카드 `.card-top` 맨 앞, 할 일 줄 체크 앞(`opts.panel`만). 눌리는 영역 24px, 늘 보인다.
- 끌기(`dpOrderInit`)는 내 과제 순서 바꾸기와 같은 손이고 같은 클래스(`.cat-drag-ghost`, `.cat-drag-src`, `.cat-drop-before/after`, `body.cat-dragging`)를 `#dpBody` 에도 걸었다. 5px 문턱, Esc, pointercancel, 창 blur 는 취소.
  - 끄는 동안 `DP.dragAll` 로 접힌 일정을 다 펴고(더 보기 감춤) 놓거나 취소하면 되돌린다. 본문 위아래 끝 40px(위는 붙은 일정 머리 높이만큼 더)에서 자동 스크롤.
  - 놓기는 `dpOrderApply`: 보이는 목록의 끼워 넣을 자리를 보이는 이웃의 앞(뒤)으로 바꿔 `orderMoveRel` 로 배열에서 옮기고 `save()`, 달력과 패널을 다시 그린다. 그날 안 보이는 항목의 상대 순서는 그대로.
  - 키보드 `dpOrderKey`: 카드나 할 일 줄 안에 포커스가 있으면 Alt+↑/↓ 한 칸, 접힌 자리로 내리면 더 보기를 연다. 포커스는 옮긴 항목의 같은 자리(수정, 할 일 제목 등)로.
  - 끌기 손을 공용 `ordDragInit(o)` 하나로 모았다. 내 과제, 공식 과제 목록(클래스 앞머리 `off`), 날짜 패널이 같이 부르고 5px 문턱, 복제본, 놓을 자리 규칙, 취소, 자동 스크롤, 정리는 한 곳뿐이다(사본이 셋이라 규칙이 갈라졌다). 저장은 각자(`catReorder`, `offOrderMove`, `dpOrderApply`). 시험 item-order 에 사본 없음 검사와 놓을 자리 변이를 더했다.
- F1: 업데이트 배너의 [변경내역](`#updNotes`)과 `#updNotesModal`, `dataset.notes`, `.upd-nv`, `.upd-nbody` 를 걷었다. 버전 글, [지금 업데이트], ✕ 는 그대로.
- F6: 그림 칸 메뉴로 넣은 뒤와 Ctrl+V 로 넣은 뒤 모두 `rptMFocusBack`(rptMBind 안). 칸이 넣는 동안, 그리고 견본이 늦게 와 다시 그려져도 5초 동안 지켜보다가 포커스가 body 로 빠졌으면 칸 단추로 돌린다.
- 배포 SQL 의 판 데이터 단계(2026-11-12): `release-sql.ps1` 이 `db/deploy/data/*.sql` 중 머리 `-- @data version=X.Y.Z` 가 만드는 버전과 같은 것을 끝 확인 뒤, 열기 앞에 넣는다. 감싸개가 `app_latest_version` 을 숫자로 견주어 `@data_go` 를 정하고(빈 값은 낮음, 모양이 아니면 1146), 바꾸는 문장은 모두 그 조건과 키 칸 WHERE 를 쓴다(조립기가 검사, 위반은 종료코드 3). 첫 단계 `0.28.0-item-order.sql` 은 사람마다 `cal_entry.sort_order`, `cal_todo.sort_order` 를 0.27.0 화면 순서(`entrySort`: 종일, 시작 시각 '99:99', 만든 시각 / `todoZoneCmp`: 중요, 안 끝낸 것, 만든 시각, 동률은 sort_order, uid)로 0 부터 다시 매기고, 순서가 바뀐 사람은 같은 트랜잭션에서 먼저 `cal_user_rev` 를 1 올린다(열린 0.27.0 앱은 저장 충돌 뒤 다시 읽는다). 창 함수 파생 표의 한 표 UPDATE 라 1093, 1175 가 없다. 구조 22 그대로, Setup(sha b649ac94) 재빌드 없이 SQL 만 다시 조립했다. 시험 release-sql 데이터 단계 a~d, 개발 DB 사본 리허설(DB-RELEASE-OPS §5.4).
- 시험: 새 `item-order`(17). 옛 정렬을 못 박던 시험을 새 규칙으로: `day-panel-fold`(5개가 배열 순서, 카드와 강조 시험은 더 보기를 연 뒤), `month-todo-close`(칸 순서, 할 일만 보기), `personal-panel`(pmCellCmp 단위, 칸 순서, 패널 할 일 ★ 와 완료로 자리 그대로, 변이 M④ 를 "중요 먼저 되살리기"로), `peer-overlay-redesign`(내 겹 순서, 변이가 섞임을 잡게 픽스처에서 내 일정 하나를 맨 앞으로), `pc-watch-7`(카드 글줄에서 ⠿ 제외). F1 로 `#updNotesModal` 을 경계로 쓰던 `admin-hub`, `user-login` 은 `#importModal` 로.
- 검토 P2 고침(같은 판):
  - 부팅 주입 결과: `__applyState` 가 적용하면 true, 안에서 실패하면 false 를 돌려주고, `BootFromDbAsync` 의 주입 스크립트는 `===false?'err':'ok'` 로 가른다. 예전에는 안쪽 catch 가 삼켜 늘 'ok' 라 화면은 옛것인데 `_calSnap` 이 바뀌었다. 시험 boot-snap-order(반환값과 변이 둘).
  - 실행 취소 자리: 지우기 전 배열 자리를 잡아 `restoreEntry(e, idx)`, `restoreTodo(t, idx)`(`restoreAt`)가 그 자리에 되돌린다(배열보다 크면 끝). 날짜 패널 일정 삭제와 반복 전체 삭제, 할 일 상세 [삭제], 할 일 수정 창 [삭제] 네 곳.
  - 날짜 패널 끌어 놓기는 줄 번호 대신 놓을 대상 id 와 앞뒤로(`dpOrderApplyRel`, `orderMoveRel`). 8일 넘는 주간 반복이 한 날 두 번 그려지면 한 칸 어긋났다. Alt+↑↓ 는 그대로 `dpOrderApply`.
  - `ordIndexOf` 빠른 길(자리표 그대로인데 없음)은 내 겹(`m:`) 열쇠만. 제자리 교체로 길이가 같은 배열에서 새 id 를 못 찾던 것.
  - 월간 큰 그림(`scheduleImagePreview`)은 줄을 세워 동시에 둘까지(`rptMPrevPump`), 문서 다시 그리기는 한 프레임에 한 번(`rptMPrevPaint`, rAF 없으면 setTimeout 0). 다시 열 때(`rptMOpen`)와 월간을 떠날 때(`atKindSet`) 비우고(`rptMPrevReset`, 늦은 회신은 버림), 다시 들어오면 다시 받는다(`rptMPrevReload`). 견본 대체는 그대로.
  - F6 `rptMFocusBack` 은 사용자가 누르거나(pointerdown) 키를 치면 지켜보기를 멈춘다. 빈 곳을 눌러 포커스가 body 로 간 뒤 늦은 다시 그리기가 칸으로 끌어오던 것.
  - 시험 item-order 에 런타임 여섯(실행 취소 자리, 반복 두 번 끌기, ordIndexOf, 큰 그림 줄, F6 멈춤 둘)과 정적 둘, 변이 일곱. default-tasks 의 실행 취소 변이 앵커를 새 꼴로.

## 🆕 2026-11-11, v0.28.0: 월간 미리 보기 그림 선명하게(F2), 개인 일정 등록 뒤 저장 충돌 고리(F3)

docs/ITEM-ORDER.md §5 의 F2, F3. DB 구조 22 그대로.

- F2: 미리 보기가 그림을 문서 폭(약 566pt)으로 그리면서 긴 변 360 견본이 흐렸다. 호스트 명령 `scheduleImagePreview { id }` 를 더했다(`ScheduleImageDb.PreviewAsync`, `ScheduleImageCodec.PreviewAsync`). 긴 변 1600 이하이고 1.5MB 안이면 원본 바이트 그대로, 크면 줄이고 PNG 는 PNG(글자와 가는 선이 JPEG 에서 번진다), 상한을 넘거나 JPEG 원본이면 JPEG 90, 85, 그래도 넘으면 긴 변 1200.
  - PC 사본 `schedule-images\preview\<sha256>.png|jpg`(원본을 그대로 쓸 때는 두지 않는다), 색인 정리(Prune)가 함께 지운다. 끊기면 견본과 같이 그 로그인의 색인과 원본 사본으로 만든다(stale).
  - 웹: `__rptMPrevs`(sha256 → data URL), `rptMImgPrevLoad`, `rptMImgSrc`(큰 그림, 없으면 견본). 문서 미리 보기와 크게 보기가 쓴다. 왼쪽 작은 칸은 견본 그대로, `rptMImgFitStyle` 그대로.
  - 메인 창 스위치, `ScheduleImageDb.Commands`, `RPTM_HOST_CMDS` 에 더했다. 관리 창, 열람 창 목록에는 없다.
- F3: [개인 일정에 등록] 뒤 개인 스냅샷 다시 읽기(`BootFromDbAsync`)가 실패하면 스냅샷 rev 가 서버보다 하나 뒤라 다음 개인 저장이 모두 "다른 곳에서 먼저 수정되었습니다" 였다. 복사 회신의 `personalRev` 를 `ProjectCalendarReply.PersonalRev` 로 넘기고, 다시 읽은 뒤에도 스냅샷이 그대로면 `CalendarSnapshot.AfterOwnCopy` 로 rev 만 맞춘다.
  - 맞추는 것은 복사 rev 가 스냅샷 rev + 1 일 때만이다. 사이에 다른 PC 저장이 끼었으면 그 충돌은 진짜라 그대로 둔다. 맞춘 뒤의 다른 PC 저장도 rev 검사(1c)가 잡는다.
  - 새 일정이 다음 저장에서 지워지지 않는 근거: 저장의 삭제는 스냅샷 번호 맵(`entNo` 등)에 있는 행만 돈다.
  - 웹: 회신에 `personalReloaded: false` 가 오면 토스트를 "개인 일정에 등록했습니다. 화면에는 다시 읽은 뒤에 보입니다." 로. 다시 읽기 실패 자체는 전처럼 `__applyStateError` 가 상자와 재시도로 알린다.
- 시험: `schedule-image`(⑦ ⑧, 변이 SI23), `monthly-report`(MW8 에 큰 그림 대체와 실패 때 견본), `project-calendar-host`(F3 와 변이), `project-calendar-web`(안내 토스트). 실DB `db-schedule-image`(미리 보기 그림 절), `db-project-calendar`(F3 세 경우)는 아직 돌리지 않았다.

## 🆕 2026-11-11, v0.28.0: 월간 SW/HW 를 바꿀 때 왼쪽 과제 목록이 출렁이던 것

- 0.27.0 배포 뒤 사용자 지적. HW 에서 그림 칸 자리(`[data-slot]`)를 `hidden`(display:none)으로 빼서 줄 높이가 달라졌다. `ghost`(visibility:hidden)로 자리는 남긴다. 실위젯에서 SW, HW 모두 과제 상자 187px, 줄 46/47px, 기타 상자 위치 같음.

## 🆕 2026-11-10, v0.27.0: 배포 전 점검(QA) 고침과 미리 보기를 Word 문서 치수로

점검 기록 `docs/RELEASE-0.27.0-QA.md`. 첫 버전 갱신(8b3b3a3)이 실DB 루프와 실위젯 점검 없이 나가 다시 점검했다. DB 구조 22 그대로.

- (P1) 월간 출처 [캘린더]: 주간 보내기(`awBuildSubmit`)가 줄 앞 공백을 `&nbsp;` 로 바꾼 글이 DB 에 그대로 있다. `rptMWeekFromRow` 가 `atDecode` 로 되돌린다(주간 편집 `awFromSaved` 와 같음). 0.26.0 부터 있던 결함. 저장 때 빼는 것은 다음 판 논의(옛 행이 남아 읽기 쪽 되돌리기는 계속 필요).
- (P2) 머리 꼬리 `reHeadTail`: 첫 `]` 뒤가 기간, 시간, 쌍점, 대시와 숫자일 때만 머리. `[완료] 설계서 제출` 은 본문(0.26.0 과 같음).
- (P2) DOCX 그림도 과제당 첫 장(`ScheduleImageDb.ImagesForExportAsync`, DB 길과 사본 길). 0.26.0 에서 여러 장 넣은 과제.
- (P2) 알림 단추 `quiet`: [폴더 열기] 뒤 "되돌렸습니다" 가 뜨지 않게.
- 미리 보기(`rptMPreview`, `.rptm-sheet`)를 DocxWriter 수치로: 종이 16838 twip, pgMar, 표 폭(13788, 14726), gridCol/20pt, 줄마다 trHeight(`data-tr`), tblCellMar 0/108, 줄 간격 13.3pt(240 auto, 맑은 고딕), 테두리 sz 4, HW 과제명 sz 21, 표 사이 빈 문단, 그림 `rptMImgFitStyle`(FitImage 와 같은 계산)과 가운데. `rptMFit` 분모 16838/15. 같은 payload 로 DOCX(LibreOffice) 와 대조해 편차 0.5pt 이내(dist/qa-morning/preview-vs-docx).
- 실DB 월간 루프(`loop-monthly-report`) 기준을 v7 로(머리 체크 둘과 주간보고 제목 넣기 체크, 기록 없는 달은 첫 과제를 잠깐 켜서 확인). `run-loops.ps1` 목록에 월간 루프 둘 추가.
- 다음 판: 주간 저장 때 `&nbsp;` 빼기 논의, "개인 일정에 등록" 직후 다시 읽기 실패 시 rev 가 어긋나 저장이 계속 충돌하는 것(새로고침하면 풀림), 그림 붙여 넣기 뒤 포커스가 칸으로 돌아오지 않는 것.

## 🆕 2026-11-10, v0.27.0: 월간 그림 칸 메뉴(시안 A, 파일 고르기와 붙여 넣기)

시안 `docs/prototypes/monthly-img-paste.html` 의 A안. DB 구조와 호스트 그대로(명령 추가 없음).

- 빈 그림 칸(`data-act="imgAdd"`)을 누르면 바로 파일 창이 아니라 띄움 칸 `#asPop` 의 메뉴 모드(`asPopOpen('img', 단추, 과제)`, 구역 `data-pk="img"`, role=menu)를 연다. 항목은 [파일 고르기](file), [붙여 넣기 `Ctrl+V`](clipboard) 둘. 새 팝업을 만들지 않고 자리, 바깥 누르기, Esc 닫기와 포커스 돌려주기는 날짜 칸과 같다. `#asPop` 은 role=dialog 가 아니므로 비모달 팝업 목록(month-todo-close)은 그대로.
- `asPopOpen` 에 연 단추(`__asPopB`)와 과제(`__asPopImg`)를 둔다. 열면 첫 항목에 포커스, 위아래 화살표, Home, End 로 이동, Tab 과 Esc 는 닫고 칸으로. 열린 사이 칸을 다시 그리면 새 빈 칸에 다시 붙고, 그림이 생기거나 막히면 닫는다. HW 로 바꾸면 닫는다. 칸에 `aria-haspopup=menu`, `aria-expanded`, `aria-controls=asPop`.
- 메뉴 안의 Ctrl+V 는 메뉴를 연 과제로 붙여 넣는다. 줄에 마우스를 둔 Ctrl+V 는 예전 그대로. 막힌 칸(끊김, 거부, 넣는 중, disabled)은 메뉴를 열지 않는다.
- 클립보드에 그림이 없을 때 붙여 넣기를 흐리게 하는 것은 하지 않았다. 호스트는 PNG 데이터, 파일 하나, 비트맵 순으로 읽어 `Clipboard.ContainsImage` 하나로는 맞게 가릴 수 없다. 대신 호스트 거절 문구("클립보드에 그림이 없습니다. 그림을 복사한 뒤 붙여 넣으세요.")가 토스트로 그대로 보인다.
- 빈 칸 풍선은 `개발 일정 그림(파일, Ctrl+V)` 에서 `개발 일정 그림` 으로 줄였다.
- 시험: monthly-ux-v2(메뉴 검사기 checkImgMenu 와 변이 넷, 그림 흐름은 메뉴를 거쳐 파일), monthly-report MW8(메뉴를 거쳐 파일), attend-summary(띄움 칸 구역에 img), admin-hub(☰ 뒤 보이는 role=menu 가 없음으로 좁힘). 위키 월간-보고 개발 일정 그림.

## 🆕 2026-11-10, v0.27.0: 피드백 3건(내 과제 ⋯ 메뉴 잘림 B안, 들여쓰기 28칸, 일간 패널 접기 삭제)

기획 [docs/TASK-ADD-UX.md](docs/TASK-ADD-UX.md) §6(D19~D21), 시안 `docs/prototypes/my-task-menu-proto.html`. DB 구조와 호스트 그대로.

- 내 과제 ⋯ 메뉴(`.cat-menu`): 줄 안 absolute 에서 화면 기준 `position:fixed` 로. `catMenuPlace(m, btn)` 이 ⋯ 오른쪽 끝에 맞춰 아래, 모자라면 위, 둘 다 모자라면 화면 안(8px)으로 놓는다. 메뉴 DOM 은 그대로 줄 안이라 키보드, focusout, 바깥 누르기 처리는 바뀌지 않았다. 문서 캡처 scroll(메뉴 안 스크롤 제외)과 window resize 에 닫는다. `.cat-menu.up` 과 `.cat-menu-grp` 는 지웠다.
- 순서 넷은 한 줄 그림 단추 `.cat-menu-ord`(role=group, 단추는 role=menuitem, data-catdo top/up/down/bottom 차례, title 과 aria-label). 순서 줄 안 좌우 화살표도 이동. 메뉴 높이 299px 에서 186px(800x600 창, 일반 과제 기준).
- 문단 모양 들여쓰기 `IND_MAX` 20 에서 28(4칸 단위 7수준). 표는 localStorage 만 쓰므로 옛 표는 그대로 읽힌다.
- 근태 일간 머리 줄 `#atFold`(패널 접기)와 `atToggleFold`, `ATE.folded`, `.at-fold`, `.at-ed-body.folded` 를 지웠다. 패널 폭은 끌개(`--atpw`)로만.
- 시험: task-add(메뉴 차례, 런타임②b 자리와 닫기, 변이⑨⑩), category-order(순서 단추), att-ui, attendance-web, writing-assist(접기 없음, IND_MAX 28).

## 🆕 2026-11-10, v0.27.0: 근태 취합을 월간 보고 문서 하나로(화면 개편, 텍스트 다이어트), 양식 SW/HW, 그림 과제당 1장

기획 [docs/MONTHLY-UX-V2.md](docs/MONTHLY-UX-V2.md)(시안 `dist/proto/monthly-ux-v2.html`), HW 실측 [docs/MONTHLY-TEMPLATE-HW.md](docs/MONTHLY-TEMPLATE-HW.md). DB 구조 그대로.

- 웹 배치(v2 를 위젯에서 본 뒤 v4 로 조정, MONTHLY-UX-V2 결정 14~21): 왼쪽 패널(`#asLeft`)과 끌개, 문서 설정 띠(`#asBand`)를 없앴다. 윗줄 `#asTop` 은 불러오기만(`실적 M/D ~ M/D ▾` 글자 단추 `#asActBtn`, 출처 [캘린더 | 인트라넷], 읽어 오기, `✓ n주`). 결과 칸 `#asOutCard` 맨 위 탭 `#asOut`, 그 아래 머리 `#asHead`: 문서 탭은 `보고서 양식 [SW | HW]`, 작성 `#asDateBtn`, SW 만 계획 `#asPlanBtn`, DOCX 저장. 글 탭은 [서식]과 복사. 날짜 상자는 띄움 칸 `#asPop` 하나(구역 act, date, plan, fmt, role=dialog 아닌 내림 칸)에만 있고 바깥, 같은 단추, Esc 로 닫힌다. 계획 ↺ 와 이름 줄 없앰. 왼쪽 상자(과제, 기타, 미식별)는 문서 탭에서만.
- 기본값(`rptMPlanDefault`, `rptMFresh`): 작성일 = 실적 마지막 날, 계획 = 실적 끝이 든 주의 다음 주 월요일 ~ +39일(6주째 금요일). 실적 기간을 바꿔 새로 열 때 다시 계산하고 같은 기간 다시 읽기는 고친 값을 둔다. 예전 규칙(작성일 오늘, 계획은 실적과 같은 주 수)은 버렸다.
- 강조(`asStageSync`): 읽기 전 읽어 오기 primary, 상자와 종이 자리 빈 아이콘, 저장 disabled. 읽은 뒤 저장(글 탭은 복사) primary. class 만 바꾼다.
- 기타: 칩 대신 과제와 같은 체크 줄, 이 기간 글이 있는 개인 과제만(`rptMEtcShown`), 머리 `켠 수/전체`.
- v6(결정 22~25): 취합은 월간 보고 문서 하나만. 결과 형태 탭 `#asOut`, 과제별 글 미리 보기(`#asText`, `#rptOut`), 복사, 서식 칸과 글꼴(`#rptFont*`, 숨긴 `#rptMarker*`)을 걷고, 함수 `buildReport`, `buildReportText`, `buildReportHtml`, `copyReport`, `renderNetcusWeeklyPreview`, `atSumOutSet`, 글꼴 묶음(`REPORT_FONTS`, `reportFontGet/Set` 등)을 지웠다. 근태 일간 가져오기와 월간 실적이 쓰는 `parseNetcusWeekly`, `buildNetcusWeeklyText`, `collectReportData`, `reportRowBodyText` 등은 남겼다. 머리 줄에 `☑ 주간보고 제목 넣기`(`#rptmWeekHead`, `asWeekHeadSet`: `weeklyFlat`/`tc_weeklyFlat` 그대로, 다시 읽지 않고 `rptMBuildWeek` 만 다시 만듦). 미식별 콤보 처음 값 이름 "미선택". 호스트 진행 알림 `__netcusStatus` 는 그릴 곳(`#rncProg`)이 없어져 아무것도 하지 않는다(읽는 중 표시는 윗줄 글).
- 텍스트 다이어트: 기록 없음 글 대신 흐린 이름과 풍선, 넣지 않은 과제는 줄, 기타 칩 늘 펼침, 미식별 배지 `n` 또는 `k/n`, 읽기 성공 문장은 `✓ n주`(풍선에 원문), 미리 보기 머리 문구 없앰.
- 그림 과제당 1장: 웹 `RPTM_IMG_MAX = 1`, 서랍과 순서 바꾸기(scheduleImageMove 웹 호출) 없앰, 과제 줄 안 칸 하나(빈 칸 누르면 파일, 줄에서 Ctrl+V), 썸네일 hover ✕, 누르면 `#shotViewer` 를 크게 보기로 재사용([빼기] [닫기]). 호스트 `ScheduleImageDb.Limits.MaxPerProject = 1`, 문구 "개발 일정 그림은 과제마다 1장입니다."
- 양식 SW/HW(기억 안 함, 열 때마다 SW): HW 면 계획 기간과 그림 칸 숨김, 미리 보기 HW 모양(`rptMPreview`), payload `template`. 호스트 `MonthlyReportPayload.Parse` 가 `template` 을 읽고(기본 sw, HW 는 plan, changes, 계획 칸 무시), `RunMonthlyDocxExport` 는 HW 에서 그림을 찾지 않으며, `DocxWriter.HwBody`/`HwProjectTable`/`HwEtcTable` 이 HW 문서를 그린다(제목 14pt H/W팀, 실적 기간 줄, 격자 7열 14726 twip, 개발 일정 빈 표, 흰 칸 이름 줄, 기타 3칸, 여백 왼쪽 위 아래 1134, 오른쪽 960). 과제 수행 기간은 `HwTerm` 이 `YYYY년 M월` 로 바꾼다. 파일 이름은 두 양식 같음.
- 시험: 새 `tests/monthly-ux-v2.test.mjs`, attend-summary, monthly-report, ui-copy-punct 새 계약, monthly-docx(계약 4, 변이 D12~D15), schedule-image(1장, 웹 호스트 상수 대조), loop-monthly-docx(SW, HW 225 항목, 산출물 `dist/monthly-docx-loop/`).
- 남은 것: 실 DB 루프 `tests/db-schedule-image.mjs` 는 사람당 5장 시나리오라 1장 기준으로 다시 짜야 한다(strict 밖).

## 🆕 2026-11-10, v0.27.0: 월간 보고 주간보고 머리 읽기 넓힘과 미식별 넣을 곳 콤보(A안)

기획 [docs/MONTHLY-HEAD-MAPPING.md](docs/MONTHLY-HEAD-MAPPING.md)(결정 1~9). DB 구조 그대로. MONTHLY-REPORT-PLAN 14.2 의 "미식별은 읽기만"을 바꾼다(기억 없음은 그대로).

- `parseNetcusWeekly`: 머리 = 트림한 줄이 `[` 로 시작하는 줄, 이름은 첫 `]` 앞까지(꼬리 기간, 시간, 쌍점, 대시는 버림), 안쪽 끝 `: 숫자 단위`(`[과제 : 39]`, `[과제:1]`)도 뗀다. 0칸 조건과 첫 머리 들여쓰기 관대는 그대로라 들여 쓰거나 기호 뒤의 `[` 는 본문. 과제투입시간은 `[X] : N`, `[X] N`, `[X]N`, `[X] - N`, `[X : N]`, `Nh`, `.5` 를 읽고 숫자가 없으면 시간 없음. 기간 취합 과제별 글과 월간 보고가 같이 따른다. `parseNetcusWeek`(일간 병합)는 그대로.
- 월간 보고 미식별 칸(`rptMRenderUnid`): 줄마다 오른쪽에 넣을 곳 콤보(넣지 않음, 내 공식 과제, 기타). 콤보는 summary 밖이라 줄을 접고 펴지 않는다. 칸 머리는 `n개 넣음` 또는 `문서에 넣지 않음`.
- 상태 `__rptM.unidTo`(Map, 정규화 머리 -> 공식 과제 id | `etc`). `rptMFresh` 가 비우고(기간을 바꾸거나 다시 열면 처음 값) 같은 기간 다시 읽기는 남는다. 저장하지 않는다. `rptMUnidSet` 이 공식 과제를 고르면 그 과제를 체크한다(과제 줄만 고쳐 포커스와 그림 서랍 그대로). 미식별 글을 받은 과제는 `기록 없음` 을 감춘다(`rptMUnidHas`).
- `rptMPayload`: 공식 과제 실적 뒤, 기타 표 뒤에 고른 미식별 글을 미식별 목록 순서로 잇는다(`rptMUnidText`). 읽은 뒤 안내는 "미식별 항목에 있습니다".
- 시험: netcus-weekly 사례 17건(`tests/fixtures/weekly-head-cases.json`) 머리 이름과 시간, 본문 대괄호, 꼬리, 시간 표기와 변이 둘(옛 머리, 옛 시간). monthly-report MW23(콤보 계약), 변이 MWM1(payload 가 무시), MSM6(저장소 기억, 콤보 하나 더). MS7 은 콤보 하나만 허용, MW11, MW17 은 "읽기만" 기대를 새 결정에 맞췄다.

## 🆕 2026-11-09, v0.27.0: 근태 캘린더 가져오기 서식(본문, 1~7수준)과 문단 모양 머리기호 8개 추가

기획 [docs/WRITING-ASSIST.md](docs/WRITING-ASSIST.md) "5차"(결정 21~24). DB 구조 그대로.

- 2차(11-06)부터 캘린더 불러오기는 늘 문단 모양 1수준, 2수준이라, 1수준을 `1.` 로 둔 사람은 일정마다 번호가 붙었다. 가져오기 옵션에 **[서식]**(`#atOFmt`: 본문, 1수준~7수준, 기본 1수준)을 다시 두었다.
- `atCalLines`: `body` 는 원문(줄 끝 공백과 빈 줄만 걷음), `lN` 은 제목 N수준, 설명 min(N+1, 7)수준으로 `WA.compose` 와 문단 모양 표.
- 계정별 localStorage `tc_attImpFmt:<계정>` = `{ v: 1, mode }`(`atIFmtLoad`, `atIFmtSave`, `atIFmtNorm`). 근태 창을 열 때 읽어 처음 블록도 그 서식으로 채운다. 옛 `tc_attFmt:` 는 읽지 않는다.
- 서식 이름은 수준만(`1수준`). 카드는 문단 모양을 바꾸면 `waImportRedraw` 로 다시 그린다.
- 5e8bd56 의 가져오기 직접 입력(같은 글자 붙이기)은 사용자 뜻과 달라 걷었다. 문단 모양 직접 입력도 하지 않는다.
- 문단 모양 머리기호 목록(`WA_MK_GROUPS`)에 묶음 "쌍점, 화살표": `:` `::` `;` `->` `=>` `>` `◈` `■`. 인트라넷 주간보고 2주치(85명)에서 2명 이상이 쓰는데 없던 기호. 줄 읽기 코어는 그대로(긴 기호부터 맞춤). 안 쓰는 기호는 지우지 않았다.
- 시험: writing-assist (U) 추가 기호, (B) 가져오기 새 계약과 변이 여섯, attendance-web 기본 서식 계약. 실제 Chromium 확인 `dist/qa-morning/import-fmt5/`.

## 🆕 2026-11-09, v0.27.0: 근태 보고 프리셋(자주 쓰는 글 9칸, Ctrl+1~9)

기획 [docs/REPORT-PRESET.md](docs/REPORT-PRESET.md)(채택 B안, 시안 `dist/proto/report-preset-v2.html#B-open`). DB 구조 그대로(이관 SQL 없음). 근태 창 허용 목록 그대로(`#waPop` 을 모드로 다시 씀).

- **wa-core(순수)**: `WA.PRESET_SLOTS`(9), `WA.fitPresets(raw)`(`{ v:1, slots }` 나 칸 배열을 늘 9칸 `{ name, text }` 글자 값으로, 깨진 값과 글자 아닌 값은 빈 칸), `WA.presetSlot(ev)`(숫자 줄 Ctrl+1~9 만 0~8, 숫자 패드, Ctrl+0, Shift, Alt 와 함께는 -1), `WA.presetLabel(slot)`(이름, 없으면 글의 첫 글 줄, 둘 다 없으면 '').
- **저장**: 계정별 localStorage `tc_attPreset:<계정>`, 값 `{ v: 1, slots }`(`WP_KEY_PREFIX`, `wpSlots`, `wpSave`). 계정 규칙은 문단 모양과 같은 `waWho`. 고치면 바로 저장(저장 단추 없음).
- **Ctrl+1~9**: 작성 보조 본문 칸(일간 과제 블록, 자유 메모, 주간 글 칸)의 keydown 에서 수준 키보다 먼저. 커서 자리에 넣고 고른 글은 바꾼다(`wpInsert`, `waEdit` 의 insertText 라 Ctrl+Z 한 번에 빠지고 ATE, AWE 가 따라온다). 글은 그대로 넣는다(문단 모양으로 다시 그리지 않음). 빈 칸은 바닥 줄(`#atMsg`, `#awMsg`) 한 줄 "N번 프리셋이 비어 있습니다.". 한글 조합 중이면 `waLater` 로 끝난 뒤 한 번. 보내는 중(`waBusy`)에는 넣지 않는다.
- **[프리셋] 단추와 창**: `waToolsHtml` 에 [문단 모양] 바로 뒤 [프리셋](`data-wa-pop="preset"`, title "자주 쓰는 글(Ctrl+1~9)"). 두 단추 모두 `data-wa-pop` 모드 표시. `#waPop` 은 모드 둘(`WAS.mode` = `shape`, `preset`, 내용은 `[data-pane]` 두 칸을 바꿔 보임). 같은 단추는 닫고 다른 단추는 내용만 바꾼다. 프리셋 모드는 폭 760px, 높이 min(560px, 화면 - 16px), 왼쪽 9칸 목록(`.wp-row`), 오른쪽 이름 칸, 글 칸(남는 높이), [넣기](마지막에 쓰던 본문 칸에 넣고 창을 닫음, 본문이 없으면 "넣을 본문 칸을 먼저 누르세요."). 560px 아래는 목록을 위로 쌓는다.
- **문단 모양 모드만**: 창 안 Ctrl+Z(`waUndoTable`)와 표 바꿈(`waOnPopChange`). 프리셋 글 칸은 제 되돌리기 그대로. `waShapeBtn` 은 `waPopBtn`(지금 모드의 단추)으로.
- **시험**: 새 `tests/report-preset.test.mjs`(정적 3, 순수 3, jsdom 7, 변이 셋: Shift+숫자, 넣은 글 다시 그리기, value 대입). `tests/writing-assist.test.mjs` 의 도구 줄 자식 목록에 [프리셋] 단추를 더함.

---

## 🆕 2026-11-06, v0.26.0: 과제 옆 숫자를 일정과 할 일 두 칸으로

기획과 구현 기록 [docs/CAT-COUNTS-SPLIT.md](docs/CAT-COUNTS-SPLIT.md)(결정 1~8, 시안 `dist/proto/cat-counts-v1.html`). DB 구조 그대로. 계약 개정: 보기 팝업 과제 목록의 숫자와 정렬, 내 과제 목록의 숫자 칸.

- **결함**: 보기 팝업은 `filterCatCounts`(일정만), 내 과제 목록은 `catUsageCount`(일정과 할 일 합계)라 같은 과제의 숫자가 두 곳에서 달랐고, 할 일만 있는 과제는 팝업에서 0건 묶음(구분선 아래)으로 내려갔다.
- **셈 하나**: `catUsageMap`(과제 id 마다 `{ ev, td }`, 할 일은 끝낸 것까지 전체, 기간 없음), `catUsageSplit(id)`, 합계 `catUsageCount`(빼기 관문과 같은 숫자). `filterCatCounts` 는 걷었다. title 은 `catUsageTip`("과제명, 일정 3개, 할 일 5개").
- **보기 팝업**: `FB_SRC.rows` 가 두 칸 값을 주면 `fbFill` 이 머리 줄(`.fb-colh` "일정", "할 일")과 두 칸을 그린다. 다른 목록은 한 칸 그대로. 순서는 합계 많은 순, 같으면 가나다순, 둘 다 0이면 구분선 아래 흐리게(`filterSorted`).
- **내 과제 목록**: `.cat-head` 머리 "기록" 을 "일정", "할 일" 두 칸으로, `.cat-row` grid 에 `var(--cnt-w)` 칸 둘(380px 미만 규칙 포함). 한쪽만 0인 칸은 `--faint-text` 로 "0".
- **시험**: filter-multi 런타임⑦(두 칸, 할 일만 있는 과제 순서, 둘 다 0 구분선, 두 곳 숫자와 title 일치), 변이 M⑤(일정만 세기), M⑥(끝낸 할 일 빼기), M⑦(과제 관리가 다른 셈). my-tasks-ui, task-add 의 숫자 계약을 두 칸으로.

---

## 🆕 2026-11-06, v0.26.0: DB 구조 22, 일간보고 과제별 줄과 공식 과제 연결 공수 이관, 안 쓰는 표 셋 삭제

기획과 구현 기록 [docs/DB-V22-REPORT-HOURS.md](docs/DB-V22-REPORT-HOURS.md). 배포 판은 0.26.0(v21 과 함께). **DB 구조 21 에서 22**(`DbGate.AppStructureVersion` 22). 이관 조각 `db/deploy/migrations/v22-report-hours.sql`. 표 28개에서 25개.

- **스키마**:
  - `cal_report_daily`: 칸 `memo`(MEDIUMTEXT NULL, `content` 뒤). NULL 이면 옛 보고(구조 22 이전), 문자열이면 새 보고. 날짜 단위 판정.
  - `cal_report_hours`: 옛 줄 모두 삭제(`WHERE user_id > 0`). `fk_crh_cat`, `idx_crh_cat`, `cat_no` 삭제. 칸 `cat_uid`(VARCHAR(80) `utf8mb4_bin`), `project_uid`(CHAR(36), `project.uid` 와 같은 콜레이션), `body`(MEDIUMTEXT) 추가. 색인 `ix_crh_project`(project_uid, work_date), `ix_crh_cat`(user_id, cat_uid). `chk_crh_hours` 를 `hours >= 0 AND hours <= 24` 로(지우고 만들기를 두 문장으로). 표 설명 갱신.
  - `cal_report_weekly_hours`: 칸 `cat_uid`(일간과 같은 정의), 색인 `ix_crwh_cat`. 기존 줄 채우기: 공식은 `CONCAT('db-', project_uid)`, 개인은 이름이 글자까지 같은 개인 과제가 하나뿐일 때만, 그 밖은 NULL.
  - 표 삭제: `cal_task_hours`, `cal_migration_log`, `cal_user_pref`(검증 통과 뒤 맨 끝). 정본 `schema-calendar.sql` 은 세 표의 CREATE 만 빼고 앞쪽 `DROP TABLE IF EXISTS` 줄은 남겼다. `grants-calendar.sql`, `server-app-account.sql` 의 GRANT 줄 삭제(조각에는 GRANT, REVOKE 없음).
- **이관 조각 순서**: 옛 일간 줄 삭제, FK, 색인, 칸, CHECK 지우고 만들기, 칸 추가, 색인, 표 설명, 주간 채우기, `information_schema` 검증(다르면 멈춤), 표 셋 DROP, 구조 번호(`v = '21'` 조건). 단계마다 지금 모양을 보고 한 번만 바꾼다.
- **계약 개정(호스트)**:
  - 일간 저장 `ReportDb.SaveDailyAsync(..., memo)`: 메모와 과제별 줄(`task_name`, `cat_uid`, `project_uid`, `hours`, `body`)을 한 트랜잭션에. 같은 날 같은 `cat_uid` 블록은 한 줄로 합친다. 0시간 줄은 `body` 가 있을 때만. 줄로 다시 만든 글이 `content` 와 다르면 로그만. `netcusSubmit` payload 에 `memo`, `hours`(줄).
  - `reportDailyList` 는 `ReportDb.ListDailyAsync(..., withLines)`: detail 요청(불러오기, 이전 보고, 다시 열기)에만 `memo` 와 `lines` 를 한 번의 읽기로 싣는다. 근태 달력 행에는 `memo` 키가 없다.
  - 일간만 0시간 허용(`HoursInDomain`, `ParseHoursJson`). 주간은 0 초과 그대로.
  - 주간 저장 줄에 `cat_uid`.
  - 새 명령 `reportRelink`(메인 창만, `{ catId, projectUid }`, 처리는 `ReportDb.RelinkHoursAsync`): 이 사람의 일간, 주간 줄 가운데 `cat_uid` = 옛 개인 과제 id 인 줄만 공식 과제로(`cat_uid` `db-<uid>`, `project_uid`, 이름은 호스트가 `project` 에서 읽음). 같은 날(주) 같은 과제 줄은 시간을 더해 가장 작은 `line_no` 하나로, 내용은 `CONCAT_WS`. 합이 하루 24, 한 주 168 을 넘으면 미리 거절. 잠금 순서는 일간 부모, 일간 줄, 주간 부모, 주간 줄. 커밋 직전 버전 관문. 옮길 줄이 없으면 그냥 성공. 연결 중에는 일간 보내기를 막고(`RelinkBusyMsg`), 보내는 중에는 연결을 거절한다.
  - 지운 표를 부르던 곳 정리: `CalendarDb`, `CalendarWriteDb`(작성 중 시간 읽기와 저장 동기화), `ProjectDb`(`UserRecordTables`, 휴지통 영구 삭제, `cal_user_pref` 지우기).
- **계약 개정(웹)**:
  - 근태 블록에 `catId`(임시 저장 `tc_attDraft` v2 포함). id 없는 옛 블록은 이름이 글자까지 같은 내 과제가 하나뿐일 때만 잇는다(`atBlocksKnown`). 저장된 보고 되살리기는 `atSavedParts`(새 보고는 메모와 줄, 과제는 id 로만, 옛 보고는 글 해석). 주간 `awDailyCollect` 도 같은 두 길.
  - `atBlockProblem` 의 "내용이 있는데 0시간" 막기 삭제.
  - 공식 과제로 연결 `runRelink`: 과제마다 `reportRelink` 먼저, 성공한 과제만 일정과 할 일 옮기기(`catMoveRefs`, 합치기와 같은 옮기기)와 설명, 색, 저장 회신 확인 뒤 `deleteCategory`. 거절된 과제는 아무것도 바꾸지 않고 이유를 알린다.
  - 없앤 상태: `state.taskHours`, `getTaskHours`, `dropCatHours`, `reportFormatPrefs`, `reportMarker*`, `reportIndent*`, state 의 `reportFont`(옛 저장분과 옛 XML 의 키는 `dropLegacyReportPrefs` 가 걷는다). 근태 캘린더 가져오기의 시간 칸은 0 으로 시작한다. 합치기와 빼기에서 과제별 시간 처리가 빠졌다(빼기 확인 없음).
  - 보고 글꼴은 계정별 localStorage `tc_rptFont:<계정>`(`reportFontGet`, `reportFontSet`). 옛 값은 옮기지 않는다.
- **지운 도구**: 관리자 도구 `db/deploy/xml-to-db`(와 시험 `tests/dryrun-xml-to-db.mjs`, `tests/migrate-tool.mjs`). 스크립트 `init-calendar.ps1`, `setup-taskcalendar.ps1` 표 목록, demo, seed 정리.
- **리허설**: `tools/db-rehearsal/rehearse-v22.mjs` 로 개발 PC MySQL 8.4 에서 처음 돌리기, 다시 돌리기, 중간 끊기 27곳 모두 통과. 새로 깐 DB 와 21 에서 올린 DB 의 `information_schema` 가 같았다. 시드 복사본에서 주간 채우기는 공식 1, 하나뿐인 개인 1을 채우고 같은 이름 둘, 대소문자만 다른 이름, 모르는 과제 줄은 비워 두었다.
- **시험**: 새 `report-hours-v22`(호스트 정적, C# 프로브로 줄 합치기와 공수 옮기기 계획, 24와 168 판정, 웹 순수와 근태 창, 위젯 메인 창 연결 순서), 새 `db-v22`(스크립트, 권한, 판 번호, 지운 도구, 리허설 스크립트의 순수 함수). release-sql ③r~③r5(21 에서 22, 검증 멈춤, 중간 실패 뒤 재실행, 정본과 글자 대조, 단계 순서)와 변이 R40~R47. 지운 표와 작성 중 시간을 보던 시험 여럿을 새 계약으로. 전체(비 strict) 3612 통과, 0 실패, 0 건너뜀. strict 와 루프는 메인이 이어서 본다.
- **운영**: 배포 전 폐쇄망 사전 조회와 배포 뒤 관찰 항목은 [docs/DB-RELEASE-OPS.md](docs/DB-RELEASE-OPS.md). Setup 먼저, SQL 은 `db_updating` 닫고 열기. 연 뒤 롤백은 더 높은 구조 번호로.

---

## 🆕 2026-11-06, v0.26.0: 날짜 패널 일정을 카드로 되돌리고 묶음 머리를 늘 보이게

기획과 구현 기록 [docs/DAY-PANEL-CARDS.md](docs/DAY-PANEL-CARDS.md)(결정 1~10, 시안 `dist/proto/day-panel-v6.html`). DB 구조 그대로. 계약 개정: 날짜 패널 일정 마크업(한 줄 줄 `.dp-er` 걷고 카드 `.card`), 할 일 머리 숫자.

- **일정 카드**: 11/5 의 한 줄 일정과 줄 펼침 상세(`dpEvRowHtml`, `dpEvDetHtml`, `dpEvKey`)를 걷고 `cardHtml` 을 되살렸다(과제 꼬리표, 제목, 시각과 장소, 기간 n일째 / n일, 반복, 메모 전부, [수정] [삭제], 시간 겹침 배지). 열람 창은 [수정] [삭제]를 그리지 않는다. 여백은 바깥 4, 안쪽 5/8, 줄 간격 2. 종일 먼저, 시각순으로 세운 뒤 5개.
- **꼬리표 대비**: 글자는 `color-mix(in srgb, var(--c) var(--tag-mix), var(--text))`, 새 토큰 `--tag-mix`(35%, 세피아 25%). 다섯 테마에서 어떤 과제 색이든 4.5:1 이상(시험이 토큰으로 계산).
- **늘 보이는 머리**: `.dp-grp{display:contents}`, `.dp-grp-h` sticky(일정 top 0, 할 일 top 머리 높이와 bottom 0), 본문 `scroll-padding`. 붙은 머리를 누르면 그 묶음 처음으로 스크롤(`dpHeadPlan`, `dpHeadJump`), 제자리일 때만 접는다. 붙은 머리의 읽히는 이름과 아래에 붙은 그림자는 `dpMarkStuck`(본문 scroll, 창 resize, 다시 그릴 때). 접기와 [줄이기] 뒤 누른 자리를 지킨다.
- **할 일 머리**: 남은 개수/전체(예: 9/12, 0개면 0).
- **시험**: day-panel-fold 를 새 계약으로(카드, 정렬, 남은 개수, 머리 누르기 세 경우와 접기, 출렁임, sticky CSS, 테마별 대비, 변이 9). 한 줄 계약을 지키던 pc-watch-7, personal-panel, personal-improve, range-chip-click, memo-link, project-calendar-web, peer-overlay, peer-overlay-redesign, peer-side-by-side, peer-view-full 을 카드 계약으로. 루프 loop-peer-frame(허용 목록 `dp-er-b` 빼고 `memo-link`), loop-range-chip, loop-personal-improve, loop-ui-visual(`color(srgb ...)` 읽기).

---

## 🆕 2026-11-06, v0.26.0: 작성 보조 수준 판정을 표와 꼭 맞는 줄만으로

기획과 구현 기록 [docs/WRITING-ASSIST.md](docs/WRITING-ASSIST.md) "3차"(결정 10~15). DB 구조 그대로. 계약 개정: wa-core 의 줄 판정, Enter, 수준 칸.

- **결함**: 사용자 표(1수준 `-` 0칸, 2수준 `1.` 2칸)에서 본문에 직접 쓴 `2. 기획` 이 2수준으로 읽혀 Enter, 붙여넣기, 지우기, 표 바꾸기 때 커서와 먼 줄의 번호와 기호가 바뀌었다. 원인은 기호 우선 수준 짐작(`infer`), 늘 읽던 번호 형식(`BASE_NUMS`), 짐작한 수준으로 글 전체를 다시 쓰기.
- **판정 셋**(`parse`): 0 본문, 1~7 수준(`fitLevel`: 앞 칸 수와 머리기호가 표와 꼭 맞는 줄), `WA.OTHER` 표와 다른 줄(들여 쓴 다른 줄). 번호 형식은 표에 든 것만 읽는다. `infer`, `BASE_NUMS` 는 걷었다.
- **동작**: 번호 다시 매기기, 붙여넣기, 표 바꿈(`reshape`)은 수준 줄만 고친다. 수준 줄이 아니면 수준 키는 늘 본문에서 시작(Tab, Alt+→ 는 1수준). Enter 는 문단 모양만 따른다: 수준 줄은 표 모양 새 항목, 본문 줄과 표와 다른 줄은 0칸 빈 줄(번호 다시 세지 않음).
- **화면**: `waRefresh` 수준 칸은 `levelAt` 이 `WA.OTHER` 면 빈칸.
- **시험**: writing-assist 에 3차 계약(`check3`, 사용자 글 그대로), 변이 4, jsdom 1. 옛 시험 가운데 새 계약과 어긋난 것은 새 계약으로 고쳤다(목록은 기획 문서 구현 기록).

---

## 🆕 2026-11-06, v0.26.0: 주간보고 임시저장까지 하고 [인트라넷에서 확인]

기획과 구현 기록 [docs/WEEKLY-UPSERT.md](docs/WEEKLY-UPSERT.md) 맨 끝 절. DB 구조 그대로. 계약 개정: 주간 채우기의 인계 문서와 성공 문구, 근태 창 허용 목록(열).

- **호스트**(`widget/NetcusService.cs`): `NetcusWeekFill` 이 채운 뒤 끼운 `Bwrite`/`Bmodify` 를 `'n'`(임시저장)으로 부르고, 공용 로컬 함수 `SaveAndVerify` 가 같은 기간 글을 다시 찾아(`NcFindSameWeek(..., upToToday: true)`) 보기 화면의 진행사항을 한글 토큰으로 대조한다. 확인되면 `WeekSavedOkMsg`, `SaveWeeklyReport`, 확인용 창 닫기. 아니면 `WeekVerifyMsg(vr)` 와 창 남김(기록 없음). 제출(`'y'`)은 부르지 않는다.
- **자동 수락 계약 개정**: 새 글 화면과 수정 화면은 더 이상 인계 문서가 아니다. 그 로드 앞의 detach 를 없애고, 되읽기에서 사용자에게 남을 문서(보기 화면 또는 목록) 로드 직전 한 곳에서 끈다. 저장 전 실패와 예외(아직 붙어 있을 때)는 창을 닫는다. 저장 구간의 회사 알림은 `_dlgSeen` 에 모아 "실패" 가 있으면 실패로 본다.
- **새 명령 `netcusViewWeek {sdate, edate}`**(`NetcusViewWeek`, tag `viewweek`, 회신 `{ok, error, marked}`): 같은 기간 글의 보기 화면(못 찾으면 목록)을 연다. 읽기만. `MainWindow.AttendWinCommands` 와 웹 `ATTENDWIN_CMD` 에 더했다. 창 보이기는 `ShowW2ForUser` 로 떼어 `NetcusViewMonth` 와 같이 쓴다.
- **순수 함수**(`widget/NetcusText.cs`): `WeekSavedOkMsg`, `WeekSaveFailMsg`, `WeekTempSaveJs`, `NcSaveAlertFailed`, `NcWeekVerify`, `WeekVerifyMsg`. `WeekModifyOkMsg` 는 지웠다. `NcSameWeek` 에 `SessionLost`.
- **웹**: 주간 편집 하단 왼쪽 `#awIntra`(일간 `#atIntra` 와 같은 단추, 공용 `intraBtnRender`, `intraOpen`). 보이는 조건 `HOST && AWE.p && AWE.p.saved`. `#awSend` 툴팁과 기본 성공 문구를 새 흐름으로.
- **시험**: weekly-upsert(되읽기 판정 표, 임시저장 JS, 저장과 되읽기 계약, 변이), netcus-dialog(`HANDOFF_LOADS.week` 를 되읽기 두 문서로, `viewweek`, 저장 구간 검사), report-wiring ④, attendance-host, attendance-web, attendance-weekly-web(`#awIntra`, 변이 W6), user-login D1, E7(공유 로그인 호출부 여덟). 회사 사이트에 접속하는 시험은 없다. 폐쇄망 확인 목록은 기획 문서에.

---

## 🆕 2026-11-06, v0.26.0: 근태 가져오기 서식을 문단 모양으로 합침

기획 [docs/WRITING-ASSIST.md](docs/WRITING-ASSIST.md) "2차", 시안 `dist/proto/at-import-fmt-v1.html`(저장소 밖). DB 구조 그대로.

- **걷음**: 가져오기 패널 `#atOpts` 의 [서식] 줄(`#atOMk`, `#atOInd`, `.at-fmt`), `AT_FMT_PREFIX`, `atFmtKeyOf`, `atFmtLoad`, `atFmt`, `atFmtSave`, `atFmtRender`, `ATE.fmt` 와 그 change 처리. 예전 `tc_attFmt:<계정>` 값은 읽지 않는다(지우지도 않는다). payload `source.fmt` 와 보고서 창 쪽(`#rptMarker`, `reportMarkerSpecFor`, `reportRowBodyText`)은 그대로.
- **캘린더 불러오기**: `atCalLines`/`atCalBody` 가 제목을 1수준, 설명(설명 포함일 때)을 2수준으로 두고 `WA.compose(items, waT())` 로 그린다. `WA.compose` 는 wa-core 의 `finish`(수준 키와 같은 번호 규칙: 같은 수준 형제끼리 차례)를 그대로 쓰는 새 공개 함수. 계정은 `waT()` 와 같다.
- **패널 카드**: 캘린더 카드의 남긴 기록은 불러올 모양 그대로(제목 줄 뒤 종류 표시, 설명은 제 줄), 뺀 기록은 전과 같이 줄 그어 보인다. 문단 모양을 바꾸거나 창 안 Ctrl+Z 로 되돌리면 `waImportRedraw` 가 카드를 다시 그린다. 이전 보고 출처는 그대로.
- **시험**: writing-assist 에 가져오기 계약 1건과 변이 3건(설명 1수준, 카드 다시 그리기 빼기, 예전 보고서 서식 함수). attendance-web 의 처음 블록 시험과 가져오기 서식 시험을 새 계약으로 고쳤다.

---

## 🆕 2026-11-05, v0.26.0: 근태 본문 수준과 문단 모양(이슈 #19)

기획 [docs/WRITING-ASSIST.md](docs/WRITING-ASSIST.md), 시안 `dist/proto/writing-assist-v3.html`(저장소 밖). DB 구조 그대로.

- **대상**: 일간 자유 메모와 과제 블록 글(`#atBlocks textarea[data-memo]`, `[data-bt]`), 주간 진행사항, 차주계획, 회의내용(`#awProg`, `#awPlan`, `#awMeet`). 글은 평문 그대로(빈칸과 머리기호), 수준은 그때그때 읽는다.
- **코드**: `task-calendar-prototype.html` 의 "작성 보조" 구역(주간보고 배선 `awInit` 바로 뒤). `wa-core` 표지 안이 순수 글 변환 `WA`(시안 그대로, DOM 없음), 그 아래 `wa*` 가 화면 배선. 고침은 모두 `execCommand('insertText')`(안 되면 `setRangeText` 와 input 알림)라 기존 input 처리(ATE, AWE, 임시 저장, 미리보기)가 그대로 돈다. 편집 화면을 다시 그리지 않는다.
- **머리 줄 도구**: `waToolsHtml` 한 벌을 일간 머리(`[패널 접기]` 왼쪽)와 주간 머리(오른쪽 끝)의 `.wa-tools` 자리에 넣는다. 문단 모양 창 `#waPop` 은 body 끝 하나(`popHeadHtml`). 키는 Tab, Alt+← →, Alt+0~7(숫자 줄만, 오른쪽 Alt 무시), Enter(beforeinput, 같은 수준), Shift+Enter(0칸 본문), Backspace(기호 지우기), 붙여넣기 정리. 한글 조합 중 수준 키는 조합 뒤 한 번.
- **저장**: `tc_attOutline:<계정>` = `{ v:1, rows }`(7줄). 계정은 근태 임시 저장과 같은 `atWho`, 근태 창 주간이면 `awWho`. 시안이 저장한 배열(5줄 포함)도 읽는다(`WA.fitTable`).
- **정리 고리**: `atCloseEditor`, `awCloseEditor`, `atSyncScreen`, `atwSync`, `__attendWinHidden` 이 `waReset`(창 닫기, 고칠 본문 비우기). `atSetBusy`, `awSetBusy`, `atBlocksRender` 가 `waRefresh`(보내는 중이면 도구 끄고 창 닫기). `atEscape` 맨 앞이 `waPopEscape`(Esc 는 창만 닫는다).
- **CSS**: `.wa-*`, `kbd.wa-kbd`. 주간 글 칸에 초점 테두리(`.at-ed .aw-free:focus`, 시안과 같은 파란 테두리)를 더했다. 도구나 창에 초점이 있는 동안 고칠 본문 테두리를 유지(시안의 `body:has(...)` 대신 `html.wa-hold .wa-tgt`, 초점 판정은 `waHoldSync`). `.wa-pop.hidden` 은 `!important` 로 한 번 더 둔다(jsdom 계산 스타일이 뒤의 `display:flex` 를 따라 열람 창 시험이 창을 보이는 것으로 읽었다).
- **시험**: 새 `tests/writing-assist.test.mjs`(시안 핵심 시험 이식, 근태 창 jsdom 일간과 주간). 고친 시험 attendance-weekly-web(주간 머리 줄 자식에 spacer, wa-tools), ui-copy-punct(문단 모양 머리기호 선택지의 가운뎃점 이름표 허용, #rptMarker 와 같은 까닭), month-todo-close(비모달 팝업 목록에 `waPop`, 머리줄 × 확인).
- **병합(feat/writing-assist 를 feat/db-app 에, 같은 날 밤)**: 앞서 병합한 스크롤 안정성(taGrow, imeGuard)보다 이른 시점에서 갈라진 작업이라 함께 시험. 충돌은 CHANGELOG 뿐. scroll-stability J4 의 흉내 환경에 `waRefresh` 를 더함(atBlocksRender 가 부른다). 실제 Chromium(Edge, 가짜 호스트)에서 Tab, Alt+1, Ctrl+Z, 한글 조합 중 휠 뒤 같은 칸 같은 커서와 이어지는 Tab, 문단 모양 창 × 와 포커스 복귀, 글 칸 늘어남과 스크롤 유지 확인. 실제 위젯 루프 12개 통과.

---

## 🆕 2026-11-05, v0.26.0: 주간보고 기존 글 수정, 스크롤 튐, 일간 불러오기, 한글 입력 중 휠(fix/weekly-modify-viewno 병합)

다른 세션의 작업을 feat/db-app 에 병합. 기획은 [docs/WEEKLY-UPSERT.md](docs/WEEKLY-UPSERT.md), [docs/SCROLL-STABILITY.md](docs/SCROLL-STABILITY.md).

- **주간보고 기존 글 수정**: 목록 순번(go_view 의 n)을 글 번호로 쓰던 결함. 보기 화면 수정 단추의 진짜 글 번호로 수정 화면과 Bmodify 를 연다. 같은 기간 글이 여럿이면 글 번호가 가장 큰 글. 번호가 달라졌거나 수정 화면 기간이 비면 채우지 않고 멈춤(`WeekViewMismatchMsg`, `WeekModifyBlankMsg`).
- **스크롤 튐 6곳**: 입력칸 높이 재기는 `taGrow` 한 길(부모 높이 잠금), 과제 탭은 겉틀과 `#pcWScroll`, `.pc-side` 를 한 번만 만들고 안만 교체(`pcSideInner`), 관리 목록 셋은 회신 뒤 교체.
- **주간보고 일간 불러오기**: 같은 줄 지우기를 걷고 과제마다 그날 글을 날짜 순서로 이어 붙임.
- **한글 조합 중 휠**: `imeGuardInstall`(조합 중 첫 휠에서 확정 뒤 같은 칸 같은 커서로 복귀).
- **병합 때 맞춘 것**: 과제 탭 왼쪽 목록은 그쪽 겉틀 구조에 관심 과제 탭과 서랍 × 를 얹음. 겉틀이 남아 스크롤이 유지되므로 [내 과제 | 관심 과제]를 바꿀 때만 목록을 맨 위로. 위키 옛 이름(다른 과제 보기) 정리.

## 🆕 2026-11-05, v0.26.0: 달력 칸 일정과 할 일 합쳐 채우기, 팝업 닫기 ×

기획 [docs/MONTH-TODO-POPUP-CLOSE.md](docs/MONTH-TODO-POPUP-CLOSE.md). DB 구조 그대로.

- **달력 칸(§1)**: 칸 맨 위 할 일 구역(`pmTodoZone`, `renderMonthBars` 의 split), 점선 `.td-sep`, "할 일 n" 개수 칩(`.chip-tdcnt`, `data-tdcnt`)과 그 누름 처리를 걷음. 한 줄 채우기 하나로 여러 날 막대 다음 하루짜리 일정(시간순), 하루짜리 할 일(`todoZoneCmp`, 중요 먼저, 안 끝낸 것 먼저). 순서는 `pmCellCmp`, 일정과 할 일이 둘 다 보일 때만 쓰고 한 종류만이면 예전 순서. 넘치면 일정과 할 일을 합친 "+n개 더보기"(`fitBars` 그대로). docs/PERSONAL-PANEL.md §2.4 갱신.
- **팝업 닫기 ×(§2)**: 공용 `popXHtml`, `popHeadHtml`, `popHeadEl`(HTML 주입 없는 판, 사람 고르기용)과 `.pop-head` CSS(개인 보기 팝업 `.vp-head` 와 같은 모양, × 는 모달 `.x`). 붙인 곳: `#fbPop`(처음대로 옆), `#caWhoPop`(제목 "참여자"), `#peerPicker`(제목 "사람 고르기"), `#awWCal`(제목 "주 고르기"), `#pcPop`(날짜 머리 등록 옆), `#pcDrawer`(머리 "과제" 줄). 각자 기존 닫기 함수를 부르고 포커스는 연 단추로. `#atAddMenu`, `#awAddMenu` 는 [닫기]가 있어 그대로.
- **시험**: 새 `tests/month-todo-close.test.mjs`. 고친 시험 personal-panel(옛 개수 칩 계약을 새 칸 순서로), project-calendar-web(빈 날 머리 글자에 ×).

---

## 🆕 2026-11-05, v0.26.0: 관심 과제(보기만 과제 2차)와 날짜 패널 묶음 접기

스트레스 시험(공식 과제 43개, 관심 50개, 일정 400건, 개인 일정 300건과 할 일 250건) 뒤 사용자 결정. 기획과 기록은 [docs/PC-WATCH-2.md](docs/PC-WATCH-2.md). DB 구조는 그대로 21.

- **이름**: 화면의 "보기만 과제", "다른 과제 보기"를 "관심 과제", "관심 과제 추가"로. 줄 단추 [추가] / "✓ 관심 과제", 고치기 막힘 `pcRoMsg`, 호스트 `MsgWatchFull` 문구. 코드 이름(watch, `cal_project_watch`)은 그대로.
- **모양**: 관심 과제는 과제 색 없음. `sectionColor` 를 걷고 회색 토큰 하나(`PC_WATCH_C = var(--faint)`)로 점선 일정과 띠, 색점 자리는 빈 동그라미(`.pc-ring`, `pcDotCls`).
- **과제 탭 왼쪽 목록**: [내 과제 a/b | 관심 과제 c/d] 탭(목록만 바꾸고 달력은 두 탭 체크의 합), 전체 선택/해제는 지금 탭만, 묶음 머리 체크 걷음, 탭은 `pcPrefs.side` 에 기억.
- **참여자 필터**: 개인 보기 팝업의 과제 목록 부분을 출처를 받는 공용 함수(`fbFill`, `fbPick`, `fbListKey`, `fbPopKey` 등, 출처 `FB_SRC`)로 뺐고 관심 과제 추가 창 [참여자]가 같은 함수로 조직별 묶음 출처(`CAW_WHO_SRC`)를 연다. FILTER-MULTI 규칙 그대로(칩 없음). `#peerPicker` 여러 명 모드 코드는 걷음(한 명 고르기 불변).
- **날짜 패널**: 묶음 접기(`tc_dpfold:<계정>`), 묶음마다 5개와 더 보기/줄이기, 일정은 한 줄 줄이고 누르면 그 자리에서 `cardHtml` 카드로 펼침(하나만), flash 는 그 줄을 펼치고 더 보기와 묶음을 엶, 할 일 제목은 두 줄까지. 열람 창과 나란히 보기도 같은 규칙.
- **2차 수정(같은 날, 사용자 피드백, 기획 §7, 시안 `dist/proto/day-panel-v3.html`, `pc-watch-v12.html`)**:
  - 날짜 패널 펼침: 카드 상자 대신 들여쓴 상세(`dpEvDetHtml`, `dpTdDetHtml`, 왼쪽 가는 선, 있는 것만, 펼친 줄만 옅은 바탕). 할 일 제목도 같은 상세로 펼치고 일정과 합쳐 하나만. 할 일 [수정]은 [+ 추가] 창(`openQuickAdd(date, type, entryId, todoId)`, "할 일 수정", 삭제와 실행 취소). 패널 안 수정 폼(`todoEditHtml`, `editingTodoId`)과 `cardHtml` 걷음.
  - 밀린 할 일 팝업: 묶음 안을 과제별 소제목(`.ta-pj`, 색점, 이름, 개수, 기한 지남은 가장 오래됨)으로, 소제목 접기(기억 안 함).
  - 참여자 팝업: peerPicker 조직도 함수(`pkRenderOrg`, `pkTreeEl`, `pkUnitListEl`, `pkSelectUnit`, `pkTreeKey`)에 상태 인자 P 를 받게 해 체크 모드로 재사용(전원 체크 `pkAllEl`, 사람 체크 `pkCheckRowEl`, 고른 사람 점). 겉은 `fbHeadMarkup`, `fbPopEdgeKey` 공용, 찾기는 이름만. 1차 `CAW_WHO_SRC` 평평한 묶음 걷음. 한 명 고르기 불변.
  - 관심 과제 추가 창: "일정 없는 과제 숨김"(상태 줄 끝), "상태 미지정"(`offStOptions`, 과제 추가와 관리 창 공통), 정렬 전환 걷고 DB 순서 기본, "최근 활동" 머리 세 상태 정렬(공용 `sortNext`, `sortAria`, `sortHeadHtml`, aria-sort), No 열.
  - 새 시험 `tests/pc-watch-7.test.mjs`, 계약 바뀐 시험 17개 맞춤, 루프 셋 선택자 맞춤.
- **시험**: 새 `tests/pc-watch-2.test.mjs`, `tests/day-panel-fold.test.mjs`. 고친 시험: pc-watch, filter-multi, personal-panel, peer-picker, peer-overlay, peer-overlay-redesign, peer-side-by-side, peer-view-full, project-calendar-web. 루프 loop-ui-visual, loop-peer-frame 맞춤.

---

## 🆕 2026-11-04, v0.26.0: 과제 탭 "다른 과제 보기"(보기만 과제, DB 구조 21)

사용자 결정(2026-11-04)과 DB 전문가 검토 반영. 기획과 구현 기록은 [docs/PC-WATCH.md](docs/PC-WATCH.md). 시안 `dist/proto/pc-watch-v3.html`, `pc-watch-v8.html`(최종). 원칙은 **이미 있는 화면을 모드로 재사용**한다는 것이다.

- **DB(구조 20 → 21)**: 표 `cal_project_watch`(PK `(user_id, project_id)` 숫자 복합 키, 과제 FK CASCADE, 사람 FK RESTRICT, `added_at`). 이관 조각 `db/deploy/migrations/v21-project-watch.sql`(CREATE TABLE IF NOT EXISTS 하나, information_schema 검증, 구조 번호는 `WHERE k = 'db_structure_version' AND v = '20'`, GRANT, DELETE 없음). 정본 `schema-calendar.sql`(정의, 머리말 목록, DROP 목록), 권한 `grants-calendar.sql` 과 `server-app-account.sql`(SELECT, INSERT, DELETE), `create-app-user.sql` 머리말, `init-calendar.ps1` 명부(19 → 20), `setup-taskcalendar.ps1` 표 수 28, `db/demo/build-demo-sql.mjs`(구조 21, 지우기 목록), `DbGate.AppStructureVersion` 21.
- **호스트**: **읽기 판정**(`ReadableProjectsAsync`: 숨기지 않은 모든 공식 과제 또는 숨겨졌어도 내 과제)을 새로 두고 `projectCalendarLoad`, `projectCalendarChanges`, `projectCalendarMembers` 만 쓴다. **쓰기 판정(`EligibleProjectsAsync`, `EligibleSql`)은 그대로**라 저장, 삭제, 개인 일정 등록은 참여자만이다. 읽기 회신의 과제마다 `writable`, `mine`. 새 명령 `pcWatchList`, `pcWatchAdd`(평범한 INSERT SELECT, 0행 거부, 1062 멱등, 50개 상한), `pcWatchRemove`, `pcWatchCatalog`(다른 과제 보기 창용: 과제별 `lastActivity`, 참여자 `login_id` 목록). 휴지통은 퇴사자 영구 삭제에서 `cal_project_watch` 를 `app_user` 보다 먼저 지우고(부속 3표) 과제 영구 삭제 로그에 보기만 줄 수를 남긴다.
- **웹(모드 재사용)**: 다른 과제 보기 창 = 과제 추가 창(`#catAddModal`)의 보기 모드(`openCatAdd('watch')`, `CAW`). 참여자 명단 = `#pcMembersModal`(창 위에 창). [참여자] 고르기 = 사람 고르기 팝오버(`#peerPicker`)의 여러 명 모드(`pkOpen('multi', ...)`). 과제 탭은 내 과제와 보기만 두 묶음, 묶음 체크, ×, 숨겨진 과제 흐리게, 점선 일정, 상세 단추를 writable(수정, 삭제)과 mine(개인 일정에 등록) 두 값으로 정한다. 보기만 과제는 `state.categories`, 근태, 취합, 필터에 들어가지 않는다.
- **시험**: `tests/pc-watch.test.mjs` 신설(호스트, 배포, 웹 정적, jsdom, 변이). 고친 기존 시험: `release-sql`(+ 흉내 실행기: v21 조각, 검증 멈춤, 변이), `project-calendar-host`(명령 열하나, 트랜잭션 넷, `c.source='db'` 7곳, 권한 넷, 읽기 판정), `project-calendar-web`(부트스트랩 뒤 보기만 목록 읽기, 줄 그리기 함수 이름, 범위 읽기 회신의 `mine`), `trash-host`(부속 3표), `peer-picker`(변이 앵커), 구조 번호 20 → 21(`demo-db`, `code-ids-db`, `version-gate-host`, `migrate-code-ids-cmd`, `schema-guards`). 화면 점검 루프에 `catAddModal.watch`, `catAddModal.watchWho`, `pcWatchSide` 등록.
- **배포 시 할 일**: 구조 21 이관은 release SQL 이 한다. 표마다 권한을 주는 환경은 `grants-calendar.sql` 의 `cal_project_watch` 줄을 root 로 따로 준다.

---

## 🆕 2026-11-03, v0.26.0: 취합의 월간 보고 문서 설정을 오른쪽 "문서 설정" 띠로

사용자 결정(2026-11-03, 확정 시안 `dist/proto/monthly-settings-v2.html` 애프터). 화면만 바뀌고 DB 구조와 호스트(C#) 변경은 없다. 설계는 [docs/ATTEND-SUMMARY.md](docs/ATTEND-SUMMARY.md) 2.

- **띠(`#asBand`)**: 월간 설정이 왼쪽 맨 아래(`#asMon`)에서 오른쪽 [과제별 글 | 월간 보고 문서] 탭 줄 바로 아래, 미리 보기 위로 옮겨졌다. 결과 형태가 문서일 때만 보이고(`atSumOutSet`) 과제별 글이면 없다. 왼쪽은 늘 기간, 출처, 서식, 읽어 오기만이라 탭을 바꿔도 모양이 안 바뀐다.
- **머리 줄**(`#asBandH`, 눌러서 접기): "문서 설정" + 요약(`rptMBandSum`: 계획 11/2~12/4, 작성일 11/3, 과제 n개, 기타 표 n개) + 접기/펼치기(`asBandSet`). 처음엔 펼침, 접어도 요약이 보인다. 접힘은 기억하지 않는다.
- **본문**: 계획, 작성일, 이름 한 줄(좁으면 줄바꿈), 과제 격자(`repeat(auto-fill,minmax(230px,1fr))`, 최대 높이 132px 넘으면 격자 안 스크롤, 고른 칸은 `--accent-soft` 배경과 `--accent` 테두리, 그림 서랍을 연 칸은 한 줄을 다 쓰고 그때는 높이 상한을 푼다), 기타 표 한 줄, 미식별 항목 한 줄(처음엔 접힘으로 바꿨다).
- **옮겨 쓴 것**: `rptMRenderSettings`, `rptMRenderPick`, `rptMRenderEtc`, `rptMRenderUnid`, `rptMCounts`, `rptMBind` 와 id(`rptmPFrom`, `rptmPTo`, `rptmPlanDef`, `rptmDate`, `rptmName`, `rptmPick`, `rptmPickCnt`, `rptmEtc*`, `rptmUnid`)는 그대로, 담는 그릇과 CSS 만 바꿨다. 그림 넣기, 기타 표 고르기, 체크, 그림 줄 hover 와 Ctrl+V(`__rptMHover`는 `#rptmPick` 안 줄만 본다)는 그대로 된다.
- **걷은 CSS**: `.as-view .rptm-set` 단일 열 두 줄(계획 날짜 잘림 보정), `.as-mon`, `.rptm-set`, `.rptm-set .full`, `.as-view .rptm-ctl input[type=date]` 폭 규칙.
- 시험: `attend-summary`(월간 설정이 왼쪽에 없고 오른쪽 탭 줄 아래 띠, 과제별 글이면 숨음, 접기와 요약, 격자 CSS, 변이 8종: 띠를 왼쪽으로, 탭 줄 위로, 격자 높이 상한 없앰, 옛 CSS 되살림, 과제별 글에서도 띠, 접으면 요약 숨음, 머리를 눌러도 안 접힘, 요약에 기타 표 없음), `monthly-report`(`#asMon` 을 `#asBand` 로, 미식별 칸 처음 접힘), 루프 `loop-monthly-report`, `loop-ui-visual`(`atSumDoc` 화면 추가).

## 🆕 2026-11-03, v0.26.0: 취합의 캘린더 기록은 이 앱 주간보고 DB

사용자 결정(2026-11-03)으로 근태 [취합]의 내용 출처 두 개의 뜻을 바로잡았다. 설계는 [docs/ATTEND-SUMMARY.md](docs/ATTEND-SUMMARY.md) 7. DB 구조 변경과 호스트(C#) 변경 없음(화면만).

- **캘린더 기록 = 이 앱 주간보고 DB**: `reportWeeklyList` 로 기간과 겹치는 주(`periodStart`~`periodEnd`)를 읽어 `parseNetcusWeekly` 가 받는 모양으로 바꾸고(`rptMWeekFromRow`: endwork 그대로, content 는 hours 표가 있으면 `[과제] : 시간` 줄, 없으면 글 그대로, title=제목, period=`시작 ~ 끝`, regdate=작성 시각) 과제별로 모은다(`rptMReadApp`). 인트라넷 주간(회사 사이트 `netcusWeeklyRangeRead`)은 그대로다. 달력의 일정과 할 일을 하루 단위로 모으던 출처는 취합에서 없앴다.
- **같은 그릇, 같은 화면 코드**: 두 출처 결과가 `netcusWeeklyMerge`(열쇠 `출처|시작|끝`, `ncMergeKey(from, to, src)`)에 담기고(`rptMStoreRead`), 과제별 글 미리 보기(`renderNetcusWeeklyPreview`), 복사(`buildReportText`), 월간 보고 문서(`rptMBuildWeek`, 미식별 항목)가 한 번 읽은 결과를 같이 쓴다. 옛 `__rptMWeek`, `__rptMCal` 은 없앴다.
- **읽기 함수 하나**: 근태 주간 목록의 읽기를 `awRowsFetch` 로 빼서 목록과 취합이 같이 쓴다(호스트 상한을 넘으면 `AW_CHUNK` 일씩 나눠 읽기, 시작 쪽 한 주 더 읽기). 주 고르기는 인트라넷 주간(호스트 `NcCrawlWeekly` 의 `ps <= to && pe >= from`)과 같은 기간 겹침이다.
- **읽어 오기는 둘 다 눌러야 읽는다**. 읽은 주가 없으면 `이 기간에 이 앱으로 쓴 주간보고가 없습니다.`, 브라우저(위젯 아님)는 위젯 안내. 읽기에 실패하면 이유만 보이고 읽어 둔 글은 그대로다(예전의 "캘린더로 되돌림"은 캘린더가 자동으로 모이던 때의 동작이라 없앴다). 월간 보고의 `기록 없음` 표시와 처음 체크는 읽은 주간보고에 글이 있는지로 정한다(읽기 전에는 표시하지 않음).
- **없앤 것**: 포함 항목 칸(`#asInc`, `#rptSrcEvent`, `#rptSrcTodo`, `#rptWithDesc`, `#rptSkipEmpty`, 자리 고정 규칙 때문에 숨기지 않고 없앰)과 저장 함수, `atSumIncSync`, `rptMBuildCal`, 취합 미리 보기의 일정 글과 날짜별 설명 고치기(`commitDayNoteEdit`, `reportDayLinesHtml`, `reportDetailsHtml`, `editingDayNoteKey`, `.rdn` 스타일). 머리기호와 들여쓰기 칸은 취합 글에 쓰이지 않아 화면에서 숨겼다(요소는 근태 가져오기 서식 목록이 선택지를 복제해 가서 남김).
- **남긴 것**: `collectReportData`, `reportRowBodyText`, `reportMarkerSpec` 은 근태 일간 가져오기가 쓴다.
- 출처 단추 title: "이 앱 근태 탭에서 쓴 주간보고를 읽습니다" / "회사 인트라넷의 주간보고를 읽습니다". 위키 [근태 보고](docs/wiki/근태-보고.md), [월간 보고](docs/wiki/월간-보고.md), [지운 기능](docs/wiki/지운-기능.md) 정정.
- 시험: `attend-summary`(캘린더 기록이 `reportWeeklyList` 를 부르고 `collectReportData` 와 회사 명령 0, 겹치는 주만, 나눠 읽기, hours 줄, 미리 보기와 복사와 월간 문서가 같은 결과, 빈 결과 문구, 포함 항목 칸 없음, 변이), `monthly-report`(주간보고 DB 흉내로 읽어 오고 실적 글이 읽은 주간보고 블록과 같음), `app-context`(옛 일정 글 만들기 시험을 `collectReportData` + `reportRowBodyText` 직접 호출로 옮김, 포함 항목 저장과 날짜별 설명 고치기 시험 삭제), `report-wiring`, `git-removal-web` 갱신.

## 🆕 2026-11-03, v0.26.0: 개인 달력 우측 패널 정리와 보기 하나

설계는 [docs/PERSONAL-PANEL.md](docs/PERSONAL-PANEL.md)(시안 `dist/proto/personal-panel.html`, 이슈 #15 1단계). 위키 [개인 달력 패널](docs/wiki/개인-달력-패널.md), [과제 필터와 보기](docs/wiki/과제-필터.md). DB 구조 변경 없음.

- **패널 = 고른 날짜만**: [일정 상세 | 할 일] 탭을 없앴다(`dpTabs`, `setPanelTab`, `noteTab`, `noteCollapsed`, `noteImportantOnly`). 패널은 머리(`#dpHead`: 날짜, 요일, [+ 추가] 하나), 본문(`#dpBody`: 일정 n, 할 일 n 두 묶음을 늘 같은 자리에, 비면 "없음", 끈 종류는 "보기에서 숨김"), 맨 아래 한 줄(`#dpFoot`: 밀린 할 일 … 기한 없음 n, 지남 n ›, 둘 다 0 이면 흐린 "밀린 할 일 없음"). `renderPanel`, `dayDetailHtml`(본문), `dayHeadHtml`, `dayFootHtml`, `todoRowHtml(t, opts)`(panel, all 두 모양). 할 일은 중요 먼저, 같은 중요도에서 안 끝낸 것 먼저(`todoZoneCmp`), 줄 끝 ★ 와 체크는 예전 행 그대로.
- **밀린 할 일 팝업**(`#todoAllModal`, `openTodoAll`, `todoAllGroups`, `todoAllHtml`, `todoAllClick`; 사용자 확정으로 처음 안의 "할 일 전체"를 바꿈, 시안 `dist/proto/todo-all-v2.html`): 묶음은 기한 지남(위험 색), 기한 없음, 완료(처음엔 접힘, [펼치기]/[접기]) 셋이다. 날짜가 있고 안 지난 할 일(이번 주, 나중)과 ★ 중요 묶음은 없다. 각 묶음 안은 ★ 먼저, 날짜순. 기한 지남은 안 끝낸 할 일의 끝 날짜가 오늘보다 앞(`todoIsOverdue`). 날짜 있는 할 일을 누르면 그 날짜로 이동해 패널에서 강조. 죽은 코드 `renderTodayTab`, `quickAddHtml`, `emptyTodoHtml`, `todoSectionHtml`, `todoBuckets`, `renderTodoListTab`, `setPanelTab` 삭제.
- **도구줄**: "＋ 새 기록" 단추(`btnNew`)를 없앴다. 추가는 패널 머리의 [+ 추가]와 날짜 두 번 누르기이고 둘 다 `openAddOnDate` 로 가며, 보기가 할 일만이면 할 일 종류로 연다. 만든 기록의 종류가 보기에서 꺼져 있으면 켠다(`viewShowKind`).
- **보기 하나**: 과제 필터 단추를 "⚲ 보기" 단추 하나로 넓혔다. 팝업 "달력에 보일 것": [처음대로], 기록 종류(앱의 `.seg` 한 줄 고르기 [전체 | 일정 | 할 일], 막는 칸 없음, 시안 `dist/proto/view-pop-v2.html`), 과제(검색, 전체 선택/해제, 다중 선택 목록은 FILTER-MULTI 그대로). 보기 옵션(완료한 할 일 표시, 중요한 할 일만)은 없앴다(`viewOpts`, `viewSetOpt`, `.vp-opt` 삭제, 끝낸 할 일은 늘 줄 그어 보임). 상태는 `filterCats`(과제) + `viewKinds`. 단추 요약(`viewSummary`: 전체, 일정만, 할 일만, 과제 n, 쉼표로 이어 붙임)과 강조. 저장값의 옛 done, star 는 읽지 않는다. `passFilter`(일정)와 `viewTodoPass`(할 일)가 월간 막대(`pmMonthItems`), 주간 과제별 줄, 패널, 할 일 전체 팝업을 한 판정(과제와 기록 종류만)으로 거른다. 고른 과제 칩과 `fitFilterChips`, `fbFreeWidth` 는 없앴다. 계정별 이 PC 에 기억(`tc_view:<계정>`, `viewPersist`, `viewRestore`). 열람 창은 기억하지 않는다.
- **달력 칸**: 일정과 할 일이 둘 다 보이면 칸 맨 위 줄에 그날 하루짜리 할 일(3개 이상이면 `할 일 n` 개수 칩, `pmTodoZone`), 점선(`.td-sep`) 아래 일정. 한 종류만이면 나누지 않는다. 여러 날 할 일은 점선 막대로 남는다. 중요한 할 일은 제목 앞 ★(예전 칩과 같다). 주간 과제별 줄은 나누지 않고 보기만 따른다.
- **칩 누르기**: 할 일 칩은 그 날짜를 고르고 패널에서 그 행을 강조한다(탭 전환 없음, 일정 칩과 같은 동작). 개수 칩은 날짜만 고른다.
- **열람 프레임**: 같은 함수를 읽기 전용으로 쓴다. [+ 추가]는 그리지 않고, ★ 와 체크는 상태 표시뿐이다.
- **사용설명서와 도움말**: "＋ 새 기록", "오른쪽 할 일 탭" 문구를 새 동작에 맞게 고쳤다(패치노트의 지난 기록은 그대로).
- 시험: 새 `tests/personal-panel.test.mjs`(정적, 단위, jsdom, 변이). 바뀐 결정에 맞춰 고친 기존 시험: `filter-multi`(칩 없음, 요약 글자, 팝업 구성, 할 일 판정), `nav-layout-c`, `category-order`, `peer-view-full`(탭 대신 패널 묶음과 맨 아래 줄), `range-chip-click`(탭 전환 대신 강조), `personal-improve`(할 일 줄이 차지하는 차선), `offline-web`, `project-calendar-web`, `git-removal-web`. 실제 위젯 루프 `loop-category-order`, `loop-peer-frame`, `loop-personal-improve`, `loop-range-chip` 은 코드만 고쳤고 `loop-ui-visual` 에 보기 팝업(`viewPop`)과 밀린 할 일 팝업(`todoAllModal`) 화면을 넣었다. 사용자 확정 뒤 `personal-panel`(묶음 셋, 이번 주와 나중과 ★ 묶음 없음, 완료 접힘, 맨 아래 줄, seg 셋, 옛 저장값 무시, 변이), `filter-multi`, `peer-view-full` 시험을 새 결정에 맞춰 고쳤다.

## 🆕 2026-11-03, v0.26.0: 근태 탭 취합(기간 취합과 월간 보고 합치기, 보고서 창 없앰)과 주간보고 목록 찾기

설계는 [docs/ATTEND-SUMMARY.md](docs/ATTEND-SUMMARY.md). DB 구조 변경 없음.

- **취합**: 근태 탭 머리가 [일간 | 주간 | 취합]. 취합은 왼쪽 설정(기간 날짜 칸 둘 처음 지난달 1일~말일, 내용 출처 [캘린더 기록 | 인트라넷 주간], 포함 항목, 서식 접이, 읽어 오기), 끌개, 오른쪽 미리 보기. 오른쪽 위 [과제별 글 | 월간 보고 문서] 와 같은 줄 끝의 [복사] 또는 [DOCX 저장](저장 뒤 [폴더 열기]). 월간 보고 문서 설정(계획 기간, 작성일, 이름, 과제와 그림, 기타 표)은 결과 형태가 문서일 때만 펼친다. 글 만들기(`buildReport`, `collectReportData`)와 월간 보고(rptm*, DOCX, 그림)는 새로 짜지 않고 담는 그릇만 옮겼다.
- **인트라넷 주간**은 [읽어 오기]를 눌러야 읽는다(출처나 날짜를 바꾸는 것만으로는 회사로 요청이 나가지 않는다). 포함 항목은 자리를 두고 흐리게 막는다. 회사로 보내는 길은 없다.
- **없앤 것**: 툴바 보고서 버튼과 보고서 창, 보고서 창의 옛 숨은 일간 작성과 주간 작성 탭(글 편집, 임시 저장, 보고서 묶음 포함)과 전용 코드, 인트라넷 일간(netcus 일간) 출처, 기간 빠른 단추(이번 달, 지난달 등), 보고서 창의 회사 전송 단추. 위키는 [지운 기능](docs/wiki/지운-기능.md)에 적었다.
- **주간보고 목록 찾기**(`awfRange`, `awfMatch`, `awListLoad`): 기간 고르기(최근 3개월 처음, 올해, 전체, 직접 지정, 보고 대상 기간 겹침으로 판정), 찾기(제목, 진행사항, 차주계획, 회의내용, 과제투입시간 과제명), 건수, 쪽(20건). 호스트 읽기 상한(`ReportDb.ListMaxDays` 400일)은 웹에서 380일씩 나눠 읽어 넘는다. 호스트와 DB 는 그대로.
- 시험: 보고서 창을 전제하던 기존 시험은 취합 화면에 맞게 고치고, 옛 일간, 주간 작성 전용 시험(`report-edit`, `report-group`, `weekly-edit`)은 기능과 함께 지웠다.

## 🆕 2026-11-02, v0.25.1: 근태 창 다시 쓰기

근태 창(일간, 주간)을 닫으면 없애지 않고 숨기고(`WinKind.ReuseOnClose`, `AppWindow.CloseByUser`/`HideForReuse`), 다시 열면 payload 만 넣어 바로 보인다. 숨기기 직전 웹의 `__attendWinHidden` 이 임시 저장을 남기고 편집 상태, 하위 팝업, 타이머를 비운다. 처음 열 때는 WPF "불러오는 중" 겹침(`BuildCover`, 웹은 창 밖으로 밀어 둔다. Visibility 로 숨기면 화면 읽기가 열 배 느려져 쓰지 않는다)이 준비까지 보인다. 닫힌 창 참조는 `WinOf` 가 비우고, 숨긴 동안 ProcessFailed 와 못 쓰는 창은 버려 다음 열기에 새로 만든다. 로그아웃, 계정 바뀜, 종료는 숨긴 창도 진짜로 닫는다. `widget.log` 에 `열기 요청`, `보임`, `화면 준비`(ms, 첫 열기와 다시 열기)를 남긴다(열람 창과 관리 창은 요청, 준비 두 줄). 개발 PC 실측: 첫 열기 화면 준비 약 0.3초, 다시 열기 약 0.02초. 시험 `tests/attend-window-reuse.test.mjs`, 기존 admin-window, peer-window 시험의 닫기 경로 기대를 새 이름(CloseByUser, SaveBounds, `_closed`)에 맞춤.

## 🆕 2026-11-02, v0.25.1: 과제 일정 폼 날짜와 종일 정리

`pcStartChanged`: 시작일을 옮기면 종료일도 같은 만큼(개인 폼과 같다). `pcFormSync`: 여러 날 판정을 `e > s` 로(종료가 빠르면 여러 날로 치지 않고 `PCF_RANGE_ERR` 오류 줄), 잠긴 동안의 강제 켬이 `pcfAllDayUser` 를 덮지 않게 해 하루로 돌아오면 사용자 값과 시각이 돌아온다. v5 녹화 보고를 실제 위젯에서 재현해 고쳤다. 시험: `tests/pcf-range.test.mjs`, project-calendar-web 화면⑧c 갱신.

## 🆕 2026-11-02, v0.25.1: 공용 달력, 주간보고 기간 월~토

주 규칙을 웹의 공용 달력 한 곳(`CAL_DOW`, `calRowWeek`, `calViewWeek`, `calReportPeriod`, `calMonthGrid`, `calWeekTitle`, 칸 클래스 `calCellCls`, `calNumCls`, `calTone`, `calAria`)에 모았다. 설계는 [docs/CALENDAR-COMMON.md](docs/CALENDAR-COMMON.md). 달력 한 주 = 일~토(월 달력, 주간보고 주 고르기, 주 제목, 보고서 이번 주와 지난주 단추), 주간 보기 = 월~일(동작 그대로), 회사 보고 기간 = 그 줄의 월~토.

- **결함 수정**: 0.25.0 은 주간 폼 종료일(`edate`)을 일요일로 보냈다(`awBuildSubmit`, 옛 보고서 창 주간 전송). 인트라넷은 토요일이라 같은 주 글 찾기(`NcPickSameWeek`, 기간 정확 일치)가 인트라넷에서 직접 쓴 글을 못 알아봤다. 이제 `edate` 와 `period_end` 는 토요일이다. 호스트와 DB 구조는 그대로다(웹이 준 `sdate`, `edate` 를 그대로 쓴다). 저장된 옛 기록의 종료일은 다시 저장할 때 토요일로 덮인다.
- 주 고르기(`awCalRender`): 개인 달력과 같은 일요일 시작 격자에 줄 머리(n째주). 보고 있는 달의 월~토만 누르고 일요일 칸과 앞뒤 달 날짜는 막는다. 주말, 공휴일 색과 오늘 표시는 공용 칸 클래스와 토큰. 옛 `.aw-ct` 는 `.cal-pk` 로 바뀌었다.
- 주간보고 제목 칸(`#awSubj`)은 읽기 전용이다. 손으로 고친 제목을 기억하던 `subjAuto` 와 입력 처리기를 지웠다. 제목은 주 고르기에서 고른 값(`picked`), 저장된 주의 기록 제목, 아니면 `calWeekTitle` 이다. 옛 임시 저장의 손으로 고친 제목은 무시한다.
- 월 격자 셋(`renderMonthBars`, `renderMonthGrid`, `pcMonthRange`, `atRenderMonth`)과 칸 클래스를 공용 함수로. 요일 이름 배열 7벌(`WEEKDAYS`, `DOW_K` 셋, `WD`, `PC_DOW`, 주간 머리 배열)을 `CAL_DOW` 하나로. 옛 `weekRange`, `weekSubjectGuess`, `awMonOf`, `awMonthRows`, `awPickTitle`, `AW_ORD` 는 없어졌다.
- 알고 받아들인 표시 차이: 일요일 당일에는 보고서 이번 주 단추와 주간보고 기본 주가 그날 시작하는 줄(다음 날 월요일부터)이다. 월간에서 일요일을 골라 주간 보기로 바꾸면 그 일요일로 끝나는 주가 열린다.
- 시험: `tests/cal-common.test.mjs` 새로(공용 함수 실행, 정적, 변이, jsdom 주 고르기). 월요일 시작이나 일요일 종료일을 기대하던 기존 시험(`attendance-weekly-web`, `weekly-edit`, `report-group`, `pure-logic` 의 weekRange 절, `nav-layout-c`, `personal-peer-week-view`, `project-calendar-web`)은 새 정책에 맞게 고쳤다. 시험 harness 에 `extractCalCommon` 을 더했다.

## 🆕 2026-11-02, v0.25.1: 첫 설치 기본값 트레이 켬, 부착 끔

설정 파일이 없는 첫 설치의 `WidgetSettings` 기본값을 `TrayEnabled = true`(일반 앱 창), `Pinned = false` 로 바꿨다. 바탕화면 위젯 모드(작업 표시줄, Alt+Tab 없음, 늘 맨 아래)로 최대화되어 뜨면 다른 창 뒤에 깔려 처음 쓰는 사람이 앱이 뜬 줄 몰랐다(2026-11-02 사용자). 기존 사용자는 설정 파일 값 그대로. 시험: window-buttons 첫 설치 기본값.

## 🆕 2026-11-02, v0.25.0: 첫 실행 최대화, 메모 링크

창: 기억한 자리가 없으면(첫 실행) `ApplyWindowBounds` 가 작업 영역 7할 크기를 가운데 놓고 `_firstRun` 을 세워 `Window_SourceInitialized` 에서 `MaximizeCore` 한다. 복원하면 그 가운데 창으로 돌아온다. 메모: `linkifyHtml` 이 개인 상세 `.card-memo`, 과제 일정 상세 `.pcd-memo`, 할 일 `.todo-memo` 의 http, https 주소를 `a.memo-link`(href #, data-url)로 바꾼다. 잡기 단계 클릭이 막고 `openMemoLink` 로 연다: 메인 창과 열람 창은 `hostRequest('openUrl')`(열람 창 호스트는 pw: 번호 없는 명령을 거절하므로 번호를 단다, 호스트는 ok 회신), 열람 프레임은 바깥 열람 창의 `__openUrl` 을 거친다, 브라우저는 window.open. 호스트 `OpenUrlSafe` 는 http, https 절대 주소(2048자 이하)만 셸로 열고 로그에는 호스트 이름만 남긴다. `openUrl` 을 열람 창 허용 목록 양쪽(`PEERWIN_CMD`, `PeerWinCommands`)에 더했다. 시험: `tests/memo-link.test.mjs`.

## 🆕 2026-11-02, v0.25.0: 근태 창 좌우 폭 조절, 일간 과제 추가를 주간 체크 목록으로 통일

근태 창 일간과 주간의 편집 칸과 오른쪽 패널 사이에 끌기 막대(`.at-split`, `setupAttSplit`)를 넣었다. 폭은 `--atpw`, 이 PC 에 `tc_attPanelW` 로 기억하고 일간과 주간이 같다. 패널 280px 이상, 몸통 폭 60% 이하. 키보드 좌우, 두 번 누르면 기본 폭. 접기와 좁은 쌓기 배치에서는 숨는다. 일간 [+ 과제 추가]를 주간과 같은 체크 목록 패널(공용 `atCkItem`)로 바꿨다. 체크하면 블록 추가, 풀면 빈 블록만 빠지고 내용 있는 블록은 잠긴다. 전체 선택과 해제, 닫기, 캘린더에 새 과제 만들기. 두 패널 모두 긴 이름은 두 줄 + 끝 8자.

## 🆕 2026-11-02, v0.25.0: 과제 일정 반복(DB 구조 20 에 합침), 개인 폼 종일 잠금

과제 탭 공용 일정에 반복 [안 함 | 매주 | 매월]을 넣었다. DB: `cal_project_event.recur_freq` ENUM NULL, 새 표 `cal_project_event_except`(예외일, FK CASCADE), v20 조각에 합쳤다(구조 번호 20 그대로, 운용 배포 전). 호스트: 읽기에 recurFreq, recurExcept, 저장 검증, 삭제 `occDate`(이 날짜만, 예외일), 복사 `occDate`(그 회차 하루). 화면: 폼 반복 선택, 회차 펼치기(`pcOccurrences`, 개인 `expandOccurrences` 감쌈), 반복 표시, 이 날짜만 삭제와 반복 전체 삭제 확인. 개발 DB 는 `dist/rehearsal/apply-v20c-dev.sql` 을 한 번 돌린다. 개인 일정 폼의 종일도 과제 폼처럼 시각 줄을 숨기지 않고 00:00 ~ 24:00 으로 잠근다(창이 움직이지 않게). 기획: [docs/PC-RECUR.md](docs/PC-RECUR.md).

## 🆕 2026-11-02, v0.25.0: 과제 일정 폼 종일과 종료 자동 채움, 상세 안내문 삭제

과제 탭 등록과 수정 창에 종일 체크(켜면 시각을 비워 날짜만 있는 일정, DB 칸 추가 없음)와 종료 시각 자동 채움(시작 + 1시간, 종료를 직접 바꾸면 그 뒤로 덮지 않음, 개인 폼 `qaAutoEnd` 와 같은 규칙)을 넣었다. 여러 날 일정은 종일을 켠 채 잠근다. 상세 창 아래 "공용 일정입니다…", "종료된 과제라 읽기 전용입니다…" 안내 문장을 지웠다. 날짜 목록 팝업 세션(`feat/project-day-popup`)의 커밋 안 된 추가 작업을 옮겨 검증했다.

## 🆕 2026-11-02, v0.25.0: 긴 과제 이름과 공식 표시 자리

내 과제 창의 "공식", "삭제됨" 표시를 이름 뒤에서 기록 수 왼쪽 고정 칸(`.cat-tagcol`, 머리 글자 없음)으로 옮겨 이름 길이와 상관없이 같은 세로줄에 선다. 개인 주간 과제별 줄의 왼쪽 이름은 한 줄을 지키고 넘치면 앞부분 … 끝부분(앞 6할, 끝 최대 8자, `wrFitName`)으로 줄인다. 과제 탭 왼쪽 과제 목록 이름은 두 줄까지, 넘치면 앞부분 … 끝 8자(`catFitName`, 내 과제 창과 같은 규칙).

## 🆕 2026-10-30, v0.25.0: 내 과제 창 목록 다듬기

내 과제 창 머리는 제목과 SVG 닫기 단추만 둔다(설명 문구, 머리의 추가 단추, 관리자 입구 `#catAdminRow` 제거). 목록은 테두리 상자 하나에 구분선, 열 머리 "과제, 기록"(건수에서 이름 바꿈). 구분 열을 없애고 공식 과제만 이름 뒤 작은 "공식"(사라진 공식은 "삭제됨"). 기록 수는 숫자만, 0 은 흐리게. `#btnCatAdd` 는 목록 아래 꽉 찬 폭 점선 단추로 옮겨 스크롤해도 아래에 붙는다. 창 아래 줄(공식 과제로 연결, 닫기)은 없앴다(연결은 줄 ⋯ 메뉴, 닫기는 ✕).

## 🆕 2026-10-30, v0.25.0: 날짜 줄 배치 C(주간 제목도 월, 과제 필터는 [월간 | 주간] 옆)

개인 탭, 다른 사람 일정 창, 과제 탭의 주간 제목을 그 주 월요일이 든 달("2026년 10월")로 바꿨다(`calTitleLabel`, `pcRangeLabel`). 제목 칸 최소 폭은 1월~12월을 실제 글꼴로 재서 정한다(`fitTitleMinWidth`, 글꼴이 바뀌면 다시 잰다). 그래서 월간 주간 전환과 달 전환 때 오른쪽 단추가 움직이지 않는다. 과제 필터 묶음(`#filterbar`)을 탭 아래 한 줄에서 날짜 줄의 [월간 | 주간] 바로 뒤로 옮겼고 필터 줄은 없앴다. 날짜 줄은 넘치면 다음 줄로 내려간다. 600px 기준 단추 폭은 없애고 글자에 맞추되 최대 폭에서 말줄임. 기획: [docs/NAV-LAYOUT-C.md](docs/NAV-LAYOUT-C.md).

## 🆕 2026-10-30, v0.25.0: 과제 탭 날짜 목록 팝업을 과제별 묶음으로

과제 탭 달력에서 날짜를 누르면 뜨는 그날 일정 목록(`pcOpenDayList`, `pcDayRowHtml`, `.pc-pop` 계열)을 과제 이름 묶음 머리 아래 그 과제 일정이 붙는 2단 계층으로 바꿨다. 묶음 순서는 `pcOrder`, 묶음 안은 날짜만 있는 일정(여러 날이면 긴 것 먼저) 위에 시각 일정 시각 순. 시각 열은 없고 시각이나 기간이 있을 때만 제목 앞에 작게 붙는다. 읽기 전용(숨긴) 과제는 묶음 머리에 "읽기 전용". 머리의 "일정 n건", 빈 날 안내 문구, 하단 "이 날짜에 일정 등록" 큰 단추를 없애고 머리 오른쪽 작은 "등록"(`data-act="newOn"` 그대로)으로 옮겼다. 폭 320px, 최대 높이 440px(날짜 머리 고정, 과제 머리 sticky), 760px 이하는 하단 시트. 키보드 이동 순서는 등록, 줄들. 버전, DB, 호스트 C# 는 바꾸지 않는다. 기획과 시안: [docs/PROJECT-CAL-DAY-POPUP-DECISIONS.md](docs/PROJECT-CAL-DAY-POPUP-DECISIONS.md), 점검과 상용 앱 조사: [docs/PROJECT-CAL-DETAIL-UX.md](docs/PROJECT-CAL-DETAIL-UX.md).

## 🆕 2026-10-30, v0.25.0: 내 과제 창 정리와 과제 추가 창

배포 뒤 사용자 대부분이 공식 과제를 고르지 않고 과제 이름을 직접 입력했다. 원인이던 화면 구조를 바꿨다. '🏷️ 내 과제'(`#categoryModal`)는 목록만 남기고(아래 입력 폼, `#btnOfficialOpen` 입구 카드 제거) 머리에 [＋ 과제 추가](`#btnCatAdd`)를 둔다. 줄은 ⠿, 색, 이름과 메모, 구분 열(공식, 기본, 일반, 삭제됨), 건수(`catUsageCount`), ⋯ 하나다. ▲▼와 줄 링크 버튼을 걷고 순서는 ⠿ 포인터 끌기와 ⋯ 메뉴(위로, 아래로, 맨 위로, 맨 아래로)로, 둘 다 `moveCategory` 를 거쳐 저장 1회다. 줄 클릭은 새 수정 창(`#catEditModal`), '옮기기'는 '다른 과제와 합치기'(`#catMoveModal`, 체크로 합친 뒤 삭제나 빼기, 별도 확인 창 없음), '기존 과제 재연결'은 '공식 과제로 연결', 공식 과제 '제거'는 '내 캘린더에서 빼기'(묻지 않음, 과제별 시간이 지워질 때만 확인). 새 과제 추가 창(`#catAddModal`)은 탭 둘: 공식 과제는 표 한 장(통상명칭, 계약명, 발주처, 상태, 계약기간, 구분은 그룹 줄, 표 칸 container 680/360px 로 열 줄이기, 줄 펼침에 사업명과 개발 시작, 종료, [추가] 한 번, 이미 있으면 '✓ 내 과제'), 일반 과제는 이름, 색상, 메모. 긴 이름은 두 줄 넘을 때 앞부분 … 끝 8자(`catFitName`). 지운 함수: `catMoveBtnsHtml`, `catMoveDataBtnHtml`, `catSyncMoveBtns`, `catFlash`, `catMoveRow`, `applyCatFormLock`, `resetCatForm`, `saveCatFromForm`, `updateOfficialEntry`. 일반 사용자의 메인 창에서 단독 `#officialModal` 입구가 없어졌다(관리 화면 도킹 그대로). `deleteCategory`, `unsubscribeDbCat`, DB, 호스트 C#, 버전은 그대로다. 시험: 새 `tests/task-add.test.mjs`, 기존 13개 갱신. 기획: [docs/TASK-ADD-UX.md](docs/TASK-ADD-UX.md), 위키 [내 과제와 과제 추가](docs/wiki/내-과제와-과제-추가.md).

## 🆕 2026-10-30, v0.25.0: 과제 필터 다중 선택과 팝업형 필터 줄

개인 탭 필터 줄을 한 줄(42px) 팝업형으로 바꿨다. 폭 고정 과제 단추(전체, 과제명, 과제명 외 N, 선택 없음)와 목록 팝업(검색, 전체 선택과 해제, 기록 많은 순, 0건은 선 아래), 고른 과제 칩(x 로 빼기, 넘치면 +N). 필터 상태는 `filterCats` 하나(null 전체, Set 고른 과제)로 합쳤고 할 일 탭의 따로 놀던 과제 필터(`noteFilterCat`, 드래그 손잡이, `tc_filterMax`)를 없앴다. 할 일 목록, 일정 상세, 주간 과제별 줄이 같은 필터를 따른다. 열람 창 내 일정 겹은 필터를 타지 않는다. 버전과 DB 는 바꾸지 않는다. 기획: [docs/FILTER-MULTI.md](docs/FILTER-MULTI.md), 위키 [과제 필터](docs/wiki/과제-필터.md).

## 🆕 2026-10-30, v0.25.0: 개인 및 다른 사람 일정 주간 보기(과제별 줄)

날짜 제목 옆 [월간 | 주간](`#calViewSeg`, 창마다 `tc_calView`, `tc_peerView`). 월간은 날짜 격자 그대로이고 주간은 과제 탭처럼 과제별 줄 표다(`renderWeekRows`, 월요일 시작, 빈 과제도 줄, 분류 없는 기록은 "분류 없음" 줄). 다른 사람 일정 겹쳐 보기는 같은 DB 과제면 그 줄 안에 내 막대를, 겹치지 않는 내 과제는 굵은 선 아래 내 과제 줄로 둔다. 나란히 보기도 같은 규칙(같은 DB 과제 위에서 양쪽 차선 수 맞춤). 내 일정 겹(`buildMineOverlay`)에 내 과제의 키, 이름, 색(`_cat`)을 더했고 `categoryId` 는 그대로 null 이다. 내 과제 목록은 겹 끝 한 칸(`_mineCats`)으로 와서 `meta.mineCats` 로 프레임에 간다(호스트 C# 그대로). 처음 구현(4316c53)의 "월간 한 줄 크게" 주간은 걷었다. 버전과 DB 는 바꾸지 않는다. 기획: [docs/PERSONAL-PEER-WEEK-VIEW.md](docs/PERSONAL-PEER-WEEK-VIEW.md).

## 🆕 2026-10-29, v0.25.0: 다른 사람 일정 열람 창 기간 막대 공용화

다른 사람 일정 열람 창(겹쳐 보기 및 나란히 보기)의 월간 달력 그리기를 개인 달력과 같은 주 단위 연속 기간 막대(`renderMonthBars`)로 통일했다. 겹쳐 보기에서는 상대방 일정 차선 아래에 내 일정 차선을 상하로 분리해 배치하고, 내 일정 막대에는 테마 전용 토큰을 적용한다. 나란히 보기 줄 높이 맞춤과 오른쪽 달력 클릭 날짜 판정도 막대 달력 구조에 맞췄다. 버전과 DB는 바꾸지 않는다. 기획: [docs/PEER-RANGE-BARS.md](docs/PEER-RANGE-BARS.md).

## 🆕 2026-10-29, v0.25.0: 타인 일정 고르기 조직도 본인 표시와 최근 본 사람 삭제

'👥 다른 사람 일정' 팝오버의 '조직도' 탭과 '사람' 탭의 '내 부서' 묶음에 본인(`(나)` 꼬리표, 비활성, ☆ 없음)을 표시하고 조직 인원수(`N명`)에도 본인을 포함한다. '최근 본 사람' 묶음에는 각 행 오른쪽에 개별 삭제 단추(`✕`)를 두고 머리말 오른쪽에 `전체 지우기` 단추를 더했다. 버전과 DB는 바꾸지 않는다. 기획: [docs/PEER-ORG-RECENT.md](docs/PEER-ORG-RECENT.md).

## 🆕 2026-10-29, v0.25.0: 근태 탭과 근태 보고 창, 일간 전송은 기록 저장까지 기다린다

상단 탭에 근태를 더했다. 이 앱으로 보낸 일간 보고(`cal_report_daily`)를 달력으로 보여 주고, 날짜를 누르면 위젯에서는 따로 뜨는 근태 창(`WinKind.Attend`, `?win=attend`), 브라우저에서는 근태 탭 안 화면 전환으로 보고 화면이 열린다. 내용은 회사 양식처럼 한 칸이고 오른쪽 패널에서 캘린더나 보고한 날짜를 과제별로 불러온다. 작성 중 글은 이 PC 에 임시 저장한다(`tc_attDraft:<who>:<날짜>`). DB 구조와 버전은 바꾸지 않는다(구조 19). 기획 [docs/ATTENDANCE-PLAN.md](docs/ATTENDANCE-PLAN.md), 결정 9 보완, 10, 11.

- **계약 개정(결정 9)**: 일간 전송은 회사 되읽기 확인(vr==1) 뒤 `cal_report_daily` 와 `cal_report_hours` 저장을 기다리고, 커밋돼야 성공(`__netcusResult(true)`)을 알린다. 실패는 "처리를 완료하지 못했습니다. 다시 시도해 주세요." 이다. `INetcusHost.SaveDailyReport` 는 `Task<bool>` 이 됐고 일간의 백그라운드 재시도(10, 30, 60초)와 일간 `__reportRecordFailed` 는 없어졌다. 주간은 그대로다. 보고서 모달의 일간 전송도 같은 길이다.
- 호스트 명령: `attendOpen`(메인 창만), `attendWinReady`, `attendNav`(근태 창에서 메인 창으로), `reportDailyList`(`ReportDb.ListDailyAsync`, 400일 상한). 알림 `__netcusProgress`, `__netcusResult` 는 메인 창과 근태 창 모두로 가고, 커밋 뒤 `__reportDailySaved` 를 보낸다. 근태 창 허용 목록은 웹 `ATTENDWIN_CMD` 와 호스트 `AttendWinCommands` 가 같아야 한다(시험).
- 보고서 모달은 자기가 보낸 전송일 때만(`__rptSendArmed`) 회신 문구와 토스트를 낸다.
- 시험: `attendance-web`, `attendance-host` 추가, 실제 위젯 루프 `tests/loop-attendance.mjs`.
- **사용자 피드백 반영(같은 날)**: 근태 칸의 미기록을 빼고(기본 정근, 이 화면은 `status` null 을 보내지 않는다), 불러오기의 덮어쓰기 확인을 없앴다. 오른쪽 패널은 **가져오기**(출처 캘린더, 근태관리와 날짜 칸)로 바꾸고 "보고한 날짜" 출처를 지웠다. 근태 창의 다른 날짜 캘린더는 새 중계 `attendSourceReq`(근태 창) → 메인 창 `__attendSourceFor` → `attendSourcePush`(메인 창만) → 근태 창 `__attendSource` 로 받는다(호스트가 날짜를 확인하고 `{date, source}` 를 JSON 으로 다시 쓴다). 근태관리는 `netcusWeekMerge`(읽기만)로 그날 회사 일간보고를 읽는다. 근태 창 허용 목록은 여섯(`attendSourceReq`, `netcusWeekMerge` 추가). "회사 달력 표시" 미리 보기를 없앴다. 보고 성공 뒤 창을 닫지 않고 보기 화면으로 바꾸고, 보고한 날은 보기 화면으로 먼저 연다([수정], [닫기]). 기획 §8.
- **사용자 피드백 반영(둘째)**: 보기 화면을 없애고 날짜를 누르면 보고한 날도 바로 쓰기 화면(보낸 시각은 상태 줄), 가져오기 출처 이름 `[캘린더] [인트라넷]`, 머리의 × 제거, Esc 는 닫기와 같다(고친 글이 있으면 묻는다). [docs/ATTENDANCE-PLAN.md](docs/ATTENDANCE-PLAN.md) §9.
- **인트라넷에서 확인**: 보고 성공 뒤 회사 사이트 확인용 창은 닫고, 근태 창 하단 링크로 그 달 인트라넷 근태관리 달력을 그 날짜에 맞춰 연다(읽기만, 호스트 명령 `netcusViewMonth`). §10.
- **가져오기 서식, 날짜 검사**: 가져오기 옵션에 머리기호와 들여쓰기(처음은 보고서 일간 서식, 근태 창에서 고르면 기억). 없는 날짜(4월 31일, 평년 2월 29일 등)는 웹과 호스트에서 보내기 전에 막는다. §11.
- **과제 블록(결정 12)**: 한 칸 글을 과제 블록으로 바꿨다. 과제명은 캘린더 과제에서만 고르고(편집 창에서 못 바꾼다, 없으면 메인 창 과제 창을 여는 호스트 명령 `attendCatNew`), 시간은 숫자 칸, 내용은 자유. 맨 위 자유 메모, 한 것 없는 과제는 `: 0`. 가져오기 출처는 캘린더와 이전 보고(인트라넷 불러오기 제거, 근태 창 허용 목록에서 `netcusWeekMerge` 제외). 보내기 단추 이름은 "보고". §12.
- **과제 블록 다듬기(사용자 시험 뒤)**: 시간 칸 52px(돌림 단추 없음, ↑ ↓ 0.5, Shift 1, 휠 막음, 0.5 단위 맞춤), ▲ ▼ 제거하고 캘린더 과제 순서로 자동 정렬, 글로 보기 대신 오른쪽 [미리보기] 탭, [+ 과제 추가]는 마지막 블록 아래, [전체 초기화](묻지 않고 되돌리기 없음). 임시 저장은 안내 없이 이어서 열고 "버리고 처음 상태로" 는 없앴다. §12.7, §12.8.
- **시간 칸 화살표, 미리보기 색 표시 제거**: 시간 칸을 보고서 창처럼 기본 숫자 칸(0~24, 0.5)으로 되돌려 마우스를 올리면 칸 안에 위아래 화살표가 나온다(포커스가 있을 때 휠은 막음). 미리보기는 색 없이 나갈 글만 보인다(보내기 막는 규칙은 그대로). §12.9.
- **복사 단추와 자물쇠 제거**: 하단과 미리보기의 [복사]를 없앴다(미리보기 글을 드래그해 복사). 과제명 옆 자물쇠 표시도 없앴다. §12.10.
- **주간보고(결정 13, DB 구조 20)**: 근태 탭 [일간][주간]. 주간은 목록부터(번호, 제목, 기간, 상태 작성 중/완료, 날짜, [작성]), 편집은 진행사항과 차주계획 과제 블록, 과제투입시간(진행사항을 따라가고 `-----` 와 `합계 : n`), 회의내용. 기간은 주 고르기 달력(고른 달 기준 제목), 가져오기는 이번 주 일간 보고와 지난주 차주계획, 미리보기는 인트라넷 주간 폼 모양. 보고는 회사 폼을 채워 열고(회의내용 `resultwork` 포함, 미처리사항과 문제점은 그대로) 기록에 회의내용까지 남긴다. 새 호스트 명령 `reportWeeklyList`, 근태 창 허용 목록 아홉. DB 구조 20: `cal_report_weekly.meeting`(`v20-weekly-meeting.sql`). 일간 미리보기도 인트라넷 근태관리 입력 화면 모양으로 바꿨고, 일간과 주간의 설명 문구를 걷어냈다. 위키 [근태 주간 보고].
- **주간 자유 글과 MM 원천(결정 14, 2026-10-30)**: 주간 진행사항과 차주계획은 자유 글 한 칸. 과제투입시간은 진행사항과 따로 움직이는 과제 목록(캘린더 과제에서만 고름, 시간은 숫자 칸, 한 줄에 하나, 세로로 가지런히). 가져오기 일간은 시간 목록과 진행사항 초안을 덮어쓴다. 맨먼스 원천은 주간 과제투입시간이고 새 표 `cal_report_weekly_hours`(사람, 주, 줄, 과제명, 공식 과제 id, 시간)에 주간 기록과 한 트랜잭션으로 남긴다(구조 20 에 합침). 과제 추가 때 화면이 출렁이던 것(화면 전체 다시 그리기, 반짝임, 스크롤 이동)을 없앴다. [+ 과제 추가]는 열어 둔 채 여러 과제를 체크해 넣고 빼는 체크 목록이고, 과제투입시간 칸 오른쪽 위에 고정된다. 패널에 [전체 선택] [전체 해제]. 일간, 주간 편집의 스크롤 영역은 스크롤바 자리를 늘 비워 두어(scrollbar-gutter) 스크롤바가 생겨도 폭과 패널 위치가 그대로다.
- **보고서 창의 일간, 주간 작성 입구를 숨겼다(2026-10-30)**: 두 탭에 `hidden`, 보고서 창은 기간 취합으로 연다. 코드는 보고서 창을 없앨 때 한 번에 걷는다.
- **v20 이 옛 주간보고 기록을 지운다(2026-10-30)**: `v20-weekly-meeting.sql` 3-2 가 19 에서 올릴 때 `DELETE FROM cal_report_weekly` 를 한 번 돌린다. 옛 행은 MM 시간 줄이 없고 근태 탭 전이라 사용자가 본 적이 없다(원본은 인트라넷). 일간 기록은 그대로. 배포 전 백업 필수.
- **닫을 때 묻지 않는다(2026-10-30)**: 일간, 주간 모두 "작성 중인 내용이 있습니다" 창(`#atAsk`, `#awAsk`)을 없앴다. 닫기, 창의 X(`__winCloseRequest` 는 보내는 중이 아니면 늘 `close`), Esc, [목록], 탭 이동은 임시 저장을 쓰고 바로 떠난다. 보내는 중(`busy`)만 막는다.

## 🆕 2026-10-26, v0.25.0: 구성원 소속별 편집과 순서 조정

구성원 편집에 조직 트리를 추가했다. 전체, 조직(하위 포함), 소속 없음에서 구성원을 찾고 수정한다. 순서 편집은 선택한 목록 안에서 이동하되 전체 명부 하나의 순서를 사용한다. 다른 조직 구성원의 자리는 유지하며, 저장은 기존 전체 명부 검증과 관리자 관문을 사용한다. DB 구조와 버전은 바꾸지 않는다. 기획: [docs/MEMBER-ORG-ORDER.md](docs/MEMBER-ORG-ORDER.md).

## 🆕 2026-10-26, v0.25.0: 공유폴더 업데이트용과 처음 설치용 Full 분리

`배포-빌드.cmd`가 기존 이름의 업데이트용과 `-full.exe` 처음 설치용을 함께 만든다. Full에만 WebView2 오프라인 런타임을 포함한다. 업데이트용은 런타임 미설치 PC에서 Full을 안내하고 설치 전에 중단한다. `latest.json`과 배포 SQL은 업데이트용 파일과 해시를 사용한다. 버전은 바꾸지 않았다. 기획: [docs/INSTALLER-VARIANTS.md](docs/INSTALLER-VARIANTS.md).

## 🆕 2026-10-26, v0.25.0: 설치기에 WebView2 오프라인 런타임 필수 포함

런타임 설치 파일이 없으면 말없이 제외하던 동작을 지웠다. PowerShell 빌드와 Inno 직접 컴파일 모두 누락을 거부한다. 공식 x64 Standalone 설치기를 패키징하고, 대상 PC에 런타임이 없을 때 앱보다 먼저 설치한다. 버전과 DB는 바꾸지 않는다. 기획: [docs/INSTALLER-WEBVIEW2.md](docs/INSTALLER-WEBVIEW2.md).

## 🆕 2026-10-26, v0.24.0: Git, SVN 기능 전량 삭제(DB 구조 18), 과제 순서와 상태 체크박스, 구분과 날짜 독립(DB 구조 19)

0.24.0 은 아래 두 묶음을 한 판으로 낸다. 배포 SQL 하나가 구조 17 에서 19 까지 올린다.

### Git, SVN 기능 전량 삭제, DB 구조 18

`e072104` feat(remove-git). 기획 [docs/GIT-SVN-REMOVAL.md](docs/GIT-SVN-REMOVAL.md), 결정 [docs/DECISIONS.md](docs/DECISIONS.md) 결정 7. **DB 구조 번호가 18** 이 된다(`DbGate.AppStructureVersion = 18`). 배포 SQL 의 이관 조각 사슬은 13 에서 18 이고, 이번에 `db/deploy/migrations/v18-remove-git.sql` 이 붙는다. **되돌릴 수 없는 삭제**가 들어 있으므로 배포 SQL 을 돌리기 전 Workbench 백업이 필수다(docs/DB-RELEASE-OPS.md 4.2).

- 웹: 하루 패널의 '커밋 내역' 탭과 커밋 불러오기(그날, 여러 날), 달력의 커밋 칩, 과제 창의 Git, SVN 저장소와 작성자 카드, Git, SVN 작성자 설정, 일간, 주간, 기간 보고서와 월간 보고의 커밋 항목, 다른 사람 일정 보기의 커밋 탭, 커밋 기록 전용 일정 창(`#entryModal`), 사용설명서의 Git 장을 지웠다. 옛 XML, localStorage, DB 스냅숏의 커밋 기록(`source="git"`)은 버리고, 커밋 목록, 저장소 경로, 작성자, 커밋 본문 설정은 읽지 않는다(`dropLegacyGit`). XML 내보내기도 그 값들을 쓰지 않는다. 패치노트의 지난 이력은 그대로 둔다.
- 호스트: `widget/Svn.cs`, `widget/RepoPaths.cs` 삭제. 명령 `gitlog`, `gitauthor`, `gitcheck`, `pickfolder` 삭제. '과제 데이터 내보내기'(`exportResearch`)는 남되 `calendar/캘린더.md` 만 쓴다(폴더 `과제데이터_<과제>_<시작>_<끝>`, Git, SVN patch 없음). 사용자 PC 의 `repo-paths.json` 은 지우지 않고 읽지도 않는다.
- DB(v18 조각): `cal_entry` 의 `source='git'` 행(커밋 기록)을 그 메모, 장소, 공수와 함께 지우고(예외일은 FK CASCADE), `cal_entry_commit` 표, `cal_entry.source`, `cal_category.uses_repo`, `cal_user_pref` 의 `git_author`, `svn_author`, `git_commit_body` 칸과 그 CHECK 를 없앤다. 다시 돌려도 있는 것만 지운다. 정본 스키마, 권한 파일(`grants-calendar.sql`, `server-app-account.sql`), 시드와 데모, `init-calendar.ps1` 표 목록, `xml-to-db` 를 18 에 맞췄다. 부팅 조회는 8개 표.
- 시험: `vcs-branching.test.mjs`, `commit-merge.test.mjs` 삭제. `git-removal.test.mjs`(호스트와 DB 흔적 0, 판 번호 사슬), `git-removal-web.test.mjs`(웹 흔적 0, 옛 XML 가져오기에서 커밋 기록 버림, 내보내기, 보고서 데이터) 추가. `db-schedule-image.mjs` 는 구조 번호를 박지 않고 `DbGate.cs` 에서 읽는다. 하네스가 이름으로 컴파일하던 `RepoPaths.cs` 를 목록에서 뺐다.
- 확인: 전체 strict 3094 pass, 0 fail, 0 skip. MySQL 8.4 에서 구조 17 복제본과 개발 DB 에 v18 실행(커밋 기록 128건 삭제, 일정 3628 에서 3500, 다시 돌리면 바뀌는 것 없음, 칸 삭제는 INSTANT). DB 하네스 calendar-adapter, loop-calendar-write(126), dryrun-xml-to-db(22), loop-peer-view(24), db-project-calendar(54), db-schedule-image(42) 통과, 실제 앱 확인.
- 문서: README, USAGE(§7 은 '삭제됨' 안내로), SPEC(§8 의 git 항목은 폐기 표시), docs/ARCHITECTURE, DECISIONS, PEER-VIEW-FULL, DB-RELEASE-OPS, ROADMAP, db 문서들, tests/README, 위키(새 쪽 '지운 기능'). `docs/DB-SCHEMA.html` 은 재생성한 `tools/schema-report/schema.json` 으로 다시 만들었다.

### 과제 순서 No 와 옮기기, 상태 체크박스, 구분, 상태, 날짜 연결 규칙 삭제, DB 구조 19

`aa148b2` feat(project-admin), 기획 `d183f8c` [docs/PROJECT-ADMIN-UX.md](docs/PROJECT-ADMIN-UX.md), 결정 [docs/DECISIONS.md](docs/DECISIONS.md) 결정 8. **DB 구조 번호가 19** 가 된다(`DbGate.AppStructureVersion = 19`). 이관 조각 사슬은 13 에서 19 이고 `db/deploy/migrations/v19-project-order.sql` 이 붙는다. 다음 판(0.24.0 예정)은 구조 18(Git 삭제)과 19 를 함께 싣는다. 폐쇄망 순서는 배포 SQL 먼저, 그다음 비공개 저장소의 과제 데이터 최신화 SQL(구조 19 의 `sort_no` 를 채운다, docs/DB-RELEASE-OPS.md 4.2).

- DB(v19 조각): `project.sort_no INT UNSIGNED NULL`(그 구분 안의 순서)을 `status_id` 뒤에 INSTANT 로 더하고, 보이는 과제에 구분마다 그때 화면 순서(통상명칭, 비었으면 사업명)로 1 부터 매긴다(숨긴 과제는 NULL). `section_code`, `status_code` 의 표 설명에서 고정 번호 문구를 뺀다. 다시 돌리면 빈 번호만 채운다. 정본 스키마, `load-template.sql`((5) 넣은 순서로 번호), `setup-taskcalendar.ps1`(처음 순서 채우기, 보호 행 검사와 켜기 삭제), 데모 DB 를 맞췄다.
- 호스트: 명령 `projectReorder { sectionId, uids }`(`ProjectDb.ReorderProjectsAsync`, 그 구분의 보이는 과제 전체를 한 트랜잭션에서 1 부터, 집합이 다르면 `stale` 로 거부, 권한은 `OpenWriteAsync`). 새 과제, 구분을 바꾼 과제, 숨김을 푼 과제, 휴지통 복구 과제는 그 구분의 맨 뒤 번호. 목록 정렬은 구분 순서, `sort_no`(NULL 뒤), 표시 이름. 선진행이면 날짜와 상태를 NULL 로 덮던 저장 규칙과 구분 2, 상태 2 코드 행의 숨김, 삭제 거부를 지웠다. `CodeIds` 는 상태 색 상수만 남는다. 과제 캘린더의 읽기 전용 문구는 "숨긴 과제라 읽기 전용입니다."
- 웹: 공식 과제 목록에 No 칸(그 구분 안에서 몇 번째, 거른 뒤에도 전체 기준). 관리 창에서만 손잡이 ⠿ 끌기(거르는 동안 막음)와 ⋯ 메뉴(맨 위로, 한 칸 위로, 한 칸 아래로, 맨 아래로, N번째로 이동). 상태마다 체크박스(`tc_projStatusOff` 에 끈 상태 기억, 관리 목록, 찾아보기, 재연결 고르기가 함께 씀)로 '진행중만'과 상태 고르기 상자를 대신한다. Excel 은 같은 순서와 No, 부제에 `뺀 상태=`. 참조 id 줄, 구분 색 점, 선진행 잠금과 개발 날짜 비우기를 지웠다. 남긴 것은 새 과제 개발 날짜 기본값, 상태 색, 비슷한 과제 확인창, 무결성 검사.
- 시험: `project-order.test.mjs`, `project-order-web.test.mjs` 추가. code-ids-app, code-ids-db, setup-taskcalendar, trash, xlsx-export, release-sql(흉내기에 v19) 등을 새 규칙으로 고쳤다. 실 위젯 루프 loop-admin-hub, loop-trash, loop-ui-integrity 갱신.
- 확인: 전체 strict 3143 pass, 0 fail, 0 skip. loop-admin-hub, loop-trash(299), loop-ui-integrity(위반 0). MySQL 에서 구조 18 복제본과 개발 DB 에 v19 실행. 실제 위젯에서 No 칸, ⋯ 메뉴로 옮긴 순서의 DB 저장, 거를 때 끌기 막힘, 상태 체크박스, 선진행 폼이 잠기지 않음, 어두운 테마 확인.
- 문서: PROJECT-ADMIN-UX(구현 메모), CODE-TABLE-IDS §3, DECISIONS 결정 8, DB-RELEASE-OPS, db 문서들(TABLE-DESIGN ADR-24, ARCHITECTURE, CALENDAR-TABLE-DESIGN §5.6.3-a, DESIGN_NOTES, README, ROADMAP, deploy/README), TRASH-DELETE, 위키(새 쪽 '공식 과제 순서와 거르기', 관리 화면, 과제 캘린더, 지운 기능). `docs/DB-SCHEMA.html`, `db/table-design-report.html` 은 다시 만들었다.

## 🆕 2026-10-23, v0.23.0: 과제 공용 캘린더, 월간 보고, 개인 달력 기간 막대와 한 화면 입력, 시각 5분 단위, 개발 시작과 종료 기본값, 사용 영상 안내, 공용 회의실, 관리 창, DB 버전 관문 (구조 13 에서 17)

0.22.0 이후 커밋을 한 판으로 낸다. **DB 구조 번호가 17** 이 된다(`DbGate.AppStructureVersion = 17`, 정확히 같아야 연다). 배포는 `installer/publish-update.ps1 -Build` 가 만드는 `release-v0.23.0.sql` 하나다. 이관 조각 사슬은 `db/deploy/migrations/` 의 v14(버전 관문, cal_schema_meta 키), v15(공용 회의실), v16(cal_project_event, cal_project_change), v17(project.dev_start_date 와 CHECK chk_project_dev_dates, project_schedule_image)이다. 순서는 **Setup 먼저 공유 폴더에, 그다음 SQL**(db_updating 을 닫고 조각을 돌린 뒤 한 트랜잭션으로 연다, docs/DB-RELEASE-OPS.md).

- v17 조각 4b: 개발 시작과 종료가 둘 다 NULL 인 기존 과제를 계약 시작 + 1달, 계약 종료 - 1달로 채운다(계산한 시작 <= 종료일 때만, 다시 돌려도 안전). 일회 SQL `db/deploy/oneoff/dev-dates-from-contract.sql` 과 같은 규칙이고, 신규 과제는 앱이 같은 규칙으로 채운다. 시험 흉내기(tests/release-sql-sim.mjs)가 이 문장과 ROW_COUNT() 를 읽는다.
- 사용 영상은 DB 를 쓰지 않는다(공유 폴더 guide\guide.json 판 번호, docs/GUIDE-VIDEOS.md).

## 🆕 2026-10-16, v0.22.0: 창 버튼(최소화, 최대화, 닫기), 맨 앞에 띄우기 단순화, 다른 사람 일정 보기 독립 창(PeerWindow), 펼침 칸 높이 정정 (스키마 변경 없음, v13)

0.21.0(스키마 v13, 코드표 번호 키)은 빌드만 하고 사내에 배포하지 않았다. 사내 설치본(0.19.0)에서 바로 이 버전으로 올린다. **서버 스키마, GRANT 변경 없음**(v13, `CalendarDb.ExpectedSchemaVersion = "13"` 그대로). 0.19.x 나 0.20.0 에서 올리는 곳은 0.21.0 의 DB 단계(v12 DB 면 `db/deploy/migrate-code-ids.cmd`, 회사 서버면 `db/deploy/README.md` 대로 v13 DB)를 먼저 마친 뒤 앱을 올린다. 기획 [docs/WINDOW-UI.md](docs/WINDOW-UI.md).

- `ba5c535` fix(window): 맨 앞에 띄우기 중 `SaveSettings` 가 확대 좌표를 평소 창 크기로 저장하던 문제, 최소화나 숨김 상태에서 진입하면 화면만 어두워지던 문제. [docs/BUG-FOCUS-RESTORE.md](docs/BUG-FOCUS-RESTORE.md).
- `c4308a3` fix(peer): 밀도 '펼침' 의 `grid-auto-rows:minmax(74px,auto)` 를 `minmax(min-content,auto)` 와 칸 `min-height:74px` 로. 줄이 내용만큼 늘고 넘칠 때만 격자가 스크롤된다(겹쳐 보기, 나란히 보기, 내 달력 모두).
- `c464445` docs: WINDOW-UI 기획.
- `4accafc` feat(window): 창 버튼 셋과 제목줄 두 번 누르기, 맨 앞에 띄우기를 Topmost 만으로(스크림과 1100x800 확대 제거, ba5c535 의 확대 좌표 보정도 제거), 최소화 중 저장이 -32000 좌표를 쓰던 결함.
- `75a806f` feat(peer): 열람 창을 독립 창 `widget/PeerWindow.cs` 로. `#peerModal` 오버레이 제거, 웹은 `?peerwin=1` 에서 `#peerWin` 껍데기만 편다.
- `e9cc1fc` fix(window): 독립 리뷰 수정(열람 창 회신 길, 맨 앞 중 열람 창 Topmost, 배율 혼합 복원, 최소화 고립, 작업 영역 변경, 번호 없는 읽기 거절, ProcessFailed).

주요 구조:
- **최대화**: `WindowStyle="None"`, `AllowsTransparency="True"` 라 `WindowState.Maximized` 를 쓰지 않고 창이 있는 모니터의 작업 영역(`MonitorFromRect` 의 `rcWork`, 물리 px)에 직접 맞춘다. 복원 좌표와 최대화 여부를 창 위치 설정에 저장해 시작할 때 되살린다. 최대화 중 끌면 커서 밑으로 복원, Win+위 지원. 최대화 중 `WM_DISPLAYCHANGE`, `WM_SETTINGCHANGE`(`SPI_SETWORKAREA`)에 작업 영역으로 다시 맞춘다. 웹 메시지 `winMinimize`, `winMaximizeToggle`, 상태 알림 `__setWinState`. 최소화 버튼은 트레이를 켠 일반 창 모드에서만(위젯 모드는 작업 표시줄 단추가 없어 되돌릴 길이 없고, 최소화되면 바로 되살린다). 트레이 보이기, 트레이 끄기, 크기 프리셋, 다음 모니터로, 위치 초기화는 최소화를 먼저 푼다.
- **맨 앞에 띄우기**: 크기와 위치는 그대로 두고 Topmost 만 켜고 끈다(다시 누르거나 Esc). 켜져 있는 동안 열람 창도 Topmost 를 따라간다.
- **PeerWindow**: 일반 창 테두리, Owner 없음, 작업 표시줄에 따로, 창 하나 재사용(다시 고르면 앞으로 가져와 대상만 바꿈). 메인과 **같은 WebView2 환경**과 `tcapp.local` 매핑이라 localStorage(즐겨찾기, 테마)를 함께 쓴다. 메시지는 메인과 같은 `OnWebMessage` 로 오되 **명령 넷의 허용 목록**(`peerWinReady`, `peerSchedule`, `membersGet`, `peerMine`)만 받고 나머지는 거절과 로그. 보는 사람은 호스트 세션에서 읽는다(웹이 정하지 않음). 자리(평소 좌표와 최대화)는 `widget.settings.json` 의 `Peer` 에 하나 저장하고 `FitPeerRect` 로 화면 안에 맞춘다. 앱 종료, 로그아웃, 다른 계정 로그인이면 닫는다. 렌더러 프로세스 실패는 다시 읽고 브라우저 실패는 창을 닫는다.
- **회신 길**: 열람 창 요청 번호는 `pw:<소금>:<명령>-<번호>`(창마다 다른 소금). 호스트는 요청을 보낸 `CoreWebView2` 를 받을 때 기록하고, 그 창이 아직 지금 열람 창일 때만 회신한다(닫았다 다시 연 창에 옛 회신이 가지 않는다). `peerWinReady` 말고는 `pw:` 번호가 없으면 거절.
- **겹쳐 보기의 내 일정**: DB 를 다시 읽지 않고 호스트가 메인 창의 `__peerMineSnapshot` 을 `ExecuteScriptAsync` 로 받아 열람 창에 넘긴다(`peerMine`, 프레임은 `__peerSetMine` 으로 겹만 갈아 끼우고 필터와 고른 날은 유지). 메인 상태가 정본이라 저장 전 편집도 보인다.

시험: `tests/window-buttons.test.mjs`(신규), `tests/focus-restore.test.mjs`(Topmost 만 켜는 계약으로 다시 씀), `tests/peer-window.test.mjs`(신규, `FitPeerRect` 는 C# 그대로 컴파일), `tests/peer-expand-scroll.test.mjs`(신규). 열람 창 관련 기존 시험(peer-picker, peer-overlay, peer-view-full 등)과 실 위젯 루프는 독립 창 기준으로 옮겼다(루프는 `peerwin=1` 대상에 따로 붙는다).

알려진 한계([docs/WINDOW-UI.md](docs/WINDOW-UI.md) §5):
- 열람 창 자리는 DIP 로 하나만 기억하고 `FitPeerRect` 는 메인 창 DPI 로 환산한 작업 영역에 맞춘다. 모니터마다 배율이 다르면 다른 배율 모니터에 두었던 자리가 조금 어긋나게 열릴 수 있다(화면 밖으로 나가지는 않는다).
- 트레이를 켠 일반 창 모드에서 최대화 중 Win+아래는 복원하지 않고 최소화한다(`StateChanged` 만으로는 최소화 경로를 가를 수 없다). 다시 열면 최대화 그대로라 상태는 어긋나지 않는다.

- 게이트: `TC_TEST_STRICT=1 node tests/run-tests.mjs` exit 0, strict 2706/0/0. 실 위젯 루프 33/33 을 두 번(리뷰 수정 전과 뒤). 버전 단일 소스 정합(`tests/version-sync.test.mjs`). 인스톨러 빌드와 `latest.json` sha256 대조는 릴리스 빌드 때.

---

## 🆕 2026-10-16, v0.21.0: 코드표 번호 키(발주처, 구분, 상태, 직급), 기존 DB 이관 마스터 cmd (스키마 v13, DB 먼저)

0.20.0(스키마 v12, 보고서 글 편집 판)은 사내에 배포하지 않았고, 코드표 번호 키 전환을 0.21.0 으로 따로 낸다(2026-10-16 사용자 결정). 이 0.21.0 빌드도 배포하지 않았고 0.22.0(스키마 v13 그대로)이 대신한다. 사내 설치본(0.19.0)에서 바로 이 버전으로 올린다. **서버 스키마가 v12 에서 v13 으로 바뀐다**(`CalendarDb.ExpectedSchemaVersion = "13"`). 배포 순서는 **DB 먼저, 그다음 앱**이다. 0.21.0 앱은 v12 DB 를, 0.19.x 와 0.20.0 앱은 v13 DB 를 거부한다.

- 회사 서버를 새로 만들 때: `db/deploy/setup-taskcalendar.cmd`. 구버전 DB `taskmgr` 에서 과제 트랙을 복사하면서 코드 이름을 번호로 바꾼다.
- 데이터가 있는 v12 DB: `db/deploy/migrate-code-ids.cmd`(새 마스터 cmd). 판번호(13 이면 할 일 없음, 12 가 아니면 멈춤), 옛 모양, 앱 계정 세션(PROCESSLIST)을 확인하고, 확인(Y) 뒤 mysqldump 백업(`--databases` 없이, `.partial` 로 떠서 1KB 와 `-- Dump completed` 확인 뒤 이름 확정)을 검증한 다음에만 `migrate-2026-10-15-code-ids.sql` 을 `--force` 없이 돌린다. 실패하면 DB 상태(판번호, 옛 열, 옛 기본키, 옛 외래키)를 다시 읽어 절단 전과 절단 뒤를 가르고, 절단 뒤면 `restore-taskmgr` 되돌리기 명령을 찍는다. 종료코드 0~5. 계약 `tests/migrate-code-ids-cmd.test.mjs`.
- 이미 v13 인 DB: 할 일 없음.
- GRANT: 앱 계정의 안 쓰는 UPDATE(cal_entry_commit, cal_todo_day_note, cal_room)를 뺐다. 이관 SQL 이 이미 받은 DB 에서도 거둔다.

- **코드표 번호 키**(`67378a6`, `0cd0b43`, `3a80a8a`, `4de2d7f`, `bff7355` 리뷰 수정, 기획 [docs/CODE-TABLE-IDS.md](docs/CODE-TABLE-IDS.md)): `customer`, `section_code`, `status_code`, `title_code` 의 기본키를 `SMALLINT UNSIGNED` 번호로 바꾸고 이름은 UNIQUE 라벨로 남겼다. 자식 열은 `project.customer_id`, `section_id`, `status_id`, `app_user.title_id` 이고 외래키는 ON UPDATE/DELETE RESTRICT. 웹과 호스트의 편집, 관리 메시지는 번호로 오간다. 동작은 고정 번호로 판정한다(구분 2 선진행, 상태 2 종료). 이 두 행은 숨김과 삭제를 막고 개명은 허용한다. 이관 SQL 과 setup 은 고정 번호 행이 없으면 멈추고, 숨겨져 있으면 되살리며, AUTO_INCREMENT 를 고정 번호보다 크게 맞춘다. 낡은 진입점(`init-db`, `migrate`, 지난 `migrate-2026-*.sql`)을 지웠고 진입점은 `setup-taskcalendar` 하나다. 운영 스크립트 기본 DB 는 `taskcalendar`.
- **문서와 정리**: v13 실제 DB 덤프로 `DB-SCHEMA.html`, `table-design-report.html` 재생성(`544ce1d`), HANDOFF 에 QA 결과 기록(`307417f`), SQL 주석의 AI 티 나는 기호 정리(`05c43ef`, 주석만), 호스트 화면 문구와 문서의 기호 정리(`7e5066f`, `017dd65`).
- **리허설(2026-10-15)**: 이관한 복제본, `setup-taskcalendar` 로 새로 만든 DB, 이관한 로컬 실 DB 의 `information_schema`(열, 인덱스, 외래키, CHECK, 표 COMMENT)가 서로 같다. 로컬 실 DB 는 2026-10-15 에 이관했고 절단 관문과 사후 검증이 전부 0. 실 위젯 루프 33/33. strict 2508/0/0(코드표 번호 키 QA 시점).
- 게이트: `TC_TEST_STRICT=1 node tests/run-tests.mjs` exit 0, 0 fail, 0 skip. 버전 단일 소스 정합(`tests/version-sync.test.mjs`). 인스톨러 빌드와 `latest.json` sha256 대조는 릴리스 빌드 때.

---

## 🆕 2026-10-12, v0.20.0: 보고서 글 편집(일간, 주간), 주간 같은 기간 수정 화면, 보고서 묶음, 기본 과제 휴가와 기타, XML 병합 제거, 다른 사람 일정과 관리 화면 정리 (스키마 변경 없음)

0.19.1 은 사내에 배포되지 않았고, 사내 설치본(0.19.0)에서 바로 이 버전으로 올리는 판이었다. **서버 스키마, GRANT 변경 없음**(v12, `CalendarDb.ExpectedSchemaVersion = "12"` 그대로). `db/deploy/schema-calendar.sql` 은 주석만 바뀌었다(과제 삭제가 일정, 할 일, 공수를 함께 지운다는 설명). 이 빌드는 배포하지 않았고 0.21.0(스키마 v13)이 대신한다.

- **XML 병합 제거**(`6373cd3`, 기획 [docs/XML-MERGE-REMOVAL.md](docs/XML-MERGE-REMOVAL.md)): 가져오기는 언제나 전량 교체.
- **기본 과제 휴가, 기타**(`4b4a018`, 기획 [docs/DEFAULT-TASKS.md](docs/DEFAULT-TASKS.md)): 이름 기준 식별, `ensureDefaultTasks` 부팅 보장, '과제 없음' 상태와 미분류/기타 분류 로직 제거, `deleteCategory` 가 데이터를 함께 지움, `moveCategoryData` 옮기기, 이관 도구(`db/deploy/xml-to-db`)도 같은 규칙. **주의**: 일회성 NULL 정리는 두지 않았다(DB 미배포 전제). 0.19.x 에서 cat_no NULL 로 저장된 기록은 보고서에 나오지 않는다.
- **일간 보고서 글 편집**(`028409e`, [docs/REPORT-EDIT.md](docs/REPORT-EDIT.md)): 카드 X(이 보고서에서 빼기), 본문 자유 줄, 머리 줄 잠금, localStorage 임시 저장 `tc_rptDraft:<who>:<date>`, 보고서와 캘린더 분리.
- **주간 글 편집**(`2d04f4e`, `3e26bed`, [docs/WEEKLY-EDIT.md](docs/WEEKLY-EDIT.md)): 제목(자동, 잠금), 진행사항, 과제투입시간(읽기 전용), 차주계획. 임시 저장 `tc_rptDraftW:<who>:<from>_<to>`, 스키마 변경 없음.
- **주간 같은 기간 수정 화면**(`dbb050f`, [docs/WEEKLY-UPSERT.md](docs/WEEKLY-UPSERT.md)): `NcCrawlWeekly`, `NcFindSameWeek`, `NcPickSameWeek` 로 같은 기간 글을 찾아 `pjm_modify.jsp` 로 연다. 실사이트 수동 확인 대기.
- **보고서 묶음**(`033ba2d`, `7526e7b`, [docs/REPORT-GROUP.md](docs/REPORT-GROUP.md)): 초안 `group:{src:target}` 한 단계, 설정 창은 포인터 이벤트 끌어넣기와 ⋯ 메뉴, X.
- **다른 사람 일정, 관리 화면**(10-01~10-06 커밋): 겹쳐 보기, 나란히 보기, 사람 고르기(조직도 탭), 관리 허브 2~4차, '내 과제', 휴지통 통일, 관리자 아니면 관리 화면 차단, 화면 문구 기호 정리(`2deb3b6`).
- 게이트: `TC_TEST_STRICT=1 node tests/run-tests.mjs` exit 0, 0 fail, 0 skip. 실 위젯 루프 33/33. 인스톨러 빌드와 `latest.json` sha256 대조.

---

## 🆕 2026-10-01 — v0.19.1: 과제 순서 · 기간 칩 클릭 · 타인 일정 전체 보기 · 창 버튼·보고서 전송 정리 (스키마 변경 없음)

0.19.0 빌드 뒤 미배포 동안 들어온 사용자 제보·요구(2026-10-01)를 묶은 패치 릴리스다. **서버 스키마·GRANT 변경 없음**(v12 · `CalendarDb.ExpectedSchemaVersion = "12"` 그대로) — 0.19.0 과 같은 서버에 그대로 올린다.

- **과제 순서**(`9133ae8` · `fca2526` · 기획 [docs/CATEGORY-ORDER.md](docs/CATEGORY-ORDER.md)) — `renderCatModal` 이 개인/공식 재묶음 없이 `state.categories` 실제 순서를 보이고, 행마다 ▲▼(`moveCategory` = `guardEdit` → 이웃과 교환 → `save()` 1회 · `catMoveRow` 로 포커스·스크롤 유지). `fillCatSelect`(새 기록·빠른 추가·검색)의 optgroup 을 걷어 순서대로 한 목록. 보고서는 「기타」 맨 뒤·미분류 그 뒤 규칙 유지. 저장은 원래 `cal_category.sort_order` = 배열 순서라 호스트·DB 변경 없음. QA 가 찾은 좁은 폭 결함(≤440px ▲▼ 터치 하한 · 320px 행 링크 쪼개짐) 수정. 시험 `tests/category-order.test.mjs` · 실 위젯 루프 `tests/loop-category-order.mjs`.
- **기간 칩 클릭**(`ee83d77` · `592b5ca` · 기획 [docs/BUG-RANGE-CHIP-CLICK.md](docs/BUG-RANGE-CHIP-CLICK.md)) — 칩 클릭 날짜를 `chip.closest('.cell').dataset.date`(칸이 없을 때만 `data-occ`)로. 전에는 발생 **시작일**(`data-occ`)을 골라 시작일 달로 넘어갔다. 접힌 「이 날」 섹션도 펼친다 · 드래그는 `data-occ` 기준 그대로. 시험 `tests/range-chip-click.test.mjs` · 루프 `tests/loop-range-chip.mjs`.
- **타인 일정 보기 확장**(`c4f1e66` · `256420e` · 기획 [docs/PEER-VIEW-FULL.md](docs/PEER-VIEW-FULL.md)) — 호스트 `CalendarDb.LoadPeerScheduleJsonAsync` 가 부팅 스냅샷과 같은 행→state 매퍼(`EntryRowToState`·`TodoRowToState`·`CommitRow`)를 공유한다. 보냄: 과제(이름·색) · 일정(시간·장소·메모·반복·예외·작업일지 커밋) · 할 일. 안 보냄(P3): 알림 · 과제별 시간 · 근태 · 회의실 · 보고서 서식 · 저장소 경로·작성자 · 과제 설명. view_scope 확인이 먼저 · 일관 스냅샷 트랜잭션. 웹: PEER 에서 「할 일」·「커밋 내역」 탭 · 편집 수단 숨김 + 함수 PEER 조기 반환 · 기본 밀도 「펼침」 + 열람 밀도 `tc_peerDensity` 분리(내 화면 `tc_calDensity` 불변) · 열람 모달 ≤1400px·98vh. QA 결함: `hpost` 의 PEER 봉인이 열람 창 부팅의 자동 전송에도 「읽기 전용」 토스트를 냈다 → 자동 전송 목록 `PEER_SILENT_CMD` 는 조용히 버린다(목록 밖 기본 = 안내). 시험 `tests/peer-view-full.test.mjs` · `tests/peer-quiet-boot.test.mjs`.
- **UI 정리**(`148554e` · 기획 [docs/UI-CLARITY-2026-10-01.md](docs/UI-CLARITY-2026-10-01.md)) — 「넓게 보기」 → 「맨 앞에 띄우기」(제목줄 툴팁 `HB_TIP` · 아이콘 `ICON.front` · ☰ 메뉴·안내 문구 · 과거 패치노트는 그대로) · 회사 전송 모드(설정 라디오 `tc_netcusMode` · 보고서 배지) 제거 → 늘 `dryRun:false` + 실제 제출 전 확인 1회(주간은 폼만 채우는 그대로) · 트레이 사용 시 ✕ 가 이미 숨기므로 제목줄 「_」 버튼 제거(✕ 툴팁을 트레이 상태별로 · 호스트 동작 불변). 함께: `PEER_SILENT_CMD` 를 첫 `hpost(` 호출보다 앞에 선언(TDZ — 열람 창 부팅에서 `hpost` 가 던졌다). 시험 `tests/ui-clarity.test.mjs`.
- **위키**(`cdc0e98` · `6b7a97f` · `794a672` · `1a2c4dd`) — `docs/wiki/` 에 「과제 순서 바꾸기」·「날짜 누르기와 기간 일정」·「다른 사람 일정 보기」·「창 버튼과 트레이」·「보고서 회사 전송」 + 홈·사이드바.
- 게이트: `TC_TEST_STRICT=1 node tests/run-tests.mjs` 0 fail / 0 skip · exit 0 · 버전 단일 소스 정합(`tests/version-sync.test.mjs`). 인스톨러 빌드·`latest.json` sha256 대조는 릴리스 빌드 때.

---

## 🆕 2026-09-30 — v0.19.0: 새 주 DB `taskcalendar` · 구성원·직급·소속 관리 · 휴지통 · 스키마 v12 (breaking · 릴리스 커밋 전)

0.18.1 이후 배포 대기 중에 들어온 기능(개발종료일 · 사용자 관리 · 휴지통 · 직급·소속 관리)과 코드 품질 전면 조사 수정분을 묶고, **위젯의 접속 기본 DB 를 `taskmgr` → `taskcalendar` 로 바꾼** 릴리스다. 마지막 실배포판이 0.16 이라 폐쇄망의 `taskmgr` 는 0.16·0.17.1 이 계속 쓰고, 0.19 는 그 옆에 세운 새 DB 에 붙는다(두 DB 운영 — DEPLOY.md §0-6).

- **`DeployConfig.DbName` = `"taskcalendar"`** — 저장소 기본값 자체를 바꿨다(이전엔 "빌드 전에 손으로 바꾼다"였다). `taskmgr` 를 가리키는 운영 스크립트(`backup-taskmgr`·`restore-taskmgr`·`migrate-*`·`setup-taskcalendar` 의 원본 DB)는 그대로다 — 그쪽은 정말로 옛 DB 를 뜻한다.
- **`schema_version` 9 → 12** — v10 `project.dev_end_date`(`23d5fa3` · `migrate-2026-09-10-dev-end-date.sql`) · v11 `app_user.sort_order`(`4d22981` · `migrate-2026-09-10-user-sort-order.sql`) · v12 `sort_order` 를 `INT UNSIGNED` 로(`1690718` · `migrate-2026-09-10-user-sort-order-int.sql`). `CalendarDb.ExpectedSchemaVersion = "12"`.
- **새 DB 구축 = `db/deploy/setup-taskcalendar.cmd`**(`8c6baee` → `afe5f1e`) — 구조는 정본 DDL, 과제 4표만 원본 `taskmgr` 에서 id/uid 보존 복사, 사용자 3표는 회사 시드(`taskmgr-company-data` 02·03·04 · 폐쇄망 사용자 표가 08-24 이전 모양이라 옮기지 않는다), 원본 login_id 대조는 경고만. 실행할 때마다 기존 대상을 `<대상>-before-drop-<시각>.sql` 로 덤프한 뒤 지우고 처음부터 만든다(`-Force` 는 호환용 무동작) — **운영 전환 뒤엔 다시 돌리지 말 것**.
- **사용자 관리**(`4d22981`…`3741af0` · [docs/USER-ADMIN.md](docs/USER-ADMIN.md)) — 관리자가 직원 등록·수정·퇴사·복구·전사 서열(`flatOrder`). 「구성원 보기」/「구성원 편집」 독립 화면.
- **휴지통**(`0330914` · [docs/TRASH-DELETE.md](docs/TRASH-DELETE.md)) — 숨긴 과제·퇴사자·발주처·구분·상태 복구/영구 삭제(관리자 · 기록 0건만 · 이름 입력 확인). 앱 계정에 일곱 표 `DELETE` 가 필요하다(DEPLOY.md §0-5).
- **직급·소속 관리**(`ddeafdf` · [docs/ORG-TITLE-ADMIN.md](docs/ORG-TITLE-ADMIN.md)) — `org_unit`·`title_code` 의 `INSERT`·`UPDATE` GRANT 가 세 파일에 함께 들어간다.
- **보고서** — ⚙옵션 격자·포함 항목 칩(`111ca04`) · 「내용 없는 항목 제외」 = 쓸 내용 없는 과제 행만(`d20ffd2`) · 근태·초과시간 상시(`7cc8916`) · 글꼴·크기는 기간 취합 전용(`c2ced7c`) · 품질 조사 §3.4-C 1차 6건(`1ba8c0d`: 중복 제목 본문 보존 · hours 단일 출처 · 전송 모드 배지 등).
- **화면·경합** — 팝업 목록 높이 고정(`f86ed35`) · 공식 과제 도구줄 400px(`7a00fe3`) · 상단 가장자리 크기 조절(`e22cdfb`) · 품질 조사 1·2차와 §3.4-A·B(`7ef63a5`·`925962d`·`60083f2`·`aa9a3fb`: 확인창 값 반환 · 목록 재조회 세대 표식 · 인라인 편집 가드). 전체 목록은 [docs/QUALITY-SWEEP-2026-09-18.md](docs/QUALITY-SWEEP-2026-09-18.md).
- **이전 기록 자동 감지**(2026-09-30 사용자 결정) — 빈 캘린더 + 데이터 폴더(`%APPDATA%\TaskCalendar`) 최상위에 `*.xml` 이 있으면 부팅 성공 뒤 **페이지당 한 번** 「이전 버전 기록을 찾았습니다」를 묻는다(조건 `빈 캘린더 && HOST && !PEER && !__bootMeta.schemaMismatch` — 스키마는 **조용히** 본다: `schemaBlocked()` 는 토스트를 띄우므로 부팅 조건에 쓰지 않고, 사용자가 누른 「가져오기」에서만 부른다). 호스트 새 명령 `legacyXmlProbe`(가장 최근 파일의 이름·크기·시각만 — **내용은 읽지 않는다**) · `readLegacyXml`(이름만 받아 데이터 폴더 안으로만 푼다 · 구분자/`..` 거절 · `.xml` · 64MB · `_lastImportPath` 를 세워 성공 뒤 `.migrated-<날짜>` 개명이 그대로 적용). 「가져오기」 한 번으로 바로 옮겨집니다 — 읽은 내용으로 곧바로 교체한다(`applyImport('replace', { quiet: true })` → `saveFull` → `replaceAllState` 한 트랜잭션 · 두 번째 미리보기 없음 · 성공 뒤 토스트 「이전 기록을 가져왔습니다 — 과제 N개 · 기록 M개 · 할 일 K개」 한 번 · 2026-10-01 사용자 결정). 명시적 클릭이고 빈 캘린더에서만 묻으므로 §3b「명시적 가져오기」와 부딪치지 않는다 — 누른 순간 비어 있지 않으면 말없이 지우지 않고 기존 미리보기(`showImportPreview`, 병합/교체)로 넘기며, 병합은 이 경로에서 부르지 않는다(설계 §3b 부기). 「다시 묻지 않기」 = `localStorage['tc.legacyPrompt.dismissed.<userId>'] = name|mtime`(다른·고쳐진 파일이면 다시 묻는다). 구현 `widget/LegacyXmlProbe.cs` · 계약 `tests/legacy-xml-prompt.test.mjs`(변이 22건 · jsdom 실행 시험 4건).
- **상단 DB 표시 정리** — `#dsBadge` 는 **문제가 있을 때만**(스키마 불일치 = 빨강 · `canWrite === false`) 뜨고 정상이면 걷는다. 정상 연결 정보(`캘린더 DB 연결됨 · 스키마 vN · rev N`)는 「사용자 정보」의 한 줄(`#usDbLine`)로 옮겼다. 빈 캘린더 안내·배지는 `.wrap`(이 앱에 없는 요소) 대신 **제목줄 아래**(`insertBelowTitleBar` — `header.topbar` 다음)에 넣는다 — 예전에는 body 맨 앞, 즉 위젯 제목줄 **위**에 떴다.
- **서버(DB) 연결 장애 대응** (`0847975` · `f47350e` · 기획 `docs/OFFLINE-RESILIENCE.md`) — 호스트 `DbErrors.Classify`(network·auth·schema·unregistered·unknown) → 부팅·저장·로그인·핑 회신에 kind/detail · `dbPing` · `__dbConnLost` · 보고 기록 10/30/60초 재시도 후 `__reportRecordFailed` · S9 응답만 끊긴 저장은 서버 재조회로 같으면 성공(`resolvedConflict`) · 닫기 경고(`unsavedState`) · QA 전용 `__dbFault`(TC_DEBUG_PORT 실행만). 웹 `conn/bootOk/unsaved` · `guardEdit` 편집 진입점 잠금 + `save()` 마지막 방어 · 종류별 연결 상자(auth/schema 는 자동 재시도 없음) · 15/30/60초 뒤 300초 꼬리 · `#dbUnsaved` · 복구 순서(저장→reloadState→loadProjects/Codes→알림). 실 위젯 루프 `tests/loop-offline.mjs`(시드 4개 96/0/0)가 결함 1건(부팅 재시도 중 미저장 편집 유실)을 찾아 고쳤다.
- 게이트: `TC_TEST_STRICT=1 node tests/run-tests.mjs` 0 fail / 0 skip · exit 0 · 버전 단일 소스 정합(`tests/version-sync.test.mjs`). 인스톨러 빌드·`latest.json` sha256 대조는 릴리스 빌드 때.

---

## 🆕 2026-09-09 — v0.18.1: 배포 전 무결성 정비 · 스키마 v9 짝맞춤 (`73958fb`)

스키마 전면 재검토에서 나온 **배포 전 필수** 항목을 고치고, 위젯을 그 서버와 짝맞춰 올린 릴리스다. **사용자 화면에서 달라지는 것은 없다** — 대신 서버와 위젯 중 어느 한쪽만 나가면 전량 교체(가져오기·전체 초기화)가 거부된다. 고친 것들은 종류가 같다: *"장치 A 는 이렇게 지키자고 하는데 장치 B 가 반대로 하고 있다."*

- **`schema_version` 8 → 9** (`23ee899`, 09-09) — 적용 SQL은 `db/deploy/migrate-2026-09-09-integrity.sql`. **이 파일은 재실행 안전이 아니다** — 아래 감사 시각 정규화가 데이터 시프트라 두 번 돌면 되돌릴 수 없고, 그래서 맨 앞 가드가 '현재 판이 정확히 직전 판일 때만' 진행한다(멱등을 흉내내는 대신 두 번째 실행을 막는다). 같은 내용이 정본 `db/deploy/schema-calendar.sql`에도 들어갔고, 마이그레이션 경로와 신규 구축 경로의 `mysqldump --no-data`가 바이트 일치하는지로 실증했다.
- **소유자 FK 규칙 통일 — `CASCADE` → `RESTRICT`** — 소유자 FK(`app_user.user_id`를 가리키는 것) 중 `fk_crd_user`·`fk_crw_user` **둘만** CASCADE였고 하필 그 둘이 **보고 기록**이다. `grants-calendar.sql`은 같은 두 표에 DELETE 권한을 주지 않으며 "보고한 사실은 지우는 대상이 아니다"를 선언해 뒀는데, **FK가 그 방어를 우회**하고 있었다 — 퇴사자 정리에서 캘린더 표들을 RESTRICT 순서대로 치운 뒤 `app_user` 행을 지우면 보고 이력이 경고 없이 함께 사라졌다. RESTRICT로 맞추면 그 자리에서 `1451`로 멈춘다. **멈추는 것이 답**이다.
- **`fk_crh_cat` 신설** — `cal_report_hours.cat_no`의 과제 참조를 제한 FK로 잠갔다. `cat_no`는 AUTO_INCREMENT가 아니라 `MAX()+1` 발번이라 **삭제된 번호가 재사용**되고, 참조가 없으면 회사로 나간 공수가 같은 번호를 받은 다른 과제로 조용히 흡수된다. 쌍둥이 `cal_task_hours`는 이미 같은 이유로 잠겨 있었다. ★ 앱은 이 값을 **항상 NULL로 쓴다** → `MATCH SIMPLE` 검사 면제라 오늘은 무동작이고, 나중에 채우는 사람에게 "지우기 전에 비워라"를 강제하는 가드로만 남는다.
- **보고 표에 쌍둥이 원본의 제약 이식** — `chk_crd_status`·`chk_crd_overtime`을 `cal_attendance`에서, `hours`를 `cal_task_hours`에서 가져왔다(`DECIMAL(5,2)` → **`DECIMAL(4,2)`**). `status` 도메인에는 `''`를 **넣는다** — `cal_attendance`는 '미기록=행 없음'이지만 일간보고는 하루 한 행이 반드시 생겨 '근태 미기재'를 표현할 값이 필요하기 때문. `ReportDb`의 0시간 필터도 `<=0`으로 좁혔다(안 그러면 0시간 줄이 CHECK에 걸려 **전송 트랜잭션 전체가 죽는다**).
- **감사 시각 UTC 일원화** — `ProjectDb.cs`에만 **접속 프리앰블이 없어**, 그 파일이 쓰는 `project`·`customer`·`section_code`·`status_code`의 서버 기본값 `CURRENT_TIMESTAMP(3)`이 세션 `time_zone`(SYSTEM=KST)으로 평가돼 왔다. `cal_*`는 UTC, 이쪽은 KST — 같은 DB에 두 기준이 섞이기 직전이었다(설계 §5.3이 경고한 것). 프리앰블(`SET SESSION time_zone='+00:00'`)을 넣고 마이그레이션이 기존 행을 **1회 정규화**한다. 둘은 **반드시 함께** 가야 한다 — 한쪽만 가면 한 컬럼에 KST와 UTC가 섞인다.
- **회귀 계약 `tests/schema-integrity.test.mjs`** — ① `widget/`을 **디렉터리로 열거**해 접속 문자열을 만드는 `.cs`는 전부 프리앰블을 거는지(파일 목록 하드코딩 금지 — 새 파일이 자동 편입돼야 한다) · ② 정본에 `ON DELETE CASCADE`인 소유자 FK가 0건 · ③ `chk_crd_status`의 코드 목록 == `chk_cal_attendance_status`의 목록 · ④ `chk_crh_hours`와 `ReportDb`의 0시간 필터가 짝으로 움직인다 · ⑤ `fk_crh_cat` 실재 · ⑥ 정본 시딩값 == 최신 `migrate`가 올리는 값. **각 계약에 변이 시험을 짝으로** 뒀다.
- **루프 시험 3종의 판본·도메인·기능 박제 제거**(`d61632e`) — 배포 전 루프 10종을 전부 돌리자 셋이 빨간불이었고, 셋 다 앱이 아니라 **시험**의 결함이었다.
  - ⚠️ **`loop-schema-gate`가 실 `taskmgr`의 `schema_version`을 강등시켰다.** 판번호를 코드에 박아 둬서, 정본이 오른 뒤 돌리자 선행조건에서 **아무것도 바꾸지 않은 채** 중단했는데도 `finally`가 무조건 옛 값을 써 넣었다. 구조는 새 판 그대로인데 표기만 내려가, 그 DB를 보는 **모든** 위젯이 전량 교체를 거부하는 상태가 됐다(값은 수동 복구). 폐쇄망에서 돌렸다면 전 사원 PC가 그 상태가 된다. 되돌림의 두 규칙을 세웠다 — **(1) 안 바꿨으면 안 쓴다**(`touched` 플래그. 안 바꿨는데 '정상값'을 써 넣는 순간 시험이 아니라 마이그레이션이 된다) · **(2) 되돌릴 값은 시작할 때 그 DB에서 읽은 값**이다(코드에 박은 값도, 정본 값도 아니다). 사람이 그대로 따라 치는 복구 안내문에도 판번호를 박지 않는다 — 낡은 값이 박혀 있으면 안내문 자체가 다음 DB를 강등시킨다.
  - `loop-report-wiring` — 앱이 만들 수 없는 근태코드를 시험 데이터로 썼다. 어제까지 통과한 이유는 `cal_report_daily`에 CHECK가 없었기 때문이고, `chk_crd_status`를 넣으면서 드러났다. **CHECK가 옳고 시험 데이터가 틀렸다.** 곁들여 정리(cleanup) 재시도 문제도 고쳤다 — 부하 시 `mysql`의 stdout이 통째로 사라지는 일이 있는데(문장은 실행되고 출력만 사라진다) 무조건 재시도하면 두 번 적용된다. 재시도 자격을 「다시 적용해도 결과가 같은가」로 갈랐다(범위 고정 DELETE·절대값 UPDATE만).
  - `loop-peer-frame` — 09-07에 들어간 「내 일정 겹쳐보기」(C4.1)를 시험이 몰라 실패했다. **기능이 옳고 시험이 낡았다.**
- **`tests/canon-schema.mjs` 신설** — 판번호·허용 코드 목록을 **정본에서 읽는 자리 하나**로 모았다. 파일마다 다시 파싱하면 그것이 새 박제가 된다. `parse*`는 인자로 받은 SQL만 보는 **순수 함수**고(변이 시험이 '고친 사본'을 먹일 수 있어야 한다), `canon*`은 정본을 읽어 먹인다 — **못 읽거나 못 읽어내면 던진다. 판정 불가 ≠ 통과.** 파일 읽기는 지연이다(최상위에서 던지면 `run-tests.mjs`의 import 루프가 죽어 전 스위트 판정이 증발한다).
- 게이트: `TC_TEST_STRICT=1 node tests/run-tests.mjs` 1210 pass / 0 fail / **0 skip** · exit 0 · 버전 단일 소스 4곳 정합 · 인스톨러 빌드 성공 · `latest.json` sha256 = 실제 Setup exe 해시 대조 일치 · 루프 시험 실행 전후 실 DB `schema_version` 유지.

---

## 🆕 2026-09-02 — v0.18.0: 캘린더 본체 서버 DB 전환 (breaking · `d5bb5c0`)

`a259fb2`(v0.17.1) 이후 한 달. **위젯의 데이터 원본이 로컬 `data.xml`에서 사내 서버 MySQL로 바뀌었다.** 로컬 캐시는 두지 않는다 — 온라인 전용이다(ADR-18). 설계 정본은 [db/CALENDAR-TABLE-DESIGN.md](db/CALENDAR-TABLE-DESIGN.md), 진행 백로그는 [db/ROADMAP.md](db/ROADMAP.md) 축 B.

- **`DeployConfig.XmlRetired = true`** (`40109f9`, 09-01) — **breaking.** 이 스위치와 함께 지운 것: `data.xml` 경로 · `window.__applyXml` 주입 · `isDbMode()` 갈래 · `TC_DATA_SOURCE` 환경 스위치 · `SaveData()`/`_dataFile` · 브리지 명령 `save`/`backupdata`. 저장은 **`saveState`(차분)·`replaceAllState`(전량 교체) 두 문**으로만 간다. `toXML()`/`fromXML()`은 **남겼다** — 저장 경로가 아니라 내보내기/가져오기이자 유일한 이관 문이기 때문. 되돌리기(`false`)는 XML 경로를 통째로 되살려야 하고, 반쯤 되살린 상태는 게이트가 실패시킨다.
- **스키마 — `cal_*` 16표 / `schema_version` 8.** 명부와 DDL의 정본은 `db/deploy/schema-calendar.sql`의 `CREATE TABLE` 목록이다(개수를 문서에 박지 말 것). 이번 구간에 늘어난 표: `cal_attendance`(`392c72a`, 08-21) · `cal_report_daily`/`cal_report_hours`/`cal_report_weekly`(`aa7331e`, 08-31).
- **키 전환(breaking, `e2ceefa`·`f020b0c`, 08-24~26)** — `cal_*` 소유자 키가 `app_user.login_id` → **`app_user.user_id`(대리키)**, PK는 `(user_id, <표>_no)`. `org_unit`도 이름 PK → `org_id`로 **완전 절단**(이름 미러 없음). 적용 SQL은 `db/deploy/migrate-2026-08-24-user-id.sql`·`migrate-2026-08-24-org-id.sql`(+`rollback-2026-08-24-org-id.sql`). `app_user` 자체의 DDL은 이 저장소에 없다(별도 비공개 저장소).
- **어댑터 계약 개정 3건** — **G-7**: 커밋을 *지연 조회*로 두기로 했던 계약을 **부팅 전량 적재**로 개정(`c64c208`, 09-01). 그 지연 조회는 **한 번도 배선된 적이 없어** DB 모드에서 커밋이 영영 빈 배열이었고 커밋 기반 일간·주간 보고가 통째로 비어 나갔다. **G-0**: 자동이관 마커 `lsMigrated`를 없애 최상위 키 **15 → 14**(`a26d3a7`). **G-6**: `entry.hours` 컬럼 폐지 → 명시적 `null`.
- **자동이관 폐기 → 명시적 가져오기**(`d2ff7b2`·`bde3b04`·`37f2c0b`, 09-01) — `migrateLocalStores()`(localStorage → XML 1회 자동이관)를 제거했다. 그것이 부팅 경로 3곳에서 돌면서 `CalendarDb`가 `lsMigrated`를 하드코딩 `true`로 막는 **방어 부채**를 만들고 있었다. 대신 빈 캘린더에 **미이관 표시등**(`renderEmptyHint`)을 띄우고, 「가져오기」가 호스트 파일창을 **데이터 폴더에서** 연다(`pickImportXml`). 가져오기·초기화는 전량 교체 경로 하나로 모아 DB 쪽 원시연산을 **하나**로 유지했다.
- **이관 도구** `db/deploy/xml-to-db`(`26bbe1c`) — 왕복 대조가 게이트. 09-01 결함 1건: 도구가 `repo-paths.json`을 최상위 맵으로 써서 앱(`RepoPaths.Load`)이 '손상'으로 읽고 **빈 맵으로 시작한 뒤 원본을 `.bak`으로 밀어냈다**(조용한 손실). `{version, paths}`로 감싸고 `tests/migrate-tool.mjs ⑦b`로 잠갔다(`2ced4ee`).
- **신규 C# 계층** — `CalendarDb.cs`(부팅 단일 트랜잭션 조회)·`CalendarWriteDb.cs`(차분/전량 교체)·`ReportDb.cs`(보고 기록)·`RepoPaths.cs`(저장소 경로 **로컬** 보관 — DB에 올리면 A자리 경로가 B자리까지 따라와 남의 커밋이 보고서에 실린다).
- **근태 정정 2건** — `c290582`(내보내기만 해도 휴가가 정근으로 흡수되던 XML 양쪽 경로 차단) · `8adb1ab`(netcus '미기록'과 '정근' 분리 — 사이트에 적어 둔 휴가·병가를 덮지 않는다).
- **P0-3 게이트 수리**(`a066d7b`, 09-02) — `init-calendar.ps1`의 표 명부가 13에 멈춰 있어 현재 스키마에서 `Die`(exit 1)했다. 폐쇄망 원큐 구축의 진입점이 막힌 상태였다. 명부를 고치자 가려져 있던 게이트 결함 2건(FK 파서 순서 · CHECK probe)이 함께 드러나 같이 고쳤다.
- **결정(구현 아님)** — 서버에 못 붙은 날은 **미리알림이 울리지 않는다.** 로컬 알림표를 두면 다른 PC에서 지운 일정이 이 PC에서 울리므로 **두 번째 진실**이 된다([docs/ROADMAP.md](docs/ROADMAP.md) §5 결정 2). 릴리스 노트에 명시하는 것으로 대신했다.
- 게이트: `node tests/run-tests.mjs` 820 pass / 0 fail · 버전 5소스 정합 · 인스톨러 빌드 · `latest.json` sha256 = 실제 Setup exe 해시 일치 · exe 임베드 `APP_VERSION` 0.18.0 · `XmlRetired=true` 확인.
- ⚠️ **이 로컬 빌드는 게이트용이다** — `DeployConfig`가 `localhost`라 배포 산출물이 아니다. 실배포 빌드는 배포 PC에서 `DbHost`·비번을 채운 뒤 같은 스크립트로 만든다([docs/ROADMAP.md](docs/ROADMAP.md) §5 결정 4).

---

## 🆕 2026-08-04 — v0.17.1: 구성원 명부 전 직원 공개 · 로그인 계정 안내 (패치 · `a259fb2`)

v0.17.0의 결함 둘을 고친 패치. 새 기능 없음.

- **`view_scope` 오해석 수정**(`bac1e5c`) — 「명부 열람 범위」로 구현해 89명 중 71명이 자기 이름 한 줄만 봤다. 명부·조직 트리는 **전 직원 공개**로 되돌리고, `view_scope`는 **"그 사람 *일정*을 볼 수 있는가"** 만 판정하도록 좁혔다(범위 밖은 명부에 나오되 눌리지 않는 줄).
- **로그인 게이트 문구**(`9ced2d2`) — 「회사 시스템 계정」이 모호해 사용자들이 회사 이메일을 넣었다. 「주간보고(netcus)와 같은 계정」으로 지목하고, `@`가 든 입력은 **호스트로 보내지 않고** 쓸 ID를 직접 알려준다.
- 게이트: 726 pass / 0 fail · sha256 대조 일치.

---

## 🆕 2026-08-03 — v0.17.0: 회사 계정 로그인 · 계정별 편집 권한 (breaking · `ade64fd`)

**공용 관리자 비밀번호 체계를 폐지**하고 인증을 netcus에, 인가를 `app_user`에 넘겼다. 확정 설계는 [docs/USER-LOGIN.md](docs/USER-LOGIN.md).

- **인증 = netcus 위임**(`8542a83`, 07-30) — 시작 시 1회 로그인, 이후 세션 유지. 세션은 `user.session`에 **DPAPI 암호화**로 `loginId·name·title·orgUnit` **4필드만** 담는다(**권한은 담지 않는다** — 캐시한 역할은 낡는 순간 반드시 틀린다).
- **인가 = `app_user.edit_role`**(`0c535da`, 07-30) — **breaking.** `ProjectDb.VerifyAdmin`·`SaveAdminCred`·`IsAdminUnlocked`를 삭제하고, 판정 지점을 **`OpenWriteAsync` 한 곳**으로 모아 **쓰기를 요청하는 시점**에 `edit_role`·`is_active`를 본다. `db-config.json`은 그때부터 **읽지도 쓰지도 않는다**(사용자 PC의 옛 파일은 방치 — 지우는 코드를 새로 지으면 위험만 남는다).
- **상단바 「사용자 정보」**(`4f2cd39`) — 설정창 계정 섹션을 폐지하고 승격. 권한은 **열 때마다 서버에서 새로** 읽는다.
- **구성원 명부**(`fe6d68a`·`4ecb66d`) — `app_user`·`org_unit`·`title_code` 실데이터 + 조직 트리. 범위 밖은 **payload에 담지 않는다**. 사람 클릭 진입점은 열어 뒀고 동작은 「준비 중」(C4).
- 설정창 정리(`54e684a`) — 알림 킬스위치·커밋 토글 미러 제거(전역 상태까지).
- **테스트 계약 하나를 좁혔다** — '관리자 비밀번호' 금지 검사에서 `#patchModal`을 제외했다. 그 검사가 막으려는 것은 화면에 뜨지도 않으면서 코드에 거짓을 남기는 죽은 문자열인데, 변경 안내는 정반대다(화면에 뜨고 내용도 참이다). 도려내기 경계가 깨지면 조용히 통과하지 않고 실패한다(양방향 변이로 확인).
- 게이트: 689 pass / 0 fail · sha256 대조 일치.

---

## 🆕 2026-07-30 — v0.16.0: 공식 과제 색상 로컬 소유로 (`d284034`)

- **DB 과제 색상 잠금 해제**(`70a6d2f`) — 잠글 근거가 없었다. DB가 소유하는 것은 **과제명(통상명칭)뿐**이고 색·설명·Git/SVN 경로는 로컬 소유라는 규칙(v0.14.x에서 세운 것)에 색을 마저 편입했다. 재연결 시 색도 함께 이동한다.
- `ffe894b` — 로그인·DB 접근 관문 확정 설계 문서([docs/USER-LOGIN.md](docs/USER-LOGIN.md)) 착수. 구현은 v0.17.0.
- 색상 잠금 해제는 "사용자가 할 수 있는 일이 늘어난 변경"이라 마이너로 올렸다(선례: 0.14.0).
- 게이트: 439 pass / 0 fail · 버전 7지점 일치 · sha256 대조 일치.

---

## 🆕 2026-07-27 — v0.15.0: 문의·버그 리포트 모달 (`2b3172e`)

- **문의 모달**(`ed48483`) — 접수처(메일·랜메신저) 복사 + **진단 기록 폴더 원클릭**(`openLogFolder`) + 반출 경고. 로그는 v0.13.0에서 회전 보존으로 바꿔 뒀기에 첨부할 것이 남아 있다.
- `d5798aa` — 현행 테이블 구조 레퍼런스 [docs/DB-SCHEMA.html](docs/DB-SCHEMA.html) 신설. 같은 커밋에서 `db/schema-overview.html`에 **낡음 경고**를 달았다(ENUM 시절 산출물).
- 릴리스 노트에 업데이트 확인 실패 대처를 함께 실었다 — 소스 URL은 exe가 아니라 **PC별 `widget.settings.json`** 에 있어(베이크 기본값은 빈 값) 예전 경로가 남아 있을 수 있다. 실제로 베타 테스터 PC의 FTP 550이 그 원인이었다.
- 게이트: 432 pass / 0 fail.

---

## 🆕 2026-07-27 — v0.14.x: 공식 과제 로컬 편집 + 레이아웃·재연결 결함 수정

한 날에 세 번 커팅했다. **버전↔바이너리 1:1** 원칙 때문이다 — 0.13.0 인스톨러가 이미 특정 해시로 존재하므로 같은 번호에 다른 바이너리를 만들지 않는다.

- **v0.14.0**(`3fe7da6` ← `043604f`) — DB 과제도 **설명·Git/SVN 편집 가능**(과제명만 DB 고정). 재연결 픽커에 구분·계약기간 추가·2열 정렬. "이전엔 불가능하던 기능"이라 마이너.
- **v0.14.1**(`639b0d8` ← `bc9b19a`, 패치) — 좁은 창(320px) 버튼 잘림 · **주말 칸 배경 합성 오류**로 격자선이 비쳐 고대비에서 날짜가 안 보이던 문제 · 테마별 대비 미달 · 좁은 폭 터치 타깃. 이 커밋이 **`tests/loop-ui-visual.mjs`**(화면 기반 UI 루프 테스트)를 함께 들여왔다 — 552상태에서 위반 0(수정 전 537).
- **v0.14.2**(`442968a` ← `cccc010`·`ac0d033`, 패치) — 재연결하면 설명·Git/SVN이 **빈칸이 되던** 문제. 정책을 명문화했다: DB가 소유하는 것은 과제명뿐이므로 **이름만 DB 것으로 바뀌고 나머지 정의는 개인 과제 것이 그대로 따라간다.** 여럿을 한 공식 과제로 합칠 때만 먼저 온 값을 지키고 알린다.
- 게이트: 각각 410 / 410 / 411 pass · sha256 대조 일치.

---

## 🆕 2026-07-27 — v0.13.0: 과제 DB 연동 (`960ba9d`)

축 A(과제 카탈로그)의 첫 릴리스. 위젯이 **중앙 MySQL의 공식 과제 마스터**를 읽고 쓴다. 배경·결정은 [db/ARCHITECTURE.md](db/ARCHITECTURE.md), 단계는 [db/ROADMAP.md](db/ROADMAP.md) 축 A.

- **스키마 결정 2건(breaking)** — **ADR-21**(`f568a69`): 식별키를 **`uid` 단독**으로. 이름 하드 유니크를 제거하고 소프트 경고로 내렸다. **ADR-22**(`4ba1893`): `section`/`status`를 **ENUM → 코드테이블(`section_code`·`status_code`) + FK**. 런타임 추가·개명(CASCADE)·순서·숨김이 `ALTER` 없이 된다. 적용 SQL은 `db/deploy/migrate.cmd`(단계 멱등) · 참고용 단독본 `migrate-2026-07-24-uniqueness.sql`.
- **프로비저닝 키트**(`27e7e0a`) — `db/deploy/init-db`(구조 + 최소권한 앱 계정) · `app-account`(계정 생성·비번 맞추기). 지금(개인 PC)과 나중(서버)이 **같은 스크립트**를 쓴다.
- **접속 정보 = 배포 베이크**(`06a8606`·`d539091`) — 사용자 설정 UI 없음. `DeployConfig.cs` 한 곳으로 집중했다(그전엔 `ProjectDb.cs` 상단).
- **ADR-18 조회 캐시 제거**(`50c8465`) — 조회도 온라인이 필요하다. 서버에 못 붙으면 목록은 비고 **그 사실을 화면에 명시**한다. (v0.18.0의 캘린더 온라인 전용 결정이 이 선례를 따랐다.)
- **ADR-19 관리자 인증 우회 차단**(`bc18265`) — 미인증(viewer)에서도 `saveAdminCred`가 실행돼 **계정 탈취 + DoS**가 가능했다(실사용 테스트에서 실증). 진짜 방어선은 UI 게이트가 아니라 **호스트**다 — 브리지 메시지는 웹에서 직접 던질 수 있다. JIT 프롬프트(ADR-16)를 폐기하고 인증을 설정창으로 통일. *(이 체계 전체는 v0.17.0에서 폐지된다.)*
- **P4 Excel 추출기**(`803a3c6`) — 의존성 0 `XlsxWriter.cs`. 발주처 시트 포함 다중 시트(`11ba8ad`).
- **단일 카테고리 스토어**(`d270a37`) — 개인+구독 공식 과제를 **한 목록**에 두되 출처를 5구역으로 격리(SRP).
- **로그 회전**(`eb8d17a`) — 시작 시 비우던 것을 1MB·2세대 + 백업 30일 상한으로. v0.15.0의 문의 모달이 이걸 전제한다.
- **`tests/loop-ui-integrity.mjs` 신설**(`7310d2f`) — CDP 실클릭 + 매 조작마다 MySQL 직접 조회로 불변식 검사. 첫 수확이 **코드값 복구 시 `sort_order` 충돌**이었다.
- 게이트: 400 pass / 0 fail · sha256 대조 일치.

> **버전 오프바이원 사고**: 07-21에 `1d2627a`로 0.13.0을 올렸다가 배포 기준과 어긋나 `aef8fbc`로 **0.12.0으로 되돌렸다.** 지금의 0.13.0은 07-27의 `960ba9d`다.

---

## 🆕 2026-07-20 — v0.12.0: 한국 공휴일 + UI/UX 전면 정합 (`674ea1b`)

UI/UX 6관점 전면검토를 배치 A~E로 나눠 적용하고, **재평가가 잡아낸 신규 회귀 2건 + 기존 결함 1건**을 릴리스 전에 고쳤다. 점수 이동: 시각 6→7 · IA 7→8 · 폴리시 6→7.

- **디자인 토큰 전면 강제**(`3032786`, 배치 A) — 선언만 돼 있던 토큰을 실제로 강제. 재발 방지로 **토큰 드리프트 테스트를 '색'까지 확장**했다 — `:root`/테마 블록 밖 리터럴 hex 선언 수를 **양방향 래칫**(초과도 미만도 실패)으로 고정해, 고칠 때마다 상한이 내려가게 만들었다.
- **선택 컨트롤 8종 사투리 → 2체계**(`8f86ab3`, 배치 B) — 이후 문서에서 말하는 "세그/탭 2체계"가 이것이다.
- **회귀 2건** — `.seg-b.active`가 상태를 굵기로만 표시해 실측 대비 1.10~1.13:1(WCAG 비텍스트 3:1의 1/3)이었다(굵기 단독은 허용되는 상태 채널이 아니다). 토큰 강제가 사용설명서·이미지뷰어 블록을 통째로 건너뛰어 다크에서 대비 1.21:1 → 13.36:1.
- **`fitChips` 클램프 제거** — '최소 3개 보장'이 정확히 계산된 fit을 덮어써 '+N개 더보기'를 `overflow:hidden` 밖으로 밀어냈다. 제안된 조건부 가드는 칩 높이 균일을 가정해 3,198개 반례가 있었고, 올바른 접두합 가드는 7,864만 조합 전수 탐색 결과 **0회 발동하는 죽은 코드**였다 → 클램프 자체를 제거.
- **데이터 승격**(`ef5e5da`, 07-19) — 과제별 시간·근태를 localStorage에서 `data.xml`로 옮겼다(손상 유실 차단). *v0.18.0에서 다시 DB로 간다.*
- **일정별 알림 시점**(`7d1dc6c`, 07-16) — `entry.remind`: `null`=기본 사다리(60·30·10·5) / `n`=n분 전 1회 / `0`=없음. 전역 스위치는 두지 않는다(일정별 설정을 조용히 무효로 만들기 때문).
- **과제 데이터 내보내기**(`247be8c`·`40f8c73`·`24f60b0`) — 캘린더 md + 커밋별 개별 `.patch`(git `--stat` / svn `--summarize` 요약 포함).
- **치명 결함 2건**(`a92fd47`·`3ffaae8`) — 위젯 페이지가 아예 안 뜨던 원인. 서빙 폴더가 WebView2 프로필 **안**에 있어 파일 잠금 경합이 났다 → 프로필 밖 + 회차별 폴더로.
- 게이트: 226 pass / 0 fail · 실위젯 5테마 대비 실측.

---

## 🆕 2026-07-15 — v0.11.0: 보고서 모드별 설정 + 기간 할 일 날짜별 노트 (`13b22e3`)

- **기간 할 일 `dayNotes`**(`b0297a6`·`f329e8a`) — 여러 날에 걸친 할 일에 **날짜별 세부내용**을 달고, 주간보고 생성 시 자동 병합. 보고서 미리보기에서 **인라인 편집**(원본까지 반영).
- **보고서 서식·포함 항목을 일간/주간 모드별로 저장**(`44bc84d`·`698a52a`) — 한 벌만 두면 모드를 옮길 때마다 사용자가 다시 맞춰야 했다.
- **과제별 Git·SVN 독립 보유**(`22f60be`) — 한 과제가 둘 다 가질 수 있다.
- **커밋 본문 영속 버그 2건**(`84ec362`·`71d3b1e`) — 본문을 평탄화해 문단·목록 구조가 죽던 것, 재시작하면 본문이 통째로 사라지던 것.
- **위젯 투명도를 테마 메뉴로 편입**(`391a393`) — 설정 모달에서 헤더 퀵컨트롤로.
- **DB 트랙 편입**(`e1ded5e`·`aa8a44a`·`0828008`) — 과제관리 MySQL 스키마·설계 문서를 이 저장소로. 참조 네임스페이스를 **`db:` → `db-`** 로 정정했다(위젯의 `safeId`가 `/^[A-Za-z0-9_-]{1,80}$/`라 콜론이 들어가면 검증 실패 → id 재생성 → **DB 링크 소실**).
- 게이트: 163 pass / 0 fail · sha256 대조 일치.

---

## 🆕 2026-07-13 — v0.10.0: 보고 3탭 IA + netcus 주간보고 범위 병합 (`dd668b1`)

- **보고서 모달 3탭 IA 확정**(`e946913`) — **일간 작성 / 주간 작성 / 기간 취합**. 지금까지 유지되는 구조다.
- **netcus 주간보고 범위 병합**(`6f7f877` Phase 1 캡처 도구 → `de12561` Phase 2) — 기간에 걸치는 사내 **주간보고들을 읽어 과제별 진행사항으로 병합**하고 시간을 합산한다. **`[과제명]`만 경계로 원문을 보존**(서식 재해석 없음 — 사람마다 하위 서식이 다르다). 주차별↔평면 표시 전환(`ac46d34`).
- 외부 PR 4건 병합(`#2`~`#5`) — 초기 데이터 샘플 표시 · 기타 과제 마지막 배치 · 주간보고 과제시간 합계 · 차주계획 과제 목록. 결합 기대값은 `ec1a43c`에서 정정.
- **FTP 상수 되돌림**(`4d38d60` → `fa54c97`) — 사내 FTP IP를 상수로 박았다가 **저장소에 두지 않기로** 되돌렸다. 배포 시 각 PC 설정으로 넣는다.
- 게이트: 126 pass / 0 fail · sha256 대조 일치.

---

## 🆕 2026-07-10 — v0.9.0: 사내 배포 정식 릴리스 (0.8.x 통합 · FTP 기본 소스 지정)

첫 사내 공유 배포 릴리스. 0.8.0(자동 업데이트)·0.8.1(보고/UX 개선·삭제 확장·업데이트 확인 메뉴)을 하나로 커팅. 개발 반복으로 dev PC에 여러 번(내용 다르게) 배포됐던 "0.8.1"과 명확히 분리하기 위해 새 번호로 커팅.
- **`DefaultUpdateSourceUrl = "ftp://192.168.1.175/"`**: 신규 설치 시 그 FTP 루트를 자동 확인(zero-touch; 설정 소스가 비면 상수로 시드 `MainWindow.xaml.cs:87`). 최초엔 비워 배포했다가(사용자 "배포전 ftp 주소는 비워놔") 확정 후 사내 FTP로 지정. 로그로 시드 검증(dev PC 192.168.16.x→175 미도달로 '확인 실패(무음) timed out'=상수 소스 활성 증명). 다른 주소는 각 PC 설정 소스 URL 또는 상수 재빌드, 끄려면 소스 URL 비움.
- 버전 5곳 0.8.1→0.9.0(csproj·.iss·APP_VERSION·패치노트·CHANGELOG). 패치노트에 v0.9.0 릴리스 섹션(0.8.x는 히스토리).
- **원클릭 배포 스크립트** `installer\배포-빌드.cmd` — 더블클릭 → `publish-update.ps1 -Build` → `dist\installer\`에 Setup exe + latest.json 동시 생성.
- **배포자 매뉴얼** [DEPLOY.md](DEPLOY.md) — 클론→빌드(원클릭)→산출물→FTP 업로드→부트스트랩 설치 절차.
- tests 103 pass. 자체포함 exe 재빌드·dev PC 재배포.

---

## 🆕 2026-07-09 — v0.8.1: 일간/주간 보고 보완 + 배너 자동 종료

v0.8.0(자동 업데이트) 위 보완 패치. 사용자 요청 6건(퇴근 배치) 반영. 안정 베이스·데이터 무변경(신규 localStorage 키 `tc_taskHours`는 없으면 빈 맵).
- **일간 과제별 시간 입력**(항목1): 일간 보고서 과제 카드에 시간(hours) 입력칸 → 회사 일간보고 `[과제] : n`. per(날짜×과제) 저장 = `getTaskHours`/`setTaskHours`(localStorage `tc_taskHours`, 근태와 동일 패턴·XML 무관). `buildReportText` 일간 헤더에 반영(복사·전송 공통). 0/미입력은 미부착, 24h·소수2 클램프.
- **일간 항목 삭제**(항목2): 보고서 미리보기에서 **일정·할 일·커밋** 라인에 삭제(✕) — 원본까지 제거(event=`deleteEntry`, todo=`deleteTodo`, git=`deleteCommitRow`), 반복 일정은 캘린더와 동일하게 '이 날짜만'(`recurExcept`)/'전체'(`deleteEntry`) 선택 + 실행취소 토스트, `notifyDataChanged`로 보고서·그리드·패널 재반영. 일간만(주간/커스텀 읽기전용). *(최초 요청은 커밋만, 후속 피드백으로 "일간 정리→주간 병합 클린" 목적상 전 항목 원본삭제로 확장)*
- **주간 시간 표기 정리**(항목3): 진행사항(endwork) 헤더에서 `[과제]:n`의 시간 제거 → 과제명만. 시간은 **과제투입시간(content)** 필드로만(netcus 주간폼 분리). 프리뷰는 작은 힌트 `과제투입시간 Nh`. `buildNetcusHoursText`는 유지.
- **근태·초과 위치**(항목6): 푸터 위 스트립 → **좌측 옵션 레일(날짜 아래)** `#rptAttendRail`로 이동. 저장/로직 불변. *(후속 피드백: 좁은 레일에서 flex-wrap이 라벨과 셀렉트를 분리해 '초과시간'이 잘려 보이던 것 → **2열 그리드(라벨│컨트롤)**로 재정렬해 근태·초과가 각각 한 줄로.)*
- **배너 자동 종료 + 주기**(항목5): 백그라운드 확인이 **접근 실패(서버 오프)/최신**이면 `window.__updateNone()`으로 떠 있던 배너 자동 닫힘(진행 중이면 유지). 주기 6h→**30분**(반응성).
- **업데이트 확인 바로가기**(후속): ⋯ 더보기 메뉴에 `#btnUpdateCheck`('업데이트 확인') 추가 — 설정 깊이 안 들어가고 즉시 `updateCheck`(userInitiated) 호출(주기 대기 없이). 결과=`__updateResult` 토스트/새 버전이면 배너. 위젯 전용(`!HOST`면 메뉴에서 숨김). 설정 모달 '지금 확인'과 동일 경로.
- **FTP 기본 소스**: `DefaultUpdateSourceUrl = "ftp://192.168.1.175/"`(사내 폐쇄망, 배포폴더 하위경로면 설정에서 변경).
- **테스트**: `node run-tests.mjs` 99→**103 pass**(항목1·2 신규, netcus-week 항목3 규약 갱신). 브라우저 프리뷰로 시간입력·클램프·삭제·근태레일·배너 자동종료 라이브 검증(380·데스크톱). C#은 컴파일 검증. **실 FTP 왕복·실제 설치는 사용자 실환경 검증**(이 PC는 192.168.1.175 미도달).
- 버전 5곳 0.8.0→0.8.1.

---

## 🆕 2026-07-09 — v0.8.0: 자동 업데이트(사내 공유 배포) 신설

관리자가 공유 위치(FTP/HTTP/UNC) 한 곳에 새 인스톨러 + `latest.json`을 올리면, 각 위젯이 주기적으로 확인해 상단 배너로 알리고 사용자가 [업데이트]를 누르면 받아 설치·재시작. "매번 개별 배포" 제거(**부트스트랩 1회 수동 배포 후 자동**). 상세 흐름은 [update/README.md](update/README.md).
- **호스트 `widget/Update.cs`**(C#): `latest.json` 확인(ftp/http/UNC·6s)·semver 비교·인스톨러 다운로드·**sha256 필수 검증**·`Setup.exe /SILENT /UPDATED=1` 실행·`ExitApp`(자기교체 재시작)·시작(~9s)+6h 타이머·**모든 실패 무음**(background). File/UNC I/O는 `Task.Run`+타임아웃으로 UI 프리즈 방지, 다운그레이드 가드.
- **config**: `WidgetSettings.UpdateSourceUrl` + 설정 모달 "자동 업데이트" 필드(소스 URL·지금 확인). 비우면 기능 휴면.
- **배너 UI**: 상단 "새 버전 [변경내역][업데이트]"(위젯 전용). 변경내역=이 앱 버전별 변경사항 모달.
- **`.iss`**: `/UPDATED=1` 무인 설치 후 재실행 `[Run]`(Check:IsAutoUpdate) + `CloseApplications=yes`.
- **발행 도구** `installer/publish-update.ps1`: `latest.json`(version·file·sha256) 생성 + 공유 위치 복사(`-CopyTo`).
- **적대 검증(2렌즈, 9건 반영)**: File/UNC UI-스레드 프리즈·FTP 타임아웃 고착(_updBusy)·다운그레이드·sha256 선택→**필수**·지금확인 스피너·진행배너 복구.
- **⚠ 잔여(보안·설계상)**: 무서명 실행 + open-FTP = 공급망 위험. 필수 sha256은 무결성(변조·손상 감지)이지 **인증성**은 아님(소스에 쓰기 가능한 자가 exe+해시 동시 위조 가능). **근본 통제 = ① FTP 쓰기 관리자 전용 ② 코드서명.** 사용자 수용(소규모 내부망) 하 진행. 실 FTP/설치 왕복은 사용자 실위젯 검증.
- 버전 5곳 0.7.1→0.8.0, 인스톨러 재생성.

---

## 🆕 2026-07-09 — v0.7.1 패치: netcus 버그 수정 (공유 후 hotfix)

v0.7을 배포·공유한 뒤 발견된 버그 수정 패치(**새 기능 없음** — 배포본 구분 위해 패치 틱). 버전 5곳 0.7.0→0.7.1, 인스톨러 재생성, tests 99.
- **netcus 들여쓰기 collapse**(`07fc4a8`): 들여쓰기를 평문 공백으로 넣어 netcus HTML 렌더 시 사라지던 것 → 경로별 인코딩(전송=`&nbsp;` / 복사=U+00A0 / 미리보기=CSS padding).
- **netcus 병합 스윕 3건**(`b3664d3`): 60s 타임아웃 후 재시도 시 단일 `_w2` 동시성 레이스(호스트 `_ncMergeBusy` 가드+타임아웃 120s)·프리뷰 중복제거 프로토타입오염(`Object.create(null)`)·⚙옵션 표시 토글을 잘못된기간 조기반환 앞으로.
- **주간병합 읽기 창 포커스**(`abb1871`): 읽기용 보조 WebView를 `ShowActivated=false`+최소화로 띄워, 최소화된 다른 창(탐색기)이 복원돼 바닥 위젯을 덮던 문제 수정.
- **설정 모달 스태킹**(`1313f12`): netcus 자격 없음 가드의 ‘설정에서 저장’이 보고서 모달 뒤(동일 z-index)에 열리던 것 → 보고서 닫고 설정 앞으로.

---

## 🆕 2026-07-09 — v0.7 릴리스: 보고서 모달 재설계 + netcus 일간→주간 병합

- **보고서 모달 IA 재설계**(`4acc095`·`0c611bf`): UI/UX 전문 리뷰 반영 — 넓게보기 2-pane(좌 옵션 레일·우 미리보기 hero, `#reportModal` 스코프 1040px, 요약 sticky), <900px 스택+⚙옵션 접기(포함항목·서식), ≤440 바텀시트. 내용 출처 세그먼트(캘린더 기록 vs netcus 일간보고) + 세그 아래 상시 설명. 근태·초과를 `#rptOut` 밖 `#rptAttendHost`로(전송버튼 근처·일간만). 유형탭 `aria-selected`.
- **netcus 일간보고 → 주간보고 병합**(`8fb67e2`·`eaf92f5`): 내용 출처=netcus면 그 주 netcus 일간보고 원문을 읽어 과제별 재취합 — 관대 `[과제]:n` 헤더 파싱·공백무시 매칭·미분류 3사유(머리표없음/형식모호/미등록) 인라인 `//사유`·미등록 뱃지·**과제별 시간 합산** 표시·읽기전용. 전송=endwork(헤더+중복제거 설명)·content(과제투입시간=과제별 합계). 호스트 `NetcusWeekMerge`(C#, reqId/__hostReply, `_w2` 병합후 Dispose, ScriptDialog 자동수락, 31일 상한). **netcus 로그인 게이트라 실왕복은 사용자 실위젯 검증.**
- **마감 다듬기**(`9323464`·`7c725dc`·`65601c9`·`79c3d70`): 색토큰 위생·오늘/선택 마커·6테마 텍스트 대비 AA·폼 dirty-check·보고서 할일/일정 편집 확대·공수(시간) 제거·주간 주차 계산 수정·주간 과거주 선택.
- **검증**: dev-delegate(오퍼스 구현→페이블 프리뷰 게이트)·3렌즈 적대검증(5건 반영)·순수로직 테스트 **99 pass**·C# 컴파일 0오류. **버전 5곳 동기**(APP_VERSION 0.7·csproj 0.7.0·.iss 폴백·패치노트 모달·이 문서).

---

## 🆕 2026-07-08 — v0.6 릴리스 + Inno Setup 인스톨러 CLI 신설

- **v0.6**(로컬 테스트 배포): 할 일 서술형·Git/SVN 작성자 분리·패치노트 온디맨드·브라우저 보고 안내·구조 정비. 버전 5곳 동기(APP_VERSION·csproj 0.6.0·패치노트 모달·RELEASE_NOTES·README). 자체포함 exe(0.6.0.0) 재빌드 → 바탕화면 배포·실행(PID 확인).
- **인스톨러 CLI**(`installer/`): 폐쇄망에서 clone 후 재사용하도록 Inno Setup 스크립트를 고정.
  - `task-calendar.iss`(**단일 정본**) — 위젯 exe + **브라우저용 단일 HTML** + (redist에 있으면)**WebView2 런타임 자동설치** + 바로가기/제거 등록. `AppId` GUID 고정(업그레이드 동일성). 사용자 데이터(`%APPDATA%`) 보존. 사용자 영역 설치(무admin), Korean.isl.
  - **(정정)** 처음에 기존 `task-calendar.iss`(Peace-Min·WebView2 포함)를 못 보고 대소문자만 다른 `TaskCalendar.iss`를 중복 생성 → 혼선 + `redist\WebView2` 부재로 컴파일 **위치 오류** 유발. **하나로 병합**(HTML·버전주입 이식, WebView2 조건부 `#if HasWebView2`로 부재 시 자동 생략) + 중복 삭제.
  - `build-installer.ps1`(+`.cmd`) — csproj `<Version>` 읽어 → self-contained publish → `ISCC /DMyAppVersion` 컴파일. ISCC 자동 탐색. `.iss`/`.ps1`은 한글 오독 방지 UTF-8 BOM.
  - **HTML 전달 방식 결정**: "위젯 버튼으로 브라우저 열기"가 아니라 **설치 경로에 .html 떨구기**(+바로가기). 근거: 브라우저 HTML은 위젯 없이/대신 쓰는 독립 사본이라 버튼은 자기모순 + 데이터 비동기(어차피 별개) + 코드 0. 데이터 다리는 XML 내보내기/불러오기.
  - `DEPLOY.md`에 인스톨러 배포 절차 추가.

---

## 🆕 2026-07-08 — 패치노트 시작 시 자동 표시 제거(온디맨드 전용, 로컬 단순화)

새 버전 첫 실행 시 변경사항(패치노트)을 자동으로 띄우던 동작 + 그걸 위한 `seenVersion` 추적을 **제거**. 변경사항 모달 자체는 유지하되 **도움말 푸터 '🆕 변경사항'을 눌렀을 때만** 열린다(온디맨드). 이력 원본은 `RELEASE_NOTES.md`(사용자용)·이 문서(상세).

- **제거**: `maybeShowPatch`(부팅 자동표시) + `setTimeout` 호출, `getSeenVersion`/`setSeenVersion`, `#patchModal` MutationObserver('본 버전' 기록), `state.seenVersion` + toXML/fromXML/정규화/리셋의 seenVersion 처리.
- **유지**: `#patchModal` 마크업·패치 CSS·`openPatch()`·`#btnPatch`(도움말 푸터) — 클릭 시에만 열림. 모달 푸터 버튼 '확인'→'닫기'(더 이상 '본 것으로 기록'하는 승인 동작이 아님).
- **하위호환**: 구 `data.xml`의 `seenVersion` 속성은 무시(파싱 정상, 주입 테스트로 검증).
- **문서**: `RELEASE_NOTES.md`에 v0.4·v0.5 이관 + '자동 표시' 문구 정정. README 릴리스 안내 정정.
- **검증**: 프리뷰 부팅 clean(자동표시 없음·콘솔 0), 버튼 클릭→모달 열림, XML 왕복·하위호환 PASS, 하니스 4/4.

---

## 🆕 2026-06-23 — SVN 연동 3차: git/svn 분기 계약 전수 감사·통합(단일 진실소스)

사용자 지적("자동감지 SVN 에러는 분기 하드코딩의 반증") → 다차원 코드감사(워크플로 10에이전트·적대검증, 확정 34건) 후 **P0 2·P1 5** 보완.

- **단일 진실소스 `ResolveVcs(repo,vcs)`**(Svn.cs): gitlog만 명시 vcs를 쓰고 gitauthor/gitcheck는 호스트 DetectVcs로 재판단하던 비대칭을 제거 — `명시 vcs 우선, 비면 DetectVcs 폴백`으로 gitlog/gitauthor/gitcheck **통일**. pickfolder만 '감지 주체'(사용자 미선택 진입점, 주석으로 명시).
- **[P0] '이 날 커밋'(openGitFetch) 잘못된 과제 폴백**: `detectGitAuthor`와 동일한 `gitEnabledCats()[0]` 패턴 잔존 → 임의(첫 gitRepo, svn일 수도) 과제를 무선택 자동 채택. **noteFilterCat 우선 · 연결과제 1개일 때만 자동 · 아니면 선택 요구**로 수정.
- **[P0] gitcheck 명시 선택 무시**: vcs 미전달로 호스트가 `.svn` 우선 DetectVcs → git 선택+`.git/.svn` 혼재 폴더를 'Git 저장소 아님' 오탐. gitcheck에 `vcs` 전달 + 호스트가 **'선택 종류로 유효한가(isRepo)'** 를 계산하고 **`detected`(실제 종류)** 를 함께 회신 → applyGitState가 `st.isRepo`로 판정·`st.detected`로 불일치 힌트(감지된 종류: X).
- **[P1] gitauthor 명시 무시**: `vcs:'git'` 전달 + 호스트 RunGitAuthorAsync(…,vcs)가 ResolveVcs로 통일.
- **[P1] 작성자 필터 의미차**: git `--author`(대소문자 구분) vs svn(무시 substring) → git에 `--regexp-ignore-case` 추가로 매칭 폭 일치.
- **[P1] detectGitAuthor 전역 작성자 파괴**: git 이메일을 무조건 덮어써 SVN 사용자명 소실 위험 → `applyRepoEmail`(비파괴 reconcile)로 변경.
- **회신 스키마 통일**: pickfolder/gitcheck/예외경로에 `exists/vcs/detected` 키 일관 → applyGitState가 두 출처를 동일 불변식으로 처리.
- **네이밍(P2)**: `gitEnabledCats`/`gitRepo`/`source='git'`/메시지명 등 git-centric 식별자는 XML 키·호스트 프로토콜·저장데이터와 결박돼 **리네임 금지** → 'git/svn 공용' 주석으로 동결 명시. PickFolder 다이얼로그 Title 'Git/SVN'으로 중립화.
- **검증**: applyGitState 5케이스 모의 PASS(git/svn × 유효/불일치/폴더없음), C# 0에러, JS OK.

---

## 🆕 2026-06-23 — SVN 연동 2차: 과제 관리에 git/svn 선택 UI + 실저장소 읽기 검증

- **과제 편집 폼**: "버전관리 종류" **Git/SVN 라디오** 추가 → 종류 선택 후 폴더 지정. svn 선택 시 라벨 전환(저장소→작업복사본, 자동감지 숨김). 폴더 선택 시 `.git/.svn` 자동 감지로 종류 자동 반영(pickfolder `vcs` 회신).
- **데이터모델**: category에 `vcs`('git'|'svn', 기본 git·미기재 하위호환) — toXML/fromXML/정규화/compact·roundtrip 반영. `addCategory`/`updateCategory` 시그니처 확장.
- **작성자 단일화**: git `--author`·svn author 모두 **부분일치**라, 전역 작성자에 사용자명(예 `phmin`) 하나면 git 이메일·svn 계정 둘 다 매칭. 과제별 작성자 불필요(힌트 보완).
- **gitlog 메시지에 `vcs` 전달** → 호스트 `RunGitLogAsync(…, vcs)`가 사용자 선택 우선(없으면 DetectVcs).
- **검증**: 로컬 SlikSVN로 svn 저장소 생성→`--encoding UTF-8` 한글 커밋 2건→**호스트와 동일 명령**(`svn log <wc> --xml -r {…} --non-interactive` + UTF8 읽기)으로 **r2/r1·작성자·한글 정상 추출 PASS**. (앞선 깨짐은 테스트 커밋 인코딩 artifact였고 올바른 UTF-8 커밋은 완벽.) 앱 in-app 클릭 검증은 사용자 진행.
- **UI 폴리시(사용자 지적 반영)**: ① git/svn 라디오 **버튼 높이 불일치 수정** — `.modal label{display:block}`·`.git-card label{margin-top}`에 덮여 체크 시 높이가 41/29로 들쭉이던 것을 `.vcs-row .vcs-opt`(특이도↑)+고정 `height:32px`+`box-sizing`으로 동일화. ② **명칭 중립화**: 우측 탭·보고서 소스·도움말의 "Git 커밋 내역"→**"커밋 내역"**, 카드 배지 "Git 커밋"→"커밋"(Git·SVN 공통). 구버전 메모 파서 정규식(`[Git 커밋 …]`)은 하위호환 위해 유지.

---

## 🆕 2026-06-23 — 신규: SVN 커밋 연동 (TortoiseSVN/SlikSVN `svn.exe`) — git과 동일 작업일지

과제별 버전관리가 git 또는 svn인 환경 지원. 경로의 `.git`/`.svn` 마커로 **자동 판별**해 호스트가 알맞은 CLI를 돌리고, 결과를 git과 **동일한 GitResult/GitCommit 형태**로 회신 → 작업일지·보고서·기간 일괄이 구분 없이 동작.
- **`widget/Svn.cs`(partial)**: `DetectVcs`(.svn→svn, else IsGitRepo→git) · `SvnExe`(PATH `svn`, 없으면 TortoiseSVN/SlikSVN bin 자동탐색) · `SvnLog`(=`svn log <wc> --xml -r {until+1}:{since} --limit 1000 --non-interactive`).
- **파싱**: `<logentry revision author date msg>` → 작성자 substring(대소문자무시) 필터(svn엔 --author 없음) · msg 첫 줄=제목 · revision→`rN` · **UTC date→로컬 ISO** 변환 후 [since,until] 로컬 날짜 재필터.
- **한글**: `StandardOutputEncoding=UTF8`(svn --xml은 항상 UTF-8 — git 연동과 동일 메커니즘).
- **MainWindow 분기**: gitlog→svn이면 SvnLog · gitauthor→svn은 "사용자명 직접 입력" 안내(자동감지 불가) · gitcheck/pickfolder→`vcs` 필드 추가, .svn도 저장소로 인정.
- **차이**: svn log는 **내부 SVN 서버 접속** 필요(git처럼 완전 로컬 아님, 캐시 자격 사용) · 작성자는 본인 SVN 사용자명을 과제에 입력해야 '내 커밋' 필터됨.
- **검증**: 로컬 svn(SlikSVN)으로 svn log --xml 추출·작성자필터·UTC→로컬·revision 매핑 통과. **실저장소 한글·서버접속은 사용자 TortoiseSVN 환경에서 최종 확인.** (UI에 svn 사용자명 입력란은 후속)

---

## 🆕 2026-06-23 — 신규: 일정 시작 알림(리마인더) — 에스컬레이션 + 테마별 카드 (검토→설계→구현)

시작시각 있는 일정에 **1시간 전→(무응답)30→10→5분 전** 알림. **확인** 누르면 그 발생 영구 종료, 무응답/닫기는 다음 단계 자동 재알림. 워크플로 검토(메커니즘 조사+설계+적대 검증) 후 구현.
- **메커니즘**: Windows 토스트가 아니라 **별도 Topmost WPF 창 + 작업표시줄 깜빡임(FlashWindowEx)**. 이유: 폐쇄망·무음(소리 안 남)·Focus Assist/DND·portable 단일exe에서 토스트는 억제·등록함정·무음 가시성 약함. 앱 자체 창은 이 모두를 우회. **트레이 ON/OFF 무관**(본체 z-order와 분리).
- **카드 디자인**(UI/UX 반복): 단일 **확인** 버튼(다시알림 불필요 — 무응답=자동 재알림), 본체는 **테마별 동적**(6테마 팔레트 내장), 긴급 헤더·테두리는 단계색 고정(60 파랑·30 호박·10 주황·5 빨강), 표시 숫자=실제 남은 분.
- **구현**: `widget/Reminders.cs`(partial) — 호스트 `DispatcherTimer`(20s)가 단계 계산, JS가 48h 발생+테마를 `reminderSync`로 푸시(recur 전개=JS expandOccurrences 단일소스), 절전복귀/시계변경 훅. 영속 `reminders.json`(enabled+acks, read-modify-write+GC). 설정 모달 "일정 시작 알림" 토글.
- **적대 검증 P0 반영**: ①occStart+startTime→DateTime 파싱(누락 시 전 알림 무발화) ②save 시 reminderSync 푸시(편집/삭제 반영) ③부팅 시 가장 임박한 미경과 단계부터 ④ack read-modify-write(확인이력 소실 방지).
- **검증**: 테스트 일정 주입 → `reminder fire: '알림 테스트 일정' 6m (stage 10)` 로그로 발화·실제 남은 분 표시·테마·다건 스택 확인. **아이돌 사진 스킨은 보류**(사용자 등록 이미지 틀 — 저작권/오프라인 고려, 차기).

---

## 🆕 2026-06-22 — UI/UX 전수조사 반영 1차 (ui-ux-eval-loop, 적대 검증) — 5항목

eval-loop 종합 7/10(인프라는 상용 수준 '거의 다 옴' — 새 시스템보다 '이미 만든 시스템 끝까지 적용'). 적대 검증으로 과진단 걸러낸 뒤 저위험·고가시 5항목만 반영:
1. **칩 시각 표기 통일** — `chipTimeShort` `9시`→`09:00`(상세 패널과 동일 HH:mm 언어).
2. **선택 강조 완화** — `.cell.sel` 2px→1px 링(강한 2px는 키보드 focus-visible 전용).
3. **월 제목 강화** — `.title-btn` 20→22px(화면 단일 시각 앵커).
4. **아이콘 일관성** — 풀컬러 이모지(📤 전송버튼 · ⏳/✅/⚠️ 보고/넷커스 상태 7곳)를 단색 인라인 SVG로(ICON.send/spinner 추가, currentColor → 전 테마 자동 재색).
5. **접근성** — 리사이즈 그랩 5→8px(투명, 시각변화 0) · 분할바 그립 `--faint`→`--chip-outline`(비텍스트 3:1).
- **보류(적대 검증 근거)**: P0 멀티데이 막대=과진단(제목은 이미 시작칸+매주 첫칸 표기, 표준) / 폼 통합(quickAdd↔entryModal)=L공수·할일타입 보존 설계 필요 / 반응형 sub-360=원안 전제 오류(440블록이 이미 300에 적용, 실제는 아이콘 가로넘침 — 실측 필요) / 전체 이모지 일소(Git상태 등 ~10곳)·저장버튼 비활성=다음 배치.
- 검증: preview eval(칩 09:00·전송버튼 SVG·콘솔 0)·다크 렌더 OK. 시연: 인라인 before/after 시안. 데모 데이터(방산 과제 6·일정 21·할일 5) 시드(data.xml; 원본은 data.xml.demobak 백업).

---

## 🆕 2026-06-22 — netcus 4차: 주간보고 작성(pjm_write.jsp) — 채우고 열기 + 보고서 모달 폭 버그 수정

**주간보고**(일간과 완전 별개 폼: 기간/제목/진행사항/과제투입시간/차주계획…)를 추가. 사용자 결정: ①기간·제목·과제투입시간·진행사항 자동 채움 ②채우고 열어두기→직접 제출.
- 보고서 '회사로 전송' 버튼이 **범위에 따라 전환**: 하루=`📤 일간보고 전송`(자동 POST), 기간=`📤 주간보고 작성`(채우고 열기). `updateRptSendVis`가 buildReport 진입점에서 갱신.
- `buildWeeklyFields(from,to)`: content(과제투입시간 `[과제명]:시간`)·endwork(진행사항: 과제별 업무 불릿)·subject(제목 추정 "N월 M째주") 생성.
- C# `NetcusWeekFill`: 로그인→`pjm_write.jsp`→sdate/edate/subject/content/endwork 채움(getElementsByName; sdate/edate readonly여도 .value OK)→**창 열어둠(제출 안 함)**. 차주계획·회의내용 등 보완 후 사용자가 직접 제출.
- 안전장치: 이 폼도 in-table 빈 폼이라 페이지 `Bwrite`(document.form.submit)가 빈 폼 보낼 위험 → **Bwrite를 euc-kr 동적 폼 버전으로 오버라이드**(원본과 동일 sdate/subject 검증·confirm 유지)해 사용자 제출도 한글 안전.
- **보고서 모달 폭 버그 수정**: `.modal select{width:100%}`가 근태/초과 select에 상속돼 nowrap과 겹쳐 모달이 가로로 터지던 것 → `.ra-sel{width:auto}`로 내용 폭 고정.
- 검증: preview에서 버튼 전환·필드 빌더·subject 추정 통과. **실제 작성·제출은 사용자 PC에서 확인 필요.**

---

## 🆕 2026-06-22 — netcus 3차: 한글 인코딩 해결(euc-kr) + 검증 후 창 닫기 + 일간 전용 전송

실테스트(실제 제출): 서버 저장은 됐으나 **한글이 깨짐**(`[표적???]`). 영문/숫자는 정상.
- **원인**: netcus는 euc-kr 페이지인데 `fetch+FormData`는 본문이 **UTF-8 고정**(TextEncoder UTF-8 전용) → 서버가 euc-kr로 디코딩 → mojibake. (워크플로 연구로 확인)
- **해결(Option A)**: Chromium은 **네이티브 폼 제출** 시 `accept-charset`/문서 charset을 따름(euc-kr는 ASCII 호환 → euc-kr 인코딩). 그래서 fetch 대신 페이지 안에서 **동적 `<form enctype=multipart/form-data accept-charset=euc-kr>`** 를 만들어 dbstatus/status/overtime/content를 자식으로 싣고 `form.submit()` → 브라우저가 euc-kr 바이트로 전송. C#/CodePages/수작업 멀티파트 불필요.
- **거짓 성공 차단**: 제출 후 그 날짜 페이지를 다시 열어 **content를 되읽어 검증**(-1=로그인페이지→실패, >0=저장 성공). 죽은 `__tcPost` 폴링 제거.
- **자격증명 검증 후 창 닫기**: 성공/실패 무관 확인용 창 자동 닫기(결과는 설정창에 ✅/⚠️).
- **일간 전용 전송**: 보고서 범위가 하루(from===to)가 아니면 '📤 회사로 전송' 버튼을 숨기고 힌트 표시(`updateRptSendVis`, buildReport 진입점에서 매번). 핸들러의 from!==to 가드는 이중안전망으로 유지.
- 검증: preview에서 버튼 가시성 통과. **실제 euc-kr 저장은 사용자 '실제 제출' 모드로 최종 확인 필요.**

---

## 🆕 2026-06-22 — fix(중요): 설정·테마·근태·패치노트가 저장 안 되던 근본 원인 해결 (localStorage 영속)

증상: 월 보기 밀도·전송 모드를 바꿔도 저장 안 됨, 패치노트가 재실행마다 표시.
- **원인**: 앱이 `NavigateToString`으로 로드돼 페이지 origin이 **opaque(불투명)** → 그 origin의 **localStorage는 디스크에 영속되지 않고 재실행마다 초기화**됨. (일정 데이터는 XML이라 무사. 영향: tc_theme/tc_calDensity/tc_netcusMode/tc_attendance/tc_seenVersion/tc_filterMax/tc_rptSources)
- **해결**: 임베드 HTML을 파일로 써서 **가상 호스트(`https://tcapp.local`)로 서빙**(`SetVirtualHostNameToFolderMapping`) → 실제 origin이라 localStorage 정상 영속. 실패 시 NavigateToString 폴백.
- **자격증명 검증 추가**: 자격증명 '저장' 시 단순 저장이 아니라, **보조 브라우저로 실제 로그인 시도** → 성공=✅OK / 실패=⚠️Fail을 저장 버튼 옆에 표시(`__netcusCredsCheck/Result`).

---

## 🆕 2026-06-22 — netcus 자동 전송 2차: 폼 탐지·채우기·실제 POST 보정

1차 실테스트(사용자 PC): 로그인→그 날짜→근태/내용 채움까지 정상 확인. 다만 `document.form.status`(폼이 `<table>` 안 → Chromium 미연결)로 probe 실패하던 것 수정 + 실제 제출 구현.
- **폼 탐지/채우기**: `document.form.*` → **`getElementsByName`**(폼 연결 무관) + 로드 타이밍 재시도(최대 ~5s). form-assoc 진단 로그.
- **실제 제출(POST)**: IE식 in-table 폼이라 Bmodify()/form.submit()이 빈 폼을 보낼 수 있어, 페이지 안에서 폼 action(`go=write&table=report_tbl&y&m&d&id`)으로 **직접 multipart fetch POST**(dbstatus·status·overtime·content, 세션 쿠키 포함). 결과 폴링 후 그 날짜 페이지 재로드로 저장 확인. (미제출 모드는 채움까지만.)
- **근태·초과시간 행**: 좁은 폭에서 줄바꿈되던 것 → `nowrap`로 한 줄 고정(라벨/select flex:none, 힌트 ellipsis).
- 검증: C# 컴파일·앱 레이어 OK. **실제 POST 동작은 사용자 '실제 제출' 모드로 검증 필요.**

---

## 🆕 2026-06-22 — fix: 변경사항(패치노트)이 재실행마다 반복 표시되던 문제

원인: '봤음'(`tc_seenVersion`)을 **모달 닫을 때만** 기록 → 닫지 않고 앱이 재실행(특히 자기교체 배포 반복)되면 매번 다시 표시.
- maybeShowPatch가 **자동표시하는 즉시** `tc_seenVersion=APP_VERSION` 기록하도록 변경 → 닫든 안 닫든 **버전당 1회**만. (닫힘 시 기록하는 기존 옵저버는 유지 — 무해)
- 검증(preview_eval): 표시 즉시 seen 기록, 이후 재호출 시 미표시.

---

## 🆕 2026-06-22 — 회사 일간보고(netcus) 자동 전송 (WebView2) — 1차

분석 끝난 계약대로 자동 작성 구현. **첫 버전: 미제출 테스트 기본 + 보조창 보이게**(사용자 결정). 실 검증은 사용자 PC·실제 netcus에서만 가능(개발측 테스트 불가).
- **호스트(C#) `widget/Netcus.cs`**(partial MainWindow): 보조 WebView2(메인과 같은 `_cwvEnv`=쿠키/세션 공유, **가시 창**)로 `login.htm`→`document.form.{id,pass}`+`goLogin()` → 로그인 대기 → `pjm_work_view.jsp?y&m&d&id` → `status/overtime/content` 채움 → (실제 제출) `Bmodify()` POST / (미제출) 채움까지만. NavigationCompleted TCS로 단계 대기, `ScriptDialogOpening`으로 검증 alert 캡처, 로그인/폼 probe로 실패 감지.
- **자격증명 DPAPI 암호화**(crypt32 P/Invoke, NuGet 무추가 — 폐쇄망 오프라인 빌드 안전). `netcus.cred`(id 평문 + pw DPAPI). 빈 비번 저장=기존 유지.
- **메시지 케이스**(MainWindow): `netcusSaveCreds`/`netcusCredsGet`/`netcusSubmit`. 진행·결과는 `__netcusProgress`/`__netcusResult`로 앱에 보고.
- **앱(HTML/JS)**: 설정 모달에 '회사 일간보고(netcus)' 섹션(ID·비번 저장·전송 모드 라디오, 기본 미제출). 보고서 푸터 '📤 회사로 전송'(일간=단일일만, content=buildReportText, 근태/초과=tc_attendance). HOST 전용(브라우저선 가드 토스트). `Claude는 비밀번호를 입력하지 않음` — 사용자가 설정에 입력→DPAPI 저장.
- 검증: C# 컴파일 0오류. 앱 레이어 preview_eval(설정 필드·기본 미제출·콜백·모드 저장·다중일 가드·콘솔에러0). exe 빌드(163.5MB)·배포. **자동화 실동작은 사용자 PC 검증 필요.**

---

## 🆕 2026-06-22 — 월 보기 밀도(고정/촘촘히/펼침) + 설정 모달

피드백: 회사 캘린더는 셀이 내용만큼 늘어 잘림이 없는데 앱은 +N으로 잘림. 벤치마크(Google·Apple·Outlook=고정+잘림 표준 / 회사식 자동확장=레거시) 후, 표준 유지 + 옵트인으로 결정 → 설정 옵션으로 제공.
- **⚙ 설정 모달**(⋯ 더보기 → 설정) 신설. 첫 항목 **월 보기 밀도** 라디오 3종. localStorage `tc_calDensity`, 기본 `fixed`.
  - **고정(+N)**: 현행 — grid-auto-rows:1fr, fitChips 캡 + +N, 6주 한 화면(스크롤 없음). Google/Apple/Outlook 표준.
  - **촘촘히**: grid-auto-rows 176px(셀↑) + 세로 스크롤, fitChips가 더 많이 표시.
  - **펼침**: grid-auto-rows auto(내용만큼) + 스크롤, fitChips 생략·셀/칩 overflow visible → 잘림 없이 전부(회사식). RENDER_CAP 60.
- renderGrid가 calDensity()로 `#grid`에 dense/expand 클래스 토글 + 펼침이면 fitChips 생략. setCalDensity→renderGrid.
- 검증(preview_eval): 같은 8건 날에서 고정 3/촘촘 5/펼침 8 표시, 클래스/overflow/grid-auto-rows, 설정 모달 라디오 현재값 반영·변경 적용, 콘솔에러0.

---

## 🆕 2026-06-22 — 일간 보고서에 근태·초과시간 콤보 (회사 일간보고 연동 1단계)

회사 일간보고(netcus pjm) 자동 작성을 위한 기반. 회사 입력 폼 분석 결과 일간보고 = `근태(status) + 초과시간(overtime) + 내용(content: [과제명]:시간 + - 주/; 세부 불릿)`.
- **일간 보고서(단일일)에 근태·초과시간 콤보** 추가 — 사이트 select와 동일 코드값(근태 11종: 정근1·야근2·특근3·외근4·출장5·휴가6·반차12·조퇴7·지각9·지각+야근10·병가11 / 초과시간 0~11). 다중일(주간) 보고서엔 미표시(날짜별 근태라).
- per-day 저장은 **localStorage `tc_attendance`**(날짜→{status,overtime})에 별도 — 캘린더 데이터/XML과 분리(회사 전송 보조 메타·해당 PC 한정). 기본 정근(1)·없음(0).
- ATTEND_STATUS 상수 + getAttendance/setAttendance. 향후 netcus 자동작성 시 status/overtime로 그대로 전송.
- 검증(preview_eval): 단일일 콤보 표시·기본값·변경 저장·재렌더 보존·주간 미표시·콘솔에러0.

> netcus 연동 계약(분석 완료): 로그인 `document.form.{id,pass}` + `goLogin()`; 일간 입력 `pjm_work_view.jsp?y&m&d&id`의 `document.form.{status,overtime,content}` 설정 후 `Bmodify()`(→ go=write POST). 과제명: 알파·베타·감마·델타·기타·휴가(예시 이름).

---

## 🆕 2026-06-22 — 버전 체계 3단계 확정(v0.1·v0.2·v0.3) + 현재 0.3으로 승급

사용자 확인: 현재가 **세 번째 배포**. 배포 시점 3개로 태그·패치노트·앱 버전 정렬.
- **v0.1 = `a22bfe3`(2026-06-12)** 첫 배포(자체포함 단일 exe). 보고서·Git·테마 없음.
- **v0.2 = `794cf24`(2026-06-18, Linguist)** 두 번째 배포 — 사용자가 직전에 받은 빌드. 보고서·Git연동·UI/UX 전면개편·다크·저장소 정비 포함(테마 6종은 06-19라 미포함).
- **v0.3 = 현재 HEAD(2026-06-22)** 세 번째 배포 — 테마 6종·시간 입력 재설계·회의실·보고서 항목 선택·도움말 A–Z·자기교체 등.
- `APP_VERSION` 0.2→**0.3**, csproj/Assembly/File **0.3.0**(로그 `v0.3.0`). 패치노트(앱 내)·RELEASE_NOTES를 v0.3/v0.2/v0.1 3블록으로 재작성. 태그 `v0.2`=794cf24 신설, `v0.3`=HEAD.

---

## 🆕 2026-06-22 — 버전 기준 재설정: v0.1 = 첫 배포(a22bfe3, 06-12), 패치노트 전면 갱신

v0.1 기준을 사용자 확인으로 확정: **첫 배포 = `a22bfe3`(2026-06-12, "Add build-portable.cmd" — 자체 포함 단일 exe가 처음 만들어진, 배포 가능한 첫 빌드)**. openReport(보고서 UI)는 06-16 `543064d`에서 처음 등장 → 06-12 전 구간 보고서 없음(검증). a22bfe3 다음 커밋(4f45b8e)이 Git 연동을 추가하므로, v0.1엔 보고서·Git연동·테마 모두 없음(= v0.2 신규로 정확). (중간에 794cf24·afac853로 잘못 잡았다가 정정)
- **태그 재설정**: `v0.1` → `a22bfe3`(첫 배포). `v0.2` → 현재 HEAD. 구체계 태그 **`v1.0.0` 삭제**(로컬·원격).
- **패치노트/RELEASE_NOTES 전면 갱신**: v0.2 항목을 "v0.1(기본 달력·일정·할 일·과제·위젯) 이후 신규/개선"으로 재서술 — 보고서·Git 커밋 내역 연동·회의실·테마+다크·시간 입력·도움말 등을 신규로 명시. v0.1 설명도 "보고서 없음"으로 정정.
- APP_VERSION='0.2' 유지(사용자 미확인 상태라 갱신된 내용으로 1회 표시).

---

## 🆕 2026-06-22 — 단일 인스턴스: 우아한 자기교체(새 실행이 항상 새 버전)

배포 시 옛 버전이 떠 있으면, 기존 로직은 '옛 인스턴스를 앞으로 불러오고 새 인스턴스를 종료' → 새 exe를 실행해도 **옛 버전이 보임**(그래서 수동 프로세스 종료 필요). 이를 자기교체로 변경:
- App.xaml.cs: 새 인스턴스가 Mutex 충돌 감지 시 ① **종료 신호**(`QuitExisting` 이벤트)로 기존 인스턴스를 깨끗이 종료 → ② **뮤텍스 해제 대기(최대 4s)** 후 소유권 인계 → ③ 응답 없으면(구버전 등) **강제종료 폴백**(자기 제외 PID, `WaitForExit`) 후 인계. MessageBox 거부 제거.
- 기존 인스턴스는 `QuitPump`로 종료 신호 수신 → `CleanupTray()` 후 `Shutdown()`(트레이 고스트 없음). 저장은 원자적(temp→rename)이라 교체 중 강제종료해도 data.xml 무손상.
- 결과: **새 exe 실행만으로 새 버전이 항상 뜸**(수동 종료 불필요). 트레이드오프 — 2차 실행이 '앞으로 가져오기'가 아니라 '재시작'이 됨(단일 창 앱에 자연스러움).
- 검증: 1차 실행 후 프로세스 1개 → 2차 실행 후에도 1개(PID 교체 확인), 정상 기동(v0.2.0). 구버전→신버전 첫 교체는 신호 미응답이라 4s 후 강제종료 폴백(1회성).

---

## 🆕 2026-06-22 — 버전 관리(v0.1/v0.2) + 사용자 패치노트(변경사항)

요청: 사용자에게 알릴 패치노트 + 배포 버전 관리. (기준은 2026-06-22 재설정 참고 — v0.1=`a22bfe3`)
- **앱 내 변경사항 모달**(`#patchModal`): v0.2/v0.1 버전 블록(사용자 언어). 도움말 푸터 **🆕 변경사항 · v0.2** 링크로 열고, **새 버전 첫 실행 시 1회 자동 표시**(`tc_seenVersion`; 닫을 때 본 것으로 기록 — MutationObserver. 다른 모달 떠 있으면 보류). `APP_VERSION='0.2'` 단일 소스, 도움말 푸터에 버전 표기.
- **RELEASE_NOTES.md**(사용자용, 버전별) 신설 — CHANGELOG(개발용)와 분리.
- **csproj** Version/Assembly/File 1.0.0 → **0.2.0**(로그·파일 속성 반영).
- **git 태그**: `v0.1`(794cf24), `v0.2`(HEAD).
- 검증(preview_eval, 비동기): 자동 1회 표시·닫으면 seen 기록·재실행 미표시·타 모달 시 보류·수동 진입 중첩, 콘솔에러0, 스크린샷.

---

## 🆕 2026-06-22 — 도움말: 간단 설명 + '자세한 사용설명서(A–Z)' 뷰어 추가

요청: 지금의 간단 도움말은 유지하되, 링크를 누르면 A–Z 사용법이 자세히 나오는 팝업/뷰어 추가.
- 도움말 모달 푸터에 **📖 자세한 사용설명서** 버튼 → `#guideModal`(중첩 모달)로 진입(_modalStack: 닫으면 도움말로 복귀).
- **상단 스티키 목차(14개 칩)** + 섹션 14개: 화면 구성 / 일정 추가 / 시간 입력 / 장소·회의실 / 편집·이동·삭제 / 할 일 / 과제 관리 / Git 커밋 내역 / 보고서 / 시간(공수) / 테마 / 창 모드 / 데이터·백업 / 단축키. 목차 클릭 시 해당 섹션으로 부드럽게 스크롤(scroll-margin-top으로 스티키 목차 가림 방지).
- 내용은 현재 기능 반영(시·분 시간 입력·자동 종료, 장소=회의실 선택+관리 바로가기, 보고서 소스 선택 등). 단계는 `<ol>`, 팁은 accent-soft 콜아웃.
- 간단 도움말(카드 그리드, openHelp가 동적 생성)은 그대로. 정적 help-sec의 옛 문구 1줄(공수/시간 위치)도 정확히 갱신.
- 검증(preview_eval): 도움말→버튼→중첩 가이드(오버레이 2), 목차 14·섹션 14, 목차 스크롤 동작, 콘솔에러0. 스크린샷 확인.

---

## 🆕 2026-06-22 — 추가/편집 폼에 '회의실 관리' 바로가기 (중첩 모달)

피드백: ⋯ 메뉴의 회의실 관리는 유지하되, 일정 작성 중 바로 회의실을 추가·편집하고 싶을 수 있음.
- 편집 모달·빠른추가의 **장소 라벨 옆에 '＋ 회의실 관리' 링크**(#fRoomMgr·#qaRoomMgr) 추가 → 클릭 시 회의실 관리 모달을 **중첩**으로 오픈(기존 '편집 중 삭제 확인'과 동일한 _modalStack 패턴 — opener 포커스 복원·Tab 트랩·ESC 처리됨).
- **즉시 반영**: 폼이 열린 채 회의실을 추가/삭제하면 `refreshOpenRoomSelects()`가 그 폼의 장소 select를 현재 선택을 보존하며 다시 채움(addRoom·deleteRoom·실행취소에 연결). 닫으면 폼으로 복귀.
- 공용 `.lbl-row`(라벨 + 우측 링크 한 줄) 추가. ⋯ 더보기의 회의실 관리 항목은 그대로 유지.
- 검증(preview_eval): 두 폼 모두 바로가기 존재, 클릭 시 오버레이 2개(중첩), 추가 시 fLoc/qaLoc 옵션 즉시 갱신·선택 보존(201호), 닫기 후 폼 복귀, 콘솔에러0. 스크린샷 확인.

---

## 🆕 2026-06-22 — 장소 입력을 자유입력 datalist → 단순 선택 select로 변경 (피드백)

피드백: 장소 콤보박스(▾) 확장이 WebView2에서 동작하지 않음. 의도는 "회의실 등록(추가/삭제/편집)은 별도 관리 화면에서, 일정에서는 목록에서 **선택만**".
- **#fLoc·#qaLoc을 `<input list=datalist>` → `<select>`로 교체.** 클릭 시 등록 회의실이 펼쳐지는 네이티브 콤보박스(WebView2에서 확실히 확장). `fillRoomSelect(sel,cur)`: 빈 옵션('— 장소 없음 —') + 등록 회의실 + 현재값이 미등록이면 '(미등록)' 보존 옵션 추가 후 선택.
- 자유 텍스트 입력 제거(요청대로 선택 전용). 단, **기존/삭제된 장소값은 '(미등록)' 옵션으로 보존**해 편집·저장 시 무손실. `<datalist>`·`renderRoomDatalist`·`input[list]` CSS 제거, openEntryModal/openQuickAdd/qaRenderDetail이 fillRoomSelect로 채움. 저장/직렬화는 `.value`로 무변경.
- 회의실 관리 모달 안내문을 '선택 전용'에 맞게 수정.
- 검증(preview_eval): fLoc/qaLoc=select, 등록 회의실 옵션, 편집 프리필 선택, 미등록 장소 보존, 신규=장소없음, 저장(location='201호')·round-trip ok, 콘솔에러0. 스크린샷 확인.

---

## 🆕 2026-06-22 — 회의실 등록(장소 빠른선택) + 보고서 소스 선택(일정·할일·Git)

요청 2건: ① 자주 쓰는 회의실을 설정에서 등록해 장소를 빠르게 선택 ② 보고서에 포함할 소스(일정/할일/Git)를 사용자가 선택.

### 회의실(장소 빠른선택)
- **데이터**: `state.rooms`(문자열 배열), 기본값 `['101호','201호','202호']`. `normRooms`(트림·중복·빈값·40자/50개 제한). `DEFAULT_ROOMS`는 `let state=load()`보다 위에 선언(TDZ 방지).
- **영속/하위호환**: `toXML`에 `<rooms><room>…</room></rooms>` 형제 요소 추가, `fromXML`은 **요소가 없으면(구버전 XML) 기본 3개**·있으면 그 내용(빈 목록도 존중). defaultState/load/__applyXml/applyImport(replace=교체·merge=합집합)/clearAll 전부 반영. xmlRoundTrip 비교에 rooms 포함. **WPF는 XML만 영속**하므로 XML 직렬화 필수(localStorage 단독이면 재시작 시 소실).
- **UI**: 일정 추가·편집의 **장소** 입력에 `<datalist id="roomList">` 연결(▾로 선택 + 직접 입력 유지). ⋯ 더보기 → **회의실 관리** 모달(목록·추가·삭제, 삭제 실행취소). `renderAll()`에서 datalist 동기화.

### 보고서 소스 선택
- 기존 `Git 커밋 내역만` 단일 토글 → **일정 · 할 일 · Git 커밋 내역** 3-체크박스(기본 전체 ON, 선택 `tc_rptSources`로 영속·복원).
- `collectReportData(from,to,sources)`로 변경: entries를 `source==='git'`(Git) / 그 외(일정)로 분기. **할 일을 보고서에 신규 편입** — 기한(due~endDate)이 기간과 겹치는 할 일의 제목만 추가(공수·시간 없음 → 합계 미반영, 기한없음 할 일은 기간 귀속 불가로 제외). 미분류 할 일은 '기타' 행 생성.
- 0개 선택 시 가드 메시지, 요약 라인에 일부만 선택 시 '· 포함: …' 표기. buildReportText 동일 소스 사용.
- 검증(preview_eval): 회의실 CRUD·datalist·round-trip(rooms)·구버전 폴백·빈목록 존중 / 보고서 8조합·할일 기간겹침·미분류 기타행·미입력 집계·복사텍스트·콘솔에러0. 4-렌즈 적대적 리뷰 후 exe 재빌드·배포.

---

## 🆕 2026-06-22 — 시각 입력 재설계 (시·분 분리 드롭다운 + 첫 화면 노출 + 자동 종료)

불편 진단: ① 시간이 '옵션 더보기' 안에 묻혀 5단계(새 기록→더보기→종일 해제→시작→종료) ② 네이티브 `<input type=time>`의 **분 고르기**가 특히 불편. **다관점 설계 탐색(10에이전트)** + 인터랙티브 프로토타입 비교 후 사용자 결정으로 구현:
- **시·분 분리 드롭다운**(사용자 선택안 ①): 네이티브 time 입력을 `시(00–23) select : 분(00·05·…·55, 5분 단위) select`로 교체. 분을 탭 한 번으로 선택. quick-add·편집 모달 양쪽 대칭. 공유 헬퍼 `fillTimeSelects/readTimeSel/writeTimeSel/plusOneHM`.
- **시간 영역을 첫 화면으로**: 종일·시작·종료를 `옵션 더보기` 밖 정적 마크업(`#qaWhen`)으로 이전 → 일정 추가 즉시 시간 입력 노출(할 일일 때는 숨김). 더보기 라벨 `(장소·반복·메모)`로 축소.
- **종일 기본 OFF**: 회의 등 시간 일정이 기본 → 시간 입력이 바로 보임. 종일 체크 시 시간 행 숨김·시간 빈값 저장.
- **시작 선택 시 종료 자동 +1시간**: `setEndPlusOne`(분 가산·`23:59` 클램프). 사용자가 종료를 직접 바꾸면(dirty) 보존. **종료<시작이면 자동 1시간 뒤로 보정**(자정 넘김도 23:59 클램프).
- **하위호환**: 저장 모델 `startTime/endTime`='HH:mm' **무변경**(XML/로컬 직렬화 그대로). 구버전의 비-5분 값(예 09:13)은 프리필 시 해당 옵션을 동적 추가해 **손실 없이 표시·보존**.
- 검증(preview_eval): 신규 종일OFF·시간 첫화면 노출, 자동+1h(14:00→15:00), 종료보정, 23:59 클램프, 종일토글, 할일숨김, 편집 프리필(09:30~10:30), 레거시(09:13/10:47) 보존, 실제 저장(23:30~23:59), XML round-trip ok, 380px·다크 레이아웃 양호, 콘솔에러0. exe 재빌드·배포.

---

## 🆕 2026-06-19 — 일정 장소(location) 추가 + 일정 상세 시간·장소 강조

피드백: 회의 등 일정은 '몇 시·어디'가 핵심 → 장소 입력 + 일정 상세에서 시간·장소 강조.
- **장소 필드 신설**(`entry.location`): 빠른추가 옵션 더보기 + 편집 모달(시간·장소 섹션)에 `장소` 입력(예: 회의실 A / 온라인). 데이터모델·XML write/read(없으면 속성 미기록=하위호환)·load 정규화·xmlRoundTrip·addEntry/updateEntry 동기. ICON.clock/pin 신설.
- **일정 상세 강조행**: 카드 제목 아래 `card-when` 행에 **🕐 시각 + 📍 장소**를 강조 표시(액센트 아이콘·굵게). 작은 card-top 시각은 이 강조행으로 이전. 오늘 일정에서 "몇 시·어디"가 한눈에.
- 검증(preview_eval): 폼 입력 존재, 저장·직렬화·round-trip 정상, 카드 "14:00 – 15:00 · 본관 3층 회의실 A" 강조 렌더, 콘솔에러0. exe 재빌드(163MB)·배포.

---

## 🆕 2026-06-19 — 항목 폼의 공수 입력 제거 (오버스펙) + 기존 데이터 보존

피드백: 공수는 **일단위×과제**(작업일지 칩)로 적지 항목별로 적지 않음 → 항목 추가/수정 폼의 공수 입력은 오버스펙. 데이터·집계는 유지하고 폼 입력만 제거:
- **제거**: entryModal `#fHours` 행, quick-add `#qaHours` 필드 + 관련 프리필·저장·라벨 참조 전부.
- **유지**: `entry.hours` 모델·numMin/validMin·XML/로컬 직렬화·**작업일지 탭 과제별 공수칩**(일단위×과제 입력)·보고서 합산·하루 보고서 인라인 편집.
- **기존 데이터 보존(핵심)**: `updateEntry`가 `'hours' in d`일 때만 공수를 갱신하도록 변경 → 공수 입력 없는 폼 저장 시 **기존 공수(칩·구버전 데이터)를 덮어쓰지 않음**. 구버전 XML/로컬의 hours는 그대로 로드·집계.
- 검증(preview_eval): 폼 요소 제거, 폼 저장 시 기존 150분 보존, 신규=null, 보고서 2.5h 집계, round-trip ok, 콘솔에러0. exe 재빌드(163MB)·배포.

---

## 🆕 2026-06-19 — 캘린더 칩 클릭 동작 통일 (클릭=드러내기 / 편집=한 번 더)

피드백: 일정 칩 클릭=즉시 편집 / 할 일 칩 클릭=탭 이동 으로 불일치. **3안×2렌즈 다관점 검토(10에이전트)** 후 사용자 결정(A 모델 / 더블클릭 P2 / 할일도 드래그 허용)으로 구현:
- **통일 규칙**: 칩 단일 클릭 = **드러내기(reveal)** — 일정 칩→일정 상세 탭+그 카드 강조·스크롤, 할 일 칩→할 일 탭+그 행 강조(접힌 섹션 자동 펼침). **편집 아님**(비파괴). 편집은 드러난 항목에서 한 번 더(일정=카드 [수정] / 할 일=행 텍스트). 두 매체 모두 '보기→1클릭 편집' 2클릭 동형, 터치/380px에서도 동일.
- **일정 칩**: 클릭 즉시 편집 → reveal로 변경(editEntry는 카드 [수정] 경로로 이동).
- **할 일 reveal**: flashTodoId 훅 신설 + 완료/기한없음 접힌 섹션 자동 펼침(‘편집 눌렀는데 안 보임’ 침묵실패 예방).
- **할 일 드래그 = 기한 변경**(신규, 일정과 대칭): 할 일 칩 draggable=true, drop 시 due 이동(기간 할 일은 종료일도 같은 만큼 이동). dragstart는 data-todo 처리.
- **더블클릭=편집 직행**(마우스 가속)은 P2로 보류 — 빈 셀 더블클릭=새 기록은 현행 유지.
- 검증(preview_eval): 일정 클릭→편집모달 안 뜨고 일정 상세 카드 reveal, 할일 클릭→할일 탭 행 reveal, 할일 드래그→단일/기간 due 이동, 콘솔에러0. exe 재빌드(163MB)·배포.

---

## 🆕 2026-06-19 — 사용자 피드백 3차 (필터 높이조절·상세에서 커밋 분리·앱 아이콘)

- **과제 필터 영역 — 자동 확장 + 중앙 핸들 높이 조절**: 84px 고정 스크롤이던 것을 ① **과제 수에 따라 자동 확장**(내용맞춤, 캡 220px까지) → 넘치면 스크롤 유지, ② **중앙 가로 드래그 핸들**(좌/우 스플리터식 — 코너 그래버 아님)로 캡 조절, localStorage 영속·재렌더 복원. *(스크롤만 되던 불편 + "중앙 핸들로 잇는 느낌" 피드백 반영)*
- **일정 상세에서 Git 커밋 제외**: `dayDetailHtml`이 `source!=='git'` 필터 → 커밋은 **'Git 커밋 내역' 탭 전용**, 일정 상세엔 일정/할 일만. *(상세에 커밋이 섞여 나오는 게 어색 피드백)*
- **앱 아이콘 임베드(작업표시줄 고정 시 아이콘 사라짐 수정)**: exe에 아이콘이 없어 핀 고정 시 아이콘이 비던 문제 → 브랜드 캘린더 아이콘 `widget/app.ico`(256px PNG-ico) 생성, csproj `ApplicationIcon` 지정. 트레이(`ExtractAssociatedIcon`)·창·Alt+Tab·작업표시줄 핀 모두 이 아이콘 사용. 검증: 빌드 exe 아이콘 상단 픽셀 #3E5BE0.
  - 참고: 바탕화면 위젯 모드는 의도적으로 작업표시줄 제외(도구 창)이라 핀의 '실행 중' 연결은 약함 — 일반 작업표시줄 앱으로 쓰려면 트레이 모드 ON.
- 검증(preview_eval): 필터 resize·높이 영속/복원, 상세 git 제외(‘1개의 기록’·배지 없음), 콘솔에러0. exe 재빌드(163MB)·배포.

---

## 🆕 2026-06-19 — 사용자 피드백 2차 (전체 테마 템플릿·시각적 도움말·⋯ 정리)

피드백 보강 반영(결정: 테마 6종 전부 + 헤더 전용 버튼 / 도움말 시각화 / ⋯ 중복 제거):
- **전체 캘린더 테마 6종**: 라이트·다크·시스템(OS자동)·포레스트·세피아·고대비. 헤더 **🎨 테마 버튼**(스와치 드롭다운)으로 선택, localStorage 영속, 'system'은 OS 다크 전환 실시간 반영. *(색상=과제 팔레트만이 아니라 앱 전체 테마 수준 요청)*
  - 구조: 기본 토큰=`:root`(라이트), 색 테마=`:root[data-theme=forest/sepia/contrast]` 토큰 리맵, 다크=JS가 `html.dark` 토글(구 `@media prefers-color-scheme`는 JS matchMedia로 이전). 다크 컴포넌트 표면 규칙은 `html.dark ` 평면 접두(CSS 중첩 비의존). 검증: 6테마 토큰 전환·다크 전 표면(버튼 40/40 패널)·메뉴 클릭/영속/활성표시·콘솔에러0.
- **도움말 시각화**: 텍스트 나열 → **아이콘 카드 8장**(빠른시작·일정/할일·Git커밋·보고서·과제관리·테마·단축키·데이터). openHelp가 ICON으로 렌더. *(단순 텍스트는 눈에 안 들어온다는 피드백)*
- **⋯ 메뉴 중복 제거**: 과제 관리를 헤더로 뺐으므로 ⋯ 내부 항목·바인딩·아이콘 참조 삭제.
- exe 재빌드(163MB)·배포.

---

## 🆕 2026-06-19 — 사용자 피드백 반영 1차 (명칭·도움말·과제 접근성·팔레트)

실사용자 피드백 묶음 반영(결정: Git 커밋 내역 명시 / 테마=과제 색 팔레트 확장 / Help=상시 ? 패널):
- **'작업일지' → 'Git 커밋 내역'** 전면 개명 + **git-commit 아이콘** 신설(ICON.git). 우측 패널 탭·dp-dayctx(+건수)·빈상태·보고서 옵션 라벨('Git 커밋 내역만')·상세 배지('Git 커밋')까지 일괄. *(개발자에게 '작업일지'가 어색하다는 피드백)*
- **Git 커밋 내역 시인성 개선**: 각 커밋 행에 선행 git 아이콘(액센트) + 날짜 헤더에 '내역 N건' 카운트 — 무엇이 커밋인지/몇 건인지 한눈에.
- **과제 관리 헤더 직접 노출**: ⋯ 메뉴에 묻혀 있던 걸 헤더에 🏷️ 전용 버튼(btnCatsTop)으로. *(어디서 추가/삭제/변경하는지 모르겠다는 피드백)*
- **상시 도움말 패널**: 헤더 **? 버튼**(btnHelp) → 도움말 모달(빠른 시작·일정/할일·Git 커밋·보고서·과제/창/데이터·단축키 6섹션). ICON.help 신설. *(처음 사용자가 사용법 모름)*
- **과제 색 팔레트 확장**: 10색 → **18색**(커스텀 색 선택기는 유지).
- 검증(preview_eval): 탭/라벨/아이콘·도움말 6섹션·커밋행 아이콘·팔레트 18색·콘솔에러0. exe 재빌드(163MB)·배포.
- **남은 피드백(다음)**: 우측 패널 세로 확장(과제 많을 때 스크롤)·글씨 크기에 따른 레이아웃 안정화.

---

## 🆕 2026-06-18 — 단일 인스턴스 '조용히 죽음' 수정 (빌드/배포본 실행 안 됨 원인)

증상: "새로 빌드/배포한 exe를 실행하면 즉시 죽고 아무것도 안 뜬다(첫 버전은 됐는데)." 진단 결과 **단일 인스턴스 mutex 충돌**.

- `App.xaml.cs`의 mutex(`TaskCalendarWidget_SingleInstance_2C8F`)는 **이름 고정**(exe 경로·이름 무관)이라, **이전 버전이 아직 실행 중**(특히 바탕화면 위젯 모드는 화면 뒤에 있어 안 보이고, 트레이 OFF면 작업표시줄에도 없어 *떠 있는 줄 모름*; 자동시작 켜졌으면 부팅마다 구버전 기동)이면 새 exe가 mutex를 못 잡고 **조용히 `Shutdown()`** → "즉시 죽음/빈 화면"으로 보임. (개발 머신에선 배포 전 항상 기존 프로세스를 kill해 재현 안 됐음 — 로그는 NavigationCompleted success=True.)
- **수정**: 2번째 인스턴스는 조용히 죽지 않고 ① 이름 있는 EventWaitHandle로 **기존 인스턴스를 앞으로 소환**(SummonToFront — 바탕화면 모드라 안 보이던 위젯 찾기), ② 신호 못 보내면(구버전 등) **명확한 안내 MessageBox**("이미 실행 중 — 작업 관리자에서 종료 후 재실행"). 더는 '왜 안 뜨지?' 미스터리 없음.
- **검증**: 인스턴스1 정상 기동(로그 success=True), 인스턴스2 즉시 종료(exitCode 0)하며 1을 소환, MessageBox 없이. exe 재빌드(163MB)·배포.
- 즉시 우회(구버전 떠 있을 때): 작업 관리자에서 `수행과제캘린더`/`TaskCalendarWidget` 종료 후 새 exe 실행(시작 시 자동시작 경로 자가 갱신).

---

## 🆕 2026-06-18 — 보고서 편집 모델 재설계 (읽기전용 미러 + 하루-편집)

사용자 피드백("과제명을 보고서에서 바꾸면 안 됨 — 과제관리 전용 / 시간 자리에 한글·영문 침투 / 전부 자유 textarea가 옳은가 / 파일저장 라벨 오해·저활용")을 반영. **구현 전 UI/UX 다관점 탐색**(10에이전트: 3개 편집모델 → 6개 적대검증 → 합성, 읽기전용 미러 7/7 최고) + 사용자와 **인터랙티브 프로토타입 3회** 반복으로 모델 확정.

**핵심 통찰(사용자와 함께 도출)**: 시간 관리의 최소 단위는 **하루 × 과제**(개별 업무엔 시간 안 붙임). 기간 합을 한 항목에 되쓰면 round-trip이 수학적으로 깨지고, 주간 override는 월간에 합산되지 않는다 → **하루 단위 값만 기간을 넘나들며 일관**. 그래서 보고서 시간 편집은 **하루 보고서에서만** 허용.

**확정 편집 모델:**
- 결과 영역: 자유 `textarea` → **읽기전용 미러 카드**(`#rptOut`을 div로). 과제별 1카드 = 색점 + 과제명 + 시간 + 업무목록.
- **과제명**: 잠긴 텍스트(편집 불가). 줄별 연필 제거(읽기전용인데 편집처럼 보이는 오해 차단) → 하단 힌트의 **'과제 관리' 링크 1개**(`openCatModal`)로만 유도.
- **시간**: **하루 보고서(시작=종료)** 에서 그 날 기록 있는 과제만 인라인 `number` 입력(그 항목 `hours`에 저장 = 작업일지 칩과 동일, 어디서나 일관) · **여러 날 보고서는 전부 읽기전용**(합계 표시 + "여러 날 합산 · 날짜별로 수정" 안내). 비숫자 침투는 입력칸이 없으니 0.
- **업무목록**: 읽기전용. **빈 과제도 0h로 전부 표시**. 자유 비고 없음. **자동합산 토글 제거**(항상 실제 데이터 합).
- **git 커밋 제목 전부 전시**(후속 수정): 멀티커밋 작업일지 항목을 요약(`과제 · 커밋 N건`) 한 줄이 아니라 **개별 커밋 제목을 줄별로** 펼쳐 표시·복사 — git 로그 가져오기의 핵심. 과제 버킷별 동일 제목 1회, 수동 항목은 엔트리 제목 그대로, 시간은 과제 단위 단일 합 유지. `collectReportData`에서 `e.commits[].subject` 전개.
- **복사**: `buildReportText()`가 화면 DOM이 아니라 데이터에서 재계산(드리프트 방지) + 과제명 현재값 재조회(개명 self-heal) + 숨김 textarea execCommand 폴백(WebView2). **파일 저장(.txt) 버튼 제거** — 복사 단일 주액션(데이터 백업은 XML 내보내기가 담당).
- **검증**(preview_eval): 여러날=입력0·전과제표시·복사텍스트 정확 / 하루=편집칸·미기록과제 읽기전용 / 단일일 편집→hours 저장·총합 갱신 / 30h→24h 클램프 / 개명 self-heal(`[유도탄 SW] : 6`) / 콘솔에러0. exe 재빌드(163MB)·배포·재실행.

---

## 🆕 2026-06-18 — 공수(소요시간) 기록 + 주간 보고서 자동 합산

"작업일지에 시간을 기록 → 보고서에서 기간 내 과제별로 종합" 요청. **구현 전 UI/UX 다관점 설계 탐색**(17에이전트: 4개 상반 설계안 → 12개 렌즈 적대검증 → 합성)으로 방향을 먼저 잡고, 사용자가 4개 결정(시간 소수·반복 1회·P3까지 출하·재생성 시 덮어쓰기+경고)을 내린 뒤 구현.

**설계 결론** — 적대검증이 코드로 확인한 함정 때문에 점수 1위(D-hybrid)가 아니라 **A골격+C요소 하이브리드** 채택:
- 네 설계안 공통 가정 "작업일지 커밋행 인라인 입력"은 불가(작업일지 탭은 entry가 아닌 **커밋별 평면행**, 행에 entry id 없음) → **과제 그룹핑 칩**으로 대체(렌더 파이프라인 불변).
- D의 "시작–종료 시각 자동산출"은 git 작업일지가 전부 종일·시각없음(L3399)이라 **1순위 경로에서 0건 작동** → 폐기.
- B의 타임시트 매트릭스는 보고서 모달 720px 하드캡으로 위젯에서 안 펴짐 → 폐기.

**구현(P0~P3, 4단계 한 번에 출하):**
- **P0 데이터/직렬화**: entry에 `hours`(분 정수|null) 1필드. `numMin`(입력 시간소수→분, 0~1440 클램프, 빈칸→null) / `validMin`(저장 분 검증) 분리. addEntry·updateEntry·XML write(`hours!=null`일 때만 → 기존 파일 byte 동일)·read(`validMin`)·xmlRoundTrip 튜플 끝·load 마이그레이션 동기. **완전 하위호환**(구버전 XML→null 무손실, round-trip ok=true 실측).
- **P1 합산/보고서**: buildReport에 **단일 canonical 버킷키 `catKey`**(출력·제목·공수 공유)로 B의 '시간축↔내용축 불일치' 봉합 + `sumMin` 누적을 **제목 중복제거 앞**에 둬 A의 '동명 항목 공수 유실' 봉합. 반복/멀티데이는 **항목당 1회**(곱셈 안 함). `fmtH`(분→시간), '공수 자동합산' 체크박스(기본 ON), 요약줄 `총 Nh · 미입력 N건`. OFF면 현행 `: 0` 골격.
- **P2 입력폼**: entryModal '시간' 섹션 `fHours`(종일이어도 노출) + quick-add 옵션 더보기 `qaHours`. 프리필 `hours/60`.
- **P3 작업일지 과제칩**: 작업일지 탭 dp-dayctx 아래 선택날짜 git 항목을 과제별로 묶은 공수칩 한 줄(첫 항목에 저장, blur 저장+재렌더 없이 포커스 보존, aria-label). 커밋행 구조 불변.
- **검증**: preview_eval로 동명 4.5h(120+90+60)·미입력 카운트·미분류→기타·gitOnly·반복 1회(5발생→1h)·round-trip·구버전 무손실·numMin 클램프·칩 렌더 전부 통과, 콘솔 에러 0. exe 재빌드(163MB)·배포·재실행.

---

## 🆕 2026-06-18 — 보고서 양식 개편 (과제별 `[제목] : 시간`)

사용자 제공 표준 양식에 맞춰 `buildReport()` 재작성. 이전(과제→날짜→항목, 메모/커밋 불릿, Markdown/평문 토글)에서 **사내 주간보고 골격**으로 전환:

```
[알파] : 0
- 요구사항 구현 중

[베타] : 0

[기타] : 0
- 팀 주간회의
```

- 카테고리(과제)별 `[과제명] : 0` 헤더 + 업무목록 줄바꿈 후 `- ` 불릿.
- **시간(`: ` 뒤 숫자)은 기본 0** — 실제 투입시간은 사용자가 직접 판단·입력(요약줄에 안내).
- **0건 과제도 항상 노출** — 채워 넣을 골격 제공(기록 없어도 빈 보고서 아님).
- 같은 제목은 1회만(반복/여러 날 중복 제거). 미분류는 사용자가 만든 '기타' 과제로 병합, 없으면 합성 `[기타]`.
- 작업일지(커밋)만 필터(`rptGitOnly`) 유지. 의미 없어진 **Markdown 토글(`rptMd`) 제거**(마크업·bind 리스너·저장 분기 정리). 저장 파일은 `.txt`(text/plain) 고정.
- **검증**: preview_eval로 6개 과제 샘플(중복 제목·미분류·gitOnly ON/OFF) → 출력이 사용자 예시와 정확히 일치, 콘솔 에러 0, bind 초기화 정상. exe 재빌드(163MB)·배포(`수행과제캘린더.exe`)·재실행 완료.

---

## 🆕 2026-06-18 — 최종 재평가 9.0 + 아이콘 일관성 완성(Phase13)

- **최종 ui-ux-eval-loop 재평가(13에이전트, 적대검증 6/6 confirmed): 종합 8.6 → 9.0**. Visual 9·IA/폼 8.7·Calendar 9·**Polish 9.4**·**접근성 9(+1)**. 전 차원 8+·P0 0. 접근성 +1(.nd-sec 키보드·dpReport tablist 분리가 '주장' 아닌 실동작으로 확인)이 최대 성과. 점수 인플레 아님(전부 코드 실측 confirmed).
- 평가가 짚은 마지막 P1 = "전 표면 단일 아이콘"의 잔여 표면(일정 상세 카드·검색 배지가 이모지) → **Phase13**: ICON.calendar 추가 + commit-head 🔧·card-span 📅·card-recur 🔁·검색 s-badge 🔁📅 → 단색 SVG. 이제 그리드 칩·우측 패널·일정 상세·검색이 동일 ICON(currentColor·다크 자동적응)으로 일관. → 평가가 명시한 '전 차원 9+' 도달 조건 충족.
- 잔여 P2(부팅 #grid aria-busy, 기간막대 mid/end 접근명, 정적버튼 점진향상)는 비차단.

---

## 🆕 2026-06-18 — 상용 repo 정비 + 자동시작 자가 치유

"상용 제품 Git repo 수준" 요청 반영:
- **LICENSE(MIT)** 추가(사용자 선택). README 라이선스 섹션 → LICENSE 링크.
- **README 최신화**: 접근성(WCAG AA·키보드·ARIA)·다크모드·단색 SVG 아이콘·토스트+되돌리기·부팅 스켈레톤 반영, 키보드 단축키 표, 크기 171MB, 로드맵 완료 체크, **현재 UI 스크린샷**(assets/screenshot.png) 임베드.
- **USAGE.md(사용 설명서)** 신설: 시작·화면구성·등록/수정·기간/반복·할일·Git 작업일지·보고서·검색·창모드·다크·**키보드 단축키 전체표**·데이터/백업·FAQ.
- **docs/ 구조 정리**: 루트의 작업 문서를 docs/research(조사·리뷰 4)·docs/prototypes(프로토타입 7)·docs/img로 이동(git mv), 링크 갱신. 루트=제품 문서만.
- **자동시작 자가 치유(ISSUES #1 해소)**: `ReconcileAutoStart()` — 시작 시 HKCU\Run 값이 현재 실행 exe와 다르면 갱신. 옛 빌드 경로 stale로 인한 단일인스턴스 충돌 제거. **실증**: 배포·재실행 후 레지스트리 값 = `…\Desktop\수행과제캘린더\수행과제캘린더.exe`.

---

## 🆕 2026-06-18 — 잔여 작업 A~G 완주 (프로토타입 승인 후 페이즈 9~12)

최종 게이트(8.6) 이후 사용자에게 [잔여작업-프로토타입.html](docs/prototypes/잔여작업-프로토타입.html)(A~G before/after) 제시 → 사용자 결정 "A~G 전부 진행, B(셀 위계)는 A안 현행 유지". 페이즈별 구현→실제 UI 전문 피드백→보완으로 완주, 매 페이즈 회귀 보완:

- **Phase9 (A) 인-칩·패널 아이콘 SVG화**: ICON 맵에 repeat/star/starFill/box/boxCheck. 칩 git🔧·반복🔁→선행 SVG(클립 해소), 패널 할 일 체크박스 ☑☐·★☆·삭제✕·'중요만' 토글·작업일지 배지·과제 cat-git/desc·더보기 help-row 🖱️↔️⌨️→전부 단색 SVG. 별표 의미색 골드(#e0a32e) 통일. *(Visual 9, P1 별표3색·help-row→보완)*
- **Phase10 (C+D) 폼 폴리시**: entryModal 종일 시 #timeRow 흐림→숨김(quick-add 통일). 제목 placeholder 유형별 단문('일정 제목'/'할 일'), quick-add 반복 선택 시 '격주·횟수는 자세히 편집' 힌트, qaPrio ★→골드 별 SVG. *(IA/Form 9, 보완 불필요)*
- **Phase11 (E+F) 토스트·탭**: 토스트 퇴장 dismiss() 페이드 통일(_leaving 플래그, 비-Undo 우선 제거), error→#toastStackErr(assertive)/나머지→#toastStack(polite) 분리(role 중첩 이중낭독 해소). #dpReport를 .dp-tabbar로 감싸 tablist 밖 형제로(SR 'tab N of M' 오집계 해소). *(Polish 9, 보완 불필요)*
- **Phase12 (G) 부팅 스켈레톤**: #bootSkeleton 오버레이(7열×5 펄스, 실 그리드 모사), HOST 부팅 시 표시→__applyXml 실데이터 렌더 후 제거. 폴백 __xmlApplied 가드+4s, reduced-motion 정적 placeholder, 다크 가시성(--border-hover). *(Polish 8, P1 폴백타이밍·reduced-motion→보완)*
- **B(셀 위계)**: 사용자 선택대로 현행 backfill(밀도 우선) 유지 — 코드 변경 없음.

> 페이즈 9~12 전문가 피드백이 잡은 회귀(P1) 모두 같은 턴 보완·재검증. 8개 페이즈(1~7+게이트보완8) + A~G(9~12) 전부 commit·exe 재빌드(171MB)·배포·재실행 완료. 의미 마커 전 표면 SVG화로 직전 게이트의 P1(아이콘 일관성) 해소.

---

## 🆕 2026-06-18 — 상용화 로드맵 7페이즈 자율 완주 (페이즈별 전문가 피드백·보완)

직전 재평가(6.2→7.4)가 제시한 잔여 P1/P2 로드맵을 7페이즈로 나눠 **페이즈마다 구현 → 실제 UI(헤드리스 Edge 캡처) UI/UX 전문 에이전트 피드백 → 보완 → 다음**으로 완주. 각 페이즈 preview_eval 검증 후 커밋. 마지막에 exe 재빌드(self-contained 단일, 171MB)→운영 위치 배포·재실행(PID 확인).

- **Phase1 생성/수정 폼 통일** `+ commit`: editEntry(id) 라우팅 — 단순 일정→openQuickAdd(edit, 프리필+updateEntry), git·반복→entryModal. '자세히 편집'은 폼값 이월 후 entryModal(손실 방지). 저장 라벨 생성='추가'/편집='저장'. *(전문가: IA/폼 8/10, P1 1건[에스컬레이션 값 미이월]→보완)*
- **Phase2 entryModal 섹션화**: 9필드 평면 폼→기본·시간·반복/기간·연동·메모 5섹션(.fsect/.fsect-cap, --sp-5). git 출처 편집 시 반복·기간 섹션(#recurSect) 통째 숨김(고아 캡션 방지). *(IA/폼 8/10, P1[고아 캡션]+P2[캡션 위계]→보완)*
- **Phase3 탭 ARIA 계약**: #dpTabs 완전한 WAI-ARIA 탭(aria-selected/controls·role=tabpanel·labelledby·←/→/Home/End roving 자동활성), .qa-tg는 role=group+aria-pressed 강등. *(접근성 9/10, 보완 불필요)*
- **Phase4 이모지→단색 SVG**: 단일 소스 ICON 맵(svgIc currentColor·.ic 16px), 크롬 버튼 전부 치환(applyIcons). .ic{pointer-events:none}로 위임 클릭 회귀 방지. 의미 마커(🔧·★·🔁) 유지. *(Visual 9/10, P0[SVG 삽입 클릭 회귀]→pointer-events:none로 해소)*
- **Phase5 토스트 카드 스택**: #toastStack 정적 live region(polite), 카드별 독립 타이머·Undo, 최대 3(비-Undo 우선 제거로 Undo 보존), Undo→'되돌렸습니다' 확인, error=alert. *(Polish 8/State 9, 보완 불필요)*
- **Phase6 칩 폴리시**: 단일칩 빈 레인 backfill(세로 낭비↓·막대 연속성 유지), 멀티데이 막대 tint 0.13→0.2, --chip-outline #818a9e(3.38:1) hollow 경계. *(Calendar UI 9/10, 보완 불필요)*
- **Phase7 a11y/반응형**: 검색·보고서 요약 aria-live(role=status·polite·atomic), 전역 PageUp/Down 월이동, ≤440 .btn.icon 히트영역 40px+간격 8px(아이콘 시각 17px 유지). *(접근성 9/10, 보완 불필요)*
- **Phase8 최종 게이트 보완**: 재평가가 짚은 P1 — ① 아이콘 일관성(ICON 맵에 more/wrench/check/alert/xmark/dot 추가, btnMore·토스트 글리프·git 카드 타이틀 SVG화; 인-칩 의미 마커는 점선 테두리로 구분돼 의미 보존 판단으로 유지) ② .nd-sec 섹션 헤더 키보드 동작(tabindex+Enter/Space 토글, WCAG 2.1.1) ③ '자세히 편집' 무음 유실 방지(제목 공란 차단).
- **도구**: tools/capture-state.py(임의 JS 주입 헤드리스 실측 캡처, PID별 고유 프로필).

> **최종 게이트 재평가(ui-ux-eval-loop, 13 에이전트, 적대검증 7/7 confirmed): 종합 7.4 → 8.6**. 5차원 모두 8+ (Visual 9·IA/폼 8·Calendar UI 9·Polish 9·접근성 8), **P0 0 — 상용선(전 차원 8+ & P0 0) 도달**. "상용 완성"까지 남은 P1(전 표면 아이콘 완전 SVG화·셀 막대↔단일칩 위계 분리 등)은 Phase8에서 핵심분 보완, 잔여는 사용자 검토 항목. 페이즈별 전문가 피드백이 잡은 회귀(Phase1~4의 P0/P1)는 모두 같은 턴에 보완·재검증.

---

## 🆕 2026-06-17 — UI/UX 평가 루프 반영 4배치 (전부 커밋·재빌드·배포 완료)

전문 평가(ui-ux-eval-loop, 실제 UI 기준) P0/P1/P2를 4배치로 구현. 각 배치 preview_eval/스크린샷 검증 후 커밋, 마지막에 self-contained 단일 exe 재빌드 → 운영 위치 배포.

- **배치1 빠른수정** `8d9ac51`: 완료 할 일 텍스트 `--faint`→`--faint-text`(2.6:1→4.6:1 AA), 마감일·커밋시각 11→12px, 토스트 능동태+`success`(✓), 상단 아이콘버튼 aria-label·로고 aria-hidden, spacing 토큰(`--sp-1..6`)·중복 `--radius` 제거.
- **배치2 P0 접근성** `3ef9abc`: 월 그리드 키보드 내비(ARIA `role=grid`/`row`(.gridrow{display:contents}로 7열 레이아웃 보존)/`gridcell`, roving tabindex, 방향키·PgUp/Dn·Home·Enter/Space, 월경계 재렌더, `aria-selected`/`aria-label`). 모달 포커스 트랩/복원/배경 inert(MutationObserver로 전 열기·닫기 경로 일괄, Tab 순환, `role=dialog`/`aria-modal`/`aria-labelledby` JS 부여).
- **배치3-1 P1** `5711005`: ≤440px 모달→하단 시트(flex-end·전폭·상단라운드·그립·slideUp). 다크 모드(`prefers-color-scheme`, 역할토큰 리맵+`color-scheme:dark`, 토큰 밖 하드코딩 surface만 가법 오버라이드 → 라이트 CSS 불변; 칩 틴트는 13% 알파라 자동 적응).
- **배치3-2 P1** `b83f898`: 멀티데이 레인 배치 — 주별 greedy 구간채색으로 기간 막대에 고정 레인, 빈 레인은 `.chip-spacer`로 채워 겹치는 막대 staircase 해소(Google식 연속 밴드). fitChips는 spacer를 +N에서 제외.
- **배치4 P2** `d91136b`: 로고 이모지→인라인 SVG(currentColor), 빈 상태 아이콘(`.dp-empty`/`.nd-empty` ::before 데이터URI SVG 마스크+`--faint`, 라이트/다크 적응).
- **호스트**(`MainWindow.xaml.cs`): WebView2 `DefaultBackgroundColor`를 OS 테마(레지스트리 `AppsUseLightTheme`)로 분기(라이트 `#f3f4f7`/다크 `#0f1420`) → 다크 모드 초기 흰 플래시 방지.

> 검증 한계: 다크모드 흰 플래시 완화는 실제 위젯(WebView2 `--disable-gpu`)에서만 최종 확인 가능 — 코드는 반영했고 빌드/배포 완료, 위젯 가동(PID 확인). 멀티데이 레인은 겹치는 범위 주입 테스트로 레인 연속성(top px 동일) 확인.

**버그픽스(2026-06-17, `622bc31`)**: 사용자 실위젯 피드백 2건. ① 우측 '할 일' 탭이 **그 날 마감(due)인 완료 할 일을 누락** — 그리드는 마감일 기준 (취소선) 칩을 보이는데 패널 '이 날 완료'만 완료일(completedAt) 기준이라, 다른 날 완료한 그 날 마감 할 일이 그리드엔 뜨고 패널엔 안 떠 "이 날 할 일이 없습니다"로 보임 → '이 날 완료'를 `covers`(마감일 포함) 기준으로 변경(그리드와 축 일치). ② 분할바 최소(240px) 패널에서 **`📋 보고서` 버튼이 잘림**(탭 3개 + margin-left:auto 액션이 컨테이너 48px 초과) → `.dp-tabs container-type:inline-size` + 탭 패딩 축소 + `@container(max-width:300px)`로 라벨 숨기고 📋만(aria-label 유지), 넓은 패널은 전체 표시. exe 재배포(06-17 17:41). **교훈: 그리드(마감일 축)와 패널 섹션(완료일 축)이 다른 날짜축을 쓰면 같은 데이터가 두 뷰에서 불일치** — 같은 데이터의 두 뷰는 같은 축으로.

---

## 📌 현재 상태 스냅샷 (2026-06-16)

- **제품**: 폐쇄망(망분리) Windows 11용 **오프라인 데스크톱 캘린더 위젯**. WPF(.NET 9, `net9.0-windows`) + WebView2가 단일 임베드 HTML(`task-calendar-prototype.html`, 약 3000줄)을 창 100%로 호스팅.
- **핵심 목적**: 과제별 로컬 git 커밋 → **일간/주간 보고서 자동화** + 일정·할 일(TODO) 관리.
- **운영 배포 산출물**: `C:\Users\CEO\Desktop\수행과제캘린더\수행과제캘린더.exe` (자체포함 단일파일, ~163MB, win-x64, WinForms 포함).
- **데이터**: `%APPDATA%\TaskCalendar\` — `data.xml`(taskCalendar XML v1) · `widget.settings.json`(창 위치/크기/모드) · `WebView2\`(브라우저 프로필).
- **창 모드**(2026-06-16 확정): ⚙ 메뉴 **"트레이 아이콘 사용"** = 일반 앱 창(작업표시줄+Alt+Tab 노출, ✕=트레이 숨김) / 끄면 바탕화면 최하위 위젯(작업표시줄 제외). 사용자 현재 설정 = ON.
- **상태**: 기능적으로 완성·배포 운영 중. 미결은 아래 [남은 일](#-미결--남은-일) 참고.

---

## 🛠 빌드 & 배포 런북

> 이 개발 PC는 **인터넷 연결됨**(망분리 대상은 *배포될* 위젯이지 이 빌드 PC가 아님) + .NET 9 SDK + win-x64 런타임 팩/WindowsDesktop 런타임 캐시 보유 → 자체포함 단일 exe 빌드 가능.

```powershell
# 1) 파일 락 해제 — 반드시 두 이름 모두 종료(빌드명 + 배포 rename명이 다름)
Get-Process -Name 'TaskCalendarWidget','수행과제캘린더' -ErrorAction SilentlyContinue | Stop-Process -Force

# 2) 자체포함 단일파일 publish (HTML은 csproj EmbeddedResource로 빌드 시 임베드됨 → HTML만 바꿔도 재빌드 필요)
dotnet publish widget\TaskCalendarWidget.csproj -c Release -r win-x64 --self-contained true `
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o dist\portable

# 3) 운영 위치로 복사(파일명을 한글로 rename해 배포)
Copy-Item dist\portable\TaskCalendarWidget.exe "$env:USERPROFILE\Desktop\수행과제캘린더\수행과제캘린더.exe" -Force

# 4) 실행 (PID/Responding 확인)
Start-Process "$env:USERPROFILE\Desktop\수행과제캘린더\수행과제캘린더.exe"
```

**주의/함정**
- **파일 락**: 빌드 전 두 프로세스(`TaskCalendarWidget`, `수행과제캘린더`)를 모두 죽여야 함. 배포본은 rename돼 프로세스명이 다르다.
- HTML(`task-calendar-prototype.html`) 변경분은 `widget` csproj가 `index.html`로 EmbeddedResource 임베드 → **반드시 재빌드**해야 위젯에 반영됨(프리뷰만으론 위젯 안 바뀜).
- `dotnet publish`가 ".NET 미리보기 버전" 안내(NETSDK1057)를 출력해도 무해(빌드 PC SDK가 10.0 preview).
- 프레임워크 종속 빌드(`-o dist\app`, dll 다수)도 가능하며 시작이 더 빠름. 단 대상 PC에 .NET 9 데스크톱 런타임 필요. 폐쇄망 배포 옵션은 `DEPLOY.md` 참고.

**검증 방법**
- HTML/UI: 프리뷰 서버(task-calendar/ 루트)에서 `preview_eval`/`preview_snapshot`/`preview_inspect`로 계산된 스타일·동작 확인(스크린샷은 이 환경에서 타임아웃 → eval 기반 검증). 넓은 폭(1100px)+좁은 폭(380px) 둘 다.
- XML 무결성: HTML 콘솔에서 `xmlRoundTrip().ok === true`.
- 창 스타일(트레이/작업표시줄): P/Invoke `EnumWindows`+`GetWindowLong(-20)`로 ex-style 확인 — 트레이 ON `WS_EX_APPWINDOW`(0x40000)+`MainWindowHandle≠0`, OFF `WS_EX_TOOLWINDOW`(0x80)+`MainWindowHandle=0`.

---

## 🗂 핵심 파일 지도

| 경로 | 역할 |
|---|---|
| `task-calendar-prototype.html` | **UI/로직 전부**(의존성 0, 단일 HTML). 위젯에 임베드되는 본체. 가장 많이 수정됨. |
| `widget/MainWindow.xaml(.cs)` | WPF 호스트 — 창 모드/트레이/포커스/드래그·리사이즈/git 브리지/자동시작/데이터 IO. |
| `widget/App.xaml(.cs)` | 단일 인스턴스 뮤텍스, 종료/크래시 훅, 트레이 정리. |
| `widget/TaskCalendarWidget.csproj` | `index.html`=`task-calendar-prototype.html` EmbeddedResource, net9.0-windows, UseWPF+UseWindowsForms. |
| `SPEC.md` | 데이터 스키마 + 초기 검증 루프 기록. |
| `근본원인-진단-등록흐름.md` | 등록 마찰 근본원인 진단(→ quick-create 도입 근거). |
| `UX-RESEARCH-우측뷰어탭.md` | 우측 패널 탭 뷰어 상용앱 조사. |
| `창모드-조사-보고서.md` / `창모드-비교-시각.html` | 트레이/작업표시줄/Alt+Tab 창 모드 조사(실제 앱 스크린샷 포함, `img/`). |
| `ISSUES.md` | 운영/버그 추적. |

---

## 📜 변경 이력 (최신 순)

### 2026-06-17
- **feat(P0②): 380px 밀도 개선(크롬 압축)** — 필터바 2줄 wrap→**1줄 가로스크롤**(66→40px) + topbar 패딩·버튼·제목 압축(≤440 미디어쿼리). **실측(프리뷰, 헤드리스 아님)**: 크롬 41%→34%, 셀 49→55px, 칩 영역 14→20px, 가로 오버플로 없음. 참고: 코드리뷰의 '셀 40px'·헤드리스 캡처의 '토 열 잘림'은 실측(docW=vw=380)으로 **과장/캡처 아티팩트** 확인. nav+actions 1줄 merge는 '오늘' 버튼 희생이 필요해 비채택(2줄 유지).
- **feat(P0①): 멀티데이 기간 막대 연속 표시** — 기간 칩의 빈 mid/end 세그먼트가 콘텐츠 높이로 ~4px 붕괴해 '끊긴 회색 선'으로 보이던 것 → `.chip-range{height:19px;line-height:15px}` 고정 높이로 모든 세그먼트 균일화 → **연속 밴드**. 비겹침 기간은 `segSort`(기간 우선·seriesId)로 셀마다 같은 행에 정렬돼 셀 간 이어짐. **실측 캡처(헤드리스 Edge)로 확인**: 출장 9~13(초록)·감사 16~19(파랑) 끊김 없이 연속, 단일/시간 일정은 그 아래 행. (겹치는 부분 span의 lane 패킹은 드문 케이스라 미적용 — 필요 시 후속.)
- **tooling: 위젯 UI 실측 캡처 해결** — PrintWindow(PW_RENDERFULLCONTENT)가 WebView2(Chromium GPU/DirectComposition 표면)를 못 읽어 '검은 화면'이던 문제를, **헤드리스 Edge로 `task-calendar-prototype.html`을 실제 렌더해 `--screenshot`** 으로 우회. 재사용 스크립트 [tools/capture-widget.ps1](tools/capture-widget.ps1)(`-W -H -Out [-Demo]`). **핵심 함정: PowerShell 5.1 `Get-Content` 기본 디코딩이 CP949라 UTF-8 한글이 깨져 렌더 블랭크 → 반드시 `-Encoding UTF8` 읽기 + UTF8(no BOM) 쓰기.** `--virtual-time-budget`은 블랭크 유발하므로 미사용. 이제 코드가 아니라 실제 렌더로 UI/UX 평가/검증 가능(380px 위젯폭·1100px 넓게보기 둘 다 확인).
- **UI/UX 전문 리뷰 + 개선 1차** — 전체 리뷰([UIUX-리뷰-2026-06-17.md](docs/research/UIUX-리뷰-2026-06-17.md), 워크플로 wpqf6dcyk; 점수 Calendar UX 4 최저) + 케이스별 Before/After 프로토타입([개선안-프로토타입.html](docs/prototypes/개선안-프로토타입.html)). 사용자 선택분 중 **저위험 3건(③⑥⑪) 구현**:
  - **③ 시간 일정 칩 시각 표시** — 컨테이너 쿼리 숨김(좁은 셀서 미발화) 폐기 → `chipTimeShort`(정시 'N시'/그 외 H:MM) 축약 시각을 **좁은 셀에서도 항상** 표시(9시/4시 구분 복원).
  - **⑥ 시맨틱 토스트 + 되돌리기** — `toast(msg,kind,action)`: success(✓녹)/warn(⚠앰버)/error(✕적)/info + role(status/alert) + Undo 액션. IO 실패(저장/내보내기/가져오기/커밋) → error. 파괴 동작(기록·할 일 삭제, 전체 초기화)에 **[실행 취소]**(제거 객체/스냅샷 클로저 보관 후 복원).
  - **⑪ Git 호출 로딩 스피너** — ⏳ 정지 이모지 → CSS `.spin`(reduced-motion 정지), 일괄은 '과제 k/N' 진행률.
  - 검증: chipTimeShort·timed칩 표시·토스트 3변형/role/Undo발동·스피너 애니·콘솔 무에러. **미적용(사용자 선택했으나 L공수 → 후속)**: P0 멀티데이 막대·380px 밀도. 미선택: P1 칩대비/오늘선택/선택통일/모달, P2 나머지.
- **feat: 위젯 리사이즈 8방향 완성(상단 두 모서리 추가)** — 위 좌·우·하단+하단 모서리에 더해 좌상(nw)·우상(ne) 모서리 핸들 추가, 좌/우 가장자리를 top:14로 올려 상단 모서리와 연결. 호스트 `resizemove`는 `edge.Contains("n")`로 이미 상단 지원(C# 변경 없음). 우상단 `✕`는 중앙 클릭 유지(모서리 14px만 — Windows 타이틀바 옆 모서리 리사이즈와 동일). 검증: 7핸들 위치/커서·✕ 중앙 클릭 유지.
- **feat: 위젯 리사이즈를 좌·우·하단 가장자리 + 하단 두 모서리로 확장** — 기존엔 우하단 그립 1곳만 가능해 불편. WebView2가 창을 100% 덮어 네이티브 리사이즈 테두리가 안 먹으므로 HTML 핸들 방식 유지하되, 5방향(`.rsz-w/-e/-s/-sw/-se`) 핸들 추가(상단은 호스트바=타이틀바라 제외=일반 창 규범). 좌/우 핸들은 호스트바 아래(34px)부터라 버튼과 안 겹침. 제스처에 `edge` 방향 전달(`__gBegin`/`__gMove`), 호스트 `resizemove`가 edge별로 left/top/right/bottom을 계산(끄는 변만 이동, 반대편 고정, min 크기 보장). 핀(부착) 여부와 무관하게 리사이즈 허용. 검증: 프리뷰서 5핸들 위치·커서(ew/ns/nesw/nwse) 정상, 빌드 컴파일 OK. 실제 드래그 리사이즈는 위젯 전용.
- **fix: 좁은 셀에서 시간 일정 칩 제목 깨짐 → 적응형(점+제목, 넓으면 시각 추가)** — A안(시간=점+굵은 시각)을 `display:flex`로 만들며 제목이 flex 텍스트 노드라 말줄임(…) 없이 하드 클립돼 "글씨 깨짐". 게다가 63px 셀에선 점+시각(27px)이 공간을 다 먹어 제목이 0px로 사라짐. 수정: 제목을 `.ctitle`(flex:1·min-width:0·ellipsis) span으로 감싸 깨끗이 말줄임 + `.chips`에 `container-type:inline-size` 부여해 **셀이 좁으면 시각 숨기고(점+제목 우선) 넓을 때(≥120px)만 시각 표기**(시각은 항상 툴팁에). 검증: 63px=시간숨김·제목28px 보임·하드클립 없음·fitChips 측정 정상(135px), 146px=점+17:00+제목 전체.
- **feat: 작업일지 기간 일괄 불러오기(즉시 자동 등록)** — 작업일지 탭에 `📥 기간 일괄 불러오기` 버튼 추가(단건 `📥 이 날 커밋`은 세밀 편집용으로 유지). 모달(`#bulkGitModal`): 범위 프리셋(이번주/지난주/이번달/지난달/직접 from~to, `setBulkRange`) + 과제 범위(전체 git 과제/특정 `#bgCat`) → `[불러오기 & 등록]`(`runBulkGitFetch`). 동작: 과제별로 호스트 `gitlog`를 since/until **범위**로 조회(백엔드 이미 지원) → 커밋을 **날짜별로 분류** → (과제·날짜)마다 작업일지(source=git) 생성/갱신(같은 날·과제는 커밋 교체 = **중복 없음**) → `과제 N·M일·K커밋` 요약 토스트. 사용자 선택 = 즉시 자동 등록. 검증: 등록 알고리즘 재현(2일 신규2→재실행 갱신2·중복0), 프리셋 날짜 계산, 모달/입력/함수 존재, 콘솔 무에러. 실제 git 호출 경로는 위젯(HOST) 전용.
- **fix: 그리드 "+0개 더보기" / 작업일지 필터 제거** — (1) `fitChips`가 `.chips`(내용물로 줄어듦)의 높이를 재 1칩짜리도 '안 들어간다'고 오판→바닥값 3 적용→숨김 0인데 더보기 버튼이 붙던 문제: `.chips{flex:1}`로 셀 가용 높이를 채워 정확히 측정 + `hidden>0`일 때만 버튼 렌더. (2) 더보기 무반응은 위 +0 버그 증상 — 진짜 오버플로는 클릭 시 그날 선택→우측 패널 전체 표시(정상). (3) 좌측 필터바의 `🔧 작업일지` 칩 제거 — 작업일지는 우측 '작업일지' 탭(날짜별)으로 일원화돼 그리드 필터는 무의미(`filterSource` 항상 null → git 기록은 그리드에 안 뜸).
- **fix: 트레이 모드 작업표시줄/Alt+Tab 버튼 브랜드 아이콘** — `Window.Icon` 미설정이라 트레이 모드(일반 앱 창)에서 작업표시줄 버튼이 빈 아이콘이던 문제. 브랜드 그리기를 `BuildBrandBitmap(size)`로 공용화하고 `ApplyWindowIcon()`(생성자 호출)으로 `Window.Icon` 설정(WPF가 small/big HICON 적용). 트레이 NotifyIcon도 동일 비트맵 사용. 검증: `WM_GETICON` small/big 둘 다 ≠0.
- **fix: 우측 패널 할 일 변이가 그리드에 즉시 반영** — `#dpBody`의 할 일 액션(삭제·완료토글·별표·편집저장)이 `renderPanel()`만 호출하고 `renderGrid()`를 빠뜨려 캘린더 체크칩이 안 갱신되던 문제. 다섯 변이 경로에 `renderGrid()` 추가(커밋 `83f328b`).
- **일정/할 일 그리드 가시성 개선** (UI/UX 평가 루프 wq04j4a32 기반, 케이스별 프로토타입 `가시성-개선-프로토타입.html`로 사용자 확인 후 구현). `task-calendar-prototype.html` 5케이스:
  - **A. 시간 vs 종일 구분** — 단일일 시간 일정 = 선행 색점(`.cdot`)+굵은 시각+투명 본체(`.chip-timed`), 종일 = 채운 색막대. (기간/반복/작업일지는 기존 막대 유지)
  - **B. 좁은 셀 가독성** — 칩 줄높이 1.25→1.35(`--lh-tight`, 한글 받침 안전).
  - **C. 칩 캡 동적화** — 셀당 고정 3개 → 셀 높이 기반 `fitChips()`(렌더 최대 12 → 들어갈 만큼 표시+나머지 `+N개 더보기`, **최소 3 보장**으로 좁은 셀 회귀 방지, resize 시 rAF 재계산). 380px=3칩 / 넓은 화면=4+칩.
  - **D. 주말/오늘/숫자** — 오늘 = 옅은 배경+얇은 링(꽉 찬 파랑 채움 폐기, 선택과 충돌 완화), 주말 컬럼 옅은 틴트(`.wknd-sun/.wknd-sat`), body `tabular-nums`, 주말색 AA(`--sun #c43a3f`/`--sat #4b62a0`).
  - **E. 파랑 단일화** — hover wash(`title-btn`/`dp-tab`/`nd-tab`/`more`)를 `--accent-soft`→중립 `--hover-bg`. 파랑은 primary 액션·선택·활성탭 전용.
  - 토큰 추가: `--lh-tight/--lh-body`, `--hover-bg`. 안정 베이스(렌더러·우측탭·보고서·드래그) 보존. 프리뷰 전수검증(콘솔 무에러). 평가 기준선: Calendar UX 6·접근성 5·Visual 7 → 가시성 항목 개선. 미착수 P0: 그리드 키보드 내비·본문 대비 AA(--muted-2)·다크모드·모달 포커스트랩(별도 트랙).

### 2026-06-16
- **인계 문서화** — README/SPEC/DEPLOY/ISSUES 최신화 + 본 CHANGELOG 신설(6/12 이후 문서 정체 해소).
- **창 모드 = 트레이 토글로 전환** — 트레이 ON이면 일반 앱 창(`WS_EX_APPWINDOW`+`ShowInTaskbar`, 최하위 강제 해제) → **작업표시줄/Alt+Tab 노출**, OFF면 기존 바탕화면 위젯. 조사 보고서(`창모드-조사-보고서.md`)로 "바탕화면 상주(항상 아래) ↔ Alt+Tab 호출은 상호 배타" 규명, 사용자 옵션 A(현행 결합) 선택. 메뉴 라벨 "트레이 아이콘 사용 (작업표시줄·Alt+Tab에 표시, 닫기→트레이)".
- **커밋 버튼 → 작업일지 탭** 이동 + **할일/일정 색-독립 구분** — todo 고정 초록 제거, 할 일 칩을 HOLLOW(투명+외곽선+선행 원형 링), 완료=링 채움+취소선+흐림. 같은 과제색이어도 채움/모양으로 구분(색맹 안전). 상용앱(Google·Apple·Notion·TickTick) 패턴.
- **우측 패널 3탭 모두 선택 날짜 종속 + 탭 유지** — 일정 상세/할 일/작업일지가 모두 `selectedDate`를 따르고, 날짜 클릭 시 탭 강제전환 안 함.
- **할 일 그리드 칩 + 기간(endDate) + 등록 일원화** — 기한 있는 할 일을 캘린더 칩으로(단일/기간 세그먼트), 인라인 추가 제거하고 quick-create로 일원화, 일정·할일 모두 기간 지원, 중요=할일 전용.
- **Google식 한 줄 빠른 캡처(quick-create)** — 모든 인간 생성 진입점을 경량 `#quickAdd`(일정/할일 토글+제목+날짜+과제, 옵션 더보기)로 통합. 16필드 entryModal은 편집 전용으로 강등. (근거: `근본원인-진단-등록흐름.md`)

### 2026-06-15
- **우측 패널 탭 뷰어** — `🗂 작업` 버튼/드로어 제거, `.day-panel`을 `[일정 상세 | 할 일 | 작업일지]` 세그먼트 탭으로 승격(+`📋 보고서` 액션). 380px에선 하단 시트. (근거: `UX-RESEARCH-우측뷰어탭.md`)
- **노트 IA 재설계 + TODO 고도화** — 평면 나열 폐기→마감축 구조화, ★중요 토글·"중요만" 필터·완료 섹션. todo 스키마 확장(due/prio/completedAt).
- **UI 정리(declutter)** — 상단 툴바 6→4 버튼(⋯ 오버플로 통합), 월 타이틀 강조, AA 대비, 선택 링.

### 2026-06-12
- **기간 + 반복 일정** — entry에 `endDate`·`recur{freq,interval,until,count}`·`recurExcept[]`. `expandOccurrences`로 그리드(세그먼트 칩)·패널·보고서 전개. 매월 31일 없는 달 건너뜀.
- **Git 커밋 → 작업일지 연동** — 과제별 `gitRepo` + 전역 `gitAuthor`로 `git log --author=나` 실행 → `source="git"` 기록(구조화 `commits[]`). **보고서 뷰**(기간 프리셋→과제별/날짜별 Markdown 초안→복사/저장).
- **트레이 + 포커스 모드("넓게 보기")** 도입. 더블클릭 버그·UI 스트레스 수정. (자세히는 `SPEC.md` §6~7)
- 바탕화면 배치 방식을 Progman reparent → **톱레벨 최하위(HWND_BOTTOM)** 도구창으로 변경(reparent 시 WebView2 흰 화면 회피).

### 2026-06-11
- 초기 구현 — 단일 HTML 프로토타입(과제/월그리드/기록/검색/과제별 모아보기/XML 내보내기·가져오기) + 자체 검증 루프(L1~L5) 통과. WPF+WebView2 위젯 셸. (`SPEC.md` §1~6)

---

## 🚧 미결 / 남은 일

- **[운영 이슈, 미결] 자동시작 경로 불일치** (`ISSUES.md` #1) — HKCU\Run이 옛 빌드 경로(`widget\bin\Release\...`)를 가리켜 로그인 시 옛 빌드가 단일인스턴스 뮤텍스를 선점 → 새 exe가 조용히 종료("계속 잠김"으로 체감). 근본원인 규명됨, **사용자가 수정 보류**. 조치: 자동시작 값을 배포 exe 경로로 교체(또는 ⚙에서 자동시작 껐다 켜기).
- **[창 모드, 선택지 보류] 옵션 B/C/D** (`창모드-조사-보고서.md`) — 사용자는 옵션 A(트레이 토글에 결합) 선택. 추후 원하면: B(작업표시줄표시/트레이숨김/Z순서/트레이아이콘 독립 토글), C(Rainmeter식 Z순서 항상위/일반/항상아래), D(전역 핫키 소환).
- **[로드맵]** 주간/일간 타임라인 뷰, 데스크톱 알림, 음력 명절(설·추석), 회차별 반복 편집(현재는 건너뛰기만), HTML 표 클립보드 복사(HWP/그룹웨어), 미완료 할 일 롤오버.
- **[보류 백로그]** 메일 탭(.eml 가져오기), 다크모드(인라인 색 → tint() CSS 변수화 선행 필요).

---

## ⚠️ 알아두면 좋은 함정 (재발 방지)

- 빌드 전 **두 프로세스명 모두 kill**(위 런북).
- HTML 변경은 **재빌드해야** 위젯 반영(EmbeddedResource).
- WPF 창을 Progman 자식으로 reparent하면 **WebView2 흰 화면** → 절대 복귀 금지(톱레벨 최하위 유지).
- 모든 텍스트 Enter 핸들러에 **IME 가드**(`ev.isComposing || ev.keyCode===229`) 필수(한글 조합 중 오발동 방지).
- 트레이 ON(일반 창)에서 **Win+D는 위젯도 최소화**되고 바탕화면 상주는 안 함(상호 배타 — `창모드-조사-보고서.md`).
- 프리뷰 **스크린샷은 이 환경에서 타임아웃** → `preview_eval`/`snapshot`/`inspect`로 검증.
