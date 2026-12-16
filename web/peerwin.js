'use strict';
//  web/peerwin.js: 열람 창(web/peer.html) 부팅(docs/WEB-SPLIT.md 단계 D). core, base, peer 다음에 읽는다.
//  가르기 전 메인 부팅(main.js 끝)의 PEERWIN 갈래와 같다. 열람 창은 내 달력을 부팅하지 않는다(호스트바, 로그인, ready, 과제 목록 모두 없음).
//  달력 그리기(renderWeekdays, renderAll, dayInstall)와 과제, 근태 탭 배선은 껍데기 문서에 그 화면이 없어 뺐다. 달력은 프레임(web/peerframe.html)이 그린다.

//  열람 프레임 문서(H-D1). 옛 주소(index.html?peerwin=1)는 이 파일을 읽지 않아 메인 문서를 ?peer=1 로 띄운다
window.__peerFrameSrc = 'peerframe.html?peer=1';

/* ---------- 시작(열람 창) ---------- */
imeGuardInstall();
bind();
setupModalA11y();
peerWinBoot();
