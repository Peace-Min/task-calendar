#!/usr/bin/env node
// =====================================================================================
//  tools/project-refresh/fixture.mjs: 과제 최신화 시험용 가짜 장표(tests/fixtures/project-refresh/)를 만든다.
//    fixture-rows.json  db/sample/Dummy_Data.xlsx(가짜 이름) + 고약한 가짜 줄의 셀 모형
//    projects.tsv       그 View_Projects 를 엑셀에서 Ctrl+A, Ctrl+C 한 것처럼 적은 글(칸은 탭, 줄은 CRLF,
//                       탭, 줄바꿈, 큰따옴표가 든 칸은 큰따옴표로 감싸고 겹친다. 엑셀 날짜는 2025-03-01 모양)
//    customers.tsv      View_Customer 를 같은 방법으로
//  외부 의존 없음. 실행: node tools/project-refresh/fixture.mjs
// =====================================================================================
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUT_DIR = join(ROOT, 'tests', 'fixtures', 'project-refresh');
export const SAMPLE = join(ROOT, 'db', 'sample', 'Dummy_Data.xlsx');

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

const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');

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

export const modelJson = (model) => '{\n' + ['projects', 'customers'].map((k) => ` "${k}": [\n`
  + model[k].map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n ]').join(',\n') + '\n}\n';

// 엑셀 복사 글(TSV). 칸은 보이는 글(수는 그대로, 엑셀 날짜는 2025-03-01)
export const displayText = (c) => (!c ? '' : String(c.v));
const tsvCell = (v) => (/[\t\r\n"]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
export function toTsv(rows, cols) {
  return rows.map((cells) => cols.map((col) => tsvCell(displayText(cells[col]))).join('\t')).join('\r\n') + '\r\n';
}
export const P_COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const C_COLS = ['A', 'B'];

export function loadModel() { return buildModel(readSheets(unzip(readFileSync(SAMPLE)))); }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const model = loadModel();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'fixture-rows.json'), modelJson(model));
  writeFileSync(join(OUT_DIR, 'projects.tsv'), toTsv(model.projects, P_COLS));
  writeFileSync(join(OUT_DIR, 'customers.tsv'), toTsv(model.customers, C_COLS));
  console.log(`가짜 장표: 과제 시트 ${model.projects.length}행, 발주처 시트 ${model.customers.length}행 -> ${OUT_DIR}`);
}
