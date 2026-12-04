using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  알림 종 명령 일곱의 배선(docs/NOTIFY-BELL.md 6절)
    // ================================================================================
    //  OnWebMessage 의 스위치가 부른다. noticeCount, noticeList, noticeGet, noticeRead, noticeReadAll 은 메인 창 전용이다.
    //  관리 창(AdminWinCommands)은 broadcastSend, broadcastList 둘만 허용한다. 열람 창(PeerWinCommands)과 근태 창(AttendWinCommands)에는 없다.
    //  ★ 판정, 신원, SQL 은 전부 ProjectCalendarDb(NoticeDb.cs)에 있다. 여기는 회신만 한다.
    //  ★ 회신은 평평하다: { ok: true, ... } 또는 { ok: false, error: { kind, message } }.
    public partial class MainWindow
    {
        private async Task RunNoticeAsync(string cmd, string reqId, string raw)
        {
            Dictionary<string, object?> r;
            try
            {
                r = await new ProjectCalendarDb(_dataDir, Log).HandleNoticeAsync(cmd, raw);
            }
            catch (Exception ex)
            {
                //  HandleNoticeAsync 가 예외를 회신으로 바꾸므로 여기 닿는 것은 그 밖의 사고다. 원문은 로그에만 남긴다.
                Log("알림 " + cmd + " 예외: " + ex);
                r = ProjectCalendarDb.NoticeFail(DbErrorKind.Unknown, DbErrors.ConnMessage(DbErrorKind.Unknown));
            }
            ReplyOnUi(reqId, r);
        }
    }
}
