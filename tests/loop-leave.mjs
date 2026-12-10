#!/usr/bin/env node
/* ============================================================================
 *  tests/loop-leave.mjs: 휴가 계산기 실DB 루프 (docs/LEAVE-CALC.md 5절, 2026-12-10 다시 짬)
 * ----------------------------------------------------------------------------
 *  디버그 위젯(TC_DEBUG_PORT=9222)에 붙어 휴가 계산기를 실제 DB 로 돌린다. 쓰기는 앱의 호스트 명령과 화면으로, 확인과 정리는 root mysql 로 한다.
 *  ★ 로그인은 netcus 를 거치므로 시험 계정으로 갈아탈 수 없다. 위젯에 로그인한 사람(W)의 기록을 쓴다.
 *    그래서 쓰기 대부분은 아무도 쓰지 않는 먼 해(2099)에서 하고, 올해는 화면에서 넣고 지우는 한 줄과 전체 일수 바꾸기만 하며 끝나면 되돌린다.
 *  ★ 보고 연결(LeaveReportHook)은 디버그 전용 명령 __reportSaveDebug 로 본다. 실제 보고 전송(netcus)은 하지 않고 DB 기록만 쓴다.
 *    그 명령은 TC_DEBUG_PORT 실행의 메인 창에서만, 2090 년 이후 날짜만 받는다(LeaveHost.RunReportSaveDebugAsync).
 *  전제: DB 구조 27(cal_leave_kind 에 1 연차 8시간, 2 반차 4시간, cal_leave_year, cal_leave_day), W 의 2099 년 휴가 기록과 2099-05-01~03 일간 보고가 없다.
 *  만드는 것: 2099 년 전체 일수 한 줄, 2099 휴가 줄 몇 개, 2099-05-01~03 일간 보고(시간줄 포함), 올해 휴가 한 줄(메모 zzLV-<seed>, 화면에서 넣고 지운다).
 *  보는 것:
 *    L1 사용자 정보 창 휴가 구획의 "n일 남음" 이 SQL 로 센 올해 값과 같다(전체는 행이 없으면 12, 쓴 일수는 줄의 종류 일수 합). 상단바에는 휴가 단추가 없다
 *    L2 2099 읽기: 행이 없으면 전체 12(totalSet 거짓), 사용 0, 줄 없음, 종류 목록에 연차와 반차
 *    L3 전체 저장: 15.5 를 넣고 16 으로 바꾸면 DB 에 한 줄 16, 회신의 전체와 totalSet
 *    L4 넣기: 날짜 둘(연차, 메모) → DB 두 줄(출처 직접 2), 사용 2. 틀린 값(쓰지 않는 종류, 빈 날짜, 32일, 두 해, 41자 메모, 전체 100, 해 1999, 글자 숫자)은 invalid, DB 그대로
 *    L5 바꾸기: 한 날을 반차로 다시 넣으면 그 줄이 바뀌고 사용 1.5
 *    L6 보고 연결: 2099-05-01 [휴가] 8시간 → 연차 줄(출처 근태 1). 2099-05-02 [휴가] 2시간 → 줄 없음, 회신 hours 2 applied 거짓.
 *       05-01 을 계산기에서 반차와 메모로 고치면 출처 직접, 다시 [휴가] 8시간으로 보내면 연차와 출처 근태로 돌아오고 메모는 그대로.
 *       05-01 을 [휴가] 없이 다시 보내도 그 줄은 남는다(지우지 않는다). 05-03 [휴가] 4시간 → 반차 줄.
 *    L7 지우기: 키 칸(user_id, leave_date)으로 지워지고 두 번 지워도 ok
 *    L8 화면(올해): 사용자 정보 창의 [휴가 계산기] 로 연다. 게이지의 전체, 사용, 남음이 L1 과 같다. 시트로 하루를 넣으면 DB 와 구획이 바뀌고,
 *       그 줄을 눌러 [지우기] 하면 되돌아간다. 그해 줄이 다 보이고 팝오버 높이는 470px 이다. 전체 칸을 바꾸면 DB 에 적히고 구획이 바뀐다
 *       (끝나면 원래 값 또는 행 없음으로 되돌린다). Esc 는 팝오버만 닫고 사용자 정보 창은 남는다
 *    L9 따로 뜬 창(열람 창, 관리 창, 근태 창)이 열려 있으면 그 창에는 휴가 구획이 없다(열린 창이 없으면 건너뜀)
 *  정리(finally): 2099 휴가 줄과 전체 일수 줄, 2099-05-01~03 일간 보고와 시간줄, 올해의 이 루프 줄(메모 zzLV-<seed>)을 키 조건 DELETE 로 지우고 올해 전체 일수를 되돌린다.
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
const FAR_DAYS = ['2099-05-01', '2099-05-02', '2099-05-03'];
const DEFAULT_TOTAL = 12;   // LeaveRules.DefaultTotal, 웹 LEAVE_DEFAULT_DAYS
const SRC_REPORT = 1, SRC_MANUAL = 2;

let pass = 0, fail = 0, und = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log(`  ✓ ${n}${d ? ': ' + d : ''}`); } else { fail++; console.log(`  ✗ ${n}${d ? ': ' + d : ''}`); } };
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
const fmt = (n) => String(Math.round(Number(n) * 100) / 100);
const LEFT_JS = "(document.getElementById('usLeaveLeft')||{}).textContent";   // 사용자 정보 창 휴가 구획의 "n일 남음"
//  SQL 로 센 그해 상태(호스트와 따로 센다)
function dbState(W, y) {
  const t = one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${y}`);
  const used = Number(one(`SELECT COALESCE(SUM(k.days), 0) FROM cal_leave_day d JOIN cal_leave_kind k ON k.kind_code = d.kind_code WHERE d.user_id=${W} AND d.leave_date >= '${y}-01-01' AND d.leave_date < '${y + 1}-01-01'`));
  const total = t === null ? DEFAULT_TOTAL : Number(t);
  return { total, totalSet: t !== null, used, left: total - used };
}
const dayRow = (W, d) => { const r = sql(`SELECT kind_code, src, memo FROM cal_leave_day WHERE user_id=${W} AND leave_date='${d}'`); return r.length ? { kind: Number(r[0][0]), src: Number(r[0][1]), memo: r[0][2] || '' } : null; };

async function main() {
  if (!(await connect())) stop2(`CDP(포트 ${PORT})에 붙지 못했다. 위젯을 TC_DEBUG_PORT=${PORT} 로 띄우고 로그인해 두세요.`);
  let tables;
  try { tables = sql("SHOW TABLES LIKE 'cal_leave%'", '표 확인').map((r) => r[0]); } catch (e) { stop2(e.message); }
  for (const t of ['cal_leave_kind', 'cal_leave_year', 'cal_leave_day']) if (!tables.includes(t)) stop2(`DB 에 ${t} 가 없다(구조 27 전이거나 옛 설계의 표다. 정본 schema-calendar.sql 로 다시 만드세요)`);
  const kinds = sql('SELECT kind_code, name, days, hours FROM cal_leave_kind WHERE is_active = 1 ORDER BY kind_code').map((r) => `${r[0]}:${r[1]}:${Number(r[2])}:${Number(r[3])}`);
  if (!kinds.includes('1:연차:1:8') || !kinds.includes('2:반차:0.5:4')) stop2('휴가 종류 표에 1 연차(1일 8시간)와 2 반차(0.5일 4시간)가 없다: ' + kinds.join(', '));
  if (kinds.some((k) => /:2$|:6$/.test(k))) stop2('2시간이나 6시간 종류가 있어 L6 의 맞지 않는 시간을 볼 수 없다: ' + kinds.join(', '));
  const env = await J(`({ healthy: (typeof conn!=='undefined' && conn==='ok' && bootOk), on: LV.on, me: lvMe(), gated: lvGated(), locked: editLocked() })`);
  if (!env.healthy || !env.me || env.gated) stop2('위젯이 정상 연결, 로그인 상태가 아니다: ' + S(env));
  if (!env.on) stop2('메인 창의 휴가 계산기가 꺼져 있다(LV.on)');
  if (env.locked) stop2('편집 잠금 상태다(쓰기를 볼 수 없다)');
  const W = num(`SELECT user_id FROM app_user WHERE login_id=${qs(env.me)}`, 'W 번호');
  if (!(W > 0)) stop2('로그인한 사람의 user_id 를 찾지 못했다');
  if (num(`SELECT COUNT(*) FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR}`) || num(`SELECT COUNT(*) FROM cal_leave_day WHERE user_id=${W} AND YEAR(leave_date)=${FAR}`))
    stop2(`W 의 ${FAR} 년 휴가 기록이 이미 있다(앞 루프의 찌꺼기일 수 있다. 확인 뒤 지우세요)`);
  if (num(`SELECT COUNT(*) FROM cal_report_daily WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')})`)) stop2(`W 의 ${FAR_DAYS.join(', ')} 일간 보고가 이미 있다`);
  const Y = await ev('lvThisYear()');
  const origTotal = one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`);   // null 이면 행 없음
  console.log(`  W=${W}, 올해 ${Y}, 올해 전체 ${origTotal === null ? '행 없음(기본 12)' : origTotal}, 먼 해 ${FAR}, 꼬리표 ${TAG}`);

  let farDaily = false;
  const host = (cmd, p) => J(`hostRequest(${S(cmd)}, ${S(p)}, 20000)`);
  const report = (date, lines) => { farDaily = true; return host('__reportSaveDebug', { date, hours: lines }); };
  try {
    // L1 사용자 정보 창의 휴가 구획(창을 열면 올해를 다시 읽는다)
    ok('L1 상단바와 ⋯ 에 휴가 단추가 없다', await ev("!document.getElementById('btnLeave') && !document.getElementById('btnLeaveFold')"));
    await ev("(openUserInfo(), true)");
    const s1 = dbState(W, Y);
    const want1 = `${fmt(s1.left)}일 남음`;
    const ok1 = await waitFor(`!document.getElementById('usLeaveSec').classList.contains('hidden') && ${LEFT_JS} === ${S(want1)}`, 10000);
    ok('L1 휴가 구획의 남은 일수가 SQL 로 센 올해 값과 같다', ok1, `${await ev(LEFT_JS)} / ${want1}`);

    // L2 먼 해 읽기(행 없음)
    const g = await host('leaveGet', { year: FAR });
    const knames = (g && g.kinds || []).map((k) => k.name);
    ok('L2 행이 없는 해: 전체 12(totalSet 거짓), 사용 0, 줄 없음, 종류 목록에 연차와 반차', g && g.ok && g.total === DEFAULT_TOTAL && g.totalSet === false && g.used === 0 && Array.isArray(g.rows) && g.rows.length === 0
      && knames.includes('연차') && knames.includes('반차'), S(g));

    // L3 전체 저장
    const t1 = await host('leaveSetTotal', { year: FAR, total: 15.5 });
    const t2 = await host('leaveSetTotal', { year: FAR, total: 16 });
    const rowsY = sql(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR}`);
    ok('L3 전체 넣기와 바꾸기: DB 에 한 줄 16, 회신 전체 16, totalSet 참', t1 && t1.ok && t1.total === 15.5 && t2 && t2.ok && t2.total === 16 && t2.totalSet === true && rowsY.length === 1 && Number(rowsY[0][0]) === 16, S({ t1: t1 && t1.total, t2, rowsY }));

    // L4 넣기와 틀린 값
    const D1 = `${FAR}-03-02`, D2 = `${FAR}-03-03`;
    const a1 = await host('leaveSave', { dates: [D1, D2], kind: 1, memo: `${TAG} 가상 여행` });
    const r1 = dayRow(W, D1), r2 = dayRow(W, D2);
    ok('L4 넣기: DB 두 줄(연차, 출처 직접, 메모), 회신 사용 2, 줄 출처 me', a1 && a1.ok && a1.used === 2 && r1 && r2 && r1.kind === 1 && r1.src === SRC_MANUAL && r1.memo === `${TAG} 가상 여행` && r2.kind === 1
      && a1.rows.length === 2 && a1.rows.every((x) => x.src === 'me'), S({ a1, r1, r2 }));
    const many = Array.from({ length: 32 }, (_, i) => { const d = new Date(FAR, 6, 1 + i); return `${FAR}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
    const bad = [
      ['없는 종류', 'leaveSave', { dates: [`${FAR}-03-04`], kind: 99, memo: TAG }],
      ['종류 0', 'leaveSave', { dates: [`${FAR}-03-04`], kind: 0, memo: TAG }],
      ['빈 날짜', 'leaveSave', { dates: [], kind: 1, memo: TAG }],
      ['32일', 'leaveSave', { dates: many, kind: 1, memo: TAG }],
      ['두 해', 'leaveSave', { dates: [`${FAR}-12-31`, `${FAR - 1}-12-30`], kind: 1, memo: TAG }],
      ['41자 메모', 'leaveSave', { dates: [`${FAR}-03-04`], kind: 1, memo: TAG + '가'.repeat(41) }],
      ['틀린 날짜', 'leaveDelete', { dates: [`${FAR}-02-30`] }],
      ['전체 100', 'leaveSetTotal', { year: FAR, total: 100 }],
      ['해 1999', 'leaveGet', { year: 1999 }],
      ['글자 숫자 전체', 'leaveSetTotal', { year: FAR, total: '15' }],
    ];
    const badRes = [];
    for (const [label, cmd, p] of bad) { const r = await host(cmd, p); if (!(r && r.ok === false && r.error && r.error.kind === 'invalid')) badRes.push(`${label}: ${S(r)}`); }
    const after4 = dbState(W, FAR);
    ok('L4 틀린 값은 invalid 로 거절하고 DB 는 그대로(전체 16, 두 줄)', badRes.length === 0 && after4.total === 16 && after4.used === 2 && num(`SELECT COUNT(*) FROM cal_leave_day WHERE user_id=${W} AND YEAR(leave_date)=${FAR}`) === 2, badRes.join(' ; '));

    // L5 바꾸기
    const a5 = await host('leaveSave', { dates: [D2], kind: 2, memo: `${TAG} 반만` });
    const r5 = dayRow(W, D2);
    ok('L5 한 날을 반차로 다시 넣으면 그 줄이 바뀌고 사용 1.5', a5 && a5.ok && a5.used === 1.5 && r5 && r5.kind === 2 && r5.memo === `${TAG} 반만`, S({ used: a5 && a5.used, r5 }));

    // L6 보고 연결
    const [B1, B2, B3] = FAR_DAYS;
    const h8 = [{ name: '휴가', hours: 8, body: '' }];
    const p1 = await report(B1, h8);
    const b1 = dayRow(W, B1);
    ok('L6 [휴가] 8시간 보고: 연차 줄(출처 근태), 회신 applied', p1 && p1.ok && p1.leave && p1.leave.applied === true && p1.leave.kind === '연차' && b1 && b1.kind === 1 && b1.src === SRC_REPORT && b1.memo === '', S({ p1, b1 }));
    const p2 = await report(B2, [{ name: '휴가', hours: 2, body: '' }, { name: '기타', hours: 6, body: TAG }]);
    ok('L6 [휴가] 2시간 보고: 줄 없음, 회신 hours 2 applied 거짓(웹이 알린다)', p2 && p2.ok && p2.leave && p2.leave.hours === 2 && p2.leave.applied === false && p2.leave.failed === false && dayRow(W, B2) === null, S({ p2 }));
    await host('leaveSave', { dates: [B1], kind: 2, memo: `${TAG} 고침` });
    const e1 = dayRow(W, B1);
    ok('L6 보고가 넣은 줄을 계산기에서 고치면 출처 직접', e1 && e1.kind === 2 && e1.src === SRC_MANUAL && e1.memo === `${TAG} 고침`, S(e1));
    const p3 = await report(B1, h8);
    const f1 = dayRow(W, B1);
    ok('L6 [휴가] 8시간으로 다시 보내면 연차, 출처 근태로 돌아오고 메모는 그대로', p3 && p3.ok && f1 && f1.kind === 1 && f1.src === SRC_REPORT && f1.memo === `${TAG} 고침`, S(f1));
    const p4 = await report(B1, [{ name: '기타', hours: 8, body: TAG }]);
    ok('L6 [휴가] 없이 다시 보내도 그 줄은 남는다(지우지 않는다)', p4 && p4.ok && p4.leave && p4.leave.hours === 0 && dayRow(W, B1) !== null, S({ p4, row: dayRow(W, B1) }));
    const p5 = await report(B3, [{ name: '휴가', hours: 4, body: '' }, { name: '기타', hours: 4, body: TAG }]);
    const b3 = dayRow(W, B3);
    ok('L6 [휴가] 4시간 보고: 반차 줄(출처 근태)', p5 && p5.ok && p5.leave && p5.leave.applied === true && b3 && b3.kind === 2 && b3.src === SRC_REPORT, S({ p5, b3 }));
    const g6 = await host('leaveGet', { year: FAR });
    const s6 = dbState(W, FAR);
    ok('L6 회신의 사용이 SQL 로 센 값과 같고 보고 줄은 출처 att', g6 && g6.ok && g6.used === s6.used && g6.rows.filter((x) => x.src === 'att').map((x) => x.date).sort().join() === [B1, B3].join(), S({ used: g6 && g6.used, s6 }));
    const bad6 = await host('__reportSaveDebug', { date: `${Y}-01-05`, hours: h8 });
    ok('L6 디버그 보고 명령은 2090 년 이전 날짜를 거절한다', bad6 && bad6.ok === false, S(bad6));

    // L7 지우기(멱등)
    const d1 = await host('leaveDelete', { dates: [D1, D2] });
    const d2 = await host('leaveDelete', { dates: [D1, D2] });
    ok('L7 지우기: DB 에서 없어지고 두 번 지워도 ok', d1 && d1.ok && d2 && d2.ok && dayRow(W, D1) === null && dayRow(W, D2) === null && d1.used === dbState(W, FAR).used, S({ d1: d1 && d1.used, d2: d2 && d2.ok }));

    // L8 화면(올해): 넣을 날은 W 의 줄이 없는 올해 평일(12월 말부터 거꾸로)
    await ev(`(async () => { if(LV.open) lvClose(false); if(document.getElementById('userModal').classList.contains('hidden')) openUserInfo(); document.getElementById('usLeaveCalc').click(); return true; })()`);
    const opened = await waitFor(`LV.open && !!LV.st && LV.st.year === ${Y} && document.getElementById('lvUsed').textContent !== ''`, 15000);
    const s8 = dbState(W, Y);
    const box = await J(`({ total: document.getElementById('lvTotal').value, used: document.getElementById('lvUsed').textContent, left: document.getElementById('lvLeft').textContent, num: document.getElementById('lvDnNum').textContent, year: document.getElementById('lvYear').textContent, h: document.getElementById('leavePop').style.height })`);
    ok('L8 게이지: 해, 전체, 사용, 남음, 도넛이 SQL 과 같다', opened && box.year === String(Y) && box.total === fmt(s8.total) && box.used === fmt(s8.used) && box.left === fmt(s8.left) && box.num === fmt(s8.left), S({ box, s8 }));
    const nrow = await J(`({ rows: document.querySelectorAll('#lvRecent .lv-row').length, groups: (LV.groups || []).length, sw: document.querySelectorAll('#leavePop [data-lvview]').length })`);
    ok('L8 게이지 하나: 그해 묶음이 모두 줄로 보이고 보기 고르기가 없다, 팝오버 높이 470px', nrow.rows === nrow.groups && nrow.sw === 0 && box.h === '470px', S({ nrow, h: box.h }));
    const taken = new Set(sql(`SELECT DATE_FORMAT(leave_date, '%Y-%m-%d') FROM cal_leave_day WHERE user_id=${W} AND YEAR(leave_date)=${Y}`).map((r) => r[0]));
    let pick = null;
    for (let i = 0; i < 120 && !pick; i++) { const d = new Date(Y, 11, 31 - i); const s = `${Y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (d.getFullYear() === Y && d.getDay() !== 0 && d.getDay() !== 6 && !taken.has(s) && !(await ev(`!!holidayOn(${S(s)})`))) pick = s; }
    if (!pick) ok('L8 넣을 빈 평일 찾기', false, '올해 끝 120일에 빈 평일이 없다');
    else {
      const memo8 = `${TAG} 화면`;
      await ev(`(() => { document.getElementById('lvAddOpen').click(); document.getElementById('lvFrom').value = ${S(pick)}; document.getElementById('lvTo').value = ${S(pick)}; document.getElementById('lvMemo').value = ${S(memo8)}; document.getElementById('lvSheetOk').click(); return true; })()`);
      const want8 = `${fmt(s8.left - 1)}일 남음`;
      const added8 = await waitFor(`${LEFT_JS} === ${S(want8)} && !LV.sheet`, 15000);
      const r8 = dayRow(W, pick);
      ok('L8 시트로 하루 넣기: DB 한 줄(연차, 출처 직접, 메모), 구획이 1 줄었다', added8 && r8 && r8.kind === 1 && r8.src === SRC_MANUAL && r8.memo === memo8, S({ btn: await ev(LEFT_JS), want8, r8 }));
      const clicked = await ev(`(() => { const i = (LV.groups || []).findIndex(g => g.dates.includes(${S(pick)})); const r = i >= 0 && document.querySelector('#lvRecent [data-lvg="' + i + '"]'); if(!r) return false; r.click(); return !!LV.sheet && LV.sheet.mode === 'edit'; })()`);
      ok('L8 넣은 줄을 누르면 고치기 시트', clicked);
      if (clicked) {
        await ev(`(document.getElementById('lvSheetDel').click(), true)`);
        const want8b = `${fmt(s8.left)}일 남음`;
        const gone8 = await waitFor(`${LEFT_JS} === ${S(want8b)} && !LV.sheet`, 15000);
        ok('L8 [지우기]: DB 에서 없어지고 구획이 되돌아갔다(확인 창 없음)', gone8 && dayRow(W, pick) === null, await ev(LEFT_JS));
      }
    }
    //  화면으로 전체 바꾸기(끝나면 되돌린다)
    const newTotal = s8.total >= 99 ? s8.total - 0.5 : s8.total + 0.5;
    await ev(`(() => { const i = document.getElementById('lvTotal'); i.focus(); i.value = ${S(fmt(newTotal))}; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true; })()`);
    const want8c = `${fmt(newTotal - s8.used)}일 남음`;
    const tot8 = await waitFor(`${LEFT_JS} === ${S(want8c)}`, 15000);
    ok('L8 전체 칸 Enter: DB 에 적히고 구획이 바뀐다', tot8 && Number(one(`SELECT total_days FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`)) === newTotal, await ev(LEFT_JS));
    await ev(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; })()`);
    ok('L8 Esc 로 팝오버만 닫히고 사용자 정보 창은 남는다', await waitFor("!LV.open && !document.getElementById('userModal').classList.contains('hidden')", 5000));
    await ev("(closeModal('#userModal'), true)");

    // L9 따로 뜬 창
    const subs = (pages || []).filter((x) => x.type === 'page' && x.webSocketDebuggerUrl && /tcapp\.local/i.test(x.url || '') && /peer(win)?=1|[?&]win=(admin|attend)/.test(x.url || ''));
    if (!subs.length) console.log('  - L9 따로 뜬 창이 열려 있지 않아 건너뜀');
    for (const p of subs) {
      let s = null;
      try {
        s = await openWs(p.webSocketDebuggerUrl);
        const v = await evOn(s, `JSON.stringify({ btn: !!document.getElementById('btnLeave'), sec: !!document.getElementById('usLeaveSec'), on: typeof LV !== 'undefined' && LV.on })`);
        const o = JSON.parse(v);
        ok(`L9 따로 뜬 창(${(p.url || '').replace(/^.*\?/, '?')})에는 휴가 구획이 없다`, !o.btn && !o.sec && !o.on, v);
      } catch (e) { ok('L9 따로 뜬 창 확인', false, e.message); } finally { try { s && s.close(); } catch (_) {} }
    }
  } finally {
    //  정리: 키 조건 DELETE 와 되돌리기
    try { await ev(`(() => { if(LV.open) lvClose(false); closeModal('#userModal'); return true; })()`); } catch (_) {}
    try {
      sql(`DELETE FROM cal_leave_day WHERE user_id=${W} AND (YEAR(leave_date)=${FAR} OR memo LIKE ${qs(TAG + '%')})`, '휴가 줄 정리');
      sql(`DELETE FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR}`, '먼 해 전체 정리');
      if (farDaily) {
        sql(`DELETE FROM cal_report_hours WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')})`, '먼 해 시간줄 정리');
        sql(`DELETE FROM cal_report_daily WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')})`, '먼 해 일간 보고 정리');
      }
      if (origTotal === null) sql(`DELETE FROM cal_leave_year WHERE user_id=${W} AND leave_year=${Y}`, '올해 전체 되돌리기(행 없음)');
      else sql(`UPDATE cal_leave_year SET total_days=${Number(origTotal)} WHERE user_id=${W} AND leave_year=${Y}`, '올해 전체 되돌리기');
      const left = num(`SELECT (SELECT COUNT(*) FROM cal_leave_day WHERE user_id=${W} AND (YEAR(leave_date)=${FAR} OR memo LIKE ${qs(TAG + '%')})) + (SELECT COUNT(*) FROM cal_leave_year WHERE user_id=${W} AND leave_year=${FAR})
        + (SELECT COUNT(*) FROM cal_report_daily WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')})) + (SELECT COUNT(*) FROM cal_report_hours WHERE user_id=${W} AND work_date IN (${FAR_DAYS.map(qs).join(',')}))`);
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
