// 주간보고 같은 기간 글 고치기(WEEKLY-UPSERT, docs/WEEKLY-UPSERT.md §5) 시험.
//
// 회사 사이트는 쓰지 않는다. 대신 세 겹으로 본다.
//   A. C# 실행: widget/NetcusText.cs 를 **그대로** 작은 콘솔 프로그램과 함께 컴파일해 돌린다.
//      고르기 규칙(NcPickSameWeek, 글 번호 NcModifyNo), 성공 문구(WeekSavedOkMsg), 수정 화면 확인 해석(NcParseModifyProbe),
//      임시저장 뒤 되읽기 판정(NcWeekVerify, WeekVerifyMsg, NcSaveAlertFailed, 2026-11-06)은
//      JS 로 옮겨 적은 사본이 아니라 C# 이 실제로 돌려준 값으로 판정한다.
//   B. jsdom 행동: A 에서 C# 이 만든 JS 문자열(GoModifyJs, WeekModifyFillJs, WeekModifyOverrideJs, WeekModifyProbeJs,
//      ListPageMarkJs)을 가짜 수정 화면에서 그대로 실행한다. 가짜 화면은 회사 수정 화면의 **구조만** 따른다
//      (빈 form, 그 밖에 형제로 있는 칸, 같은 칸 이름, 숨은 wdate, 미리 채운 미처리사항 등). 이름과 내용은 전부 지어낸 것이다.
//   C. 정적 계약 + 변이: NetcusService.cs 의 흐름(확인 실패면 새 글을 열지 않음, 저장은 성공 뒤, 주간범위 읽기 회신 계약 그대로).
//      2026-11-06: 앱이 임시저장('n')까지 누르고 되읽어 확인한다(SaveAndVerify). 제출('y')은 부르지 않는다. 확인된 뒤에만 기록하고 창을 닫는다.
//      인계(자동수락 detach) 순서는 netcus-dialog.test.mjs 의 HANDOFF_LOADS.week(되읽기 문서)와 저장 구간 검사가 본다.
import { readFileSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, skip, assert, importOptional, SKIP_NO_JSDOM, stripCsComments, extractCsMember, readText } from './harness.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WIDGET = join(HERE, '..', 'widget');
const NETCUS_TEXT_CS = join(WIDGET, 'NetcusText.cs');
const svc = readText(join(WIDGET, 'NetcusService.cs'));
const txt = readText(NETCUS_TEXT_CS);
const NL = svc.includes('\r\n') ? '\r\n' : '\n';

function mutate(base, from, to) {
  const out = base.replace(from, to);
  assert.notStrictEqual(out, base, `변이가 원본을 바꾸지 못했다(대상 문자열 없음): ${String(from).slice(0, 80)}`);
  return out;
}
// from 이후 첫 '{' 부터 짝이 맞는 '}' 까지(문자열 안의 중괄호는 세지 않는다). 주석은 부르는 쪽이 걷어 둔다.
function braceSlice(code, from) {
  let i = code.indexOf('{', from);
  assert.ok(i >= 0 && from >= 0, '중괄호 블록을 찾지 못함');
  let depth = 0;
  for (; i < code.length; i++) {
    const c = code[i];
    if (c === '"' || c === "'") { const q = c; i++; while (i < code.length && code[i] !== q) { if (code[i] === '\\') i++; i++; } continue; }   // 문자열과 문자 리터럴('"')
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return code.slice(from, i + 1); }
  }
  throw new Error('중괄호 짝이 맞지 않음');
}
const weekFill = (cs) => extractCsMember(cs, 'private async Task NetcusWeekFill(');
function openModify(cs) {
  const m = weekFill(cs);
  const at = m.indexOf('async Task OpenModify(');
  assert.ok(at > 0, 'NetcusWeekFill 안에서 수정 경로(로컬 함수 OpenModify)를 찾지 못했다');
  return braceSlice(m, at);
}
const writePath = (cs) => { const m = weekFill(cs); return m.slice(0, m.indexOf('async Task OpenModify(')); };
//  임시저장과 되읽기(두 경로 공용, 2026-11-06).
function saveAndVerify(cs) {
  const m = weekFill(cs);
  const at = m.indexOf('async Task SaveAndVerify(');
  assert.ok(at > 0, 'NetcusWeekFill 안에서 임시저장과 되읽기(로컬 함수 SaveAndVerify)를 찾지 못했다');
  return braceSlice(m, at);
}

// ══ A. C# 프로브(NetcusText.cs 를 그대로 컴파일) ══════════════════════════
const PROBE_CS = `using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using static TaskCalendarWidget.NetcusText;

namespace TaskCalendarWidget
{
    // 시험 전용. 입력 JSON 파일(args[0])을 읽어 NetcusText 의 순수 함수 결과를 출력 JSON 파일(args[1])로 쓴다.
    internal static class UpsertProbe
    {
        private static int Main(string[] args)
        {
            try
            {
                using var input = JsonDocument.Parse(File.ReadAllText(args[0], Encoding.UTF8));
                var root = input.RootElement;
                var o = new Dictionary<string, object?>();
                var picks = new List<object>();
                foreach (var c in root.GetProperty("picks").EnumerateArray())
                {
                    var items = new List<(string, string, string)>();
                    foreach (var it in c.GetProperty("items").EnumerateArray()) items.Add((it[0].GetString() ?? "", it[1].GetString() ?? "", it[2].GetString() ?? ""));
                    var (sq, no) = NcPickSameWeek(items, c.GetProperty("sdate").GetString() ?? "", c.GetProperty("edate").GetString() ?? "", out int m, out int lk);
                    picks.Add(new { seq = sq, no, matches = m, locked = lk });
                }
                o["picks"] = picks;
                var js = root.GetProperty("js");
                string S(string k) => js.GetProperty(k).GetString() ?? "";
                o["goModify"] = GoModifyJs(S("postNo"), S("id"));
                o["override"] = WeekModifyOverrideJs(S("postNo"), S("id"));
                o["fill"] = WeekModifyFillJs(S("endwork"), S("content"), S("planwork"));
                o["fill4"] = WeekModifyFillJs(S("endwork"), S("content"), S("planwork"), S("resultwork"));   // 회의내용까지(결정 13)
                o["fill5"] = WeekModifyFillJs(S("endwork"), S("content"), S("planwork"), S("resultwork"), S("notendwork"));   // 미처리사항까지(구조 24, 과제별 입력)
                o["fillN"] = WeekModifyFillJs(S("endwork"), S("content"), S("planwork"), null, S("notendwork"));   // 회의내용 없이 미처리사항만
                o["saveWriteJs"] = WeekTempSaveJs(false);
                o["saveModifyJs"] = WeekTempSaveJs(true);
                o["saveFailMsg"] = WeekSaveFailMsg;
                var vrs = new List<int>();
                foreach (var v in root.GetProperty("verify").EnumerateArray())
                {
                    string? N(int k) => v[k].ValueKind == JsonValueKind.Null ? null : v[k].GetString();
                    vrs.Add(v.GetArrayLength() > 7 ? NcWeekVerify(v[0].GetBoolean(), v[1].GetBoolean(), N(2), N(3), N(4), N(5), N(6), N(7))
                                                   : NcWeekVerify(v[0].GetBoolean(), v[1].GetBoolean(), N(2), N(3), N(4), N(5), N(6)));
                }
                o["verify"] = vrs;
                var nds = new List<string>();
                foreach (var nd in root.GetProperty("needles").EnumerateArray()) nds.Add(NcWeekNeedle(nd[0].GetString(), nd[1].GetString()));
                o["needles"] = nds;
                o["oldEwJs"] = WeekModifyOldEndworkJs;
                var vmsgs = new Dictionary<string, string>();
                foreach (var k in new[] { -3, -2, -1, 0, 2 }) vmsgs[k.ToString()] = WeekVerifyMsg(k);
                o["verifyMsgs"] = vmsgs;
                var afs = new List<bool>();
                foreach (var a in root.GetProperty("alerts").EnumerateArray())
                {
                    if (a.ValueKind == JsonValueKind.Null) { afs.Add(NcSaveAlertFailed(null)); continue; }
                    var l = new List<string>();
                    foreach (var x in a.EnumerateArray()) l.Add(x.GetString() ?? "");
                    afs.Add(NcSaveAlertFailed(l));
                }
                o["alertFail"] = afs;
                o["probeJs"] = WeekModifyProbeJs;
                o["listMarkJs"] = ListPageMarkJs;
                o["cellJs"] = CellExtractJs;
                o["origLenJs"] = WeekModifyOrigLenJs;
                var msgs = new List<string>();
                foreach (var n in root.GetProperty("msgs").EnumerateArray()) msgs.Add(WeekSavedOkMsg(n.GetInt32()));
                o["okMsgs"] = msgs;
                o["failMsg"] = WeekLookupFailMsg;
                o["viewMismatchMsg"] = WeekViewMismatchMsg;
                o["modifyBlankMsg"] = WeekModifyBlankMsg;
                var modNos = new List<string>();
                foreach (var r in root.GetProperty("modNos").EnumerateArray()) modNos.Add(NcModifyNo(r.ValueKind == JsonValueKind.Null ? null : r.GetString()));
                o["modNos"] = modNos;
                var parsed = new List<object>();
                foreach (var r in root.GetProperty("probeRaw").EnumerateArray())
                {
                    bool ok = NcParseModifyProbe(r.ValueKind == JsonValueKind.Null ? null : r.GetString(), out var sd, out var ed, out var wd);
                    parsed.Add(new { ok, sd, ed, wd });
                }
                o["parsed"] = parsed;
                File.WriteAllText(args[1], JsonSerializer.Serialize(o), new UTF8Encoding(false));
                return 0;
            }
            catch (Exception ex) { Console.Error.WriteLine(ex.ToString()); return 1; }
        }
    }
}
`;

const dotnetOk = (() => { const r = spawnSync('dotnet', ['--version'], { windowsHide: true, timeout: 120000 }); return !r.error && r.status === 0; })();
const PROBE_DIR = join(tmpdir(), `tc-weekly-upsert-probe-${process.pid}`);
const _probeExe = new Map();   // 종류(real: widget/NetcusText.cs 그대로, 그 밖: 변이 사본) → exe
process.on('exit', () => { try { if (existsSync(PROBE_DIR)) rmSync(PROBE_DIR, { recursive: true, force: true }); } catch (_) { } });

// kind='real' 은 widget/NetcusText.cs 를 그 자리에서 컴파일한다. mutatedText 를 주면 그 사본을 프로브 폴더에 두고 컴파일한다(C# 변이 시험).
function buildProbe(kind = 'real', mutatedText = null) {
  if (_probeExe.has(kind)) return _probeExe.get(kind);
  const dir = join(PROBE_DIR, kind);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Program.cs'), PROBE_CS, 'utf8');
  let src = NETCUS_TEXT_CS;
  if (mutatedText != null) { src = join(dir, 'NetcusText.mut.cs'); writeFileSync(src, mutatedText, 'utf8'); }
  //  오프라인(폐쇄망) 빌드: 패키지 참조가 없어 원본 저장소를 비워도 복원된다.
  writeFileSync(join(dir, 'nuget.config'),
    '<?xml version="1.0" encoding="utf-8"?>\n<configuration><packageSources><clear /></packageSources></configuration>\n', 'utf8');
  writeFileSync(join(dir, 'probe.csproj'), `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net9.0</TargetFramework>
    <Nullable>enable</Nullable>
    <LangVersion>latest</LangVersion>
    <ImplicitUsings>disable</ImplicitUsings>
    <AssemblyName>tc-upsert-probe</AssemblyName>
    <EnableDefaultCompileItems>false</EnableDefaultCompileItems>
    <TreatWarningsAsErrors>false</TreatWarningsAsErrors>
    <SatelliteResourceLanguages>en</SatelliteResourceLanguages>
  </PropertyGroup>
  <ItemGroup>
    <Compile Include=${JSON.stringify(join(dir, 'Program.cs'))} />
    <Compile Include=${JSON.stringify(src)} />
  </ItemGroup>
</Project>
`, 'utf8');
  const b = spawnSync('dotnet', ['build', join(dir, 'probe.csproj'), '-c', 'Release', '-v', 'q', '--nologo'],
    { cwd: dir, windowsHide: true, timeout: 420000, maxBuffer: 64 * 1024 * 1024 });
  const out = (b.stdout || Buffer.alloc(0)).toString('utf8') + (b.stderr || Buffer.alloc(0)).toString('utf8');
  const exe = join(dir, 'bin', 'Release', 'net9.0', process.platform === 'win32' ? 'tc-upsert-probe.exe' : 'tc-upsert-probe');
  if (b.error || b.status !== 0 || !existsSync(exe)) {
    throw new Error(`NetcusText.cs 프로브(${kind}) 빌드 실패(이 시험은 C# 을 그대로 컴파일해 판정한다):\n`
      + (out.split('\n').filter((l) => /error|오류/i.test(l)).slice(0, 12).join('\n') || out.slice(-1500)));
  }
  _probeExe.set(kind, exe);
  return exe;
}

let _runSeq = 0;
function runProbe(input, kind = 'real', mutatedText = null) {
  const exe = buildProbe(kind, mutatedText);
  const n = ++_runSeq;
  const inF = join(PROBE_DIR, `in-${n}.json`), outF = join(PROBE_DIR, `out-${n}.json`);
  writeFileSync(inF, JSON.stringify(input), 'utf8');
  const r = spawnSync(exe, [inF, outF], { windowsHide: true, timeout: 120000 });
  if (r.error || r.status !== 0) throw new Error('프로브 실행 실패: ' + (r.error ? r.error.message : (r.stderr || '').toString('utf8')));
  return JSON.parse(readFileSync(outF, 'utf8'));
}

// 시험 입력(지어낸 값). 기간 P 는 2026-09-28(월) ~ 2026-10-03(토).
const SD = '2026-09-28', ED = '2026-10-03', P = '2026-09-28 ~ 2026-10-03';
const POST_NO = '70001';   // 보기 화면 수정 단추의 글 번호(지어낸 값). 목록 순번(1 ~ 9)과 다르다
const USER_ID = 'tester+01';   // encodeURIComponent 를 실제로 거치는지 보려고 '+' 를 넣었다
const NEW = {
  endwork: "[가상과제A]\n1. 구현\n    - 따옴표 ' \" 와 역슬래시 \\ 와 </script> 확인\n\n[가상과제B]\n    - 회의",
  content: '[가상과제A] : 10\n[가상과제B] : 2\n----------------------------\n합계 : 12',
  planwork: '[가상과제A]\n    - 다음 주 가상 계획',
};
//  회의내용(resultwork, 결정 13). 근태 탭 주간 편집만 싣는다(보고서 창의 옛 전송은 회의내용을 건드리지 않는다).
const NEW_MEET = '- 가상 주간회의\n    - 따옴표 \' 확인';
const NEW_TODO = '[가상과제A]\n- 가상 장비 반납 일정 미정 "확인"';   // 미처리사항(구조 24, 과제별 입력)
//  items = [목록 순번, 기간, 보기 화면 수정 단추의 글 번호]. 목록 순번은 최신이 1 이라 글 번호와 거꾸로다(2026-11-05 결함: 순번을 글 번호로 썼다).
const PICKS = [
  { name: '하나가 기간이 정확히 같다', items: [['1', P, '39438']], sdate: SD, edate: ED, want: { seq: '1', no: '39438', matches: 1 } },
  { name: '시작만 같다(끝이 다르다)', items: [['1', '2026-09-28 ~ 2026-10-04', '39438']], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0 } },
  { name: '끝만 같다(시작이 다르다)', items: [['1', '2026-09-27 ~ 2026-10-03', '39438']], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0 } },
  { name: '여러 개면 글 번호가 가장 큰 글(순번이 큰 글이 아니다: 목록은 최신이 1)', items: [['3', P, '39100'], ['1', P, '39438'], ['2', P, '39300'], ['4', '2026-10-05 ~ 2026-10-10', '39999']], sdate: SD, edate: ED, want: { seq: '1', no: '39438', matches: 3 } },
  { name: '글 번호는 문자열 순서가 아니라 수로 비교한다', items: [['1', P, '999'], ['2', P, '20500'], ['3', P, '100000']], sdate: SD, edate: ED, want: { seq: '3', no: '100000', matches: 3 } },
  { name: '기간을 못 읽은 글은 같은 글로 보지 않는다', items: [['5', '기간 미정', '40001'], ['6', '', '40002'], ['7', '2026-09-28', '40003'], ['8', '2026-13-40 ~ 2026-10-03', '40004']], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0 } },
  { name: '구분자 모양이 달라도 날짜가 같으면 같은 글(/, 붙여 쓴 ~, ∼)', items: [['4', '2026/09/28 ~ 2026/10/03', '70001'], ['5', '2026-09-28~2026-10-03', '70003'], ['6', '2026.9.28 ∼ 2026.10.3', '70002']], sdate: SD, edate: ED, want: { seq: '5', no: '70003', matches: 3 } },
  { name: '글 번호를 못 뽑은 글(빈 값, 글자, 0)은 기간이 같아도 고르지 않고 locked 로 센다', items: [['1', P, ''], ['2', P, 'abc'], ['3', P, '0']], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0, locked: 3 } },
  { name: '순번을 못 읽은 글은 고르지 않는다', items: [['abc', P, '39438'], ['0', P, '39438']], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0 } },
  { name: '요청 기간을 못 읽으면 아무것도 고르지 않는다', items: [['1', P, '39438']], sdate: '이번 주', edate: ED, want: { seq: '', no: '', matches: 0 } },
  { name: '후보가 없으면 없다', items: [], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0 } },
  //  글 번호가 없는 글(내가 고칠 수 없는 글)은 기간이 같아도 고르지 않는다(2026-10-08 검토 2).
  { name: '글 번호가 없는 글은 기간이 같아도 고르지 않는다(순번이 커도)', items: [['900', P, ''], ['2', P, '39100']], sdate: SD, edate: ED, want: { seq: '2', no: '39100', matches: 1, locked: 1 } },
  { name: '같은 기간 글이 모두 글 번호가 없으면 없다', items: [['3', P, '']], sdate: SD, edate: ED, want: { seq: '', no: '', matches: 0, locked: 1 } },
  { name: '같은 글 번호가 두 번 나오면 한 건으로 센다', items: [['1', P, '39438'], ['2', P, '39438']], sdate: SD, edate: ED, want: { seq: '1', no: '39438', matches: 1 } },
  { name: '앞 0 이 붙은 글 번호는 뗀다', items: [['1', P, '039438']], sdate: SD, edate: ED, want: { seq: '1', no: '39438', matches: 1 } },
];
const pickWant = (c) => ({ locked: 0, ...c.want });
//  되읽기 판정 표(2026-11-06). 입력 = [로그인 화면, 저장 실패 알림, 다시 고른 글 번호, 보기 화면에서 다시 읽은 번호, 고친 글 번호(새 글 ""), 읽은 진행사항, 보낸 진행사항].
//  기대 = 일간 되읽기와 같은 번호(-1 세션, -2 못 찾음, 0 빔, 1 정상, 2 한글 불일치) + -3(회사가 실패를 알림).
const SENT = '[가상과제A]\n1. 구현 마무리';
const VERIFY = [
  { name: '새 글: 다시 찾은 글의 진행사항에 보낸 한글 토큰이 있으면 정상', in: [false, false, '70010', '70010', '', '[가상과제A] 1. 구현 마무리', SENT], want: 1 },
  { name: '수정: 고친 글 번호와 다시 찾은 글 번호가 같고 토큰이 있으면 정상', in: [false, false, '70001', '70001', '70001', '[가상과제A]\n1. 구현 마무리', SENT], want: 1 },
  { name: '로그인 화면이면 세션 만료', in: [true, false, '70001', '70001', '70001', SENT, SENT], want: -1 },
  { name: '같은 기간 글을 다시 못 찾으면 못 찾음', in: [false, false, '', '', '', '', SENT], want: -2 },
  { name: '보기 화면 번호가 고른 번호와 다르면(목록이 밀림) 못 찾음', in: [false, false, '70010', '70011', '', SENT, SENT], want: -2 },
  { name: '수정인데 다른 글(번호가 고친 글과 다름)이 잡히면 못 찾음', in: [false, false, '70020', '70020', '70001', SENT, SENT], want: -2 },
  { name: '진행사항이 비었으면 0', in: [false, false, '70010', '70010', '', '   ', SENT], want: 0 },
  { name: '한글 토큰이 없으면(깨짐) 2', in: [false, false, '70010', '70010', '', '[??????A] 1. ?? ???', SENT], want: 2 },
  { name: '보낸 진행사항에 한글이 없으면 내용이 있을 때 정상', in: [false, false, '70010', '70010', '', 'ABC 123', 'ABC 123'], want: 1 },
  { name: '보낸 진행사항이 비었으면 빈 칸도 정상', in: [false, false, '70010', '70010', '', '', ''], want: 1 },
  { name: '회사가 저장 실패를 알렸으면 예전 글에 같은 토큰이 있어도 -3', in: [false, true, '70001', '70001', '70001', SENT, SENT], want: -3 },
  { name: '글 번호가 숫자가 아니면 못 찾음', in: [false, false, 'abc', 'abc', '', SENT, SENT], want: -2 },
  //  수정 경로(기존 진행사항을 줌): 대조 토막은 새 글에만 있는 한글 토막(NcWeekNeedle).
  { name: '수정: 첫 토막(과제명)만 같고 저장이 안 돼 옛 글이 남았으면 불일치(2)', in: [false, false, '70001', '70001', '70001', '[가상과제A]\n1. 예전 진행', SENT, '[가상과제A]\n1. 예전 진행'], want: 2 },
  { name: '수정: 새 토막이 읽은 글에 있으면 정상', in: [false, false, '70001', '70001', '70001', SENT, SENT, '[가상과제A]\n1. 예전 진행'], want: 1 },
  { name: '수정: 같은 글을 다시 보내면 변경 없음으로 정상', in: [false, false, '70001', '70001', '70001', SENT, SENT, SENT], want: 1 },
  { name: '수정: 변경 없음이어도 회사 실패 알림이면 -3', in: [false, true, '70001', '70001', '70001', SENT, SENT, SENT], want: -3 },
];
//  NcWeekNeedle(새 글, 기존 글) 표.
const NEEDLES = [
  { name: '같은 글이면 없다', in: [SENT, SENT], want: '' },
  { name: '첫 토막만 같으면 그다음 새 토막', in: ['[가상과제A]\n1. 구현 마무리', '[가상과제A]\n1. 예전 진행'], want: '구현' },
  { name: '긴 묶음은 기존 글에 없는 4자 창', in: ['진행사항정리완료', '진행사항'], want: '행사항정' },
  { name: '새 글이 옛 글의 일부면 없다', in: ['구현 마무리', '[가상] 구현 마무리 회의'], want: '' },
  { name: '한글이 없으면 없다', in: ['ABC 123', ''], want: '' },
  { name: '기존 글이 비면 첫 토막', in: [SENT, ''], want: '가상과제' },
];
const ALERTS = [null, [], ['저장되었습니다.'], ['수정하는데 실패하였습니다'], ['안내', '등록 실패']];
const PROBE_RAW_STATIC = [null, 'null', '"not json"', JSON.stringify(JSON.stringify({ sd: SD, ed: ED, wd: '2026/10/02 17:50' }))];
const BASE_INPUT = {
  picks: PICKS.map(({ items, sdate, edate }) => ({ items, sdate, edate })),
  js: { postNo: POST_NO, id: USER_ID, ...NEW, resultwork: NEW_MEET, notendwork: NEW_TODO },
  modNos: ['39438', '039438', '', '0', '000', '12a', ' 1 ', '1234567890123456789', '123456789012345678', null],
  msgs: [0, 1, 2, 3],
  verify: VERIFY.map((c) => c.in),
  alerts: ALERTS,
  needles: NEEDLES.map((c) => c.in),
  probeRaw: PROBE_RAW_STATIC,
};
let _base = null;
const base = () => (_base ||= runProbe(BASE_INPUT));

// ══ B. jsdom 가짜 수정 화면 ═════════════════════════════════════════════
//  회사 수정 화면의 구조: 빈 <form name="form" enctype="multipart/form-data" method="post"></form> 이 표 안에 있고,
//  칸은 그 밖에 형제로 있다(폼에 묶이지 않는다). 새 글 화면과 칸 이름이 같고 숨은 wdate 가 더 있다. 기존 값이 미리 채워져 있다.
const MODIFY_FIXTURE = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>가짜 수정 화면</title></head><body>
<table><tr><td>
<form name="form" enctype="multipart/form-data" method="post"></form>
<input type="hidden" name="ndate" value="2026/10/02">
<input type="hidden" name="wdate" value="2026/10/02 17:50">
<input type="hidden" name="iscompletion" value="n">
<input type="hidden" name="seq_key" value="77">
<table>
<tr><td><div>기간</div></td><td><input type="text" name="sdate" value="${SD}" readonly> ~ <input type="text" name="edate" value="${ED}" readonly></td></tr>
<tr><td><div>제목</div></td><td><input type="text" name="subject" value="가상 주간보고 제목"> <input type="checkbox" name="html" value="Y"> HTML <input type="radio" name="opt" value="a" checked><input type="radio" name="opt" value="b"></td></tr>
<tr><td><div>진행사항</div></td><td><textarea name="endwork">[가상과제A] 예전 진행 내용</textarea></td></tr>
<tr><td><div>과제투입시간</div></td><td><textarea name="content">[가상과제A] : 8</textarea></td></tr>
<tr><td><div>미처리사항</div></td><td><textarea name="notendwork">가상&nbsp;&nbsp;미처리 메모</textarea></td></tr>
<tr><td><div>차주계획</div></td><td><textarea name="planwork">예전 차주 계획</textarea></td></tr>
<tr><td><div>문제점</div></td><td><textarea name="problem">가상 문제점 메모</textarea></td></tr>
<tr><td><div>회의내용</div></td><td><textarea name="resultwork">가상 회의 메모</textarea></td></tr>
</table>
<input type="button" name="btn_save" value="임시저장" onclick="Bmodify('n')"> <input type="submit" name="btn_go" value="제출">
<input type="file" name="upfile"> <input type="text" name="old_memo" value="꺼진 칸" disabled>
<a href="javascript:Bmodify('n')">임시저장</a> <a href="javascript:Bmodify('y')">제출</a>
</td></tr></table></body></html>`;
//  2026-10-08 검토 1: 파서가 칸을 빈 form 에 묶는 경우. 같은 칸을 form 안에 두고(묶임), form 밖에 칸 하나를 더 둔다(안 실려야 한다).
const MODIFY_FIXTURE_ASSOC = MODIFY_FIXTURE
  .replace('<form name="form" enctype="multipart/form-data" method="post"></form>', '<form name="form" enctype="multipart/form-data" method="post">')
  .replace("<a href=\"javascript:Bmodify('n')\">", "</form><input type=\"hidden\" name=\"outside_only\" value=\"z\"><a href=\"javascript:Bmodify('n')\">");
const NBSP_NOTE = '가상\u00a0\u00a0미처리 메모';
// 원래 Bmodify 를 흉내 낸 것(검사, 'y' 확인창, 이름이 form 인 폼에 action 지정 후 submit). 지어낸 view_no, id.
//   회사 화면은 document.form 으로 부르지만 jsdom 은 document 의 이름 접근을 모른다 → document.forms['form'](같은 요소).
const PAGE_SCRIPT = `function Bmodify(iscompletion){
  var sd=document.getElementsByName('sdate')[0], sj=document.getElementsByName('subject')[0];
  if(sd.value==''){alert('기간을 선택하세요.');return;}
  if(sj.value==''){alert('제목을 입력하세요.');return;}
  if(iscompletion=='y'){ if(!confirm('제출하시겠습니까?')) return; }
  var F=document.forms['form'];
  F.action='pjm_modify.jsp?go=write&table=report_tbl&view_no=101&id=tester+01';
  F.submit();
}`;
//  회사 보기 화면(pjm_view.jsp)의 구조: 빈 <form name="form"> 과 그 밖 형제 숨은 칸 여섯, 라벨 표, "현재 1 / 총 9 건" 줄과 go_view("2") 링크(목록 순번),
//  버튼 줄(수정 mo, 답장 re, 출력 pr, 제출 report). go_delete 함수만 남아 있고 삭제 단추는 없다. 이름, 번호, 내용은 전부 지어낸 것이다.
const viewFixture = (btns) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>가짜 보기 화면</title></head><body>
<table><tr><td>
<form name="form" method="post"></form>
<input type="hidden" name="word_code" value=""><input type="hidden" name="n_code" value=""><input type="hidden" name="s_code" value="">
<input type="hidden" name="c_code" value=""><input type="hidden" name="table_code" value="report_tbl"><input type="hidden" name="id" value="tester+01">
<div>현재 1 / 총 9 건 <a href='javascript:go_view("2")'>다음</a></div>
<table>
<tr><td><div>기간</div></td><td>${P}</td></tr>
<tr><td><div>제목</div></td><td>가상 주간보고 제목</td></tr>
<tr><td><div>작성일</div></td><td>2026/10/02 17:50</td></tr>
<tr><td><div>진행사항</div></td><td>[가상과제A] 진행</td></tr>
<tr><td><div>과제투입시간</div></td><td>[가상과제A] : 8</td></tr>
<tr><td><div>차주계획</div></td><td>가상 계획</td></tr>
</table>
${btns}
</td></tr></table>
<script>function go_modify(loc){document.form.action='pjm_modify.jsp?list=go&start=1&view_no='+loc;document.form.submit();}function go_delete(loc){}</script>
</body></html>`;
const LIST_FIXTURE = `<!DOCTYPE html><html><body><table><tr><td><form name="form" method="post"></form>
<input type="hidden" name="table_code" value="report_tbl"><input type="hidden" name="id" value="tester+01">
</td></tr></table></body></html>`;
const BLANK_FIXTURE = '<!DOCTYPE html><html><body><p>오류</p></body></html>';
const NAMES = ['ndate', 'wdate', 'iscompletion', 'sdate', 'edate', 'subject', 'html', 'endwork', 'content', 'notendwork', 'planwork', 'problem', 'resultwork'];
const KEEP = ['ndate', 'wdate', 'iscompletion', 'sdate', 'edate', 'subject', 'html', 'notendwork', 'problem', 'resultwork'];

const jsdomMod = await importOptional('jsdom');
function page(html = MODIFY_FIXTURE, script = PAGE_SCRIPT) {
  const dom = new jsdomMod.JSDOM(html, { runScripts: 'outside-only', url: 'https://intranet.example.invalid/pjm/pjm_modify.jsp' });
  const w = dom.window;
  const log = { sent: [], alerts: [], confirms: [], answer: true };
  w.alert = (m) => { log.alerts.push(String(m)); };
  w.confirm = (m) => { log.confirms.push(String(m)); return log.answer; };
  //  submit 은 가로챈다(네트워크로 나가지 않는다). 보낸 폼의 action, 방식, 칸 목록과 값을 그대로 남긴다.
  w.HTMLFormElement.prototype.submit = function () {
    log.sent.push({
      action: this.getAttribute('action'), method: String(this.getAttribute('method') || '').toLowerCase(),
      enctype: this.getAttribute('enctype'), charset: this.getAttribute('accept-charset'),
      fields: Array.from(this.elements).map((e) => [e.name, e.value]),
    });
  };
  if (script) w.eval(script);
  const val = (n) => { const e = w.document.getElementsByName(n)[0]; return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined; };
  const snap = () => Object.fromEntries(NAMES.map((n) => [n, val(n)]));
  return { w, log, run: (js) => w.eval(js), val, snap };
}
const fixtureValues = () => page().snap();
//  보낼 칸(문서 순서): iscompletion 은 인자로 바뀌고, 모르는 숨은 칸(seq_key)과 고른 라디오(opt=a)도 실린다.
//  빠지는 칸: 체크 안 된 html(체크하면 subject 다음), 고르지 않은 라디오, button, submit, file, disabled.
const expectedFields = (iscompletion, v, html = false) => [
  ['ndate', v.ndate], ['wdate', v.wdate], ['iscompletion', iscompletion], ['seq_key', '77'],
  ['sdate', v.sdate], ['edate', v.edate], ['subject', v.subject], ...(html ? [['html', 'Y']] : []), ['opt', 'a'],
  ['endwork', v.endwork], ['content', v.content], ['notendwork', v.notendwork], ['planwork', v.planwork], ['problem', v.problem], ['resultwork', v.resultwork]];
const EXPECTED_NAMES = 'ndate,wdate,iscompletion,seq_key,sdate,edate,subject,opt,endwork,content,notendwork,planwork,problem,resultwork';
const MODIFY_ACTION = 'pjm_modify.jsp?go=write&table=report_tbl&view_no=' + POST_NO + '&id=' + encodeURIComponent(USER_ID);

// ══ 등록 ════════════════════════════════════════════════════════════════
if (!dotnetOk) {
  skip('주간 고치기: C# 프로브(NetcusText.cs 컴파일) 시험 전부', 'dotnet 없음',
    '고르기 규칙, 성공 문구, 호스트가 만든 JS 의 jsdom 행동을 판정하지 못했다(JS 사본으로는 C# 동작의 증거가 되지 않는다)');
} else {
  // ── A. 고르기 규칙(C# 실행) ──
  PICKS.forEach((c, i) => {
    test(`주간 고치기 A${i + 1}: 고르기 규칙(C#) ${c.name}`, () => {
      assert.deepStrictEqual(base().picks[i], pickWant(c));
    });
  });

  test('주간 고치기 A10: 성공 문구(C# WeekSavedOkMsg)는 "주간보고 " 로 시작하는 임시저장 완료 문구이고, 같은 기간 글이 2개 이상이면 중복 안내를 붙인다', () => {
    const [zero, one, two, three] = base().okMsgs;
    for (const m of [zero, one, two, three]) {
      assert.ok(/^주간보고 /.test(m), `성공 문구가 "주간보고 " 로 시작하지 않는다(웹이 주간 회신을 가르는 머리): ${m}`);
      assert.ok(!/[—–「」]| · /.test(m), `새 문구에 엠 대시, en 대시, 낫표, 가운데 점 구분자가 있다: ${m}`);
    }
    assert.strictEqual(zero, '주간보고 임시저장을 마쳤습니다. 제출은 인트라넷에서 하세요.', '새 글 성공 문구가 기획 원문과 다르다');
    assert.strictEqual(one, zero, '하나뿐인데 중복 안내를 붙였다');
    assert.ok(two.startsWith(zero + ' ') && /같은 기간 글이 2개 있어 가장 최근 글을 열었습니다\. 나머지는 회사 화면에서 지워 주세요\.$/.test(two), `2개 안내가 다르다: ${two}`);
    assert.ok(/같은 기간 글이 3개 있어/.test(three), `3개 안내가 다르다: ${three}`);
  });

  test('주간 고치기 A17: 되읽기 판정(C# NcWeekVerify)은 일간 되읽기와 같은 번호를 쓴다(로그인, 못 찾음, 빔, 정상, 한글 불일치, 회사 실패 알림)', () => {
    const got = base().verify;
    VERIFY.forEach((c, i) => assert.strictEqual(got[i], c.want, `${c.name}: 기대 ${c.want}, 실제 ${got[i]}`));
  });

  test('주간 고치기 A22: 수정 경로 대조 토막(C# NcWeekNeedle)은 새 진행사항에만 있는 한글 토막이고, 없으면 빈 문자열이다', () => {
    const got = base().needles;
    NEEDLES.forEach((c, i) => assert.strictEqual(got[i], c.want, `${c.name}: 기대 ${JSON.stringify(c.want)}, 실제 ${JSON.stringify(got[i])}`));
  });

  test('주간 고치기 A23(변이): 대조 토막을 기존 글과 상관없이 첫 토막으로 고르면 "첫 토막만 같음" 판정이 정상(1)으로 새어 A17 이 잡는다', () => {
    const mut = mutate(txt, 'if (old.IndexOf(c, StringComparison.Ordinal) < 0) return c;', 'return c;');
    const out = runProbe(BASE_INPUT, 'mut-needle', mut);
    const k = VERIFY.findIndex((c) => /첫 토막\(과제명\)만 같고/.test(c.name));
    assert.strictEqual(out.verify[k], 1, '변이가 효과를 못 냈다');
    assert.notStrictEqual(out.verify[k], VERIFY[k].want, 'A17 이 이 변이를 못 잡는다');
  });

  test('주간 고치기 A18: 되읽기 실패 문구(C# WeekVerifyMsg)와 임시저장 실패 문구는 "주간보고 " 로 시작하지 않고 금지 기호가 없으며 경우마다 다르다', () => {
    const v = base().verifyMsgs, all = [...Object.values(v), base().saveFailMsg];
    for (const m of all) {
      assert.ok(m && !/^주간보고 /.test(m), `실패 문구가 "주간보고 " 로 시작한다(성공 회신으로 오인된다): ${m}`);
      assert.ok(!/[—–「」]| · /.test(m), `새 문구에 금지 기호가 있다: ${m}`);
    }
    assert.ok(/세션이 만료/.test(v['-1']) && /한글이 깨졌을 수/.test(v['2']) && /저장 실패를 알렸습니다/.test(v['-3']), '경우별 문구가 다르지 않다');
    assert.strictEqual(v['-2'], v['0'], '못 찾음과 빔은 같은 문구다');
    assert.strictEqual(base().saveFailMsg, '임시저장을 누르지 못했습니다. 페이지 구조가 바뀌었을 수 있습니다.');
  });

  test('주간 고치기 A19: 저장 알림 판정(C# NcSaveAlertFailed)은 "실패" 가 든 알림이 있을 때만 참이다', () => {
    assert.deepStrictEqual(base().alertFail, [false, false, false, true, true]);
  });

  test('주간 고치기 A20: 임시저장 JS(C# WeekTempSaveJs)는 n 만 부르고 제출(y)은 부르지 않는다', () => {
    const { saveWriteJs: w, saveModifyJs: m } = base();
    assert.ok(w.includes("window.Bwrite('n')") && !w.includes('Bmodify'), `새 글 임시저장이 Bwrite('n') 이 아니다: ${w}`);
    assert.ok(m.includes("window.Bmodify('n')") && !m.includes('Bwrite'), `수정 임시저장이 Bmodify('n') 이 아니다: ${m}`);
    for (const js of [w, m]) assert.ok(!/'y'|"y"/.test(js), `임시저장 JS 가 제출(y)을 부른다: ${js}`);
  });

  test('주간 고치기 A21(변이): NetcusText.cs 사본에서 되읽기의 한글 대조나 글 번호 맞추기를 빼면 A17 판정이 달라진다', () => {
    const noNeedle = mutate(txt, 'return n.Length == 0 ? 1 : (v.IndexOf(n, StringComparison.Ordinal) >= 0 ? 1 : 2);', 'return 1;');
    const o1 = runProbe(BASE_INPUT, 'mut-verify-needle', noNeedle);
    const k2 = VERIFY.findIndex((c) => c.want === 2);
    assert.notStrictEqual(o1.verify[k2], 2, '한글 대조를 뺀 변이를 A17 이 못 잡는다');
    const noNo = mutate(txt, 'if (e.Length > 0 && e != p) return -2;', '');
    const o2 = runProbe(BASE_INPUT, 'mut-verify-no', noNo);
    const kOther = VERIFY.findIndex((c) => /다른 글/.test(c.name));
    assert.notStrictEqual(o2.verify[kOther], -2, '고친 글 번호 맞추기를 뺀 변이를 A17 이 못 잡는다');
    const noSite = mutate(txt, 'if (siteFail) return -3;', '');
    const o3 = runProbe(BASE_INPUT, 'mut-verify-site', noSite);
    assert.strictEqual(o3.verify[VERIFY.findIndex((c) => c.want === -3)], 1, '회사 실패 알림을 뺀 변이가 효과를 못 냈다(같은 토큰이면 정상으로 보인다)');
  });

  test('주간 고치기 A11: 확인 실패 문구(C#)는 설계 문구 그대로다', () => {
    assert.strictEqual(base().failMsg, '기존 주간보고를 확인하지 못했습니다. 다시 시도하세요.');
  });

  test('주간 고치기 A15: 글 번호 정리(C# NcModifyNo)는 1 ~ 18자리 양수 숫자만 앞 0 을 떼어 돌려주고 나머지는 빈 문자열이다', () => {
    assert.deepStrictEqual(base().modNos, ['39438', '39438', '', '', '', '', '', '', '123456789012345678', '']);
  });

  test('주간 고치기 A16: 새 실패 문구(C#)는 원문 그대로이고 "주간보고 " 로 시작하지 않으며 금지 기호가 없다', () => {
    const { viewMismatchMsg: a, modifyBlankMsg: b } = base();
    assert.strictEqual(a, '고를 기존 글이 목록에서 바뀌어 채우지 않았습니다. 다시 시도하세요.');
    assert.strictEqual(b, '기존 글의 수정 화면이 비어 있어 채우지 않았습니다. 회사 화면에서 글을 확인한 뒤 다시 시도하세요.');
    for (const m of [a, b]) {
      assert.ok(!/^주간보고 /.test(m), `실패 문구가 "주간보고 " 로 시작한다(성공 회신으로 오인된다): ${m}`);
      assert.ok(!/[—–「」]| · /.test(m), `새 문구에 금지 기호가 있다: ${m}`);
    }
  });

  test('주간 고치기 A12: 수정 화면 확인 해석(C#)은 칸이 없거나 못 읽으면 false, 읽으면 sd, ed, wd', () => {
    const p = base().parsed;
    assert.deepStrictEqual(p.slice(0, 3).map((x) => x.ok), [false, false, false]);
    assert.deepStrictEqual(p[3], { ok: true, sd: SD, ed: ED, wd: '2026/10/02 17:50' });
  });

  test('주간 고치기 A13(변이): NetcusText.cs 사본에서 고르기를 "가장 큰 순번" 이나 "가장 작은 번호" 로, 기간 비교를 시작만으로 바꾸면 A 판정이 달라진다', () => {
    //  A 묶음이 정말 C# 출력으로 판정한다는 증거. 사본을 컴파일해 같은 입력을 넣고, 기대값과 어긋나는지 본다.
    let mut = mutate(txt, 'if (n > best) { best = n;', 'if (best == 0 || n < best) { best = n;');
    mut = mutate(mut, '|| a != ds || b != de) continue;', '|| a != ds) continue;');
    const out = runProbe(BASE_INPUT, 'mut', mut);
    //  가장 큰 순번(2026-11-05 결함: 순번을 글 번호처럼 비교하면 같은 기간 글 중 가장 오래된 글을 고른다).
    const seqMut = runProbe(BASE_INPUT, 'mut-seq', mutate(txt, 'if (n > best) { best = n;', 'if (s > best) { best = s;'));
    assert.notDeepStrictEqual(seqMut.picks[PICKS.findIndex((c) => /가장 큰 글/.test(c.name))], pickWant(PICKS.find((c) => /가장 큰 글/.test(c.name))), '가장 큰 순번을 고르는 변이를 A 가 못 잡는다');
    const i4 = PICKS.findIndex((c) => /가장 큰 글/.test(c.name)), i2 = PICKS.findIndex((c) => /시작만 같다/.test(c.name));
    assert.notDeepStrictEqual(out.picks[i4], pickWant(PICKS[i4]), '가장 작은 번호를 고르는 변이를 A 가 못 잡는다');
    assert.notDeepStrictEqual(out.picks[i2], pickWant(PICKS[i2]), '시작만 비교하는 변이를 A 가 못 잡는다');
    assert.deepStrictEqual(base().picks[i4], pickWant(PICKS[i4]), '원본 C# 의 판정이 흔들렸다');
  });

  test('주간 고치기 A14(변이): NetcusText.cs 사본에서 글 번호 검사를 빼면 남의 글(글 번호 없음)을 고른다', () => {
    const mut = mutate(txt, 'if (no.Length == 0) { locked++; continue; }', 'if (no.Length == 0) { locked++; no = "99999999"; }');
    const out = runProbe(BASE_INPUT, 'mut-mod', mut);
    const k = PICKS.findIndex((c) => /글 번호가 없는 글은 기간이 같아도/.test(c.name));
    assert.notDeepStrictEqual(out.picks[k], pickWant(PICKS[k]), '글 번호 검사를 뺀 변이를 A 가 못 잡는다');
    assert.strictEqual(out.picks[k].seq, '900', '변이 사본은 글 번호 없는 900 을 골라야 한다(변이가 효과를 못 냈다)');
  });

  // ── B. jsdom 행동(C# 이 만든 JS 를 그대로 실행) ──
  if (!jsdomMod) {
    skip('주간 고치기 B: 가짜 수정 화면 jsdom 행동 시험 전부', SKIP_NO_JSDOM, '호스트가 만든 채우기와 Bmodify 대체 JS 를 실행해 보지 못했다');
  } else {
    test('주간 고치기 B0: 가짜 화면이 회사 구조와 같다(빈 form 에 칸이 묶이지 않아 원래 Bmodify 는 빈 폼을 보낸다)', () => {
      const P0 = page();
      assert.strictEqual(P0.w.document.forms.form.elements.length, 0, '가짜 화면의 form 에 칸이 묶여 있다. 회사 화면(빈 form, 형제 칸)과 다르다');
      P0.run("Bmodify('n')");
      assert.strictEqual(P0.log.sent.length, 1);
      assert.deepStrictEqual(P0.log.sent[0].fields, [], '원래 Bmodify 가 칸을 실어 보냈다. 안전판이 왜 필요한지 보여 주는 전제가 무너졌다');
    });

    test('주간 고치기 B1: 채우기 JS 는 진행사항, 과제투입시간, 차주계획 셋만 바꾸고 나머지(wdate 포함)는 그대로 둔다', () => {
      const P1 = page();
      const before = P1.snap();
      assert.strictEqual(P1.run(base().fill), 1, '채우기 JS 가 1 을 돌려주지 않았다');
      const after = P1.snap();
      for (const n of KEEP) assert.deepStrictEqual(after[n], before[n], `${n} 이(가) 바뀌었다`);
      assert.strictEqual(after.endwork, NEW.endwork);
      assert.strictEqual(after.content, NEW.content);
      assert.strictEqual(after.planwork, NEW.planwork);
    });

    test('주간 고치기 B1b: 회의내용이 실린 채우기 JS 는 진행사항, 과제투입시간, 차주계획, 회의내용 넷만 바꾸고 미처리사항, 문제점은 그대로 둔다(결정 13)', () => {
      const P1 = page();
      const before = P1.snap();
      assert.strictEqual(P1.run(base().fill4), 1, '네 칸 채우기 JS 가 1 을 돌려주지 않았다');
      const after = P1.snap();
      for (const n of KEEP.filter((k) => k !== 'resultwork')) assert.deepStrictEqual(after[n], before[n], `${n} 이(가) 바뀌었다`);
      assert.deepStrictEqual([after.endwork, after.content, after.planwork, after.resultwork], [NEW.endwork, NEW.content, NEW.planwork, NEW_MEET]);
      //  회의내용 칸이 없는 화면이면 아무것도 쓰지 않는다(넷이 다 있을 때만)
      const P2 = page(MODIFY_FIXTURE.replace('<textarea name="resultwork">가상 회의 메모</textarea>', ''));
      const b2 = P2.snap();
      assert.strictEqual(P2.run(base().fill4), 0);
      assert.deepStrictEqual(P2.snap(), b2);
      //  회의내용이 없는 요청(옛 전송)의 채우기는 회의내용 칸을 읽지도 쓰지도 않는다
      assert.ok(!base().fill.includes('resultwork'), '세 칸 채우기가 회의내용 칸을 건드린다');
    });

    test('주간 고치기 B1c: 미처리사항이 실린 채우기 JS(과제별 입력, 구조 24)는 미처리사항 칸도 바꾸고 문제점, 기간, 제목은 그대로 둔다. 칸이 없으면 아무것도 쓰지 않는다', () => {
      const P1 = page();
      const before = P1.snap();
      assert.strictEqual(P1.run(base().fill5), 1, '다섯 칸 채우기 JS 가 1 을 돌려주지 않았다');
      const after = P1.snap();
      for (const n of KEEP.filter((k) => k !== 'resultwork' && k !== 'notendwork')) assert.deepStrictEqual(after[n], before[n], `${n} 이(가) 바뀌었다`);
      assert.deepStrictEqual([after.endwork, after.content, after.planwork, after.resultwork, after.notendwork], [NEW.endwork, NEW.content, NEW.planwork, NEW_MEET, NEW_TODO]);
      const PN = page();
      const bn = PN.snap();
      assert.strictEqual(PN.run(base().fillN), 1);
      const an = PN.snap();
      assert.deepStrictEqual([an.notendwork, an.resultwork], [NEW_TODO, bn.resultwork], '회의내용 없이 미처리사항만 실린 채우기가 회의내용을 건드리거나 미처리사항을 채우지 않는다');
      const P2 = page(MODIFY_FIXTURE.replace('<textarea name="notendwork">가상&nbsp;&nbsp;미처리 메모</textarea>', ''));
      const b2 = P2.snap();
      assert.strictEqual(P2.run(base().fill5), 0);
      assert.deepStrictEqual(P2.snap(), b2, '미처리사항 칸이 없는 화면인데 다른 칸을 썼다');
      assert.ok(!base().fill4.includes('notendwork'), '미처리사항이 없는 요청의 채우기가 미처리사항 칸을 건드린다');
    });

    test('주간 고치기 B2: 세 칸 중 하나라도 없으면 아무것도 쓰지 않고 0 을 돌려준다', () => {
      const P2 = page(MODIFY_FIXTURE.replace('<textarea name="planwork">예전 차주 계획</textarea>', ''));
      const before = P2.snap();
      assert.strictEqual(P2.run(base().fill), 0);
      assert.deepStrictEqual(P2.snap(), before);
    });

    test("주간 고치기 B3: 대체 Bmodify('n') 은 확인창 없이 정확한 action 과 칸 목록, 값으로 euc-kr multipart 폼을 보낸다", () => {
      const P3 = page();
      const sig = P3.run(base().override);
      assert.strictEqual(sig, 'ok sig=1 form=0 names=' + EXPECTED_NAMES, '안전판 진단(원래 Bmodify 표지, 폼 묶임, 칸 이름)이 다르다');
      P3.run(base().fill);
      const v = P3.snap();
      P3.run("Bmodify('n')");
      assert.deepStrictEqual(P3.log.confirms, [], "임시저장('n')인데 확인창을 띄웠다");
      assert.deepStrictEqual(P3.log.alerts, []);
      assert.strictEqual(P3.log.sent.length, 1, '폼을 한 번 보내지 않았다');
      const s = P3.log.sent[0];
      assert.strictEqual(s.action, MODIFY_ACTION);
      assert.strictEqual(s.method, 'post');
      assert.strictEqual(s.enctype, 'multipart/form-data');
      assert.strictEqual(s.charset, 'euc-kr');
      assert.deepStrictEqual(s.fields, expectedFields('n', v), '보낸 칸 목록이나 값이 수정 화면 칸과 다르다');
      //  끝에서 끝까지: 세 칸은 새 값, 나머지는 화면에 원래 있던 값 그대로 나간다.
      const sent = Object.fromEntries(s.fields);
      const orig = fixtureValues();
      for (const n of ['ndate', 'wdate', 'sdate', 'edate', 'subject', 'notendwork', 'problem', 'resultwork']) assert.strictEqual(sent[n], orig[n], `${n} 이(가) 원래 값으로 나가지 않았다`);
      assert.strictEqual(sent.endwork, NEW.endwork);
      assert.strictEqual(sent.planwork, NEW.planwork);
      assert.strictEqual(sent.seq_key, '77', '모르는 숨은 칸을 싣지 않았다');
      assert.strictEqual(sent.notendwork, NBSP_NOTE, '&nbsp; 가 풀린 U+00A0 이 그대로 나가지 않았다');
      for (const n of ['btn_save', 'btn_go', 'upfile', 'old_memo', 'outside_only']) assert.ok(!(n in sent), `실으면 안 되는 칸 ${n} 을 실었다`);
    });

    test("주간 고치기 B3b: 칸이 form 에 묶인 화면이면 form.elements 에서 모아 같은 칸을 보낸다(form 밖 칸은 싣지 않는다)", () => {
      const PA = page(MODIFY_FIXTURE_ASSOC);
      assert.ok(PA.w.document.forms.form.elements.length > 10, '묶인 변형 화면에서 칸이 form 에 묶이지 않았다(시험 전제)');
      assert.strictEqual(PA.run(base().override), 'ok sig=1 form=1 names=' + EXPECTED_NAMES, 'form.elements 로 모았다는 진단(form=1)이 아니다');
      PA.run(base().fill);
      const v = PA.snap();
      PA.run("Bmodify('n')");
      assert.strictEqual(PA.log.sent.length, 1);
      assert.strictEqual(PA.log.sent[0].action, MODIFY_ACTION);
      assert.deepStrictEqual(PA.log.sent[0].fields, expectedFields('n', v), '묶인 화면에서 보낸 칸 목록이나 값이 다르다');
      const sent = Object.fromEntries(PA.log.sent[0].fields);
      assert.ok(!('outside_only' in sent), 'form.elements 로 모으는데 form 밖 칸을 실었다');
      assert.strictEqual(sent.notendwork, NBSP_NOTE);
    });

    test("주간 고치기 B3c: 두 번 눌러도 앞서 만든 우리 폼의 칸을 다시 모으지 않는다(iscompletion 은 하나)", () => {
      const PR = page();
      PR.run(base().override);
      PR.run("Bmodify('n')");
      PR.run("Bmodify('n')");
      assert.strictEqual(PR.log.sent.length, 2);
      assert.deepStrictEqual(PR.log.sent[1].fields, PR.log.sent[0].fields, '두 번째 전송에 앞 폼의 칸이 섞였다');
      assert.strictEqual(PR.log.sent[1].fields.filter((f) => f[0] === 'iscompletion').length, 1);
    });

    test("주간 고치기 B4: HTML 체크가 켜져 있으면 html 칸을 덧붙이고, 꺼져 있으면 싣지 않는다", () => {
      const P4 = page();
      P4.run(base().override);
      P4.w.document.getElementsByName('html')[0].checked = true;
      P4.run("Bmodify('n')");
      assert.deepStrictEqual(P4.log.sent[0].fields, expectedFields('n', P4.snap(), true), '체크한 html 이 제자리(subject 다음)에 실리지 않았다');
    });

    test("주간 고치기 B5: 대체 Bmodify('y') 는 '제출하시겠습니까?' 확인창을 거친다(취소면 보내지 않는다)", () => {
      const P5 = page();
      P5.run(base().override);
      P5.log.answer = false;
      P5.run("Bmodify('y')");
      assert.deepStrictEqual(P5.log.confirms, ['제출하시겠습니까?']);
      assert.strictEqual(P5.log.sent.length, 0, '확인창에서 취소했는데 보냈다');
      P5.log.answer = true;
      P5.run("Bmodify('y')");
      assert.strictEqual(P5.log.sent.length, 1);
      assert.deepStrictEqual(P5.log.sent[0].fields.filter((f) => f[0] === 'iscompletion'), [['iscompletion', 'y']]);
      assert.strictEqual(P5.log.sent[0].action, MODIFY_ACTION);
    });

    test('주간 고치기 B6: 대체 Bmodify 는 기간, 제목이 비면 원본처럼 알리고 멈춘다', () => {
      const P6 = page();
      P6.run(base().override);
      P6.w.document.getElementsByName('sdate')[0].value = '';
      P6.run("Bmodify('n')");
      assert.deepStrictEqual(P6.log.alerts, ['기간을 선택하세요.']);
      P6.w.document.getElementsByName('sdate')[0].value = SD;
      P6.w.document.getElementsByName('subject')[0].value = '';
      P6.run("Bmodify('y')");
      assert.deepStrictEqual(P6.log.alerts, ['기간을 선택하세요.', '제목을 입력하세요.']);
      assert.deepStrictEqual(P6.log.confirms, [], '검사에서 멈춰야 하는데 확인창까지 갔다');
      assert.strictEqual(P6.log.sent.length, 0);
    });

    test('주간 고치기 B7: 원래 Bmodify 에 수정 저장 표지가 없으면 sig=0 으로 알린다(구조 변화 감지)', () => {
      assert.ok(page(MODIFY_FIXTURE, '').run(base().override).startsWith('ok sig=0 form=0 names='));
      assert.ok(page(MODIFY_FIXTURE, "function Bmodify(x){document.forms['form'].submit();}").run(base().override).startsWith('ok sig=0 '));
    });

    test('주간 고치기 B8: GoModifyJs 는 pjm_modify.jsp?list=go&start=1&view_no=<글 번호> 로 숨은 칸을 실어 POST 하고, 대체 Bmodify 도 같은 글 번호를 쓴다', () => {
      //  글 번호는 보기 화면 수정 단추의 번호(70001)다. 목록 순번(1)이 아니다.
      const PB = page();
      PB.run(base().override);
      PB.run("Bmodify('n')");
      assert.strictEqual(PB.log.sent[0].action, 'pjm_modify.jsp?go=write&table=report_tbl&view_no=70001&id=' + encodeURIComponent(USER_ID), '대체 Bmodify 가 글 번호를 쓰지 않는다');
      const P8 = page(LIST_FIXTURE, '');
      assert.strictEqual(P8.run(base().goModify), 'ok');
      assert.strictEqual(P8.log.sent.length, 1);
      const s = P8.log.sent[0];
      assert.strictEqual(s.action, 'pjm_modify.jsp?list=go&start=1&view_no=70001');
      assert.strictEqual(s.method, 'post');
      assert.deepStrictEqual(s.fields, [['word_code', ''], ['n_code', ''], ['s_code', ''], ['c_code', ''], ['table_code', 'report_tbl'], ['id', USER_ID]]);
    });

    test('주간 고치기 B9: 수정 화면 확인 JS 는 수정 화면에서만 {sd, ed, wd} 를 돌려주고, 그 값을 C# 이 그대로 읽는다', () => {
      const got = page().run(base().probeJs);
      assert.strictEqual(typeof got, 'string', '수정 화면인데 확인 JS 가 null 을 돌려줬다');
      assert.deepStrictEqual(JSON.parse(got), { sd: SD, ed: ED, wd: '2026/10/02 17:50' });
      //  새 글 화면(wdate 없음)과 다른 화면에서는 null 이다.
      assert.strictEqual(page(MODIFY_FIXTURE.replace('<input type="hidden" name="wdate" value="2026/10/02 17:50">', ''), '').run(base().probeJs), null);
      assert.strictEqual(page(BLANK_FIXTURE, '').run(base().probeJs), null);
      //  2026-10-08 검토 4: 일곱 칸은 각각 정확히 하나여야 한다(같은 이름이 둘이면 어느 칸을 채울지 모른다).
      assert.strictEqual(page(MODIFY_FIXTURE.replace('<input type="hidden" name="seq_key" value="77">', '<input type="hidden" name="subject" value="둘째 제목">'), '').run(base().probeJs), null, '제목 칸이 둘인데 수정 화면으로 봤다');
      //  ExecuteScriptAsync 는 결과를 JSON 으로 한 번 더 감싸 돌려준다. 그 모양 그대로 C# 해석기에 넣는다.
      const out = runProbe({ ...BASE_INPUT, picks: [], probeRaw: [JSON.stringify(got), JSON.stringify(null)] });
      assert.deepStrictEqual(out.parsed, [{ ok: true, sd: SD, ed: ED, wd: '2026/10/02 17:50' }, { ok: false, sd: '', ed: '', wd: '' }]);
    });

    test('주간 고치기 B10: 목록 표지 JS 는 목록(빈 목록 포함)에서 true, 엉뚱한 화면에서 false 다', () => {
      assert.strictEqual(page(LIST_FIXTURE, '').run(base().listMarkJs), true);
      assert.strictEqual(page(BLANK_FIXTURE, 'function go_view(n){}').run(base().listMarkJs), true);
      assert.strictEqual(page(BLANK_FIXTURE, '').run(base().listMarkJs), false);
    });

    test('주간 고치기 B11: 보기 화면 추출의 글 번호(modNo)는 수정 단추(go_modify)에서만 뽑고, 못 뽑거나 번호가 둘이면 빈 문자열이다', () => {
      const cell = (html) => JSON.parse(page(html, '').run(base().cellJs));
      const mo = (n) => `<input type="button" name="mo" value="수정" onclick="javascript:go_modify('${n}')">`;
      const others = `<input type="button" name="re" value="답장" onclick="javascript:go_javascript:go_reply('70001','70000','0','0')"> <input type="button" name="pr" value="출력" onclick="javascript:go_print('70001')">`;
      const report = '<input type="button" name="report" value="제출" onclick="javascript:go_end(\'70001\')">';
      //  기본 화면: 수정, 답장, 출력, 제출 단추. 답장, 출력, 제출 번호는 글 번호 후보가 아니다(수정 단추만 본다).
      const full = cell(viewFixture(mo('70001') + ' ' + others + ' ' + report));
      assert.strictEqual(full.modNo, POST_NO);
      assert.strictEqual(full.mod, undefined, '옛 표지(mod)가 남아 있다');
      //  제출된 글이면 제출 단추가 없을 수 있다. 수정 단추(mo)가 내 글 표지다.
      assert.strictEqual(cell(viewFixture(mo('70001') + ' ' + others)).modNo, POST_NO, '제출 단추가 없다고 글 번호를 못 뽑는다');
      //  수정 단추가 없는 글(남의 글)은 번호가 없다.
      assert.strictEqual(cell(viewFixture(others)).modNo, '', '수정 단추가 없는 글(남의 글)에서 번호를 뽑았다');
      //  링크형 go_modify.
      assert.strictEqual(cell(viewFixture('<a href="javascript:go_modify(70001)">수정</a>')).modNo, POST_NO);
      assert.strictEqual(cell(viewFixture('<a href="#" onclick="go_modify(\'70001\');return false;">수정</a>')).modNo, POST_NO);
      //  onclick 이 없는 mo 단추는 번호를 못 뽑는다.
      assert.strictEqual(cell(viewFixture('<input type="hidden" name="mo" value="1">')).modNo, '');
      assert.strictEqual(cell(viewFixture('<input type="button" name="mo" value="수정">')).modNo, '');
      //  같은 번호가 여러 곳(단추와 링크)이면 그 번호, 서로 다른 번호가 둘 이상이면 어느 글인지 알 수 없어 빈 문자열.
      assert.strictEqual(cell(viewFixture(mo('70001') + ' <a href="javascript:go_modify(70001)">수정</a>')).modNo, POST_NO);
      assert.strictEqual(cell(viewFixture(mo('70001') + ' <a href="javascript:go_modify(70002)">수정</a>')).modNo, '', '서로 다른 번호가 둘인데 하나를 골랐다');
      assert.strictEqual(cell(viewFixture(mo('70001') + ' ' + mo('70002'))).modNo, '');
      //  목록 순번(go_view)과 이전, 다음 링크의 번호는 글 번호가 아니다.
      assert.strictEqual(cell(viewFixture('<input type="button" value="목록" onclick="go_list(1)">')).modNo, '');
      //  C# 이 이 값을 그대로 NcModifyNo 로 정리한다(앞 0, 글자는 거른다).
      assert.strictEqual(cell(viewFixture(mo('039438'))).modNo, '039438');
    });

    test('주간 고치기 B12: 채우기 전 원래 길이 JS 는 다섯 칸(회의내용 결정 13, 미처리사항 구조 24 포함)의 글자 수(숫자)만 돌려준다(내용은 싣지 않는다)', () => {
      const PL = page();
      const raw = PL.run(base().origLenJs);
      const o = JSON.parse(raw);
      assert.deepStrictEqual(Object.keys(o).sort(), ['content', 'endwork', 'notendwork', 'planwork', 'resultwork']);
      assert.deepStrictEqual(o, { endwork: PL.val('endwork').length, content: PL.val('content').length, planwork: PL.val('planwork').length, resultwork: PL.val('resultwork').length, notendwork: PL.val('notendwork').length });
      assert.ok(!raw.includes('예전') && !raw.includes('가상 회의') && !raw.includes('미처리 메모'), '원래 내용이 반환값에 섞였다');
      assert.deepStrictEqual(JSON.parse(page(BLANK_FIXTURE, '').run(base().origLenJs)), { endwork: -1, content: -1, planwork: -1, resultwork: -1, notendwork: -1 });
    });

    test('주간 고치기 B16: 기존 진행사항 읽기 JS 는 채우기 전 endwork 값을 그대로 돌려주고(칸이 없으면 null), 호스트는 수정 경로에서 채우기 전에 읽는다', () => {
      const PO = page();
      assert.strictEqual(PO.run(base().oldEwJs), '[가상과제A] 예전 진행 내용');
      assert.strictEqual(page(BLANK_FIXTURE, '').run(base().oldEwJs), null);
      const om = openModify(svc);
      const rd = om.indexOf('ExecuteScriptAsync(WeekModifyOldEndworkJs)'), fill = om.indexOf('WeekModifyFillJs(');
      assert.ok(rd > 0 && rd < fill, '수정 경로가 채우기 전에 기존 진행사항을 읽지 않는다');
    });

    test("주간 고치기 B13: 수정 화면 임시저장 JS 는 끼운 Bmodify 를 'n' 으로 불러 확인창 없이 보내고 SUBMITTED 를 돌려준다(제출 y 아님)", () => {
      const PS = page();
      PS.run(base().override);
      PS.run(base().fill4);
      assert.strictEqual(PS.run(base().saveModifyJs), 'SUBMITTED');
      assert.deepStrictEqual(PS.log.confirms, [], '임시저장인데 제출 확인창을 띄웠다');
      assert.strictEqual(PS.log.sent.length, 1, '폼을 한 번 보내지 않았다');
      assert.strictEqual(PS.log.sent[0].action, MODIFY_ACTION);
      assert.deepStrictEqual(PS.log.sent[0].fields.filter((f) => f[0] === 'iscompletion'), [['iscompletion', 'n']], "iscompletion 이 'n'(임시저장)이 아니다");
      assert.strictEqual(Object.fromEntries(PS.log.sent[0].fields).resultwork, NEW_MEET, '회의내용이 채운 값으로 나가지 않았다');
    });

    test('주간 고치기 B14: 임시저장 JS 는 함수가 없으면 NOFN, 검사에서 멈춰 폼을 만들지 않으면 NOFORM 이다(그때 호스트는 창을 닫고 멈춘다)', () => {
      assert.strictEqual(page(MODIFY_FIXTURE, '').run(base().saveModifyJs), 'NOFN');
      const PN = page();
      PN.run(base().override);
      PN.w.document.getElementsByName('subject')[0].value = '';
      assert.strictEqual(PN.run(base().saveModifyJs), 'NOFORM');
      assert.deepStrictEqual(PN.log.alerts, ['제목을 입력하세요.']);
      assert.strictEqual(PN.log.sent.length, 0);
      //  원래 Bmodify(안전판을 안 끼움)는 표지 폼을 만들지 않는다: 빈 폼을 보냈어도 SUBMITTED 로 읽지 않는다.
      const PO = page();
      assert.strictEqual(PO.run(base().saveModifyJs), 'NOFORM');
    });

    test("주간 고치기 B15: 새 글 임시저장 JS 는 Bwrite('n') 을 부른다(호스트의 Bwrite 대체가 다는 data-tc-week 표지로 보냄을 안다)", () => {
      const PW = page(LIST_FIXTURE, "window.Bwrite=function(x){window.__called=x;var f=document.createElement('form');f.setAttribute('data-tc-week','1');document.body.appendChild(f);};");
      assert.strictEqual(PW.run(base().saveWriteJs), 'SUBMITTED');
      assert.strictEqual(PW.w.__called, 'n');
      assert.strictEqual(page(LIST_FIXTURE, '').run(base().saveWriteJs), 'NOFN');
      //  호스트의 새 글 Bwrite 대체(NetcusService.cs 안 글)가 그 표지를 단다.
      const wf = weekFill(svc);
      assert.ok(/window\.Bwrite=function\(iscompletion\)\{[^]*?f\.setAttribute\('data-tc-week','1'\);/.test(wf), '새 글 Bwrite 대체가 data-tc-week 표지를 달지 않는다(임시저장이 늘 NOFORM 이 된다)');
    });
  }
}

// ══ C. 정적 계약(NetcusService.cs, NetcusText.cs) ═══════════════════════
const checks = {
  //  C1. 같은 기간 글 찾기는 목록을 연 뒤, 새 글 경로보다 먼저 돈다. 실패(예외 포함)면 창을 닫고 확인 실패 문구로 멈춘다.
  lookupFailStops(cs) {
    const w = writePath(cs);
    const listNav = w.indexOf('NetcusStatus("weekfill", "listing");');
    const call = w.indexOf('same = await NcFindSameWeek(cw, id, req.Sdate, req.Edate);');
    const failIf = w.indexOf('if (!same.Ok)');
    const modIf = w.indexOf('if (same.ViewNo.Length > 0) { await OpenModify(cw, same); return; }');
    const writeDetach = w.indexOf('var wnav = NavOnce(cw, 15000);');
    const writeLoad = w.indexOf('await cw.ExecuteScriptAsync(goWrite);');
    assert.ok(listNav > 0 && call > listNav, '같은 기간 글 찾기가 목록을 연 뒤에 돌지 않는다');
    assert.ok(writeDetach > call && writeLoad > writeDetach, '새 글 경로가 찾기보다 앞에 있다. 확인 없이 새 글이 열린다');
    assert.ok(failIf > call && failIf < writeDetach, '찾기 결과의 실패 검사가 찾기와 새 글 경로 사이에 없다');
    assert.ok(modIf > failIf && modIf < writeDetach, '수정 경로 분기가 실패 검사 뒤, 새 글 경로 앞에 있지 않다(확인 실패인데 무언가를 연다)');
    const fb = braceSlice(w, failIf);
    assert.ok(fb.includes('NetcusResult(false, WeekLookupFailMsg);'), '확인 실패인데 확인 실패 문구를 내지 않는다');
    assert.ok(/\breturn;/.test(fb), '확인 실패 블록에 return 이 없다. 새 글 작성 화면으로 내려간다(중복 재발)');
    assert.ok(/_w2win\?\.Close\(\)/.test(fb), '확인 실패 때 읽던 목록이나 보기 화면을 사용자에게 남긴다');
    //  예외는 실패로 바뀐다(Ok 기본값 false). 예외를 '없음'으로 읽으면 새 글이 열린다.
    assert.ok(/catch \(Exception \w+\) \{[^{}]*same = new NcSameWeek\(\); \}/.test(w), '찾기 예외가 확인 실패(Ok=false)로 바뀌지 않는다');
    assert.ok(/private sealed class NcSameWeek \{ public bool Ok(, SessionLost)?; /.test(cs), 'NcSameWeek.Ok 의 기본값이 false 가 아니다');
    assert.ok(!/Ok\s*=\s*true/.test(extractCsMember(cs, 'private async Task<NcSameWeek> NcFindSameWeek(')), '찾기가 Ok 를 직접 true 로 세운다(실패 사유와 무관하게 통과)');
  },

  //  C2. 찾기 안의 실패 사유: 세션 만료, 보기 화면이나 기간 칸을 못 읽음(건너뛰지 않음), 행 0 인데 목록 표지 없음, 상한에 닿았는데 못 찾음.
  lookupFailReasons(cs) {
    const f = extractCsMember(cs, 'private async Task<NcSameWeek> NcFindSameWeek(');
    assert.ok(/if \(!NcDate\(sdate, out var ds\) \|\| !NcDate\(edate, out var de\)\) \{[^{}]*return res; \}/.test(f), '요청 기간을 못 읽을 때 실패(Ok=false)로 돌아가지 않는다');
    assert.ok(f.includes('if (end.SessionLost) why = '), '세션 만료를 실패로 보지 않는다');
    assert.ok(/if \(cell == null \|\| string\.IsNullOrWhiteSpace\(cell\.period\)\) \{ why = [^;]+; return false; \}/.test(f), '보기 화면이나 기간 칸을 못 읽은 글을 건너뛴다(그 글이 같은 기간일 수 있다)');
    assert.ok(f.includes('end.EmptyPage > 0 && await cw.ExecuteScriptAsync(ListPageMarkJs) != "true"'), '행 0 일 때 빈 목록과 못 읽은 목록을 가르지 않는다');
    assert.ok(/if \(res\.ViewNo\.Length == 0 && \(end\.Capped \|\| !finished\)\)/.test(f), '상한에 닿았는데 못 찾은 것을 "없음" 으로 읽는다');
    assert.ok(f.includes('bool finished = end.AllOlder || end.NoProgress || end.EmptyPage > 0;'), '"창 끝까지 봤다" 의 정의가 바뀌었다(페이지 상한에 닿았는데 못 찾은 것을 "없음" 으로 읽게 된다)');
    assert.ok(f.includes('found.Add((viewNo, cell.period, cell.modNo));'), '보기 화면의 글 번호(cell.modNo)를 고르기에 넘기지 않는다(목록 순번으로 고르게 된다)');
    assert.ok(f.includes('NcPickSameWeek(found, sdate, edate, out int matches, out locked)'), '고르기가 글 번호 없는 글 수(locked)를 돌려받지 않는다');
    assert.ok(f.includes('(res.ViewNo, res.ModifyNo) = NcPickSameWeek('), '고르기가 순번과 글 번호를 둘 다 res 에 담지 않는다(res.ModifyNo 가 없다)');
    assert.ok(/if \(!res\.Ok \|\| res\.ViewNo\.Length == 0 \|\| res\.ModifyNo\.Length == 0\) \{ res\.ViewNo = ""; res\.ModifyNo = ""; \}/.test(f), '실패나 번호 하나라도 빔이면 둘 다 비우지 않는다');
    assert.ok(f.includes('고를 글 순번={res.ViewNo}, 글 번호={res.ModifyNo}'), '찾기 로그에 순번과 글 번호를 남기지 않는다');
    assert.ok(f.includes('res.Ok = why.Length == 0;'), '실패 사유가 Ok 를 정하지 않는다');
  },

  //  C3. 주간 보내기의 성공 문구는 두 경로 모두 되읽기 뒤 한 곳에서 내는 WeekSavedOkMsg 하나이고 "주간보고 " 로 시작한다(웹이 이 머리로 주간 회신을 가른다).
  okMsgPrefix(cs, text) {
    const oks = [...weekFill(cs).matchAll(/NetcusResult\(true,\s*([^;]+)\);/g)].map((m) => m[1]);
    assert.deepStrictEqual(oks, ['WeekSavedOkMsg(matches)'], `주간 보내기의 성공 회신이 WeekSavedOkMsg 하나가 아니다: ${oks}`);
    const body = extractCsMember(text, 'internal static string WeekSavedOkMsg(');
    const first = /"([^"]*)"/.exec(body);
    assert.ok(first && /^주간보고 /.test(first[1]), '수정 경로 성공 문구가 "주간보고 " 로 시작하지 않는다(웹이 일간 회신으로 오인한다)');
  },

  //  C4. 수정 경로는 세 칸(+ 요청에 있으면 회의내용 결정 13, 미처리사항 구조 24)만 채운다: 새 글 경로의 채우기(기간, 제목까지 쓰는 fill)를 쓰지 않고,
  //      WeekModifyFillJs 는 그 다섯 칸 이름만 안다.
  modifyFillsThreeOnly(cs, text) {
    const om = openModify(cs);
    assert.ok(om.includes('WeekModifyFillJs(req.Endwork, req.Content, req.Planwork, req.Resultwork, req.Notendwork)'), '수정 경로가 세 칸 채우기(WeekModifyFillJs)를 쓰지 않는다');
    assert.ok(!/ExecuteScriptAsync\(fill\)|set\('/.test(om), '수정 경로가 새 글 경로의 채우기(기간, 제목까지 쓰는 fill)를 쓴다');
    for (const n of ['sdate', 'edate', 'subject', 'wdate', 'ndate', 'problem']) {
      assert.ok(!new RegExp(`req\\.(${n})\\b`, 'i').test(om.replace(/_host\.SaveWeeklyReport\([^;]*;/, '').replace(/NcDate\(req\.(Sdate|Edate)[^)]*\)/g, '')),
        `수정 경로가 ${n} 에 요청 값을 쓴다`);
    }
    const fill = extractCsMember(text, 'internal static string WeekModifyFillJs(');
    const names = [...new Set([...fill.matchAll(/getElementsByName\('([^']+)'\)/g)].map((m) => m[1]))].sort();
    assert.deepStrictEqual(names, ['content', 'endwork', 'notendwork', 'planwork', 'resultwork'], `수정 화면 채우기가 세 칸 밖을 건드린다: ${names}`);
    assert.ok(!/\.value=/.test(fill.replace(/[ecprn]\.value=/g, '')), '수정 화면 채우기가 세 칸 말고 다른 값을 쓴다');
  },

  //  C5. 수정 경로는 채운 뒤 공용 임시저장과 되읽기(SaveAndVerify)로 끝나고 스스로 기록하지 않는다. 기록은 SaveAndVerify 의 되읽기 성공 뒤 한 번이다(C15).
  modifySaveAfterSuccess(cs) {
    const om = openModify(cs);
    assert.ok(!om.includes('_host.SaveWeeklyReport('), '수정 경로가 되읽기 없이 스스로 기록한다');
    assert.ok(!/NetcusResult\(true,/.test(om), '수정 경로가 되읽기 없이 성공을 알린다');
    const sv = om.indexOf('await SaveAndVerify(wv, true, hit.ModifyNo, hit.Matches);');
    assert.ok(sv > 0, '수정 경로가 임시저장과 되읽기(SaveAndVerify)로 끝나지 않는다. 배선이 끊겼다');
    const lastFail = om.lastIndexOf('NetcusResult(false,');
    assert.ok(lastFail > 0 && sv > lastFail, '수정 경로의 임시저장이 실패 분기보다 앞에 있다');
    const fillFail = om.indexOf('주간보고 수정 화면 채우기 실패');
    assert.ok(fillFail > 0 && fillFail < sv, '채우기 실패 분기가 임시저장보다 뒤에 있다');
    const w = writePath(cs);
    assert.ok(w.indexOf('await SaveAndVerify(cw, false, "", 0);') > w.indexOf('주간보고 폼 채우기 실패'), '새 글 경로가 채운 뒤 임시저장과 되읽기로 끝나지 않는다');
  },

  //  C15. 임시저장과 되읽기(2026-11-06): 'n' 저장 → 같은 기간 글 다시 찾기(upToToday) → 보기 화면 대조(NcWeekVerify) → vr != 1 이면 실패 통지와 return(창은 남김, 기록 없음)
  //       → 성공 통지 → SaveWeeklyReport → 창 닫기. 저장 JS 를 못 부르면 창을 닫고 멈춘다.
  saveVerifyContract(cs) {
    const sv = saveAndVerify(cs);
    const save = sv.indexOf('await wv.ExecuteScriptAsync(WeekTempSaveJs(modify))');
    const notSub = sv.indexOf('if (!sres.StartsWith("SUBMITTED", StringComparison.Ordinal))');
    const again = sv.indexOf('again = await NcFindSameWeek(wv, id, req.Sdate, req.Edate, upToToday: true);');
    const verify = sv.indexOf('vr = NcWeekVerify(login, siteFail, again.ModifyNo, rNo, expectNo, rcell?.endwork, req.Endwork, modify ? modOld : null);');
    const gate = sv.indexOf('if (vr != 1)');
    const ok = sv.indexOf('NetcusResult(true, WeekSavedOkMsg(matches));');
    const rec = sv.indexOf('_host.SaveWeeklyReport(req.Sdate, req.Edate, req.Subject, req.Content, req.Endwork, req.Planwork, req.Resultwork, req.HoursJson, req.Notendwork);');
    const close = sv.lastIndexOf('_w2win?.Close()');
    assert.ok(save > 0, "임시저장 JS(WeekTempSaveJs)를 부르지 않는다");
    assert.ok(!/Bwrite\('y'\)|Bmodify\('y'\)|WeekTempSaveJs\(true, *"y"|iscompletion', *'y'/.test(weekFill(cs).replace(/if\(iscompletion==='y'&&!confirm\('제출하시겠습니까\?'\)\)return;/g, '')), '주간 보내기가 제출(y)을 부른다');
    assert.ok(notSub > save, '임시저장 결과(SUBMITTED)를 보지 않는다');
    const nb = braceSlice(sv, notSub);
    assert.ok(/_w2win\?\.Close\(\)/.test(nb) && nb.includes('NetcusResult(false, WeekSaveFailMsg);') && /\breturn;/.test(nb), '임시저장을 못 눌렀을 때 창을 닫고 알리고 멈추지 않는다');
    assert.ok(again > notSub && verify > again && gate > verify, '저장, 다시 찾기(upToToday), 대조, 판정 순서가 아니다');
    const gb = braceSlice(sv, gate);
    assert.ok(gb.includes('NetcusResult(false, WeekVerifyMsg(vr));') && /\breturn;/.test(gb), '되읽기 실패에 실패 문구로 알리고 멈추지 않는다');
    assert.ok(!/_w2win\?\.Close\(\)/.test(gb), '되읽기 실패인데 창을 닫는다(되읽기 문서를 남겨 사용자가 확인해야 한다)');
    assert.ok(!gb.includes('SaveWeeklyReport'), '되읽기 실패인데 기록한다');
    assert.ok(ok > gate && rec > ok && close > rec, '되읽기 성공 뒤 성공 통지, 기록, 창 닫기 순서가 아니다');
    assert.strictEqual(sv.split('_host.SaveWeeklyReport(').length - 1, 1, '기록을 두 번 이상 부른다');
    assert.ok(sv.indexOf('_dlgSeen = seen;') < save && sv.indexOf('bool siteFail = NcSaveAlertFailed(seen);') > save, '저장 구간의 회사 알림(실패 알림)을 모아 판정하지 않는다');
  },

  //  C6. 안전판(Bmodify 대체)을 채우기 전에 끼우고, 못 끼우면 창을 닫고 멈춘다(원래 Bmodify 는 빈 폼으로 기존 글을 덮을 수 있다).
  overrideBeforeFill(cs) {
    const om = openModify(cs);
    const ov = om.indexOf('WeekModifyOverrideJs(hit.ModifyNo, id)');
    const fill = om.indexOf('WeekModifyFillJs(');
    assert.ok(ov > 0 && fill > ov, 'Bmodify 안전판을 채우기 뒤에 끼운다(또는 없다)');
    const g = om.indexOf('if (!ovr.StartsWith("ok", StringComparison.Ordinal))');
    assert.ok(g > ov && g < fill, '안전판을 못 끼웠을 때 멈추는 검사가 채우기 앞에 없다');
    const gb = braceSlice(om, g);
    assert.ok(/_w2win\?\.Close\(\)/.test(gb) && /\breturn;/.test(gb), '안전판을 못 끼우면 창을 닫고 멈춰야 한다(원래 Bmodify 가 빈 폼을 보낸다)');
    assert.ok(/Log\("netcus\(week\) Bmodify override: " \+ ovr/.test(om), '원래 Bmodify 의 구조 표지(sig)를 로그로 남기지 않는다');
  },

  //  C10. 채우기 전에 세 칸의 원래 길이만 로그로 남긴다(내용은 남기지 않는다). 검토 3.
  origLenLogged(cs) {
    const om = openModify(cs);
    const at = om.indexOf('await wv.ExecuteScriptAsync(WeekModifyOrigLenJs)');
    const fill = om.indexOf('WeekModifyFillJs(');
    assert.ok(at > 0 && at < fill, '채우기 전에 원래 길이를 읽지 않는다(무엇을 덮었는지 문의 때 알 수 없다)');
    const lg = /Log\(\$"netcus\(week\) 수정 화면 원래 길이[^;]*;/.exec(om);
    assert.ok(lg && lg.index > at && lg.index < fill, '원래 길이를 채우기 전에 로그로 남기지 않는다');
    assert.ok(lg[0].includes('{olen}') && lg[0].includes('req.Endwork.Length') && !/req\.(Endwork|Content|Planwork)[^.]/.test(lg[0]), '길이 로그에 내용이 섞였다(길이만 남긴다)');
  },

  //  C11. 수정 화면 확인 실패도 다른 실패 경로처럼 창을 닫고 멈춘다. 검토 4.
  probeFailClosesWindow(cs) {
    const om = openModify(cs);
    const at = om.indexOf('if (!NcParseModifyProbe(mprobe,');
    assert.ok(at > 0, '수정 화면 확인 실패 분기를 찾지 못했다');
    const b = braceSlice(om, at);
    assert.ok(/_w2win\?\.Close\(\)/.test(b), '수정 화면 확인 실패 때 창을 닫지 않는다');
    assert.ok(b.includes('주간보고 수정 화면을 찾지 못했습니다.') && /\breturn;/.test(b), '수정 화면 확인 실패 때 알리고 멈추지 않는다');
  },

  //  C7. 주간범위 읽기(NetcusWeeklyRangeRead)의 창, 상한, 오류 코드, 회신 모양, 포함 규칙은 그대로다. 순회는 공용 함수를 같은 값으로 부른다.
  rangeReadContract(cs) {
    const r = extractCsMember(cs, 'private async Task NetcusWeeklyRangeRead(');
    assert.ok(r.includes('DateTime winLo = dFrom.AddDays(-7), winHi = dTo.AddDays(7);'), '주간범위 읽기의 작성일 창(from-7 ~ to+7)이 바뀌었다');
    assert.ok(r.includes('const int MAXPAGES = 40, MAXREAD = 60;'), '주간범위 읽기의 상한(40 페이지, 60 건)이 바뀌었다');
    assert.ok(r.includes('NcCrawlWeekly(cw, id, winLo, winHi, MAXPAGES, MAXREAD, "netcus 주간범위",'), '주간범위 읽기가 공용 순회를 같은 창과 상한으로 부르지 않는다');
    const errs = [...new Set([...r.matchAll(/error = "([^"]*)"/g)].map((m) => m[1]))].sort();
    assert.deepStrictEqual(errs, ['', 'busy', 'login', 'no-creds', 'range', 'read', 'session', 'unverified'], `주간범위 읽기 오류 코드가 바뀌었다: ${errs}`);
    assert.ok(r.includes('if (crawl.SessionLost) { HostReply(reqId, new { ok = false, error = "session", weeks = Array.Empty<object>() }); return; }'), '세션 만료 회신(부분 데이터 폐기)이 바뀌었다');
    assert.ok(r.includes('HostReply(reqId, new { ok = true, error = "", weeks });'), '성공 회신 모양이 바뀌었다');
    assert.ok(r.includes('n => NetcusStatus("weekly", "reading", n, -1)'), '진행 표시(weekly reading, total=-1)가 바뀌었다');
    assert.ok(r.includes('if (cell == null) return true;'), '셀을 못 읽은 글을 건너뛰지 않는다(예전 동작과 다르다)');
    assert.ok(r.includes('include = (ps <= dTo && pe >= dFrom);') && r.includes('else include = true;'), '기간 겹침, 파싱 실패 관대 포함 규칙이 바뀌었다');
    assert.ok(r.includes('weeks.Add(new { regdate, title = cell.title ?? "", period = cell.period ?? "", endwork = cell.endwork ?? "", content = cell.content ?? "", plan = cell.plan ?? "" });'), '주간 항목 모양이 바뀌었다');
    assert.ok(!/return false;/.test(r), '주간범위 읽기가 순회를 중간에 끊는다(예전에는 끝까지 돌았다)');
    //  공용 순회 본문의 핵심(예전 인라인 루프와 같은 문장들).
    const c = extractCsMember(cs, 'private async Task<NcCrawlEnd> NcCrawlWeekly(');
    for (const s of [
      'for (int p = 1; p <= maxPages && !capped; p++)',
      'await cw.ExecuteScriptAsync(GoListJs(p, id));',
      'rowsRaw = await cw.ExecuteScriptAsync(RowExtractJs);',
      'if (pwp == "true") { end.SessionLost = true; end.Opened = opened; return end; }',
      'if (regOk && dReg >= winLo) allOlder = false;',
      'if (!regOk || (dReg >= winLo && dReg <= winHi)) candidates.Add((r.viewNo, r.regDate));',
      'if (!anyNew) { end.NoProgress = true; break; }',
      'if (seenViews.Contains(c.viewNo)) continue;',
      'if (opened >= maxRead) { capped = true; Log($"{logTag}: 읽기 상한({maxRead}) 도달 — 중단"); break; }',
      'await cw.ExecuteScriptAsync(GoViewJs(c.viewNo, id));',
      'opened++;',
      'cellRaw = await cw.ExecuteScriptAsync(CellExtractJs);',
      'if (!onCell(c.viewNo, c.regStr, NcParseCell(cellRaw))) { end.Aborted = true; end.Opened = opened; return end; }',
      'if (allOlder) { end.AllOlder = true; break; }',
    ]) assert.ok(c.includes(s), `공용 순회에서 예전 문장이 사라졌다: ${s}`);
    assert.ok(c.indexOf('opened++;') < c.indexOf('onOpened(opened);'), '진행 표시가 열람 수를 올리기 전에 나간다');
  },

  //  C8. 같은 기간 글 찾기의 창과 상한(작성일 sdate-7 ~ edate+14, 40 페이지, 20 건).
  upsertWindow(cs) {
    const f = extractCsMember(cs, 'private async Task<NcSameWeek> NcFindSameWeek(');
    assert.ok(f.includes('const int UPSERT_MAXPAGES = 40, UPSERT_MAXREAD = 20;'), '찾기 상한이 설계(열람 20)와 다르다');
    assert.ok(f.includes('var hi = de.AddDays(14);') && f.includes('NcCrawlWeekly(cw, id, ds.AddDays(-7), hi, UPSERT_MAXPAGES, UPSERT_MAXREAD,'), '찾기의 작성일 창이 설계(sdate-7 ~ edate+14)와 다르다');
    //  되읽기(upToToday)만 끝을 오늘까지 늘린다(방금 쓴 글의 작성일은 오늘이다). 보내기 전 찾기와 주간보고 보기는 설계 창 그대로다.
    assert.ok(f.includes('if (upToToday && hi < DateTime.Today.AddDays(1)) hi = DateTime.Today.AddDays(1);'), '되읽기의 작성일 창 끝을 오늘까지 늘리지 않는다(늦게 보낸 주는 방금 쓴 글을 못 찾는다)');
    assert.strictEqual(cs.split('upToToday: true').length - 1, 1, '작성일 창을 늘리는 찾기가 되읽기 한 곳이 아니다');
    assert.ok(f.includes('n => NetcusStatus("weekfill", "checking", n, -1)'), '찾는 동안 진행 상태(weekfill checking)를 내지 않는다');
  },

  //  C12. 수정 화면과 안전판에는 진짜 글 번호(hit.ModifyNo)를 넘긴다. 목록 순번(hit.ViewNo)을 넘기면 없는 글의 빈 수정 화면이 열린다(2026-11-05).
  modifyUsesPostNo(cs) {
    const om = openModify(cs);
    assert.ok(om.includes('GoModifyJs(hit.ModifyNo, id)'), 'GoModifyJs 에 진짜 글 번호(hit.ModifyNo)를 넘기지 않는다');
    assert.ok(om.includes('WeekModifyOverrideJs(hit.ModifyNo, id)'), 'WeekModifyOverrideJs 에 진짜 글 번호(hit.ModifyNo)를 넘기지 않는다');
    assert.ok(!om.includes('GoModifyJs(hit.ViewNo') && !om.includes('WeekModifyOverrideJs(hit.ViewNo'), '수정 화면이나 안전판에 목록 순번(hit.ViewNo)을 넘긴다(다른 글, 없는 글이 열린다)');
    assert.ok(om.includes('GoViewJs(hit.ViewNo, id)'), '보기 화면은 목록 순번(hit.ViewNo)으로 열어야 한다(go_view 의 번호)');
  },

  //  C13. 수정 화면의 기간이 비었으면(잘못 열린 화면) 안전판과 채우기보다 먼저 창을 닫고 멈춘다.
  blankPeriodStops(cs) {
    const om = openModify(cs);
    const at = om.indexOf('!NcDate(msd');
    assert.ok(at > 0, '수정 화면의 빈 기간 검사(!NcDate(msd ...)를 찾지 못했다');
    const ov = om.indexOf('WeekModifyOverrideJs('), fill = om.indexOf('WeekModifyFillJs(');
    assert.ok(at < ov && at < fill, '빈 기간 검사가 안전판이나 채우기보다 뒤에 있다');
    const b = braceSlice(om, at);
    assert.ok(/_w2win\?\.Close\(\)/.test(b), '기간이 비었는데 창을 닫지 않는다');
    assert.ok(b.includes('WeekModifyBlankMsg'), '기간이 비었는데 전용 문구(WeekModifyBlankMsg)를 내지 않는다');
    assert.ok(/\breturn;/.test(b), '기간이 비었는데 멈추지 않는다(빈 화면을 채운다)');
    assert.ok(/NetcusResult\(false, WeekModifyBlankMsg\)/.test(b), '기간이 비었을 때 실패(false)로 알리지 않는다');
  },

  //  C14. 보기 화면을 연 뒤, 수정 화면으로 가기 전에 보기 화면의 글 번호를 다시 읽어 찾을 때의 번호와 맞춘다.
  viewMatchesPostNo(cs) {
    const om = openModify(cs);
    const g = om.indexOf('GoViewJs(hit.ViewNo, id)'), d = om.indexOf('var mnav = NavOnce(wv, 15000);');
    assert.ok(g > 0 && d > g, '보기 화면 열기와 수정 화면 열기 순서를 찾지 못했다');
    const seg = om.slice(g, d);
    assert.ok(seg.includes('CellExtractJs'), '보기 화면을 연 뒤 글 번호를 다시 읽지 않는다');
    assert.ok(seg.includes('!= hit.ModifyNo'), '다시 읽은 글 번호를 찾을 때의 번호(hit.ModifyNo)와 비교하지 않는다');
    const at = seg.indexOf('!= hit.ModifyNo');
    const blk = braceSlice(seg, at);
    assert.ok(blk.includes('WeekViewMismatchMsg') && /\breturn;/.test(blk), '번호가 다른데 전용 문구로 알리고 멈추지 않는다');
    assert.ok(/_w2win\?\.Close\(\)/.test(blk), '번호가 다른데 창을 닫지 않는다');
    assert.ok(blk.includes('보기 화면 글 번호 불일치'), '번호 불일치를 로그로 남기지 않는다');
  },

  //  C9. 새로 보이는 문구(호스트가 웹으로 보내는 문구)에 엠 대시, en 대시, 낫표, 가운데 점 구분자가 없다.
  newCopyPunct(cs, text) {
    const om = openModify(cs);
    const w = writePath(cs);
    const from = w.indexOf('NetcusProgress("기존 주간보고 확인 중…");'), to = w.indexOf('var wnav = NavOnce(cw, 15000);');
    assert.ok(from > 0 && to > from, '찾기 구간을 찾지 못했다(판정 불가)');
    const lits = [...(om + w.slice(from, to)).matchAll(/Netcus(?:Result|Progress)\([^"();]*"([^"]*)"/g)].map((m) => m[1]);
    const fail = /internal const string WeekLookupFailMsg = "([^"]*)";/.exec(text);
    assert.ok(fail, 'WeekLookupFailMsg 를 찾지 못했다');
    lits.push(fail[1]);
    for (const k of ['WeekViewMismatchMsg', 'WeekModifyBlankMsg']) {
      const m = new RegExp(`internal const string ${k} = "([^"]*)";`).exec(text);
      assert.ok(m, `${k} 를 찾지 못했다`);
      lits.push(m[1]);
    }
    for (const k of ['internal static string WeekSavedOkMsg(', 'internal static string WeekVerifyMsg(']) for (const m of extractCsMember(text, k).matchAll(/"([^"]*)"/g)) lits.push(m[1]);
    const sf = /internal const string WeekSaveFailMsg = "([^"]*)";/.exec(text);
    assert.ok(sf, 'WeekSaveFailMsg 를 찾지 못했다');
    lits.push(sf[1]);
    for (const m of saveAndVerify(cs).matchAll(/Netcus(?:Result|Progress)\([^"();]*"([^"]*)"/g)) lits.push(m[1]);
    assert.ok(lits.length >= 10, `문구를 충분히 찾지 못했다(${lits.length}). 판정 불가`);
    for (const s of lits) assert.ok(!/[—–「」]| · /.test(s), `새 문구에 엠 대시, en 대시, 낫표, 가운데 점 구분자가 있다: ${s}`);
  },
};

test('주간 고치기 C1: 확인 실패(예외 포함)면 창을 닫고 멈춘다. 새 글 작성 화면은 찾기와 분기 뒤에만 열린다', () => checks.lookupFailStops(svc));
test('주간 고치기 C2: 찾기는 세션 만료, 못 읽은 글, 못 읽은 목록, 상한 도달을 "없음" 이 아니라 실패로 본다', () => checks.lookupFailReasons(svc));
test('주간 고치기 C3: 주간 보내기 성공 문구는 "주간보고 " 로 시작하는 WeekSavedOkMsg 하나다(되읽기 뒤 한 곳)', () => checks.okMsgPrefix(svc, txt));
test('주간 고치기 C4: 수정 경로는 세 칸(요청에 있으면 회의내용까지)만 채운다(기간, 제목, 작성일, 미처리사항, 문제점은 건드리지 않는다)', () => checks.modifyFillsThreeOnly(svc, txt));
test('주간 고치기 C5: 두 경로는 채운 뒤 공용 임시저장과 되읽기로 끝나고 수정 경로는 스스로 기록하지 않는다', () => checks.modifySaveAfterSuccess(svc));
test("주간 고치기 C15: 임시저장('n') 뒤 다시 찾아 대조하고, 실패면 창을 남기고 기록하지 않으며, 성공이면 알리고 기록하고 창을 닫는다", () => checks.saveVerifyContract(svc));
test('주간 고치기 C6: Bmodify 안전판은 채우기 전에 끼우고, 못 끼우면 창을 닫고 멈춘다', () => checks.overrideBeforeFill(svc));
test('주간 고치기 C7: 주간범위 읽기의 창, 상한, 오류 코드, 회신, 포함 규칙은 그대로다(공용 순회로 옮긴 뒤)', () => checks.rangeReadContract(svc));
test('주간 고치기 C8: 같은 기간 글 찾기의 창은 sdate-7 ~ edate+14, 열람 상한 20 이다', () => checks.upsertWindow(svc));
test('주간 고치기 C9: 새 문구에 엠 대시, en 대시, 낫표, 가운데 점 구분자가 없다', () => checks.newCopyPunct(svc, txt));
test('주간 고치기 C10: 채우기 전에 세 칸의 원래 길이(내용 아님)를 로그로 남긴다', () => checks.origLenLogged(svc));
test('주간 고치기 C11: 수정 화면 확인 실패 때도 창을 닫고 멈춘다', () => checks.probeFailClosesWindow(svc));
test('주간 고치기 C12: 수정 화면과 안전판에는 진짜 글 번호(hit.ModifyNo)를 넘기고 목록 순번(hit.ViewNo)은 보기 화면에만 쓴다', () => checks.modifyUsesPostNo(svc));
test('주간 고치기 C13: 수정 화면의 기간이 비었으면 안전판과 채우기 전에 창을 닫고 멈춘다', () => checks.blankPeriodStops(svc));
test('주간 고치기 C14: 보기 화면의 글 번호를 다시 읽어 찾을 때의 번호와 맞추고, 다르면 창을 닫고 멈춘다(수정 화면으로 가기 전)', () => checks.viewMatchesPostNo(svc));

// ── 변이(검사가 실제로 잡는가) ──
test('주간 고치기 변이 CM1: 확인 실패 블록의 return 을 빼면 C1 이 잡는다(새 글로 내려가 중복 재발)', () => {
  const bad = mutate(svc, '                    NetcusResult(false, WeekLookupFailMsg);' + NL + '                    return;', '                    NetcusResult(false, WeekLookupFailMsg);');
  assert.throws(() => checks.lookupFailStops(bad), /return 이 없다/);
});
test('주간 고치기 변이 CM2: 실패 검사를 무력화하면 C1 이 잡는다', () => {
  const bad = mutate(svc, 'if (!same.Ok)', 'if (same == null)');
  assert.throws(() => checks.lookupFailStops(bad), /실패 검사가 찾기와 새 글 경로 사이에 없다/);
});
test('주간 고치기 변이 CM3: 찾기 예외를 "없음(Ok=true)" 으로 바꾸면 C1 이 잡는다', () => {
  const bad = mutate(svc, 'same = new NcSameWeek(); }', 'same = new NcSameWeek { Ok = true }; }');
  assert.throws(() => checks.lookupFailStops(bad), /예외가 확인 실패/);
});
test('주간 고치기 변이 CM4: 새 글 경로를 찾기 앞으로 당기면 C1 이 잡는다', () => {
  //  찾기 호출을 새 글 로드 뒤로 옮긴 모양(= 확인 전에 새 글이 열린다).
  let bad = mutate(svc, '                try { same = await NcFindSameWeek(cw, id, req.Sdate, req.Edate); }', '                try { same = new NcSameWeek(); }');
  bad = mutate(bad, '                await wnav;' + NL, '                await wnav;' + NL + '                same = await NcFindSameWeek(cw, id, req.Sdate, req.Edate);' + NL);
  assert.throws(() => checks.lookupFailStops(bad), /새 글 경로가 찾기보다 앞에 있다/);
});
test('주간 고치기 변이 CM5: 못 읽은 보기 화면을 건너뛰게 하면 C2 가 잡는다', () => {
  const bad = mutate(svc, 'why = "보기 화면을 읽지 못함(view_no=" + viewNo + ")"; return false; }', 'return true; }');
  assert.throws(() => checks.lookupFailReasons(bad), /건너뛴다/);
});
test('주간 고치기 변이 CM6: 세션 만료를 실패로 보지 않게 하면 C2 가 잡는다', () => {
  const bad = mutate(svc, 'if (end.SessionLost) why = "세션 만료";', 'if (end.SessionLost) { }');
  assert.throws(() => checks.lookupFailReasons(bad), /세션 만료/);
});
test('주간 고치기 변이 CM7: 상한 도달 실패를 지우면 C2 가 잡는다', () => {
  const bad = mutate(svc, 'if (res.ViewNo.Length == 0 && (end.Capped || !finished))', 'if (false)');
  assert.throws(() => checks.lookupFailReasons(bad), /상한에 닿았는데/);
});
test('주간 고치기 변이 CM8: 성공 문구 머리를 바꾸면 C3 이 잡는다', () => {
  const bad = mutate(txt, 'string m = "주간보고 임시저장을', 'string m = "임시저장을');
  assert.throws(() => checks.okMsgPrefix(svc, bad), /"주간보고 " 로 시작하지 않는다/);
  const bad2 = mutate(svc, 'NetcusResult(true, WeekSavedOkMsg(matches));', 'NetcusResult(true, "임시저장했습니다.");');
  assert.throws(() => checks.okMsgPrefix(bad2, txt), /WeekSavedOkMsg 하나가 아니다/);
});
test('주간 고치기 변이 CM9: 수정 화면 채우기가 기간이나 제목을 건드리면 C4 가 잡는다', () => {
  const bad = mutate(txt, "p=document.getElementsByName('planwork')[0];", "p=document.getElementsByName('planwork')[0],s=document.getElementsByName('subject')[0];");
  assert.throws(() => checks.modifyFillsThreeOnly(svc, bad), /세 칸 밖을 건드린다/);
  const bad2 = mutate(svc, 'var mfilled = await wv.ExecuteScriptAsync(WeekModifyFillJs(req.Endwork, req.Content, req.Planwork, req.Resultwork, req.Notendwork));',
    'var mfilled = await wv.ExecuteScriptAsync(WeekModifyFillJs(req.Endwork, req.Content, req.Planwork, req.Resultwork, req.Notendwork) + SetJs("subject", req.Subject));');
  assert.throws(() => checks.modifyFillsThreeOnly(bad2, txt), /subject 에 요청 값을 쓴다/);
});
test('주간 고치기 변이 CM10: 수정 경로가 되읽기 없이 기록하거나 임시저장 호출을 지우면 C5 가 잡는다', () => {
  const call = '                    await SaveAndVerify(wv, true, hit.ModifyNo, hit.Matches);';
  assert.throws(() => checks.modifySaveAfterSuccess(mutate(svc, call, '                    // 지워짐')), /배선이 끊겼다/);
  const rec = '                    _host.SaveWeeklyReport(req.Sdate, req.Edate, req.Subject, req.Content, req.Endwork, req.Planwork, req.Resultwork, req.HoursJson, req.Notendwork);';
  assert.throws(() => checks.modifySaveAfterSuccess(mutate(svc, call, rec + NL + call)), /스스로 기록한다/);
});
test('주간 고치기 변이 CM22: 되읽기 판정을 건너뛰거나 실패에 기록하거나 실패 창을 닫으면 C15 가 잡는다', () => {
  assert.throws(() => checks.saveVerifyContract(mutate(svc, 'if (vr != 1)', 'if (false)')), /되읽기 실패에|판정 순서/);
  const failLine = '                        NetcusResult(false, WeekVerifyMsg(vr));';
  const rec = '_host.SaveWeeklyReport(req.Sdate, req.Edate, req.Subject, req.Content, req.Endwork, req.Planwork, req.Resultwork, req.HoursJson, req.Notendwork);';
  assert.throws(() => checks.saveVerifyContract(mutate(svc, failLine, failLine + NL + '                        ' + rec)), /되읽기 실패인데 기록한다|두 번 이상/);
  assert.throws(() => checks.saveVerifyContract(mutate(svc, failLine, failLine + NL + '                        try { Dispatcher.Invoke(() => { try { _w2win?.Close(); } catch { } }); } catch { }')), /창을 닫는다/);
  assert.throws(() => checks.saveVerifyContract(mutate(svc, failLine + NL + '                        return;', failLine)), /멈추지 않는다/);
});
test('주간 고치기 변이 CM23: 성공 뒤 창 닫기를 빼거나 기록을 성공 통지 앞으로 옮기면 C15 가 잡는다', () => {
  const sv = saveAndVerify(svc);
  const tail = '                    try { Dispatcher.Invoke(() => { try { _w2win?.Close(); } catch { } }); } catch { }' + NL + '                }' + NL + '            }';
  assert.ok(svc.includes(tail), '성공 뒤 창 닫기 줄을 찾지 못했다(변이 전제)');
  assert.throws(() => checks.saveVerifyContract(mutate(svc, tail, '                }' + NL + '            }')), /창 닫기 순서/);
  const ok = '                    NetcusResult(true, WeekSavedOkMsg(matches));';
  const rec = '                    _host.SaveWeeklyReport(req.Sdate, req.Edate, req.Subject, req.Content, req.Endwork, req.Planwork, req.Resultwork, req.HoursJson, req.Notendwork);';
  assert.ok(sv.includes(ok) && sv.includes(rec));
  const swapped = mutate(mutate(svc, rec, '                    // 옮김'), ok, rec + NL + ok);
  assert.throws(() => checks.saveVerifyContract(swapped), /창 닫기 순서/);
});
test("주간 고치기 변이 CM24: 임시저장 결과 검사를 지우거나 그때 창을 닫지 않으면 C15 가 잡는다", () => {
  assert.throws(() => checks.saveVerifyContract(mutate(svc, 'if (!sres.StartsWith("SUBMITTED", StringComparison.Ordinal))', 'if (sres == null)')), /SUBMITTED|임시저장 결과/);
  const blk = '                        _dlgSeen = null;' + NL + '                        try { Dispatcher.Invoke(() => { try { _w2win?.Close(); } catch { } }); } catch { }   // 저장하지 않은 문서다';
  assert.throws(() => checks.saveVerifyContract(mutate(svc, blk, '                        _dlgSeen = null;' + NL + '                        // 저장하지 않은 문서다')), /창을 닫고/);
});
test('주간 고치기 변이 CM25: 되읽기 찾기의 작성일 창을 늘리지 않거나 보내기 전 찾기까지 늘리면 C8 이 잡는다', () => {
  assert.throws(() => checks.upsertWindow(mutate(svc, 'upToToday: true', 'upToToday: false')), /한 곳이 아니다/);
  assert.throws(() => checks.upsertWindow(mutate(svc, 'try { same = await NcFindSameWeek(cw, id, req.Sdate, req.Edate); }', 'try { same = await NcFindSameWeek(cw, id, req.Sdate, req.Edate, upToToday: true); }')), /한 곳이 아니다/);
  assert.throws(() => checks.upsertWindow(mutate(svc, 'if (upToToday && hi < DateTime.Today.AddDays(1)) hi = DateTime.Today.AddDays(1);', '')), /오늘까지/);
});
test('주간 고치기 변이 CM11: 안전판 실패 검사를 지우면 C6 이 잡는다', () => {
  const bad = mutate(svc, 'if (!ovr.StartsWith("ok", StringComparison.Ordinal))', 'if (ovr == null)');
  assert.throws(() => checks.overrideBeforeFill(bad), /멈추는 검사가 채우기 앞에 없다/);
});
test('주간 고치기 변이 CM12: 주간범위 읽기의 상한, 창, 세션 회신을 바꾸면 C7 이 잡는다', () => {
  assert.throws(() => checks.rangeReadContract(mutate(svc, 'const int MAXPAGES = 40, MAXREAD = 60;', 'const int MAXPAGES = 40, MAXREAD = 20;')), /상한/);
  assert.throws(() => checks.rangeReadContract(mutate(svc, 'winHi = dTo.AddDays(7);', 'winHi = dTo.AddDays(14);')), /작성일 창/);
  assert.throws(() => checks.rangeReadContract(mutate(svc, 'if (crawl.SessionLost) { HostReply(reqId, new { ok = false, error = "session", weeks = Array.Empty<object>() }); return; }', '')), /오류 코드가 바뀌었다|세션 만료 회신/);
  assert.throws(() => checks.rangeReadContract(mutate(svc, 'if (cell == null) return true;', 'if (cell == null) return false;')), /건너뛰지 않는다|끊는다/);
  assert.throws(() => checks.rangeReadContract(mutate(svc, 'if (allOlder) { end.AllOlder = true; break; }', 'if (allOlder) { end.AllOlder = true; }')), /예전 문장이 사라졌다/);
});
test('주간 고치기 변이 CM13: 찾기의 창이나 상한을 바꾸면 C8 이 잡는다', () => {
  assert.throws(() => checks.upsertWindow(mutate(svc, 'var hi = de.AddDays(14);', 'var hi = de.AddDays(7);')), /작성일 창/);
  assert.throws(() => checks.upsertWindow(mutate(svc, 'UPSERT_MAXREAD = 20;', 'UPSERT_MAXREAD = 60;')), /찾기 상한/);
});
test('주간 고치기 변이 CM14: 새 문구에 엠 대시를 넣으면 C9 가 잡는다', () => {
  const bad = mutate(svc, '"주간보고 수정 화면 채우기 실패. 페이지', '"주간보고 수정 화면 채우기 실패 — 페이지');
  assert.throws(() => checks.newCopyPunct(bad, txt), /엠 대시/);
});

test('주간 고치기 변이 CM15: "창 끝까지 봤다" 를 늘 참으로 바꾸면(페이지 상한에 닿았는데 못 찾음 = 없음) C2 가 잡는다', () => {
  const bad = mutate(svc, 'bool finished = end.AllOlder || end.NoProgress || end.EmptyPage > 0;', 'bool finished = true;');
  assert.throws(() => checks.lookupFailReasons(bad), /창 끝까지 봤다/);
});
test('주간 고치기 변이 CM16: 보기 화면의 글 번호를 버리고 목록 순번을 글 번호로 넘기면 C2 가 잡는다', () => {
  const bad = mutate(svc, 'found.Add((viewNo, cell.period, cell.modNo));', 'found.Add((viewNo, cell.period, viewNo));');
  assert.throws(() => checks.lookupFailReasons(bad), /cell\.modNo/);
});
test('주간 고치기 변이 CM17: 원래 길이 읽기를 빼거나 채우기 뒤로 옮기면 C10 이 잡는다', () => {
  const line = 'try { olen = await wv.ExecuteScriptAsync(WeekModifyOrigLenJs) ?? ""; }';
  assert.throws(() => checks.origLenLogged(mutate(svc, line, 'try { olen = ""; }')), /원래 길이를 읽지 않는다/);
  const bad = mutate(svc, 'req.Endwork.Length}', 'req.Endwork}');
  assert.throws(() => checks.origLenLogged(bad), /내용이 섞였다/);
});
test('주간 고치기 변이 CM18: 수정 화면 확인 실패 때 창 닫기를 빼면 C11 이 잡는다', () => {
  const close = '                        try { Dispatcher.Invoke(() => { try { _w2win?.Close(); } catch { } }); } catch { }' + NL + '                        NetcusResult(false, "주간보고 수정 화면을 찾지 못했습니다.';
  const bad = mutate(svc, close, '                        NetcusResult(false, "주간보고 수정 화면을 찾지 못했습니다.');
  assert.throws(() => checks.probeFailClosesWindow(bad), /창을 닫지 않는다/);
});
test('주간 고치기 변이 CM19: 수정 화면이나 안전판에 목록 순번을 다시 넘기면 C12 가 잡는다(2026-11-05 결함 되돌림)', () => {
  assert.throws(() => checks.modifyUsesPostNo(mutate(svc, 'GoModifyJs(hit.ModifyNo, id)', 'GoModifyJs(hit.ViewNo, id)')), /GoModifyJs 에 진짜 글 번호|목록 순번/);
  assert.throws(() => checks.modifyUsesPostNo(mutate(svc, 'WeekModifyOverrideJs(hit.ModifyNo, id)', 'WeekModifyOverrideJs(hit.ViewNo, id)')), /WeekModifyOverrideJs 에 진짜 글 번호|목록 순번/);
});
test('주간 고치기 변이 CM20: 빈 기간 검사의 return 을 빼거나 옛 조건(못 읽으면 진행)으로 되돌리면 C13 이 잡는다', () => {
  const noRet = mutate(svc, 'NetcusResult(false, WeekModifyBlankMsg);' + NL + '                        return;', 'NetcusResult(false, WeekModifyBlankMsg);');
  assert.throws(() => checks.blankPeriodStops(noRet), /멈추지 않는다/);
  const old = mutate(svc, 'if (!NcDate(msd, out var mA) || !NcDate(med, out var mB))', 'if (NcDate(msd, out var mA) && NcDate(med, out var mB) && false)');
  assert.throws(() => checks.blankPeriodStops(old), /빈 기간 검사/);
});
test('주간 고치기 변이 CM21: 보기 화면 글 번호 비교를 지우면 C14 가 잡는다', () => {
  assert.throws(() => checks.viewMatchesPostNo(mutate(svc, 'if (vNo != hit.ModifyNo)', 'if (false)')), /비교하지 않는다/);
  assert.throws(() => checks.viewMatchesPostNo(mutate(svc, 'NetcusResult(false, WeekViewMismatchMsg);' + NL + '                        return;', 'NetcusResult(false, WeekViewMismatchMsg);')), /멈추고|전용 문구/);
});
