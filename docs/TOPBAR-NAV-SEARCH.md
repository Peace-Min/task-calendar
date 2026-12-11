# 날짜 이동 줄을 상단바로(개인, 과제 공유), 과제 탭 검색

상태: 구현(2026-11-18, 브랜치 feat/data-table, 다음 판). 처음 초안은 다른 에이전트가 썼고, 같은 날 사용자 최종 결정으로 범위와 구조가 바뀌었다(아래 1절, 바뀐 결정은 1.3 표). 2절의 줄 번호는 바꾸기 전 a457b50(feat/db-app) 기준이다. DB 구조, 색인, 권한, 배포 SQL 은 그대로다(구조 22).

## 1. 결정 요약(최종, 2026-11-18 사용자 확정)

### 1.1 이동 줄

- D1. **범위는 과제 탭만이다.** 근태 탭은 바꾸지 않는다. 근태의 일간, 주간, 월간은 근태 안의 서로 다른 기능이라, 같은 화면의 보기 방식인 월간/주간과 성격이 다르다(사용자 판단). 근태 탭은 지금처럼 상단바 이동 줄과 검색을 숨기고 자기 화면 안 줄을 쓴다.
- D2. **맨 위 이동 줄은 개인 탭과 과제 탭이 하나를 공유한다(코드로 공통).** 상단바의 기존 `.nav`(#btnPrev, #btnToday, #btnNext, #btnTitle 과 #jumpMonth, #calViewSeg 의 월간/주간) DOM 그대로를 과제 탭에서도 보인다. 옮기거나 복제하지 않는다. 사용자 요구: 두 탭의 상단 위치와 마진은 1px 오차도 없이 같아야 하고, 그러려면 상단 레이아웃을 코드로 묶어야 한다.
- D3. 단추와 키는 지금 탭의 달력으로 보낸다. 디스패치는 한 곳(`navPrev`, `navNext`, `navToday`, `navSetView`, `navKey`, `navJumpValue`, `navJumpTo`)이 `PCAL.tab` 을 보고 가른다. 개인이면 예전 그대로(stepCal, goToday, setCalView), 과제 탭이면 과제 달력(pcMove, pcToday, pcSetView, PCAL.anchor).
- D4. 제목 글자(#btnTitle)와 [월간 | 주간] 눌림(aria-pressed), ◀ ▶ 의 이름과 title 은 지금 탭의 상태를 보인다(`navSync`, 개인은 renderGrid, 과제는 pcRender 가 부른다). 두 탭의 제목 규칙은 이미 같다("YYYY년 M월", 주간은 그 주 월요일이 든 달). 제목 최소 폭 재기(fitCalTitle)도 칸이 하나라 하나다.
- D5. 개인 탭 전용인 [보기](#filterbar)는 과제 탭에서 **자리를 남기고 감춘다**(visibility:hidden). 다른 사람 일정(#btnPeerPick)은 개인 탭과 따로인 기능이라 과제 탭에서도 보이고 누를 수 있다(2026-11-18 사용자). display 로 빼면 이동 줄이나 단추 줄의 폭이 달라져, 줄이 꺾이는 폭에서 상단바 높이가 탭마다 달라진다. #filterbar 는 이동 줄 맨 끝이라 앞 요소 x 좌표는 어느 쪽이든 같다. [검색](#btnSearch)은 과제 탭에서도 보인다.
- D6. 과제 화면 안의 이동 줄(.pc-bar2 의 ◀ 오늘 ▶, 연월, 월간/주간)은 없앤다. 남는 것(메모 첫 줄 표시, 확인 시각, 새로고침)은 .pc-bar1 의 [최근 변경], [+ 일정 등록] 앞으로 옮겨 한 줄이다. 달력이 한 줄만큼 커진다.
- D7. 키보드: 개인과 과제 탭의 단축키 동작은 그대로다(←, →, PageUp, PageDown, Home). 과제 탭의 `pcKeyNav` 와 개인 탭 모두 `navKey` 를 거친다. 좁은 폭 상단바 접힘 규칙(⋯ 메뉴 mm-fold-*)도 두 탭이 같다(과제 탭에서 숨기던 검색 접기와 보고서 자리 규칙을 걷었다. 다른 사람 일정 접기도 과제 탭에서 보인다).
- D8. 열람 창(PEER), 근태 창, 관리 창 동작은 그대로다(탭이 없어 늘 개인이다).

### 1.2 과제 탭 검색

- D9. 과제 탭에서 [검색](좁은 폭이면 ⋯ 의 검색)을 누르면 기존 #searchModal 을 과제 모드로 연다. 제목 "과제 일정 검색", 개인용 탭 줄(키워드 검색, 과제별 모아보기)은 숨긴다.
- D10. **입력 줄: 왼쪽에 과제 고르기 칸(select, #sProjSelect), 오른쪽에 키워드 칸.** 고르기 칸 기본값은 "달력에 보이는 과제 전체 (n)"(pcVisible()), 그 아래 optgroup 내 과제, 관심 과제. 왼쪽 목록의 과제는 체크 여부와 관계없이 고를 수 있다(숨겨져 읽을 수 없는 관심 과제만 뺀다). 키워드 placeholder "찾을 말을 입력하세요 (제목, 장소, 메모)".
- D11. 찾는 것: 과제 DB 공유 일정만(개인 일정 제외), **기간 제한 없음**(DB 전부), 제목, 장소, 메모, 대소문자 무시, 지운 일정 제외. 키워드가 비고 과제 하나를 골랐으면 그 과제 일정 전부. 키워드도 비고 "전체" 면 안내만(묻지 않음).
- D12. 결과는 개인 검색과 같은 모양(날짜별 묶음 최신이 위, .s-row, mark 강조, 둘째 줄 과제명, 시간, 장소, 메모 조각). 반복 일정은 한 줄로 "매주 반복, M월 D일부터" 표, 묶는 날짜와 누를 때 갈 날짜는 오늘 이후 첫 회차(예외일 제외, 시작일이 미래면 시작일). 상한 200건, 넘치면 요약 줄에 알린다.
- D13. 결과를 누르면 창을 닫고 과제 달력을 그 날짜로(월간은 그 달, 주간은 그 주) 옮겨 범위를 읽은 뒤 그 일정의 상세 창(반복이면 그 회차). 고르기 칸으로 고른 과제가 달력에서 꺼져 있었으면 켠다(켜지 않으면 범위 읽기가 그 과제를 읽지 않아 상세 창을 열 수 없다).
- D14. 입력 300ms 쉬고 보내기, 늦게 온 옛 회신 버리기(세대 번호 PCS.gen), 오프라인과 버전 관문과 브라우저(HOST 없음)와 과제 0개 안내. 개인 모드와 과제 모드는 찾을 말을 따로 기억한다.
- D15. 호스트 새 명령 `projectCalendarSearch`: 요청 {projectUids, q, limit?}, 회신 {ok, data: {projects, events, excluded, truncated, q, limit}}. 읽기 판정은 projectCalendarLoad 와 같은 ReadableProjectsAsync 를 다시 부른다. SELECT 만, 과제 IN 과 찾을 말과 상한은 매개변수, LIKE 는 ESCAPE '!', 반복 먼저 최신순과 상한. DB 구조, 색인, 권한 변경 없음(배포 이관 SQL 없음). 메인 창 전용(따로 뜬 창 허용 목록 밖).

### 1.3 초안에서 바뀐 결정

| 초안 | 최종 |
|---|---|
| D1 세 탭(개인, 과제, 근태) 모두 상단바로 | **과제 탭만.** 근태 탭은 그대로(초안 D4, D5, #atNav, 3.3 은 버림) |
| D2 탭별 슬롯(#calNav, #pcNav, #atNav), 개인 .nav 를 다시 그리지 않음 | **슬롯 없음. 개인 `.nav` DOM 하나를 두 탭이 공유**하고 nav* 함수가 탭으로 가른다 |
| D3 과제 제목은 누르는 동작 없는 글자 칸 | 공유 #btnTitle 이라 과제 탭에서도 누르면 연월 바로 이동(과제 달력) |
| D9 근태 탭에서는 검색 숨김(그대로) | 같음. 2026-11-26 F15 에서 뒤집음: 근태 탭도 검색을 보이고 근태 보고 검색으로 연다(14절) |
| D11 대상은 달력에 보이는 과제(pcVisible) 고정 | **왼쪽에 과제 고르기 칸.** 기본값이 달력에 보이는 과제 전체, 하나를 고르면 체크와 무관하게 그 과제 |
| D12 찾는 칸 제목, 장소, 메모 | 같음. 빈 말과 과제 하나면 그 과제 전부(새) |
| 4.1 검색 창을 닫으면 개인 모양으로 되돌림 | 열 때마다 모드에 맞춰 모양을 다시 정한다(srchShape). 결과는 같다 |
| Q1 근태 상단바 순서 | 근태 제외로 질문 없음 |

## 2. 바꾸기 전 구조(a457b50)

근태 관련 줄(2.3)은 참고로만 남긴다. 이번에 바꾸지 않았다.

### 2.1 상단바와 탭

| 무엇 | 자리 |
|---|---|
| 상단바 `header.topbar`: 로고, `.nav`, `.spacer`, `.actions` | html 3255~3343 |
| 개인 이동 줄 `.nav`: `#btnPrev` `#btnToday` `#btnNext`, 제목 `#btnTitle`(누르면 `#jumpMonth`), `#calViewSeg`(월간, 주간), 보기 단추 `#filterbar` | 3260~3271 |
| `#btnSearch`(title "검색 (제목, 메모, 과제)") | 3274 |
| ⋯ 메뉴의 접기 자리 `.mm-fold-rp`, `.mm-fold-pk`(다른 사람 일정), `.mm-fold`(`#btnSearchFold` 등 넷) | 3306~3320 |
| 탭 줄 `#pcTabs`(개인, 과제, 근태). 장애 띠가 이 줄 아래에 들어간다 | 3346~3350 |
| 과제 탭에서 숨김: 개인 달력, 패널, `.topbar .nav`, `#btnSearch`, `#btnPeerPick`, 접기 셋 | CSS 2500~2502 |
| 근태 탭에서 숨김: 위와 같은 목록 | CSS 2776~2778 |
| 상단바 기본 모양, `header.topbar .nav{flex-wrap:wrap}` | CSS 150~176 |
| 좁은 폭: ≤440 보조 넷 접기, ≤549 다른 사람 일정 접기, ≤320 접기, ≤440 상단바 두 줄(이동 줄 한 줄, 단추 한 줄), 441~660 라벨 접기 | CSS 2203~2245 |
| 열람 프레임: 상단바 단추를 다 숨기고 `#btnSearch` 만 살림 | CSS 1670~1677 |

### 2.2 과제 탭

- `pcBarHtml(narrow)`(25903~25935)가 두 줄을 만든다.
  - `.pc-bar1`: 제목 "전체 과제"와 "n개 과제 표시"(좁은 폭은 과제 목록 단추 `#pcScope`), [최근 변경] `#pcChanges`, [+ 일정 등록] `#pcNew`.
  - `.pc-bar2`: `.nav`(◀ 오늘 ▶, 연월 `.pc-range`), [월간 | 주간], 빈칸, [메모 첫 줄 표시], 확인 시각 `#pcChecked`, [새로고침] `#pcRefresh`.
- `pcRender`(25777~25825)가 그릴 때마다 두 줄을 지우고 `#pcBody` 앞에 다시 넣는다. 포커스는 `data-fk` 로 되돌린다(`pcRestoreFocus`, `#pcView` 안만 찾는다). 제목 최소 폭은 `fitTitleMinWidth`(25817), 글꼴이 바뀌면 `fitTitlesAgain`(11893)이 `.pc-range` 를 다시 잰다.
- 누름은 `#pcView` 의 `pcOnViewClick`(27136~)이 `data-act` 로 받는다(`prev`, `next`, `today`, `view`, `refresh`, `changes`, `new`). 이동은 `pcMove`(27118), `pcToday`(27123).
- 좁은 폭 판정은 `pcNarrow()`(≤760px, 25620).

### 2.3 근태 탭

- 일간 달력: `atRenderMonth`(22258~)가 `#atMonth` 맨 위에 `.at-bar` 를 그린다: `atKindSeg()`, `.nav`(◀ 오늘 ▶, `.at-range`), 빈칸, `#atMonSum`(이 달 앱으로 보고 n일, 초과 합계). 누름은 `data-atact`(23381 부근).
- 주간 목록: `awListRender`(23708~)가 한 번만 머리를 만든다: `atKindSeg()`(근태 창이면 없음), "주간보고", 건수, [작성], 그 아래 `#awFilter`(기간 종류, 날짜 둘, 찾기).
- 월간: `#asBar`(3397)에 `atSumShow`(23590)가 `atKindSeg()` 만 넣는다. 그 아래 `#asTop`(실적 기간 단추, 출처, 읽어 오기)과 결과.
- 종류 칸: `atKindSeg`(23596), `atKindSet`(23600, 편집 화면에서는 바꾸지 않는다). 화면 전환은 `atSyncScreen`(23241).
- 단축키: 전역 keydown(21602~21609)이 과제 탭이면 `pcKeyNav`(27125), 근태 탭이면 `atKeyNav`(22252, 일간 달력에서만), 개인이면 `stepCal`, `goToday`. 창이 떠 있거나 입력 칸이면 걸리지 않는다.

### 2.4 검색

- 창 `#searchModal`(4141~4158): 탭 줄 `#sTabs`(키워드 검색, 과제별 모아보기), `#sInput`, `#sCatSelect`, `#sSummary`, `#sResults`.
- `openSearch`(17517), `setSearchMode`(17505), `runSearch`(17567)는 `state.entries`(개인 일정)만 브라우저 안에서 거른다. 줄은 `sRowHtml`, 날짜 묶음은 `groupByDateHtml`, 강조 `hl`, 메모 조각 `memoSnippet`.
- 입력 180ms 쉼, 결과 누름은 `goto(ds, id)`(13071, 창 닫고 거르기 풀고 날짜 고르고 카드 강조). 배선 21526~21534. 버튼 배선 20785.

### 2.5 과제 일정 데이터

- 표 `cal_project_event`(schema-calendar.sql 1747~1779): 글 칸은 `title` VARCHAR(200), `location` VARCHAR(200), `memo` TEXT(앱 상한 8,000자), `created_by_name`, `updated_by_name`. 반복 `recur_freq`(weekly, monthly, NULL), 소프트 삭제 `is_deleted`. 색인은 `ix_cal_project_event_range (project_id, is_deleted, start_date, end_date)` 와 `ix_cal_project_event_updated`. 문자 규칙 `utf8mb4_0900_ai_ci`(대소문자, 악센트 무시).
- 예외일 `cal_project_event_except (event_id, except_date)`(1793~).
- 앱 계정 권한: `cal_project_event` SELECT, INSERT, UPDATE, 예외 표 SELECT, INSERT, DELETE(server-app-account.sql 28~29, grants-calendar.sql 196, 201). 검색은 SELECT 만 쓰므로 권한 추가 없음.
- 호스트 `ProjectCalendarDb.cs`: 명령 목록 `Commands`(78~85), 분기 `HandleAsync`(204~), 읽기 판정 `ReadableProjectsAsync`(313~, 숨기지 않은 공식 과제 또는 숨겨졌어도 내 과제), 범위 읽기 `LoadAsync`(489~536), 예외일 채우기 `FillExceptAsync`(1181), uid 목록 `UidList`(1353, 상한 200), `InList`(1465). 메인 창 분기 `MainWindow.xaml.cs` 1083~1093.
- 웹: `PCAL_CMDS`(25367), `pcReq`(25584, 브라우저, 열람, 따로 뜬 창이면 보내지 않음), `pcVisible`(25615), `pcLoad`(25726), `pcOpenDetail`(26157), `pcRenderDetail`(26166, 일정이 `PCAL.events` 에 있어야 그린다), `pcSelectDate`(26029), 회차 펼치기 `pcOccurrences`(25477).

## 3. 이동 줄 구현(공유)

### 3.1 상단바

```
header.topbar
  .brand
  .nav            개인과 과제 탭이 같이 쓴다(근태 탭에서는 지금처럼 숨김)
    #btnPrev #btnToday #btnNext #btnTitle #jumpMonth #calViewSeg #filterbar
  .spacer
  .actions        #btnSearch #btnPeerPick ...
```

- CSS(과제 탭): `body.pc-on #filterbar.fb-grp{visibility:hidden}` 하나. 예전 숨김 목록의 `.topbar .nav`, `#btnSearch`, `#btnPeerPick`, `.mm-fold-rp`, `.mm-fold-pk`, `#btnSearchFold` 는 걷었다. 근태 탭 규칙(`body.at-on ...`)은 그대로다.
- 좁은 폭 규칙(≤440 보조 넷 접기, ≤549 다른 사람 일정 접기, ≤320 접기, ≤440 상단바 두 줄, 441~660 라벨 접기)은 탭과 무관하게 같다.

### 3.2 디스패치(task-calendar-prototype.html, syncCalViewSeg 바로 아래)

| 함수 | 개인 탭 | 과제 탭 |
|---|---|---|
| `navPcOn()` | false | true(`PCAL.tab === 'project'`, PCAL 이 아직 없으면 false) |
| `navPrev()` / `navNext()` | stepCal(-1 / 1) | pcMove(-1 / 1) |
| `navToday()` | goToday() | pcToday() |
| `navSetView(v)` | setCalView(v)(다를 때만) | pcSetView(v)(다를 때만, 설정 저장, 다시 그리기, 범위 읽기) |
| `navKey(key)` | ←/PageUp, →/PageDown, Home 을 위 셋으로 | 같음(pcKeyNav 가 부른다) |
| `navJumpValue()` | view 의 연월 | 과제 제목(pcRangeLabel)의 연월 |
| `navJumpTo(y, m0)` | view 를 그 달로, 주간이면 selectedDate 의 일을 그 달 안으로 | PCAL.anchor 를 그 달 1일로, 주간이면 지금 일을 그 달 안으로. 다시 그리고 읽기 |
| `navSync()` | 제목 calTitleLabel, 눌림 calView | 제목 pcRangeLabel, 눌림 PCAL.view |

- navSync 는 ◀ ▶ 의 aria-label 과 title(이전 달/주), #btnSearch title(과제 탭은 "과제 일정 검색 (제목, 장소, 메모)")도 맞춘다. 제목을 바꾼 뒤 fitCalTitle 로 최소 폭을 잰다.
- 부르는 곳: renderGrid 가 syncCalViewSeg(개인 주간 표시 body.cal-week 와 navSync)를, pcRender 가 맨 앞에서 navSync 를 부른다(읽는 중, 오류, 브라우저 안내에서도). 과제 탭이 보이는 동안 개인 달력을 다시 그려도(데이터 주입) 제목과 눌림은 과제 달력 것이다.
- 탭을 바꾸면(pcSetTab) 열린 연월 칸(#jumpMonth)을 닫는다. 개인 탭으로 돌아오면 renderAll 이 개인 상태로 맞춘다.
- fitTitlesAgain 은 #btnTitle 하나만 잰다(.pc-range 는 없다).

### 3.3 과제 화면 안 머리 줄

- `pcBarHtml(narrow)`: `.pc-bar1` 하나. 넓은 폭은 "전체 과제" 와 "n개 과제 표시", 빈칸, 그다음 [메모 첫 줄 표시], 확인 시각 #pcChecked, [새로고침] #pcRefresh, [최근 변경] #pcChanges, [+ 일정 등록] #pcNew. 좁은 폭(≤760)은 머리가 과제 목록 단추 #pcScope(`flex:1 1 120px`)라 자리가 모자라면 뒤 단추들이 다음 줄로 간다.
- `.pc-bar1` 은 margin-bottom 8px(옛 .pc-bar2 의 아래 여백). 항목은 줄이지 않고 통째로 줄을 넘긴다(옛 .pc-bar2 규칙을 옮김). 1100px 이하 확인 시각 숨김은 그대로.
- pcOnViewClick 의 prev, next, today, view 갈래는 지웠다(화면 안 단추가 없다).

### 3.4 키보드

- 전역 keydown: 과제 탭이면 pcKeyNav(= navKey), 근태 탭이면 atKeyNav(그대로), 개인 탭이면 navKey. 창이 떠 있거나 입력 칸이면 걸리지 않는 것도 그대로다.

### 3.5 두 탭 상단 픽셀이 달라질 수 있는 곳(실위젯 확인)

- 상단바 높이: 이동 줄(.nav)은 같은 DOM 이라 같은 폭이다(#filterbar 는 자리를 남김). 단추 줄도 #btnPeerPick 이 자리를 남겨 같은 폭이다. 그래서 줄이 꺾이는 폭이 두 탭에서 같아야 한다.
- 제목 폭: 두 탭 모두 "YYYY년 M월" 이고 최소 폭은 그 해 12개월 중 가장 넓은 폭이다. 해가 다르면(예: 개인 2026, 과제 2031) 최소 폭이 다를 수 있다.
- #filterbar 안의 칩 폭은 개인 상태다. 과제 탭에서는 보이지 않지만 그 폭이 그대로 남아 줄 꺾임도 같다.
- 탭 줄(#pcTabs)과 장애 띠 자리는 그대로다.

## 4. 과제 탭 검색 설계

### 4.1 창

- `openSearch()` 가 `pcOn()` 이면 `pcsOpen()`(과제 모드), 아니면 지금 개인 모드. 모양은 열 때마다 `srchShape(scope)` 가 정한다(`searchScope`).
- 과제 모드에서 바뀌는 것:
  - 창 제목(#sTitle) "과제 일정 검색". `#sTabs`, `#sCategoryPane` 숨김. `#sKeywordPane` 만 보인다.
  - 입력 줄 `.s-qrow`: 왼쪽 #sProjSelect(과제 모드에서만 보임, `pcsFillSelect`), 오른쪽 #sInput. placeholder "찾을 말을 입력하세요 (제목, 장소, 메모)".
  - 안내 줄(`#sSummary`)에 대상 범위를 늘 적는다.
- 찾을 말은 모드별로 따로 둔다(`SRCH_Q`). 고르기 칸의 고른 과제는 창을 다시 열어도 남는다(목록에 없어지면 기본값).
- 열 수 없는 경우는 창을 열고 안내 줄로 말한다(단추를 막지 않는다).
  - 브라우저(HOST 없음): "과제 일정 검색은 서버에 연결된 위젯에서만 됩니다."
  - 과제 목록을 아직 못 읽음(`!PCAL.loaded`): "과제 목록을 읽는 중입니다. 잠시 뒤 다시 찾으세요."(읽기 실패면 그 이유)
  - 대상 과제 0개: "달력에 보이는 과제가 없습니다. 왼쪽 목록에서 과제를 체크하거나 위 칸에서 과제를 고르세요."

### 4.2 찾기와 결과

- 입력이 바뀌면 300ms 쉬었다가(`pcsSchedule`), 고르기 칸이 바뀌면 바로 `pcsRun` 이 `pcReq('projectCalendarSearch', { projectUids, q })` 를 보낸다. projectUids 는 기본값이면 pcVisible(), 과제를 골랐으면 그 하나. 글자는 앞뒤 공백을 지우고 100자 이하(넘으면 100자에서 자르고 안내). 빈 말은 과제 하나를 골랐을 때만 보낸다(그 과제 전부). 한글 조합 중에도 입력 이벤트가 오지만 쉼과 세대 번호로 마지막 것만 그린다.
- 회신의 `events` 를 `pcFromDto` 로 고친다. 각 일정의 갈 날짜(4.4)를 정해 그 날짜로 묶고, 날짜 내림차순, 같은 날은 `pcEvSort` 순서다.
- 줄(`pcsRowHtml`, 개인 `sRowHtml` 의 짝):
  - 점 색 = 과제 색(관심 과제는 빈 동그라미 `pc-ring`).
  - 제목(강조), 메모 조각(`memoSnippet`), 장소가 맞았으면 장소도 강조해 메타 줄에.
  - 메타 줄: 과제 이름, 시각(없으면 생략), 표: 반복 "매주 반복, M월 D일부터", 기간 "M/D~M/D".
  - `data-pcev`(일정 uid), `data-proj`(과제 uid), `data-occ`(반복이면 갈 회차), `data-goto`(갈 날짜).
- 안내 줄 문구는 6절.
- 강조는 `hl`(소문자로 바꿔 찾기)을 그대로 쓴다. DB 는 악센트도 무시하므로 드물게 DB 는 맞았는데 강조가 없을 수 있다(위험 7).

### 4.3 결과 누름

```
pcsGo(uid, proj, occ, ds):
  closeModal('#searchModal')
  proj 가 달력에서 꺼져 있으면 PCAL.sel 에 더하고 저장   // 고르기 칸으로 고른 과제
  PCAL.anchor = ds            // 월간은 그 달, 주간은 그 주
  pcRender()                  // 상단바 제목과 달력 칸이 먼저 움직인다
  ok = await pcLoad()
  if(그 사이 탭이나 날짜가 바뀜) return
  if(!ok) { loadErr 가 있으면 toast(읽지 못함, error); return }
  pcSelectDate(ds)
  pcOpenDetail(uid, occ)      // 반복이면 그 회차
```

- 기본값(달력에 보이는 과제)으로 찾았으면 그 과제는 이미 보인다. 과제를 골라 찾았으면 위처럼 켠다.
- 그 사이 일정이 지워졌거나 날짜가 옮겨졌으면 상세 창은 지금 문구("이 일정은 지금 읽어 온 범위에 없습니다…")를 보인다. 따로 만들지 않는다.
- 상세 창을 닫으면 그 날짜가 골라진 달력이 남는다. 따로 깜빡임 강조는 넣지 않는다.

### 4.4 반복 일정과 예외일

- 결과 한 줄 = 일정 한 건. 회차마다 줄을 만들지 않는다(끝이 없다).
- 갈 회차(`pcsGoDate`): `pcOccurrences([ev], 오늘, 오늘 + 400일)` 에서 회차 시작일이 오늘 이후인 첫 회차(여러 날 회차가 오늘에 걸쳐 있어도 시작일이 지났으면 다음 회차). 이 함수가 예외일을 이미 뺀다. 매월 31일처럼 건너뛰는 달이 있어도 400일 안에 회차가 있다. 시작일이 오늘보다 뒤면 시작일이 첫 회차다. 400일 안에 회차가 하나도 없으면(예외일로 다 지운 드문 경우) 시작일로 간다.
- 결과 묶음 날짜도 이 회차다. 그래서 매주 회의 같은 일정은 결과 맨 위 근처(이번 주나 다음 주)에 보인다.
- 예외일은 회신의 `recurExcept` 로 온다(`FillExceptAsync`). 화면은 펼칠 때만 쓴다.
- 반복 일정은 SQL 에서 먼저 받는다(5.2 ORDER BY). 시작일이 오래된 반복 일정이 200건 상한에 잘려 나가지 않게 하려는 것이다.

### 4.5 오류와 오프라인

| 경우 | 보이는 것 |
|---|---|
| 서버에 닿지 못함, 시간 넘김 | 안내 줄: "찾지 못했습니다. " + `pcErrText`. 결과 칸은 비운다. 입력을 고치면 다시 찾는다 |
| 버전 관문 막힘(gate) | `pcErrText` 가 빈 글자라 "지금은 찾을 수 없습니다. 위 안내를 확인하세요." 차단 카드가 이유를 말한다 |
| 읽을 수 없게 된 과제(`excluded`) | 나머지 과제의 결과만 보인다. 목록 다시 읽기는 다음 `pcLoad` 가 한다(검색은 부트스트랩을 부르지 않는다) |
| 잘못된 값(invalid) | 호스트 고정 문구 그대로 |

오프라인 큐는 쓰지 않는다. 검색은 읽기라 쌓아 둘 것이 없다.

## 5. 호스트 명령 규격과 SQL(구현)

### 5.1 `projectCalendarSearch`

요청:

```json
{ "projectUids": ["<uuid>", "..."], "q": "회의", "limit": 200 }
```

- `projectUids`: `UidList` 그대로(없으면 invalid, 형식 검사, 중복 제거, 200개 상한).
- `q`: 앞뒤 공백을 지운 0~100 코드 포인트(`SearchText`, `CheckSearchText`, `SearchMaxQ = 100`). 제어 문자(char.IsControl)가 있으면 invalid("검색어 형식이 잘못되었습니다."). 문자열이 아닌 값도 invalid. **빈 q 는 과제 하나일 때만**(아니면 invalid "찾을 말을 입력하세요.").
- `limit`: 선택. 1~200 정수, 없거나 null 이면 200(`SearchLimit`). 웹은 보내지 않는다(규격의 여지만 둔다).

회신(성공):

```json
{ "ok": true, "data": {
  "projects": [ { "projectUid": "...", "writable": true, "mine": true } ],
  "events":   [ { EventDto 와 같은 모양, recurFreq, recurExcept 포함 } ],
  "excluded": ["..."],
  "truncated": false,
  "q": "회의", "limit": 200
} }
```

회신(실패): 다른 명령과 같은 `{ ok:false, error:{ kind, message } }`.

처리 순서(LoadAsync 와 같은 틀):

1. 값 검사(위).
2. `SessionLoginId()`, `OpenReadSnapshotAsync`, `IdentityAsync`(비활성, 미등록이면 forbidden).
3. `ReadableProjectsAsync(me, uids)` 로 다시 판정한다. 웹이 보낸 uid 를 믿지 않는다. 빠진 것은 `excluded`.
4. 남은 과제가 없으면 빈 결과.
5. 찾기 SQL(5.2), `limit + 1` 행을 읽어 넘치면 `truncated = true` 로 하고 `limit` 건만 남긴다.
6. `FillExceptAsync` 로 반복 일정 예외일 채우기, `EventDto` 로 회신.

등록할 곳:

- `ProjectCalendarDb.Commands` 에 projectCalendarMembers 다음으로 더했다(명령 열둘). `HandleAsync` 의 `case "projectCalendarSearch": ... SearchAsync`.
- `MainWindow.xaml.cs` 의 과제 캘린더 case 묶음에 projectCalendarMembers 다음 한 줄(줄끝 \r\r\n 그대로).
- 따로 뜬 창 허용 목록(PeerWinCommands, AdminWinCommands, AttendWinCommands, 웹 PEERWIN_CMD, ADMINWIN_CMD, ATTENDWIN_CMD, PEER_SILENT_CMD)에는 넣지 않았다.
- 웹 `PCAL_CMDS` 에 같은 자리로 더했다(호스트 목록과 순서까지 같다).

### 5.2 SQL(상수 SearchSqlHead, SearchSqlLike, SearchSqlTail)

```sql
SELECT <EventCols>
FROM cal_project_event e
JOIN project p ON p.id = e.project_id
WHERE e.project_id IN (@p0, @p1, ...)          -- 판정을 통과한 project.id 만(InList 매개변수)
  AND e.is_deleted = 0
  AND (e.title LIKE @q ESCAPE '!'                -- q 가 비면(과제 하나) 이 세 줄이 없다
       OR e.location LIKE @q ESCAPE '!'
       OR e.memo LIKE @q ESCAPE '!')
ORDER BY (e.recur_freq IS NULL), e.start_date DESC, e.uid
LIMIT @lim;                                      -- limit + 1
```

- 고르는 칸은 `EventCols` 상수를 그대로 쓴다.
- `IN` 목록은 `InList` 로 매개변수를 만든다(범위 읽기는 판정에서 나온 숫자를 이어 붙이지만, 새 코드는 매개변수로 통일한다).
- LIKE 이스케이프: 이스케이프 문자를 `!` 로 한다. 먼저 `!` 를 `!!`, 그다음 `%` 를 `!%`, `_` 를 `!_` 로 바꾸고 앞뒤에 `%` 를 붙여 `@q` 로 넘긴다. 역슬래시를 쓰지 않는 까닭은 서버의 `NO_BACKSLASH_ESCAPES` 설정에 따라 뜻이 달라지기 때문이다. 바꾸기 함수 `LikeContains(string)` 는 순수 함수로 두고 호스트 시험이 본다.
- 문자 규칙은 표 기본(`utf8mb4_0900_ai_ci`)을 따른다. 대소문자를 가리지 않는다. `COLLATE` 를 따로 붙이지 않는다.
- 색인 영향: `ix_cal_project_event_range` 의 앞 두 칸(project_id, is_deleted)으로 고른 과제의 살아 있는 일정만 훑고, LIKE 는 그 행들에서 거른다. `%말%` 꼴이라 글 칸 색인은 쓸 수 없다. 과제당 일정이 수백에서 수천 건인 지금 규모에서는 문제가 없다. 실DB 루프에서 시간을 재어 남긴다(8.3). 전문 색인(FULLTEXT ngram)은 구조 변경이라 이번에 하지 않는다.
- 읽기 스냅샷 한 번, 문장 둘(판정, 찾기) 더하기 예외일 하나. 잠금 없음. 명령 시간 상한은 연결 기본 10초.

### 5.3 권한

- 판정은 범위 읽기와 똑같다: 숨기지 않은 공식 과제, 또는 숨겨졌어도 내 과제. 관심 과제도 읽힌다(지금 달력에 보이는 것과 같다).
- 웹이 보낸 uid 목록 밖의 과제는 찾지 않는다. 다른 사람의 개인 일정 표(`cal_entry`)는 건드리지 않는다.
- 공유 앱 계정 구조라 보안 경계가 아니라 난간이라는 점은 다른 명령과 같다(파일 머리 주석).

## 6. 화면 문구 후보

| 자리 | 문구 |
|---|---|
| 창 제목(과제 모드) | 과제 일정 검색 |
| 입력 칸 | 찾을 말을 입력하세요 (제목, 장소, 메모) |
| `#btnSearch` title(과제 탭) | 과제 일정 검색 (제목, 장소, 메모) |
| 안내 줄, 빈 입력 | 찾을 말을 입력하면 달력에 보이는 과제 n개의 일정에서 제목, 장소, 메모를 찾습니다. 기간 제한은 없습니다. 과제 하나를 고르면 그 과제의 일정을 모두 봅니다. |
| 안내 줄, 찾는 중 | 찾는 중입니다. |
| 안내 줄, 결과 | 'q': 과제 일정 n건 (달력에 보이는 과제 m개, 전체 기간, 최신순, 누르면 과제 달력의 그 날짜로 이동) |
| 고르기 칸 기본값 | 달력에 보이는 과제 전체 (n) |
| 안내 줄, 넘침 | (결과 문구 뒤에) 앞의 200건만 보입니다. 찾을 말을 더 자세히 쓰세요. |
| 안내 줄, 없음 | 'q': 일치하는 과제 일정이 없습니다. |
| 과제 0개 | 달력에 보이는 과제가 없습니다. 왼쪽 목록에서 과제를 체크하거나 위 칸에서 과제를 고르세요. |
| 목록 못 읽음 | 과제 목록을 읽는 중입니다. 잠시 뒤 다시 찾으세요. |
| 브라우저 | 과제 일정 검색은 서버에 연결된 위젯에서만 됩니다. |
| 실패 | 찾지 못했습니다. (이유) |
| 반복 표 | 매주 반복, 3월 2일부터 / 매월 반복, 3월 2일부터 |
| 이동 뒤 읽기 실패 토스트 | 그 날짜의 일정을 읽지 못했습니다. (이유) |
| 상단바 ◀ title(두 탭 같음) | 이전 달 (←) / 이전 주 (←) |

"최신순" 은 개인 검색과 같은 말이고 날짜 내림차순이다. 반복 일정은 다음 회차 날짜로 묶이므로 맨 위 근처에 온다.

## 7. 위험

| 위험 | 대응 |
|---|---|
| 두 탭 상단바 높이가 다른 폭이 남음 | #filterbar 를 visibility 로 감춰 폭을 같게(#btnPeerPick 은 두 탭 모두 보여 폭이 같다). 실위젯에서 380, 440, 520, 549, 660, 760, 1100, 1200px 에서 두 탭 상단바 높이와 #btnPrev, #btnTitle, #calViewSeg 의 x, y 를 잰다 |
| 과제 탭에서 빈 자리(#btnPeerPick 자리 40px 남짓)가 단추 줄 사이에 보임 | 픽셀 동일성을 위한 선택이다. 거슬리면 display:none 으로 바꿀 수 있지만 그러면 줄이 꺾이는 폭에서 상단바 높이가 탭마다 달라질 수 있다(1줄 CSS) |
| 개인 달력을 다시 그리면(데이터 주입) 과제 탭 제목을 덮음 | 제목과 눌림은 navSync 가 지금 탭을 보고 맞춘다. 시험 이동R② |
| 연월 칸이 다른 탭 달을 들고 남음 | 탭을 바꾸면 닫는다(pcSetTab) |
| 검색어가 `%`, `_`, `!` 를 포함 | `LikeContains` 이스케이프와 호스트 시험 |
| DB 문자 규칙이 악센트를 무시해 강조가 빠짐 | 결과는 맞다. 강조만 없을 수 있다 |
| 큰 메모(8,000자)를 많이 훑어 느림 | 과제 단위로 좁혀 훑고, 200건 상한. 실DB 루프에서 시간 기록. 1초를 넘으면 다시 본다 |
| 반복 일정의 갈 날짜가 사용자 기대(지난 회차)와 다름 | 상세 창에서 반복 규칙과 회차 날짜가 보인다 |
| 옛 회신이 새 결과를 덮음 | 세대 번호로 버린다. 창 모드가 개인으로 바뀌었어도 버린다(searchScope 검사) |
| 개인 검색과 창을 같이 써서 모양이 섞임 | 열 때마다 srchShape. 시험 검색R⑦ 이 개인, 과제, 개인 순으로 열어 본다 |
| 고른 과제가 꺼져 있어 상세 창을 못 엶 | 결과를 누를 때 그 과제를 켠다(시험 검색R⑥) |

## 8. 시험

### 8.1 jsdom 과 정적(새 파일 `tests/topbar-nav-search.test.mjs`, 20개)

- 이동S①~③: 과제 탭 숨김 규칙(이동 줄, 검색, 접기 규칙 걷음, #filterbar 는 visibility, #btnPeerPick 은 보임), 근태 규칙 그대로, 이동 줄 DOM 하나(복제 없음), 화면 안 이동 줄 없음과 머리 줄 순서, nav* 디스패치 배선.
- 검색S④~⑦: 명령 등록(호스트, 웹, 메인 창 스위치, 따로 뜬 창 목록 밖), SQL(SELECT 만, 지운 일정 제외, IN 매개변수, 세 칸 ESCAPE, 정렬과 상한, 판정 뒤, 쓰기 없음), LikeContains 바꾸기 순서(`a%b_c!d` 가 `%a!%b!_c!!d%`), 찾을 말 검사와 상한 100(웹과 같음), 기호 규칙.
- 변이: 숨김 규칙 되살리기, 화면 안 이동 단추, 디스패치 우회, Replace 순서 뒤집기, ESCAPE 빼기, 말을 SQL 에 붙이기, 쓰기 문장, 관리 창 목록에 넣기.
- 이동R①~③: 같은 상단바 DOM, ▶ ◀ 오늘 [주간] 이 과제 달력만 움직이고 개인 상태는 그대로, 제목과 눌림, 같은 주의 두 탭 제목 글자가 같음, 개인 renderGrid 가 과제 제목을 덮지 않음, 단축키, 연월 바로 이동, 탭 전환 때 연월 칸 닫힘.
- 검색R①~⑧: 과제 모드 모양과 고르기 칸 목록, 300ms 와 요청 payload, 체크 해제와 과제 고르기, 결과 그리기(묶음, 강조, 장소, 반복 회차와 예외일, 미래 반복, 관심 과제 빈 동그라미, 상한 알림, 없음), 옛 회신 버림, 실패와 관문 안내, 결과 누름(이동, 범위, 상세 창 회차, 읽기 실패 알림), 꺼진 과제 켜기, 목록 못 읽음과 과제 0개, 개인 모드 되돌림과 모드별 찾을 말, 브라우저와 ⋯ 의 검색.

### 8.2 바뀐 기존 시험

- `project-calendar-web.test.mjs`: 숨김 목록에서 `.topbar .nav`, `#btnSearch` 를 빼고 숨기지 않는지 보게, 화면①은 이동 줄과 검색이 보이고 #filterbar 가 visibility 로 감춰지고 #btnPeerPick 은 보이는지, 과제 화면 안 단추 누름(`#pcView [data-act="next"]` 등)을 상단바 단추(#btnNext, #btnCalViewWeek)로.
- `project-calendar-host.test.mjs`: 명령 열둘(COMMANDS 에 projectCalendarSearch), 요청 키 허용 목록에 q, 판정 확인 목록에 SearchAsync.
- `pc-recur.test.mjs`: 명령 수 11 에서 12(검색은 반복과 무관한 읽기), 단추 선택자.
- `pc-watch.test.mjs`: 읽기 판정을 쓰는 명령 셋에서 넷(SearchAsync), 호출 수 6 에서 7.
- `nav-layout-c.test.mjs`: #filterbar 의 과제 탭 visibility 규칙 허용(display:none 금지), 제목 폭 재기는 navSync 에서.
- `pc-watch-2.test.mjs`, `scroll-stability.test.mjs`: 단추 선택자와 제목(#btnTitle).
- 실위젯 루프 `tests/loop-project-calendar.mjs`: 월간 주간 단추를 #btnCalViewWeek, #btnCalViewMonth 로.

### 8.3 실위젯과 실DB 루프(남은 일)

- `tests/loop-project-calendar.mjs` 에 더할 것: 두 탭 상단바 높이와 이동 줄 자리 0px 차이, 검색 열기, 시험 과제 일정 제목으로 찾기, 결과 누르기, 상세 창 열림, 반복 일정 하나(예외일 하나 포함), 찾기 응답 시간 기록.
- `tests/loop-ui-visual.mjs`: 380, 440, 520, 760, 1100px, 밝게와 어둡게. 상단바 넘침 0, 두 탭.
- `tests/db-project-calendar.mjs`(실DB): 검색 명령 성공, 숨긴 과제와 관심 과제 판정, 지운 일정 빠짐, `%` 와 `_` 가 글자로 맞음, 상한과 truncated.

## 9. 위키

- `docs/wiki/과제-캘린더.md`: 화면 절(날짜 이동은 상단바 공유, 화면 안 머리 줄 하나), 새 절 "과제 일정 검색(다음 판)".
- `docs/wiki/Home.md`, `docs/wiki/_Sidebar.md`: 과제 캘린더 줄에 과제 일정 검색.
- 근태 쪽 문서는 바뀌지 않는다(근태 제외). 패치노트와 RELEASE_NOTES 는 버전 갱신 때.

## 10. 열린 질문

- Q2. 반복 일정 결과를 누르면 갈 날짜. 구현: 오늘 또는 그 뒤의 첫 회차(D12). 다른 안은 첫 회차(시작일)다.
- Q3. 과제 탭 단추 줄의 #btnPeerPick 빈자리(D5). 픽셀 동일성 때문에 남겼다. 실위젯에서 보고 정한다.

## 11. 근태 탭도 맨 위 이동 줄을 쓴다(2026-11-26)

[FEEDBACK-1126.md](FEEDBACK-1126.md) F3. 1.1 의 D1("범위는 과제 탭만", 근태 탭은 자기 화면 안 줄)과 1.3 표의 근태 제외를 뒤집는다. 2.3 절은 바꾸기 전 모습이다.

- 근태 탭에서도 상단바의 같은 이동 줄을 보인다: `‹ 오늘 › 제목 [일간|주간|월간]`. 개인, 과제 탭의 [월간 | 주간] 자리에 근태의 종류 칸이 온다. 탭을 바꿔도 맨 위 줄의 높이와 자리는 그대로다.
- 근태 탭 안의 둘째 줄(`.at-bar` 의 종류 칸, ◀ 오늘 ▶, 기간 글자)은 없앴다.
- 주간, 월간 화면은 날짜 이동이 없다. ‹ 오늘 › 과 제목을 자리만 남기고 감춘다(`body.at-nodate`, 판정은 `atNavDate()`: 일간 달력 화면일 때만 참). 종류 칸이 움직이지 않게 display 로 빼지 않는다. F23(2026-11-27)부터 주간은 월별 화면이라 일간처럼 보인다(16절). 지금 감추는 화면은 월간과 보고 화면이다.
- 날짜 이동 단추는 근태 탭이면 `atNavMove` 로 간다. 날짜 이동이 없는 화면에서는 아무 일도 하지 않는다.
- '이 달 앱으로 보고 n일, 초과 합계 n시간'은 새 줄 없이 탭 줄(개인, 과제, 근태) 오른쪽 끝(`#pcTabs .at-sum`)으로 옮겼다. 일간 달력에서만 보인다.
- 창 폭 440px 아래에서는 종류 단추 글자가 일 | 주 | 월로 줄어든다.
- 위키: `docs/wiki/근태-보고.md` 근태 탭 절, `docs/wiki/근태-주간-보고.md` 목록 절.

## 12. 근태 주간, 월간의 기간 단추를 맨 위 날짜 자리로(2026-11-26)

주간 목록의 기간 글자 단추(`#awPerBtn`)와 `#asPop` 의 `awp` 칸은 F14 에서 ⚲ 보기 단추와 팝업으로 바꿨고(13절), 그것도 F23 에서 걷었다(16절). 아래는 F13 당시 모습이고 월간 실적 단추와 자리 규칙은 그대로다.

[FEEDBACK-1126.md](FEEDBACK-1126.md) F13. 11절에서 주간, 월간은 `‹ 오늘 › 제목` 을 자리만 남기고 감춰 `[일간|주간|월간]` 이 혼자 떠 보였다(시안 A 로 고침).

- 상단바 이동 줄(`.nav`)의 제목 뒤, 보기 단추 앞에 기간 자리 `#navPer`(`.nav-per`)를 둔다. 안에는 월간 실적 `#asActBtn`(`실적 10/1 ~ 10/31 ▾`, 예전 `#asTop` 맨 앞)과 주간 목록 기간 `#awPerBtn`(`기간 8/26 ~ 11/26 ▾`, 전체면 `기간 전체 ▾`) 둘이고, 지금 화면 것 하나만 보인다(`navPerSync`, `navSync` 가 부른다). 일간과 보고 화면(일간 보고, 주간 보고 편집)에서는 둘 다 숨는다. 개인, 과제 탭에서는 자리째 숨는다(`body:not(.at-nodate) .nav-per`).
- 자리는 흐름 밖(`position:absolute`, 왼쪽 0)이라 숨은 이동 단추와 제목(`visibility:hidden`, 11절 그대로) 위에 겹친다. 이동 줄의 흐름 안 칸은 탭과 화면을 바꿔도 같아서 `[일간|주간|월간]` 자리와 줄 높이가 흔들리지 않는다. 기간 자리를 고정 폭으로 만들거나 보기 단추를 오른쪽 기준으로 바꾸지 않았다.
- 위와 높이는 `#btnPrev` 한 줄에 맞춘다(`navPerPlace`, 탭을 바꿀 때와 창 크기가 바뀔 때). 440px 아래에서는 이동 줄이 두 줄(숨은 `#filterbar` 가 둘째 줄)이라 위아래 끝에 걸면 단추가 두 줄 가운데로 내려간다(380px 에서 18px 어긋남, 고친 뒤 0).
- 단추는 공용 글자 단추(`.as-dt`)이고 띄움 칸은 공용 `#asPop`(`asPopOpen`, [POPUP-PLACEMENT.md](POPUP-PLACEMENT.md)). 주간 칸(`awp`)은 빠른 고르기 세 줄(`최근 3개월`, `올해`, `전체`, 고른 줄 ✓, 누르면 바로 적용하고 닫힘)과 `직접` 날짜 칸 둘(바꾸면 바로 직접 지정, 칸은 열린 채). 주간 목록의 선택 상자와 날짜 칸(`#awfKind`, `#awfFrom`, `#awfTo`, `#awFilter`)은 없앴고 목록 줄은 제목, 건수, 찾기, 작성이다. `#asTop` 에는 `[캘린더|인트라넷] 읽어 오기` 와 읽은 결과가 남는다.
- 근태 창(`?win=attend`)은 상단바가 없다. 주간 목록을 보이면 `awListRender` 가 `#awPerBtn` 을 목록 줄의 찾기 앞으로 옮기고, `attendWinBoot` 가 `#asPop` 을 body 바로 아래로 옮긴다.
- 실측(브라우저, 일간, 주간, 월간, 일간 차례): 1200px 에서 보기 단추 왼쪽 484px, 상단바 높이 62px 그대로, 기간 단추 183~319px(자리 183~478px), 세로 가운데 보기 단추와 같음. 380px 에서 보기 단추 왼쪽 286px 그대로, 가로 넘침 0, 띄움 칸 12~372px.
- 시험: `topbar-nav-search` 이동S④(정적), 이동R⑤(jsdom: 글자, 빠른 고르기와 닫힘, 직접 지정, 다시 읽기, Esc, 바깥, 화면을 바꾸면 닫힘, 월간 실적, 흐름 안 칸이 같음), 변이S 에 셋.

## 13. 주간 목록 기간을 과제 탭 보기 필터 방식으로(2026-11-26)

F23(2026-11-27, 16절)에서 주간 목록이 월별 화면이 되어 이 절의 보기 단추(`#awFb`, `#awFbBtn`, `#awFbPop`), 기간 상태(`AWF`, `awfReset`), 목록 찾기 칸(`#awfQ`)은 모두 걷었다. 아래는 그때 모습이다. 공용으로 뺀 `fbBtnEnsure`, `fbBtnSet`, `fbPopAt`, `fbPopOutsideBind`, `fbPopEdgeKey`, `rptChunkRead` 는 그대로 쓴다.

[FEEDBACK-1126.md](FEEDBACK-1126.md) F14. 12절의 `기간 … ▾` 글자 단추와 `#asPop` 의 `awp` 칸을 걷었다. 월간 실적 단추(`#asActBtn`)와 `#asPop` 의 다른 칸은 그대로다.

- 기간 자리 `#navPer` 에 묶음 `#awFb`(`.fb-grp`)를 두고, 안의 단추는 개인, 과제 탭 보기와 같은 `⚲ 보기 전체 ▾`(`.fb-btn`, id `awFbBtn`)다. 단추 마크업과 요약 바꾸기는 공용 부품 `fbBtnEnsure`, `fbBtnSet` 으로 뺐고 `renderFilterbar` 도 그것을 쓴다.
- 누르면 `목록에 보일 것` 팝업(`#awFbPop`, `.fb-pop` 모양, 머리 `popHeadHtml` 에 제목과 × 만. 처음대로는 F16 에 뺐다). 안에 `기간` 칸 하나: `[전체 | 최근 3개월 | 올해]` 고르기(`.vp-seg`)와 `직접` 날짜 칸 둘(`#awFbFrom`, `#awFbTo`). 고르거나 날짜를 바꾸면 바로 다시 읽고 팝업은 열린 채다. 끝 날짜를 비우면 오늘까지, 시작을 비우면 처음 기록부터.
- 단추 글자: `전체`, `최근 3개월`, `올해`, 직접이면 `8/26~11/26`. 전체가 아니면 개인 보기처럼 강조(`.filtered`). 전체로 돌리는 것은 `[전체]` 고르기다.
- 처음은 늘 전체이고 기억하지 않는다(`AWF.kind` 기본 `'all'`, `awfReset`). 새로 들어올 때마다 전체: 근태 탭에 들어와 주간 목록이 뜰 때(`atEnterTab`), 다른 종류에서 [주간]으로 바꿀 때(`atKindSet`), 근태 창을 메인 창이 새로 열 때(`awWinOpen`). 보고 편집에서 [목록]으로 돌아올 때는 고른 기간 그대로다.
- 팝업 부품은 개인 보기 것을 같이 쓴다: 자리 `fbPopAt`(열 때 한 번, 창 폭이 바뀐 때만, 주간 목록은 화면 기준 `position:fixed` 라 근태 창 목록 줄에서도 잘리지 않는다), 바깥 누르기와 포커스 이동 닫기 `fbPopOutsideBind`, Esc 와 첫, 끝 칸 Tab `fbPopEdgeKey`, 단추에서 아래 화살표로 열기. 화면이나 탭을 바꿔 묶음이 숨으면 닫는다(`navPerSync`, 근태 창은 `atwSync`).
- 근태 창(상단바 없음)은 `awListRender` 가 `#awFb` 를 목록 줄의 찾기 앞으로 옮긴다. 근태 창이 `#asPop` 을 body 로 옮기던 일과 허용 목록의 `#asPop` 은 뺐다.
- 나눠 읽기는 공용 `rptChunkRead` 로 뺐다(주간 목록 `awRowsFetch` 와 14절 검색이 같이 쓴다). 전체는 다음 주 월요일까지에서 거꾸로 380일씩, 두 번 연달아 비면 멈춘다.
- 시험: `topbar-nav-search` 이동S④(정적), 이동R⑤(jsdom: 처음 전체, 팝업 구성, 고르기, 직접, [전체]로 돌림, Esc, 아래 화살표, 바깥, 화면과 탭을 바꾸면 닫힘, 다시 들어오면 전체), 변이R⑤.
- F16(2026-11-27): 이 팝업에서만 `처음대로` 단추를 뺐다. 거르는 칸이 기간 하나라 `[전체]` 가 같은 일을 한다. 개인, 과제 탭 `달력에 보일 것`(`#fbPop`)의 처음대로는 거르는 칸이 여럿이라 그대로 둔다. 주간 쪽 처음대로 처리(`awFbSync` 의 켜고 끄기, `awFbBind` 의 누름)도 걷었다. `awfReset` 은 들어올 때 전체로 돌리는 데 그대로 쓴다. 시험: 이동S④가 `#awFbPop` 에 처음대로가 없고 `#fbPop` 에는 있는지, 이동R⑤가 머리 오른쪽이 × 하나인지 본다.

## 14. 근태 탭 키워드 검색(2026-11-26)

[FEEDBACK-1126.md](FEEDBACK-1126.md) F15. D9 를 뒤집어 근태 탭에서도 상단바 [검색](좁은 폭은 ⋯ 의 검색)을 보인다. 숨김 규칙에서 `#btnSearch`, `#btnSearchFold` 만 뺐다(다른 사람 일정은 그대로 숨김).

- 근태 탭에서 열면 같은 `#searchModal` 을 근태 모드로 연다(`openSearch` 가 `atsOpen`, `srchShape('attend')`): 제목 `보고 검색`, 개인용 탭 줄과 과제 고르기 칸 숨김, 찾을 말은 모드별로 따로 기억. 단추 title 은 `보고 검색 (일간 보고, 주간 보고)`.
- 찾는 것: 이 앱으로 보낸 내 일간 보고(자유 메모, 과제별 줄의 과제명과 내용, 메모가 없는 옛 보고는 보낸 글)와 주간 보고(제목, 진행사항, 미처리사항, 차주계획, 회의내용, 과제투입시간 과제명). 대소문자 무시, 기간 제한 없음. 임시 저장(보내지 않은 글)은 찾지 않는다.
- 데이터: 호스트는 바꾸지 않았다. 창을 열 때 한 번 기존 읽기 `reportDailyList`(detail) 와 `reportWeeklyList` 를 전체 기간으로 `rptChunkRead` 로 나눠 읽는다(호스트 상한 `ReportDb.ListMaxDays` 400일 안, 380일씩, 두 번 연달아 비면 멈춤, 하한 2020-01-01). 창이 열린 동안은 읽어 둔 것을 거르고(입력 180ms 쉬고), 다시 열면 다시 읽는다. 세대 번호(`ATS.gen`)로 옛 회신을 버린다. 읽는 중과 읽기 실패는 요약 줄에 알린다. 브라우저(호스트 없음)는 결과 없음.
- 결과: 최근 것부터 한 줄씩(같은 날이면 주간 먼저). 제목 줄은 날짜(`2026년 11월 10일 (화)`)나 주(`제목, M/D ~ M/D`, 올해가 아니면 해 붙임)와 종류 표(`일간`, `주간`, `.s-badge`), 둘째 줄은 찾을 말이 든 첫 칸의 첫 줄(앞에 칸 이름 `진행사항:` 등, `mark` 강조).
- 누르면 검색 창을 닫고 일간은 그날 일간 보고(근태 달력과 같은 `atOpen`), 주간은 그 주 주간 보고 편집(목록과 같은 `awOpen`)을 연다.
- 시험: `topbar-nav-search` 검색S⑨(정적), 검색R⑨(jsdom: 메모 줄, 줄 과제명, 옛 보고 글, 주간 진행사항과 과제투입시간, 최근 것부터, 강조, 누르면 일간과 주간), 검색R⑩(브라우저), 변이R⑨, 변이S.

## 15. 화면 머리 줄 하나(2026-11-27)

[FEEDBACK-1126.md](FEEDBACK-1126.md) F22. 과제 탭 머리 줄, 근태 주간 목록 머리 줄, 근태 월간 첫 줄이 공용 클래스 `.scr-head` 하나를 쓴다. 일간은 머리 줄이 없어 그대로다.

- `.scr-head`: 가로 줄, 가운데 맞춤, 칸 사이 8px, 넘치면 줄바꿈, 최소 높이 37px(기본 `.btn`), 아래 8px. 항목은 줄지 않고 통째로 다음 줄로 넘어간다(`:where` 로 낮춘 규칙이라 `.pc-scope`, `#awfQ`, `.as-top .rptm-msg` 는 제 규칙대로 준다). 찾기 칸은 `.scr-head > input[type=search]`(37px).
- 제목은 `.scr-titlebox` 안의 `h2.scr-title`(18px 굵게)과 옆 작은 건수 `.scr-sub`(12px). 과제 탭은 `전체 과제` 와 `n개 과제 표시`, 주간 목록은 `주간보고` 와 `n건`(`#awCnt`). 월간 첫 줄은 제목이 없다.
- 과제 탭: `pcBarHtml` 이 `scr-head pc-bar1`(`pc-bar1` 은 지우기와 시험이 쓰는 이름표, 모양 규칙은 없다). 옛 `.pc-titlebox`, `.pc-title`, 머리 줄 `.pc-sub` 규칙은 걷었다. 왼쪽 목록의 `.pc-sub` 는 그대로인데, 옛 머리 줄 규칙이 덮어써 보이던 글자 크기와 색(12px, muted)을 그 규칙에 옮겨 모양이 같다.
- 주간 목록: `awListRender` 의 줄이 `.scr-head`, `작성` 은 `.btn.primary`(기본 크기, 과제 탭 `＋ 일정 등록` 과 같음). 옛 `.at-bar`, `.aw-ltitle`, `.aw-cnt` 규칙은 걷었다. F23 부터 찾기 칸(`#awfQ`)과 보기 단추(`#awFb`)는 없고, 건수는 `n주`, 근태 창에서는 이 줄 맨 앞에 `‹ 오늘 › 2026년 11월`(16절).
- 월간: `#asTop` 이 `scr-head as-top`. 옛 위아래 8px 여백과 밑줄, `.as-main` 의 위 10px 를 걷어 아래 간격이 다른 두 화면처럼 8px 다.
- 같은 y: 담는 그릇 `.pc-area`, `.aw-listv`, `.as-view` 의 여백이 모두 `10px 12px 8px`, 760px 아래는 모두 `8px 10px` 이다(주간 목록과 월간에 760 규칙을 더했다).
- 실측(브라우저 미리 보기, 과제 탭은 호스트가 없어 `pcBarHtml` 을 같은 껍데기 `.pc-main > .pc-area` 에 넣어 잼): 1600x1000 에서 세 줄 모두 y 113, 높이 37(탭 줄 아래 끝 103), 제목 18px, 단추와 찾기 칸 37px, 고르기 32px 가 줄 가운데. 800x800 에서 세 줄 y 164, 높이 37. 600x800 에서 y 208, 높이 37, 가로 넘침 0. 420x800 에서는 줄바꿈이 그대로(과제 탭 85, 근태 창 모양의 주간 목록 75, 월간 44: 좁은 폭 터치 규칙 `.seg-b{min-height:38px}` 로 고르기가 44px), 가로 넘침 0.
- 시험: `topbar-nav-search` 머리S(F22, 정적: 세 줄의 공용 클래스, 제목과 건수, 작성 크기, `.scr-head` 37px, 줄별 높이와 단추 크기 규칙 없음(CSS 줄 단위), 그릇 여백), 변이S(F22) 셋. 바뀐 기대: 이동S②(`scr-head pc-bar1`), 이동R⑤(`#awList .scr-head`), `project-calendar-web`(`.scr-title`, `.scr-sub`), `attendance-weekly-web`(`#awCnt`, 작성 `btn primary`), `attend-summary`, `monthly-ux-v2`(`#asTop` 마크업).

## 16. 월별 주간보고(2026-11-27)

[FEEDBACK-1126.md](FEEDBACK-1126.md) F23, 정책은 [CALENDAR-COMMON.md](CALENDAR-COMMON.md) 2.1(달이 걸친 주). 근태 [주간]의 첫 화면은 목록 표 대신 그 달 화면이다. 12절, 13절의 주간 쪽 기간 단추와 보기 팝업, 목록 찾기 칸, 쪽 이동, 공용 표(`dtCreate` 로 만든 `#awTbl`)는 걷었다(여러 달 찾기는 14절 보고 검색).

- 맨 위 이동 줄: 주간도 일간처럼 `‹ 오늘 › 2026년 11월`. `atNavDate()` 는 월간이 아닌 근태 달력 화면이면 참(일간, 주간)이고, 달은 일간과 같은 `ATT.anchor` 다(`atMove`, `atToday` 는 `atAnchorMove` 뒤 `atLoadMonth`, 주간이면 `awListLoad`). 단축키 ←, →, PageUp, PageDown, Home 도 일간과 같다(`atKeyNav`). 기간 자리 `#navPer` 에는 월간 실적 단추만 남았다(`navPerSync`).
- 근태 창(`?win=attend`, 상단바 없음): 목록 머리 줄 맨 앞에 같은 `‹ 오늘 ›` 와 달 제목(`.aw-mnav`, `#awMTitle`, 제목 글자는 `.scr-title`). 카드에 초점이 있으면 ←, →, Home 이 달을 옮긴다(`awListBind`). 편집에서 [목록]으로 돌아오면 쓰던 주의 달(제목이 토요일이 든 달 기준이면 그 달, `awWeekAnchor`)을 보인다.
- 머리 줄(`.scr-head`): `주간보고` 와 `n주`(그 달 카드 가운데 기록이나 임시 저장이 있는 주 수, 다 읽기 전에는 빈칸), 오른쪽 `작성`(이번 주, 제목은 월요일이 든 달).
- 본문(`#awCards`): `calMonthGrid` 의 줄마다 카드 하나(보고 기간 월~토, 위에서 아래로, `awListMonth`). 왼쪽 제목, 기간 `M/D ~ M/D`, 상태 배지(완료, 작성 중, 미작성). 가운데: 쓰지 않은 주는 `작성`, 글은 있는데 시간이 0이면 흐린 `시간 없음`, 아니면 과제별 시간 막대와 범례. 오른쪽 큰 합계 `32 시간`. 달 합계는 없다(걸친 주를 두 번 세지 않게).
- 제목(정책 2, 3): 임시 저장의 제목(주 고르기로 정한 것), 보낸 기록의 제목, 둘 다 없고 기록이나 임시 저장은 있으면 월요일이 든 달 기준, 아무것도 없으면 보고 있는 달 기준 `calWeekTitle(sun, y, m)`. 처음 쓰는 주(기록도 임시 저장도 없음)를 카드로 열면 그 제목을 `picked` 로 넘겨 편집 화면이 그 제목으로 연다(`awCardOpen` → `awOpen(mon, picked)`, 위젯은 attendOpen payload 의 `picked`, 근태 창과 브라우저는 `awGoWeek(mon, { picked })`). 이미 있는 주는 넘기지 않아 저장된 제목으로 연다. 카드 상태는 그 달 기록을 다 읽은 뒤에만 정한다(읽기 전에는 상태와 막대 자리를 비우고 처음 쓰는 주로 보지 않는다).
- 막대(`awBarModel`, 순수, 2026-12-11 안 C, 근거 [WEEKLY-BAR-UX-REVIEW.md](WEEKLY-BAR-UX-REVIEW.md) 1절, 4.3): 자 끝(`scale`, `awBarScale`)은 카드마다 그 주 합계가 40 이하면 40, 넘으면 `Math.ceil(합계 / 8) * 8`(40.5 와 41~48 은 48, 52 는 56, 60 은 64). 달 단위 척도는 없고 40 자리에 따로 기준선도 없다. 막대는 정확한 시간에서 끝나고 자 끝만 8의 배수다. 과제는 id 로 센다(`awWeekTasks`: 기록은 시간 줄의 `catUid`, 없으면 공식 과제 uid, 그것도 없으면 이름으로 찾은 캘린더 과제 id. 임시 저장은 과제별 블록 `catUid` 나 이름). 과제 전부를 많은 순(같은 시간은 받은 순서)으로 제 색 조각 하나씩 그리고 묶지 않는다(`그 외`, 5개 제한, 5% 기준은 없앴다). 조각은 위치 지정(`left` = 앞 과제까지 누적 / 척도, 폭 = 시간 / 척도), 마지막이 아니면 오른쪽을 2px 덜 그려 틈을 만든다(`gap` 을 쓰지 않아 왼쪽 끝이 정확한 누적 시간이고 마지막 조각은 합계에서 끝난다). 첫 조각 왼쪽, 마지막 조각 오른쪽만 둥글다(3px). 높이 14px, 막대 안 글자 없음, 조각마다 title(이름 시간). 바탕 칸(`.aw-trk`, `--aw-track`)은 폭 = 그 주 근무 시간 / 척도, 근무 시간은 그 카드의 월~금 가운데 `holidayOn` 이 아닌 날 수 x 8(`awWorkHours`, 12/21 주는 성탄절이라 32). 막대 아래 눈금 줄(`awTicksHtml`, `aria-hidden`)은 8시간마다 3px 금(`--aw-tick`)과 숫자(`--fs-micro`, `--faint-text`), 0 은 쓰지 않고 끝 숫자는 오른쪽 맞춤(금은 `calc(100% - 1px)`). 색은 달력과 같은 과제 색(`awProjColor(name, key)`, id 로 먼저 찾는다). 막대 `role="img"` 의 `aria-label` 은 `과제별 시간: 이름 n시간, ...`(과제 전부). 그린 뒤 재는 일(`awListFit`, `awLegendFit`, `.aw-sl`, `.fit`, 창 크기 재기)은 걷었다.
- 색 겹침 빗금(`awTexKeys`, `awCardColors`): 과제 색을 id 로 찾는 목록(`awColorList`: 근태 창이 아니면 `atBuildProjects()`, 근태 창은 `awProjects()`)의 순서에서 앞 과제와 같은 색이거나 OKLab 거리(x100)가 5 미만이면 뒤 과제에 빗금(`.aw-tex`, 막대 조각과 범례 점). 과제 색은 바꾸지 않는다. `awListRender` 가 한 번 그릴 때 한 번 계산해 카드마다 넘긴다.
- 범례: 과제 전부를 막대와 같은 순서로(범례 n번째 = 막대 n번째 조각, `data-awi`). 격자 `repeat(auto-fill, minmax(150px, 1fr))`, 항목은 점(`.at-dot`), 이름(말줄임, 전체 이름 title), 오른쪽 맞춘 시간(`.aw-lh`). 두 줄 제한, `+n`, `그 외` 펼치기(`AWL.open`, `.aw-lo`, `.aw-lmore`, `.aw-all`)는 없앴다. 범례 항목에 마우스를 올리면 그 조각만 진하고 나머지는 불투명도 .28(`awBarHl`, `awListBind` 상자에 위임, 자리와 크기는 그대로). 범례와 막대는 누르는 것이 아니다.
- 테마 값: `--aw-track` 밝게 `#eceff5`, 어둡게 `#283147`, 포레스트 `#e7eee9`, 세피아 `#ede4d2`, 고대비 `#e0e0e0`(패널 대비 1.15~1.32, 어떤 과제 색보다 옅다). `--aw-tick` 밝게 `#818a9e`, 어둡게 `#6b7588`, 포레스트 `#7c8b81`, 세피아 `#968060`, 고대비 `#555555`(패널 대비 3.46, 3.49, 3.58, 3.51, 7.46, 마우스 올림 바탕 대비도 3:1 이상). 검토 문서는 `--faint` 와 같은 값이라 했으나 고대비 말고는 패널 대비 3:1 이 안 돼(2.38~2.77) 같은 계열에서 한 단계 진하게 했다.
- 높이: 가운데 칸 `.aw-cm` 최소 높이 71px(막대 14, 눈금 줄 15, 범례 두 줄 33 과 간격, 창 720px 과 1024px, 600px 에서 잰 값). 700px 아래 쌓임도 71px. 과제 4개 이하 주는 읽는 중과 다 읽은 뒤가 같은 높이(카드 97px, 쌓임 143px)이고, 미작성 카드도 그만큼 커진다. 막대가 있는 가운데 칸(`.aw-cmb`)은 위에 붙어 범례가 한 줄이어도 막대 높이가 카드마다 같다.
- 데이터: 그 달 첫 줄 월요일부터 끝 줄 토요일까지 `reportWeeklyList` 한 번(`awRowsFetch`, 겹침을 찾으려고 시작 쪽 한 주 더, 걸친 주 포함), 이 PC 임시 저장(`awDraftList`). 임시 저장이 있으면 그 시간(편집 화면이 여는 것), 아니면 기록의 시간 줄(없으면 글의 `[과제] : n`). 다 읽은 달은 `AWL.ym`.
- 카드 누름과 키: 카드 아무 데나(막대와 범례 포함) 누르면 그 주 편집을 연다. 카드 사이 위아래 화살표(Tab 자리는 카드 하나), Enter 와 Space 로 열기. 다시 그려도 초점은 같은 주 카드로 돌아오고, 달을 옮겼으면 새 달의 처음 카드로 간다.
- 좁은 창(700px 아래): 카드 안이 위아래로 쌓인다(제목, 기간, 상태와 합계가 위, 막대와 범례가 아래).
- 시험: `attendance-weekly-web`((U) 막대 모양(척도 32→40, 40→40, 40.5→48, 41→48, 47→48, 52→56, 60→64, 합계 0 은 빈 막대, 조각 수 = 과제 수, 정확한 누적 비율, 끝 = 합계/척도, 안정 순서), 근무 시간(공휴일 낀 주), 눈금 숫자, 과제 id 세기, (W) 월별 카드와 막대(조각 자리와 폭, 바탕 칸, 눈금, aria-label), 범례가 과제 전부와 시간이고 막대와 같은 순서, 같은 색 과제의 빗금(시험 자료에 일부러 같은 색과 거리 5 미만), 펼치기와 `+n` 없음, 범례 마우스 강조, 범례를 눌러도 편집, 걸친 주가 두 달에서 같음, (W) 처음 쓰는 걸친 주의 제목과 키보드, (B) 카드로 연 편집 제목, (A) 빈 달과 근태 창 ‹ 오늘 › 와 단축키, 변이 F23-1(척도 올림을 빼면 척도 검사가 잡는다, 2026-12-11), F23-2~4, F23-5(빗금을 빼면 잡는다, 2026-12-11)), `same-name-attend`(범례 이름이 통상명칭), `topbar-nav-search`(이동S④, 이동R④, 이동R⑤, 변이S, 변이R⑤), `attend-summary`(정적, (B) 그 달 범위 읽기), 실DB 루프 `loop-attendance-weekly`(W1 카드, W4 2099년 12월 카드).
