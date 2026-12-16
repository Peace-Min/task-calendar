'use strict';
//  web/peerframe.js: 열람 프레임(web/peerframe.html, 열람 창 안 iframe) 부팅(docs/WEB-SPLIT.md 단계 D). core, base, cal 다음에 읽는다.
//  가르기 전 메인 부팅(main.js 끝)의 PEER 갈래와 같다. 그 사람 자료는 부모(열람 창)가 __applyState 로 넣는다. 이 창은 호스트에 아무것도 청하지 않는다.
//  가르기 전과 다른 점: 과제 탭, 근태 탭, 근태 끌개, 안내 영상 끌개 배선(pcInit, atInit, setupAttSplit, setupGuideResize)은 그 화면이 없어 뺐다.
//  호스트바(buildHostBar)는 body.host 만 붙인다. 열람 프레임에서 호스트바와 크기 손잡이는 늘 감춰지고(cal.css body[data-peer]), 크기는 바깥 창이 정한다.
//  ready 는 가르기 전에도 보내지 않았고(!PEER), loadProjects, loadCodes 는 봉인(PEER_SILENT_CMD)이 버렸으며, 옛 캐시 지우기는 메인 창이 한다.

/* ---------- 시작(열람 프레임) ---------- */
imeGuardInstall();
renderWeekdays();
bind();
setupModalA11y();
setupSplitter();
renderAll();
if(HOST){
  document.body.classList.add('host');   // 위젯 모드 레이아웃(가르기 전 buildHostBar 의 첫 줄)
  bootUserSession();
  { let op = parseInt(localStorage.getItem('tc_opacity'), 10);
    if(!Number.isFinite(op) || op < 30 || op > 100) op = 100;
    document.documentElement.style.setProperty('--wo', String(op/100)); }
  showBootSkeleton();
  setTimeout(() => { if(!__xmlApplied) hideBootSkeleton(); }, 4000);
}
dayInstall();
