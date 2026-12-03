#!/usr/bin/env node
// =====================================================================================
//  tools/project-refresh/build-html.mjs: 과제 최신화 HTML 도구(db/deploy/project-refresh/project-refresh.html)를 만든다.
//  원본 tools/project-refresh/project-refresh.src.html 의 /*@@TEMPLATE_SQL@@*/ 자리에 지금의 project-refresh.sql 을
//  JS 글로 넣는다(줄 끝은 LF 로 맞춘다). SQL 틀을 고치면 이 도구를 다시 돌린다. 시험이 만든 파일과 원본이 같은지 본다.
//  외부 의존 없음. 실행: node tools/project-refresh/build-html.mjs
// =====================================================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SRC_PATH = join(ROOT, 'tools', 'project-refresh', 'project-refresh.src.html');
export const SQL_PATH = join(ROOT, 'db', 'deploy', 'project-refresh', 'project-refresh.sql');
export const OUT_PATH = join(ROOT, 'db', 'deploy', 'project-refresh', 'project-refresh.html');
export const MARK = '/*@@TEMPLATE_SQL@@*/';

const lf = (s) => s.replace(/^﻿/, '').replace(/\r\n/g, '\n');
//  < 를 < 로 적어 </script> 나 <!-- 가 script 안에서 문제를 일으키지 않게 한다
export const sqlAsJs = (sql) => 'var TEMPLATE_SQL = ' + JSON.stringify(lf(sql)).replace(/</g, '\\u003c') + ';';

export function buildHtml(src = readFileSync(SRC_PATH, 'utf8'), sql = readFileSync(SQL_PATH, 'utf8')) {
  const s = lf(src);
  if (s.split(MARK).length !== 2) throw new Error(`원본에 ${MARK} 가 한 번 있어야 한다`);
  return s.replace(MARK, () => sqlAsJs(sql));
}

// 만든 HTML 의 <script id="core"> 를 따로 돌려 순수 함수들을 꺼낸다(시험, 리허설용. 화면 코드는 돌리지 않는다)
export function loadCore(html) {
  const m = /<script id="core">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('core script 가 없다');
  const ctx = vm.createContext({});
  vm.runInContext(m[1], ctx, { filename: 'project-refresh.html#core', timeout: 10000 });
  return ctx;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = buildHtml();
  writeFileSync(OUT_PATH, html);
  const core = loadCore(html);
  console.log(`${OUT_PATH} (${html.length}자, 틀 ${core.TEMPLATE_SQL.length}자)`);
}
