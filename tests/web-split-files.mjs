// 화면 파일 나누기(docs/WEB-SPLIT.md)의 창별 파일 표와 정적 검사 도우미. 시험 파일이 아니다(web-split.test.mjs, web-split-pages.test.mjs 가 함께 쓴다).
//
// 창마다 읽는 스크립트(읽는 순서). 창 문서의 <script> 순서와 같아야 한다(web-split (1) 이 html 과 대조한다).
//   main    메인 창(task-calendar-prototype.html). 근태 창, 열람 창, 열람 프레임의 옛 주소(index.html?win=attend 등)도 이 문서다.
//   admin   관리 창(web/admin.html)
//   attend  근태 창(web/attend.html)
//   peer    열람 창 껍데기(web/peer.html)
//   frame   열람 프레임(web/peerframe.html, 열람 창 안 iframe)
export const WINDOW_FILES = {
  main: ['core', 'base', 'cal', 'attend', 'peer', 'main'],
  admin: ['core', 'admin'],
  attend: ['core', 'base', 'attend', 'attendwin'],
  peer: ['core', 'base', 'peer', 'peerwin'],
  frame: ['core', 'base', 'cal', 'peerframe'],
};
//  스타일은 창 부팅 파일(attendwin, peerwin, peerframe) 몫이 없다.
export const WINDOW_CSS = Object.fromEntries(Object.entries(WINDOW_FILES).map(([w, fs]) => [w, fs.filter((f) => !/win$|frame$/.test(f))]));
//  모든 스크립트 파일(정의 검사 순서)
export const ALL_JS = ['core', 'base', 'cal', 'attend', 'peer', 'main', 'admin', 'attendwin', 'peerwin', 'peerframe'];
// 파일 f 를 읽는 모든 창이 함께 읽는 파일(f 의 코드가 가드 없이 부를 수 있는 이름의 파일)
export function allowedWith(f) {
  const wins = Object.values(WINDOW_FILES).filter((fs) => fs.includes(f));
  if (!wins.length) return [f];
  return wins.reduce((acc, fs) => acc.filter((x) => fs.includes(x)));
}

// 죽은 갈래 예외(docs/WEB-SPLIT.md 3.C). 파일 f 의 최상위 정의 fn 안에서만, 적은 이름을 가드 없이 써도 된다.
// 그 이름은 f 를 읽는 창 가운데 어떤 창에는 없지만, 그 창에서는 그 갈래에 가지 않는다(창 조건이나 그 창 문서에 없는 요소로 끝난다).
// 근거는 가를 때 쓴 도달 분석(창별 환경으로 죽은 갈래를 뺀 참조)이고, 까닭을 적는다. 늘리려면 까닭을 같이 적는다.
//   열쇠 '파일:정의 이름', 값 [이름 목록, 까닭]
const TAB = '탭 술어(pcOn, atOn, navPcOn, navAtOn)가 근태 창, 열람 창, 열람 프레임에서 늘 거짓이라(탭이 늘 개인) 과제, 근태 탭 갈래에 가지 않는다';
const PEER_FIRST = '열람 프레임(PEER)에서는 함수 첫머리의 PEER 갈래에서 끝난다(읽기 전용, 보기 기억 없음)';
const MAIN_ONLY = '!HOST || PEER(또는 SUBWIN) 로 먼저 끝나는 메인 창 갈래다. 열람 프레임은 PEER 라 가지 않는다';
const NOT_ATTWIN = '근태 창(ATTENDWIN)이면 앞 갈래에서 끝난다. 뒤 이름은 메인 창(근태 탭, 브라우저 모드) 갈래에서만 읽는다';
export const DEAD_MENTION = {
  'base:vgRecoverMain': [['__pv', 'openPeerSchedule', 'pvFrameView', 'atWinRefresh', 'connSyncUi', '__vgLoginPending', 'showLoginGate', 'vgReload'],
    'PEERWIN 갈래는 열람 창(peer.js 있음), ATTENDWIN 갈래는 근태 창(attend.js 있음)에서만 간다. 그 뒤는 !HOST || PEER 로 끝난 다음의 메인 창 갈래다'],
  'base:closeOverlayMain': [['gvAfterClose', 'lvClose', 'LV'], '닫는 창이 #gvModal, #gvAskModal, #userModal 일 때만 간다. 그 창은 메인 문서에만 있다'],
  'cal:dayRemCheck': [['dayRemSent', 'pushReminders'], 'HOST && !PEER && !SUBWIN(메인 창 위젯)일 때만 읽는다'],
  'cal:save': [['lockedSaveRefused', 'isDbHost', 'dbSave'], PEER_FIRST],
  'cal:window.__applyState': [['__bootDefaultsDirty', 'renderDataSourceBadge', 'connOnBootApplied', 'vgOnBootApplied', 'pcOnBootApplied', 'gvOnBootApplied', 'ntOnBootApplied', 'lvOnBootApplied', 'bootDefaultsFlush'],
    '부팅 뒤처리(기본값 저장, 연결, 관문, 과제 탭, 영상, 알림, 휴가 계산기)는 !PEER 갈래다. 열람 프레임은 부모가 넣은 그 사람 자료만 그린다'],
  'cal:ensureBootErrorBox': [['pingRetry'], '연결 오류 상자는 메인 창 연결 갈래(connSyncUi, !HOST || PEER 뒤)만 만든다'],
  'cal:window.__applyStateError': [['unsaved', 'connLost', '__pingRetry'], 'HOST && !PEER 갈래(메인 창)에서만 읽는다. 열람 프레임에는 호스트가 이 함수를 부르지 않는다'],
  'cal:editLocked': [['unsaved'], MAIN_ONLY],
  'cal:connSyncUi': [['unsaved', 'renderUnsavedBar', 'updateUserUi'], MAIN_ONLY],
  'cal:bootUserSession': [['showLoginGate', 'applyUser', 'gvOnBootApplied'], PEER_FIRST],
  'cal:viewPersist': [['viewStoreKey'], PEER_FIRST],
  'cal:viewRestore': [['viewStoreKey'], PEER_FIRST],
  'cal:dpFoldSet': [['rptDraftWho', 'dpFoldKey'], PEER_FIRST],
  'cal:dpFoldSave': [['dpFoldKey'], PEER_FIRST],
  'cal:openQuickAdd': [['qaEditId', 'qaTodoId', 'qaType', 'locBind', 'qaRecurOrig', 'qaTimeEls', 'qaAdShown', 'setCatSelectValue', 'writeTimeIn', 'qaEndDirty', 'locSet', 'filterFirstCat', 'qaPrevStart', 'remSetUi', 'qaSyncType', 'qaLockHeight'], PEER_FIRST],
  'cal:navPrev': [['atNavMove', 'pcMove'], TAB],
  'cal:navNext': [['atNavMove', 'pcMove'], TAB],
  'cal:navToday': [['atNavMove', 'pcToday'], TAB],
  'cal:navSetView': [['pcSetView'], TAB],
  'cal:navJumpTo': [['atLoadMonth', 'pcRender', 'pcLoad'], TAB],
  'cal:keyNavMain': [['pcKeyNav', 'atKeyNav'], TAB],
  'cal:openSearch': [['atsOpen', 'pcsOpen'], TAB],
  'cal:atsRun': [['ATS', 'atsHit', 'atsRowHtml'], '검색 범위 attend 는 근태 탭에서 연 검색뿐이고 !HOST || PEER || SUBWIN 이면 앞에서 끝난다'],
  'cal:asPopClose': [['rptMSlotBtn', 'asPopBtn'], '기간 취합 팝업(#asPop)은 메인 문서에만 있다. 열람 프레임 문서에서는 첫 줄에서 끝난다'],
  'cal:bindCal': [['shiftByGrab'], '달력 칸 끌어 옮기기(드롭)는 열람 프레임(PEER)에서 막힌다'],
  'attend:BrowserPlatform': [['netcusManualGuide'], '브라우저 모드(!HOST)의 메인 창에서만 Platform 이 된다. 근태 창은 위젯 안(HOST)이다'],
  'attend:window.__netcusResult': [['Netcus'], NOT_ATTWIN],
  'attend:atProjects': [['atBuildProjects'], NOT_ATTWIN],
  'attend:atProjectsAll': [['atBuildProjects'], NOT_ATTWIN],
  'attend:awProjects': [['atBuildProjects'], NOT_ATTWIN],
  'attend:awProjectsAll': [['atBuildProjects'], NOT_ATTWIN],
  'attend:awColorList': [['atBuildProjects'], NOT_ATTWIN],
  'attend:awBuildPayload': [['__bootMeta', 'atBuildProjects'], NOT_ATTWIN],
  'attend:atCalLoad': [['atBuildSource'], NOT_ATTWIN],
  'attend:atNav': [['atBuildPayload'], NOT_ATTWIN],
  'attend:atRequestClose': [['atShowMonth'], NOT_ATTWIN],
  'attend:atWho': [['rptDraftWho'], NOT_ATTWIN],
  'attend:atPrefWho': [['rptDraftWho'], NOT_ATTWIN],
  'attend:awWho': [['rptDraftWho'], NOT_ATTWIN],
  'attend:awGoWeek': [['awShowEditor'], NOT_ATTWIN],
  'attend:awListRender': [['navAtOn', 'navSync'], NOT_ATTWIN],
  'attend:atSyncScreen': [['atNavDate', 'atOn', 'navSync'], NOT_ATTWIN],
  'attend:window.__reportDailySaved': [['getAttendance', 'setAttendance', 'atOn', 'atLoadMonth', 'lvOnReportSaved'], NOT_ATTWIN],
  'attend:window.__reportWeeklySaved': [['atOn'], TAB],
  'attend:atInit': [['atOpen', 'tipBind', 'atTipHtml', 'atOn', 'atRenderMonth'], '근태 탭 월간 달력(#atView 의 월 칸)의 배선이다. 근태 창 문서에는 그 요소가 없어 null 가드에서 끝난다'],
};
//  같은 이름의 지역 변수(다른 파일 최상위 이름과 글자가 같을 뿐 그 파일 안의 지역 이름). 그 파일 안에 지역 선언이 실제로 있어야 한다.
export const LOCAL_SAME_NAME = {
  admin: { uid: '구성원 행 그리기의 지역 const uid' },
  attend: { save: '근태 창 폭 끌개의 지역 const save 와 atOnEdit, awOnEdit 의 매개변수 save', hl: '줄 나누기의 지역 const hl', view: 'atwShow 의 매개변수 view' },
  peer: { view: '사람 고르기 그리기의 지역 이름 view' },
};

// ── 스크립트 경계 검사(정적, 파서 없이) ───────────────────────────────
// 최상위 정의: 줄 처음(들여쓰기 없음)의 function, async function, const, let, var, class.
const DEF_RE = /^(?:async\s+)?function\*?\s*([A-Za-z_$][\w$]*)\s*\(|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b|^class\s+([A-Za-z_$][\w$]*)/gm;
export function topDefs(js) {
  const out = new Map();
  for (const m of js.matchAll(DEF_RE)) { const n = m[1] || m[2] || m[3]; out.set(n, (out.get(n) || 0) + 1); }
  return out;
}
// 이름을 찾을 글: 주석과 따옴표 문자열('function' 은 가드 판정에 쓰므로 남긴다)을 지우고, 객체 글자 키(`{ name:`, `, name:`)도 지운다. 템플릿 글(`...${식}`)은 남긴다(식 안은 진짜 참조다).
export function codeOnly(js) {
  return js
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, (q) => (q.slice(1, -1) === 'function' ? "'function'" : '""'))
    .replace(/(^|[^:\\"`\w$])\/\/[^\n]*/g, '$1')
    .replace(/([{,]\s*)[A-Za-z_$][\w$]*\s*:(?!:)/g, '$1');
}
export const guardRe = (n) => new RegExp('typeof\\s+' + n.replace(/\$/g, '\\$') + '\\s*[!=]==?\\s*[\'"]function[\'"]');
// 글 위치가 든 최상위 정의 이름(줄 처음의 function X(, window.X =, const/let X). 없으면 ''.
const TOP_AT_RE = /\n(?:async\s+)?function\*?\s*([A-Za-z_$][\w$]*)\s*\(|\nwindow\.([A-Za-z_$][\w$]*)\s*=|\n(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b/g;
export function topAt(text, at) {
  let name = '';
  TOP_AT_RE.lastIndex = 0;
  for (const m of text.matchAll(TOP_AT_RE)) { if (m.index > at) break; name = m[1] ? m[1] : m[2] ? 'window.' + m[2] : m[3]; }
  return name;
}
// 다른 파일 이름을 가드 없이 쓰는 곳. js = { 파일: 글 }, opts.dead = { core 함수 이름: 까닭 }(함수 글 전체를 뺀다), opts.local = { 파일: { 이름: 까닭 } },
// opts.mention = DEAD_MENTION. 돌려주는 것: { hits: [글], used: Set(쓴 예외 열쇠) }
export function crossRefScan(js, opts = {}, extractFunction) {
  const files = Object.keys(js);
  const defs = Object.fromEntries(files.map((f) => [f, topDefs(js[f])]));
  const text = {};
  for (const f of files) {
    let t = js[f];
    if (f === 'core') for (const fn of Object.keys(opts.dead || {})) t = t.replace(extractFunction(t, fn), '');
    text[f] = codeOnly(t);
  }
  const hits = [], used = new Set();
  for (const f of files) {
    const ok = allowedWith(f);
    for (const o of files) {
      if (ok.includes(o) || o === f) continue;
      for (const n of defs[o].keys()) {
        if (ok.some((x) => defs[x] && defs[x].has(n))) continue;   // 읽는 파일에도 같은 이름이 있으면(bind 같은 창별 정의) 넘긴다
        if (opts.local && opts.local[f] && opts.local[f][n]) continue;
        const re = new RegExp('(?<![\\w$.])' + n.replace(/\$/g, '\\$') + '(?![\\w$])', 'g');
        for (const m of text[f].matchAll(re)) {
          const ls = text[f].lastIndexOf('\n', m.index) + 1, le = text[f].indexOf('\n', m.index);
          const line = text[f].slice(ls, le < 0 ? undefined : le);
          if (guardRe(n).test(line)) continue;
          const key = f + ':' + topAt(text[f], m.index);
          const ex = (opts.mention || {})[key];
          if (ex && ex[0].includes(n)) { used.add(key + '>' + n); continue; }
          hits.push(`${o} 의 ${n} 이 ${f}.js 에 가드 없이 나온다(${key}): ${line.trim().slice(0, 120)}`);
        }
      }
    }
  }
  return { hits, used };
}
