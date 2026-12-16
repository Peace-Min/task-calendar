'use strict';
//  web/attendwin.js: 근태 창(web/attend.html) 부팅(docs/WEB-SPLIT.md 단계 C). core, base, attend 다음에 읽는다.
//  가르기 전 메인 부팅(main.js 끝)의 ATTENDWIN 갈래와 같다. 근태 창은 내 달력을 부팅하지 않고 보고 화면만 편 뒤 준비를 알린다(내용은 __attendWinOpen 이 연다).
//  달력 그리기(renderWeekdays, renderAll), 과제 탭(pcInit), 분할바(setupSplitter, setupGuideResize), 날 바뀜(dayInstall, 따로 뜨는 창은 처음부터 하지 않았다)은
//  그 화면이 이 문서에 없어 뺐다.

//  모달이 없을 때의 Esc(core.js bindTail 이 부른다, H-C1). 가르기 전 keyEscapeMain 에서 근태 창에 닿던 갈래는 atEscape 하나다
//  (메뉴 셋과 과제 탭, 좁은 폭 시트, 맨 앞에 띄우기는 근태 창에 없다).
function keyEscapeWin(ev){
  if(atEscape()) ev.preventDefault();   // 근태 보고 화면: 묻는 창을 닫거나, 닫기와 같다(쓰던 글이 있으면 묻는다, §2.4)
}

/* ---------- 시작(근태 창) ---------- */
imeGuardInstall();
bind();
setupModalA11y();
atInit();
setupAttSplit();
attendWinBoot();
