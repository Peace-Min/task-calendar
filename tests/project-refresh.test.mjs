// 과제 최신화(db/deploy/project-refresh/: SQL 틀과 HTML 도구, docs/PROJECT-REFRESH.md)의 정적 계약과 도구 함수 시험.
//
//   MySQL 에 닿지 않는다. 실제 실행은 tools/db-rehearsal/rehearse-project-refresh.mjs(PM 이 개발 PC 에서 돌린다)가 본다.
//   여기서는 틀의 안전 장치(@apply 기본 0, 지우기와 DDL 없음, 안전 갱신 모드, 모든 바꾸기에 @apply 와 키 칸 조건,
//   붙여 넣는 자리 하나와 NO_BACKSLASH_ESCAPES 감싸기, 멈춤 메시지), HTML 도구가 지금 틀로 만든 그대로인지(밖으로 보내기,
//   저장 없음), 그리고 도구의 순수 함수(TSV 읽기, 머리글 이름으로 열 찾기, 소제목과 빈 줄, 날짜, 글 바꾸기, SQL 만들기)를 본다.
//   도구 함수는 만든 HTML 의 <script id="core"> 를 node:vm 으로 돌려 꺼낸다(화면 코드는 돌리지 않는다).
import { readFileSync } from 'node:fs';
import { test, assert, readText } from './harness.mjs';
import { mutate } from './ps-guard-lib.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const read = (p) => readText(R(p)).replace(/^﻿/, '');
const BH = await import(R('tools/project-refresh/build-html.mjs').href);
const FX = await import(R('tools/project-refresh/fixture.mjs').href);
const RH = await import(R('tools/db-rehearsal/rehearse-project-refresh.mjs').href);

const TPL = read('db/deploy/project-refresh/project-refresh.sql');
const HTML = read('db/deploy/project-refresh/project-refresh.html');
const DOC = read('docs/PROJECT-REFRESH.md');
const RH_SRC = read('tools/db-rehearsal/rehearse-project-refresh.mjs');
const FIX = 'tests/fixtures/project-refresh/';
const rawFix = (n) => readFileSync(R(FIX + n), 'utf8');
const CORE = BH.loadCore(HTML);
// core 글을 바꿔 다시 꺼낸다(변이 시험용)
const coreWith = (from, to) => BH.loadCore(mutate(HTML, from, to));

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
const stripStrings = (sql) => sql.replace(/'(?:[^']|'')*'/g, "''");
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
const BANNED = /[\u2014\u2013\u300c\u300d]|\s\u00b7\s/;
// vm 안에서 만든 배열, 객체를 이 쪽 모양으로(deepStrictEqual 이 프로토타입까지 보므로)
const plain = (x) => JSON.parse(JSON.stringify(x));

const checks = {
  //  ① 실행 방식 기본값과 붙여 넣는 자리 하나
  defaults(tpl) {
    const code = stripSqlComments(tpl);
    const bare = stripStrings(code);
    assert.deepStrictEqual(bare.match(/SET @apply :=[^;]*;/g), ['SET @apply := 0;'], '@apply 는 한 번만, 기본 0 이어야 한다');
    assert.deepStrictEqual(bare.match(/SET @allow_mass_hide :=[^;]*;/g), ['SET @allow_mass_hide := 0;'], '@allow_mass_hide 는 한 번만, 기본 0 이어야 한다');
    assert.strictEqual(tpl.split(`SET @rows_sheet := '\n${RH.SLOT}\n';`).length, 2, `붙여 넣는 자리(${RH.SLOT})가 한 번 있어야 한다`);
    assert.strictEqual(tpl.split(RH.SLOT).length, 2, '자리 글이 틀에 한 번만 있어야 한다');
    assert.ok(!/@rows_project|@rows_customer|@cj\b/.test(code), '옛 두 자리가 남아 있다');
    assert.ok(/INSTR\(@rows_sheet, '\(붙여 넣는 자리'\) = 0/.test(code), '자리 글이 남았는지 보는 멈춤이 없다');
    assert.ok(/IF\(JSON_VALID\(@pj\)/.test(code), 'JSON_VALID 멈춤이 없다');
    assert.ok(/@h_p <=> @g_p AND @h_s <=> @g_s AND @h_c <=> @g_c AND @g_x = 0/.test(code), '줄 수 머리와 읽은 줄 수를 견주지 않는다');
    assert.ok(!/도우미|결과 시트|A3:A27|#VALUE|600줄/.test(tpl), '틀에 엑셀 도우미 시절 글(도우미, 결과 시트, 600줄)이 남아 있다');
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
    assert.ok(!/sql_safe_updates/i.test(code), '틀이 sql_safe_updates 를 건드린다');
    assert.ok(!/\bUSE\s+\w/i.test(code), '틀이 USE 로 스키마를 바꾼다(기본 스키마를 쓴다)');
  },
  //  ④ 모든 INSERT, UPDATE 가 @apply = 1 로 막혀 있고, 모든 UPDATE 에 키 칸 조건(1175 막기)이 있다
  gatedDml(tpl) {
    const st = statements(stripSqlComments(tpl));
    const dml = st.filter((s) => /^(INSERT|UPDATE)\b/i.test(s));
    assert.ok(dml.filter((s) => /^INSERT/i.test(s)).length === 2 && dml.filter((s) => /^UPDATE/i.test(s)).length === 4, `INSERT 2, UPDATE 4 가 아니다(${dml.length})`);
    for (const s of dml) {
      assert.ok(/\n WHERE @apply = 1\b/.test(s), `@apply = 1 로 막히지 않은 바꾸기: ${s.slice(0, 80)}`);
      if (/^UPDATE/i.test(s)) assert.ok(/\n WHERE @apply = 1 AND (p\.id|c\.customer_id) > 0\b/.test(s), `키 칸 조건이 없는 UPDATE: ${s.slice(0, 80)}`);
    }
    for (const s of st.filter((x) => /^SET @g :=/.test(x))) assert.ok(!/\b(INSERT|UPDATE|DELETE)\b/i.test(s.replace(/`[^`]*`/g, '')), `PREPARE 글에 바꾸기가 있다: ${s.slice(0, 80)}`);
    assert.ok(/SET @g := IF\(@apply = 1 AND @ok, 'COMMIT', 'ROLLBACK'\);/.test(tpl), '끝 확인 뒤 COMMIT 아니면 ROLLBACK 이 아니다');
    assert.ok(tpl.indexOf('START TRANSACTION;') > tpl.lastIndexOf('`중단: 보이는 과제의 절반'), '한꺼번에 숨기기 멈춤이 트랜잭션 앞에 있지 않다');
  },
  //  ⑤ 멈춤 메시지
  guards(tpl) {
    for (const m of ['순서 칸이나 개발 날짜 칸이 없다', '붙여 넣는 자리 글이 남아 있다', '붙여 넣은 것이 없다', '붙여 넣기가 깨졌다',
      '줄 수 머리가 없다', '줄 수 다름', '붙여 넣은 과제가 0 건이다', '발주처가 0 건이다', '발주처가 빈 과제 줄', '모르는 구분', '모르는 상태', '날짜로 읽을 수 없는',
      '글자 수가 DB 칸보다 긴', '장표 안에 같은 과제', 'DB 에 같은 과제가 둘 이상', '과제 절반 넘게 숨기게', '끝 확인 실패']) {
      assert.ok(new RegExp('`중단: [^`]*' + m.replace(/[()!]/g, '\\$&')).test(tpl), `멈춤 메시지가 없다: ${m}`);
    }
    for (const m of tpl.match(/`중단: [^`]*`/g)) assert.ok(!BANNED.test(m), `멈춤 메시지에 쓰지 않는 기호가 있다: ${m}`);
  },
  //  ⑥ HTML 도구: 지금 원본과 틀로 만든 그대로, 틀 글자 그대로, 밖으로 보내거나 저장하지 않음
  htmlFresh(html, tpl) {
    assert.strictEqual(html, BH.buildHtml(), 'project-refresh.html 이 원본(project-refresh.src.html)과 지금 틀로 만든 것과 다르다. node tools/project-refresh/build-html.mjs 로 다시 만든다');
    const core = BH.loadCore(html);
    assert.strictEqual(core.TEMPLATE_SQL, tpl.replace(/\r\n/g, '\n'), 'HTML 에 넣은 틀이 project-refresh.sql 과 글자까지 같지 않다');
    assert.strictEqual(core.SLOT_LINE, RH.SLOT, 'HTML 의 자리 글이 틀(리허설 SLOT)과 다르다');
    const code = html.replace(/var TEMPLATE_SQL = "(?:[^"\\]|\\.)*";/, '');
    assert.ok(!/https?:|\/\/[a-z0-9.-]+\.[a-z]{2,}|<link\b|<img\b|<iframe\b|@import|\burl\(|\bsrc=/i.test(code), 'HTML 이 밖의 주소나 파일을 부른다');
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(|XMLHttpRequest|WebSocket|sendBeacon|navigator\.share|window\.open/.test(code), 'HTML 이 붙여 넣은 글을 저장하거나 밖으로 보낸다');
    for (const l of code.split('\n')) assert.ok(!BANNED.test(l), `HTML 에 쓰지 않는 기호가 있다: ${l.trim().slice(0, 60)}`);
    for (const t of ['View_Projects 붙여 넣기', 'View_Customer 붙여 넣기', '미리보기 SQL 복사', '적용 SQL 복사', '파일로 저장']) assert.ok(html.includes(t), `화면 글 ${t} 가 없다`);
    assert.ok(/<button id="cpApply" class="sub"/.test(html) && /<button id="cpPrev" class="main"/.test(html), '적용 단추가 보조 모양이 아니다');
  },
  //  ⑦ 만든 SQL 은 틀에서 자리 글 줄과 (적용이면) @apply 한 곳만 다르다
  buildSql(core, tpl) {
    const t = tpl.replace(/\r\n/g, '\n');
    const paste = '{"t":"n","p":0,"s":0,"c":0},\n{"t":"c","name":"a$&b$\'c$`d$$e"},';
    const prev = core.buildSql(paste, false);
    const at = t.indexOf(core.SLOT_LINE);
    assert.strictEqual(prev, t.slice(0, at) + paste + t.slice(at + core.SLOT_LINE.length), '미리보기 SQL 이 틀에서 자리 글 줄만 바꾼 것이 아니다($ 글자도 그대로여야 한다)');
    const app = core.buildSql(paste, true);
    const k = prev.indexOf('SET @apply := 0;');
    assert.strictEqual(app, prev.slice(0, k) + 'SET @apply := 1;' + prev.slice(k + 'SET @apply := 0;'.length), '적용 SQL 이 미리보기 SQL 에서 @apply 한 곳만 바꾼 것이 아니다');
    assert.ok(prev.includes('SET @apply := 0;') && !app.includes('SET @apply := 0;') && app.includes('SET @allow_mass_hide := 0;'), '@apply, @allow_mass_hide 값이 기대와 다르다');
  },
  //  ⑧ TSV 읽기: 감싼 칸(탭, 줄바꿈, 겹친 큰따옴표), 감싸지 않은 큰따옴표, 끝 줄바꿈, 빈칸
  tsv(core) {
    const P = (s) => plain(core.parseTsv(s));
    assert.deepStrictEqual(P('a\tb\r\nc\td\r\n'), [['a', 'b'], ['c', 'd']]);
    assert.deepStrictEqual(P('"x\ty"\t"줄\n바꿈"\t"말 ""인용"""\r\n'), [['x\ty', '줄\n바꿈', '말 "인용"']]);
    assert.deepStrictEqual(P('슈리마 "사막" \\ 지부\t"a" b\t""\r\n'), [['슈리마 "사막" \\ 지부', '"a" b', '']]);
    assert.deepStrictEqual(P('\t\t\r\n1\t\tz'), [['', '', ''], ['1', '', 'z']]);
    assert.deepStrictEqual(P('a\nb\rc'), [['a'], ['b'], ['c']]);
    assert.deepStrictEqual(P('"끝 없는 따옴표\tx\r\n'), [['"끝 없는 따옴표', 'x']]);
    assert.deepStrictEqual(P(''), []);
  },
  //  ⑨ 머리글은 이름으로(순서가 뒤섞여도, 앞뒤 공백, 위 빈 줄, 다른 열이 끼어도)
  header(core) {
    const head = [' 상태 ', '비고', '계약종료일', 'No', '사업명', '계약명', '발주처', '통상명칭', '계약시작일'];
    const row = ['종료', '메모', '2025.2.3', '7', '사업 갑', '계약 을', '데마시아', '통칭', '2024-01-05'];
    const text = '\t\t\r\n' + head.join('\t') + '\r\n' + row.join('\t') + '\r\n';
    const r = plain(core.readProjects(text));
    assert.deepStrictEqual(r.missing, []);
    assert.deepStrictEqual(r.objs, [{ t: 'p', no: '7', cust: '데마시아', pname: '사업 갑', cname: '계약 을', common: '통칭', sd: '2024-01-05', ed: '2025-02-03', st: '종료', line: 3 }]);
    const miss = plain(core.readProjects('No\t발주처\t사업명\r\n1\ta\tb\r\n'));
    assert.deepStrictEqual(miss.missing, ['계약명', '통상명칭', '계약시작일', '계약종료일', '상태']);
    const a = core.analyze('No\t발주처\r\n', '이름\r\n');
    assert.ok(!a.ok && a.paste === null && a.problems.some((p) => p === 'View_Customer 머리글 없음: 발주처'), '머리글이 없는데 SQL 을 만든다');
  },
  //  ⑩ 소제목과 빈 줄, 줄 번호, 구분 세기, 문제 목록(막지 않음)
  rows(core) {
    const H = 'No\t발주처\t사업명\t계약명\t통상명칭\t계약시작일\t계약종료일\t상태';
    const L = [H,
      '1\t가\t사업1\t계약1\t\t2024-01-01\t\t',        // 2 일반계약
      '\t\t\t\t\t\t\t',                                // 3 빈 줄
      '\t\t선진행 사업\t\t\t\t\t',                      // 4 소제목
      '2\t나\t사업2\t계약2\t\t미정\t-\t진행중',          // 5 선진행
      '\t\t사업부 관리\t\t메모\t\t\t',                   // 6 소제목(E 칸은 상관없다)
      '3\t\t사업3\t계약3\t\t2024년\t2024-13-01\t보류',   // 7 사업부관리, 문제 넷
      '\t\t이상한 구분\t\t\t\t\t',                       // 8 모르는 구분
      '\t다\t\t\t\t\t\t',                               // 9 발주처만 있는 줄도 과제
      '\t\t\t계약만\t\t\t\t',                            // 10 계약명만 있는 줄도 과제
    ];
    const r = plain(core.readProjects(L.join('\r\n') + '\r\n'));
    assert.deepStrictEqual(r.objs.map((o) => [o.t, o.line, o.label || o.cname]), [['p', 2, '계약1'], ['s', 4, '선진행 사업'], ['p', 5, '계약2'], ['s', 6, '사업부 관리'], ['p', 7, '계약3'], ['s', 8, '이상한 구분'], ['p', 9, ''], ['p', 10, '계약만']]);
    assert.deepStrictEqual(r.counts, { p: 5, s: 3, sec: { 일반계약: 1, 선진행: 1, 사업부관리: 1, '그 밖': 2 } });
    assert.deepStrictEqual(r.problems.map((p) => `${p.line}:${p.msg}`), ['7:발주처 빈칸', '7:계약시작일 읽을 수 없음: 2024년', '7:계약종료일 읽을 수 없음: 2024-13-01', '7:모르는 상태: 보류', '8:구분 확인: 이상한 구분', '10:발주처 빈칸']);
    const a = core.analyze(L.join('\r\n'), '발주처\r\n가\r\n\r\n나');
    assert.ok(a.ok && a.paste !== null, '문제가 있어도 SQL 은 만든다(SQL 이 멈춘다)');
    assert.strictEqual(a.summary, '과제 5건 (일반계약 1, 선진행 1, 사업부관리 1, 그 밖 2), 소제목 3, 발주처 2');
    assert.ok(a.paste.startsWith('{"t":"n","p":5,"s":3,"c":2},\n'), '줄 수 머리가 읽은 줄 수와 다르다');
  },
  //  ⑪ 날짜 글
  dates(core) {
    const table = [['2024-01-05', '2024-01-05'], ['2024-1-5', '2024-01-05'], ['2024.01.05', '2024-01-05'], ['2024.1.5', '2024-01-05'],
      ['2024. 1. 5.', '2024-01-05'], ['2024. 01. 05', '2024-01-05'], ['2024/1/05', '2024-01-05'], [' 2024-12-31 ', '2024-12-31'], ['2024-02-29', '2024-02-29'],
      ['', ''], ['-', '-'], ['미정', '미정'], ['2023-02-29', '2023-02-29'], ['2024-13-01', '2024-13-01'], ['2024년 1월', '2024년 1월'],
      ['2024-01/05', '2024-01/05'], ['24-01-05', '24-01-05'], ['45000', '45000']];
    for (const [i, o] of table) assert.strictEqual(core.normDate(i), o, `날짜 ${JSON.stringify(i)}`);
  },
  //  ⑫ 글 바꾸기: ' " \ 와 겹친 공백, 줄바꿈, 탭이 SQL 이 읽는 대로 풀린다
  escaping(core) {
    const H = 'No\t발주처\t사업명\t계약명\t통상명칭\t계약시작일\t계약종료일\t상태';
    const row = ['1', "빌지'워터", '"따옴"표 \\역\\\\슬래시', ' 앞뒤  겹친  공백 ', '"줄\n바꿈"', '"탭\t칸"', '', "''"].join('\t');
    const a = core.analyze(H + '\r\n' + row + '\r\n', '발주처\r\n"슈리마 ""사막"" \\ 지부"\r\n');
    assert.ok(a.ok);
    assert.ok(!a.paste.replace(/''/g, '').includes("'"), '겹치지 않은 작은따옴표가 있다');
    assert.ok(!/\t/.test(a.paste) && a.paste.split('\n').every((l) => l.endsWith(',')), '붙여 넣기 글의 줄 모양이 다르다');
    const back = RH.decodePaste(a.paste);
    assert.deepStrictEqual(back, [{ t: 'n', p: 1, s: 0, c: 1 },
      { t: 'p', no: '1', cust: "빌지'워터", pname: '"따옴"표 \\역\\\\슬래시', cname: ' 앞뒤  겹친  공백 ', common: '줄 바꿈', sd: '탭 칸', ed: '', st: "''", line: 2 },
      { t: 'c', name: '슈리마 "사막" \\ 지부' }]);
  },
  //  ⑬ 가짜 장표 TSV 를 도구가 읽으면 장표 셀 값과 같다
  fixture(core, model, pTsv, cTsv) {
    const cellText = (c) => FX.displayText(c).replace(/[\r\n\t]/g, ' ');
    const exp = [];
    model.projects.forEach((cells, i) => {
      if (i === 0) return;
      const r = i + 1;
      if (!cells.A && !cells.B && !cells.D) { if (cells.C) exp.push({ t: 's', label: cellText(cells.C), line: r }); return; }
      const d = (c) => core.normDate(cellText(c));
      exp.push({ t: 'p', no: cellText(cells.A), cust: cellText(cells.B), pname: cellText(cells.C), cname: cellText(cells.D), common: cellText(cells.E),
        sd: d(cells.F), ed: d(cells.G), st: cellText(cells.H), line: r });
    });
    const cexp = model.customers.slice(1).filter((c) => c.B).map((c) => ({ t: 'c', name: cellText(c.B) }));
    const a = core.analyze(pTsv, cTsv);
    assert.ok(a.ok && a.problems.length === 0, `가짜 장표에 문제가 있다: ${a.problems.join(', ')}`);
    const got = RH.decodePaste(a.paste);
    assert.deepStrictEqual(got[0], { t: 'n', p: 16, s: 2, c: 10 }, '줄 수 머리');
    assert.deepStrictEqual(got.slice(1).filter((x) => x.t !== 'c'), exp, '도구가 읽은 과제 줄이 장표 셀 값과 다르다');
    assert.deepStrictEqual(got.filter((x) => x.t === 'c'), cexp, '도구가 읽은 발주처가 셀 값과 다르다');
    const all = JSON.stringify(got);
    for (const s of ["'", '\\"', '\\\\', '  ', '타릭의 보석', '2025-03-01', '2026-12-31', '"ed":"-"', '"st":"미정"', '"st":""', '"sd":"2024-05-01"', '"ed":"2025-04-30"', '"label":"선진행 사업"']) {
      assert.ok(all.includes(s), `시험 장표에 ${s} 경우가 없다`);
    }
    assert.ok(/"타릭의\n보석"/.test(pTsv) && /"[^"\r\n]*""정의""/.test(pTsv), 'TSV 에 감싼 칸(줄바꿈, 겹친 큰따옴표)이 없다');
  },
  //  ⑭ 리허설: 비밀번호는 환경 변수로만, 일회용 DB(zz_prf*)만
  rehearsalSafety(src) {
    const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(/const pw = process\.env\.TC_DB_PW \|\| process\.env\.TC_TEST_DB_ADMIN_PW;/.test(code), '리허설이 비밀번호를 환경 변수에서 읽지 않는다');
    assert.ok(/MYSQL_PWD: pw/.test(code) && /delete env\.TC_DB_PW;/.test(code), '리허설이 자식에 MYSQL_PWD 로만 넘기지 않는다');
    assert.ok(!/['"`]-p['"`$]|--password/.test(code.replace(/parseArgs\(\['--password', 'x'\]\)/, '')), '리허설이 명령줄에 비밀번호 인자를 쓴다');
    assert.ok(!/writeFileSync|appendFileSync|createWriteStream/.test(code), '리허설이 파일을 쓴다');
    assert.ok(!/console\.(log|error|warn)\([^)]*\bpw\b/.test(code), '리허설이 비밀번호를 출력한다');
    assert.ok(/if \(!isThrowawayName\(n\)\) throw/.test(code) && /const dropDb = \(n\) => \{ if \(isThrowawayName\(n\)\)/.test(code), '리허설이 일회용이 아닌 DB 를 만들거나 지울 수 있다');
    assert.ok(!/\b(taskcalendar|taskmgr)\b`?;/.test(code) && !/USE (taskcalendar|taskmgr)/.test(code), '리허설이 원본 DB 를 쓴다');
    assert.ok(/core\.buildSql\(paste, apply\)/.test(code) && /toolPaste\(core, P_TSV, C_TSV\)/.test(code), '리허설이 HTML 도구의 함수로 만든 SQL 을 돌리지 않는다');
  },
};

const MODEL = JSON.parse(read(FIX + 'fixture-rows.json'));

test('최신화①: @apply, @allow_mass_hide 기본 0, 붙여 넣는 자리 하나, 자리 글, JSON, 줄 수 멈춤', () => checks.defaults(TPL));
test('최신화②: NO_BACKSLASH_ESCAPES 는 자리 바로 앞에서 켜고 바로 뒤에서 되돌린다', () => checks.backslashMode(TPL));
test('최신화③: 틀에 DELETE, DDL, 임시 표, sql_safe_updates 끄기, USE 가 없다', () => checks.noDangerous(TPL));
test('최신화④: 모든 INSERT, UPDATE 가 @apply = 1 로 막혀 있고 UPDATE 마다 키 칸 조건(1175), 끝은 COMMIT 아니면 ROLLBACK', () => checks.gatedDml(TPL));
test('최신화⑤: 멈춤 메시지가 다 있고 쓰지 않는 기호가 없다', () => checks.guards(TPL));
test('최신화⑥: HTML 도구는 지금 원본과 틀로 만든 그대로이고 밖의 주소, 저장, 보내기가 없다', () => checks.htmlFresh(HTML, TPL));
test('최신화⑦: 미리보기 SQL 은 틀에서 자리 글 줄만, 적용 SQL 은 거기에 @apply 한 곳만 다르다', () => checks.buildSql(CORE, TPL));
test('최신화⑧: TSV 읽기(감싼 칸의 탭, 줄바꿈, 겹친 큰따옴표, 감싸지 않은 큰따옴표, 빈칸)', () => checks.tsv(CORE));
test('최신화⑨: 머리글을 이름으로 찾는다(뒤섞인 순서, 공백, 위 빈 줄, 끼어든 열), 없으면 SQL 을 만들지 않는다', () => checks.header(CORE));
test('최신화⑩: 소제목, 빈 줄, 엑셀 행 번호, 구분 세기, 문제 목록(막지 않음), 줄 수 머리', () => checks.rows(CORE));
test('최신화⑪: 날짜 글을 YYYY-MM-DD 로(읽을 수 없으면 그대로)', () => checks.dates(CORE));
test("최신화⑫: ' \" \\ 와 겹친 공백, 줄바꿈, 탭이 SQL 이 읽는 대로 풀린다", () => checks.escaping(CORE));
test('최신화⑬: 가짜 장표 TSV 를 도구가 읽으면 장표 셀 값과 같다', () => checks.fixture(CORE, MODEL, rawFix('projects.tsv'), rawFix('customers.tsv')));
test('최신화⑭: 가짜 장표(fixture-rows.json, projects.tsv, customers.tsv)가 생성기 결과와 같다(TSV 는 CRLF 그대로)', () => {
  const model = FX.loadModel();
  assert.strictEqual(FX.modelJson(model), read(FIX + 'fixture-rows.json'), 'fixture-rows.json 이 생성기와 다르다. node tools/project-refresh/fixture.mjs 로 다시 만든다');
  assert.strictEqual(rawFix('projects.tsv'), FX.toTsv(model.projects, FX.P_COLS), 'projects.tsv 가 생성기와 다르다');
  assert.strictEqual(rawFix('customers.tsv'), FX.toTsv(model.customers, FX.C_COLS), 'customers.tsv 가 생성기와 다르다');
});
test('최신화⑮: 리허설은 비밀번호를 환경 변수로만 받고 일회용 DB(zz_prf*)만 쓰며 HTML 도구의 SQL 을 돌린다', () => {
  checks.rehearsalSafety(RH_SRC);
  assert.strictEqual(RH.SAFE, 'SET SESSION sql_safe_updates = 1;\n');
  for (const n of ['zz_prf_a', 'zz_prf_base', 'zz_prf_d3']) assert.ok(RH.isThrowawayName(n), n);
  for (const n of ['taskcalendar', 'taskmgr', 'zz_prf_A', 'zz_prf_a;drop', 'x zz_prf_a', null]) assert.ok(!RH.isThrowawayName(n), String(n));
  assert.throws(() => RH.parseArgs(['--password', 'x']), /모르는 인자/);
  assert.strictEqual(RH.fillTemplate(TPL, { paste: 'P', apply: 1 }), RH.SAFE + CORE.buildSql('P', true));
});
test('최신화⑯: 문서와 db/deploy/README.md 가 HTML 도구를 가리키고 엑셀 도우미 글이 없다', () => {
  const t = read('db/deploy/README.md');
  assert.ok(t.includes('docs/PROJECT-REFRESH.md') && t.includes('project-refresh.html'), 'README 에 문서나 도구 링크가 없다');
  assert.ok(!/project-refresh-helper|build-helper/.test(t + DOC), 'README 나 문서에 없앤 도우미 이야기가 남아 있다');
  assert.ok(DOC.includes('project-refresh.html'), '문서가 도구를 가리키지 않는다');
  for (const l of DOC.split('\n')) assert.ok(!BANNED.test(l), `문서에 쓰지 않는 기호: ${l.slice(0, 60)}`);
});

// ── 변이 ──────────────────────────────────────────────────────────────
test('변이최신화①: @apply 기본을 1 로 바꾸면 ① 이 실패한다', () => {
  assert.throws(() => checks.defaults(mutate(TPL, 'SET @apply := 0;', 'SET @apply := 1;')), /@apply/);
});
test('변이최신화②: 숨기기 UPDATE 의 키 칸 조건을 빼거나 새 과제 INSERT 의 @apply 막기를 빼면 ④ 가 실패한다', () => {
  assert.throws(() => checks.gatedDml(mutate(TPL, ' WHERE @apply = 1 AND p.id > 0 AND p.is_active = 1 AND p.id MEMBER OF (@hide_json);', ' WHERE @apply = 1 AND p.is_active = 1 AND p.id MEMBER OF (@hide_json);')), /키 칸 조건/);
  assert.throws(() => checks.gatedDml(mutate(TPL, ' WHERE @apply = 1\n   AND NOT EXISTS (SELECT 1 FROM project p WHERE p.customer_id = c.customer_id', ' WHERE 1 = 1\n   AND NOT EXISTS (SELECT 1 FROM project p WHERE p.customer_id = c.customer_id')), /@apply = 1/);
});
test('변이최신화③: sql_mode 되돌리기를 빼거나 DELETE, 안전 갱신 끄기를 넣으면 ②, ③ 이 실패한다', () => {
  assert.throws(() => checks.backslashMode(mutate(TPL, 'SET SESSION sql_mode := @prf_sql_mode;', 'DO 0;')), /순서|되돌/);
  assert.throws(() => checks.noDangerous(TPL + '\nDELETE FROM project WHERE id > 0;\n'), /DELETE/);
  assert.throws(() => checks.noDangerous(TPL + '\nSET SESSION sql_safe_updates = 0;\n'), /sql_safe_updates/);
});
test('변이최신화④: 줄 수 견주기를 빼면 ①, ⑤ 가 실패한다', () => {
  assert.throws(() => checks.defaults(mutate(TPL, '@h_p <=> @g_p AND ', '')), /줄 수/);
  assert.throws(() => checks.guards(mutate(TPL, '`중단: 줄 수 다름(과제 ', '`중단: 과제 ')), /줄 수 다름/);
});
test('변이최신화⑤: 틀을 고치고 HTML 을 다시 만들지 않거나 HTML 에 localStorage, 밖 주소를 넣으면 ⑥ 이 실패한다', () => {
  assert.throws(() => checks.htmlFresh(HTML, mutate(TPL, 'SET @allow_mass_hide := 0;', 'SET @allow_mass_hide := 0; ')), /글자까지 같지 않다/);
  const withStore = mutate(HTML, "  $('inP').addEventListener('input', schedule);", "  localStorage.setItem('x', 1);\n  $('inP').addEventListener('input', schedule);");
  assert.throws(() => checks.htmlFresh(withStore, TPL), /원본|저장/);
  assert.throws(() => checks.htmlFresh(mutate(HTML, '<title>과제 최신화</title>', '<title>과제 최신화</title><link rel="stylesheet" href="https://x.example/a.css">'), TPL), /원본|주소/);
});
test('변이최신화⑥: SQL 만들기가 String.replace($ 글자 해석)이거나 @apply 를 바꾸지 않으면 ⑦ 이 실패한다', () => {
  assert.throws(() => checks.buildSql(coreWith('var s = replaceOnce(TEMPLATE_SQL, SLOT_LINE, paste);', 'var s = TEMPLATE_SQL.replace(SLOT_LINE, paste);'), TPL), /자리 글 줄만/);
  assert.throws(() => checks.buildSql(coreWith("if (apply) s = replaceOnce(s, 'SET @apply := 0;', 'SET @apply := 1;');", ''), TPL), /@apply/);
});
test('변이최신화⑦: 감싼 칸을 읽지 않거나 날짜의 점 모양을 빼거나 작은따옴표를 겹치지 않으면 ⑧, ⑪, ⑫ 가 실패한다', () => {
  assert.throws(() => checks.tsv(coreWith("    if (s[i] === '\"') {", '    if (false) {')));
  assert.throws(() => checks.dates(coreWith('|\\.\\s*(\\d{1,2})\\.\\s*(\\d{1,2})\\.?)$/', '|\\.(\\d{1,2})\\.(\\d{1,2}))$/')), /날짜/);
  assert.throws(() => checks.escaping(coreWith(`return JSON.stringify(o).replace(/'/g, "''") + ',';`, `return JSON.stringify(o) + ',';`)));
});
test('변이최신화⑧: 머리글을 자리로 찾거나(이름 무시) 소제목 규칙에서 계약명을 빼면 ⑨, ⑩ 이 실패한다', () => {
  assert.throws(() => checks.header(coreWith('var at = head.indexOf(nm);', 'var at = names.indexOf(nm);')));
  assert.throws(() => checks.rows(coreWith("if (cust === '' && cname === '' && (no === '' || noText)) {", "if (cust === '' && (no === '' || noText)) {")));
});

// 2026-12-03 실제 장표 복사 글의 모양(이름은 가짜): 상태 열 머리글이 빈칸, 소제목은 병합 셀이라 No 칸에 글,
// 발주처 시트는 No 만 있고 이름이 빈 줄이 뒤에 길게 붙는다
function realShape(core) {
  const P = [
    'No\t발주처\t사업명\t계약명\t통상명칭\t계약시작일\t계약종료일\t',
    '1\t데마시아\t가렌 방패 사업\t방패 용역\t가렌의 방패\t2024-01-02\t2025-12-31\t',
    '2\t요르드\t뺀비 폭죽 사업\t폭죽 용역\t뺀비의 폭죽\t2023-03-01\t2024-02-29\t종료',
    '선진행 사업\t\t\t\t\t\t\t',
    '3\t데마시아\t리안돈 성벽\t성벽 용역\t리안돈\t미정\t미정\t',
    '사업부 관리 사업\t\t\t\t\t\t\t',
    '1\t요르드\t카르마 훈련\t훈련 용역\t카르마\t2024-05-01\t2026-04-30\t1차 납품완료',
  ].join('\r\n') + '\r\n';
  const C = ['No\t발주처', '1\t데마시아', '2\t요르드', '3\t', '4\t'].join('\r\n') + '\r\n';
  const a = core.analyze(P, C);
  assert.ok(a.ok, '상태 머리글이 빈칸인 장표를 받지 않는다: ' + JSON.stringify(a.problems));
  assert.strictEqual(a.summary, '과제 4건 (일반계약 2, 선진행 1, 사업부관리 1), 소제목 2, 발주처 2');
  assert.strictEqual(JSON.stringify(a.problems), "[]");
  const objs = a.paste.split('\n').map((l) => JSON.parse(l.replace(/,$/, '').replace(/''/g, "'")));
  assert.deepStrictEqual(objs.filter((o) => o.t === 's').map((o) => [o.label, o.line]), [['선진행 사업', 4], ['사업부 관리 사업', 6]]);
  assert.deepStrictEqual(objs.filter((o) => o.t === 'p').map((o) => o.st), ['', '종료', '', '1차 납품완료']);
  assert.deepStrictEqual(objs[0], { t: 'n', p: 4, s: 2, c: 2 });
  //  상태 머리글이 빈칸이 아닌 다른 이름이면 받지 않는다(엉뚱한 열을 상태로 읽지 않는다)
  assert.ok(!core.analyze(P.replace('계약종료일\t', '계약종료일\t비고'), C).ok);
}
test('최신화⑰: 실제 장표 모양(상태 머리글 빈칸, 소제목이 No 칸, 발주처 빈 줄)을 읽는다', () => realShape(CORE));
test('변이최신화⑨: 빈 상태 머리글 받기나 No 칸 소제목을 빼면 ⑰ 이 실패한다', () => {
  assert.throws(() => realShape(coreWith("hd.missing[0] === '상태'", "hd.missing[0] === '상태X'")));
  assert.throws(() => realShape(coreWith("var label = noText ? no : pname;", "var label = pname;")));
});

// 2026-12-03 실데이터 미리보기에서 찾음: 멈춤 메시지는 표 이름(식별자)이라 64자를 넘으면 MySQL 이 1146 대신 1059
// (Identifier name is too long)로 멈춰 메시지가 잘린다. 고정 글은 64자 이하, 숫자가 들어가는 글은 숫자를 9999 로 넣어 64자 이하
function guardLengths(tpl) {
  const fixed = [...tpl.matchAll(/`(중단:[^`]*)`/g)].map((m) => m[1]).filter((s) => !s.includes('COALESCE('));
  assert.ok(fixed.length >= 10, '멈춤 메시지를 찾지 못했다(판정 불가)');
  for (const s of fixed) assert.ok([...s].length <= 64, `멈춤 메시지가 64자를 넘는다(${[...s].length}): ${s}`);
  const dyn = [...tpl.matchAll(/CONCAT\('SELECT 1 FROM `(중단:[\s\S]*?)`'\)/g)];
  assert.ok(dyn.length >= 1, '숫자가 들어가는 멈춤 메시지를 찾지 못했다(판정 불가)');
  for (const m of dyn) {
    const worst = m[1].replace(/',\s*COALESCE\([^)]*\)\s*,\s*'/g, '9999');
    assert.ok([...worst].length <= 64, `숫자가 들어간 멈춤 메시지가 64자를 넘는다(${[...worst].length}): ${worst}`);
  }
}
test('최신화⑱: 멈춤 메시지는 MySQL 식별자 한도 64자 안이다(넘으면 1059 로 잘린다)', () => guardLengths(TPL));
test('변이최신화⑩: 멈춤 메시지를 64자 넘게 늘리면 ⑱ 이 실패한다', () => {
  assert.throws(() => guardLengths(TPL.replace('중단: 과제 절반 넘게 숨기게 된다.', '중단: 보이는 과제의 절반 넘게 숨기게 된다. 4 숨길 과제 탭을 보고')));
  assert.throws(() => guardLengths(TPL.replace("'). 다시 복사할 것`'", "'). 글이 잘렸다. HTML 도구에서 SQL 을 다시 복사할 것`'")));
});
