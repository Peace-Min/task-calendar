#!/usr/bin/env node
/* ============================================================================
 *  tests/loop-leave.mjs: 휴가 계산기 실DB 루프 (docs/LEAVE-CALC.md 5절, 2026-12-09)
 * ----------------------------------------------------------------------------
 *  디버그 위젯(TC_DEBUG_PORT=9222)에 붙어 휴가 계산기를 실제 DB 로 돌린다. 쓰기는 앱의 호스트 명령과 화면으로, 확인과 정리는 root mysql 로 한다.
 *  ★ 로그인은 netcus 를 거치므로 시험 계정으로 갈아탈 수 없다. 위젯에 로그인한 사람(W)의 기록을 쓴다.
 *    그래서 쓰기 대부분은 아무도 쓰지 않는 먼 해(2099)에서 하고, 올해는 화면에서 넣고 지우는 직접 보정 한 줄과 전체 일수 바꾸기만 하며 끝나면 되돌린다.
 *  전제: DB 구조 27(cal_leave_year, cal_leave_adjust), W 의 2099 년 휴가 기록과 2099-05-01, 2099-05-02 일간 보고가 없다.
 *  만드는 것: 2099 년 전체 일수 한 줄, 내용이 zzLV-<seed> 로 시작하는 직접 보정 줄 몇 개, 2099-05-01(휴가)과 2099-05-02(반차) 일간 보고 두 줄.
 *  보는 것:
 *    L1 단추 글자 "휴가 사용/전체"가 SQL 로 센 올해 값과 같다(전체는 행이 없으면 12)
 *    L2 2099 읽기: 행이 없으면 전체 12(totalSet 거짓), 사용 0, 줄 없음
 *    L3 전체 저장: 15.5 를 넣고 16 으로 바꾸면 DB 에 한 줄 16, 회신의 전체와 totalSet
 *    L4 직접 보정 넣기: DB 에 한 줄(날짜, 일수 -1.5, 내용), 회신의 사용 -1.5. 틀린 값(일수 0, 31, 다른 해 날짜, 41자 내용, 전체 100, 해 1999)은 invalid 로 거절하고 DB 는 그대로
 *    L5 근태: 2099 일간 보고 휴가 '6' 과 반차 '12' 를 넣으면 사용이 1.5 늘고 줄 둘(출처 근태)이 생긴다
 *    L6 보정 지우기: 키 칸(adj_no, user_id)으로 지워지고 두 번 지워도 ok(멱등)
 *    L7 화면(올해): 팝오버를 열면 전체, 사용, 남음이 L1 과 같다. 입력 줄로 보정을 넣으면 DB 와 단추가 바뀌고, ✕ 로 지우면 되돌아간다.
 *       전체 칸을 바꾸면 DB 에 적히고 단추가 바뀐다(끝나면 원래 값 또는 행 없음으로 되돌린다)
 *    L8 따로 뜬 창(열람 창, 관리 창, 근태 창)이 열려 있으면 그 창에는 휴가 단추가 없다(열린 창이 없으면 건너뜀)
 *  정리(finally): 이 루프의 보정 줄(내용 zzLV-<seed>), 2099 전체 일수 줄, 2099 일간 보고 두 줄을 키 조건 DELETE 로 지우고, 올해 전체 일수를 되돌린다.
 *  실행: TC_TEST_DB_ADMIN_PW=… node tests/loop-leave.mjs [--port=9222] [--seed=N]
 *  종료코드: 0 통과, 1 실패, 2 판정 없음(전제 불충족, 초록 아님)
 * ==========================================================================*/
import { spawnSync } from 'node:child_process';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const PORT = Number(process.env.TC_DEBUG_PORT || arg('port', '9222'));
const SEED = arg('seed', String(Date.now() % 100000));
const TAG = `zzLV-${SEED}`;
const MYSQL = process.env.TC_TEST_MYSQL || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe';
const DBUSER = process.env.TC_TEST_DB_ADMIN_USER || 'root';
const PW = process.env.TC_TEST_DB_ADMIN_PW || '';
const DB = process.env.TC_TEST_DB_NAME || 'taskcalendar';
const FAR = 2099;
const FAR_DAYS = ['2099-05-01', '2099-05-02'];
const DEFAULT_TOTAL = 12;   // LeaveRules.DefaultTotal, 웹 LEAVE_DEFAULT_DAYS

let pass = 0, fail = 0, und = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log(`  ✓ ${n}${d ? ': ' + d : ''}`); } else { fail++; console.log(`  ✗ ${n}${d ? ': ' + d : ''}`); } };
const undecide = (n, d) => { und++; console.log(`  ? ${n}: 판정 불가, ${d}`); };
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

/* ── 최소 CDP ── */
let ws, id = 0; const pend = new Map();
let pages = [];
async function connect() {
  try { pages = await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(4000) })).json(); } catch { return false; }
  const p = (pages || []).find((x) => x.type === 'page' && x.webSocketDebuggerUrl && /tcapp\.local/i.test(x.url || '') && !/peer(win)?=1|[?&]win=(admin|attend)/.test(x.url || ''));
  if (!p) return false;
  ws = await openWs(p.webSocketDebuggerUrl);
  return true;
}
async function openWs(url) {
  const s = new WebSocket(url);
  await new Promise((r, j) => { const t = setTimeout(() => j(new Error('WS 시간 초과')), 10000); s.addEventListener('open', () => { clearTimeout(t); r(); }, { once: true }); s.addEventListener('error', () => { clearTimeout(t); j(new Error('WS 실패')); }, { once: true }); });
  s.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  return s;
}
const evOn = (sock, x) => new Promise((r, j) => {
  const i = ++id;
  const to = setTimeout(() => { pend.delete(i); j(new Error('CDP 시간 초과')); }, 60000);
  pend.set(i, (m) => { clearTimeout(to); m.result?.exceptionDetails ? j(new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300))) : r(m.result?.result?.value); });
  sock.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: x, awaitPromise: true, returnByValue: true } }));
});
const ev = (x) => evOn(ws, x);
//  값이든 약속이든 기다려서 JSON 으로 되읽는다(undefined 는 null)
const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify((await (${x})) ?? null))()`));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(fn)) return true; await sleep(250); } return false; }

//  웹의 lvFmt 와 같은 숫자 글자
const fmt = (n) => String(Math.round(Number(n) * 10) / 10);
//  SQL 로 센 그해 상태(호스트와 따로 센다)
function dbState(W, y) {
  const t = one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${y}`);
  const att = Number(one(`SELECT COALESCE(SUM(IF(status='6', 1, 0.5)), 0) FROM cal_report_daily WHERE user_id=${W} AND work_date >= '${y}-01-01' AND work_date < '${y + 1}-01-01' AND status IN ('6','12')`));
  const adj = Number(one(`SELECT COALESCE(SUM(days), 0) FROM cal_leave_adjust WHERE user_id=${W} AND leave_year=${y}`));
  return { total: t === null ? DEFAULT_TOTAL : Number(t), totalSet: t !== null, used: att + adj };
}

async function main() {
  if (!(await connect())) stop2(`CDP(포트 ${PORT})에 붙지 못했다. 위젯을 TC_DEBUG_PORT=${PORT} 로 띄우고 로그인해 두세요.`);
  let tables;
  try { tables = sql("SHOW TABLES LIKE 'cal_leave%'", '표 확인').map((r) => r[0]); } catch (e) { stop2(e.message); }
  if (!tables.includes('cal_leave_year') || !tables.includes('cal_leave_adjust')) stop2('DB 에 cal_leave_year, cal_leave_adjust 가 없다(구조 27 전)');
  const env = await J(`({ healthy: (typeof conn!=='undefined' && conn==='ok' && bootOk), on: LV.on, me: lvMe(), gated: lvGated(), locked: editLocked() })`);
  if (!env.healthy || !env.me || env.gated) stop2('위젯이 정상 연결, 로그인 상태가 아니다: ' + S(env));
  if (!env.on) stop2('메인 창의 휴가 계산기가 꺼져 있다(LV.on)');
  if (env.locked) stop2('편집 잠금 상태다(쓰기를 볼 수 없다)');
  const W = num(`SELECT user_id FROM app_user WHERE login_id=${qs(env.me)}`, 'W 번호');
  if (!(W > 0)) stop2('로그인한 사람의 user_id 를 찾지 못했다');
  if (num(`SELECT COUNT(*) FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR}`) || num(`SELECT COUNT(*) FROM cal_leave_adjust WHERE user_id=${W} AND leave_year=${FAR}`))
    stop2(`W 의 ${FAR} 년 휴가 기록이 이미 있다(앞 루프의 찌꺼기일 수 있다. 확인 뒤 지우세요)`);
  if (num(`SELECT COUNT(*) FROM cal_report_daily WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')})`)) stop2(`W 의 ${FAR_DAYS.join(', ')} 일간 보고가 이미 있다`);
  const Y = await ev('lvThisYear()');
  const origTotal = one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`);   // null 이면 행 없음
  console.log(`  W=${W}, 올해 ${Y}, 올해 전체 ${origTotal === null ? '행 없음(기본 12)' : origTotal}, 먼 해 ${FAR}, 꼬리표 ${TAG}`);

  let farDaily = false;
  const host = (cmd, p) => J(`hostRequest(${S(cmd)}, ${S(p)}, 20000)`);
  try {
    // L1 단추 글자
    await ev('(async () => { await lvRefreshCount(); return true; })()');
    const s1 = dbState(W, Y);
    const want1 = `휴가 ${fmt(s1.used)}/${fmt(s1.total)}`;
    const ok1 = await waitFor(`document.getElementById('btnLeave') && document.getElementById('btnLeave').textContent === ${S(want1)}`, 10000);
    ok('L1 단추 글자가 SQL 로 센 올해 값과 같다', ok1, `${await ev("(document.getElementById('btnLeave')||{}).textContent")} / ${want1}`);

    // L2 먼 해 읽기(행 없음)
    const g = await host('leaveGet', { year: FAR });
    ok('L2 행이 없는 해: 전체 12(totalSet 거짓), 사용 0, 줄 없음', g && g.ok && g.total === DEFAULT_TOTAL && g.totalSet === false && g.used === 0 && Array.isArray(g.rows) && g.rows.length === 0, S(g));

    // L3 전체 저장
    const t1 = await host('leaveSetTotal', { year: FAR, total: 15.5 });
    const t2 = await host('leaveSetTotal', { year: FAR, total: 16 });
    const rowsY = sql(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR}`);
    ok('L3 전체 넣기와 바꾸기: DB 에 한 줄 16, 회신 전체 16, totalSet 참', t1 && t1.ok && t1.total === 15.5 && t2 && t2.ok && t2.total === 16 && t2.totalSet === true && rowsY.length === 1 && Number(rowsY[0][0]) === 16, S({ t1: t1 && t1.total, t2, rowsY }));

    // L4 직접 보정 넣기와 틀린 값
    const a1 = await host('leaveAdjAdd', { year: FAR, date: `${FAR}-03-01`, days: -1.5, memo: `${TAG} 가상 경조사 빼기` });
    const adjRows = sql(`SELECT adj_no, DATE_FORMAT(adj_date, '%Y-%m-%d'), days, memo FROM cal_leave_adjust WHERE user_id=${W} AND leave_year=${FAR}`);
    ok('L4 보정 넣기: DB 한 줄(날짜, -1.5, 내용), 회신 사용 -1.5, 출처 직접', a1 && a1.ok && a1.used === -1.5 && adjRows.length === 1 && adjRows[0][1] === `${FAR}-03-01` && Number(adjRows[0][2]) === -1.5 && adjRows[0][3] === `${TAG} 가상 경조사 빼기`
      && a1.rows.length === 1 && a1.rows[0].src === 'adj' && String(a1.rows[0].no) === adjRows[0][0], S({ a1, adjRows }));
    const bad = [
      ['일수 0', 'leaveAdjAdd', { year: FAR, date: `${FAR}-03-02`, days: 0, memo: TAG }],
      ['일수 31', 'leaveAdjAdd', { year: FAR, date: `${FAR}-03-02`, days: 31, memo: TAG }],
      ['일수 0.3', 'leaveAdjAdd', { year: FAR, date: `${FAR}-03-02`, days: 0.3, memo: TAG }],
      ['다른 해 날짜', 'leaveAdjAdd', { year: FAR, date: `${FAR - 1}-12-31`, days: 1, memo: TAG }],
      ['41자 내용', 'leaveAdjAdd', { year: FAR, date: `${FAR}-03-02`, days: 1, memo: TAG + '가'.repeat(41) }],
      ['전체 100', 'leaveSetTotal', { year: FAR, total: 100 }],
      ['해 1999', 'leaveGet', { year: 1999 }],
      ['글자 숫자 전체', 'leaveSetTotal', { year: FAR, total: '15' }],
    ];
    const badRes = [];
    for (const [label, cmd, p] of bad) { const r = await host(cmd, p); if (!(r && r.ok === false && r.error && r.error.kind === 'invalid')) badRes.push(`${label}: ${S(r)}`); }
    const after4 = dbState(W, FAR);
    ok('L4 틀린 값은 invalid 로 거절하고 DB 는 그대로(전체 16, 보정 한 줄)', badRes.length === 0 && after4.total === 16 && num(`SELECT COUNT(*) FROM cal_leave_adjust WHERE user_id=${W} AND leave_year=${FAR}`) === 1, badRes.join(' ; '));

    // L5 근태에서 센다
    sql(`INSERT INTO cal_report_daily (user_id, work_date, status, overtime, content, memo, sent_at) VALUES
      (${W}, '${FAR_DAYS[0]}', '6', 0, '', NULL, UTC_TIMESTAMP(3)), (${W}, '${FAR_DAYS[1]}', '12', 0, ${qs(`[${TAG}] : 4`)}, NULL, UTC_TIMESTAMP(3))`, '먼 해 일간 보고 넣기');
    farDaily = true;
    const g5 = await host('leaveGet', { year: FAR });
    const att5 = (g5 && g5.rows || []).filter((r) => r.src === 'att').map((r) => `${r.date}:${r.kind}:${r.days}`);
    ok('L5 일간 보고 휴가 6 과 반차 12 가 사용에 1.5 를 더하고 근태 줄 둘(최근 날짜가 위)', g5 && g5.ok && g5.used === 0 && S(att5) === S([`${FAR_DAYS[1]}:반차:0.5`, `${FAR_DAYS[0]}:휴가:1`]), S({ used: g5 && g5.used, att5 }));
    const s5 = dbState(W, FAR);
    ok('L5 회신의 사용이 SQL 로 센 값과 같다', g5 && g5.used === s5.used, `${g5 && g5.used} / ${s5.used}`);

    // L6 보정 지우기(멱등)
    const no = Number(adjRows.length ? adjRows[0][0] : 0);
    const d1 = await host('leaveAdjDel', { year: FAR, no });
    const d2 = await host('leaveAdjDel', { year: FAR, no });
    ok('L6 보정 지우기: DB 에서 없어지고 두 번 지워도 ok', d1 && d1.ok && d2 && d2.ok && num(`SELECT COUNT(*) FROM cal_leave_adjust WHERE adj_no=${no}`) === 0 && d1.used === 1.5, S({ d1: d1 && d1.used, d2: d2 && d2.ok }));

    // L7 화면(올해)
    await ev(`(async () => { if(LV.open) lvClose(false); document.getElementById('btnLeave').click(); return true; })()`);
    const opened = await waitFor(`LV.open && !!LV.st && LV.st.year === ${Y} && !!document.getElementById('lvUsed') && document.getElementById('lvUsed').textContent !== ''`, 15000);
    const s7 = dbState(W, Y);
    const box = await J(`({ total: document.getElementById('lvTotal').value, used: document.getElementById('lvUsed').textContent, left: document.getElementById('lvLeft').textContent, year: document.getElementById('lvYear').textContent })`);
    ok('L7 팝오버: 해, 전체, 사용, 남음이 SQL 과 같다', opened && box.year === `${Y}년` && box.total === fmt(s7.total) && box.used === fmt(s7.used) && box.left === fmt(s7.total - s7.used), S({ box, s7 }));
    //  화면으로 보정 넣기
    await ev(`(document.getElementById('lvAddOpen').click(), true)`);
    const memo7 = `${TAG} 화면 보정`;
    await ev(`(() => { document.getElementById('lvNewMemo').value = ${S(memo7)}; document.getElementById('lvNewDays').value = '0.5'; document.getElementById('lvNewAdd').click(); return true; })()`);
    const want7 = `휴가 ${fmt(s7.used + 0.5)}/${fmt(s7.total)}`;
    const added7 = await waitFor(`document.getElementById('btnLeave').textContent === ${S(want7)}`, 15000);
    const row7 = sql(`SELECT adj_no, days FROM cal_leave_adjust WHERE user_id=${W} AND leave_year=${Y} AND memo=${qs(memo7)}`);
    ok('L7 화면으로 보정 넣기: DB 한 줄 0.5, 단추가 0.5 늘었다', added7 && row7.length === 1 && Number(row7[0][1]) === 0.5, S({ btn: await ev("document.getElementById('btnLeave').textContent"), want7, row7 }));
    if (row7.length === 1) {
      const n7 = row7[0][0];
      const hasX = await ev(`!!document.querySelector('#lvRows [data-lvdel="${n7}"]')`);
      const attX = await ev(`document.querySelectorAll('#lvRows tr[data-src="att"] [data-lvdel]').length`);
      ok('L7 넣은 줄에 ✕ 가 있고 근태 줄에는 없다', hasX && attX === 0, S({ hasX, attX }));
      await ev(`(document.querySelector('#lvRows [data-lvdel="${n7}"]').click(), true)`);
      const want7b = `휴가 ${fmt(s7.used)}/${fmt(s7.total)}`;
      const gone7 = await waitFor(`document.getElementById('btnLeave').textContent === ${S(want7b)} && !document.querySelector('#lvRows [data-lvdel="${n7}"]')`, 15000);
      ok('L7 ✕ 로 지우기: DB 에서 없어지고 단추가 되돌아갔다(확인 창 없음)', gone7 && num(`SELECT COUNT(*) FROM cal_leave_adjust WHERE adj_no=${Number(n7)}`) === 0, await ev("document.getElementById('btnLeave').textContent"));
    }
    //  화면으로 전체 바꾸기(끝나면 되돌린다)
    const newTotal = s7.total >= 99 ? s7.total - 0.5 : s7.total + 0.5;
    await ev(`(() => { const i = document.getElementById('lvTotal'); i.focus(); i.value = ${S(fmt(newTotal))}; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true; })()`);
    const want7c = `휴가 ${fmt(s7.used)}/${fmt(newTotal)}`;
    const tot7 = await waitFor(`document.getElementById('btnLeave').textContent === ${S(want7c)}`, 15000);
    ok('L7 전체 칸 Enter: DB 에 적히고 단추가 바뀐다', tot7 && Number(one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`)) === newTotal, await ev("document.getElementById('btnLeave').textContent"));
    await ev(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; })()`);
    ok('L7 Esc 로 닫힌다', await waitFor('!LV.open', 5000));

    // L8 따로 뜬 창
    const subs = (pages || []).filter((x) => x.type === 'page' && x.webSocketDebuggerUrl && /tcapp\.local/i.test(x.url || '') && /peer(win)?=1|[?&]win=(admin|attend)/.test(x.url || ''));
    if (!subs.length) console.log('  - L8 따로 뜬 창이 열려 있지 않아 건너뜀');
    for (const p of subs) {
      let s = null;
      try {
        s = await openWs(p.webSocketDebuggerUrl);
        const v = await evOn(s, `JSON.stringify({ btn: !!document.getElementById('btnLeave'), fold: !!document.getElementById('btnLeaveFold'), on: typeof LV !== 'undefined' && LV.on })`);
        const o = JSON.parse(v);
        ok(`L8 따로 뜬 창(${(p.url || '').replace(/^.*\?/, '?')})에는 휴가 단추가 없다`, !o.btn && !o.fold && !o.on, v);
      } catch (e) { ok('L8 따로 뜬 창 확인', false, e.message); } finally { try { s && s.close(); } catch (_) {} }
    }
  } finally {
    //  정리: 키 조건 DELETE 와 되돌리기
    try { await ev(`(() => { if(LV.open) lvClose(false); return true; })()`); } catch (_) {}
    try {
      sql(`DELETE FROM cal_leave_adjust WHERE user_id=${W} AND memo LIKE ${qs(TAG + '%')}`, '보정 정리');
      sql(`DELETE FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR}`, '먼 해 전체 정리');
      if (farDaily) sql(`DELETE FROM cal_report_daily WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')})`, '먼 해 일간 보고 정리');
      if (origTotal === null) sql(`DELETE FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`, '올해 전체 되돌리기(행 없음)');
      else sql(`UPDATE cal_leave_year SET total_days=${Number(origTotal)} WHERE user_id=${W} AND leave_year=${Y}`, '올해 전체 되돌리기');
      const left = num(`SELECT (SELECT COUNT(*) FROM cal_leave_adjust WHERE user_id=${W} AND (memo LIKE ${qs(TAG + '%')} OR leave_year=${FAR})) + (SELECT COUNT(*) FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR})
        + (SELECT COUNT(*) FROM cal_report_daily WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')}))`);
      const now = one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`);
      ok('정리: 이 루프의 줄이 남지 않았고 올해 전체가 원래대로', left === 0 && String(now) === String(origTotal), `남은 줄 ${left}, 올해 ${now} / ${origTotal}`);
    } catch (e) { ok('정리', false, e.message); }
    try { await ev(`(async () => { await lvRefreshCount(); return true; })()`); } catch (_) {}
  }
}

const watchdog = setTimeout(() => { console.error('[판정 없음] 루프가 5분 안에 끝나지 않았다'); process.exit(2); }, 300000);
main().then(() => {
  clearTimeout(watchdog);
  try { ws && ws.close(); } catch (_) {}
  console.log(`\n${pass} 통과 / ${fail} 실패 / ${und} 판정 불가`);
  process.exit(fail ? 1 : und ? 2 : 0);
}, (e) => {
  clearTimeout(watchdog);
  try { ws && ws.close(); } catch (_) {}
  console.error('[실패] ' + (e && e.stack || e));
  process.exit(fail ? 1 : 2);
});
