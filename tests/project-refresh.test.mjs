// 과제 최신화(db/deploy/project-refresh/: SQL 틀과 도우미 엑셀, docs/PROJECT-REFRESH.md)의 정적 계약.
//
//   MySQL 에 닿지 않는다. 실제 실행은 tools/db-rehearsal/rehearse-project-refresh.mjs(PM 이 개발 PC 에서 돌린다)가 본다.
//   여기서는 틀의 안전 장치(@apply 기본 0, 지우기와 DDL 없음, 안전 갱신 모드, 모든 바꾸기에 @apply 와 키 칸 조건,
//   붙여 넣는 자리 하나와 NO_BACKSLASH_ESCAPES 감싸기, 멈춤 메시지), 도우미 수식(Excel 2019 함수만, TRIM 없음, 배열 수식,
//   _xlfn.TEXTJOIN), 배포 도우미와 시험 도우미의 수식이 정본(build-helper.mjs)과 같은지, 그리고 LibreOffice 가 다시 계산한
//   결과(tests/fixtures/project-refresh/lo-*.csv)가 가짜 장표의 셀 값을 글자 그대로 담는지 본다.
import { readFileSync } from 'node:fs';
import { test, assert, readText } from './harness.mjs';
import { mutate } from './ps-guard-lib.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const read = (p) => readText(R(p)).replace(/^﻿/, '');
const BH = await import(R('tools/project-refresh/build-helper.mjs').href);
const RH = await import(R('tools/db-rehearsal/rehearse-project-refresh.mjs').href);

const TPL = read('db/deploy/project-refresh/project-refresh.sql');
const DOC = read('docs/PROJECT-REFRESH.md');
const RH_SRC = read('tools/db-rehearsal/rehearse-project-refresh.mjs');
const FIX = 'tests/fixtures/project-refresh/';
const HELPER = 'db/deploy/project-refresh/project-refresh-helper.xlsx';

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
// xlsx 시트의 수식 칸: { 셀: { f: '=...'(파일 글 그대로, 앞에 = 만 붙임), array } }
const xmlUn = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
function sheetFormulas(xlsxBuf, sheetNo) {
  const xml = BH.unzip(xlsxBuf)[`xl/worksheets/sheet${sheetNo}.xml`].toString('utf8');
  const out = {};
  for (const m of xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*><f( t="array" ref="([A-Z]+\d+)")?>([\s\S]*?)<\/f><\/c>/g)) {
    out[m[1]] = { f: '=' + xmlUn(m[4]), array: !!m[2], ref: m[3] || null };
  }
  return out;
}
const docFormula = (doc, name) => {
  const m = new RegExp(`<!-- formula:${name} -->\\r?\\n\`\`\`text\\r?\\n([^\\r\\n]+)\\r?\\n\`\`\``).exec(doc);
  return m ? m[1] : null;
};

const checks = {
  //  ① 실행 방식 기본값과 붙여 넣는 자리 하나
  defaults(tpl) {
    const code = stripSqlComments(tpl);
    const bare = stripStrings(code);   // 결과 탭 안내 글('SET @apply := 1; 로 고쳐') 은 빼고 본다
    assert.deepStrictEqual(bare.match(/SET @apply :=[^;]*;/g), ['SET @apply := 0;'], '@apply 는 한 번만, 기본 0 이어야 한다');
    assert.deepStrictEqual(bare.match(/SET @allow_mass_hide :=[^;]*;/g), ['SET @allow_mass_hide := 0;'], '@allow_mass_hide 는 한 번만, 기본 0 이어야 한다');
    assert.strictEqual(tpl.split(`SET @rows_sheet := '\n${RH.SLOT}\n';`).length, 2, `붙여 넣는 자리(${RH.SLOT})가 한 번 있어야 한다`);
    assert.strictEqual(tpl.split(RH.SLOT).length, 2, '자리 글이 틀에 한 번만 있어야 한다');
    assert.ok(RH.SLOT.includes(BH.COPY_RANGE), `자리 글이 도우미의 복사 범위 ${BH.COPY_RANGE} 를 말하지 않는다`);
    assert.ok(!/@rows_project|@rows_customer|@cj\b/.test(code), '옛 두 자리(@rows_project, @rows_customer, @cj)가 남아 있다');
    assert.ok(/INSTR\(@rows_sheet, '\(붙여 넣는 자리'\) = 0/.test(code), '자리 글이 남았는지 보는 멈춤이 없다');
    assert.ok(/INSTR\(CONCAT\(CHAR\(10\), REPLACE\(@rows_sheet, CHAR\(13\), CHAR\(10\)\)\), CONCAT\(CHAR\(10\), '#'\)\) = 0/.test(code), '엑셀 오류 칸(# 로 시작)을 보는 멈춤이 없다');
    assert.ok(/IF\(JSON_VALID\(@pj\)/.test(code), 'JSON_VALID 멈춤이 없다');
    assert.ok(/@h_p <=> @g_p AND @h_s <=> @g_s AND @h_c <=> @g_c AND @g_x = 0/.test(code), '줄 수 머리와 읽은 줄 수를 견주지 않는다');
  },
  //  ② NO_BACKSLASH_ESCAPES 를 자리 바로 앞에서 켜고 바로 뒤에서 되돌린다
  backslashMode(tpl) {
    const code = stripSqlComments(tpl);
    const save = code.indexOf('SET @prf_sql_mode := @@SESSION.sql_mode;');
    const on = code.indexOf("SET SESSION sql_mode := CONCAT_WS(',', NULLIF(@@SESSION.sql_mode, ''), 'NO_BACKSLASH_ESCAPES');");
    const p = code.indexOf("SET @rows_sheet := '");
    const off = code.indexOf('SET SESSION sql_mode := @prf_sql_mode;');
    assert.ok(save >= 0 && on > save && p > on && off > p, 'sql_mode 저장, NO_BACKSLASH_ESCAPES 켜기, 자리, 되돌리기 순서가 아니다');
    assert.strictEqual(statements(code.slice(on, off)).length, 2, 'NO_BACKSLASH_ESCAPES 켠 동안에는 자리 문장만 있어야 한다');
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
      assert.ok(/\n WHERE @apply = 1\b/.test(s), `@apply = 1 로 막히지 않은 바꾸기: ${s.slice(0, 80)}`);
      if (/^UPDATE/i.test(s)) assert.ok(/\n WHERE @apply = 1 AND (p\.id|c\.customer_id) > 0\b/.test(s), `키 칸 조건(p.id > 0, c.customer_id > 0)이 없는 UPDATE: ${s.slice(0, 80)}`);
    }
    for (const s of st.filter((x) => /^SET @g :=/.test(x))) assert.ok(!/\b(INSERT|UPDATE|DELETE)\b/i.test(s.replace(/`[^`]*`/g, '')), `PREPARE 글에 바꾸기가 있다: ${s.slice(0, 80)}`);
    assert.ok(/SET @g := IF\(@apply = 1 AND @ok, 'COMMIT', 'ROLLBACK'\);/.test(tpl), '끝 확인 뒤 COMMIT 아니면 ROLLBACK 이 아니다');
    assert.ok(tpl.indexOf('START TRANSACTION;') > tpl.lastIndexOf('`중단: 보이는 과제의 절반'), '한꺼번에 숨기기 멈춤이 트랜잭션 앞에 있지 않다');
  },
  //  ⑤ 멈춤 메시지가 다 있다
  guards(tpl) {
    for (const m of ['순서 칸이나 개발 날짜 칸이 없다', '붙여 넣는 자리 글이 남아 있다', '붙여 넣은 것이 없다', '결과 칸에 엑셀 오류(#VALUE! 등)가 있다', '붙여 넣기가 깨졌다',
      '줄 수 머리가 없다', '줄 수가 맞지 않다', '붙여 넣은 과제가 0 건이다', '발주처가 0 건이다', '발주처가 빈 과제 줄', '모르는 구분', '모르는 상태', '날짜로 읽을 수 없는',
      '글자 수가 DB 칸보다 긴', '장표 안에 같은 과제', 'DB 에 같은 과제가 둘 이상', '보이는 과제의 절반 넘게', '끝 확인 실패']) {
      assert.ok(tpl.includes('`중단: ' + m) || new RegExp('`중단: [^`]*' + m.replace(/[()!]/g, '\\$&')).test(tpl), `멈춤 메시지가 없다: ${m}`);
    }
    for (const m of tpl.match(/`중단: [^`]*`/g)) assert.ok(!/[\u2014\u2013]|\s\u00b7\s|[\u300c\u300d]/.test(m), `멈춤 메시지에 쓰지 않는 기호가 있다: ${m}`);
  },
  //  ⑥ 도우미 수식: Excel 2019 함수만, TRIM 없음, 쉼표 구분, 묶음 칸은 배열 수식
  formulas(cells) {
    const allowed = new Set(BH.ALLOWED_FUNCTIONS);
    let blocks = 0;
    for (const [ref, c] of Object.entries(cells)) {
      if (c.f === undefined) continue;
      const f = c.f;
      assert.ok(f.startsWith('='), `${ref} 수식이 = 로 시작하지 않는다`);
      const code = f.replace(/"(?:[^"]|"")*"/g, '""');
      for (const fn of code.match(/[A-Z_][A-Z0-9._]*(?=\()/g) || []) assert.ok(allowed.has(fn), `${ref} 수식에 허용하지 않은 함수 ${fn}`);
      assert.ok(!/TRIM\(/i.test(f), `${ref} 수식에 TRIM 이 있다(가운데 겹친 공백을 줄인다)`);
      assert.ok(!/;/.test(code), `${ref} 수식이 ; 로 인자를 나눈다(한국어 엑셀은 쉼표)`);
      if (/^=TEXTJOIN\(/.test(f)) { blocks++; assert.ok(c.array, `${ref} 묶음 칸이 배열 수식이 아니다`); }
    }
    assert.strictEqual(blocks, 2 * BH.N_BLOCKS, `묶음 칸이 ${blocks} 개다(기대 ${2 * BH.N_BLOCKS})`);
    //  묶음 칸은 A4 부터 빈틈 없이 600행(2~601)을 50행씩
    for (let k = 0; k < BH.N_BLOCKS; k++) {
      const r0 = 2 + 50 * k, r1 = r0 + 49;
      assert.ok(cells[`A${4 + k}`].f.includes(`View_Projects!A${r0}:A${r1}`), `A${4 + k} 가 과제 ${r0}~${r1} 행이 아니다`);
      assert.ok(cells[`A${16 + k}`].f.includes(`View_Customer!B${r0}:B${r1}`), `A${16 + k} 가 발주처 ${r0}~${r1} 행이 아니다`);
    }
    const A4 = cells.A4.f;
    const keys = [...A4.matchAll(/""(\w+)"":/g)].map((m) => m[1]);
    assert.deepStrictEqual(keys, ['t', 'label', 'line', 't', 'no', 'cust', 'pname', 'cname', 'common', 'sd', 'ed', 'st', 'line'], 'A4 의 열쇠 순서가 다르다');
    for (const c of 'ABCDEFGH') assert.ok(A4.includes(BH.esc(`View_Projects!${c}2:${c}51`)), `A4 가 ${c} 열 글을 바꾸지 않는다`);
    assert.ok(A4.includes('IF(ISNUMBER(View_Projects!F2:F51),TEXT(View_Projects!F2:F51,"yyyy-mm-dd"),'), 'A4 가 엑셀 날짜를 yyyy-mm-dd 글로 바꾸지 않는다');
    assert.ok(cells.A16.f.includes(BH.esc('View_Customer!B2:B51')), 'A16 이 발주처 이름을 바꾸지 않는다');
    assert.ok(/^="\{""t"":""n"",""p"":"&SUMPRODUCT\(/.test(cells.A3.f) && cells.A3.f.includes('2:A5000'), 'A3 줄 수 머리가 5000행까지 세지 않는다');
    assert.ok(cells.A1.v.includes(BH.COPY_RANGE), 'A1 이 복사할 칸을 말하지 않는다');
  },
  //  ⑦ xlsx 의 결과 시트 수식이 정본과 글자까지 같다(TEXTJOIN 은 _xlfn., 묶음 칸은 배열 수식), 시트 이름과 열 때 다시 계산
  xlsxMatches(xlsxBuf, label) {
    const files = BH.unzip(xlsxBuf);
    const wb = files['xl/workbook.xml'].toString('utf8');
    assert.deepStrictEqual([...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]), ['View_Projects', 'View_Customer', '결과'], `${label}: 시트 이름이 다르다`);
    assert.ok(/<calcPr fullCalcOnLoad="1"\/>/.test(wb), `${label}: 열 때 다시 계산(fullCalcOnLoad)이 없다`);
    const got = sheetFormulas(xlsxBuf, 3);
    const want = Object.entries(BH.helperFormulas()).filter(([, c]) => c.f !== undefined);
    assert.strictEqual(Object.keys(got).length, want.length, `${label}: 수식 칸 수가 다르다`);
    for (const [ref, c] of want) {
      const g = got[ref];
      assert.ok(g, `${label}: ${ref} 수식이 없다`);
      assert.strictEqual(g.f, '=' + BH.fileFormula(c.f), `${label}: ${ref} 수식이 정본과 다르다`);
      assert.strictEqual(g.array, !!c.array, `${label}: ${ref} 배열 수식 여부가 다르다`);
      if (c.array) assert.strictEqual(g.ref, ref, `${label}: ${ref} 배열 범위가 그 칸 하나가 아니다`);
      if (/TEXTJOIN/.test(c.f)) assert.ok(!/(^|[^.])TEXTJOIN\(/.test(g.f.replace(/_xlfn\.TEXTJOIN\(/g, '')), `${label}: ${ref} 의 TEXTJOIN 에 _xlfn. 이 없다`);
    }
  },
  //  ⑧ LibreOffice 계산 결과(결과 시트)를 SQL 이 읽는 대로 풀면 가짜 장표의 셀 값과 글자까지 같다
  loOutput(model, csv) {
    const cellText = (c) => (!c ? '' : c.t === 'd' ? c.v : String(c.v)).replace(/[\r\n]/g, ' ');
    const exp = [];
    model.projects.forEach((cells, i) => {
      if (i === 0) return;
      const r = i + 1;
      if (!cells.A && !cells.B && !cells.D) { if (cells.C) exp.push({ t: 's', label: cellText(cells.C), line: r }); return; }
      exp.push({ t: 'p', no: cellText(cells.A), cust: cellText(cells.B), pname: cellText(cells.C), cname: cellText(cells.D), common: cellText(cells.E),
        sd: cellText(cells.F), ed: cellText(cells.G), st: cellText(cells.H), line: r });
    });
    const cexp = model.customers.slice(1).filter((c) => c.B).map((c) => ({ t: 'c', name: cellText(c.B) }));
    const paste = BH.pasteFromResultCsv(csv);
    const got = BH.decodePaste(paste);
    assert.deepStrictEqual(got[0], { t: 'n', p: exp.filter((x) => x.t === 'p').length, s: exp.filter((x) => x.t === 's').length, c: cexp.length }, '줄 수 머리가 장표와 다르다');
    assert.deepStrictEqual(got.slice(1).filter((x) => x.t !== 'c'), exp, 'LibreOffice 가 계산한 과제 묶음 칸이 장표 셀 값과 다르다');
    assert.deepStrictEqual(got.filter((x) => x.t === 'c'), cexp, 'LibreOffice 가 계산한 발주처 묶음 칸이 셀 값과 다르다');
    for (const l of paste.split(/\r\n/)) assert.ok(!/[\r\n\t]/.test(l) && !l.startsWith('#'), '결과 칸에 줄바꿈, 탭, 오류가 있다');
    const all = JSON.stringify(got);
    for (const s of ["'", '\\"', '\\\\', '  ', '타릭의 보석', '2025-03-01', '2026-12-31', '"ed":"-"', '"st":"미정"', '"st":""', '2024.05.01', '2025/04/30', '"label":"선진행 사업"']) assert.ok(all.includes(s), `시험 장표에 ${s} 경우가 없다`);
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

const MODEL = JSON.parse(read(FIX + 'fixture-rows.json'));

test('최신화①: @apply, @allow_mass_hide 기본 0, 붙여 넣는 자리 하나, 자리 글, 엑셀 오류, JSON, 줄 수 멈춤', () => checks.defaults(TPL));
test('최신화②: NO_BACKSLASH_ESCAPES 는 자리 바로 앞에서 켜고 바로 뒤에서 되돌린다', () => checks.backslashMode(TPL));
test('최신화③: 틀에 DELETE, DDL, 임시 표, sql_safe_updates 끄기, USE 가 없다', () => checks.noDangerous(TPL));
test('최신화④: 모든 INSERT, UPDATE 가 @apply = 1 로 막혀 있고 UPDATE 마다 키 칸 조건(1175), 끝은 COMMIT 아니면 ROLLBACK', () => checks.gatedDml(TPL));
test('최신화⑤: 멈춤 메시지가 다 있고 쓰지 않는 기호가 없다', () => checks.guards(TPL));
test('최신화⑥: 도우미 수식은 Excel 2019 함수만, TRIM 없음, 쉼표 구분, 묶음 24칸은 배열 수식으로 600행을 덮는다', () => checks.formulas(BH.helperFormulas()));
test('최신화⑦: 배포 도우미와 시험 도우미 셋의 결과 시트 수식이 정본과 같다(_xlfn.TEXTJOIN, 배열 수식, 열 때 계산)', () => {
  checks.xlsxMatches(readFileSync(R(HELPER)), '배포 도우미');
  for (const n of ['filled', 'over600', 'overflow']) checks.xlsxMatches(readFileSync(R(`${FIX}helper-${n}.xlsx`)), `helper-${n}`);
  //  배포 도우미의 입력 시트는 비어 있다(데이터 없음)
  const files = BH.unzip(readFileSync(R(HELPER)));
  for (const s of [1, 2]) assert.ok(!/<row /.test(files[`xl/worksheets/sheet${s}.xml`].toString('utf8')), `배포 도우미 시트 ${s} 에 데이터가 있다`);
  //  문서에 실은 보기 수식이 정본과 같다
  const cells = BH.helperFormulas();
  assert.strictEqual(docFormula(DOC, 'A4'), cells.A4.f, '문서의 A4 수식이 정본과 다르다');
  assert.strictEqual(docFormula(DOC, 'A3'), cells.A3.f, '문서의 A3 수식이 정본과 다르다');
});
test('최신화⑧: LibreOffice 가 다시 계산한 결과 칸을 풀면 가짜 장표 셀 값과 같다(따옴표, 역슬래시, 겹친 공백, 줄바꿈, 엑셀 날짜, 소제목)', () =>
  checks.loOutput(MODEL, read(FIX + 'lo-filled.csv')));
test('최신화⑨: 빈 도우미는 머리 하나(0, 0, 0)만, 650행 장표는 머리 650 에 읽은 과제 600', () => {
  assert.deepStrictEqual(BH.decodePaste(BH.pasteFromResultCsv(read(FIX + 'lo-empty.csv'))), [{ t: 'n', p: 0, s: 0, c: 0 }]);
  const o = BH.decodePaste(BH.pasteFromResultCsv(read(FIX + 'lo-over600.csv')));
  assert.strictEqual(o[0].p, 650, '650행 장표의 머리 과제 수');
  assert.strictEqual(o.filter((x) => x.t === 'p').length, 600, '650행 장표에서 읽은 과제 수');
  assert.strictEqual(Math.max(...o.filter((x) => x.t === 'p').map((x) => x.line)), 601, '마지막으로 읽은 줄이 601행이 아니다');
});
test('최신화⑩: 시험 장표 모형(fixture-rows.json)이 생성기 결과와 같다(Dummy_Data.xlsx + 고약한 줄)', () => {
  const model = BH.buildModel(BH.readSheets(BH.unzip(readFileSync(R('db/sample/Dummy_Data.xlsx')))));
  assert.strictEqual(BH.modelJson(model), read(FIX + 'fixture-rows.json'), 'fixture-rows.json 이 생성기와 다르다. node tools/project-refresh/build-helper.mjs 로 다시 만든다');
});
test('최신화⑪: 리허설은 비밀번호를 환경 변수로만 받고 일회용 DB(zz_prf*)만 만들고 지우며 안전 갱신 모드 머리를 붙인다', () => {
  checks.rehearsalSafety(RH_SRC);
  assert.strictEqual(RH.SAFE, 'SET SESSION sql_safe_updates = 1;\n');
  for (const n of ['zz_prf_a', 'zz_prf_base', 'zz_prf_d2']) assert.ok(RH.isThrowawayName(n), n);
  for (const n of ['taskcalendar', 'taskmgr', 'zz_prf_A', 'zz_prf_a;drop', 'x zz_prf_a', null]) assert.ok(!RH.isThrowawayName(n), String(n));
  assert.throws(() => RH.parseArgs(['--password', 'x']), /모르는 인자/);
  const f = RH.fillTemplate(TPL, { paste: 'P', apply: 1 });
  assert.ok(f.startsWith(RH.SAFE) && f.includes('SET @apply := 1;') && f.includes("SET @rows_sheet := '\nP\n';"));
});
test('최신화⑫: db/deploy/README.md 가 문서와 도우미를 가리킨다', () => {
  const t = read('db/deploy/README.md');
  assert.ok(t.includes('docs/PROJECT-REFRESH.md') && t.includes('project-refresh-helper.xlsx'), 'README 에 문서나 도우미 링크가 없다');
});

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
test('변이최신화⑤: 엑셀 오류 멈춤이나 줄 수 견주기를 빼면 ①, ⑤ 가 실패한다', () => {
  const bad = TPL.replace(/INSTR\(CONCAT\(CHAR\(10\), REPLACE\(@rows_sheet, CHAR\(13\), CHAR\(10\)\)\), CONCAT\(CHAR\(10\), '#'\)\) = 0/, '1 = 1');
  assert.notStrictEqual(bad, TPL);
  assert.throws(() => checks.defaults(bad), /엑셀 오류/);
  assert.throws(() => checks.defaults(mutate(TPL, '@h_p <=> @g_p AND ', '')), /줄 수/);
  assert.throws(() => checks.guards(mutate(TPL, '`중단: 줄 수가 맞지 않다(과제 ', '`중단: 과제 ')), /줄 수가 맞지 않다/);
});
test('변이최신화⑥: 도우미 수식에 TRIM, LET, FILTER 를 넣거나 배열 표시를 빼면 ⑥ 이 실패한다', () => {
  const c = () => structuredClone(BH.helperFormulas());
  let x = c(); x.A4.f = x.A4.f.replace('SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(View_Projects!B2:B51', 'TRIM(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(View_Projects!B2:B51') + ')';
  assert.throws(() => checks.formulas(x), /TRIM/);
  x = c(); x.A3.f = '=LET(a,1,a)';
  assert.throws(() => checks.formulas(x), /LET/);
  x = c(); x.A16.f = '=TEXTJOIN("",TRUE,FILTER(View_Customer!B2:B51,View_Customer!B2:B51<>""))';
  assert.throws(() => checks.formulas(x), /FILTER/);
  x = c(); x.A9.array = false;
  assert.throws(() => checks.formulas(x), /배열 수식/);
});
test('변이최신화⑦: 배포 도우미의 _xlfn. 이 빠지면 ⑦ 이 실패한다', () => {
  const files = BH.unzip(readFileSync(R(HELPER)));
  const xml = files['xl/worksheets/sheet3.xml'].toString('utf8');
  assert.ok(xml.includes('_xlfn.TEXTJOIN('));
  const entries = Object.entries(files).map(([k, v]) => [k, k === 'xl/worksheets/sheet3.xml' ? xml.replace('_xlfn.TEXTJOIN(', 'TEXTJOIN(') : v]);
  assert.throws(() => checks.xlsxMatches(BH.zip(entries), 'x'), /A4 수식이 정본과 다르다/);
});
test('변이최신화⑧: LibreOffice 결과의 작은따옴표 겹침이 풀리지 않으면(한 번만 있으면) ⑧ 이 실패한다', () => {
  const csv = read(FIX + 'lo-filled.csv');
  const bad = mutate(csv, '""cust"":""빌지\'\'워터""', '""cust"":""빌지\'워터""');
  assert.throws(() => checks.loOutput(MODEL, bad));
});
