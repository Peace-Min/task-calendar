using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  휴가 계산기 명령 넷의 배선(docs/LEAVE-CALC.md 4절)
    // ================================================================================
    //  OnWebMessage 의 스위치가 부른다. leaveGet, leaveSetTotal, leaveAdjAdd, leaveAdjDel 은 메인 창 전용이다.
    //  관리 창(AdminWinCommands), 열람 창(PeerWinCommands), 근태 창(AttendWinCommands)의 허용 목록에는 없다.
    //  ★ 판정, 신원, SQL 은 전부 ProjectCalendarDb(LeaveDb.cs)에 있다. 여기는 회신만 한다.
    public partial class MainWindow
    {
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
    }
}
