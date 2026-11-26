// 얼려 둔 fromXML(옛 XML 을 앱 state 모양으로 읽던 함수). 앱에서는 XML 가져오기와 함께 2026-11-26 에 지웠다(docs/FEEDBACK-1126.md F4).
// tests/calendar-adapter.mjs 가 기준(expected)을 만들 때만 쓴다. 앱 페이지 전역(uid, nowIso, normRecur, normRemind, isLegacyGitEntry, ATTEND_STATUS_SET)에서 돌린다.
// 지운 직전(2026-11-26) 앱 본문 그대로다. 고치지 않는다. 계약 G 의 모양이 바뀌면 이 기준과 어댑터를 함께 본다.
function fromXML(text){
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if(doc.getElementsByTagName('parsererror').length) throw new Error('XML 파싱 오류: 올바른 XML 파일이 아닙니다.');
  const root = doc.documentElement;
  if(root.nodeName !== 'taskCalendar') throw new Error('taskCalendar 형식의 XML이 아닙니다.');
  const ver = root.getAttribute('version');
  if(ver && ver !== '1') console.warn(`알 수 없는 taskCalendar 버전(${ver}) — v1 규칙으로 해석을 시도합니다.`);
  const txt = (el, tag) => { const n = el.getElementsByTagName(tag)[0]; return n ? n.textContent : ''; };
  // 가져오기 입력 검증 — id는 안전 문자만(렌더 시 속성 주입 차단), 시간은 HH:mm, 날짜는 실재 날짜만
  const safeId = (raw, p) => /^[A-Za-z0-9_-]{1,80}$/.test(raw||'') ? raw : uid(p);
  const validTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t||'') ? t : '';
  const isRealDate = s => {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y,m,d] = s.split('-').map(Number);
    const dt = new Date(y, m-1, d);
    return dt.getFullYear()===y && dt.getMonth()===m-1 && dt.getDate()===d; // 2026-02-31 등 차단
  };

  //  옛 파일의 Git 흔적(과제의 저장소 경로와 버전관리 종류, 작성자, 커밋 본문 설정, 기록의 커밋 목록)은 읽지 않는다.
  //  커밋 기록(source 가 git 인 entry)은 일반 기록으로 바꾸지 않고 통째로 버린다(Git 기능 삭제, docs/GIT-SVN-REMOVAL.md).
  const categories = [...root.getElementsByTagName('category')].map(c => {
    const out = {
      id: safeId(c.getAttribute('id'), 'c'),
      name: txt(c,'name') || '(이름 없음)',
      color: /^#[0-9a-fA-F]{6}$/.test(c.getAttribute('color')||'') ? c.getAttribute('color') : '#5b6b7d',
      desc: txt(c,'description'),
      createdAt: c.getAttribute('createdAt') || nowIso(),
    };
    // 공식 과제(DB 유래) — source·dbGone만 왕복(name·color는 위 공통 경로). 하위호환: 옛 XML엔 source 속성이 없으므로 개인 과제로 로드(추가 키 없음).
    // ★ 옛 파일에 남아 있는 상세 메타 속성(customer/section/status/기간/사업명…)은 '읽지 않는다' — 그러면 그만이다(에러 없음).
    //   다음 저장 때 자연히 사라진다(마이그레이션 코드 불필요).
    if(c.getAttribute('source') === 'db'){
      out.source = 'db';
      out.dbGone = c.getAttribute('dbGone') === '1';
    }
    return out;
  });
  const entries = [...root.getElementsByTagName('entry')].filter(e => !isLegacyGitEntry({ source: e.getAttribute('source') })).map(e => {
    const allDay = e.getAttribute('allDay') === 'true';
    const date = e.getAttribute('date') || '';
    // 기간(endDate) + 반복(recur) + 예외(except)
    let endDate = '', recur = null, recurExcept = [];
    const ed = e.getAttribute('endDate') || '';
    if(isRealDate(ed) && ed > date) endDate = ed;
    const rEl = e.getElementsByTagName('recur')[0];
    if(rEl){
      const f = rEl.getAttribute('freq');
      if(f === 'weekly' || f === 'monthly'){
        recur = normRecur({freq:f, interval:rEl.getAttribute('interval')||'1',
          until:rEl.getAttribute('until')||'', count:rEl.getAttribute('count')||'0'});
        recurExcept = [...rEl.getElementsByTagName('except')].map(x => x.getAttribute('date')||'').filter(isRealDate);
      }
    }
    return {
      id: safeId(e.getAttribute('id'), 'e'),
      date,
      title: txt(e,'title') || '(제목 없음)',
      categoryId: e.getAttribute('categoryId') || null, // 빈 값, 미존재 참조는 가져오기 적용(importNormalizeCats)이 기타로 붙인다
      allDay,
      startTime: allDay ? '' : validTime(e.getAttribute('startTime')),
      endTime: allDay ? '' : validTime(e.getAttribute('endTime')),
      hours: validMin(e.getAttribute('hours')),   // 공수(분 정수|null). 속성 없으면 null → 구버전 XML 무손실
      location: (e.getAttribute('location') || '').slice(0,200),   // 장소(없으면 빈문자 → 구버전 XML 무손실)
      remind: normRemind(e.getAttribute('remind')),   // 알림(분 전|0=없음|null=기본 사다리). 속성 없으면 null → 구버전 XML 무손실
      memo: txt(e,'memo'),
      endDate, recur, recurExcept,
      createdAt: e.getAttribute('createdAt') || nowIso(),
      updatedAt: e.getAttribute('updatedAt') || nowIso(),
    };
  }).filter(e => isRealDate(e.date));

  // 멀티노트 — TODO 컬렉션 (id 안전문자만, 텍스트 빈 항목 제외)
  const todos = [...root.getElementsByTagName('todo')].map(t => {
    const done = t.getAttribute('done') === 'true';
    const due = t.getAttribute('due') || '';
    const ted = t.getAttribute('endDate') || '';
    const comp = t.getAttribute('completedAt') || '';
    const dueOk = isRealDate(due) ? due : '';
    const endOk = (isRealDate(ted) && dueOk && ted > dueOk) ? ted : '';
    const last = endOk || dueOk;
    const dayNotes = {};
    [...t.getElementsByTagName('dayNote')].forEach(n => {
      const d = n.getAttribute('date') || '';
      const v = String(n.textContent || '').trim();
      if(dueOk && last && isRealDate(d) && d >= dueOk && d <= last && v) dayNotes[d] = v;
    });
    return {
      id: safeId(t.getAttribute('id'), 't'),
      text: (txt(t,'text') || '').replace(/\s+/g, ' ').trim(),
      done,
      categoryId: t.getAttribute('categoryId') || null,  // 빈 값, 미존재 참조는 가져오기 적용(importNormalizeCats)이 기타로 붙인다
      due: dueOk,
      endDate: endOk,
      prio: t.getAttribute('prio') === 'high' ? 'high' : 'normal',
      completedAt: (done && comp) ? comp : '',
      note: txt(t,'note'),
      dayNotes,
      createdAt: t.getAttribute('createdAt') || nowIso(),
      updatedAt: t.getAttribute('updatedAt') || nowIso(),
    };
  }).filter(t => t.text);

  // <rooms> 는 읽지 않는다(2026-10-21 회의실 공용화, SPEC.md). 옛 XML 에 있어도 무시한다.

  // 옛 XML 의 <prefs>(보고서 서식, 글꼴)와 <taskHours>(작성 중 시간)는 읽지 않는다(구조 22. 옛 값은 옮기지 않는다).
  // 근태 <attendance><day date status overtime/></attendance> — 요소 부재 → 빈 맵.
  // status/overtime 은 접근자(getAttendance :3355)와 **동일 검증**이다 — 무효 코드는 미기록으로 떨어뜨린다.
  const attendance = {};
  const atEl = root.getElementsByTagName('attendance')[0];
  if(atEl){
    for(const dEl of [...atEl.getElementsByTagName('day')]){
      const date = dEl.getAttribute('date') || '';
      if(!isRealDate(date)) continue;
      const st = String(dEl.getAttribute('status'));
      //  ★ 무효·미지 코드 → 미기록(맵에 넣지 않는다). '1'(정근)로 흡수하면 옛 파일이나
      //    코드표가 바뀐 파일을 읽을 때 휴가·병가가 조용히 정근이 된다 — 되돌릴 근거도 안 남는다.
      if(!ATTEND_STATUS_SET.has(st)) continue;
      let ot = parseInt(dEl.getAttribute('overtime'), 10); if(!(ot >= 0 && ot <= 11)) ot = 0;
      attendance[date] = { status: st, overtime: ot };
    }
  }
  //  lsMigrated 속성은 **읽지 않는다**(2026-09-01). 자동이관이 사라져 이 값이 가리킬 것이 없다.
  //  옛 XML 에 그 속성이 남아 있어도 그냥 무시한다 — 지우려고 파일을 고쳐 쓰지 않는다.

  return {categories, entries, todos, attendance};
}
