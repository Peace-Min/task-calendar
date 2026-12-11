using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  알림 종의 규칙(docs/NOTIFY-BELL.md 2~4절). DB 를 모르는 순수 함수만 둔다.
    // ================================================================================
    //  - 종류 이름은 NoticeKind 하나가 정하고, DB 글자와 바꾸는 곳은 NoticeKinds.ToDb, FromDb 둘뿐이다(2.1).
    //  - 표시 글자(12/8(화), 14:00~15:30, 매주 수요일)는 여기서 한 번 만들어 detail JSON 에 넣는다. 웹은 다시 계산하지 않는다(2.2, 3절).
    //  - 누가 무엇을 받는지(Plan)와 안 읽은 변경 합치기(Merge)도 여기 있다. SQL 은 NoticeDb.cs 가 맡는다.
    internal enum NoticeKind { PeAdded, PeRemoved, PeChanged, PeDeleted, Broadcast, Release }

    internal static class NoticeKinds
    {
        public static string ToDb(NoticeKind k) => k switch
        {
            NoticeKind.PeAdded => "pe_added",
            NoticeKind.PeRemoved => "pe_removed",
            NoticeKind.PeChanged => "pe_changed",
            NoticeKind.PeDeleted => "pe_deleted",
            NoticeKind.Broadcast => "broadcast",
            NoticeKind.Release => "release",   // 새 버전 알림(2.4). 받는 사람은 그 판으로 처음 켠 본인 하나
            _ => throw new ArgumentOutOfRangeException(nameof(k)),
        };

        //  모르는 글자는 null(2.3). 부르는 쪽은 행을 버리지 않고 kind 글자를 그대로 넘긴다.
        public static NoticeKind? FromDb(string? s) => s switch
        {
            "pe_added" => NoticeKind.PeAdded,
            "pe_removed" => NoticeKind.PeRemoved,
            "pe_changed" => NoticeKind.PeChanged,
            "pe_deleted" => NoticeKind.PeDeleted,
            "broadcast" => NoticeKind.Broadcast,
            "release" => NoticeKind.Release,
            _ => null,
        };
    }

    //  알림이 보는 일정 한 건의 모습(저장 전 또는 저장 뒤). 날짜는 YYYY-MM-DD, 시각은 HH:mm 또는 null(종일).
    internal sealed class NoticeEv
    {
        public uint EventId; public string EventUid = ""; public uint ProjectId; public string ProjectUid = ""; public string ProjectName = "";
        public string Title = ""; public string StartDate = ""; public string EndDate = "";
        public string? StartTime; public string? EndTime; public string Location = ""; public string? RecurFreq;
        public bool Deleted;
        public List<int> Members = new List<int>();   // 참여자 user_id(cal_project_event_member)
    }

    //  바뀐 칸 하나. From, To 는 화면 글, RawFrom, RawTo 는 합칠 때 견주는 원래 값.
    internal sealed class NoticeChange
    {
        public string F = ""; public string From = ""; public string To = ""; public string RawFrom = ""; public string RawTo = "";
    }

    //  한 번 저장에서 누가 무엇을 받나(2절 공통 규칙을 거친 뒤). 활성 사용자 거르기는 DB 에서 한다.
    internal sealed class NoticePlan
    {
        public List<int> Added = new List<int>();
        public List<int> Removed = new List<int>();
        public List<int> Changed = new List<int>();
        public List<int> Deleted = new List<int>();
        public List<NoticeChange> Changes = new List<NoticeChange>();
        public bool Empty => Added.Count == 0 && Removed.Count == 0 && Changed.Count == 0 && Deleted.Count == 0;
    }

    internal static class NoticeRules
    {
        public const int DetailVersion = 1;
        public const int HistMax = 20;          // detail.hist 상한(4절). 넘으면 오래된 것부터 버린다
        public const int TitleMax = 200;        // cal_notice.title_snap VARCHAR(200)
        public const int BroadcastBodyMax = 4000;
        public static readonly string[] FieldOrder = { "date", "time", "title", "place" };

        private static readonly string[] Dow = { "일", "월", "화", "수", "목", "금", "토" };

        internal static readonly JsonSerializerOptions JsonOpt = new JsonSerializerOptions
        {
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,   // 한글을 사람이 읽을 수 있게 둔다(Workbench)
        };

        // ── 표시 글자 ────────────────────────────────────────────────────────────
        private static DateTime D(string ymd) => DateTime.ParseExact(ymd, "yyyy-MM-dd", CultureInfo.InvariantCulture);

        //  12/5
        public static string Md(string ymd) { var d = D(ymd); return d.Month.ToString(CultureInfo.InvariantCulture) + "/" + d.Day.ToString(CultureInfo.InvariantCulture); }

        //  12/8(화)
        public static string MdDow(string ymd) => Md(ymd) + "(" + Dow[(int)D(ymd).DayOfWeek] + ")";

        //  날짜 칸의 비교 글(3절): 12/5, 여러 날이면 12/5~12/6
        public static string DateRange(string start, string end) => end.Length == 0 || end == start ? Md(start) : Md(start) + "~" + Md(end);

        //  snap.date: 12/8(화), 여러 날이면 12/5(금)~12/6(토)
        public static string DateRangeDow(string start, string end) => end.Length == 0 || end == start ? MdDow(start) : MdDow(start) + "~" + MdDow(end);

        //  시각 칸의 비교 글: 14:00~15:30, 시각이 없으면 종일
        public static string TimeRange(string? st, string? et) => st == null ? "종일" : st + "~" + (et ?? "");

        public static string Place(string loc) => loc.Length == 0 ? "없음" : loc;

        //  반복 이름(웹 pcRecurName 과 같은 글): 매주 수요일, 매월 8일. 반복이 아니면 빈 글.
        public static string RepeatName(string? freq, string start)
        {
            if (freq == "weekly") return "매주 " + Dow[(int)D(start).DayOfWeek] + "요일";
            if (freq == "monthly") return "매월 " + D(start).Day.ToString(CultureInfo.InvariantCulture) + "일";
            return "";
        }

        // ── 끝난 일정(2절) ────────────────────────────────────────────────────────
        //  마지막 날이 오늘보다 앞이면 끝났다. 회차(occ)는 그 날짜로 본다. 반복 전체는 끝이 없다.
        public static bool Ended(NoticeEv? e, string? occ, DateTime today)
        {
            if (e == null) return true;   // 없는 쪽은 판정에 끼지 않게 '끝남' 으로 둔다(둘 다 끝났을 때만 거른다)
            string last;
            if (occ != null) last = occ;
            else if (e.RecurFreq != null) return false;
            else last = e.EndDate.Length > 0 ? e.EndDate : e.StartDate;
            return D(last) < today.Date;
        }

        // ── 바뀐 칸(3절) ─────────────────────────────────────────────────────────
        //  날짜, 시각(종일 전환 포함), 제목, 장소 넷만. 메모, 결과, 반복 규칙은 보지 않는다.
        public static List<NoticeChange> Diff(NoticeEv a, NoticeEv b)
        {
            var l = new List<NoticeChange>();
            string ad = a.StartDate + "|" + a.EndDate, bd = b.StartDate + "|" + b.EndDate;
            if (ad != bd) l.Add(new NoticeChange { F = "date", From = DateRange(a.StartDate, a.EndDate), To = DateRange(b.StartDate, b.EndDate), RawFrom = ad, RawTo = bd });
            string at = (a.StartTime ?? "") + "|" + (a.EndTime ?? ""), bt = (b.StartTime ?? "") + "|" + (b.EndTime ?? "");
            if (at != bt) l.Add(new NoticeChange { F = "time", From = TimeRange(a.StartTime, a.EndTime), To = TimeRange(b.StartTime, b.EndTime), RawFrom = at, RawTo = bt });
            if (!string.Equals(a.Title, b.Title, StringComparison.Ordinal)) l.Add(new NoticeChange { F = "title", From = a.Title, To = b.Title, RawFrom = a.Title, RawTo = b.Title });
            if (!string.Equals(a.Location, b.Location, StringComparison.Ordinal)) l.Add(new NoticeChange { F = "place", From = Place(a.Location), To = Place(b.Location), RawFrom = a.Location, RawTo = b.Location });
            return l;
        }

        // ── 누가 받나(2절) ───────────────────────────────────────────────────────
        //  before null = 새 일정, after.Deleted 또는 occ = 삭제. 고친 사람 자신은 늘 뺀다.
        //  저장 전과 뒤 둘 다 끝난 일정이면 아무도 받지 않는다(지난 일정을 앞으로 옮기면 알린다).
        public static NoticePlan Plan(NoticeEv? before, NoticeEv after, string? occDeleted, int actorId, DateTime today)
        {
            var p = new NoticePlan();
            if (Ended(before, occDeleted, today) && Ended(after, occDeleted, today)) return p;
            var bm = new HashSet<int>(before?.Members ?? new List<int>());
            var am = new HashSet<int>(after.Members);
            if (occDeleted != null || (after.Deleted && before != null && !before.Deleted))
            {
                //  지울 때의 참여자 전원(일정 행은 지워도 참여자 줄은 남는다)
                foreach (int u in bm) if (u != actorId) p.Deleted.Add(u);
                p.Deleted.Sort();
                return p;
            }
            if (after.Deleted) return p;
            foreach (int u in am) if (u != actorId && !bm.Contains(u)) p.Added.Add(u);
            foreach (int u in bm) if (u != actorId && !am.Contains(u)) p.Removed.Add(u);
            if (before != null)
            {
                p.Changes = Diff(before, after);
                if (p.Changes.Count > 0)
                    foreach (int u in am) if (u != actorId && bm.Contains(u)) p.Changed.Add(u);
            }
            p.Added.Sort(); p.Removed.Sort(); p.Changed.Sort();
            return p;
        }

        // ── detail JSON(2.2) ─────────────────────────────────────────────────────
        //  snap: 알림을 만든 때의 일정 모습. occ 가 있으면 그 회차 날짜로 그린다.
        public static JsonObject Snap(NoticeEv e, string? occ)
        {
            bool allDay = e.StartTime == null;
            string date = occ != null ? MdDow(occ) : DateRangeDow(e.StartDate, e.EndDate);
            return new JsonObject
            {
                ["title"] = e.Title,
                ["projectId"] = e.ProjectId,
                ["projectName"] = e.ProjectName,
                ["date"] = date,
                ["start"] = allDay ? "" : e.StartTime,
                ["end"] = allDay ? "" : e.EndTime,
                ["allDay"] = allDay,
                ["place"] = e.Location,
                ["occDate"] = occ,
                ["repeatName"] = RepeatName(e.RecurFreq, e.StartDate),
                //  덧붙임(웹이 달력으로 옮길 때 쓴다. 읽는 쪽은 모르는 키를 무시한다)
                ["projectUid"] = e.ProjectUid,
                ["eventUid"] = e.EventUid,
                ["startDate"] = occ ?? e.StartDate,
                ["endDate"] = occ ?? e.EndDate,
            };
        }

        public static string SnapDetail(NoticeEv e, string? occ) =>
            new JsonObject { ["v"] = DetailVersion, ["snap"] = Snap(e, occ) }.ToJsonString(JsonOpt);

        public static string BroadcastDetail(string body) =>
            new JsonObject { ["v"] = DetailVersion, ["body"] = body }.ToJsonString(JsonOpt);

        //  새 버전 알림(2.4): { v, version }. 내용(핵심과 그 외)은 웹이 앱에 든 패치노트(#patchModal)에서 그 판을 찾아 그린다
        public static string ReleaseDetail(string version) =>
            new JsonObject { ["v"] = DetailVersion, ["version"] = version }.ToJsonString(JsonOpt);

        private static JsonArray ChangesJson(List<NoticeChange> cs, bool raw)
        {
            var a = new JsonArray();
            foreach (var c in cs)
            {
                var o = new JsonObject { ["f"] = c.F, ["from"] = c.From, ["to"] = c.To };
                if (raw) { o["rawFrom"] = c.RawFrom; o["rawTo"] = c.RawTo; }
                a.Add(o);
            }
            return a;
        }

        private static JsonObject HistItem(string atIso, int actorId, string actorName, List<NoticeChange> cs) => new JsonObject
        {
            ["at"] = atIso, ["actorId"] = actorId, ["actor"] = actorName, ["changes"] = ChangesJson(cs, raw: false),
        };

        //  처음 만드는 변경 알림의 detail
        public static string NewChangedDetail(NoticeEv after, List<NoticeChange> cs, string atIso, int actorId, string actorName) =>
            new JsonObject
            {
                ["v"] = DetailVersion,
                ["snap"] = Snap(after, null),
                ["changes"] = ChangesJson(cs, raw: true),
                ["hist"] = new JsonArray { HistItem(atIso, actorId, actorName, cs) },
                ["n"] = 1,
                ["actorIds"] = new JsonArray { actorId },
            }.ToJsonString(JsonOpt);

        //  합친 결과. Detail null = 칸이 모두 원래대로 돌아와 줄을 지운다(4절).
        internal sealed class MergeResult { public string? Detail; public int ActorExtra; }

        //  안 읽은 변경 줄(oldDetail)에 이번 변경을 합친다: 칸마다 처음 값은 두고 최신 값으로 바꾼다. 같아지면 그 칸을 뺀다.
        //  hist 끝에 이번 회를 붙이고 20 개를 넘으면 앞에서 버린다. n 은 합친 횟수, actorIds 는 고친 사람들(마지막이 끝).
        public static MergeResult Merge(string oldDetail, NoticeEv after, List<NoticeChange> cs, string atIso, int actorId, string actorName)
        {
            JsonObject old;
            try { old = JsonNode.Parse(oldDetail) as JsonObject ?? new JsonObject(); }
            catch (JsonException) { old = new JsonObject(); }

            //  지금까지 합친 칸(처음 값 → 최신 값)
            var merged = new Dictionary<string, NoticeChange>(StringComparer.Ordinal);
            if (old["changes"] is JsonArray oc)
                foreach (var n in oc)
                {
                    if (n is not JsonObject o) continue;
                    string f = S(o, "f");
                    if (Array.IndexOf(FieldOrder, f) < 0) continue;
                    merged[f] = new NoticeChange { F = f, From = S(o, "from"), To = S(o, "to"), RawFrom = S(o, "rawFrom"), RawTo = S(o, "rawTo") };
                }
            foreach (var c in cs)
            {
                if (merged.TryGetValue(c.F, out var m)) { m.To = c.To; m.RawTo = c.RawTo; }
                else merged[c.F] = new NoticeChange { F = c.F, From = c.From, To = c.To, RawFrom = c.RawFrom, RawTo = c.RawTo };
            }
            var list = new List<NoticeChange>();
            foreach (var f in FieldOrder)
                if (merged.TryGetValue(f, out var m) && !string.Equals(m.RawFrom, m.RawTo, StringComparison.Ordinal)) list.Add(m);
            if (list.Count == 0) return new MergeResult { Detail = null };

            var hist = old["hist"] is JsonArray oh ? (JsonArray)oh.DeepClone() : new JsonArray();
            hist.Add(HistItem(atIso, actorId, actorName, cs));
            while (hist.Count > HistMax) hist.RemoveAt(0);

            var ids = new List<int>();
            if (old["actorIds"] is JsonArray oa)
                foreach (var n in oa) { if (n is JsonValue v && v.TryGetValue<int>(out int x)) ids.Add(x); }
            ids.Remove(actorId);
            ids.Add(actorId);

            int count = 1;
            if (old["n"] is JsonValue nv && nv.TryGetValue<int>(out int oldN) && oldN > 0) count = oldN;
            var actorArr = new JsonArray();
            foreach (int x in ids) actorArr.Add(x);

            var d = new JsonObject
            {
                ["v"] = DetailVersion,
                ["snap"] = Snap(after, null),
                ["changes"] = ChangesJson(list, raw: true),
                ["hist"] = hist,
                ["n"] = count + 1,
                ["actorIds"] = actorArr,
            };
            return new MergeResult { Detail = d.ToJsonString(JsonOpt), ActorExtra = Math.Max(0, ids.Count - 1) };
        }

        private static string S(JsonObject o, string k) =>
            o[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";

        //  제목 자르기(title_snap VARCHAR(200)). 일정 제목 상한이 더 짧아 보통 닿지 않는다.
        public static string Clip(string s, int max)
        {
            if (ProjectCalendarDb.CountChars(s) <= max) return s;
            var sb = new System.Text.StringBuilder();
            int n = 0;
            for (int i = 0; i < s.Length && n < max; i++)
            {
                sb.Append(s[i]);
                if (char.IsHighSurrogate(s[i]) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1])) sb.Append(s[++i]);
                n++;
            }
            return sb.ToString();
        }
    }
}
