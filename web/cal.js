'use strict';
//  web/cal.js: 달력, 일자 패널, 검색(메인 창과 열람 프레임이 읽는다, docs/WEB-SPLIT.md 단계 C, D). 열람 프레임에서만 쓰는 것도 여기 둔다. core.js, base.js 다음에 읽는다.
//  여기 코드는 이 파일을 읽는 모든 창이 함께 읽는 파일의 이름만 바로 부른다. 그 밖의 이름은 typeof 가드로 부른다(tests/web-split.test.mjs (7)).

/*  메모 링크(2026-11-02 사용자). 메모 속 http, https 주소를 누르면 기본 브라우저로 연다(클라우디움 공유 주소 등).
 *  ★ 주소 밖 글자는 esc 로 이스케이프한다. 주소 끝의 문장부호와 닫는 괄호는 주소에서 뺀다.
 *  ★ href 는 '#' 이고 진짜 주소는 data-url 에 둔다. 웹뷰 안에서 바로 이동하지 않게 하고, 여는 길은 openMemoLink 하나다. */
const MEMO_URL_RE = /\bhttps?:\/\/[^\s<>"']+/g;
function linkifyHtml(text){
  const s = String(text ?? '');
  let out = '', last = 0;
  for(const m of s.matchAll(MEMO_URL_RE)){
    let url = m[0];
    while(/[.,;:!?)\]}>]$/.test(url)) url = url.slice(0, -1);
    if(url.length < 10) continue;
    out += esc(s.slice(last, m.index)) + '<a class="memo-link" href="#" data-url="' + esc(url) + '" title="' + esc(url) + '">' + esc(url) + '</a>';
    last = m.index + url.length;
  }
  return out + esc(s.slice(last));
}
//  오늘 표시 맞추기(docs/DAY-ROLLOVER-FABLE.md). 칸을 다시 그리지 않고 표시만 옮긴다.
//  대상은 원래 오늘 표시가 붙는 칸뿐이다. 주간 몸통 칸(wr-c, pc-wday)은 머리에만 표시가 있어 뺀다. 주 고르기 달력(cal-pkc)은 열 때 그린다.
//  calCellCls 에 today 를 넘기는 칸을 더하면 여기도 고친다(tests/today-mark.test.mjs 시험 1 이 기존 달력의 어긋남을 잡는다).
const DAY_CELLS = '.cal-c.cell:not(.wr-c)[data-date], .cal-c.pc-day[data-date], .cal-c.pc-whday[data-hdate], .cal-c.at-day[data-date]';
function dayMark(){
  const t = todayYmd();
  document.querySelectorAll(DAY_CELLS).forEach(el => {
    const ds = el.dataset.date || el.dataset.hdate, on = ds === t;
    if(el.classList.contains('today') === on) return;             // 이미 맞다
    //  이름에 쓸 글을 클래스보다 먼저 구한다. 여기서 던지면 클래스도 그대로라 다음 번에 이 칸을 다시 맞춘다
    //  (클래스를 먼저 바꾸면 다음 번은 "이미 맞다" 로 건너뛰어 색과 이름이 어긋난 채 남는다)
    const a = el.getAttribute('aria-label');
    const from = a ? calAria(ds, on ? '' : ds) : '', to = a ? calAria(ds, on ? ds : '') : '';
    el.classList.toggle('today', on);
    //  읽어 주는 이름은 날짜 부분만 바꿔 끼운다. 뒤에 붙은 글(기록 n건, 보고함)은 그대로. 앞부분이 다르면 건드리지 않는다
    if(a && a.startsWith(from)) el.setAttribute('aria-label', to + a.slice(from.length));
  });
}
let dayTimer = 0;
function dayArm(){
  clearTimeout(dayTimer);
  const n = new Date(), next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
  dayTimer = setTimeout(dayTick, Math.max(1000, next - n + 1000));   // 다음 자정 + 1초, 하한 1초(타이머가 몇 ms 일찍 떠도 같은 날을 되풀이하지 않게)
}
function daySync(){ try{ dayMark(); }catch(e){ try{ console.warn('[day]', e); }catch(_){} } }
function dayTick(){ dayArm(); daySync(); dayRemCheck(); try{ lvDayCheck(); }catch(_){} }          // 예약이 먼저다. 표시가 실패해도 다음 자정은 산다
function dayInstall(){
  if(SUBWIN) return;                                              // 메인 창, 브라우저, 열람 프레임만
  const back = () => { if(document.visibilityState !== 'hidden'){ dayArm(); daySync(); dayRemCheck(); try{ lvDayCheck(); }catch(_){} } };   // 휴가 구획의 해(LEAVE-CALC)
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
  window.addEventListener('pageshow', back);
  window.addEventListener('pagehide', () => { clearTimeout(dayTimer); dayTimer = 0; });
  dayArm();
}
function dayRemCheck(){
  try{ if(HOST && !PEER && !SUBWIN && dayRemSent && dayRemSent !== todayYmd()) pushReminders(); }
  catch(e){ try{ console.warn('[day] reminders', e); }catch(_){} }
}
/* ---- /알림 끊김 고침 ---- */
const uid = p => (p||'x') + '-' + (crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,10));
const nowIso = () => new Date().toISOString();
const fmtDateK = s => { const d = parseYmd(s);
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 (${CAL_DOW[d.getDay()]})`; };
const fmtShort = s => { const d = parseYmd(s); return `${d.getMonth()+1}/${d.getDate()}`; };
function addMonths(s, n){ // 해당 일이 없는 달(예: 31→2월)은 null(건너뜀)
  const d = parseYmd(s), day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth()+n, 1);
  const last = new Date(t.getFullYear(), t.getMonth()+1, 0).getDate();
  if(day > last) return null;
  return ymd(new Date(t.getFullYear(), t.getMonth(), day));
}
const intersects = (s1,e1,s2,e2) => s1 <= e2 && s2 <= e1;   // 'YYYY-MM-DD' 사전순 비교 유효
const maxStr = (a,b) => a > b ? a : b;
function normRecur(r){
  if(!r || (r.freq !== 'weekly' && r.freq !== 'monthly')) return null;
  const iv = parseInt(r.interval, 10);
  const cn = parseInt(r.count, 10);
  return { freq:r.freq, interval:(iv>=1?iv:1),
    until:(/^\d{4}-\d{2}-\d{2}$/.test(r.until||'') ? r.until : ''),
    count:(cn>0?cn:0) };
}
const MAX_OCC = 500;
// 한 entry를 [fromYmd,toYmd] 창 안의 구체 발생(occurrence)들로 전개. state에 저장하지 않는 경량 객체 반환.
function expandOccurrences(e, fromYmd, toYmd){
  const span = (e.endDate && e.endDate > e.date) ? diffDays(e.date, e.endDate) : 0;
  const out = [];
  const emit = (os) => {
    const oe = span ? addDays(os, span) : os;
    if(!intersects(os, oe, fromYmd, toYmd)) return;
    if((e.recurExcept||[]).includes(os)) return;
    out.push({ ...e, _occStart:os, _occEnd:oe, _seriesId:e.id });
  };
  if(!e.recur || !e.recur.freq){ emit(e.date); return out; }
  const r = e.recur, iv = Math.max(1, r.interval||1);
  if(r.freq === 'weekly'){
    let k0 = Math.max(0, Math.floor((diffDays(e.date, fromYmd) - span) / (7*iv)) - 1);
    for(let k=k0; out.length < MAX_OCC; k++){
      if(r.count && k >= r.count) break;
      const os = addDays(e.date, 7*iv*k);
      if(r.until && os > r.until) break;
      if(os > toYmd) break;
      if(k >= 0) emit(os);
    }
  } else {
    for(let k=0; out.length < MAX_OCC; k++){
      if(r.count && k >= r.count) break;
      const os = addMonths(e.date, iv*k);
      if(os === null) continue;
      if(r.until && os > r.until) break;
      if(os > toYmd) break;
      emit(os);
    }
  }
  return out;
}
function recurLabel(e){
  if(!e.recur) return '';
  const r = e.recur, d = parseYmd(e.date);
  const head = r.freq === 'weekly'
    ? `${r.interval>1 ? r.interval+'주마다 ' : '매주 '}${CAL_DOW[d.getDay()]}요일`
    : `${r.interval>1 ? r.interval+'개월마다 ' : '매월 '}${d.getDate()}일`;
  const end = r.until ? `, ${fmtShort(r.until)}까지` : (r.count ? `, 총 ${r.count}회` : ', 계속');
  return head + end;
}
function tint(hex, a){ // hex → 옅은 배경색
  const m = /^#?([0-9a-f]{6})$/i.exec(hex||''); if(!m) return 'rgba(138,147,166,.13)';
  const n = parseInt(m[1],16);
  return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${a==null?0.13:a})`;
}
function timeLabel(e){ // 카드/검색용 전체 시간 표기 (종료만 있으면 '~HH:mm')
  if(e.allDay) return '종일';
  if(e.startTime && e.endTime) return e.startTime + '~' + e.endTime;
  if(e.startTime) return e.startTime;
  if(e.endTime) return '~' + e.endTime;
  return '시간 미지정';
}
function chipTime(e){ // 칩용 짧은 시간 표기 (없으면 빈 문자열)
  if(e.allDay) return '';
  return e.startTime || (e.endTime ? '~' + e.endTime : '');
}
// 그리드 시간 칩용 시각 — 상세 패널과 동일 'HH:mm'(예 09:00·14:30)로 통일
function chipTimeShort(e){
  if(e.allDay) return '';
  const m = /^(\d{1,2}):(\d{2})$/.exec(e.startTime || '');
  if(m) return (+m[1]) + ':' + m[2];   // 칩은 좁은 셀 우선 — 선행 0 제거(9:00)
  return e.endTime ? '~' + e.endTime : '';
}

/* ---------- 데이터 저장소 ---------- */
const LS_KEY = 'taskCalendar.v1';
//  열람 창이 받은 **원본** 데이터. save() 가 여기로 되돌린다 — 아래 peerRevert 참조.
let __peerPristine = null;
let __peerReverting = false;
/*  C4.1 — 열람 창에 얹은 **내 일정 겹**의 on/off.
 *  ★ 열람 창 **안에서만** 도는 상태다 — 부모와 통신하지 않는다(문을 늘리지 않는다).
 *  ★ 저장은 localStorage 다. 열람 창은 부모와 **같은 출처**라(같은 파일을 iframe 으로 띄운다)
 *    저장소가 그대로 이어진다 — 다음에 열어도 유지된다. ★ 그래서 같은 키를 쓰면 **부모 값을 덮는다** —
 *    열람 창의 「월 보기 밀도」가 내 키(tc_calDensity)가 아니라 tc_peerDensity 에 따로 있는 이유다(calDensityKey).
 *  ★ 기본은 켬('1'). 겹쳐 보려고 여는 기능이라 꺼진 채로 시작하면 아무 일도 안 일어난 것처럼 보인다.
 *  ★ __peerOverlay 는 let 이다 — hpost() 앞의 __peerToldAt 이 TDZ 로 부팅을 끊었던 것과 같은
 *    자리이므로(2026-09-03), 선언을 쓰는 곳(passFilter)보다 **위에** 둔다. */
let __peerOverlay = true;
let __peerMineCats = [];   // 열람 창: 내 과제 목록(주간 과제별 줄, renderWeekRows). 메인 창이 겹과 함께 보낸다
//  열람 대상의 이름(배너·상세 패널 머리말) — __bootMeta 는 파일 아래쪽 let 이라 렌더가 먼저 돌면 TDZ 다. 그래서 여기에 따로 둔다.
let __peerWho = '';
function peerOverlayOn(){ try{ return localStorage.getItem('tc_peerOverlay') !== '0'; }catch(_){ return true; } }
//  data-peer-overlay 는 CSS 가 즉시 반응하는 스위치이고, renderAll() 은 격자의 「+N」 계산을
//  다시 시키기 위한 것이다(감추기만 하면 넘침 개수가 겹을 센 채로 남는다).
function setPeerOverlay(v){
  __peerOverlay = !!v;
  try{ localStorage.setItem('tc_peerOverlay', __peerOverlay ? '1' : '0'); }catch(_){}
  syncPeerOverlayAttr();
  renderAll();
}
function syncPeerOverlayAttr(){
  try{
    if(__peerOverlay) document.body.dataset.peerOverlay = '1';
    else delete document.body.dataset.peerOverlay;
  }catch(_){}
  syncPeerOverlayToggle();
}
//  O6 — 범례의 「내 일정」 칩(#peerOverlayToggle)은 **__peerOverlay 에서만** 모양을 받는다.
//    클릭·프로그램 호출(setPeerOverlay)·저장값 읽기(__applyState) 어느 길도 이 함수를 지난다 —
//    예전 체크박스는 프로그램 호출이 checked 를 안 고쳐 「겹은 켜졌는데 체크는 꺼진」 화면이 나왔다(2026-10-01 캡처).
function syncPeerOverlayToggle(){
  try{
    const t = document.getElementById('peerOverlayToggle');
    if(!t) return;
    t.setAttribute('aria-pressed', __peerOverlay ? 'true' : 'false');
    t.classList.toggle('on', !!__peerOverlay);
  }catch(_){}
}
//  O1 — 열람 띠의 범례 칩 두 개. 이름은 남의 DB 문자열이라 esc() 한다. 견본 색은 데이터가 온 뒤 paintPeerLegend 가 칠한다.
function peerLegendHtml(who){
  const nm = who || '상대';
  const on = !!__peerOverlay;
  return '<span class="peer-legend" role="group" aria-label="보이는 일정">'
    + `<span class="pl-chip pl-peer"><span class="pl-sw pl-sw-peer" aria-hidden="true"><b></b><b></b><b></b></span>${esc(nm)}</span>`
    + `<button type="button" class="pl-chip pl-mine${on ? ' on' : ''}" id="peerOverlayToggle" aria-pressed="${on ? 'true' : 'false'}" aria-label="내 일정 겹쳐보기" title="내 일정 겹쳐보기(누르면 켜고 끕니다)"><span class="pl-sw pl-sw-mine" aria-hidden="true"></span>내 일정</button>`
    + '</span>';
}
//  그 사람 견본 = 그 사람 과제 색 막대 세 개(과제가 적으면 되풀이 · 없으면 중립색). validColor 를 지나므로 style 주입이 없다.
function peerSwatchBars(){
  const cols = ((state && state.categories) || []).map(c => validColor(c && c.color));
  if(!cols.length) cols.push(validColor(''));
  return [0, 1, 2].map(i => `<b style="background:${cols[i % cols.length]}"></b>`).join('');
}
function paintPeerLegend(){
  try{ const sw = document.querySelector('#peerBanner .pl-sw-peer'); if(sw) sw.innerHTML = peerSwatchBars(); }catch(_){}
  paintPeerTabs();
}
/*  K9(docs/PEER-PICKER.md) — 열람 창에서 사람을 바꿀 때 **지금 보던 달**을 잇는다.
 *  ★ 보기 방식(tc_peerLayout)·밀도(tc_peerDensity)·겹(tc_peerOverlay)은 이미 localStorage 라 새 프레임이 저절로 읽는다.
 *    달(view)만 프레임 안의 let 이라 프레임을 새로 만들면 오늘 달로 돌아간다 — 그래서 이 둘이 있다.
 *  ★ 새 문을 열지 않는다: 부모는 바꾸기 직전 옛 프레임의 peerViewNow() 를 **읽기만** 하고(같은 출처 · 최상위 함수),
 *    새 프레임에는 원래 쓰던 주입(__applyState)의 meta 에 실어 보낸다(meta.view). 프레임 → 호스트 방향(hpost)은 그대로 봉인이다.
 *  ★ 값은 믿지 않는다 — 형식이 이상하면 아무것도 바꾸지 않는다(오늘 달 그대로). */
function peerViewNow(){
  if(!PEER) return null;
  return { y:view.y, m:view.m, sel:String(selectedDate || '') };
}
function peerApplyCarry(v){
  if(!PEER || !v || typeof v !== 'object') return false;
  const y = Number(v.y), m = Number(v.m);
  if(!Number.isInteger(y) || y < 1900 || y > 2200 || !Number.isInteger(m) || m < 0 || m > 11) return false;
  view = { y, m };
  const sel = String(v.sel || '');
  //  고른 날은 **그 달 안일 때만** 잇는다 — 다른 달의 날이 남으면 격자는 이 달인데 상세는 딴 날을 말한다.
  if(/^\d{4}-\d{2}-\d{2}$/.test(sel) && Number(sel.slice(0, 4)) === y && Number(sel.slice(5, 7)) === m + 1) selectedDate = sel;
  else selectedDate = y + '-' + String(m + 1).padStart(2, '0') + '-01';
  return true;
}
/*  WINDOW-UI §4 — 열람 창(부모, PEERWIN)이 **내 일정 겹만** 새로 넣는다(겹을 다시 켰을 때, 창이 앞으로 왔을 때).
 *  ★ __applyState 를 다시 부르지 않는 이유: 그건 과제 필터와 고른 날을 처음으로 돌린다. 여기서는 겹(_mine)만 갈아 끼운다.
 *  ★ 원본(__peerPristine)도 같이 고친다. save() 의 되돌리기(peerRevert)가 옛 겹으로 돌아가지 않게. 같으면 다시 그리지 않는다.
 *  ★ _mine 표시가 있는 것만 받는다. 그 사람의 기록 자리는 여기로 건드릴 수 없다. */
window.__peerSetMine = function(json, catsJson){
  if(!PEER || __peerPristine == null) return false;
  let mine, base;
  try{ mine = JSON.parse(json); base = JSON.parse(__peerPristine); }catch(_){ return false; }
  if(!Array.isArray(mine) || !base || !Array.isArray(base.entries)) return false;
  mine = mine.filter(e => e && typeof e === 'object' && e._mine === true);
  const isMine = (e) => !!(e && e._mine);
  //  내 과제 목록(주간 과제별 줄의 내 과제 줄). 함께 오면 갈아 끼운다
  let catsChanged = false;
  if(typeof catsJson === 'string'){
    let cs = []; try{ cs = JSON.parse(catsJson); }catch(_){ cs = []; }
    cs = Array.isArray(cs) ? cs.filter(m => m && typeof m.key === 'string' && m.key).map(m => ({ key: m.key, name: String(m.name || ''), color: String(m.color || '') })) : [];
    if(JSON.stringify(cs) !== JSON.stringify(__peerMineCats)){ __peerMineCats = cs; catsChanged = true; }
  }
  if(JSON.stringify(base.entries.filter(isMine)) === JSON.stringify(mine)){ if(catsChanged) renderAll(); return true; }   // 겹은 그대로다
  base.entries = base.entries.filter(e => !isMine(e)).concat(mine);
  __peerPristine = JSON.stringify(base);
  state.entries = state.entries.filter(e => !isMine(e)).concat(JSON.parse(JSON.stringify(mine)));
  renderAll();
  return true;
};
/*  docs/PEER-SIDE-BY-SIDE.md — 열람 창의 「보기 방식」 [겹쳐 보기 | 나란히 보기].
 *  ★ __peerLayout 도 **여기서** 선언한다 — 렌더(renderGrid·passFilter·openSheetIfNarrow)가 읽는 let 이라
 *    파일 아래쪽에 두면 열람 창 부팅이 먼저 렌더를 돌려 TDZ 로 끊긴다(__peerToldAt 2026-09-03 · 자동 전송 목록 2026-10-01 과 같은 자리).
 *  ★ 저장 키는 tc_peerLayout(열람 창 전용) — 내 화면에는 이 모드가 없다(S1 · 범위 밖). 값이 이상하면 'overlay'.
 *  ★ 겹 토글(tc_peerOverlay)과는 **따로** 기억한다(S9) — 나란히 보기에서는 오른쪽 달력이 곧 내 일정이라 겹 토글이 뜻이 없다.
 *    그래서 나란히 보기 동안 __peerOverlay 는 건드리지 않고, 겹쳐 보기로 돌아오면 원래 값 그대로 그린다. */
let __peerLayout = 'overlay';
let __peerScrollLock = false;   // S4 — 두 격자 스크롤 잇기의 되먹임 막이(peerScrollLink). 같은 TDZ 이유로 여기 둔다
function peerLayoutRead(){
  try{ return localStorage.getItem('tc_peerLayout') === 'side' ? 'side' : 'overlay'; }catch(_){ return 'overlay'; }
}
function peerSide(){ return PEER && __peerLayout === 'side'; }
//  내 겹이 「보이는」 상태 — 겹쳐 보기에서 겹을 켰거나, 나란히 보기(오른쪽 달력 · 상세 시트 두 묶음, S7).
function peerMineShown(){ return PEER && (__peerOverlay || __peerLayout === 'side'); }
function setPeerLayout(v){
  __peerLayout = (v === 'side') ? 'side' : 'overlay';
  try{ localStorage.setItem('tc_peerLayout', __peerLayout); }catch(_){}
  //  S5 — 모드가 바뀌면 상세 시트는 접힌 채로 시작한다(나란히 보기의 시트 · 좁은 폭 시트 모두).
  try{ closeSheet(); }catch(_){}
  syncPeerLayoutAttr();
  renderAll();
}
//  data-peer-layout 은 CSS 스위치(두 달력 · 접힌 상세 패널 · 겹 토글 칩 감춤)이고, 버튼 모양(aria-pressed)은 상태에서만 받는다(O6 와 같은 규칙).
function syncPeerLayoutAttr(){
  try{
    if(PEER && __peerLayout === 'side') document.body.dataset.peerLayout = 'side';
    else delete document.body.dataset.peerLayout;
    document.querySelectorAll('#peerBanner .peer-layout [data-layout]').forEach(b => {
      const on = b.dataset.layout === __peerLayout;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('active', on);
    });
  }catch(_){}
}
//  S1 — 분할 버튼. 앱의 값 고르기 관례(.seg/.seg-b · aria-pressed)를 그대로 쓴다(새 컴포넌트를 만들지 않는다). 문구는 상수뿐이다.
function peerLayoutHtml(){
  const cur = __peerLayout;
  const opts = [['overlay', '겹쳐 보기'], ['side', '나란히 보기']];
  return '<span class="seg seg-auto peer-layout" role="group" aria-label="보기 방식(이 창에만 적용)">'
    + opts.map(([v, t]) => `<button type="button" class="seg-b${cur === v ? ' active' : ''}" data-layout="${v}" aria-pressed="${cur === v ? 'true' : 'false'}">${t}</button>`).join('')
    + '</span>';
}
//  S2 — 두 달력 위의 이름 탭. 왼쪽 = 그 사람(과제 색 견본) · 오른쪽 = 내 일정(--mine-* 견본). 이름은 남의 DB 문자열이라 esc().
function paintPeerTabs(){
  if(!PEER) return;
  try{
    const a = document.getElementById('calTabPeer');
    if(a) a.innerHTML = `<span class="pl-sw pl-sw-peer" aria-hidden="true">${peerSwatchBars()}</span><span class="cal-tab-t">${esc((__peerWho || '상대') + ' 님')}</span>`;
    const b = document.getElementById('calTabMine');
    if(b) b.innerHTML = '<span class="pl-sw pl-sw-peer" aria-hidden="true"><b class="m"></b></span><span class="cal-tab-t">내 일정</span>';
  }catch(_){}
}
//  (없앤 것) (날짜×과제) 작성 중 시간(옛 state 의 taskHours 키, 구조 22). 0.24.0 까지 보고서 창 일간 작성의 시간 칸이었고 입력 화면이 없어졌다.
//    보고한 과제별 시간은 근태 일간보고의 줄(cal_report_hours, 호스트 reportDailyList detail)에 있다.
//  (없앤 것) 가져오기 병합이 쓰던 시간과 근태 병합기(현재 값이 이기고 없는 것만 채움). 2026-10-07 병합 제거(XML-MERGE-REMOVAL).
//  (없앤 것) migrateLocalStores() — localStorage(구버전 저장소) → state/XML **자동 1회 이관**.
//
//  왜 지웠나(2026-09-01, 사용자 결정):
//    · 이관은 사용자당 1회, 전체로도 몇 주면 끝나는 일인데 **부팅 경로에 심으면 영원히 남는다.**
//      실제로 이 함수는 스스로 `TODO(제거예정)` 을 달고도 계속 살아 있었다 — 지울 조건을
//      아무도 판정하지 않았기 때문이다.
//    · 부팅의 계약을 망가뜨린다 — "읽는다" 가 때때로 **대량 쓰기**가 된다. 사용자가 아무것도
//      선택하지 않은 순간에, 조용히.
//    · 다른 계층에 방어 부채를 만들었다 — CalendarDb 가 lsMigrated 를 하드코딩 true 로 막고 있었다
//      있었다. 안 그러면 DB 모드에서 localStorage 좀비가 **DB 로 들어가고**, 시간과 근태 병합기가
//      무효 근태 코드를 정규화해 '미기록→정근' 사고가 되살아났다.
//    · 같은 판단의 선례가 둘 더 있다 — 감사 트리거 폐기(설계 §7.5)와 조회 캐시 제거(ADR-18).
//
//  대신 무엇을 했나: **명시적 XML 가져오기**(사용자가 파일을 고르고 교체를 누른다). 2026-10-07 병합 제거(XML-MERGE-REMOVAL).
//  그 가져오기도 2026-11-26 에 지웠다(XML 내보내기를 지운 뒤라 옮길 통로가 필요 없다, docs/FEEDBACK-1126.md F4).

//  ★★ 열람 창은 **빈 상태로 시작한다.** load() 는 localStorage 의 taskCalendar.v1 을 읽는데,
//    그건 XML 시절의 **내** 캘린더다. 열람 프레임은 같은 origin 이라 그 키를 그대로 본다.
//    실측(2026-09-03): 옛 키를 심어 두고 주입이 오지 않는 열람 프레임을 띄웠더니
//    「○○ 님의 일정 · 읽기 전용」 창에 **내 일정 2건이 그려졌고** 내 설정까지 실려 있었다.
//    스켈레톤은 4초 뒤 스스로 걷히므로 조회가 늦거나 실패하면 그대로 드러난다.
//    v0.17.1 에서 올라온 89대에는 그 키가 남아 있다 — 실제로 일어날 수 있는 일이다.
//    남의 일정을 보러 연 창에 내 것이 뜨면 그건 **오귀속**이고, 보는 사람은 그걸 그 사람 것으로 읽는다.
//    → 열람 창의 데이터는 부모가 __applyState 로 넣어 주는 것 **하나뿐**이어야 한다.
//  ★ defaultState() 가 아니라 **빈** 상태다. defaultState 는 첫 실행용 **샘플 시드**를 담고 있어서
//    (「[샘플 일정] 프로젝트 회의」 등) 그걸 쓰면 남의 이름이 붙은 창에 있지도 않은 일정이 뜬다.
//    내 것이 새는 것보다는 낫지만 그것도 거짓이다 — 보는 사람은 그 사람 일정으로 읽는다.
//    조회가 늦거나 실패하면 **비어 있는 것**이 정직한 상태다(부팅 스켈레톤이 그 사이를 덮는다).
//    빈 상태도 buildStateFrom 으로 만든다 — 모양이 갈라질 자리를 만들지 않는다(계약 G).
//  ★★ **위젯(HOST)도 빈 상태로 시작한다** — 열람 창만의 문제가 아니었다.
//    위젯의 데이터 출처는 DB 주입 하나뿐이다(계약 출처①). 그런데 씨앗은 load() 였고,
//    load() 는 로컬 저장소가 비면 defaultState() 의 **샘플 시드**를 준다.
//    실측(2026-09-03, DB 포트를 막고 부팅): 오류 상자는 제대로 떴는데 그 아래 달력에
//    「[샘플 일정] 프로젝트 회의」 3건이 그려졌다. 읽기에 실패한 사람에게 **없는 일정**을
//    보여 주는 것이다 — 배너를 안 읽으면 그게 자기 일정인 줄 안다.
//    ★ 조회가 실패하면 **비어 있는 것**이 정직한 상태다. 부팅 스켈레톤이 그 사이를 덮고,
//      실패하면 #dsError 상자가 사실을 말하며 자동 재시도한다.
//    ★ 브라우저(비-HOST)는 그대로 둔다 — 거기서는 localStorage 가 **진짜 출처**이고,
//      첫 방문 샘플 시드도 데모로서 의미가 있다.
//  ★ 기본 과제(docs/DEFAULT-TASKS.md §2), "내 캘린더에는 이름이 정확히 '휴가' 인 개인 과제와 '기타' 인 개인 과제가 늘 있다.
//    모든 일정과 할 일은 실재하는 과제를 가리킨다." 회사 주간보고 과제투입시간에 [휴가], [기타] 가 늘 들어가서다.
//    - 앱이 **이름으로** 알아본다. DB 는 기본 과제인지 모른다(스키마 변경 없음, 숨김 플래그도 없다).
//    - 공식 과제(DB 연결)는 이름이 같아도 기본 과제가 아니다. 같은 이름의 개인 과제가 둘이면 목록에서 앞의 것이다.
//    - '과제 없음'(categoryId null) 상태는 내 데이터에 없다. 새 기록의 기본값이 기타고, 비면 데이터 함수가 기타로 채운다.
//    ★ 이 묶음은 `let state = …load()` **앞에** 둔다. 첫 load() 가 여기를 부르는데 아래쪽 const(isOfficialCat 등)는
//      그 순간 아직 TDZ 다. 그래서 공식 판정도 isOfficialCat 과 같은 식(source === 'db')을 여기서 직접 쓴다.
//    색은 팔레트 값이다(편집 폼에서 견본이 선택된 채 보이게): 휴가 = 초록, 기타 = 회색.
const DEFAULT_TASKS = [ { name: '휴가', color: '#2e9e6b' }, { name: '기타', color: '#5b6b7d' } ];
const DEFAULT_TASK_NAMES = DEFAULT_TASKS.map(d => d.name);
function defaultTaskOf(name, s){
  const cats = ((s || state) && (s || state).categories) || [];
  return cats.find(c => c && c.source !== 'db' && catNameKey(c) === name) || null;
}
//  기타 과제 id, 과제가 빈 기록의 마지막 방어선(addEntry 등)과 가져오기 정리가 쓴다. 없으면 null(열람 창 등).
function gitaTaskId(s){ const c = defaultTaskOf('기타', s); return c ? c.id : null; }
//  보장 함수, 없으면 만들어 목록 맨 뒤에 붙이고, 있으면 아무것도 하지 않는다. **save() 를 부르지 않는다**(돌려준 값으로 부른 쪽이 정한다).
//  돌려주는 값 = 바꿨나(새로 만들었거나 이름의 앞뒤 공백을 지웠다. true 면 저장할 차이가 생겼다).
function ensureDefaultTasks(s){
  s = s || state;
  if(!s) return false;
  if(!Array.isArray(s.categories)) s.categories = [];
  let changed = false;
  for(const d of DEFAULT_TASKS){
    const cur = defaultTaskOf(d.name, s);
    if(cur){ if(cur.name !== d.name){ cur.name = d.name; changed = true; } continue; }
    s.categories.push({ id: uid('c'), name: d.name, color: d.color, desc: '', createdAt: nowIso() });
    changed = true;
  }
  //  기본 과제는 맨 아래 고정이라(CATEGORY-GROUPS §1) 보장과 함께 묶음 순서도 맞춘다. 부르는 곳(load, 부팅 주입, 가져오기, 초기화)이 같다.
  const moved = catGroupNormalize(s);
  return changed || moved;
}
/* ---------- 과제 묶음 순서(docs/CATEGORY-GROUPS.md) ----------
   state.categories 의 순서 규칙: 공식(DB 과제) → 일반 → 휴가 → 기타. 묶음 안 순서는 사용자가 정한 배열 순서 그대로다.
   ★ 묶음 번호는 과제 하나만 보고 정한다(다른 줄과 상관없음): 0 공식, 1 일반, 2 휴가, 3 기타.
     이름이 휴가, 기타인 개인 과제가 둘 이상인 옛 데이터도 이름 묶음(2, 3)에 모인다. 묶음 안 순서를 지키므로 앞의 것(기본 과제,
     defaultTaskOf)이 늘 앞이다. 그래서 몇 번을 돌려도 같은 결과다(기본 과제가 바뀌며 순서가 오가는 일이 없다).
   ★ 배포 SQL 의 판 데이터 단계(db/deploy/data/*-category-groups.sql)가 같은 규칙으로 cal_category.sort_order 를 다시 매긴다.
   ★ 이 묶음도 `let state = …load()` 앞이다(load 가 ensureDefaultTasks 를 거쳐 부른다). 공식 판정은 isOfficialCat 과 같은 식. */
function catGroupRank(c){
  if(c && c.source === 'db') return 0;
  const k = DEFAULT_TASK_NAMES.indexOf(catNameKey(c));
  return k < 0 ? 1 : 2 + k;
}
//  안정 분할: 묶음 번호 순, 같은 묶음은 원래 자리 순. 배열은 제자리에서 바꾼다(다른 곳이 쥔 참조가 낡지 않게).
//  저장하지 않는다. 돌려주는 값 = 순서가 바뀌었나(true 면 부르는 쪽이 저장할 차이가 생겼다).
function catGroupNormalize(s){
  s = s || state;
  const a = s && s.categories;
  if(!Array.isArray(a) || a.length < 2) return false;
  const sorted = a.map((c, i) => [catGroupRank(c), i, c]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
  if(sorted.every((c, i) => c === a[i])) return false;
  a.splice(0, a.length, ...sorted);
  return true;
}
let state = (HOST || PEER) ? buildStateFrom({ categories: [], entries: [] }) : load();

function defaultState(){
  const t = new Date(); const d0 = ymd(t);
  const d2 = ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate()+2));
  const c1 = uid('c'), c2 = uid('c');
  const s = {
    categories: [
      {id:c1, name:'[샘플] 프로젝트 A', color:'#3e5be0', desc:'초기 설치 예시 과제입니다. 자유롭게 수정하거나 삭제하세요.', createdAt:nowIso()},
      {id:c2, name:'[샘플] 운영 업무', color:'#2e9e6b', desc:'초기 설치 예시 과제입니다. 자유롭게 수정하거나 삭제하세요.', createdAt:nowIso()},
    ],
    entries: [
      {id:uid('e'), date:d0, title:'[샘플 일정] 프로젝트 회의', categoryId:c1, allDay:false,
       startTime:'10:00', endTime:'11:30', memo:'초기 설치 예시 데이터입니다. 자유롭게 수정하거나 삭제하세요.',
       createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('e'), date:d0, title:'[샘플 일정] 종일 일정', categoryId:c2, allDay:true,
       startTime:'', endTime:'', memo:'초기 설치 예시 데이터입니다. 자유롭게 수정하거나 삭제하세요.', createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('e'), date:d2, title:'[샘플 일정] 보고서 제출', categoryId:c1, allDay:false,
       startTime:'17:00', endTime:'', memo:'초기 설치 예시 데이터입니다. 자유롭게 수정하거나 삭제하세요.', createdAt:nowIso(), updatedAt:nowIso()},
    ],
    todos: [
      {id:uid('t'), text:'[샘플 할 일] 중요 항목 확인', done:false, categoryId:c1, due:ymd(new Date(t.getFullYear(),t.getMonth(),t.getDate()-2)), prio:'high',   note:'예시 데이터이며 삭제해도 됩니다.', createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('t'), text:'[샘플 할 일] 오늘 할 일',    done:false, categoryId:c1, due:d0,  prio:'normal', note:'예시 데이터이며 삭제해도 됩니다.', createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('t'), text:'[샘플 할 일] 자료 준비',      done:false, categoryId:c2, due:d0,  prio:'normal', note:'예시 데이터이며 삭제해도 됩니다.', createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('t'), text:'[샘플 할 일] 예정된 작업',    done:false, categoryId:c1, due:d2,  prio:'normal', note:'예시 데이터이며 삭제해도 됩니다.', createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('t'), text:'[샘플 할 일] 기한 없는 작업', done:false, categoryId:c1, due:'',  prio:'normal', note:'예시 데이터이며 삭제해도 됩니다.', createdAt:nowIso(), updatedAt:nowIso()},
      {id:uid('t'), text:'[샘플 할 일] 완료된 작업',    done:true,  categoryId:c2, due:d0,  prio:'normal', completedAt:nowIso(), note:'예시 데이터이며 삭제해도 됩니다.', createdAt:nowIso(), updatedAt:nowIso()},
    ],
    reportSource: 'cal',   // 보고서 내용 출처(cal=캘린더 기록). 인메모리 전용(XML 미영속, phase2 예정)
    attendance: {},  // 날짜별 근태 — XML <attendance>로 영속
  };
  ensureDefaultTasks(s);   // 기본 과제(휴가, 기타)는 데모 첫 실행에도 있다(DEFAULT-TASKS §3)
  return s;
}
function load(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(raw){
      const s = JSON.parse(raw);
      if(s && Array.isArray(s.categories) && Array.isArray(s.entries)){
        dropLegacyGit(s);   // 옛 커밋 기록, 저장소 경로, 작성자 설정은 읽지 않는다(Git 기능 삭제)
        // 손상/외부편집 데이터 방어: 필수 텍스트 필드를 문자열로 정규화 (검색의 toLowerCase 등 보호)
        s.entries.forEach(e => { e.title = String(e.title ?? ''); e.memo = String(e.memo ?? '');
          e.startTime = String(e.startTime ?? ''); e.endTime = String(e.endTime ?? ''); e.date = String(e.date ?? '');
          e.hours = validMin(e.hours);   // 저장된 분 정수 검증(곱 안 함). 구버전/외부편집 방어
          e.location = String(e.location ?? '').slice(0,200);
          e.endDate = (typeof e.endDate==='string' && /^\d{4}-\d{2}-\d{2}$/.test(e.endDate) && e.endDate>e.date) ? e.endDate : '';
          e.recur = normRecur(e.recur);
          e.recurExcept = Array.isArray(e.recurExcept) ? e.recurExcept.filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s)) : []; });
        s.categories.forEach(c => {
          c.name = String(c.name ?? ''); c.desc = String(c.desc ?? '');
        });
        s.todos = normTodos(s.todos);   // 멀티노트 — 구버전/외부편집 데이터엔 없을 수 있음(없으면 빈 배열)
        delete s.rooms;   // 옛 개인 회의실 목록(2026-10-21 공용화로 없앴다). 남아 있어도 읽지 않는다
        dropLegacyReportPrefs(s);   // 옛 서식, 작성 중 시간, 보고 글꼴은 state 에 두지 않는다(구조 22)
        s.reportSource = 'cal';   // 내용 출처 — 인메모리 전용. 브라우저 모드는 save() 가 state 통째로 남기므로 여기서 항상 cal 로 되돌린다(buildStateFrom 과 같다 · 'net' 만 살리던 예외가 새로고침 뒤 주간 탭을 「위젯에서만」 안내로 열었다 · 2026-09-23 §3.4-C-11).
        // 근태: 구버전 저장분엔 없음(별도 localStorage였음) → 빈 맵
        s.attendance = (s.attendance && typeof s.attendance === 'object') ? s.attendance : {};
        ensureDefaultTasks(s);   // 기본 과제(휴가, 기타) 보장(DEFAULT-TASKS §3). 저장은 다음 편집이 함께 한다(읽기가 쓰기가 되지 않게)
        return s;
      }
    }
  }catch(e){
    console.warn('저장 데이터 로드 실패:', e);
    // 손상 데이터를 기본값으로 덮어쓰기 전에 백업 보존
    try{ const raw = localStorage.getItem(LS_KEY); if(raw) localStorage.setItem(LS_KEY + '.bak', raw); }catch(_){}
  }
  return defaultState();
}
//  열람 창에서 무언가가 state 를 바꿨을 때 **원본으로 되돌린다.**
//  ★ 왜 필요한가: hpost() 봉인은 DB 를 지키지만 **지역 state 는 못 지킨다.** 편집 경로들은
//    거의 다 "state 를 먼저 바꾸고 save() 를 부른다" 라서, 봉인만 있으면 화면에서는 바뀐 채로
//    남는다. 그 상태에서 토스트까지 뜨면 — 실제로 드래그&드롭이 그랬다:
//    「할 일을 9월 5일로 옮겼습니다」 — 사용자는 **남의 일정을 옮겼다고 믿는다.**
//    그건 어색함이 아니라 거짓말이다. 그래서 되돌린다.
function peerRevert(){
  if(__peerReverting) return;
  __peerReverting = true;
  try{
    if(__peerPristine){ state = buildStateFrom(JSON.parse(__peerPristine)); renderAll(); }
  }catch(_){}
  finally{ __peerReverting = false; }
  const now = Date.now();
  if(now - __peerToldAt > 1500){
    __peerToldAt = now;
    try{ toast('읽기 전용 보기여서 바꾼 것을 되돌렸습니다', 'info'); }catch(_){}
  }
}
function save(){
  //  ★★ 열람 창의 **마지막 관문**이다. 바로 아래 주석이 말하듯 편집 경로는 전부 여기로 모이므로,
  //    여기 한 곳을 잠그면 지금 있는 57개 호출부도, 앞으로 생길 것도 자동으로 덮인다.
  //    개별 가드(openQuickAdd · deleteEntry)는 **어색함을 줄이려고** 두는 것이고
  //    (폼이 열렸다 닫히는 깜빡임을 막는다), 안전을 책임지는 자리는 여기다.
  if(PEER){ peerRevert(); return; }
  //  ★ DB 모드는 파일이 아니라 DB 로 간다. 갈래를 save() 에 두는 이유:
  //    위젯·브라우저·모든 편집 경로가 여기 한 곳으로 모인다(막을 때도 보낼 때도 같은 자리).
  //  ★ 연결 잠금의 **마지막 방어**(§4) — 진입점 관문(guardEdit)을 빠져나온 경로가 있어도 여기서 보내지 않는다.
  //    부팅 스냅샷이 없으면 빈 상태로 되돌리고, 끊김·미저장이면 메모리에 남긴다(lockedSaveRefused).
  if(editLocked()){ lockedSaveRefused(); return; }   // editLocked 는 위젯(HOST)에서만 참이다 — 브라우저 저장은 그대로
  if(isDbHost()){ dbSave(); return; }
  try{ localStorage.setItem(LS_KEY, JSON.stringify(state)); }
  catch(e){ toast('저장 실패: 브라우저 저장소를 사용할 수 없습니다', 'error'); }
}
/* ---------- 옛 Git 흔적 버리기(Git, SVN 기능 삭제 2026-10-26, docs/GIT-SVN-REMOVAL.md) ----------
   커밋 기록(source 'git')은 일반 기록으로 바꾸지 않고 통째로 버린다. 다른 기록에 붙은 커밋 목록, 과제의 저장소 경로,
   작성자와 커밋 본문 설정도 읽지 않는다. 옛 localStorage(load), 옛 DB 스냅숏(buildStateFrom)이 여기를 지나고,
   ★ 함수 선언이라 끌어올려진다. 맨 위의 `let state = ... buildStateFrom(...)` 이 이보다 먼저 돈다(상수를 두지 않는 이유). */
function isLegacyGitEntry(e){ return !!e && e.source === 'git'; }
function dropLegacyGit(s){
  if(!s || typeof s !== 'object') return s;
  if(Array.isArray(s.entries)){
    s.entries = s.entries.filter(e => !isLegacyGitEntry(e));
    for(const e of s.entries){ if(e && typeof e === 'object'){ delete e.source; delete e.commits; } }
  }
  if(Array.isArray(s.categories)){
    for(const c of s.categories){ if(c && typeof c === 'object'){ delete c.gitRepo; delete c.svnRepo; delete c.usesRepo; delete c.vcs; } }
  }
  delete s.gitAuthor; delete s.svnAuthor; delete s.gitCommitBody;
  return s;
}
// 계약 G 모양의 data → state. **XML 경로와 DB 경로가 이걸 공유한다** —
//   따로 조립하면 한쪽만 고쳐져 조용히 갈라진다(그 차이는 tests/calendar-adapter.mjs 가
//   대조하는 바로 그 값이다). 기본값을 바꿀 일이 있으면 여기 한 곳만 고친다.
function buildStateFrom(data){
  dropLegacyGit(data);   // 옛 DB 스냅숏에 남은 Git 흔적은 읽지 않는다(호스트가 아직 보내도 깨지지 않게)
  //  서식, 작성 중 시간, 보고 글꼴은 state 에 없다(구조 22). 옛 호스트가 보내도 버린다.
  return {categories:data.categories, entries:data.entries, todos:data.todos||[], reportSource:'cal', attendance:data.attendance||{}};
}
//  옛 저장분(브라우저 localStorage, 옛 XML 읽은 값)에 남은 서식, 작성 중 시간, 보고 글꼴 키를 걷는다(구조 22).
function dropLegacyReportPrefs(s){
  if(!s || typeof s !== 'object') return s;
  for(const k of ['reportMarker', 'reportMarkerCustom', 'reportIndent', 'reportFormatPrefs', 'taskHours', 'reportFont']) delete s[k];
  return s;
}

let __xmlApplied = false;   // 부팅 스켈레톤 폴백이 데이터 도착 전 일찍 사라지지 않도록 가드
//  (없앤 것) window.__applyXml — 호스트가 data.xml 을 읽어 주입하던 부팅 경로.
//    이관 뒤 그 파일은 정의상 낡은 데이터라, 읽어서 화면에 그리는 것 자체가 사용자에게
//    "내 최신 편집이 사라졌다" 로 보인다. 부팅은 __applyState(DB) 하나로만 온다.
//    파싱 실패 시 원본을 지키려고 호스트에 요청하던 backupdata 명령도 함께 사라졌다.

/* ---------- DB 읽기 경로(1c) ----------
 *  호스트가 CalendarDb 로 만든 계약 G 모양의 state 를 그대로 주입한다.
 *  ★ XML 을 거치지 않는다(fromXML 은 2026-11-26 에 지웠다), DB 는 XML 이 아니고, 굳이 XML 로 만들었다 되돌리면
 *    그 변환에서만 나는 결함이 생긴다(계약 G 가 존재하는 이유다).
 *  ★ XML 경로의 이관 절차(migrateDbSubscriptions)는 **부르지 않는다** —
 *    둘 다 구버전 XML/localStorage 를 정리하는 1회성이고, 내부에서 save() 를 부른다.
 *    읽기 전용 모드에서 save() 가 도는 것 자체가 계약 위반이다. */
window.__applyState = function(json, meta){
  __xmlApplied = true;                    // 부팅 스켈레톤 가드는 출처와 무관하게 '데이터 도착'을 뜻한다
  //  ★ PEER 면 화면을 읽기 전용으로 표시한다. **데이터 안전은 이 표시에 기대지 않는다** —
  //    그건 hpost() 봉인(DB)과 save() 의 peerRevert(지역 state)가 보장한다. 여기서 하는 일은
  //    '눌러도 안 되는 것을 안 보이게' 뿐이고, 목록이 낡아도 어색함으로 끝난다.
  //  ★ 이 주석은 한때 "봉인이 이미 보장한다" 까지만 적혀 있었는데 **틀렸다.** 봉인은 DB만 지킨다.
  //    편집 경로는 state 를 먼저 바꾸고 save() 를 부르므로, 봉인만으로는 화면이 바뀐 채 남고
  //    드래그&드롭은 「옮겼습니다」 토스트까지 띄웠다(2026-09-03 감사에서 발견). 그래서
  //    save() 에 되돌리기를 넣었고, 이제야 이 문단이 사실이 됐다.
  if(PEER){
    try{
      document.body.dataset.peer = '1';
      const who = (meta && meta.peerName) ? String(meta.peerName) : '';
      __peerWho = who;
      //  ★ C4.1 — 저장된 겹 설정을 여기서 읽는다. 주입은 열람 창이 반드시 지나는 한 곳이고,
      //    body[data-peer] 가 막 세워진 자리라 CSS 스위치도 같이 세우기에 맞다.
      __peerOverlay = peerOverlayOn();
      syncPeerOverlayAttr();
      __peerMineCats = (meta && Array.isArray(meta.mineCats)) ? meta.mineCats.filter(m => m && typeof m.key === 'string' && m.key).map(m => ({ key: m.key, name: String(m.name || ''), color: String(m.color || '') })) : [];   // 주간 과제별 줄의 내 과제 줄
      __peerLayout = peerLayoutRead();   // S1 — 보기 방식도 같은 자리에서 읽는다(다시 열어도 유지 · 이상값 → 겹쳐 보기)
      peerApplyCarry(meta && meta.view); // K9 — 사람 바꾸기면 보던 달을 잇는다(아래 renderAll() 이 그 달로 그린다 · 없으면 그대로)
      const b = document.getElementById('peerBanner');
      if(b){
        //  이름은 남의 DB 문자열이다 — esc() 로 이스케이프한다(innerHTML 을 쓰는 유일한 이유는 토글·범례).
        b.innerHTML =
          `<span class="pb-who">${esc((who ? who + ' 님의 일정' : '다른 사람의 일정') + '(읽기 전용)')}</span>`
          + peerLayoutHtml()     // S1 — [겹쳐 보기 | 나란히 보기](이 창에만 · tc_peerLayout)
          + peerLegendHtml(who)  // O1 — [▮ 그 사람] · [☑ 내 일정](토글 — 나란히 보기에서는 감춘다, S9)
          + peerDensityHtml();   // P4 — 열람 창 전용 밀도(기본 펼침 · 내 화면 밀도와 따로 기억)
        const t = b.querySelector('#peerOverlayToggle');
        //  ★ 뒤집을 값은 버튼 모양이 아니라 **상태(__peerOverlay)** 에서 읽는다(O6 — 단일 출처).
        if(t) t.addEventListener('click', () => setPeerOverlay(!__peerOverlay));
        syncPeerOverlayToggle();
        b.querySelectorAll('.peer-layout [data-layout]').forEach(x =>
          x.addEventListener('click', () => { if(x.dataset.layout !== __peerLayout) setPeerLayout(x.dataset.layout); }));
        b.querySelectorAll('input[name="peerDensity"]').forEach(r =>
          r.addEventListener('change', () => { if(r.checked) setCalDensity(r.value); }));
      }
      syncPeerLayoutAttr();   // body[data-peer-layout] + 버튼 aria-pressed — 아래 renderAll() 이 두 달력을 그리기 전에 세운다
    }catch(_){}
  }
  try{
    const data = (typeof json === 'string') ? JSON.parse(json) : json;
    state = buildStateFrom(data);
    //  ★ 기본 과제 보장(DEFAULT-TASKS §3), **내 창에서만**(열람 창은 남의 데이터라 고치지 않는다).
    //    여기서는 state 만 고친다(화면이 처음부터 휴가, 기타를 보이게). **저장은 이 본문에서 하지 않는다**(⑤ 읽기 경로 계약):
    //    부팅이 끝난 뒤 bootDefaultsFlush 가 한 번, 잠기지 않았을 때만 보낸다(__applyProjects 의 "바뀌었으면 잠금 아닐 때" 와 같은 꼴).
    //    이미 있으면 아무것도 바뀌지 않아 저장도 생기지 않는다.
    //    다시 주입될 때마다 플래그를 새로 정한다(정정 이력 2차). 앞 주입의 저장이 잠금으로 미뤄졌어도, 서버가 이미 기본 과제를
    //    갖고 돌려줬으면 보낼 것이 없다. 남겨 두면 쓸데없는 전체 저장이 한 번 나간다.
    //  묶음 순서(CATEGORY-GROUPS §1-8)도 ensureDefaultTasks 가 함께 맞춘다. 바뀌었으면 같은 플래그로 한 번 저장한다.
    //  열람 창은 보이는 순서만 맞춘다(저장 없음. save() 는 열람 창에서 되돌린다).
    if(!PEER) __bootDefaultsDirty = ensureDefaultTasks(state);
    else catGroupNormalize(state);
    //  ★ 원본을 붙잡아 둔다 — save() 가 이걸로 되돌린다(peerRevert). 여기서 떠야 그 사람의
    //    데이터가 들어온 **직후**의 모습이 기준이 된다.
    if(PEER) __peerPristine = JSON.stringify(data);
    if(PEER) paintPeerLegend();   // 범례 견본 = 그 사람 과제 색(데이터가 들어온 뒤라야 안다)
    filterCats = null;
    __bootMeta = meta || null;            // 스키마 게이트(가져오기·초기화)가 읽는 값 — 배지보다 먼저 세운다
    viewRestore();                        // 보기(기록 종류, 옵션, 과제)는 계정별로 이 PC 에 기억한 것을 되살린다(__bootMeta 로 계정을 안다). 열람 창은 처음대로
    renderAll();
    if(typeof pushReminders === 'function') pushReminders();   // 열람 프레임에는 없다(main.js 몫. 가르기 전에도 PEER 라 보내지 않았다)
    //  ★ 출처 배지는 **내 창의 것**이다. 열람 창에서는 배너가 이미 "읽기 전용" 이라고 말한다.
    //    빈 캘린더 안내(XML 가져오기 띠)는 2026-10-27 에, 이전 버전 기록 감지와 XML 가져오기는 2026-11-26 에 없앴다(F4).
    if(!PEER) renderDataSourceBadge(meta);
    //  ★ 부팅이 **성공했다** — 빨간 상자와 자동 재시도 타이머를 함께 걷는다.
    //    안 걷으면 재시도로 살아난 화면 위에 "읽지 못했습니다" 가 그대로 남아, 사용자는
    //    지금 보고 있는 데이터를 믿지 못한다(그리고 타이머는 계속 서버를 두드린다).
    clearBootError();
    //  ★ 충돌 안내도 같은 이유로 걷는다. 지금 화면은 **서버의 최신**이다 —
    //    그런데 "다른 곳에서 먼저 수정되었습니다" 가 그대로 남아 있으면, 이미 해결된 일을
    //    아직 문제인 것처럼 보여 준다. 사용자는 [새로고침] 을 눌러 회복해 놓고도 회복됐는지 모른다.
    //    (2026-09-07 실측: 회복 뒤에도 배너가 남았다. hideDbConflict 가 **저장 성공** 경로에만 있었다.)
    //    ★ 여기가 맞는 자리다 — 주입은 부팅·재시도·[새로고침] 이 모두 지나는 한 곳이다.
    hideDbConflict();
    //  ★ 연결 상태도 여기서 세운다(bootOk·conn) — 실패 뒤의 주입이면 과제 목록·코드도 다시 읽는다
    //    (부팅 재시도가 성공해도 과제 목록은 빈 채로 남던 구멍, 기획 §1-4).
    if(!PEER) connOnBootApplied();
    //  ★ 버전 관문(VERSION-GATE §3) — 부팅 조회가 관문을 지났다. meta.gate 가 막힘이면 카드를 띄우고,
    //    지난 설치 실패(installFailed)만 떠 있었다면 서버는 멀쩡하니 카드를 걷고 안내 한 줄로 바꾼다(vgOnBootApplied).
    if(!PEER) vgOnBootApplied(meta);
    //  과제 탭: 계정이 정해지면 그 사람의 마지막 탭을 되살린다(pcOnBootApplied). 개인 탭이면 과제 캘린더를 읽지 않는다.
    if(!PEER) pcOnBootApplied();
    //  사용 영상 안내(GUIDE-VIDEOS §3): 첫 화면을 그린 뒤 계정마다 실행 한 번. 세션 복원이 늦게 오면 bootUserSession 이 다시 부른다.
    if(!PEER) gvOnBootApplied();
    //  알림 종(NOTIFY-BELL 7절): 계정이 정해지면(바뀌면) 바로 한 번 센다. 지난번 이후 새로 온 알림은 토스트 한 번
    if(!PEER) ntOnBootApplied();
    //  휴가 계산기(LEAVE-CALC 2.3절): 계정이 정해지면(바뀌면) 단추의 올해 수를 읽는다
    if(!PEER) lvOnBootApplied();
    //  기본 과제를 방금 만들었으면 부팅이 끝난 **뒤에** 저장한다(위 보장 주석). 연결 상태(bootOk)가 선 다음이라 잠금 판정이 맞다.
    if(!PEER && __bootDefaultsDirty) setTimeout(bootDefaultsFlush, 0);
  }catch(e){
    console.warn('DB 상태 적용 실패', e);
    window.__applyStateError('받은 데이터를 해석하지 못했습니다: ' + (e && e.message || e));
    //  false 를 돌려줘야 호스트가 화면이 옛것인 줄 알고 스냅샷을 바꾸지 않는다(BootFromDbAsync 'err').
    return false;
  }
  hideBootSkeleton();
  return true;
};

/* ---------- 부팅 실패 재시도(P1-2) · 꼬리 재시도(OFFLINE-RESILIENCE §5) ----------
 *  왜 필요한가: 아침에 PC 가 켜지는 순서가 서버보다 빠르면 부팅 조회가 그냥 실패한다.
 *    그 상태의 유일한 탈출구가 "위젯을 다시 켜세요" 였다 — 89명 중 상당수가 그걸 장애로 신고한다.
 *    기다리면 풀리는 실패이므로 **위젯이 스스로 다시 걸어 본다.**
 *  왜 15·30·60 인가: 첫 번째는 사람이 눈치채기 전에 끝나야 하고(15s), 셋을 합쳐도 1분 45초다.
 *  ★ 그 뒤로는 **멈추지 않고 5분마다** 건다(2026-10-01 기획 S1·S11). 예전에는 3회 뒤 멈췄는데,
 *    서버(MySQL)가 PC 보다 몇 분 늦게 뜬 아침엔 전부 '수동'으로 남았다 — 사람이 눌러야 풀리는 실패가
 *    그대로 장애 신고가 된다. 5분 간격이면 89대가 함께 두드려도 분당 18건 남짓이다.
 *    권한 거부·구조 불일치·미등록은 여전히 자동으로 걸지 않는다(몇 번을 걸어도 같은 답이 온다).
 *  ★ 재시도는 hostRequest 가 아니라 hpost 다 — reloadState 는 **회신이 없는 명령**이라
 *    hostRequest 로 보내면 25초 뒤 타임아웃으로 조용히 끝난다(성공해도 실패로 보인다).
 *    결과는 호스트가 __applyState / __applyStateError 로 따로 알려 준다. */
const BOOT_RETRY_DELAYS = [15000, 30000, 60000];
const BOOT_RETRY_TAIL = 300000;   // 빠른 회차 뒤의 꼬리 간격(5분) — 네트워크·unknown 종류만
//  attempt(지금까지 보낸 자동 재시도 횟수) → 다음 지연(ms). 빠른 회차를 넘으면 null(= 꼬리 회차).
//  ★ 아래 createBootRetry 가 **이 함수를 쓴다.** 규칙을 두 벌로 두지 않기 위해서다 —
//    스케줄러가 배열을 직접 인덱싱하면, 테스트는 이 함수를 보고 화면은 저쪽을 보게 된다.
function nextRetryDelay(attempt, delays){
  const d = delays || BOOT_RETRY_DELAYS;
  return (Number.isInteger(attempt) && attempt >= 0 && attempt < d.length) ? d[attempt] : null;
}
//  스케줄러 — 타이머·DOM 을 **주입**받는다(io). 그래야 Layer 1 에서 실제 시간을 기다리지 않고
//  '지연 순서·꼬리·성공 시 해제·수동 즉시 1회'를 그대로 검증할 수 있다(tests/boot-retry.test.mjs · offline-web).
//  io.tail = 빠른 회차 뒤의 간격(기본 BOOT_RETRY_TAIL). 0 이면 꼬리 없음 → 'exhausted'(옛 동작).
//  ★ 같은 스케줄러를 두 군데서 쓴다: 부팅 재시도(bootRetry → reloadState)와 재연결 확인(pingRetry → dbPing).
//    박자(15·30·60 → 300)가 한 벌이라 두 경로가 서로 다른 간격으로 서버를 두드리는 일이 없다.
//  ★ 타이머를 하나만 둔다(1초 틱이 카운트다운과 발사를 겸한다) — 둘로 나누면 해제를 한쪽만
//    빠뜨리는 사고가 나고, 그 증상은 '가끔 두 번 보낸다' 라 재현이 안 된다.
function createBootRetry(io){
  const post = io.post;
  const setT = io.setTimeout, clearT = io.clearTimeout;
  const render = io.render || function(){};
  const delays = io.delays || BOOT_RETRY_DELAYS;
  const tail = ('tail' in io) ? io.tail : BOOT_RETRY_TAIL;
  let attempt = 0;       // 보낸 자동 재시도 횟수(빠른 회차 + 꼬리 회차)
  let timer = null;      // 1초 틱 핸들. null = 대기 중 아님
  let left = 0;          // 남은 초
  let inTail = false;    // 지금 대기가 꼬리(5분) 회차인가 — 화면 문구가 달라진다
  function stopTimer(){ if(timer !== null){ clearT(timer); timer = null; } }
  function phase(){ return inTail ? 'tail' : 'waiting'; }
  function fire(){
    stopTimer();
    render({ phase:'sending', attempt: attempt, total: delays.length, secondsLeft: 0 });
    post();
  }
  function tick(){
    left--;
    if(left > 0){
      render({ phase: phase(), attempt: attempt, total: delays.length, secondsLeft: left });
      timer = setT(tick, 1000);
      return;
    }
    fire();
  }
  return {
    //  실패 도착. retryable=false 면 자동 재시도를 하지 않는다 —
    //  로그인 없음·미등록·권한 거부·구조 불일치는 몇 번을 다시 걸어도 같은 답이 온다(서버만 두드린다).
    onError(retryable){
      stopTimer();
      if(retryable === false){ render({ phase:'manual', attempt: attempt, total: delays.length, secondsLeft: 0 }); return; }
      const d = nextRetryDelay(attempt, delays);
      const wait = (d == null) ? tail : d;       // 빠른 회차를 다 썼으면 꼬리(5분)
      if(!wait){ render({ phase:'exhausted', attempt: attempt, total: delays.length, secondsLeft: 0 }); return; }
      inTail = (d == null);
      attempt++;
      left = Math.round(wait / 1000);
      render({ phase: phase(), attempt: attempt, total: delays.length, secondsLeft: left });
      timer = setT(tick, 1000);
    },
    //  성공 — 타이머를 걷고 카운터를 리셋한다(다음 실패는 다시 15초부터).
    onSuccess(){ stopTimer(); attempt = 0; left = 0; },
    //  수동 [다시 시도] — **자동 시리즈를 리셋하지 않고** 즉시 한 번 보낸다.
    //  ★ 리셋하면 사람이 버튼을 누를 때마다 빠른 3회가 처음부터 다시 생겨 15초 간격으로 계속 두드린다.
    manual(){ fire(); },
    state(){ return { attempt: attempt, secondsLeft: left, pending: timer !== null, tail: inTail }; },
  };
}

let __bootRetry = null, __bootLastError = '';
let __connBoxSt = null;   // 연결 상자의 마지막 진행 상태 — 상자를 새로 세울 때 그대로 다시 그린다
function bootRetry(){
  if(!__bootRetry) __bootRetry = createBootRetry({
    post: () => hpost({ cmd:'reloadState' }),
    setTimeout: (f, d) => setTimeout(f, d),
    clearTimeout: (t) => clearTimeout(t),
    render: renderBootErrorBox,
  });
  return __bootRetry;
}
//  성공 시 해제 — 타이머와 상자를 함께 걷는다(한쪽만 걷으면 다른 쪽이 유령으로 남는다).
function clearBootError(){
  if(__bootRetry) __bootRetry.onSuccess();
  const b = document.getElementById('dsError'); if(b) b.remove();
}
//  연결 상자(#dsError) — 부팅 실패와 사용 중 끊김이 **같은 상자**를 쓴다(기획 S1·S6·S12).
//  왼쪽: 원인 종류별 문구 + 진행(카운트다운) · 「자세히」를 누르면 원문 한 줄(detail).
//  오른쪽: [자세히](원문이 있을 때만) · [다시 시도].
function ensureBootErrorBox(){
  let box = document.getElementById('dsError');
  if(box) return box;
  box = document.createElement('div');
  box.id = 'dsError';
  box.style.cssText = 'margin:16px;padding:14px 16px;border:1px solid var(--danger);border-radius:8px;background:var(--danger-soft);color:var(--danger-text);font-size:13px;line-height:1.6;display:flex;gap:12px;align-items:center;justify-content:space-between';
  const col = document.createElement('div');
  col.style.cssText = 'min-width:0;flex:1';
  const t = document.createElement('span'); t.id = 'dsErrorText';
  //  원문 한 줄 — 사람이 신고할 때 쓰는 값이라 평소엔 접어 둔다(§3). 복사할 수 있게 선택을 연다.
  const dt = document.createElement('div'); dt.id = 'dsErrorDetail'; dt.hidden = true;
  dt.style.cssText = 'margin-top:4px;font-size:12px;opacity:.85;word-break:break-all;user-select:text';
  col.appendChild(t); col.appendChild(dt);
  const btns = document.createElement('div');
  btns.style.cssText = 'display:flex;gap:6px;flex-shrink:0';
  const BTN_CSS = 'padding:4px 12px;border:1px solid var(--danger);border-radius:6px;background:transparent;color:var(--danger-text);cursor:pointer;white-space:nowrap';
  const more = document.createElement('button');
  more.type = 'button'; more.id = 'dsErrorMore'; more.textContent = '자세히'; more.hidden = true;
  more.style.cssText = BTN_CSS;
  more.addEventListener('click', () => { const d = document.getElementById('dsErrorDetail'); if(d) d.hidden = !d.hidden; });
  const btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'dsErrorRetry'; btn.textContent = '다시 시도';
  btn.style.cssText = BTN_CSS;
  //  부팅 전(스냅샷 없음)이면 부팅 재시도(reloadState), 부팅 뒤의 끊김이면 재연결 확인(dbPing) — 루프는 그때그때 하나다.
  btn.addEventListener('click', () => { if(__connLoop === 'ping' && !PEER) pingRetry().manual(); else bootRetry().manual(); });
  btns.appendChild(more); btns.appendChild(btn);
  box.appendChild(col); box.appendChild(btns);
  insertBelowTitleBar(box);                         // 제목줄 아래(insertBelowTitleBar 머리말)
  return box;
}
function renderBootErrorBox(st){
  if(st) __connBoxSt = st;
  const t = document.getElementById('dsErrorText');
  if(!t) return;
  const head = connBoxHead();
  st = __connBoxSt;
  if(!st)                      { t.textContent = head; return; }
  if(st.phase === 'sending')   { t.textContent = head + '. 서버에 연결 중…'; return; }
  if(st.phase === 'waiting')   { t.textContent = head + '. ' + st.secondsLeft + '초 후 자동 재시도 (' + st.attempt + '/' + st.total + ')'; return; }
  if(st.phase === 'tail')      { t.textContent = head + '. 다음 재시도 ' + retryLeftText(st.secondsLeft) + ' 후'; return; }
  if(st.phase === 'exhausted') { t.textContent = head + '. 자동 재시도를 멈췄습니다. [다시 시도]를 누르세요.'; return; }
  t.textContent = head + '. 확인한 뒤 [다시 시도]를 누르세요.';
}

// DB 읽기 실패 — **XML 로 조용히 되돌아가지 않는다.** 되돌아가면 사용자는 DB 를 보고 있다고
//   믿으면서 파일을 보게 되고, 그 상태로 편집하면 어느 쪽이 진실인지 아무도 모른다.
//   opt = { retryable, kind, detail, db, host } (§3). kind 로 문구와 재시도 정책을 가른다 —
//   network·unknown(·종류 없음 = 옛 호스트) 은 15·30·60 뒤 5분 꼬리, auth·schema·unregistered 와
//   opt.retryable=false(로그인 없음 등) 는 자동 재시도를 걸지 않는다(기다려도 안 풀린다).
window.__applyStateError = function(msg, opt){
  __xmlApplied = true;
  hideBootSkeleton();
  const kind = connKindOf(opt);
  //  ★ 버전 관문(kind 'gate', VERSION-GATE §2.3)은 연결 상자도, 접근 거부 띠도, 자동 재시도도 아니다. 차단 카드가 맡는다.
  //    호스트의 재확인 루프가 'ok' 를 밀면 vgRecover 가 다시 읽는다(reloadState). 돌던 부팅 재시도와 상자는 걷는다.
  if(kind === 'gate'){
    if(HOST && !PEER){ __connNeedCatalog = true; clearBootError(); __connLoop = ''; }
    vgFromReply(opt);
    return;
  }
  connNoteFailure(kind, opt, msg);                  // 문구(__bootLastError)·원문·db/host
  const retryable = !(opt && opt.retryable === false) && !connIsDenied(kind);
  if(HOST && !PEER){
    conn = connIsDenied(kind) ? 'denied' : 'offline';
    //  ★ 부팅 뒤(정상 스냅샷이 화면에 있다) + 미저장분 → reloadState 재시도는 그 편집을 덮어쓴다.
    //    이때는 부팅 재시도가 아니라 재연결 확인(dbPing → 미저장분 저장이 먼저)으로 넘긴다(S5 순서).
    if(bootOk && unsaved){ connLost(kind || 'network', opt); return; }
    if(__pingRetry) __pingRetry.onSuccess();       // 루프는 하나 — 이 단계는 부팅 재시도가 맡는다
    __connLoop = 'boot';
  }
  const fresh = !document.getElementById('dsError');
  ensureBootErrorBox();
  connRenderDetail();
  bootRetry().onError(retryable);
  connSyncUi();
  //  ★ 토스트는 **시리즈의 첫 실패에만** 띄운다. 재시도마다 띄우면 사용자가 아무것도 하지
  //    않았는데 토스트가 네 번 뜬다 — 상자가 이미 그 사실을 계속 보여 주고 있다.
  if(fresh) toast('DB 읽기 실패. 화면 상단 안내를 확인하세요', 'error');
};

//  상단 안내 상자(DB 경고 배지·부팅 실패 상자 #dsError·충돌 안내 #dbConflict)의 자리 — **앱 제목줄 아래**(2026-09-30).
//  ★ 예전에는 `.wrap` 의 맨 앞에 넣었는데 이 앱에는 `.wrap` 이 없다 — 그래서 body 맨 앞,
//    즉 위젯 제목줄(#hostbar)·상단바보다 **위**에 떴다(스크린샷 확인). 제목줄 위의 상자는 창의 일부가 아니라
//    창 밖에서 끼어든 것처럼 보이고, 드래그 손잡이 자리까지 밀어낸다.
//  ★ 기준은 상단바(header.topbar)다 — 위젯에서는 그 위에 #hostbar 가 있으므로 둘 다의 아래가 된다.
//    상단바가 없으면 #hostbar 아래, 그것도 없으면 예전처럼 body 맨 앞(최후의 폴백).
function insertBelowTitleBar(el){
  //  ★ 개인 / 과제 탭 줄(#pcTabs, PROJECT-CALENDAR-PLAN §6.3)이 있으면 그 아래다. 띠가 탭 줄 위에 끼면 탭과 화면 사이가 갈린다.
  const bar = document.getElementById('pcTabs') || document.querySelector('header.topbar') || document.getElementById('hostbar');
  if(bar && bar.parentNode){ bar.parentNode.insertBefore(el, bar.nextSibling); return; }
  document.body.insertBefore(el, document.body.firstChild);
}


//  부팅이 준 meta(schemaVersion·expectedSchema·schemaMismatch·gate·rev·userId). 배지와 계정별 기억(보기, 초안)이 읽는다.
let __bootMeta = null;
function hideDbConflict(){ const b = document.getElementById('dbConflict'); if(b) b.remove(); }

/* ---------- 서버 연결 상태 · 편집 잠금 · 재연결 확인 (docs/OFFLINE-RESILIENCE.md §2·§4·§5) ----------
 *  왜 필요한가(2026-10-01 조사):
 *    · 부팅이 실패한 빈 캘린더에서 편집이 **됐다** — 저장은 거부되고, 재시도가 성공하면 그 편집이 말없이 사라졌다.
 *    · 사용 중 저장이 실패하면 2.6초 토스트뿐이었다 — 편집은 화면에 남는데 표시·재시도·닫기 경고가 없었다.
 *  상태 셋(이 셋이 전부다 — 다른 곳에서 '연결됐나' 를 따로 들고 있지 않는다):
 *    conn    'ok' | 'offline'(기다리면 풀린다) | 'denied'(권한·구조·미등록 — 기다려도 안 풀린다)
 *    bootOk  부팅 스냅샷을 받았다(__applyState 성공). false 면 화면의 빈 캘린더는 서버의 것이 아니다
 *    unsaved 서버에 못 간 편집이 메모리에 있다(S3). 호스트의 닫기 경고가 이 값을 본다(unsavedState)
 *  ★ 메모리에만 둔다 — 못 보낸 편집을 로컬 저장소·파일에 쌓지 않는다(ADR-18 · 기획 §9 오프라인 대기열 금지).
 *  ★ 정상(ok)일 때는 **아무 타이머도 돌지 않는다**(폴링 없음 원칙, A11). 루프는 끊겼다고 안 뒤에만 선다.
 *  ★ 루프는 언제나 **하나**다: 부팅 전·부팅 실패 단계는 부팅 재시도(bootRetry → reloadState)가,
 *    부팅 뒤의 끊김은 재연결 확인(pingRetry → dbPing)이 맡는다. 같은 스케줄러라 박자도 같다(15·30·60 → 300).
 *  ★ 열람 창(PEER)·브라우저(!HOST)에서는 전부 꺼진다 — 거기에는 지킬 '내' 저장이 없다. */
let conn = 'ok';
let __connKind = '', __connDetail = '', __connDb = '', __connHost = '';   // 실패 뒤 — 과제 목록·코드도 다시 읽어야 한다(부팅 재시도 성공 때 빠지던 것)
let __connHadFailure = false;    // 「다시 연결되었습니다」는 실패 뒤의 회복에만 한 번
let __lockToldAt = 0;
let __connLoop = '';             // 지금 연결 상자를 맡은 루프 — 'boot'(reloadState) | 'ping'(dbPing) | ''
const CONN_LOCK_MSG = '서버에 연결되지 않아 지금은 편집할 수 없습니다';
//  편집 잠금(§4) — 이 한 줄이 정의다. 진입점 관문(guardEdit)과 save() 의 마지막 방어가 같은 값을 본다.
//  ★ 버전 관문이 막은 동안(vgBlocked, VERSION-GATE §3)도 잠근다. 같은 db-locked 와 같은 관문을 쓰므로 편집 경로 전부가 함께 막힌다.
function editLocked(){
  if(!HOST || PEER) return false;
  return !bootOk || unsaved || conn !== 'ok' || vgBlocked();
}
//  진입점 관문 — 잠겼으면 토스트 한 줄로 끝낸다(true = 막혔다). 한 동작이 관문 둘을 지나도 토스트는 한 번.
//  ★ 화면은 읽을 수 있다 — 막는 것은 '바꾸는' 진입점뿐이다(있는 기록 열기·보고서 보기는 그대로).
function guardEdit(){
  if(!editLocked()) return false;
  if(vgBlocked()) return true;                      // 차단 카드가 이미 사정을 말한다(뒤 화면은 inert). 토스트를 겹치지 않는다
  const now = Date.now();
  if(now - __lockToldAt > 1500){ __lockToldAt = now; try{ toast(CONN_LOCK_MSG, 'warn'); }catch(_){} }
  return true;
}
function connKindOf(o){
  const k = (o && typeof o.kind === 'string') ? o.kind : '';
  if(!k) return '';
  if(k === 'gate') return 'gate';                   // 버전 관문(VERSION-GATE §2.3). 끊김도 거부도 아니다. 차단 카드가 맡는다(vgFromReply)
  return (k === 'network' || k === 'auth' || k === 'schema' || k === 'unregistered' || k === 'unknown') ? k : 'unknown';
}
function connIsDenied(kind){ return kind === 'auth' || kind === 'schema' || kind === 'unregistered'; }
function connKindText(kind, msg){ return CONN_KIND_TEXT[kind] || String(msg || ''); }
//  실패를 적어 둔다 — 문구(__bootLastError)·원문(detail)·db/host. 비밀번호는 호스트가 애초에 싣지 않는다(§3).
function connNoteFailure(kind, o, msg){
  __connKind = kind || '';
  const m = String(msg != null ? msg : ((o && (o.error || o.message)) || ''));
  __bootLastError = connKindText(__connKind, m);
  const det = (o && o.detail != null) ? String(o.detail) : '';
  //  옛 호스트(detail 없음)는 문구 자체가 원문이다 — 종류 문구로 바꿔 보여 줄 때만 원문을 「자세히」로 접는다.
  __connDetail = det || ((m && m !== __bootLastError) ? m : '');
  if(o && o.db) __connDb = String(o.db);
  if(o && o.host) __connHost = String(o.host);
  //  종류 없는 재시도 불가(로그인 없음 등 — 옛 호스트 문구)는 '연결' 실패가 아니다 — 로그인 뒤의 첫 주입에
  //  「다시 연결되었습니다」를 띄우면 사실과 다르다.
  if(kind || !(o && o.retryable === false)) __connHadFailure = true;
  __connNeedCatalog = true;
}
//  어디에 붙으려 했나 — 「db@host」. 부팅 meta 에 있으면 그것, 없으면 마지막 실패가 알려 준 값.
function connWhereText(){
  const m = __bootMeta || {};
  const db = String(m.db || __connDb || ''), host = String(m.host || __connHost || '');
  return db ? db + (host ? '@' + host : '') : host;
}
function connBoxHead(){
  const where = connWhereText();
  const lead = !bootOk ? 'DB 에서 캘린더를 읽지 못했습니다: ' : (conn === 'denied' ? '' : '서버 연결이 끊겼습니다: ');
  return lead + __bootLastError + ((where && conn === 'denied') ? ' (' + where + ')' : '');
}
function connRenderDetail(){
  const d = document.getElementById('dsErrorDetail'), b = document.getElementById('dsErrorMore');
  if(d){ d.textContent = __connDetail; if(!__connDetail) d.hidden = true; }
  if(b) b.hidden = !__connDetail;
}
function retryLeftText(sec){
  const v = Math.max(0, Math.round(Number(sec) || 0)), mm = Math.floor(v / 60), ss = v % 60;
  return mm ? (mm + '분 ' + ss + '초') : (ss + '초');
}
//  화면을 상태에 맞춘다 — body.db-locked · 연결 상자(부팅 뒤) · 미저장 막대 · 「사용자 정보」의 DB 한 줄.
//  ★ 부팅 전·부팅 실패 단계의 상자는 __applyStateError/clearBootError 가 그대로 맡는다(여기서 걷지 않는다).
function connSyncUi(){
  if(!HOST || PEER) return;
  try{ document.body.classList.toggle('db-locked', editLocked()); }catch(_){}
  try{ vgSyncWarn(); }catch(_){}                     // 차단 카드의 「저장되지 않은 변경」 경고는 unsaved 를 따른다
  if(bootOk){
    //  미저장분이 있으면 막대가 사정을 말한다 — 상자까지 띄우면 같은 말을 두 번 한다(접근 거부만 예외).
    const wantBox = conn === 'denied' || (conn === 'offline' && !unsaved);
    if(wantBox){ ensureBootErrorBox(); connRenderDetail(); renderBootErrorBox(); }
    else { const b = document.getElementById('dsError'); if(b) b.remove(); }
  }
  if(unsaved) renderUnsavedBar();
  else { const u = document.getElementById('dbUnsaved'); if(u) u.remove(); }
  try{ updateUserUi(); }catch(_){}
}
let __vgLoginPending = null;

// 배경 격리 — 게이트/토스트만 남기고 body 직계 전부에 inert+aria-hidden.
// 해제할 때는 직접 걷어낸 뒤 _updateInert()로 모달 A11y 상태를 다시 계산한다
// (_updateInert는 .overlay를 건너뛰므로, 우리가 씌운 inert를 그쪽이 벗겨주지 못한다).
function _gateInert(on){
  [...document.body.children].forEach(el => {
    if(el.id === 'loginGate' || el.id === 'toastWrap' || el.id === 'vgGate') return;   // vgGate = 버전 관문 카드(그것도 격리 밖)
    if(on){ el.setAttribute('inert',''); el.setAttribute('aria-hidden','true'); }
    else { el.removeAttribute('inert'); el.removeAttribute('aria-hidden'); }
  });
  if(!on){ try{ _updateInert(); }catch(_){} }
}
function hideLoginGate(){
  __gateOn = false;
  __vgLoginPending = null;                          // 관문 카드가 맡아 둔 로그인 게이트도 이제 필요 없다
  const g = document.getElementById('loginGate'); if(g) g.classList.add('hidden');
  const pw = document.getElementById('lgPw'); if(pw) pw.value = '';   // 비번을 DOM에 남기지 않는다
  const m = document.getElementById('lgMsg'); if(m) m.textContent = '';   // 색은 CSS(.lg-msg)가 소유한다 — 인라인 style을 쓰지 않는다
  _gateInert(false);
}
// 부팅 — ★ 첫 줄이 !HOST 차단(브라우저 단독은 게이트 미표시 + 호스트 요청 0회).
//   요청은 userSessionGet 하나뿐이고 그건 세션 파일만 읽는다 — 이 경로에 netcus는 없다.
//   app_user 재조회도 하지 않는다(§2.5): 그 갱신이 로그아웃과 경합해 삭제된 세션을 되살린 적이 있다.
async function bootUserSession(){
  if(!HOST) return;
  //  ★ 열람 창(PEER)은 **자기 신원이 없다.** 그린 화면일 뿐이고, 인증은 이미 부모 창이 했고
  //    권한은 호스트가 조회 시점에 다시 판정했다(ProjectDb.CanViewScheduleAsync).
  //    여기서 게이트를 띄우면 두 가지가 동시에 잘못된다:
  //      ① 남의 일정을 보려는데 **로그인 화면**이 뜬다 — 절차가 말이 안 된다.
  //      ② hpost 가 봉인돼 있어 userSessionGet 이 나가지 못하므로 그 게이트는 **영영 안 풀린다.**
  //    2026-09-03 사용자 지적으로 발견. 게이트를 띄우기 **전에** 끊는다(첫 프레임에도 안 보이게).
  if(PEER){ hideLoginGate(); return; }
  showLoginGate(false, '로그인 확인 중…');   // ★ 회신을 기다리지 않고 지금 덮는다(첫 프레임부터)
  let r = null;
  try{ r = await hostRequest('userSessionGet', {}, 10000); }catch(_){ r = null; }
  if(r && r.ok && r.user){ applyUser(r.user); hideLoginGate(); gvOnBootApplied(); return; }   // 복원 성공에만 내린다
  applyUser(null);
  showLoginGate(true, '주간보고(netcus)와 같은 계정으로 로그인하세요.');
}
// 과제 해석: 단일 목록(state.categories) 우선 → 미편입 db-* 엣지는 카탈로그 폴백 → null. 기존 render/label 코드가 그대로 동작.
const catById   = id => state.categories.find(c => c.id === id) || dbCatalogById(id) || null;
//  고르기 목록(select option) 글자도 같은 화면 이름이다(괄호 없음)
function projOptName(name, ident){ return projName(name, ident); }
function catOptLabel(c){ return c ? projOptName(c.name, catIdent(c)) : ''; }
//  과제 찾기 맞음(q = 소문자 찾을 글): 화면 이름(표시 이름)과 통상명칭 둘 다 본다
function catHit(c, q){ return !!c && (catLabel(c).toLowerCase().includes(q) || String(c.name ?? '').toLowerCase().includes(q)); }
const entryById = id => state.entries.find(e => e.id === id) || null;

/* ---------- DB 과제 구독(편입)/동기화 — 단일 목록 유지 장치 (SRP: 출처 인지는 여기·관리UI·카탈로그·재연결·보고정책·XML에서만) ----------
   ★ 규율: 캘린더 전시 계층(renderGrid/renderFilterbar/renderDayPanel/검색/카드·칩/보고서 본문/알림)은
   과제의 '출처'를 영원히 모른다 — state.categories를 균일한 {id,name,color,...}로만 소비한다.
   출처 판별은 아래 헬퍼 3개로만 노출한다(전시 코드가 c.source나 'db-' 접두를 직접 검사하지 않게). */
const isOfficialCat = c => !!c && c.source === 'db';                              // 관리 UI·피커 그룹용
// 과제 사용 건수. 일정과 할 일(끝낸 것 포함)을 따로 센다. 보기 팝업과 과제 관리 목록의 두 칸, 구독 해제 관문(합계)이 같이 쓴다(docs/CAT-COUNTS-SPLIT.md).
//   돌려주는 값 = Map(과제 id → { ev, td }). 과제 하나만 볼 때는 catUsageSplit, 합계는 catUsageCount.
function catUsageMap(){
  const m = new Map(), get = id => { let v = m.get(id); if(!v){ v = { ev: 0, td: 0 }; m.set(id, v); } return v; };
  for(const e of (state.entries || [])) if(e && e.categoryId) get(e.categoryId).ev++;
  for(const t of (state.todos || [])) if(t && t.categoryId) get(t.categoryId).td++;
  return m;
}
//  줄 title 문구: "과제명, 일정 3개, 할 일 5개"
const catUsageTip = (name, v) => name + ', 일정 ' + v.ev + '개, 할 일 ' + v.td + '개';
const isPickableCat = c => !(isOfficialCat(c) && c.dbGone);                        // 피커/필터 신규 선택 대상 — 삭제된 DB 과제(dbGone)만 숨김(태그된 라벨은 catById로 해석돼 유지)

// 노트 TODO 배열 정규화 — 손상/외부편집 데이터 방어(텍스트는 한 줄로, 빈 항목 제외)
function normTodos(a){
  const dok = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const normDayNotes = (raw, due, endDate) => {
    const out = {};
    if(!raw || typeof raw !== 'object' || !due) return out;
    const last = (endDate && endDate > due) ? endDate : due;
    for(const [date, text] of Object.entries(raw)){
      if(!dok(date) || date < due || date > last) continue;
      const v = String(text ?? '').trim();
      if(v) out[date] = v;
    }
    return out;
  };
  return Array.isArray(a) ? a.map(t => {
    const done = !!t.done;
    const due = dok(t.due) ? t.due : '';
    const endDate = (dok(t.endDate) && due && t.endDate > due) ? t.endDate : '';
    return {
      id: (typeof t.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(t.id)) ? t.id : uid('t'),
      text: String(t.text ?? '').replace(/\s+/g, ' ').trim(),
      done,
      categoryId: (typeof t.categoryId === 'string' && t.categoryId) ? t.categoryId : null,
      due,                                                // 기한/시작(없으면 '기한없음' 구획)
      endDate,                                            // 기간 종료일(여러 날 할 일)
      prio: t.prio === 'high' ? 'high' : 'normal',        // 중요표시 2단계
      completedAt: (done && t.completedAt) ? String(t.completedAt) : '',  // 완료 시각(보고서 '한 일' 기간 키)
      note: String(t.note ?? ''),
      dayNotes: normDayNotes(t.dayNotes, due, endDate),
      createdAt: t.createdAt || nowIso(),
      updatedAt: t.updatedAt || nowIso(),
    };
  }).filter(t => t.text) : [];
}
// 이미 저장된 '분 정수' 값 검증 — load/XML 읽기 경계용(곱 안 함). 정수 0~1440만 통과, 그 외 null.
function validMin(v){ const m = parseInt(v, 10); return Number.isInteger(m) && m >= 0 && m <= 1440 ? m : null; }
//  과제가 빈 기록 → 기타(DEFAULT-TASKS §4.2). 화면을 거치지 않는 경로(가져오기 밖의 스크립트, 단축 경로)의 **마지막 방어선**이다.
//  ★ 빈 값만 기타로 바꾼다. 값이 있는데 목록에 없는 id(카탈로그를 못 읽은 db-* 등)는 그대로 둔다(ensureCatOption 이 지키는 값).
function catIdOrGita(id){ return id || gitaTaskId() || null; }
//  삭제의 '실행 취소'가 기록을 되살린다(DEFAULT-TASKS §4.5). 그사이 그 과제가 지워졌으면 **기타**로 붙인다.
//  ★ 사라진 과제를 가리킨 채 되살리면 저장에서 FK 로 거부되거나(과제가 지워진 같은 저장) 화면에 과제 없는 기록이 남는다.
function reattachToLiveCat(rec){
  if(rec && !(state.categories || []).some(c => c.id === rec.categoryId)){ const g = gitaTaskId(); if(g) rec.categoryId = g; }
  return rec;
}
//  배열 자리가 곧 보이는 순서라(ITEM-ORDER) 지울 때 잡아 둔 자리(idx)로 되돌린다. 자리를 모르거나 그사이 배열이 짧아졌으면 끝에.
function restoreAt(arr, x, idx){ if(Number.isInteger(idx) && idx >= 0 && idx <= arr.length) arr.splice(idx, 0, x); else arr.push(x); }
function restoreEntry(e, idx){ if(!e) return; restoreAt(state.entries, reattachToLiveCat(e), idx); save(); }
function restoreTodo(t, idx){ if(!t) return; restoreAt(state.todos || (state.todos = []), reattachToLiveCat(t), idx); save(); }
//  ★ P2 — 열람 창의 **편집 관문**(할 일·보고서 줄편집). 「할 일」 탭이 열리면서
//    체크·수정·삭제 경로가 열람 창에도 닿게 됐다. 데이터 안전은 여전히 save() 의 peerRevert 와 hpost 봉인이
//    지지만, 이 경로들은 state 를 **먼저 바꾸고** save() 를 부르므로 화면이 한 번 바뀐다(체크가 켜졌다 꺼지는
//    깜빡임 · 「삭제했습니다」 토스트). deleteEntry 가 PEER 를 먼저 막는 것과 같은 이유로 여기서 먼저 끊는다.
//    안내는 hpost 봉인과 같은 문구·같은 도배 방지 타이머(__peerToldAt)를 쓴다 — 한 번 누름에 한 번만 말한다.
function peerReadOnly(){
  if(!PEER) return false;
  const now = Date.now();
  if(now - __peerToldAt > 1500){ __peerToldAt = now; try{ toast('읽기 전용 보기라 여기서는 바꿀 수 없습니다', 'info'); }catch(_){} }
  return true;
}
function deleteEntry(id){
  //  ★ 열람 창에서는 **지역 상태조차 건드리지 않는다.** hpost 봉인 덕에 DB 는 안 바뀌지만,
  //    state 에서 빼면 화면에서는 사라져 "남의 일정을 지웠다"고 믿게 된다 — 봉인보다 앞서
  //    사람이 속는 자리다. CSS 로 버튼을 감춰도(.card-actions) 단축키·다른 경로가 남을 수 있어
  //    여기서도 막는다. openQuickAdd 와 같은 방식이다.
  if(PEER){ try{ toast('읽기 전용 보기라 여기서는 지울 수 없습니다', 'info'); }catch(_){} return; }
  state.entries = state.entries.filter(e => e.id !== id); save();
}
/*  일정과 할 일의 순서(0.28.0, docs/ITEM-ORDER.md): 규칙은 목록 순서 하나다. state.entries, state.todos 배열 자리가 곧 순서이고
    (추가한 순서, 사용자가 끌어서 바꾼다), 시각, 중요, 완료로 다시 세우지 않는다. 저장은 sort_order = 배열 자리.
    발생(expandOccurrences 의 복제본)도 id 로 원래 자리를 찾는다. 내 겹(_mine)은 열쇠를 따로 둔다(상대 DB 와 id 가 겹칠 수 있다).
    자리표는 배열이 바뀌면(찾은 자리의 항목이 다르면) 다시 만든다. 배열에 없는 것은 뒤로, 그것끼리는 원래 순서(안정 정렬). */
const __ordIdx = { e: { arr: null, map: null }, t: { arr: null, map: null } };
function ordKey(x){ return (x && x._mine ? 'm:' : '') + (x ? String(x.id) : ''); }
function ordIndexOf(kind, x){
  const arr = (kind === 't' ? state.todos : state.entries) || [], c = __ordIdx[kind], k = ordKey(x);
  let i = (c.arr === arr && c.map) ? c.map.get(k) : undefined;
  if(i === undefined || !arr[i] || ordKey(arr[i]) !== k){
    //  자리표가 그대로인데 없다. 내 겹(m:)만 믿는다: 배열에 들어갈 일이 없다. 보통 id 는 제자리 교체(길이 같음)로 새로 들어왔을 수 있어 다시 만든다
    if(c.arr === arr && c.map && i === undefined && c.n === arr.length && k.startsWith('m:')) return undefined;
    c.arr = arr; c.n = arr.length; c.map = new Map();
    arr.forEach((y, j) => { if(y){ const yk = ordKey(y); if(!c.map.has(yk)) c.map.set(yk, j); } });
    i = c.map.get(k);
  }
  return i;
}
function itemOrderCmp(kind, a, b){
  const i = ordIndexOf(kind, a), j = ordIndexOf(kind, b);
  if(i === undefined || j === undefined) return (i === undefined ? 1 : 0) - (j === undefined ? 1 : 0);
  return i - j;
}
function entrySort(a, b){ return itemOrderCmp('e', a, b); }
/*  O5 — 「시간 겹침」 판정(순수 함수 · 전역·DOM 을 안 쓴다 → 시험이 잘라서 단독으로 돌린다).
 *  입력: 한 날짜의 occurrence 목록(상대 것과 내 것(_mine) 섞임).
 *  출력: { 'p:<id>' | 'm:<id>' : [겹친 상대편 {id,title,startTime,endTime,mine}] } — **상대 ↔ 나** 사이의 겹침만.
 *    · 종일(allDay)·시작 시각 없음·여러 날 일정은 겹침 대상이 아니다(종일 막대는 시간 칸을 차지하지 않는다).
 *    · 끝 시각이 없거나 시작보다 이르면 30분짜리로 본다. 맞닿기(10:00 끝 · 10:00 시작)는 겹침이 아니다.
 *    · 키에 p:/m: 를 붙이는 이유 — 내 DB 와 상대 DB 의 id 가 우연히 같을 수 있다. */
function peerTimeOverlaps(list){
  const toMin = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const timed = [];
  for(const e of (Array.isArray(list) ? list : [])){
    if(!e || e.allDay) continue;
    const os = e._occStart || e.date;
    const oe = e._occEnd || ((e.endDate && e.endDate > e.date) ? e.endDate : e.date);
    if(os !== oe) continue;
    const s = toMin(e.startTime);
    if(s === null) continue;
    let en = toMin(e.endTime);
    if(en === null || en <= s) en = s + 30;
    timed.push({ e, s, en, mine: !!e._mine });
  }
  const out = {};
  const info = (x) => ({ id: x.e.id, title: String(x.e.title || ''), startTime: x.e.startTime || '', endTime: x.e.endTime || '', mine: x.mine });
  for(const a of timed){
    if(a.mine) continue;
    for(const b of timed){
      if(!b.mine) continue;
      if(a.s < b.en && b.s < a.en){
        (out['p:' + a.e.id] = out['p:' + a.e.id] || []).push(info(b));
        (out['m:' + b.e.id] = out['m:' + b.e.id] || []).push(info(a));
      }
    }
  }
  return out;
}
function ovlKey(e){ return (e && e._mine ? 'm:' : 'p:') + (e ? e.id : ''); }
function passFilter(e){
  if(!viewKinds.ev) return false;   // 보기에서 일정을 껐다(docs/PERSONAL-PANEL.md §2.3). 내 겹 일정도 같다
  //  ★ C4.1 — 내 일정 겹은 **과제 축을 타지 않는다.** 열람 창 필터바에 있는 칩은 전부 상대 과제고,
  //    내 겹은 과제 구분이 없는 한 겹이다(categoryId=null). 그래서 상대 과제를 켜고 꺼도 내 겹은
  //    그대로 남는다 — 여기서 categoryId 비교를 태우면 상대 과제를 고르는 순간 내 겹이 통째로
  //    사라져 "내 일정이 없는 날"처럼 보인다.
  //  ★ PEER && — 열람 창이 아닌 창에 _mine 이 들어올 리는 없지만, 들어와도 안 그린다.
  //  ★ S9 — 나란히 보기에서는 겹 토글과 무관하게 통과시킨다(오른쪽 달력 · 상세 시트의 「내 일정」 묶음이 쓴다).
  //    왼쪽 달력에서 내 것을 빼는 일은 renderGrid 가 달력마다 고르는 술어(pick)가 맡는다 — 여기는 「보이는가」 만 판정한다.
  if(e && e._mine && PEER && __peerLayout === 'side') return true;
  if(e && e._mine) return PEER && __peerOverlay;
  return filterCats === null || filterCats.has(e.categoryId);
}
function entriesOn(date){
  // 그날에 걸치는 기간 일정 + 그날 발생하는 반복 일정 + 단일일 일정 (occurrence 단위)
  const out = [];
  for(const e of state.entries){
    if(!passFilter(e)) continue;
    for(const occ of expandOccurrences(e, date, date)) out.push(occ);
  }
  return out.sort(entrySort);
}

/* ---------- XML 직렬화 / 역직렬화: toXML, fromXML, xmlRoundTrip 은 2026-11-26 에 지웠다(F4, 가져오기와 내보내기 모두 없음). ---------- */

/* ---------- 뷰 상태 ---------- */
const _t = new Date();
let view = {y:_t.getFullYear(), m:_t.getMonth()};
let selectedDate = todayYmd();
let focusDs = null;          // 그리드 키보드 포커스(roving tabindex) 대상 날짜 — 선택과 별개로 이동
//  과제 필터(docs/FILTER-MULTI.md). 화면 전체에 하나다(달력, 주간 과제별 줄, 우측 패널, 할 일 목록 팝업이 같이 따른다).
//    null = 전체(필터 없음). Set = 고른 과제 id. 빈 Set = 선택 없음(아무 기록도 안 보인다). 저장하지 않는다.
let filterCats = null;
//  보기(docs/PERSONAL-PANEL.md §2.3): 과제(filterCats) 말고 기록 종류. 월간 칸, 주간 과제별 줄, 우측 패널이 같이 따른다.
//    viewKinds = 달력에 보일 기록 종류. 한 줄 고르기 [전체 | 일정 | 할 일] 이라 둘 다 꺼진 상태는 만들 수 없다. 보기 옵션(완료 표시, 중요만)은 없다(끝낸 할 일은 늘 보인다).
//    내 창은 계정별로 이 PC 에 기억한다(viewSave, viewRestore). 열람 창은 기억하지 않는다(열 때마다 처음대로).
let viewKinds = { ev: true, td: true };
let panelSheetOpen = false;  // 좁은 폭(<=760)에서 하단 시트 열림 여부
let searchMode = 'keyword';
let flashTargetId = null;
let flashTodoId = null;   // 할 일 칩 클릭 reveal 시 그 행 강조(일정 flashTargetId 대칭)

/* ---------- 렌더링 ---------- */
function renderAll(){ renderFilterbar(); renderGrid(); renderDayPanel(); }

function renderWeekdays(){
  const wk = calView() === 'week';
  const days = wk ? CAL_DOW.slice(1).concat(CAL_DOW[0]) : CAL_DOW;
  $('#weekdays').innerHTML = days.map((w,i) =>
    `<div class="${wk ? (i===6?'sun':i===5?'sat':'') : (i===0?'sun':i===6?'sat':'')}" aria-hidden="true">${w}</div>`).join('');
  //  S2 — 나란히 보기의 오른쪽 달력도 제 요일 머리줄을 가진다(평소엔 감춰진 자리 · 같은 마크업).
  const wm = document.getElementById('weekdaysMine');
  if(wm) wm.innerHTML = $('#weekdays').innerHTML;
}
const FB = { pop:null, q:null, lb:null, items:[], act:-1, actId:null };   // 열린 팝업(닫혀 있으면 pop=null)
//  모든 과제를 다 고르면 전체와 같다(분류 없는 기록도 다시 보인다)
function filterNormalize(){ if(filterCats !== null && state.categories.length && state.categories.every(c => filterCats.has(c.id))) filterCats = null; }
function filterToggleCat(id){
  if(filterCats === null) filterCats = new Set(state.categories.map(c => c.id));
  if(filterCats.has(id)) filterCats.delete(id); else filterCats.add(id);
  filterNormalize();
}
//  보기를 바꾼 뒤: 기억하고 다시 그린다(예전 칩 클릭과 같은 길)
function filterApply(){ viewPersist(); renderAll(); }

/*  보기 상태(과제 filterCats + 기록 종류 viewKinds). 화면 전체에 하나다. */
function viewIsDefault(){ return filterCats === null && viewKinds.ev && viewKinds.td; }
//  단추 요약: 처음 상태면 '전체', 아니면 바뀐 것만(쉼표로 이어 붙임. 예: 할 일만, 과제 2)
function viewSummary(){
  const p = [];
  if(!viewKinds.ev) p.push('할 일만'); else if(!viewKinds.td) p.push('일정만');
  if(filterCats !== null) p.push('과제 ' + filterCats.size);
  return p.length ? p.join(', ') : '전체';
}
//  이 할 일을 지금 보기가 보이는가(과제와 기록 종류만 따진다). anyKind = 기록 종류 끔은 따지지 않는다(할 일 목록 팝업, 맨 아래 줄 개수)
function viewTodoPass(t, anyKind){
  if(!t) return false;
  if(!anyKind && !viewKinds.td) return false;
  if(filterCats !== null && !filterCats.has(t.categoryId)) return false;
  return true;
}
//  기록 종류를 고른다: 'all' 전체, 'ev' 일정만, 'td' 할 일만. 그 밖의 값은 무시(false)
function viewSetKind(mode){
  if(mode === 'all') viewKinds = { ev: true, td: true };
  else if(mode === 'ev') viewKinds = { ev: true, td: false };
  else if(mode === 'td') viewKinds = { ev: false, td: true };
  else return false;
  return true;
}
function viewKindMode(){ return viewKinds.ev && viewKinds.td ? 'all' : (viewKinds.ev ? 'ev' : 'td'); }
function viewReset(){ filterCats = null; viewKinds = { ev: true, td: true }; }
function viewPersist(){
  if(PEER) return;
  try{
    if(viewIsDefault()) localStorage.removeItem(viewStoreKey());
    else localStorage.setItem(viewStoreKey(), JSON.stringify({ v: 1, ev: viewKinds.ev, td: viewKinds.td, cats: filterCats === null ? null : [...filterCats] }));
  }catch(_){}
}
//  데이터가 들어온 뒤(부팅, 새로 받기) 한 번: 기억해 둔 보기를 되살린다. 없어진 과제는 뺀다. 선택 없음은 되살리지 않는다(빈 달력으로 시작하지 않게).
function viewRestore(){
  viewReset();
  if(PEER) return;
  let o = null;
  try{ o = JSON.parse(localStorage.getItem(viewStoreKey()) || 'null'); }catch(_){ o = null; }
  if(!o || typeof o !== 'object') return;
  viewKinds.ev = o.ev !== false; viewKinds.td = o.td !== false;
  if(!viewKinds.ev && !viewKinds.td) viewKinds.ev = true;
  if(Array.isArray(o.cats)){
    const have = new Set(state.categories.map(c => c.id)), keep = o.cats.filter(id => have.has(id));
    if(keep.length){ filterCats = new Set(keep); filterNormalize(); }
  }
}

//  ⚲ 보기 단추(공용 부품): 개인, 과제 탭 보기(#filterbar)가 쓴다(근태 주간 목록 보기 #awFb 는 월별 주간보고 F23 으로 걷었다).
//  묶음(bar) 안에 단추가 없을 때만 만들고(팝업이 열린 채 다시 불려도 단추를 갈아 끼우지 않는다), 요약 글자와 강조만 바꾼다.
function fbBtnEnsure(bar, id){
  if(!bar.querySelector('.fb-btn')){
    bar.innerHTML = `<button type="button" class="fb-btn" id="${id}" aria-haspopup="dialog" aria-expanded="false"><span class="pl">⚲ 보기</span><span class="pv"></span>${FB_CARET}</button>`;
  }
  return bar.querySelector('.fb-btn');
}
//  sum = 단추 요약(처음 상태면 '전체'), filtered = 처음 상태가 아님(강조), what = 팝업 제목(title 앞말)
function fbBtnSet(btn, sum, filtered, what){
  const pv = btn.querySelector('.pv'); if(pv.textContent !== sum) pv.textContent = sum;
  btn.classList.toggle('filtered', filtered);
  btn.setAttribute('aria-label', '보기, ' + sum);
  btn.title = what + ': ' + sum;
}
function renderFilterbar(){
  const bar = $('#filterbar'); if(!bar) return;
  fbBtnSet(fbBtnEnsure(bar, 'fbBtn'), viewSummary(), !viewIsDefault(), '달력에 보일 것');
  if(FB.pop){ filterSyncPop(); filterFillList(false); }
}

/* 팝업 */
function filterPopOpen(focusTo){
  const bar = $('#filterbar'), btn = bar && bar.querySelector('.fb-btn'); if(!btn) return;
  if(FB.pop) filterPopClose(false);
  if(panelSheetOpen) closeSheet();   // 좁은 창에서 아래 시트가 열려 있으면 팝업을 가린다. 보기를 고르려는 것이니 시트를 먼저 닫는다
  const pop = document.createElement('div');
  pop.className = 'fb-pop'; pop.id = 'fbPop';
  pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '달력에 보일 것');
  pop.innerHTML = popHeadHtml('달력에 보일 것', '<button type="button" class="fb-lk" data-act="reset">처음대로</button>', 'vp-head')
    + `<div class="vp-sec"><div class="vp-h">기록 종류</div>`
    + `<div class="seg vp-seg" role="group" aria-label="기록 종류"><button type="button" class="seg-b" data-vk="all">전체</button><button type="button" class="seg-b" data-vk="ev">일정</button><button type="button" class="seg-b" data-vk="td">할 일</button></div></div>`
    + `<div class="vp-sec vp-cats"><div class="vp-h">과제</div>`
    + fbListMarkup('fbList', '과제 검색', '과제', true) + `</div>`;
  bar.appendChild(pop);
  Object.assign(FB, { pop, q: pop.querySelector('.fb-q'), lb: pop.querySelector('.fb-opts'), items: [], act: -1, actId: null });
  btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-controls', 'fbPop');
  filterSyncPop();
  filterPopPlace(false);   // 채우기 전에 먼저 자리를 잡는다. 자리 없는 팝업이 화면 밖으로 삐져 있는 동안 목록 채우기가 창을 가로로 밀어 320px 에서 44px 가로 스크롤이 남았다(2026-11-03 화면 점검 V1)
  filterFillList(true);
  filterPopPlace(true);   // 목록을 채운 뒤에 높이를 잰다(내용만큼)
  (focusTo === 'list' ? FB.lb : FB.q).focus({ preventScroll: true });
}
//  고른 기록 종류 단추를 지금 보기에 맞춘다(켜고 끄는 동안 팝업을 다시 만들지 않는다). 막는 칸은 없다.
function filterSyncPop(){
  const p = FB.pop; if(!p) return;
  const m = viewKindMode();
  p.querySelectorAll('[data-vk]').forEach(b => { const on = b.dataset.vk === m; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  const r = p.querySelector('[data-act="reset"]'); if(r) r.disabled = viewIsDefault();
}
//  자리: 버튼 아래(묶음 기준 absolute). 쓸 수 있는 폭(창 폭)이 480 미만이면 좌우 8px 만 남기고 꽉 찬 시트. 목록 높이는 열 때 한 번 정한다(검색 중 출렁이지 않게)
//  ★ 열 때(sizeList=true)와 창 폭이 실제로 바뀐 때만 부른다(docs/POPUP-PLACEMENT.md). 고르는 동안 단추의 요약 글자가 길어져
//    막대 크기가 바뀌어도 다시 붙이지 않는다(FEEDBACK-1126 F5). 그때 잰 창 폭을 FB.vw 에 둔다(filterPopReplace 가 본다).
//  보기 팝업 자리(개인 보기): 단추 아래 4px, 폭 340px(창 폭 480 미만이면 좌우 8px 만 남긴 시트), 창 오른쪽을 넘으면 당긴다.
//  box = 팝업이 absolute 로 달린 묶음의 사각형(개인 보기), null 이면 화면 기준(position:fixed). 반환: 잰 창 폭
function fbPopAt(pop, btn, box){
  const VW = document.documentElement.clientWidth, narrow = VW < 480, o = box || { left: 0, top: 0, bottom: 0 };
  pop.classList.toggle('sheet', narrow);
  const bt = btn ? btn.getBoundingClientRect() : o;
  const w = Math.min(narrow ? VW - 16 : 340, VW - 16), x = Math.max(8, Math.min(bt.left, VW - w - 8));
  pop.style.width = w + 'px'; pop.style.left = (x - o.left) + 'px'; pop.style.top = (bt.bottom - o.top + 4) + 'px';
  return VW;
}
function filterPopPlace(sizeList){
  const bar = $('#filterbar'), pop = FB.pop; if(!pop || !bar) return;
  const btn = bar.querySelector('.fb-btn'), g = bar.getBoundingClientRect(), bt = btn ? btn.getBoundingClientRect() : g;
  FB.vw = fbPopAt(pop, btn, g);
  const narrow = FB.vw < 480;
  if(sizeList){
    FB.lb.style.height = '0px';
    const fixed = pop.offsetHeight;   // 목록을 뺀 나머지(머리, 기록 종류, 검색칸)
    FB.lb.style.height = '';
    const avail = window.innerHeight - bt.bottom - fixed - 24;
    const cap = Math.max(96, Math.min(narrow ? 240 : 190, avail));
    FB.lb.style.height = Math.min(FB.lb.scrollHeight, cap) + 'px';   // 내용만큼, 상한까지(과제가 적으면 빈 공간을 남기지 않는다. 연 뒤에는 검색해도 높이를 바꾸지 않는다)
  }
  fbColhSync(FB);
}
function filterPopClose(ret){
  if(!FB.pop) return;
  const btn = $('#filterbar .fb-btn');
  FB.pop.remove();
  Object.assign(FB, { pop:null, q:null, lb:null, items:[], act:-1, actId:null });
  if(btn){ btn.setAttribute('aria-expanded', 'false'); btn.removeAttribute('aria-controls'); if(ret) btn.focus(); }
}
//  개인 보기 팝업의 과제 목록 출처(다른 사람 일정 보기 팝업도 이것). 순서: 내 과제 순서(state.categories, 공식, 일반, 기본 묶음)와 묶음 머리.
//  기록 수 순은 기록을 넣을 때마다 자리가 바뀌어 버렸다(docs/CATEGORY-LIST-GROUPS.md). 0건은 제자리에서 흐리게(zero), 구분선 없음.
//  숫자는 일정과 할 일(과제 관리 목록과 같은 셈, docs/CAT-COUNTS-SPLIT.md).
const FB_SRC = {
  idp: 'fbo-',
  rows(q){
    //  찾기는 표시 이름과 통상명칭 둘 다로(구조 26, SAME-NAME-IDENT 결정 9)
    const m = catUsageMap(), hit = state.categories.filter(c => !q || catHit(c, q));
    const row = c => { const v = m.get(c.id) || { ev: 0, td: 0 };
      return { kind: 'opt', id: c.id, name: c.name, ident: catIdent(c), n: v.ev + v.td, ev: v.ev, td: v.td, dot: c.color, tip: catUsageTip(catLabel(c), v), on: filterCats === null || filterCats.has(c.id) }; };
    return catGroupWithHeads(hit, catGroupRank).map(r => r.head ? Object.assign({ kind: 'head' }, r.head) : row(r.item));
  },
  none(){ return state.categories.length ? '일치하는 과제 없음' : '과제 없음'; },
  canAll(){ return !(filterCats === null || !state.categories.length); },
  canNone(){ return !((filterCats !== null && filterCats.size === 0) || !state.categories.length); },
  toggle(id){ filterToggleCat(id); },
  setAll(on){ filterCats = on ? null : new Set(); },
  apply(){ filterApply(); },
};
FB.src = FB_SRC;
function filterFillList(initial){ fbFill(FB, initial); }
function bindFilterbar(){
  const bar = $('#filterbar'); if(!bar) return;
  bar.addEventListener('click', ev => {
    const t = ev.target;
    if(FB.pop && FB.pop.contains(t)){
      if(t.closest('[data-popx]')){ filterPopClose(true); return; }
      const kb = t.closest('[data-vk]');
      if(kb){ viewSetKind(kb.dataset.vk); filterApply(); kb.focus({ preventScroll: true }); return; }   // 기록 종류 단추: 팝업은 그대로 두고 상태만 바꾼다
      const lk = t.closest('.fb-lk');
      if(lk && !lk.disabled && lk.dataset.act === 'reset'){ viewReset(); filterApply(); FB.q.focus({ preventScroll: true }); return; }   // 누른 단추가 꺼지니 포커스는 검색칸으로
      fbListClick(FB, t);   // [전체 선택] [전체 해제], 과제 줄(공용 고르기 목록)
      return;
    }
    if(t.closest('.fb-btn')){ if(FB.pop) filterPopClose(true); else filterPopOpen('q'); return; }
  });
  bar.addEventListener('mousemove', ev => fbListHover(FB, ev));
  bar.addEventListener('input', ev => {
    if(!FB.pop || ev.target !== FB.q) return;
    fbListInput(FB);
  });
  bar.addEventListener('keydown', ev => {
    if(ev.isComposing || ev.keyCode === 229) return;   // 한글 조합 중 Enter, 화살표는 조합 확정에 쓴다
    const t = ev.target;
    //  여기서 처리한 키는 전역 단축키(Esc 로 창 닫기, Home/End 오늘로, 화살표 이동)로 번지지 않게 막는다
    const done = () => { ev.preventDefault(); ev.stopPropagation(); };
    if(t.classList && t.classList.contains('fb-btn') && ev.key === 'ArrowDown'){ done(); filterPopOpen('q'); return; }
    if(FB.pop && FB.pop.contains(t)){ fbPopKey(FB, ev, filterPopClose); return; }
  });
  fbPopOutsideBind(FB, () => bar.querySelector('.fb-btn'), filterPopClose);
  //  창 폭이 바뀌면 팝업 자리를 다시 잡는다. 막대 크기만 바뀐 것(단추 요약 글자가 길어짐)은 다시 잡지 않는다(docs/POPUP-PLACEMENT.md)
  const filterPopReplace = () => { if(FB.pop && document.documentElement.clientWidth !== FB.vw) filterPopPlace(false); };
  window.addEventListener('resize', filterPopReplace);
  if(typeof ResizeObserver === 'function'){
    const ro = new ResizeObserver(filterPopReplace);
    ro.observe(bar); const tb = bar.closest('.topbar'); if(tb) ro.observe(tb);
  }
}

//  보기 팝업 바깥(공용): 바깥을 누르거나 포커스가 바깥으로 가면 닫는다(포커스는 옮겨 간 자리에 둔다). S.pop = 열린 팝업, btnOf() = 연 단추
function fbPopOutsideBind(S, btnOf, close){
  document.addEventListener('pointerdown', ev => {
    if(!S.pop) return;
    const t = ev.target, btn = btnOf();
    if(S.pop.contains(t) || (btn && btn.contains(t))) return;
    close(false);
  }, true);
  document.addEventListener('focusin', ev => {
    if(!S.pop) return;
    if(S.pop.contains(ev.target) || ev.target === btnOf()) return;
    close(false);
  });
}

// 월 보기 밀도(설정): 'fixed'(고정·현행) | 'dense'(촘촘히) | 'expand'(펼침·스크롤). 기본 고정.
//  ★ P4(docs/PEER-VIEW-FULL.md) — 열람 창(PEER)은 **자기 밀도**를 따로 기억하고 기본이 「펼침」이다.
//    · 키가 따로인 이유: iframe 은 부모와 같은 출처라 localStorage 를 **함께 쓴다.** 같은 키면 열람 창에서
//      고른 밀도가 내 화면 밀도를 덮는다(다음에 위젯을 켜면 내 달력이 바뀌어 있다).
//    · 기본이 다른 이유: 열람 창은 그 사람 일정을 **다 보려고** 여는 창인데, 모달 안이라 칸이 작아
//      「고정」이면 금방 「+N」 으로 접힌다(사용자 요구 3). 내 화면 기본(고정)은 그대로다.
//    · 함수로 고르는 이유(상수가 아니라): 이 자리보다 먼저 도는 렌더가 있으면 const 는 TDZ 로 부팅을 끊는다
//      (__peerToldAt 이 실제로 그랬다 — 2026-09-03).
function calDensityKey(){ return PEER ? 'tc_peerDensity' : 'tc_calDensity'; }
function calDensityDefault(){ return PEER ? 'expand' : 'fixed'; }
function calDensity(){
  try{ const v = localStorage.getItem(calDensityKey()); return (v === 'fixed' || v === 'dense' || v === 'expand') ? v : calDensityDefault(); }
  catch(_){ return calDensityDefault(); }
}
function setCalDensity(v){
  const val = (v === 'fixed' || v === 'dense' || v === 'expand') ? v : calDensityDefault();
  try{ localStorage.setItem(calDensityKey(), val); }catch(_){}
  if(PEER){ try{ document.querySelectorAll('#peerBanner input[name="peerDensity"]').forEach(r => { r.checked = (r.value === val); }); }catch(_){} }
  renderGrid();
}
//  P4 — 열람 띠의 밀도 전환 마크업. 문구는 상수뿐이라(남의 DB 문자열 없음) 이스케이프할 것이 없다.
function peerDensityHtml(){
  const cur = calDensity();
  const opts = [['fixed', '고정'], ['dense', '촘촘히'], ['expand', '펼침']];
  return '<span class="peer-dens" role="radiogroup" aria-label="월 보기 밀도(이 창에만 적용)">밀도'
    + opts.map(([v, t]) => `<label class="check"><input type="radio" name="peerDensity" value="${v}"${cur === v ? ' checked' : ''}> ${t}</label>`).join('')
    + '</span>';
}
// 월간/주간 보기(docs/PERSONAL-PEER-WEEK-VIEW.md): 내 창(tc_calView)과 열람 창(tc_peerView)을 따로 기억한다(기본 월간).
// 주간 보기는 과제 탭(pcWeekRange)과 같이 월요일부터 일요일까지 1주(7일)를 한 줄에 펼친다.
function calViewKey(){ return PEER ? 'tc_peerView' : 'tc_calView'; }
function calViewDefault(){ return 'month'; }
function calView(){
  try{ const v = localStorage.getItem(calViewKey()); return (v === 'month' || v === 'week') ? v : calViewDefault(); }
  catch(_){ return calViewDefault(); }
}
function calWeekRange(anchor){
  const ds = /^\d{4}-\d{2}-\d{2}$/.test(anchor || '') ? anchor : todayYmd();
  const w = calViewWeek(ds);
  return { from: w.mon, to: w.sun, weeks: 1 };
}
//  제목은 월간도 주간도 "YYYY년 M월" 이다. 주간은 그 주 월요일이 든 달(docs/NAV-LAYOUT-C.md). 그래서 보기를 바꿔도 제목 폭이 같다.
function calTitleLabel(){
  if(calView() !== 'week') return `${view.y}년 ${view.m+1}월`;
  const a = parseYmd(calWeekRange(selectedDate).from);
  return `${a.getFullYear()}년 ${a.getMonth()+1}월`;
}
//  제목 칸 최소 폭: 그 해 1월부터 12월까지 "YYYY년 M월" 을 이 칸의 실제 글꼴로 재서 가장 넓은 폭(올림). 글꼴이 바뀌면(좁은 폭 규칙) 다시 잰다.
//  화면 밖 span 에 글꼴만 복사해 재므로 깜빡이지 않는다. 폭이 바뀌었으면 true.
const TITLE_W = new Map();
function fitTitleMinWidth(el, year){
  if(!el || !el.isConnected) return false;
  const cs = getComputedStyle(el), y = String(year || new Date().getFullYear());
  const key = [cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle, cs.letterSpacing, y].join('|');
  let w = TITLE_W.get(key);
  if(w === undefined){
    const sp = document.createElement('span'), st = sp.style;
    st.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;pointer-events:none';
    st.fontFamily = cs.fontFamily; st.fontSize = cs.fontSize; st.fontWeight = cs.fontWeight; st.fontStyle = cs.fontStyle; st.letterSpacing = cs.letterSpacing;
    document.body.appendChild(sp);
    w = 0;
    for(let m = 1; m <= 12; m++){ sp.textContent = y + '년 ' + m + '월'; w = Math.max(w, sp.getBoundingClientRect().width); }
    sp.remove();
    if(w > 0) TITLE_W.set(key, w);
  }
  if(!(w > 0)) return false;
  const pad = cs.boxSizing === 'border-box' ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0) : 0;
  const v = Math.ceil(w + pad) + 'px';
  if(el.style.minWidth === v) return false;
  el.style.minWidth = v; return true;
}
function fitCalTitle(){
  const t = $('#btnTitle'); if(!t) return;
  const m = /^(\d{4})/.exec(t.textContent || '');
  fitTitleMinWidth(t, m ? m[1] : null);
}
//  글꼴이 늦게 바뀌거나(웹폰트) 창 폭 규칙으로 글꼴 크기가 바뀌면 다시 잰다(같은 글꼴이면 캐시라 비용이 없다)
//  제목 칸은 개인 탭과 과제 탭이 같이 쓰는 #btnTitle 하나다(공유 이동 줄, navSync). 그래서 재는 곳도 하나다.
function fitTitlesAgain(){ fitCalTitle(); }
window.addEventListener('resize', fitTitlesAgain);
try{ if(document.fonts && document.fonts.ready) document.fonts.ready.then(fitTitlesAgain); }catch(_){}
//  개인 달력의 주간 표시(body.cal-week, 개인 칸 CSS 가 쓴다). 상단바 이동 줄의 글자와 눌림은 navSync 가 지금 탭을 보고 맞춘다.
function syncCalViewSeg(){
  document.body.classList.toggle('cal-week', calView() === 'week');
  navSync();
}
/* ── 공유 이동 줄(docs/TOPBAR-NAV-SEARCH.md, 2026-11-18) ──────────────────────────────
 *  상단바의 .nav(#btnPrev, #btnToday, #btnNext, #btnTitle 과 #jumpMonth, #calViewSeg)는 개인 탭과 과제 탭이 같은 DOM 하나를 쓴다.
 *  두 탭의 상단바 자리와 마진이 1px 도 다르지 않게 하려는 것이다(사용자 결정). 근태 탭도 2026-11-26 부터 같은 줄을 쓴다:
 *  [월간 | 주간] 자리에 [일간 | 주간 | 월간](#atKindTop), 이동과 제목은 근태 일간 달력(atMove, atToday). 근태 화면 안의 둘째 이동 줄은 없앴다.
 *  ★ 단추, 단축키, 연월 바로 이동은 아래 nav* 함수 한 곳에서 지금 탭(PCAL.tab)을 보고 가른다. 개인이면 예전 그대로
 *    stepCal, goToday, setCalView 이고, 과제 탭이면 과제 달력의 pcMove, pcToday, pcSetView 다.
 *  ★ 제목 글자는 두 탭이 같은 규칙("YYYY년 M월", 주간은 그 주 월요일이 든 달)이라 폭이 같다. 최소 폭 재기(fitCalTitle)도 하나다. */
//  PCAL 은 이 함수들보다 뒤에서 만든다. 부팅 중 그리기가 먼저 부르면 개인으로 본다.
function navPcOn(){ try{ return PCAL.tab === 'project'; }catch(_){ return false; } }
function navAtOn(){ try{ return PCAL.tab === 'attend'; }catch(_){ return false; } }
function navIsWeek(){ if(navAtOn()) return false; return navPcOn() ? PCAL.view === 'week' : calView() === 'week'; }
//  제목, [월간 | 주간] 눌림, ◀ ▶ 의 이름과 title, 검색 단추 title 을 지금 탭에 맞춘다. 개인은 renderGrid, 과제는 pcRender 가 부른다.
function navSync(){
  const at = navAtOn(), pc = !at && navPcOn(), wk = navIsWeek();
  document.querySelectorAll('#calViewSeg [data-calview]').forEach(b => {
    const on = b.dataset.calview === (wk ? 'week' : 'month');
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const prev = document.getElementById('btnPrev'), next = document.getElementById('btnNext');
  if(prev){ prev.title = wk ? '이전 주 (←)' : '이전 달 (←)'; prev.setAttribute('aria-label', wk ? '이전 주' : '이전 달'); }
  if(next){ next.title = wk ? '다음 주 (→)' : '다음 달 (→)'; next.setAttribute('aria-label', wk ? '다음 주' : '다음 달'); }
  const t = document.getElementById('btnTitle');
  if(t){ const lb = at ? atRangeLabel() : pc ? pcRangeLabel() : calTitleLabel(); if(t.textContent !== lb) t.textContent = lb; }
  fitCalTitle();
  //  근태: [일간 | 주간 | 월간] 눌림, 날짜 이동이 없는 화면(월간, 보고 화면)이면 이동 단추와 제목을 자리를 남기고 감춘다
  document.body.classList.toggle('at-nodate', at && !atNavDate());
  navPerSync();   // 그 자리 위의 기간 단추(근태 월간 실적)
  if(at) atKindSync();
  else { const sm = document.getElementById('atMonSum'); if(sm) sm.classList.add('hidden'); }   // 근태 합계는 근태 탭에서만(돌아오면 atSyncScreen 이 다시 정한다)
  const sb = document.getElementById('btnSearch');
  if(sb) sb.title = at ? '보고 검색 (일간 보고, 주간 보고)' : pc ? '과제 일정 검색 (제목, 장소, 메모)' : '검색 (제목, 메모, 과제)';
}
//  근태 월간(F13): 이동 단추와 제목이 숨은 자리(#navPer)에 월간 실적 단추가 보인다. 보고 화면(일간 보고, 주간 보고 편집)이 열린 동안은 숨는다.
//  주간은 F23(2026-11-27)부터 월별 화면이라 일간처럼 ‹ 오늘 › 제목이 보인다(F14 의 보기 단추 #awFb 는 걷었다).
function navPerSync(){
  const at = !ATTENDWIN && navAtOn() && ATT.screen === 'month', act = document.getElementById('asActBtn');
  if(act) act.classList.toggle('hidden', !(at && ATT.kind === 'sum'));
  navPerPlace();
  try{ asPopSync(); }catch(_){}   // 부팅 중 그리기가 띄움 칸 상태보다 먼저 부를 수 있다
}
//  기간 자리의 높이를 이동 단추 줄 하나에 맞춘다. 좁은 창(440px 아래)은 이동 줄이 두 줄(숨은 보기 단추 #filterbar 가 둘째 줄)이라
//  위아래 끝(top 0, bottom 0)에 걸면 단추가 두 줄 가운데로 내려가 [일간 | 주간 | 월간]과 어긋난다(2026-11-26 380px 실측 18px). 탭을 바꿀 때와 창 크기가 바뀔 때.
function navPerPlace(){
  const per = document.getElementById('navPer'), prev = document.getElementById('btnPrev');
  if(!per || !prev || !document.body.classList.contains('at-nodate')) return;
  const t = prev.offsetTop + 'px', h = prev.offsetHeight + 'px';
  if(per.style.top !== t) per.style.top = t;
  if(per.style.height !== h) per.style.height = h;
}
function navPrev(){ if(navAtOn()) atNavMove(-1); else if(navPcOn()) pcMove(-1); else stepCal(-1); }
function navNext(){ if(navAtOn()) atNavMove(1); else if(navPcOn()) pcMove(1); else stepCal(1); }
function navToday(){ if(navAtOn()) atNavMove(0); else if(navPcOn()) pcToday(); else goToday(); }
function navSetView(v){
  if(navPcOn()){ pcSetView(v); return; }
  if(v !== calView()) setCalView(v);
}
//  ←, →, PageUp, PageDown, Home(창이나 입력 칸이 아닐 때). 근태 탭은 따로 atKeyNav 가 받는다.
function navKey(key){
  if(key === 'ArrowLeft' || key === 'PageUp') navPrev();          // PageUp/Down도 월/주 이동(예측 가능한 단축키)
  else if(key === 'ArrowRight' || key === 'PageDown') navNext();
  else if(key === 'Home') navToday();
}
//  연월 바로 이동 칸(#jumpMonth)의 값: 지금 탭의 제목 달.
function navJumpValue(){
  if(navAtOn()) return (ATT.anchor || todayYmd()).slice(0, 7);
  if(!navPcOn()) return `${view.y}-${pad(view.m+1)}`;
  const m = /^(\d{4})년 (\d{1,2})월$/.exec(pcRangeLabel());
  return m ? m[1] + '-' + pad(+m[2]) : PCAL.anchor.slice(0, 7);
}
//  연월 바로 이동. 주간이면 지금 날짜의 일(日)을 그 달 안으로 맞춰 그 주로 간다(개인과 과제가 같은 규칙).
function navJumpTo(y, m0){
  const dim = new Date(y, m0 + 1, 0).getDate();
  if(navAtOn()){ if(atNavDate()){ ATT.anchor = ymd(new Date(y, m0, 1)); atLoadMonth(); } return; }
  if(navPcOn()){
    PCAL.anchor = PCAL.view === 'week' ? ymd(new Date(y, m0, Math.min(parseYmd(PCAL.anchor).getDate(), dim))) : ymd(new Date(y, m0, 1));
    pcRender(); pcLoad();
    return;
  }
  view = {y, m: m0};
  if(calView() === 'week'){
    selectedDate = ymd(new Date(y, m0, Math.min(parseYmd(selectedDate).getDate(), dim)));
    focusDs = selectedDate;
  }
  renderGrid();
}
function setCalView(v){
  const val = (v === 'month' || v === 'week') ? v : calViewDefault();
  try{ localStorage.setItem(calViewKey(), val); }catch(_){}
  if(val === 'week'){
    const sd = parseYmd(selectedDate);
    const sdShown = !!document.querySelector('#grid .cell[data-date="' + selectedDate + '"]');   // 월 화면에 보이던 다른 달 칸을 골라 둔 경우(stay)
    if(sdShown){ view = { y: sd.getFullYear(), m: sd.getMonth() }; }
    else if(sd.getFullYear() !== view.y || sd.getMonth() !== view.m){
      const tY = todayYmd(), td = parseYmd(tY);
      selectedDate = (td.getFullYear() === view.y && td.getMonth() === view.m) ? tY : `${view.y}-${pad(view.m + 1)}-01`;
      focusDs = selectedDate;
    }
  } else {
    const sd = parseYmd(selectedDate);
    view = { y: sd.getFullYear(), m: sd.getMonth() };
  }
  renderWeekdays();
  renderGrid();
  renderPanel();
}
function renderGrid(){
  const dens = calDensity();
  syncCalViewSeg();   // 제목 글자와 최소 폭(fitCalTitle)도 여기서 맞춘다(navSync). 과제 탭이 보이는 동안 개인 달력을 다시 그려도 제목은 과제 달력 것이다
  renderWeekdays();
  if(!SUBWIN) document.title = `수행과제 캘린더 (${view.y}년 ${view.m+1}월)`;   // 열람 창의 제목은 보는 사람 이름이다(openPeerSchedule). 관리 창은 adminWinBoot
  //  S2/S3 — 나란히 보기: 왼쪽(#grid) = 그 사람 기록만(일정·기간·반복·할 일) · 오른쪽(#gridMine) = 내 겹 일정만(할 일 없음).
  //    ★ 같은 그리기 함수를 달력마다 한 번씩 부른다 — 칸·칩·레인·「+N」 규칙이 두 달력에서 갈라질 수 없게(코드가 하나다).
  //    ★ 겹쳐 보기(기본)는 예전과 같은 호출 하나(pick 없음 · 할 일 · roving)라 #grid 출력이 바이트 단위로 같다(S11).
  const side = peerSide();
  //  내 창과 열람 창(PEER) 모두 주 단위 기간 막대(renderMonthBars, docs/PEER-RANGE-BARS.md 시안 B)로 그린다.
  //  주간이면 과제별 줄(renderWeekRows, docs/PERSONAL-PEER-WEEK-VIEW.md). 나란히 보기는 왼쪽 상대, 오른쪽 나로 같은 규칙.
  const wk = calView() === 'week';
  if(wk) renderWeekRows($('#grid'), side ? 'peer' : 'all');
  else renderMonthBars($('#grid'), dens, side ? (e => !e._mine) : null, { todos: true, roving: true, sideOvl: side });
  const gm = document.getElementById('gridMine');
  if(gm){
    if(side && wk) renderWeekRows(gm, 'mine');
    else if(side) renderMonthBars(gm, dens, e => !!e._mine, { todos: false, roving: false, sideOvl: true });
    else if(gm.firstChild) gm.innerHTML = '';   // 겹쳐 보기로 돌아오면 오른쪽 달력은 비운다(감춰진 채 남은 칩이 없게)
  }
  peerSyncRows();                      // S4 — 같은 주 줄 높이 맞춤(나란히 보기 · 좌우일 때만, 아니면 인라인 높이를 걷는다)
  fitChips();                          // 막대 달력은 펼침에서도 그리기 한도 밖 기록의 +N 을 단다(fitBars)
}

/* ---------- 개인 월간 기간 막대(내 창, docs/PERSONAL-IMPROVE-PLAN.md 결정 1~4) ----------
   과제 탭(pcLayoutWeek, pcMonthCap, pcEvHtml, pcRenderMonth)과 같은 짜임이다: 주마다 한 줄 격자, 칸은 줄 전체를 덮고,
   기록은 차선 행에 놓여 여러 날이면 칸을 가로지른다. 다른 점은 셋이다.
     1) 하루 기록도 차선에 든다(예전 칸별 칩의 backfill 과 같다). 여러 날 막대를 먼저 놓고, 하루 기록은 그 칸의 빈 차선을 위부터 채운다.
     2) 보이는 차선 수를 칸마다 정한다(pmFitWeek). 다 들어가는 칸은 다 보이고, 넘치는 칸만 +N 자리를 남긴다.
       막대는 덮는 칸 모두에서 보일 때만 보인다(한 칸에서 숨으면 그 막대는 덮는 칸 모두의 +N 에 든다).
     3) 높이를 잴 수 없으면(그리기 전, jsdom) 전부 보인다(예전 fitChips 와 같다).
   pcMonthCap 은 인자 둘(높이, 차선 수) 계약이 시험으로 묶여 있어(메모 표시와 무관) 치수가 다른 같은 꼴 pmMonthCap 을 따로 둔다. */
const PM_LANE = 21, PM_HEAD = 27, PM_MORE = 18, PM_PADB = 4;   // 차선(19 + 사이 2), 머리(칸 위 여백 5 + 날짜 22), +N 줄(16 + 사이 2), 아래 여백
function pmMonthCap(weekH, lanes){
  const all = Math.floor((weekH - PM_HEAD - PM_PADB) / PM_LANE);
  if(lanes <= Math.max(1, all)) return lanes;
  return Math.max(1, Math.floor((weekH - PM_HEAD - PM_MORE - PM_PADB) / PM_LANE));
}
//  한 주(from 부터 7일)의 차선 배치(순수 함수). items: {s, e, key, ...}(s~e 는 그 기록이 차지하는 날짜). cmp: 하루 기록끼리의 순서.
//  출력은 과제 탭 pcLayoutWeek 와 같은 조각(x, c0~c1 칸, 잘림 cl/cr, 차선 lane)에 multi(여러 날)와 차선 수.
function pmLayoutWeek(items, from, cmp){
  const to = addDays(from, 6);
  const its = (items || []).filter(x => x.s <= to && x.e >= from).map(x => ({ x,
    c0: x.s < from ? 0 : diffDays(from, x.s), c1: x.e > to ? 6 : diffDays(from, x.e),
    cl: x.s < from, cr: x.e > to, multi: x.s !== x.e, lane: 0 }));
  const multi = its.filter(i => i.multi).sort((a, b) => (a.x.s < b.x.s ? -1 : a.x.s > b.x.s ? 1 : 0)
    || (a.x.e > b.x.e ? -1 : a.x.e < b.x.e ? 1 : 0) || (a.x.key < b.x.key ? -1 : a.x.key > b.x.key ? 1 : 0));
  const single = its.filter(i => !i.multi).sort((a, b) => (a.c0 - b.c0) || (cmp ? cmp(a.x, b.x) : 0));
  const occ = [];   // occ[차선][칸] = 차지됨
  const place = it => {
    let l = 0;
    while(occ[l] && occ[l].slice(it.c0, it.c1 + 1).some(Boolean)) l++;
    if(!occ[l]) occ[l] = [false, false, false, false, false, false, false];
    for(let c = it.c0; c <= it.c1; c++) occ[l][c] = true;
    it.lane = l;
  };
  multi.forEach(place); single.forEach(place);
  return { items: multi.concat(single), lanes: occ.length };
}
//  한 주 줄에서 무엇을 보일지(순수 함수). items: {c0, c1, lane}, weekH: 줄 높이(0 이면 모름), extra: 칸별 그리지 않은 기록 수.
//  출력: vis(항목별 보임), cap(칸별 보이는 차선 수, 높이를 모르면 null), hiddenBy(칸별 +N).
function pmFitWeek(items, weekH, extra){
  const ex = [0, 1, 2, 3, 4, 5, 6].map(c => Number((extra || [])[c]) || 0);
  const vis = (items || []).map(() => true);
  if(!(weekH > 0)) return { vis, cap: null, hiddenBy: ex };
  const top = [0, 0, 0, 0, 0, 0, 0];
  for(const it of items) for(let c = it.c0; c <= it.c1; c++) top[c] = Math.max(top[c], it.lane + 1);
  const capMore = pmMonthCap(weekH, Infinity);
  const cap = top.map((t, c) => ex[c] ? Math.min(pmMonthCap(weekH, t), capMore) : pmMonthCap(weekH, t));
  let hiddenBy = ex;
  for(let guard = 0; guard < 16; guard++){
    items.forEach((it, i) => { let m = Infinity; for(let c = it.c0; c <= it.c1; c++) m = Math.min(m, cap[c]); vis[i] = it.lane < m; });
    hiddenBy = ex.slice();
    items.forEach((it, i) => { if(!vis[i]) for(let c = it.c0; c <= it.c1; c++) hiddenBy[c]++; });
    let changed = false;
    for(let c = 0; c < 7; c++) if(hiddenBy[c] > 0 && cap[c] > capMore){ cap[c] = capMore; changed = true; }
    if(!changed) break;
  }
  return { vis, cap, hiddenBy };
}
//  이 달 화면(startDs~endDs)에 그릴 기록: 일정 발생(반복 펼침)과 기한 있는 할 일. 거르는 규칙은 renderMonthGrid 와 같다.
function pmMonthItems(startDs, endDs, pick, opts){
  const out = [];
  for(const e of state.entries){
    if(!passFilter(e)) continue;
    if(pick && !pick(e)) continue;
    for(const occ of expandOccurrences(e, startDs, endDs)) out.push({ occ, s: occ._occStart, e: occ._occEnd, key: 'e:' + e.id + '|' + occ._occStart, mine: !!e._mine });
  }
  if(!opts || opts.todos !== false){
    for(const t of (state.todos || [])){
      if(!t.due) continue;
      if(!viewTodoPass(t)) continue;
      const tEnd = (t.endDate && t.endDate > t.due) ? t.endDate : t.due;
      if(tEnd < startDs || t.due > endDs) continue;
      out.push({ todo: t, s: t.due, e: tEnd, key: 't:' + t.id, mine: false });
    }
  }
  return out;
}
//  막대 하나(일정 발생 또는 할 일). 칩 모양(색 띠, 시간 점, 할 일 테두리와 동그라미, 완료, 중요 별, 반복 표시)은 예전 chipHtml, todoChipHtml 그대로이고,
//  여러 날이면 제목을 조각마다 한 번 쓰고 사흘 이상이면 오른쪽에 기간 글자, 주 경계에서 잘린 쪽은 ◂ ▸(좁은 폭에서는 CSS 가 숨긴다).
function barChipHtml(it, pos){
  const x = it.x;
  const aL = it.cl ? '<span class="chip-arrow" aria-hidden="true">◂</span>' : '';
  const spanTxt = (it.multi && it.c1 - it.c0 >= 2) ? `<span class="chip-span">${esc(fmtShort(x.s) + ' ~ ' + fmtShort(x.e))}</span>` : '';
  const aR = it.cr ? `<span class="chip-arrow" aria-hidden="true"${spanTxt ? '' : ' style="margin-left:auto"'}>▸</span>` : '';
  const geo = ` data-c0="${it.c0}" data-c1="${it.c1}" data-lane="${it.lane}" style="${pos}"`;
  const edge = (it.multi ? ' range' : '') + (it.cl ? ' cl' : '') + (it.cr ? ' cr' : '');
  if(x.todo){
    const t = x.todo, c = catById(t.categoryId), col = validColor(c && c.color);
    const star = (t.prio === 'high' && !t.done) ? ICON.starFill : '';
    const ring = it.cl ? '' : `<span class="todo-ring" style="border-color:${col}${t.done ? `;background:${col}` : ''}"></span>`;
    const span = it.multi ? `, ${t.due}~${x.e}` : '';
    return `<div class="chip chip-todo chip-bar${t.done ? ' done' : ''}${edge}" draggable="${PEER ? 'false' : 'true'}"
    data-todo="${esc(t.id)}" data-occ="${esc(t.due)}" data-kind="todo"${geo}
    aria-label="할 일${t.done ? ' 완료' : ''}: ${esc(t.text)}"
    title="할 일${t.done ? ' (완료)' : ''}: ${esc(t.text)}${c ? ', ' + esc(catLabel(c)) : ''}${span}">${aL}${ring}<span class="txt">${star}${esc(t.text)}</span>${spanTxt}${aR}</div>`;
  }
  const e = x.occ, c = catById(e.categoryId), col = validColor(c && c.color);
  const kind = e.recur ? 'recur' : ((e.endDate && e.endDate > e.date) ? 'range' : 'simple');
  const time = chipTime(e);
  const timed = (!!time && !it.multi);   // 하루 시간 일정 = 띠 + 축약 시각 + 제목(FEEDBACK-1118 3, 색 점 없음)
  const mine = !!e._mine;
  const label = `${e.recur ? ICON.repeat : ''}${esc(e.title)}`;
  const span = (e.endDate && e.endDate > e.date) ? `, ${e.date}~${e.endDate}` : '';
  const inner = timed
    ? `<span class="chip-t">${esc(chipTimeShort(e))}</span><span class="ctitle">${label}</span>`
    : `${aL}${time ? `<span class="chip-t">${esc(time)}</span>` : ''}<span class="ctitle">${label}</span>${spanTxt}${aR}`;
  //  ★ O2: 내 겹(mine)은 과제 색 인라인 style 을 안 붙인다(CSS 의 --mine-* 토큰이 칠한다).
  const styleGeo = mine ? geo : geo.replace('style="', `style="border-left-color:${col};background:${tint(col, it.multi ? 0.2 : undefined)};`);
  return `<div class="chip chip-bar${timed ? ' chip-timed' : ''}${mine ? ' chip-mine' : ''}${edge}" draggable="${(PEER || mine || kind === 'recur') ? 'false' : 'true'}"
    data-id="${esc(e.id)}" data-occ="${esc(e._occStart)}" data-kind="${kind}"${styleGeo}
    title="${mine ? '내 일정, ' : ''}${time ? esc(time) + ' ' : ''}${esc(e.title)}${c ? ', ' + esc(catLabel(c)) : ''}${span}${e.recur ? ', ' + esc(recurLabel(e)) : ''}">${inner}</div>`;
}
//  할 일 순서: 배열 순서(0.28.0, docs/ITEM-ORDER.md). 중요, 완료로 다시 세우지 않는다(달력 칸과 오른쪽 패널이 같다).
function todoZoneCmp(a, b){ return itemOrderCmp('t', a, b); }
//  칸 안 하루짜리 순서(docs/PERSONAL-PANEL.md §2.4): 일정(배열 순서) 다음 할 일(배열 순서). 할 일만 보기도 같은 순서.
//  여러 날 막대(일정과 여러 날 할 일)는 pmLayoutWeek 가 먼저 놓는다. 넘치면 일정과 할 일을 합쳐 +n개 더보기 하나(fitBars).
function pmCellCmp(a, b){
  if(!!a.todo !== !!b.todo) return a.todo ? 1 : -1;
  return a.todo ? todoZoneCmp(a.todo, b.todo) : entrySort(a.occ, b.occ);
}
function renderMonthBars(g, dens, pick, opts){
  const o = opts || { todos: true, roving: true, sideOvl: false };
  const G = calMonthGrid(view.y, view.m), startDs = G.from, weeks = G.weeks, endDs = G.to;
  const tY = todayYmd();
  const all = pmMonthItems(startDs, endDs, pick, o);
  let tabDs = focusDs || selectedDate;   // 키보드 포커스(roving tabindex) 대상 칸, renderMonthGrid 와 같은 규칙
  if(tabDs < startDs || tabDs > endDs) tabDs = (tY >= startDs && tY <= endDs) ? tY : startDs;
  if(o.roving !== false) focusDs = tabDs;
  const RCAP = dens === 'expand' ? 60 : 12;   // 그리는 차선 한도(성능). 넘는 기록은 그 칸의 +N 에 든다
  //  일정과 할 일을 한 줄 채우기 하나로 놓는다(§2.4, 할 일 구역 없음). 하루짜리는 일정 다음 할 일(각각 배열 순서). 할 일만 보기도 같은 순서
  const cmp = pmCellCmp;
  const ovlDays = (o.sideOvl || (PEER && __peerOverlay)) ? peerOverlapDays(startDs, endDs) : null;
  const mineItems = all.filter(x => x.mine);
  let html = '';
  for(let w = 0; w < weeks; w++){
    const from = addDays(startDs, w * 7);
    let L;
    //  시안 B(docs/PEER-RANGE-BARS.md): 겹쳐 보기에서 내 겹이 있으면 상대 차선(0..L0.lanes-1) 아래에 내 차선(L0.lanes..)을 따로 배치한다.
    if(!mineItems.length || !all.some(x => !x.mine)){ L = pmLayoutWeek(all, from, cmp); }
    else {
      const L0 = pmLayoutWeek(all.filter(x => !x.mine), from, cmp);
      const L1 = pmLayoutWeek(mineItems, from, cmp);
      for(const it of L1.items) it.lane += L0.lanes;
      L = { items: L0.items.concat(L1.items), lanes: L0.lanes + L1.lanes };
    }
    const cnt = [0, 0, 0, 0, 0, 0, 0], extra = [0, 0, 0, 0, 0, 0, 0];
    for(const it of L.items) for(let c = it.c0; c <= it.c1; c++){ cnt[c]++; if(it.lane >= RCAP) extra[c]++; }
    const nL = Math.min(L.lanes, RCAP);
    html += `<div class="gridrow" role="row" data-from="${from}" data-lanes="${nL}" data-extra="${extra.join(',')}" style="grid-template-rows:${PM_HEAD}px${nL ? ` repeat(${nL}, 19px)` : ''} minmax(0,1fr)">`;
    for(let i = 0; i < 7; i++){
      const ds = addDays(from, i), d = parseYmd(ds);
      const hol = holidayOn(ds);
      const cls = calCellCls(ds, 'cell', { m: view.m, today: tY, sel: selectedDate });
      const numCls = calNumCls(ds);
      const ovl = !!(ovlDays && ovlDays.has(ds));
      const aria = calAria(ds, tY)
        + (cnt[i] ? `, 기록 ${cnt[i]}건` : ', 기록 없음') + (ovl ? ', 시간이 겹치는 일정 있음' : '');
      const ovlDot = ovl ? '<span class="ovl-dot" role="img" aria-label="시간이 겹치는 일정이 있습니다" title="시간이 겹치는 일정이 있습니다"></span>' : '';
      html += `<div class="${cls}" data-date="${ds}" role="gridcell"${o.roving !== false ? ` tabindex="${ds === tabDs ? 0 : -1}"` : ''} aria-selected="${ds === selectedDate}" aria-label="${esc(aria)}" style="grid-column:${i + 1};grid-row:1 / -1">
      <div class="cell-top"><span class="${numCls}">${d.getDate()}</span>${ovlDot}${hol ? `<span class="hol">${esc(hol)}</span>` : ''}</div></div>`;
    }
    for(const it of L.items) if(it.lane < RCAP) html += barChipHtml(it, `grid-column:${it.c0 + 1} / ${it.c1 + 2};grid-row:${it.lane + 2}`);
    html += '</div>';
  }
  g.innerHTML = html;
  g.classList.add('bars');
  g.classList.remove('wrows');   // 주간 과제별 줄(renderWeekRows)에서 돌아오면 그 표시를 걷는다
  g.classList.toggle('dense', dens === 'dense');
  g.classList.toggle('expand', dens === 'expand');
}
//  주간 과제별 줄(docs/PERSONAL-PEER-WEEK-VIEW.md, 2026-10-30 사용자 결정). 월간은 날짜 격자(renderMonthBars) 그대로이고 주간만 이 표다.
//  왼쪽 과제 이름 칸 + 월~일 7칸. 과제마다 한 줄이고 빈 과제도 보인다(과제 탭 주간과 같다). 분류 없는 기록은 맨 아래 "분류 없음" 줄(기본 과제 "기타" 와 이름이 겹치지 않게).
//  열람 창(PEER):
//    겹쳐 보기 = 같은 DB 과제(id 'db-<uid>' 가 같다)면 상대 줄 안 아래 차선에 내 막대. 겹치지 않는 내 과제(다른 DB 과제, 개인 과제)는
//                굵은 선 아래 내 과제 줄. 내 일정 겹을 끄면 그 둘이 다 빠진다.
//    나란히 보기 = 같은 규칙을 두 표로 나눈다(part 'peer' 는 #grid, 'mine' 은 #gridMine). 같은 DB 과제는 위에 두고 양쪽 높이를 맞추며,
//                각자만 가진 과제는 굵은 선 아래(맞추지 않는다).
//  ★ 칸(.cell)과 막대(barChipHtml, .gridrow[data-from])는 월간 막대 달력과 같은 모양이라 누르기, 끌어 옮기기, 날짜 고르기가 그대로 돈다.
//    날짜 머리(.wr-hd)도 .cell 이라 키보드 포커스(roving)는 머리 줄에만 둔다(과제 줄 칸은 tabindex 없음).
//  왼쪽 과제 이름: 자르지 않고 줄을 바꾼다(12/07 사용자 지적 '가상...관제'). 이름은 표시 이름, 비면 통상명칭(projNameHtml).
//  줄 높이는 그리는 순간 정해지고 누르거나 고를 때 바뀌지 않는다(일정이 많은 줄도 원래 높다). 전체 이름은 칸의 title 에도.
function wrCatOf(it){ const x = it.occ || it.todo; return x ? x.categoryId : null; }
function wrMineKey(it){ const c = it.occ && it.occ._cat; return c && c.key ? String(c.key) : ''; }
function renderWeekRows(g, part){
  const wr = calWeekRange(selectedDate), from = wr.from, to = wr.to;
  const tY = todayYmd();
  const cmp = (a, b) => pmCellCmp(a, b);   // 일정(배열 순서) 다음 할 일(배열 순서), 월간 칸과 같다(0.28.0)
  const all = pmMonthItems(from, to, null, { todos: true });
  const theirs = all.filter(x => !x.mine), mineAll = all.filter(x => x.mine);
  const showMine = PEER && (part === 'mine' || (part === 'all' && __peerOverlay));
  const showTheirs = part !== 'mine';
  const cats = filterCats === null ? state.categories : state.categories.filter(c => filterCats.has(c.id));   // 필터가 있으면 고른 과제 줄만(빈 줄 포함)
  const mineCats = PEER ? (__peerMineCats || []) : [];
  const shared = new Set(mineCats.filter(m => m.key.startsWith('db-') && state.categories.some(c => c.id === m.key)).map(m => m.key));
  let tabDs = focusDs || selectedDate;
  if(tabDs < from || tabDs > to) tabDs = (tY >= from && tY <= to) ? tY : from;
  if(part !== 'mine') focusDs = tabDs;
  const L = (items) => pmLayoutWeek(items, from, cmp);
  let html = '<div class="wr-table" role="presentation"><div class="wr-corner">과제</div><div class="wr-days" role="row">';
  for(let i = 0; i < 7; i++){
    const ds = addDays(from, i), d = parseYmd(ds), dow = d.getDay(), hol = holidayOn(ds);
    let cls = calCellCls(ds, 'cell wr-hd', { today: tY, sel: selectedDate });   // 칸 디자인은 공용 .cal-c 블록(주말 틴트, 오늘 배지)
    if(calTone(ds)) cls += ' ' + calTone(ds);
    const aria = calAria(ds, tY);
    html += `<div class="${cls}" data-date="${ds}" role="columnheader"${part !== 'mine' ? ` tabindex="${ds === tabDs ? 0 : -1}"` : ''} aria-selected="${ds === selectedDate}" aria-label="${esc(aria)}"${hol ? ` title="${esc(hol)}"` : ''}>${CAL_DOW[dow]} <span class="num">${d.getDate()}</span></div>`;
  }
  html += '</div>';
  //  한 과제 줄. groups 를 위에서 아래로 차선을 쌓는다(앞 묶음 차선 수만큼 뒤 묶음을 내린다). minN = 나란히 보기에서 반대편과 맞출 차선 수.
  //  nm = 과제(이름과 표시 이름, 구조 26) 또는 글자('분류 없음'). 보이는 글자는 projName(표시 이름, 비면 통상명칭).
  const row = (nm, color, groups, cls, minN) => {
    const name = typeof nm === 'string' ? nm : String(nm.name || ''), ident = typeof nm === 'string' ? '' : (nm.source === 'db' ? catIdent(nm) : identNorm(nm.ident));
    const label = projName(name, ident);
    let off = 0, chips = '';
    for(const items of groups){
      const lay = L(items);
      for(const it of lay.items){ it.lane += off; chips += barChipHtml(it, `grid-column:${it.c0 + 1} / ${it.c1 + 2};grid-row:${it.lane + 2}`); }
      off += lay.lanes;
    }
    const n = Math.max(off, minN || 0, 1);
    let cells = '';
    for(let i = 0; i < 7; i++){
      const ds = addDays(from, i);
      cells += `<div class="${calCellCls(ds, 'cell wr-c', { sel: selectedDate })}" data-date="${ds}" style="grid-column:${i + 1};grid-row:1 / -1"></div>`;
    }
    return `<div class="wr-name${cls ? ' ' + cls : ''}" style="--c:${color}" title="${esc(label)}"><span>${projNameHtml(name, ident, true)}</span></div>`
      + `<div class="gridrow" role="row" data-from="${from}" style="grid-template-rows:3px repeat(${n}, 19px) minmax(4px,1fr)">${cells}${chips}</div>`;
  };
  const gap = '<div class="wr-gap" aria-hidden="true"></div>';
  const ofCat = (items, id) => items.filter(x => wrCatOf(x) === id);
  const mineOf = key => mineAll.filter(x => wrMineKey(x) === key);
  //  분류 없음 줄은 전체일 때만(FILTER-MULTI §3). 필터가 있으면 거기 들 기록이 없다.
  const etcTheirs = filterCats !== null ? [] : theirs.filter(x => { const id = wrCatOf(x); return !id || !state.categories.some(c => c.id === id); });
  const mineColor = 'var(--mine-bar)';
  if(part === 'all'){
    //  개인 창, 열람 창 겹쳐 보기: 과제 줄(같은 DB 과제면 내 막대를 아래 차선에) + 기타 + (겹이면) 내 과제 줄
    for(const c of cats) html += row(c, validColor(c.color), [ofCat(theirs, c.id), showMine && shared.has(c.id) ? mineOf(c.id) : []]);
    if(etcTheirs.length) html += row('분류 없음', 'var(--line-2)', [etcTheirs], 'etc');
  } else {
    //  나란히 보기: 같은 DB 과제를 위에(양쪽 같은 차선 수), 각자 과제를 굵은 선 아래에
    const sharedCats = state.categories.filter(c => shared.has(c.id) && (filterCats === null || filterCats.has(c.id)));   // 필터로 고른 과제만(양쪽 같은 목록이라 줄 맞춤은 그대로)
    for(const c of sharedCats){
      const n = Math.max(L(ofCat(theirs, c.id)).lanes, L(mineOf(c.id)).lanes);
      html += part === 'peer' ? row(c, validColor(c.color), [ofCat(theirs, c.id)], '', n) : row(c, validColor(c.color), [mineOf(c.id)], 'mine', n);
    }
    if(part === 'peer'){
      const own = cats.filter(c => !shared.has(c.id));
      if(sharedCats.length && own.length) html += gap;
      for(const c of own) html += row(c, validColor(c.color), [ofCat(theirs, c.id)]);
      if(etcTheirs.length) html += row('분류 없음', 'var(--line-2)', [etcTheirs], 'etc');
    }
  }
  if(showMine && (part === 'all' || part === 'mine')){
    const own = mineCats.filter(m => !shared.has(m.key));
    const etcMine = mineAll.filter(x => { const k = wrMineKey(x); return !k || !mineCats.some(m => m.key === k); });
    if((own.length || etcMine.length) && (part === 'all' || shared.size)) html += gap;
    for(const m of own) html += row(m, validColor(m.color), [mineOf(m.key)], 'mine');
    if(etcMine.length) html += row('분류 없음', mineColor, [etcMine], 'mine etc');
  }
  html += '</div>';
  g.innerHTML = html;
  g.classList.remove('bars', 'dense', 'expand');
  g.classList.add('wrows');
  if(!showTheirs) g.classList.add('wrows-mine'); else g.classList.remove('wrows-mine');
}
//  막대 달력의 +N: 줄 높이를 재서 칸마다 보이는 차선 수를 정하고(pmFitWeek) 넘친 기록을 숨긴 뒤, 그 칸의 다음 차선 자리에 +N 단추를 단다.
//  펼침은 높이로 접지 않는다(그리기 한도 밖 기록만 +N). 누르면 그 날짜를 고른다(예전 칸 안 +N 과 같다, 오른쪽 패널에 그날 전부).
function fitBars(g){
  const expand = g.classList.contains('expand');
  g.querySelectorAll('.gridrow[data-from]').forEach(wk => {
    wk.querySelectorAll('.more').forEach(b => b.remove());
    //  칸(grid-row 1 / -1)은 숨긴 차선까지 합친 높이라 줄(overflow:hidden)보다 길어져 선택 테두리 아래가 잘렸다(2026-11-05 사용자).
    //  보이는 줄 높이로 막는다. 펼침(expand)은 줄이 내용만큼 늘어나므로 막지 않는다
    const cap = (expand || !(wk.clientHeight > 0)) ? '' : wk.clientHeight + 'px';   // 높이를 모르면(숨은 화면) 막지 않는다(pmFitWeek 와 같은 규칙)
    wk.querySelectorAll(':scope > .cell').forEach(c => { c.style.maxHeight = cap; });
    const bars = [...wk.querySelectorAll('.chip-bar')];
    bars.forEach(b => { b.style.display = ''; });
    const lay = bars.map(b => ({ c0: Number(b.dataset.c0), c1: Number(b.dataset.c1), lane: Number(b.dataset.lane) }));
    const R = pmFitWeek(lay, expand ? 0 : wk.clientHeight, String(wk.dataset.extra || '').split(','));
    bars.forEach((b, i) => { if(!R.vis[i]) b.style.display = 'none'; });
    const lanes = Number(wk.dataset.lanes) || 0;
    R.hiddenBy.forEach((n, c) => {
      if(!(n > 0)) return;
      const ds = addDays(wk.dataset.from, c);
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'more'; btn.dataset.more = ds;
      btn.title = '이 날짜의 전체 기록을 옆 패널에 표시';
      btn.style.gridColumn = String(c + 1);
      btn.style.gridRow = String((R.cap ? R.cap[c] : lanes) + 2);
      btn.textContent = `+${n}`;
      const sfx = document.createElement('span'); sfx.className = 'more-x'; sfx.textContent = '개 더보기';
      btn.appendChild(sfx);
      btn.setAttribute('aria-label', `+${n}개 더보기`);
      wk.appendChild(btn);
    });
  });
}
//  막대 달력에서 누르거나 잡은 자리의 날짜: 칸 안 칩(열람 창)은 그 칸, 막대는 손가락 아래 칸(막대가 덮은 칸 안으로 자른다).
//  좌표가 없으면(키보드, 합성 이벤트) 그 주 조각의 첫 칸. 막대가 아닌 곳(칸 밖 칩)은 '' 를 돌려 data-occ 로 대체하게 한다(B4).
function chipCellDate(chip, ev){
  const cell = chip.closest('.cell');
  if(cell) return cell.dataset.date;
  const wk = chip.closest('.gridrow[data-from]');
  if(!wk) return '';
  const c0 = Number(chip.dataset.c0), c1 = Number(chip.dataset.c1);
  if(!(c0 >= 0 && c1 >= c0)) return '';
  let col = c0;
  if(ev && typeof ev.clientX === 'number' && (ev.clientX || ev.clientY)){
    const r = wk.getBoundingClientRect();
    if(r.width > 0) col = Math.floor((ev.clientX - r.left) / (r.width / 7));
  }
  col = Math.max(c0, Math.min(c1, col));
  return addDays(wk.dataset.from, col);
}
//  끌어 놓을 칸: 손가락 아래 칸. 막대가 칸 위를 덮고 있어도 그 줄의 가로 위치로 칸을 찾는다(계획 §4).
function dropCellAt(ev){
  const t = ev.target && ev.target.closest ? ev.target : null;
  if(!t) return null;
  const cell = t.closest('.cell');
  if(cell) return cell;
  const wk = t.closest('.gridrow[data-from]');
  if(!wk) return null;
  const r = wk.getBoundingClientRect();
  if(!(r.width > 0) || typeof ev.clientX !== 'number') return null;
  const col = Math.max(0, Math.min(6, Math.floor((ev.clientX - r.left) / (r.width / 7))));
  return wk.querySelector('.cell[data-date="' + addDays(wk.dataset.from, col) + '"]');
}
//  S8 — 나란히 보기의 시간 겹침 날짜(Set). 판정은 겹쳐 보기와 같은 peerTimeOverlaps(그 사람 ↔ 나 · 종일·여러 날 제외)이고,
//    입력만 「두 달력의 기록을 합친 그날 목록」 이다. passFilter 를 지나므로 과제 필터는 그 사람 쪽에만 걸린다(S11).
function peerOverlapDays(startDs, endDs){
  const byDay = {};
  for(const e of state.entries){
    if(!passFilter(e)) continue;
    for(const occ of expandOccurrences(e, startDs, endDs)){
      if(occ._occStart !== occ._occEnd || occ._occStart < startDs || occ._occStart > endDs) continue;   // 여러 날은 대상이 아니다
      (byDay[occ._occStart] = byDay[occ._occStart] || []).push(occ);
    }
  }
  const out = new Set();
  for(const d in byDay){
    const L = byDay[d];
    if(L.some(x => x._mine) && L.some(x => !x._mine) && Object.keys(peerTimeOverlaps(L)).length) out.add(d);
  }
  return out;
}

// C. 셀 높이에 맞춰 칩을 들어갈 만큼만 보이고 나머지는 '+N개 더보기'로 접는다(고정 3개 대신 동적).
let _fitRaf = 0;
function fitChips(){
  const grid = document.getElementById('grid'); if(!grid) return;
  if(grid.classList.contains('bars')){
    fitBars(grid);
    const gm = document.getElementById('gridMine');
    if(gm && gm.firstChild && gm.classList.contains('bars')) fitBars(gm);
    return;
  }   // 막대 달력은 줄 단위로 접는다(칸 안 .chips 가 없다). 나란히 보기면 오른쪽 달력(#gridMine)도 함께 접는다.
  //  나란히 보기의 오른쪽 달력(#gridMine)도 같은 규칙으로 접는다 — 평소엔 비어 있어 아무것도 안 돈다.
  document.querySelectorAll('#grid .cell, #gridMine .cell').forEach(cell => {
    const box = cell.querySelector('.chips'); if(!box) return;
    const oldMore = box.querySelector('.more'); if(oldMore) oldMore.remove();
    const chips = [...box.children];
    chips.forEach(c => { c.style.display = ''; });
    if(!chips.length) return;
    const extra = Number(box.dataset.extra || 0);
    const avail = box.clientHeight;
    if(!avail) return;   // 레이아웃 전(높이 0)이면 전부 표시 — resize 때 재계산
    const GAP = 2;
    let used = 0, fit = 0;
    for(const c of chips){ const h = c.offsetHeight + GAP; if(used + h <= avail){ used += h; fit++; } else break; }
    if(fit >= chips.length && extra === 0) return;   // 전부 들어감 → 더보기 불필요
    // '+N' 행 높이는 실측한다. 하드코딩(17px)은 타입 스케일·밀도·폰트가 바뀌는 순간
    // 조용히 어긋나 칩이 한 줄 더 들어가거나 잘린다. 버튼을 먼저 붙여 재고, 라벨은 아래에서 확정.
    // 자릿수와 무관하게 한 줄(.more{white-space:nowrap})이므로 높이는 +N 값에 의존하지 않는다.
    const btn = document.createElement('button');
    btn.className = 'more';
    btn.title = '이 날짜의 전체 기록을 옆 패널에 표시';
    btn.textContent = '+0';
    box.appendChild(btn);
    const MOREH = btn.offsetHeight;
    used = 0; fit = 0;                                // 더보기 행 자리 확보 후 재계산
    for(const c of chips){ const h = c.offsetHeight + GAP; if(used + h + MOREH <= avail){ used += h; fit++; } else break; }
    // 예전엔 여기서 '최소 3개'를 무조건 보장했다(좁은 셀 회귀 방지). 그 보장은 걷어냈다.
    // 바로 위 루프가 이미 "'+N' 행까지 얹어서 들어가는 최대 개수"를 구한다 → 3개가 실제로 들어가면 fit은 이미 3 이상이다.
    // 즉 그 보장이 발동할 수 있는 경우는 '3개가 안 들어갈 때'뿐이고, 발동하면 .chips{overflow:hidden}이
    // '+N개 더보기'를 잘라낸다 — 칩 한 줄을 더 얻는 대신 "더 있다"는 유일한 어포던스를 잃는 손해다.
    // (조건부로 바꿔봐도 '들어갈 때만 올린다' = '이미 fit에 반영돼 있다'라 발동 자체가 불가능한 죽은 코드가 된다.)
    // 원래 의도인 '너무 적게 보이지 않게'는 루프가 이미 최대치를 뽑아내는 것으로 달성된다.
    if(fit > chips.length) fit = chips.length;
    const hidden = chips.slice(fit).filter(c => !c.classList.contains('chip-spacer') && !c.classList.contains('mine-sep')).length + extra;  // spacer·겹 구분줄은 '기록' 아님 → +N 제외
    chips.forEach((c, i) => { c.style.display = i >= fit ? 'none' : ''; });
    if(hidden > 0){                                   // 숨긴 게 있을 때만 더보기(‘+0개’ 방지)
      // '개 더보기'는 좁은 셀에서 CSS(@container)가 접는다 → 보조기술용 전체 문구는 aria-label로 보존.
      btn.textContent = `+${hidden}`;
      const sfx = document.createElement('span'); sfx.className = 'more-x'; sfx.textContent = '개 더보기';
      btn.appendChild(sfx);
      btn.setAttribute('aria-label', `+${hidden}개 더보기`);
    } else {
      btn.remove();                                   // 실측용으로 붙였던 프로브 회수
    }
  });
}
//  S4 — 창 크기가 바뀌면 줄 맞춤을 **먼저** 다시 하고(인라인 높이를 걷고 다시 잰다) 그 높이로 「+N」 을 다시 접는다.
//  ★ 펼침은 여기서도 접지 않는다(renderGrid 와 같은 규칙) — 예전엔 resize 가 펼침에도 fitChips 를 불러, 칩 사이 간격(GAP)을
//    마지막 칩에도 더하는 셈 때문에 칸마다 마지막 칩이 「+1개 더보기」 로 접혔다(2026-10-02 열람 창 폭 변경 실측).
window.addEventListener('resize', () => { cancelAnimationFrame(_fitRaf); _fitRaf = requestAnimationFrame(() => { peerSyncRows(); if(calDensity() !== 'expand') fitChips(); }); });

/*  S4 — 나란히 보기의 줄 맞춤: 두 달력의 **같은 주 줄은 같은 높이**(높은 쪽에 맞춤).
 *  ★ 방법: 두 격자의 인라인 grid-template-rows 를 걷어 **제 높이**로 한 번 그리게 한 뒤, 주(週)마다 두 쪽 칸 높이를 재서
 *    큰 값으로 두 격자에 같은 grid-template-rows 를 박는다. 밀도와 무관하게 같은 길이다 —
 *    고정(1fr)·촘촘히(176px)는 원래 같아서 그대로 다시 박히고, 펼침(minmax(74px,auto))만 실제로 늘어난다.
 *  ★ 좌우로 놓였을 때만 한다(S10) — 위아래로 쌓이면 줄을 맞출 이유가 없다(인라인 값을 걷기만 한다).
 *  ★ 펼침·촘촘히는 두 격자가 따로 세로 스크롤된다 — 줄 높이가 같아도 스크롤이 어긋나면 주가 어긋나 보이므로 스크롤도 함께 움직인다(peerScrollLink).
 *  ★ 레이아웃이 없으면(jsdom · 감춰진 창) 잰 값이 0 이라 아무것도 박지 않는다(0px 로 줄을 접지 않는다). */
function peerSideByRow(){
  if(!peerSide()) return false;
  const a = document.querySelector('main > section.cal'), b = document.getElementById('calMine');
  if(!a || !b) return false;
  try{ return getComputedStyle(a.parentElement).flexDirection !== 'column'; }catch(_){ return true; }
}
function peerSyncRows(){
  const g1 = document.getElementById('grid'), g2 = document.getElementById('gridMine');
  if(!g1 || !g2) return;
  //  걷을 때는 style 속성까지 지운다 — 빈 style="" 이 남으면 겹쳐 보기·내 창의 #grid 가 예전과 바이트 단위로 달라진다(S11).
  const clear = (g) => {
    g.querySelectorAll('.gridrow').forEach(r => { r.style.flex = ''; r.style.height = ''; });
    if(g.getAttribute('style') === null) return;
    g.style.removeProperty('grid-template-rows');
    if(!g.getAttribute('style')) g.removeAttribute('style');
  };
  clear(g1); clear(g2);
  if(!peerSideByRow() || !g2.firstChild) return;
  if(g1.classList.contains('wrows')) return;   // 주간 과제별 줄은 줄마다 차선 수를 맞춰 그린다(renderWeekRows). 줄 수가 양쪽 다르다
  const r1 = [...g1.querySelectorAll('.gridrow')], r2 = [...g2.querySelectorAll('.gridrow')];
  const rowH = (rs) => rs.map(r => { const c = r.querySelector('.cell'); return c ? c.getBoundingClientRect().height : 0; });
  const h1 = rowH(r1), h2 = rowH(r2);
  if(!h1.length || h1.length !== h2.length) return;
  const rows = h1.map((h, i) => Math.max(h, h2[i]));
  if(rows.some(h => !(h > 0))) return;
  const px = rows.map(h => (Math.ceil(h * 100) / 100) + 'px');
  const tpl = px.join(' ');
  g1.style.gridTemplateRows = tpl; g2.style.gridTemplateRows = tpl;
  if(g1.classList.contains('bars')){
    px.forEach((p, i) => { r1[i].style.flex = 'none'; r1[i].style.height = p; r2[i].style.flex = 'none'; r2[i].style.height = p; });
  }
}
//  두 격자의 세로 스크롤을 잇는다(나란히 보기 · 좌우일 때만). 되먹임(A→B→A…)은 「지금 맞추는 중」 표시(__peerScrollLock · 파일 앞 선언)로 끊는다.
function peerScrollLink(from, to){
  if(__peerScrollLock || !peerSideByRow()) return;
  if(Math.abs(to.scrollTop - from.scrollTop) < 1) return;
  __peerScrollLock = true;
  to.scrollTop = from.scrollTop;
  requestAnimationFrame(() => { __peerScrollLock = false; });
}

/* ---------- 우측 패널 = 고른 날짜만(docs/PERSONAL-PANEL.md §2.1) ----------
   탭은 없다. 머리(날짜, 요일, [+ 추가] 하나), 본문(일정 n, 할 일 n 두 묶음이 늘 같은 자리. 비면 "없음", 보기에서 끈 종류는 "보기에서 숨김"),
   맨 아래 고정 한 줄(할 일 목록 … 기한 초과 n건 ›). 머리와 맨 아래 줄은 본문 밖이라 날짜를 바꿔도 모양이 출렁이지 않는다.
   열람 창(PEER)도 같은 함수를 쓴다: [+ 추가], ★, 체크 단추는 그리지 않는다(상태 표시만). */
function dayHeadHtml(){
  const d = parseYmd(selectedDate), dow = d.getDay(), hol = holidayOn(selectedDate);
  const dowCls = (dow === 0 || hol) ? 'sun' : (dow === 6 ? 'sat' : '');
  //  공휴일 이름은 남는 폭만큼만 보인다(기본 패널 폭 239px 에서는 남는 폭이 없다). 그래서 날짜 칸 전체에도 공휴일 이름 title 을 단다
  return `<div class="dp-date"${hol ? ` title="${esc(hol)}"` : ''}><span class="dp-dm"><span class="dp-num">${d.getMonth() + 1}</span>월 <span class="dp-num">${d.getDate()}</span>일 <span class="dp-dow ${dowCls}">${CAL_DOW[dow]}요일</span></span>${hol ? `<span class="dp-hol" title="${esc(hol)}">${esc(hol)}</span>` : ''}</div>`
    + (PEER ? '' : `<button class="btn primary sm" id="btnAddHere">${ICON.plus} 추가</button>`);
}
//  그날 할 일: 그 날을 덮는 것(단일일, 기간 모두), 지금 보기를 따른다. 배열 순서(0.28.0).
function dayTodosList(ds){
  return (state.todos || []).filter(t => viewTodoPass(t) && todoCoversDate(t, ds)).sort(todoZoneCmp);
}
/* ---------- 묶음 접기와 일정 카드(docs/PC-WATCH-2.md §5, docs/DAY-PANEL-CARDS.md) ----------
   묶음 머리를 누르면 접힌다(▾ ▸, 계정별 이 PC 에 기억. 열람 창은 기억하지 않는다). 묶음마다 5개까지, 넘으면 "n개 더 보기", 펼친 뒤 "줄이기".
   일정은 카드(cardHtml: 과제 꼬리표, 제목, 시각과 장소, 여러 날 기간 n일째 / n일, 반복, 메모 전부, [수정] [삭제], 시간 겹침 배지)다.
   11/5 의 한 줄 줄과 줄 펼침 상세는 시인성이 떨어져 11/6 카드로 되돌렸다(DAY-PANEL-CARDS 결정 1). 열람 창(PEER)은 [수정] [삭제]가 없다.
   할 일은 제목을 누르면 들여쓴 상세(dpTdDetHtml: 기한, 과제, 설명과 [수정] [삭제])다(§7.1, DP.open 열쇠 't:id').
   묶음 머리는 본문 안에서 늘 보인다(sticky, 결정 5). 붙어 있는 머리를 누르면 접지 않고 그 묶음 처음으로 스크롤하고, 제자리일 때만 접는다(결정 6).
   날짜를 바꾸면 더 보기와 펼친 줄은 처음으로. 달력 칩에서 온 강조(flash)는 그 카드를 강조하고 5개 밖이거나 접혀 있으면 더 보기와 묶음을 연다. */
const DP_LIMIT = 5;
const DP = { date: '', more: new Set(), open: '', fold: null, foldWho: null, dragAll: false };
function dpFoldSet(){
  const who = PEER ? '' : rptDraftWho();
  if(DP.fold && DP.foldWho === who) return DP.fold;
  DP.fold = new Set(); DP.foldWho = who;
  if(PEER) return DP.fold;
  let a = null;
  try{ a = JSON.parse(localStorage.getItem(dpFoldKey()) || 'null'); }catch(_){ a = null; }
  if(Array.isArray(a)) a.forEach(k => { if(k === 'ev' || k === 'td') DP.fold.add(k); });
  return DP.fold;
}
function dpFoldSave(){
  if(PEER) return;
  try{ const k = dpFoldKey(); if(DP.fold && DP.fold.size) localStorage.setItem(k, JSON.stringify([...DP.fold])); else localStorage.removeItem(k); }catch(_){}
}
function dpSync(){ if(DP.date !== selectedDate){ DP.date = selectedDate; DP.more.clear(); DP.open = ''; } }
function dpTdKey(t){ return 't:' + t.id; }
function dpLimit(k, items){ return (DP.more.has(k) || (DP.dragAll && k === 'ev')) ? items : items.slice(0, DP_LIMIT); }
function dpMoreHtml(k, total){
  if(total <= DP_LIMIT || (DP.dragAll && k === 'ev')) return '';   // 끄는 동안은 다 펴 두고 더 보기를 감춘다(놓으면 원래대로)
  return DP.more.has(k) ? `<button type="button" class="dp-more" data-dp="less" data-k="${k}">줄이기</button>`
    : `<button type="button" class="dp-more" data-dp="more" data-k="${k}">${total - DP_LIMIT}개 더 보기</button>`;
}
//  상세 한 줄(아이콘 + 글). 할 일 들여쓴 상세가 쓴다
function dpDetLn(ic, html, cls, tip){ return `<div class="dp-det-ln${cls ? ' ' + cls : ''}"${tip ? ` title="${esc(tip)}"` : ''}>${ic}<span>${html}</span></div>`; }
//  [수정] [삭제] 글자 단추. 열람 창(PEER)은 없다(읽기 전용)
function dpDetAcHtml(){ return PEER ? '' : '<div class="dp-det-ac"><button type="button" class="link" data-act="edit">수정</button><button type="button" class="link danger" data-act="del">삭제</button></div>'; }
//  할 일 줄 아래 들여쓴 상세(§7.1): 기한(줄에 기간 글자가 없을 때), 과제, 설명(여러 날 할 일은 그날 설명) 중 있는 것과 [수정] [삭제]
function dpTdDetHtml(t){
  const cat = catById(t.categoryId), period = !!(t.due && t.endDate && t.endDate > t.due);
  let h = '';
  if(t.due && !period) h += dpDetLn(ICON.calendar, esc('기한 ' + todoPeriodLabel(t)));
  if(cat) h += dpDetLn(`<i class="dp-det-dot" style="background:${validColor(cat.color)}" aria-hidden="true"></i>`, catLabelHtml(cat));
  const nd = todoNoteDate(t), memo = period ? String((t.dayNotes || {})[nd] || '') : String(t.note || '');
  if(memo.trim()) h += `<div class="dp-det-memo"${period ? ` title="${esc(fmtShort(nd))} 설명"` : ''}>${linkifyHtml(memo)}</div>`;
  return `<div class="dp-det dp-tdet" data-tid="${esc(t.id)}">${h}${dpDetAcHtml()}</div>`;
}
//  일정 카드(11/4 까지의 모양, docs/DAY-PANEL-CARDS.md 결정 1~4). overlaps = O5 시간 겹침(peerTimeOverlaps 의 한 항목, 열람 창 겹에서만).
//  꼬리표 바탕은 과제 색 옅게(tint), 글자는 CSS(.card .cat-tag)가 과제 색과 본문 글자색을 섞어 4.5:1 이상으로 맞춘다(결정 4).
//  메모는 전부(줄 자르기 없음, 링크). 시각, 장소, 기간, 반복 줄의 그림은 읽히지 않는다(svgIc 의 aria-hidden).
//  [수정] [삭제]는 data-act 로 날짜 패널 처리가 받는다(반복 삭제 확인 포함). 열람 창은 그리지 않는다(읽기 전용, CSS 로도 감춘다).
function cardHtml(e, overlaps){
  const c = catById(e.categoryId);
  const col = validColor(c && c.color);
  const time = timeLabel(e);
  const occS = e._occStart || e.date, occE = e._occEnd || (e.endDate && e.endDate > e.date ? e.endDate : e.date);
  const isRange = occE > occS;
  const dayOfN = (isRange && selectedDate >= occS && selectedDate <= occE)
    ? ` (${diffDays(occS, selectedDate) + 1}일째 / ${diffDays(occS, occE) + 1}일)` : '';
  const rangeLine = isRange ? `<div class="card-span">${ICON.calendar} ${esc(fmtShort(occS) + ' ~ ' + fmtShort(occE) + dayOfN)}</div>` : '';
  const recurLine = e.recur ? `<div class="card-recur">${ICON.repeat} ${esc(recurLabel(e))}</div>` : '';
  const loc = String(e.location || '').trim();
  const whenRow = (time || loc) ? `<div class="card-when">${time ? `<span class="cw-time">${ICON.clock} ${esc(time)}</span>` : ''}${loc ? `<span class="cw-loc">${ICON.pin} ${esc(loc)}</span>` : ''}</div>` : '';
  //  O5: 겹친 상대의 시간을 배지에 함께 적는다(여럿이면 첫 건과 "외 N", 전부는 title)
  const ovl = (Array.isArray(overlaps) && overlaps.length) ? overlaps : null;
  const ovRange = o => o.startTime + (o.endTime ? '~' + o.endTime : '');
  const ovWho = o => o.mine ? '내 일정' : ((__peerWho ? __peerWho + ' 님' : '상대') + ' 일정');
  const ovlBadge = ovl
    ? `<span class="badge ovl-badge" title="${esc(ovWho(ovl[0]) + '과 시간이 겹칩니다: ' + ovl.map(o => ovRange(o) + ' ' + o.title).join(', '))}">${ICON.clock} 시간 겹침 ${esc(ovRange(ovl[0]))}${ovl.length > 1 ? ` 외 ${ovl.length - 1}` : ''}</span>`
    : '';
  const grip = dpGripHtml();   // 순서 바꾸기 손잡이(0.28.0), 맨 윗줄 왼쪽 과제 표 앞. 열람 창에는 없다
  const top = (c || ovl || grip) ? `<div class="card-top">${grip}${c ? `<span class="badge cat-tag" style="background:${tint(col)}" title="${esc(catLabel(c))}">${catLabelHtml(c)}</span>` : ''}${ovlBadge}</div>` : '';
  return `<div class="card${flashTargetId === e.id ? ' flash' : ''}${e._mine ? ' card-mine' : ''}${ovl ? ' card-ovl' : ''}" data-id="${esc(e.id)}" data-occ="${esc(occS)}" style="--c:${col}">`
    + top + `<div class="card-title">${esc(e.title)}</div>` + whenRow + rangeLine + recurLine
    + (e.memo ? `<div class="card-memo">${linkifyHtml(e.memo)}</div>` : '')
    + (PEER ? '' : '<div class="card-actions"><button type="button" class="link" data-act="edit">수정</button><button type="button" class="link danger" data-act="del">삭제</button></div>')
    + '</div>';
}
//  달력 칩에서 온 강조: 그 일정 카드는 5개 밖이면 더 보기를 열고, 할 일도 5개 밖이면 더 보기. 접힌 묶음은 편다
function dpReveal(list, tds){
  if(flashTargetId){
    const e = list.find(x => x.id === flashTargetId);
    if(e){
      const split = peerMineShown(), k = split ? (e._mine ? 'mine' : 'peer') : 'ev';
      const sub = split ? list.filter(x => !!x._mine === !!e._mine) : list;
      if(sub.indexOf(e) >= DP_LIMIT) DP.more.add(k);
      if(dpFoldSet().delete('ev')) dpFoldSave();
    }
  }
  if(flashTodoId){
    const i = tds.findIndex(t => t.id === flashTodoId);
    if(i >= 0){ if(i >= DP_LIMIT) DP.more.add('td'); if(dpFoldSet().delete('td')) dpFoldSave(); }
  }
}
/*  늘 보이는 묶음 머리(결정 5, 6). 일정 머리는 본문 위에, 할 일 머리는 그 밑(top)이나 본문 아래(bottom)에 붙는다.
    붙었는지는 머리를 잠깐 제자리(position static)로 두고 잰 자리와 지금 보이는 자리를 견준다(제자리 = 본문 내용 좌표). */
function dpHeadEl(body, k){ return body.querySelector(`.dp-grp[data-grp="${k}"] > .dp-grp-h`); }
function dpHeadGeom(body, hdr){
  const bt = body.getBoundingClientRect().top, st = body.scrollTop;
  const cur = hdr.getBoundingClientRect().top - bt;
  const keep = hdr.style.position;
  hdr.style.position = 'static';
  const nat = hdr.getBoundingClientRect().top - bt + st;
  hdr.style.position = keep;
  return { st, nat, cur };
}
//  붙어 있으면(보이는 자리가 제자리와 1px 넘게 다르면) 그 묶음 처음으로 갈 scrollTop, 제자리면 null(= 접는다).
//  above = 그 머리 위에 붙는 머리 높이(할 일은 일정 머리, 일정은 0). 일정 머리는 제자리가 0 이라 scrollTop 이 1 을 넘으면 붙은 것이다.
function dpHeadPlan(st, nat, cur, above){
  if(Math.abs((nat - st) - cur) <= 1) return null;
  return Math.max(0, nat - above);
}
function dpHeadJump(k, body, hdr){
  const g = dpHeadGeom(body, hdr), eh = k === 'td' ? dpHeadEl(body, 'ev') : null;
  return dpHeadPlan(g.st, g.nat, g.cur, eh ? eh.getBoundingClientRect().height : 0);
}
function dpScrollTo(body, top){
  let smooth = true;
  try{ smooth = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(_){}
  if(typeof body.scrollTo === 'function') body.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  else body.scrollTop = top;
}
//  붙은 머리 표시: 아래에 붙은 할 일 머리는 위에 옅은 그림자(.stuck), 붙은 머리 단추의 읽히는 이름은 "일정 맨 위로", "할 일로 이동"
function dpMarkStuck(){
  const body = $('#dpBody'); if(!body) return;
  for(const k of ['ev', 'td']){
    const h = dpHeadEl(body, k), btn = h && h.querySelector('.dp-fold');
    if(!btn) continue;
    const g = dpHeadGeom(body, h), d = g.cur - (g.nat - g.st);
    h.classList.toggle('stuck', d < -1);
    if(Math.abs(d) > 1) btn.setAttribute('aria-label', k === 'ev' ? '일정 맨 위로' : '할 일로 이동');
    else btn.removeAttribute('aria-label');
  }
}
let __dpStuckRaf = 0;
function dpStuckSoon(){ if(__dpStuckRaf) return; __dpStuckRaf = requestAnimationFrame(() => { __dpStuckRaf = 0; dpMarkStuck(); }); }
//  묶음 머리(붙었으면 그 묶음 처음으로, 제자리면 접기), 더 보기, 줄이기, 할 일 제목 펼치기. 다시 그린 뒤 포커스는 누른 자리로.
//  접기와 줄이기는 누른 것(머리, 줄이기면 그 자리에 다시 서는 더 보기)이 본문의 같은 높이에 남게 스크롤을 맞춘다(결정 7, 출렁임 없음)
function dpOnClick(b){
  const a = b.dataset.dp, k = b.dataset.k || '', body = $('#dpBody');
  const at = el => el.getBoundingClientRect().top - body.getBoundingClientRect().top;
  let sel = '', keep = null;
  if(a === 'fold'){
    const hdr = b.closest('.dp-grp-h');
    if(body && hdr){
      const to = dpHeadJump(k, body, hdr);
      if(to !== null){ dpScrollTo(body, to); return; }
      keep = { sel: `.dp-grp[data-grp="${k}"] > .dp-grp-h`, before: at(hdr) };
    }
    const f = dpFoldSet(); if(f.has(k)) f.delete(k); else f.add(k); dpFoldSave(); sel = '[data-dp="fold"][data-k="' + k + '"]';
  }
  else if(a === 'more' || a === 'less'){
    if(a === 'more') DP.more.add(k); else { DP.more.delete(k); if(body) keep = { sel: '.dp-more[data-k="' + k + '"]', before: at(b) }; }
    sel = '.dp-more[data-k="' + k + '"]';
  }
  else if(a === 'td'){ const r = b.closest('.todo-row'), key = r ? 't:' + r.dataset.id : ''; if(!key) return; DP.open = DP.open === key ? '' : key; sel = key; }
  else return;
  renderPanel();
  if(keep){ const el = document.querySelector('#dpBody ' + keep.sel); if(el){ body.scrollTop += at(el) - keep.before; dpMarkStuck(); } }
  //  할 일은 id 로 찾는다(id 에 따옴표가 있어도 되게 선택자에 넣지 않는다)
  let f = null;
  if(a === 'td'){ const r = [...document.querySelectorAll('#dpBody .todo-row')].find(x => 't:' + x.dataset.id === sel); f = r ? r.querySelector('.todo-text') : null; }
  else f = sel && document.querySelector('#dpBody ' + sel);
  if(f) try{ f.focus({ preventScroll: true }); }catch(_){}
}
//  묶음 하나. 머리 수는 nTxt(할 일은 남은 개수/전체, 결정 8), 없으면 n. 묶음 상자(.dp-grp)는 display:contents 라 머리가 본문 전체에서 붙는다
function dayGrpHtml(key, label, on, n, inner, nTxt, nTip){
  const folded = dpFoldSet().has(key);
  return `<section class="dp-grp${folded ? ' folded' : ''}" data-grp="${key}" aria-label="${label}"><h3 class="dp-grp-h">`
    + `<button type="button" class="dp-fold" data-dp="fold" data-k="${key}" aria-expanded="${!folded}"><span class="dp-tw" aria-hidden="true">${folded ? '▸' : '▾'}</span>${label}${on ? ` <span class="dp-grp-n"${nTip ? ` title="${esc(nTip)}"` : ''}>${nTxt == null ? n : nTxt}</span>` : ''}</button></h3>`
    + (folded ? '' : (!on ? '<div class="dp-grp-none">보기에서 숨김</div>' : (!n ? '<div class="dp-grp-none">없음</div>' : inner))) + '</section>';
}
// 패널 본문(문자열 반환): 선택 날짜의 일정 묶음과 할 일 묶음
function dayDetailHtml(){
  dpSync();
  const evOn = viewKinds.ev, tdOn = viewKinds.td;
  //  일정과 할 일은 배열 순서(entrySort, todoZoneCmp, 0.28.0 docs/ITEM-ORDER.md) 그대로 5개(결정 9). 끄는 동안(DPD)은 일정을 다 편다
  const list = evOn ? entriesOn(selectedDate) : [], tds = tdOn ? dayTodosList(selectedDate) : [];
  dpReveal(list, tds);
  let evInner = '';
  if(evOn && list.length){
    //  O4: 열람 창 겹이 켜져 있으면 **사람별 두 묶음**(머리말 + 개수). 시간 겹침(O5)은 이 날 목록으로 한 번 계산한다.
    //  S7: 나란히 보기의 상세 시트도 같은 두 묶음이다(겹 토글이 꺼져 있어도 오른쪽 달력이 곧 내 일정이다).
    if(peerMineShown()){
      const ov = peerTimeOverlaps(list);
      const card = e => cardHtml(e, ov[ovlKey(e)]);
      const theirs = list.filter(e => !e._mine), mineL = list.filter(e => e._mine);
      //  두 묶음(상대 일정, 내 일정)도 같은 카드와 5개 제한(더 보기 열쇠는 묶음마다 peer, mine)
      const sec = (cls, title, items, sw) => `<section class="dp-sec dp-sec-${cls}" aria-label="${esc(title)} ${items.length}건">`
        + `<h3 class="dp-sec-h">${sw}<span class="dp-sec-t">${esc(title)}</span> <span class="dp-sec-n">(${items.length})</span></h3>`
        + (items.length ? `<div class="dp-list dp-cards">${dpLimit(cls, items).map(card).join('')}</div>` + dpMoreHtml(cls, items.length) : '<div class="dp-sec-empty">없음</div>')
        + '</section>';
      evInner = sec('peer', (__peerWho ? __peerWho + ' 님' : '상대') + ' 일정', theirs, `<span class="pl-sw pl-sw-peer" aria-hidden="true">${peerSwatchBars()}</span>`)
        + sec('mine', '내 일정', mineL, '<span class="pl-sw pl-sw-peer" aria-hidden="true"><b class="m"></b></span>');
    } else evInner = `<div class="dp-list dp-cards">${dpLimit('ev', list).map(e => cardHtml(e)).join('')}</div>` + dpMoreHtml('ev', list.length);
  }
  const tdInner = `<div class="dp-todos">${dpLimit('td', tds).map(t => todoRowHtml(t, { panel: true })).join('')}</div>` + dpMoreHtml('td', tds.length);
  const left = tds.filter(t => !t.done).length;
  return dayGrpHtml('ev', '일정', evOn, list.length, evInner)
    + dayGrpHtml('td', '할 일', tdOn, tds.length, tdInner, tds.length ? `${left}/${tds.length}` : null, tds.length ? `남은 할 일 ${left}개, 전체 ${tds.length}개` : '');
}
//  맨 아래 한 줄의 기한 초과 개수(과제는 따르고 기록 종류 끔은 따지지 않는다). 할 일 목록 팝업의 '기한 초과' 묶음과 같은 수.
function todoOverdueCount(){ const d = todayYmd(); return (state.todos || []).filter(t => todoIsOverdue(t, d) && viewTodoPass(t, true)).length; }
//  왼쪽 '할 일 목록' 글자, 자리, 높이는 늘 같다. 기한 초과가 있으면 오른쪽에 'n건'(빨간 고정 폭 숫자), 없으면 › 만.
function dayFootHtml(){
  const od = todoOverdueCount();
  return '<span class="dp-foot-t">할 일 목록</span> <span class="dp-foot-r">'
    + (od ? `<span class="dp-foot-g">기한 초과 <span class="dp-foot-n od">${od}</span>건</span> ` : '')
    + '›</span>';
}
// 우측 패널 렌더: 머리, 본문, 맨 아래 줄을 갈아 끼운다(탭은 없다)
function renderPanel(){
  const body = $('#dpBody');
  if(!body) return;
  const head = $('#dpHead'), foot = $('#dpFoot');
  if(head) head.innerHTML = dayHeadHtml();
  body.innerHTML = dayDetailHtml();
  if(foot) foot.innerHTML = dayFootHtml();
  if(flashTargetId){   // 일정 칩 클릭 reveal: 그 카드 강조, 스크롤(붙은 머리에 가리지 않게 본문 scroll-padding)
    const el = $('#dpBody .card.flash');
    if(el) el.scrollIntoView({block:'nearest'});
    const fid = flashTargetId; flashTargetId = null;
    setTimeout(() => { const e2 = $(`#dpBody .card[data-id="${CSS.escape(fid)}"]`); if(e2) e2.classList.remove('flash'); }, 2600);
  }
  if(flashTodoId){   // 할 일 칩 클릭 reveal: 그 행 강조, 스크롤(일정 카드 flash 대칭)
    const el = $('#dpBody .todo-row.flash');
    if(el) el.scrollIntoView({block:'nearest'});
    const fid = flashTodoId; flashTodoId = null;
    setTimeout(() => { const e2 = $(`#dpBody .todo-row[data-id="${CSS.escape(fid)}"]`); if(e2) e2.classList.remove('flash'); }, 2600);
  }
  dpMarkStuck();   // 붙은 머리 표시(그림자, 읽히는 이름)는 다시 그릴 때와 본문 스크롤 때 맞춘다
}
function renderDayPanel(){ renderPanel(); }   // 기존 호출부 호환(renderAll/drop 등)

/* ---------- 일정과 할 일 순서 바꾸기(0.28.0, docs/ITEM-ORDER.md) ----------
   ⠿ 를 누르고 5px 넘게 움직이면 끌기다. 내 과제 순서 바꾸기와 같은 공용 손(ordDragInit)이다: 잡은 줄의 복제본(.cat-drag-ghost)이 그림자를 달고 따라오고,
   원래 자리는 45%(.cat-drag-src), 놓을 자리에 선(.cat-drop-before/after), Esc, pointercancel, 창 포커스 잃기는 취소.
   더해서 일정은 끄는 동안 5개 접힘을 풀고(DP.dragAll) 놓거나 취소하면 되돌리며, 본문(#dpBody) 위아래 끝 근처에서는 저절로 스크롤한다
   (위쪽은 붙은 일정 머리 높이만큼 더). 놓으면 그날 보이는 이웃의 앞(뒤)으로 배열 안에서 옮기고 저장한다(§2, 다른 항목의 상대 순서는 그대로).
   키보드는 카드나 할 일 줄 안에 포커스를 두고 Alt+↑ / Alt+↓ 로 한 칸. 접힌 자리로 내리면 더 보기를 연다. 열람 창(PEER)에는 손잡이가 없다. */
function dpCanOrder(){ return !PEER; }
function dpGripHtml(){ return dpCanOrder() ? '<span class="dp-grip" data-dpgrip aria-hidden="true">⠿</span>' : ''; }
//  그날 보이는 목록의 id(보이는 순서, 반복이 한 날 두 번 나와도 한 번). kind 'e' 일정, 't' 할 일
function dpOrderIds(kind){
  const src = kind === 't' ? (viewKinds.td ? dayTodosList(selectedDate) : []) : (viewKinds.ev ? entriesOn(selectedDate) : []);
  return [...new Set(src.map(x => x.id))];
}
//  배열에서 id 를 refId 의 앞(after 면 뒤)으로 옮긴다(순수 함수). 자리가 바뀌었으면 true
function orderMoveRel(arr, id, refId, after){
  if(!Array.isArray(arr) || id === refId) return false;
  const i = arr.findIndex(x => x && x.id === id); if(i < 0) return false;
  const [x] = arr.splice(i, 1);
  let j = arr.findIndex(y => y && y.id === refId);
  if(j < 0){ arr.splice(i, 0, x); return false; }
  if(after) j++;
  arr.splice(j, 0, x);
  return j !== i;
}
//  보이는 목록에서 id 를 to 자리(0..n, 끄는 항목을 센 끼워 넣을 자리)로. 바뀌었으면 저장하고 달력과 패널을 다시 그린다
function dpOrderApply(kind, id, to){
  const vis = dpOrderIds(kind), i = vis.indexOf(id);
  if(i < 0 || to === i || to === i + 1 || to < 0 || to > vis.length) return false;
  return to < i ? dpOrderApplyRel(kind, id, vis[to], false) : dpOrderApplyRel(kind, id, vis[to - 1], true);
}
//  끌어 놓기는 놓은 대상 id 와 앞뒤로 옮긴다. 줄 번호(index)는 화면 줄 기준이라 반복이 한 날 두 번 그려지면(dpOrderIds 는 한 번) 한 칸 어긋난다
function dpOrderApplyRel(kind, id, target, after){
  if(!dpCanOrder() || guardEdit()) return false;
  const arr = kind === 't' ? state.todos : state.entries;
  if(!orderMoveRel(arr, id, target, after)) return false;
  save();
  renderGrid(); renderPanel();
  return true;
}
//  다시 그린 뒤 옮긴 항목 안의 같은 자리(수정 단추, 체크, 제목 등)로 포커스를 돌린다
function dpOrderFocus(kind, id, how){
  const sel = kind === 't' ? '#dpBody .dp-todos > .todo-row' : '#dpBody .dp-cards > .card';
  const it = [...document.querySelectorAll(sel)].find(x => x.dataset.id === id); if(!it) return;
  const f = (how && it.querySelector(how)) || it.querySelector('[data-act="edit"], .todo-text, button, [tabindex]');
  if(f){ try{ f.focus({ preventScroll: true }); }catch(_){} try{ it.scrollIntoView({ block: 'nearest' }); }catch(_){} }
}
//  Alt+↑ / Alt+↓(카드나 할 일 줄 안의 포커스). 처리했으면 true
function dpOrderKey(ev){
  if(!ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return false;
  if(!dpCanOrder()) return false;
  const t = ev.target, it = t && t.closest && t.closest('#dpBody .dp-cards > .card, #dpBody .dp-todos > .todo-row');
  if(!it || !it.dataset.id) return false;
  ev.preventDefault();
  const kind = it.classList.contains('todo-row') ? 't' : 'e', id = it.dataset.id;
  const vis = dpOrderIds(kind), i = vis.indexOf(id); if(i < 0) return true;
  const up = ev.key === 'ArrowUp', to = up ? i - 1 : i + 2;
  if(up ? i === 0 : i >= vis.length - 1) return true;
  const how = t.dataset && t.dataset.act ? `[data-act="${t.dataset.act}"]` : (t.classList && t.classList.contains('todo-text') ? '.todo-text' : '');
  if(!up && i + 1 >= DP_LIMIT) DP.more.add(kind === 't' ? 'td' : 'ev');   // 접힌 자리로 내리면 편다
  if(dpOrderApply(kind, id, to)) dpOrderFocus(kind, id, how);
  return true;
}
function dpOrderInit(){
  const body = $('#dpBody'); if(!body) return;
  ordDragInit({
    root: body, grip: '[data-dpgrip]', row: '.dp-cards > .card, .dp-todos > .todo-row',
    rows: r => [...body.querySelectorAll(r.classList.contains('todo-row') ? '.dp-todos > .todo-row' : '.dp-cards > .card')],
    canStart: () => dpCanOrder(),
    nearest: true,   // 카드 사이 틈과 본문 위아래 밖도 놓을 자리(저절로 스크롤하는 동안 포인터가 끝에 머문다)
    scroller: body,
    scrollPad: () => { const eh = dpHeadEl(body, 'ev'); return eh ? eh.getBoundingClientRect().height : 0; },
    //  단추는 모양으로 남기되 탭으로 닿지 않게, 반짝임과 펼침 표시는 뺀다
    ghost: gh => { gh.querySelectorAll('button,[tabindex]').forEach(b => b.setAttribute('tabindex', '-1')); gh.classList.remove('flash', 'open'); },
    onStart: d => {
      d.k = d.row.classList.contains('todo-row') ? 't' : 'e';
      //  일정이 접혀 있으면 다 편다(DP_LIMIT 밖도 놓을 자리가 되게)
      if(d.k === 'e' && !DP.more.has('ev') && body.querySelector('.dp-more[data-k="ev"]')){ DP.dragAll = true; renderPanel(); }
    },
    onEnd: (drop, d) => {
      const wasAll = DP.dragAll; DP.dragAll = false;
      const done = !!drop && dpOrderApplyRel(d.k, drop.id, drop.target, drop.after);
      if(!done && wasAll) renderPanel();   // 접힘을 되돌린다
    },
  });
  body.addEventListener('keydown', ev => { if(ev.isComposing || ev.keyCode === 229) return; if(dpOrderKey(ev)) ev.stopPropagation(); });
}

/* ---------- 내비게이션 ---------- */
function moveMonth(delta){
  const m = view.m + delta;
  view = {y: view.y + Math.floor(m/12), m: ((m%12)+12)%12};
  if(calView() === 'week'){
    const sd = parseYmd(selectedDate);
    const dim = new Date(view.y, view.m + 1, 0).getDate();
    selectedDate = ymd(new Date(view.y, view.m, Math.min(sd.getDate(), dim)));
    focusDs = selectedDate;
  }
  renderGrid();
}
function moveWeek(delta){
  const nextDs = addDays(selectedDate, delta * 7);
  selectedDate = nextDs;
  focusDs = nextDs;
  const d = parseYmd(nextDs);
  view = { y: d.getFullYear(), m: d.getMonth() };
  renderGrid();
  renderPanel();
}
function stepCal(delta){
  if(calView() === 'week') moveWeek(delta);
  else moveMonth(delta);
}
function goToday(){
  const t = new Date();
  view = {y:t.getFullYear(), m:t.getMonth()};
  selectedDate = todayYmd();
  renderAll();
}
//  opt.stay: 달력에서 칸을 직접 고를 때(클릭, Enter). 월 화면에 보이는 다른 달 칸이면 달을 옮기지 않는다(docs/PERSONAL-OUTMONTH-SELECT.md).
function selectDate(ds, opt){
  selectedDate = ds;
  focusDs = ds;              // 선택 시 키보드 포커스(roving)도 함께 이동
  const d = parseYmd(ds);
  const wkMode = calView() === 'week';
  const inRenderedWeek = wkMode && !!document.querySelector('#grid .cell[data-date="' + ds + '"]');
  const stayHere = !wkMode && !!(opt && opt.stay) && !!document.querySelector('#grid .cell[data-date="' + ds + '"]');
  if(wkMode ? !inRenderedWeek : (!stayHere && (d.getFullYear() !== view.y || d.getMonth() !== view.m))){
    view = {y:d.getFullYear(), m:d.getMonth()};
    renderGrid();   // 다른 달(주간 모드에서는 다른 주)로 이동할 때만 그리드 재생성
  } else {
    if(wkMode) view = {y:d.getFullYear(), m:d.getMonth()};
    // 같은 달이면 그리드를 다시 그리지 않고 선택 표시(.sel)만 갱신한다.
    // (단일 클릭이 매번 그리드를 재생성하면, 더블클릭의 첫 클릭에서 셀이 교체돼
    //  더블클릭이 안 잡히고 '새 기록' 창이 안 열린다 — 그 버그 방지)
    //  S6 — 나란히 보기면 오른쪽 달력(#gridMine)의 선택 테두리도 함께 옮긴다(roving tabindex 는 왼쪽 달력만 — S11).
    $$('#grid .cell.sel, #gridMine .cell.sel').forEach(c => { c.classList.remove('sel'); c.setAttribute('aria-selected','false'); });
    $$('#grid .cell[tabindex="0"]').forEach(c => c.setAttribute('tabindex','-1'));
    const cell = document.querySelector('#grid .cell[data-date="' + ds + '"]');
    if(cell){ cell.classList.add('sel'); cell.setAttribute('aria-selected','true'); cell.setAttribute('tabindex','0'); }
    const cm = document.querySelector('#gridMine .cell[data-date="' + ds + '"]');
    if(cm){ cm.classList.add('sel'); cm.setAttribute('aria-selected','true'); }
    $$('#grid .wr-c[data-date="' + ds + '"], #gridMine .wr-c[data-date="' + ds + '"]').forEach(c => c.classList.add('sel'));
  }
  renderPanel();             // 선택 날짜로 내용만 갱신(일정, 할 일 모두 그 날 기준)
  openSheetIfNarrow();       // 좁은 폭이면 하단 시트가 올라옴
}
// 그리드 키보드 내비: 선택은 바꾸지 않고 포커스(roving tabindex)만 이동. 렌더 범위 밖이면 해당 월로 전환.
function focusGridDate(ds){
  focusDs = ds;
  const grid = document.getElementById('grid');
  let cell = grid.querySelector('.cell[data-date="' + ds + '"]');
  if(!cell){
    const d = parseYmd(ds);
    view = {y:d.getFullYear(), m:d.getMonth()};
    if(calView() === 'week') selectedDate = ds;
    renderGrid();   // renderGrid가 focusDs 셀에 tabindex=0 부여
    if(calView() === 'week') renderPanel();   // 주간은 다른 주로 넘어가며 선택 날짜도 옮겼다(오른쪽 상세가 따라온다)
    cell = grid.querySelector('.cell[data-date="' + ds + '"]');
  } else {
    grid.querySelectorAll('.cell[tabindex="0"]').forEach(c => c.setAttribute('tabindex','-1'));
    cell.setAttribute('tabindex','0');
  }
  if(cell) cell.focus();
}
function goto(ds, entryId){
  closeModal('#searchModal');
  flashTargetId = entryId || null;
  // 검색은 전역(필터 무시)이므로, 필터가 켜져 있으면 해제해야 대상 기록과 강조가 보인다
  //  보기에서 일정을 껐어도 같다(대상은 일정이다). 이 열기에서만 켜고 기억은 건드리지 않는다.
  if(filterCats !== null || !viewKinds.ev){ filterCats = null; viewKinds.ev = true; renderFilterbar(); }
  selectDate(ds);
}
function ahProbeIfUnknown(){ const me = ahMe(); if(me && __ahRole.login !== me) ahProbe(); }

/* ---------- 기록 모달 ---------- */
// 피커는 '단일 목록'을 **실제 순서 그대로** 낸다(docs/CATEGORY-ORDER.md R4).
//   배열이 늘 묶음 순(catGroupNormalize)이라 묶음은 연속 구간이다. 그래서 묶음마다 optgroup 머리를 단다(FEEDBACK-1118 1).
//   예전(10/01)엔 섞인 순서를 optgroup 으로 못 그려 머리를 걷었다. 지금은 순서가 묶음과 같아 갈리지 않는다.
// dbGone(삭제된 DB 과제)은 새 선택 목록에서 제외되지만, 이미 태그된 일정의 라벨은 catById로 해석돼 안깨진다.
// ★ 기록 폼(#qaCat)에는 빈 선택지가 없다(DEFAULT-TASKS §4.2, 2026-10-07). '과제 없음' 상태가 앱에서 사라졌다.
//   placeholder 는 검색 창 과제별 탭의 "과제를 선택하세요" 처럼 **아직 안 고른 자리표시**에만 쓴다(값으로 저장되는 선택지가 아니다).
//   자리표시는 묶음 밖 맨 위, ensureCatOption 의 보존 옵션은 묶음 밖 맨 아래(appendChild)다.
function fillCatSelect(sel, placeholder){
  const head = placeholder ? `<option value="">${esc(placeholder)}</option>` : '';
  sel.innerHTML = head + catOptgroupsHtml(state.categories.filter(isPickableCat));
}
//  기본 선택 상자 옵션을 묶음 머리(공식 과제, 일반 과제, 기본)로 나눈다. 휴가와 기타는 한 묶음, 빈 묶음은 머리도 없다.
//  cats 는 이미 묶음 순이어야 한다(state.categories 의 부분 목록). 과제 고르기 상자(fillCatSelect)가 쓴다.
function catOptgroupsHtml(cats){
  // 부제(발주처·구분) 없음, 편입분은 name·color만 갖는다(상세 메타는 온라인 카탈로그 화면에서 본다).
  let out = '', cur = -1;
  for(const c of cats){
    const g = Math.min(2, catGroupRank(c));
    if(g !== cur){ out += (cur < 0 ? '' : '</optgroup>') + `<optgroup label="${esc(CAT_GROUP_HEAD[g][1])}">`; cur = g; }
    out += `<option value="${esc(c.id)}">${esc(catOptLabel(c))}</option>`;   // 화면 이름(구조 26, 표시 이름 또는 통상명칭)
  }
  return cur < 0 ? out : out + '</optgroup>';
}

/* ---------- 검색 ---------- */
function setSearchMode(mode){
  searchMode = mode;
  // 뷰 전환 = 탭 계약(선택상태 announce + roving tabindex). 같은 규약을 검색에도 적용(우측 패널의 탭은 2026-11-03 에 없앴다).
  $$('#sTabs .tab').forEach(b => {
    const on = (b.id === 'tabKeyword') === (mode === 'keyword');
    b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
  });
  $('#sKeywordPane').classList.toggle('hidden', mode!=='keyword');
  $('#sCategoryPane').classList.toggle('hidden', mode!=='category');
  runSearch();
  if(mode==='keyword') setTimeout(() => $('#sInput').focus(), 30);
}
//  검색 창 하나를 세 모드로 쓴다(docs/TOPBAR-NAV-SEARCH.md): 개인(state.entries 를 브라우저 안에서 거른다), 과제(과제 탭, pcsOpen), 근태(근태 탭, atsOpen, 12절 F15).
//  모드마다 제목, 탭 줄, 과제 고르기 칸, 입력 안내 글이 다르고, 찾을 말은 모드별로 따로 기억한다(창을 다시 열면 그 모드의 마지막 말).
let searchScope = 'personal';
const SRCH_Q = { personal: '', project: '', attend: '' };
function srchShape(scope){
  const pc = scope === 'project', at = scope === 'attend', inp = $('#sInput');
  if(searchScope !== scope){ SRCH_Q[searchScope] = inp.value; inp.value = SRCH_Q[scope] || ''; searchScope = scope; }
  $('#sTitle').textContent = pc ? '과제 일정 검색' : at ? '보고 검색' : '검색';
  $('#sTabs').classList.toggle('hidden', pc || at);
  $('#sProjSelect').classList.toggle('hidden', !pc);
  inp.placeholder = pc ? '찾을 말을 입력하세요 (제목, 장소, 메모)' : at ? '찾을 말을 입력하세요 (일간 보고, 주간 보고)' : '검색';
  if(pc || at){ $('#sKeywordPane').classList.remove('hidden'); $('#sCategoryPane').classList.add('hidden'); }
}
function openSearch(){
  if(atOn()){ atsOpen(); return; }   // 근태 탭: 일간, 주간 보고 검색(F15)
  if(pcOn()){ pcsOpen(); return; }   // 과제 탭: 과제 일정 검색
  srchShape('personal');
  fillCatSelect($('#sCatSelect'), '과제를 선택하세요');
  openModal('#searchModal');
  setSearchMode(searchMode);
}
function hl(text, q){ // 이스케이프 + 대소문자 무시 하이라이트
  if(!q) return esc(text);
  const out = []; const lower = String(text).toLowerCase(); const ql = q.toLowerCase();
  let i = 0;
  for(;;){
    const j = lower.indexOf(ql, i);
    if(j < 0){ out.push(esc(String(text).slice(i))); break; }
    out.push(esc(String(text).slice(i, j)), '<mark>', esc(String(text).slice(j, j+q.length)), '</mark>');
    i = j + q.length;
  }
  return out.join('');
}
function memoSnippet(memo, q){
  if(!memo) return '';
  const lower = memo.toLowerCase(); const j = q ? lower.indexOf(q.toLowerCase()) : -1;
  if(j < 0) return memo.length > 70 ? esc(memo.slice(0,70)) + '…' : esc(memo);
  const s = Math.max(0, j-30), e = Math.min(memo.length, j+q.length+40);
  return (s>0?'…':'') + hl(memo.slice(s,e), q) + (e<memo.length?'…':'');
}
function sRowHtml(e, q){
  const c = catById(e.categoryId);
  const col = validColor(c && c.color);
  const time = e.allDay ? '종일' : (e.startTime ? e.startTime + (e.endTime?'~'+e.endTime:'') : (e.endTime ? '~'+e.endTime : ''));
  const snip = memoSnippet(e.memo, q);
  const badges = `${e.recur?`<span class="s-badge">${ICON.repeat} ${esc(recurLabel(e))}</span>`:''}${(e.endDate&&e.endDate>e.date)?`<span class="s-badge">${ICON.calendar} ${fmtShort(e.date)}~${fmtShort(e.endDate)}</span>`:''}`;
  return `<button class="s-row" data-goto="${esc(e.date)}" data-id="${esc(e.id)}">
    <span class="dot" style="background:${col}"></span>
    <div style="min-width:0">
      <div class="s-title">${hl(e.title, q)}</div>
      ${snip?`<div class="s-memo">${snip}</div>`:''}
      <div class="s-meta">${c?(catIdent(c)?`<b>${hl(catIdent(c),q)}</b> `:'')+hl(c.name,q):''}${time?(c?', ':'')+esc(time):''}${badges}</div>
    </div>
  </button>`;
}
function groupByDateHtml(list, q, asc){
  const byDate = {};
  for(const e of list) (byDate[e.date] = byDate[e.date] || []).push(e);
  const dates = Object.keys(byDate).sort();
  if(!asc) dates.reverse();
  return dates.map(ds => {
    const items = byDate[ds].sort(entrySort);
    return `<div class="s-date">${fmtDateK(ds)} (${items.length}건)</div>` +
           items.map(e => sRowHtml(e, q)).join('');
  }).join('');
}
function runSearch(){
  if(searchScope === 'attend'){ atsRun(); return; }   // 근태 보고 검색: 연 때 읽어 둔 것을 거른다(F15)
  const sum = $('#sSummary'), res = $('#sResults');
  if(searchMode === 'keyword'){
    const q = $('#sInput').value.trim();
    if(!q){ sum.textContent = ''; res.innerHTML = '<div class="s-empty">검색어를 입력하세요.</div>'; return; }
    const ql = q.toLowerCase();
    const hits = state.entries.filter(e =>
      e.title.toLowerCase().includes(ql) ||
      (e.memo||'').toLowerCase().includes(ql) ||
      catHit(catById(e.categoryId), ql));   // 표시 이름과 통상명칭 둘 다로 찾는다(구조 26)
    if(!hits.length){ sum.innerHTML = `'<b>${esc(q)}</b>': 일치하는 기록이 없습니다.`; res.innerHTML = '<div class="s-empty">검색 결과가 없습니다.</div>'; return; }
    const days = new Set(hits.map(e => e.date)).size;
    sum.innerHTML = `'<b>${esc(q)}</b>': <b>${hits.length}개</b> 기록, <b>${days}일</b>`;
    res.innerHTML = groupByDateHtml(hits, q, false);
  }else{
    const catId = $('#sCatSelect').value;
    if(!catId){ sum.textContent = ''; res.innerHTML = '<div class="s-empty">과제를 선택하세요.</div>'; return; }
    const c = catById(catId);
    const list = state.entries.filter(e => e.categoryId === catId);
    if(!list.length){ sum.innerHTML = `<b>${catLabelHtml(c, true)}</b>: 기록이 없습니다.`; res.innerHTML = '<div class="s-empty">검색 결과가 없습니다.</div>'; return; }
    const dates = list.map(e => e.date).sort();
    const upper = list.map(e => (e.recur && e.recur.until) ? e.recur.until : (e.endDate || e.date))
      .reduce((a,b) => maxStr(a,b), dates[dates.length-1]);   // 기간/반복 종료까지 반영한 상한
    sum.innerHTML = `<b>${catLabelHtml(c, true)}</b>: 총 <b>${list.length}건</b>, ${fmtDateK(dates[0])} ~ ${fmtDateK(upper)}`;
    res.innerHTML = groupByDateHtml(list, '', true);
  }
}
/* ── 글자 단추 + 띄움 칸(공용 부품, docs/POPUP-PLACEMENT.md #asPop) ──────────────────────────────
 *  단추: .as-dt[data-aspk="<칸>"][aria-controls="asPop"] 를 어디에 두든 된다(월간 머리 줄, 상단바 이동 줄의 기간 자리 #navPer).
 *  띄움 칸: #asPop 하나. 칸마다 .as-pk[data-pk="<칸>"] 이 있고 연 칸만 보인다.
 *    act, date, plan = 월간 날짜 칸(시안 v4 결정 16), img = 월간 그림 칸 메뉴(시안 A, 2026-11-10). 주간 목록 기간 칸(awp, F13)은 F14 에서 ⚲ 보기 팝업으로 바꿨고 F23(월별 주간보고)에서 걷었다.
 *  asPopOpen(k, anchor?, imgId?): 연다. 같은 단추를 다시 누르면 닫는다. 열 때 한 번 단추 아래에 자리를 잡는다(스크롤해도 따라가지 않는다).
 *  asPopClose(focusBtn?): 닫는다. focusBtn 이면 연 단추로 포커스를 돌린다(Esc, 메뉴 항목 고르기).
 *  단추 누르기, 바깥 누르기, Esc 는 문서 처리기 한 곳(asPopBind)이 받는다. 메뉴 칸(.as-menu)은 열 때 고른 항목(없으면 첫 날짜 칸, 그다음 첫 항목)으로
 *  포커스를 옮기고 위아래 화살표, Home, End 로 항목 사이를 다닌다. 날짜 칸이 없는 메뉴는 Tab 이면 닫고 단추로 돌아간다.
 *  기억하지 않는다. 'img' 는 단추가 과제마다 달라 연 단추(__asPopB)와 과제(__asPopImg)를 둔다. */
let __asPopK = '', __asPopB = null, __asPopImg = '';
function asPopClose(focusBtn){
  const pop = $('#asPop'); if(!pop) return;
  const k = __asPopK, ob = __asPopB, img = __asPopImg; __asPopK = ''; __asPopB = null; __asPopImg = '';
  pop.classList.add('hidden');
  $$('[data-aspk]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  if(ob) ob.setAttribute('aria-expanded', 'false');
  //  그림 칸은 열린 사이 다시 그려질 수 있어 끊긴 단추면 그 과제의 지금 칸으로 돌린다
  if(focusBtn && k){ const b = ob && ob.isConnected ? ob : (img ? rptMSlotBtn(img) : asPopBtn(k)); if(b && !b.disabled) b.focus(); }
}
//  연 단추가 숨었으면(화면이나 탭을 바꿈) 칸도 닫는다. 상단바 기간 자리를 다시 정할 때(navPerSync) 부른다. 그림 칸은 rptMImgPaint 가 맡는다.
function asPopSync(){
  if(!__asPopK || __asPopK === 'img') return;
  const b = __asPopB;
  if(!b || !b.isConnected || b.closest('.hidden')) asPopClose();
}

/* ---------- 노트(멀티노트): 깃로그 · TODO · 메일 ---------- */
const todoById = id => (state.todos || []).find(t => t.id === id) || null;
function todoEndDate(t){ return (t && t.endDate && t.endDate > t.due) ? t.endDate : (t ? t.due : ''); }
function todoCoversDate(t, date){ return !!(t && t.due && date && t.due <= date && todoEndDate(t) >= date); }
function todoNoteDate(t){
  if(todoCoversDate(t, selectedDate)) return selectedDate;
  return (t && t.due) ? t.due : '';
}
function normalizeTodoDayNotes(raw, due, endDate){
  const out = {};
  if(!raw || typeof raw !== 'object' || !due) return out;
  const last = (endDate && endDate > due) ? endDate : due;
  for(const [date, text] of Object.entries(raw)){
    const v = String(text ?? '').trim();
    if(/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= due && date <= last && v) out[date] = v;
  }
  return out;
}
function toggleTodo(id){ if(peerReadOnly()) return; const t = todoById(id); if(!t) return;
  t.done = !t.done; t.completedAt = t.done ? nowIso() : ''; t.updatedAt = nowIso(); save(); }
function updateTodo(id, f){ if(peerReadOnly()) return; const t = todoById(id); if(!t) return;
  if('text' in f){ const v = String(f.text || '').replace(/\s+/g, ' ').trim(); if(v) t.text = v; }
  if('due' in f) t.due = /^\d{4}-\d{2}-\d{2}$/.test(f.due || '') ? f.due : '';
  if('endDate' in f) t.endDate = (/^\d{4}-\d{2}-\d{2}$/.test(f.endDate || '') && t.due && f.endDate > t.due) ? f.endDate : '';
  if(t.due === '' || (t.endDate && t.endDate <= t.due)) t.endDate = '';   // 기한 없거나 종료<=시작이면 기간 해제
  const isPeriod = !!(t.endDate && t.endDate > t.due);
  if('note' in f) t.note = String(f.note ?? '');   // 설명(여러 줄 · 줄바꿈 보존)
  let dn = Object.assign({}, t.dayNotes || {}, f.dayNotes || {});
  // 이중 설명 모델 이관(무손실): 기간 할일=dayNotes만 / 단일 할일=note만.
  if(isPeriod){
    const nv = String(t.note || '').trim();   // 단일→기간(또는 레거시 기간+note): 전역 note를 시작일 dayNote로 이관
    if(nv && !String(dn[t.due] || '').trim()) dn[t.due] = t.note;
    t.note = '';
  } else {
    const rv = String(dn[t.due] || '').trim();   // 기간→단일(또는 단일의 잔여 dayNote): 시작일 dayNote를 note로 복귀
    if(rv && !String(t.note || '').trim()) t.note = dn[t.due];
    dn = {};   // 단일 할일은 dayNotes 미보유(정합)
  }
  t.dayNotes = normalizeTodoDayNotes(dn, t.due, t.endDate);
  if('categoryId' in f) t.categoryId = catIdOrGita(f.categoryId);   // 비면 기타(DEFAULT-TASKS §4.2)
  if('prio' in f) t.prio = f.prio === 'high' ? 'high' : 'normal';
  t.updatedAt = nowIso(); save();
}
function deleteTodo(id){ if(peerReadOnly()) return; state.todos = (state.todos || []).filter(t => t.id !== id); save(); }

// 좁은 폭(<=760)에서만 하단 시트를 올림(넓은 폭은 우측 패널이 상시 노출이라 무동작)
//  S5 — 나란히 보기(열람 창)에서는 폭과 무관하게 상세 패널이 접혀 있고, 날짜를 누르면 이 시트로 올라온다(좁은 폭 시트와 같은 길).
function openSheetIfNarrow(){ if(window.innerWidth <= 760 || peerSide()){ panelSheetOpen = true; document.body.classList.add('sheet-open'); } }
function closeSheet(){ panelSheetOpen = false; document.body.classList.remove('sheet-open'); }
function dueLabel(due){
  if(!due) return '';
  const today = todayYmd();
  if(due === today) return '오늘';
  if(due === addDays(today, 1)) return '내일';
  if(due === addDays(today, -1)) return '어제';
  const d = parseYmd(due);
  return `${d.getMonth()+1}/${d.getDate()}`;
}
function todoPeriodLabel(t){
  if(!t || !t.due) return '';
  const s = dueLabel(t.due);
  return (t.endDate && t.endDate > t.due) ? `${s}~${dueLabel(t.endDate)}` : s;
}
//  opts.panel = 우측 패널의 그날 목록(기한 글자는 기간 할 일에만, 제목은 자르지 않음). opts.all = 할 일 목록 팝업(기한 글자 늘, 행을 누르면 그 날짜로: data-go).
//  줄 끝 ✕ 는 어느 쪽에도 없다. 지우기는 날짜 패널에서 제목을 눌러 펼친 상세의 [삭제](docs/DAY-PANEL-TODO-TITLE.md).
//  opts.noDot = 줄 끝 과제 색점을 빼기(할 일 목록 팝업은 과제별 소제목에 색점이 있다, §7.2).
//  ★ 날짜 패널의 제목은 일정 줄처럼 누르면 아래에 들여쓴 상세(dpTdDetHtml)를 펼친다(docs/PC-WATCH-2.md §7.1). 패널 안 수정 폼은 없다.
//    설명(메모)은 줄이 아니라 그 상세에 나온다. 고치기는 상세의 [수정] = [+ 추가] 창의 할 일 수정(openTodoEdit).
function todoRowHtml(t, opts){
  opts = opts || {};
  //  ★ P2: 열람 창(PEER)은 같은 행을 **읽기 전용**으로 그린다. 체크와 중요는 상태 표시(span, data-act 없음),
  //    상세는 펼쳐 볼 수 있지만 [수정] [삭제]가 없다. 보이는 정보(완료, 중요, 마감, 과제)는 같다.
  const ro = PEER;
  const cat = catById(t.categoryId);
  const overdue = todoIsOverdue(t);
  const showDue = opts.all ? true : (opts.panel ? !!(t.due && t.endDate && t.endDate > t.due) : !!t.due);
  const dueHtml = showDue ? `<span class="todo-due${overdue?' od':''}">${esc(t.due ? todoPeriodLabel(t) : '기한 없음')}</span>` : '';
  const dueUnder = !!(opts.panel && dueHtml);   // 좁은 패널에서는 기간 글자를 글 아래 줄에 둔다(글자가 한 자씩 꺾이지 않게)
  const due = dueUnder ? '' : dueHtml;
  const open = !!opts.panel && DP.open === dpTdKey(t);
  //  날짜 패널: 제목은 전부 보이니 title 툴팁이 없다. 누르면 상세를 펼치고 접는다(키보드는 Enter, Space)
  const textAttr = opts.panel ? ` data-dp="td" role="button" tabindex="0" aria-expanded="${open}"` : '';
  const check = ro
    ? `<span class="todo-check" role="img" aria-label="${t.done ? '완료' : '미완료'}">${t.done ? ICON.boxCheck : ICON.box}</span>`
    : `<button class="todo-check" data-act="toggle" aria-label="${t.done ? '완료 해제' : '완료 표시'}">${t.done ? ICON.boxCheck : ICON.box}</button>`;
  const star = ro
    ? (t.prio === 'high' ? `<span class="todo-star-btn on" role="img" aria-label="중요">${ICON.starFill}</span>` : '')
    : `<button class="todo-star-btn${t.prio==='high'?' on':''}" data-act="star" title="중요 표시" aria-label="중요 토글">${t.prio==='high'?ICON.starFill:ICON.star}</button>`;
  const dot = (cat && !opts.noDot) ? `<span class="todo-dot" style="background:${validColor(cat.color)}" title="${esc(catLabel(cat))}"></span>` : '';
  return `<div class="todo-row${t.done ? ' done' : ''}${open ? ' open' : ''}${flashTodoId===t.id?' flash':''}" data-id="${esc(t.id)}"${opts.all ? ` data-go="${esc(t.due || '')}"` : ''}>
    ${opts.panel ? dpGripHtml() : ''}${check}
    <div class="todo-main"><span class="todo-text"${textAttr}>${esc(t.text)}</span>${dueUnder ? `<div class="todo-dueline">${dueHtml}</div>` : ''}</div>
    ${due}${dot}
    ${star}
  </div>` + (open ? dpTdDetHtml(t) : '');
}
/* ---------- 할 일 목록 팝업(docs/PERSONAL-PANEL.md §2.1) ----------
   패널 맨 아래 한 줄(#dpFoot)이 연다. 공용 모달(openModal) 골격(#todoAllModal)이고, 묶음은 기한 초과, 기한 없음, 완료 셋이다.
   날짜가 있고 아직 안 지난 할 일은 달력과 패널에서 보니 여기에 넣지 않는다. 완료는 처음엔 접혀 있다(taDoneOpen).
   각 묶음 안은 과제별 소제목(과제 색점, 이름, 개수. 기한 초과는 끝에 그 과제의 가장 오래된 기한)으로 나눈다(docs/PC-WATCH-2.md §7.2).
   소제목 순서는 과제 목록 순서, 과제 없는 할 일은 끝. 소제목을 누르면 그 과제만 접힌다(taPjFold, 팝업을 다시 열면 다 펼침, 기억하지 않음).
   과제 안은 ★ 중요 먼저, 그다음 날짜순(완료는 최근에 끝낸 순). 소제목에 색점이 있으니 줄의 과제 색점은 뺀다.
   같은 보기의 과제를 따른다. 날짜 있는 할 일을 누르면 그 날짜로 가서 패널에서 강조한다. */
let taDoneOpen = false;
const taPjFold = new Set();   // 접은 과제 소제목 열쇠('묶음|과제 id', 과제 없음은 빈 id)
//  기한 초과: 안 끝낸 할 일, 기한(여러 날이면 끝 날짜)이 오늘보다 앞
function todoIsOverdue(t, today){ return !!(t && !t.done && t.due && todoEndDate(t) < (today || todayYmd())); }
function todoAllGroups(){
  const today = todayYmd();
  const all = (state.todos || []).filter(t => viewTodoPass(t, true));
  const open = all.filter(t => !t.done);
  const sortS = (x, y) => ((y.prio === 'high') - (x.prio === 'high'))            // 중요 먼저
    || (x.due ? todoEndDate(x) : '9999-99-99').localeCompare(y.due ? todoEndDate(y) : '9999-99-99')   // 기한 빠른 순(끝 날짜)
    || String(x.createdAt).localeCompare(String(y.createdAt));
  const done = all.filter(t => t.done).sort((x, y) => String(y.completedAt || y.updatedAt).localeCompare(String(x.completedAt || x.updatedAt)));
  return [
    { key: 'over', label: '기한 초과', items: open.filter(t => todoIsOverdue(t, today)).sort(sortS) },
    { key: 'nodate', label: '기한 없음', items: open.filter(t => !t.due).sort(sortS) },
    { key: 'done', label: '완료', items: done },
  ];
}
//  묶음 하나를 과제별로 나눈다: [{ cid, cat, items }]. 순서는 과제 목록(state.categories) 순서, 과제 없는(또는 없어진 과제의) 할 일은 끝. 과제 안 순서는 들어온 그대로
function todoAllByProject(items){
  const by = new Map();
  for(const t of items){ const c = catById(t.categoryId), k = c ? c.id : ''; if(!by.has(k)) by.set(k, []); by.get(k).push(t); }
  const out = [];
  for(const c of (state.categories || [])) if(by.has(c.id)){ out.push({ cid: c.id, cat: c, items: by.get(c.id) }); by.delete(c.id); }
  if(by.has('')) out.push({ cid: '', cat: null, items: by.get('') });
  return out;
}
//  과제 소제목 하나(누르면 그 과제만 접힘). 기한 초과는 끝에 가장 오래된 기한(끝 날짜 기준, 기한 초과의 판정과 같다)
function todoAllPjHtml(gk, p){
  const k = gk + '|' + p.cid, folded = taPjFold.has(k);
  const oldest = gk === 'over' ? p.items.map(todoEndDate).filter(Boolean).sort()[0] : '';
  const dot = p.cat ? `<i class="ta-pj-dot" style="background:${validColor(p.cat.color)}" aria-hidden="true"></i>` : '<i class="ta-pj-dot ta-pj-none" aria-hidden="true"></i>';
  return `<button type="button" class="ta-pj" data-ta="pj" data-k="${esc(k)}" aria-expanded="${!folded}"><span class="ta-pj-tw" aria-hidden="true">${folded ? '▸' : '▾'}</span>${dot}`
    + `<span class="ta-pj-nm" title="${p.cat ? esc(catLabel(p.cat)) : '과제 없음'}">${p.cat ? catLabelHtml(p.cat) : '과제 없음'}</span><span class="ta-pj-n">${p.items.length}</span>`
    + (oldest ? `<span class="ta-pj-old">${esc(fmtShort(oldest))}부터</span>` : '') + '</button>'
    + (folded ? '' : `<div class="dp-todos">${p.items.map(t => todoRowHtml(t, { all: true, noDot: true })).join('')}</div>`);
}
function todoAllHtml(){
  return todoAllGroups().map(x => {
    const tog = x.key === 'done' ? `<button type="button" class="ta-tog" data-ta="tog" aria-expanded="${taDoneOpen}">${taDoneOpen ? '접기' : '펼치기'}</button>` : '';
    const body = (x.key === 'done' && !taDoneOpen) ? '' : (x.items.length ? todoAllByProject(x.items).map(p => todoAllPjHtml(x.key, p)).join('') : '<div class="ta-none">없음</div>');
    return `<section class="ta-grp" data-grp="${x.key}"><h3 class="ta-h${x.key === 'over' ? ' od' : ''}">${esc(x.label)} <span class="dp-grp-n">${x.items.length}</span>${tog}</h3>${body}</section>`;
  }).join('');
}
function renderTodoAll(){ const b = $('#taBody'); if(b) b.innerHTML = todoAllHtml(); }
function openTodoAll(){ taDoneOpen = false; taPjFold.clear(); renderTodoAll(); openModal('#todoAllModal'); }
//  팝업 안 조작: 완료 묶음 펼치기와 접기, 체크, ★ 는 그 자리에서 바꾸고(팝업, 패널, 달력을 함께 다시 그린다), 행의 나머지를 누르면 그 날짜로 간다(기한 없는 할 일은 갈 곳이 없다).
function todoAllClick(ev){
  if(ev.target.closest('[data-ta="tog"]')){ taDoneOpen = !taDoneOpen; renderTodoAll(); return; }
  { const pj = ev.target.closest('[data-ta="pj"]');   // 과제 소제목: 그 과제만 접고 편다. 포커스는 같은 소제목에
    if(pj){ const k = pj.dataset.k; if(taPjFold.has(k)) taPjFold.delete(k); else taPjFold.add(k); renderTodoAll();
      const b = [...document.querySelectorAll('#taBody [data-ta="pj"]')].find(x => x.dataset.k === k); if(b) try{ b.focus({ preventScroll: true }); }catch(_){}
      return; } }
  const row = ev.target.closest('.todo-row'); if(!row) return;
  const act = ev.target.dataset.act, id = row.dataset.id;
  if(act === 'toggle' || act === 'star'){
    if(peerReadOnly() || guardEdit()) return;
    if(act === 'toggle') toggleTodo(id);
    else { const t = todoById(id); if(t) updateTodo(id, { prio: t.prio === 'high' ? 'normal' : 'high' }); }
    renderTodoAll(); renderPanel(); renderGrid();
    return;
  }
  if(act) return;
  const go = row.dataset.go;
  if(!go) return;
  closeModal('#todoAllModal');
  flashTodoId = id;
  selectDate(go);
}
// 일정 편집 라우팅: 모든 일정은 한 화면 폼에서 고친다(결정 10). 예전 기록 창은 커밋 기록 전용이라 Git 기능과 함께 없앴다.
//  반복 일정도 한 화면 폼에서 고친다(예전엔 기록 창으로 갔다). 반복 세부 값은 qaRecurOrig 로 보존된다.
function editEntry(id){
  const e = entryById(id);
  if(e) openQuickAdd(null, 'event', id);
}
//  [+ 추가]와 날짜 두 번 누르기의 종류 기본값: 보기가 할 일만이면 할 일, 아니면 일정(종류는 입력 창 위의 [일정 | 할 일] 에서 바꾼다)
function openAddOnDate(date){ openQuickAdd(date, viewKinds.ev ? 'event' : 'todo'); }
function openQuickAdd(date, type, entryId, todoId){
  //  ★ 열람 창에서는 열지 않는다. 빈 칸 **더블클릭**으로 여기 닿는다(grid 의 dblclick 핸들러) —
  //    ＋추가 버튼을 감춰도 그 길은 남아 있었다.
  if(PEER){ try{ toast('읽기 전용 보기라 여기서는 기록을 만들 수 없습니다', 'info'); }catch(_){} return; }
  if(!entryId && !todoId && guardEdit()) return;   // 연결 잠금(§4). 편집 열기(entryId, todoId)는 읽기라 그대로
  qaEditId = entryId || null;
  const e = qaEditId ? entryById(qaEditId) : null;
  const td = (!e && todoId) ? todoById(todoId) : null;
  qaTodoId = td ? td.id : null; qaTodoNoteDate = '';
  qaType = e ? 'event' : td ? 'todo' : ((type === 'todo') ? 'todo' : 'event');   // 수정은 일정(entryId)과 할 일(todoId) 둘 다
  fillCatSelect($('#qaCat'));   // 빈 선택지 없음(DEFAULT-TASKS §4.2)
  locBind('qa');                // 장소 칸(직접 입력 + 공용 회의실 추천). 칸이 고정이라 한 번만 걸린다
  // 편집 모드: 일정/할일 토글 숨기고 '일정 수정' 또는 '할 일 수정' 타이틀. [삭제]는 할 일 수정에만(일정 삭제는 반복 확인이 있는 날짜 패널에서)
  $('#quickAdd .qa-tg').classList.toggle('hidden', !!(e || td));
  $('#qaEditTitle').classList.toggle('hidden', !(e || td));
  $('#qaEditTitle').textContent = td ? '할 일 수정' : '일정 수정';
  $('#qaDel').classList.toggle('hidden', !td); $('#qaDelSp').classList.toggle('hidden', !td);
  qaRecurOrig = (e && e.recur && e.recur.freq) ? normRecur(e.recur) : null;
  qaRecurExcept = (e && Array.isArray(e.recurExcept)) ? e.recurExcept.slice() : [];
  const t = qaTimeEls();
  qaAdShown = false; qaKeep = null; if(t.s) t.s.disabled = false; if(t.e) t.e.disabled = false;   // 종일 잠금은 아래 qaSyncType 이 값에 맞춰 다시 건다
  if(e){
    $('#qaTitle').value = e.title;
    $('#qaDate').value = e.date;
    $('#qaEndDate').value = (e.endDate && e.endDate > e.date) ? e.endDate : e.date;
    setCatSelectValue($('#qaCat'), e.categoryId || '');   // 목록에 없는 과제는 보존 옵션으로 보여 준다
    $('#qaAllDay').checked = !!e.allDay;
    writeTimeIn(t.s, e.startTime); writeTimeIn(t.e, e.endTime);
    qaEndDirty = !!e.endTime;
    $('#qaRecur').value = qaRecurOrig ? qaRecurOrig.freq : '';
    locSet('qa', e.location || '');
    $('#qaMemo').value = e.memo || '';
  } else if(td){
    //  할 일 수정: 제목, 기한과 종료일, 과제(목록에 없으면 보존 옵션, 빈 과제는 기타), 중요, 설명(여러 날 할 일은 그날 설명, 아니면 설명)
    const period = !!(td.due && td.endDate && td.endDate > td.due);
    $('#qaTitle').value = td.text;
    $('#qaDate').value = td.due || '';
    $('#qaEndDate').value = period ? td.endDate : '';
    setCatSelectValue($('#qaCat'), td.categoryId || gitaTaskId() || '');
    $('#qaAllDay').checked = false;
    writeTimeIn(t.s, ''); writeTimeIn(t.e, '');
    qaEndDirty = false;
    $('#qaRecur').value = '';
    locSet('qa', '');
    qaTodoNoteDate = period ? todoNoteDate(td) : '';
    $('#qaMemo').value = period ? String((td.dayNotes || {})[qaTodoNoteDate] || '') : String(td.note || '');
    $('#qaPrio').checked = td.prio === 'high';
  } else {
    setCatSelectValue($('#qaCat'), filterFirstCat() || '');   // 필터로 고른 과제 중 목록 순서로 첫째, 없으면 기타
    const d0 = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : selectedDate;
    $('#qaTitle').value = '';
    $('#qaDate').value = d0;
    $('#qaEndDate').value = (qaType === 'todo') ? '' : d0;   // 일정은 시작일과 같게(하루 일정), 할 일은 비움(선택)
    $('#qaAllDay').checked = false;   // 신규 일정: 종일 기본 OFF(시간 입력 첫 화면 노출)
    writeTimeIn(t.s, ''); writeTimeIn(t.e, '');
    qaEndDirty = false;
    $('#qaRecur').value = '';
    locSet('qa', '');
    $('#qaMemo').value = '';
    $('#qaPrio').checked = false;
  }
  qaPrevStart = $('#qaDate').value;
  remSetUi('qa', e ? e.remind : null);   // 편집=저장값 역환산, 신규=놓침 방지(기본)
  qaSyncType();
  openModal('#quickAdd');
  qaLockHeight();
  var _qa=$('#quickAdd'); _qa.__openSnap = formSnapshot(_qa);   // dirty-check 기준(폼 채운 뒤)
  setTimeout(() => $('#qaTitle').focus(), 30);
}
//  날짜 패널(일정과 같은 들여쓴 상세)의 할 일 [수정]: [+ 추가] 창을 할 일 수정으로 연다
function openTodoEdit(id){ if(todoById(id)) openQuickAdd(null, 'todo', null, id); }
function closeShotViewer(ev){
  ev?.preventDefault?.();
  ev?.stopPropagation?.();
  const ov = $('#shotViewer'), out = $('#shotViewerImg');
  if(out) out.removeAttribute('src');
  if(ov){ ov.classList.add('hidden'); ov.setAttribute('aria-hidden', 'true'); delete ov.dataset.rptm; }
  //  월간 보고 그림 크게 보기 모드(rptMImgZoom)를 걷는다: 아래 [빼기] [닫기]를 숨기고 머리 × 를 되살린다
  const ft = $('#shotViewerFoot'), x = $('#shotViewerClose');
  if(ft) ft.classList.add('hidden');
  if(x) x.classList.remove('hidden');
}
//  bindMain 에서 뗀 달력 몫(이동 줄, 사진 보기, 일자 패널, 달 고르기, 달력 칸, 검색). 메인 창과 열람 프레임이 쓴다.
//  core 의 bind() 가 bindMainFirst 다음, bindMain 앞에 부른다(docs/WEB-SPLIT.md 3.C, 손 풀이 H-B1, H-B2).
function bindCal(){
  //  공유 이동 줄: 개인 탭과 과제 탭이 같은 단추를 쓰고, nav* 가 지금 탭의 달력으로 보낸다(docs/TOPBAR-NAV-SEARCH.md)
  $('#btnPrev').addEventListener('click', navPrev);
  $('#btnNext').addEventListener('click', navNext);
  $('#btnToday').addEventListener('click', navToday);
  { const vs = $('#calViewSeg'); if(vs) vs.addEventListener('click', ev => { const b = ev.target.closest('[data-calview]'); if(b) navSetView(b.dataset.calview); }); }
  window.addEventListener('resize', navPerPlace);   // 근태 주간, 월간 기간 자리의 높이(이동 단추 줄 하나)
  window.addEventListener('resize', dpStuckSoon);   // 오늘 패널 묶음 머리의 붙음 표시(열람 프레임도 쓴다, H-B5)
  $('#shotViewerClose').addEventListener('click', closeShotViewer);
  $('#shotViewer .shotViewer-card').addEventListener('click', ev => ev.stopPropagation());
  $('#shotViewer').addEventListener('click', ev => { if(ev.target.id === 'shotViewer') closeShotViewer(ev); });
  document.addEventListener('keydown', ev => {
    if(ev.key !== 'Escape' || $('#shotViewer')?.classList.contains('hidden')) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    closeShotViewer();
  }, true);
  $('#btnSearch').addEventListener('click', openSearch);

  $('#dpSheetClose').addEventListener('click', closeSheet);        // 좁은 폭 하단 시트 닫기 손잡이
  $('#dpBody').addEventListener('scroll', dpStuckSoon, { passive: true });   // 붙은 묶음 머리 표시(DAY-PANEL-CARDS 결정 5, 6)

  $('#dpBody').addEventListener('click', ev => {
    //  할 일 상세(들여쓴 상세, §7.1)의 [수정] = [+ 추가] 창의 할 일 수정, [삭제] = 할 일 지우기의 유일한 자리(실행 취소 있음, 줄 끝 ✕ 는 없앴다)
    const det = ev.target.closest('.dp-tdet');
    if(det){
      const act = ev.target.dataset.act, id = det.dataset.tid; if(!act || !id) return;
      if(peerReadOnly()){ renderPanel(); return; }   // P2 — 열람 창에는 [수정] [삭제]를 그리지 않는다
      if(act === 'edit'){ openTodoEdit(id); return; }
      if(act === 'del'){ if(guardEdit()) return; const rm = todoById(id), ix = rm ? (state.todos || []).indexOf(rm) : -1; deleteTodo(id); renderPanel(); renderGrid(); if(rm) toast('할 일을 삭제했습니다', 'success', {label:'실행 취소', fn:()=>{ restoreTodo(rm, ix); renderPanel(); renderGrid(); }}); }
      return;
    }
    // TODO 행 액션 (제목 누름은 data-dp 라 #dayPanel 핸들러가 펼친다. 일정 상세의 [수정] [삭제]도 아래 #dayPanel 핸들러가 처리)
    const row = ev.target.closest('.todo-row'); if(!row) return;
    const act = ev.target.dataset.act; if(!act) return;
    if(peerReadOnly()){ renderPanel(); return; }   // P2 — 열람 창: 체크·중요 없음(행에 data-act 도 안 그린다)
    if((act === 'toggle' || act === 'star') && guardEdit()){ renderPanel(); return; }   // 체크 표시도 되돌린다
    if(act === 'toggle'){ toggleTodo(row.dataset.id); renderPanel(); renderGrid(); }
    else if(act === 'star'){ const t = todoById(row.dataset.id); if(t){ updateTodo(row.dataset.id, {prio: t.prio==='high'?'normal':'high'}); renderPanel(); renderGrid(); } }
  });
  //  할 일 제목(role=button, data-dp="td")은 Enter, Space 로도 펼친다
  $('#dpBody').addEventListener('keydown', ev => {
    if(ev.isComposing || ev.keyCode === 229) return;   // 한글 IME 조합 중 Enter 무시
    const t = ev.target;
    if(t && t.dataset && t.dataset.dp === 'td' && (ev.key === 'Enter' || ev.key === ' ')){ ev.preventDefault(); ev.stopPropagation(); t.click(); }
  });
  dpOrderInit();   // 일정과 할 일 순서 바꾸기: ⠿ 끌기와 Alt+↑↓(0.28.0, docs/ITEM-ORDER.md)

  /* 연·월 점프 */
  const jump = $('#jumpMonth');
  $('#btnTitle').addEventListener('click', () => {
    jump.value = navJumpValue();   // 지금 탭(개인, 과제)의 제목 달
    jump.classList.toggle('hidden');
    if(!jump.classList.contains('hidden')) jump.focus();
  });
  jump.addEventListener('change', () => {
    const m = /^(\d{4})-(\d{2})$/.exec(jump.value);
    if(m) navJumpTo(+m[1], +m[2]-1);
    jump.classList.add('hidden');
  });
  $('#btnMore').addEventListener('click', ev => { ev.stopPropagation(); $('#themeMenu').classList.add('hidden'); $('#moreMenu').classList.toggle('hidden');
    if(!$('#moreMenu').classList.contains('hidden')){ ahSyncEntries(); ahProbeIfUnknown(); } });   // J1 — 열 때 「⚙ 관리」 표시를 맞추고, 모르면 조용히 묻는다
  { const m = $('#btnMore'); if(m){ m.addEventListener('pointerenter', ahProbeIfUnknown); m.addEventListener('focus', ahProbeIfUnknown); } }
  $('#btnTheme').addEventListener('click', ev => { ev.stopPropagation(); $('#moreMenu').classList.add('hidden'); $('#themeMenu').classList.toggle('hidden'); });

  bindFilterbar();   // 보기 단추와 팝업(docs/PERSONAL-PANEL.md, docs/FILTER-MULTI.md)
  { const ta = $('#taBody'); if(ta) ta.addEventListener('click', todoAllClick); }   // 할 일 목록 팝업

  /* 그리드: 선택 / 칩 수정 / 더블클릭 새 기록 / 드래그 이동 */
  const grid = $('#grid');
  grid.addEventListener('click', ev => {
    const chip = ev.target.closest('.chip');
    if(chip){
      // 통일 규칙: 칩 클릭 = 드러내기(reveal). 편집은 드러난 항목에서 한 번 더(일정=카드 [수정] / 할 일=행 텍스트).
      //  ★ 선택 날짜 = **누른 칸의 날짜**(docs/BUG-RANGE-CHIP-CLICK.md B1). data-occ 는 그 발생의 **시작일**이라,
      //    9/29~10/2 막대를 10월 달력의 10/1 칸에서 누르면 9/29 가 골라져 9월로 넘어갔다(달이 번갈아 바뀌는 버그).
      //    패널(entriesOn, dayTodosList)은 그날에 걸친 기간 항목을 모두 보이므로 누른 날짜에서도 카드·행이 보인다(B2).
      //    칸 밖에 그려진 칩만 data-occ 로 대체(B4).
      //  ★ 내 창의 막대(.chip-bar)는 칸 밖(주 줄)에 놓이므로 누른 자리의 칸을 가로 위치로 찾는다(chipCellDate, 결정 2).
      //    열람 창의 칸 안 칩은 예전처럼 chip.closest('.cell') 이다(같은 함수, 갈래 없음).
      const cellDs = chipCellDate(chip, ev);
      const chipDs = cellDs || chip.dataset.occ || selectedDate;
      //  할 일 칩 → 그 날짜가 선택되고 패널의 그 할 일 행이 강조된다(탭 전환 없음, 일정 칩과 같은 동작). 패널은 그날 할 일을 늘 보이므로 펴 줄 것이 없다.
      if(chip.dataset.todo){ flashTodoId = chip.dataset.todo; selectDate(chipDs, {stay:true}); return; }
      flashTargetId = chip.dataset.id; selectDate(chipDs, {stay:true});   // 일정 칩 → 그 날짜 + 그 카드 강조
      return;
    }
    const more = ev.target.closest('.more[data-more]');   // 막대 달력의 +N(칸 밖): 그 날짜를 고른다(칸 안 +N 은 아래 칸 클릭이 맡는다)
    if(more){ selectDate(more.dataset.more, {stay:true}); return; }
    const cell = ev.target.closest('.cell');
    if(cell) selectDate(cell.dataset.date, {stay:true});
  });
  grid.addEventListener('dblclick', ev => {
    if(ev.target.closest('.chip')) return;
    const cell = ev.target.closest('.cell');
    if(cell) openAddOnDate(cell.dataset.date);
  });
  // 키보드 내비(ARIA grid): 셀 자체에 포커스가 있을 때만 — 방향키(일/주)·PgUp/Dn(월)·Home(오늘)·Enter/Space(선택)
  grid.addEventListener('keydown', ev => {
    const cell = ev.target;
    if(!cell.classList || !cell.classList.contains('cell')) return;   // '+N 더보기' 버튼 등 셀 내부 요소는 제외
    if(ev.isComposing || ev.keyCode === 229) return;
    const ds = cell.dataset.date; let target = null;
    switch(ev.key){
      case 'ArrowLeft':  target = addDays(ds, -1); break;
      case 'ArrowRight': target = addDays(ds, 1);  break;
      case 'ArrowUp':    target = addDays(ds, -7); break;
      case 'ArrowDown':  target = addDays(ds, 7);  break;
      case 'Home':       target = todayYmd();      break;
      case 'PageUp':   { if(calView() === 'week'){ target = addDays(ds, -7); break; } const d = parseYmd(ds); const dim = new Date(d.getFullYear(), d.getMonth(), 0).getDate();   target = ymd(new Date(d.getFullYear(), d.getMonth()-1, Math.min(d.getDate(), dim))); break; }
      case 'PageDown': { if(calView() === 'week'){ target = addDays(ds, 7);  break; } const d = parseYmd(ds); const dim = new Date(d.getFullYear(), d.getMonth()+2, 0).getDate(); target = ymd(new Date(d.getFullYear(), d.getMonth()+1, Math.min(d.getDate(), dim))); break; }
      case 'Enter': case ' ': ev.preventDefault(); ev.stopPropagation(); selectDate(ds, {stay:true}); return;
      default: return;
    }
    ev.preventDefault(); ev.stopPropagation();   // 전역 월 이동 핸들러(←/→/Home)와 중복 방지
    focusGridDate(target);
  });
  grid.addEventListener('dragstart', ev => {
    if(PEER){ ev.preventDefault(); return; }   // P2/P3 — 열람 창은 끌어 옮기지 않는다(칩도 draggable=false)
    const chip = ev.target.closest('.chip');
    if(!chip || chip.dataset.kind === 'recur'){ ev.preventDefault(); return; }   // 반복은 드래그 금지(모달에서 수정)
    const dragId = chip.dataset.kind === 'todo' ? chip.dataset.todo : chip.dataset.id;   // 할 일 칩은 data-todo
    //  잡은 자리 기준(결정 3): 막대의 어느 날을 잡았는지(grab)를 싣는다. 놓을 때 (놓은 날 - 잡은 날)만큼 시작과 종료를 함께 옮긴다.
    //  좌표가 없으면 grab 은 그 주 조각의 첫 칸이고, 막대가 아니면 '' 라 예전처럼 data-occ(시작일) 기준이다.
    const grab = chipCellDate(chip, ev);
    ev.dataTransfer.setData('text/plain', JSON.stringify({id:dragId, occ:chip.dataset.occ, grab, kind:chip.dataset.kind||'simple'}));
    ev.dataTransfer.effectAllowed = 'move';
  });
  grid.addEventListener('dragover', ev => {
    const cell = dropCellAt(ev);   // 막대 위에서도 손가락 아래 칸
    if(!cell) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    $$('.cell.drop').forEach(c => c.classList.remove('drop'));
    cell.classList.add('drop');
  });
  grid.addEventListener('dragleave', ev => {
    const cell = ev.target.closest('.cell');
    if(cell && !cell.contains(ev.relatedTarget) && !(ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest('.chip-bar'))) cell.classList.remove('drop');   // 칸에서 그 위 막대로 들어갈 때는 끄지 않는다(dragover 가 다시 켠다)
  });
  grid.addEventListener('dragend', () => $$('.cell.drop').forEach(c => c.classList.remove('drop'))); // 취소/외부 드롭 시 잔상 제거
  grid.addEventListener('drop', ev => {
    ev.preventDefault();
    $$('.cell.drop').forEach(c => c.classList.remove('drop'));
    if(PEER) return;          // 열람 창 — 옮기지 않는다
    if(guardEdit()) return;   // 연결 잠금(§4) — 옮기지 않는다(칩은 제자리)
    const cell = dropCellAt(ev);   // 막대가 덮은 칸도 손가락 아래 칸으로 찾는다
    let p; try{ p = JSON.parse(ev.dataTransfer.getData('text/plain')); }
    catch(_){ p = {id:ev.dataTransfer.getData('text/plain'), kind:'simple'}; }   // 옛 형식 호환
    if(!cell) return;
    const target = cell.dataset.date;
    if(p.kind === 'todo'){                          // 할 일 드래그 = 기한(due) 변경(기간 할 일은 종료일도 같은 만큼 이동, 잡은 자리 기준)
      const t = todoById(p.id); if(!t || !t.due) return;
      const mv = shiftByGrab(t.due, (t.endDate && t.endDate > t.due) ? t.endDate : '', p.grab || t.due, target);
      if(mv.delta === 0) return;
      if(mv.end) t.endDate = mv.end;
      t.due = mv.start; t.updatedAt = nowIso(); save();
      selectDate(target); renderGrid();
      toast(`할 일을 ${fmtDateK(mv.start)}로 옮겼습니다`);
      return;
    }
    const e = entryById(p.id);
    if(!e) return;
    if(p.kind === 'range'){                         // 기간 일정: 시작·종료를 같은 만큼 이동(길이 보존). 잡은 날에서 놓은 날까지의 차이만큼(결정 3)
      const mv = shiftByGrab(e.date, e.endDate, p.grab || p.occ || e.date, target);
      if(mv.delta === 0) return;
      e.date = mv.start;
      e.endDate = mv.end;
    } else {
      if(e.date === target) return;
      e.date = target;
    }
    e.updatedAt = nowIso();
    save();
    selectDate(target);
    renderGrid();    // 같은 달 안에서 드롭해도 칩 위치가 갱신되도록
    toast(p.kind === 'range' ? '기간 일정을 이동했습니다' : `기록을 ${fmtDateK(target)}로 이동했습니다`);
  });

  /* 나란히 보기의 오른쪽 달력(#gridMine · 열람 창 전용 — docs/PEER-SIDE-BY-SIDE.md S6·S11)
     ★ **누르면 그 날짜 선택뿐**이다(왼쪽과 같은 selectDate — 선택 테두리·시트가 양쪽에 함께). 끌기·더블클릭 새 기록·
       키보드 roving 은 달지 않는다(읽기 전용 · 방향키는 왼쪽 달력 기준). 칩을 누르면 왼쪽처럼 상세 탭 + 그 카드 강조까지만.
     ★ 스크롤 잇기 — 펼침·촘촘히에서 두 격자가 따로 스크롤되면 같은 높이로 맞춘 주(S4)가 다시 어긋나 보인다. */
  const gm = $('#gridMine');
  if(gm){
    gm.addEventListener('click', ev => {
      const chip = ev.target.closest('.chip');
      if(chip){
        const chipDs = chipCellDate(chip, ev) || chip.dataset.occ || selectedDate;
        if(chip.dataset.id) flashTargetId = chip.dataset.id;
        selectDate(chipDs, {stay:true});
        return;
      }
      const more = ev.target.closest('.more[data-more]');
      if(more){ selectDate(more.dataset.more, {stay:true}); return; }
      const cell = ev.target.closest('.cell');
      if(cell) selectDate(cell.dataset.date, {stay:true});
    });
    gm.addEventListener('dragstart', ev => ev.preventDefault());   // 칩은 이미 draggable=false — 그래도 끌기 시작 자체를 막는다
    gm.addEventListener('scroll', () => peerScrollLink(gm, grid), { passive: true });
    grid.addEventListener('scroll', () => peerScrollLink(grid, gm), { passive: true });
    //  S4 — 창 resize 말고도 달력 칸 크기가 바뀌는 때가 있다(열람 프레임이 늦게 보임 · 좌우 ↔ 위아래 전환 · 모드 전환).
    //    두 달력 상자를 지켜보다가 나란히 보기일 때만 줄 맞춤 → 「+N」 을 다시 한다. 줄 높이를 박아도 상자 크기(flex)는 안 바뀌어 되먹임이 없다.
    if(PEER && typeof ResizeObserver === 'function'){
      let raf = 0;
      const ro = new ResizeObserver(() => {
        if(!peerSide()) return;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => { peerSyncRows(); if(calDensity() !== 'expand') fitChips(); });
      });
      try{ ro.observe(grid.parentElement); ro.observe(gm.parentElement); }catch(_){}
    }
  }

  /* 날짜 패널 */
  $('#dayPanel').addEventListener('click', async ev => {
    if(ev.target.closest('#btnAddHere')){ openAddOnDate(selectedDate); return; }
    if(ev.target.closest('#dpFoot')){ openTodoAll(); return; }
    { const dx = ev.target.closest('[data-dp]'); if(dx){ dpOnClick(dx); return; } }   // 묶음 머리(붙었으면 이동, 제자리면 접기), 더 보기, 줄이기, 할 일 제목 펼치기
    const act = ev.target.dataset.act;
    if(!act) return;
    const card = ev.target.closest('.card');   // 일정 카드의 [수정] [삭제](docs/DAY-PANEL-CARDS.md 결정 1)
    if(!card) return;
    if(PEER && (act === 'edit' || act === 'del')){ peerReadOnly(); return; }   // 카드 버튼은 CSS 로도 감춘다(.card-actions)
    if(act === 'edit') editEntry(card.dataset.id);
    else if(act === 'del'){
      if(guardEdit()) return;
      const e = entryById(card.dataset.id);
      if(!e) return;
      const ix = () => state.entries.indexOf(e);   // 확인 창 사이에 배열이 바뀔 수 있어 지우기 직전에 읽는다(실행 취소가 같은 자리로)
      if(e.recur){   // 반복: 한 모달에서 '이 날짜만' / '전체 삭제' 선택
        const occDate = card.dataset.occ || e.date;
        // 두 선택지 모두 파괴적(범위만 다름) → alt도 danger로 명시. 기본(alt=safe)이면 더 넓게 지우는 쪽이 안전해 보인다.
        const r = await confirmBox('반복 일정 삭제', `'${e.title}' (${recurLabel(e)})`,
          `이 날짜(${fmtShort(occDate)})만 삭제`, '반복 전체 삭제', {alt:'danger'});
        if(r === 'ok'){
          e.recurExcept = [...(e.recurExcept||[]), occDate]; e.updatedAt = nowIso(); save(); renderAll();
          toast('이 날짜의 반복을 건너뜁니다');
        } else if(r === 'alt'){
          const at = ix(); deleteEntry(e.id); renderAll();
          toast('반복 일정을 삭제했습니다', 'success', {label:'실행 취소', fn:()=>{ restoreEntry(e, at); renderAll(); }});
        }
      } else if(await confirmBox('기록 삭제', `'${e.title}' 기록을 삭제할까요?`, '삭제') === 'ok'){
        const at = ix(); deleteEntry(e.id); renderAll();
        toast('기록을 삭제했습니다', 'success', {label:'실행 취소', fn:()=>{ restoreEntry(e, at); renderAll(); }});
      }
    }
  });

  /* 검색 모달 */
  $('#tabKeyword').addEventListener('click', () => setSearchMode('keyword'));
  $('#tabCategory').addEventListener('click', () => setSearchMode('category'));
  // ARIA 탭 roving — dpTabs와 같은 규약(←/→/Home/End 이동+자동 활성화)
  tablistRoving('#sTabs', '.tab', b => setSearchMode(b.id === 'tabKeyword' ? 'keyword' : 'category'));
  let debounce = null;
  $('#sInput').addEventListener('input', () => {
    clearTimeout(debounce);
    if(searchScope === 'project'){ if(typeof pcsSchedule === 'function') pcsSchedule(); return; }   // 과제 일정 검색: 300ms 쉬고 호스트에 묻는다
    debounce = setTimeout(runSearch, 180);
  });
  $('#sCatSelect').addEventListener('change', runSearch);
  $('#sResults').addEventListener('click', ev => {
    const row = ev.target.closest('.s-row');
    if(!row) return;
    if(row.dataset.pcev){ if(typeof pcsGo === 'function') pcsGo(row.dataset.pcev, row.dataset.proj || '', row.dataset.occ || '', row.dataset.goto); }   // 과제 일정: 과제 달력의 그 날짜와 상세 창
    else if(row.dataset.atsk){ if(typeof atsGo === 'function') atsGo(row.dataset.atsk, row.dataset.goto); }   // 근태 보고: 그날 일간 보고나 그 주 주간 보고 편집
    else goto(row.dataset.goto, row.dataset.id);
  });
}
//  전역 keydown(bindTail)의 메인 화면 몫: 모달이 하나도 없을 때의 Esc.
function keyEscapeMain(ev){
  let closedMenu = false;
  // 열려 있을 수 있는 비-오버레이 팝업 전부. 하나라도 빠지면 Esc가 그 팝업을 통과해
  // 뒤의 시트/맨 앞에 띄우기를 닫아버린다(사용자가 의도한 대상이 아님).
  for(const sel of ['#moreMenu','#themeMenu','#jumpMonth']){
    const el = $(sel);
    if(el && !el.classList.contains('hidden')){ el.classList.add('hidden'); closedMenu = true; }
  }
  if(closedMenu) return;
  if(typeof pcEscape === 'function' && pcEscape()){ ev.preventDefault(); return; }   // 과제 탭의 그날 일정 목록과 좁은 창 과제 목록
  if(typeof atEscape === 'function' && atEscape()){ ev.preventDefault(); return; }   // 근태 보고 화면: 묻는 창을 닫거나, 닫기와 같다(쓰던 글이 있으면 묻는다, §2.4)
  if(panelSheetOpen){ closeSheet(); ev.preventDefault(); return; }          // 좁은 폭 하단 시트 먼저
  if(window.__big){ hpost({cmd:'focus'}); ev.preventDefault(); return; }   // 마지막에 맨 앞에 띄우기 해제
}
//  전역 keydown(bindTail)의 메인 화면 몫: 모달도 입력 칸도 아닐 때의 방향키 등 단축키.
function keyNavMain(ev){
  if(pcOn()){ pcKeyNav(ev.key); return; }   // 과제 탭: 같은 단축키가 과제 달력을 움직인다
  if(atOn()){ atKeyNav(ev.key); return; }   // 근태 탭: 같은 단축키가 근태 달력을 움직인다(보고 화면이면 아무것도 하지 않는다)
  navKey(ev.key);   // 개인 탭: 공유 이동 줄의 단추와 같은 디스패치
}

/* ---------- 검증 훅 (자체 테스트용 — 동작에 영향 없음) ---------- */
window.__test = {
  state: () => JSON.parse(JSON.stringify(state)),
  counts: () => ({categories: state.categories.length, entries: state.entries.length}),
  selected: () => selectedDate,
  view: () => ({...view}),
  reset(){ localStorage.removeItem(LS_KEY); location.reload(); },
};

/* ---------- 좌/우 너비 조절 분할바(공용) ----------
 *  bindSplitter(sp, o) 하나를 개인 탭 끌개(#splitter, 오른쪽 패널 --dpw)와 과제 탭 끌개(.pc-split, 왼쪽 목록 --pcsw)가 같이 쓴다.
 *  o.cssVar: 폭을 담는 CSS 변수, o.key: localStorage 열쇠, o.bounds(): {min, max}, o.fromX(clientX): 끄는 자리에서 폭,
 *  o.def: 변수가 비었을 때 폭, o.left: 패널이 끌개 왼쪽이면 true(→ 가 넓히기), o.onCommit(v): 확정 뒤 부름(없어도 된다).
 *  포인터는 잡기(capture)로 끌고 놓을 때 확정한다. 키보드는 ←/→ 16px, Shift 64px, Home 가장 넓게, End 가장 좁게(WCAG 2.1.1).
 *  확정 = 한계 안으로 묶어 적용 + 저장 + aria 갱신. 포인터와 키보드가 같은 경로를 써 값이 갈라지지 않는다. */
function bindSplitter(sp, o){
  const root = document.documentElement;
  const show = w => {   // 한계 안으로 묶어 보이기만 한다(저장 없음). aria 도 함께
    const b = o.bounds(), v = Math.round(Math.max(b.min, Math.min(w, b.max)));
    root.style.setProperty(o.cssVar, v + 'px');
    sp.setAttribute('aria-valuenow', String(v));
    sp.setAttribute('aria-valuemin', String(b.min));
    sp.setAttribute('aria-valuemax', String(Math.round(b.max)));
    sp.setAttribute('aria-valuetext', v + '픽셀');
    return v;
  };
  const commit = w => { const v = show(w); try{ localStorage.setItem(o.key, v); }catch(_){} if(o.onCommit) o.onCommit(v); return v; };
  const cur = () => { const n = parseInt(getComputedStyle(root).getPropertyValue(o.cssVar), 10); return Number.isFinite(n) && n > 0 ? n : o.def; };
  let active = false;
  sp.addEventListener('pointerdown', e => {
    if(e.button !== 0) return;
    active = true; try{ sp.setPointerCapture(e.pointerId); }catch(_){}
    sp.classList.add('dragging'); e.preventDefault();
  });
  sp.addEventListener('pointermove', e => { if(active) show(o.fromX(e.clientX)); });
  const end = e => {
    if(!active) return; active = false; sp.classList.remove('dragging');
    try{ sp.releasePointerCapture(e.pointerId); }catch(_){}
    commit(cur());
  };
  sp.addEventListener('pointerup', end);
  sp.addEventListener('pointercancel', end);
  //  패널 쪽으로 미는 화살표가 넓히기다(오른쪽 패널은 ←, 왼쪽 목록은 →). 화면에서 경계가 움직이는 방향과 같다.
  sp.addEventListener('keydown', ev => {
    const STEP = ev.shiftKey ? 64 : 16, grow = o.left ? 'ArrowRight' : 'ArrowLeft', shrink = o.left ? 'ArrowLeft' : 'ArrowRight';
    let w = null;
    if(ev.key === grow) w = cur() + STEP;
    else if(ev.key === shrink) w = cur() - STEP;
    else if(ev.key === 'Home') w = o.bounds().max;
    else if(ev.key === 'End') w = o.bounds().min;
    else return;
    // 전역 Home(오늘로 이동), ←/→(월 이동)과 겹친다. 분할바에 포커스가 있으면 크기 조절이 우선
    ev.preventDefault(); ev.stopPropagation();
    commit(w);
  });
  return { show, commit, cur };
}
/* 개인 탭: 왼쪽 캘린더와 오른쪽 기록 패널(--dpw) 사이 */
function setupSplitter(){
  // 저장된 우측 패널 너비 복원 (UI 환경설정, XML 데이터와 별개)
  try{ const sv = parseInt(localStorage.getItem('taskCalendar.panelW')); if(sv > 0) document.documentElement.style.setProperty('--dpw', sv + 'px'); }catch(_){}
  const sp = $('#splitter'), main = document.querySelector('main');
  if(!sp || !main) return;
  const panelBounds = () => {
    const r = main.getBoundingClientRect();
    return { min: 240, max: Math.max(240, r.width - 380) };   // 캘린더 최소 폭 확보
  };
  const h = bindSplitter(sp, { cssVar: '--dpw', key: 'taskCalendar.panelW', def: 240, left: false, bounds: panelBounds,
    fromX: x => main.getBoundingClientRect().right - x });
  h.commit(h.cur());   // 초기 aria 값 확정(저장값 복원 직후 상태를 그대로 노출)
}
function atOn(){ return PCAL.tab === 'attend'; }
//  달 이동이 되는 화면인가: 일간 달력과 월별 주간보고(F23. 둘이 같은 달 ATT.anchor 를 쓴다). 월간과 보고 화면에는 달 이동이 없다
function atNavDate(){ return ATT.screen === 'month' && ATT.kind !== 'sum'; }
//  상단바 [일간 | 주간 | 월간] 눌림. 보고 화면(일간, 주간 편집)에서는 바꾸지 않으므로 흐리게 둔다(atKindSet 과 같은 규칙)
function atKindSync(){
  const kind = ATT.kind || 'day', lock = ATT.screen !== 'month';
  document.querySelectorAll('#atKindTop [data-atkind]').forEach(b => {
    const on = b.dataset.atkind === kind;
    b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.disabled = lock;
  });
}
const PCAL = {
  user: null,           // 설정을 읽은 계정. 다른 계정이 들어오면 상태를 비운다
  inited: false,
  tab: 'personal', view: 'month', anchor: todayYmd(), memoLine: false,
  sel: null, known: [], // 표시 선택(null = 설정 없음 = 전체), 지난번에 받은 과제 목록(새로 들어온 과제를 켜려고). 달력에 보이는 과제는 이 체크로만 정한다
  projects: [], loaded: false, booting: false, bootErr: '',
  watch: [], watchErr: '',   // 관심 과제(docs/PC-WATCH.md, PC-WATCH-2.md). 내 과제(projects)와 섞지 않는다. mine:false, writable:false
  side: 'mine',         // 왼쪽 목록 탭: 'mine'(내 과제) | 'watch'(관심 과제). 목록만 바꾼다(달력은 두 탭 체크의 합). docs/PC-WATCH-2.md §3
  events: [], loading: false, loadErr: '', checkedAt: 0,
  gen: 0, bootGen: 0, actAt: 0,
  pop: null,            // 그날 일정 목록 { el, anchor }
  drawer: false,
  form: null,           // 등록과 수정 폼
  detail: null,         // 상세 창의 eventUid
  detailOcc: '',        // 상세 창을 연 회차 날짜(반복 일정, 구조 20). 반복이 아니면 빈 글자
  rc: { group: 'project', proj: 'all', days: '7', kind: 'all', rows: [], cursor: null, more: false, busy: false, err: '', gen: 0 },
  mb: { uid: '', name: '', n: 0, hit: null, qhit: '', status: '', err: '', groups: [], total: 0, gen: 0 },   // 참여자 명단 창(기획 §6.9). 열 때마다 읽고 기억하지 않는다
  //  상세 창 바로 고치기(docs/PC-EVENT-INLINE.md): 연 칸(field), 열 때의 값(base, 칸 단위 충돌의 expected), 초안(draft), 저장 중(busy), 변경 id(mut),
  //  참여자 저장 중에 보일 사람(pending). 한 번에 한 칸만 연다. 상세 창을 열 때마다 비운다(창을 닫으면 쓰던 글은 버린다).
  de: { uid: '', field: '', base: '', draft: '', busy: false, mut: '', pending: null },
  pk: null,             // 참여자 고르기 창(상세 창과 등록, 수정 창이 같이 쓴다). 닫혀 있으면 null
  roster: {},           // 과제별 참여자 명단(마지막으로 읽은 것). 칩을 명단 순서로 줄 세울 때만 쓴다. 고르기 창은 열 때마다 다시 읽는다
  resizeT: 0,
};
//  주간 범위: 월요일부터 일요일까지(기획 §6.6 기본값).
function pcWeekRange(anchor){
  const w = calViewWeek(anchor);
  return { from: w.mon, to: w.sun, weeks: 1 };
}

/* ── 상태 도우미 ─────────────────────────────────────────────── */
function pcOn(){ return PCAL.tab === 'project'; }
function pcRangeLabel(){
  if(PCAL.view === 'month'){ const d = parseYmd(PCAL.anchor); return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월'; }
  const a = parseYmd(pcWeekRange(PCAL.anchor).from);   // 주간도 그 주 월요일이 든 달(docs/NAV-LAYOUT-C.md)
  return a.getFullYear() + '년 ' + (a.getMonth() + 1) + '월';
}
function atsRun(){
  if(searchScope !== 'attend') return;
  const sum = document.getElementById('sSummary'), res = document.getElementById('sResults'), inp = document.getElementById('sInput');
  if(!sum || !res || !inp) return;
  const say = (t, r) => { sum.textContent = t; res.innerHTML = '<div class="s-empty">' + esc(r) + '</div>'; };
  if(!HOST || PEER || SUBWIN){ say('보고 검색은 서버에 연결된 위젯에서만 됩니다.', '검색 결과가 없습니다.'); return; }
  const q = inp.value.trim();
  if(!q){ say('찾을 말을 입력하면 이 앱으로 쓴 일간 보고와 주간 보고에서 찾아 최근 것부터 보여 줍니다.', '검색어를 입력하세요.'); return; }
  if(ATS.rows === null){ say('보고 기록을 읽는 중입니다.', '찾는 중입니다.'); return; }
  if(ATS.err){ say(ATS.err, '검색 결과가 없습니다.'); return; }
  const ql = q.toLowerCase(), hits = [];
  for(const it of ATS.rows){ const h = atsHit(it, ql); if(h) hits.push([it, h]); }
  if(!hits.length){ sum.innerHTML = "'<b>" + esc(q) + "</b>': 일치하는 보고가 없습니다."; res.innerHTML = '<div class="s-empty">검색 결과가 없습니다.</div>'; return; }
  const nd = hits.filter(x => x[0].kind === 'day').length;
  sum.innerHTML = "'<b>" + esc(q) + "</b>': 보고 <b>" + hits.length + '건</b> (일간 ' + nd + ', 주간 ' + (hits.length - nd) + ', 최신순, 누르면 그 보고가 열림)';
  res.innerHTML = hits.map(x => atsRowHtml(x[0], x[1], q)).join('');
}

/* ── 휴가 계산기(docs/LEAVE-CALC.md, 2026-12-10 다시 짬): 사용자 정보 창의 휴가 구획과 계산기 팝오버 ──────────
 *  ★ 상단바에는 없다(12/10 사용자 결정. 0.32.0 상단바 그대로). 입구는 사용자 정보 창의 휴가 구획 [휴가 계산기]다.
 *  ★ 메인 창(위젯)에만 있다. 열람 창(PEER), 따로 뜨는 창(SUBWIN), 브라우저 단독은 구획을 DOM 에서 지운다(lvInit, 잔디 ugInit 과 같은 판정).
 *  ★ 휴가 기록은 날짜마다 한 줄(cal_leave_day)이다. 일간 보고의 [휴가] 시간이 종류 시간과 같으면 호스트가 보고 저장과 같은 트랜잭션에서 넣는다(출처 근태).
 *    계산기에서 넣거나 고친 줄은 출처 직접이다. 쓴 일수는 그해 줄의 종류 일수 합이고 호스트가 센다. 화면은 받은 값을 그린다.
 *  ★ 휴가 종류(연차, 반차, 더하는 종류)는 회신의 kinds 다. 종류 단추와 꼬리표는 그것으로 만든다(웹에 종류 이름을 박지 않는다).
 *  ★ 전체 일수는 본인이 해마다 적는다. 적지 않은 해는 기본값 LEAVE_DEFAULT_DAYS(호스트 LeaveRules.DefaultTotal 과 같다).
 *  ★ 보기는 게이지 하나다(12/10 사용자 결정. 내역, 달별 보기와 보기 고르기를 걷었다). 팝오버 높이는 어느 상태든 같다(lvPlace).
 *  ★ 쓰기(전체, 넣기, 고치기, 지우기)는 확인 창 없이 바로 보내고, 편집 잠금(guardEdit)이면 보내지 않는다. 회신은 그 해의 새 상태다.
 *  ★ 숫자 범위는 호스트 LeaveRules 와 DDL CHECK 와 같다(LV_TOTAL_MAX, LV_MEMO_MAX, LV_DATES_MAX). */
const LEAVE_DEFAULT_DAYS = 12;   // 호스트 LeaveRules.DefaultTotal 과 같다(2026-12-09 사용자 결정)
const LV_TOTAL_MAX = 99.5, LV_MEMO_MAX = 40, LV_DATES_MAX = 31, LV_YEAR_MIN = 2000, LV_YEAR_MAX = 2100;
//  seq: 회신의 차례 번호. 읽기는 보낼 때, 쓰기는 회신을 받을 때 번호를 받는다. 번호가 더 작은 회신은 이미 그린 같은 해의 값을 덮지 않는다
//  (호스트는 요청을 나란히 처리한다. 쓰기 전에 보낸 읽기가 쓰기 회신보다 늦게 와도 옛 수로 돌아가지 않는다).
//  q: 쓰기 줄(앞 쓰기가 끝나야 다음을 보낸다). pend: 가는 중이거나 줄에 선 쓰기(같은 쓰기는 한 번만). want: 줄에 선 전체 일수 { year, v }
//  sheet: 아래 시트 { mode: 'add' | 'edit', g: 고치는 묶음, kind } 또는 null
const LV = { on: false, user: '', cur: null, st: null, year: 0, open: false, gen: 0, curGen: 0, seq: 0, q: Promise.resolve(), pend: new Set(), want: null,
             sheet: null };
const lvGated = () => !currentUser || __gateOn || vgBlocked() || !bootOk;
const lvThisYear = () => new Date().getFullYear();
const lvIsYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
//  날짜 글자: 06/15(월). 두 자리라 줄마다 폭이 같다
function lvDate(ymdStr){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymdStr || '')); if(!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return m[2] + '/' + m[3] + '(' + CAL_DOW[d.getDay()] + ')';
}
function lvAddDay(ds, n){ const d = new Date(Number(ds.slice(0, 4)), Number(ds.slice(5, 7)) - 1, Number(ds.slice(8, 10)) + n); return ymd(d); }
//  일하는 날: 주말과 공휴일(holidayOn)이 아닌 날
function lvWorkday(ds){ const w = new Date(Number(ds.slice(0, 4)), Number(ds.slice(5, 7)) - 1, Number(ds.slice(8, 10))).getDay(); return w !== 0 && w !== 6 && !holidayOn(ds); }
//  ds 다음의 일하는 날(묶음 판단: 사이에 주말과 공휴일만 있으면 이어진 날이다)
function lvNextWork(ds){ let d = lvAddDay(ds, 1); for(let i = 0; i < 40 && !lvWorkday(d); i++) d = lvAddDay(d, 1); return d; }
//  기간의 날짜: 하루(시작 = 끝)는 그날 하나(주말, 공휴일이어도). 그보다 길면 일하는 날만. 너무 긴 기간은 LV_DATES_MAX + 1 개에서 멈춘다(넘침 판정용)
function lvRangeDates(from, to){
  if(!lvIsYmd(from) || !lvIsYmd(to) || from > to) return [];
  if(from === to) return [from];
  const out = [];
  for(let d = from, i = 0; d <= to && i < 400 && out.length <= LV_DATES_MAX; d = lvAddDay(d, 1), i++) if(lvWorkday(d)) out.push(d);
  return out;
}
//  회신을 쓸 수 있는 모양으로. 전체가 없으면 기본값. 줄의 일수와 종류 이름은 종류 표에서 찾는다
function lvNorm(r){
  const total = (r && r.total != null && Number.isFinite(Number(r.total))) ? Number(r.total) : LEAVE_DEFAULT_DAYS;
  const kinds = (r && Array.isArray(r.kinds) ? r.kinds : []).filter(k => k && typeof k === 'object').map(k => ({
    code: Number(k.code) || 0, name: String(k.name || ''), days: Number(k.days) || 0, active: k.active !== false,
  }));
  const kmap = new Map(kinds.map(k => [k.code, k]));
  const rows = (r && Array.isArray(r.rows) ? r.rows : []).filter(x => x && typeof x === 'object' && lvIsYmd(x.date)).map(x => {
    const k = kmap.get(Number(x.kind));
    return { date: String(x.date), kind: Number(x.kind) || 0, kname: k ? k.name : '?', days: k ? k.days : 0, memo: String(x.memo || ''), src: x.src === 'att' ? 'att' : 'me' };
  }).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  return { year: Number(r && r.year) || 0, total, used: Number(r && r.used) || 0, kinds, rows };
}
//  묶음: 날짜순 줄에서 종류, 메모, 출처가 같고 이어진 날(lvNextWork)이면 한 줄로 접는다. 날짜순(옛 것이 앞)
//  주말과 공휴일 줄은 늘 혼자 한 줄이다. [토, 월] 을 한 묶음으로 접으면 고칠 때 기간(lvRangeDates)이 토요일을 빼서 지운다
function lvGroups(rows){
  const out = [];
  for(const x of rows){
    const g = out[out.length - 1], last = g ? g.dates[g.dates.length - 1] : '';
    if(g && g.kind === x.kind && g.memo === x.memo && g.src === x.src && lvWorkday(last) && lvWorkday(x.date) && lvNextWork(g.dates[g.dates.length - 1]) === x.date){ g.dates.push(x.date); g.days += x.days; continue; }
    out.push({ kind: x.kind, kname: x.kname, memo: x.memo, src: x.src, dates: [x.date], days: x.days });
  }
  return out;
}
function lvGroupDate(g){ const a = g.dates[0], b = g.dates[g.dates.length - 1]; return a === b ? lvDate(a) : lvDate(a) + '~' + lvDate(b); }

/* ── 사용자 정보 창의 휴가 구획 ── */
//  남은 일수 도넛: 팝오버와 구획이 같이 쓴다. 크기는 둘 다 CSS .lv-dn(104px)이다. cId 는 가운데 글자 묶음의 id(없어도 된다)
const LV_DN_C = 2 * Math.PI * 42;
//  도넛을 칠한다. 호는 남은 몫(남음 / 전체, 0~1), 가운데는 남은 일수. st 가 없으면 빈 호와 none
function lvDonutSet(arc, num, st, none){
  const left = st ? st.total - st.used : 0, frac = st && st.total > 0 ? Math.max(0, Math.min(1, left / st.total)) : 0;
  if(arc) arc.setAttribute('stroke-dasharray', (frac * LV_DN_C).toFixed(2) + ' ' + LV_DN_C.toFixed(2));
  if(num) num.textContent = st ? lvFmt(left) : none;
}
//  올해 값(LV.cur)을 그린다. 못 읽었으면 도넛 가운데 "-". 로그인 전에는 구획을 숨긴다
function lvPaintSec(){
  const sec = document.getElementById('usLeaveSec'); if(!sec) return;
  sec.classList.toggle('hidden', !currentUser);
  const st = LV.cur;
  const c = document.getElementById('usLeaveLeft'), b = document.getElementById('usLeaveCalc');
  const set = (id, t) => { const e = document.getElementById(id); if(e) e.textContent = t; };
  lvDonutSet(document.getElementById('usLeaveArc'), document.getElementById('usLeaveNum'), st, '-');
  if(c){ const s = c.querySelector('small'); if(s) s.textContent = st ? '일 남음' : ''; }   // 묶음 글자는 "n일 남음", 못 읽었으면 "-"
  set('usLeaveYear', String(st ? st.year : lvThisYear()));   // 구획은 올해(LV.cur)를 보인다
  set('usLeaveTotal', st ? lvFmt(st.total) : '-');
  set('usLeaveUsed', st ? lvFmt(st.used) : '-');
  if(b){ b.classList.toggle('on', LV.open); b.setAttribute('aria-expanded', LV.open ? 'true' : 'false'); }
}
//  올해 수를 읽는다(구획). 열린 팝오버가 올해면 그것도 고친다
async function lvRefreshCount(){
  if(!LV.on || lvGated()) return;
  const user = LV.user, y = lvThisYear(), g = ++LV.curGen, seq = ++LV.seq;
  let r = null;
  try{ r = await hostRequest('leaveGet', { year: y }, 20000); }catch(_){ r = null; }
  if(user !== LV.user || g !== LV.curGen || !r || !r.ok) return;
  lvApply(r, seq);
}
//  seq 가 지금 그린 같은 해 값의 번호보다 작으면(그 사이 쓰기 회신이 왔다) 덮지 않는다
const lvOlder = (st, have) => !!have && have.year === st.year && (have.seq || 0) > st.seq;
function lvApply(r, seq){
  const st = lvNorm(r); st.seq = seq;
  if(st.year === lvThisYear() && !lvOlder(st, LV.cur)) LV.cur = st;
  if(LV.open && st.year === LV.year && !lvOlder(st, LV.st)){ LV.st = st; lvRender(); }
  lvPaintSec();
}
//  해가 바뀌었다(자정 타이머, 창 복귀: dayInstall). 켜 둔 채 1월 1일을 넘기면 휴가 구획이 지난해 수를 보이지 않게 비우고 올해를 읽는다
function lvDayCheck(){
  if(!LV.on || !LV.user || !LV.cur || LV.cur.year === lvThisYear()) return;
  LV.cur = null; lvPaintSec();
  lvRefreshCount();
}
//  줄 하나. 칸 폭은 CSS 로 고정: 날짜, 종류 꼬리표, 일수, 메모, 근태 꼬리표(근태 줄만)
//  줄의 일수 칸: 늘 소수 한 자리(2.0, 1.0, 0.5). 칸 폭 고정, 오른쪽 맞춤, tabular-nums 라 소수점이 줄마다 같은 자리
function lvDays1(n){ return (Number(n) || 0).toFixed(1); }
function lvRowHtml(g, i){
  return '<div class="lv-row" role="button" tabindex="0" data-lvg="' + i + '" data-src="' + g.src + '">'
    + '<span class="lv-d">' + esc(lvGroupDate(g)) + '</span>'
    + '<span class="lv-k">' + esc(g.kname) + '</span>'
    + '<span class="lv-n">' + lvDays1(g.days) + '</span>'
    + '<span class="lv-m">' + esc(g.memo) + '</span>'
    + '<span class="lv-s">' + (g.src === 'att' ? '<span class="lv-src">근태</span>' : '') + '</span></div>';
}
const lvEmpty = () => '<div class="lv-none">기록 없음</div>';
function lvRender(){
  const pop = document.getElementById('leavePop'); if(!pop) return;
  const st = LV.st;
  pop.querySelector('#lvYear').textContent = String(LV.year);
  pop.querySelector('[data-lv="prev"]').disabled = LV.year <= LV_YEAR_MIN;
  pop.querySelector('[data-lv="next"]').disabled = LV.year >= LV_YEAR_MAX;
  const groups = st ? lvGroups(st.rows) : [];
  LV.groups = groups;
  const left = st ? st.total - st.used : 0;
  const inp = pop.querySelector('#lvTotal');
  //  적는 중(초점이 있고 고친 글자가 있다)이면 덮지 않는다. 초점만 있고 고친 글자가 없으면 덮는다
  if(document.activeElement !== inp || !st || inp.dataset.dirty !== '1'){ inp.value = st ? lvFmt(st.total) : ''; inp.dataset.dirty = ''; }
  pop.querySelector('#lvUsed').textContent = st ? lvFmt(st.used) : '';
  pop.querySelector('#lvLeft').textContent = st ? lvFmt(left) : '';
  lvDonutSet(pop.querySelector('#lvArc'), pop.querySelector('#lvDnNum'), st, '');
  //  그해 줄 전부, 최근이 위. 줄 높이는 고정이고 넘치면 목록만 스크롤한다
  const rows = groups.map((g, i) => [g, i]).reverse();
  pop.querySelector('#lvRecent').innerHTML = !st ? '' : rows.length ? rows.map(([g, i]) => lvRowHtml(g, i)).join('') : lvEmpty();
  pop.querySelector('#lvAddOpen').disabled = !st;
  lvSheetPaint();
}
function lvSheetPaint(){
  const pop = document.getElementById('leavePop'); if(!pop) return;
  const sh = pop.querySelector('#lvSheet'), s = LV.sheet;
  sh.classList.toggle('hidden', !s);
  if(!s) return;
  sh.setAttribute('aria-label', s.mode === 'edit' ? '휴가 고치기' : '휴가 입력');
  pop.querySelector('#lvSheetDel').classList.toggle('lv-off', s.mode !== 'edit');
  pop.querySelector('#lvSheetOk').textContent = s.mode === 'edit' ? '저장' : '입력';
  for(const b of pop.querySelectorAll('[data-lvkind]')){ const on = Number(b.dataset.lvkind) === s.kind; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  lvSheetCount();
}
//  넣을 날 수: 하루면 1, 길면 일하는 날만(주말, 공휴일 빼고)
function lvSheetCount(){
  const pop = document.getElementById('leavePop'); if(!pop || !LV.sheet) return;
  const ds = lvRangeDates(pop.querySelector('#lvFrom').value, pop.querySelector('#lvTo').value);
  const k = LV.st ? LV.st.kinds.find(x => x.code === LV.sheet.kind) : null;
  const n = ds.length, days = n * (k ? k.days : 0);
  pop.querySelector('#lvCount').textContent = n > LV_DATES_MAX ? '31일 넘음' : '평일 ' + n + '일, ' + lvFmt(days) + '일 사용';
}

/* ---------- 부팅 로딩 스켈레톤 ---------- */
function showBootSkeleton(){ const s = document.getElementById('bootSkeleton'); if(s) s.classList.remove('hidden'); }
function hideBootSkeleton(){ const s = document.getElementById('bootSkeleton'); if(s) s.classList.add('hidden'); }
// 맨 앞에 띄우기 표시. 호스트가 켜고 끌 때 호출한다(호스트 내부 이름은 EnterFront, LeaveFront, _focusMode).
//  켜짐은 핀처럼 눌린 바탕(pinon)과 aria-pressed 로만 보인다. 예전처럼 ✕ 로 바꾸면 바로 옆 닫기 ✕ 와 헷갈린다(WINDOW-UI §1).
window.__big = false;