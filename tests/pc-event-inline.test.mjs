// 과제 일정 바로 고치기, 결과, 참여자(docs/PC-EVENT-INLINE.md, 구조 23, 2026-11-19).
// (단계 B 셋째 걸음) 이 파일은 메인 창 문서(loadPageSource('main'): 메인 html + core + main)로 부팅하고 소스 글도 그 문서에서 읽는다. 관리 창 몫(admin.js, admin.html)은 보지 않는다.
//
// 이 파일이 지키는 것:
//   (D) DB: 정본 cal_project_event 의 결과 칸 세 줄과 v23 조각의 ADD COLUMN 이 글자까지 같다(작은따옴표 두 겹만 다르다).
//       정본 cal_project_event_member 와 v23 조각의 CREATE TABLE IF NOT EXISTS 가 글자까지 같다. DROP 목록은 자식 먼저.
//       권한 정본에 SELECT, INSERT, DELETE. 구조 번호 23(DbGate 와 정본 시드). 퇴사자 기록 표에 참여자 표가 있다.
//   (H) 호스트: 칸 하나 고치기(projectCalendarPatch)는 판이 아니라 그 칸의 지금 값과 expected 를 비교한다(칸 단위 충돌).
//       판정과 잠금은 저장과 같다(BeginSharedWriteAsync, 일정 행 FOR UPDATE, 멱등, 관문 커밋). 결과는 적은 사람과 시각도 바꾼다.
//       참여자는 새로 더하는 사람만 과제 명단에 있어야 하고, 뺀 사람 DELETE, 새 사람 INSERT. 이력은 update 한 줄, 바뀐 칸만.
//       결과 상한은 2,000자(자르지 않고 invalid). 일정 참여자는 IN 으로 한 번에 읽고 app_user 로 바로 잇는다.
//   (W) 웹 정적: 보기와 고치기가 같은 상자(0px 규칙, CSS 대조. jsdom 은 크기를 못 재므로 실위젯에서 잰다), 머리 줄 높이 고정,
//       참여자 칸 한 줄 고정, 연필 아이콘(ICON.pencil), 메모 안내 글(placeholder) 둘과 "메모 없음" 없음, 기호 규칙.
//   (P) 순수 계산: 칩 몇 개(+n), 명단에 나간 사람 끼우기(원래 소속, 원래 자리), 칩 순서(명단 순서), 같은 사람들, 최근 변경의 결과와 참여자 줄.
//   (R) jsdom: 칸 셋의 순서, 한 칸만 열림(다른 연필은 2026-11-26 부터 눌린다), 저장 요청 모양(field, expected, value), 값이 같으면 안 보냄,
//       취소는 안 보냄, 실패면 초안 보존, 다시 그려도 초안 보존, Ctrl+Enter, 결과 메타, 참여자 고르기(명단 ∪ 지금 참여자, 나간 사람 흐림,
//       전체 선택이 나간 사람 제외, 닫을 때 한 번 저장, 바뀌지 않으면 안 보냄, 실패면 열 때 상태), 관심 과제 읽기만, Esc 순서.
//       초점 잃으면 저장(2026-11-26): 바뀌면 한 번 보냄, 그대로면 안 보냄, [취소]는 안 보냄, 다른 칸을 누르면 저장 뒤 열기,
//       창을 닫으면 저장 뒤 닫기, 실패면 글 보존, 창 초점 잃기(relatedTarget 없음)는 저장하지 않음, Tab 으로 나가면 저장.
//       등록, 수정 창 참여자 상자(2026-11-26): 입력 칸 모양(CSS 대조), 오른쪽 사람 더하기 단추, 사람 수, 과제 전 흐림.
// 생략 규약: jsdom 이 없으면 (R)은 등록되지 않고 skip(판정 없음)으로 계수된다(러너 exit 2).
import vm from 'node:vm';
import { test, skip, assert, loadPageSource, extractFunction, importOptional, countTestsBelow, SKIP_NO_JSDOM, readText, stripCsComments, extractCsMember } from './harness.mjs';

const R = (p) => new URL('../' + p, import.meta.url);
const src = loadPageSource('main');
const pcdb = readText(R('widget/ProjectCalendarDb.cs'));
const canon = readText(R('db/deploy/schema-calendar.sql'));
const frag = readText(R('db/deploy/migrations/v23-pc-event-inline.sql'));
const grants = readText(R('db/deploy/grants-calendar.sql'));
const gate = readText(R('widget/DbGate.cs'));
const pdb = readText(R('widget/ProjectDb.cs'));
const noSqlComments = (s) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
const PUNCT = [[/—/, '엠 대시'], [/–/, 'en 대시'], [/「|」/, '낫표'], [/(^|\s)·|·(\s|$)/, '띄어 쓴 가운데 점']];

/* ══ (D) DB ═══════════════════════════════════════════════════════════ */
test('결과D①: 정본 결과 칸 세 줄과 v23 조각의 ADD COLUMN 이 글자까지 같고 memo, result, result_by_name, result_at 순서다', () => {
  const ev = /CREATE TABLE cal_project_event \(([\s\S]*?)\) ENGINE=/.exec(canon);
  assert.ok(ev, '정본에 cal_project_event 가 없다');
  const lines = ev[1].split('\n').filter((l) => /^\s+\w+\s/.test(l) && !/^\s+(PRIMARY|UNIQUE|KEY|CONSTRAINT)\b/.test(l)).map((l) => l.trim().replace(/,$/, ''));
  const names = lines.map((l) => l.split(/\s+/)[0]);
  const i = names.indexOf('memo');
  assert.deepStrictEqual(names.slice(i, i + 5), ['memo', 'result', 'result_by_name', 'result_at', 'recur_freq'], '정본 칸 순서가 memo, result, result_by_name, result_at, recur_freq 가 아니다');
  const after = { result: 'memo', result_by_name: 'result', result_at: 'result_by_name' };
  for (const c of ['result', 'result_by_name', 'result_at']) {
    const def = lines[names.indexOf(c)].replace(/\s+/g, ' ');
    const m = new RegExp(`'ALTER TABLE cal_project_event ADD COLUMN (${c} (?:[^']|'')*) AFTER (\\w+), ALGORITHM=INSTANT'`).exec(frag);
    assert.ok(m, `v23 조각에 ${c} ADD COLUMN 이 없다`);
    assert.strictEqual(m[1].replace(/''/g, "'"), def, `${c}: 조각의 ADD COLUMN 이 정본 줄과 글자까지 같지 않다`);
    assert.strictEqual(m[2], after[c], `${c} 를 ${after[c]} 뒤에 더하지 않는다`);
    assert.ok(new RegExp(`COLUMN_NAME = '${c}'\\);\\nSET @s := IF\\(@go AND @m_col = 0,`).test(frag), `${c} 를 없을 때만 더하지 않는다(다시 돌리기 안전)`);
  }
  assert.ok(/^\s*result\s+TEXT\s+NULL\b/m.test(ev[1]), 'result 가 TEXT NULL 이 아니다(빈 결과는 NULL)');
  assert.ok(/^\s*result_by_name\s+VARCHAR\(200\)\s+NOT NULL DEFAULT ''/m.test(ev[1]), "result_by_name 이 VARCHAR(200) NOT NULL DEFAULT '' 가 아니다");
  assert.ok(/^\s*result_at\s+DATETIME\(3\)\s+NULL DEFAULT NULL/m.test(ev[1]), 'result_at 이 DATETIME(3) NULL 이 아니다');
});
test('결과D②: 정본 참여자 표와 v23 조각의 정의가 글자까지 같고(복합 숫자 PK, 일정 FK CASCADE, 사람 FK RESTRICT), DROP 은 일정 표보다 먼저다', () => {
  const c = /CREATE TABLE cal_project_event_member \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT='[^']*')/.exec(canon);
  assert.ok(c, '정본에 cal_project_event_member 정의가 없다');
  assert.ok(!/--/.test(c[1]), '정본 정의 안에 -- 주석이 있다(조각 문자열과 글자로 맞출 수 없다)');
  const f = /SET @s := IF\(@go,\n  'CREATE TABLE IF NOT EXISTS cal_project_event_member \(([\s\S]*?\) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci\s+COMMENT=''(?:[^']|'')*'')',\n  'DO 0'\);\nPREPARE _s FROM @s; EXECUTE _s; DEALLOCATE PREPARE _s;/.exec(frag);
  assert.ok(f, 'v23 조각에 참여자 표를 @go 일 때만 IF NOT EXISTS 로 만드는 PREPARE 가 없다');
  assert.strictEqual(f[1].replace(/''/g, "'"), c[1], 'v23 조각의 참여자 표 정의가 정본과 글자까지 같지 않다');
  const d = c[1];
  assert.ok(/PRIMARY KEY \(event_id, user_id\)/.test(d), 'PK 가 (event_id, user_id) 가 아니다');
  assert.ok(/KEY ix_cal_project_event_member_user \(user_id\)/.test(d), '사람 FK 의 색인이 없다');
  assert.ok(/FOREIGN KEY \(event_id\)\s+REFERENCES cal_project_event \(event_id\)\s+ON DELETE CASCADE\s+ON UPDATE RESTRICT/.test(d), '일정 FK 가 CASCADE, RESTRICT 가 아니다');
  assert.ok(/FOREIGN KEY \(user_id\)\s+REFERENCES app_user \(user_id\)\s+ON DELETE RESTRICT\s+ON UPDATE RESTRICT/.test(d), '사람 FK 가 RESTRICT 가 아니다');
  assert.ok(/user_id\s+SMALLINT UNSIGNED NOT NULL/.test(d) && /event_id\s+INT UNSIGNED\s+NOT NULL/.test(d), '번호 형이 부모(app_user.user_id, cal_project_event.event_id)와 다르다');
  const code = noSqlComments(canon);
  const iM = code.indexOf('DROP TABLE IF EXISTS cal_project_event_member;'), iE = code.indexOf('DROP TABLE IF EXISTS cal_project_event;');
  assert.ok(iM > 0 && iE > iM, '정본 DROP 목록에서 참여자 표가 일정 표보다 먼저가 아니다(자식 먼저)');
});
test('결과D③: 조각 규칙(22 에서 23, 닫힌 상태, 검증, 변수, GRANT 없음, DELETE 없음, 키 칸 WHERE), 구조 번호 23 이상, 권한, 퇴사자 기록 표', () => {
  const code = noSqlComments(frag);
  assert.ok(/^-- @migration from=22 to=23\n/.test(frag), '첫 줄이 -- @migration from=22 to=23 이 아니다');
  assert.ok(/SET @go := \(@m_cur <=> '22'\);/.test(code) && /SET @skip := \([^;]*>= 23\);/.test(code), '자기 확인(@go 22, @skip 23 이상)이 없다');
  assert.ok(/SET @g := IF\(NOT @go OR @m_upd <=> '1',/.test(code), '바꿀 때 닫힌 상태(db_updating 1)를 요구하지 않는다');
  assert.ok(/중단: v23 조각 검증 실패 - 과제 일정 결과 칸의 형이나 자리가 다르다/.test(code) && /중단: v23 조각 검증 실패 - 과제 일정 참여자 표의 모양이 다르다/.test(code), '검증 멈춤(칸, 표)이 없다');
  assert.ok(!/\bGRANT\b/i.test(code) && !/\bDELETE\s+FROM\b/i.test(code), '조각에 GRANT 나 DELETE 가 있다');
  assert.ok(/UPDATE cal_schema_meta SET v = '23', updated_at = UTC_TIMESTAMP\(3\)\n WHERE k = 'db_structure_version' AND v = '22';/.test(code), '구조 번호 갱신이 키 칸 WHERE 한 줄이 아니다');
  assert.ok(!/@r_/.test(code) && !/lock_wait_timeout/i.test(code), '조각이 감싸개 몫(@r_, lock_wait_timeout)을 쓴다');
  //  2026-11-25 주간보고 미처리사항(v24, docs/WEEKLY-BLOCKS.md)으로 앱과 정본은 24 다. 이 조각의 몫은 23 이상이고 같은 번호인지는 version-gate-host 가 본다
  const gv = /public const int AppStructureVersion = (\d+);/.exec(gate), cv = /VALUES \('db_structure_version', '(\d+)', UTC_TIMESTAMP\(3\)\)/.exec(canon);
  assert.ok(gv && Number(gv[1]) >= 23, 'DbGate.AppStructureVersion 이 23 이상이 아니다');
  assert.ok(cv && Number(cv[1]) >= 23 && cv[1] === gv[1], '정본 시드가 23 이상이 아니거나 앱과 다르다');
  assert.ok(/^GRANT SELECT, INSERT, DELETE ON taskmgr\.cal_project_event_member TO 'taskmgr_app'@'%';/m.test(noSqlComments(grants)), '권한 정본에 참여자 표(SELECT, INSERT, DELETE)가 없다');
  assert.ok(!/UPDATE[^;\n]*cal_project_event_member/i.test(noSqlComments(grants)), '참여자 표에 UPDATE 를 준다(고칠 칸이 없다)');
  const urt = /private static readonly string\[\] UserRecordTables =\s*\{([\s\S]*?)\};/.exec(stripCsComments(pdb));
  assert.ok(urt && urt[1].includes('"cal_project_event_member.user_id"'), '퇴사자 기록 표(UserRecordTables)에 참여자 표가 없다(영구 삭제가 1451 로 막힌다)');
});

/* ══ (H) 호스트 ═══════════════════════════════════════════════════════ */
const H = {
  patch(cs = pcdb) {
    const code = stripCsComments(cs);
    assert.ok(/case "projectCalendarPatch":\s*return ProjectCalendarReply\.Success\(await PatchAsync\(q, ct\)\);/.test(code), 'HandleAsync 가 projectCalendarPatch 를 PatchAsync 로 보내지 않는다');
    assert.ok(/internal static readonly string\[\] PatchFields = \{ "memo", "result", "members" \};/.test(code), '고칠 칸이 memo, result, members 셋이 아니다');
    const b = stripCsComments(extractCsMember(cs, 'private async Task<object> PatchAsync('));
    //  판정과 잠금은 저장과 같다
    const iBegin = b.indexOf('BeginSharedWriteAsync(conn, login, projectUid, ct)'), iLock = b.indexOf('EventByUidForUpdateAsync(conn, tx, eventUid, ct)'),
      iReplay = b.indexOf('ReplayAsync(conn, tx, projectId, mutationUid, ct)'), iCommit = b.indexOf('CommitWithGateAsync(conn, tx, ct)');
    assert.ok(iBegin > 0 && iLock > iBegin && iReplay > iLock && iCommit > iReplay, '칸 고치기가 판정, 일정 행 잠금, 멱등, 관문 커밋 순서가 아니다');
    //  칸 단위 충돌: 판(row_version)을 받지 않고 그 칸의 지금 값과 비교한다
    assert.ok(!/expectedVersion|cur\.RowVersion\s*!=/.test(b), '칸 고치기가 판(row_version)으로 충돌을 가른다(칸 단위여야 한다)');
    assert.ok(/if \(!string\.Equals\(cur\.F\.Memo, expText, StringComparison\.Ordinal\)\) throw new PcFail\(Kind\.Conflict, MsgConflict, ConflictData\(cur\)\);/.test(b), '메모 충돌이 메모의 지금 값 비교가 아니다');
    assert.ok(/if \(!string\.Equals\(cur\.F\.Result, expText, StringComparison\.Ordinal\)\) throw new PcFail\(Kind\.Conflict, MsgConflict, ConflictData\(cur\)\);/.test(b), '결과 충돌이 결과의 지금 값 비교가 아니다');
    assert.ok(/if \(!SameLoginSet\(cur\.Members, expIds!\)\) throw new PcFail\(Kind\.Conflict, MsgConflict, ConflictData\(cur\)\);/.test(b), '참여자 충돌이 지금 참여자 집합 비교가 아니다');
    //  바뀌는 것: 그 칸, 판, 마지막 수정자, 수정 시각(결과는 적은 사람과 시각도)
    assert.ok(/"UPDATE cal_project_event SET " \+ set \+ "row_version = row_version \+ 1, updated_by_name=@who, updated_at=@now " \+/.test(b), '칸 고치기가 판과 마지막 수정자를 올리지 않는다');
    assert.ok(/set = "memo=@v, ";/.test(b) && /set = "result=@v, result_by_name=@rby, result_at=@rat, ";/.test(b), '메모나 결과 칸 바꾸기의 모양이 다르다');
    assert.ok(/ps\.Add\(P\("@v", valText\.Length == 0 \? null : valText\)\);/.test(b), '빈 결과를 NULL 로 쓰지 않는다');
    assert.ok(/CountChars\(valText\) > Limits\.Result\) throw new PcFail\(Kind\.Invalid/.test(b) && /CountChars\(valText\) > Limits\.Memo\)/.test(b), '상한을 넘으면 invalid 로 거절하지 않는다');
    assert.ok(!/\.Substring\(|Truncate/.test(b), '칸 고치기가 글자를 자른다');
    assert.ok(/InsertChangeAsync\(conn, tx, projectId, cur\.EventId, mutationUid, "update", me\.Name, cur\.F\.Title, before, after, now, ct\)/.test(b), '이력이 update 한 줄(바뀐 칸만)이 아니다');
    assert.ok(/before\["members"\] = MemberNames\(cur\.Members\);/.test(b) && /after\["members"\] = MemberNames\(want\);/.test(b), '참여자 이력이 이름 배열이 아니다');
    assert.ok(/return await UnchangedAsync\(tx, cur\);/.test(b), '값이 그대로인 고치기를 쓰지 않고 돌려주지 않는다');
  },
  members(cs = pcdb) {
    const code = stripCsComments(cs);
    const res = stripCsComments(extractCsMember(cs, 'private static async Task<List<Mem>> ResolveMembersAsync('));
    assert.ok(/if \(list\.Count != loginIds\.Count\) throw new PcFail\(Kind\.Invalid, MsgMemberUnknown\);/.test(res), '모르는 login_id 를 invalid 로 거절하지 않는다');
    assert.ok(/if \(!had\.Contains\(m\.UserId\) && !m\.InProject\) throw new PcFail\(Kind\.Invalid, MsgMemberNotInProject\);/.test(res), '새로 더하는 사람만 명단에 있어야 한다는 규칙이 아니다(나간 사람을 남기는 것은 된다)');
    const ap = stripCsComments(extractCsMember(cs, 'private static async Task ApplyMembersAsync('));
    assert.ok(/DELETE FROM cal_project_event_member WHERE event_id=@e AND user_id IN \(/.test(ap) && /INSERT INTO cal_project_event_member \(event_id, user_id, added_at\) VALUES /.test(ap), '참여자 바꾸기가 뺀 사람 DELETE, 새 사람 INSERT 가 아니다');
    assert.ok(!/INSERT IGNORE|ON DUPLICATE/.test(ap), '참여자 넣기가 IGNORE 나 ODKU 로 오류를 삼킨다');
    //  읽기: 여러 일정을 IN 으로 한 번에, app_user 로 바로 이어(과제 명단과 엮지 않는다), inProject 는 명단과 같은 기준
    const fill = /private const string FillMembersSql =\s*([\s\S]*?);\n/.exec(code);
    assert.ok(fill, 'FillMembersSql 이 없다');
    const q = fill[1].replace(/"\s*\+\s*"/g, '');
    assert.ok(/FROM cal_project_event_member m JOIN cal_project_event e ON e\.event_id = m\.event_id/.test(q) && /JOIN app_user u ON u\.user_id = m\.user_id/.test(q), '참여자 읽기가 app_user 로 바로 잇지 않는다');
    assert.ok(/\(u\.is_active = 1 AND EXISTS \(SELECT 1 FROM cal_category c WHERE c\.user_id = u\.user_id AND c\.source='db' AND c\.project_uid = p\.uid\)\) AS in_project/.test(q), 'inProject 가 참여자 명단과 같은 기준(활성, source=db, 그 과제)이 아니다');
    assert.ok(/WHERE m\.event_id IN \(\{0\}\)/.test(q), '참여자 읽기가 IN 한 번이 아니다');
    const fm = stripCsComments(extractCsMember(cs, 'private static async Task FillMembersAsync('));
    assert.ok(/InList\("@x", /.test(fm) && /cmd\.Parameters\.AddWithValue\(k, v\)/.test(fm), '참여자 읽기의 IN 이 매개변수가 아니다');
    for (const fn of ['private async Task<object> LoadAsync(', 'private async Task<object> SearchAsync(', 'private static async Task<Ev?> EventWhereAsync('])
      assert.ok(/FillMembersAsync\(conn, (?:null|tx), /.test(stripCsComments(extractCsMember(cs, fn))), `${fn} 가 참여자를 싣지 않는다`);
    const dto = stripCsComments(extractCsMember(cs, 'private static Dictionary<string, object?> EventDto('));
    for (const k of ['result', 'resultBy', 'resultAt', 'members', 'loginId', 'name', 'title', 'unitName', 'inProject'])
      assert.ok(new RegExp(`\\["${k}"\\] =`).test(dto), `일정 DTO 에 ${k} 가 없다`);
  },
  save(cs = pcdb) {
    const s = stripCsComments(extractCsMember(cs, 'private async Task<object> SaveAsync('));
    assert.ok(/var wantIds = OptLoginIdList\(evEl, "members"\);/.test(s), '저장이 참여자(members)를 받지 않는다');
    assert.ok(/if \(!f\.HasResult\) f\.Result = cur\.F\.Result;/.test(s), '결과를 보내지 않은 저장이 결과를 지운다');
    assert.ok(/\(resultChanged \? "result_by_name=@rby, result_at=@rat, " : ""\)/.test(s), '결과 메타를 결과 글이 바뀔 때만 바꾸지 않는다');
    assert.ok(/if \(membersChanged\) await ApplyMembersAsync\(/.test(s), '수정 저장이 참여자를 맞추지 않는다');
    const v = stripCsComments(extractCsMember(cs, 'private static Fields ValidateFields('));
    assert.ok(/CountChars\(f\.Result\) > Limits\.Result\) throw new PcFail\(Kind\.Invalid/.test(v), '저장의 결과 상한 초과를 거절하지 않는다');
    assert.ok(/public const int Result = 2000;/.test(stripCsComments(cs)), 'Limits.Result 가 2,000 이 아니다');
  },
};
//  2026-11-20 실위젯 QA: +n 칩이 class "more" 를 써서 달력 칸 "+n" 용 전역 .more(width:100%)를 물려받아 500px 로 늘어나 잘렸다.
//  jsdom 은 크기를 못 재므로 이름 겹침을 글자로 막는다.
test('결과W⓪: 참여자 +n 칩은 전역 .more 와 겹치지 않는 class(pcd-more)를 쓴다', () => {
  assert.ok(!/class="pcd-pc more"/.test(src) && !/\.pcd-pc\.more\b/.test(src), '참여자 칩에 class "more" 가 남았다(전역 .more 의 width:100% 를 물려받는다)');
  assert.ok(/class="pcd-pc pcd-more"/.test(src) && /\.pcd-pc\.pcd-more\{/.test(src), '+n 칩 class pcd-more 와 그 CSS 가 없다');
  assert.ok(/c\.offsetWidth \+ 1/.test(src), '칩 폭을 배치 폭(offsetWidth)으로 재지 않는다(창 열림 애니메이션 축소가 들어간다)');
});
test('결과H①: 칸 하나 고치기는 칸 단위 충돌, 저장과 같은 판정과 잠금, 판 올림, 결과 메타, 상한 invalid, 이력은 바뀐 칸만', () => H.patch());
test('결과H②: 참여자는 새로 더하는 사람만 명단 검사, DELETE 와 INSERT, 읽기는 IN 한 번과 app_user 바로 잇기, DTO 모양', () => H.members());
test('결과H③: 저장(등록, 수정)이 결과와 참여자를 받고 결과 메타는 결과 글이 바뀔 때만', () => H.save());
test('변이H①: 칸 고치기가 판으로 충돌을 가르면, 나간 사람을 막으면, 결과를 비울 때 빈 글자를 쓰면 검사가 잡는다', () => {
  const m = (a, b) => { const o = pcdb.replace(a, b); assert.notStrictEqual(o, pcdb, '변이 준비 실패: ' + a.slice(0, 60)); return o; };
  assert.throws(() => H.patch(m('if (cur.Deleted) throw new PcFail(Kind.Conflict, MsgGone, ConflictData(cur));\n\n                var before',
    'if (cur.Deleted) throw new PcFail(Kind.Conflict, MsgGone, ConflictData(cur));\n                if (cur.RowVersion != 0) throw new PcFail(Kind.Conflict, MsgConflict, ConflictData(cur));\n\n                var before')), /판\(row_version\)/);
  assert.throws(() => H.members(m('if (!had.Contains(m.UserId) && !m.InProject)', 'if (!m.InProject)')), /새로 더하는 사람만/);
  assert.throws(() => H.patch(m('ps.Add(P("@v", valText.Length == 0 ? null : valText));', 'ps.Add(P("@v", valText));')), /NULL/);
});

/* ══ (W) 웹 정적 ══════════════════════════════════════════════════════ */
const W0 = {
  css(app = src) {
    //  보기(.pcd-txt)와 고치기(textarea.pcd-ed)가 한 규칙: 여백, 테두리 폭, 글꼴 크기, 줄 높이, 최소 높이가 같다(0px)
    const both = /\n\.pcd-txt,\.modal textarea\.pcd-ed\{([^}]*)\}/.exec(app);
    assert.ok(both, '보기와 고치기 상자가 한 CSS 규칙이 아니다(.pcd-txt,.modal textarea.pcd-ed)');
    for (const d of ['margin:0 -8px', 'padding:3px 7px', 'border:1px solid transparent', 'font-size:var(--fs-emph)', 'line-height:1.65', 'min-height:32px', 'max-height:180px'])
      assert.ok(both[1].includes(d), `보기와 고치기 상자 규칙에 ${d} 가 없다`);
    //  고칠 때 더하는 것은 테두리 색과 바깥 그림자, 바탕, resize 뿐이다(글자 자리를 바꾸는 속성이 없다)
    const ed = /\n\.modal textarea\.pcd-ed\{([^}]*)\}/.exec(app);
    assert.ok(ed, '고치기 상자의 덧붙임 규칙이 없다');
    assert.ok(/border-color:var\(--accent\)/.test(ed[1]) && /box-shadow:0 0 0 1px var\(--accent\)/.test(ed[1]), '고칠 때 테두리 색과 바깥 1px 그림자가 들어오지 않는다');
    assert.ok(!/padding|margin|font|line-height|border-width|border:|height/.test(ed[1].replace(/border-color/g, '')), `고칠 때 글자 자리를 바꾸는 속성이 있다: ${ed[1]}`);
    //  머리 줄 높이 고정(31px), 연필과 [취소][저장] 26px
    const sh = /\n\.pcd-sh\{([^}]*)\}/.exec(app);
    assert.ok(sh && /height:31px/.test(sh[1]) && /padding-bottom:4px/.test(sh[1]) && /align-items:center/.test(sh[1]), '머리 줄 높이가 31px 고정이 아니다');
    assert.ok(/\n\.pcd-ib\{[^}]*width:26px;height:26px/.test(app) && /\n\.pcd-hb\{[^}]*height:26px/.test(app) && /\n\.pcd-hb \.btn\{height:26px/.test(app), '연필이나 [취소][저장] 높이가 26px 이 아니다');
    //  참여자 칸은 늘 한 줄(32px, 줄바꿈 없음), 고르기 창은 위에 덮임(absolute), 목록 최대 300px
    const ppl = /\n\.pcd-ppl\{([^}]*)\}/.exec(app);
    assert.ok(ppl && /flex-wrap:nowrap/.test(ppl[1]) && /height:32px/.test(ppl[1]) && /overflow:hidden/.test(ppl[1]) && /margin:0 -8px/.test(ppl[1]), '참여자 칸이 한 줄 32px 고정이 아니다');
    assert.ok(/\n\.pcd-pop\{position:absolute/.test(app) && /\n\.pcd-pop \.pcm-box\{flex:none;height:300px\}/.test(app), '고르기 창이 위에 덮이지 않거나 목록 높이가 300px 고정이 아니다(읽는 중과 읽은 뒤 크기가 같아야 위아래가 뒤집히지 않는다)');
    assert.ok(/\n\.pcd-pc\{[^}]*max-width:9em[^}]*text-overflow:ellipsis/.test(app), '칩 최대 폭(약 9em)과 말줄임이 없다');
    //  흐린 칩과 흐린 줄은 테마 토큰으로(다크와 다른 테마에서 맞는다)
    assert.ok(/\n\.pcd-pc\.gone\{background:var\(--dim-bg\);color:var\(--faint-text\)\}/.test(app), '흐린 칩이 테마 토큰이 아니다');
    assert.ok(/\n\.pcm-row\.gone \.pcm-nm,\.pcm-row\.gone \.pcm-title\{color:var\(--faint-text\)\}/.test(app) && /\n\.pcm-row\.gone \.pcm-nm\{font-weight:400\}/.test(app), '흐린 줄(나간 사람)이 흐린 글자, 보통 굵기가 아니다');
  },
  noHints(app = src) {
    for (const id of ['pcfMemo', 'qaMemo', 'pcfResult']) {
      const m = new RegExp(`<textarea id="${id}"[^>]*>`).exec(app);
      assert.ok(m, `#${id} 가 없다`);
      assert.ok(!/placeholder=/.test(m[0]), `#${id} 에 안내 글(placeholder)이 있다`);
    }
    assert.ok(!/메모 없음/.test(app), '"메모 없음" 글이 남아 있다');
    //  2026-11-25: 마크업만 보면 놓친다. 창을 열 때 스크립트(syncNote)가 #qaMemo 에 안내 글을 다시 넣고 있었다
    assert.ok(!/\.placeholder\s*=\s*!todo/.test(app) && !/상세 내용, 진행 상황, 참고 사항/.test(app), '스크립트가 #qaMemo 에 안내 글을 다시 넣는다');
    const det = extractFunction(app, 'pcDeTextSec') + extractFunction(app, 'pcDePeopleSec');
    assert.ok(!/placeholder/.test(det), '상세 창 칸에 안내 글이 있다');
    assert.ok(/<textarea id="pcfResult" rows="2" maxlength="2000"><\/textarea>/.test(app), '수정 창에 결과 칸(2,000자)이 없다');
    assert.ok(/<div class="pcd-ppl" id="pcfPpl"/.test(app), '수정 창에 참여자 칸이 없다');
    //  참여자는 2026-11-27(F19)부터 제목 바로 아래(checkLayout). 결과는 그대로 메모 아래
    const iM = app.indexOf('id="pcfMemo"'), iR = app.indexOf('id="pcfResult"'), iP = app.indexOf('id="pcfPpl"');
    assert.ok(iM > 0 && iR > iM && iP > 0 && iP < iM, '수정 창의 순서가 참여자(제목 아래), 메모, 결과가 아니다');
  },
  icon(app = src) {
    assert.ok(/\n  pencil:\s+svgIc\('<path d="M4 20h4L19 9l-4-4L4 16z"\/><path d="M13\.5 6\.5l4 4"\/>'\),/.test(app), 'ICON.pencil 이 앱 선 굵기 규칙(svgIc 기본)으로 없다');
    assert.ok(/ICON\.pencil/.test(extractFunction(app, 'pcDeTextSec')), '연필이 ICON.pencil 이 아니다');
  },
  punct(app = src) {
    const names = ['pcDeTextSec', 'pcDePeopleSec', 'pcDeOpen', 'pcDeSave', 'pcDeFail', 'pcPkOpen', 'pcPkClose', 'pcPkActsHtml', 'pcPkListHtml', 'pcPeopleEscape',
      'pcRosterMerge', 'pcChipsFit', 'pcmListHtml', 'pcResultMeta', 'pcFormPplPaint', 'pcDeClose', 'pcDeCommit', 'pcDeAfter', 'pcDeBeforeClose', 'pcDetailAct'];
    for (const n of names) { const b = extractFunction(app, n); const bad = PUNCT.filter(([re]) => re.test(b)).map(([, x]) => x); assert.deepStrictEqual(bad, [], `${n} 에 ${bad.join(', ')}`); }
    for (const [label, t] of [['ProjectCalendarDb.cs', pcdb], ['v23 조각', frag]]) { const bad = PUNCT.filter(([re]) => re.test(t)).map(([, x]) => x); assert.deepStrictEqual(bad, [], `${label} 에 ${bad.join(', ')}`); }
  },
};
test('결과W①: 보기와 고치기 0px(같은 CSS 규칙, 고칠 때는 테두리 색과 그림자만), 머리 줄 31px, 참여자 칸 한 줄 32px, 흐린 칩은 테마 토큰', () => W0.css());
test('결과W②: 메모 안내 글 둘(#pcfMemo, #qaMemo)과 "메모 없음" 이 없고, 수정 창에 결과(2,000자)가 메모 아래, 참여자 칸이 메모 위에 있다', () => W0.noHints());
test('결과W③: 연필은 ICON.pencil(svgIc), 새 함수와 문구의 기호 규칙', () => { W0.icon(); W0.punct(); });
//  2026-11-26 사용자: 등록, 수정 창의 참여자 칸이 테두리 없는 빈 칩 줄과 가로 스크롤이라 사람을 어떻게 넣는지 몰랐다
test('결과W④: 등록, 수정 창 참여자 칸은 다른 입력 칸과 같은 테두리, 모서리, 바탕의 한 줄 상자이고 가로로 넘치지 않으며 오른쪽 끝에 사람 더하기 단추가 있다', () => {
  const box = /\n\.pcf-ppl\{([^}]*)\}/.exec(src);
  assert.ok(box, '참여자 상자 규칙(.pcf-ppl)이 없다');
  for (const d of ['border:1px solid var(--ctl-border)', 'border-radius:var(--r-sm)', 'background:var(--panel)', 'overflow:hidden'])
    assert.ok(box[1].includes(d), `참여자 상자에 ${d} 가 없다(다른 입력 칸과 같은 모양, 한 줄)`);
  //  높이는 입력 칸과 같은 규칙(글자 --fs-emph 의 기본 줄 높이 + 위아래 8px + 테두리). 고정 px 높이는 입력 칸보다 1px 낮았다(FEEDBACK-1126)
  assert.ok(!/(^|;)height:\d+px/.test(box[1]), '참여자 상자에 고정 px 높이가 있다(입력 칸과 높이가 어긋난다)');
  assert.ok(src.includes(".pcf-ppl::before{content:'\\200b';flex:none;width:0;overflow:hidden;font-size:var(--fs-emph);line-height:normal;padding:8px 0}"),
    '참여자 상자의 받침(::before)이 입력 칸의 글자 크기, 줄 높이, 위아래 여백과 같지 않다');
  const inner = /\n\.pcf-ppl \.pcd-ppl\{([^}]*)\}/.exec(src);
  assert.ok(inner && /margin:0[;}]/.test(inner[1] + '}') && /width:auto/.test(inner[1]) && /border:0/.test(inner[1]), '상자 안 칩 줄이 상세 창의 음수 여백(margin:0 -8px, 100% + 16px)을 그대로 써서 옆으로 넘친다');
  assert.ok(/\n\.pcf-ppl\.off\{background:var\(--dim-bg\);cursor:not-allowed\}/.test(src), '과제 전 흐린 상자가 흐린 입력 칸(disabled)과 같은 모양이 아니다');
  const mk = /<div class="pcf-ppl" id="pcfPplBox"><div class="pcd-ppl" id="pcfPpl"[^>]*><\/div><span class="pcf-count pcf-ppl-n" id="pcfPplN"><\/span><button type="button" class="pcf-ppl-ib" id="pcfPplBtn"([^>]*)><\/button><\/div>/.exec(src);
  assert.ok(mk, '상자(#pcfPplBox) 안에 칩 줄(#pcfPpl), 사람 수(#pcfPplN), 오른쪽 끝 단추(#pcfPplBtn)가 없다');
  assert.ok(/aria-label="참여자 고르기"/.test(mk[1]) && /title="참여자 고르기"/.test(mk[1]), '단추의 aria-label 과 title 이 "참여자 고르기" 가 아니다');
  //  사람 수(n명)는 F18 부터 칸 안 오른쪽(단추 앞), 0명이면 숨김
  assert.ok(/\n\.pcf-ppl-n:empty\{display:none\}/.test(src), '0명일 때 사람 수 자리가 남는다');
  assert.ok(/\n  userPlus: svgIc\('/.test(src) && /set\('pcfPplBtn', ICON\.userPlus\);/.test(src), '사람 더하기 아이콘(ICON.userPlus, svgIc)이 단추에 들어가지 않는다');
  assert.ok(!/placeholder/.test(mk[0]), '참여자 상자에 안내 글이 있다');
  assert.ok(/ctx === 'form' \? 'pcfPplBox' : 'pcdPpl'/.test(extractFunction(src, 'pcPkAnchor')), '등록 창 고르기 창이 상자 전체 폭에 붙지 않는다');
});
//  2026-11-27 사용자(FEEDBACK-1126 F19, 시안 A): F18 의 상자(시안 C)는 고른 시안이 아니었다. 상자 없이 다른 칸과 같은 위 라벨 모양으로
//  제목, 참여자, 시작일과 종료일, 과제, 종일과 시각, 반복, 장소, 메모, 결과. 설명 문구(과제 아래 안내 글, 바닥 공유 안내)는 없다.
//  마크업 순서가 곧 화면 순서이자 Tab 순서다(복제하지 않고 옮김). 변이 시험이 같은 검사기를 쓴다.
//  앱에 80만 자짜리 줄이 있어 앞을 비워 둔 정규식은 줄 길이 제곱으로 느려진다. 줄 단위로 본다
//  2026-12-01(FORM-COPY-1201 1절): 날짜와 시각을 붙이려고 과제를 참여자 바로 아래로 올렸다(제목, 참여자, 과제, 시작일 종료일, 시각).
//  종일은 종료 시각 이름표 줄 오른쪽 끝이라 시작 시각 뒤, 종료 시각 칸 앞이다.
const FORM_ORDER = ['pcfTitle', 'pcfPplLb', 'pcfPplBox', 'pcfPpl', 'pcfPplN', 'pcfPplBtn', 'pcfPplIds', 'pcfProj', 'pcfStart', 'pcfEnd',
  'pcfST', 'pcfAllDay', 'pcfET', 'pcfRecur', 'pcfLoc', 'pcfMemo', 'pcfResult'];
function checkLayout(app = src) {
  const lines = app.split('\n');
  const i0 = lines.indexOf('<div class="overlay hidden" id="pcFormModal">');
  assert.ok(i0 >= 0, '#pcFormModal 마크업이 없다');
  const i1 = lines.indexOf('</div>', i0);
  const f = lines.slice(i0, i1 + 1).join('\n');
  for (const id of FORM_ORDER) assert.strictEqual(app.split(`id="${id}"`).length - 1, 1, `#${id} 가 한 번만 있지 않다(옮기지 않고 복제했다)`);
  const at = FORM_ORDER.map((id) => f.indexOf(`id="${id}"`));
  for (let i = 1; i < at.length; i++) assert.ok(at[i - 1] >= 0 && at[i] > at[i - 1], `등록 창 순서가 어긋났다: #${FORM_ORDER[i - 1]} 다음에 #${FORM_ORDER[i]} 가 와야 한다`);
  //  제목 다음 줄부터 글자 그대로: 참여자(위 라벨, 칸), 시작일, 종료일, 과제(위 라벨), 종일 묶음
  const fl = f.split('\n').map((l) => l.trim());
  const t = fl.findIndex((l) => l.includes('id="pcfTitle"'));
  assert.ok(/^<label class="pcf-f pcf-full">제목<input /.test(fl[t]), '제목 칸이 위 라벨 모양이 아니다');
  assert.strictEqual(fl[t + 1], '<div class="pcf-f pcf-full pcf-ppl-f"><span class="pcf-memo-lb"><span id="pcfPplLb">참여자</span></span>', '제목 바로 아래가 위 라벨 참여자가 아니다');
  assert.ok(fl[t + 2].startsWith('<div class="pcf-ppl" id="pcfPplBox">') && fl[t + 2].endsWith('</div><input type="hidden" id="pcfPplIds" value="">'), '참여자 라벨 아래 줄이 참여자 칸이 아니다');
  assert.ok(fl[t + 2].includes('aria-labelledby="pcfPplLb"'), '참여자 칩 줄이 라벨(#pcfPplLb)을 이름으로 쓰지 않는다');
  assert.strictEqual(fl[t + 3], '</div>');
  assert.strictEqual(fl[t + 4], '<label class="pcf-f pcf-full">과제<select id="pcfProj"></select></label>', '참여자 아래가 위 라벨 과제가 아니다(다른 칸이 끼었다)');
  assert.strictEqual(fl[t + 5], '<label class="pcf-f">시작일<input type="date" id="pcfStart"></label>', '과제 아래가 시작일이 아니다(안내 글이 이어지거나 다른 칸이 끼었다)');
  assert.strictEqual(fl[t + 6], '<label class="pcf-f">종료일<input type="date" id="pcfEnd"></label>', '시작일 옆이 종료일이 아니다');
  assert.strictEqual(fl[t + 7], '<div class="pcf-full qa-tblock" id="pcfWhen">', '종료일 아래가 시각 묶음이 아니다');
  //  위 라벨 모양: .pcf-f 가 세로로 쌓고, 참여자 줄에만 따로 가로 배치를 주는 규칙이 없다
  assert.ok(lines.some((l) => l.startsWith('.modal .pcf-f{display:flex;flex-direction:column;')), '칸 묶음(.pcf-f)이 라벨을 위에 두지 않는다');
  const side = lines.filter((l) => l.length < 4000 && /\.pcf-ppl-f\b[^{]*\{[^}]*(grid|flex-direction:row|display:flex)/.test(l));
  assert.deepStrictEqual(side, [], '참여자 라벨을 칸 옆에 두는 규칙이 있다');
  //  F18 상자와 설명 문구는 없다
  for (const k of ['pcfProps', 'pcf-props', 'pcf-prop', 'pcfProjHint', 'aria-describedby="pcfProj', 'pcf-share']) assert.ok(!app.includes(k), `${k} 가 남아 있다(F18 상자나 설명 문구)`);
  for (const k of ['저장할 과제를 고르세요', '과제는 바꿀 수 없습니다']) assert.ok(!app.includes(k), `과제 안내 글 "${k}" 가 남아 있다`);
  //  바닥: 단추 둘이 오른쪽(빈 칸 하나 뒤), 글 없음
  const ft = fl.findIndex((l) => l === '<div class="qa-foot">');
  assert.deepStrictEqual(fl.slice(ft + 1, ft + 5), ['<span class="spacer"></span>', '<button type="button" class="btn" data-close>취소</button>',
    '<button type="button" class="btn primary pc-w" id="pcfSave">저장</button>', '</div>'], '바닥이 빈 칸 하나와 취소, 저장 단추가 아니다(설명 글이 있거나 단추가 오른쪽이 아니다)');
  //  사람 수는 칩 폭을 재기 전에 적는다(같은 칸 안)
  const pp = extractFunction(app, 'pcFormPplPaint');
  assert.ok(pp.indexOf("getElementById('pcfPplN')") > 0 && pp.indexOf("getElementById('pcfPplN')") < pp.indexOf('pcChipsPaint(el, list)'), '사람 수를 칩 폭을 잰 뒤에 적는다(+n 이 넘친다)');
}
test('결과W④b: 등록, 수정 창은 상자 없이 위 라벨 칸으로 제목, 참여자, 과제, 시작일과 종료일, 시각(종일은 종료 시각 줄) 순(마크업 순서 = 화면 순서 = Tab 순서), 과제 안내 글과 바닥 설명 글 없음', () => checkLayout());
test('결과W④c: 변이: 과제를 참여자 위로, 시작일을 참여자 위로, 안내 글 되살리기(마크업, 스크립트), 바닥 설명 글 되살리기, 참여자 라벨을 옆으로, 사람 수를 칩 뒤에 적기, 복제를 모두 잡는다', () => {
  const m = (a, b, base = src) => { const o = base.replace(a, b); assert.notStrictEqual(o, base, '변이 준비 실패: ' + a.slice(0, 60)); return o; };
  const projLb = '        <label class="pcf-f pcf-full">과제<select id="pcfProj"></select></label>\n';
  const pplHead = '        <div class="pcf-f pcf-full pcf-ppl-f">';
  assert.throws(() => checkLayout(m(pplHead, projLb + pplHead, m(projLb, ''))), /순서가 어긋났다/);
  const startLb = '        <label class="pcf-f">시작일<input type="date" id="pcfStart"></label>\n';
  assert.throws(() => checkLayout(m(pplHead, startLb + pplHead, m(startLb, ''))), /순서가 어긋났다/);
  assert.throws(() => checkLayout(m(projLb, projLb + '        <div class="qa-hint pcf-full" id="pcfProjHint"></div>\n')), /과제 아래가 시작일/);
  assert.throws(() => checkLayout(m('<select id="pcfProj"></select>', '<select id="pcfProj" aria-describedby="pcfProjHint"></select>')), /위 라벨 과제/);
  assert.throws(() => checkLayout(m("  if(e){\n    const p = pcProj(e.projectUid);", "  if(e){\n    $id('pcfProjHint').textContent = '과제는 바꿀 수 없습니다.';\n    const p = pcProj(e.projectUid);")), /pcfProjHint/);
  assert.throws(() => checkLayout(m('      <span class="spacer"></span>\n      <button type="button" class="btn" data-close>취소</button>\n      <button type="button" class="btn primary pc-w" id="pcfSave">',
    '      <span class="pcf-note">이 과제를 내 과제에 넣은 사람 모두에게 보입니다</span>\n      <button type="button" class="btn" data-close>취소</button>\n      <button type="button" class="btn primary pc-w" id="pcfSave">')), /바닥이/);
  assert.throws(() => checkLayout(m('\n.pcf-ppl{', '\n.pcf-ppl-f{display:grid;grid-template-columns:52px minmax(0,1fr)}\n.pcf-ppl{')), /칸 옆에/);
  const pp = extractFunction(src, 'pcFormPplPaint');
  const late = pp.replace(/(  const n = document\.getElementById\('pcfPplN'\);[^\n]*\n)(  pcChipsPaint\(el, list\);\n)/, '$2$1');
  assert.notStrictEqual(late, pp, '변이 준비 실패: 사람 수와 칩 그리기 순서');
  assert.throws(() => checkLayout(src.replace(pp, late)), /사람 수를 칩 폭을 잰 뒤/);
  assert.throws(() => checkLayout(src.replace('id="pcfPplIds" value="">', 'id="pcfPplIds" value=""><input type="hidden" id="pcfPplIds" value="">')), /한 번만/);
});
//  2026-11-26 사용자: 메모, 결과를 열면 다른 데를 눌러도 빠져나가지 못했다. 초점을 잃으면 저장하고 닫는다(docs/PC-EVENT-INLINE.md 3.3)
test('결과W⑤: 상세 창 닫기가 고친 글 저장을 먼저 하고(closeOverlay 의 바쁨 검사보다 앞), 다른 연필을 흐리게 막지 않는다', () => {
  const co = extractFunction(src, 'closeOverlay');
  const iHook = co.indexOf("if(ov.id === 'pcDetailModal' && typeof pcDeBeforeClose === 'function'){ let wait = false; try{ wait = pcDeBeforeClose(); }catch(_){} if(wait) return; }"), iBusy = co.indexOf("if(ov.dataset.busy === '1') return;");
  assert.ok(iHook > 0 && iBusy > iHook, '상세 창 닫기 전 저장(pcDeBeforeClose)이 없거나 바쁨 검사 뒤에 있다(보내는 중 x 가 조용히 막힌다)');
  assert.ok(!/disabled/.test(extractFunction(src, 'pcDeTextSec').replace(/D\.busy \? ' disabled' : ''/, '')) && !/disabled/.test(extractFunction(src, 'pcDePeopleSec')), '다른 칸의 연필이나 몸을 흐리게 막는다');
  const bc = extractFunction(src, 'pcDeBeforeClose');
  assert.ok(/if\(D\.busy\)\{ D\.closeAfter = true; return true; \}/.test(bc) && /pcDeSave\(false\);/.test(bc), '닫기 전 저장이 보내는 중을 기다리거나 고친 글을 저장하지 않는다');
});

/* ══ (P) 순수 계산 ════════════════════════════════════════════════════ */
const P = (() => {
  const fns = ['pcChipsFit', 'pcRosterMerge', 'pcMemberSort', 'pcSameIds', 'pcMembersFromDto', 'pcDiffRows', 'pcmListHtml'];
  const pre = ["const esc = s => String(s == null ? '' : s).replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c]));",
    "const fmtShort = d => d;", "const PC_RECUR_NAME = Object.freeze({ weekly: '매주', monthly: '매월' });"].join('\n');
  const ctx = vm.createContext({});
  vm.runInContext(pre + '\n' + fns.map((f) => extractFunction(src, f)).join('\n') + '\n;globalThis.__x = {' + fns.join(',') + '};', ctx);
  return ctx.__x;
})();
const J = (x) => JSON.parse(JSON.stringify(x));
//  가짜 명단(가짜 이름, 가짜 소속). 순서 = 호스트가 준 묶음 순서, 묶음 안은 순서 값
const ROSTER = [
  { org: '개발1팀', users: [{ loginId: 'k1', name: '김연구', title: '책임', org: '개발1팀', sort: 10, me: true }, { loginId: 'p1', name: '박시험', title: '선임', org: '개발1팀', sort: 30, me: false }] },
  { org: '개발2팀', users: [{ loginId: 'c2', name: '최설계', title: '책임', org: '개발2팀', sort: 10, me: false }, { loginId: 'j2', name: '정장비', title: '선임', org: '개발2팀', sort: 40, me: false }] },
];
test('결과P①: 칩 몇 개(다 들어가면 전부, 아니면 +n 자리를 남기고, 배치 전이면 전부)', () => {
  const more = () => 30;
  assert.strictEqual(P.pcChipsFit([50, 50, 50], 200, more), 3, '다 들어가는데 줄였다');
  assert.strictEqual(P.pcChipsFit([50, 50, 50, 50], 200, more), 3, '+n 자리를 남기지 않았다(칩 셋과 +1 이 192, 넷이면 212)');
  assert.strictEqual(P.pcChipsFit([50, 50, 50, 50, 50], 200, more), 3, '+n 자리를 남기지 않았다(칩 셋과 +2 가 192)');
  assert.strictEqual(P.pcChipsFit([300], 200, more), 0, '한 칩도 안 들어가면 +n 하나여야 한다');
  assert.strictEqual(P.pcChipsFit([50, 50], 0, more), 2, '배치 전(폭 0)에 칩을 줄였다');
  assert.strictEqual(P.pcChipsFit([], 200, more), 0);
});
test('결과P②: 나간 사람은 원래 소속 묶음의 원래 자리(순서 값)에 흐리게, 소속이 없으면 맨 끝 묶음, 칩 순서는 명단 순서, 같은 사람들', () => {
  const extra = [{ loginId: 'n2', name: '노회로', title: '선임', unitName: '개발2팀', sort: 20 }, { loginId: 'p1', name: '박시험', unitName: '개발1팀', sort: 30 },
    { loginId: 'z9', name: '조외부', title: '', unitName: '', sort: null }];
  const g = J(P.pcRosterMerge(ROSTER, extra));
  assert.deepStrictEqual(g.map((x) => x.org), ['개발1팀', '개발2팀', ''], '소속을 모르는 나간 사람이 맨 끝 묶음에 있지 않다');
  assert.deepStrictEqual(g[1].users.map((u) => [u.loginId, u.gone]), [['c2', false], ['n2', true], ['j2', false]], '나간 사람이 원래 자리(순서 값 10 과 40 사이)에 흐리게 들어가지 않았다');
  assert.deepStrictEqual(g[0].users.map((u) => u.loginId), ['k1', 'p1'], '명단에 있는 사람을 두 번 넣었다');
  assert.ok(ROSTER[1].users.length === 2 && !('gone' in ROSTER[1].users[0]), '입력 명단을 바꿨다');
  const chips = J(P.pcMemberSort([{ loginId: 'j2', name: '정장비' }, { loginId: 'n2', name: '노회로', unitName: '개발2팀', sort: 20 }, { loginId: 'k1', name: '김연구' }], ROSTER));
  assert.deepStrictEqual(chips.map((m) => m.loginId), ['k1', 'n2', 'j2'], '칩이 명단 순서(고른 순서가 아니다)가 아니다');
  assert.deepStrictEqual(J(P.pcMemberSort([{ loginId: 'j2' }, { loginId: 'k1' }], null)).map((m) => m.loginId), ['j2', 'k1'], '명단을 모를 때 호스트 순서를 바꿨다');
  assert.ok(P.pcSameIds(['a', 'b'], ['b', 'a']) && !P.pcSameIds(['a'], ['a', 'b']) && !P.pcSameIds(['a', 'c'], ['a', 'b']), '같은 사람들 판정이 틀렸다');
  const ms = J(P.pcMembersFromDto([{ loginId: 'k1', name: '김연구', inProject: false, sort: null }, { loginId: 'k1' }, { name: 'x' }, null]));
  assert.deepStrictEqual(ms, [{ loginId: 'k1', name: '김연구', title: '', unitName: '', inProject: false, sort: null }], '참여자 DTO 정리(login_id 없음, 겹침, 순서 값 null)가 다르다');
  //  명단 목록 그리기(명단 창과 고르기 창이 같이 쓴다): 고르기 모드는 체크와 흐린 줄, 찾기는 이름, 소속, 직급
  const pick = P.pcmListHtml(g, { pick: new Set(['n2', 'k1']) });
  assert.strictEqual(pick.shown, 6);
  assert.ok(/<label class="pcm-row pick gone"><input type="checkbox" data-pk="n2" checked>/.test(pick.html), '나간 사람 줄이 흐린 체크 줄이 아니다');
  assert.ok(/<span class="pcm-me">나<\/span>/.test(pick.html), '나 표시가 없다');
  assert.strictEqual(P.pcmListHtml(g, { q: '설계' }).shown, 1, '이름으로 좁히지 않는다');
  assert.strictEqual(P.pcmListHtml(g, { q: '개발2' }).shown, 3, '소속으로 좁히지 않는다');
  assert.ok(!/input/.test(P.pcmListHtml(ROSTER, {}).html), '명단 창(고르기 모드 아님)에 체크가 있다');
});
test('결과P③: 최근 변경에 결과(메모처럼 긴 글)와 참여자(이름 배열) 줄이 칸 이름으로 나온다', () => {
  const up = J(P.pcDiffRows('update', { result: '', members: ['김연구'] }, { result: '끝남', members: ['김연구', '박시험'] }));
  assert.deepStrictEqual(up, [{ label: '결과', b: '', a: '끝남', memo: true }, { label: '참여자', b: '김연구', a: '김연구, 박시험', memo: false }]);
  const cr = J(P.pcDiffRows('create', null, { startDate: '2026-11-19', endDate: '2026-11-19', result: '끝남', members: ['김연구'] }));
  assert.ok(cr.some((r) => r.label === '결과' && r.a === '끝남') && cr.some((r) => r.label === '참여자' && r.a === '김연구'), '추가의 결과나 참여자가 보이지 않는다');
});

/* ══ (R) jsdom ═══════════════════════════════════════════════════════ */
const jsdomMod = await importOptional('jsdom');
const JSDOM = jsdomMod?.JSDOM || null;
if (!JSDOM) {
  skip('pc-event-inline: jsdom 미설치, 행동 시험을 돌리지 못했다', SKIP_NO_JSDOM,
       `이 파일의 test( 호출 ${countTestsBelow(import.meta.url, 'if (!JSDOM) {')}곳이 등록되지 않았다(정적 계수)`);
} else {
  const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
  function fakeClock() {
    let seq = 0, now = 0; const timers = new Map();
    return {
      setTimeout(fn, d, ...args) { const id = ++seq; timers.set(id, { fn, args, at: now + (Number(d) || 0) }); return id; },
      clearTimeout(id) { timers.delete(id); },
      advance(ms) {
        const end = now + ms;
        for (;;) {
          let best = null;
          for (const [id, t] of timers) if (t.at <= end && (best === null || t.at < timers.get(best).at)) best = id;
          if (best === null) { now = end; return; }
          const t = timers.get(best); timers.delete(best); now = t.at;
          try { t.fn(...t.args); } catch (_) { /* 앱의 일 */ }
        }
      },
    };
  }
  const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222';
  const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const PROJECTS = [{ projectUid: P1, name: '가상 과제 알파', color: '#3e5be0', active: true, writable: true, members: 4 }];
  const WATCH = [{ projectUid: P2, name: '가상 과제 베타', customer: '', status: '', statusId: null, sectionId: 1, hidden: false, members: 3 }];
  const META = { schemaVersion: '16', expectedSchema: '16', schemaMismatch: false, gate: 'ok', rev: 1, canWrite: true, userId: 7 };
  const DATA = { categories: [{ id: 'c-1', name: '휴가', color: '#9aa2b3' }], entries: [], todos: [], rooms: [] };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const MEM = (loginId, name, o = {}) => Object.assign({ loginId, name, title: '선임', unitName: '개발1팀', inProject: true, sort: 10 }, o);
  const EV = (n, o = {}) => Object.assign({ eventUid: U(n), projectUid: P1, title: '연동 시험 ' + n, startDate: today(), endDate: today(), startTime: null, endTime: null,
    location: '', memo: '채널 순서대로', result: '', resultBy: '', resultAt: null, members: [], rowVersion: 3, deleted: false, createdBy: '이담당', updatedBy: '이담당',
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z', recurFreq: null, recurExcept: [] }, o);
  const MEMBERS_REPLY = { ok: true, data: { projectUid: P1, total: 4, groups: [
    { org: '개발1팀', users: [{ loginId: 'k1', sort: 10, name: '김연구', org: '개발1팀', title: '책임', me: true }, { loginId: 'p1', sort: 30, name: '박시험', org: '개발1팀', title: '선임', me: false }] },
    { org: '개발2팀', users: [{ loginId: 'c2', sort: 10, name: '최설계', org: '개발2팀', title: '책임', me: false }, { loginId: 'j2', sort: 40, name: '정장비', org: '개발2팀', title: '선임', me: false }] },
  ] } };

  async function boot() {
    const clock = fakeClock(), posts = [];
    const dom = new JSDOM(src, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://tcapp.local/', virtualConsole: jsdomMod.VirtualConsole ? new jsdomMod.VirtualConsole() : undefined,
      beforeParse(win) {
        win.chrome = { webview: { postMessage(m) { let o = null; try { o = JSON.parse(m); } catch (_) {} posts.push(o || {}); }, addEventListener() {}, removeEventListener() {} } };
        win.scrollTo = () => {};
        win.setTimeout = clock.setTimeout; win.clearTimeout = clock.clearTimeout;
      },
    });
    const w = dom.window, doc = w.document;
    const W = {
      w, doc, clock, posts,
      ev: (code) => w.eval(code),
      el: (id) => doc.getElementById(id),
      q: (s) => doc.querySelector(s), qa: (s) => [...doc.querySelectorAll(s)],
      cmds: (cmd) => posts.filter((p) => p.cmd === cmd),
      last: (cmd) => [...posts].reverse().find((p) => p.cmd === cmd && p.reqId),
      async reply(cmd, res) {
        const p = W.last(cmd);
        assert.ok(p, `${cmd} 요청이 나가지 않았다`);
        p.__done = true;
        w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',' + JSON.stringify(res) + ')');
        await settle();
      },
      async click(sel) { const e = typeof sel === 'string' ? doc.querySelector(sel) : sel; assert.ok(e, `누를 것(${sel})이 없다`); e.click(); await settle(); clock.advance(150); await settle(); },
      async key(el, k, o = {}) { el.dispatchEvent(new w.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, o))); await settle(); },
      toasts: () => W.qa('#toastStack .toast, #toastStackErr .toast').map((t) => t.textContent),
      close: () => { try { w.close(); } catch (_) {} },
    };
    await settle();
    await W.reply('userSessionGet', { ok: true, user: { loginId: 'k1', name: '김연구' } });
    w.eval('__applyState(' + JSON.stringify(JSON.stringify(DATA)) + ',' + JSON.stringify(META) + ')');
    await settle(); clock.advance(5); await settle();
    for (const p of posts.filter((x) => x.cmd === 'saveState' && x.reqId && !x.__done)) { p.__done = true; w.eval('__hostReply(' + JSON.stringify(p.reqId) + ',{"ok":true})'); }
    await settle();
    return W;
  }
  async function withDetail(events, fn, { watch = [] } = {}) {
    const W = await boot();
    try {
      await W.click('#pcTabProject');
      await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS, limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
      await W.reply('pcWatchList', { ok: true, data: { projects: watch, max: 50 } });
      const p = W.last('projectCalendarLoad');
      await W.reply('projectCalendarLoad', { ok: true, data: { projects: (p.projectUids || []).map((u) => ({ projectUid: u, writable: u === P1, mine: u === P1 })), events, excluded: [], from: p.from, to: p.to } });
      W.ev(`pcOpenDetail(${JSON.stringify(events[0].eventUid)})`); await settle();
      assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), '상세 창이 열리지 않았다');
      return await fn(W);
    } finally { W.close(); }
  }
  const secs = (W) => W.qa('#pcDetailBody .pcd-sec').map((s) => s.dataset.sec);
  const pen = (W, k) => W.q(`#pcDetailBody .pcd-ib[data-k="${k}"]`);

  test('화면①: 칸 셋의 순서(참여자, 메모, 결과), 빈 결과는 글 없는 빈 자리, 메모를 열면 같은 자리에 입력 칸, 다른 연필과 몸은 그대로 눌린다(2026-11-26), 취소는 안 보낸다', () => withDetail([EV(1)], async (W) => {
    assert.deepStrictEqual(secs(W), ['members', 'memo', 'result'], '칸 순서가 참여자, 메모, 결과가 아니다');
    const res = W.q('#pcDetailBody [data-sec="result"] .pcd-txt');
    assert.ok(res && res.textContent === '' && res.classList.contains('can'), '빈 결과가 글 없는 빈 자리(누를 수 있음)가 아니다');
    assert.ok(!/메모 없음|없음/.test(W.q('#pcDetailBody [data-sec="memo"]').textContent.replace('메모', '')), '빈 상태 글이 있다');
    await W.click(pen(W, 'memo'));
    const ta = W.el('pcdEd');
    assert.ok(ta && ta.tagName === 'TEXTAREA' && ta.classList.contains('pcd-ed'), '메모 입력 칸(같은 상자)이 없다');
    assert.strictEqual(ta.value, '채널 순서대로', '입력 칸이 지금 메모로 열리지 않았다');
    assert.strictEqual(ta.getAttribute('maxlength'), '8000');
    assert.ok(!ta.hasAttribute('placeholder'), '입력 칸에 안내 글이 있다');
    assert.strictEqual(W.doc.activeElement, ta, '입력 칸에 초점이 없다');
    assert.ok(W.q('#pcDetailBody [data-sec="memo"] .pcd-hb [data-act="deSave"]') && W.q('#pcDetailBody [data-sec="memo"] .pcd-hb [data-act="deCancel"]'), '[취소][저장]이 머리의 연필 자리에 없다');
    //  2026-11-26: 다른 칸을 누르면 지금 칸을 저장(그대로면 닫기)한 뒤 연다. 그래서 다른 연필과 몸을 흐리게 막지 않는다
    assert.ok(!pen(W, 'result').disabled && !pen(W, 'members').disabled, '다른 칸의 연필이 흐리다(누르면 지금 칸을 저장하고 연다)');
    assert.strictEqual(W.q('#pcDetailBody [data-sec="result"] .pcd-txt').dataset.act, 'deOpen', '다른 칸의 몸이 눌리지 않는다');
    assert.strictEqual(W.el('pcdPpl').dataset.act, 'deOpen', '참여자 칸이 눌리지 않는다');
    ta.value = '바꾼 글';
    await W.key(ta, 'Escape');
    assert.ok(!W.el('pcdEd'), 'Esc 가 칸을 닫지 않았다');
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), 'Esc 가 칸 대신 상세 창을 닫았다(칸 취소가 먼저다)');
    assert.strictEqual(W.cmds('projectCalendarPatch').length, 0, '취소했는데 보냈다');
    assert.ok(/채널 순서대로/.test(W.q('#pcDetailBody [data-sec="memo"] .pcd-txt').textContent), '취소했는데 글이 바뀌었다');
    await W.key(W.doc.body, 'Escape');
    assert.ok(W.el('pcDetailModal').classList.contains('hidden') || W.el('pcDetailModal').classList.contains('closing'), '칸이 닫힌 뒤의 Esc 가 상세 창을 닫지 않았다');
  }));

  test('화면②: [저장]은 그 칸만 보낸다(field, expected = 열 때의 글, value), 저장 중 [저장] 흐림, 성공하면 닫고 새 글, 값이 같으면 안 보낸다', () => withDetail([EV(1)], async (W) => {
    await W.click('#pcDetailBody [data-sec="memo"] .pcd-txt');
    await W.click('#pcDetailBody [data-act="deSave"]');
    assert.strictEqual(W.cmds('projectCalendarPatch').length, 0, '값이 그대로인데 보냈다');
    assert.ok(!W.el('pcdEd'), '값이 그대로인 저장이 칸을 닫지 않았다');
    await W.click(pen(W, 'memo'));
    W.el('pcdEd').value = '채널 1~4 순서대로';
    await W.click('#pcDetailBody [data-act="deSave"]');
    const p = W.last('projectCalendarPatch');
    assert.ok(p, '저장을 보내지 않았다');
    assert.deepStrictEqual([p.projectUid, p.eventUid, p.field, p.expected, p.value], [P1, U(1), 'memo', '채널 순서대로', '채널 1~4 순서대로'], '요청 모양이 다르다');
    assert.ok(/^[0-9a-f-]{36}$/.test(p.mutationUid), '변경 id 가 없다');
    assert.ok(!('expectedVersion' in p) && !('event' in p), '칸 고치기에 판이나 일정 전체를 보냈다');
    assert.strictEqual(W.q('#pcDetailBody [data-act="deSave"]').disabled, true, '저장 중에 [저장]을 다시 누를 수 있다');
    await W.reply('projectCalendarPatch', { ok: true, data: { event: EV(1, { memo: '채널 1~4 순서대로', rowVersion: 4 }), rowVersion: 4, replayed: false } });
    assert.ok(!W.el('pcdEd'), '저장했는데 칸이 열려 있다');
    assert.ok(/채널 1~4 순서대로/.test(W.q('#pcDetailBody [data-sec="memo"] .pcd-txt').textContent), '저장한 글이 보이지 않는다');
    assert.strictEqual(W.ev(`pcEv(${JSON.stringify(U(1))}).rowVersion`), 4, '화면 목록의 일정이 회신으로 바뀌지 않았다');
  }));

  test('화면③: 실패하면 칸을 연 채 글을 보존하고 알린다, 다시 그려도 초안이 남는다, 충돌이면 최신 값으로 기준을 바꿔 다시 저장할 수 있다', () => withDetail([EV(1)], async (W) => {
    await W.click(pen(W, 'memo'));
    W.el('pcdEd').value = '내가 쓴 글';
    W.ev('pcRenderDetail()'); await settle();
    assert.strictEqual(W.el('pcdEd') && W.el('pcdEd').value, '내가 쓴 글', '다시 그리기가 초안을 잃었다');
    await W.click('#pcDetailBody [data-act="deSave"]');
    const first = W.last('projectCalendarPatch');
    await W.reply('projectCalendarPatch', { ok: false, error: { kind: 'network', message: '' } });
    assert.ok(W.el('pcdEd') && W.el('pcdEd').value === '내가 쓴 글', '실패했는데 칸이 닫히거나 글을 잃었다');
    assert.ok(W.toasts().some((t) => /저장하지 못했습니다/.test(t)), '실패를 알리지 않았다');
    await W.click('#pcDetailBody [data-act="deSave"]');
    assert.strictEqual(W.last('projectCalendarPatch').mutationUid, first.mutationUid, '연결 실패 뒤 다시 누름이 같은 변경 id 가 아니다(멱등)');
    await W.reply('projectCalendarPatch', { ok: false, error: { kind: 'conflict', message: '다른 사람이 먼저 고쳤습니다. 최신 내용을 확인한 뒤 다시 저장하세요.' }, data: { latest: EV(1, { memo: '남이 고친 글', rowVersion: 5 }) } });
    assert.ok(W.el('pcdEd') && W.el('pcdEd').value === '내가 쓴 글', '충돌인데 내 글을 잃었다');
    await W.click('#pcDetailBody [data-act="deSave"]');
    const again = W.last('projectCalendarPatch');
    assert.strictEqual(again.expected, '남이 고친 글', '충돌 뒤 다시 저장의 expected 가 최신 값이 아니다');
    assert.notStrictEqual(again.mutationUid, first.mutationUid, '충돌 뒤에 같은 변경 id 를 썼다');
  }));

  test('화면④: 결과는 Ctrl+Enter 로 저장하고 머리에 적은 사람과 시각, 공백뿐이면 빈 결과로 보낸다, 상한 2,000자', () => withDetail([EV(1, { result: '연결 끝남', resultBy: '박시험', resultAt: '2026-11-19T08:42:00.000Z' })], async (W) => {
    const meta = W.q('#pcDetailBody [data-sec="result"] .pcd-sh .meta');
    assert.ok(meta && /^박시험, 11월 19일 \d\d:42$/.test(meta.textContent), `결과 메타가 '적은 사람, M월 D일 HH:mm' 이 아니다: ${meta && meta.textContent}`);
    assert.ok(!W.q('#pcDetailBody [data-sec="memo"] .pcd-sh .meta'), '메모 머리에 메타가 있다(메모는 마지막 수정 줄이 맡는다)');
    await W.click(pen(W, 'result'));
    const ta = W.el('pcdEd');
    assert.strictEqual(ta.getAttribute('maxlength'), '2000', '결과 상한이 2,000자가 아니다');
    ta.value = '   ';
    await W.key(ta, 'Enter', { ctrlKey: true });
    const p = W.last('projectCalendarPatch');
    assert.ok(p && p.field === 'result' && p.expected === '연결 끝남' && p.value === '', 'Ctrl+Enter 가 결과를 빈 값으로 보내지 않았다');
  }));

  test('화면⑤: 참여자 고르기(명단 ∪ 지금 참여자, 나간 사람 흐림, 칩 명단 순서, 전체 선택이 나간 사람 제외, 고르는 동안 칩이 바로 바뀜), 닫을 때 한 번 저장', () => withDetail([EV(1, { members: [MEM('j2', '정장비', { unitName: '개발2팀', sort: 40 }), MEM('n2', '노회로', { unitName: '개발2팀', sort: 20, inProject: false }), MEM('k1', '김연구')] })], async (W) => {
    const chips = () => W.qa('#pcdPpl .pcd-pc:not(.pcd-more)').map((c) => [c.textContent, c.classList.contains('gone')]);
    assert.deepStrictEqual(chips(), [['정장비', false], ['노회로', true], ['김연구', false]], '명단을 읽기 전 칩이 호스트 순서와 흐림이 아니다');
    assert.strictEqual(W.el('pcdPplN').textContent, '3명');
    await W.click('#pcdPpl');
    assert.ok(W.el('pcPk'), '고르기 창이 열리지 않았다');
    assert.ok(W.el('pcdPpl').classList.contains('open'), '칸에 테두리 색이 들어오지 않았다');
    assert.ok(!pen(W, 'memo').disabled && !pen(W, 'result').disabled, '고르는 동안 다른 연필이 흐리다(누르면 고르기 창을 닫아 저장하고 연다)');
    assert.strictEqual(W.doc.activeElement, W.el('pcPkQ'), '찾기 칸에 초점이 없다');
    assert.strictEqual(W.el('pcPkQ').getAttribute('placeholder'), '이름, 소속, 직급으로 찾기', '찾기 칸 안내 글이 명단 창과 다르다');
    assert.ok(W.last('projectCalendarMembers') && W.last('projectCalendarMembers').projectUid === P1, '명단을 서버에서 읽지 않았다');
    await W.reply('projectCalendarMembers', MEMBERS_REPLY);
    const rows = W.qa('#pcPkBox label.pcm-row').map((r) => [r.querySelector('.pcm-nm').textContent, r.classList.contains('gone'), r.querySelector('input').checked]);
    assert.deepStrictEqual(rows, [['김연구', false, true], ['박시험', false, false], ['최설계', false, false], ['노회로', true, true], ['정장비', false, true]], '목록이 명단 ∪ 지금 참여자(나간 사람은 원래 자리에 흐리게)가 아니다');
    assert.ok(!W.q('#pcPk .pcm-sub'), '고르기 창에 명단 창의 안내 문장이 있다');
    assert.deepStrictEqual(chips(), [['김연구', false], ['노회로', true], ['정장비', false]], '칩이 명단 순서가 아니다');
    //  체크 하나: 칩이 바로 바뀌고 창은 닫히지 않는다
    const box = (id) => W.q(`#pcPkBox input[data-pk="${id}"]`);
    box('p1').click(); await settle();
    assert.ok(W.el('pcPk'), '체크가 창을 닫았다');
    assert.deepStrictEqual(chips().map((c) => c[0]), ['김연구', '박시험', '노회로', '정장비'], '체크했는데 칩이 바로 바뀌지 않았다');
    assert.ok(/4명 고름/.test(W.q('#pcPkActs .cnt').textContent));
    //  나간 사람을 풀어도 열려 있는 동안 줄이 남고, 전체 선택은 그 사람을 다시 넣지 않는다
    box('n2').click(); await settle();
    assert.ok(box('n2') && !box('n2').checked, '나간 사람을 풀었더니 줄이 사라졌다');
    await W.click('#pcPkActs [data-act="pkAll"]');
    assert.ok(!box('n2').checked && box('c2').checked, '전체 선택이 나간 사람을 다시 넣었거나 명단 사람을 넣지 않았다');
    //  찾기로 걸러진 사람에게만 전체 해제
    const q = W.el('pcPkQ'); q.value = '개발2'; q.dispatchEvent(new W.w.Event('input', { bubbles: true })); await settle();
    assert.deepStrictEqual(W.qa('#pcPkBox .pcm-nm').map((x) => x.textContent), ['최설계', '노회로', '정장비'], '찾기가 소속으로 좁히지 않는다');
    await W.click('#pcPkActs [data-act="pkNone"]');
    assert.strictEqual(W.cmds('projectCalendarPatch').length, 0, '고르는 동안 보냈다');
    //  Esc: 고르기 창 닫기(저장)가 상세 창 닫기보다 먼저
    await W.key(W.el('pcPkQ'), 'Escape');
    assert.ok(!W.el('pcPk'), 'Esc 가 고르기 창을 닫지 않았다');
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), 'Esc 가 고르기 창 대신 상세 창을 닫았다');
    const p = W.last('projectCalendarPatch');
    assert.ok(p, '닫을 때 저장하지 않았다');
    assert.strictEqual(W.cmds('projectCalendarPatch').length, 1, '닫을 때 한 번만 보내지 않았다');
    assert.deepStrictEqual([p.field, [...p.expected].sort(), p.value], ['members', ['j2', 'k1', 'n2'], ['k1', 'p1']], '참여자 저장 요청(field, expected = 열 때, value = 명단 순서)이 다르다');
    await W.reply('projectCalendarPatch', { ok: true, data: { event: EV(1, { members: [MEM('k1', '김연구'), MEM('p1', '박시험', { sort: 30 })], rowVersion: 4 }) } });
    assert.deepStrictEqual(chips(), [['김연구', false], ['박시험', false]], '저장 뒤 칩이 회신과 다르다');
    //  바뀌지 않으면 보내지 않는다
    await W.click(pen(W, 'members'));
    await W.reply('projectCalendarMembers', MEMBERS_REPLY);
    await W.click(pen(W, 'members'));
    assert.ok(!W.el('pcPk'), '연필을 다시 눌렀는데 고르기 창이 닫히지 않았다');
    assert.strictEqual(W.cmds('projectCalendarPatch').length, 1, '바뀌지 않았는데 보냈다');
  }));

  test('화면⑥: 참여자 저장 실패면 칩을 열 때 상태로 되돌리고 알린다, 바깥을 누르면 닫고 저장한다', () => withDetail([EV(1, { members: [MEM('k1', '김연구')] })], async (W) => {
    await W.click('#pcdPpl');
    await W.reply('projectCalendarMembers', MEMBERS_REPLY);
    W.q('#pcPkBox input[data-pk="c2"]').click(); await settle();
    W.q('#pcDetailBody .pcd-title').dispatchEvent(new W.w.MouseEvent('mousedown', { bubbles: true })); await settle();
    assert.ok(!W.el('pcPk'), '바깥을 눌렀는데 고르기 창이 닫히지 않았다');
    assert.ok(W.last('projectCalendarPatch'), '바깥 누르기로 닫을 때 저장하지 않았다');
    await W.reply('projectCalendarPatch', { ok: false, error: { kind: 'invalid', message: '과제 참여자 명단에 없는 사람은 넣을 수 없습니다. 명단을 다시 여세요.' } });
    assert.deepStrictEqual(W.qa('#pcdPpl .pcd-pc').map((c) => c.textContent), ['김연구'], '실패했는데 칩이 열 때 상태로 돌아가지 않았다');
    assert.ok(W.toasts().some((t) => /명단에 없는 사람/.test(t)), '실패를 알리지 않았다');
  }));

  test('화면⑦: 관심 과제는 읽기만(연필 없음, 몸이 눌리지 않음), 참여자 칩과 결과는 보인다', () => withDetail([EV(7, { projectUid: P2, result: '끝남', resultBy: '최설계', resultAt: '2026-11-19T00:00:00.000Z', members: [MEM('c2', '최설계')] })], async (W) => {
    assert.ok(!W.q('#pcDetailBody .pcd-ib'), '관심 과제에 연필이 있다');
    assert.ok(!W.q('#pcDetailBody [data-act="deOpen"]'), '관심 과제의 몸이 눌린다');
    assert.deepStrictEqual(W.qa('#pcdPpl .pcd-pc').map((c) => c.textContent), ['최설계'], '관심 과제의 참여자 칩이 보이지 않는다');
    assert.ok(/끝남/.test(W.q('#pcDetailBody [data-sec="result"]').textContent), '관심 과제의 결과가 보이지 않는다');
    W.ev("pcDeOpen('memo')"); await settle();
    assert.ok(!W.el('pcdEd'), '관심 과제의 메모가 열린다');
  }, { watch: WATCH }));

  test('화면⑧: 수정 창이 결과와 참여자를 함께 보내고, 등록 창은 과제를 고르기 전 참여자 칸이 흐리며 과제를 바꾸면 비운다', () => withDetail([EV(1, { result: '끝남', members: [MEM('k1', '김연구')] })], async (W) => {
    await W.click('#pcDetailFoot [data-act="edit"]');
    assert.strictEqual(W.el('pcfResult').value, '끝남', '수정 창의 결과 칸이 지금 결과로 열리지 않았다');
    assert.deepStrictEqual(W.qa('#pcfPpl .pcd-pc').map((c) => c.textContent), ['김연구'], '수정 창의 참여자 칸이 지금 참여자가 아니다');
    W.el('pcfResult').value = '끝남, 다음 주 다시';
    await W.click('#pcfSave');
    const s = W.last('projectCalendarSave');
    assert.ok(s && s.event.result === '끝남, 다음 주 다시' && JSON.stringify(s.event.members) === '["k1"]', '수정 저장이 결과와 참여자를 보내지 않았다');
  }));
  test('화면⑧b: 등록 창의 참여자 칸은 과제를 고르기 전에는 흐리고, 과제를 고르면 고를 수 있고 바꾸면 비운다', async () => {
    const W = await boot();
    try {
      await W.click('#pcTabProject');
      await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS.concat([{ projectUid: P2, name: '가상 과제 감마', color: '#1f9d6b', active: true, writable: true, members: 2 }]), limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
      await W.reply('pcWatchList', { ok: true, data: { projects: [], max: 50 } });
      W.ev('pcOpenForm({})'); await settle();
      assert.ok(W.el('pcfPpl').classList.contains('off'), '과제를 고르기 전 참여자 칸이 흐리지 않다');
      await W.click('#pcfPpl');
      assert.ok(!W.el('pcPk'), '과제를 고르기 전에 고르기 창이 열렸다');
      const sel = W.el('pcfProj'); sel.value = P1; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
      assert.ok(W.el('pcfPpl').classList.contains('can'), '과제를 골랐는데 참여자 칸이 흐리다');
      await W.click('#pcfPpl');
      assert.ok(W.el('pcPk'), '고르기 창이 열리지 않았다');
      await W.reply('projectCalendarMembers', MEMBERS_REPLY);
      W.q('#pcPkBox input[data-pk="p1"]').click(); await settle();
      await W.key(W.el('pcPkQ'), 'Escape');
      assert.ok(!W.el('pcPk') && !W.el('pcFormModal').classList.contains('hidden'), 'Esc 가 고르기 창 대신 등록 창을 닫았다');
      assert.strictEqual(W.cmds('projectCalendarPatch').length, 0, '등록 창의 고르기가 바로 고치기를 보냈다');
      assert.deepStrictEqual(W.qa('#pcfPpl .pcd-pc').map((c) => c.textContent), ['박시험']);
      sel.value = P2; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
      assert.deepStrictEqual(W.qa('#pcfPpl .pcd-pc').length, 0, '과제를 바꿨는데 참여자를 비우지 않았다');
    } finally { W.close(); }
  });
  //  창 닫기 확인(formSnapshot)은 input 값만 본다. 참여자 칩만 바꾼 수정 창, 등록 창도 Esc 에 버릴지 물어야 한다(숨은 칸 #pcfPplIds)
  test('화면⑧c: 수정 창과 등록 창에서 참여자만 바꿔도 Esc 가 버릴지 묻고, 바꾸지 않았으면 묻지 않고 닫힌다', () => withDetail([EV(1, { members: [MEM('k1', '김연구')] })], async (W) => {
    const openForm = async (code) => { W.ev(code); await settle(); assert.ok(!W.el('pcFormModal').classList.contains('hidden'), '폼이 열리지 않았다'); };
    const pick = async (id) => {
      await W.click('#pcfPpl'); await W.reply('projectCalendarMembers', MEMBERS_REPLY);
      W.q(`#pcPkBox input[data-pk="${id}"]`).click(); await settle();
      await W.key(W.el('pcPkQ'), 'Escape');
      assert.ok(!W.el('pcPk') && !W.el('pcFormModal').classList.contains('hidden'), '고르기 창 Esc 가 폼까지 닫았다');
    };
    const asked = () => !W.el('confirmModal').classList.contains('hidden');
    //  바꾸지 않았으면 묻지 않는다
    await openForm(`pcOpenForm({ uid: ${JSON.stringify(U(1))} })`);
    await W.key(W.el('pcfTitle'), 'Escape');
    assert.ok(!asked(), '바꾼 것이 없는데 버릴지 물었다');
    W.clock.advance(500); await settle();
    //  수정 창: 참여자만 바꾸고 Esc
    await openForm(`pcOpenForm({ uid: ${JSON.stringify(U(1))} })`);
    await pick('p1');
    assert.strictEqual(W.el('pcfPplIds').value, 'k1,p1', '숨은 칸이 고른 사람을 담지 않는다');
    await W.key(W.el('pcfTitle'), 'Escape');
    assert.ok(asked(), '수정 창에서 참여자만 바꿨는데 Esc 가 버릴지 묻지 않았다');
    W.el('confirmModal').querySelector('[data-close]').click(); await settle(); W.clock.advance(500); await settle();
    assert.ok(!W.el('pcFormModal').classList.contains('hidden'), '버리지 않기를 골랐는데 폼이 닫혔다');
    W.ev("PCAL.form = null; closeOverlay(document.getElementById('pcFormModal'))"); await settle(); W.clock.advance(500); await settle();
    //  등록 창: 과제를 고르고 참여자 한 사람을 넣고 Esc
    await openForm('pcOpenForm({})');
    const sel = W.el('pcfProj'); sel.value = P1; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
    W.el('pcFormModal').__openSnap = W.ev("formSnapshot(document.getElementById('pcFormModal'))");   // 과제 고르기 자체의 변경은 빼고 참여자만 본다
    await pick('c2');
    await W.key(W.el('pcfTitle'), 'Escape');
    assert.ok(asked(), '등록 창에서 참여자만 넣었는데 Esc 가 버릴지 묻지 않았다');
  }));

  //  ── 초점을 잃으면 저장(2026-11-26, docs/PC-EVENT-INLINE.md 3.3) ──
  //  실제 누름은 mousedown 다음 click 이다. 앱의 바깥 누르기 처리는 mousedown(잡기 단계)이 맡는다.
  const press = async (W, el) => {
    const e = typeof el === 'string' ? W.q(el) : el;
    assert.ok(e, `누를 것(${el})이 없다`);
    e.dispatchEvent(new W.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    await settle();
    e.click();
    await settle(); W.clock.advance(150); await settle();
  };
  const OK = (o) => ({ ok: true, data: { event: EV(1, Object.assign({ rowVersion: 4 }, o)), rowVersion: 4, replayed: false } });
  const nPatch = (W) => W.cmds('projectCalendarPatch').length;
  const openMemo = async (W, text) => { await W.click(pen(W, 'memo')); if (text != null) W.el('pcdEd').value = text; };

  test('화면⑨: 바뀐 메모는 칸 밖을 누르면 [저장]과 같은 요청을 한 번 보내고 닫는다, 그대로면 보내지 않고 닫는다', () => withDetail([EV(1)], async (W) => {
    await openMemo(W, '채널 1~4 순서대로');
    await press(W, '#pcDetailBody .pcd-title');
    assert.strictEqual(nPatch(W), 1, '칸 밖을 눌렀는데 한 번 보내지 않았다');
    const p = W.last('projectCalendarPatch');
    assert.deepStrictEqual([p.field, p.expected, p.value], ['memo', '채널 순서대로', '채널 1~4 순서대로'], '초점 잃기 저장이 [저장]과 같은 요청이 아니다');
    await W.reply('projectCalendarPatch', OK({ memo: '채널 1~4 순서대로' }));
    assert.ok(!W.el('pcdEd'), '저장했는데 칸이 열려 있다');
    assert.ok(/채널 1~4 순서대로/.test(W.q('#pcDetailBody [data-sec="memo"] .pcd-txt').textContent), '저장한 글이 보이지 않는다');
    await press(W, '#pcDetailBody .pcd-title');
    assert.strictEqual(nPatch(W), 1, '칸이 닫힌 뒤의 누름이 또 보냈다');
    //  그대로면 보내지 않고 닫는다
    await openMemo(W);
    await press(W, '#pcDetailBody .pcd-grid');
    assert.ok(!W.el('pcdEd'), '그대로인 칸이 칸 밖 누름에 닫히지 않았다');
    assert.strictEqual(nPatch(W), 1, '그대로인데 보냈다');
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), '칸 밖 누름이 상세 창을 닫았다');
  }));

  test('화면⑩: [취소]는 초점 잃기 저장을 일으키지 않는다(누름 순서 mousedown, focusout, click), 자기 칸 안 누름은 고치기를 이어 간다', () => withDetail([EV(1)], async (W) => {
    await openMemo(W, '버릴 글');
    const ta = W.el('pcdEd'), cancel = W.q('#pcDetailBody [data-act="deCancel"]');
    //  자기 칸의 이름(머리 글)을 눌러도 닫히지 않는다
    await press(W, '#pcDetailBody [data-sec="memo"] .pcd-sh');
    assert.ok(W.el('pcdEd'), '자기 칸 머리를 눌렀더니 칸이 닫혔다');
    assert.strictEqual(nPatch(W), 0);
    cancel.dispatchEvent(new W.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); await settle();
    ta.dispatchEvent(new W.w.FocusEvent('focusout', { bubbles: true, relatedTarget: cancel })); await settle();
    assert.strictEqual(nPatch(W), 0, '[취소]로 초점이 옮겨 가는데 저장했다');
    cancel.click(); await settle();
    assert.ok(!W.el('pcdEd'), '[취소]가 칸을 닫지 않았다');
    assert.strictEqual(nPatch(W), 0, '[취소]가 보냈다');
    assert.ok(/채널 순서대로/.test(W.q('#pcDetailBody [data-sec="memo"] .pcd-txt').textContent), '[취소]했는데 글이 바뀌었다');
  }));

  test('화면⑪: 고치는 중 다른 칸(결과 연필, 참여자 칸)을 누르면 지금 칸을 먼저 저장하고 성공한 뒤 그 칸을 연다, 두 번 보내지 않는다', () => withDetail([EV(1)], async (W) => {
    await openMemo(W, '먼저 저장할 메모');
    await press(W, pen(W, 'result'));
    assert.strictEqual(nPatch(W), 1, '다른 칸을 눌렀는데 지금 칸을 저장하지 않았다');
    assert.strictEqual(W.last('projectCalendarPatch').field, 'memo');
    assert.ok(!W.q('#pcDetailBody [data-sec="result"] #pcdEd'), '저장이 끝나기 전에 다른 칸이 열렸다');
    //  저장 중 [저장]을 눌러도(Ctrl+Enter) 두 번 보내지 않는다
    W.ev('pcDeSave(true)'); await settle();
    assert.strictEqual(nPatch(W), 1, '저장 중에 다시 보냈다');
    await W.reply('projectCalendarPatch', OK({ memo: '먼저 저장할 메모' }));
    const ta = W.q('#pcDetailBody [data-sec="result"] #pcdEd');
    assert.ok(ta, '저장 뒤 누른 칸(결과)이 열리지 않았다');
    assert.strictEqual(W.doc.activeElement, ta, '새로 연 칸에 초점이 없다');
    //  결과(그대로)를 열어 둔 채 참여자 칸을 누르면 결과를 닫고 고르기 창을 연다(보내지 않는다)
    await press(W, '#pcdPpl');
    assert.ok(!W.el('pcdEd'), '참여자 칸을 눌렀는데 결과 칸이 닫히지 않았다');
    assert.ok(W.el('pcPk'), '참여자 고르기 창이 열리지 않았다');
    assert.strictEqual(nPatch(W), 1, '그대로인 결과를 보냈다');
    //  고르는 중 메모를 누르면 고르기 창을 닫고(바뀐 것 없음) 메모를 연다
    await W.reply('projectCalendarMembers', MEMBERS_REPLY);
    await press(W, '#pcDetailBody [data-sec="memo"] .pcd-txt');
    assert.ok(!W.el('pcPk'), '메모를 눌렀는데 고르기 창이 닫히지 않았다');
    assert.ok(W.q('#pcDetailBody [data-sec="memo"] #pcdEd'), '고르기 창을 닫은 뒤 메모가 열리지 않았다');
  }));

  test('화면⑫: 고친 글이 있는 채로 상세 창을 닫으면(x) 먼저 저장하고 성공한 뒤 닫는다, 그대로면 바로 닫는다', () => withDetail([EV(1)], async (W) => {
    await openMemo(W, '닫기 전에 저장');
    await press(W, '#pcDetailModal .modal-head .x');
    assert.strictEqual(nPatch(W), 1, '고친 글이 있는데 닫기가 저장하지 않았다');
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden') && !W.el('pcDetailModal').classList.contains('closing'), '저장이 끝나기 전에 창이 닫혔다');
    await W.reply('projectCalendarPatch', OK({ memo: '닫기 전에 저장' }));
    W.clock.advance(200); await settle();
    assert.ok(W.el('pcDetailModal').classList.contains('hidden') || W.el('pcDetailModal').classList.contains('closing'), '저장한 뒤 창이 닫히지 않았다');
    //  다시 열고 그대로인 칸으로 닫기: 보내지 않고 닫는다(창 바깥 닫기와 같은 길 closeModal)
    W.ev(`pcOpenDetail(${JSON.stringify(U(1))})`); await settle(); W.clock.advance(200); await settle();
    await openMemo(W);
    W.ev("closeModal('#pcDetailModal')"); await settle(); W.clock.advance(200); await settle();
    assert.strictEqual(nPatch(W), 1, '그대로인데 닫기가 보냈다');
    assert.ok(W.el('pcDetailModal').classList.contains('hidden'), '그대로인 칸이 닫기를 막았다');
  }));

  test('화면⑬: 초점 잃기 저장이 실패하면 칸을 연 채 글을 두고 알린다, 닫기도 미루지 않고 창을 연 채 둔다', () => withDetail([EV(1)], async (W) => {
    await openMemo(W, '실패해도 남을 글');
    await press(W, '#pcDetailModal .modal-head .x');
    assert.strictEqual(nPatch(W), 1);
    await W.reply('projectCalendarPatch', { ok: false, error: { kind: 'network', message: '' } });
    W.clock.advance(200); await settle();
    assert.ok(!W.el('pcDetailModal').classList.contains('hidden'), '저장이 실패했는데 창이 닫혔다(고친 글을 잃는다)');
    assert.ok(W.el('pcdEd') && W.el('pcdEd').value === '실패해도 남을 글', '실패했는데 칸이 닫히거나 글을 잃었다');
    assert.ok(W.toasts().some((t) => /저장하지 못했습니다/.test(t)), '실패를 알리지 않았다');
    assert.strictEqual(W.ev('PCAL.de.closeAfter'), false, '실패 뒤에도 닫기가 걸려 있다(다음 저장이 창을 닫는다)');
  }));

  test('화면⑭: 창이 초점을 잃은 것(relatedTarget 없음, 다른 프로그램)은 저장하지 않고, Tab 으로 칸 밖에 가면 저장한다', () => withDetail([EV(1)], async (W) => {
    await openMemo(W, 'Tab 으로 나가며 저장');
    const ta = W.el('pcdEd');
    ta.dispatchEvent(new W.w.FocusEvent('focusout', { bubbles: true, relatedTarget: null })); await settle();
    assert.strictEqual(nPatch(W), 0, '창 초점 잃기(다른 프로그램으로 감)에 저장했다');
    assert.ok(W.el('pcdEd'), '창 초점 잃기에 칸이 닫혔다');
    const copy = W.q('#pcDetailFoot [data-act="copy"]');
    ta.dispatchEvent(new W.w.FocusEvent('focusout', { bubbles: true, relatedTarget: copy })); await settle();
    assert.strictEqual(nPatch(W), 1, 'Tab 으로 칸 밖에 갔는데 저장하지 않았다');
    assert.strictEqual(W.cmds('projectCalendarCopy').length, 0, '초점만 옮겼는데 바닥 단추 일을 했다');
  }));

  test('화면⑮: 등록 창 참여자 상자는 과제 전 흐리고(단추도 막힘), 과제를 고르면 단추, 상자, Enter 가 고르기 창을 열고, 칸 안 오른쪽에 사람 수(0명이면 빈 글)', async () => {
    const W = await boot();
    try {
      await W.click('#pcTabProject');
      await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS.concat([{ projectUid: P2, name: '가상 과제 감마', color: '#1f9d6b', active: true, writable: true, members: 2 }]), limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
      await W.reply('pcWatchList', { ok: true, data: { projects: [], max: 50 } });
      W.ev('pcOpenForm({})'); await settle();
      const box = W.el('pcfPplBox'), btn = W.el('pcfPplBtn');
      assert.ok(box.classList.contains('off') && btn.disabled, '과제를 고르기 전 상자가 흐리지 않거나 단추가 눌린다');
      assert.ok(btn.querySelector('svg.ic'), '사람 더하기 아이콘이 없다');
      assert.strictEqual(btn.getAttribute('aria-label'), '참여자 고르기');
      assert.strictEqual(W.el('pcfPplN').textContent, '', '0명인데 사람 수가 보인다');
      assert.strictEqual(W.el('pcfPpl').textContent, '', '빈 상자에 글이 있다');
      await W.click(box);
      assert.ok(!W.el('pcPk'), '과제 전에 상자 누름이 고르기 창을 열었다');
      const sel = W.el('pcfProj'); sel.value = P1; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
      assert.ok(!box.classList.contains('off') && !btn.disabled, '과제를 골랐는데 상자가 흐리거나 단추가 막혔다');
      //  오른쪽 단추
      await W.click(btn);
      assert.ok(W.el('pcPk') && box.classList.contains('open'), '단추가 고르기 창을 열지 않았다');
      assert.strictEqual(W.el('pcPk').parentNode, W.q('#pcFormModal .pcf-modal'), '고르기 창이 등록 창에 붙지 않았다');
      await W.reply('projectCalendarMembers', MEMBERS_REPLY);
      W.q('#pcPkBox input[data-pk="p1"]').click(); await settle();
      W.q('#pcPkBox input[data-pk="c2"]').click(); await settle();
      await W.key(W.el('pcPkQ'), 'Escape');
      assert.ok(!W.el('pcPk') && !box.classList.contains('open'), 'Esc 가 고르기 창을 닫지 않았다');
      assert.strictEqual(W.el('pcfPplN').textContent, '2명', '칸 안 사람 수가 고른 수가 아니다');
      //  Enter(칩 줄에 초점)
      await W.key(W.el('pcfPpl'), 'Enter');
      assert.ok(W.el('pcPk'), 'Enter 가 고르기 창을 열지 않았다');
      await W.key(W.el('pcPkQ'), 'Escape');
      //  상자 아무 데나(칩 줄) 누름
      await W.click('#pcfPpl');
      assert.ok(W.el('pcPk'), '상자 누름이 고르기 창을 열지 않았다');
      assert.strictEqual(W.cmds('projectCalendarPatch').length, 0, '등록 창 고르기가 바로 고치기를 보냈다');
    } finally { W.close(); }
  });

  //  F19(2026-11-27, 시안 A): 상자 없이 위 라벨 칸. 화면(DOM) 순서와 Tab 이 닿는 칸의 순서가 제목, 참여자, 시작일, 종료일, 과제
  const domOrder = (W, ids) => ids.map((id) => W.el(id)).every((e, i, a) => e && (i === 0 || (a[i - 1].compareDocumentPosition(e) & W.w.Node.DOCUMENT_POSITION_FOLLOWING)));
  const tabbable = (W) => W.qa('#pcFormModal .qa-body input:not([type=hidden]), #pcFormModal .qa-body select, #pcFormModal .qa-body textarea, #pcFormModal .qa-body [tabindex="0"]')
    .filter((e) => !e.disabled && e.tabIndex >= 0).map((e) => e.id);
  test('화면⑯: 등록 창은 제목, 참여자, 과제, 시작일, 종료일, 시각(종일은 종료 시각 줄) 순의 위 라벨 칸(상자, 안내 글, 바닥 설명 글 없음), Tab 은 과제 전 제목, 과제, 시작일, 종료일이고 과제를 고르면 참여자가 제목 다음', async () => {
    const W = await boot();
    try {
      await W.click('#pcTabProject');
      await W.reply('projectCalendarBootstrap', { ok: true, data: { projects: PROJECTS.concat([{ projectUid: P2, name: '가상 과제 감마', color: '#1f9d6b', active: true, writable: true, members: 2 }]), limits: { title: 200, location: 200, memo: 8000, result: 2000 } } });
      await W.reply('pcWatchList', { ok: true, data: { projects: [], max: 50 } });
      W.ev('pcOpenForm({})'); await settle();
      assert.ok(domOrder(W, ['pcfTitle', 'pcfPplLb', 'pcfPplBox', 'pcfProj', 'pcfStart', 'pcfEnd', 'pcfST', 'pcfAllDay', 'pcfET', 'pcfRecur', 'pcfLoc', 'pcfMemo', 'pcfResult']), '화면 순서가 제목, 참여자, 과제, 시작일, 종료일, 시작 시각, 종일, 종료 시각 … 메모, 결과가 아니다');
      const ppl = W.el('pcfPplLb').closest('.pcf-f');
      assert.strictEqual(W.el('pcfTitle').closest('label').nextElementSibling, ppl, '참여자가 제목 바로 아래가 아니다');
      assert.ok(ppl.firstElementChild.contains(W.el('pcfPplLb')) && ppl.firstElementChild.nextElementSibling === W.el('pcfPplBox'), '참여자 라벨이 칸 위 줄이 아니다');
      assert.ok(W.el('pcfPplBox').contains(W.el('pcfPplN')), '사람 수가 칸 안에 없다');
      const proj = W.el('pcfProj').closest('label');
      assert.strictEqual(ppl.nextElementSibling, proj, '과제가 참여자 바로 아래가 아니다');
      assert.strictEqual(proj.nextElementSibling, W.el('pcfStart').closest('label'), '과제 아래에 다른 것(안내 글)이 끼었다');
      assert.strictEqual(W.el('pcfEnd').closest('label').nextElementSibling, W.el('pcfWhen'), '종료일 바로 아래가 시각 묶음이 아니다');
      assert.ok(W.el('pcfAllDay').closest('.qa-end-lb') && W.el('pcfAllDay').closest('.pcf-f').contains(W.el('pcfET')), '종일이 종료 시각 이름표 줄에 있지 않다');
      assert.strictEqual(proj.firstChild.textContent, '과제', '과제 라벨이 칸 위에 있지 않다');
      assert.ok(!W.el('pcfProps') && !W.el('pcfProjHint') && !W.q('#pcFormModal .pcf-share') && !W.el('pcfProj').hasAttribute('aria-describedby'), 'F18 상자나 안내 글이 남아 있다');
      assert.ok(!/저장할 과제를 고르세요|넣은 사람 모두에게/.test(W.q('#pcFormModal').textContent), '창에 설명 글이 보인다');
      assert.deepStrictEqual([...W.q('#pcFormModal .qa-foot').children].map((e) => e.className), ['spacer', 'btn', 'btn primary pc-w'], '바닥이 빈 칸과 취소, 저장 단추가 아니다');
      assert.strictEqual(W.el('pcfPpl').getAttribute('aria-labelledby'), 'pcfPplLb');
      //  과제 전: 참여자는 꺼져 Tab 이 건너뛴다
      assert.ok(W.el('pcfPplBox').classList.contains('off') && W.el('pcfPplBtn').disabled, '과제 전 참여자가 켜져 있다');
      assert.deepStrictEqual(tabbable(W).slice(0, 4), ['pcfTitle', 'pcfProj', 'pcfStart', 'pcfEnd'], '과제 전 Tab 순서가 제목, 과제, 시작일, 종료일이 아니다');
      const sel = W.el('pcfProj'); sel.value = P1; sel.dispatchEvent(new W.w.Event('change', { bubbles: true })); await settle();
      assert.ok(!W.el('pcfPplBox').classList.contains('off') && !W.el('pcfPplBtn').disabled, '과제를 골랐는데 참여자가 꺼져 있다');
      assert.deepStrictEqual(tabbable(W).slice(0, 5), ['pcfTitle', 'pcfPpl', 'pcfProj', 'pcfStart', 'pcfEnd'], 'Tab 순서가 제목, 참여자, 과제, 시작일, 종료일이 아니다');
      await W.click('#pcfPplBtn');
      assert.ok(W.el('pcPk'), '옮긴 뒤 단추가 고르기 창을 열지 않았다');
    } finally { W.close(); }
  });
  test('화면⑰: 수정 창도 같은 칸 순서에 지금 과제(잠김, 안내 글 없음)와 참여자 칩, 사람 수가 그대로 들어온다', () => withDetail([EV(1, { members: [MEM('k1', '김연구'), MEM('p1', '박시험', { sort: 30 })] })], async (W) => {
    await W.click('#pcDetailFoot [data-act="edit"]');
    assert.ok(domOrder(W, ['pcfTitle', 'pcfPplBox', 'pcfProj', 'pcfStart', 'pcfEnd', 'pcfAllDay']), '수정 창 순서가 제목, 참여자, 과제, 시작일, 종료일, 종일이 아니다');
    assert.ok(W.el('pcfProj').disabled && W.el('pcfProj').value === P1, '수정 창의 과제가 지금 과제로 잠기지 않았다');
    assert.ok(!W.el('pcfProjHint') && !/과제는 바꿀 수 없습니다/.test(W.q('#pcFormModal').textContent), '수정 창에 과제 안내 글이 있다');
    assert.deepStrictEqual(W.qa('#pcfPpl .pcd-pc').map((c) => c.textContent), ['김연구', '박시험'], '수정 창의 참여자 칩이 지금 참여자가 아니다');
    assert.strictEqual(W.el('pcfPplN').textContent, '2명');
    assert.strictEqual(W.el('pcfTitle').value, '연동 시험 1');
    assert.ok(!W.el('pcfPplBox').classList.contains('off'), '수정 창의 참여자가 꺼져 있다');
    assert.deepStrictEqual(tabbable(W).slice(0, 4), ['pcfTitle', 'pcfPpl', 'pcfStart', 'pcfEnd'], '수정 창 Tab 순서가 제목, 참여자, 시작일, 종료일(과제는 잠김)이 아니다');
  }));
}
