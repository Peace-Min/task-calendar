using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  내 기록 잔디 명령의 배선(docs/USAGE-GRASS.md)
    // ================================================================================
    //  OnWebMessage 의 스위치가 부른다. usageGrassGet 은 메인 창 전용이다.
    //  관리 창(AdminWinCommands), 열람 창(PeerWinCommands), 근태 창(AttendWinCommands)의 허용 목록에는 없다.
    //  ★ 판정, 신원, SQL 은 전부 ProjectCalendarDb(UsageGrassDb.cs)에 있다. 여기는 회신만 한다.
    //  ★ 요청 원문(raw)을 그대로 넘긴다. 범위 칸({ range: "recent" } 또는 { year })을 읽고 확인하는 것도 HandleUsageGrassAsync 다.
    public partial class MainWindow
    {
        private async Task RunUsageGrassAsync(string cmd, string reqId, string raw)
        {
            Dictionary<string, object?> r;
            try
            {
                r = await new ProjectCalendarDb(_dataDir, Log).HandleUsageGrassAsync(cmd, raw);
            }
            catch (Exception ex)
            {
                //  HandleUsageGrassAsync 가 예외를 회신으로 바꾸므로 여기 닿는 것은 그 밖의 사고다. 원문은 로그에만 남긴다.
                Log("내 기록 " + cmd + " 예외: " + ex);
                r = ProjectCalendarDb.NoticeFail(DbErrorKind.Unknown, DbErrors.ConnMessage(DbErrorKind.Unknown));
            }
            ReplyOnUi(reqId, r);
        }
    }
}
