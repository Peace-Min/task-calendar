'use strict';
//  web/peer.js: 사람 고르기와 열람 창 껍데기(메인 창과 열람 창이 읽는다, docs/WEB-SPLIT.md 단계 D). 열람 창에서만 쓰는 것도 여기 둔다. core.js, base.js 다음에 읽는다(메인은 attend.js 다음).
//  여기 코드는 이 파일을 읽는 모든 창이 함께 읽는 파일의 이름만 바로 부른다. 그 밖의 이름은 typeof 가드로 부른다(tests/web-split.test.mjs (7)).

window.__openUrl = url => { if(PEERWIN) openMemoLink(url); };
let __pvMineCats = [];     // 열람 창 껍데기: 받은 내 과제 목록을 프레임에 넘길 때까지 쥔다(pvMineGet)
// 행 클릭 — 지금은 이 한 줄이 전부다. 모달을 닫지도, 다른 화면으로 옮기지도, 그 사람 데이터를
// 더 조회하지도 않는다: 열어 보여 줄 것이 아직 없다(DB에 일정 테이블이 없다 — 각 PC 로컬 파일이다).
// ★ 여기에 hostRequest·closeOverlay 가 붙는 순간 '진입점만'이라는 계약이 깨진다(기계가 지킨다).
//  ── 타인 일정 열람(C4) ────────────────────────────────────────────────
//  ★★ 열람 화면을 따로 만들지 않는다 — **이 앱 자신을 iframe 으로 띄운다.**
//    처음엔 전용 목록 화면을 만들었다가 걷어냈다. 이유: 메인 캘린더가 바뀌면 그 화면도
//    같이 고쳐야 하고, 언젠가 반드시 갈라진다. 같은 파일을 띄우면 그 문제가 없다 —
//    달력·과제 필터·일자 패널·검색이 전부 딸려오고, 앞으로 생길 기능도 저절로 따라온다.
//
//  ★ 2026-10-16(WINDOW-UI §4) — 열람은 메인 창 안의 모달이 아니라 **따로 뜨는 창**(호스트 PeerWindow, ?peerwin=1)에서 한다.
//    메인 창의 입구는 호스트에 peerOpen 만 보낸다. 아래 흐름(조회, iframe 생성, 주입)은 그 열람 창(PEERWIN)에서만 돈다.
//  ★ 열람 창(부모)이 하는 일은 셋뿐이다: 조회 → iframe 생성 → 주입. 사람을 바꾸면 옛 iframe 을 없앤다.
//    남의 데이터는 **저 realm 안에서만** 산다. 메인 창에는 한 글자도 오지 않는다.
let __pv = null;   // { loginId, name, frame, carry, mine } | null — 생명주기가 여기 하나에 있다(PEERWIN 에서만 선다)
let __pvMineSeq = 0;   // 겹 다시 받기의 차례표 — 늦게 온 옛 회신을 버린다

//  사람을 골라 연다. 입구: 툴바 👥(사람 고르기), '구성원 보기' 행, 열람 창의 '▾ 사람 바꾸기'.
//  ★ 메인 창에서는 **호스트에 열람 창을 열라고만** 한다(peerOpen: 대상 loginId 와 표시 이름). 창은 하나다.
//    이미 떠 있으면 호스트가 그 창을 앞으로 가져오고(최소화돼 있으면 되살리고) 대상을 바꾼다(__peerWinOpen).
//  ★ 열람 창(PEERWIN)에서는 지금까지의 열람 흐름 그대로다. 보는 사람은 호스트가 세션에서 읽는다(웹은 대상만 보낸다).
//  opt.carry — K9 '▾ 사람 바꾸기'가 넘기는 옛 프레임의 달({y,m,sel}). 새 프레임 주입(meta.view)에 실린다. 그 외 입구는 넘기지 않는다.
function openPeerSchedule(loginId, name, opt){
  if(!PEERWIN){ hpost({ cmd:'peerOpen', loginId:String(loginId == null ? '' : loginId), name:String(name || '') }); return; }
  closePeerFrame();                                  // 앞 프레임이 남아 있으면 먼저 없앤다
  const pv = __pv = { loginId, name, frame:null, carry:(opt && opt.carry) || null, mine:[] };
  const who = (name || loginId) + ' 님의 일정';
  $('#pvTitle').textContent = who;
  document.title = who;                              // 호스트가 창 제목으로 쓴다(PeerWindow.DocumentTitleChanged)
  pvSyncFav();                                       // K10 — 제목 옆 ☆/★ 를 이 사람 기준으로
  const host = $('#pvHost');
  host.textContent = '';
  //  ★ 조회하는 동안 **앱과 같은 스켈레톤**을 보여 준다.
  //    처음엔 「불러오는 중…」 글자 한 줄이었는데, 그건 이 앱이 자기 부팅에 쓰는 것과 다른 대우다.
  //    지금은 데이터가 적어 금방 오지만 사람이 쌓이고 일정이 쌓이면 이 구간이 눈에 띄게 길어진다
  //    (조회 타임아웃이 20초다). 그때 글자 한 줄만 있으면 멈춘 것처럼 보인다.
  //    ★ 부팅 스켈레톤(#bootSkeleton)과 **같은 클래스**를 쓴다 — 모양이 갈라질 자리를 만들지 않는다.
  const sk = document.createElement('div');
  sk.className = 'pv-skeleton';
  sk.setAttribute('aria-hidden', 'true');
  const line = document.createElement('div');
  line.className = 'sk-line'; line.style.cssText = 'width:30%;height:14px';
  const grid = document.createElement('div');
  grid.className = 'sk-grid';
  for(let i = 0; i < 35; i++){ const c = document.createElement('div'); c.className = 'sk-cell'; grid.appendChild(c); }
  sk.appendChild(line); sk.appendChild(grid);
  //  ★ 스크린리더에는 글자로 알린다 — 스켈레톤은 눈으로만 읽히는 신호다.
  const say = document.createElement('div');
  say.className = 'sr-only'; say.setAttribute('role', 'status'); say.textContent = '일정을 불러오는 중입니다';
  host.appendChild(say); host.appendChild(sk);

  //  그 사람 일정과 내 일정 겹(메인 창의 지금 상태)을 함께 받는다. 겹을 못 받으면 겹 없이 연다(pvMineGet 이 [] 를 준다).
  Promise.all([hostRequest('peerSchedule', { loginId }, 20000), pvMineGet()]).then(([res, mine]) => {
    if(__pv !== pv) return;                          // 그 사이 다른 사람을 열었다(같은 사람을 다시 열었어도 새 차례다)
    //  ★ 버전 관문(kind 'gate')은 실패 문구 대신 차단 카드다(VERSION-GATE §3). 관문이 풀리면 vgRecover 가 이 사람을 다시 연다(__pv 유지).
    if(res && res.ok === false && res.kind === 'gate'){ vgFromReply(res); const h = $('#pvHost'); if(h) h.textContent = ''; return; }
    if(!res || !res.ok){ pvFail((res && res.error) || '일정을 불러오지 못했습니다'); return; }
    //  ★ '권한 없음'과 '통신 실패'를 구분해 말한다 — 사용자에게 다른 사실이다.
    if(!res.allowed){ pvFail('이 사람의 일정을 볼 권한이 없습니다.'); return; }
    pv.mine = mine;
    mountPeerFrame(res);
  });
}

//  내 일정 겹(C4.1)의 재료. 메인 창이 **지금** 가진 내 일정이다. 열람 창에는 내 state 가 없으므로(부팅하지 않는다)
//  호스트가 메인 창에 물어 와 넘겨 준다(peerMine, MainWindow.RunPeerMineAsync, 메인 창의 __peerMineSnapshot).
//  ★ 정본은 메인 창의 상태다(저장 전 편집도 그대로 보인다). DB 를 다시 읽지 않는다.
//  ★ 받은 것은 buildMineOverlay 로 한 번 더 깎는다(허용 키만, 과제 없음, _mine). 못 받으면 빈 겹이다.
function pvMineGet(){
  return hostRequest('peerMine', {}, 8000)
    .then(r => {
      if(!(r && r.ok && Array.isArray(r.entries))) return [];
      const tail = r.entries.length ? r.entries[r.entries.length - 1] : null;
      const hasCats = !!(tail && Array.isArray(tail._mineCats));
      __pvMineCats = hasCats ? tail._mineCats.filter(m => m && typeof m.key === 'string' && m.key).map(m => ({ key: m.key, name: String(m.name || ''), color: String(m.color || '') })) : [];
      return buildMineOverlay(hasCats ? r.entries.slice(0, -1) : r.entries);
    })
    .catch(() => []);
}
//  겹이 지금 보이는가. 프레임 body 의 스위치(겹 켬 또는 나란히 보기)로 판정한다(프레임 안 판정 peerMineShown 과 같은 뜻).
function pvMineShown(){
  try{
    const b = __pv && __pv.frame && __pv.frame.contentDocument && __pv.frame.contentDocument.body;
    return !!b && (b.dataset.peerOverlay === '1' || b.dataset.peerLayout === 'side');
  }catch(_){ return false; }
}
//  겹만 새로 받아 프레임에 갈아 끼운다(__peerSetMine). 보던 달, 고른 날, 과제 필터는 그대로다.
function pvMineRefresh(){
  const pv = __pv;
  if(!PEERWIN || !pv || !pv.frame) return;
  const seq = ++__pvMineSeq;
  pvMineGet().then(mine => {
    if(__pv !== pv || seq !== __pvMineSeq || !pv.frame) return;
    pv.mine = mine;
    try{ const w = pv.frame.contentWindow; if(w && typeof w.__peerSetMine === 'function') w.__peerSetMine(JSON.stringify(mine), JSON.stringify(__pvMineCats || [])); }catch(_){}   // 내 과제 목록도 함께(주간 과제별 줄)
  });
}
//  겹을 다시 켜거나 나란히 보기로 바꾸면 메인 창의 지금 상태로 겹을 새로 받는다.
//  ★ 프레임에 새 문을 내지 않는다. 부모가 프레임 문서의 스위치 속성을 지켜보기만 한다(같은 출처). 감시는 프레임과 함께 사라진다.
function pvWatchMine(f){
  try{
    const w = f.contentWindow, b = f.contentDocument && f.contentDocument.body;
    if(!w || !b || typeof w.MutationObserver !== 'function') return;
    new w.MutationObserver(() => { if(pvMineShown()) pvMineRefresh(); })
      .observe(b, { attributes:true, attributeFilter:['data-peer-overlay', 'data-peer-layout'] });
  }catch(_){}
}
//  호스트가 부른다: 열람 창이 앞으로 올 때(PeerWindow.Activated). 메인 창에서 방금 고친 내 일정이 겹에 반영된다.
window.__peerWinActivated = function(){ if(PEERWIN && pvMineShown()) pvMineRefresh(); };
//  호스트가 대상을 넘긴다(창이 처음 뜬 뒤 peerWinReady 에 답할 때, 그리고 메인 창에서 다른 사람을 고를 때마다).
//  o = { loginId, name, me:{loginId,name,title,orgUnit} }. me 는 즐겨찾기와 최근의 계정 키, 사람 고르기의 '나 자신 빼기'에만 쓴다.
//  ★ 권한 판정에는 쓰이지 않는다. 보는 사람은 호스트가 요청마다 세션에서 다시 읽는다.
window.__peerWinOpen = function(o){
  if(!PEERWIN || !o || typeof o !== 'object') return;
  const me = (o.me && typeof o.me === 'object') ? o.me : null;
  if(me && me.loginId != null){
    currentUser = { loginId:String(me.loginId), name:String(me.name || ''), title:String(me.title || ''), orgUnit:String(me.orgUnit || '') };
  }
  const id = String(o.loginId == null ? '' : o.loginId).trim();
  if(!id) return;
  //  같은 사람을 다시 고르면 보던 달을 잇는다(다시 읽으므로 열람 범위도 새로 판정된다).
  const carry = (__pv && String(__pv.loginId) === id) ? pvFrameView() : null;
  if(__pk) pkClose(false);
  openPeerSchedule(id, String(o.name || '') || id, { carry });
};
//  열람 창 시작. 껍데기를 펴고 호스트에 준비됐다고 알린다(호스트가 __peerWinOpen 으로 대상을 넘긴다).
function peerWinBoot(){
  const w = document.getElementById('peerWin');
  if(w) w.classList.remove('hidden');
  document.title = '다른 사람 일정';
  hpost({ cmd:'peerWinReady' });
}
//  두 창은 같은 WebView2 환경이라 localStorage 를 함께 쓴다. 다른 창이 즐겨찾기나 최근을 바꾸면 ☆/★ 와 열린 사람 고르기를 다시 칠한다.
if(!PEER){
  window.addEventListener('storage', ev => {
    if(!ev || !/^tc_peer(Fav|Recent):/.test(String(ev.key || ''))) return;
    try{ pvSyncFav(); if(__pk) pkRender(); }catch(_){}
  });
}

/*  C4.1 — **내 일정을 열람 창으로 내려보낼 때의 모양**(순수 함수 · 전역/DOM 무의존).
 *  ★ 방향이 이쪽인 이유: 반대(남의 일정을 내 state 에 병합)로 가면 `state.entries` 를 읽는
 *    40 곳이 전부 "이건 누구 것인가"를 알아야 한다 — 저장·보고서·알림·근태까지 소유자 축이
 *    번진다. 여기서는 **열람 창 쪽 한 겹**으로 끝나므로 번질 자리가 없다.
 *  ★ 새 문을 열지 않는다 — 부모는 이미 `__applyState` 로 iframe 안에 직접 쓴다(문은 그대로 하나).
 *  ★ **허용 키만** 담은 새 객체로 옮긴다(원본을 참조로 넘기지 않는다). 메모·장소·알림·공수·
 *    근태·할 일은 **아예 만들지 않는다.** 목적은 "언제 무엇을 하는가" 한 겹이지 개인 기록 열람이 아니다.
 *  ★ P6(docs/PEER-VIEW-FULL.md) — 상대 쪽 열람 범위는 넓어졌지만(할 일·메모까지 보인다) **내 겹은 그대로
 *    일정만**이다. 상대 기록이 보이는 근거는 조직 권한(view_scope)의 열람이고, 내 겹은 그 창에 **내** 기록을
 *    얹는 일이라 같은 근거가 없다. 겹의 용도(겹쳐서 시간 맞추기)에도 할 일은 필요 없다 — 그래서 넓히지 않는다.
 *  ★ `categoryId: null` — 내 겹은 **과제 구분이 없는 한 겹**이다. 내 과제를 보내면 열람 창
 *    필터바에 상대 과제와 내 과제가 섞여(동명이면 두 칩) 무엇을 고르는 축인지가 깨진다.
 *  ★ 예외일은 `recurExcept`(엔트리 레벨)다 — expandOccurrences 가 거기를 본다. 이걸 빼면
 *    내가 지운 반복 회차가 열람 창에서 되살아난다.
 *  ★ 빈 칸(null)은 건너뛴다. */
function buildMineOverlay(entries, cats){
  if(!Array.isArray(entries)) return [];
  //  내 겹의 과제(주간 과제별 줄, docs/PERSONAL-PEER-WEEK-VIEW.md). 키는 공식 과제면 'db-<uid>'(상대 과제 id 와 같다), 개인 과제면 'm:<id>'.
  //  ★ 이름과 색만 싣는다. 필터바 축(categoryId)은 그대로 null 이다. cats 가 있으면(메인 창) 내 과제에서 찾고,
  //    없으면(열람 창이 받은 것) 실려 온 _cat 을 글자로만 다시 담는다. 이 함수는 전역을 쓰지 않는다(시험이 떼어 내 돌린다).
  const mineCatInfo = (e) => {
    if(Array.isArray(cats)){
      const c = cats.find(x => x && x.id === e.categoryId);
      return c ? { key: (c.source === 'db' ? String(c.id) : 'm:' + String(c.id)), name: String(c.name || ''), color: String(c.color || '') } : null;
    }
    const k = e._cat;
    return (k && typeof k.key === 'string' && k.key) ? { key: k.key, name: String(k.name || ''), color: String(k.color || '') } : null;
  };
  const out = [];
  for(const e of entries){
    if(!e) continue;
    const r = e.recur;
    const ci = mineCatInfo(e);
    out.push({
      id: e.id, date: e.date, title: e.title,
      allDay: !!e.allDay,
      startTime: e.startTime || '', endTime: e.endTime || '', endDate: e.endDate || '',
      recur: r ? { freq:r.freq, interval:r.interval, until:r.until, count:r.count } : null,
      recurExcept: Array.isArray(e.recurExcept) ? e.recurExcept.slice() : [],
      categoryId: null,
      _cat: ci,
      _mine: true,
    });
  }
  return out;
}

//  iframe 을 만들고, 뜨면 데이터를 넣는다.
function mountPeerFrame(res){
  const host = $('#pvHost');
  host.textContent = '';
  const f = document.createElement('iframe');
  f.className = 'pv-frame';
  f.title = (__pv.name || __pv.loginId) + ' 님의 일정(읽기 전용)';
  //  ★ ?peer=1 — 저쪽이 ready 를 안 보내고 hpost 를 봉인하는 근거다.
  f.src = window.__peerFrameSrc || (location.pathname + '?peer=1');   // 열람 창 문서(web/peer.html)는 peerwin.js 가 작은 프레임 문서를 정한다(docs/WEB-SPLIT.md 단계 D, H-D1)
  f.addEventListener('load', () => {
    if(!__pv || __pv.frame !== f) return;            // 닫혔거나 교체됐다
    try{
      //  ★ 부팅과 **같은 함수**로 넣는다(__applyState) — 모양이 갈라질 자리를 만들지 않는다.
      f.contentWindow.__applyState(JSON.stringify({
        //  ★ C4.1 — 남의 일정 뒤에 **내 일정 한 겹**을 붙여 보낸다(내 과제는 안 보낸다).
        //    겹은 메인 창의 상태를 호스트가 물어 온 것이다(pvMineGet). 열람 창 자신의 state 는 비어 있다.
        categories: res.categories || [],
        entries: (res.entries || []).concat(__pv.mine || []),
        //  ★ P2 — 할 일은 호스트가 보낸 그대로.
        todos: res.todos || [],
        //  ★ P3: 근태는 호스트가 **보내지 않는다**. buildStateFrom 이 요구하는 빈 모양만 채운다.
        attendance: {},
      }), { peerName: __pv.name || __pv.loginId, canWrite: false, view: __pv.carry || null, mineCats: __pvMineCats || [] });   // view — K9 보던 달 잇기(peerApplyCarry)
      //  ★ K6 — 「최근 본 사람」은 **여기서만** 넣는다: 조회 성공 + 권한 있음 + 프레임 주입까지 끝난 자리다.
      //    실패(pvFail)·권한 없음·닫힘/교체(위 가드)는 이 줄에 오지 않는다. 입구(툴바·구성원 보기·사람 바꾸기)와 무관하게 한 곳이다.
      pkNoteRecent(__pv.loginId, __pv.name);
      pvWatchMine(f);   // 겹을 다시 켜면 메인 창의 지금 상태로 새로 받는다
    }catch(e){ pvFail('일정을 표시하지 못했습니다: ' + (e && e.message || e)); }
  }, { once:true });
  __pv.frame = f;
  host.appendChild(f);
}

function pvFail(msg){
  const host = $('#pvHost');
  host.textContent = '';
  const p = document.createElement('div');
  p.className = 'set-hint';
  p.textContent = msg;                               // textContent — 남의 DB 문자열을 마크업으로 해석하지 않는다
  host.appendChild(p);
}

//  ★ 사람을 바꿀 때 옛 프레임을 **없앤다.** 숨기기만 하면 남의 데이터를 실은 문서가 계속 살아 있다.
//    창을 닫으면 호스트가 창(과 그 WebView2)을 통째로 없앤다.
function closePeerFrame(){
  if(__pk && __pk.mode === 'modal') pkClose(false);   // K9 — 열람 창 제목 아래의 사람 고르기 창도 함께 걷는다
  if(__pv && __pv.frame){ try{ __pv.frame.remove(); }catch(_){} }
  __pv = null;
  const host = document.getElementById('pvHost');
  if(host) host.textContent = '';
}

/* ══ 다른 사람 일정 — 바로 가는 입구(docs/PEER-PICKER.md K1–K12) ══════════════════════════════
 *  툴바 「👥 다른 사람 일정」 → **사람 고르기 팝오버**(검색 · ★ 즐겨찾기 · 최근 본 사람) → 지금의 열람 창(openPeerSchedule).
 *  열람 창 제목 옆 「▾ 사람 바꾸기」도 **같은 팝오버**를 제목 아래에 띄운다(K9). 요소는 하나(#peerPicker)이고 열 때 그 자리로 옮긴다.
 *  ★ 새 호스트 명령이 없다(K12) — 명부는 「구성원 보기」와 같은 membersGet(같은 인자 · 캐시 안 함 · 열 때마다 새로 읽는다),
 *    여는 것은 openPeerSchedule(peerSchedule) 그대로다. 목록의 회색(열람 범위 밖)은 **안내일 뿐**이고
 *    권한은 여는 순간 호스트가 다시 판정한다(거절이면 pvFail 이 「권한이 없습니다」 를 말한다).
 *  ★ 저장은 이 PC 의 localStorage · **내 계정별 키**(K8): tc_peerFav:<내 login_id> · tc_peerRecent:<내 login_id> = [{loginId, name}].
 *    name 은 표시용 캐시다(명부를 못 읽어도 이름이 보이게). 깨진 값·형식 이상은 빈 목록으로 읽는다(pkParse).
 *  ★ 열람 창(PEER) 안에는 이 구역이 **없다** — 버튼은 bind() 가 지우고, 팝오버는 PEER 면 만들지도 열지도 않는다(K1).
 *  ★ DB 문자열(이름·직급·조직)은 전부 textContent 로만 넣는다 — innerHTML 금지(renderMembers 와 같은 규칙 · K12).
 *  ★ 이 구역은 쓰기 명령을 보내지 않는다 — 호스트로 가는 것은 membersGet(읽기) 하나뿐이다.
 *  ★ 2026-10-02 [사람 | 조직도] 탭(docs/PEER-PICKER-ORG.md G1–G10) — 「사람」 = ★ 즐겨찾기 → 최근 → **내 부서**(myUnit 직속),
 *    「조직도」 = 넓으면 트리 | 목록 두 칸 · 좁으면 한 칸 내려가기. 같은 membersGet 회신의 units·myUnit 만 더 읽는다(새 명령 없음).
 *    조직 순서·루트·순환 가드는 「구성원 보기」(mbCmp · mbChildMap · renderUnitTree)와 같은 규칙이고, 그 화면은 건드리지 않는다. */
const PK_RECENT_MAX = 5;     // K6 — 최근 본 사람
const PK_FAV_MAX = 20;       // K7 — 즐겨찾기
const PK_RESULT_MAX = 20;    // K3 — 검색 결과 행
//  ★ [사람 | 조직도] 탭(docs/PEER-PICKER-ORG.md G1–G10) — 조직도 탭이 두 칸(트리 | 목록)일 때 팝오버 폭과, 두 칸을 포기하는 경계.
//    경계는 「쓸 수 있는 폭」(툴바 = 창 폭 − 16 · 열람 창 = 머리 폭 − 16) 기준이다. 트리 칸 180–230px + 목록 칸 ≥ 340px 가 들어가는 폭.
const PK_ORG_W = 660;        // G4 — 넓을 때 팝오버 폭(화면·열람 창 머리 안으로 당긴다)
const PK_ORG_MIN_W = 600;    // G6 — 쓸 수 있는 폭이 이보다 좁으면 한 칸(경로 + 하위 조직 + 직속 사람 · 한 단계씩 내려가기)
//  __pk = { mode:'top'|'modal', opener, status:'loading'|'ok'|'fail', msg, members,
//           tab:'people'|'org'(G1 — 열 때마다 'people'), org(pkOrgIndex 결과 | null), myUnit(트리에 있는 내 조직 | ''),
//           unit(조직도에서 고른 조직), open(펼친 조직 Set), focus(다시 그린 뒤 포커스 힌트 | null) } | null — 열려 있을 때만 산다.
//  ★ 트리 펼침·고른 조직은 **이번에 연 동안만** 산다(__pk 와 함께 죽는다 · 저장 안 함) — 다시 열면 늘 「사람」 탭 · 내 부서부터(G1·G4).
let __pk = null;
let __pkSeq = 0;   // 명부 조회 차례표 — 닫았다 다시 열었거나 다시 불렀으면 늦게 온 옛 회신을 버린다

function pkMe(){ return (currentUser && currentUser.loginId != null) ? String(currentUser.loginId) : ''; }
//  K8 — 키는 내 계정별이다. 로그인 전(계정 없음)이면 키가 없다 → 읽으면 빈 목록 · 쓰지 않는다.
function pkKey(kind){ const me = pkMe(); return me ? 'tc_peer' + kind + ':' + me : ''; }
//  순수 — 저장 문자열 → [{loginId, name}]. JSON 이 깨졌거나 배열이 아니면 빈 목록, 이상한 항목·중복·나 자신은 버리고 max 로 자른다.
function pkParse(raw, max, me){
  let a; try{ a = JSON.parse(raw); }catch(_){ return []; }
  if(!Array.isArray(a)) return [];
  const out = [], seen = new Set();
  for(const x of a){
    if(!x || typeof x !== 'object') continue;
    const id = (typeof x.loginId === 'string' || typeof x.loginId === 'number') ? String(x.loginId).trim() : '';
    if(!id || seen.has(id) || (me && id === me)) continue;
    seen.add(id);
    out.push({ loginId:id, name:(typeof x.name === 'string') ? x.name.slice(0, 100) : '' });
    if(out.length >= max) break;
  }
  return out;
}
function pkList(kind){
  const k = pkKey(kind); if(!k) return [];
  let raw = null; try{ raw = localStorage.getItem(k); }catch(_){ return []; }
  return raw == null ? [] : pkParse(raw, kind === 'Fav' ? PK_FAV_MAX : PK_RECENT_MAX, pkMe());
}
function pkSave(kind, arr){
  const k = pkKey(kind); if(!k) return false;
  try{ localStorage.setItem(k, JSON.stringify(arr.map(x => ({ loginId:x.loginId, name:x.name || '' })))); return true; }catch(_){ return false; }
}
function pkIsFav(id){ const lid = String(id == null ? '' : id); return pkList('Fav').some(x => x.loginId === lid); }
//  K6 — 부르는 곳은 mountPeerFrame 의 **주입 성공 자리 하나뿐**이다(실패·권한 없음은 거기 오지 않는다).
//    맨 앞에 넣고 · 이미 있으면 앞으로 당기고 · 5명으로 자른다. 던지지 않는다(열람 창 표시를 깨뜨리지 않게).
function pkNoteRecent(id, name){
  try{
    const lid = String(id == null ? '' : id).trim(); if(!lid || lid === pkMe()) return;
    const arr = pkList('Recent').filter(x => x.loginId !== lid);
    arr.unshift({ loginId:lid, name:String(name || '') || lid });
    pkSave('Recent', arr.slice(0, PK_RECENT_MAX));
    if(__pk) pkRender();
  }catch(_){}
}
//  K7 — ☆ → ★(추가 · 맨 뒤에 = 추가한 순서) · ★ → ☆(해제). 20명이 차 있으면 바꾸지 않고 말한다.
//    반환: 'added' | 'removed' | 'full' | 'none'(계정 없음). 팝오버와 열람 창 ☆/★ 는 **같은 저장**을 읽는다(K10 · R8).
function pkToggleFav(id, name){
  const lid = String(id == null ? '' : id).trim(); if(!lid || !pkKey('Fav')) return 'none';
  const arr = pkList('Fav');
  const i = arr.findIndex(x => x.loginId === lid);
  let r;
  if(i >= 0){ arr.splice(i, 1); r = 'removed'; }
  else if(arr.length >= PK_FAV_MAX){ toast('즐겨찾기는 ' + PK_FAV_MAX + '명까지입니다', 'warn'); return 'full'; }
  else { arr.push({ loginId:lid, name:String(name || '') || lid }); r = 'added'; }
  pkSave('Fav', arr);
  pvSyncFav();
  if(__pk) pkRender();
  return r;
}
//  K4 — 명부에서 사라진 사람(퇴사 등)이나 최근 본 사람을 그 목록에서 지운다(✕, id 가 비면 전체 비우기).
function pkForget(kind, id){
  if(kind !== 'Fav' && kind !== 'Recent') return;
  const lid = String(id == null ? '' : id);
  pkSave(kind, lid ? pkList(kind).filter(x => x.loginId !== lid) : []);
  pvSyncFav();
  if(__pk) pkRender();
}
//  K10 — 열람 창 제목 옆 ☆/★ 를 지금 보는 사람 기준으로 다시 칠한다(상태는 저장에서만 읽는다).
function pvSyncFav(){
  const b = document.getElementById('pvFav'); if(!b) return;
  const can = !!(__pv && __pv.loginId && pkKey('Fav'));
  b.classList.toggle('hidden', !can);
  const on = can && pkIsFav(__pv.loginId);
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.textContent = on ? '★' : '☆';
  const t = on ? '즐겨찾기에서 빼기' : '즐겨찾기에 추가';
  b.setAttribute('aria-label', t); b.title = t;
}
//  K9 — 지금 열람 프레임이 보고 있는 달({y,m,sel}). 프레임의 peerViewNow() 를 **읽기만** 한다(없거나 실패면 null = 잇지 않음).
//    원시값으로 옮겨 담는다 — 저 realm 의 객체를 붙잡아 두지 않는다(프레임은 곧 없어진다).
function pvFrameView(){
  try{
    const w = __pv && __pv.frame && __pv.frame.contentWindow;
    const v = (w && typeof w.peerViewNow === 'function') ? w.peerViewNow() : null;
    return v ? { y:Number(v.y), m:Number(v.m), sel:String(v.sel || '') } : null;
  }catch(_){ return null; }
}

//  K3 — 검색 비교는 대소문자·공백을 무시한다(「이 웅빈」 = 「이웅빈」 · 영문 팀명 대비).
function pkNorm(s){ return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); }
//  ★ 이름 · 직급 · 조직 + login_id(사내 ID 로 찾는 사람이 많다 — 상위 집합이라 기획의 세 칸은 그대로 맞는다).
function pkMatch(r, q){ return !q || [r.name, r.title, r.org, r.loginId].some(v => pkNorm(v).includes(q)); }
//  순수 — 보여 줄 세 묶음을 만든다(DOM·저장 무의존 → 시험이 직접 부른다).
//    o = { favs, recents, members(null = 명부 아직/실패), q, me, viewing(지금 보는 login_id | '') }
//  ★ 같은 사람은 한 줄만: 즐겨찾기 > 최근 > 검색 결과 순으로 먼저 나온 곳에만 둔다(K7 「두 줄 금지」를 결과까지 넓혔다).
//    내 부서 묶음만 예외다. 늘 직속 전원이다(FEEDBACK-1118 4, 팀원이 최근에 봤다고 팀 목록에서 사라지면 안 된다).
//  ★ 검색어가 있으면 즐겨찾기·최근도 그 검색어로 거른다 — Enter(첫 행 열기)가 늘 「가장 맞는 사람」을 향하게.
//  ★ 명부를 읽었는데 없는 사람 = gone(「명부에 없음」 · 회색 · ✕). 명부를 **못** 읽었으면 저장된 이름으로 누를 수 있게 둔다(K3).
function pkModel(o){
  const me = String(o.me || ''), q = pkNorm(o.q), viewing = String(o.viewing || '');
  const dir = Array.isArray(o.members) ? o.members : null;
  const byId = new Map();
  if(dir) for(const m of dir){ const id = (m && m.loginId != null) ? String(m.loginId) : ''; if(id && !byId.has(id)) byId.set(id, m); }
  const favIds = new Set((o.favs || []).map(x => x.loginId));
  const row = (id, cached) => {
    const isMe = !!me && id === me;
    const m = byId.get(id);
    if(m) return { loginId:id, name:String(m.name || cached || id), title:String(m.title || ''), org:String(m.orgUnit || ''),
                   gone:false, canView:!!m.canViewSchedule, viewing:id === viewing, isMe, fav:favIds.has(id) };
    return { loginId:id, name:String(cached || id), title:'', org:'', gone:!!dir, canView:!dir, viewing:id === viewing, isMe, fav:favIds.has(id) };
  };
  const shown = new Set(), fav = [], recent = [];
  for(const x of (o.favs || [])){
    if(x.loginId === me) continue;
    const r = row(x.loginId, x.name); if(!pkMatch(r, q)) continue;
    fav.push(r); shown.add(r.loginId);
  }
  for(const x of (o.recents || [])){
    if(x.loginId === me || favIds.has(x.loginId)) continue;   // K7 — 즐겨찾기에 있으면 최근에서는 뺀다
    const r = row(x.loginId, x.name); if(!pkMatch(r, q)) continue;
    recent.push(r); shown.add(r.loginId);
  }
  let results = [], more = 0;
  if(q && dir){
    const all = [];
    for(const id of byId.keys()){
      if(id === me || shown.has(id)) continue;                  // K4 — 나 자신은 검색 결과에 없다
      const r = row(id, ''); if(pkMatch(r, q)) all.push(r);
    }
    all.sort((a, b) => Number(b.canView) - Number(a.canView));  // 열 수 있는 사람 먼저(안정 정렬 — 명부 순서는 그대로)
    results = all.slice(0, PK_RESULT_MAX); more = all.length - results.length;
  }
  //  G2 — 내 부서(검색어가 없을 때만): o.myUnit 에 직속한 사람(본인 포함, 명부 순서 그대로).
  //    mineCount = 그 조직 직속 인원(머리말 N명, 본인 포함). mine = 그 전원. 즐겨찾기, 최근에 나온 사람도 빼지 않는다
  //    (FEEDBACK-1118 4, 예전 G2 는 뺐다). 그래서 줄 수 = mineCount 다.
  //    ★ o.myUnit 은 부르는 쪽이 트리에 있는 조직일 때만 준다(G9, 없거나 모르는 조직이면 '' 이 되어 묶음 자체가 없다).
  let mine = [], mineCount = 0;
  const myUnit = String(o.myUnit || '');
  if(!q && dir && myUnit){
    for(const [id, m] of byId){
      if(String(m.orgUnit || '') !== myUnit) continue;
      mineCount++;
      mine.push(row(id, ''));
    }
  }
  return { fav, recent, results, more, mine, mineCount };
}
//  순수 — 조직도 색인(G4, G5, G9). 구성원 보기와 같은 규칙: 순서 mbCmp(sortOrder 다음 이름), 부모가 없거나 목록에 없으면 루트,
//    parent 순환은 방문 가드로 멈춘다(루트에서 닿지 않는 조직은 트리에 없다 = renderUnitTree 와 같다).
//    반환 { roots:[이름], kids:Map(이름→[하위 이름, 정렬됨]), parent:Map(이름→부모), direct:Map(이름→[명부 행, 본인 포함, 명부 순서]),
//           count:Map(이름→그 조직 + 하위 전체 인원, 본인 포함), has(이름) }
//  ★ 같은 login_id 가 두 번 와도 한 번만 센다(pkModel 의 byId 와 같은 규칙).
function pkOrgIndex(units, members, me){
  const byName = new Map();
  for(const u of (Array.isArray(units) ? units : [])){
    const n = (u && u.name != null) ? String(u.name) : '';
    if(n && !byName.has(n)) byName.set(n, u);
  }
  const list = [...byName.values()];
  const kidsRaw = mbChildMap(list);
  const roots = list.filter(u => { const p = (u.parent != null) ? String(u.parent) : ''; return !p || !byName.has(p); })
                    .sort(mbCmp).map(u => String(u.name));
  const reach = new Set(), kids = new Map(), parent = new Map();
  const visit = (n) => {
    reach.add(n);
    const ks = [];
    for(const u of (kidsRaw.get(n) || []).slice().sort(mbCmp)){
      const k = String(u.name);
      if(reach.has(k)) continue;       // 순환·중복 가드
      parent.set(k, n); ks.push(k); visit(k);
    }
    kids.set(n, ks);
  };
  for(const r of roots) if(!reach.has(r)) visit(r);
  const direct = new Map(), seen = new Set();
  for(const m of (Array.isArray(members) ? members : [])){
    const id = (m && m.loginId != null) ? String(m.loginId) : '';
    if(!id || seen.has(id)) continue;
    seen.add(id);
    const ou = String(m.orgUnit || '');
    if(!reach.has(ou)) continue;
    if(!direct.has(ou)) direct.set(ou, []);
    direct.get(ou).push(m);
  }
  const count = new Map();
  const tally = (n) => { let c = (direct.get(n) || []).length; for(const k of (kids.get(n) || [])) c += tally(k); count.set(n, c); return c; };
  for(const r of roots) tally(r);
  return { roots, kids, parent, direct, count, has:(n) => reach.has(String(n == null ? '' : n)) };
}
//  순수 — 루트 → 그 조직까지의 경로(이름 배열). 트리에 없으면 []. 순환 가드.
function pkOrgPath(ix, name){
  const out = [], seen = new Set();
  let c = String(name == null ? '' : name);
  while(c && ix && ix.has(c) && !seen.has(c)){ seen.add(c); out.unshift(c); c = ix.parent.get(c) || ''; }
  return out;
}
//  명부 한 사람 → 행 모델(pkModel 의 행과 같은 모양, pkRowEl 이 그린다). 조직도 목록에서 쓴다.
function pkDirRow(m, favIds, viewing, me){
  const id = String(m.loginId);
  return { loginId:id, name:String(m.name || id), title:String(m.title || ''), org:String(m.orgUnit || ''),
           gone:false, canView:!!m.canViewSchedule, viewing:id === viewing, isMe:!!me && id === String(me), fav:favIds.has(id) };
}

//  한 행 — [이름, 직급 / 조직 (꼬리표)] + 오른쪽 ☆/★(aria-pressed) 및 ✕(최근 본 사람, 명부에 없음).
//  ★ 행 안에 버튼을 또 넣지 않는다(무효 마크업), 여는 버튼과 ☆, ✕ 버튼을 형제로 두고 .pk-row 가 한 줄로 묶는다(.mba-line 과 같은 관례).
//  ★ 누를 수 없는 행도 <button aria-disabled="true"> 다, 포커스와 화면낭독기로 왜 안 되는지를 읽을 수 있게(disabled 면 건너뛴다).
//  where = 구역(Fav, Recent, Result, Mine). 같은 사람이 즐겨찾기와 내 부서에 둘 다 있을 수 있어 다시 그린 뒤 포커스를 구역으로 가린다(pkRender).
function pkRowEl(r, kind, where){
  const row = document.createElement('div');
  row.className = 'pk-row';
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'pk-open';
  b.dataset.act = 'open'; b.dataset.login = r.loginId; b.dataset.name = r.name;
  if(where) b.dataset.where = where;
  const off = r.isMe || r.gone || !r.canView || r.viewing;
  if(off) b.setAttribute('aria-disabled', 'true');
  b.title = r.isMe ? '나 자신입니다'
          : r.viewing ? '지금 보고 있는 사람입니다'
          : r.gone ? '명부에 없음'
          : !r.canView ? '일정 열람 범위 밖입니다'
          : (r.name || r.loginId) + ' 님의 일정 보기(읽기 전용)';
  const line = document.createElement('span'); line.className = 'pk-line';
  const nm = document.createElement('b'); nm.textContent = r.name || r.loginId; line.appendChild(nm);
  if(r.title){ const t = document.createElement('span'); t.className = 'git-opt'; t.textContent = ' ' + r.title; t.title = r.title; line.appendChild(t); }
  const tag = r.isMe ? ' (나)' : r.viewing ? ' (보는 중)' : r.gone ? ' (명부에 없음)' : '';
  if(tag){ const s = document.createElement('span'); s.className = 'pk-tag'; s.textContent = tag; line.appendChild(s); }
  if(!r.isMe && !r.gone && !r.canView){ const s = document.createElement('span'); s.className = 'sr-only'; s.textContent = ' (일정 열람 범위 밖)'; line.appendChild(s); }
  b.appendChild(line);
  if(r.org){ const o = document.createElement('span'); o.className = 'pk-org'; o.textContent = r.org; o.title = r.org; b.appendChild(o); }
  row.appendChild(b);
  const mkDel = () => {
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'pk-del'; x.dataset.act = 'forget'; x.dataset.kind = kind; x.dataset.login = r.loginId;
    if(where) x.dataset.where = where;
    x.textContent = '✕'; x.title = '목록에서 지우기';
    x.setAttribute('aria-label', '목록에서 지우기: ' + (r.name || r.loginId));
    return x;
  };
  if(r.isMe){
    // 본인 행에는 즐겨찾기, 지우기 단추를 두지 않는다
  }else if(r.gone){
    if(kind) row.appendChild(mkDel());
  }else{
    const s = document.createElement('button');
    s.type = 'button'; s.className = 'pk-star'; s.dataset.act = 'star'; s.dataset.login = r.loginId; s.dataset.name = r.name;
    if(where) s.dataset.where = where;
    s.setAttribute('aria-pressed', r.fav ? 'true' : 'false');
    s.textContent = r.fav ? '★' : '☆';
    s.title = r.fav ? '즐겨찾기에서 빼기' : '즐겨찾기에 추가';
    s.setAttribute('aria-label', s.title + ': ' + (r.name || r.loginId));
    row.appendChild(s);
    if(kind === 'Recent') row.appendChild(mkDel());
  }
  return row;
}
function pkNote(text, status){
  const d = document.createElement('div'); d.className = 'pk-note';
  if(status) d.setAttribute('role', 'status');
  quoteKeep(d, text);   // J7 — 「…」 인용은 한 덩어리(글은 여전히 textContent 로만 — 호스트 문구일 수도 있다)
  return d;
}
//  J7(docs/ADMIN-HUB-2.md) — 짧은 안내문의 「…」 인용을 줄 끝에서 가르지 않는다: 인용 조각만 <span class="q-nw">(nowrap)로 감싼다.
//   ★ innerHTML 을 쓰지 않는다 — 조각마다 텍스트 노드/textContent 다(문구가 호스트·DB 에서 올 수 있다).
function quoteKeep(el, text){
  const t = String(text == null ? '' : text);
  const re = /「[^」\n]{1,24}」/g;
  let at = 0, m;
  while((m = re.exec(t))){
    if(m.index > at) el.appendChild(document.createTextNode(t.slice(at, m.index)));
    const q = document.createElement('span'); q.className = 'q-nw'; q.textContent = m[0];
    el.appendChild(q);
    at = m.index + m[0].length;
  }
  if(at < t.length) el.appendChild(document.createTextNode(t.slice(at)));
  return el;
}
function pkSection(body, title, rows, kind){
  if(!rows.length) return;
  const h = document.createElement('div');
  if(kind === 'Recent'){
    h.className = 'pk-sec-h pk-sec-x';
    const t = document.createElement('span'); t.textContent = title; h.appendChild(t);
    const clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'pk-more'; clr.dataset.act = 'clear-recent'; clr.textContent = '전체 지우기';
    clr.title = '최근 본 사람 목록 비우기';
    h.appendChild(clr);
  }else{
    h.className = 'pk-sec-h'; h.textContent = title;
  }
  const g = document.createElement('div'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', title.replace(/^★\s*/, ''));
  g.dataset.sec = kind || 'Result';
  for(const r of rows) g.appendChild(pkRowEl(r, kind, g.dataset.sec));
  body.appendChild(h); body.appendChild(g);
}
//  K3 — 「명부를 불러오지 못했습니다 · 다시 시도」 한 줄(「사람」 탭 · 「조직도」 탭이 같은 문구·버튼을 쓴다 — G9).
function pkFailNote(){
  const n = pkNote(__pk.msg || '명부를 불러오지 못했습니다', true);
  const rb = document.createElement('button'); rb.type = 'button'; rb.className = 'btn sm'; rb.dataset.act = 'retry'; rb.textContent = '다시 시도';
  n.appendChild(rb);
  return n;
}
//  G1 — 지금 무엇을 보여 주나: 검색어가 있으면 어느 탭이든 'search'(K3 그대로) · 아니면 탭대로.
function pkView(){
  const inp = document.getElementById('pkSearch');
  if(inp && pkNorm(inp.value)) return 'search';
  return (__pk && __pk.tab === 'org') ? 'org' : 'people';
}
//  G4·G6·G7 — 조직도 두 칸이 들어갈 폭인가. 툴바 = 창 폭 − 16 · 열람 창 = 머리 폭 − 16(잴 수 없으면 0 → 한 칸).
function pkAvailW(){
  if(!__pk) return 0;
  if(__pk.mode === 'modal'){
    const pop = document.getElementById('peerPicker'), head = pop ? pop.parentElement : null;
    const hw = head ? head.clientWidth : 0;
    return hw ? hw - 16 : 0;
  }
  return (window.innerWidth || document.documentElement.clientWidth || 0) - 16;
}
function pkWantWide(){ return !!__pk && pkView() === 'org' && pkAvailW() >= PK_ORG_MIN_W; }
//  G1 — 탭 상태(aria-selected · 로빙 tabindex · 검색 중이면 흐리게)만 갈아끼운다(탭 버튼은 다시 만들지 않는다 → 누른 탭의 포커스가 산다).
function pkSyncTabs(pop, searching){
  const tl = pop.querySelector('.pk-tabs'); if(!tl) return;
  tl.classList.toggle('pk-dim', !!searching);
  for(const t of tl.querySelectorAll('[role="tab"]')){
    const on = t.dataset.tab === __pk.tab;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
  }
  const body = pop.querySelector('.pk-body');
  if(body) body.setAttribute('aria-labelledby', __pk.tab === 'org' ? 'pkTabOrg' : 'pkTabPeople');
}
//  G2 — 「내 부서 · <조직명> N명 ····· 조직도에서 다른 부서 ›」 + 직속 전원(즐겨찾기, 최근에 있어도 그대로, FEEDBACK-1118 4).
function pkMineSection(body, md, unit){
  const h = document.createElement('div'); h.className = 'pk-sec-h pk-sec-x';
  const t = document.createElement('span'); t.textContent = '내 부서: ' + unit; h.appendChild(t);
  const c = document.createElement('span'); c.className = 'pk-cnt'; c.textContent = md.mineCount + '명'; h.appendChild(c);
  const more = document.createElement('button');
  more.type = 'button'; more.className = 'pk-more'; more.dataset.act = 'goorg'; more.textContent = '조직도에서 다른 부서';
  more.title = '조직도 탭에서 내 부서부터 보기';
  h.appendChild(more);
  body.appendChild(h);
  if(md.mine.length){
    const g = document.createElement('div'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', '내 부서: ' + unit);
    g.dataset.sec = 'Mine';
    for(const r of md.mine) g.appendChild(pkRowEl(r, null, 'Mine'));
    body.appendChild(g);
  }else if(!md.mineCount){
    body.appendChild(pkNote('내 부서에 다른 사람이 없습니다'));
  }
}
//  G4 — 왼쪽 트리. 펼친 조직(P.open)의 하위만 그린다 · 고른 조직 = aria-selected · 로빙 tabindex(고른 조직 하나만 0).
//  ★ 트리 노드는 <button role="treeitem"> 이다(평평한 목록 + aria-level). ▸/▾ 는 그 안의 표시(data-act="twist" — 누르면 펼침만 바꾼다).
//  ★ P = 조직도 상태 { org, unit, open, myUnit, mode, check, render }. 생략하면 사람 고르기(__pk). 관심 과제 추가 창의 [참여자](CAWP)가
//    같은 트리와 목록을 체크 모드(P.check = { on(id), count(id), units: 고른 사람이 있는 조직 }로 쓴다(docs/PC-WATCH-2.md §7.3).
function pkTreeEl(ix, P){
  P = P || __pk;
  const nav = document.createElement('div');
  nav.className = 'pk-tree'; nav.setAttribute('role', 'tree'); nav.setAttribute('aria-label', '조직도');
  const sel = P.unit, mine = P.myUnit;
  const walk = (names, depth) => {
    for(const n of names){
      const ks = ix.kids.get(n) || [], open = P.open.has(n);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pk-node'; b.setAttribute('role', 'treeitem');
      b.dataset.act = 'unit'; b.dataset.unit = n; b.dataset.where = 'tree';
      b.setAttribute('aria-level', String(depth + 1));
      b.setAttribute('aria-selected', n === sel ? 'true' : 'false');
      if(ks.length) b.setAttribute('aria-expanded', open ? 'true' : 'false');
      b.tabIndex = -1;
      b.style.paddingLeft = (6 + depth * 14) + 'px';
      const tw = document.createElement('span'); tw.className = 'pk-tw'; tw.setAttribute('aria-hidden', 'true');
      if(ks.length){ tw.dataset.act = 'twist'; tw.dataset.unit = n; tw.textContent = open ? '▾' : '▸'; }
      b.appendChild(tw);
      const nm = document.createElement('span'); nm.className = 'pk-nm'; nm.textContent = n; nm.title = n; b.appendChild(nm);
      if(P.check && P.check.units.has(n)){ const d = document.createElement('i'); d.className = 'pk-dotsel'; d.title = '고른 사람 있음'; b.appendChild(d); }   // 체크 모드: 고른 사람이 있는 조직
      if(mine && n === mine){ const s = document.createElement('span'); s.className = 'pk-mine'; s.textContent = '내 소속'; b.appendChild(s); }
      const nc = document.createElement('span'); nc.className = 'pk-nc'; nc.textContent = String(ix.count.get(n) || 0);
      const sr = document.createElement('span'); sr.className = 'sr-only'; sr.textContent = '명'; nc.appendChild(sr);
      b.appendChild(nc);
      nav.appendChild(b);
      if(open && ks.length) walk(ks, depth + 1);
    }
  };
  walk(ix.roots, 0);
  const nodes = [...nav.querySelectorAll('.pk-node')];
  const cur = nodes.find(b => b.dataset.unit === sel) || nodes[0];
  if(cur) cur.tabIndex = 0;
  return nav;
}
//  G5·G6 — 오른쪽(좁으면 유일한) 목록: 경로(조상은 눌러서 이동) · 하위 조직 줄(이름 · N명 · ›) · 구분선 · 직속 사람 행(K4 와 같은 행).
function pkUnitListEl(ix, unit, P){
  P = P || __pk;
  const box = document.createElement('div'); box.className = 'pk-olist';
  const path = pkOrgPath(ix, unit);
  const cr = document.createElement('nav'); cr.className = 'pk-crumb'; cr.setAttribute('aria-label', '조직 경로');
  path.forEach((n, i) => {
    if(i){ const s = document.createElement('span'); s.setAttribute('aria-hidden', 'true'); s.textContent = '›'; cr.appendChild(s); }
    if(i === path.length - 1){ const b = document.createElement('b'); b.setAttribute('aria-current', 'location'); b.textContent = n; cr.appendChild(b); }
    else {
      const b = document.createElement('button'); b.type = 'button';
      b.dataset.act = 'unit'; b.dataset.unit = n; b.dataset.where = 'crumb'; b.textContent = n; b.title = n + '(으)로 올라가기';
      cr.appendChild(b);
    }
  });
  box.appendChild(cr);
  if(P.check){ const all = pkUnitMembers(ix, unit); if(all.length) box.appendChild(pkAllEl(unit, all, P)); }   // 체크 모드: 이 조직 전원(하위 조직 포함)
  const ks = ix.kids.get(unit) || [];
  for(const k of ks){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pk-sub'; b.dataset.act = 'unit'; b.dataset.unit = k; b.dataset.where = 'sub';
    const nm = document.createElement('span'); nm.className = 'pk-nm'; nm.textContent = k; nm.title = k; b.appendChild(nm);
    const nc = document.createElement('span'); nc.className = 'pk-nc'; nc.textContent = (ix.count.get(k) || 0) + '명'; b.appendChild(nc);
    const gt = document.createElement('span'); gt.className = 'pk-gt'; gt.setAttribute('aria-hidden', 'true'); gt.textContent = '›'; b.appendChild(gt);
    box.appendChild(b);
  }
  const ms = ix.direct.get(unit) || [];
  if(ks.length && ms.length){ const sep = document.createElement('div'); sep.className = 'pk-subsep'; sep.setAttribute('role', 'separator'); box.appendChild(sep); }
  if(ms.length){
    const g = document.createElement('div'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', unit + ' 사람');
    g.dataset.sec = 'Unit';
    if(P.check) for(const m of ms) g.appendChild(pkCheckRowEl(m, P, false));   // 체크 모드: 줄마다 체크와 참여 과제 수
    else {
      const favIds = new Set(pkList('Fav').map(x => x.loginId));
      const viewing = (P.mode === 'modal' && __pv) ? String(__pv.loginId) : '';   // K9 — 조직도 목록에서도 「보는 중」 회색(G7)
      const me = pkMe();
      for(const m of ms) g.appendChild(pkRowEl(pkDirRow(m, favIds, viewing, me), null));
    }
    box.appendChild(g);
  }else if(!ks.length){
    box.appendChild(pkNote('이 조직에는 사람이 없습니다'));
  }
  return box;
}
//  G4–G6·G9 — 「조직도」 탭 본문. 넓으면 트리 | 목록 두 칸, 좁으면 목록 한 칸(경로를 따라 한 단계씩).
//  P(생략하면 __pk)와 list(오른쪽 칸을 바꿔 끼울 때, 체크 모드의 이름 찾기 결과)는 [참여자] 팝업이 쓴다.
function pkRenderOrg(body, wide, P, list){
  P = P || __pk;
  if(P.status === 'loading'){ body.appendChild(pkNote('불러오는 중…', true)); return; }
  if(P.status === 'fail' || !P.org){ body.appendChild(P === __pk ? pkFailNote() : pkNote(P.msg || '명부를 불러오지 못했습니다', true)); return; }   // G9 — K3 와 같은 문구·버튼
  const ix = P.org;
  if(!ix.roots.length || !ix.has(P.unit)){ body.appendChild(pkNote('조직 정보가 없습니다')); return; }
  list = list || pkUnitListEl(ix, P.unit, P);
  if(!wide){ body.appendChild(list); return; }
  const g = document.createElement('div'); g.className = 'pk-org2';
  g.appendChild(pkTreeEl(ix, P)); g.appendChild(list);
  body.appendChild(g);
}
//  그 조직과 모든 하위 조직의 사람(명부 순서, 트리 순서). 체크 모드의 "전원"이 쓴다. 순환은 방문 집합이 멈춘다.
function pkUnitMembers(ix, unit){
  const out = [], seen = new Set();
  const walk = (n) => {
    if(seen.has(n)) return; seen.add(n);
    for(const m of (ix.direct.get(n) || [])) out.push(m);
    for(const k of (ix.kids.get(n) || [])) walk(k);
  };
  walk(String(unit));
  return out;
}
//  체크 모드 한 줄: [체크] 이름 직급 (조직) ··· 참여 과제 수(0이면 흐리게). 줄 전체가 체크의 이름표라 어디를 눌러도 체크가 바뀐다.
//  ★ DB 문자열(이름, 직급, 조직)은 textContent 로만 넣는다(pkRowEl 과 같은 규칙).
function pkCheckRowEl(m, P, withOrg){
  const id = String(m.loginId), c = P.check.count(id);
  const row = document.createElement('div'); row.className = 'pk-row';
  const lab = document.createElement('label'); lab.className = 'pk-mpick' + (c ? '' : ' zero');
  lab.title = '참여 과제 ' + c + '개';
  const cb = document.createElement('input'); cb.type = 'checkbox';
  cb.dataset.act = 'pick'; cb.dataset.login = id; cb.checked = P.check.on(id);
  lab.appendChild(cb);
  const t = document.createElement('span'); t.className = 'pk-mtxt';
  const line = document.createElement('span'); line.className = 'pk-line';
  const nm = document.createElement('b'); nm.textContent = String(m.name || id); line.appendChild(nm);
  if(m.title){ const x = document.createElement('span'); x.className = 'git-opt'; x.textContent = ' ' + m.title; x.title = String(m.title); line.appendChild(x); }
  if(id === pkMe()){ const x = document.createElement('span'); x.className = 'pk-tag'; x.textContent = ' (나)'; line.appendChild(x); }
  t.appendChild(line);
  if(withOrg && m.orgUnit){ const o = document.createElement('span'); o.className = 'pk-org'; o.textContent = String(m.orgUnit); o.title = String(m.orgUnit); t.appendChild(o); }
  lab.appendChild(t);
  const n = document.createElement('span'); n.className = 'pk-pn'; n.textContent = String(c); lab.appendChild(n);
  row.appendChild(lab);
  return row;
}
//  체크 모드 목록 머리 "○○ 전원 n명"(그 조직과 하위 조직 전체). 일부만 골랐으면 반쯤(indeterminate).
function pkAllEl(unit, members, P){
  const k = members.filter(x => P.check.on(String(x.loginId))).length;
  const lab = document.createElement('label'); lab.className = 'pk-all';
  const cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.act = 'pickall'; cb.dataset.unit = unit;
  cb.checked = k > 0 && k === members.length; cb.indeterminate = k > 0 && k < members.length;
  lab.appendChild(cb);
  const t = document.createElement('span');
  const b = document.createElement('b'); b.textContent = unit; t.appendChild(b);
  t.appendChild(document.createTextNode(' 전원 '));
  const c = document.createElement('span'); c.className = 'pk-cnt'; c.textContent = members.length + '명'; t.appendChild(c);
  lab.appendChild(t);
  return lab;
}
//  다시 그린 뒤 포커스를 둘 곳(힌트). kind: 'tree'(그 조직 노드 · 없으면 목록) · 'list'(목록 첫 줄) · 'org'(넓으면 트리의 고른 조직, 좁으면 목록) · 'tab'.
function pkFocusTarget(pop, hint){
  const inp = pop.querySelector('.pk-search');
  const tree = pop.querySelector('.pk-tree');
  const node = (u) => tree ? [...tree.querySelectorAll('.pk-node')].find(b => b.dataset.unit === u) || null : null;
  const listFirst = () => pop.querySelector('.pk-olist .pk-sub, .pk-olist .pk-open')
                       || [...pop.querySelectorAll('.pk-crumb button')].pop() || inp;
  if(hint.kind === 'tab') return pop.querySelector('.pk-tab[data-tab="' + (__pk.tab === 'org' ? 'org' : 'people') + '"]') || inp;
  if(hint.kind === 'tree') return node(hint.unit) || listFirst();
  if(hint.kind === 'org') return node(__pk.unit) || listFirst();
  return listFirst();
}
function pkRender(){
  const pop = document.getElementById('peerPicker'); if(!pop || !__pk) return;
  const body = pop.querySelector('.pk-body'), inp = pop.querySelector('.pk-search');
  //  다시 그려도 포커스는 **같은 사람의 같은 버튼**으로 돌려준다. 같은 구역(data-where)이 먼저다(내 부서의 ☆ 를 누르면 ★ 로 바뀐
  //  내 부서 줄에 남는다, FEEDBACK-1118 4). 그 구역에 없으면 그 사람의 첫 단추(최근에서 ☆ 를 누르면 즐겨찾기로 옮겨 간다).
  //  ★ 조직 버튼(트리 · 경로 · 하위 조직)은 data-unit + data-where 로 가린다(같은 조직이 트리와 목록에 둘 다 있다).
  const ae = document.activeElement;
  const keep = (ae && body.contains(ae) && ae.dataset)
    ? { act:ae.dataset.act || '', id:ae.dataset.login || ae.dataset.unit || '', where:ae.dataset.where || '' } : null;
  //  트리 스크롤은 다시 그려도 그 자리(긴 조직도에서 아래 노드를 고르면 맨 위로 튀지 않게). 목록은 같은 조직일 때만 잇는다.
  const ot = pop.querySelector('.pk-tree'), ol = pop.querySelector('.pk-olist');
  const scroll = { tree:ot ? ot.scrollTop : null, list:ol ? ol.scrollTop : null, unit:__pk.unit };
  while(body.firstChild) body.removeChild(body.firstChild);
  const q = inp ? inp.value : '';
  const view = pkView(), wide = pkWantWide();
  pkSyncTabs(pop, view === 'search');
  pop.classList.toggle('pk-wide', wide);
  pop.dataset.view = view === 'org' ? (wide ? 'org-wide' : 'org-narrow') : view;
  pkSize();   // 폭만(조직도 두 칸이면 넓게). 자리(왼쪽, 위, 높이)는 열 때 정한 그대로다(docs/POPUP-PLACEMENT.md)
  if(view === 'org'){
    pkRenderOrg(body, wide);
    const t = pop.querySelector('.pk-tree'), l = pop.querySelector('.pk-olist');
    if(t){
      if(scroll.tree != null) t.scrollTop = scroll.tree;
      //  고른 조직이 트리 창 밖이면 보이게(처음 열 때 · 목록에서 하위 조직을 눌러 트리가 따라갈 때). scrollIntoView 는 쓰지 않는다 —
      //  overflow:hidden 인 본문까지 밀어 버린다.
      const s = t.querySelector('.pk-node[aria-selected="true"]');
      if(s && (s.offsetTop < t.scrollTop || s.offsetTop + s.offsetHeight > t.scrollTop + t.clientHeight)) t.scrollTop = Math.max(0, s.offsetTop - 8);
    }
    if(l && scroll.list != null && scroll.unit === __pk.unit) l.scrollTop = scroll.list;
  }else{
    const md = pkModel({ favs:pkList('Fav'), recents:pkList('Recent'),
      members:(__pk.status === 'ok') ? __pk.members : null, q, me:pkMe(),
      viewing:(__pk.mode === 'modal' && __pv) ? String(__pv.loginId) : '', myUnit:__pk.myUnit });
    if(__pk.status === 'loading') body.appendChild(pkNote('불러오는 중…', true));
    else if(__pk.status === 'fail') body.appendChild(pkFailNote());   // K3 — 실패해도 즐겨찾기·최근은 아래에 그대로 보이고 누를 수 있다
    const fresh = view === 'people' && __pk.status === 'ok' && !md.fav.length && !md.recent.length;
    //  G3 — 처음 쓰는 사람: 맨 위 안내 한 줄 + 그 아래 바로 내 부서(빈 화면 금지).
    //  J8 — 두 문장 · 인용 없음(2026-10-02 사용자 지적: 「최근 본 사|람」처럼 인용 중간에서 끊겨 읽혔다)
    pkSection(body, '★ 즐겨찾기', md.fav, 'Fav');
    pkSection(body, '최근 본 사람', md.recent, 'Recent');
    if(view === 'search'){
      if(__pk.status === 'ok'){
        pkSection(body, '검색 결과', md.results, null);
        if(md.more > 0) body.appendChild(pkNote(md.more + '명 더 있음'));
        if(!md.results.length && !md.fav.length && !md.recent.length) body.appendChild(pkNote('검색 결과가 없습니다'));
      }
    }else if(__pk.status === 'ok'){
      if(__pk.myUnit) pkMineSection(body, md, __pk.myUnit);
    }
  }
  const hint = __pk.focus; __pk.focus = null;
  let target = null;
  if(hint) target = pkFocusTarget(pop, hint);
  else if(keep){
    const same = [...body.querySelectorAll('[data-act]')].filter(el => el.dataset.act === keep.act && (el.dataset.login || el.dataset.unit || '') === keep.id);
    //  조직 버튼(data-unit)은 구역이 꼭 맞아야 한다. 사람 단추(data-login)는 구역이 사라지면(최근 → 즐겨찾기) 첫 자리로.
    target = same.find(el => (el.dataset.where || '') === keep.where) || same.find(el => el.dataset.login) || inp;
  }
  if(target){
    if(target.classList && target.classList.contains('pk-node')){
      for(const b of target.parentElement.querySelectorAll('.pk-node')) b.tabIndex = (b === target) ? 0 : -1;
    }
    try{ target.focus(); }catch(_){}
  }
}
//  G1 — 탭 바꾸기. 검색어가 있으면 지우고 그 탭으로(누른 탭이 지금 탭이어도 — 「흐린 탭을 누르면 검색 결과에서 빠져나온다」).
function pkSetTab(tab){
  if(!__pk || (tab !== 'people' && tab !== 'org')) return;
  const inp = document.getElementById('pkSearch');
  if(inp && inp.value) inp.value = '';
  __pk.tab = tab;
  __pk.focus = { kind:'tab' };
  pkRender();
}
//  G4·G5 — 조직 고르기(트리 · 경로 · 하위 조직 줄 · 「조직도에서 다른 부서 ›」). 고른 조직까지(자신 포함) 펼친다.
function pkSelectUnit(name, focusKind, P){
  P = P || __pk;
  if(!P || !P.org || !P.org.has(name)) return;
  P.unit = String(name);
  for(const a of pkOrgPath(P.org, P.unit)) P.open.add(a);
  P.focus = (focusKind === 'tree') ? { kind:'tree', unit:P.unit } : { kind:focusKind || 'list' };
  (P.render || pkRender)();
}
//  G4 — ▸/▾ 펼침만 바꾼다(고른 조직은 그대로). 포커스는 그 노드에 남는다.
function pkToggleOpen(name, P){
  P = P || __pk;
  if(!P || !P.org || !P.org.has(name)) return;
  const n = String(name);
  if(P.open.has(n)) P.open.delete(n); else P.open.add(n);
  P.focus = { kind:'tree', unit:n };
  (P.render || pkRender)();
}
//  G4·G9 — 명부를 새로 읽은 뒤 조직도의 처음 자리: 고른 조직이 아직 있으면 그대로(다시 시도), 없으면 내 부서(모르면 첫 루트) ·
//    펼침 = 루트 전부 + 그 조직까지의 경로.
function pkOrgInit(){
  const ix = __pk && __pk.org; if(!ix) return;
  if(__pk.unit && ix.has(__pk.unit)) return;
  __pk.unit = __pk.myUnit || ix.roots[0] || '';
  for(const r of ix.roots) __pk.open.add(r);
  for(const a of pkOrgPath(ix, __pk.unit)) __pk.open.add(a);
}
//  명부 — 열 때마다 새로 읽는다(K3 · 「구성원 보기」와 같은 규칙: 캐시 안 함). 같은 명령·같은 인자.
async function pkLoad(){
  if(!__pk) return;
  const my = ++__pkSeq;
  __pk.status = 'loading'; __pk.msg = ''; __pk.members = null; __pk.org = null; __pk.myUnit = '';
  pkRender();
  if(!HOST){ __pk.status = 'fail'; __pk.msg = '명부는 데스크톱 위젯에서만 불러올 수 있습니다'; pkRender(); return; }
  let r = null;
  try{ r = await hostRequest('membersGet', { includeInactive: false }, 12000); }catch(_){ r = null; }
  if(!__pk || my !== __pkSeq) return;   // 그 사이 닫았거나 다시 불렀다 — 늦게 온 회신이 새 화면을 덮지 않게
  if(r && r.ok && r.data && Array.isArray(r.data.members)){
    __pk.status = 'ok'; __pk.members = r.data.members;
    //  G9 — 같은 회신의 units · myUnit 만 쓴다(새 명령 없음). myUnit 이 없거나 트리에 없으면 '' → 내 부서 묶음을 빼고 조직도는 첫 루트.
    __pk.org = pkOrgIndex(r.data.units, r.data.members, pkMe());
    const mu = (r.data.myUnit != null) ? String(r.data.myUnit) : '';
    __pk.myUnit = (mu && __pk.org.has(mu)) ? mu : '';
    pkOrgInit();
  }
  else { __pk.status = 'fail'; __pk.msg = '명부를 불러오지 못했습니다'; }
  pkRender();
}
function pkEnsure(){
  let pop = document.getElementById('peerPicker');
  if(pop) return pop;
  pop = document.createElement('div');
  pop.id = 'peerPicker'; pop.className = 'pk-pop hidden';
  //  K11 — 모달이 아닌 대화상자(aria-modal 없음 · 배경을 막지 않는다).
  pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '다른 사람 일정: 사람 고르기');
  const inp = document.createElement('input');
  inp.type = 'search'; inp.id = 'pkSearch'; inp.className = 'pk-search'; inp.autocomplete = 'off'; inp.spellcheck = false;
  inp.placeholder = '이름, 직급, 조직으로 찾기';
  inp.setAttribute('aria-label', '이름, 직급, 조직으로 사람 찾기');
  //  G1 — [사람 | 조직도] 탭(role=tablist · 로빙 tabindex · ←/→ 로 옮기며 바로 연다). 본문(#pkBody)이 그 탭의 tabpanel 이다.
  const tabs = document.createElement('div');
  tabs.className = 'pk-tabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '사람 고르기 방식');
  for(const [k, id, label] of [['people', 'pkTabPeople', '사람'], ['org', 'pkTabOrg', '조직도']]){
    const t = document.createElement('button');
    t.type = 'button'; t.id = id; t.className = 'pk-tab'; t.setAttribute('role', 'tab');
    t.setAttribute('aria-controls', 'pkBody'); t.setAttribute('aria-selected', k === 'people' ? 'true' : 'false');
    t.tabIndex = k === 'people' ? 0 : -1;
    t.dataset.act = 'tab'; t.dataset.tab = k; t.textContent = label;
    tabs.appendChild(t);
  }
  const body = document.createElement('div'); body.id = 'pkBody'; body.className = 'pk-body';
  body.setAttribute('role', 'tabpanel'); body.setAttribute('aria-labelledby', 'pkTabPeople');
  //  머리줄과 닫기 ×(MONTH-TODO-POPUP-CLOSE §2)
  pop.appendChild(popHeadEl('사람 고르기')); pop.appendChild(inp); pop.appendChild(tabs); pop.appendChild(body);
  inp.addEventListener('input', pkRender);
  pop.addEventListener('click', pkOnClick);
  pop.addEventListener('keydown', pkOnKey);
  //  키보드로 팝오버 밖(입구 버튼 말고)으로 나가면 닫는다 — 열린 채 남은 팝오버가 다음 화면을 가리지 않게.
  pop.addEventListener('focusout', ev => {
    const to = ev.relatedTarget;
    if(__pk && to && !pop.contains(to) && to !== __pk.opener) pkClose(false);
  });
  //  바깥 클릭(K2) — pointerdown 캡처로 본다(click 은 다른 핸들러가 stopPropagation 할 수 있다). 입구 버튼은 그 버튼의 click 이 토글한다.
  document.addEventListener('pointerdown', ev => {
    if(!__pk) return;
    const t = ev.target;
    if(pop.contains(t) || (__pk.opener && __pk.opener.contains && __pk.opener.contains(t))) return;
    pkClose(false);
  }, true);
  //  Esc(K11) — 팝오버만 닫고 입구 버튼으로 포커스를 돌려준다. 캡처 + stopImmediatePropagation:
  //    전역 Esc 는 「맨 위 모달 닫기」라, 안 막으면 열람 창 안의 「사람 바꾸기」에서 Esc 가 열람 창까지 닫는다.
  document.addEventListener('keydown', ev => {
    if(ev.key !== 'Escape' || !__pk) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    pkClose(true);
  }, true);
  //  열람 프레임 안을 누르면 부모 문서에는 pointerdown 이 오지 않는다 — 대신 부모 창이 포커스를 잃는다(→ iframe).
  window.addEventListener('blur', () => { setTimeout(() => {
    const a = document.activeElement;
    if(__pk && a && a.tagName === 'IFRAME') pkClose(false);
  }, 0); });
  //  창 폭이 바뀌면 자리를 다시 잰다 — 조직도 두 칸 ↔ 한 칸 경계(PK_ORG_MIN_W)를 넘었으면 본문도 다시 그린다(G6).
  window.addEventListener('resize', () => {
    if(!__pk) return;
    if(pop.classList.contains('pk-wide') !== pkWantWide()) pkRender();
    pkPlace();
  });
  document.body.appendChild(pop);
  return pop;
}
//  자리 — 툴바: 입구 버튼 아래 · 오른쪽 끝 맞춤(position:fixed · 화면 안으로 당긴다). 열람 창: 제목 줄 아래 · ▾ 버튼 왼쪽 끝 맞춤.
//  ★ 열 때(pkOpen)와 창 크기가 바뀔 때만 부른다(docs/POPUP-PLACEMENT.md). 다시 그릴 때(사람 목록이 오거나 조직도 탭으로 넓어질 때)는
//    pkSize 가 폭만 바꾼다. 왼쪽 끝은 열 때 자리에 그대로 두고 오른쪽으로 넓힌다(화면 끝에 닿을 때만 왼쪽으로 당긴다).
//    예전에는 다시 그릴 때마다 오른쪽 끝 맞춤으로 다시 붙여 조직도 탭을 누르면 왼쪽 끝이 튀었다(FEEDBACK-1126 F5).
function pkPlace(){
  const pop = document.getElementById('peerPicker'); if(!pop || !__pk) return;
  const vw = window.innerWidth || document.documentElement.clientWidth || 0, vh = window.innerHeight || 0;
  const w0 = 360;   // 열 때의 기준 폭(사람 탭). 넓은 조직도는 이 왼쪽 끝에서 오른쪽으로 넓어진다
  if(__pk.mode === 'modal'){
    const head = pop.parentElement, sw = document.getElementById('pvSwitch');
    const hw = head ? head.clientWidth : 0;
    __pk.pl = { left: sw ? sw.offsetLeft : 8, top: '', lim: hw || (w0 + 16) };
    pop.style.top = '';
    pop.style.maxHeight = Math.max(220, Math.min(560, vh - 120)) + 'px';
  } else {
    const a = __pk.opener;
    const r = (a && a.getBoundingClientRect) ? a.getBoundingClientRect() : { right:0, bottom:0 };
    const top = Math.round(r.bottom + 6);
    __pk.pl = { left: r.right - Math.min(w0, Math.max(200, vw - 16)), top, lim: vw };
    pop.style.top = top + 'px';
    pop.style.maxHeight = Math.max(200, vh - top - 8) + 'px';
  }
  pkSize();
}
//  폭, G4·G7: 조직도 두 칸(.pk-wide)이면 PK_ORG_W 까지 넓힌다. 그래도 쓸 수 있는 폭(화면, 열람 창 머리 − 16) 안으로 당긴다.
//    왼쪽 끝은 열 때 정한 자리(__pk.pl.left)다. 넓어져 오른쪽 경계를 넘을 때만 왼쪽으로 당긴다.
function pkSize(){
  const pop = document.getElementById('peerPicker'); if(!pop || !__pk || !__pk.pl) return;
  const want = pop.classList.contains('pk-wide') ? PK_ORG_W : 360, lim = __pk.pl.lim;
  const pw = __pk.mode === 'modal' ? (lim ? Math.min(want, Math.max(200, lim - 16)) : 360) : Math.min(want, Math.max(200, lim - 16));
  pop.style.width = pw + 'px';
  pop.style.left = Math.round(Math.max(8, Math.min(__pk.pl.left, lim - pw - 8))) + 'px';
}
//  열기 — mode 'top'(툴바 · 접기 메뉴) | 'modal'(열람 창 「▾ 사람 바꾸기」). 같은 입구를 다시 누르면 닫힌다(토글).
function pkOpen(mode, opener){
  if(PEER || !opener) return;                  // K1 — 열람 창 안에서는 열지 않는다
  if(__pk){ const same = __pk.opener === opener; pkClose(true); if(same) return; }
  const pop = pkEnsure();
  const host = (mode === 'modal') ? document.querySelector('#peerWin .modal-head') : document.body;   // 'modal' = 열람 창 머리줄 아래
  if(!host) return;
  host.appendChild(pop);
  //  ★ 팝오버는 평소 body 의 자식이라, 열람 창이 열릴 때 _updateInert 가 inert + aria-hidden 을 붙인다. 모달 머리로 옮겨도
  //    그 속성이 따라와 검색 칸이 포커스를 못 받고 보조기술에도 숨는다(2026-10-02 실 위젯 실측 — jsdom 은 inert 를 안 따른다).
  if(mode === 'modal'){ pop.removeAttribute('inert'); pop.removeAttribute('aria-hidden'); }
  pop.classList.toggle('pk-in', mode === 'modal');
  pop.classList.remove('pk-wide');
  //  G1 — 열 때마다 「사람」 탭부터(저장 안 함 · 예측 가능). 조직도 상태(고른 조직 · 펼침)도 새로 시작한다.
  __pk = { mode, opener, status:'loading', msg:'', members:null, tab:'people', org:null, myUnit:'', unit:'', open:new Set(), focus:null };
  const inp = pop.querySelector('.pk-search'); inp.value = '';
  pop.classList.remove('hidden');
  opener.setAttribute('aria-expanded', 'true');
  pkPlace();
  pkRender();
  try{ inp.focus(); }catch(_){}                // K2 — 열리면 검색 칸에 포커스
  pkLoad();
}
//  닫기 — focusBack 이면 입구 버튼으로 포커스를 돌려준다(Esc · 토글). 바깥 클릭은 사람이 누른 자리를 존중한다(돌려주지 않는다).
//  ★ 닫으면 팝오버를 body 로 되돌려 둔다 — 열람 창 머리에 숨은 채 남으면, 그 창을 다음에 열 때 모달의 「첫 입력에 포커스」가
//    보이지 않는 검색 칸을 집는다(_onModalOpened).
function pkClose(focusBack){
  const k = __pk; __pk = null; __pkSeq++;
  const pop = document.getElementById('peerPicker');
  if(pop){ pop.classList.add('hidden'); if(pop.parentElement !== document.body){ document.body.appendChild(pop); _updateInert(); } }   // body 로 돌아오면 모달 상태에 맞춰 inert 를 다시 매긴다
  if(k && k.opener){
    k.opener.setAttribute('aria-expanded', 'false');
    if(focusBack){ try{ k.opener.focus(); }catch(_){} }
  }
}
//  고르기(K5 · K9) — 툴바면 팝오버를 닫고 지금의 열람 창을 연다. 열람 창 안이면 **창을 닫지 않고** 그 자리에서 사람만 바꾼다
//    (보던 달은 pvFrameView → meta.view 로 잇고, 보기 방식·밀도·겹은 저장값이라 새 프레임이 그대로 읽는다).
function pkPick(id, name){
  if(!__pk || !id || id === pkMe()) return;
  if(__pk.mode === 'modal'){
    if(__pv && String(__pv.loginId) === id) return;   // 「보는 중」 — 누를 수 없음
    const carry = pvFrameView();
    pkClose(false);
    openPeerSchedule(id, name, { carry });
    const sw = document.getElementById('pvSwitch'); if(sw) try{ sw.focus(); }catch(_){}
    return;
  }
  //  ★ 포커스를 입구 버튼에 먼저 돌려놓고 연다 — 열람 창이 닫히면 모달 스택이 「연 요소」로 포커스를 돌려준다.
  pkClose(true);
  openPeerSchedule(id, name);
}
function pkOnClick(ev){
  if(__pk && ev.target && ev.target.closest && ev.target.closest('[data-popx]')){ pkClose(true); return; }
  const b = (ev.target && ev.target.closest) ? ev.target.closest('[data-act]') : null;
  if(!b || !__pk) return;
  const act = b.dataset.act, id = b.dataset.login || '', nm = b.dataset.name || '';
  if(act === 'open'){
    if(b.getAttribute('aria-disabled') === 'true') return;   // K4 — 회색 행은 무반응(권한 판정은 어차피 호스트가 한다)
    pkPick(id, nm);
  }else if(act === 'star'){
    pkToggleFav(id, nm);
  }else if(act === 'forget'){
    pkForget(b.dataset.kind, id);
    const s = document.getElementById('pkSearch'); if(s) try{ s.focus(); }catch(_){}
  }else if(act === 'clear-recent'){
    pkForget('Recent', '');
    const s = document.getElementById('pkSearch'); if(s) try{ s.focus(); }catch(_){}
  }else if(act === 'retry'){
    const s = document.getElementById('pkSearch'); if(s) try{ s.focus(); }catch(_){}
    pkLoad();
  }else if(act === 'tab'){
    pkSetTab(b.dataset.tab);                                  // G1
  }else if(act === 'goorg'){
    //  G2 — 「조직도에서 다른 부서 ›」 = 조직도 탭 + 내 부서 선택(펼침 = 그 경로). 포커스는 넓으면 트리의 내 부서, 좁으면 목록 첫 줄.
    __pk.tab = 'org';
    if(__pk.myUnit) pkSelectUnit(__pk.myUnit, 'org'); else { __pk.focus = { kind:'org' }; pkRender(); }
  }else if(act === 'unit'){
    pkSelectUnit(b.dataset.unit, b.dataset.where === 'tree' ? 'tree' : 'list');   // G4 트리 · G5 경로/하위 조직 줄
  }else if(act === 'twist'){
    pkToggleOpen(b.dataset.unit);                             // G4 — ▸/▾ 는 펼침만
  }
}
//  G8 — 트리 키보드(WAI-ARIA tree 관례): ↓/↑ 이동 · → 펼치기(펼쳐져 있으면 첫 하위로) · ← 접기(접혀 있으면 부모로) ·
//    Home/End · Enter/Space 고르기. 이동만 할 때는 다시 그리지 않고 로빙 tabindex 만 옮긴다. 맨 위에서 ↑ 는 검색 칸으로(K11 과 같은 출구).
//    반환 true = 처리했다.
function pkTreeKey(ev, node, inp, P){
  P = P || __pk;
  const k = ev.key;
  if(!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', ' '].includes(k)) return false;
  ev.preventDefault(); ev.stopPropagation();
  const ix = P.org; if(!ix) return true;
  const nodes = [...node.parentElement.querySelectorAll('.pk-node')], i = nodes.indexOf(node);
  const n = node.dataset.unit, ks = ix.kids.get(n) || [], open = P.open.has(n);
  const move = (el) => { if(!el) return; for(const b of nodes) b.tabIndex = (b === el) ? 0 : -1; try{ el.focus(); }catch(_){} };
  if(k === 'ArrowDown') move(nodes[i + 1]);
  else if(k === 'ArrowUp'){ if(i > 0) move(nodes[i - 1]); else try{ inp.focus(); }catch(_){} }
  else if(k === 'Home') move(nodes[0]);
  else if(k === 'End') move(nodes[nodes.length - 1]);
  else if(k === 'ArrowRight'){ if(ks.length && !open) pkToggleOpen(n, P); else if(ks.length) move(nodes[i + 1]); }
  else if(k === 'ArrowLeft'){
    if(ks.length && open) pkToggleOpen(n, P);
    else { const p = ix.parent.get(n); if(p) move(nodes.find(b => b.dataset.unit === p)); }
  }
  else pkSelectUnit(n, 'tree', P);                            // Enter / Space
  return true;
}
//  K11 — 검색 칸에서 ↓/↑ 로 행(여는 버튼)을 오가고 끝에서는 검색 칸으로 돌아온다 · 검색 칸 Enter = 첫 「열 수 있는」 행.
//    행 버튼의 Enter/Space 는 버튼 기본 동작(click)이다. Esc 는 위 캡처 핸들러가 맡는다.
function pkOnKey(ev){
  if(!__pk) return;
  const pop = ev.currentTarget, inp = pop.querySelector('.pk-search');
  const ae = document.activeElement;
  //  G8 — 탭: ←/→(·Home/End) 로 옮기며 바로 연다(탭이 둘이라 어느 쪽이든 다른 탭으로).
  if(ae && ae.getAttribute && ae.getAttribute('role') === 'tab' && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)){
    ev.preventDefault(); ev.stopPropagation();
    const to = ev.key === 'Home' ? 'people' : ev.key === 'End' ? 'org' : (ae.dataset.tab === 'org' ? 'people' : 'org');
    pkSetTab(to);
    return;
  }
  if(ae && ae.classList && ae.classList.contains('pk-node') && pkTreeKey(ev, ae, inp)) return;
  //  K11 · G8 — ↓/↑ 줄 이동은 **지금 보이는 본문**의 줄이다: 사람 탭·검색 = 여는 버튼 · 조직도 = 목록 칸의 하위 조직 줄 + 여는 버튼.
  //    조직도 두 칸이면 검색 칸(·탭)의 ↓ 는 트리의 고른 조직으로 간다(트리는 위 pkTreeKey 가 맡는다 · Tab 으로 목록 칸).
  const orgView = /^org/.test(pop.dataset.view || '');
  const items = orgView ? [...pop.querySelectorAll('.pk-olist .pk-sub, .pk-olist .pk-open')] : [...pop.querySelectorAll('.pk-body .pk-open')];
  if(ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){
    ev.preventDefault(); ev.stopPropagation();
    const down = ev.key === 'ArrowDown';
    const fromTop = ae === inp || (ae && ae.getAttribute && ae.getAttribute('role') === 'tab');
    if(fromTop && down && pop.dataset.view === 'org-wide'){
      const t = pop.querySelector('.pk-tree .pk-node[aria-selected="true"]') || pop.querySelector('.pk-tree .pk-node[tabindex="0"]');
      if(t){
        for(const b of t.parentElement.querySelectorAll('.pk-node')) b.tabIndex = (b === t) ? 0 : -1;
        try{ t.focus(); }catch(_){}
        return;
      }
    }
    if(!items.length) return;
    let at = items.indexOf(ae);
    if(at < 0 && !fromTop){ const row = ae && ae.closest ? ae.closest('.pk-row') : null; at = row ? items.indexOf(row.querySelector('.pk-open')) : -1; }
    let next;
    if(at < 0 && !fromTop && ae && ae.closest && ae.closest('.pk-crumb')) next = down ? items[0] : inp;   // 경로 줄은 목록 위에 있다
    else if(fromTop || at < 0) next = down ? items[0] : items[items.length - 1];
    else { const j = at + (down ? 1 : -1); next = (j < 0 || j >= items.length) ? inp : items[j]; }
    try{ next.focus(); }catch(_){}
    return;
  }
  if(ev.key === 'Enter' && ae === inp){
    ev.preventDefault(); ev.stopPropagation();
    const first = items.find(b => b.classList.contains('pk-open') && b.getAttribute('aria-disabled') !== 'true');   // 사람 행만(하위 조직 줄 아님)
    if(first) first.click();
    return;
  }
  //  ←/→·Home 등 달력 단축키가 팝오버 아래의 내 달력을 움직이지 않게(Tab 트랩·Esc 캡처는 그대로 둔다).
  if(ev.key !== 'Tab' && ev.key !== 'Escape') ev.stopPropagation();
}
//  같은 머리줄을 DOM 으로(HTML 주입 없이 만드는 팝업용, 사람 고르기)
function popHeadEl(title){
  const h = document.createElement('div'); h.className = 'pop-head';
  const b = document.createElement('b'); b.textContent = title;
  const r = document.createElement('span'); r.className = 'pop-head-r';
  const x = document.createElement('button'); x.type = 'button'; x.className = 'x pop-x'; x.dataset.popx = '';
  x.setAttribute('aria-label', '닫기'); x.title = '닫기'; x.textContent = '×';
  r.appendChild(x); h.appendChild(b); h.appendChild(r);
  return h;
}
//  bindMain 에서 뗀 열람 창 몫(docs/WEB-SPLIT.md 3.C, 손 풀이 H-B1, H-B3). core 의 bind() 가 bindMain 다음에 부른다.
//  K9·K10(docs/PEER-PICKER.md): 열람 창의 사람 바꾸기(▾), 즐겨찾기(☆/★). 메인 몫(👥, ⋯ 접기)은 bindMain 에 남았다(⋯ 메뉴를 닫는 지역 함수 closeMore 를 쓴다).
function bindPeer(){
  if(!PEER){
    const sw = $('#pvSwitch'), fv = $('#pvFav');
    if(sw) sw.addEventListener('click', () => pkOpen('modal', sw));
    if(fv) fv.addEventListener('click', () => { if(__pv) pkToggleFav(__pv.loginId, __pv.name); });
  }
}