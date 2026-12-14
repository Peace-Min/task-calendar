'use strict';
//  web/admin.js: 관리 창(web/admin.html)의 스크립트(docs/WEB-SPLIT.md 단계 B). core.js 다음에 읽는다. 메인 화면은 읽지 않는다.

//  refreshDbUi 의 관리 화면 몫. 공식 과제 화면이 열려 있으면 목록과 상세까지 다시 그리고, 새로고침 진행 표시를 결과로 바꾼다(같은 결과 규약)
function refreshDbUiAdmin(){
  try{
    const om = document.getElementById('officialModal');
    if(om && !om.classList.contains('hidden')) renderOfficial();
    const m = document.getElementById('offMsg');
    if(m && m.textContent){
      m.innerHTML = dbOnline ? (ICON.check + ' 연결됨 (' + dbCatalog.length + '건)')
                             : (ICON.alert + ' 서버에 연결되지 않아 목록을 불러오지 못했습니다');
      m.style.color = dbOnline ? 'var(--accent-2)' : 'var(--danger)';
    }
  }catch(_){}
}

/* ══ 구성원 편집(관리자 전용) — USER-ADMIN §5 ═══════════════════════════════
   ★★ 2026-09-10 사용자 결정: **「구성원 보기」와 「구성원 편집」은 완전히 독립이다.**
      보기(#membersModal)는 전원에게 같은 모습으로 열리고 **관리자에게도 편집 컨트롤이 없다.**
      편집은 별도 화면(#userAdminModal)이 진다 — 진입 버튼(#usUserAdmin)은 전원에게 보이지만(2026-09-18),
      관리자가 아니면 그 화면에 거절 한 줄뿐이다(__uaAdmin 은 호스트 회신이 정한다).
      예전에는 명부 안에 '관리자 편집 모드'가 있었다. 그러면 한 화면이 두 일을 하고,
      한쪽 상태(순서 편집 중·퇴사자 보기)가 다른 쪽 화면을 물들인다 — 그래서 갈랐다.
   ★ 그래서 상태·렌더러·전역을 **ua* 로 통째로 분리한다. mb* 와 한 글자도 섞지 않는다.**
     이름이 섞이는 순간 "이 값은 어느 화면 것인가"를 아무도 확신할 수 없게 된다.
   ★ 이 구역의 함수는 전부 __uaAdmin 이 참일 때만 컨트롤 DOM 을 만든다. 비관리자에게는
     '감춰진 버튼'조차 없다 — 화면이 권한을 정하는 모양을 만들지 않기 위해서다.
   ★ __uaAdmin 은 **호스트가 알려 준 값**이다(회신의 admin). 화면이 스스로 판정하지 않는다:
     권한을 캐시하지 않기로 했고(세션 4필드), 요청 시점 판정은 호스트가 한다(USER-LOGIN §3.3).
     이 값이 하는 일은 '컨트롤을 만들까'뿐이고, 저장 가부는 언제나 호스트 회신이 정한다.
   ★ 문자열은 전부 textContent 다(명부 규칙 ㉑과 같다 — 이름·소속은 DB 문자열이다).
   ★ 배선은 addEventListener 하나로 통일한다(onclick 금지 — 명부 행과 같은 관례).           */
let __uaAdmin = false;      // 이번 조회에서 호스트가 인정한 관리자 여부(회신에 admin:true 가 있었나)
let __uaMembers = [];       // 이번 조회의 구성원(전원 · 「퇴사자 보기」면 퇴사자까지)
let __uaUnits = [];         // 조직 목록 — 편집 폼의 소속 드롭다운 소스(DB 마스터)
let __uaTitles = [];        // 활성 직급 [{id, name}] — 편집 폼 드롭다운 소스(DB 마스터 · 값은 번호)
let __uaInactive = false;   // 「퇴사자 보기」 — 켜면 membersGet 을 includeInactive 로 다시 부른다
let __uaOrder = false;      // 「순서 편집」 모드 — 켜면 행마다 ▲▼ 가 생긴다
let __uaOrderBackup = null; // 순서 편집 시작 시점의 명부 스냅샷. 저장하지 않고 끄면 이걸로 되돌린다
let __uaBusy = false;       // 조회 재진입 가드 — 연타로 조회가 겹치면 늦게 온 회신이 먼저 온 것을 덮는다
let __uaSaving = false;     // 직원 쓰기 왕복 중(연타·중복 전송 차단)
let __ueId = 0;             // 편집 중인 대상 user_id(0 = 신규 등록)
//  ★ 요청 상관관계를 **전역으로 들고 다니지 않는다**(2026-09-14 · 손으로 만든 상관관계 걷어내기 1단계).
//    세 쓰기(saveUser·setUserActive·saveUserOrder)는 이제 hostRequest 왕복이다 — 회신은 그 요청을 보낸
//    **바로 그 클로저**로 돌아오므로 '이 회신이 어느 폼·어느 행의 것인가'를 자바스크립트의 스코프가 이미 안다.
//    그래서 요청 표(__uaReq: id·uid·cmd·tok·done)도, 폼 표(__ueTok·__ueTokSeq)도, 워치독 타이머도 사라졌다:
//      ㆍ늦은 회신이 **남의 폼을 닫는 일**이 구조적으로 불가능하다(Promise 는 자기 호출자에게만 한 번 풀린다).
//      ㆍ버려진 왕복(창을 닫았다·다른 폼을 열었다)의 회신은 닿을 곳이 없다 — 가려낼 표가 필요 없다.
//      ㆍ영영 안 오는 회신은 hostRequest 의 타임아웃(30초)이 실패 회신으로 바꿔 준다 — 워치독의 일이었다.
//        그 실패는 '거부'가 아니라 **'모른다'** 로 말한다(hostWriteMsg · 2026-09-14 W4).
let __uaPendingData = null; // 순서 편집 중에 도착한 **관계없는** 명부 푸시. 편집을 마칠 때 반영한다
//  ★ '직전에 그린 화면'(__uaShown)도 '잠금 동안 맡아 둔 버튼'(__uaKeepBtn)도 **없다**(2026-09-14 군더더기 걷기 2단계).
//    그 둘은 **다시 그릴 이유가 없는데도 다시 그리던** 두 자리(잠금 켜기·끄기 · ▲▼ 한 칸 이동)를 메우려고
//    자란 장치였다 — 목록을 통째로 새로 만들면 스크롤과 포커스가 날아가니, 그것을 되돌릴 표가 필요했다.
//    그 두 자리를 **그리지 않게** 고치고 나면(uaSyncControls · uaMove) 되돌릴 것이 남지 않는다.
//    지금 남은 재렌더는 **명부가 새로 앉았다 · 검색어가 바뀌었다 · 순서 편집을 켜고 껐다 · 관리자 여부가
//    뒤집혔다** 넷뿐이다. 그런데 그 넷이 다 같은 답을 갖지는 않는다(2026-09-14 적대 검토 W1):
//      ㆍ뒤의 셋은 **보이는 사람이 갈린다** — 맨 위가 옳다(R6-W1 이 검색에 대해 요구한 것이 그것이다).
//      ㆍ첫째(명부가 앉았다)는 **내 쓰기의 회신**이 오는 길이기도 하다(uaSend → uaSeatReply → uaApplyData).
//        89명 중 80번째를 고쳐 저장했는데 맨 위로 튀면, 관리자는 다음 사람을 찾아 다시 굴려야 한다.
//    그래서 '맨 위로'를 아는 것은 **렌더가 아니라 그 셋을 일으킨 호출부**다: 렌더는 보던 자리와 쥐고 있던
//    컨트롤을 **지역 변수로** 들었다 놓고(uaRender), 호출부가 uaListTop() 으로 맨 위를 고른다.
//    ㆍ그 지역 변수는 모듈 전역(__uaShown·__uaKeepBtn)의 부활이 아니다: 한 번의 렌더 안에서 나고 죽으므로
//      '어느 화면을 그렸었나'를 렌더와 렌더 사이에 보관하지 않는다 — 대조할 표가 없다는 성질은 그대로다.

// 목록을 맨 위로 — '보이는 사람이 갈렸다'를 **아는 쪽**이 부른다(검색·「퇴사자 보기」·순서 편집·관리자 뒤집힘).
function uaListTop(){ const l = document.getElementById('uaList'); if(l) l.scrollTop = 0; }

// 선택한 소속과 검색어로 명부를 거른다. 전체 명부의 상대 순서는 유지한다.
//   ★ 화면은 **다시 정렬하지 않는다** — 순서는 호스트가 정한다(§5.3). 여기 있는 것은 거르기뿐이다.
function uaVisible(){
  const q = document.getElementById('uaSearch');
  const k = q ? String(q.value || '').trim().toLowerCase() : '';
  const tree = document.getElementById('uaTree');
  const sel = tree ? String(tree.dataset.unit || '') : '';
  let rows = __uaMembers;
  if(sel === ':none') rows = rows.filter(m => !m.orgUnit);
  else if(sel){
    const names = new Set([sel]);
    // 상위 조직을 고르면 하위까지 포함한다. 방문한 이름은 다시 넣지 않는다.
    for(let size = -1; size !== names.size;){
      size = names.size;
      for(const u of __uaUnits) if(u && names.has(String(u.parent || ''))) names.add(String(u.name));
    }
    rows = rows.filter(m => names.has(String(m.orgUnit || '')));
  }
  if(!k) return rows;
  return rows.filter(m => [m.name, m.title, m.orgUnit, m.loginId]
    .some(v => String(v == null ? '' : v).toLowerCase().includes(k)));
}

function uaRenderTree(){
  const nav = document.getElementById('uaTree');
  if(!nav) return;
  const focused = nav.contains(document.activeElement) ? document.activeElement.dataset.unit : null;
  const top = nav.scrollTop;
  const selected = String(nav.dataset.unit || '');
  if(selected && selected !== ':none' && !__uaUnits.some(u => u && String(u.name) === selected)) nav.dataset.unit = '';
  nav.replaceChildren();
  if(!__uaAdmin) return;
  const add = (name, value, depth) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mb-node'; b.textContent = name;
    b.dataset.unit = value; b.style.paddingLeft = (6 + depth * 12) + 'px';
    const on = value === String(nav.dataset.unit || '');
    b.classList.toggle('sel', on); if(on) b.setAttribute('aria-current', 'true');
    b.disabled = __uaOrder || __uaSaving;
    b.addEventListener('click', () => {
      if(__uaOrder || __uaSaving) return;
      nav.dataset.unit = value;
      const q = document.getElementById('uaSearch'); if(q) q.value = '';
      uaApply(); uaListTop();
      for(const node of nav.querySelectorAll('button')) if(node.dataset.unit === value) node.focus();
    });
    nav.appendChild(b);
  };
  add('전체', '', 0);
  const units = __uaUnits.filter(u => u && u.name), names = new Set(units.map(u => String(u.name)));
  const kids = mbChildMap(units), seen = new Set();
  const walk = (list, depth) => {
    for(const u of list.slice().sort(mbCmp)){
      const name = String(u.name); if(seen.has(name)) continue;
      seen.add(name); add(name, name, depth); walk(kids.get(name) || [], depth + 1);
    }
  };
  walk(units.filter(u => !u.parent || !names.has(String(u.parent))), 0);
  // 잘못 연결된 조직도 전체 명부에서 사라지지 않게 남은 노드를 표시한다.
  walk(units.filter(u => !seen.has(String(u.name))), 0);
  add('소속 없음', ':none', 0);
  nav.scrollTop = top;
  if(focused != null) for(const b of nav.querySelectorAll('button')) if(b.dataset.unit === focused && !b.disabled) b.focus();
}
//  ★ 검색은 **보이는 사람을 통째로 갈아치운다** — 그래서 새 목록은 맨 위에서 연다(R6-W1). 그 사실을 아는
//    곳은 여기지 렌더가 아니다(렌더는 자기가 어떤 이유로 불렸는지 모른다 · 2026-09-14 W1).
function uaFilter(){ uaApply(); uaListTop(); }
// 0건 안내 문구 — 사유마다 관리자가 할 일이 다르다(명부의 mbEmptyText 와 같은 원리).
function uaEmptyText(){
  const q = document.getElementById('uaSearch');
  const k = q ? String(q.value || '').trim() : '';
  return k ? '검색 결과가 없습니다.' : '표시할 구성원이 없습니다.';
}

// 한 행의 조작 버튼 묶음. 순서 편집 중이면 ▲▼, 아니면 [편집] 하나.
//   ★ 두 벌을 동시에 내지 않는다: 좁은 폭(≈380px)에서 버튼 넷이 붙으면 이름이 밀려 되접힌다.
//   ★ 퇴사·복구는 여기 없다 — 편집 폼 하단으로 옮겼다(#userEdActive, 2026-09-10). 행마다 파괴적 버튼을
//     두면 오클릭 면적이 89개가 되고, 목록의 주 동작이 무엇인지 눈으로 읽히지 않는다.
function uaRowActions(m, rows){
  const box = document.createElement('div');
  box.className = 'mba-act';
  const uid = Number(m && m.userId != null ? m.userId : 0);
  const nm  = (m && m.name) ? String(m.name) : '';
  //  ★ data-uop / data-uid 는 **시험이 잡을 손잡이**다(tests/loop-ui-integrity.mjs).
  //    이름으로 셀렉터를 만들면 한글·특수문자 이스케이프가 끼어들고, 동명이인에서 갈린다.
  //  ★ 쓰기 왕복 중이면 여기서 **끄고 그린다**(2026-09-11). 잠금을 나중에 노드에 칠하면, 왕복 중에 도착한
  //    명부 푸시가 목록을 다시 만드는 순간 잠금이 증발한다 — 그 틈에 같은 쓰기가 두 번 나간다.
  const mk = (label, op, title, on) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn sm'; b.textContent = label;
    b.dataset.uop = op; b.dataset.uid = String(uid);
    b.disabled = __uaSaving;
    if(title) b.title = title;
    b.addEventListener('click', on);
    box.appendChild(b);
    return b;
  };
  if(__uaOrder){
    // ▲▼는 선택한 소속에서 보이는 목록의 양 끝에서 잠근다.
    const i = rows.indexOf(m);
    const up = mk('▲', 'up', '위로', () => uaMove(uid, -1));
    const dn = mk('▼', 'down', '아래로', () => uaMove(uid, +1));
    if(i <= 0) up.disabled = true;
    if(i < 0 || i >= rows.length - 1) dn.disabled = true;
    return box;
  }
  mk('편집', 'edit', nm + ' 정보 수정', () => userEdOpen(uid));
  return box;
}

// 행(.mba-line) 안의 컨트롤 하나를 **그 자리에서** 끄고 켠다 — 「구성원 편집」과 휴지통이 같은 골격이라
// 같은 함수를 쓴다(uaSeatReply 를 두 화면이 함께 쓰는 것과 같은 이유: 규칙이 두 벌이면 한쪽은 반드시 낡는다).
//   ★ 포커스를 쥔 버튼을 끄면 브라우저가 포커스를 **body 로 떨어뜨린다**(그 뒤 Tab 은 문서 처음부터 다시
//     시작한다). 그래서 끄기 **전에** 그 행으로 물러난다 — 행은 tabIndex=-1 로 그 자리를 받아 둔다.
//   ★ 돌아올 자리는 **그 행 노드에** 적어 둔다(__backBtn). 모듈 전역에 표를 두던 옛 판(__uaKeepBtn·__trKeepBtn)은
//     목록을 다시 만들고 나서 '어느 행이었나'를 열쇠로 대조해야 했는데, 이제 행도 버튼도 그대로 살아 있으므로
//     **노드 자신이 그 답**이다 — 대조할 것이 없다.
//   ★ 풀 때는 **물러나 있던 그 행에 포커스가 아직 그대로일 때만** 돌아온다. 잠금 중에 관리자가 다른 곳으로
//     옮겨 뒀다면 그 자리가 옳다(화면이 도로 뺏지 않는다).
function lockLineBtn(b, off){
  //  ★ 행의 이름은 화면마다 다르다 — 명부·휴지통은 .mba-line, 직급·소속은 .cust-row 다(2026-09-18).
  //    함수를 두 벌로 나누지 않는다: 규칙이 두 벌이면 한쪽은 반드시 낡는다(uaSeatReply 와 같은 이유).
  const ln = b.closest ? (b.closest('.mba-line') || b.closest('.cust-row')) : null;
  if(off && ln && document.activeElement === b){ try{ ln.focus(); }catch(_){} ln.__backBtn = b; }
  b.disabled = off;
  if(!off && ln && ln.__backBtn === b){
    if(document.activeElement === ln) try{ b.focus(); }catch(_){}
    ln.__backBtn = null;
  }
}

// 명부 쪽 컨트롤의 상태를 **그 자리에서** 다시 정한다 — 목록을 다시 그리지 않는다(2026-09-14).
//   ★ 규칙은 렌더(uaRowActions·uaAdminBar)와 **같은 한 벌**이다: 쓰기 왕복 중(__uaSaving)이면 전부 꺼지고,
//     순서 편집의 ▲▼ 는 끝(첫 행·마지막 행)에 닿았을 때도 꺼진다. 두 곳이 같은 값을 보므로 다투지 않는다 —
//     왕복 중에 명부 푸시가 목록을 통째로 다시 만들어도 잠금은 그대로 따라온다(렌더가 그렇게 그린다).
//     ㆍ그래서 잠금 하나 때문에 89행을 새로 만들 이유가 없다. 새로 만들면 스크롤·포커스가 날아가고,
//       그것을 되돌리는 장치가 또 필요해진다(실제로 그렇게 늘어났다) — 그리지 않으면 되돌릴 것도 없다.
//   ★ 끝에 닿은 화살표는 **자리**가 정한다(첫 행의 ▲ · 마지막 행의 ▼). 어느 행이 끝에 들고 났는지를 따로
//     셈하지 않고 자리 규칙을 그대로 다시 읽는다 — 셈을 따로 두면 그것이 렌더의 규칙과 갈릴 수 있다.
//   ★ [취소](uaOrderCancel)와 「퇴사자 보기」(uaInactive)는 여기 없다 — 렌더도 그 둘은 잠그지 않는다
//     (되돌리기·조회 조건은 진행 중인 쓰기와 겹치지 않는다). 집합이 갈리면 재렌더가 잠금을 뒤집는다.
function uaSyncControls(){
  const list = document.getElementById('uaList');
  if(list){
    const lines = list.querySelectorAll('.mba-line');
    const first = lines.length ? lines[0] : null;
    const last  = lines.length ? lines[lines.length - 1] : null;
    for(const b of list.querySelectorAll('[data-uop]')){
      const ln = b.closest ? b.closest('.mba-line') : null;
      const edge = (b.dataset.uop === 'up' && ln === first) || (b.dataset.uop === 'down' && ln === last);
      lockLineBtn(b, __uaSaving || edge);
    }
  }
  for(const id of ['uaNew', 'uaOrderEdit', 'uaOrderSave', 'uaTrash', 'uaOrgTitle']){
    const b = document.getElementById(id);
    if(b) b.disabled = __uaSaving;
  }
  const tree = document.getElementById('uaTree');
  if(tree) for(const b of tree.querySelectorAll('button')) b.disabled = __uaOrder || __uaSaving;
}

// 목록 렌더 — innerHTML 금지(이름·소속은 DB 문자열이다. 명부 규칙 ㉑과 같다).
//   ★ 관리자가 아니면 **행도 컨트롤도 만들지 않는다.** 안내 한 줄이 전부다:
//     관리자에서 내려간 사람이 이 창을 열면 왜 아무것도 없는지 말해 줘야 한다(빈 화면은 고장처럼 보인다).
//   ★ 여기 행은 눌리지 않는다(평범한 div). 남의 일정 열람은 「구성원 보기」의 일이다 — 이 화면은 고치는 화면이다.
//   ★ 이 렌더가 도는 것은 **목록의 내용이 실제로 달라졌을 때뿐**이다(2026-09-14 군더더기 걷기 2단계):
//     명부가 새로 앉았다 · 검색어가 바뀌었다 · 순서 편집을 켜고 껐다 · 관리자 여부가 뒤집혔다.
//   ★ 그중 **'맨 위에서 시작할 이유'를 아는 것은 호출부다**(2026-09-14 적대 검토 W1). 이 렌더는 '무엇이
//     달라져서 불렸는지'를 모른다 — 검색어가 바뀐 것도, **내 저장의 회신이 확정 명부를 앉힌 것도** 여기서는
//     똑같이 생겼다. 그래서 렌더는 **보던 자리와 쥐고 있던 컨트롤을 지역 변수로 들었다 놓고**, 맨 위로
//     보낼지는 그것을 아는 쪽이 정한다(uaFilter · 「퇴사자 보기」 · uaOrderToggle · uaApplyData → uaListTop).
//     ㆍ안 그러면 89명 중 80번째를 고쳐 저장할 때마다 목록이 맨 위로 튀고 포커스가 body 로 떨어진다
//       (uaSend → uaSeatReply → uaApplyData → uaApply → uaRender 가 그 길이다).
//     ㆍ지역 변수라 렌더와 렌더 **사이에는 아무것도 남지 않는다** — 옛 __uaShown·__uaKeepBtn 처럼
//       '직전 화면'을 보관했다가 열쇠로 대조하는 장치가 아니다(대조할 표가 없다는 성질은 그대로다).
//   ★ 예전에는 잠금 켜기·끄기와 ▲▼ 한 칸 이동도 이 렌더를 돌렸다. 지금 그 둘은 목록을 다시 만들지 않는다
//     (uaSyncControls · uaMove) — 이 되돌리기는 **남은 재렌더(내용이 갈리는 자리)** 를 위한 것이다.
function uaRender(rows){
  const list = document.getElementById('uaList'); if(!list) return;
  //  ★ 되돌릴 것 둘을 **먼저** 적어 둔다: 보던 자리(scrollTop)와 지금 쥐고 있는 컨트롤의 신원(data-uop·data-uid).
  //    노드가 아니라 **신원**인 이유는 이 목록이 통째로 새로 만들어지기 때문이다 — 옛 노드는 버려진다.
  //    목록 밖(편집 폼·탭 등)에 있는 포커스는 여기서 잡지 않는다: 남의 포커스를 뺏어 오면 안 된다.
  const keepTop = list.scrollTop;
  const act = document.activeElement;
  const keepUop = (act && act.dataset && list.contains(act)) ? String(act.dataset.uop || '') : '';
  const keepUid = keepUop ? String(act.dataset.uid || '') : '';
  while(list.firstChild) list.removeChild(list.firstChild);
  const empty = document.getElementById('uaEmpty');
  if(!__uaAdmin){
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    d.textContent = '관리자만 사용할 수 있습니다.';
    list.appendChild(d);
    if(empty) empty.classList.add('hidden');
    return;
  }
  const arr = Array.isArray(rows) ? rows : [];
  for(const m of arr){
    const row = document.createElement('div');
    row.className = 'mb-row';
    const head = document.createElement('div');
    const nm = document.createElement('b'); nm.textContent = (m && m.name) ? String(m.name) : '-';
    head.appendChild(nm);
    const ti = (m && m.title) ? String(m.title) : '';
    if(ti){ const t = document.createElement('span'); t.className = 'git-opt'; t.textContent = ' ' + ti; head.appendChild(t); }
    //  꼬리표는 별도 요소다 — 맨 텍스트로 섞으면 이름과 한 덩어리가 돼 색·굵기를 나눌 수 없다.
    //  ★ 알약(.badge)으로 낸다: 행에서 [퇴사] 버튼이 빠진 지금, 퇴사 여부는 **상태 표시**가 혼자 져야 한다.
    //    ' · 퇴사' 글자는 직급 꼬리표와 같은 모양이라 훑을 때 눈에 걸리지 않았다.
    if(m && m.isActive === false){ const s = document.createElement('span'); s.className = 'badge badge-git'; s.textContent = '퇴사'; head.appendChild(s); }
    row.appendChild(head);
    const org = document.createElement('div'); org.className = 'set-hint'; org.style.margin = '0';
    const parts = [];
    if(m && m.orgUnit) parts.push(String(m.orgUnit));
    if(m && m.loginId) parts.push(String(m.loginId));
    org.textContent = parts.join(', ');
    row.appendChild(org);
    //  행과 버튼은 **형제**다(마크업 유효성 + 클릭 겹침 방지 — 명부와 같은 관례).
    const line = document.createElement('div');
    line.className = (m && m.isActive === false) ? 'mba-line is-off' : 'mba-line';
    //  ★ 행에도 열쇠를 단다(data-uid) — 잠금 동안 포커스가 물러난 곳이 **어느 행**인지는 다음 렌더가
    //    이 값으로 대조한다(data-uop 은 달지 않는다: 버튼을 찾는 셀렉터에 행이 끼어든다).
    line.dataset.uid = String(Number(m && m.userId != null ? m.userId : 0));
    //  ★ 행 자체를 **포커스 받을 수 있게** 둔다: 잠금이 걸린 렌더는 행 버튼을 전부 끈 채로 그리므로
    //    되돌릴 곳이 없어 포커스가 body 로 떨어진다(그러면 Tab 이 문서 처음부터 다시 시작한다).
    line.tabIndex = -1;   // 탭 순서에는 끼지 않는다(trRender 의 행과 같은 규칙)
    line.appendChild(row);
    line.appendChild(uaRowActions(m, arr));
    list.appendChild(line);
  }
  if(empty){ empty.textContent = uaEmptyText(); empty.classList.toggle('hidden', arr.length > 0); }
  //  ★ **보던 자리로 돌아온다.** 새 목록이 더 짧으면 브라우저가 알아서 접는다(그 자리가 없으니까) —
  //    '맨 위'가 옳은 경우는 그것을 아는 호출부가 uaListTop() 으로 말한다(위 머리말 · W1).
  list.scrollTop = keepTop;
  //  ★ 쥐고 있던 컨트롤이 **그 자리에 그대로 있으면** 포커스도 돌려준다. 없어졌거나(그 사람이 명부에서
  //    빠졌다) 꺼져 있으면(왕복 중이다) 돌려주지 않는다 — 없는 자리를 억지로 만들지 않는다.
  //    셀렉터를 짓지 않고 훑는 이유는 uaMove 와 같다: 값으로 셀렉터를 지으면 이스케이프가 낀다.
  if(keepUop){
    for(const b of list.querySelectorAll('[data-uop]')){
      if(b.dataset.uop !== keepUop || String(b.dataset.uid || '') !== keepUid) continue;
      if(!b.disabled) try{ b.focus(); }catch(_){}
      break;
    }
  }
}

// 관리자 컨트롤 — 상단 막대(#uaAdmin)는 「순서 편집」 · 「휴지통」 · 「직급·소속 관리」 · 「퇴사자 보기」, 하단(#uaFoot)은 「＋ 직원 등록」.
//   ★ 등록이 아래인 이유: 이 화면의 주 동작이라 [닫기] 옆 primary 자리가 맞고, 상단 막대에 두었을 때
//     관리자가 실제로 찾지 못했다(2026-09-10 사용자 지적).
//   ★ 순서 편집 중에 등록·퇴사자 토글을 함께 두면, 그 조작이 명부를 다시 읽어 와 **편집 중인 순서를 날린다.**
//     그래서 모드가 바뀌면 두 자리 모두 통째로 바뀐다(같은 자리에 다른 도구 / 아예 빈 자리).
function uaAdminBar(){
  const box = document.getElementById('uaAdmin'); if(!box) return;
  const foot = document.getElementById('uaFoot');
  //  ★ 이 막대는 명부가 앉을 때마다 **통째로** 다시 만들어진다(uaApplyData → uaAdminBar) — 그래서
  //    쥐고 있던 컨트롤의 신원을 적어 두고, 다시 만든 뒤 돌려준다(2026-09-18 · uaRender 와 같은 규율).
  //    신원이 **id** 인 이유: 막대의 컨트롤은 전부 id 를 갖는다(행 버튼의 data-uop 과 같은 손).
  //    ㆍ안 되돌리면 직급·소속 창을 닫거나(otAfterClose → uaReload) 「퇴사자 보기」를 누르는 것만으로
  //      포커스가 body 로 떨어진다 — 그 뒤 Tab 은 문서 처음부터 다시 시작한다.
  //    ㆍ꺼진 컨트롤에는 돌려주지 않는다(왕복 중이다) — uaRender 가 쥔 버튼을 대하는 규칙과 같다.
  const act = document.activeElement;
  const keepId = (act && act.id && (box.contains(act) || (foot && foot.contains(act)))) ? String(act.id) : '';
  const backFocus = () => {
    if(!keepId) return;
    const el = document.getElementById(keepId);
    if(el && !el.disabled) try{ el.focus(); }catch(_){}
  };
  while(box.firstChild) box.removeChild(box.firstChild);
  if(foot) while(foot.firstChild) foot.removeChild(foot.firstChild);   // ★ 매번 비운다 — 모드 전환마다 다시 그린다
  box.className = __uaAdmin ? 'mba-bar' : '';
  if(!__uaAdmin) return;   // ★ 비관리자 — 여기서 끝. DOM 에 컨트롤이 하나도 없다(위도 아래도).
  //  id 를 붙이는 이유는 행 버튼의 data-uop 과 같다 — 시험이 이름 대신 손잡이로 잡는다.
  const mk = (label, id, cls, on) => {
    const b = document.createElement('button');
    b.type = 'button'; b.id = id; b.className = cls; b.textContent = label;
    b.addEventListener('click', on);
    box.appendChild(b);
    return b;
  };
  if(__uaOrder){
    //  ★ 순서 편집 중에 도착한 **내 순서 저장이 아닌** 명부(휴지통 복구·삭제 회신의 roster)는 미뤄 둔다(uaSeatReply).
    //    미뤄 둔 사실을 말하지 않으면 관리자는 자기 화면이 낡은 줄 모른 채 순서를 정한다.
    if(__uaPendingData){
      const ph = document.createElement('span');
      ph.className = 'mba-hint'; ph.id = 'uaPendHint';
      ph.textContent = '명부가 갱신되었습니다. 순서 편집을 마치면 반영됩니다.';
      box.appendChild(ph);
    }
    const sp = document.createElement('span'); sp.className = 'mba-sp'; box.appendChild(sp);
    //  ★ [취소]는 잠그지 않는다 — 되돌리기는 화면 안의 일이라 호스트 왕복과 겹치지 않는다.
    mk('취소', 'uaOrderCancel', 'btn sm', () => uaOrderToggle(false));
    //  ★ 쓰기 왕복 중이면 끈 채로 그린다(uaRowActions 와 같은 규칙) — 나중에 칠하면 재렌더가 지운다.
    mk('순서 저장', 'uaOrderSave', 'btn sm primary', uaOrderSave).disabled = __uaSaving;
    backFocus();   // 순서 편집 막대도 같은 자리를 되돌린다([취소]·[순서 저장]도 id 를 갖는다)
    return;   // ★ 순서 편집 중에는 #uaFoot 도 빈 채로 둔다(등록이 명부를 다시 읽어 편집 중인 순서를 날린다)
  }
  //  하단 주 동작 — 관리자이고 순서 편집이 아닐 때만 생긴다.
  if(foot){
    const nb = document.createElement('button');
    nb.type = 'button'; nb.id = 'uaNew'; nb.className = 'btn primary'; nb.textContent = '＋ 직원 등록';
    nb.disabled = __uaSaving;
    nb.addEventListener('click', () => userEdOpen(0));
    foot.appendChild(nb);
  }
  mk('순서 편집', 'uaOrderEdit', 'btn sm', () => uaOrderToggle(true)).disabled = __uaSaving;
  //  사람 휴지통 — 퇴사자의 복구·영구 삭제(기록 0건만) · 숨긴 소속·직급의 복구는 이 문으로 간다(2026-09-18 · ADMIN-HUB-3 M3).
  //    이름은 「휴지통」(M5 — 「퇴사자 휴지통」이 아니다: 안에 소속·직급도 있다. 동작 이름 「퇴사 처리」·「퇴사자 보기」는 그대로).
  //    관리자이고 순서 편집이 아닐 때만 생긴다(위 조기 return 이 비관리자를 거른다 — 숨김이 아니라 부재).
  //    화살표로 감싼다: 이 함수를 떼어 그려 보는 시험 하네스가 openTrash 를 모른다.
  mk('휴지통', 'uaTrash', 'btn sm', () => openTrash('user')).disabled = __uaSaving;
  //  직급·소속 관리 — 소속·직급 마스터는 **별도 관리창**에서 고친다(2026-09-18 사용자 결정 · ORG-TITLE-ADMIN §2).
  //    직원 폼은 그 값을 고르기만 한다: 조직 개편을 직원 한 명씩 열어 소속을 바꾸는 일로 만들지 않는다.
  mk('직급·소속 관리', 'uaOrgTitle', 'btn sm', () => openOrgTitle()).disabled = __uaSaving;
  const sp = document.createElement('span'); sp.className = 'mba-sp'; box.appendChild(sp);
  //  「퇴사자 보기」는 조회 조건이라 호스트 왕복이 필요하다(퇴사자는 애초에 회신에 없다).
  const lb = document.createElement('label');
  lb.className = 'check';
  const cb = document.createElement('input');
  cb.type = 'checkbox'; cb.id = 'uaInactive'; cb.checked = __uaInactive;
  //  ★ 조회가 **시작조차 못 하면**(다른 조회가 도는 중) 체크만 켜지고 목록은 그대로다 — 화면이 거짓말을 한다.
  //    그래서 uaReload 는 시작 여부를 돌려주고, 시작 못 했으면 체크를 되돌리고 이유를 말한다(2026-09-10).
  //  ★ 되돌리는 것은 **'busy' 일 때뿐**이다(2026-09-11). 예전에는 '호스트가 아니다'도 같은 false 였어서,
  //    브라우저로 열면 '불러오는 중입니다' 라는 **틀린 이유**가 떴다(이 화면은 이미 '위젯에서만'이라고 말해 뒀다).
  //  ★ 조회가 **실제로 시작했을 때만** 맨 위로 보낸다(2026-09-14 W1). 「퇴사자 보기」는 보이는 사람이
  //    통째로 갈리는 조회 조건이라 새 목록은 맨 위에서 열려야 한다(검색과 같은 규칙) — 시작도 못 했으면
  //    화면은 그대로이므로 자리를 건드릴 이유가 없다.
  cb.addEventListener('change', () => {
    const prev = __uaInactive;
    __uaInactive = !!cb.checked;
    const r = uaReload();
    if(r === true) uaListTop();
    if(r !== 'busy') return;
    __uaInactive = prev; cb.checked = prev;
    toast('불러오는 중입니다. 잠시 후 다시 시도하세요', 'warn');
  });
  lb.appendChild(cb);
  lb.appendChild(document.createTextNode(' 퇴사자 보기'));
  box.appendChild(lb);
  backFocus();   // ★ 막대를 다 만든 뒤 — 쥐고 있던 컨트롤(#uaOrgTitle·#uaInactive 등)로 포커스를 되돌린다
}

// 머리줄 + 목록을 함께 갱신한다(인원 수가 목록과 어긋나면 안 된다).
//   ★ 검색 중에는 '구성원 n명' 이 **걸러진 수**라서 명부가 줄어든 것처럼 읽힌다(2026-09-10).
//     검색어가 있으면 두 수를 함께 낸다 — 관리자가 보는 것이 전부가 아님을 그 줄이 말해야 한다.
function uaApply(){
  if(document.getElementById('uaTree')) uaRenderTree();
  const rows = uaVisible();
  uaRender(rows);
  const sc = document.getElementById('uaScope'); if(!sc) return;
  if(!__uaAdmin){ sc.textContent = '관리자만 사용할 수 있습니다.'; return; }
  const q = document.getElementById('uaSearch');
  const k = q ? String(q.value || '').trim() : '';
  sc.textContent = (k ? ('검색 결과 ' + rows.length + '명, 전체 ' + __uaMembers.length + '명')
                      : ('구성원 ' + rows.length + '명'))
                 + (__uaInactive ? ', 퇴사자 포함' : '');
  const tree = document.getElementById('uaTree');
  const sel = tree ? String(tree.dataset.unit || '') : '';
  if(sel) sc.textContent = (sel === ':none' ? '소속 없음' : sel + ' (하위 포함)') + ', ' + sc.textContent;
}

// 순서 편집 켜기/끄기.
//   ★ 켤 때 검색어를 **비우고 검색칸을 잠근다.** 걸러진 목록에서 ▲▼ 를 누르면 '보이지 않는 사람 위로'
//     올라가는 셈이라 관리자가 결과를 예측할 수 없다. 선택한 소속의 검색을 풀고 순서를 만진다.
//   ★ 끌 때는 저장하지 않은 이동을 **되돌린다**(스냅샷). 모달을 닫는 경우도 안전하다 —
//     다음에 열면 openUserAdmin 이 호스트에서 다시 읽어 오기 때문이다.
function uaOrderToggle(on){
  if(!__uaAdmin) return;
  if(on){
    __uaOrderBackup = __uaMembers.slice();
    __uaOrder = true;
    const q = document.getElementById('uaSearch');
    if(q){ q.value = ''; q.disabled = true; }
  }else{
    //  ★ 편집 중에 미뤄 둔 갱신(__uaPendingData)이 있으면 **그것이 이긴다.** 스냅샷(편집을 켠 시점의 옛 명부)
    //    으로 되돌리면 그 사이에 실제로 일어난 변경(신규 등록·퇴사·삭제)이 화면에서 사라진다.
    if(__uaPendingData){ uaOrderReset(); uaFlushPending(); uaListTop(); return; }
    if(__uaOrderBackup) __uaMembers = __uaOrderBackup;   // 저장하지 않은 이동을 되돌린다
    uaOrderReset();
  }
  uaAdminBar();
  uaApply();
  //  ★ 모드가 바뀌면 **보이는 사람이 갈린다**(켤 때 검색어를 비운다 · 끌 때 스냅샷이나 미뤄 둔 명부로
  //    되돌아간다) — 그래서 맨 위다. 렌더는 그 사실을 모르므로 여기서 말한다(2026-09-14 W1).
  uaListTop();
}
// 미뤄 둔 명부 푸시를 그때 반영한다.
//   ★ 전제: 부르는 쪽이 __uaPendingData 가 있음을 이미 확인했다(uaOrderToggle). 여기서 다시 보지 않는다 —
//     '없으면 그냥 다시 그린다' 라는 두 번째 길을 두면, 그 길이 실제로 도는지 아무도 확인하지 못한다.
function uaFlushPending(){
  const d = __uaPendingData; __uaPendingData = null;
  uaApplyData(d);   // uaApplyData 가 막대·목록을 함께 다시 그린다
}
// 순서 편집 상태만 푼다(명부는 건드리지 않는다). 새 명부가 도착했을 때처럼 '되돌릴 것이 없는' 경우용.
//   ★ 한 곳에 모아 둔다 — 검색칸 잠금 해제를 한 군데라도 빠뜨리면 관리자가 검색을 영영 못 하게 된다.
function uaOrderReset(){
  __uaOrder = false;
  __uaOrderBackup = null;
  const q = document.getElementById('uaSearch');
  if(q) q.disabled = false;
}

// 한 칸 이동 — 화면에 즉시 반영하고, 저장은 「순서 저장」이 한다(§5.1).
//   ★ 목록을 **다시 그리지 않는다**(2026-09-14 군더더기 걷기 2단계). 옛 판은 uaApply() 로 89행을 통째로
//     새로 만든 다음, 맨 위로 튄 스크롤을 도로 앉히고 사라진 버튼을 손잡이로 다시 찾아 포커스를 옮겼다
//     (uaFocusMoved) — 그 셋은 전부 **첫째(재렌더)를 메우려던 장치**다. 첫째를 그만두면 나머지가 사라진다.
//     한 칸 이동은 자리 바꿈이지 내용 변경이 아니므로, 노드를 옮기는 것이 곧 그 조작이다.
//   ★ 옮기는 것은 **이웃 행**이다(누른 행이 아니라). 이웃한 두 행을 맞바꾸는 일이라 어느 쪽을 옮겨도
//     결과는 같은데, 누른 행을 옮기면 그 안의 화살표가 DOM 에서 잠시 떨어져 나가 브라우저가 포커스를
//     body 로 떨어뜨린다(insertBefore 는 '떼었다 붙이기'다). 이웃을 옮기면 누른 버튼은 제자리 그대로다.
//   ★ 남는 일은 **끝에 닿은 화살표**뿐이다(첫 행의 ▲ · 마지막 행의 ▼) — uaSyncControls 가 자리 규칙을
//     그대로 다시 읽어 정한다(렌더와 같은 한 벌이다).
function uaMove(userId, delta){
  if(!__uaOrder || __uaSaving || (delta !== -1 && delta !== 1)) return;
  const rows = uaVisible();
  const at = rows.findIndex(m => m && Number(m.userId) === Number(userId));
  const next = at + delta;
  if(at < 0 || next < 0 || next >= rows.length) return;
  const i = __uaMembers.indexOf(rows[at]), j = __uaMembers.indexOf(rows[next]);
  const list = document.getElementById('uaList'); if(!list) return;
  const rowOf = uid => {
    for(const ln of list.querySelectorAll('.mba-line')){
      if(ln.dataset && String(ln.dataset.uid || '') === String(uid)) return ln;
    }
    return null;
  };
  const mate = __uaMembers[j];
  const mine = rowOf(userId);
  const near = rowOf(Number(mate && mate.userId != null ? mate.userId : 0));
  //  ★ 두 행을 **먼저** 찾고 나서 명부를 바꾼다 — 화면에 그 행이 없으면(있을 수 없지만) 아무것도 하지
  //    않는다. 순서를 뒤집으면 명부만 바뀌고 화면은 그대로인 어긋난 상태가 남는다.
  if(!mine || !near || mine.parentNode !== list || near.parentNode !== list) return;
  const t = __uaMembers[i]; __uaMembers[i] = __uaMembers[j]; __uaMembers[j] = t;
  const af = document.activeElement;
  if(delta < 0) list.insertBefore(near, mine.nextSibling);   // 위로 — 이웃을 내 뒤로 보낸다
  else list.insertBefore(near, mine);                        // 아래로 — 이웃을 내 앞으로 보낸다
  uaSyncControls();
  //  ★ 끝에 닿아 **방금 누른 화살표가 꺼졌다**면 포커스는 그 행으로 물러나 있다(lockLineBtn). 그때는
  //    같은 행의 **반대쪽 화살표**를 잡는다 — 그래야 연달아 누르던 손이 끊기지 않는다.
  if(af && af.disabled && mine.contains(af)){
    const up = mine.querySelector('[data-uop="up"]'), dn = mine.querySelector('[data-uop="down"]');
    const back = (up && !up.disabled) ? up : (dn && !dn.disabled) ? dn : null;
    if(back) try{ back.focus(); }catch(_){}
  }
  //  ★ 한 칸 밀려난 행이 화면 밖으로 나가지만 않게 끌어온다(block:'nearest' — 온전히 보이면 아무 일도
  //    하지 않는다). '스크롤을 되돌리는' 것이 아니다: 목록을 다시 만들지 않았으니 되돌릴 자리가 없다.
  try{ mine.scrollIntoView({ block: 'nearest' }); }catch(_){}
}

// 순서 저장 — 화면에 보이는 순서 그대로 user_id 배열을 보낸다. 10·20·30… 재작성은 호스트가 한다(§2).
//   ★ 순번 숫자는 화면 어디에도 표시하지 않는다. 관리자는 순서만 정하고 숫자는 앱의 사정이다.
//   ★ 회신은 **이 함수가 직접 받는다**(2026-09-14). 예전에는 공용 회신함(__userSaved)이 '이 회신이 순서
//     저장의 것인가'를 요청 표에서 되읽어 판단했다 — 그 표가 없으면 성립하지 않는 판단이었다. 지금은
//     보낸 자리에서 그대로 받으므로 되읽을 것이 없다.
async function uaOrderSave(){
  const ids = __uaMembers.map(m => Number(m && m.userId)).filter(n => n > 0);
  if(!ids.length){ toast('저장할 명부가 없습니다', 'warn'); return; }
  const r = await uaSend({ cmd: 'saveUserOrder', userIds: ids });
  if(!r) return;   // 보내지 못했다(위젯이 아니거나 이미 다른 쓰기가 도는 중) — 화면은 그대로다
  //  ★ 「낡은 명부」 거부(ProjectDb.StaleRosterMsg)도 **편집 모드를 끝낸다**. 그 거부는 "네 화면이 낡았다"는
  //    뜻이라 호스트가 거부와 함께 갱신 명부를 실어 보낸다 — 편집 모드를 그대로 두면 그 명부가 미뤄지고
  //    (관계없는 갱신으로 오해받는다) 관리자는 같은 낡은 명부로 같은 거부만 되풀이한다.
  //    ㆍ문구는 호스트의 상수와 **글자 그대로** 같아야 한다 — 시험이 둘을 맞댄다.
  const staleRoster = (!r.ok && r.msg === '명부가 바뀌었습니다. 새로고침한 뒤 다시 저장하세요.');
  if(r.ok || staleRoster) uaOrderReset();
  //  ★ 미뤄 둔 갱신(__uaPendingData)은 **확정 명부가 실제로 앉았을 때만** 사라진다 — 그 비우기는 앉히는
  //    자리(uaSeatRoster)가 한다. 여기에 `if(r.ok) __uaPendingData = null;` 을 따로 두던 판을 지웠다
  //    (2026-09-14 적대 검토 W3):
  //      ㆍ명부가 실려 왔으면 그 한 줄은 **이미 끝난 일을 한 번 더** 하는 것이었다(uaSeatRoster 가 비웠다).
  //      ㆍ안 실려 왔으면(호스트가 명부를 다시 읽지 못했다 · roster = "") 그 한 줄은 **남의 갱신을
  //        대체품 없이 버렸다** — 다른 관리자의 신규 등록·퇴사가 새로고침 전까지 화면에서 사라진다.
  //    R4-W1 이 막으려던 것은 '내 저장 **전**의 명부가 앉아 방금 저장한 순서를 되돌리는 것'인데, 그 위험은
  //    **앉힐 때** 생긴다 — 여기서 앉히지 않으므로(아래 staleRoster 갈래만 앉힌다) 미뤄 둔 채로는 무해하다.
  //    ㆍ미뤄 둔 명부보다 **새로운 것이 나중에 오면** 그때 앉으면서 이 자리를 비운다(uaSeatRoster).
  //      그러지 않으면 다음에 순서 편집을 켰다 끌 때 반영된다(uaOrderToggle → uaFlushPending).
  //  ★ 회신의 확정 명부는 **uaSend 안에서 이미 앉았다**(uaSeatReply · 2026-09-14 좌석 일원화) — 앉히는
  //    자리를 여기에도 두면 그 둘 중 하나는 반드시 낡는다.
  //  ★ 거부 쪽에서는 회신이 명부를 안 실어 왔을 때만 미뤄 둔 것을 앉힌다. 그 판정을 따로 받아 둘 필요가
  //    없다: 명부가 실려 왔으면 앉으면서 미뤄 둔 자리를 비웠으므로(uaSeatRoster) 여기 조건이 이미 거짓이다.
  if(staleRoster && __uaPendingData) uaFlushPending();
  //  ★ 편집 모드를 끝냈으면 **여기서 한 번** 최종형을 그린다. 안 그리면 ▲▼·[취소]·[순서 저장]이
  //    __uaOrder=false 인 화면에 그대로 남는다(눌러도 아무 일이 없다 · R4-W3).
  //    ㆍ예전에는 '누가 이미 그렸나'(painted)를 회신에서 받아 되짚고 안 그린 갈래에서만 그렸다. 그 셈이
  //      한 갈래라도 틀리면 아무도 안 그리거나 두 번 그렸고, 그 셈을 맞추려고 회신에 판정 필드를 실었다.
  //      한 번 더 그리는 쪽이 싸다 — 그리고 무엇보다 되짚을 것이 없다.
  if(r.ok || staleRoster){ uaAdminBar(); uaApply(); }
  toast(r.msg || (r.ok ? '저장했습니다' : '저장하지 못했습니다'), r.ok ? 'success' : 'error');
}

// 저장된 명부에서 그 사람을 찾는다 — 확인창에 쓰는 이름은 **DB 가 아는 이름**이어야 한다(입력칸이 아니라).
function uaMemberOf(userId){
  const uid = Number(userId || 0);
  return uid ? (__uaMembers.find(x => x && Number(x.userId) === uid) || null) : null;
}
function uaMemberName(userId){ const m = uaMemberOf(userId); return m && m.name ? String(m.name) : ''; }
// 폼이 '저장하지 않은 편집'을 안고 있나 — **열 때 찍은 스냅샷**과 지금이 다른가, 그 하나다.
//   ★ 기준이 한 벌이어야 한다(2026-09-11). 예전에는 여기만 칸 값을 __uaMembers 와 하나씩 견주고,
//     Esc·배경 클릭(confirmDiscardIfDirty)은 formSnapshot 을 썼다 — 그래서 같은 폼을 두고 한쪽은
//     "버려질 게 있다"고 하고 다른 쪽은 조용히 닫는 어긋남이 생겼다(신규 등록의 직급·권한 칸이 그랬다).
//   ★ 스냅샷은 userEdOpen 이 **폼을 다 채운 뒤** 남긴다 — 그래서 '열자마자'는 언제나 깨끗하다.
function userEdIsDirty(){
  const ov = document.getElementById('userEditModal');
  return !!ov && formSnapshot(ov) !== (ov.__openSnap || '');
}
// 퇴사/복구 — 확인 한 번. '삭제'가 아니라는 사실을 문장에 담는다(기록은 남는다).
//   ★ 이름은 호출부가 **명부에서** 읽어 넘긴다(uaMemberName). 입력칸의 값을 쓰면, 관리자가 이름을 고쳐 놓고
//     [퇴사 처리]를 눌렀을 때 확인창이 아직 존재하지 않는 이름으로 말한다(2026-09-10).
//   ★ 성공하면 이 자리에서 폼을 닫는다 — 저장하지 않은 편집은 그 자리에서 사라진다. 미리 말한다.
function uaSetActive(userId, name, active){
  if(!userId){ toast('대상을 알 수 없습니다', 'error'); return; }
  const who = name || '이 직원';
  const dirty = userEdIsDirty() ? ' 저장하지 않은 변경은 버려집니다.' : '';
  const ask = active
    ? { t: '직원 복구', m: "'" + who + "' 님을 명부에 다시 표시합니다. 계속할까요?" + dirty, ok: '복구' }
    : { t: '퇴사 처리', m: "'" + who + "' 님을 퇴사 처리합니다. 기록은 남고 명부에서만 사라집니다." + dirty, ok: '퇴사 처리' };
  confirmBox(ask.t, ask.m, ask.ok).then(async r => {
    if(r !== 'ok') return;
    //  ★ 회신은 **이 클로저가** 받는다 — 이 폼에서 나간 요청이므로 '어느 폼의 결과인가'를 표로 가릴 이유가 없다.
    const rep = await uaSend({ cmd: 'setUserActive', userId: userId, active: active });
    if(rep) userEdAfterWrite(rep);
  });
}

// 쓰기 왕복이 실패로 돌아왔을 때의 **문장 한 곳** — 「구성원 편집」과 휴지통이 같은 말을 한다(uaSend·trSend).
//   ★ 호스트의 회신은 언제나 msg 다({ ok, msg, roster } · MainWindow 의 다섯 쓰기). error 는 hostRequest 가
//     **스스로** 채우는 자리다(타임아웃 · 위젯 아님) — 그래서 msg 가 없고 error 만 있으면 그 왕복은
//     **회신을 못 받은 것**이다. 둘을 `msg || error` 로 뭉치면 그 구별이 사라진다(2026-09-14 적대 검토 W4).
//   ★ 그 구별이 중요한 이유: 회신을 못 받았다는 것은 **실패했다는 뜻이 아니라 결과를 모른다는 뜻**이다.
//     호스트는 한 왕복 안에서 DB 를 두 번 이상 만진다(쓰기 → 명부 재조회 → 휴지통 재조회). 앞의 INSERT 가
//     이미 커밋된 뒤 뒤쪽이 늦어져도 웹에서는 똑같은 '시간 초과'로 보인다. 그것을 '저장하지 못했습니다'로
//     말하면 관리자는 같은 등록을 다시 누르고, 이번에는 login_id UNIQUE 에 걸려 **엉뚱한 사유**를 읽는다.
//   ★ 그래서 무엇을 해야 하는지까지 말한다(1단계가 지운 워치독의 '아직 다시 누르지 마세요'와 같은 뜻이다).
function hostWriteMsg(r){
  const msg = String((r && r.msg) || '');
  if(msg) return msg;   // 호스트가 사용자 문장으로 만든 사유 — 화면이 다시 쓰지 않는다
  const err = String((r && r.error) || '');
  if(!err) return '';
  return err + '. 처리 결과를 알 수 없습니다. 새로고침해 확인한 뒤 다시 시도하세요.';
}
// 호스트 왕복 한 곳 — 세 명령(saveUser·setUserActive·saveUserOrder)이 같은 가드·같은 잠금을 쓴다.
//   ★ includeInactive 를 함께 보낸다: 성공하면 호스트가 곧바로 명부를 다시 읽어 밀어 주는데,
//     그때 「퇴사자 보기」 상태를 모르면 화면이 제멋대로 바뀐다(켜 뒀는데 퇴사자가 사라진다).
//   ★ 여기에 __uaAdmin 가드를 **두지 않는다.** 권한 판정은 호스트가 요청 시점에 한다(USER-LOGIN §3.3) —
//     화면이 미리 막으면 거부 사유가 화면 문장으로 바뀌어, 관문이 실제로 막는지 아무도 확인하지 못한다.
//   ★ 이것은 **왕복**이다(2026-09-14) — 회신은 부르는 쪽의 Promise 로 돌아온다({ ok, msg, roster }).
//     그래서 여기에는 '누구의 회신인가'를 가리는 장치가 하나도 없다: 이 함수를 부른 그 클로저가 곧 그 답이다.
//     늦게 오는 회신도, 버려진 요청의 회신도 닿을 곳이 없고, 영영 안 오면 30초 타임아웃이 실패로 돌려준다.
//   ★ 그 기한은 **호스트가 한 왕복에 쓰는 DB 시간**에서 나온다(2026-09-14 W4): 쓰기 한 번(접속 4초 +
//     명령 8초)에 명부 재조회 한 번이 더 붙어 정상 동작으로도 24초에 닿을 수 있다(ProjectDb). 옛 20초는
//     호스트가 **아직 일하는 중에** 먼저 끊겨, 이미 커밋된 INSERT 를 실패로 보고했다. 더 늘리지 않는 것은
//     그동안 화면이 잠겨 있기 때문이다 — 끊긴 뒤의 몫은 hostWriteMsg 의 안내가 맡는다.
//   ★ 돌려주는 값이 null 이면 **보내지 못했다**(위젯이 아니거나 이미 다른 쓰기가 도는 중) — 부르는 쪽은
//     화면을 건드리지 말아야 한다. 회신이 온 것과 못 보낸 것을 한 모양으로 뭉치면 그 둘이 구별되지 않는다.
async function uaSend(payload){
  if(!HOST){ toast('데스크톱 위젯에서만 동작합니다', 'warn'); return null; }
  if(__uaSaving) return null;   // 연타·중복 전송 차단
  const cmd = String((payload && payload.cmd) || '');
  uaSetSaving(true);
  const r = await hostRequest(cmd, Object.assign({ includeInactive: __uaInactive }, payload), 30000);
  uaSetSaving(false);
  //  ★ 회신에 실려 온 명부는 **여기서** 앉는다(uaSeatReply) — 잠금을 푼 **뒤**라 그려지는 목록이 꺼진
  //    버튼으로 서지 않는다. 부르는 쪽은 앉히지 않는다(앉히는 자리가 둘이면 한쪽이 반드시 빠진다).
  //  ★ 문장은 hostWriteMsg 가 정한다 — 거부(호스트의 msg)와 **회신 없음**(hostRequest 의 error)은 관리자가
  //    할 일이 다르다(W4). 여기서 `msg || error` 로 뭉치면 그 구별이 화면에 닿지 못한다.
  const rep = { ok: !!(r && r.ok), msg: hostWriteMsg(r), roster: String((r && r.roster) || '') };
  uaSeatReply(rep.roster, cmd);
  return rep;
}
// 회신에 실려 온 갱신 명부 한 덩어리 — 못 읽으면 null 이다(빈 화면보다 낡은 화면이 낫다).
//   ★ 앉히는 길(uaSeatRoster)과 미뤄 두는 길(uaSeatReply)이 **같은 파서**를 쓴다. 두 길이 갈리면 한쪽만 낡는다.
//     (옛 푸시 __applyMembers 도 이 파서를 썼다 — 그 푸시는 2026-09-14 에 사라졌다.)
function uaParseRoster(json){
  let d = null;
  try{ d = JSON.parse(String(json == null ? '' : json)); }catch(_){ d = null; }
  return (d && d.found) ? d : null;
}
// 회신에 실려 온 명부를 앉힌다 — **돌려주는 값은 없다**(2026-09-18). 한때 '앉혔나'를 true/false 로
//   돌려줬는데 그 값을 읽는 곳이 하나도 남지 않았다: 부르는 쪽이 '누가 이미 그렸나'를 되짚어 되그리기를
//   정하던 셈이 2026-09-14 에 사라졌기 때문이다. 아무도 읽지 않는 반환값은 "읽어도 되는 값"처럼 보여서
//   다음 사람이 그 셈을 다시 짓게 한다 — 되짚을 것이 없으면 틀릴 것도 없다.
//   ★ 회신에 실려 온 명부는 **정의상 내 쓰기의 결과**다 — 그러니 미뤄 두지 않는다. 짝짓기(reqId 대조)가
//     필요했던 이유가 바로 '이 푸시가 내 것인가'를 알 수 없었기 때문인데, 이제는 물을 필요가 없다.
//   ★ 서버가 확정한 명부이므로 미뤄 둔 옛 스냅샷은 여기서 버린다(2026-09-11 적대 검토 R4-W2) —
//     남겨 두면 나중에 순서 편집을 켰다 끄는 것만으로 그 옛 명부가 확정 명부를 덮어쓴다.
function uaSeatRoster(json){
  const d = uaParseRoster(json);
  if(!d) return;
  __uaPendingData = null;
  uaApplyData(d);
  userEdSyncActive();   // ★ 열려 있는 편집 폼의 퇴사/복구 상태도 이 명부에 맞춘다(R6-W3)
}
// 회신에 실려 온 명부를 **앉힐지 미뤄 둘지** 정하는 한 곳 — 쓰기 회신의 명부는 전부 이 문을 지난다
// (uaSend · trSend). 2026-09-14 좌석 일원화.
//   ★ 자리가 하나여야 한다: 쓰기마다 부르는 쪽이 앉히면, 쓰기를 하나 늘릴 때 그 한 줄을 빠뜨리는 것만으로
//     화면이 조용히 낡는다 — 그리고 그 낡은 명부로 「순서 저장」을 누르면 호스트가 「명부가 바뀌었습니다」로
//     되돌려준다(실제로 그렇게 되튀었다 · 2026-09-14 루프 C06·C08).
//   ★ 미뤄 두는 규칙은 **화면이 지금 무엇을 하고 있는가**의 문제다 — 명부가 어느 길로 왔는가가 아니다.
//     순서 편집 중에 도착한 **내 순서 저장이 아닌** 명부는 미뤄 둔다 — 앉히는 순간 관리자가 잡고 있던
//     순서가 통째로 날아간다(2026-09-10). 옛 푸시(__applyMembers)도 같은 규칙·같은 안내를 썼고,
//     그 푸시가 사라진 지금 이 문을 지나는 것은 회신뿐이다.
//   ★ 「순서 저장」의 회신만 예외다(cmd === 'saveUserOrder'): 그 명부는 **내 저장의 확정 결과**라 미룰
//     이유가 없다. 그리고 **앉히기 전에** 편집 모드를 끝낸다 — 앉히고 나서 끄면 ▲▼·[취소]·[순서 저장]이
//     남은 화면을 한 번 더 그려야 한다. 여기서 끄면 화면은 **한 번에 최종형**으로 그려진다.
//     (호스트는 saveUserOrder 의 명부를 성공과 「낡은 명부」 거부에만 싣는다 — MainWindow §saveUserOrder.)
//   ★ **돌려주는 값이 없다**(2026-09-18). 한때 '앉혔나'를 돌려줬지만 두 부르는 쪽(uaSend·trSend) 중
//     어느 곳도 그 값을 읽지 않는다 — 회신 객체에 싣는 일도 2026-09-14 에 그만뒀다. 아무도 읽지 않는
//     반환값을 남겨 두면 다음 사람이 '누가 이미 그렸나'를 되짚는 셈을 다시 짓는다(그 셈이 틀렸던 자리다).
function uaSeatReply(roster, cmd){
  const json = String(roster == null ? '' : roster);
  if(!json) return;   // 회신에 명부가 안 실려 왔다(호스트가 다시 읽지 못했거나 읽을 이유가 없었다)
  if(__uaOrder && cmd !== 'saveUserOrder'){
    const d = uaParseRoster(json);
    if(!d) return;          // 못 읽으면 직전 명부를 그대로 둔다(빈 화면보다 낡은 화면이 낫다)
    __uaPendingData = d;
    uaAdminBar();           // 미뤄 뒀다는 사실은 막대가 말한다 — 낡은 줄 모르고 순서를 정하면 안 된다
    return;
  }
  if(cmd === 'saveUserOrder') uaOrderReset();
  uaSeatRoster(json);
}
// 폼에서 나간 쓰기의 뒤처리 한 곳 — [저장]과 [퇴사 처리]가 같은 길을 쓴다.
//   ★ 성공=폼 닫고 토스트, 실패=폼 유지 + 호스트 문장 그대로. 권한 거부·잠금 방지 문구가 그대로 여기로 온다
//     (호스트가 사용자 문장으로 만들었다) — 화면이 다시 쓰면 "관리자만 고칠 수 있다"가 "저장 실패"로 뭉개진다.
//   ★ '지난 요청의 결과입니다' 같은 안내는 **사라졌다**. 늦은 회신이 남의 폼에 닿을 길이 없어졌으므로
//     그런 안내가 필요한 상황 자체가 없다(2026-09-14).
//   ★ 명부는 **여기서 앉히지 않는다**(2026-09-14 좌석 일원화). 회신이 실어 온 명부는 uaSend 가 그 자리에서
//     앉혔고(uaSeatReply), 열려 있는 폼도 그때 함께 맞춰졌다(uaSeatRoster → userEdSyncActive · R6-W3).
//     그래서 폼에 **마지막으로 남는 말**은 호스트의 거부 사유다 — 관리자가 고쳐야 할 것이 그 문장이다.
//     (「이미 복구됨」 거부가 바로 그 길이다: 명부는 앉아 [복구]가 [퇴사 처리]로 바뀌고, 이유는 여기 적힌다.)
function userEdAfterWrite(r){
  if(r.ok){
    userEdMsgSet('');
    closeModal('#userEditModal');
    toast(r.msg || '저장했습니다', 'success');
  }else{
    userEdMsgSet(ICON.alert + ' ' + esc(r.msg || '저장하지 못했습니다.'), 'err');
    toast(r.msg || '저장하지 못했습니다', 'error');
  }
}
//   ★ 잠금은 **다시 그리지 않고** 건다(2026-09-14 군더더기 걷기 2단계). 잠금은 데이터가 바뀐 것이 아니라
//     같은 목록의 컨트롤이 잠시 꺼지는 것뿐인데, 그 때문에 89행을 새로 만들면 스크롤과 포커스를 잃고
//     그것을 되돌리는 장치가 또 필요해진다. 그래서 지금 서 있는 노드를 그 자리에서 끈다(uaSyncControls).
//     ㆍ옛 판은 '바뀔 때만 그린다'(changed)로 그 비용을 줄여 보려 했다(R2-W3). 줄일 것이 아니라 없앨 것이었다.
//   ★ 그래도 **렌더는 여전히 __uaSaving 을 보고 그린다**(uaRowActions·uaAdminBar). 둘은 같은 값을 보는
//     한 벌이라 다투지 않고, 왕복 중에 명부 푸시가 목록을 통째로 다시 만들어도 잠금이 증발하지 않는다.
//   ★ 워치독은 **없다**(2026-09-14). 잠금을 푸는 것은 hostRequest 왕복이 끝나는 자리 하나뿐이고,
//     회신이 영영 안 오는 경우는 그 왕복의 타임아웃(30초)이 실패 회신으로 바꿔 준다 — 화면을 풀어 줄
//     두 번째 장치를 둘 이유가 사라졌다(둘이면 '어느 쪽이 풀었나'를 늘 되짚어야 한다).
function uaSetSaving(on){
  __uaSaving = !!on;
  //  ★ 전송 중에는 폼 자체를 닫지 못하게 한다(offEdSetBusy 와 같은 장치) — 닫아도 호스트 작업은 계속되는데
  //    결과를 알릴 곳만 사라진다. closeOverlay 의 busy 가드가 Esc·배경·×·취소를 함께 막는다.
  const ov = document.getElementById('userEditModal');
  if(ov){ if(on) ov.dataset.busy = '1'; else delete ov.dataset.busy; }
  //  ★ [저장]과 [퇴사 처리]를 함께 잠근다 — 폼 하단의 두 버튼이 같은 왕복(uaSend)을 쓰므로,
  //    한쪽만 잠그면 전송 중에 다른 쪽을 눌러 두 요청이 겹친다.
  //    이 둘은 **마크업에 있는 붙박이 버튼**이라 다시 그려지지 않는다 — 그래서 여기서 직접 잡는다.
  const s = document.getElementById('userEdSave');
  if(s) s.disabled = !!on;
  const a = document.getElementById('userEdActive');
  if(a) a.disabled = !!on;
  //  ★ 명부 쪽 버튼([편집]·▲▼·「순서 저장」·「＋ 직원 등록」)은 **지금 서 있는 노드를 그 자리에서** 끈다.
  //    이것만으로는 왕복 중에 도착한 명부 푸시가 목록을 새로 만드는 순간 잠금이 증발하지만(2026-09-11 에
  //    실제로 그랬다), 그 자리는 **렌더가 __uaSaving 을 보고 그리는 것**이 막는다(uaRowActions·uaAdminBar).
  //    두 겹이 같은 값을 보므로 어느 쪽도 남의 판단을 되짚지 않는다.
  uaSyncControls();
}

// 목록만 다시 읽는다(「퇴사자 보기」 전환용). openUserAdmin 과 달리 모달을 새로 열지 않는다.
//   ★ **시작 여부와 그 이유를 돌려준다**: 시작했다(true) / 다른 조회가 도는 중이다('busy') /
//     호스트가 아니다('nohost'). 호출부(「퇴사자 보기」)는 시작조차 못 했을 때 체크를 되돌려야 하는데,
//     두 사유를 한 false 로 뭉치면 브라우저에서 '불러오는 중'이라는 틀린 이유를 말하게 된다(2026-09-11).
//     그래서 이 함수는 async 가 아니다(async 면 언제나 Promise = 늘 참이라 판정이 무의미해진다).
function uaReload(){
  if(!HOST) return 'nohost';
  if(__uaBusy) return 'busy';
  __uaBusy = true;
  //  ★ 실패하면 「퇴사자 보기」를 요청 전 값으로 되돌린다 — 안 그러면 체크박스·__uaInactive 는 새 값인데
  //    명부는 옛 것이라, 다음 쓰기가 includeInactive 를 화면과 다른 값으로 보낸다(2026-09-11 교차 추적 지적).
  const prevInactive = __uaInactive;
  (async () => {
    let r = null;
    try{ r = await hostRequest('membersGet', { includeInactive: __uaInactive, flat: true }, 12000); }catch(_){ r = null; }
    __uaBusy = false;
    if(!(r && r.ok && r.data)){
      __uaInactive = prevInactive;
      const cb = document.getElementById('uaInactive'); if(cb) cb.checked = prevInactive;
      uaFail((r && r.msg) || '구성원 목록을 불러오지 못했습니다. 잠시 후 다시 시도하세요.'); return;
    }
    uaApplyData(r.data);
  })();
  return true;
}

// 회신 한 덩어리를 편집 화면의 상태로 옮긴다 — 첫 조회(openUserAdmin)·재조회(uaReload)·
// 쓰기 회신의 명부(uaSeatRoster)가 **같은 함수**를 쓴다. 세 경로가 갈라지면 한쪽만 낡는다.
//   ★ 관리자 여부·퇴사자 포함 여부는 **호스트가 정한 값**을 그대로 받는다. 웹이 보낸 요청과 다를 수 있다
//     (관리자에서 내려갔다면 admin:false 로 돌아오고, 그 순간 이 화면의 컨트롤이 전부 사라진다).
//   ★ 화면은 명부를 **다시 정렬하지 않는다** — 순서를 정하는 곳이 둘이면 반드시 갈린다(§5.3).
function uaApplyData(d){
  //  ★ 관리자 여부가 **뒤집히는** 것은 화면이 통째로 갈리는 일이다(목록 ↔ 안내 한 줄) — 그때는 맨 위다.
  //    그 판정을 여기서 하는 이유는 렌더가 '무엇이 달라졌는지'를 모르기 때문이다(2026-09-14 W1).
  //    지역 변수 한 칸이다: 렌더와 렌더 사이에 남지 않으므로 '직전 화면'을 들고 다니는 표가 아니다.
  const wasAdmin = __uaAdmin;
  __uaUnits = Array.isArray(d.units) ? d.units : [];
  __uaMembers = Array.isArray(d.members) ? d.members : [];
  __uaAdmin = d.admin === true;
  __uaTitles = Array.isArray(d.titles) ? d.titles : [];
  __uaInactive = __uaAdmin && d.includeInactive === true;
  if(!__uaAdmin) uaOrderReset();   // 관리자에서 내려갔다면 순서 편집도 그 자리에서 끝난다
  __uaOrderBackup = null;          // 새 명부가 왔으므로 옛 스냅샷은 의미가 없다(되돌릴 것이 없다)
  uaAdminBar();
  uaApply();
  if(__uaAdmin !== wasAdmin) uaListTop();   // 화면이 통째로 갈렸다 — 새 목록은 맨 위에서 연다
}

// 조회 실패 — 목록 자리에 호스트가 준 사유를 그대로 놓는다(추측한 명부를 그리지 않는다).
function uaFail(msg){
  const list = document.getElementById('uaList');
  if(list){
    while(list.firstChild) list.removeChild(list.firstChild);
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    d.textContent = String(msg == null ? '' : msg);   // 호스트 문구도 textContent 로만
    list.appendChild(d);
  }
  const empty = document.getElementById('uaEmpty'); if(empty) empty.classList.add('hidden');
  const sc = document.getElementById('uaScope'); if(sc) sc.textContent = '구성원 목록을 확인할 수 없음';
}

// 진입점 — 열 때마다 membersGet 을 새로 부른다(캐시 금지: 권한이 낡은 채 남으면 화면이 거짓말을 한다).
// ★ 모달은 회신을 기다리지 않고 먼저 연다(openMembers 와 같은 이유) — 대신 '불러오는 중…'을 띄운다.
// ★ __uaAdmin 을 먼저 **비운다**: 낡은 값이 남으면 회신이 오기 전 한 프레임 동안 편집 컨트롤이
//   번쩍인다(그리고 권한이 회수된 사람에게는 그 프레임이 거짓말이다).
//  ★ flat:true — 「구성원 편집」은 팀과 무관하게 전사 서열(sort_order)순이다(사용자 결정 2026-09-10).
//    정렬은 호스트가 한다(ProjectDb flatOrder). 보기 화면(openMembers)은 flat 을 보내지 않아 소속 → 순번 → 이름 그대로다.
async function openUserAdmin(){
  if(__uaBusy){ toast('불러오는 중입니다. 잠시 후 다시 시도하세요', 'warn'); return; }   // 재진입 가드 — 늦게 온 회신이 먼저 온 것을 덮지 않게. 조용히 삼키면 '버튼이 고장났다'가 된다(trSend/otSend 와 같은 문구).
  __uaBusy = true;
  __uaAdmin = false; __uaMembers = []; __uaUnits = []; __uaTitles = []; __uaInactive = false;
  const tree = document.getElementById('uaTree'); if(tree){ tree.dataset.unit = ''; tree.replaceChildren(); }
  __uaPendingData = null;
  uaOrderReset();
  //  ★ 지난번 왕복의 잠금이 남아 있으면 이 화면이 열자마자 잠긴 채로 선다(회신 없이 창을 닫은 경우).
  //    왕복이 없으면 풀고, **아직 도는 중이면 풀지 않는다** — 그 왕복이 끝나는 자리가 풀 것이다.
  uaSetSaving(__uaSaving);
  uaAdminBar();
  const q = document.getElementById('uaSearch'); if(q) q.value = '';
  uaRender([]);
  uaListTop();   // ★ 여는 순간은 언제나 맨 위다 — 지난번에 굴려 둔 자리가 남아 있으면 안 된다(W1)
  const sc = document.getElementById('uaScope'); if(sc) sc.textContent = '불러오는 중…';
  const empty = document.getElementById('uaEmpty'); if(empty) empty.classList.add('hidden');
  openModal('#userAdminModal');
  if(!HOST){ __uaBusy = false; uaFail('데스크톱 위젯에서만 동작합니다.'); return; }
  let r = null;
  try{ r = await hostRequest('membersGet', { includeInactive: false, flat: true }, 12000); }catch(_){ r = null; }
  __uaBusy = false;
  if(!(r && r.ok && r.data)){ uaFail((r && r.msg) || '구성원 목록을 불러오지 못했습니다. 잠시 후 다시 시도하세요.'); return; }
  uaApplyData(r.data);
}

/* ── 편집 폼(#userEditModal) ─────────────────────────────────────────────── */
function userEdMsgSet(html, tone){
  const m = document.getElementById('userEdMsg'); if(!m) return;
  m.innerHTML = html || '';   // 폼 메시지는 우리가 만든 문자열이다(과제 폼 offEdMsgSet 과 같은 관례)
  m.style.color = tone === 'err' ? 'var(--danger)' : tone === 'ok' ? 'var(--accent-2)' : tone === 'busy' ? 'var(--accent)' : '';
  //  ★ 이 줄은 폼 맨 아래에 있다 — 390×700 위젯에서는 화면 밖일 때가 많아, 거부 사유를 적어 놓고도
  //    관리자에게는 "눌렀는데 아무 일도 없다"로 보였다(2026-09-10). 띄웠으면 보이는 자리까지 끌어온다.
  if(html) try{ m.scrollIntoView({ block: 'nearest' }); }catch(_){}
}
// 드롭다운 채우기 — 값 목록은 전부 호스트가 준 것이다(직급·조직은 DB 마스터). blankLabel=null 이면 빈 옵션을 넣지 않는다.
//   ★ 지금 값이 목록에 없으면(비활성 직급·폐지된 소속·모르는 코드) **말없이 첫 항목으로 바꾸지 않는다**
//     (2026-09-10). 그러면 관리자가 이름 하나 고치려고 열어 [저장]만 눌러도 그 사람의 직급이 조용히 바뀐다.
//     대신 그 값을 맨 위에 끼워 넣고 '목록에 없음'이라고 말한다 — 그대로 두면 호스트가 기존 값을 받아 준다.
//   ★ 반환값 = '끼워 넣었나'. 호출부(userEdOpen)가 안내 문구를 띄울 근거다.
//   ★ curLabel = 목록에 없는 지금 값을 보일 글자(값이 번호일 때 · 직급). 없으면 값 그대로 쓴다.
function userEdFillSelect(id, items, cur, blankLabel, curLabel){
  const sel = document.getElementById(id); if(!sel) return false;
  while(sel.firstChild) sel.removeChild(sel.firstChild);
  if(blankLabel != null){
    const o = document.createElement('option');
    o.value = ''; o.textContent = blankLabel;
    sel.appendChild(o);
  }
  for(const it of items){
    const o = document.createElement('option');
    o.value = String(it.value); o.textContent = String(it.label);
    sel.appendChild(o);
  }
  const want = (cur == null ? '' : String(cur));
  const known = want === '' || Array.prototype.some.call(sel.options, o => o.value === want);
  if(!known){
    const o = document.createElement('option');
    o.value = want; o.textContent = (curLabel ? String(curLabel) : want) + ' (목록에 없음)';   // 고를 수 있는 옵션이다(disabled 아님 — 유지가 기본값이다)
    sel.insertBefore(o, sel.firstChild);
  }
  sel.value = want;
  if(sel.value !== want && sel.options.length) sel.selectedIndex = 0;
  return !known;
}
//  선택칸에서 값 읽기 — 라디오 묶음(input[name=…]:checked)이던 것을 드롭다운 id 로 바꿨다(2026-09-10).
function userEdPick(id){
  const e = document.getElementById(id);
  return e ? String(e.value || '') : '';
}
// 폼 열기. userId 0 = 신규 등록.
//   ★ 기존 사용자의 로그인 ID 는 잠근다 — 그 값은 넷커스 소유다(USER-ADMIN §6). 바꿔야 하면 DBA 다.
//   ★ 자기 행을 열면 편집 권한 드롭다운이 잠긴다(§4.4-2). **힌트일 뿐이고 최종 판정은 호스트**다.
function userEdOpen(userId){
  if(!__uaAdmin) return;   // ★ 「구성원 편집」 화면의 상태만 본다 — 보기 화면에서는 이 폼에 닿을 길이 없다
  const uid = Number(userId || 0);
  const m = uid ? __uaMembers.find(x => x && Number(x.userId) === uid) : null;
  if(uid && !m){ toast('대상 직원을 찾을 수 없습니다. 명부를 새로고침하세요', 'error'); return; }
  __ueId = uid;
  const set = (id, v) => { const e = document.getElementById(id); if(e) e.value = v == null ? '' : String(v); };
  const head = document.getElementById('userEdHead');
  if(head) head.textContent = m ? '직원 정보 수정' : '직원 등록';
  set('userEdLogin', m ? m.loginId : '');
  const lg = document.getElementById('userEdLogin'); if(lg) lg.disabled = !!m;
  //  ★ 잠긴 칸은 '왜 잠겼는지'를 말해야 한다 — 회색 칸만 보면 고장으로 읽힌다(2026-09-10).
  //    신규 등록에는 잠금이 없으므로 원래 안내(무엇을 적어야 하나)를 그대로 둔다.
  const ih = document.getElementById('userEdIdHint');
  if(ih){
    ih.textContent = m ? '' : '주간보고(netcus) ID(이메일 아님)';   // 기존 직원은 칸이 잠겨 보여 안내 없음(UI-COPY-AUDIT-1201 2.9)
    ih.hidden = !!m;
  }
  set('userEdName', m ? m.name : '');
  //  ★ 목록에 없는 값이 하나라도 있으면(비활성 직급·폐지된 소속 등) 아래에서 그 사실을 말한다.
  let unknown = false;
  //  직급은 번호가 값이고 이름이 글자다(CODE-TABLE-IDS §4). 목록에 없는 지금 값은 그 사람의 직급 이름으로 보인다.
  //  ★ 빈 옵션 '(직급 없음)'은 **지금 직급이 없는(NULL) 사람에게만** 둔다(2026-10-15). 빈 옵션이 없으면 빈 값을 고를
  //    수 없어 첫 직급(대표)이 골라진 채 열리고, [저장]만 눌러도 그 사람의 직급이 조용히 바뀐다. 다른 사람에게는
  //    두지 않는다: 호스트(titleOk)가 직급 없음을 '이미 직급이 없는 사람'에게만 받아 준다.
  const noTitle = !!m && m.titleId == null;
  unknown = userEdFillSelect('userEdTitle', __uaTitles.filter(t => t && t.id != null).map(t => ({ value: t.id, label: t.name })),
    m && m.titleId != null ? m.titleId : '', noTitle ? '(직급 없음)' : null, m ? m.title : '') || unknown;
  unknown = userEdFillSelect('userEdOrg',
    __uaUnits.filter(u => u && u.orgId != null).map(u => ({ value: u.orgId, label: u.name })),
    m && m.orgId != null ? m.orgId : '', '(소속 없음)') || unknown;
  const me = (currentUser && currentUser.loginId != null) ? String(currentUser.loginId) : '';
  const isMe = !!me && !!m && String(m.loginId) === me;
  //  ★ 문구는 「사용자 정보」의 매핑표 그대로다(usRoleText) — 같은 규칙을 두 벌로 적으면 한쪽이 반드시 낡는다.
  //    빈 옵션은 넣지 않는다(blankLabel=null): 열람 범위·편집 권한에 '미지정'은 없다.
  unknown = userEdFillSelect('userEdScope',
    ['self', 'unit_tree', 'all'].map(k => ({ value: k, label: usRoleText(US_VIEW_SCOPE, k) })),
    m ? m.viewScope : 'self', null) || unknown;
  unknown = userEdFillSelect('userEdRole',
    ['viewer', 'editor', 'admin'].map(k => ({ value: k, label: usRoleText(US_EDIT_ROLE, k) })),
    m ? m.editRole : 'viewer', null) || unknown;
  //  ★ 자기 행이면 편집 권한만 잠근다(§4.4-2). **힌트일 뿐이고 최종 판정은 호스트**다 — 그래서 다른 사람을
  //    열 때는 반드시 도로 풀어야 한다(한 번 잠근 칸이 남으면 그 다음 사람이 통째로 못 고쳐진다).
  const rs = document.getElementById('userEdRole'); if(rs) rs.disabled = isMe;
  //  서열 번호 — 읽기전용. NULL(신규·미지정)이면 빈 값으로 두어 placeholder('미지정 — 명부 맨 뒤')가 뜬다.
  const so = document.getElementById('userEdSort');
  if(so) so.value = (m && m.sortOrder != null) ? String(m.sortOrder) : '';
  const rh = document.getElementById('userEdRoleHint');
  if(rh) rh.textContent = isMe
    ? '자기 권한은 바꿀 수 없습니다. 다른 관리자가 바꿔야 합니다.'
    : '관리자만 직원 정보를 고칠 수 있습니다.';
  //  하단 왼쪽 버튼 — 퇴사 처리 / 복구. 신규 등록(uid 0)에는 퇴사시킬 대상이 없으니 감춘다.
  //   ★ 자기 자신이어도 **미리 막지 않는다**(isMe 를 보지 않는다). 자기 퇴사 거부는 호스트가 자기 문장으로
  //     돌려주고(§4.4-1) userEdAfterWrite 가 그 문장을 폼 안에 띄운다 — 화면이 앞질러 막으면 관문이 실제로
  //     막는지 아무도 확인하지 못한다(uaSend 에 __uaAdmin 가드를 두지 않는 것과 같은 이유).
  const ab = document.getElementById('userEdActive');
  if(ab){
    ab.hidden = !m;
    const off = !(m && m.isActive === false);   // 재직 중 → 「퇴사 처리」, 퇴사자 → 「복구」
    ab.textContent = off ? '퇴사 처리' : '복구';
    ab.classList.toggle('danger', off);
    ab.dataset.uop = off ? 'off' : 'on';
    ab.dataset.uid = String(uid);
  }
  //  ★ 직급 목록이 통째로 비어 있으면 이 폼으로는 **아무도 저장할 수 없다**(직급은 필수다).
  //    빈 드롭다운을 그대로 내주면 관리자가 다 채우고 [저장]에서야 막힌다 — 열자마자 말하고 잠근다.
  //  ★ 잠금은 **아래 한 곳에서만** 건다. 여기서 한 번 더 끄면, 바로 밑 uaSetSaving(false) 가 도로 켰다가
  //    같은 조건으로 다시 끄는 셈이라 읽는 사람이 '어느 쪽이 진짜인가'를 되짚게 된다(2026-09-11).
  const sv = document.getElementById('userEdSave');
  if(!__uaTitles.length){
    userEdMsgSet(ICON.alert + ' 직급 목록을 불러오지 못했습니다. 명부를 새로고침하세요.', 'err');
  }else if(unknown){
    userEdMsgSet(ICON.alert + ' 현재 값이 목록에 없습니다(비활성 직급/소속 등). 그대로 두면 유지됩니다.', 'warn');
  }else{
    userEdMsgSet('');
  }
  //  ★ 진행 중인 왕복이 있으면 잠금을 **풀지 않는다**(openUserAdmin 과 같은 이유). 예전에는 무조건 풀어서
  //    전송 중에 다른 사람을 열면 중복 전송 가드가 통째로 사라졌다(2026-09-10).
  if(__uaSaving){
    if(sv) sv.disabled = true;
    if(ab) ab.disabled = true;          // 같은 왕복을 쓰는 두 버튼은 언제나 함께 잠긴다(uaSetSaving 과 같은 규칙)
  }else{
    uaSetSaving(false);                                    // 왕복이 없을 때만 잠금을 푼다
    if(!__uaTitles.length && sv) sv.disabled = true;       // 직급이 없으면 저장 자체가 성립하지 않는다
  }
  openModal('#userEditModal');
  //  dirty-check 기준(폼을 다 채운 뒤) — Esc·배경 클릭이 저장하지 않은 편집을 조용히 버리지 않게(confirmDiscardIfDirty).
  const ov = document.getElementById('userEditModal');
  if(ov) ov.__openSnap = formSnapshot(ov);
}
// 명부 푸시가 도착했을 때, **열려 있는 편집 폼**의 활성 상태 컨트롤을 새 명부에 다시 맞춘다.
//   ★ 2026-09-11 적대 검토 R6-W3. #userEdActive 의 문구·data-uop 은 userEdOpen 이 폼을 **열 때 한 번**
//     정한다. 그래서 "이미 복구된 항목입니다. 목록을 새로고침합니다."(AlreadyActiveMsg) 로 거부당한 뒤
//     호스트가 약속대로 갱신 명부를 밀어도(USER-ADMIN §11-32), 열려 있는 폼은 이미 재직 중인 사람에게
//     여전히 [복구]를 내준다 — 다시 누르면 같은 거부만 되풀이된다. §11-32 가 닫았다고 적은 그 고리가
//     폼 안에서 그대로 살아 있었다.
//   ★ 손대는 것은 **관리자가 고칠 수 없는 칸뿐**이다(하단 버튼 · 읽기전용 서열 번호). 로그인 ID·이름·
//     직급·소속·열람 범위·편집 권한은 건드리지 않는다 — 남의 쓰기가 내 편집을 조용히 지우면 안 된다.
//   ★ 대상이 새 명부에 없으면(다른 관리자가 지웠다) **폼을 닫지 않고** 그 사실만 말한다. 닫으면 적어 둔
//     편집이 통째로 사라지고, 관리자는 무엇이 왜 사라졌는지 알 길이 없다.
//   ★ 문구·상태 규칙은 userEdOpen 의 #userEdActive 블록과 **글자 그대로 같아야 한다** — 두 곳이 갈리면
//     '열었을 때'와 '푸시가 왔을 때'가 다른 말을 한다. 시험이 둘을 맞댄다(계약⑦-e2).
function userEdSyncActive(){
  const ed = document.getElementById('userEditModal');
  if(!isOverlayOpen(ed)) return;   // 열려 있는 폼이 없다(닫히는 중도 '열린 폼'이 아니다)
  if(!__ueId) return;              // 신규 등록(uid 0) — 명부에 맞출 대상이 없다
  const m = __uaMembers.find(x => x && Number(x.userId) === Number(__ueId));
  if(!m){
    userEdMsgSet(ICON.alert + ' 대상 직원을 찾을 수 없습니다. 새 명부에 없습니다(다른 관리자가 바꿨습니다).', 'err');
    return;
  }
  const ab = document.getElementById('userEdActive');
  if(ab){
    const off = !(m && m.isActive === false);   // 재직 중 → 「퇴사 처리」, 퇴사자 → 「복구」
    ab.textContent = off ? '퇴사 처리' : '복구';
    ab.classList.toggle('danger', off);
    ab.dataset.uop = off ? 'off' : 'on';
  }
  //  서열 번호도 명부에서 온다(읽기전용) — 남이 순서를 저장했으면 이 숫자가 바뀐다.
  const so = document.getElementById('userEdSort');
  if(so) so.value = (m.sortOrder != null) ? String(m.sortOrder) : '';
}
async function userEdSaveNow(){
  if(__uaSaving) return;
  const val = id => { const e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; };
  const focus = id => { const e = document.getElementById(id); if(e){ try{ e.focus(); }catch(_){} } };
  const payload = {
    cmd: 'saveUser',
    userId: __ueId || 0,
    loginId: val('userEdLogin'),
    name: val('userEdName'),
    titleId: val('userEdTitle') ? Number(val('userEdTitle')) : null,   // 직급 번호. null = 직급 없음(호스트 GetInt 가 0 으로, 0 은 NULL 로 받는다)
    orgId: Number(val('userEdOrg') || 0),
    viewScope: userEdPick('userEdScope'),
    editRole: userEdPick('userEdRole'),
  };
  //  클라이언트 선검증 — 왕복 없이 바로 고칠 수 있는 것만(최종 판정은 호스트/DB 제약이 한다)
  if(!payload.loginId){ userEdMsgSet(ICON.alert + ' 로그인 ID 를 입력하세요.', 'err'); focus('userEdLogin'); return; }
  if(!payload.name){ userEdMsgSet(ICON.alert + ' 이름을 입력하세요.', 'err'); focus('userEdName'); return; }
  //  직급 없음은 '(직급 없음)' 옵션이 있을 때(= 지금 직급이 없는 사람, userEdOpen)만 그대로 보낸다.
  const tsel = document.getElementById('userEdTitle');
  const noTitleKept = !!tsel && Array.prototype.some.call(tsel.options, o => o.value === '');
  if(payload.titleId == null && !noTitleKept){ userEdMsgSet(ICON.alert + ' 직급을 고르세요.', 'err'); focus('userEdTitle'); return; }
  if(!payload.viewScope || !payload.editRole){ userEdMsgSet(ICON.alert + ' 열람 범위와 편집 권한을 고르세요.', 'err'); return; }
  userEdMsgSet(ICON.spinner + ' 저장 중…', 'busy');
  //  ★ 회신은 **이 폼의 클로저가** 받는다(2026-09-14) — 그래서 "이 회신이 지금 열려 있는 그 폼의 것인가"를
  //    표(uid·tok)로 가릴 이유가 없다. 지난 폼의 늦은 회신은 이 자리에 닿지 않는다.
  const r = await uaSend(payload);
  if(r) userEdAfterWrite(r);
}

/* ── 휴지통(#trashModal) — 숨긴 항목 복구 · 영구 삭제 (docs/TRASH-DELETE §5) ───────────────
   ★ 「구성원 편집」(ua*)과 **같은 뼈대**다: 열 때마다 호스트에서 새로 읽고(캐시 금지), 관리자 여부는
     회신(d.admin)이 정하며, 비관리자에게는 컨트롤이 아니라 안내 한 줄뿐이다. 새 규칙을 만들지 않는다.
   ★ 다섯 표(과제·인력·발주처·구분·상태)가 같은 틀이라 한 화면·한 렌더가 전부를 진다 — 표마다
     화면을 두면 다섯 벌이 되고, 그중 넷은 반드시 낡는다.
   ★ 문은 둘이고 화면은 하나다(2026-09-18 사용자 결정 · §5.0): 공식 과제 화면의 #offTrash 가 openTrash('project'),
     「구성원 편집」의 #uaTrash 가 openTrash('user'). 들어온 문(__trScope)이 **보이는 탭**을 고른다 —
     과제 쪽 넷(과제·발주처·구분·상태) 또는 퇴사자 하나(탭 줄 없이 목록만). 호스트는 그대로다:
     trashGet 회신에는 여전히 다섯 목록이 전부 실려 오고, 고르는 일만 화면이 한다.
   ★ 문자열은 전부 textContent 다(이름·부제는 DB 문자열이다 — 명부 규칙 ㉑과 같다).
   ★ 목록을 **다시 정렬하지 않는다** — 순서는 호스트가 정한다. 정하는 곳이 둘이면 반드시 갈린다.
   ★ deletable/why 는 **화면용 힌트**다. 최종 판정은 삭제 시점에 호스트가 트랜잭션 안에서 다시 한다
     (설계 §4.2). 그래서 화면은 미리 막지 않고 '왜 안 되는지'만 말한다.                      */
let __trData = null, __trTab = 'project', __trBusy = false, __trSaving = false, __trScope = 'project';   // __trScope: 'project'(과제·발주처·구분·상태) | 'user'(퇴사자) — 어느 문으로 들어왔나가 보이는 탭을 정한다
//  ★ '직전에 그린 화면'(__trShown)도 '잠금 동안 맡아 둔 버튼'(__trKeepBtn)도 **없다**(2026-09-14 군더더기
//    걷기 2단계 · 「구성원 편집」과 같은 이유·같은 날). 그 둘은 잠금 하나 때문에 목록을 통째로 다시 만들던
//    자리를 메우려고 자란 장치였다 — 잠금을 그 자리에서 걸게 고치고 나면(trSyncControls) 되돌릴 것이 없다.
//    지금 남은 재렌더는 **내용이 실제로 달라지는** 경우뿐이다(목록이 새로 앉았다 · 탭을 바꿨다 ·
//    관리자 여부가 뒤집혔다). 그때는 맨 위가 옳다.
let __trAdmin = false;      // 이번 조회에서 호스트가 인정한 관리자 여부(회신에 admin:true 가 있었나)
//  사람 휴지통의 소속·직급 탭(ADMIN-HUB-3 M3) — 직급·소속 화면이 쓰는 **같은 조회**(orgTitleGet) 회신 덩어리 그대로.
//   ★ null = 아직 모른다(불러오는 중). 실패면 { found:false, msg } — 추측한 목록을 그리지 않는다(trFail 과 같은 규칙).
//   ★ 숨긴 것만 골라 보여 줄 뿐 다시 묶지도 정렬하지도 않는다(trOrgRows) — 순서는 호스트가 준 깊이우선 그대로다.
let __trOrg = null;
//  ★ 요청 표(__trReq)도 워치독도 **없다**(2026-09-14 · 「구성원 편집」과 같은 이유). 복구·삭제가 왕복이 되면서
//    회신은 그 버튼을 누른 클로저로 돌아온다 — 늦은 회신이 다른 항목의 결과로 먹힐 길이 사라졌고,
//    영영 안 오는 회신은 hostRequest 의 타임아웃(30초)이 실패 회신으로 바꿔 준다.
//  탭 정의 한 벌 — 종류·라벨·회신의 목록 키·참조 문구가 **여기서만** 갈라진다.
//  ★ 참조 문구가 종류마다 다른 이유: 과제는 사람이 편입하고, 인력은 기록을 남기고, 코드는 과제가 쓴다.
//    같은 숫자라도 뜻이 달라서 한 문장으로 뭉치면 관리자가 무엇을 지우는지 모르게 된다.
//  ★ 조사는 받침이 정한다 — "숨긴 과제**가**" / "숨긴 인력**이**". 「이(가)」 병기는 다섯 탭 어디서도 맞지 않는
//    타협이고, 화면이 자기 말을 못 고르는 것처럼 읽힌다(2026-09-10). 한글 음절의 받침 유무만 보면 된다.
//    ※ 여기 한 곳에서만 쓴다 — 일반 조사 엔진을 만들 일이 아니다(영문·숫자 꼬리는 이 표에 없다).
const josa = (w, withBatchim, noBatchim) => { const c = String(w == null ? '' : w).slice(-1).charCodeAt(0) || 0; return (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0) ? withBatchim : noBatchim; };
const trEmptyLabel = label => '숨긴 ' + label + josa(label, '이', '가') + ' 없습니다.';
//  ★ 사람 휴지통(scope 'user')은 탭 셋이다 — 구성원 · 소속 · 직급(ADMIN-HUB-3 M3 · 2026-10-02 사용자 결정:
//    「편집 화면은 숨김(퇴사 처리)만, 복구·영구 삭제는 전부 휴지통」). 소속·직급(org:true)은 trashGet 이 아니라 직급·소속 화면의
//    조회(orgTitleGet) 회신에서 온다(__trOrg) · 복구는 그 화면이 쓰던 명령 그대로(unitSetActive · titleSetActive) · **영구 삭제 없음**
//    (지난 기록이 그 이름을 가리킨다 — 지우려면 호스트 명령을 새로 지어야 한다 · 범위 밖). note = 탭 안내 한 줄(#trNote).
const TR_TABS = [
  { kind: 'project',  label: '과제',   key: 'projects',  refs: n => '편입 ' + n + '건', empty: trEmptyLabel('과제'),   scope: 'project' },
  { kind: 'user',     label: '구성원', key: 'users',     refs: n => '기록 ' + n + '건', empty: trEmptyLabel('구성원'), scope: 'user',
    note: '기록이 0건인 계정만 영구 삭제할 수 있습니다' },
  { kind: 'customer', label: '발주처', key: 'customers', refs: n => '과제 ' + n + '건', empty: trEmptyLabel('발주처'), scope: 'project' },
  { kind: 'section',  label: '구분',   key: 'sections',  refs: n => '과제 ' + n + '건', empty: trEmptyLabel('구분'),   scope: 'project' },
  { kind: 'status',   label: '상태',   key: 'statuses',  refs: n => '과제 ' + n + '건', empty: trEmptyLabel('상태'),   scope: 'project' },
  { kind: 'title',    label: '직급',   key: 'titles',    refs: n => '재직 ' + n + '명', empty: trEmptyLabel('직급'),   scope: 'user', org: true,
    note: '영구 삭제하지 않습니다' },
  { kind: 'unit',     label: '소속',   key: 'units',     refs: n => '재직 ' + n + '명', empty: trEmptyLabel('소속'),   scope: 'user', org: true,
    note: '영구 삭제하지 않습니다' },
];
const trTabDef = kind => TR_TABS.find(t => t.kind === kind) || TR_TABS[0];
const trOrgReady = () => !!(__trOrg && __trOrg.found && __trOrg.admin === true);   // 소속·직급을 받아 왔고 호스트가 관리자로 인정했다
const trRows = kind => { const t = trTabDef(kind); if(t.org) return trOrgRows(kind); const a = __trData ? __trData[t.key] : null; return Array.isArray(a) ? a : []; };
const trTabs = () => TR_TABS.filter(t => t.scope === __trScope);   // 이번에 연 문의 탭들 — 과제 쪽 넷 또는 사람 쪽 셋(구성원·소속·직급)
// 숨긴 소속·직급(M3) — 회신의 active === false 만, **호스트가 준 순서 그대로**(정렬·재묶음 없음). 휴지통 행 모양(key·name·sub·why)으로 옮긴다.
//   ★ 복구 규칙은 직급·소속 화면이 쓰던 그대로다: 상위 조직이 숨김이면 그 자식은 복구할 수 없다(트리에서 갈 곳이 없다 —
//     호스트도 같은 검사를 한다). 화면은 미리 끄고 **이유를 보이는 줄로** 낸다(why · deletable:false 줄 규칙과 같은 손).
function trOrgRows(kind){
  if(!trOrgReady()) return [];
  const units = Array.isArray(__trOrg.units) ? __trOrg.units : [];
  if(kind === 'unit'){
    return units.filter(u => u && u.active === false).map(u => {
      const p = (u.parentId != null) ? units.find(x => x && String(x.orgId) === String(u.parentId)) : null;
      return { key: String(u.orgId), name: String(u.name || ''), refs: Number(u.users) || 0, deletable: false,
               sub: p ? '상위: ' + String(p.name || '') : '', why: (p && p.active === false) ? '상위 조직을 먼저 복구하세요' : '' };
    });
  }
  const titles = Array.isArray(__trOrg.titles) ? __trOrg.titles : [];
  return titles.filter(t => t && t.active === false && String(t.name || '') && t.titleId != null)
    .map(t => ({ key: String(t.titleId), name: String(t.name), refs: Number(t.users) || 0, deletable: false, sub: '', why: '' }));
}

// 탭 + 목록 렌더 — innerHTML 금지. 관리자가 아니면 **행도 컨트롤도 탭도 만들지 않는다**(숨김이 아니라 부재).
//   ★ 안내 한 줄은 남긴다: 관리자에서 내려간 사람에게 빈 화면은 '고장'으로 보인다(uaRender 와 같은 이유).
//   ★ 행은 눌리지 않는다(평범한 div) — 이 화면의 동작은 오른쪽 버튼 둘뿐이다.
function trRender(){
  const tabs = document.getElementById('trTabs');
  const list = document.getElementById('trList');
  if(!tabs || !list) return;
  const empty = document.getElementById('trEmpty');
  const sc = document.getElementById('trScope');
  //  ★ 탭 줄을 통째로 다시 만든다 = 탭에 있던 포커스가 body 로 떨어진다(키보드로 탭을 옮기면 그다음
  //    화살표키가 먹지 않았다 · 2026-09-10). 다시 그린 뒤 같은 자리로 되돌린다.
  const hadFocus = tabs.contains(document.activeElement);
  //  ★ 목록도 통째로 다시 만든다 — 그래서 **보던 자리와 쥐고 있던 버튼을 지역 변수로 들었다 놓는다**
  //    (2026-09-14 적대 검토 W2 · uaRender 와 같은 한 벌). 이 렌더가 도는 셋 중 '탭을 바꿨다'만이
  //    맨 위를 뜻하고, 나머지 둘 — 특히 **복구·삭제 회신**(trAfterWrite → trSeat → trRender) — 은 관리자가
  //    보던 자리 그대로여야 한다: 한 건 복구할 때마다 목록이 맨 위로 튀면 다음 대상을 매번 다시 찾아야 한다.
  //    맨 위로 보낼 줄 아는 것은 **탭을 바꾼 그 손**이다(아래 탭 버튼 · tablistRoving → trListTop).
  //  ★ 지역 변수라 렌더와 렌더 사이에 남지 않는다 — 옛 __trShown·__trKeepBtn 처럼 '직전 화면'을 들고
  //    다니다 열쇠로 대조하는 표가 아니다. 잠금 켜기·끄기는 이제 여기를 돌리지도 않는다(trSyncControls).
  const keepTop = list.scrollTop;
  const act = document.activeElement;
  const keepOp = (act && act.dataset && list.contains(act)) ? String(act.dataset.top || '') : '';
  const keepKey = keepOp ? String(act.dataset.tkey || '') : '';
  while(tabs.firstChild) tabs.removeChild(tabs.firstChild);
  while(list.firstChild) list.removeChild(list.firstChild);
  //  ★ 이번에 연 문이 보여 줄 탭들 — 과제 쪽은 넷, 퇴사자 쪽은 하나다(__trScope).
  //    하나뿐이면 탭 줄 자체를 그리지 않는다: 고를 것이 없는데 탭을 그리면 화면이 없는 선택지를 가리킨다.
  const tabDefs = trTabs(); const multi = tabDefs.length > 1;
  //  ★ 클래스도 관리자일 때만 붙인다(uaAdminBar 와 같은 관례) — 빈 자리에 탭 밑줄만 남는 꼴을 피한다.
  //    role 도 같다: 탭이 하나도 없는데 tablist 라고 하면 보조기술에 없는 구조를 알린다.
  tabs.className = (__trAdmin && multi) ? 'tabs' : '';
  if(__trAdmin && multi){ tabs.setAttribute('role', 'tablist'); list.setAttribute('role', 'tabpanel'); }
  else { tabs.removeAttribute('role'); list.removeAttribute('role'); }
  const note = document.getElementById('trNote');
  if(!__trAdmin){
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    //  ★ 호스트가 사유를 실어 보내면 그것을 쓴다(비활성·미등록 계정은 '관리자가 아니다'와 이유가 다르다).
    //    화면이 다시 쓰지 않는다 — 다시 쓰면 무엇을 고쳐야 하는지가 사라진다(trAfterWrite 와 같은 규칙).
    const why = (__trData && __trData.msg) ? String(__trData.msg) : '관리자만 사용할 수 있습니다.';
    d.textContent = why;
    list.appendChild(d);
    if(empty) empty.classList.add('hidden');
    if(note) note.classList.add('hidden');
    if(sc) sc.textContent = why;
    return;
  }
  let total = 0;
  for(const t of trTabs()) total += trRows(t.kind).length;
  //  사람 쪽 부제는 세 탭을 한 줄로 센다(M3) — 소속·직급은 받아 온 뒤에만 숫자다(그 전에는 '…').
  if(sc) sc.textContent = (__trScope === 'user')
    ? ('퇴사 처리한 구성원 ' + trRows('user').length + '명, 숨긴 직급 ' + (trOrgReady() ? trRows('title').length : '…') + '개, 숨긴 소속 '
       + (trOrgReady() ? trRows('unit').length : '…') + '개')
    : ('숨긴 항목 ' + total + '건');
  //  탭 — 과제 쪽은 넷(과제·발주처·구분·상태), 퇴사자 쪽은 하나라 탭 줄을 그리지 않는다. 건수 배지를 함께 낸다.
  //  '어느 표에 뭐가 남아 있나'를 탭을 눌러 보며 찾게 하지 않는다.
  if(multi){
  for(const t of trTabs()){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = (t.kind === __trTab) ? 'tab on' : 'tab';
    b.dataset.trtab = t.kind;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', t.kind === __trTab ? 'true' : 'false');
    b.tabIndex = (t.kind === __trTab) ? 0 : -1;   // roving tabindex — 탭 줄 전체가 Tab 한 번으로 지나간다(APG)
    b.textContent = t.label;
    const n = document.createElement('span');
    //  소속·직급 수는 받아 온 뒤에만 숫자다 — 그 전의 0 은 '없다'로 읽힌다(모르면 —).
    n.className = 'badge badge-git'; n.textContent = (t.org && !trOrgReady()) ? '-' : String(trRows(t.kind).length);
    b.appendChild(n);
    //  ★ 탭을 바꾸면 **보이는 목록이 통째로 다른 것**이 된다 — 그래서 맨 위에서 연다(2026-09-14 W2).
    //    렌더는 자기가 왜 불렸는지 모르므로 그 사실은 여기서 말한다(누른 손이 곧 그 답이다).
    b.addEventListener('click', () => { __trTab = t.kind; trRender(); trListTop(); });
    tabs.appendChild(b);
  }
  }
  //  ★ 다시 그리기 전에 탭 줄 안에 있던 포커스를 **지금 선택된 탭**으로 되돌린다(위 hadFocus).
  if(hadFocus){
    const cur = tabs.querySelector('[data-trtab="' + __trTab + '"]');
    if(cur) try{ cur.focus(); }catch(_){}
  }
  const def = trTabDef(__trTab), arr = trRows(__trTab);
  //  탭 안내 한 줄(M3) — 탭 표(TR_TABS.note)가 진다. 과제 쪽 탭에는 없다.
  if(note){ note.textContent = def.note || ''; note.classList.toggle('hidden', !def.note); }
  //  소속·직급을 아직 못 받았거나 못 읽었으면 목록 자리에 그 사정을 한 줄로 — 빈 목록('숨긴 소속이 없습니다')은 거짓말이다.
  if(def.org && !trOrgReady()){
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    d.textContent = !__trOrg ? '불러오는 중…'
      : String(__trOrg.msg || (__trOrg.found ? '관리자만 사용할 수 있습니다.' : '소속·직급을 불러오지 못했습니다. 잠시 후 다시 시도하세요.'));
    list.appendChild(d);
    if(empty) empty.classList.add('hidden');
    list.scrollTop = keepTop;
    return;
  }
  for(const it of arr){
    const key = String(it && it.key != null ? it.key : '');
    const nm = (it && it.name) ? String(it.name) : '-';
    const refs = Number(it && it.refs != null ? it.refs : 0) || 0;
    const row = document.createElement('div');
    row.className = 'mb-row';
    const head = document.createElement('div');
    const b1 = document.createElement('b'); b1.textContent = nm; head.appendChild(b1);
    //  참조 요약은 0 이면 내지 않는다 — '편입 0건'은 읽는 사람에게 아무것도 알려 주지 않는다.
    if(refs > 0){
      const rf = document.createElement('span');
      rf.className = 'git-opt'; rf.textContent = ' (' + def.refs(refs) + ')';
      head.appendChild(rf);
    }
    row.appendChild(head);
    const sub = document.createElement('div'); sub.className = 'set-hint'; sub.style.margin = '0';
    sub.textContent = (it && it.sub) ? String(it.sub) : '';
    row.appendChild(sub);
    //  ★ 사유(why)를 **보이는 줄**로 낸다(2026-09-10). 예전에는 꺼진 버튼의 title 에만 있었는데,
    //    Chromium 은 disabled 컨트롤에 툴팁을 띄우지 않는다 — 관리자는 '왜 안 눌리지'를 영영 알 수 없었다.
    //    title 은 그대로 둔다(마우스가 아닌 경로·기존 시험의 손잡이).
    const shownWhy = (it && it.deletable === false && it.why) ? String(it.why) : '';
    if(shownWhy){
      const wy = document.createElement('div');
      wy.className = 'set-hint'; wy.style.margin = '0';
      wy.dataset.trwhy = key;   // 시험이 잡는 손잡이(이름으로 셀렉터를 만들면 한글 이스케이프가 낀다)
      wy.textContent = shownWhy;
      row.appendChild(wy);
    }
    //  행과 버튼은 **형제**다(.mba-line 이 한 줄로 묶는다 — 「구성원 편집」과 같은 골격).
    //  ★ data-top / data-tkey 는 시험·루프가 잡을 손잡이다. 이름으로 셀렉터를 만들면 한글 이스케이프가 낀다.
    const act = document.createElement('div');
    act.className = 'mba-act';
    //  ★ 쓰기 왕복 중(__trSaving)이면 **끈 채로 그린다**(2026-09-11). 잠금을 나중에 노드에 칠하면,
    //    왕복 중에 도착한 휴지통 푸시가 목록을 다시 만드는 순간 잠금이 통째로 증발한다 —
    //    그 틈에 같은 영구 삭제를 두 번 누를 수 있다(되돌릴 수 없는 조작이다).
    const rb = document.createElement('button');
    rb.type = 'button'; rb.className = 'btn sm'; rb.textContent = '복구';
    rb.dataset.top = 'restore'; rb.dataset.tkey = key;
    //  ★ 소속·직급의 복구가 구조적으로 막혔으면(상위가 숨김) **끄고 이유를 붙인다** — data-troff 는 잠금(trSyncControls)이
    //    읽는 표식이다: 왕복 한 번이 '복구할 수 없음'을 뒤집지 않게(직급·소속 화면의 data-otoff 와 같은 손).
    const blocked = !!(def.org && it && it.why);
    if(blocked){ rb.dataset.troff = '1'; rb.title = String(it.why); }
    rb.disabled = blocked || __trSaving;
    rb.addEventListener('click', () => (def.org ? trOrgRestore(def.kind, key, nm) : trRestore(def.kind, key, nm)));
    act.appendChild(rb);
    //  소속·직급에는 영구 삭제가 없다(M3) — 버튼을 끈 채 두지 않고 **만들지 않는다**(안내 한 줄 #trNote 가 이유를 말한다).
    if(!def.org){
    const db = document.createElement('button');
    db.type = 'button'; db.className = 'btn sm danger'; db.textContent = '영구 삭제';
    db.dataset.top = 'delete'; db.dataset.tkey = key;
    //  ★ 지울 수 없으면 **끄고 사유를 붙인다**. 눌러 봐야 거부되는 버튼은 관리자에게 이유를 알려 주지 않는다.
    //    '지울 수 없음'과 '왕복 중'은 사유가 다르지만 결과는 같다 — 잠금은 한 식으로 정한다.
    //  판정은 호스트 힌트(deletable) 하나다. 화면이 따로 막는 코드 행은 없다(PROJECT-ADMIN-UX §1.4).
    const deletable = !!(it && it.deletable === true);
    if(!deletable && it && it.why) db.title = String(it.why);
    db.disabled = !deletable || __trSaving;
    db.addEventListener('click', () => trDelete(def.kind, key, nm, refs));
    act.appendChild(db);
    }
    const line = document.createElement('div');
    line.className = 'mba-line';
    //  ★ 행에도 열쇠를 단다(2026-09-11 R4-W4) — 잠금 동안 포커스가 물러난 곳이 **어느 행**인지는
    //    다음 렌더가 이 값으로 대조한다(data-top 은 달지 않는다: 버튼을 찾는 셀렉터에 행이 끼어든다).
    line.dataset.tkey = key;
    //  ★ 행 자체를 **포커스 받을 수 있게** 둔다(2026-09-11 R3-W2). 잠금이 걸린 첫 렌더는 버튼을 전부
    //    끈 채로 그리므로 되돌릴 곳이 없어 포커스가 body 로 떨어졌다 — 그러면 Tab 이 문서 처음부터
    //    다시 시작한다. 물러설 자리를 한 칸 마련해 둔다(탭 순서에는 끼지 않는다 = -1).
    line.tabIndex = -1;
    line.appendChild(row);
    line.appendChild(act);
    list.appendChild(line);
  }
  if(empty){ empty.textContent = def.empty; empty.classList.toggle('hidden', arr.length > 0); }
  //  ★ **보던 자리로 돌아온다**(위 머리말 · W2). 새 목록이 더 짧으면 브라우저가 알아서 접는다 —
  //    '맨 위'가 옳은 경우(탭 전환·관리자 뒤집힘)는 그것을 아는 쪽이 trListTop() 으로 말한다.
  list.scrollTop = keepTop;
  //  ★ 쥐고 있던 버튼이 **그 자리에 그대로 있으면** 포커스도 돌려준다(같은 종류·같은 열쇠). 그 항목이
  //    사라졌거나(방금 복구했다) 꺼져 있으면(왕복 중·지울 수 없음) 돌려주지 않는다.
  //    열쇠(tkey)는 DB 문자열이라 셀렉터로 짓지 않고 훑어서 맞춘다 — 이름으로 셀렉터를 지으면 이스케이프가 낀다.
  if(keepOp){
    for(const b of list.querySelectorAll('[data-top]')){
      if(b.dataset.top !== keepOp || String(b.dataset.tkey || '') !== keepKey) continue;
      if(!b.disabled) try{ b.focus(); }catch(_){}
      break;
    }
  }
}
// 목록을 맨 위로 — '보이는 것이 갈렸다'를 **아는 쪽**이 부른다(탭 전환 · 관리자 뒤집힘 · 화면 열기).
function trListTop(){ const l = document.getElementById('trList'); if(l) l.scrollTop = 0; }

// 회신 한 덩어리를 화면 상태로 옮긴다 — 첫 조회(openTrash)와 쓰기 회신(trSeat)이 **같은 함수**를 쓴다.
//   ★ 2026-09-14 이전에는 쓰기 뒤에 호스트가 목록을 **밀었고**(__applyTrash), 그 푸시도 이 함수로 들어왔다.
//     지금 목록이 화면에 닿는 길은 둘 다 회신이다(첫 조회의 data · 쓰기 회신의 trash · §11-30).
//   ★ 탭 위치는 유지한다(설계 §5.3) — 지우자마자 보던 자리에서 튕겨 나가면 다음 대상을 다시 찾아야 한다.
function trApplyData(d){
  //  ★ 관리자 여부가 **뒤집히면** 화면이 통째로 갈린다(목록 ↔ 안내 한 줄) — 그때만 맨 위다. 목록이 새로
  //    앉은 것만으로는 아니다: 그 길이 곧 복구·삭제 회신의 길이라, 보던 자리를 지켜야 한다(2026-09-14 W2).
  const wasAdmin = __trAdmin;
  __trData = d || null;
  __trAdmin = !!(d && d.admin === true);   // 관리자 여부는 **호스트가 정한 값**이다(화면이 판단하지 않는다)
  trRender();
  if(__trAdmin !== wasAdmin) trListTop();
}

// 조회 실패 — 목록 자리에 호스트가 준 사유를 그대로 놓는다(추측한 목록을 그리지 않는다 · uaFail 과 같다).
function trFail(msg){
  const tabs = document.getElementById('trTabs');
  if(tabs){ while(tabs.firstChild) tabs.removeChild(tabs.firstChild); tabs.className = ''; }
  const list = document.getElementById('trList');
  if(list){
    while(list.firstChild) list.removeChild(list.firstChild);
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    d.textContent = String(msg == null ? '' : msg);   // 호스트 문구도 textContent 로만
    list.appendChild(d);
  }
  const empty = document.getElementById('trEmpty'); if(empty) empty.classList.add('hidden');
  const note = document.getElementById('trNote'); if(note) note.classList.add('hidden');
  const sc = document.getElementById('trScope'); if(sc) sc.textContent = '휴지통을 확인할 수 없음';
}

// 진입점 — 열 때마다 trashGet 을 새로 부른다(캐시 금지: 낡은 목록은 이미 지운 것을 다시 지우게 한다).
// ★ 문이 둘이다(2026-09-18 사용자 결정 · TRASH-DELETE §5.0): 공식 과제 화면의 #offTrash 가 scope='project' 로,
//   「구성원 편집」의 #uaTrash 가 scope='user' 로 연다. 들어온 문이 **보이는 탭과 머리말**을 정한다(__trScope).
//   호스트는 그대로다 — trashGet 회신에는 여전히 다섯 목록이 전부 실려 온다. 고르는 일은 화면이 한다.
// ★ 모달은 회신을 기다리지 않고 먼저 연다(openUserAdmin 과 같은 이유) — 대신 '불러오는 중…'을 띄운다.
// ★ __trAdmin 을 먼저 비운다: 낡은 값이 남으면 회신 전 한 프레임 동안 [영구 삭제]가 번쩍인다.
async function openTrash(scope){
  if(__trBusy){ toast('불러오는 중입니다. 잠시 후 다시 시도하세요', 'warn'); return; }   // 재진입 가드 — 늦게 온 회신이 먼저 온 것을 덮지 않게. 조용히 삼키면 '버튼이 고장났다'가 된다(trSend/otSend 와 같은 문구).
  __trBusy = true;
  __trScope = (scope === 'user') ? 'user' : 'project';
  //  머리말은 두 문 모두 「휴지통」이다(ADMIN-HUB-3 M5 — 「퇴사자 휴지통」→「휴지통」). 어느 쪽인지는 탭(구성원·소속·직급 /
  //    과제·발주처·구분·상태)과 부제가, 관리 화면에서는 위치 줄(👥 사람 › / 📁 회사 과제 ›)이 말한다.
  { const h = document.getElementById('trTitle'); if(h) h.textContent = '휴지통'; }
  __trData = null; __trAdmin = false; __trTab = (__trScope === 'user') ? 'user' : 'project';
  //  소속·직급 덩어리(__trOrg)는 **사람 쪽 문에서만** 비우고 다시 읽는다 — 과제 쪽 문으로 열 때는 그대로 둔다
  //  (그 화면은 이것을 그리지 않는다 · 관리 화면 왼쪽의 사람 휴지통 개수가 그것을 읽는다: 회사 과제 휴지통을 보는 동안 줄지 않게).
  if(__trScope === 'user') __trOrg = null;
  //  ★ 지난번 왕복의 잠금이 남아 있으면 이 화면이 열자마자 잠긴 채로 선다(회신 없이 닫은 경우).
  //    왕복이 없으면 풀고, **아직 도는 중이면 풀지 않는다** — 그 왕복이 끝나는 자리가 풀 것이다.
  trSetSaving(__trSaving);
  //  ★ 이 한 줄이 **여는 순간의 유일한 렌더**다. 바로 위 trSetSaving 은 잠금만 그 자리에서 다시 걸 뿐
  //    목록을 그리지 않는다(2026-09-14) — 여기서 지우면 방금 비운 __trData·__trAdmin 이 화면에 닿지 않아
  //    **지난번에 열었던 목록**이 그대로 남는다(회신 전 한 프레임).
  trRender();
  trListTop();   // ★ 여는 순간은 언제나 맨 위다 — 지난번에 굴려 둔 자리가 남아 있으면 안 된다(W2)
  const sc = document.getElementById('trScope'); if(sc) sc.textContent = '불러오는 중…';
  const empty = document.getElementById('trEmpty'); if(empty) empty.classList.add('hidden');
  openModal('#trashModal');
  if(!HOST){ __trBusy = false; trFail('데스크톱 위젯에서만 동작합니다.'); return; }
  //  사람 쪽 문이면 소속·직급도 함께 읽는다(M3) — 기다리지 않는다: 늦게 와도 그 탭이 '불러오는 중…'에서 바뀔 뿐이다.
  if(__trScope === 'user') trLoadOrg();
  let r = null;
  try{ r = await hostRequest('trashGet', {}, 12000); }catch(_){ r = null; }
  __trBusy = false;
  //  회신 덩어리는 쓰기 회신의 목록(trSeat)과 **같은 모양**이다 — 호스트가 {ok,data} 로 감싸도 그대로 읽는다.
  const d = (r && r.data) ? r.data : r;
  if(!(d && d.found)){ trFail((d && d.msg) || (r && r.msg) || '휴지통을 불러오지 못했습니다. 잠시 후 다시 시도하세요.'); return; }
  trApplyData(d);
}

// 갱신 목록 한 덩어리를 앉힌다 — 쓰기 회신(trSend)의 `trash` 가 지나는 **한 길**이다.
//   ★ **돌려주는 값은 없다**(2026-09-18 · uaSeatRoster 와 같은 이유). 한때 '앉혔나'를 true/false 로
//     돌려줬는데 유일한 부르는 쪽(trAfterWrite)이 그 값을 읽지 않는다 — 문장은 호스트가 만들고,
//     목록이 안 실려 온 회신은 직전 화면을 그대로 두는 것이 곧 답이다. 아무도 읽지 않는 반환값은
//     "읽어도 되는 값"처럼 보여서 다음 사람이 '누가 이미 그렸나'를 되짚는 셈을 다시 짓게 한다.
//   ★ 옛날에는 부탁하지 않은 푸시(__applyTrash)도 이 문으로 들어왔다 — 그 방출부가 사라지면서 수신부도
//     함께 걷었다(2026-09-14 · §11-30). 앉히는 곳은 여전히 여기 하나다.
function trSeat(json){
  let d = null;
  try{ d = JSON.parse(String(json == null ? '' : json)); }catch(_){ d = null; }
  if(!(d && d.found)) return;   // 못 읽으면 직전 화면을 그대로 둔다(빈 화면보다 낡은 화면이 낫다)
  trApplyData(d);
}
// 복구·삭제 회신의 뒤처리 한 곳 — 두 조작이 같은 길을 쓴다.
//   ★ 문장을 **다시 쓰지 않는다**: 거부 사유(기록 n건·사용 중·이름 불일치)는 호스트가 사용자 문장으로
//     만들었다. 화면이 '처리하지 못했습니다'로 뭉개면 관리자는 무엇을 고쳐야 하는지 알 수 없다.
//   ★ 인력을 복구·삭제하면 **명부도 함께 바뀐다**(회신의 roster). 그 명부는 **여기서 앉히지 않는다** —
//     trSend 가 「구성원 편집」과 **같은 문**(uaSeatReply)으로 들여보낸다(2026-09-14 좌석 일원화).
//     규칙을 여기 한 벌 더 두면 '순서 편집 중에는 미뤄 둔다'가 휴지통 쪽에서만 빠지고, 관리자가 잡고 있던
//     순서가 남의 복구 한 번에 날아간다 — 그 규칙은 명부가 어디서 왔는가가 아니라 화면의 상태가 정한다.
function trAfterWrite(r){
  trSeat(r.trash);
  toast(r.msg || (r.ok ? '처리했습니다' : '처리하지 못했습니다'), r.ok ? 'success' : 'error');
}

// 복구 — 확인 한 번. 되돌릴 수 있는 조작이라 이름 입력까지 요구하지 않는다.
function trRestore(kind, key, name){
  confirmBox('복구', "'" + name + "' 을(를) 목록에 다시 표시합니다. 계속할까요?", '복구').then(async r => {
    if(r !== 'ok') return;
    const rep = await trSend({ cmd: 'trashRestore', kind: kind, key: key });
    if(rep) trAfterWrite(rep);
  });
}

/* ── 사람 휴지통의 소속·직급(ADMIN-HUB-3 M3) — 새 호스트 명령 없음 ──
   ★ 조회 = 직급·소속 화면과 같은 orgTitleGet · 복구 = 그 화면이 쓰던 unitSetActive/titleSetActive(active:true) 그대로다.
     권한 판정도 그대로 호스트가 요청 시점에 한다(회신 admin) — 화면은 미리 막지 않는다.
   ★ 쓰기 회신 { ok, msg, orgTitle } 의 갱신 목록이 이 탭에 닿는 길은 trSeatOrg 하나다(otSeat 와 같은 모양 · 같은 규칙:
     못 읽으면 직전 화면을 그대로 둔다). 직급·소속 화면을 이번 실행에 열었으면 그 화면의 덩어리도 같은 회신으로 맞춘다
     — 관리 화면의 개수(ahCount 'title'·'unit')가 그것을 읽는다. */
async function trLoadOrg(){
  let r = null;
  try{ r = await hostRequest('orgTitleGet', {}, 12000); }catch(_){ r = null; }
  if(__trScope !== 'user') return;   // 그 사이 과제 쪽 문으로 다시 열었다 — 남의 탭에 앉히지 않는다
  const d = (r && r.data) ? r.data : r;
  __trOrg = (d && d.found) ? d : { found: false, msg: String((d && d.msg) || (r && r.msg) || '소속·직급을 불러오지 못했습니다. 잠시 후 다시 시도하세요.') };
  if(__trData) trRender();   // 휴지통 조회가 아직이면 그쪽 회신(trApplyData)이 그린다 — 실패 화면(trFail)을 덮지도 않는다
}
function trSeatOrg(json){
  let d = null;
  try{ d = JSON.parse(String(json == null ? '' : json)); }catch(_){ d = null; }
  if(!(d && d.found)) return;
  __trOrg = d;
  if(__otData) otSeat(json);
  trRender();
}
// 소속·직급 복구 — 확인 한 번(휴지통의 다른 복구와 같은 손). 상위가 숨김이면 버튼이 꺼져 있다(trOrgRows 의 why).
function trOrgRestore(kind, key, name){
  confirmBox('복구', "'" + name + "' 을(를) 다시 씁니다. '직급·소속' 목록과 드롭다운에 돌아옵니다. 계속할까요?", '복구').then(async r => {
    if(r !== 'ok') return;
    const p = (kind === 'unit') ? { cmd: 'unitSetActive', orgId: Number(key), active: true }
                                : { cmd: 'titleSetActive', titleId: Number(key), active: true };
    const rep = await trSend(p);
    if(!rep) return;
    trSeatOrg(rep.orgTitle);
    toast(rep.msg || (rep.ok ? '복구했습니다' : '복구하지 못했습니다'), rep.ok ? 'success' : 'error');
    //  ★ 돌아온 소속·직급은 「구성원 편집」의 드롭다운 소스다 — 직급·소속 화면을 닫을 때와 **같은 뒤처리**(otAfterClose:
    //    「구성원 편집」이 열려 있으면 명부를 다시 받는다). 그 화면에서 복구하던 때와 결과가 같아야 한다.
    if(rep.ok) otAfterClose();
  });
}

// 영구 삭제 — 확인창에서 **이름을 그대로 입력**해야 버튼이 켜진다(설계 §5.2).
//   ★ 문장이 종류마다 다른 이유: 지운 뒤에 남는 것이 다르다. 과제는 편입한 사람의 화면에 '삭제된 과제'로
//     남고 일정·보고는 지워지지 않는다 — 그 사실을 모르고 지우면 '왜 아직 보이지'가 된다.
//   ★ 입력값은 **가공 없이** 보낸다(TRIM 도 하지 않는다). 이름에 공백이 있으면 공백까지 같아야 한다.
function trDelete(kind, key, name, refs){
  const n = Number(refs) || 0;
  const msg = kind === 'project'
    ? "'" + name + "' 과제를 DB 에서 영구 삭제합니다. 편입 중인 " + n + "명의 화면에는 '삭제된 과제'로 남고 일정·보고 기록은 지워지지 않습니다. 되돌릴 수 없습니다(백업으로만 복구). 과제명을 그대로 입력하세요."
    : kind === 'user'
      ? "'" + name + "' 계정을 DB 에서 영구 삭제합니다. 기록이 없는 계정입니다. 되돌릴 수 없습니다. 이름을 그대로 입력하세요."
      : "'" + name + "' 을(를) DB 에서 영구 삭제합니다. 쓰는 과제가 없습니다. 되돌릴 수 없습니다. 이름을 그대로 입력하세요.";
  confirmTyped(trTabDef(kind).label + ' 영구 삭제', msg, name, '영구 삭제').then(async r => {
    if(!r || r.ok !== true) return;
    //  ★ 입력값은 확인창이 **돌려준 것**(r.typed)을 그대로 보낸다 — 닫힌 창의 입력칸을 되읽으면 그 사이 다른 확인창이
    //    열려 칸이 비워졌을 수 있다(2026-09-23 §3.4-B). 가공(trim) 없음 — 호스트 대조(§3.4)와 글자까지 같아야 한다.
    const rep = await trSend({ cmd: 'trashDelete', kind: kind, key: key, confirm: r.typed });
    if(rep) trAfterWrite(rep);
  });
}

// 호스트 왕복 한 곳 — 복구·삭제가 같은 가드·같은 잠금을 쓴다(uaSend 와 같은 골격).
//   ★ includeInactive 를 함께 보낸다: 인력을 지우면 호스트가 곧바로 명부를 다시 읽어 회신에 실어 주는데,
//     그때 「퇴사자 보기」 상태를 모르면 「구성원 편집」 화면이 제멋대로 바뀐다.
//   ★ 여기에 __trAdmin 가드를 **두지 않는다.** 권한 판정은 호스트가 요청 시점에 한다(USER-LOGIN §3.3) —
//     화면이 미리 막으면 거부 사유가 화면 문장으로 바뀌어, 관문이 실제로 막는지 아무도 확인하지 못한다.
//   ★ 진행 중임을 **화면이 보여 준다**(2026-09-10). 예전에는 가드가 두 번째 클릭을 조용히 버리고 첫 요청도
//     아무 표시가 없어서, 관리자에게는 [영구 삭제]가 먹지 않는 것처럼 보였다.
//   ★ 이것은 **왕복**이다(2026-09-14 · uaSend 와 같은 규약) — 회신 { ok, msg, trash, roster } 가 부르는 쪽의
//     Promise 로 돌아온다. 그래서 '어느 항목의 회신인가'를 표로 가릴 필요가 없다: 그 버튼의 클로저가 곧 답이다.
//   ★ 돌려주는 값이 null 이면 **보내지 못했다**(위젯이 아니거나 이미 다른 쓰기가 도는 중).
async function trSend(payload){
  if(!HOST){ toast('데스크톱 위젯에서만 동작합니다', 'warn'); return null; }
  if(__trSaving){ toast('이전 요청을 처리 중입니다. 잠시 후 다시 시도하세요', 'warn'); return null; }   // 조용히 버리지 않는다
  const cmd = String((payload && payload.cmd) || '');
  trSetSaving(true);
  //  ★ 기한 30초 — uaSend 와 **같은 값**이다(그 머리말에 근거가 있다). 휴지통 쪽은 DB 를 한 번 더 만진다
  //    (쓰기 → 휴지통 재조회 → 인력이면 명부까지)라, 오히려 여기가 더 늦게 끝난다(2026-09-14 W4).
  const r = await hostRequest(cmd, Object.assign({ includeInactive: __uaInactive }, payload), 30000);
  trSetSaving(false);   // 잠금을 푸는 곳은 여기 하나다(행 버튼은 그때 다시 그려진다)
  //  ★ 인력 복구·삭제의 명부는 「구성원 편집」과 **같은 문**을 지난다(uaSeatReply) — 순서 편집 중이면
  //    미뤄 두고 막대가 말한다. 휴지통이 자기 사본을 들면 그 규칙이 한쪽에서만 빠진다.
  //  ★ 문장도 **같은 곳**에서 나온다(hostWriteMsg) — 거부와 '회신 없음'을 가르는 규칙이 두 벌이면
  //    한쪽만 낡는다. 영구 삭제는 되돌릴 수 없는 조작이라, '모른다'를 '실패'로 말하면 특히 나쁘다(W4).
  //  orgTitle — 소속·직급 복구(M3)의 갱신 목록. 휴지통 명령의 회신에는 없다(빈 문자열).
  const rep = { ok: !!(r && r.ok), msg: hostWriteMsg(r),
                trash: String((r && r.trash) || ''), roster: String((r && r.roster) || ''), orgTitle: String((r && r.orgTitle) || '') };
  uaSeatReply(rep.roster, cmd);
  return rep;
}
// 휴지통 목록의 컨트롤 상태를 **그 자리에서** 다시 정한다 — 목록을 다시 그리지 않는다(uaSyncControls 와 같다).
//   ★ 규칙은 렌더(trRender)와 **같은 한 벌**이다: 쓰기 왕복 중(__trSaving)이면 전부 꺼지고, [영구 삭제]는
//     지울 수 없는 항목이면(deletable!==true) 잠금과 무관하게 꺼진 채다. 그 판정을 여기 따로 적어 두지 않고
//     **목록 데이터에서 다시 읽는다** — 적어 두면 둘이 갈려, 잠금 한 번이 '지울 수 없음'을 뒤집는다.
//   ★ 두 곳이 같은 값을 보므로 왕복 중에 도착한 푸시가 목록을 통째로 다시 만들어도 잠금이 증발하지 않는다.
function trSyncControls(){
  const list = document.getElementById('trList'); if(!list) return;
  const rows = trRows(__trTab);
  const deletable = key => {
    const it = rows.find(x => x && String(x.key != null ? x.key : '') === String(key));
    return !!(it && it.deletable === true);
  };
  for(const b of list.querySelectorAll('[data-top]')){
    //  data-troff — 렌더가 달아 둔 구조적 잠금(소속·직급: 상위가 숨김이라 복구할 수 없다 · M3). 잠금이 풀려도 꺼진 채다.
    lockLineBtn(b, __trSaving || b.dataset.troff === '1' || (b.dataset.top === 'delete' && !deletable(b.dataset.tkey)));
  }
}
// 휴지통 쓰기 잠금 한 곳 — overlay dataset.busy(닫기 차단) + 컨트롤 잠금(uaSetSaving·offEdSetBusy 와 같은 장치).
//   ★ 잠금 때문에 목록을 **다시 만들지 않는다**(2026-09-14 군더더기 걷기 2단계). 옛 판은 잠금을 렌더로만
//     반영했고(2026-09-11), 그래서 쓰기 한 번에 목록이 여러 번 새로 만들어져 스크롤과 포커스를 잃었다 —
//     '바뀔 때만 그린다'(changed)도, 자리·포커스를 되돌리는 한 벌도 전부 그 비용을 줄이려던 장치다.
//     줄일 것이 아니라 없앨 것이었다: 지금 서 있는 노드를 그 자리에서 끈다(trSyncControls).
//   ★ 그래도 **렌더는 여전히 __trSaving 을 보고 그린다** — 왕복 중에 푸시가 목록을 새로 만들어도 잠금이
//     따라온다. 두 겹이 같은 값을 보므로 어느 쪽도 남의 판단을 되짚지 않는다.
//   ★ 워치독은 **없다**(2026-09-14 · uaSetSaving 과 같은 이유). 잠금을 푸는 자리는 왕복이 끝나는 곳 하나뿐이고,
//     회신이 영영 안 오는 경우는 hostRequest 의 타임아웃(30초)이 실패 회신으로 바꿔 풀어 준다.
function trSetSaving(on){
  __trSaving = !!on;
  const ov = document.getElementById('trashModal');
  if(ov){ if(on) ov.dataset.busy = '1'; else delete ov.dataset.busy; }
  trSyncControls();
}

/* ---------- 「⚙ 관리」 화면(관리자 허브) — docs/ADMIN-HUB.md H1–H13 ----------
   관리 기능(구성원 · 직급·소속 · 사람 휴지통 · 공식 과제 · 발주처 · 구분·상태 · 회사 과제 휴지통)을 한 화면으로 모은다. 입구는 둘 —
   ① ⋯ 메뉴의 「⚙ 관리」(관리자 · ADMIN-HUB-2 J1) ③ 「🏷️ 내 과제」의 「⚙ 공식 과제 편집은 관리에서 ›」(관리자).
   (② 사용자 정보의 「⚙ 관리」 카드는 J5 로 없앴고, ☰(위젯 창 설정)에는 두지 않는다 — J2.)
   툴바에는 두지 않는다(2026-10-02 결정 — 관리자 1~2명이 가끔 쓴다).
   ★★ H4 — **도킹**: 오른쪽 내용은 새로 만든 화면이 아니라 **지금 있는 모달 그 자체**다. 항목을 고르면 그 모달의 열기 함수
     (openUserAdmin · openOrgTitle · openTrash · openOfficialModal · openCustomerModal · openCodeModal)를 그대로 부르고,
     openModal 이 ahRouteOpen 으로 받아 그 오버레이 노드를 #ahSlot 안으로 **옮긴다**(.docked). 기능·문구·검사·호스트 명령이
     한 글자도 갈라지지 않고(같은 함수 · 같은 DOM · 같은 id), 시험·루프의 선택자(#userAdminModal #uaList …)가 그대로 산다.
     ✗ 위치만 칸 위에 맞춰 띄우는 방식은 버렸다 — 창 크기 조절·좁은 창·스크롤마다 좌표를 다시 재야 하고, 그 창은 여전히
       body 의 형제라 Tab 순서·포커스 트랩이 관리 화면과 갈린다. 옮기면 칸 크기를 CSS 가 그대로 따라간다.
     ✗ 내용을 복제해 다시 그리는 방식도 버렸다 — 같은 화면이 두 벌이면 한쪽이 반드시 낡는다(이 저장소의 일관된 규칙).
   ★ 도킹된 창은 모달 스택(_modalStack)에 오르지 않는다(setupModalA11y 의 감시가 .docked 를 건너뛴다) — 스택 맨 위는 관리
     화면 하나라 Tab 트랩·Esc·포커스 복귀가 관리 화면 기준으로 돈다. 그 창의 닫기 길(×·[닫기]·Esc·closeModal)은 전부
     관리 화면 닫기로 간다(closeOverlay). 관리 화면을 닫으면 도킹 창은 원래 자리(주석 표지)로 돌아가 단독 모달로 되돌아온다.
   ★ inert(H12 — 2026-10-02 사람 고르기에서 실측한 함정: 옮긴 요소가 새 부모의 inert 를 물려받았다): _updateInert 는 body 의
     직계 자식 중 .overlay 가 **아닌** 것만 잠근다. 도킹 창의 새 부모는 관리 화면(.overlay)이라 잠기지 않고, 되돌아가는
     자리도 body 직계 .overlay 다 — 어느 쪽에서도 inert 를 물려받지 않는다. ⋯ 메뉴(#moreMenu · #appSurface 안)는 관리 화면을 열기 **전에** 닫는다(ahOpenFromMore).
   ★ 권한은 여기서 판정하지 않는다(H13). ahIsAdmin 은 **입구를 보일지**만 정한다(edit_role=admin 으로 확인된 때만 — 모르면 숨김).
     각 화면의 조회·쓰기는 지금처럼 호스트가 요청 시점에 판정하고, 관리자가 아니면 그 화면이 호스트의 거절 한 줄을 보인다.
     확인 출처는 기존 읽기 명령 userInfoGet 하나다(「사용자 정보」를 열 때 · ⋯ 에 손이 갈 때·열 때 · 관리 화면을 열 때) + 그 결과를
     이 PC·계정별로 기억(tc_adminSeen:<login> — 다음 실행의 ☰ 를 위해서. 회신이 관리자 아님이면 지운다).
   ★ 개수(H2)는 이미 알고 있을 때만 — 이번 실행에서 그 화면이 받아 온 회신·부팅 때 받은 카탈로그. 개수를 얻으려고 묻지 않는다. */
//  ★ ADMIN-HUB-4 N4(2026-10-06) — 직급·소속 · 구분·상태를 한 항목(탭)으로 합치지 않고 **각각** 왼쪽 항목으로 둔다:
//    👥 사람 = 구성원 · 직급 · 소속 · 휴지통 / 📁 회사 과제 = 공식 과제 · 발주처 · 구분 · 상태 · 휴지통.
//    두 항목이 같은 모달을 도킹한다(직급·소속 = #orgTitleModal · 구분·상태 = #codeModal) — 그 탭으로 열고, 도킹 중엔 모달 안 전환을 숨긴다.
const AH_GROUPS = [
  { id: 'people', t: '사람',      items: ['members', 'title', 'unit', 'gone'] },
  { id: 'proj', t: '회사 과제', items: ['projects', 'cust', 'section', 'status', 'trash'] },
  //  🗓 일정 = 모든 사용자가 쓰는 공용 목록(2026-10-21 SHARED-ROOMS 가안). 지금은 회의실 하나다.
  { id: 'sched', t: '일정',      items: ['rooms'] },
  //  알림 = 관리자 전체 메시지(docs/NOTIFY-BELL.md 8.4)
  { id: 'notice', t: '알림',      items: ['broadcast'] },
];
//  항목 → 여는 길(관리 화면 몫). 항목 메타(AH_ITEMS: 제목, 도킹할 창, 탭)는 메인 창의 adminWinOpen 도 읽어 공통이고,
//    여는 함수는 관리 화면에만 있다(docs/WEB-SPLIT.md 3.B). 고르기(ahSelect)와 관문 회복(adminWinReload)이 이 표로 연다.
const AH_OPEN = {
  members:   () => openUserAdmin(),
  title:     () => openOrgTitle('title'),
  unit:      () => openOrgTitle('unit'),
  gone:      () => openTrash('user'),
  projects:  () => openOfficialModal(),
  cust:      () => ahPress('offCustMgr'),
  section:   () => ahPress('offCodeMgr'),
  status:    () => offEditGuard(() => openCodeModal('status')),
  trash:     () => ahPress('offTrash'),
  rooms:     () => openRoomAdmin(),
  broadcast: () => openBroadcast(),
};
//  묶음 → 그 묶음 버튼(role=tab)의 id. 오른쪽 칸(tabpanel)의 이름표가 이 버튼이다.
const AH_GRP_TAB = { people: 'ahGrpPeople', proj: 'ahGrpProj', sched: 'ahGrpSched', notice: 'ahGrpNotice' };
const AH_DOCK_OV  = new Set(['userAdminModal', 'orgTitleModal', 'trashModal', 'officialModal', 'customerModal', 'codeModal', 'roomAdminModal', 'bcModal']);
const AH_ENTRY_OV = new Set(['userModal', 'categoryModal', 'officialModal']);   // 관리 화면을 열면 닫히는 입구 창(겹치지 않는다)
const __ah = { item: null, docked: null };

const ahHub = () => document.getElementById('adminHub');
function ahPress(id){ const b = document.getElementById(id); if(b) b.click(); }
const ahGroupOf = item => AH_GROUPS.find(g => g.items.includes(item)) || AH_GROUPS[0];
//  오버레이 → 항목. 휴지통은 한 창이 두 항목이다 — 들어온 문(__trScope)이 정한다(퇴사자 = 'user').
function ahItemOfOv(ov){
  const id = ov && ov.id;
  if(!id || !AH_DOCK_OV.has(id)) return null;
  if(id === 'trashModal') return (__trScope === 'user') ? 'gone' : 'trash';
  if(id === 'orgTitleModal') return (__otTab === 'unit') ? 'unit' : 'title';     // 한 창이 두 항목(N4) — 열린 탭이 정한다
  if(id === 'codeModal') return (codeKind === 'status') ? 'status' : 'section';
  return Object.keys(AH_ITEMS).find(k => AH_ITEMS[k].ov === id) || null;
}
//  이번 실행에서 호스트가 알려 준 관리자 여부(true · false) — 모르면 null. ★ 기억(tc_adminSeen)은 입구를 **보일지**의 힌트일 뿐
//    관리 화면을 열 근거가 아니다: 낡을 수 있다(권한이 내려간 뒤 첫 실행).
function ahRoleNow(){ const me = ahMe(); return (me && __ahRole.login === me && __ahRole.admin !== null) ? (__ahRole.admin === true) : null; }
const AH_DENY_MSG = '관리자만 사용할 수 있습니다';

/* ── 기억(H5) — 이 PC · 계정별. 이상값은 구성원 ── */
function ahKey(sfx){ return 'tc_adminLast:' + (ahMe() || '-') + (sfx ? ':' + sfx : ''); }
function ahLast(){ let v = null; try{ v = localStorage.getItem(ahKey()); }catch(_){} return ahHasItem(v) ? ahItemId(v) : 'members'; }   // 옛 값(orgtitle·codes)은 별칭으로(N5)
function ahLastIn(gid){
  const g = AH_GROUPS.find(x => x.id === gid) || AH_GROUPS[0];
  let v = null; try{ v = localStorage.getItem(ahKey(g.id)); }catch(_){}
  v = ahItemId(v);
  return g.items.includes(v) ? v : g.items[0];
}
function ahRemember(item){ try{ localStorage.setItem(ahKey(), item); localStorage.setItem(ahKey(ahGroupOf(item).id), item); }catch(_){} }

/* ── 개수(H2) — 이미 아는 값만. 모르면 빈칸 ── */
function ahCount(item){
  switch(item){
    case 'members':  return (__uaAdmin && __uaMembers.length) ? __uaMembers.filter(m => !(m && m.isActive === false)).length + '명' : '';
    //  직급 · 소속 — 이번 실행에서 직급·소속 화면이 받아 온 회신(__otData)이 있을 때만(N4 · 새 조회 금지)
    case 'title':    return otAdmin() ? String(otTitles().filter(t => t && t.active !== false).length) : '';
    case 'unit':     return otAdmin() ? String(otUnits().filter(u => u && u.active !== false).length) : '';
    //  사람 휴지통 = 구성원 · 소속 · 직급 세 탭의 합(M3) — 회사 과제 휴지통과 같은 꼴(숫자만). 소속·직급은 받아 온 때만 더한다.
    case 'gone':     return (__trAdmin && __trData) ? String(['user', 'unit', 'title'].reduce((a, k) => a + trRows(k).length, 0)) : '';
    case 'projects': return (HOST && dbOnline) ? dbCatalog.length + '건' : '';
    case 'cust':     return (HOST && dbOnline && dbCustomers.length) ? String(dbCustomers.length) : '';
    case 'section':  return (HOST && dbOnline && offSections.length) ? String(offSections.length) : '';   // 부팅 때 받은 코드 목록(loadCodes)
    case 'status':   return (HOST && dbOnline && offStatuses.length) ? String(offStatuses.length) : '';
    case 'trash':    return (__trAdmin && __trData) ? String(['project', 'customer', 'section', 'status'].reduce((a, k) => a + trRows(k).length, 0)) : '';
    //  회의실: 관리 화면이 받아 온 목록(raLoaded)이 있으면 그것, 없으면 부팅 때 받은 장소 칸 목록(loadCodes)
    case 'rooms':    return raLoaded ? String(raList.length) : (HOST && dbOnline && sharedRooms.length) ? String(sharedRooms.length) : '';
    case 'broadcast': return BC.loaded ? String(BC.rows.length) : '';   // 이번 실행에서 받아 온 보낸 목록(최근 100건)
  }
  return '';
}
//  도킹 창의 아래 줄이 [닫기] 하나뿐이면(휴지통 · 비관리자 구성원 편집) 그 줄을 접는다 — 숨긴 [닫기] 만 남은 빈 띠가 된다.
//   내용(버튼·안내문)이 회신 뒤에 생기기도 하므로(#uaFoot 의 「＋ 직원 등록」) 칸 감시가 다시 부른다.
function ahSyncFoot(){
  const ov = __ah.docked; if(!ov) return;
  const f = ov.querySelector('.modal-foot'); if(!f) return;
  const has = [...f.children].some(ch => !ch.classList.contains('spacer') && !ch.hasAttribute('data-close')
    && (String(ch.textContent || '').trim() || ch.querySelector('button,input,select')));
  f.classList.toggle('ah-foot-empty', !has);
}
function ahCounts(){
  __ahCountT = 0;
  ahSyncFoot();
  for(const k of Object.keys(AH_ITEMS)){ const n = document.getElementById('ahN' + k); if(n) n.textContent = ahCount(k); }
  ahFillSel();
}
//  좁은 창의 고르기 상자 — 지금 묶음의 항목만(H11). 이름은 정적 문자열 · 개수는 숫자 — 그래도 textContent 로.
function ahFillSel(){
  const sel = document.getElementById('ahSel'); if(!sel) return;
  const g = ahGroupOf(__ah.item);
  while(sel.firstChild) sel.removeChild(sel.firstChild);
  for(const k of g.items){
    const o = document.createElement('option'); const it = AH_ITEMS[k], n = ahCount(k);
    o.value = k; o.textContent = it.t + (n ? ' (' + n + ')' : '');
    if(k === __ah.item) o.selected = true;
    sel.appendChild(o);
  }
}

/* ── 선택 표시(H1·H3) — 묶음 버튼 · 왼쪽 목록 · 위치 줄 · 기억 ── */
function ahMark(item){
  if(!AH_ITEMS[item]) return;
  __ah.item = item;
  const g = ahGroupOf(item), it = AH_ITEMS[item];
  document.querySelectorAll('#ahSeg [data-ahgrp]').forEach(b => {
    const on = b.dataset.ahgrp === g.id;
    b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
  });
  const body = document.getElementById('ahBody'); if(body) body.setAttribute('aria-labelledby', AH_GRP_TAB[g.id] || 'ahGrpPeople');
  document.querySelectorAll('#ahNav [data-ahnavgrp]').forEach(d => d.classList.toggle('hidden', d.dataset.ahnavgrp !== g.id));
  document.querySelectorAll('#ahNav [data-ahitem]').forEach(b => {
    const on = b.dataset.ahitem === item;
    b.classList.toggle('on', on); b.tabIndex = on ? 0 : -1;
    if(on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  });
  const w = document.getElementById('ahWhere');
  if(w){
    while(w.firstChild) w.removeChild(w.firstChild);
    w.appendChild(document.createTextNode(g.t + ' ›'));
    const b = document.createElement('b'); b.textContent = it.t; w.appendChild(b);
  }
  ahFillSel();
  ahRemember(item);
}
function ahSyncEmpty(){ const e = document.getElementById('ahEmpty'); if(e) e.classList.toggle('hidden', !!__ah.docked); }
//  열 때·옮길 때의 포커스 자리(H12) — 넓은 창 = 고른 항목 버튼 · 좁은 창(목록이 숨었다) = 고르기 상자.
function ahFocusTarget(){
  const nav = document.getElementById('ahNav');
  let narrow = false; try{ narrow = !!nav && window.getComputedStyle(nav).display === 'none'; }catch(_){ narrow = false; }
  const on = document.querySelector('#ahNav .ah-navgrp:not(.hidden) [data-ahitem].on');
  return (!narrow && on) ? on : document.getElementById('ahSel');
}
function ahFocusNav(){ const t = ahFocusTarget(); if(t){ try{ t.focus({ preventScroll: true }); }catch(_){ try{ t.focus(); }catch(__){} } } }

/* ── 도킹(H4) ── */
//  openModal 의 첫 판정. true = 여기서 처리했다(도킹했다 / 관리 화면으로 돌렸다) · false = 지금처럼 단독으로 연다.
function ahRouteOpen(ov){
  if(!ov || ov.id === 'adminHub' || PEER) return false;
  const item = ahItemOfOv(ov); if(!item) return false;
  const hub = ahHub(); if(!hub) return false;
  if(isOverlayOpen(hub)){ ahDock(ov); return true; }
  //  관리 화면이 닫혔는데 아직 칸 안에 남은 창(닫기 길을 거치지 않고 .hidden 만 붙인 경우 — 루프의 closeAll 등)은 먼저 제자리로.
  if(__ah.docked === ov) ahUndock();
  //  ★ (H9 의 「찾아보기 창 하단 관리 버튼 → 관리 화면」 경로는 없앴다 — J3: 찾아보기 창에는 그 버튼이 서지 않는다.
  //    관리 화면 안의 공식 과제(도킹)에서는 위 isOverlayOpen(hub) 갈래가 도킹으로 받는다.)
  return false;
}
function ahDock(ov){
  const slot = document.getElementById('ahSlot'); if(!slot || !ov) return;
  const item = ahItemOfOv(ov) || __ah.item;
  const old = __ah.docked, ae = document.activeElement;
  const focusWasIn = !!(old && old !== ov && ae && old.contains(ae));   // 도킹 창 안의 버튼(#uaOrgTitle 등)이 항목을 바꿨다
  if(old && old !== ov) ahUndock();
  //  단독으로 떠 있던 창이면 스택에서 조용히 뺀다 — 도킹 창은 스택에 없다(감시가 .docked 를 건너뛰므로 여기서 직접).
  const si = _modalStack.findIndex(s => s.ov === ov);
  if(si >= 0){ _modalStack.splice(si, 1); _updateInert(); }
  if(__ah.docked !== ov){
    const home = document.createComment(' ah-home:' + ov.id + ' ');   // 돌아갈 자리 — 형제 순서가 곧 쌓임 순서다
    ov.parentNode.insertBefore(home, ov);
    ov.__ahHome = home;
    ov.classList.add('docked');   // ★ hidden 을 떼기 **전에** — 감시(MutationObserver)가 이 열림을 스택에 올리지 않게
    const m = ov.querySelector('.modal'); if(m){ m.setAttribute('role', 'region'); m.removeAttribute('aria-modal'); }   // 대화상자 안의 대화상자가 아니다
    slot.appendChild(ov);
    __ah.docked = ov;
  }
  if(ov.__closeTimer){ clearTimeout(ov.__closeTimer); ov.__closeTimer = null; }
  ov.classList.remove('closing'); ov.classList.remove('hidden');
  ahMark(item);
  ahHead(ov, item);
  ahSyncEmpty();
  if(focusWasIn) ahFocusNav();
  ahCounts();
}
//  도킹 중 머리 제목(N4) — 한 창이 두 항목인 창(직급·소속 · 구분·상태)은 머리를 그 항목 이름 하나로(「직급」…). 원문은 되돌린다.
function ahHead(ov, item){
  const h = ov && ov.querySelector('.modal-head h2'); if(!h) return;
  if(ov.__ahHead == null) ov.__ahHead = h.textContent;
  const it = AH_ITEMS[item];
  h.textContent = (it && it.tab) ? it.t : ov.__ahHead;
}
function ahUndock(){
  const ov = __ah.docked; if(!ov) return;
  __ah.docked = null;
  { const h = ov.querySelector('.modal-head h2'); if(h && ov.__ahHead != null){ h.textContent = ov.__ahHead; ov.__ahHead = null; } }   // 단독 모달은 원래 제목(「직급·소속 관리」 …)
  if(ov.__closeTimer){ clearTimeout(ov.__closeTimer); ov.__closeTimer = null; }
  ov.classList.remove('closing');
  ov.classList.add('hidden');      // ★ docked 를 떼기 **전에** 숨긴다 — 감시가 '열린 단독 창'으로 읽어 스택에 올리지 않게
  ov.classList.remove('docked');
  const m = ov.querySelector('.modal'); if(m){ m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); }
  const ft = ov.querySelector('.modal-foot.ah-foot-empty'); if(ft) ft.classList.remove('ah-foot-empty');   // 단독 모달은 [닫기] 줄이 그대로 선다
  const home = ov.__ahHome; ov.__ahHome = null;
  if(home && home.parentNode){ home.parentNode.insertBefore(ov, home); home.parentNode.removeChild(home); }
  else document.body.appendChild(ov);
  if(ov.id === 'orgTitleModal'){ otAfterClose(); }   // 닫기 뒤처리(closeOverlay)와 같은 부수효과 — 「구성원 편집」이 열려 있으면 다시 읽는다
}
function ahAfterClose(){ ahUndock(); ahSyncEmpty(); }   // closeOverlay 의 페이드가 끝난 뒤(관리 화면이 다 사라진 뒤) — 내용이 먼저 빠지지 않게
//  입구 창을 페이드 없이 닫는다 — 관리 화면이 그 위에 한 프레임도 겹치지 않게(H4). 닫기 뒤처리는 closeOverlay 와 같다.
function ahCloseNow(ov){
  if(ov.__closeTimer){ clearTimeout(ov.__closeTimer); ov.__closeTimer = null; }
  ov.classList.remove('closing'); ov.classList.add('hidden');
  if(ov.id === 'orgTitleModal'){ otAfterClose(); }
}
//  openAdminHub 의 관리 창 몫: 관문, 틀, 도킹.
function ahOpenHub(item, opt){
  const hub = ahHub(); if(!hub) return;
  //  ★ 관문(2026-10-06 사용자 지적) — 관리자가 아니면 관리 화면의 **틀조차** 열지 않는다. 예전엔 관리자 판정을 입구(⋯ · 내 과제)의
  //    표시에만 걸어, 함수를 직접 부르면 비관리자에게도 틀(왼쪽 목록 · 개수 · 검색칸)이 서고 칸 안에 「관리자만…」이 두 번 찍혔다.
  //    · 이번 실행에서 관리자로 확인됨 → 지금처럼 연다 · 아님으로 확인됨 → 열지 않고 토스트 한 줄
  //    · 모름 → 기존 확인(ahProbe · userInfoGet)을 기다려 관리자일 때만 연다(아니면 같은 토스트). 권한 판정의 정본은 그래도 호스트다 —
  //      이 관문은 '틀을 보일지'만 정한다(각 화면의 조회·쓰기는 지금처럼 요청 시점에 호스트가 판정한다).
  //    이미 열려 있는 관리 화면 안의 항목 바꾸기는 아래 갈래(ahSelect/ahDock)다 — 열린 것은 관리자로 확인된 뒤에만 열렸다.
  if(!isOverlayOpen(hub)){
    const role = ahRoleNow();
    if(role === false){ ahDeny(); return; }
    if(role === null){
      ahProbe().then(ok => { if(ok === true) openAdminHub(item, opt); else ahDeny(); });
      return;
    }
  }
  const o = opt || {};
  const target = o.dock ? ahItemOfOv(o.dock) : (ahHasItem(item) ? ahItemId(item) : ahLast());   // 옛 id(orgtitle·codes)도 받는다(N5)
  if(isOverlayOpen(hub)){ if(o.dock) ahDock(o.dock); else ahSelect(target); return; }
  //  입구 창(사용자 정보 · 내 과제 · 단독 공식 과제)과 단독으로 떠 있던 관리 창은 닫는다 — 관리 화면을 그 위에 겹쳐 띄우지 않는다.
  //   돌아갈 자리는 **맨 아래 창을 연 요소**다(예: 내 과제 → 공식 과제 → 발주처 관리 = 툴바 「내 과제」 버튼).
  let back = o.returnTo || null;
  for(const s of _modalStack.slice()){
    const ov = s.ov;
    if(!(AH_ENTRY_OV.has(ov.id) || AH_DOCK_OV.has(ov.id)) || ov === o.dock || !isOverlayOpen(ov) || ov.dataset.busy === '1') continue;
    if(!back) back = s.opener;
    ahCloseNow(ov);
  }
  hub.__returnTo = (back && back.isConnected) ? back : document.activeElement;
  ahPaintWho();
  openModal(hub);
  if(o.dock) ahDock(o.dock); else ahSelect(target);
  ahSyncEmpty();
  ahCounts();
  //  열 때마다 조용히 다시 확인 — 입구 표시 · 머리의 「관리자」. 그 사이 관리자가 아니게 됐으면(권한 회수) 열린 틀도 닫는다.
  ahProbe().then(ok => { if(ok === false && isOverlayOpen(hub)) ahDeny(); });
}
//  관리 화면을 열 수 없다(관리자가 아니거나 확인하지 못했다). 토스트 한 줄. 관리 창이면 열린 틀을 바로 내리고(권한이 내려갔다),
//  빈 창을 남기지 않게 토스트를 읽을 만큼 뒤에 창을 닫는다(묻지 않는다: 관리자가 아니면 그 입력은 어차피 저장되지 않는다).
function ahDeny(){
  toast(AH_DENY_MSG, 'warn');
  if(!ADMINWIN) return;
  const h = ahHub(); if(h && isOverlayOpen(h)) h.classList.add('hidden');
  setTimeout(adminWinCloseNow, 1800);
}
function ahSelect(item){
  item = ahHasItem(item) ? ahItemId(item) : 'members';
  if(!isOverlayOpen(ahHub())) return;
  //  왕복 중인 창은 내리지 않는다 — 결과를 알릴 곳이 사라진다(closeOverlay 의 busy 가드와 같은 이유).
  if(__ah.docked && __ah.docked.dataset.busy === '1'){ toast('저장하는 중입니다. 끝난 뒤에 다른 항목으로 옮기세요', 'warn'); return; }
  if(__ah.docked && __ah.item === item && ahItemOfOv(__ah.docked) === item){ ahMark(item); return; }   // 지금 보는 항목 — 다시 읽지 않는다
  const ae = document.activeElement;
  const focusWasIn = !!(__ah.docked && ae && __ah.docked.contains(ae));
  ahUndock();
  ahMark(item);
  try{ AH_OPEN[item](); }catch(_){}   // 여는 길이 관문·재진입 가드에서 멈추면(안내 토스트) 칸이 비고 #ahEmpty 가 그 자리를 말한다
  ahSyncEmpty();
  if(focusWasIn) ahFocusNav();
  ahCounts();
}
function adminWinBoot(){
  document.title = '수행과제 캘린더 관리';
  hpost({ cmd:'adminWinReady' });
  adminWinLoadCatalog();
}
//  관리 창의 목록 받기(부팅, 관문 복귀). 공식 과제, 구분, 상태, 회의실, 발주처. 회신은 목록 갱신 알림이라 메인 창도 함께 받는다(호스트 CatalogPush).
function adminWinLoadCatalog(){
  hpost({ cmd: 'loadProjects' });
  hpost({ cmd: 'loadCodes' });
  hpost({ cmd: 'loadCustomers' });
}
//  관문이 풀렸다(vgRecover). 목록을 다시 받고 보던 항목을 다시 연다.
function adminWinReload(){
  adminWinLoadCatalog();
  const it = __ah.item;
  if(!it || !AH_ITEMS[it] || !isOverlayOpen(ahHub())) return;
  ahUndock(); ahMark(it);
  try{ AH_OPEN[it](); }catch(_){}
  ahSyncEmpty(); ahCounts();
}
//  닫아도 되는가. 'close' 닫아도 된다, 'ask' 확인 창을 띄웠다([닫기]면 창을 닫는다), 'busy' 저장 중이라 닫지 않는다.
let __awAsking = false;
function adminWinCloseCheck(){
  if(openOverlays().some(o => o.dataset.busy === '1')){ toast('저장하는 중입니다. 끝난 뒤에 닫으세요', 'warn'); return 'busy'; }
  if(__awAsking) return 'ask';
  const ov = openOverlays().reverse().find(o => isGuardedModal(o) && o.id !== 'settingsModal' && formSnapshot(o) !== (o.__openSnap || ''));
  if(!ov) return 'close';
  __awAsking = true;
  confirmDiscardIfDirty(ov).then(ok => { __awAsking = false; if(ok) adminWinCloseNow(); }, () => { __awAsking = false; });
  return 'ask';
}
//  호스트(AppWindow 의 WindowCloseRequested)가 묻지 않고 닫는다. 한 번의 누름이 두 닫기 길(도킹 창의 [닫기]와 허브)을 함께 지나도 한 번만 보낸다.
let __awCloseSent = false;
function adminWinCloseNow(){
  if(__awCloseSent) return;
  __awCloseSent = true; setTimeout(() => { __awCloseSent = false; }, 0);
  try{ window.close(); }catch(_){}
}
function adminWinRequestClose(){ if(adminWinCloseCheck() === 'close') adminWinCloseNow(); }   // 근태 창은 쓰던 글을 먼저 지킨다(ATTENDANCE-PLAN §2.4)

/* ── 배선 — bind() 가 한 번 부른다 ── */
function setupAdminHub(){
  const hub = ahHub(); if(!hub) return;
  hub.__focusFirst = ahFocusTarget;   // _onModalOpened 가 묻는 첫 포커스 — 고른 항목 버튼(H12)
  const seg = document.getElementById('ahSeg');
  if(seg){
    seg.addEventListener('click', ev => { const b = ev.target.closest('[data-ahgrp]'); if(b) ahSelect(ahLastIn(b.dataset.ahgrp)); });
    //  ←/→ · Home/End — 포커스만 옮긴다(수동 활성화: 묶음을 바꾸면 그 화면이 호스트에 묻는다 · Enter/Space 로 고른다).
    seg.addEventListener('keydown', ev => {
      const tabs = [...seg.querySelectorAll('[data-ahgrp]')];
      const i = tabs.indexOf(document.activeElement); if(i < 0) return;
      let j = -1;
      if(ev.key === 'ArrowRight') j = (i + 1) % tabs.length;
      else if(ev.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      else if(ev.key === 'Home') j = 0;
      else if(ev.key === 'End') j = tabs.length - 1;
      if(j < 0) return;
      ev.preventDefault(); ev.stopPropagation();
      tabs.forEach((t, k) => { t.tabIndex = (k === j) ? 0 : -1; });
      tabs[j].focus();
    });
  }
  const nav = document.getElementById('ahNav');
  if(nav){
    nav.addEventListener('click', ev => { const b = ev.target.closest('[data-ahitem]'); if(b) ahSelect(b.dataset.ahitem); });
    //  ↓/↑ · Home/End — 지금 묶음의 항목 사이로 포커스만(같은 이유로 수동 활성화 · Enter/Space 가 고른다).
    nav.addEventListener('keydown', ev => {
      const btns = [...nav.querySelectorAll('.ah-navgrp:not(.hidden) [data-ahitem]')];
      const i = btns.indexOf(document.activeElement); if(i < 0) return;
      let j = -1;
      if(ev.key === 'ArrowDown') j = (i + 1) % btns.length;
      else if(ev.key === 'ArrowUp') j = (i - 1 + btns.length) % btns.length;
      else if(ev.key === 'Home') j = 0;
      else if(ev.key === 'End') j = btns.length - 1;
      if(j < 0) return;
      ev.preventDefault(); ev.stopPropagation();
      btns.forEach((b, k) => { b.tabIndex = (k === j) ? 0 : -1; });
      btns[j].focus();
    });
  }
  const sel = document.getElementById('ahSel');
  if(sel) sel.addEventListener('change', () => ahSelect(sel.value));
  //  개수는 오른쪽 칸의 목록이 다시 그려질 때 함께 맞춘다(그 화면의 회신이 왔다는 뜻) — 그 화면 함수들은 건드리지 않는다.
  const slot = document.getElementById('ahSlot');
  if(slot && typeof MutationObserver === 'function'){
    new MutationObserver(() => { if(!__ahCountT) __ahCountT = setTimeout(ahCounts, 60); }).observe(slot, { childList: true, subtree: true });
  }
}
//  closeOverlay 의 관리 화면 몫. true 면 여기서 끝났다(닫지 않거나 다른 길로 닫았다).
function closeOverlayAdmin(ov){
  //  ★ 「⚙ 관리」 안에 도킹된 창을 닫는 길(그 창의 [닫기]·× · 배경 · Esc · closeModal)은 전부 **관리 화면 닫기**로 간다(H4·H12) —
  //    도킹 창만 닫히면 오른쪽 칸이 빈 채로 남는다. 관리 화면은 도킹 창이 왕복 중(busy)이면 닫히지 않는다(같은 이유 · 아래 줄).
  if(ov.classList.contains('docked')){ const hub = document.getElementById('adminHub'); if(hub && hub.contains(ov)){ closeOverlay(hub); return true; } }
  if(ov.id === 'adminHub' && __ah.docked && __ah.docked.dataset.busy === '1') return true;
  //  관리 창(ADMIN-WINDOW): 허브 닫기는 창 닫기다. 저장 안 한 입력이 있으면 먼저 묻는다(adminWinCloseCheck).
  if(ADMINWIN && ov.id === 'adminHub'){ adminWinRequestClose(); return true; }
  if(ov.id === 'orgTitleModal') otAfterClose();     // 직급·소속을 고쳤으면 「구성원 편집」이 드롭다운·명부를 다시 받는다
  return false;
}   // 상태가 비어 있는 행을 고르는 필터 센티널(ENUM 값과 충돌하지 않게)
let offSelId = null;                // 선택된 공식 과제 id(db-<uid>) — 상세 패널 대상
const offCollapsed = new Set();
function offFitCols(){ if(__offShown) offTable(__offShown === 'ord').remeasure(); }
// 초기화 = 모두 켬(기억도 비운다)
function offStReset(){ offStOffSet().clear(); offStSave(); offStSyncChecks(); }
//  같은 이름 체크(구조 26)는 관리 화면에서만 거른다. 겹치는 통상명칭 집합은 거를 때마다 한 번 만든다(표시 이름 열의 빈 표시도 쓴다)
function offFilters(){
  const f = catalogFilters('offSearch', 'offCustomer', 'offSection');
  f.dup = offDupOnly && offOrderAllowed();
  f.dupNames = offDupNames(dbCatalog);
  f.dupClash = offDupClashIds(dbCatalog);
  return f;
}
/* ---------- 같은 이름과 표시 이름(구조 26, docs/SAME-NAME-IDENT.md 7절) ----------
   같은 이름 = 통상명칭(name, 앞뒤 공백 제외)이 글자까지 같은 과제가 둘 이상. 근태의 이름 열쇠(catNameKey)와 같은 셈이다.
   체크는 기억하지 않는다(창을 열 때 꺼짐). 옆의 수는 같은 이름 과제 가운데 화면 이름(표시 이름, 비면 통상명칭)이
   묶음의 다른 과제와 겹쳐 아직 못 가르는 과제 수이고 0 이면 숨는다(근태 밖 화면에서 이름이 겹쳐 보이는 과제). 근태는 표시 이름과 상관없이 묶음 하나다. */
let offDupOnly = false;
//  화면 이름이 같은 이름 묶음 안에서 겹치는 과제 id 집합
function offDupClashIds(list){
  const names = offDupNames(list), seen = new Map(), out = new Set();
  for(const c of (list || [])){
    const k = catNameKey(c); if(!k || !names.has(k)) continue;
    if(!seen.has(k)) seen.set(k, new Map());
    const m = seen.get(k), shown = (identNorm(c.ident) || k).trim(), first = m.get(shown);
    if(first === undefined){ m.set(shown, c.id); continue; }
    out.add(String(first)); out.add(String(c.id));
  }
  return out;
}
function offDupClashCount(list){ return offDupClashIds(list).size; }
function offDupSync(){
  const wrap = document.getElementById('offDupWrap'); if(!wrap) return;
  const on = offOrderAllowed();
  wrap.classList.toggle('hidden', !on);
  const cb = document.getElementById('offDup'); if(cb) cb.checked = offDupOnly && on;
  const n = on ? offDupClashCount(dbCatalog) : 0, el = document.getElementById('offDupN');
  if(el){ el.textContent = n ? String(n) : ''; el.title = n ? `화면 이름이 겹치는 같은 통상명칭 과제 ${n}건` : ''; }
}
function offDupToggle(on){ offDupOnly = !!on; offRefilter(); }
function offFillSelects(){ fillCatalogFilterSelects('offCustomer', 'offSection'); fillStatusChecks('offStChecks'); }
/* ---------- 과제 순서 옮기기(PROJECT-ADMIN-UX §1.1, 시안 C: 끌기 손잡이 + ⋯ 메뉴) ----------
   ★ 같은 구분 안에서만 옮긴다. 옮기면 그 구분의 과제 전체(거른 줄 포함)에 1부터 번호를 다시 매겨 한 번에 보낸다(offOrderSend).
   ★ 손잡이와 ⋯ 는 관리 화면(⚙ 관리에 도킹된 공식 과제)에서만 그린다. 편집, 숨김 버튼과 같은 문이다(J3: 찾아보기는 읽기 전용).
   ★ 필터를 쓰는 동안에는 끌기를 막는다(일부만 보일 때 놓을 자리가 애매하다). ⋯ 메뉴는 늘 되고 번호는 전체 목록 기준이다. */
function offOrderAllowed(){
  const m = document.getElementById('officialModal');
  return !!(HOST && m && m.classList.contains('docked'));
}
// 한 구분의 전체 줄(화면과 같은 순서). 숨긴 과제는 카탈로그에 애초에 없다(호스트가 is_active=1 만 읽는다).
function offSectionRows(sectionId){
  const sid = codeIdOf(sectionId); if(sid == null) return [];
  const g = offGroups(dbCatalog.filter(c => codeIdOf(c.sectionId) === sid))[0];
  return g ? g[1] : [];
}
// No = 그 구분 안에서 몇 번째(1부터). 거른 뒤에도 전체 목록 기준이다.
function offNoMap(){
  const m = new Map();
  for(const [, rows] of offGroups(dbCatalog)) rows.forEach((c, i) => m.set(c.id, i + 1));
  return m;
}
/* 목록은 공용 표(dtCreate, docs/DATA-TABLE.md 7절) 둘이 #offList 하나를 번갈아 쓴다: 단독 찾아보기(offTable(false), 읽기 전용)와
   관리 화면(offTable(true), 앞에 끌기 손잡이, 뒤에 ⋯ 칸). 창이 좁으면 옛 두 줄 카드 대신 다른 표처럼 열을 줄인다(680px 미만은 구분, 계약기간을 빼고
   상태는 점만, 360px 미만은 발주처와 상태도 빼고 이름 아래 발주처).
   ★ 거르기(찾기, 발주처, 구분, 상태 체크)는 offRefilter 로 줄의 hidden 만 바꾼다(D9). 카탈로그나 코드표가 바뀌면 renderOfficialList 로 다시 그린다.
   ★ 머리 정렬(통상명칭, 발주처, 상태 코드표 순서, 계약기간 최근부터)은 구분 묶음 안에서만. 정렬 중에는 끌기를 끄고 손잡이 자리만 남긴다(연구 4.6).
     No 는 정렬해도 DB 순서 그대로다. 손 폭과 정렬은 창을 열 때 reset(D4, D7), 접힌 구분(offCollapsed)은 지금처럼 세션 동안 남는다.
   ★ 기존 클래스(.off-row .off-grp .off-hrow .off-no .off-nm .off-cust .off-sec .off-st .off-per .off-drag .off-more, data-id, data-sid, data-sec)는
     줄과 칸에 함께 붙인다(D12, 시험과 실DB 루프의 질의). */
let __offShown = null;              // 지금 #offList 에 그린 표: 'view' | 'ord' | null(안내 글)
let __offF = null;                  // 거르기 조건(offFilters). 거를 때마다 한 번 읽는다
let __offRows = [];                 // 줄(dbCatalog 를 offGroups 순서로 편 것)
let __offNo = new Map();            // 공식 과제 id → No(구분 안 몇 번째, 전체 목록 기준)
const __offSec = new Map();         // 공식 과제 → 묶음 이름(offGroups 의 구분 이름)
const __offT = [null, null];        // [단독 찾아보기, 관리 화면]
//  상태 칸(점 + 글자). 글자(.dt-t)는 좁은 창과 손 폭이 내용 폭보다 좁을 때 숨는다
const offStHtml = (k, t) => `<span class="off-st ${k}"><i class="off-dot ${k}" aria-hidden="true"></i><span class="off-stx dt-t">${esc(t)}</span></span>`;
const offMutHtml = (v, none) => v ? esc(v) : `<span class="off-mut">${none}</span>`;
//  정렬 중이면 끌기를 끈다(손잡이 칸은 비워 자리만 남긴다)
const offSorted = () => !!(__offShown === 'ord' && __offT[1] && __offT[1].state.dir);
//  손잡이(마우스 전용, aria-hidden). 키보드는 ⋯ 메뉴가 맡는다. 필터 중 꺼짐은 offGripSync 가 맞춘다(거르기는 줄을 다시 그리지 않는다)
function offGripHtml(c){
  if(codeIdOf(c.sectionId) == null) return '';   // 정렬 중에도 손잡이는 남기고 흐리게(offGripSync), 사라지면 끌기가 없어진 줄 안다
  return `<span class="off-drag" data-offgrip="${esc(c.id)}" aria-hidden="true">⠿</span>`;
}
function offGripSync(){
  const b = document.getElementById('offList'); if(!b) return;
  const filt = offActiveFilterCount(__offF || offFilters()) > 0, sorted = offSorted();
  const on = offOrderAllowed() && !filt && !sorted;
  b.querySelectorAll('.off-drag[data-offgrip]').forEach(g => {
    if(on) g.setAttribute('data-offdrag', g.dataset.offgrip); else g.removeAttribute('data-offdrag');
    g.classList.toggle('off-drag-off', !on);
    g.title = on ? '끌어서 순서 바꾸기' : (sorted ? '정렬하는 동안에는 끌어서 옮길 수 없습니다. ⋯ 메뉴로 옮기세요' : '필터를 쓰는 동안에는 끌어서 옮길 수 없습니다. ⋯ 메뉴로 옮기세요');
  });
}
function offMoreHtml(c){
  if(codeIdOf(c.sectionId) == null) return '';
  return `<button type="button" class="off-more-btn" data-offmore="${esc(c.id)}" tabindex="-1" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(catLabel(c))} 순서 옮기기" title="순서 옮기기">⋯</button>`;
}
const offGroupHead = (k, n) => `<span role="cell">${esc(k)}</span><span class="off-grp-n">${n}건</span>`;
//  내 캘린더에 든 과제인가(목록의 ✓ 와 왼쪽 막대). 내 캘린더는 메인 화면 몫이라 가드로 묻는다(관리 허브에서는 두 표시가 CSS 로 숨는다).
const offSubbed = id => typeof catIsSubscribed === 'function' && catIsSubscribed(id);
function offTable(ord){
  const k = ord ? 1 : 0;
  if(__offT[k]) return __offT[k];
  let fitK = new Map();   // 잴 상태 이름 → 점 종류(fit.values 가 잴 때마다 다시 만든다)
  const cols = [];
  if(ord) cols.push({ key: 'grip', label: '', w: '18px', resize: false, cls: 'off-c-grip', cell: offGripHtml });
  cols.push(
    { key: 'no', label: 'No', w: 'fit', end: true, resize: false, cls: 'off-no', cell: c => { const n = __offNo.get(c.id); return n != null ? String(n) : ''; },
      fit: { values: () => [...__offNo.values()].map(String) }, sort: { key: c => { const n = __offNo.get(c.id); return n == null ? Infinity : n; } }, sortFirst: 'desc' },   // No 오름 = 기본 순서라 첫 클릭은 내림
    { key: 'nm', label: '통상명칭', headHtml: '<span class="off-h-narrow"> / 발주처</span>', w: { fr: 1.6 }, grow: true, cls: 'off-nm', sort: 'text',
      text: c => offTrim(c.name),
      cell: c => `<span class="dt-l2">${esc(c.name)}${offSubbed(c.id) ? `<span class="off-subtick" title="캘린더에 추가됨">✓</span>` : ''}</span><span class="off-sub-cust" title="${esc(offTrim(c.customer))}">${esc(offTrim(c.customer) || '-')}</span>` },
    //  표시 이름(구조 26, SAME-NAME-IDENT 7절). 비었고 같은 이름 묶음에서 화면 이름이 겹치면 '비어 있음'(관리 화면에서만)
    //  머리 정렬은 두지 않는다(결정 8: 정렬은 통상명칭 기준, 표시 이름은 같은 이름끼리 둘째 열쇠일 뿐)
    { key: 'idn', label: '표시 이름', w: 'fit', kind: 'name', tiny: 'hide', cls: 'off-idn', fit: { sample: '가나다라마바사아' },
      text: c => identNorm(c.ident),
      cell: c => { const i = identNorm(c.ident); return i ? `<span class="dt-l2" title="${esc(i)}">${esc(i)}</span>` : (ord && ((__offF && __offF.dupClash) || offDupClashIds(dbCatalog)).has(String(c.id)) ? '<span class="off-idn-empty">비어 있음</span>' : ''); } },
    { key: 'cust', label: '발주처', w: { fr: 1 }, tiny: 'hide', cls: 'off-cust', sort: 'text', text: c => offTrim(c.customer), cell: c => offMutHtml(offTrim(c.customer), '-') },
    { key: 'sec', label: '구분', w: 'fit', narrow: 'hide', cls: 'off-sec', text: c => offTrim(c.section), cell: c => offMutHtml(offTrim(c.section), '-'),
      fit: { values: offSectionFitNames } },
    { key: 'st', label: '상태', w: 'fit', narrow: 'text', tiny: 'hide', cls: 'off-c-st',
      text: c => offTrim(c.status) || '미정', cell: c => offStHtml(offStatusKind(c.statusId), offTrim(c.status) || '-'),
      fit: { values: () => { fitK = new Map(offStatusFitNames().map(o => [o.t, o.k])); return [...fitK.keys()]; }, html: v => offStHtml(fitK.get(v) || 'p0', v) },
      sort: { key: c => caStOrder(c) } },
    //  계약기간: offPeriod 모양 견본으로 잰다. 처음 누르면 최근 시작 순, 시작일이 없는 과제는 어느 방향이든 끝
    { key: 'per', label: '계약기간', w: 'fit', narrow: 'hide', cls: 'off-per', fit: { sample: '0000-00-00 ~ 0000-00-00', shortSample: '00-00-00 ~ 00-00-00' },
      text: c => offPeriod(c) || '미정', short: c => offPeriodShort(c) || '미정', cell: c => offMutHtml(offPeriod(c), '미정'),
      sort: { key: c => offDate(c.startDate) }, sortFirst: 'desc', sortLast: c => !offDate(c.startDate) });
  if(ord) cols.push({ key: 'more', label: '', w: '30px', end: true, cls: 'off-more', cell: offMoreHtml });
  __offT[k] = dtCreate({
    root: document.getElementById('offList'), label: '공식 과제 목록', headCls: 'off-hrow', sortable: true,
    rows: () => __offRows, id: c => c.id, match: c => offMatches(c, __offF || offFilters()),
    group: { of: c => __offSec.get(c) || offSectionOf(c), head: offGroupHead, fold: offCollapsed, cls: 'off-grp', attrs: s => `data-sec="${esc(s)}"` },
    rowClass: c => 'off-row' + (offSelId === c.id ? ' on' : '') + (offSubbed(c.id) ? ' subbed' : ''),
    rowAttrs: c => { const sid = codeIdOf(c.sectionId); return `tabindex="-1" aria-selected="${offSelId === c.id ? 'true' : 'false'}"${sid != null ? ` data-sid="${sid}"` : ''}`; },
    //  0건: 걸러서 없을 때만 표 안의 빈 줄(머리와 열 폭은 그대로). 카탈로그가 비면 표 대신 글(renderOfficialList)
    empty: () => !dbOnline
      ? `<div class="off-empty">서버에 연결되지 않아 과제 목록을 불러올 수 없습니다.</div>`
      : `<div class="off-empty">조건에 맞는 과제가 없습니다.<br><button type="button" class="lnk" id="offResetIn">필터 초기화</button></div>`,
    onSort: () => offOrdMenuClose(false),
    afterRender: () => { offGripSync(); offSyncTabstops(); },
    cols,
  });
  return __offT[k];
}
//  건수, 필터 개수, 초기화와 추출 단추(거를 때마다)
function offFilterUi(f){
  const all = dbCatalog, n = all.filter(c => offMatches(c, f)).length;
  const cnt = document.getElementById('offCount');
  if(cnt) cnt.textContent = all.length ? `${n} / ${all.length}건` : '0건';
  const nf = offActiveFilterCount(f);
  const fc = document.getElementById('offFilterCount'); if(fc) fc.textContent = nf ? `필터 ${nf}개 적용 중` : '';
  offDupSync();   // 같은 이름 체크와 수(구조 26)
  const rb = document.getElementById('offReset'); if(rb) rb.disabled = (nf === 0);
  offSyncExportBtn(n);   // 추출 버튼은 '지금 뽑히는 건수'를 그대로 반영(0건이면 비활성, 빈 파일 방지)
}
function renderOfficialList(){
  const box = document.getElementById('offList'); if(!box) return;
  const f = offFilters(); __offF = f;
  offFilterUi(f);
  offOrdMenuState = null;   // 다시 그리면 열린 ⋯ 메뉴는 사라진다
  // 빈 상태 — 원인이 다르면 다음 행동도 다르다(연결 / 등록 안내). 걸러서 0건은 표의 빈 줄(필터 초기화, offTable 의 empty)이다.
  // ★ '못 읽었다'와 '등록된 게 없다'는 절대 섞지 않는다 — 캐시가 없어 연결이 끊기면 목록은 항상 비는데,
  //   그때 "등록된 과제가 없습니다"라고 하면 사용자가 DB가 빈 줄로 오해한다.
  if(!dbCatalog.length){
    dtDetach(box); __offShown = null;
    box.classList.remove('ord');
    box.setAttribute('role', 'group');   // 행이 없는 role=table은 빈 표로 읽힌다
    box.innerHTML = !dbOnline
      ? `<div class="off-empty">서버에 연결되지 않아 과제 목록을 불러올 수 없습니다.</div>`
      : `<div class="off-empty">등록된 공식 과제가 없습니다.</div>`;
    return;
  }
  //  순서 옮기기(관리 화면만): 끌기는 필터와 정렬이 없을 때만(offGripSync, offSorted), ⋯ 메뉴는 늘
  const canOrd = offOrderAllowed();
  box.classList.toggle('ord', canOrd);
  __offNo = offNoMap();
  __offRows = []; __offSec.clear();
  for(const [sec, rows] of offGroups(dbCatalog)) rows.forEach(c => { __offRows.push(c); __offSec.set(c, sec); });
  box.setAttribute('role', 'group');   // 표 역할은 안쪽 .dt-list 가 진다
  __offShown = canOrd ? 'ord' : 'view';
  offTable(canOrd).render();
}
//  거르기만 바뀌었을 때(찾기, 발주처, 구분, 상태 체크, 초기화): 줄의 hidden 만 바꾼다(D9). 표가 없거나 관리 화면 여부가 바뀌었으면 그린다
function offRefilter(){
  const want = offOrderAllowed() ? 'ord' : 'view';
  if(__offShown !== want || !dbCatalog.length){ renderOfficialList(); return; }
  const f = offFilters(); __offF = f;
  offFilterUi(f);
  offOrdMenuClose(false);
  offTable(want === 'ord').refilter();
}
function renderOfficialDetail(){
  const box = document.getElementById('offDetail'); if(!box) return;
  const c = offSelId ? dbCatalogById(offSelId) : null;
  // 선택한 과제가 DB 재조회로 사라졌으면 선택도 함께 비운다(유령 선택 방지)
  if(!c){ offSelId = null; box.innerHTML = `<div class="off-d-empty">왼쪽에서 과제를 선택하세요</div>`; return; }
  const k = offStatusKind(c.statusId), st = offTrim(c.status), per = offPeriod(c);
  const val = v => { const s = offTrim(v); return s ? esc(s) : `<span class="off-mut">미정</span>`; };
  box.innerHTML = `<div class="off-d-title">${catLabelHtml(c, true)}</div>`
    + `<dl class="off-dl">`
    +   `<dt>사업명</dt><dd>${val(c.projectName)}</dd>`
    +   `<dt>계약명</dt><dd>${val(c.contractName)}</dd>`
    +   `<dt>발주처</dt><dd>${val(c.customer)}</dd>`
    +   `<dt>구분</dt><dd>${val(c.section)}</dd>`
    +   `<dt>상태</dt><dd><span class="off-st ${k}"><i class="off-dot ${k}" aria-hidden="true"></i>${st ? esc(st) : '-'}</span></dd>`
    +   `<dt>계약기간</dt><dd>${per ? `<span class="off-per">${esc(per)}</span>` : `<span class="off-mut">미정</span>`}</dd>`
    +   `<dt>개발시작</dt><dd>${c.devStartDate ? esc(offDate(c.devStartDate)) : `<span class="off-mut">미정</span>`}</dd>`
    +   `<dt>개발종료</dt><dd>${c.devEndDate ? esc(offDate(c.devEndDate)) : `<span class="off-mut">미정</span>`}</dd>`
    + `</dl>`
    // 액션 한 줄 — 왼쪽 편입(주 동작) / 오른쪽 관리(편집·숨김). 포커스 순서도 이 DOM 순서 그대로다.
    + `<div class="off-d-bar">`
    // 편입(구독) — 캘린더에 추가/제거. 편입된 것만 단일 목록·필터·피커·보고서에 나타난다.
    +   (typeof offSubHtml === 'function' ? offSubHtml(c) : '')   // 편입 칸은 메인 화면 몫(관리 허브에서는 CSS 로 숨는다)
    // 편집/숨김은 늘 보인다 — 화면은 권한을 모르기 때문이다(USER-LOGIN §3.3).
    // 눌러서 호스트가 거절하면 사유(편집 권한 없음/비활성 계정/로그인 필요)가 그대로 표시된다.
    // '숨겨서 없는 것처럼' 보이면 권한을 어디서 얻는지 알 수 없고, 미리 숨기려면 낡은 캐시를 믿어야 한다.
    +   `<div class="off-d-act">`
    +     `<button type="button" class="btn sm" data-offedit="${esc(c.id)}">편집</button>`
    +     `<button type="button" class="btn sm danger" data-offhide="${esc(c.id)}">숨김</button>`
    +   `</div>`
    + `</div>`;
}
function updateOfficialBadge(){
  const b = document.getElementById('offBadge'); if(!b) return;
  const n = dbCatalog.length;
  b.textContent = !HOST ? '데스크톱 위젯 전용'
    : dbOnline ? `연결됨 (${n}건)`
    : '연결 안 됨';   // 캐시가 없으므로 '오프라인 N건'이라는 상태는 존재하지 않는다(끊기면 0건)
  b.classList.toggle('stale', !(HOST && dbOnline));
}
function renderOfficial(){ offFillSelects(); renderOfficialList(); renderOfficialDetail(); updateOfficialBadge(); }
// 목록 키보드 이동 대상 — 그룹 헤더와 데이터 행을 한 줄기로 본다(로빙 tabindex).
//  걸러지거나 접혀 숨은 줄(hidden)은 빼고 본다(공용 표의 거르기는 줄을 지우지 않고 숨긴다)
function offNavItems(){ const b = document.getElementById('offList'); return b ? [...b.querySelectorAll('.off-grp,.off-row')].filter(el => !el.hidden) : []; }
//  Tab 이 닿는 자리: 포커스가 목록 안 줄이나 묶음 머리에 있으면 그대로, 아니면 고른 줄, 없으면 첫 줄
function offSyncTabstops(){
  const items = offNavItems(); if(!items.length) return;
  let idx = items.indexOf(document.activeElement);
  if(idx < 0) idx = items.findIndex(el => el.classList.contains('off-row') && el.dataset.id === offSelId);
  if(idx < 0) idx = 0;
  items.forEach((el, i) => { el.tabIndex = (i === idx ? 0 : -1); });
  offSyncMoreTab(items[idx]);
}
// ⋯ 버튼은 지금 Tab 이 닿는 줄의 것 하나만 Tab 에 든다(줄마다 서면 Tab 이 목록에 갇힌다). 줄에서 → 로도 간다.
function offSyncMoreTab(cur){
  const b = document.getElementById('offList'); if(!b) return;
  b.querySelectorAll('[data-offmore]').forEach(x => { x.tabIndex = (cur && cur.contains(x)) ? 0 : -1; });
}
function offFocusItem(i){
  const items = offNavItems(); if(!items.length) return;
  const j = Math.max(0, Math.min(items.length - 1, i));
  items.forEach((el, k) => { el.tabIndex = (k === j ? 0 : -1); });
  offSyncMoreTab(items[j]);
  items[j].focus();
}
function offSelect(id){
  offSelId = id || null;
  const box = document.getElementById('offList');
  if(box) box.querySelectorAll('.off-row').forEach(r => {
    const on = (r.dataset.id === offSelId);
    r.classList.toggle('on', on); r.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  renderOfficialDetail();
}
function offResetFilters(){
  const set = (id, v) => { const e = document.getElementById(id); if(e) e.value = v; };
  set('offSearch', ''); set('offCustomer', ''); set('offSection', '');
  offDupOnly = false;   // 같은 이름 체크도 끈다(구조 26)
  offStReset();   // 상태 체크는 모두 켬(기억도 함께, 재연결 고르기와 한 벌이다)
  offRefilter();
}
function openOfficialModal(){
  offSelId = null;                    // 열 때마다 깨끗한 조회 상태(선택·필터 초기화)
  offResetFiltersSilently();
  offTable(false).reset(); offTable(true).reset();   // 손 폭과 정렬은 기억하지 않는다(창을 열 때마다 기본, D4 D7)
  const m = document.getElementById('offMsg'); if(m){ m.textContent = ''; m.style.color = ''; }
  renderOfficial();
  // 발주처 마스터·구분/상태 코드목록을 미리 싣는다(필터·드롭다운·관리가 최신을 쓰도록). 결과는 __applyCustomers/__applyCodes.
  if(HOST){ hpost({ cmd: 'loadCustomers' }); hpost({ cmd: 'loadCodes' }); }
  openModal('#officialModal');
  offFitCols();   // 위 renderOfficial 은 창이 숨은 채라 재지 못했다
  //  ⚙ 관리 화면이면 openModal 이 방금 도킹했다. 순서 옮기기(손잡이, ⋯)는 도킹된 창에서만 서므로 목록을 한 번 더 그린다.
  if(offOrderAllowed()) renderOfficialList();
}
// 렌더 없이 컨트롤 값만 기본으로 — openOfficialModal이 곧바로 renderOfficial을 부르므로 이중 렌더 방지.
//  상태 체크는 되돌리지 않는다: 고른 것을 이 PC 에 기억한다(PROJECT-ADMIN-UX §1.2).
function offResetFiltersSilently(){
  ['offSearch', 'offCustomer', 'offSection'].forEach(id => { const e = document.getElementById(id); if(e) e.value = ''; });
  offDupOnly = false;   // 같은 이름 체크는 기억하지 않는다(열 때 꺼짐, 구조 26)
}

/* ---------- 과제 순서 옮기기: ⋯ 메뉴, 끌기, 저장 ---------- */
let offOrdMenuState = null;    // 열린 ⋯ 메뉴 { id } (다시 그리면 사라진다)
let __offOrderBusy = false;    // 순서 저장 왕복 중(겹쳐 보내지 않는다)
// 옮긴 뒤 자리(0부터). 'top' | 'up' | 'down' | 'bottom' | 숫자(N번째, 1부터). 범위 밖은 끝으로 붙인다. 순수 함수.
function offOrderTarget(from, n, how){
  if(how === 'top') return 0;
  if(how === 'bottom') return n - 1;
  if(how === 'up') return Math.max(0, from - 1);
  if(how === 'down') return Math.min(n - 1, from + 1);
  const k = Math.round(Number(how));
  if(!Number.isFinite(k)) return from;
  return Math.max(0, Math.min(n - 1, k - 1));
}
// 순서 저장 왕복은 이 함수 하나다. 호스트 명령의 이름과 모양은 여기서만 안다.
//   { sectionId, uids } = 그 구분의 과제 전체(숨긴 과제 제외)를 새 순서대로. 호스트는 1부터 번호를 매겨 한 번에 쓰고,
//   그사이 그 구분의 과제가 바뀌었으면(목록이 다르면) { ok:false, kind:'stale' } 로 거부한다(구분, 상태 순서 바꾸기와 같은 방식).
function offOrderSend(sectionId, uids){
  return hostRequest('projectReorder', { sectionId: sectionId, uids: uids }, 20000);
}
// 한 과제를 같은 구분 안 to(0부터) 자리로. 메뉴와 끌기가 다 여기로 온다.
function offOrderMove(id, to){
  if(!offOrderAllowed()) return;
  if(__offOrderBusy){ toast('순서를 저장하는 중입니다. 잠시 뒤에 다시 옮기세요', 'warn'); return; }
  const c = dbCatalogById(id); if(!c) return;
  const sid = codeIdOf(c.sectionId); if(sid == null) return;
  const rows = offSectionRows(sid), from = rows.findIndex(x => x.id === id);
  if(from < 0) return;
  const t = Math.max(0, Math.min(rows.length - 1, Number(to) | 0));
  if(t === from) return;
  const next = rows.slice(); next.splice(from, 1); next.splice(t, 0, c);
  offEditGuard(() => offOrderCommit(sid, next, id));
}
async function offOrderCommit(sid, next, focusId){
  //  먼저 화면에서 옮겨 보이고(낙관적), 실패하면 원래 번호로 돌리고 목록을 새로 받는다.
  const before = next.map(x => [x, x.sortNo]);
  next.forEach((x, i) => { x.sortNo = i + 1; });
  renderOfficialList();
  offOrdFocusAfter(focusId);
  __offOrderBusy = true;
  let res = null;
  try{ res = await offOrderSend(sid, next.map(x => offUidOf(x.id))); }catch(_){ res = null; }
  finally{ __offOrderBusy = false; }
  if(res && res.ok){
    //  회신에 새 목록이 있으면 그것으로 맞춘다(없으면 지금 화면이 곧 저장된 순서다)
    const p = res.projects;
    if(Array.isArray(p)) window.__applyProjects(JSON.stringify(p));
    else if(typeof p === 'string' && p.trim()) window.__applyProjects(p);
    return;
  }
  before.forEach(([x, v]) => { x.sortNo = v; });
  renderOfficialList();
  if(res && res.kind === 'stale') toast('그사이 이 구분의 과제가 바뀌어 순서를 저장하지 않았습니다. 목록을 새로 불러옵니다', 'warn');
  else toast((res && (res.error || res.msg)) || '순서를 저장하지 못했습니다. 목록을 새로 불러옵니다', 'error');
  offOrderReload();
}
function offOrderReload(){ if(HOST) hpost({ cmd: 'loadProjects' }); }   // 회신은 __applyProjects → refreshDbUi 가 다시 그린다
// 옮긴 줄의 ⋯ 로 포커스를 돌린다. 줄이 접힌 묶음 안이면 그대로 둔다.
function offOrdFocusAfter(id){
  const b = document.getElementById('offList'); if(!b) return;
  const btn = [...b.querySelectorAll('[data-offmore]')].find(x => x.dataset.offmore === id);
  if(!btn) return;
  const row = btn.closest('.off-row');
  b.querySelectorAll('.off-grp,.off-row').forEach(el => { el.tabIndex = (el === row ? 0 : -1); });
  offSyncMoreTab(row);
  try{ btn.focus(); }catch(_){}
}
function offOrdMenuClose(focusBtn){
  const st = offOrdMenuState; if(!st) return;
  offOrdMenuState = null;
  const b = document.getElementById('offList');
  const m = b && b.querySelector('.off-ordmenu'); if(m) m.remove();
  const btn = b ? [...b.querySelectorAll('[data-offmore]')].find(x => x.dataset.offmore === st.id) : null;
  if(btn){ btn.setAttribute('aria-expanded', 'false'); if(focusBtn) try{ btn.focus(); }catch(_){} }
}
function offOrdMenuOpen(btn){
  const id = btn && btn.dataset.offmore; if(!id) return;
  if(offOrdMenuState && offOrdMenuState.id === id){ offOrdMenuClose(true); return; }
  offOrdMenuClose(false);
  const c = dbCatalogById(id); if(!c) return;
  const rows = offSectionRows(c.sectionId), i = rows.findIndex(x => x.id === id), n = rows.length;
  if(i < 0) return;
  const it = (how, t, off) => `<button type="button" role="menuitem" data-offmv="${how}"${off ? ' disabled' : ''}><span>${t}</span></button>`;
  const m = document.createElement('div');
  m.className = 'off-ordmenu'; m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', `${catLabel(c)} 순서 옮기기(${n}개 중 ${i + 1}번째)`);
  m.innerHTML = it('top', '맨 위로', i === 0) + it('up', '한 칸 위로', i === 0)
    + it('down', '한 칸 아래로', i === n - 1) + it('bottom', '맨 아래로', i === n - 1)
    + `<div class="off-om-pos" role="none"><input type="number" id="offOrdTo" min="1" max="${n}" value="${i + 1}" aria-label="옮길 순서(1부터 ${n}까지)">`
    + `<span aria-hidden="true">번째로</span><button type="button" class="btn sm" data-offmv="to">이동</button></div>`;
  //  목록 아래쪽이라 메뉴가 잘리면 위로 연다(목록 상자는 스크롤 상자다)
  try{
    const lr = document.getElementById('offList').getBoundingClientRect(), br = btn.getBoundingClientRect();
    if(lr.height && br.bottom + 210 > lr.bottom && br.top - 210 > lr.top) m.classList.add('up');
  }catch(_){}
  btn.parentNode.appendChild(m);
  btn.setAttribute('aria-expanded', 'true');
  offOrdMenuState = { id };
  const first = m.querySelector('[role="menuitem"]:not(:disabled)') || m.querySelector('#offOrdTo');
  if(first) try{ first.focus(); }catch(_){}
}
function offOrdMenuPick(how){
  const st = offOrdMenuState; if(!st) return;
  const c = dbCatalogById(st.id); if(!c){ offOrdMenuClose(false); return; }
  const rows = offSectionRows(c.sectionId), i = rows.findIndex(x => x.id === st.id);
  let arg = how;
  if(how === 'to'){
    const inp = document.getElementById('offOrdTo'), v = inp ? Number(inp.value) : NaN;
    if(!Number.isInteger(v) || v < 1 || v > rows.length){
      toast(`1부터 ${rows.length}까지의 순서를 넣으세요`, 'warn');
      if(inp) try{ inp.focus(); inp.select(); }catch(_){}
      return;
    }
    arg = v;
  }
  const to = offOrderTarget(i, rows.length, arg);
  offOrdMenuClose(true);
  if(to !== i) offOrderMove(st.id, to);
}
// 끌어서 놓은 자리(0부터) = 놓은 줄의 자리(시안 C: 아래로 끌면 그 줄 밑, 위로 끌면 그 줄 위). 순수 함수.
function offDropIndex(rows, dragId, overId){
  const from = rows.findIndex(x => x.id === dragId), to = rows.findIndex(x => x.id === overId);
  return (from < 0 || to < 0) ? -1 : to;
}

/* ---------- 사업부 Excel(.xlsx) 추출 (P4) — 카탈로그 책임 구역 ----------
   책임 분리: 여기(웹)는 '무엇을' 뽑을지만 정한다(지금 화면에 보이는 필터 결과 + 그 사실을 적은 정보줄).
   '어떻게'(xlsx 바이트·컬럼 순서/제목/너비·날짜 서식)는 호스트(XlsxWriter + ProjectExportCols)가 전담한다.
   호스트가 DB를 다시 읽지 않는 이유 — 화면과 파일이 어긋나면 사용자가 본 적 없는 장표가 나온다.
   읽기 산출물이므로 쓰기 게이트(offEditGuard)를 걸지 않는다: 누구나 뽑을 수 있다. */
let __offExportDir  = '';      // 마지막 저장 폴더(호스트가 준 값만 — 사용자가 친 문자열은 절대 넘기지 않는다)
let __offExportBusy = false;   // 왕복 중(중복 클릭·렌더에 의한 라벨 원복 방지)

// 카탈로그 행 1개 → 호스트가 이해하는 레코드(값은 전부 문자열).
// 빈 값/누락은 빈 문자열로 잠근다 — "null"·"undefined"가 셀에 새어 나가지 않게.
// (연번은 이 배열의 순서라 호스트가 index+1로 채운다. no 는 화면의 No, 그 구분 안에서 몇 번째인가다(PROJECT-ADMIN-UX §1.1).
//  어느 열에 쓸지는 호스트가 정한다. 모르면 null.)
function offExportRow(c, no){
  const o = c || {};
  return {
    no:           Number.isInteger(no) ? no : null,
    section:      offTrim(o.section),
    customer:     offTrim(o.customer),
    projectName:  offTrim(o.projectName),
    commonName:   offTrim(o.commonName),
    contractName: offTrim(o.contractName),
    startDate:    offDate(o.startDate),     // 'YYYY-MM-DD'만 통과(호스트가 진짜 날짜 셀로 기록)
    endDate:      offDate(o.endDate),
    devStartDate: offDate(o.devStartDate), // 개발시작일(구조 17, 계약시작일과 별개)
    devEndDate:   offDate(o.devEndDate),   // 개발종료일(계약종료일과 별개)
    status:       offTrim(o.status),        // 상태 이름(표시 열)
    statusId:     codeIdOf(o.statusId),     // 호스트가 이 번호로 상태색 힌트를 단다(이름이 아니다 · CODE-TABLE-IDS §3)
    // '사용여부' 열은 없앴다 — 호스트 질의가 is_active=1만 읽어(ProjectDb.LoadProjectsJsonAsync) 숨김 행은
    // 애초에 오지 않고, 결과적으로 전 행이 "사용"인 상수 열이 장표에 나갔다(장표에서 상수 열은 노이즈).
    // 잃어버린 정보(=숨김은 포함 안 됨)는 부제에 상시 표기한다. 숨김 포함 추출이 생기면 그때 열을 되살린다.
  };
}
// 화면과 같은 순서(구분 그룹 → 순서 번호 → 이름순)로 평탄화. 접힌 그룹도 당연히 포함한다(접기는 보기일 뿐).
//  noMap = 과제 id → 화면의 No(offNoMap). 거른 뒤에도 전체 목록 기준이라 따로 받는다.
function offExportRows(list, noMap){
  const out = [];
  for(const [, rows] of offGroups(list || [])) for(const c of rows) out.push(offExportRow(c, noMap && noMap.get ? noMap.get(c.id) : undefined));
  return out;
}
// 필터 요약 — 파일만 봐도 '일부만 뽑혔다'를 알 수 있어야 한다.
// ★ 상태는 '뺀 상태'를 이름 그대로 적는다(PROJECT-ADMIN-UX §1.2). 장표는 파일로 남아 남에게 전달된다,
//   켠 상태만 적으면 받는 사람이 무엇이 빠졌는지 셈해야 한다. 이름은 지금 체크박스의 글자다(stOffNames).
function offExportFilterSummary(f){
  const g = f || {}, parts = [];
  if(g.section)  parts.push('구분=' + g.section);
  if(g.customer) parts.push('발주처=' + g.customer);
  const ex = Array.isArray(g.stOffNames) ? g.stOffNames.map(offTrim).filter(Boolean) : [];
  if(ex.length) parts.push('뺀 상태=' + ex.join('/'));
  const q = offTrim(g.qRaw) || offTrim(g.q);
  if(q) parts.push('검색="' + q + '"');
  return parts.length ? ('필터: ' + parts.join(', ')) : '필터 없음';
}
// 카탈로그(=추출 모집단)에 애초에 없는 것 — 필터가 아니라 데이터 소스의 성질이라 필터 목록과 분리해 상시 표기한다.
// (호스트 질의가 is_active=1만 읽는다. '사용여부' 열을 없앤 대신 이 사실을 여기서 잃지 않는다.)
const OFF_EXPORT_SCOPE_NOTE = '숨김 과제 제외';
// xlsx 2행(부제)에 들어갈 한 줄. 제목("사업부 과제 목록")은 1행이고 호스트 상수라 여기 없다.
// 건수는 '전체 N건 중 M건'으로 항상 함께 적는다 — 파일만 봐도 일부만 뽑혔는지 알 수 있어야 한다.
function offExportSubtitle(f, total, shown, dateStr){
  const n = Number(total) || 0, m = Number(shown) || 0;
  return `${offTrim(dateStr)} 추출 · 전체 ${n}건 중 ${m}건 · ${offExportFilterSummary(f)} · ${OFF_EXPORT_SCOPE_NOTE}`;
}
// 추출 버튼 상태 — 위젯에서만 노출 / 0건이면 비활성(빈 파일 방지) / 진행 중이면 렌더가 라벨을 되돌리지 않게.
function offSyncExportBtn(n){
  const b = document.getElementById('offExport'); if(!b) return;
  b.style.display = HOST ? '' : 'none';
  // 하단 줄의 관리 버튼들도 위젯에서만 노출(실제 쓰기 권한은 호스트가 요청 시점에 판정) — 렌더마다 함께 동기화.
  const cm = document.getElementById('offCustMgr'); if(cm) cm.style.display = HOST ? '' : 'none';
  const km = document.getElementById('offCodeMgr'); if(km) km.style.display = HOST ? '' : 'none'; // 구분·상태 관리도 같은 규칙
  const tr = document.getElementById('offTrash'); if(tr) tr.style.display = HOST ? '' : 'none';   // 휴지통도 같은 규칙(위젯에서만)
  if(__offExportBusy) return;
  const cnt = Number(n) || 0;
  b.disabled = !(cnt > 0);
  b.textContent = 'Excel 추출';
  // 0건인 이유를 구분해 말한다 — 캐시가 없으므로 '연결 끊김'이 0건의 가장 흔한 원인이다.
  // (stale 장표 유통을 막으려고 캐시를 없앤 만큼, 왜 못 뽑는지는 분명히 보여야 한다.)
  b.title = cnt > 0 ? `현재 목록 ${cnt}건을 Excel 파일로 저장`
    : (!dbOnline ? '서버에 연결되지 않아 추출할 수 없습니다. 설정의 \'과제 DB\'에서 새로고침하세요'
                 : '추출할 과제가 없습니다');
}
// 시트2(발주처) 데이터 — 활성 발주처 마스터를 이름순으로. 마스터가 아직 안 실렸으면(loadCustomers 전) 카탈로그에
// 실제로 쓰인 발주처로 폴백해 빈 시트를 피한다. 번호(No)는 호스트가 이 순서 그대로 매긴다(웹=무엇을, 호스트=어떻게).
function offCustomerExportList(){
  let names = (dbCustomers || []).map(c => offTrim(c && c.name)).filter(Boolean);
  if(!names.length) names = dbCatalog.map(c => offTrim(c.customer)).filter(Boolean);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'ko'));
}
async function runOfficialXlsxExport(){
  if(!HOST){ toast('Excel 추출은 데스크톱 위젯에서만 동작합니다', 'warn'); return; }
  if(__offExportBusy) return;
  // renderOfficialList와 '같은 식'으로 재계산 — 화면에 보이는 것이 곧 파일의 내용이다.
  const f = offFilters();
  const list = dbCatalog.filter(c => offMatches(c, f));
  // 오프라인이면 '뽑을 게 없다'가 아니라 '못 읽었다'가 사실이다 — 캐시가 없으니 stale 장표가 나갈 일은 없지만,
  // 이유를 정확히 말해야 사용자가 새로고침이라는 다음 행동을 안다.
  if(!dbOnline){ toast('서버에 연결되지 않아 추출할 수 없습니다. 설정의 \'과제 DB\'에서 새로고침하세요', 'warn'); return; }
  if(!list.length){ toast('추출할 과제가 없습니다', 'warn'); return; }
  const today = ymd(new Date());
  const payload = {
    rows: offExportRows(list, offNoMap()),
    customers: offCustomerExportList(),   // 시트2(발주처 마스터) — 과제 필터와 무관한 전체 활성 발주처
    subtitle: offExportSubtitle(f, dbCatalog.length, list.length, today),
    fileName: '사업부_과제목록_' + today.replace(/-/g, ''),
  };
  const b = document.getElementById('offExport'), msg = document.getElementById('offMsg');
  __offExportBusy = true;
  if(b) b.disabled = true;   // 글자는 그대로(흐림만). 진행은 아래 #offMsg(docs/UI-SHIFT-FIX-1202.md 바쁨 단추)
  if(msg){ msg.innerHTML = ICON.spinner + ' 추출 중…'; msg.title = ''; msg.style.color = 'var(--accent)'; }
  let res;
  // 타임아웃이 넉넉한 이유: 왕복 시간의 대부분이 '사용자가 저장 위치를 고르는 시간'이다(모달 대기).
  try{ res = await hostRequest('exportProjectsXlsx', payload, 300000); }
  finally{ __offExportBusy = false; offSyncExportBtn(list.length); }
  if(res && res.ok){
    __offExportDir = res.dir || '';
    const path = String(res.path || ''), file = path.split(/[\\/]/).pop() || path;
    toast(`Excel로 ${res.count != null ? res.count : list.length}건을 추출했습니다`, 'success');
    if(msg){
      // .off-msg는 nowrap+ellipsis라 뒤가 잘린다 → '폴더 열기'를 먼저, 잘려도 되는 파일명을 뒤에.
      msg.innerHTML = ICON.check + ' 저장 완료 '
        + (__offExportDir ? '<button type="button" class="lnk" id="offOpenDir">폴더 열기</button> ' : '')
        + '(' + esc(file) + ')';
      msg.title = path;   // 전체 경로는 툴팁으로(11px 한 줄에 밀어 넣지 않는다)
      msg.style.color = 'var(--accent-2)';
    }
  }else if(res && res.cancelled){
    if(msg){ msg.textContent = ''; msg.title = ''; msg.style.color = ''; }   // 저장 위치 선택 취소 → 조용히 원복(오류 아님)
  }else{
    if(msg){ msg.textContent = ''; msg.title = ''; msg.style.color = ''; }
    toast((res && res.error) || 'Excel 추출 실패', 'error');
  }
}      // 발주처 마스터 [{id, name}](customer) — 호스트 loadCustomers 결과
let offEdUid = null;       // 편집 대상 uid. ''/null = 신규 추가
let offEdBusy = false;     // 저장 왕복 중(중복 제출·닫기 방지)
let __offEdSubmit = null;
//  __applyCodes 의 관리 화면 몫: 공식 과제 화면의 거르기 상자와 목록, 편집 폼 드롭다운.
function applyCodesAdmin(){
  try{
    const om = document.getElementById('officialModal');
    if(om && !om.classList.contains('hidden')){ offFillSelects(); renderOfficialList(); }
  }catch(_){}
  try{
    const ed = document.getElementById('officialEditModal');
    if(ed && !ed.classList.contains('hidden')){
      const s = document.getElementById('offEdSection'), st = document.getElementById('offEdStatus');
      const lbl = e => (e && e.selectedIndex >= 0 && e.options[e.selectedIndex]) ? offTrim(e.options[e.selectedIndex].textContent) : '';
      offEdFillEnums(s ? s.value : '', st ? st.value : '', lbl(s), lbl(st));   // 현재 선택(번호와 글자) 보존하며 다시 채움
    }
  }catch(_){}
}
// 발주처 = 마스터 + 현재 목록에 실제로 쓰인 값 + 편집 중인 값의 합집합(FK가 살아 있는 값이 사라지지 않게)
//   ★ 옵션 값은 발주처 번호, 글자는 이름이다(CODE-TABLE-IDS §4). cur 는 번호다.
function offEdFillCustomers(cur){
  const sel = document.getElementById('offEdCustomer'); if(!sel) return;
  const want = codeIdOf(cur) == null ? '' : String(codeIdOf(cur));
  const m = new Map();
  for(const c of dbCustomers) if(c && codeIdOf(c.id) != null && offTrim(c.name)) m.set(String(codeIdOf(c.id)), offTrim(c.name));
  for(const c of dbCatalog){ const id = codeIdOf(c.customerId); if(id != null && !m.has(String(id)) && offTrim(c.customer)) m.set(String(id), offTrim(c.customer)); }
  const all = [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ko'));
  sel.innerHTML = `<option value="">발주처 선택</option>` + all.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  sel.value = m.has(want) ? want : '';
}
// 편집 폼의 구분/상태 드롭다운 — DB 코드목록(offSections/offStatuses)으로 채운다. 값은 번호, 글자는 이름이다.
// 편집 중인 값이 목록에 없으면(나중에 숨겨진 코드 등) 옵션을 보강해 값이 유실되지 않게 한다(그 글자는 secName·stName).
function offEdFillEnums(section, status, secName, stName){
  const curSec = codeIdOf(section), curSt = codeIdOf(status);
  const opt = o => `<option value="${esc(String(o.id))}">${esc(o.name)}</option>`;
  const sec = document.getElementById('offEdSection');
  if(sec){
    const secs = [...offSections];
    if(curSec != null && !secs.some(o => o.id === curSec)) secs.push({ id: curSec, name: offTrim(secName) || String(curSec) });   // 편집 중 값 보존
    sec.innerHTML = secs.map(opt).join('');
    sec.value = secs.some(o => o.id === curSec) ? String(curSec) : (secs[0] ? String(secs[0].id) : '');
  }
  const st = document.getElementById('offEdStatus');
  if(st){
    const sts = [...offStatuses];
    if(curSt != null && !sts.some(o => o.id === curSt)) sts.push({ id: curSt, name: offTrim(stName) || String(curSt) });
    st.innerHTML = `<option value="">상태 없음</option>` + sts.map(opt).join('');
    st.value = sts.some(o => o.id === curSt) ? String(curSt) : '';
  }
}
//  ★ 구분, 상태, 날짜는 서로 독립이다(PROJECT-ADMIN-UX §1.4, 2026-10-26). 옛 '선진행이면 계약 날짜와 상태를 비우고 잠그고,
//    자동 개발 날짜도 비운다' 규칙(offEdApplySectionRule)은 없앴다. 구분을 바꿔도 다른 칸은 그대로다.
/* ---------- 개발 날짜 기본값(2026-10-23 사용자 결정, MONTHLY-REPORT-PLAN §6.5) ----------
   새 과제를 등록할 때만, 계약시작이나 계약종료를 고르면 개발시작 = 계약시작 + 1달, 개발종료 = 계약종료 - 1달로 채운다.
   ★ 손으로 넣거나 지운 칸(이 폼을 연 동안)은 다시 채우지 않는다. 기존 과제 편집에서는 채우지 않는다.
   ★ 채운 결과가 시작 > 종료면 아무것도 채우지 않는다(DB CHECK chk_project_dev_dates 가 막는다).
   ★ 기존 과제는 db/deploy/oneoff/dev-dates-from-contract.sql 이 같은 규칙으로 채운다. 한쪽만 바꾸면 갈린다. */
// 'YYYY-MM-DD' 에 n 달을 더한다. 그 달에 같은 날이 없으면 그 달 말일로 붙인다(MySQL DATE_ADD/DATE_SUB INTERVAL n MONTH 와 같다).
function offAddMonths(ymd, n){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if(!m || +m[2] < 1 || +m[2] > 12) return '';
  const total = (+m[1]) * 12 + (+m[2] - 1) + n;
  const y = Math.floor(total / 12), mo = total - y * 12;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo];
  const p = (v, w) => String(v).padStart(w, '0');
  return `${p(y, 4)}-${p(mo + 1, 2)}-${p(Math.min(+m[3], last), 2)}`;
}
let offEdDevTouched = { start: false, end: false };   // 이 폼을 연 동안 손으로 고친(넣거나 지운) 개발 날짜 칸
let offEdDevAuto = { start: false, end: false };      // 지금 칸의 값이 자동으로 채운 값인가
function offEdDevHintSet(text){
  const h = document.getElementById('offEdDevHint'); if(!h) return;
  h.textContent = text || '';
  h.hidden = !text;
}
// 자동으로 채운 값이 손대지 않은 칸에 남아 있을 때만 안내를 보인다(둘 다 손대면 사라진다).
function offEdDevHintSync(){
  const t = offEdDevTouched, a = offEdDevAuto;
  offEdDevHintSet((a.start && !t.start) || (a.end && !t.end) ? '계약 기간에서 자동으로 채웠습니다.' : '');
}
function offEdDevReset(){
  offEdDevTouched = { start: false, end: false };
  offEdDevAuto = { start: false, end: false };
  offEdDevHintSet('');
}
function offEdDevTouch(k){
  if(k !== 'start' && k !== 'end') return;
  offEdDevTouched[k] = true;
  offEdDevAuto[k] = false;
  offEdDevHintSync();
}
function offEdAutoDev(){
  if(offEdUid) return;   // 기존 과제 편집: 채우지 않는다
  const ds = document.getElementById('offEdDevStart'), de = document.getElementById('offEdDevEnd');
  if(!ds || !de) return;
  const t = offEdDevTouched;
  if(t.start && t.end){ offEdDevHintSync(); return; }
  const cv = id => { const e = document.getElementById(id); return e ? String(e.value || '') : ''; };
  const ns = t.start ? String(ds.value || '') : offAddMonths(cv('offEdStart'), 1);
  const ne = t.end ? String(de.value || '') : offAddMonths(cv('offEdEnd'), -1);
  if(ns && ne && ns > ne){
    if(!t.start){ ds.value = ''; offEdDevAuto.start = false; }
    if(!t.end){ de.value = ''; offEdDevAuto.end = false; }
    offEdDevHintSet('계약 기간이 짧아 개발 기간을 채우지 않았습니다. 직접 입력하세요.');
    return;
  }
  if(!t.start){ ds.value = ns; offEdDevAuto.start = !!ns; }
  if(!t.end){ de.value = ne; offEdDevAuto.end = !!ne; }
  offEdDevHintSync();
}
function offEdMsgSet(html, tone){
  const m = document.getElementById('offEdMsg'); if(!m) return;
  m.innerHTML = html || '';
  m.style.color = tone === 'err' ? 'var(--danger)' : tone === 'busy' ? 'var(--accent)' : '';
}
// 편집 모달의 저장 진행 잠금 — 저장 버튼 비활성 + overlay dataset.busy='1'(closeOverlay의 busy 가드가 ESC/배경/취소 닫기를 막는다).
function offEdSetBusy(on){
  offEdBusy = !!on;
  const b = document.getElementById('offEdSave'); if(b) b.disabled = !!on;
  const ed = document.getElementById('officialEditModal');
  if(ed){ if(on) ed.dataset.busy = '1'; else delete ed.dataset.busy; }
}
/* ---------- 저장/숨김 요청 상관관계(세대) + 무응답 워치독 ----------
   호스트가 reqId를 되돌려주지 않으므로, 요청마다 세대를 올리고 '대기 중인 세대'가 살아 있을 때만 응답을 처리한다.
   타임아웃(워치독)·중복 요청이면 세대를 무효화(0)해, 뒤늦게 도착한 이월 응답이 모달을 닫거나 성공을 표시하지 못하게 한다. */
let __projGen = 0;       // 현재 응답을 기다리는 요청 세대(0 = 대기 없음 → 늦은/이월 응답 무시)
let __projReqSeq = 0;    // 요청 세대 카운터(증가만)
let __projWatchdog = null;
function projBeginRequest(){
  __projGen = ++__projReqSeq;
  clearTimeout(__projWatchdog);
  __projWatchdog = setTimeout(() => {
    __projGen = 0;                 // 세대 무효화 — 이후 도착하는 응답은 무시된다
    offEdSetBusy(false);
    const ed = document.getElementById('officialEditModal');
    if(ed && !ed.classList.contains('hidden')) offEdMsgSet(ICON.alert + ' 응답이 없습니다. 다시 시도해 주세요.', 'err');
    else toast('저장 응답이 없습니다. 다시 시도해 주세요.', 'warn');
  }, 12000);
  return __projGen;
}
function projSettle(){ __projGen = 0; clearTimeout(__projWatchdog); }
// 편집/추가/숨김 공통 게이트 — '힌트'로 강등됐다(USER-LOGIN §3.3, 2026-07-30).
// ★ JS는 권한을 모른다. 권한을 캐시하지 않기로 했으므로(세션 4필드) 알 방법도 없고, 알아야 할 이유도 없다.
//   여기서 막는 것은 '어차피 도달할 수 없는 두 가지'뿐이다: 브라우저 단독(호스트 없음) · 서버 미연결.
//   편집 권한 판정은 호스트가 한다 — 쓰기 요청이 DB 관문(ProjectDb.OpenWriteAsync)에 닿으면
//   그 순간의 app_user.edit_role·is_active로 판정되고, 거부되면 사유가 그대로 화면에 돌아온다.
//   (클라이언트에서 미리 막으면 '지금 이 순간의 권한'을 알 수 없어 반드시 틀린다 — 캐시는 늘 낡는다.)
//   desc 인자는 옛 프롬프트 문구용이었으나 더는 쓰지 않는다(호출부 시그니처는 그대로 둬 변경 범위를 좁힘).
function offEditGuard(fn){
  if(!HOST){ toast('공식 과제 편집은 데스크톱 위젯 전용입니다', 'warn'); return; }
  if(!dbOnline){ toast('편집하려면 서버 연결이 필요합니다', 'warn'); return; }
  if(typeof fn === 'function') fn();   // 권한 판정은 호스트가 한다
}
function offEditOpen(id){
  const c = id ? dbCatalogById(id) : null;
  if(id && !c){ toast('대상 과제를 찾을 수 없습니다. 새로고침 후 다시 시도하세요', 'error'); return; }
  offEdUid = c ? offUidOf(c.id) : '';
  const t = document.getElementById('offEdTitle'); if(t) t.textContent = c ? '공식 과제 편집' : '새 공식 과제';
  const set = (elId, v) => { const e = document.getElementById(elId); if(e) e.value = v || ''; };
  set('offEdName', c ? c.projectName : '');
  set('offEdCommon', c ? c.commonName : '');   // 표시용 name이 아니라 원본 common_name(빈값 그대로 유지)
  set('offEdIdent', c ? identNorm(c.ident) : '');   // 표시 이름(구조 26)
  set('offEdContract', c ? c.contractName : '');
  set('offEdStart', c ? offDate(c.startDate) : '');
  set('offEdEnd', c ? offDate(c.endDate) : '');
  set('offEdDevStart', c ? offDate(c.devStartDate) : '');
  set('offEdDevEnd', c ? offDate(c.devEndDate) : '');
  set('offEdNote', c ? c.note : '');   // 비고(관리 전용 내부메모)
  offEdFillEnums(c ? c.sectionId : '', c ? c.statusId : '', c ? c.section : '', c ? c.status : '');
  offEdFillCustomers(c ? c.customerId : '');
  offEdDevReset();   // 개발 날짜 기본값의 손댐 표시와 안내를 새로 시작한다(값은 위에서 넣은 그대로)
  offEdMsgSet('');
  offEdSetBusy(false);
  if(HOST) hpost({ cmd: 'loadCustomers' });   // 최신 발주처 마스터로 드롭다운 보강(__applyCustomers)
  openModal('#officialEditModal');
}
function offEdSaveNow(){
  if(offEdBusy) return;
  const val = id => { const e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; };
  //  ★ 구분·발주처·상태는 번호로 보낸다(CODE-TABLE-IDS §4). 0 = 고르지 않음(상태는 '상태 없음').
  const idv = id => codeIdOf(val(id)) || 0;
  const payload = {
    cmd: 'saveProject',
    uid: offEdUid || '',
    sectionId: idv('offEdSection'),
    customerId: idv('offEdCustomer'),
    projectName: val('offEdName'),
    contractName: val('offEdContract'),
    commonName: val('offEdCommon'),
    identName: identNorm(val('offEdIdent')),   // 표시 이름(구조 26). 30자, 줄바꿈 없음(호스트도 본다). 빈 값이면 지운다
    startDate: val('offEdStart'),
    endDate: val('offEdEnd'),
    devStartDate: val('offEdDevStart'),   // 개발시작일(구조 17)
    devEndDate: val('offEdDevEnd'),
    statusId: idv('offEdStatus'),
    note: (document.getElementById('offEdNote') ? String(document.getElementById('offEdNote').value || '').trim() : ''),
    //  ADMIN-WINDOW: 이 폼으로 새 과제를 등록하면 만든 사람의 캘린더(메인 창)에 넣는다. 저장은 관리 창에서 하므로 호스트가 메인 창에 알린다
    //  (__autoSubNext). 폼이 아닌 전송(시험, 루프)은 이 표시가 없어 편입하지 않는다(예전에도 편입은 이 폼의 저장에서만 났다).
    autoSub: !offEdUid,
  };
  // 클라이언트 선검증 — 왕복 없이 바로 고칠 수 있는 것만(최종 판정은 호스트/DB 제약이 한다)
  const focus = id => { const e = document.getElementById(id); if(e){ try{ e.focus(); }catch(_){} } };
  if(!payload.projectName){ offEdMsgSet(ICON.alert + ' 사업명을 입력하세요.', 'err'); focus('offEdName'); return; }
  if(!payload.customerId){ offEdMsgSet(ICON.alert + ' 발주처를 선택하세요.', 'err'); focus('offEdCustomer'); return; }
  if(!payload.sectionId){ offEdMsgSet(ICON.alert + ' 구분을 선택하세요.', 'err'); focus('offEdSection'); return; }
  if(payload.startDate && payload.endDate && payload.startDate > payload.endDate){
    offEdMsgSet(ICON.alert + ' 계약종료일이 계약시작일보다 빠릅니다.', 'err'); focus('offEdEnd'); return;
  }
  if(!HOST){ toast('데스크톱 위젯에서만 저장됩니다', 'warn'); return; }
  offEdSend(payload);
}
// 저장 전송(신규/재전송 공용) — 소프트 경고 확인 후에는 같은 payload에 confirm:true를 붙여 이 함수로 다시 보낸다.
let __offEdPending = null;   // 마지막 전송 payload(소프트경고 '추가' 시 재전송용)
function offEdSend(payload){
  __offEdPending = payload;
  __offEdSubmit = { isNew: !payload.uid, customerId: payload.customerId, projectName: payload.projectName };   // 신규 등록 성공 시 자동 편입 매칭용
  offEdSetBusy(true);
  projBeginRequest();   // 세대 시작 + 워치독(더블클릭은 offEdBusy 가드가, 늦은 응답은 세대 가드가 차단)
  offEdMsgSet(ICON.spinner + ' 저장 중…', 'busy');
  hpost(payload);   // 결과는 __projectSaved(ok, msg, needConfirm) — 성공 시 호스트가 loadProjects까지 이어서 수행
}
// 호스트 쓰기 결과(저장/숨김 공용). 성공=모달 닫고 토스트(목록은 호스트 재조회가 갱신), 실패=모달 유지 + 사유 표시.
// needConfirm=true는 실패가 아니라 '비슷한 과제 확인 요청' → confirmBox 후 '추가'면 confirm:true로 재전송.
// ★ 세대 가드: 대기 중인 요청이 없으면(타임아웃 후 등) 늦은/이월 응답이므로 조용히 무시(모달 닫힘·거짓 성공 방지).
window.__projectSaved = function(ok, msg, needConfirm){
  if(__projGen === 0){ return; }   // 늦은/이월 응답 — 무시
  projSettle();
  const ed = document.getElementById('officialEditModal');
  const edOpen = !!ed && !ed.classList.contains('hidden');
  offEdSetBusy(false);
  // 소프트 경고 — 저장하지 않고 '그래도 추가?'를 묻는다. '추가'면 같은 값에 confirm:true를 붙여 재전송.
  if(!ok && needConfirm){
    const pending = __offEdPending;
    if(edOpen) offEdMsgSet('');   // 경고는 오류가 아니므로 폼의 오류 표시는 지운다
    confirmBox('비슷한 과제', msg || '비슷한 과제가 있습니다. 그래도 추가하시겠습니까?', '추가')
      .then(r => {
        if(r === 'ok' && pending){ offEdSend(Object.assign({}, pending, { confirm: true })); }
        // '취소'면 아무것도 저장하지 않고 모달은 그대로(사용자가 이름을 고치거나 닫으면 된다)
      });
    return;
  }
  if(ok){
    //  신규 등록의 자동 편입(만든 사람의 캘린더)은 호스트가 메인 창에 __autoSubNext 로 알린다(MainWindow). 이 창(관리 창)의 상태에는 넣지 않는다.
    if(edOpen){ offEdMsgSet(''); closeModal('#officialEditModal'); }
    toast(msg || '저장했습니다', 'success');
  }else{
    if(edOpen) offEdMsgSet(ICON.alert + ' ' + esc(msg || '저장하지 못했습니다.'), 'err');
    toast(msg || '저장하지 못했습니다', 'error');
  }
  __offEdSubmit = null;
};
// 소프트삭제(is_active=0) — 목록에서만 사라진다. 이 과제로 태그된 일정은 그대로 남으므로 그 사실을 미리 말한다.
function offHideProject(id){
  const c = dbCatalogById(id); if(!c) return;
  confirmBox('공식 과제 숨김',
    `'${catLabel(c)}'을(를) 공식 과제 목록에서 숨깁니다. 이 과제로 태그된 일정과 할 일은 그대로 남습니다. 계속할까요? 숨긴 과제는 이 화면의 '휴지통'에서 복구하거나 영구 삭제할 수 있습니다(관리자).`,
    '숨김')
    .then(r => {
      if(r !== 'ok') return;
      if(!HOST){ toast('데스크톱 위젯에서만 동작합니다', 'warn'); return; }
      if(__projGen){ toast('이전 요청을 처리 중입니다. 잠시 후 다시 시도하세요', 'warn'); return; }   // 진행 중 재요청 차단(더블클릭·이월)
      projBeginRequest();   // 저장과 동일 세대·워치독 — 늦은 응답은 __projectSaved 세대 가드가 무시
      hpost({ cmd: 'setProjectActive', uid: offUidOf(c.id), active: false });   // 결과는 __projectSaved
    });
}

/* ---------- 발주처(customer) 마스터 관리 — 이름만(추가/이름변경/숨김). 카탈로그 책임 구역 ----------
   ★ 문은 하나다: 공식 과제 화면(#officialModal) 하단 줄의 「발주처 관리」(#offCustMgr) — 2026-09-18 사용자 결정.
     편집 폼(#officialEditModal)은 고르기만 하고 마스터를 늘리지 않는다(폼 안의 링크는 없앴다).
   ★ 조작은 전부 offEditGuard(위젯·온라인)를 통과하고, 편집 권한은 호스트가 요청 시점에 판정한다.
   호스트 왕복은 hostRequest(reqId 상관). 성공 시:
     · 발주처 드롭다운(dbCustomers)을 loadCustomers로 갱신
     · 이름변경은 과제 표기가 조인으로 따라오므로(과제는 번호로 가리킨다) loadProjects도 재호출
     · 관리 목록(custList)은 loadCustomersFull로 다시 읽어 그린다
   ★ 2026-10-15 — 개명·숨김·참조 수는 번호(customerId)로 보낸다(CODE-TABLE-IDS §4). 이름은 추가할 때만 보낸다.
     행의 data-id 가 번호, data-name 은 인라인 편집 가드(원래 이름 대조)용이다. */
let custList = [];            // [{id, name, active}] — 관리 모달이 마지막으로 읽은 전체 목록
let custBusy = false;         // 관리 왕복 중(중복 조작 방지)

function custMsgSet(html, tone){
  const m = document.getElementById('custMsg'); if(!m) return;
  m.innerHTML = html || '';
  m.style.color = tone === 'err' ? 'var(--danger)' : tone === 'ok' ? 'var(--accent-2)' : tone === 'busy' ? 'var(--accent)' : '';
}
/* ---------- 인라인 편집 가드 — 발주처·구분·상태·직급·소속 목록 공용 ----------
   목록 안에 저장하지 않은 이름변경(입력칸)·상위 변경(select)이 있는데 탭 전환·「숨김 표시」 토글이 목록을 다시 그리면
   그 편집은 말없이 사라졌다(2026-09-23 §3.4-B). 값이 그대로면 묻지 않고 진행하고(Esc 와 같다), 바뀌었으면 한 번 묻는다.
   ★ 판정은 DOM 만 본다 — 모듈 상태를 늘리지 않는다(ot 는 설계 §5.1 이 다섯 개로 고정). origOf(row) 가 그 행의 원래 이름. */
function inlineEditDirty(listId, origOf){
  const box = document.getElementById(listId); if(!box) return false;
  const inp = box.querySelector('.cust-row input[type=text]');
  if(inp){ const row = inp.closest('.cust-row'); return String(inp.value || '').trim() !== String((row && origOf(row)) || ''); }
  const sel = box.querySelector('.cust-row select');
  return !!(sel && sel.value);   // 상위 변경 후보를 골라 둔 상태
}
function guardInlineEdit(listId, origOf, proceed, revert){
  if(!inlineEditDirty(listId, origOf)){ proceed(); return; }
  confirmBox('편집 중인 항목', '저장하지 않은 변경이 있습니다. 버리고 계속할까요?', '버리고 계속', '계속 편집', { ok: 'danger', alt: 'safe' }).then(r => {
    if(r === 'ok') proceed();
    else if(typeof revert === 'function') revert();
  });
}
function openCustomerModal(){
  if(!HOST){ toast('발주처 관리는 데스크톱 위젯 전용입니다', 'warn'); return; }
  const inp = document.getElementById('custNewName'); if(inp) inp.value = '';
  custMsgSet('');
  openModal('#customerModal');
  reloadCustomerList({ fresh: true });
  //  ★ 「⚙ 관리」에 도킹돼 열렸으면 포커스를 옮기지 않는다(H12) — 왼쪽 목록에서 ↑/↓ 로 고르던 손을 뺏지 않는다.
  setTimeout(() => { const e = document.getElementById('custNewName'); if(e && !e.closest('.docked')){ try{ e.focus(); }catch(_){} } }, 30);
}
async function reloadCustomerList(opt){
  const box = document.getElementById('custList'); if(!box) return;
  //  ★ 세대 표식은 목록 상자(dataset.gen)에 둔다 — 모듈 상태를 늘리지 않는다. 늦게 온 옛 회신은 새 목록을 덮지 않는다(2026-09-23 §3.4-B).
  const gen = String((Number(box.dataset.gen) || 0) + 1); box.dataset.gen = gen;
  const fresh = !!(opt && opt.fresh) || !box.querySelector('.cust-row');   // 줄이 있으면 비우지 않는다(비우면 scrollTop 이 0 이 된다)
  if(fresh) box.innerHTML = `<div class="cust-empty">${ICON.spinner} 불러오는 중…</div>`;
  const res = await hostRequest('loadCustomersFull', {}, 20000);
  if(box.dataset.gen !== gen) return;   // 그 사이 다시 불렀다 — 이 회신은 낡았다
  if(!res || !res.ok){
    if(fresh) box.innerHTML = `<div class="cust-empty">발주처 목록을 불러오지 못했습니다.</div>`;
    else custMsgSet(ICON.alert + ' 발주처 목록을 불러오지 못했습니다.', 'err');
    return;
  }
  let arr = []; try{ arr = JSON.parse(res.list || '[]'); }catch(_){ arr = []; }
  custList = Array.isArray(arr)
    ? arr.map(x => ({ id: codeIdOf(x && x.id), name: String((x && x.name) || '').trim(), active: !(x && x.active === false) })).filter(x => x.name && x.id != null)
    : [];
  renderCustomerList();
}
//  ★ 쓰는 발주처만 그린다(ADMIN-HUB-4 후속 · 2026-10-06 PM) — 숨긴 발주처의 복구·영구 삭제는 회사 과제 휴지통(발주처 탭)이 한다.
//    편집 화면은 숨김만(ADMIN-HUB-3 의 원칙 · 직급·소속과 같다). 목록 데이터(custList)는 전부 들고 있다 — 그리는 것만 거른다.
function renderCustomerList(){
  const box = document.getElementById('custList'); if(!box) return;
  const rows = custList.filter(c => c.active);
  if(!rows.length){
    box.innerHTML = `<div class="cust-empty">활성 발주처가 없습니다.</div>`;
    return;
  }
  box.innerHTML = rows.map(c => {
    const nm = esc(c.name), id = esc(String(c.id));
    const act = `<button type="button" class="btn sm" data-custedit="${id}">이름변경</button>`
      + `<button type="button" class="btn sm danger" data-custhide="${id}">숨김</button>`;
    return `<div class="cust-row" role="listitem" data-id="${id}" data-name="${nm}"><span class="cust-nm" title="${nm}">${nm}</span>${act}</div>`;
  }).join('');
}
const custItem = id => custList.find(c => String(c.id) === String(id)) || null;
// 관리 조작 공통 왕복 — 성공 시 드롭다운·목록 갱신(이름변경은 과제 표기까지 → loadProjects).
//  forceToast — 성공 토스트를 화면이 정할 때만(숨김: 어디로 갔는지 말한다 · ADMIN-HUB-4 후속). 없으면 호스트 문장 그대로다.
async function custSend(cmd, params, okToast, onOk, forceToast){
  if(custBusy) return;
  custBusy = true; custMsgSet(ICON.spinner + ' 처리 중…', 'busy');
  let res;
  try{ res = await hostRequest(cmd, params, 20000); }
  finally{ custBusy = false; }
  if(res && res.ok){
    custMsgSet('');
    if(typeof onOk === 'function'){ try{ onOk(); }catch(_){} }
    toast(forceToast || res.msg || okToast, 'success');
    hpost({ cmd: 'loadCustomers' });                                  // 편집 폼 드롭다운 최신화(dbCustomers)
    if(cmd === 'renameCustomer') hpost({ cmd: 'loadProjects' });      // 과제의 발주처 표기 갱신(조인으로 따라온 새 이름)
    reloadCustomerList();
  }else{
    custMsgSet(ICON.alert + ' ' + esc((res && res.msg) || '처리하지 못했습니다.'), 'err');
    toast((res && res.msg) || '처리하지 못했습니다', 'error');
  }
}
function custDoAdd(){
  const inp = document.getElementById('custNewName');
  const name = inp ? String(inp.value || '').trim() : '';
  if(!name){ custMsgSet(ICON.alert + ' 발주처명을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  offEditGuard(() => custSend('addCustomer', { name }, '발주처를 추가했습니다', () => { if(inp) inp.value = ''; if(inp) inp.focus(); }));
}
function custDoHide(id){
  const customerId = codeIdOf(id); if(customerId == null) return;
  offEditGuard(async () => {
    // 막지는 않고 경고만(참조 과제 수). 조회 실패는 '모름'으로 정직하게 알린다 — 0건으로 위장하지 않는다.
    const rc = await hostRequest('customerRefCount', { customerId }, 15000);
    const known = !!(rc && rc.ok);
    const n = known ? (Number(rc.count) || 0) : 0;
    if(!known){
      const r = await confirmBox('발주처 숨김',
        `이 발주처를 쓰는 과제가 몇 건인지 확인하지 못했습니다(서버 응답 없음). 숨겨도 기존 과제 표기는 유지되고 언제든 복구할 수 있습니다. 계속할까요? 숨긴 항목은 공식 과제 화면의 '휴지통'에서 복구하거나 영구 삭제할 수 있습니다(관리자).`, '숨김');
      if(r !== 'ok') return;
    } else if(n > 0){
      const r = await confirmBox('발주처 숨김',
        `이 발주처를 쓰는 과제 ${n}건이 있습니다. 숨겨도 기존 과제 표기는 유지됩니다. 계속할까요? 숨긴 항목은 공식 과제 화면의 '휴지통'에서 복구하거나 영구 삭제할 수 있습니다(관리자).`, '숨김');
      if(r !== 'ok') return;
    }
    custSend('setCustomerActive', { customerId, active: false }, '발주처를 숨겼습니다', null, OT_HIDDEN_MSG);   // 「휴지통으로 옮겼습니다 · 복구는 🗑 휴지통에서」(직급·소속과 같은 말)
  });
}
// 인라인 이름변경 — 해당 행을 입력+저장/취소로 바꾼다(게이트 통과 후). 행은 번호(data-id)로 찾는다.
function custBeginRename(id){
  const it = custItem(id); if(!it) return;
  offEditGuard(() => {
    const box = document.getElementById('custList'); if(!box) return;
    const row = [...box.querySelectorAll('.cust-row')].find(r => r.dataset.id === String(it.id));
    if(!row) return;
    row.innerHTML = `<span class="cust-edit"><input type="text" maxlength="100" autocomplete="off" value="${esc(it.name)}"></span>`
      + `<button type="button" class="btn sm primary" data-custsave="${esc(String(it.id))}">저장</button>`
      + `<button type="button" class="btn sm" data-custcancel="1">취소</button>`;
    const inp = row.querySelector('input');
    if(inp){ inp.focus(); try{ inp.select(); }catch(_){}
      inp.addEventListener('keydown', ev => {
        if(ev.key === 'Enter'){ ev.preventDefault(); custCommitRename(it.id, row); }
        else if(ev.key === 'Escape'){ ev.preventDefault(); renderCustomerList(); }
      });
    }
  });
}
function custCommitRename(id, row){
  const it = custItem(id); if(!it) return;
  const inp = row.querySelector('input');
  const newName = inp ? String(inp.value || '').trim() : '';
  if(!newName){ custMsgSet(ICON.alert + ' 새 발주처명을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  if(newName === it.name){ renderCustomerList(); return; }   // 변경 없음 → 원복
  custSend('renameCustomer', { customerId: it.id, newName }, '발주처 이름을 변경했습니다');   // 이미 인증된 컨텍스트
}
/* ---------- 구분·상태 코드값 관리 — 발주처 관리(custSend/renderCustomerList)를 그대로 복제 ----------
   ★ 문은 하나다: 공식 과제 화면(#officialModal) 하단 줄의 「구분·상태 관리」(#offCodeMgr) — 2026-09-18 사용자 결정.
     편집 폼(#officialEditModal)은 고르기만 한다(폼 안의 링크는 없앴다).
   kind('section'|'status') 하나로 두 리스트를 한 모달에서 관리. 조작은 offEditGuard(위젯·온라인).
   호스트 왕복 = hostRequest. 성공 시 드롭다운(offSections/offStatuses)을 loadCodes로 갱신,
   개명은 과제 표기(section/status)가 조인으로 따라오므로 loadProjects도 재호출.
   ★ 2026-10-15 — 개명·숨김·순서·참조 수는 번호(id · ids)로 보낸다(CODE-TABLE-IDS §4). 이름은 추가할 때만 보낸다.
   ★ 2026-10-26: 어느 행도 따로 보호하지 않는다(PROJECT-ADMIN-UX §1.4). 구분 2, 상태 2 를 막던 보호는 선진행 잠금과
     진행중만 필터 때문에 있었고, 그 규칙들이 없어져 함께 없앴다. 숨김, 이름 바꾸기, 순서는 모든 행이 같다. */
let codeKind = 'section';    // 현재 탭
let codeList = [];           // [{id, name, active, sort}] — 현재 탭의 마지막 로드 목록
let codeBusy = false;

function codeMsgSet(html, tone){
  const m = document.getElementById('codeMsg'); if(!m) return;
  m.innerHTML = html || '';
  m.style.color = tone === 'err' ? 'var(--danger)' : tone === 'ok' ? 'var(--accent-2)' : tone === 'busy' ? 'var(--accent)' : '';
}
function codeKindLabel(){ return codeKind === 'status' ? '상태' : '구분'; }
function openCodeModal(kind){
  if(!HOST){ toast('구분·상태 관리는 데스크톱 위젯 전용입니다', 'warn'); return; }
  codeKind = (kind === 'status') ? 'status' : 'section';
  const inp = document.getElementById('codeNewName'); if(inp){ inp.value = ''; inp.placeholder = '새 ' + codeKindLabel() + '값'; }
  codeMsgSet('');
  codeSyncTabs();
  openModal('#codeModal');
  reloadCodeList({ fresh: true });
  setTimeout(() => { const e = document.getElementById('codeNewName'); if(e && !e.closest('.docked')){ try{ e.focus(); }catch(_){} } }, 30);   // 도킹이면 그대로(H12 · 발주처와 같다)
}
function codeSyncTabs(){
  const ts = document.getElementById('codeTabSection'), tt = document.getElementById('codeTabStatus');
  if(ts) ts.classList.toggle('on', codeKind === 'section');
  if(tt) tt.classList.toggle('on', codeKind === 'status');
  const inp = document.getElementById('codeNewName'); if(inp) inp.placeholder = '새 ' + codeKindLabel() + '값';
  const ov = document.getElementById('codeModal'); if(ov) ov.dataset.noteTab = codeKind;   // 아랫줄 안내 = 지금 칸의 문장만(ADMIN-HUB-4 후속)
}
function switchCodeKind(kind){
  codeKind = (kind === 'status') ? 'status' : 'section';
  codeMsgSet(''); codeSyncTabs(); reloadCodeList({ fresh: true });
}
async function reloadCodeList(opt){
  const box = document.getElementById('codeList'); if(!box) return;
  //  ★ 세대 표식은 목록 상자(dataset.gen)에 둔다 — 모듈 상태를 늘리지 않는다(2026-09-23 §3.4-B).
  const gen = String((Number(box.dataset.gen) || 0) + 1); box.dataset.gen = gen;
  const fresh = !!(opt && opt.fresh) || !box.querySelector('.cust-row');   // 줄이 있으면 비우지 않는다(비우면 scrollTop 이 0 이 된다)
  if(fresh) box.innerHTML = `<div class="cust-empty">${ICON.spinner} 불러오는 중…</div>`;
  const res = await hostRequest('getCodesFull', { kind: codeKind }, 20000);
  if(box.dataset.gen !== gen) return;   // 탭을 바꿨거나 다시 불렀다 — 이 회신은 낡았다(구분 회신이 상태 탭을 덮지 않게)
  if(!res || !res.ok){
    if(fresh) box.innerHTML = `<div class="cust-empty">목록을 불러오지 못했습니다.</div>`;
    else codeMsgSet(ICON.alert + ' 목록을 불러오지 못했습니다.', 'err');
    return;
  }
  let arr = []; try{ arr = JSON.parse(res.list || '[]'); }catch(_){ arr = []; }
  codeList = Array.isArray(arr)
    ? arr.map(x => ({ id: codeIdOf(x && x.id), name: String((x && x.name) || '').trim(), active: !(x && x.active === false), sort: Number(x && x.sort) || 0 })).filter(x => x.name && x.id != null)
    : [];
  renderCodeList();
}
//  ★ 쓰는 값만 그린다(ADMIN-HUB-4 후속) — 숨긴 구분·상태의 복구·영구 삭제는 회사 과제 휴지통(구분 · 상태 탭)이 한다.
function renderCodeList(){
  const box = document.getElementById('codeList'); if(!box) return;
  const rows = codeList.filter(c => c.active);
  if(!rows.length){
    box.innerHTML = `<div class="cust-empty">활성 값이 없습니다.</div>`;
    return;
  }
  // 활성 값끼리의 순서만 ▲▼ 노출(숨김은 순서 대상 아님). 첫/끝은 해당 방향 비활성.
  const active = rows.filter(c => c.active);
  box.innerHTML = rows.map((c, n) => {
    const nm = esc(c.name), id = esc(String(c.id));
    let ord = '';
    {
      const i = active.findIndex(a => a.id === c.id);
      ord = `<span class="code-ord">`
        + `<button type="button" class="btn sm" data-codeup="${id}"${i <= 0 ? ' disabled' : ''} title="위로">▲</button>`
        + `<button type="button" class="btn sm" data-codedown="${id}"${i >= active.length - 1 ? ' disabled' : ''} title="아래로">▼</button></span>`;
    }
    const hide = `<button type="button" class="btn sm danger" data-codehide="${id}">숨김</button>`;
    const act = `<button type="button" class="btn sm" data-codeedit="${id}">이름변경</button>` + hide;
    return `<div class="cust-row" role="listitem" data-id="${id}" data-name="${nm}"><span class="cust-nm" title="${nm}">${nm}</span>${ord}${act}</div>`;
  }).join('');
}
const codeItem = id => codeList.find(c => String(c.id) === String(id)) || null;
// 공통 왕복 — 성공 시 드롭다운(loadCodes)·목록 갱신. 개명은 과제 표기까지(loadProjects).
//  forceToast — 성공 토스트를 화면이 정할 때만(숨김: 어디로 갔는지 말한다 · ADMIN-HUB-4 후속). 없으면 호스트 문장 그대로다.
async function codeSend(cmd, params, okToast, onOk, forceToast){
  if(codeBusy) return;
  codeBusy = true; codeMsgSet(ICON.spinner + ' 처리 중…', 'busy');
  let res;
  try{ res = await hostRequest(cmd, Object.assign({ kind: codeKind }, params), 20000); }
  finally{ codeBusy = false; }
  if(res && res.ok){
    codeMsgSet('');
    if(typeof onOk === 'function'){ try{ onOk(); }catch(_){} }
    toast(forceToast || res.msg || okToast, 'success');
    hpost({ cmd: 'loadCodes' });                            // 편집 폼·필터 드롭다운 최신화
    if(cmd === 'codeRename') hpost({ cmd: 'loadProjects' }); // 과제의 구분/상태 표기 갱신(조인으로 따라온 새 이름)
    reloadCodeList();
  }else{
    codeMsgSet(ICON.alert + ' ' + esc((res && res.msg) || '처리하지 못했습니다.'), 'err');
    toast((res && res.msg) || '처리하지 못했습니다', 'error');
  }
}
function codeDoAdd(){
  const inp = document.getElementById('codeNewName');
  const name = inp ? String(inp.value || '').trim() : '';
  if(!name){ codeMsgSet(ICON.alert + ' ' + codeKindLabel() + '값을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  offEditGuard(() => codeSend('codeAdd', { name }, codeKindLabel() + '을(를) 추가했습니다', () => { if(inp){ inp.value = ''; inp.focus(); } }));
}
function codeDoHide(key){
  const id = codeIdOf(key); if(id == null) return;
  offEditGuard(async () => {
    // 참조 수 조회가 실패하면 '모름'이다 — 0건인 것처럼 조용히 넘어가지 않는다(잘못된 확신을 주므로).
    const rc = await hostRequest('codeRefCount', { kind: codeKind, id }, 15000);
    const known = !!(rc && rc.ok);
    const n = known ? (Number(rc.count) || 0) : 0;
    if(!known){
      const r = await confirmBox(codeKindLabel() + ' 숨김',
        `이 ${codeKindLabel()}을(를) 쓰는 과제가 몇 건인지 확인하지 못했습니다(서버 응답 없음). 숨겨도 기존 과제 표기는 유지되고 언제든 복구할 수 있습니다. 계속할까요? 숨긴 항목은 공식 과제 화면의 '휴지통'에서 복구하거나 영구 삭제할 수 있습니다(관리자).`, '숨김');
      if(r !== 'ok') return;
    } else if(n > 0){
      const r = await confirmBox(codeKindLabel() + ' 숨김',
        `이 ${codeKindLabel()}을(를) 쓰는 과제 ${n}건이 있습니다. 숨겨도 기존 과제 표기는 유지됩니다. 계속할까요? 숨긴 항목은 공식 과제 화면의 '휴지통'에서 복구하거나 영구 삭제할 수 있습니다(관리자).`, '숨김');
      if(r !== 'ok') return;
    }
    codeSend('codeSetActive', { id, active: false }, codeKindLabel() + '을(를) 숨겼습니다', null, OT_HIDDEN_MSG);   // 직급·소속과 같은 말(ADMIN-HUB-4 후속)
  });
}
//  ★ 고정 번호 행(선진행·종료)도 이름은 바꿀 수 있다 — 동작은 번호에 묶여 있다(CODE-TABLE-IDS §3).
function codeBeginRename(key){
  const it = codeItem(key); if(!it) return;
  offEditGuard(() => {
    const box = document.getElementById('codeList'); if(!box) return;
    const row = [...box.querySelectorAll('.cust-row')].find(r => r.dataset.id === String(it.id));
    if(!row) return;
    row.innerHTML = `<span class="cust-edit"><input type="text" maxlength="50" autocomplete="off" value="${esc(it.name)}"></span>`
      + `<button type="button" class="btn sm primary" data-codesave="${esc(String(it.id))}">저장</button>`
      + `<button type="button" class="btn sm" data-codecancel="1">취소</button>`;
    const inp = row.querySelector('input');
    if(inp){ inp.focus(); try{ inp.select(); }catch(_){}
      inp.addEventListener('keydown', ev => {
        if(ev.key === 'Enter'){ ev.preventDefault(); codeCommitRename(it.id, row); }
        else if(ev.key === 'Escape'){ ev.preventDefault(); renderCodeList(); }
      });
    }
  });
}
function codeCommitRename(key, row){
  const it = codeItem(key); if(!it) return;
  const inp = row.querySelector('input');
  const newName = inp ? String(inp.value || '').trim() : '';
  if(!newName){ codeMsgSet(ICON.alert + ' 새 ' + codeKindLabel() + '값을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  if(newName === it.name){ renderCodeList(); return; }
  codeSend('codeRename', { id: it.id, newName }, codeKindLabel() + '을(를) 변경했습니다');
}
// ▲▼ 순서 이동 — 현재 활성 순서에서 한 칸 스왑 후 전체 번호 배열을 codeReorder로 전송.
function codeMove(key, dir){
  offEditGuard(() => {
    const active = codeList.filter(c => c.active).map(c => c.id);
    const i = active.indexOf(codeIdOf(key)); if(i < 0) return;
    const j = i + (dir === 'up' ? -1 : 1);
    if(j < 0 || j >= active.length) return;
    const tmp = active[i]; active[i] = active[j]; active[j] = tmp;
    codeSend('codeReorder', { ids: active }, codeKindLabel() + ' 순서를 변경했습니다');
  });
}

/* ---------- 회의실 관리(관리자): 회사 공용 회의실 목록 room_code(docs/SHARED-ROOMS.md) ----------
   '⚙ 관리 › 🗓 일정 › 🚪 회의실'에 도킹되는 #roomAdminModal. 구분·상태 관리(codeSend, renderCodeList)와 같은 골격이다.
   ★ 조작은 전부 호스트 왕복(hostRequest) 한 길이다. 회신 {ok,msg,list} 의 list(호스트가 쓰기 뒤 새로 읽은 목록)가
     화면 목록(raList)이 된다. 화면이 스스로 목록을 고치지 않는다(직급·소속의 otSeat 과 같은 규칙).
   ★ 쓰기 권한은 호스트가 요청 시점에 판정한다(ProjectDb.OpenAdminAsync). 이 화면은 입구만 관리자에게 보인다.
   ★ 성공하면 loadCodes 로 장소 칸 추천(sharedRooms)도 새로 받는다. 열려 있는 일정 입력 창, 빠른 추가가 바로 따라온다.
   ★ 삭제는 확인 창 한 번이고 실행 취소는 없다. 어떤 기록도 회의실 번호를 가리키지 않아(장소는 글자) 휴지통을 두지 않는다. */
let raList = [];        // [{id, name, sort}]: 마지막으로 받은 관리 목록
let raLoaded = false;   // 이번 실행에서 관리 목록을 한 번이라도 받았나(개수 표시용)
let raBusy = false;
let raEditId = null;    // 그 자리에서 이름을 바꾸는 중인 줄의 번호
function raMsgSet(html, tone){
  const m = document.getElementById('raMsg'); if(!m) return;
  m.innerHTML = html || '';
  m.style.color = tone === 'err' ? 'var(--danger)' : tone === 'ok' ? 'var(--accent-2)' : tone === 'busy' ? 'var(--accent)' : '';
}
//  회신의 list(문자열 JSON) → [{id, name, sort}]. 못 읽으면 null(지금 화면을 그대로 둔다).
function raParse(json){
  let arr = null; try{ arr = JSON.parse(String(json == null ? '' : json)); }catch(_){ arr = null; }
  if(!Array.isArray(arr)) return null;
  return arr.map(x => ({ id: codeIdOf(x && x.id), name: locNorm(x && x.name), sort: Number(x && x.sort) || 0 })).filter(x => x.id != null && x.name);
}
const raItem = id => raList.find(r => String(r.id) === String(id)) || null;
//  같은 이름: 띄어쓰기와 대소문자만 다른 이름도 같은 이름으로 본다(호스트는 UNIQUE 로 다시 막는다).
const raDupOf = (name, exceptId) => raList.find(r => r.id !== exceptId && locKey(r.name) === locKey(name)) || null;
function raGuard(fn){
  if(!HOST){ toast('회의실 관리는 데스크톱 위젯 전용입니다', 'warn'); return; }
  if(!dbOnline){ toast('편집하려면 서버 연결이 필요합니다', 'warn'); return; }
  if(typeof fn === 'function') fn();   // 권한 판정은 호스트가 한다
}
function openRoomAdmin(){
  if(!HOST){ toast('회의실 관리는 데스크톱 위젯 전용입니다', 'warn'); return; }
  raEditId = null;
  const inp = document.getElementById('raNewName'); if(inp) inp.value = '';
  raMsgSet('');
  openModal('#roomAdminModal');
  raReload({ fresh: true });
  setTimeout(() => { const e = document.getElementById('raNewName'); if(e && !e.closest('.docked')){ try{ e.focus(); }catch(_){} } }, 30);   // 도킹이면 그대로(H12)
}
async function raReload(opt){
  const box = document.getElementById('raList'); if(!box) return;
  const gen = String((Number(box.dataset.gen) || 0) + 1); box.dataset.gen = gen;   // 늦게 온 회신이 새 회신을 덮지 않게
  const fresh = !!(opt && opt.fresh) || !box.querySelector('.cust-row');   // 줄이 있으면 비우지 않는다(비우면 scrollTop 이 0 이 된다)
  if(fresh) box.innerHTML = `<div class="cust-empty">${ICON.spinner} 불러오는 중…</div>`;
  let res = null;
  try{ res = await hostRequest('roomsFull', {}, 20000); }catch(_){ res = null; }
  if(box.dataset.gen !== gen) return;
  const list = (res && res.ok) ? raParse(res.list) : null;
  if(!list){
    const msg = (res && res.msg) || '회의실 목록을 불러오지 못했습니다.';
    if(fresh) box.innerHTML = `<div class="cust-empty">${esc(msg)}</div>`;
    else raMsgSet(ICON.alert + ' ' + esc(msg), 'err');
    return;
  }
  raList = list; raLoaded = true; raEditId = null;
  raRender();
}
function raRender(flashId, errId){
  const box = document.getElementById('raList'); if(!box) return;
  if(!raList.length){
    box.innerHTML = '<div class="cust-empty">등록된 회의실이 없습니다.</div>';
    return;
  }
  box.innerHTML = raList.map((r, i) => {
    const id = esc(String(r.id)), nm = esc(r.name);
    if(raEditId === r.id){
      return `<div class="cust-row" role="listitem" data-id="${id}"><span class="cust-edit"><input type="text" maxlength="40" autocomplete="off" spellcheck="false" value="${nm}" aria-label="${nm} 새 이름"></span>`
        + `<button type="button" class="btn sm primary" data-rasave="${id}">저장</button><button type="button" class="btn sm" data-racancel="1">취소</button></div>`;
    }
    return `<div class="cust-row${flashId === r.id ? ' ra-flash' : ''}${errId === r.id ? ' ra-flash-err' : ''}" role="listitem" data-id="${id}">`
      + LOC_ROOM_IC + `<span class="cust-nm" title="${nm}">${nm}</span>`
      + `<span class="code-ord"><button type="button" class="btn sm" data-raup="${id}"${i === 0 ? ' disabled' : ''} title="위로" aria-label="${nm} 위로">▲</button>`
      + `<button type="button" class="btn sm" data-radown="${id}"${i === raList.length - 1 ? ' disabled' : ''} title="아래로" aria-label="${nm} 아래로">▼</button></span>`
      + `<button type="button" class="btn sm" data-raedit="${id}">이름변경</button>`
      + `<button type="button" class="btn sm danger" data-radel="${id}">삭제</button></div>`;
  }).join('');
  if(raEditId != null){
    const inp = box.querySelector('.cust-edit input');
    if(inp){ try{ inp.focus(); inp.select(); }catch(_){} }
  }
}
//  공통 왕복: 성공이면 회신의 새 목록으로 다시 그리고, 장소 칸 추천(loadCodes)도 새로 받는다.
//    실패면 호스트 문장을 그대로 보인다. 회신에 목록이 실려 왔으면(예: 화면이 낡았다) 그 목록으로 바로잡는다.
async function raSend(cmd, params, onOk, flashOf){
  if(raBusy){ toast('처리하는 중입니다. 잠시 후 다시 시도하세요', 'warn'); return false; }
  raBusy = true; raMsgSet(ICON.spinner + ' 처리 중…', 'busy');
  const ov = document.getElementById('roomAdminModal'); if(ov) ov.dataset.busy = '1';
  let res = null;
  try{ res = await hostRequest(cmd, params || {}, 20000); }catch(_){ res = null; }
  finally{ raBusy = false; if(ov) delete ov.dataset.busy; }
  const list = res ? raParse(res.list) : null;
  if(res && res.ok){
    raMsgSet('');
    raEditId = null;
    if(list){ raList = list; raLoaded = true; }
    if(typeof onOk === 'function'){ try{ onOk(); }catch(_){} }
    if(list) raRender(typeof flashOf === 'function' ? flashOf(raList) : null); else raReload();
    toast(res.msg || '저장했습니다', 'success');
    hpost({ cmd: 'loadCodes' });   // 장소 칸 추천(sharedRooms) 최신화. 열린 일정 입력 창, 빠른 추가가 따라온다
    return true;
  }
  if(list && raEditId == null){ raList = list; raLoaded = true; raRender(); }
  raMsgSet(ICON.alert + ' ' + esc((res && res.msg) || '처리하지 못했습니다.'), 'err');
  toast((res && res.msg) || '처리하지 못했습니다', 'error');
  return false;
}
function raDoAdd(){
  const inp = document.getElementById('raNewName');
  const name = locNorm(inp ? inp.value : '');
  if(!name){ raMsgSet(ICON.alert + ' 회의실 이름을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  if(name.length > 40){ raMsgSet(ICON.alert + ' 회의실 이름은 40자까지 입니다.', 'err'); if(inp) inp.focus(); return; }
  const d = raDupOf(name, null);
  if(d){
    raMsgSet(ICON.alert + ' ' + esc("'" + d.name + "'은(는) 이미 목록에 있습니다."), 'err');
    raRender(null, d.id);
    if(inp){ inp.focus(); try{ inp.select(); }catch(_){} }
    return;
  }
  raGuard(() => raSend('roomAdd', { name }, () => { if(inp){ inp.value = ''; inp.focus(); } },
    rows => { const r = rows.find(x => locKey(x.name) === locKey(name)); return r ? r.id : null; }));
}
function raBeginRename(key){
  const it = raItem(key); if(!it) return;
  raGuard(() => { raEditId = it.id; raMsgSet(''); raRender(); });
}
function raCommitRename(key){
  const it = raItem(key); if(!it) return;
  const inp = document.querySelector('#raList .cust-edit input');
  const name = locNorm(inp ? inp.value : '');
  if(!name){ raMsgSet(ICON.alert + ' 새 이름을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  if(name.length > 40){ raMsgSet(ICON.alert + ' 회의실 이름은 40자까지 입니다.', 'err'); if(inp) inp.focus(); return; }
  if(name === it.name){ raEditId = null; raMsgSet(''); raRender(); return; }
  const d = raDupOf(name, it.id);
  if(d){ raMsgSet(ICON.alert + ' ' + esc("'" + d.name + "'은(는) 이미 목록에 있습니다."), 'err'); if(inp) inp.focus(); return; }
  raGuard(() => raSend('roomRename', { id: it.id, newName: name }, null, () => it.id));
}
function raCancelRename(){ raEditId = null; raMsgSet(''); raRender(); }
//  ▲▼: 지금 목록에서 한 칸 바꾼 뒤 번호 배열 전체를 보낸다(호스트가 지금 집합과 대조한다).
function raMove(key, dir){
  const id = codeIdOf(key); if(id == null) return;
  const ids = raList.map(r => r.id);
  const i = ids.indexOf(id), j = i + (dir === 'up' ? -1 : 1);
  if(i < 0 || j < 0 || j >= ids.length) return;
  const t = ids[i]; ids[i] = ids[j]; ids[j] = t;
  raGuard(async () => {
    const ok = await raSend('roomReorder', { ids }, null, () => id);
    if(!ok) return;
    const box = document.getElementById('raList'); if(!box) return;
    const b = box.querySelector('[data-ra' + dir + '="' + id + '"]');
    const other = box.querySelector('[data-ra' + (dir === 'up' ? 'down' : 'up') + '="' + id + '"]');
    try{ if(b && !b.disabled) b.focus(); else if(other) other.focus(); }catch(_){}
  });
}
function raDoDelete(key){
  const it = raItem(key); if(!it) return;
  raGuard(async () => {
    const r = await confirmBox('회의실 삭제', "'" + it.name + "' 회의실을 목록에서 지울까요?\n일정에 이미 적힌 장소 글자는 그대로 남습니다.", '삭제');
    if(r !== 'ok') return;
    const ok = await raSend('roomDelete', { id: it.id });
    if(!ok) return;
    const box = document.getElementById('raList');
    const nx = box && box.querySelector('.cust-row .btn'); const add = document.getElementById('raNewName');
    try{ if(nx) nx.focus(); else if(add) add.focus(); }catch(_){}
  });
}
function raListClick(ev){
  const t = ev.target;
  const up = t.closest('[data-raup]'); if(up){ raMove(up.dataset.raup, 'up'); return; }
  const dn = t.closest('[data-radown]'); if(dn){ raMove(dn.dataset.radown, 'down'); return; }
  const eb = t.closest('[data-raedit]'); if(eb){ raBeginRename(eb.dataset.raedit); return; }
  const db = t.closest('[data-radel]'); if(db){ raDoDelete(db.dataset.radel); return; }
  const vb = t.closest('[data-rasave]'); if(vb){ raCommitRename(vb.dataset.rasave); return; }
  const cb = t.closest('[data-racancel]'); if(cb){ raCancelRename(); return; }
}
//  그 자리 이름 바꾸기: Enter 저장, Esc 취소(창은 닫지 않는다)
function raListKey(ev){
  if(!(ev.target && ev.target.closest && ev.target.closest('.cust-edit'))) return;
  if(ev.isComposing || ev.keyCode === 229) return;
  if(ev.key === 'Enter'){ ev.preventDefault(); if(raEditId != null) raCommitRename(raEditId); }
  else if(ev.key === 'Escape'){ ev.preventDefault(); ev.stopPropagation(); raCancelRename(); }
}

/* ---------- 직급·소속 관리 — title_code/org_unit 마스터(관리자 전용 · 설계 docs/ORG-TITLE-ADMIN.md) ----------
   「구분·상태 관리」의 골격에 소속 트리를 더한 한 화면. 조작은 전부 호스트 왕복 한 길(hostRequest)이고,
   회신에 실려 온 갱신 목록(orgTitle)이 화면에 닿는 문은 **하나다**(otSeat) — 화면이 스스로 목록을 고치지 않는다.
   ★ 화면은 정렬하지도 다시 묶지도 않는다: units 는 호스트가 깊이우선으로 준 그대로 그리고 depth 로만 들여쓴다.
     순서를 정하는 곳이 둘이면 반드시 갈린다(명부 §5.3 과 같은 규칙).
   ★ 닫을 때 「구성원 편집」을 다시 읽는다(otAfterClose) — 드롭다운 소스의 정본은 membersGet 이다. */
// 모듈 상태는 이 넷뿐이다(설계 §5.1) — 요청 표·워치독·보류 큐를 두지 않는다(그것들이 배달을 둘로 가른다).
//   ★ 「숨긴 값도 표시」(__otShowHidden)는 없앴다(ADMIN-HUB-3 M4) — 숨긴 값은 이 화면에 서지 않는다(복구는 사람 휴지통).
let __otData = null, __otTab = 'title', __otBusy = false, __otSaving = false;

const otTitles = () => (__otData && Array.isArray(__otData.titles)) ? __otData.titles : [];
const otUnits  = () => (__otData && Array.isArray(__otData.units))  ? __otData.units  : [];
const otAdmin  = () => !!(__otData && __otData.admin === true);   // 관리자 여부는 **호스트가 정한 값**이다
//  행 열쇠는 둘 다 번호다 — 소속은 orgId, 직급은 titleId(CODE-TABLE-IDS §4 · org_id 선례).
const otItem   = key => (__otTab === 'unit')
  ? otUnits().find(u => u && String(u.orgId) === String(key))
  : otTitles().find(t => t && String(t.titleId) === String(key));
// [추가]가 꺼지는 규칙 한 곳 — 렌더(otSyncAdd)와 잠금(otSyncControls)이 같은 식을 본다.
//   ★ 상위를 안 고르면 꺼진다: 상위 없는 조직은 새 최상위가 되는데 최상위는 하나뿐이다(설계 §3.2).
const otAddDisabled = () => {
  const sel = document.getElementById('otNewParent');
  return !otAdmin() || __otSaving || (__otTab === 'unit' && !(sel && sel.value));
};

function otMsgSet(text, tone){
  const m = document.getElementById('otMsg'); if(!m) return;
  m.textContent = String(text == null ? '' : text);   // 이름은 사용자 데이터다 — textContent 로만
  m.style.color = tone === 'err' ? 'var(--danger)' : '';
}

// 진입점 — 열 때마다 orgTitleGet 을 새로 부른다(캐시 금지: 낡은 목록은 이미 숨긴 것을 다시 숨기게 한다).
//   ★ 모달은 회신을 기다리지 않고 먼저 연다(openTrash 와 같은 이유) — 대신 '불러오는 중…'을 띄운다.
//  tab — 'title' | 'unit'(ADMIN-HUB-4 N4: 관리 화면의 「직급」·「소속」 항목이 그 탭으로 연다 · 없으면 직급).
async function openOrgTitle(tab){
  if(__otBusy){ toast('불러오는 중입니다. 잠시 후 다시 시도하세요', 'warn'); return; }   // 재진입 가드 — 늦게 온 회신이 먼저 온 것을 덮지 않게. 조용히 삼키면 '버튼이 고장났다'가 된다(trSend/otSend 와 같은 문구).
  __otBusy = true;
  __otData = null; __otTab = (tab === 'unit') ? 'unit' : 'title';   // 지난번 화면을 한 조각도 남기지 않는다
  const inp = document.getElementById('otNewName'); if(inp) inp.value = '';
  otMsgSet('');
  otRender(); otSyncAdd();
  const sc = document.getElementById('otScope'); if(sc) sc.textContent = '불러오는 중…';
  openModal('#orgTitleModal');
  if(!HOST){ __otBusy = false; otFail('데스크톱 위젯에서만 동작합니다.'); return; }
  let r = null;
  try{ r = await hostRequest('orgTitleGet', {}, 12000); }catch(_){ r = null; }
  __otBusy = false;
  //  회신 덩어리는 쓰기 회신의 목록(otSeat)과 **같은 모양**이다 — 호스트가 {ok,data} 로 감싸도 그대로 읽는다.
  const d = (r && r.data) ? r.data : r;
  if(!(d && d.found)){ otFail((d && d.msg) || (r && r.msg) || '직급·소속을 불러오지 못했습니다. 잠시 후 다시 시도하세요.'); return; }
  otApplyData(d);
}

// 회신 한 덩어리를 화면 상태로 옮긴다 — 첫 조회와 쓰기 회신(otSeat)이 **같은 함수**를 쓴다.
function otApplyData(d){
  __otData = d || null;
  otRender();
  otSyncAdd();
}

// 쓰기 회신의 갱신 목록이 화면에 닿는 **한 길**(문자열 JSON).
//   ★ 못 읽으면 직전 화면을 그대로 둔다 — 빈 화면보다 낡은 화면이 낫다(추측한 목록은 그리지 않는다).
function otSeat(json){
  let d = null;
  try{ d = JSON.parse(String(json == null ? '' : json)); }catch(_){ d = null; }
  if(d && d.found) otApplyData(d);
}

// 추가 입력줄의 상태 — 탭이 무엇을 받는지가 여기서 갈린다(직급은 이름만 · 소속은 상위가 먼저다).
//   ★ 상위 드롭다운은 목록이 새로 앉을 때마다 다시 만든다. 고르던 상위는 그대로 되돌린다(그 조직이 남아 있으면).
function otSyncAdd(){
  const unit = __otTab === 'unit';
  const sel = document.getElementById('otNewParent');
  const inp = document.getElementById('otNewName');
  const add = document.getElementById('otAddBtn');
  if(inp){ inp.placeholder = unit ? '새 팀' : '새 직급'; inp.maxLength = unit ? 50 : 30; inp.disabled = !otAdmin(); }
  if(sel){
    sel.classList.toggle('hidden', !unit);   // 직급 탭에는 상위가 없다(빈 칸만 두면 무엇을 고르는 자리인지 흐려진다)
    const keep = String(sel.value || '');
    while(sel.firstChild) sel.removeChild(sel.firstChild);
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '상위 조직 선택'; sel.appendChild(o0);
    for(const u of otUnits()){
      if(!u || u.active === false) continue;
      const o = document.createElement('option');
      o.value = String(u.orgId);
      //  들여쓰기는 공백으로 준다 — <option> 안에서는 padding 이 먹지 않는다(플랫폼 기본 목록).
      o.textContent = ' '.repeat((Number(u.depth) || 0) * 2) + String(u.name || '');
      sel.appendChild(o);
    }
    sel.value = keep;
    sel.disabled = !otAdmin() || __otSaving;
  }
  if(add) add.disabled = otAddDisabled();
}

// 행 버튼 한 틀 — **구조적으로 꺼야 하는** 버튼은 data-otoff 를 달아 둔다(재직자가 있다 · 끝에 닿았다 · 상위가 숨김).
//   ★ 잠금(otSyncControls)은 그 표식을 읽는다: 왕복 한 번이 '숨길 수 없음'을 뒤집지 않게 규칙을 한 벌로 둔다.
//   ★ 사유는 title 에 붙인다(휴지통의 deletable/why 와 같은 손) — 눌러 봐야 거부되는 버튼은 이유를 알려 주지 않는다.
function otBtn(op, key, label, cls, off, why){
  const b = document.createElement('button');
  b.type = 'button'; b.className = cls; b.textContent = label;
  b.dataset.otop = op; b.dataset.otkey = String(key);
  if(off) b.dataset.otoff = '1';
  if(why) b.title = why;
  b.disabled = !!off || __otSaving;
  return b;
}

// 목록을 맨 위로 — '보이는 목록이 통째로 갈렸다'를 **아는 쪽**이 부른다(탭 전환·「숨긴 값도 표시」).
//   ★ uaListTop 과 같은 규약이다: 렌더는 자기가 왜 불렸는지 모르므로 자리는 호출부가 정한다(2026-09-18).
function otListTop(){ const l = document.getElementById('otList'); if(l) l.scrollTop = 0; }

// 탭 + 목록 렌더 — innerHTML 금지(이름은 DB 문자열이다).
//   ★ 관리자가 아니면 행도 컨트롤도 만들지 않는다(숨김이 아니라 부재). 안내 한 줄은 남긴다: 빈 화면은 고장으로 보인다.
//   ★ 쓰기 왕복 중(__otSaving)이면 **끈 채로 그린다** — 잠금을 나중에 칠하면 회신이 목록을 다시 만드는 순간 증발한다.
//   ★ 보던 자리는 지역 변수로 들었다 놓는다(trRender 와 같은 한 벌). 한 건 고칠 때마다 맨 위로 튀면 다음 대상을 다시 찾아야 한다.
function otRender(){
  const list = document.getElementById('otList'); if(!list) return;
  const sc = document.getElementById('otScope');
  const unit = __otTab === 'unit';
  { const ov = document.getElementById('orgTitleModal'); if(ov) ov.dataset.noteTab = __otTab; }   // 아랫줄 안내 = 지금 칸의 문장만(ADMIN-HUB-4 후속)
  for(const id of ['otTabTitle', 'otTabUnit']){
    const t = document.getElementById(id); if(!t) continue;
    const on = (String(t.dataset.kind || '') === __otTab);
    t.classList.toggle('on', on);
    t.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  const keepTop = list.scrollTop;
  //  ★ 되돌릴 것 둘을 **먼저** 적어 둔다(2026-09-18 · uaRender 와 같은 규율): 보던 자리(scrollTop)와
  //    지금 쥐고 있는 컨트롤의 신원(행 열쇠 data-otkey + data-otop). 노드가 아니라 **신원**인 이유는
  //    이 목록이 ▲▼·숨김·복구 회신마다 통째로 새로 만들어지기 때문이다 — 옛 노드는 버려진다.
  //    목록 밖(탭·추가줄)의 포커스는 잡지 않는다: 남의 포커스를 뺏어 오면 안 된다.
  const act = document.activeElement;
  const inList = !!(act && list.contains(act));
  const keepRow = (inList && act.closest) ? act.closest('[data-otkey]') : null;
  const keepKey = keepRow ? String(keepRow.dataset.otkey || '') : '';
  const keepOp = (inList && act.dataset) ? String(act.dataset.otop || '') : '';
  while(list.firstChild) list.removeChild(list.firstChild);
  if(!otAdmin()){
    //  호스트가 사유를 실어 보내면 그것을 쓴다(비활성 계정은 '관리자가 아니다'와 이유가 다르다).
    const why = (__otData && __otData.msg) ? String(__otData.msg)
              : (__otData ? '관리자만 사용할 수 있습니다.' : '불러오는 중…');
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    d.textContent = why;
    list.appendChild(d);
    if(sc) sc.textContent = why;
    return;
  }
  //  ★ 쓰는 항목만 그린다(ADMIN-HUB-3 M4) — 숨긴 값은 이 화면에 서지 않는다. 복구는 사람 휴지통(소속·직급 탭)이 한다:
  //    편집 화면은 숨김만, 복구·영구 삭제는 휴지통(2026-10-02 사용자 결정 · 구성원의 퇴사 처리와 같은 원칙).
  const rows = (unit ? otUnits() : otTitles()).filter(x => x && x.active !== false);
  if(sc) sc.textContent = unit
    ? ('조직 ' + rows.length + '개')
    : ('직급 ' + rows.length + '개');
  //  ▲▼ 는 **활성끼리**만 오간다(숨김은 순서 대상이 아니다). 소속은 그 위에 '같은 상위' 조건이 하나 더 붙는다.
  const actTitles = otTitles().filter(t => t && t.active !== false);
  const actUnits  = otUnits().filter(u => u && u.active !== false);
  const pkey = v => String(v == null ? '' : v);
  for(const it of rows){
    const nm = String(it.name || '');
    const key = unit ? String(it.orgId) : String(it.titleId);
    const users = Number(it.users) || 0;
    const kids = unit ? (Number(it.children) || 0) : 0;
    const row = document.createElement('div');
    row.className = 'cust-row';
    row.setAttribute('role', 'listitem');
    row.dataset.otkey = key;
    //  ★ 행 자체를 **포커스 받을 수 있게** 둔다(탭 순서에는 끼지 않는다 · uaRender 의 행과 같은 규칙):
    //    잠금(lockLineBtn)이 물러설 자리이자, 쥐고 있던 버튼이 사라진 렌더에서 되돌아갈 자리다.
    row.tabIndex = -1;
    const nmEl = document.createElement('span');
    nmEl.className = 'cust-nm';
    nmEl.textContent = nm; nmEl.title = nm;
    //  소속은 깊이만큼 들여쓴다(▸ 없이) — 트리 모양은 호스트가 준 depth 가 전부다.
    if(unit) nmEl.style.paddingLeft = ((Number(it.depth) || 0) * 16) + 'px';
    row.appendChild(nmEl);
    {
      const arr = unit ? actUnits.filter(u => pkey(u.parentId) === pkey(it.parentId)) : actTitles;
      const i = unit ? arr.findIndex(u => String(u.orgId) === key) : arr.findIndex(t => String(t.titleId) === key);
      const ord = document.createElement('span'); ord.className = 'code-ord';
      ord.appendChild(otBtn('up', key, '▲', 'btn sm', i <= 0, '위로'));
      ord.appendChild(otBtn('down', key, '▼', 'btn sm', i < 0 || i >= arr.length - 1, '아래로'));
      row.appendChild(ord);
    }
    {
      row.appendChild(otBtn('rename', key, '이름변경', 'btn sm', false, ''));
      //  상위 변경은 **관리창의 일**이다(설계 §3.2) — 팀을 옮기면 그 팀 소속자 전원이 번호로 따라온다.
      if(unit) row.appendChild(otBtn('move', key, '상위 변경', 'btn sm', false, ''));
      //  숨길 수 없는 사유는 화면 힌트다 — 최종 판정은 호스트가 같은 트랜잭션에서 다시 센다.
      //  ★ ADMIN-HUB-4 N2 — 사유는 **줄 배지가 아니라 꺼진 [숨김]이** 말한다: 지금 숫자로 지은 구체 문장
      //    (「재직자 3명 · 하위 조직 2개가 있어 숨길 수 없습니다」)을 title(마우스)과 aria-describedby(낭독기)에 같이 단다.
      //    disabled 가 아니라 aria-disabled 다 — 포커스가 닿아야 키보드 사용자도 그 문장을 듣는다. 누르면 아무것도 하지 않는다(otListClick).
      //    0 인 숫자는 문장에 넣지 않는다(「재직자 0명」은 이유가 아니다). 조사는 마지막 낱말이 정한다(명 → 이 · 개 → 가).
      let why = '';
      if(unit && it.parentId == null) why = '최상위 조직은 숨길 수 없습니다';
      else {
        const parts = [];
        if(users > 0) parts.push('재직자 ' + users + '명');
        if(unit && kids > 0) parts.push('하위 조직 ' + kids + '개');
        if(parts.length){
          const last = parts[parts.length - 1];
          why = parts.join('과 ') + (last.endsWith('명') ? '이' : '가') + ' 있어 숨길 수 없습니다'
              + (unit ? '. 먼저 옮기거나 숨기세요' : '. 먼저 직급을 바꾸세요');
        }
      }
      const hb = otBtn('hide', key, '숨김', 'btn sm danger', false, why);
      if(why){
        hb.dataset.otwhy = '1';
        hb.setAttribute('aria-disabled', 'true');
        const wd = document.createElement('span');
        wd.className = 'sr-only'; wd.id = 'otWhy-' + list.children.length; wd.textContent = why;
        hb.setAttribute('aria-describedby', wd.id);
        row.appendChild(wd);
      }
      row.appendChild(hb);
    }
    list.appendChild(row);
  }
  if(!rows.length){
    const e = document.createElement('div'); e.className = 'cust-empty';
    e.textContent = '활성 값이 없습니다.';
    list.appendChild(e);
  }
  list.scrollTop = keepTop;
  //  ★ 쥐고 있던 컨트롤이 **같은 신원으로** 다시 서 있으면 포커스도 돌려준다. 그 버튼이 없어졌거나
  //    꺼져 있으면(왕복 중이다) 그 행으로 물러난다 — 없는 자리를 억지로 만들지 않는다.
  //    값으로 셀렉터를 짓지 않는 이유는 otRowOf 와 같다: 직급 열쇠는 한글 이름이라 이스케이프가 낀다.
  if(keepKey){
    const row = otRowOf(keepKey);
    if(row){
      let tgt = null;
      if(keepOp) for(const b of row.querySelectorAll('[data-otop]')){
        if(String(b.dataset.otop || '') === keepOp && !b.disabled){ tgt = b; break; }
      }
      try{ (tgt || row).focus(); }catch(_){}
    }
  }
}

// 컨트롤 상태를 **그 자리에서** 다시 정한다 — 목록을 다시 그리지 않는다(trSyncControls 와 같은 규율).
//   ★ 행 버튼은 렌더가 달아 둔 표식(data-otoff)과 __otSaving 둘만 본다. 사유를 여기 다시 적으면 둘이 갈린다.
function otSyncControls(){
  const list = document.getElementById('otList');
  //  ★ 잠금은 **lockLineBtn 으로** 건다(2026-09-18): 포커스를 쥔 버튼을 그냥 끄면 브라우저가 포커스를
  //    body 로 떨어뜨린다(그 뒤 Tab 은 문서 처음부터 다시 시작한다). 행(.cust-row · tabIndex=-1)이
  //    물러설 자리를 받아 두고, 풀리면 그 버튼으로 돌아온다 — 명부·휴지통과 **같은 한 벌**이다.
  //    ㆍ구조적으로 꺼야 하는 버튼(data-otoff)의 뜻은 그대로다: 왕복 한 번이 '숨길 수 없음'을 뒤집지 않는다.
  if(list){
    for(const b of list.querySelectorAll('button')) lockLineBtn(b, __otSaving || b.dataset.otoff === '1');
    //  ★ 인라인 편집 줄의 <select>(상위 변경 후보)도 함께 잠근다 — 버튼만 끄면 왕복 중에 상위를 고를 수 있고,
    //    그 값은 어디로도 가지 않는다([적용]이 꺼져 있다).
    for(const s of list.querySelectorAll('select')) s.disabled = __otSaving;
  }
  const add = document.getElementById('otAddBtn'); if(add) add.disabled = otAddDisabled();
  const sel = document.getElementById('otNewParent'); if(sel) sel.disabled = __otSaving || !otAdmin();
  for(const id of ['otTabTitle', 'otTabUnit']){ const t = document.getElementById(id); if(t) t.disabled = __otSaving; }
}

// 쓰기 왕복 한 곳 — 여덟 명령이 같은 가드·같은 잠금·같은 좌석(otSeat)을 쓴다.
//   ★ 화면이 권한을 미리 막지 않는다(USER-LOGIN §3.3) — 판정은 호스트가 요청 시점에 한다.
//   ★ 거부 문장은 **다시 쓰지 않는다**: 호스트가 사용자 문장으로 만들었다(hostWriteMsg 가 '회신 없음'만 가른다).
//   ★ 왕복 중에는 dataset.busy 가 닫기를 막는다(closeOverlay) — 결과를 알릴 곳이 사라지지 않게.
//   ★ okMsg — 성공 토스트를 화면이 정할 때만(숨김: 어디로 갔는지 말한다 · M4). 없으면 호스트 문장 그대로다.
async function otSend(cmd, params, okMsg){
  if(!HOST){ toast('데스크톱 위젯에서만 동작합니다', 'warn'); return null; }
  if(__otSaving){ toast('처리 중입니다. 잠시 후 다시 시도하세요', 'warn'); return null; }   // 조용히 버리지 않는다
  const ov = document.getElementById('orgTitleModal');
  let rep = null;
  __otSaving = true; otSyncControls(); if(ov) ov.dataset.busy = '1';
  try{ rep = await hostRequest(cmd, params || {}, 20000); }
  catch(_){ rep = null; }
  finally{ __otSaving = false; otSyncControls(); if(ov) delete ov.dataset.busy; }
  //  낡은 화면·'이미 그 상태' 거부에도 갱신 목록이 실려 온다 — 실려 왔으면 앉힌다(다음 시도가 옳은 값을 보게).
  if(rep && rep.orgTitle) otSeat(rep.orgTitle);
  if(rep && rep.ok) toast(okMsg || rep.msg || '처리했습니다', 'success');
  else toast(hostWriteMsg(rep) || '처리하지 못했습니다', 'error');
  return rep;
}

function otDoAdd(){
  const unit = __otTab === 'unit';
  const inp = document.getElementById('otNewName');
  const sel = document.getElementById('otNewParent');
  const name = inp ? String(inp.value || '').trim() : '';
  if(!name){ otMsgSet((unit ? '팀' : '직급') + ' 이름을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  if(unit && !(sel && sel.value)){ otMsgSet('상위 조직을 고르세요.', 'err'); if(sel) sel.focus(); return; }
  otMsgSet('');
  const p = unit ? { name: name, parentId: Number(sel.value) } : { name: name };
  otSend(unit ? 'unitAdd' : 'titleAdd', p).then(rep => {
    if(rep && rep.ok && inp){ inp.value = ''; try{ inp.focus(); }catch(_){} }
  });
}

// 이름변경은 **행 안에서** 입력칸으로 바뀐다(codeBeginRename 골격) — 좁은 폭에 확인창을 하나 더 띄우지 않는다.
function otRowOf(key){
  const list = document.getElementById('otList'); if(!list) return null;
  for(const r of list.querySelectorAll('.cust-row')) if(String(r.dataset.otkey || '') === String(key)) return r;
  return null;
}
//  가드(guardInlineEdit)용 — 편집 중인 행의 원래 이름. 행은 data-otkey 만 알고 이름은 회신 덩어리(__otData)에 있다.
function otRowOrig(row){ const it = otItem(row.dataset.otkey); return it ? String(it.name || '') : ''; }
function otBeginRename(key){
  const it = otItem(key); if(!it) return;
  const row = otRowOf(key); if(!row) return;
  const unit = __otTab === 'unit';
  while(row.firstChild) row.removeChild(row.firstChild);
  const wrap = document.createElement('span'); wrap.className = 'cust-nm cust-edit';
  const inp = document.createElement('input');
  inp.type = 'text'; inp.autocomplete = 'off'; inp.maxLength = unit ? 50 : 30; inp.value = String(it.name || '');
  wrap.appendChild(inp); row.appendChild(wrap);
  row.appendChild(otBtn('save', key, '저장', 'btn sm primary', false, ''));
  row.appendChild(otBtn('cancel', key, '취소', 'btn sm', false, ''));
  inp.addEventListener('keydown', ev => {
    if(ev.key === 'Enter'){ ev.preventDefault(); otCommitRename(key); }
    else if(ev.key === 'Escape'){ ev.preventDefault(); otRender(); }
  });
  try{ inp.focus(); inp.select(); }catch(_){}
}
function otCommitRename(key){
  const it = otItem(key); if(!it) return;
  const row = otRowOf(key);
  const inp = row ? row.querySelector('input') : null;
  const newName = inp ? String(inp.value || '').trim() : '';
  const oldName = String(it.name || '');
  if(!newName){ otMsgSet('새 이름을 입력하세요.', 'err'); if(inp) inp.focus(); return; }
  if(newName === oldName){ otRender(); return; }   // 변경 없음 → 원복(왕복을 만들지 않는다)
  otMsgSet('');
  if(__otTab === 'unit') otSend('unitRename', { orgId: Number(key), newName: newName });
  else otSend('titleRename', { titleId: Number(key), newName: newName });
}

// 숨김 — 확인 한 번(되돌릴 수 있는 조작이라 이름 입력까지 요구하지 않는다).
//   ★ 숨기면 이 목록에서 사라진다(M4) — 그래서 토스트가 **어디로 갔는지**를 말한다(「휴지통으로 옮겼습니다 · 복구는 🗑 휴지통에서」).
//     복구는 이 화면에 없다: 사람 휴지통의 소속·직급 탭이 같은 명령(unitSetActive/titleSetActive · active:true)으로 한다.
const OT_HIDDEN_MSG = '휴지통으로 옮겼습니다';
function otDoHide(key){
  const it = otItem(key); if(!it) return;
  const unit = __otTab === 'unit';
  const nm = String(it.name || '');
  confirmBox('숨김', "'" + nm + "' 을(를) 숨깁니다. 드롭다운과 이 목록에서 빠지고 기존 표기는 남습니다(복구는 휴지통). 계속할까요?", '숨김').then(r => {
    if(r !== 'ok') return;
    if(unit) otSend('unitSetActive', { orgId: Number(key), active: false }, OT_HIDDEN_MSG);
    else otSend('titleSetActive', { titleId: Number(key), active: false }, OT_HIDDEN_MSG);
  });
}

// ▲▼ — 화면에서 한 칸 맞바꾼 **활성 배열 전체**를 보낸다. 새 순서는 호스트가 회신(orgTitle)으로 되돌려준다.
//   ★ 화면이 자기 목록을 미리 고쳐 두지 않는다: 순서의 정본은 DB 다(빠진 값이 있으면 호스트가 '낡은 화면'으로 거부한다).
function otMove(key, dir){
  const it = otItem(key); if(!it) return;
  const d = (dir === 'up') ? -1 : 1;
  if(__otTab === 'unit'){
    const pid = it.parentId;
    const pk = v => String(v == null ? '' : v);
    const arr = otUnits().filter(u => u && u.active !== false && pk(u.parentId) === pk(pid));
    const i = arr.findIndex(u => String(u.orgId) === String(key)), j = i + d;
    if(i < 0 || j < 0 || j >= arr.length) return;
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    otSend('unitReorder', { parentId: pid == null ? null : Number(pid), orgIds: arr.map(u => Number(u.orgId)) });
  }else{
    const arr = otTitles().filter(t => t && t.active !== false).map(t => Number(t.titleId));
    const i = arr.indexOf(Number(key)), j = i + d;
    if(i < 0 || j < 0 || j >= arr.length) return;
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    otSend('titleReorder', { titleIds: arr });
  }
}

// 상위 변경 — 후보에서 **자기 자신과 자기 자손**을 뺀다(자기 밑으로 옮기면 트리가 끊긴다. 호스트도 같은 검사를 한다).
//   ★ 최상위(NULL)로의 이동은 후보에 아예 없다 — 루트는 하나뿐이다(설계 §3.2).
function otDescendants(key){
  const out = new Set([String(key)]);
  const units = otUnits();
  let grew = true;
  while(grew){   // 12행짜리 표라 부모 사슬을 훑는 것으로 충분하다
    grew = false;
    for(const u of units){
      if(!u || u.parentId == null) continue;
      const id = String(u.orgId);
      if(out.has(id) || !out.has(String(u.parentId))) continue;
      out.add(id); grew = true;
    }
  }
  return out;
}
function otBeginMove(key){
  const it = otItem(key); if(!it) return;
  const row = otRowOf(key); if(!row) return;
  const banned = otDescendants(key);
  while(row.firstChild) row.removeChild(row.firstChild);
  const nmEl = document.createElement('span');
  nmEl.className = 'cust-nm'; nmEl.textContent = String(it.name || ''); nmEl.title = nmEl.textContent;
  nmEl.style.paddingLeft = ((Number(it.depth) || 0) * 16) + 'px';
  row.appendChild(nmEl);
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', '새 상위 조직');
  const o0 = document.createElement('option'); o0.value = ''; o0.textContent = '새 상위 조직 선택'; sel.appendChild(o0);
  for(const u of otUnits()){
    if(!u || u.active === false || banned.has(String(u.orgId))) continue;
    const o = document.createElement('option');
    o.value = String(u.orgId);
    o.textContent = ' '.repeat((Number(u.depth) || 0) * 2) + String(u.name || '');
    sel.appendChild(o);
  }
  row.appendChild(sel);
  row.appendChild(otBtn('moveok', key, '적용', 'btn sm primary', false, ''));
  row.appendChild(otBtn('cancel', key, '취소', 'btn sm', false, ''));
  try{ sel.focus(); }catch(_){}
}
function otCommitMove(key){
  const row = otRowOf(key);
  const sel = row ? row.querySelector('select') : null;
  const pid = sel ? String(sel.value || '') : '';
  if(!pid){ otMsgSet('새 상위 조직을 고르세요.', 'err'); if(sel) sel.focus(); return; }
  otMsgSet('');
  otSend('unitMove', { orgId: Number(key), parentId: Number(pid) });
}

// 목록 버튼은 위임 하나로 받는다 — 행은 회신이 올 때마다 새로 만들어지므로 버튼마다 듣는 귀를 달지 않는다.
function otListClick(ev){
  const t = ev.target;
  const b = (t && t.closest) ? t.closest('[data-otop]') : null;
  if(!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return;   // 꺼진 [숨김](N2 · aria-disabled) — 이유는 툴팁·낭독이 말한다
  const op = String(b.dataset.otop || ''), key = String(b.dataset.otkey || '');
  if(op === 'up' || op === 'down') otMove(key, op);
  else if(op === 'rename') otBeginRename(key);
  else if(op === 'move') otBeginMove(key);
  else if(op === 'hide') otDoHide(key);
  else if(op === 'save') otCommitRename(key);
  else if(op === 'moveok') otCommitMove(key);
  else if(op === 'cancel') otRender();   // 인라인 편집 취소 = 그 행을 다시 그리는 일이다
}

// 탭을 바꾸면 **보이는 목록이 통째로 다른 것**이 된다 — 그래서 맨 위에서 연다(렌더는 자기가 왜 불렸는지 모른다).
function otSwitchTab(kind){
  __otTab = (kind === 'unit') ? 'unit' : 'title';
  otMsgSet('');
  otRender();
  otSyncAdd();
  otListTop();
}

// 조회 실패 — 목록 자리에 호스트가 준 사유를 그대로 놓는다(추측한 목록을 그리지 않는다 · trFail 과 같다).
function otFail(msg){
  const list = document.getElementById('otList');
  if(list){
    while(list.firstChild) list.removeChild(list.firstChild);
    const d = document.createElement('div'); d.className = 'set-hint'; d.style.margin = '0';
    d.textContent = String(msg == null ? '' : msg);   // 호스트 문구도 textContent 로만
    list.appendChild(d);
  }
  const sc = document.getElementById('otScope'); if(sc) sc.textContent = '직급·소속을 확인할 수 없음';
  otSyncAdd();   // __otData 가 없으니 추가줄이 전부 꺼진다
}

// 닫을 때 「구성원 편집」이 열려 있으면 다시 읽는다(closeOverlay 한 곳에서 부른다).
//   ★ 드롭다운 소스(__uaTitles·__uaUnits)와 명부의 소속 표기의 **정본은 membersGet** 이다 — 여기서 앉히지 않는다.
//     한 벌 더 두면 두 벌이 되고, 그때부터 어느 쪽이 맞는지 아무도 모른다.
//   ★ uaReload 의 돌려주는 값(true/'busy'/'nohost')은 보지 않는다 — 못 시작했어도 다음에 열 때 다시 읽는다.
function otAfterClose(){
  //  ★ 열림 판정은 isOverlayOpen 하나다(2026-09-18) — 닫히는 중(.closing)인 화면을 '열렸다'로 보면
  //    아무도 안 보는 화면을 위해 호스트 왕복을 만든다(openOverlays 와 같은 규칙).
  const ua = document.getElementById('userAdminModal');
  if(isOverlayOpen(ua)) uaReload();
}

/* ---------- 이름 입력형 확인 모달 (되돌릴 수 없는 삭제 전용 — TRASH-DELETE §5.2) ----------
   반환: { ok:true, typed } | 'cancel'. typed 는 [영구 삭제]를 누른 **그 순간의** 입력값이다 — 호출부가 닫힌 창의 #ctInput 을 되읽지 않는다(2026-09-23 §3.4-B: 다음 확인창이 열리면 그 칸은 비워진다). 취소·배경클릭·Esc 는 confirmBox 와 같은 MutationObserver 로 'cancel'.
   ★ confirmBox 를 고쳐 쓰지 않는다: #confirmModal 은 앱 전체의 삭제 확인 경로(#cfOk)라 입력칸이 끼면
     모든 확인이 한 칸씩 밀리고, 그 경로를 잡고 있는 루프 시험도 함께 어긋난다. 형제 모달로 둔다.
   ★ 대조는 **엄격 일치**다 — trim 도, 대소문자 접기도 없다(설계 §5.2). 이름에 공백이 있으면 공백까지
     같아야 한다. 호스트도 같은 대조를 다시 하므로(§3.4) 화면이 느슨해지면 둘의 기준이 갈린다.
   ★ Enter 는 버튼이 켜졌을 때만 제출한다 — 꺼진 버튼을 Enter 로 우회하면 입력 확인이 장식이 된다. */
function confirmTyped(title, msg, mustType, okLabel){
  return new Promise(resolve => {
    const ov = $('#confirmTypedModal'), ok = $('#ctOk'), inp = $('#ctInput');
    const want = String(mustType == null ? '' : mustType);
    $('#ctTitle').textContent = title || '확인';
    $('#ctMsg').textContent = msg || '';
    $('#ctLabel').textContent = "확인을 위해 '" + want + "' 을(를) 그대로 입력하세요";
    ok.textContent = okLabel || '삭제';
    inp.value = '';           // 지난 대상의 이름이 남아 있으면 그대로 눌려 버린다
    ok.disabled = true;
    const sync = () => { ok.disabled = inp.value !== want; };
    let result = 'cancel';
    inp.oninput = sync;
    inp.onkeydown = ev => {
      if(ev.isComposing || ev.keyCode === 229) return;   // 한글 IME 조합 중 Enter 무시
      if(ev.key !== 'Enter') return;
      ev.preventDefault();
      sync();
      if(!ok.disabled){ result = { ok: true, typed: inp.value }; closeOverlay(ov); }
    };
    ok.onclick = () => { result = { ok: true, typed: inp.value }; closeOverlay(ov); };
    const mo = new MutationObserver(() => {
      if(ov.classList.contains('hidden')){
        mo.disconnect(); ok.onclick = null; inp.oninput = null; inp.onkeydown = null;
        resolve(result);
      }
    });
    mo.observe(ov, {attributes:true, attributeFilter:['class']});
    openModal('#confirmTypedModal');
    try{ inp.focus(); }catch(_){}
  });
}
//  관리 화면(관리 허브와 거기 도킹되는 창)의 배선. 관리 창 요소에만 붙고 document 처리기는 ⋯ 순서 메뉴의 바깥 누름 하나다(멈춤 없음).
function bindAdmin(){
  bcInit();   // 관리 화면의 전체 메시지 폼(관리 창)
  //  ★ 「구성원 보기」(openMembers)·「구성원 편집」(openUserAdmin)의 사용자 정보 입구는 없앴다(J5 · docs/ADMIN-HUB-2.md) — 두 함수는 남는다:
  //    구성원 편집은 「⚙ 관리」의 구성원 항목이 부르고, 구성원 보기 창은 다음 정리 때 시험과 함께 걷는다.
  //  「⚙ 관리」 — 입구는 ⋯ 메뉴 하나다(내 과제 창의 지름길은 2026-10-30 에 없앴다).
  setupAdminHub();
  //  ★ 검색은 **디바운스**한다(#sInput 과 같은 180ms · 2026-09-18) — 한 글자마다 목록을 통째로 다시
  //    만들면 빠른 타이핑에서 자리·포커스 되돌리기가 매 키마다 돈다(규칙⑦: 키 입력에서 전체 재빌드 금지).
  { const b = $('#uaSearch'); if(b){ let t = null; b.addEventListener('input', () => { clearTimeout(t); t = setTimeout(uaFilter, 180); }); } }
  //  직원 편집 폼의 [저장]·[퇴사 처리] — 편집 화면의 관리자 컨트롤은 uaAdminBar·uaRowActions 가 만들면서
  //  그 자리에서 배선한다(동적 생성이라 여기서 배선할 수 없다). 이 둘만 마크업에 상주하므로 여기서 한 번 묶는다.
  { const b = $('#userEdSave'); if(b) b.addEventListener('click', userEdSaveNow); }
  //  ★ 이름은 **저장된 명부**에서 읽는다(uaMemberName) — 입력칸의 값은 아직 저장되지 않은 편집일 수 있고,
  //    그러면 확인창이 "'새 이름' 님을 퇴사 처리합니다"라고 말하면서 실제로는 DB 의 다른 이름을 끈다(2026-09-10).
  //    대상은 dataset 이 아니라 __ueId 다(폼이 연 사람 하나뿐이다. dataset.uid 는 시험이 잡는 손잡이).
  { const b = $('#userEdActive'); if(b) b.addEventListener('click', () => {
      uaSetActive(__ueId, uaMemberName(__ueId), b.dataset.uop === 'on'); }); }
  /* 공식 과제(DB) 전용 화면 — 조회만(쓰기 없음) */
  { const s = $('#offSearch'); if(s){
      s.addEventListener('input', offRefilter);
      // ↓ 로 목록 첫 줄로 내려간다(검색 → 결과 탐색이 한 손에서 이어지게)
      s.addEventListener('keydown', ev => { if(ev.key === 'ArrowDown'){ ev.preventDefault(); offFocusItem(0); } });
  } }
  ['#offCustomer', '#offSection'].forEach(sel => { const e = $(sel); if(e) e.addEventListener('change', offRefilter); });
  { const r = $('#offReset'); if(r) r.addEventListener('click', offResetFilters); }
  { const d = $('#offDup'); if(d) d.addEventListener('change', () => offDupToggle(d.checked)); }   // 같은 이름(구조 26)
  { const box = $('#offList'); if(box){
      box.addEventListener('click', ev => {
        if(ev.target.closest('#offResetIn')){ offResetFilters(); return; }   // 빈 상태 안내의 '필터 초기화'
        //  순서 옮기기(관리 화면): ⋯ 는 메뉴를 열고 닫는다. 메뉴 안을 누르면 줄을 고르지 않는다.
        const mb = ev.target.closest('[data-offmore]');
        if(mb){ offOrdMenuOpen(mb); return; }
        const mv = ev.target.closest('.off-ordmenu [data-offmv]');
        if(mv){ if(!mv.disabled) offOrdMenuPick(mv.dataset.offmv); return; }
        if(ev.target.closest('.off-ordmenu,.off-drag')) return;
        //  묶음 머리 누름(접기)과 머리 정렬은 공용 표(offTable)가 받는다
        const r = ev.target.closest('.off-row');
        if(r) offSelect(r.dataset.id);
      });
      box.addEventListener('keydown', ev => {
        //  ⋯ 메뉴 안: 위아래 화살표로 항목 사이, Esc 는 메뉴만 닫고 ⋯ 로(창은 그대로: 전파를 막는다). 칸에서 Enter 는 이동.
        const menu = ev.target.closest ? ev.target.closest('.off-ordmenu') : null;
        if(menu){
          if(ev.key === 'Escape'){ ev.preventDefault(); ev.stopPropagation(); offOrdMenuClose(true); return; }
          if(ev.key === 'Enter' && ev.target.id === 'offOrdTo'){ ev.preventDefault(); offOrdMenuPick('to'); return; }
          const its = [...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')], n = its.length, k = its.indexOf(ev.target);
          if(k >= 0 && n){
            let j = -1;
            if(ev.key === 'ArrowDown') j = (k + 1) % n; else if(ev.key === 'ArrowUp') j = (k - 1 + n) % n;
            else if(ev.key === 'Home') j = 0; else if(ev.key === 'End') j = n - 1;
            if(j >= 0){ ev.preventDefault(); its[j].focus(); }
          }
          ev.stopPropagation();   // 줄 이동(아래 처리기)이나 전역 단축키로 새지 않게
          return;
        }
        //  ⋯ 버튼: ← 는 줄로, Enter/Space 는 버튼 그대로(click), Esc 는 열린 메뉴만 닫는다
        if(ev.target.closest && ev.target.closest('[data-offmore]')){
          if(ev.key === 'ArrowLeft'){ ev.preventDefault(); const r = ev.target.closest('.off-row'); if(r) r.focus(); }
          else if(ev.key === 'Escape' && offOrdMenuState){ ev.preventDefault(); ev.stopPropagation(); offOrdMenuClose(true); }
          return;
        }
        const el = ev.target.closest ? ev.target.closest('.off-grp,.off-row') : null;
        if(!el) return;
        const items = offNavItems(), i = items.indexOf(el);
        if(ev.key === 'ArrowRight' && el.classList.contains('off-row')){
          const mbt = el.querySelector('[data-offmore]'); if(mbt){ ev.preventDefault(); offSyncMoreTab(el); mbt.focus(); }
          return;
        }
        if(ev.key === 'ArrowDown'){ ev.preventDefault(); offFocusItem(i + 1); }
        else if(ev.key === 'ArrowUp'){
          ev.preventDefault();
          if(i <= 0){ const s = $('#offSearch'); if(s) s.focus(); } else offFocusItem(i - 1);
        }
        else if(ev.key === 'Home'){ ev.preventDefault(); offFocusItem(0); }
        else if(ev.key === 'End'){ ev.preventDefault(); offFocusItem(items.length - 1); }
        else if(ev.key === 'Enter' || ev.key === ' '){
          if(el.classList.contains('off-grp')) return;   // 묶음 머리 접기는 공용 표(offTable)가 받는다
          ev.preventDefault();
          offSelect(el.dataset.id);
        }
      });
      //  메뉴 밖으로 포커스가 나가면(Tab) 메뉴를 닫는다
      box.addEventListener('focusout', ev => {
        if(!offOrdMenuState) return;
        const m = box.querySelector('.off-ordmenu'), to = ev.relatedTarget;
        if(m && to && !m.contains(to) && !(to.closest && to.closest('[data-offmore]'))) offOrdMenuClose(false);
      });
      //  끌어서 옮기기(공용 손 ordDragInit, 모양은 off- 클래스). 같은 구분의 줄 위에서 놓으면 그 줄의 자리로 간다(offDropIndex).
      //  다른 구분 줄은 놓을 자리가 아니다. 필터를 쓰는 동안에는 손잡이가 꺼져 있다(data-offdrag 없음).
      ordDragInit({
        root: box, grip: '[data-offdrag]', row: '.off-row', cls: 'off',
        rows: r => [...box.querySelectorAll('.off-row')].filter(x => x.dataset.sid === r.dataset.sid),
        canStart: r => offOrderAllowed() && !!r.dataset.sid && !offSorted(),
        ghostIn: () => document.getElementById('officialModal'),
        ghost: (gh, row) => { dtGhostFix(gh, row); gh.querySelectorAll('button').forEach(b => b.remove()); },
        onStart: () => offOrdMenuClose(false),
        onEnd: (drop, d) => {
          if(!drop) return;
          const to = offDropIndex(offSectionRows(Number(d.row.dataset.sid)), drop.id, drop.target);
          if(to >= 0) offOrderMove(drop.id, to);
        },
      });
  } }
  //  ⋯ 메뉴: 목록 밖을 누르면 닫는다(포인터 캡처: click 은 다른 처리기가 막을 수 있다)
  document.addEventListener('pointerdown', ev => {
    if(!offOrdMenuState) return;
    const t = ev.target;
    if(t && t.closest && (t.closest('.off-ordmenu') || t.closest('[data-offmore]'))) return;
    offOrdMenuClose(false);
  }, true);
  { const b = $('#offRefresh'); if(b) b.addEventListener('click', () => {
      if(!HOST){ toast('데스크톱 위젯 전용입니다', 'warn'); return; }
      const m = $('#offMsg'); if(m){ m.innerHTML = ICON.spinner + ' 새로고침 중…'; m.style.color = 'var(--accent)'; }
      hpost({ cmd: 'loadProjects' });   // 완료 시 __applyProjects → refreshDbUi가 목록·상태를 다시 그린다
    }); }

  /* Excel 추출(P4) — 읽기 산출물이라 인증 게이트 없음. 결과 경로는 호스트가 준 값만 openFolder로 되돌린다. */
  { const b = $('#offExport'); if(b) b.addEventListener('click', runOfficialXlsxExport); }
  { const m = $('#offMsg'); if(m) m.addEventListener('click', ev => {
      if(!ev.target.closest || !ev.target.closest('#offOpenDir')) return;
      if(!HOST || !__offExportDir){ toast('폴더 열기는 데스크톱 위젯에서만 동작합니다', 'warn'); return; }
      hpost({ cmd: 'openFolder', path: __offExportDir });
    }); }

  /* 공식 과제 편집(P3.2) — 추가/편집/숨김은 전부 offEditGuard(위젯·온라인)를 거친다 */
  { const b = $('#offNew'); if(b) b.addEventListener('click', () => {
      offEditGuard(() => offEditOpen(''));
    }); }
  { const box = $('#offDetail'); if(box) box.addEventListener('click', ev => {
      const ab = ev.target.closest('[data-offadd]');
      if(ab){ if(typeof offSubscribeFromCatalog === 'function') offSubscribeFromCatalog(ab.dataset.offadd); return; }   // 편입(구독) — 인증 불필요(로컬 데이터). 편입은 메인 화면 몫(관리 허브에서는 이 단추가 숨어 있다)
      const rb = ev.target.closest('[data-offremove]');
      if(rb){ if(typeof offUnsubscribeFromCatalog === 'function') offUnsubscribeFromCatalog(rb.dataset.offremove); return; }
      const eb = ev.target.closest('[data-offedit]');
      if(eb){ const id = eb.dataset.offedit; offEditGuard(() => offEditOpen(id)); return; }
      const hb = ev.target.closest('[data-offhide]');
      if(hb){ const id = hb.dataset.offhide; offEditGuard(() => offHideProject(id)); }
    }); }
  //  구분을 바꿔도 다른 칸은 건드리지 않는다(PROJECT-ADMIN-UX §1.4).
  //  개발 날짜 기본값: 계약 날짜를 고르면 채우고(새 과제만), 개발 날짜를 손으로 넣거나 지우면 그 칸은 손댄 칸이 된다.
  ['#offEdStart', '#offEdEnd'].forEach(sel => { const e = $(sel); if(e){ e.addEventListener('input', offEdAutoDev); e.addEventListener('change', offEdAutoDev); } });
  [['#offEdDevStart', 'start'], ['#offEdDevEnd', 'end']].forEach(([sel, k]) => { const e = $(sel); if(e){ const mark = () => offEdDevTouch(k); e.addEventListener('input', mark); e.addEventListener('change', mark); } });
  { const b = $('#offEdSave'); if(b) b.addEventListener('click', offEdSaveNow); }
  /* 기준 정보(발주처 · 구분·상태) 마스터 관리 — 공식 과제 화면 하단 줄의 **별도 버튼**이 문이다.
     (2026-09-18 사용자 결정: 편집 폼 안의 링크는 없앴다 — 폼은 과제만 고친다.)
     둘 다 같은 관문 offEditGuard(위젯·온라인)를 지나고, 편집 권한은 호스트가 요청 시점에 판정한다. */
  { const b = $('#offCustMgr'); if(b) b.addEventListener('click', () => {
      offEditGuard(openCustomerModal);
    }); }
  { const b = $('#offCodeMgr'); if(b) b.addEventListener('click', () => {
      offEditGuard(() => openCodeModal('section'));
    }); }
  /* 휴지통(과제 쪽 네 종류) — 같은 관문(offEditGuard: 위젯·온라인)을 지난다. 관리자 판정은 openTrash 의 회신이 한다. */
  { const b = $('#offTrash'); if(b) b.addEventListener('click', () => { offEditGuard(() => openTrash('project')); }); }
  { const b = $('#custAddBtn'); if(b) b.addEventListener('click', custDoAdd); }
  { const inp = $('#custNewName'); if(inp) inp.addEventListener('keydown', ev => { if(ev.key === 'Enter'){ ev.preventDefault(); custDoAdd(); } }); }
  { const box = $('#custList'); if(box) box.addEventListener('click', ev => {
      const t = ev.target;
      const eb = t.closest('[data-custedit]'); if(eb){ custBeginRename(eb.dataset.custedit); return; }
      const hb = t.closest('[data-custhide]'); if(hb){ custDoHide(hb.dataset.custhide); return; }
      const vb = t.closest('[data-custsave]'); if(vb){ const row = vb.closest('.cust-row'); if(row) custCommitRename(vb.dataset.custsave, row); return; }
      const cb = t.closest('[data-custcancel]'); if(cb){ renderCustomerList(); return; }
    }); }

  /* 구분·상태 코드값 관리 — 발주처 관리와 같은 패턴(offEditGuard 게이트) */
  { const t = $('#codeTabSection'); if(t) t.addEventListener('click', () => guardInlineEdit('codeList', r => r.dataset.name, () => switchCodeKind('section'))); }
  { const t = $('#codeTabStatus'); if(t) t.addEventListener('click', () => guardInlineEdit('codeList', r => r.dataset.name, () => switchCodeKind('status'))); }
  { const b = $('#codeAddBtn'); if(b) b.addEventListener('click', codeDoAdd); }
  { const inp = $('#codeNewName'); if(inp) inp.addEventListener('keydown', ev => { if(ev.key === 'Enter'){ ev.preventDefault(); codeDoAdd(); } }); }
  { const box = $('#codeList'); if(box) box.addEventListener('click', ev => {
      const t = ev.target;
      const up = t.closest('[data-codeup]'); if(up){ codeMove(up.dataset.codeup, 'up'); return; }
      const dn = t.closest('[data-codedown]'); if(dn){ codeMove(dn.dataset.codedown, 'down'); return; }
      const eb = t.closest('[data-codeedit]'); if(eb){ codeBeginRename(eb.dataset.codeedit); return; }
      const hb = t.closest('[data-codehide]'); if(hb){ codeDoHide(hb.dataset.codehide); return; }
      const vb = t.closest('[data-codesave]'); if(vb){ const row = vb.closest('.cust-row'); if(row) codeCommitRename(vb.dataset.codesave, row); return; }
      const cb = t.closest('[data-codecancel]'); if(cb){ renderCodeList(); return; }
    }); }

  /* 회의실 관리(관리자, SHARED-ROOMS): 구분·상태와 같은 위임. 그 자리 이름 바꾸기의 Enter, Esc 는 목록이 받는다 */
  { const b = $('#raAddBtn'); if(b) b.addEventListener('click', raDoAdd); }
  { const inp = $('#raNewName'); if(inp) inp.addEventListener('keydown', ev => { if(ev.isComposing || ev.keyCode === 229) return; if(ev.key === 'Enter'){ ev.preventDefault(); raDoAdd(); } }); }
  { const box = $('#raList'); if(box){ box.addEventListener('click', raListClick); box.addEventListener('keydown', raListKey); } }

  /* 직급·소속 관리 — 목록 버튼은 위임 하나로 받는다(행은 회신마다 새로 만들어진다) */
  { const t = $('#otTabTitle'); if(t) t.addEventListener('click', () => guardInlineEdit('otList', otRowOrig, () => otSwitchTab('title'))); }
  { const t = $('#otTabUnit'); if(t) t.addEventListener('click', () => guardInlineEdit('otList', otRowOrig, () => otSwitchTab('unit'))); }
  { const b = $('#otAddBtn'); if(b) b.addEventListener('click', otDoAdd); }
  { const inp = $('#otNewName'); if(inp) inp.addEventListener('keydown', ev => { if(ev.key === 'Enter'){ ev.preventDefault(); otDoAdd(); } }); }
  //  상위를 고르는 순간 [추가]가 켜진다 — 목록을 다시 그리지 않는다(고르던 자리가 날아가지 않게)
  { const sel = $('#otNewParent'); if(sel) sel.addEventListener('change', () => { const b = $('#otAddBtn'); if(b) b.disabled = otAddDisabled(); }); }
  { const box = $('#otList'); if(box) box.addEventListener('click', otListClick); }
  //  휴지통 탭(과제 쪽 넷 · 퇴사자 쪽은 탭 줄이 없다) — 검색 탭과 **같은 규약**을 쓴다(←/→/Home/End + 자동
  //  활성화). 버튼은 trRender 가 매번 다시 만들지만 컨테이너(#trTabs)는 그대로라 여기 한 번의 배선으로 충분하다.
  //  ★ 화살표키로 옮기는 것도 **탭 전환**이다 — 마우스와 같은 규칙으로 맨 위에서 연다(2026-09-14 W2).
  tablistRoving('#trTabs', '.tab', b => { __trTab = b.dataset.trtab; trRender(); trListTop(); });
}

/* ── 관리 화면 › 알림 › 전체 메시지(8.4). 관리 창에서만 문이 있다(AH_ITEMS.broadcast) ──
 *  ★ 받는 사람은 고르지 않는다(보낼 때의 활성 사용자 전원, 보낸 사람 빼고). 확인 창 없이 보낸다. 보내는 동안 [보내기]는 흐리게만.
 *  ★ 보낸 목록은 호스트가 읽은 최근 100건(제목, 보낸 시각, 읽음 n/m). 보낸 글은 고치거나 지우지 않는다. */
const BC = { rows: [], loaded: false, busy: false, gen: 0, err: '', fresh: null };
function openBroadcast(){
  if(!HOST){ toast('전체 메시지는 데스크톱 위젯 전용입니다', 'warn'); return; }
  openModal('#bcModal');
  bcSync();
  bcReload();
}
function bcSync(){ const b = document.getElementById('bcSend'), t = document.getElementById('bcTitle'); if(b && t) b.disabled = BC.busy || !t.value.trim(); }
async function bcReload(){
  const g = ++BC.gen;
  let r = null;
  try{ r = await hostRequest('broadcastList', {}, 20000); }catch(_){ r = null; }
  if(g !== BC.gen) return;
  if(r && r.ok){ BC.rows = (Array.isArray(r.rows) ? r.rows : []).filter(x => x && typeof x === 'object'); BC.loaded = true; BC.err = ''; }
  else BC.err = (r && r.error && r.error.message) || '보낸 메시지를 읽지 못했습니다.';
  bcRender();
  try{ ahCounts(); }catch(_){}
}
function bcRender(){
  const tb = document.getElementById('bcList'); if(!tb) return;
  if(BC.err && !BC.rows.length){ tb.innerHTML = '<tr><td class="t" colspan="3">' + esc(BC.err) + '</td></tr>'; return; }
  tb.innerHTML = BC.rows.map(x => '<tr' + (BC.fresh != null && String(x.id) === String(BC.fresh) ? ' class="new"' : '') + '><td class="t">' + esc(String(x.title || '')) + '</td>'
    + '<td class="c-at">' + esc(ntAt(x.createdAt)) + '</td><td class="c-rd">' + (Number(x.read) || 0) + '/' + (Number(x.total) || 0) + '</td></tr>').join('');
}
async function bcSend(){
  if(BC.busy) return;
  const t = document.getElementById('bcTitle'), b = document.getElementById('bcBody'), ov = document.getElementById('bcModal');
  const title = t ? t.value.trim() : '', body = b ? b.value.replace(/\s+$/, '') : '';
  if(!title) return;
  BC.busy = true; bcSync();
  if(ov) ov.dataset.busy = '1';
  let r = null;
  try{ r = await hostRequest('broadcastSend', { title, body }, 60000); }catch(_){ r = null; }
  //  시간 초과, 연결 끊김: 보내졌는지 모른다. 다시 누르면 두 번 갈 수 있으니 보낸 목록을 읽어 본다(bcSentJustNow)
  if(!r || r.timeout === true || !r.ok && !(r.error && typeof r.error === 'object' && ['invalid', 'forbidden', 'gate'].includes(r.error.kind))){
    const s = await bcSentJustNow(title);
    if(s) r = { ok: true, id: s.id, n: Number(s.total) || 0 };
  }
  BC.busy = false;
  if(ov) delete ov.dataset.busy;
  if(r && r.ok){
    if(t) t.value = ''; if(b) b.value = '';
    BC.fresh = r.id;
    toast('전체 메시지를 보냈습니다(' + (Number(r.n) || 0) + '명)', 'success');
    bcReload();
  } else if(!(r && r.error && r.error.kind === 'gate')) toast((r && r.error && typeof r.error === 'object' && r.error.message) || '보내지 못했습니다', 'error');
  bcSync();
}
//  방금(2분 안) 이 관리자가 같은 제목으로 보낸 메시지가 맨 위에 있으면 그 줄. 보낸 목록은 최근 것부터다
const BC_RECENT_MS = 120000;
async function bcSentJustNow(title){
  let r = null;
  try{ r = await hostRequest('broadcastList', {}, 20000); }catch(_){ r = null; }
  if(!r || !r.ok || !Array.isArray(r.rows)) return null;
  const x = r.rows.find(y => y && y.mine === true);
  const d = x && ntDateOf(x.createdAt);
  return (x && d && String(x.title || '') === title && Math.abs(Date.now() - d.getTime()) <= BC_RECENT_MS) ? x : null;
}
function bcInit(){
  const t = document.getElementById('bcTitle'), s = document.getElementById('bcSend');
  if(t) t.addEventListener('input', bcSync);
  if(s) s.addEventListener('click', bcSend);
}
/* ---------- 시작(관리 창) ---------- */
//  ADMIN-WINDOW. 관리 창은 내 달력을 부팅하지 않는다. 준비를 알리고 목록만 받아 온다(허브는 __adminWinOpen 이 연다).
imeGuardInstall();
bind();
setupModalA11y();
adminWinBoot();
