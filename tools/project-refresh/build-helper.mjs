#!/usr/bin/env node
// =====================================================================================
//  tools/project-refresh/build-helper.mjs: 과제 최신화 도우미 엑셀(db/deploy/project-refresh/project-refresh-helper.xlsx)과
//  그 시험 자료를 만든다(개발 PC 전용, 외부 의존 없음. 계산 확인에 LibreOffice 만 쓴다). 문서 docs/PROJECT-REFRESH.md.
//
//  도우미 엑셀
//    View_Projects, View_Customer: 빈 입력 시트. 사용자가 장표 시트 전체를 복사해 A1 에 붙인다.
//    결과: A3:A27 이 붙여 넣을 칸이다. A3 은 줄 수 머리(SUMPRODUCT, 5000행까지 센다), A4:A15 는 과제 시트 2~601행을
//          50행씩 묶은 12칸, A16:A27 은 발주처 시트 2~601행을 50행씩 묶은 12칸이다. 묶음 칸은 배열 수식(TEXTJOIN, IF)이라
//          사용자가 Ctrl+Shift+Enter 를 누를 일이 없다. 캐시 값 없이 저장하고 fullCalcOnLoad 를 달아 열 때 계산한다.
//    수식은 Excel 2019 에 있는 함수만 쓴다(TEXTJOIN, IF, SUBSTITUTE, TEXT, ISNUMBER, ROW, CHAR, SUMPRODUCT). 엑셀 TRIM 은 쓰지 않는다.
//    수식 글의 정본은 이 파일의 helperFormulas() 하나다. 문서에는 첫 묶음 칸 수식을 보기로 싣고 시험이 둘을 견준다.
//
//  시험 자료(tests/fixtures/project-refresh/)
//    helper-filled.xlsx   Dummy_Data.xlsx(가짜 이름) + 고약한 가짜 줄을 입력 시트에 채운 것. fixture-rows.json 은 그 입력 셀 모형
//    helper-over600.xlsx  과제 시트 데이터가 650행(601행 넘음): 줄 수 머리와 묶음 칸이 어긋나야 한다
//    helper-overflow.xlsx 한 묶음 50행이 32,767자를 넘는다: 엑셀은 #VALUE! 를 낸다
//    lo-<이름>.csv        LibreOffice 가 위 셋과 배포용 빈 도우미를 열어 다시 계산한 결과 시트(결과)
//
//  실행:  node tools/project-refresh/build-helper.mjs [--soffice <soffice.com 경로>] [--no-lo]
//    --no-lo 는 xlsx 와 모형만 다시 쓰고 CSV 는 건드리지 않는다(LibreOffice 가 없는 PC).
//  종료코드: 0 성공, 1 LibreOffice 계산 결과가 이상함, 2 준비 실패.
// =====================================================================================
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const HELPER_PATH = join(ROOT, 'db', 'deploy', 'project-refresh', 'project-refresh-helper.xlsx');
export const OUT_DIR = join(ROOT, 'tests', 'fixtures', 'project-refresh');
const SAMPLE = join(ROOT, 'db', 'sample', 'Dummy_Data.xlsx');
const SOFFICE = 'C:/Program Files/LibreOffice/program/soffice.com';

// ── 도우미 수식(정본) ────────────────────────────────────────────────────────────
export const BLOCK = 50, FIRST_ROW = 2, LAST_ROW = 601, COUNT_LAST = 5000;
export const N_BLOCKS = (LAST_ROW - FIRST_ROW + 1) / BLOCK;          // 12
export const OUT_FIRST = 3, OUT_LAST = OUT_FIRST + 2 * N_BLOCKS;      // A3:A27
export const COPY_RANGE = `A${OUT_FIRST}:A${OUT_LAST}`;
export const ALLOWED_FUNCTIONS = ['TEXTJOIN', 'IF', 'SUBSTITUTE', 'TEXT', 'ISNUMBER', 'ROW', 'CHAR', 'SUMPRODUCT'];

//  글 하나를 JSON 글자와 SQL 글(작은따옴표 겹침) 안에 넣을 수 있게: \ 를 \\, " 를 \", ' 를 '', 줄바꿈 둘을 공백
export const esc = (x) => `SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${x},"\\","\\\\"),"""","\\"""),"'","''"),CHAR(10)," "),CHAR(13)," ")`;
//  날짜 칸: 엑셀 날짜(수)면 2024-01-05 모양 글, 아니면 글 그대로
const dateCell = (x) => `IF(ISNUMBER(${x}),TEXT(${x},"yyyy-mm-dd"),${esc(x)})`;

export function projectBlockFormula(r0, r1) {
  const R = (c) => `View_Projects!${c}${r0}:${c}${r1}`;
  const blank = `(${R('A')}="")*(${R('B')}="")*(${R('D')}="")`;
  const sub = `IF(${R('C')}="","","{""t"":""s"",""label"":"""&${esc(R('C'))}&""",""line"":"&ROW(${R('A')})&"},")`;
  const proj = `"{""t"":""p"",""no"":"""&${esc(R('A'))}`
    + `&""",""cust"":"""&${esc(R('B'))}`
    + `&""",""pname"":"""&${esc(R('C'))}`
    + `&""",""cname"":"""&${esc(R('D'))}`
    + `&""",""common"":"""&${esc(R('E'))}`
    + `&""",""sd"":"""&${dateCell(R('F'))}`
    + `&""",""ed"":"""&${dateCell(R('G'))}`
    + `&""",""st"":"""&${esc(R('H'))}`
    + `&""",""line"":"&ROW(${R('A')})&"},"`;
  return `=TEXTJOIN("",TRUE,IF(${blank},${sub},${proj}))`;
}
export function customerBlockFormula(r0, r1) {
  const R = `View_Customer!B${r0}:B${r1}`;
  return `=TEXTJOIN("",TRUE,IF(${R}="","","{""t"":""c"",""name"":"""&${esc(R)}&"""},"))`;
}
const P = (c) => `View_Projects!${c}${FIRST_ROW}:${c}${COUNT_LAST}`;
export const COUNT_P = `SUMPRODUCT(1-(${P('A')}="")*(${P('B')}="")*(${P('D')}=""))`;
export const COUNT_S = `SUMPRODUCT((${P('A')}="")*(${P('B')}="")*(${P('D')}="")*(${P('C')}<>""))`;
export const COUNT_C = `SUMPRODUCT(--(View_Customer!B${FIRST_ROW}:B${COUNT_LAST}<>""))`;

// 결과 시트 셀 -> { f: 수식, array: 배열 수식인가 } 또는 { v: 글 }
export function helperFormulas() {
  const cells = {};
  cells.A1 = { v: `붙여 넣을 칸: ${COPY_RANGE} (이 ${OUT_LAST - OUT_FIRST + 1}칸만 골라 복사한다)` };
  cells.A2 = { f: `="과제 "&${COUNT_P}&"줄, 소제목 "&${COUNT_S}&"줄, 발주처 "&${COUNT_C}&"줄"` };
  cells[`A${OUT_FIRST}`] = { f: `="{""t"":""n"",""p"":"&${COUNT_P}&",""s"":"&${COUNT_S}&",""c"":"&${COUNT_C}&"},"` };
  for (let k = 0; k < N_BLOCKS; k++) {
    const r0 = FIRST_ROW + k * BLOCK, r1 = r0 + BLOCK - 1;
    cells[`A${OUT_FIRST + 1 + k}`] = { f: projectBlockFormula(r0, r1), array: true };
    cells[`A${OUT_FIRST + 1 + N_BLOCKS + k}`] = { f: customerBlockFormula(r0, r1), array: true };
  }
  const guide = [
    '쓰는 법(docs/PROJECT-REFRESH.md)',
    '1. 과제 장표의 View_Projects 시트에서 Ctrl+A, Ctrl+C 로 복사해 이 파일 View_Projects 시트 A1 에 붙인다.',
    '2. 장표의 View_Customer 시트도 같은 방법으로 이 파일 View_Customer 시트 A1 에 붙인다.',
    `3. 이 시트의 ${COPY_RANGE} 칸을 골라 복사해 project-refresh.sql 의 붙여 넣는 자리에 붙인다.`,
    '4. Workbench 에서 @apply 0 으로 돌려 미리보기 탭을 보고, 맞으면 1 로 바꿔 다시 돌린다.',
    'A2 의 줄 수가 SQL 요약 탭의 장표_과제와 같아야 한다. 칸에 #VALUE! 가 보이면 SQL 이 멈춘다(한 묶음 글이 너무 길다).',
    '이 파일은 장표 내용을 붙인 채로 저장하지 않는다(닫을 때 저장 안 함).',
  ];
  guide.forEach((t, i) => { cells[`C${i + 1}`] = { v: t }; });
  return cells;
}
// 파일에 적는 수식 글: 앞의 = 를 떼고 Excel 2016 이후 함수 TEXTJOIN 은 _xlfn. 을 붙인다(OOXML 규칙)
export const fileFormula = (f) => f.replace(/^=/, '').replace(/\bTEXTJOIN\(/g, '_xlfn.TEXTJOIN(');

// ── zip(xlsx) 읽기와 쓰기 ─────────────────────────────────────────────────────
export function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip 끝 표지를 찾지 못했다');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip 목록이 깨졌다');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28);
    const data = buf.slice(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
    files[name] = method === 8 ? zlib.inflateRawSync(data) : Buffer.from(data);
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

export function zip(entries) {
  const locals = [], centrals = [];
  let off = 0;
  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const comp = zlib.deflateRawSync(raw, { level: 9 });
    const crc = zlib.crc32(raw) >>> 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12);   // 1980-01-01 00:00 고정(같은 입력이면 같은 바이트)
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nameBuf, comp);
    centrals.push(ch, nameBuf);
    off += 30 + nameBuf.length + comp.length;
  }
  const cdir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdir.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cdir, end]);
}

// ── 원본 가짜 장표 읽기와 입력 모형 ─────────────────────────────────────────────
const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');

export function readSheets(files) {
  const sst = [...files['xl/sharedStrings.xml'].toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlText(t[1])).join(''));
  const sheet = (path) => {
    const rows = [];
    for (const rm of files[path].toString('utf8').matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = {};
      for (const cm of rm[2].matchAll(/<c r="([A-Z]+)\d+"(?: t="(\w+)")?\s*(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const [, col, t, inner] = cm;
        if (!inner) continue;
        if (t === 's') cells[col] = { t: 's', v: sst[Number(/<v>(\d+)<\/v>/.exec(inner)[1])] };
        else if (t === 'inlineStr') cells[col] = { t: 's', v: xmlText(/<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)[1]) };
        else cells[col] = { t: 'n', v: Number(/<v>([^<]*)<\/v>/.exec(inner)[1]) };
      }
      rows.push(cells);
    }
    return rows;
  };
  return { projects: sheet('xl/worksheets/sheet1.xml'), customers: sheet('xl/worksheets/sheet2.xml') };
}

export const excelSerial = (iso) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000;
const S = (v) => ({ t: 's', v });
const N = (v) => ({ t: 'n', v });
const DT = (iso) => ({ t: 'd', v: iso });

// 고약한 가짜 줄(일반계약 끝, 첫 소제목 앞에 넣는다). 이름은 모두 가짜.
export const NASTY_ROWS = [
  { A: N(9), B: S('데마시아'), C: S('가렌의 "정의" 방패 \'두 번째\'  사업 \\ 1차'), D: S('방패  강화 용역'), E: S('데마시아\\방패'), F: DT('2025-03-01'), G: S('-') },
  {},
  { A: N(10), B: S("빌지'워터"), C: S('갱플랭크 화약고 점검'), D: S(' 화약고 점검 용역 '), E: S('타릭의\n보석'), F: S('미정'), G: DT('2026-12-31'), H: S('미정') },
  { A: N(11), B: S('자운 상회'), C: S('Zaun Lab Upgrade'), D: S('Zaun LAB 용역'), E: S('ZL'), F: S('2024.05.01'), G: S('2025/04/30'), H: S('1차 납품완료') },
];
export const NASTY_CUSTOMERS = [{ B: S("빌지'워터") }, { B: S('슈리마 "사막" \\ 지부') }];

export function buildModel(src) {
  const proj = src.projects.map((c) => ({ ...c }));
  const firstSub = proj.findIndex((c, i) => i > 0 && !c.A && !c.B && !c.D && c.C);
  if (firstSub < 0) throw new Error('원본 장표에서 첫 소제목 줄을 찾지 못했다');
  proj.splice(firstSub, 0, ...NASTY_ROWS.map((c) => ({ ...c })));
  const cust = src.customers.map((c) => ({ ...c }));
  let no = cust.length - 1;
  for (const c of NASTY_CUSTOMERS) cust.push({ A: N(++no), ...c });
  return { projects: proj, customers: cust };
}
// 과제 시트 데이터 650행(601행을 넘는다)
export function over600Model(model) {
  const proj = [model.projects[0]];
  for (let i = 1; i <= 650; i++) proj.push({ A: N(i), B: S('데마시아'), C: S(`[QA] 시험 과제 ${i}`), D: S(`[QA] 시험 용역 ${i}`), E: S(`시험 ${i}`), F: S('2025-01-01'), G: S('2025-12-31'), H: S('진행중') });
  return { projects: proj, customers: model.customers };
}
// 둘째 묶음(52~101행)의 50행이 한 줄에 700자 넘는 사업명을 가져 묶음 글이 32,767자를 넘는다
export function overflowModel(model) {
  const proj = model.projects.map((c) => ({ ...c }));
  while (proj.length < 101) proj.push({});
  for (let r = 52; r <= 101; r++) proj[r - 1] = { A: N(r), B: S('데마시아'), C: S(`[QA] 긴 사업명 ${r} ` + '가'.repeat(700)), D: S(`[QA] 긴 용역 ${r}`), E: S(''), F: S('미정'), G: S('미정'), H: S('') };
  return { projects: proj, customers: model.customers };
}

export const modelJson = (model) => '{\n' + ['projects', 'customers'].map((k) => ` "${k}": [\n`
  + model[k].map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n ]').join(',\n') + '\n}\n';

// ── xlsx 쓰기 ─────────────────────────────────────────────────────────────────
function cellXml(ref, c) {
  if (c.t === 's') return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(c.v)}</t></is></c>`;
  if (c.t === 'd') return `<c r="${ref}" s="1"><v>${excelSerial(c.v)}</v></c>`;
  return `<c r="${ref}"><v>${c.v}</v></c>`;
}
const SHEET_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
function dataSheetXml(rows) {
  const out = [SHEET_HEAD, '<sheetData>'];
  rows.forEach((cells, i) => {
    const parts = Object.keys(cells).sort().map((col) => cellXml(col + (i + 1), cells[col]));
    if (parts.length) out.push(`<row r="${i + 1}">${parts.join('')}</row>`);
  });
  out.push('</sheetData></worksheet>');
  return out.join('\n');
}
function resultSheetXml(cells) {
  const byRow = {};
  for (const ref of Object.keys(cells)) { const r = Number(/\d+/.exec(ref)[0]); (byRow[r] ||= []).push(ref); }
  const out = [SHEET_HEAD, '<cols><col min="1" max="1" width="60" customWidth="1"/><col min="2" max="2" width="2" customWidth="1"/><col min="3" max="3" width="100" customWidth="1"/></cols>', '<sheetData>'];
  for (const r of Object.keys(byRow).map(Number).sort((a, b) => a - b)) {
    const parts = byRow[r].sort().map((ref) => {
      const c = cells[ref];
      if (c.v !== undefined) return cellXml(ref, S(c.v));
      return `<c r="${ref}" t="str"><f${c.array ? ` t="array" ref="${ref}"` : ''}>${xmlEsc(fileFormula(c.f))}</f></c>`;
    });
    out.push(`<row r="${r}">${parts.join('')}</row>`);
  }
  out.push('</sheetData></worksheet>');
  return out.join('\n');
}

export function buildHelperXlsx(model) {
  const m = model || { projects: [], customers: [] };
  const sheets = [['View_Projects', dataSheetXml(m.projects)], ['View_Customer', dataSheetXml(m.customers)], ['결과', resultSheetXml(helperFormulas())]];
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  //  결과 시트를 처음 열리는 시트로 둔다(activeTab)
  const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<bookViews><workbookView activeTab="2"/></bookViews><sheets>'
    + sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
    + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>';
  const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="1"><font><sz val="11"/><name val="Malgun Gothic"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';
  return zip([
    ['[Content_Types].xml', ct], ['_rels/.rels', rels], ['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', wbRels], ['xl/styles.xml', styles],
    ...sheets.map(([, xml], i) => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
  ]);
}

// ── CSV 와 붙여 넣기 ─────────────────────────────────────────────────────────
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
// 결과 시트 CSV 에서 A3:A27 을 엑셀 복사처럼(칸마다 한 줄, 빈칸은 빈 줄) 꺼낸다
export function pasteFromResultCsv(csvText) {
  const rows = parseCsv(csvText);
  const out = [];
  for (let r = OUT_FIRST; r <= OUT_LAST; r++) out.push((rows[r - 1] || [])[0] ?? '');
  return out.join('\r\n') + '\r\n';
}
// 붙여 넣기 글을 SQL 이 읽는 대로 풀어 본다(작은따옴표 겹침 풀기, 줄바꿈 걷기, 끝 쉼표 떼기, [ ] 로 감싸 JSON)
export function decodePaste(paste) {
  //  홀로 선 작은따옴표는 SQL 글을 거기서 끝내 버린다(문법 오류 1064). 수식이 늘 둘로 겹쳐야 한다
  if (paste.replace(/''/g, '').includes("'")) throw new Error('겹치지 않은 작은따옴표가 있다(SQL 글이 깨진다)');
  let s = paste.replace(/''/g, "'").replace(/[\r\n]/g, '').trim();
  if (s.endsWith(',')) s = s.slice(0, -1);
  return JSON.parse('[' + s + ']');
}

function runLo(soffice, xlsxPath, outDir) {
  const prof = mkdtempSync(join(tmpdir(), 'tc-prf-lo-'));
  try {
    const filter = 'csv:Text - txt - csv (StarCalc):44,34,76,1,,1033,false,true,false,false,false,-1';
    const r = spawnSync(soffice, [`-env:UserInstallation=${pathToFileURL(prof).href}`, '--headless', '--norestore', '--nologo',
      '--convert-to', filter, '--outdir', outDir, xlsxPath], { encoding: 'utf8', timeout: 180000, windowsHide: true });
    if (r.error) throw new Error(`soffice 실행 실패: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`soffice 실패(rc ${r.status}): ${(r.stderr || r.stdout || '').trim()}`);
  } finally { try { rmSync(prof, { recursive: true, force: true }); } catch (_) { /* 임시 프로필 */ } }
}

export const FIXTURES = ['empty', 'filled', 'over600', 'overflow'];

async function main() {
  const args = process.argv.slice(2);
  let soffice = SOFFICE, useLo = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--soffice') soffice = args[++i];
    else if (args[i] === '--no-lo') useLo = false;
    else { console.error(`X 모르는 인자: ${args[i]}`); return 2; }
  }
  let model;
  try { model = buildModel(readSheets(unzip(readFileSync(SAMPLE)))); } catch (e) { console.error(`X 준비: ${e.message}`); return 2; }
  mkdirSync(OUT_DIR, { recursive: true });
  const books = {
    empty: [HELPER_PATH, buildHelperXlsx(null)],
    filled: [join(OUT_DIR, 'helper-filled.xlsx'), buildHelperXlsx(model)],
    over600: [join(OUT_DIR, 'helper-over600.xlsx'), buildHelperXlsx(over600Model(model))],
    overflow: [join(OUT_DIR, 'helper-overflow.xlsx'), buildHelperXlsx(overflowModel(model))],
  };
  for (const [p, buf] of Object.values(books)) writeFileSync(p, buf);
  writeFileSync(join(OUT_DIR, 'fixture-rows.json'), modelJson(model));
  console.log(`도우미: ${HELPER_PATH}`);
  if (!useLo) return 0;
  if (!existsSync(soffice)) { console.error(`X LibreOffice 가 없다: ${soffice}`); return 2; }
  for (const name of FIXTURES) {
    const tmp = mkdtempSync(join(tmpdir(), 'tc-prf-out-'));
    try {
      runLo(soffice, books[name][0], tmp);
      const f = readdirSync(tmp).find((n) => n.endsWith('-결과.csv'));
      if (!f) { console.error(`X ${name}: LibreOffice 가 결과 시트 CSV 를 만들지 않았다: ${readdirSync(tmp).join(', ')}`); return 1; }
      //  넘침 장표는 LibreOffice 가 32,767자 한도를 두지 않아 그대로 계산한다(엑셀 2019 는 #VALUE!). 그 CSV 는 남기지 않는다
      const csv = readFileSync(join(tmp, f), 'utf8').replace(/\r\n/g, '\n');
      if (name !== 'overflow') writeFileSync(join(OUT_DIR, `lo-${name}.csv`), csv);
      const paste = pasteFromResultCsv(csv);
      const errs = paste.split(/\r?\n/).filter((l) => l.startsWith('#') || l.startsWith('Err:'));
      let summary;
      try { const objs = decodePaste(paste); summary = `${objs.length}개(${['n', 'p', 's', 'c'].map((t) => `${t} ${objs.filter((o) => o.t === t).length}`).join(', ')}), 머리 ${JSON.stringify(objs.find((o) => o.t === 'n'))}`; }
      catch (e) { summary = `JSON 아님(${e.message.slice(0, 60)})`; }
      console.log(`lo-${name}.csv: ${summary}${errs.length ? `, 오류 칸 ${errs.map((l) => l.slice(0, 12)).join(' ')}` : ''}, 가장 긴 칸 ${Math.max(...paste.split(/\r?\n/).map((l) => l.length))}자`);
    } catch (e) { console.error(`X ${name}: ${e.message}`); return 2; }
    finally { try { rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 임시 */ } }
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c));
