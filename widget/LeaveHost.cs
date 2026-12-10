using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using System.Threading.Tasks;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  휴가 계산기 명령 넷의 배선(docs/LEAVE-CALC.md 4절)
    // ================================================================================
    //  OnWebMessage 의 스위치가 부른다. leaveGet, leaveSetTotal, leaveSave, leaveDelete 는 메인 창 전용이다.
    //  관리 창(AdminWinCommands), 열람 창(PeerWinCommands), 근태 창(AttendWinCommands)의 허용 목록에는 없다.
    //  ★ 판정, 신원, SQL 은 전부 ProjectCalendarDb(LeaveDb.cs)에 있다. 여기는 회신만 한다.
    //  ★ 일간 보고가 휴가 기록에 넣는 길은 여기가 아니다. 보고 저장 트랜잭션(ReportDb.SaveDailyAsync, LeaveReportHook.cs)이 한다.
    public partial class MainWindow
    {
        //  마지막 일간 보고 저장의 휴가 기록 결과(SaveDailyReport 가 남긴다). 실DB 루프 전용 명령의 회신에 싣는다
        private LeaveHookResult _lastReportLeave = LeaveHookResult.None;

        private async Task RunLeaveAsync(string cmd, string reqId, string raw)
        {
            Dictionary<string, object?> r;
            try
            {
                r = await new ProjectCalendarDb(_dataDir, Log).HandleLeaveAsync(cmd, raw);
            }
            catch (Exception ex)
            {
                //  HandleLeaveAsync 가 예외를 회신으로 바꾸므로 여기 닿는 것은 그 밖의 사고다. 원문은 로그에만 남긴다.
                Log("휴가 " + cmd + " 예외: " + ex);
                r = ProjectCalendarDb.NoticeFail(DbErrorKind.Unknown, DbErrors.ConnMessage(DbErrorKind.Unknown));
            }
            ReplyOnUi(reqId, r);
        }

        //  실DB 루프 전용(tests/loop-leave.mjs): 회사로 보내지 않고 "보낸 뒤 저장" 길(INetcusHost.SaveDailyReport)만 돈다.
        //  ★ TC_DEBUG_PORT 로 띄운 실행에서만 받는다(DbFault.Enabled, __dbFault 와 같은 문). 배포 실행에서는 거부한다.
        //  ★ 2090 년 이후 날짜만 받는다(사람이 쓴 보고를 덮지 않게). 근태는 미기록(''), 초과 0 으로 보낸다(개인 캘린더 근태를 바꾸지 않는다).
        //  요청 { date: 'yyyy-MM-dd', hours: [{ name, catUid, hours }] } → 회신 { ok, leave: { hours, kind, applied, failed } }
        private async Task RunReportSaveDebugAsync(string reqId, string raw)
        {
            if (!DbFault.Enabled)
            {
                Log("__reportSaveDebug 거부: 배포 실행(TC_DEBUG_PORT 없음)");
                HostReply(reqId, new { ok = false, error = "디버그 실행에서만 쓸 수 있습니다" });
                return;
            }
            string date = "", hoursJson = "[]";
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(raw) ? "{}" : raw);
                var q = doc.RootElement;
                if (q.TryGetProperty("date", out var dv) && dv.ValueKind == JsonValueKind.String) date = dv.GetString() ?? "";
                if (q.TryGetProperty("hours", out var hv) && hv.ValueKind == JsonValueKind.Array) hoursJson = hv.GetRawText();
            }
            catch (JsonException) { date = ""; }
            if (!DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) || d.Year < 2090)
            {
                HostReply(reqId, new { ok = false, error = "2090 년 이후 날짜만 받습니다" });
                return;
            }
            _lastReportLeave = LeaveHookResult.None;
            bool ok = await ((INetcusHost)this).SaveDailyReport(d.Year, d.Month, d.Day, "", 0, "[휴가] : 시험 보고(실DB 루프)", "", hoursJson);
            var lv = _lastReportLeave;
            HostReply(reqId, new { ok, leave = new { hours = (double)lv.Hours, kind = lv.Kind, applied = lv.Applied, failed = lv.Failed } });
        }
    }
}
