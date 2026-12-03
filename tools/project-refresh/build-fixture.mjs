#!/usr/bin/env node
// =====================================================================================
//  tools/project-refresh/build-fixture.mjs: 과제 최신화 수식(docs/PROJECT-REFRESH.md)을 가짜 장표에 넣고
//  LibreOffice 로 다시 계산해 그 결과를 시험 자료로 남긴다(개발 PC 전용, 외부 의존 없음. LibreOffice 만 쓴다).
//
//  왜 있나
//    이 PC 에는 Microsoft Excel 이 없다. 수식을 JS 로 흉내 내 '검증했다' 고 하지 않고, 실제 표 계산기(LibreOffice)가
//    수식을 계산한 값을 남겨 tests/project-refresh.test.mjs 와 tools/db-rehearsal/rehearse-project-refresh.mjs 가 쓴다.
//
//  하는 일
//    1) db/sample/Dummy_Data.xlsx(가짜 이름만)를 읽어 고약한 가짜 줄을 더한다(작은따옴표, 큰따옴표, 역슬래시, 가운데 겹친 공백,
//       칸 안 줄바꿈, 앞뒤 공백, 진짜 엑셀 날짜 칸, -, 미정, 빈 상태, 빈 줄, 대소문자 섞인 이름, 점과 빗금 날짜).
//    2) 문서의 수식(<!-- formula:X --> 다음 코드 블록)을 그대로 셀에 넣고 행 번호만 채우기 핸들처럼 내려 적는다.
//       캐시 값 없이 저장하고 workbook 에 fullCalcOnLoad 를 단다.
//    3) soffice --headless --convert-to csv 로 시트마다 CSV 를 뽑는다(여는 순간 다시 계산한 값).
//    4) tests/fixtures/project-refresh/ 에 project-refresh-fixture.xlsx, fixture-rows.json(입력 셀 모형),
//       lo-View_Projects.csv, lo-View_Customer.csv 를 쓴다.
//
//  실행:  node tools/project-refresh/build-fixture.mjs [--soffice <soffice.com 경로>] [--no-lo]
//    --no-lo 는 xlsx 와 모형만 다시 쓰고 CSV 는 건드리지 않는다(LibreOffice 가 없는 PC).
//  종료코드: 0 성공, 1 LibreOffice 계산 결과가 비었거나 이상함, 2 준비 실패.
// =====================================================================================
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DOC = join(ROOT, 'docs', 'PROJECT-REFRESH.md');
export const OUT_DIR = join(ROOT, 'tests', 'fixtures', 'project-refresh');
const SAMPLE = join(ROOT, 'db', 'sample', 'Dummy_Data.xlsx');
const SOFFICE = 'C:/Program Files/LibreOffice/program/soffice.com';

// ── 문서에서 수식 읽기(한 곳에만 적는다) ─────────────────────────────────────
export function readFormulas(docText) {
  const out = {};
  for (const m of docText.replace(/\r\n/g, '\n').matchAll(/<!-- formula:([A-Z]+\d+) -->\n```text\n([^\n]+)\n```/g)) {
    if (out[m[1]]) throw new Error(`문서에 수식 ${m[1]} 이 둘 이상이다`);
    out[m[1]] = m[2];
  }
  for (const k of ['I2', 'J2', 'K1', 'C2', 'D1']) if (!out[k]) throw new Error(`문서에서 수식 ${k} 를 찾지 못했다`);
  return out;
}

// 채우기 핸들처럼 상대 참조의 행만 옮긴다(따옴표 안 글과 J:J 같은 열 전체 참조는 그대로)
export function shiftFormula(f, delta) {
  let out = '', inStr = false;
  for (let i = 0; i < f.length; i++) {
    const ch = f[i];
    if (ch === '"') { inStr = !inStr; out += ch; continue; }
    if (!inStr) {
      const m = /^([A-Z]{1,2})(\d+)(?![\d(A-Za-z_])/.exec(f.slice(i));
      const prev = i > 0 ? f[i - 1] : '';
      if (m && !/[A-Za-z0-9_$]/.test(prev)) { out += m[1] + (Number(m[2]) + delta); i += m[0].length - 1; continue; }
    }
    out += ch;
  }
  return out;
}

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

// ── 원본 가짜 장표 읽기 ─────────────────────────────────────────────────────────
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

// 엑셀 날짜 일련번호(1900 체계)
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

// 입력 셀 모형을 행마다 한 줄로(시험이 이 파일과 buildModel 결과를 견준다)
export const modelJson = (model) => '{\n' + ['projects', 'customers'].map((k) => ` "${k}": [\n`
  + model[k].map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n ]').join(',\n') + '\n}\n';

// ── xlsx 쓰기 ─────────────────────────────────────────────────────────────────
function cellXml(ref, c) {
  if (c.t === 's') return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(c.v)}</t></is></c>`;
  if (c.t === 'd') return `<c r="${ref}" s="1"><v>${excelSerial(c.v)}</v></c>`;
  return `<c r="${ref}"><v>${c.v}</v></c>`;
}
const fCell = (ref, f) => `<c r="${ref}" t="str"><f>${xmlEsc(f.replace(/^=/, ''))}</f></c>`;

export function sheetXml(rows, extra) {
  const lines = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'];
  rows.forEach((cells, i) => {
    const r = i + 1;
    const parts = Object.keys(cells).sort().map((col) => cellXml(col + r, cells[col]));
    for (const [col, f] of extra(r)) parts.push(f === null ? '' : (f.startsWith('=') ? fCell(col + r, f) : cellXml(col + r, S(f))));
    lines.push(`<row r="${r}">${parts.join('')}</row>`);
  });
  lines.push('</sheetData></worksheet>');
  return lines.join('\n');
}

export function buildXlsx(model, F) {
  const pExtra = (r) => (r === 1 ? [['I', '구분(자동)'], ['J', 'JSON(자동)'], ['K', F.K1]] : [['I', shiftFormula(F.I2, r - 2)], ['J', shiftFormula(F.J2, r - 2)]]);
  const cExtra = (r) => (r === 1 ? [['C', 'JSON(자동)'], ['D', F.D1]] : [['C', shiftFormula(F.C2, r - 2)]]);
  const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    + '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheets><sheet name="View_Projects" sheetId="1" r:id="rId1"/><sheet name="View_Customer" sheetId="2" r:id="rId2"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>';
  const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
    + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
    + '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<fonts count="1"><font><sz val="11"/><name val="Malgun Gothic"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';
  return zip([
    ['[Content_Types].xml', ct], ['_rels/.rels', rels], ['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', wbRels], ['xl/styles.xml', styles],
    ['xl/worksheets/sheet1.xml', sheetXml(model.projects, pExtra)], ['xl/worksheets/sheet2.xml', sheetXml(model.customers, cExtra)],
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
const colIdx = (c) => c.charCodeAt(0) - 65;

// 엑셀에서 J2 부터 끝까지(또는 C2 부터) 복사한 것과 같은 붙여 넣기 글(칸마다 한 줄, 빈칸은 빈 줄)
export function pasteFromCsv(csvText, col) {
  const rows = parseCsv(csvText);
  return rows.slice(1).map((r) => r[colIdx(col)] ?? '').join('\r\n') + '\r\n';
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

async function main() {
  const args = process.argv.slice(2);
  let soffice = SOFFICE, useLo = true;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--soffice') soffice = args[++i];
    else if (args[i] === '--no-lo') useLo = false;
    else { console.error(`X 모르는 인자: ${args[i]}`); return 2; }
  }
  let F, model, xlsx;
  try {
    F = readFormulas(readFileSync(DOC, 'utf8'));
    model = buildModel(readSheets(unzip(readFileSync(SAMPLE))));
    xlsx = buildXlsx(model, F);
  } catch (e) { console.error(`X 준비: ${e.message}`); return 2; }
  mkdirSync(OUT_DIR, { recursive: true });
  const xlsxPath = join(OUT_DIR, 'project-refresh-fixture.xlsx');
  writeFileSync(xlsxPath, xlsx);
  writeFileSync(join(OUT_DIR, 'fixture-rows.json'), modelJson(model));
  console.log(`xlsx: ${xlsxPath} (과제 시트 ${model.projects.length}행, 발주처 시트 ${model.customers.length}행)`);
  if (!useLo) return 0;
  if (!existsSync(soffice)) { console.error(`X LibreOffice 가 없다: ${soffice}`); return 2; }
  const tmp = mkdtempSync(join(tmpdir(), 'tc-prf-out-'));
  try {
    runLo(soffice, xlsxPath, tmp);
    const got = readdirSync(tmp);
    for (const sheet of ['View_Projects', 'View_Customer']) {
      const f = got.find((n) => n.endsWith(`-${sheet}.csv`));
      if (!f) { console.error(`X LibreOffice 가 ${sheet} CSV 를 만들지 않았다: ${got.join(', ')}`); return 1; }
      const text = readFileSync(join(tmp, f), 'utf8').replace(/\r\n/g, '\n');
      writeFileSync(join(OUT_DIR, `lo-${sheet}.csv`), text);
      console.log(`CSV: lo-${sheet}.csv`);
    }
  } catch (e) { console.error(`X ${e.message}`); return 2; }
  finally { try { rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 임시 */ } }
  // 계산 결과가 비지 않았고 JSON 으로 풀리는지만 바로 본다(자세한 대조는 tests/project-refresh.test.mjs)
  const pj = pasteFromCsv(readFileSync(join(OUT_DIR, 'lo-View_Projects.csv'), 'utf8'), 'J');
  const cj = pasteFromCsv(readFileSync(join(OUT_DIR, 'lo-View_Customer.csv'), 'utf8'), 'C');
  try {
    const p = decodePaste(pj), c = decodePaste(cj);
    console.log(`계산 결과: 과제 ${p.length}건, 발주처 ${c.length}건`);
    if (!p.length || !c.length) { console.error('X 계산 결과가 비었다(LibreOffice 가 수식을 계산하지 않았다)'); return 1; }
  } catch (e) { console.error(`X 계산 결과가 JSON 으로 풀리지 않는다: ${e.message}`); return 1; }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c));
