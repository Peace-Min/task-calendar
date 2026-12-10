// 배포 SQL 하나(release-v<버전>.sql) 계약 (docs/DB-RELEASE-OPS.md §4~6, docs/VERSION-GATE.md §4)
//
// 이 파일이 지키는 것:
//   ① 조립기 installer/release-sql.ps1 의 조각 사슬 검사: 머리 형식, 한 칸, 구조 번호 올리기 줄, db_updating 쓰기 금지,
//      빈틈과 겹침, 끝 = 앱 구조 번호. 어기면 정해진 종료코드로 실패한다(빌드 전에 publish-update.ps1 이 부른다).
//   ② 만들어진 SQL 의 모양: 잠금 대기 상한, 확인이 닫기보다 먼저, 닫기가 첫 조각보다 먼저, 조각은 구조 번호 순서,
//      끝 확인 뒤 마지막 한 트랜잭션에 네 키(app_ 셋과 db_updating 0), 그 뒤 결과 표. 멈춤은 모두 '없는 표 SELECT'.
//   ③ 상태 전이(흉내 실행기 tests/release-sql-sim.mjs): 실제 사슬(13 에서 14, 14 에서 15, 15 에서 16, 16 에서 17, 17 에서 18, 18 에서 19, 19 에서 20, 20 에서 21) 그대로.
//      v21 과제 탭 다른 과제 보기(보기만 목록 표 cal_project_watch, 2026-11-04 docs/PC-WATCH.md): 20 에서 올리면 정본 모양의 빈 표가 생기고 다시 돌려도 그대로(③q),
//      같은 이름의 다른 모양 표는 검증에서 닫힌 채 멈춤(③q2), 정의가 정본과 글자까지 같고 GRANT, DELETE 가 없으며 구조 번호는 키 칸 WHERE(③q3), 변이 R34, R35.
//      13 에서 처음(일곱 조각을 몰아서), 14 에서 여섯 칸, 16 에서 네 칸, 17 에서 세 칸, 18 에서 두 칸, 19 에서 한 칸, 앱만 바뀐 배포(닫지 않는다), 성공 뒤 재실행(바뀌는 것 없음),
//      마지막 조각 뒤에 멈춘 DB 마무리, 새 DB, 낮은 DB, 이상한 값, v15 회의실 검증 멈춤, v16 과제 캘린더 표 모양 검증 멈춤,
//      v17 월간보고(칸, CHECK, 그림 표) 검증 멈춤, v18 Git, SVN 삭제(커밋 기록, 커밋 목록 표, 칸과 CHECK) 결과와 검증 멈춤,
//      v19 과제 순서(칸, 코드표 표 설명, 보이는 과제의 처음 순서) 결과와 검증 멈춤,
//      v20 주간보고 회의내용(칸 하나, 있는 행은 NULL)과 주간 과제투입시간 표(cal_report_weekly_hours, 2026-10-30 결정 14) 결과와 검증 멈춤,
//      이미 20 인 DB(회의내용 칸만 받은 개발 DB)는 v20 을 건너뛰어 새 표가 생기지 않는다는 것,
//      v20 과제 일정 반복(cal_project_event.recur_freq 와 예외일 표 cal_project_event_except, 2026-11-02 docs/PC-RECUR.md) 결과와 검증 멈춤,
//      실제 사슬 뒤에 시험 조각을 붙인 건너뛴 배포,
//      그리고 바꾸는 문장마다 실패를 넣어 보고 같은 파일을 다시 돌리면 끝나는지, 그 사이 앱에 반쯤 바뀐 상태(meta 와 표)가 보이지 않는지.
//   ④ 조각 폴더의 모든 파일이 조각 규칙(§5.2)을 따른다.
//   ★ 조립기는 실제 PowerShell 로 돌린다(임시 조각 폴더와 임시 사본). 변이 시험도 같은 길로 실패를 확인한다.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, assert, readText } from './harness.mjs';
import { mutate, exitCodeTable, exitCodesInTable, maskPs } from './ps-guard-lib.mjs';
import { FakeDb, splitStatements, defShape, PROJECT_V16, PROJECT_V17, PROJECT_V19, PROJECT_V26, VCS_V17, VCS_V18, PREF_COMMENT_V18, CODES_V18, CODES_V19, V19_FILL, WEEKLY_V19, WEEKLY_V20, WEEKLY_V24,
  RH_V21, RH_V22, RH_OLD_TABLES, CLAUSE_GE0, CRH_COMMENT_V22, V22_FILL_DB, V22_FILL_LOCAL, LEAVE_KIND_SEED } from './release-sql-sim.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const GEN = join(ROOT, 'installer', 'release-sql.ps1');
const FRAG_DIR = join(ROOT, 'db', 'deploy', 'migrations');
const genSrc = readText(GEN).replace(/^﻿/, '');
const APP = Number(/public const int AppStructureVersion = (\d+);/.exec(readText(join(ROOT, 'widget', 'DbGate.cs')))[1]);
const VER = '0.99.0', FILE = 'TaskCalendarWidget-Setup-v0.99.0.exe', SHA = 'ab'.repeat(32);

const TMP = mkdtempSync(join(tmpdir(), 'tc-release-sql-'));
process.on('exit', () => { try { rmSync(TMP, { recursive: true, force: true }); } catch (_) { } });
let seq = 0;

// 조립기를 실제로 돌린다. 종료코드와 출력(ASCII 꼬리표 [XXX])과 만들어진 SQL 을 돌려준다.
function gen(fragDir, structure, { checkOnly = false, script = GEN, version = VER, dataDir = null } = {}) {
  const out = join(TMP, `out-${++seq}.sql`);
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-FragmentDir', fragDir, '-Structure', String(structure)];
  if (dataDir) args.push('-DataDir', dataDir);
  if (checkOnly) args.push('-CheckOnly');
  else args.push('-Version', version, '-InstallerFile', FILE, '-Sha256', SHA, '-Notes', 'test notes', '-OutFile', out, '-Stamp', '2026-10-21 00:00');
  const r = spawnSync('powershell', args, { encoding: 'utf8', windowsHide: true, timeout: 120000 });
  if (r.error) throw new Error(`powershell 을 실행하지 못했다(판정 불가): ${r.error.message}`);
  return { code: r.status, log: (r.stdout || '') + (r.stderr || ''), sql: existsSync(out) ? readFileSync(out, 'utf8') : null };
}
// 임시 조각 폴더. files: { 이름: 내용 } (null 이면 실제 조각을 그대로 복사)
function fragDir(files) {
  const d = join(TMP, `frags-${++seq}`);
  mkdirSync(d);
  for (const [n, body] of Object.entries(files)) {
    if (body === null) copyFileSync(join(FRAG_DIR, n), join(d, n));
    else writeFileSync(join(d, n), body, 'utf8');
  }
  return d;
}
// 규칙을 따르는 시험용 조각(from 에서 to 로, 표식 키 하나를 넣는다)
function fakeFrag(from, to, { marker = `x_v${to}_marker` } = {}) {
  return `-- @migration from=${from} to=${to}
-- 시험용 조각
SET @m_cur := (SELECT v FROM cal_schema_meta WHERE k = 'db_structure_version');
SET @m_upd := (SELECT v FROM cal_schema_meta WHERE k = 'db_updating');
SET @go := (@m_cur <=> '${from}');
SET @skip := (@m_cur REGEXP '^[0-9]{1,6}$' AND CAST(@m_cur AS UNSIGNED) >= ${to});
SET @g := IF(@go OR @skip, 'DO 0',
             'SELECT 1 FROM \`중단: v${to} 시험 조각 - 번호가 맞지 않다\`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(NOT @go OR @m_upd <=> '1', 'DO 0',
             'SELECT 1 FROM \`중단: v${to} 시험 조각 - 닫히지 않았다\`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
START TRANSACTION;
SET @s := IF(@go, 'INSERT INTO cal_schema_meta (k, v, updated_at) VALUES (''${marker}'', ''on'', UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE k = k', 'DO 0');
PREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;
COMMIT;
UPDATE cal_schema_meta SET v = '${to}', updated_at = UTC_TIMESTAMP(3)
 WHERE k = 'db_structure_version' AND v = '${from}';
`;
}

// 실제 조각으로 만든 SQL(한 번만 만든다)
let _real = null;
const realSql = () => {
  if (_real === null) {
    const r = gen(FRAG_DIR, APP);
    assert.strictEqual(r.code, 0, `실제 조각으로 배포 SQL 을 만들지 못했다(exit ${r.code}): ${r.log}`);
    _real = r.sql;
  }
  return _real;
};
// 실제 조각 이름(구조 번호 순서. 파일 이름이 v<도착 번호>- 로 시작한다는 것은 ④ 가 본다)
const REAL_FRAGS = readdirSync(FRAG_DIR).filter((f) => f.endsWith('.sql')).sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
// 실제 사슬 뒤에 시험용 조각 하나(APP 에서 APP+1)를 붙인 것: 다음 판이 생겼을 때 여러 조각을 몰아 올리는 경우
const NEXT = APP + 1, NEXT_FRAG = `v${NEXT}-test.sql`, NEXT_MARK = `x_v${NEXT}_marker`;
let _ext = null;
const extSql = () => {
  if (_ext === null) {
    const d = fragDir({ ...Object.fromEntries(REAL_FRAGS.map((f) => [f, null])), [NEXT_FRAG]: fakeFrag(APP, NEXT) });
    const r = gen(d, NEXT);
    assert.strictEqual(r.code, 0, `실제 조각과 시험용 v${NEXT} 조각으로 배포 SQL 을 만들지 못했다(exit ${r.code}): ${r.log}`);
    _ext = r.sql;
  }
  return _ext;
};

// ── 출발 상태들 ────────────────────────────────────────────────────────
//  14 까지의 DB 에는 사람마다 두던 회의실 표(cal_room)가 있다. 같은 이름(앞뒤 공백, 대소문자만 다름)을 여러 사람이 쓴다.
//  15 부터는 공용 목록(room_code)만 있다. v15 조각이 이름을 모아(공백 정리, ai_ci 로 묶기) 쓰는 사람 많은 순, 10 간격으로 넣는다.
const CAL_ROOMS = [
  { user_id: 1, name: '회의실A' }, { user_id: 2, name: '회의실A' }, { user_id: 3, name: ' 회의실A ' },
  { user_id: 1, name: 'Room b' }, { user_id: 2, name: 'room B' },
  { user_id: 1, name: '대회의실' },
];
const ROOM_CODES = [['회의실A', 10], ['Room b', 20], ['대회의실', 30]];
//  16 부터는 과제 캘린더 표 둘(cal_project_*)이 있다. 모양(열 수, FK 수)은 정본 schema-calendar.sql 의 정의에서 센다
//  (흉내 실행기가 v16 조각의 CREATE 에서 세는 것과 같은 함수 defShape). v16 의 검증이 이 모양을 information_schema 로 다시 본다.
const PC_TABLES = ['cal_project_event', 'cal_project_change'];
const CANON_CAL = readText(join(ROOT, 'db', 'deploy', 'schema-calendar.sql'));
const PC_DEFS = Object.fromEntries(PC_TABLES.map((n) => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${n} (`);
  assert.ok(i >= 0, `정본에 ${n} 가 없다`);
  return [n, defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i))))];
}));
//  20 부터 cal_project_event 에 반복 칸(recur_freq, memo 뒤)이 있다(v20 조각이 ALTER 로 더한다, 2026-11-02 docs/PC-RECUR.md).
//  16 에서 19 까지의 모양은 정본 정의에서 그 줄 하나를 뺀 것이다(= v16 조각의 정의. tests/project-calendar-host.test.mjs 가 대조한다).
//  23 부터 결과 칸 셋(result, result_by_name, result_at, memo 뒤)이 있다(v23 조각이 ALTER 로 더한다, 2026-11-19 docs/PC-EVENT-INLINE.md).
//  20 에서 22 까지의 모양은 정본 정의에서 그 세 줄을 뺀 것, 16 에서 19 까지는 거기서 반복 칸 줄도 뺀 것이다.
const RECUR_LINE = /^  recur_freq .*\n/m;
const RESULT_LINES = /^  result(?:_by_name|_at)? .*\n/gm;
const PC_EV_SQL = (() => {
  const i = CANON_CAL.indexOf('CREATE TABLE cal_project_event (');
  const def = CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i)));
  assert.ok(RECUR_LINE.test(def), '정본 cal_project_event 에 recur_freq 줄이 없다(판정 불가)');
  assert.strictEqual((def.match(RESULT_LINES) || []).length, 3, '정본 cal_project_event 에 결과 칸 세 줄이 없다(판정 불가)');
  return def;
})();
const PC_DEFS22 = { ...PC_DEFS, cal_project_event: defShape(PC_EV_SQL.replace(RESULT_LINES, '')) };
const PC_DEFS16 = { ...PC_DEFS, cal_project_event: defShape(PC_EV_SQL.replace(RESULT_LINES, '').replace(RECUR_LINE, '')) };
//  23 부터는 과제 일정 참여자 표(cal_project_event_member)도 있다(v23 조각). 빈 표로 생긴다(옮길 데이터 없음). 모양은 정본 정의에서 같은 함수로 센다.
const EM_TABLE = 'cal_project_event_member';
const EM_DEFS = (() => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${EM_TABLE} (`);
  assert.ok(i >= 0, `정본에 ${EM_TABLE} 가 없다`);
  return { [EM_TABLE]: defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i)))) };
})();
//  예외일 표(cal_project_event_except)도 20 부터다. 모양은 정본 정의에서 같은 함수로 센다.
const PX_TABLE = 'cal_project_event_except';
const PX_DEFS = (() => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${PX_TABLE} (`);
  assert.ok(i >= 0, `정본에 ${PX_TABLE} 가 없다`);
  return { [PX_TABLE]: defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i)))) };
})();
//  17 부터는 월간보고 그림 표(project_schedule_image)와 project.dev_start_date(end_date 뒤), CHECK chk_project_dev_dates 가 있다.
//  그림 표 모양도 정본 schema-calendar.sql 의 정의에서 같은 함수로 센다.
const SI_TABLE = 'project_schedule_image';
const SI_DEFS = (() => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${SI_TABLE} (`);
  assert.ok(i >= 0, `정본에 ${SI_TABLE} 가 없다`);
  return { [SI_TABLE]: defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i)))) };
})();
//  18 부터는 Git, SVN 이 없다(v18 조각): 커밋 기록(cal_entry.source = 'git')과 그 자식 행, cal_entry_commit 표,
//  cal_entry.source, cal_category.uses_repo, cal_user_pref 의 작성자와 커밋 본문 칸, 그 CHECK 넷. 17 까지의 DB 에는
//  사람 둘의 일정이 있다: 커밋 기록 둘(1:1, 2:1), 일반 일정 둘(1:2 는 반복이라 예외일 하나, 2:5). 커밋 목록은 커밋 기록에도
//  일반 일정(1:2)에도 붙어 있다. 18 에는 일반 일정 둘과 그 예외일만 남는다(source 칸 없음).
const VCS_ROWS17 = () => ({
  cal_entry: [{ user_id: 1, entry_no: 1, source: 'git' }, { user_id: 1, entry_no: 2, source: '' },
    { user_id: 2, entry_no: 1, source: 'git' }, { user_id: 2, entry_no: 5, source: '' }],
  cal_entry_except: [{ user_id: 1, entry_no: 2, d: '2026-10-07' }],
  cal_entry_commit: [{ user_id: 1, entry_no: 1, seq: 0 }, { user_id: 1, entry_no: 1, seq: 1 }, { user_id: 1, entry_no: 2, seq: 0 }, { user_id: 2, entry_no: 1, seq: 0 }],
});
const VCS_ROWS18 = () => ({
  cal_entry: [{ user_id: 1, entry_no: 2 }, { user_id: 2, entry_no: 5 }],
  cal_entry_except: [{ user_id: 1, entry_no: 2, d: '2026-10-07' }],
});
//  19 부터는 과제에 sort_no(그 구분 안의 순서)가 있다(v19 조각). 18 까지의 DB 에는 과제 여섯이 있다: 구분 1 에 보이는 둘
//  ('나', 통상명칭이 비어 사업명 '가사업'으로 보이는 것)과 숨긴 하나, 구분 3 에 'B', 'A', 구분 2 에 하나.
//  v19 는 보이는 과제에 구분마다 표시 이름 순으로 1 부터 매기고(가사업 1, 나 2 / A 1, B 2 / 선 1) 숨긴 과제는 NULL 로 둔다.
const PROJ_ROWS18 = () => [
  { id: 1, section_id: 1, common_name: '나', project_name: '나사업', is_active: 1 },
  { id: 2, section_id: 1, common_name: '', project_name: '가사업', is_active: 1 },
  { id: 3, section_id: 1, common_name: '다', project_name: '다사업', is_active: 0 },
  { id: 4, section_id: 3, common_name: 'B', project_name: 'B사업', is_active: 1 },
  { id: 5, section_id: 3, common_name: 'A', project_name: 'A사업', is_active: 1 },
  { id: 6, section_id: 2, common_name: '선', project_name: '선사업', is_active: 1 },
];
const PROJ_SORT19 = { 1: 2, 2: 1, 3: null, 4: 2, 5: 1, 6: 1 };
const PROJ_ROWS19 = () => PROJ_ROWS18().map((r) => ({ ...r, sort_no: PROJ_SORT19[r.id] }));
//  20 부터는 주간보고에 회의내용 칸(meeting)이 있다(v20 조각). 19 까지의 DB 에는 두 사람이 쓴 주간보고 셋이 있고,
//  v20 은 그 옛 기록을 모두 지운다(2026-10-30 사용자 결정: 시간 줄이 없고 근태 탭 전이라 사용자가 본 적도 없다).
//  20 이상인 DB 는 v20 을 건너뛰므로 그 뒤에 근태 탭이 쓴 기록은 남는다. 이 시험 DB 의 20 은 지운 뒤라 비어 있다.
const WEEKLY_ROWS19 = () => [
  { user_id: 1, period_start: '2026-10-12' }, { user_id: 1, period_start: '2026-10-19' }, { user_id: 2, period_start: '2026-10-19' },
];
//  20 부터는 주간 과제투입시간 표(cal_report_weekly_hours)도 있다(같은 v20 조각, 2026-10-30 결정 14). 빈 표로 생긴다(옮길 데이터 없음).
//  모양(열 수, FK 수, 기본 키 열 수, CHECK 이름, FK 대상과 규칙)은 정본 schema-calendar.sql 의 정의에서 같은 함수 defShape 로 센다.
const WH_TABLE = 'cal_report_weekly_hours';
const WH_DEFS = (() => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${WH_TABLE} (`);
  assert.ok(i >= 0, `정본에 ${WH_TABLE} 가 없다`);
  return { [WH_TABLE]: defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i)))) };
})();
//  22 부터 주간 시간 표에 cat_uid 칸이 있다(v22 조각이 ALTER 로 더한다, 2026-11-06 docs/DB-V22-REPORT-HOURS.md).
//  20, 21 의 모양은 v20 조각의 CREATE(= 정본에서 cat_uid 줄과 ix_crwh_cat 줄을 뺀 것, ③n4 가 대조한다)에서 같은 함수로 센다.
const V20_FRAG = readText(join(FRAG_DIR, 'v20-weekly-meeting.sql'));
const WH_DEF20_SQL = (() => {
  const m = /'(CREATE TABLE IF NOT EXISTS cal_report_weekly_hours \([\s\S]*?\) ENGINE=InnoDB[^\n]*\n\s*COMMENT=''(?:[^']|'')*'')'/.exec(V20_FRAG);
  assert.ok(m, 'v20 조각에서 주간 시간 표 정의를 찾지 못했다(판정 불가)');
  return m[1].replace(/''/g, "'").replace('IF NOT EXISTS ', '');
})();
const WH_DEFS20 = { [WH_TABLE]: defShape(WH_DEF20_SQL) };
//  21 부터는 과제 탭 보기만 목록 표(cal_project_watch)도 있다(v21 조각, 2026-11-04 docs/PC-WATCH.md). 빈 표로 생긴다(옮길 데이터 없음).
//  모양(열 수, FK 수, 기본 키 열 수, FK 대상과 규칙)은 정본 schema-calendar.sql 의 정의에서 같은 함수 defShape 로 센다.
const WT_TABLE = 'cal_project_watch';
const WT_DEFS = (() => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${WT_TABLE} (`);
  assert.ok(i >= 0, `정본에 ${WT_TABLE} 가 없다`);
  return { [WT_TABLE]: defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i)))) };
})();
//  25 부터는 알림 종 표 둘(cal_notice, cal_notice_recv)도 있다(v25 조각, 2026-12-04 docs/NOTIFY-BELL.md). 빈 표로 생긴다(옮길 데이터 없음).
//  모양(열 수, FK 수, 기본 키 열 수, FK 대상과 규칙)은 정본 schema-calendar.sql 의 정의에서 같은 함수 defShape 로 센다.
const NT_TABLES = ['cal_notice', 'cal_notice_recv'];
const NT_DEFS = Object.fromEntries(NT_TABLES.map((t) => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${t} (`);
  assert.ok(i >= 0, `정본에 ${t} 가 없다`);
  return [t, defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i))))];
}));
const NT_ROWS = () => Object.fromEntries(NT_TABLES.map((t) => [t, []]));
//  27 부터는 휴가 계산기 표 셋(cal_leave_kind, cal_leave_year, cal_leave_day)도 있다(v27 조각, 2026-12-10 docs/LEAVE-CALC.md).
//  종류 표에는 연차와 반차 두 줄이 들어가고, 나머지 둘은 빈 표로 생긴다(옮길 데이터 없음).
//  모양(열 수, FK 수, 기본 키 열 수, FK 대상과 규칙)은 정본 schema-calendar.sql 의 정의에서 같은 함수 defShape 로 센다.
const LV_TABLES = ['cal_leave_kind', 'cal_leave_year', 'cal_leave_day'];
const LV_DEFS = Object.fromEntries(LV_TABLES.map((t) => {
  const i = CANON_CAL.indexOf(`CREATE TABLE ${t} (`);
  assert.ok(i >= 0, `정본에 ${t} 가 없다`);
  return [t, defShape(CANON_CAL.slice(i, CANON_CAL.indexOf(';', CANON_CAL.indexOf(') ENGINE=', i))))];
}));
const LV_ROWS = () => ({ ...Object.fromEntries(LV_TABLES.map((t) => [t, []])), cal_leave_kind: [{ kind_code: 1, name: '연차' }, { kind_code: 2, name: '반차' }] });
const T = {
  old: () => ({ cal_room: CAL_ROOMS, ...VCS_ROWS17() }),
  shared: () => ({ room_code: ROOM_CODES.map(([name, sort_order]) => ({ name, sort_order })) }),
  pc: () => Object.fromEntries(PC_TABLES.map((n) => [n, []])),
  si: () => ({ [SI_TABLE]: [] }),
};
const S = {
  legacy13: () => ({ meta: { schema_version: '13' }, tables: { ...T.old(), project: PROJ_ROWS18(), cal_report_weekly: WEEKLY_ROWS19() } }),
  at: (n, upd = '0', app = ['0.22.0', 'TaskCalendarWidget-Setup-v0.22.0.exe', 'cd'.repeat(32)]) => ({
    meta: {
      db_structure_version: String(n), db_updating: upd,
      app_latest_version: app[0], app_installer_file: app[1], app_installer_sha256: app[2],
    },
    tables: {
      ...(Number(n) >= 17 ? { ...T.shared(), ...T.pc(), ...T.si() } : Number(n) >= 16 ? { ...T.shared(), ...T.pc() } : Number(n) >= 15 ? T.shared() : T.old()),
      ...(Number(n) >= 18 ? VCS_ROWS18() : VCS_ROWS17()),
      project: Number(n) >= 19 ? PROJ_ROWS19() : PROJ_ROWS18(),
      cal_report_weekly: Number(n) >= 20 ? [] : WEEKLY_ROWS19(),
      ...(Number(n) >= 20 ? { [WH_TABLE]: [], [PX_TABLE]: [] } : {}),
      ...(Number(n) >= 21 ? { [WT_TABLE]: [] } : {}),
      ...(Number(n) >= 23 ? { [EM_TABLE]: [] } : {}),
      ...(Number(n) >= 25 ? NT_ROWS() : {}),
      ...(Number(n) >= 27 ? LV_ROWS() : {}),
    },
    defs: Number(n) >= 20 ? { ...(Number(n) >= 23 ? PC_DEFS : PC_DEFS22), ...PX_DEFS, ...SI_DEFS, ...(Number(n) >= 22 ? WH_DEFS : WH_DEFS20), ...(Number(n) >= 21 ? WT_DEFS : {}), ...(Number(n) >= 23 ? EM_DEFS : {}), ...(Number(n) >= 25 ? NT_DEFS : {}), ...(Number(n) >= 27 ? LV_DEFS : {}) }
      : Number(n) >= 17 ? { ...PC_DEFS16, ...SI_DEFS } : Number(n) >= 16 ? PC_DEFS16 : {},
    project: Number(n) >= 26 ? PROJECT_V26() : Number(n) >= 19 ? PROJECT_V19() : Number(n) >= 17 ? PROJECT_V17() : PROJECT_V16(),
    vcs: Number(n) >= 18 ? VCS_V18() : VCS_V17(),
    codes: Number(n) >= 19 ? CODES_V19() : CODES_V18(),
    weekly: Number(n) >= 24 ? WEEKLY_V24() : Number(n) >= 20 ? WEEKLY_V20() : WEEKLY_V19(),
    rh: Number(n) >= 22 ? RH_V22() : RH_V21(),
  }),
};
const open = (init, opts = {}) => new FakeDb(init.meta, { tables: init.tables || {}, defs: init.defs || {}, project: init.project || PROJECT_V16(), vcs: init.vcs || VCS_V17(), codes: init.codes || CODES_V18(), weekly: init.weekly || WEEKLY_V19(), rh: init.rh || RH_V21(), ...opts });
const stateOf = (init) => open(init).state();
const finalMeta = (n) => ({ db_structure_version: String(n), db_updating: '0', app_latest_version: VER, app_installer_file: FILE, app_installer_sha256: SHA });
//  끝 상태(meta 와 표): 공용 회의실 목록 하나, cal_room 없음, 과제 캘린더 표 둘과 그림 표(정본과 같은 모양), project 에 개발 시작일 칸과 CHECK,
//  일반 일정과 예외일만(커밋 기록, cal_entry_commit, 지울 칸과 CHECK 없음, cal_user_pref 표 설명은 18),
//  과제에 순서 칸과 처음 순서(보이는 과제만), 코드표 표 설명은 19, 주간보고에 회의내용 칸(있던 행은 NULL), 주간 과제투입시간 표(빈 표, 정본 모양)
const FINAL_DB = new FakeDb({}, { tables: { ...T.shared(), ...T.pc(), ...T.si(), ...VCS_ROWS18(), project: PROJ_ROWS19(), cal_report_weekly: [], [WH_TABLE]: [], [PX_TABLE]: [], [WT_TABLE]: [], [EM_TABLE]: [], ...NT_ROWS(), ...LV_ROWS() }, defs: { ...PC_DEFS, ...PX_DEFS, ...SI_DEFS, ...WH_DEFS, ...WT_DEFS, ...EM_DEFS, ...NT_DEFS, ...LV_DEFS }, project: PROJECT_V26(), vcs: VCS_V18(), codes: CODES_V19(), weekly: WEEKLY_V24(), rh: RH_V22() }).state();
const FINAL_TABLES = FINAL_DB['#tables'];
const finalState = (n, extra = {}) => ({ ...finalMeta(n), ...extra, '#tables': FINAL_TABLES, '#project': FINAL_DB['#project'], '#vcs': FINAL_DB['#vcs'], '#codes': FINAL_DB['#codes'], '#weekly': FINAL_DB['#weekly'], '#rh': FINAL_DB['#rh'] });
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const same = (a, b) => JSON.stringify(sortObj(a)) === JSON.stringify(sortObj(b));

// 앱(다른 연결)에 보인 상태(meta 와 회의실 표) 가운데 갱신 중이 아닌 것은 처음 아니면 끝이어야 한다(반쯤 바뀐 DB 를 쓰는 앱이 없다).
function assertNoHalfOpen(db, initial, final, label) {
  for (const v of db.visible) {
    if (v.db_updating === '1') continue;
    assert.ok(same(v, initial) || (final && same(v, final)), `${label}: 갱신 중이 아닌데 처음도 끝도 아닌 상태가 앱에 보였다: ${JSON.stringify(v)}`);
  }
}

//  v18 의 지우기 단계(검증이 잡아야 하는 것): 조건 앞부분 글자. 하나씩 IF(0 AND …) 로 꺼서 ③j3 과 변이에 쓴다.
const V18_STEPS = [
  ['cal_entry_commit', "SET @s := IF(@go AND @m_tbl = 1, 'DROP TABLE cal_entry_commit'"],
  ['cal_entry.source', "SET @s := IF(@go AND @m_col = 1, 'ALTER TABLE cal_entry DROP COLUMN source"],
  ['cal_category.uses_repo', "SET @s := IF(@go AND @m_col = 1, 'ALTER TABLE cal_category DROP COLUMN uses_repo"],
  ['cal_user_pref.git_author', "SET @s := IF(@go AND @m_col = 1, 'ALTER TABLE cal_user_pref DROP COLUMN git_author"],
  ['cal_user_pref.svn_author', "SET @s := IF(@go AND @m_col = 1, 'ALTER TABLE cal_user_pref DROP COLUMN svn_author"],
  ['cal_user_pref.git_commit_body', "SET @s := IF(@go AND @m_col = 1, 'ALTER TABLE cal_user_pref DROP COLUMN git_commit_body"],
];

const checks = {
  // ══ ① 사슬 검사 ════════════════════════════════════════════════════
  chainOk(script = GEN) {
    const r = gen(FRAG_DIR, APP, { checkOnly: true, script });
    assert.strictEqual(r.code, 0, `실제 조각 사슬 확인이 실패한다(exit ${r.code}): ${r.log}`);
    const end = gen(FRAG_DIR, APP + 1, { checkOnly: true, script });
    assert.strictEqual(end.code, 5, `사슬의 끝이 앱 구조 번호와 달라도 실패하지 않는다(exit ${end.code})`);
    assert.ok(/\[CHAIN_END\]/.test(end.log), '사슬 끝 불일치의 꼬리표가 CHAIN_END 가 아니다');
  },
  chainBroken() {
    const gap = gen(fragDir({ 'v14-version-gate.sql': null, 'v16-test.sql': fakeFrag(15, 16) }), 16, { checkOnly: true });
    assert.strictEqual(gap.code, 4, `빈틈(15 출발 조각 없음)을 잡지 못한다(exit ${gap.code})`);
    assert.ok(/\[CHAIN_GAP\]/.test(gap.log), '빈틈의 꼬리표가 CHAIN_GAP 이 아니다');
    const dup = gen(fragDir({ 'v14-version-gate.sql': null, 'v14-other.sql': fakeFrag(13, 14, { marker: 'x_dup' }) }), 14, { checkOnly: true });
    assert.strictEqual(dup.code, 4, `같은 번호에서 출발하는 조각 둘을 잡지 못한다(exit ${dup.code})`);
    const none = gen(fragDir({}), APP, { checkOnly: true });
    assert.strictEqual(none.code, 5, `조각이 없는데 실패하지 않는다(exit ${none.code})`);
  },
  fragmentRules() {
    const real = readText(join(FRAG_DIR, 'v14-version-gate.sql'));
    const cases = [
      ['머리 없음', real.replace(/^-- @migration from=13 to=14\n/, ''), 'BAD_HEADER'],
      ['두 칸', real.replace('-- @migration from=13 to=14', '-- @migration from=13 to=15'), 'BAD_STEP'],
      ['구조 번호 올리기 없음', real.replace("UPDATE cal_schema_meta SET v = '14', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '13';", ''), 'NO_BUMP'],
      ['db_updating 쓰기', real + "UPDATE cal_schema_meta SET v = '0', updated_at = UTC_TIMESTAMP(3) WHERE k = 'db_updating';\n", 'WRITES_UPDATING'],
      ['저장 프로그램', real + 'DROP PROCEDURE IF EXISTS p;\n', 'STORED_PROGRAM'],
      ['감싸개 변수', real + 'SET @r_n := 0;\n', 'USES_R_VAR'],
    ];
    for (const [label, body, tag] of cases) {
      assert.notStrictEqual(body, real, `변이 준비 실패: ${label}`);
      const r = gen(fragDir({ 'v14-version-gate.sql': body }), 14, { checkOnly: true });
      assert.strictEqual(r.code, 3, `${label}: 조각 규칙 위반을 잡지 못한다(exit ${r.code})`);
      assert.ok(r.log.includes(`[${tag}]`), `${label}: 꼬리표가 ${tag} 가 아니다: ${r.log}`);
    }
  },
  exitCodes(src) {
    const table = exitCodesInTable(exitCodeTable(src, false));
    const code = maskPs(src);
    const used = new Set([...code.matchAll(/Stop-Gen '[A-Z_]+' "[^"\n]*" (\d+)/g)].map((m) => Number(m[1])));
    for (const m of code.matchAll(/\bexit (\d+)\b/g)) used.add(Number(m[1]));
    assert.deepStrictEqual([...used].sort((a, b) => a - b), table, '종료코드 표와 실제로 내는 코드가 다르다');
  },

  // ══ ② 모양 ═════════════════════════════════════════════════════════
  shape(sql, { app = APP, first = 13, fragments = REAL_FRAGS } = {}) {
    const stmts = splitStatements(sql);
    assert.strictEqual(stmts[0], 'SET SESSION lock_wait_timeout = 10', '맨 위 문장이 SET SESSION lock_wait_timeout = 10 이 아니다(DB-RELEASE-OPS §5.1)');
    assert.strictEqual(stmts[stmts.length - 1], 'SELECT k, v, updated_at FROM cal_schema_meta ORDER BY k', '마지막 문장이 결과 표가 아니다');
    const code = stmts.join(';\n') + ';';
    assert.ok(!/\b(SUPER|GRANT|REVOKE|CREATE\s+USER|SET\s+GLOBAL|PROCEDURE|FUNCTION|TRIGGER|DEFINER|DELIMITER)\b/i.test(code), '쓰지 않기로 한 문장(저장 프로그램, 권한, 전역 설정)이 있다');
    //  멈춤: 모든 @g 는 PREPARE 로 실행되고 실패 쪽은 '없는 표 SELECT'(이름 64자 이내)
    const gs = stmts.map((s, i) => [s, i]).filter(([s]) => /^SET @g := IF\(/.test(s));
    assert.ok(gs.length >= 6, `멈춤 확인이 ${gs.length}개뿐이다`);
    for (const [s, i] of gs) {
      assert.strictEqual(stmts[i + 1], 'PREPARE _g FROM @g', `PREPARE 로 실행되지 않는 멈춤 확인이 있다: ${s.slice(0, 60)}`);
      const m = /'SELECT 1 FROM `(중단: [^`]+)`'\)$/.exec(s);
      assert.ok(m, `멈춤 확인의 실패 쪽이 '없는 표 SELECT' 가 아니다: ${s.slice(0, 80)}`);
      assert.ok([...m[1]].length <= 64, `중단 문장이 64자를 넘는다: ${m[1]}`);
    }
    const at = (re, label) => { const i = stmts.findIndex((s) => re.test(s)); assert.ok(i >= 0, `${label} 을 찾지 못했다`); return i; };
    const iTbl = at(/^SET @g := IF\(@r_tbl = 1,/, '표 확인');
    const iHigh = at(new RegExp(`^SET @g := IF\\(@r_n <= ${app},`), `앱(${app})보다 새 DB 멈춤`);
    const iLow = at(new RegExp(`^SET @g := IF\\(@r_n >= ${first},`), `사슬 출발(${first})보다 낮은 DB 멈춤`);
    const iUpd = at(/^SET @g := IF\(@r_upd <=> '0' OR @r_upd <=> '1'/, 'db_updating 값 확인');
    const iNeed = at(new RegExp(`^SET @r_need := \\(@r_n < ${app}\\)$`), '닫을지 판단(@r_need)');
    const iClose = at(/VALUES \(''db_updating'', ''1''/, '닫기');
    assert.ok(/^SET @s := IF\(@r_need,/.test(stmts[iClose]), '닫기가 구조 번호가 낮을 때(@r_need)만 실행되지 않는다');
    assert.strictEqual(stmts.filter((s) => /''db_updating'', ''1''|SET v = '1'[^;]*db_updating/.test(s)).length, 1, 'db_updating = 1 을 쓰는 자리가 닫기 하나가 아니다');
    assert.ok(Math.max(iTbl, iHigh, iLow, iUpd) < iNeed && iNeed < iClose, '확인이 닫기보다 먼저가 아니다');
    //  조각: 닫기 뒤, 이름이 아니라 구조 번호 순서
    const marks = fragments.map((f) => { const i = sql.indexOf(`-- ---------- 조각 ${f} (`); assert.ok(i >= 0, `조각 ${f} 가 들어 있지 않다`); return i; });
    for (let k = 1; k < marks.length; k++) assert.ok(marks[k - 1] < marks[k], `조각 순서가 구조 번호 순서가 아니다: ${fragments.join(', ')}`);
    assert.ok(sql.indexOf("VALUES (''db_updating'', ''1''") < marks[0], '닫기가 첫 조각보다 먼저가 아니다');
    //  끝 확인, 그다음 마지막 한 트랜잭션
    const iEnd = at(/^SET @g := IF\(@r_cur <=> '\d+' AND @r_nold = 0 AND @r_keys = 5/, '끝 확인');
    assert.ok(new RegExp(`^SET @g := IF\\(@r_cur <=> '${app}' `).test(stmts[iEnd]), `끝 확인이 구조 번호 ${app} 를 요구하지 않는다`);
    assert.ok(sql.indexOf(`-- ---------- 조각 ${fragments[fragments.length - 1]} 끝`) < sql.indexOf("'SELECT 1 FROM `중단: 끝 확인 실패"), '끝 확인이 마지막 조각보다 먼저다');
    const tStarts = stmts.map((s, i) => (s === 'START TRANSACTION' ? i : -1)).filter((i) => i >= 0);
    const iT = tStarts[tStarts.length - 1], iC = stmts.lastIndexOf('COMMIT');
    assert.ok(iT > iEnd && iC === stmts.length - 2, '열기 트랜잭션이 끝 확인 뒤, 결과 표 바로 앞이 아니다');
    const tx = stmts.slice(iT + 1, iC);
    const want = [['app_latest_version', VER], ['app_installer_file', FILE], ['app_installer_sha256', SHA], ['db_updating', '0']];
    assert.strictEqual(tx.length, 4, `열기 트랜잭션의 문장이 넷이 아니다: ${tx.join(' | ')}`);
    want.forEach(([k, v], j) => assert.strictEqual(tx[j],
      `UPDATE cal_schema_meta SET v = '${v}', updated_at = UTC_TIMESTAMP(3) WHERE k = '${k}' AND v <> '${v}'`, `열기 트랜잭션의 ${j + 1}번째가 ${k} = ${v} 가 아니다`));
    for (const [k, v] of want.slice(0, 3)) assert.ok(!stmts.slice(0, iT).some((s) => s.includes(`'${v}'`)), `${k} 값이 열기 트랜잭션 밖에서 쓰인다`);
    //  머리말: 운영자 절차
    for (const w of ['latest.json', 'Data Export', '-- Dump completed', 'Ctrl+Shift+Enter', `release-v${VER}.sql`, SHA, FILE])
      assert.ok(sql.slice(0, sql.indexOf('SET SESSION')).includes(w), `머리말에 ${w} 가 없다`);
  },

  // ══ ③ 상태 전이 ════════════════════════════════════════════════════
  //  출발 상태 init 은 { meta, tables }. 결과는 meta 와 회의실 표(state)를 함께 본다.
  fresh13(sql) {
    const init = S.legacy13();
    const db = open(init);
    const r = db.run(sql);
    assert.ok(r.ok, `13 에서 처음 돌리면 끝나야 한다: ${JSON.stringify(r)}`);
    assert.ok(same(db.meta(), finalMeta(APP)), `13 에서 돌린 결과가 키 다섯 개(구조 ${APP}, 갱신 중 0, 새 배포 정보)가 아니다: ${JSON.stringify(db.meta())}`);
    assert.ok(same(db.state(), finalState(APP)), `13 에서 돌린 결과의 회의실 표가 공용 목록 하나(cal_room 없음)가 아니다: ${db.state()['#tables']}`);
    assert.ok(/VERSION-GATE/.test(db.comment), '표 설명을 바꾸지 않았다');
    assert.deepStrictEqual(db.writes[0], { k: 'db_updating', v: '1', was: null }, '첫 쓰기가 닫기(db_updating 1 만들기)가 아니다');
    assert.deepStrictEqual(db.writes[db.writes.length - 1].k, 'db_updating', '마지막 쓰기가 열기(db_updating 0)가 아니다');
    //  조각은 구조 번호 순서로 돈다: 14 의 키 바꾸기, 15 의 회의실 옮기기, 16 의 과제 캘린더 표 만들기(FK 순서), 17 의 칸, CHECK, 그림 표
    const iKeys = db.writes.findIndex((w) => w.k === 'app_latest_version'), iRoom = db.writes.findIndex((w) => w.k === 'table:room_code');
    const iPc = PC_TABLES.map((t) => db.writes.findIndex((w) => w.k === `table:${t}`));
    assert.ok(iKeys > 0 && iRoom > iKeys, `조각 순서가 구조 번호 순서가 아니다(v14 키 ${iKeys}, v15 회의실 ${iRoom})`);
    assert.ok(iPc[0] > iRoom && iPc.every((x, k) => k === 0 || x > iPc[k - 1]), `v16 표 만들기가 v15 뒤에 FK 순서(event, change)로 돌지 않는다: ${iPc}`);
    const iMr = ['col:project.dev_start_date', 'check:chk_project_dev_dates', `table:${SI_TABLE}`].map((k) => db.writes.findIndex((w) => w.k === k));
    assert.ok(iMr[0] > iPc[iPc.length - 1] && iMr[1] > iMr[0] && iMr[2] > iMr[1], `v17(칸, CHECK, 그림 표)이 v16 뒤에 차례로 돌지 않는다: ${iMr}`);
    //  v18: 커밋 기록 지우기, 커밋 목록 표 지우기, CHECK 다음 칸(source), 마지막 칸(git_commit_body) 순서이고 v17 뒤다
    const iGit = ['table:cal_entry', 'table:cal_entry_commit', 'check:chk_cal_entry_git', 'col:cal_entry.source', 'col:cal_user_pref.git_commit_body']
      .map((k) => db.writes.findIndex((w) => w.k === k));
    assert.ok(iGit[0] > iMr[2] && iGit.every((x, k) => k === 0 || x > iGit[k - 1]), `v18(지우기, 표, CHECK, 칸)이 v17 뒤에 차례로 돌지 않는다: ${iGit}`);
    //  v19: 순서 칸, 코드표 표 설명 둘, 처음 순서 채우기 순서이고 v18 뒤다
    const iOrd = ['col:project.sort_no', 'comment:section_code', 'comment:status_code', 'table:project'].map((k) => db.writes.findIndex((w) => w.k === k));
    assert.ok(iOrd[0] > iGit[iGit.length - 1] && iOrd.every((x, k) => k === 0 || x > iOrd[k - 1]), `v19(칸, 표 설명, 순서 채우기)가 v18 뒤에 차례로 돌지 않는다: ${iOrd}`);
    //  v20: 회의내용 칸, 주간 과제투입시간 표 순서이고 v19 뒤다
    const iMeet = db.writes.findIndex((w) => w.k === 'col:cal_report_weekly.meeting');
    const iWh = db.writes.findIndex((w) => w.k === `table:${WH_TABLE}`);
    const iRc = db.writes.findIndex((w) => w.k === 'col:cal_project_event.recur_freq'), iPx = db.writes.findIndex((w) => w.k === `table:${PX_TABLE}`);
    assert.ok(iMeet > iOrd[iOrd.length - 1] && iWh > iMeet && iRc > iWh && iPx > iRc, `v20(회의내용 칸, 주간 시간 표, 반복 칸, 예외일 표)이 v19 뒤에 차례로 돌지 않는다: ${iMeet}, ${iWh}, ${iRc}, ${iPx}`);
    assertNoHalfOpen(db, stateOf(init), finalState(APP), '13 에서 처음');
    //  성공 뒤 다시 돌리면 바뀌는 것이 없다
    const n = db.writes.length, before = db.stamps(), shape = db.state();
    assert.ok(db.run(sql).ok, '성공 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `성공 뒤 다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.deepStrictEqual(db.stamps(), before, '성공 뒤 다시 돌렸는데 updated_at 이 바뀌었다');
    assert.ok(same(db.state(), shape), '성공 뒤 다시 돌렸는데 회의실 표가 바뀌었다');
  },
  // 한 칸 앞(APP-1, 과제 캘린더 표까지 있고 월간보고 칸과 그림 표가 없는 16)에서 올리는 보통의 구조 배포
  fromPrev(sql) {
    const init = S.at(APP - 1);
    const db = open(init);
    const r = db.run(sql);
    assert.ok(r.ok, `${APP - 1} 에서 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.ok(same(db.state(), finalState(APP)), `${APP - 1} 에서 올린 결과가 다르다: ${JSON.stringify(db.state())}`);
    assert.deepStrictEqual(db.writes[0], { k: 'db_updating', v: '1', was: '0' }, '첫 쓰기가 닫기가 아니다');
    assert.ok(!db.writes.some((w) => w.k === 'schema_version'), `${APP - 1} 에서 올리는데 v14 조각이 옛 키를 건드렸다`);
    assert.strictEqual(db.comment, '', `${APP - 1} 에서 올리는데 v14 조각이 표 설명을 바꿨다(건너뛰지 않았다)`);
    assertNoHalfOpen(db, stateOf(init), finalState(APP), `${APP - 1} 에서`);
  },
  // 건너뛴 배포: 14(cal_room 이 있다)에서 v15, v16, v17 을 몰아 올린다. v14 조각은 건너뛴다.
  from14(sql) {
    const init = S.at(14);
    const db = open(init);
    const r = db.run(sql);
    assert.ok(r.ok, `14 에서 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.ok(same(db.state(), finalState(APP)), `14 에서 올린 결과가 다르다: ${JSON.stringify(db.state())}`);
    assert.strictEqual(db.comment, '', '14 에서 올리는데 v14 조각이 표 설명을 바꿨다(건너뛰지 않았다)');
    assert.ok(db.writes.findIndex((w) => w.k === 'table:cal_room') < db.writes.findIndex((w) => w.k === 'table:cal_project_event'),
      '14 에서 올리는데 v15(cal_room 지우기)가 v16 보다 먼저 돌지 않는다');
    assertNoHalfOpen(db, stateOf(init), finalState(APP), '14 에서');
  },
  // v16 검증: 같은 이름의 다른 모양 표가 이미 있으면(IF NOT EXISTS 가 그대로 둔다) 닫힌 채 멈추고 구조 번호를 올리지 않는다
  pcVerify(sql) {
    const mk = () => { const x = S.at(15); x.tables.cal_project_event = []; x.defs = { cal_project_event: { cols: 5, fks: 0 } }; return x; };
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /v16 조각 검증 실패/.test(r.stop || ''), `과제 캘린더 표 모양이 다른데 v16 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', 'v16 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다');
    assert.strictEqual(db.meta().db_structure_version, '15', 'v16 검증에서 멈췄는데 구조 번호가 올라갔다');
    assert.ok(!db.hasTable(SI_TABLE), 'v16 검증에서 멈췄는데 v17 이 돌았다');
    assertNoHalfOpen(db, stateOf(mk()), null, 'v16 검증 멈춤');
  },
  // v17 검증: 같은 이름의 다른 모양(그림 표의 열 수, 또는 dev_start_date 의 형과 자리)이 이미 있으면 닫힌 채 멈추고 구조 번호를 올리지 않는다
  mrVerify(sql) {
    const cases = [
      ['그림 표 모양이 다름', () => { const x = S.at(16); x.tables[SI_TABLE] = []; x.defs = { ...x.defs, [SI_TABLE]: { cols: 4, fks: 0 } }; return x; }],
      ['개발 시작일 형이 다름', () => { const x = S.at(16); x.project.cols.splice(x.project.cols.indexOf('end_date:date?') + 1, 0, 'dev_start_date:varchar'); return x; }],
      ['개발 시작일 자리가 다름', () => { const x = S.at(16); x.project.cols.push('dev_start_date:date?'); return x; }],
    ];
    for (const [label, mk] of cases) {
      const db = open(mk());
      const r = db.run(sql);
      assert.ok(!r.ok && /v17 조각 검증 실패/.test(r.stop || ''), `${label}: v17 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
      assert.strictEqual(db.meta().db_updating, '1', `${label}: v17 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
      assert.strictEqual(db.meta().db_structure_version, '16', `${label}: v17 검증에서 멈췄는데 구조 번호가 올라갔다`);
      assertNoHalfOpen(db, stateOf(mk()), null, `v17 검증 멈춤(${label})`);
    }
  },
  appOnly(sql) {
    const init = S.at(APP);
    const db = open(init);
    const r = db.run(sql);
    assert.ok(r.ok, `앱만 바뀐 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.ok(same(db.meta(), finalMeta(APP)), `앱만 바뀐 배포 결과가 다르다: ${JSON.stringify(db.meta())}`);
    assert.ok(!db.writes.some((w) => w.k === 'db_updating'), '앱만 바뀐 배포가 닫는다(db_updating 을 쓴다)');
    assert.deepStrictEqual(db.writes.map((w) => w.k), ['app_latest_version', 'app_installer_file', 'app_installer_sha256'], '앱만 바뀐 배포가 app_ 세 키 말고 다른 것을 바꾼다');
    assert.strictEqual(db.comment, '', '앱만 바뀐 배포가 조각을 실행했다(표 설명을 바꿨다)');
    assert.ok(same(db.state(), finalState(APP)), '앱만 바뀐 배포가 회의실 표를 바꿨다');
    assertNoHalfOpen(db, stateOf(init), finalState(APP), '앱만 바뀐 배포');
  },
  finishStuck(sql) {
    const db = open(S.at(APP, '1'));
    const r = db.run(sql);
    assert.ok(r.ok, `구조 ${APP} 에 갱신 중 1 로 멈춘 DB 를 마무리하지 못한다: ${JSON.stringify(r)}`);
    assert.ok(same(db.state(), finalState(APP)), `마무리 결과가 다르다: ${JSON.stringify(db.state())}`);
  },
  refuses(sql) {
    const at = S.at(APP);
    const cases = [
      ['앱보다 새 DB', S.at(APP + 1), /보다 높다/],
      ['사슬보다 낮은 DB(옛 키 12)', { meta: { schema_version: '12' }, tables: T.old() }, /보다 낮다/],
      ['옛 키가 13 이 아님', { meta: { schema_version: String(APP) }, tables: T.old() }, /옛 키 schema_version 이 13 이 아니다/],
      ['숫자 아님', S.at('abc'), /읽을 수 없다/],
      ['두 키가 다름', { ...at, meta: { ...at.meta, schema_version: '13' } }, /읽을 수 없다/],
      ['구조 번호 없음', { meta: { db_updating: '0' } }, /읽을 수 없다/],
      ['db_updating 이상한 값', S.at(APP, '2'), /0 도 1 도 아니다/],
      ['구조는 있는데 db_updating 없음', { meta: { db_structure_version: String(APP) }, tables: T.shared() }, /0 도 1 도 아니다/],
      ['app_ 키 빠짐', { meta: { db_structure_version: String(APP), db_updating: '0' }, tables: { ...T.shared(), ...LV_ROWS() }, defs: LV_DEFS }, /끝 확인 실패/],   // 휴가 표 셋이 없으면 v27 의 건너뛰기 확인에서 먼저 멈춘다(③w5)
    ];
    for (const [label, init, re] of cases) {
      const db = open(init);
      const r = db.run(sql);
      assert.ok(!r.ok && re.test(r.stop || ''), `${label}: 기대한 이유로 멈추지 않았다: ${JSON.stringify(r)}`);
      assert.strictEqual(db.writes.length, 0, `${label}: 멈췄는데 바꾼 것이 있다`);
    }
    const noTable = new FakeDb({}, { tableExists: false });
    assert.ok(/표가 없다/.test(noTable.run(sql).stop || ''), 'cal_schema_meta 가 없는 DB 에서 표 확인으로 멈추지 않는다');
  },
  // v15 검증: 공용 목록에 모르는 이름이 이미 있으면(줄 수가 고유 이름 수와 다름) 닫힌 채 멈추고 cal_room 을 지우지 않는다
  roomVerify(sql) {
    const mk = () => { const x = S.at(14); x.tables.room_code = [{ name: '모르는 방', sort_order: 10 }]; return x; };
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /회의실 이름 수가 맞지 않는다/.test(r.stop || ''), `room_code 에 모르는 이름이 있는데 v15 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', 'v15 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다');
    assert.strictEqual(db.meta().db_structure_version, '14', 'v15 검증에서 멈췄는데 구조 번호가 올라갔다');
    assert.ok(!db.hasTable('cal_project_event'), 'v15 검증에서 멈췄는데 v16 이 돌았다');
    assert.ok(db.hasTable('cal_room'), 'v15 검증에서 멈췄는데 cal_room 을 지웠다');
    assertNoHalfOpen(db, stateOf(mk()), null, 'v15 검증 멈춤');
  },
  // 바꾸는 문장마다 실패를 넣는다. 멈춘 동안 앱에 반쯤 바뀐 상태가 보이지 않고, 같은 파일을 다시 돌리면 끝난다.
  faults(sql, init, app, label) {
    const clean = open(init());
    assert.ok(clean.run(sql).ok, `${label}: 실패 없이 돌린 것이 끝나지 않는다`);
    const N = clean.mutations;
    assert.ok(N >= 3, `${label}: 바꾸는 문장이 ${N}개뿐이다(흉내 실행이 빗나갔다)`);
    for (let k = 1; k <= N; k++) {
      const db = open(init());
      const r = db.run(sql, { failAt: k });
      assert.strictEqual(r.fault, k, `${label}: ${k}번째 바꾸는 문장에 넣은 실패로 멈추지 않았다: ${JSON.stringify(r)}`);
      assertNoHalfOpen(db, stateOf(init()), null, `${label}, ${k}번째에서 실패`);
      const again = db.run(sql);
      assert.ok(again.ok, `${label}: ${k}번째에서 실패한 뒤 같은 파일을 다시 돌려도 끝나지 않는다: ${JSON.stringify(again)}`);
      assert.ok(same(db.state(), clean.state()), `${label}: ${k}번째 실패 뒤 다시 돌린 결과가 실패 없이 돌린 것과 다르다: ${JSON.stringify(db.state())}`);
      assert.strictEqual(db.comment, clean.comment, `${label}: ${k}번째 실패 뒤 다시 돌린 표 설명이 다르다`);
    }
  },
  // 실제 사슬 뒤에 시험용 조각(APP 에서 NEXT)을 붙인 SQL: 13, 14, APP 어디서 출발해도 조각을 차례로 돌린다
  extended(sql) {
    const want = finalState(NEXT, { [NEXT_MARK]: 'on' });
    for (const [label, init] of [[`13 에서 ${NEXT}`, S.legacy13], [`14 에서 ${NEXT}`, () => S.at(14)], [`${APP} 에서 ${NEXT}`, () => S.at(APP)]]) {
      const db = open(init());
      const r = db.run(sql);
      assert.ok(r.ok, `건너뛴 배포(${label})가 끝나지 않는다: ${JSON.stringify(r)}`);
      assert.ok(same(db.state(), want), `건너뛴 배포(${label}) 결과가 다르다: ${JSON.stringify(db.state())}`);
      assertNoHalfOpen(db, stateOf(init()), want, `건너뛴 배포(${label})`);
    }
    const atNext = open(S.at(NEXT));
    assert.ok(atNext.run(sql).ok && !atNext.writes.some((w) => w.k === 'db_updating' || w.k === NEXT_MARK || w.k.startsWith('table:')),
      `이미 ${NEXT} 인 DB 에서 닫거나 조각을 실행했다`);
  },
  // v18 결과: 커밋 기록과 그 자식 행(커밋 목록)이 지워지고, 일반 일정과 그 예외일은 남고, 표와 칸과 CHECK 가 없어진다
  gitRemoved(sql) {
    const db = open(S.at(17));
    const r = db.run(sql);
    assert.ok(r.ok, `17 에서 18 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.ok(!db.hasTable('cal_entry_commit'), 'cal_entry_commit 이 남았다');
    assert.deepStrictEqual(db.tableShape().cal_entry, ['1:2', '2:5'], `커밋 기록만 지우고 일반 일정은 남겨야 한다(source 칸 없음): ${db.tableShape().cal_entry}`);
    assert.deepStrictEqual(db.tableShape().cal_entry_except, ['1:2:2026-10-07'], '일반 일정의 예외일이 사라졌다');
    assert.deepStrictEqual(db.vcs.cols, [], `지울 칸이 남았다: ${db.vcs.cols}`);
    assert.deepStrictEqual(db.vcs.checks, [], `지울 CHECK 가 남았다: ${db.vcs.checks}`);
    assert.strictEqual(db.vcs.prefComment, PREF_COMMENT_V18, 'cal_user_pref 표 설명이 18 이 아니다');
    assert.strictEqual(db.writes.find((w) => w.k === 'table:cal_entry')?.v, '-2', '커밋 기록 두 건을 지우지 않았다');
    //  다시 돌려도 바뀌는 것이 없다(조각은 건너뛰고 열기는 같은 값이라 0행)
    const n = db.writes.length, shape = db.state();
    assert.ok(db.run(sql).ok, '17 에서 올린 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  },
  // v18 검증: 어느 지우기든 빠지면(조각이 잘못 고쳐지면) 닫힌 채 멈추고 구조 번호를 올리지 않는다
  gitVerify(sql, label) {
    const db = open(S.at(17));
    const r = db.run(sql);
    assert.ok(!r.ok && /v18 조각 검증 실패/.test(r.stop || ''), `${label}: v18 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', `${label}: v18 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
    assert.strictEqual(db.meta().db_structure_version, '17', `${label}: v18 검증에서 멈췄는데 구조 번호가 올라갔다`);
    assertNoHalfOpen(db, stateOf(S.at(17)), null, `v18 검증 멈춤(${label})`);
  },
  // v18 남은 커밋 기록: 지우기의 WHERE(user_id > 0, Workbench 안전 갱신 모드용)가 못 지운 git 행이 있으면 칸을 지우기 전에 멈춘다
  gitLeft(sql) {
    const mk = () => { const x = S.at(17); x.tables.cal_entry.push({ user_id: 0, entry_no: 9, source: 'git' }); return x; };
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /커밋 기록이 남았다/.test(r.stop || ''), `user_id 0 의 커밋 기록이 남았는데 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', '커밋 기록이 남아 멈췄는데 닫힌 상태가 아니다');
    assert.ok(db.hasCol('cal_entry', 'source') && db.hasTable('cal_entry_commit'), '커밋 기록이 남았는데 칸이나 표를 지웠다');
    assertNoHalfOpen(db, stateOf(mk()), null, 'v18 커밋 기록 남음');
  },
  // v19 결과: 순서 칸이 status_id 뒤에 생기고, 코드표 표 설명이 19 가 되고, 보이는 과제에 구분마다 표시 이름 순 1 부터, 숨긴 과제는 NULL
  orderAdded(sql) {
    const db = open(S.at(18));
    const r = db.run(sql);
    assert.ok(r.ok, `18 에서 19 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    //  끝까지 올리므로 v26 의 표시 이름 칸(common_name 뒤)도 생긴다
    assert.deepStrictEqual(db.project, PROJECT_V26(), `project 모양이 정본(v19 의 status_id 뒤 sort_no, v26 의 common_name 뒤 ident_name)과 다르다: ${JSON.stringify(db.project)}`);
    assert.deepStrictEqual(db.codes, CODES_V19(), `코드표 표 설명이 19 가 아니다: ${JSON.stringify(db.codes)}`);
    const got = Object.fromEntries(db.tables.project.map((x) => [x.id, x.sort_no]));
    assert.deepStrictEqual(got, PROJ_SORT19, `처음 순서가 (구분마다 표시 이름 순 1 부터, 숨긴 과제 NULL) 이 아니다: ${JSON.stringify(got)}`);
    assert.strictEqual(db.writes.find((w) => w.k === 'table:project')?.v, 'sort_no+5', '보이는 과제 다섯에만 순서를 매기지 않았다');
    //  다시 돌려도 바뀌는 것이 없다(조각은 건너뛰고 열기는 같은 값이라 0행)
    const n = db.writes.length, shape = db.state();
    assert.ok(db.run(sql).ok, '18 에서 올린 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  },
  // v19 이어서 끝내기: 칸이 이미 있고 일부에 번호가 있으면(앞선 실행이 남긴 값) 그 번호는 두고, 빈 것만 그 구분의 최댓값 뒤에 붙인다
  orderKeeps(sql) {
    const init = S.at(18);
    init.project = PROJECT_V19();
    init.tables.project = PROJ_ROWS18().map((x) => ({ ...x, sort_no: x.id === 1 ? 7 : null }));
    const db = open(init);
    const r = db.run(sql);
    assert.ok(r.ok, `순서 칸이 이미 있는 18 에서 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    const got = Object.fromEntries(db.tables.project.map((x) => [x.id, x.sort_no]));
    assert.deepStrictEqual(got, { 1: 7, 2: 8, 3: null, 4: 2, 5: 1, 6: 1 }, `이미 있던 번호를 두고 빈 것만 그 구분의 최댓값 뒤에 붙이지 않았다: ${JSON.stringify(got)}`);
  },
  // v19 검증: 같은 이름의 다른 모양 칸이 있거나(형, 자리), 표 설명이나 순서 채우기가 빠지면 닫힌 채 멈추고 구조 번호를 올리지 않는다
  orderVerify(sql, label, mk = () => S.at(18)) {
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /v19 조각 검증 실패/.test(r.stop || ''), `${label}: v19 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', `${label}: v19 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
    assert.strictEqual(db.meta().db_structure_version, '18', `${label}: v19 검증에서 멈췄는데 구조 번호가 올라갔다`);
    assertNoHalfOpen(db, stateOf(mk()), null, `v19 검증 멈춤(${label})`);
  },
  // v20 결과: 회의내용 칸이 plan 뒤에 MEDIUMTEXT NULL 로 생기고, 옛 주간보고 행은 모두 지워진다(일간은 그대로)
  meetingAdded(sql) {
    const db = open(S.at(19));
    const r = db.run(sql);
    assert.ok(r.ok, `19 에서 20 으로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    //  끝까지 올리므로 v24 의 미처리사항 칸(meeting 뒤)도 생긴다
    assert.deepStrictEqual(db.weekly, WEEKLY_V24(), `cal_report_weekly 모양이 정본(v20, plan 뒤 meeting, v24 meeting 뒤 notendwork)과 다르다: ${JSON.stringify(db.weekly)}`);
    assert.deepStrictEqual(db.tables.cal_report_weekly, [], `옛 주간보고 행이 지워지지 않았다: ${JSON.stringify(db.tables.cal_report_weekly)}`);
    assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('col:') || w.k.startsWith('table:')).map((w) => w.k), ['col:cal_report_weekly.meeting', `table:${WH_TABLE}`, 'table:cal_report_weekly', 'col:cal_project_event.recur_freq', `table:${PX_TABLE}`, `table:${WT_TABLE}`, ...V23_WRITES, ...V24_WRITES, ...V25_WRITES, ...V26_WRITES, ...V27_WRITES],
      '19 에서 올리는데 회의내용 칸, 주간 시간 표, 옛 주간 기록 지우기, 반복 칸, 예외일 표, 보기만 목록 표(v21), 결과 칸과 참여자 표(v23), 미처리사항 칸(v24), 알림 표 둘(v25) 말고 다른 표나 칸을 바꿨다(앞 조각이 건너뛰지 않았다)');
    assert.ok(!/DELETE FROM cal_report_(daily|hours)\b/.test(V20_FRAG), 'v20 조각이 일간 기록을 지운다');
    assert.ok(!/DELETE FROM cal_report_daily\b/.test(sql), '배포 SQL 이 보낸 일간보고(cal_report_daily)를 지운다');
    //  다시 돌려도 바뀌는 것이 없다(조각은 건너뛰고 열기는 같은 값이라 0행)
    const n = db.writes.length, shape = db.state();
    assert.ok(db.run(sql).ok, '19 에서 올린 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  },
  // v20 검증: 같은 이름의 다른 모양 칸이 이미 있으면(형, NULL 허용, 자리) 닫힌 채 멈추고 구조 번호를 올리지 않는다
  meetingVerify(sql, label, mk) {
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /v20 조각 검증 실패/.test(r.stop || ''), `${label}: v20 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', `${label}: v20 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
    assert.strictEqual(db.meta().db_structure_version, '19', `${label}: v20 검증에서 멈췄는데 구조 번호가 올라갔다`);
    assertNoHalfOpen(db, stateOf(mk()), null, `v20 검증 멈춤(${label})`);
  },
  // v20 결과(결정 14): 주간 과제투입시간 표가 정본 모양(열, 기본 키, FK 대상과 CASCADE, CHECK)의 빈 표로 생기고, 다시 돌려도 그대로다
  weeklyHoursAdded(sql) {
    const db = open(S.at(19));
    assert.ok(!db.hasTable(WH_TABLE), '출발 상태(19)에 주간 시간 표가 이미 있다(판정 불가)');
    const r = db.run(sql);
    assert.ok(r.ok, `19 에서 20 으로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.ok(db.hasTable(WH_TABLE), '19 에서 20 으로 올렸는데 주간 과제투입시간 표가 없다');
    assert.deepStrictEqual(db.defs[WH_TABLE], WH_DEFS[WH_TABLE], `주간 시간 표 모양이 정본과 다르다: ${JSON.stringify(db.defs[WH_TABLE])}`);
    assert.deepStrictEqual(db.tables[WH_TABLE], [], '새 주간 시간 표에 행이 있다(옮길 데이터가 없어야 한다)');
    const n = db.writes.length, shape = db.state();
    assert.ok(db.run(sql).ok, '19 에서 올린 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  },
  // 이미 20 인 DB(2026-10-29 에 회의내용 칸만 받은 개발 PC DB): v20 은 건너뛰므로 주간 시간 표를 만들지 않는다.
  //   그 DB 는 일회용 SQL(dist/rehearsal/apply-v20b-dev.sql)로 표만 만든다. 이 시험은 그 일회용 SQL 이 왜 필요한지를 박아 둔다.
  //   2026-11-02 의 반복 칸과 예외일 표도 같다(그 DB 는 dist/rehearsal/apply-v20c-dev.sql).
  at20Skips(sql) {
    const init = S.at(20);
    delete init.tables[WH_TABLE];
    delete init.defs[WH_TABLE];
    delete init.tables[PX_TABLE];
    delete init.defs[PX_TABLE];
    init.defs.cal_project_event = PC_DEFS16.cal_project_event;
    const db = open(init);
    const r = db.run(sql);
    //  2026-11-06 구조 22: v22 는 주간 시간 표를 바꾸므로 그 표가 없는 DB 에서는 아무것도 바꾸기 전에 이유를 적고 멈춘다(닫힌 채, 구조 21).
    //    그런 DB 는 일회용 SQL 로 표를 먼저 만든 뒤 다시 돌린다. 운영 DB 는 19 에서 v20 이 표를 만들었으므로 해당하지 않는다.
    assert.ok(!r.ok && /v22 조각 - 일간이나 주간 보고 표가 없다/.test(r.stop || ''), `이미 20 인(주간 시간 표 없는) DB 에서 v22 의 표 확인으로 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_structure_version, '21', '주간 시간 표 없는 DB 가 v21 까지 오르지 않았거나 v22 가 번호를 올렸다');
    assert.strictEqual(db.meta().db_updating, '1', 'v22 표 확인에서 멈췄는데 닫힌 상태가 아니다');
    assert.ok(!db.writes.some((w) => w.k.startsWith('rh:')), 'v22 표 확인에서 멈췄는데 일간 줄 표나 지울 표를 바꿨다');
    assert.ok(!db.hasTable(WH_TABLE), '이미 20 인 DB 에서 v20 이 건너뛰지 않고 주간 시간 표를 만들었다');
    assert.ok(!db.hasTable(PX_TABLE), '이미 20 인 DB 에서 v20 이 건너뛰지 않고 예외일 표를 만들었다');
    assert.strictEqual(db.defs.cal_project_event.cols, PC_DEFS16.cal_project_event.cols, '이미 20 인 DB 에서 v20 이 건너뛰지 않고 반복 칸을 더했다');
    //  이 DB 는 21 로는 올라간다(v21 조각이 돈다). 그래서 닫고 보기만 목록 표(v21)를 만들지만, 그 밖의 표나 칸은 바꾸지 않는다.
    assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k), [`table:${WT_TABLE}`], '이미 20 인 DB 에서 v21 의 보기만 목록 표 말고 다른 표, 칸을 바꿨다(v20 이 건너뛰지 않았다)');
  },
  // v21 결과(과제 탭 다른 과제 보기, docs/PC-WATCH.md): 보기만 목록 표가 정본 모양(열 3, 기본 키 2, FK 둘: app_user RESTRICT, project CASCADE)의 빈 표로 생기고,
  //   구조 번호가 21 이 되며, 다시 돌려도 그대로다. 20 에서 출발한다.
  watchAdded(sql) {
    const db = open(S.at(20));
    assert.ok(!db.hasTable(WT_TABLE), '출발 상태(20)에 보기만 목록 표가 이미 있다(판정 불가)');
    const r = db.run(sql);
    assert.ok(r.ok, `20 에서 21 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.ok(db.hasTable(WT_TABLE), '20 에서 21 로 올렸는데 보기만 목록 표가 없다');
    assert.deepStrictEqual(db.defs[WT_TABLE], WT_DEFS[WT_TABLE], `보기만 목록 표 모양이 정본과 다르다: ${JSON.stringify(db.defs[WT_TABLE])}`);
    assert.deepStrictEqual(db.tables[WT_TABLE], [], '새 보기만 목록 표에 행이 있다(옮길 데이터가 없어야 한다)');
    //  20 에서 끝까지 올리면 v23 의 결과 칸 셋과 참여자 표도 생긴다(그 뒤 조각의 몫). v22 의 일간 줄 바꾸기는 rh: 로 따로 센다.
    assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k),
      [`table:${WT_TABLE}`, ...V23_WRITES, ...V24_WRITES, ...V25_WRITES, ...V26_WRITES, ...V27_WRITES], '20 에서 올리는데 보기만 목록 표(와 v23, v24, v25 의 몫) 말고 다른 표나 칸을 바꿨다');
    assert.strictEqual(db.meta().db_structure_version, String(APP), `20 에서 올렸는데 구조 번호가 ${APP} 이 아니다`);
    const n = db.writes.length, shape = db.state();
    assert.ok(db.run(sql).ok, '20 에서 올린 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  },
  // v21 검증: 같은 이름의 다른 모양 표가 이미 있으면 닫힌 채 멈추고 구조 번호를 올리지 않는다
  watchVerify(sql, label, mk) {
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /v21 조각 검증 실패/.test(r.stop || ''), `${label}: v21 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.meta().db_updating, '1', `${label}: v21 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
    assert.strictEqual(db.meta().db_structure_version, '20', `${label}: v21 검증에서 멈췄는데 구조 번호가 올라갔다`);
    assertNoHalfOpen(db, stateOf(mk()), null, `v21 검증 멈춤(${label})`);
  },
  // v20 결과(과제 일정 반복): cal_project_event 에 반복 칸이 memo 뒤에 생겨 정본 모양과 같고, 예외일 표가 정본 모양의 빈 표로 생긴다.
  //   다시 돌려도 그대로다.
  pcRecurAdded(sql) {
    const db = open(S.at(19));
    assert.ok(!db.hasTable(PX_TABLE), '출발 상태(19)에 예외일 표가 이미 있다(판정 불가)');
    assert.ok(!db.defs.cal_project_event.list.some((c) => c.name === 'recur_freq'), '출발 상태(19)의 과제 일정 표에 반복 칸이 이미 있다(판정 불가)');
    const r = db.run(sql);
    assert.ok(r.ok, `19 에서 20 으로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
    assert.deepStrictEqual(db.defs.cal_project_event, PC_DEFS.cal_project_event, `과제 일정 표 모양이 정본(memo 뒤 recur_freq)과 다르다: ${JSON.stringify(db.defs.cal_project_event)}`);
    assert.ok(db.hasTable(PX_TABLE), '19 에서 20 으로 올렸는데 예외일 표가 없다');
    assert.deepStrictEqual(db.defs[PX_TABLE], PX_DEFS[PX_TABLE], `예외일 표 모양이 정본과 다르다: ${JSON.stringify(db.defs[PX_TABLE])}`);
    assert.deepStrictEqual(db.tables[PX_TABLE], [], '새 예외일 표에 행이 있다(옮길 데이터가 없어야 한다)');
    const n = db.writes.length, shape = db.state();
    assert.ok(db.run(sql).ok, '19 에서 올린 뒤 다시 돌리면 끝나야 한다');
    assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
    assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  },
};
//  v20 검증이 잡아야 하는 과제 일정 반복 모양(같은 이름의 다른 칸이나 표가 이미 있음). 19 에서 출발한다.
//  v23 이 더하는 것(표와 칸 쓰기 기록의 순서): 결과 칸 셋(memo 뒤), 참여자 표
const V23_WRITES = ['col:cal_project_event.result', 'col:cal_project_event.result_by_name', 'col:cal_project_event.result_at', `table:${EM_TABLE}`];
//  v24 가 더하는 것: 주간보고 미처리사항 칸(meeting 뒤)
const V24_WRITES = ['col:cal_report_weekly.notendwork'];
//  v25 가 더하는 것: 알림 사건 표, 받음 표(FK 순서)
const V25_WRITES = ['table:cal_notice', 'table:cal_notice_recv'];
//  v26 이 더하는 것: 과제 표시 이름 칸(common_name 뒤)
const V26_WRITES = ['col:project.ident_name'];
//  v27 이 더하는 것: 휴가 종류 표, 전체 휴가 표, 휴가 기록 표
const V27_WRITES = ['table:cal_leave_kind', 'table:cal_leave_year', 'table:cal_leave_day'];
const pcEv19 = () => PC_DEFS16.cal_project_event;
const withRecur = (type, nullable, pos) => {
  const d = pcEv19(), list = [...d.list], c = { name: 'recur_freq', type, nullable };
  if (pos === 'end') list.push(c); else list.splice(list.findIndex((x) => x.name === 'memo') + 1, 0, c);
  return { ...d, cols: d.cols + 1, list };
};
const pxBad = (label, patch) => [label, () => {
  const x = S.at(19);
  x.tables[PX_TABLE] = [];
  x.defs = { ...x.defs, [PX_TABLE]: { ...PX_DEFS[PX_TABLE], ...patch } };
  return x;
}];
const V20_PC_BAD_SHAPES = [
  ['반복 칸 형이 다름(VARCHAR)', () => { const x = S.at(19); x.defs = { ...x.defs, cal_project_event: withRecur('varchar', true) }; return x; }],
  ['반복 칸이 NULL 을 막음', () => { const x = S.at(19); x.defs = { ...x.defs, cal_project_event: withRecur("enum('weekly','monthly')", false) }; return x; }],
  ['반복 칸 자리가 다름(맨 끝)', () => { const x = S.at(19); x.defs = { ...x.defs, cal_project_event: withRecur("enum('weekly','monthly')", true, 'end') }; return x; }],
  pxBad('예외일 표 열 수가 다름', { cols: 3 }),
  pxBad('예외일 표 기본 키가 event_id 뿐', { pk: 1 }),
  pxBad('예외일 표 FK 가 없음', { fks: 0, refs: [] }),
  pxBad('예외일 표 FK 가 RESTRICT', { refs: ['cal_project_event:RESTRICT:RESTRICT'] }),
];
//  v21 검증이 잡아야 하는 보기만 목록 표 모양(같은 이름의 다른 표가 이미 있음). 20 에서 출발한다.
const wtBad = (label, patch) => [label, () => {
  const x = S.at(20);
  x.tables[WT_TABLE] = [];
  x.defs = { ...x.defs, [WT_TABLE]: { ...WT_DEFS[WT_TABLE], ...patch } };
  return x;
}];
const V21_WT_BAD_SHAPES = [
  wtBad('보기만 목록 표 열 수가 다름', { cols: 4 }),
  wtBad('보기만 목록 표 기본 키가 user_id 뿐', { pk: 1 }),
  wtBad('보기만 목록 표 FK 가 없음', { fks: 0, refs: [] }),
  wtBad('보기만 목록 표 과제 FK 가 RESTRICT', { refs: ['app_user:RESTRICT:RESTRICT', 'project:RESTRICT:RESTRICT'] }),
  wtBad('보기만 목록 표 사람 FK 가 CASCADE', { refs: ['app_user:CASCADE:RESTRICT', 'project:CASCADE:RESTRICT'] }),
];
//  v20 검증이 잡아야 하는 주간 시간 표 모양(같은 이름의 다른 표가 이미 있음). 19 에서 출발한다.
const whBad = (label, patch) => [label, () => {
  const x = S.at(19);
  x.tables[WH_TABLE] = [];
  x.defs = { ...x.defs, [WH_TABLE]: { ...WH_DEFS20[WH_TABLE], ...patch } };
  return x;
}];
const V20_WH_BAD_SHAPES = [
  whBad('주간 시간 표 열 수가 다름', { cols: 5 }),
  whBad('주간 시간 표 기본 키가 (user_id, period_start) 뿐', { pk: 2 }),
  whBad('주간 시간 표 FK 가 없음', { fks: 0, refs: [] }),
  whBad('주간 시간 표 FK 가 RESTRICT', { refs: ['cal_report_weekly:RESTRICT:RESTRICT'] }),
  whBad('주간 시간 표 CHECK 가 없음', { checks: [] }),
];
//  v20 검증이 잡아야 하는 출발 모양(같은 이름의 다른 칸)
const V20_BAD_SHAPES = [
  ['회의내용 칸 형이 다름(TEXT)', () => { const x = S.at(19); x.weekly.cols.splice(x.weekly.cols.indexOf('plan:mediumtext') + 1, 0, 'meeting:text?'); return x; }],
  ['회의내용 칸이 NULL 을 막음', () => { const x = S.at(19); x.weekly.cols.splice(x.weekly.cols.indexOf('plan:mediumtext') + 1, 0, 'meeting:mediumtext'); return x; }],
  ['회의내용 칸 자리가 다름(맨 끝)', () => { const x = S.at(19); x.weekly.cols.push('meeting:mediumtext?'); return x; }],
];
//  v19 검증이 잡아야 하는 출발 모양(같은 이름의 다른 칸)
const V19_BAD_SHAPES = [
  ['순서 칸 형이 다름(부호 있는 INT)', () => { const x = S.at(18); x.project.cols.splice(x.project.cols.indexOf('status_id:smallint?') + 1, 0, 'sort_no:int?'); return x; }],
  ['순서 칸 자리가 다름(맨 끝)', () => { const x = S.at(18); x.project.cols.push('sort_no:int unsigned?'); return x; }],
];
//  v19 의 바꾸기 단계(검증이 잡아야 하는 것): 조건 앞부분 글자. 하나씩 IF(0 …) 로 꺼서 ③k3 과 변이에 쓴다.
const V19_STEPS = [
  ['구분 표 설명', "SET @s := IF(@go, 'ALTER TABLE section_code COMMENT"],
  ['상태 표 설명', "SET @s := IF(@go, 'ALTER TABLE status_code COMMENT"],
  ['처음 순서 채우기', "SET @s := IF(@go,\n  'UPDATE project p"],
];

// ══ ④ 조각 폴더 ═══════════════════════════════════════════════════════
test('배포SQL④: db/deploy/migrations 의 조각은 모두 머리, 자기 건너뛰기, 구조 번호 올리기 한 줄, db_updating 쓰기 없음을 지킨다', () => {
  const files = readdirSync(FRAG_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.length >= 1, '조각이 하나도 없다');
  for (const f of files) {
    const t = readText(join(FRAG_DIR, f)).replace(/\r\n/g, '\n');
    const h = /^-- @migration from=(\d+) to=(\d+)\n/.exec(t);
    assert.ok(h, `${f}: 첫 줄이 '-- @migration from=N to=M' 이 아니다`);
    const [from, to] = [h[1], h[2]];
    assert.strictEqual(f, `v${to}-${f.replace(/^v\d+-/, '')}`, `${f}: 파일 이름이 v<도착 번호>- 로 시작하지 않는다`);
    const code = t.split('\n').map((l) => l.replace(/^\s*--.*$/, '')).join('\n');
    assert.ok(new RegExp(`SET @skip := \\([^;]*>= ${to}\\);`).test(code), `${f}: 이미 ${to} 이상이면 건너뛰는 확인(@skip)이 없다`);
    assert.ok(new RegExp(`SET @go := \\([^;]*<=> '${from}'\\);`).test(code), `${f}: ${from} 일 때만 바꾸는 확인(@go)이 없다`);
    assert.ok(/SET @g := IF\(NOT @go OR @m_upd <=> '1',/.test(code), `${f}: 닫히지 않은 DB 에서 멈추지 않는다(release SQL 로만 돌린다)`);
    const bumps = code.match(/UPDATE cal_schema_meta SET v = '\d+', updated_at = UTC_TIMESTAMP\(3\)\n WHERE k = 'db_structure_version' AND v = '\d+';/g) || [];
    assert.deepStrictEqual(bumps, [`UPDATE cal_schema_meta SET v = '${to}', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '${from}';`], `${f}: 구조 번호를 ${from} 에서 ${to} 로 올리는 줄이 정확히 하나가 아니다`);
    assert.ok(code.lastIndexOf(bumps[0]) > code.lastIndexOf('COMMIT;'), `${f}: 구조 번호 올리기가 바꾸기 뒤(끝)가 아니다`);
    assert.ok(!/\b(UPDATE|INSERT|REPLACE|DELETE)\b[^;]*db_updating/i.test(code), `${f}: db_updating 을 쓴다(닫기와 열기는 release SQL 의 몫)`);
    assert.ok(!/@r_/.test(code), `${f}: 감싸개 변수(@r_)를 쓴다`);
    assert.ok(!/SET SESSION|lock_wait_timeout/.test(code), `${f}: 잠금 대기 상한은 release SQL 맨 위에 한 번만 둔다`);
  }
});

// ══ 계약 ═══════════════════════════════════════════════════════════════
test('배포SQL①a: 실제 조각 사슬이 맞고, 끝이 앱 구조 번호와 다르면 종료코드 5(CHAIN_END)', () => checks.chainOk());
test('배포SQL①b: 사슬의 빈틈과 겹침은 4, 조각 없음은 5', () => checks.chainBroken());
test('배포SQL①c: 조각 규칙 위반(머리, 두 칸, 올리기 줄 없음, db_updating 쓰기, 저장 프로그램, @r_)은 3', () => checks.fragmentRules());
test('배포SQL①d: release-sql.ps1 의 종료코드 표와 실제로 내는 코드가 같다', () => checks.exitCodes(genSrc));
test('배포SQL②a: 실제 조각으로 만든 SQL 은 확인, 닫기, 조각(구조 번호 순서), 끝 확인, 열기 한 트랜잭션, 결과 표 순서다', () => checks.shape(realSql()));
test(`배포SQL②b: 실제 사슬 뒤에 조각(${NEXT})을 붙이면 구조 번호 순서로 들어가고 끝 확인과 닫기가 ${NEXT} 를 기준으로 한다`, () =>
  checks.shape(extSql(), { app: NEXT, fragments: [...REAL_FRAGS, NEXT_FRAG] }));
test(`배포SQL③a: 13 에서 처음 돌리면 조각을 차례로 지나 ${APP}, 새 배포 정보, 공용 회의실 목록으로 열리고, 다시 돌리면 바뀌는 것이 없다`, () => checks.fresh13(realSql()));
test('배포SQL③b: 앱만 바뀐 배포는 닫지 않고 app_ 세 키만 한 트랜잭션으로 바꾼다', () => checks.appOnly(realSql()));
test('배포SQL③c: 마지막 조각 뒤에 멈춘 DB(구조 = 앱, db_updating 1)는 같은 파일이 열기까지 마무리한다', () => checks.finishStuck(realSql()));
test('배포SQL③d: 새 DB, 낮은 DB, 이상한 값, 키 빠짐, 표 없음에서는 아무것도 바꾸지 않고 멈춘다', () => checks.refuses(realSql()));
test('배포SQL③e: 13 에서 올리는 중 어디서 실패해도 앱에 반쯤 바뀐 DB 가 보이지 않고, 같은 파일을 다시 돌리면 끝난다', () =>
  checks.faults(realSql(), S.legacy13, APP, '13 에서'));
test('배포SQL③f: 앱만 바뀐 배포가 열기 트랜잭션에서 실패해도 다시 돌리면 끝난다', () =>
  checks.faults(realSql(), () => S.at(APP), APP, '앱만'));
test(`배포SQL③g: 한 칸 앞(${APP - 1})에서 올리면 앞 조각은 건너뛰고 마지막 조각만 돌려 열리며, 어디서 실패해도 다시 돌리면 끝난다`, () => {
  checks.fromPrev(realSql());
  checks.faults(realSql(), () => S.at(APP - 1), APP, `${APP - 1} 에서`);
});
test(`배포SQL③g2: 14 에서 올리면 v14 는 건너뛰고 v15(회의실), v16(과제 캘린더), v17(월간보고)을 차례로 돌려 열리며, 어디서 실패해도 다시 돌리면 끝난다`, () => {
  checks.from14(realSql());
  checks.faults(realSql(), () => S.at(14), APP, '14 에서');
});
test('배포SQL③h: v15 검증이 맞지 않으면(공용 목록에 모르는 이름) 닫힌 채 멈추고 cal_room 을 지우지 않는다', () => checks.roomVerify(realSql()));
test('배포SQL③h2: v16 검증이 맞지 않으면(같은 이름의 다른 모양 표) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => checks.pcVerify(realSql()));
test('배포SQL③h3: v17 검증이 맞지 않으면(그림 표 모양, 개발 시작일 형이나 자리) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => checks.mrVerify(realSql()));
test('배포SQL③g3: 16 에서 올리면 project 모양이 정본(v17 의 칸과 CHECK, v19 의 순서 칸)과 같아지고, 칸 추가, CHECK, 그림 표 어디서 실패해도 다시 돌리면 끝난다', () => {
  const db = open(S.at(16));
  assert.ok(db.run(realSql()).ok, '16 에서 올리는 배포가 끝나지 않는다');
  assert.strictEqual(db.state()['#project'], JSON.stringify(PROJECT_V26()), `16 에서 올린 project 모양이 정본(v19, v26)과 다르다: ${db.state()['#project']}`);
  checks.faults(realSql(), () => S.at(16), APP, '16 에서');
});
test('배포SQL③j: 17 에서 18 로 올리면 커밋 기록(자식 행 포함)과 cal_entry_commit, 출처, 저장소, 작성자 칸과 CHECK 가 지워지고 다시 돌려도 그대로다', () =>
  checks.gitRemoved(realSql()));
test('배포SQL③j2: 13 에서 18 까지 몰아 올려도 v18 이 마지막에 돌아 같은 끝 상태가 된다(실패 뒤 재실행은 ③e 가 본다)', () => {
  const db = open(S.legacy13());
  assert.ok(db.run(realSql()).ok, '13 에서 18 까지 올리는 배포가 끝나지 않는다');
  assert.ok(same(db.state(), finalState(APP)), `13 에서 올린 결과가 18 끝 상태가 아니다: ${JSON.stringify(db.state())}`);
  assert.ok(!db.hasTable('cal_entry_commit') && db.vcs.cols.length === 0, '13 에서 올렸는데 v18 이 돌지 않았다');
});
test('배포SQL③j3: v18 의 지우기(표 하나, 칸 다섯) 어느 것이 빠져도 검증이 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, from] of V18_STEPS) checks.gitVerify(mutate(realSql(), from, from.replace('IF(@go AND', 'IF(0 AND')), label);
});
test('배포SQL③j4: v18 이 지운 뒤에도 git 기록이 남으면(user_id 0) 칸과 표를 지우기 전에 닫힌 채 멈춘다', () => checks.gitLeft(realSql()));
test('배포SQL③j5: v18 의 cal_user_pref 표 설명은 흉내 실행기와 같은 글자이고, 정본에는 구조 22 부터 그 표가 없다', () => {
  //  정본은 구조 22 에서 cal_user_pref 를 지웠다(docs/DB-V22-REPORT-HOURS.md). 남은 대조는 v18 조각과 흉내 실행기다.
  assert.ok(!/CREATE TABLE cal_user_pref \(/.test(CANON_CAL), '정본에 구조 22 에서 지운 cal_user_pref 가 다시 생겼다');
  const frag = readText(join(FRAG_DIR, 'v18-remove-git.sql'));
  assert.ok(frag.includes(`ALTER TABLE cal_user_pref COMMENT = ''${PREF_COMMENT_V18}''`), 'v18 조각의 표 설명이 정본과 다르다');
});
test('배포SQL③k: 18 에서 19 로 올리면 순서 칸(status_id 뒤), 코드표 표 설명, 보이는 과제의 처음 순서(구분마다 표시 이름 순)가 생기고 다시 돌려도 그대로다', () =>
  checks.orderAdded(realSql()));
test('배포SQL③k2: 순서 칸이 이미 있고 일부에 번호가 있으면 그 번호는 두고 빈 것만 그 구분의 최댓값 뒤에 붙인다', () => checks.orderKeeps(realSql()));
test('배포SQL③k3: v19 검증이 맞지 않으면(칸의 형이나 자리, 표 설명 하나, 순서 채우기가 빠짐) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V19_BAD_SHAPES) checks.orderVerify(realSql(), label, mk);
  for (const [label, from] of V19_STEPS) checks.orderVerify(mutate(realSql(), from, from.replace('IF(@go', 'IF(0')), label);
});
test('배포SQL③k4: 17 에서 끝(20)까지 세 칸을 몰아 올려도 같은 끝 상태가 되고, 어디서 실패해도 다시 돌리면 끝난다', () => {
  const db = open(S.at(17));
  assert.ok(db.run(realSql()).ok, '17 에서 끝까지 올리는 배포가 끝나지 않는다');
  assert.ok(same(db.state(), finalState(APP)), `17 에서 올린 결과가 끝 상태가 아니다: ${JSON.stringify(db.state())}`);
  checks.faults(realSql(), () => S.at(17), APP, '17 에서');
});
test('배포SQL③k5: v19 의 코드표 표 설명은 정본 schema-structure.sql 과 같은 글자다(흉내 실행기 CODES_V19 와 조각)', () => {
  const struct = readText(join(ROOT, 'db', 'deploy', 'schema-structure.sql'));
  const frag = readText(join(FRAG_DIR, 'v19-project-order.sql'));
  for (const [t, c] of Object.entries(CODES_V19())) {
    const m = new RegExp(`CREATE TABLE ${t} \\([\\s\\S]*?\\) ENGINE=InnoDB[^\\n]*\\n\\s*COMMENT='([^']*)';`).exec(struct);
    assert.ok(m, `정본에서 ${t} 표 설명을 찾지 못했다(판정 불가)`);
    assert.strictEqual(m[1], c, `정본 ${t} 표 설명이 v19(흉내 실행기 CODES_V19)와 다르다`);
    assert.ok(frag.includes(`ALTER TABLE ${t} COMMENT = ''${c}''`), `v19 조각의 ${t} 표 설명이 정본과 다르다`);
    assert.ok(frag.includes(`AND TABLE_COMMENT = '${c}'`), `v19 조각의 검증이 ${t} 표 설명을 정본 글자로 보지 않는다`);
  }
  //  흉내 실행기의 18 까지 표 설명은 2026-10-15 이관이 건 글자다(그 파일은 기록이라 고치지 않는다)
  const mig = readText(join(ROOT, 'db', 'deploy', 'migrate-2026-10-15-code-ids.sql'));
  for (const c of Object.values(CODES_V18())) assert.ok(mig.includes(`COMMENT = '${c}';`), `흉내 실행기 CODES_V18 이 2026-10-15 이관의 표 설명과 다르다: ${c}`);
  //  흉내 실행기가 아는 순서 채우기 문장은 조각의 것과 글자까지 같다(공백만 접는다)
  const body = /SET @s := IF\(@go,\n  '(UPDATE project p[\s\S]*?)',\n  'DO 0'\);/.exec(frag);
  assert.ok(body, 'v19 조각에서 순서 채우기를 찾지 못했다(판정 불가)');
  assert.strictEqual(body[1].replace(/''/g, "'").replace(/\s+/g, ' ').trim(), V19_FILL, '흉내 실행기 V19_FILL 이 조각의 순서 채우기와 다르다');
});
test('배포SQL③m: 19 에서 20 으로 올리면 회의내용 칸(plan 뒤, MEDIUMTEXT NULL)이 생기고 있던 주간보고 행은 그대로(meeting NULL)이며 다시 돌려도 그대로다', () =>
  checks.meetingAdded(realSql()));
test('배포SQL③m2: v20 검증이 맞지 않으면(같은 이름 칸의 형, NULL 허용, 자리가 다름) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V20_BAD_SHAPES) checks.meetingVerify(realSql(), label, mk);
});
test('배포SQL③m3: 18 에서 20 까지 두 칸을 몰아 올리면 v19 다음에 v20 이 돌아 같은 끝 상태가 되고, 어디서 실패해도 다시 돌리면 끝난다', () => {
  const db = open(S.at(18));
  assert.ok(db.run(realSql()).ok, '18 에서 20 까지 올리는 배포가 끝나지 않는다');
  assert.ok(same(db.state(), finalState(APP)), `18 에서 올린 결과가 끝 상태가 아니다: ${JSON.stringify(db.state())}`);
  const iOrd = db.writes.findIndex((w) => w.k === 'table:project'), iMeet = db.writes.findIndex((w) => w.k === 'col:cal_report_weekly.meeting');
  assert.ok(iOrd >= 0 && iMeet > iOrd, `v20(회의내용 칸)이 v19(순서 채우기) 뒤에 돌지 않는다: ${iOrd}, ${iMeet}`);
  checks.faults(realSql(), () => S.at(18), APP, '18 에서');
});
test('배포SQL③m4: 흉내 실행기의 주간보고 모양(WEEKLY_V24 = V20 + 미처리사항)과 v20, v24 조각의 칸이 정본 schema-calendar.sql 의 cal_report_weekly 와 같다', () => {
  const i = CANON_CAL.indexOf('CREATE TABLE cal_report_weekly (');
  assert.ok(i >= 0, '정본에서 cal_report_weekly 를 찾지 못했다(판정 불가)');
  const body = CANON_CAL.slice(CANON_CAL.indexOf('(', i) + 1, CANON_CAL.indexOf(') ENGINE=', i));
  const cols = body.split('\n').map((l) => /^\s*([a-z_]+)\s+([A-Z]+(?: UNSIGNED)?(?:\(\d+\))?)\s+(NOT NULL|NULL)\b/.exec(l)).filter(Boolean)
    .map((m) => `${m[1]}:${m[2].toLowerCase()}${m[3] === 'NULL' ? '?' : ''}`);
  assert.deepStrictEqual(cols, WEEKLY_V24().cols, `정본 cal_report_weekly 의 칸(이름, 형, NULL 허용, 순서)이 흉내 실행기 WEEKLY_V24 와 다르다: ${cols}`);
  assert.deepStrictEqual(WEEKLY_V24().cols.filter((c) => !c.startsWith('notendwork:')), WEEKLY_V20().cols, 'WEEKLY_V24 가 V20 에 미처리사항 칸 하나만 더한 것이 아니다');
  const frag = readText(join(FRAG_DIR, 'v20-weekly-meeting.sql'));
  assert.ok(frag.includes("'ALTER TABLE cal_report_weekly ADD COLUMN meeting MEDIUMTEXT NULL AFTER plan, ALGORITHM=INSTANT'"),
    'v20 조각이 meeting 을 정본과 같은 형, 같은 자리(AFTER plan, INSTANT)로 더하지 않는다');
  assert.ok(/AND COLUMN_TYPE = 'mediumtext' AND IS_NULLABLE = 'YES'/.test(frag) && /a\.COLUMN_NAME = 'plan' AND b\.COLUMN_NAME = 'meeting'/.test(frag),
    'v20 검증이 칸의 형(mediumtext, NULL 허용)과 자리(plan 바로 뒤)를 보지 않는다');
  assert.ok(!/\bUPDATE cal_report_weekly\b/i.test(frag), 'v20 조각이 있던 주간보고 행을 고친다(칸만 더해야 한다)');
});
test('배포SQL③n: 19 에서 20 으로 올리면 주간 과제투입시간 표가 정본 모양(열 6, 기본 키 3열, cal_report_weekly 로 CASCADE FK, CHECK)의 빈 표로 생기고 다시 돌려도 그대로다', () =>
  checks.weeklyHoursAdded(realSql()));
test('배포SQL③n2: v20 검증이 맞지 않으면(같은 이름 주간 시간 표의 열, 기본 키, FK, CHECK 가 다름) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V20_WH_BAD_SHAPES) checks.meetingVerify(realSql(), label, mk);
});
test('배포SQL③n3: 이미 20 인 DB 는 v20 을 건너뛰어 주간 시간 표가 생기지 않는다(개발 DB 는 일회용 SQL 로 따로 만든다)', () =>
  checks.at20Skips(realSql()));
test('배포SQL③n4: 주간 과제투입시간 표의 정의가 정본 schema-calendar.sql 과 v20 조각에서 글자까지 같고, 조각은 @go 일 때만 IF NOT EXISTS 로 만든다', () => {
  const canon = /CREATE TABLE cal_report_weekly_hours \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT='[^']*')/.exec(CANON_CAL);
  assert.ok(canon, '정본에서 cal_report_weekly_hours 정의를 찾지 못했다(판정 불가)');
  assert.ok(!/--/.test(canon[1]), '정본 정의 안에 -- 주석이 있다(조각 문자열과 글자로 맞출 수 없다)');
  const frag = readText(join(FRAG_DIR, 'v20-weekly-meeting.sql'));
  const f = /SET @s := IF\(@go,\n  'CREATE TABLE IF NOT EXISTS cal_report_weekly_hours \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT=''(?:[^']|'')*'')',\n  'DO 0'\);\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;/.exec(frag);
  assert.ok(f, 'v20 조각에 주간 시간 표를 @go 일 때만 IF NOT EXISTS 로 만드는 PREPARE 가 없다');
  //  구조 22 의 cat_uid 줄과 ix_crwh_cat 줄은 v22 조각이 ALTER 로 더한다(③r4 가 그 두 줄을 대조한다). 그 둘을 뺀 정본이 v20 의 정의다.
  const canon20 = canon[1].replace(/^  cat_uid .*\n/m, '').replace(/^  KEY ix_crwh_cat .*\n/m, '');
  assert.notStrictEqual(canon20, canon[1], '정본 주간 시간 표에 cat_uid 줄이 없다(판정 불가)');
  assert.strictEqual(f[1].replace(/''/g, "'"), canon20, 'v20 조각의 주간 시간 표 정의가 정본(cat_uid 줄과 ix_crwh_cat 줄을 뺀 것)과 글자까지 같지 않다');
  //  검증의 기대값이 v20 조각 정의에서 센 모양과 같다
  const d = WH_DEFS20[WH_TABLE];
  assert.ok(frag.includes(`(@m_hc = ${d.cols} AND @m_hp = ${d.pk} AND @m_hf = ${d.fks} AND @m_hr = 1 AND @m_hk = 1)`), `v20 검증의 기대값이 정본 정의(열 ${d.cols}, 기본 키 ${d.pk}, FK ${d.fks})와 다르다`);
  assert.deepStrictEqual(d.refs, ['cal_report_weekly:CASCADE:CASCADE'], `정본 주간 시간 표의 FK 가 cal_report_weekly 로 CASCADE 하나가 아니다: ${d.refs}`);
  assert.ok(frag.includes("REFERENCED_TABLE_NAME = 'cal_report_weekly' AND DELETE_RULE = 'CASCADE' AND UPDATE_RULE = 'CASCADE'"), 'v20 검증이 FK 의 대상과 규칙을 보지 않는다');
  for (const c of d.checks) assert.ok(frag.includes(`AND CONSTRAINT_NAME = '${c}' AND CONSTRAINT_TYPE = 'CHECK'`), `v20 검증이 CHECK ${c} 를 보지 않는다`);
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(!/\bGRANT\b/i.test(code), 'v20 조각이 GRANT 를 한다(배포 SQL 은 권한을 줄 수 없다)');
});
test(`배포SQL③q: 20 에서 올리면 보기만 목록 표(cal_project_watch)가 정본 모양의 빈 표로 생기고 구조 번호가 ${APP} 이 되며 다시 돌려도 그대로다`, () => checks.watchAdded(realSql()));
test('배포SQL③q2: v21 검증이 맞지 않으면(같은 이름의 다른 모양 표) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V21_WT_BAD_SHAPES) checks.watchVerify(realSql(), label, mk);
});
test('배포SQL③q3: 보기만 목록 표의 정의가 정본 schema-calendar.sql 과 v21 조각에서 글자까지 같고, 조각은 @go 일 때만 IF NOT EXISTS 로 만들며 GRANT 가 없고 구조 번호는 키 칸 WHERE 로만 올린다', () => {
  const canon = /CREATE TABLE cal_project_watch \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT='[^']*')/.exec(CANON_CAL);
  assert.ok(canon, '정본에서 cal_project_watch 정의를 찾지 못했다(판정 불가)');
  assert.ok(!/--/.test(canon[1]), '정본 정의 안에 -- 주석이 있다(조각 문자열과 글자로 맞출 수 없다)');
  const frag = readText(join(FRAG_DIR, 'v21-project-watch.sql'));
  const f = /SET @s := IF\(@go,\n  'CREATE TABLE IF NOT EXISTS cal_project_watch \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT=''(?:[^']|'')*'')',\n  'DO 0'\);\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;/.exec(frag);
  assert.ok(f, 'v21 조각에 보기만 목록 표를 @go 일 때만 IF NOT EXISTS 로 만드는 PREPARE 가 없다');
  assert.strictEqual(f[1].replace(/''/g, "'"), canon[1], 'v21 조각의 보기만 목록 표 정의가 정본과 글자까지 같지 않다');
  const d = WT_DEFS[WT_TABLE];
  assert.ok(frag.includes(`@m_wc = ${d.cols} AND @m_wp = ${d.pk} AND @m_wf = ${d.fks} AND @m_wu = 1 AND @m_wj = 1`), `v21 검증의 기대값이 정본 정의(열 ${d.cols}, 기본 키 ${d.pk}, FK ${d.fks})와 다르다`);
  assert.deepStrictEqual([...d.refs].sort(), ['app_user:RESTRICT:RESTRICT', 'project:CASCADE:RESTRICT'], `정본 보기만 목록 표의 FK 가 app_user RESTRICT 와 project CASCADE 둘이 아니다: ${d.refs}`);
  assert.ok(frag.includes("REFERENCED_TABLE_NAME = 'app_user' AND DELETE_RULE = 'RESTRICT' AND UPDATE_RULE = 'RESTRICT'") && frag.includes("REFERENCED_TABLE_NAME = 'project' AND DELETE_RULE = 'CASCADE' AND UPDATE_RULE = 'RESTRICT'"), 'v21 검증이 두 FK 의 대상과 규칙을 보지 않는다');
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(!/\bGRANT\b/i.test(code), 'v21 조각이 GRANT 를 한다(배포 SQL 은 권한을 줄 수 없다)');
  assert.ok(!/\bDELETE\s+FROM\b/i.test(code), 'v21 조각에 DELETE 가 있다(구조 번호 갱신 하나만 쓴다)');
  assert.ok(!/INSERT\s+IGNORE|ON DUPLICATE KEY UPDATE/i.test(code), 'v21 조각이 INSERT IGNORE 나 ON DUPLICATE KEY UPDATE 를 쓴다');
  assert.ok(code.includes("WHERE k = 'db_structure_version' AND v = '20'"), 'v21 의 구조 번호 갱신이 키 칸 WHERE(k = ... AND v = 20)가 아니다');
  assert.strictEqual([...code.matchAll(/\bUPDATE\s+cal_schema_meta\b/gi)].length, 1, 'v21 조각의 UPDATE 가 구조 번호 갱신 하나가 아니다');
});
test(`배포SQL③i: 건너뛴 배포(13, 14, ${APP} 에서 ${NEXT})는 조각을 차례로 돌리고, 어디서 실패해도 다시 돌리면 끝난다`, () => {
  checks.extended(extSql());
  checks.faults(extSql(), S.legacy13, NEXT, `13 에서 ${NEXT}`);
});

// ══ 변이: 검사가 정말 무는지 ═══════════════════════════════════════════
//  조립기 사본을 고쳐 돌리거나(PowerShell), 만들어진 SQL 이나 조각을 고쳐 같은 검사에 넣는다.
function mutantGen(from, to) {
  const p = join(TMP, `release-sql-mut-${++seq}.ps1`);
  writeFileSync(p, '﻿' + mutate(genSrc, from, to), 'utf8');
  return p;
}
test('변이R1: 닫기를 늘 하게 바꾸면(앱만 바뀐 배포도 닫음) ③b 가 실패한다', () => {
  const r = gen(FRAG_DIR, APP, { script: mutantGen('SET @s := IF(@r_need,', 'SET @s := IF(1,') });
  assert.strictEqual(r.code, 0, '변이 준비 실패: 사본이 SQL 을 만들지 못했다');
  assert.throws(() => checks.appOnly(r.sql), /닫는다/);
});
test('변이R2: 사슬 끝 검사를 빼면 ①a 가 실패한다', () => {
  const script = mutantGen('if ($lastTo -ne $Structure) {', 'if ($false) {');
  assert.throws(() => checks.chainOk(script), /달라도 실패하지 않는다/);
});
test('변이R3: 열기 트랜잭션에서 db_updating 0 을 빼면 ②a 와 ③a 가 실패한다', () => {
  const bad = mutate(realSql(), "UPDATE cal_schema_meta SET v = '0', updated_at = UTC_TIMESTAMP(3) WHERE k = 'db_updating' AND v <> '0';\n", '');
  assert.throws(() => checks.shape(bad), /문장이 넷이 아니다/);
  assert.throws(() => checks.fresh13(bad), /키 다섯 개/);
});
test('변이R4: 열기를 트랜잭션 밖으로 빼면 ③e 가 실패한다(실패 시 반쯤 바뀐 값이 보인다)', () => {
  const sql = realSql();
  const t = sql.lastIndexOf('START TRANSACTION;\n');
  const bad = sql.slice(0, t) + sql.slice(t).replace('START TRANSACTION;\n', '').replace('COMMIT;\n', '');
  assert.throws(() => checks.faults(bad, () => S.at(APP), APP, '앱만'), /처음도 끝도 아닌 상태/);
});
test('변이R5: 실제 조각 어느 것이든 자기 건너뛰기를 빼면 앱만 바뀐 배포가 멈춘다(③b 실패)', () => {
  for (const f of REAL_FRAGS) {
    const body = mutate(readText(join(FRAG_DIR, f)), 'SET @g := IF(@go OR @skip, ', 'SET @g := IF(@go, ');
    const r = gen(fragDir({ ...Object.fromEntries(REAL_FRAGS.map((x) => [x, null])), [f]: body }), APP);
    assert.strictEqual(r.code, 0, `변이 준비 실패: 사본 조각(${f})으로 SQL 을 만들지 못했다`);
    assert.throws(() => checks.appOnly(r.sql), /끝나지 않는다/, `${f} 의 자기 건너뛰기를 뺐는데 ③b 가 통과한다`);
  }
});
test('변이R7: v15 가 cal_room 을 지우기 전에 검증하지 않으면(검증 끄기) ③h 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_rows >= 0 AND (NOT @m_take OR (@m_miss = 0 AND @m_rows = @m_dist))), ', 'SET @g := IF(1, ');
  assert.throws(() => checks.roomVerify(bad), /멈추지 않았다/);
});
test('변이R8: v15 가 cal_room 이 없을 때도 모으기를 하면(@m_take 대신 @go) 실패 뒤 재실행이 멈춘다(③e 실패)', () => {
  const bad = realSql().split("SET @m_take := (@go AND @m_has = 1);").join('SET @m_take := (@go);');
  assert.notStrictEqual(bad, realSql(), '변이 준비 실패');
  assert.throws(() => checks.faults(bad, S.legacy13, APP, '13 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R9: v16 이 표 모양을 검증하지 않으면(검증 끄기) ③h2 가 실패한다', () => {
  const sql = realSql();
  const i = sql.indexOf('SET @g := IF(NOT @go OR (@m_c1 = ');
  assert.ok(i >= 0, '변이 준비 실패: v16 검증을 찾지 못했다');
  const bad = sql.slice(0, i) + 'SET @g := IF(1 OR ' + sql.slice(i + 'SET @g := IF('.length);
  assert.throws(() => checks.pcVerify(bad), /멈추지 않았다/);
});
test('변이R10: v16 이 IF NOT EXISTS 없이 표를 만들면 중간 실패 뒤 재실행이 멈춘다(15 에서 올리는 ③g2 와 같은 길 실패)', () => {
  const bad = realSql().split("'CREATE TABLE IF NOT EXISTS cal_project_").join("'CREATE TABLE cal_project_");
  assert.notStrictEqual(bad, realSql(), '변이 준비 실패');
  //  2026-10-22 v17 이 붙어 한 칸 앞(APP - 1)은 16 이다. v16 조각이 도는 출발점은 15 다.
  assert.throws(() => checks.faults(bad, () => S.at(15), APP, '15 에서'), /모르는 문장|다시 돌려도 끝나지 않는다/);
});
test('변이R11: v17 이 칸, CHECK, 그림 표 모양을 검증하지 않으면(검증 끄기) ③h3 이 실패한다', () => {
  const sql = realSql();
  const i = sql.indexOf('SET @g := IF(NOT @go OR (@m_cty = 1 ');
  assert.ok(i >= 0, '변이 준비 실패: v17 검증을 찾지 못했다');
  const bad = sql.slice(0, i) + 'SET @g := IF(1 OR ' + sql.slice(i + 'SET @g := IF('.length);
  assert.throws(() => checks.mrVerify(bad), /멈추지 않았다/);
});
test('변이R12: v17 이 칸이 있는지 보지 않고 늘 더하면 중간 실패 뒤 재실행이 멈춘다(③g3 실패)', () => {
  //  2026-10-26 v19 도 같은 모양의 칸 확인을 써서 앵커에 v17 의 칸 이름까지 넣는다.
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_col = 0,\n  'ALTER TABLE project ADD COLUMN dev_start_date", "SET @s := IF(@go,\n  'ALTER TABLE project ADD COLUMN dev_start_date");
  assert.throws(() => checks.faults(bad, () => S.at(16), APP, '16 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R13: v17 이 CHECK 가 있는지 보지 않고 늘 걸면 중간 실패 뒤 재실행이 멈춘다(③g3 실패)', () => {
  const bad = mutate(realSql(), 'SET @s := IF(@go AND @m_chk = 0,', 'SET @s := IF(@go,');
  assert.throws(() => checks.faults(bad, () => S.at(16), APP, '16 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R14: v17 이 IF NOT EXISTS 없이 그림 표를 만들면 중간 실패 뒤 재실행이 멈춘다(③g3 실패)', () => {
  const bad = mutate(realSql(), "'CREATE TABLE IF NOT EXISTS project_schedule_image (", "'CREATE TABLE project_schedule_image (");
  assert.throws(() => checks.faults(bad, () => S.at(16), APP, '16 에서'), /모르는 문장|다시 돌려도 끝나지 않는다/);
});
test('변이R6: 열기의 같은 값 건너뛰기(AND v <>)를 빼면 재실행이 행을 바꾼다(③a 실패)', () => {
  const bad = realSql().replace(/ AND v <> '[^']*';\n/g, ';\n');
  assert.notStrictEqual(bad, realSql());
  assert.throws(() => checks.fresh13(bad), /다시 돌렸는데/);
});
test('변이R15: v18 검증을 끄면(지우기 하나가 빠진 조각) ③j3 이 실패한다', () => {
  const sql = realSql();
  const i = sql.indexOf('SET @g := IF(NOT @go OR (@m_v1 = 0 ');
  assert.ok(i >= 0, '변이 준비 실패: v18 검증을 찾지 못했다');
  const off = sql.slice(0, i) + 'SET @g := IF(1 OR ' + sql.slice(i + 'SET @g := IF('.length);
  const [label, from] = V18_STEPS[0];
  assert.throws(() => checks.gitVerify(mutate(off, from, from.replace('IF(@go AND', 'IF(0 AND')), label), /멈추지 않았다/);
});
test('변이R16: v18 이 남은 커밋 기록을 확인하지 않으면 ③j4 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR @m_left = 0, ', 'SET @g := IF(1, ');
  assert.throws(() => checks.gitLeft(bad), /멈추지 않았다/);
});
test('변이R17: v18 이 표가 있는지 보지 않고 늘 지우면 중간 실패 뒤 재실행이 멈춘다(③g 실패)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_tbl = 1, 'DROP TABLE cal_entry_commit'", "SET @s := IF(@go, 'DROP TABLE cal_entry_commit'");
  assert.throws(() => checks.faults(bad, () => S.at(17), APP, '17 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R18: v18 이 칸이 있는지 보지 않고 늘 지우면 중간 실패 뒤 재실행이 멈춘다(③g 실패)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_col = 1, 'ALTER TABLE cal_category DROP COLUMN uses_repo", "SET @s := IF(@go, 'ALTER TABLE cal_category DROP COLUMN uses_repo");
  assert.throws(() => checks.faults(bad, () => S.at(17), APP, '17 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R19: v18 이 source 칸이 없어도 커밋 기록을 지우려 하면(칸 확인 빼기) 중간 실패 뒤 재실행이 멈춘다(③g 실패)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_src = 1,\n  'DELETE FROM cal_entry", "SET @s := IF(@go,\n  'DELETE FROM cal_entry");
  assert.throws(() => checks.faults(bad, () => S.at(17), APP, '17 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R21: v19 검증을 끄면(칸 모양이 다르거나 단계 하나가 빠진 조각) ③k3 이 실패한다', () => {
  const sql = realSql();
  const i = sql.indexOf('SET @g := IF(NOT @go OR (@m_cty = 1 AND @m_pos = 1 AND @m_c1 = 1');
  assert.ok(i >= 0, '변이 준비 실패: v19 검증을 찾지 못했다');
  const off = sql.slice(0, i) + 'SET @g := IF(1 OR ' + sql.slice(i + 'SET @g := IF('.length);
  assert.throws(() => checks.orderVerify(off, V19_BAD_SHAPES[1][0], V19_BAD_SHAPES[1][1]), /멈추지 않았다/);
  const [label, from] = V19_STEPS[2];
  assert.throws(() => checks.orderVerify(mutate(off, from, from.replace('IF(@go', 'IF(0')), label), /멈추지 않았다/);
});
test('변이R22: v19 가 칸이 있는지 보지 않고 늘 더하면 중간 실패 뒤 재실행이 멈춘다(③g 실패)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_col = 0,\n  'ALTER TABLE project ADD COLUMN sort_no", "SET @s := IF(@go,\n  'ALTER TABLE project ADD COLUMN sort_no");
  assert.throws(() => checks.faults(bad, () => S.at(18), APP, '18 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R23: v19 순서 채우기가 이미 있는 번호를 무시하면(최댓값을 더하지 않음) 흉내 실행기가 모르는 문장으로 거부한다(③k2 가 실패)', () => {
  const bad = mutate(realSql(), 'SET p.sort_no = IFNULL(m.mx, 0) + o.rn', 'SET p.sort_no = o.rn');
  assert.throws(() => checks.orderKeeps(bad), /모르는 문장/);
});
test('변이R24: v19 가 숨긴 과제에도 순서를 매기면 흉내 실행기가 모르는 문장으로 거부한다(③k 가 실패)', () => {
  const bad = mutate(realSql(), 'FROM project WHERE is_active = 1 AND sort_no IS NULL) o ON o.id = p.id', 'FROM project WHERE sort_no IS NULL) o ON o.id = p.id');
  assert.throws(() => checks.orderAdded(bad), /모르는 문장/);
});
test('변이R25: v20 검증을 끄면(같은 이름의 다른 모양 칸) ③m2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_mty = 1 AND @m_mpos = 1), ', 'SET @g := IF(1, ');
  for (const [, mk] of V20_BAD_SHAPES) assert.throws(() => checks.meetingVerify(bad, '검증 끔', mk), /멈추지 않았다/);
});
test('변이R26: v20 이 칸이 있는지 보지 않고 늘 더하면 중간 실패 뒤 재실행이 멈춘다(③g 실패, MySQL 1060)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_mcol = 0,\n  'ALTER TABLE cal_report_weekly ADD COLUMN meeting", "SET @s := IF(@go,\n  'ALTER TABLE cal_report_weekly ADD COLUMN meeting");
  assert.throws(() => checks.faults(bad, () => S.at(19), APP, '19 에서'), /다시 돌려도 끝나지 않는다/);
});
test('변이R27: v20 이 칸을 다른 자리(plan 앞)에 더하면 ③m 이 실패한다(검증에서 멈춘다)', () => {
  const bad = mutate(realSql(), 'ADD COLUMN meeting MEDIUMTEXT NULL AFTER plan,', 'ADD COLUMN meeting MEDIUMTEXT NULL AFTER endwork,');
  assert.throws(() => checks.meetingAdded(bad), /끝나지 않는다/);
});
test('변이R28: v20 의 주간 시간 표 검증을 끄면(같은 이름의 다른 모양 표) ③n2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_hc = ', 'SET @g := IF(1 OR (@m_hc = ');
  for (const [, mk] of V20_WH_BAD_SHAPES) assert.throws(() => checks.meetingVerify(bad, '검증 끔', mk), /멈추지 않았다/);
});
test('변이R29: v20 이 IF NOT EXISTS 없이 주간 시간 표를 만들면 중간 실패 뒤 재실행이 멈춘다(③g 실패)', () => {
  const bad = mutate(realSql(), "'CREATE TABLE IF NOT EXISTS cal_report_weekly_hours (", "'CREATE TABLE cal_report_weekly_hours (");
  assert.throws(() => checks.faults(bad, () => S.at(19), APP, '19 에서'), /모르는 문장|다시 돌려도 끝나지 않는다/);
});
test('변이R30: v20 이 주간 시간 표를 만들지 않으면 ③n 이 실패한다(검증에서 멈춘다)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go,\n  'CREATE TABLE IF NOT EXISTS cal_report_weekly_hours (", "SET @s := IF(0,\n  'CREATE TABLE IF NOT EXISTS cal_report_weekly_hours (");
  assert.throws(() => checks.weeklyHoursAdded(bad), /끝나지 않는다/);
});
test('배포SQL③p: 19 에서 20 으로 올리면 과제 일정 표에 반복 칸(memo 뒤, enum NULL)이 생기고 예외일 표가 정본 모양의 빈 표로 생기며 다시 돌려도 그대로다', () =>
  checks.pcRecurAdded(realSql()));
test('배포SQL③p2: v20 검증이 맞지 않으면(같은 이름 반복 칸의 형, NULL 허용, 자리, 예외일 표의 열, 기본 키, FK 가 다름) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V20_PC_BAD_SHAPES) checks.meetingVerify(realSql(), label, mk);
});
test('배포SQL③p3: 반복 칸과 예외일 표의 정의가 정본과 v20 조각에서 글자까지 같고, 조각은 @go 일 때만 칸이 없을 때 더하고 IF NOT EXISTS 로 만든다', () => {
  const frag = readText(join(FRAG_DIR, 'v20-weekly-meeting.sql'));
  const ev = CANON_CAL.slice(CANON_CAL.indexOf('CREATE TABLE cal_project_event ('), CANON_CAL.indexOf('CREATE TABLE cal_project_event_except ('));
  const line = RECUR_LINE.exec(ev);
  assert.ok(line, '정본에서 recur_freq 줄을 찾지 못했다(판정 불가)');
  const want = line[0].trim().replace(/,$/, '').replace(/\s+/g, ' ');
  const alt = /SET @s := IF\(@go AND @m_rcol = 0,\n  'ALTER TABLE cal_project_event ADD COLUMN ((?:[^']|'')*) AFTER memo, ALGORITHM=INSTANT',\n  'DO 0'\);/.exec(frag);
  assert.ok(alt, 'v20 조각에 반복 칸을 @go 이고 칸이 없을 때만 memo 뒤에 더하는 PREPARE 가 없다');
  assert.strictEqual(alt[1].replace(/''/g, "'"), want, 'v20 조각의 반복 칸 정의가 정본의 그 줄과 같지 않다');
  const canon = /CREATE TABLE cal_project_event_except \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT='[^']*')/.exec(CANON_CAL);
  assert.ok(canon, '정본에서 cal_project_event_except 정의를 찾지 못했다(판정 불가)');
  assert.ok(!/--/.test(canon[1]), '정본 정의 안에 -- 주석이 있다(조각 문자열과 글자로 맞출 수 없다)');
  const f = /SET @s := IF\(@go,\n  'CREATE TABLE IF NOT EXISTS cal_project_event_except \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT=''(?:[^']|'')*'')',\n  'DO 0'\);\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;/.exec(frag);
  assert.ok(f, 'v20 조각에 예외일 표를 @go 일 때만 IF NOT EXISTS 로 만드는 PREPARE 가 없다');
  assert.strictEqual(f[1].replace(/''/g, "'"), canon[1], 'v20 조각의 예외일 표 정의가 정본과 글자까지 같지 않다');
  const d = PX_DEFS[PX_TABLE];
  assert.ok(frag.includes(`@m_xc = ${d.cols} AND @m_xp = ${d.pk} AND @m_xf = ${d.fks} AND @m_xr = 1`), `v20 검증의 기대값이 정본 정의(열 ${d.cols}, 기본 키 ${d.pk}, FK ${d.fks})와 다르다`);
  assert.deepStrictEqual(d.refs, ['cal_project_event:CASCADE:CASCADE'], `정본 예외일 표의 FK 가 cal_project_event 로 CASCADE 하나가 아니다: ${d.refs}`);
});
test('변이R31: v20 의 반복 검증을 끄면(같은 이름의 다른 모양 칸이나 표) ③p2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_rty = 1', 'SET @g := IF(1 OR (@m_rty = 1');
  for (const [, mk] of V20_PC_BAD_SHAPES) assert.throws(() => checks.meetingVerify(bad, '검증 끔', mk), /멈추지 않았다/);
});
test('변이R32: v20 이 반복 칸을 있는지 보지 않고 더하면 중간 실패 뒤 재실행이 멈춘다(③g 실패)', () => {
  const bad = mutate(realSql(), 'SET @s := IF(@go AND @m_rcol = 0,', 'SET @s := IF(@go,');
  assert.throws(() => checks.faults(bad, () => S.at(19), APP, '19 에서'), /다시 돌려도 끝나지 않는다|1060/);
});
test('변이R34: v21 의 모양 검증을 끄면(같은 이름의 다른 모양 표) ③q2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_wc = 3', 'SET @g := IF(1 OR (@m_wc = 3');
  for (const [, mk] of V21_WT_BAD_SHAPES) assert.throws(() => checks.watchVerify(bad, '검증 끔', mk), /멈추지 않았다/);
});
test('변이R35: v21 이 보기만 목록 표를 만들지 않으면 ③q 가 실패한다(검증에서 멈춘다)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go,\n  'CREATE TABLE IF NOT EXISTS cal_project_watch (", "SET @s := IF(0,\n  'CREATE TABLE IF NOT EXISTS cal_project_watch (");
  assert.throws(() => checks.watchAdded(bad), /끝나지 않는다/);
});
test('변이R33: v20 이 예외일 표를 만들지 않으면 ③p 가 실패한다(검증에서 멈춘다)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go,\n  'CREATE TABLE IF NOT EXISTS cal_project_event_except (", "SET @s := IF(0,\n  'CREATE TABLE IF NOT EXISTS cal_project_event_except (");
  assert.throws(() => checks.pcRecurAdded(bad), /끝나지 않는다/);
});
test('변이R20: v18 이 CHECK 보다 칸을 먼저 지우면 17 에서 올리는 배포가 멈춘다(③j 실패, MySQL 3959)', () => {
  const sql = realSql();
  const a = sql.indexOf('SET @m_chk := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS\n                WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = \'cal_category\'');
  const c = sql.indexOf("SET @m_col := (SELECT COUNT(*) FROM information_schema.COLUMNS\n                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_category'");
  const e = sql.indexOf('-- 6) cal_user_pref');
  assert.ok(a >= 0 && c > a && e > c, '변이 준비 실패: v18 의 cal_category 단계를 찾지 못했다');
  const bad = sql.slice(0, a) + sql.slice(c, e) + sql.slice(a, c) + sql.slice(e);
  assert.throws(() => checks.gitRemoved(bad), /끝나지 않는다/);
});

//  2026-11-02 운용 실행에서 v20 의 'DELETE FROM cal_report_weekly'(WHERE 없음)가 Workbench 안전 갱신 모드(1175)에 막혀 닫힌 채 멈췄다.
//  모든 이관 조각의 DELETE, UPDATE 는 WHERE 를 가져야 한다(키 칸 조건, 예: user_id > 0, id > 0).
test('안전 갱신 모드: 이관 조각의 DELETE, UPDATE 에는 모두 WHERE 가 있다(1175 방지)', () => {
  const dir = fileURLToPath(new URL('../db/deploy/migrations/', import.meta.url));
  const bad = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql'))) {
    const body = readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    //  문장(; 단위)마다 본다. 동적 SQL(SET @s := IF(@go, 'DELETE FROM x', 'DO 0'))도 한 문장이다.
    for (const st of body.replace(/ON DUPLICATE KEY UPDATE|ON (UPDATE|DELETE) (RESTRICT|CASCADE|SET NULL|NO ACTION|CURRENT_TIMESTAMP)/gi, '').split(';')) {
      if (/\b(DELETE\s+FROM|UPDATE)\s+[`\w]/i.test(st) && !/\bWHERE\b/i.test(st)) bad.push(f + ': ' + st.replace(/\s+/g, ' ').trim().slice(0, 90));
    }
  }
  assert.deepStrictEqual(bad, [], 'WHERE 없는 DELETE/UPDATE:\n' + bad.join('\n'));
});

// ══ v22 일간보고 과제별 줄(docs/DB-V22-REPORT-HOURS.md, 2026-11-06) ═══════════════════════════════
//  흉내 실행은 순서 오류(FK 받침 색인 1553, FK 칸 1828, 이미 있는 것 1060/1061/3822, 없는 것 1091/3821)를 MySQL 규칙대로 낸다.
//  그래도 실제 MySQL 8.4 리허설(tools/db-rehearsal/rehearse-v22.mjs)을 대신하지 않는다.
const V22_FRAG_NAME = 'v22-report-hours.sql';
const V22_FRAG = readText(join(FRAG_DIR, V22_FRAG_NAME));
//  21 출발: 주간 줄 다섯과 개인 과제(같은 사람의 같은 이름 둘, 대소문자만 다른 이름, 다른 사람의 같은 이름)
const RH_CATS21 = [
  { user_id: 1, uid: 'c-11111111-1111-4111-8111-111111111111', source: 'local', name: '사내 교육' },
  { user_id: 1, uid: 'c-22222222-2222-4222-8222-222222222222', source: 'local', name: '중복 과제' },
  { user_id: 1, uid: 'c-33333333-3333-4333-8333-333333333333', source: 'local', name: '중복 과제' },
  { user_id: 1, uid: 'c-44444444-4444-4444-8444-444444444444', source: 'local', name: 'alpha' },
  { user_id: 2, uid: 'c-55555555-5555-4555-8555-555555555555', source: 'local', name: '사내 교육' },
  { user_id: 1, uid: 'db-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', source: 'db', name: '가상 과제 하나' },
];
const PU = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RH_ROWS21 = () => [
  { user_id: 1, period_start: '2026-10-26', line_no: 0, task_name: '가상 과제 하나', project_uid: PU },   // 공식 과제 줄
  { user_id: 1, period_start: '2026-10-26', line_no: 1, task_name: '사내 교육', project_uid: null },       // 이름이 같은 개인 과제 하나
  { user_id: 1, period_start: '2026-10-26', line_no: 2, task_name: '중복 과제', project_uid: null },       // 같은 이름 둘: 채우지 않는다
  { user_id: 1, period_start: '2026-10-26', line_no: 3, task_name: 'Alpha', project_uid: null },           // 대소문자만 다르다(_bin): 채우지 않는다
  { user_id: 1, period_start: '2026-10-26', line_no: 4, task_name: '없는 과제', project_uid: null },       // 같은 이름 없음
  { user_id: 2, period_start: '2026-10-26', line_no: 0, task_name: '사내 교육', project_uid: null },       // 다른 사람: 그 사람의 과제로
  { user_id: 1, period_start: '2026-10-26', line_no: 5, task_name: '사내 교육 ', project_uid: null },      // 끝 공백만 다르다(_bin 은 PAD SPACE): 글자 수까지 보아 채우지 않는다
];
const RH_FILLED = ['db-' + PU, RH_CATS21[0].uid, null, null, null, RH_CATS21[4].uid, null];
const at21Weekly = () => { const x = S.at(21); x.rh = RH_V21(); x.rh.crwh.rows = RH_ROWS21(); x.rh.cats = RH_CATS21.map((c) => ({ ...c })); return x; };
//  정본에서 표 하나의 CREATE 본문을 읽는다
const canonBody = (t) => {
  const m = new RegExp(`\\nCREATE TABLE ${t} \\(\\n([\\s\\S]*?)\\n\\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\\s+COMMENT='((?:[^']|'')*)';`).exec(CANON_CAL);
  assert.ok(m, `정본에서 ${t} 정의를 찾지 못했다(판정 불가)`);
  return { body: m[1], comment: m[2].replace(/''/g, "'") };
};
//  정본 정의에서 흉내 실행기와 같은 모양(열의 COLUMN_TYPE, NULL 허용, 콜레이션, 색인, FK, CHECK)을 읽는다
const TYPE_OF = { 'SMALLINT UNSIGNED': 'smallint unsigned', DATE: 'date', 'VARCHAR(200)': 'varchar(200)', 'VARCHAR(80)': 'varchar(80)', 'CHAR(36)': 'char(36)',
  'DECIMAL(4,2)': 'decimal(4,2)', 'DECIMAL(5,2)': 'decimal(5,2)', MEDIUMTEXT: 'mediumtext', 'VARCHAR(2)': 'varchar(2)', TINYINT: 'tinyint', 'DATETIME(3)': 'datetime(3)', 'INT UNSIGNED': 'int unsigned' };
const TEXTISH = (ty) => /^(varchar|char|mediumtext)/.test(ty);
const canonShape = (t) => {
  const { body, comment } = canonBody(t);
  const lines = body.split('\n').map((l) => l.replace(/\s+--.*$/, '')).filter((l) => !/^\s*--/.test(l) && l.trim());
  const cols = [], idx = {}, fks = {}, checks = {};
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim().replace(/,$/, '');
    let m;
    if ((m = /^PRIMARY KEY \(([^)]*)\)/.exec(l))) { idx.PRIMARY = m[1].split(',').map((x) => x.trim()); continue; }
    if ((m = /^KEY (\w+) \(([^)]*)\)/.exec(l))) { idx[m[1]] = m[2].split(',').map((x) => x.trim()); continue; }
    if ((m = /^CONSTRAINT (\w+) FOREIGN KEY \(([^)]*)\)/.exec(l))) {
      const rest = (l + ' ' + (lines[i + 1] || '').trim()).replace(/,$/, '');
      const r = /REFERENCES (\w+) \([^)]*\) ON DELETE (\w+) ON UPDATE (\w+)/.exec(rest);
      fks[m[1]] = { cols: m[2].split(',').map((x) => x.trim()), ref: `${r[1]}:${r[2]}:${r[3]}` };
      continue;
    }
    if ((m = /^CONSTRAINT (\w+) CHECK \((.*)\)$/.exec(l))) { checks[m[1]] = m[2]; continue; }
    if ((m = /^(\w+)\s+(SMALLINT UNSIGNED|INT UNSIGNED|DECIMAL\(\d,\d\)|VARCHAR\(\d+\)|CHAR\(\d+\)|MEDIUMTEXT|DATETIME\(3\)|DATE|TINYINT)(?=[\s,]|$)(.*)$/.exec(l))) {
      const ty = TYPE_OF[m[2]];
      const coll = /COLLATE (\w+)/.exec(m[3]);
      cols.push({ name: m[1], type: ty, nullable: !/NOT NULL/.test(m[3].replace(/COMMENT '(?:[^']|'')*'/, '')), coll: TEXTISH(ty) ? (coll ? coll[1] : 'utf8mb4_0900_ai_ci') : null });
    }
  }
  return { cols, idx, fks, checks, comment };
};
//  조각에서 PREPARE 로 실행되는 ALTER 한 문장의 글자(두 겹 따옴표를 푼 것)
const fragAlter = (re) => { const m = re.exec(V22_FRAG); assert.ok(m, `v22 조각에 ${re} 가 없다`); return m[1].replace(/''/g, "'"); };

checks.v22Upgraded = (sql) => {
  const db = open(at21Weekly());
  const r = db.run(sql);
  assert.ok(r.ok, `21 에서 22 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
  //  끝까지 올린다(v23 도 돈다, 2026-11-19). v22 의 몫만 아래에서 본다.
  assert.strictEqual(db.meta().db_structure_version, String(APP), `21 에서 올렸는데 구조 번호가 ${APP} 이 아니다`);
  const want = RH_V22();
  for (const k of ['crh', 'crd']) assert.deepStrictEqual(db.rh[k], want[k], `${k} 모양이 정본(22)과 다르다: ${JSON.stringify(db.rh[k])}`);
  assert.deepStrictEqual(db.rh.crwh.cols, want.crwh.cols, '주간 줄 표의 열이 정본(22)과 다르다');
  assert.deepStrictEqual(db.rh.crwh.idx, want.crwh.idx, '주간 줄 표의 색인이 정본(22)과 다르다');
  assert.deepStrictEqual(db.rh.old, [], `지울 표가 남았다: ${db.rh.old}`);
  assert.ok(RH_OLD_TABLES.every((t) => !db.hasTable(t)), '지울 표가 information_schema 에 남았다');
  //  주간 줄 채우기: 공식 과제는 db-<uid>, 개인 과제는 같은 사람의 글자까지 같은 이름이 하나뿐일 때만
  assert.deepStrictEqual(db.rh.crwh.rows.map((x) => x.cat_uid), RH_FILLED, `주간 줄 cat_uid 채우기가 다르다: ${JSON.stringify(db.rh.crwh.rows)}`);
  assert.strictEqual(db.rh.crwh.rows.length, RH_ROWS21().length, '주간 줄 수가 바뀌었다');
  assert.deepStrictEqual(db.rh.crwh.rows.map((x) => x.task_name), RH_ROWS21().map((x) => x.task_name), '주간 줄의 과제 이름이 바뀌었다');
  //  순서: 옛 줄 지우기, FK, 색인, 칸, 시간 제약(지우고 만들기), 칸 다섯, 색인 셋, 표 설명, 채우기, 표 셋 지우기
  const order = ['rh:crh.rows', 'rh:crh.fk.fk_crh_cat', 'rh:crh.idx.idx_crh_cat', 'rh:crh.col.cat_no', 'rh:crh.check.chk_crh_hours',
    'rh:crh.col.cat_uid', 'rh:crh.col.project_uid', 'rh:crh.col.body', 'rh:crd.col.memo', 'rh:crwh.col.cat_uid',
    'rh:crh.idx.ix_crh_project', 'rh:crh.idx.ix_crh_cat', 'rh:crwh.idx.ix_crwh_cat', 'rh:crh.comment', 'rh:crwh.fill.db', 'rh:crwh.fill.local',
    'rh:drop.cal_task_hours', 'rh:drop.cal_migration_log', 'rh:drop.cal_user_pref'];
  const ks = db.writes.filter((w) => w.k.startsWith('rh:')).map((w) => w.k);
  assert.deepStrictEqual(ks.filter((k, i) => ks.indexOf(k) === i), order, `v22 의 바꾸는 순서가 다르다: ${ks.join(', ')}`);
  assert.deepStrictEqual(db.writes.filter((w) => w.k === 'rh:crh.check.chk_crh_hours').map((w) => w.v), ['drop', 'add'], '시간 제약을 지우고 다시 만드는 두 문장이 아니다');
  assert.ok(ks.indexOf('rh:drop.cal_task_hours') > ks.indexOf('rh:crwh.fill.local'), '표 셋 지우기가 검증(채우기 뒤) 앞에 있다');
  assert.strictEqual(db.writes.find((w) => w.k === 'rh:crh.rows')?.v, '-3', '일간 옛 줄 셋을 지우지 않았다');
  //  다시 돌려도 바뀌는 것이 없다
  const n = db.writes.length, shape = db.state();
  assert.ok(db.run(sql).ok, '21 에서 올린 뒤 다시 돌리면 끝나야 한다');
  assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
  assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
};
//  v22 검증: 같은 이름의 다른 모양(칸, 콜레이션, 색인)이 이미 있으면 닫힌 채 멈추고, 구조 번호를 올리지 않고, 지울 표 셋을 지우지 않는다
checks.v22Verify = (sql, label, mk, re = /v22 조각 검증 실패/) => {
  const db = open(mk());
  const r = db.run(sql);
  assert.ok(!r.ok && re.test(r.stop || ''), `${label}: v22 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
  assert.strictEqual(db.meta().db_updating, '1', `${label}: v22 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
  assert.strictEqual(db.meta().db_structure_version, '21', `${label}: v22 검증에서 멈췄는데 구조 번호가 올라갔다`);
  assert.deepStrictEqual([...db.rh.old].sort(), [...RH_OLD_TABLES].sort(), `${label}: 검증에서 멈췄는데 지울 표를 지웠다(표 셋 지우기는 검증 뒤다)`);
  assertNoHalfOpen(db, stateOf(mk()), null, `v22 검증 멈춤(${label})`);
};
const rh21 = (label, patch) => [label, () => { const x = at21Weekly(); patch(x.rh); return x; }];
const ins = (cols, after, c) => cols.splice(cols.findIndex((x) => x.name === after) + 1, 0, c);
const V22_BAD_SHAPES = [
  rh21('일간 줄 cat_uid 가 대소문자 무시 콜레이션', (rh) => ins(rh.crh.cols, 'task_name', { name: 'cat_uid', type: 'varchar(80)', nullable: true, coll: 'utf8mb4_0900_ai_ci' })),
  rh21('일간 줄 cat_uid 가 NULL 을 막음', (rh) => ins(rh.crh.cols, 'task_name', { name: 'cat_uid', type: 'varchar(80)', nullable: false, coll: 'utf8mb4_bin' })),
  rh21('일간 줄 body 가 TEXT', (rh) => ins(rh.crh.cols, 'hours', { name: 'body', type: 'text', nullable: true, coll: 'utf8mb4_0900_ai_ci' })),
  rh21('일간 줄 body 자리가 다름(맨 앞 칸 뒤)', (rh) => ins(rh.crh.cols, 'user_id', { name: 'body', type: 'mediumtext', nullable: true, coll: 'utf8mb4_0900_ai_ci' })),
  rh21('project.uid 콜레이션이 일간 줄 project_uid 와 다름', (rh) => { rh.projectUidColl = 'utf8mb4_bin'; }),
  rh21('일간 줄 표에 모르는 색인이 더 있음', (rh) => { rh.crh.idx.ix_other = ['user_id', 'hours']; }),
  rh21('같은 이름의 ix_crh_cat 이 다른 칸', (rh) => { rh.crh.idx.ix_crh_cat = ['user_id', 'task_name']; }),
  rh21('일간 줄 표에 다른 FK 가 더 있음', (rh) => { rh.crh.fks.fk_other = { cols: ['user_id', 'work_date'], ref: 'cal_report_daily:RESTRICT:RESTRICT' }; }),
  rh21('fk_crh_daily 가 RESTRICT', (rh) => { rh.crh.fks.fk_crh_daily.ref = 'cal_report_daily:RESTRICT:RESTRICT'; }),
  rh21('일간보고 memo 가 맨 끝', (rh) => { rh.crd.cols.push({ name: 'memo', type: 'mediumtext', nullable: true, coll: 'utf8mb4_0900_ai_ci' }); }),
  rh21('일간보고 memo 가 TEXT', (rh) => ins(rh.crd.cols, 'content', { name: 'memo', type: 'text', nullable: true, coll: 'utf8mb4_0900_ai_ci' })),
  rh21('주간 줄 cat_uid 가 대소문자 무시 콜레이션', (rh) => ins(rh.crwh.cols, 'task_name', { name: 'cat_uid', type: 'varchar(80)', nullable: true, coll: 'utf8mb4_0900_ai_ci' })),
  rh21('같은 이름의 ix_crwh_cat 이 다른 칸', (rh) => { rh.crwh.idx.ix_crwh_cat = ['user_id', 'task_name']; }),
];

test('배포SQL③r: 21 에서 22 로 올리면 일간 옛 줄이 지워지고 과제 번호 참조(FK, 색인, 칸)가 걷히고 새 칸, 색인, 시간 제약, 표 설명이 정본과 같아지며, 주간 줄 과제 id 가 규칙대로 채워지고 안 쓰는 표 셋이 지워진다. 다시 돌려도 그대로다', () =>
  checks.v22Upgraded(realSql()));
test('배포SQL③r2: v22 검증이 맞지 않으면(같은 이름의 다른 모양 칸, 콜레이션, 색인, FK) 닫힌 채 멈추고 구조 번호를 올리지 않으며 지울 표 셋도 그대로 둔다', () => {
  for (const [label, mk] of V22_BAD_SHAPES) checks.v22Verify(realSql(), label, mk);
});
test('배포SQL③r3: 21 에서 올리는 중(주간 줄과 개인 과제가 있는 DB) 어느 문장에서 실패해도 다시 돌리면 실패 없이 돌린 것과 같은 끝 상태가 된다', () =>
  checks.faults(realSql(), at21Weekly, APP, '21(주간 줄 있음)에서'));
test('배포SQL③r4: v22 조각의 칸, 색인, 시간 제약, 표 설명이 정본 schema-calendar.sql 과 글자까지 같고, 흉내 실행기의 22 모양(RH_V22)이 정본과 같다', () => {
  const crh = canonBody('cal_report_hours'), crd = canonBody('cal_report_daily'), crwh = canonBody('cal_report_weekly_hours');
  const line = (body, name) => { const m = new RegExp(`^  ${name} .*$`, 'm').exec(body); assert.ok(m, `정본에 ${name} 줄이 없다`); return m[0].trim().replace(/,$/, '').replace(/\s+/g, ' '); };
  const add = (t, c, after) => fragAlter(new RegExp(`SET @s := IF\\(@go AND @m_col = 0,\\n  'ALTER TABLE ${t} ADD COLUMN ((?:[^']|'')*) AFTER ${after}, ALGORITHM=INSTANT',\\n  'DO 0'\\);`));
  assert.strictEqual(add('cal_report_hours', 'cat_uid', 'task_name'), line(crh.body, 'cat_uid'), 'v22 의 cal_report_hours.cat_uid 가 정본과 다르다');
  assert.ok(add('cal_report_hours', 'cat_uid', 'task_name').startsWith('cat_uid '), 'v22 의 첫 칸 추가가 cat_uid 가 아니다');
  assert.strictEqual(fragAlter(/ADD COLUMN (project_uid (?:[^']|'')*) AFTER cat_uid, ALGORITHM=INSTANT/), line(crh.body, 'project_uid'), 'v22 의 cal_report_hours.project_uid 가 정본과 다르다');
  assert.strictEqual(fragAlter(/ALTER TABLE cal_report_hours ADD COLUMN (body (?:[^']|'')*) AFTER hours, ALGORITHM=INSTANT/), line(crh.body, 'body'), 'v22 의 cal_report_hours.body 가 정본과 다르다');
  assert.strictEqual(fragAlter(/ALTER TABLE cal_report_daily ADD COLUMN (memo (?:[^']|'')*) AFTER content, ALGORITHM=INSTANT/), line(crd.body, 'memo'), 'v22 의 cal_report_daily.memo 가 정본과 다르다');
  assert.strictEqual(fragAlter(/ALTER TABLE cal_report_weekly_hours ADD COLUMN (cat_uid (?:[^']|'')*) AFTER task_name, ALGORITHM=INSTANT/), line(crwh.body, 'cat_uid'), 'v22 의 cal_report_weekly_hours.cat_uid 가 정본과 다르다');
  for (const [t, body, ix] of [['cal_report_hours', crh.body, 'ix_crh_project'], ['cal_report_hours', crh.body, 'ix_crh_cat'], ['cal_report_weekly_hours', crwh.body, 'ix_crwh_cat']]) {
    const k = new RegExp(`^  KEY ${ix} \\(([^)]*)\\)`, 'm').exec(body);
    assert.ok(k, `정본 ${t} 에 KEY ${ix} 가 없다`);
    assert.ok(V22_FRAG.includes(`'ALTER TABLE ${t} ADD INDEX ${ix} (${k[1]})'`), `v22 의 ${ix} 가 정본(${k[1]})과 다르다`);
  }
  const ck = /CONSTRAINT chk_crh_hours CHECK \(([^\n]*)\)\n/.exec(crh.body + '\n');
  assert.ok(ck && V22_FRAG.includes(`'ALTER TABLE cal_report_hours ADD CONSTRAINT chk_crh_hours CHECK (${ck[1]})'`), 'v22 의 시간 제약 글이 정본과 다르다');
  assert.strictEqual(ck[1], 'hours >= 0 AND hours <= 24', '정본 시간 제약이 0 이상 24 이하가 아니다');
  assert.ok(V22_FRAG.includes(`'ALTER TABLE cal_report_hours COMMENT = ''${crh.comment.replace(/'/g, "''")}'''`), 'v22 의 표 설명이 정본과 다르다');
  assert.ok(V22_FRAG.includes(`TABLE_COMMENT = '${crh.comment}'`), 'v22 검증이 정본 표 설명을 보지 않는다');
  assert.strictEqual(crh.comment, CRH_COMMENT_V22, '흉내 실행기의 표 설명(CRH_COMMENT_V22)이 정본과 다르다');
  //  흉내 실행기의 22 모양이 정본에서 읽은 모양과 같다(열, 색인, FK, CHECK)
  const want = RH_V22();
  const sh = canonShape('cal_report_hours');
  assert.deepStrictEqual(sh.cols, want.crh.cols, `정본 cal_report_hours 의 열이 흉내 실행기(RH_V22)와 다르다: ${JSON.stringify(sh.cols)}`);
  assert.deepStrictEqual(sh.idx, want.crh.idx, '정본 cal_report_hours 의 색인이 흉내 실행기와 다르다');
  assert.deepStrictEqual(sh.fks, want.crh.fks, '정본 cal_report_hours 의 FK 가 흉내 실행기와 다르다');
  assert.deepStrictEqual(Object.keys(sh.checks), ['chk_crh_hours'], '정본 cal_report_hours 의 CHECK 가 chk_crh_hours 하나가 아니다');
  assert.deepStrictEqual(canonShape('cal_report_daily').cols, want.crd.cols, '정본 cal_report_daily 의 열이 흉내 실행기와 다르다');
  const wsh = canonShape('cal_report_weekly_hours');
  assert.deepStrictEqual(wsh.cols, want.crwh.cols, `정본 cal_report_weekly_hours 의 열이 흉내 실행기와 다르다: ${JSON.stringify(wsh.cols)}`);
  assert.deepStrictEqual(wsh.idx, want.crwh.idx, '정본 cal_report_weekly_hours 의 색인이 흉내 실행기와 다르다');
  //  검증의 기대 글자가 정본 칸 순서와 같다
  assert.ok(V22_FRAG.includes(`@m_hcols <=> '${want.crh.cols.map((c) => c.name).join(',')}'`), 'v22 검증의 일간 줄 칸 순서가 정본과 다르다');
  assert.ok(V22_FRAG.includes(`@m_wcols <=> '${want.crwh.cols.map((c) => c.name).join(',')}'`), 'v22 검증의 주간 줄 칸 순서가 정본과 다르다');
  //  지운 표 셋: 정본에 CREATE 가 없고 DROP TABLE IF EXISTS 줄은 남는다
  for (const t of RH_OLD_TABLES) {
    assert.ok(!new RegExp(`\\nCREATE TABLE ${t} \\(`).test(CANON_CAL), `정본에 지운 표 ${t} 의 CREATE 가 있다`);
    assert.ok(new RegExp(`\\nDROP TABLE IF EXISTS ${t};`).test(CANON_CAL), `정본에 지운 표 ${t} 의 DROP TABLE IF EXISTS 줄이 없다(옛 배포 DB 를 새로 깔 때 지우는 몫)`);
    assert.ok(V22_FRAG.includes(`'DROP TABLE IF EXISTS ${t}'`), `v22 가 ${t} 를 지우지 않는다`);
  }
  //  주간 줄 채우기 두 문장이 흉내 실행기의 글자(V22_FILL_DB, V22_FILL_LOCAL)와 같다(다르면 흉내 실행이 모르는 문장으로 실패한다)
  const fills = [...V22_FRAG.matchAll(/'(UPDATE cal_report_weekly_hours (?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'").replace(/\s+/g, ' '));
  assert.deepStrictEqual(fills, [V22_FILL_DB, V22_FILL_LOCAL], 'v22 의 주간 줄 채우기 문장이 흉내 실행기와 다르다');
  const code = V22_FRAG.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(!/\b(GRANT|REVOKE)\b/i.test(code), 'v22 조각이 권한을 주거나 거둔다(배포 SQL 금지)');
  assert.ok(!/INSERT\s+IGNORE/i.test(code), 'v22 조각이 INSERT IGNORE 를 쓴다');
});
//  안전 갱신 모드(Workbench 기본)에서 여러 표 UPDATE, DELETE 는 실행 계획에 따라 1175 로 멈출 수 있다. 바꾸는 문장은 한 표로만 쓴다.
//  v19 의 순서 채우기(UPDATE project p JOIN ...)는 0.2x 에서 이미 폐쇄망에 돌아간 조각이라 그대로 두고 예외로만 적는다(새 조각은 예외 없음).
const MULTI_TABLE_OK = new Set(['v19-project-order.sql']);
const multiTableWrites = (sql) => {
  const code = sql.replace(/^\s*--.*$/gm, '').replace(/\bON\s+(UPDATE|DELETE)\b/gi, 'ON _$1');   // FK 규칙(ON UPDATE CASCADE)은 문장이 아니다
  const out = [];
  //  UPDATE <표> [별칭] [, | JOIN] ...  또는 DELETE ... FROM ... JOIN / DELETE a, b FROM
  for (const m of code.matchAll(/\bUPDATE\s+`?\w+`?(?:\s+(?:AS\s+)?(?!SET\b)\w+)?\s*(?:,|(?:(?:INNER|LEFT|RIGHT|CROSS|STRAIGHT_)\s*)?JOIN\b)/gi)) out.push(m[0].replace(/\s+/g, ' '));
  for (const m of code.matchAll(/\bDELETE\b[^;']*?\bFROM\b[^;']*?\bJOIN\b/gi)) out.push(m[0].replace(/\s+/g, ' ').slice(0, 80));
  for (const m of code.matchAll(/\bDELETE\s+\w+\s*,\s*\w+\s+FROM\b/gi)) out.push(m[0]);
  return out;
};
test('배포SQL③r6: 이관 조각의 바꾸는 문장은 한 표 UPDATE, DELETE 뿐이다(여러 표 UPDATE, DELETE JOIN 은 안전 갱신 모드에서 1175 로 멈출 수 있다)', () => {
  //  검사기 자체: 잡아야 할 꼴과 잡지 말아야 할 꼴
  for (const bad of ["UPDATE cal_report_weekly_hours h JOIN (SELECT 1) c ON 1 SET h.cat_uid = 1 WHERE h.user_id > 0",
    'UPDATE project p\n     JOIN x o ON o.id = p.id SET p.a = 1', 'UPDATE a, b SET a.x = b.x WHERE a.id > 0', 'UPDATE t LEFT JOIN u ON 1 SET t.a = 1',
    'DELETE h FROM cal_report_hours h JOIN cal_category c ON 1 WHERE h.user_id > 0', 'DELETE a, b FROM a JOIN b ON 1']) {
    assert.ok(multiTableWrites(bad).length > 0, `검사기가 놓쳤다: ${bad}`);
  }
  for (const ok of ["UPDATE cal_report_weekly_hours h SET h.cat_uid = (SELECT MIN(c.uid) FROM cal_category c JOIN x ON 1) WHERE h.user_id > 0",
    "UPDATE cal_report_weekly_hours SET cat_uid = CONCAT('db-', project_uid) WHERE user_id > 0", 'DELETE FROM cal_report_hours WHERE user_id > 0',
    'SELECT COUNT(*) FROM information_schema.COLUMNS a JOIN information_schema.COLUMNS b ON 1']) {
    assert.deepStrictEqual(multiTableWrites(ok), [], `검사기가 잘못 잡았다: ${ok}`);
  }
  const files = readdirSync(FRAG_DIR).filter((f) => f.endsWith('.sql'));
  assert.ok(files.includes('v22-report-hours.sql'), '조각 목록을 읽지 못했다(판정 불가)');
  for (const f of files) {
    const found = multiTableWrites(readText(join(FRAG_DIR, f)));
    if (MULTI_TABLE_OK.has(f)) { assert.ok(found.length > 0, `${f} 의 예외가 이제 필요 없다(MULTI_TABLE_OK 에서 지울 것)`); continue; }
    assert.deepStrictEqual(found, [], `${f} 에 여러 표 UPDATE, DELETE 가 있다`);
  }
  //  v22 의 개인 과제 줄 채우기는 한 표 UPDATE 에 상관 부분 조회, 글자 수까지 같은 이름
  assert.ok(V22_FRAG.includes("'UPDATE cal_report_weekly_hours h SET h.cat_uid = (SELECT IF(COUNT(*) = 1, MIN(c.uid), NULL) FROM cal_category c WHERE"), 'v22 개인 과제 줄 채우기가 한 표 UPDATE 가 아니다');
  assert.ok(/CHAR_LENGTH\(c\.name\) = CHAR_LENGTH\(h\.task_name\)/.test(V22_FRAG), 'v22 채우기가 끝 공백만 다른 이름을 같다고 본다(_bin 은 PAD SPACE)');
});
test('배포SQL③r5: v22 의 바꾸는 단계는 순서가 강제된다(옛 줄 지우기, FK, 색인, 칸, CHECK 지우고 만들기, 칸 추가, 색인, 표 설명, 채우기, 검증, 표 셋 지우기, 구조 번호)', () => {
  const at = (needle) => { const i = V22_FRAG.indexOf(needle); assert.ok(i >= 0, `v22 조각에 ${needle} 가 없다`); return i; };
  const seq = ["'DELETE FROM cal_report_hours WHERE user_id > 0'", "'ALTER TABLE cal_report_hours DROP FOREIGN KEY fk_crh_cat'", "'ALTER TABLE cal_report_hours DROP INDEX idx_crh_cat'",
    "'ALTER TABLE cal_report_hours DROP COLUMN cat_no, ALGORITHM=INSTANT'", "'ALTER TABLE cal_report_hours DROP CHECK chk_crh_hours'", "'ALTER TABLE cal_report_hours ADD CONSTRAINT chk_crh_hours",
    "'ALTER TABLE cal_report_hours ADD COLUMN cat_uid", "'ALTER TABLE cal_report_hours ADD COLUMN project_uid", "'ALTER TABLE cal_report_hours ADD COLUMN body",
    "'ALTER TABLE cal_report_daily ADD COLUMN memo", "'ALTER TABLE cal_report_weekly_hours ADD COLUMN cat_uid", "ADD INDEX ix_crh_project", "ADD INDEX ix_crh_cat", "ADD INDEX ix_crwh_cat",
    "'ALTER TABLE cal_report_hours COMMENT", "'UPDATE cal_report_weekly_hours SET cat_uid", "'UPDATE cal_report_weekly_hours h SET h.cat_uid = (SELECT IF(COUNT(*) = 1", "`중단: v22 조각 검증 실패 - 일간 줄 표의 칸",
    "`중단: v22 조각 검증 실패 - 주간 줄 표의", "'DROP TABLE IF EXISTS cal_task_hours'", "UPDATE cal_schema_meta SET v = '22'"];
  const pos = seq.map(at);
  for (let k = 1; k < pos.length; k++) assert.ok(pos[k - 1] < pos[k], `v22 의 순서가 틀렸다: ${seq[k - 1]} 가 ${seq[k]} 보다 뒤다`);
});
test('변이R40: v22 가 FK 보다 색인을 먼저 지우면 21 에서 올리는 배포가 멈춘다(MySQL 1553, ③r 실패)', () => {
  const sql = realSql();
  const a = sql.indexOf("SET @m_fk := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS");
  const b = sql.indexOf("SET @m_ix := (SELECT COUNT(*) FROM information_schema.STATISTICS\n               WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_report_hours' AND INDEX_NAME = 'idx_crh_cat');");
  const c = sql.indexOf("--    FK 를 ALTER 로 더한 DB 에서는");
  assert.ok(a >= 0 && b > a && c > b, '변이 준비 실패: v22 의 FK, 색인 단계를 찾지 못했다');
  const bad = sql.slice(0, a) + sql.slice(b, c) + sql.slice(a, b) + sql.slice(c);
  assert.throws(() => checks.v22Upgraded(bad), /1553|끝나지 않는다/);
});
test('변이R41: v22 가 옛 색인을 지우지 않으면 검증에서 멈춘다(③r 실패)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_ix > 0, 'ALTER TABLE cal_report_hours DROP INDEX idx_crh_cat'", "SET @s := IF(0, 'ALTER TABLE cal_report_hours DROP INDEX idx_crh_cat'");
  assert.throws(() => checks.v22Upgraded(bad), /끝나지 않는다/);
});
test('변이R42: v22 가 옛 일간 줄을 지우지 않으면 검증에서 멈춘다(③r 실패)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go, 'DELETE FROM cal_report_hours WHERE user_id > 0'", "SET @s := IF(0, 'DELETE FROM cal_report_hours WHERE user_id > 0'");
  assert.throws(() => checks.v22Upgraded(bad), /끝나지 않는다/);
});
test('변이R43: v22 가 시간 제약을 있는지 보지 않고 지우면 중간 실패 뒤 재실행이 멈춘다(③r3 실패, MySQL 3821)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_ck = 1 AND @m_cknew = 0, 'ALTER TABLE cal_report_hours DROP CHECK", "SET @s := IF(@go, 'ALTER TABLE cal_report_hours DROP CHECK");
  assert.throws(() => checks.faults(bad, at21Weekly, APP, '21 에서'), /다시 돌려도 끝나지 않는다|3821/);
});
test('변이R44: v22 가 칸을 있는지 보지 않고 더하면 중간 실패 뒤 재실행이 멈춘다(③r3 실패, MySQL 1060)', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go AND @m_col = 0,\n  'ALTER TABLE cal_report_hours ADD COLUMN body", "SET @s := IF(@go,\n  'ALTER TABLE cal_report_hours ADD COLUMN body");
  assert.throws(() => checks.faults(bad, at21Weekly, APP, '21 에서'), /다시 돌려도 끝나지 않는다|1060/);
});
test('변이R45: v22 의 검증을 끄면(같은 이름의 다른 모양) ③r2 가 실패한다', () => {
  const bad = mutate(mutate(mutate(mutate(realSql(),
    "SET @g := IF(NOT @go OR (@m_hcols <=>", "SET @g := IF(1 OR (@m_hcols <=>"),
    "SET @g := IF(NOT @go OR (@m_hfk = 1", "SET @g := IF(1 OR (@m_hfk = 1"),
    "SET @g := IF(NOT @go OR (@m_dm = 1", "SET @g := IF(1 OR (@m_dm = 1"),
    "SET @g := IF(NOT @go OR (@m_wcols <=>", "SET @g := IF(1 OR (@m_wcols <=>");
  for (const [label, mk] of V22_BAD_SHAPES) assert.throws(() => checks.v22Verify(bad, label, mk), /멈추지 않았다/, `검증을 꺼도 ${label} 에서 멈췄다`);
});
test('변이R46: v22 가 표 셋을 검증 앞에서 지우면 검증에서 멈춘 DB 에 지운 표가 없다(③r2 실패)', () => {
  const sql = realSql();
  const a = sql.indexOf("SET @s := IF(@go, 'DROP TABLE IF EXISTS cal_task_hours', 'DO 0');");
  const b = sql.indexOf('SET @m_old := (SELECT COUNT(*) FROM information_schema.TABLES');
  const c = sql.indexOf('-- 9) 검증(information_schema)');
  assert.ok(c > 0 && a > c && b > a, '변이 준비 실패: v22 의 표 셋 지우기를 찾지 못했다');
  const bad = sql.slice(0, c) + sql.slice(a, b) + sql.slice(c, a) + sql.slice(b);
  assert.throws(() => checks.v22Verify(bad, V22_BAD_SHAPES[0][0], V22_BAD_SHAPES[0][1]), /지울 표를 지웠다/);
});
test('변이R47: v22 가 개인 과제 줄을 채우지 않으면 ③r 이 실패한다', () => {
  const bad = mutate(realSql(), "SET @s := IF(@go,\n  'UPDATE cal_report_weekly_hours h SET", "SET @s := IF(0,\n  'UPDATE cal_report_weekly_hours h SET");
  assert.throws(() => checks.v22Upgraded(bad), /cat_uid 채우기가 다르다/);
});

// ══ 판 데이터 단계(db/deploy/data, DB-RELEASE-OPS §5.4, 2026-11-12) ═══════════════════════════════
//  구조는 그대로 두고 그 판에서 한 번만 값을 고친다. 첫 데이터 단계는 0.28.0 의 순서 고정(0.27.0 화면 순서로 sort_order 다시 매기기).
//  흉내 실행기는 창 함수를 모른다. 실제 MySQL 8.4 리허설(개발 DB 사본, --safe-updates, 재실행)은 DB-RELEASE-OPS §5.4 에 적었다.
const DATA_DIR = join(ROOT, 'db', 'deploy', 'data');
const DATA_FILES = readdirSync(DATA_DIR).filter((f) => f.endsWith('.sql')).sort();
const ORD028 = '0.28.0-item-order.sql';
const dataCode = (t) => t.replace(/\r\n/g, '\n').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
const dataStatements = (t) => dataCode(t).replace(/ON\s+DUPLICATE\s+KEY\s+UPDATE/gi, 'ON_DUP').split(';').map((x) => x.trim()).filter(Boolean);
let _sql028 = null;
const sql028 = () => {
  if (_sql028 === null) {
    const r = gen(FRAG_DIR, APP, { version: '0.28.0' });
    assert.strictEqual(r.code, 0, `0.28.0 배포 SQL 을 만들지 못했다(exit ${r.code}): ${r.log}`);
    _sql028 = r.sql;
  }
  return _sql028;
};

test('데이터 단계a: 0.28.0 순서 고정은 0.28.0 을 만들 때만 들어가고, 끝 확인 뒤 열기 트랜잭션 앞에 자리한다', () => {
  assert.ok(DATA_FILES.includes(ORD028), `${ORD028} 가 없다(판정 불가)`);
  const sql = sql028();
  const at = (needle, from = 0) => { const i = sql.indexOf(needle, from); assert.ok(i >= 0, `0.28.0 SQL 에 ${needle} 가 없다`); return i; };
  const endCheck = at('`중단: 끝 확인 실패');
  const head = at('--  4.5) 판 데이터 단계(0.28.0 에서 한 번)');
  const body = at(`-- ---------- 데이터 단계 ${ORD028} (0.28.0) ----------`);
  const reset = at('SET @data_go := 0;', body);
  const open = at("START TRANSACTION;\nUPDATE cal_schema_meta SET v = '0.28.0'");
  assert.ok(endCheck < head && head < body && body < reset && reset < open, '데이터 단계가 끝 확인과 열기 사이에 있지 않다');
  assert.strictEqual(sql.split('-- @data version=0.28.0').length - 1, 1, '데이터 단계가 한 번만 들어가야 한다');
  //  다른 판에는 없다(끝 확인과 열기 사이 모양도 예전 그대로). 0.29.0 은 자기 데이터 단계(과제 묶음)가 있어 데이터 단계e 가 본다
  for (const v of ['0.27.0', '0.28.1', '0.29.1', VER]) {
    const r = v === VER ? { code: 0, sql: realSql() } : gen(FRAG_DIR, APP, { version: v });
    assert.strictEqual(r.code, 0, `${v} 배포 SQL 을 만들지 못했다`);
    assert.ok(!r.sql.includes('@data_go') && !r.sql.includes('4.5) 판 데이터 단계'), `${v} 배포 SQL 에 0.28.0 데이터 단계가 들어갔다`);
    assert.ok(r.sql.includes('DEALLOCATE PREPARE _g;\n\n-- =====================================================================\n--  5) 열기'), `${v}: 끝 확인과 열기 사이 모양이 예전과 다르다`);
  }
});

test('데이터 단계b: 감싸개가 app_latest_version 을 숫자로 견주어 @data_go 를 정한다(빈 값은 낮음, 모양이 아니면 멈춤)', () => {
  const sql = sql028();
  assert.ok(sql.includes("SET @r_lv := (SELECT v FROM cal_schema_meta WHERE k = 'app_latest_version');"), '지금 app_latest_version 을 읽지 않는다');
  assert.ok(sql.includes("SET @g := IF(COALESCE(@r_lv, '') = '' OR @r_lv REGEXP '^[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,3}$', 'DO 0',"), '버전 모양 확인이 없다');
  const gate = "SET @data_go := IF(COALESCE(@r_lv, '') = '' OR\n  CAST(SUBSTRING_INDEX(@r_lv, '.', 1) AS UNSIGNED) * 1000000\n  + CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(@r_lv, '.', 2), '.', -1) AS UNSIGNED) * 1000\n  + CAST(SUBSTRING_INDEX(@r_lv, '.', -1) AS UNSIGNED) < 28000, 1, 0);";
  assert.ok(sql.includes(gate), '0.28.0 판 문(숫자 비교 < 28000)이 없다');
  //  문의 뜻을 JS 로 따라 해 본다(글자 비교였다면 '0.100.0' < '0.28.0' 이 참이 된다)
  const num = (v) => { const [a, b, c] = v.split('.').map(Number); return a * 1000000 + b * 1000 + c; };
  for (const [v, go] of [['', 1], ['0.27.0', 1], ['0.27.99', 1], ['0.9.0', 1], ['0.28.0', 0], ['0.28.1', 0], ['0.100.0', 0], ['1.0.0', 0]]) {
    assert.strictEqual(v === '' || num(v) < 28000 ? 1 : 0, go, `${v || '빈 값'} 의 판정이 다르다`);
  }
});

test('데이터 단계c: 데이터 파일의 바꾸는 문장은 모두 @data_go 조건이고, UPDATE 는 한 표에 키 칸 WHERE 다(1175, 1093 방지)', () => {
  assert.ok(DATA_FILES.length >= 1, '데이터 단계 파일이 없다(판정 불가)');
  for (const f of DATA_FILES) {
    const t = readText(join(DATA_DIR, f));
    assert.ok(/^-- @data version=\d+\.\d+\.\d+\n/.test(t.replace(/\r\n/g, '\n')), `${f}: 첫 줄이 '-- @data version=X.Y.Z' 가 아니다`);
    for (const st of dataStatements(t)) {
      if (/\b(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(st)) assert.ok(/@data_go = 1/.test(st), `${f}: @data_go 조건이 없는 바꾸는 문장: ${st.slice(0, 80)}`);
      //  맨 바깥 WHERE(마지막 줄)에 키 칸 조건
      if (/^(UPDATE|DELETE)\b/i.test(st)) assert.ok(/\n\s*WHERE\s+(\w+\.)?user_id > 0 AND @data_go = 1$/.test(st), `${f}: 키 칸 WHERE(user_id > 0)가 없다: ${st.slice(0, 80)}`);
    }
    assert.deepStrictEqual(multiTableWrites(t), [], `${f} 에 여러 표 UPDATE, DELETE 가 있다`);
    assert.ok(!/@r_|\bdb_updating\b|cal_schema_meta|\b(CREATE|ALTER|DROP|RENAME|TRUNCATE|DELIMITER|PROCEDURE|FUNCTION|TRIGGER|GRANT)\b/i.test(dataCode(t)), `${f}: 데이터 단계에 금지 문장이 있다`);
  }
  //  0.28.0 순서 고정: 같은 표의 rev 세기와 다시 매기기가 같은 순서식이고, 그 끝은 부팅 조회와 같은 sort_order, uid
  const t = readText(join(DATA_DIR, ORD028)).replace(/\r\n/g, '\n');
  const orders = (tbl) => [...dataCode(t).matchAll(/ORDER BY ([^;]*?\buid) *\) - 1 AS rn\s+FROM (\w+)\)/g)].filter((m) => m[2] === tbl).map((m) => m[1].replace(/\s+/g, ' '));
  const ENTRY_ORDER = "(all_day <> 0) DESC, COALESCE(DATE_FORMAT(start_time, '%H:%i'), '99:99'), created_at, sort_order, uid";
  const TODO_ORDER = "(prio = 'high') DESC, (done <> 0), created_at, sort_order, uid";
  assert.deepStrictEqual(orders('cal_entry'), [ENTRY_ORDER, ENTRY_ORDER], '일정 순서식이 rev 세기와 다시 매기기에서 다르거나 0.27.0 entrySort 와 다르다');
  assert.deepStrictEqual(orders('cal_todo'), [TODO_ORDER, TODO_ORDER], '할 일 순서식이 rev 세기와 다시 매기기에서 다르거나 0.27.0 todoZoneCmp 와 다르다');
  //  순서: 한 트랜잭션 안에서 rev 올리기(바꾸기 전에 센다), 일정, 할 일
  const seq = ['START TRANSACTION;', 'INSERT INTO cal_user_rev (user_id, rev)', 'ON DUPLICATE KEY UPDATE rev = rev + 1;', 'UPDATE cal_entry e', 'UPDATE cal_todo t', 'COMMIT;'];
  const pos = seq.map((n) => { const i = t.indexOf(n); assert.ok(i >= 0, `${ORD028} 에 ${n} 가 없다`); return i; });
  for (let k = 1; k < pos.length; k++) assert.ok(pos[k - 1] < pos[k], `${ORD028} 의 순서가 틀렸다: ${seq[k - 1]} 가 ${seq[k]} 보다 뒤다`);
  //  다시 매기기는 창 함수 파생 표(병합되지 않아 1093 이 없다)를 실제 기본 키로 짝짓는다
  assert.ok(t.includes('WHERE r.user_id = e.user_id AND r.entry_no = e.entry_no)'), '일정 다시 매기기가 기본 키(user_id, entry_no)로 짝짓지 않는다');
  assert.ok(t.includes('WHERE r.user_id = t.user_id AND r.todo_no = t.todo_no)'), '할 일 다시 매기기가 기본 키(user_id, todo_no)로 짝짓지 않는다');
  const schema = readText(join(ROOT, 'db', 'deploy', 'schema-calendar.sql'));
  assert.ok(/CREATE TABLE cal_entry \([\s\S]*?PRIMARY KEY \(user_id, entry_no\)/.test(schema) && /CREATE TABLE cal_todo \([\s\S]*?PRIMARY KEY \(user_id, todo_no\)/.test(schema), '정본의 기본 키가 바뀌었다(데이터 단계의 짝짓기를 다시 볼 것)');
});

test('데이터 단계d: 규칙을 어긴 데이터 파일은 -CheckOnly 에서도 종료코드 3 과 꼬리표로 멈춘다', () => {
  const good = readText(join(DATA_DIR, ORD028)).replace(/\r\n/g, '\n');
  const okDir = join(TMP, `data-${++seq}`); mkdirSync(okDir); writeFileSync(join(okDir, ORD028), good, 'utf8');
  const ok = gen(FRAG_DIR, APP, { checkOnly: true, dataDir: okDir });
  assert.strictEqual(ok.code, 0, `규칙을 지킨 데이터 파일을 거부했다: ${ok.log}`);
  const tail = (s) => good + '\n' + s + '\n';
  const cases = [
    ['머리 없음', good.replace(/^-- @data version=0\.28\.0\n/, ''), 'BAD_DATA_HEADER'],
    ['머리 모양', good.replace('-- @data version=0.28.0', '-- @data version=0.28'), 'BAD_DATA_HEADER'],
    ['db_updating 쓰기', tail("UPDATE cal_schema_meta SET v = '0' WHERE k = 'db_updating' AND @data_go = 1;"), 'WRITES_UPDATING'],
    ['저장 프로그램', tail('DROP PROCEDURE IF EXISTS p;'), 'STORED_PROGRAM'],
    ['DELIMITER', tail('DELIMITER //'), 'STORED_PROGRAM'],
    ['감싸개 변수', tail('SET @r_lv := 0;'), 'USES_R_VAR'],
    ['meta 쓰기', tail("UPDATE cal_schema_meta SET v = '23' WHERE k = 'db_structure_version' AND @data_go = 1;"), 'WRITES_META'],
    ['구조 바꾸기', tail('ALTER TABLE cal_todo ADD COLUMN x INT;'), 'DATA_DDL'],
    ['세션 바꾸기', tail('SET SESSION sql_safe_updates = 0;'), 'DATA_DDL'],
    ['문 없는 UPDATE', tail('UPDATE cal_todo SET sort_order = 0 WHERE user_id > 0;'), 'NO_DATA_GATE'],
    ['문 스스로 정하기', tail('SET @data_go := 1;'), 'NO_DATA_GATE'],
    ['WHERE 없는 UPDATE', tail('UPDATE cal_todo SET sort_order = @data_go;'), 'NO_WHERE'],
    ['WHERE 없는 DELETE', tail('DELETE FROM cal_todo_day_note LIMIT @data_go;'), 'NO_WHERE'],
  ];
  for (const [label, body, tag] of cases) {
    assert.notStrictEqual(body, good, `변이 준비 실패: ${label}`);
    const d = join(TMP, `data-${++seq}`); mkdirSync(d); writeFileSync(join(d, ORD028), body, 'utf8');
    const r = gen(FRAG_DIR, APP, { checkOnly: true, dataDir: d });
    assert.strictEqual(r.code, 3, `${label}: 데이터 단계 규칙 위반을 잡지 못한다(exit ${r.code})`);
    assert.ok(r.log.includes(`[${tag}]`), `${label}: 꼬리표가 ${tag} 가 아니다: ${r.log}`);
  }
});

// ── 0.29.0(계획 판) 과제 묶음 순서(docs/CATEGORY-GROUPS.md §2) ────────────────────────────────────
//  ★ 판 번호는 배포 때 정한다. 실제 판이 다르면 파일 이름, 첫 줄 머리, 아래 GRP029 와 판 문 숫자를 함께 바꾼다.
//  cal_category.sort_order 를 사람마다 공식(source = 'db'), 일반, 휴가, 기타 순으로 다시 매긴다. 묶음 안은 sort_order, uid.
const GRP029 = '0.29.0-category-groups.sql';
const GRP_RANK = "(CASE WHEN source = 'db' THEN 0 WHEN TRIM(name) = '휴가' THEN 2 WHEN TRIM(name) = '기타' THEN 3 ELSE 1 END), sort_order, uid";
const grp029Text = () => readText(join(DATA_DIR, GRP029)).replace(/\r\n/g, '\n');
let _sql029 = null;
const sql029 = () => {
  if (_sql029 === null) {
    const r = gen(FRAG_DIR, APP, { version: '0.29.0' });
    assert.strictEqual(r.code, 0, `0.29.0 배포 SQL 을 만들지 못했다(exit ${r.code}): ${r.log}`);
    _sql029 = r.sql;
  }
  return _sql029;
};
const grpChecks = {
  //  같은 순서식이 rev 세기와 다시 매기기 둘 다에 있고, 한 트랜잭션 안에서 rev 먼저, 기본 키로 짝짓는다
  shape(t) {
    const orders = [...dataCode(t).matchAll(/ORDER BY ([^;]*?\buid) *\) - 1 AS rn\s+FROM (\w+)\)/g)].map((m) => [m[2], m[1].replace(/\s+/g, ' ').replace(/\( /g, '(')]);
    assert.deepStrictEqual(orders, [['cal_category', GRP_RANK], ['cal_category', GRP_RANK]], '과제 묶음 순서식이 rev 세기와 다시 매기기에서 다르거나 앱 규칙(공식, 일반, 휴가, 기타, 그다음 sort_order, uid)과 다르다: ' + JSON.stringify(orders));
    const seq = ['START TRANSACTION;', 'INSERT INTO cal_user_rev (user_id, rev)', 'WHERE x.sort_order <> x.rn', 'ON DUPLICATE KEY UPDATE rev = rev + 1;', 'UPDATE cal_category c', 'COMMIT;'];
    const pos = seq.map((n) => { const i = t.indexOf(n); assert.ok(i >= 0, `${GRP029} 에 ${n} 가 없다`); return i; });
    for (let k = 1; k < pos.length; k++) assert.ok(pos[k - 1] < pos[k], `${GRP029} 의 순서가 틀렸다: ${seq[k - 1]} 가 ${seq[k]} 보다 뒤다`);
    assert.ok(t.includes('WHERE r.user_id = c.user_id AND r.cat_no = c.cat_no)'), '과제 다시 매기기가 기본 키(user_id, cat_no)로 짝짓지 않는다');
    assert.ok(/WHERE d\.user_id > 0 AND @data_go = 1\nON DUPLICATE KEY UPDATE rev = rev \+ 1;/.test(t), 'rev 올리기에 키 칸 조건과 판 문이 없다');
  },
};
test('데이터 단계e: 0.29.0 과제 묶음은 0.29.0 을 만들 때만 들어가고(0.28.0 단계와 섞이지 않는다), 판 문은 < 29000', () => {
  assert.ok(DATA_FILES.includes(GRP029), `${GRP029} 가 없다(판정 불가)`);
  const sql = sql029();
  const at = (needle, from = 0) => { const i = sql.indexOf(needle, from); assert.ok(i >= 0, `0.29.0 SQL 에 ${needle} 가 없다`); return i; };
  const endCheck = at('`중단: 끝 확인 실패');
  const body = at(`-- ---------- 데이터 단계 ${GRP029} (0.29.0) ----------`);
  const reset = at('SET @data_go := 0;', body);
  const open = at("START TRANSACTION;\nUPDATE cal_schema_meta SET v = '0.29.0'");
  assert.ok(endCheck < body && body < reset && reset < open, '데이터 단계가 끝 확인과 열기 사이에 있지 않다');
  assert.strictEqual(sql.split('-- @data version=0.29.0').length - 1, 1, '0.29.0 데이터 단계가 한 번만 들어가야 한다');
  assert.ok(!sql.includes('-- @data version=0.28.0') && !sql.includes(ORD028), '0.29.0 배포 SQL 에 0.28.0 데이터 단계가 들어갔다');
  assert.ok(!sql028().includes(GRP029), '0.28.0 배포 SQL 에 0.29.0 데이터 단계가 들어갔다');
  assert.ok(sql.includes("  + CAST(SUBSTRING_INDEX(@r_lv, '.', -1) AS UNSIGNED) < 29000, 1, 0);"), '0.29.0 판 문(숫자 비교 < 29000)이 없다');
});
test('데이터 단계f: 0.29.0 과제 묶음 SQL 은 같은 순서식 둘, rev 먼저, 기본 키 짝짓기, 정본 칸(source, name, sort_order, uid)과 맞는다', () => {
  grpChecks.shape(grp029Text());
  const schema = readText(join(ROOT, 'db', 'deploy', 'schema-calendar.sql'));
  const tbl = /CREATE TABLE cal_category \(([\s\S]*?)\) ENGINE/.exec(schema);
  assert.ok(tbl, '정본에 cal_category 가 없다');
  assert.ok(/PRIMARY KEY \(user_id, cat_no\)/.test(tbl[1]), '정본 cal_category 의 기본 키가 바뀌었다(짝짓기를 다시 볼 것)');
  for (const col of ['source', 'name', 'sort_order', 'uid']) assert.ok(new RegExp('\\n\\s*' + col + '\\s').test(tbl[1]), `정본 cal_category 에 ${col} 칸이 없다`);
});
test('데이터 단계g: 0.29.0 SQL 의 순서는 앱의 부팅 정리(catGroupNormalize)와 같은 결과다(같은 이름 중복, 앞뒤 공백, 공식 이름 휴가 포함)', () => {
  //  앱 쪽: 부팅 조회 순서(sort_order, uid)로 받은 배열에 catGroupNormalize. SQL 쪽: CASE 묶음, sort_order, uid
  const app = readText(join(ROOT, 'task-calendar-prototype.html'));
  const fx = (n) => {
    const m = new RegExp('function ' + n + '\\(').exec(app); assert.ok(m, `앱에 ${n} 가 없다`);
    let d = 0;
    for (let j = app.indexOf('{', m.index); j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}' && --d === 0) return app.slice(m.index, j + 1); }
    throw new Error(n);
  };
  const names = /const DEFAULT_TASKS = (\[[^\n]*\]);/.exec(app);
  assert.ok(names, '앱의 DEFAULT_TASKS 를 찾지 못했다');
  const appNorm = new Function(`const DEFAULT_TASKS = ${names[1]}; const DEFAULT_TASK_NAMES = DEFAULT_TASKS.map(d => d.name);
    const catNameKey = c => String((c && c.name) || '').trim(); ${fx('catGroupRank')} ${fx('catGroupNormalize')} return (s) => { catGroupNormalize(s); return s.categories; };`)();
  const sqlRank = (r) => r.source === 'db' ? 0 : r.name.trim() === '휴가' ? 2 : r.name.trim() === '기타' ? 3 : 1;
  const byKey = (a, b) => (a.sort_order - b.sort_order) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
  const rows = [
    { uid: 'c-z', source: 'local', name: '기타', sort_order: 0 }, { uid: 'db-b', source: 'db', name: '휴가', sort_order: 1 },
    { uid: 'c-a', source: 'local', name: '알파', sort_order: 2 }, { uid: 'c-v', source: 'local', name: ' 휴가', sort_order: 3 },
    { uid: 'db-a', source: 'db', name: '공식', sort_order: 3 }, { uid: 'c-b', source: 'local', name: '베타', sort_order: 5 },
    { uid: 'c-v2', source: 'local', name: '휴가', sort_order: 6 }, { uid: 'c-e2', source: 'local', name: '기타 ', sort_order: 7 },
    { uid: 'c-c', source: 'local', name: '감마', sort_order: 7 },
  ];
  const asCats = (ids) => ids.map((id) => { const r = rows.find((x) => x.uid === id); return { id, name: r.name, source: r.source === 'db' ? 'db' : undefined }; });
  const viaApp = appNorm({ categories: asCats(rows.slice().sort(byKey).map((r) => r.uid)) }).map((c) => c.id);
  const viaSql = rows.slice().sort((a, b) => (sqlRank(a) - sqlRank(b)) || byKey(a, b)).map((r) => r.uid);
  assert.deepStrictEqual(viaSql, ['db-b', 'db-a', 'c-a', 'c-b', 'c-c', 'c-v', 'c-v2', 'c-z', 'c-e2'], 'SQL 순서 흉내가 기대와 다르다');
  assert.deepStrictEqual(viaApp, viaSql, '앱의 부팅 정리와 배포 SQL 의 묶음 순서가 다르다');
  //  한 번 더 돌려도 같다(앱 정리의 멱등)
  assert.deepStrictEqual(appNorm({ categories: asCats(viaApp) }).map((c) => c.id), viaApp, '앱 정리를 두 번 돌리면 결과가 다르다');
});
test('변이R60: 다시 매기기의 묶음 순서식에서 휴가 자리를 바꾸면 데이터 단계f 가 실패한다', () => {
  const t = grp029Text();
  const i = t.indexOf('UPDATE cal_category c');
  const bad = t.slice(0, i) + mutate(t.slice(i), "WHEN TRIM(name) = '휴가' THEN 2", "WHEN TRIM(name) = '휴가' THEN 4");
  assert.throws(() => grpChecks.shape(bad), /순서식이 rev 세기와 다시 매기기에서 다르거나/);
});
test('변이R61: rev 올리기를 다시 매기기 뒤로 보내면 데이터 단계f 가 실패한다', () => {
  const t = grp029Text();
  const a = t.indexOf('-- 1) 순서가 바뀌는 사람의'), b = t.indexOf('-- 2) 과제:'), c = t.indexOf('COMMIT;');
  const bad = t.slice(0, a) + t.slice(b, c) + t.slice(a, b) + t.slice(c);
  assert.throws(() => grpChecks.shape(bad), /순서가 틀렸다/);
});
test('변이R62: 0.29.0 데이터 파일의 UPDATE 에서 키 칸 WHERE 를 빼면 조립기가 종료코드 3 으로 멈춘다', () => {
  const good = grp029Text();
  const bad = mutate(good, ' WHERE c.user_id > 0 AND @data_go = 1;', ';');
  const d = join(TMP, `data-${++seq}`); mkdirSync(d); writeFileSync(join(d, GRP029), bad, 'utf8');
  const r = gen(FRAG_DIR, APP, { checkOnly: true, dataDir: d });
  assert.strictEqual(r.code, 3, `키 칸 WHERE 없는 과제 다시 매기기를 잡지 못한다(exit ${r.code})`);
  assert.ok(/\[(NO_WHERE|NO_DATA_GATE)\]/.test(r.log), `꼬리표가 다르다: ${r.log}`);
});

// ══ v23 과제 일정 결과와 참여자(docs/PC-EVENT-INLINE.md, 2026-11-19) ═══════════════════════════════
//  22 에서 올리면 cal_project_event 의 memo 뒤에 결과 칸 셋이 정본 모양(형, NULL 허용, 기본값, 자리)으로 생기고, 참여자 표가 정본 모양의 빈 표로 생긴다.
//  구조 번호가 23 이 되고 다시 돌려도 바뀌는 것이 없다. 실패 주입 뒤 재실행은 ③g(한 칸 앞에서)와 ③e(13 에서)가 본다.
checks.v23Added = (sql) => {
  const db = open(S.at(22));
  assert.ok(!db.hasTable(EM_TABLE), '출발 상태(22)에 참여자 표가 이미 있다(판정 불가)');
  assert.ok(!db.defs.cal_project_event.list.some((c) => c.name === 'result'), '출발 상태(22)의 과제 일정 표에 결과 칸이 이미 있다(판정 불가)');
  const r = db.run(sql);
  assert.ok(r.ok, `22 에서 23 으로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
  assert.deepStrictEqual(db.defs.cal_project_event, PC_DEFS.cal_project_event, `과제 일정 표 모양이 정본(memo 뒤 result, result_by_name, result_at)과 다르다: ${JSON.stringify(db.defs.cal_project_event)}`);
  assert.ok(db.hasTable(EM_TABLE), '22 에서 23 으로 올렸는데 참여자 표가 없다');
  assert.deepStrictEqual(db.defs[EM_TABLE], EM_DEFS[EM_TABLE], `참여자 표 모양이 정본과 다르다: ${JSON.stringify(db.defs[EM_TABLE])}`);
  assert.deepStrictEqual(db.tables[EM_TABLE], [], '새 참여자 표에 행이 있다(옮길 데이터가 없어야 한다. 메모의 참여자 글은 옮기지 않는다)');
  //  끝까지 올리므로 v24 의 미처리사항 칸(그 뒤 조각의 몫)도 생긴다
  assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k), [...V23_WRITES, ...V24_WRITES, ...V25_WRITES, ...V26_WRITES, ...V27_WRITES], '22 에서 올리는데 결과 칸 셋과 참여자 표(와 v24, v25 의 몫) 말고 다른 표나 칸을 바꿨다');
  assert.strictEqual(db.meta().db_structure_version, String(APP), `22 에서 올렸는데 구조 번호가 ${APP} 이 아니다`);
  const n = db.writes.length, shape = db.state();
  assert.ok(db.run(sql).ok, '22 에서 올린 뒤 다시 돌리면 끝나야 한다');
  assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
  assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
};
//  v23 검증: 같은 이름의 다른 모양 칸이나 표가 이미 있으면 닫힌 채 멈추고 구조 번호를 올리지 않는다
checks.v23Verify = (sql, label, mk) => {
  const db = open(mk());
  const r = db.run(sql);
  assert.ok(!r.ok && /v23 조각 검증 실패/.test(r.stop || ''), `${label}: v23 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
  assert.strictEqual(db.meta().db_updating, '1', `${label}: v23 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
  assert.strictEqual(db.meta().db_structure_version, '22', `${label}: v23 검증에서 멈췄는데 구조 번호가 올라갔다`);
  assertNoHalfOpen(db, stateOf(mk()), null, `v23 검증 멈춤(${label})`);
};
const pcEv22With = (cols, at = 'memo') => {
  const d = PC_DEFS22.cal_project_event, list = [...d.list];
  list.splice(list.findIndex((x) => x.name === at) + 1, 0, ...cols);
  return { ...d, cols: d.cols + cols.length, list };
};
const R_RES = { name: 'result', type: 'text', ctype: 'text', nullable: true, def: null };
const R_BY = { name: 'result_by_name', type: 'varchar', ctype: 'varchar(200)', nullable: false, def: '' };
const R_AT = { name: 'result_at', type: 'datetime', ctype: 'datetime(3)', nullable: true, def: null };
const emBad = (label, patch) => [label, () => { const x = S.at(22); x.tables[EM_TABLE] = []; x.defs = { ...x.defs, [EM_TABLE]: { ...EM_DEFS[EM_TABLE], ...patch } }; return x; }];
const V23_BAD_SHAPES = [
  ['결과 칸 형이 다름(VARCHAR)', () => { const x = S.at(22); x.defs = { ...x.defs, cal_project_event: pcEv22With([{ ...R_RES, type: 'varchar', ctype: 'varchar(2000)' }, R_BY, R_AT]) }; return x; }],
  ['적은 사람 칸이 NULL 허용', () => { const x = S.at(22); x.defs = { ...x.defs, cal_project_event: pcEv22With([R_RES, { ...R_BY, nullable: true, def: null }, R_AT]) }; return x; }],
  ['시각 칸 정밀도가 다름(datetime)', () => { const x = S.at(22); x.defs = { ...x.defs, cal_project_event: pcEv22With([R_RES, R_BY, { ...R_AT, ctype: 'datetime' }]) }; return x; }],
  ['결과 칸 자리가 다름(recur_freq 뒤)', () => { const x = S.at(22); x.defs = { ...x.defs, cal_project_event: pcEv22With([R_RES, R_BY, R_AT], 'recur_freq') }; return x; }],
  emBad('참여자 표 열 수가 다름', { cols: 4 }),
  emBad('참여자 표 기본 키가 event_id 뿐', { pk: 1 }),
  emBad('참여자 표 일정 FK 가 RESTRICT', { refs: ['cal_project_event:RESTRICT:RESTRICT', 'app_user:RESTRICT:RESTRICT'] }),
  emBad('참여자 표 사람 FK 가 CASCADE', { refs: ['cal_project_event:CASCADE:RESTRICT', 'app_user:CASCADE:RESTRICT'] }),
];
test('배포SQL③s: 22 에서 올리면 결과 칸 셋(memo 뒤)과 참여자 표(cal_project_event_member)가 정본 모양으로 생기고 구조 번호가 23 이 되며 다시 돌려도 그대로다', () => checks.v23Added(realSql()));
test('배포SQL③s2: v23 검증이 맞지 않으면(같은 이름의 다른 모양 칸이나 표) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V23_BAD_SHAPES) checks.v23Verify(realSql(), label, mk);
});
test('배포SQL③s3: v23 조각에 GRANT 와 DELETE 가 없고, 바꾸는 문장은 @go 일 때만이며, UPDATE 는 끝의 구조 번호 하나(키 칸 WHERE)다', () => {
  const frag = readText(join(FRAG_DIR, 'v23-pc-event-inline.sql'));
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(/^-- @migration from=22 to=23\n/.test(frag), '첫 줄이 -- @migration from=22 to=23 이 아니다');
  assert.ok(!/\bGRANT\b/i.test(code), 'v23 조각이 GRANT 를 한다');
  assert.ok(!/\bDELETE\s+FROM\b/i.test(code), 'v23 조각에 DELETE 문이 있다');
  assert.strictEqual((code.match(/^UPDATE\b/gm) || []).length, 1, 'PREPARE 밖의 UPDATE 가 구조 번호 올리기 하나가 아니다');
  assert.ok(code.includes("UPDATE cal_schema_meta SET v = '23', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '22';"), '끝의 구조 번호 올리기 줄이 정확한 모양이 아니다');
  for (const m of code.matchAll(/SET @s := IF\(([^,]+),/g)) assert.ok(/^@go\b/.test(m[1]), `바꾸는 문장이 @go 밖에서 돈다: ${m[1]}`);
  for (const v of code.matchAll(/@(\w+)/g)) assert.ok(/^(go|skip|g|s|m_\w+)$/.test(v[1]), `조각 규칙 밖의 변수 @${v[1]}`);
});
test('변이R63: v23 의 결과 칸 검증을 끄면 ③s2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_vr = 1 AND', 'SET @g := IF(1 OR (@m_vr = 1 AND');
  assert.throws(() => checks.v23Verify(bad, '검증 끔', V23_BAD_SHAPES[0][1]), /멈추지 않았다/);
});

// ══ v24 주간보고 미처리사항(docs/WEEKLY-BLOCKS.md W9, 2026-11-25) ═══════════════════════════════
//  23 에서 올리면 cal_report_weekly 의 meeting 뒤에 notendwork MEDIUMTEXT NULL 이 생기고(있던 행은 NULL), 구조 번호가 24 가 되며
//  다시 돌려도 바뀌는 것이 없다. 실패 주입 뒤 재실행은 ③g(한 칸 앞에서)와 ③e(13 에서)가 본다.
const WEEKLY_ROW23 = () => [{ user_id: 1, period_start: '2026-11-16', meeting: '- 가상 회의' }, { user_id: 2, period_start: '2026-11-16', meeting: null }];
checks.v24Added = (sql) => {
  const init = S.at(23);
  init.tables.cal_report_weekly = WEEKLY_ROW23();
  const db = open(init);
  assert.ok(!db.weekly.cols.some((c) => c.startsWith('notendwork:')), '출발 상태(23)의 주간보고 표에 미처리사항 칸이 이미 있다(판정 불가)');
  const r = db.run(sql);
  assert.ok(r.ok, `23 에서 24 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
  assert.deepStrictEqual(db.weekly, WEEKLY_V24(), `cal_report_weekly 모양이 정본(meeting 뒤 notendwork)과 다르다: ${JSON.stringify(db.weekly)}`);
  assert.deepStrictEqual(db.tables.cal_report_weekly.map((w) => [w.user_id, w.period_start, w.meeting, w.notendwork]),
    [[1, '2026-11-16', '- 가상 회의', null], [2, '2026-11-16', null, null]], '있던 주간보고 행이 그대로가 아니거나 미처리사항이 NULL 로 생기지 않았다');
  //  끝까지 올리므로 v25 의 알림 표 둘(그 뒤 조각의 몫)도 생긴다
  assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k), [...V24_WRITES, ...V25_WRITES, ...V26_WRITES, ...V27_WRITES], '23 에서 올리는데 미처리사항 칸(과 v25, v26 의 몫) 말고 다른 표나 칸을 바꿨다');
  assert.strictEqual(db.meta().db_structure_version, String(APP), `23 에서 올렸는데 구조 번호가 ${APP} 이 아니다`);
  const n = db.writes.length, shape = db.state();
  assert.ok(db.run(sql).ok, '23 에서 올린 뒤 다시 돌리면 끝나야 한다');
  assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
  assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
};
checks.v24Verify = (sql, label, mk) => {
  const db = open(mk());
  const r = db.run(sql);
  assert.ok(!r.ok && /v24 조각 검증 실패/.test(r.stop || ''), `${label}: v24 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
  assert.strictEqual(db.meta().db_updating, '1', `${label}: v24 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
  assert.strictEqual(db.meta().db_structure_version, '23', `${label}: v24 검증에서 멈췄는데 구조 번호가 올라갔다`);
  assertNoHalfOpen(db, stateOf(mk()), null, `v24 검증 멈춤(${label})`);
};
const nwAt = (col, end) => () => { const x = S.at(23); if(end) x.weekly.cols.push(col); else x.weekly.cols.splice(x.weekly.cols.indexOf('meeting:mediumtext?') + 1, 0, col); return x; };
const V24_BAD_SHAPES = [
  ['미처리사항 칸 형이 다름(TEXT)', nwAt('notendwork:text?')],
  ['미처리사항 칸이 NULL 을 막음', nwAt('notendwork:mediumtext')],
  ['미처리사항 칸 자리가 다름(맨 끝)', nwAt('notendwork:mediumtext?', true)],
];
test('배포SQL③t: 23 에서 올리면 주간보고 미처리사항 칸(meeting 뒤, MEDIUMTEXT NULL)이 생기고 있던 행은 그대로(notendwork NULL)이며 구조 번호가 24 가 되고 다시 돌려도 그대로다', () => checks.v24Added(realSql()));
test('배포SQL③t2: v24 검증이 맞지 않으면(같은 이름의 다른 모양 칸) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V24_BAD_SHAPES) checks.v24Verify(realSql(), label, mk);
});
test('배포SQL③t3: v24 조각은 정본과 같은 형, 자리(AFTER meeting, INSTANT)로 더하고, GRANT 와 DELETE 가 없으며, 바꾸는 문장은 @go 일 때만, UPDATE 는 끝의 구조 번호 하나(키 칸 WHERE)다', () => {
  const frag = readText(join(FRAG_DIR, 'v24-weekly-notendwork.sql'));
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(/^-- @migration from=23 to=24\n/.test(frag), '첫 줄이 -- @migration from=23 to=24 가 아니다');
  assert.ok(code.includes("'ALTER TABLE cal_report_weekly ADD COLUMN notendwork MEDIUMTEXT NULL AFTER meeting, ALGORITHM=INSTANT'"), 'v24 조각이 notendwork 를 정본과 같은 형, 같은 자리(AFTER meeting, INSTANT)로 더하지 않는다');
  assert.ok(/AND COLUMN_TYPE = 'mediumtext' AND IS_NULLABLE = 'YES'/.test(code) && /a\.COLUMN_NAME = 'meeting' AND b\.COLUMN_NAME = 'notendwork'/.test(code), 'v24 검증이 칸의 형(mediumtext, NULL 허용)과 자리(meeting 바로 뒤)를 보지 않는다');
  assert.ok(/SET @go := \(@m_cur <=> '23'\);/.test(code) && /SET @skip := \([^;]*>= 24\);/.test(code), '자기 확인(@go 23, @skip 24 이상)이 없다');
  assert.ok(/SET @g := IF\(NOT @go OR @m_upd <=> '1',/.test(code), '바꿀 때 닫힌 상태(db_updating 1)를 요구하지 않는다');
  assert.ok(!/\bGRANT\b/i.test(code), 'v24 조각이 GRANT 를 한다');
  assert.ok(!/\bDELETE\b/i.test(code), 'v24 조각에 DELETE 가 있다');
  assert.ok(!/\bUPDATE cal_report_weekly\b/i.test(code), 'v24 조각이 있던 주간보고 행을 고친다(칸만 더해야 한다)');
  assert.strictEqual((code.match(/^UPDATE\b/gm) || []).length, 1, 'PREPARE 밖의 UPDATE 가 구조 번호 올리기 하나가 아니다');
  assert.ok(code.includes("UPDATE cal_schema_meta SET v = '24', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '23';"), '끝의 구조 번호 올리기 줄이 정확한 모양(키 칸 WHERE)이 아니다');
  for (const m of code.matchAll(/SET @s := IF\(([^,]+),/g)) assert.ok(/^@go\b/.test(m[1]), `바꾸는 문장이 @go 밖에서 돈다: ${m[1]}`);
  for (const v of code.matchAll(/@(\w+)/g)) assert.ok(/^(go|skip|g|s|m_\w+)$/.test(v[1]), `조각 규칙 밖의 변수 @${v[1]}`);
  assert.ok(!/@r_/.test(code) && !/lock_wait_timeout/i.test(code), '조각이 감싸개 몫(@r_, lock_wait_timeout)을 쓴다');
});
test('변이R64: v24 의 칸 검증을 끄면 ③t2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_nty = 1 AND @m_npos = 1),', 'SET @g := IF(1 OR (@m_nty = 1 AND @m_npos = 1),');
  assert.throws(() => checks.v24Verify(bad, '검증 끔', V24_BAD_SHAPES[0][1]), /멈추지 않았다/);
});

// ══ v25 알림 종(docs/NOTIFY-BELL.md §5, 2026-12-04) ═══════════════════════════════
//  24 에서 올리면 알림 사건 표(cal_notice)와 받음 표(cal_notice_recv)가 정본 모양의 빈 표로 FK 순서대로 생기고, 구조 번호가 25 가 되며
//  다시 돌려도 바뀌는 것이 없다. 실패 주입 뒤 재실행은 ③g(한 칸 앞에서)와 ③e(13 에서)가 본다.
checks.v25Added = (sql) => {
  const db = open(S.at(24));
  for (const t of NT_TABLES) assert.ok(!db.hasTable(t), `출발 상태(24)에 ${t} 가 이미 있다(판정 불가)`);
  const r = db.run(sql);
  assert.ok(r.ok, `24 에서 25 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
  for (const t of NT_TABLES) {
    assert.ok(db.hasTable(t), `24 에서 25 로 올렸는데 ${t} 가 없다`);
    assert.deepStrictEqual(db.defs[t], NT_DEFS[t], `${t} 모양이 정본과 다르다: ${JSON.stringify(db.defs[t])}`);
    assert.deepStrictEqual(db.tables[t], [], `새 ${t} 에 행이 있다(옮길 데이터가 없어야 한다)`);
  }
  //  끝까지 올리므로 v26 의 표시 이름 칸과 v27 의 휴가 표 둘(그 뒤 조각의 몫)도 생긴다
  assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k), [...V25_WRITES, ...V26_WRITES, ...V27_WRITES], '24 에서 올리는데 알림 표 둘(사건, 받음 순서)과 v26 의 몫 말고 다른 표나 칸을 바꿨다');
  assert.strictEqual(db.meta().db_structure_version, String(APP), `24 에서 올렸는데 구조 번호가 ${APP} 이 아니다`);
  const n = db.writes.length, shape = db.state();
  assert.ok(db.run(sql).ok, '24 에서 올린 뒤 다시 돌리면 끝나야 한다');
  assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
  assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
};
checks.v25Verify = (sql, label, mk) => {
  const db = open(mk());
  const r = db.run(sql);
  assert.ok(!r.ok && /v25 조각 검증 실패/.test(r.stop || ''), `${label}: v25 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
  assert.strictEqual(db.meta().db_updating, '1', `${label}: v25 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
  assert.strictEqual(db.meta().db_structure_version, '24', `${label}: v25 검증에서 멈췄는데 구조 번호가 올라갔다`);
  assertNoHalfOpen(db, stateOf(mk()), null, `v25 검증 멈춤(${label})`);
};
//  v25 검증이 잡아야 하는 모양(같은 이름의 다른 표가 이미 있음). 24 에서 출발한다.
const ntBad = (label, t, patch) => [label, () => {
  const x = S.at(24);
  x.tables[t] = [];
  x.defs = { ...x.defs, [t]: { ...NT_DEFS[t], ...patch } };
  return x;
}];
const V25_BAD_SHAPES = [
  ntBad('알림 사건 표 열 수가 다름', 'cal_notice', { cols: 11 }),
  ntBad('알림 사건 표 기본 키가 둘', 'cal_notice', { pk: 2 }),
  ntBad('알림 사건 표 FK 가 없음', 'cal_notice', { fks: 0, refs: [] }),
  ntBad('알림 사건 표 사람 FK 가 CASCADE', 'cal_notice', { refs: ['app_user:CASCADE:RESTRICT'] }),
  ntBad('받음 표 열 수가 다름', 'cal_notice_recv', { cols: 5 }),
  ntBad('받음 표 기본 키가 user_id 뿐', 'cal_notice_recv', { pk: 1 }),
  ntBad('받음 표 사건 FK 가 RESTRICT', 'cal_notice_recv', { refs: ['cal_notice:RESTRICT:RESTRICT', 'app_user:RESTRICT:RESTRICT'] }),
  ntBad('받음 표 사람 FK 가 없음', 'cal_notice_recv', { fks: 1, refs: ['cal_notice:CASCADE:RESTRICT'] }),
];
test('배포SQL③u: 24 에서 올리면 알림 표 둘(cal_notice, cal_notice_recv)이 정본 모양의 빈 표로 FK 순서대로 생기고 구조 번호가 25 가 되며 다시 돌려도 그대로다', () => checks.v25Added(realSql()));
test('배포SQL③u2: v25 검증이 맞지 않으면(같은 이름의 다른 모양 표) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V25_BAD_SHAPES) checks.v25Verify(realSql(), label, mk);
});
checks.v25Frag = (frag, canonText) => {
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(/^-- @migration from=24 to=25\n/.test(frag), '첫 줄이 -- @migration from=24 to=25 가 아니다');
  //  두 표의 정의가 정본과 글자까지 같다(조각 쪽은 PREPARE 문자열이라 작은따옴표만 두 겹). 부모(사건) 먼저 만든다.
  const at = [];
  for (const t of NT_TABLES) {
    const canon = new RegExp(`CREATE TABLE ${t} \\(([\\s\\S]*?\\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\\s+COMMENT='[^']*')`).exec(canonText);
    assert.ok(canon, `정본에서 ${t} 정의를 찾지 못했다(판정 불가)`);
    assert.ok(!/--/.test(canon[1]), `정본 ${t} 정의 안에 -- 주석이 있다(조각 문자열과 글자로 맞출 수 없다)`);
    const f = new RegExp(`SET @s := IF\\(@go,\\n  'CREATE TABLE IF NOT EXISTS ${t} \\(([\\s\\S]*?\\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\\s+COMMENT=''(?:[^']|'')*'')',\\n  'DO 0'\\);\\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;`).exec(frag);
    assert.ok(f, `v25 조각에 ${t} 를 @go 일 때만 IF NOT EXISTS 로 만드는 PREPARE 가 없다`);
    assert.strictEqual(f[1].replace(/''/g, "'"), canon[1], `v25 조각의 ${t} 정의가 정본과 글자까지 같지 않다`);
    at.push(f.index);
  }
  assert.ok(at[0] < at[1], '받음 표를 부모(알림 사건 표)보다 먼저 만든다');
  //  검증 기대값이 정본 정의에서 센 값과 같다
  const n = NT_DEFS.cal_notice, rv = NT_DEFS.cal_notice_recv;
  assert.ok(code.includes(`@m_nc = ${n.cols} AND @m_np = ${n.pk} AND @m_nf = ${n.fks} AND @m_nu = 1`), `v25 의 사건 표 검증 기대값이 정본(열 ${n.cols}, 기본 키 ${n.pk}, FK ${n.fks})과 다르다`);
  assert.ok(code.includes(`@m_rc = ${rv.cols} AND @m_rp = ${rv.pk} AND @m_rf = ${rv.fks} AND @m_rn = 1 AND @m_ru = 1`), `v25 의 받음 표 검증 기대값이 정본(열 ${rv.cols}, 기본 키 ${rv.pk}, FK ${rv.fks})과 다르다`);
  assert.deepStrictEqual([...n.refs].sort(), ['app_user:RESTRICT:RESTRICT'], `정본 사건 표의 FK 가 app_user RESTRICT 하나가 아니다: ${n.refs}`);
  assert.deepStrictEqual([...rv.refs].sort(), ['app_user:RESTRICT:RESTRICT', 'cal_notice:CASCADE:RESTRICT'], `정본 받음 표의 FK 가 app_user RESTRICT 와 cal_notice CASCADE 둘이 아니다: ${rv.refs}`);
  assert.ok(/SET @go := \(@m_cur <=> '24'\);/.test(code) && /SET @skip := \([^;]*>= 25\);/.test(code), '자기 확인(@go 24, @skip 25 이상)이 없다');
  assert.ok(/SET @g := IF\(NOT @go OR @m_upd <=> '1',/.test(code), '바꿀 때 닫힌 상태(db_updating 1)를 요구하지 않는다');
  //  안전 갱신 모드(1175) 사고 방지: DELETE 가 없고 UPDATE 는 끝의 구조 번호 하나(키 칸 WHERE)다. 새 표만 만든다.
  assert.ok(!/\bGRANT\b/i.test(code), 'v25 조각이 GRANT 를 한다');
  assert.ok(!/\bDELETE\s+FROM\b|^\s*DELETE\b/im.test(code), 'v25 조각에 DELETE 가 있다');
  assert.ok(!/\bALTER\s+TABLE\b|\bDROP\s+TABLE\b/i.test(code), 'v25 조각이 새 표 만들기 말고 있는 표를 바꾸거나 지운다');
  assert.ok(!/INSERT\s+IGNORE|ON DUPLICATE KEY UPDATE|\bINSERT\s+INTO\b/i.test(code), 'v25 조각이 행을 넣는다(옮길 데이터가 없다)');
  assert.strictEqual((code.match(/^UPDATE\b/gm) || []).length, 1, 'PREPARE 밖의 UPDATE 가 구조 번호 올리기 하나가 아니다');
  assert.strictEqual([...code.matchAll(/\bUPDATE\s+\w+\s+SET\b/gi)].length, 1, 'v25 조각의 UPDATE 가 구조 번호 갱신 하나가 아니다');
  assert.ok(code.includes("UPDATE cal_schema_meta SET v = '25', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '24';"), '끝의 구조 번호 올리기 줄이 정확한 모양(키 칸 WHERE)이 아니다');
  for (const m of code.matchAll(/SET @s := IF\(([^,]+),/g)) assert.ok(/^@go\b/.test(m[1]), `바꾸는 문장이 @go 밖에서 돈다: ${m[1]}`);
  for (const v of code.matchAll(/@(\w+)/g)) assert.ok(/^(go|skip|g|s|m_\w+)$/.test(v[1]), `조각 규칙 밖의 변수 @${v[1]}`);
  assert.ok(!/@r_/.test(code) && !/lock_wait_timeout/i.test(code), '조각이 감싸개 몫(@r_, lock_wait_timeout)을 쓴다');
};
const V25_FRAG = readText(join(FRAG_DIR, 'v25-notice.sql'));
test('배포SQL③u3: v25 조각의 두 표 정의가 정본과 글자까지 같고(부모 먼저), 새 표만 만들며 GRANT, DELETE, 행 넣기가 없고 UPDATE 는 끝의 구조 번호 하나(키 칸 WHERE)다', () => checks.v25Frag(V25_FRAG, CANON_CAL));
test('변이R65: v25 의 받음 표 검증을 끄면 ③u2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_rc = ', 'SET @g := IF(1 OR (@m_rc = ');
  assert.throws(() => checks.v25Verify(bad, '검증 끔', V25_BAD_SHAPES[4][1]), /멈추지 않았다/);
});
test('변이R66: v25 조각에 DELETE 나 키 없는 UPDATE 를 넣거나 정의를 정본과 어긋나게 하면 ③u3 이 실패한다', () => {
  assert.throws(() => checks.v25Frag(mutate(V25_FRAG, "SELECT IF(@go, '알림 사건 표와", "DELETE FROM cal_notice_recv WHERE user_id > 0;\nSELECT IF(@go, '알림 사건 표와"), CANON_CAL), /DELETE 가 있다/);
  assert.throws(() => checks.v25Frag(mutate(V25_FRAG, "UPDATE cal_schema_meta SET v = '25', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '24';",
    "UPDATE cal_schema_meta SET v = '25', updated_at = UTC_TIMESTAMP(3);"), CANON_CAL), /정확한 모양\(키 칸 WHERE\)/);
  assert.throws(() => checks.v25Frag(mutate(V25_FRAG, "ON DELETE CASCADE  ON UPDATE RESTRICT,\n  CONSTRAINT fk_cal_notice_recv_user", "ON DELETE RESTRICT ON UPDATE RESTRICT,\n  CONSTRAINT fk_cal_notice_recv_user"), CANON_CAL), /정본과 글자까지 같지 않다/);
});

// ══ v26 과제 표시 이름(docs/SAME-NAME-IDENT.md 3절, 2026-12-04) ═══════════════════════════════
//  25 에서 올리면 project 의 common_name 뒤에 ident_name VARCHAR(40) NOT NULL DEFAULT '' 가 생기고(있던 과제는 ''), 구조 번호가 26 이 되며
//  다시 돌려도 바뀌는 것이 없다. 실패 주입 뒤 재실행은 ③g(한 칸 앞에서)와 ③e(13 에서)가 본다.
checks.v26Added = (sql) => {
  const db = open(S.at(25));
  assert.ok(!db.project.cols.some((c) => c.startsWith('ident_name:')), '출발 상태(25)의 과제 표에 표시 이름 칸이 이미 있다(판정 불가)');
  const before = db.tables.project.map((r) => ({ ...r }));
  const r = db.run(sql);
  assert.ok(r.ok, `25 에서 26 으로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
  assert.deepStrictEqual(db.project, PROJECT_V26(), `project 모양이 정본(common_name 뒤 ident_name varchar(40) NOT NULL)과 다르다: ${JSON.stringify(db.project)}`);
  assert.deepStrictEqual(db.tables.project, before.map((x) => ({ ...x, ident_name: '' })), '있던 과제의 다른 값이 바뀌었거나 표시 이름이 빈 값으로 생기지 않았다');
  assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k), [...V26_WRITES, ...V27_WRITES], '25 에서 올리는데 표시 이름 칸(과 v27 의 몫) 말고 다른 표나 칸을 바꿨다');
  assert.strictEqual(db.meta().db_structure_version, String(APP), `25 에서 올렸는데 구조 번호가 ${APP} 이 아니다`);
  const n = db.writes.length, shape = db.state();
  assert.ok(db.run(sql).ok, '25 에서 올린 뒤 다시 돌리면 끝나야 한다');
  assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
  assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
};
checks.v26Verify = (sql, label, mk) => {
  const db = open(mk());
  const r = db.run(sql);
  assert.ok(!r.ok && /v26 조각 검증 실패/.test(r.stop || ''), `${label}: v26 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
  assert.strictEqual(db.meta().db_updating, '1', `${label}: v26 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
  assert.strictEqual(db.meta().db_structure_version, '25', `${label}: v26 검증에서 멈췄는데 구조 번호가 올라갔다`);
  assertNoHalfOpen(db, stateOf(mk()), null, `v26 검증 멈춤(${label})`);
};
//  v26 검증이 잡아야 하는 모양(같은 이름의 다른 모양 칸이 이미 있음). 25 에서 출발한다.
const idAt = (col, after) => () => { const x = S.at(25); const c = x.project.cols; c.splice(c.indexOf(after) + 1, 0, col); return x; };
const V26_BAD_SHAPES = [
  ['표시 이름 칸 폭이 다름(varchar(10))', idAt('ident_name:varchar(10)=', 'common_name:varchar')],
  ['표시 이름 칸이 NULL 허용', idAt('ident_name:varchar(40)?=', 'common_name:varchar')],
  ['표시 이름 칸 자리가 다름(note 뒤)', idAt('ident_name:varchar(40)=', 'note:varchar')],
  ['표시 이름 칸 기본값이 없음', idAt('ident_name:varchar(40)', 'common_name:varchar')],
  ['표시 이름 칸 기본값이 다름(x)', idAt('ident_name:varchar(40)=x', 'common_name:varchar')],
];
test('배포SQL③v: 25 에서 올리면 과제 표시 이름 칸(common_name 뒤, VARCHAR(40) NOT NULL DEFAULT 빈 값)이 생기고 있던 과제는 빈 값이며 구조 번호가 26 이 되고 다시 돌려도 그대로다', () => checks.v26Added(realSql()));
test('배포SQL③v2: v26 검증이 맞지 않으면(같은 이름의 다른 모양 칸) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V26_BAD_SHAPES) checks.v26Verify(realSql(), label, mk);
});
checks.v26Frag = (frag, canonStructure) => {
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(/^-- @migration from=25 to=26\n/.test(frag), '첫 줄이 -- @migration from=25 to=26 이 아니다');
  //  정본 schema-structure.sql 의 project 정의: common_name 바로 다음 줄이 ident_name VARCHAR(40) NOT NULL DEFAULT ''
  const proj = /CREATE TABLE project \(([\s\S]*?)\n\) ENGINE=/.exec(canonStructure);
  assert.ok(proj, '정본에서 project 정의를 찾지 못했다(판정 불가)');
  const cols = proj[1].split('\n').map((l) => l.replace(/--.*$/, '').trim()).filter((l) => /^[a-z_]+\s/.test(l) && !/^(PRIMARY|UNIQUE|KEY|CONSTRAINT)\b/.test(l));
  const i = cols.findIndex((l) => l.startsWith('common_name '));
  assert.ok(i >= 0 && /^ident_name\s+VARCHAR\(40\)\s+NOT NULL DEFAULT '',$/.test(cols[i + 1] || ''), `정본 project 의 common_name 바로 뒤가 ident_name VARCHAR(40) NOT NULL DEFAULT '' 가 아니다: ${cols[i + 1]}`);
  assert.ok(code.includes("'ALTER TABLE project ADD COLUMN ident_name VARCHAR(40) NOT NULL DEFAULT '''' AFTER common_name, ALGORITHM=INSTANT'"), 'v26 조각이 ident_name 을 정본과 같은 형, 같은 자리(AFTER common_name, INSTANT)로 더하지 않는다');
  assert.ok(/AND COLUMN_TYPE = 'varchar\(40\)' AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = ''/.test(code) && /a\.COLUMN_NAME = 'common_name' AND b\.COLUMN_NAME = 'ident_name'/.test(code), 'v26 검증이 칸의 형(varchar(40), NULL 막음, 기본값 빈 값)과 자리(common_name 바로 뒤)를 보지 않는다');
  assert.ok(/SET @go := \(@m_cur <=> '25'\);/.test(code) && /SET @skip := \([^;]*>= 26\);/.test(code), '자기 확인(@go 25, @skip 26 이상)이 없다');
  assert.ok(/SET @g := IF\(NOT @go OR @m_upd <=> '1',/.test(code), '바꿀 때 닫힌 상태(db_updating 1)를 요구하지 않는다');
  assert.ok(!/\bGRANT\b/i.test(code), 'v26 조각이 GRANT 를 한다');
  assert.ok(!/\bDELETE\b/i.test(code), 'v26 조각에 DELETE 가 있다');
  assert.ok(!/\bUPDATE project\b/i.test(code), 'v26 조각이 있던 과제 행을 고친다(칸만 더해야 한다)');
  assert.ok(!/\bADD (UNIQUE|INDEX|KEY)\b/i.test(code), 'v26 조각이 표시 이름에 인덱스나 UNIQUE 를 건다(기획서 3절, 9절)');
  assert.strictEqual((code.match(/^UPDATE\b/gm) || []).length, 1, 'PREPARE 밖의 UPDATE 가 구조 번호 올리기 하나가 아니다');
  assert.strictEqual([...code.matchAll(/\bUPDATE\s+\w+\s+SET\b/gi)].length, 1, 'v26 조각의 UPDATE 가 구조 번호 갱신 하나가 아니다');
  assert.ok(code.includes("UPDATE cal_schema_meta SET v = '26', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '25';"), '끝의 구조 번호 올리기 줄이 정확한 모양(키 칸 WHERE)이 아니다');
  for (const m of code.matchAll(/SET @s := IF\(([^,]+),/g)) assert.ok(/^@go\b/.test(m[1]), `바꾸는 문장이 @go 밖에서 돈다: ${m[1]}`);
  for (const v of code.matchAll(/@(\w+)/g)) assert.ok(/^(go|skip|g|s|m_\w+)$/.test(v[1]), `조각 규칙 밖의 변수 @${v[1]}`);
  assert.ok(!/@r_/.test(code) && !/lock_wait_timeout/i.test(code), '조각이 감싸개 몫(@r_, lock_wait_timeout)을 쓴다');
};
const V26_FRAG = readText(join(FRAG_DIR, 'v26-project-ident.sql'));
const CANON_STRUCT = readText(join(ROOT, 'db', 'deploy', 'schema-structure.sql'));
test('배포SQL③v3: v26 조각은 정본과 같은 형, 자리(AFTER common_name, INSTANT)로 더하고, GRANT, DELETE, 인덱스가 없으며, 바꾸는 문장은 @go 일 때만, UPDATE 는 끝의 구조 번호 하나(키 칸 WHERE)다', () => checks.v26Frag(V26_FRAG, CANON_STRUCT));
test('변이R67: v26 의 칸 검증을 끄면 ③v2 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_ity = 1 AND @m_ipos = 1),', 'SET @g := IF(1 OR (@m_ity = 1 AND @m_ipos = 1),');
  assert.throws(() => checks.v26Verify(bad, '검증 끔', V26_BAD_SHAPES[0][1]), /멈추지 않았다/);
  //  기본값 검사를 빼면 기본값 없는 칸을 그냥 지나간다
  const W = "COLUMN_NAME = 'ident_name'\n                  AND COLUMN_TYPE = 'varchar(40)' AND IS_NULLABLE = 'NO'";
  const noDef = mutate(realSql(), W + " AND COLUMN_DEFAULT = '');", W + ');');
  assert.throws(() => checks.v26Verify(noDef, '기본값 검사 뺌', V26_BAD_SHAPES[3][1]), /멈추지 않았다/);
  assert.throws(() => checks.v26Frag(mutate(V26_FRAG, "AND IS_NULLABLE = 'NO' AND COLUMN_DEFAULT = '');", "AND IS_NULLABLE = 'NO');"), CANON_STRUCT), /기본값 빈 값/);
});
test('변이R68: v26 조각에 DELETE 나 키 없는 UPDATE 를 넣거나 정본과 다른 형으로 더하면 ③v3 이 실패한다', () => {
  assert.throws(() => checks.v26Frag(mutate(V26_FRAG, "SELECT IF(@go, '과제 표시 이름 칸을", "DELETE FROM cal_schema_meta WHERE k = 'x';\nSELECT IF(@go, '과제 표시 이름 칸을"), CANON_STRUCT), /DELETE 가 있다/);
  assert.throws(() => checks.v26Frag(mutate(V26_FRAG, "UPDATE cal_schema_meta SET v = '26', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '25';",
    "UPDATE cal_schema_meta SET v = '26', updated_at = UTC_TIMESTAMP(3);"), CANON_STRUCT), /정확한 모양\(키 칸 WHERE\)/);
  assert.throws(() => checks.v26Frag(mutate(V26_FRAG, "ADD COLUMN ident_name VARCHAR(40) NOT NULL", "ADD COLUMN ident_name VARCHAR(20) NOT NULL"), CANON_STRUCT), /같은 형, 같은 자리/);
  assert.throws(() => checks.v26Frag(V26_FRAG, mutate(CANON_STRUCT, "  ident_name    VARCHAR(40)  NOT NULL DEFAULT '',", "  ident_name    VARCHAR(40)  NULL,")), /common_name 바로 뒤/);
});

// ══ v27 휴가 계산기(docs/LEAVE-CALC.md 3절, 2026-12-10 다시 짬) ═══════════════════════════════
//  26 에서 올리면 휴가 종류 표(cal_leave_kind, 연차와 반차 두 줄), 전체 휴가 표(cal_leave_year), 휴가 기록 표(cal_leave_day)가
//  정본 모양으로 생기고 구조 번호가 27 이 되며 다시 돌려도 바뀌는 것이 없다. 실패 주입 뒤 재실행은 ③g(한 칸 앞에서)와 ③e(13 에서)가 본다.
checks.v27Added = (sql) => {
  const db = open(S.at(26));
  for (const t of LV_TABLES) assert.ok(!db.hasTable(t), `출발 상태(26)에 ${t} 가 이미 있다(판정 불가)`);
  const r = db.run(sql);
  assert.ok(r.ok, `26 에서 27 로 올리는 배포가 끝나지 않는다: ${JSON.stringify(r)}`);
  for (const t of LV_TABLES) {
    assert.ok(db.hasTable(t), `26 에서 27 로 올렸는데 ${t} 가 없다`);
    assert.deepStrictEqual(db.defs[t], LV_DEFS[t], `${t} 모양이 정본과 다르다: ${JSON.stringify(db.defs[t])}`);
  }
  assert.deepStrictEqual(db.tables.cal_leave_kind.map((x) => `${x.kind_code}:${x.name}`), ['1:연차', '2:반차'], '휴가 종류 두 줄(1 연차, 2 반차)이 들어가지 않았다');
  assert.deepStrictEqual(db.tables.cal_leave_year, [], '새 cal_leave_year 에 행이 있다(옮길 데이터가 없어야 한다)');
  assert.deepStrictEqual(db.tables.cal_leave_day, [], '새 cal_leave_day 에 행이 있다(옮길 데이터가 없어야 한다)');
  assert.deepStrictEqual(db.writes.filter((w) => w.k.startsWith('table:') || w.k.startsWith('col:')).map((w) => w.k), V27_WRITES, '26 에서 올리는데 휴가 표 셋(종류, 전체, 기록 순서) 말고 다른 표나 칸을 바꿨다');
  assert.strictEqual(db.meta().db_structure_version, '27', '26 에서 올렸는데 구조 번호가 27 이 아니다');
  const n = db.writes.length, shape = db.state();
  assert.ok(db.run(sql).ok, '26 에서 올린 뒤 다시 돌리면 끝나야 한다');
  assert.strictEqual(db.writes.length, n, `다시 돌렸는데 ${db.writes.length - n}행을 바꿨다`);
  assert.ok(same(db.state(), shape), '다시 돌렸는데 표나 칸이 바뀌었다');
  assert.strictEqual(db.tables.cal_leave_kind.length, 2, '다시 돌렸는데 휴가 종류 줄 수가 바뀌었다');
};
//  종류 표가 이미 있고(앞선 실행이 넣기 전에 멈췄거나 사람이 손으로 만들었다) 1 번만 있으면 2 번만 더하고 1 번 이름은 그대로 둔다
checks.v27SeedKeep = (sql) => {
  const x = S.at(26);
  x.tables.cal_leave_kind = [{ kind_code: 1, name: '가상연차' }];
  x.defs = { ...x.defs, cal_leave_kind: { ...LV_DEFS.cal_leave_kind } };
  const db = open(x);
  assert.ok(db.run(sql).ok, '종류 표가 이미 있을 때 26 에서 27 로 올리는 배포가 끝나지 않는다');
  assert.deepStrictEqual(db.tables.cal_leave_kind.map((r) => `${r.kind_code}:${r.name}`), ['1:가상연차', '2:반차'], '이미 있던 종류 줄을 덮었거나 빠진 줄을 더하지 않았다');
};
checks.v27Verify = (sql, label, mk) => {
  const db = open(mk());
  const r = db.run(sql);
  assert.ok(!r.ok && /v27 조각 검증 실패/.test(r.stop || ''), `${label}: v27 검증에서 멈추지 않았다: ${JSON.stringify(r)}`);
  assert.strictEqual(db.meta().db_updating, '1', `${label}: v27 검증에서 멈췄는데 닫힌 상태(db_updating 1)가 아니다`);
  assert.strictEqual(db.meta().db_structure_version, '26', `${label}: v27 검증에서 멈췄는데 구조 번호가 올라갔다`);
  assertNoHalfOpen(db, stateOf(mk()), null, `v27 검증 멈춤(${label})`);
};
//  v27 검증이 잡아야 하는 모양(같은 이름의 다른 모양 표가 이미 있음). 26 에서 출발한다.
const lvBad = (label, t, patch) => [label, () => {
  const x = S.at(26);
  x.tables[t] = [];
  x.defs = { ...x.defs, [t]: { ...LV_DEFS[t], ...patch } };
  return x;
}];
const V27_BAD_SHAPES = [
  lvBad('휴가 종류 표 열 수가 다름', 'cal_leave_kind', { cols: 5 }),
  lvBad('휴가 종류 표 기본 키가 둘', 'cal_leave_kind', { pk: 2 }),
  lvBad('휴가 종류 표에 FK 가 있음', 'cal_leave_kind', { fks: 1, refs: ['app_user:RESTRICT:RESTRICT'] }),
  lvBad('전체 휴가 표 열 수가 다름', 'cal_leave_year', { cols: 3 }),
  lvBad('전체 휴가 표 기본 키가 user_id 뿐', 'cal_leave_year', { pk: 1 }),
  lvBad('전체 휴가 표 FK 가 없음', 'cal_leave_year', { fks: 0, refs: [] }),
  lvBad('전체 휴가 표 사람 FK 가 CASCADE', 'cal_leave_year', { refs: ['app_user:CASCADE:RESTRICT'] }),
  lvBad('휴가 기록 표 열 수가 다름', 'cal_leave_day', { cols: 6 }),
  lvBad('휴가 기록 표 기본 키가 user_id 뿐', 'cal_leave_day', { pk: 1 }),
  lvBad('휴가 기록 표 종류 FK 가 없음', 'cal_leave_day', { fks: 1, refs: ['app_user:RESTRICT:RESTRICT'] }),
  lvBad('휴가 기록 표 사람 FK 가 CASCADE', 'cal_leave_day', { refs: ['app_user:CASCADE:RESTRICT', 'cal_leave_kind:RESTRICT:RESTRICT'] }),
  lvBad('휴가 기록 표 종류 FK 가 CASCADE', 'cal_leave_day', { refs: ['app_user:RESTRICT:RESTRICT', 'cal_leave_kind:CASCADE:RESTRICT'] }),
];
test('배포SQL③w: 26 에서 올리면 휴가 표 셋(종류, 전체, 기록)이 정본 모양으로 생기고 종류 두 줄이 들어가며 구조 번호가 27 이 되고 다시 돌려도 그대로다', () => checks.v27Added(realSql()));
test('배포SQL③w4: 종류 표가 이미 있으면 있던 종류 줄은 그대로 두고 빠진 줄만 더한다(ON DUPLICATE KEY UPDATE kind_code = kind_code)', () => checks.v27SeedKeep(realSql()));
test('배포SQL③w2: v27 검증이 맞지 않으면(같은 이름의 다른 모양 표) 닫힌 채 멈추고 구조 번호를 올리지 않는다', () => {
  for (const [label, mk] of V27_BAD_SHAPES) checks.v27Verify(realSql(), label, mk);
});
//  정본에서 종류 두 줄 넣기(문장 하나)를 읽는다
const canonSeed = (canonText) => {
  const m = /^INSERT INTO cal_leave_kind \(kind_code, name, days, hours, sort_order, is_active\) VALUES\n[\s\S]*?ON DUPLICATE KEY UPDATE kind_code = kind_code(?=;)/m.exec(canonText);
  return m ? m[0] : null;
};
checks.v27Frag = (frag, canonText) => {
  const code = frag.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  assert.ok(/^-- @migration from=26 to=27\n/.test(frag), '첫 줄이 -- @migration from=26 to=27 이 아니다');
  //  세 표의 정의가 정본과 글자까지 같다(조각 쪽은 PREPARE 문자열이라 작은따옴표만 두 겹)
  for (const t of LV_TABLES) {
    const canon = new RegExp(`CREATE TABLE ${t} \\(([\\s\\S]*?\\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\\s+COMMENT='[^']*')`).exec(canonText);
    assert.ok(canon, `정본에서 ${t} 정의를 찾지 못했다(판정 불가)`);
    assert.ok(!/--/.test(canon[1]), `정본 ${t} 정의 안에 -- 주석이 있다(조각 문자열과 글자로 맞출 수 없다)`);
    const f = new RegExp(`SET @s := IF\\(@go,\\n  'CREATE TABLE IF NOT EXISTS ${t} \\(([\\s\\S]*?\\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\\s+COMMENT=''(?:[^']|'')*'')',\\n  'DO 0'\\);\\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;`).exec(frag);
    assert.ok(f, `v27 조각에 ${t} 를 @go 일 때만 IF NOT EXISTS 로 만드는 PREPARE 가 없다`);
    assert.strictEqual(f[1].replace(/''/g, "'"), canon[1], `v27 조각의 ${t} 정의가 정본과 글자까지 같지 않다`);
  }
  //  종류 표가 기록 표(FK 부모)보다 먼저 만들어진다
  assert.ok(frag.indexOf('CREATE TABLE IF NOT EXISTS cal_leave_kind') < frag.indexOf('CREATE TABLE IF NOT EXISTS cal_leave_day'), '종류 표를 기록 표보다 늦게 만든다(FK 부모가 먼저여야 한다)');
  //  종류 두 줄: 정본과 글자까지 같고, @go 일 때만 PREPARE 로, 이미 있는 번호는 그대로(멱등), 시뮬레이터가 아는 문장과 같다
  const seed = canonSeed(canonText);
  assert.ok(seed, '정본에 휴가 종류 두 줄 넣기(ON DUPLICATE KEY UPDATE kind_code = kind_code)가 없다');
  assert.strictEqual(seed.replace(/\s+/g, ' '), LEAVE_KIND_SEED, '정본의 휴가 종류 두 줄이 연차 1일 8시간, 반차 0.5일 4시간(시뮬레이터 LEAVE_KIND_SEED)과 다르다');
  const fs = /SET @s := IF\(@go,\n  '(INSERT INTO cal_leave_kind (?:[^']|'')*)',\n  'DO 0'\);\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;/.exec(frag);
  assert.ok(fs, 'v27 조각에 종류 두 줄을 @go 일 때만 넣는 PREPARE 가 없다');
  assert.strictEqual(fs[1].replace(/''/g, "'"), seed, 'v27 조각의 종류 두 줄이 정본과 글자까지 같지 않다');
  assert.ok(/ON DUPLICATE KEY UPDATE kind_code = kind_code$/.test(seed), '종류 두 줄 넣기가 이미 있는 번호를 덮는다(멱등이 아니다)');
  assert.strictEqual((code.match(/\bINSERT\s+INTO\b/g) || []).length, 1, 'v27 조각에 종류 두 줄 말고 다른 넣기가 있다');
  assert.ok(!/INSERT\s+IGNORE/i.test(code), 'v27 조각이 INSERT IGNORE 를 쓴다(CHECK 위반도 경고로 삼킨다)');
  //  정본 정의의 범위(CHECK)가 앱 규칙과 같다
  assert.ok(canonText.includes('CONSTRAINT chk_cal_leave_year_total CHECK (total_days >= 0 AND total_days <= 99.5)'), '정본 전체 휴가 표의 범위 CHECK(0 이상 99.5 이하)가 없다');
  assert.ok(canonText.includes('CONSTRAINT chk_cal_leave_day_src CHECK (src IN (1, 2))'), '정본 휴가 기록 표의 출처 CHECK(1 근태, 2 직접)가 없다');
  assert.ok(canonText.includes('CONSTRAINT chk_cal_leave_kind_days CHECK (days > 0 AND days <= 1)'), '정본 휴가 종류 표의 일수 CHECK(0 초과 1 이하)가 없다');
  //  검증 기대값이 정본 정의에서 센 값과 같다
  const k = LV_DEFS.cal_leave_kind, y = LV_DEFS.cal_leave_year, d = LV_DEFS.cal_leave_day;
  assert.ok(code.includes(`@m_kc = ${k.cols} AND @m_kp = ${k.pk} AND @m_kf = ${k.fks} AND @m_kn = 2`), `v27 의 휴가 종류 표 검증 기대값이 정본(열 ${k.cols}, 기본 키 ${k.pk}, FK ${k.fks})과 다르거나 두 줄을 보지 않는다`);
  assert.ok(code.includes(`@m_yc = ${y.cols} AND @m_yp = ${y.pk} AND @m_yf = ${y.fks} AND @m_yu = 1`), `v27 의 전체 휴가 표 검증 기대값이 정본(열 ${y.cols}, 기본 키 ${y.pk}, FK ${y.fks})과 다르다`);
  assert.ok(code.includes(`@m_dc = ${d.cols} AND @m_dp = ${d.pk} AND @m_df = ${d.fks} AND @m_du = 1 AND @m_dk = 1`), `v27 의 휴가 기록 표 검증 기대값이 정본(열 ${d.cols}, 기본 키 ${d.pk}, FK ${d.fks})과 다르다`);
  assert.deepStrictEqual([...k.refs], [], `정본 휴가 종류 표에 FK 가 있다: ${k.refs}`);
  assert.deepStrictEqual([...y.refs], ['app_user:RESTRICT:RESTRICT'], `정본 전체 휴가 표의 FK 가 app_user RESTRICT 하나가 아니다: ${y.refs}`);
  assert.deepStrictEqual([...d.refs].sort(), ['app_user:RESTRICT:RESTRICT', 'cal_leave_kind:RESTRICT:RESTRICT'], `정본 휴가 기록 표의 FK 가 사람과 종류 RESTRICT 둘이 아니다: ${d.refs}`);
  assert.ok(/SET @go := \(@m_cur <=> '26'\);/.test(code) && /SET @skip := \([^;]*>= 27\);/.test(code), '자기 확인(@go 26, @skip 27 이상)이 없다');
  assert.ok(/SET @g := IF\(NOT @go OR @m_upd <=> '1',/.test(code), '바꿀 때 닫힌 상태(db_updating 1)를 요구하지 않는다');
  assert.ok(!/\bGRANT\b/i.test(code), 'v27 조각이 GRANT 를 한다');
  assert.ok(!/\bDELETE\s+FROM\b|^\s*DELETE\b/im.test(code), 'v27 조각에 DELETE 가 있다');
  assert.ok(!/\bALTER\s+TABLE\b|\bDROP\s+TABLE\b/i.test(code), 'v27 조각이 새 표 만들기 말고 있는 표를 바꾸거나 지운다');
  assert.strictEqual((code.match(/^UPDATE\b/gm) || []).length, 1, 'PREPARE 밖의 UPDATE 가 구조 번호 올리기 하나가 아니다');
  assert.strictEqual([...code.matchAll(/\bUPDATE\s+\w+\s+SET\b/gi)].length, 1, 'v27 조각의 UPDATE 가 구조 번호 갱신 하나가 아니다');
  assert.ok(code.includes("UPDATE cal_schema_meta SET v = '27', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '26';"), '끝의 구조 번호 올리기 줄이 정확한 모양(키 칸 WHERE)이 아니다');
  for (const m of code.matchAll(/SET @s := IF\(([^,]+),/g)) assert.ok(/^@go\b/.test(m[1]), `바꾸는 문장이 @go 밖에서 돈다: ${m[1]}`);
  for (const v of code.matchAll(/@(\w+)/g)) assert.ok(/^(go|skip|g|s|m_\w+)$/.test(v[1]), `조각 규칙 밖의 변수 @${v[1]}`);
  assert.ok(!/@r_/.test(code) && !/lock_wait_timeout/i.test(code), '조각이 감싸개 몫(@r_, lock_wait_timeout)을 쓴다');
  assert.ok(!/cal_leave_adjust/.test(code), 'v27 조각에 없앤 표 cal_leave_adjust 가 남았다');
  //  27 이상이라 건너뛸 때도 세 표와 종류 줄을 본다(옛 0.33.0 빌드가 돈 DB). 종류 줄은 표가 있을 때만 센다
  assert.ok(code.includes("SET @s := IF(@go OR (@skip AND @m_kc > 0), 'SELECT COUNT(*) INTO @m_kn FROM cal_leave_kind WHERE kind_code IN (1, 2)', 'DO 0');"), '건너뛸 때 종류 줄을 표가 있을 때만 세지 않는다');
  assert.ok(code.includes('SET @g := IF(NOT @skip OR (@m_kc > 0 AND @m_yc > 0 AND @m_dc > 0 AND @m_kn > 0), \'DO 0\','), '건너뛸 때 세 표와 종류 줄이 있는지 보지 않는다');
};
const V27_FRAG = readText(join(FRAG_DIR, 'v27-leave.sql'));
//  구조가 이미 27 이상인데 새 휴가 표가 없거나 종류 줄이 없으면(다시 짜기 전 옛 0.33.0 빌드가 돈 DB) 아무것도 바꾸지 않고 멈춘다.
//  표가 다 있으면 다시 돌려도 그대로 끝난다(③b, ③c 가 본다).
const lvGone = (label, patch) => [label, () => { const x = S.at(APP); patch(x); return x; }];
const V27_SKIP_BAD = [
  lvGone('휴가 표 셋이 없음(옛 cal_leave_adjust 만)', (x) => { for (const t of LV_TABLES) { delete x.tables[t]; delete x.defs[t]; } x.tables.cal_leave_adjust = []; }),
  lvGone('전체 휴가 표가 없음', (x) => { delete x.tables.cal_leave_year; delete x.defs.cal_leave_year; }),
  lvGone('휴가 기록 표가 없음', (x) => { delete x.tables.cal_leave_day; delete x.defs.cal_leave_day; }),
  lvGone('휴가 종류 표에 줄이 없음', (x) => { x.tables.cal_leave_kind = []; }),
];
checks.v27SkipGuard = (sql) => {
  for (const [label, mk] of V27_SKIP_BAD) {
    const db = open(mk());
    const r = db.run(sql);
    assert.ok(!r.ok && /구조 27 인데 새 휴가 표가 없다/.test(r.stop || ''), `${label}: 27 에서 건너뛰는데 멈추지 않았다: ${JSON.stringify(r)}`);
    assert.strictEqual(db.writes.length, 0, `${label}: 멈췄는데 바꾼 것이 있다`);
  }
  const ok = open(S.at(APP));
  assert.ok(ok.run(sql).ok && ok.run(sql).ok, '휴가 표가 다 있는 27 DB 에서 다시 돌리기가 끝나지 않는다');
};
test('배포SQL③w5: 구조 27 이상인데 새 휴가 표나 종류 줄이 없으면(옛 0.33.0 빌드) 바꾸지 않고 멈추고, 다 있으면 다시 돌려도 끝난다', () => checks.v27SkipGuard(realSql()));
test('변이R72: 건너뛸 때의 휴가 표 확인을 끄면 ③w5 가 실패한다', () => {
  const bad = mutate(realSql(), 'SET @g := IF(NOT @skip OR (@m_kc > 0', 'SET @g := IF(1 OR (@m_kc > 0');
  assert.throws(() => checks.v27SkipGuard(bad), /멈추지 않았다/);
  const noCount = mutate(realSql(), 'IF(@go OR (@skip AND @m_kc > 0), ', 'IF(@go, ');
  assert.throws(() => checks.v27SkipGuard(noCount), /끝나지 않는다|멈추지 않았다/);
});
test('배포SQL③w3: v27 조각의 세 표 정의와 종류 두 줄이 정본과 글자까지 같고, 새 표와 종류만 넣으며 GRANT, DELETE 가 없고 UPDATE 는 끝의 구조 번호 하나(키 칸 WHERE)다', () => checks.v27Frag(V27_FRAG, CANON_CAL));
test('변이R69: v27 의 세 표 검증 가운데 하나를 끄면 ③w2 가 실패한다', () => {
  const badK = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_kc = ', 'SET @g := IF(1 OR (@m_kc = ');
  assert.throws(() => checks.v27Verify(badK, '종류 표 검증 끔', V27_BAD_SHAPES[0][1]), /멈추지 않았다/);
  const badY = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_yc = ', 'SET @g := IF(1 OR (@m_yc = ');
  assert.throws(() => checks.v27Verify(badY, '전체 표 검증 끔', V27_BAD_SHAPES[3][1]), /멈추지 않았다/);
  const badD = mutate(realSql(), 'SET @g := IF(NOT @go OR (@m_dc = ', 'SET @g := IF(1 OR (@m_dc = ');
  assert.throws(() => checks.v27Verify(badD, '기록 표 검증 끔', V27_BAD_SHAPES[11][1]), /멈추지 않았다/);
});
test('변이R71: 종류 두 줄을 넣지 않거나 덮어쓰게 바꾸면 ③w 와 ③w4 가 실패한다', () => {
  const noSeed = mutate(realSql(), "SET @s := IF(@go,\n  'INSERT INTO cal_leave_kind", "SET @s := IF(0,\n  'INSERT INTO cal_leave_kind");
  assert.throws(() => checks.v27Added(noSeed), /두 줄|검증/);
  assert.throws(() => checks.v27Frag(mutate(V27_FRAG, "ON DUPLICATE KEY UPDATE kind_code = kind_code',", "ON DUPLICATE KEY UPDATE name = VALUES(name)',"), CANON_CAL), /글자까지 같지 않다|멱등/);
});
test('변이R70: v27 조각에 DELETE 나 키 없는 UPDATE 를 넣거나 정의, CHECK, 자기 확인을 어긋나게 하면 ③w3 이 실패한다', () => {
  assert.throws(() => checks.v27Frag(mutate(V27_FRAG, "SELECT IF(@go, '휴가 종류 표, 전체 휴가 표", "DELETE FROM cal_leave_day WHERE user_id > 0;\nSELECT IF(@go, '휴가 종류 표, 전체 휴가 표"), CANON_CAL), /DELETE 가 있다/);
  assert.throws(() => checks.v27Frag(mutate(V27_FRAG, "UPDATE cal_schema_meta SET v = '27', updated_at = UTC_TIMESTAMP(3)\n WHERE k = 'db_structure_version' AND v = '26';",
    "UPDATE cal_schema_meta SET v = '27', updated_at = UTC_TIMESTAMP(3);"), CANON_CAL), /정확한 모양\(키 칸 WHERE\)/);
  assert.throws(() => checks.v27Frag(mutate(V27_FRAG, 'CHECK (total_days >= 0 AND total_days <= 99.5)', 'CHECK (total_days >= 0 AND total_days <= 365)'), CANON_CAL), /정본과 글자까지 같지 않다/);
  assert.throws(() => checks.v27Frag(V27_FRAG, mutate(CANON_CAL, 'CHECK (src IN (1, 2))', 'CHECK (src IN (1, 2, 3))')), /정본과 글자까지 같지 않다|출처 CHECK/);
  assert.throws(() => checks.v27Frag(mutate(V27_FRAG, "SET @go := (@m_cur <=> '26');", "SET @go := (@m_cur <=> '25');"), CANON_CAL), /자기 확인/);
  assert.throws(() => checks.v27Frag(mutate(V27_FRAG, "(2, ''반차'', 0.50, 4.00, 20, 1)", "(2, ''반차'', 0.50, 3.00, 20, 1)"), CANON_CAL), /글자까지 같지 않다/);
});
