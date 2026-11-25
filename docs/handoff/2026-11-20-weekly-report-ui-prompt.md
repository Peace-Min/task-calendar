## Goal
작업 위치는 git 워크트리 `C:\Users\CEO\Desktop\console\task-calendar-db\.claude\worktrees\weekly-blocks`(브랜치 `feat/weekly-blocks-1118`)다. 사내 일정, 근태 앱(HTML 한 파일 `task-calendar-prototype.html` 을 WPF WebView2 위젯이 띄움)의 **근태 주간 보고**에 두 가지를 넣으려 한다.
- 14번: 과제별 입력 폼
- 15번: 지난주 차주계획을 이번 주 진행사항, 미처리사항, 차주계획 중 골라 넣기

화면 큰 틀은 정해졌다. 15번의 "지난주 차주계획을 보여 주고 가져오는 UI"가 열 번 넘게 반려돼 막혀 있다. 이 막힘을 풀 해결안이 필요하다.

## Problem
먼저 레포의 `docs/handoff/2026-11-20-weekly-report-ui.md` 를 처음부터 끝까지 읽는다. 현 상황, 요구, 반려 이력, 원칙이 모두 그 한 문서에 있다. 핵심만 옮기면 이렇다.
- 화면은 세 칸이다(근태 창 1200x860).
  - 왼쪽: 과제 목록
  - 가운데: 고른 과제 하나의 편집 칸(진행사항, 미처리사항, 차주계획, 시간)
  - 오른쪽: 인트라넷 모양 미리보기. **늘 고정**이다.
- 지난주 차주계획은 과제 하나에 **40줄 넘게** 쓰는 사람이 있다. 형식은 별표 머리, `> 역할 : 사람`, `[과제명](~기한)`, `◈ 구분`, `- 항목(상태, 담당)`, `; 세부`, `=> 결과` 다. 넣기 전에 그 글을 다 읽을 수 있어야 하고, **고른 과제의 것만** 보여야 한다.
- 반려된 것과 사용자 말 요지(인계 문서 5절 표에 전부 있다)
  - 작은 팝업이나 옆 하위 창: "엄청 길게 쓴 사람은?"
  - 메뉴 아래로 펼쳐지는 하위 항목, 넣은 뒤 아래에 뜨는 단추: "개불편"
  - 긴 설명조 문구: "AI 슬롭 그 자체"
  - 오른쪽 미리보기 자리가 잠깐 지난주 보기로 바뀌는 안: "고정된 미리보기에 잠깐 나왔다 사라지면 알아차리기 힘듦"
  - 가운데를 위아래로 나눠 위에 지난주 전체를 두는 안: "별로"(까닭은 듣지 못함)
- 사용자 반응을 기다리는 마지막 시안은 `docs/prototypes/weekly-ref-cr.html` 의 C(편집 칸 아래 덩어리 목록)와 R(위에서 덩어리마다 갈 곳 고르기)이다.

## What I already tried
- 시안 열 개쯤(`docs/prototypes/weekly-blocks*.html`, `weekly-import*.html`, `weekly-ref-b.html`, `weekly-ref-cr.html`)
- 상용 앱 조사 세 번(`docs/FEEDBACK-1118-WEEKLY.md` 6, 7절, 인계 문서 6절)
- 실패 원인(인계 문서 9절)
  - 지적마다 그 자리만 고쳤다.
  - 예시 글이 짧았다.
  - 앞에서 정한 것이 빠졌다.
  - 비교안이 너무 많았다.

## Relevant code
앱 코드는 아직 고치지 않았다. 지금 주간 보고 구조는 `docs/FEEDBACK-1118-WEEKLY.md` 1절 표에 함수와 줄 번호가 있다(`#awEd`, `awCompose`, `awAutoImport`, `awImpPlan`, `awPvRender`, `awSubmit`, `ReportDb.SaveWeeklyAsync`). 일간 보고의 블록 UI(`atBlocksRender`, `atPin*`)를 재사용할 수 있다. 필요한 곳만 `task-calendar-prototype.html` 에서 찾아 읽는다.

## Environment & constraints
- 화면 원칙(인계 문서 8절, 전체는 `docs/UI-FEEDBACK-ATTENDANCE.md`)
  - 설명 문장, 안내 띠, 확인 창, 흐린 안내 글(placeholder) 금지
  - 누를 때 자리 밀림, 반짝임, 자동 스크롤 금지
  - 미리보기 자리 고정
  - 단추 이름은 짧게
  - 인트라넷 모양 우선, 마우스 우선
- 한국어 문장부호: 엠 대시, en 대시, 띄어 쓴 가운데 점, 낫표 금지
- 실제 사람, 과제, 조직 이름 금지(가짜 이름만)
- 커밋, 푸시, 브랜치 변경, 빌드와 배포 스크립트, DB 접속 금지
- 앱 코드(`task-calendar-prototype.html`, `widget/*.cs`)는 해결안이 확정되기 전에는 고치지 않는다.
- 새 시안은 `docs/prototypes/` 에 독립 HTML 로 만든다. 브라우저로 바로 열리고 1200x860 창을 흉내 낸다. 예시 글은 `weekly-ref-cr.html` 의 `LONG`(40줄 넘는 가짜 예시)을 그대로 쓴다.
- 이미 정해진 것(인계 문서 3절)은 바꾸지 않는다: 세 칸 배치, 머리 글 기억, 회의내용 한 칸, 넣을 곳 셋 등.
- 상대 쪽 확인 사항: 이 레포 안에서 웹 검색 도구를 쓸 수 있는지는 환경마다 다르다. 못 쓰면 조사는 인계 문서 6절 결과로 대신한다.

## Ask
아래 두 가지를 한국어로 내놓아 달라.
1. **15번 해결안 하나**
   - 지금까지 반려된 안과 무엇이 다르고, 그 반려 까닭을 어떻게 피하는지를 표로 대조한다.
   - 요구 1~8(인계 문서 4절)을 하나씩 어떻게 만족하는지 적는다.
2. **그 안의 시안 한 파일**: `docs/prototypes/weekly-ref-next.html`
   - 이미 정해진 것을 모두 담는다.
   - 실제로 클릭, 넣기, 되돌리기가 동작해야 한다.
   - 비교안은 최대 하나까지만 같은 파일에 토글로 둔다.

## How to answer (the implementer is a weak offline model)
Your answer will be applied by a WEAK local LLM with no internet, not by me directly. So:
- Open with ONE recommended approach -- decide for me; do not just list options. If you compare
  alternatives, pick a winner and give the reason in one line.
- Then give a numbered plan of SMALL, independently-applyable steps. For each step: the exact
  `file:line` to touch, the precise code to add or replace (a COMPLETE snippet -- never "adjust X"
  or "handle the case"), and a one-line check that it worked.
- Be EXPLICIT over clever: spell out exact names, values, and conditions. Avoid any step that needs
  judgment a weak offline model cannot make.
- Assume an OFFLINE / air-gapped environment: no internet, no new packages or tools, and stay within
  the language / framework / library versions stated above.

