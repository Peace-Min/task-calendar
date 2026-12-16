'use strict';
//  web/base.js: 메인 창, 근태 창, 열람 창, 열람 프레임 중 둘 이상이 쓰는 스크립트(docs/WEB-SPLIT.md 단계 C, D). core.js 다음에 읽는다. 관리 창은 읽지 않는다.
//  여기 코드는 이 파일을 읽는 모든 창이 함께 읽는 파일의 이름만 바로 부른다. 그 밖의 이름은 typeof 가드로 부른다(tests/web-split.test.mjs (7)).

function openMemoLink(url){
  if(!/^https?:\/\//i.test(url || '')) return;
  if(!HOST){ try{ window.open(url, '_blank', 'noopener'); }catch(_){} return; }
  //  열람 프레임은 호스트에 직접 보낼 수 없다(hpost 가 막는다). 같은 출처인 바깥 열람 창이 대신 보낸다.
  if(PEER){ try{ window.parent.__openUrl(url); }catch(_){} return; }
  //  hostRequest 로 보낸다. 열람 창 호스트는 pw: 번호 없는 명령을 거절한다(준비 알림만 예외).
  hostRequest('openUrl', {url}, 5000);
}
//  잡기 단계에서 받는다. 할 일 메모의 누르면 고치기, 카드 열기 같은 바깥 클릭 처리가 같이 돌지 않게 여기서 멈춘다.
document.addEventListener('click', ev => {
  const a = ev.target && ev.target.closest && ev.target.closest('a.memo-link');
  if(!a) return;
  ev.preventDefault(); ev.stopPropagation();
  openMemoLink(a.dataset.url);
}, true);
const parseYmd = s => { const [y,m,dd] = s.split('-').map(Number); return new Date(y, m-1, dd); };
const todayYmd = () => ymd(new Date());

/* ---------- 기간·반복 날짜 계산 (전부 로컬, TZ 없음) ---------- */
const addDays = (s, n) => { const d = parseYmd(s); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate()+n)); };
const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
const CAL_ORD = ['첫째','둘째','셋째','넷째','다섯째','여섯째'];
const calDow = ds => parseYmd(ds).getDay();
//  달력 한 주 { sun, sat }
function calRowWeek(ds){ const sun = addDays(ds, -calDow(ds)); return { sun, sat: addDays(sun, 6) }; }
//  주간 보기 범위 { mon, sun }
function calViewWeek(ds){ const mon = addDays(ds, -((calDow(ds) + 6) % 7)); return { mon, sun: addDays(mon, 6) }; }
//  회사 보고 기간 { mon, sat }: 그 날이 든 달력 한 주의 월~토. 주간보고 DB 의 period_start 는 mon.
function calReportPeriod(ds){ const sun = calRowWeek(ds).sun; return { mon: addDays(sun, 1), sat: addDays(sun, 6) }; }
//  월 격자(m 은 0부터) { from, to, weeks }: 1일이 든 주의 일요일부터 말일이 든 주의 토요일까지
function calMonthGrid(y, m){
  const first = new Date(y, m, 1), last = new Date(y, m + 1, 0), lead = first.getDay();
  const from = addDays(ymd(first), -lead), weeks = Math.ceil((lead + last.getDate()) / 7);
  return { from, to: addDays(from, weeks * 7 - 1), weeks };
}
//  주 제목 "m월 n째주": 보고 있는 달(vy, vm) + 일요일 시작 줄 번호(1일이 든 줄이 첫째). 달을 안 주면 그 주 월요일이 든 달.
function calWeekTitle(ds, vy, vm){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(ds || '')) return '';
  if(vy == null){ const d = parseYmd(calReportPeriod(ds).mon); vy = d.getFullYear(); vm = d.getMonth(); }
  const r = Math.round(diffDays(calMonthGrid(vy, vm).from, calRowWeek(ds).sun) / 7);
  return (vm + 1) + '월 ' + (CAL_ORD[r] || (r + 1) + '째') + '주';
}
//  글자 색 갈래: 일요일과 공휴일 'sun', 토요일 'sat', 그 밖에 ''
function calTone(ds){ const w = calDow(ds); return (w === 0 || holidayOn(ds)) ? 'sun' : w === 6 ? 'sat' : ''; }
//  칸 클래스. base = 화면의 칸 클래스('cell', 'at-day', 'pc-day'), o = { m: 보고 있는 달(0부터), today, sel }. 공용 칸 디자인 클래스 cal-c 를 늘 앞에 붙인다(CSS 는 .cal-c 블록 하나).
//  o.m 이 있으면 다른 달 칸은 dim, 주말 틴트는 wknd-sun, wknd-sat.
//  오늘 표시를 받는 칸을 더하면 DAY_CELLS 도 고친다(자정에 표시만 옮기는 dayMark 의 대상 목록).
function calCellCls(ds, base, o){
  o = o || {};
  const w = calDow(ds);
  return 'cal-c ' + base + (o.m != null && parseYmd(ds).getMonth() !== o.m ? ' dim' : '') + (ds === o.today ? ' today' : '') + (ds === o.sel ? ' sel' : '')
    + (w === 0 ? ' wknd-sun' : w === 6 ? ' wknd-sat' : '');
}
//  날짜 숫자 클래스: 'num' + 일요일, 공휴일은 sun, 토요일은 sat
function calNumCls(ds){ const t = calTone(ds); return 'num' + (t ? ' ' + t : ''); }
//  칸의 읽어 주는 이름 "11월 2일 월요일, 공휴일, 오늘"
function calAria(ds, today){ const d = parseYmd(ds), hol = holidayOn(ds); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + CAL_DOW[d.getDay()] + '요일' + (hol ? ', ' + hol : '') + (ds === today ? ', 오늘' : ''); }
/* ---------- /공용 달력 ---------- */

function validColor(hex){ return /^#[0-9a-fA-F]{6}$/.test(hex||'') ? hex : '#8a93a6'; } // style 주입 방지

/* ---------- 공휴일 ----------
   두 개의 표로 나눈다. 음력 명절(설날·추석·부처님오신날)은 해마다 양력 날짜가 달라져
   MM-DD 키로 접을 수 없다 — 한 키에 여러 해의 서로 다른 날짜가 충돌한다. 그래서
   · HOLIDAYS_FIXED  : 매년 같은 양력 날짜(한 번만 씀, 연도 무한 적용)
   · HOLIDAYS_DATED  : YYYY-MM-DD 키 — 음력 명절·대체공휴일·임시공휴일(연도별)
   조회는 holidayOn(ds) 하나로 통일하고, 연도별 표가 고정 표보다 우선한다
   (같은 날 대체공휴일 지정/명칭 정정이 코드 분기 없이 덮어쓰기로 끝나도록). */
const HOLIDAYS_FIXED = {'01-01':'신정','03-01':'삼일절','05-05':'어린이날','06-06':'현충일',
                        '08-15':'광복절','10-03':'개천절','10-09':'한글날','12-25':'성탄절'};
/* 연도별 표 — 근태(연차/휴일) 판단에 쓰이므로 틀린 날짜가 없는 날짜보다 위험하다.
   음력 환산은 확정 공표본이 아니므로 릴리스 전 관공서 공고와 대조할 것.
   대체공휴일 규칙(참고): 대상=삼일절·어린이날·부처님오신날·광복절·개천절·한글날·성탄절·설날/추석 연휴.
   신정·현충일은 대체 대상 아님. 토요일 대체는 어린이날과 설날/추석 연휴만 해당. */
const HOLIDAYS_DATED = {
  // 2026
  '2026-02-16':'설날 연휴', '2026-02-17':'설날', '2026-02-18':'설날 연휴',
  '2026-03-02':'삼일절 대체공휴일',          // 3/1 일요일
  '2026-05-24':'부처님오신날', '2026-05-25':'부처님오신날 대체공휴일',   // 5/24 일요일
  '2026-09-24':'추석 연휴', '2026-09-25':'추석', '2026-09-26':'추석 연휴',
  '2026-09-28':'추석 대체공휴일',            // 연휴가 토요일과 겹침
  // 2027
  '2027-02-05':'설날 연휴', '2027-02-06':'설날', '2027-02-07':'설날 연휴',
  '2027-02-08':'설날 대체공휴일',            // 연휴가 토·일과 겹침
  '2027-05-13':'부처님오신날',
  '2027-08-16':'광복절 대체공휴일',          // 8/15 일요일
  '2027-09-14':'추석 연휴', '2027-09-15':'추석', '2027-09-16':'추석 연휴',
  '2027-10-04':'개천절 대체공휴일',          // 10/3 일요일
  // 2028
  '2028-01-25':'설날 연휴', '2028-01-26':'설날', '2028-01-27':'설날 연휴',
  '2028-05-02':'부처님오신날',
  '2028-10-02':'추석 연휴', '2028-10-03':'추석', '2028-10-04':'추석 연휴',
  '2028-10-05':'추석 대체공휴일',            // 추석 당일이 개천절과 겹침
  // 2029
  '2029-02-12':'설날 연휴', '2029-02-13':'설날', '2029-02-14':'설날 연휴',
  '2029-05-07':'어린이날 대체공휴일',        // 5/5 토요일
  '2029-05-20':'부처님오신날', '2029-05-21':'부처님오신날 대체공휴일',   // 5/20 일요일
  '2029-09-21':'추석 연휴', '2029-09-22':'추석', '2029-09-23':'추석 연휴',
  '2029-09-24':'추석 대체공휴일',            // 연휴가 토·일과 겹침
  // 2030
  '2030-02-02':'설날 연휴', '2030-02-03':'설날', '2030-02-04':'설날 연휴',
  '2030-02-05':'설날 대체공휴일',            // 연휴가 토·일과 겹침
  '2030-05-06':'어린이날 대체공휴일',        // 5/5 일요일
  '2030-05-09':'부처님오신날',
  '2030-09-11':'추석 연휴', '2030-09-12':'추석', '2030-09-13':'추석 연휴',
};
// ds='YYYY-MM-DD' → 공휴일명 | undefined. 연도별(음력·대체) 우선, 없으면 매년 고정 양력.
function holidayOn(ds){
  if(typeof ds !== 'string' || ds.length < 10) return undefined;
  return HOLIDAYS_DATED[ds] || HOLIDAYS_FIXED[ds.slice(5, 10)];
}
//  원인 종류별 문구(§3 표). unregistered·종류 없음(옛 호스트)은 호스트가 준 문구를 그대로 쓴다.
const CONN_KIND_TEXT = {
  network: '서버에 연결할 수 없습니다(꺼져 있거나 네트워크 문제)',
  auth:    'DB 접근이 거부되었습니다. 위젯 설정(DB 이름·계정)과 서버 권한을 확인하세요(관리자)',
  schema:  'DB 구조가 이 버전과 맞지 않습니다',
  unknown: '서버 오류입니다. 잠시 뒤 다시 시도합니다',
};
//  vgRecover 의 메인 화면 몫(열람 창, 근태 창, 메인 창). 관리 창은 위에서 끝난다.
function vgRecoverMain(){
  //  열람 창: 보던 사람을 다시 연다(보던 달을 잇는다).
  if(PEERWIN){ if(__pv && __pv.loginId != null) openPeerSchedule(__pv.loginId, __pv.name, { carry: pvFrameView() }); return; }
  //  근태 창: 보던 날짜의 불러오기 출처를 메인 창에 다시 청한다(왼쪽 글은 건드리지 않는다).
  if(ATTENDWIN){ atWinRefresh(); return; }
  if(!HOST || PEER) return;
  connSyncUi();
  //  로그인 게이트를 걷고 카드를 띄웠다면 로그인부터 다시 한다. 로그인이 성공하면 connAfterLogin 이 다시 읽는다.
  if(__vgLoginPending){ const p = __vgLoginPending; __vgLoginPending = null; showLoginGate(p.showForm, p.statusText); return; }
  vgReload();
}

/* ---------- 보기 묶음(docs/PERSONAL-PANEL.md §2.3, docs/FILTER-MULTI.md, docs/NAV-LAYOUT-C.md) ----------
   날짜 줄(header.topbar .nav)의 [월간 | 주간] 오른쪽에 ⚲ 보기 단추 하나. 누르면 단추 아래에 "달력에 보일 것" 팝업이 뜬다.
   위에서부터 머리(달력에 보일 것, [처음대로]), 기록 종류(한 줄 고르기 [전체 | 일정 | 할 일]), 과제(검색, 전체 선택/해제, 다중 선택 목록, FILTER-MULTI 그대로).
   고른 과제 칩은 없다(단추 요약이 상태를 말한다. 예: 할 일만, 과제 2, 일정만, 과제 3).
   ★ 단추 자리는 한 번 만들고 내용만 바꾼다. 팝업이 열린 채 무언가를 켜고 끄면 renderAll 이 여기를 다시 부르는데,
     묶음을 통째로 갈아 끼우면 팝업과 포커스가 날아가 깜빡인다. 팝업도 만든 채로 두고 체크 상태와 목록 속만 바꾼다. */
const FB_CARET = '<svg class="fb-caret" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
const FB_CHECK = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.8 5.2 4 7.4 8.4 2.8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
function filterMarkQ(s, q){
  s = String(s); if(!q) return esc(s);
  const i = s.toLowerCase().indexOf(q);
  return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length));
}
/* ── 공용 고르기 목록(docs/FILTER-MULTI.md, docs/PC-WATCH-2.md §4, §7.3) ──────────────────────────────
   보기 팝업의 과제 목록 부분(찾기 칸, [전체 선택] [전체 해제], .fb-opts 다중 선택 목록, 키보드와 aria)을 "목록 출처"(src)를 받는 함수로 뺐다.
   S = 열린 팝업 상태 { pop, q, lb, items, act, actId, src }. 지금은 개인 보기 팝업(FB, 출처 FB_SRC)이 쓴다.
   관심 과제 추가 창의 [참여자]는 겉(fbHeadMarkup 의 찾기 칸과 [전체 선택] [전체 해제], fbPopEdgeKey 의 Esc 와 Tab)만 같이 쓰고
   속은 다른 사람 일정 보기의 조직도(pkTreeEl, pkUnitListEl)를 체크 모드로 쓴다(caWhoOpen).
   src = { idp: 항목 id 머리, rows(q): 그릴 줄, none(): 빈 목록 글, canAll(), canNone(), toggle(id), setAll(on), apply() }.
   줄 = { kind:'opt', id, name, n, dot(색, 없으면 점 없음), tip, on } | { kind:'head', g, n }(묶음 머리, 고를 수 없는 줄).
   ★ 개인 보기 팝업의 마크업, 클래스, id, aria, 키보드는 이 함수로 옮기기 전과 같다(시험 filter-multi, personal-panel). */
//  겉: 찾기 칸과 [전체 선택] [전체 해제]. id = 찾기 칸이 가리키는 목록(aria-controls)
//  팝업 머리줄과 닫기 ×(docs/MONTH-TODO-POPUP-CLOSE.md §2). 왼쪽 제목, 오른쪽 동작(right, 마크업)과 ×. cls = 더할 클래스(개인 보기 팝업은 vp-head).
//  × 는 data-popx 로 각 팝업의 닫기 함수가 받는다. 고른 상태 그대로 닫기만 하고 포커스는 연 단추로 돌아간다.
function popXHtml(){ return '<button type="button" class="x pop-x" data-popx aria-label="닫기" title="닫기">×</button>'; }
function popHeadHtml(title, right, cls){
  return `<div class="pop-head${cls ? ' ' + cls : ''}"><b>${esc(title)}</b><span class="pop-head-r">${right || ''}${popXHtml()}</span></div>`;
}
function fbHeadMarkup(id, ph){
  return `<div class="fb-ph"><input class="fb-q" type="text" role="searchbox" autocomplete="off" placeholder="${ph}" aria-label="${ph}" aria-controls="${id}"></div>`
    + `<div class="fb-acts"><button type="button" class="fb-lk" data-act="all">전체 선택</button><button type="button" class="fb-lk" data-act="none">전체 해제</button></div>`;
}
//  cols2 = 줄마다 일정, 할 일 두 칸(개인 보기 팝업). 목록 위에 칸 머리를 한 번만 둔다(목록 상자 밖이라 listbox 자식이 아니다)
function fbListMarkup(id, ph, label, cols2){
  return fbHeadMarkup(id, ph)
    + (cols2 ? '<div class="fb-colh" aria-hidden="true"><span>일정</span><span>할 일</span></div>' : '')
    + `<div class="fb-opts" role="listbox" tabindex="0" id="${id}" aria-label="${label}" aria-multiselectable="true"></div>`;
}
//  목록 다시 채우기. initial 이 아니면 스크롤과 활성 항목(id 로)을 그대로 둔다(켜고 끌 때 흔들리지 않게)
//  칸 머리(.fb-colh)는 목록 상자 밖이라 목록에 스크롤 막대가 생기면 숫자 칸과 막대 폭만큼 어긋난다. 막대 폭을 오른쪽 여백에 더한다.
//    목록을 채운 뒤와 목록 높이를 정한 뒤(filterPopPlace) 두 번 부른다(높이가 정해져야 막대가 생긴다).
function fbColhSync(S){
  const lb = S && S.lb, ch = lb && lb.previousElementSibling;
  if(ch && ch.classList.contains('fb-colh')) ch.style.paddingRight = (10 + Math.max(0, lb.offsetWidth - lb.clientWidth)) + 'px';
}
function fbFill(S, initial){
  if(!S.pop) return;
  const src = S.src, q = S.q.value.trim().toLowerCase(), rows = src.rows(q);
  let i = 0;
  const h = rows.map(r => {
    if(r.kind === 'head') return catGroupHeadHtml(r.g, r.n, 'fb-cgrp');   // .fb-opt 가 아니라 화살표, 전체 선택, 누름 대상에서 빠진다
    //  r.n == null = 개수 열 없음(근태 보고 설정의 고정 과제 팝업). 흐리게(zero)도 하지 않는다
    return `<div class="fb-opt${r.n == null || r.n ? '' : ' zero'}" role="option" id="${src.idp}${i++}" data-id="${esc(r.id)}" aria-selected="${r.on}" title="${esc(r.tip)}">`
      + `<span class="fb-ind" aria-hidden="true">${FB_CHECK}</span>` + (r.dot != null ? `<span class="dot" style="background:${validColor(r.dot)}"></span>` : '')
      //  표시 이름(구조 26)이 있으면 통상명칭 대신 그 글자다(projName)
      + `<span class="nm">${filterMarkQ(projName(r.name, r.ident), q)}</span>`
      + (r.ev != null ? `<span class="n2${r.ev ? '' : ' c0'}">${r.ev}</span><span class="n2${r.td ? '' : ' c0'}">${r.td}</span>` : r.n != null ? `<span class="n">${r.n}</span>` : '') + '</div>';
  }).join('');
  const st = S.lb.scrollTop;
  S.lb.innerHTML = rows.some(r => r.kind === 'opt') ? h : `<div class="fb-none">${src.none(q)}</div>`;
  if(!initial) S.lb.scrollTop = st;
  fbColhSync(S);
  S.items = [...S.lb.querySelectorAll('.fb-opt')];
  let a = -1;
  if(!initial && S.actId) a = S.items.findIndex(o => o.dataset.id === S.actId);
  if(a < 0 && initial) a = S.items.findIndex(o => o.getAttribute('aria-selected') === 'true');
  if(a < 0 && S.items.length) a = 0;
  fbSetAct(S, a, initial);
  S.pop.querySelector('[data-act="all"]').disabled = !src.canAll();
  S.pop.querySelector('[data-act="none"]').disabled = !src.canNone();
}
function fbSetAct(S, i, scroll){
  S.act = i;
  S.items.forEach((o, j) => o.classList.toggle('act', j === i));
  const o = S.items[i];
  if(o){ S.actId = o.dataset.id; S.lb.setAttribute('aria-activedescendant', o.id); if(scroll !== false) o.scrollIntoView({ block: 'nearest' }); }
  else { S.actId = null; S.lb.removeAttribute('aria-activedescendant'); }
}
function fbPick(S, o){
  if(!o || !o.dataset.id) return;
  S.actId = o.dataset.id;
  S.src.toggle(o.dataset.id);
  S.src.apply();
}
//  팝업 안 누름(목록 부분): [전체 선택] [전체 해제], 항목. 처리했으면 true
function fbListClick(S, t){
  const lk = t.closest('.fb-lk');
  if(lk && !lk.disabled && (lk.dataset.act === 'all' || lk.dataset.act === 'none')){
    S.src.setAll(lk.dataset.act === 'all');
    S.src.apply(); S.lb.focus({ preventScroll: true });   // 누른 단추가 꺼질 수 있으니 포커스는 목록으로
    return true;
  }
  const o = t.closest('.fb-opt');
  if(o){
    fbSetAct(S, S.items.indexOf(o), false);
    fbPick(S, o);
    if(S.lb) S.lb.focus({ preventScroll: true });
    return true;
  }
  return false;
}
function fbListHover(S, ev){
  if(!S.pop) return; const o = ev.target.closest('.fb-opt'); if(!o) return;
  const i = S.items.indexOf(o); if(i >= 0 && i !== S.act) fbSetAct(S, i, false);
}
function fbListInput(S){
  S.actId = null; fbFill(S, false); S.lb.scrollTop = 0; fbSetAct(S, S.items.length ? 0 : -1, false);
}
//  팝업 가장자리 키: Esc 닫기, 첫 칸 Shift+Tab 이나 마지막 칸 Tab 이면 닫고 단추로(안에서는 평소 순서). 처리했으면(Tab 은 늘) true
function fbPopEdgeKey(S, ev, close){
  const t = ev.target, done = () => { ev.preventDefault(); ev.stopPropagation(); };
  if(ev.key === 'Escape'){ done(); close(true); return true; }
  if(ev.key === 'Tab'){
    const fs = [...S.pop.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex="0"]')], i = fs.indexOf(t);
    const leaving = i >= 0 && (ev.shiftKey ? i === 0 : i === fs.length - 1);
    if(leaving){ done(); close(true); }
    return true;
  }
  return false;
}
//  팝업 안의 키: 가장자리(Esc, Tab), 찾기 칸과 목록. 처리한 키는 전역 단축키(Esc 로 창 닫기, Home/End 오늘로, 화살표 이동)로 번지지 않게 막는다
function fbPopKey(S, ev, close){
  const done = () => { ev.preventDefault(); ev.stopPropagation(); };
  if(fbPopEdgeKey(S, ev, close)) return;
  if(fbListKey(S, ev, done)) return;
  ev.stopPropagation();
}
//  찾기 칸과 목록의 키(done = 막고 멈추기). 처리했으면 true
function fbListKey(S, ev, done){
  const t = ev.target;
  if(t === S.q){
    if(ev.key === 'ArrowDown'){ done(); S.lb.focus({ preventScroll: true }); fbSetAct(S, Math.max(0, S.act), true); return true; }
    if(ev.key === 'Enter'){ done(); fbPick(S, S.items[S.act]); return true; }
    ev.stopPropagation();   // 검색칸 글자 입력이 전역 단축키로 가지 않게
    return true;
  }
  if(t === S.lb){
    const n = S.items.length;
    if(ev.key === 'ArrowDown'){ done(); fbSetAct(S, Math.min(n - 1, S.act + 1)); return true; }
    if(ev.key === 'ArrowUp'){ done(); if(S.act <= 0) S.q.focus(); else fbSetAct(S, S.act - 1); return true; }
    if(ev.key === 'Home'){ done(); fbSetAct(S, n ? 0 : -1); return true; }
    if(ev.key === 'End'){ done(); fbSetAct(S, n - 1); return true; }
    if(ev.key === 'PageDown' || ev.key === 'PageUp'){ done(); if(n) fbSetAct(S, Math.max(0, Math.min(n - 1, S.act + (ev.key === 'PageDown' ? 8 : -8)))); return true; }
    if(ev.key === 'Enter' || ev.key === ' '){ done(); fbPick(S, S.items[S.act]); return true; }
    if(ev.key.length === 1 && !ev.ctrlKey && !ev.altKey && !ev.metaKey){ ev.stopPropagation(); S.q.focus(); return true; }   // 글자를 치면 검색칸으로
  }
  return false;
}
//  closeOverlay 의 메인 화면 몫(닫기 뒤처리).
function closeOverlayMain(ov){
  if(ov.id === 'gvModal' || ov.id === 'gvAskModal') gvAfterClose(ov.id);   // 보기 창은 재생을 멈추고 늦은 회신을 버린다. 묻는 창의 ×, Esc 는 [나중에] 와 같다
  //  ★ 여기에 「구성원 편집」·편집 폼의 뒤처리가 있었다(폼 표 비우기 · 기다리던 푸시 끄기 · R2-W1/R6-W2).
  //    둘 다 사라졌다(2026-09-14): 쓰기가 왕복이 되면서 회신은 보낸 클로저에게만 가고, 갱신 명부는
  //    그 회신에 실려 온다 — 닫힌 화면이 남길 '빚'이 없다. 게다가 왕복 중에는 dataset.busy 가 닫기를 막는다.
  if(ov.id === 'userModal'){ try{ if(LV.open) lvClose(false); }catch(_){} }   // 휴가 계산기 팝오버는 사용자 정보 창에 붙어 있다. 창과 함께 닫는다
}
//  묶음 머리 줄(A'): 공식 과제 n(옅은 파랑), 일반 과제 n(표 머리 회색), 기본 n(바탕 없이 위 굵은 선). 비는 묶음은 머리도 없다.
const CAT_GROUP_HEAD = [['off', '공식 과제'], ['own', '일반 과제'], ['def', '기본']];
function catGroupHeadHtml(g, n, cls){
  const [k] = CAT_GROUP_HEAD[g];
  return `<div class="${cls || 'cat-grp'} ${k}" role="presentation">${catGroupHeadInner(g, n)}</div>`;
}
const catGroupHeadInner = (g, n) => `${CAT_GROUP_HEAD[g][1]} <span class="cat-grp-n">${n}</span>`;   // 머리 글자(내 과제 표의 묶음 머리와 고르기 목록이 같이 쓴다)
//  고르기 목록(보기 팝업, 근태 추가 목록)에 머리를 끼운다(docs/CATEGORY-LIST-GROUPS.md). items = 지금 보이는 줄(찾기로 거른 뒤)이라
//  비는 묶음은 머리도 없고 개수는 보이는 줄 수다. gOf = 묶음 번호(0~3). 번호가 없는 줄이 하나라도 있으면(옛 payload) 머리 없이 둔다.
//  돌려주는 값 = [{ head: { g, n } } | { item }] (g 는 머리 번호 0~2, 휴가와 기타는 한 머리).
function catGroupWithHeads(items, gOf){
  const gs = items.map(x => { const g = gOf(x); return Number.isInteger(g) && g >= 0 && g <= 3 ? Math.min(2, g) : -1; });
  if(gs.includes(-1)) return items.map(item => ({ item }));
  const out = [];
  for(let i = 0; i < items.length; i++){
    if(i === 0 || gs[i - 1] !== gs[i]){ let n = 0; while(i + n < items.length && gs[i + n] === gs[i]) n++; out.push({ head: { g: gs[i], n } }); }
    out.push({ item: items[i] });
  }
  return out;
}
//  근태 달력(메인 창). rows = 날짜 → 보고 행. from, to 는 rows 를 읽은 범위(그 밖의 날짜는 캐시에 없다는 뜻).
//    screen = 'month' 달력이나 주간 목록 | 'edit' 일간 보고 화면 | 'wedit' 주간 편집 화면(브라우저). kind = 탭 머리 [일간][주간]('' = 아직 읽지 않음, 일간으로 본다).
const ATT = { anchor: '', screen: 'month', kind: '', rows: new Map(), from: '', to: '', loading: false, err: '', gen: 0 };
//  상단바 제목 글자(근태 일간, 월별 주간보고): 그 달
function atRangeLabel(){ const R = pcMonthRange(ATT.anchor || todayYmd()); return R.y + '년 ' + (R.m + 1) + '월'; }
//  월간 범위: 그 달 1일이 든 주의 일요일부터 마지막 날이 든 주의 토요일까지.
function pcMonthRange(anchor){
  const d = parseYmd(anchor), y = d.getFullYear(), m = d.getMonth();
  return Object.assign(calMonthGrid(y, m), { y, m });
}
//  숫자 글자: 1, 0.5, 12.5
function lvFmt(n){ const v = Number(n) || 0; return String(Math.round(v * 100) / 100); }