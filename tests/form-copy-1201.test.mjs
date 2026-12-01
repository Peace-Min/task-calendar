// 일정 입력 창 배치와 화면 문구 정리 지킴이(docs/FORM-COPY-1201.md, docs/UI-COPY-AUDIT-1201.md, 2026-12-01).
//
// 지키는 것(정적):
//   ① 점검 문서에서 지운 대표 문구가 앱의 보이는 자리(주석, 패치노트 밖)에 없다.
//   ② 일정 입력 창(#quickAdd)에 칸 아래 설명 줄(#qaRangeHint, #qaTimeHint, #qaRemHint)이 없고, 그 글을 쓰던 함수도 없다.
//   ③ 종일은 종료 시각 이름표 줄(.qa-end-lb) 오른쪽 끝이다(개인 일정, 과제 일정). 묶음 맨 위 따로 한 줄이 아니다.
//      줄 높이는 글자 줄 그대로(종일 라벨 높이 0, 가운데 걸기).
//   ④ 과제 칸 순서: 개인 일정은 제목, 과제, 시작일과 종료일, 시각. 과제 일정은 제목, 참여자, 과제, 시작일과 종료일, 시각.
//   ⑤ 화살표 단추 글자(← 불러오기, ← 전체 가져오기, ← 근태 달력, 조직도에서 다른 부서 ›)와 장식 이모지(관리 묶음과 항목, ⚠, ⬇, ⠿)가 없다.
//   ⑥ 동작은 그대로: 종료 자동 1시간(qaAutoEnd), 재알림 순서는 [놓침 방지] 단추 title 에만.
//   (M) 변이: 위 넷을 되살리면 각 검사가 잡는다.
import { test, assert, loadAppSource, extractFunction } from './harness.mjs';

const app = loadAppSource();

function mutate(text, find, repl) {
  const a = text.indexOf(find);
  assert.ok(a >= 0, '변이 앵커를 찾지 못했다(리팩터로 사라졌다면 앵커를 갱신할 것): ' + find.slice(0, 120));
  assert.strictEqual(a, text.lastIndexOf(find), '변이 앵커가 여러 곳에 있다: ' + find.slice(0, 120));
  return text.slice(0, a) + repl + text.slice(a + find.length);
}
//  보이는 자리만 남긴다: 패치노트(#patchModal, 과거 기록은 그대로 둔다)와 HTML, CSS, JS 주석을 뺀다
function visibleOf(src) {
  const a = src.indexOf('<div class="overlay hidden" id="patchModal">');
  const b = src.indexOf('<!-- 업데이트 배너', a);
  assert.ok(a > 0 && b > a, '#patchModal 범위를 찾지 못했다');
  return (src.slice(0, a) + src.slice(b))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
}
//  한 창의 마크업(줄 단위로 자른다. 앱에 아주 긴 줄이 있어 넓은 정규식은 느리다)
function markupOf(src, id) {
  const lines = src.split('\n');
  const i0 = lines.indexOf(`<div class="overlay hidden" id="${id}">`);
  assert.ok(i0 >= 0, `#${id} 마크업이 없다`);
  let i1 = i0 + 1;
  while (i1 < lines.length && lines[i1] !== '</div>') i1++;
  return lines.slice(i0, i1 + 1).join('\n');
}

// ── ① 지운 대표 문구(UI-COPY-AUDIT-1201 2절의 삭제와 줄임 앞 문구) ──────────────
const GONE = [
  //  2.1 일정 입력, 2.2 할 일
  '시작일과 종료일이 같으면 하루 일정입니다', '일 기간 일정', '시각은 매일 같게 적용됩니다',
  '종료 자동 1시간 뒤 (직접 바꿀 수 있어요)', '1시간 뒤로 맞췄어요', '확인할 때까지 60, 30, 10, 5분 전 재알림\'',
  '종일 일정에는 미리알림이 적용되지 않습니다', '미리알림이 울리지 않습니다', '전 1회 알림',
  '예전에 정한 간격과 끝을 그대로 둡니다', '기한을 비우면 기한 없는 할 일입니다', '종료일을 넣으면 여러 날 할 일이 됩니다',
  '여러 날 할 일`', '시작일 설명 (나머지는 추가 후 날짜별로)', '기한(비우면 기한없음)', '기간 종료일을 쓰려면 시작 기한을 먼저 선택하세요',
  //  2.3 날짜 패널, 검색, 사람 고르기
  '날짜 더블클릭: 일정, 할 일 추가', '기록 드래그: 다른 날짜로 이동', '이 날짜에는 없습니다', '검색할 키워드를 입력하세요',
  '검색어를 입력하면 제목, 메모, 과제명에서', '과제를 선택하면 해당 과제의 전체 기록을', '클릭하면 해당 날짜로 이동',
  '를 누르면 즐겨찾기에 남습니다', '탭에서 고르세요', '명 더 있습니다. 이름을 더 입력하세요', '명부에 없습니다(퇴사',
  '내 일정을 한 겹 얹어 봅니다', '님 일정은 과제 색으로 칠합니다',
  //  2.4 과제 탭
  '체크하면 달력에 보이고, 해제하면 숨깁니다', '이 과제를 내 과제에 넣은 사람(활성 계정)입니다', '수정한 시각 기준(이 PC 시각)',
  '의 일정에서 제목, 장소, 메모, 결과를 찾습니다', '내 입력을 유지합니다. 저장을 누르면', '잠시만 기다려 주세요.',
  '마지막으로 서버에서 읽은 시각', '공용 일정이 여기에 보입니다', '브라우저에서 연 화면은 공용 일정을 읽거나 저장하지 않습니다',
  '에서 과제를 체크하면 그 과제의 공용 일정이 보입니다', '끝까지 불러옴', '과제를 하나 이상 선택하면 그 과제의 변경이 보입니다',
  '누르면 과제 달력의 그 날짜로 이동', '찾을 말을 더 자세히 쓰세요', '필요한 글을 복사해 두고 창을 닫으세요', '에 고친 판이 있습니다',
  '필요하면 다시 고친 뒤 저장하세요', '개인 탭에서 볼 수 있습니다', '종료된 과제는 읽기 전용입니다.\'', '참여자만 고칩니다',
  //  2.5 근태 일간, 2.6 주간, 2.7 월간
  '이 창으로 돌아오면 과제 목록에 반영됩니다', '회사 사이트에서 직접 쓴 보고는 여기 없습니다', '이 날짜를 엽니다(읽기만)',
  '과제명은 캘린더 과제에서만 정해집니다', '이 달 앱으로', '날짜를 누르면 보고 화면을 열 수 있습니다', '를 끄면 내 과제가 모두 나옵니다',
  '이날 이 앱으로 보낸 보고가 없습니다', '이날 보고에 내용이 없습니다', '머리 줄만 들어갑니다', '가져오기로 채우세요', '(빨간 블록)',
  '회사 사이트에 붙여 넣으세요', '캘린더 과제로 나누지 못한 글입니다', '한 블록으로 합치거나 줄이세요',
  '일요일 시작 줄, 기간은 월~토', '제목은 기간 단추의 달력에서', '회의내용을 모두 비웁니다', '이 앱으로 쓴 주만 보입니다',
  '이 PC에 임시 저장한 주만 보입니다', '이번 주 일간 보고와 지난주 차주계획을 가져오는 중', '개를 가져왔습니다',
  '미리보기 글을 드래그해 복사한 뒤', '이 앱 근태 탭에서 쓴 주간보고를 읽습니다', '회사 인트라넷의 주간보고를 읽습니다',
  '주를 읽어 과제별로 모았습니다', '미식별 항목에 있습니다', "rptMSrcMsg('기간을 바르게 고르세요", '과제를 하나 이상 체크하세요',
  '다 읽은 뒤 저장하세요', '구독한 공식 과제가 없습니다',
  //  2.8 설정 창
  '창을 크게 펼치면 가장 잘 보입니다', '(기본·표준)', '칸을 키워 더 많이 표시', '회사 캘린더식이라', '실제로 제출</b>합니다',
  '새 버전은 서버에서 확인하고', '공유폴더(UNC/로컬) 경로도 가능합니다', '공식 과제는 사내 서버에서 옵니다', '서버 IP로 빌드해야 합니다',
  '계정으로 로그인합니다. 데스크톱 위젯에서만', '열 때마다 서버에서 새로 읽습니다', '다음부터는 자동으로 로그인됩니다',
  '불편한 점, 버그, 개선 아이디어를', '(비움, 확인 안 함)', '주간보고 로그인에 쓰는 <b>ID</b>', '원인 파악이 빠릅니다',
  //  2.9 관리
  '직원, 조직, 직급', '공식 과제 원본(DB)과 기준 정보', '모든 사용자가 쓰는 공용 목록', '(DB 마스터)', '발주처는 <b>이름만</b>',
  '(FK 전파)', '장소 칸에 추천으로 보입니다', '장소 칸에 보이는 순서를 바꿉니다', '바꿔야 하면 DBA 에게', '전체 명부의 순서입니다',
  '화면의 순서가 곧 서열입니다', '선택한 목록 안에서 이동합니다', '하위 조직이 있으면 숨길 수 없습니다', '재직자가 있는 직급은 숨길 수 없습니다',
  '안내를 확인한 뒤 왼쪽에서 다시 고르세요', '계약서상의 사업명', '일정·목록에 표시할', '내부 참고용 메모', '바꿀 수 있습니다.\'',
  '목록이 비어 있어도 사용자는', '이 앱이 계정을 만들지는 않습니다', '복구는 🗑 휴지통에서', '퇴사 처리한 구성원입니다',
  '지난 기록이 이름을 가리키므로', '되돌릴 수 없는 삭제는 이름을 입력해야', '연결된 뒤 아래', '공식 과제를 먼저 등록해 주세요',
  '서버에 연결되어야 공식 과제를 볼 수 있습니다', '띄어쓰기와 대소문자는 같은 이름으로', '관리자 인증이 필요합니다',
  //  2.10 기타
  '설명과 색상 ', '먼저 옮긴 값을 유지했습니다', '캘린더 목록에 추가되어 있습니다', '짧은 영상으로 보여 드립니다',
  '그 사람 일정을 볼 수 있습니다(읽기 전용)', '직접 만든 과제를 공식 과제에 이어 붙이면', '일정 정리/재연결 후',
  '서버의 최신 내용을 불러옵니다', '(변경은 저장되지 않습니다)', '필요한 내용은 따로 적어 두세요', '앱을 끄지 않아도 됩니다',
  '새 구조로 갱신되어', '새 버전 알림에서 다시 시도하거나', '다시 보낼 필요는 없습니다', '크기와 위치는 그대로 두고 다른 창 위에 띄웁니다 (',
  '트레이로 숨깁니다. 미리알림은', '다르면 여러 날 기간 일정입니다', '모든 칸이 있습니다', '데이터는 서버에 자동 저장됩니다',
  '헤더의 <b>보고서</b>에서',
];
function goneCheck(src) {
  const vis = visibleOf(src);
  const left = GONE.filter((w) => vis.includes(w));
  assert.deepStrictEqual(left, [], '점검 문서에서 지운 문구가 화면 자리에 남았다: ' + left.join(' | '));
}

// ── ② 일정 입력 창 설명 줄 ─────────────────────────────────────────────
function noHintLines(src) {
  const qa = markupOf(src, 'quickAdd');
  for (const id of ['qaRangeHint', 'qaTimeHint', 'qaRemHint']) assert.ok(!qa.includes(`id="${id}"`), `일정 입력 창에 설명 줄 #${id} 가 있다`);
  assert.ok(!/class="(qa-hint|rem-hint)[^"]*"(?! id="qaRecurHint")/.test(qa.replace(/<span class="qa-hint hidden" id="qaRecurHint"[^>]*><\/span>/, '')), '일정 입력 창에 반복 요약 말고 다른 안내 줄(.qa-hint, .rem-hint)이 있다');
  const pcf = markupOf(src, 'pcFormModal');
  assert.ok(!/class="(qa-hint|rem-hint)/.test(pcf), '과제 일정 창에 안내 줄이 있다');
  const code = visibleOf(src);
  assert.ok(!/function remHint\(|\$\('#qaTimeHint'\)|\$\('#qaRangeHint'\)|RemHint'\)/.test(code), '설명 줄을 쓰던 코드(remHint, #qaTimeHint, #qaRangeHint)가 남았다');
}

// ── ③ 종일 자리 ─────────────────────────────────────────────────────
function allDaySpot(src) {
  const qa = markupOf(src, 'quickAdd'), pcf = markupOf(src, 'pcFormModal');
  assert.ok(qa.includes('<div class="pcf-f"><span class="qa-end-lb"><label for="qaEnd">종료 시각</label><label class="qa-chk"><input type="checkbox" id="qaAllDay"> 종일</label></span><input type="text" id="qaEnd" data-time-field></div>'),
    '개인 일정: 종일이 종료 시각 이름표 줄 오른쪽 끝이 아니다');
  assert.ok(pcf.includes('<div class="pcf-f"><span class="qa-end-lb"><label for="pcfET">종료 시각</label><label class="qa-chk"><input type="checkbox" id="pcfAllDay"> 종일</label></span><input type="text" id="pcfET" data-time-field></div>'),
    '과제 일정: 종일이 종료 시각 이름표 줄 오른쪽 끝이 아니다');
  for (const [m, w] of [[qa, 'qaWhen'], [pcf, 'pcfWhen']]) {
    const after = m.slice(m.indexOf(`id="${w}">`)).split('\n')[1].trim();
    assert.ok(after.startsWith('<div class="qa-trow2"'), `#${w} 맨 위에 따로 한 줄(종일)이 남았다: ${after.slice(0, 80)}`);
  }
  //  이름표 줄 높이 = 글자 줄 높이(종일 라벨은 높이 0, 가운데 걸기). 다른 이름표 줄과 1px 도 어긋나지 않게
  assert.ok(/\n\.qa-end-lb\{display:flex;align-items:center;justify-content:space-between;/.test(src), '종료 시각 이름표 줄(.qa-end-lb)이 양끝 정렬 한 줄이 아니다');
  assert.ok(/\n\.modal \.pcf-f \.qa-end-lb \.qa-chk\{[^}]*height:0;overflow:visible;/.test(src), '종일 라벨이 이름표 줄 높이를 키울 수 있다(height:0 이 아니다)');
  assert.ok(!/\.qa-chk \+ \.qa-trow2/.test(src), '옛 종일 줄 간격 규칙(.qa-chk + .qa-trow2)이 남았다');
}

// ── ④ 과제 칸 순서 ───────────────────────────────────────────────────
function fieldOrder(src) {
  const ord = (m, ids, what) => {
    const at = ids.map((id) => m.indexOf(`id="${id}"`));
    for (let i = 0; i < at.length; i++) assert.ok(at[i] >= 0 && (i === 0 || at[i] > at[i - 1]), `${what} 칸 순서가 ${ids.join(', ')} 가 아니다(#${ids[i]})`);
  };
  ord(markupOf(src, 'quickAdd'), ['qaTitle', 'qaCat', 'qaDate', 'qaEndDate', 'qaWhen', 'qaStart', 'qaAllDay', 'qaEnd', 'qaRemBlock'], '개인 일정');
  ord(markupOf(src, 'pcFormModal'), ['pcfTitle', 'pcfPplBox', 'pcfProj', 'pcfStart', 'pcfEnd', 'pcfWhen', 'pcfST', 'pcfAllDay', 'pcfET'], '과제 일정');
}

// ── ⑤ 화살표 단추와 장식 이모지 ─────────────────────────────────────────
function noArrowsOrDeco(src) {
  const vis = visibleOf(src);
  for (const w of ['>← 근태 달력<', '>← 불러오기<', '>← 전체 가져오기<', "'조직도에서 다른 부서 ›'", "c.name + ' →'", '>⬇ Excel 추출<', "'⬇ Excel 추출'", '>⠿ 수행과제 캘린더<', 'id="fbWarnIc"'])
    assert.ok(!vis.includes(w), `화살표나 장식 글자가 남았다: ${w}`);
  assert.ok(!/<button[^>]*>\s*[←→]/.test(vis), '단추 글자가 화살표로 시작한다');
  assert.ok(!/it\('(top|up|down|bottom)', '[⤒↑↓⤓]'/.test(vis), '순서 메뉴에 화살표 아이콘이 남았다');
  const hub = markupOf(src, 'adminHub');
  for (const e of ['👥', '📁', '🗓', '👤', '🏷', '🏢', '🗑', '🏭', '🗂', '🔖', '🚪']) assert.ok(!hub.replace(/<!--[\s\S]*?-->/g, '').includes(e), `관리 화면에 장식 이모지 ${e} 가 남았다`);
  const groups = src.slice(src.indexOf('const AH_GROUPS'), src.indexOf('const AH_ALIAS'));
  assert.ok(!/\bic: '/.test(groups), '관리 묶음, 항목 정의에 장식 이모지(ic)가 남았다');
}

// ── ⑥ 동작은 그대로 ──────────────────────────────────────────────────
function behaviorKept(src) {
  assert.ok(/writeTimeIn\(t\.e, plusOneHM\(s\)\)/.test(extractFunction(src, 'qaAutoEnd')), '종료 자동 1시간(qaAutoEnd)이 사라졌다');
  assert.ok(/writeTimeIn\(t\.e, plusOneHM\(s\)\)/.test(extractFunction(src, 'qaEndChanged')), '종료가 시작보다 빠를 때 1시간 뒤로 맞추기가 사라졌다');
  assert.ok(markupOf(src, 'quickAdd').includes('data-remmode="def" title="확인할 때까지 60, 30, 10, 5분 전 재알림">놓침 방지</button>'), '재알림 순서가 [놓침 방지] 단추 title 에 없다');
  assert.ok(/qaLockHeight\(\);/.test(extractFunction(src, 'openQuickAdd')), '일정과 할 일 높이 묶기(qaLockHeight)가 사라졌다');
}

test('① 점검 문서에서 지운 대표 문구가 화면 자리(주석, 패치노트 밖)에 없다', () => goneCheck(app));
test('② 일정 입력 창에 칸 아래 설명 줄(#qaRangeHint, #qaTimeHint, #qaRemHint)과 그 코드가 없다', () => noHintLines(app));
test('③ 종일은 종료 시각 이름표 줄 오른쪽 끝(개인, 과제 일정), 줄 높이는 글자 줄 그대로', () => allDaySpot(app));
test('④ 과제 칸 순서: 개인 일정 제목, 과제, 날짜, 시각 / 과제 일정 제목, 참여자, 과제, 날짜, 시각', () => fieldOrder(app));
test('⑤ 화살표 단추 글자와 장식 이모지(관리, ⚠, ⬇, ⠿)가 없다', () => noArrowsOrDeco(app));
test('⑥ 동작은 그대로: 종료 자동 1시간, 재알림 순서는 단추 title, 창 높이 묶기', () => behaviorKept(app));

// ── (M) 변이 ──────────────────────────────────────────────────────────
test('변이①: 지운 문구 하나를 되살리면 ① 이 잡는다', () => {
  const bad = mutate(app, "atMsg('복사했습니다.');", "atMsg('복사했습니다. 회사 사이트에 붙여 넣으세요.');");
  assert.throws(() => goneCheck(bad), /회사 사이트에 붙여 넣으세요/);
});
test('변이②: #qaRangeHint 줄을 되살리면 ② 가 잡는다', () => {
  const bad = mutate(app, '        <label class="pcf-f"><span id="qaDateLb">시작일</span>', '        <div class="qa-hint pcf-full" id="qaRangeHint" aria-live="polite"></div>\n        <label class="pcf-f"><span id="qaDateLb">시작일</span>');
  assert.throws(() => noHintLines(bad), /#qaRangeHint/);
});
test('변이③: 종일을 묶음 맨 위 한 줄로 되돌리면 ③ 이 잡는다', () => {
  let bad = mutate(app, '<span class="qa-end-lb"><label for="qaEnd">종료 시각</label><label class="qa-chk"><input type="checkbox" id="qaAllDay"> 종일</label></span>', '<span class="qa-end-lb"><label for="qaEnd">종료 시각</label></span>');
  bad = mutate(bad, '<div class="pcf-full qa-tblock" id="qaWhen">\n', '<div class="pcf-full qa-tblock" id="qaWhen">\n          <label class="qa-chk"><input type="checkbox" id="qaAllDay"> 종일</label>\n');
  assert.throws(() => allDaySpot(bad), /개인 일정: 종일이/);
  const tall = mutate(app, 'gap:4px;height:0;overflow:visible;', 'gap:4px;overflow:visible;');
  assert.throws(() => allDaySpot(tall), /height:0/);
});
test('변이④: 과제 칸을 날짜 아래로 되돌리면 ④ 가 잡는다', () => {
  const projLb = '        <label class="pcf-f pcf-full">과제<select id="pcfProj"></select></label>\n';
  const endLb = '        <label class="pcf-f">종료일<input type="date" id="pcfEnd"></label>\n';
  const bad = mutate(mutate(app, projLb, ''), endLb, endLb + projLb);
  assert.throws(() => fieldOrder(bad), /과제 일정 칸 순서/);
  const qaCat = '        <label class="pcf-f pcf-full">과제<select id="qaCat"></select></label>\n';
  const qaEnd = '        <label class="pcf-f"><span id="qaEndLb">종료일</span><input type="date" id="qaEndDate"></label>\n';
  const bad2 = mutate(mutate(app, qaCat, ''), qaEnd, qaEnd + qaCat);
  assert.throws(() => fieldOrder(bad2), /개인 일정 칸 순서/);
});
test('변이⑤: 화살표 단추 글자나 관리 이모지를 되살리면 ⑤ 가 잡는다', () => {
  assert.throws(() => noArrowsOrDeco(mutate(app, 'disabled>전체 가져오기</button>', 'disabled>← 전체 가져오기</button>')), /화살표/);
  assert.throws(() => noArrowsOrDeco(mutate(app, 'data-ahitem="rooms" tabindex="-1">회의실', 'data-ahitem="rooms" tabindex="-1"><span class="ah-ic" aria-hidden="true">🚪</span>회의실')), /🚪/);
});
test('변이⑥: 재알림 순서 title 을 빼면 ⑥ 이 잡는다', () => {
  assert.throws(() => behaviorKept(mutate(app, ' data-remmode="def" title="확인할 때까지 60, 30, 10, 5분 전 재알림">', ' data-remmode="def">')), /놓침 방지/);
});
