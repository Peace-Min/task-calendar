// 과제 최신화 틀(db/deploy/project-refresh/project-refresh.sql, docs/PROJECT-REFRESH.md)의 정적 계약.
//
//   MySQL 에 닿지 않는다. 실제 실행은 tools/db-rehearsal/rehearse-project-refresh.mjs(PM 이 개발 PC 에서 돌린다)가 본다.
//   여기서는 틀의 안전 장치(@apply 기본 0, 지우기와 DDL 없음, 안전 갱신 모드, 모든 바꾸기에 @apply 와 키 칸 조건,
//   붙여 넣는 자리와 NO_BACKSLASH_ESCAPES 감싸기), 문서 수식(허용 함수만, TRIM 없음), 그리고 LibreOffice 가 문서 수식을
//   다시 계산한 결과(tests/fixtures/project-refresh/lo-*.csv)가 가짜 장표의 셀 값을 글자 그대로 담는지 본다.
import { readFileSync } from 'node:fs';
import { test, assert, readText } from './harness.mjs';
import { mutate } from './ps-guard-lib.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const read = (p) => readText(R(p)).replace(/^﻿/, '');
const BF = await import(R('tools/project-refresh/build-fixture.mjs').href);
const RH = await import(R('tools/db-rehearsal/rehearse-project-refresh.mjs').href);

const TPL = read('db/deploy/project-refresh/project-refresh.sql');
const DOC = read('docs/PROJECT-REFRESH.md');
const RH_SRC = read('tools/db-rehearsal/rehearse-project-refresh.mjs');
const FIX = 'tests/fixtures/project-refresh/';

// SQL 주석(-- 부터 줄 끝, 글자 안은 빼고)을 걷는다
function stripSqlComments(sql) {
  let out = '', q = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (q) { out += ch; if (ch === q) { if (sql[i + 1] === q) { out += sql[++i]; } else q = null; } continue; }
    if (ch === "'" || ch === '`') { q = ch; out += ch; continue; }
    if (ch === '-' && sql[i + 1] === '-') { while (i < sql.length && sql[i] !== '\n') i++; out += '\n'; continue; }
    out += ch;
  }
  return out;
}
// 글자('...')를 빈 글자로 바꾼다(문장 안 키워드만 보려고)
const stripStrings = (sql) => sql.replace(/'(?:[^']|'')*'/g, "''");
// 문장 나누기(따옴표 밖 ;)
function statements(sql) {
  const out = []; let cur = '', q = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (q) { cur += ch; if (ch === q) { if (sql[i + 1] === q) cur += sql[++i]; else q = null; } continue; }
    if (ch === "'" || ch === '`') { q = ch; cur += ch; continue; }
    if (ch === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const checks = {
  //  ① 실행 방식 기본값과 붙여 넣는 자리
  defaults(tpl) {
    const code = stripSqlComments(tpl);
    const bare = stripStrings(code);   // 결과 탭 안내 글('SET @apply := 1; 로 고쳐') 은 빼고 본다
    assert.deepStrictEqual(bare.match(/SET @apply :=[^;]*;/g), ['SET @apply := 0;'], '@apply 는 한 번만, 기본 0 이어야 한다');
    assert.deepStrictEqual(bare.match(/SET @allow_mass_hide :=[^;]*;/g), ['SET @allow_mass_hide := 0;'], '@allow_mass_hide 는 한 번만, 기본 0 이어야 한다');
    for (const [v, slot] of [['@rows_project', RH.SLOT_P], ['@rows_customer', RH.SLOT_C]]) {
      assert.strictEqual(tpl.split(`SET ${v} := '\n${slot}\n';`).length, 2, `${v} 자리(${slot})가 한 번 있어야 한다`);
      assert.strictEqual(tpl.split(slot).length, 2, `자리 글 ${slot} 이 틀에 한 번만 있어야 한다`);
    }
    assert.ok(/INSTR\(@rows_project, '\(붙여 넣는 자리'\) = 0 AND INSTR\(@rows_customer, '\(붙여 넣는 자리'\) = 0/.test(code), '자리 글이 남았는지 보는 멈춤이 없다');
    assert.ok(/IF\(JSON_VALID\(@pj\)/.test(code) && /IF\(JSON_VALID\(@cj\)/.test(code), 'JSON_VALID 멈춤이 없다');
  },
  //  ② NO_BACKSLASH_ESCAPES 를 두 자리 바로 앞에서 켜고 바로 뒤에서 되돌린다
  backslashMode(tpl) {
    const code = stripSqlComments(tpl);
    const save = code.indexOf('SET @prf_sql_mode := @@SESSION.sql_mode;');
    const on = code.indexOf("SET SESSION sql_mode := CONCAT_WS(',', NULLIF(@@SESSION.sql_mode, ''), 'NO_BACKSLASH_ESCAPES');");
    const p = code.indexOf("SET @rows_project := '"), c = code.indexOf("SET @rows_customer := '");
    const off = code.indexOf('SET SESSION sql_mode := @prf_sql_mode;');
    assert.ok(save >= 0 && on > save && p > on && c > p && off > c, 'sql_mode 저장, NO_BACKSLASH_ESCAPES 켜기, 두 자리, 되돌리기 순서가 아니다');
    const between = code.slice(on, off);
    assert.strictEqual(statements(between).length, 3, 'NO_BACKSLASH_ESCAPES 켠 동안에는 두 자리 문장만 있어야 한다');
    assert.strictEqual(code.split('SET SESSION sql_mode :=').length - 1, 2, 'sql_mode 를 바꾸는 곳은 켜기와 되돌리기 둘뿐이어야 한다');
    assert.ok(!/\\/.test(code.slice(off)), '되돌린 뒤 코드에 역슬래시가 있다(모드에 따라 뜻이 달라진다)');
  },
  //  ③ 지우기, DDL, 임시 표, 안전 갱신 모드 끄기 없음
  noDangerous(tpl) {
    const code = stripStrings(stripSqlComments(tpl)).replace(/`[^`]*`/g, '``');
    for (const w of ['DELETE', 'DROP', 'ALTER', 'CREATE', 'TRUNCATE', 'RENAME', 'GRANT', 'REVOKE', 'TEMPORARY', 'LOAD DATA']) {
      assert.ok(!new RegExp(`\\b${w}\\b`, 'i').test(code), `틀의 코드에 ${w} 가 있다`);
    }
    assert.ok(!/\bREPLACE\s+INTO\b/i.test(code), '틀의 코드에 REPLACE INTO 가 있다');
    assert.ok(!/sql_safe_updates/i.test(code), '틀이 sql_safe_updates 를 건드린다(Workbench 안전 갱신 모드를 끄지 않는다)');
    assert.ok(!/\bUSE\s+\w/i.test(code), '틀이 USE 로 스키마를 바꾼다(기본 스키마를 쓴다)');
  },
  //  ④ 모든 INSERT, UPDATE 가 @apply = 1 로 막혀 있고, 모든 UPDATE 에 키 칸 조건(1175 막기)이 있다
  gatedDml(tpl) {
    const st = statements(stripSqlComments(tpl));
    const dml = st.filter((s) => /^(INSERT|UPDATE)\b/i.test(s));
    assert.ok(dml.filter((s) => /^INSERT/i.test(s)).length === 2 && dml.filter((s) => /^UPDATE/i.test(s)).length === 4, `INSERT 2, UPDATE 4 가 아니다(${dml.length})`);
    for (const s of dml) {
      //  바깥 WHERE(줄 맨 앞 ' WHERE')가 @apply = 1 로 시작한다. UPDATE 는 바로 뒤에 키 칸 조건
      assert.ok(/\n WHERE @apply = 1\b/.test(s), `@apply = 1 로 막히지 않은 바꾸기: ${s.slice(0, 80)}`);
      if (/^UPDATE/i.test(s)) assert.ok(/\n WHERE @apply = 1 AND (p\.id|c\.customer_id) > 0\b/.test(s), `키 칸 조건(p.id > 0, c.customer_id > 0)이 없는 UPDATE: ${s.slice(0, 80)}`);
    }
    //  PREPARE 로 도는 글에는 바꾸기가 없다(COMMIT, ROLLBACK, 멈춤, 미리보기 SELECT 뿐)
    for (const s of st.filter((x) => /^SET @g :=/.test(x))) assert.ok(!/\b(INSERT|UPDATE|DELETE)\b/i.test(s.replace(/`[^`]*`/g, '')), `PREPARE 글에 바꾸기가 있다: ${s.slice(0, 80)}`);
    //  끝은 끝 확인 뒤 COMMIT 또는 ROLLBACK
    assert.ok(/SET @g := IF\(@apply = 1 AND @ok, 'COMMIT', 'ROLLBACK'\);/.test(tpl), '끝 확인 뒤 COMMIT 아니면 ROLLBACK 이 아니다');
    assert.ok(tpl.indexOf('START TRANSACTION;') > tpl.lastIndexOf('`중단: 보이는 과제의 절반') , '한꺼번에 숨기기 멈춤이 트랜잭션 앞에 있지 않다');
  },
  //  ⑤ 멈춤 메시지가 다 있다
  guards(tpl) {
    for (const m of ['순서 칸이나 개발 날짜 칸이 없다', '붙여 넣는 자리 글이 남아 있다', '붙여 넣은 것이 없다', '과제 붙여 넣기가 깨졌다', '발주처 붙여 넣기가 깨졌다',
      '붙여 넣은 과제가 0 건이다', '발주처가 빈 과제 줄', '모르는 구분', '모르는 상태', '날짜로 읽을 수 없는', '글자 수가 DB 칸보다 긴', '장표 안에 같은 과제',
      'DB 에 같은 과제가 둘 이상', '보이는 과제의 절반 넘게', '끝 확인 실패']) {
      assert.ok(tpl.includes('`중단: ' + m) || new RegExp('`중단: [^`]*' + m.replace(/[()]/g, '\\$&')).test(tpl), `멈춤 메시지가 없다: ${m}`);
    }
    for (const m of tpl.match(/`중단: [^`]*`/g)) assert.ok(!/[\u2014\u2013]|\s\u00b7\s|[\u300c\u300d]/.test(m), `멈춤 메시지에 쓰지 않는 기호가 있다: ${m}`);
  },
  //  ⑥ 문서 수식: 다섯 개, 고전 함수만, TRIM 없음, 쉼표 구분
  formulas(doc) {
    const F = BF.readFormulas(doc);
    const allowed = new Set(['IF', 'AND', 'OR', 'SUBSTITUTE', 'TEXT', 'ISNUMBER', 'ROW', 'CHAR', 'COUNTIF']);
    for (const [k, f] of Object.entries(F)) {
      assert.ok(f.startsWith('='), `${k} 수식이 = 로 시작하지 않는다`);
      const code = f.replace(/"(?:[^"]|"")*"/g, '""');
      for (const fn of code.match(/[A-Z][A-Z0-9.]*(?=\()/g) || []) assert.ok(allowed.has(fn), `${k} 수식에 허용하지 않은 함수 ${fn}`);
      assert.ok(!/TRIM\(/i.test(f), `${k} 수식에 TRIM 이 있다(가운데 겹친 공백을 줄인다)`);
      assert.ok(!/;/.test(code), `${k} 수식이 ; 로 인자를 나눈다(한국어 엑셀은 쉼표)`);
    }
    assert.strictEqual(F.K1, '=COUNTIF(J:J,"{*")');
    assert.strictEqual(F.D1, '=COUNTIF(C:C,"{*")');
    //  J2 는 열쇠 10개를 이 순서로, 글 칸마다 역슬래시, 큰따옴표, 작은따옴표, 줄바꿈 둘을 바꾼다
    const keys = [...F.J2.matchAll(/""(\w+)"":/g)].map((m) => m[1]);
    assert.deepStrictEqual(keys, ['sec', 'no', 'cust', 'pname', 'cname', 'common', 'sd', 'ed', 'st', 'line']);
    const esc = (x) => `SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${x},"\\","\\\\"),"""","\\"""),"'","''"),CHAR(10)," "),CHAR(13)," ")`;
    for (const c of ['I2', 'A2', 'B2', 'C2', 'D2', 'E2', 'F2', 'G2', 'H2']) assert.ok(F.J2.includes(esc(c)), `J2 가 ${c} 를 바꾸지 않는다`);
    assert.ok(F.J2.includes('IF(ISNUMBER(F2),TEXT(F2,"yyyy-mm-dd"),') && F.J2.includes('IF(ISNUMBER(G2),TEXT(G2,"yyyy-mm-dd"),'), 'J2 가 엑셀 날짜를 yyyy-mm-dd 글로 바꾸지 않는다');
    assert.ok(F.J2.startsWith('=IF(AND(A2="",B2="",D2=""),"",') && F.J2.endsWith('&""",""line"":"&ROW()&"},")'), 'J2 의 처음(빈 줄 건너뛰기)이나 끝(line, 쉼표)이 다르다');
    assert.ok(F.C2.includes(esc('B2')), 'C2 가 발주처 이름을 바꾸지 않는다');
  },
  //  ⑦ 시험 장표의 수식이 문서 수식과 글자까지 같다(행만 내려 적음)
  fixtureFormulas(doc, xlsxBuf) {
    const F = BF.readFormulas(doc);
    const files = BF.unzip(xlsxBuf);
    const un = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const fs = (path) => Object.fromEntries([...files[path].toString('utf8').matchAll(/<c r="([A-Z]+\d+)"[^>]*><f>([\s\S]*?)<\/f><\/c>/g)].map((m) => ['' + m[1], '=' + un(m[2])]));
    const p = fs('xl/worksheets/sheet1.xml'), c = fs('xl/worksheets/sheet2.xml');
    assert.strictEqual(p.I2, F.I2); assert.strictEqual(p.J2, F.J2); assert.strictEqual(p.K1, F.K1);
    assert.strictEqual(c.C2, F.C2); assert.strictEqual(c.D1, F.D1);
    const rows = Object.keys(p).filter((k) => k.startsWith('J')).length;
    assert.ok(rows >= 19, `과제 시트의 J 수식이 ${rows} 행뿐이다`);
    for (const [k, f] of Object.entries(p)) if (/^[IJ]\d+$/.test(k)) assert.strictEqual(f, BF.shiftFormula(F[k[0] + '2'], Number(k.slice(1)) - 2), `${k} 수식이 ${k[0]}2 를 내려 적은 것이 아니다`);
    for (const [k, f] of Object.entries(c)) if (/^C\d+$/.test(k)) assert.strictEqual(f, BF.shiftFormula(F.C2, Number(k.slice(1)) - 2), `${k} 수식이 C2 를 내려 적은 것이 아니다`);
  },
  //  ⑧ LibreOffice 계산 결과(J, C 열)를 SQL 이 읽는 대로 풀면 가짜 장표의 셀 값과 글자까지 같다
  loOutput(model, csvP, csvC) {
    const cellText = (c) => (!c ? '' : c.t === 'd' ? c.v : String(c.v)).replace(/[\r\n]/g, ' ');
    const exp = []; let sec = '';
    model.projects.forEach((cells, i) => {
      if (i === 0) return;
      const r = i + 1;
      if (!cells.A && !cells.B && !cells.D) { if (cells.C) sec = cells.C.v; return; }
      exp.push({ sec, no: cellText(cells.A), cust: cellText(cells.B), pname: cellText(cells.C), cname: cellText(cells.D), common: cellText(cells.E),
        sd: cellText(cells.F), ed: cellText(cells.G), st: cellText(cells.H), line: r });
    });
    const pRows = BF.parseCsv(csvP);
    const got = BF.decodePaste(BF.pasteFromCsv(csvP, 'J'));
    assert.deepStrictEqual(got, exp, 'LibreOffice 가 계산한 J 열이 장표 셀 값과 다르다');
    assert.strictEqual(pRows[0][10], String(exp.length), `K1(과제 줄 수)이 ${pRows[0][10]} 이다(기대 ${exp.length})`);
    for (const r of pRows.slice(1)) assert.ok(!/[\r\n]/.test(r[9] || ''), 'J 열 칸에 줄바꿈이 있다(엑셀이 복사할 때 따옴표로 감싼다)');
    //  소제목 줄의 I 열은 소제목, J 열은 빈칸
    assert.ok(pRows.some((r) => r[2] === '선진행 사업' && r[8] === '선진행 사업' && r[9] === ''), '소제목 줄의 I, J 열이 기대와 다르다');
    const cexp = model.customers.slice(1).filter((c) => c.B).map((c) => ({ name: cellText(c.B) }));
    assert.deepStrictEqual(BF.decodePaste(BF.pasteFromCsv(csvC, 'C')), cexp, 'LibreOffice 가 계산한 발주처 C 열이 셀 값과 다르다');
    assert.strictEqual(BF.parseCsv(csvC)[0][3], String(cexp.length), 'D1(발주처 줄 수)이 다르다');
    //  고약한 경우가 시험 장표에 실제로 들어 있다
    const all = JSON.stringify(got);
    for (const s of ["'", '\\"', '\\\\', '  ', '타릭의 보석', '2025-03-01', '2026-12-31', '"ed":"-"', '"st":"미정"', '"st":""', '2024.05.01', '2025/04/30']) assert.ok(all.includes(s), `시험 장표에 ${s} 경우가 없다`);
  },
  //  ⑨ 리허설: 비밀번호는 환경 변수로만, 일회용 DB(zz_prf*)만, 안전 갱신 모드 머리
  rehearsalSafety(src) {
    const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(/const pw = process\.env\.TC_DB_PW \|\| process\.env\.TC_TEST_DB_ADMIN_PW;/.test(code), '리허설이 비밀번호를 환경 변수에서 읽지 않는다');
    assert.ok(/MYSQL_PWD: pw/.test(code) && /delete env\.TC_DB_PW;/.test(code), '리허설이 자식에 MYSQL_PWD 로만 넘기지 않는다');
    assert.ok(!/['"`]-p['"`$]|--password/.test(code.replace(/parseArgs\(\['--password', 'x'\]\)/, '')), '리허설이 명령줄에 비밀번호 인자를 쓴다');
    assert.ok(!/writeFileSync|appendFileSync|createWriteStream/.test(code), '리허설이 파일을 쓴다');
    assert.ok(!/console\.(log|error|warn)\([^)]*\bpw\b/.test(code), '리허설이 비밀번호를 출력한다');
    assert.ok(/if \(!isThrowawayName\(n\)\) throw/.test(code) && /const dropDb = \(n\) => \{ if \(isThrowawayName\(n\)\)/.test(code), '리허설이 일회용이 아닌 DB 를 만들거나 지울 수 있다');
    assert.ok(!/\b(taskcalendar|taskmgr)\b`?;/.test(code) && !/USE (taskcalendar|taskmgr)/.test(code), '리허설이 원본 DB 를 쓴다');
  },
};

test('최신화①: @apply, @allow_mass_hide 기본 0, 붙여 넣는 자리 둘과 자리 글이 한 번씩, 자리 글과 JSON 멈춤', () => checks.defaults(TPL));
test('최신화②: NO_BACKSLASH_ESCAPES 는 두 자리 바로 앞에서 켜고 바로 뒤에서 되돌린다', () => checks.backslashMode(TPL));
test('최신화③: 틀에 DELETE, DDL, 임시 표, sql_safe_updates 끄기, USE 가 없다', () => checks.noDangerous(TPL));
test('최신화④: 모든 INSERT, UPDATE 가 @apply = 1 로 막혀 있고 UPDATE 마다 키 칸 조건(1175), 끝은 COMMIT 아니면 ROLLBACK', () => checks.gatedDml(TPL));
test('최신화⑤: 멈춤 메시지가 다 있고 쓰지 않는 기호가 없다', () => checks.guards(TPL));
test('최신화⑥: 문서 수식은 고전 함수만, TRIM 없음, 쉼표 구분, 열쇠 10개와 글 바꾸기', () => checks.formulas(DOC));
test('최신화⑦: 시험 장표(xlsx)의 수식이 문서 수식과 글자까지 같다(행만 내려 적음)', () => checks.fixtureFormulas(DOC, readFileSync(R(FIX + 'project-refresh-fixture.xlsx'))));
test('최신화⑧: LibreOffice 가 다시 계산한 J, C 열을 풀면 가짜 장표 셀 값과 같다(따옴표, 역슬래시, 겹친 공백, 줄바꿈, 엑셀 날짜)', () =>
  checks.loOutput(JSON.parse(read(FIX + 'fixture-rows.json')), read(FIX + 'lo-View_Projects.csv'), read(FIX + 'lo-View_Customer.csv')));
test('최신화⑨: 시험 장표 모형(fixture-rows.json)이 생성기 결과와 같다(Dummy_Data.xlsx + 고약한 줄)', () => {
  const model = BF.buildModel(BF.readSheets(BF.unzip(readFileSync(R('db/sample/Dummy_Data.xlsx')))));
  assert.strictEqual(BF.modelJson(model), read(FIX + 'fixture-rows.json'), 'fixture-rows.json 이 생성기와 다르다. node tools/project-refresh/build-fixture.mjs 로 다시 만든다');
});
test('최신화⑩: 리허설은 비밀번호를 환경 변수로만 받고 일회용 DB(zz_prf*)만 만들고 지우며 안전 갱신 모드 머리를 붙인다', () => {
  checks.rehearsalSafety(RH_SRC);
  assert.strictEqual(RH.SAFE, 'SET SESSION sql_safe_updates = 1;\n');
  for (const n of ['zz_prf_a', 'zz_prf_base', 'zz_prf_d2']) assert.ok(RH.isThrowawayName(n), n);
  for (const n of ['taskcalendar', 'taskmgr', 'zz_prf_A', 'zz_prf_a;drop', 'x zz_prf_a', null]) assert.ok(!RH.isThrowawayName(n), String(n));
  assert.throws(() => RH.parseArgs(['--password', 'x']), /모르는 인자/);
  const f = RH.fillTemplate(TPL, { project: 'P', customer: 'C', apply: 1 });
  assert.ok(f.startsWith(RH.SAFE) && f.includes('SET @apply := 1;') && f.includes("SET @rows_project := '\nP\n';"));
});
test('최신화⑪: db/deploy/README.md 가 문서를 가리킨다', () => assert.ok(read('db/deploy/README.md').includes('docs/PROJECT-REFRESH.md'), 'README 에 링크가 없다'));

// ── 변이 ──────────────────────────────────────────────────────────────
test('변이최신화①: @apply 기본을 1 로 바꾸면 ① 이 실패한다', () => {
  assert.throws(() => checks.defaults(mutate(TPL, 'SET @apply := 0;', 'SET @apply := 1;')), /@apply/);
});
test('변이최신화②: 숨기기 UPDATE 의 키 칸 조건을 빼면 ④ 가 실패한다', () => {
  const bad = mutate(TPL, ' WHERE @apply = 1 AND p.id > 0 AND p.is_active = 1 AND p.id MEMBER OF (@hide_json);', ' WHERE @apply = 1 AND p.is_active = 1 AND p.id MEMBER OF (@hide_json);');
  assert.throws(() => checks.gatedDml(bad), /키 칸 조건/);
});
test('변이최신화③: 새 과제 INSERT 의 @apply 막기를 빼면 ④ 가 실패한다', () => {
  const bad = mutate(TPL, ' WHERE @apply = 1\n   AND NOT EXISTS (SELECT 1 FROM project p WHERE p.customer_id = c.customer_id', ' WHERE 1 = 1\n   AND NOT EXISTS (SELECT 1 FROM project p WHERE p.customer_id = c.customer_id');
  assert.throws(() => checks.gatedDml(bad), /@apply = 1/);
});
test('변이최신화④: sql_mode 되돌리기를 빼거나 DELETE 를 넣으면 ②, ③ 이 실패한다', () => {
  assert.throws(() => checks.backslashMode(mutate(TPL, 'SET SESSION sql_mode := @prf_sql_mode;', 'DO 0;')), /순서|되돌/);
  assert.throws(() => checks.noDangerous(TPL + '\nDELETE FROM project WHERE id > 0;\n'), /DELETE/);
  assert.throws(() => checks.noDangerous(TPL + '\nSET SESSION sql_safe_updates = 0;\n'), /sql_safe_updates/);
});
test('변이최신화⑤: 문서 수식에 TRIM 이나 TEXTJOIN 을 넣으면 ⑥ 이 실패한다', () => {
  assert.throws(() => checks.formulas(mutate(DOC, '=IF(B2="","","{""name"":"""&SUBSTITUTE(', '=IF(B2="","","{""name"":"""&TRIM(SUBSTITUTE(')), /TRIM|함수/);
  assert.throws(() => checks.formulas(mutate(DOC, '=COUNTIF(J:J,"{*")', '=TEXTJOIN("",TRUE,J:J)')), /TEXTJOIN|COUNTIF/);
});
test('변이최신화⑥: LibreOffice 결과의 작은따옴표 겹침이 풀리지 않으면(한 번만 있으면) ⑧ 이 실패한다', () => {
  const csvP = read(FIX + 'lo-View_Projects.csv');
  const bad = mutate(csvP, '""cust"":""빌지\'\'워터""', '""cust"":""빌지\'워터""');
  assert.throws(() => checks.loOutput(JSON.parse(read(FIX + 'fixture-rows.json')), bad, read(FIX + 'lo-View_Customer.csv')));
});
