'use strict';
//  web/core.js: 메인 화면과 관리 창이 함께 쓰는 스크립트(docs/WEB-SPLIT.md 단계 B). 메인은 core.js 다음 main.js, 관리 창은 core.js 다음 admin.js 를 읽는다.
//  여기 코드는 main.js, admin.js 의 이름을 typeof 가드 없이 부르지 않는다(tests/web-split.test.mjs 의 교차 검사).

/* =====================================================================
   수행과제 캘린더 — 오프라인 단일 파일 프로토타입
   저장: localStorage('taskCalendar.v1') / 교환 포맷: taskCalendar XML v1
   ===================================================================== */

/* ---------- 유틸 ---------- */
const $  = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
/* ---------- 공용 달력 (docs/CALENDAR-COMMON.md) ----------
   달력 한 주 = 일~토(일요일 시작 한 줄), 주간 보기 = 월~일, 회사 보고 기간 = 그 달력 한 주의 월~토.
   요일 이름과 주 계산은 여기만 쓴다. 화면은 getDay() 로 주를 따로 세지 말고 이 함수들을 부른다. */
const CAL_DOW = ['일','월','화','수','목','금','토'];
const APP_VERSION = '0.33.1';   // 버전 표시·변경사항 모달(온디맨드 — 시작 시 자동 표시 없음, 이력 원본은 RELEASE_NOTES.md). 0.1=06-12 · 0.2=06-18 · 0.3=06-22 · 0.4=보고연동·알림·SVN · 0.5=사용설명서·문의 UI · 0.6=할일 서술형·Git/SVN 작성자 분리 · 0.7=보고서 모달 재설계·netcus 일간→주간 병합 · 0.7.1=버그수정(netcus 들여쓰기·병합 안정화·창/모달 포커스) · 0.8.0=자동 업데이트(공유폴더 배너) · 0.8.1=일간 과제시간·커밋삭제·주간 시간표기·근태위치·배너 자동종료·업데이트확인 · 0.9.0=사내 배포 정식 릴리스(0.8.x 통합·FTP 기본값 비움) · 0.10.0=보고 3탭 정리(일간 작성/주간 작성/기간 취합)·netcus 주간보고 범위 병합(과제별 진행사항·주차별/평면·내용출처 한 줄) · 0.11.0=위젯 투명도(모양 메뉴)·기간 할일 날짜별 세부내용+주간보고 자동 병합·보고서에서 바로 편집·보고서 서식/포함항목 일간·주간 모드별 저장·항목 설명 포함/빈 항목 제외·netcus 연동 안정화·커밋 불러오기 개선 · 0.12.0=한국 공휴일(설날·추석·대체공휴일)·UI/UX 전면 정합(디자인 토큰 강제·선택 컨트롤 2체계 통일·다크/포레스트 AA·반투명 시 모달 제외)·미리알림 계약 일관화(전역 꺼짐 경고·저장값 안내)·quick-add 스크롤/메모 auto-grow·좁은 셀 칩 제목·보고서 버튼 상단바 이동(탭 가림 해소)·보고서 글꼴/크기 전 모드·전 출처(미리보기 실반영)·과제 데이터 내보내기(재작명·모달 완성)·설정 저장 유실 방지·키보드 리사이즈·장소/반복 정렬 · 0.13.0=과제 DB 연동(공식 과제 마스터·발주처/구분·상태 관리·재연결 검색·비고)·Excel 추출·관리자 인증·로그 보존 · 0.14.0=DB 과제도 설명·Git/SVN 편집 가능(과제명은 DB 고정)·재연결 선택 팝업 가시성(구분·계약기간 추가·2열 정렬)·공식 과제 상세 액션 한 줄 · 0.14.1=좁은 창 버튼 잘림 수정·테마별 글자 대비 정상화(주말 칸 배경 합성 오류)·작은 컨트롤 누르기 쉽게 · 0.14.2=재연결 시 설명·Git/SVN이 함께 옮겨짐(이름만 DB, 나머지는 내 정의 유지) · 0.15.0=문의·버그 리포트 모달(메일 복사·진단 기록 폴더 원클릭·반출 경고) · 0.16.0=공식 과제 색상 직접 지정(과제명만 DB 고정)·재연결 시 색상도 함께 이동 · 0.17.0=회사 계정 로그인(시작 시 1회·세션 유지)·편집 권한을 계정으로 판정(공용 관리자 인증 폐지)·상단바 「사용자 정보」(신원·권한 실시간 확인·로그아웃)·구성원 명부(조직 트리·열람 범위별 제한)·과제 DB 접속 대상 표시·설정창 정리(알림 킬스위치·커밋 토글·계정 섹션 제거) · 0.17.1=구성원 명부를 전 직원 공개로 정정(view_scope 는 '일정, 0.28.0=일정과 할 일 순서 바꾸기(목록 순서, ⠿ 끌기와 Alt+위/아래, 끌기 공용 손), 업데이트 배너 [변경내역] 없앰, 월간 미리 보기 그림 선명, 등록 직후 저장 충돌 고침, 탭 바꿀 때 출렁임 고침' 열람 범위) · 0.18.0=서버 DB 저장 전환(XML 폐기·명시적 가져오기 1회 이관·미이관 표시등)·커밋 쓰기 배선·보고 기록 DB·서버 실패 시 그날 알림 없음(결정)·근태 정정 2건·로그인 화면이 주간보고 계정을 지목·이메일 입력 차단 · 0.18.1=서버 데이터 규칙 정비(보고 기록이 계정 정리에 딸려 지워지던 경로 차단·근태/초과시간/공수 값 범위를 서버가 검사·회사 자료와 캘린더의 기록 시각을 한 기준으로 통일·스키마 v9) · 0.19.0=새 주 DB taskcalendar 접속(기존 기록은 XML 가져오기 1회)·구성원 관리(등록·수정·퇴사·복구·전사 서열)·직급·소속 관리·휴지통(복구·영구 삭제)·개발종료일·보고서 옵션 정돈·팝업 높이 고정·편집 보호·스키마 v12 · 0.19.1=과제 순서 바꾸기(▲▼ — 보고서·필터·선택 상자가 따름)·기간 일정 클릭이 누른 칸의 날짜를 선택·다른 사람 일정 보기 확장(할 일·커밋 내역·장소·메모 · 기본 펼침 · 큰 창)·「맨 앞에 띄우기」 이름·아이콘 정정·보고서 전송 늘 실제 제출(제출 전 확인 1회)·트레이 「_」 버튼 제거 · 0.20.0=보고서 글 편집(일간, 주간 회사 폼 모양, 같은 주는 수정 화면)·보고서 묶음(끌어넣기)·기본 과제 휴가와 기타(과제 없음 제거, 다른 과제로 옮기기)·XML 가져오기는 언제나 교체·다른 사람 일정 사람 고르기, 나란히 보기, 겹쳐 보기·관리 화면 / 0.21.0=코드표 번호 키(발주처, 구분, 상태, 직급을 내부 번호로 관리, 스키마 v13, 선진행과 종료는 숨김과 삭제 불가, 직급 없음 유지, 낡은 코드 순서 저장 거부) / 0.22.0=창 버튼(최소화, 최대화, 닫기, 작업 영역 최대화와 기억), 맨 앞에 띄우기는 크기를 바꾸지 않고 위로만, 다른 사람 일정 보기 독립 창, 펼침 칸 높이 정정 / 0.23.0=과제 공용 캘린더(월간, 주간, 그날 목록, 참여자 명단, 개인 복사), 월간 보고(취합과 미리보기, DOCX, 과제별 개발 일정 그림), 개인 달력 기간 막대와 한 화면 입력, 시각 5분 단위 고르기, 개발 시작과 종료 기본값, 사용 영상 안내, 공용 회의실, 관리 화면 별도 창, DB 버전 관문과 배포 SQL 하나, 구조 17 / 0.24.0=Git, SVN 기능 삭제(커밋 기록 정리), 공식 과제 순서(No, 끌기와 ⋯ 메뉴), 상태 체크박스 거르기, 구분과 날짜 독립(선진행 잠금, 코드 보호 삭제), 참조 id와 구분 색 점 삭제, 내보내기 무한 로딩 수정, 구조 19 / 0.25.0=근태 탭과 근태 보고 창(일간 과제 블록, 주간보고, 인트라넷 보내기), 과제 일정 반복과 종일, 과제 필터 다중 선택, 주간 과제별 줄, 날짜 줄 배치 정리, 내 과제 창과 과제 추가 창, 메모 링크, 첫 실행 최대화, 구조 20 / 0.25.1=공용 달력(달력 한 주 일~토, 주간 보기 월~일, 주간보고 기간 월~토로 결함 수정, 주 고르기 인트라넷 방식, 제목 읽기 전용), 근태 창 다시 쓰기(닫으면 숨김), 과제 일정 폼 날짜와 종일, 첫 설치 트레이 켬, 0.26.0=DB 구조 22(일간보고 과제별 줄과 메모, 안 쓰는 표 셋 삭제)와 21(관심 과제), 근태 취합(보고서 창 없앰), 본문 수준과 문단 모양, 주간보고 임시저장까지, 날짜 패널 카드와 늘 보이는 머리, 보기 팝업, 과제 옆 숫자 일정과 할 일, 공식 과제 연결 때 공수 이관과 원래 과제 삭제, 일간 0시간 블록, 0.27.0=근태 월간(예전 취합)을 월간 보고 문서 하나로(보고서 양식 SW/HW, 그림 과제당 1장, 주간보고 머리 읽기 넓힘과 미식별 고르기), 보고 프리셋 Ctrl+1~9, 가져오기 서식 수준, 머리기호 추가, 들여쓰기 28칸, 그림 칸 [파일 고르기][붙여 넣기] 메뉴, 미리 보기를 Word 문서 치수로, 주간보고 들여쓰기(&nbsp;) 읽기, 할 일 제목 전부 보임, 저장은 바뀐 행만 / 0.29.0=내 과제 묶음(공식, 일반, 휴가, 기타 순 고정, 묶음 머리, 같은 묶음 안 끌기), 과제 목록 묶음 머리(보기 팝업, 근태 추가 목록, 월간 상자), 자정 넘김 오늘 표시와 알림, 보고 창 [내 과제 열기], 일간 근무시간 확인, 일간 불러오기는 불러온 과제만, 주간 보낸 뒤 다시 열기 고침, 일정/할 일 창 고정 / 0.30.0=근태 주간 한 달 화면(과제별 시간 막대), 주간 보고 과제별 입력과 전체 가져오기(주간, 일간, 시간), 근태 보고 검색, 과제 일정 참여자와 결과(구조 23), 미처리사항(구조 24), 과제 탭 이동 줄과 일정 입력 창 정리, 공용 표, 과제 처음 색, 공식 과제 수정 창 정보, 근무시간 반차와 휴가 8시간, XML 가져오기와 내보내기 삭제, 창 이동 뒤 콤보 목록 고침, 과제 일정 말풍선(공용 부품)과 칩 누르면 바로 상세 창 / 0.31.0=근태 보고 설정 창(일간, 주간 자동 가져오기, 입력 방식, 고정 과제), 체크 해제 바로 빼기, 월간 빠진 글과 설명 붙은 첫 머리, 개인 흐린 칸 선택은 달 그대로, 할 일 목록 문구, 화면 출렁임 15곳, 일정 입력 창과 문구 정리, 설치 파일 폴더 / 0.32.0=알림 종(참여자 알림, 관리자 전체 메시지, 알림 화면, 토스트), 과제 표시 이름(같은 통상명칭 과제), 근태는 같은 통상명칭 과제를 한 블록으로, 월간 한 줄, 과제 탭 목록 줄바꿈과 폭 끌개, 근태 탭 다른 사람 일정, 알림 받는 방법(앱 알림 또는 카드뷰), 알림 공통 틀, 근태 탭은 늘 통상명칭 / 0.33.0=휴가 계산기, 알림 목록 정리와 지우기 / 0.33.1=창별 화면 파일 분리와 내부 주소 조회 없앰(창과 앱 시작 빨라짐), 불러오는 중 표시 공용, 내 기록 선택 해제
const HOST = !!(window.chrome && window.chrome.webview); // 데스크톱 위젯(WebView2) 호스트 여부
//  ★ PEER — 「구성원」에서 남의 일정을 볼 때, **이 앱 자신을** iframe 으로 한 번 더 띄운 쪽이다.
//    그렇게 하는 이유: 열람 화면을 따로 만들지 않기 위해서다. 같은 파일이 뜨므로 달력·과제 필터·
//    일자 패널이 통째로 딸려오고, **메인 UI 가 바뀌면 열람 화면도 저절로 따라온다**(코드가 하나다).
//
//  ★★ 그런데 WebView2 는 iframe 에도 chrome.webview 를 주입한다(2026-09-03 실측: bridge=object).
//    즉 격리가 저절로 되지 않는다 — **봉인은 명시적으로 해야 한다.** 봉인 지점은 hpost() 하나다
//    (앱 전체에서 호스트로 나가는 문이 그것과 부팅 ready 둘뿐이다. 아래 두 곳을 보라).
//  ★ 봉인 안내의 도배 방지 타이머. **여기서 선언한다** — hpost() 바로 앞에 두었더니
//    부팅이 hpost() 를 먼저 부르면서 TDZ 로 터졌다(함수 선언은 끌어올려지지만 let 은 아니다).
//    2026-09-03 실측: iframe 부팅이 "Cannot access '__peerToldAt' before initialization" 으로 끊겼다.
let __peerToldAt = 0;
//  ★ 열람 창 hpost 봉인의 「자동 전송 목록」 — 여기(파일 앞)에 둔다. 처음엔 hpost 바로 위(파일 끝)에 const 로 두었다가
//    열람 창 부팅이 그 줄보다 먼저 hpost 를 불러 TDZ(초기화 전 접근)로 hpost 가 통째로 던졌다(2026-10-01 loop-peer-frame 실측 —
//    __peerToldAt 이 2026-09-03 에 겪은 것과 같은 사고). hpost 가 읽는 전역은 모두 이 근처에 둔다.
const PEER_SILENT_CMD = new Set(['ready','reminderSync','unsavedState','loadProjects','loadCodes','loadCustomers','reloadState','updateCheck','updateSourceGet','dbInfoGet','focus','gateRecheck']);
//  버전 관문(docs/VERSION-GATE.md §3)의 웹 상태. hostRequest(회신 가로채기)와 toast(막힌 동안 오류 토스트 끄기)가 읽으므로
//  같은 이유(TDZ)로 여기에 둔다. 함수는 아래 「버전 관문 차단 카드」 구역에 있다.
//    __vg            지금 보이는 차단 상태 { state, appVersion, appStructure, dbStructure, latestVersion, installerPath, attemptCount } | null(정상)
//    __vgCheckedAt   마지막 확인 시각(ms). 푸시가 오거나 gateRecheck 회신이 오면 갱신한다
let __vg = null;
let __vgCheckedAt = 0;   // 되돌리는 중의 재렌더가 다시 save() 를 부르면 무한루프가 된다
//  ★ 창 구분(PEER, PEERWIN, ADMINWIN, ATTENDWIN)의 판정은 web/winmark.js 한 곳이다. 메인 html 과 web/admin.html 이 둘 다 <head> 에서 그 파일을 읽는다.
//    그 스크립트가 본문보다 먼저 html 에 data-peerwin, data-adminwin, data-attendwin 을 붙이고 window.__tcWin 에 결과를 둔다
//    (스크립트가 본문 뒤에서 읽히면 본문이 먼저 그려져 따로 뜨는 창에 메인 화면이 비친다, docs/WEB-SPLIT.md 단계 A, B).
//    여기서는 그 결과를 읽기만 한다. 없으면(이 파일만 따로 읽은 경우) 메인 창으로 본다.
const __TCWIN = (window.__tcWin && typeof window.__tcWin === 'object') ? window.__tcWin : {};
const PEER = __TCWIN.peer === true;
/*  WINDOW-UI §4 — 「다른 사람 일정 보기」 독립 창(호스트 PeerWindow)이 이 파일을 ?peerwin=1 로 띄운 쪽이다.
 *  ★ 이 창이 그리는 것은 열람 껍데기(#peerWin: 머리줄 + ?peer=1 열람 프레임) 하나뿐이다. 내 달력은 부팅하지 않는다
 *    (ready·세션 조회·과제 목록을 보내지 않는다). 그래서 내 일정 겹은 메인 창의 상태를 호스트가 대신 물어 온다(peerMine).
 *  ★ 호스트로 나가는 것은 PEERWIN_CMD 넷뿐이다(hpost 가 나머지를 버린다). 호스트도 같은 목록으로 한 번 더 거른다.
 *  ★ 회신 번호에 'pw:' 를 붙인다(hostRequest) — 호스트가 그 표시로 회신을 이 창으로 돌려보낸다(메인 창의 번호와 겹치지 않게).
 *  ★ html[data-peerwin] 은 CSS 스위치다(메인 화면을 통째로 감추고 #peerWin 만 창 전체에 편다). */
const PEERWIN = __TCWIN.peerwin === true;
const PEERWIN_CMD = new Set(['peerWinReady','peerSchedule','membersGet','peerMine','gateRecheck','openUrl']);   // openUrl = 메모 링크(열람 프레임이 이 창을 거쳐 연다)   // gateRecheck = 차단 카드의 재확인(VERSION-GATE §2.5, 읽기 하나)
/*  ADMIN-WINDOW(2026-10-22). ⚙ 관리 독립 창(호스트 AppWindow, 관리 창)이 이 파일을 ?win=admin 으로 띄운 쪽이다.
 *  ★ 이 창이 그리는 것은 관리 허브(#adminHub) 하나다. 허브가 문서 전체를 채우고 창을 따라 커진다. 내 달력은 부팅하지 않는다
 *    (ready, 세션 조회, 로그인 화면이 없다). 내 신원(me)은 호스트가 세션에서 읽어 __adminWinOpen 으로 넘긴다.
 *  ★ 호스트로 나가는 것은 ADMINWIN_CMD 뿐이다(hpost 가 나머지를 버린다). 호스트도 같은 목록으로 한 번 더 거른다(MainWindow.AdminWinCommands).
 *  ★ 회신 번호에 'aw:' 와 창마다 다른 소금을 붙인다(hostRequest). 호스트가 그 표시로 회신을 이 창으로 돌려보낸다.
 *  ★ 허브 닫기는 창 닫기다(closeOverlay). 저장 안 한 입력이 있으면 먼저 묻는다(ADMIN-WINDOW §2.2, adminWinCloseCheck).
 *  ★ html[data-adminwin] 은 CSS 스위치다(허브와 그 위에 뜨는 창만 보인다). */
const ADMINWIN = __TCWIN.adminwin === true;
const ADMINWIN_CMD = new Set(['adminWinReady','userInfoGet','gateRecheck',
  'loadProjects','loadCustomers','loadCodes',
  'saveProject','setProjectActive','projectReorder','exportProjectsXlsx','openFolder',
  'loadCustomersFull','addCustomer','renameCustomer','setCustomerActive','customerRefCount',
  'getCodesFull','codeAdd','codeRename','codeSetActive','codeReorder','codeRefCount',
  'roomsFull','roomAdd','roomRename','roomDelete','roomReorder',
  'membersGet','saveUser','setUserActive','saveUserOrder',
  'orgTitleGet','titleAdd','titleRename','titleSetActive','titleReorder',
  'unitAdd','unitRename','unitSetActive','unitMove','unitReorder',
  'trashGet','trashRestore','trashDelete',
  'broadcastSend','broadcastList']);   // 전체 메시지(docs/NOTIFY-BELL.md 8.4, 관리 화면 › 알림 › 전체 메시지). 호스트의 AdminWinCommands 와 같은 목록(tests/admin-window.test.mjs 가 맞춰 본다)
/*  ATTENDANCE-PLAN(2026-10-29) 결정 11. 근태 보고 독립 창(호스트 AppWindow, WinKind.Attend)이 이 파일을 ?win=attend 로 띄운 쪽이다.
 *  ★ 이 창이 그리는 것은 근태 보고 화면(#atEd) 하나다. 내 달력은 부팅하지 않는다(ready, 세션 조회, 로그인 화면이 없다).
 *    그날의 캘린더 기록, 보고한 글, 내 신원은 메인 창이 payload 로 만들어 호스트가 __attendWinOpen 으로 넘긴다(§3.3).
 *  ★ 호스트로 나가는 것은 ATTENDWIN_CMD 뿐이다(hpost 가 나머지를 버린다). 호스트도 같은 목록(AttendWinCommands)으로 한 번 더 거른다.
 *  ★ 회신 번호에 'tw:' 와 창마다 다른 소금을 붙인다(hostRequest). 닫기는 호스트가 __winCloseRequest 로 먼저 묻는다(atWinCloseCheck).
 *  ★ html[data-attendwin] 은 CSS 스위치다(보고 화면과 그 위에 뜨는 것만 보인다). */
const ATTENDWIN = __TCWIN.attendwin === true;
//  과제 블록(결정 12): 인트라넷 불러오기(netcusWeekMerge)는 이 창에서 뺐다. attendCatNew = 메인 창의 과제 창 열기(새 과제 만들기).
//  주간보고(결정 13): reportWeeklyList = 이 앱으로 쓴 주간 기록 읽기, netcusWeekSubmit = 회사 주간 임시저장(제출은 사용자가 인트라넷에서, 2026-11-06), netcusViewWeek = 그 주 글 보기(읽기만).
const ATTENDWIN_CMD = new Set(['attendWinReady','attendNav','reportDailyList','netcusSubmit','attendSourceReq','netcusViewMonth','attendCatNew','reportWeeklyList','netcusWeekSubmit','netcusViewWeek']);   // 호스트의 AttendWinCommands 와 같은 목록(tests/attendance-web.test.mjs)
//  따로 뜨는 창(열람 창, 관리 창, 근태 창). 버전 관문 카드의 작은 변형, 창 제목, 테마 따라가기 같은 공통 규칙이 이것을 본다.
const SUBWIN = PEERWIN || ADMINWIN || ATTENDWIN;
//  이름이 name 인 기본 과제(목록에서 앞의 개인 과제 하나). 없으면 null. s = 대상 state(기본 = 지금 state).
//  ★ 이름은 앞뒤 공백을 빼고 비교한다(정정 이력 2차). 옛 파일의 ' 기타' 를 다른 과제로 보면 기타가 둘 생긴다.
//    공백 붙은 이름은 ensureDefaultTasks 가 정확한 이름으로 바로잡는다(보고서 머리 '[기타]' 가 회사 양식과 글자까지 같게).
const catNameKey = c => String((c && c.name) || '').trim();
let bootOk = false;
let __connNeedCatalog = false;
function connNoteCatalog(ok){
  if(!HOST || PEER) return;
  if(ok){ __connNeedCatalog = false; return; }
  __connNeedCatalog = true;
  if(bootOk && conn === 'ok') connSuspect();
}

/* ---------- 버전 관문 차단 카드 (docs/VERSION-GATE.md §3, 시안 docs/prototypes/version-gate.html) ----------
 *  호스트의 관문(DbGate)은 서버 DB 를 열 때마다 구조 번호와 갱신 표시를 본다. 막히면 호스트가 window.__versionGate(상태)를
 *  메인 창과 열람 창에 밀고, 웹은 회신을 기다리지 않고 이 카드로 바꾼다. 회신에 kind 'gate' 가 먼저 실려 와도 같은 길이다(vgFromReply).
 *  상태: updating(서버 갱신 중), needUpdate(업데이트 필요), installFailed(설치 실패), serverOld(서버 갱신 전), unknown(버전 정보 없음).
 *  ★ 'ok' 가 오면 카드를 닫고 한 번 다시 읽는다(vgRecover). 막힌 동안 남은 편집이 있으면 먼저 저장한 뒤 읽는다.
 *  ★ 막힌 동안 하는 일: 편집 잠금(editLocked, db-locked), 저장 정지(dbSave), 재연결 확인 정지(connPing), 상단 업데이트 알림 숨김(CSS),
 *    오류 토스트 끄기(toast). 뒤 화면은 흐리게 보이고 inert 다. 제목줄(#hostbar)과 리사이즈 손잡이는 살아 있다.
 *  ★ 열람 창(PEERWIN)과 관리 창(ADMINWIN)은 작은 변형이다(SUBWIN). 같은 제목에 "메인 창에서 업데이트해 주세요", 버튼은 [이 창 닫기] 하나(업데이트 버튼, 수동 경로 없음).
 *  ★ 열람 프레임(PEER, iframe)은 카드를 띄우지 않는다. 감싼 열람 창이 띄운다.
 *  ★ 저장되지 않은 변경은 경고 문구만 보인다(목록, 목록 복사 없음, 2026-10-21 결정).
 *  ★ 새 버전 파일을 기다리는 별도 상태는 없다(2026-10-21 결정). 받을 파일이 없으면 [지금 업데이트] 아래에 호스트의 문구가 뜬다. */
const VG_STATES = ['updating', 'needUpdate', 'serverOld', 'unknown', 'installFailed'];
function vgBlocked(){ return !!(__vg && VG_STATES.indexOf(__vg.state) >= 0); }
let __vgShownState = '';      // 지금 그려 둔 카드의 상태. 바뀔 때만 진행 문구를 비우고 포커스를 옮긴다
let __vgSteps = [];           // [지금 업데이트] 뒤의 진행 문구(__updateProgress)
let __vgErr = '';             // 업데이트 실패 문구(__updateResult false). 버튼 바로 아래에 보인다
let __vgBusy = false;         // 업데이트 진행 중(버튼 잠금)
let __vgTimer = null;  // 카드를 띄우며 걷은(또는 띄우지 못한) 로그인 게이트 { showForm, statusText }. 복귀 때 다시 띄운다
let __vgPendingFail = false;  // 서버 판정을 모르는 채 온 설치 실패 알림. 부팅 조회가 관문을 지나면 안내 한 줄로 바꾼다
let __vgInstallTold = false;  // 설치 실패 안내는 페이지당 한 번
let __vgSrcUrl = '';          // 설정의 설치 파일 폴더(__updateSource). 설치 파일 경로를 모를 때 대신 보인다
const VG_ICON = {
  sync:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20v-4h-4"/></svg>',
  down:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  alert:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>',
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>',
};
//  푸시(객체 또는 JSON 문자열)나 상태 이름 하나를 같은 모양으로 맞춘다. 모르는 상태는 unknown 으로 본다(막힌 쪽으로 기운다).
function vgParse(x){
  if(x == null) return null;
  if(typeof x === 'string'){
    const t = x.trim();
    if(t.charAt(0) === '{'){ try{ x = JSON.parse(t); }catch(_){ return null; } }
    else x = { state: t };
  }
  if(typeof x !== 'object') return null;
  const str = v => (v == null ? '' : String(v)).trim();
  let st = str(x.state);
  if(st !== 'ok' && VG_STATES.indexOf(st) < 0) st = 'unknown';
  const n = Number(x.attemptCount != null ? x.attemptCount : x.count);
  return { state: st, appVersion: str(x.appVersion), appStructure: str(x.appStructure), dbStructure: str(x.dbStructure),
    latestVersion: str(x.latestVersion), installerPath: str(x.installerPath), installFailedTarget: str(x.installFailedTarget),
    attemptCount: (isFinite(n) && n > 0) ? Math.floor(n) : 0 };
}
//  호스트가 미는 문(VERSION-GATE §2.3, §2.5). stateOrJson = 'ok' 같은 상태 이름, 또는 { state, appVersion, ... }.
window.__versionGate = function(arg){
  if(PEER) return;
  const g = vgParse(arg);
  if(!g) return;
  __vgCheckedAt = Date.now();
  if(g.state === 'ok'){ vgRecover(); return; }
  //  설치 실패 알림인데 서버는 막히지 않았다(앱만 고친 배포의 설치가 실패했다). 일은 할 수 있어야 하므로 막지 않고 안내만 한다.
  //  서버 판정을 아직 모르면(dbStructure 빈 값, 부팅 조회 전) 기다렸다가 부팅 조회가 관문을 지나면 안내한다(vgOnBootApplied).
  //  서버가 정말 막혔으면 호스트가 구조 번호를 실은 installFailed 를 다시 민다.
  if(g.state === 'installFailed' && !vgDbMismatch(g)){
    if(g.dbStructure === '' && !(HOST && !SUBWIN && bootOk)){ __vgPendingFail = true; return; }
    vgInstallNotice();
    return;
  }
  const prev = __vg;
  //  회신에서 온 상태(state, dbStructure, appStructure 셋뿐)가 푸시의 자세한 값을 지우지 않게, 같은 상태면 빈 칸을 앞 값으로 채운다.
  if(prev && prev.state === g.state){ for(const k of Object.keys(g)){ if((g[k] === '' || g[k] === 0) && prev[k]) g[k] = prev[k]; } }
  if(g.state === 'installFailed') __vgPendingFail = false;
  __vg = g;
  vgShow();
};
function vgDbMismatch(g){ return g.dbStructure !== '' && g.appStructure !== '' && Number(g.dbStructure) !== Number(g.appStructure); }
//  회신이 관문에 막혔다({ ok:false, kind:'gate', gate:{ state, dbStructure, appStructure } }). 푸시가 아직 안 왔으면 이것으로 카드를 띄운다.
function vgFromReply(o){
  if(PEER || vgBlocked()) return;
  const g = (o && o.gate && typeof o.gate === 'object') ? o.gate : null;
  window.__versionGate(Object.assign({}, g || {}, { state: (g && g.state) || 'unknown' }));
}
//  모든 호스트 회신이 지나는 자리(hostRequest). 관문 실패면 카드로 보낸다. 호출부의 실패 처리는 그대로 돌지만 토스트는 꺼져 있다(toast).
function vgNoteReply(res){
  if(res && res.ok === false && res.kind === 'gate') vgFromReply(res);
}
function vgUnsaved(){ return !!(HOST && !PEER && !SUBWIN && (unsaved || __dbSaving || __dbDirty)); }
function vgHasUpdateButton(st){ return !SUBWIN && (st === 'needUpdate' || (st === 'installFailed' && !!__vg && __vg.attemptCount < 2)); }
function vgHHMM(t){ const d = new Date(t || Date.now()); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function vgEvery(st){ return st === 'updating' ? 30000 : (st === 'serverOld' || st === 'unknown') ? 300000 : 0; }
function vgStatusText(){
  const st = __vg ? __vg.state : '';
  return '마지막 확인 ' + vgHHMM(__vgCheckedAt) + ', ' + (st === 'updating' ? '30초' : '5분') + '마다 다시 확인';
}
//  카드 안을 그린다. 값(버전, 경로, 구조 번호)은 호스트에서 온 글자라 모두 esc() 를 지난다.
function vgRender(){
  const box = document.getElementById('vgGate');
  if(!box || !__vg) return;
  const g = __vg, st = g.state, peer = SUBWIN;   // 열람 창과 관리 창은 작은 변형(메인 창에서 업데이트해 주세요)
  const act = document.activeElement;
  const keepFocus = (act && box.contains(act) && act.id) ? act.id : '';
  const cur = g.appVersion || APP_VERSION;
  const status = '<div class="vg-status" role="status" aria-live="polite">' + (st === 'updating' ? '<span class="vg-spin" aria-hidden="true"></span>' : '')
    + '<span id="vgStatusText">' + esc(vgStatusText()) + '</span></div>';
  const ver = '<div class="vg-ver">현재 <b class="v">' + esc(cur) + '</b>'
    + (g.latestVersion ? ' <span class="arr" aria-hidden="true">→</span> 새 버전 <b class="v new">' + esc(g.latestVersion) + '</b>' : '') + '</div>';
  const more = '<details class="vg-more"><summary>자세한 정보</summary><dl>'
    + '<dt>서버 구조 번호</dt><dd>' + esc(g.dbStructure || '알 수 없음') + '</dd>'
    + '<dt>앱 구조 번호</dt><dd>' + esc(g.appStructure || '알 수 없음') + '</dd>'
    + '<dt>앱 버전</dt><dd>' + esc(cur || '알 수 없음') + '</dd></dl></details>';
  const warn = '<div id="vgWarnSlot"></div>';
  let tone = 'info', icon = 'down', title = '', body = '', main = '', foot = '', help = '';
  if(st === 'updating'){
    icon = 'sync';
    title = '서버를 갱신하고 있습니다';
    body = '잠시 후 자동으로 다시 연결합니다.';
    main = '<div class="vg-pbar" aria-hidden="true"><i></i></div>' + status + (peer ? '' : warn);
  } else if(st === 'needUpdate'){
    title = '새 버전이 필요합니다';
    body = peer ? (ADMINWIN ? '서버가 갱신되어 이 버전으로는 관리 화면을 쓸 수 없습니다. 메인 창에서 업데이트해 주세요.'
                 : ATTENDWIN ? '서버가 갱신되어 이 버전으로는 근태 보고를 쓸 수 없습니다. 메인 창에서 업데이트해 주세요.'
                            : '서버가 갱신되어 이 버전으로는 일정을 볼 수 없습니다. 메인 창에서 업데이트해 주세요.')
                : '서버가 갱신되어 업데이트가 필요합니다.';
    if(!peer){
      main = ver + warn + more;
      foot = '<button class="btn primary" type="button" id="vgPrimary" data-vg-act="update" data-vg-primary>지금 업데이트</button>';
      help = vgHelpHtml('버튼이 동작하지 않으면');
    }
  } else if(st === 'installFailed'){
    tone = 'danger'; icon = 'alert';
    title = '업데이트를 마치지 못했습니다';
    const retry = vgHasUpdateButton(st);
    body = peer ? (ADMINWIN ? '업데이트를 마치지 못해 이 버전으로는 관리 화면을 쓸 수 없습니다. 메인 창에서 업데이트해 주세요.'
                 : ATTENDWIN ? '업데이트를 마치지 못해 이 버전으로는 근태 보고를 쓸 수 없습니다. 메인 창에서 업데이트해 주세요.'
                            : '업데이트를 마치지 못해 이 버전으로는 일정을 볼 수 없습니다. 메인 창에서 업데이트해 주세요.')
                : '설치가 끝나지 않아 아직 ' + (cur ? cur + ' 버전입니다. ' : '이전 버전입니다. ') + (retry ? '다시 시도하거나 아래 경로에서 직접 설치해 주세요.' : '아래 경로에서 직접 설치해 주세요.');
    if(!peer){
      main = ver + warn + more;
      if(retry) foot = '<button class="btn primary" type="button" id="vgPrimary" data-vg-act="update" data-vg-primary>다시 시도</button>';
      help = vgHelpHtml('직접 설치하기');
    }
  } else if(st === 'serverOld'){
    tone = 'neutral'; icon = 'user';
    title = '서버 갱신 전입니다';
    body = '관리자가 서버 DB를 갱신하면 자동으로 이어집니다. 관리자에게 문의해 주세요.';
    main = status + (peer ? '' : warn + more);
  } else {
    tone = 'neutral'; icon = 'user';
    title = '서버 버전을 확인할 수 없습니다';
    body = '서버의 버전 정보를 읽을 수 없습니다. 관리자에게 문의해 주세요.';
    main = status + (peer ? '' : warn + more);
  }
  if(peer) foot = '<button class="btn primary" type="button" id="vgPrimary" data-vg-act="close" data-vg-primary>이 창 닫기</button>';
  const run = vgHasUpdateButton(st) ? '<div class="vg-run" id="vgRun"><ol class="vg-steps" id="vgSteps"></ol>'
    + '<div class="sr-only" id="vgRunLive" role="status" aria-live="polite"></div><div class="vg-err" id="vgErr" role="alert"></div></div>' : '';
  box.innerHTML = '<div class="vg-card' + (peer ? ' vg-peer' : '') + '" role="alertdialog" aria-modal="true" aria-labelledby="vgTitle" aria-describedby="vgBody" data-tone="' + tone + '" data-state="' + st + '" tabindex="-1">'
    + '<div class="vg-top"><div class="vg-ico" aria-hidden="true">' + VG_ICON[icon] + '</div>'
    + '<div class="vg-head"><h2 class="vg-title" id="vgTitle">' + esc(title) + '</h2><p class="vg-body" id="vgBody">' + esc(body) + '</p></div></div>'
    + (main ? '<div class="vg-main">' + main + '</div>' : '')
    + (foot ? '<div class="vg-foot">' + foot + '</div>' : '')
    + run
    + (help || '<div class="vg-tail"></div>')
    + '</div>';
  vgSyncWarn();
  vgRenderRun();
  if(keepFocus){ const f = document.getElementById(keepFocus); if(f){ try{ f.focus({ preventScroll:true }); }catch(_){} } }
}
//  수동 설치 안내(§2.6). 경로 = 설치 파일 폴더 + 파일 이름(호스트가 합친 것). 그걸 모르면 설정의 폴더라도 보인다.
function vgHelpHtml(lead){
  const g = __vg || {};
  const p = g.installerPath || __vgSrcUrl;
  return '<div class="vg-help"><div class="vg-h">' + esc(lead) + '</div>'
    + (p ? '<div>' + (g.installerPath ? '아래 설치 파일을 직접 실행해 주세요.' : '아래 폴더에서 새 버전 설치 파일을 직접 실행해 주세요.') + '</div>'
      + '<div class="vg-path"><code id="vgPath" title="' + esc(p) + '">' + esc(p) + '</code>'
      + '<button class="btn sm" type="button" id="vgCopy" data-vg-act="copy" aria-label="설치 파일 경로 복사">복사</button></div>'
      + '<div class="vg-copy-msg" id="vgCopyMsg" role="status" aria-live="polite"></div>' : '')
    + '<div>' + (p ? '그래도 안 되면 담당자에게 문의해 주세요.' : '담당자에게 문의해 주세요.') + '</div></div>';
}
//  "저장되지 않은 변경" 경고(§3, 2026-10-21 결정: 문구만). unsaved 가 바뀔 때마다(connSyncUi) 다시 맞춘다.
function vgSyncWarn(){
  if(!vgBlocked()) return;
  const slot = document.getElementById('vgWarnSlot');
  if(!slot) return;
  const on = vgUnsaved();
  const has = !!slot.firstChild;
  if(on === has) return;
  slot.textContent = '';
  if(!on) return;
  const w = document.createElement('div');
  w.className = 'vg-warn'; w.id = 'vgWarn'; w.setAttribute('role', 'note');
  w.textContent = '저장되지 않은 변경이 있습니다. 업데이트하면 사라집니다.';
  slot.appendChild(w);
}
//  [지금 업데이트] 뒤의 진행과 실패. 살아 있는 영역(role=status, alert)은 그대로 두고 글만 바꾼다(다시 그리면 읽어 주지 않는다).
function vgRenderRun(){
  const ol = document.getElementById('vgSteps'), live = document.getElementById('vgRunLive'), err = document.getElementById('vgErr');
  if(ol){
    ol.textContent = '';
    __vgSteps.forEach((t, i) => {
      const li = document.createElement('li');
      if(__vgBusy && i === __vgSteps.length - 1) li.className = 'now';
      const dot = document.createElement('span'); dot.className = 'vg-dot'; dot.setAttribute('aria-hidden', 'true');
      const tx = document.createElement('span'); tx.textContent = t;
      li.appendChild(dot); li.appendChild(tx); ol.appendChild(li);
    });
  }
  if(live) live.textContent = __vgSteps.length ? __vgSteps[__vgSteps.length - 1] : '';
  if(err) err.textContent = __vgErr;
  const b = document.getElementById('vgPrimary');
  if(b && b.dataset.vgAct === 'update'){
    b.disabled = __vgBusy;
    if(__vgBusy) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
  }
}
function vgFocus(){
  const box = document.getElementById('vgGate');
  if(!box) return;
  const t = box.querySelector('[data-vg-primary]:not([disabled])') || box.querySelector('.vg-card');
  if(t){ try{ t.focus({ preventScroll:true }); }catch(_){ try{ t.focus(); }catch(__){} } }
}
//  뒤 화면 격리. 카드, 토스트, 리사이즈 손잡이, 그리고 #appSurface 안의 제목줄(#hostbar)만 살린다.
//  ★ 제목줄은 #appSurface 안에 있다. 그래서 #appSurface 자체가 아니라 그 자식들에 inert 를 건다(모달이 #appSurface 에 건 것도 걷는다).
//  ★ 풀 때는 걷은 뒤 _updateInert 로 모달 상태를 다시 계산한다(_gateInert 와 같은 방식).
function vgInert(on){
  const set = (el, v) => { if(v){ el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true'); } else { el.removeAttribute('inert'); el.removeAttribute('aria-hidden'); } };
  [...document.body.children].forEach(el => {
    if(el.id === 'vgGate'){ set(el, false); return; }   // 카드는 늘 산다(모달이 열린 채 막히면 _updateInert 가 걸어 둔 inert 를 걷는다)
    if(el.id === 'toastWrap' || el.id === 'loginGate' || el.tagName === 'SCRIPT') return;
    if(el.classList && el.classList.contains('rsz')) return;
    if(el.id === 'appSurface'){
      set(el, false);
      [...el.children].forEach(c => { if(c.id !== 'hostbar') set(c, on); });
      return;
    }
    set(el, on);
  });
  if(!on){ try{ _updateInert(); }catch(_){} }
}
function vgShow(){
  const box = document.getElementById('vgGate');
  if(!box || !__vg) return;
  vgWire(box);
  const first = !document.body.classList.contains('vg-on');
  const changed = __vgShownState !== __vg.state;
  if(changed){ __vgSteps = []; __vgErr = ''; __vgBusy = false; }
  //  로그인 게이트가 떠 있으면 걷는다. 카드보다 위(z 300)라 카드를 가리고, 제목줄까지 덮어 창을 닫을 길이 없어진다. 복귀 때 다시 띄운다.
  if(!SUBWIN && __gateOn){
    const f = document.getElementById('lgForm'), s = document.getElementById('lgStatus');
    const p = { showForm: !!(f && !f.classList.contains('hidden')), statusText: s ? s.textContent : null };
    hideLoginGate();
    __vgLoginPending = p;
  }
  document.body.classList.add('vg-on');
  box.classList.remove('hidden');
  __vgShownState = __vg.state;
  vgRender();
  vgInert(true);
  if(HOST && !PEER && !SUBWIN){
    connSyncUi();                                     // db-locked(편집 잠금 표시)
    if(first) hpost({ cmd:'updateSourceGet' });     // 설치 파일 경로를 모를 때 보일 폴더(__updateSource)
  }
  vgArmTimer();
  if(first || changed) vgFocus();
}
function vgWire(box){
  if(box.__vgWired) return;
  box.__vgWired = true;
  box.addEventListener('click', ev => {
    const b = ev.target && ev.target.closest ? ev.target.closest('[data-vg-act]') : null;
    if(!b || b.disabled || !box.contains(b)) return;
    vgAct(b.dataset.vgAct);
  });
}
function vgAct(a){
  if(a === 'update'){
    if(__vgBusy || SUBWIN) return;
    __vgBusy = true; __vgErr = ''; __vgSteps = ['업데이트 준비 중…'];
    vgRenderRun();
    hpost({ cmd:'updateApply' });                     // 배너의 [지금 업데이트]와 같은 명령(내려받기, 대조, 설치, 다시 시작)
  } else if(a === 'copy'){
    const g = __vg || {};
    vgCopy(g.installerPath || __vgSrcUrl);
  } else if(a === 'close'){
    try{ window.close(); }catch(_){}                  // 열람 창과 관리 창은 호스트가 창을 닫는다(AppWindow 의 WindowCloseRequested)
  }
}
//  경로 복사. 클립보드 API 가 안 되면 숨긴 textarea 로 한 번 더. 결과는 카드 안에 한 줄로 알린다(토스트는 카드 뒤에 깔린다).
function vgCopy(text){
  const say = t => { const m = document.getElementById('vgCopyMsg'); if(m) m.textContent = t; };
  if(!text) return;
  const fallback = () => {
    const box = document.getElementById('vgGate') || document.body;
    const back = document.activeElement;
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    box.appendChild(ta);
    let ok = false;
    try{ ta.select(); ok = !!document.execCommand('copy'); }catch(_){ ok = false; }
    ta.remove();
    if(back && back.focus){ try{ back.focus({ preventScroll:true }); }catch(_){} }
    say(ok ? '경로를 복사했습니다' : '복사하지 못했습니다. 경로를 직접 선택해 주세요');
  };
  try{
    if(navigator.clipboard && typeof navigator.clipboard.writeText === 'function'){
      navigator.clipboard.writeText(text).then(() => say('경로를 복사했습니다'), fallback);
      return;
    }
  }catch(_){}
  fallback();
}
//  웹 쪽 재확인. 호스트도 같은 간격으로 다시 보지만 판정이 그대로면 다시 밀지 않는다(PushGate 는 같은 JSON 을 거른다).
//  그래서 "마지막 확인" 시각은 웹이 gateRecheck 회신으로 새로 고친다. 업데이트 필요와 설치 실패는 다시 보지 않는다(§2.5).
function vgArmTimer(){
  if(__vgTimer){ clearTimeout(__vgTimer); __vgTimer = null; }
  const ms = __vg ? vgEvery(__vg.state) : 0;
  if(!ms || !HOST) return;
  __vgTimer = setTimeout(vgTick, ms);
}
async function vgTick(){
  __vgTimer = null;
  if(!vgBlocked()) return;
  let r = null;
  try{ r = await hostRequest('gateRecheck', {}, 15000); }catch(_){ r = null; }
  if(!vgBlocked()) return;                          // 그 사이 푸시가 풀었다
  if(r && r.ok){
    __vgCheckedAt = Date.now();
    const st = String(r.state || '');
    if(st === 'ok' || (st && st !== __vg.state)){ window.__versionGate({ state: st }); if(!vgBlocked()) return; }
    const t = document.getElementById('vgStatusText'); if(t) t.textContent = vgStatusText();
  }
  vgArmTimer();
}
//  'ok' 가 왔다. 카드를 닫고, 막혔던 적이 있으면 한 번 다시 읽는다.
function vgRecover(){
  const was = vgBlocked();
  __vg = null; __vgShownState = ''; __vgSteps = []; __vgErr = ''; __vgBusy = false;
  if(__vgTimer){ clearTimeout(__vgTimer); __vgTimer = null; }
  const box = document.getElementById('vgGate');
  if(box){ box.classList.add('hidden'); box.textContent = ''; }
  const wasOn = document.body.classList.contains('vg-on');
  document.body.classList.remove('vg-on');
  if(wasOn) vgInert(false);
  if(!was) return;
  //  관리 창: 목록을 다시 받고 보던 항목을 다시 연다(그 화면이 호스트에 다시 묻는다). 열람 창 판정이 먼저다(PEERWIN 이면 아래 메인 몫).
  if(ADMINWIN && !PEERWIN){ if(typeof adminWinReload === 'function') adminWinReload(); return; }
  if(typeof vgRecoverMain === 'function') vgRecoverMain();
}
function vgInstallNotice(){
  if(__vgInstallTold || PEER || SUBWIN) return;      // 열람 창과 관리 창은 말하지 않는다(메인 창이 한 번 말한다)
  __vgInstallTold = true;
  toast('지난 업데이트를 마치지 못했습니다', 'warn', null, 12000);
}

/* ---------- 과제 DB(공식 과제) READ 경로 — 온라인 전용(로컬 캐시 없음) ---------- */
let dbOnline = false;   // 마지막 __applyProjects가 DB 실데이터였는지(true=온라인). false면 dbCatalog는 비어 있다.
// DB 행 배열 → dbCatalog 형태. common_name 우선, 없으면 project_name. 색은 구분 번호(sectionId)로.
//   ★ 이름(customer·section·status)은 표시용이고 판정과 편집은 번호(customerId·sectionId·statusId)로 한다(CODE-TABLE-IDS §4).
function mapDbRows(arr){
  if(!Array.isArray(arr)) return [];
  return arr.map(r => {
    if(!r) return null;
    const u = String(r.uid || '').trim();
    if(!u) return null;
    const name = (String(r.common_name || '').trim() || String(r.project_name || '').trim() || '(이름 없음)');
    return { id:'db-' + u, name, color:sectionColor(r.sectionId), source:'db',
      customer:String(r.customer || ''), section:String(r.section || ''), status:String(r.status || ''),
      customerId:codeIdOf(r.customerId), sectionId:codeIdOf(r.sectionId), statusId:codeIdOf(r.statusId),   // 상태 없음 = null
      startDate:String(r.start_date || ''), endDate:String(r.end_date || ''),
      devStartDate:String(r.dev_start_date || ''),   // 개발시작일(구조 17). 월간보고 과제 수행 기간의 시작. 상세, 편집, Excel 에 쓰인다
      devEndDate:String(r.dev_end_date || ''),   // 개발종료일 — 계약종료일과 별개. 상세·편집·Excel 에만 쓰인다(목록 행은 폭 고정)
      projectName:String(r.project_name || ''), contractName:String(r.contract_name || ''),
      commonName:String(r.common_name || ''),   // 편집 폼이 '통상명칭 비어 있음'과 '사업명과 같음'을 구분해야 해서 원본도 보존
      ident:identNorm(r.ident_name),   // 표시 이름(구조 26, SAME-NAME-IDENT). 화면 표시 전용, 있으면 통상명칭 대신 보인다. name 은 통상명칭 그대로(근태, 회사 글이 쓴다)
      //  구분 안 순서(구조 19 project.sort_no, PROJECT-ADMIN-UX §1.1). 빈 값은 null = 그 구분의 뒤(이름순)
      sortNo:(r.sortNo == null || r.sortNo === '' || !Number.isInteger(Number(r.sortNo)) || Number(r.sortNo) < 0) ? null : Number(r.sortNo),
      note:String(r.note || '') };   // 비고(관리 화면 전용 내부메모) — 편집 폼에서만 노출. 편입분엔 안 넘어감(라벨 최소 메타 원칙)
  }).filter(Boolean);
}
// 호스트가 DB에서 읽은 공식 과제를 주입. 절대 throw하지 않음.
// 이후 단일 목록(state.categories)의 DB 과제를 카탈로그 기준으로 동기화하고, 고아 db-* 태그를 자동 편입한다.
//
// ★ 로컬 캐시 없음(2026-07-24) — 서버 설계문서 §7·장애정책이 'DB 정보를 로컬에 캐싱해 오프라인 지원'을 배제한다.
//   실패("")면 폴백하지 않고 카탈로그를 비운다. stale 카탈로그로 Excel 장표가 뽑히면 '오늘 추출'이라 찍힌 채
//   몇 주 전 데이터가 남에게 전달된다(오정보 유통). 캘린더 본체는 로컬 XML이라 캐시가 없어도 핵심 기능은 무영향.
window.__applyProjects = function(jsonStr){
  try{
    const s = (jsonStr == null) ? '' : String(jsonStr);
    let arr = null;
    if(s && s.trim()){ try{ arr = JSON.parse(s); }catch(_){ arr = null; } }
    if(Array.isArray(arr)){
      dbCatalog = mapDbRows(arr);
      dbOnline = true;
    }else{
      dbCatalog = [];    // 연결/조회 실패 → 못 읽으면 못 읽는다(캐시 폴백 없음)
      dbOnline = false;
    }
  }catch(_){}
  //  내 캘린더 쪽 맞추기(편입 동기화, 새 과제 자동 편입, 저장)는 메인 화면 몫이다(applyProjectsMain). 관리 창은 목록만 쓴다.
  if(typeof applyProjectsMain === 'function') applyProjectsMain();
  refreshDbUi();
  try{ connNoteCatalog(dbOnline); }catch(_){}   // 목록 실패 → 연결 문제인지 한 번 확인(§5)
};
// 카탈로그/구독 변경 후 화면 반영 — 데이터가 이미 적용된 뒤면 재렌더(공식 과제 색/이름 반영) + 열린 선택기·설정·과제관리 상태 갱신
function refreshDbUi(){
  //  열린 화면 다시 그리기는 화면마다 자기 몫이다. 메인 화면(달력, 입력 폼, 과제 관리, 과제 추가 창)은 refreshDbUiMain, 관리 화면(공식 과제)은 refreshDbUiAdmin.
  if(typeof refreshDbUiMain === 'function') refreshDbUiMain();
  try{ updateDbStatusLine(); }catch(_){}
  // '지금 새로고침' 진행 표시가 남아 있으면 결과로 치환(성공=연결됨·N건 / 실패=연결 안 됨 — 캐시가 없어 목록도 비어 있다)
  try{
    const m = document.getElementById('dbMsg');
    if(m && m.textContent){
      m.innerHTML = dbOnline ? (ICON.check + ' 연결됨 (' + dbCatalog.length + '건)')
                             : (ICON.alert + ' 서버에 연결되지 않아 목록을 불러오지 못했습니다');
      m.style.color = dbOnline ? 'var(--accent-2)' : 'var(--danger)';
    }
  }catch(_){}
  if(typeof refreshDbUiAdmin === 'function') refreshDbUiAdmin();
}

/* ---------- 역할(권한) 인터페이스 — 폐지됨 (USER-LOGIN §3.3, 2026-07-30) ----------
   공용 비밀번호 하나로 편집을 열던 모델을 통째로 없앴다. 여기 있던 역할 조회 함수,
   그 역할을 담아 두던 전역 플래그, 호스트가 상태·검증결과·저장결과를 통지하던 콜백 3종,
   설정창 인증 UI 갱신·제출 함수, 그리고 '인증이 필요하다' 안내 함수를 전부 삭제했다.
   (삭제한 이름들은 docs/USER-LOGIN.md §3.3에 남겨 두었다 — 여기 적으면 '사라졌는지'를
    기계로 검사할 수 없다.)

   ★ 이제 JS는 권한을 모른다 — 그리고 알 필요가 없다.
     권한은 '작업 요청 시점'에 호스트의 DB 쓰기 관문이 app_user.edit_role·is_active로 판정하고,
     거부 사유(로그인 필요 / 미등록 / 비활성 / 편집 권한 없음)를 그대로 msg로 돌려준다.
     클라이언트가 캐시한 역할로 미리 막으면 그 캐시가 낡는 순간부터 반드시 틀린다. */

/* ---------- 사용자 로그인(세션 유지) — USER-LOGIN §2.3 ----------
   인증(정말 본인인가)=회사 시스템(netcus) · 인가(이름·소속·권한)=우리 DB(app_user). 둘 다 호스트가 하고
   여기 JS는 화면 전환만 한다. 호스트 계약은 셋뿐: userSessionGet / userLogin / userLogout.
   ★ 실제로 뚫렸던 것들이라 그대로 지킨다:
     ① 게이트는 부팅에서 '동기적으로' 뜬다. 비동기 회신 뒤에 달면 캘린더와 실데이터가 먼저 보인다(2차 실패).
     ② .overlay 클래스를 쓰지 않는다 — 배경클릭·ESC·모달스택 닫기 대상이라 차단이 뚫린다.
     ③ 포커스 격리(inert)가 없으면 Shift+Tab 몇 번으로 덮개 뒤 버튼이 눌려 로그인 없이 저장까지 됐다.
     ④ 브라우저 단독(!HOST)은 게이트를 절대 띄우지 않는다 — netcus에 CORS 헤더가 없어 로그인이
        원천 불가라(§2.6 실측), 차단하면 영구히 잠긴다.
     ⑤ 비밀번호는 JS 변수·localStorage 어디에도 남기지 않는다. 칸에서 바로 호스트로 보내고 비운다. */
let currentUser = null;   // {loginId,name,title,orgUnit} | null(미로그인) — 권한은 담지 않는다(호스트가 판정)
let __gateOn = false;
// 권한 코드 → 사람이 읽는 문장. 원시 코드값(admin/editor/viewer, all/unit_tree/self)을 그대로 노출하지 않는다 —
// 화면은 '무엇을 할 수 있는가'를 말해야 하고, 코드값은 DB 스키마의 사정일 뿐이다.
// ★ 문구는 한 줄에 들어가야 한다 — .us-kv 가 라벨:값을 같은 줄에 붙이기 때문에, 값이 길면 400px 위젯 폭에서
//   되접혀 2줄 절약이 도로 사라진다. 그래서 서술형('… 할 수 있다')을 명사 나열로 줄였다.
const US_EDIT_ROLE  = { admin:'관리자(추가, 수정, 삭제)', editor:'편집자(추가, 수정)', viewer:'열람자(조회만)' };
//  ★ 1인칭('내 부서')을 쓰지 않는다 — 이 매핑표는 「사용자 정보」(내 권한)와 「직원 편집」(**남의 권한**)이
//    같이 쓴다. 남의 폼에서 '내 부서'라고 하면 그 '나'가 누구인지 화면이 거짓말을 한다(2026-09-10).
const US_VIEW_SCOPE = { all:'전체(모든 구성원)', unit_tree:'소속 조직(본인 부서와 하위)', self:'본인만' };
// 모르는 값은 숨기지 않고 그대로 보여준 뒤 '알 수 없는 값'을 덧붙인다 — DB에 새 코드가 생겼을 때
// 화면이 조용히 틀린 설명을 하는 것보다 관리자에게 물어볼 단서를 남기는 편이 낫다(빈 값은 표시할 게 없어 —).
function usRoleText(map, v){ const k = String(v == null ? '' : v).trim(); return map[k] || (k ? k + ' (알 수 없는 값)' : '-'); }    // 재진입 가드 — 연타로 조회가 겹치면 늦게 온 회신이 먼저 온 것을 덮는다
/* ── 이 구역에는 **관리자 상태가 없다**(2026-09-10 사용자 결정) ─────────────
   「구성원 보기」와 「구성원 편집」은 완전히 독립이다. 그래서 여기에는 __mbAdmin·__mbTitles·
   __mbInactive·__mbOrder 같은 값이 아예 없고, 회신에 admin 필드가 실려 와도 이 구역은 읽지 않는다.
   ★ 편집 상태는 전부 ua* 로 따로 산다(아래 「구성원 편집」 구역). 이름부터 갈라 두는 이유는
     한 모달의 상태가 다른 모달을 물들이지 않게 하기 위해서다 — 섞이면 "이 값은 어느 화면 것인가"를
     아무도 확신할 수 없게 되고, 그때부터는 고칠 때마다 반대쪽이 깨진다.                        */
// 정렬은 sortOrder → name. 서버가 이미 그 순서로 주지만, 트리는 부모별로 다시 묶으므로 여기서도 필요하다.
function mbCmp(a, b){
  const sa = Number(a && a.sortOrder != null ? a.sortOrder : 0), sb = Number(b && b.sortOrder != null ? b.sortOrder : 0);
  if(sa !== sb) return sa - sb;
  return String(a && a.name || '').localeCompare(String(b && b.name || ''), 'ko');
}
// 부모 이름 → 자식 노드 배열. 트리 렌더와 서브트리 계산이 같은 규칙을 쓰도록 한 곳에서 만든다.
function mbChildMap(units){
  const kids = new Map();
  for(const u of units){
    const p = (u && u.parent != null) ? String(u.parent) : '';
    if(!p) continue;
    if(!kids.has(p)) kids.set(p, []);
    kids.get(p).push(u);
  }
  return kids;
}
//  열람 창과 그 프레임, 관리 창은 메인 창의 테마를 따라간다(테마는 메인 창에서만 고른다).
if(PEER || SUBWIN){
  window.addEventListener('storage', ev => { if(ev && ev.key === 'tc_theme') try{ applyTheme(ev.newValue || 'system'); }catch(_){} });
}

/* ---------- CRUD ---------- */
// P3.5 단일 목록 모델: state.categories = 캘린더의 '유일한' 과제 목록. DB 유래 과제도 source:'db'로 여기에 함께 담기고 XML에 영속된다.
// (이전의 이중 목록 — state.categories vs dbCatalog — 은 소비 지점 33곳 중 일부만 병합돼 필터바에 DB 과제가 안 뜨는 실버그를 낳았다.)
// dbCatalog = DB 전체 목록(구독 후보) — 카탈로그 화면·재연결 select 전용. 사용자가 고른 것(구독)만 state.categories로 편입된다.
let dbCatalog = [];   // [{ id:'db-<uid>', name, color, source:'db', customer, section, status, customerId, sectionId, statusId, startDate, endDate, devStartDate, devEndDate, projectName, contractName, commonName, ident }]
/* ---------- 코드값 고정 번호(CODE-TABLE-IDS §3) ----------
   ★ 동작은 이름 글자가 아니라 이 번호로 판정한다. 이름은 관리 화면에서 바꿀 수 있고 바꿔도 동작은 그대로다.
   ★ 호스트에 같은 표가 한 벌 있다(widget/ProjectDb.cs 의 CodeIds). 시험(code-ids-app)이 둘을 대조한다.
   ★ 2026-10-26 부터 번호는 표시(상태 색)에만 쓴다. 숨김, 삭제를 막는 행이나 날짜를 잠그는 구분은 없다(PROJECT-ADMIN-UX §1.4). */
const CODE_ID = { STATUS_ACTIVE: 1, STATUS_ENDED: 2 };
// 번호 정규화 — 양의 정수만 번호다(그 밖은 null = 없음).
const codeIdOf = v => { const n = Number(v); return (Number.isInteger(n) && n > 0) ? n : null; };
//  구분 색 = 번호 기준(CODE-TABLE-IDS §3-4). 표에 없는 번호는 기본색. 1=일반계약 · 2=선진행 · 3=사업부관리(시드)
const DB_SECTION_COLORS = { 1: '#3e5be0', 3: '#8a5cf6', 2: '#c2770a' };
function sectionColor(sectionId){ return DB_SECTION_COLORS[codeIdOf(sectionId)] || '#5b6b7d'; }
const dbCatalogById = id => dbCatalog.find(c => c.id === id) || null;
/* ---------- 과제 이름 표시: 표시 이름이 있으면 통상명칭 대신(구조 26, docs/SAME-NAME-IDENT.md 5절) ----------
   화면 이름은 표시 이름(ident)이 있으면 그 글자, 비면 통상명칭이다(구조 26 이전과 똑같다). 꼬리표, 괄호, 둘째 칸은 없다(12/07 사용자 결정).
   ★ name(통상명칭)은 DB 소유 그대로 둔다. 근태와 회사로 나가는 글, 월간 문서, Excel, 보고 기록은 name 만 쓴다(결정 5).
     표시 이름은 따로 나른다: dbCatalog 의 ident(mapDbRows), 편입분의 ident(syncSubscribedDbMeta, 저장 경로는 이 키를 모른다),
     열람 창 과제의 ident(호스트가 싣는다), 과제 탭 DTO 의 identName(pcProjFromDto, pcWatchFromDto 가 ident 로 옮긴다).
   글자 판(projName, catLabel)은 select, title, aria-label, 토스트에 쓰고, HTML 판(projNameHtml, catLabelHtml)은 그 글자를 이스케이프한 것이다.
   wrap 인자는 옛 호출 모양을 위해 받기만 한다(줄바꿈과 말줄임은 칸의 CSS 가 정한다, 구조 26 이전과 같다). */
//  ★ 함수 선언으로 둔다(끌어올림). mapDbRows 같은 앞쪽 코드도 부른다. 30 은 호스트 ProjectDb.IdentNameMax 와 같다.
//    셈은 호스트 IdentNameLength 와 같다: NFC 로 맞춘 뒤 코드 포인트 30개(이모지 같은 서로게이트 쌍을 반으로 자르지 않고, 풀어 쓴 한글은 모아 쓴 글자로 센다).
function identNorm(v){ return [...String(v ?? '').replace(/[\r\n]+/g, ' ').trim().normalize('NFC')].slice(0, 30).join(''); }
function catIdent(c){
  if(!c) return '';
  if(c.ident != null) return identNorm(c.ident);
  if(c.source !== 'db') return '';
  const live = dbCatalogById(c.id);
  return live ? identNorm(live.ident) : '';
}
function projName(name, ident){ return identNorm(ident) || String(name ?? ''); }
function projNameHtml(name, ident, wrap){ return esc(projName(name, ident)); }
function catLabel(c){ return c ? projName(c.name, catIdent(c)) : ''; }
//  wrap 은 이제 쓰지 않는다(꼬리표 없앤 뒤 남은 인자, 부르는 곳이 많아 그대로 둔다)
function catLabelHtml(c, wrap){ return c ? projNameHtml(c.name, catIdent(c), wrap) : ''; }
//  정렬: 통상명칭 기준 그대로, 같은 이름끼리만 표시 이름이 둘째 열쇠다(결정 8). 호출부의 이름 비교가 0 일 때만 쓴다.
function identTieCmp(a, b){ return catIdent(a).localeCompare(catIdent(b), 'ko'); }
/* ---------- 끌어서 순서 바꾸기 공용 손(ordDragInit) ----------
   내 과제, 공식 과제 목록, 날짜 패널이 같이 쓴다. 복사본이 셋이면 규칙이 갈라져서(2026-11-11 사용자) 한 곳에 둔다.
   HTML5 끌어 놓기는 자동화에서 멈추고 WebView2 와 터치에서 동작이 달라 포인터 이벤트로 한다.
   손잡이를 누르고 5px 넘게 움직이면 끌기다. 잡은 줄의 복제본(<cls>-drag-ghost)이 따라오고 원래 자리는 <cls>-drag-src,
   놓을 자리에 선(<cls>-drop-before/after), 끄는 동안 body 에 <cls>-dragging. Esc, pointercancel, 창 포커스 잃기는 취소.
   놓을 자리: 포인터 아래 줄이 대상이다. 위로 옮기면 그 줄 위쪽, 아래로 옮기면 아래쪽에 선을 긋고 놓으면 그 줄 자리로 간다.
   자기 자신 위면 아무것도 없다. nearest 면 줄 사이 틈이나 목록 밖도 가장 가까운 줄이다(아래 끝이 포인터보다 아래인 첫 줄, 없으면 끝 줄).
   o: root, grip(손잡이 선택자), row(줄 선택자), rows(src) 같이 옮길 수 있는 줄들(보이는 순서), idOf(row), canStart(row),
      cls('cat' 기본, 공식 목록은 'off'), ghostIn() 복제본을 붙일 곳, ghost(gh, row) 부르는 쪽의 복제본 손질(row = 잡은 원래 줄), nearest,
      scroller 와 scrollPad()(위쪽 붙은 머리 높이): 그 끝 근처에서 저절로 스크롤, onStart(d), onEnd(drop, d).
   drop = { id, target, after, index }(index 는 rows 안의 끼워 넣을 자리 0..n). 놓을 자리가 없거나 취소면 null. */
function ordDragInit(o){
  const root = o.root; if(!root) return;
  const C = o.cls || 'cat', idOf = o.idOf || (r => r.dataset.id);
  const RAF = o.scroller && typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
  let d = null, raf = 0;
  const clearDrop = () => root.querySelectorAll(`.${C}-drop-before,.${C}-drop-after`).forEach(x => x.classList.remove(`${C}-drop-before`, `${C}-drop-after`));
  //  포인터 아래 줄. jsdom 처럼 elementFromPoint 가 없으면 마지막 이벤트 대상으로 본다
  const rowAt = rs => {
    const el = (document.elementFromPoint ? document.elementFromPoint(d.cx, d.cy) : null) || d.t;
    const r = el && el.closest ? el.closest(o.row) : null;
    if(r && rs.includes(r)) return r;
    if(!o.nearest || !rs.length) return null;
    return rs.find(x => d.cy < x.getBoundingClientRect().bottom) || rs[rs.length - 1];
  };
  const mark = () => {
    clearDrop(); d.drop = null;
    const rs = o.rows(d.row), from = rs.findIndex(x => idOf(x) === d.id), r = rowAt(rs), ti = r ? rs.indexOf(r) : -1;
    if(from < 0 || ti < 0 || ti === from) return;
    const after = ti > from;
    r.classList.add(after ? `${C}-drop-after` : `${C}-drop-before`);
    d.drop = { id: d.id, target: idOf(r), after, index: after ? ti + 1 : ti };
  };
  const autoScroll = () => {
    const s = o.scroller, r = s.getBoundingClientRect(); if(!r.height) return;
    const top = r.top + (o.scrollPad ? o.scrollPad() : 0) + 40, bot = r.bottom - 40;
    let v = 0;
    if(d.cy < top) v = -Math.ceil((top - d.cy) / 6);
    else if(d.cy > bot) v = Math.ceil((d.cy - bot) / 6);
    if(v) s.scrollTop += Math.max(-14, Math.min(14, v));
  };
  const tick = () => { if(!d || !d.on) return; autoScroll(); mark(); raf = RAF(tick); };
  const end = apply => {
    const st = d; if(!st) return;
    d = null;
    document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', up, true);
    document.removeEventListener('pointercancel', cancel, true); document.removeEventListener('keydown', key, true);
    if(!st.on) return;
    if(raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf); raf = 0;
    if(st.ghost) st.ghost.remove();
    document.body.classList.remove(`${C}-dragging`); clearDrop();
    root.querySelectorAll(`.${C}-drag-src`).forEach(x => x.classList.remove(`${C}-drag-src`));
    if(o.onEnd) o.onEnd(apply ? st.drop : null, st);
  };
  function move(ev){
    if(!d || ev.pointerId !== d.pid) return;
    d.cx = ev.clientX; d.cy = ev.clientY; d.t = ev.target;
    if(!d.on){
      if(Math.hypot(d.cx - d.x0, d.cy - d.y0) < 5) return;
      d.on = true;
      if(o.onStart) o.onStart(d);
      //  onStart 가 다시 그렸을 수 있으니 잡은 줄을 새로 찾는다
      const row = o.rows(d.row).find(x => idOf(x) === d.id) || d.row; d.row = row;
      const rc = row.getBoundingClientRect();
      d.dx = d.x0 - rc.left; d.dy = d.y0 - rc.top;
      const gh = row.cloneNode(true); gh.classList.add(`${C}-drag-ghost`); gh.setAttribute('aria-hidden', 'true');
      gh.removeAttribute('data-id'); if(o.ghost) o.ghost(gh, row);
      if(rc.width) gh.style.width = rc.width + 'px';
      ((o.ghostIn && o.ghostIn()) || document.body).appendChild(gh); d.ghost = gh;
      row.classList.add(`${C}-drag-src`); document.body.classList.add(`${C}-dragging`);
      if(RAF) raf = RAF(tick);
    }
    if(ev.preventDefault) ev.preventDefault();
    d.ghost.style.left = (d.cx - d.dx) + 'px'; d.ghost.style.top = (d.cy - d.dy) + 'px';
    mark();
  }
  function up(ev){ if(d && ev.pointerId === d.pid){ if(d.on){ d.cx = ev.clientX; d.cy = ev.clientY; d.t = ev.target; mark(); } end(true); } }
  function cancel(ev){ if(d && ev.pointerId === d.pid) end(false); }
  function key(ev){ if(ev.key === 'Escape' && d && d.on){ ev.preventDefault(); ev.stopImmediatePropagation(); end(false); } }
  root.addEventListener('pointerdown', ev => {
    if(d || ev.button !== 0 || ev.isPrimary === false) return;
    const h = ev.target.closest && ev.target.closest(o.grip); if(!h) return;
    const row = h.closest(o.row); if(!row || !idOf(row) || (o.canStart && !o.canStart(row))) return;
    ev.preventDefault();   // 글자 선택과 터치 스크롤을 막는다
    d = { id: idOf(row), row, x0: ev.clientX, y0: ev.clientY, cx: ev.clientX, cy: ev.clientY, t: ev.target, pid: ev.pointerId, on: false, ghost: null, drop: null };
    document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', cancel, true); document.addEventListener('keydown', key, true);
  });
  window.addEventListener('blur', () => { if(d) end(false); });
}
//  항목 → 도킹할 오버레이 · 여는 길(여는 함수는 아래 AH_OPEN). 여는 길은 **지금 그 화면으로 가는 문 그대로**다 — 발주처·구분·상태·휴지통(회사 과제)은
//  공식 과제 화면 하단 줄의 버튼(#offCustMgr · #offCodeMgr · #offTrash)을 **누른다**(위젯에서만 보이는 버튼이라 숨어 있어도
//  click() 은 같은 배선을 탄다). 그래서 관문(위젯·온라인)·인자·뒤처리가 한 벌이다 — 관문 호출을 새로 늘리지 않는다.
const AH_ITEMS = {
  members:  { t: '구성원',      ov: 'userAdminModal' },
  title:    { t: '직급',        ov: 'orgTitleModal', tab: 'title' },
  unit:     { t: '소속',        ov: 'orgTitleModal', tab: 'unit' },
  //  ★ 두 휴지통은 이름이 같다(ADMIN-HUB-3 M2·M3 — 「퇴사자」·「삭제된 항목」→「🗑 휴지통」). 위치 줄의 묶음(👥 사람 › / 📁 회사 과제 ›)이 가른다.
  //    항목 id(gone · trash)는 그대로 둔다 — 기억(tc_adminLast)·시험·루프가 그 id 로 고른다.
  gone:     { t: '휴지통',      ov: 'trashModal' },
  projects: { t: '공식 과제',   ov: 'officialModal' },
  cust:     { t: '발주처',      ov: 'customerModal' },
  //  구분 = 지금 문(#offCodeMgr · 구분 탭으로 연다) 그대로 · 상태 = 같은 관문(offEditGuard: 위젯·온라인)을 지나 상태 탭으로 연다.
  section:  { t: '구분',        ov: 'codeModal', tab: 'section' },
  status:   { t: '상태',        ov: 'codeModal', tab: 'status' },
  trash:    { t: '휴지통',      ov: 'trashModal' },
  //  회의실 = 회사 공용 회의실 목록(#roomAdminModal). 이 화면에만 문이 있다(일반 사용자 화면의 회의실 관리는 없앴다).
  rooms:    { t: '회의실',      ov: 'roomAdminModal' },
  //  전체 메시지 = 활성 사용자 전원에게 보내는 글과 보낸 목록(#bcModal). 이 화면에만 문이 있다
  broadcast: { t: '전체 메시지', ov: 'bcModal' },
};
//  옛 항목 id 별칭(N5) — 기억(tc_adminLast)에 남은 값 · 루프·시험의 openAdminHub('orgtitle'|'codes') 를 새 항목으로 읽는다.
const AH_ALIAS = { orgtitle: 'title', codes: 'section' };
const ahItemId = v => (v != null && Object.prototype.hasOwnProperty.call(AH_ALIAS, v)) ? AH_ALIAS[v] : v;
const ahHasItem = v => Object.prototype.hasOwnProperty.call(AH_ITEMS, ahItemId(v));       // 지금 고른 항목 · 지금 오른쪽 칸에 도킹된 오버레이(언제나 하나 이하)
let __ahRole = { login: '', admin: null };       // userInfoGet 회신이 알려 준 값(이번 실행 · 그 계정) — null = 모른다
let __ahProbing = false, __ahCountT = 0;
function ahMe(){ return (currentUser && currentUser.loginId) ? String(currentUser.loginId) : ''; }

/* ── 관리자 확인(입구 표시용 · H6·H7·H8) ── */
const AH_SEEN = id => 'tc_adminSeen:' + id;
function ahIsAdmin(){
  if(!HOST || PEER) return false;
  const me = ahMe(); if(!me) return false;
  if(__ahRole.login === me && __ahRole.admin !== null) return __ahRole.admin === true;
  try{ return localStorage.getItem(AH_SEEN(me)) === '1'; }catch(_){ return false; }
}
function ahNoteRole(isAdmin){
  const me = ahMe(); if(!me) return;
  __ahRole = { login: me, admin: !!isAdmin };
  try{ if(isAdmin) localStorage.setItem(AH_SEEN(me), '1'); else localStorage.removeItem(AH_SEEN(me)); }catch(_){}
  ahSyncEntries();
  ahPaintWho();
}
//  조용한 확인 — 기존 읽기 명령(userInfoGet) 하나. 실패하면 아무것도 바꾸지 않는다(모르면 모르는 채로).
//   ★ 결과를 Promise 로 돌려준다(true 관리자 · false 아님 · null 모름 — 실패·계정 바뀜) — 관리 화면을 열지 말지를 이 회신으로 정한다
//     (openAdminHub 의 관문 · 2026-10-06). 이미 묻는 중이면 **같은 Promise** 를 준다(두 번 묻지 않는다 · 늦게 온 쪽이 덮지 않는다).
let __ahProbeP = null;
function ahProbe(){
  if(!HOST || PEER || !currentUser) return Promise.resolve(null);
  if(__ahProbing && __ahProbeP) return __ahProbeP;
  __ahProbing = true;
  const me = ahMe();
  __ahProbeP = hostRequest('userInfoGet', {}, 10000).then(r => {
    __ahProbing = false; __ahProbeP = null;
    if(ahMe() !== me) return null;   // 그 사이 계정이 바뀌었다 — 남의 회신을 내 것으로 적지 않는다
    if(r && r.ok && r.info){
      const inf = r.info, active = Number(inf.is_active == null ? 1 : inf.is_active) !== 0;
      const isAdmin = String(inf.edit_role == null ? '' : inf.edit_role).trim() === 'admin' && active;
      ahNoteRole(isAdmin);
      return isAdmin;
    }
    return null;
  }, () => { __ahProbing = false; __ahProbeP = null; return null; });
  return __ahProbeP;
}
//  입구 ①③의 표시를 지금 값에 맞춘다(① ⋯ 메뉴만 남는다. ② 사용자 정보 카드는 J5 로, ③ 내 과제 지름길은 2026-10-30 에 없앴다).
function ahSyncEntries(){
  const on = ahIsAdmin();
  const mm = document.getElementById('mmAdmin'); if(mm) mm.classList.toggle('hidden', !on);          // ① ⋯ 메뉴(J1)
}
function ahPaintWho(){
  const w = document.getElementById('ahWho'); if(!w) return;
  const nm = currentUser ? String(currentUser.name || currentUser.loginId || '') : '';
  w.textContent = (ahIsAdmin() ? '관리자' + (nm ? ' ' : '') : '') + nm;   // DB 문자열 — textContent 로만
}

/* ── 열기 · 항목 고르기 ── */
//  item: 열 항목(없거나 이상하면 마지막 항목 · H5) · opt.returnTo: 닫으면 돌아갈 입구(H12) · opt.dock: 이미 준비된 오버레이를 바로 도킹(H9)
function openAdminHub(item, opt){
  if(PEER) return;
  //  ★ ADMIN-WINDOW(2026-10-22). 관리 화면은 **따로 뜨는 관리 창**에서만 연다. 메인 창의 입구는 호스트에 adminOpen 만 보낸다
  //    (호스트가 세션의 사람이 관리자인지 보고 창을 열거나 앞으로 가져온다). 아래 흐름(관문, 틀, 도킹)은 관리 창(ADMINWIN)에서만 돈다.
  if(!ADMINWIN){ if(typeof adminWinOpen === 'function') adminWinOpen(item); return; }
  if(typeof ahOpenHub === 'function') ahOpenHub(item, opt);
}
window.__adminWinOpen = function(o){
  if(!ADMINWIN || !o || typeof o !== 'object') return;
  const me = o.me;
  if(me && typeof me === 'object' && me.loginId != null && String(me.loginId)){
    currentUser = { loginId:String(me.loginId), name:String(me.name || ''), title:String(me.title || ''), orgUnit:String(me.orgUnit || '') };
  }
  if(!currentUser) return;
  openAdminHub(ahHasItem(o.item) ? ahItemId(o.item) : null);   // 이미 열려 있으면 그 항목으로만 옮긴다(항목이 없으면 보던 항목)
};
//  호스트가 창 테두리의 ✕(Alt+F4, 작업 표시줄의 닫기)를 받으면 먼저 이것을 묻는다(AppWindow.AskCloseAsync).
window.__winCloseRequest = function(){ return (ADMINWIN && typeof adminWinCloseCheck === 'function') ? adminWinCloseCheck() : (ATTENDWIN && typeof atWinCloseCheck === 'function') ? atWinCloseCheck() : 'close'; };

/* ---------- 모달 공통 ----------
   닫기는 반드시 closeOverlay()를 거친다. 예전엔 배경클릭·Esc·×·confirmBox 등 6곳이 각자
   classList.add('hidden')을 직접 불러, 한 곳에만 전환을 붙이면 나머지는 계속 뚝 끊겼다.
   또 .hidden은 모달 A11y(_modalStack)와 confirmBox의 MutationObserver가 감시하는 계약이라
   '언제 hidden이 붙는가'가 한 곳이어야 포커스 복원·Promise 해소 순서가 어긋나지 않는다. */
const MD_OUT = 120;   // ms — CSS .overlay.closing 의 .12s와 같은 값(둘 중 하나만 바꾸면 튄다)
function _reducedMotion(){
  try{ return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(_){ return false; }
}
function isOverlayOpen(ov){ return !!ov && !ov.classList.contains('hidden') && !ov.classList.contains('closing'); }
function closeOverlay(ov){
  if(!ov || ov.classList.contains('hidden') || ov.classList.contains('closing')) return;   // 중복 호출(Esc 연타 등) 무시
  // 실행 중 잠금 — 닫기 경로가 하나로 모였으므로 배경클릭·Esc·×·취소가 전부 여기서 함께 막힌다.
  // (닫아도 호스트 작업은 계속되는데 결과를 알릴 곳만 사라지는 상황을 방지)
  //  과제 일정 상세 창: 글 칸에 고친 글이 있거나 칸을 보내는 중이면 저장이 끝난 뒤 닫는다(docs/PC-EVENT-INLINE.md 3.3, 2026-11-26)
  if(ov.id === 'pcDetailModal' && typeof pcDeBeforeClose === 'function'){ let wait = false; try{ wait = pcDeBeforeClose(); }catch(_){} if(wait) return; }
  if(ov.dataset.busy === '1') return;
  //  관리 화면의 닫기 갈래(도킹 창, 허브, 직급·소속 뒤처리)는 closeOverlayAdmin, 메인 화면의 뒤처리는 closeOverlayMain 이 한다.
  if(typeof closeOverlayAdmin === 'function' && closeOverlayAdmin(ov)) return;
  if(typeof closeOverlayMain === 'function') closeOverlayMain(ov);
  tfCloseIn(ov);   // 열려 있던 시각 목록(창에 붙어 있다)도 닫는다. 다시 열 때 예전 목록이 떠 있지 않게
  const done = () => { ov.__closeTimer = null; ov.classList.remove('closing'); ov.classList.add('hidden'); if(ov.id === 'adminHub' && typeof ahAfterClose === 'function') ahAfterClose(); };
  if(_reducedMotion()){ done(); return; }
  ov.classList.add('closing');
  ov.__closeTimer = setTimeout(done, MD_OUT);
}
function openModal(sel){
  const ov = typeof sel === 'string' ? $(sel) : sel; if(!ov) return;
  tipHide();   // 창이 뜨면 마우스 올림 말풍선은 닫는다
  //  ★ 「⚙ 관리」(H4) — 관리 화면이 열려 있으면 그 항목의 모달은 **오른쪽 칸에 도킹**된다(창 위에 창을 띄우지 않는다).
  //    열기 함수(openUserAdmin · openOrgTitle · openTrash · openOfficialModal · openCustomerModal · openCodeModal)는 그대로다 —
  //    판정은 여기 한 곳이다(ahRouteOpen). 관리 화면이 닫혀 있으면 지금처럼 단독으로 뜬다(시험·루프의 직접 호출 호환).
  if(typeof ahRouteOpen === 'function' && ahRouteOpen(ov)) return;
  if(ov.__closeTimer){ clearTimeout(ov.__closeTimer); ov.__closeTimer = null; }   // 닫는 중 재오픈 → 페이드아웃 취소
  ov.classList.remove('closing');
  ov.classList.remove('hidden');
}
function closeModal(sel){ closeOverlay(typeof sel === 'string' ? $(sel) : sel); }
function openOverlays(){ return $$('.overlay').filter(isOverlayOpen); }   // 닫히는 중인 건 '열린 모달'이 아니다
function closeTopModal(){
  const open = openOverlays();
  if(open.length){ closeOverlay(open[open.length-1]); return true; }
  return false;
}
/* ---------- 폼 dirty-check (우발적 닫기 방지: 배경 클릭 · ESC) ---------- */
// quickAdd 등 입력 창만 가드(isGuardedModal). 열 때 폼 스냅샷을 __openSnap에 저장하고, 닫기 직전 비교해 변경분이 있으면 확인.
function formSnapshot(ov){
  const base = [...ov.querySelectorAll('input,select,textarea')].map(function(el){ return (el.type==='checkbox'||el.type==='radio') ? (el.checked?'1':'0') : (el.value||''); }).join('');
  // 미리알림 모드 세그는 <button> — input 캡처 밖이라 별도로 활성값을 접어 넣어야 변경이 dirty로 잡힌다(무음 유실 방지).
  // 단위는 이제 <select>라 위 base가 이미 캡처한다.
  const rem = [...ov.querySelectorAll('.seg-b.active[data-remmode]')].map(function(b){ return b.dataset.remmode; }).join('|');
  return base + '' + rem;
}
// ★ #userEditModal 도 가드 대상이다(2026-09-10) — 남의 직급·권한을 고쳐 놓고 Esc 나 배경 클릭 한 번에
//   조용히 버려지면, 관리자는 저장된 줄 알고 창을 닫는다. 스냅샷 기준은 userEdOpen 이 __openSnap 에 남긴다.
function isGuardedModal(ov){ return !!ov && (ov.id==='quickAdd' || ov.id==='settingsModal' || ov.id==='userEditModal' || ov.id==='pcFormModal'); }
function confirmDiscardIfDirty(ov){
  if(!isGuardedModal(ov)) return Promise.resolve(true);
  // 설정은 formSnapshot을 쓰지 않는다 — 스냅샷은 모든 input의 value를 이어 붙이므로 비밀번호가
  // 문자열로 흘러나온다. 대신 '저장 안 됨' 배지(값이 아니라 편집 여부)만 보고 판단한다.
  if(ov.id === 'settingsModal'){
    const dirty = ['updBadge'].some(id => { const b = document.getElementById(id); return b && b.classList.contains('dirty'); });
    if(!dirty) return Promise.resolve(true);
    return confirmBox('저장하지 않고 닫기', '저장하지 않은 입력이 있습니다. 저장 버튼을 누르지 않으면 사라집니다.', '닫기')
      .then(function(r){ return r === 'ok'; });
  }
  if(formSnapshot(ov) === (ov.__openSnap||'')) return Promise.resolve(true);
  // confirmBox 반환: 'ok'(닫기) 또는 false([취소], Esc, 바깥 누름) → 'ok'만 truthy로 매핑(안전 기본=편집을 이어 간다).
  //   [계속 편집]은 [취소]와 같은 일이라 두지 않는다(단추 하나로).
  return confirmBox('저장하지 않고 닫기', '저장하지 않고 닫을까요? 변경한 내용이 사라집니다.', '닫기').then(function(r){ return r === 'ok'; });
}

/* ---------- 모달 접근성: 포커스 트랩 · 복원 · 배경 inert ----------
   모든 오버레이는 openModal로 열리고 닫기는 여러 경로(closeModal/closeTopModal/백드롭/확인모달)로
   흩어져 있어, .hidden 토글을 MutationObserver로 감지해 한 곳에서 처리한다. */
const _modalStack = [];   // [{ov, opener}]  — 중첩(예: 편집 중 삭제 확인) 지원
function _focusables(el){
  return [...el.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter(n => !n.classList.contains('hidden') && n.offsetParent !== null);
}
function _updateInert(){
  //  버전 관문 카드가 떠 있는 동안은 카드의 격리(vgInert)가 이긴다. 모달이 열리고 닫혀도 뒤 화면은 inert, 제목줄은 산다.
  if(vgBlocked() && document.body.classList.contains('vg-on')){ vgInert(true); return; }
  const anyOpen = _modalStack.length > 0;
  [...document.body.children].forEach(el => {
    if(el.classList && el.classList.contains('overlay')) return;   // 오버레이 자신은 제외(숨겨진 건 display:none)
    if(el.id === 'shotViewer') return;                             // 사용설명서 이미지 확대 뷰는 모달 위 최상단 오버레이
    if(el.id === 'toastWrap') return;                               // 토스트는 계속 알림 가능해야 함
    if(el.id === 'loginGate') return;                               // 로그인 게이트는 모든 모달 위 — inert가 붙으면 입력 자체가 막힌다
    if(anyOpen){ el.setAttribute('inert',''); el.setAttribute('aria-hidden','true'); }
    else { el.removeAttribute('inert'); el.removeAttribute('aria-hidden'); }
  });
}
function _onModalOpened(ov){
  //  ★ 연 요소를 열기 쪽이 **미리 정해 둘 수 있다**(ov.__returnTo) — 「⚙ 관리」는 입구 창(사용자 정보·내 과제)을 닫고 열리므로
  //    이 콜백이 돌 때의 activeElement 는 이미 닫힌 창 안의 버튼이다. 닫으면 그 입구를 연 자리로 돌아가야 한다(H12).
  _modalStack.push({ ov, opener: ov.__returnTo || document.activeElement });
  ov.__returnTo = null;
  _updateInert();
  // 첫 가시 입력 우선, 없으면 첫 포커스 가능 요소 — 단 모달이 자기 첫 포커스를 정하면(ov.__focusFirst · 「⚙ 관리」 = 고른 항목 버튼) 그것.
  const own = (typeof ov.__focusFirst === 'function') ? ov.__focusFirst() : null;
  const firstInput = ov.querySelector('input:not([type=hidden]):not([disabled]):not(.hidden), textarea:not([disabled]), select:not([disabled])');
  const f = _focusables(ov);
  const tgt = own || firstInput || f[0] || ov;
  try{ tgt.focus({preventScroll:true}); }catch(_){ try{ tgt.focus(); }catch(__){} }
}
function _onModalClosed(ov){
  const idx = _modalStack.findIndex(s => s.ov === ov);
  let opener = null;
  if(idx >= 0){ opener = _modalStack[idx].opener; _modalStack.splice(idx, 1); }
  //  「⚙ 관리」가 어떤 길로 닫혔든(closeOverlay 가 아니라 .hidden 만 붙여도) 도킹 창은 제자리로 — closeOverlay 의 뒤처리와 같은 함수(멱등).
  if(ov.id === 'adminHub' && typeof ahAfterClose === 'function') ahAfterClose();
  _updateInert();
  // 닫기에 페이드(MD_OUT)가 생기면서 '닫고 곧바로 다른 모달 열기'(보고서 → 설정 등)의 순서가 뒤집힌다:
  // 새 모달이 먼저 포커스를 잡은 뒤에 이 콜백이 도착한다. 이미 다른 열린 모달이 포커스를 쥐고 있으면 빼앗지 않는다.
  const ae = document.activeElement;
  const aeOv = ae && ae.closest ? ae.closest('.overlay') : null;
  if(aeOv && aeOv !== ov && !aeOv.classList.contains('hidden')) return;
  // 닫힌 모달을 연 요소로 포커스 복원(아직 보이면) — 없으면 상위 모달로
  //  ★ 연 요소가 그 사이 **다시 만들어졌으면** id 로 다시 찾는다(2026-09-18 실측): 직급·소속 창을 닫으면 uaReload 회신이
  //    「구성원 편집」 막대를 재생성하는데, 회신이 이 콜백(닫힘 페이드 120ms 뒤)보다 먼저 오면 옛 #uaOrgTitle 은 떨어진
  //    노드라 contains 가 false → 폴백(상위 모달 첫 포커스 = ×)으로 갔다. 같은 id 의 새 노드가 그 자리다.
  if(opener && !document.body.contains(opener) && opener.id){ const again = document.getElementById(opener.id); if(again) opener = again; }
  if(opener && document.body.contains(opener) && opener.offsetParent !== null){ try{ opener.focus(); return; }catch(_){} }
  const top = _modalStack[_modalStack.length - 1];
  if(top){ const f = _focusables(top.ov); (f[0] || top.ov).focus?.(); }
}
function setupModalA11y(){
  $$('.overlay').forEach(ov => {
    // dialog 시맨틱(마크업 수정 없이 부여) — 제목이 있으면 aria-labelledby로 연결
    const m = ov.querySelector('.modal') || ov;
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    const h = m.querySelector('h2,h3,.m-title,.modal-title,header h2,header h3');
    if(h){ if(!h.id) h.id = ov.id + '-title'; m.setAttribute('aria-labelledby', h.id); }
    else {  // 제목 헤딩이 없는 모달(예: quickAdd)은 id 기반 레이블 폴백
      const FALLBACK = { quickAdd:'빠른 등록', confirmModal:'확인' };
      m.setAttribute('aria-label', FALLBACK[ov.id] || '대화상자');
    }
    new MutationObserver(() => {
      //  ★ 「⚙ 관리」 안에 도킹된 창은 스택에 올리지 않는다(H12) — 스택 맨 위는 관리 화면 하나다: Tab 트랩·포커스 복귀·Esc 가
      //    관리 화면 기준으로 돈다(도킹 창을 올리면 Tab 이 오른쪽 칸에 갇혀 왼쪽 목록으로 못 간다).
      if(ov.classList.contains('docked')) return;
      const open = !ov.classList.contains('hidden');
      const tracked = _modalStack.some(s => s.ov === ov);
      if(open && !tracked) _onModalOpened(ov);
      else if(!open && tracked) _onModalClosed(ov);
    }).observe(ov, { attributes: true, attributeFilter: ['class'] });
  });
  // Tab 트랩: 가장 위 모달 안에서만 순환
  document.addEventListener('keydown', ev => {
    if(ev.key !== 'Tab' || !_modalStack.length) return;
    const ov = _modalStack[_modalStack.length - 1].ov;
    const f = _focusables(ov);
    if(!f.length){ ev.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1];
    if(!ov.contains(document.activeElement)){ ev.preventDefault(); first.focus(); return; }
    if(ev.shiftKey && document.activeElement === first){ ev.preventDefault(); last.focus(); }
    else if(!ev.shiftKey && document.activeElement === last){ ev.preventDefault(); first.focus(); }
  }, true);
}
/* ---------- 장소 칸: 직접 입력 + 공용 회의실 추천(콤보박스, docs/SHARED-ROOMS.md A안) ----------
   한 화면 입력 폼(#qaLoc, pfx 'qa')과 과제 일정 폼(#pcfLoc, pfx 'pcf')이 같은 함수를 쓴다.
   ★ 장소는 자유 글자다(cal_entry.location). 목록은 추천일 뿐이라 목록에 없는 글자도 적은 그대로 저장된다.
     예전의 고르기 전용 select 와 '(미등록)' 보존 옵션은 없앴다. 이름이 바뀌거나 지워진 회의실 글자도 그대로 보인다.
   ★ 칸을 누르면(또는 ▾, ↓) 목록이 펼쳐지고, 글자를 치면 그 글자가 든 회의실만 남는다(맞는 부분 강조).
     ↑↓ 로 고르고 Enter 로 넣는다. Esc 는 목록만 닫는다(창은 닫지 않는다). Tab 은 목록을 닫고 지나간다.
   ★ 목록(sharedRooms)은 회사 공용 하나다. 관리자만 관리 화면에서 고치고, 모든 사용자는 loadCodes 로 받는다. */
let sharedRooms = [];       // pfx → { open, typed, act, mute }: 펼침 상태(칸마다)
const locNorm = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const locKey = v => locNorm(v).toLowerCase().replace(/\s/g, '');
const LOC_ROOM_IC = '<svg class="rm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>';
// 과제 DB 상태 한 줄(설정 → 과제 DB 섹션) — 연결됨·N건 / 연결 안 됨.
// 연결정보는 배포 구성(호스트 상수)이라 입력 UI 없음 — 상태 표시와 '지금 새로고침'만 제공한다.
// ★ 로컬 캐시가 없으므로 '오프라인 캐시 N건'·'마지막 동기화 시각'은 존재하지 않는다(끊기면 목록도 비어 있다).
function updateDbStatusLine(){
  const line = document.getElementById('dbCacheLine');
  if(!line) return;
  const n = dbCatalog.length;
  let st;
  if(!HOST) st = '데스크톱 위젯 전용';
  else if(dbOnline) st = '<b>연결됨 (' + n + '건)</b>';
  else st = '<b>연결 안 됨</b>';
  line.innerHTML = '공식 과제 DB: ' + st;
}

/* ---------- 공식 과제(DB) 전용 화면 — 읽기 전용(P3.3) ----------
   개인 과제(state.categories)와 완전히 분리된 조회 화면이다. 여기서는 DB에 아무것도 쓰지 않으며,
   dbCatalog는 온라인 조회 결과만 담는다(로컬 캐시 없음) — 연결이 끊기면 비어 있고, 화면은 그 사실을 명시한다.
   편집(P3.2) 버튼은 권한과 무관하게 늘 보인다 — 권한 판정은 호스트가 요청 시점에 한다. */
// 구분/상태는 DB 코드테이블에서 로드한다(더 이상 하드코딩 ENUM 아님) — 부팅·카탈로그 열 때 loadCodes로 채워진다.
// 오프라인이면 빈 배열 → 드롭다운 비활성/빈 목록으로 우아하게 폴백(편집은 offEditGuard가 온라인을 요구하므로 실질 영향 적음).
let offSections = [];   // 활성 구분 코드값 [{id, name}](sort_order 순) — __applyCodes가 채움
let offStatuses = [];   // 활성 상태 코드값 [{id, name}](sort_order 순)
const OFF_NO_STATUS = '__none__';     // 접힌 그룹(구분명). 모달을 닫아도 세션 동안 유지

const offTrim = v => String(v == null ? '' : v).trim();
const offNorm = v => offTrim(v).toLowerCase().replace(/\s+/g, '');   // 검색 비교용(공백·대소문자 무시)
// 'YYYY-MM-DD' 앞부분만 취함 — 호스트가 DATE_FORMAT으로 이미 맞춰 주지만 캐시·외부편집 방어.
function offDate(v){ const m = /^(\d{4}-\d{2}-\d{2})/.exec(offTrim(v)); return m ? m[1] : offTrim(v); }
function offPeriod(c){
  const a = offDate(c.startDate), b = offDate(c.endDate);
  return (a || b) ? ((a || '미정') + ' ~ ' + (b || '미정')) : '';   // 한쪽만 있으면 반대쪽은 '미정'
}
//  계약기간 짧은 꼴(docs/TEXT-FIT.md E3, D1): 2026-01-02 ~ 2026-12-31 은 26-01-02 ~ 12-31. 끝 해가 다르면 끝도 두 자리 해를 붙인다
function offPeriodShort(c){
  const a = offDate(c.startDate), b = offDate(c.endDate);
  if(!(a || b)) return '';
  const sh = d => d ? d.slice(2) : '미정';
  return sh(a) + ' ~ ' + (a && b && a.slice(0, 4) === b.slice(0, 4) ? b.slice(5) : sh(b));
}
// 상태 번호 → 표시 종류(docs/DATA-TABLE.md D3). 진행(STATUS_ACTIVE)=run 초록, 종료(STATUS_ENDED)=end 연회색, 없음=none 속이 빈 점.
//   나머지는 상태 코드표(offStatuses) 순서에서 진행, 종료를 뺀 자리로 p0 주황, p1 파랑, p2 보라를 돌린다(DB 변경 없음).
//   코드표에 없는 번호(데이터에만 남은 상태)는 p0.
//   ★ 이름이 아니라 고정 번호(CODE_ID)로 판정한다. 이름을 바꿔도 색이 따라간다(CODE-TABLE-IDS §3).
function offStatusKind(statusId){
  const id = codeIdOf(statusId);
  if(id == null) return 'none';
  if(id === CODE_ID.STATUS_ACTIVE) return 'run';
  if(id === CODE_ID.STATUS_ENDED) return 'end';
  const rest = (offStatuses || []).map(o => codeIdOf(o.id)).filter(x => x != null && x !== CODE_ID.STATUS_ACTIVE && x !== CODE_ID.STATUS_ENDED);
  const i = rest.indexOf(id);
  return 'p' + (i < 0 ? 0 : i % 3);
}
/* ---------- 내용 폭 재기(공용 표 1단계, docs/DATA-TABLE.md D1, D2) ----------
   dtFitWidth(root, htmls): html 조각들을 root 안의 숨은 칸에 그려 가장 넓은 폭(px, 올림)을 돌려준다.
   root 안에서 재므로 글꼴과 물려받는 모양이 실제 칸과 같다. root 가 화면에 없으면(offsetParent 가 null) 0 이라 부르는 쪽은 건너뛴다.
   재는 칸은 root 마다 하나를 다시 쓰고, 재고 나면 비워서 뗀다(목록의 :last-child, 줄 찾기 질의를 건드리지 않게). */
const __dtMeas = new WeakMap();
const DT_FIT_MAX = 160;   // 내용 폭 열의 최대(D2). 넘는 이름은 말줄임과 title
function dtFitWidth(root, htmls){
  if(!root || !root.offsetParent || !htmls || !htmls.length) return 0;
  let m = __dtMeas.get(root);
  if(!m){ m = document.createElement('div'); m.className = 'dt-meas'; m.setAttribute('aria-hidden', 'true'); __dtMeas.set(root, m); }
  m.innerHTML = htmls.map(h => `<div><span class="dt-meas-i">${h}</span></div>`).join('');
  root.appendChild(m);
  let w = 0;
  m.querySelectorAll('.dt-meas-i').forEach(x => { const r = x.getBoundingClientRect(); if(r && r.width > w) w = r.width; });
  //  창이 열리는 애니메이션(mdIn, scale .97 에서 1)이나 다른 transform 중에 재면 화면 폭이 줄어 보인다. root 의 화면 폭과 배치 폭 비로 되돌린다
  //  (2026-11-17 QA: 창을 연 직후 재서 상태 80px, 계약기간 134px 로 2px, 4px 좁게 잡혀 말줄임이 생겼다)
  const rb = root.getBoundingClientRect(), sc = root.offsetWidth && rb && rb.width ? rb.width / root.offsetWidth : 1;
  if(sc > 0 && Math.abs(sc - 1) > 0.001) w = w / sc;
  m.innerHTML = ''; m.remove();
  return Math.ceil(w);
}
//  잴 상태 이름 [{t, k}]: 상태 코드표 전부, 데이터에만 있는 상태(offStOptions 와 같은 셈), 그리고 '미정'.
//  보이는 줄이 아니라 코드표에서 뽑으므로 찾기와 거르기가 폭을 바꾸지 않는다.
function offStatusFitNames(){
  const out = (offStatuses || []).map(o => ({ t:String(o.name), k:offStatusKind(o.id) }));
  offStOptions().forEach(o => { if(o.k !== OFF_NO_STATUS && !out.some(x => x.t === o.t)) out.push({ t:o.t, k:'p0' }); });
  out.push({ t:'미정', k:'none' });
  return out;
}
//  잴 구분 이름: 구분 코드표 전부, 데이터에만 있는 구분, 그리고 '구분 없음'
function offSectionFitNames(){
  const out = (offSections || []).map(o => String(o.name));
  for(const c of (dbCatalog || [])){ const t = offTrim(c.section); if(t && !out.includes(t)) out.push(t); }
  out.push('구분 없음');
  return out;
}
/* ---------- 공용 표(공용 표 2단계, docs/DATA-TABLE.md 3절, 시안 docs/prototypes/data-table.html 3판) ----------
   dtCreate(o) 는 표 하나를 맡는다. 거르기 칸, 개수 칸은 표 밖 지금 자리에 두고 표는 받아 쓰기만 한다.
   표: root(스크롤 칸, .dt 와 container 가 붙는다), label(aria-label), rows()(거르기 전 전체, 이 순서가 기본 순서), id(r),
       find(찾기 칸, find:true 열의 text 를 본다), match(r)(바깥 거르기), group{ of(r), head(키, 보임, 전체), flat, fold, cls, attrs(키) },
       detail(r)(펼침 줄 안쪽 html, 줄의 aria-expanded="true" 일 때 보인다. 펼친 집합은 부르는 쪽이 갖는다), detailCls,
       rowClass(r), rowAttrs(r), headCls, open(id, 줄)(줄 누름, Enter, Space), empty(글 또는 html 을 돌려주는 함수), minHeight,
       onCount(보임, 전체), afterRender(el)(다시 그린 칸이나 줄. catFitNames 같은 뒤처리)
       2차(docs/DATA-TABLE.md 7절): headAttrs(머리 줄에 붙일 속성), group.cls 는 키를 받는 함수도 된다, group.noFold(접지 않는 묶음 머리:
       ▾ 없음, 누름과 Tab 없음), view(정렬한 전체 줄 → 그릴 줄. 쪽 나누기는 정렬 뒤에 자른다), onSort(키, 방향)(정렬이 바뀐 직후, 다시 그리기 전)
       시안 E(docs/DATA-TABLE.md 8절): sortable(기본 false. 켜야 열의 sort 가 머리 정렬 단추가 된다), growMin(이름 바닥을 재지 못했을 때의 값, 기본 DT_GROW_MIN),
       growMax(이름이 아닌 흡수 열의 상한, 기본 340px. 이름 열에는 상한이 없다, docs/TEXT-FIT.md E5)
   열: key, label, headHtml(머리 글자 뒤 html), w('NNpx' | { fr } | 'fit'), grow, kind('name' 이름 열, 흡수 열은 기본이 name), short(r)(짧은 꼴 글자), resize, sep, end, cell(r), text(r), attrs(r)(칸에 붙일 속성),
       sort('text' | 'num' | 'date' | (a, b) => n | { key: r => 값 }), sortFirst('asc' 기본 | 'desc'), sortLast(r)(어느 방향이든 끝),
       find, narrow('hide' | 'text'), tiny('hide'), fit{ values(), html(v), sample, shortSample, max }, cls(머리와 칸에 함께 붙일 기존 클래스)
   돌려줌: render(), refilter(), update(id), remeasure(), reset(), rowHtml(r)(줄 하나의 html), state
   ★ 폭(D1, D2, D5, 시안 E): 내용 폭 열('fit', 그리고 흡수 열이 아닌 fr 열 중 text 나 fit 이 있는 열)은 값 집합(fit.values + 거르기 전 전체 줄의 text
     + 머리 글자 + fit.sample)을 dtFitWidth 로 잰 폭. 보조 열은 최대 160px(DT_FIT_MAX), 이름 열은 상한 없음(E2). 보이는 줄이 아니라서 걸러도
     열이 출렁이지 않는다. 숨은 창에서 재면 0 이라, 창을 연 뒤 remeasure() 를 부르거나 크기 감시가 보인 뒤 다시 잰다.
     표 폭을 알면 dtPlan 이 배분한다(docs/TEXT-FIT.md, docs/DATA-TABLE.md 9절): 이름 열은 몫(한글 16자)을 지키고 칸 사이 12px, 보조 열 최소,
     짧은 꼴 순으로 깎는다. 그래도 안 들면 좁은 표 규칙(dt-nw, 680px 미만과 같은 열 숨김, 펼침으로)에서 이름 열을 바닥(한글 10자)까지.
     남는 폭은 이름 열이 나눠 받는다(끝 빈 트랙 없음). 표 폭이 실제로 바뀔 때만 다시 정한다(마우스 올림 등으로 출렁이지 않게).
   ★ 경계 끌기(D4, D5): 끌 수 있는 두 열 사이 머리 경계를 끌면 그 두 열만 바뀐다. 흡수 열도 상한이 있으면 px 로 박는다(남는 폭은 끝 트랙이 받는다).
     두 번 클릭은 그 두 열을 원래대로. 기억하지 않는다(창을 열 때 reset()). 680px 미만은 기본 폭만(선과 잡는 자리가 없다). 마우스만(D11).
   ★ 거르기(D9): 찾기와 match 는 줄의 hidden 만 바꾼다. 열 폭, 펼친 줄, 포커스, 스크롤이 그대로다.
   ★ 정렬(D7): 머리 단추(sortHeadHtml), 한 열, 처음 방향(sortFirst) → 반대 → 기본(sortNext). 같은 값은 원래 순서. 묶음이 있으면 묶음 안에서만,
     group.flat(true 또는 열 키 배열)인 열로 정렬하면 묶음을 푼다. 기억하지 않는다.
   ★ 한 root 에 표 둘(과제 추가 창의 추가 모드와 보기 모드)이 번갈아 그릴 수 있다. 마지막으로 render() 한 표만 이벤트를 받는다. */
const DT_GROW_MIN = 140;   // 이름 열 바닥을 재지 못했을 때(숨은 창) 쓰는 값. 본문 글자 한글 10자 폭 근사(E4)
const DT_NAME_FLOOR = '가나다라마바사아자차';   // 이름 열 바닥을 재는 견본(한글 10자, 본문 글자, E4)
const DT_NAME_WANT = 1.6;   // 넓은 표를 지키는 이름 몫 = 바닥 x 1.6(한글 16자, 두 줄에 30자 안팎). 못 받으면 좁은 표 규칙(E7)
const DT_GAP_TIGHT = 12;    // 자리가 모자랄 때 칸 사이(E3 첫 단계)
const DT_NARROW = 680;      // 좁은 표 경계(@container 679px 와 같은 값)
/* 폭 배분(docs/TEXT-FIT.md E3, E4, E5, E7). 순수 함수라 시험이 그대로 부른다.
   p = { W(표 안 폭), pad(줄 안쪽 여백 합), gap(지금 칸 사이), cols:[{ key, t, w, min, sw, nt, floor, want, fr, hide }] }
     t: 'fixed' 고정 열(손 폭 포함) | 'aux' 보조 글자 열(min 까지 준다) | 'prot' 모양이 정해진 열(sw 짧은 꼴 폭, nt 좁은 표 점만 폭)
        | 'cap' 내용 폭 이름 열(w 가 한 줄 내용 폭) | 'recv' 흡수 열(남는 폭을 fr 로 받는다)
   넓은 표에서 이름 열은 몫(want)을 지키고 다른 것을 순서대로 깎는다: 칸 사이 12px, 보조 열 최소, 짧은 꼴.
   그래도 안 들면 좁은 표(hide 열은 펼침으로, 상태는 점만)에서 같은 순서 다음 이름 열 바닥(floor), 그 아래는 이름 열끼리 같은 비율.
   W 가 DT_NARROW 미만이면 처음부터 좁은 표. 남는 폭은 이름 열이 fr 비율로 나눠 받는다(cap 열은 제 내용 폭까지, 나머지는 recv 의 fr).
   돌려줌 { narrow, gap, aux, short, keys(보이는 열), lo(이름 열 하한), px(고정이 아닌 열의 폭) } */
function dtPlan(p){
  const T = Math.min(p.gap, DT_GAP_TIGHT);
  const isNm = c => c.t === 'cap' || c.t === 'recv';
  const wOf = (c, s) => isNm(c) ? (s.nm === 'want' ? c.want : c.floor)
    : c.t === 'aux' ? (s.aux ? Math.min(c.w, c.min) : c.w)
    : c.t === 'prot' ? (s.narrow && c.nt ? c.nt : (s.short && c.sw ? Math.min(c.w, c.sw) : c.w))
    : c.w;
  const need = (cs, s) => cs.reduce((a, c) => a + wOf(c, s), p.pad + s.gap * Math.max(0, cs.length - 1));
  const steps = narrow => [
    { gap: narrow ? T : p.gap, aux: false, short: false, nm: 'want', narrow },
    { gap: T, aux: false, short: false, nm: 'want', narrow },
    { gap: T, aux: true, short: false, nm: 'want', narrow },
    { gap: T, aux: true, short: true, nm: 'want', narrow },
  ].concat(narrow ? [{ gap: T, aux: true, short: true, nm: 'floor', narrow }] : []);
  let cs = p.cols, s = null;
  if(p.W >= DT_NARROW) s = steps(false).find(x => need(cs, x) <= p.W) || null;
  if(!s){
    cs = p.cols.filter(c => !c.hide);
    const st = steps(true);
    s = st.find(x => need(cs, x) <= p.W) || st[st.length - 1];
  }
  const ns = cs.filter(isNm), lo = {}, px = {};
  ns.forEach(c => { lo[c.key] = s.nm === 'want' ? c.want : c.floor; });
  const over = need(cs, s) - p.W;
  if(over > 0){   // 바닥으로도 안 들면 이름 열끼리 같은 비율로(가로 스크롤 대신 말줄임과 title)
    const sum = ns.reduce((a, c) => a + lo[c.key], 0);
    ns.forEach(c => { lo[c.key] = Math.max(0, lo[c.key] - (sum ? Math.ceil(over * lo[c.key] / sum) : 0)); });
  }
  const extra = Math.max(0, -over), fr = ns.reduce((a, c) => a + (c.fr || 1), 0);
  cs.forEach(c => {
    if(c.t === 'cap') px[c.key] = Math.max(lo[c.key], Math.min(c.w, lo[c.key] + Math.floor(extra * (c.fr || 1) / (fr || 1))));
    else if(c.t === 'aux' || c.t === 'prot') px[c.key] = wOf(c, s);
  });
  return { narrow: s.narrow, gap: s.gap, aux: s.aux, short: s.short && cs.some(c => c.t === 'prot' && c.sw > 0), keys: cs.map(c => c.key), lo, px };
}
const DT_KO = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });
const __dtDot = new Set();
//  경계를 줄여 내용 폭보다 좁아진 "점만" 열의 규칙(열 키마다 한 번 넣는다)
function dtDotRule(key){
  if(__dtDot.has(key)) return; __dtDot.add(key);
  let st = document.getElementById('dtDyn');
  if(!st){ st = document.createElement('style'); st.id = 'dtDyn'; document.head.appendChild(st); }
  st.textContent += `.dt-dot-${key} .dt-nt-${key} .dt-t{display:none}.dt-dot-${key} .dt-nt-${key}{text-align:center}`;
}
//  짧은 꼴 열(E3, 열의 short)의 규칙(열 키마다 한 번). 표에 dt-sh-키 가 붙으면 칸의 긴 꼴(.dt-sf)을 숨기고 짧은 꼴(.dt-ss)을 보인다
function dtShortRule(key){
  if(__dtDot.has('sh:' + key)) return; __dtDot.add('sh:' + key);
  let st = document.getElementById('dtDyn');
  if(!st){ st = document.createElement('style'); st.id = 'dtDyn'; document.head.appendChild(st); }
  st.textContent += `.dt-sh-${key} .dt-sc-${key} .dt-sf{display:none}.dt-sh-${key} .dt-sc-${key} .dt-ss{display:inline}`;
}
//  표 대신 안내 글만 둘 때(연결 안 됨, 읽는 중 등) 표가 root 에 단 것을 걷는다
function dtDetach(root){
  if(!root) return;
  root.__dtOwner = null;
  root.classList.remove('dt');
  root.style.removeProperty('--dt-hh');
}
//  공용 표의 줄을 끌 때 복제본(ordDragInit 의 ghost)은 목록 밖(창)에 붙어 열 변수(--dt-cols, --dt-gap)와 컨테이너 쿼리를 잃는다(연구 4.6).
//  원래 줄의 지금 열 폭과 칸 사이를 박고, 원래 줄에서 숨은 칸과 글자(좁은 창의 숨는 열, 점만 상태의 글자)를 지운다. 단추를 지우기 전에 부른다(같은 구조로 짝짓는다)
function dtGhostFix(gh, row){
  if(!gh || !row || typeof getComputedStyle !== 'function') return;
  try{
    const cs = getComputedStyle(row);
    if(cs.gridTemplateColumns) gh.style.gridTemplateColumns = cs.gridTemplateColumns;
    if(cs.columnGap) gh.style.columnGap = cs.columnGap;
    const a = row.querySelectorAll('*'), b = gh.querySelectorAll('*'), gone = [];
    a.forEach((x, i) => { if(b[i] && getComputedStyle(x).display === 'none') gone.push(b[i]); });
    gone.forEach(x => x.remove());
  }catch(_){}
}
function dtCreate(o){
  const cols = o.cols, me = {};
  const S = { sort: null, dir: null, fold: (o.group && o.group.fold) || new Set(), w: {} };
  const ownFold = !(o.group && o.group.fold);   // 부르는 쪽이 준 접힘 집합은 reset() 이 지우지 않는다
  const own = () => o.root.__dtOwner === me && !!o.root.querySelector('.dt-list');
  //  시안 E: 정렬은 표마다 켠다(sortable)
  const canSort = c => !!o.sortable && !!c.sort;
  //  이름 열(E1): kind 'name'. 흡수 열(grow)은 따로 정하지 않으면 이름 열이다. 이름 열 칸은 두 줄 줄바꿈(.dt-name), 넘칠 때만 줄 끝 말줄임
  const isName = c => c.kind === 'name' || (!!c.grow && c.kind == null);
  //  growMin 은 이름 바닥을 재지 못했을 때의 값, growMax 는 이름이 아닌 흡수 열의 상한(E5: 이름 열에는 상한이 없다)
  const growMin = o.growMin != null ? o.growMin : DT_GROW_MIN, growMax = o.growMax != null ? o.growMax : 340;
  const capOf = c => (c.grow && !isName(c) && isFinite(growMax)) ? growMax : Infinity;
  //  흡수 열이 아닌 fr 열도 잴 글자(text)나 견본(fit)이 있으면 내용 폭으로 잰다. 잴 것이 없는 fr 열(단추 칸 등)은 fr 로 남는다(isFlex)
  const isFit = c => c.w === 'fit' || (!c.grow && !!(c.w && c.w.fr) && !!(c.text || c.fit));
  const fixedW = c => typeof c.w === 'string' && c.w !== 'fit';
  const isFlex = c => !c.grow && !fixedW(c) && !isFit(c);
  //  내용 폭 상한(E2): 보조 열은 DT_FIT_MAX, 이름 열은 상한 없음. 열에 fit.max 가 있으면 그 값
  const fitW = (c, v) => Math.ceil(Math.min(v || 0, (c.fit && c.fit.max) || (isName(c) ? Infinity : DT_FIT_MAX)));
  const txt = (c, r) => (c.text ? String(c.text(r) == null ? '' : c.text(r)) : '');
  //  끌 수 있는 열: 고정 px 열(동작 단추 등)은 기본으로 빠진다. 경계 손잡이는 양옆 두 열이 다 끌 수 있을 때만
  const movable = c => !!c && (c.resize != null ? !!c.resize : !fixedW(c));
  const split = i => movable(cols[i]) && movable(cols[i + 1]);
  let px = {}, pxN = {}, pxS = {}, hpx = {}, measured = false, byId = new Map(), floor = growMin;
  cols.forEach(c => { if(c.narrow === 'text') dtDotRule(c.key); if(c.short) dtShortRule(c.key); });
  if(!cols.some(c => c.grow && c.narrow !== 'hide' && c.tiny !== 'hide')) try{ console.warn('dtCreate: 흡수 열(grow)이 없다', o.label); }catch(_){}
  const flatOn = () => !!(o.group && o.group.flat && S.dir && (o.group.flat === true || (Array.isArray(o.group.flat) && o.group.flat.includes(S.sort))));
  const grouped = () => !!o.group && !flatOn();
  //  P: 지금 표 폭의 배분(dtPlan 결과). 재지 못했거나(숨은 창) 아주 좁은 창(360 미만)이면 null 이라 CSS 기본 템플릿을 쓴다
  let P = null, lastW = -1;
  const modeOf = pl => pl ? (pl.narrow ? 'n' : 'w') : '';
  function trackOf(c, mode){
    if(mode === 'w' && S.w[c.key]) return Math.round(S.w[c.key]) + 'px';
    const pl = modeOf(P) === mode ? P : null;
    //  흡수 열과 잴 것 없는 fr 열: 하한은 배분 값(이름 바닥이나 이름 몫), 배분이 없으면 넓은 창은 이름 바닥, 좁은 창은 0(말줄임으로 버틴다)
    if(c.grow || isFlex(c)){
      const lo = pl && pl.lo[c.key] != null ? pl.lo[c.key] : (mode === 'w' && c.grow ? floor : 0);
      const cap = capOf(c);
      return isFinite(cap) ? `minmax(${lo}px, ${cap}px)` : `minmax(${lo}px, ${(c.w && c.w.fr) || 1}fr)`;
    }
    if(fixedW(c)) return c.w;
    if(pl && pl.px[c.key] != null) return pl.px[c.key] + 'px';
    const v = (mode !== 'w' && c.narrow === 'text') ? pxN[c.key] : px[c.key];
    if(!(v > 0)) return 'auto';   // 아직 못 쟀으면(숨은 창) 칸 내용대로
    return fitW(c, v) + 'px';
  }
  //  남는 폭을 받을 곳(E5): 상한 없는 흡수 열(이름 열)이나 잴 것 없는 fr 열이 있으면 그 열이 받는다('none', 끝 빈 트랙 없음).
  //  아니면 마지막 열이 라벨 없는 고정 열(동작 단추)일 때 그 트랙을 늘리고('stretch'), 그 밖에는 끝에 빈 1fr 트랙('push')
  function tail(cs, mode){
    const pinned = c => mode === 'w' && !!S.w[c.key];
    if(cs.some(c => !pinned(c) && ((c.grow && !isFinite(capOf(c))) || isFlex(c)))) return 'none';
    const last = cs[cs.length - 1];
    return last && fixedW(last) && !last.label && !pinned(last) ? 'stretch' : 'push';
  }
  function finish(cs, mode){
    const tr = cs.map(c => trackOf(c, mode)), t = tail(cs, mode);
    if(t === 'stretch') tr[tr.length - 1] = `minmax(${cs[cs.length - 1].w}, 1fr)`;
    else if(t === 'push') tr.push('1fr');
    return tr.join(' ');
  }
  //  넓은 창은 손 폭을 쓰고, 좁은 창(680 미만이거나 E7 로 좁은 표 규칙)과 아주 좁은 창(360 미만)은 기본 폭만
  function templates(){
    return [finish(cols, 'w'),
      finish(cols.filter(c => c.narrow !== 'hide'), 'n'),
      finish(cols.filter(c => c.narrow !== 'hide' && c.tiny !== 'hide'), 't')];
  }
  /* 배분(E3, E4, E5, E7): 표 폭과 잰 폭으로 dtPlan 을 부른다. 칸 사이는 CSS 값(좁은 표 표시와 인라인 칸 사이를 걷고 읽는다).
     열 종류: 고정(손 폭 포함), 이름(내용 폭 이름 열 cap, 흡수 열 recv), 모양이 정해진 열(견본, 점만, 짧은 꼴 prot), 보조 글자 열(aux).
     부르는 곳은 apply 하나이고, 크기 감시는 표 폭이 바뀐 때만 apply 를 부른다(마우스 올림, 거르기, 펼침에 출렁이지 않게) */
  function plan(){
    const list = o.root.querySelector('.dt-list'), hd = o.root.querySelector('.dt-h');
    if(!list) return null;
    list.classList.remove('dt-nw'); list.style.removeProperty('--dt-gap');
    const W = list.clientWidth;
    lastW = W;
    if(!measured || !hd || !(W >= 360)) return null;
    const cs = getComputedStyle(hd), hc = hd.children;
    const gap = parseFloat(cs.columnGap) || 0, pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const want = Math.ceil(floor * DT_NAME_WANT);
    const pc = cols.map((c, i) => {
      const b = { key: c.key, hide: c.narrow === 'hide', fr: (c.w && c.w.fr) || 1 };
      if(S.w[c.key]) return Object.assign(b, { t: 'fixed', w: S.w[c.key] });
      if(fixedW(c)) return Object.assign(b, { t: 'fixed', w: /^[\d.]+px$/.test(c.w) ? parseFloat(c.w) : (hc[i] ? hc[i].offsetWidth : 0) });
      if(isFlex(c) || (c.grow && !isName(c))) return Object.assign(b, { t: 'recv', floor: 0, want: 0 });
      const v = fitW(c, px[c.key]);
      if(c.grow) return Object.assign(b, { t: 'recv', floor: v > 0 ? Math.min(v, floor) : floor, want: v > 0 ? Math.min(v, want) : want });
      if(isName(c)) return Object.assign(b, { t: 'cap', w: v, floor: Math.min(v, floor), want: Math.min(v, want) });
      if(c.narrow === 'text' || (c.fit && c.fit.sample) || c.short)
        return Object.assign(b, { t: 'prot', w: v, nt: c.narrow === 'text' ? fitW(c, pxN[c.key]) : 0, sw: c.short ? fitW(c, pxS[c.key]) : 0 });
      return Object.assign(b, { t: 'aux', w: v, min: minOf(c) });
    });
    const r = dtPlan({ W, pad, gap, cols: pc });
    r.W = W; r.gap0 = gap;
    return r;
  }
  const cellCls = c => 'dt-c' + (isName(c) ? ' dt-name' : '') + (c.end ? ' dt-end' : '') + (c.sep ? ' dt-sep' : '') + (c.narrow === 'hide' ? ' dt-nh' : '')
    + (c.narrow === 'text' ? ` dt-nt dt-nt-${c.key}` : '') + (c.short ? ` dt-sc-${c.key}` : '') + (c.tiny === 'hide' ? ' dt-th' : '') + (c.cls ? ' ' + c.cls : '');
  function sorted(){
    const rows = o.rows().map((r, i) => ({ r, i }));
    const c = cols.find(x => x.key === S.sort);
    if(!c || !S.dir) return rows.map(x => x.r);
    const s = c.sort, k = (s && s.key) ? s.key : (r => txt(c, r));
    const cmp = typeof s === 'function' ? s
      : (s === 'num' || (s && s.key)) ? ((a, b) => { const x = k(a), y = k(b); return (typeof x === 'number' && typeof y === 'number') ? x - y : DT_KO.compare(String(x), String(y)); })
      : s === 'date' ? ((a, b) => String(k(a)).localeCompare(String(k(b))))
      : ((a, b) => DT_KO.compare(String(k(a)), String(k(b))));
    const m = S.dir === 'desc' ? -1 : 1;
    const last = c.sortLast ? (r => (c.sortLast(r) ? 1 : 0)) : (() => 0);
    //  묶음 순서는 그대로 두고 그 안에서만(flat 이면 묶음을 푼다). "늘 끝" 줄은 방향과 상관없이 끝. 같은 값은 원래 순서
    const g = grouped() ? (r => o.group.of(r)) : (() => '');
    const gi = new Map(); rows.forEach(x => { const key = g(x.r); if(!gi.has(key)) gi.set(key, gi.size); });
    return rows.sort((a, b) => (gi.get(g(a.r)) - gi.get(g(b.r))) || (last(a.r) - last(b.r)) || m * cmp(a.r, b.r) || (a.i - b.i)).map(x => x.r);
  }
  function head(){
    return `<div class="dt-row dt-h${o.headCls ? ' ' + o.headCls : ''}" role="row"${o.headAttrs ? ' ' + o.headAttrs : ''}>${cols.map((c, i) => {
      const cur = S.sort === c.key ? S.dir : null, sc = canSort(c);
      const inner = sc ? sortHeadHtml(c.label || '', cur, ` data-sort="${esc(c.key)}"`) : esc(c.label || '');
      //  경계선은 양옆 열이 다 보일 때만. 좁은 창에서 한쪽 열이 숨으면 그 선도 숨긴다(남은 열 끝, 동작 칸 옆에 선이 남지 않게)
      const L = cols[i], R = cols[i + 1];
      const rzHide = (L.narrow === 'hide' || (R && R.narrow === 'hide') ? ' dt-nh' : '') + (L.tiny === 'hide' || (R && R.tiny === 'hide') ? ' dt-th' : '');
      const rz = split(i) ? `<span class="dt-rz${rzHide}" data-rz="${i}" aria-hidden="true"></span>` : '';
      //  머리 칸에 라벨 title(E6): 좁은 열에서 머리 글자가 잘려도 읽힌다
      return `<span class="${cellCls(c)}" role="columnheader"${c.label ? ` title="${esc(c.label)}"` : ''}${sc ? ` aria-sort="${sortAria(cur)}"` : ''}>${inner}${c.headHtml || ''}${rz}</span>`;
    }).join('')}</div>`;
  }
  function rowHtml(r){
    const id = String(o.id(r));
    const cells = cols.map(c => {
      const t = txt(c, r);
      //  이름 열에 cell 이 없으면 글자를 두 줄 맞춤(.dt-l2)에 싼다(E1). 짧은 꼴 열은 긴 꼴과 짧은 꼴을 둘 다 그려 표 표시(dt-sh-키)로 고른다(E3)
      let inner = c.cell ? c.cell(r) : (isName(c) ? `<span class="dt-l2">${esc(t)}</span>` : esc(t));
      if(c.short) inner = `<span class="dt-sf">${inner}</span><span class="dt-ss">${esc(c.short(r))}</span>`;
      return `<span class="${cellCls(c)}" role="cell"${t ? ` title="${esc(t)}"` : ''}${c.attrs ? ' ' + c.attrs(r) : ''}>${inner}</span>`;
    }).join('');
    const d = o.detail ? o.detail(r) : null;
    return `<div class="dt-row dt-r${o.rowClass ? ' ' + o.rowClass(r) : ''}" role="row" data-id="${esc(id)}"${o.open ? ' tabindex="0"' : ''}${o.rowAttrs ? ' ' + o.rowAttrs(r) : ''}>${cells}</div>`
      + (d == null ? '' : `<div class="dt-row dt-full dt-x${o.detailCls ? ' ' + o.detailCls : ''}" role="row" data-x="${esc(id)}" hidden>${d}</div>`);
  }
  function body(){
    let h = '', last = null;
    const gr = grouped(), rs = sorted();
    for(const r of (o.view ? o.view(rs) : rs)){
      if(gr){
        const g = o.group.of(r);
        if(g !== last){
          last = g;
          const gc = typeof o.group.cls === 'function' ? o.group.cls(g) : o.group.cls;
          h += `<div class="dt-row dt-full dt-g${gc ? ' ' + gc : ''}" role="row"${o.group.noFold ? '' : ' tabindex="0"'} data-g="${esc(g)}"${o.group.attrs ? ' ' + o.group.attrs(g) : ''}></div>`;
        }
      }
      h += rowHtml(r);
    }
    return h + `<div class="dt-row dt-full dt-empty" role="row" hidden></div>`;
  }
  const mapRows = () => { byId = new Map(o.rows().map(r => [String(o.id(r)), r])); };
  //  머리 글자 폭(정렬 머리면 ▲ 자리 포함, 머리와 같은 글꼴). 손 폭의 최소값에도 쓴다
  const headMeas = c => canSort(c) ? `<span class="dt-hm sort-h">${esc(c.label || '')}<span class="sort-ar">▲</span></span>` : `<span class="dt-hm">${esc(c.label || '')}</span>`;
  const stripT = h => { const d = document.createElement('div'); d.innerHTML = h; d.querySelectorAll('.dt-t').forEach(x => x.remove()); return d.innerHTML; };
  function measure(){
    px = {}; pxN = {}; pxS = {}; hpx = {}; floor = growMin;
    measured = !!o.root.offsetParent;
    if(!measured) return;
    //  이름 바닥(E4): 본문 글자 한글 10자 폭(표 안에서 재므로 글꼴이 표와 같다)
    const fl = dtFitWidth(o.root, [`<span>${DT_NAME_FLOOR}</span>`]);
    if(fl > 0) floor = fl;
    const all = o.rows();
    for(const c of cols){
      hpx[c.key] = c.label ? dtFitWidth(o.root, [headMeas(c)]) : 0;
      //  짧은 꼴 폭(견본 fit.shortSample 과 줄 전부)
      if(c.short){
        const sv = new Set(all.map(r => String(c.short(r) == null ? '' : c.short(r))));
        if(c.fit && c.fit.shortSample) sv.add(c.fit.shortSample);
        pxS[c.key] = dtFitWidth(o.root, [...sv].filter(x => x !== '').map(x => `<span class="dt-c${c.cls ? ' ' + c.cls : ''}">${esc(x)}</span>`).concat([headMeas(c)]));
      }
      //  흡수 이름 열도 글자(text)가 있으면 한 줄 폭을 잰다(이름이 다 짧으면 바닥과 몫을 그 폭까지만)
      if(!isFit(c) && !(c.grow && isName(c) && c.text)) continue;
      const v = new Set();
      if(c.fit && c.fit.values) c.fit.values().forEach(x => v.add(String(x)));
      all.forEach(r => v.add(txt(c, r)));
      if(c.fit && c.fit.sample) v.add(c.fit.sample);
      //  잴 때도 칸과 같은 클래스(c.cls)를 붙인다. 빼면 글꼴 설정(숫자 폭 tabular-nums 등)이 달라 계약기간이 3px 좁게 재졌다(2026-11-17 QA)
      const hs = [...v].filter(x => x !== '').map(x => `<span class="dt-c${c.cls ? ' ' + c.cls : ''}">${c.fit && c.fit.html ? c.fit.html(x) : esc(x)}</span>`);
      px[c.key] = dtFitWidth(o.root, hs.concat([headMeas(c)]));
      //  좁은 창에서 글자를 숨기는 열은 글자 없이 잰 폭(머리 글자는 남는다)
      if(c.narrow === 'text') pxN[c.key] = dtFitWidth(o.root, hs.map(stripT).concat([headMeas(c)]));
    }
  }
  function apply(){
    const list = o.root.querySelector('.dt-list'); if(!list) return;
    P = plan();
    //  E7: 표 폭은 680 이상인데 이름 몫이 안 들면 좁은 표 규칙(dt-nw, CSS 가 @container 679px 와 같게 숨긴다). 칸 사이와 짧은 꼴은 배분대로
    list.classList.toggle('dt-nw', !!(P && P.narrow && P.W >= DT_NARROW));
    if(P && P.gap !== P.gap0) list.style.setProperty('--dt-gap', P.gap + 'px');
    cols.forEach(c => { if(c.short) list.classList.toggle('dt-sh-' + c.key, !!(P && P.short)); });
    const [a, n, t] = templates();
    //  같은 값이면 다시 넣지 않는다(템플릿이 그대로면 배치도 그대로)
    [['--dt-cols', a], ['--dt-cols-n', n], ['--dt-cols-t', t]].forEach(([p, v]) => { if(list.style.getPropertyValue(p) !== v) list.style.setProperty(p, v); });
    //  손 폭이 내용 폭보다 좁아진 "점만" 열
    cols.forEach(c => { if(c.narrow === 'text') list.classList.toggle(`dt-dot-${c.key}`, !!S.w[c.key] && S.w[c.key] < fitW(c, px[c.key])); });
    decor();
  }
  //  머리 높이(스크롤바 자리 머리 띠)
  function decor(){
    const hd = o.root.querySelector('.dt-h'); if(!hd) return;
    o.root.style.setProperty('--dt-hh', hd.offsetHeight + 'px');
  }
  const after = el => { if(o.afterRender) try{ o.afterRender(el || o.root); }catch(_){} };
  //  숨은 채 그려 못 쟀으면 보인 뒤 다시 잰다. 표 폭이 실제로 바뀐 때만 열 템플릿을 다시 정하고(plan, dtPlan),
  //  높이만 바뀐 때(거르기, 마우스 올림 등)는 머리 띠 높이만 고친다. 끄는 중에는 끌기가 템플릿을 맡는다
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if(!own()) return;
    if(!measured && o.root.offsetParent){ measure(); apply(); after(); return; }
    const list = o.root.querySelector('.dt-list');
    if(!rz && list && list.clientWidth !== lastW) apply(); else decor();
  }) : null;
  function render(){
    o.root.__dtOwner = me;
    o.root.classList.add('dt');
    if(o.minHeight) o.root.style.minHeight = o.minHeight + 'px';
    mapRows();
    o.root.innerHTML = `<div class="dt-list" role="table" aria-label="${esc(o.label || '')}">${head()}<div class="dt-body" role="rowgroup">${body()}</div></div>`;
    measure(); apply(); refilter();
    if(ro){ ro.disconnect(); ro.observe(o.root); }
  }
  //  정렬이 바뀌면 머리와 본문만 다시(열 폭, 거르기는 그대로)
  function rebody(){
    mapRows();
    o.root.querySelector('.dt-body').innerHTML = body();
    o.root.querySelector('.dt-h').outerHTML = head();
    apply(); refilter();
  }
  function refilter(){
    if(!own()) return;
    const q = o.find ? String(o.find.value || '').trim().toLowerCase() : '';
    const gr = grouped();
    let shown = 0; const gShown = new Map(), gAll = new Map();
    o.root.querySelectorAll('.dt-r').forEach(el => {
      const r = byId.get(el.dataset.id); if(r === undefined) return;
      const hit = (!o.match || !!o.match(r)) && (!q || cols.some(c => c.find && txt(c, r).toLowerCase().includes(q)));
      const g = gr ? o.group.of(r) : '';
      gAll.set(g, (gAll.get(g) || 0) + 1);
      if(hit){ gShown.set(g, (gShown.get(g) || 0) + 1); shown++; }
      el.hidden = !hit || (gr && S.fold.has(g));
      const x = el.nextElementSibling;
      if(x && x.classList.contains('dt-x')) x.hidden = el.hidden || el.getAttribute('aria-expanded') !== 'true';
    });
    const nf = !!(o.group && o.group.noFold);
    o.root.querySelectorAll('.dt-g').forEach(el => {
      const g = el.dataset.g, n = gShown.get(g) || 0, f = S.fold.has(g);
      el.hidden = !n;
      if(!nf) el.setAttribute('aria-expanded', f ? 'false' : 'true');
      el.innerHTML = (nf ? '' : `<span class="dt-car" aria-hidden="true">${f ? '▸' : '▾'}</span>`) + o.group.head(g, n, gAll.get(g) || 0);
    });
    const em = o.root.querySelector('.dt-empty');
    if(em){
      em.hidden = shown > 0;
      if(!shown) em.innerHTML = `<span role="cell">${typeof o.empty === 'function' ? o.empty() : esc(o.empty || '')}</span>`;
    }
    if(o.onCount) o.onCount(shown, byId.size);
    after();
  }
  //  줄 하나만 다시(추가 단추가 "✓ 내 과제"로 등). 숨김과 펼침은 그대로, 다른 줄 노드도 그대로
  function update(id){
    if(!own()) return null;
    const key = String(id);
    const old = [...o.root.querySelectorAll('.dt-r')].find(el => el.dataset.id === key); if(!old) return null;
    mapRows();
    const r = byId.get(key); if(r === undefined) return null;
    const ox = old.nextElementSibling && old.nextElementSibling.classList.contains('dt-x') ? old.nextElementSibling : null;
    const tpl = document.createElement('div'); tpl.innerHTML = rowHtml(r);
    const el = tpl.firstElementChild, x = el.nextElementSibling;
    el.hidden = old.hidden;
    if(x) x.hidden = el.hidden || el.getAttribute('aria-expanded') !== 'true';
    const focused = document.activeElement === old;
    old.replaceWith(el);
    if(ox){ if(x) ox.replaceWith(x); else ox.remove(); } else if(x) el.after(x);
    if(focused) try{ el.focus({ preventScroll: true }); }catch(_){}
    after(el);
    return el;
  }
  /* 경계 끌기: 왼쪽 열이 d 만큼 넓어지면 오른쪽 열이 d 만큼 좁아져 두 열 합과 다른 열은 그대로다(가로 스크롤이 생기지 않는다).
     흡수 열에 상한이 있으면(시안 E) 흡수 열도 px 로 박는다(fr 이 아니라서 남는 폭은 끝 트랙이 받는다). 상한이 없으면 흡수 열은 fr 로 두고 상대 열만 px.
     최소: 흡수 열 max(growMin, 머리 + 16), 글자 열 max(머리 + 16, 64)(내용이 더 짧으면 내용 폭), 점만 남길 수 있는 열 = 점 폭(내용 폭 아래면 점만 보인다) */
  let rz = null;
  const minOf = c => {
    const h = Math.ceil(hpx[c.key] || 0);
    if(c.grow) return Math.max(floor, h + 16);
    const t = Math.max(64, h + 16);
    if(isName(c) && isFit(c)) return Math.max(h + 16, Math.min(fitW(c, px[c.key]), floor));   // 이름 열은 바닥까지(E4)
    if(isFit(c)) return c.narrow === 'text' ? Math.max(h, fitW(c, pxN[c.key])) : Math.min(fitW(c, px[c.key]), t);
    return t;
  };
  function guide(){
    const r = o.root.getBoundingClientRect(), b = rz.el.getBoundingClientRect(), g = rz.guide.style;
    g.left = (b.left + b.width / 2 - 1 - r.left - o.root.clientLeft + o.root.scrollLeft) + 'px';
    g.top = o.root.scrollTop + 'px'; g.height = o.root.clientHeight + 'px';
  }
  function startRz(i, ev, el){
    const hc = o.root.querySelector('.dt-h').children, L = cols[i], R = cols[i + 1];
    const l0 = hc[i].getBoundingClientRect().width, r0 = hc[i + 1].getBoundingClientRect().width;
    rz = { L, R, l0, r0, x0: ev.clientX, lo: Math.min(0, minOf(L) - l0), hi: Math.max(0, r0 - minOf(R)), el, pid: ev.pointerId };
    el.classList.add('on'); document.body.classList.add('dt-resizing');
    rz.guide = document.createElement('div'); rz.guide.className = 'dt-guide'; rz.guide.setAttribute('aria-hidden', 'true');
    o.root.appendChild(rz.guide); guide();
  }
  o.root.addEventListener('pointerdown', ev => {
    if(!own() || ev.button !== 0 || rz) return;
    const h = ev.target.closest('.dt-rz'); if(!h) return;
    ev.preventDefault(); ev.stopPropagation(); startRz(+h.dataset.rz, ev, h);
  }, true);
  document.addEventListener('pointermove', ev => {
    if(!rz || ev.pointerId !== rz.pid) return;
    if(ev.buttons === 0){ rzStop(); return; }   // 끄는 중 창이 포커스를 잃어 pointerup 을 못 받았다(Alt+Tab 등)
    const d = Math.round(Math.min(rz.hi, Math.max(rz.lo, ev.clientX - rz.x0)));
    if(!rz.L.grow || isFinite(capOf(rz.L))) S.w[rz.L.key] = rz.l0 + d;
    if(!rz.R.grow || isFinite(capOf(rz.R))) S.w[rz.R.key] = rz.r0 - d;
    apply(); guide();
  });
  const rzStop = () => {
    if(!rz) return;
    rz.el.classList.remove('on'); rz.guide.remove(); document.body.classList.remove('dt-resizing'); rz = null;
    after();   // 이름 칸 폭이 바뀌었으면 두 줄 맞춤을 다시
  };
  const rzEnd = ev => { if(rz && ev.pointerId === rz.pid) rzStop(); };
  document.addEventListener('pointerup', rzEnd); document.addEventListener('pointercancel', rzEnd);
  window.addEventListener('blur', rzStop);
  o.root.addEventListener('dblclick', ev => {
    if(!own()) return;
    const h = ev.target.closest('.dt-rz'); if(!h) return;
    const i = +h.dataset.rz; delete S.w[cols[i].key]; delete S.w[cols[i + 1].key]; apply(); after();
  });
  o.root.addEventListener('click', ev => {
    if(!own() || ev.target.closest('.dt-rz')) return;
    const b = ev.target.closest('.dt-h .sort-h[data-sort]');
    if(b){
      const k = b.dataset.sort, c = cols.find(x => x.key === k) || {};
      const next = sortNext(S.sort === k ? S.dir : null, c.sortFirst || 'asc');
      S.sort = next ? k : null; S.dir = next;
      if(o.onSort) o.onSort(S.sort, S.dir);
      rebody();
      const nb = [...o.root.querySelectorAll('.dt-h .sort-h[data-sort]')].find(x => x.dataset.sort === k);
      if(nb) try{ nb.focus({ preventScroll: true }); }catch(_){}
      return;
    }
    const g = ev.target.closest('.dt-g');
    if(g){ if(o.group.noFold) return; const k = g.dataset.g; if(S.fold.has(k)) S.fold.delete(k); else S.fold.add(k); refilter(); return; }
    const r = ev.target.closest('.dt-r');
    if(r && o.open && !ev.target.closest('button,a,input,select,textarea,label')) o.open(r.dataset.id, r);
  });
  //  키보드(D11): 줄과 묶음 머리는 Enter, Space 로 펼침과 접기. 표 안 화살표 이동(role=grid)은 하지 않는다
  o.root.addEventListener('keydown', ev => {
    if(!own() || ev.isComposing || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    const g = ev.target.closest('.dt-g');
    if(g && ev.target === g){ if(o.group.noFold) return; ev.preventDefault(); g.click(); return; }
    const r = ev.target.closest('.dt-r');
    if(r && ev.target === r && o.open){ ev.preventDefault(); o.open(r.dataset.id, r); }
  });
  return {
    render, refilter, update,
    remeasure: () => { if(!own()) return; measure(); apply(); after(); },
    reset: () => { S.w = {}; S.sort = null; S.dir = null; if(ownFold) S.fold.clear(); },
    rowHtml,
    state: S,
  };
}
function offSectionOf(c){ return offTrim(c.section) || '구분 없음'; }
// 필터 셀렉트 하나 읽기: 값(v)은 번호, 글자(t)는 고른 옵션의 이름이다.
//   ★ 판정은 번호(customerId·sectionId)로 하고 이름(customer·section)은 추출 정보줄에만 쓴다.
function offFilterPick(id){
  const e = document.getElementById(id);
  if(!e || !e.value) return { v:'', t:'' };
  const o = e.options && e.selectedIndex >= 0 ? e.options[e.selectedIndex] : null;
  return { v:String(e.value), t:o ? offTrim(o.textContent) : '' };
}
/* ---------- 상태 체크박스(PROJECT-ADMIN-UX §1.2, 2026-10-26) ----------
   상태표의 상태마다 체크박스가 하나씩 선다(데이터에만 남은 상태, 상태 없는 과제가 있으면 '상태 미지정'도). 기본은 모두 켬.
   ★ 기억하는 것은 '끈 상태'의 열쇠(번호 문자열, 상태 미지정은 OFF_NO_STATUS)다. 그래서 새로 더한 상태는 켜진 채 나온다.
   ★ 이 PC 에 한 벌이다: 관리 목록, Excel 추출, 재연결 고르기가 같은 값을 쓴다(한쪽에서 끄면 다른 쪽도 꺼져 있다).
   ★ 옛 '진행중만'(상태 종료 하나만 빼던 특별 규칙)은 없앴다. 어느 상태도 이름이나 번호로 따로 다루지 않는다. */
const OFF_ST_KEY = 'tc_projStatusOff';
let offStOff = null;   // Set<string> = 끈 상태 열쇠. null = 아직 기억을 읽지 않음
function offStOffSet(){
  if(offStOff) return offStOff;
  let arr = null;
  try{ arr = JSON.parse(localStorage.getItem(OFF_ST_KEY) || 'null'); }catch(_){ arr = null; }
  offStOff = new Set(Array.isArray(arr) ? arr.map(String) : []);
  return offStOff;
}
function offStSave(){ try{ localStorage.setItem(OFF_ST_KEY, JSON.stringify([...offStOffSet()])); }catch(_){} }
const offStKeyOf = c => { const id = codeIdOf(c && c.statusId); return id == null ? OFF_NO_STATUS : String(id); };
// 체크박스로 세울 상태 [{k, t}]: 코드 순서, 그다음 데이터에만 있는 상태(가나다), 맨 끝에 상태 미지정(그런 과제가 있을 때만. 2026-11-05 "상태 없음"에서 바꿈, PC-WATCH-2 §7.3)
function offStOptions(){
  const out = (offStatuses || []).map(o => ({ k:String(o.id), t:String(o.name) }));
  const seen = new Set(out.map(o => o.k)), extra = new Map();
  let none = false;
  for(const c of dbCatalog){
    const k = offStKeyOf(c);
    if(k === OFF_NO_STATUS){ none = true; continue; }
    const nm = offTrim(c.status);
    if(!seen.has(k) && nm && !extra.has(k)) extra.set(k, nm);
  }
  out.push(...[...extra.entries()].map(([k, t]) => ({ k, t })).sort((a, b) => a.t.localeCompare(b.t, 'ko')));
  if(none) out.push({ k:OFF_NO_STATUS, t:'상태 미지정' });
  return out;
}
// 체크박스 묶음 그리기(카탈로그 #offStChecks, 재연결 고르기 #rlpStChecks). 바꾸면 offStToggle 이 받는다.
function fillStatusChecks(boxId, offOverride){
  const box = document.getElementById(boxId); if(!box) return;
  const off = offOverride || offStOffSet(), opts = offStOptions();   // offOverride: 다른 과제 보기 창이 자기 끈 집합을 넘긴다(공용 기억 tc_projStatusOff 는 건드리지 않는다)
  box.innerHTML = !opts.length ? '' : `<span class="off-stchk-lb" aria-hidden="true">상태</span>`
    + opts.map(o => `<label class="check"><input type="checkbox" data-offst="${esc(o.k)}"${off.has(o.k) ? '' : ' checked'}> ${esc(o.t)}</label>`).join('');
}
// 이미 선 체크박스의 켜짐만 맞춘다(다시 그리지 않는다: 누른 칸의 포커스를 지킨다)
function offStSyncChecks(){
  const off = offStOffSet();
  document.querySelectorAll('[data-offst]').forEach(i => { i.checked = !off.has(i.dataset.offst); });
}
function offStToggle(k, on){
  const off = offStOffSet(), key = String(k || '');
  if(!key) return;
  if(on) off.delete(key); else off.add(key);
  offStSave();
  offStSyncChecks();
  try{ const om = document.getElementById('officialModal'); if(om && !om.classList.contains('hidden') && typeof offRefilter === 'function') offRefilter(); }catch(_){}
  try{ const rp = document.getElementById('relinkPickModal'); if(rp && !rp.classList.contains('hidden') && typeof renderRlpList === 'function') renderRlpList(); }catch(_){}
}
function catalogFilters(searchId, custId, secId){
  const se = document.getElementById(searchId);
  const raw = se ? se.value : '';
  const cu = offFilterPick(custId), sc = offFilterPick(secId);
  //  지금 선 체크박스 가운데 끈 것만 거르기에 든다(기억에만 남은 옛 상태는 거르지도, 세지도 않는다).
  const off = offStOffSet(), ex = offStOptions().filter(o => off.has(o.k));
  // qRaw = 사용자가 친 그대로(추출 정보줄에 남길 원문). q = 비교용 정규화(공백·대소문자 무시).
  return { q:offNorm(raw), qRaw:offTrim(raw),
           customerId:cu.v, customer:cu.t, sectionId:sc.v, section:sc.t,
           stOff:new Set(ex.map(o => o.k)), stOffNames:ex.map(o => o.t) };
}
// '활성 필터'는 기본값에서 벗어난 것만 센다. 상태 체크는 하나라도 끄면 필터 하나다(기본은 모두 켬).
function offActiveFilterCount(f){
  return (f.q ? 1 : 0) + (f.customer ? 1 : 0) + (f.section ? 1 : 0) + (f.stOff && f.stOff.size ? 1 : 0) + (f.dup ? 1 : 0);
}
function offDupNames(list){
  const n = new Map();
  for(const c of (list || [])){ const k = catNameKey(c); if(k) n.set(k, (n.get(k) || 0) + 1); }
  return new Set([...n].filter(([, v]) => v > 1).map(([k]) => k));
}
//  ★ 판정은 전부 번호다(CODE-TABLE-IDS §3·§4). 상태는 끈 체크박스의 열쇠(번호, 없음은 OFF_NO_STATUS)로 거른다.
function offMatches(c, f){
  const sid = codeIdOf(c.statusId);
  if(f.stOff && f.stOff.has(sid == null ? OFF_NO_STATUS : String(sid))) return false;
  if(f.customerId && String(codeIdOf(c.customerId)) !== String(f.customerId)) return false;
  if(f.sectionId && String(codeIdOf(c.sectionId)) !== String(f.sectionId)) return false;
  if(f.dup && !(f.dupNames || offDupNames(dbCatalog)).has(catNameKey(c))) return false;
  if(f.q){
    const hay = offNorm([c.name, c.ident, c.projectName, c.contractName, c.customer].join(' '));   // 표시 이름으로도 찾는다(결정 9)
    if(!hay.includes(f.q)) return false;
  }
  return true;
}
// 구분 번호(sectionId)로 묶고 코드 순서(offSections) → 그 외는 가나다.
// 그룹 안은 순서 번호(sortNo, 빈 값은 뒤) → 이름순(PROJECT-ADMIN-UX §1.1). 관리 목록, Excel, 찾아보기, 재연결 고르기가 다 이 순서다.
//   돌려주는 모양은 [[라벨(구분 이름), 행들], …] 그대로다(그리는 쪽은 라벨만 본다).
function offGroups(list){
  const map = new Map();   // 열쇠 = 구분 번호 문자열(없으면 '')
  for(const c of list){
    const id = codeIdOf(c.sectionId), k = id == null ? '' : String(id);
    if(!map.has(k)) map.set(k, [offSectionOf(c), []]);
    map.get(k)[1].push(c);
  }
  const rank = k => { const i = offSections.findIndex(s => String(s.id) === k); return i < 0 ? offSections.length : i; };
  const out = [...map.entries()].sort((a, b) => (rank(a[0]) - rank(b[0])) || a[1][0].localeCompare(b[1][0], 'ko')).map(([, g]) => g);
  const no = c => (c.sortNo == null || c.sortNo === '' || !Number.isFinite(Number(c.sortNo))) ? null : Number(c.sortNo);
  out.forEach(([, rows]) => rows.sort((a, b) => {
    const x = no(a), y = no(b);
    if(x !== y){ if(x == null) return 1; if(y == null) return -1; return x - y; }
    return String(a.name).localeCompare(String(b.name), 'ko') || identTieCmp(a, b);   // 같은 이름끼리만 표시 이름(결정 8)
  }));
  return out;
}
// 필터 셀렉트 채우기 — 발주처는 데이터에서 distinct, 구분·상태는 코드 순서(+데이터에만 있는 값 보강).
// 현재 선택값은 옵션이 남아 있으면 보존, 사라졌으면 '전체'로 되돌린다(유령 필터 방지).
// ★ 옵션 값은 번호, 글자는 이름이다(CODE-TABLE-IDS §4). 이름을 바꿔도 고른 필터가 그대로 남는다.
// ★ 카탈로그와 재연결 선택 팝업이 같은 로직을 쓰도록 셀렉트 id 2개를 인자로 받는다(재사용, 동작 동일).
//   상태는 셀렉트가 아니라 체크박스다(fillStatusChecks, PROJECT-ADMIN-UX §1.2).
function fillCatalogFilterSelects(custId, secId){
  const fill = (id, values, allLabel) => {
    const sel = document.getElementById(id); if(!sel) return;
    const cur = sel.value;
    sel.innerHTML = `<option value="">${esc(allLabel)}</option>` +
      values.map(o => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join('');
    sel.value = values.some(o => o.v === cur) ? cur : '';
  };
  //  데이터에 실제로 쓰인 (번호, 이름) 짝 — 번호가 열쇠다. 코드 목록에 이미 있는 번호는 빼고 보강한다.
  const pairs = (idKey, nameKey, known) => {
    const seen = new Set((known || []).map(o => String(o.v)));
    const m = new Map();
    for(const c of dbCatalog){
      const id = codeIdOf(c[idKey]); if(id == null || seen.has(String(id))) continue;
      const nm = offTrim(c[nameKey]); if(nm && !m.has(String(id))) m.set(String(id), nm);
    }
    return [...m.entries()].map(([v, t]) => ({ v, t })).sort((a, b) => a.t.localeCompare(b.t, 'ko'));
  };
  fill(custId, pairs('customerId', 'customer', []), '발주처 전체');
  const codeOpts = arr => (arr || []).map(o => ({ v:String(o.id), t:String(o.name) }));
  const secBase = codeOpts(offSections);
  fill(secId, [...secBase, ...pairs('sectionId', 'section', secBase)], '구분 전체');
}
//  상태 정렬 = 코드표 순서(offStatuses), 코드표에 없는 상태는 그 뒤, 상태 없음은 맨 끝
function caStOrder(c){
  const id = codeIdOf(c.statusId); if(id == null) return 1e9;
  const i = (offStatuses || []).findIndex(s => String(codeIdOf(s.id)) === String(id));
  return i < 0 ? (offStatuses || []).length : i;
}

/* ---------- 공식 과제 편집(P3.2) — DB 쓰기 ----------
   진입 조건이 둘(위젯 · 온라인)이고 실패 이유가 서로 다르므로 게이트를 한 곳(offEditGuard)에 모은다.
   저장은 호스트(saveProject) 왕복 → __projectSaved. 성공하면 호스트가 곧바로 재조회하므로 목록은 저절로 맞춰진다. */
const offUidOf = id => String(id || '').replace(/^db-/, '');   // 'db-<uid>' → '<uid>'(DB 파라미터용)
let dbCustomers = [];  // 직전 제출 스냅샷 {isNew, customerId, projectName} — 신규 등록 성공 시 자동 편입 매칭용
// (무응답 워치독은 projBeginRequest/__projWatchdog로 일원화 — 저장·숨김 공용)

// 코드 목록 한 벌 정규화 — 호스트가 주는 [{id, name}] 에서 번호와 이름이 둘 다 있는 것만 남긴다.
function codeListOf(arr){
  if(!Array.isArray(arr)) return null;
  return arr.map(x => ({ id: codeIdOf(x && x.id), name: offTrim(x && x.name) })).filter(x => x.id != null && x.name);
}
// 호스트가 읽어 온 발주처 목록([{id, name}]) 주입. 실패("")면 기존 목록에서 뽑은 발주처만으로 폴백한다.
window.__applyCustomers = function(jsonStr){
  try{
    const s = (jsonStr == null) ? '' : String(jsonStr);
    if(s && s.trim()){
      let arr = null; try{ arr = JSON.parse(s); }catch(_){ arr = null; }
      const list = codeListOf(arr);
      if(list) dbCustomers = list;
    }
  }catch(_){}
  try{
    const sel = document.getElementById('offEdCustomer');
    const ed = document.getElementById('officialEditModal');
    if(sel && ed && !ed.classList.contains('hidden') && typeof offEdFillCustomers === 'function') offEdFillCustomers(sel.value);   // 열려 있는 폼만 갱신(선택값 보존)
  }catch(_){}
};
// 호스트가 읽어 온 구분/상태 코드목록(활성) 주입. 인자 = sections/statuses 각각의 JSON 배열 문자열('' 또는 파싱실패면 유지).
//   ★ 원소는 [{id, name}] 이다(CODE-TABLE-IDS §4). 드롭다운 값은 번호, 글자는 이름이다.
//   ★ 세 번째 인자 roomsJson = 회사 공용 회의실(room_code, docs/SHARED-ROOMS.md) [{id, name}]. 장소 칸 추천의 원본이다.
//     실패('' 또는 파싱 실패)면 지금 목록을 그대로 둔다(다른 두 목록과 같은 규칙). 인자가 없으면(옛 호출) 건드리지 않는다.
window.__applyCodes = function(sectionsJson, statusesJson, roomsJson){
  const parse = (s, cur) => {
    try{ const t = (s == null) ? '' : String(s);
      if(t && t.trim()){ const list = codeListOf(JSON.parse(t)); if(list) return list; }
    }catch(_){}
    return cur;   // 실패/빈값이면 기존값 유지(연결 끊김에 우아하게)
  };
  offSections = parse(sectionsJson, offSections);
  offStatuses = parse(statusesJson, offStatuses);
  sharedRooms = parse(roomsJson, sharedRooms);
  //  열린 화면 다시 그리기는 화면마다 자기 몫이다(메인 화면 applyCodesMain, 관리 화면 applyCodesAdmin).
  if(typeof applyCodesMain === 'function') applyCodesMain();
  if(typeof applyCodesAdmin === 'function') applyCodesAdmin();
};

/* ---------- 탭 공통 키보드(APG) ---------- */
// role=tablist는 어디에 있든 ←/→/Home/End로 이동+자동 활성화해야 한다. dpTabs가 쓰던 로직을 재사용 가능하게 뽑음.
function tablistRoving(listSel, itemSel, activate){
  const list = $(listSel); if(!list) return;
  list.addEventListener('keydown', ev => {
    const tabs = [...list.querySelectorAll(itemSel)].filter(t => t.offsetParent !== null || !t.style.display);
    const i = tabs.indexOf(document.activeElement); if(i < 0) return;
    let j = -1;
    if(ev.key === 'ArrowRight') j = (i + 1) % tabs.length;
    else if(ev.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
    else if(ev.key === 'Home') j = 0;
    else if(ev.key === 'End') j = tabs.length - 1;
    else return;
    ev.preventDefault();
    activate(tabs[j]);
    tabs[j].focus();
  });
}

/* ---------- 인앱 확인 모달 (OS confirm 대체) ----------
   반환: 'ok' | 'alt' | false. 취소·배경클릭·Esc(generic 닫기)는 MutationObserver로 false 처리.
   tone: {ok, alt} — 'danger'(파괴적) | 'safe'(안전). 색이 곧 결과 예고이므로 호출부가 의미를 지정한다.
   기본은 ok=danger(대부분 삭제 확인) · alt=safe. '계속 편집' 같은 안전한 선택이 빨갛게 나오면
   색 문법이 뒤집혀 오클릭을 유도하므로 alt는 명시할 때만 danger. */
function confirmBox(title, msg, okLabel, altLabel, tone){
  return new Promise(resolve => {
    const ov = $('#confirmModal'), ok = $('#cfOk'), alt = $('#cfAlt');
    $('#cfTitle').textContent = title || '확인';
    $('#cfMsg').textContent = msg || '';
    ok.textContent = okLabel || '확인';
    const okTone = (tone && tone.ok) || 'danger', altTone = (tone && tone.alt) || 'safe';
    ok.className  = 'btn ' + (okTone === 'danger' ? 'danger-solid' : 'primary');
    alt.className = 'btn' + (altTone === 'danger' ? ' danger' : '');
    alt.style.display = altLabel ? '' : 'none';
    if(altLabel) alt.textContent = altLabel;
    // 세 갈래 창(altLabel 있음)은 바닥 줄 취소를 숨긴다. 취소는 X, Esc, 바깥 클릭과 하는 일이 같은 겹치는 단추이고,
    // 빼야 남은 버튼이 한 줄에 들어간다(셋 다 두면 380px 창에서 9px 모자라 마지막 버튼이 접혔다. docs/CONFIRM-WRAP.md 3.1).
    // 창을 돌려 쓰므로 두 버튼 창에서는 매번 다시 보이게 한다.
    $('#cfCancel').style.display = altLabel ? 'none' : '';
    let result = false;
    ok.onclick  = () => { result = 'ok';  closeOverlay(ov); };
    alt.onclick = () => { result = 'alt'; closeOverlay(ov); };
    const mo = new MutationObserver(() => {
      if(ov.classList.contains('hidden')){ mo.disconnect(); ok.onclick = alt.onclick = null; resolve(result); }
    });
    mo.observe(ov, {attributes:true, attributeFilter:['class']});
    openModal('#confirmModal');
  });
}

/* ---------- 토스트 (카드 스택) ---------- */
// kind: undefined/'success'(✓ 녹) | 'warn'(⚠ 앰버) | 'error'(✕ 적) | 'info'(중립). action: {label, fn} = 되돌리기 등.
// 카드마다 독립 타이머·Undo로 연속 동작 시 직전 Undo가 사라지지 않음(최대 3개 누적). 컨테이너가 live region.
function toast(msg, kind, action, ms){
  //  버전 관문 카드가 떠 있는 동안 오류와 경고 토스트는 띄우지 않는다(VERSION-GATE §3). 그 실패의 사정은 카드가 말하고,
  //  뒤 화면은 inert 라 토스트가 가리키는 곳에 손이 닿지 않는다. 관문 회신을 받는 호출부 마흔 곳을 하나씩 고치지 않는 그물이다.
  if((kind === 'error' || kind === 'warn') && vgBlocked()) return;
  const k = kind === 'warn' ? 'warn' : kind === 'error' ? 'error' : kind === 'info' ? 'info' : 'success';
  const stack = $(k === 'error' ? '#toastStackErr' : '#toastStack'); if(!stack) return;   // 오류=assertive 영역으로 분리(polite 컨테이너+alert 자식 중첩 이중낭독 방지)
  const glyph = k === 'warn' ? '⚠' : k === 'error' ? '✕' : k === 'info' ? '•' : '✓';
  const el = document.createElement('div'); el.className = 'toast ' + k;
  const ico = document.createElement('span'); ico.className = 't-ico'; ico.innerHTML = (action && action.icon) || TOAST_ICON[k] || glyph;   // action.icon: 알림 토스트의 종(NOTIFY-BELL 8.5)   // 단색 SVG 글리프(currentColor=흰색)로 톤 통일
  const m = document.createElement('span'); m.className = 't-msg'; m.textContent = msg;
  el.appendChild(ico);
  //  action.tag: 알림 토스트의 종류 태그(NOTICE-DELIVERY 3절, [태그] 일정 제목). 색은 카드와 같은 고정 '#rrggbb'
  if(action && action.tag && action.tag.text){
    const g = document.createElement('span'); g.className = 'nb-tag t-tag'; g.textContent = String(action.tag.text);
    if(/^#[0-9a-f]{6}$/i.test(action.tag.bg || '')) g.style.backgroundColor = action.tag.bg;
    if(/^#[0-9a-f]{6}$/i.test(action.tag.fg || '')) g.style.color = action.tag.fg;
    el.appendChild(g);
  }
  el.appendChild(m);
  let timer;
  const dismiss = () => { if(el._leaving) return; el._leaving = true; el.classList.remove('show'); clearTimeout(timer); setTimeout(() => el.remove(), 260); };
  el._dismiss = dismiss;
  if(action && action.label && typeof action.fn === 'function'){
    const b = document.createElement('button'); b.className = 't-undo'; b.type = 'button'; b.textContent = action.label;
    b.addEventListener('click', () => { try{ action.fn(); }catch(_){} dismiss(); if(!action.quiet) toast('되돌렸습니다', 'info'); });   // Undo 후 확인 피드백(폴더 열기처럼 되돌리기가 아닌 단추는 quiet)
    el.appendChild(b);
  }
  stack.appendChild(el);
  while([...stack.children].filter(c => !c._leaving).length > 3){   // 최대 3개 — 초과 시 비-Undo 우선으로 페이드아웃(점프 방지). _leaving 제외 카운트
    const live = [...stack.children].filter(c => !c._leaving && c !== el);
    const victim = live.find(c => !c.querySelector('.t-undo')) || live[0];
    if(!victim) break; victim._dismiss();
  }
  requestAnimationFrame(() => el.classList.add('show'));
  timer = setTimeout(dismiss, (ms > 0) ? ms : (action ? 5000 : 2600));   // ms: 오래 남겨야 하는 경고(보고 기록 실패 등)
}   // 빈 칸에서 목록을 열 때 시 열의 키보드 자리
let __tfOpen = null;
function tfClose(T){
  if(!T) return;
  T.pop.classList.add('hidden');
  T.el.setAttribute('aria-expanded', 'false');
  T.el.removeAttribute('aria-activedescendant');
  if(__tfOpen === T) __tfOpen = null;
}
function tfCloseIn(root){ if(__tfOpen && root && (root.contains(__tfOpen.el) || root.contains(__tfOpen.pop))) tfClose(__tfOpen); }

/* ---------- 단색 인라인 아이콘(currentColor) — 멀티컬러 이모지 대체, 단일 소스 ---------- */
function svgIc(inner, w){ return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w||1.9}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`; }
const ICON = {
  prev:     svgIc('<path d="M15 5l-7 7 7 7"/>', 2.2),
  next:     svgIc('<path d="M9 5l7 7-7 7"/>', 2.2),
  //  설정(톱니): Lucide settings(ISC 라이선스) 그대로. 주간 보고 입력 방식 단추(docs/WEEKLY-BLOCKS.md W2)
  settings: svgIc('<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  search:   svgIc('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.2-4.2"/>'),
  plus:     svgIc('<path d="M12 5v14M5 12h14"/>', 2.3),
  doc:      svgIc('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>'),
  download: svgIc('<path d="M12 3v11M7.5 9.5l4.5 4.5 4.5-4.5"/><path d="M5 20h14"/>'),
  send:     svgIc('<path d="M12 20V7M6.5 12.5L12 7l5.5 5.5"/><path d="M5 4h14"/>'),   // 회사 보고 전송(업로드)
  // 진행 — 회전이 곧 '살아있음' 신호다. netcus 전송은 워치독이 100초라, 멈춘 글리프는
  // 그 시간 내내 '멈춘 앱'으로 읽힌다. 사용처마다 CSS를 붙이는 대신 아이콘 자체가 클래스를 갖게 한다.
  spinner:  svgIc('<path d="M12 3a9 9 0 1 0 9 9" opacity=".9"/>').replace('class="ic"', 'class="ic ic-spin"'),

  tag:      svgIc('<path d="M3 11.5V4h7.5L21 14.5 14.5 21z"/><circle cx="7.6" cy="7.6" r="1.3" fill="currentColor" stroke="none"/>'),
  folder:   svgIc('<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h3.8l1.7 1.8H19a1.5 1.5 0 0 1 1.5 1.5v8.2A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17z"/>'),
  copy:     svgIc('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h9"/>'),
  more:     svgIc('<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>'),
  wrench:   svgIc('<path d="M15.5 4.5a4 4 0 0 0-5 5.2l-6 6 2.3 2.3 6-6a4 4 0 0 0 5.2-5l-2.6 2.6-2.1-.5-.5-2.1z"/>'),
  check:    svgIc('<path d="M5 12.5l4.5 4.5L19 6"/>', 2.4),
  alert:    svgIc('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.5"/>'),
  xmark:    svgIc('<path d="M6 6l12 12M18 6L6 18"/>', 2.4),
  dot:      svgIc('<circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>'),
  repeat:   svgIc('<path d="M17 2l3 3-3 3M20 5H9a4 4 0 0 0-4 4M7 22l-3-3 3-3M4 19h11a4 4 0 0 0 4-4"/>'),
  star:     svgIc('<path d="M12 3.5l2.5 5.3 5.8.6-4.3 3.9 1.2 5.7L12 16.6 6.8 19l1.2-5.7L3.7 9.4l5.8-.6z"/>'),
  starFill: svgIc('<path fill="currentColor" stroke="none" d="M12 3.5l2.5 5.3 5.8.6-4.3 3.9 1.2 5.7L12 16.6 6.8 19l1.2-5.7L3.7 9.4l5.8-.6z"/>'),
  bug:      svgIc('<rect x="8" y="8" width="8" height="11" rx="4"/><path d="M9.5 8A2.5 2.5 0 0 1 12 5.5 2.5 2.5 0 0 1 14.5 8M12 8v11M4 13h4M16 13h4M5.5 9.5 8.2 11M15.8 11l2.7-1.5M5.5 17.5 8.2 16M15.8 16l2.7 1.5"/>'),
  box:      svgIc('<rect x="4" y="4" width="16" height="16" rx="3.5"/>'),
  boxCheck: svgIc('<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8 12l2.8 2.8L16.2 9"/>'),
  calendar: svgIc('<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>'),
  help:     svgIc('<circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.8 2.8 0 0 1 5.3 1c0 1.8-2.5 2.2-2.5 3.8"/><path d="M12 17.5v.5"/>'),
  user:     svgIc('<circle cx="12" cy="8" r="3.6"/><path d="M5 20.5a7 7 0 0 1 14 0"/>'),   // 사용자 정보(상단바 👤)
  users:    svgIc('<circle cx="9" cy="8.5" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.4A6 6 0 0 1 21 20"/>'),   // 다른 사람 일정(상단바 👥 · K1)
  pencil:   svgIc('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  userPlus: svgIc('<circle cx="9" cy="8" r="3.6"/><path d="M2.5 20.5a6.5 6.5 0 0 1 13 0"/><path d="M19 8v6M16 11h6"/>'),   // 사람 더하기(Lucide user-plus 모양): 과제 일정 등록, 수정 창의 참여자 고르기   // 그 자리에서 고치기(과제 일정 상세 창의 메모, 결과, 참여자)
  bell:     svgIc('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),   // 알림 종(상단바, 알림 토스트, docs/NOTIFY-BELL.md 8.1)
  palette:  svgIc('<path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.9 2-2 0-1.2-1-1.6-1-2.6a1.9 1.9 0 0 1 1.9-1.9H17a4 4 0 0 0 4-4C21 6.6 16.97 3 12 3z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="16" cy="11.5" r="1.1" fill="currentColor" stroke="none"/>'),
  keyboard: svgIc('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7.5 14h9"/>'),
  clock:    svgIc('<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3.2 2"/>'),
  pin:      svgIc('<path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.4"/>'),
  lock:     svgIc('<rect x="4.5" y="10.5" width="15" height="9.5" rx="2"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/>'),
  // 아래 6종은 E1에서 추가 — 남아 있던 이모지 크롬(📖 🆕 🎌 🔄 ⚙ 📂)의 대체. 이모지는 테마·OS마다
  // 색/굵기가 제각각이라 currentColor 글리프와 나란히 놓이면 한 화면에 두 아이콘 문법이 생긴다.
  book:     svgIc('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2.5 2.5 0 0 1 2 1 2.5 2.5 0 0 1 2-1h4.5A1.5 1.5 0 0 1 20 5.5v12a1.5 1.5 0 0 1-1.5 1.5H14a2.5 2.5 0 0 0-2 1 2.5 2.5 0 0 0-2-1H5.5A1.5 1.5 0 0 1 4 17.5z"/><path d="M12 6.5v12"/>'),
  sparkle:  svgIc('<path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M18 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z"/>'),
  flag:     svgIc('<path d="M5 21V4"/><path d="M5 4.8h11.5l-1.9 3.6 1.9 3.6H5"/>'),
  refresh:  svgIc('<path d="M20.5 11a8.5 8.5 0 0 0-14.6-4.4L3.5 9"/><path d="M3.5 11a8.5 8.5 0 0 0 14.6 4.4l2.4-2.4"/><path d="M3.5 4.5V9H8M20.5 19.5V15H16"/>'),
  gear:     svgIc('<circle cx="12" cy="12" r="3.1"/><path d="M12 2.8l1.3 2.2 2.5-.4.5 2.5 2.3 1.1-1.2 2.2 1.2 2.2-2.3 1.1-.5 2.5-2.5-.4L12 21.2l-1.3-2.2-2.5.4-.5-2.5-2.3-1.1 1.2-2.2-1.2-2.2 2.3-1.1.5-2.5 2.5.4z"/>'),
  file:     svgIc('<path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M13.5 3v5.5H19"/>'),
  image:    svgIc('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>'),   // 월간 보고 과제 줄의 빈 그림 칸
  // 맨 앞에 띄우기(제목줄 #hbFocus) — 겹친 두 창 중 **앞 창**이 채워져 있다 = '앞으로 가져오기'. 예전 확대 화살표 글리프는 '창을 넓히는 기능'으로 읽혀 혼란을 줬다(UI-CLARITY U1).
  front:    svgIc('<rect x="3" y="3.5" width="12.5" height="10" rx="1.8"/><rect x="8.5" y="10.5" width="12.5" height="10" rx="1.8" fill="currentColor"/>'),
};
const TOAST_ICON = { success:ICON.check, warn:ICON.alert, error:ICON.xmark, info:ICON.dot };
function applyIcons(){   // 정적 크롬 버튼의 이모지를 단색 SVG로 치환(라벨 보존)
  const set = (id, html) => { const el = $('#'+id); if(el) el.innerHTML = html; };
  const label = (icon, text) => icon + '<span class="btn-label">' + text + '</span>';
  set('btnPrev', ICON.prev);
  set('btnNext', ICON.next);
  set('btnSearch', label(ICON.search, '검색'));
  set('btnPeerPick', label(ICON.users, '다른 사람 일정'));   // K1 — 라벨은 넓을 때만(좁으면 아이콘 + aria-label · ≤549px 은 ⋯ 로)
  set('btnCatsTop', label(ICON.tag, '내 과제'));       // 헤더 직접 노출(⋯ 안에 묻히지 않게)
  set('btnFeedback', label(ICON.bug, '문의'));           // 버그 리포트·개선사항 문의
  set('btnBell', ICON.bell + '<span class="nb-badge hidden" aria-hidden="true"></span>');   // 알림 종. 배지 글자는 ntPaintBell 이 채운다
  set('nsBack', ICON.prev);
  set('btnUser', ICON.user);                             // 라벨 없음 — 상단바 폭 예산(≤739px 미디어쿼리 주석 참고)
  set('btnTheme', ICON.palette);               // 모양: 전체 테마 선택 + 위젯 투명도(HOST)
  set('btnHelp', ICON.help);                   // 상시 도움말
  set('btnMore', ICON.more);
  set('pcfPplBtn', ICON.userPlus);   // 과제 일정 등록, 수정 창의 참여자 고르기
  set('asLoad', ICON.refresh + ' 읽어 오기');   // 취합 화면의 읽어 오기(보통 단추, 시안 v2)
  set('btnFbCopyMail', ICON.copy + ' 복사');
  set('btnFbLog', ICON.folder + ' 로그 폴더 열기');
  set('btnGuide', ICON.book + ' 자세한 사용설명서');
  // 버전 라벨 span을 재생성하므로 하드코딩 대신 APP_VERSION을 직접 넣는다(뒤따르는 동기화 순서에 의존하지 않게)
  set('btnPatch', ICON.sparkle + ' 변경사항 v<span id="appVerLabel">' + esc(APP_VERSION) + '</span>');
  const ui = document.querySelector('.upd-ico'); if(ui) ui.innerHTML = ICON.sparkle;
}

/* ---------- 테마 (전체 캘린더 템플릿) ---------- */
const THEMES = ['system','light','dark','forest','sepia','contrast'];
function effectiveDark(theme){
  if(theme === 'dark') return true;
  if(theme === 'system') return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return false;   // light / forest / sepia / contrast 는 라이트 기반
}
function applyTheme(theme){
  if(!THEMES.includes(theme)) theme = 'system';
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.classList.toggle('dark', effectiveDark(theme));
  try{ localStorage.setItem('tc_theme', theme); }catch(_){}
  $$('#themeMenu [data-theme]').forEach(b => b.classList.toggle('on', b.dataset.theme === theme));
  if(typeof pushReminders === 'function') pushReminders();   // 알림 카드도 테마 따라가므로 호스트에 재통지(관리 창에는 알림 목록이 없다)
}
function initTheme(){
  let t = 'system';
  try{ t = localStorage.getItem('tc_theme') || 'system'; }catch(_){}
  applyTheme(t);
  if(window.matchMedia){   // 'system'일 때 OS 다크 전환 실시간 반영
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onCh = () => { let cur='system'; try{ cur = localStorage.getItem('tc_theme')||'system'; }catch(_){} if(cur === 'system') applyTheme('system'); };
    if(mq.addEventListener) mq.addEventListener('change', onCh); else if(mq.addListener) mq.addListener(onCh);
  }
}

/* ---------- 이벤트 바인딩 ---------- */
//  ★ bind 는 묶음을 차례로 부른다(docs/WEB-SPLIT.md 3.B, 3.C). 공통 머리(bindHead), 메인의 앞 몫(bindMainFirst), 달력 몫(bindCal, cal.js),
//    메인 화면 몫(bindMain), 열람 창 몫(bindPeer, peer.js), 관리 화면 몫(bindAdmin), 공통 꼬리(bindTail).
//    창마다 읽는 파일에 있는 묶음만 있어 typeof 로 묻는다. document 처리기의 등록 순서는 이 차례가 지킨다(가르기 전 bindMain 한 덩어리의 순서와 같다):
//    시각 고르기의 Esc(bindMainFirst), 사진 보기의 Esc(bindCal), 과제 메뉴의 Esc(bindMain) 순이고(셋 다 갈무리 단계의 stopImmediatePropagation),
//    모두 bindTail 의 전역 keydown 보다 먼저 붙는다.
function bind(){
  bindHead();
  if(typeof bindMainFirst === 'function') bindMainFirst();
  if(typeof bindCal === 'function') bindCal();
  if(typeof bindMain === 'function') bindMain();
  if(typeof bindPeer === 'function') bindPeer();
  if(typeof bindAdmin === 'function') bindAdmin();
  bindTail();
}
function bindHead(){
  applyIcons();
  initTheme();
}
//  두 화면이 함께 쓰는 꼬리: 상태 체크(두 화면 공용), 모달 공통 닫기, 전역 키보드. 등록 순서 때문에 맨 끝에 부른다.
function bindTail(){
  //  상태 체크박스(두 화면 공용, 한 벌의 기억): 바꾸면 열린 목록을 다시 그린다(offStToggle)
  ['#offStChecks', '#rlpStChecks'].forEach(sel => { const b = $(sel); if(b) b.addEventListener('change', ev => {
      const i = ev.target.closest && ev.target.closest('[data-offst]'); if(i) offStToggle(i.dataset.offst, i.checked);
    }); });
  /* 모달 공통: × / 취소 / 배경 클릭 */
  $$('.overlay').forEach(ov => {
    ov.addEventListener('click', ev => {
      if(ev.target === ov && !ov.classList.contains('docked')){   // 배경 클릭 = 우발적 → dirty면 확인 (도킹된 창은 배경이 없다 — 관리 화면의 배경이 그 몫이다)
        confirmDiscardIfDirty(ov).then(ok => { if(ok) closeOverlay(ov); });
      } else if(ev.target.closest('[data-close]')){
        // 설정의 푸터는 '닫기' 하나뿐이라 사용자는 그걸 '완료'로 읽는다 — 명시적 클릭이어도
        // 저장 안 된 입력이 있으면 확인한다(비밀번호를 치고 닫아 조용히 잃던 경로).
        if(ov.id === 'settingsModal') confirmDiscardIfDirty(ov).then(ok => { if(ok) closeOverlay(ov); });
        else closeOverlay(ov);                                // 그 외 × / 취소 = 명시적 → 바로 닫음
      }
    });
  });

  /* 키보드 단축키 */
  document.addEventListener('keydown', ev => {
    // ★ 게이트 표시 중에는 전역 단축키가 하나도 돌지 않는다 — ESC/방향키가 뒤의 모달·월 이동을 건드리면
    //   '로그인 전에는 아무것도 못 한다'가 깨진다(배경은 inert지만 document 레벨 핸들러는 inert와 무관하다).
    if(__gateOn) return;
    if(vgBlocked()) return;   // 버전 관문 카드도 같다(VERSION-GATE §3). ESC 로 닫히지 않고, 뒤의 단축키도 돌지 않는다
    if(ev.key === 'Escape'){
      const _top = openOverlays().pop();
      //  관리 창(ADMIN-WINDOW): Esc 로 창을 닫지 않는다. 허브나 거기 붙은 화면이 맨 위면 아무 일도 하지 않는다(창 닫기는 창 테두리의 ✕).
      //    안에서 뜬 확인 창과 편집 폼은 지금처럼 Esc 로 닫힌다(맨 위가 그것이다).
      if(ADMINWIN && _top && (_top.id === 'adminHub' || _top.classList.contains('docked'))){ ev.preventDefault(); return; }
      //  과제 일정 상세 창과 등록, 수정 창: 참여자 고르기 창 닫기(저장)와 열린 글 칸 취소가 창 닫기보다 먼저다(docs/PC-EVENT-INLINE.md 6장)
      if(_top && (_top.id === 'pcDetailModal' || _top.id === 'pcFormModal') && typeof pcPeopleEscape === 'function' && pcPeopleEscape(ev, _top.id)){ ev.preventDefault(); return; }
      //  ★ 맨 위가 「⚙ 관리」에 도킹된 창이면 관리 화면을 닫는다(H12 · closeOverlay 가 관리 화면으로 돌린다).
      //    안에서 뜬 확인창·편집 폼은 body 의 뒤쪽 형제라 openOverlays 의 맨 끝 = 그것부터 닫힌다.
      if(_top && _top.classList.contains('docked')){ ev.preventDefault(); closeOverlay(_top); return; }
      if(_top && isGuardedModal(_top)){                    // 일정/빠른추가 = 우발적 닫기 방지
        ev.preventDefault();
        confirmDiscardIfDirty(_top).then(ok => { if(ok) closeOverlay(_top); });
        return;
      }
      if(closeTopModal()) return;                          // 인앱 모달(일정/카테고리/검색/보고서) 우선
      //  모달이 없을 때의 Esc 와 방향키는 메인 화면 몫이다(keyEscapeMain, keyNavMain). 관리 창에는 허브가 늘 열려 있어 위에서 끝난다.
      //  근태 창 문서(web/attend.html)는 달력 파일(cal.js)을 읽지 않아 그 창의 몫(keyEscapeWin, attendwin.js)이 받는다(docs/WEB-SPLIT.md 단계 C, H-C1).
      if(typeof keyEscapeMain === 'function') keyEscapeMain(ev);
      else if(typeof keyEscapeWin === 'function') keyEscapeWin(ev);
      return;
    }
    const modalOpen = $$('.overlay').some(o => !o.classList.contains('hidden'));
    if(modalOpen) return;
    if(/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
    if(typeof keyNavMain === 'function') keyNavMain(ev);
  });
}

/* ── 마우스 올림 말풍선(공용 부품, docs/HOVER-TIP.md 1절) ──────────────── */
//  층은 body 바로 아래 하나(#hoverTip). 커서를 따라가고(tipMove) 마우스를 받지 않는다(pointer-events:none).
//  닫는 때: 요소 밖으로 나감, 누름, 스크롤(어느 스크롤이든, capture), 창 크기 변경, Esc, 화면 다시 그리기(부르는 쪽이 tipHide).
//  터치(pointerType touch, 또는 hover 없는 기기)는 띄우지 않는다. 열 때 한 번 자리 규칙(docs/POPUP-PLACEMENT.md)의 예외다.
const TIP = { src: null, root: null, pt: '', inited: false };
function tipHide(){
  TIP.src = null; TIP.root = null;
  const t = document.getElementById('hoverTip'); if(t) t.classList.add('hidden');
}
/* ---------- 한글 조합 중 휠: 커서가 화면 안일 때 먼저 확정 (docs/SCROLL-STABILITY.md 11절) ---------- */
//  엔진은 누름과 blur 에서 조합을 확정하며 커서를 화면 안으로 끌어온다(reveal). 휠로 커서가 화면 밖에 나간 뒤면 튄다.
//  그래서 휠이 스크롤하기 전(non-passive, capture)에 blur 로 확정하고, 두 프레임 뒤 같은 칸으로 돌아온다.
const IME = { el: null, flushing: false };
function imeOnStart(ev){ IME.el = ev.target; }
function imeOnEnd(ev){ if(ev.target === IME.el) IME.el = null; }
function imeOnWheel(){
  const el = IME.el; if(!el) return;
  IME.el = null;
  if(el !== document.activeElement || !el.isConnected) return;
  const s = el.selectionStart, e = el.selectionEnd, dir = el.selectionDirection;
  IME.flushing = true;
  try{ el.blur(); } finally { IME.flushing = false; }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const a = document.activeElement;
    if(!el.isConnected || (a && a !== document.body)) return;   // 그 사이 다른 곳에 포커스가 갔으면 그대로 둔다
    IME.flushing = true;
    try{ el.focus({ preventScroll: true }); } finally { IME.flushing = false; }
    if(s != null && (el.selectionStart !== s || el.selectionEnd !== e)){ try{ el.setSelectionRange(s, e, dir || 'none'); }catch(_){} }
  }));
}
function imeGuardInstall(){
  if(imeGuardInstall.done) return; imeGuardInstall.done = true;
  document.addEventListener('compositionstart', imeOnStart, true);
  document.addEventListener('compositionend', imeOnEnd, true);
  window.addEventListener('wheel', imeOnWheel, { capture: true, passive: false });   // passive 면 스크롤이 먼저 끝나 blur 자체가 튄다. preventDefault 는 하지 않는다
}

/* ── 정렬 머리(앱 공용, docs/PC-WATCH-2.md §7.3) ───────────────────────────────────────────────
 *  표의 열 머리 하나를 누를 때마다 내림(▼) → 오름(▲) → 기본 순서. 상태는 부른 쪽이 갖는다(null | 'desc' | 'asc').
 *  머리는 <button>(키보드 Enter, Space), 그 열 머리 칸(role=columnheader)에 aria-sort 를 단다. 처음 쓰는 곳: 관심 과제 추가 창의 "최근 활동". */
//  first = 처음 누를 때의 방향(공용 표 D7: 글자 열은 'asc', 날짜와 최근 활동은 'desc'). 주지 않으면 지금과 같은 'desc'
function sortNext(cur, first){
  const f = first === 'asc' ? 'asc' : 'desc', r = f === 'asc' ? 'desc' : 'asc';
  return cur === f ? r : cur === r ? null : f;
}
function sortAria(cur){ return cur === 'desc' ? 'descending' : cur === 'asc' ? 'ascending' : 'none'; }
function sortHeadHtml(label, cur, attrs){
  return `<button type="button" class="sort-h${cur ? ' on' : ''}"${attrs || ''}>${esc(label)}<span class="sort-ar" aria-hidden="true">${cur === 'desc' ? '▼' : cur === 'asc' ? '▲' : ''}</span></button>`;
}

/* 호스트(WPF) 비동기 요청/응답 브리지 — reqId로 Promise를 매칭 */
let __reqSeq = 0;
//  따로 뜨는 창(열람 창 'pw:', 관리 창 'aw:')의 번호에는 창마다 다른 소금을 붙인다. __reqSeq 는 페이지마다 0 부터 다시 세므로, 창을 닫았다 다시 열거나
//  다시 읽으면 같은 번호가 또 나온다. 옛 창에 가야 할 늦은 회신이 새 창의 같은 번호를 풀지 않게 한다(호스트도 보낸 창을 따로 본다).
const __reqPfx = PEERWIN ? 'pw:' : ADMINWIN ? 'aw:' : ATTENDWIN ? 'tw:' : '';   // 호스트의 WinKind.ReqPrefix 와 같다(근태 창 'tw:')
const __reqSalt = __reqPfx ? Date.now().toString(36) + Math.random().toString(36).slice(2, 8) : '';
const __hostPending = {};
function hostRequest(cmd, params, timeoutMs){
  return new Promise(resolve => {
    if(!HOST){ resolve({ok:false, error:'호스트(위젯)가 아닙니다'}); return; }
    //  'pw:' = 열람 창(PEERWIN), 'aw:' = 관리 창(ADMINWIN)의 번호. 호스트가 이 표시를 보고 회신을 그 창으로 보낸다(창끼리 번호가 겹치지 않는다).
    const reqId = (__reqPfx ? __reqPfx + __reqSalt + ':' : '') + cmd + '-' + (++__reqSeq);
    const to = setTimeout(() => { if(__hostPending[reqId]){ delete __hostPending[reqId]; resolve({ok:false, error:'호스트 응답 시간 초과', timeout:true}); } }, timeoutMs || 20000);
    //  관문 실패({ ok:false, kind:'gate' })는 호출부보다 먼저 차단 카드로 보낸다(VERSION-GATE §2.3). 호출부의 실패 처리는 그대로 돈다.
    __hostPending[reqId] = res => { clearTimeout(to); try{ vgNoteReply(res); }catch(_){} resolve(res); };
    hpost(Object.assign({cmd, reqId}, params || {}));
  });
}
window.__hostReply = function(reqId, res){
  const cb = __hostPending[reqId];
  if(cb){ delete __hostPending[reqId]; cb(res); }
};
const nt2 = v => String(v).padStart(2, '0');
function ntDateOf(iso){ const d = new Date(String(iso || '')); return isNaN(d.getTime()) ? null : d; }
//  받은 시각(오른쪽 요약, 바꾼 기록, 보낸 목록): 12/3(목) 09:27. 올해가 아니면 앞에 연도
function ntAt(iso){
  const d = ntDateOf(iso); if(!d) return '';
  return (d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '/' : '') + (d.getMonth() + 1) + '/' + d.getDate() + '(' + CAL_DOW[d.getDay()] + ') ' + nt2(d.getHours()) + ':' + nt2(d.getMinutes());
}             // 자정에 달력의 오늘 표시만 옮긴다(docs/DAY-ROLLOVER-FABLE.md). 첫 renderAll 뒤, 따로 뜨는 창은 안에서 빠진다
//  ★ 호스트로 나가는 **유일한 문**이다(부팅 ready 하나만 이 함수 밖에 있고, 그것도 PEER 에선 안 보낸다).
//    그래서 여기 한 곳을 잠그면 쓰기 명령 전부가 한꺼번에 막힌다 — 지금 있는 22개도,
//    **앞으로 생길 명령도** 자동으로. 그게 이 방식이 유지보수를 안 늘리는 이유다.
//  ★ 조용히 버리지 않고 **말한다.** 봉인 뒤에 새 편집 버튼이 생기면 그건 '눌리는데 아무 일도
//    안 나는 고장'으로 보이는데, 안내가 있으면 '읽기 전용이구나'가 된다.
//  열람 창(PEER)에서 부모·호스트로 가는 전송은 **전부 버린다**(봉인). 안내는 **쓰기 요청일 때만** 한다 —
//  ★ 2026-10-01 QA 실측: 열람 창이 뜰 때마다 부팅의 자동 전송(ready · 알림 동기화 등)이 봉인에 걸려,
//    아무것도 누르지 않았는데 「읽기 전용 보기입니다」 토스트가 2초쯤 떴다. 사용자는 뭘 잘못 눌렀나 의심한다.
//    그래서 **자동 전송 목록**(부팅·동기화·조회처럼 사람이 누르지 않아도 나가는 것)은 조용히 버리고, 그 밖은 말한다.
//    목록 밖이 기본으로 '말한다' 인 이유: 새 쓰기 명령이 생겨도 안내가 빠지지 않게(조용히 묻히는 쪽이 더 나쁘다).
//    편집 함수들은 앞에서 peerReadOnly()/peerRevert() 가 먼저 막고 말하므로 여기는 마지막 그물이다.
function hpost(o){
  if(PEER){
    const cmd = String((o && o.cmd) || '');
    if(!PEER_SILENT_CMD.has(cmd)){
      const now = Date.now();
      if(now - __peerToldAt > 1500){ __peerToldAt = now; try{ toast('읽기 전용 보기라 여기서는 바꿀 수 없습니다', 'info'); }catch(_){} }
    }
    return;
  }
  //  WINDOW-UI §4 — 열람 창(PEERWIN)은 읽기 명령 넷만 보낸다. 나머지(부팅의 자동 전송, 저장)는 조용히 버린다.
  //    이 창에는 편집 수단이 없으니 안내할 일도 없다. 호스트도 같은 목록으로 다시 거른다(웹을 믿지 않는다).
  if(PEERWIN && !PEERWIN_CMD.has(String((o && o.cmd) || ''))) return;
  //  ADMIN-WINDOW. 관리 창은 관리 화면이 쓰는 명령(ADMINWIN_CMD)만 보낸다. 나머지(부팅의 자동 전송, 알림 동기화 등)는 조용히 버린다.
  if(ADMINWIN && !ADMINWIN_CMD.has(String((o && o.cmd) || ''))) return;
  //  근태 창(ATTENDANCE-PLAN §3.2)은 보고 화면이 쓰는 넷(준비, 날짜 이동, 보고 기록 읽기, 회사 보고)만 보낸다. 나머지는 조용히 버린다.
  if(ATTENDWIN && !ATTENDWIN_CMD.has(String((o && o.cmd) || ''))) return;
  try{ window.chrome.webview.postMessage(JSON.stringify(o)); }catch(e){}
}