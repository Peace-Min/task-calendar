// 공용 표 칸(.dt-c)의 잘림 경계(2026-11-26, docs/FEEDBACK-1126.md F6)
//
// 칸은 말줄임(…)을 위해 overflow:hidden 이다. 그 잘림 경계가 글자 줄 높이와 같아 주간보고 목록(#awTbl)의 '작성 중' 뱃지 아래 테두리와
// 굵은 제목의 글자 아래가 잘렸다. 칸의 잘림 경계만 위아래로 넓히고(padding-block) 같은 만큼 음수 여백(margin-block)으로 상쇄해
// 줄 높이는 그대로 둔다. 공용 표(dtCreate)를 쓰는 표 모두(내 과제, 과제 추가, 관리 공식 과제, 주간보고 목록, 연결, 관심 과제)에 같이 걸린다.
// 실제 화면(브라우저 100%)에서 표마다 줄 높이가 바뀌지 않고 뱃지가 잘리지 않는 것을 쟀다(내 과제, 과제 추가, 관리 공식 과제, 주간보고 목록).
//   (S) 정적: .dt-c 의 padding-block 과 margin-block 이 같은 크기의 반대 부호다(줄 높이 그대로). 그 크기가 뱃지(.aw-badge)가 글자 줄
//       밖으로 나가는 만큼(위아래 안쪽 여백 + 테두리) 이상이다. 칸에 padding 이나 margin 을 새로 덮어쓰는 규칙이 없다.
//   (M) 변이: 음수 여백을 빼면(줄이 6px 커진다), 넓히기를 줄이면(뱃지가 잘린다) 잡는다.
import { test, assert, loadAppSource } from './harness.mjs';

const app = loadAppSource();
const css = (src) => { const s = src.indexOf('<style>'), e = src.indexOf('</style>', s); return src.slice(s + 7, e).replace(/\/\*[\s\S]*?\*\//g, ''); };
const px = (v) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v).trim()); return m ? Number(m[1]) : NaN; };
const decl = (body, prop) => { const m = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*([^;]+)').exec(body); return m ? m[1].trim() : null; };

const checks = {
  clipBox(src) {
    const c = css(src);
    const m = /\n\.dt-c\{([^}]*)\}/.exec(c);
    assert.ok(m, '.dt-c 규칙이 없다');
    const b = m[1];
    assert.ok(/overflow:hidden/.test(b) && /text-overflow:ellipsis/.test(b), '.dt-c 가 말줄임 칸이 아니다(이 시험의 전제)');
    const pad = px(decl(b, 'padding-block')), mar = px(decl(b, 'margin-block'));
    assert.ok(pad > 0, '.dt-c 가 잘림 경계를 위아래로 넓히지 않는다(padding-block 없음): 뱃지와 글자 아래가 잘린다');
    assert.strictEqual(mar, -pad, `.dt-c 의 음수 여백(${decl(b, 'margin-block')})이 넓힌 만큼(${pad}px)을 상쇄하지 않는다: 줄 높이가 바뀐다`);
    //  뱃지가 글자 줄 밖으로 나가는 만큼 = 위아래 안쪽 여백 + 테두리
    const bd = /\n\.aw-badge\{([^}]*)\}/.exec(c);
    assert.ok(bd, '.aw-badge 규칙이 없다');
    const pv = String(decl(bd[1], 'padding') || '0').split(/\s+/).map(px)[0] || 0;
    const bw = px((/(\d+(?:\.\d+)?px) solid/.exec(decl(bd[1], 'border') || '') || [])[1] || '0px') || 0;
    assert.ok(pad >= pv + bw, `잘림 경계를 ${pad}px 넓혔는데 뱃지는 글자 줄 밖으로 ${pv + bw}px 나간다(잘린다)`);
    //  칸에 padding, margin 을 새로 덮어쓰는 규칙이 있으면 상쇄가 깨진다(.dt-h > .dt-c 등 머리 칸 포함)
    const over = [...c.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((r) => /\.dt-c\b/.test(r[1]) && !/^\s*\.dt-c\s*$/.test(r[1].trim()) && /(^|;)\s*(padding|margin)(-block|-top|-bottom)?\s*:/.test(r[2]));
    assert.deepStrictEqual(over.map((r) => r[1].trim()), [], '칸(.dt-c)의 위아래 여백을 덮어쓰는 규칙이 있다(줄 높이가 바뀐다)');
  },
};

test('(S) 공용 표 칸: 잘림 경계를 뱃지 높이 이상 위아래로 넓히고 같은 만큼 음수 여백으로 상쇄한다(줄 높이 그대로)', () => checks.clipBox(app));
test('변이 C1: 음수 여백을 빼면 줄 높이 검사가 잡는다', () => {
  const bad = app.replace(';padding-block:3px;margin-block:-3px}', ';padding-block:3px}');
  assert.notStrictEqual(bad, app, '변이 앵커가 없다');
  assert.throws(() => checks.clipBox(bad), /상쇄하지 않는다/);
});
test('변이 C2: 넓히기를 1px 로 줄이면 뱃지 검사가 잡는다', () => {
  const bad = app.replace(';padding-block:3px;margin-block:-3px}', ';padding-block:1px;margin-block:-1px}');
  assert.notStrictEqual(bad, app, '변이 앵커가 없다');
  assert.throws(() => checks.clipBox(bad), /잘린다/);
});
