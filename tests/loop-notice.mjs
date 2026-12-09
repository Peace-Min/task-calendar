#!/usr/bin/env node
/* ============================================================================
 *  tests/loop-notice.mjs: 알림 종 실DB 루프 (docs/NOTIFY-BELL.md 10절, 2026-12-04)
 * ----------------------------------------------------------------------------
 *  디버그 위젯(TC_DEBUG_PORT=9222)에 붙어 알림을 실제 DB 로 돌린다. 쓰기는 앱의 호스트 명령으로, 확인과 정리는 root mysql 로 한다.
 *  ★ 로그인은 netcus 를 거치므로 시험 계정으로 갈아탈 수 없다. 그래서 위젯에 로그인한 사람(W)이 고치는 사람(A) 노릇을 하고,
 *    같은 과제의 다른 구성원(T)을 받는 사람(B)으로 삼는다. T 의 받음은 SQL 로 본다.
 *    화면 쪽(종, 알림 화면, 바꾼 기록, [이 일정 달력에서 찾기])은 T 가 받은 합친 변경 알림 하나를 W 에게도 이어 붙여(cal_notice_recv 한 줄 INSERT) W 의 위젯으로 본다.
 *  전제: DB 구조 25 이상(cal_notice, cal_notice_recv), W 가 쓸 수 있는(숨기지 않은) 과제 하나와 그 과제의 다른 구성원 하나.
 *  만드는 것: 제목이 zzNT-<seed> 로 시작하는 과제 일정 하나(다음 주), 그 일정의 알림 몇 줄, W 가 관리자면 전체 메시지 하나.
 *  보는 것:
 *    N1 일정을 T 를 참여자로 넣어 만들면 T 에게 pe_added 한 줄(안 읽음)
 *    N2 같은 일정을 두 번 고치면 T 의 변경 알림은 한 줄로 합쳐진다(n 2, 바꾼 기록 둘, 안 읽음)
 *    N3 그 알림을 W 에게 이어 붙이면 W 의 종 배지가 오르고, 화면을 열면 그 줄이 맨 위에서 골라지고(가장 최근의 안 읽음), 읽음이 DB 에 적힌다.
 *       오른쪽에 바뀐 내용 표, 바꾼 기록 둘, [이 일정 달력에서 찾기]. 누르면 과제 탭의 그 날짜로 옮기고 그 칩이 강조된다
 *    N4 W 가 관리자면 전체 메시지: 보내면 T 의 받음이 하나 늘고 W 자신은 받지 않는다(보낸 사람 빼고). 관리자가 아니면 판정 없음
 *    N5 T 가 안 읽은 변경 알림을 가진 채 일정을 지우면(참여자 그대로) T 의 안 읽은 변경 줄은 없어지고 삭제 줄 하나가 생긴다.
 *       안 읽은 수는 그대로이고 가장 최근 안 읽은 받음(noticeCount 의 top 과 같은 SQL)은 새 삭제 줄로 바뀐다(웹이 수만 보면 놓친다)
 *    N6 W 의 호스트 명령 모양: noticeCount 회신의 top, noticeList 의 값 커서(beforeAt, beforeId), noticeReadAll 의 upToAt, upToId
 *       (아주 옛 시각까지라 아무것도 읽음이 되지 않는다. W 의 실제 알림을 건드리지 않는다)
 *    N7 지우기(내 목록에서만, 2026-12-09): 이 일정을 대상으로 한 시험 사건 넷을 SQL 로 만들어 W 에게만(하나는 T 에게도) 붙인다.
 *       화면의 ✕ 로 하나를 지우면 W 의 받음 줄만 없어지고 T 의 줄과 사건 행은 남는다. 다시 지워도 n 0(같은 결과).
 *       noticeDeleteAll(모두 지우기)은 2000-01-01 의 값 커서까지 W 의 줄을 안 읽은 것까지 지운다(같은 시각의 커서 뒤 줄, T 의 줄, 사건 행은 남는다).
 *       시험 줄만 2000-01-01 에 붙이고 커서도 그 시각이라 W 의 진짜 알림은 덮지 않는다(덮는 줄이 있으면 판정 없음, 앞뒤 수 비교). 커서 없는 요청은 invalid
 *  정리(finally): 일정이 남아 있으면 참여자를 비우고(pe_removed 가 T 에게 생긴다) 일정을 지운다(호스트 명령, 소프트 삭제라 일정 행과 변경 이력은 남는다. 설계대로).
 *    그다음 이 루프가 만든 알림 사건을 SQL 로 지운다(시작 때의 최대 번호보다 크고 이 일정 또는 이 전체 메시지인 것만, 받음 줄은 CASCADE).
 *  실행: TC_TEST_DB_ADMIN_PW=… node tests/loop-notice.mjs [--port=9222] [--seed=N]
 *  종료코드: 0 통과, 1 실패, 2 판정 없음(전제 불충족, 초록 아님)
 * ==========================================================================*/
import { spawnSync } from 'node:child_process';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const PORT = Number(process.env.TC_DEBUG_PORT || arg('port', '9222'));
const SEED = arg('seed', String(Date.now() % 100000));
const TAG = `zzNT-${SEED}`;
const MYSQL = process.env.TC_TEST_MYSQL || 'C:/Program Files/MySQL/MySQL Server 8.4/bin/mysql.exe';
const DBUSER = process.env.TC_TEST_DB_ADMIN_USER || 'root';
const PW = process.env.TC_TEST_DB_ADMIN_PW || '';
const DB = process.env.TC_TEST_DB_NAME || 'taskcalendar';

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

/* ── 최소 CDP(메인 창만) ── */
let ws, id = 0; const pend = new Map();
async function connect() {
  let list; try { list = await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(4000) })).json(); } catch { return false; }
  const p = (list || []).find((x) => x.type === 'page' && x.webSocketDebuggerUrl && /tcapp\.local/i.test(x.url || '') && !/peer(win)?=1|[?&]win=(admin|attend)/.test(x.url || ''));
  if (!p) return false;
  ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((r, j) => { const t = setTimeout(() => j(new Error('WS 시간 초과')), 10000); ws.addEventListener('open', () => { clearTimeout(t); r(); }, { once: true }); ws.addEventListener('error', () => { clearTimeout(t); j(new Error('WS 실패')); }, { once: true }); });
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  return true;
}
const ev = (x) => new Promise((r, j) => {
  const i = ++id;
  const to = setTimeout(() => { pend.delete(i); j(new Error('CDP 시간 초과')); }, 60000);
  pend.set(i, (m) => { clearTimeout(to); m.result?.exceptionDetails ? j(new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300))) : r(m.result?.result?.value); });
  ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: x, awaitPromise: true, returnByValue: true } }));
});
//  값이든 약속이든 기다려서 JSON 으로 되읽는다(undefined 는 null)
const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify((await (${x})) ?? null))()`));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(fn)) return true; await sleep(250); } return false; }

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const DAY = ymd(new Date(Date.now() + 7 * 86400000));   // 다음 주(끝난 일정은 알리지 않는다, NoticeRules.Ended)

async function main() {
  if (!(await connect())) stop2(`CDP(포트 ${PORT})에 붙지 못했다. 위젯을 TC_DEBUG_PORT=${PORT} 로 띄우고 로그인해 두세요.`);
  let tables;
  try { tables = sql("SHOW TABLES LIKE 'cal_notice%'", '표 확인').map((r) => r[0]); } catch (e) { stop2(e.message); }
  if (!tables.includes('cal_notice') || !tables.includes('cal_notice_recv')) stop2('DB 에 cal_notice, cal_notice_recv 가 없다(구조 25 전)');
  const env = await J(`({ healthy: (typeof conn!=='undefined' && conn==='ok' && bootOk), on: NT.on, me: ntMe(), gated: ntGated() })`);
  if (!env.healthy || !env.me || env.gated) stop2('위젯이 정상 연결, 로그인 상태가 아니다: ' + S(env));
  if (!env.on) stop2('메인 창의 알림 종이 꺼져 있다(NT.on)');
  const W = num(`SELECT user_id FROM app_user WHERE login_id=${qs(env.me)}`, 'W 번호');
  if (!(W > 0)) stop2('로그인한 사람의 user_id 를 찾지 못했다');

  //  과제와 받는 사람(T)
  await ev(`(async () => { if(!PCAL.loaded) await pcBootstrap(); return PCAL.loaded; })()`);
  const proj = await J(`(PCAL.projects || []).filter(p => p.writable && !p.hidden).map(p => ({ uid: p.projectUid, name: p.name }))[0] || null`);
  if (!proj) stop2('W 가 쓸 수 있는 과제가 없다');
  const mem = await J(`(async () => { const r = await pcReq('projectCalendarMembers', { projectUid: ${S(proj.uid)} }, 20000); return r.ok ? r.data : null; })()`);
  const others = ((mem && mem.groups) || []).flatMap((g) => g.users || []).filter((u) => u && !u.me && u.loginId);
  if (!others.length) stop2('그 과제에 다른 구성원이 없다(받는 사람 T 를 고를 수 없다)');
  const Tlogin = others[0].loginId;
  const T = num(`SELECT user_id FROM app_user WHERE login_id=${qs(Tlogin)} AND is_active=1`, 'T 번호');
  if (!(T > 0)) stop2('받는 사람의 user_id 를 찾지 못했다');
  const START = num('SELECT COALESCE(MAX(notice_id), 0) FROM cal_notice', '시작 번호');
  console.log(`  W=${W}, T=${T}, 과제 1개, 시작 번호 ${START}, 날짜 ${DAY}`);

  let evUid = '', eid = 0, bid = 0;
  const save = async (fields, mode) => J(`(async () => {
    const e = ${mode === 'new' ? 'null' : `(await pcLoad(), pcEv(${S(evUid)}))`};
    const v = Object.assign({ projectUid: ${S(proj.uid)}, title: ${S(TAG + ' 가상 점검 회의')}, startDate: ${S(DAY)}, endDate: ${S(DAY)}, startTime: '10:00', endTime: '11:00',
      location: '', memo: '', members: [${S(Tlogin)}] }, e ? { title: e.title, startTime: e.startTime, endTime: e.endTime, location: e.location, memo: e.memo, members: (e.members || []).map(m => m.loginId) } : {}, ${S(fields)});
    const req = { projectUid: v.projectUid, eventUid: e ? e.eventUid : pcUuid(), mutationUid: pcUuid(), event: pcEventPayload(v) };
    if(e) req.expectedVersion = e.rowVersion;
    const r = await pcReq('projectCalendarSave', req, 30000);
    return { ok: !!r.ok, uid: r.ok && r.data && r.data.event ? r.data.event.eventUid : '', err: r.error || null };
  })()`);
  try {
    // N1 만들기(T 를 참여자로)
    const c = await save({}, 'new');
    ok('N1 일정 만들기(참여자 T)', c.ok && !!c.uid, c.err ? S(c.err) : '');
    if (!c.ok) return;
    evUid = c.uid;
    eid = num(`SELECT event_id FROM cal_project_event WHERE uid=${qs(evUid)}`, '일정 번호');
    const added = sql(`SELECT n.notice_id, r.read_at IS NULL FROM cal_notice n JOIN cal_notice_recv r ON r.notice_id=n.notice_id
      WHERE n.notice_id > ${START} AND n.kind='pe_added' AND n.target_type='pevent' AND n.target_id=${eid} AND r.user_id=${T}`, 'pe_added');
    ok('N1 T 에게 pe_added 한 줄(안 읽음)', added.length === 1 && added[0][1] === '1', S(added));
    ok('N1 W(고친 사람)는 받지 않는다', num(`SELECT COUNT(*) FROM cal_notice_recv r JOIN cal_notice n ON n.notice_id=r.notice_id WHERE n.notice_id > ${START} AND n.target_id=${eid} AND n.target_type='pevent' AND r.user_id=${W}`) === 0);

    // N2 두 번 고치기 → 한 줄로 합침
    const e1 = await save({ startTime: '14:00', endTime: '15:00' });
    const e2 = await save({ title: TAG + ' 가상 점검 회의(장소 확정)' });
    ok('N2 두 번 고치기', e1.ok && e2.ok, S([e1.err, e2.err]));
    const ch = sql(`SELECT n.notice_id, JSON_LENGTH(JSON_EXTRACT(n.detail,'$.hist')), JSON_EXTRACT(n.detail,'$.n'), r.read_at IS NULL
      FROM cal_notice n JOIN cal_notice_recv r ON r.notice_id=n.notice_id
      WHERE n.notice_id > ${START} AND n.kind='pe_changed' AND n.target_type='pevent' AND n.target_id=${eid} AND r.user_id=${T}`, 'pe_changed');
    ok('N2 T 의 변경 알림은 한 줄(합침), 바꾼 기록 둘, n 2, 안 읽음', ch.length === 1 && ch[0][1] === '2' && ch[0][2] === '2' && ch[0][3] === '1', S(ch));
    if (ch.length !== 1) { undecide('N3 화면', '합친 변경 알림이 없어 화면을 볼 수 없다'); }
    else {
      // N3 그 알림을 W 에게도 이어 붙여 W 의 위젯으로 본다
      const nid = Number(ch[0][0]);
      sql(`INSERT INTO cal_notice_recv (user_id, notice_id, read_at, created_at) VALUES (${W}, ${nid}, NULL, UTC_TIMESTAMP(3))`, 'W 받음 붙이기');
      await ev(`(async () => { if(ntOpen()) closeModal('#noticeModal'); NT.lastAt = 0; await ntCheckNow(); return true; })()`);
      const n0 = await J(`({ unread: NT.unread, badge: (document.querySelector('#btnBell .nb-badge') || {}).textContent || '', label: document.getElementById('btnBell').getAttribute('aria-label') })`);
      ok('N3 종 배지와 이름에 안 읽은 수', n0.unread >= 1 && n0.badge !== '' && /안 읽음 \d+건/.test(n0.label), S(n0));
      await ev(`(document.getElementById('btnBell').click(), true)`);
      const listed = await waitFor(`NT.loaded && !NT.loading && !!document.querySelector('#nsList .nb-row[data-ntid="${nid}"]')`, 15000);
      ok('N3 알림 화면에 그 줄', listed);
      const picked = await waitFor(`NT.sel === ${nid} && !!(NT.cur && NT.cur.n && NT.cur.n.id === ${nid})`, 15000);
      ok('N3 가장 최근의 안 읽은 알림(그 줄)을 골랐다', picked, S(await J('({ sel: NT.sel, top: (document.querySelector("#nsList .nb-row") || {}).dataset })')));
      if (!picked) await ev(`(async () => { await ntSelect(${nid}); return true; })()`);
      await waitFor(`!!document.querySelector('#nsPane .nd-hh')`, 15000);
      const pane = await J(`({ chg: document.querySelectorAll('#nsPane .nd-chg .nd-cl').length, hist: document.querySelectorAll('#nsPane .nd-hist li').length,
        go: !!(document.getElementById('nsGo') && !document.getElementById('nsGo').disabled), gtag: (document.querySelector('#nsPane .nd-gtag') || {}).textContent || '', row: document.querySelector('#nsList .nb-row[data-ntid="${nid}"]').className })`);
      ok('N3 오른쪽: 바뀐 내용 줄, 바꾼 기록 둘, [이 일정 달력에서 찾기] 눌림, 회색 꼬리표 없음', pane.chg >= 1 && pane.hist === 2 && pane.go && !pane.gtag, S(pane));
      ok('N3 고른 줄은 읽음 표시', !/\bunread\b/.test(pane.row), pane.row);
      ok('N3 읽음이 DB 에 적혔다(W 의 받음 줄)', num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND notice_id=${nid} AND read_at IS NOT NULL`) === 1);
      ok('N3 T 의 받음은 그대로 안 읽음', num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${T} AND notice_id=${nid} AND read_at IS NULL`) === 1);
      if (pane.go) {
        await ev(`(document.getElementById('nsGo').click(), true)`);
        const moved = await waitFor(`!ntOpen() && pcOn() && PCAL.anchor === ${S(DAY)} && !PCAL.loading && !!document.querySelector('#pcView .pc-ev.pc-hl[data-ev="${evUid}"]')`, 20000);
        ok('N3 [이 일정 달력에서 찾기]: 화면 닫힘, 과제 탭, 그 날짜, 그 칩 강조', moved, S(await J(`({ open: ntOpen(), pc: pcOn(), anchor: PCAL.anchor, hl: PCAL.hl })`)));
        const gone = await waitFor(`!document.querySelector('#pcView .pc-ev.pc-hl')`, 10000);
        ok('N3 강조는 몇 초 뒤 걷힌다', gone);
      }
    }

    // N4 전체 메시지(관리자일 때만)
    const role = one(`SELECT edit_role FROM app_user WHERE user_id=${W}`);
    if (role !== 'admin') undecide('N4 전체 메시지', `W 가 관리자가 아니다(${role})`);
    else {
      const t0 = num(`SELECT COUNT(*) FROM cal_notice_recv r JOIN cal_notice n ON n.notice_id=r.notice_id WHERE r.user_id=${T} AND n.kind='broadcast'`);
      const b = await J(`(async () => { const r = await hostRequest('broadcastSend', { title: ${S(TAG + ' 가상 전체 안내')}, body: '루프 시험 메시지입니다.' }, 30000); return { ok: !!(r && r.ok), id: r && r.id, n: r && r.n, err: r && r.error || null }; })()`);
      ok('N4 보내기', b.ok && Number(b.id) > START, S(b));
      if (b.ok) {
        bid = Number(b.id);
        const t1 = num(`SELECT COUNT(*) FROM cal_notice_recv r JOIN cal_notice n ON n.notice_id=r.notice_id WHERE r.user_id=${T} AND n.kind='broadcast'`);
        ok('N4 T 의 받음이 하나 늘었다', t1 === t0 + 1, `${t0} → ${t1}`);
        ok('N4 보낸 사람(W)은 받지 않는다', num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND notice_id=${bid}`) === 0);
        const active = num(`SELECT COUNT(*) FROM app_user WHERE is_active=1 AND user_id<>${W}`);
        ok('N4 받는 사람 수 = 보낸 사람 뺀 활성 사용자', Number(b.n) === active && num(`SELECT COUNT(*) FROM cal_notice_recv WHERE notice_id=${bid}`) === active, `${b.n} / ${active}`);
        const l = await J(`(async () => { const r = await hostRequest('broadcastList', {}, 20000); return r && r.ok ? (r.rows || []).find(x => String(x.id) === ${S(String(bid))}) || null : null; })()`);
        ok('N4 보낸 목록에 읽음 0/m', !!l && Number(l.read) === 0 && Number(l.total) === active, S(l));
      }
    }

    // N5 일정 삭제가 T 의 안 읽은 변경을 대신한다(한 트랜잭션): 수는 그대로, top 은 새 삭제 줄
    if (ch.length === 1) {
      const tSig = () => {
        const n = Math.min(100, num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${T} AND read_at IS NULL AND created_at >= UTC_TIMESTAMP(3) - INTERVAL 90 DAY`, 'T 안 읽은 수'));
        const top = sql(`SELECT r.notice_id, DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i:%s.%f'), n.kind FROM cal_notice_recv r JOIN cal_notice n ON n.notice_id = r.notice_id
          WHERE r.user_id=${T} AND r.read_at IS NULL AND r.created_at >= UTC_TIMESTAMP(3) - INTERVAL 90 DAY ORDER BY r.created_at DESC, r.notice_id DESC LIMIT 1`, 'T 의 top');
        return { n, top: top.length ? top[0].join('|') : '', kind: top.length ? top[0][2] : '' };
      };
      const before = tSig();
      const unreadChg = () => num(`SELECT COUNT(*) FROM cal_notice n JOIN cal_notice_recv r ON r.notice_id=n.notice_id WHERE n.notice_id > ${START} AND n.kind='pe_changed' AND n.target_type='pevent' AND n.target_id=${eid} AND r.user_id=${T} AND r.read_at IS NULL`);
      ok('N5 준비: T 에게 안 읽은 변경 줄', unreadChg() === 1, S(before));
      const d = await J(`(async () => { PCAL.anchor = ${S(DAY)}; await pcLoad(); const e = pcEv(${S(evUid)}); if(!e) return { ok: false, err: 'none' };
        const r = await hostRequest('projectCalendarDelete', { projectUid: e.projectUid, eventUid: e.eventUid, expectedVersion: e.rowVersion, mutationUid: pcUuid() }, 20000);
        return { ok: !!(r && r.ok), notified: r && r.data ? r.data.notified : null, err: r && r.error || null }; })()`);
      ok('N5 일정 지우기(참여자 T 그대로)', d.ok, S(d));
      if (d.ok) {
        const after = tSig();
        ok('N5 T 의 안 읽은 변경 줄은 없어졌다(삭제가 대신함)', unreadChg() === 0);
        ok('N5 T 에게 안 읽은 삭제 줄 하나', num(`SELECT COUNT(*) FROM cal_notice n JOIN cal_notice_recv r ON r.notice_id=n.notice_id WHERE n.notice_id > ${START} AND n.kind='pe_deleted' AND n.target_type='pevent' AND n.target_id=${eid} AND n.occ_date IS NULL AND r.user_id=${T} AND r.read_at IS NULL`) === 1);
        ok('N5 안 읽은 수는 그대로(수만 보면 새 알림을 놓친다)', after.n === before.n, `${before.n} → ${after.n}`);
        ok('N5 가장 최근 안 읽은 받음(top)이 바뀌었고 새 삭제 줄이다', after.top !== before.top && after.kind === 'pe_deleted', `${before.top} → ${after.top}`);
      }
    }

    // N6 W 의 호스트 명령 모양(읽기와, 아무것도 바꾸지 않는 모두 읽음)
    const c6 = await J(`hostRequest('noticeCount', {}, 15000)`);
    ok('N6 noticeCount 회신에 top(null 또는 { id, at })', !!c6 && c6.ok === true && 'top' in c6 && (c6.top === null || (Number(c6.top.id) > 0 && !isNaN(Date.parse(c6.top.at)))), S(c6));
    //  N3 에서 W 에게 붙인 받음은 N5 의 삭제가 T 의 변경 줄을 지울 때 CASCADE 로 같이 없어진다. 커서를 보려면 W 에게 줄 둘을 다시 붙인다
    const n6ids = num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W}`) >= 2 ? [] : sql(`SELECT notice_id FROM cal_notice WHERE notice_id > ${START} AND notice_id NOT IN (SELECT notice_id FROM cal_notice_recv WHERE user_id=${W}) ORDER BY notice_id DESC LIMIT 2`, 'N6 줄 찾기').map((r) => r[0]);
    for (const id of n6ids) sql(`INSERT INTO cal_notice_recv (user_id, notice_id, read_at, created_at) VALUES (${W}, ${Number(id)}, NULL, UTC_TIMESTAMP(3))`, 'N6 W 받음 붙이기');
    const l1 = await J(`hostRequest('noticeList', {}, 20000)`);
    const rows1 = (l1 && l1.ok && l1.rows) || [];
    if (!rows1.length) undecide('N6 값 커서', 'W 의 알림이 없다');
    else {
      const c = rows1[0];
      const l2 = await J(`hostRequest('noticeList', { beforeAt: ${S(c.createdAt)}, beforeId: ${c.id} }, 20000)`);
      const older = (l2 && l2.ok && l2.rows) || [];
      ok('N6 noticeList 값 커서: 그 줄보다 앞선 받음만', l2 && l2.ok && older.every((x) => Date.parse(x.createdAt) < Date.parse(c.createdAt) || (x.createdAt === c.createdAt && x.id < c.id)) && !older.some((x) => x.id === c.id), S({ n: older.length, err: l2 && l2.error }));
      const half = await J(`hostRequest('noticeList', { beforeAt: ${S(c.createdAt)} }, 20000)`);
      ok('N6 반쪽 커서는 거절(invalid)', half && half.ok === false && half.error && half.error.kind === 'invalid', S(half));
    }
    const u0 = num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND read_at IS NULL`);
    const ra = await J(`hostRequest('noticeReadAll', { upToAt: '2000-01-01T00:00:00.000Z', upToId: 1 }, 20000)`);
    ok('N6 noticeReadAll upTo: 그 시각 뒤의 알림은 그대로 안 읽음', ra && ra.ok && Number(ra.n) === 0 && num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND read_at IS NULL`) === u0, S({ ra, u0 }));

    // N7 지우기(내 목록에서만). 시험 사건은 이 일정(eid)을 대상으로 만들어 정리(finally)가 같이 지운다
    const mk = (t) => Number(one(`INSERT INTO cal_notice (kind, actor_user_id, target_type, target_id, project_id, title_snap, detail, actor_extra, created_at, updated_at)
      VALUES ('pe_added', ${T}, 'pevent', ${eid}, NULL, ${qs(TAG + ' ' + t)}, '{"v":1}', 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)); SELECT LAST_INSERT_ID();`, 'N7 시험 사건'));
    const OLD = '2000-01-01 00:00:00.000';   // 시험 줄만 이 시각에 붙인다. 모두 지우기의 커서도 이 시각(W 의 진짜 알림은 덮지 않는다)
    const ka = mk('지우기 하나'), kb = mk('읽은 옛 줄'), kc = mk('안 읽은 옛 줄'), kd = mk('커서 뒤 안 읽은 줄');
    if (!(ka > START && kb > ka && kc > kb && kd > kc)) undecide('N7 지우기', '시험 사건을 만들지 못했다');
    else {
      sql(`INSERT INTO cal_notice_recv (user_id, notice_id, read_at, created_at) VALUES
        (${W}, ${ka}, NULL, UTC_TIMESTAMP(3)), (${T}, ${ka}, NULL, UTC_TIMESTAMP(3)),
        (${W}, ${kb}, '${OLD}', '${OLD}'), (${T}, ${kb}, '${OLD}', '${OLD}'),
        (${W}, ${kc}, NULL, '${OLD}'), (${W}, ${kd}, NULL, '${OLD}')`, 'N7 받음 붙이기');
      const mine = (id) => num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND notice_id=${id}`);
      const theirs = (id) => num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${T} AND notice_id=${id}`);
      const events = () => num(`SELECT COUNT(*) FROM cal_notice WHERE notice_id IN (${ka}, ${kb}, ${kc}, ${kd})`);
      const realAll = () => num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND notice_id NOT IN (${ka}, ${kb}, ${kc}, ${kd})`);
      const real0 = realAll();
      //  화면의 ✕ 로 첫 시험 줄을 지운다(✕ 는 줄을 고르지 않는다. 열 때 그 줄이 골라졌으면 자세히가 빈다)
      await ev(`(async () => { if(ntOpen()) closeModal('#noticeModal'); NT.lastAt = 0; await ntCheckNow(); return true; })()`);
      await ev(`(document.getElementById('btnBell').click(), true)`);
      const shown = await waitFor(`NT.loaded && !NT.loading && !!document.querySelector('#nsList .nb-row[data-ntid="${ka}"] .nb-del')`, 15000);
      ok('N7 화면에 시험 줄과 ✕', shown);
      if (shown) {
        const sel0 = await ev('NT.sel');
        await ev(`(document.querySelector('#nsList .nb-row[data-ntid="${ka}"] .nb-del').click(), true)`);
        const goneRow = await waitFor(`!document.querySelector('#nsList .nb-row[data-ntid="${ka}"]')`, 15000);
        const sel1 = await ev('NT.sel');
        ok('N7 ✕: 줄이 빠지고, 고른 줄은 그대로(지운 줄을 골랐었으면 비움)', goneRow && sel1 === (sel0 === ka ? null : sel0), S({ goneRow, sel0, sel1 }));
      }
      ok('N7 ✕: W 의 받음 줄만 지웠다(T 의 줄, 사건 행은 남는다)', mine(ka) === 0 && theirs(ka) === 1 && events() === 4, S({ w: mine(ka), t: theirs(ka), ev: events() }));
      const again = await J(`hostRequest('noticeDelete', { id: ${ka} }, 20000)`);
      ok('N7 다시 지워도 성공, n 0', again && again.ok === true && Number(again.n) === 0, S(again));
      const half = await J(`hostRequest('noticeDeleteAll', {}, 20000)`);
      ok('N7 커서 없는 모두 지우기는 거절(invalid)', half && half.ok === false && half.error && half.error.kind === 'invalid', S(half));
      //  커서 (2000-01-01, kc) 는 kb(읽음), kc(안 읽음)만 덮는다. 같은 시각이라도 번호가 큰 kd 는 커서 뒤다. W 의 진짜 줄이 하나라도 덮이면 돌리지 않는다
      const covered = num(`SELECT COUNT(*) FROM cal_notice_recv WHERE user_id=${W} AND notice_id NOT IN (${ka}, ${kb}, ${kc}, ${kd}) AND (created_at < '${OLD}' OR (created_at = '${OLD}' AND notice_id <= ${kc}))`);
      if (covered !== 0) undecide('N7 모두 지우기', `W 의 진짜 알림 ${covered}건이 2000-01-01 커서 안에 있다(지우지 않으려고 건너뜀)`);
      else {
        const dr = await J(`hostRequest('noticeDeleteAll', { upToAt: '2000-01-01T00:00:00.000Z', upToId: ${kc} }, 20000)`);
        ok('N7 모두 지우기: 커서까지 W 의 읽은 줄과 안 읽은 줄 둘', dr && dr.ok && Number(dr.n) === 2 && mine(kb) === 0 && mine(kc) === 0, S({ dr, b: mine(kb), c: mine(kc) }));
        ok('N7 같은 시각이라도 커서 뒤의 안 읽은 줄은 남는다', mine(kd) === 1, S({ d: mine(kd) }));
        ok('N7 T 의 줄과 사건 행은 그대로', theirs(kb) === 1 && events() === 4, S({ t: theirs(kb), ev: events() }));
        ok('N7 W 의 진짜 알림(읽음, 안 읽음)은 그대로', realAll() === real0, `${real0} → ${realAll()}`);
      }
      try { await ev(`(() => { if(ntOpen()) closeModal('#noticeModal'); return true; })()`); } catch (_) {}
    }
  } finally {
    //  정리: 화면 닫기, 참여자 비우기, 일정 지우기(호스트 명령), 이 루프의 알림 사건 지우기(SQL, 키 조건)
    try { await ev(`(() => { if(ntOpen()) closeModal('#noticeModal'); pcHlSet(null); return true; })()`); } catch (_) {}
    if (evUid) {
      try {
        const m = await ev(`(async () => { await pcLoad(); const e = pcEv(${S(evUid)}); if(!e) return 'none'; if(!e.members || !e.members.length) return 'empty';
          const r = await hostRequest('projectCalendarPatch', { projectUid: e.projectUid, eventUid: e.eventUid, field: 'members', expected: e.members.map(m => m.loginId), value: [], mutationUid: pcUuid() }, 20000); return r && r.ok ? 'ok' : 'fail'; })()`);
        const d = await ev(`(async () => { await pcLoad(); const e = pcEv(${S(evUid)}); if(!e) return 'none';
          const r = await hostRequest('projectCalendarDelete', { projectUid: e.projectUid, eventUid: e.eventUid, expectedVersion: e.rowVersion, mutationUid: pcUuid() }, 20000); return r && r.ok ? 'ok' : 'fail'; })()`);
        ok('정리: 참여자 비우기와 일정 지우기', m !== 'fail' && d !== 'fail', `${m}, ${d}`);
      } catch (e) { ok('정리: 참여자 비우기와 일정 지우기', false, e.message); }
    }
    try {
      const conds = [];
      if (eid) conds.push(`(target_type='pevent' AND target_id=${eid})`);
      if (bid) conds.push(`(kind='broadcast' AND notice_id=${bid})`);
      if (conds.length) {
        sql(`DELETE FROM cal_notice WHERE notice_id > ${START} AND (${conds.join(' OR ')})`, '알림 정리');
        const left = num(`SELECT COUNT(*) FROM cal_notice WHERE notice_id > ${START} AND (${conds.join(' OR ')})`);
        ok('정리: 이 루프의 알림 사건과 받음 줄이 남지 않았다', left === 0, String(left));
      }
    } catch (e) { ok('정리: 알림 지우기', false, e.message); }
    try { await ev(`(async () => { NT.lastAt = 0; await ntCheckNow(); return true; })()`); } catch (_) {}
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
