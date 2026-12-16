'use strict';
//  web/attend.js: 근태 보고 화면(메인 창과 근태 창이 읽는다, docs/WEB-SPLIT.md 단계 C). 근태 창에서만 쓰는 것도 여기 둔다. core.js, base.js 다음에 읽는다(메인은 cal.js 다음).
//  여기 코드는 이 파일을 읽는 모든 창이 함께 읽는 파일의 이름만 바로 부른다. 그 밖의 이름은 typeof 가드로 부른다(tests/web-split.test.mjs (7)).

/* ---------- Platform 어댑터 (능력 포트) ----------
   환경별 '어떻게'는 어댑터 객체가 책임지고, 기능 코드는 환경을 모른 채
   caps(능력 유무)만 묻고 report.*(실행)를 위임한다. 환경 판별은 아래 한 줄뿐.
   새 환경(예: 서버)은 어댑터 추가로 흡수 — 기능 코드 무수정(OCP).
   ※ 이번엔 report 포트만. save 등 기존 if(HOST)는 점진 이전(docs/DECISIONS.md). */
const WidgetPlatform = {
  caps: { reportAuto: true },   // 위젯: .NET 호스트가 netcus 자동 전송 수행
  report: {
    // 위젯 경로는 기존 hpost 인자 구성과 바이트 단위로 동일해야 함(회귀 금지)
    submitDaily(p){ hpost({ cmd: 'netcusSubmit', y: p.date.y, m: p.date.m, d: p.date.d, status: p.fields.status, overtime: p.fields.overtime, content: p.fields.content, dryRun: p.dryRun, hours: p.hours || [], memo: typeof p.memo === 'string' ? p.memo : '' }); },   // hours, memo: 보고 기록용(§5.9, 구조 22) — 전송 자체에는 안 쓰인다
    //  resultwork(회의내용, 결정 13)는 근태 탭 주간 편집만 싣는다. 없으면 호스트가 인트라넷의 회의내용을 건드리지 않는다(보고서 창의 옛 전송).
    submitWeekly(p){ hpost(Object.assign({ cmd: 'netcusWeekSubmit', sdate: p.fields.sdate, edate: p.fields.edate, subject: p.fields.subject, content: p.fields.content, endwork: p.fields.endwork, planwork: p.fields.planwork },
                                         typeof p.fields.resultwork === 'string' ? { resultwork: p.fields.resultwork } : {},
                                         Array.isArray(p.hours) ? { hours: p.hours } : {},
                                         typeof p.fields.notendwork === 'string' ? { notendwork: p.fields.notendwork } : {})); },   // hours: 과제투입시간 구조(결정 14), 근태 주간만. notendwork: 미처리사항(구조 24), 과제별 입력만
  },
};
const BrowserPlatform = {
  caps: { reportAuto: false },  // 브라우저: 호스트 없음 → netcus 자동 전송 불가(SOP). 자동 작성은 same-origin 배포 시점에.
  report: {
    // 지금은 netcus 창만 열고 직접 입력/위젯 이관을 안내. 자동 작성 방식 확정 시 이 어댑터만 교체.
    submitDaily(){ netcusManualGuide(); },
    submitWeekly(){ netcusManualGuide(); },
  },
};
const Platform = HOST ? WidgetPlatform : BrowserPlatform;  // 환경 판별은 이 한 줄뿐
// 회의실은 사람마다 두지 않는다(2026-10-21 회의실 공용화, docs/SHARED-ROOMS.md). 옛 DEFAULT_ROOMS, normRooms 와
//   state.rooms 는 없앴다. 회사 공용 목록은 loadCodes 회신(__applyCodes 의 세 번째 목록)이 sharedRooms 에 싣는다.
// 근태/초과시간 — 회사 일간보고(netcus) 전송용. 코드값은 사이트 select와 동일(그대로 전송).
const ATTEND_STATUS = [
  {v:'1',label:'정근'},{v:'2',label:'야근'},{v:'3',label:'특근'},{v:'4',label:'외근'},
  {v:'5',label:'출장'},{v:'6',label:'휴가'},{v:'12',label:'반차'},{v:'7',label:'조퇴'},
  {v:'9',label:'지각'},{v:'10',label:'지각+야근'},{v:'11',label:'병가'},
];
const ATTEND_STATUS_SET = new Set(ATTEND_STATUS.map(s => s.v));
// 일간 보고 근태 선택 상자에서만 숨기는 값(조퇴, 지각, 지각+야근, 병가. FEEDBACK-1118 항목 10). 코드 체계와 검증(ATTEND_STATUS_SET)은 그대로이고,
//   그날 보낸 값이 숨긴 값이면 그날만 선택지에 넣는다(atFillSelects).
const ATTEND_STATUS_HIDDEN = new Set(['7', '9', '10', '11']);
// 긴 이름(D14): 두 줄(.cat-nm 의 line-clamp)에 들어가면 그대로, 넘치면 앞부분 … 끝 8자. 연도, 차수처럼 끝에서 갈리는 이름을 가르려고 끝을 남긴다.
//   원래 이름은 data-full 에, 전체는 title 에 있다. 내 과제 목록과 추가 창 표가 같은 함수를 쓴다.
//   ★ 크기를 재지 못하면(숨은 창, jsdom) 원래 이름 그대로 둔다. 창이 보이고 폭이 바뀌면 catFitWatch 가 다시 맞춘다.
const CAT_NAME_TAIL = 8;
const catEllipsize = (full, k) => full.slice(0, k).trimEnd() + '…' + full.slice(-CAT_NAME_TAIL);
function catFitName(el){
  const full = String(el.dataset.full || '');
  el.textContent = full;
  if(!el.clientHeight || el.scrollHeight <= el.clientHeight + 1 || full.length <= CAT_NAME_TAIL + 1) return;
  let lo = 0, hi = full.length - CAT_NAME_TAIL - 1, best = 0;
  while(lo <= hi){   // 이분 탐색: 앞부분을 몇 자까지 남겨도 두 줄에 드는가
    const k = (lo + hi) >> 1;
    el.textContent = catEllipsize(full, k);
    if(el.scrollHeight <= el.clientHeight + 1){ best = k; lo = k + 1; } else hi = k - 1;
  }
  el.textContent = catEllipsize(full, best);
}
function catFitNames(root){ if(root) root.querySelectorAll('.cat-nm[data-full]').forEach(catFitName); }
// 회사 일간보고(netcus) — 호스트 콜백
//  전송 모드(미제출 테스트 / 실제 제출)는 없앴다 — 회사 전송은 늘 실제 제출이다(UI-CLARITY U3 · 2026-10-01).
//  예전에 저장된 모드 값은 읽지 않는다(남아 있어도 아무 데도 쓰이지 않는다).
// (netcus 자격증명 표시·저장 콜백은 제거됐다 — 자격의 출처가 로그인 하나가 되면서 설정창에 표시할 상태가 없다.)
//  ATTENDANCE-PLAN §3.2: 호스트는 진행과 결과 알림을 메인 창과 근태 창 둘 다에 보낸다. 각 창은 자기가 보낸 요청일 때만 반응한다.
//    근태 보고가 보낸 것이면(atOwnsSend, awOwnsSend) 그쪽이 받는다. 취합 화면은 회사로 보내지 않으므로 자기 것이 아니면 아무것도 하지 않는다.
window.__netcusProgress = function(msg){
  if(atOnNetcusProgress(msg)) return;
  if(awOnNetcusProgress(msg)) return;   // 근태 주간보고가 보낸 것
};
//  extra = { kind:'gate', gate:{...} } — 버전 관문이 막아 회사 사이트에 접속하지 않았다(VERSION-GATE §2.4). 토스트 없이 차단 카드로 간다.
window.__netcusResult = function(ok, msg, extra){
  if(atOnNetcusResult(ok, msg, extra)) return;   // 근태 보고가 보낸 것(이 창에서)
  if(awOnNetcusResult(ok, msg, extra)) return;   // 근태 주간보고가 보낸 것(결정 13). 위와 같은 규칙
  if(ATTENDWIN) return;
  clearTimeout(Netcus.watchdog);
  if(!ok && !!extra && extra.kind === 'gate') vgFromReply(extra);   // 버전 관문이 막아 회사 사이트에 접속하지 않았다(VERSION-GATE §2.4)
};
function reportMetaDetails(meta){
  return Array.isArray(meta && meta.details) ? meta.details.filter(Boolean) : [];
}
const RPT_TAB_UNITS = 4;                 // 고친 글의 줄 앞 탭 하나 = 들여쓰기 단위 4개
// 고친 글 → 나가는 본문. 줄 앞 공백(스페이스, U+00A0)과 탭만 들여쓰기 단위로 바꾸고 줄 안쪽 공백은 그대로 둔다(§3.2).
//   앞뒤 빈 줄과 끝 공백은 걷는다: 과제 사이 빈 줄(\n\n)이 겹치거나 머리 줄 바로 아래가 비면 보고서 꼴이 흐트러진다.
function reportEditedBodyOut(text, unit){
  const t = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/^(?:[ \t\u00A0]*\n)+/, '').replace(/\s+$/, '');
  if(!t) return '';
  return t.split('\n').map(l => {
    if(/^[ \t\u00A0]*$/.test(l)) return '';   // 공백뿐인 가운데 줄은 빈 줄로(&nbsp; 만 있는 줄을 보내지 않는다)
    const lead = /^[ \t\u00A0]*/.exec(l)[0];
    let p = ''; for(const ch of lead) p += (ch === '\t') ? unit.repeat(RPT_TAB_UNITS) : unit;
    return p + l.slice(lead.length);
  }).join('\n');
}

/* ---------- 근태 편집 창(일간 #atEdBody, 주간 #awBody)의 오른쪽 패널 폭 끌개 ----------
 *  폭은 --atpw 하나(기본 360px)를 두 화면이 함께 쓴다. 저장은 localStorage tc_attPanelW.
 *  한계는 비율: 패널은 280px 이상, 몸통의 60% 이하(왼쪽 편집 칸이 40% 이상 남는다). 창 크기가 바뀌면 다시 묶는다(저장값은 그대로).
 *  끄는 동안은 CSS 변수만 바꾸고(rAF), 놓을 때 저장한다. 접힌 일간 패널과 좁은 쌓기 배치에서는 끌개가 숨는다(CSS). */
const AT_PW_KEY = 'tc_attPanelW', AT_PW_DEF = 360, AT_PW_MIN = 280, AT_PW_RATIO = 0.6;
function setupAttSplit(){
  const splits = [].slice.call(document.querySelectorAll('.at-split'));
  if(!splits.length) return;
  const root = document.documentElement;
  let want = AT_PW_DEF;
  try{ const sv = parseInt(localStorage.getItem(AT_PW_KEY), 10); if(sv >= AT_PW_MIN && sv <= 4000) want = sv; }catch(_){}
  const bodyOf = sp => sp.parentElement;
  const bounds = () => {
    const sp = splits.find(x => { const b = bodyOf(x); return b && b.offsetWidth > 0 && getComputedStyle(x).display !== 'none'; });
    const w = sp ? bodyOf(sp).getBoundingClientRect().width : 0;
    return { min: AT_PW_MIN, max: w ? Math.max(AT_PW_MIN, Math.floor(w * AT_PW_RATIO)) : 4000 };
  };
  const clamp = v => { const b = bounds(); return Math.round(Math.max(b.min, Math.min(v, b.max))); };
  const apply = v => {   // 보이는 폭 = 바라는 폭을 한계 안으로 묶은 값. aria 도 함께 고친다
    const b = bounds(), cur = Math.round(Math.max(b.min, Math.min(v, b.max)));
    root.style.setProperty('--atpw', cur + 'px');
    for(const sp of splits){
      sp.setAttribute('aria-valuenow', String(cur)); sp.setAttribute('aria-valuemin', String(b.min));
      sp.setAttribute('aria-valuemax', String(b.max === 4000 ? Math.max(b.min, cur) : b.max)); sp.setAttribute('aria-valuetext', cur + '픽셀');
    }
    return cur;
  };
  const save = v => { try{ localStorage.setItem(AT_PW_KEY, String(v)); }catch(_){} };
  const commit = v => { want = clamp(v); const cur = apply(want); save(cur); return cur; };
  apply(want);
  window.addEventListener('resize', () => apply(want));
  for(const sp of splits){
    const body = bodyOf(sp);
    let active = false, raf = 0, nextW = 0;
    sp.addEventListener('pointerdown', e => {
      if(e.button !== 0) return;
      active = true; try{ sp.setPointerCapture(e.pointerId); }catch(_){}
      sp.classList.add('dragging'); e.preventDefault(); apply(want);
    });
    sp.addEventListener('pointermove', e => {
      if(!active) return;
      const r = body.getBoundingClientRect();
      nextW = r.right - e.clientX - 3;   // 끌개 가운데가 패널의 가장자리
      if(raf) return;
      raf = requestAnimationFrame(() => { raf = 0; want = clamp(nextW); apply(want); });
    });
    const end = e => {
      if(!active) return; active = false; sp.classList.remove('dragging');
      try{ sp.releasePointerCapture(e.pointerId); }catch(_){}
      if(raf){ try{ cancelAnimationFrame(raf); }catch(_){} raf = 0; want = clamp(nextW); }
      save(apply(want));
    };
    sp.addEventListener('pointerup', end);
    sp.addEventListener('pointercancel', end);
    sp.addEventListener('dblclick', () => commit(AT_PW_DEF));
    sp.addEventListener('focus', () => apply(want));
    sp.addEventListener('keydown', ev => {   // ← 는 패널을 넓히고 → 는 좁힌다(메인 끌개와 같은 방향). Shift 는 큰 걸음
      const STEP = ev.shiftKey ? 96 : 24;
      let w;
      if(ev.key === 'ArrowLeft') w = apply(want) + STEP;
      else if(ev.key === 'ArrowRight') w = apply(want) - STEP;
      else return;
      ev.preventDefault(); ev.stopPropagation();
      commit(w);
    });
  }
}

/* ===== 근태 탭과 근태 보고 화면(docs/ATTENDANCE-PLAN.md, 2026-10-29 결정 9 보완, 10, 11) =====
 *  ★ 근태 달력(탭 화면, #atMonth)은 이 앱으로 보낸 보고(DB cal_report_daily)만 보인다. 회사 사이트에서 직접 쓴 보고는 여기 없다.
 *    그래서 빨간 "미보고" 표시는 하지 않는다(앱을 막 쓰기 시작한 사람에게 거짓 경고가 된다, §2.2).
 *  ★ 보고 화면(#atEd)은 하나다. 위젯은 따로 뜬 근태 창(?win=attend)이 담고, 브라우저는 근태 탭 안에서 달력과 자리를 바꾼다(결정 11).
 *    어느 쪽이든 내용은 메인 창이 만든 payload(§3.3) 하나로 그린다: 근태 창은 내 달력 데이터를 읽지 않는다.
 *  ★ 왼쪽은 과제 블록이다(결정 12, 결정 10 의 한 칸 글을 바꿨다). 블록 머리의 과제명은 내 캘린더 과제(payload.projects)에서만 고르고 이 화면에서는 고칠 수 없다.
 *    시간은 숫자 칸, 내용은 블록마다 자유 글이다. 회사로는 `[과제명] : 시간` 과 내용을 조립해 보낸다(atCompose). 기계가 읽을 것(과제명, 시간)만 칸으로 받는다.
 *    오른쪽 가져오기 패널은 체크한 과제를 [← 불러오기]로 왼쪽 블록에 바로 채울 뿐이고(묻지 않고 바꾼다), 그 뒤로는 왼쪽에서 고친다.
 *  ★ 가져오기: 아무 날짜나 골라 그날의 캘린더 기록이나 이 앱으로 보낸 이전 보고(reportDailyList, 위젯만)를 가져온다. 인트라넷 불러오기는 없앴다(결정 12).
 *    근태 창은 내 달력이 없으므로 다른 날짜의 캘린더 기록은 메인 창에 청한다(attendSourceReq, 호스트가 메인 창 __attendSourceFor 로 넘기고
 *    메인 창이 attendSourcePush 로 돌려준 것을 호스트가 근태 창 __attendSource 로 넘긴다).
 *  ★ 보고한 날(payload.saved)도 바로 쓰기 화면으로 연다(보낸 글을 블록으로 되살린다). 보내기가 성공하면 창을 닫지 않고 보낸 그대로를 새 처음 상태로 둔다.
 *  ★ 작성 중인 글은 이 PC(localStorage)에 임시 저장한다(결정 9 보완). 잃어도 되는 임시본이고 아무것도 자동으로 보내지 않는다.
 *    회사 보고와 DB 저장이 둘 다 성공하면(호스트의 성공 회신) 지운다. 읽기와 쓰기는 attDraft* 함수만 거친다(나중에 서버 저장으로 바꿀 때 여기만).
 *  ★ 열람 창(PEER)은 localStorage 를 부모 창과 같이 쓴다. 그래서 임시 저장을 읽지도 쓰지도 않는다(보고서 초안과 같은 규칙). */
const AT_DRAFT_PREFIX = 'tc_attDraft:';   // 키 = tc_attDraft:<who>:<YYYY-MM-DD>. who 는 보고서 초안과 같은 규칙(rptDraftWho)
const AT_DRAFT_KEEP_DAYS = 14;            // 보고 화면을 열 때 마지막 저장(savedAt)이 이보다 오래된 임시 저장은 지운다
const AT_DRAFT_DEBOUNCE_MS = 1000;        // 입력은 1초 모아서 쓴다. 날짜 이동, 닫기, 보내기 직전에는 바로 쓴다
const AT_SRC_WAIT_MS = 15000;             // 다른 날짜의 캘린더 기록을 메인 창에 청하고 기다리는 시간(넘으면 못 가져왔다고 보인다)
const AT_SEND_WATCHDOG_MS = 100000;       // 회신 없이 끝난 전송(호스트 이상)에서 잠금을 푸는 시간(보고서 창의 워치독과 같다)
const AT_FLASH_MS = 600;                  // 추가되었거나 정렬로 자리가 바뀐 블록의 반짝임
const AT_FAIL_MSG = '처리를 완료하지 못했습니다. 다시 시도해 주세요.';   // 결정 9 의 공통 안내(호스트가 문구를 주지 않았을 때)
//  보고 화면 상태. p = payload(§3.3), base = 처음 상태 { blocks, status, overtime }(고쳤는지 판단의 기준). 보고한 날도 바로 쓰기 화면으로 연다.
//    memo = 맨 위 자유 메모(과제와 상관없는 글, 시간 없음), blocks = 왼쪽 과제 블록(결정 12), showErr = 보내기를 막은 뒤(빨간 블록을 보인다).
//    오른쪽 패널은 늘 가져오기다(일간 미리보기 탭은 없앴다, FEEDBACK-1118 항목 9).
//    가져오기: src = 'cal' 개인 일정 | 'prev' 이전 보고(이 앱으로 보낸 그날 보고), srcDate = 가져올 날짜(처음은 보는 날짜).
//    srcAuto = 날짜를 아직 손대지 않음: 그동안 출처를 바꾸면 처음 값으로 맞춘다(개인 일정은 보는 날짜, 이전 보고는 그 전날, F26). 날짜를 고르면 창을 다시 열 때까지 그대로.
//    cal = 다른 날짜의 캘린더 기록(보는 날짜는 p.source 를 쓴다), prev = 읽은 그날 보고(content null = 그날 보고 없음). 둘 다 날짜 하나만 기억한다.
const ATE = { p: null, date: '', base: null, memo: '', blocks: [], showErr: false, intra: false, src: 'cal', srcDate: '', srcAuto: true,
  opt: { event: true, todo: true, skip: true, desc: true },
  checked: new Set(), cal: { date: '', source: null, loading: false, err: '', wd: null },
  prev: { date: '', content: null, loading: false, err: '', gen: 0 },
  sending: false, armed: false, timer: null, wd: null, savedAt: '', navPending: '', closeSent: false, initWait: null };
const __attDraftMem = new Map();          // 저장소가 막혔거나 가득 찼을 때만 쓰는 메모리본(앱이 켜져 있는 동안은 남는다)

//  꼴(YYYY-MM-DD)과 실제로 있는 날짜(2월 29일은 윤년만, 4, 6, 9, 11월은 30일까지)를 함께 본다.
const atIsYmd = d => { if(!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return false; const [y, m, dd] = d.split('-').map(Number), t = new Date(y, m - 1, dd); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === dd; };
function atOt(v){ const n = parseInt(v, 10); return (n >= 0 && n <= 11) ? n : 0; }
//  보고한 글을 다시 열 때: 보낼 때 줄 앞 공백을 &nbsp; 로 바꿨으니 공백으로 되돌린다(§2.5).
//    회사 근태관리에서 읽은 글(textarea 값)은 &nbsp; 가 U+00A0 으로 올 수 있어 그것도 보통 공백으로 바꾼다.
function atDecode(content){ return String(content == null ? '' : content).replace(/&nbsp;/gi, ' ').replace(/ /g, ' ').replace(/\r\n?/g, '\n'); }
function atDateLabel(date){ const d = parseYmd(date); return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + CAL_DOW[d.getDay()] + ')'; }
//  머리 날짜(#atEdDate): 글은 atDateLabel 과 같고 달과 날 숫자만 두 자리 고정 폭 칸(.dp-num). 2일과 10일에서 › 와 상태 글자가 움직이지 않게(docs/UI-SHIFT-FIX-1202.md 3번)
function atDateLabelHtml(date){ const d = parseYmd(date); return d.getFullYear() + '년 <span class="dp-num">' + (d.getMonth() + 1) + '</span>월 <span class="dp-num">' + d.getDate() + '</span>일 (' + CAL_DOW[d.getDay()] + ')'; }
function atHHMM(iso){ const d = iso ? new Date(iso) : null; return (d && !isNaN(d)) ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
//  보낸 시각(보기 화면): 'YYYY-MM-DD HH:MM'(이 PC 시각). 모르면 빈 값.
function atSentLabel(iso){ const d = iso ? new Date(iso) : null; return (d && !isNaN(d)) ? ymd(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) : ''; }
//  보고 행 하나(호스트 reportDailyList). detail 로 읽은 행은 memo 와 lines 도 있다(구조 22):
//    memo = null 이면 옛 보고(content 를 해석한다), 문자열이면 새 보고이고 lines 가 그날 블록이다(0개일 수 있다). 날짜 단위 판정이다.
//    detail 이 아닌 행(근태 달력)에는 memo 키가 없다. 그런 행으로는 블록을 되살리지 않는다(atSavedParts 가 content 를 해석한다).
function atRowNorm(x){
  if(!x || typeof x !== 'object' || !atIsYmd(String(x.date || '').slice(0, 10))) return null;
  const st = String(x.status == null ? '' : x.status);
  const o = { date: String(x.date).slice(0, 10), status: ATTEND_STATUS_SET.has(st) ? st : null, overtime: atOt(x.overtime),
           content: String(x.content == null ? '' : x.content), sentAt: String(x.sentAt || '') };
  if('memo' in x){ o.memo = typeof x.memo === 'string' ? x.memo : null; o.lines = o.memo == null ? [] : atLinesNorm(x.lines); }
  return o;
}
//  보고 줄(cal_report_hours) [{catUid, projectUid, name, hours, body}] 을 고쳐 읽는다.
function atLinesNorm(a){
  return (Array.isArray(a) ? a : []).filter(l => l && typeof l === 'object').map(l => {
    const h = Number(l.hours);
    return { catUid: (typeof l.catUid === 'string' && l.catUid) ? l.catUid : null, name: String(l.name == null ? '' : l.name),
             hours: isFinite(h) && h >= 0 ? h : 0, body: typeof l.body === 'string' ? l.body : '' };
  });
}

/* ── 과제 블록(결정 12) ──
 *  블록 = { name, catId, hours, text, raw }. name 은 내 캘린더 과제명('' = 과제 미정, 머리에 과제 고르기 칸이 뜬다). 한 과제에 블록 하나다.
 *  catId = 그 과제의 id(cal_category.uid, 구조 22). 보고 줄(cal_report_hours.cat_uid)에 그대로 실려 주간 불러오기와 공식 과제 이관의 열쇠가 된다.
 *    과제 고르기, 캘린더 가져오기, 과제 추가는 고른 과제의 id 를 싣는다. id 가 없는 블록(옛 임시 저장, 옛 보고, 글 해석)은 내 과제 가운데
 *    이름이 글자까지 같은 과제가 하나뿐일 때만 그 id, 둘 이상이거나 없으면 과제 미정이다(atBlocksKnown). 열린 채 과제 이름이 바뀌면 id 로 따라간다.
 *  raw = 미정 블록이 된 원래 머리 줄(캘린더에 없는 이름). 과제를 고르면 그 줄이 내용 첫 줄일 때 지운다.
 *  ★ 글에서 과제 머리를 읽는 것은 되살릴 때(이전 보고, 보고한 날, 옛 임시 저장)뿐이고, 줄이 정확히 `[이름] : 숫자` 이고 이름이 캘린더 과제명일 때만 머리로 본다.
 *    `[일정]`, `◈ 과제`, `[과제] 5` 처럼 사람마다 다르게 쓴 줄은 추측하지 않고 내용으로 둔다(결정 12 의 까닭). */
const AT_EXACT_HEAD_RE = /^\[(.+)\] : (\d+(?:\.\d+)?)[ \t]*$/;
const AT_BARE_HEAD_RE = /^\[(.+)\][ \t]*$/;   // 시간 없는 머리. 이름이 캘린더 과제명일 때만 머리로 본다
function atHoursOk(h){ return typeof h === 'number' && isFinite(h) && h >= 0 && h <= 24; }
//  시간 표기: 정수는 정수(6), 소수는 그대로(2.5).
function atHoursText(h){ return String(Math.round(Number(h) * 100) / 100); }
//  내용 정리: 앞의 빈 줄과 끝 공백만 뺀다(첫 줄의 들여쓰기는 둔다).
function atBodyNorm(t){ return String(t == null ? '' : t).replace(/\r\n?/g, '\n').replace(/^(?:[ \t ]*\n)+/, '').replace(/\s+$/, ''); }
function atBlockNorm(b){
  const o = b && typeof b === 'object' ? b : {}, h = Number(o.hours);
  return { name: typeof o.name === 'string' ? o.name : '', catId: (typeof o.catId === 'string' && o.catId) ? o.catId : null,
           hours: isFinite(h) ? h : 0, text: typeof o.text === 'string' ? o.text : '', raw: typeof o.raw === 'string' ? o.raw : '' };
}
//  빈 블록: 0시간이고 내용이 빈칸뿐(FEEDBACK-1118 항목 12). 회사 글(atComposeParts)과 보고 기록 줄(atHoursPayload)에서 똑같이 빠지고,
//    과제 미정이어도 보내기를 막지 않는다(atSubmitBlocked). 시간이 범위 밖이면 빈 블록이 아니다(막는다). 휴가, 기타도 예외 없다.
function atBlockBlank(b){ return !!b && atHoursOk(b.hours) && Math.round(b.hours * 100) / 100 === 0 && !atBodyNorm(b.text).trim(); }
//  회사로 나갈 글: 블록 순서대로 `[과제명] : 시간` + (내용이 있으면) 줄바꿈 + 내용, 블록 사이 빈 줄 하나. 빈 블록(atBlockBlank)은 넣지 않는다.
//    내용이 있는 0시간 블록은 `[과제명] : 0` 아래 내용으로 나간다.
//    자유 메모(과제와 상관없는 글)가 있으면 맨 앞에 두고 빈 줄 하나 뒤에 블록이 온다. 줄 앞 공백을 &nbsp; 로 바꾸는 것은 부르는 쪽(reportEditedBodyOut)이 한다.
//    보낼 글은 늘 조각을 빈 줄 하나로 이은 것이다(bad = 그 블록이 보내기를 막는가).
//    같은 통상명칭 과제는 블록부터 한 묶음이라(구조 26, 결정 6) 이름이 같은 블록이 없다. 그래도 있으면 첫 블록 자리에서 한 조각으로 합친다
//    (머리는 통상명칭, 시간은 더하고 내용은 블록 순서대로 줄바꿈으로 잇는다). 같은 머리가 회사로 두 번 나가지 않게 하는 안전장치다.
function atComposeParts(blocks, memo){
  const m = atBodyNorm(memo), groups = [], byNm = new Map();
  for(const b of (blocks || [])){
    if(!b || !b.name || atBlockBlank(b)) continue;
    const nm = b.name, body = atBodyNorm(b.text), h = atHoursOk(b.hours) ? b.hours : 0, bad = !!atBlockProblem(b, blocks);
    const g = byNm.get(nm);
    if(g){ g.h += h; if(body.trim()) g.bodies.push(body); g.bad = g.bad || bad; continue; }
    const ng = { nm, h, bodies: body.trim() ? [body] : [], bad };
    byNm.set(nm, ng); groups.push(ng);
  }
  const parts = groups.map(g => ({ text: '[' + g.nm + '] : ' + atHoursText(Math.round(g.h * 100) / 100) + (g.bodies.length ? '\n' + g.bodies.join('\n') : ''), bad: g.bad }));
  if(m.trim()) parts.unshift({ text: m, bad: false });
  return parts;
}
function atCompose(blocks, memo){ return atComposeParts(blocks, memo).map(p => p.text).join('\n\n'); }
//  보고 기록용 과제별 줄(cal_report_hours, 구조 22): 글에서 읽지 않고 블록에서 바로 만든다. [{name, catUid, projectUid, hours, body}]
//    빈 블록(atBlockBlank, 0시간이고 내용 없음)은 뺀다(호스트 DailyLineKept 와 같다, 회사 글과도 같다). 같은 과제 id 블록은 한 줄로 합친다(시간은 더하고 내용은 줄바꿈으로 잇는다).
//    projectUid = 공식 과제(id 가 db-<uid>)의 uid, 개인 과제는 null. body = 회사로 나가는 그 블록의 내용(앞 빈 줄과 끝 공백만 정리).
//    같은 통상명칭 묶음(구조 26)의 줄은 대표 과제 id 로 싣는다(atRepKey). 대표 과제는 내 과제에 있는 같은 통상명칭 과제 가운데 공식 순서 맨 앞이라
//    사람마다 다를 수 있다(내 과제에 넣은 과제가 다르면). 통상명칭 기준 집계에는 영향이 없고, 다음 판에서 통상명칭 그룹 테이블(group_no)로 바꾼다(docs/SAME-NAME-IDENT.md).
const AT_DB_CAT_RE = /^db-([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
function atHoursPayload(blocks){
  const out = [], byCat = new Map();
  for(const b of (blocks || [])){
    if(!b || !b.name || !atHoursOk(b.hours)) continue;
    const h = Math.round(b.hours * 100) / 100, body = atBodyNorm(b.text), cat = (typeof b.catId === 'string' && b.catId) ? atRepKey(b.catId) : null;
    if(atBlockBlank(b)) continue;
    const had = cat ? byCat.get(cat) : null;
    if(had){ had.hours = Math.round((had.hours + h) * 100) / 100; if(body.trim()) had.body = had.body.trim() ? had.body + '\n' + body : body; continue; }
    const m = cat ? AT_DB_CAT_RE.exec(cat) : null;
    const o = { name: b.name, catUid: cat, projectUid: m ? m[1] : null, hours: h, body };
    if(cat) byCat.set(cat, o);
    out.push(o);
  }
  return out;
}
//  보내기를 막는 까닭(없으면 ''). 블록이 하나도 없는 것은 atSubmit 이 따로 본다. 근무시간과 과제 시간 합계가 다른 것은 막지 않고 보낼 때 한 번 묻는다(atHoursMismatch).
//    list = 그날 블록 전부(주면 같은 과제 id 블록의 시간 합도 본다). 호스트는 같은 과제 id 블록을 한 줄로 합치는데 24 를 넘으면
//    말없이 24 로 잘라 기록한다(ReportDb 의 마지막 관문). 그래서 보내기 전에 여기서 막는다.
function atBlockProblem(b, list){
  if(!b.name) return '과제를 고르세요.';
  if(!atHoursOk(b.hours)) return '시간은 0 이상 24 이하로 적으세요.';
  if(b.catId && Array.isArray(list) && atCatHoursSum(list, b.catId) > 24) return '같은 과제의 시간 합이 24시간을 넘습니다.';
  return '';   // 내용이 있는 0시간 블록도 보낸다(구조 22. 회사로는 `[과제] : 0` 아래 내용이 나간다). 빈 블록은 보내지 않는다(atBlockBlank)
}
//  같은 과제 id 블록의 시간 합(범위 안의 시간만, 소수 둘째 자리까지).
function atCatHoursSum(list, catId){
  let t = 0;
  for(const x of (list || [])) if(x && x.name && x.catId === catId && atHoursOk(x.hours)) t += x.hours;
  return Math.round(t * 100) / 100;
}
//  글을 자유 메모와 블록으로 되살린다(이전 보고, 보고한 날, 옛 임시 저장 v1). names = 내 캘린더 과제명. 돌려주는 값 { memo, blocks }.
//    머리 줄: 정확히 `[이름] : 숫자` 이거나, 이름이 캘린더 과제명이면 시간 없는 `[이름]`(0시간, 블록 이전에 쓰던 꼴)도 받는다.
//    캘린더 과제명이면 블록, 정확한 꼴인데 캘린더에 없는 이름(같은 과제의 두 번째 머리도)은 과제 미정 블록이다. `[일정]` 처럼 과제명이 아닌 `[...]` 는 내용이다.
//    첫 머리 앞의 글은 자유 메모(과제와 상관없는 글, 예: `* 대전 출장`), 그 밖은 앞 블록의 내용이다.
function atParseReport(content, names){
  const known = new Set(names || []), used = new Set(), blocks = [];
  let memo = '', cur = null;
  for(const ln of atDecode(content).split('\n')){
    const m = AT_EXACT_HEAD_RE.exec(ln), bare = m ? null : AT_BARE_HEAD_RE.exec(ln);
    const name = m ? m[1] : (bare && known.has(bare[1]) ? bare[1] : null);
    if(name != null){
      const h = m ? Number(m[2]) : 0;
      if(known.has(name) && !used.has(name)){ used.add(name); cur = { name, hours: h, text: '', raw: '' }; }
      else cur = { name: '', hours: h, text: ln, raw: ln };
      blocks.push(cur); continue;
    }
    if(!cur){ memo += (memo ? '\n' : '') + ln; continue; }
    cur.text += (cur.text ? '\n' : '') + ln;
  }
  for(const b of blocks) b.text = atBodyNorm(b.text);
  return { memo: atBodyNorm(memo), blocks };
}
//  블록을 지금 과제 목록에 맞춘다(임시 저장, 되살린 보고, 글 해석). all = 내 과제 [{key, name}](이름이 같은 과제도 모두, atProjectsAll).
//    id 가 있으면 id 로 찾고 이름을 지금 이름으로 바꾼다. id 가 없으면 이름이 글자까지 같은 과제가 하나뿐일 때만 그 과제다(구조 22).
//    같은 통상명칭 묶음(구조 26)은 묶음의 어느 과제 id 로도, 통상명칭으로도 찾고 늘 대표 과제(rep)를 돌려준다(묶음 블록 하나로 돌아온다).
//    opt.idOnly(새 보고의 줄): id 로만 찾는다(이름으로 찾지 않는다). 못 찾은 블록과 같은 과제의 두 번째 블록은 미정 블록으로(머리 줄을 내용 첫 줄에 둔다).
function atCatResolve(b, all, idOnly){
  const list = all || [], rep = x => (x && x.rep && list.find(y => y.key === x.rep)) || x || null;
  if(b.catId) return rep(list.find(x => x.key === b.catId));
  if(idOnly || !b.name) return null;
  const hit = list.filter(x => atGroupKey(x.name) === atGroupKey(b.name)), reps = new Set(hit.map(x => x.rep || x.key));
  return reps.size === 1 ? rep(hit[0]) : null;
}
function atBlocksKnown(blocks, all, opt){
  const idOnly = !!(opt && opt.idOnly), used = new Set();
  return (blocks || []).map(atBlockNorm).map(b => {
    if(!b.name && !b.catId) return b;
    const p = atCatResolve(b, all, idOnly);
    if(p && !used.has(p.key)){ used.add(p.key); return Object.assign(b, { name: p.name, catId: p.key, raw: '' }); }
    const raw = '[' + (b.name || '과제 미정') + '] : ' + atHoursText(b.hours), body = atBodyNorm(b.text);
    return { name: '', catId: null, hours: b.hours, text: raw + (body ? '\n' + body : ''), raw };
  });
}
//  저장된 보고 하나를 { memo, blocks } 로 되살린다(보고한 날 다시 열기, 이전 보고). 규칙은 날짜 단위 memo(구조 22):
//    memo 가 문자열(새 보고)이면 메모 칸과 그날 줄을 쓰고 과제는 id 로만 찾는다. 아니면(옛 보고, memo null) 보낸 글을 해석한다.
function atSavedParts(sv, names, all){
  if(sv && typeof sv.memo === 'string'){
    const blocks = (sv.lines || []).map(l => ({ name: l.name, catId: l.catUid, hours: l.hours, text: atBodyNorm(l.body), raw: '' }));
    return { memo: atBodyNorm(sv.memo), blocks: atBlocksKnown(blocks, all, { idOnly: true }) };
  }
  const r = atParseReport(sv ? sv.content : '', names);
  return { memo: r.memo, blocks: atBlocksKnown(r.blocks, all) };
}
//  열린 채 과제가 지워졌거나 공식 과제로 연결돼 id 가 없어진 블록을 과제 미정으로 돌린다(내용은 그대로). 바뀐 블록이 있으면 true.
//    죽은 id 를 그대로 보내면 보고 줄이 없는 과제 id 로 남아 공식 과제 이관과 주간 불러오기에서 빠진다.
//    id 를 버린 뒤 atBlocksKnown 과 같은 규칙으로 이름이 글자까지 같은 과제가 하나뿐이고 다른 블록이 쓰지 않을 때만 그 과제에 다시 잇는다.
//    못 이으면 미정 블록이 되어 보내기가 "과제를 고르세요" 로 막힌다(atBlockProblem).
function atBlocksDropDead(blocks, all){
  const list = all || [], keys = new Set(list.map(x => x.key));
  if(!Array.isArray(blocks) || !blocks.some(b => b && b.catId && !keys.has(b.catId))) return false;
  const used = new Set(blocks.filter(b => b && b.catId && keys.has(b.catId)).map(b => b.catId));
  for(let i = 0; i < blocks.length; i++){
    const b = blocks[i];
    if(!b || !b.catId || keys.has(b.catId)) continue;
    const p = atCatResolve({ name: b.name, catId: null }, list, false);
    if(p && !used.has(p.key)){ used.add(p.key); b.catId = p.key; b.name = p.name; b.raw = ''; continue; }
    blocks[i] = atBlocksKnown([{ name: b.name, catId: null, hours: b.hours, text: b.text }], [])[0];   // 머리 줄을 내용 첫 줄에 둔 미정 블록
  }
  return true;
}
//  열린 블록의 과제 이름을 id 로 지금 이름에 맞춘다(과제 이름을 바꾸고 돌아왔다). 바뀐 블록이 있으면 true.
//    같은 통상명칭 묶음의 블록은 대표 과제 id 로 바꾼다(관리 화면 순서가 바뀌어 대표 과제가 달라졌다, 구조 26).
function atBlocksRename(blocks, all){
  let changed = false;
  for(const b of (blocks || [])){
    if(!b.catId) continue;
    const p = atCatResolve({ catId: b.catId }, all, true);
    if(p && p.name !== b.name){ b.name = p.name; changed = true; }
    if(p && p.key !== b.catId){ b.catId = p.key; changed = true; }
  }
  return changed;
}
//  고침 판단과 같은 상태 비교: 자유 메모, 블록(과제명, 과제 id, 시간, 내용)과 근태, 초과시간. raw 는 보지 않는다.
function atBlocksSig(blocks){ return JSON.stringify((blocks || []).map(b => [b.name, b.catId || null, Number(b.hours), String(b.text)])); }
function atSame(a, b){ return !!a && !!b && String(a.memo || '') === String(b.memo || '') && atBlocksSig(a.blocks) === atBlocksSig(b.blocks) && a.status === b.status && a.overtime === b.overtime; }
//  내 캘린더 과제 목록(과제 추가 메뉴와 미정 블록의 고르기 칸). 근태 창은 payload 의 것, 브라우저는 지금 내 달력(과제 창에서 막 만든 과제도 바로 나온다).
//  g = 묶음 번호(catGroupRank 0~3). 근태 창은 내 달력이 없어 이 번호로 추가 목록의 묶음 머리를 그린다(docs/CATEGORY-LIST-GROUPS.md).
//  근태 풍선용 표시 이름(구조 26, docs/SAME-NAME-IDENT.md 5절). 과제 id(블록 catId, 주간 catUid, 목록 key)로 찾는다.
//    과제 id 찾기용 목록(atAllList)의 ident 는 묶이지 않은 과제에만 실린다. 근태 이름은 늘 통상명칭이고 이것은 풍선에만 쓴다(atIdentTip, 0.32.0).
function atIdentOf(key){
  const x = atAllFind(key);
  return x ? identNorm(x.ident) : '';
}
/* ── 같은 통상명칭 과제 묶음(구조 26, docs/SAME-NAME-IDENT.md 결정 6, 7, 2026-12-07 사용자 결정) ──
 *  근태에서는 통상명칭(앞뒤 공백 제외)이 같은 내 과제를 표시 이름과 상관없이 늘 한 블록으로 쓴다. 회사는 한 과제로 보기 때문이다.
 *  근태 이름(블록, 고르기, 주간 시간표의 열쇠)은 통상명칭 그대로이고 같은 이름은 한 번만 나온다.
 *  ★ 대표 과제(시간이 저장되는 과제): 내 과제에 있는 묶음 가운데 DB 에서 사라지지 않은 과제를 공식 순서(ord, 관리 화면 공식 과제 목록 순서 = 호스트
 *    ORDER BY 와 같은 dbCatalog 순서)로 세워 맨 앞 과제다. 내 과제 순서는 보지 않는다. 다만 내 과제에 넣은 과제가 사람마다 다르면
 *    대표 과제도 사람마다 다를 수 있다. 통상명칭 기준 집계에는 영향이 없고, 다음 판에서 통상명칭 그룹 테이블(group_no)로 바꾼다.
 *    공식 순서를 모르면(개인 과제, 카탈로그를 못 읽음) 목록 순서다. 블록과 보고 기록 줄의 과제 id 는 대표 과제 id 다(atRepKey).
 *  ★ 되살리기: 묶음의 어느 과제 id 로 저장된 줄이든 묶음 블록으로 돌아온다(atCatResolve 가 대표 과제를 돌려준다).
 *    과제 id 찾기용 목록(atNormProjectsAll)은 과제마다 한 줄이고 rep 에 대표 과제 id 를 싣는다.
 *  ★ 화면: 근태 이름은 늘 통상명칭이다(0.32.0). 묶음(과제 둘 이상)은 통상명칭과 과제 수 배지(atGroupBadge, 풍선에 묶인 과제의 화면 이름),
 *    과제 추가 목록에는 묶인 과제 화면 이름을 작은 줄로 보인다(atCkItem, 표시 이름이 비어 머리와 같아지는 줄은 계약명).
 *    과제가 하나뿐인 묶음은 배지가 없고, 표시 이름이 있으면 풍선(atIdentAttr)과 과제 추가 목록의 아래 줄 하나로 보인다. 화면 목록의 mem 이 묶인 과제다(공식 순서). */
//  묶음 열쇠(통상명칭 앞뒤 공백 제외)
function atGroupKey(name){ return String(name == null ? '' : name).trim(); }
//  원본 과제 목록([{ key, name, ident, gone, ord }])을 통상명칭 묶음으로(월간 과제 줄 rptMRows 도 쓴다).
//    Map(묶음 열쇠 -> { at: 첫 과제 자리, rep: 대표 과제, list: 과제 전부(공식 순서, 같은 id 는 한 번), live: 그중 사라지지 않은 과제, all })
function atGroups(list){
  const g = new Map(), arr = Array.isArray(list) ? list : [];
  arr.forEach((x, i) => {
    if(!x || typeof x !== 'object' || x.name == null) return;
    const k = atGroupKey(x.name); if(!k) return;
    if(!g.has(k)) g.set(k, { at: i, all: [] });
    g.get(k).all.push({ x, i });
  });
  const ordOf = e => Number.isInteger(e.x.ord) && e.x.ord >= 0 ? e.x.ord : Infinity;
  for(const e of g.values()){
    const seen = new Set(), sorted = e.all.slice().sort((a, b) => (ordOf(a) - ordOf(b)) || (a.i - b.i)).map(a => a.x)
      .filter(x => { const k = x.key == null ? '' : String(x.key); if(k && seen.has(k)) return false; if(k) seen.add(k); return true; });
    e.list = sorted;
    e.live = sorted.filter(x => x.gone !== true);
    e.rep = (e.live.length ? e.live : sorted)[0];
  }
  return g;
}
//  묶인 과제 한 줄(화면 이름에 쓴다). ctr = 계약명(표시 이름이 비어 머리와 같아지는 줄에 대신 보인다, atCkItem)
function atMemNorm(m){
  const o = { key: String(m.key == null ? '' : m.key), name: String(m.name == null ? '' : m.name) }, idn = identNorm(m.ident), ctr = String(m.ctr == null ? '' : m.ctr).trim();
  if(idn) o.ident = idn;
  if(ctr) o.ctr = ctr;
  return o;
}
//  과제 id 찾기용 목록(근태 창은 일간 payload 와 주간 맥락, 메인 창은 내 달력). 근태 창은 내 달력이 없다.
function atAllList(){ return ATTENDWIN ? ((ATE.p && ATE.p.allProjects) || []).concat(ATW.ctx.allProjects || ATW.ctx.projects || []) : atProjectsAll(); }
function atAllFind(key){ if(!key) return null; const k = String(key); return atAllList().find(p => p.key === k) || null; }
//  묶음의 대표 과제 id(모르는 id 는 그대로)
function atRepKey(key){ const x = atAllFind(key); return x && x.rep ? x.rep : (key == null ? null : String(key)); }
//  묶인 과제(둘 이상일 때만, 공식 순서). 과제가 하나뿐이면 null
function atMemOf(key){
  if(!key) return null;
  const k = atRepKey(key), L = ATTENDWIN ? ((ATE.p && ATE.p.projects) || []).concat(ATW.ctx.projects || []) : atProjects();
  const x = L.find(p => p.key === k);
  return x && Array.isArray(x.mem) && x.mem.length > 1 ? x.mem : null;
}
//  묶인 과제의 화면 이름(표시 이름, 비면 통상명칭)
function atMemNames(mem){ return (mem || []).map(m => projName(m.name, m.ident)); }
//  묶음 배지(HTML): 과제 수, 풍선은 묶인 과제 화면 이름. 묶음이 아니면 ''
function atGroupBadge(key){
  const mem = atMemOf(key);
  return mem ? '<span class="at-gn" title="' + esc(atMemNames(mem).join(', ')) + '">' + mem.length + '</span>' : '';
}
//  가져오기 목록 머리(HTML): 회사 글 모양 그대로 [통상명칭], 묶음이면 배지. 풍선(표시 이름)은 부르는 쪽 .at-cnm 에 단다(atIdentAttr)
function atCardHead(name, key){ return '[' + esc(name) + ']' + atGroupBadge(key); }
//  근태 이름(글자 판, select, title, aria-label): 늘 통상명칭이다(0.32.0, 미리보기와 회사 글과 같은 이름). key 는 옛 호출 모양으로 받기만 한다.
//    표시 이름은 과제가 하나뿐인 묶음에서만 풍선(atIdentAttr)과 과제 추가 목록의 아래 줄(atCkItem)로 보인다. 묶음은 배지 풍선이 묶인 과제를 보인다.
function atLabel(name, key){ return String(name == null ? '' : name); }
//  과제가 하나뿐인 묶음의 표시 이름(통상명칭과 글자가 같거나 비면 ''). 묶음은 atIdentOf 가 빈 값이라 늘 ''
function atIdentTip(name, key){ const idn = atIdentOf(key); return idn && idn !== atGroupKey(name) ? idn : ''; }
//  근태 이름 칸의 title 속성(HTML). 표시 이름이 있으면 그것, 없으면 dflt(주면 그 글자, 안 주면 속성 없음)
function atIdentAttr(name, key, dflt){ const t = atIdentTip(name, key) || (dflt == null ? '' : String(dflt)); return t ? ' title="' + esc(t) + '"' : ''; }
//  과제 id 의 근태 이름(list = atProjectsAll 꼴, 없으면 ''). 묶음의 어느 과제 id 든 통상명칭이다.
function atNameOfKey(key, list){ const k = key == null ? '' : String(key); const x = k ? (list || []).find(p => p.key === k) : null; return x ? x.name : ''; }
//  화면 목록: 묶음마다 한 줄(첫 과제 자리), key = 대표 과제 id, name = 통상명칭. 받은 목록을 다시 걸러도 같다(근태 창은 받은 목록을 또 거른다, mem 과 ord 를 지킨다).
function atNormProjects(list){
  const out = [], arr = Array.isArray(list) ? list : [];
  for(const e of [...atGroups(arr).values()].sort((a, b) => a.at - b.at)){
    const r = e.rep, first = arr[e.at];
    const mem = e.all.length === 1 && Array.isArray(r.mem) ? r.mem.filter(m => m && typeof m === 'object').map(atMemNorm)
              : e.live.length > 1 ? e.live.map(atMemNorm) : [];
    const p = { key: String(r.key == null ? '' : r.key), name: String(r.name), color: validColor(r.color) };
    const idn = identNorm(r.ident); if(idn && mem.length < 2) p.ident = idn;
    if(mem.length > 1) p.mem = mem;
    if(Number.isInteger(r.ord) && r.ord >= 0) p.ord = r.ord;
    if(r.gone === true) p.gone = true;
    if(Number.isInteger(first.g) && first.g >= 0 && first.g <= 3) p.g = first.g;   // 묶음 번호. 없거나 이상하면 빼고, 그러면 목록이 머리 없이 그려진다(옛 payload)
    out.push(p);
  }
  return out;
}
function atProjects(){
  if(!ATTENDWIN){ try{ return atNormProjects(atBuildProjects()); }catch(_){} }
  return (ATE.p && ATE.p.projects) || [];
}
//  과제 id 찾기용 목록(이름이 같은 과제도 모두, id 로만 중복을 거른다). 화면 목록(atProjects)은 묶음마다 한 줄이다.
//    name = 묶음의 통상명칭(대표 과제 이름), rep = 대표 과제 id, ident = 묶이지 않은 과제의 표시 이름(atIdentOf).
function atNormProjectsAll(list){
  const out = [], seen = new Set(), arr = Array.isArray(list) ? list : [], groups = atGroups(arr);
  for(const x of arr){
    if(!x || typeof x !== 'object' || x.name == null || x.key == null) continue;
    const key = String(x.key), e = groups.get(atGroupKey(x.name));
    if(!key || !e || seen.has(key)) continue;
    const p = { key, name: String(e.rep.name), rep: String(e.rep.key == null ? key : e.rep.key) }, idn = identNorm(x.ident);
    if(idn && e.live.length < 2) p.ident = idn;
    if(Number.isInteger(x.ord) && x.ord >= 0) p.ord = x.ord;
    if(x.gone === true) p.gone = true;
    seen.add(key); out.push(p);
  }
  return out;
}
function atProjectsAll(){
  if(!ATTENDWIN){ try{ return atNormProjectsAll(atBuildProjects()); }catch(_){} }
  return (ATE.p && ATE.p.allProjects) || [];
}
//  화면에서 이름으로 고른 과제의 id(묶음은 대표 과제).
function atProjKey(name){ const x = atProjects().find(p => p.name === name); return x && x.key ? x.key : null; }
function atProjNames(){ return atProjects().map(x => x.name); }
function atProjColor(name){ const x = atProjects().find(p => p.name === name); return x ? x.color : validColor(''); }

/* ── 임시 저장(§2.4). 읽기와 쓰기는 이 다섯 함수만 거친다 ── */
//  계정: 메인 창과 브라우저는 보고서 초안과 같은 rptDraftWho. 근태 창은 내 신원을 부팅하지 않으므로 payload.me 로 같은 순서를 밟는다.
function atWho(){
  if(ATTENDWIN){
    const me = ATE.p && ATE.p.me;
    if(me && me.userId != null && String(me.userId) !== '') return String(me.userId);
    if(me && me.loginId) return String(me.loginId);
    return 'me';
  }
  return rptDraftWho();
}
function attDraftKey(date){ return AT_DRAFT_PREFIX + atWho() + ':' + date; }
//  v2 = 과제 블록 { v:2, memo, blocks:[{name, catId, hours, text}], status, overtime, savedAt }(결정 12). 과제는 이름과 id 로 저장한다(id 는 구조 22, 옛 임시 저장에는 없다). memo = 자유 메모.
//    v1 = 블록 이전의 한 칸 글 { v:1, text, ... }. 그대로 읽어 두고 열 때 이전 보고와 같은 규칙으로 블록으로 바꾼다(atEdOpen).
function attDraftNorm(o){
  if(!o || typeof o !== 'object') return null;
  const st = typeof o.status === 'string' ? o.status : '', ot = atOt(o.overtime), sa = typeof o.savedAt === 'string' ? o.savedAt : '';
  if(o.v === 2 && Array.isArray(o.blocks)) return { v: 2, memo: typeof o.memo === 'string' ? o.memo : '', blocks: o.blocks.filter(b => b && typeof b === 'object').map(atBlockNorm), status: st, overtime: ot, savedAt: sa };
  if(o.v === 1 && typeof o.text === 'string') return { v: 1, text: o.text, status: st, overtime: ot, savedAt: sa };
  return null;
}
function attDraftGet(date){
  if(PEER || !atIsYmd(date)) return null;
  const k = attDraftKey(date);
  if(__attDraftMem.has(k)) return attDraftNorm(__attDraftMem.get(k));
  try{ const raw = localStorage.getItem(k); return raw == null ? null : attDraftNorm(JSON.parse(raw)); }catch(_){ return null; }
}
//  돌려주는 값: 저장소에 썼으면 그 값, 메모리에만 남았으면 null(그때는 "임시 저장됨" 을 보이지 않는다).
function attDraftPut(date, d){
  if(PEER || !atIsYmd(date) || !d) return null;
  const k = attDraftKey(date);
  //  미정 블록은 원래 머리 줄(raw)도 둔다(되살린 뒤 과제를 고르면 그 줄을 지울 수 있게). 이름 있는 블록은 {name, catId, hours, text} 만.
  const blocks = (Array.isArray(d.blocks) ? d.blocks : []).map(atBlockNorm).map(b => (!b.name && b.raw) ? { name: '', hours: b.hours, text: b.text, raw: b.raw } : { name: b.name, catId: b.catId, hours: b.hours, text: b.text });
  const v = { v: 2, memo: String(d.memo == null ? '' : d.memo), blocks, status: String(d.status == null ? '' : d.status), overtime: atOt(d.overtime), savedAt: new Date().toISOString() };
  try{ localStorage.setItem(k, JSON.stringify(v)); __attDraftMem.delete(k); return v; }
  catch(_){ __attDraftMem.set(k, v); return null; }
}
function attDraftDel(date){
  if(PEER || !atIsYmd(date)) return;
  const k = attDraftKey(date);
  __attDraftMem.delete(k);
  try{ localStorage.removeItem(k); }catch(_){}
}
//  보고 화면을 열 때: 이 계정의 임시 저장 가운데 마지막으로 저장한 때(savedAt)가 14일보다 오래된 것을 지운다.
//    보고 날짜로 거르지 않는다(지난 날짜의 보고를 오늘 써 둔 임시 저장이 다시 열 때 사라지지 않게). 저장 시각이 없거나 읽지 못하는 값은 남긴다.
//    날짜 꼴이 아닌 키는 건드리지 않는다.
function attDraftOld(raw, cutMs){
  let o = raw;
  if(typeof raw === 'string'){ try{ o = JSON.parse(raw); }catch(_){ return false; } }
  const t = o && typeof o === 'object' && typeof o.savedAt === 'string' ? Date.parse(o.savedAt) : NaN;
  return isFinite(t) && t < cutMs;
}
function attDraftPrune(){
  if(PEER) return;
  const pre = AT_DRAFT_PREFIX + atWho() + ':', cutMs = Date.now() - AT_DRAFT_KEEP_DAYS * 86400000;
  const mine = k => { const d = String(k).slice(pre.length); return String(k).startsWith(pre) && atIsYmd(d) && d.length === 10; };
  let keys = [];
  try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && mine(k) && attDraftOld(localStorage.getItem(k), cutMs)) keys.push(k); } }catch(_){ keys = []; }
  for(const [k, v] of [...__attDraftMem]) if(mine(k) && attDraftOld(v, cutMs) && !keys.includes(k)) keys.push(k);
  for(const k of keys){ __attDraftMem.delete(k); try{ localStorage.removeItem(k); }catch(_){} }
}
window.__reportDailySaved = function(o){
  if(PEER || !o || typeof o !== 'object' || !atIsYmd(o.date)) return;
  if(ATTENDWIN){
    if(ATE.prev.date === o.date && !ATE.prev.loading) ATE.prev.date = '';   // 그날 보고가 바뀌었다. 이전 보고로 다시 고르면 다시 읽는다
    try{ lvHookToast(o.leave); }catch(_){}   // 휴가 계산기: [휴가] 시간이 종류 시간과 맞지 않았거나 넣기가 실패했으면 보낸 이 창에 알린다(LEAVE-CALC 2.3절)
    return;
  }
  if(!HOST || SUBWIN) return;
  const st = String(o.status == null ? '' : o.status);
  if(ATTEND_STATUS_SET.has(st)){
    const cur = getAttendance(o.date);
    if(cur.status !== st || cur.overtime !== atOt(o.overtime)){ try{ setAttendance(o.date, st, atOt(o.overtime)); }catch(_){} }
  }
  if(ATT.from && o.date >= ATT.from && o.date <= ATT.to){
    const prev = ATT.rows.get(o.date);
    ATT.rows.set(o.date, Object.assign({ date: o.date, content: prev ? prev.content : '', sentAt: '' }, prev || {}, { status: ATTEND_STATUS_SET.has(st) ? st : null, overtime: atOt(o.overtime) }));
  }
  if(atOn() && ATT.screen === 'month') atLoadMonth();   // 글까지 다시 읽는다(알림에는 글이 없다)
  try{ lvOnReportSaved(o.date); }catch(_){}   // 휴가 계산기: 보낸 보고의 [휴가] 시간이 종류 시간과 같으면 휴가 줄이 들어가 수가 바뀐다(LEAVE-CALC 2.3절)
};

/* ── 보고 화면(§2.3~§2.5) ── */
//  payload 를 고쳐 읽는다(근태 창은 호스트를 거쳐 받은 값이라 모양을 믿지 않는다).
function atNormPayload(o){
  if(!o || typeof o !== 'object' || !atIsYmd(o.date)) return null;
  const sv = o.saved && typeof o.saved === 'object' ? atRowNorm(Object.assign({}, o.saved, { date: o.date })) : null;
  const me = o.me && typeof o.me === 'object' ? { userId: o.me.userId == null ? null : o.me.userId, loginId: String(o.me.loginId || ''), name: String(o.me.name || '') } : null;
  const at = String(o.attend == null ? '' : o.attend), source = atNormSource(o.source);
  //  과제 목록이 없는 payload(옛 메인 창)는 출처 행(같은 state.categories)으로 대신한다.
  const plist = Array.isArray(o.projects) ? o.projects : source.rows;
  return { v: 1, date: o.date, me, saved: sv, attend: ATTEND_STATUS_SET.has(at) ? at : '', attendOt: atOt(o.attendOt),
           source, projects: atNormProjects(plist), allProjects: atNormProjectsAll(plist), refresh: o.refresh === true };
}
//  캘린더 기록(payload.source, 가져오기 중계)을 고쳐 읽는다.
function atNormSource(s0){
  const s = s0 && typeof s0 === 'object' ? s0 : {};
  const rows = (Array.isArray(s.rows) ? s.rows : []).filter(r => r && typeof r === 'object' && r.name != null).map(r => {
    const titles = (Array.isArray(r.titles) ? r.titles : []).map(t => String(t == null ? '' : t));
    const tm = Array.isArray(r.titleMeta) ? r.titleMeta : [];
    return { key: String(r.key == null ? '' : r.key), name: String(r.name), color: validColor(r.color), titles,
      titleMeta: titles.map((_, i) => { const m = tm[i] && typeof tm[i] === 'object' ? tm[i] : {}; return { kind: (m.kind === 'event' || m.kind === 'todo') ? m.kind : null, details: reportMetaDetails(m).map(String) }; }) };
  });
  const f = s.fmt && typeof s.fmt === 'object' ? s.fmt : {};
  const mk = (f.mkSpec && typeof f.mkSpec === 'object' && typeof f.mkSpec.kind === 'string') ? f.mkSpec : { kind: 'const', ch: '-' };
  const ind = Number.isInteger(f.indent) ? Math.max(0, Math.min(6, f.indent)) : 2;
  return { rows, fmt: { mkSpec: mk, indent: ind } };
}
//  근태 창은 일간과 주간 편집 상태를 같이 살려 둔다(docs/ATTEND-TABS.md R1). 보이는가는 일간 탭이고 payload 가 있을 때(R9)
function atEdShown(){ return ATTENDWIN ? (ATW.view === 'day' && !!ATE.p) : (ATT.screen === 'edit' && !!ATE.p); }
function atCur(){
  const st = $('#atStatus'), ot = $('#atOt');
  return { memo: ATE.memo, blocks: ATE.blocks.map(b => ({ name: b.name, catId: b.catId || null, hours: b.hours, text: b.text, raw: b.raw || '' })), status: st ? st.value : '', overtime: atOt(ot ? ot.value : 0) };
}
//  고친 내용이 있는가(처음 상태와 다른가): 블록(순서, 과제, 시간, 내용), 근태, 초과시간 중 하나라도.
function atDirty(){
  if(!ATE.p || !ATE.base) return false;
  return !atSame(atCur(), ATE.base);
}
//  가져오기 캘린더 출처의 기록. 보는 날짜면 payload 의 것, 다른 날짜면 가져와 둔 것(아직이면 null).
function atCalSource(){
  if(!ATE.p) return null;
  if(!ATE.srcDate || ATE.srcDate === ATE.date) return ATE.p.source;
  return (ATE.cal.date === ATE.srcDate && ATE.cal.source) ? ATE.cal.source : null;
}
//  캘린더 출처의 과제(옵션으로 거른다). 기록 없는 과제 제외 = 남은 항목이 없는 과제를 뺀다(collectReportData 의 skipEmpty 와 같은 뜻).
function atCalRows(){
  const src = atCalSource(), o = ATE.opt;
  if(!src) return [];
  const out = [];
  for(const r of src.rows){
    const all = r.titles.map((t, i) => {
      const m = r.titleMeta[i] || {}, kind = m.kind || null;
      const keep = kind === 'event' ? o.event : kind === 'todo' ? o.todo : (o.event || o.todo);   // 출처가 겹쳐 종류를 잃은 제목은 둘 중 하나라도 켜져 있으면
      return { text: t, kind, details: m.details || [], keep };
    });
    const kept = all.filter(x => x.keep);
    if(o.skip && !kept.length) continue;
    out.push({ key: r.key, name: r.name, color: r.color, all, kept });
  }
  return out;
}
//  캘린더 가져오기 서식(2026-11-09 사용자, docs/WRITING-ASSIST.md "5차"). 본문 또는 문단 모양의 1~7수준 중 하나를 고르고 계정별로 기억한다(이 PC localStorage).
//    lN = 제목 N수준, 설명 N+1수준(7수준이면 설명도 7수준). 모양과 번호는 문단 모양 표(waT, WA.compose)를 따른다. 기본값 l1.
//    body = 원문 그대로(기호, 들여쓰기 없음). 직접 입력은 두지 않는다(2026-11-09 사용자).
//    예전 가져오기 서식 값(tc_attFmt:)은 모양이 달라 읽지 않는다(2차 결정).
const AT_IFMT_PREFIX = 'tc_attImpFmt:';   // 키 = tc_attImpFmt:<who>, 값 { v: 1, mode: 'body' | 'l1'..'l7' }
const AT_IFMT_RE = /^(body|l[1-7])$/;
function atIFmtNorm(v){ return { mode: v && v.v === 1 && AT_IFMT_RE.test(String(v.mode)) ? v.mode : 'l1' }; }
function atIFmtLoad(){
  let v = null;
  try{ v = JSON.parse(localStorage.getItem(AT_IFMT_PREFIX + atWho()) || 'null'); }catch(_){ v = null; }
  ATE.ifmt = atIFmtNorm(v);
}
function atIFmtSave(){
  try{ localStorage.setItem(AT_IFMT_PREFIX + atWho(), JSON.stringify({ v: 1, mode: ATE.ifmt.mode })); }catch(_){}
}
//  서식 칸을 지금 값에 맞춘다. 이름은 수준만 보인다(기호를 괄호로 덧붙이면 지저분하다, 2026-11-09 사용자)
function atIFmtRender(){
  const sel = $('#atOFmt'); if(!sel || !ATE.ifmt) return;
  sel.value = ATE.ifmt.mode;
}
//  캘린더 과제 하나의 블록 내용. 머리 줄은 블록 머리(과제명, 시간 칸)가 맡는다. 시간 칸은 0 으로 시작한다(작성 중 시간 표는 구조 22 에서 없앴다).
//    atCalLines = 남긴 기록마다 [제목 줄, 설명 줄...](패널 카드가 쓴다), atCalBody = 그 줄들을 이은 글.
function atCalLines(row){
  const one = t => String(t == null ? '' : t).replace(/\s*\n\s*/g, ' ').trim();
  const raw = t => String(t == null ? '' : t).split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  const f = ATE.ifmt || atIFmtNorm(null), desc = x => ATE.opt.desc ? reportMetaDetails(x) : [];
  const m = /^l([1-7])$/.exec(f.mode);
  if(!m) return row.kept.map(x => [one(x.text)].concat([].concat(...desc(x).map(raw))));
  const L = Number(m[1]), D = Math.min(L + 1, WA.LEVELS), items = [], spans = [];
  for(const x of row.kept){
    const a = items.length;
    items.push({ level: L, body: one(x.text) });
    for(const d of desc(x)) items.push({ level: D, body: one(d) });
    spans.push([a, items.length]);
  }
  const lines = items.length ? WA.compose(items, waT()).split('\n') : [];
  return spans.map(([a, b]) => lines.slice(a, b));
}
function atCalBody(row){ return atCalLines(row).map(g => g.join('\n')).join('\n'); }
//  패널의 과제 목록(지금 출처와 날짜). id 는 체크 상태의 열쇠, blk 는 불러올 블록.
//    이전 보고는 그날 보고를 되살린 것(atSavedParts: 새 보고는 메모와 줄, 옛 보고는 글 해석)이라 과제 미정 블록이 섞일 수 있고, 자유 메모는 메모 카드(memo)가 된다.
//    개인 일정은 같은 통상명칭 묶음(구조 26)의 과제를 카드 하나로 모은다(대표 과제 id, 기록은 목록 순서대로). 블록도 묶음 하나다.
function atPanelItems(){
  if(ATE.src === 'cal'){
    const all = atProjectsAll(), out = [], byKey = new Map();
    for(const r of atCalRows()){
      const p = r.key ? atCatResolve({ catId: r.key }, all, true) : null, k = p ? p.key : r.key;
      const had = k ? byKey.get(k) : null;
      if(had){ had.row.all = had.row.all.concat(r.all); had.row.kept = had.row.kept.concat(r.kept); continue; }
      const it = { id: 'c:' + k, row: Object.assign({}, r, p ? { key: k, name: p.name } : {}) };
      if(k) byKey.set(k, it);
      out.push(it);
    }
    for(const it of out) it.blk = { name: it.row.name, catId: it.row.key || null, hours: 0, text: atCalBody(it.row), raw: '' };
    return out;
  }
  const v = ATE.prev;
  if(v.loading || v.err || v.date !== ATE.srcDate || v.content == null) return [];
  const r = atSavedParts(v.row || { content: v.content }, atProjNames(), atProjectsAll());
  return (r.memo.trim() ? [{ id: 'p:memo', memo: r.memo }] : []).concat(r.blocks.map((b, i) => ({ id: 'p:' + i, blk: b })));
}
//  불러올 것: 체크한 과제의 블록. 자유 메모는 이전 보고의 메모 카드를 체크했을 때만 바꾼다(캘린더 불러오기는 사람이 쓴 메모를 건드리지 않는다).
function atLoadBlocks(){ return atPanelItems().filter(it => it.blk && ATE.checked.has(it.id)).map(it => Object.assign({}, it.blk)); }
function atLoadMemo(){ const it = atPanelItems().find(x => x.memo != null && ATE.checked.has(x.id)); return it ? it.memo : null; }
function atCheckAll(){ ATE.checked = new Set(atPanelItems().map(it => it.id)); }

//  payload 를 받아 보고 화면을 연다. 같은 날짜면(창이 앞으로 왔다, 메인 창에서 같은 날을 다시 눌렀다) 패널 출처와 과제 목록만 바꾸고 왼쪽 블록은 건드리지 않는다.
//  보고한 날도 바로 쓰기 화면으로 연다(회사 근태관리처럼, 2026-10-29 사용자). 보고한 글은 블록으로 되살린다. 고치지 않으면 보고한 글을 보는 것과 같다.
//  그날 임시 저장이 있으면 되살림 안내와 함께 그것으로 연다(v1 글 임시 저장은 블록으로 바꿔 연다).
function atEdOpen(raw){
  const p = atNormPayload(raw); if(!p) return;
  if(ATE.p && ATE.date === p.date){
    const before = new Set(atPanelItems().map(it => it.id));
    ATE.p.source = p.source; ATE.p.projects = p.projects; ATE.p.allProjects = p.allProjects; if(p.me) ATE.p.me = p.me;
    ATE.navPending = '';
    if(ATE.src === 'cal' && ATE.srcDate === ATE.date) for(const it of atPanelItems()) if(!before.has(it.id)) ATE.checked.add(it.id);   // 새로 생긴 과제만 체크해 둔다(사람이 끈 체크는 그대로)
    atPanelRender(); atSyncNav();
    //  과제 목록이 바뀌었을 수 있다(메인 창에서 새 과제를 만들거나 이름을 바꾸고 돌아왔다). 블록 내용은 그대로 두고
    //    과제 이름만 id 로 지금 이름에 맞춘 뒤(구조 22) 고르기 칸과 추가 메뉴, 색을 다시 그린다.
    //    지워졌거나 연결로 id 가 바뀐 과제의 블록은 과제 미정으로 돌린다(atBlocksDropDead).
    const dead = atBlocksDropDead(ATE.blocks, p.allProjects);
    if(atBlocksRename(ATE.blocks, p.allProjects) || dead){ atSortBlocks(); atOnEdit(); }
    atBlocksRender(); if(atAddShown()) atAddRender();
    if(!ATE.sending) atMsg('');
    return;
  }
  if(p.refresh) return;   // 다른 날짜의 늦은 새로고침 회신: 지금 보는 날짜를 바꾸지 않는다
  if(ATE.sending){ toast('보고하는 중입니다. 끝난 뒤에 다른 날짜를 여세요', 'warn'); return; }
  if(ATE.p) atDraftFlushNow();   // 날짜를 넘기기 전에 쓰던 글을 바로 임시 저장한다
  ATE.p = p; ATE.date = p.date; ATE.navPending = '';
  atIFmtLoad();   // 가져오기 서식은 계정별 기억(처음 블록도 이 서식으로 불러온다)
  atImpReset(p);
  clearTimeout(ATE.timer); ATE.timer = null;
  attDraftPrune();
  ATE.showErr = false; atAddOpen(false);
  ATE.base = atBaseBuild(p);
  atInitWaitArm();
  const names = p.projects.map(x => x.name), all = p.allProjects;
  let dr = attDraftGet(p.date);
  if(dr) dr = Object.assign({}, dr, dr.v === 1 ? (pr => ({ memo: pr.memo, blocks: atBlocksKnown(pr.blocks, all) }))(atParseReport(dr.text, names)) : { memo: dr.memo, blocks: atBlocksKnown(dr.blocks, all) });
  if(dr) dr.blocks = atSortedCopy(dr.blocks, names);
  if(dr && atSame(dr, ATE.base)){ attDraftDel(p.date); dr = null; }   // 처음 상태와 같은 임시 저장은 남길 까닭이 없다
  atApplyState(dr || ATE.base);
  ATE.savedAt = dr ? dr.savedAt : '';   // 임시 저장은 안내 없이 이어서 연다. 처음 상태로 돌리려면 [작성 취소](FEEDBACK-1118 항목 8)
  atDateRender();
  if(ATTENDWIN) atwTitleSync();   // 주간 탭이 보이는 동안 일간이 열렸으면 창 제목은 주간 그대로(R3)
  atPanelRender(); atSyncNav();
  atSetBusy(false); atMsg('');
  atBlocksRender();
  atOnEdit(false);
  const bx = $('#atList'); if(bx) bx.scrollTop = 0;
  atFocusFirst();
}
//  가져오기 패널을 처음 값으로: 출처는 설정 자동 가져오기를 따른다(이전 보고면 이전 보고, 그 밖은 개인 일정), 날짜는 그 출처의 처음 날짜
//    (개인 일정은 보는 날짜, 이전 보고는 전날, F26), 기본 옵션, 모두 체크(창을 열 때와 [작성 취소]). 이전 보고는 여기서 읽기 시작한다.
function atImpReset(p){
  const prev = atsGet('daily.auto') === 'prev';
  ATE.src = prev ? 'prev' : 'cal'; ATE.srcDate = prev ? addDays(p.date, -1) : p.date; ATE.srcAuto = true; ATE.opt = { event: true, todo: true, skip: true, desc: true };
  atCalCancel();
  if(prev) atPrevLoad(ATE.srcDate);
  atCheckAll();
}
//  이전 보고를 읽는 중인가(처음 블록을 기다린다). 읽기가 끝나면 atInitFill 이 한 번에 채운다.
function atInitPending(){ return ATE.src === 'prev' && !!ATE.prev.loading && ATE.prev.date === ATE.srcDate; }
//  보고 안 한 날의 처음 블록: 설정 자동 가져오기(docs/ATTEND-SETTINGS.md 2)를 따라 가져오기 처음 값으로 한 번 불러온 블록.
//    개인 일정, 이전 보고는 그 출처의 기본 체크 블록, 안 함은 없음. 이전 보고를 읽는 중이면 빈 목록(고정 과제도 아직 넣지 않는다, 출렁임 없음).
//    고정 과제(FEEDBACK-1118 항목 11, 2차)의 빈 0시간 블록은 여기서 더한다. 그래야 [작성 취소]와 열 때가 같은 처음 상태를 만든다.
//    블록이 이미 있는 과제(같은 id 나 이름)는 더하지 않는다(가져온 내용이 남는다). 순서는 atBaseBuild 가 과제 순서로 맞춘다.
function atInitBlocks(p){
  const auto = atsGet('daily.auto');
  if(auto === 'prev' && atInitPending()) return [];
  const out = auto === 'none' ? [] : atLoadBlocks(), pins = atPinLoad();
  if(!pins.size) return out;
  const ids = new Set(out.map(b => b.catId).filter(Boolean)), names = new Set(out.map(b => b.name).filter(Boolean));
  for(const x of atProjects()) if(atPinnable(x) && pins.has(x.key) && !ids.has(x.key) && !names.has(x.name)) out.push({ name: x.name, catId: x.key, hours: 0, text: '', raw: '' });
  return out;
}
/* ── 근태 보고 설정(docs/ATTEND-SETTINGS.md): 일간, 주간 편집 머리의 톱니 단추가 여는 창 하나 ──
 *  항목은 ATS_DEFS 한 곳에 둔다. 창은 이 목록으로 그리고 쓰는 곳은 atsGet(key) 로 읽는다. 새 설정은 한 줄 더한다.
 *  분류 이름표는 ATS_TABS(일간, 주간, 공통 순서). 항목이 하나도 없는 분류는 창에 나오지 않는다.
 *  저장은 tc_attSet:<계정> = { v:1, values: { key: 값 } } 하나(이 PC 계정별). 열람 창(PEER)은 읽지도 쓰지도 않는다.
 *  목록에 없는 키, 선택지에 없는 값은 기본값으로 읽는다. 저장에 weekly.form 이 없고 옛 입력 방식 기억(tc_awForm:<계정>)이 있으면
 *  처음 읽을 때 옮겨 담는다(옛 키는 지우지 않는다). store 는 지금 모두 'local'(서버 저장이 필요한 항목은 이 표시만 바꾼다).
 *  고르는 즉시 저장한다. 저장 단추, 설명 문구, 확인 창, 알림이 없다. */
const ATS_PREFIX = 'tc_attSet:';
const ATS_TABS = [['daily', '일간'], ['weekly', '주간'], ['common', '공통']];
const ATS_DEFS = [
  { key: 'daily.auto', tab: 'daily', label: '자동 가져오기', options: [['cal', '개인 일정'], ['prev', '이전 보고'], ['none', '미사용']], def: 'cal', store: 'local' },
  { key: 'weekly.form', tab: 'weekly', label: '입력 방식', options: [['free', '자유 입력'], ['blk', '과제별']], def: 'free', store: 'local' },
  { key: 'weekly.auto', tab: 'weekly', label: '자동 가져오기', options: [['daily', '일간 보고'], ['prev', '이전 보고'], ['none', '미사용']], def: 'daily', store: 'local' },
  { key: 'common.pin', tab: 'common', label: '고정 과제', kind: 'pin', store: 'local' },
];
//  kind 'pin' = 선택지 대신 고정 과제 단추(선택 n개). 값은 tc_attSet 이 아니라 고정 과제 저장(tc_attPin, atPinLoad, atPinSave) 하나에 둔다(7.3).
const ATS_MEM = new Map();   // localStorage 를 못 쓸 때 이 창 안의 기억(계정별 키)
const ATSET = { tab: 'daily' };   // 설정 창 상태(고른 분류). ATS 는 근태 취합이 쓴다
//  계정(docs/ATTEND-SETTINGS.md 7.3): 설정과 고정 과제는 이 함수 하나로 정한다. 메인 창과 브라우저는 rptDraftWho.
//    근태 창은 열린 일간(ATE.p.me)과 주간(ATW.ctx.me) 어느 쪽이든 아는 id(userId, 없으면 loginId)를 쓴다(보이는 쪽 먼저).
//    둘 다 모르면 빈 글자: 읽기는 기본값, 쓰기는 하지 않는다('me' 같은 임시 키로 쓰지 않는다).
function atPrefWho(){
  if(!ATTENDWIN) return rptDraftWho();
  const de = ATE.p && ATE.p.me, we = ATW.ctx && ATW.ctx.me;
  for(const me of (awShown() ? [we, de] : [de, we])){
    if(me && me.userId != null && String(me.userId) !== '') return String(me.userId);
    if(me && me.loginId) return String(me.loginId);
  }
  return '';
}
function atsWho(){ return atPrefWho(); }
function atsDef(key){ return ATS_DEFS.find(d => d.key === key) || null; }
function atsValid(d, v){ return !!d && Array.isArray(d.options) && typeof v === 'string' && d.options.some(o => o[0] === v); }
//  읽기: 저장소에 못 쓴 값(ATS_MEM)이 있으면 그것, 아니면 저장소. 깨진 저장은 빈 값(모두 기본값).
function atsRead(k){
  let o = null;
  if(ATS_MEM.has(k)) o = ATS_MEM.get(k);
  else { try{ const t = localStorage.getItem(k); o = t != null ? JSON.parse(t) : null; }catch(_){ o = null; } }
  return o && o.v === 1 && o.values && typeof o.values === 'object' && !Array.isArray(o.values) ? o.values : {};
}
function atsWrite(k, values){
  const v = { v: 1, values };
  try{ localStorage.setItem(k, JSON.stringify(v)); ATS_MEM.delete(k); }catch(_){ ATS_MEM.set(k, v); }
}
//  모든 항목의 지금 값(없거나 맞지 않으면 기본값). who 를 주지 않으면 atsWho().
function atsAll(who){
  const out = {};
  for(const d of ATS_DEFS) if(d.options) out[d.key] = d.def;
  if(PEER) return out;
  const w = who || atsWho(); if(!w) return out;   // 계정을 모르면 기본값(옮겨 담기도 하지 않는다)
  const k = ATS_PREFIX + w, vals = atsRead(k);
  for(const d of ATS_DEFS) if(atsValid(d, vals[d.key])) out[d.key] = vals[d.key];
  if(!Object.prototype.hasOwnProperty.call(vals, 'weekly.form')){
    let old = null; try{ old = localStorage.getItem(AW_FORM_PREFIX + w); }catch(_){}
    if(atsValid(atsDef('weekly.form'), old)){ out['weekly.form'] = old; atsWrite(k, Object.assign({}, vals, { 'weekly.form': old })); }
  }
  return out;
}
function atsGet(key, who){ return atsDef(key) ? atsAll(who)[key] : undefined; }
//  값 하나를 저장한다. 목록에 없는 키, 선택지에 없는 값은 쓰지 않는다(false). 저장에 있던 다른 값은 그대로 둔다.
function atsSet(key, val, who){
  const d = atsDef(key);
  if(PEER || !atsValid(d, val)) return false;
  const w = who || atsWho(); if(!w) return false;   // 계정을 모르면 쓰지 않는다
  const k = ATS_PREFIX + w;
  atsAll(w);   // 옛 키 옮겨 담기를 먼저
  atsWrite(k, Object.assign({}, atsRead(k), { [key]: val }));
  return true;
}
function atsTabsShown(){ return ATS_TABS.filter(t => ATS_DEFS.some(d => d.tab === t[0])); }
//  창 그리기: 왼쪽 분류(고른 것 하나), 오른쪽 그 분류의 항목 줄(항목 이름, 세로 라디오 선택지).
function atsRender(){
  const tabs = $('#atsTabs'), pane = $('#atsPane'); if(!tabs || !pane) return;
  atpClose(false);   // 고정 과제 팝업은 단추를 다시 그리기 전에 닫는다
  const list = atsTabsShown();
  if(!list.some(t => t[0] === ATSET.tab)) ATSET.tab = list.length ? list[0][0] : '';
  tabs.innerHTML = list.map(t => {
    const on = t[0] === ATSET.tab;
    return '<button type="button" class="ats-t' + (on ? ' on' : '') + '" role="tab" id="atsT-' + t[0] + '" data-atstab="' + t[0] + '" aria-selected="' + on + '" aria-controls="atsPane" tabindex="' + (on ? 0 : -1) + '">' + esc(t[1]) + '</button>';
  }).join('');
  pane.setAttribute('aria-labelledby', 'atsT-' + ATSET.tab);
  const vals = atsAll();
  pane.innerHTML = ATS_DEFS.filter(d => d.tab === ATSET.tab).map(d => {
    const id = 'atsK-' + d.key.replace(/\W/g, '-');
    if(d.kind === 'pin') return '<div class="ats-row"><div class="ats-k" id="' + id + '">' + esc(d.label) + '</div><div class="ats-opts">'
      + '<button type="button" class="fb-btn ats-pinb" id="atsPinBtn" aria-haspopup="dialog" aria-expanded="false" aria-labelledby="' + id + ' atsPinBtn"><span class="pv">' + atsPinText() + '</span>' + FB_CARET + '</button></div></div>';
    return '<div class="ats-row"><div class="ats-k" id="' + id + '">' + esc(d.label) + '</div><div class="ats-opts" role="radiogroup" aria-labelledby="' + id + '">'
      + d.options.map(o => {
        const on = o[0] === vals[d.key];
        return '<button type="button" class="ats-o" role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-atskey="' + esc(d.key) + '" data-atsval="' + esc(o[0]) + '"><i class="ats-dot" aria-hidden="true"></i>' + esc(o[1]) + '</button>';
      }).join('') + '</div></div>';
  }).join('');
}
//  톱니 단추(from = 'daily' | 'weekly'). 그 분류를 고른 채 연다. 닫으면(×, Esc, 바깥) 초점은 그 톱니로 돌아간다.
function atsShow(from){
  if(PEER) return;
  atpClose(false);
  const wk = from === 'weekly', g = $(wk ? '#awGear' : '#atGear');
  if(wk ? (!AWE.p || AWE.sending || AWE.busy) : (!ATE.p || ATE.sending)) return;
  ATSET.tab = wk ? 'weekly' : 'daily';
  atsRender();
  const ov = $('#atsModal'); if(!ov) return;
  if(g) ov.__returnTo = g;
  openModal(ov);
}
function atsFocus(sel){ const e = document.querySelector(sel); if(e) try{ e.focus({ preventScroll: true }); }catch(_){} }
function atsTabSet(tab){
  if(!atsTabsShown().some(t => t[0] === tab)) return;
  ATSET.tab = tab; atsRender();
  atsFocus('#atsTabs [data-atstab="' + tab + '"]');
}
//  선택지 고르기: 바로 저장하고 다시 그린다. 주간 입력 방식은 열린 주간 편집에 바로 적용한다(awSetForm).
function atsPick(key, val){
  if(!atsSet(key, val)) return;
  //  근태 창은 주간 편집이 숨어 있어도 살아 있으면 적용한다(docs/ATTEND-TABS.md, 일간 탭의 톱니에서 바꿔도). 숨은 채 그려도 들어올 때 글 칸 높이를 다시 맞춘다
  if(key === 'weekly.form' && (ATTENDWIN || awShown()) && AWE.p && AWE.form !== val) awSetForm(val);
  atsRender();
  atsFocus('#atsPane [data-atskey="' + key + '"][data-atsval="' + val + '"]');
}
//  키보드: 분류는 위아래(Home, End), 선택지는 라디오 그룹(방향키로 옮기며 고른다). Enter, Space 는 단추 누르기 그대로.
function atsKey(ev){
  const t = ev.target, d = t && t.dataset; if(!d) return;
  let n = -1;
  if(d.atstab){
    const list = atsTabsShown().map(x => x[0]), i = list.indexOf(d.atstab);
    if(ev.key === 'ArrowDown') n = (i + 1) % list.length;
    else if(ev.key === 'ArrowUp') n = (i - 1 + list.length) % list.length;
    else if(ev.key === 'Home') n = 0;
    else if(ev.key === 'End') n = list.length - 1;
    if(n < 0) return;
    ev.preventDefault(); atsTabSet(list[n]); return;
  }
  if(d.atskey){
    const def = atsDef(d.atskey); if(!def) return;
    const vals = def.options.map(o => o[0]), i = vals.indexOf(d.atsval), step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
    if(step) n = (i + step + vals.length) % vals.length;
    else if(ev.key === 'Home') n = 0;
    else if(ev.key === 'End') n = vals.length - 1;
    if(n < 0) return;
    ev.preventDefault(); atsPick(def.key, vals[n]);
  }
}
//  고정 과제 단추 글자: 선택 n개(n = 지금 고정 과제 수, 0 이면 선택 0개)
function atsPinText(){ return '선택 ' + atPinLoad().size + '개'; }
//  설정 창을 다시 그리지 않고 켬과 끔만 맞춘다(다른 창이 설정이나 고정 과제를 바꿨을 때, 고정 과제를 바꿨을 때). 출렁임 없음.
function atsPaint(){
  const pane = $('#atsPane'); if(!pane) return;
  const vals = atsAll();
  pane.querySelectorAll('[data-atskey][data-atsval]').forEach(b => {
    const on = vals[b.dataset.atskey] === b.dataset.atsval;
    if(b.getAttribute('aria-checked') !== String(on)){ b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  });
  const pv = pane.querySelector('#atsPinBtn .pv'); if(pv){ const t = atsPinText(); if(pv.textContent !== t) pv.textContent = t; }
}
function atsInit(){
  const ov = $('#atsModal'); if(!ov) return;
  ov.__focusFirst = () => ov.querySelector('#atsTabs .ats-t.on');
  ov.addEventListener('keydown', atsKey);
  ov.addEventListener('click', ev => {
    if(ev.target.closest && ev.target.closest('#atsPinBtn')){ if(ATP.pop) atpClose(true); else atpOpen(); return; }
    const b = ev.target.closest && ev.target.closest('[data-atstab], [data-atskey]'); if(!b) return;
    if(b.dataset.atstab) atsTabSet(b.dataset.atstab);
    else atsPick(b.dataset.atskey, b.dataset.atsval);
  });
  //  고정 과제 팝업 바깥: 누르거나 포커스가 바깥(단추 말고)으로 가면 팝업만 닫는다. 설정 창 배경을 눌렀으면 그 누름은 창을 닫지 않게 먹는다.
  document.addEventListener('pointerdown', ev => {
    ATP.eat = false;
    if(!ATP.pop) return;
    const t = ev.target;
    if(ATP.pop.contains(t) || (ATP.btn && ATP.btn.contains(t))) return;
    if(t === ov) ATP.eat = true;
    atpClose(false);
  }, true);
  document.addEventListener('click', ev => { if(ATP.eat && ev.target === ov){ ev.stopPropagation(); ev.preventDefault(); } ATP.eat = false; }, true);
  document.addEventListener('focusin', ev => {
    if(!ATP.pop) return;
    if(ATP.pop.contains(ev.target) || ev.target === ATP.btn) return;
    atpClose(false);
  });
  //  창 크기가 바뀔 때만 팝업 자리를 다시 잡는다(docs/POPUP-PLACEMENT.md)
  window.addEventListener('resize', () => { if(ATP.pop) atpPlace(true); });
  //  다른 창(근태 창과 메인 창)이 같은 저장소의 설정이나 고정 과제를 바꾸면 같은 다시 칠하기를 탄다(7.3). 이 창 안 기억(MEM)은 버린다.
  window.addEventListener('storage', ev => {
    const k = ev ? ev.key : null;
    if(k != null && !String(k).startsWith(AT_PIN_PREFIX) && !String(k).startsWith(ATS_PREFIX)) return;
    if(k == null){ AT_PIN_MEM.clear(); ATS_MEM.clear(); } else { AT_PIN_MEM.delete(k); ATS_MEM.delete(k); }
    atPinChanged();
  });
}
/* ── 고정 과제 팝업(7.2): 설정 창 공통 분류의 [선택 n개 ▾] 가 연다. 캘린더 보기 팝업(#fbPop 의 과제 절)과 같은 모양과 공용 고르기 목록(fbFill)을 쓰되
 *  상태는 ATP 하나(캘린더 보기의 FB 와 섞지 않는다). 머리 고정 과제와 ×, 과제 검색, 전체 선택, 전체 해제, 묶음별 체크 목록(휴가 묶음은 뺀다, 개수 열 없음).
 *  고르면 바로 고정 과제 저장(atPinSave)에 쓰고 atPinChanged 로 다시 칠한다. 열린 보고의 블록은 더하거나 빼지 않는다(다음에 여는 날, 주부터).
 *  자리는 열 때 한 번(단추 아래, 창 오른쪽을 넘으면 당김)과 창 크기가 바뀔 때. 목록은 팝업 안에서만 스크롤. Esc, 바깥 누르기는 팝업만 닫는다. */
const ATP = { pop: null, q: null, lb: null, items: [], act: -1, actId: null, btn: null, eat: false };
//  고를 수 있는 과제: 지금 보이는 보고(주간이면 주간, 아니면 일간)의 과제 목록에서 핀을 둘 수 있는 것. 비면 다른 쪽 목록
function atPinList(){
  const a = awShown() ? awProjects() : atProjects(), b = awShown() ? atProjects() : awProjects();
  return (a.length ? a : b).filter(atPinnable);
}
ATP.src = {
  idp: 'atpo-',
  rows(q){
    const pins = atPinLoad(), hit = atPinList().filter(x => !q || String(x.name).toLowerCase().includes(q));
    return catGroupWithHeads(hit, x => x.g).map(r => r.head ? Object.assign({ kind: 'head' }, r.head)
      : { kind: 'opt', id: r.item.key, name: r.item.name, n: null, dot: r.item.color, tip: r.item.name, on: pins.has(r.item.key) });
  },
  none(){ return atPinList().length ? '일치하는 과제 없음' : '과제 없음'; },
  canAll(){ const p = atPinLoad(); return atPinList().some(x => !p.has(x.key)); },
  canNone(){ return atPinLoad().size > 0; },
  toggle(id){ const p = atPinLoad(); if(p.has(id)) p.delete(id); else p.add(id); atPinSave(p); },
  setAll(on){ atPinSave(on ? new Set(atPinList().map(x => x.key)) : new Set()); },
  apply(){ atPinChanged(); },
};
function atpOpen(){
  const host = $('#atsModal'), btn = $('#atsPinBtn'); if(PEER || !host || !btn) return;
  atpClose(false);
  const pop = document.createElement('div');
  pop.className = 'fb-pop ats-pop'; pop.id = 'atsPinPop';
  pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '고정 과제');
  pop.innerHTML = popHeadHtml('고정 과제', '', 'vp-head') + fbListMarkup('atsPinList', '과제 검색', '고정 과제', false);
  host.appendChild(pop);
  Object.assign(ATP, { pop, q: pop.querySelector('.fb-q'), lb: pop.querySelector('.fb-opts'), items: [], act: -1, actId: null, btn });
  btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-controls', 'atsPinPop');
  pop.addEventListener('click', ev => { if(ev.target.closest('[data-popx]')){ atpClose(true); return; } fbListClick(ATP, ev.target); });
  pop.addEventListener('mousemove', ev => fbListHover(ATP, ev));
  pop.addEventListener('input', ev => { if(ev.target === ATP.q) fbListInput(ATP); });
  pop.addEventListener('keydown', ev => { if(ev.isComposing || ev.keyCode === 229) return; fbPopKey(ATP, ev, atpClose); });
  atpPlace(false);   // 채우기 전에 자리를 먼저(보기 팝업과 같다)
  fbFill(ATP, true);
  atpPlace(true);    // 채운 뒤 목록 높이를 한 번 정한다(검색해도 바꾸지 않는다)
  try{ ATP.q.focus({ preventScroll: true }); }catch(_){}
}
//  자리: 화면 기준(position:fixed). 단추 아래 4px, 폭 300(창 폭이 좁으면 좌우 8px), 창 오른쪽을 넘으면 당긴다. 목록 높이는 내용만큼, 아래 남은 자리까지(최소 96)
function atpPlace(sizeList){
  const pop = ATP.pop, btn = ATP.btn; if(!pop || !btn) return;
  const vw = document.documentElement.clientWidth || window.innerWidth || 800, vh = window.innerHeight || document.documentElement.clientHeight || 600;
  const r = btn.getBoundingClientRect(), w = Math.min(300, vw - 16);
  pop.style.width = w + 'px';
  pop.style.left = Math.round(Math.max(8, Math.min(r.left, vw - w - 8))) + 'px';
  pop.style.top = Math.round(r.bottom + 4) + 'px';
  if(sizeList && ATP.lb){
    ATP.lb.style.height = '0px';
    const fixed = pop.offsetHeight;
    ATP.lb.style.height = '';
    const cap = Math.max(96, Math.min(260, vh - r.bottom - 4 - fixed - 8));
    ATP.lb.style.height = Math.min(ATP.lb.scrollHeight || cap, cap) + 'px';
  }
}
function atpClose(ret){
  if(!ATP.pop) return;
  const btn = $('#atsPinBtn');
  ATP.pop.remove();
  Object.assign(ATP, { pop: null, q: null, lb: null, items: [], act: -1, actId: null, btn: null });
  if(btn){ btn.setAttribute('aria-expanded', 'false'); btn.removeAttribute('aria-controls'); if(ret) try{ btn.focus({ preventScroll: true }); }catch(_){} }
}
//  열린 팝업의 체크만 맞춘다(다시 그리지 않는다)
function atpPaint(){
  if(!ATP.pop) return;
  const pins = atPinLoad();
  ATP.items.forEach(o => { const on = String(pins.has(o.dataset.id)); if(o.getAttribute('aria-selected') !== on) o.setAttribute('aria-selected', on); });
  const a = ATP.pop.querySelector('[data-act="all"]'), n = ATP.pop.querySelector('[data-act="none"]');
  if(a) a.disabled = !ATP.src.canAll();
  if(n) n.disabled = !ATP.src.canNone();
}
/* ── 고정 과제(FEEDBACK-1118 항목 11, B 블록 핀): 블록 머리(시간 칸 왼쪽)와 [+ 과제 추가] 체크 목록 줄 끝의 핀 ──
 *  기억은 이 PC 계정별 localStorage(tc_attPin:<계정>, { v:1, ids:[과제 id] }). 읽을 때 지금 과제 목록에 없는 id 는 버린다(저장은 고치지 않는다).
 *  공용 데이터(docs/ATTEND-SETTINGS.md 7.3): 일간 블록 머리 핀, 일간과 주간 과제 추가 목록 핀, 주간 과제별 블록 핀, 설정 창 고정 과제 팝업이 모두
 *  atPinLoad, atPinSave 두 함수만 쓰고 사본을 들고 있지 않는다(AT_PIN_MEM 은 저장소를 못 쓸 때만). 계정은 atPrefWho 하나.
 *  어디서 바꾸든 atPinChanged 가 보이는 핀 단추, 설정 창 선택 n개, 열린 팝업 체크의 켬과 끔만 다시 칠한다.
 *  켜면 기억에 넣고 그 과제 블록이 없으면 빈 0시간 블록을 과제 순서 자리에 넣는다. 끄면 기억에서만 뺀다(블록은 그대로).
 *  휴가 묶음(g 2)은 핀이 없다. 핀이 없는 블록 머리와 줄도 같은 폭의 빈 자리를 둔다(출렁임 없음). 열람 창(PEER)은 읽지도 쓰지도 않는다. */
const AT_PIN_PREFIX = 'tc_attPin:';
const AT_PIN_MEM = new Map();   // localStorage 를 못 쓸 때 이 창 안의 기억(계정별 키)
const AT_PIN_SVG = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d="M9.8 1.5 14.5 6.2l-1.1 1.1-1-.3-2.6 2.6.2 2.9-1 1-2.6-2.6-3.3 3.3-.7-.7 3.3-3.3L3.1 7.6l1-1 2.9.2 2.6-2.6-.3-1z"/></svg>';
function atPinnable(x){ return !!x && !!x.key && x.g !== 2; }
//  who = 계정(없으면 atPrefWho), all = 과제 id 목록(없으면 일간과 주간 과제 목록을 합친 것). 계정을 모르면 빈 묶음
//    같은 통상명칭 묶음(구조 26)은 묶인 어느 과제 id 로 저장했든 대표 과제 id 하나로 읽는다(화면 목록의 key). 쓸 때는 읽은 묶음을 그대로 쓰므로 옛 id 는 빠진다.
function atPinLoad(who, all){
  if(PEER) return new Set();
  const w = who || atPrefWho(); if(!w) return new Set();
  const k = AT_PIN_PREFIX + w;
  let v = null;
  if(AT_PIN_MEM.has(k)) v = AT_PIN_MEM.get(k);
  else { try{ const s = localStorage.getItem(k); v = s != null ? JSON.parse(s) : null; }catch(_){ v = null; } }
  const ids = v && v.v === 1 && Array.isArray(v.ids) ? v.ids.map(String) : [];
  const repOf = new Map();
  for(const x of (all || atProjectsAll().concat(awProjectsAll()))) if(x && x.key && !repOf.has(x.key)) repOf.set(x.key, String(x.rep || x.key));
  return new Set(ids.filter(id => repOf.has(id)).map(id => repOf.get(id)));
}
//  쓰기: 저장소에 쓰고 이 창 안 기억은 버린다. 저장소를 못 쓸 때만 이 창 안 기억(AT_PIN_MEM)에 둔다. 계정을 모르면 쓰지 않는다
function atPinSave(set, who){
  if(PEER) return;
  const w = who || atPrefWho(); if(!w) return;
  const k = AT_PIN_PREFIX + w, v = { v: 1, ids: Array.from(set || []).map(String) };
  try{ localStorage.setItem(k, JSON.stringify(v)); AT_PIN_MEM.delete(k); }catch(_){ AT_PIN_MEM.set(k, v); }
}
//  과제 이름(핀 단추 aria-label): 일간과 주간 과제 목록에서 id 로
function atPinName(key){ const x = atProjects().find(p => p.key === key) || awProjects().find(p => p.key === key); return x ? atLabel(x.name, x.key) : ''; }
//  핀 단추 하나(x = 과제). 핀을 둘 수 없는 과제는 같은 폭의 빈 자리.
function atPinHtml(x, pins){
  if(!atPinnable(x)) return '<span class="at-pin ph" aria-hidden="true"></span>';
  const on = pins.has(x.key);
  return '<button type="button" class="at-pin' + (on ? ' on' : '') + '" data-pin="' + esc(x.key) + '" aria-pressed="' + on + '" title="' + (on ? '고정 풀기' : '고정') + '" aria-label="' + esc(atLabel(x.name, x.key)) + ' ' + (on ? '고정 풀기' : '고정') + '">' + AT_PIN_SVG + '</button>';
}
//  고정 과제가 바뀐 뒤 다시 칠하기 한 곳(7.3): 보이는 핀 단추(일간 블록 머리와 과제 추가 목록, 주간 과제별 블록과 과제 추가 목록),
//    설정 창의 선택 n개와 라디오, 열린 고정 과제 팝업의 체크. 켬과 끔만 고친다(다시 그리지 않는다).
function atPinChanged(){
  const pins = atPinLoad();
  document.querySelectorAll('#atBlocks button.at-pin[data-pin], #atAddList button.at-pin[data-pin], #awPaEd button.at-pin[data-pin], #awAddList button.at-pin[data-pin]').forEach(b => {
    const on = pins.has(b.dataset.pin);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    b.title = on ? '고정 풀기' : '고정'; b.setAttribute('aria-label', atPinName(b.dataset.pin) + ' ' + b.title);
  });
  atsPaint();
  atpPaint();
}
function atPinToggle(key){
  if(PEER || ATE.sending || !ATE.p) return;
  const x = atProjects().find(p => p.key === String(key)); if(!atPinnable(x)) return;
  const pins = atPinLoad(), on = !pins.has(x.key);   // pins 는 대표 과제 id(atPinLoad), 끄면 묶인 과제 id 도 저장에서 빠진다
  if(on) pins.add(x.key); else pins.delete(x.key);
  atPinSave(pins);
  if(on && !ATE.blocks.some(b => b.name === x.name)){
    const nb = { name: x.name, catId: x.key, hours: 0, text: '', raw: '' };
    ATE.blocks.push(nb);
    atAddApplied([nb]);   // [+ 과제 추가]로 넣을 때와 같은 길(순서, 블록과 체크 목록 다시 그리기, 임시 저장)
    const pb = [].find.call(document.querySelectorAll('#atAddList button.at-pin[data-pin]'), e => e.dataset.pin === x.key);
    if(pb && atAddShown()) try{ pb.focus({ preventScroll: true }); }catch(_){}
  }
  atPinChanged();
}
//  처음 상태(ATE.base, 고쳤는지 재는 기준): 보고한 날은 보고한 글(블록으로 되살린다)과 근태, 아니면 atInitBlocks 와 그날 개인 캘린더 근태(없으면 정근).
//    가져오기 패널이 처음 값이어야 한다(atImpReset 뒤에 부른다). 창을 열 때(atEdOpen)와 [작성 취소](atCancelDraft)가 같이 쓴다.
function atBaseBuild(p){
  const sv = p.saved, names = p.projects.map(x => x.name), svr = sv ? atSavedParts(sv, names, p.allProjects) : null;
  const base = svr ? { memo: svr.memo, blocks: svr.blocks, status: sv.status || '1', overtime: atOt(sv.overtime) }
                   : { memo: '', blocks: atInitBlocks(p), status: p.attend || '1', overtime: atOt(p.attendOt) };
  base.blocks = atSortedCopy(base.blocks, names);
  return base;
}
//  이전 보고 자동 가져오기(docs/ATTEND-SETTINGS.md 2): 처음 상태를 만들 때 그 보고를 읽는 중이면 기다림을 건다(보고 안 한 날만).
function atInitWaitArm(){
  ATE.initWait = (ATE.p && !ATE.p.saved && atsGet('daily.auto') === 'prev' && atInitPending()) ? { date: ATE.date, src: ATE.srcDate } : null;
}
//  읽기가 끝나면(없는 날, 오류 포함) 처음 상태를 다시 만들어 블록을 한 번에 채운다. 그 사이 손대지 않았으면 화면도 그것으로,
//    손댔거나 임시 저장으로 열었으면 처음 상태(고쳤는지 재는 기준, [작성 취소])만 바꾼다. 다만 블록을 하나도 넣지 않았으면 블록은 채운다.
//    그 사이 출처나 날짜를 바꿨거나 다른 날짜로 갔으면 하지 않는다.
function atInitFill(){
  const w = ATE.initWait; ATE.initWait = null;
  if(!w || !ATE.p || ATE.date !== w.date || ATE.p.saved || ATE.sending || ATE.src !== 'prev' || ATE.srcDate !== w.src) return;
  const fresh = !atDirty() && !atHasDraft(), nb = atBaseBuild(ATE.p);
  ATE.base = nb;
  if(fresh) atApplyState(nb);
  else if(!ATE.blocks.length && !atHasDraft()){ ATE.blocks = nb.blocks.map(b => Object.assign({}, b)); atSortBlocks(); }
  atBlocksRender(); atSyncNav();
  atOnEdit(fresh ? false : undefined);
  if(fresh){ const ae = document.activeElement; if(!ae || ae === document.body || ae.id === 'atAdd') atFocusFirst(); }
}
//  상태 하나(처음 상태나 임시 저장)를 화면 모델에 깐다: 근태 칸, 자유 메모, 블록(복사본, 캘린더 과제 순서, 과제 미정은 맨 끝).
function atApplyState(cur){
  atFillSelects(cur.status, cur.overtime);
  ATE.memo = cur.memo || '';
  ATE.blocks = cur.blocks.map(b => Object.assign({}, b));
  atSortBlocks();
}
//  날짜 머리와 그 옆 상태 이름(보낸 시각은 상태 이름의 title, atStateRender).
function atDateRender(){
  const de = $('#atEdDate'); if(de && ATE.p) de.innerHTML = atDateLabelHtml(ATE.date);
  atStateRender();
  atIntraRender();
}
//  [인트라넷에서 확인](보고한 날, 위젯만): 호스트가 인트라넷에 로그인해 그 달 근태관리 달력을 열고 그 날짜 칸으로 스크롤해 강조한다(읽기만).
//    회사 쪽 창은 호스트가 띄운다. 이 창은 여는 동안 단추만 잠그고 결과가 실패면 안내한다.
//    주간 편집 화면의 같은 단추(#awIntra, netcusViewWeek)도 아래 두 공용 함수(intraBtnRender, intraOpen)를 쓴다(같은 모양, 같은 문구, 같은 처리).
function intraBtnRender(b, show, opening, locked){
  if(!b) return;
  b.hidden = !show;
  b.disabled = !!(opening || locked);
  //  여는 동안 글자는 그대로(흐림만). 진행은 그 화면 안내 줄이 맡는다(intraOpen, docs/UI-SHIFT-FIX-1202.md 바쁨 단추)
}
const INTRA_OPENING_MSG = '인트라넷 여는 중…';
//  st = 상태를 담는 객체(ATE, AWE 의 intra 칸), render = 단추 다시 그리기, say = 그 화면의 안내 줄. 회신 { ok, error, marked }.
//    msgEl = 안내 줄 요소. 열리면 여는 동안 쓴 글을 그 전 글로 되돌린다(그 사이 다른 글이 섰으면 그대로 둔다).
async function intraOpen(cmd, payload, st, render, say, msgEl){
  const prev = msgEl ? { t: msgEl.textContent, c: msgEl.className, ti: msgEl.getAttribute('title') } : null;
  st.intra = true; render(); say(INTRA_OPENING_MSG, 'busy');
  let r = null;
  try{ r = await hostRequest(cmd, payload, 90000); }catch(_){ r = null; }
  st.intra = false; render();
  if(r && r.ok){
    if(prev && msgEl.textContent === INTRA_OPENING_MSG){ msgEl.textContent = prev.t; msgEl.className = prev.c; if(prev.ti != null) msgEl.setAttribute('title', prev.ti); else msgEl.removeAttribute('title'); }
    return;
  }
  const e = r && typeof r.error === 'string' ? r.error : '';
  say(e === 'busy' ? '회사 사이트에서 다른 작업을 하는 중입니다. 잠시 뒤 다시 누르세요.'
    : e === 'no-creds' ? '회사 사이트 로그인 정보가 없습니다. 설정에서 저장한 뒤 다시 누르세요.'
    : e === 'unverified' ? '회사 사이트 로그인 정보가 확인되지 않았습니다. 설정에서 확인한 뒤 다시 누르세요.'
    : e === 'login' ? '회사 사이트 로그인에 실패했습니다. 설정에서 로그인 정보를 확인하세요.'
    : '인트라넷 화면을 열지 못했습니다. 다시 누르세요.', 'err');
}
async function atIntraClick(){
  if(!HOST || !ATE.p || !ATE.p.saved || ATE.sending || ATE.intra) return;
  const date = ATE.date, [y, m, d] = date.split('-').map(Number);
  await intraOpen('netcusViewMonth', { y, m, d }, ATE, atIntraRender, atMsg, $('#atMsg'));
}
function atIntraRender(){
  intraBtnRender($('#atIntra'), !!(HOST && ATE.p && ATE.p.saved), ATE.intra, ATE.sending);
}
//  근태(ATTEND_STATUS 에서 숨긴 값 ATTEND_STATUS_HIDDEN 을 뺀 것, 기본 정근)와 초과시간(없음, +1~+11시간). 값이 목록에 없으면 정근.
//    지금 값이 숨긴 값이면(그 값으로 보낸 날) 그 option 만 그날 넣는다. 이 화면에는 미기록이 없다(2026-10-29 사용자). 보고서 창 레일의 미기록은 그대로다.
function atFillSelects(status, overtime){
  const st = $('#atStatus'), ot = $('#atOt'); if(!st || !ot) return;
  const sv = ATTEND_STATUS_SET.has(String(status)) ? String(status) : '1';
  st.innerHTML = ATTEND_STATUS.filter(s => s.v === sv || !ATTEND_STATUS_HIDDEN.has(s.v)).map(s => '<option value="' + s.v + '"' + (s.v === sv ? ' selected' : '') + '>' + esc(s.label) + '</option>').join('');
  const n = atOt(overtime);
  ot.innerHTML = Array.from({ length: 12 }, (_, i) => '<option value="' + i + '"' + (i === n ? ' selected' : '') + '>' + (i === 0 ? '없음' : '+' + i + '시간') + '</option>').join('');
  st.value = sv; ot.value = String(n);
}
/* ── 과제 블록 그리기와 고치기(결정 12, 2026-10-29 사용자 2차) ──
 *  구조가 바뀔 때(열기, 추가, 지우기, 과제 고르기, 불러오기, 초기화)만 통째로 다시 그린다. 글과 시간 입력은 모델만 고치고(포커스와 커서를 지킨다)
 *  그 블록의 빨간 표시와 상태 줄만 고친다. 사람이 적은 글(과제명, 내용)은 esc 와 value 로만 넣는다.
 *  ★ 순서는 사람이 정하지 않는다(▲ ▼ 없음). 늘 캘린더 과제 순서(payload.projects)이고 과제 미정 블록은 맨 끝이다(atSortBlocks). */
//  다시 재거나 갈아 끼우는 동안 el 의 높이가 지금보다 낮아지지 않게 잠근다. 돌려준 함수로 푼다(원래 inline min-height 로).
//  스크롤 칸 내용이 한순간 줄면 브라우저가 scrollTop 을 0 으로 내리므로, 줄지 않게 하는 것이 이 도우미의 일이다.
function holdHeight(el){ if(!el) return () => {}; const keep = el.style.minHeight; el.style.minHeight = el.offsetHeight + 'px'; return () => { el.style.minHeight = keep; }; }
//  글 칸을 내용 높이로. 재려고 접는 동안 칸을 감싼 부모 높이를 잠근다. extra = 테두리 보정(ceGrow 2).
function taGrow(t, extra){ if(!t) return; const release = holdHeight(t.parentElement); t.style.height = 'auto'; const h = t.scrollHeight; if(h > 0) t.style.height = (h + (extra || 0)) + 'px'; release(); }
function atGrow(t){ taGrow(t, 0); }
function atGrowAll(){ document.querySelectorAll('#atBlocks textarea[data-bt], #atBlocks textarea[data-memo]').forEach(atGrow); }
//  빨간 블록: 과제 미정은 늘, 그 밖은 보내기를 한 번 막은 뒤부터 보인다(쓰는 중에 시간 0 을 나무라지 않는다).
function atBlockShowProblem(b){ return (!b.name || ATE.showErr) ? atBlockProblem(b, ATE.blocks) : ''; }
//  시간 칸이 까닭인가(범위 밖): 그때는 시간 칸 테두리도 빨갛다. 0시간은 막지 않는다(구조 22).
function atHoursBad(b){ return !!b.name && !!atBlockShowProblem(b) && !atHoursOk(b.hours); }
//  캘린더 과제 순서로 정렬한다(안정 정렬). 캘린더에 없는 이름은 그 뒤, 과제 미정은 맨 끝. 자리가 바뀐 블록 객체들을 돌려준다(반짝임).
function atSortedCopy(blocks, names){
  const order = new Map((names || []).map((n, i) => [n, i]));
  const key = b => !b.name ? 2e6 : order.has(b.name) ? order.get(b.name) : 1e6;
  return (blocks || []).map((b, i) => ({ b, i })).sort((x, y) => (key(x.b) - key(y.b)) || (x.i - y.i)).map(x => x.b);
}
function atSortBlocks(){
  const before = ATE.blocks.slice();
  ATE.blocks = atSortedCopy(before, atProjNames());
  return ATE.blocks.filter((b, i) => before[i] !== b);
}
//  추가되었거나 정렬로 자리가 바뀐 블록을 0.6초 반짝인다(--accent-soft).
function atFlash(objs){
  for(const o of objs || []){
    const i = ATE.blocks.indexOf(o), el = i >= 0 ? document.querySelector('#atBlocks .at-blk[data-bi="' + i + '"]') : null;
    if(!el) continue;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), AT_FLASH_MS);
  }
}
function atBlocksRender(){
  const box = $('#atBlocks'); if(!box) return;
  const ae = document.activeElement, keep = (ae && box.contains(ae)) ? atFocusKey(ae) : null;
  const projs = atProjects(), used = new Set(ATE.blocks.map(b => b.name).filter(Boolean)), n = ATE.blocks.length, pins = atPinLoad();
  //  맨 위 자유 메모: 과제와 상관없는 글(예: 외근 표시). 과제, 시간, ✕ 가 없고 비어 있어도 된다. 보낼 때 맨 앞에 붙는다.
  const memoHtml = '<div class="at-blk at-memo"><div class="at-bh"><span class="at-bn">자유 메모</span></div>'
    + '<textarea class="at-bt" data-memo="1" spellcheck="false" rows="1" aria-label="자유 메모" placeholder="예: * 대전 출장"></textarea></div>';
  //  머리 순서: [색 점] [과제명] (오른쪽으로) [시간 칸] 시간 [✕]. 과제명은 글자라 고칠 수 없다(자물쇠 표시는 번잡해서 뺐다, 2026-10-29 사용자)
  const release = holdHeight(box);   // 새 글 칸이 접힌 채 레이아웃을 강제해도 내용 높이가 줄지 않게
  box.innerHTML = memoHtml + (n ? ATE.blocks.map((b, i) => {
    const pr = atBlockShowProblem(b), lab = b.name ? atLabel(b.name, b.catId) : '과제 미정';
    const head = b.name
      ? '<i class="at-dot" style="background:' + atProjColor(b.name) + '" aria-hidden="true"></i><span class="at-bn"' + atIdentAttr(b.name, b.catId, lab) + '>' + esc(lab) + '</span>' + atGroupBadge(b.catId)
      : '<select class="at-bpick" data-bpick="' + i + '" aria-label="과제 고르기"><option value="">과제를 고르세요</option>'
        + projs.filter(x => !used.has(x.name)).map(x => '<option value="' + esc(x.name) + '">' + esc(atLabel(x.name, x.key)) + '</option>').join('') + '</select>';
    return '<div class="at-blk' + (pr ? ' bad' : '') + '" data-bi="' + i + '">'
      + '<div class="at-bh">' + head
      + '<span class="at-bhr">' + atPinHtml(b.name ? projs.find(x => x.name === b.name) : null, pins) + '<input type="number" min="0" max="24" step="0.5" class="at-bhn' + (atHoursBad(b) ? ' bad' : '') + '" data-bh="' + i + '" inputmode="decimal" autocomplete="off" value="' + esc(atHoursText(b.hours)) + '"'
      + ' title="숫자를 쓰거나 칸 안 오른쪽 화살표로 0.5시간씩" aria-label="' + esc(lab) + ' 시간">시간</span>'
      + '<button type="button" class="at-bx" data-bx="' + i + '" title="블록 지우기" aria-label="' + esc(lab) + ' 블록 지우기">✕</button></div>'
      + '<textarea class="at-bt" data-bt="' + i + '" spellcheck="false" rows="2" aria-label="' + esc(lab) + ' 내용"></textarea>'
      + '<div class="at-bmsg' + (pr ? '' : ' hidden') + '" data-bmsg="' + i + '" role="alert"><span class="at-bmsg-i" aria-hidden="true">!</span><span data-bmsgt>' + esc(pr) + '</span></div></div>';
  }).join('') : '');   // 블록이 없으면 아무것도 쓰지 않는다([+ 과제 추가]가 바로 아래에 있다, 2026-10-29 사용자)
  //  내용은 value 로 넣는다(textarea 안에 글을 넣으면 맨 앞 줄바꿈 하나를 HTML 이 먹는다).
  box.querySelectorAll('textarea[data-bt]').forEach(t => { t.value = ATE.blocks[Number(t.dataset.bt)].text; atGrow(t); });
  const mt = box.querySelector('textarea[data-memo]'); if(mt){ mt.value = ATE.memo; atGrow(mt); }
  release();
  if(ATE.sending) box.querySelectorAll('input, select, textarea, button').forEach(e => { e.disabled = true; });
  if(keep) atFocusRestore(keep);
  atStatRender();
  //  체크 목록(#atAddMenu)은 따라가지 않는다. 열 때 한 번 정한 자리에 둔다(docs/POPUP-PLACEMENT.md)
  waRefresh();   // 다시 그린 본문(작성 보조의 고칠 본문은 초점이 돌아오면 다시 잡힌다)
}
//  다시 그린 뒤 포커스를 같은 자리로(같은 블록의 같은 칸, 글이면 커서까지).
function atFocusKey(el){
  for(const k of ['bt', 'memo', 'bh', 'bpick', 'bx']) if(el.dataset && el.dataset[k] != null) return { k, i: el.dataset[k], s: el.selectionStart, e: el.selectionEnd };
  return null;
}
function atFocusRestore(f){
  const attr = { bt: 'data-bt', memo: 'data-memo', bh: 'data-bh', bpick: 'data-bpick', bx: 'data-bx' }[f.k];
  const el = document.querySelector('#atBlocks [' + attr + '="' + f.i + '"]');
  if(!el || el.disabled) return;
  try{ el.focus({ preventScroll: true }); if((f.k === 'bt' || f.k === 'memo') && f.s != null) el.setSelectionRange(f.s, f.e); }catch(_){}
}
//  블록 i 의 첫 칸(미정이면 고르기 칸, 아니면 what = 'text' 내용 칸 | 'hours' 시간 칸).
function atFocusBlock(i, what){
  const sel = document.querySelector('#atBlocks [data-bpick="' + i + '"]')
    || document.querySelector('#atBlocks [' + (what === 'hours' ? 'data-bh' : 'data-bt') + '="' + i + '"]');
  if(sel) try{ sel.focus(); if(sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' }); }catch(_){}
}
function atFocusFirst(){
  const t = document.querySelector('#atBlocks textarea[data-bt], #atBlocks select[data-bpick]');
  try{ if(t){ t.focus({ preventScroll: true }); if(t.setSelectionRange) t.setSelectionRange(0, 0); } else { const a = $('#atAdd'); if(a) a.focus({ preventScroll: true }); } }catch(_){}
}
//  블록 하나의 빨간 표시와 안내만 고친다(입력 중에는 통째로 다시 그리지 않는다).
function atBlockMark(i){
  const b = ATE.blocks[i], el = document.querySelector('#atBlocks .at-blk[data-bi="' + i + '"]'); if(!b || !el) return;
  const pr = atBlockShowProblem(b);
  el.classList.toggle('bad', !!pr);
  const h = el.querySelector('[data-bh]'); if(h) h.classList.toggle('bad', atHoursBad(b));
  const m = el.querySelector('[data-bmsg]'); if(m){ const t = m.querySelector('[data-bmsgt]'); if(t) t.textContent = pr; m.classList.toggle('hidden', !pr); }
}
//  상태 줄: 합계 시간(범위 밖 시간은 세지 않는다). 과제 수는 블록이 보이니 쓰지 않는다. 합계 검사와 색은 하지 않는다(2026-10-29 사용자).
function atStatRender(){
  const sum = ATE.blocks.reduce((a, b) => a + (atHoursOk(b.hours) ? b.hours : 0), 0);
  const H = $('#atHours'); if(H) H.innerHTML = '합계 <b>' + (Math.round(sum * 100) / 100) + '</b>시간';
  atStateRender();
}
/* ── 시간 칸: 글 칸(숫자 칸의 돌림 단추와 휠 바꿈이 없다). ↑ ↓ 는 0.5, Shift 와 함께 1, 0~24 로 묶는다. 칸을 떠나면 0.5 단위로 맞춘다 ── */
//  '7.5', '8', '7,5' 를 숫자로. 빈 칸은 0, 숫자가 아니면 null(그때 모델은 앞 값 그대로다).
function atHoursParse(v){
  const t = String(v == null ? '' : v).trim().replace(',', '.');
  if(!t) return 0;
  return /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : null;
}
function atHoursInput(el){
  const i = Number(el.dataset.bh), b = ATE.blocks[i]; if(!b) return;
  const v = atHoursParse(el.value);
  if(v != null) b.hours = v;
  atBlockMark(i); atOnEdit();
}
function atHoursBlur(el){
  const i = Number(el.dataset.bh), b = ATE.blocks[i]; if(!b) return;
  const v = atHoursParse(el.value);
  const h = v == null ? b.hours : Math.round(v * 2) / 2;   // 숫자가 아니면 앞 값으로 되돌린다
  const changed = h !== b.hours;
  b.hours = h; el.value = atHoursText(h);
  atBlockMark(i);
  if(changed) atOnEdit(); else atStatRender();
}
//  키보드 ↑ ↓ 로 시간 올리고 내리기(0.5 단위로 맞춘 뒤 0~24 로 묶는다). 마우스는 칸 안 화살표(기본 숫자 칸)를 쓴다.
//    휠로는 바꾸지 않는다(목록을 스크롤하다 값이 바뀐다, 아래 wheel 처리기).
function atHoursStep(i, d){
  const b = ATE.blocks[i], el = document.querySelector('#atBlocks input[data-bh="' + i + '"]'); if(!b || ATE.sending) return;
  const cur = el ? atHoursParse(el.value) : null, base = Math.round((cur == null ? b.hours : cur) * 2) / 2;
  const h = Math.max(0, Math.min(24, base + d));
  b.hours = h; if(el) el.value = atHoursText(h);
  atBlockMark(i); atOnEdit();
}
function atHoursKey(el, ev){
  if(ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
  ev.preventDefault();
  const step = ev.shiftKey ? 1 : 0.5;
  atHoursStep(Number(el.dataset.bh), ev.key === 'ArrowUp' ? step : -step);
}
function atBlockRemove(i){
  if(ATE.sending || !ATE.blocks[i]) return;
  ATE.blocks.splice(i, 1);
  atBlocksRender();
  if(ATE.blocks.length) atFocusBlock(Math.min(i, ATE.blocks.length - 1)); else { const a = $('#atAdd'); if(a) try{ a.focus(); }catch(_){} }
  atOnEdit();
}
//  과제 미정 블록에 과제를 고른다. 원래 머리 줄(캘린더에 없던 이름)이 내용 첫 줄이면 지운다. 이미 블록이 있는 과제는 고를 수 없다.
//    고르면 캘린더 순서 자리로 옮긴다(반짝임).
function atBlockPick(i, name){
  const b = ATE.blocks[i];
  if(ATE.sending || !b || b.name || !name || ATE.blocks.some(x => x.name === name) || !atProjNames().includes(name)) return;
  b.name = name; b.catId = atProjKey(name);   // 고른 과제의 id 를 싣는다(구조 22)
  if(b.raw){ const ls = b.text.split('\n'); if(ls[0] === b.raw) b.text = atBodyNorm(ls.slice(1).join('\n')); }
  b.raw = '';
  const moved = atSortBlocks();
  atBlocksRender();
  atFlash(moved.includes(b) ? moved : moved.concat([b]));
  atFocusBlock(ATE.blocks.indexOf(b), 'text');
  atOnEdit();
}
/* ── [+ 과제 추가] 체크 목록(일간, 주간과 같은 모양): 체크 = 그 과제의 블록이 있음 ──
 *  체크하면 캘린더 순서 자리에 0시간 빈 블록이 생기고, 체크를 풀면 그 블록이 내용(글, 시간)이 있어도 바로 지워진다
 *  (2026-11-30 사용자: 본인이 뺀 것이니 잠그지도, 묻지도, 되돌리기 알림도 두지 않는다). [전체 해제]만 빈 블록만 지운다. 열어 둔 채 이어서 고른다. */
//  체크 목록 한 줄(일간, 주간 공용). attr = 과제 이름을 담는 data 속성 이름, 긴 이름은 두 줄까지(.cat-nm, 그린 뒤 atCkFit 이 catFitName), 묶인 과제 줄은 자르지 않는다
//    머리는 늘 통상명칭이다(0.32.0). 같은 통상명칭 묶음(구조 26, 시안 B)은 통상명칭 아래 작은 줄로 묶인 과제의 화면 이름을 하나씩 보인다(공식 순서).
//    과제가 하나뿐인 묶음은 표시 이름이 있으면 같은 모양의 아래 줄 하나로 보이고, 없으면 보통 줄이다.
function atCkItem(x, attr, checked){
  const lb = esc(atLabel(x.name, x.key)), sub = atCkSubHtml(x);
  const nm = '<span class="cat-nm" data-full="' + lb + '" title="' + lb + '">' + lb + '</span>';
  return '<button type="button" class="at-mi aw-mi' + (sub ? ' at-mg' : '') + '" role="menuitemcheckbox" aria-checked="' + !!checked + '" ' + attr + '="' + esc(x.name) + '">'
    + '<span class="aw-ck" aria-hidden="true">✓</span><i class="at-dot" style="background:' + x.color + '" aria-hidden="true"></i>'
    + (sub ? '<span class="at-gw">' + nm + '<span class="at-gm">' + sub + '</span></span>' : nm) + '</button>';
}
//  체크 줄의 아래 줄(HTML, 없으면 ''). 묶음은 묶인 과제마다 한 줄인데, 화면 이름이 머리(통상명칭)와 같아지는 줄(표시 이름이 빈 과제)은
//    대신 계약명을 더 흐린 글자(.at-gc)로 보인다. 계약명도 비면 이름 그대로다. 과제가 하나뿐이면 표시 이름 한 줄(머리와 같거나 비면 없음).
function atCkSubHtml(x){
  const mem = Array.isArray(x.mem) && x.mem.length > 1 ? x.mem : null, head = atGroupKey(x.name);
  if(!mem){ const idn = identNorm(x.ident); return idn && idn !== head ? '<span>' + esc(idn) + '</span>' : ''; }
  return mem.map(m => {
    const n = projName(m.name, m.ident), ctr = String(m.ctr == null ? '' : m.ctr).trim();
    return n.trim() === head && ctr ? '<span class="at-gc">' + esc(ctr) + '</span>' : '<span>' + esc(n) + '</span>';
  }).join('');
}
//  과제 추가 찾기: 통상명칭, 표시 이름(과제가 하나뿐인 묶음), 묶인 과제의 화면 이름(일간, 주간 공용). q = 소문자 찾을 글
function atCkHit(x, q){ return !q || [String(x.name), identNorm(x.ident)].concat(atMemNames(x.mem)).some(n => n.toLowerCase().includes(q)); }
//  체크 목록에 묶음 머리를 끼운다(일간, 주간 공용). 머리는 data-addname 이 없는 div 라 체크, 전체 선택, 해제, Enter 대상이 아니다.
function atCkGrouped(list, itemHtml){
  return catGroupWithHeads(list, x => x.g).map(r => r.head ? catGroupHeadHtml(r.head.g, r.head.n, 'at-grp') : itemHtml(r.item)).join('');
}
function atCkFit(L){ try{ if(L && typeof catFitNames === 'function') catFitNames(L); }catch(_){} }
const atBlockEmpty = b => !String(b.text || '').trim() && !b.hours;
function atAddShown(){ const m = $('#atAddMenu'); return !!m && !m.classList.contains('hidden'); }
//  자리: [+ 과제 추가] 줄의 오른쪽 끝에 맞춘 화면 기준(fixed) 상자. 스크롤 칸에 잘리지 않고, 아래가 좁으면 줄 위로 연다.
//  ★ 열 때(atAddOpen)와 창 크기가 바뀔 때만 부른다(docs/POPUP-PLACEMENT.md). 고르는 동안 블록이 늘거나 줄어 [+ 과제 추가] 줄이 움직여도,
//    목록이 스크롤돼도 다시 붙이지 않는다(FEEDBACK-1126 F5: 고를 때마다 목록이 밀렸다). 넘치는 과제는 상자 안에서 스크롤한다.
function atAddPlace(){
  const m = $('#atAddMenu'), w = $('#atAddWrap'); if(!m || !w || m.classList.contains('hidden')) return;
  const r = w.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight || 600, vw = window.innerWidth || document.documentElement.clientWidth || 800;
  const W = Math.min(300, vw - 16), H = 360, below = vh - r.bottom - 12, above = r.top - 12;
  m.style.width = W + 'px';
  m.style.left = Math.max(8, Math.min(r.right - W, vw - W - 8)) + 'px';
  if(below >= Math.min(H, 260) || below >= above){
    m.style.bottom = 'auto'; m.style.top = Math.max(8, Math.min(r.bottom + 4, vh - 160)) + 'px'; m.style.maxHeight = Math.max(160, Math.min(H, below)) + 'px';
  } else {
    m.style.top = 'auto'; m.style.bottom = Math.max(8, vh - r.top + 4) + 'px'; m.style.maxHeight = Math.max(160, Math.min(H, above)) + 'px';
  }
}
function atAddOpen(on){
  const m = $('#atAddMenu'), b = $('#atAdd'); if(!m) return;
  if(on && (ATE.sending || !ATE.p)) return;
  m.classList.toggle('hidden', !on);
  if(b) b.setAttribute('aria-expanded', String(!!on));
  if(!on) return;
  const q = $('#atAddQ'); if(q) q.value = '';
  const w = $('#atAddWrap'); try{ if(w) w.scrollIntoView({ block: 'nearest' }); }catch(_){}   // [+ 과제 추가] 줄이 스크롤 밖에 있지 않게
  atAddPlace();
  atAddRender();
  if(q) try{ q.focus({ preventScroll: true }); }catch(_){}
}
function atAddRender(){
  const L = $('#atAddList'); if(!L) return;
  const qe = $('#atAddQ'), q = (qe ? qe.value : '').trim().toLowerCase();
  const byName = new Map(ATE.blocks.filter(b => b.name).map(b => [b.name, b]));
  const list = atProjects().filter(x => atCkHit(x, q)), pins = atPinLoad();
  //  줄 = 체크 줄(주간과 같은 atCkItem) + 줄 끝 고정 핀(항목 11). 핀은 체크 줄 밖이라 눌러도 체크가 바뀌지 않는다.
  L.innerHTML = list.length ? atCkGrouped(list, x => { const b = byName.get(x.name); return '<div class="at-mrow">' + atCkItem(x, 'data-addname', !!b) + atPinHtml(x, pins) + '</div>'; })
    : '<div class="at-none">' + (atProjects().length ? '맞는 과제가 없습니다.' : '내 과제가 없습니다.') + '</div>';
  atCkFit(L);
}
//  블록 목록이 바뀐 뒤: 순서 정렬, 블록 목록만 다시 그리고(반짝임) 체크 목록도 다시 그린다. 메뉴는 닫지 않는다.
function atAddApplied(added){
  const moved = atSortBlocks();
  atBlocksRender();
  if(added.length) atFlash(moved.concat(added.filter(x => !moved.includes(x))));
  atAddRender();   // 자리는 그대로(열 때 정했다)
  atOnEdit();
}
function atAddPick(name){
  if(ATE.sending || !ATE.p || !name || !atProjNames().includes(name)) return;
  const cur = ATE.blocks.find(b => b.name === name), added = [];
  if(cur) ATE.blocks.splice(ATE.blocks.indexOf(cur), 1);   // 내용이 있어도 지운다(✕ 와 같다, 2026-11-30)
  else { const nb = { name, catId: atProjKey(name), hours: 0, text: '', raw: '' }; ATE.blocks.push(nb); added.push(nb); }
  atAddApplied(added);
  const it = [].find.call(document.querySelectorAll('#atAddList [data-addname]'), x => x.dataset.addname === name); if(it) try{ it.focus({ preventScroll: true }); }catch(_){}
}
//  [전체 선택] [전체 해제]: 지금 목록에 보이는 과제(검색어로 거른 것)에만. 전체 해제는 빈 블록만 지운다(한 줄씩 풀 때와 달리 내용 있는 블록은 둔다).
function atAddAll(on){
  if(ATE.sending || !ATE.p) return;
  const names = [].map.call(document.querySelectorAll('#atAddList [data-addname]'), b => b.dataset.addname).filter(n => atProjNames().includes(n));
  const added = [];
  if(on){ for(const n of names) if(!ATE.blocks.some(b => b.name === n)){ const nb = { name: n, catId: atProjKey(n), hours: 0, text: '', raw: '' }; ATE.blocks.push(nb); added.push(nb); } if(!added.length) return; }
  else { const keep = ATE.blocks.filter(b => !(names.includes(b.name) && atBlockEmpty(b))); if(keep.length === ATE.blocks.length) return; ATE.blocks = keep; }
  atAddApplied(added);
}
//  [내 과제 열기]: 근태 창은 메인 창의 내 과제 창을 연다(attendCatNew, 호스트가 메인 창을 앞으로 가져온다).
//    고치고 이 창으로 돌아오면 새로고침(attendNav refresh)이 과제 목록을 바꾼다. 브라우저는 같은 화면에서 내 과제 창만 연다.
function atCatNew(){
  atAddOpen(false);
  if(ATTENDWIN){ hpost({ cmd: 'attendCatNew' }); return; }
  if(typeof openCatModal === 'function') openCatModal();   // 내 과제 창만(과제 추가 창은 사용자가 그 안에서 연다)
}
/* ── [작성 취소](FEEDBACK-1118 항목 8, ATTEND-DAILY-STATES 4, 4-1): [전체 초기화] 자리의 글자 단추 ──
 *  고친 것이 있거나 그날 임시 저장이 있을 때만 눌린다. 묻지 않고 그날 임시 저장을 지우고, 가져오기 패널을 처음 값으로 되돌린 뒤
 *  처음 상태를 그 순간 다시 계산해(atBaseBuild, 창을 열 때와 같은 함수) 화면에 깐다. 작성 중은 미보고로, 수정 중은 완료로 간다. 되살리기는 없다. */
function atHasDraft(){ return !!ATE.p && (!!ATE.savedAt || !!attDraftGet(ATE.date)); }
function atCancelDraft(){
  if(!ATE.p || ATE.sending || !(atDirty() || atHasDraft())) return;
  clearTimeout(ATE.timer); ATE.timer = null;
  attDraftDel(ATE.date); ATE.savedAt = '';
  atImpReset(ATE.p);
  ATE.base = atBaseBuild(ATE.p);
  atInitWaitArm();
  ATE.showErr = false; atAddOpen(false);
  atApplyState(ATE.base);
  atPanelRender(); atSyncNav();
  atBlocksRender();
  atMsg('');
  atOnEdit(false);
}
//  머리 상태(날짜 옆 흐린 글자)와 [작성 취소] 잠금. 고친 것이나 임시 저장이 있으면 보고한 날 "수정 중", 아니면 "작성 중".
//    그 밖에 보고한 날 "완료", 보고 안 한 날 빈칸. title = 보낸 시각과 임시 저장 시각(날짜 포함, 없으면 빈 값).
function atStateRender(){
  const el = $('#atState'), cb = $('#atCancel');
  //  보내는 동안은 보내기 직전 강제 임시 저장(atDraftFlushNow(true))을 작성 중으로 세지 않는다(고치지 않은 날 다시 보낼 때 잠깐 "수정 중"이 되지 않게)
  const p = ATE.p, sv = p && p.saved, wip = !!p && (atDirty() || (!ATE.sending && atHasDraft()));
  if(el){
    el.textContent = !p ? '' : wip ? (sv ? '수정 중' : '작성 중') : (sv ? '완료' : '');
    const t = [], sent = sv ? atSentLabel(sv.sentAt) : '', kept = p ? atSentLabel(ATE.savedAt) : '';
    if(sent) t.push('보낸 시각 ' + sent);
    if(kept) t.push('이 PC에 임시 저장 ' + kept);
    el.title = t.join(', ');
  }
  if(cb) cb.disabled = !p || ATE.sending || !wip;
}
//  입력마다: 상태 줄과 머리 상태를 고치고, 1초 모아서 임시 저장한다. 처음 상태와 같아지면 임시 저장을 지운다.
function atOnEdit(save){
  if(!ATE.p) return;
  atStatRender();
  if(save === false){ atStateRender(); return; }
  clearTimeout(ATE.timer); ATE.timer = null;
  if(!atDirty()){ attDraftDel(ATE.date); ATE.savedAt = ''; atStateRender(); return; }
  ATE.timer = setTimeout(() => atDraftFlushNow(), AT_DRAFT_DEBOUNCE_MS);
  atStateRender();
}
//  모아 둔 입력을 바로 쓴다(날짜 이동, 닫기, 탭 이동, pagehide). force = 보내기 직전(처음 상태와 같아도 쓴다).
function atDraftFlushNow(force){
  clearTimeout(ATE.timer); ATE.timer = null;
  if(!ATE.p || PEER) return;
  if(!force && !atDirty()){ attDraftDel(ATE.date); ATE.savedAt = ''; atStateRender(); return; }
  const v = attDraftPut(ATE.date, atCur());
  ATE.savedAt = v ? v.savedAt : '';
  atStateRender();
}
function atMsg(t, kind){
  const m = $('#atMsg'); if(!m) return;
  m.textContent = t || ''; m.className = 'at-msg' + (kind ? ' ' + kind : '');
  if(t) m.title = t; else m.removeAttribute('title');   // 한 줄 말줄임 칸이라 전체 글은 title(docs/UI-SHIFT-FIX-1202.md 7번)
}
//  처리 중에는 입력과 단추를 모두 잠근다(연속 클릭으로 두 번 보내지 않게, 결정 9).
function atSetBusy(on){
  const ed = $('#atEd'); if(!ed) return;
  if(on) atAddOpen(false);
  ed.querySelectorAll('input, select, textarea, button').forEach(e => { e.disabled = !!on; });
  //  [보고] 글자는 바꾸지 않는다(흐림만). 진행은 바닥 줄 안내 글(#atMsg)이 맡는다(docs/UI-SHIFT-FIX-1202.md 1번, 단추 폭이 바뀌어 [닫기]가 밀렸다)
  ed.classList.toggle('busy', !!on);
  if(!on){ atSyncNav(); atPanelRender(); atBlocksRender(); atStateRender(); }   // [작성 취소]는 고친 것도 임시 저장도 없을 때 잠근다
  atIntraRender();
  waRefresh();   // 작성 보조 도구: 보내는 중이면 끄고 문단 모양 창을 닫는다
}
function atSyncNav(){
  const pv = $('#atPrev'), nx = $('#atNext');
  const off = !ATE.p || ATE.sending || !!ATE.navPending;
  if(pv) pv.disabled = off; if(nx) nx.disabled = off;
  if(ATE.sending) return;
  const ld = $('#atLoad'); if(ld) ld.disabled = !ATE.p || !atPanelItems().some(it => ATE.checked.has(it.id));
  const sd = $('#atSend'); if(sd) sd.disabled = !ATE.p;
}
function atPanelRender(){
  const ed = $('#atEd'); if(!ed || !ATE.p) return;
  ed.querySelectorAll('[data-atsrc]').forEach(b => { const on = b.dataset.atsrc === ATE.src; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  const sd = $('#atSrcDate'); if(sd && sd.value !== ATE.srcDate) sd.value = ATE.srcDate;
  const opts = $('#atOpts'); if(opts) opts.classList.toggle('hidden', ATE.src !== 'cal');
  const ck = { atOEvent: 'event', atOTodo: 'todo', atOSkip: 'skip', atODesc: 'desc' };
  for(const id of Object.keys(ck)){ const e = document.getElementById(id); if(e) e.checked = !!ATE.opt[ck[id]]; }
  atIFmtRender();
  const items = atPanelItems(), o = ATE.opt, v = ATE.prev, other = ATE.srcDate !== ATE.date;
  const retry = '<button type="button" class="at-lnk" data-atretry="1">다시 읽기</button>';
  let html = '';
  if(ATE.src === 'cal' && other && ATE.cal.date === ATE.srcDate && ATE.cal.loading) html = '<div class="at-none">개인 일정을 가져오는 중입니다.</div>';
  else if(ATE.src === 'cal' && other && !atCalSource()) html = '<div class="at-none">' + esc(ATE.cal.date === ATE.srcDate && ATE.cal.err ? ATE.cal.err : '개인 일정을 가져오지 못했습니다.') + ' ' + retry + '</div>';
  else if(ATE.src === 'prev' && !HOST) html = '<div class="at-none">이전 보고는 서버에 연결된 위젯에서만 가져올 수 있습니다.</div>';
  else if(ATE.src === 'prev' && v.date === ATE.srcDate && v.loading) html = '<div class="at-none">이전 보고를 읽는 중입니다.</div>';
  else if(ATE.src === 'prev' && v.date === ATE.srcDate && v.err) html = '<div class="at-none err" role="alert">' + esc(v.err) + ' ' + retry + '</div>';
  else if(ATE.src === 'prev' && v.date !== ATE.srcDate) html = '<div class="at-none">이전 보고를 읽지 않았습니다. ' + retry + '</div>';
  else if(!items.length) html = '<div class="at-none">' + (ATE.src === 'cal'
      ? (o.skip ? '이날 기록 없음' : '내 과제가 없습니다.')
      : (v.content == null ? '보고 없음' : '내용 없음')) + '</div>';
  else html = items.map(it => {
    const on = ATE.checked.has(it.id), idA = esc(it.id);
    if(it.row){
      const r = it.row;
      const meta = r.kept.length ? r.kept.length + '건' : '';
      //  남긴 기록은 불러올 모양 그대로(원문), 뺀 기록은 줄을 그어 그대로 보인다
      const groups = atCalLines(r), kindOf = x => x.kind === 'event' ? '일정' : x.kind === 'todo' ? '할 일' : '기록';
      let gi = 0;
      const body = r.all.length
        ? '<ul class="at-recs">' + r.all.map(x => {
            if(!x.keep) return '<li class="skip">' + esc(x.text) + ' <small>' + kindOf(x) + (o.desc && x.details.length ? ', ' + esc(x.details.join(', ')) : '') + '</small></li>';
            const g = groups[gi++] || [];
            return '<li>' + esc(g[0] || '') + ' <small>' + kindOf(x) + '</small></li>' + g.slice(1).map(l => '<li>' + esc(l) + '</li>').join('');
          }).join('') + '</ul>'
        : '<div class="at-none">기록 없음</div>';
      return '<div class="at-card' + (on ? '' : ' off') + '"><label class="at-card-h"><input type="checkbox" data-atid="' + idA + '"' + (on ? ' checked' : '') + '>'
        + '<i class="at-dot" style="background:' + (atProjects().some(p => p.name === it.blk.name) ? atProjColor(it.blk.name) : r.color) + '" aria-hidden="true"></i><span class="at-cnm"' + atIdentAttr(it.blk.name, it.blk.catId) + '>' + atCardHead(it.blk.name, it.blk.catId) + '</span>' + (meta ? '<small>' + esc(meta) + '</small>' : '') + '</label>' + body + '</div>';
    }
    if(it.memo != null) return '<div class="at-card' + (on ? '' : ' off') + '"><label class="at-card-h"><input type="checkbox" data-atid="' + idA + '"' + (on ? ' checked' : '') + '>'
      + '<span class="at-cnm">자유 메모</span></label><ul class="at-recs">' + it.memo.split('\n').map(l => '<li>' + esc(l) + '</li>').join('') + '</ul></div>';
    //  이전 보고의 블록. 과제 미정(캘린더에 없는 이름이나 머리 없는 글)은 불러오면 왼쪽에서 과제를 고른다.
    const b = it.blk, lines = b.text ? b.text.split('\n') : [];
    return '<div class="at-card' + (on ? '' : ' off') + '"><label class="at-card-h"><input type="checkbox" data-atid="' + idA + '"' + (on ? ' checked' : '') + '>'
      + (b.name ? '<i class="at-dot" style="background:' + atProjColor(b.name) + '" aria-hidden="true"></i>' : '')
      + '<span class="at-cnm"' + (b.name ? atIdentAttr(b.name, b.catId) : '') + '>' + (b.name ? atCardHead(b.name, b.catId) : '과제 미정') + '</span><small>' + esc(atHoursText(b.hours)) + '시간</small></label>'
      + (lines.length ? '<ul class="at-recs">' + lines.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '<div class="at-none">내용 없음</div>') + '</div>';
  }).join('');
  const cards = $('#atCards'); if(cards) cards.innerHTML = html;
  const k = items.filter(it => ATE.checked.has(it.id)).length;
  const pk = $('#atPick'); if(pk) pk.textContent = '과제 ' + k + ' / ' + items.length + '개 선택';
  if(!ATE.sending){
    const all = $('#atAll'), none = $('#atNone');
    if(all) all.disabled = k === items.length; if(none) none.disabled = k === 0;
  }
  atSyncNav();
}
//  가져올 곳(캘린더, 이전 보고)과 날짜. 바꾸면 그 출처를 읽고(필요할 때만) 카드를 모두 체크한다.
function atSetSrc(src){
  if(src !== 'cal' && src !== 'prev') return;
  ATE.src = src;
  if(ATE.srcAuto && atIsYmd(ATE.date)) ATE.srcDate = src === 'prev' ? addDays(ATE.date, -1) : ATE.date;
  atSrcLoad();
}
function atSetSrcDate(date){
  if(!atIsYmd(date)) { atPanelRender(); return; }
  ATE.srcDate = date; ATE.srcAuto = false;
  atSrcLoad();
}
function atSrcLoad(force){
  if(!ATE.p) return;
  const d = ATE.srcDate || ATE.date;
  if(ATE.src === 'cal') atCalLoad(d, force);
  else atPrevLoad(d, force);
  atCheckAll(); atPanelRender();
}
//  다른 날짜의 캘린더 기록. 근태 창은 메인 창에 청하고(attendSourceReq), 그 밖(브라우저)은 이 창의 달력에서 바로 만든다.
function atCalCancel(){ clearTimeout(ATE.cal.wd); ATE.cal = { date: '', source: null, loading: false, err: '', wd: null }; }
function atCalLoad(date, force){
  if(date === ATE.date) return;
  if(!force && ATE.cal.date === date && (ATE.cal.source || ATE.cal.loading)) return;
  atCalCancel();
  if(!ATTENDWIN){
    let s = null; try{ s = atNormSource(atBuildSource(date)); }catch(_){ s = null; }
    ATE.cal = { date, source: s, loading: false, err: s ? '' : '개인 일정을 가져오지 못했습니다.', wd: null };
    return;
  }
  ATE.cal = { date, source: null, loading: true, err: '', wd: null };
  ATE.cal.wd = setTimeout(() => {
    if(ATE.cal.date !== date || !ATE.cal.loading) return;
    ATE.cal.loading = false; ATE.cal.err = '개인 일정을 가져오지 못했습니다. 메인 창이 응답하지 않습니다.';
    atPanelRender();
  }, AT_SRC_WAIT_MS);
  hpost({ cmd: 'attendSourceReq', date });
}
//  호스트(가져오기 중계): 메인 창이 만든 그 날짜의 캘린더 기록. 청한 날짜일 때만 받는다.
window.__attendSource = function(o){
  if(!ATTENDWIN || !o || typeof o !== 'object' || !atIsYmd(o.date)) return;
  if(ATE.cal.date !== o.date) return;   // 그 사이 다른 날짜를 골랐다
  clearTimeout(ATE.cal.wd);
  ATE.cal = { date: o.date, source: atNormSource(o.source), loading: false, err: '', wd: null };
  if(ATE.src === 'cal' && ATE.srcDate === o.date){ atCheckAll(); atPanelRender(); }
};
//  이전 보고: 고른 날짜에 이 앱으로 보낸 보고(DB cal_report_daily, reportDailyList 하루). 위젯만(브라우저는 안내). 글은 atPanelItems 가 블록으로 되살린다.
//    날짜 하나만 기억하고 다시 고르면 다시 읽지 않는다(실패했거나 그날 보고가 성공하면 다시 읽는다). gen 으로 늦게 온 옛 회신을 버린다.
async function atPrevLoad(date, force){
  if(!HOST) return;
  const v = ATE.prev;
  if(v.loading && v.date === date) return;
  if(!force && v.date === date && !v.err) return;
  const g = v.gen + 1;
  ATE.prev = { date, content: null, row: null, loading: true, err: '', gen: g };
  let r = null;
  try{ r = await hostRequest('reportDailyList', { from: date, to: date, detail: true }); }catch(_){ r = null; }   // 메모와 줄까지(구조 22)
  if(ATE.prev.gen !== g) return;
  ATE.prev.loading = false;
  if(!r || r.ok !== true || !Array.isArray(r.rows)) ATE.prev.err = '이전 보고를 읽지 못했습니다.';
  else { const row = r.rows.map(atRowNorm).find(x => x && x.date === date); ATE.prev.content = row ? row.content : null; ATE.prev.row = row || null; }
  if(ATE.p && ATE.src === 'prev' && ATE.srcDate === date) atCheckAll();
  if(ATE.p && ATE.initWait && ATE.initWait.src === date) atInitFill();   // 자동 가져오기 이전 보고: 처음 블록을 한 번에 채운다
  if(ATE.p) atPanelRender();
}
//  [← 불러오기]: 체크한 과제의 블록만 바로 바꾼다(묻지 않는다, 2026-10-29 사용자). 바뀌기 전 블록은 임시 저장 흐름 그대로다.
//    2026-11-16(docs/REPORT-FEEDBACK-1116.md 4-2): 통째로 바꾸지 않고 불러온 과제만 덮는다(atLoadMerge). 주간 불러오기는 지금처럼 전체를 바꾼다.
function atLoadClick(){
  if(!ATE.p || ATE.sending) return;
  const memo = atLoadMemo();
  const touched = atLoadMerge(ATE.blocks, atLoadBlocks());
  if(memo != null) ATE.memo = memo;
  atSortBlocks();
  atBlocksRender();
  atOnEdit();
  atFocusFirst();
  atFlash(touched);
}
//  불러온 블록을 왼쪽 블록(list, 제자리에서 고친다)에 합친다. 덮었거나 새로 넣은 블록 객체들을 돌려준다(반짝임).
//    같은 과제 = 둘 다 과제 id 가 있으면 id, 어느 한쪽이라도 없으면(옛 블록) 같은 이름. 과제 미정 블록(이름 없음)은 과제로 맞추지 않는다.
//    같은 과제 블록이 왼쪽에 둘 이상이면 첫 블록을 덮고 나머지는 지운다(한 과제 한 블록). 왼쪽에 없던 과제는 끝에 넣고 정렬(atSortBlocks)이 자리를 잡는다.
//    불러오지 않은 과제의 블록과 왼쪽의 과제 미정 블록은 그대로 둔다.
//    불러온 과제 미정 블록(이전 보고에서 과제를 못 찾은 줄): 내용(text, raw)이 같은 과제 미정 블록이 왼쪽에 있으면 그 블록의 시간만 맞추고, 없으면 새로 넣는다.
//    그래서 두 번 눌러도 블록이 늘지 않는다.
function atLoadMerge(list, imported){
  const touched = [], usedBlank = new Set();
  const same = (b, nb) => (b.catId && nb.catId) ? b.catId === nb.catId : b.name === nb.name;
  for(const nb of imported || []){
    if(!nb) continue;
    if(!nb.name){
      const hit = list.find(b => !b.name && !usedBlank.has(b) && String(b.text || '') === String(nb.text || '') && String(b.raw || '') === String(nb.raw || ''));
      if(hit){ usedBlank.add(hit); if(hit.hours !== nb.hours){ hit.hours = nb.hours; touched.push(hit); } continue; }
      const blank = { name: '', catId: null, hours: nb.hours, text: nb.text, raw: nb.raw || '' };
      list.push(blank); usedBlank.add(blank); touched.push(blank);
      continue;
    }
    const hits = list.filter(b => b.name && same(b, nb));
    if(!hits.length){ const nw = { name: nb.name, catId: nb.catId || null, hours: nb.hours, text: nb.text, raw: nb.raw || '' }; list.push(nw); touched.push(nw); continue; }
    const first = hits[0];
    Object.assign(first, { name: nb.name, catId: nb.catId || first.catId || null, hours: nb.hours, text: nb.text, raw: nb.raw || '' });
    touched.push(first);
    for(const x of hits.slice(1)) list.splice(list.indexOf(x), 1);
  }
  return touched;
}
//  ‹ › 날짜 이동(쓰기, 보기 모두): 쓰던 글은 먼저 임시 저장한다. 근태 창은 메인 창에 그 날짜의 payload 를 청하고(attendNav), 브라우저는 그 자리에서 다시 만든다.
function atNav(delta){
  if(!ATE.p || ATE.sending || ATE.navPending) return;
  const next = addDays(ATE.date, delta);
  atDraftFlushNow();
  if(ATTENDWIN){
    ATE.navPending = next; atSyncNav(); atMsg('불러오는 중입니다…');
    hpost({ cmd: 'attendNav', date: next, refresh: false });
    return;
  }
  if(!HOST) atEdOpen(atBuildPayload(next, null, false));
}
//  근태 창이 앞으로 왔다(호스트 ActivatedFn), 관문이 풀렸다: 보던 날짜의 패널 출처만 새로 청한다(왼쪽 글은 그대로, §3.3 refresh).
function atWinRefresh(){
  if(ATTENDWIN && ATW.view !== 'day'){ awWinRefresh(); return; }   // 주간 화면은 과제 목록만 새로 받는다
  if(!ATTENDWIN || !ATE.date || ATE.sending || ATE.navPending) return;
  hpost({ cmd: 'attendNav', date: ATE.date, refresh: true });
}
//  보내기(§2.5, 결정 12): 막을 블록이 있으면 보내지 않고 빨갛게 보인다. 보내기 직전에 임시 저장을 쓴 뒤, 처리 중에는 입력과 단추를 잠근다. 결과는 __netcusResult 가 알린다.
//    content = 블록 조립(atCompose)의 줄 앞 공백을 &nbsp; 로(옛 취합 복사 글과 같은 규칙), hours = 블록의 시간(0 초과만),
//    status = 고른 근태 코드(이 화면은 늘 하나를 고른다).
//  보낼 때의 과제 이름은 id 로 찾은 지금 이름이다(구조 22). memo = 자유 메모(기록 cal_report_daily.memo, 없으면 '').
function atBuildSubmit(){
  const c = atCur(), p = ATE.date.split('-').map(Number);
  atBlocksRename(c.blocks, atProjectsAll());
  return { __tc: 'netcus-report', v: 1, kind: 'daily', date: { y: p[0], m: p[1], d: p[2] },
           fields: { status: ATTEND_STATUS_SET.has(c.status) ? c.status : '1', overtime: c.overtime, content: reportEditedBodyOut(atCompose(c.blocks, c.memo), '&nbsp;') },
           hours: atHoursPayload(c.blocks), memo: atBodyNorm(c.memo), dryRun: false };
}
//  막는 것: 보낼 블록이 하나도 없음, 과제 미정, 시간이 범위 밖. 빈 블록(atBlockBlank, 0시간이고 내용 없음)은 과제 미정이어도 막지 않고 보낼 때 빠진다
//    (FEEDBACK-1118 항목 12). 내용이 있는 0시간 블록은 보낸다(구조 22). 빈 블록만 남았으면 블록이 없는 것과 같다.
//    막으면 그 블록들을 빨갛게 하고 첫 블록으로 옮긴다. 이 뒤로는 고치는 동안 빨간 표시가 바로 따라간다(showErr).
function atSubmitBlocked(){
  if(!ATE.blocks.some(b => !atBlockBlank(b))){
    atMsg('보낼 과제가 없습니다.', 'err');
    const a = $('#atAdd'); if(a) try{ a.focus(); }catch(_){}
    return true;
  }
  const bad = ATE.blocks.map((b, i) => (!atBlockBlank(b) && atBlockProblem(b, ATE.blocks)) ? i : -1).filter(i => i >= 0);
  if(!bad.length) return false;
  ATE.showErr = true;
  atBlocksRender();
  const el = document.querySelector('#atBlocks .at-blk[data-bi="' + bad[0] + '"]');
  if(el) try{ el.scrollIntoView({ block: 'center' }); }catch(_){}
  atFocusBlock(bad[0], ATE.blocks[bad[0]].name ? 'hours' : 'text');
  atMsg('보내지 않았습니다. 고칠 과제 ' + bad.length + '개', 'err');
  return true;
}
//  근무시간 확인(2026-11-16 사용자): 정근, 야근, 반차, 휴가 8시간에 초과시간을 더한 값이 과제 시간 합계와 다르면 보내기 전에 한 번 묻는다.
//    반차는 휴가 4시간을 과제 시간에 넣어 8로 적고(보통 휴가 4, 일정 4), 휴가는 휴가 8로 적는다(F27, 2026-11-26).
//    막지 않는다([보내기]면 그대로 보낸다). 끄는 설정은 없다. 그 밖의 근태(특근, 외근, 출장, 병가, 조퇴, 지각, 지각+야근, 미기록)는 보지 않는다.
const AT_WORK_HOURS = { '1': 8, '2': 8, '12': 8, '6': 8 };
//  물을 글(맞으면 ''). c = atCur() 모양. 합계는 상태 줄(atStatRender)과 같이 범위 안 시간만 센다.
function atHoursMismatch(c){
  const base = AT_WORK_HOURS[String(c.status || '')];
  if(base == null) return '';
  const ot = atOt(c.overtime), want = base + ot;
  const sum = Math.round(c.blocks.reduce((a, b) => a + (atHoursOk(b.hours) ? b.hours : 0), 0) * 100) / 100;
  if(Math.abs(sum - want) < 0.001) return '';
  const lb = (ATTEND_STATUS.find(x => x.v === String(c.status)) || {}).label || '';
  return '근무시간 ' + atHoursText(want) + '시간(근태 ' + lb + (ot > 0 ? ', 초과 +' + ot : '') + ')과 과제 시간 합계 ' + atHoursText(sum) + '시간이 맞지 않습니다. 그래도 보낼까요?';
}
function atSubmit(){
  if(!ATE.p || ATE.sending || ATE.asking) return;
  //  보내기 직전: 지금 과제 목록에 없는 id 의 블록을 과제 미정으로 돌린다(죽은 id 로 보내지 않는다). 그러면 아래 검사가 막는다.
  if(atBlocksDropDead(ATE.blocks, atProjectsAll())){ atSortBlocks(); atBlocksRender(); atOnEdit(); }
  if(atSubmitBlocked()) return;
  const warn = atHoursMismatch(atCur());
  if(!warn){ atSubmitGo(); return; }
  //  [취소](와 Esc, 바깥 누름)는 아무것도 보내지 않고 편집으로 돌아간다. 묻는 동안 다시 눌러도 창은 하나다(ATE.asking)
  ATE.asking = true;
  const askDate = ATE.date;
  confirmBox('근무시간 확인', warn, '보내기', '', { ok: 'safe' }).then(r => {
    ATE.asking = false;
    //  묻는 사이 창 복귀 새로고침이나 다른 날짜 열기로 화면이 바뀌었을 수 있다(0.29.0 검토 P2-1): 같은 날짜이고 막는 블록이 없을 때만 보낸다
    if(r !== 'ok' || !ATE.p || ATE.sending || ATE.date !== askDate) return;
    if(atBlocksDropDead(ATE.blocks, atProjectsAll())){ atSortBlocks(); atBlocksRender(); atOnEdit(); }
    if(!atSubmitBlocked()) atSubmitGo();
  }, () => { ATE.asking = false; });
}
//  클립보드에 글 쓰기. 클립보드 API 가 안 되면 숨긴 textarea 와 execCommand 로 한 번 더. 결과 true | false.
function atCopyText(text){
  const fallback = () => {
    const back = document.activeElement, ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    let ok = false;
    try{ ta.select(); ok = !!document.execCommand('copy'); }catch(_){ ok = false; }
    ta.remove();
    if(back && back.focus){ try{ back.focus({ preventScroll: true }); }catch(_){} }
    return ok;
  };
  try{
    if(navigator.clipboard && typeof navigator.clipboard.writeText === 'function') return navigator.clipboard.writeText(text).then(() => true, () => fallback());
  }catch(_){}
  return Promise.resolve(fallback());
}
function atSubmitGo(){
  const payload = atBuildSubmit();
  atDraftFlushNow(true);
  if(!Platform.caps.reportAuto){
    //  브라우저는 회사 전송을 못 한다(결정 11). 보낼 글(회사로 나갈 그 글, &nbsp; 는 공백으로)을 클립보드에 복사하고 붙여 넣으라고만 한다(FEEDBACK-1118 항목 9).
    //    회신이 없으므로 잠그지 않고 임시 저장도 지우지 않는다. 회사 창 열기는 플랫폼 어댑터(BrowserPlatform)가 맡는다.
    Platform.report.submitDaily(payload);
    atCopyText(payload.fields.content.replace(/&nbsp;/g, ' ')).then(ok => {
      try{ if(ok) atMsg('복사했습니다.'); else atMsg('복사하지 못했습니다. 다시 누르세요.', 'err'); }catch(_){}   // 그사이 창이 닫혔으면 그만
    });
    return;
  }
  ATE.sending = true; ATE.armed = true;
  atSetBusy(true); atMsg('보고하는 중…', 'busy');
  clearTimeout(ATE.wd);
  ATE.wd = setTimeout(() => {
    if(!ATE.armed) return;
    ATE.armed = false; ATE.sending = false; atSetBusy(false);
    atMsg(AT_FAIL_MSG, 'err');   // 결과를 모르는 것도 결정 9 의 공통 안내 하나로 보인다
    const m = $('#atMsg'); if(m) m.title = '보고 결과를 받지 못했습니다. 회사 사이트에서 확인한 뒤 다시 시도해 주세요.';
  }, AT_SEND_WATCHDOG_MS);
  Platform.report.submitDaily(payload);
}
//  호스트 알림(두 창 모두에 온다): 이 창의 보고 화면이 보낸 것일 때만 받는다(armed). 받았으면 true.
function atOnNetcusProgress(msg){
  if(!ATE.armed) return false;
  atMsg(String(msg || ''), 'busy');
  return true;
}
function atOnNetcusResult(ok, msg, extra){
  if(!ATE.armed) return false;
  ATE.armed = false; ATE.sending = false; clearTimeout(ATE.wd);
  if(ok === true){
    //  회사 보고와 DB 저장이 둘 다 성공했다(결정 9): 임시 저장을 지우고 창은 그대로 둔다. 보낸 글이 새 처음 상태가 된다(고치지 않으면 보는 것과 같다).
    //    새 처음 상태와 화면 블록은 보낸 블록만이다(빈 블록은 빠진다, FEEDBACK-1118 항목 12. 다시 열 때 되살린 것과 같다).
    clearTimeout(ATE.timer); ATE.timer = null;
    attDraftDel(ATE.date);
    const c = atCur(), st = ATTEND_STATUS_SET.has(c.status) ? c.status : '1';
    atBlocksRename(c.blocks, atProjectsAll());   // 보낸 이름(atBuildSubmit 과 같다)
    const content = reportEditedBodyOut(atCompose(c.blocks, c.memo), '&nbsp;'), sentMemo = atBodyNorm(c.memo);
    ATE.p.saved = { date: ATE.date, status: st, overtime: c.overtime, content, sentAt: new Date().toISOString(),
                    memo: sentMemo, lines: atHoursPayload(c.blocks).map(l => ({ catUid: l.catUid, name: l.name, hours: l.hours, body: l.body })) };   // 기록과 같은 모양(구조 22)
    const sent = c.blocks.filter(b => b.name && !atBlockBlank(b)).map(b => ({ name: b.name, catId: b.catId || null, hours: b.hours, text: atBodyNorm(b.text), raw: '' }));
    ATE.base = { memo: sentMemo, blocks: sent, status: st, overtime: c.overtime }; ATE.savedAt = '';
    ATE.memo = sentMemo; ATE.blocks = sent.map(b => Object.assign({}, b));   // 창에는 보낸 그대로(내용 앞뒤 빈 줄 정리)를 둔다. 다시 열 때와 같다
    if(ATE.prev.date === ATE.date) ATE.prev.date = '';   // 그날 보고가 바뀌었다(이전 보고로 다시 고르면 다시 읽는다)
    atSetBusy(false);
    atDateRender();
    atFillSelects(st, c.overtime);
    atOnEdit(false);
    atMsg(String(msg || '보고했습니다'), 'ok');
    return true;
  }
  atSetBusy(false);
  if(!ok && extra && extra.kind === 'gate') vgFromReply(extra);
  //  실패는 어떤 갈래든 결정 9 의 공통 안내 하나로 보인다. 호스트의 원래 문구(세션 만료, 바쁨 등)는 상태 줄의 title 로만 둔다.
  atMsg(AT_FAIL_MSG, 'err');   // 창과 입력, 임시 저장은 그대로 둔다(다시 보내면 회사 보고부터 다시 한다)
  const m = $('#atMsg'); if(m && msg && String(msg) !== AT_FAIL_MSG) m.title = String(msg);
  return true;
}

/* ── 글 지키기(§2.4) ──
 *  닫을 때 묻지 않는다(2026-10-30 사용자). 쓰던 글은 닫기 전에 이 PC 에 임시 저장되어 다시 열면 이어서 쓴다.
 *  막는 것은 보내는 중 하나뿐이다(닫으면 보고 결과를 받을 화면이 없다). */
//  닫기 단추. 근태 창은 창을 닫고, 브라우저는 근태 달력으로 돌아간다.
function atRequestClose(){
  if(ATE.sending) return;
  if(ATTENDWIN){ if(atWinCloseCheck() === 'close') atWinCloseNow(); return; }
  atDraftFlushNow();
  atShowMonth();
}
//  닫아도 되는가(호스트 __winCloseRequest 와 닫기 단추). 'close' 닫아도 된다, 'busy' 보내는 중.
//    근태 창 탭(docs/ATTEND-TABS.md) 뒤로는 일간과 주간이 같이 산다. 보이는 화면과 상관없이 어느 쪽이든 보내는 중이면 막고(숨기면 보고 결과를 받을 화면이 없다),
//    닫을 때는 두 쪽의 쓰던 글을 모두 임시 저장에 쓴다.
function atWinCloseCheck(){
  if(ATE.sending || AWE.sending){ toast('보고하는 중입니다. 끝난 뒤에 닫으세요', 'warn'); return 'busy'; }
  atDraftFlushNow(); awDraftFlushNow();
  return 'close';
}
//  호스트(AppWindow 의 WindowCloseRequested)가 묻지 않고 닫는다. 같은 누름이 두 길을 지나도 한 번만 보낸다.
function atWinCloseNow(){
  if(ATE.closeSent) return;
  ATE.closeSent = true; setTimeout(() => { ATE.closeSent = false; }, 0);
  if(!ATE.sending && atDirty()) atDraftFlushNow();
  if(!AWE.sending && awDirty()) awDraftFlushNow();
  try{ window.close(); }catch(_){}
}
//  전역 Esc: 닫기 단추와 같다(보내는 중이면 닫지 않는다).
function atEscape(){
  if(waPopEscape()) return true;   // 문단 모양 창(작성 보조)이 열려 있으면 그 창만 닫는다
  if(awEscape()) return true;   // 주간 화면(결정 13)
  if(!atEdShown()) return false;
  if(atAddShown()){ atAddOpen(false); const a = $('#atAdd'); if(a) try{ a.focus(); }catch(_){} return true; }   // 과제 추가 메뉴만 닫는다
  atRequestClose();
  return true;
}

/* ── 그릇: 브라우저의 화면 전환과 근태 창 ── */
function atSyncScreen(){
  waReset();   // 화면이 바뀌면 작성 보조의 고칠 본문과 문단 모양 창을 비운다
  if(ATTENDWIN){ atwSync(); return; }   // 근태 창은 창 안의 화면(일간, 주간 목록, 주간 편집) 하나만 보인다
  const mo = $('#atMonth'), ed = $('#atEd'), wl = $('#awList'), we = $('#awEd'), su = $('#atSum'), wk = ATT.kind === 'week', sm = ATT.kind === 'sum';
  if(mo) mo.classList.toggle('hidden', ATT.screen !== 'month' || wk || sm);
  if(wl) wl.classList.toggle('hidden', ATT.screen !== 'month' || !wk);
  if(su) su.classList.toggle('hidden', ATT.screen !== 'month' || !sm);
  if(ed) ed.classList.toggle('hidden', ATT.screen !== 'edit');
  if(we) we.classList.toggle('hidden', ATT.screen !== 'wedit');
  const sum = $('#atMonSum'); if(sum) sum.classList.toggle('hidden', ATT.screen !== 'month' || wk || sm);   // 이 달 합계는 일간 달력일 때만
  { const j = document.getElementById('jumpMonth'); if(j && !atNavDate()) j.classList.add('hidden'); }
  if(atOn()) navSync();   // 상단바: 제목, [일간 | 주간 | 월간] 눌림, 이동 단추 감춤
}
function atCloseEditor(){
  clearTimeout(ATE.timer); ATE.timer = null;
  ATE.p = null; ATE.date = ''; ATE.base = null; ATE.navPending = ''; ATE.memo = ''; ATE.blocks = []; ATE.initWait = null;
  atAddOpen(false); atCalCancel();
  waReset();   // 문단 모양 창을 닫고 고칠 본문을 비운다(작성 보조)
  ATT.screen = 'month'; atSyncScreen();
}
//  ATTENDANCE-PLAN 결정 11. 근태 창(?win=attend)의 부팅: 보고 화면을 창 전체로 옮기고 준비만 알린다(내 달력, 세션, 목록을 읽지 않는다).
function attendWinBoot(){
  document.title = '근태 보고';
  //  탭 줄(docs/ATTEND-TABS.md)을 맨 위로. 화면들은 그 아래에 붙는다
  const tb = document.getElementById('atwTabs');
  if(tb){ document.body.appendChild(tb); tb.classList.remove('hidden'); }
  const ed = document.getElementById('atEd');
  if(ed){ document.body.appendChild(ed); ed.classList.remove('hidden'); }
  //  주간보고(결정 13)의 목록과 편집 화면도 창 전체로 옮긴다(주간 payload 가 오면 atwShow 가 그쪽을 보인다).
  for(const id of ['awList', 'awEd']){ const e = document.getElementById(id); if(e){ document.body.appendChild(e); e.classList.add('hidden'); } }
  atSetBusy(true); atMsg('불러오는 중입니다…');   // payload 가 오기 전에는 쓸 것이 없다
  hpost({ cmd: 'attendWinReady' });
}
//  payload 의 kind 가 'week' 이면 주간보고 편집(결정 13), 아니면 일간 보고다(docs/ATTEND-TABS.md R7).
//    일간 payload 는 refresh 든 아니든 과제 목록과 신원을 주간 쪽 맥락(ATW.ctx, 살아 있는 주간 편집)에도 넣는다.
//    refresh 회신은 탭을 바꾸지 않는다(주간 탭이면 과제 목록만). 그 밖의 일간 payload 는 주간 상태를 비우지 않고 일간 탭으로 바꿔 그 날짜를 연다.
window.__attendWinOpen = function(o){
  if(!ATTENDWIN || !o || typeof o !== 'object') return;
  document.documentElement.classList.remove('at-idle');
  //  첫 대상을 받았다: 이제 신원(ATW.ctx.me)을 알아 탭을 눌러도 된다(그 전에 누르면 임시 저장 키가 'me' 라 진짜 임시 저장을 지운다)
  if(o.kind === 'week' ? awNormPayload(o) : atNormPayload(o)) ATW.ready = true;
  if(o.kind === 'week'){ awWinOpen(o); return; }
  awFromRefresh(o);
  if(o.refresh === true){ if(ATW.view === 'day') atEdOpen(o); return; }
  if(ATW.view !== 'day'){
    if(AWE.sending){ toast('주간보고를 보내는 중입니다. 끝난 뒤에 일간 보고를 여세요', 'warn'); return; }
    awDraftFlushNow();
  }
  ATW.pend = null;
  atwShow('day');
  atEdOpen(o);
  atwTitleSync();
};
//  호스트가 근태 창을 숨기기 직전에 부른다(WINDOW-INPAGE §3). 닫기 확인을 이미 지났다. 쓰던 글은 임시 저장에 남기고 편집 상태, 하위 팝업, 타이머를 비워
//  다음에 다른 날짜가 깨끗이 열리게 한다. 다시 보일 때는 호스트가 새 payload 를 넣는다(__attendWinOpen).
window.__attendWinHidden = function(){
  if(!ATTENDWIN) return;
  try{ if(!ATE.sending && atDirty()) atDraftFlushNow(); if(!AWE.sending && awDirty()) awDraftFlushNow(); }catch(_){}
  try{ clearTimeout(AWE.pvT); AWE.pvT = null; clearTimeout(AWE.timer); AWE.timer = null; }catch(_){}
  try{ atCloseEditor(); }catch(_){}
  try{ awCloseEditor(); }catch(_){}
  try{ ATE.prev = { date: '', content: null, loading: false, err: '', gen: ATE.prev.gen + 1 }; ATE.intra = false; ATE.armed = false; AWE.intra = false; }catch(_){}
  try{ atpClose(false); closeOverlay(document.getElementById('confirmModal')); closeOverlay(document.getElementById('atsModal')); }catch(_){}
  try{ waReset(); }catch(_){}
  //  탭도 처음 상태(일간, 주간은 안 연 것)로 돌린다(docs/ATTEND-TABS.md R8)
  //  순번을 올려 숨기기 전에 시작한 주 읽기(awGoWeek)가 끝나도 주간을 되살리지 않게 한다. 첫 대상을 다시 기다린다(ready)
  try{ ATW.view = 'day'; ATW.wk = ''; ATW.pend = null; ATW.mem = { day: null, wlist: null, wedit: null }; ATW.ready = false; ATW.seq++; ATW.wkStale = false; atwSync(); document.title = '근태 보고'; document.documentElement.classList.add('at-idle'); }catch(_){}
};
window.__attendWinActivated = function(){ if(ATTENDWIN) atWinRefresh(); };

/* ── 배선. 시작 때 한 번(pcInit 다음) ── */
function atInit(){
  awInit();   // 주간보고(결정 13) 목록과 편집 화면 배선
  waInit();   // 작성 보조: 본문 수준과 문단 모양(docs/WRITING-ASSIST.md)
  //  근태 창 탭 줄(docs/ATTEND-TABS.md). 근태 창 밖에서는 감춘 채 두고 배선하지 않는다
  { const tb = document.getElementById('atwTabs');
    if(tb && ATTENDWIN){
      tb.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-atwtab]'); if(b) atwTab(b.dataset.atwtab); });
      tb.addEventListener('keydown', atwTabsKey);
    } }
  const ed = document.getElementById('atEd');
  if(ed){
    const on = (id, ev, fn) => { const e = document.getElementById(id); if(e) e.addEventListener(ev, fn); };
    //  과제 블록(결정 12): 글과 시간 입력은 모델만 고친다(다시 그리지 않아 커서가 그대로다). 구조가 바뀌는 것(고르기, ✕)만 다시 그린다.
    on('atBlocks', 'input', ev => {
      const t = ev.target, d = t.dataset || {};
      if(d.memo != null){ ATE.memo = t.value; atGrow(t); atOnEdit(); return; }
      if(d.bt != null){ const i = Number(d.bt); if(!ATE.blocks[i]) return; ATE.blocks[i].text = t.value; atGrow(t); atBlockMark(i); atOnEdit(); return; }
      if(d.bh != null) atHoursInput(t);
    });
    //  시간 칸: 칸 안 화살표와 ↑ ↓ 0.5, Shift 1(0~24), 떠나면 0.5 단위로 맞춘다.
    //    숫자 칸은 포커스가 있을 때 휠로 값이 바뀐다. 그때만 휠을 막는다(포커스가 없으면 목록은 그대로 스크롤된다).
    { const bl = document.getElementById('atBlocks'); if(bl) bl.addEventListener('wheel', ev => { const t = ev.target; if(t && t.dataset && t.dataset.bh != null && t === document.activeElement) ev.preventDefault(); }, { passive: false }); }
    on('atBlocks', 'keydown', ev => { const t = ev.target; if(t.dataset && t.dataset.bh != null) atHoursKey(t, ev); });
    on('atBlocks', 'focusout', ev => { const t = ev.target; if(t.dataset && t.dataset.bh != null) atHoursBlur(t); });
    on('atBlocks', 'change', ev => { const t = ev.target; if(t.dataset && t.dataset.bpick != null) atBlockPick(Number(t.dataset.bpick), t.value); });
    on('atBlocks', 'click', ev => {
      const pn = ev.target.closest && ev.target.closest('button.at-pin[data-pin]'); if(pn){ if(!pn.disabled) atPinToggle(pn.dataset.pin); return; }
      const b = ev.target.closest && ev.target.closest('button.at-bx'); if(!b || b.disabled) return;
      atBlockRemove(Number(b.dataset.bx));
    });
    on('atAdd', 'click', () => atAddOpen(!atAddShown()));
    on('atAddQ', 'input', atAddRender);
    on('atAddQ', 'keydown', ev => {   // Enter = 맞는 과제 중 첫 번째를 넣는다. 이미 있으면 빼지 않고 그 줄로 초점만(내용 있는 블록을 Enter 로 지우지 않게, 0.31.0 QA C P1-1). 빼기는 줄을 직접 누를 때만
      if(ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
      ev.preventDefault();
      const it = document.querySelector('#atAddList [data-addname]'); if(!it) return;
      if(ATE.blocks.some(b => b.name === it.dataset.addname)){ try{ it.focus({ preventScroll: true }); }catch(_){} return; }
      atAddPick(it.dataset.addname);
    });
    on('atAddList', 'click', ev => {
      const pn = ev.target.closest && ev.target.closest('button.at-pin[data-pin]'); if(pn){ ev.stopPropagation(); if(!pn.disabled) atPinToggle(pn.dataset.pin); return; }
      const it =ev.target.closest && ev.target.closest('[data-addname]'); if(it) atAddPick(it.dataset.addname); });
    on('atAddAll', 'click', () => atAddAll(true));
    on('atAddNone', 'click', () => atAddAll(false));
    on('atAddDone', 'click', () => { atAddOpen(false); const a = $('#atAdd'); if(a) try{ a.focus({ preventScroll: true }); }catch(_){} });
    //  (#atList 스크롤 때 체크 목록을 따라 붙이던 것은 없앴다. 열린 자리에 그대로 둔다, docs/POPUP-PLACEMENT.md)
    on('atAddNew', 'click', atCatNew);
    on('atCancel', 'click', atCancelDraft);
    //  메뉴 바깥을 누르면 닫는다
    document.addEventListener('mousedown', ev => { if(atAddShown() && !(ev.target.closest && ev.target.closest('#atAddWrap'))) atAddOpen(false); });
    window.addEventListener('resize', () => { if(atEdShown()) atGrowAll(); if(atAddShown()) atAddPlace(); });
    on('atStatus', 'change', () => atOnEdit());
    on('atOt', 'change', () => atOnEdit());
    on('atPrev', 'click', () => atNav(-1));
    on('atNext', 'click', () => atNav(1));
    on('atBack', 'click', atRequestClose);
    on('atClose', 'click', atRequestClose);
    on('atIntra', 'click', atIntraClick);
    on('atSend', 'click', atSubmit);
    on('atLoad', 'click', atLoadClick);
    on('atSrcDate', 'change', ev => atSetSrcDate(ev.target.value));
    on('atAll', 'click', () => { atCheckAll(); atPanelRender(); });
    on('atNone', 'click', () => { ATE.checked = new Set(); atPanelRender(); });
    ed.addEventListener('click', ev => {
      const b = ev.target.closest('[data-atsrc]'); if(b && !b.disabled){ atSetSrc(b.dataset.atsrc); return; }
      const r = ev.target.closest('[data-atretry]'); if(r && !r.disabled) atSrcLoad(true);
    });
    //  옵션은 패널 목록만 바로 바꾼다. 왼쪽은 [← 불러오기]를 눌러야 바뀐다. "기록 없는 과제 제외" 는 목록이 바뀌므로 체크를 다시 모두 켠다.
    const ck = { atOEvent: 'event', atOTodo: 'todo', atOSkip: 'skip', atODesc: 'desc' };
    for(const id of Object.keys(ck)) on(id, 'change', ev => { ATE.opt[ck[id]] = !!ev.target.checked; if(id === 'atOSkip') atCheckAll(); atPanelRender(); });
    on('atOFmt', 'change', ev => { if(!ATE.ifmt) return; ATE.ifmt = atIFmtNorm({ v: 1, mode: ev.target.value }); atIFmtSave(); atPanelRender(); });
    on('atCards', 'change', ev => {
      const c = ev.target.closest('input[data-atid]'); if(!c) return;
      if(c.checked) ATE.checked.add(c.dataset.atid); else ATE.checked.delete(c.dataset.atid);
      atPanelRender();
    });
  }
  window.addEventListener('pagehide', () => { try{ atDraftFlushNow(); }catch(_){} });
  if(PEER || SUBWIN) return;
  const mo = document.getElementById('atMonth');
  if(mo){
    mo.addEventListener('click', ev => {
      const c = ev.target.closest('.at-day[data-date]'); if(c){ tipHide(); atOpen(c.dataset.date); }
    });
    mo.addEventListener('keydown', ev => {
      const c = ev.target.closest && ev.target.closest('.at-day[data-date]');
      if(c && (ev.key === 'Enter' || ev.key === ' ')){ ev.preventDefault(); ev.stopPropagation(); atOpen(c.dataset.date); }
    });
    tipBind(mo, '.at-day[data-has]', atTipHtml);   // 칸 전체 보기(공용 말풍선)
  }
  //  다른 창(근태 창)이 임시 저장을 쓰거나 지우면 "작성 중" 표시를 다시 그린다(같은 출처라 저장소를 같이 쓴다).
  window.addEventListener('storage', ev => {
    const k = String((ev && ev.key) || '');
    if((k.startsWith(AT_DRAFT_PREFIX) || k.startsWith(AW_DRAFT_PREFIX)) && atOn() && ATT.screen === 'month') atRenderMonth();   // 주간 목록이면 목록을 다시 그린다
  });
  window.addEventListener('focus', () => { if(atOn() && ATT.screen === 'month') atRenderMonth(); });
}

/* ===== 근태 주간보고(docs/ATTENDANCE-PLAN.md §13, 결정 13, 2026-10-29) =====
 *  ★ 근태 탭 머리의 [일간][주간]으로 고른다(ATT.kind, 이 PC에 기억). 주간의 첫 화면은 인트라넷처럼 목록이고(#awList), 행이나 [작성]이 편집 화면(#awEd)을 연다.
 *    위젯은 근태 창의 주간 모드(attendOpen payload 의 kind 'week'), 브라우저는 근태 탭 안의 화면 전환이다(결정 11 과 같다).
 *  ★ 근태 창은 첫 payload 뒤로는 혼자 돈다: 목록은 reportWeeklyList, 주의 일간 글은 reportDailyList 로 읽고(둘 다 근태 창 허용 목록),
 *    과제 목록과 내 신원은 받은 payload 의 것(ATW.ctx)을 쓴다. 새 과제를 만들고 돌아오면 일간과 같은 새로고침(attendNav refresh) 회신에서 과제 목록만 받는다.
 *  ★ 편집 화면은 회사 폼에서 쓰는 네 칸만 둔다: 진행사항(자유 글), 과제투입시간(캘린더 과제 목록과 숫자 칸, 진행사항과 따로 움직인다), 차주계획(자유 글), 회의내용(자유 글).
 *    미처리사항, 문제점 및 건의사항은 미리보기에 빈칸으로만 보인다(보내지 않는다. 호스트도 그 칸을 건드리지 않는다).
 *  ★ 과제명은 일간(결정 12)처럼 내 캘린더 과제에서만 고른다. 과제투입시간은 캘린더 과제 순서로 늘 정렬한다(awSortHrs). 맨먼스 집계의 원천이다(결정 14).
 *  ★ 작성 중인 글은 이 PC(localStorage)에 주(월요일)마다 임시 저장한다. 안내 없이 이어서 열고, 보고 기록이 DB 에 저장되면(__reportWeeklySaved) 지운다.
 *  ★ 보내기: 호스트가 회사 주간 폼을 채워 임시저장까지 하고 되읽어 확인한 뒤 창을 닫는다(WeekFill, 2026-11-06). 제출은 사용자가 인트라넷에서 한다. */
const AW_DRAFT_PREFIX = 'tc_attWDraft:';   // 키 = tc_attWDraft:<who>:<월요일 YYYY-MM-DD>. who 는 일간 임시 저장과 같은 규칙
const AW_DRAFT_KEEP_DAYS = 120;            // 편집 화면을 열 때 이보다 오래된 주의 임시 저장은 지운다(목록에 남은 옛 작성 중을 치운다)
const AW_HOURS_MAX = 168;                  // 과제투입시간 칸의 상한(한 주 = 168시간). 합계 검사는 하지 않는다
const AW_PTAB_KEY = 'tc_attWPanelTab';      // 주간 편집 오른쪽 패널의 마지막 탭(미리보기 | 가져오기)
const AW_PV_DEBOUNCE_MS = 200;              // 주간 미리보기는 입력을 0.2초 모아서 다시 그린다
//  목록(메인 창, 브라우저, 근태 창의 목록 화면). rows = 이 앱으로 작성한 주간보고 기록(DB), from, to = 읽은 범위.
//    ym = 다 읽은 달('YYYY-MM', 월별 화면 F23).
const AWL = { rows: [], from: '', to: '', ym: '', loading: false, err: '', gen: 0 };
//  편집 화면 상태. p = payload { kind:'week', mon, me, saved, projects }, base = 처음 상태(고쳤는지 판단의 기준).
//    subj = 제목(고칠 수 없다. 주 고르기 달력에서 고른 제목, 아니면 완료한 주의 기록 제목, 아니면 calWeekTitle), picked = 주 고르기 달력에서 고른 제목.
//    prog, plan = 진행사항, 차주계획 글(결정 14), hrs = 과제투입시간 과제명 목록, hours = 과제명 → 시간, meet = 회의내용.
//    gen = 주를 바꿀 때마다 늘린다(늦게 온 가져오기 회신을 버린다). daily = 이번 주 일간 보고(진행사항 과제를 더할 때 시간 칸의 처음 값).
const AWE = { p: null, mon: '', base: null, subj: '', picked: '', prog: '', plan: '', hrs: [], hours: {}, meet: '',
  ptab: 'pv', pvT: null, sending: false, armed: false, timer: null, wd: null, savedAt: '', gen: 0, busy: false, intra: false,
  cal: { open: false, y: 0, m: 0 }, add: '', daily: { mon: '', rows: null }, nav: false, showErr: false,
  //  과제별 입력(docs/WEEKLY-BLOCKS.md): form = 'free' | 'blk', blk = 과제별 상태(없으면 null), cur = 고른 과제 이름, view = 가운데 칸('task' 과제 | 'meet' 회의내용).
  //  im = 가져오기(W7): mon 고른 주(월요일), cache 읽은 주간 보고(월요일 → null 읽는 중 | { ok, row }), key 마지막으로 그린 주(스크롤 처음으로), html 마지막으로 그린 폼.
  //    cal = 가져오기 주 고르기 달력(맨 위 cal 과 같은 모양, awWp('imp')).
  form: 'free', blk: null, cur: '', view: 'task', hdOpen: '', im: { mon: '', cache: new Map(), dcache: new Map(), src: 'weekly', menu: false, key: '', html: '', cal: { open: false, y: 0, m: 0 } } };
//  근태 창의 화면('day' 일간 보고 | 'wlist' 주간 목록 | 'wedit' 주간 편집)과 받은 신원, 과제 목록(주간 목록에서 다른 주를 열 때 쓴다).
//  탭(docs/ATTEND-TABS.md): wk = 주간 탭의 마지막 화면('wlist' | 'wedit', '' 은 이 창에서 주간을 아직 안 엶),
//    pend = 처음 여는 탭을 기다리는 중({ kind: 'day' | 'week', t: 누른 시각 }, 없으면 null), mem = 화면별로 떠날 때의 초점 칸과 스크롤({ el, top }).
//    ready = 이 창이 첫 대상(payload)을 받았는가(받기 전에는 탭이 아무 일도 하지 않는다), seq = 주간 대상 순번(주 읽기를 시작할 때, 메인 창이 주간을 넣을 때,
//    숨길 때 올린다. 늦게 끝난 awGoWeek 이 그 사이 들어온 대상을 덮지 않게), wkStale = 숨은 주간 편집이 받은 과제 목록을 아직 그리지 않았다(들어올 때 그린다).
const ATW = { view: 'day', ctx: { me: null, projects: [] }, wk: '', pend: null, mem: { day: null, wlist: null, wedit: null }, ready: false, seq: 0, wkStale: false };
const ATW_PEND_MS = 8000;   // 처음 여는 탭의 회신을 기다리는 시간. 넘으면 다시 누를 수 있다(R4)
const __awDraftMem = new Map();            // 저장소가 막혔을 때만 쓰는 메모리본(일간 __attDraftMem 과 같다)
const __awSentSig = new Map();             // 월요일 → { sig, s }: 폼을 채워 보낸 상태와 그 모양. DB 저장 알림이 오면 이 모양 그대로인 임시 저장만 지운다
//  보낸 모양의 임시 저장을 DB 기록 알림 전에 지우지 않는다. 그 사이 다시 열면 기록이 아직 없어 처음 여는 주(일간 가져오기 기본 목록)로 열렸다(2026-11-16 사용자 결함).
function awSentKeep(mon){ const x = __awSentSig.get(mon); return !!x && !!AWE.p && AWE.mon === mon && awSig(awCur()) === x.sig; }

//  날짜: 한 주 = 달력 한 줄(일~토), 회사 보고 기간 = 그 줄의 월~토, DB 키(period_start)는 월요일(§13.2, 공용 달력 docs/CALENDAR-COMMON.md).
function awIsMon(s){ return atIsYmd(s) && calDow(s) === 1; }
function awMD(s){ return Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)); }
function awPeriodLabel(mon){ return awMD(mon) + ' ~ ' + awMD(calReportPeriod(mon).sat); }

/* ── 순수: 조립, 되살리기(시험 대상) ──
 *  결정 14(2026-10-30): 진행사항(prog), 차주계획(plan)은 자유 글이다. 과제투입시간은 진행사항과 따로 움직이는 목록이다:
 *  hrs = 과제명 목록(캘린더 과제 순서), hours = 과제명 → 시간. 맨먼스 집계의 원천이라 과제는 캘린더 과제에서만 고른다. */
function awBlockNorm(b){ const o = b && typeof b === 'object' ? b : {}; return { name: typeof o.name === 'string' ? o.name : '', text: typeof o.text === 'string' ? o.text : '', raw: typeof o.raw === 'string' ? o.raw : '' }; }
function awHoursVal(v){ const n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
//  과제투입시간 목록의 과제마다 시간(값이 없으면 0). 목록 순서 그대로.
function awHoursFor(hrs, hours){ const o = {}, h = hours || {}; for(const n of (hrs || [])) o[n] = awHoursVal(h[n]); return o; }
function awHoursTotal(hrs, hours){ const h = awHoursFor(hrs, hours); return Math.round(Object.keys(h).reduce((a, n) => a + h[n], 0) * 100) / 100; }
//  회사로: `[과제] : 시간` 줄들, `-----`, `합계 : n`(§13.2). 과제가 없으면 빈 글.
//    같은 통상명칭 과제는 한 이름(묶음, 구조 26)이라 한 줄로 나간다.
function awHoursText(hrs, hours){
  const h = awHoursFor(hrs, hours), names = Object.keys(h);
  if(!names.length) return '';
  return names.map(n => '[' + n + '] : ' + atHoursText(h[n])).join('\n') + '\n-----\n합계 : ' + atHoursText(awHoursTotal(hrs, hours));
}
//  과제별 블록을 `[과제명]` 줄 + 내용(비면 `-`) 글로(블록 사이 빈 줄 하나). 일간 보고를 진행사항 초안으로 옮길 때와 옛 임시 저장(v1)을 바꿀 때 쓴다.
function awBlocksText(blocks){
  return (blocks || []).filter(b => b && b.name).map(b => { const body = atBodyNorm(b.text); return '[' + b.name + ']\n' + (body.trim() ? body : '-'); }).join('\n\n');
}
//  네 칸 조립(미리보기와 보내기가 같은 함수를 쓴다). 진행사항, 차주계획, 회의내용은 칸의 글 그대로(앞 빈 줄과 끝 공백만 정리).
//    줄 앞 공백을 &nbsp; 로 바꾸는 것은 보내는 쪽(awBuildSubmit)이 한다.
//    과제별(s.form 'blk')이면 과제별 상태에서 조립하고 미처리사항(notendwork)이 더 있다(docs/WEEKLY-BLOCKS.md §2). 자유 입력은 notendwork 가 없다(W11).
//    s.heads = 머리 글 기억(없으면 이 계정 기억을 읽는다).
function awCompose(s){
  if(s && s.form === 'blk' && s.blk){
    const b = awBlkCompose(s.blk, s.heads || awHeadsLoad());
    return { content: awHoursText(b.names, b.hours), endwork: b.endwork, notendwork: b.notendwork, planwork: b.planwork, resultwork: atBodyNorm(s.meet) };
  }
  return { content: awHoursText(s.hrs, s.hours), endwork: atBodyNorm(s.prog), planwork: atBodyNorm(s.plan), resultwork: atBodyNorm(s.meet) };
}
//  과제투입시간 글에서 과제별 시간을 읽는다(`[과제] : 숫자` 줄만, 글 순서. `-----`, `합계 : n` 은 건너뛴다). 시간 표가 없는 옛 기록을 되살릴 때 쓴다.
function awParseHours(text){
  const h = {};
  for(const ln of atDecode(text).split('\n')){ const m = AT_EXACT_HEAD_RE.exec(ln); if(m && !(m[1] in h)) h[m[1]] = Number(m[2]); }
  return h;
}
//  과제투입시간 목록을 캘린더 과제 순서로(캘린더에 없는 이름은 그 뒤, 같은 이름은 한 번).
function awSortHrs(hrs, names){
  const order = new Map((names || []).map((n, i) => [n, i])), seen = new Set();
  const list = (hrs || []).map(String).filter(n => n.trim() && !seen.has(n) && seen.add(n));
  return list.map((n, i) => ({ n, i })).sort((a, b) => ((order.has(a.n) ? order.get(a.n) : 1e6) - (order.has(b.n) ? order.get(b.n) : 1e6)) || (a.i - b.i)).map(x => x.n);
}
//  보고 기록용 과제투입시간(cal_report_weekly_hours, 결정 14): [{name, catUid, projectUid, hours}], 0 시간은 넣지 않는다(호스트도 거른다).
//    catUid = 그 과제의 id(구조 22, 공식 과제 이관의 열쇠). 캘린더에 없는 이름이면 ''.
//    projectUid = 공식 과제(캘린더 과제 키 db-<uid>)의 uid, 개인 과제는 빈 값. 과제 이름이 바뀌어도 사람 사이 합산이 끊기지 않게 한다.
//    같은 통상명칭 묶음(구조 26)은 화면 목록 한 줄이고 그 key 가 대표 과제 id(공식 순서 맨 앞)라 줄도 대표 과제로 간다.
function awHoursPayload(hrs, hours, projects){
  const keyOf = new Map();
  for(const p of (projects || [])) if(!keyOf.has(p.name)) keyOf.set(p.name, String(p.key || ''));
  const h = awHoursFor(hrs, hours);
  return Object.keys(h).filter(n => h[n] > 0).map(n => {
    const k = keyOf.get(n) || '', m = AT_DB_CAT_RE.exec(k);
    return { name: n, catUid: k, projectUid: m ? m[1] : '', hours: Math.round(h[n] * 100) / 100 };
  });
}
//  이번 주 일간 보고(이 앱으로 보낸 것)를 모은다(§14.2). rows = [{date, content, memo?, lines?}], names = 캘린더 과제명(순서),
//    all = 내 과제 [{key, name}](이름이 같은 과제도 모두, atProjectsAll 과 같은 모양).
//    날짜마다 memo 가 문자열이면(새 보고, 구조 22) 그날 줄을 쓰고 과제는 줄의 과제 id(catUid)로만 찾는다(이름으로 찾지 않는다).
//    memo 가 null 이거나 없으면(옛 보고) 일간 글을 블록 규칙(atParseReport)으로 읽는다. 과제마다 그날 글을 날짜 순서로 그대로 이어 붙인다(날 사이 빈 줄 하나), 시간은 과제별 합계.
//    같은 줄 지우기는 하지 않는다(2026-11-05): 줄만 보고 지우면 머리 줄(1. 설계)이 빠져 다음 날 하위 항목이 엉뚱한 항목 밑으로 갔다.
//    사람마다 일간 쓰는 모양이 달라 항목별 합치기도 하지 않는다. 반복되는 머리 줄은 주간 편집 칸에서 사람이 정리한다.
//    prog = 진행사항 초안을 만들 과제별 블록(시간만 있는 과제도 들어간다), hours = 과제별 합계. 과제 미정으로 읽힌 글과 자유 메모는 넣지 않고 수만 센다.
//    memo = 날마다 자유 메모(날짜 순, 빈 줄로 잇는다). 자동 채움은 쓰지 않고 가져오기의 일간 보고(F12)가 맨 앞 공통 글로 쓴다.
//    opt.uniq(가져오기의 일간 보고, F12): 과제마다(메모는 메모끼리) 앞날에 나온 줄은 한 번만 둔다(awDailyUniq, 머리 줄은 남긴다). 자동 채움(W8)은 지금처럼 그대로 잇는다.
function awDailyCollect(rows, names, all, opt){
  const lines = new Map(), sum = {}, memos = [], uniq = !!(opt && opt.uniq), seen = new Map();
  let skipped = 0, days = 0;
  //  그날 글(줄 끝 공백만 걷고, 앞뒤 빈 줄만 뺀다. 안쪽 빈 줄과 들여쓰기는 그대로).
  const dayText = (t, k) => {
    const d = String(t).split('\n').map(ln => ln.replace(/\s+$/, '')).join('\n').replace(/^\n+|\n+$/g, '');
    if(!uniq || !d) return d;
    if(!seen.has(k)) seen.set(k, new Set());
    return awDailyUniq(d, seen.get(k));
  };
  for(const r of (rows || []).slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)){
    days++;
    const pr = typeof r.memo === 'string' ? atSavedParts(r, names, all || []) : atParseReport(r.content, names);
    if(pr.memo.trim()){ skipped++; const m = dayText(pr.memo, '\n'); if(m) memos.push(m); }
    for(const b of pr.blocks){
      if(!b.name){ skipped++; continue; }
      if(atHoursOk(b.hours) && b.hours > 0) sum[b.name] = (sum[b.name] || 0) + b.hours;
      if(!lines.has(b.name)) lines.set(b.name, []);
      const day = dayText(b.text, b.name);
      if(day) lines.get(b.name).push(day);
    }
  }
  const prog = (names || []).filter(n => (lines.get(n) || []).length || sum[n] > 0).map(n => ({ name: n, text: (lines.get(n) || []).join('\n\n'), raw: '' }));
  const hours = {};
  for(const n of Object.keys(sum)) hours[n] = Math.round(sum[n] * 100) / 100;
  return { prog, hours, skipped, days, memo: memos.join('\n\n') };
}
//  그날 글에서 그 과제의 앞날에 나온 줄을 뺀다(seen = 본 줄, 줄 앞뒤 공백은 보지 않는다). 빈 줄은 거르지 않는다.
//    다만 이미 나온 줄이라도 바로 다음 줄이 새 줄이고 그 줄의 머리이면(다음 줄이 더 들여 쓰였거나, `1.` `가.` `■` 처럼 머리 표시로 시작하는 줄) 남긴다.
//    머리 줄까지 지우면 새 하위 항목이 앞 항목 밑으로 붙는다(2026-11-05 에 자동 채움에서 줄 지우기를 뺀 까닭).
function awDailyUniq(text, seen){
  const ls = text.split('\n'), key = ln => ln.trim(), ind = ln => ln.length - ln.replace(/^\s+/, '').length;
  const fresh = ls.map(ln => !key(ln) || !seen.has(key(ln)));
  const out = ls.filter((ln, i) => {
    if(fresh[i]) return true;
    const nx = ls[i + 1];
    return nx != null && !!key(nx) && fresh[i + 1] && (ind(nx) > ind(ln) || /^\s*(\d+[.)]|[가-힣][.)]|[■□●○◆◇▶▷※#])/.test(ln));
  });
  for(const ln of ls) if(key(ln)) seen.add(key(ln));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}
//  과제별 상태(blk)가 있으면 그것도 넣는다(입력 방식 자체는 넣지 않는다: 바꾸기만 해서는 고친 것이 아니다).
function awSig(s){
  const a = [String(s.subj || ''), String(s.prog || ''), String(s.plan || ''), (s.hrs || []).map(n => [n, awHoursVal((s.hours || {})[n])]), String(s.meet || '')];
  if(s.blk) a.push(s.blk.tasks.map(t => [t.name, String(t.prog || ''), String(t.todo || ''), String(t.plan || ''), awHoursVal(t.hours)]));
  return JSON.stringify(a);
}
//  과제투입시간(보낼 과제와 시간): 과제별이면 조립에 드는 과제, 자유 입력이면 목록 그대로. 막는 규칙(awProblems)과 hours 구조가 쓴다.
function awHoursOf(s){
  if(s && s.form === 'blk' && s.blk){ const b = awBlkCompose(s.blk, {}); return { hrs: b.names, hours: b.hours }; }
  return { hrs: (s && s.hrs) || [], hours: (s && s.hours) || {} };
}
//  보내기를 막는 까닭(§14.3): 과제투입시간에 과제가 하나도 없음. 진행사항이 비어도 막지 않는다(사용자 판단). 시간 합계 검사는 하지 않는다.
function awProblems(s){ return { noHours: !(s.hrs || []).length }; }
/* ── 과제별 입력(docs/WEEKLY-BLOCKS.md W1~W11, 2026-11-18 회의 14번): 순수 조립, 나누기(시험 대상) ──
 *  입력 방식 form = 'free'(자유 입력, 위 함수들 그대로) | 'blk'(과제별). 두 방식의 상태는 따로 두고 회의내용(meet)만 같이 쓴다.
 *  blk = { tasks: [{ catUid, name, prog, todo, plan, hours }] }(캘린더 과제 순서). prog 진행사항, todo 미처리사항, plan 차주계획.
 *  과제별 원본은 DB 에 남기지 않는다(W9). 다시 열면 저장된 글을 [과제명] 머리 줄로 나눈다(awSplitByTask, W10). */
const AW_FORM_PREFIX = 'tc_awForm:';   // 옛 입력 방식 기억(값 'free' | 'blk'). 지금은 근태 보고 설정(tc_attSet 의 weekly.form)이 처음 읽을 때 옮겨 담기만 한다
const AW_HEAD_PREFIX = 'tc_awHead:';   // 과제 머리 글(이 PC 계정별). 값 { v:1, heads: { 과제 키(catUid, 없으면 이름): 글 } }
const AW_BLK_FIELDS = ['prog', 'todo', 'plan'];
const AW_BLK_LABEL = { prog: '진행사항', todo: '미처리사항', plan: '차주계획' };
function awTaskNorm(t){
  const o = t && typeof t === 'object' ? t : {}, s = k => typeof o[k] === 'string' ? o[k] : '';
  return { catUid: s('catUid'), name: s('name'), prog: s('prog'), todo: s('todo'), plan: s('plan'), hours: awHoursVal(o.hours) };
}
function awBlkNorm(b){
  if(!b || typeof b !== 'object' || !Array.isArray(b.tasks)) return null;
  const seen = new Set();
  return { tasks: b.tasks.map(awTaskNorm).filter(t => t.name.trim() && !seen.has(t.name) && seen.add(t.name)) };
}
function awBlkCopy(b){ return b && Array.isArray(b.tasks) ? { tasks: b.tasks.map(t => Object.assign({}, t)) } : null; }
//  과제 순서(캘린더 과제 순서, 캘린더에 없는 이름은 그 뒤). 새 객체를 돌려준다.
function awBlkSorted(b, names){
  if(!b) return null;
  const order = awSortHrs(b.tasks.map(t => t.name), names);
  return { tasks: order.map(n => b.tasks.find(t => t.name === n)) };
}
function awHeadKey(t){ return String((t && (t.catUid || t.name)) || ''); }
function awTaskHasText(t){ return AW_BLK_FIELDS.some(k => String(t[k] || '').trim()); }
//  글에 그 과제의 머리 줄([과제명] 한 줄이나 [과제명](…) 처럼 뒤에 글이 붙은 줄)이 이미 있는가. 있으면 조립에서 [과제명]을 또 붙이지 않는다.
function awHasLabel(text, name){ const l = '[' + name + ']'; return String(text || '').split('\n').some(ln => ln === l || ln.startsWith(l + '(')); }
//  조립에 드는 과제: 시간이 있거나 세 칸 중 하나라도 글이 있는 과제. 0시간 빈 과제(고정 과제의 빈 블록 등)는 빠진다(일간 회의 12번과 같은 규칙).
function awBlkUsed(blk){ return ((blk && blk.tasks) || []).filter(t => awHoursVal(t.hours) > 0 || awTaskHasText(t)); }
//  과제별 조립(§2, 인트라넷 글 모양은 자유 입력과 같다). heads = { 과제 키: 머리 글 }.
//    진행사항: 과제 순서대로 머리 글(있으면) + [과제명] + 글(비면 -), 과제 사이 빈 줄. 미처리사항, 차주계획: 글이 있는 과제만 [과제명] + 글.
//    names, hours = 과제투입시간(awHoursText, awHoursPayload 에 그대로 넘긴다).
//    같은 통상명칭 과제는 한 과제(묶음, 구조 26)라 머리도 하나다.
function awBlkCompose(blk, heads){
  const used = awBlkUsed(blk), hd = heads || {};
  const endwork = used.map(t => {
    const body = atBodyNorm(t.prog), h = atBodyNorm(hd[awHeadKey(t)] || '');
    return [h, awHasLabel(body, t.name) ? '' : '[' + t.name + ']', body.trim() ? body : '-'].filter(Boolean).join('\n');
  }).join('\n\n');
  const part = k => used.map(t => ({ t, b: atBodyNorm(t[k]) })).filter(x => x.b.trim())
    .map(x => awHasLabel(x.b, x.t.name) ? x.b : '[' + x.t.name + ']\n' + x.b).join('\n\n');
  const hours = {};
  for(const t of used) hours[t.name] = awHoursVal(t.hours);
  return { names: used.map(t => t.name), hours, endwork, notendwork: part('todo'), planwork: part('plan') };
}
//  저장된 글을 [과제명] 머리 줄로 나눈다(W10). names = 찾을 과제 이름, heads = { 이름: 머리 글 }.
//    [과제명] 한 줄은 머리라 빠지고, [과제명](…) 처럼 뒤에 글이 붙은 줄은 그 과제 글의 첫 줄로 남는다.
//    머리 앞 글과 모르는 머리(찾을 이름에 없는 [이름]) 아래 글은 common(공통 글)으로 모은다. 모르는 머리 줄도 그대로 남긴다(글을 버리지 않는다).
//    그 과제 머리 줄 바로 위에 그 과제의 머리 글이 있으면 앞 글에서 뺀다(조립의 반대). `-` 한 줄은 빈 글이다. 같은 과제가 두 번 나오면 빈 줄로 잇는다.
function awSplitByTask(text, names, heads){
  const known = new Set(names || []), hd = heads || {}, parts = new Map(), common = [];
  let cur = common;
  for(const ln of atDecode(text).split('\n')){
    const m = /^\[([^\]\n]+)\](.*)$/.exec(ln.replace(/\s+$/, ''));
    if(m && known.has(m[1])){
      const h = atBodyNorm(hd[m[1]] || '');
      if(h){
        const hl = h.split('\n');
        let end = cur.length; while(end > 0 && !cur[end - 1].trim()) end--;
        if(end >= hl.length && cur.slice(end - hl.length, end).map(x => x.replace(/\s+$/, '')).join('\n') === h) cur.length = end - hl.length;
      }
      if(parts.has(m[1])){ const a = parts.get(m[1]); while(a.length && !a[a.length - 1].trim()) a.pop(); if(a.length) a.push(''); } else parts.set(m[1], []);
      cur = parts.get(m[1]);
      if(m[2]) cur.push(ln);
      continue;
    }
    if(m) cur = common;
    cur.push(ln);
  }
  const fin = a => { const t = atBodyNorm(a.join('\n')); return t === '-' ? '' : t; };
  const out = new Map();
  for(const [k, a] of parts) out.set(k, fin(a));
  return { common: fin(common), parts: out };
}
//  과제별 상태를 글 셋과 시간에서 만든다(W10: 완료한 주를 과제별로 다시 열 때, 자유 입력에서 처음 과제별로 바꿀 때).
//    t = { prog, todo, plan, hrs, hours }, projects = [{ key, name }], heads = 머리 글 기억({ 과제 키: 글 }).
//    과제 = 시간 목록의 과제 + 글에서 찾은 과제(캘린더 과제 순서). 못 찾은 글(공통 글)은 그 칸의 맨 앞 과제 글 앞에 둔다.
function awBlkFromTexts(t, projects, heads){
  const proj = projects || [], names = proj.map(p => p.name), hrs = (t.hrs || []).map(String), hd = heads || {};
  const known = [...new Set(names.concat(hrs))], keyOf = new Map();
  for(const p of proj) if(!keyOf.has(p.name)) keyOf.set(p.name, String(p.key || ''));
  const hdByName = {};
  for(const n of known){ const h = hd[keyOf.get(n) || n] || hd[n]; if(h) hdByName[n] = h; }
  const sp = { prog: awSplitByTask(t.prog, known, hdByName), todo: awSplitByTask(t.todo, known, {}), plan: awSplitByTask(t.plan, known, {}) };
  const list = awSortHrs(hrs.concat(...AW_BLK_FIELDS.map(k => [...sp[k].parts.keys()])), names);
  const tasks = list.map(n => awTaskNorm({ catUid: keyOf.get(n) || '', name: n, prog: sp.prog.parts.get(n) || '', todo: sp.todo.parts.get(n) || '',
                                          plan: sp.plan.parts.get(n) || '', hours: (t.hours || {})[n] }));
  for(const k of AW_BLK_FIELDS){
    const c = sp[k].common;
    if(c && tasks.length) tasks[0][k] = tasks[0][k] ? c + '\n' + tasks[0][k] : c;
  }
  return { tasks };
}
//  처음 여는 주의 과제별 상태(W8): 이번 주 일간 보고에서 진행사항과 시간만(미처리사항, 차주계획은 비움), 고정 과제는 빈 블록.
//    rows = 그 주 일간(atRowNorm), projects = 내 과제, all = 이름이 같은 과제도 모두(awDailyCollect), pins = 고정 과제 id(Set).
function awBlkFromDaily(rows, projects, all, pins){
  const proj = projects || [], names = proj.map(p => p.name), keyOf = new Map(), tasks = [];
  for(const p of proj) if(!keyOf.has(p.name)) keyOf.set(p.name, String(p.key || ''));
  if(rows){
    const c = awDailyCollect(rows, names, all);
    for(const b of c.prog) tasks.push(awTaskNorm({ catUid: keyOf.get(b.name) || '', name: b.name, prog: b.text, hours: c.hours[b.name] || 0 }));
  }
  for(const x of proj) if(pins && atPinnable(x) && pins.has(x.key) && !tasks.some(t => t.name === x.name)) tasks.push(awTaskNorm({ catUid: x.key, name: x.name }));
  return awBlkSorted({ tasks }, names);
}
//  가져오기 넣기(W7): 그 칸 끝에 줄 바꿈으로 잇는다.
function awJoinText(a, b){ return String(a || '').trim() ? String(a).replace(/\n+$/, '') + '\n' + b : b; }

/* ── 신원, 과제, 임시 저장 ── */
function awWho(){
  if(ATTENDWIN){
    const me = ATW.ctx.me;
    if(me && me.userId != null && String(me.userId) !== '') return String(me.userId);
    if(me && me.loginId) return String(me.loginId);
    return 'me';
  }
  return rptDraftWho();
}
function awProjects(){
  if(!ATTENDWIN){ try{ return atNormProjects(atBuildProjects()); }catch(_){} }
  return ATW.ctx.projects || [];
}
function awProjNames(){ return awProjects().map(x => x.name); }
//  근태 이름의 과제 id(묶음은 대표 과제, 목록에 없으면 '')
function awKeyOfName(n){ return (awProjects().find(p => p.name === n) || {}).key || ''; }
//  과제 id 찾기용 목록(이름이 같은 과제도 모두). 근태 창은 주간 맥락(ATW.ctx)의 과제 원본으로 만든다.
function awProjectsAll(){
  if(!ATTENDWIN){ try{ return atNormProjectsAll(atBuildProjects()); }catch(_){} }
  return ATW.ctx.allProjects || atNormProjectsAll(ATW.ctx.projects || []);
}
//  과제 색을 id 로 찾는 목록: 근태 창이 아니면 캘린더 과제 전부(묶인 과제도 하나씩, 내 과제 순서), 근태 창은 받은 목록(L = awProjects())
function awColorList(L){
  if(!ATTENDWIN){ try{ return atBuildProjects(); }catch(_){} }
  return L || awProjects();
}
//  과제 색(달력과 같은 색). key(과제 id)를 주면 id 로 먼저 찾는다(이름이 같은 과제가 여럿일 때, 월별 주간보고 막대 F23)
function awProjColor(name, key){
  const L = awProjects();
  let x = null;
  if(key) x = awColorList(L).find(p => p.key === key) || null;
  if(!x) x = L.find(p => p.name === name) || null;
  return x ? x.color : validColor('');
}
//  색 겹침 빗금(2026-12-11, docs/WEEKLY-BAR-UX-REVIEW.md 4.3 의 8): 과제 색을 찾는 목록 순서에서 앞 과제와 같은 색이거나
//    OKLab 거리(x100)가 AW_TEX_DE 미만이면 뒤 과제에 빗금. 과제 색 자체는 바꾸지 않는다(달력과 같은 색). 빗금 칠 과제 id 의 집합.
//    5 는 PALETTE 에서 완전히 같은 색과 거의 같은 세 쌍(2.9, 3.2, 3.8)만 잡는다(10 이면 나란히 두면 갈리는 초록과 올리브 9.3 까지 잡힌다).
const AW_TEX_DE = 5;
function awOklab(hex){
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const r = lin(parseInt(hex.slice(1, 3), 16)), g = lin(parseInt(hex.slice(3, 5), 16)), b = lin(parseInt(hex.slice(5, 7), 16));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
//  Math.hypot 대신 제곱합: item-order 시험이 Math.hypot 개수로 끌기 문턱 사본을 센다(문턱은 ordDragInit 한 곳)
function awLabDist(p, q){ const a = p[0] - q[0], b = p[1] - q[1], c = p[2] - q[2]; return Math.sqrt(a * a + b * b + c * c) * 100; }
function awTexKeys(list){
  const out = new Set(), seen = [];
  for(const p of (list || [])){
    if(!p || p.key == null) continue;
    const c = validColor(p.color).toLowerCase(), lab = awOklab(c);
    if(seen.some(s => s.c === c || awLabDist(s.lab, lab) < AW_TEX_DE)) out.add(String(p.key));
    seen.push({ c, lab });
  }
  return out;
}
//  월별 카드의 색 찾기(그릴 때 한 번 만든다): awProjColor 와 같은 규칙(id 로 먼저, 없으면 이름)으로 { color, tex }.
function awCardColors(){
  const L = awProjects(), A = awColorList(L), tex = awTexKeys(A);
  return (name, key) => {
    let x = key ? (A.find(p => p.key === key) || null) : null;
    if(!x) x = L.find(p => p.name === name) || null;
    return x ? { color: x.color, tex: tex.has(String(x.key)) } : { color: validColor(''), tex: false };
  };
}
function awDraftKey(mon){ return AW_DRAFT_PREFIX + awWho() + ':' + mon; }
//  v3(docs/WEEKLY-BLOCKS.md §3) = v2 + form('free' | 'blk', 그 주를 쓰던 입력 방식) + blk(과제별 상태 { tasks:[{catUid, name, prog, todo, plan, hours}] } 또는 null).
//    두 입력 방식의 상태를 따로 두고 회의내용(meet)은 같이 쓴다. v1, v2 는 그대로 읽고 자유 입력으로 연다(blk null).
//  v2(결정 14) = { v:2, subj, picked, prog:'글', plan:'글', hrs:[과제명], hours:{과제명: 시간}, meet, savedAt }. 과제는 이름으로 저장한다.
//  v1(결정 13 의 블록) = { v:1, prog:[{name, text}], plan:[...], hours, ... }: 블록을 `[과제명]` 글로 바꾸고, 진행사항 블록의 과제를 과제투입시간 목록으로 옮긴다.
function awDraftNorm(o){
  if(!o || typeof o !== 'object' || (o.v !== 1 && o.v !== 2 && o.v !== 3)) return null;
  const hours = {};
  if(o.hours && typeof o.hours === 'object') for(const k of Object.keys(o.hours)){ const n = Number(o.hours[k]); if(isFinite(n)) hours[k] = n; }
  const base = { v: 3, subj: o.picked ? String(o.subj == null ? '' : o.subj) : '', picked: String(o.picked || ''), hours,
                 meet: String(o.meet == null ? '' : o.meet), savedAt: typeof o.savedAt === 'string' ? o.savedAt : '',
                 form: o.v === 3 && o.form === 'blk' ? 'blk' : 'free', blk: o.v === 3 ? awBlkNorm(o.blk) : null };
  if(o.v === 2 || o.v === 3) return Object.assign(base, { prog: String(o.prog == null ? '' : o.prog), plan: String(o.plan == null ? '' : o.plan),
                                             hrs: (Array.isArray(o.hrs) ? o.hrs : []).filter(n => typeof n === 'string') });
  const bl = a => (Array.isArray(a) ? a : []).filter(b => b && typeof b === 'object').map(awBlockNorm);
  const pb = bl(o.prog);
  return Object.assign(base, { prog: awBlocksText(pb), plan: awBlocksText(bl(o.plan)), hrs: pb.filter(b => b.name).map(b => b.name) });
}
function awDraftGet(mon){
  if(PEER || !awIsMon(mon)) return null;
  const k = awDraftKey(mon);
  if(__awDraftMem.has(k)) return awDraftNorm(__awDraftMem.get(k));
  try{ const raw = localStorage.getItem(k); return raw == null ? null : awDraftNorm(JSON.parse(raw)); }catch(_){ return null; }
}
function awDraftPut(mon, s){
  if(PEER || !awIsMon(mon) || !s) return null;
  const k = awDraftKey(mon);
  const v = { v: 3, form: s.form === 'blk' ? 'blk' : 'free', subj: String(s.subj || ''), picked: String(s.picked || ''), prog: String(s.prog || ''), plan: String(s.plan || ''),
              hrs: (s.hrs || []).slice(), hours: awHoursFor(s.hrs, s.hours), meet: String(s.meet || ''), blk: awBlkCopy(s.blk), savedAt: new Date().toISOString() };
  try{ localStorage.setItem(k, JSON.stringify(v)); __awDraftMem.delete(k); return v; }
  catch(_){ __awDraftMem.set(k, v); return null; }
}
function awDraftDel(mon){
  if(PEER || !awIsMon(mon)) return;
  const k = awDraftKey(mon);
  __awDraftMem.delete(k);
  try{ localStorage.removeItem(k); }catch(_){}
}
//  이 계정의 주간 임시 저장 전부(목록의 작성 중). [{ mon, d }]
function awDraftList(){
  if(PEER) return [];
  const pre = AW_DRAFT_PREFIX + awWho() + ':', out = new Map();
  try{ for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && k.startsWith(pre)) out.set(k, null); } }catch(_){}
  for(const k of __awDraftMem.keys()) if(k.startsWith(pre)) out.set(k, null);
  const list = [];
  for(const k of out.keys()){ const mon = k.slice(pre.length); if(!awIsMon(mon)) continue; const d = awDraftGet(mon); if(d) list.push({ mon, d }); }
  return list;
}
function awDraftPrune(){
  const cut = addDays(todayYmd(), -AW_DRAFT_KEEP_DAYS);
  for(const x of awDraftList()) if(x.mon < cut) awDraftDel(x.mon);
}
//  입력 방식(W2): 근태 보고 설정의 주간 항목(weekly.form, 이 PC 계정별). 처음은 자유 입력.
const __awMem = new Map();   // localStorage 를 못 쓸 때 이 창 안의 기억(머리 글)
function awFormLoad(){ return atsGet('weekly.form') === 'blk' ? 'blk' : 'free'; }
function awFormSave(f){ atsSet('weekly.form', f === 'blk' ? 'blk' : 'free'); }
//  머리 글(W4): 과제마다 한 줄, 이 PC 계정별 기억. 키는 과제 id(catUid, 없으면 이름).
function awHeadsLoad(){
  if(PEER) return {};
  const k = AW_HEAD_PREFIX + awWho();
  let o = null; try{ const s = localStorage.getItem(k); o = s != null ? JSON.parse(s) : (__awMem.get(k) || null); }catch(_){ o = __awMem.get(k) || null; }
  const out = {};
  if(o && o.v === 1 && o.heads && typeof o.heads === 'object') for(const x of Object.keys(o.heads)) if(typeof o.heads[x] === 'string' && o.heads[x]) out[x] = o.heads[x];
  return out;
}
function awHeadsSave(h){
  if(PEER) return;
  const k = AW_HEAD_PREFIX + awWho(), v = { v: 1, heads: h || {} };
  __awMem.set(k, v);
  try{ localStorage.setItem(k, JSON.stringify(v)); }catch(_){}
}
//  고정 과제(일간과 같은 기억 tc_attPin:<계정>, 같은 두 함수와 같은 계정 atPrefWho. 7.3)
function awPinLoad(){ return atPinLoad(); }
function awPinSave(set){ atPinSave(set); }

/* ── 월별 주간보고(§13.1, F23 2026-11-27 시안 C) ──
 *  근태 [주간]의 첫 화면은 그 달 달력의 줄마다 카드 하나다(calMonthGrid 줄, 보고 기간 월~토, 위에서 아래로). 달은 일간과 같은 ATT.anchor 이고
 *  맨 위 이동 줄(‹ 오늘 ›, ←, →, Home)이 옮긴다. 근태 창은 이동 줄이 없어 목록 머리 줄에 같은 ‹ 오늘 › 제목을 둔다.
 *  ★ 달이 걸친 주는 두 달에 다 나온다(docs/CALENDAR-COMMON.md 2.1). 같은 보고라 제목, 상태, 시간이 같고 달 합계는 두지 않는다.
 *  ★ 제목: 보낸 보고나 임시 저장의 제목, 둘 다 없으면 보고 있는 달 기준 calWeekTitle(sun, y, m). 처음 쓰는 주를 카드로 열면 그 제목으로 연다(정책 2).
 *  ★ 시간 막대: 그 주 합계가 100%, 과제는 과제 id 로 센다(이름은 보이기만), 많은 순 5개까지 따로, 나머지와 5% 미만은 회색 그 외 한 조각. */
function awRowNorm(x){
  if(!x || typeof x !== 'object') return null;
  const ps = String(x.periodStart || '').slice(0, 10);
  if(!awIsMon(ps)) return null;   // 한 주 = 월~일. 월요일에 시작하지 않는 옛 기록(보고서 창의 아무 기간)은 이 목록에 넣지 않는다
  const s = k => String(x[k] == null ? '' : x[k]);
  return { periodStart: ps, periodEnd: atIsYmd(s('periodEnd').slice(0, 10)) ? s('periodEnd').slice(0, 10) : calReportPeriod(ps).sat,
           subject: s('subject'), content: s('content'), endwork: s('endwork'), plan: s('plan'), meeting: s('meeting'), composedAt: s('composedAt'),
           //  미처리사항(구조 24). null = 이 앱이 그 주 미처리사항을 다루지 않았다(자유 입력, 구조 24 전)
           notendwork: x.notendwork == null ? null : String(x.notendwork),
           //  과제투입시간 줄(결정 14). 시간 표가 없는 DB(호스트가 hours 를 싣지 않음)면 null 이고, 그때는 글(content)에서 되살린다. catUid = 과제 id(구조 22, 없으면 '')
           hours: Array.isArray(x.hours) ? x.hours.filter(h => h && typeof h === 'object' && h.name != null)
             .map(h => ({ name: String(h.name), projectUid: String(h.projectUid || ''), catUid: String(h.catUid || ''), hours: awHoursVal(h.hours) })) : null };
}
//  호스트 읽기 상한(ReportDb.ListMaxDays 400일) 안에서 나눠 읽는 한 번의 일수
const AW_CHUNK = 380;
//  보고 있는 달 { y, m(0부터), key 'YYYY-MM', from 첫 줄 월요일, to 끝 줄 토요일, weeks [{ sun, mon, sat }] }. 달은 일간과 같은 ATT.anchor.
function awListMonth(){
  const R = pcMonthRange(ATT.anchor || todayYmd()), g = calMonthGrid(R.y, R.m), weeks = [];
  //  보고 기간(월~토)에 그 달 날짜가 하루도 없는 줄은 뺀다(0.30.0 검토 P1: 말일이 일요일인 달의 끝 줄은 월~토가 모두 다음 달이다)
  const ym = R.y + '-' + pad(R.m + 1);
  for(let r = 0; r < g.weeks; r++){ const sun = addDays(g.from, r * 7), mon = addDays(sun, 1), sat = addDays(sun, 6); if(mon.slice(0, 7) === ym || sat.slice(0, 7) === ym) weeks.push({ sun, mon, sat }); }
  return { y: R.y, m: R.m, key: R.y + '-' + pad(R.m + 1), from: weeks[0].mon, to: weeks[weeks.length - 1].sat, weeks };
}
//  달 옮기기(0 = 오늘이 든 달). 일간의 atMove, atToday 와 같은 기준(ATT.anchor)이다
function atAnchorMove(d){
  if(!d){ ATT.anchor = todayYmd(); return; }
  const x = parseYmd(ATT.anchor || todayYmd());
  ATT.anchor = ymd(new Date(x.getFullYear(), x.getMonth() + d, 1));
}
//  근태 창 목록 머리의 ‹ 오늘 ›(근태 창에는 상단바 이동 줄이 없다). 메인 창과 브라우저는 상단바(atNavMove)가 옮긴다.
function awListMove(d){ atAnchorMove(d); awListLoad(); }
//  주간보고를 쓰던 주의 달(근태 창이 편집에서 목록으로 돌아갈 때). 제목이 토요일이 든 달 기준이면 그 달, 아니면 월요일이 든 달
function awWeekAnchor(mon, subj){
  const sat = calReportPeriod(mon).sat;
  return String(subj || '').startsWith(Number(sat.slice(5, 7)) + '월 ') && sat.slice(5, 7) !== mon.slice(5, 7) ? sat : mon;
}
//  그 주의 과제별 시간 [{ key, name, hours }](많은 순). 임시 저장이 있으면 그것(편집 화면이 여는 것), 아니면 보낸 기록.
//    과제는 id 로 센다: 기록은 줄의 catUid(없으면 공식 과제 uid, 그것도 없으면 이름), 임시 저장은 과제별 catUid 나 이름으로 찾은 캘린더 과제 id.
//    같은 통상명칭 묶음(구조 26)은 묶음의 어느 과제 id 든 대표 과제 하나로 센다(atRepKey).
function awWeekTasks(row, draft, projects){
  const keyOf = new Map();
  for(const p of (projects || [])) if(p && !keyOf.has(p.name)) keyOf.set(p.name, String(p.key || ''));
  const acc = new Map();
  const add = (key, name, h) => {
    h = awHoursVal(h); name = String(name || ''); if(!h || !name.trim()) return;
    const k = (key && atRepKey(key)) || keyOf.get(name) || ('n:' + name), x = acc.get(k);
    if(x) x.hours += h; else acc.set(k, { key: k, name, hours: h });
  };
  if(draft){
    if(draft.form === 'blk' && draft.blk) for(const t of draft.blk.tasks) add(t.catUid, t.name, t.hours);
    else for(const n of (draft.hrs || [])) add('', n, (draft.hours || {})[n]);
  } else if(row){
    if(Array.isArray(row.hours) && row.hours.length) for(const h of row.hours) add(h.catUid || (h.projectUid ? 'db-' + h.projectUid : ''), h.name, h.hours);
    else { const h = awParseHours(row.content); for(const n of Object.keys(h)) add('', n, h[n]); }
  }
  return [...acc.values()].map(x => Object.assign(x, { hours: Math.round(x.hours * 100) / 100 })).sort((a, b) => b.hours - a.hours);
}
//  막대 모양(순수, 2026-12-11 안 C, docs/WEEKLY-BAR-UX-REVIEW.md 4.3). 하루 AW_DAY_H 시간, 기본 한 주 AW_WEEK_H 시간(8시간 x 5일).
//    scale = 그 카드의 자 끝: 합계가 40 이하면 40, 넘으면 합계를 8의 배수로 올린 값(40.5 와 41~48 은 48, 52 는 56, 60 은 64). 카드마다 그 주 자료로만 정한다.
//    segs = 과제 전부(많은 순, 묶지 않는다). left = 앞 과제까지의 누적 시간 / scale, pct = 시간 / scale(둘 다 %). 마지막 조각은 합계 / scale 에서 끝난다.
const AW_DAY_H = 8, AW_WEEK_H = 40;
function awBarScale(total){ return total > AW_WEEK_H ? Math.ceil(total / AW_DAY_H) * AW_DAY_H : AW_WEEK_H; }
function awBarModel(tasks){
  const all = (tasks || []).filter(t => t && t.hours > 0).slice().sort((a, b) => b.hours - a.hours);
  const total = Math.round(all.reduce((a, t) => a + t.hours, 0) * 100) / 100;
  if(!total) return { total: 0, scale: AW_WEEK_H, segs: [] };
  const scale = awBarScale(total);
  let acc = 0;
  const segs = all.map(t => { const s = Object.assign({}, t, { left: acc / scale * 100, pct: t.hours / scale * 100 }); acc += t.hours; return s; });
  return { total, scale, segs };
}
//  그 주 근무 시간(바탕 칸): 카드의 월요일부터 금요일까지 공휴일(holidayOn)이 아닌 날 수 x 8
function awWorkHours(mon){
  let n = 0;
  for(let i = 0; i < 5; i++) if(!holidayOn(addDays(mon, i))) n++;
  return n * AW_DAY_H;
}
//  눈금 줄(막대 아래): 8시간마다 짧은 금과 숫자. 0 은 쓰지 않고 끝 숫자는 오른쪽 끝에 맞춘다. 읽는 글은 막대 aria-label 이 맡아 aria-hidden.
function awTicksHtml(scale){
  let h = '<div class="aw-tk" aria-hidden="true">';
  for(let v = AW_DAY_H; v <= scale; v += AW_DAY_H){
    const p = (v / scale * 100).toFixed(3) + '%', end = v === scale;
    h += '<i style="left:' + (end ? 'calc(100% - 1px)' : p) + '"></i><span' + (end ? ' class="end"' : '') + ' style="left:' + p + '">' + v + '</span>';
  }
  return h + '</div>';
}
//  카드 하나의 상태(순수에 가깝다: 기록, 임시 저장, 과제 목록을 받는다). known = 그 달 기록을 읽었다(아직이면 상태와 막대를 비워 둔다).
//    status 'done' 완료 | 'draft' 작성 중 | 'none' 미작성, title(정책 2, 3), fresh = 처음 쓰는 주(카드로 열면 보고 있는 달 기준 제목으로 연다).
function awCardItem(w, M, row, draft, known, projects){
  const has = !!(row || draft);
  const title = (draft && draft.subj) || (row && row.subject) || (has ? calWeekTitle(w.mon) : calWeekTitle(w.sun, M.y, M.m));
  return { mon: w.mon, sun: w.sun, title, row, draft, known, fresh: known && !has,
           status: !known ? '' : draft ? 'draft' : row ? 'done' : 'none', bar: awBarModel(has ? awWeekTasks(row, draft, projects) : []) };
}
//  그 달 카드 전부. 기록은 읽은 것(AWL.rows), 임시 저장은 이 PC 것(주마다 하나).
function awListItems(M){
  const known = !HOST || AWL.ym === M.key, rows = new Map(), drafts = new Map(), projects = awProjects();
  if(HOST) for(const r of AWL.rows) rows.set(r.periodStart, r);
  for(const x of awDraftList()) drafts.set(x.mon, x.d);
  return M.weeks.map(w => awCardItem(w, M, rows.get(w.mon) || null, drafts.get(w.mon) || null, known, projects));
}
const AW_ST_TEXT = { done: '완료', draft: '작성 중', none: '미작성' };
//  보고 기록 나눠 읽기(공용: 주간보고 목록 reportWeeklyList, 근태 보고 검색의 일간 reportDailyList). 호스트 상한(ReportDb.ListMaxDays)을 넘으면
//  to 에서 거꾸로 AW_CHUNK 일씩 나눠 읽는다. floor 가 빈 문자열이면 처음 기록까지(전체): 기록이 두 번 연달아 비는 곳까지 거슬러 간다(하한 2020-01-01).
//  args = 요청에 더 실을 것(detail 등), norm = 행 고쳐 읽기(못 읽는 행은 null 로 뺀다). stale 은 '그 사이 다시 읽었다'를 알려 주는 함수(옛 회신을 버린다, 없어도 된다).
//  반환: { rows, lo }(norm 을 거친 행, lo = 읽은 맨 앞 날) | { err }(호스트 회신 또는 {}) | { stale: true }
async function rptChunkRead(cmd, args, norm, floor, to, stale){
  const all = !floor, lo0 = floor || '2020-01-01';
  const rows = []; let hi = to, lo = hi, empty = 0, err = null;
  for(let n = 0; n < 12; n++){
    const f0 = addDays(hi, -(AW_CHUNK - 1)), from = f0 < lo0 ? lo0 : f0;
    let r = null;
    try{ r = await hostRequest(cmd, Object.assign({ from, to: hi }, args || {})); }catch(_){ r = null; }
    if(stale && stale()) return { stale: true };
    if(!r || !r.ok){ err = r || {}; break; }
    const got = (Array.isArray(r.rows) ? r.rows : []).map(norm).filter(Boolean);
    rows.push(...got); lo = from;
    if(from <= lo0) break;
    empty = got.length ? 0 : empty + 1;
    if(all && empty >= 2) break;
    hi = addDays(from, -1);
  }
  return err !== null ? { err } : { rows, lo };
}
//  주간보고 기록 읽기(근태 주간 목록과 취합의 캘린더 기록이 같이 쓴다). R = { from, to }, from 이 빈 문자열이면 처음 기록까지(전체).
//  보고 대상 기간이 겹치는 주를 찾으려고 시작 쪽을 한 주 더 읽는다. 반환은 rptChunkRead 와 같다(행은 awRowNorm 을 거친 주).
function awRowsFetch(R, stale){
  return rptChunkRead('reportWeeklyList', null, awRowNorm, R.from ? addDays(R.from, -7) : '', R.to, stale);
}
//  그 달 기록 읽기: 첫 줄 월요일부터 끝 줄 토요일까지(걸친 주 포함). 다 읽으면 AWL.ym 이 그 달이 된다(그 전에는 카드의 상태와 막대를 비워 둔다).
async function awListLoad(){
  const M = awListMonth();
  if(!HOST || PEER || (SUBWIN && !ATTENDWIN)){ awListRender(); return; }
  const g = ++AWL.gen;
  AWL.loading = true; awListRender();
  const f = await awRowsFetch({ from: M.from, to: M.to }, () => g !== AWL.gen);
  if(f.stale) return;
  AWL.loading = false;
  if(f.err !== undefined){
    const err = f.err;
    const e = typeof err.error === 'string' ? err.error : (err.error ? pcErrText(err.error) : '');
    AWL.err = '주간보고 기록을 읽지 못했습니다.' + (e ? ' ' + e : '');
    awListRender(); return;
  }
  AWL.err = ''; AWL.from = f.lo; AWL.to = M.to; AWL.ym = M.key;
  AWL.rows = f.rows;
  awListRender();
}
//  목록 화면. 머리(근태 창의 ‹ 오늘 › 제목, 주간보고 n주, 작성)는 한 번 만들고 글자만 고친다. 카드는 그릴 때마다 다시 쓴다(카드에 있던 초점은 같은 주로 돌려준다).
function awListRender(){
  const box = document.getElementById('awList'); if(!box) return;
  if(!box.querySelector('#awCards')){
    box.innerHTML = '<div class="scr-head">'
      + (ATTENDWIN ? '<span class="aw-mnav"><button type="button" class="btn icon" data-awm="-1" title="이전 달 (←)" aria-label="이전 달">' + ICON.prev + '</button>'
        + '<button type="button" class="btn" data-awm="0" title="오늘로 이동 (Home)">오늘</button>'
        + '<button type="button" class="btn icon" data-awm="1" title="다음 달 (→)" aria-label="다음 달">' + ICON.next + '</button>'
        + '<b class="scr-title aw-mtitle" id="awMTitle"></b></span>' : '')
      + '<div class="scr-titlebox"><h2 class="scr-title">주간보고</h2><span class="scr-sub" id="awCnt"></span></div>'
      + '<span class="spacer"></span>'
      //  [작성] 의 title: 목록에 무엇이 있는지(이 앱으로 쓴 주만). 화면에 늘 띄우는 안내 줄은 두지 않는다(2026-10-29 UI 검토).
      + '<button type="button" class="btn primary" data-awact="new">작성</button></div>'
      + '<div id="awNote"></div><div class="aw-cards" id="awCards" role="list" aria-label="주간보고"></div>';
  }
  const M = awListMonth(), items = awListItems(M);
  const mt = document.getElementById('awMTitle'); if(mt) mt.textContent = atRangeLabel();
  const cnt = document.getElementById('awCnt');
  if(cnt) cnt.textContent = items.some(it => it.known) ? items.filter(it => it.row || it.draft).length + '주' : '';
  const note = document.getElementById('awNote');
  if(note) note.innerHTML = !HOST ? '<div class="at-note">보고 기록은 서버에 연결된 위젯에서만 보입니다.</div>'
    : AWL.err ? '<div class="at-note err" role="alert">' + esc(AWL.err) + '</div>' : '';
  const cards = document.getElementById('awCards');
  const ae = document.activeElement, fc = ae && cards.contains(ae) ? ae.closest('.aw-card') : null, fmon = fc ? fc.dataset.awmon : '';
  //  처음 Tab 으로 들어오는 카드: 이번 주가 이 달에 있으면 그 카드, 아니면 첫 카드(카드 사이는 위아래 화살표)
  const tm = calReportPeriod(todayYmd()).mon, has = m => items.some(it => it.mon === m), tab = has(fmon) ? fmon : has(tm) ? tm : items[0].mon;
  const col = awCardColors();   // 색과 빗금은 한 번 그릴 때 한 번
  cards.innerHTML = items.map(it => awCardHtml(it, it.mon === tab, col)).join('');
  if(fc){ const c = cards.querySelector('.aw-card[data-awmon="' + tab + '"]'); if(c) try{ c.focus({ preventScroll: true }); }catch(_){} }   // 달을 옮겼으면 새 달의 처음 카드
  if(!ATTENDWIN && navAtOn()) navSync();   // 상단바 제목(그 달)
}
//  카드 html. 가운데: 쓴 주는 과제별 시간 막대(바탕 칸과 조각), 눈금 줄, 범례(과제 전부와 시간, 막대와 같은 순서), 쓰지 않은 주는 작성,
//    글만 있고 시간이 0이면 흐린 시간 없음. col = 색 찾기(awCardColors, 그릴 때 한 번 만든 것). 막대와 범례는 누르는 것이 아니다(카드를 누르면 편집).
function awCardHtml(it, tab, col){
  const b = it.bar, per = awPeriodLabel(it.mon), st = AW_ST_TEXT[it.status] || '';
  const hr = h => atHoursText(h) + '시간';   // 근태 이름은 늘 통상명칭(0.32.0)
  let mid = '', cmb = false;
  if(it.status === 'none') mid = '<button type="button" class="btn sm" data-awwrite tabindex="-1">작성</button>';
  else if(it.known && !b.total) mid = '<span class="aw-nohr">시간 없음</span>';
  else if(b.total){
    const C = col || awCardColors(), cs = b.segs.map(t => C(t.name, t.key)), last = b.segs.length - 1, pc = v => v.toFixed(3) + '%';
    cmb = true;
    mid = '<div class="aw-bar" role="img" aria-label="' + esc('과제별 시간: ' + b.segs.map(t => atLabel(t.name) + ' ' + hr(t.hours)).join(', ')) + '">'
      + '<span class="aw-trk" style="width:' + pc(awWorkHours(it.mon) / b.scale * 100) + '"></span>'
      //  조각: 왼쪽 끝은 정확한 누적 시간, 마지막이 아니면 오른쪽을 2px 덜 그려 틈(마지막 조각은 합계에서 끝난다)
      + b.segs.map((t, i) => '<span class="aw-seg' + (cs[i].tex ? ' aw-tex' : '') + (i === 0 ? ' first' : '') + (i === last ? ' last' : '') + '" data-awi="' + i + '" style="left:' + pc(t.left)
        + ';width:' + (i === last ? pc(t.pct) : 'max(1px, calc(' + pc(t.pct) + ' - 2px))') + ';background-color:' + cs[i].color + '" title="' + esc(atLabel(t.name) + ' ' + hr(t.hours)) + '"></span>').join('')
      + '</div>' + awTicksHtml(b.scale)
      + '<div class="aw-lg">' + b.segs.map((t, i) => '<span class="aw-li" data-awi="' + i + '"><i class="at-dot' + (cs[i].tex ? ' aw-tex' : '') + '" style="background-color:' + cs[i].color + '" aria-hidden="true"></i>'
        + '<span class="aw-ln" title="' + esc(atLabel(t.name)) + '">' + esc(atLabel(t.name)) + '</span><span class="aw-lh">' + hr(t.hours) + '</span></span>').join('') + '</div>';
  }
  const lab = [it.title, per, st, b.total ? hr(b.total) : ''].filter(Boolean).join(', ');
  return '<div class="aw-card' + (it.status ? ' ' + it.status : '') + '" role="listitem" tabindex="' + (tab ? '0' : '-1') + '" data-awmon="' + it.mon + '" aria-label="' + esc(lab) + '">'
    + '<div class="aw-ci"><b class="aw-ct" title="' + esc(it.title) + '">' + esc(it.title) + '</b>'
    + '<span class="aw-cs"><span class="aw-cp">' + per + '</span>' + (st ? '<span class="aw-badge ' + it.status + '">' + st + '</span>' : '') + '</span></div>'
    + '<div class="aw-cm' + (cmb ? ' aw-cmb' : '') + '">' + mid + '</div>'
    + '<div class="aw-ctot">' + (b.total ? '<b>' + atHoursText(b.total) + '</b> 시간' : '') + '</div></div>';
}
//  범례 항목에 마우스를 올리면 그 카드 막대에서 같은 자리(data-awi) 조각만 진하게, 나머지는 흐리게(자리와 크기는 그대로). li 가 없으면 모두 푼다.
function awBarHl(box, li){
  const card = li && li.closest('.aw-card'), bar = card && card.querySelector('.aw-bar');
  box.querySelectorAll('.aw-bar.hl').forEach(x => { if(x !== bar) x.classList.remove('hl'); });
  if(!bar) return;
  const i = li.dataset.awi;
  bar.querySelectorAll('.aw-seg').forEach(s => s.classList.toggle('on', s.dataset.awi === i));
  bar.classList.add('hl');
}
//  카드를 연다. 처음 쓰는 주(기록도 임시 저장도 없다)는 보고 있는 달 기준 제목으로(정책 2), 이미 있는 주는 저장된 제목(정책 3).
function awCardOpen(mon){
  const M = awListMonth(), it = awListItems(M).find(x => x.mon === mon); if(!it) return;
  awOpen(mon, it.fresh ? it.title : '');
}
//  카드 누름과 키(위아래 화살표로 카드 사이, Enter 와 Space 로 열기), 범례 마우스 강조, 근태 창의 ‹ 오늘 ›.
function awListBind(box){
  box.addEventListener('click', ev => {
    const T = ev.target, c = s => T.closest && T.closest(s);
    let b;
    if((b = c('[data-awm]'))){ awListMove(parseInt(b.dataset.awm, 10) || 0); return; }
    if((b = c('.aw-card[data-awmon]'))) awCardOpen(b.dataset.awmon);
  });
  box.addEventListener('mouseover', ev => { const T = ev.target; awBarHl(box, T && T.closest ? T.closest('.aw-li[data-awi]') : null); });
  box.addEventListener('mouseout', ev => { if(!ev.relatedTarget || !box.contains(ev.relatedTarget)) awBarHl(box, null); });
  box.addEventListener('keydown', ev => {
    if(ev.isComposing || ev.keyCode === 229) return;
    const t = ev.target, card = t.closest && t.closest('.aw-card[data-awmon]');
    if(card && t === card){
      if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); ev.stopPropagation(); awCardOpen(card.dataset.awmon); return; }
      if(ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){
        ev.preventDefault(); ev.stopPropagation();
        const n = ev.key === 'ArrowDown' ? card.nextElementSibling : card.previousElementSibling;
        if(n){ card.tabIndex = -1; n.tabIndex = 0; n.focus(); }
        return;
      }
    }
    //  근태 창은 상단바가 없어 ←, →, Home 을 여기서 받는다(메인 창과 브라우저는 전역 단축키 atKeyNav)
    if(ATTENDWIN && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') && !ev.ctrlKey && !ev.altKey && !ev.metaKey){
      const d = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : ev.key === 'Home' ? 0 : null;
      if(d !== null){ ev.preventDefault(); ev.stopPropagation(); awListMove(d); }   // 전역 단축키(개인 달력 이동)로 새지 않게
    }
  });
}
//  [작성] = 이번 주(이미 목록에 있으면 그 주를 연다. 같은 주 글을 두 번 만들지 않는다, §13.1).
function awNewWeek(){ awOpen(calReportPeriod(todayYmd()).mon); }
//  목록의 카드나 [작성]. 위젯 메인 창은 근태 창을 주간 모드로 열고(attendOpen, kind 'week'), 브라우저와 근태 창은 그 자리에서 편집 화면으로 바꾼다.
//    picked = 처음 쓰는 주를 월별 카드로 열 때의 제목(보고 있는 달 기준, docs/CALENDAR-COMMON.md 2.1 정책 2). 주 고르기 달력에서 고른 제목과 같게 다룬다.
async function awOpen(mon, picked){
  if(PEER || (SUBWIN && !ATTENDWIN) || !awIsMon(mon)) return;
  if(ATTENDWIN || !HOST){ awGoWeek(mon, picked ? { picked } : undefined); return; }
  let saved = awSavedFromCache(mon);
  if(saved === undefined) saved = await awFetchSaved(mon);
  const r = await hostRequest('attendOpen', { payload: awBuildPayload(mon, saved, picked) }, 20000);
  if(!(r && r.ok)) toast((r && typeof r.error === 'string' && r.error) || '근태 보고 창을 열지 못했습니다', 'warn');
}
//  목록 캐시에 그 주가 있으면 그 기록(없으면 null), 읽은 범위 밖이면 undefined.
function awSavedFromCache(mon){
  if(!AWL.from || mon < AWL.from || mon > AWL.to) return undefined;
  return AWL.rows.find(r => r.periodStart === mon) || null;
}
async function awFetchSaved(mon){
  if(!HOST) return null;
  let r = null;
  try{ r = await hostRequest('reportWeeklyList', { from: mon, to: mon }); }catch(_){ r = null; }
  return (r && r.ok && Array.isArray(r.rows)) ? (r.rows.map(awRowNorm).find(x => x && x.periodStart === mon) || null) : null;
}
//  주간 payload. 메인 창과 브라우저는 내 달력의 과제 목록과 신원, 근태 창은 받아 둔 것(ATW.ctx)을 싣는다.
function awBuildPayload(mon, saved, picked){
  let me = null, projects = [], allProjects;
  if(ATTENDWIN){ me = ATW.ctx.me; projects = ATW.ctx.projects; allProjects = ATW.ctx.allProjects; }   // allProjects: 이름이 같은 과제도 모두(과제 id 찾기용)
  else {
    const m = __bootMeta || {};
    me = { userId: (m.userId != null && String(m.userId) !== '') ? m.userId : null,
           loginId: (currentUser && currentUser.loginId) ? String(currentUser.loginId) : '', name: (currentUser && currentUser.name) ? String(currentUser.name) : '' };
    projects = atBuildProjects();
  }
  return Object.assign({ v: 1, kind: 'week', mon, me, saved: saved || null, projects, refresh: false }, Array.isArray(allProjects) ? { allProjects } : {}, picked ? { picked: String(picked) } : {});
}
function awNormPayload(o){
  if(!o || typeof o !== 'object' || o.kind !== 'week' || !awIsMon(String(o.mon || ''))) return null;
  const me = o.me && typeof o.me === 'object' ? { userId: o.me.userId == null ? null : o.me.userId, loginId: String(o.me.loginId || ''), name: String(o.me.name || '') } : null;
  const saved = o.saved && typeof o.saved === 'object' ? awRowNorm(Object.assign({}, o.saved, { periodStart: o.mon })) : null;
  return { v: 1, kind: 'week', mon: o.mon, me, saved, projects: atNormProjects(o.projects), allProjects: atNormProjectsAll(Array.isArray(o.allProjects) ? o.allProjects : o.projects), refresh: o.refresh === true,
           picked: typeof o.picked === 'string' ? o.picked.slice(0, 40) : '' };   // 월별 카드로 처음 쓰는 주를 연 제목(awOpen)
}

/* ── 편집 화면 열기 ── */
function awEmpty(mon, picked){ return { subj: picked || calWeekTitle(mon), picked: picked || '', prog: '', plan: '', hrs: [], hours: {}, meet: '', blk: null }; }
//  완료한 주(DB 기록)를 편집 상태로 되살린다. 제목은 달력에서 막 고른 것이 있으면 그것, 아니면 기록의 제목.
//    all = 내 과제 [{key, name}](이름이 같은 과제도 모두). 시간 줄의 과제 id(catUid)로 지금 근태 이름을 찾는다(같은 통상명칭 묶음의 어느 과제 id 든 묶음 이름, 구조 26).
function awFromSaved(sv, names, mon, picked, all){
  const subj = picked || sv.subject || calWeekTitle(mon);
  //  과제투입시간: 시간 줄(DB 표)이 있으면 그것 그대로, 없으면(옛 기록, 표가 없는 DB) 글(content)의 `[과제] : 시간` 줄에서.
  let hrs, hours = {};
  if(Array.isArray(sv.hours) && sv.hours.length){
    const nmOf = h => atNameOfKey(h.catUid, all) || h.name;
    //  두 줄이 한 이름이 되면(같은 통상명칭 묶음의 과제별 줄) 시간을 더한다(뒤 줄이 앞 줄을 덮지 않게)
    hrs = sv.hours.map(nmOf); for(const h of sv.hours){ const n = nmOf(h); hours[n] = Math.round(((n in hours ? Number(hours[n]) || 0 : 0) + (Number(h.hours) || 0)) * 100) / 100; }
  }
  else { hours = awParseHours(sv.content); hrs = Object.keys(hours); }
  return { subj, picked: picked || '',
           prog: atDecode(sv.endwork).replace(/\s+$/, ''), plan: atDecode(sv.plan).replace(/\s+$/, ''), hrs: awSortHrs(hrs, names), hours, meet: atDecode(sv.meeting).replace(/\s+$/, '') };
}
//  완료한 주를 과제별로(W10): 저장된 진행사항, 미처리사항, 차주계획 글을 [과제명] 머리 줄로 나누고 시간은 시간 줄(없으면 과제투입시간 글)에서.
function awBlkFromSaved(sv, projects, heads, mon){
  const f = awFromSaved(sv, (projects || []).map(p => p.name), mon, '', awProjectsAll());
  return awBlkFromTexts({ prog: f.prog, todo: atDecode(sv.notendwork || '').replace(/\s+$/, ''), plan: f.plan, hrs: f.hrs, hours: f.hours }, projects, heads);
}
function awCur(){
  return { subj: AWE.subj, picked: AWE.picked, prog: AWE.prog, plan: AWE.plan, hrs: AWE.hrs.slice(), hours: Object.assign({}, AWE.hours), meet: AWE.meet,
           form: AWE.form, blk: awBlkCopy(AWE.blk) };
}
function awApply(s){
  AWE.subj = String(s.subj || ''); AWE.picked = String(s.picked || '');
  AWE.prog = String(s.prog || ''); AWE.plan = String(s.plan || '');
  AWE.hrs = awSortHrs(s.hrs, awProjNames()); AWE.hours = Object.assign({}, s.hours || {}); AWE.meet = String(s.meet || '');
  AWE.blk = awBlkSorted(awBlkCopy(s.blk), awProjNames());
  if(!awBlkTask(AWE.cur)) AWE.cur = AWE.blk && AWE.blk.tasks.length ? AWE.blk.tasks[0].name : '';
}
function awDirty(){ return !!AWE.p && !!AWE.base && awSig(awCur()) !== awSig(AWE.base); }
function awShown(){ return ATTENDWIN ? ATW.view !== 'day' : (ATT.screen === 'wedit' && !!AWE.p); }
//  payload 를 받아 편집 화면을 연다. 같은 주면 과제 목록만 바꾼다(왼쪽 글은 그대로).
//    처음 상태: 완료한 주는 DB 기록, 아니면 빈 상태. 임시 저장이 있으면 안내 없이 그것으로 연다(일간 12.8 과 같다).
//    임시 저장도 기록도 없는 주(처음 여는 주)는 두 가져오기를 한 번 해 두고 그 결과를 처음 상태로 삼는다(§13.2).
//    opt.picked = 주 고르기 달력에서 고른 제목(그 달 달력의 몇째 줄). 근태 창은 payload 의 picked(월별 카드로 처음 쓰는 주를 열었다).
function awEdOpen(raw, opt){
  const p = awNormPayload(raw); if(!p) return;
  ATW.ctx = { me: p.me || ATW.ctx.me, projects: p.projects, allProjects: p.allProjects };
  const picked = (opt && opt.picked) || p.picked || '';
  if(AWE.p && AWE.mon === p.mon && !picked){
    AWE.p.projects = p.projects; if(p.me) AWE.p.me = p.me;
    if(p.saved && !AWE.p.saved) AWE.p.saved = p.saved;
    awRender(); if(AWE.add) awAddRender();
    return;
  }
  if(p.refresh) return;
  if(AWE.sending){ toast('보고하는 중입니다. 끝난 뒤에 다른 주를 여세요', 'warn'); return; }
  if(AWE.p) awDraftFlushNow();
  awDraftPrune();
  const names = p.projects.map(x => x.name);
  AWE.p = p; AWE.mon = p.mon; AWE.gen++; AWE.showErr = false; AWE.cal.open = false; AWE.im.cal.open = false; AWE.nav = false;
  awAddOpen(''); awImSrcOpen(false);
  clearTimeout(AWE.timer); AWE.timer = null;
  AWE.base = p.saved ? awFromSaved(p.saved, names, p.mon, picked, p.allProjects) : awEmpty(p.mon, picked);
  AWE.base.hrs = awSortHrs(AWE.base.hrs, names);
  //  과제별 처음 상태(W10): 완료한 주는 저장된 글을 [과제명] 머리 줄로 나눈다. 처음 여는 주는 awAutoImport 가 이번 주 일간 보고로 채운다(W8).
  AWE.base.blk = p.saved ? awBlkFromSaved(p.saved, p.projects, awHeadsLoad(), p.mon) : null;
  let dr = awDraftGet(p.mon);
  if(dr){
    //  제목은 고칠 수 없다: 임시 저장의 제목은 주 고르기로 정한 것만 잇고, 아니면 처음 상태의 제목(옛 임시 저장의 손으로 고친 제목은 버린다)
    dr = Object.assign({}, dr, { hrs: awSortHrs(dr.hrs, names), subj: picked || dr.picked || AWE.base.subj, picked: picked || dr.picked, blk: awBlkSorted(dr.blk, names) });
  }
  //  처음 상태와 같은 임시 저장은 남길 까닭이 없다. 과제별 상태가 없는 임시 저장(v1, v2)은 자유 입력만 견준다
  if(dr && awSig(dr.blk ? dr : Object.assign({}, dr, { blk: AWE.base.blk })) === awSig(AWE.base)){ awDraftDel(p.mon); dr = null; }
  //  DB 기록 알림을 기다리는 보낸 모양 그대로면 그것이 처음 상태다(보낸 뒤 고친 것이 없다)
  { const x = __awSentSig.get(p.mon); if(dr && x && awSig(dr) === x.sig) AWE.base = Object.assign({}, dr, { hrs: dr.hrs.slice(), hours: Object.assign({}, dr.hours), blk: awBlkCopy(dr.blk) }); }
  //  입력 방식(W2): 임시 저장이 있으면 그 주를 쓰던 방식(v1, v2 는 자유 입력), 없으면 이 계정의 설정
  AWE.form = dr ? dr.form : awFormLoad();
  AWE.cur = ''; AWE.view = 'task';
  awApply(dr || AWE.base);
  AWE.im.cache = new Map(); AWE.im.pend = new Map(); AWE.im.dcache = new Map(); AWE.im.key = ''; AWE.im.html = ''; AWE.im.src = awImSrcLoad(); AWE.im.mon = awImDefault();   // 다른 주를 열면 그 출처의 기본 주
  AWE.savedAt = dr ? dr.savedAt : '';
  AWE.daily = { mon: p.mon, rows: null };
  awSetBusy(false); awMsg('');
  awPTabSet(awPTabLoad() || 'pv', false);
  awRender();
  awOnEdit(false);
  const bx = $('#awScroll'); if(bx) bx.scrollTop = 0;
  if(!dr && !p.saved) awAutoImport(); else awDailyLoad();
}
//  이번 주 일간 보고를 읽어 둔다(과제투입시간에 과제를 더할 때 시간 칸의 처음 값 = 그 주 일간 합계). 위젯만.
async function awDailyLoad(force){
  if(!HOST || !AWE.p) return null;
  const mon = AWE.mon, g = AWE.gen;
  if(!force && AWE.daily.mon === mon && AWE.daily.rows) return AWE.daily.rows;
  let r = null;
  try{ r = await hostRequest('reportDailyList', { from: mon, to: calReportPeriod(mon).sat, detail: true }); }catch(_){ r = null; }   // 메모와 줄까지(구조 22)
  if(g !== AWE.gen) return null;
  if(!r || r.ok !== true || !Array.isArray(r.rows)) return null;
  const rows = r.rows.map(atRowNorm).filter(x => x && x.date >= mon && x.date <= calReportPeriod(mon).sat);
  AWE.daily = { mon, rows };
  return rows;
}
function awDailySum(name){
  const rows = AWE.daily.mon === AWE.mon ? AWE.daily.rows : null;
  if(!rows) return 0;
  return awDailyCollect(rows, awProjNames(), awProjectsAll()).hours[name] || 0;
}
//  처음 여는 주의 자동 가져오기(docs/ATTEND-SETTINGS.md 7.2, 설정 weekly.auto): 일간 보고(아래 지금 동작), 이전 보고(awAutoPrev), 안 함(awAutoNone).
async function awAutoImport(){
  if(!HOST) return;   // 브라우저는 읽을 곳이 없다
  const auto = atsGet('weekly.auto');
  if(auto === 'none'){ awAutoNone(); return; }
  if(auto === 'prev'){ await awAutoPrev(); return; }
  const g = AWE.gen;
  awSetBusy(true); awMsg('가져오는 중…', 'busy');
  const a = await awImpDaily(); if(g !== AWE.gen) return;
  const b = await awImpPlan(); if(g !== AWE.gen) return;
  //  과제별(W8): 이번 주 일간 보고로 진행사항과 시간만(미처리사항, 차주계획은 비움), 고정 과제는 빈 블록. 자유 입력은 위 두 가져오기 그대로
  AWE.blk = awBlkFromDaily(AWE.daily.mon === AWE.mon ? AWE.daily.rows : null, awProjects(), awProjectsAll(), awPinLoad());
  AWE.cur = AWE.blk.tasks.length ? AWE.blk.tasks[0].name : ''; AWE.view = 'task';
  AWE.base = awCur();   // 처음 여는 주는 가져온 결과가 처음 상태다(임시 저장은 사람이 고친 뒤부터)
  awSetBusy(false);
  awRender(); awOnEdit(false);
  awMsg(a || b);
}
//  미사용: 자유 입력은 빈칸, 과제별은 고정 과제 빈 과제만. 그것이 처음 상태다. 과제 추가 시간의 처음 값을 위해 이번 주 일간 보고는 읽어 둔다.
function awAutoNone(){
  AWE.blk = awBlkFromDaily(null, awProjects(), awProjectsAll(), awPinLoad());
  AWE.cur = AWE.blk.tasks.length ? AWE.blk.tasks[0].name : ''; AWE.view = 'task';
  AWE.base = awCur();
  awRender(); awOnEdit(false);
  awDailyLoad();
}
//  이전 보고: 지난주 주간 보고를 가져오기 패널의 주간 보고 출처와 같은 규칙(awImTexts, awImHours, awImHoursFree, awImAllBlk)으로 두 입력 방식에 넣는다.
//    과제별은 안 함과 같은 처음(고정 과제 빈 과제) 위에 넣는다. 지난주 보고가 없거나 읽지 못하면 안 함과 같다.
//    읽는 동안은 처리 중으로 잠그고 다 읽은 뒤 한 번에 채운다(출렁임 없음). 읽은 주는 가져오기 패널이 다시 읽지 않게 남긴다.
async function awAutoPrev(){
  const g = AWE.gen, last = addDays(AWE.mon, -7);
  awSetBusy(true); awMsg('지난주 주간보고를 가져오는 중…', 'busy');
  let r = null;
  try{ r = await awWeekRead(last); }catch(_){ r = null; }
  if(g !== AWE.gen) return;
  const ok = !!(r && r.ok === true && Array.isArray(r.rows));
  const row = ok ? (r.rows.map(awRowNorm).find(x => x && x.periodStart === last) || null) : null;
  if(ok) AWE.im.cache.set(last, { ok: true, row });
  AWE.blk = awBlkFromDaily(null, awProjects(), awProjectsAll(), awPinLoad());
  if(row){
    const t = awImTexts(row), hm = awImHours(row);
    if(t.prog) AWE.prog = awJoinText(AWE.prog, t.prog);
    if(t.plan) AWE.plan = awJoinText(AWE.plan, t.plan);
    awImHoursFree(hm);
    awImAllBlk(t, hm);
    if(t.meet) AWE.meet = awJoinText(AWE.meet, t.meet);
  }
  AWE.cur = AWE.blk.tasks.length ? AWE.blk.tasks[0].name : ''; AWE.view = 'task';
  AWE.base = awCur();
  awSetBusy(false);
  awRender(); awOnEdit(false);
  awMsg(ok ? '' : '지난주 주간보고를 읽지 못했습니다.');
  awDailyLoad();
}
//  처음 여는 주의 이번 주 일간 보고(자유 입력): 진행사항과 과제투입시간을 그 주 일간으로(§14.2). 돌려주는 값 = 바닥 안내 글.
//    일간 보고가 없으면 쓴 글을 그대로 둔다. 일간 보고는 이 자동 채움으로만 가져온다(W7, W8).
async function awImpDaily(){
  if(!AWE.p || !HOST) return '';
  const g = AWE.gen;
  const rows = await awDailyLoad(true);
  if(g !== AWE.gen) return '';
  if(!rows) return '이번 주 일간 보고를 읽지 못했습니다.';
  if(!rows.length) return '이번 주 일간 보고가 없습니다.';
  //  과제투입시간 목록과 시간을 그 주 일간 합계로 바꾸고, 진행사항 칸에 `[과제명]` 머리로 정리한 초안 글을 넣는다(덮어쓴다, §14.2).
  const names = awProjNames(), c = awDailyCollect(rows, names, awProjectsAll());
  AWE.hrs = names.filter(n => c.hours[n] > 0); AWE.hours = c.hours;
  AWE.prog = awBlocksText(c.prog);
  return '일간 보고를 가져왔습니다.';
}
//  처음 여는 주의 지난주 차주계획(자유 입력): 지난주(월요일 - 7) 이 앱 주간 기록의 차주계획 글을 그대로 차주계획 칸에(§14.2).
async function awImpPlan(){
  if(!AWE.p || !HOST) return '';
  const g = AWE.gen, last = addDays(AWE.mon, -7);
  let r = null;
  try{ r = await awWeekRead(last); }catch(_){ r = null; }
  if(g !== AWE.gen) return '';
  if(!r || r.ok !== true || !Array.isArray(r.rows)) return '지난주 주간보고를 읽지 못했습니다.';
  const row = r.rows.map(awRowNorm).find(x => x && x.periodStart === last) || null;
  AWE.im.cache.set(last, { ok: true, row });   // 가져오기가 같은 주를 다시 읽지 않게
  if(!row) return '';
  AWE.plan = atDecode(row.plan).replace(/\s+$/, '');
  return '지난주 차주계획을 가져왔습니다.';
}

/* ── 그리기 ── */
function awTitleText(){ return (AWE.subj || calWeekTitle(AWE.mon)) + ' (' + awMD(AWE.mon) + '~' + awMD(calReportPeriod(AWE.mon).sat) + ')'; }
function awRender(){
  if(!AWE.p) return;
  const t = $('#awTitle'); if(t) t.textContent = awTitleText();
  const wb = $('#awWeekBtn'); if(wb) wb.textContent = AWE.mon + ' ~ ' + calReportPeriod(AWE.mon).sat + ' ▾';
  const sj = $('#awSubj'); if(sj && sj.value !== AWE.subj) sj.value = AWE.subj;
  if(ATTENDWIN){ atwTitleSync(); ATW.wkStale = false; }   // 일간 탭이 보이는 동안 다시 그렸으면 창 제목은 일간 그대로(R3). 지금 과제 목록으로 그렸다
  awFormRender();
  for(const [id, v] of [['awProg', AWE.prog], ['awPlan', AWE.plan], ['awMeet', AWE.meet]]){ const e = document.getElementById(id); if(e){ if(e.value !== v) e.value = v; if(AWE.form !== 'blk') atGrow(e); } }
  awHoursRender();
  if(AWE.form === 'blk') awBlkRender();
  awCalRender();
  awSentRender();
  awStatRender();
  awSyncNav();
  awImRender();
}
//  과제투입시간(결정 14): 진행사항과 따로 움직이는 목록. 줄 = 색 점, 과제명(글자, 고칠 수 없다), 시간 숫자 칸(0~168, 0.5), ✕. 캘린더 과제 순서.
function awHoursRender(){
  const box = $('#awHours'); if(!box) return;
  const kOf = awKeyOfName;
  box.innerHTML = AWE.hrs.map((n, i) => { const k = kOf(n), lb = esc(atLabel(n, k));
    return '<div class="aw-hr"><i class="at-dot" style="background:' + awProjColor(n) + '" aria-hidden="true"></i><span class="aw-hn"' + atIdentAttr(n, k, n) + '>' + lb + atGroupBadge(k) + '</span>'
      + '<input type="number" min="0" max="' + AW_HOURS_MAX + '" step="0.5" class="at-bhn" data-wh="' + i + '" inputmode="decimal" autocomplete="off" value="' + esc(atHoursText(awHoursVal(AWE.hours[n]))) + '" aria-label="' + lb + ' 투입시간">'
      + '<button type="button" class="at-bx" data-whx="' + i + '" title="빼기" aria-label="' + lb + ' 빼기">✕</button></div>'; }).join('');
  if(AWE.sending || AWE.busy) box.querySelectorAll('input, button').forEach(e => { e.disabled = true; });
  awHSumRender();
}
function awHSumRender(){ const s = $('#awHSum'); if(s) s.innerHTML = AWE.hrs.length ? '합계 <b>' + atHoursText(awHoursTotal(AWE.hrs, AWE.hours)) + '</b>시간' : ''; }
function awStatRender(){
  awHSumRender();
  awBlkSumRender();
  awPvSchedule();
  awResetSync();
}
function awSentRender(){
  awIntraRender();
  const se = $('#awSent'); if(!se) return;
  const sv = AWE.p && AWE.p.saved, t = sv ? atSentLabel(sv.composedAt) : '';
  se.textContent = t ? '작성한 시각 ' + t : '';
}
//  [인트라넷에서 확인](주간, 2026-11-06): 일간 #atIntra 와 같은 단추와 처리. 위젯이고 그 주를 이 앱으로 쓴 기록(AWE.p.saved, 목록의 완료 표시와 같은 DB 기록)이 있을 때만 보인다.
//    누르면 호스트가 인트라넷에 로그인해 같은 기간 글의 보기 화면을 연다(읽기만, netcusViewWeek). 못 찾으면 주간보고 목록이 열린다.
async function awIntraClick(){
  if(!HOST || !AWE.p || !AWE.p.saved || AWE.sending || AWE.busy || AWE.intra) return;
  await intraOpen('netcusViewWeek', { sdate: AWE.mon, edate: calReportPeriod(AWE.mon).sat }, AWE, awIntraRender, awMsg, $('#awMsg'));
}
function awIntraRender(){
  intraBtnRender($('#awIntra'), !!(HOST && AWE.p && AWE.p.saved), AWE.intra, AWE.sending || AWE.busy);
}
function awSyncNav(){
  const off = !AWE.p || AWE.sending || AWE.busy || AWE.nav;
  ['#awPrev', '#awNext', '#awWeekBtn'].forEach(s => { const e = $(s); if(e) e.disabled = off; });
  const sd = $('#awSend'); if(sd && !AWE.sending) sd.disabled = !AWE.p || AWE.busy;
}
function awMsg(t, kind){ const m = $('#awMsg'); if(!m) return; m.textContent = t || ''; m.className = 'at-msg' + (kind ? ' ' + kind : ''); if(t) m.title = t; else m.removeAttribute('title'); }   // 전체 글은 title(말줄임 칸, atMsg 와 같다)
//  처리 중(보내기, 가져오기)에는 입력과 단추를 모두 잠근다(두 번 보내지 않게).
function awSetBusy(on){
  AWE.busy = !!on;
  const ed = $('#awEd'); if(!ed) return;
  if(on){ awAddOpen(''); awImSrcOpen(false); AW_WP_KEYS.forEach(k => awWpToggle(awWp(k), false)); }
  ed.querySelectorAll('input, select, textarea, button').forEach(e => { e.disabled = !!on; });
  //  [보고] 글자는 바꾸지 않는다(흐림만). 진행은 #awMsg 가 맡는다(docs/UI-SHIFT-FIX-1202.md 2번)
  ed.classList.toggle('busy', !!on);
  if(!on && AWE.p){ awRender(); }
  waRefresh();   // 작성 보조 도구
}

/* ── 주 고르기 공용 부품(§13.2, F10): 기간 단추 + 주 고르기 달력 팝업. 맨 위 기간(head)과 가져오기 주 칸(imp)이 같이 쓴다 ──
   일요일 시작 달력, 보고 있는 달의 월~토 날짜를 누르면 그 줄이 그 주. 일요일 칸과 앞뒤 달 날짜는 흐리고 누를 수 없다.
   awWp(k) = { key, st(열림과 보는 달 { open, y, m }), btn, box(id), cur() 고른 월요일, ok(mon) 고를 수 있는 주인가(null = 다),
     ttl 줄이 그 달 달력의 제목을 고르는가(걸친 주는 사용자가 달을 골라 정한다, 7월 27~31 = 7월 다섯째주, 8월 1일 = 8월 첫째주),
     fixed 화면 기준 자리(열 때 한 번, awWpPlace), off() 열 수 없는 때, pick(mon, ttl) 고른 뒤 }.
   한 번에 하나만 열린다. 단추와 달력은 .aw-wpick[data-wp="키"] 안에 있다. */
function awWp(k){
  const off = () => !AWE.p || AWE.sending || AWE.busy;
  if(k === 'imp') return { key: 'imp', st: AWE.im.cal, btn: 'awImWkBtn', box: 'awImCal', cur: () => AWE.im.mon || awImDefault(), ok: awImWkOk,
    ttl: false, fixed: true, off, pick: awImPick };
  return { key: 'head', st: AWE.cal, btn: 'awWeekBtn', box: 'awWCal', cur: () => AWE.mon, ok: null, ttl: true, fixed: false, off, pick: awCalPick };
}
const AW_WP_KEYS = ['head', 'imp'];
function awWpOf(el){ const w = el && el.closest && el.closest('.aw-wpick[data-wp]'); return w ? awWp(w.dataset.wp) : null; }
function awWpOpen(){ for(const k of AW_WP_KEYS){ const W = awWp(k); if(W.st.open) return W; } return null; }
function awWpToggle(W, on){
  if(on && W.off()) return;
  if(on){ for(const k of AW_WP_KEYS) if(k !== W.key && awWp(k).st.open) awWpToggle(awWp(k), false); awImSrcOpen(false); }   // 한 번에 하나만(가져오기 출처 메뉴도 닫는다)
  W.st.open = !!on;
  if(on){ const d = parseYmd(W.cur()); W.st.y = d.getFullYear(); W.st.m = d.getMonth(); }
  awWpRender(W);
  if(on){
    awWpPlace(W);
    const box = document.getElementById(W.box), r = box && (box.querySelector('tr.aw-cw.sel') || box.querySelector('tr.aw-cw'));
    if(r) try{ r.focus({ preventScroll: true }); }catch(_){}
  }
}
//  닫고 초점을 연 단추로(Esc, ×)
function awWpClose(W){ awWpToggle(W, false); const b = document.getElementById(W.btn); if(b) try{ b.focus(); }catch(_){} }
function awWpMove(W, d){ let m = W.st.m + d, y = W.st.y; if(m < 0){ m = 11; y--; } if(m > 11){ m = 0; y++; } W.st.y = y; W.st.m = m; awWpRender(W); }
function awWpRender(W){
  const box = document.getElementById(W.box), btn = document.getElementById(W.btn); if(!box) return;
  box.classList.toggle('hidden', !W.st.open);
  if(btn) btn.setAttribute('aria-expanded', String(!!W.st.open));
  if(!W.st.open){ box.innerHTML = ''; ['left', 'top', 'bottom', 'maxHeight'].forEach(k => { box.style[k] = ''; }); return; }
  const { y, m } = W.st, G = calMonthGrid(y, m), today = todayYmd(), cur = W.cur();
  let rows = '';
  for(let r = 0; r < G.weeks; r++){
    const sun = addDays(G.from, r * 7), per = calReportPeriod(sun), ttl = calWeekTitle(sun, y, m), can = !W.ok || W.ok(per.mon);
    let tds = '', any = false;
    for(let i = 0; i < 7; i++){
      const ds = addDays(sun, i), hol = holidayOn(ds), inPer = ds >= per.mon && ds <= per.sat;
      const ok = inPer && parseYmd(ds).getMonth() === m;   // 보고 있는 달의 월~토만 누른다
      if(ok && can) any = true;
      tds += '<td class="' + calCellCls(ds, 'cal-pkc', { m, today }) + (inPer ? ' inp' : '') + (ok && can ? '' : ' off') + '" data-pd="' + ds + '"' + (hol ? ' title="' + esc(hol) + '"' : '') + '>'
        + '<span class="' + calNumCls(ds) + '">' + Number(ds.slice(8)) + '</span></td>';
    }
    const lab = '<td class="aw-clab">' + esc(CAL_ORD[r] + '주') + '</td>';
    rows += any ? '<tr class="aw-cw' + (per.mon === cur ? ' sel' : '') + '" data-awpick="' + per.mon + '"' + (W.ttl ? ' data-awttl="' + esc(ttl) + '"' : '') + ' tabindex="0" aria-label="' + (W.ttl ? esc(ttl) + ', ' : '') + awPeriodLabel(per.mon) + '">' + lab + tds + '</tr>'
      : '<tr' + (can ? '' : ' class="aw-cx"') + '>' + lab + tds + '</tr>';
  }
  box.innerHTML = popHeadHtml('주 고르기', '') + '<div class="aw-cmh"><button type="button" class="btn icon sm" data-awcm="-1" aria-label="이전 달" title="이전 달">‹</button><b>' + y + '년 ' + (m + 1) + '월</b>'
    + '<button type="button" class="btn icon sm" data-awcm="1" aria-label="다음 달" title="다음 달">›</button></div>'
    + '<table class="cal-pk"><thead><tr><th></th>' + CAL_DOW.map((w, i) => '<th class="' + (i === 0 ? 'sun' : i === 6 ? 'sat' : '') + '">' + w + '</th>').join('') + '</tr></thead><tbody>'
    + rows + '</tbody></table>';
}
//  화면 기준 자리(docs/POPUP-PLACEMENT.md): 열 때와 창 크기가 바뀔 때만 정한다. 가져오기 칸은 스크롤 상자(.at-panel-in) 안이라 그 밖으로 띄운다.
//    단추 왼쪽 끝에 맞추되 창 오른쪽을 넘으면 오른쪽 끝을 창 안으로 당긴다. 아래 자리가 모자라고 위가 더 넓으면 위로 연다.
function awWpPlace(W){
  if(!W.fixed || !W.st.open) return;
  const box = document.getElementById(W.box), b = document.getElementById(W.btn); if(!box || !b) return;
  const r = b.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight || 600, vw = window.innerWidth || document.documentElement.clientWidth || 800;
  const bw = box.offsetWidth || 300, H = box.offsetHeight || 300, below = vh - r.bottom - 12, above = r.top - 12;
  box.style.left = Math.max(8, Math.min(r.left, vw - bw - 8)) + 'px';
  if(below >= H || below >= above){ box.style.bottom = 'auto'; box.style.top = (r.bottom + 4) + 'px'; box.style.maxHeight = Math.max(160, below) + 'px'; }
  else { box.style.top = 'auto'; box.style.bottom = (vh - r.top + 4) + 'px'; box.style.maxHeight = Math.max(160, above) + 'px'; }
}
//  맨 위 기간 단추(head)의 이름들. 다른 곳(그리기, 처리 중, 시험)이 부른다.
function awCalToggle(on){ awWpToggle(awWp('head'), on); }
function awCalRender(){ awWpRender(awWp('head')); }
//  맨 위 달력에서 주를 골랐다. 같은 주면 제목만 그 달 기준으로 바꾸고(같은 주를 다시 고르는 것은 그 달 기준으로 하겠다는 뜻이다), 다른 주면 그 주를 연다(쓰던 글은 먼저 임시 저장).
function awCalPick(mon, ttl){
  if(!awIsMon(mon) || !ttl) return;
  if(mon === AWE.mon){
    AWE.subj = ttl; AWE.picked = ttl;
    awRender(); awOnEdit();
    return;
  }
  awGoWeek(mon, { picked: ttl });
}
//  가져오기 달력에서 주를 골랐다(그 출처가 고를 수 있는 주만, awImWkOk). 그 주를 보인다(읽지 않은 주는 awImRender 가 읽는다).
function awImPick(mon){
  if(!awIsMon(mon) || !awImWkOk(mon)) return;
  AWE.im.mon = mon;
  awImRender();
}
//  고르기: 달력을 닫고 초점을 단추로 돌린 뒤 그 부품의 pick
function awWpPick(W, mon, ttl){
  if(!W) return;
  awWpToggle(W, false);
  const b = document.getElementById(W.btn); if(b) try{ b.focus({ preventScroll: true }); }catch(_){}
  W.pick(mon, ttl);
}
//  다른 주로(‹ ›, 달력). 근태 창과 브라우저는 그 자리에서 연다. 위젯은 그 주의 기록을 먼저 읽는다(완료한 주는 기록으로 연다).
async function awGoWeek(mon, opt){
  if(!awIsMon(mon) || AWE.sending || AWE.busy || AWE.nav) return;
  if(AWE.p) awDraftFlushNow();
  const v0 = ATW.view;   // 근태 창: 읽는 사이 메인 창이 일간을 넣어 탭이 바뀔 수 있다(docs/ATTEND-TABS.md)
  const seq = ATTENDWIN ? ++ATW.seq : 0;   // 읽는 사이 메인 창이 주간을 넣거나 창을 숨기면 순번이 바뀐다(그때는 아무것도 열지 않는다)
  //  브라우저는 기록이 없다(읽을 곳이 없다). 기다리지 않고 바로 연다(목록, ‹ › 이 한 번에 바뀐다).
  let saved = HOST ? awSavedFromCache(mon) : null;
  if(saved === undefined){
    AWE.nav = true; awSyncNav(); if(AWE.p) awMsg('불러오는 중입니다…');
    saved = await awFetchSaved(mon);
    AWE.nav = false;
  }
  if(ATTENDWIN && seq !== ATW.seq){ awSyncNav(); return; }   // 늦게 끝난 읽기: 그 사이 들어온 대상을 덮지 않는다
  const p = awBuildPayload(mon, saved);
  if(ATTENDWIN){
    //  주간 화면에서 연 주, 또는 일간 탭에서 주간 탭을 처음 눌러 기다리던 주만 화면을 바꾼다. 그 사이 탭이 바뀌었거나
    //    일간을 보내는 중(근무시간 확인 창 포함)이면 숨은 채 연다(보내는 화면을 감추지 않는다)
    const wait = v0 === 'day' ? !!(ATW.pend && ATW.pend.kind === 'week') : true;
    if(ATW.view === v0 && wait && !ATE.sending && !ATE.asking) atwShow('wedit');
    else {   // 다음에 주간 탭을 누르면 이 주 편집으로(옛 스크롤 자리는 버린다). 기다리던 주간 탭은 끝났다
      ATW.wk = 'wedit'; ATW.mem.wedit = null;
      if(ATW.pend && ATW.pend.kind === 'week') ATW.pend = null;
    }
    awEdOpen(p, opt);
  }
  else awShowEditor(p, opt);
}
function awNav(delta){ if(AWE.p) awGoWeek(addDays(AWE.mon, 7 * delta)); }

/* ── 과제투입시간 고치기(결정 14) ── */
function awHoursRemove(i){
  if(AWE.sending || AWE.busy || AWE.hrs[i] == null) return;
  const n = AWE.hrs.splice(i, 1)[0];
  delete AWE.hours[n];
  awHoursRender(); awOnEdit();
  const a = document.querySelector('#awEd [data-awadd="hours"]'); if(a && !AWE.hrs.length) try{ a.focus(); }catch(_){}
}
//  [+ 과제 추가] 메뉴(과제투입시간): 일간과 같은 검색 목록(캘린더 과제만, 이미 있는 과제는 흐림).
//    과제별(kind 'blk', W3)은 과제 목록이 스크롤되는 칸이라 화면 기준(fixed)으로 [+ 과제 추가] 단추 아래에 둔다(awAddPlace, 일간 #atAddMenu 와 같다).
function awAddOpen(kind){
  const m = $('#awAddMenu'); if(!m) return;
  if(kind && (AWE.sending || AWE.busy || !AWE.p)) return;
  AWE.add = kind || '';
  document.querySelectorAll('#awEd [data-awadd]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.awadd === AWE.add)));
  if(!AWE.add){ m.classList.add('hidden'); return; }
  const wrap = AWE.add === 'blk' ? $('#awPa') : document.querySelector('#awEd [data-awaddwrap="' + kind + '"]'); if(wrap && m.parentElement !== wrap) wrap.appendChild(m);
  m.classList.remove('hidden');
  awAddPlace();   // 자리, 높이, 위아래는 여기(열 때)와 창 크기가 바뀔 때만 정한다
  const q = $('#awAddQ'); if(q) q.value = '';
  awAddRender();
  if(q) try{ q.focus({ preventScroll: true }); }catch(_){}
}
//  화면 기준(fixed)으로 둘 때: 과제별(blk)은 늘, 자유 입력(hours)은 창 폭 820px 이하일 때.
//    넓은 자유 입력은 과제투입시간 칸 오른쪽 위(CSS, 칸의 위 모서리라 시간 줄이 늘어도 움직이지 않는다).
//    좁으면 예전에는 단추 아래에 흘러 붙어(position:relative) 시간 줄이 늘 때마다 같이 밀렸다(FEEDBACK-1126 F5). 이제 열 때 자리를 정해 둔다.
const awAddFixed = () => AWE.add === 'blk' || (AWE.add === 'hours' && window.matchMedia && window.matchMedia('(max-width:820px)').matches);
//  자리: [+ 과제 추가] 단추 왼쪽에 맞춘 화면 기준 상자. 아래가 좁으면 단추 위로 연다.
//  ★ 열 때(awAddOpen)와 창 크기가 바뀔 때만 부른다(docs/POPUP-PLACEMENT.md). 고르는 동안 과제 목록이나 시간 줄이 바뀌어 단추가 움직여도,
//    목록이 스크롤돼도 다시 붙이지 않는다. 넘치는 과제는 상자 안에서 스크롤한다.
function awAddPlace(){
  const m = $('#awAddMenu');
  if(!m || !AWE.add || m.classList.contains('hidden')) return;
  const fx = awAddFixed();
  m.classList.toggle('aw-fixed', fx);
  if(!fx){ ['left', 'top', 'bottom', 'width', 'maxHeight'].forEach(k => { m.style[k] = ''; }); return; }
  const a = document.querySelector(AWE.add === 'blk' ? '#awPa [data-awadd="blk"]' : '#awEd [data-awadd="hours"]'); if(!a) return;
  const r = a.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight || 600, vw = window.innerWidth || document.documentElement.clientWidth || 800;
  const W = Math.min(300, vw - 16), H = 360, below = vh - r.bottom - 12, above = r.top - 12;
  m.style.width = W + 'px';
  m.style.left = Math.max(8, Math.min(r.left, vw - W - 8)) + 'px';
  if(below >= Math.min(H, 260) || below >= above){
    m.style.bottom = 'auto'; m.style.top = Math.max(8, Math.min(r.bottom + 4, vh - 160)) + 'px'; m.style.maxHeight = Math.max(160, Math.min(H, below)) + 'px';
  } else {
    m.style.top = 'auto'; m.style.bottom = Math.max(8, vh - r.top + 4) + 'px'; m.style.maxHeight = Math.max(160, Math.min(H, above)) + 'px';
  }
}
function awAddRender(){
  const L = $('#awAddList'); if(!L || !AWE.add) return;
  const qe = $('#awAddQ'), q = (qe ? qe.value : '').trim().toLowerCase();
  const blk = AWE.add === 'blk', used = new Set(blk ? (AWE.blk ? AWE.blk.tasks.map(t => t.name) : []) : AWE.hrs), all = awProjects(), pins = blk ? awPinLoad() : null;
  const list = all.filter(x => atCkHit(x, q));
  //  과제별 줄 = 체크 줄 + 줄 끝 고정 핀(일간 [+ 과제 추가]와 같다). 체크를 풀면 글이 있어도 빠진다(2026-11-30)
  if(blk){
    L.innerHTML = list.length ? atCkGrouped(list, x => { const t = awBlkTask(x.name); return '<div class="at-mrow">' + atCkItem(x, 'data-awaddname', !!t) +atPinHtml(x, pins) + '</div>'; })
      : '<div class="at-none">' + (all.length ? '맞는 과제가 없습니다.' : '내 과제가 없습니다.') + '</div>';
    atCkFit(L);
    return;
  }
  L.innerHTML = list.length ? atCkGrouped(list, x => atCkItem(x, 'data-awaddname', used.has(x.name)))
    : '<div class="at-none">' + (all.length ? '맞는 과제가 없습니다.' : '내 과제가 없습니다.') + '</div>';
  atCkFit(L);
}
//  체크 목록에서 과제를 넣거나 뺀다(2026-10-30 사용자: 패널을 열어 둔 채 이어서). 새 과제는 캘린더 순서 자리, 시간은 그 주 일간 합계(없으면 0, §14.1).
//    시간 목록과 체크 목록만 다시 그린다(화면 전체를 다시 그리면 글 칸 높이가 다시 계산되며 출렁인다). 패널은 닫지 않는다.
function awAddPick(name){
  if(AWE.add === 'blk'){ awBlkAddPick(name); return; }
  if(AWE.add !== 'hours' || AWE.sending || AWE.busy || !name || !awProjNames().includes(name)) return;
  if(AWE.hrs.includes(name)){ AWE.hrs = AWE.hrs.filter(n => n !== name); delete AWE.hours[name]; }
  else { AWE.hrs = awSortHrs(AWE.hrs.concat([name]), awProjNames()); AWE.hours[name] = awDailySum(name); }
  awHoursRender(); awOnEdit();
  awAddRender();
  const b = [].find.call(document.querySelectorAll('#awAddList [data-awaddname]'), x => x.dataset.awaddname === name); if(b) try{ b.focus({ preventScroll: true }); }catch(_){}
}
//  [전체 선택] [전체 해제]: 지금 목록에 보이는 과제(검색어로 거른 것)에만. 넣는 과제의 시간은 그 주 일간 합계(없으면 0)
function awAddAll(on){
  if(AWE.add === 'blk'){ awBlkAddAll(on); return; }
  if(AWE.add !== 'hours' || AWE.sending || AWE.busy) return;
  const names = [].map.call(document.querySelectorAll('#awAddList [data-awaddname]'), b => b.dataset.awaddname).filter(n => awProjNames().includes(n));
  if(on){ const add = names.filter(n => !AWE.hrs.includes(n)); if(!add.length) return; for(const n of add) AWE.hours[n] = awDailySum(n); AWE.hrs = awSortHrs(AWE.hrs.concat(add), awProjNames()); }
  else { const del = new Set(names.filter(n => AWE.hrs.includes(n))); if(!del.size) return; AWE.hrs = AWE.hrs.filter(n => !del.has(n)); for(const n of del) delete AWE.hours[n]; }
  awHoursRender(); awOnEdit();
  awAddRender();
}
function awCatNew(){
  awAddOpen('');
  if(ATTENDWIN){ hpost({ cmd: 'attendCatNew' }); return; }
  if(typeof openCatModal === 'function') openCatModal();   // 내 과제 창만(과제 추가 창은 사용자가 그 안에서 연다)
}
function awHoursInput(el){
  const n = AWE.hrs[Number(el.dataset.wh)]; if(n == null) return;
  const v = atHoursParse(el.value);
  if(v != null) AWE.hours[n] = v;
  awOnEdit();
}
//  칸을 떠나면 0.5 단위로 맞추고 0~168 로 묶는다(숫자가 아니면 앞 값).
function awHoursBlur(el){
  const n = AWE.hrs[Number(el.dataset.wh)]; if(n == null) return;
  const v = atHoursParse(el.value), prev = awHoursVal(AWE.hours[n]);
  const h = v == null ? prev : Math.max(0, Math.min(AW_HOURS_MAX, Math.round(v * 2) / 2));
  const changed = h !== AWE.hours[n];
  AWE.hours[n] = h; el.value = atHoursText(h);
  if(changed) awOnEdit(); else awStatRender();
}

//  띄움 메뉴(가져오기 출처) 안 키: ↑ ↓ Home End 로 줄을 옮기고 Enter, Space 로 고른다. Tab 은 닫는다(초점은 그대로 다음으로)
function awMenuKey(ev, items, onTab){
  const i = items.indexOf(document.activeElement);
  let n = -1;
  if(ev.key === 'ArrowDown') n = (i + 1) % items.length;
  else if(ev.key === 'ArrowUp') n = (i - 1 + items.length) % items.length;
  else if(ev.key === 'Home') n = 0;
  else if(ev.key === 'End') n = items.length - 1;
  else if(ev.key === 'Tab'){ onTab(); return; }
  else if((ev.key === 'Enter' || ev.key === ' ') && i >= 0){ ev.preventDefault(); items[i].click(); return; }
  if(n < 0 || !items.length) return;
  ev.preventDefault();
  try{ items[n].focus({ preventScroll: true }); }catch(_){}
}
//  입력 방식 바꾸기: 이 계정에 기억하고, 처음 과제별로 오면 지금 자유 입력 글을 [과제명] 머리로 나눠 과제별 상태를 만든다(두 방식 상태는 따로).
function awSetForm(f){
  const next = f === 'blk' ? 'blk' : 'free';
  if(!AWE.p || AWE.sending || AWE.busy || next === AWE.form) return;
  AWE.form = next;
  awFormSave(next);
  awAddOpen('');
  if(next === 'blk') awBlkEnsure();
  AWE.view = 'task';
  awMsg('');
  awRender();
  awOnEdit();   // 고친 주면 임시 저장에 지금 입력 방식을 남긴다
}

/* ── 과제별 화면(W3~W5): 왼쪽 과제 목록(일간 체크 줄 모양), 가운데 고른 과제 블록 하나(일간 .at-blk 머리, 핀, 시간 칸, ✕)와 머리 글, 세 칸 ── */
function awBlkTask(name){ return AWE.blk && name ? AWE.blk.tasks.find(t => t.name === name) || null : null; }
//  과제별 상태가 아직 없으면(자유 입력으로 쓰던 주를 처음 과제별로 열 때) 지금 글과 처음 상태 글을 [과제명] 머리로 나눠 만든다.
function awBlkEnsure(){
  const projs = awProjects(), hd = awHeadsLoad();
  if(!AWE.blk) AWE.blk = awBlkSorted(awBlkFromTexts(awCur(), projs, hd), awProjNames());
  if(AWE.base && !AWE.base.blk) AWE.base.blk = awBlkSorted(awBlkFromTexts(AWE.base, projs, hd), awProjNames());
  if(!awBlkTask(AWE.cur)) AWE.cur = AWE.blk.tasks.length ? AWE.blk.tasks[0].name : '';
}
//  두 입력 방식 중 하나만 보인다. 탭, 설정 단추 자리는 그대로다(W6).
function awFormRender(){
  const blk = AWE.form === 'blk';
  const tog = (sel, show) => { const e = $(sel); if(e) e.classList.toggle('hidden', !show); };
  tog('#awScroll', !blk);
  tog('#awPa', blk); tog('#awPSum', blk);
}
//  구조가 바뀔 때(열기, 과제 넣고 빼기, 고르기)만 통째로 그린다. 글과 시간 입력은 모델과 목록 줄의 시간, 합계만 고친다.
function awBlkRender(){
  const rows = $('#awPaRows'); if(!rows) return;
  awBlkEnsure();
  if(!AWE.cur) AWE.view = 'meet';
  const sc = rows.scrollTop;
  rows.innerHTML = AWE.blk.tasks.map(t => '<button type="button" class="at-mi aw-tl" data-awpick="' + esc(t.name) + '" aria-pressed="false">'
      + '<i class="at-dot" style="background:' + awProjColor(t.name) + '" aria-hidden="true"></i><span class="cat-nm"' + atIdentAttr(t.name, t.catUid || awKeyOfName(t.name), t.name) + '>' + esc(atLabel(t.name, t.catUid)) + atGroupBadge(t.catUid || awKeyOfName(t.name)) + '</span><small></small></button>').join('')
    + '<div class="at-add"><button type="button" class="btn at-addb" data-awadd="blk" aria-expanded="' + (AWE.add === 'blk') + '" aria-controls="awAddMenu">+ 과제 추가</button></div>';
  rows.scrollTop = sc;
  if(AWE.sending || AWE.busy) rows.querySelectorAll('button').forEach(e => { e.disabled = true; });
  awBlkEdRender();
  awBlkRowsPaint();
  awBlkSumRender();   // [+ 과제 추가] 체크 목록은 다시 붙이지 않는다(열 때 정한 자리, docs/POPUP-PLACEMENT.md)
}
function awBlkRowsPaint(){
  document.querySelectorAll('#awPaRows [data-awpick]').forEach(b => {
    const t = awBlkTask(b.dataset.awpick), s = b.querySelector('small'), v = t ? atHoursText(t.hours) + '시간' : '';
    if(s && s.textContent !== v) s.textContent = v;
    b.setAttribute('aria-pressed', String(AWE.view === 'task' && b.dataset.awpick === AWE.cur));
  });
  const m = $('#awPaMeet'); if(m) m.setAttribute('aria-pressed', String(AWE.view === 'meet'));
}
function awBlkSumRender(){
  const s = $('#awPSum'); if(!s) return;
  const sum = AWE.blk ? Math.round(AWE.blk.tasks.reduce((a, t) => a + awHoursVal(t.hours), 0) * 100) / 100 : 0;
  const h = '합계 <b>' + atHoursText(sum) + '</b>시간';
  if(s.innerHTML !== h) s.innerHTML = h;
}
//  머리 글 칸(W4, F21): 세 칸과 같은 모양(라벨, 오른쪽 ×)의 한 줄 입력. 머리 글이 있거나 `+ 머리 글` 로 연 과제(AWE.hdOpen)만 보인다.
function awHeadFieldHtml(t){
  return '<div class="aw-wf aw-hdf"><div class="aw-wf-h"><span class="at-lb" id="awLb-head">머리 글</span>'
    + '<button type="button" class="at-bx aw-fx" data-awhdx="1" title="머리 글 지우기" aria-label="' + esc(atLabel(t.name, t.catUid)) + ' 머리 글 지우기">×</button></div>'
    + '<input type="text" class="aw-hd-i" data-awhd="1" autocomplete="off" spellcheck="false" aria-labelledby="awLb-head"></div>';
}
function awHeadShown(t){ return !!t && (!!awHeadsLoad()[awHeadKey(t)] || AWE.hdOpen === awHeadKey(t)); }
//  가운데 칸: 고른 과제 블록 또는 회의내용 한 칸. 다시 그려도 초점 칸과 커서를 지킨다.
function awBlkEdRender(){
  const ed = $('#awPaEd'); if(!ed) return;
  const ae = document.activeElement, keep = ae && ed.contains(ae) && (ae.tagName === 'TEXTAREA' || ae.dataset.awhd) ? { f: ae.dataset.awf || (ae.dataset.awmeet ? 'meet' : ae.dataset.awhd ? 'head' : ''), s: ae.selectionStart, e: ae.selectionEnd } : null;
  const t = AWE.view === 'task' ? awBlkTask(AWE.cur) : null;
  if(!t){
    ed.innerHTML = '<div class="at-blk at-memo aw-pa-ed one"><div class="at-bh"><span class="at-bn">회의내용</span></div>'
      + '<div class="aw-wfs"><div class="aw-wf"><textarea class="at-bt" data-awmeet="1" spellcheck="false" aria-label="회의내용"></textarea></div></div></div>';
    ed.querySelector('textarea').value = AWE.meet;
  } else {
    const x = awProjects().find(p => p.name === t.name) || null, pins = awPinLoad(), nm = esc(atLabel(t.name, t.catUid || (x && x.key))), hdOn = awHeadShown(t);
    const field = k => '<div class="aw-wf"><div class="aw-wf-h"><span class="at-lb" id="awLb-' + k + '">' + AW_BLK_LABEL[k] + '</span>'
      + '<button type="button" class="at-bx aw-fx" data-awclr="' + k + '" title="' + AW_BLK_LABEL[k] + ' 지우기" aria-label="' + nm + ' ' + AW_BLK_LABEL[k] + ' 지우기">×</button></div>'
      + '<textarea class="at-bt" data-awf="' + k + '" spellcheck="false" rows="2" aria-labelledby="awLb-' + k + '"></textarea></div>';
    ed.innerHTML = '<div class="at-blk aw-pa-ed" data-awtask="' + esc(t.name) + '"><div class="at-bh"><i class="at-dot" style="background:' + awProjColor(t.name) + '" aria-hidden="true"></i><span class="at-bn"' + atIdentAttr(t.name, t.catUid || (x && x.key), t.name) + '>' + nm + '</span>' + atGroupBadge(t.catUid || (x && x.key))
      + '<span class="at-bhr"><button type="button" class="at-lnk aw-hd-add" data-awhead="1" aria-label="' + nm + ' 머리 글 넣기"' + (hdOn ? ' hidden' : '') + '>+ 머리 글</button>'
      + atPinHtml(x, pins) + '<input type="number" min="0" max="' + AW_HOURS_MAX + '" step="0.5" class="at-bhn" data-awbh="1" inputmode="decimal" autocomplete="off" value="' + esc(atHoursText(t.hours)) + '" aria-label="' + nm + ' 시간">시간</span>'
      + '<button type="button" class="at-bx" data-awbx="1" title="블록 지우기" aria-label="' + nm + ' 블록 지우기">✕</button></div>'
      + (hdOn ? awHeadFieldHtml(t) : '')
      + '<div class="aw-wfs">' + AW_BLK_FIELDS.map(field).join('') + '</div></div>';
    ed.querySelectorAll('textarea[data-awf]').forEach(a => { a.value = t[a.dataset.awf]; });
    const hi = ed.querySelector('input[data-awhd]'); if(hi) hi.value = awHeadsLoad()[awHeadKey(t)] || '';
  }
  if(AWE.sending || AWE.busy) ed.querySelectorAll('input, textarea, button').forEach(e => { e.disabled = true; });
  if(keep && keep.f){
    const el = keep.f === 'meet' ? ed.querySelector('textarea[data-awmeet]') : keep.f === 'head' ? ed.querySelector('input[data-awhd]') : ed.querySelector('textarea[data-awf="' + keep.f + '"]');
    if(el && !el.disabled) try{ el.focus({ preventScroll: true }); if(keep.s != null) el.setSelectionRange(keep.s, keep.e); }catch(_){}
  }
  waRefresh();
}
//  목록에서 과제(또는 회의내용)를 고른다.
function awBlkPick(name){
  if(!AWE.p || (name && !awBlkTask(name))) return;
  if(name !== AWE.cur || !name) AWE.hdOpen = '';   // 비운 채 연 머리 글 칸은 다른 과제로 가면 닫는다
  if(name){ AWE.view = 'task'; AWE.cur = name; } else AWE.view = 'meet';
  awBlkEdRender(); awBlkRowsPaint();
}
function awBlkRemove(){
  const t = awBlkTask(AWE.cur); if(!t || AWE.sending || AWE.busy) return;
  const i = AWE.blk.tasks.indexOf(t);
  AWE.blk.tasks.splice(i, 1);
  const nx = AWE.blk.tasks[Math.min(i, AWE.blk.tasks.length - 1)];
  AWE.cur = nx ? nx.name : '';
  AWE.view = nx ? 'task' : 'meet';
  awBlkRender(); awOnEdit();
  if(AWE.add === 'blk') awAddRender();
  const b = nx ? document.querySelector('#awPaRows [data-awpick].aw-tl[aria-pressed="true"]') : document.querySelector('#awPa [data-awadd="blk"]');
  if(b) try{ b.focus({ preventScroll: true }); }catch(_){}
}
//  칸의 × : 그 칸만 비우고 그 칸에 초점
function awBlkClear(k){
  const t = awBlkTask(AWE.cur); if(!t || !AW_BLK_FIELDS.includes(k) || AWE.sending || AWE.busy) return;
  t[k] = '';
  const a = document.querySelector('#awPaEd textarea[data-awf="' + k + '"]'); if(a){ a.value = ''; try{ a.focus({ preventScroll: true }); }catch(_){} }
  awOnEdit();
}
function awBlkHoursInput(el){
  const t = awBlkTask(AWE.cur); if(!t) return;
  const v = atHoursParse(el.value);
  if(v != null) t.hours = Math.max(0, Math.min(AW_HOURS_MAX, v));
  awBlkRowsPaint(); awOnEdit();
}
function awBlkHoursBlur(el){
  const t = awBlkTask(AWE.cur); if(!t) return;
  const v = atHoursParse(el.value), h = v == null ? t.hours : Math.max(0, Math.min(AW_HOURS_MAX, Math.round(v * 2) / 2));
  const changed = h !== t.hours;
  t.hours = h; el.value = atHoursText(h);
  awBlkRowsPaint();
  if(changed) awOnEdit(); else awStatRender();
}
//  과제 넣고 빼기([+ 과제 추가] 체크 목록, 열어 둔 채). 넣는 과제의 시간은 그 주 일간 합계(자유 입력 과제 추가와 같다), 글은 빈 칸.
//    체크를 풀면 글이 있어도 바로 빠진다(2026-11-30 사용자: 본인이 뺀 것, 확인 창이나 되돌리기 없음).
//    고른 과제를 뺐으면 ✕(awBlkRemove)처럼 같은 자리의 다음 과제를 고르고, 없으면 회의내용으로.
function awBlkAddPick(name){
  if(AWE.sending || AWE.busy || !AWE.blk || !name || !awProjNames().includes(name)) return;
  const t = awBlkTask(name);
  if(t){
    const i = AWE.blk.tasks.indexOf(t);
    AWE.blk.tasks.splice(i, 1);
    if(AWE.cur === name){ const nx = AWE.blk.tasks[Math.min(i, AWE.blk.tasks.length - 1)]; AWE.cur = nx ? nx.name : ''; AWE.view = nx ? 'task' : 'meet'; }
  }
  else {
    const x = awProjects().find(p => p.name === name);
    AWE.blk.tasks.push(awTaskNorm({ catUid: x ? String(x.key || '') : '', name, hours: awDailySum(name) }));
    AWE.blk = awBlkSorted(AWE.blk, awProjNames());
    if(!AWE.cur || AWE.view === 'meet'){ AWE.cur = name; AWE.view = 'task'; }
  }
  if(!awBlkTask(AWE.cur)){ AWE.cur = AWE.blk.tasks.length ? AWE.blk.tasks[0].name : ''; if(!AWE.cur) AWE.view = 'meet'; }
  awBlkRender(); awOnEdit();
  awAddRender();
  const b = [].find.call(document.querySelectorAll('#awAddList [data-awaddname]'), e => e.dataset.awaddname === name); if(b) try{ b.focus({ preventScroll: true }); }catch(_){}
}
//  [전체 선택] [전체 해제]: 보이는 과제에만. 전체 해제는 글이 없는 과제만 뺀다(한 줄씩 풀 때와 달리 글 있는 과제는 둔다).
function awBlkAddAll(on){
  if(AWE.sending || AWE.busy || !AWE.blk) return;
  const names = [].map.call(document.querySelectorAll('#awAddList [data-awaddname]'), b => b.dataset.awaddname).filter(n => awProjNames().includes(n));
  if(on){
    const add = names.filter(n => !awBlkTask(n)); if(!add.length) return;
    for(const n of add){ const x = awProjects().find(p => p.name === n); AWE.blk.tasks.push(awTaskNorm({ catUid: x ? String(x.key || '') : '', name: n, hours: awDailySum(n) })); }
    AWE.blk = awBlkSorted(AWE.blk, awProjNames());
  } else {
    const keep = AWE.blk.tasks.filter(t => !(names.includes(t.name) && !awTaskHasText(t))); if(keep.length === AWE.blk.tasks.length) return;
    AWE.blk.tasks = keep;
  }
  if(!awBlkTask(AWE.cur)){ AWE.cur = AWE.blk.tasks.length ? AWE.blk.tasks[0].name : ''; AWE.view = AWE.cur ? 'task' : 'meet'; }
  awBlkRender(); awOnEdit();
  awAddRender();
}
//  고정 과제 핀(일간과 같은 기억): 켜면 그 과제가 없을 때 빈 0시간 과제로 넣는다. 끄면 기억에서만 뺀다.
function awPinToggle(key){
  if(PEER || !AWE.p || AWE.sending || AWE.busy || !AWE.blk) return;
  const x = awProjects().find(p => p.key === String(key)); if(!atPinnable(x)) return;
  const pins = awPinLoad(), on = !pins.has(x.key);
  if(on) pins.add(x.key); else pins.delete(x.key);
  awPinSave(pins);
  if(on && !awBlkTask(x.name)){
    AWE.blk.tasks.push(awTaskNorm({ catUid: x.key, name: x.name }));
    AWE.blk = awBlkSorted(AWE.blk, awProjNames());
    awBlkRender(); awOnEdit();
    if(AWE.add === 'blk') awAddRender();
  }
  atPinChanged();   // 다시 칠하기 한 곳(일간 것도, 설정 창 선택 n개도)
}
//  머리 글(W4, F21): `+ 머리 글` 을 누르면 세 칸 위에 한 줄 칸이 생기고 커서가 간다. 쓰는 대로 저장(칸을 떠날 때, Enter 도 저장하고 칸에 머문다),
//    Esc 는 칸에 들어올 때의 값으로 되돌린다. × 는 머리 글을 비우고 칸을 닫는다. 과제마다 이 PC 계정별 기억이고 진행사항의 [과제명] 위에 붙는다.
function awHeadOpen(){
  const t = awBlkTask(AWE.cur); if(!t || AWE.sending || AWE.busy) return;
  AWE.hdOpen = awHeadKey(t);
  awBlkEdRender();
  const i = document.querySelector('#awPaEd input[data-awhd]');
  if(i) try{ i.focus({ preventScroll: true }); i.setSelectionRange(i.value.length, i.value.length); }catch(_){}
}
function awHeadSet(v){
  const t = awBlkTask(AWE.cur); if(!t) return;
  const key = awHeadKey(t), h = awHeadsLoad(), s = String(v || '').replace(/\s+$/, '');
  if((h[key] || '') === s) return;
  if(s) h[key] = s; else delete h[key];
  awHeadsSave(h); awPvSchedule();
}
function awHeadClear(){
  const t = awBlkTask(AWE.cur); if(!t || AWE.sending || AWE.busy) return;
  awHeadSet(''); AWE.hdOpen = '';
  awBlkEdRender();
  const b = document.querySelector('#awPaEd [data-awhead]'); if(b) try{ b.focus({ preventScroll: true }); }catch(_){}
}
function awHeadKeyDown(ev, inp){
  if(ev.isComposing || ev.keyCode === 229) return;
  if(ev.key === 'Enter'){ ev.preventDefault(); awHeadSet(inp.value); }
  else if(ev.key === 'Escape'){ ev.preventDefault(); ev.stopPropagation(); inp.value = inp.dataset.v0 || ''; awHeadSet(inp.value); }
}

/* ── 가져오기(W7, 두 입력 방식 공용): 그 주 주간 보고 전체 가져오기 ──
 *  출처(F12): 줄 왼쪽 굵은 글자 단추 `주간 보고 ▾`(#awImSrc)와 두 줄 메뉴(#awImSrcMenu, 설정 메뉴와 같은 at-menu). 이 PC 계정별 기억(tc_awImSrc:<계정>), 처음은 주간 보고.
 *  주 칸 ‹ [M/D~M/D ▾] ›: 가운데 단추는 맨 위와 같은 주 고르기 달력(awWp('imp')). 주간 보고는 편집하는 주보다 앞선 주 전부(기본 지난주),
 *    일간 보고는 편집하는 주까지(기본 이번 주). ‹ › 도 같다(awImWkOk). 출처를 바꾸거나 다른 주를 열면 그 출처의 기본 주로.
 *  주간 보고: 그 주에 저장된 주간 보고를 미리보기와 같은 폼으로 읽기만 보인다.
 *    [← 전체 가져오기]: 진행사항, 미처리사항, 차주계획, 회의내용을 이름이 같은 칸 끝에 붙인다(줄 바꿈으로 잇는다).
 *    시간(F20): 그 주 과제투입시간(awImHours)으로 있는 과제는 바꾸고(더하지 않음) 없는 과제는 넣는다. 가져온 쪽에 없는 과제와 0 시간 줄은 건드리지 않는다.
 *    과제별은 [과제명] 머리 줄로 나눠 과제마다(목록에 없는 과제는 블록을 더한다), 못 찾은 글(공통 글)은 맨 앞 과제의 그 칸 끝에.
 *    자유 입력은 미처리사항 칸이 없어 미처리사항은 넣지 않는다. 거르기, 되돌리기, 확인, 넣은 뒤 끄기는 없다.
 *  일간 보고: 그 주 일간 보고를 처음 여는 주 자동 채움(W8)과 같은 모으기(awDailyCollect, 같은 줄은 한 번)로 같은 폼에 보인다(awImDailyView).
 *    [← 전체 가져오기]는 진행사항과 시간(그 주 과제별 합계, 주간 보고와 같은 규칙)을 넣는다(과제별은 주간 보고와 같은 나누기 awImAllBlk). 미처리사항, 차주계획, 회의내용은 그대로. */
const AW_IMSRC_PREFIX = 'tc_awImSrc:';   // 가져오기 출처(이 PC 계정별). 값 'weekly' | 'daily', 처음은 주간 보고
function awImSrcLoad(){
  const k = AW_IMSRC_PREFIX + awWho();
  let v = null; try{ v = localStorage.getItem(k); }catch(_){}
  if(v == null) v = __awMem.get(k) || null;
  return v === 'daily' ? 'daily' : 'weekly';
}
function awImSrcSave(v){ const k = AW_IMSRC_PREFIX + awWho(); __awMem.set(k, v); try{ localStorage.setItem(k, v); }catch(_){} }
function awImSrcItems(){ return Array.from(document.querySelectorAll('#awImSrcMenu [data-awimsrc]')); }
//  출처 메뉴 열고 닫기. 열 때 한 번 자리를 정하고(awImSrcPlace) 고른 줄에 초점. 주 고르기 달력과 설정 메뉴는 닫는다(팝업은 한 번에 하나).
function awImSrcOpen(on){
  if(on && (!AWE.p || AWE.sending || AWE.busy)) return;
  AWE.im.menu = !!on;
  const m = $('#awImSrcMenu'), b = $('#awImSrc'); if(!m || !b) return;
  m.classList.toggle('hidden', !on);
  b.setAttribute('aria-expanded', String(!!on));
  if(!on){ ['left', 'top', 'bottom'].forEach(k => { m.style[k] = ''; }); return; }
  AW_WP_KEYS.forEach(k => { if(awWp(k).st.open) awWpToggle(awWp(k), false); });
  awImSrcItems().forEach(x => x.setAttribute('aria-checked', String(x.dataset.awimsrc === AWE.im.src)));
  awImSrcPlace();
  const it = awImSrcItems().find(x => x.getAttribute('aria-checked') === 'true') || awImSrcItems()[0];
  if(it) try{ it.focus({ preventScroll: true }); }catch(_){}
}
//  화면 기준 자리(docs/POPUP-PLACEMENT.md): 열 때와 창 크기가 바뀔 때만. 단추 왼쪽 끝 아래, 창 오른쪽을 넘으면 당기고 아래가 모자라고 위가 더 넓으면 위로.
function awImSrcPlace(){
  if(!AWE.im.menu) return;
  const m = $('#awImSrcMenu'), b = $('#awImSrc'); if(!m || !b) return;
  const r = b.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight || 600, vw = window.innerWidth || document.documentElement.clientWidth || 800;
  const w = m.offsetWidth || 150, H = m.offsetHeight || 70, below = vh - r.bottom - 12, above = r.top - 12;
  m.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + 'px';
  if(below >= H || below >= above){ m.style.bottom = 'auto'; m.style.top = (r.bottom + 4) + 'px'; }
  else { m.style.top = 'auto'; m.style.bottom = (vh - r.top + 4) + 'px'; }
}
//  출처 고르기: 메뉴를 닫고, 바뀌었으면 이 계정에 기억하고 그 출처의 기본 주로.
function awImSrcSet(v){
  awImSrcOpen(false);
  const src = v === 'daily' ? 'daily' : 'weekly';
  if(!AWE.p || AWE.sending || AWE.busy || src === AWE.im.src) return;
  AWE.im.src = src; awImSrcSave(src);
  AWE.im.mon = awImDefault();
  awImRender();
}
function awImDefault(){ return AWE.mon ? (AWE.im.src === 'daily' ? AWE.mon : addDays(AWE.mon, -7)) : ''; }
//  가져올 수 있는 주: 주간 보고는 편집하는 주보다 앞, 일간 보고는 편집하는 주까지
function awImWkOk(mon){ return !!AWE.mon && (AWE.im.src === 'daily' ? mon <= AWE.mon : mon < AWE.mon); }
function awImWkLabel(mon){ return mon ? awMD(mon) + '~' + awMD(calReportPeriod(mon).sat) : ''; }
//  한 주의 주간 기록 읽기 하나(2026-12-01). 자동 가져오기(이전 보고, 지난주 차주계획)와 가져오기 패널이 같은 주를 동시에
//  청해도 호스트에는 한 번만 묻는다(같은 편집 세대 AWE.gen 안에서 같은 약속을 나눠 쓴다). 실패는 null.
function awWeekRead(mon){
  if(!AWE.im.pend) AWE.im.pend = new Map();
  const k = AWE.gen + ':' + mon;
  if(!AWE.im.pend.has(k)) AWE.im.pend.set(k, hostRequest('reportWeeklyList', { from: mon, to: mon }).catch(() => null));
  return AWE.im.pend.get(k);
}
//  읽은 것: { ok, row }(row = 그 주 기록 또는 null). undefined = 아직 읽지 않음, null = 읽는 중.
function awImData(mon){
  if(!HOST) return { ok: true, row: null };
  return AWE.im.cache.has(mon) ? AWE.im.cache.get(mon) : undefined;
}
async function awImLoad(mon){
  if(!HOST || !AWE.p || AWE.im.cache.has(mon)) return;
  AWE.im.cache.set(mon, null);   // 읽는 중(같은 주를 두 번 청하지 않는다)
  const g = AWE.gen;
  let r = null;
  try{ r = await awWeekRead(mon); }catch(_){ r = null; }
  if(g !== AWE.gen) return;
  const v = (r && r.ok === true && Array.isArray(r.rows)) ? { ok: true, row: r.rows.map(awRowNorm).find(x => x && x.periodStart === mon) || null } : { ok: false };
  AWE.im.cache.set(mon, v);
  try{ awImRender(); }catch(_){}   // 그 사이 창이 닫혔으면 그릴 곳이 없다
}
//  일간 보고(F12) 읽은 것: { ok, rows } 또는 undefined(아직), null(읽는 중). 편집하는 주는 자동 채움이 읽어 둔 것(AWE.daily)을 쓴다. 브라우저는 읽을 곳이 없어 없음.
function awImDailyData(mon){
  if(!HOST) return { ok: true, rows: [] };
  const dc = AWE.im.dcache;
  if(!dc.has(mon) && AWE.daily && AWE.daily.mon === mon && AWE.daily.rows) dc.set(mon, { ok: true, rows: AWE.daily.rows });
  return dc.has(mon) ? dc.get(mon) : undefined;
}
//  그 주 일간 보고를 읽는다(awDailyLoad 와 같은 요청, 메모와 줄까지). 주마다 한 번.
async function awImDailyLoad(mon){
  if(!HOST || !AWE.p || AWE.im.dcache.has(mon)) return;
  AWE.im.dcache.set(mon, null);
  const g = AWE.gen, sat = calReportPeriod(mon).sat;
  let r = null;
  try{ r = await hostRequest('reportDailyList', { from: mon, to: sat, detail: true }); }catch(_){ r = null; }
  if(g !== AWE.gen) return;
  const v = (r && r.ok === true && Array.isArray(r.rows)) ? { ok: true, rows: r.rows.map(atRowNorm).filter(x => x && x.date >= mon && x.date <= sat) } : { ok: false };
  AWE.im.dcache.set(mon, v);
  try{ awImRender(); }catch(_){}
}
//  그 주 일간 보고의 가져오기 모양: 제목 `<주 제목> 일간 보고 n일`, 진행사항 = 자유 메모(맨 앞 공통 글) + 과제마다 [과제명]과 그 주 글, 과제투입시간 = 과제별 합계.
//    모으기는 자동 채움과 같은 awDailyCollect(같은 줄은 한 번). 일간 보고가 없으면 null.
function awImDailyView(mon, rows){
  if(!rows || !rows.length) return null;
  const names = awProjNames(), c = awDailyCollect(rows, names, awProjectsAll(), { uniq: true });
  const hrs = names.filter(n => c.hours[n] > 0);
  return { subj: calWeekTitle(mon) + ' 일간 보고 ' + c.days + '일', prog: [c.memo, awBlocksText(c.prog)].filter(Boolean).join('\n\n'), hrs, hours: c.hours,   /* 메모와 첫 [과제] 사이 빈 줄 하나(과제 사이와 같다) */ content: awHoursText(hrs, c.hours) };
}
//  저장된 기록의 네 칸 글(가져올 글). 끝 공백과 앞 빈 줄은 뺀다.
function awImTexts(row){
  const t = k => atDecode((row && row[k]) || '').replace(/\s+$/, '').replace(/^\n+/, '');
  return { prog: t('endwork'), todo: t('notendwork'), plan: t('plan'), meet: t('meeting') };
}
//  가져올 시간(F20): 그 주 기록의 과제투입시간 줄(cal_report_weekly_hours), 없으면 content 글의 `[과제] : n`. { 과제명: 시간 }(글 순서, 0 시간은 뺀다)
function awImHours(row){
  //  시간 줄은 같은 이름이면 더한다(같은 통상명칭 묶음의 과제별 줄이 한 이름이 된다, 구조 26). 글에서 읽을 때는 이름마다 한 줄이다.
  const h = {}, put = (n, v, add) => { if(!String(n).trim()) return; const x = Math.min(AW_HOURS_MAX, awHoursVal(v) + (add && n in h ? h[n] : 0)); if(x > 0 && (add || !(n in h))) h[n] = Math.round(x * 100) / 100; };
  if(row && Array.isArray(row.hours) && row.hours.length){ const all = awProjectsAll(); for(const x of row.hours) put(atNameOfKey(x.catUid, all) || x.name, x.hours, true); }   // 과제 id 로 지금 근태 이름(묶음은 통상명칭)
  else { const p = awParseHours(row && row.content); for(const n of Object.keys(p)) put(n, p[n]); }
  return h;
}
//  자유 입력에 시간 넣기(F20): 가져온 과제는 그 값으로 바꾸고(더하지 않음) 없으면 목록에 넣는다. 가져온 쪽에 없는 과제는 그대로
function awImHoursFree(h){
  const ns = Object.keys(h || {}); if(!ns.length) return;
  AWE.hours = Object.assign({}, AWE.hours);
  for(const n of ns) AWE.hours[n] = h[n];
  AWE.hrs = awSortHrs(AWE.hrs.concat(ns), awProjNames());
}
function awImRender(){
  const box = $('#awImp'); if(!box || !AWE.p) return;
  const im = AWE.im, def = awImDefault(), daily = im.src === 'daily';
  if(!im.mon) im.mon = def;
  const st = $('#awImSrcT'), sl = daily ? '일간 보고' : '주간 보고'; if(st && st.textContent !== sl) st.textContent = sl;
  const wk = $('#awImWk'); if(wk){ const l = awImWkLabel(im.mon); if(wk.textContent !== l) wk.textContent = l; }
  const off = AWE.sending || AWE.busy;
  const sb = $('#awImSrc'), pv = $('#awImPrev'), nx = $('#awImNext'), wb = $('#awImWkBtn');
  if(sb) sb.disabled = off;
  if(pv) pv.disabled = off;
  if(nx) nx.disabled = off || im.mon >= def;
  if(wb) wb.disabled = off;
  //  읽지 않은 주는 가져오기 탭이 보일 때만 읽는다(처음 열 때 쓸데없이 읽지 않게)
  const data = daily ? awImDailyData : awImData;
  if(AWE.ptab === 'imp' && data(im.mon) === undefined) (daily ? awImDailyLoad : awImLoad)(im.mon);
  const x = data(im.mon), wait = x === undefined || x === null;
  let html = '', can = false;
  if(daily){
    const v = x && x.ok ? awImDailyView(im.mon, x.rows) : null;
    if(v){ html = awNfHtml(im.mon, v.subj, { endwork: v.prog, content: v.content, notendwork: '', planwork: '', resultwork: '' }); can = !!v.prog || (v.hrs || []).length > 0; }   /* 시간만 있는 주도 가져올 수 있다(F20) */
  } else {
    const row = x && x.ok ? x.row : null;
    if(row){
      const g = awImTexts(row);
      html = awNfHtml(im.mon, row.subject || calWeekTitle(im.mon), { endwork: g.prog, content: atDecode(row.content).replace(/\s+$/, ''), notendwork: g.todo, planwork: g.plan, resultwork: g.meet });
      can = true;
    }
  }
  const nf = $('#awImNf');
  if(nf){
    if(html !== im.html){ im.html = html; nf.innerHTML = html; }
    nf.classList.toggle('hidden', !html);
  }
  const no = $('#awImNone'); if(no) no.classList.toggle('hidden', !!html || wait);
  const all = $('#awImAll'); if(all) all.disabled = off || !can;
  const k = im.src + im.mon;
  if(k !== im.key){ im.key = k; const bd = $('#awImBody'); if(bd) bd.scrollTop = 0; }
}
//  ‹ › 한 주씩(앞으로는 끝이 없고, 뒤로는 그 출처의 기본 주까지)
function awImStep(dw){
  const def = awImDefault();
  let m = addDays(AWE.im.mon || def, 7 * dw);
  if(m > def) m = def;
  AWE.im.mon = m;
  awImRender();
}
//  과제별에 붙이기: 세 칸을 [과제명] 머리 줄로 나눈다(찾을 이름 = 지금 과제 + 가져온 시간 과제 + 내 과제, 진행사항은 머리 글을 뺀다).
//    hm = 가져온 시간 { 과제명: 시간 }(F20): 있는 과제는 그 값으로 바꾸고(더하지 않음) 없는 과제는 그 시간으로 블록을 더한다. 가져온 쪽에 없는 과제의 시간은 그대로.
//    시간 없이 글만 있는 새 과제는 지금처럼 블록을 더한다(시간은 과제 추가와 같이 이번 주 일간 합계). 공통 글은 맨 앞 과제의 그 칸 끝에.
//    돌려주는 값 = 놓을 과제가 하나도 없어 못 넣은 공통 글이 있는가.
function awImAllBlk(g, hm){
  awBlkEnsure();
  const proj = awProjects(), names = proj.map(p => p.name), keyOf = new Map(), hd = awHeadsLoad(), hdByName = {}, hs = hm || {};
  for(const p of proj) if(!keyOf.has(p.name)) keyOf.set(p.name, String(p.key || ''));
  const known = [...new Set(AWE.blk.tasks.map(t => t.name).concat(Object.keys(hs), names))];
  for(const n of known){ const h = hd[keyOf.get(n) || n] || hd[n]; if(h) hdByName[n] = h; }
  const sp = { prog: awSplitByTask(g.prog, known, hdByName), todo: awSplitByTask(g.todo, known, {}), plan: awSplitByTask(g.plan, known, {}) };
  for(const n of Object.keys(hs)){
    const t = awBlkTask(n);
    if(t) t.hours = hs[n]; else AWE.blk.tasks.push(awTaskNorm({ catUid: keyOf.get(n) || '', name: n, hours: hs[n] }));
  }
  for(const k of AW_BLK_FIELDS) for(const [n, txt] of sp[k].parts){
    if(!txt || awBlkTask(n)) continue;
    AWE.blk.tasks.push(awTaskNorm({ catUid: keyOf.get(n) || '', name: n, hours: awDailySum(n) }));
  }
  AWE.blk = awBlkSorted(AWE.blk, awProjNames());
  let lost = false;
  for(const k of AW_BLK_FIELDS){
    const c = sp[k].common, first = AWE.blk.tasks[0];
    if(c){ if(first) first[k] = awJoinText(first[k], c); else lost = true; }
    for(const [n, txt] of sp[k].parts){ const t = awBlkTask(n); if(txt && t) t[k] = awJoinText(t[k], txt); }
  }
  //  가져온 뒤에는 맨 앞 과제를 고른다(회의내용 화면에 머물지 않는다, 2026-11-26 F11)
  if(AWE.blk.tasks.length){ AWE.cur = AWE.blk.tasks[0].name; AWE.view = 'task'; }
  return lost;
}
function awImAll(){
  if(!AWE.p || AWE.sending || AWE.busy) return;
  const mon = AWE.im.mon;
  let lost = false;
  if(AWE.im.src === 'daily'){
    //  일간 보고(F12): 진행사항과 시간(F20, 그 주 과제별 합계). 과제별은 주간 보고와 같은 나누기, 다른 칸은 그대로
    const x = awImDailyData(mon), v = x && x.ok ? awImDailyView(mon, x.rows) : null; if(!v || !v.prog) return;
    const hm = {}; for(const n of v.hrs) hm[n] = Math.min(AW_HOURS_MAX, v.hours[n]);
    if(AWE.form === 'blk') lost = awImAllBlk({ prog: v.prog, todo: '', plan: '', meet: '' }, hm);
    else { AWE.prog = awJoinText(AWE.prog, v.prog); awImHoursFree(hm); }
    awImDone(awImWkLabel(mon) + ' 일간 보고 넣음', lost);
    return;
  }
  const x = awImData(mon), row = x && x.ok ? x.row : null; if(!row) return;
  const g = awImTexts(row), hm = awImHours(row);
  if(AWE.form === 'blk') lost = awImAllBlk(g, hm);
  else {
    if(g.prog) AWE.prog = awJoinText(AWE.prog, g.prog);
    if(g.plan) AWE.plan = awJoinText(AWE.plan, g.plan);
    awImHoursFree(hm);
  }
  if(g.meet) AWE.meet = awJoinText(AWE.meet, g.meet);
  awImDone(awImWkLabel(mon) + ' 보고 넣음', lost);
}
function awImDone(t, lost){
  awRender(); awOnEdit(); awPvRender();
  if(AWE.add) awAddRender();
  awMsg(t + (lost ? ', 과제 없는 글 빠짐' : ''), lost ? 'err' : 'ok');
}

/* ── 오른쪽 패널: [미리보기][가져오기] ── */
function awPTabLoad(){ try{ const v = localStorage.getItem(AW_PTAB_KEY); return (v === 'pv' || v === 'imp') ? v : ''; }catch(_){ return ''; } }
function awPTabSet(tab, remember){
  AWE.ptab = tab === 'imp' ? 'imp' : 'pv';
  if(AWE.ptab !== 'imp'){ if(AWE.im.cal.open) awWpToggle(awWp('imp'), false); awImSrcOpen(false); }
  if(remember){ try{ localStorage.setItem(AW_PTAB_KEY, AWE.ptab); }catch(_){} }
  const pv = AWE.ptab === 'pv';
  document.querySelectorAll('#awPanel [data-awtab]').forEach(b => { const on = b.dataset.awtab === AWE.ptab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  const tog = (id, show) => { const e = document.getElementById(id); if(e) e.classList.toggle('hidden', !show); };
  tog('awPv', pv); tog('awImp', !pv); tog('awImFoot', !pv);
  if(pv) awPvRender(); else awImRender();
}
function awPvSchedule(){ clearTimeout(AWE.pvT); AWE.pvT = setTimeout(awPvRender, AW_PV_DEBOUNCE_MS); }
//  미리보기: 인트라넷 주간보고 폼 모양 그대로(테마와 상관없이 흰 바탕, 회색 항목칸, 파란 테두리 칸, 굴림체). 칸의 글은 보낼 때와 같은 조립(awCompose)이다.
//    문제점 및 건의사항은 이 앱이 쓰지 않는 칸이라 빈칸으로 보인다(회사 폼에서 사람이 쓴다). 미처리사항은 과제별 입력일 때만 채운다(W11).
function awPvRender(){
  clearTimeout(AWE.pvT); AWE.pvT = null;
  const box = $('#awNf'); if(!box || !AWE.p) return;
  const s = awCur();
  box.innerHTML = awNfHtml(AWE.mon, s.subj || calWeekTitle(AWE.mon), awCompose(s));
}
//  인트라넷 주간보고 폼 모양(미리보기와 가져오기가 같이 쓴다). c = { endwork, content, notendwork, planwork, resultwork }.
function awNfHtml(mon, subj, c){
  const sat = calReportPeriod(mon).sat, me = (AWE.p && AWE.p.me) || ATW.ctx.me || null;
  const cell = (k, v) => '<tr><th>' + k + '</th><td><div class="nf-box' + (v ? '' : ' empty') + '" data-nf="' + esc(k.replace(/<br>/g, '')) + '">' + esc(v) + '</div></td></tr>';
  return '<div class="nf-who">' + esc((me && me.name) || '') + '</div><table class="nf-t">'
    + '<tr><th>기간</th><td><span class="nf-in">' + mon + '</span> ~ <span class="nf-in">' + sat + '</span></td></tr>'
    + '<tr><th>제목</th><td><span class="nf-in nf-subj">' + esc(subj) + '</span></td></tr>'
    + cell('진행사항', c.endwork) + cell('과제<br>투입시간', c.content) + cell('미처리사항', c.notendwork || '') + cell('차주계획', c.planwork)
    + cell('문제점 및<br>건의사항', '') + cell('회의내용', c.resultwork) + '</table>';
}

/* ── [전체 초기화]: 진행사항, 과제투입시간, 차주계획, 회의내용을 비운다(기간과 제목은 그대로). 묻지 않는다(일간 12.8 과 같다) ── */
//  비었는지는 지금 입력 방식으로 본다. 과제별은 과제 블록이 하나도 없고 회의내용이 빈 때(F9).
function awIsEmpty(){
  if(AWE.form === 'blk') return !(AWE.blk && AWE.blk.tasks.length) && !String(AWE.meet).trim();
  return !String(AWE.prog).trim() && !String(AWE.plan).trim() && !AWE.hrs.length && !String(AWE.meet).trim();
}
function awResetSync(){ const b = $('#awReset'); if(b) b.disabled = !AWE.p || AWE.sending || AWE.busy || awIsEmpty(); }
function awReset(){
  if(!AWE.p || AWE.sending || AWE.busy || awIsEmpty()) return;
  //  과제별(F9): 과제 블록(시간 포함)을 모두 빼고 회의내용을 비운다. 머리 글(이 PC 기억)은 그대로. 자유 입력 쪽 글은 건드리지 않는다.
  if(AWE.form === 'blk'){ if(AWE.blk) AWE.blk.tasks = []; AWE.cur = ''; AWE.view = 'meet'; AWE.meet = ''; AWE.showErr = false; }
  else { AWE.prog = ''; AWE.plan = ''; AWE.hrs = []; AWE.hours = {}; AWE.meet = ''; AWE.showErr = false; }
  awAddOpen('');
  awRender(); awOnEdit(); awMsg('');
}

/* ── 임시 저장 흐름(일간 atOnEdit 과 같다) ── */
function awOnEdit(save){
  if(!AWE.p) return;
  awStatRender();
  if(save === false){ awSavedRender(); return; }
  clearTimeout(AWE.timer); AWE.timer = null;
  if(!awDirty()){ if(!awSentKeep(AWE.mon)) awDraftDel(AWE.mon); AWE.savedAt = ''; awSavedRender(); return; }
  AWE.timer = setTimeout(() => awDraftFlushNow(), AT_DRAFT_DEBOUNCE_MS);
  const s = $('#awSaved'); if(s && !AWE.savedAt) s.textContent = '';
}
function awDraftFlushNow(force){
  clearTimeout(AWE.timer); AWE.timer = null;
  if(!AWE.p || PEER) return;
  if(!force && !awDirty()){ if(!awSentKeep(AWE.mon)) awDraftDel(AWE.mon); AWE.savedAt = ''; awSavedRender(); return; }   // 보낸 모양은 DB 기록 알림까지 둔다
  const v = awDraftPut(AWE.mon, awCur());
  AWE.savedAt = v ? v.savedAt : '';
  awSavedRender();
}
function awSavedRender(){ const s = $('#awSaved'); if(!s) return; const t = atHHMM(AWE.savedAt); s.textContent = (AWE.savedAt && t) ? '이 PC에 임시 저장됨 ' + t : ''; }

/* ── 보내기(§13.3): 회사 주간 폼을 채워 임시저장까지 한다(netcusWeekSubmit, 2026-11-06). 제출은 사용자가 인트라넷에서 한다 ── */
//  줄 앞 공백은 &nbsp; 로(일간과 같은 규칙). 과제투입시간은 줄 앞 공백이 없다. 회의내용(resultwork)은 결정 13 에서 더한 칸이다.
//  과제별 입력이면 미처리사항(notendwork)을 함께 싣는다(W11). 자유 입력은 싣지 않는다(호스트가 인트라넷과 DB 의 미처리사항을 건드리지 않는다).
function awBuildSubmit(){
  const s = awCur(), c = awCompose(s), h = awHoursOf(s);
  const fields = { sdate: AWE.mon, edate: calReportPeriod(AWE.mon).sat, subject: s.subj.trim() || calWeekTitle(AWE.mon), content: c.content,
                   endwork: reportEditedBodyOut(c.endwork, '&nbsp;'), planwork: reportEditedBodyOut(c.planwork, '&nbsp;'), resultwork: reportEditedBodyOut(c.resultwork, '&nbsp;') };
  //  과제별 미처리사항은 글이 있을 때만 싣는다. 비었으면 싣지 않아 인트라넷 칸과 DB 값을 건드리지 않는다(0.30.0 검토 P2-2: 인트라넷에서 손으로 쓴 미처리사항을 빈 글로 덮던 것)
  if(typeof c.notendwork === 'string' && c.notendwork.trim()) fields.notendwork = reportEditedBodyOut(c.notendwork, '&nbsp;');
  //  hours = 보고 기록용 과제투입시간 구조(결정 14). 회사 폼에는 쓰지 않고(폼은 content 글) cal_report_weekly_hours 에만 남는다.
  return { __tc: 'netcus-report', v: 1, kind: 'weekly', fields, hours: awHoursPayload(h.hrs, h.hours, awProjects()) };
}
//  막는 것(§14.3): 과제투입시간에 과제가 하나도 없음. 막으면 [+ 과제 추가]로 옮긴다.
//    과제별은 시간이나 글이 있는 과제가 하나도 없음(조립에 드는 과제가 없음). 막으면 그 목록의 [+ 과제 추가]로 옮긴다.
function awSubmitBlocked(){
  const blk = AWE.form === 'blk';
  if(!awProblems(awHoursOf(awCur())).noHours) return false;
  awMsg(blk ? '보내지 않았습니다. 시간이나 글이 있는 과제가 없습니다.' : '보내지 않았습니다. 과제투입시간에 과제가 없습니다.', 'err');
  const a = document.querySelector(blk ? '#awPa [data-awadd="blk"]' : '#awEd [data-awadd="hours"]'); if(a) try{ a.focus(); }catch(_){}
  return true;
}
function awSubmit(){
  if(!AWE.p || AWE.sending || AWE.busy) return;
  if(awSubmitBlocked()) return;
  const payload = awBuildSubmit();
  awDraftFlushNow(true);
  if(!Platform.caps.reportAuto){
    //  브라우저는 회사 폼을 채울 수 없다(결정 11). 잠그지 않고 임시 저장도 그대로 둔다.
    Platform.report.submitWeekly(payload);
    awMsg('브라우저에서는 회사 폼을 채울 수 없습니다.', 'err');
    return;
  }
  AWE.sending = true; AWE.armed = true;
  awSetBusy(true); awMsg('보고하는 중…', 'busy');
  clearTimeout(AWE.wd);
  AWE.wd = setTimeout(() => {
    if(!AWE.armed) return;
    AWE.armed = false; AWE.sending = false; awSetBusy(false);
    awMsg(AT_FAIL_MSG, 'err');
    const m = $('#awMsg'); if(m) m.title = '보고 결과를 받지 못했습니다. 회사 사이트에서 확인한 뒤 다시 시도해 주세요.';
  }, AT_SEND_WATCHDOG_MS);
  Platform.report.submitWeekly(payload);
}
function awOnNetcusProgress(msg){ if(!AWE.armed) return false; awMsg(String(msg || ''), 'busy'); return true; }
//  호스트 회신(두 창 모두에 온다): 이 화면이 보낸 것일 때만 받는다(armed).
//    성공 = 회사 주간보고에 임시저장하고 되읽어 확인했다(호스트가 확인용 창을 닫는다, 2026-11-06). 보낸 상태가 새 처음 상태가 되고, 임시 저장은 보고 기록이 DB 에 저장됐다는 알림(__reportWeeklySaved)이 오면 지운다.
//    폼 채우기 회신만 보고 지우면 기록 저장이 끝내 실패했을 때 글이 어디에도 남지 않는다.
function awOnNetcusResult(ok, msg, extra){
  if(!AWE.armed) return false;
  AWE.armed = false; AWE.sending = false; clearTimeout(AWE.wd);
  if(ok === true){
    const s = awCur();
    __awSentSig.set(AWE.mon, { sig: awSig(s), s: Object.assign({}, s, { hrs: s.hrs.slice(), hours: Object.assign({}, s.hours), blk: awBlkCopy(s.blk) }) });
    AWE.base = s;
    AWL.from = ''; AWL.to = '';   // 보내기 전에 읽은 목록 캐시는 이 주가 옛 기록(또는 없음)이다. 다음에 열 때 다시 읽는다
    awSetBusy(false);
    awOnEdit(false);
    awMsg(String(msg || '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.'), 'ok');
    return true;
  }
  awSetBusy(false);
  if(!ok && extra && extra.kind === 'gate') vgFromReply(extra);
  awMsg(AT_FAIL_MSG, 'err');
  const m = $('#awMsg'); if(m && msg && String(msg) !== AT_FAIL_MSG) m.title = String(msg);
  return true;
}
//  호스트: 주간 보고 기록이 DB 에 저장됐다(SaveWeeklyAsync 성공 뒤, 두 창 모두에 온다).
//    보낸 모양 그대로인 그 주 임시 저장을 지우고(보낸 뒤 고친 것은 남긴다), 목록이 보이면 다시 읽어 완료로 바꾼다.
window.__reportWeeklySaved = function(o){
  if(PEER || !o || typeof o !== 'object') return;
  const mon = String(o.periodStart || '');
  if(!awIsMon(mon)) return;
  //  임시 저장은 주 고르기로 정한 제목만 남긴다(awDraftNorm). 비교는 awEdOpen 처럼 보낸 제목을 채워서 한다(안 채우면 늘 달라 지우지 못했다)
  const sent = __awSentSig.get(mon), sig = sent ? sent.sig : '', d0 = awDraftGet(mon), dr = d0 && sent ? Object.assign({}, d0, { subj: d0.picked || sent.s.subj }) : d0;
  if(sig && dr && awSig(dr) === sig) awDraftDel(mon);
  if(sig) __awSentSig.delete(mon);
  if(AWE.p && AWE.mon === mon){
    if(sent) AWE.base = sent.s;   // DB 에 남은 것은 보낸 모양이다(알림 전에 다시 열어 처음 상태가 옛 기록이어도)
    const c = awCompose(AWE.base || awCur());
    const b = AWE.base || awCur(), bh = awHoursOf(b);
    //  미처리사항: 과제별로 보냈으면 그 글, 자유 입력이면 DB 가 있던 값을 지킨다(COALESCE)
    const nw = typeof c.notendwork === 'string' ? c.notendwork : (AWE.p.saved ? AWE.p.saved.notendwork : null);
    AWE.p.saved = { periodStart: mon, periodEnd: calReportPeriod(mon).sat, subject: b.subj, content: c.content, endwork: c.endwork, plan: c.planwork, meeting: c.resultwork, composedAt: new Date().toISOString(),
                    notendwork: nw == null ? null : nw, hours: awHoursPayload(bh.hrs, bh.hours, awProjects()) };
    if(!awDirty()){ AWE.savedAt = ''; awSavedRender(); }
    awSentRender();
  }
  AWL.from = ''; AWL.to = '';   // 캐시를 버린다(다음에 열 때 그 주 기록을 다시 읽는다)
  if((ATTENDWIN && ATW.view === 'wlist') || (!ATTENDWIN && atOn() && ATT.screen === 'month' && ATT.kind === 'week')) awListLoad();
};

/* ── 글 지키기, 닫기, 화면 전환 ── */
//  [목록]: 임시 저장을 쓰고 묻지 않고 목록으로 돌아간다(근태 창은 창 안의 목록, 브라우저는 근태 탭의 목록).
function awToList(){
  if(!AWE.p || AWE.sending) return;
  awDraftFlushNow();
  awGoList();
}
function awGoList(){
  const mon = AWE.mon, subj = AWE.subj;
  awCloseEditor();
  //  근태 창의 목록은 쓰던 주의 달로(제목이 토요일이 든 달 기준이면 그 달). 메인 창과 브라우저는 보고 있던 달 그대로
  if(ATTENDWIN){ if(mon) ATT.anchor = awWeekAnchor(mon, subj); atwShow('wlist'); atwTitleSync(); }
  else { ATT.screen = 'month'; ATT.kind = 'week'; atSyncScreen(); }
  awListLoad();
}
//  [닫기]: 근태 창은 창을 닫고, 브라우저는 목록으로 돌아간다.
function awRequestClose(){
  if(AWE.sending) return;
  if(ATTENDWIN){ if(atWinCloseCheck() === 'close') atWinCloseNow(); return; }
  awToList();
}
//  Esc: 주 고르기 달력, 과제 추가 메뉴 차례로 닫고, 그 밖이면 닫기 단추와 같다(근태 창 목록이면 창 닫기).
function awEscape(){
  if(!awShown()) return false;
  if(AWE.im.menu){ awImSrcOpen(false); const g = $('#awImSrc'); if(g) try{ g.focus({ preventScroll: true }); }catch(_){} return true; }
  { const ae = document.activeElement; if(ae && ae.classList && ae.classList.contains('aw-hd-i')) return true; }   // 머리 글 칸은 제 Esc(들어올 때 값으로 되돌림)가 먼저다
  { const W = awWpOpen(); if(W){ awWpClose(W); return true; } }
  if(AWE.add){ const k = AWE.add; awAddOpen(''); const b = document.querySelector('#awEd [data-awadd="' + k + '"]'); if(b) try{ b.focus(); }catch(_){} return true; }
  if(ATTENDWIN && ATW.view === 'wlist'){ if(atWinCloseCheck() === 'close') atWinCloseNow(); return true; }
  awRequestClose();
  return true;
}
function awCloseEditor(){
  clearTimeout(AWE.timer); AWE.timer = null;
  AWE.p = null; AWE.mon = ''; AWE.base = null; AWE.prog = ''; AWE.plan = ''; AWE.hrs = []; AWE.hours = {}; AWE.meet = ''; AWE.gen++;
  AWE.blk = null; AWE.cur = ''; AWE.view = 'task'; AWE.im.cache = new Map(); AWE.im.pend = new Map(); AWE.im.html = '';
  AWE.cal.open = false; AWE.im.cal.open = false; awAddOpen(''); awImSrcOpen(false); AWE.im.dcache = new Map();
  waReset();   // 작성 보조
}
//  근태 창의 화면 바꾸기(일간 보고, 주간 목록, 주간 편집). 한 창에 하나만 보인다.
//    일간과 주간 사이를 오가면(탭, 메인 창이 넣은 대상) 떠나는 화면은 편집 상태를 그대로 두고 감추기만 한다(docs/ATTEND-TABS.md R1, atwLeave).
function atwShow(view){
  if(!ATTENDWIN) return;
  const next = view === 'wlist' || view === 'wedit' ? view : 'day';
  if((ATW.view === 'day') !== (next === 'day')) atwLeave(ATW.view);
  ATW.view = next;
  atwSync();
}
function atwSync(){
  waReset();
  const tog = (id, show) => { const e = document.getElementById(id); if(e) e.classList.toggle('hidden', !show); };
  tog('atEd', ATW.view === 'day'); tog('awList', ATW.view === 'wlist'); tog('awEd', ATW.view === 'wedit');
  //  주간 탭의 마지막 화면(R5). 기다리던 탭이 섰으면 기다림을 끝낸다(R4)
  if(ATW.view !== 'day') ATW.wk = ATW.view;
  if(ATW.pend && (ATW.pend.kind === 'day') === (ATW.view === 'day')) ATW.pend = null;
  atwTabsSync();
}
//  탭 줄의 눌림(.on, aria-selected)과 Tab 키로 들어갈 탭(고른 탭만 tabindex 0). 주간 탭이 가리키는 화면은 지금 주간 화면
function atwTabsSync(){
  const day = ATW.view === 'day';
  document.querySelectorAll('#atwTabs [data-atwtab]').forEach(b => {
    const on = (b.dataset.atwtab === 'day') === day;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    if(b.dataset.atwtab === 'week') b.setAttribute('aria-controls', ATW.wk === 'wlist' ? 'awList' : 'awEd');
  });
}
//  창 제목(R3): 일간 '근태 보고 <날짜>', 주간 편집 '주간보고 <제목 (기간)>', 주간 목록 '주간보고'. 지금 보이는 화면 기준이다
function atwTitleSync(){
  if(!ATTENDWIN || document.documentElement.classList.contains('at-idle')) return;
  if(ATW.view === 'day') document.title = ATE.p ? '근태 보고 ' + atDateLabel(ATE.date) : '근태 보고';
  else document.title = (ATW.view === 'wedit' && AWE.p) ? '주간보고 ' + awTitleText() : '주간보고';
}
//  떠나는 화면(R2): 초점 칸(그 화면 안에 있을 때만)과 스크롤을 기억하고, 쓰던 글을 임시 저장에 쓰고, 열린 작은 창을 닫는다. 묻는 창은 없다
function atwLeave(v){
  const box = document.getElementById(v === 'day' ? 'atEd' : v === 'wlist' ? 'awList' : 'awEd');
  const sc = v === 'day' ? document.getElementById('atList') : v === 'wedit' ? document.getElementById('awScroll') : null;
  const ae = document.activeElement;
  ATW.mem[v] = { el: (box && ae && ae !== document.body && box.contains(ae)) ? ae : null, top: sc ? sc.scrollTop : 0 };
  if(v === 'day'){
    if(ATE.p) atDraftFlushNow();
    atAddOpen(false);   // 과제 추가 메뉴
  } else {
    if(AWE.p) awDraftFlushNow();
    awAddOpen(''); awImSrcOpen(false);   // 과제 추가 메뉴, 가져오기 출처 메뉴
    for(const k of AW_WP_KEYS){ const W = awWp(k); if(W.st.open) awWpToggle(W, false); }   // 주 고르기 달력(초점은 옮기지 않는다)
  }
  tipHide();   // 작성 보조 창은 atwSync 의 waReset 이 닫는다
}
//  살아 있는 화면으로 돌아온다(R3): 스크롤, 글 칸 높이, 떠날 때의 초점 칸(아직 있고 보이면), 창 제목. 그리고 새로 읽기를 한 번 청한다
//    (일간은 과제 목록과 패널, 주간 편집은 과제 목록, 주간 목록은 목록까지 다시 읽는다. R5).
function atwEnter(v){
  atwShow(v);
  const m = ATW.mem[v];
  if(v === 'day'){ atGrowAll(); const sc = document.getElementById('atList'); if(sc && m) sc.scrollTop = m.top; }
  else if(v === 'wedit'){
    if(ATW.wkStale && AWE.p){ awRender(); if(AWE.add) awAddRender(); }   // 숨어 있는 동안 받은 과제 목록(awFromRefresh)
    ATW.wkStale = false;
    document.querySelectorAll('#awEd textarea.aw-free').forEach(atGrow); const sc = document.getElementById('awScroll'); if(sc && m) sc.scrollTop = m.top; }
  if(m && m.el && m.el.isConnected && waVis(m.el) && !m.el.disabled) try{ m.el.focus({ preventScroll: true }); }catch(_){}
  ATW.mem[v] = null;
  atwTitleSync();
  atWinRefresh();
}
//  탭 누름(kind = 'day' | 'week', R1~R6). 보내는 중이면 알리고 그대로, 불러오는 중이면 아무것도 하지 않는다.
//    처음 여는 탭(R4): 일간은 메인 창에 오늘을 청하고(payload 가 오면 __attendWinOpen 이 바꾼다), 주간은 이번 주 편집(목록의 [작성]과 같다).
//    화면은 준비가 된 뒤에 바뀐다. 기다리는 동안 다시 눌러도 한 번만 청하고, ATW_PEND_MS 가 지나면 다시 누를 수 있다.
function atwTab(kind){
  if(!ATTENDWIN || !ATW.ready || document.documentElement.classList.contains('at-idle')) return;   // 첫 대상 전에는 신원을 몰라 열지 않는다
  const wk = kind === 'week';
  if(wk === (ATW.view !== 'day')) return;   // 이미 그 탭
  if(ATE.sending || AWE.sending){ toast('보고하는 중입니다. 끝난 뒤에 바꾸세요', 'warn'); return; }
  if(ATE.asking) return;   // 근무시간 확인 창을 띄운 중(보내기 직전)
  //  불러오는 중은 떠나는 화면만 본다(들어갈 화면이 바쁜 것은 막지 않는다. 숨은 주간이 자동 가져오기 중이어도 들어간다)
  if(wk ? !!ATE.navPending : (AWE.nav || AWE.busy)) return;
  if(ATW.pend && Date.now() - ATW.pend.t < ATW_PEND_MS) return;
  if(wk){
    if(ATW.wk === 'wlist' || (ATW.wk === 'wedit' && AWE.p)){ atwEnter(ATW.wk); return; }
    ATW.pend = { kind: 'week', t: Date.now() };
    awNewWeek();
    return;
  }
  if(ATE.p){ atwEnter('day'); return; }
  ATW.pend = { kind: 'day', t: Date.now() };
  hpost({ cmd: 'attendNav', date: todayYmd(), refresh: false });
}
//  탭 줄 키보드(R10): ← → 는 옆 탭으로 초점만 옮기고, 고르기는 Enter, Space(단추의 click). 전역 단축키로 새지 않게 여기서 멈춘다
function atwTabsKey(ev){
  if(ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight' && ev.key !== 'Home' && ev.key !== 'End') return;
  const tabs = Array.from(document.querySelectorAll('#atwTabs [data-atwtab]')), i = tabs.indexOf(document.activeElement);
  if(i < 0) return;
  ev.preventDefault(); ev.stopPropagation();
  const n = tabs.length, j = ev.key === 'Home' ? 0 : ev.key === 'End' ? n - 1 : ev.key === 'ArrowRight' ? (i + 1) % n : (i + n - 1) % n;
  try{ tabs[j].focus(); }catch(_){}
}
//  근태 창이 주간 payload 를 받았다(R7). 일간 상태는 비우지 않는다. 일간을 보내는 중이면 알리고 받지 않는다.
//    아니면 주간 탭으로 바꿔 그 주를 연다(떠나는 일간의 임시 저장은 atwShow 의 atwLeave 가 쓴다).
function awWinOpen(o){
  if(ATW.view === 'day' && ATE.p && ATE.sending){ toast('근태 보고를 보내는 중입니다. 끝난 뒤에 주간보고를 여세요', 'warn'); return; }
  ATW.pend = null; ATW.seq++;   // 읽는 중인 주(awGoWeek)는 이 대상을 덮지 않는다
  atwShow('wedit');
  awEdOpen(o);
  atwTitleSync();
}
//  주간 화면에서 일간과 같은 새로고침(attendNav refresh)을 청한다. 메인 창이 만든 일간 payload 의 과제 목록과 신원만 받는다(awFromRefresh).
function awWinRefresh(){
  if(!ATTENDWIN || AWE.sending) return;
  hpost({ cmd: 'attendNav', date: AWE.mon || todayYmd(), refresh: true });
  if(ATW.view === 'wlist') awListLoad();
}
function awFromRefresh(o){
  const p = atNormPayload(o); if(!p) return;
  const sig = x => JSON.stringify(x || []), changed = sig(AWE.p ? AWE.p.projects : ATW.ctx.projects) !== sig(p.projects) || sig(ATW.ctx.allProjects) !== sig(p.allProjects);
  ATW.ctx = { me: p.me || ATW.ctx.me, projects: p.projects, allProjects: p.allProjects };
  if(!AWE.p) return;
  AWE.p.projects = p.projects; if(p.me) AWE.p.me = p.me;
  //  근태 창에서 주간 편집이 숨어 있으면 그리지 않는다(다시 그리면 떠날 때 기억한 초점 칸이 사라진다). 과제 목록이 바뀌었을 때만 표시해 두고 들어올 때 그린다(atwEnter)
  if(ATTENDWIN && ATW.view !== 'wedit'){ if(changed) ATW.wkStale = true; return; }
  awRender(); if(AWE.add) awAddRender();
}

/* ── 배선(atInit 이 부른다) ── */
function awInit(){
  const ed = document.getElementById('awEd');
  { const b = document.getElementById('awBack'); if(b && !b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', ICON.prev); }
  for(const id of ['atGear', 'awGear']){ const g = document.getElementById(id); if(g && !g.querySelector('svg')) g.innerHTML = ICON.settings; }   // 근태 보고 설정 톱니(일간, 주간)
  { const g = document.getElementById('atGear'); if(g) g.addEventListener('click', () => { if(!g.disabled) atsShow('daily'); }); }
  atsInit();
  if(ed){
    const on = (id, ev, fn) => { const e = document.getElementById(id); if(e) e.addEventListener(ev, fn); };
    ed.addEventListener('input', ev => {
      const t = ev.target, d = t.dataset || {};
      if(d.wh != null){ awHoursInput(t); return; }
      //  과제별(W3): 고른 과제의 세 칸, 시간 칸, 회의내용
      if(d.awf){ const k = awBlkTask(AWE.cur); if(k && AW_BLK_FIELDS.includes(d.awf)){ k[d.awf] = t.value; awOnEdit(); if(AWE.add === 'blk') awAddRender(); } return; }
      if(d.awbh != null){ awBlkHoursInput(t); return; }
      if(d.awhd){ awHeadSet(t.value); return; }
      if(d.awmeet){ AWE.meet = t.value; awOnEdit(); return; }
      if(t.id === 'awProg'){ AWE.prog = t.value; atGrow(t); awOnEdit(); return; }
      if(t.id === 'awPlan'){ AWE.plan = t.value; atGrow(t); awOnEdit(); return; }
      if(t.id === 'awMeet'){ AWE.meet = t.value; atGrow(t); awOnEdit(); return; }
      if(t.id === 'awAddQ') awAddRender();
    });
    ed.addEventListener('focusout', ev => { const t = ev.target; if(t.dataset && t.dataset.wh != null) awHoursBlur(t); if(t.dataset && t.dataset.awbh != null) awBlkHoursBlur(t); if(t.dataset && t.dataset.awhd){ awHeadSet(t.value); t.value = t.value.replace(/\s+$/, ''); } });
    //  머리 글 칸(F21): 들어올 때의 값(Esc 가 되돌릴 값)을 잡고, 비워도 칸이 닫히지 않게 그 과제를 연 칸으로 둔다
    ed.addEventListener('focusin', ev => { const t = ev.target; if(t.dataset && t.dataset.awhd){ t.dataset.v0 = t.value; const k = awBlkTask(AWE.cur); if(k) AWE.hdOpen = awHeadKey(k); } });
    ed.addEventListener('wheel', ev => { const t = ev.target; if(t && t.dataset && (t.dataset.wh != null || t.dataset.awbh != null) && t === document.activeElement) ev.preventDefault(); }, { passive: false });
    ed.addEventListener('keydown', ev => {
      const t = ev.target;
      if(t.dataset && t.dataset.awhd){ awHeadKeyDown(ev, t); return; }   // 머리 글 칸(F21): Enter 저장하고 머묾, Esc 되돌림
      //  가져오기 출처(F12): Enter, Space 는 여기서 연다(기본 동작에 맡기면 초점이 옮겨 간 메뉴 줄이 같은 키를 또 받는다). ↑ ↓ 도 연다
      if(t.id === 'awImSrc' && !ev.isComposing){
        if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); if(!t.disabled) awImSrcOpen(!AWE.im.menu); return; }
        if((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && !AWE.im.menu){ ev.preventDefault(); awImSrcOpen(true); return; }
      }
      if(t.closest && t.closest('#awImSrcMenu')){ awMenuKey(ev, awImSrcItems(), () => awImSrcOpen(false)); return; }
      if(t.id === 'awAddQ' && ev.key === 'Enter'){   // 일간과 같다: 검색 칸 Enter 는 넣기만, 이미 있으면 그 줄로 초점(0.31.0 QA C P1-1)
        if(ev.isComposing || ev.keyCode === 229) return;
        ev.preventDefault(); const it = document.querySelector('#awAddList [data-awaddname]'); if(!it) return;
        const nm = it.dataset.awaddname, has = AWE.add === 'blk' ? !!(AWE.blk && awBlkTask(nm)) : AWE.hrs.includes(nm);
        if(has){ try{ it.focus({ preventScroll: true }); }catch(_){} return; }
        awAddPick(nm); return; }
      const r = t.closest && t.closest('tr[data-awpick]');
      if(r && (ev.key === 'Enter' || ev.key === ' ')){ ev.preventDefault(); awWpPick(awWpOf(r), r.dataset.awpick, r.dataset.awttl); }
    });
    ed.addEventListener('click', ev => {
      const T = ev.target, c = s => T.closest && T.closest(s);
      let b;
      if((b = c('button.at-bx[data-whx]')) && !b.disabled){ awHoursRemove(Number(b.dataset.whx)); return; }
      if((b = c('[data-awadd]')) && !b.disabled){ awAddOpen(AWE.add === b.dataset.awadd ? '' : b.dataset.awadd); return; }
      if((b = c('[data-awaddname]')) && !b.disabled){ awAddPick(b.dataset.awaddname); return; }
      if(c('#awAddAll')){ awAddAll(true); return; }
      if(c('#awAddNone')){ awAddAll(false); return; }
      if(c('#awAddDone')){ awAddOpen(''); const a = document.querySelector('#awEd [data-awadd="hours"]'); if(a) try{ a.focus({ preventScroll: true }); }catch(_){} return; }
      //  주 고르기 달력(맨 위, 가져오기 공용)
      if((b = c('.aw-wcal [data-popx]'))){ const W = awWpOf(b); if(W) awWpClose(W); return; }   // 닫기 ×
      if((b = c('[data-awcm]'))){ const W = awWpOf(b); if(W) awWpMove(W, Number(b.dataset.awcm)); return; }
      if((b = c('tr[data-awpick]'))){ if(!c('td.off')) awWpPick(awWpOf(b), b.dataset.awpick, b.dataset.awttl); return; }
      if((b = c('[data-awtab]')) && !b.disabled){ awPTabSet(b.dataset.awtab, true); return; }
      //  근태 보고 설정(docs/ATTEND-SETTINGS.md, 입력 방식 W2 는 그 창의 주간 항목)
      if((b = c('#awGear')) && !b.disabled){ atsShow('weekly'); return; }
      //  과제별(W3~W5)
      if((b = c('button.at-pin[data-pin]')) && !b.disabled){ awPinToggle(b.dataset.pin); return; }
      if((b = c('#awPaRows [data-awpick]')) && !b.disabled){ awBlkPick(b.dataset.awpick); return; }
      if((b = c('#awPaMeet')) && !b.disabled){ awBlkPick(''); return; }
      if((b = c('[data-awhead]')) && !b.disabled){ awHeadOpen(); return; }
      if((b = c('[data-awhdx]')) && !b.disabled){ awHeadClear(); return; }
      if((b = c('[data-awbx]')) && !b.disabled){ awBlkRemove(); return; }
      if((b = c('[data-awclr]')) && !b.disabled){ awBlkClear(b.dataset.awclr); return; }
      //  가져오기 폼(W7)
      if((b = c('#awImSrc')) && !b.disabled){ awImSrcOpen(!AWE.im.menu); return; }
      if((b = c('#awImSrcMenu [data-awimsrc]'))){ awImSrcSet(b.dataset.awimsrc); const g = $('#awImSrc'); if(g) try{ g.focus({ preventScroll: true }); }catch(_){} return; }
      if((b = c('#awImPrev')) && !b.disabled){ awImStep(-1); return; }
      if((b = c('#awImNext')) && !b.disabled){ awImStep(1); return; }
      if((b = c('#awImWkBtn')) && !b.disabled){ const W = awWp('imp'); awWpToggle(W, !W.st.open); return; }
      if((b = c('#awImAll')) && !b.disabled){ awImAll(); return; }
    });
    on('awImSrcMenu', 'mousedown', ev => { if(!(ev.target.closest && ev.target.closest('[data-awimsrc]'))) ev.preventDefault(); });
    //  (#awPaRows 스크롤 때 체크 목록을 따라 붙이던 것은 없앴다. 열린 자리에 그대로 둔다, docs/POPUP-PLACEMENT.md)
    on('awAddNew', 'click', awCatNew);
    on('awWeekBtn', 'click', () => awCalToggle(!AWE.cal.open));
    on('awPrev', 'click', () => awNav(-1));
    on('awNext', 'click', () => awNav(1));
    on('awBack', 'click', awToList);
    on('awClose', 'click', awRequestClose);
    on('awReset', 'click', awReset);
    on('awSend', 'click', awSubmit);
    on('awIntra', 'click', awIntraClick);
    //  달력, 과제 추가 메뉴, 가져오기 출처 메뉴는 바깥을 누르면 닫는다
    document.addEventListener('mousedown', ev => {
      const c = s => ev.target.closest && ev.target.closest(s);
      { const W = awWpOpen(); if(W && !c('.aw-wpick[data-wp="' + W.key + '"]')) awWpToggle(W, false); }
      if(AWE.add && !c('#awAddMenu') && !c('[data-awadd]')) awAddOpen('');
      if(AWE.im.menu && !c('.aw-ims-w')) awImSrcOpen(false);
    });
    window.addEventListener('resize', () => { if(awShown()){ document.querySelectorAll('#awEd textarea.aw-free').forEach(atGrow); awAddPlace(); awWpPlace(awWp('imp')); awImSrcPlace(); } });
  }
  const list = document.getElementById('awList');
  if(list){
    awListBind(list);   // 카드, 키보드, 그 외 펼치기, 근태 창의 ‹ 오늘 ›
    list.addEventListener('click', ev => {
      const T = ev.target, c = s => T.closest && T.closest(s);
      let b;
      if((b = c('[data-atkind]'))){ if(typeof atKindSet === 'function') atKindSet(b.dataset.atkind); return; }   // 근태 탭(메인 창) 몫, 근태 창 목록에는 없다(H-C2)
      if((b = c('[data-awact="new"]')) && !b.disabled){ awNewWeek(); return; }
    });
  }
  window.addEventListener('pagehide', () => { try{ awDraftFlushNow(); }catch(_){} });
}

/* ===== 작성 보조: 근태 본문 수준과 문단 모양(docs/WRITING-ASSIST.md, 이슈 #19, 시안 writing-assist-v3 2026-11-05 사용자 확정) =====
 *  근태 일간 보고의 자유 메모와 과제 블록 글, 주간 보고의 진행사항, 차주계획, 회의내용을 한글 개요 수준처럼 쓴다(본문과 1~7수준).
 *  글은 그대로 평문(빈칸과 머리기호 글자)이다. 수준은 그때그때 읽는다(머리기호 먼저, 같은 기호면 가장 가까운 들여쓰기).
 *  ★ 모든 고침은 textarea 를 거친다(execCommand insertText, 안 되면 setRangeText 와 input). 그래야 근태 입력 처리(ATE, AWE, 임시 저장, 미리보기)가 그대로 따라온다.
 *    편집 화면을 다시 그리지 않는다. 표(문단 모양)를 바꾸면 지금 보이는 보고의 본문만 새 표대로 다시 쓴다. 열기와 초점만으로는 글을 고치지 않는다. */
/* ----- wa-core 시작: 순수 글 변환(DOM 없음). tests/writing-assist.test.mjs 가 이 구역만 떼어 돌린다 ----- */
const WA = (function(){
  'use strict';
  function lineStartAt(v, i){ return v.lastIndexOf('\n', i - 1) + 1; }
  function leadWs(s){ const m = /^[ \t　 ]*/.exec(s); return m ? m[0] : ''; }
  //  앞 공백의 칸 수(탭과 전각 공백은 두 칸)
  function wsWidth(ws){ let w = 0; for(const ch of ws) w += (ch === '\t' || ch === '　') ? 2 : 1; return w; }
  //  붙여 넣는 글: 줄 앞 탭과 전각 공백은 빈칸 둘, 줄 바꿈 없는 공백은 빈칸 하나로
  function normPaste(t){
    return String(t).replace(/\r\n?/g, '\n').split('\n').map(l => {
      const w = leadWs(l);
      return w.replace(/[\t　]/g, '  ').replace(/ /g, ' ') + l.slice(w.length);
    }).join('\n');
  }

  // ---------- 수준 표 ----------
  //  표 한 줄 = { mk: 기호 또는 번호 형식, indent: 앞 칸 수 }. 1수준부터 7수준까지 일곱 줄.
  const KO = '가나다라마바사아자차카타파하';
  //  번호 형식 = [앞 글자, 차례 종류, 뒤 글자]. 옛 보고서 머리기호 목록(#rptMarker, v6 결정 22 로 없앰)과 같은 형식들
  const SEQ = { ko: KO, jm: 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ', A: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', a: 'abcdefghijklmnopqrstuvwxyz', c: '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳' };
  const FMT = {
    '1.': ['', 'n', '.'], '1)': ['', 'n', ')'], '(1)': ['(', 'n', ')'],
    '가.': ['', 'ko', '.'], '가)': ['', 'ko', ')'], '(가)': ['(', 'ko', ')'],
    'ㄱ.': ['', 'jm', '.'], 'ㄱ)': ['', 'jm', ')'],
    'A.': ['', 'A', '.'], 'a.': ['', 'a', '.'], '①': ['', 'c', '']
  };
  const NUMS = Object.keys(FMT);
  //  줄의 판정은 셋: 본문(0), 수준(1~7, 표와 꼭 맞는 줄), 표와 다른 줄(OTHER, 들여 쓴 줄에 기호가 있으나 표와 안 맞음. 수준 칸은 빈칸)
  const OTHER = -1;
  const isNum = f => Object.prototype.hasOwnProperty.call(FMT, f);
  const SYM_DEF = ['-', '*', '·', '•', '□', '■', '○', '●', '◦', '▪', '◆', '◇', '※'];
  const LEVELS = 7, IND_MAX = 28;   // 수준 수는 7로 고정(더하고 빼는 화면 없음), 들여쓰기는 0~28칸(4칸 단위로 7수준 = 28, 2026-11-10 피드백)
  const PRESETS = {
    sym:    ['-', '*', '-', '*', '-', '*', '-'],
    report: ['□', '○', '-', '·', '*', '▪', '◦'],
    num:    ['1.', '가.', '1)', '가)', '(1)', '(가)', '①']
  };
  function preset(k){ return PRESETS[k].map((mk, i) => ({ mk, indent: i * 2 })); }
  //  표 규칙은 하나뿐: 머리기호(같은 기호, 같은 번호 형식)가 같은 두 수준은 들여쓰기가 같을 수 없다. 수준 사이 순서는 자유
  //  i 수준(0부터)이 고를 수 없는 들여쓰기 = 같은 머리기호를 쓰는 다른 수준의 들여쓰기
  function indentBlocked(T, i, mk){
    const m = mk == null ? T[i].mk : mk, out = [];
    T.forEach((r, j) => { if(j !== i && r.mk === m && out.indexOf(r.indent) < 0) out.push(r.indent); });
    return out.sort((a, b) => a - b);
  }
  //  규칙을 어긴 수준 짝 [i, j](i < j)
  function conflicts(T){
    const out = [];
    for(let i = 0; i < T.length; i++) for(let j = i + 1; j < T.length; j++)
      if(T[i].mk === T[j].mk && T[i].indent === T[j].indent) out.push([i, j]);
    return out;
  }
  //  want 에서 가장 가까운 빈 들여쓰기(같으면 깊은 쪽 먼저, 0~IND_MAX칸). 하나도 없으면 null
  function freeIndent(T, i, want, mk){
    const bad = indentBlocked(T, i, mk);
    for(let d = 0; d <= IND_MAX; d++){
      if(want + d <= IND_MAX && bad.indexOf(want + d) < 0) return want + d;
      if(d > 0 && want - d >= 0 && bad.indexOf(want - d) < 0) return want - d;
    }
    return null;
  }
  //  i 수준 머리기호를 mk 로 바꾼 새 표. 같은 기호의 다른 수준과 들여쓰기가 겹치면 이 수준 들여쓰기를 가장 가까운 빈 값으로 옮긴다
  function setMarker(T, i, mk){
    const nt = T.map(r => ({ mk: r.mk, indent: r.indent }));
    nt[i].mk = mk;
    if(indentBlocked(nt, i).indexOf(nt[i].indent) >= 0){ const f = freeIndent(nt, i, nt[i].indent); if(f != null) nt[i].indent = f; }
    return nt;
  }
  //  저장해 둔 표를 7수준 표로 맞춘다. 예전 5수준 표는 그대로 두고 6, 7수준에 기본값을 붙인다
  //  (기본값이 규칙에 걸리면 바로 윗수준 +2칸 이상에서 가장 작은 빈 값, IND_MAX칸까지). 읽을 수 없는 표면 null
  function fitTable(t){
    if(!Array.isArray(t) || t.length < 1 || t.length > LEVELS) return null;
    if(!t.every(r => r && typeof r.mk === 'string' && r.mk.trim() && r.mk.length <= 3
      && Number.isInteger(r.indent) && r.indent >= 0 && r.indent <= IND_MAX)) return null;
    const nt = t.map(r => ({ mk: r.mk, indent: r.indent })), def = preset('sym');
    //  저장된 줄끼리 겹치면(손으로 고친 값 등) 뒤 수준을 옮긴다
    for(let i = 1; i < nt.length; i++) if(indentBlocked(nt.slice(0, i + 1), i).indexOf(nt[i].indent) >= 0){ const f = freeIndent(nt.slice(0, i + 1), i, nt[i].indent); if(f == null) return null; nt[i].indent = f; }
    for(let i = nt.length; i < LEVELS; i++){
      const row = { mk: def[i].mk, indent: def[i].indent }, part = nt.concat([row]);
      if(indentBlocked(part, i).indexOf(row.indent) >= 0){
        const bad = indentBlocked(part, i);
        const from = Math.min(IND_MAX, nt[i - 1].indent + 2);
        let v = null;
        for(let x = from; x <= IND_MAX; x++) if(bad.indexOf(x) < 0){ v = x; break; }
        row.indent = v != null ? v : freeIndent(part, i, from);   // IND_MAX칸까지 다 찼으면 그 아래에서 가장 가까운 빈 값
        if(row.indent == null) return null;
      }
      nt.push(row);
    }
    return nt;
  }
  function sameTable(a, b){ return a.length === b.length && a.every((r, i) => r.mk === b[i].mk && r.indent === b[i].indent); }
  function markerText(f, n){
    const d = FMT[f]; if(!d) return f;
    const s = SEQ[d[1]];
    return d[0] + (s ? s[(n - 1) % s.length] : String(n)) + d[2];
  }
  //  rest 앞의 번호를 읽는다. 읽을 형식 = 표에 든 형식만(결정 13: 표에 없는 번호 형식은 글의 일부). 앞 글자가 긴 형식부터
  function numFmtsOf(T){
    const a = [];
    T.forEach(r => { if(isNum(r.mk) && a.indexOf(r.mk) < 0) a.push(r.mk); });
    return a.sort((x, y) => FMT[y][0].length - FMT[x][0].length);
  }
  function readNum(rest, fmts){
    for(const f of fmts){
      const [pre, kind, suf] = FMT[f];
      if(!rest.startsWith(pre)) continue;
      let i = pre.length, num = 0, j = i;
      if(kind === 'n'){ const m = /^\d{1,3}/.exec(rest.slice(i)); if(!m) continue; num = Number(m[0]); j = i + m[0].length; }
      else { const k = SEQ[kind].indexOf(rest[i]); if(k < 0 || !rest[i]) continue; num = k + 1; j = i + 1; }
      if(!rest.startsWith(suf, j)) continue;
      return { mk: rest.slice(0, j + suf.length), kind: f, num };
    }
    return null;
  }

  // ---------- 줄 읽기 ----------
  //  번호: 1. 가. 1) 가) (1). 기호: 기본 기호 + 표에 든 기호. 뒤에 빈칸이 하나 이상 있어야 항목이다(1.5시간 은 항목 아님).
  function symsOf(T){
    const a = SYM_DEF.slice();
    T.forEach(r => { if(r.mk && !isNum(r.mk) && a.indexOf(r.mk) < 0) a.push(r.mk); });
    return a.sort((x, y) => y.length - x.length);
  }
  function parseLine(raw, syms, fmts){
    const ws = leadWs(raw), rest = raw.slice(ws.length);
    let mk = '', kind = '', num = 0;
    const m = readNum(rest, fmts || []);
    if(m){
      mk = m.mk; kind = m.kind; num = m.num;
    } else {
      for(const s of syms) if(rest.startsWith(s)){ mk = s; kind = 'sym'; break; }
    }
    if(mk){
      const g = /^ +/.exec(rest.slice(mk.length));
      if(g) return { raw, ws, mk, kind, num, gap: g[0], body: rest.slice(mk.length + g[0].length), item: true, level: 0, mode: 'raw' };
    }
    return { raw, ws, mk: '', kind: '', num: 0, gap: '', body: rest, item: false, level: 0, mode: 'raw' };
  }
  const sameMk = (p, r) => isNum(r.mk) ? p.kind === r.mk : (p.kind === 'sym' && p.mk === r.mk);
  //  수준 = 앞 칸 수(탭과 전각 공백은 두 칸)와 머리기호(번호는 형식)가 꼭 맞는 표의 수준(결정 10). 없으면 0.
  //  표 규칙(같은 기호는 같은 칸 수를 못 씀) 덕에 맞는 수준은 많아야 하나다
  function fitLevel(p, T){
    const w = wsWidth(p.ws);
    for(let L = 1; L <= T.length; L++){ const r = T[L - 1]; if(r.indent === w && sameMk(p, r)) return L; }
    return 0;
  }
  //  줄마다 level: 0 본문, 1~7 수준(item=true), OTHER 표와 다른 줄(머리는 읽어 두지만 항목이 아니다. 앱이 고치지 않는다)
  //  0칸에서 표와 다른 줄(직접 쓴 "1. 구현", "가. 회의", "* 참고")은 본문이다(결정 11)
  function parse(v, T){
    const syms = symsOf(T), fmts = numFmtsOf(T), lines = v.split('\n'), starts = [];
    let pos = 0;
    const P = lines.map(raw => {
      starts.push(pos); pos += raw.length + 1;
      const p = parseLine(raw, syms, fmts);
      if(p.item){
        const L = fitLevel(p, T);
        if(L) p.level = L;
        else {
          p.item = false;
          if(p.ws) p.level = OTHER;
          else { p.mk = ''; p.kind = ''; p.num = 0; p.gap = ''; p.body = raw; }
        }
      }
      p.pre = (p.item || p.level === OTHER) ? p.ws.length + p.mk.length + p.gap.length : p.ws.length;
      return p;
    });
    return { v, P, starts };
  }
  function lineIdx(M, pos){ let i = M.starts.length - 1; while(i > 0 && M.starts[i] > pos) i--; return i; }
  function rangeIdx(M, s, e){
    if(e < s){ const t = s; s = e; e = t; }
    const endRef = (e > s && M.v[e - 1] === '\n') ? e - 1 : e;   // 줄 맨 앞에서 끝난 선택은 그 줄을 넣지 않는다
    return [lineIdx(M, s), lineIdx(M, endRef)];
  }
  //  본문 줄이 앞 항목에 딸린 이어 쓰기 줄이면 그 항목의 수준, 아니면 0
  function contParent(P, i){
    const p = P[i];
    if(p.item || !p.ws) return 0;
    for(let j = i - 1; j >= 0; j--){
      if(P[j].level > 0) return P[j].level;
      if(P[j].level === OTHER) return 0;   // 표와 다른 줄 아래의 들여 쓴 글은 어느 항목에도 딸리지 않는다
      if(P[j].raw.trim() !== '' && !P[j].ws) return 0;
    }
    return 0;
  }

  // ---------- 다시 쓰기(번호 다시 매기기 포함) ----------
  //  mode: raw(그대로, 번호만 고침), render(표대로 다시 그림), cont(앞 항목 글 첫 칸에 맞춘 본문)
  function finish(P, T){
    const cnt = new Array(Math.max(T.length, LEVELS) + 2).fill(0);   // cnt[L] = L 수준 차례(0 은 쓰지 않음)
    let col = 0;
    const out = [], npre = [];
    P.forEach(p => {
      let s;
      if(p.level > 0){
        const L = p.level, r = T[L - 1];
        cnt[L]++; for(let k = L + 1; k < cnt.length; k++) cnt[k] = 0;
        let head;
        if(p.mode === 'render') head = ' '.repeat(r.indent) + markerText(r.mk, cnt[L]) + ' ';
        //  번호 줄은 제 형식 그대로 차례만 고친다(다른 표로 쓴 글을 손대지 않은 채 읽는다)
        else if(p.kind !== 'sym' && isNum(p.kind)) head = p.ws + markerText(p.kind, cnt[L]) + p.gap;
        else head = p.ws + p.mk + p.gap;
        col = head.length; npre.push(head.length); s = head + p.body;
      } else if(p.mode === 'cont'){
        if(col === 0 && p.body.trim() !== '') cnt.fill(0);
        npre.push(col); s = ' '.repeat(col) + p.body;
      } else if(p.mode === 'body0'){
        //  본문으로 바꾼 줄: 기호도 들여쓰기도 없이 맨 앞(Shift+Enter 와 같은 본문 줄). 글이 있으면 번호를 다시 센다
        const b = p.body.replace(/^[ \t　 ]+/, '');
        if(b.trim() !== ''){ col = 0; cnt.fill(0); }
        npre.push(0); s = b;
      } else {
        //  본문 줄과 표와 다른 줄은 글자 그대로 둔다(번호도 고치지 않는다).
        //  앞 칸 없이 쓴 본문 줄(소제목, 직접 쓴 "2. 기획" 등) 아래에서는 번호를 1부터 다시 센다. 빈 줄, 들여 쓴 줄로는 끊기지 않는다
        if(p.raw.trim() !== '' && !p.ws){ col = 0; cnt.fill(0); }
        npre.push(p.pre != null ? p.pre : p.ws.length); s = p.raw;
      }
      out.push(s);
    });
    const starts = []; let pos = 0;
    out.forEach(s => { starts.push(pos); pos += s.length + 1; });
    return { text: out.join('\n'), starts, npre };
  }
  //  옛 위치 -> 새 위치. 글 안이면 글 기준으로 따라가고, 머리(들여쓰기와 기호) 안이면 글 첫 칸으로.
  function mapPos(M, F, pos, keep0){
    const i = lineIdx(M, pos), p = M.P[i], c = pos - M.starts[i], rel = c - p.pre;
    const ns = F.starts[i];
    if(p.mode === 'raw' && p.level <= 0) return ns + c;   // 본문 줄, 표와 다른 줄은 글자가 그대로다
    if(keep0 && c === 0) return ns;   // 줄 맨 앞에서 시작하는 선택은 줄 맨 앞을 지킨다
    if(rel >= 0) return ns + F.npre[i] + rel;
    if(p.mode === 'raw' && c <= p.ws.length) return ns + c;
    return ns + F.npre[i];
  }
  function diffOp(a, b, selS, selE){
    const n = Math.min(a.length, b.length);
    let p = 0; while(p < n && a[p] === b[p]) p++;
    let q = 0; while(q < n - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    return { from: p, to: a.length - q, text: b.slice(p, b.length - q), selS, selE };
  }
  function transform(v, T, s, e, mutate){
    const M = parse(v, T);
    if(mutate && mutate(M) === false) return null;
    const F = finish(M.P, T);
    if(F.text === v) return null;
    const keep0 = s !== e;
    return diffOp(v, F.text, mapPos(M, F, s, keep0), mapPos(M, F, e, keep0));
  }
  //  글을 v2 로 고친 뒤 번호를 다시 매겨 원래 v 와의 차이 하나로 돌려준다
  function finalize(v, v2, T, c2){
    const M = parse(v2, T), F = finish(M.P, T), c = mapPos(M, F, c2, false);
    return diffOp(v, F.text, c, c);
  }

  // ---------- 동작 ----------
  //  수준 감소(-1)/증가(+1). 커서 줄 또는 고른 줄 모두. 바꿀 것이 없으면 null.
  function shiftLevel(v, s, e, T, dir){
    return transform(v, T, s, e, M => {
      const [a, b] = rangeIdx(M, s, e), multi = b > a;
      let changed = false;
      for(let i = a; i <= b; i++){
        const p = M.P[i];
        if(multi && p.raw.trim() === '') continue;
        if(p.level > 0){
          const nl = Math.max(0, Math.min(T.length, p.level + dir));
          if(nl === p.level) continue;
          changed = true;
          if(nl === 0){ p.level = 0; p.mode = 'body0'; }
          else { p.level = nl; p.mode = 'render'; }
        } else {
          //  여러 줄이면 이어 쓰기 줄(앞 칸만 있는 글)은 제 항목을 따라간다
          if(multi && p.level === 0 && contParent(M.P, i) > 0){ p.mode = 'cont'; continue; }
          //  본문, 이어 쓰기 줄, 표와 다른 줄은 늘 본문에서 시작한다(결정 12): 올리면 1수준, 내리면 0칸 본문(앞 칸과 머리기호를 걷음)
          if(dir > 0){ p.level = 1; p.mode = 'render'; changed = true; }
          else if(p.ws){ p.level = 0; p.mode = 'body0'; changed = true; }
        }
      }
      return changed;
    });
  }
  //  수준 바로 정하기. L=0 은 본문(기호도 들여쓰기도 없이 맨 앞, Shift+Enter 와 같음).
  function setLevel(v, s, e, T, L){
    return transform(v, T, s, e, M => {
      const [a, b] = rangeIdx(M, s, e), multi = b > a;
      let changed = false;
      for(let i = a; i <= b; i++){
        const p = M.P[i];
        if(multi && p.raw.trim() === '') continue;
        if(L === 0){ if(p.level > 0 || p.ws){ p.level = 0; p.mode = 'body0'; changed = true; } }
        else { p.level = L; p.mode = 'render'; changed = true; }
      }
      return changed;
    });
  }
  //  커서 줄(여러 줄이면 고른 줄 모두)의 수준. 섞여 있으면 null.
  //  표와 꼭 맞는 줄은 그 수준, 0칸 줄과 빈 줄은 본문(0), 들여 쓴 다른 줄(표와 다른 기호 줄, 앞 칸만 있는 글)은 OTHER(수준 칸 빈칸)
  function shown(p){ return p.level > 0 ? p.level : (p.level === OTHER || (p.ws && p.raw.trim() !== '')) ? OTHER : 0; }
  function levelAt(v, s, e, T){
    const M = parse(v, T), [a, b] = rangeIdx(M, s, e), multi = b > a;
    let lv = null;
    for(let i = a; i <= b; i++){
      const p = M.P[i];
      if(multi && p.raw.trim() === '') continue;
      const l = shown(p);
      if(lv === null) lv = l; else if(lv !== l) return null;
    }
    return lv === null ? 0 : lv;
  }
  function trimSp(v, e){ const m = /^ +/.exec(v.slice(e)); return m ? e + m[0].length : e; }
  //  줄을 나눌 때 커서 앞 빈칸을 윗줄 끝에서 지운다(머리나 앞 칸 안으로는 들어가지 않는다)
  function trimBack(v, s, ls, min){ let a = s; while(a > ls + min && v[a - 1] === ' ') a--; return a; }
  //  Enter = 줄바꿈만, 모양은 문단 모양만 따른다(결정 15). 수준은 절대 바꾸지 않는다(2026-11-05 사용자 결정).
  //  수준 줄(표와 꼭 맞는 줄)이면 그 수준의 표 모양(들여쓰기, 머리기호, 번호형이면 다음 번호, 뒤 빈칸 하나)으로 새 항목.
  //  빈 항목에서 쳐도 같은 수준 빈 항목이 하나 더 생긴다. 수준 바꾸기는 Tab, Alt+←/→, Alt+0~7 만 한다.
  //  커서가 항목 머리(앞 칸, 기호, 뒤 빈칸) 안이면 같은 수준 빈 항목을 위에 넣고 커서는 그 줄 그 자리에 둔다.
  //  본문 줄과 표와 다른 줄(수준 칸이 빈 줄)은 0칸 빈 본문 줄만 만든다(줄의 기호, 번호, 들여쓰기를 따라 하지 않고 번호도 다시 세지 않는다)
  function enter(v, s, e, T){
    if(e < s){ const t = s; s = e; e = t; }
    const M = parse(v, T), i = lineIdx(M, s), p = M.P[i], ls = M.starts[i], c = s - ls;
    if(p.item){
      const r = T[p.level - 1], ind = ' '.repeat(r.indent);
      if(s === e && c < p.pre){
        const head = ind + markerText(r.mk, p.num) + ' \n';
        return finalize(v, v.slice(0, ls) + head + v.slice(ls), T, s + head.length);
      }
      if(c >= p.pre){
        const a = trimBack(v, s, ls, p.pre);
        const head = '\n' + ind + markerText(r.mk, p.num + 1) + ' ';
        return finalize(v, v.slice(0, a) + head + v.slice(trimSp(v, e)), T, a + head.length);
      }
    }
    //  본문 줄, 표와 다른 줄: 0칸 빈 줄. 커서 앞뒤 빈칸은 걷고 커서 뒤 글은 새 줄 맨 앞으로. 다른 줄은 손대지 않는다
    const a = trimBack(v, s, ls, 0), v2 = v.slice(0, a) + '\n' + v.slice(trimSp(v, e));
    return diffOp(v, v2, a + 1, a + 1);
  }
  //  Shift+Enter: 본문 줄. 기호도 들여쓰기도 없이 맨 앞에서 시작한다(2026-11-05 사용자 결정)
  function contEnter(v, s, e, T){
    if(e < s){ const t = s; s = e; e = t; }
    const M = parse(v, T), i = lineIdx(M, s), p = M.P[i], ls = M.starts[i], c = s - ls;
    const inItem = p.item && c >= p.pre, inText = inItem || (!p.item && c > p.ws.length);
    const a = inText ? trimBack(v, s, ls, inItem ? p.pre : p.ws.length) : s;
    const head = '\n';
    return finalize(v, v.slice(0, a) + head + v.slice(inText ? trimSp(v, e) : e), T, a + head.length);
  }
  //  Backspace: 항목 글 첫 칸에서 누르면 기호를 지우고 이어 쓰기 줄로 바꾼다(글은 앞 항목 글 첫 칸에 맞춘다)
  function unmark(v, s, e, T){
    if(s !== e) return null;
    return transform(v, T, s, e, M => {
      const i = lineIdx(M, s), p = M.P[i];
      if(!p.item || s - M.starts[i] !== p.pre) return false;
      p.level = 0; p.mode = 'cont';
      return true;
    });
  }
  //  붙여넣기: 줄 앞 공백을 고르게 한 뒤 번호를 다시 매겨 차이 하나로 돌려준다
  function pasteOp(v, s, e, text, T){
    if(e < s){ const t = s; s = e; e = t; }
    const t = normPaste(text);
    if(t === '' && s === e) return null;
    return finalize(v, v.slice(0, s) + t + v.slice(e), T, s + t.length);
  }
  function renumber(v, s, e, T){ return transform(v, T, s, e, null); }
  //  표가 바뀌면 항목 줄(옛 표와 꼭 맞던 줄)만 새 표대로 다시 그린다. 본문 줄과 표와 다른 줄은 그대로.
  //  옛 항목 글 첫 칸에 꼭 맞춘 본문 줄은 새 글 첫 칸으로 옮긴다.
  function reshape(v, oldT, newT, s, e){
    const M = parse(v, oldT);
    let col = 0;
    M.P.forEach(p => {
      if(p.level > 0){ p.mode = 'render'; col = p.pre; }
      else if(p.level === OTHER) col = -1;   // 표와 다른 줄은 그대로(결정 14), 그 아래 글도 따라 옮기지 않는다
      else if(p.raw.trim() !== ''){
        if(p.ws && p.ws.length === col) p.mode = 'cont';
        else if(!p.ws) col = 0;
      }
    });
    const F = finish(M.P, newT);
    if(F.text === v) return null;
    const keep0 = s !== e;
    return diffOp(v, F.text, mapPos(M, F, s, keep0), mapPos(M, F, e, keep0));
  }
  function applyOp(v, op){ return v.slice(0, op.from) + op.text + v.slice(op.to); }
  //  [{ level, body }] 를 표대로 그린 글. 번호형이면 같은 수준 형제끼리 차례(finish 와 같은 규칙). 근태 가져오기가 쓴다
  function compose(items, T){ return finish(items.map(x => ({ level: x.level, mode: 'render', body: String(x.body) })), T).text; }
  //  근태 보고 프리셋(docs/REPORT-PRESET.md): 칸 9개, 칸 = { name, text }. 저장값 { v:1, slots } 나 칸 배열을 늘 9칸 글자 값으로 맞춘다
  const PRESET_SLOTS = 9;
  function fitPresets(raw){
    const src = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' && raw.v === 1 && Array.isArray(raw.slots) ? raw.slots : []);
    const str = x => typeof x === 'string' ? x : '';
    return Array.from({ length: PRESET_SLOTS }, (_, i) => {
      const s = src[i];
      return (s && typeof s === 'object') ? { name: str(s.name), text: str(s.text) } : { name: '', text: '' };
    });
  }
  //  Ctrl+1~9(숫자 줄 키만) -> 칸 번호 0~8. 숫자 패드, Ctrl+0, Shift 나 Alt 를 함께 누른 키는 -1
  function presetSlot(e){
    const m = /^Digit([1-9])$/.exec((e && e.code) || '');
    if(!m || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return -1;
    return Number(m[1]) - 1;
  }
  //  목록에 보일 이름: 이름, 없으면 글의 첫 글 줄, 둘 다 없으면 ''(빈 칸)
  function presetLabel(s){
    if(!s) return '';
    const n = String(s.name || '').trim();
    if(n) return n;
    const line = String(s.text || '').split('\n').find(l => l.trim() !== '');
    return line ? line.trim() : '';
  }
  return { LEVELS, OTHER, compose, PRESET_SLOTS, fitPresets, presetSlot, presetLabel, IND_MAX, NUMS, PRESETS, preset, sameTable, isNum, markerText, parse, levelAt, shiftLevel, setLevel, enter, contEnter, unmark, pasteOp, normPaste, indentBlocked, conflicts, freeIndent, setMarker, fitTable, renumber, reshape, applyOp, lineStartAt };
})();
/* ----- wa-core 끝 ----- */
/* ----- 작성 보조 화면 배선(wa*). 도구 줄은 일간, 주간 편집 머리에 하나씩(waToolsHtml 한 벌을 두 자리에 넣는다), 문단 모양 창은 하나(#waPop, body 끝) ----- */
const WA_KEY_PREFIX = 'tc_attOutline:';   // 키 = tc_attOutline:<who>. 값 = { v: 1, rows: [{ mk, indent }] }(7줄). 시안에서 저장한 5줄 표(배열)도 읽는다(6, 7수준은 기본값)
const WA_BODY_SEL = '#atBlocks textarea[data-bt], #atBlocks textarea[data-memo], #awProg, #awPlan, #awMeet, #awPaEd textarea[data-awf], #awPaEd textarea[data-awmeet]';
//  머리기호 고르기 = 옛 보고서 머리기호 목록(#rptMarker, v6 결정 22 로 없앰)과 같은 묶음(시안 승인 목록: 대시 대신 빈 네모, 빈 동그라미). 표에 든 값이 목록에 없으면 맨 아래에 그 값을 더해 보인다
const WA_MK_GROUPS = [
  ['불릿', [['-', '- 하이픈'], ['•', '• 점'], ['·', '· 가운뎃점'], ['*', '* 별표'], ['▪', '▪ 네모'], ['◦', '◦ 빈 점'], ['□', '□ 빈 네모'], ['○', '○ 빈 동그라미']]],
  ['숫자', [['1.', '1. 2. 3.'], ['1)', '1) 2) 3)'], ['(1)', '(1) (2) (3)']]],
  ['가나다', [['가.', '가. 나. 다.'], ['가)', '가) 나) 다)'], ['(가)', '(가) (나) (다)']]],
  ['자모', [['ㄱ.', 'ㄱ. ㄴ. ㄷ.'], ['ㄱ)', 'ㄱ) ㄴ) ㄷ)']]],
  ['영문, 기타', [['A.', 'A. B. C.'], ['a.', 'a. b. c.'], ['①', '① ② ③']]],
  //  2026-11-09 사용자: 인트라넷 주간보고 2주치(85명)에서 2명 이상이 쓰는데 목록에 없던 기호. 줄 읽기는 긴 기호부터 맞춘다(-> 가 - 보다 먼저)
  ['쌍점, 화살표', [[':', ': 쌍점'], ['::', ':: 겹쌍점'], [';', '; 쌍반점'], ['->', '-> 화살표'], ['=>', '=> 겹화살표'], ['>', '> 꺾쇠'], ['◈', '◈ 마름모'], ['■', '■ 검은 네모']]]
];
//  상태: T = 지금 계정의 표, who = 그 계정, last = 마지막에 쓰던 본문(도구가 고칠 본문), quiet = 도구가 다른 본문을 잠깐 고치는 중(초점 이동을 무시),
//  mark = 표시 중인 본문 칸(wa-tgt), hist = 문단 모양 창이 열린 동안의 표 바꿈 기록, queue = 한글 조합 중에 누른 수준 키,
//  mode = 띄움 창(#waPop)이 보이는 것('shape' 문단 모양, 'preset' 프리셋)
const WAS = { T: null, who: null, last: null, quiet: false, mark: null, hist: [], queue: [], composing: false, shift: false, altRight: false, pop: null, mode: 'shape' };
const waClone = t => t.map(r => ({ mk: r.mk, indent: r.indent }));
function waWho(){ return (ATTENDWIN && ATW.view !== 'day') ? awWho() : atWho(); }
//  계정별 표 읽기. { v:1, rows } 또는 예전 배열. 읽을 수 없으면 기본(기호형 - * - * - * -, 0~12칸)
function waLoad(who){
  try{
    const o = JSON.parse(localStorage.getItem(WA_KEY_PREFIX + who) || 'null');
    const t = WA.fitTable(Array.isArray(o) ? o : (o && o.v === 1 ? o.rows : null));
    if(t) return t;
  }catch(_){}
  return WA.preset('sym');
}
function waT(){
  const who = waWho();
  if(WAS.who !== who || !WAS.T){ WAS.who = who; WAS.T = waLoad(who); }
  return WAS.T;
}
function waSave(){ try{ localStorage.setItem(WA_KEY_PREFIX + WAS.who, JSON.stringify({ v: 1, rows: WAS.T })); }catch(_){} }
//  근태 보고 프리셋(docs/REPORT-PRESET.md): 계정별 칸 9개. 키 = tc_attPreset:<who>, 값 = { v: 1, slots: [{ name, text }] }. 계정 규칙은 문단 모양과 같다(waWho)
const WP_KEY_PREFIX = 'tc_attPreset:';
const WPS = { who: null, slots: null, sel: 0 };   // slots = 지금 계정의 칸, sel = 프리셋 창에서 고른 칸
function wpLoad(who){
  try{ return WA.fitPresets(JSON.parse(localStorage.getItem(WP_KEY_PREFIX + who) || 'null')); }catch(_){}
  return WA.fitPresets(null);
}
function wpSlots(){
  const who = waWho();
  if(WPS.who !== who || !WPS.slots){ WPS.who = who; WPS.slots = wpLoad(who); WPS.sel = 0; }
  return WPS.slots;
}
function wpSave(){ try{ localStorage.setItem(WP_KEY_PREFIX + WPS.who, JSON.stringify({ v: 1, slots: WPS.slots })); }catch(_){} }
function waVis(el){ return !!el && el.isConnected && !el.closest('.hidden') && !document.documentElement.classList.contains('at-idle'); }
//  지금 보이는 편집 화면(일간 #atEd 또는 주간 #awEd). 없으면 null
function waEd(){
  const d = document.getElementById('atEd'), w = document.getElementById('awEd');
  if(ATE.p && waVis(d)) return d;
  if(AWE.p && waVis(w)) return w;
  return null;
}
function waBusy(ed){ return !ed || ed.classList.contains('busy') || (ed.id === 'atEd' ? !!ATE.sending : !!(AWE.sending || AWE.busy)); }
function waIsBody(el){ return !!(el && el.tagName === 'TEXTAREA' && el.matches(WA_BODY_SEL)); }
function waTarget(){
  const ta = WAS.last, ed = waEd();
  return (ta && ed && ed.contains(ta) && waVis(ta) && !ta.disabled) ? ta : null;
}
function waBodies(ed){ return ed ? Array.from(ed.querySelectorAll(WA_BODY_SEL)).filter(t => waVis(t) && !t.disabled) : []; }
const waSel = ta => [ta.selectionStart, ta.selectionEnd];

/* 커서 줄 보이기(F17, 2026-11-27): 코드로 넣은 글(waEdit)은 브라우저가 커서 쪽으로 스크롤해 주지 않는다.
 *  커서 줄 위치는 거울 요소(__waMirror, 하나를 두고 잴 때만 칸 바로 뒤에 붙였다 뗀다. body 에 달면 근태 창 허용 목록 규칙에 숨어 못 잰다)로 잰다. 칸의 글꼴, 줄 높이, 안쪽 여백, 글 폭, 줄바꿈 규칙을 옮기고
 *  커서(selectionEnd)까지의 글 뒤에 표시 글자를 두어 그 높이를 읽는다(줄바꿈과 접힘이 칸과 같다).
 *  먼저 칸 자체가 스크롤하면(과제별 칸처럼 높이 고정, overflow auto) 칸을, 그다음 가장 가까운 스크롤 상자(#awScroll, .at-list)를 커서 줄이 보이는 만큼만 움직인다.
 *  이미 보이면 안 움직인다. 늘어나는 칸(atGrow)은 input 처리에서 이미 늘어난 뒤에 잰다(execCommand 와 input 알림은 같은 흐름에서 처리기를 부른다). */
const WA_MIRROR_CSS = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textTransform', 'textIndent', 'tabSize',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'wordWrap', 'overflowWrap', 'wordBreak', 'direction'];
const WA_REVEAL_PAD = 4;
let __waMirror = null;
//  커서 줄의 위, 높이(칸 안쪽 여백 위쪽 끝 기준, 칸 스크롤 0 일 때). 못 재면 null
function waCaretLine(ta){
  const cs = getComputedStyle(ta);
  const m = __waMirror || (__waMirror = document.createElement('wa-mirror'));
  const s = m.style;
  s.cssText = 'display:block;position:absolute;visibility:hidden;pointer-events:none;left:-9999px;top:0;height:auto;overflow:hidden;border:0;margin:0;box-sizing:content-box;white-space:pre-wrap';
  for(const k of WA_MIRROR_CSS) s[k] = cs[k];
  const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
  s.width = Math.max(0, ta.clientWidth - pl - pr) + 'px';
  m.textContent = ta.value.slice(0, ta.selectionEnd);
  const mk = document.createElement('span'); mk.textContent = '​'; m.appendChild(mk);
  ta.after(m);
  const top = mk.offsetTop, h = mk.offsetHeight, lh = parseFloat(cs.lineHeight);
  m.remove(); m.textContent = '';
  const H = lh > 0 ? lh : h;
  return H > 0 ? { top: top + h / 2 - H / 2, h: H } : null;
}
//  가장 가까운 스크롤 상자(세로로 넘치고 overflow-y 가 auto, scroll). 없으면 null
function waScroller(el){
  for(let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement){
    const o = getComputedStyle(p).overflowY;
    if((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
function waReveal(ta){
  if(!ta || !ta.isConnected) return;
  const c = waCaretLine(ta); if(!c) return;
  const M = WA_REVEAL_PAD, cs = getComputedStyle(ta);
  //  (1) 칸 자체 스크롤: 칸 안 보이는 창은 [scrollTop, scrollTop + clientHeight](안쪽 여백 위쪽 끝 기준)
  if((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && ta.scrollHeight > ta.clientHeight){
    if(c.top - M < ta.scrollTop) ta.scrollTop = Math.max(0, c.top - M);
    else if(c.top + c.h + M > ta.scrollTop + ta.clientHeight) ta.scrollTop = c.top + c.h + M - ta.clientHeight;
  }
  //  (2) 바깥 스크롤 상자: 화면 좌표로 커서 줄과 상자의 보이는 창을 대어 본다
  const sc = waScroller(ta); if(!sc) return;
  const r = ta.getBoundingClientRect(), sr = sc.getBoundingClientRect();
  const y0 = r.top + (parseFloat(cs.borderTopWidth) || 0) + c.top - ta.scrollTop, y1 = y0 + c.h;
  const v0 = sr.top + sc.clientTop, v1 = v0 + sc.clientHeight;
  if(y0 - M < v0) sc.scrollTop -= v0 - (y0 - M);
  else if(y1 + M > v1) sc.scrollTop += (y1 + M) - v1;
}
//  execCommand 로 고쳐 한 번의 Ctrl+Z 로 되돌릴 수 있게 한다(번호 다시 매기기도 같은 한 번에 든다). 못 하면 setRangeText 와 input 알림.
//  고친 뒤 커서 줄이 보이게 한다(waReveal, F17). keep = 스크롤을 건드리지 않는다(waEditAside: 초점 없는 본문을 고치고 목록 스크롤을 돌려놓는다)
function waEdit(ta, op, keep){
  if(!op) return false;
  ta.setSelectionRange(op.from, op.to);
  let ok = false;
  try{
    if(typeof document.execCommand === 'function')
      ok = op.text === '' ? (op.from === op.to ? true : document.execCommand('delete', false)) : document.execCommand('insertText', false, op.text);
  }catch(_){ ok = false; }
  if(!ok){
    ta.setRangeText(op.text, op.from, op.to, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  ta.setSelectionRange(op.selS, op.selE);
  if(!keep) waReveal(ta);
  return true;
}
//  초점이 없는 본문을 고칠 때: 잠깐 초점을 옮겨 고치고, 초점과 선택, 목록 스크롤을 그대로 돌려놓는다
function waEditAside(ta, op){
  const prev = document.activeElement, sc = ta.closest('.at-list'), top = sc ? sc.scrollTop : 0;
  let ps = null, pe = null;
  try{ if(prev && prev !== ta && prev.setSelectionRange && prev.selectionStart != null){ ps = prev.selectionStart; pe = prev.selectionEnd; } }catch(_){}
  WAS.quiet = true;
  try{
    if(prev !== ta) ta.focus({ preventScroll: true });
    waEdit(ta, op, true);
    if(prev && prev !== ta && prev.focus){
      prev.focus({ preventScroll: true });
      if(ps != null) try{ prev.setSelectionRange(ps, pe); }catch(_){}
    }
  } finally { WAS.quiet = false; }
  if(sc) sc.scrollTop = top;
}

//  도구가 고칠 본문 표시(화면만): 일간은 과제 상자, 주간은 글 칸에 wa-tgt
function waMarkTarget(ta){
  const el = ta ? (ta.closest('.at-blk') || ta) : null;
  if(el === WAS.mark) return;
  if(WAS.mark) WAS.mark.classList.remove('wa-tgt');
  if(el) el.classList.add('wa-tgt');
  WAS.mark = el;
}
function waSetDis(el, d){ if(el && el.disabled !== d) el.disabled = d; }
//  도구 줄 상태: 보이는 편집 화면의 도구만 켠다. 보내는 중이면 끈다. 수준 칸은 커서 줄 수준(섞여 있거나 표와 다른 줄이면 빈칸), 고칠 본문이 없으면 꺼진 "수준"
function waRefresh(){
  const ed = waEd(), ta = waTarget();
  if(WAS.pop && !WAS.pop.classList.contains('hidden') && (!ed || waBusy(ed))) waClosePop(false);
  waMarkTarget(ta);
  document.querySelectorAll('.wa-tools').forEach(box => {
    const mine = !!ed && ed.contains(box), off = !mine || waBusy(ed);
    const lv = box.querySelector('.wa-lv');
    box.querySelectorAll('.wa-b').forEach(b => waSetDis(b, off));   // [문단 모양][프리셋]: 고칠 본문이 없어도 켠다
    waSetDis(lv, off || !ta);
    let want = '';
    if(!off && ta){ const l = WA.levelAt(ta.value, ta.selectionStart, ta.selectionEnd, waT()); want = (l === null || l < 0) ? '' : String(l); }
    if(lv && lv.value !== want) lv.value = want;
  });
}
//  편집 화면을 닫거나 바꾸거나 근태 창을 숨길 때: 문단 모양 창을 닫고 고칠 본문을 비운다
function waReset(){
  waClosePop(false);
  WAS.last = null; WAS.queue.length = 0; WAS.composing = false; WAS.hist.length = 0;
  waMarkTarget(null);
  waRefresh();
}
function waAct(fn){
  const ta = waTarget(); if(!ta) return;
  if(document.activeElement !== ta) ta.focus({ preventScroll: true });
  const [s, e] = waSel(ta);
  waEdit(ta, fn(ta.value, s, e));
  waRefresh();
}
function waRunOn(ta, fn){ const [s, e] = waSel(ta); waEdit(ta, fn(ta.value, s, e)); waRefresh(); }
//  한글 조합 중에 누른 수준 키: 기본 동작(초점 이동 등)은 바로 막고, 조합 글자가 들어간 뒤 값과 선택을 다시 읽어 한다
function waFlush(){
  if(WAS.composing) return;   // 조합이 다시 시작됐으면 끝날 때까지 기다린다
  while(WAS.queue.length){ const q = WAS.queue.shift(); if(document.activeElement === q.ta) waRunOn(q.ta, q.fn); }
}
function waLater(ta, fn){ WAS.queue.push({ ta, fn }); if(!WAS.composing) setTimeout(waFlush, 0); }
//  수준 키 -> 할 일. 없으면 null. 조합 중에는 key 가 Process 로 올 수 있어 code 도 본다
function waLevelKey(ev){
  const k = ev.key, code = ev.code || '', c = ev.ctrlKey || ev.metaKey;
  //  Tab = 한 수준 증가. Shift+Tab 은 쓰지 않는다(감소는 Alt+왼쪽). Ctrl+Tab 도 그대로 보낸다
  if((k === 'Tab' || code === 'Tab') && !c && !ev.altKey && !ev.shiftKey) return (v, s, e) => WA.shiftLevel(v, s, e, waT(), 1);
  //  Alt+왼쪽/오른쪽 = 한 수준 감소/증가, Alt+0~7 = 그 수준(숫자 줄 키만). 오른쪽 Alt(AltGr)는 쓰지 않는다
  if(ev.altKey && !c && !ev.shiftKey && !WAS.altRight && !(ev.getModifierState && ev.getModifierState('AltGraph'))){
    if(code === 'ArrowLeft' || code === 'ArrowRight' || k === 'ArrowLeft' || k === 'ArrowRight'){
      const d = (code === 'ArrowLeft' || (code !== 'ArrowRight' && k === 'ArrowLeft')) ? -1 : 1;
      return (v, s, e) => WA.shiftLevel(v, s, e, waT(), d);
    }
    const dm = /^Digit([0-7])$/.exec(code);
    if(dm){ const L = Number(dm[1]); return (v, s, e) => WA.setLevel(v, s, e, waT(), L); }
  }
  return null;
}

//  프리셋 넣기: 고른 글을 커서 자리에 그대로 넣는다(고른 글은 바꾼다). 문단 모양으로 다시 그리지 않는다(저장한 그대로가 사용자가 원하는 모양)
//  바닥 줄 메시지: 보이는 편집 화면(일간 #atMsg, 주간 #awMsg)에 한 줄
function wpMsg(t){ const ed = waEd(); if(!ed) return; if(ed.id === 'atEd') atMsg(t); else awMsg(t); }
function wpEmptyMsg(i){ wpMsg((i + 1) + '번 프리셋이 비어 있습니다.'); }
//  칸 i 를 넣는 고침(waEdit 의 op). 빈 칸이면 메시지만 보이고 null
function wpOp(i, v, s, e){
  const t = wpSlots()[i].text;
  if(t === ''){ wpEmptyMsg(i); return null; }
  return { from: s, to: e, text: t, selS: s + t.length, selE: s + t.length };
}
//  waEdit(insertText)로 넣어 Ctrl+Z 한 번에 빠지고 input 처리(ATE, AWE, 임시 저장, 미리보기)가 따라온다
function wpInsert(ta, i){
  const [s, e] = waSel(ta), op = wpOp(i, ta.value, s, e);
  if(op){ waEdit(ta, op); waRefresh(); }
  return !!op;
}

//  문단 모양 창
function waFillRows(){
  const pop = WAS.pop, T = waT(), known = new Set(WA_MK_GROUPS.flatMap(g => g[1].map(o => o[0])));
  T.forEach((r, i) => {
    const s = pop.querySelector('.wa-sym[data-r="' + i + '"]');
    let x = s.querySelector('option[data-extra]');
    if(!known.has(r.mk)){
      if(!x){ x = document.createElement('option'); x.dataset.extra = '1'; s.appendChild(x); }
      x.value = r.mk; x.textContent = r.mk;
    } else if(x) x.remove();
    s.value = r.mk;
    //  같은 머리기호를 쓰는 다른 수준이 이미 쓰는 들여쓰기는 꺼 둔다(순서는 자유)
    const ind = pop.querySelector('.wa-ind[data-r="' + i + '"]'), bad = WA.indentBlocked(T, i);
    Array.from(ind.options).forEach(o => { const off = bad.indexOf(Number(o.value)) >= 0; if(o.disabled !== off) o.disabled = off; });
    ind.value = String(r.indent);
  });
}
//  바뀐 표를 지금 보이는 보고의 본문에만 바로 맞춘다(본문마다 되돌리기 한 단계). 안 보이는 쪽 글은 그대로 둔다
function waApplyTable(nt){
  const old = waClone(waT());
  if(WA.sameTable(nt, old)) return;
  WAS.T = waClone(nt); waSave();
  //  되돌리기 기록은 문서 하나에 쌓이므로, 마지막에 쓰던 본문을 맨 나중에 고쳐 Ctrl+Z 한 번이 그 본문부터 되돌리게 한다
  const last = waTarget(), list = waBodies(waEd()).filter(ta => ta !== last);
  if(last) list.push(last);
  list.forEach(ta => {
    const [s, e] = waSel(ta), op = WA.reshape(ta.value, old, WAS.T, s, e);
    if(op) waEditAside(ta, op);
  });
  waRefresh(); waImportRedraw();
}
//  가져오기 패널의 캘린더 카드는 문단 모양 표를 따르므로 표가 바뀌면 다시 그린다(이미 불러온 본문은 위에서 맞춘 것뿐)
function waImportRedraw(){ if(ATE.p && ATE.src === 'cal') atPanelRender(); }
//  창 안 Ctrl+Z: 마지막 표 바꿈을 표와 본문 모두 한 번에 되돌린다(값을 바로 넣고 input 을 알린다. 이 본문들의 기본 되돌리기 기록은 끊길 수 있다)
function waUndoTable(){
  if(WAS.mode !== 'shape') return;
  const h = WAS.hist.pop(); if(!h) return;
  waT(); WAS.T = waClone(h.T); waSave();
  h.bodies.forEach(b => {
    if(!b.ta.isConnected) return;
    b.ta.value = b.v;
    try{ b.ta.setSelectionRange(b.s, b.e); }catch(_){}
    b.ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  waFillRows(); waRefresh(); waImportRedraw();
}
function waOnPopChange(ev){
  if(WAS.mode !== 'shape') return;   // 프리셋 칸의 change 는 표와 상관없다
  const t = ev.target, i = Number(t.dataset.r), T = waT();
  let nt;
  //  머리기호를 바꿔 같은 기호의 다른 수준과 들여쓰기가 겹치면 이 수준 들여쓰기도 같이 옮긴다(되돌리기 한 번)
  if(t.classList.contains('wa-sym')) nt = WA.setMarker(T, i, t.value);
  else if(t.classList.contains('wa-ind')){
    nt = waClone(T); nt[i].indent = Number(t.value);
    if(WA.conflicts(nt).length){ waFillRows(); return; }
  }
  else return;
  if(WA.sameTable(nt, T)){ waFillRows(); return; }
  const oldT = waClone(T), before = waBodies(waEd()).map(ta => ({ ta, v: ta.value, s: ta.selectionStart, e: ta.selectionEnd }));
  waApplyTable(nt);
  WAS.hist.push({ T: oldT, bodies: before.filter(b => b.ta.value !== b.v) });
  waFillRows();
}
//  프리셋 창: 왼쪽 9칸 목록, 오른쪽 고른 칸의 이름과 글, 바닥 [넣기]. 고치면 바로 저장한다(저장 단추 없음)
function wpRowSync(r, s, on){
  const l = WA.presetLabel(s), n = r.querySelector('.wp-n');
  if(n.textContent !== (l || '비어 있음')) n.textContent = l || '비어 있음';
  if(n.title !== (l || '')) n.title = l || '';   // 잘릴 수 있는 이름은 title(docs/TEXT-FIT.md S8)
  r.classList.toggle('empty', s.text === '');
  r.classList.toggle('sel', on);
  r.setAttribute('aria-pressed', String(on));
}
function wpFill(){
  const pop = WAS.pop, S = wpSlots(), s = S[WPS.sel];
  pop.querySelectorAll('.wp-row').forEach((r, i) => wpRowSync(r, S[i], i === WPS.sel));
  pop.querySelector('.wp-ed-k').innerHTML = '<kbd class="wa-kbd">Ctrl+' + (WPS.sel + 1) + '</kbd>';
  const nm = pop.querySelector('.wp-name'), tx = pop.querySelector('.wp-text');
  if(nm.value !== s.name) nm.value = s.name;
  if(tx.value !== s.text){ tx.value = s.text; tx.scrollTop = 0; }
}
function wpOnInput(ev){
  if(WAS.mode !== 'preset') return;
  const t = ev.target, s = wpSlots()[WPS.sel];
  if(t.classList.contains('wp-name')) s.name = t.value;
  else if(t.classList.contains('wp-text')) s.text = t.value;
  else return;
  wpSave();
  const r = WAS.pop.querySelector('.wp-row[data-slot="' + WPS.sel + '"]'); if(r) wpRowSync(r, s, true);
}
//  [넣기]: 마지막에 쓰던 본문 칸에 넣고 창을 닫는다. 고칠 본문이 없거나 빈 칸이면 메시지만(창은 그대로)
function wpPutSel(){
  const ta = waTarget(), i = WPS.sel;
  if(!ta){ wpMsg('넣을 본문 칸을 먼저 누르세요.'); return; }
  if(wpSlots()[i].text === ''){ wpEmptyMsg(i); return; }
  waClosePop(false);
  ta.focus({ preventScroll: true });
  wpInsert(ta, i);
}

//  띄움 창 하나(#waPop)를 두 모드로 쓴다: 'shape' 문단 모양, 'preset' 프리셋. 모드마다 머리 줄 단추 하나
function waPopBtn(){ const ed = waEd(); return ed ? ed.querySelector('.wa-tools .wa-b[data-wa-pop="' + WAS.mode + '"]') : null; }
function waPlacePop(){
  const pop = WAS.pop, b = waPopBtn(); if(!pop || !b) return;
  const r = b.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  const left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8));
  let top = r.bottom + 4;
  if(top + h > innerHeight - 8) top = Math.max(8, innerHeight - h - 8);
  pop.style.left = left + 'px'; pop.style.top = top + 'px';
}
function waPopShown(){ return !!WAS.pop && !WAS.pop.classList.contains('hidden'); }
//  닫혀 있으면 그 모드로 열고, 다른 모드로 열려 있으면 내용만 바꾼다
function waOpenPop(mode){
  const ed = waEd(); if(!ed || waBusy(ed)) return;
  const m = mode === 'preset' ? 'preset' : 'shape', pop = WAS.pop;
  WAS.mode = m; WAS.hist.length = 0;
  pop.querySelectorAll('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== m));
  pop.classList.toggle('wa-pop-pre', m === 'preset');
  pop.setAttribute('aria-label', m === 'preset' ? '프리셋' : '문단 모양');
  if(m === 'preset') wpFill(); else waFillRows();
  pop.classList.remove('hidden'); waPlacePop();
  document.querySelectorAll('.wa-tools .wa-b').forEach(b => b.setAttribute('aria-expanded', String(ed.contains(b) && b.dataset.waPop === m)));
}
function waClosePop(refocus){
  if(!waPopShown()) return;
  const inPop = WAS.pop.contains(document.activeElement);
  WAS.pop.classList.add('hidden');
  document.querySelectorAll('.wa-tools .wa-b').forEach(b => b.setAttribute('aria-expanded', 'false'));
  WAS.hist.length = 0;
  if(refocus && inPop){ const ta = waTarget(); if(ta) ta.focus({ preventScroll: true }); }
}
//  전역 Esc(atEscape 맨 앞): 문단 모양 창이 열려 있으면 창만 닫는다
function waPopEscape(){ if(!waPopShown()) return false; waClosePop(true); return true; }
function waToolsHtml(){
  //  고를 수 없는 마지막 줄: 목록을 펼친 사람에게 한 수준 이동 키를 보인다
  return '<select class="wa-lv" aria-label="수준" title="수준" disabled><option value="" hidden>수준</option>'
    + Array.from({ length: WA.LEVELS + 1 }, (_, L) => '<option value="' + L + '">' + (L ? L + '수준' : '본문') + '&nbsp;&nbsp;&nbsp;Alt+' + L + '</option>').join('')
    + '<hr><option value="mv" disabled>한 수준 이동&nbsp;&nbsp;&nbsp;Alt+← →</option></select>'
    + '<button type="button" class="btn sm wa-b" data-wa-tool data-wa-pop="shape" aria-haspopup="dialog" aria-controls="waPop" aria-expanded="false">문단 모양</button>'
    + '<button type="button" class="btn sm wa-b" data-wa-tool data-wa-pop="preset" title="자주 쓰는 글(Ctrl+1~9)" aria-haspopup="dialog" aria-controls="waPop" aria-expanded="false">프리셋</button>';
}
function waPopHtml(){
  const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const kbd = s => '<kbd class="wa-kbd">' + s + '</kbd>';
  const mk = WA_MK_GROUPS.map(g => '<optgroup label="' + g[0] + '">' + g[1].map(o => '<option value="' + escH(o[0]) + '">' + escH(o[1]) + '</option>').join('') + '</optgroup>').join('');
  const ind = Array.from({ length: WA.IND_MAX + 1 }, (_, n) => '<option value="' + n + '">' + n + '칸</option>').join('');
  return '<div class="wa-pane" data-pane="shape">' + popHeadHtml('문단 모양')
    + '<div class="wa-pop-in"><table class="wa-tbl"><thead><tr><th>수준</th><th>머리기호</th><th>들여쓰기</th></tr></thead><tbody>'
    + Array.from({ length: WA.LEVELS }, (_, i) => '<tr><td><span class="wa-lvn">' + (i + 1) + '수준</span><span class="wa-k">' + kbd('Alt') + '+' + kbd(i + 1) + '</span></td>'
      + '<td><select class="wa-sym" data-r="' + i + '" aria-label="' + (i + 1) + '수준 머리기호">' + mk + '</select></td>'
      + '<td><select class="wa-ind" data-r="' + i + '" aria-label="' + (i + 1) + '수준 들여쓰기">' + ind + '</select></td></tr>').join('')
    + '</tbody></table>'
    //  키 표: 화면 설명이 아니라 키 이름만 적는다
    + '<div class="wa-keys"><span>' + kbd('Alt') + '+' + kbd('←') + kbd('→') + ' 한 수준 이동</span>'
    + '<span>' + kbd('Alt') + '+' + kbd('0') + ' 본문</span>'
    + '<span>' + kbd('Shift') + '+' + kbd('Enter') + ' 본문 줄</span></div></div></div>'
    + wpPopHtml(kbd);
}
//  프리셋 모드 내용(처음엔 숨김). 목록 이름과 편집 칸 값은 열 때 wpFill 이 채운다
function wpPopHtml(kbd){
  return '<div class="wa-pane hidden" data-pane="preset">' + popHeadHtml('프리셋')
    + '<div class="wp-in"><div class="wp-list" aria-label="프리셋 목록">'
    + Array.from({ length: WA.PRESET_SLOTS }, (_, i) => '<button type="button" class="wp-row" data-slot="' + i + '" aria-pressed="false"><span class="wp-k">' + kbd('Ctrl+' + (i + 1)) + '</span><span class="wp-n"></span></button>').join('')
    + '</div><div class="wp-ed"><div class="wp-ed-row"><span class="wp-ed-k"></span><input type="text" class="wp-name" placeholder="이름(선택)" aria-label="이름" autocomplete="off" spellcheck="false"></div>'
    + '<textarea class="wp-text" placeholder="넣을 글" aria-label="넣을 글" spellcheck="false"></textarea>'
    + '<div class="wp-foot"><button type="button" class="btn primary wp-put">넣기</button></div></div></div></div>';
}

/* ── 배선(atInit 이 부른다) ── */
function waInit(){
  if(WAS.pop) return;
  document.querySelectorAll('.wa-tools').forEach(box => { box.innerHTML = waToolsHtml(); });
  const pop = document.createElement('div');
  pop.className = 'wa-pop hidden'; pop.id = 'waPop';
  pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '문단 모양');
  pop.innerHTML = waPopHtml();
  document.body.appendChild(pop);
  WAS.pop = pop;
  pop.addEventListener('change', waOnPopChange);
  pop.addEventListener('input', wpOnInput);
  pop.addEventListener('click', ev => {
    const r = ev.target.closest && ev.target.closest('.wp-row');
    if(r){ WPS.sel = Number(r.dataset.slot); wpFill(); return; }
    if(ev.target.closest && ev.target.closest('.wp-put')) wpPutSel();
  });
  pop.querySelectorAll('[data-popx]').forEach(x => x.addEventListener('click', () => { const b = waPopBtn(); waClosePop(true); if(!waTarget() && b) try{ b.focus({ preventScroll: true }); }catch(_){} }));
  //  도구 줄: 단추를 눌러도 본문이 초점과 선택을 그대로 갖는다
  document.addEventListener('mousedown', ev => { if(ev.target.closest && ev.target.closest('[data-wa-tool]')) ev.preventDefault(); });
  document.addEventListener('mousedown', ev => {
    if(!waPopShown()) return;
    if(pop.contains(ev.target) || (ev.target.closest && ev.target.closest('.wa-tools .wa-b'))) return;
    waClosePop(false);
  }, true);
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('.wa-tools .wa-b'); if(!b || b.disabled) return;
    const m = b.dataset.waPop === 'preset' ? 'preset' : 'shape';
    if(waPopShown() && WAS.mode === m) waClosePop(false); else waOpenPop(m);
  });
  document.addEventListener('change', ev => {
    const lv = ev.target; if(!lv.classList || !lv.classList.contains('wa-lv')) return;
    if(lv.value === '' || lv.value === 'mv'){ waRefresh(); return; }
    const L = Number(lv.value);
    waAct((v, s, e) => WA.setLevel(v, s, e, waT(), L));
  });
  //  도구 줄이나 문단 모양 창에 초점이 있는가(html.wa-hold: 고칠 본문 테두리를 초점 때와 같게)
  const waHoldSync = () => { const ae = document.activeElement, on = !!(ae && ae.closest && (ae.closest('.wa-tools') || pop.contains(ae))); document.documentElement.classList.toggle('wa-hold', on); };
  document.addEventListener('focusin', ev => { waHoldSync(); if(!WAS.quiet && waIsBody(ev.target)){ WAS.last = ev.target; waRefresh(); } });
  document.addEventListener('focusout', () => { setTimeout(waHoldSync, 0); });
  document.addEventListener('selectionchange', () => { if(!WAS.quiet && WAS.last && document.activeElement === WAS.last) waRefresh(); });
  //  본문 키. Enter 는 beforeinput(insertLineBreak, insertParagraph)에서 받는다. 한글 조합이 끝난 뒤에 오므로 "진행"+Enter 도 바로 이어진다.
  //  beforeinput 에는 Shift 정보가 없어 마지막 keydown 의 Shift 를 쓴다
  const HAS_BI = typeof InputEvent !== 'undefined' && typeof InputEvent.prototype.getTargetRanges === 'function';
  document.addEventListener('compositionstart', ev => { if(waIsBody(ev.target)) WAS.composing = true; });
  document.addEventListener('compositionend', () => { WAS.composing = false; if(WAS.queue.length) setTimeout(waFlush, 0); });
  document.addEventListener('focusout', ev => { if(waIsBody(ev.target)) WAS.composing = false; });
  document.addEventListener('keydown', ev => {
    if(ev.code === 'AltRight') WAS.altRight = true;
    //  문단 모양 창 안에서 Ctrl+Z = 마지막 표 바꿈을 한 번에 되돌린다(표와 본문 모두). 프리셋 모드의 글 칸은 제 되돌리기 그대로
    if(waPopShown() && WAS.mode === 'shape' && pop.contains(ev.target) && (ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && (ev.code === 'KeyZ' || ev.key === 'z' || ev.key === 'Z')){ ev.preventDefault(); waUndoTable(); return; }
    const ta = ev.target;
    if(!waIsBody(ta) || ta.disabled || ta.readOnly) return;
    WAS.shift = ev.shiftKey;
    const ime = ev.isComposing || ev.keyCode === 229, c = ev.ctrlKey || ev.metaKey;
    //  Ctrl+1~9 = 그 칸의 프리셋을 커서 자리에(docs/REPORT-PRESET.md). 보내는 중에는 하지 않는다. 한글 조합 중이면 조합이 끝난 뒤 한 번
    const slot = WA.presetSlot(ev);
    if(slot >= 0){
      ev.preventDefault();
      if(waBusy(waEd())) return;
      if(ime) waLater(ta, (v, s, e) => wpOp(slot, v, s, e)); else wpInsert(ta, slot);
      return;
    }
    const fn = waLevelKey(ev);
    if(fn){ ev.preventDefault(); if(ime) waLater(ta, fn); else waRunOn(ta, fn); return; }
    if(ime) return;   // 그 밖의 키는 한글 조합 중에 손대지 않는다
    if(ev.key === 'Backspace' && !c && !ev.altKey){
      const [s, e] = waSel(ta), op = WA.unmark(ta.value, s, e, waT());
      if(op){ ev.preventDefault(); waEdit(ta, op); waRefresh(); }
      return;
    }
    if(!HAS_BI && ev.key === 'Enter' && !c && !ev.altKey){ ev.preventDefault(); const [s, e] = waSel(ta); waEdit(ta, (ev.shiftKey ? WA.contEnter : WA.enter)(ta.value, s, e, waT())); waRefresh(); }
  });
  document.addEventListener('keyup', ev => { if(ev.key === 'Shift') WAS.shift = false; if(ev.code === 'AltRight') WAS.altRight = false; });
  window.addEventListener('blur', () => { WAS.altRight = false; });
  document.addEventListener('beforeinput', ev => {
    const ta = ev.target;
    if(!waIsBody(ta) || ev.isComposing) return;
    if(ev.inputType !== 'insertLineBreak' && ev.inputType !== 'insertParagraph') return;
    ev.preventDefault();
    const [s, e] = waSel(ta);
    waEdit(ta, (WAS.shift ? WA.contEnter : WA.enter)(ta.value, s, e, waT()));
    waRefresh();
  });
  //  붙여넣기: 줄 앞 탭, 전각 공백, 줄 바꿈 없는 공백을 고르고 번호까지 다시 매겨 한 번에 넣는다(되돌리기 한 단계)
  document.addEventListener('paste', ev => {
    const ta = ev.target;
    if(!waIsBody(ta) || WAS.composing || !ev.clipboardData) return;
    const text = ev.clipboardData.getData('text/plain');
    if(!text) return;
    ev.preventDefault();
    const [s, e] = waSel(ta);
    waEdit(ta, WA.pasteOp(ta.value, s, e, text, waT())); waRefresh();
  });
  //  지우기, 끌어 놓기 뒤에는 번호를 다시 매긴다(되돌리기 한 단계가 따로 생긴다). 되돌리기/다시 하기 뒤에는 하지 않는다
  const RENUM_AFTER = /^(delete|insertFromPaste|insertFromDrop)/;
  document.addEventListener('input', ev => {
    const ta = ev.target;
    if(!waIsBody(ta) || WAS.quiet || ev.isComposing || !ev.inputType || !RENUM_AFTER.test(ev.inputType)) return;
    const v0 = ta.value;
    setTimeout(() => {
      if(document.activeElement !== ta || ta.value !== v0) return;
      const [s, e] = waSel(ta);
      waEdit(ta, WA.renumber(ta.value, s, e, waT())); waRefresh();
    }, 0);
  });
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if(waPopShown()) waPlacePop(); }, 60); });
  waRefresh();
}
/* ===== 작성 보조 끝 ===== */

//  실패 문구. 관문(gate)은 차단 카드가 말하므로 빈 글자. 거부, 충돌, 잘못된 값은 호스트의 고정 문구를 그대로 쓴다.
function pcErrText(err){
  const k = err && err.kind, m = (err && err.message) || '';
  if(k === 'gate') return '';
  if(k === 'forbidden' || k === 'conflict' || k === 'invalid' || k === 'host') return m;
  if(k === 'timeout') return '서버 응답이 늦습니다. 잠시 뒤 다시 시도하세요.';
  return m || CONN_KIND_TEXT[k] || CONN_KIND_TEXT.unknown;
}
//  일간 보고를 보낸 창(근태 창)의 알림: [휴가] 시간이 어느 종류 시간과도 맞지 않으면 그 시간을 알린다. 넣기가 실패했으면 그것을 알린다.
//  맞아서 넣었으면 알리지 않는다(보고 저장 알림이 따로 뜬다). leave = 호스트 push 의 { hours, kind, applied, failed } 또는 null
function lvHookToast(leave){
  if(!leave || typeof leave !== 'object') return;
  const h = Number(leave.hours) || 0;
  if(leave.failed){ toast('휴가 기록에 넣지 못했습니다', 'warn'); return; }
  if(h > 0 && !leave.applied) toast('휴가 ' + lvFmt(h) + '시간은 휴가 계산기에 넣지 않았습니다', 'warn');
}