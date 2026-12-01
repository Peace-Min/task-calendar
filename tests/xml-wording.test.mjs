// XML 문구 — 데이터의 자리는 회사 서버 DB 다(2026-10-06 사용자 요청). XML 은 '저장되는 곳'이 아니라 **이전 버전 기록**이다.
//   XML 내보내기 메뉴는 2026-11 에(docs/FEEDBACK-1118-EXPORT.md), XML 가져오기는 2026-11-26 에(docs/FEEDBACK-1126.md F4) 없앴다.
//
// 지키는 것: 사용자에게 보이는 문장(주석·패치노트 제외)이 XML 을 저장 수단처럼 말하지 않는다 · ⋯ 메뉴 이름이 역할을 말한다(id 그대로) ·
//            저장 실패 문장이 '디스크'를 말하지 않는다 · 도움말·사용설명서·카드가 「서버에 자동 저장」을 말한다.
import { test, assert, loadAppSource } from './harness.mjs';

const app = loadAppSource();
//  보이는 문장만 — HTML 주석 · JS 주석 · 패치노트(#patchModal) 를 걷는다.
const visible = (() => {
  let s = app.replace(/<!--[\s\S]*?-->/g, '');
  const a = s.indexOf('id="patchModal"');
  if (a >= 0) { const b = s.indexOf('<div class="overlay', a + 10); s = s.slice(0, a) + (b > a ? s.slice(b) : ''); }
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
})();

test('XML 문구①: ⋯ 메뉴에 XML 가져오기와 내보내기 단추가 없다', () => {
  assert.ok(!app.includes('id="btnImport"') && !visible.includes('XML 가져오기'), 'XML 가져오기 단추나 그 문구가 남았다(2026-11-26 에 없앴다)');
  assert.ok(!app.includes('id="btnExport"') && !visible.includes('XML로 내보내기'), 'XML 내보내기 단추나 그 문구가 남았다(2026-11 에 없앴다)');
});
test('XML 문구②: XML 을 저장 수단·백업처럼 말하는 문장이 없다 · 저장 실패가 디스크를 말하지 않는다', () => {
  for (const w of ['백업은 XML 내보내기', '백업·이전은', 'XML 내보내기</b>로 백업', '디스크에 기록하지 못했습니다', '[데이터 → XML 내보내기]로 백업', '데이터 · 백업', '데이터·백업']) {
    assert.ok(!visible.includes(w), `보이는 문장에 「${w}」가 남았다 — 데이터의 자리는 서버다`);
  }
  //  2026-12-01(UI-COPY-AUDIT-1201 2.3, 2.10): ⋯ 메뉴 끝 줄, 도움말 창과 도움말 카드의 "데이터는 서버에 자동 저장" 은 작동 방식 설명이라 지웠다. 사용설명서 한 곳만 남는다
  assert.ok(!visible.includes('<div class="help-row">'), '⋯ 메뉴 끝 설명 줄이 남았다');
  assert.ok(!/데이터는 <b>서버에 자동 저장<\/b>됩니다/.test(visible) && /회사 서버에 자동 저장<\/b>됩니다/.test(visible), '도움말 창에 자동 저장 설명이 남았거나 사용설명서가 서버 자동 저장을 말하지 않는다');
  assert.ok(!/데이터는 서버에 자동 저장됩니다/.test(visible), '도움말 카드에 자동 저장 설명이 남았다');
});
