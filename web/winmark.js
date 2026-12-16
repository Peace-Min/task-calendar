'use strict';
/* 창 구분 표시(docs/WEB-SPLIT.md 단계 A, B). 판정은 이 파일 한 곳이고 core.js 의 PEER, PEERWIN, ADMINWIN, ATTENDWIN 이 window.__tcWin 을 읽는다.
   메인 html 과 창별 문서(web/admin.html, web/peer.html, web/peerframe.html, web/attend.html)가 모두 <head> 에서 동기로 읽는다(본문보다 먼저 돌아야 한다).
   본문보다 먼저 html 에 data-peerwin, data-adminwin, data-attendwin 을 붙인다. 스크립트가 바깥 파일이라 본문이 먼저 그려질 수 있어서,
   그 사이 따로 뜨는 창(위젯이 web/peer.html?peerwin=1, web/attend.html?win=attend, web/admin.html?win=admin 으로 띄운다. 옛 주소 index.html?peerwin=1, index.html?win=attend 도 같다)에 메인 화면이 비치지 않게 한다.
   관리 창도 문서 이름이 아니라 같은 주소 규칙(?win=admin, 위젯 안에서만)으로 판정한다. 판정 규칙을 한 곳에 두기 위해서다.
   peer=1 은 열람 프레임(이 앱을 iframe 으로 한 번 더 띄운 쪽)이고, 따로 뜨는 창 표시는 위젯 안(chrome.webview)에서만 선다. */
window.__tcWin = (function(){
  var w = { peer: false, peerwin: false, adminwin: false, attendwin: false };
  try{
    var q = new URLSearchParams(location.search);
    var host = !!(window.chrome && window.chrome.webview);
    w.peer = q.get('peer') === '1';
    w.peerwin = host && !w.peer && q.get('peerwin') === '1';
    w.adminwin = host && !w.peer && q.get('win') === 'admin';
    w.attendwin = host && !w.peer && q.get('win') === 'attend';
  }catch(_){}
  try{
    var d = document.documentElement.dataset;
    if(w.peerwin) d.peerwin = '1';
    if(w.adminwin) d.adminwin = '1';
    if(w.attendwin) d.attendwin = '1';
  }catch(_){}
  return w;
})();
