// 구분/상태 ENUM → 룩업 코드테이블(section_code/status_code) + FK 전환 + note 컬럼 (2026-07-24).
// 발주처(customer) 패턴을 대칭 복제. 실 MySQL 검증은 코디네이터 게이트; 여기서는 스키마·마이그레이션·호스트·브리지·웹의
// 계약을 소스에서 못박는다(회귀 방지). 순수 로직(코드목록 파싱·순서 스왑)은 JS로 포팅해 동작을 확인한다.
import { test, assert, loadAppSource, extractFunction, stripCsComments, extractCsMember, readText } from './harness.mjs';

const src = loadAppSource();
const projectDb = readText(new URL('../widget/ProjectDb.cs', import.meta.url));
const mainWindow = readText(new URL('../widget/MainWindow.xaml.cs', import.meta.url));
// ★ 2026-10-15 db/schema.sql 과 db/deploy/migrate.ps1 은 지웠다(CODE-TABLE-IDS §8-2). 구조의 정본은 schema-structure.sql 하나다.
//   코드표 번호 키 전환(이관 SQL, setup 변환, 고정 번호)의 계약은 tests/code-ids-db.test.mjs 가 본다.
const schemaDeploy = readText(new URL('../db/deploy/schema-structure.sql', import.meta.url));

// ══ 범위 고정 도구 ═════════════════════════════════════════════════════
// ★ 2026-09-04 변이감사(P5)로 드러난 구멍: 이 파일의 여러 단언이 **파일 전체**에 대한
//   존재검사였다. 같은 문자열이 여러 곳에 있으면 한 곳이 망가져도 나머지가 단언을
//   만족시켜 게이트가 초록으로 남는다. 실측(896 pass / 0 fail / exit 0 = 전부 조용히 통과):
//     · 부팅(11742)의 hpost({ cmd:'loadCodes' }) 만 지움
//     · 모달 프리로드(6918)의 loadCodes 만 지움
//     · 부팅+모달 **둘 다** 지우고 codeSend 후 갱신만 남김
//       ↑ 이 제품은 코드 CRUD 를 한 번이라도 하기 전까지 구분·상태 드롭다운이 세션 내내 빈 채다.
//     · 부팅의 hpost({ cmd:'loadProjects' }) 를 지움(공식 과제 조회 자체가 사라짐)
//   그래서 아래 검사들은 **경로별로 범위를 잘라** 본다. 존재검사는 '어딘가 남아 있는가'를
//   재지 '그 경로가 하는가'를 재지 못한다.

// 변이 주입 도우미 — 대상 문자열이 없으면 변이 자체가 무효이므로 그 자리에서 실패시킨다.
function mutate(from, to, base) {
  const out = base.replace(from, to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다(대상 문자열 없음): ${from}`);
  return out;
}

// 주석 제거 — 계약이 보는 것은 **호출**이지 글자가 아니다(설명 주석에 hpost({cmd:'loadCodes'})
// 라고 적어 두면 존재검사가 그걸로 만족해 버린다). 줄끝 \r 대비로 \r*\n 으로 쪼갠다.
function stripJsComments(text) {
  const t = text.replace(/\/\*[\s\S]*?\*\//g, ' ');
  return t.split(/\r*\n/).map((l) => l.replace(/(^|\s)\/\/[^\r\n]*$/, '')).join('\n');
}

// ── C# 멤버 슬라이서 ───────────────────────────────────────────────────
// ★ 2026-09-10 리뷰가 잡은 두 번째 구멍: 아래 호스트 계약들이 `indexOf('이름')` 부터
//   `indexOf('다음 이름')` 까지를 잘라 쓰고 있었다. 그 방식은 **소스에 있는 멤버 순서**를
//   계약으로 삼는다 — 순서가 바뀌면 시험이 깨지고(TRASH-DELETE §11-7 이 그 사고다),
//   더 나쁘게는 **끝 마커 없이 자르면 파일 끝까지 끌어온다**(`CountActiveProjectsByCodeAsync`
//   부터 EOF 까지가 그랬고, 그 뒤에 붙은 휴지통 블록을 통째로 삼키고 있었다).
//   범위가 넓어진 슬라이스는 조용히 힘이 빠진다 — 검사가 '이 멤버가 하는가' 대신
//   '아래 어딘가에 있는가' 를 재게 된다.
//   그래서 **중괄호 짝**으로 그 멤버 하나만 자른다 — 그 기계는 harness.mjs 의 extractCsMember 다.

// 주석 제거(stripCsComments) · 멤버 슬라이스(extractCsMember) 는 **하네스의 정본**을 쓴다.
//   ★ 2026-09-18 까지 이 파일은 자기 사본을 안고 있었다. 사본은 반드시 낡는다 — 정본이 뒤에 배운
//     식(=>) 본문·축자 문자열(@"C:\dir\")·"선언이 아니라 호출 자리" 판별을 사본만 모른 채
//     그대로 초록을 냈다. 슬라이서는 한 곳에만 둔다(harness.mjs).

// 시그니처 조각부터 중괄호 짝이 맞는 곳까지 — 여기에 이 파일만의 조건을 하나 더 건다:
//   ★ **시그니처가 유일해야 한다.** 하네스는 '첫 자리' 를 자르고 그 자리가 선언인지까지는 보지만,
//     같은 시그니처가 두 번 있으면 어느 쪽을 본 것인지 말해 주지 않는다. 이 파일의 계약은 전부
//     'CRUD 멤버 하나가 무엇을 하는가' 라서, 둘 중 하나만 본 초록은 판정이 아니다.
function csMember(source, sig) {
  const code = stripCsComments(source);
  const s = code.indexOf(sig);
  assert.ok(s >= 0, `C# 멤버를 찾지 못했다: ${sig}`);
  assert.strictEqual(code.indexOf(sig, s + 1), -1, `C# 멤버 시그니처가 여러 번 나온다: ${sig}`);
  return extractCsMember(source, sig);
}

// 코드테이블 CRUD 멤버들의 시그니처 — 한곳에 모아 둔다(개명되면 여기 한 줄만 고친다).
//  ★ 2026-10-15 — 추가만 이름으로 받고 개명·숨김·순서·참조 수는 번호로 받는다(CODE-TABLE-IDS §4).
const SIG = {
  resolve:  'private static bool ResolveCodeKind(string? kind, out string table, out string idCol)',
  add:      'public async Task<(bool ok, string msg)> AddCodeAsync(string? kind, string? name)',
  rename:   'public async Task<(bool ok, string msg)> RenameCodeAsync(string? kind, int id, string? newName)',
  setActive:'public async Task<(bool ok, string msg)> SetCodeActiveAsync(string? kind, int id, bool active)',
  reorder:  'public async Task<(bool ok, string msg)> ReorderCodesAsync(string? kind, IReadOnlyList<int>? orderedIds)',
  refCount: 'public async Task<(bool ok, int count, string msg)> CountActiveProjectsByCodeAsync(string? kind, int id)',
};

// C# 소스에서 [시작 선언, 다음 선언) 구간만 잘라낸다. 두 마커가 다 있고 순서가 맞아야 한다
// (마커가 사라진 채 빈 슬라이스로 통과하는 오탐을 막는다).
function csSlice(source, startMarker, endMarker) {
  const i = source.indexOf(startMarker);
  assert.ok(i >= 0, `범위 시작 마커를 찾지 못했다: ${startMarker}`);
  const j = source.indexOf(endMarker, i + startMarker.length);
  assert.ok(j > i, `범위 끝 마커를 찾지 못했다(또는 순서가 뒤집혔다): ${endMarker}`);
  return source.slice(i, j);
}

// 웹 부팅 경로 — 최상위 `if(HOST){ // 데스크톱 위젯 모드 … }` 블록. **함수가 아니라서**
// extractFunction 으로는 잡히지 않는다(이 소스에 bootstrap 이라는 함수는 없다).
// 바로 뒤에 오는 `dayInstall();` 줄(부팅 구역의 끝)을 끝으로 삼는다. 단계 B 전에는 뒤의 `function hpost(o){` 였는데 hpost 는 core.js 로 갔다.
const BOOT_HEAD = 'if(HOST){ // 데스크톱 위젯 모드';
const BOOT_TAIL = '\ndayInstall();';
function bootBlock(source) {
  const i = source.indexOf(BOOT_HEAD);
  assert.ok(i >= 0, `부팅 블록(${BOOT_HEAD})을 찾지 못했다 — 부팅 경로 계약이 통째로 무력화된다`);
  const j = source.indexOf(BOOT_TAIL, i);
  assert.ok(j > i, `부팅 블록의 끝(${BOOT_TAIL})을 찾지 못했다`);
  return stripJsComments(source.slice(i, j));
}

// hpost({ cmd:'loadCodes' }) — 공백 유무 두 표기(부팅은 cmd:'…', 나머지는 cmd: '…')를 모두 받는다.
const HPOST_CODES = /hpost\(\s*\{\s*cmd:\s*'loadCodes'\s*\}\s*\)/;
const HPOST_CODES_G = /hpost\(\s*\{\s*cmd:\s*'loadCodes'\s*\}\s*\)/g;
const HPOST_PROJECTS = /hpost\(\s*\{\s*cmd:\s*'loadProjects'\s*\}\s*\)/;

// ── 검사 함수(테스트 + 변이 주입이 같은 함수를 쓴다) ────────────────────
const checks = {
  // 부팅 경로가 카탈로그 소스를 **직접** 싣는가. 모달 프리로드로 대체되지 않는다 —
  // 모달을 열기 전까지 offSections/offStatuses 가 []라 그룹 정렬(rank)이 전부 '미발견'이 된다.
  bootLoadsCatalog(source) {
    const boot = bootBlock(source);
    assert.ok(HPOST_CODES.test(boot),
      '부팅에서 loadCodes 를 부르지 않는다(드롭다운·그룹정렬 소스가 빈 채로 시작한다)');
    assert.ok(HPOST_PROJECTS.test(boot),
      '부팅에서 loadProjects 를 부르지 않는다(공식 과제 목록 조회 자체가 사라진다)');
  },
  // 모달 프리로드 — 부팅 뒤 DB 에서 코드가 바뀌었을 수 있으므로 열 때 한 번 더 싣는다.
  modalPreloadsCodes(source) {
    const b = stripJsComments(extractFunction(source, 'openOfficialModal'));
    assert.ok(HPOST_CODES.test(b), '공식과제 모달 프리로드에 loadCodes 가 없다(모달이 낡은 코드목록으로 그려진다)');
    assert.ok(/hpost\(\s*\{\s*cmd:\s*'loadCustomers'\s*\}\s*\)/.test(b), '공식과제 모달 프리로드에 loadCustomers 가 없다');
  },
  // 코드 CRUD 성공 후 갱신 — 세 번째 경로.
  codeSendReloadsCodes(source) {
    const b = stripJsComments(extractFunction(source, 'codeSend'));
    assert.ok(HPOST_CODES.test(b), 'codeSend 성공 후 드롭다운 갱신(loadCodes)이 없다');
  },
  // 연결 회복 후 갱신 — 네 번째 경로(2026-10-01, docs/OFFLINE-RESILIENCE.md S5). 끊겼다가 붙으면
  // 과제 목록과 함께 코드도 다시 싣는다(connReloadCatalog). 로그인 뒤·실패 뒤 부팅 성공도 이 한 함수를 지난다.
  recoveryReloadsCodes(source) {
    const b = stripJsComments(extractFunction(source, 'connReloadCatalog'));
    assert.ok(HPOST_CODES.test(b), '연결 회복 경로(connReloadCatalog)에 loadCodes 가 없다 — 끊긴 사이 바뀐 코드목록이 낡은 채 남는다');
    assert.ok(HPOST_PROJECTS.test(b), '연결 회복 경로(connReloadCatalog)에 loadProjects 가 없다');
  },
  // 회의실 관리(관리자) 성공 후 갱신: 다섯째 경로(2026-10-21, docs/SHARED-ROOMS.md). loadCodes 가 공용 회의실
  // 목록(__applyCodes 의 세 번째)도 싣으므로 관리 화면에서 고친 목록이 열린 장소 칸에 바로 따라온다.
  roomSendReloadsCodes(source) {
    const b = stripJsComments(extractFunction(source, 'raSend'));
    assert.ok(HPOST_CODES.test(b), '회의실 관리(raSend) 성공 후 loadCodes 가 없다. 장소 칸 추천이 낡은 채 남는다');
  },
  // 관리 창(2026-10-22, docs/ADMIN-WINDOW.md): 여섯째 경로. 관리 창은 내 달력을 부팅하지 않으므로 목록을 따로 받는다
  // (adminWinLoadCatalog. 부팅과 관문 복귀가 부른다). 회신은 목록 갱신 알림이라 메인 창도 함께 받는다.
  adminWinLoadsCatalog(source) {
    const b = stripJsComments(extractFunction(source, 'adminWinLoadCatalog'));
    assert.ok(HPOST_CODES.test(b), '관리 창의 목록 받기(adminWinLoadCatalog)에 loadCodes 가 없다. 관리 창의 구분, 상태, 회의실이 빈 채로 시작한다');
    assert.ok(HPOST_PROJECTS.test(b), '관리 창의 목록 받기(adminWinLoadCatalog)에 loadProjects 가 없다');
    assert.ok(/adminWinLoadCatalog()/.test(stripJsComments(extractFunction(source, 'adminWinBoot'))), '관리 창 부팅이 목록을 받지 않는다');
  },
  // 호출부는 정확히 여섯 곳이다. 일곱째가 생기면 '한 곳이 망가져도 다른 곳이 만족시키는' 구멍이
  // 다시 열리므로, 그때는 그 경로에 대한 범위고정 단언도 위에 함께 늘려야 한다.
  loadCodesCallSites(source) {
    const n = (stripJsComments(source).match(HPOST_CODES_G) || []).length;
    assert.strictEqual(n, 6,
      `loadCodes 호출부가 6곳(부팅·모달 프리로드·codeSend 후·연결 회복·회의실 관리 후·관리 창 목록 받기)이 아니다(실측 ${n}곳)`);
  },
  // 활성 코드 로더(드롭다운 소스)는 sort_order 순 — 로더 **구간 안에서** 확인한다.
  activeLoaderSorted(pdb) {
    const b = csSlice(pdb, 'private async Task<string?> LoadActiveCodesJsonAsync',
                           'public async Task<string?> LoadCodesFullJsonAsync');
    assert.ok(/WHERE is_active=1 ORDER BY sort_order, name/.test(b), '활성 코드 로더가 sort_order 순이 아니다');
  },
  // full 로더(관리 화면)는 활성 먼저 · 그 안에서 sort_order.
  fullLoaderSorted(pdb) {
    const b = csSlice(pdb, 'public async Task<string?> LoadCodesFullJsonAsync',
                           'private static async Task<HashSet<int>> LoadCodeIdSetAsync');
    assert.ok(/ORDER BY is_active DESC, sort_order, name/.test(b), 'full 로더 정렬이 다르다');
  },
  // note 는 쓰기(UpsertProjectAsync)·바인딩(BindProject)·읽기(LoadProjectsJsonAsync) 세 구간에
  // 각각 있어야 한다. 한 구간에서 빠져도 다른 구간의 같은 문자열이 존재검사를 만족시키면 안 된다.
  noteWiredPerScope(pdb) {
    const up = csSlice(pdb, 'public async Task<(bool ok, string msg, bool needConfirm)> UpsertProjectAsync',
                            'private static async Task<(string pn, string cn, string cust)?> FindSimilarActiveAsync');
    //  {0,120}: 2026-10-22 개발시작일(dev_start_date) 칸이 INSERT 열 목록에 늘었다(구조 17).
    assert.ok(/INSERT INTO project \(section_id, customer_id, project_name, contract_name, common_name, [\s\S]{0,120}status_id, note\)/.test(up),
      'UpsertProjectAsync 의 INSERT 에 note 가 없다');
    assert.ok(/status_id=@st, note=@note WHERE uid=@uid/.test(up), 'UpsertProjectAsync 의 UPDATE 에 note 가 없다');
    const bind = csSlice(pdb, 'private static void BindProject',
                              'public async Task<(bool ok, string msg)> SetProjectActiveAsync');
    assert.ok(/AddWithValue\("@note", nt\)/.test(bind),
      'BindProject 에 note 바인딩이 없다(INSERT/UPDATE 둘 다 @note 미바인딩으로 터진다)');
    const sel = csSlice(pdb, 'public async Task<string?> LoadProjectsJsonAsync',
                             'public async Task<string?> LoadCustomersJsonAsync');
    assert.ok(/st\.name AS status, p\.status_id, p\.note, p\.is_active /.test(sel),
      'LoadProjectsJsonAsync 의 SELECT 에 note 가 없다(저장은 되는데 다시 읽히지 않는다)');
  },
};

// ── 스키마: 코드테이블 · FK · note ─────────────────────────────────────
//  ★ 2026-10-15 코드표 번호 키(CODE-TABLE-IDS §2). 기본키는 번호(section_id, status_id, customer_id), 이름은 UNIQUE 라벨,
//    project 는 번호로 가리키고 FK 는 ON UPDATE RESTRICT ON DELETE RESTRICT 다(번호는 바뀌지 않아 CASCADE 가 필요 없다).
//    옛 db/schema.sql 은 지웠다. 구조의 정본은 schema-structure.sql 하나다.
for (const [label, sql] of [['deploy/schema-structure.sql', schemaDeploy]]) {
  test(`스키마(${label}): section_code/status_code 테이블(번호 PK·name UNIQUE·sort_order·is_active)`, () => {
    for (const [t, id] of [['section_code', 'section_id'], ['status_code', 'status_id']]) {
      const at = sql.indexOf('CREATE TABLE ' + t + ' (');
      assert.ok(at >= 0, `${t} 테이블 정의가 없다`);
      const block = sql.slice(at, sql.indexOf('ENGINE=InnoDB', at));
      assert.ok(new RegExp('PRIMARY KEY \\(' + id + '\\)').test(block), `${t} 의 기본키가 ${id} 가 아니다`);
      assert.ok(new RegExp(id + '\\s+SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT').test(block), `${t}.${id} 가 SMALLINT UNSIGNED AUTO_INCREMENT 가 아니다`);
      assert.ok(/name\s+VARCHAR\(50\)\s+NOT NULL/.test(block), `${t}.name VARCHAR(50) NOT NULL이 아니다`);
      assert.ok(new RegExp('UNIQUE KEY uq_' + t + '_name \\(name\\)').test(block), `${t}.name 에 UNIQUE 가 없다(옛 기본키가 하던 중복 막기)`);
      assert.ok(/sort_order\s+INT\s+NOT NULL DEFAULT 0/.test(block), `${t}.sort_order 정의가 다르다`);
      assert.ok(/is_active\s+TINYINT\(1\)\s+NOT NULL DEFAULT 1/.test(block), `${t}.is_active 정의가 다르다`);
    }
  });
  test(`스키마(${label}): project.section_id NOT NULL, status_id NULL, note VARCHAR(500) NOT NULL DEFAULT ''`, () => {
    assert.ok(/\n\s*section_id\s+SMALLINT UNSIGNED NOT NULL,/.test(sql), 'project.section_id 가 SMALLINT UNSIGNED NOT NULL 이 아니다');
    assert.ok(/\n\s*status_id\s+SMALLINT UNSIGNED NULL DEFAULT NULL,/.test(sql), 'project.status_id 가 SMALLINT UNSIGNED NULL 이 아니다');
    assert.ok(/note\s+VARCHAR\(500\) NOT NULL DEFAULT ''/.test(sql), "project.note가 NOT NULL DEFAULT ''가 아니다");
    assert.ok(!/section\s+ENUM/.test(sql) && !/status\s+ENUM/.test(sql), 'ENUM 정의가 남아 있다');
    assert.ok(!/^\s*(section|status|customer)\s+VARCHAR/m.test(sql), 'project 에 옛 이름 참조 열(section/status/customer VARCHAR)이 남아 있다');
  });
  test(`스키마(${label}): FK fk_project_section_id/status_id/customer_id = ON UPDATE RESTRICT ON DELETE RESTRICT`, () => {
    assert.ok(/CONSTRAINT fk_project_section_id FOREIGN KEY \(section_id\) REFERENCES section_code\(section_id\)[\s\S]{0,80}ON UPDATE RESTRICT ON DELETE RESTRICT/.test(sql),
      'fk_project_section_id 가 없거나 RESTRICT/RESTRICT 가 아니다');
    assert.ok(/CONSTRAINT fk_project_status_id FOREIGN KEY \(status_id\) REFERENCES status_code\(status_id\)[\s\S]{0,80}ON UPDATE RESTRICT ON DELETE RESTRICT/.test(sql),
      'fk_project_status_id 가 없거나 RESTRICT/RESTRICT 가 아니다');
    assert.ok(/CONSTRAINT fk_project_customer_id FOREIGN KEY \(customer_id\) REFERENCES customer\(customer_id\)[\s\S]{0,80}ON UPDATE RESTRICT ON DELETE RESTRICT/.test(sql),
      '발주처 FK(fk_project_customer_id)가 없거나 RESTRICT/RESTRICT 가 아니다');
    assert.ok(!/ON UPDATE CASCADE/.test(sql), '과제 트랙에 ON UPDATE CASCADE 가 남아 있다(번호 키는 바뀌지 않는다)');
  });
  test(`스키마(${label}): DROP 순서 — project 먼저, 코드테이블 포함`, () => {
    const iProj = sql.indexOf('DROP TABLE IF EXISTS project;');
    const iSec = sql.indexOf('DROP TABLE IF EXISTS section_code;');
    const iSt = sql.indexOf('DROP TABLE IF EXISTS status_code;');
    assert.ok(iProj >= 0 && iSec >= 0 && iSt >= 0, '코드테이블 DROP이 없다');
    assert.ok(iProj < iSec && iProj < iSt, 'project를 코드테이블보다 먼저 DROP하지 않는다(FK 참조 순서)');
  });
  test(`스키마(${label}): 코드테이블 표준 시드(고정 번호 1 일반계약, 2 선진행, 3 사업부관리 / 1 진행중, 2 종료, 3 1차 납품완료, 4 미정)`, () => {
    assert.ok(/INSERT INTO section_code \(section_id, name, sort_order\) VALUES\s*\(1, '일반계약', 10\), \(2, '선진행', 20\), \(3, '사업부관리', 30\);/.test(sql),
      'section_code 시드가 없거나 고정 번호·sort_order가 다르다');
    assert.ok(/INSERT INTO status_code \(status_id, name, sort_order\) VALUES\s*\(1, '진행중', 10\), \(2, '종료', 20\), \(3, '1차 납품완료', 30\), \(4, '미정', 40\);/.test(sql),
      'status_code 시드가 없거나 고정 번호가 다르다');
  });
}

// ── (옛) 마이그레이션 계약 세 건은 지웠다. db/deploy/migrate.ps1 을 2026-10-15 에 지웠다(git 이력에 있다).
//    지금 남은 이관 파일(migrate-2026-10-15-code-ids.sql)의 계약은 tests/code-ids-db.test.mjs 에 있다.

// ── 호스트 ProjectDb — 코드 CRUD·로더·검증·note ─────────────────────────
test('호스트: 하드코딩 Sections/Statuses 배열이 제거됐다(코드테이블 로드로 대체)', () => {
  assert.ok(!/private static readonly string\[\] Sections/.test(projectDb), 'Sections 하드코딩 배열이 남아 있다');
  assert.ok(!/private static readonly string\[\] Statuses/.test(projectDb), 'Statuses 하드코딩 배열이 남아 있다');
});
test('호스트: ResolveCodeKind가 section→section_code/section_id, status→status_code/status_id로 해석', () => {
  const b = csMember(projectDb, SIG.resolve);
  assert.ok(/case "section": table = "section_code"; idCol = "section_id";/.test(b), 'section 매핑이 다르다');
  assert.ok(/case "status":\s+table = "status_code";\s+idCol = "status_id";/.test(b), 'status 매핑이 다르다');
  assert.ok(/default:[\s\S]{0,60}return false;/.test(b), '알 수 없는 kind 방어(default→false)가 없다');
});
test('호스트: 코드 로더 5종(활성 sections/statuses·full·idset) 존재', () => {
  for (const m of ['LoadSectionCodesJsonAsync', 'LoadStatusCodesJsonAsync', 'LoadCodesFullJsonAsync', 'LoadCodeIdSetAsync']) {
    assert.ok(new RegExp('Task[^\\n]*' + m).test(projectDb), `${m}가 없다`);
  }
  // 드롭다운 로더는 활성만 sort_order 순
  assert.ok(/WHERE is_active=1 ORDER BY sort_order, name/.test(projectDb), '활성 코드 로더가 sort_order 순이 아니다');
  // full 로더는 활성 먼저 sort_order
  assert.ok(/ORDER BY is_active DESC, sort_order, name/.test(projectDb), 'full 로더 정렬이 다르다');
  // ★ 위 두 줄은 파일 전체 존재검사다 — 같은 SQL 을 쓰는 로더가 하나 더 생기면 진짜 로더가
  //   망가져도 통과한다(P5 와 같은 형태). 그래서 로더 구간 안에서 한 번 더 못박는다.
  checks.activeLoaderSorted(projectDb);
  checks.fullLoaderSorted(projectDb);
});
test('호스트: 코드 CRUD 5종(add/rename/setActive/reorder/refCount) 존재 + kind 파라미터', () => {
  for (const m of ['AddCodeAsync', 'RenameCodeAsync', 'SetCodeActiveAsync', 'ReorderCodesAsync', 'CountActiveProjectsByCodeAsync']) {
    assert.ok(new RegExp('public async Task[^\\n]*' + m + '\\(string\\? kind').test(projectDb), `${m}(kind …)가 없다`);
  }
});
test('호스트: rename은 번호로 찾은 한 행 UPDATE(project 를 건드리지 않는다) · reorder는 트랜잭션·번호', () => {
  const rn = csMember(projectDb, SIG.rename);
  assert.ok(/UPDATE \{table\} SET name=@new WHERE \{idCol\}=@id/.test(rn), '코드 개명이 번호로 찾은 한 행 UPDATE 가 아니다');
  assert.ok(!/UPDATE project SET/.test(rn), 'rename이 project를 직접 UPDATE한다(번호로 가리키므로 조인이 따라와야 한다)');
  assert.ok(!/WHERE name=/.test(rn), 'rename 이 아직 이름으로 찾는다');
  const ro = csMember(projectDb, SIG.reorder);
  assert.ok(/BeginTransactionAsync/.test(ro) && /SET sort_order=@s WHERE \{idCol\}=@id/.test(ro), 'reorder가 트랜잭션 번호 sort_order 재부여가 아니다');
});
// 2026-10-15 리뷰: 코드 순서도 직급 순서(TitleReorderAsync)처럼 **활성 전부**가 와야 한다. 받은 번호 집합이
//   지금의 활성 집합과 다르면(중복, 빠짐, 낯선 번호) 화면이 낡은 것이라 아무것도 쓰지 않고 같은 문장으로 거부한다.
function codeReorderStaleCheck(cs) {
  const ro = csMember(cs, SIG.reorder);
  assert.ok(/SELECT \{idCol\} AS cid FROM \{table\} WHERE is_active=1 FOR UPDATE/.test(ro),
    '코드 순서가 지금의 **활성** 집합을 잠근 채 읽지 않는다(판정과 갱신 사이가 열린다)');
  assert.ok(/given\.Count != kept\.Count \|\| given\.Count != live\.Count \|\| !given\.SetEquals\(live\)/.test(ro),
    '코드 순서가 받은 집합(중복 없음)과 활성 집합을 대조하지 않는다');
  const rej = /if \(given\.Count != kept\.Count[^)]*\)\)\s*\{([\s\S]*?)\}/.exec(ro);
  assert.ok(rej && /SafeRollbackAsync\(tx\)/.test(rej[1]) && /return \(false, OrgTitleStaleMsg\);/.test(rej[1]),
    '낡은 화면의 코드 순서를 롤백하고 직급 순서와 같은 문장(OrgTitleStaleMsg)으로 거부하지 않는다');
  const check = ro.indexOf('given.SetEquals(live)');
  const write = ro.indexOf('SET sort_order=@s');
  assert.ok(check > 0 && write > check, '코드 순서가 집합을 대조하기 전에 sort_order 를 쓴다');
  assert.ok(/foreach \(int cid in kept\)/.test(ro), '코드 순서가 걸러 낸 목록(kept)이 아니라 받은 그대로를 다시 매긴다');
}
test('호스트: 코드 순서는 활성 전부를 받아야 한다(집합 대조, 중복과 빠짐 거부, 직급 순서와 같은 문장)', () => codeReorderStaleCheck(projectDb));
test('변이: 코드 순서의 집합 대조를 끄거나 거부 문장을 바꾸면 잡는다', () => {
  assert.throws(() => codeReorderStaleCheck(mutate('if (given.Count != kept.Count || given.Count != live.Count || !given.SetEquals(live))',
    'if (given.Count != kept.Count || !given.IsSubsetOf(live))', projectDb)), /대조하지 않는다/);
  const reorderAt = projectDb.indexOf(SIG.reorder);
  const tail = projectDb.slice(reorderAt).replace('_log(lbl + " 순서변경 거부: 받은 " + kept.Count + "개 / 활성 " + live.Count + "개, 화면이 낡았다");\n                        return (false, OrgTitleStaleMsg);',
    '_log(lbl + " 순서변경 거부: 받은 " + kept.Count + "개 / 활성 " + live.Count + "개, 화면이 낡았다");\n                        return (false, "다시 시도하세요.");');
  assert.notStrictEqual(tail, projectDb.slice(reorderAt), '변이 준비 실패');
  assert.throws(() => codeReorderStaleCheck(projectDb.slice(0, reorderAt) + tail), /같은 문장/);
  assert.doesNotThrow(() => codeReorderStaleCheck(projectDb));
});
test('호스트: 복구(setActive true)는 sort_order를 MAX+10으로 재부여 — 활성 순번 충돌 방지', () => {
  // 왜: 숨김은 sort_order를 그대로 두는데 reorder는 '활성 값만' 10·20·30…으로 재부여한다.
  // 옛 순번을 들고 복구되면 활성끼리 sort_order가 겹쳐 드롭다운 순서가 이름 tiebreak에 좌우된다.
  // (루프 UI 정합성 테스트 I5로 실측된 결함 — tests/loop-ui-integrity.mjs)
  const sa = csMember(projectDb, SIG.setActive);
  assert.ok(/is_active=1, *sort_order=\(SELECT/.test(sa), '복구가 sort_order를 재부여하지 않는다(순번 충돌 재발)');
  assert.ok(/COALESCE\(MAX\(sort_order\),0\)\+10/.test(sa), '복구 순번이 MAX+10(맨 뒤)이 아니다');
  assert.ok(/UPDATE \{table\} SET is_active=0 WHERE \{idCol\}=@id/.test(sa), '숨김은 번호로 찾고 sort_order를 건드리지 않아야 한다');
});
test('호스트: add는 1062로 활성/숨김 구분 · refCount는 활성 과제만', () => {
  const ad = csMember(projectDb, SIG.add);
  assert.ok(/mex\.Number == 1062/.test(ad) && /숨김 처리된 동일/.test(ad) && /이미 등록된/.test(ad), '1062 활성/숨김 분기가 없다');
  const rc = csMember(projectDb, SIG.refCount);
  assert.ok(/SELECT COUNT\(\*\) FROM project WHERE \{projCol\}=@id AND is_active=1/.test(rc), 'refCount가 활성 과제만 번호로 세지 않는다');
});
test('호스트: UpsertProjectAsync — note 파라미터 + 코드테이블 로드 검증(하드코딩 아님)', () => {
  const up = projectDb.slice(projectDb.indexOf('public async Task<(bool ok, string msg, bool needConfirm)> UpsertProjectAsync'),
                             projectDb.indexOf('private static async Task<(string pn, string cn, string cust)?> FindSimilarActiveAsync'));
  assert.ok(/string\? note = null, bool confirmSimilar = false/.test(up), 'note 파라미터가 없다');
  assert.ok(/string nt = \(note \?\? ""\)\.Trim\(\);/.test(up), 'note TRIM이 없다');
  // 코드 존재 검증을 코드테이블 로드로(하드코딩 배열 IndexOf 아님). 2026-10-15 부터 번호 집합이다.
  assert.ok(/LoadCodeIdSetAsync\(conn, cts\.Token, "section_code", "section_id", activeOnly: false\)/.test(up), 'section 검증이 코드테이블 로드가 아니다');
  assert.ok(/LoadCodeIdSetAsync\(conn, cts\.Token, "status_code", "status_id", activeOnly: false\)/.test(up), 'status 검증이 코드테이블 로드가 아니다');
  assert.ok(!/Array\.IndexOf\(Sections|Array\.IndexOf\(Statuses/.test(projectDb), '하드코딩 배열 검증이 남아 있다');
});
test('호스트: INSERT/UPDATE/SELECT에 note 반영', () => {
  assert.ok(/INSERT INTO project \(section_id, customer_id, project_name, contract_name, common_name, [\s\S]{0,120}status_id, note\)/.test(projectDb), 'INSERT에 note가 없다');   // {0,120}: 개발시작일 칸(구조 17)
  assert.ok(/status_id=@st, note=@note WHERE uid=@uid/.test(projectDb), 'UPDATE에 note가 없다');
  assert.ok(/p\.status_id, p\.note, p\.is_active /.test(projectDb), 'SELECT에 note가 없다');
  assert.ok(/AddWithValue\("@note", nt\)/.test(projectDb), 'note 바인딩이 없다');
  // ★ 위 네 줄도 파일 전체 존재검사다 — 쓰기·바인딩·읽기 세 구간으로 잘라 각각 못박는다.
  checks.noteWiredPerScope(projectDb);
});
test('호스트: MySqlMsg가 FK 3종을 제약명으로 구분', () => {
  const m = projectDb.slice(projectDb.indexOf('private static string MySqlMsg'), projectDb.indexOf('private static string NormalizeName'));
  //  ★ v13 정본(schema-structure.sql)의 명시 제약 이름으로 가른다.
  assert.ok(/m\.Contains\("fk_project_section_id"\)/.test(m) && /등록되지 않은 구분입니다/.test(m), 'section FK 안내가 없다');
  assert.ok(/m\.Contains\("fk_project_status_id"\)/.test(m) && /등록되지 않은 상태입니다/.test(m), 'status FK 안내가 없다');
  assert.ok(/등록되지 않은 발주처입니다/.test(m), '발주처 FK 안내가 사라졌다');
});

// ── 브리지 MainWindow ───────────────────────────────────────────────────
test('브리지: 코드 cmd 7종 + saveProject가 note 전달', () => {
  for (const c of ['loadCodes', 'getCodesFull', 'codeAdd', 'codeRename', 'codeSetActive', 'codeReorder', 'codeRefCount']) {
    assert.ok(new RegExp('case "' + c + '":').test(mainWindow), `case "${c}"가 없다`);
  }
  assert.ok(/GetStr\(doc, "note"\), GetBool\(doc, "confirm"\)/.test(mainWindow), 'saveProject가 note를 읽지 않는다');
  assert.ok(/note: note/.test(mainWindow), 'note를 UpsertProjectAsync로 전달하지 않는다');
});
test('브리지: __applyCodes로 sections/statuses 2배열 전달 · 코드 Run*는 ReplyOnUi', () => {
  assert.ok(/LoadSectionCodesJsonAsync\(\)[\s\S]{0,200}LoadStatusCodesJsonAsync\(\)[\s\S]{0,200}window\.__applyCodes/.test(mainWindow),
    'LoadCodesToWebAsync가 두 코드목록을 __applyCodes로 넘기지 않는다');
  for (const m of ['RunAddCodeAsync', 'RunRenameCodeAsync', 'RunSetCodeActiveAsync', 'RunReorderCodesAsync', 'RunCodeRefCountAsync', 'RunLoadCodesFullAsync']) {
    const b = mainWindow.slice(mainWindow.indexOf('private async Task ' + m), mainWindow.indexOf('private async Task ' + m) + 400);
    assert.ok(/ReplyOnUi\(reqId,/.test(b), `${m}가 ReplyOnUi로 회신하지 않는다`);
  }
  // codeReorder는 번호 배열(ids) 수신 — 이름 배열은 개명 한 번에 어긋난다(CODE-TABLE-IDS §4)
  assert.ok(/RunReorderCodesAsync\(GetStr\(doc, "reqId"\), GetStr\(doc, "kind"\), GetIntArray\(doc, "ids"\)\)/.test(mainWindow), 'codeReorder가 ids 번호 배열을 읽지 않는다');
  for (const c of ['codeRename', 'codeSetActive', 'codeRefCount'])
    assert.ok(new RegExp('case "' + c + '":[^\\n]*\\n[^\\n]*GetInt\\(doc, "id"\\)').test(mainWindow), `${c} 가 번호(id)를 읽지 않는다`);
});

// ── 웹: 드롭다운 DB 로드 · __applyCodes · 코드 관리 · note · 인라인 제거 ──
test('웹: OFF_SECTIONS/OFF_STATUSES 상수 제거 → offSections/offStatuses 동적', () => {
  assert.ok(!/OFF_SECTIONS|OFF_STATUSES/.test(src), '하드코딩 구분/상태 상수가 남아 있다');
  assert.ok(/let offSections = \[\];/.test(src) && /let offStatuses = \[\];/.test(src), '동적 코드목록 변수가 없다');
});
test('웹: __applyCodes가 두 배열을 파싱해 offSections/offStatuses 채움', () => {
  const b = src.slice(src.indexOf('window.__applyCodes = function'), src.indexOf('window.__applyCodes = function') + 900);
  assert.ok(/offSections = parse\(sectionsJson/.test(b) && /offStatuses = parse\(statusesJson/.test(b), '코드목록 파싱이 없다');
  // 부팅·모달 열 때 loadCodes
  assert.ok(/hpost\(\{ cmd:'loadCodes' \}\)/.test(src) || /hpost\(\{ cmd: 'loadCodes' \}\)/.test(src), '부팅/모달에서 loadCodes 호출이 없다');
});
test('웹: 코드 관리 codeSend — 성공 시 loadCodes, 개명은 loadProjects까지', () => {
  const b = extractFunction(src, 'codeSend');
  assert.ok(/hostRequest\(cmd, Object\.assign\(\{ kind: codeKind \}/.test(b), 'codeSend가 kind를 함께 보내지 않는다');
  assert.ok(/hpost\(\{ cmd: 'loadCodes' \}\)/.test(b), '성공 후 드롭다운 갱신(loadCodes)이 없다');
  assert.ok(/cmd === 'codeRename'[\s\S]{0,60}loadProjects/.test(b), '개명 후 과제 표기 갱신(loadProjects)이 없다');
});
test('웹: 코드 관리 조작은 offEditGuard 게이트', () => {
  //  ★ 2026-10-06(ADMIN-HUB-4 후속) — 제자리 복구(codeDoShow)는 없어졌다: 숨긴 구분·상태의 복구는 회사 과제 휴지통이 한다.
  for (const fn of ['codeDoAdd', 'codeDoHide', 'codeBeginRename', 'codeMove']) {
    assert.ok(/offEditGuard\(/.test(extractFunction(src, fn)), `${fn}가 offEditGuard를 거치지 않는다`);
  }
});
test('웹: codeMove가 활성 순서 스왑 후 codeReorder(ids) 전송', () => {
  const b = extractFunction(src, 'codeMove');
  assert.ok(/codeList\.filter\(c => c\.active\)\.map\(c => c\.id\)/.test(b), '활성 순서 번호 배열을 만들지 않는다');
  assert.ok(/codeSend\('codeReorder', \{ ids: active \}/.test(b), 'codeReorder(ids) 전송이 없다');
});
test('웹: note — payload·mapDbRows·offEditOpen 반영, 편입분엔 안 넘어감(전시 미노출)', () => {
  const save = extractFunction(src, 'offEdSaveNow');
  assert.ok(/note: \(document\.getElementById\('offEdNote'\)/.test(save), 'saveProject payload에 note가 없다');
  const map = extractFunction(src, 'mapDbRows');
  assert.ok(/note:String\(r\.note \|\| ''\)/.test(map), 'mapDbRows에 note 매핑이 없다');
  assert.ok(/set\('offEdNote', c \? c\.note : ''\)/.test(src), 'offEditOpen이 note를 세팅하지 않는다');
  // 편입분(subscribeDbCat)엔 note 없음 — 라벨 최소 메타(name/color)만
  const sub = extractFunction(src, 'subscribeDbCat');
  assert.ok(!/note/.test(sub), '편입분에 note가 새어 든다(전시로 유출 위험)');
});

// ══ 카탈로그 소스 적재 — 경로별 범위 고정 ══════════════════════════════
// 위 '__applyCodes' 테스트의 마지막 줄은 src 전체 OR 존재검사라 세 호출부 중 둘이 사라져도
// 통과한다(감사 실측). 아래 셋은 **각 경로 안에서** 본다 — 한 경로가 사라지면 그 경로의 검사만 운다.

test('웹: 부팅 경로가 loadCodes·loadProjects 를 부른다(모달 프리로드로 대체 불가)', () => {
  checks.bootLoadsCatalog(src);
});

test('웹: 공식과제 모달 프리로드가 loadCodes·loadCustomers 를 부른다', () => {
  checks.modalPreloadsCodes(src);
});

test('웹: 연결 회복 경로가 loadCodes·loadProjects 를 다시 부른다', () => {
  checks.recoveryReloadsCodes(src);
});

test('웹: 회의실 관리(raSend) 성공 후 loadCodes 로 장소 칸 추천을 다시 싣는다', () => {
  checks.roomSendReloadsCodes(src);
});

test('웹: 관리 창(?win=admin)은 부팅에서 목록 받기(adminWinLoadCatalog)로 loadCodes·loadProjects 를 부른다(ADMIN-WINDOW)', () => {
  checks.adminWinLoadsCatalog(src);
});

test('웹: loadCodes 호출부는 정확히 6곳(부팅·모달 프리로드·codeSend 후·연결 회복·회의실 관리 후·관리 창 목록 받기)', () => {
  checks.loadCodesCallSites(src);
});

// ══ 변이 주입(검사가 실효성이 있는지 증명) ═════════════════════════════
// 각 변이는 감사에서 **실제로 조용히 통과했던** 파손이다. 검사가 안 잡으면 그 검사는 장식이다.

test('변이⑲: 부팅의 loadCodes 를 지우면 부팅 경로 검사가 실패한다(모달 프리로드가 남아 있어도)', () => {
  const bad = mutate("  hpost({ cmd:'loadCodes' });", '  ;', src);
  // 대조군 — 옛 판(파일 전체 OR 존재검사)은 이 상태를 여전히 통과시킨다. 그게 P5 의 구멍이었다.
  assert.ok(/hpost\(\{ cmd:'loadCodes' \}\)/.test(bad) || /hpost\(\{ cmd: 'loadCodes' \}\)/.test(bad),
    '변이 전제가 깨졌다 — 남은 호출부가 없어서 옛 존재검사도 잡아 버린다(이 변이는 무의미)');
  assert.throws(() => checks.bootLoadsCatalog(bad), /부팅에서 loadCodes 를 부르지 않는다/);
  assert.throws(() => checks.loadCodesCallSites(bad), /loadCodes 호출부가 6곳[\s\S]*아니다/);
});

test('변이⑳: 부팅의 loadProjects 를 지우면 부팅 경로 검사가 실패한다', () => {
  const bad = mutate("  hpost({ cmd:'loadProjects' });", '  ;', src);
  assert.throws(() => checks.bootLoadsCatalog(bad), /부팅에서 loadProjects 를 부르지 않는다/);
});

test('변이㉑: 모달 프리로드의 loadCodes 를 지우면 프리로드 검사가 실패한다', () => {
  const bad = mutate("if(HOST){ hpost({ cmd: 'loadCustomers' }); hpost({ cmd: 'loadCodes' }); }",
                     "if(HOST){ hpost({ cmd: 'loadCustomers' }); }", src);
  assert.ok(/hpost\(\{ cmd: 'loadCodes' \}\)/.test(bad), '변이 전제가 깨졌다(남은 호출부 없음)');
  assert.throws(() => checks.modalPreloadsCodes(bad), /모달 프리로드에 loadCodes 가 없다/);
  assert.throws(() => checks.loadCodesCallSites(bad), /loadCodes 호출부가 6곳[\s\S]*아니다/);
});

test('변이㉒: 부팅+모달을 동시에 지우고 codeSend 후 갱신만 남겨도 잡힌다(감사에서 가장 센 파손)', () => {
  // 이 제품은 코드 CRUD 를 한 번이라도 하기 전까지 구분·상태 드롭다운이 세션 내내 빈 채다.
  // 그런데 남은 1곳이 옛 존재검사와 codeSend 범위검사를 동시에 만족시켜 게이트가 초록이었다.
  let bad = mutate("  hpost({ cmd:'loadCodes' });", '  ;', src);
  bad = mutate("if(HOST){ hpost({ cmd: 'loadCustomers' }); hpost({ cmd: 'loadCodes' }); }",
               "if(HOST){ hpost({ cmd: 'loadCustomers' }); }", bad);
  // 대조군 — 옛 판은 여전히 통과한다(codeSend 안의 1곳이 남아 있으므로).
  assert.ok(/hpost\(\{ cmd: 'loadCodes' \}\)/.test(bad), '변이 전제가 깨졌다');
  checks.codeSendReloadsCodes(bad);   // 남은 경로는 멀쩡 — 그래서 옛 검사가 조용했다
  assert.throws(() => checks.bootLoadsCatalog(bad), /부팅에서 loadCodes 를 부르지 않는다/);
  assert.throws(() => checks.modalPreloadsCodes(bad), /모달 프리로드에 loadCodes 가 없다/);
  assert.throws(() => checks.loadCodesCallSites(bad), /실측 4곳/);   // codeSend 후 + 연결 회복(2026-10-01) + 회의실 관리 후(2026-10-21) + 관리 창 목록 받기(2026-10-22)
});

test('변이㉓: codeSend 성공 후 갱신을 지우면 codeSend 범위검사가 실패한다', () => {
  // 줄머리 개행+4칸 들여쓰기로 codeSend 안의 그 줄만 겨냥한다(모달 프리로드는 한 줄에 붙어 있다).
  const bad = mutate("\n    hpost({ cmd: 'loadCodes' });", '\n    ;', src);
  assert.throws(() => checks.codeSendReloadsCodes(bad), /codeSend 성공 후 드롭다운 갱신/);
});

test('변이㉔: 주석에만 남은 호출은 호출로 세지 않는다(존재검사 우회 차단)', () => {
  // 코드를 지우고 설명 주석으로만 남기는 흔한 리팩터. 문자열은 파일에 남지만 실행되지 않는다.
  const bad = mutate("  hpost({ cmd:'loadCodes' });",
                     "  // 부팅에서는 hpost({ cmd:'loadCodes' }) 를 부르지 않는다(모달에서 싣는다)", src);
  assert.throws(() => checks.bootLoadsCatalog(bad), /부팅에서 loadCodes 를 부르지 않는다/);
  assert.throws(() => checks.loadCodesCallSites(bad), /loadCodes 호출부가 6곳[\s\S]*아니다/);
});

test('변이㉕: 부팅 블록 자체가 사라지면 조용히 통과하지 않는다(빈 슬라이스 방어)', () => {
  const bad = mutate(BOOT_HEAD, 'if(HOST){ // (블록 표식 제거)', src);
  assert.throws(() => checks.bootLoadsCatalog(bad), /부팅 블록.*찾지 못했다/);
});

test('변이㉖: 활성 코드 로더의 정렬이 사라져도 같은 SQL 이 다른 로더에 있으면 옛 존재검사는 통과한다(범위고정이 잡는다)', () => {
  // '필터 전용 활성 코드 로더가 하나 더 생긴' 상황을 모사 — 감사가 지적한 구조적 약점.
  let bad = mutate('$"SELECT {idCol} AS cid, name FROM {table} WHERE is_active=1 ORDER BY sort_order, name"',
                   '$"SELECT {idCol} AS cid, name FROM {table} WHERE is_active=1"', projectDb);
  bad = mutate('private static bool IsDateOrEmpty(string? s)',
    'private async Task<string?> LoadFilterCodeNamesJsonAsync(string table)\n' +
    '        {\n            var q = $"SELECT name FROM {table} WHERE is_active=1 ORDER BY sort_order, name";\n' +
    '            return await Task.FromResult<string?>(q);\n        }\n\n' +
    '        private static bool IsDateOrEmpty(string? s)', bad);
  // 대조군 — 옛 판(파일 전체 존재검사)은 통과한다.
  assert.ok(/WHERE is_active=1 ORDER BY sort_order, name/.test(bad), '변이 전제가 깨졌다(대조 문자열이 안 남았다)');
  assert.throws(() => checks.activeLoaderSorted(bad), /활성 코드 로더가 sort_order 순이 아니다/);
});

test('변이㉗: 읽기 SELECT 에서 note 만 빠져도 잡힌다(쓰기 쪽 note 가 존재검사를 만족시켜도)', () => {
  const bad = mutate('"st.name AS status, p.status_id, p.note, p.is_active "',
                     '"st.name AS status, p.status_id, p.is_active "', projectDb);
  assert.throws(() => checks.noteWiredPerScope(bad), /LoadProjectsJsonAsync 의 SELECT 에 note 가 없다/);
});

test('변이㉘: BindProject 의 note 바인딩을 지우면 잡힌다(INSERT/UPDATE 문구가 남아 있어도)', () => {
  const bad = mutate('cmd.Parameters.AddWithValue("@note", nt);', '', projectDb);
  assert.throws(() => checks.noteWiredPerScope(bad), /BindProject 에 note 바인딩이 없다/);
});
