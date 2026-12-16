## 단계 C(근태 창)와 단계 D(다른 사람 일정 창) 설계

구현했다(2026-12-16). 결과, 설계와 달라진 것, 시간은 [WEB-SPLIT.md](WEB-SPLIT.md) 의 3.CD 에 있다. 아래는 설계 때의 글 그대로다.

기준은 72bd1aa(단계 B 둘째 걸음 뒤)의 `web/core.js`, `web/main.js`, `web/main.css`, `task-calendar-prototype.html` 이다. 줄 번호는 모두 그 판의 것이다. 분석 도구와 결과는 개발 PC 스크래치패드 `split3\` 에 있고(아래 "도구와 결과물"), 저장소 빌드와 시험은 그 도구에 기대지 않는다.

### 1. 지금 모양

- 근태 창(`?win=attend`)과 열람 창(`?peerwin=1`)은 메인 문서(index.html + core.js + main.js, 약 2.96MB)를 그대로 연다. 부팅 구역(main.js 19883~19932)이 하나라서 두 창 모두 숨은 메인 화면(달력, 과제 탭, 근태 탭)을 다 그린 뒤 `peerWinBoot()`, `attendWinBoot()` 로 갈라진다.
- 열람 창은 그 안에 프레임(`mountPeerFrame`, main.js 2100 의 `location.pathname + '?peer=1'`)으로 같은 문서를 한 번 더 띄운다(이중 부팅). 부모는 프레임의 `__applyState`, `__peerSetMine`, `peerViewNow` 를 부르고, 프레임은 `window.parent.__openUrl` 만 부른다. 호스트는 프레임에 아무것도 보내지 않는다.
- 창 판정은 `web/winmark.js` 한 곳(PEER, PEERWIN, ADMINWIN, ATTENDWIN)이다. 호스트로 나가는 명령은 core.js 의 `hpost` 가 창별 허용 목록(PEER_SILENT_CMD 37줄, PEERWIN_CMD 57줄, ATTENDWIN_CMD 86줄)으로 거른다.
- 근태 보고 화면(#atEd, #awList, #awEd)은 근태 창만의 것이 아니다. 브라우저 모드(!HOST)의 메인 창은 그 자리에서 `atShowEditor` 로 열고(main.js 10890, atOpen), 근태 탭의 주간 목록(awList)도 메인이 쓴다. 그래서 근태 코드는 메인과 근태 창이 함께 읽는 파일이 되어야 한다.

### 2. 분류 기준

main.js 최상위 문장 1,959개(core.js 213개는 다시 가르지 않는다)를 다섯 환경에서 도달 그래프로 따라갔다. M 메인(위젯), B 메인(브라우저), T 근태 창, W 열람 창, F 열람 프레임이다.

- 뿌리: 각 창이 가른 뒤에 돌릴 부팅 문장(목표 부팅), 그 창 문서의 마크업에 붙는 핸들러, 호스트가 그 창에 보내는 함수(T: `__attendWinOpen`, `__attendWinActivated`, `__attendWinHidden`, `__winCloseRequest`, `__attendSource`, `__netcus*`, `__report*Saved`, `__versionGate`, `__hostReply`. W: `__peerWinOpen`, `__peerWinActivated`, `__versionGate`, `__hostReply`, 프레임이 부르는 `__openUrl`. F: 부모가 부르는 `__applyState`, `__peerSetMine`, `peerViewNow`).
- T, W, F 에서는 `pcOn()`, `atOn()` 같은 탭 술어를 거짓으로 본다(그 창들은 탭이 늘 개인이다).
- 따라가지 않는 것: `pushReminders`(T, W 는 hpost 가 reminderSync 를 버리고 F 는 PEER_SILENT_CMD), T, W 의 `keyNavMain`, `keyEscapeMain`. 끊는 것(CUT)은 손 풀이로 적었다(4절).
- bindMain(9579~10181)은 하위 문장 139개를 따로 따졌다. 그 창 DOM 에 있는 id 를 만지는 문장만 그 창 몫이다.
- 파일: T, W, F 중 둘 이상이 닿으면 base. T 만 닿으면 attend, W 만 peer, F 만 cal(메인도 닿든 안 닿든, 배치안 L2). 나머지는 main.
- 로드 순서 맞추기: 메인 창이 로드할 때 실행하는 문장이 더 뒤 파일의 이름을 부르면 그 이름을 앞 파일로 당긴다. 이 처리로 `BrowserPlatform` 이 attend 로, `uid`, `LS_KEY`, `load`, `defaultState`, `ensureDefaultTasks`, `dropLegacyReportPrefs`, `normTodos` 가 cal 로 왔다(map.json note 의 "당김"). 당긴 뒤 순서 문제(TDZ)는 0건이다.

도달 결과(main.js 바이트, 목표 부팅 기준, 괄호는 지금 부팅 그대로일 때): 근태 창 287,271(377,810), 열람 창 61,631(225,674), 프레임 177,516(296,772). 어느 창도 부르지 않는 문장이 33개(약 37.6KB, renderMonthGrid 등) 있다. 지우는 것은 이번 범위 밖이다.

### 3. 파일 배치안과 크기

추천은 L2 다.

| 파일 | 내용 | 메인 | 근태 창 | 열람 창 | 프레임 |
|---|---|---|---|---|---|
| core.js | 지금 그대로(관리 창도 읽음). bind() 에 갈래 둘 | O | O | O | O |
| base.js | 근태 창, 열람 창, 프레임 중 둘 이상이 쓰는 것 | O | O | O | O |
| cal.js | 달력 그리기(메인과 프레임) + 프레임 전용 | O | | | O |
| attend.js | 근태 보고 화면(메인과 근태 창) + 근태 창 전용 | O | O | | |
| peer.js | 사람 고르기(메인과 열람 창) + 열람 창 전용 | O | | O | |
| main.js | 메인 전용 + 메인 부팅 | O | | | |
| attendwin.js, peerwin.js, peerframe.js | 그 창 부팅 줄만(151, 122, 498 바이트) | | 각각 | 각각 | 각각 |

L1 은 창 전용 코드를 창 파일로 보낸다(attendwin 12,155, peerwin 7,151, peerframe 10,612). 각 창이 메인보다 약 12KB, 7KB, 10KB 덜 읽지만 메인은 그 파일들을 읽지 않으므로 옛 주소(`index.html?win=attend` 등)로는 더 이상 돌지 않는다. L2 는 창 전용 코드가 메인도 읽는 파일에 있어서 옛 주소가 그대로 돈다(dry-run 확인). 그래서 시험 48개를 한 번에 옮기지 않고 나눠 옮길 수 있다. 차이가 30KB 남짓이라 L2 를 권한다. 시험을 다 옮긴 뒤 L1 로 가는 것은 따로 판단한다.

JS 크기(바이트, L2): core 171,317, base 22,184, cal 252,742, attend 368,741, peer 77,772, main 1,539,420.
CSS 크기(바이트): core.css 73,094(그대로), base 19,383(122규칙), cal 55,001(358), attend 44,185(361), peer 9,906(74), main 140,632(1,092).

창별로 처음 읽는 양(html + js + css + winmark.js, 바이트):

| 창 | 지금 | 가른 뒤(L2) | 비율 |
|---|---|---|---|
| 메인 | 2,955,296 | 2,960,234 | 그대로(파일 수만 는다) |
| 근태 창 | 2,955,296 | 718,451 | 24% |
| 열람 창(껍데기) | 2,955,296 | 377,767 | 13% |
| 열람 프레임 | 2,955,296 | 607,859 | 21% |
| 열람 창 합(껍데기 + 프레임) | 5,910,592 | 985,626 | 17% |
| 관리 창(참고, 단계 B) | | 600,619 | |

읽는 순서: 메인 core, base, cal, attend, peer, main. 근태 창 core, base, attend, attendwin. 열람 창 core, base, peer, peerwin. 프레임 core, base, cal, peerframe. CSS 도 같은 순서(창 부팅 파일 몫은 없다).

TDZ 검사: 각 창 순서대로 최상위 문장을 놓고, 로드 때 실행되는 문장이 아직 안 읽힌 파일의 let, const, class 를 건드리는지 따졌다. 당기기 전에는 메인에서 두 곳(Platform 이 BrowserPlatform, state 가 load 묶음)이 걸렸고 당긴 뒤 0건이다. 근태 창, 열람 창, 프레임은 0건이다.

### 4. 걸리는 곳과 풀이

모두 14곳이다. 안 풀면 동작이 바뀌는 것 10곳(dry-run 이나 읽기로 확인), 안 타는 갈래라 가드만 권하는 것 4곳. 자세한 것은 handwork.json.

| id | 곳 | 무엇 | 풀이 |
|---|---|---|---|
| H-B1 | core.js 1946 bind() | bindCal, bindPeer 갈래가 없다 | typeof 두 줄(bindHead, bindCal, bindMain, bindPeer, bindAdmin, bindTail 순) |
| H-B2 | main.js 9579~10181 bindMain | 하위 139개: bindCal 42, bindMain 96, bindPeer 1 | map.json parts.to 대로 옮긴다. document 수준 리스너 등록 순서는 원래와 같다(아래) |
| H-B3 | main.js 9709~9718 | 한 덩어리에 메인 몫(#btnPeerPick, #btnPeerPickFold)과 열람 창 몫(#pvSwitch, #pvFav). 메인 몫이 bindMain 지역 함수 closeMore(9684)를 부른다 | 둘로 나눈다. dry-run: 나누지 않으면 메인의 ⋯ 메뉴 다른 사람 일정에서 `closeMore is not defined` |
| H-B4 | main.js 19883~19932 부팅 | 부팅 구역 하나 | 창 파일에 그 창 부팅만. 메인 구역의 PEERWIN, ATTENDWIN 갈래는 시험을 다 옮길 때까지 남긴다 |
| H-C1 | core.js 1997 bindTail | 근태 창 Esc 가 keyEscapeMain(cal, 근태 창은 안 읽음)을 못 찾아 아무 일도 안 한다 | attend.js 에 근태 창 hook(예: keyEscapeWin 이 atEscape 를 부른다), 또는 H-D2 와 함께 keyEscapeMain 을 base 로 내리고 가드. dry-run: 가르기 전 Esc 에서 window.close 1번, 가른 뒤 0번 |
| H-C2 | main.js 14703 awInit | 주간 목록 click 의 [data-atkind] 가 atKindSet(main) | 근태 창 문서에 data-atkind 가 없어 안 탄다. typeof 가드 권장 |
| H-D1 | main.js 2100 mountPeerFrame | `location.pathname + '?peer=1'` | `'peerframe.html?peer=1'`. dry-run: 안 고치면 /web/peer.html?peer=1(껍데기를 다시 띄움) |
| H-D2 | main.js 10183~10196 keyEscapeMain | cal 로 가는데 pcEscape(main), atEscape(attend) 를 부른다 | typeof 가드, 또는 프레임 몫만 cal 에 두고 나머지는 main hook. dry-run: 프레임에서 아무것도 안 열린 채 Esc 에 `pcEscape is not defined` |
| H-D3 | main.js 10153 #sInput | 과제 검색 범위면 pcsSchedule(main) | 프레임엔 과제 검색이 없다. 가드 권장 |
| H-D4 | main.js 10161~10162 #sResults | pcsGo, atsGo(main) | 과제, 근태 검색 결과에만 있는 줄. 가드 권장 |
| H-D5 | main.js 810 부근 __applyState | try 안의 pushReminders(main) | 예외를 try 가 삼켜 결과는 같다. typeof 가드로 바꾸기를 권함 |
| H-X1 | widget/AppWindow.cs 50, 70 | 창 주소 | Peer `https://tcapp.local/web/peer.html?peerwin=1`, Attend `https://tcapp.local/web/attend.html?win=attend` |
| H-X2 | tests/ | 창 주소로 부팅하는 시험 48개 | 5절 |
| H-S1 | main.css 2318, 2319 | `.as-view` 는 main 으로, 바로 뒤 @media 의 `.aw-listv,.as-view` 는 attend 로 간다. 메인은 attend.css 를 먼저 읽으므로 760px 이하에서 #atSum 여백이 바뀐다 | 2318 을 attend 로 같이 보낸다 |

도구가 뽑은 원자료(handwork.json 의 tool): 끊은 곳(cut) 5, 순서(order) 0, typeof 가드로 부르는 다른 파일 이름(guarded) 3(core bind 의 bindMain, applyTheme 의 pushReminders, bindTail 의 keyEscapeMain 과 keyNavMain), 글에 다른 파일 이름이 있지만 죽은 갈래인 곳(mention) 50문장 122이름, core 가 main 이름을 부르는 곳(coreCross) 3(connNoteCatalog, vgUnsaved, vgShow, 단계 B 에서 이미 가드).

bindMain 을 가를 때의 리스너 순서: document 에 거는 갈무리(capture) keydown 중 stopImmediatePropagation 을 쓰는 것이 셋이다. 9598 의 timeFieldAll(8850, 시간 고르기 팝업이 열렸을 때 Esc, main), 9624(사진 보기가 열렸을 때 Esc, cal), 10050(main). bindCal 을 먼저 부르면 9624 가 9598 보다 먼저 등록된다(원래는 9598 이 먼저). 시간 고르기 팝업과 사진 보기가 동시에 열린 채 Esc 를 누를 때만 무엇이 먼저 닫히는지가 바뀐다. 드문 경우지만 원래대로 두려면 9624 를 bindCal 의 맨 끝이 아니라 core bindTail 앞에서 따로 부르는 작은 함수로 빼거나, 9598 을 bindCal 앞에 두는 갈래(H-B2 에 포함)로 푼다. 9624 와 10050 의 상대 순서는 그대로다. bindFilterbar(9787, cal)의 resize 와 9642, 10062(main)의 resize 는 서로 막지 않아 순서가 상관없다.

스타일 순서 위험: 창별 정적 마크업에서 같은 요소, 같은 속성을 두고 이기는 선언이 원래(main.css 한 파일 순서)와 가른 뒤(파일 순서)에 달라지는 곳을 셌다. 메인 1건(H-S1), 근태 창, 열람 창, 프레임 0건. 가른 뒤 창이 읽지 않는 파일의 규칙이 그 창에 그려진 요소(부팅과 시나리오 뒤의 동적 요소 포함)에 맞는 곳도 0건이다. 시나리오 밖에서 스크립트가 만드는 요소는 다 보지 못했다(7절).

### 5. 시험과 호스트

창 주소로 부팅하는 시험(tests/ 의 `[?&]win=attend`, `[?&]peerwin=1`, `[?&]peer=1` 을 grep, 다른 담당이 tests/ 를 고치는 중이라 중간 상태일 수 있다):

- `?win=attend` 17개, `?peerwin=1` 19개, `?peer=1` 30개, 합집합 48개. 이 중 실위젯 루프(loop-*.mjs) 12개.
- 실위젯 루프는 CDP 대상 주소를 정규식으로 고른다(예: loop-attendance.mjs 99 `isAttendUrl`, loop-peer-frame.mjs 185 `isPeerWinUrl`, 896 `iframe[src*='peer=1']`). 새 주소(web/attend.html?win=attend, web/peer.html?peerwin=1, web/peerframe.html?peer=1)도 질의 문자열이 같아서 대부분 그대로 맞는다. `index.html?win=attend` 처럼 파일 이름까지 적은 jsdom 시험은 10개(attend-settings, attend-tabs, attendance-web, attendance-weekly-web, category-list-groups, report-hours-v22, report-preset, web-split, weekly-blocks, writing-assist)다.
- 시험 도우미가 메인 문서 한 장을 inline 해 주소만 바꿔 띄우는 시험은 L2 면 가른 뒤에도 그대로 돈다. 새 창 문서로 옮기는 것은 창마다 대표 시험부터 한다.

호스트(C#): AppWindow.cs 의 Url 두 줄(H-X1). WinKind 의 OpenFn, ActivatedFn, HiddenFn, ReuseOnClose, AskBeforeClose 는 그대로다. MainWindow.WriteWebAssets 와 csproj 는 web/** 를 이미 싣는다. 메시지 출처 검사(MainWindow.xaml.cs 633)는 `https://tcapp.local/` 접두사라 그대로 맞는다.

### 6. 이중 부팅 없애는 길

(가) 프레임 없이 열람 창 문서가 달력을 직접 그린다.
- 바꿀 곳: mountPeerFrame, closePeerFrame(2136), pvWatchMine 의 프레임 접근, 부모가 부르던 `__applyState`, `__peerSetMine`, `peerViewNow` 를 같은 문서 안의 호출로.
- 위험(코드 근거):
  - 창 판정이 겹친다. PEER 와 PEERWIN 이 동시에 참이 된다. `openMemoLink`(main.js 24)의 PEER 갈래가 `window.parent.__openUrl` 을 부르는데 프레임이 없으면 parent 가 자기 자신이라 PEERWIN 의 openMemoLink 로 되돌아간다.
  - hpost(core.js 2097~2112)는 PEER 면 거의 다 봉인하고 PEERWIN 이면 허용 목록으로 거른다. 한 문서에서 둘이 부딪혀 peerSchedule, membersGet 이 막히거나 봉인이 풀린다.
  - 사람을 바꿀 때 문서를 통째로 없애 남의 자료를 지우는 장치(closePeerFrame 의 주석: 숨기기만 하면 남의 데이터를 실은 문서가 살아 있다)를 잃는다. state, view, DP, filterCats 같은 전역을 손으로 비워야 한다.
  - 저장: save()(730)는 PEER 면 peerRevert 로 막는다. 한 문서면 이 막음이 열람 창 껍데기 쪽 코드에도 걸리고, 보기 설정 저장(calViewKey 4306, calDensityKey 4148, viewStoreKey 3746 등)이 메인과 같은 localStorage 키를 쓰는지 하나씩 다시 따져야 한다.
  - 스타일: body[data-peer] 허용 목록(main.css 985~1028)과 html[data-peerwin] 숨김(1035)이 한 문서에서 부딪힌다.
- 판단: 이득(프레임 문서 하나 줄이기, 약 0.6MB)에 비해 격리를 다시 만드는 일이 크다. 권하지 않는다.

(나) 프레임은 두고 창 껍데기를 작게, 프레임도 작은 전용 문서로.
- 바꿀 곳: web/peer.html(core, base, peer, peerwin), web/peerframe.html(core, base, cal, peerframe), mountPeerFrame 주소(H-D1), AppWindow Url. 부모와 프레임 사이 계약(`__applyState`, `__peerSetMine`, `peerViewNow`, `__openUrl`, body dataset 관찰)은 그대로다.
- 격리는 지금과 같다. 프레임은 여전히 별도 문서(같은 출처라 localStorage 는 지금처럼 메인과 공유, 쓰기는 PEER 갈래가 막는다), 사람을 바꾸면 문서를 없앤다.
- 효과: 열람 창이 읽는 양 5.91MB 에서 0.99MB. 프레임은 메인 달력 코드(cal)를 그대로 쓴다.
- 추천: (나).

(다) 그 밖: 프레임만 작게 하고 껍데기는 메인 문서로 두기(이득 절반), 또는 프레임 대신 Shadow DOM 이나 별도 WebView2(호스트 일이 커진다). 권하지 않는다.

### 7. 검증 방법과 dry-run 결과

dry-run(`dryrun3.mjs`, jsdom, 손 풀이 전, 결과 `dryrun.out`)은 지도대로 기계적으로 가른 파일(core bind() 갈래 둘과 창 부팅 줄만 더함)을 창 문서로 묶어 부팅하고, 가르기 전 문서와 같은 시나리오를 돌려 오류, 첫 명령, 걸음마다 나간 명령, window.close 횟수, 끝 상태를 비교한다.

- 메인(위젯, 브라우저): 부팅 오류 0, 첫 명령 reminderSync, userSessionGet, ready, loadProjects, loadCodes 로 같다. 다른 점은 ⋯ 메뉴 다른 사람 일정의 closeMore(H-B3) 하나.
- 근태 창: 부팅 오류 0, 첫 명령 attendWinReady 같음, 일간, 주간 열기, 탭, 출처, 저장 알림, 버전 막힘 모두 같은 명령. 다른 점은 Esc(H-C1) 하나.
- 열람 창: 부팅 오류 0, 첫 명령 peerWinReady 같음. 프레임 주소가 /web/peer.html?peer=1(H-D1).
- 프레임: 부팅 오류 0, 격자 42칸과 배너, peerViewNow 값이 같음. 다른 점은 아무것도 안 열린 Esc 의 pcEscape(H-D2) 하나.
- 옛 주소: 가른 메인 index.html 을 ?win=attend, ?peerwin=1, ?peer=1 로 열어도 가르기 전과 같다(L2).
- 글 보존(`verify3.mjs`): 가른 파일들의 최상위 문장과 bind 몸 문장을 모으면 원래 main.js 2,097개가 빠짐없이 있고 각 파일 안 순서도 원래 순서다. 더한 것은 창 부팅 줄 셋뿐이다.

본 작업 때 걸음마다 할 검증: 위 dry-run 을 시험으로 옮긴 것(창 문서마다 부팅 오류 0, 첫 명령), 바뀐 화면의 관련 시험, 실위젯 루프(loop-attendance, loop-attendance-weekly, loop-peer-frame), 마지막에 TC_TEST_STRICT=1 전체 한 번.

부팅 시간(화면 없는 Edge `--headless=new`, 로컬 http 서버, 가짜 호스트, 7회 중앙값, 첫 열기 1회는 캐시 데우기로 버림. 실위젯 값이 아니다. 열람 창 가른 뒤에는 H-D1 만 적용):

| 창 | CPU | 가르기 전 | 가른 뒤 | 버린 첫 열기(전, 뒤) |
|---|---|---|---|---|
| 근태 창(준비 알림 + 일간 열기 그리기) | 1배 | 82 | 69 | 163, 99 |
| 근태 창 | 6배 감속 | 723 | 548 | 882, 602 |
| 열람 창(준비 알림 + 프레임이 그 사람 일정을 그릴 때까지) | 1배 | 156 | 121 | 394, 299 |
| 열람 창 | 6배 감속 | 1,184 | 869 | 1,288, 1,053 |

단위는 ms. 열람 창은 껍데기 준비가 절반쯤 줄지만(6배 350 에서 162) 프레임 쪽(675 에서 707)은 줄지 않았다. 가르기 전에는 프레임이 부모와 같은 파일을 읽어 컴파일 캐시를 같이 쓴 것으로 보인다(추정, 확인하지 못함). 실위젯의 근태 창은 닫아도 숨겨 두고 다시 쓰므로(ReuseOnClose) 이득은 첫 열기에서 난다.

### 8. 걸음 나누기와 규모

단계 C(근태 창), 세 걸음:
- C1 main.js 를 L2 대로 가른다(base, cal, attend, peer, main). index.html 은 다섯 파일을 읽는다. 손 풀이 H-B1, H-B2, H-B3, H-S1. 메인 동작은 그대로여야 한다. 이 걸음이 C 와 D 공통의 큰 걸음이다(옮기는 문장 약 1,000개, 기계 가르기 도구로).
- C2 web/attend.html 과 attendwin.js, H-C1, H-C2, AppWindow Attend Url. 근태 시험 대표 몇 개를 새 문서로.
- C3 나머지 근태 시험 옮기기(17개 중 필요한 것), 실위젯 루프 loop-attendance 둘.

단계 D(열람 창), 세 걸음:
- D1(C1 에 포함) 파일 가르기는 이미 끝나 있다.
- D2 web/peer.html, peerwin.js, web/peerframe.html, peerframe.js, H-D1~H-D5, AppWindow Peer Url.
- D3 열람 시험 옮기기(19개, 30개 중 필요한 것), loop-peer-frame.

손 풀이는 14곳(필수 10). 시험은 합집합 48개가 창 주소를 쓰지만 L2 면 옛 주소가 돌아서 꼭 옮길 것은 창 문서를 직접 재는 것(web-split.test.mjs 등)과 파일 이름까지 적은 jsdom 시험 10개 정도다(추정).

### 9. 먼저 할 것과 한 밤 범위

- C 를 먼저 한다. 근태 창은 프레임이 없어 계약이 단순하고, 손 풀이가 Esc 하나뿐이며, 실위젯 루프(loop-attendance)로 바로 확인된다. 다만 C1(파일 가르기)은 D 와 공통이라 C 안에서 끝낸다.
- 한 밤(약 5시간)에 안전하게: C1, C2, C3. 남는 시간에 D2 를 시작해도 되지만 D 는 프레임 계약, 열람 시험 수, 루프(loop-peer-frame 은 길다)가 있어 다음 밤에 따로 두기를 권한다.
- 위험이 큰 것: C1 의 bindMain 셋 가르기(H-B2, H-B3)와 CSS 한 건(H-S1). 메인 화면 시험 전체가 여기에 걸린다.

### 10. 확인하지 못한 것

- 실위젯에서 창을 열어 보지 않았다(분석 규칙상 위젯을 띄우지 않았다). 시간은 화면 없는 Edge 값이고 실위젯 값이 아니다.
- 열람 프레임이 위젯 안에서 chrome.webview 를 갖는지(HOST 참인지)는 코드 주석으로만 판단했다. 프레임 부팅의 HOST 갈래(bootUserSession, 투명도, 부팅 뼈대)는 가르기 전 부팅을 그대로 옮겼다.
- 스크립트가 시나리오 밖에서 만드는 요소(팝오버, 토스트 종류별, 근태 설정 창 안쪽 등)의 스타일 빠짐은 다 보지 못했다.
- InlineWebAssets(NavigateToString 폴백)가 보조 창에도 쓰이는지 확인하지 못했다.
- tests/ 는 다른 담당이 고치는 중이라 시험 수는 그 시점 값이다.
- 프레임 문서 부팅 시간이 줄지 않은 까닭(컴파일 캐시 공유)은 추정이다.

### 도구와 결과물(스크래치패드 split3\)

- `config3.mjs`(창 환경, 뿌리, 끊는 곳), `graph3.mjs`(도달), `split3.mjs`(가르기, SPLIT_LAYOUT=L1 로 L1), `css3.mjs`(CSS 가르기), `html3.mjs`(창 문서), `handwork3.mjs`(걸리는 곳 원자료), `handwork-write.mjs`, `mapwrite3.mjs`, `cssorder3.mjs`(스타일 순서), `verify3.mjs`(글 보존), `dryrun3.mjs`(jsdom), `cap3/timing3.mjs`(화면 없는 Edge).
- `map.json`(최상위 문장 2,172개: file, start, end, names, bucket, reachedBy, loadTime, note, bindMain 은 parts), `map-css.json`(규칙 2,007개), `map-html.json`, `handwork.json`, `dryrun.out`, `css-order-risk.json`, `timing.json`, `out/`(가른 결과).
