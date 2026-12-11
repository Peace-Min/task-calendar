using System;
using System.Collections.Generic;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  알림 종 명령 열의 배선(docs/NOTIFY-BELL.md 6절)
    // ================================================================================
    //  OnWebMessage 의 스위치가 부른다. noticeCount, noticeList, noticeGet, noticeRead, noticeReadAll, noticeDelete, noticeDeleteAll, noticeReleaseEnsure(새 버전 알림, 2.4) 는 메인 창 전용이다.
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

        // ============ 카드뷰(docs/NOTICE-DELIVERY.md 2, 4) ============
        //  웹이 언제 무엇을 보일지 정하고, 호스트는 카드 창만 그린다. noticeCard, noticeCardClose 는 메인 창 웹에서 온 것만 받는다
        //  (OnWebMessage 가 따로 뜨는 창의 것을 버린다. 어느 창의 허용 목록에도 넣지 않는다).
        //  카드는 한 장이다. 있으면 같은 창의 내용을 바꾸고 다시 깜빡인다. 자리는 미리알림 카드와 같은 공용 쌓기(CardStack)다.
        private NoticeCardWindow? _noticeCard;

        private const string NoticeTagBgDefault = "#f1e4d3", NoticeTagFgDefault = "#8a5a2b";
        private static readonly Regex NoticeHexColor = new(@"^#[0-9a-fA-F]{6}$", RegexOptions.CultureInvariant);

        //  색은 '#rrggbb' 만 받는다. 아니면 기본색.
        internal static string NoticeColor(string? s, string fallback) => s != null && NoticeHexColor.IsMatch(s) ? s : fallback;

        //  웹이 보낸 글자를 방어적으로 자른다. 줄바꿈과 제어 문자는 공백으로(카드의 줄 수가 고정이다).
        internal static string NoticeClip(string? s, int max)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new StringBuilder(Math.Min(s.Length, max));
            foreach (char ch in s)
            {
                if (sb.Length >= max) break;
                sb.Append(char.IsControl(ch) ? ' ' : ch);
            }
            return sb.ToString().Trim();
        }

        internal static NoticeCardData ParseNoticeCard(JsonElement c)
        {
            static string S(JsonElement o, string k) => o.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : "";
            return new NoticeCardData
            {
                Key = NoticeClip(S(c, "key"), 100),
                Tag = NoticeClip(S(c, "tag"), 20),
                TagBg = NoticeColor(S(c, "tagBg"), NoticeTagBgDefault),
                TagFg = NoticeColor(S(c, "tagFg"), NoticeTagFgDefault),
                Title = NoticeClip(S(c, "title"), 200),
                Line2 = NoticeClip(S(c, "line2"), 200),
                Line3 = NoticeClip(S(c, "line3"), 200),
                At = NoticeClip(S(c, "at"), 20),
                Multi = c.TryGetProperty("multi", out var m) && m.ValueKind == JsonValueKind.True,
            };
        }

        //  cmd "noticeCard": { card:{ key, tag, tagBg, tagFg, title, line2, line3, at, multi }, theme }
        private void NoticeCardShow(JsonDocument doc)
        {
            try
            {
                var root = doc.RootElement;
                if (!root.TryGetProperty("card", out var c) || c.ValueKind != JsonValueKind.Object) { Log("noticeCard 거부: card 없음"); return; }
                var data = ParseNoticeCard(c);
                if (data.Key.Length == 0) { Log("noticeCard 거부: key 없음"); return; }
                string theme = root.TryGetProperty("theme", out var th) && th.ValueKind == JsonValueKind.String ? (th.GetString() ?? "") : _remTheme;
                var pal = CardWindowBase.Palette(theme);
                if (_noticeCard != null && _noticeCard.Alive)
                {
                    _noticeCard.UpdateCard(data, pal);
                    Log("알림 카드 갱신: " + data.Key);
                }
                else
                {
                    _noticeCard = new NoticeCardWindow(data, pal, NoticeCardAction);
                    _noticeCard.ShowCard();   // 공용 쌓기의 맨 위
                    Log("알림 카드 띄움: " + data.Key);
                }
            }
            catch (Exception ex) { Log("알림 카드 예외: " + ex.Message); }
        }

        //  cmd "noticeCardClose", 계정 전환, 앱 종료. 있으면 닫는다(나머지 카드는 CardStack 이 내린다).
        private void NoticeCardClose(string why)
        {
            var w = _noticeCard;
            _noticeCard = null;
            if (w == null || !w.Alive) return;
            try { w.CloseQuiet(); } catch { }
            Log("알림 카드 닫음(" + why + ")");
        }

        //  카드 단추. 보기 = 메인 창을 보이고 앞으로(트레이에 숨어 있어도) 한 뒤 카드를 닫고 웹에 'open'.
        //  확인과 ✕ = 카드만 닫고 웹에 'ack'. key 는 JsonSerializer 로 JS 문자열을 만든다(주입 방지).
        private void NoticeCardAction(string act, string key)
        {
            bool open = act == "open";
            if (open) { ShowFromTray(); SummonToFront(); }   // 트레이 복원과 같은 길로 보인 뒤 앞으로(위젯 모드도)
            NoticeCardClose(open ? "보기" : "확인");
            JsCall("window.ntCardAction && window.ntCardAction(" + (open ? "'open'" : "'ack'") + ", " + JsonSerializer.Serialize(key) + ")");
        }
    }
}
