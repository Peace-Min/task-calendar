// =====================================================================
//  tests/dummy-company-data.test.mjs: 저장소 안 회사 데이터가 완전한 가짜인가 (2026-12-15)
// ---------------------------------------------------------------------
//  개발 PC 와 시험은 db/dummy-company-data 의 가짜 명부를 읽는다(db/dummy-company-data/README.md).
//  이 저장소는 공개 저장소라, 그 폴더에 실존 인물, 실제 조직, 실제 로그인 ID, 연락처가 섞이면 안 된다.
//  실제 명단을 이 시험에 적어 대조할 수는 없으므로(그 자체가 유출이다) 반대로 "가짜의 모양" 만 허락한다.
//   ① 사람 이름 = 가나다표 한 줄에서 이어진 한글 세 글자(가나다, 거너더 ...). 실제 이름은 이 꼴이 거의 나오지 않는다
//   ② 로그인 ID = zzd + 세 자리 user_id. 시험 루프가 지우는 접두(zzU, zzT, zzP, zzC, zzO, zzJ, zz_)와 겹치지 않는다
//   ③ 조직 이름 = 시험총괄, 시험N본부, 시험지원본부, 시험N팀
//   ④ 직급 = 회사와 상관없는 일반 직급 11개(이관 SQL 의 고정 번호 지도와 같다, code-ids-db 시험이 대조한다)
//   ⑤ 연락처 꼴(메일, 전화, 주소, IP)이 없다. 회사 도메인 글자는 01 의 app_user 표 COMMENT 한 줄(이관 경로와
//      글자까지 같아야 하는 구조 문자열)에만 남는다
//  그리고 번호(user_id 1..89, org_id 1..12 빈 번호 없음)와 권한 경우(관리자, 편집자, 열람자, 퇴사자, 같은 이름 둘),
//  setup 기본값과 시험, 리허설 도구가 이 폴더를 가리키는지(끊긴 형제 폴더에 기대지 않는지)를 본다.
// =====================================================================
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, assert, readText } from './harness.mjs';

const DIR = new URL('../db/dummy-company-data/', import.meta.url);
const rd = (n) => readText(new URL(n, DIR)).replace(/^﻿/, '').replace(/\r\n/g, '\n');
const FILES = ['01-schema-users.sql', '02-seed-org.sql', '03-seed-users.sql', '04-permissions.sql', '05-grants.sql', 'README.md'];

// 가나다표: 이 표의 한 줄에서 이어진 세 글자(끝에서 처음으로 돌아가는 것 포함)만 사람 이름으로 허락한다.
export const NAME_ROWS = [
  '가나다라마바사아자차카타파하',
  '거너더러머버서어저처커터퍼허',
  '고노도로모보소오조초코토포호',
  '구누두루무부수우주추쿠투푸후',
  '기니디리미비시이지치키티피히',
  '그느드르므브스으즈츠크트프흐',
  '개내대래매배새애재채캐태패해',
];
export function isFakeName(n) {
  if (typeof n !== 'string' || [...n].length !== 3) return false;
  return NAME_ROWS.some((r) => { const i = r.indexOf(n[0]); return i >= 0 && r[(i + 1) % 14] === n[1] && r[(i + 2) % 14] === n[2]; });
}
export const LOGIN_RE = /^zzd\d{3}$/;
export const ORG_RE = /^시험(?:총괄|지원본부|\d+본부|\d+팀)$/;
export const TITLES = ['대표', '전무', '상무', '이사', '수석', '책임', '부장', '선임', '연구원', '대리', '사원'];
const SWEEP_PREFIXES = ['zzu', 'zzt', 'zzp', 'zzc', 'zzo', 'zzj', 'zz_'];   // 루프 정리 문장의 LIKE 접두(ai_ci 라 대소문자 무시)

// ── 파서 ──
export function parseUsers(s03) {
  const m = /INSERT INTO _user_seed \(user_id, login_id, name, title, org_id\) VALUES([\s\S]*?)\n;/.exec(s03);
  assert.ok(m, '03 의 명부(_user_seed)를 읽지 못했다');
  const rows = [...m[1].matchAll(/\(\s*(\d+)\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*(NULL|'[^']*')\s*,\s*(\d+|NULL)\s*\)/g)]
    .map((r) => ({ id: +r[1], login: r[2], name: r[3], title: r[4] === 'NULL' ? null : r[4].slice(1, -1), org: r[5] === 'NULL' ? null : +r[5] }));
  const lines = m[1].split('\n').filter((l) => l.trim()).length;
  assert.strictEqual(rows.length, lines, `03 의 명부 줄 ${lines}개 중 ${rows.length}개만 읽었다(모양이 다른 줄이 있다)`);
  return rows;
}
export function parseOrgs(s02) {
  const m = /INSERT INTO _org_seed \(org_id, name, parent_id, sort_order\) VALUES([\s\S]*?);/.exec(s02);
  assert.ok(m, '02 의 조직 배정표(_org_seed)를 읽지 못했다');
  return [...m[1].matchAll(/\(\s*(\d+)\s*,\s*'([^']*)'\s*,\s*(\d+|NULL)\s*,\s*(\d+)\s*\)/g)]
    .map((r) => ({ id: +r[1], name: r[2], parent: r[3] === 'NULL' ? null : +r[3] }));
}
export function parseTitles(s02) {
  const m = /INSERT INTO _title_seed \(title_id, name, sort_order\) VALUES([\s\S]*?);/.exec(s02);
  assert.ok(m, '02 의 직급 배정표(_title_seed)를 읽지 못했다');
  return [...m[1].matchAll(/\(\s*(\d+)\s*,\s*'([^']*)'/g)].map((r) => ({ id: +r[1], name: r[2] }));
}
function idsOf(s04, re) {
  const m = re.exec(s04);
  assert.ok(m, `04 에서 ${re} 문장을 찾지 못했다`);
  return m[1].split(',').map((x) => +x.trim());
}

const checks = {
  people(s03) {
    const u = parseUsers(s03);
    assert.deepStrictEqual(u.map((r) => r.id), [...Array(89)].map((_, i) => i + 1), 'user_id 가 1..89 빈 번호 없이 오름차순이 아니다(run-loops 가 옛 DB 캘린더를 같은 번호로 옮긴다)');
    const badLogin = u.filter((r) => !LOGIN_RE.test(r.login) || r.login !== 'zzd' + String(r.id).padStart(3, '0'));
    assert.deepStrictEqual(badLogin.map((r) => `${r.id}:${r.login}`), [], '로그인 ID 가 zzd + 세 자리 user_id 꼴이 아니다');
    const swept = u.filter((r) => SWEEP_PREFIXES.some((p) => r.login.toLowerCase().startsWith(p)));
    assert.deepStrictEqual(swept.map((r) => r.login), [], '로그인 ID 가 시험 루프의 정리 접두와 겹친다(루프가 가짜 명부를 지운다)');
    const badName = u.filter((r) => !isFakeName(r.name));
    assert.deepStrictEqual(badName.map((r) => `${r.id}:${r.name}`), [], '가나다표 꼴이 아닌 이름이 있다(실존 인물 이름이 섞였을 수 있다)');
    const seen = new Map();
    for (const r of u) seen.set(r.name, [...(seen.get(r.name) || []), r]);
    const dup = [...seen.values()].filter((v) => v.length > 1);
    assert.strictEqual(dup.length, 1, `같은 이름 묶음이 ${dup.length}개다(같은 이름 식별 시험용으로 정확히 한 쌍)`);
    assert.strictEqual(dup[0].length, 2, '같은 이름 묶음이 두 명이 아니다');
    assert.notStrictEqual(dup[0][0].org, dup[0][1].org, '같은 이름 두 명의 소속이 같다(소속으로 가려 보는 경우가 안 생긴다)');
    const badTitle = u.filter((r) => r.title !== null && !TITLES.includes(r.title));
    assert.deepStrictEqual(badTitle.map((r) => `${r.id}:${r.title}`), [], '일반 직급 목록 밖의 직급이 있다');
    assert.ok(u.some((r) => r.title === null), '직급 없는 사람이 없다(title_id NULL 경우)');
    return u;
  },
  orgs(s02, users) {
    const o = parseOrgs(s02);
    assert.deepStrictEqual(o.map((r) => r.id), [...Array(12)].map((_, i) => i + 1), 'org_id 가 1..12 빈 번호 없이 오름차순이 아니다');
    assert.deepStrictEqual(o.filter((r) => !ORG_RE.test(r.name)).map((r) => r.name), [], '시험 조직 꼴이 아닌 조직 이름이 있다');
    assert.strictEqual(o.filter((r) => r.parent === null).length, 1, '맨 위 조직이 하나가 아니다');
    for (const r of o) if (r.parent !== null) assert.ok(r.parent < r.id && o.some((p) => p.id === r.parent), `조직 ${r.id} 의 부모 ${r.parent} 가 앞 번호에 없다(번호 순 삽입이 외래키에 걸린다)`);
    const lack = users.filter((u) => u.org !== null && !o.some((r) => r.id === u.org));
    assert.deepStrictEqual(lack.map((u) => u.id), [], '사람의 소속 번호가 02 에 없다');
  },
  titles(s02, users) {
    const t = parseTitles(s02);
    assert.deepStrictEqual(t.map((r) => r.name), TITLES, '직급 배정표가 일반 직급 11개(번호 1..11)와 다르다');
    assert.deepStrictEqual(t.map((r) => r.id), TITLES.map((_, i) => i + 1), '직급 번호가 1..11 이 아니다');
  },
  roles(s04, users) {
    const admin = idsOf(s04, /SET view_scope = 'all',\s+edit_role = 'admin'\s+WHERE user_id IN \(([^)]*)\);/);
    const editors = [...idsOf(s04, /SET view_scope = 'unit_tree', edit_role = 'editor' WHERE user_id IN \(([^)]*)\);/),
                     ...idsOf(s04, /SET view_scope = 'self',\s+edit_role = 'editor' WHERE user_id IN \(([^)]*)\);/)];
    const viewAll = idsOf(s04, /SET view_scope = 'all',\s+edit_role = 'viewer' WHERE user_id IN \(([^)]*)\);/);
    const retired = idsOf(s04, /SET is_active = 0 WHERE user_id IN \(([^)]*)\);/);
    assert.ok(admin.includes(58), '개발 위젯 로그인 계정(user_id 58, zzd058)이 관리자가 아니다(관리 루프가 판정 없음으로 끝난다)');
    //  관리자는 로그인 계정 하나뿐이어야 한다. loop-user-admin C17 이 '활성 관리자 1명' 순간을 만들어 판정하고,
    //  다른 관리자가 있으면 그 칸이 건너뜀이 되어 루프가 판정 없음(exit 2)으로 끝난다. 로그인 계정을 내리는
    //  시험(loop-user-admin C13, loop-trash C08)은 스스로 대역 관리자를 세우므로 둘째 관리자가 필요 없다.
    assert.deepStrictEqual(admin.filter((id) => !retired.includes(id)), [58], '재직 중인 관리자가 로그인 계정(58) 하나가 아니다(loop-user-admin C17 이 건너뜀이 된다)');
    assert.ok(editors.length >= 1 && viewAll.length >= 1 && retired.length >= 1, '편집자, 전체 열람자, 퇴사자 경우가 다 있지 않다');
    assert.ok(!retired.includes(58), '개발 위젯 로그인 계정이 퇴사 처리돼 있다');
    for (const id of [...admin, ...editors, ...viewAll, ...retired]) assert.ok(users.some((u) => u.id === id), `04 가 03 에 없는 user_id ${id} 를 고친다`);
    const upd = [...s04.matchAll(/^\s*UPDATE[^;]*;/gm)].map((m) => m[0]);
    assert.ok(upd.length >= 5, '04 의 UPDATE 를 읽지 못했다');
    assert.deepStrictEqual(upd.filter((u) => !/WHERE user_id (IN \(|BETWEEN )/.test(u)), [], '키 열 조건 없는 UPDATE 가 있다(Workbench 안전 갱신 모드 1175)');
  },
  noContact(files) {
    const hit = [];
    for (const [name, text] of files) {
      text.split('\n').forEach((line, i) => {
        const at = `${name}:${i + 1}`;
        if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/.test(line)) hit.push(at + ' 메일 주소');
        if (/\b0\d{1,2}[-. ]?\d{3,4}[-. ]?\d{4}\b/.test(line)) hit.push(at + ' 전화번호 꼴');
        if (/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(line)) hit.push(at + ' IP 주소');
        if (/https?:\/\//i.test(line)) hit.push(at + ' 웹 주소');
        if (/[가-힣]+(시|도)\s+[가-힣]+(구|군|시)\s+[가-힣0-9]+(로|길|동)\b/.test(line)) hit.push(at + ' 도로명 주소 꼴');
        if (/netcus/i.test(line) && !(name === '01-schema-users.sql' && /^\s*COMMENT='사용자\./.test(line))) hit.push(at + ' 회사 도메인 글자');
      });
    }
    assert.deepStrictEqual(hit, [], '가짜 명부에 연락처나 회사 고유 글자가 있다:\n' + hit.join('\n'));
  },
  wiring(setupPs, sources) {
    assert.ok(/\$CompanyDataDir = Join-Path \$scriptDir "\.\.\\dummy-company-data"/.test(setupPs), 'setup-taskcalendar.ps1 의 -CompanyDataDir 기본값이 db\\dummy-company-data 가 아니다');
    assert.ok(/\$oldSibling = Join-Path \$scriptDir "\.\.\\\.\.\\\.\.\\taskmgr-company-data"/.test(setupPs) &&
      /if\(Test-Path -LiteralPath \(Join-Path \$oldSibling "03-seed-users\.sql"\) -PathType Leaf\)\{\s*\n\s*Die /.test(setupPs),
      'setup 이 인자 없이 돌 때 형제 폴더의 실제 회사 데이터를 보고 멈추지 않는다(운영자가 가짜 명부로 세울 수 있다)');
    const bad = sources.filter(([, s]) => /\.\.\/\.\.\/taskmgr-company-data\/|join\(ROOT, '\.\.', 'taskmgr-company-data'\)/.test(s)).map(([n]) => n);
    assert.deepStrictEqual(bad, [], '시험이나 리허설 도구가 아직 저장소 밖 형제 폴더(taskmgr-company-data)를 기본으로 읽는다');
  },
};

const files = FILES.map((n) => { try { return [n, rd(n)]; } catch { return [n, null]; } });
const get = (n) => files.find(([f]) => f === n)[1] || '';

test('가짜 명부⓪: db/dummy-company-data 에 다섯 SQL 과 README.md 가 있다', () => {
  assert.deepStrictEqual(files.filter(([, t]) => !t).map(([n]) => n), [], '가짜 명부 폴더에 없는 파일');
});
test('가짜 명부①: 사람 89명은 가나다표 이름, zzd 로그인 ID, 일반 직급, 같은 이름 한 쌍(소속 다름), 직급 없는 사람', () => checks.people(get('03-seed-users.sql')));
test('가짜 명부②: 조직 12개는 시험 조직 이름, 트리 하나, 사람의 소속이 다 있다', () => checks.orgs(get('02-seed-org.sql'), checks.people(get('03-seed-users.sql'))));
test('가짜 명부③: 직급은 일반 직급 11개(번호 1..11)', () => checks.titles(get('02-seed-org.sql')));
test('가짜 명부④: 권한 경우(관리자는 58 하나, 편집자, 전체 열람자, 퇴사자), UPDATE 는 키 조건', () => checks.roles(get('04-permissions.sql'), checks.people(get('03-seed-users.sql'))));
test('가짜 명부⑤: 연락처(메일, 전화, IP, 웹, 주소)와 회사 도메인 글자가 없다(01 의 구조 COMMENT 한 줄 빼고)', () => checks.noContact(files.filter(([, t]) => t)));
test('가짜 명부⑥: setup 기본값이 가짜 명부이고 형제 폴더의 실제 데이터를 보면 멈춘다, 시험과 리허설은 형제 폴더를 읽지 않는다', () => {
  const setupPs = readText(new URL('../db/deploy/setup-taskcalendar.ps1', import.meta.url));
  const srcs = [];
  for (const [dir, rel] of [[new URL('./', import.meta.url), 'tests/'], [new URL('../tools/db-rehearsal/', import.meta.url), 'tools/db-rehearsal/']]) {
    for (const f of readdirSync(fileURLToPath(dir))) if (/\.m?js$/.test(f)) srcs.push([rel + f, readText(new URL(f, dir))]);
  }
  assert.ok(srcs.length > 50, `훑은 파일이 ${srcs.length}개뿐이다`);
  checks.wiring(setupPs, srcs);
});

// ── 변이: 위 판정이 실제로 잡는가 ──
test('가짜 명부 변이: 실명 꼴 이름, 다른 로그인 ID, 정리 접두, 실제 같은 조직 이름, 메일, 전화, 키 없는 UPDATE, 둘째 관리자, 형제 폴더 기본값을 잡는다', () => {
  const s03 = get('03-seed-users.sql'), s02 = get('02-seed-org.sql'), s04 = get('04-permissions.sql');
  const u = checks.people(s03);
  const swap = (s, a, b) => { assert.ok(s.includes(a), '변이 앵커 없음: ' + a); return s.replace(a, b); };
  const row58 = `(58, 'zzd058', '${u[57].name}'`;
  assert.throws(() => checks.people(swap(s03, row58, "(58, 'zzd058', '홍길동'")), /가나다표/);
  assert.throws(() => checks.people(swap(s03, row58, `(58, 'abc58', '${u[57].name}'`)), /zzd/);
  assert.throws(() => checks.people(swap(s03, `(${u[0].id}, 'zzd001'`, "(1, 'zzU001'")), /zzd/);
  assert.throws(() => checks.people(swap(s03, `(2, 'zzd002', '${u[1].name}'`, `(2, 'zzd002', '${u[0].name}'`)), /같은 이름 묶음/);
  assert.throws(() => checks.orgs(swap(s02, "'시험1팀'", "'영업1팀'"), u), /시험 조직 꼴/);
  assert.throws(() => checks.titles(swap(s02, "'사원'", "'매니저'")), /일반 직급/);
  assert.throws(() => checks.roles(s04.replace(/UPDATE app_user SET view_scope = 'self', edit_role = 'viewer', is_active = 1 WHERE user_id BETWEEN 1 AND 89;/, "UPDATE app_user SET view_scope = 'self', edit_role = 'viewer', is_active = 1;"), u), /키 열 조건/);
  assert.throws(() => checks.roles(swap(s04, "edit_role = 'admin'  WHERE user_id IN (58);", "edit_role = 'admin'  WHERE user_id IN (1, 58);"), u), /하나가 아니다/);
  assert.throws(() => checks.noContact([['03-seed-users.sql', '-- 문의: someone@example.com']]), /메일 주소/);
  assert.throws(() => checks.noContact([['03-seed-users.sql', '-- 010-1234-5678']]), /전화번호/);
  assert.throws(() => checks.noContact([['02-seed-org.sql', '-- netcus']]), /회사 도메인/);
  const setupPs = readText(new URL('../db/deploy/setup-taskcalendar.ps1', import.meta.url));
  assert.throws(() => checks.wiring(swap(setupPs, '$CompanyDataDir = Join-Path $scriptDir "..\\dummy-company-data"', '$CompanyDataDir = Join-Path $scriptDir "..\\..\\..\\taskmgr-company-data"'), []), /기본값/);
  assert.throws(() => checks.wiring(setupPs, [['tests/x.test.mjs', "new URL('../../" + "taskmgr-company-data/05-grants.sql', import.meta.url)"]]), /형제 폴더/);
  assert.ok(isFakeName('가나다') && isFakeName('하가나') && !isFakeName('가다나') && !isFakeName('가나'), '이름 꼴 판정 자체가 틀렸다');
});
