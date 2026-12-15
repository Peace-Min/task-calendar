#!/usr/bin/env node
/* ============================================================================
 *  tests/loop-same-name.mjs: 과제 표시 이름 실DB 루프 (docs/SAME-NAME-IDENT.md, 구조 26, 2026-12-04, 12/07 표시 이름으로 바꿈)
 * ----------------------------------------------------------------------------
 *  디버그 위젯(TC_DEBUG_PORT=9222)에 붙어 표시 이름을 실제 DB 로 돌린다. 가짜 과제 만들기, 확인, 정리는 root mysql 로,
 *  표시와 저장은 앱(메인 창, 관리 창)으로 한다. 근태는 저장과 보내기 없이 근태 함수만 실제 목록 값으로 돌린다(SL6, SL7, 12/07 늘 한 블록).
 *  전제: DB 구조 26(project.ident_name), 위젯에 로그인, 과제 표에 구분과 발주처가 하나 이상(가짜 과제가 그 번호를 빌린다).
 *  만드는 것: 사업명이 zzSN-<seed> 로 시작하는 가짜 과제 둘. 통상명칭이 같고(zzSN-<seed> 가상 통합) A 만 표시 이름이 있다.
 *    이 루프는 과제를 캘린더에 넣지 않는다(내 과제 목록, 근태 기록을 건드리지 않는다. 근태 보내기, 저장 단추를 누르지 않는다).
 *  보는 것:
 *    SL1 목록 읽기(loadProjects)가 표시 이름을 싣는다: A 는 '북부', B 는 빈 값. 목록의 name 은 둘 다 통상명칭 그대로
 *    SL2 표시 함수: A 는 '북부'(통상명칭 대신, HTML 도 같은 글자, 꼬리표 없음), B 는 통상명칭
 *    SL3 같은 이름 묶음에 그 이름이 있고, A 와 B 는 화면 이름이 달라 겹침 수에 들지 않는다. 표시 이름 '북부' 로 A 가 찾힌다
 *    SL4 메인 창 공식 과제 창(찾아보기): 표시 이름 열에 A 의 '북부', 같은 이름 체크는 없다(관리 화면 전용)
 *    SL5 관리 창(관리자만, 아니면 판정 불가): 같은 이름 체크가 서고 B 칸은 빈 칸(갈리므로 '비어 있음' 없음), 편집 창으로 B 에 '남부' 저장(DB 확인),
 *        표시 이름을 보내지 않은 저장은 지금 값을 지킨다, 31자는 호스트가 거절한다(DB 그대로)
 *    SL6 근태(12/07 사용자 결정): 같은 통상명칭은 표시 이름과 상관없이 근태 목록 한 줄(통상명칭, 묶인 과제 줄 '북부' 와 통상명칭이 공식 순서로),
 *        대표 과제는 실제 목록(dbCatalog, 관리 화면 순서)에서 앞선 과제, A 줄과 B 줄 어느 것으로 되살려도 묶음 블록(대표 과제 id),
 *        회사 글은 한 머리(표시 이름 없음), 저장 payload 는 대표 과제 한 줄, 회사 글의 [통상명칭] 머리도 묶음 블록
 *    SL7 근태: B 에 A 와 같은 '북부' 를 적어도(root SQL) 묶음은 그대로 한 줄(묶인 과제 줄은 둘 다 '북부').
 *        끝나면 B 를 빈 값으로 돌린다(SL5 가 빈 값을 본다)
 *  정리(finally): 이 루프가 만든 가짜 과제 둘을 키 조건(id)으로 지우고 목록을 다시 읽는다.
 *  실행: TC_TEST_DB_ADMIN_PW=… node tests/loop-same-name.mjs [--port=9222] [--seed=N]
 *  종료코드: 0 통과, 1 실패, 2 판정 없음(전제 불충족, 초록 아님)
 *
 *  ★ 2026-12-15 단계 B 셋째 걸음(docs/WEB-SPLIT.md 3.B.8)에서 코드만 읽고 고쳤다. 실위젯으로 돌려 보지 못했다.
 *    메인 창 문서에는 공식 과제 창(openOfficialModal, #officialModal)과 겹침 수(offDupClashIds, admin.js)가 없다.
 *    SL3 의 겹침 수는 관리 창에서 본다(SL5 와 같이, 관리자만). SL4(메인 창 찾아보기)는 새 구조에서 열 길이가 없어
 *    판정 불가로 센다(통과로 세지 않는다. 그래서 이 루프는 SL4 를 지우거나 옮기기 전까지 종료코드 2 다).
 * ==========================================================================*/
import { spawnSync } from 'node:child_process';
import { isAdminWinUrl, openAdminWindow, ADMIN_HUB_OPEN_JS, closeAdminWindow } from './loop-adminwin.mjs';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const PORT = Number(process.env.TC_DEBUG_PORT || arg('port', '9222'));
const SEED = arg('seed', String(Date.now() % 100000));
const TAG = `zzSN-${SEED}`;
const COMMON = `${TAG} 가상 통합`;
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

/* ── 최소 CDP(대상 하나에 붙는 평가기) ── */
async function attach(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0; const pend = new Map();
  await new Promise((r, j) => { const t = setTimeout(() => j(new Error('WS 시간 초과')), 10000);
    ws.addEventListener('open', () => { clearTimeout(t); r(); }, { once: true }); ws.addEventListener('error', () => { clearTimeout(t); j(new Error('WS 오류')); }, { once: true }); });
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const ev = (x) => new Promise((r, j) => {
    const i = ++id;
    const to = setTimeout(() => { pend.delete(i); j(new Error('CDP 시간 초과')); }, 60000);
    pend.set(i, (m) => { clearTimeout(to); m.result?.exceptionDetails ? j(new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 300))) : r(m.result?.result?.value); });
    ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression: x, awaitPromise: true, returnByValue: true } }));
  });
  const J = async (x) => JSON.parse(await ev(`(async () => JSON.stringify((await (${x})) ?? null))()`));
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(fn)) return true; await sleep(250); } return false; };
  return { ev, J, waitFor, close: () => { try { ws.close(); } catch (_) {} } };
}
async function mainTarget() {
  let list; try { list = await (await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(4000) })).json(); } catch { return null; }
  return (list || []).find((x) => x.type === 'page' && x.webSocketDebuggerUrl && /tcapp\.local/i.test(x.url || '') && !/peer(win)?=1|[?&]win=(admin|attend)/.test(x.url || '')) || null;
}

async function main() {
  const mt = await mainTarget();
  if (!mt) stop2(`CDP(포트 ${PORT})에 붙지 못했다. 위젯을 TC_DEBUG_PORT=${PORT} 로 띄우고 로그인해 두세요.`);
  const M = await attach(mt.webSocketDebuggerUrl);
  let A = 0, B = 0, admin = null;
  try {
    let col;
    try { col = num("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project' AND COLUMN_NAME = 'ident_name'", '칸 확인'); } catch (e) { stop2(e.message); }
    if (col !== 1) stop2('DB 에 project.ident_name 이 없다(구조 26 전)');
    const env = await M.J(`({ healthy: (typeof conn!=='undefined' && conn==='ok' && bootOk), online: dbOnline })`);
    if (!env.healthy || !env.online) stop2('위젯이 정상 연결 상태가 아니다: ' + S(env));
    const ref = sql('SELECT section_id, customer_id FROM project ORDER BY id LIMIT 1', '번호 빌리기')[0];
    if (!ref) stop2('과제 표가 비어 구분과 발주처 번호를 빌릴 수 없다');

    //  가짜 과제 둘(같은 통상명칭, A 만 표시 이름)
    const ins = (suffix, ident) => sql(`INSERT INTO project (section_id, customer_id, project_name, contract_name, common_name, ident_name)
      VALUES (${Number(ref[0])}, ${Number(ref[1])}, ${qs(TAG + ' 가상 통합 시스템 사업 ' + suffix)}, '', ${qs(COMMON)}, ${qs(ident)}); SELECT LAST_INSERT_ID();`, '가짜 과제 만들기');
    A = Number(ins('A', '북부')[0][0]); B = Number(ins('B', '')[0][0]);
    if (!(A > 0 && B > 0)) throw new Error('가짜 과제 번호를 받지 못했다');
    const uidA = one(`SELECT uid FROM project WHERE id=${A}`), uidB = one(`SELECT uid FROM project WHERE id=${B}`);
    const idA = 'db-' + uidA, idB = 'db-' + uidB;
    console.log(`  과제 A=${A}, B=${B}, 통상명칭 ${COMMON}`);
    await M.ev(`(hpost({ cmd: 'loadProjects' }), 1)`);
    const got = await M.waitFor(`(!!dbCatalogById(${S(idA)}) && !!dbCatalogById(${S(idB)}))`, 20000);
    if (!got) throw new Error('목록 다시 읽기(loadProjects)에 가짜 과제가 오지 않았다');

    // SL1 목록 읽기
    const rows = await M.J(`[${S(idA)}, ${S(idB)}].map(id => { const c = dbCatalogById(id); return { name: c.name, ident: c.ident }; })`);
    ok('SL1 목록 읽기가 표시 이름을 싣는다(A 북부, B 빈 값), 이름은 통상명칭 그대로', rows[0].ident === '북부' && rows[1].ident === '' && rows[0].name === COMMON && rows[1].name === COMMON, S(rows));

    // SL2 표시 함수
    const lab = await M.J(`({ a: catLabel(dbCatalogById(${S(idA)})), b: catLabel(dbCatalogById(${S(idB)})), h: catLabelHtml(dbCatalogById(${S(idA)})) })`);
    ok('SL2 표시 함수: A 는 표시 이름(통상명칭 대신), B 는 통상명칭, HTML 도 같은 글자(꼬리표 없음)',
      lab.a === '북부' && lab.b === COMMON && lab.h === '북부', S(lab));

    // SL3 같은 이름 묶음, 겹침 수, 표시 이름 찾기
    //  ★ 단계 B 셋째 걸음: offDupClashIds(겹침 수)는 admin.js 몫이라 메인 창에 없다. 메인 창에서는 묶음과 찾기(core)를 보고,
    //    겹침 수는 관리 창에서 본다(clashIn). 함수가 메인 창에 있는 옛 빌드면 예전처럼 여기서 함께 본다.
    const CLASH_JS = `[...offDupClashIds(dbCatalog)].filter(id => id === ${S(idA)} || id === ${S(idB)})`;
    const dup = await M.J(`({ has: offDupNames(dbCatalog).has(${S(COMMON)}), clash: (typeof offDupClashIds === 'function') ? ${CLASH_JS} : null, hit: offMatches(dbCatalogById(${S(idA)}), { q: offNorm('북부'), stOff: new Set() }), miss: offMatches(dbCatalogById(${S(idB)}), { q: offNorm('북부'), stOff: new Set() }) })`);
    const clashLater = dup.clash === null;
    ok(clashLater ? 'SL3 같은 이름 묶음, 표시 이름으로 A 만 찾힌다(겹침 수는 관리 창에서 SL3b)' : 'SL3 같은 이름 묶음, A 와 B 는 화면 이름이 달라 겹침 수에 들지 않는다, 표시 이름으로 A 만 찾힌다',
      dup.has && (clashLater || dup.clash.length === 0) && dup.hit === true && dup.miss === false, S(dup));

    // SL4 메인 창 찾아보기
    //  ★ 단계 B 셋째 걸음: 메인 창에는 공식 과제 창이 없다(관리 창 web/admin.html 에만 있다). 앱에 메인 창 찾아보기를 여는 길이 없으므로
    //    판정 불가로 드러낸다(통과로 세지 않는다). 옛 빌드(메인 창에 openOfficialModal 이 있다)면 예전처럼 본다.
    if (!(await M.ev(`typeof openOfficialModal === 'function' && !!document.getElementById('officialModal')`))) {
      undecide('SL4 메인 창 찾아보기', '새 구조에서 열 길이 없어 건너뜀(메인 창 문서에 #officialModal, openOfficialModal 이 없다, 단계 B)');
    } else {
    const view = await M.J(`(async () => { openOfficialModal(); await new Promise(r => setTimeout(r, 400));
      const s = document.getElementById('offSearch'); s.value = ${S(TAG)}; s.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 300));
      const cell = id => { const r = document.querySelector('#offList .off-row[data-id="' + id + '"]'); const c = r && r.querySelector('.off-idn'); return c ? c.textContent : null; };
      const out = { a: cell(${S(idA)}), b: cell(${S(idB)}), dupHidden: document.getElementById('offDupWrap').classList.contains('hidden') };
      s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); closeModal('#officialModal'); return out; })()`);
    ok('SL4 찾아보기: 표시 이름 열에 A 의 표시 이름, B 는 빈 칸, 같은 이름 체크는 없다', view.a === '북부' && view.b === '' && view.dupHidden === true, S(view));
    }

    // SL6, SL7 근태(6절, 12/07 늘 한 블록). 내 캘린더에 넣지 않고(저장 없음) 실제 목록 값으로 근태 함수만 돌린다. 보내기와 저장 단추는 누르지 않는다.
    //  L = 근태 창 payload 와 같은 꼴의 과제 목록(이 두 과제만, ord = 실제 dbCatalog 자리 = 관리 화면 순서). rep = 그 순서에서 앞선 과제
    const attendProbe = `(function(){
      const rank = id => dbCatalog.findIndex(function(d){ return d.id === id; });
      const L = [${S(idA)}, ${S(idB)}].map(function(id){ const c = dbCatalogById(id); return { key: id, name: String(c.name), ident: c.ident || '', color: '#3e5be0', g: 0, ord: rank(id) }; });
      const rep = rank(${S(idA)}) < rank(${S(idB)}) ? ${S(idA)} : ${S(idB)}, ord = rep === ${S(idA)} ? [${S(idA)}, ${S(idB)}] : [${S(idB)}, ${S(idA)}];
      const P = atNormProjects(L), all = atNormProjectsAll(L), names = P.map(function(x){ return x.name; });
      const back = id => atSavedParts({ memo: '', content: '', lines: [{ catUid: id, name: ${S(COMMON)}, hours: 5, body: '- 설계 검토' }] }, names, all).blocks.map(function(b){ return [b.catId, b.name]; });
      const blocks = [{ name: ${S(COMMON)}, catId: rep, hours: 5, text: '- 설계 검토\\n- 정기 점검' }];
      const text = atCompose(blocks, '');
      return { rep: rep, list: P.map(function(x){ return [x.key, x.name, atLabel(x.name, x.key)]; }),
        mem: (P[0] && P[0].mem || []).map(function(m){ return m.key; }), memNames: atMemNames(P[0] && P[0].mem), ord: ord,
        backA: back(${S(idA)}), backB: back(${S(idB)}), text: text, pay: atHoursPayload(blocks).map(function(l){ return [l.name, l.catUid, l.hours]; }),
        old: atSavedParts({ content: '[' + ${S(COMMON)} + '] : 5' }, names, all).blocks.map(function(b){ return [b.name, b.catId]; }) };
    })()`;
    const a6 = await M.J(attendProbe);
    const nameOf = (id) => (id === idA ? '북부' : COMMON);
    ok('SL6 근태 한 줄(통상명칭, 대표 과제는 관리 화면 순서에서 앞선 과제), 묶인 과제 줄은 공식 순서의 화면 이름',
      S(a6.list) === S([[a6.rep, COMMON, COMMON]]) && S(a6.mem) === S(a6.ord) && S(a6.memNames) === S(a6.ord.map(nameOf)), S({ list: a6.list, mem: a6.mem, memNames: a6.memNames }));
    ok('SL6 A 줄과 B 줄 어느 것으로 되살려도 묶음 블록(대표 과제 id)', S(a6.backA) === S([[a6.rep, COMMON]]) && S(a6.backB) === S([[a6.rep, COMMON]]), S({ a: a6.backA, b: a6.backB }));
    ok('SL6 글로 보기(회사 글)는 한 머리, 표시 이름 없음', a6.text === `[${COMMON}] : 5\n- 설계 검토\n- 정기 점검` && !/북부/.test(a6.text), S(a6.text));
    ok('SL6 저장 payload 는 대표 과제 한 줄, 이름은 통상명칭', S(a6.pay) === S([[COMMON, a6.rep, 5]]), S(a6.pay));
    ok('SL6 회사 글의 [통상명칭] 머리도 묶음 블록으로 되살린다', S(a6.old) === S([[COMMON, a6.rep]]), S(a6.old));
    sql(`UPDATE project SET ident_name = '북부' WHERE id = ${B}`, 'B 표시 이름을 A 와 같게');
    await M.ev(`(hpost({ cmd: 'loadProjects' }), 1)`);
    if (!(await M.waitFor(`((dbCatalogById(${S(idB)}) || {}).ident === '북부')`, 20000))) throw new Error('B 의 표시 이름이 목록에 오지 않았다');
    const a7 = await M.J(attendProbe);
    ok('SL7 근태, 표시 이름이 겹쳐도 묶음은 그대로 한 줄(묶인 과제 줄은 둘 다 북부)', S(a7.list) === S([[a7.rep, COMMON, COMMON]]) && S(a7.memNames) === S(['북부', '북부']), S({ list: a7.list, memNames: a7.memNames }));
    sql(`UPDATE project SET ident_name = '' WHERE id = ${B}`, 'B 표시 이름 비우기');
    await M.ev(`(hpost({ cmd: 'loadProjects' }), 1)`);
    await M.waitFor(`((dbCatalogById(${S(idB)}) || {}).ident === '')`, 20000);

    // SL5 관리 창(관리자만)
    const role = await M.J(`(async () => { const r = await hostRequest('userInfoGet', {}, 15000); return r && r.ok && r.info ? r.info.edit_role : null; })()`);
    if (role !== 'admin') {
      undecide('SL5 관리 창', '로그인한 사람이 관리자가 아니다(' + role + ')');
      if (clashLater) undecide('SL3b 겹침 수(관리 창)', '로그인한 사람이 관리자가 아니라 관리 창을 열 수 없다');
      return;
    }
    const at = await openAdminWindow(PORT, M.ev, 'projects');
    if (!at || !isAdminWinUrl(at.url)) throw new Error('관리 창 대상을 받지 못했다');
    admin = await attach(at.webSocketDebuggerUrl);
    if (!(await admin.waitFor(ADMIN_HUB_OPEN_JS, 20000))) throw new Error('관리 창의 허브가 열리지 않았다');
    await admin.waitFor(`(!!dbCatalogById(${S(idB)}))`, 20000);
    //  ★ 단계 B 셋째 걸음: SL3 에서 미룬 겹침 수(offDupClashIds 는 관리 창 몫). B 의 표시 이름은 SL7 뒤 빈 값으로 돌렸다(SL3 때와 같은 값).
    if (clashLater) {
      await admin.waitFor(`((dbCatalogById(${S(idB)}) || {}).ident === '')`, 20000);
      const clash = await admin.J(`(typeof offDupClashIds === 'function') ? ${CLASH_JS} : null`);
      ok('SL3b 관리 창: A 와 B 는 화면 이름이 달라 겹침 수에 들지 않는다', Array.isArray(clash) && clash.length === 0, S(clash));
    }
    const ad = await admin.J(`(async () => { const s = document.getElementById('offSearch'); s.value = ${S(TAG)}; s.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise(r => setTimeout(r, 300));
      const r = document.querySelector('#offList .off-row[data-id="' + ${S(idB)} + '"] .off-idn');
      return { wrap: !document.getElementById('offDupWrap').classList.contains('hidden'), n: document.getElementById('offDupN').textContent, b: r ? r.textContent : null }; })()`);
    ok('SL5 관리 창: 같은 이름 체크가 서고 B 칸은 빈 칸(화면 이름이 A 와 달라 비어 있음 표시 없음)', ad.wrap && ad.b === '', S(ad));

    //  저장 셋: 편집 창으로 '남부', 표시 이름 없이 보낸 저장, 31자 직접 전송
    const saveB = (how) => admin.ev(`(async () => { offEditOpen(${S(idB)}); await new Promise(r => setTimeout(r, 300));
      document.getElementById('offEdIdent').value = '남부';
      const orig = hpost; let sent = null;
      hpost = p => { if(p && p.cmd === 'saveProject'){ ${how === 'omit' ? 'delete p.identName;' : how === 'long' ? "p.identName = '" + '가'.repeat(31) + "';" : ''} sent = p; } return orig(p); };
      try{ offEdSaveNow(); } finally { hpost = orig; }
      await new Promise(r => setTimeout(r, 1500)); try{ closeModal('#officialEditModal'); }catch(_){}
      return !!sent; })()`);
    const identB = () => one(`SELECT ident_name FROM project WHERE id=${B}`);
    await saveB('set');
    ok('SL5 편집 창 저장: B 에 남부가 적힌다(DB)', identB() === '남부', identB());
    sql(`UPDATE project SET ident_name = '서부' WHERE id = ${B}`, '값 바꾸기');
    await saveB('omit');
    ok('SL5 표시 이름을 보내지 않은 저장은 지금 값을 지킨다', identB() === '서부', identB());
    await saveB('long');
    ok('SL5 31자는 호스트가 거절한다(DB 그대로)', identB() === '서부', identB());
  } finally {
    if (admin) { try { await admin.ev(`(() => { try{ closeModal('#officialEditModal'); }catch(_){} return 1; })()`); } catch (_) {}
      try { await closeAdminWindow(PORT, admin.ev); } catch (_) {} admin.close(); }
    const ids = [A, B].filter((x) => x > 0);
    if (ids.length) {
      try {
        sql(`DELETE FROM project WHERE id IN (${ids.join(',')}) AND project_name LIKE ${qs(TAG + '%')}`, '가짜 과제 지우기');
        ok('정리: 가짜 과제가 남지 않았다', num(`SELECT COUNT(*) FROM project WHERE project_name LIKE ${qs(TAG + '%')}`) === 0);
      } catch (e) { ok('정리: 가짜 과제 지우기', false, e.message); }
      try { await M.ev(`(hpost({ cmd: 'loadProjects' }), 1)`); } catch (_) {}
    }
    M.close();
  }
}

const watchdog = setTimeout(() => { console.error('[판정 없음] 루프가 5분 안에 끝나지 않았다'); process.exit(2); }, 300000);
main().then(() => {
  clearTimeout(watchdog);
  console.log(`\n${pass} 통과 / ${fail} 실패 / ${und} 판정 불가`);
  process.exit(fail ? 1 : und ? 2 : 0);
}, (e) => {
  clearTimeout(watchdog);
  console.error('[실패] ' + (e && e.stack || e));
  process.exit(fail ? 1 : 2);
});
