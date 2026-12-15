#!/usr/bin/env node
/* ============================================================================
 *  tests/loop-text-fit.mjs: 이름 잘림 원칙 실DB 루프 (docs/TEXT-FIT.md 4절 화면, 5절 케이스, 6절 통과 기준, 2026-12-11)
 * ----------------------------------------------------------------------------
 *  디버그 위젯(TC_DEBUG_PORT=9222)에 붙어 화면 폭 800, 1000, 1400(높이 900)에서 이름 칸이 잘리지 않는지 잰다.
 *  폭은 CDP Emulation.setDeviceMetricsOverride 로 바꾸고 끝나면(finally 포함) clearDeviceMetricsOverride 로 되돌린다.
 *  가짜 과제와 발주처 만들기, 확인, 정리는 root mysql 로, 내 과제 넣기와 빼기, 화면 열기는 앱 함수로 한다.
 *  전제: 위젯에 로그인, 정상 연결, 편집 잠금 아님, 과제 표에 구분이 하나 이상(가짜 과제가 그 번호를 빌린다), 지난 실행의 zzTF 과제가 없다.
 *  만드는 것:
 *    가짜 발주처 하나(이름이 zzTF-<seed> 로 시작)와 가짜 공식 과제 여섯(사업명이 zzTF-<seed> 로 시작).
 *    통상명칭은 5절 케이스 N1 ~ N6 글자 그대로(앞머리 없이, 길이를 지키려고), 계약명은 케이스를 셋 밀어 돌린 것,
 *    계약기간은 D1(2026-01-02 ~ 2026-12-31). N1, N3, N5 는 내 과제에 넣는다(앱의 catAddOfficial, DB 에 저장된다).
 *    근태는 2099-12-02 근태 창에 N1, N3, N5 블록을 띄운다(임시 저장 localStorage 만, 보내기와 저장 단추는 누르지 않는다).
 *  보는 것(화면 x 폭):
 *    s1-catadd   과제 추가 창 공식 탭(openCatAdd('off')): 과제 칸(.cat-nm), 계약명 칸(.ca-c-ctr), 보조 칸 title, 머리글 title,
 *                줄 높이(마우스 올림, [추가] 뒤 ✓ 내 과제, 찾기, 정렬, 펼침 앞뒤), 좁은 표 여부(dt-nw, 알림만)
 *    s2-watch    관심 과제 추가(openCatAdd('watch')): 과제 칸, 보조 칸, 머리글
 *    s3-official 공식 과제 창(#officialModal): 통상명칭 칸(.off-nm), 보조 칸, 머리글, N6 는 title 또는 오른쪽 상세
 *    s5-attend   근태 일간 편집 블록 머리(.at-bn): N1, N3, N5 온전, 머리(.at-bh) 높이가 마우스 올림 앞뒤로 같다
 *    s6-project  과제 탭 주간 표(.pc-wpn): N1, N3, N5 온전, 이름 칸과 일정 칸 높이가 같다. 묶음 머리(.pc-dl-nm)는 일정이 있어야 떠서 건너뜀
 *    s7-picker   사람 고르기(.pk-line 이름, .pk-org 와 직급은 보조), 참여자 명단(.pcm-nm). 있는 사용자로만 본다
 *    P1(긴 소속 가짜 사용자)은 사용자를 만들어야 해서 건너뜀(판정에 넣지 않는 건너뜀으로 센다)
 *  판정: N1 ~ N5 이름 칸은 scrollWidth, scrollHeight 가 칸 안이고 잘라 내는 조상 밖으로 나가지 않으며, data-full 이 있으면 글자가 그대로다.
 *    N6 는 잘려도 되지만 title(칸, 이름 요소, 조상) 또는 펼침에 전체 이름이 있다. 잘린 보조 칸은 title 이 있다. 머리글은 title = 라벨.
 *  캡처: dist/qa-morning/text-fit/<화면>-<폭>.png (이 저장소 아래)
 *  정리(finally): 열린 창과 고르기를 닫고, 근태 창의 2099 임시 저장 키를 지우고 창을 닫고, 탭과 과제 탭, 근태 탭 상태를 되돌린다.
 *    내 과제에서 가짜 과제를 앱으로 빼고 저장을 기다린 뒤(cal_category 에 남지 않았는지 SQL 로 확인), 가짜 과제와 발주처를 키 조건 DELETE 로 지운다.
 *    내 과제가 남아 있으면 과제를 지우지 않고 실패로 알린다(지우면 내 과제가 'DB 에서 삭제됨' 으로 남는다).
 *  실행: TC_TEST_DB_ADMIN_PW=… node tests/loop-text-fit.mjs [--port=9222] [--seed=N]
 *    (run-loops.ps1 은 비밀번호를 stdin 첫 줄이나 입력 창으로 받아 환경 변수로만 넘긴다. 파일과 명령줄에 남기지 않는다)
 *  종료코드: 0 통과, 1 실패, 2 판정 없음(전제 불충족, 초록 아님)
 *
 *  ★ 2026-12-15 단계 B 셋째 걸음(docs/WEB-SPLIT.md 3.B.8)에서 코드만 읽고 고쳤다. 실위젯으로 돌려 보지 못했다.
 *    공식 과제 창(#officialModal, openOfficialModal, offSelect, offCollapsed)은 관리 창 문서(web/admin.html?win=admin)에만 있다.
 *    s3-official 은 메인 창에서 관리 창을 열고(openAdminHub) 관리 창 대상(AW)에서 잰다. 관리 창이 열리지 않으면(관리자 아님 등)
 *    s3-official 은 폭마다 판정 불가로 센다(통과로 세지 않는다, 종료코드 2). 이 루프가 연 관리 창은 끝에 닫는다.
 * ==========================================================================*/
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAdminWinUrl, waitAdminTarget, ADMIN_HUB_OPEN_JS, HIDE_HUB_JS, closeAdminWindow } from './loop-adminwin.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const PORT = Number(process.env.TC_DEBUG_PORT || arg('port', '9222'));
const SEED = arg('seed', String(Date.now() % 100000));
const TAG = `zzTF-${SEED}`;
const MYSQL = process.env.TC_TEST_MYSQL || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe';
const DBUSER = process.env.TC_TEST_DB_ADMIN_USER || 'root';
const PW = process.env.TC_TEST_DB_ADMIN_PW || '';
const DB = process.env.TC_TEST_DB_NAME || 'taskcalendar';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOT_DIR = join(ROOT, 'dist', 'qa-morning', 'text-fit');
const WIDTHS = [800, 1000, 1400];
const HEIGHT = 900;
const AD = '2099-12-02';   // 근태 창 날짜(loop-attendance 와 같은 먼 날, 보내지 않는다)

//  5절 케이스(가짜 이름만). N6 는 두 줄을 넘는 이름이라 잘려도 되고 전체 보기 길만 본다
const CASES = [
  { k: 'N1', name: '가나다라 업다운코스 분석' },
  { k: 'N2', name: '데마시아 북부 성벽 2단계 보강 설계' },
  { k: 'N3', name: '카르마의 빛 인시그니아 고도화 연구 3차년도' },
  { k: 'N4', name: '데마시아 북부 성벽 2단계 보강 설계 및 시공 감리 2026' },
  { k: 'N5', name: '필트오버자운합동기술연구소차세대증기기관고도화' },
  { k: 'N6', name: '아이오니아 2026 영혼의 꽃 축제 운영 지원 및 현장 안전 관리 용역(2차)' },
];
const CUT_OK = new Set(['N6']);
const SUB = ['N1', 'N3', 'N5'];          // 내 과제에 넣는 케이스
const ADD_TRY = 'N2';                     // [추가] 줄 높이를 볼 케이스(보고 나면 바로 뺀다)
const ctrOf = (i) => CASES[(i + 3) % CASES.length];   // 계약명 = 케이스를 셋 밀어 돌린 것
const CUST_NAME = `${TAG} 데마시아 왕립 북부 성벽 관리청 시설과`;
const D1 = { from: '2026-01-02', to: '2026-12-31' };

let pass = 0, fail = 0, und = 0, skipN = 0;
const CELL = new Map();   // '화면@폭' → { p, f, s, bad: [] }
const cellOf = (scr, w) => { const k = `${scr}@${w}`; if (!CELL.has(k)) CELL.set(k, { p: 0, f: 0, s: 0, bad: [] }); return CELL.get(k); };
const chk = (scr, w, n, c, d = '') => {
  const cl = cellOf(scr, w);
  if (c) { pass++; cl.p++; console.log(`  ✓ [${scr} ${w}] ${n}${d ? ': ' + d : ''}`); }
  else { fail++; cl.f++; cl.bad.push(n); console.log(`  ✗ [${scr} ${w}] ${n}${d ? ': ' + String(d).slice(0, 400) : ''}`); }
  return !!c;
};
const skip = (scr, w, n, why) => { skipN++; cellOf(scr, w).s++; console.log(`  - [${scr} ${w}] ${n}: 건너뜀, ${why}`); };
const undecide = (n, d) => { und++; console.log(`  ? ${n}: 판정 불가, ${d}`); };
const ok = (n, c, d = '') => { if (c) { pass++; console.log(`  ✓ ${n}${d ? ': ' + d : ''}`); } else { fail++; console.log(`  ✗ ${n}${d ? ': ' + d : ''}`); } return !!c; };
const note = (m) => console.log(`  > ${m}`);
const stop2 = (why) => { console.error('[판정 없음] ' + why); process.exit(2); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = JSON.stringify;

if (!PW) stop2('TC_TEST_DB_ADMIN_PW 가 없습니다.');

/* ── mysql(root). 한글 값을 읽으므로 utf8mb4, 줄 끝 \r 을 자른다 ── */
function sql(q, what = 'SQL') {
  const r = spawnSync(MYSQL, [`-u${DBUSER}`, `-p${PW}`, '--default-character-set=utf8mb4', DB, '-N', '-B', '-e', q], { encoding: 'utf8', timeout: 30000 });
  if (r.error) throw new Error(`${what} 실패: ${r.error.message}`);
  if (r.status !== 0) {
    const lines = (r.stderr || '').split('\n').filter((l) => l.trim() && !/Using a password/.test(l));
    throw new Error(`${what} 실패: ${lines[0] || '(stderr 없음)'}`);
  }
  return (r.stdout || '').split(/\r?\n/).filter((l) => l.length).map((l) => l.split('\t'));
}
const one = (q, w) => { const r = sql(q, w); return r.length ? r[0][0] : null; };
const num = (q, w) => Number(one(q, w));
const qs = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";

/* ── 최소 CDP(대상 하나에 붙는다. 대상이 닫히면 기다리던 호출을 바로 실패시킨다) ── */
const isMainUrl = (u) => /tcapp\.local/i.test(u || '') && !/peer(win)?=1/.test(u || '') && !/[?&]win=/.test(u || '');
const isAttendUrl = (u) => /tcapp\.local/i.test(u || '') && /[?&]win=attend\b/.test(u || '');
async function pageTargets() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(4000) })).json();
  return (Array.isArray(list) ? list : []).filter((x) => x.type === 'page' && x.webSocketDebuggerUrl);
}
class Cdp {
  #ws = null; #id = 0; #p = new Map();
  closed = false; targetId = '';
  static async attach(t) {
    const c = new Cdp(); c.targetId = t.id;
    const ws = new WebSocket(t.webSocketDebuggerUrl); c.#ws = ws;
    await new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error('WS 시간 초과')), 10000);
      ws.addEventListener('open', () => { clearTimeout(to); res(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(to); rej(new Error('WS 실패')); }, { once: true });
    });
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch { return; }
      if (m.id == null) return;
      const p = c.#p.get(m.id); if (!p) return;
      c.#p.delete(m.id); clearTimeout(p.to);
      m.error ? p.rej(new Error('CDP: ' + m.error.message)) : p.res(m.result);
    });
    ws.addEventListener('close', () => {
      c.closed = true;
      for (const [, p] of c.#p) { clearTimeout(p.to); p.rej(new Error('대상이 닫혔다')); }
      c.#p.clear();
    });
    return c;
  }
  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error('대상이 닫혔다'));
    const id = ++this.#id;
    return new Promise((res, rej) => {
      const to = setTimeout(() => { this.#p.delete(id); rej(new Error('CDP 시간 초과: ' + method)); }, 60000);
      this.#p.set(id, { res, rej, to });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async ev(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('페이지 JS 예외: ' + String((d.exception && (d.exception.description || d.exception.value)) || d.text).slice(0, 300));
    }
    return r.result ? r.result.value : undefined;
  }
  //  값이든 약속이든 기다려서 JSON 으로 되읽는다(undefined 는 null)
  J(expr) { return this.ev(`(async () => JSON.stringify((await (${expr})) ?? null))()`).then((s) => (s == null ? null : JSON.parse(s))); }
  async waitFor(expr, ms, every = 200) {
    const t = Date.now();
    for (;;) {
      let v = false;
      try { v = await this.ev(`!!(${expr})`); } catch (_) { v = false; }
      if (v) return true;
      if (this.closed || Date.now() - t >= ms) return false;
      await sleep(every);
    }
  }
  close() { try { this.#ws.close(); } catch { } }
}

/* ── 페이지 안 재기 도구(window.__tf). 끝나면 지운다 ──
 *  cut(el): 요소 자신이 넘치거나(scrollWidth, scrollHeight), 잘라 내는 조상(overflow hidden, clip) 밖으로 나가면 그 까닭 글, 아니면 빈 글.
 *    스크롤 상자(auto, scroll)를 만나면 거기서 멈춘다(목록이 스크롤로 가린 줄을 잘림으로 보지 않는다). 인라인 요소는 자리만 본다.
 *  name(el, full): 이름 요소 재기. has = 글자에 전체 이름이 있다, fullOk = data-full 이 있으면 글자가 그대로, titled = title 에 전체 이름.
 *  row(rootSel, id, specs, skipSel): 한 줄의 이름 칸들과 보조 칸(이름이 아닌 칸, 말줄임이 걸린 요소)을 잰다. */
const TF_SRC = `(function(){
  if (window.__tf) return 'already';
  const ovf = v => v === 'hidden' || v === 'clip';
  const scr = v => v === 'auto' || v === 'scroll';
  const vis = el => { if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const txt = el => String((el && el.textContent) || '').replace(/\\s+/g, ' ').trim();
  function cut(el){
    const cs = getComputedStyle(el);
    if (cs.display !== 'inline') {
      if (el.scrollWidth > el.clientWidth + 1) return 'sw ' + el.scrollWidth + ' > cw ' + el.clientWidth;
      if (el.scrollHeight > el.clientHeight + 1) return 'sh ' + el.scrollHeight + ' > ch ' + el.clientHeight;
    }
    const r = el.getBoundingClientRect();
    let p = el.parentElement;
    for (let k = 0; k < 5 && p; k++, p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (scr(ps.overflowX) || scr(ps.overflowY)) break;
      if (ovf(ps.overflowX) || ovf(ps.overflowY)) {
        const pr = p.getBoundingClientRect();
        if (r.right > pr.right + 1 || r.left < pr.left - 1 || r.bottom > pr.bottom + 1 || r.top < pr.top - 1) return 'clip(' + String(p.className || p.tagName).slice(0, 40) + ')';
      }
    }
    return '';
  }
  //  el 과 조상(줄까지, 넷), 자손의 title 모음
  function titles(el){
    const out = []; let p = el;
    for (let k = 0; k < 5 && p; k++, p = p.parentElement) { if (p.title) out.push(p.title); if (p.classList && (p.classList.contains('dt-r') || p.classList.contains('pk-row'))) break; }
    el.querySelectorAll('[title]').forEach(x => out.push(x.title));
    return out;
  }
  function name(el, full){
    if (!el) return { found: false };
    const fa = el.matches('[data-full]') ? el : el.querySelector('[data-full]');
    const t = txt(el);
    return { found: true, vis: vis(el), cut: cut(el), text: t.slice(0, 80), has: t.includes(full),
      fullOk: !fa || fa.textContent === fa.getAttribute('data-full'), titled: titles(el).some(x => x.includes(full)) };
  }
  //  보조 요소 재기: 잘렸으면 title(자신, 조상, 자손 어디든)에 그 글자가 있어야 한다
  function aux(el){ const t = txt(el); const c = cut(el); return { cls: String(el.className || el.tagName).slice(0, 40), text: t.slice(0, 40), cut: c, titled: !!t && titles(el).some(x => x.includes(t)) }; }
  function row(rootSel, id, specs, skipSel){
    const r = document.querySelector(rootSel + ' .dt-r[data-id="' + id + '"]');
    if (!r) return { found: false };
    if (r.hidden || !vis(r)) return { found: true, hidden: true };
    try { r.scrollIntoView({ block: 'center' }); } catch (_) {}
    const names = specs.map(s => { let el = null; for (const q of s.sels) { el = r.querySelector(q); if (el) break; } const o = name(el, s.full); o.k = s.k; o.ck = s.ck; return o; });
    const nameEls = specs.map(s => { for (const q of s.sels) { const e = r.querySelector(q); if (e) return e; } return null; }).filter(Boolean);
    const isName = e => nameEls.some(n => n === e || n.contains(e) || e.contains(n) && e.classList.contains('dt-c') && txt(e) === txt(n));
    const auxs = [];
    r.querySelectorAll('.dt-c').forEach(cell => {
      if (!vis(cell) || (skipSel && cell.matches(skipSel))) return;
      const els = [cell].concat([].slice.call(cell.querySelectorAll('*')).filter(e => getComputedStyle(e).textOverflow === 'ellipsis'));
      els.forEach(e => { if (!vis(e) || isName(e) || e.querySelector('button, input')) return; if (nameEls.some(n => e.contains(n))) return; auxs.push(aux(e)); });
    });
    return { found: true, hidden: false, h: r.getBoundingClientRect().height, names, aux: auxs };
  }
  //  머리글: 라벨이 있는 칸은 title = 라벨
  function heads(rootSel){
    const out = [];
    document.querySelectorAll(rootSel + ' .dt-h [role=columnheader]').forEach(h => {
      if (!vis(h)) return;
      const c = h.cloneNode(true);
      c.querySelectorAll('.sort-ar, .dt-rz, .ca-h-narrow, .off-h-narrow, .sr-only').forEach(x => x.remove());
      const label = txt(c); if (!label) return;
      out.push({ label, title: h.getAttribute('title') || '' });
    });
    return out;
  }
  function h(sel){ const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().height * 100) / 100 : -1; }
  function center(sel){ const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 40)), y: Math.round(r.top + r.height / 2) }; }
  const settle = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => res(1), 120))));
  window.__tf = { vis, txt, cut, titles, name, aux, row, heads, h, center, settle };
  return 'ok';
})()`;

let M = null;   // 메인 창
let A = null;   // 근태 창
let AW = null;  // 관리 창(단계 B 셋째 걸음: s3-official 은 여기서 잰다)
let awWhy = ''; // 관리 창을 열지 못한 까닭(있으면 s3-official 판정 불가)
let awOpened = false;   // 이 루프가 관리 창을 열었나(끝에 닫는다)
const healthy = `(typeof conn !== 'undefined' && conn === 'ok' && bootOk && !unsaved && !__dbSaving)`;
const pcIdle = `(PCAL.loaded && !PCAL.loading && !PCAL.booting)`;

async function setWidth(C, w) {
  await C.send('Emulation.setDeviceMetricsOverride', { width: w, height: HEIGHT, deviceScaleFactor: 0, mobile: false });
  await sleep(400);
  try { await C.ev('__tf.settle()'); } catch (_) { }
}
async function clearWidth(C) { if (C && !C.closed) { try { await C.send('Emulation.clearDeviceMetricsOverride'); } catch (_) { } } }
async function shot(C, scr, w) {
  try {
    const r = await C.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(SHOT_DIR, `${scr}-${w}.png`), Buffer.from(r.data, 'base64'));
  } catch (e) { note(`캡처 실패 ${scr}-${w}: ${e.message}`); }
}
async function hover(C, sel) {
  const p = await C.J(`__tf.center(${S(sel)})`);
  if (!p) return false;
  await C.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  await C.ev('__tf.settle()');
  return true;
}
const unhover = (C) => C.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }).catch(() => 0);

/* ── 한 줄 판정(이름 칸, 보조 칸) ── */
function judgeRow(scr, w, kase, res, extraTitled = false) {
  if (!res || !res.found) { chk(scr, w, `${kase.k} 줄이 표에 있다`, false, '줄 없음'); return; }
  if (res.hidden) { undecide(`[${scr} ${w}] ${kase.k}`, '줄이 걸러지거나 접혀 보이지 않는다(상태 체크, 묶음 접힘)'); return; }
  for (const n of res.names) {
    const label = `${n.ck || kase.k} ${n.k}`;
    if (!n.found || !n.vis) { if (n.k === '계약명') skip(scr, w, label, '열 숨김(좁은 표, 펼침으로)'); else chk(scr, w, `${label} 이름 요소가 보인다`, false, n.found ? '안 보임' : '요소 없음'); continue; }
    if (CUT_OK.has(n.ck || kase.k)) chk(scr, w, `${label} 잘리면 전체 보기 길(title 또는 펼침)`, !n.cut || n.titled || extraTitled, `cut=${n.cut || '없음'}, title=${n.titled}, 펼침=${extraTitled}`);
    else chk(scr, w, `${label} 한 글자도 잘리지 않는다`, !n.cut && n.has && n.fullOk, `cut=${n.cut || '없음'}, 글자 "${n.text}"${n.fullOk ? '' : ', data-full 과 다름'}`);
  }
  const bad = (res.aux || []).filter((a) => a.cut && !a.titled).map((a) => `${a.cls} "${a.text}" (${a.cut})`);
  chk(scr, w, `${kase.k} 잘린 보조 칸에 title`, bad.length === 0, bad.join(' ; '));
}
async function judgeHeads(C, scr, w, rootSel) {
  const hs = await C.J(`__tf.heads(${S(rootSel)})`);
  const bad = hs.filter((x) => x.title !== x.label).map((x) => `${x.label}(title "${x.title}")`);
  chk(scr, w, '머리글 title = 라벨', hs.length > 0 && bad.length === 0, hs.length ? bad.join(', ') : '머리 칸 없음');
}

async function main() {
  let mt;
  try { mt = (await pageTargets()).find((x) => isMainUrl(x.url)); } catch (e) { stop2(`CDP(포트 ${PORT})에 붙지 못했다. 위젯을 TC_DEBUG_PORT=${PORT} 로 띄우고 로그인해 두세요. (${e.message})`); }
  if (!mt) stop2(`메인 창 page 대상이 없다(포트 ${PORT})`);
  M = await Cdp.attach(mt);
  try { num('SELECT COUNT(*) FROM project', 'DB 확인'); } catch (e) { stop2(e.message); }
  const env = await M.J(`({ healthy: ${healthy}, online: typeof dbOnline !== 'undefined' && dbOnline, locked: typeof editLocked === 'function' && editLocked(),
    fn: typeof openCatAdd === 'function' && typeof catAddOfficial === 'function' && typeof openAdminHub === 'function' && typeof pkOpen === 'function' && typeof pcOpenMembers === 'function' && typeof pcSetTab === 'function' && typeof atLoadMonth === 'function',
    me: (typeof currentUser !== 'undefined' && currentUser && currentUser.loginId) || '' })`);
  //  단계 B 셋째 걸음: openOfficialModal 은 관리 창 몫이라 메인 창에서는 입구(openAdminHub, core)만 본다. 공식 과제 창 함수는 관리 창에서 본다(openAdminForS3).
  if (!env.fn) stop2('앱 함수(openCatAdd, catAddOfficial, openAdminHub, pkOpen, pcOpenMembers, pcSetTab, atLoadMonth)가 없다. 낡은 빌드다');
  if (!env.me || !env.healthy || !env.online) stop2('위젯이 로그인, 정상 연결 상태가 아니다: ' + S(env));
  if (env.locked) stop2('편집 잠금 상태다(내 과제 넣기를 볼 수 없다)');
  if (num(`SELECT COUNT(*) FROM project WHERE project_name LIKE 'zzTF-%'`) || num(`SELECT COUNT(*) FROM customer WHERE name LIKE 'zzTF-%'`))
    stop2(`지난 실행의 zzTF 과제나 발주처가 남아 있다. 내 과제에서 빼고 지운 뒤 다시 돌리세요(SELECT id, uid FROM project WHERE project_name LIKE 'zzTF-%')`);
  const W = num(`SELECT user_id FROM app_user WHERE login_id=${qs(env.me)}`, 'W 번호');
  const sec = one('SELECT section_id FROM project WHERE is_active=1 GROUP BY section_id ORDER BY COUNT(*) DESC LIMIT 1', '구분 빌리기');
  if (!sec) stop2('과제 표가 비어 구분 번호를 빌릴 수 없다');
  const st = one('SELECT status_id FROM project WHERE is_active=1 AND status_id IS NOT NULL GROUP BY status_id ORDER BY COUNT(*) DESC LIMIT 1', '상태 빌리기');
  mkdirSync(SHOT_DIR, { recursive: true });
  console.log(`[loop-text-fit] seed=${SEED} tag=${TAG} W=${W} 폭 ${WIDTHS.join(', ')} 캡처 ${SHOT_DIR}`);
  await M.ev(TF_SRC);

  let custId = 0;
  const P = [];          // { k, name, ctr, id(project.id), uid, cid('db-'+uid) }
  const subbed = new Set();   // 이 루프가 내 과제에 넣은 cid
  const saved = {};      // 되돌릴 화면 상태
  const folded = { ca: [], off: [] };
  try {
    /* ── 심기 ── */
    custId = Number(sql(`INSERT INTO customer (name) VALUES (${qs(CUST_NAME)}); SELECT LAST_INSERT_ID();`, '가짜 발주처')[0][0]);
    if (!(custId > 0)) throw new Error('가짜 발주처 번호를 받지 못했다');
    for (let i = 0; i < CASES.length; i++) {
      const c = CASES[i], ctr = ctrOf(i).name;
      const id = Number(sql(`INSERT INTO project (section_id, customer_id, project_name, contract_name, common_name, start_date, end_date, status_id)
        VALUES (${Number(sec)}, ${custId}, ${qs(`${TAG} 가상 사업 ${c.k}`)}, ${qs(ctr)}, ${qs(c.name)}, '${D1.from}', '${D1.to}', ${st == null ? 'NULL' : Number(st)}); SELECT LAST_INSERT_ID();`, `가짜 과제 ${c.k}`)[0][0]);
      if (!(id > 0)) throw new Error(`가짜 과제 ${c.k} 번호를 받지 못했다`);
      const uid = one(`SELECT uid FROM project WHERE id=${id}`);
      P.push({ k: c.k, name: c.name, ctr, ctrK: ctrOf(i).k, id, uid, cid: 'db-' + uid });
    }
    note(`가짜 과제 ${P.map((p) => `${p.k}=${p.id}`).join(', ')}, 발주처 ${custId}`);
    await M.ev(`(hpost({ cmd: 'loadProjects' }), hpost({ cmd: 'loadCustomers' }), 1)`);
    if (!(await M.waitFor(`[${P.map((p) => S(p.cid)).join(',')}].every(id => !!dbCatalogById(id))`, 20000))) throw new Error('목록 다시 읽기(loadProjects)에 가짜 과제가 오지 않았다');
    for (const p of P.filter((x) => SUB.includes(x.k))) {
      const r = await M.ev(`catAddOfficial(${S(p.cid)})`);
      if (r) subbed.add(p.cid);
    }
    ok('심기: N1, N3, N5 를 내 과제에 넣고 저장했다', subbed.size === SUB.length && await M.waitFor(healthy, 20000)
      && num(`SELECT COUNT(*) FROM cal_category WHERE user_id=${W} AND project_uid IN (${P.filter((x) => SUB.includes(x.k)).map((x) => qs(x.uid)).join(',')})`) === SUB.length);
    const byK = Object.fromEntries(P.map((p) => [p.k, p]));
    //  묶음 접힘(세션 기억)에 가짜 과제의 구분이 있으면 잠시 편다(끝나면 되돌린다)
    const secName = await M.ev(`offSectionOf(dbCatalogById(${S(P[0].cid)}))`);
    folded.ca = await M.J(`(function(){ const had = caCollapsed.has(${S(secName)}); caCollapsed.delete(${S(secName)}); return had ? [${S(secName)}] : []; })()`);
    //  ★ 단계 B 셋째 걸음: offCollapsed 는 공식 과제 창(admin.js) 몫이다. 관리 창을 열고 그 창에서 편다.
    await openAdminForS3(P);
    if (AW) folded.off = await AW.J(`(function(){ const had = offCollapsed.has(${S(secName)}); offCollapsed.delete(${S(secName)}); return had ? [${S(secName)}] : []; })()`);

    /* ── 메인 창 화면들(폭마다 다시 연다) ── */
    saved.pc = await M.J(`({ tab: PCAL.tab, sel: PCAL.sel, view: PCAL.view, anchor: PCAL.anchor, key: pcPrefsKey(), raw: (function(){ try { return localStorage.getItem(pcPrefsKey()); } catch (_) { return null; } })() })`);
    saved.att = await M.J(`({ anchor: ATT.anchor, kind: ATT.kind || 'day' })`);
    for (const w of WIDTHS) {
      console.log(`\n[폭 ${w}]`);
      await setWidth(M, w);

      // S1 과제 추가 창 공식 탭
      {
        const scr = 's1-catadd';
        await M.ev(`(openCatAdd('off'), 1)`);
        const shown = await M.waitFor(`__caShown === 'add' && !!document.querySelector('#caList .dt-list')`, 10000);
        if (!shown) undecide(`[${scr} ${w}] 표`, '과제 추가 창 표가 그려지지 않았다');
        else {
          await M.ev('__tf.settle()');
          note(`${scr} ${w}: 좁은 표(dt-nw) ${await M.ev(`!!document.querySelector('#caList .dt-list.dt-nw')`)}, 계약기간 칸 "${await M.ev(`(function(){ const e = document.querySelector('#caList .dt-r[data-id="${P[0].cid}"] .ca-c-per'); return e ? __tf.txt(e) : '(안 보임)'; })()`)}"`);
          for (const p of P) {
            const ck = P.find((x) => x.name === p.ctr);
            const res = await M.J(`__tf.row('#caList', ${S(p.cid)}, [{ k: '과제', sels: ['.cat-nm'], full: ${S(p.name)} }, { k: '계약명', ck: ${S(p.ctrK)}, sels: ['.ca-c-ctr .dt-l2', '.ca-c-ctr'], full: ${S(p.ctr)} }], '.ca-act')`);
            //  계약명 N6 는 펼침의 계약명에 전체가 있으면 된다(이름 칸 title 이 없을 때)
            let xHas = false;
            if (ck && CUT_OK.has(p.ctrK) && res && res.names && res.names[1] && res.names[1].cut && !res.names[1].titled) {
              xHas = await M.ev(`(async function(){ const r = document.querySelector('#caList .dt-r[data-id="${p.cid}"]'); if (!r) return false; r.click(); await __tf.settle();
                const x = document.querySelector('#caList .dt-x[data-x="${p.cid}"]'); const has = !!x && !x.hidden && x.innerText.includes(${S(p.ctr)}); r.click(); await __tf.settle(); return has; })()`);
            }
            judgeRow(scr, w, p, res, xHas);
          }
          await judgeHeads(M, scr, w, '#caList');
          await shot(M, scr, w);
          await stabilityS1(scr, w, byK[ADD_TRY], subbed);
        }
        await M.ev(`(closeModal('#catAddModal'), 1)`);
      }

      // S2 관심 과제 추가(보기 모드). 일정 없는 과제 숨김(열 때마다 켜짐)을 끈다
      {
        const scr = 's2-watch';
        await M.ev(`(openCatAdd('watch'), 1)`);
        const ready = await M.waitFor(`CAW.status === 'ok' && __caShown === 'watch' && !!document.querySelector('#caList .dt-list')`, 20000);
        if (!ready) undecide(`[${scr} ${w}] 표`, '관심 과제 추가 표가 그려지지 않았다: ' + S(await M.J(`({ st: CAW.status, err: CAW.err })`)));
        else {
          await M.ev(`(function(){ const c = document.getElementById('caOnlyAct'); if (c && c.checked) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } document.querySelectorAll('#caStChecks input[type=checkbox]').forEach(x => { if (!x.checked) { x.checked = true; x.dispatchEvent(new Event('change', { bubbles: true })); } }); return 1; })()`);   // 보기 모드는 상태 기본 거르기가 달라 가짜 과제가 숨는다(12/11 1차 판정 불가 18): 상태를 모두 켠다
          await M.ev('__tf.settle()');
          note(`${scr} ${w}: 좁은 표(dt-nw) ${await M.ev(`!!document.querySelector('#caList .dt-list.dt-nw')`)}`);
          for (const p of P) judgeRow(scr, w, p, await M.J(`__tf.row('#caList', ${S(p.cid)}, [{ k: '과제', sels: ['.cat-nm'], full: ${S(p.name)} }], '.ca-act')`));
          await judgeHeads(M, scr, w, '#caList');
          await shot(M, scr, w);
        }
        await M.ev(`(closeModal('#catAddModal'), 1)`);
      }

      // S3 공식 과제 창
      //  ★ 단계 B 셋째 걸음: 공식 과제 창은 관리 창에만 있다. 관리 창 대상(AW)에서 같은 폭으로 잰다(판정 그대로).
      {
        const scr = 's3-official';
        if (!AW) undecide(`[${scr} ${w}] 표`, '관리 창을 열지 못해 공식 과제 창을 볼 수 없다(판정 없음): ' + awWhy);
        else {
          await setWidth(AW, w);
          await AW.ev(`(openOfficialModal(), 1)`);
          const ready = await AW.waitFor(`!document.getElementById('officialModal').classList.contains('hidden') && !!document.querySelector('#offList .dt-list')`, 10000);
          if (!ready) undecide(`[${scr} ${w}] 표`, '공식 과제 창 표가 그려지지 않았다');
          else {
            await AW.ev('__tf.settle()');
            note(`${scr} ${w}: 좁은 표(dt-nw) ${await AW.ev(`!!document.querySelector('#offList .dt-list.dt-nw')`)}`);
            for (const p of P) {
              const res = await AW.J(`__tf.row('#offList', ${S(p.cid)}, [{ k: '통상명칭', sels: ['.off-nm .dt-l2', '.off-nm'], full: ${S(p.name)} }], '.off-more, .off-c-grip')`);
              let dHas = false;
              if (CUT_OK.has(p.k)) dHas = await AW.ev(`(async function(){ offSelect(${S(p.cid)}); await __tf.settle(); const d = document.getElementById('offDetail'); const has = !!d && d.innerText.includes(${S(p.name)}); offSelect(null); return has; })()`);
              judgeRow(scr, w, p, res, dHas);
            }
            await judgeHeads(AW, scr, w, '#offList');
            await shot(AW, scr, w);
          }
          await AW.ev(`(closeModal('#officialModal'), 1)`);
          await clearWidth(AW);
        }
      }

      // S6 과제 탭 주간 표
      {
        const scr = 's6-project';
        await M.ev(`(pcSetTab('project', { force: true }), 1)`);
        const subs = P.filter((x) => SUB.includes(x.k));
        const ready = await M.waitFor(`${pcIdle} && [${subs.map((x) => S(x.uid)).join(',')}].every(u => PCAL.projects.some(p => p.projectUid === u))`, 20000);
        if (!ready) undecide(`[${scr} ${w}] 과제 탭`, '과제 목록에 내 과제(N1, N3, N5)가 오지 않았다: ' + S(await M.J(`({ loaded: PCAL.loaded, err: PCAL.bootErr || PCAL.loadErr || '' })`)));
        else {
          await M.ev(`(async function(){ PCAL.sel = [${subs.map((x) => S(x.uid)).join(',')}]; PCAL.view = 'week'; PCAL.anchor = todayYmd(); pcRender(); await pcLoad(); await __tf.settle(); return 1; })()`);
          await M.waitFor(pcIdle, 15000);
          for (const p of subs) {
            const r = await M.J(`(function(){ const c = document.querySelector('#pcView .pc-wcells[data-proj="${p.uid}"]'); const nmBox = c && c.previousElementSibling; const e = nmBox && nmBox.querySelector('.pc-wpn');
              if (!e) return null; try { e.scrollIntoView({ block: 'center' }); } catch (_) {} const o = __tf.name(e, ${S(p.name)}); o.hn = nmBox.getBoundingClientRect().height; o.hc = c.getBoundingClientRect().height; return o; })()`);
            if (!r) { chk(scr, w, `${p.k} 주간 표 이름 칸이 있다`, false, '.pc-wpn 없음'); continue; }
            chk(scr, w, `${p.k} 주간 표 이름(.pc-wpn) 한 글자도 잘리지 않는다`, r.vis && !r.cut && r.has, `cut=${r.cut || '없음'}, 글자 "${r.text}"`);
            chk(scr, w, `${p.k} 주간 표 이름 칸과 일정 칸 높이가 같다`, Math.abs(r.hn - r.hc) <= 1, `${r.hn} / ${r.hc}`);
          }
          skip(scr, w, '묶음 머리(.pc-dl-nm)', '그날 일정이 있어야 뜬다(이 루프는 과제 일정을 만들지 않는다)');
          await shot(M, scr, w);
        }
        await M.ev(`(pcSetTab(${S(saved.pc.tab)}, { quiet: true }), 1)`);
      }

      // S7 사람 고르기, 참여자 명단
      {
        const scr = 's7-picker';
        skip(scr, w, 'P1 긴 소속 가짜 사용자', '사용자를 만들어야 한다(구성원 편집 화면 길, loop-org-title). 있는 사용자로만 본다');
        await M.ev(`(function(){ const b = document.getElementById('btnPeerPick'); const o = (b && b.getBoundingClientRect().width > 0) ? b : document.getElementById('btnMore'); pkOpen('top', o); return 1; })()`);
        const loaded = await M.waitFor(`!!__pk && __pk.status !== 'loading'`, 15000);
        let rows = 0;
        if (loaded) {
          rows = await M.ev(`[].filter.call(document.querySelectorAll('#peerPicker .pk-line > b'), __tf.vis).length`);
          if (!rows) { await M.ev(`(pkSetTab('org'), 1)`); await M.ev('__tf.settle()'); rows = await M.ev(`[].filter.call(document.querySelectorAll('#peerPicker .pk-line > b'), __tf.vis).length`); }
        }
        if (!loaded || !rows) undecide(`[${scr} ${w}] 사람 고르기`, loaded ? '보이는 사람 줄이 없다' : '명부를 읽지 못했다');
        else {
          const r = await M.J(`(function(){ const L = [].filter.call(document.querySelectorAll('#peerPicker .pk-line > b'), __tf.vis).slice(0, 40);
            const cutN = L.map(b => ({ t: __tf.txt(b), c: __tf.cut(b) })).filter(x => x.c);
            const ax = [].filter.call(document.querySelectorAll('#peerPicker .pk-org, #peerPicker .pk-line .git-opt'), __tf.vis).slice(0, 60).map(__tf.aux).filter(a => a.cut && !a.titled);
            return { n: L.length, cutN, ax }; })()`);
          chk(scr, w, `사람 고르기 이름 ${r.n}줄 잘리지 않는다`, r.cutN.length === 0, r.cutN.map((x) => `${x.t}(${x.c})`).join(', '));
          chk(scr, w, '사람 고르기 잘린 소속, 직급에 title', r.ax.length === 0, r.ax.map((a) => `${a.cls} "${a.text}"`).join(' ; '));
          await shot(M, scr, w);
        }
        await M.ev(`(function(){ try { pkClose(false); } catch (_) {} return 1; })()`);
        //  참여자 명단(N1, 나는 내 과제로 넣었으니 적어도 한 줄)
        const p1 = byK.N1;
        await M.ev(`(pcOpenMembers(${S(p1.uid)}, { name: ${S(p1.name)}, members: 1 }), 1)`);
        const mOk = await M.waitFor(`PCAL.mb.status === 'ok' || PCAL.mb.status === 'error'`, 15000);
        const m = mOk ? await M.J(`(function(){ const L = [].filter.call(document.querySelectorAll('#pcMembersModal .pcm-nm'), __tf.vis);
          return { st: PCAL.mb.status, n: L.length, cutN: L.map(e => ({ t: __tf.txt(e), c: __tf.cut(e) })).filter(x => x.c),
            ax: [].filter.call(document.querySelectorAll('#pcMembersModal .pcm-title'), __tf.vis).map(__tf.aux).filter(a => a.cut && !a.titled) }; })()`) : null;
        if (!m || m.st !== 'ok' || !m.n) undecide(`[${scr} ${w}] 참여자 명단`, m ? `상태 ${m.st}, 줄 ${m.n}` : '명단을 읽지 못했다');
        else {
          chk(scr, w, `참여자 명단 이름(.pcm-nm) ${m.n}줄 잘리지 않는다`, m.cutN.length === 0, m.cutN.map((x) => `${x.t}(${x.c})`).join(', '));
          chk(scr, w, '참여자 명단 잘린 직급에 title', m.ax.length === 0, m.ax.map((a) => `"${a.text}"`).join(' ; '));
          await shot(M, `${scr}-members`, w);
        }
        await M.ev(`(function(){ try { closeModal('#pcMembersModal'); } catch (_) {} return 1; })()`);
      }
    }
    await clearWidth(M);

    /* ── S5 근태 일간 편집 블록(근태 창) ── */
    await attendPhase(byK, saved);
  } finally {
    /* ── 정리 ── */
    try { await clearWidth(M); } catch (_) { }
    try { await unhover(M); } catch (_) { }
    try {
      await M.ev(`(function(){ try { closeModal('#catAddModal'); } catch (_) {} try { closeModal('#pcMembersModal'); } catch (_) {} try { if (__pk) pkClose(false); } catch (_) {} return 1; })()`);
    } catch (_) { }
    //  단계 B 셋째 걸음: 관리 창(공식 과제 창, 묶음 접힘, __tf)을 되돌리고 이 루프가 열었으면 닫는다
    await closeAdminForS3(folded);
    await closeAttend();
    //  탭과 과제 탭, 근태 탭 상태
    if (saved.pc) {
      try {
        await M.ev(`(function(){ ${saved.att ? `ATT.anchor = ${S(saved.att.anchor ?? null)}; ATT.kind = ${S(saved.att.kind || 'day')};` : ''}
          PCAL.sel = ${S(saved.pc.sel)}; PCAL.view = ${S(saved.pc.view)}; PCAL.anchor = ${S(saved.pc.anchor)};
          pcSetTab(${S(saved.pc.tab)}, { quiet: true });
          try { const k = ${S(saved.pc.key)}; if (k) { if (${S(saved.pc.raw)} == null) localStorage.removeItem(k); else localStorage.setItem(k, ${S(saved.pc.raw)}); } } catch (_) {}
          return 1; })()`);
      } catch (e) { ok('정리: 탭 상태 되돌리기', false, e.message); }
    }
    try {
      await M.ev(`(function(){ ${S(folded.ca)}.forEach(s => caCollapsed.add(s)); return 1; })()`);   // offCollapsed 는 closeAdminForS3 가 관리 창에서 되돌린다
    } catch (_) { }
    //  내 과제에서 빼기(앱) → 저장 기다림 → SQL 확인
    let leftSub = -1;
    if (P.length) {
      try {
        await M.ev(`(function(){ let n = 0; [${P.map((p) => S(p.cid)).join(',')}].forEach(id => { if (state.categories.some(c => c.id === id) && unsubscribeDbCat(id)) n++; });
          if (n) { save(); renderAll(); try { renderCatModal(); } catch (_) {} } return n; })()`);
        await M.waitFor(healthy, 20000);
        leftSub = num(`SELECT COUNT(*) FROM cal_category WHERE project_uid IN (${P.map((p) => qs(p.uid)).join(',')})`);
        ok('정리: 가짜 과제가 내 과제(cal_category)에 남지 않았다', leftSub === 0, `남은 줄 ${leftSub}`);
      } catch (e) { ok('정리: 내 과제에서 빼기', false, e.message); }
    }
    if (P.length && leftSub === 0) {
      try {
        sql(`DELETE FROM project WHERE id IN (${P.map((p) => p.id).join(',')}) AND project_name LIKE ${qs(TAG + '%')}`, '가짜 과제 지우기');
      } catch (e) { ok('정리: 가짜 과제 지우기', false, e.message); }
    } else if (P.length) note(`내 과제가 남아 가짜 과제를 지우지 않았다. 위젯에서 빼고 다음을 돌리세요: DELETE FROM project WHERE project_name LIKE '${TAG}%'`);
    if (custId > 0) {
      try {
        if (!num(`SELECT COUNT(*) FROM project WHERE customer_id=${custId}`)) sql(`DELETE FROM customer WHERE customer_id=${custId} AND name LIKE ${qs(TAG + '%')}`, '가짜 발주처 지우기');
      } catch (e) { ok('정리: 가짜 발주처 지우기', false, e.message); }
    }
    try {
      const left = num(`SELECT (SELECT COUNT(*) FROM project WHERE project_name LIKE ${qs(TAG + '%')}) + (SELECT COUNT(*) FROM customer WHERE name LIKE ${qs(TAG + '%')})`);
      ok('정리: 가짜 과제와 발주처가 남지 않았다', left === 0, `남은 줄 ${left}`);
    } catch (e) { ok('정리: 남은 줄 확인', false, e.message); }
    try { await M.ev(`(hpost({ cmd: 'loadProjects' }), hpost({ cmd: 'loadCustomers' }), 1)`); } catch (_) { }
    try { await M.ev(`(function(){ delete window.__tf; return 1; })()`); } catch (_) { }
  }
}

/* ── 관리 창(단계 B 셋째 걸음): 공식 과제 창은 관리 창 문서에만 있다 ──
 *  메인 창의 입구(openAdminHub)로 연다. 이미 떠 있으면 앞으로 가져올 뿐이고 끝에 닫지 않는다. 허브는 내리고 단독 흐름으로 연다.
 *  관리 창이 가짜 과제를 받을 때까지(loadProjects) 기다린다. 못 열면 AW = null, awWhy 에 까닭(s3-official 판정 불가). */
async function openAdminForS3(P) {
  try {
    const pre = await waitAdminTarget(PORT, { timeout: 300 });
    await M.ev(`(openAdminHub('projects'), 1)`);
    const t = await waitAdminTarget(PORT, { timeout: 20000 });
    if (!t || !isAdminWinUrl(t.url)) throw new Error('관리 창(?win=admin)이 뜨지 않았다. 로그인 계정이 관리자인지 확인');
    awOpened = !pre;
    AW = await Cdp.attach(t);
    for (let i = 0; i < 100 && !(await AW.ev(ADMIN_HUB_OPEN_JS)); i++) await sleep(150);
    await AW.ev(HIDE_HUB_JS);
    await AW.ev(`(function(){ try { closeModal('#officialModal'); } catch (_) {} return 1; })()`);
    if (!(await AW.ev(`typeof openOfficialModal === 'function' && typeof offSelect === 'function' && typeof offCollapsed !== 'undefined'`))) throw new Error('관리 창에 openOfficialModal, offSelect, offCollapsed 가 없다');
    await AW.ev(`(hpost({ cmd: 'loadProjects' }), hpost({ cmd: 'loadCustomers' }), 1)`);
    if (!(await AW.waitFor(`[${P.map((p) => S(p.cid)).join(',')}].every(id => !!dbCatalogById(id))`, 20000))) throw new Error('관리 창의 목록에 가짜 과제가 오지 않았다');
    await AW.ev(TF_SRC);
    note(`관리 창 대상 ${t.url}${awOpened ? '(이 루프가 열었다)' : '(이미 떠 있었다)'}`);
  } catch (e) {
    awWhy = e.message;
    note('관리 창을 쓰지 못한다. s3-official 은 판정 불가: ' + e.message);
    try { AW && AW.close(); } catch (_) { }
    AW = null;
  }
}
async function closeAdminForS3(folded) {
  if (!AW || AW.closed) { AW = null; return; }
  try { await clearWidth(AW); } catch (_) { }
  try {
    await AW.ev(`(function(){ try { closeModal('#officialModal'); } catch (_) {} ${S((folded && folded.off) || [])}.forEach(s => offCollapsed.add(s)); try { delete window.__tf; } catch (_) {} return 1; })()`);
  } catch (_) { }
  if (awOpened) { try { await closeAdminWindow(PORT, (e) => AW.ev(e)); } catch (_) { } }
  try { AW.close(); } catch (_) { }
  AW = null;
}

/* ── S1 줄 높이(원칙 5): 마우스 올림, [추가], 찾기, 정렬, 펼침 앞뒤로 같은 줄의 높이가 같다 ── */
async function stabilityS1(scr, w, p, subbed) {
  const rowSel = `#caList .dt-r[data-id="${p.cid}"]`;
  const H = () => M.ev(`__tf.h(${S(rowSel)})`);
  const settle = () => M.ev('__tf.settle()');
  const same = (a, b) => a > 0 && b > 0 && Math.abs(a - b) <= 0.5;
  await M.ev(`(function(){ const r = document.querySelector(${S(rowSel)}); if (r) r.scrollIntoView({ block: 'center' }); return 1; })()`);
  await settle();
  const h0 = await H();
  if (!(h0 > 0)) { undecide(`[${scr} ${w}] 줄 높이`, `${p.k} 줄이 보이지 않는다`); return; }
  // 마우스 올림
  if (await hover(M, `${rowSel} .cat-nm`)) { chk(scr, w, `줄 높이: 마우스 올림 (${p.k})`, same(h0, await H()), `${h0} → ${await H()}`); await unhover(M); await settle(); }
  // [추가] → ✓ 내 과제(보고 나면 바로 뺀다)
  const clicked = await M.ev(`(function(){ const b = document.querySelector(${S(rowSel + ' [data-caadd]')}); if (!b) return false; b.click(); return true; })()`);
  if (!clicked) undecide(`[${scr} ${w}] 줄 높이: [추가]`, `${p.k} 줄에 [추가] 단추가 없다(이미 내 과제)`);
  else {
    subbed.add(p.cid);
    await M.waitFor(`!!document.querySelector(${S(rowSel + ' .ca-have')})`, 5000);
    await settle();
    const h1 = await H();
    chk(scr, w, `줄 높이: [추가] 뒤 ✓ 내 과제 (${p.k})`, same(h0, h1), `${h0} → ${h1}`);
    await M.waitFor(healthy, 20000);
    await M.ev(`(function(){ if (unsubscribeDbCat(${S(p.cid)})) { save(); renderAll(); try { renderCatModal(); } catch (_) {} } try { caAddTable().update(${S(p.cid)}); } catch (_) {} return 1; })()`);
    await M.waitFor(healthy, 20000);
    subbed.delete(p.cid);
    await settle();
  }
  // 찾기(가짜 과제만 남는 글자)
  await M.ev(`(function(){ const s = document.getElementById('caSearch'); s.value = ${S(TAG)}; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await settle();
  const h2 = await H();
  chk(scr, w, `줄 높이: 찾기 (${p.k})`, same(h0, h2), `${h0} → ${h2}`);
  await M.ev(`(function(){ const s = document.getElementById('caSearch'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
  await settle();
  chk(scr, w, `줄 높이: 찾기 지운 뒤 (${p.k})`, same(h0, await H()), `${h0} → ${await H()}`);
  // 정렬(첫 정렬 머리) 하고 기본으로 되돌리기
  const key = await M.ev(`(function(){ const b = document.querySelector('#caList .dt-h .sort-h[data-sort]'); if (!b) return ''; const k = b.dataset.sort; b.click(); return k; })()`);
  if (!key) undecide(`[${scr} ${w}] 줄 높이: 정렬`, '정렬 머리가 없다');
  else {
    await settle();
    const h3 = await H();
    chk(scr, w, `줄 높이: 정렬 ${key} (${p.k})`, same(h0, h3), `${h0} → ${h3}`);
    for (let i = 0; i < 3; i++) {
      const done = await M.ev(`(function(){ const b = document.querySelector('#caList .dt-h .sort-h[data-sort="${key}"]'); const c = b && b.closest('[role=columnheader]'); const a = c ? c.getAttribute('aria-sort') : 'none'; if (!a || a === 'none') return true; b.click(); return false; })()`);
      if (done) break;
      await settle();
    }
    await settle();
    chk(scr, w, `줄 높이: 정렬 되돌린 뒤 (${p.k})`, same(h0, await H()), `${h0} → ${await H()}`);
  }
  // 펼침과 접힘
  await M.ev(`(function(){ const r = document.querySelector(${S(rowSel)}); if (r) { r.scrollIntoView({ block: 'center' }); r.click(); } return 1; })()`);
  await settle();
  const open = await M.ev(`(function(){ const r = document.querySelector(${S(rowSel)}); return !!r && r.getAttribute('aria-expanded') === 'true'; })()`);
  const h4 = await H();
  if (!open) undecide(`[${scr} ${w}] 줄 높이: 펼침`, '줄을 눌러도 펼쳐지지 않았다');
  else chk(scr, w, `줄 높이: 펼침 (${p.k})`, same(h0, h4), `${h0} → ${h4}`);
  await M.ev(`(function(){ const r = document.querySelector(${S(rowSel)}); if (r && r.getAttribute('aria-expanded') === 'true') r.click(); return 1; })()`);
  await settle();
  chk(scr, w, `줄 높이: 접은 뒤 (${p.k})`, same(h0, await H()), `${h0} → ${await H()}`);
}

/* ── 근태 창 ── */
const HIDDEN_JS = `(document.visibilityState === 'hidden' && document.documentElement.classList.contains('at-idle') && typeof ATE === 'object' && !ATE.p)`;
const LOOP_KEYS_JS = `(function(){ const a = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('tc_attDraft:') === 0 && k.indexOf(':2099-') > 0) a.push(k); } return a; })()`;
const DROP_KEYS_JS = `(function(){ const a = ${LOOP_KEYS_JS}; a.forEach(function(k){ localStorage.removeItem(k); });
  if (typeof __attDraftMem !== 'undefined') [...__attDraftMem.keys()].forEach(function(k){ if (k.indexOf(':2099-') > 0) __attDraftMem.delete(k); }); return a.length; })()`;
async function attendTargets() { try { return (await pageTargets()).filter((x) => isAttendUrl(x.url)); } catch (_) { return []; } }
async function isShown(t) {
  let c = null;
  try { c = (A && !A.closed && A.targetId === t.id) ? A : await Cdp.attach(t); return !(await c.ev(HIDDEN_JS)); } catch (_) { return false; } finally { if (c && c !== A) c.close(); }
}
async function attendPhase(byK, saved) {
  const scr = 's5-attend';
  for (const t of await attendTargets()) if (await isShown(t)) { undecide(`[${scr}]`, '근태 창이 떠 있다(쓰던 글을 건드리지 않으려고 보지 않는다). 닫고 다시 돌리세요'); return; }
  const subs = SUB.map((k) => byK[k]);
  await M.ev(`(function(){ if (ATT.screen === 'wedit') ATT.screen = 'month'; ATT.kind = 'day'; return 1; })()`);
  await M.ev(`(pcSetTab('attend', { force: true }), 1)`);
  await M.waitFor(`!ATT.loading`, 15000);
  await M.ev(`(async function(){ ATT.anchor = '2099-12-01'; await atLoadMonth(); return 1; })()`);
  const c = await M.ev(`(function(){ const c = document.querySelector('#atGrid .at-day[data-date="${AD}"]'); if (!c) return 'nocell'; c.click(); return 'ok'; })()`);
  if (c !== 'ok') { undecide(`[${scr}] 근태 창 열기`, `근태 달력에 ${AD} 칸이 없다`); return; }
  let t = null;
  for (let i = 0; i < 100 && !t; i++) { t = (await attendTargets())[0] || null; if (!t) await sleep(200); }
  if (!t) { undecide(`[${scr}] 근태 창`, '근태 창 대상이 뜨지 않았다'); return; }
  A = await Cdp.attach(t);
  if (!(await A.waitFor(`typeof ATE === 'object' && ATE.date === ${S(AD)} && !ATE.navPending && !document.getElementById('atEd').classList.contains('busy')`, 20000))) { undecide(`[${scr}] 근태 창`, '그 날짜로 열리지 않았다'); return; }
  await A.ev(TF_SRC);
  //  블록을 모두 ✕ 로 지우고 [+ 과제 추가] 메뉴로 N1, N3, N5 를 더한다(실제 처리기, 보내지 않는다)
  const set = await A.ev(`(function(){
    let guard = 50; while (ATE.blocks.length && guard--) { const x = document.querySelector('#atBlocks [data-bx="0"]'); if (!x) break; x.click(); }
    const L = ${S(subs.map((p) => p.name))}; const miss = [];
    for (let i = 0; i < L.length; i++) {
      if (document.getElementById('atAddMenu').classList.contains('hidden')) document.getElementById('atAdd').click();
      const it = [].find.call(document.querySelectorAll('#atAddList [data-addname]'), function(b){ return b.dataset.addname === L[i] || b.dataset.addname.indexOf(L[i]) >= 0; });
      if (!it) { miss.push(L[i]); continue; } if (it.getAttribute('aria-checked') !== 'true') it.click();
    }
    if (!document.getElementById('atAddMenu').classList.contains('hidden')) document.getElementById('atAddDone').click();
    return miss.length ? 'miss:' + miss.join('|') : 'ok'; })()`);
  if (set !== 'ok') { undecide(`[${scr}] 블록 만들기`, `과제 추가 목록에 없다: ${set}`); return; }
  for (const w of WIDTHS) {
    await setWidth(A, w);
    for (const p of subs) {
      const r = await A.J(`(function(){ const b = [].find.call(document.querySelectorAll('#atBlocks .at-blk[data-bi] .at-bn'), function(e){ return __tf.txt(e).indexOf(${S(p.name.slice(0, 6))}) >= 0 || (e.title || '').indexOf(${S(p.name)}) >= 0; });
        if (!b) return null; try { b.scrollIntoView({ block: 'center' }); } catch (_) {} const o = __tf.name(b, ${S(p.name)}); const blk = b.closest('.at-blk'); o.bi = blk ? blk.dataset.bi : ''; return o; })()`);
      if (!r) { chk(scr, w, `${p.k} 블록 머리(.at-bn)가 있다`, false, '없음'); continue; }
      chk(scr, w, `${p.k} 블록 머리 이름(.at-bn) 한 글자도 잘리지 않는다`, r.vis && !r.cut && r.has, `cut=${r.cut || '없음'}, 글자 "${r.text}"`);
      const hSel = `#atBlocks .at-blk[data-bi="${r.bi}"] .at-bh`;
      const h0 = await A.ev(`__tf.h(${S(hSel)})`);
      await hover(A, `${hSel} .at-bn`);
      const h1 = await A.ev(`__tf.h(${S(hSel)})`);
      await unhover(A); await A.ev('__tf.settle()');
      chk(scr, w, `${p.k} 블록 머리(.at-bh) 높이가 마우스 올림 앞뒤로 같다`, h0 > 0 && Math.abs(h0 - h1) <= 0.5, `${h0} → ${h1}`);
    }
    await shot(A, scr, w);
  }
  await clearWidth(A);
}
//  근태 창을 닫는다(정리). 2099 임시 저장 키를 두 창에서 지우고, 글을 내려 놓고 window.close()(호스트가 숨긴다)
async function closeAttend() {
  try { if (M && !M.closed) await M.ev(DROP_KEYS_JS); } catch (_) { }
  if (!A || A.closed) return;
  try { await clearWidth(A); } catch (_) { }
  try {
    await A.ev(`(function(){ const hid = ${HIDDEN_JS};
      if (!hid) { try { ATE.armed = false; ATE.sending = false; clearTimeout(ATE.wd); clearTimeout(ATE.timer); ATE.timer = null; ATE.p = null; } catch (_) {} }
      ${DROP_KEYS_JS}; try { delete window.__tf; } catch (_) {}
      if (!hid) { try { window.close(); } catch (_) {} } return 1; })()`);
  } catch (_) { }
  await sleep(800);
  let shownLeft = false;
  for (const t of await attendTargets()) if (await isShown(t)) shownLeft = true;
  ok('정리: 근태 창을 닫았고 2099 임시 저장 키가 없다', !shownLeft && (await M.J(LOOP_KEYS_JS)).length === 0);
  A.close();
}

function summary() {
  console.log('\n요약(화면 x 폭: 통과/실패/건너뜀, 실패 항목)');
  const scrs = [...new Set([...CELL.keys()].map((k) => k.split('@')[0]))];
  for (const s of scrs) for (const w of WIDTHS) {
    const c = CELL.get(`${s}@${w}`); if (!c) continue;
    console.log(`  ${s.padEnd(18)} ${String(w).padStart(4)}  ${c.p}/${c.f}/${c.s}${c.bad.length ? '  ' + c.bad.join(', ') : ''}`);
  }
}

const watchdog = setTimeout(() => { console.error('[판정 없음] 루프가 10분 안에 끝나지 않았다'); process.exit(2); }, 600000);
main().then(() => {
  clearTimeout(watchdog);
  try { M && M.close(); } catch (_) { }
  summary();
  console.log(`\n${pass} 통과 / ${fail} 실패 / ${und} 판정 불가 / ${skipN} 건너뜀`);
  process.exit(fail ? 1 : und ? 2 : pass ? 0 : 2);
}, (e) => {
  clearTimeout(watchdog);
  try { M && M.close(); } catch (_) { }
  summary();
  console.error('[실패] ' + (e && e.stack || e));
  process.exit(fail ? 1 : 2);
});
