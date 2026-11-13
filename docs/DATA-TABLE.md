# 공용 표(dtCreate) 기획

상태: 기획 확정(2026-11-13, 사용자 지시 "별도 워크트리 생성 후 기획 개발 QA Wiki 진행"). 브랜치 `feat/data-table`(워크트리 `.claude/worktrees/data-table`, bf013a6 에서 갈라짐).
조사와 설계 근거: [DATA-TABLE-RESEARCH.md](DATA-TABLE-RESEARCH.md). 시안: `docs/prototypes/data-table.html`(3판), `docs/prototypes/data-table-before-after.html`.

## 1. 이번 판 범위

| 단계 | 내용 | 대상 |
|---|---|---|
| 1 | 코드표 폭 재기 `dtFitWidth` + 상태 점 색 규칙 | 상태, 구분 칸이 있는 4곳(T1 과제 추가, T2 보기 모드, T3 공식 과제 관리, T4 연결 과제 고르기의 구분 표) |
| 2 | 공용 표 `dtCreate` 본체 + 과제 추가 창 이전 | T1 |
| 3 | 보기 모드, 공식 과제로 연결 이전 | T2, T5 |

미룸: **T3 공식 과제 관리의 전체 이전.** 좁을 때 두 줄 카드를 유지할지(연구 문서 열린 질문 6)를 사용자가 정한 뒤 한다. 이번 판에서 T3 은 1단계의 잘림 고침과 상태 점 색만 받는다.

옮기지 않는 곳은 연구 문서 5.2절 그대로(내 과제, 주간보고 목록, 한 줄 목록들, 달력, 미리 보기).

## 2. 결정(열린 질문의 추천값으로 확정)

| # | 결정 |
|---|---|
| D1 | 폭은 측정 방식 하나(WebView2 판 무관). 숨은 측정 칸에서 코드표 이름 전부 + 거르기 전 전체 줄 + 머리 글자 + 견본을 잰다. 창이 보인 뒤 잰다 |
| D2 | 내용 폭 열 최대 160px, 넘으면 말줄임과 title |
| D3 | 상태 점 색: 진행(STATUS_ACTIVE) 초록, 종료(STATUS_ENDED) 연회색 고정, 상태 없음은 속이 빈 회색 점, 나머지 상태는 코드표 순서(`offStatuses` 순)대로 주황, 파랑, 보라를 돌린다. DB 변경 없음. 앱 전체의 상태 점(`.off-st`, `.off-dot`)이 같은 규칙 |
| D4 | 두 열 사이 경계 끌기(양옆 두 열만 바뀜, 두 번 클릭 되돌림), **기억하지 않음**(창을 열 때마다 기본 폭). 끌 수 있는 경계에 늘 보이는 머리 구분선(밝게 #a3aabb 계열, 어둡게 한 단계 낮게), 끄는 동안 표 높이 안내선. 680px 미만은 기본 폭만, 구분선은 남기고 잡는 자리만 끔 |
| D5 | 최소 폭: 글자 열 max(머리 글자 + 16, 64px)(내용이 더 짧으면 내용 폭), 점만 남길 수 있는 상태 열은 점 폭(내용 폭 아래면 점만), 흡수 열 120px |
| D6 | 본문 세로선은 기본 끔(이번 판의 표는 모두 끔) |
| D7 | 정렬: 머리 단추(`sortHeadHtml` 모양), 한 열, 기본 → 처음 방향 → 반대 → 기본. 글자 열은 오름부터, 날짜와 최근 활동은 내림부터(`sortNext(cur, first)`). 상태, 구분은 코드표 순서. 묶음이 있으면 묶음 안에서만(보기 모드 "최근 활동"은 지금처럼 정렬 중 묶음을 푼다). 기억하지 않음 |
| D8 | T1 은 통상명칭, 계약명, 발주처, 상태, 계약기간 머리 정렬을 새로 연다. T2 는 지금 "최근 활동"에 더해 통상명칭, 발주처, 상태. T5 는 정렬 없음 |
| D9 | 찾기와 거르기는 지금 칸 그대로, 줄의 `hidden` 만 바꾼다(열 폭, 펼친 줄, 포커스 유지). 찾은 글자 강조 없음 |
| D10 | 모양은 지금 표를 따른다: 칸 글자 `--fs-meta`, 머리 `--fs-micro`, 통상명칭 두 줄 맞춤(`catFitNames`), 펼침 줄(`.ca-x`), `.have` 흐린 줄, 680/360 두 경계, 낮은 화면 규칙. 새로 보이는 것은 끌 수 있는 경계 구분선, 정렬 머리, 동작 칸 앞 8px |
| D11 | 키보드는 지금 그대로(줄 Enter/Space 펼침, 찾기 칸 ↓ 첫 줄). 경계 끌기는 마우스만 |
| D12 | 기존 클래스(`.ca-grid`, `.ca-r`, `.ca-g`, `.ca-h`, `.ca-c-*`, `.rl-row` 등)는 줄과 칸에 함께 붙여 둔다(시험, 실DB 루프의 DOM 질의 유지) |

## 3. 공용 표 API(앱)

연구 문서 4.2절 + 3판 시안 + 비교 시안에서 더한 옵션. 앱에 넣을 때의 확정 목록:

- 표: `root, label, rows(), id(r), find, match(r), group{ of, head, flat }, detail(r)`(펼침 줄 html, 펼친 id 는 호출 쪽 집합), `rowClass(r)`, `rowAttrs(r)`, `order`, `open(id)`, `empty`, `minHeight`, `vlines`, `onCount`, `afterRender(root)`(catFitNames 같은 뒤처리).
- 열: `key, label, w('NNpx' | {fr} | 'fit'), grow, resize, sep, end, cell(r), text(r), sort, sortFirst, sortLast(r), find, narrow('hide' | 'text'), tiny('hide'), fit{ values(), html(v), sample, max }, cls`(칸에 붙일 기존 클래스).
- 돌려줌: `render(), refilter(), update(id), remeasure(), reset(), setVlines(b), state`.
- 공용 함수: `dtFitWidth(root, items)`(1단계부터. 같은 글꼴 측정 칸에서 html 묶음의 가장 넓은 폭), `sortNext(cur, first)`(기존 함수에 둘째 인자, 없으면 지금 동작).

## 4. 시험과 QA

- 새 단위 시험 `tests/data-table.test.mjs`: 연구 문서 4.9절 목록 + 1단계(`dtFitWidth`, 상태 점 색 규칙).
- 고칠 기존 시험: 열 폭 문자열을 고정한 `task-add`, `pc-watch-7`, `admin-hub-3` 등. 무엇을 고쳤는지 단계 보고에 적는다.
- 개발 중에는 관련 시험만, 전체 strict 는 끝에 한 번(exit 0).
- 실제 Chromium 확인: 찾기 전후, 0건, 긴 상태 추가 뒤 열 폭(같거나 넓어짐), 경계 끌기, 좁은 창, 밝고 어두운 테마.
- 실DB 루프: loop-ui-visual(V10 목록), loop-category-order, loop-default-tasks, loop-admin-hub(T3, T4 잘림 고침 확인).

## 5. 위키

`docs/wiki/내-과제와-과제-추가.md`(열 폭, 정렬, 경계 끌기), `docs/wiki/공식-과제-순서와-거르기.md`(상태 점 색), 필요하면 새 쪽 `docs/wiki/목록-표.md`. 설명 문구를 화면에 더하지 않는 대신 위키에 적는다.

## 6. 결과

(QA 뒤 채움)
