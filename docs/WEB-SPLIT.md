# 화면별 파일 나누기 (WEB-SPLIT)

상태: 단계 A 커밋(2c93159), 단계 B 첫 걸음 커밋(ce0f120), 둘째 걸음(파일 가르기, 3.B.8) 구현(2026-12-15, 커밋 전, 실위젯 확인 전). 둘째 걸음 커밋(72bd1aa). 셋째 걸음(시험을 실제 창 문서로, 3.B.9) 2026-12-15, 커밋 전, 실위젯과 실DB 루프 확인 전. 단계 C, D(3.CD) 구현(2026-12-16, 커밋 전, 실위젯과 실DB 루프 확인 전). 브랜치 feat/web-split.

## 1. 왜 하는가

따로 뜨는 창(관리, 다른 사람 일정, 근태)은 창마다 브라우저가 따로 붙는다. 지금은 어느 창이든 `task-calendar-prototype.html` 한 파일(3.3MB: 스타일 364KB, 화면 요소 약 4,300개, 스크립트 2.7MB)을 통째로 읽고 실행한다. 관리 창 하나를 띄우려고 앱 전체를 한 번 더 켜는 셈이다.

측정(2026-12-14, 개발 PC, 클릭부터 내용이 보일 때까지, 괄호는 렌더러 CPU 6배 감속):

| 창 | 지금 |
|---|---:|
| 관리 | 350ms (1,879ms) |
| 다른 사람 일정 | 439ms (2,445ms) |
| 근태 첫 열기 | 315ms (1,522ms) |

창과 브라우저를 만드는 데는 약 60ms 뿐이고, 나머지는 스크립트 해석과 실행, 쓰지 않는 화면의 스타일과 배치 계산이다. 같은 날 Codex 가 빌드 때 관리용 부분만 잘라 내는 실험(codex/admin-optimized)으로 관리 창이 감속 조건 2,188ms 에서 910ms 가 되는 것을 확인했다. 효과는 확인됐지만 그 방식은 원본을 한 파일로 둔 채 빌드 때 추출기(Node 필요)가 잘라 내는 우회책이라 쓰지 않는다.

## 2. 무엇을 하는가

**소스 자체를 화면별 html, css, js 로 나눠 두고, 각 창은 자기 파일만 읽는다.** 빌드 때 가공하는 단계는 없다. 위젯은 파일을 그대로 전달한다. 폐쇄망은 지금처럼 clone 해서 빌드한다(Node 불필요).

미리 띄워 두기, 닫은 창 숨겨 두기는 이 작업의 범위가 아니다.

### 2.1 파일 배치(목표)

```
task-calendar-prototype.html   메인 화면(화면 요소와 파일 연결만)
web/core.css  web/core.js      모든 화면이 함께 쓰는 것(테마, 단추와 창 모양, 위젯 통신, 공용 함수, 버전 관문)
web/main.css  web/main.js      메인 화면(달력, 과제, 팝업)
web/admin.html web/admin.css web/admin.js     관리 창
web/attend.html web/attend.css web/attend.js  근태 창(부팅은 web/attendwin.js)
web/peer.html  web/peer.css  web/peer.js      다른 사람 일정 창(부팅은 web/peerwin.js)
web/peerframe.html web/peerframe.js           다른 사람 일정 창 안의 달력 프레임
web/base.css web/base.js, web/cal.css web/cal.js   여러 창이 함께 쓰는 것과 달력(창별 조합은 3.CD.1)
```

- 각 화면은 "core + 자기 것" 을 읽는다. 같은 코드를 두 파일에 복사하지 않는다.
- 메인 파일 이름과 위치는 그대로 둔다(브라우저로 바로 열 수 있어야 하고, 문서와 설치 스크립트가 이 이름을 쓴다). 상대 경로 `web/...` 로 연결한다.
- 여러 화면이 쓰지만 모두는 아닌 것(예: 공용 달력 계산)은 필요해질 때 따로 파일로 뺀다(`web/cal.js` 등). 미리 잘게 쪼개지 않는다.

### 2.2 위젯 전달

- `web/` 과 메인 html 을 실행 파일에 포함한다(지금 html 하나를 포함하는 것과 같은 방식).
- 켤 때 지금처럼 새 폴더(`app/v<시각>`)에 `index.html` 과 `web/` 을 풀고 `tcapp.local` 로 매핑한다. 모든 창이 같은 출처라 localStorage 가 하나인 점은 그대로다.
- 창 주소: 관리 `web/admin.html?win=admin`, 근태 `web/attend.html?win=attend`, 다른 사람 일정 `web/peer.html?peerwin=1`. 아직 나누지 않은 창은 지금 주소(`index.html?...`)를 쓴다.
- 파일로 전달하므로 브라우저가 스크립트 해석 결과를 저장해 다시 쓴다(지금은 html 안에 든 스크립트라 매번 처음부터 해석한다).

### 2.3 시험

- 시험 도우미 `loadAppSource()` 가 나뉜 파일을 한 문서로 합쳐 돌려준다(스타일 하나, 화면 요소, 스크립트 하나). 기존 시험은 이 합친 글을 본다. 합치는 순서는 한 곳에서만 정한다.
- 파일 이름을 직접 읽는 시험(15개)은 도우미를 쓰게 고친다.
- 새 시험: 각 창의 html 을 **자기 파일만으로** 띄웠을 때 오류 없이 부팅하고, 보내는 명령이 지금과 같은지 본다. 합친 문서에서만 도는 코드를 잡는 관문이다.
- 실위젯: `dist/rehearsal/run-loops.ps1` 전체와 창별 캡처 대조.

## 3. 단계

한 번에 다 가르지 않는다. 단계마다 관련 시험, 실위젯, 측정을 거쳐 커밋한다.

| 단계 | 내용 | 기대 |
|---|---|---|
| A | 구조 그대로 파일만 밖으로: 스타일과 스크립트를 `web/app.css`, `web/app.js` 로 옮긴다. 위젯 전달, 설치, 시험 도우미를 여러 파일에 맞춘다. 동작 변화 없음. | 모든 창이 해석 결과 재사용 |
| B | 관리 창 분리: `core`, `admin`, `main` 으로 가른다. 관리 창은 `web/admin.html`. | 관리 창 감속 조건 1초 안팎 |
| C | 근태 창 분리 | 근태 첫 열기 단축 |
| D | 다른 사람 일정 창 분리, 같은 문서를 창 안에서 한 번 더 띄우는 구조 정리 | 가장 느린 창 단축 |

단계 A 가 끝나면 `app.css`, `app.js` 는 이후 단계에서 `core`, `main` 등으로 갈라져 없어진다.

### 3.0 단계 A 결과(2026-12-14)

- 파일: `<style>` 안의 글은 `web/app.css`, `<script>` 안의 글은 `web/app.js` 로 글자 그대로 옮겼다. 메인 html 은 같은 자리에 `<link rel="stylesheet" href="web/app.css">`, `<script src="web/app.js"></script>` 를 둔다. file:// 로 바로 열어도 같은 화면이다(가르기 전과 캡처 픽셀이 같다).
- 창 구분 표시: 스크립트가 바깥 파일이 되면 본문이 먼저 그려질 수 있어, 따로 뜨는 창(관리, 다른 사람 일정은 로딩 덮개가 없다)에 메인 화면이 비칠 수 있다. 그래서 판정을 `<head>` 의 작은 스크립트(`#tcWinMark`) 한 곳으로 옮겨 본문보다 먼저 `html[data-peerwin|adminwin|attendwin]` 을 붙이고 `window.__tcWin` 에 결과를 둔다. `app.js` 의 `PEER`, `PEERWIN`, `ADMINWIN`, `ATTENDWIN` 은 그 결과만 읽는다. 판정이 가르기 전 정의와 같은지는 `tests/web-split.test.mjs` 가 주소와 호스트 조합으로 본다.
- 합친 문서: 시험 도우미 `loadAppSource()` 가 link, script 자리에 내용을 넣어 한 문서로 돌려준다. 가르기 전 원본(85e98bc)과 다른 곳은 위 창 구분 표시뿐이다(head 스크립트 24줄, app.js 의 판정 네 줄이 읽기로 바뀌고 표시 세 줄이 빠짐).
- 위젯: csproj 가 `web\**` 를 `tcapp/web/...` 이름으로 싣고, 켤 때 `index.html` 옆에 `web/` 을 바이트 그대로 푼다(`MainWindow.WriteWebAssets`). 파일이 늘어도 고칠 곳이 없다. NavigateToString 폴백은 같은 규칙으로 합친 문서를 넘긴다(`InlineWebAssets`, 규칙이 시험 도우미와 같은지 시험이 본다).
- 설치: 브라우저용 html 옆 `{app}\web` 에 `web\` 전부를 깔고, 설치 전에 옛 `{app}\web` 을 지운다.
- 버전 자리: `APP_VERSION` 과 그 줄의 변경 이력 문자열은 이제 `web/app.js` 288째 줄이다. 패치노트(`#patchModal`)는 메인 html 에 그대로 있다. `tests/version-sync.test.mjs` 는 합친 문서를 본다.

### 3.1 단계 B 의 가르는 기준

- **admin**: 관리 창에서만 쓰는 것. 메인 창은 관리 화면을 그리지 않는다(`openAdminHub` 는 메인에서 호스트에 창 열기만 보낸다). 관리 화면 요소(`html[data-adminwin]` 규칙이 남기는 것들)와 그 스타일, 스크립트.
- **core**: 관리 창과 다른 화면이 함께 쓰는 것.
- **main**: 나머지.
- 경계는 Codex 추출기(`git show codex/admin-optimized:widget/admin/build.mjs`)가 찾은 것을 지도 삼는다. 한 번 옮기는 데만 쓰고 저장소에 남기지 않는다.
- 한 함수 안에 메인 전용 갈래가 섞인 것(`bind`, `closeOverlay`, `vgRecover`, `refreshDbUi`, `__applyProjects`, `__applyCodes` 등)은 core 쪽 몸통과 화면별 등록으로 가른다. 없는 요소를 건드려 던지지 않게 한다.
- 관리 메뉴를 고를 때 읽기(지연 로딩)는 B 에 넣지 않는다. 측정해서 모자라면 따로 정한다.

### 3.B 단계 B 분할 지도(2026-12-14, 분석만, 2c93159 기준)

지도와 도구는 저장소 밖 스크래치패드에 있다(한 번 쓰는 개발 도구, Node 내장 Acorn 사용). 저장소의 빌드와 시험은 파서에 기대지 않는다.

- 지도: `map.json`(최상위 문장 2,460개와 bind 하위 문장 184개, 문장마다 `start, end, names, bucket, loadTime, note`), `map-css.json`(규칙 2,603개, @media 안 규칙 포함), `map-html.json`(본문 최상위 요소).
- 도구: `graph.mjs`(도달 계산), `config.mjs`(사람이 정한 판단: 뿌리, 끊은 참조, bind 가르기), `split.mjs`(기계적 가르기), `apply-dryrun.mjs`(jsdom 부팅), `cssorder.mjs`, `cssrisk2.mjs`(스타일 순서), `handwork.mjs`(걸리는 곳).

#### 3.B.1 분류 기준

- 단위는 최상위 문장이고 글은 그대로 옮긴다. 앞 주석은 뒤 문장에 붙는다. 파일 안 순서는 원래 순서다. 읽는 순서는 메인 `core.js → main.js`, 관리 `core.js → admin.js`.
- 참조는 구문 트리로 모은 자유 변수다(속성 이름, 지역 이름 제외). 문자열 속 `이름(` 호출과 `window.이름` 도 넣었다. 마크업에 인라인 처리기는 없다(onsubmit 하나뿐, 함수 호출 없음).
- 창 조건으로 죽는 갈래는 뺐다. 관리 창은 `ADMINWIN=true, PEERWIN=false, ATTENDWIN=false, PEER=false, SUBWIN=true, HOST=true`, 메인 쪽은 `ADMINWIN=false`. 관리 창에서 늘 거짓인 상태 `__xmlApplied`, `bootOk`(관리 창 도달 집합 안에서 대입하는 곳이 없음을 확인했다). 그 창 문서에 없는 요소의 `x.id === '...'` 비교와 `getElementById('...')` 로 받은 변수의 참 검사도 거짓으로 본다.
- 관리 창 뿌리: 로드 시점 문장 중 `'use strict'`, 테마 따라가기(2594줄 `if(PEER || SUBWIN)`), 부팅의 `imeGuardInstall(); bind(); setupModalA11y();` 와 부팅 갈래(`adminWinBoot`). 호스트가 관리 창에 부르는 처리기 8개 `__hostReply, __adminWinOpen, __winCloseRequest, __versionGate, __applyProjects, __applyCustomers, __projectSaved, __applyCodes`(MainWindow.CatalogPush, HostReply, AppWindow OpenFn, AskCloseAsync, GateHost.PushGate 를 읽고 정했다). 관리 메뉴 11개는 `AH_ITEMS` 를 거쳐 닿는다.
- 관리 창에서 돌리지 않는 로드 시점 문장: `renderWeekdays, pcInit, atInit, setupSplitter, setupAttSplit, setupGuideResize, renderAll, dayInstall`, 열람 즐겨찾기 storage(2587), 연결 visibilitychange(1604, 관리 창에서는 할 일이 없다), 메모 링크 click(38), 제목 맞춤 resize와 fonts(6303, 6304, 6991), FB.src, ATP.src, 사람 고르기 팝업 리스너(23751~23762). 지금 관리 창에서도 돌지만 숨은 메인 화면만 그린다.
- admin = 관리 창 도달 집합에서 메인 쪽(로드 시점 문장과 창 처리기에서 시작한 도달) 밖. core = 둘 다 닿는 것. main = 관리 창이 닿지 않는 나머지(어디서도 닿지 않는 35문장 포함, 시험만 쓰는 함수가 있다).
- 본문 요소: 관리 창 규칙이 남기는 15개 중 `adminHub, userAdminModal, orgTitleModal, trashModal, officialModal, customerModal, codeModal, roomAdminModal, bcModal, officialEditModal, userEditModal` 11개는 admin(메인 html 에서 뺀다. 메인에서 이 화면을 여는 길은 없다), `confirmModal, confirmTypedModal, toastWrap, vgGate` 4개(1.6KB)는 두 html 에 같은 글로 둔다. 나머지는 main.
- 스타일: 규칙의 쉼표 선택자마다 id, class 토큰이 그 창의 글(html, core.js, 자기 js)에 모두 있으면 그 창에서 맞을 수 있다고 본다. 둘 다면 core. `html[data-adminwin]` 은 admin, `[data-peerwin|attendwin|peer]` 는 main. 요소 선택자만 있는 규칙(`:root`, `html`, `body`, `*`)은 core. 토큰을 글에서 못 찾은 84개는 core(글자를 이어 붙여 만드는 class, 예 `off-drag-src` 가 있어 판단 보류). @media, @container 는 안 규칙마다 나누고 같은 머리로 파일마다 감싼다. @keyframes 는 쓰는 규칙의 파일로, 둘 다 쓰면 core(ovIn, mdIn, spin 등 7개 core, raFlash 둘 admin, 셋 main). 테마 변수(`:root`, `[data-theme]`)는 core.

#### 3.B.2 크기(손 풀이 전, 바이트)

| 파일 | 바이트 | 문장 또는 규칙 |
|---|---:|---|
| web/core.js | 176,648 | 209문장 + bind 하위 5 |
| web/admin.js | 284,999 | 297문장 + bind 하위 39 |
| web/main.js | 2,256,685 | 1,941문장 + bind 하위 140 + 부팅 12 |
| web/core.css | 84,309 | 464규칙 |
| web/admin.css | 25,229 | 160규칙 |
| web/main.css | 259,373 | 1,979규칙 |
| web/admin.html | 27,488 | 요소 15 |
| index.html(메인) | 184,463 | 관리 요소 11개 뺌 |

- 관리 창 첫 파일 합계 598,673(지금 3,298,182 의 18%). 메인 창 합계 2,961,478(지금보다 10% 작다).
- 주석을 지우지 않은 값이다. Codex 의 0.33MB 는 주석을 지우고 메뉴 일곱 개를 뒤로 미룬 값이라 바로 비교하지 않는다.

#### 3.B.3 걸리는 곳(손으로 풀 곳)

공통 풀이 원칙: 관리 창에서 실제로 아무 일도 하지 않는 부름은 `typeof 이름 === 'function'` 가드로 감싼다(동작이 같다). 화면마다 하는 일이 다르면 같은 이름을 main.js 와 admin.js 에 따로 정의한다(두 파일은 한 창에 함께 읽히지 않는다).

**A. 관리 창에서 끊은 참조(관리 창 코드가 main 이름을 부름, 9곳)**

| # | 문장(줄, 파일) | main 에 남는 이름 | 풀이 |
|---|---|---|---|
| 1 | bind 안 keydown 처리기(15999, core 의 bindTail) | pcEscape, atEscape, panelSheetOpen, closeSheet, pcOn, pcKeyNav, atOn, atKeyNav, navKey | `closeTopModal()` 까지는 core 에 두고, 그 뒤(메뉴 닫기, pcEscape 이하, 방향키)는 main.js 의 함수로 떼어 core 가 typeof 가드로 부른다. 관리 창에서는 허브가 늘 열려 있어 closeTopModal 에서 끝난다(허브가 거절로 숨은 뒤의 Esc 만 숨은 메인 화면을 건드렸다) |
| 2 | bind 안 #offDetail click(15842, admin) | offSubscribeFromCatalog, offUnsubscribeFromCatalog | 관리 허브 안에서는 그 단추가 CSS(2544줄)로 숨어 있다. 두 갈래와 #3, #4 를 함께 지운다. 두 함수는 그러면 어디서도 부르지 않는다 |
| 3 | renderOfficialDetail(9929, admin) | offSubHtml | 위와 같이 상세의 편입 칸을 뺀다(숨은 요소만 사라진다). admin-hub-3 시험이 이 함수를 떼어 쓴다 |
| 4 | offTable(9837, admin) | catIsSubscribed | 관리 창의 state 는 늘 비어 있어 늘 거짓이다. ✓ 와 subbed 갈래를 지운다 |
| 5 | window.__applyProjects(2045, core) | syncSubscribedDbMeta, migrateDbSubscriptions, subscribeDbCat, save, __pendingAutoSub, editLocked | 몸 가운데(구독 맞추기, 새 과제 자동 편입, 저장)를 main.js 함수로 떼고 같은 자리에서 typeof 가드로 부른다. 관리 창에서는 __xmlApplied 가 거짓이라 저장이 없고 편입은 버려지는 state 에만 했다 |
| 6 | window.__projectSaved(10784, admin) | __pendingAutoSub | 이 줄을 지운다. 호스트가 메인 창에 __autoSubNext 를 따로 보낸다(MainWindow 1576줄) |
| 7 | applyTheme(14720, core) | pushReminders | typeof 가드. 관리 창에서는 hpost 가 reminderSync 를 조용히 버린다 |
| 8 | window.__applyCodes(10550, core) | locRefreshOpen, rlpFillSelects, renderRlpList, caFillStatus, renderCaList | 아래 B #12 와 함께: 코드 목록 갱신은 core, 열린 화면 다시 그리기는 main 몫과 admin 몫을 각자 함수로(typeof 가드) |
| 9 | refreshDbUi(2076, core) | renderAll, fillCatSelect, setCatSelectValue, renderCatModal, caFillStatus, renderCaList | B #13 과 함께 main 몫, admin 몫으로 나눈다 |

**B. 메인 쪽에서 끊은 참조(core 코드가 admin 이름을 부름, 4곳)**

| # | 문장(줄) | admin 에 가는 이름 | 풀이 |
|---|---|---|---|
| 10 | openModal(8080) | ahRouteOpen | `typeof ahRouteOpen === 'function' && ahRouteOpen(ov)`. 메인 창에서는 지금도 늘 거짓이다 |
| 11 | AH_ITEMS(7589) | openUserAdmin 등 열기 함수 9개 | 표를 둘로: 항목 id, 제목, 창 id, 탭은 core(메인의 adminWinOpen 이 ahHasItem, ahItemId 로 쓴다), `open` 은 admin.js 의 표로. ahSelect, adminWinReload 가 그 표를 본다 |
| 12 | window.__applyCodes(10550) | offFillSelects, renderOfficialList, offEdFillEnums | #8 과 같다 |
| 13 | refreshDbUi(2076) | renderOfficial | #9 와 같다 |

**C. 구조로 풀 곳(7곳)**

| # | 곳 | 풀이 |
|---|---|---|
| 14 | bind(15181~16041, 184문장) | core 에 `bindHead()`(applyIcons, initTheme)와 `bindTail()`(#offStChecks/#rlpStChecks change, .overlay 배경 누름, 전역 keydown), main.js 와 admin.js 에 각자 `bind(){ bindHead(); 자기 리스너; bindTail(); }`. document keydown 의 등록 순서(15228 사진 보기 Esc, 15670 과제 메뉴 Esc 의 stopImmediatePropagation 이 15999 보다 먼저)를 지키려고 bindTail 은 끝에 부른다. 하위 문장 분류는 map.json 의 `bind` |
| 15 | 부팅(25870~25920) | main.js 끝은 원래 그대로 두되 `else if(ADMINWIN) adminWinBoot();` 는 지운다. admin.js 끝은 `imeGuardInstall(); bind(); setupModalA11y(); adminWinBoot();` 네 줄. dayInstall 은 관리 창에서 이미 바로 돌아간다 |
| 16 | `'use strict'` | 세 파일 맨 위에 각각 둔다(지금은 한 스크립트 전체에 걸린다) |
| 17 | hpost(25932, core) | `PEER_SILENT_CMD, __peerToldAt, PEERWIN_CMD, ATTENDWIN_CMD`(main 판정)와 `ADMINWIN_CMD`(admin 판정)를 core 로 옮긴다. 지금도 파일 앞(304~356줄)에 모여 있고 작다. 아래 교차 검사의 예외를 줄인다 |
| 18 | 두 html 의 같은 요소 4개 | confirmModal, confirmTypedModal, toastWrap, vgGate 를 두 html 에 같은 글로 두고 시험이 같은지 본다 |
| 19 | `#tcWinMark` | 두 html 의 head 가 쓴다. 복사하지 않으려면 `web/winmark.js` 로 빼서 head 에서 동기로 읽는다(본문보다 먼저 돌아야 한다) |
| 20 | 스타일 순서 | 정적 마크업 대조로 이기는 선언이 바뀌는 곳은 1곳: 메인 `.qa-tg{flex}`(2067, main)가 `.seg{flex}`(2159, core) 뒤로 와서 이긴다. `.qa-tg` 쪽 선언을 core 로 같이 옮기거나 `.seg.qa-tg` 로 특정도를 올려 원래 결과를 지킨다. 마크업과 무관한 넓은 의심 35쌍(관리 3, 메인 32, `css-risk-wide.json`)은 동적 내용이라 정적 대조가 못 본다. 그중 @media 덮어쓰기 규칙이 core 로 가고 덮이는 규칙이 main 이나 admin 에 남는 꼴을 먼저 본다(처음 분류에서 `.spin` 과 `@media(prefers-reduced-motion) .spin` 이 그렇게 갈렸다가 판단 보류 규칙으로 둘 다 core 가 되었다). 원칙: 덮어쓰는 규칙은 덮이는 규칙과 같은 파일로 |

합계 20곳(A 9, B 4, C 7). 이 밖에 시험 이전(3.B.5)과 호스트 주소 하나(AppWindow.cs 의 관리 창 Url 을 `https://tcapp.local/web/admin.html?win=admin`)가 있다.

**순서(TDZ) 검사 결과**: core 의 로드 시점 문장(`'use strict'`, 2594 storage 리스너, `ICON`, `DT_KO`, `__dtMeas`, `__dtDot`, `__reqSalt` 등)이 로드 중에 부르는 이름을 함수 몸까지 따라가 보았다. main 이나 admin 이름에 닿는 것은 부팅 문장뿐이다(15번으로 푼다). `let state` 는 처음에는 core 로 끌려와 메인 브라우저 모드에서 core 로드 중 `load()`(main)를 부르게 되었으나 A #4, #5 를 끊으면 main 에 남는다. 원래 부팅 뒤에 있던 core 문장은 `hpost`(함수)와 `window.__big = false` 뿐이고 더 일찍 실행되어도 문제가 없다.

**글 교차 검사의 예외**: 창 조건으로 죽은 갈래까지 세면 core 25문장에 다른 파일 이름 104개가 나온다(예 `vgRecover` 의 `openPeerSchedule`, `closeOverlay` 의 `pcDeBeforeClose`, `openAdminHub` 의 `ah*`). 실행되지 않는 갈래라 동작 문제는 없지만 정규식 검사에는 예외 목록이 필요하다(`handwork.json` 의 `mention`). 17번과 위 풀이를 하면 줄어든다.

**관리 창 코드가 메인 요소 id 를 적는 곳**: 17곳(대부분 `id === '...'` 비교나 null 가드 뒤). `idcheck.mjs` 로 다시 뽑는다. 빈 함수 대역 부팅에서 오류가 없었으나 메뉴마다의 쓰기 흐름은 보지 않았다.

#### 3.B.4 dry-run 결과(jsdom, 손 풀이 전)

`apply-dryrun.mjs` 가 지도대로 갈라 `out/` 에 쓰고 가르기 전 합친 문서와 비교했다. 관리 창은 hostRequest 대역(관리자, 명부 1명)으로 `__adminWinOpen` 뒤 11개 메뉴를 차례로 고르고, Esc, 관문 막힘과 풀림, 닫기 확인까지 돈다.

| 경우 | 결과 |
|---|---|
| 관리 창, 가르기 전 | 오류 0, 보낸 명령 adminWinReady, loadProjects, loadCodes, loadCustomers, 11개 메뉴 도킹 |
| 관리 창, 가른 뒤 | 부팅 오류 1: `ReferenceError: pushReminders is not defined`(A #7). bind 가 initTheme 에서 멈춰 그 뒤 리스너가 안 붙고 준비 알림도 안 나간다. 발주처, 구분, 휴지통(#offCustMgr 등의 click 을 누르는 길) 도킹 실패 |
| 관리 창, 가른 뒤 + 끊은 이름을 빈 함수로 미리 둠 | 오류 0, 명령 넷 같음, 11개 메뉴 도킹 |
| 메인(위젯, 브라우저), 근태 창, 열람 창, 열람 프레임 | 가르기 전과 같다(오류 0, 첫 명령 같음) |

try 로 감싼 곳에서 삼켜지는 ReferenceError 는 세지 못했다.

#### 3.B.5 검증 방법(DB, 실위젯 없이)

1. 창별 부팅 시험(새 `tests/web-split-boot.test.mjs`): `web/admin.html` 을 자기 파일(core.css, admin.css, core.js, admin.js)만 넣어 `https://tcapp.local/web/admin.html?win=admin` 으로 띄우고, 오류 0, 보낸 명령이 위 넷, hostRequest 대역으로 11개 메뉴가 도킹되는지 본다. 메인 html 은 위젯, 브라우저, `?win=attend`, `?peerwin=1`, `?peer=1` 다섯 경우를 가르기 전 결과와 맞춘다. dry-run 스크립트가 원형이다.
2. 정적 교차 검사(파서 없이): core.js, admin.js, main.js 의 최상위 `function 이름(`, `const|let 이름` 을 정규식으로 모아 이름표를 만들고, admin.js 와 core.js 글에 main 이름이, main.js 와 core.js 글에 admin 이름이 낱말로 나오지 않는지 본다. 예외는 이름과 까닭을 적은 표로 시험 안에 둔다. 한 이름이 두 파일에 정의되는 것은 bind 만 허용(main.js 와 admin.js).
3. 두 html 의 같은 요소 4개 글이 같은지, 메인 html 에 관리 요소 11개가 없는지, admin.html 에 그 밖의 요소가 없는지.
4. 시험 도우미(`tests/harness.mjs`):
   - `loadAppSource()` 는 메인 문서(index.html + core + main)를 돌려준다. 메인 창으로 부팅하는 시험은 그대로.
   - `loadPageSource('admin')` 를 더한다. `web/admin.html` 의 상대 경로(`core.css` 등)를 넣는 별도 치환이 필요하다(지금 `WEB_LINK_RE` 는 `web/` 머리만 받는다. 위젯의 `InlineWebAssets` 는 메인 폴백 전용이라 그대로 둔다).
   - `loadAllScript()` 를 더한다(core.js + main.js + admin.js 이은 글). `extractFunction(app, ...)` 으로 함수를 떼어 쓰는 시험이 쓴다.
   - 합치는 순서는 html 이 정하고 `loadAllScript` 만 core, main, admin 고정.
5. 바꿀 시험: 관리 이름을 쓰는 시험과 루프 35개. 떼어 쓰기만 하는 것(code-ids-app, code-tables, dev-dates-default, project-dev-end, schedule-image, uniqueness, xlsx-export 등)은 `loadAllScript()` 로. 관리 URL 로 부팅하는 것(admin-hub, admin-hub-3, admin-hub-4, admin-window, notice-web, project-order-web, same-name-ident, shared-rooms, guide-videos, leave-web, today-mark, project-calendar-web, usage-grass-web, web-split)은 관리 창 문서로. **메인 URL 로 부팅해 관리 함수를 부르는 것**(user-admin, trash-web, org-title-web, member-org-order, scroll-stability, app-context, data-table, inline-edit-guard, ui-copy-punct, ui-shift-fix)은 관리 창 문서로 옮겨야 한다. admin-hub-3 의 단독 찾아보기(메인 창의 공식 과제 창)는 앱에서 여는 길이 없어 시험을 정리한다.
6. 실위젯 루프: `loop-ui-visual`, `loop-ui-integrity`, `loop-text-fit`, `loop-same-name` 은 메인 창에서 `openOfficialModal` 등 관리 함수를 부른다. 관리 창으로 붙게 고쳐야 한다(실위젯 단계).
7. 캡처 대조: 화면 없는 Edge(`--headless=new`, 자기 프로필 폴더)로 가르기 전 `index.html?win=admin`(chrome.webview 대역 필요)과 가른 뒤 `web/admin.html?win=admin` 을 메뉴 11개마다, 메인은 개인, 과제, 근태 탭을 같은 창 크기로 찍어 픽셀 대조. 동적 내용의 스타일 순서(20번의 넓은 의심)는 이것으로 본다.

#### 3.B.6 구현 순서 제안

한 번에 하기에는 크다(손 풀이 20곳, 시험 35개, 루프 4개). 세 번에 나눈다. 각 번은 관련 시험, 전체 strict, 실위젯을 거쳐 커밋한다.

1. **가르기 전 정리(app.js 그대로, 동작 같음)**: A #1~#9, B #10~#13, C #17 을 한 파일 안에서 먼저 한다(typeof 가드, 함수 떼기, AH_ITEMS 나누기, 숨은 편입 칸 지우기, bind 를 bindHead/본문/bindTail 로). 이러면 기존 시험이 그대로 지킨다. 지도의 끊은 참조가 실제 참조에서 사라졌는지 `graph.mjs` 를 다시 돌려 본다.
2. **기계적 가르기**: `split.mjs` 방식으로 세 파일, admin.html, 메인 html, 스타일 세 파일. C #14~#16, #18~#20, 호스트 주소, 시험 도우미, 창별 부팅 시험과 교차 검사. 관리 URL 시험과 떼어 쓰기 시험 이전.
3. **메인 URL 로 관리 함수를 부르던 시험과 루프 이전, 측정**: 10개 시험과 4개 루프, 캡처 대조, 감속 조건 시간 측정.

확인하지 못한 것: 실위젯 동작, 캡처 대조, 감속 측정, try 안에서 삼켜지는 참조 오류, 메뉴마다 쓰기 흐름(저장, 삭제, 순서 바꾸기)의 관리 창 단독 동작, 동적으로 만든 class 의 스타일 분류(84개를 core 로 보류), 기존 시험을 새 문서로 돌린 결과.

#### 3.B.7 첫 걸음 결과(2026-12-14, 가르기 전 정리, 커밋 전)

`web/app.js` 한 파일 안에서 풀었다. 파일은 아직 가르지 않았다. 화면별 갈래는 공통 함수가 `typeof 이름 === 'function'` 으로 묻는 함수로 뗐다(한 파일에서는 늘 참이라 동작이 같다).

- 푼 곳: #1, #14 bind 를 `bindHead`, `bindMain`, `bindAdmin`, `bindTail` 네 함수로(bind 는 이 넷을 차례로 부른다. 문장 글은 그대로 옮겼고 document 처리기 등록 순서는 그대로다. ⋯ 순서 메뉴의 바깥 누름(pointerdown)은 관리 몫으로 옮겼다). 전역 keydown 의 모달 없는 Esc 는 `keyEscapeMain`, 방향키는 `keyNavMain`. #5 `applyProjectsMain`. #7 applyTheme 의 pushReminders 가드. #8, #12 `applyCodesMain`, `applyCodesAdmin`. #9, #13 `refreshDbUiMain`, `refreshDbUiAdmin`. #10 openModal 의 ahRouteOpen 가드. #11 `AH_ITEMS`(제목, 창, 탭)와 `AH_OPEN`(여는 함수). 그 밖에 `vgRecoverMain`, `closeOverlayAdmin`, `closeOverlayMain`, openAdminHub 의 관리 창 몫 `ahOpenHub`, 그리고 `_onModalClosed`, `__winCloseRequest`, `__applyCustomers`, `offStToggle`, `offSubscribeFromCatalog` 등의 다른 화면 함수 부름에 가드.
- 지운 것: #6 `__projectSaved` 의 `__pendingAutoSub` 줄(이 처리기는 보낸 창만 받고 메인 창은 세대 가드에서 끝난다. 관리 창에서 넣은 대상은 관리 창의 빈 state 에만 편입되어 저장되지 않고, 그 표시(✓, 왼쪽 막대, 추가됨)는 도킹 CSS 가 숨긴다. 자동 편입은 호스트가 메인 창에 `__autoSubNext` 로 따로 알린다). 부르는 곳이 없던 `offToggleGroup`(앱, 시험, 문서 어디에도 부름이 없다).
- 남긴 것: #2, #3, #4(상세의 편입 칸, 편입 단추 배선, 목록의 ✓)는 지우지 않고 가드로 남겼다. 앱에서 단독 공식 과제 창을 여는 길은 없지만, 시험(admin-hub R3 의 단독 찾아보기, app-context, admin-hub-3)과 실DB 루프(loop-trash 의 `offSubscribeFromCatalog`, loop-ui-visual 의 `officialModal.subbed`)가 메인 창에서 쓴다. 지우는 것은 셋째 걸음(시험과 루프 이전)에서 함께 정한다. #17 의 허용 목록(`*_CMD`, `__peerToldAt`)은 이미 파일 앞에 모여 있어 글은 그대로 두고 지도에서 core 로 고정했다. 부팅의 `else if(ADMINWIN) adminWinBoot();`(#15)는 둘째 걸음에서 지운다. 죽은 갈래에서 메인 변수를 읽는 곳 셋(`connNoteCatalog`, `vgUnsaved`, `vgShow`, 관리 창에서는 SUBWIN, bootOk 로 끝난다)은 정적 교차 검사의 예외로 둔다.
- 시험: 소스 모양에 묶인 시험 파일 10개를 뜻 그대로 고쳤다(AH_ITEMS 와 AH_OPEN 두 표를 함께 본다, 가드 꼴, 변이 앵커, closeOverlay 의 뒤처리는 closeOverlayAdmin 까지 본다). admin-hub, admin-hub-3, admin-hub-4, admin-window, user-admin, trash-web, personal-improve, org-title-web, pc-event-inline, shared-rooms. 도우미에 `extractConstTable`, `extractBindAll`(bind 와 네 묶음을 이은 글)을 더하고 bind 의 배선을 보던 시험 셋이 이것을 본다.
- 다시 만든 지도(스크래치패드 `split2\`): 끊은 참조(cut)는 비었다. typeof 가드로 부르는 이름은 `config.mjs` 의 `hooks`(창별로 따라갈 갈래 함수)로만 따라간다. 부팅 구역은 줄 번호 대신 글로 찾는다. 걸리는 곳 다시 뽑기(`handwork.mjs`): 가드 없이 창에 없는 이름을 부르는 곳 0, 죽은 갈래 글 교차 3문장(위), 가드로 부르는 교차 19문장. 크기: core.js 170,863, admin.js 291,755, main.js 2,260,502, 관리 창 첫 파일 합계 598,766.
- dry-run(jsdom, 빈 함수 대역 없음): 관리 창 가른 뒤 오류 0, 보낸 명령 넷 같음, 11개 메뉴 도킹, Esc, 관문, 닫기 확인까지 단계 오류 0. 메인(위젯, 브라우저), 근태 창, 열람 창, 열람 프레임은 정리 전(0aee317), 정리 뒤, 가른 뒤 셋이 같다(오류 0, 첫 명령 같음). 로드 순서 검사(`check.mjs`)도 걸리는 것 없음.
- 다음 걸음이 쓸 것: `split2\` 의 `config.mjs`, `graph.mjs`, `split.mjs`, `apply-dryrun.mjs`, `handwork.mjs`, `map.json`. 스타일 분류는 글 이동으로 조금 바뀌었다(규칙 core 450, admin 169, main 1,984). 캡처 대조로 본다.

#### 3.B.8 둘째 걸음 결과(2026-12-15, 파일 가르기, 커밋 전, 실위젯 확인 전)

가르기는 스크래치패드의 한 번 쓰는 도구(`split2\split.mjs`, `gen.mjs`)로 했다. 저장소의 빌드와 시험은 이 도구나 JavaScript 파서에 기대지 않는다. 갈라진 파일이 소스다.

- 파일과 크기(바이트):

| 파일 | 크기 | 비고 |
|---|---:|---|
| task-calendar-prototype.html | 183,885 | 메인 본문. 관리 요소 11개는 빠지고 그 자리에 "관리 창 요소 묶음 N 자리" 주석 넷 |
| web/admin.html | 35,448 | 관리 요소 11개(묶음 넷)와 메인과 같은 글 요소 넷(확인 창 둘, 알림 띠, 버전 관문) |
| web/winmark.js | 1,650 | 창 구분 판정(두 html 의 head 가 읽는다) |
| web/core.js | 171,221 | `APP_VERSION` 은 여기 21째 줄 |
| web/main.js | 2,260,495 | |
| web/admin.js | 292,081 | |
| web/core.css | 73,094 | |
| web/main.css | 264,951 | |
| web/admin.css | 27,125 | |

  관리 창이 처음 읽는 글 합계 600,619(가르기 전 html, app.js, app.css 합계 3,303,209 의 18%). 메인 창 합계 2,955,296.
- 글 그대로: core, main, admin 세 파일의 최상위 문장을 모으면 가르기 전 app.js 와 같다. 다른 곳은 파일 머리 주석, 각 파일의 `'use strict';`, 부팅 문장뿐이다(acorn 으로 대조, 파일 안 순서도 원래 순서). 부팅은 메인이 main.js 끝의 `/* ---------- 시작 ---------- */` 구역(관리 창 갈래 `else if(ADMINWIN) adminWinBoot();` 를 뺐다), 관리 창이 admin.js 끝의 `/* ---------- 시작(관리 창) ---------- */`(`imeGuardInstall(); bind(); setupModalA11y(); adminWinBoot();`)다.
- 창 판정: 판정 규칙은 `web/winmark.js` 한 곳이다. 메인 html 과 `web/admin.html` 이 둘 다 head 에서 같은 파일을 동기로 읽는다(본문보다 먼저 `html[data-adminwin]` 등이 붙는다). 규칙은 바꾸지 않았다. 관리 창은 여전히 `호스트 있음 && !peer && win=admin` 일 때만이고, 그래서 위젯의 관리 창 주소는 `https://tcapp.local/web/admin.html?win=admin` 이다(쿼리를 남겼다). admin.html 이 스스로 관리 창이라고 적는 따로 판정(인라인 스크립트)은 두지 않는다. 시험 (5)가 두 head 가 winmark.js 를 읽는지, 인라인 판정이 없는지, AppWindow 의 관리 주소가 winmark 규칙으로 관리 창이 되는지 본다. 위젯 밖 브라우저로 admin.html 을 열면 관리 창이 아니다(가르기 전 `index.html?win=admin` 을 브라우저로 연 것과 같다).
- admin.html 의 상대 경로: `core.css`, `admin.css`, `winmark.js`, `core.js`, `admin.js` 다섯뿐이다(같은 web/ 폴더). 그림과 글꼴 파일은 쓰지 않는다(아이콘은 스크립트 안 SVG). core.js 와 admin.js 에 `location.pathname`, `index.html` 을 가정하는 곳은 없다(검색).
- 스타일 분류와 순서: 지도는 규칙마다 토큰이 그 창 글에 있는지로 core, main, admin 을 정한다. 둘째 걸음에서 한 가지를 고쳤다. 관리 창에 있다고 보는 id 는 관리 창 본문에 있거나 core, admin 스크립트가 만드는(`id="X"`, `.id = 'X'`) 것만이다. `applyIcons` 가 이름만 부르는 상단 단추(`#btnSearch`, `#btnPeerPick`, `#btnBell` 등), `#appSurface`, `#hostbar`, `#peerWin`, `#themeMenu` 규칙 26개가 core 에서 main 으로 갔다. 그 전에는 같은 @media 묶음이 core 와 main 으로 쪼개져(예: 549px 의 `#btnPeerPick` 과 `.mm-fold-pk`, 1030~1179px 의 라벨 접기와 여백) 합친 순서가 바뀌고 시험 셋(peer-picker K1, user-info ②, notice-web 폭 변이)이 걸렸다. 지금 jsdom 으로 본 순서 위험은 확정 1곳(`.qa-tg` 와 `.seg` 의 `flex`)만 남고, 두 값이 같아(`0 1 auto`) 글은 고치지 않았다. 주석도 하나 고쳤다. 규칙 뒤 같은 줄의 주석이 다음 규칙 조각에 붙어 가른 뒤 엉뚱한 규칙 옆으로 가던 것(예: `body.host #vgGate` 옆에 `#vgGate:not(.hidden)` 의 주석, version-gate-web 변이가 잡았다)을 앞 규칙에 붙였다. 갈라진 @media 묶음 앞의 머리 주석은 그 묶음이 들어간 파일마다 한 번씩 있다(다섯 개가 두 파일에 같은 글). 규칙 글(주석 뺀 것)은 바뀌지 않았다.
- 위젯: `widget/AppWindow.cs` 의 관리 창 주소만 바꿨다. csproj(`..\web\**\*` 를 `tcapp/web/...` 로 싣는다), `MainWindow.WriteWebAssets`(web/ 를 index.html 옆에 바이트 그대로 푼다), 설치 스크립트(`{app}\web` 에 `web\*`)는 그대로 된다. 호스트에서 관리 창 주소를 가정하는 다른 곳은 없다(`tcapp.local` 출처 검사와 가상 호스트 매핑뿐). NavigateToString 폴백(`InlineWebAssets`)은 메인 문서에만 있고 관리 창 문서 폴백은 없다(단계 A 와 같다). Debug, Release 컴파일 경고 0 오류 0, dll 리소스에 `tcapp/web/admin.html`, `winmark.js`, core, main, admin 의 js, css 가 있고 글이 저장소 파일과 같다. `app.*` 리소스는 없다.
- 시험 도우미(`tests/harness.mjs`): `loadPageSource('main' | 'admin')` 는 그 창이 실제로 읽는 파일만 합친 문서다. `loadAppSource()` 는 모든 화면을 합친 글을 계속 돌려준다(스타일 하나 core, main, admin 순, `<script id="tcWinMark">`, 관리 요소는 묶음 자리에 되돌려 본문이 가르기 전과 바이트로 같다, 스크립트 하나: core, main 의 부팅 앞, admin 의 부팅 앞, `if(!ADMINWIN){메인 부팅}`, `if(ADMINWIN){관리 부팅}`, main 의 나머지). 합치는 규칙은 `buildAppSource` 한 곳. 관리 창과 메인 창을 함께 띄우는 시험용으로 `pagePair`, `pickPageSrc`, `mutatePair` 를 더했다. 공용 달력 구간은 두 조각이 되어 `calCommonRanges` 가 두 조각을 준다.
- 새 시험(`tests/web-split.test.mjs`, 29건): (1) 파일 참조와 `web/app.*` 없음, (2) 위젯 싣기와 관리 주소, (3) 설치, (4) C# 폴백 대조(메인 문서), (5) 판정 한 곳, (6) 관리 요소는 관리 문서에만, 같은 글 요소 넷은 두 문서에 같은 글, (7) 한 이름은 한 파일에만 정의, 다른 화면 이름은 `typeof` 가드로만(정규식 수준, 죽은 갈래 예외 `connNoteCatalog`, `vgUnsaved`, `vgShow` 는 이름을 적은 허용 목록), (8) 합친 문서 모양, (9) jsdom 부팅: 관리 창 문서만으로(오류 0, `adminWinReady`, `loadProjects`, `loadCodes`, `loadCustomers`, 11개 메뉴 도킹, Esc, 관문, 닫기 확인), 관리 문서에 메인 함수 없음, 메인 문서만으로 다섯 경우(위젯, 브라우저, 근태 창, 열람 창, 열람 프레임: 오류 0, 첫 명령 같음), 합친 문서의 두 부팅. 변이 ①~⑨ 가 각 검사가 실제로 잡는지 본다.
- 관리 창 문서로 옮긴 시험: admin-window, admin-hub, admin-hub-3, admin-hub-4, project-order-web, same-name-ident, shared-rooms(회의실 관리), notice-web(다른 창, 전체 메시지 둘), leave-web, usage-grass-web, today-mark, guide-videos, project-calendar-web(화면⑮), ime-wheel-guard(관리 창 설치 호출 검사와 변이를 더함). 관리 창 문서에 없는 메인 기능(알림, 휴가, 잔디, 영상, 날짜 바뀜, 과제 탭, ⋯ 메뉴, 재연결)은 "없거나 꺼져 있다"로 보고, 그 기능을 바꾸는 변이는 나머지 창이 잡는다. project-order-web 의 재연결 기억은 관리 창이 남긴 기억으로 메인 창을 따로 띄워 본다.
- admin-hub-3 의 편입 칸: 관리 창 문서에는 편입 칸 함수(`offSubHtml`, 메인 몫)가 없어 편입 칸과 ✓ 노드가 아예 없다(숨김이 아니라 부재). (R1) 은 관리 창 문서에서 "없다"를, 합친 글을 관리 창 모드로 띄운 한 건에서 "노드는 그리고 도킹 CSS 가 숨긴다"를 본다. 왼쪽 막대 검사는 `box-shadow` 가 inset 막대가 아닌지로 본다(관리 문서는 값이 비어 있다). 도킹 CSS 변이는 합친 글에 건다.
- 모양만 맞춘 시험(뜻 그대로): code-tables(부팅 구역 끝 앵커), org-title-web(ot 구역 끝 앵커), peer-expand-scroll(변이 앵커), project-calendar-web(모듈 구역 끝 앵커), app-context(`.off-detail` 은 관리 문서에서), cal-common, version-sync.
- 캡처 대조(화면 없는 Edge, `--headless=new`, file:// 로 가르기 전 ce0f120 과 뒤를 같은 조건): 메인 13장(월간 테마 다섯, 과제와 근태 탭, 모달 여섯)과 관리 창 14장(가짜 호스트와 가짜 이름, 메뉴 11개와 어두운 테마 셋). 27장 모두 다른 픽셀 0. 메인 화면은 계산 스타일도 대조했다(브라우저 모드와 가짜 호스트 모드, 폭 380, 520, 700, 1060, 1150, 1250, 1400px, 모든 요소의 계산 스타일, 애니메이션은 멈춰서): 관리 창으로 간 요소 300개를 빼면 다른 요소 0. 결과는 `dist/qa-morning/web-split/captures/`(gitignore).
- 시간(화면 없는 Edge, 로컬 http 서버, 가짜 호스트, 실위젯 값이 아니다): 주소 열기부터 `adminWinReady` 까지와 `__adminWinOpen(구성원)` 뒤 다음 그리기까지의 합. 첫 열기 한 번은 버리고 9번의 중앙값(ms).

| 조건 | 가르기 전 index.html?win=admin | 가른 뒤 web/admin.html?win=admin |
|---|---:|---:|
| 보통 속도, 중앙값 | 71 | 58 |
| 보통 속도, 버린 뒤 첫 번(코드 캐시 전) | 1,338 | 255 |
| CPU 6배 감속, 중앙값 | 361 | 204 |
| CPU 6배 감속, 버린 뒤 첫 번 | 1,762 | 461 |

  같은 파일을 거듭 여는 중앙값은 브라우저의 코드 캐시가 든 상태라 차이가 작다. 캐시가 덜 든 첫 번의 차이가 크다. 위젯(WebView2, 가상 호스트, 창 만들기 포함)과 폐쇄망 PC 의 값은 따로 재야 한다.
- 게이트: 전체 strict(`TC_TEST_STRICT=1 node tests/run-tests.mjs`) 4628 pass, 0 fail, 0 skip, exit 0. Debug, Release 컴파일 성공. 시간은 주석 정리 전 스타일로 쟀다(규칙 글은 같다).
- 남은 것(셋째 걸음): 메인 주소로 관리 함수를 부르는 시험(user-admin, trash-web, org-title-web 의 DOM 부분, member-org-order, scroll-stability, data-table, inline-edit-guard, ui-copy-punct, ui-shift-fix, xlsx-export, admin-hub 와 admin-hub-3 의 단독 찾아보기, project-order-web 와 same-name-ident 의 단독 찾아보기)은 합친 글로 그대로 돈다. 실DB 루프(`tests/loop-admin-hub.mjs`, `loop-adminwin`, `loop-org-title`, `loop-trash`, `loop-user-admin`, `loop-ui-visual`, `loop-ui-integrity`, `loop-text-fit`, `loop-same-name`)는 아직 옛 주소와 합친 문서 가정이다. 공식 과제 단독 찾아보기와 편입 칸(#2~#4)은 실제 메인 창 문서에 없으므로 시험 이전과 함께 지운다. 실위젯 확인, 실DB 루프, 위젯에서 잰 시간.
- 확인하지 못한 것: 실위젯 동작(관리 창이 새 주소로 뜨는지, 닫기 확인, 창 재사용), 폐쇄망 빌드, 위젯 안 시간.

#### 3.B.9 셋째 걸음 결과(2026-12-15, 시험을 실제 창 문서로, 커밋 전)

- 앱 소스는 이 걸음에서 고치지 않았다. 다만 같은 날 PM 이 `web/main.css` 에 `.mb-row.is-link:last-child{border-bottom:0}` 을 더했다(core.css 의 `.mb-row:last-child` 와 main.css 의 `.mb-row.is-link` 가 같은 명시도라, 가른 뒤 읽는 순서가 뒤집혀 구성원 보기 마지막 행에 선이 생겼다).
- 관리 창 문서와 관리 창 주소로 옮긴 시험: user-admin, trash-web, org-title-web(DOM 부분), member-org-order, scroll-stability, data-table, inline-edit-guard, ui-copy-punct(메뉴 11개 훑기 둘), ui-shift-fix, xlsx-export, admin-hub, admin-hub-3, admin-hub-4, admin-window, project-order-web, same-name-ident, shared-rooms, app-context, user-info. 메인 기능을 보는 부분은 메인 창 문서로 돈다. 변이는 실제 파일 글에 건다.
- 메인 창 문서로 바꾼 시험: 합친 글로 부팅하던 40개를 통째로 `loadPageSource('main')` 로 바꿨다(파일 머리에 한 줄씩 적음). 그 밖에 cal-common, category-order, day-panel-fold, export-removal-1118, filter-multi, item-order, month-todo-close, my-tasks-ui, nav-layout-c, pc-watch, pc-watch-2, pc-watch-7, peer-expand-scroll, peer-overlay-redesign, peer-picker, peer-side-by-side, peer-view-full, personal-improve, personal-panel, project-calendar-web, report-hours-v22, task-add, topbar-nav-search, user-login, xml-import-removal-1126 은 부팅을 메인 문서로 하고 앱 전체를 봐야 하는 정적 검사만 합친 글에 남겼다. `pagePair()` 의 main 도 합친 글에서 메인 창 문서로 바꿨다.
- 합친 글에 남은 시험과 이유: `tests/README.md` "합친 글(loadAppSource)에 남은 시험". 요약하면 (가) 정적 시험 40개, (다) 단독 찾아보기 시험(아래)과 앱 전체를 봐야 하는 정적 계약.
- 공식 과제 단독 찾아보기와 편입 칸(3.B.7 의 #2~#4): 실제 창에서 여는 길이 **없다**. 메인, 근태, 열람 창(메인 문서)에는 `#officialModal` 이 없고 `openOfficialModal` 은 admin.js 에만 있다. main.js 의 `offSubHtml`, `offSubscribeFromCatalog`, `offUnsubscribeFromCatalog` 를 부르는 곳은 main.js 안에 없다(정의와 주석뿐). 관리 창은 `officialModal` 을 늘 허브에 도킹해 열고, 편입 칸과 ✓ 는 `typeof offSubHtml`, `typeof catIsSubscribed` 가드 뒤라 그리지 않는다. `widget/*.cs` 에도 이 화면을 여는 호출이 없다. 단추, 메뉴, 단축키 모두 없다. 지울지는 사용자 결정 대기다. 지우면 영향받는 시험: admin-hub (R3, J3)(R6, H13), admin-hub-3 (R1) 둘과 변이(R)①, admin-window (R), project-order-web 순서(R)② 와 변이(R)②, same-name-ident 표시 이름(R)② 와 변이(R)②, app-context 카탈로그 상세, offline-web 의 함수 이름 목록. 루프: loop-trash C01(`appSubscribe`, `appUnsubscribe` 는 main.js 에 남는 함수라 그대로 둬야 한다. 지우면 `catAddOfficial` 길로 바꾼다), loop-ui-visual(`officialModal.subbed` 건너뜀, `.off-subtick` 면제), loop-admin-hub H3b, loop-same-name SL4(판정 불가로 둔 칸). CSS: core.css `.off-row.subbed`, `.off-subtick`, main.css `.off-sub-state`, admin.css 의 도킹 숨김 규칙.
- 새 검사(`tests/web-split-pages.test.mjs`, 12건, 변이 포함): (10) 관리 창 메뉴 11개 조작(오류 0, 기대 명령 표), (11) 정의 없이 부르는 이름(관리, 메인), (12) 호스트가 창에 부르는 함수(메인, 관리, 근태, 열람), (13) 파일 사이 CSS 순서(메인 30쌍은 가르기 전과 같은 순서임을 확인한 표, 관리 0쌍)와 구성원 보기 마지막 행 부팅 확인. 변이 ⑩, ⑪, ⑫, ⑬, ⑬-b.
- 찾은 문제: 앱 결함은 PM 이 고친 `.mb-row` 순서 하나뿐이다. (12) 에서 호스트가 가드를 달고 부르지만 웹에 정의가 없는 이름 넷(`__projectSaved` 메인 창, `__netcusCreds`, `__netcusCredsCheck`, `__netcusCredsResult`)은 가르기 전부터의 남은 호출이라 이유를 적은 예외로 두었다. (11) 의 관리 창 예외 셋(`connSuspect`, `hideLoginGate`, `connSyncUi`)은 core 의 죽은 갈래다.
- 루프: loop-admin-hub, loop-adminwin, loop-org-title, loop-trash, loop-user-admin, loop-ui-integrity, loop-ui-visual, loop-text-fit, loop-same-name 을 코드만 읽고 고쳤다(관리 함수는 관리 창 대상에서, `loadUserPerm` 같은 메인 함수는 메인 창 대상에서). **실위젯으로 돌려 보지 못했다.** loop-same-name 은 SL4(단독 찾아보기)가 판정 불가라 결정 전까지 exit 2 로 끝난다. loop-ui-integrity, loop-text-fit 은 관리자 계정이 있어야 한다.
- 도구: `tools/audit-app-context.mjs` 가 부모 저장소 경로를 박아 두어 워크트리에서도 부모 checkout 을 감사하던 것을 이 저장소 기준으로 고치고, 변이마다 app-context 한 파일만 돌게 했다. A6 한 건으로 확인(기준선 127 pass, 변이 잡음). A1 은 앵커 없음(메모 내보내기가 예전에 빠져 생긴 낡은 항목, 이번 걸음과 무관).
- 게이트: 전체 strict 4648 pass, 0 fail, 0 skip, exit 0(2026-12-15, 약 27분).
- 못 돌린 것: 실위젯, 실DB 루프, 감사 도구 전체 실행.

### 3.B.10 화면 회귀 전수 검사(2026-12-15)

파일을 가르면 같은 명시도 규칙 둘의 읽는 순서가 파일 사이에서 뒤집힐 수 있다. 앞선 캡처 대조(27장)는 내용이 빈 장면이 많아 이것을 놓쳤다(구성원 보기 마지막 줄 선). 그래서 화면 없는 Edge 로 범위를 넓혀 다시 봤다.

- 방법 둘. (1) 같은 DOM 에 새 스타일과 가르기 전 한 묶음 스타일을 번갈아 걸어 모든 요소의 계산 스타일, ::before 와 ::after, 상자를 비교(90 장면: 메인 72, 관리 14, 근태 창 2, 열람 프레임 2, 열람 창 1, hover, focus, active 상태 포함). (2) 가르기 전 문서와 지금 문서를 같은 가짜 자료와 고정 시각으로 열어 비교(42 장면, 밝음과 어두움, 폭 1400, 860, 380).
- 새로 찾은 차이 셋, 모두 web/main.css 에 원래 값을 되돌리는 한 줄씩으로 고쳤다.
  - 열람 화면 어두운 테마의 달력 칸 hover 바탕이 사라짐: core 의 `html.dark .cell:hover` 가 main 의 `body[data-peer] .cell:hover` 에 짐.
  - 거르기 팝업 목록(`.fb-opts`)의 키보드 초점 테가 사라짐: core 의 `:focus-visible` 가 main 의 `.fb-opts{outline:none}` 에 짐. 가르기 전 모양(테 있음)으로 되돌렸다. `outline:none` 이 본래 의도였는지는 확인하지 못했다(사용자 미확인).
  - 내 과제 줄을 끌 때 따라다니는 복제 줄의 여백이 4px, 2px 줄어듦: core 의 `.dt-row` 가 main 의 `.cat-row` 에 짐.
- 회귀가 아닌 차이: 시동 시간 차이로 알림 토스트가 사라지는 시점, 관리 창에 main.js 가 넣던 CSS 변수(--atpw, --dpw, 관리 CSS 는 쓰지 않음), 글꼴 가장자리 흔들림 몇 점.
- 시험: web-split-pages (13) 의 확인한 쌍 표에서 `html.dark .cell:hover` 줄을 뺐다(가르기 전과 같다고 잘못 적혀 있었다). (13-b) 가 되돌림 세 줄을, 변이⑬-c 가 열람 hover 되돌림을 지킨다.
- 못 본 것: 근태 창과 열람 창의 문서 대 문서 비교, 관리 창의 편집 폼, 순서 편집, 퇴사자 보기, 검색 결과와 빈 목록, 실제 WebView2 안 모양. 결과와 캡처는 `dist/qa-morning/web-split/vreg/` (저장소 밖).

### 3.CD 단계 C(근태 창), D(다른 사람 일정 창) 결과(2026-12-16, 커밋 전, 실위젯과 실DB 루프 확인 전)

설계는 [WEB-SPLIT-CD.md](WEB-SPLIT-CD.md) 다. 배치 L2, 열람 창은 6절 (나)안(프레임은 두고 껍데기와 프레임을 둘 다 작은 전용 문서로)으로 했다. 가장 느린 열람 창을 먼저 했다(C1, D2, C2 순).

#### 3.CD.1 파일과 읽는 양

| 창 | 읽는 파일(이 순서) | 가르기 전 | 가른 뒤 |
|---|---|---:|---:|
| 메인 | core, base, cal, attend, peer, main | 2,956,685 | 2,967,012 |
| 근태 창 `web/attend.html?win=attend` | core, base, attend, attendwin | 2,956,685 | 724,976 |
| 열람 창 껍데기 `web/peer.html?peerwin=1` | core, base, peer, peerwin | 2,956,685 | 381,947 |
| 열람 프레임 `web/peerframe.html?peer=1` | core, base, cal, peerframe | 2,956,685 | 613,888 |

단위는 바이트(html, css, js, winmark.js 합). 스타일도 같은 갈래, 같은 순서다(attendwin, peerwin, peerframe 몫은 없다). 창별 파일 표의 정본은 `tests/web-split-files.mjs` 다. `APP_VERSION` 은 그대로 `web/core.js` 21째 줄이다.

- 빌드 단계는 없다. 가른 결과가 소스다. 가르는 데 쓴 도구는 저장소에 넣지 않았다.
- 옛 주소(`index.html?win=attend`, `?peerwin=1`, `?peer=1`)는 그대로 돈다. 시험 다수가 아직 이 길을 쓴다.
- 위젯은 `widget/AppWindow.cs` 의 주소 두 줄만 바뀌었다. 싣기(csproj), 풀기(WriteWebAssets), 출처 검사는 손대지 않았다.
- 부모와 프레임 사이 계약(`__applyState`, `__peerSetMine`, `peerViewNow`, `__openUrl`, body dataset 관찰)과 창 판정(`web/winmark.js` 한 곳)은 그대로다.

#### 3.CD.2 손 풀이

| id | 한 일 |
|---|---|
| H-B1, H-B2 | core `bind()` 가 bindHead, bindMainFirst, bindCal, bindMain, bindPeer, bindAdmin, bindTail 순으로 부른다(있는 것만). bindMainFirst 는 시간 고르기(timeFieldAll) 하나로, document 갈무리 Esc 의 원래 등록 순서를 지키려고 앞에 둔다 |
| H-B3 | `#btnPeerPick` 은 bindMain, `#pvSwitch`, `#pvFav` 는 bindPeer |
| H-B5(설계에 없던 것) | 오늘 패널 묶음 머리의 붙음 표시를 창 크기에 맞춰 고치는 `window` 리스너(dpStuckSoon)를 bindMain 에서 bindCal 로 옮겼다. 도구는 요소를 만지지 않는 `window` 리스너를 메인 몫으로 보았고, 그러면 열람 프레임에서 폭이 바뀌어도 그림자가 남는다. 화면 비교가 380 폭에서 찾았다 |
| 부팅 때 순서(설계에 없던 것) | `normRecur`, `validMin` 을 cal.js 로 당겼다. cal.js 맨 위 `let state = load()` 가 브라우저 모드에서 저장 자료를 읽을 때 부르는데 main.js 에 두면 아직 없다 |
| H-S1 | `.as-view` 규칙을 attend.css 로 |
| H-D1 | 프레임 주소를 `window.__peerFrameSrc`(peerwin.js)가 정하고, 없으면(옛 주소) 예전처럼 같은 문서의 `?peer=1` |
| H-D2 ~ H-D5 | 프레임에 없는 이름(pcEscape, atEscape, pcsSchedule, pcsGo, atsGo, pushReminders)에 typeof 가드 |
| H-C1 | 근태 창의 Esc 는 core bindTail 이 `keyEscapeWin`(attendwin.js)을 부른다 |
| H-C2 | 주간 목록의 `atKindSet` 에 typeof 가드 |
| 끄는 과제 줄(설계에 없던 것) | `.cat-drag-ghost`(cal.css, `position:fixed`)가 뒤에 읽히는 main.css 의 `.cat-row`(`position:relative`)에 졌다. 내 과제에서 줄을 끌면 복제한 줄이 따라다니지 않고 아래에 누워 화면을 밀었다. main.css 의 `.cat-row.cat-drag-ghost` 되돌림에 `position:fixed` 를 더했다. (13) 이 놓친 까닭은 클래스를 스크립트가 복제본에 따로 붙여서다. 이제 스타일에 `.a.b` 로 이어 적힌 짝도 본다(변이⑬-d) |
| 검증 훅 | `window.__test` 를 cal.js 로(loop-peer-frame 이 프레임 안에서 쓴다) |

창 부팅에서 뺀 것(코드를 지운 것이 아니라 그 창이 부르지 않는 것): 근태 창과 열람 창은 숨은 달력, 과제 탭 그리기. 열람 프레임은 과제 탭과 근태 탭 배선, 호스트바와 크기 손잡이 요소(늘 감춰져 있었다), 봉인이 버리던 loadProjects, loadCodes, 옛 캐시 지우기(메인 창이 한다).

#### 3.CD.3 확인

- 글 보존: 가르기 전 main.js 의 최상위 문장과 bind 문장 2,097개가 빠짐없이 있고, 다른 곳은 위 손 풀이뿐이다.
- 부팅과 시나리오(jsdom): 메인(위젯, 브라우저), 근태 창, 열람 창, 프레임, 옛 주소 셋 모두 오류 0 이고 첫 명령, 걸음마다 나간 명령, 창 닫기 횟수, 끝 상태가 가르기 전과 같다(프레임 주소만 다르다).
- 리스너: 부팅 뒤 걸린 리스너를 창마다 전후로 대조했다. 빠진 것은 그 창에 없는 팝업, 메뉴, 끌개 몫뿐이다(H-B5 를 고친 뒤).
- 화면 비교(화면 없는 Edge, 가짜 자료): 메인, 관리, 근태, 열람 창과 프레임 90장면을 밝게와 어둡게, 폭 1400 과 380 네 조합으로 가르기 전후의 계산된 스타일과 위치를 요소마다 댔다. 진짜 차이는 둘(H-B5, 끄는 과제 줄)이었고 고친 뒤 0 이다. 50장면에 남은 차이는 알림 토스트뿐이고, 여는 순서를 뒤집으면 따라 뒤집히는 측정 순서 탓이다.
- 상태 비교: 관리 창을 뺀 76장면에서 같은 화면 요소에 옛 스타일과 새 스타일을 번갈아 걸고 hover, focus, active 까지 댔다. 차이 0. 관리 창은 이번에 읽는 파일이 바뀌지 않아 상태 비교에서 뺐다.
- 순서가 뒤집힌 같은 명시도 쌍을 창별 목록으로 뽑아 훑었다. 한 요소에 함께 걸리는 것은 위 하나였다. 이 거르기는 글자 기준이라 완전한 증명은 아니다.
- 시험: `web-split`(파일 참조, 창별 파일 표, 다른 화면 이름 부르기), `web-split-pages`((11) 정의 없이 부르는 이름, (12) 호스트가 부르는 함수, (13) 창별 스타일 순서표, (14) 열람 창과 프레임, (15) 근태 창을 실제 문서로 부팅해 옛 주소와 대조, 변이 포함).
- 루프: loop-peer-frame, loop-attendance, loop-attendance-weekly 는 대상 고르기가 질의 문자열이라 주석만 고쳤다. loop-peer-view 는 DB 권한만 봐서 고칠 것이 없다. 돌리지는 않았다.
- 전체 strict: 4,670 통과, 실패 0, 건너뜀 0, exit 0(2026-12-16). 첫 실행은 6 실패였다. 가드를 붙여 바뀐 글을 옛 글자로 찾던 시험 파일 넷(data-source, project-calendar-web, user-admin, user-info)을 맞춘 뒤 다시 돌렸다. 앱 코드는 그 사이 바꾸지 않았다. Debug 컴파일 경고 0, 오류 0.

#### 3.CD.4 시간

화면 없는 Edge, 가짜 호스트, 로컬 http 서버, 개발 PC. 중앙값(ms), 처음은 회차마다 새 브라우저 5회, 다시는 한 브라우저 7회. **실위젯 값이 아니고**, 1절 표(클릭부터)와 바로 견줄 수 없다. 합계는 주소 열기부터 내용이 그려질 때까지다.

| 창 | CPU | 처음 전 | 처음 후 | 다시 전 | 다시 후 |
|---|---|---:|---:|---:|---:|
| 근태 합계 | 1배 | 171 | 125 | 82 | 61 |
| 근태 합계 | 6배 감속 | 844 | 533 | 513 | 418 |
| 열람 합계 | 1배 | 245 | 215 | 139 | 120 |
| 열람 합계 | 6배 감속 | 1,361 | 813 | 959 | 678 |
| 열람 껍데기 준비 | 1배 | 116 | 63 | 52 | 31 |
| 열람 껍데기 준비 | 6배 감속 | 595 | 231 | 285 | 128 |
| 열람 프레임(준비 뒤 달력까지) | 1배 | 125 | 143 | 85 | 91 |
| 열람 프레임(준비 뒤 달력까지) | 6배 감속 | 745 | 549 | 674 | 550 |

프레임은 읽는 양이 5분의 1 인데 1배에서는 빨라지지 않았다. 가르기 전에는 껍데기와 프레임이 같은 주소의 `main.js` 를 읽어, 프레임이 껍데기가 이미 받아 해석한 것을 다시 썼기 때문으로 본다. 대조로 가르기 전 문서에서 프레임의 스크립트 주소만 다르게 했더니 프레임이 1배에서 처음 125 -> 200, 다시 85 -> 121 로, 6배에서 745 -> 853, 674 -> 718 로 느려졌다. 가른 뒤의 프레임은 껍데기가 읽지 않는 `cal.js` 를 스스로 받아 해석하므로 이 이득을 잃고, 줄어든 실행량과 1배에서 서로 지워진다. 감속에서는 실행량이 줄어든 몫이 더 크다.

더 줄이려면 껍데기가 `cal.js`, `peerframe.js` 를 미리 받아 두는 길(preload)이 있다. 해 보지 않았다.

#### 3.CD.5 남은 것

- 실위젯 확인(창 셋이 새 주소로 뜨는지, 위젯 안 시간)과 실DB 루프 넷.
- 근태와 열람 시험 대부분은 아직 옛 주소(메인 문서)로 돈다. 새 문서의 대표 조작은 (14), (15) 가 본다.
- 근태 창과 열람 창 문서는 위젯 안에서만 제 모드로 선다(창 판정이 위젯을 요구한다). 브라우저로 직접 열면 쓸 수 없고, 관리 창도 같다.
- 어느 창도 부르지 않는 문장 33개(설계 2절)는 그대로 두었다.
- 동작이 달라진 곳 하나(독립 리뷰): 가르기 전에는 근태 창이나 열람 창을 열면 숨은 달력의 부팅이 메인 창 오른쪽 패널 폭의 저장값을 240 으로 되돌렸다. 새 창은 그 부팅을 하지 않으므로 넓혀 둔 폭이 남는다. 버그가 없어진 쪽이라 그대로 둔다.
- 열람 프레임의 모달 문서 순서가 원본과 다르다(searchModal 과 todoAllModal, confirmModal 과 toastWrap). 둘을 함께 여는 길은 없다.
- 창이 가끔 2초 늦던 것은 파일 나누기와 다른 원인이었다. [WEBVIEW-LOCAL-NAME](WEBVIEW-LOCAL-NAME.md).

## 4. 위험과 막는 법

| 위험 | 막는 법 |
|---|---|
| 실행 순서가 바뀐다(지금은 한 스크립트 안에서 위에서 아래로 섞여 돈다) | 파일 안 순서는 원본 순서 유지. core 의 맨 위 코드는 core 선언만 쓴다. 창별 부팅 시험, 전체 strict, 실위젯 루프 |
| 스타일 순서가 바뀌어 화면이 달라진다 | 원본 순서 유지, 가르기 전후 창별 캡처를 픽셀로 대조하고 차이는 원인을 밝힌다 |
| 합친 문서에서는 되고 실제 창에서는 안 된다 | 2.3 의 창별 부팅 시험과 실위젯 루프 |
| 다른 세션이 같은 파일을 고친다 | 이 작업이 병합될 때까지 앱 파일 수정은 이 브랜치로 모은다 |
| 릴리스 절차가 한 파일 기준이다 | `APP_VERSION` 위치가 바뀌면 CLAUDE.md 체크리스트, version-sync 시험, 설치 스크립트를 같이 고친다 |

## 5. 끝났다고 보는 기준

- 전체 strict exit 0, 실DB 루프 전부 통과, Release 빌드 성공.
- 창별 캡처가 가르기 전과 같다(다르면 원인과 판단을 적는다).
- 창별 시간을 같은 방법으로 다시 재서 이 문서에 적는다(보통 속도, 6배 감속). 폐쇄망 실측은 따로다.
- Node 없이 빌드된다.
