using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using MySqlConnector;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  알림 종의 SQL(docs/NOTIFY-BELL.md 4~6절, 구조 25 의 cal_notice, cal_notice_recv)
    // ================================================================================
    //  ProjectCalendarDb 의 나머지 조각이다(partial). 연결, 신원, 관문 커밋, 읽기 판정을 그대로 쓴다.
    //  ★ 일정 알림은 일정 저장(projectCalendarSave, Patch, Delete)과 **같은 트랜잭션** 안에서 만든다(NoticeApplyAsync).
    //    커밋(CommitWithGateAsync) 앞에서 부르므로 알림 쓰기가 실패하면 저장도 함께 되돌아간다(알림 없이 저장되는 일이 없다).
    //  ★ 이 표들의 DELETE 는 합친 변경 줄과 삭제가 대신하는 안 읽은 변경 줄을 지우는 것뿐이고 늘 notice_id 로 가린다.
    //    받음 줄(cal_notice_recv)은 사건 FK CASCADE 로 함께 지워진다. 계정 영구 삭제(ProjectDb.DeleteTrashAsync)는 그 사람의 받음 줄을 부속 표로 먼저 지운다.
    //  ★ 명령 일곱의 회신은 평평하다: 성공 { ok: true, ... }, 실패 { ok: false, error: { kind, message } }.
    internal sealed partial class ProjectCalendarDb
    {
        internal static class NoticeLimits
        {
            public const int ListPage = 30;      // noticeList 한 번에 30건
            public const int CountMax = 100;     // noticeCount 는 100 까지 센다
            public const int WindowDays = 90;    // 화면은 90일(5.3)
            public const int BroadcastList = 100;
        }

        internal const string MsgNoticeGone = "없는 알림입니다.";
        //  noticeGet 의 "그 알림이 없다"(합쳐 지워졌거나 일정 삭제가 대신함). 웹은 이 kind 를 보면 토스트 없이 그 줄을 빼고 다음 줄을 고른다
        internal const string KindNoticeGone = "gone";
        internal const string MsgAdminOnly = "전체 메시지는 관리자만 보낼 수 있습니다.";

        // ================================================================================
        //  저장 트랜잭션 안: 이번 저장으로 생길 알림을 쓴다. 받은 사람 수를 돌려준다(회신의 notified)
        // ================================================================================
        //  before null = 새 일정. occDeleted = 반복 일정의 이 날짜만 삭제. after.Deleted = 일정 삭제.
        private static async Task<int> NoticeApplyAsync(MySqlConnection conn, MySqlTransaction tx, Me me, Proj proj,
            Ev? before, Ev after, string? occDeleted, string now, CancellationToken ct)
        {
            var b = before == null ? null : ToNoticeEv(before, proj);
            var a = ToNoticeEv(after, proj);
            var plan = NoticeRules.Plan(b, a, occDeleted, me.UserId, DateTime.Now.Date);
            if (plan.Empty) return 0;

            //  비활성 사용자에게는 보내지 않는다(2절)
            var all = new List<int>();
            all.AddRange(plan.Added); all.AddRange(plan.Removed); all.AddRange(plan.Changed); all.AddRange(plan.Deleted);
            var active = await ActiveUsersAsync(conn, tx, all, ct);
            plan.Added.RemoveAll(u => !active.Contains(u));
            plan.Removed.RemoveAll(u => !active.Contains(u));
            plan.Changed.RemoveAll(u => !active.Contains(u));
            plan.Deleted.RemoveAll(u => !active.Contains(u));

            int n = 0;
            string title = NoticeRules.Clip(after.F.Title, NoticeRules.TitleMax);
            if (plan.Added.Count > 0)
                n += await InsertNoticeAsync(conn, tx, NoticeKind.PeAdded, me.UserId, "pevent", after.EventId, null, proj.Id, title,
                    NoticeRules.SnapDetail(a, null), plan.Added, now, ct);
            if (plan.Removed.Count > 0)
                n += await InsertNoticeAsync(conn, tx, NoticeKind.PeRemoved, me.UserId, "pevent", after.EventId, null, proj.Id, title,
                    NoticeRules.SnapDetail(a, null), plan.Removed, now, ct);
            if (plan.Deleted.Count > 0)
            {
                //  일정 전체 삭제는 받는 사람의 안 읽은 변경 줄을 지우고 삭제 한 줄만 남긴다(4절). 이 날짜만 삭제는 전체 변경 줄을 두고 더한다.
                if (occDeleted == null) await DropUnreadChangedAsync(conn, tx, after.EventId, plan.Deleted, ct);
                n += await InsertNoticeAsync(conn, tx, NoticeKind.PeDeleted, me.UserId, "pevent", after.EventId, occDeleted, proj.Id,
                    NoticeRules.Clip(before!.F.Title, NoticeRules.TitleMax), NoticeRules.SnapDetail(b!, occDeleted), plan.Deleted, now, ct);
            }
            if (plan.Changed.Count > 0)
            {
                string atIso = Iso(DateTime.ParseExact(now, "yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture));
                foreach (int u in plan.Changed)
                    if (await UpsertChangedAsync(conn, tx, u, me, after.EventId, proj.Id, title, a, plan.Changes, atIso, now, ct)) n++;
            }
            return n;
        }

        private static NoticeEv ToNoticeEv(Ev e, Proj p) => new NoticeEv
        {
            EventId = e.EventId, EventUid = e.Uid, ProjectId = p.Id, ProjectUid = p.Uid, ProjectName = p.Display,
            Title = e.F.Title, StartDate = e.F.StartDate, EndDate = e.F.EndDate, StartTime = e.F.StartTime, EndTime = e.F.EndTime,
            Location = e.F.Location, RecurFreq = e.F.RecurFreq, Deleted = e.Deleted,
            Members = e.Members.ConvertAll(m => m.UserId),
        };

        private static async Task<HashSet<int>> ActiveUsersAsync(MySqlConnection conn, MySqlTransaction tx, List<int> ids, CancellationToken ct)
        {
            var set = new HashSet<int>();
            if (ids.Count == 0) return set;
            var (inSql, inPs) = InList("@u", ids.ConvertAll(x => (object)x));
            await using var cmd = new MySqlCommand("SELECT user_id FROM app_user WHERE is_active = 1 AND user_id IN (" + inSql + ")", conn, tx);
            foreach (var (k, v) in inPs) cmd.Parameters.AddWithValue(k, v);
            await using var rd = await cmd.ExecuteReaderAsync(ct);
            while (await rd.ReadAsync(ct)) set.Add(Convert.ToInt32(rd["user_id"], CultureInfo.InvariantCulture));
            return set;
        }

        //  사건 한 줄과 받음 여러 줄. 받은 사람 수를 돌려준다.
        private static async Task<int> InsertNoticeAsync(MySqlConnection conn, MySqlTransaction tx, NoticeKind kind, int actorId,
            string targetType, uint targetId, string? occDate, uint? projectId, string title, string detail, List<int> receivers,
            string now, CancellationToken ct)
        {
            long id = await InsertNoticeRowAsync(conn, tx, kind, actorId, targetType, targetId, occDate, projectId, title, detail, now, ct);
            return await InsertRecvAsync(conn, tx, id, receivers, now, ct);
        }

        private static async Task<long> InsertNoticeRowAsync(MySqlConnection conn, MySqlTransaction tx, NoticeKind kind, int actorId,
            string targetType, uint targetId, string? occDate, uint? projectId, string title, string detail, string now, CancellationToken ct)
        {
            await using var cmd = new MySqlCommand(
                "INSERT INTO cal_notice (kind, actor_user_id, target_type, target_id, occ_date, project_id, title_snap, detail, actor_extra, created_at, updated_at) " +
                "VALUES (@k, @a, @tt, @ti, @od, @p, @t, @d, 0, @now, @now)", conn, tx);
            cmd.Parameters.AddWithValue("@k", NoticeKinds.ToDb(kind));
            cmd.Parameters.AddWithValue("@a", actorId);
            cmd.Parameters.AddWithValue("@tt", targetType);
            cmd.Parameters.AddWithValue("@ti", targetId);
            cmd.Parameters.AddWithValue("@od", (object?)occDate ?? DBNull.Value);
            cmd.Parameters.AddWithValue("@p", projectId.HasValue ? (object)projectId.Value : DBNull.Value);
            cmd.Parameters.AddWithValue("@t", title);
            cmd.Parameters.AddWithValue("@d", detail);
            cmd.Parameters.AddWithValue("@now", now);
            await cmd.ExecuteNonQueryAsync(ct);
            return cmd.LastInsertedId;
        }

        private static async Task<int> InsertRecvAsync(MySqlConnection conn, MySqlTransaction tx, long noticeId, List<int> receivers, string now, CancellationToken ct)
        {
            if (receivers.Count == 0) return 0;
            var rows = new List<string>(receivers.Count);
            var ps = new List<(string, object?)> { P("@n", noticeId), P("@now", now) };
            for (int i = 0; i < receivers.Count; i++)
            {
                string k = "@r" + i.ToString(CultureInfo.InvariantCulture);
                rows.Add("(" + k + ", @n, NULL, @now)");
                ps.Add((k, receivers[i]));
            }
            return await Exec(conn, tx, "INSERT INTO cal_notice_recv (user_id, notice_id, read_at, created_at) VALUES " + string.Join(", ", rows), ct, ps);
        }

        //  받는 사람들의 이 일정 안 읽은 변경 줄을 지운다(일정 삭제가 대신한다). 변경 줄은 받는 사람마다 한 행이라 사건째 지운다.
        //  두 잠금 SELECT(여기와 UpsertChangedAsync)는 STRAIGHT_JOIN 으로 늘 cal_notice 부터 읽는다. 순서를 옵티마이저에 맡기면
        //  참여자가 겹치는 두 일정을 동시에 저장할 때 서로 반대 순서로 잠가 교착(1213)이 날 수 있다(NOTIFY-DB-REVIEW-1204).
        private static async Task DropUnreadChangedAsync(MySqlConnection conn, MySqlTransaction tx, uint eventId, List<int> users, CancellationToken ct)
        {
            var ids = new List<object>();
            var (inSql, inPs) = InList("@u", users.ConvertAll(x => (object)x));
            await using (var cmd = new MySqlCommand(
                "SELECT n.notice_id FROM cal_notice n STRAIGHT_JOIN cal_notice_recv r ON r.notice_id = n.notice_id " +
                "WHERE n.kind='pe_changed' AND n.target_type='pevent' AND n.target_id=@e AND r.read_at IS NULL AND r.user_id IN (" + inSql + ") " +
                "FOR UPDATE", conn, tx))
            {
                cmd.Parameters.AddWithValue("@e", eventId);
                foreach (var (k, v) in inPs) cmd.Parameters.AddWithValue(k, v);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct)) ids.Add(Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture));
            }
            if (ids.Count == 0) return;
            var (idSql, idPs) = InList("@x", ids);
            var ps = new List<(string, object?)>();
            foreach (var (k, v) in idPs) ps.Add((k, v));
            await Exec(conn, tx, "DELETE FROM cal_notice WHERE notice_id IN (" + idSql + ") AND kind='pe_changed'", ct, ps);
        }

        //  변경 알림 한 사람: 안 읽은 같은 일정 변경 줄이 있으면 합치고(4절), 없으면 새로 만든다.
        //  합쳐서 모든 칸이 원래대로 돌아오면 그 줄을 지운다(받은 것으로 세지 않는다).
        private static async Task<bool> UpsertChangedAsync(MySqlConnection conn, MySqlTransaction tx, int userId, Me me, uint eventId, uint projectId,
            string title, NoticeEv after, List<NoticeChange> changes, string atIso, string now, CancellationToken ct)
        {
            long found = 0;
            string oldDetail = "";
            await using (var cmd = new MySqlCommand(
                "SELECT n.notice_id, n.detail FROM cal_notice n STRAIGHT_JOIN cal_notice_recv r ON r.notice_id = n.notice_id " +
                "WHERE r.user_id=@u AND r.read_at IS NULL AND n.kind='pe_changed' AND n.target_type='pevent' AND n.target_id=@e " +
                "ORDER BY n.notice_id DESC LIMIT 1 FOR UPDATE", conn, tx))
            {
                cmd.Parameters.AddWithValue("@u", userId);
                cmd.Parameters.AddWithValue("@e", eventId);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                if (await rd.ReadAsync(ct)) { found = Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture); oldDetail = Str(rd, "detail"); }
            }
            if (found == 0)
            {
                string detail = NoticeRules.NewChangedDetail(after, changes, atIso, me.UserId, me.Name);
                await InsertNoticeAsync(conn, tx, NoticeKind.PeChanged, me.UserId, "pevent", eventId, null, projectId, title, detail,
                    new List<int> { userId }, now, ct);
                return true;
            }
            var m = NoticeRules.Merge(oldDetail, after, changes, atIso, me.UserId, me.Name);
            if (m.Detail == null)
            {
                await Exec(conn, tx, "DELETE FROM cal_notice WHERE notice_id=@n AND kind='pe_changed'", ct, P("@n", found));
                return false;
            }
            await Exec(conn, tx,
                "UPDATE cal_notice SET detail=@d, actor_user_id=@a, actor_extra=@x, title_snap=@t, updated_at=@now WHERE notice_id=@n", ct,
                P("@d", m.Detail), P("@a", me.UserId), P("@x", Math.Min(m.ActorExtra, ushort.MaxValue)), P("@t", title), P("@now", now), P("@n", found));
            //  받은 시각을 올려 목록 맨 위로(4절)
            await Exec(conn, tx, "UPDATE cal_notice_recv SET created_at=@now WHERE user_id=@u AND notice_id=@n", ct,
                P("@now", now), P("@u", userId), P("@n", found));
            return true;
        }

        // ================================================================================
        //  명령 열(6절): noticeCount, noticeList, noticeGet, noticeRead, noticeReadAll, noticeDelete, noticeDeleteAll, noticeReleaseEnsure, broadcastSend, broadcastList
        // ================================================================================
        public async Task<Dictionary<string, object?>> HandleNoticeAsync(string cmd, string rawJson)
        {
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrEmpty(rawJson) ? "{}" : rawJson);
                var q = doc.RootElement;
                if (q.ValueKind != JsonValueKind.Object) throw new PcFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
                //  전체 메시지 보내기는 활성 사용자 전원의 받음 줄을 쓰므로 조금 더 기다린다(웹 hostRequest 는 그보다 긴 60초)
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(cmd == "broadcastSend" ? 40 : 20));
                var ct = cts.Token;
                var r = cmd switch
                {
                    "noticeCount" => await NoticeCountAsync(ct),
                    "noticeList" => await NoticeListAsync(q, ct),
                    "noticeGet" => await NoticeGetAsync(q, ct),
                    "noticeRead" => await NoticeReadAsync(q, ct),
                    "noticeReadAll" => await NoticeReadAllAsync(q, ct),
                    "noticeDelete" => await NoticeDeleteAsync(q, ct),
                    "noticeDeleteAll" => await NoticeDeleteAllAsync(q, ct),
                    "noticeReleaseEnsure" => await NoticeReleaseEnsureAsync(ct),   // 인자를 읽지 않는다(판 번호는 이 실행 파일의 것)
                    "broadcastSend" => await BroadcastSendAsync(q, ct),
                    "broadcastList" => await BroadcastListAsync(ct),
                    _ => throw new PcFail(Kind.Invalid, "알 수 없는 요청입니다."),
                };
                r["ok"] = true;
                return r;
            }
            catch (PcFail f)
            {
                _log("알림 " + cmd + " 거부(" + f.Kind + "): " + f.Message);
                return NoticeFail(f.Kind, f.Message);
            }
            catch (JsonException)
            {
                return NoticeFail(Kind.Invalid, "요청 형식이 잘못되었습니다.");
            }
            catch (DbGateException gx)
            {
                _log("알림 " + cmd + " 관문 차단: " + gx.Message);
                return NoticeFail(DbErrorKind.Gate, DbErrors.ConnMessage(DbErrorKind.Gate));
            }
            catch (Exception ex)
            {
                var (kind, detail) = DbErrors.Observe(ex, _log);
                int n = DbErrors.Number(ex);
                _log("알림 " + cmd + " 실패(" + kind + ", " + n + "): " + detail);
                string msg = (n == 1205 || n == 1213) ? MsgBusy : DbErrors.ConnMessage(kind);
                return NoticeFail(kind, msg);
            }
        }

        internal static Dictionary<string, object?> NoticeFail(string kind, string message) => new Dictionary<string, object?>
        {
            ["ok"] = false, ["error"] = new Dictionary<string, object?> { ["kind"] = kind, ["message"] = message },
        };

        private static string NoticeSince() => DateTime.UtcNow.AddDays(-NoticeLimits.WindowDays).ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture);

        //  noticeCount: {} → { unread, top }. 90일 안의 안 읽은 받음을 100 까지 센다(배지는 9+ 라 그 위는 필요 없다).
        //  top = 가장 최근의 안 읽은 받음 { id, at }(받은 시각, 같으면 notice_id 큰 것), 없으면 null. 수가 그대로여도 새로 온 것을 알리는 표지다:
        //  일정 삭제가 안 읽은 변경 줄을 대신하면(한 트랜잭션) 수는 같고 top 이 새 삭제 줄이 된다. 합치기도 받은 시각을 올려 top 이 바뀐다.
        private async Task<Dictionary<string, object?>> NoticeCountAsync(CancellationToken ct)
        {
            string login = SessionLoginId();
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await IdentityAsync(conn, null, login, ct);
            string since = NoticeSince();
            long n;
            await using (var cmd = new MySqlCommand(
                "SELECT COUNT(*) FROM (SELECT 1 FROM cal_notice_recv r WHERE r.user_id=@me AND r.read_at IS NULL AND r.created_at >= @since LIMIT " +
                NoticeLimits.CountMax.ToString(CultureInfo.InvariantCulture) + ") x", conn))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@since", since);
                n = Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture);
            }
            object? top = null;
            await using (var cmd = new MySqlCommand(
                "SELECT r.notice_id, r.created_at FROM cal_notice_recv r WHERE r.user_id=@me AND r.read_at IS NULL AND r.created_at >= @since " +
                "ORDER BY r.created_at DESC, r.notice_id DESC LIMIT 1", conn))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@since", since);
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                if (await rd.ReadAsync(ct))
                    top = new Dictionary<string, object?>
                    {
                        ["id"] = Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture),
                        ["at"] = Iso((DateTime)rd["created_at"]),
                    };
            }
            return new Dictionary<string, object?> { ["unread"] = n, ["top"] = top };
        }

        //  목록 한 줄의 SQL. 받은 시각(r.created_at)이 목록 순서와 90일 판정이다. 과제 이름은 지금 이름(없으면 detail.snap).
        //  표시 이름(구조 26, docs/SAME-NAME-IDENT.md 4절)은 snap 에 넣지 않고 지금 값을 따로 싣는다(고치면 지난 알림도 지금 값으로 보인다).
        private const string NoticeRowSql =
            "SELECT n.notice_id, n.kind, n.actor_user_id, IFNULL(u.name, '') AS actor_name, n.actor_extra, n.target_type, n.target_id, " +
            "DATE_FORMAT(n.occ_date, '%Y-%m-%d') AS occ, n.project_id, IFNULL(NULLIF(p.common_name, ''), IFNULL(p.project_name, '')) AS pname, IFNULL(p.ident_name, '') AS pident, " +
            "n.title_snap, n.detail, r.created_at AS recv_at, r.read_at, " +
            "CASE WHEN n.target_type <> 'pevent' THEN 0 " +
            "WHEN e.event_id IS NULL OR e.is_deleted = 1 THEN 1 " +
            "WHEN n.occ_date IS NOT NULL AND EXISTS (SELECT 1 FROM cal_project_event_except x WHERE x.event_id = n.target_id AND x.except_date = n.occ_date) THEN 1 " +
            "ELSE 0 END AS target_gone " +
            "FROM cal_notice_recv r JOIN cal_notice n ON n.notice_id = r.notice_id " +
            "LEFT JOIN app_user u ON u.user_id = n.actor_user_id " +
            "LEFT JOIN project p ON p.id = n.project_id " +
            "LEFT JOIN cal_project_event e ON n.target_type = 'pevent' AND e.event_id = n.target_id " +
            "WHERE r.user_id=@me ";

        private static Dictionary<string, object?> ReadNoticeRow(MySqlDataReader rd)
        {
            object? detail = null;
            string snapProject = "";
            string raw = Str(rd, "detail");
            if (raw.Length > 0)
            {
                try
                {
                    using var d = JsonDocument.Parse(raw);
                    detail = d.RootElement.Clone();
                    if (d.RootElement.ValueKind == JsonValueKind.Object && d.RootElement.TryGetProperty("snap", out var s) && s.ValueKind == JsonValueKind.Object
                        && s.TryGetProperty("projectName", out var pn) && pn.ValueKind == JsonValueKind.String) snapProject = pn.GetString() ?? "";
                }
                catch (JsonException) { detail = null; }   // 깨진 detail 도 줄은 넘긴다(제목만 그린다)
            }
            string live = Str(rd, "pname");
            int pi = rd.GetOrdinal("project_id");
            int ri = rd.GetOrdinal("read_at");
            return new Dictionary<string, object?>
            {
                ["id"] = Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture),
                ["kind"] = Str(rd, "kind"),   // 모르는 종류도 글자 그대로(2.3)
                ["actor"] = Str(rd, "actor_name"),
                ["actorId"] = Convert.ToInt32(rd["actor_user_id"], CultureInfo.InvariantCulture),
                ["actorExtra"] = Convert.ToInt32(rd["actor_extra"], CultureInfo.InvariantCulture),
                ["projectId"] = rd.IsDBNull(pi) ? null : Convert.ToInt64(rd.GetValue(pi), CultureInfo.InvariantCulture),
                ["projectName"] = live.Length > 0 ? live : snapProject,
                ["projectIdent"] = live.Length > 0 ? Str(rd, "pident") : "",   // 지금 표시 이름(과제가 없어 snap 이름을 쓰면 싣지 않는다)
                ["targetId"] = Convert.ToInt64(rd["target_id"], CultureInfo.InvariantCulture),
                ["occDate"] = NStr(rd, "occ"),
                ["title"] = Str(rd, "title_snap"),
                ["detail"] = detail,
                ["targetGone"] = Convert.ToInt32(rd["target_gone"], CultureInfo.InvariantCulture) == 1,
                ["createdAt"] = Iso((DateTime)rd["recv_at"]),
                ["readAt"] = rd.IsDBNull(ri) ? null : Iso((DateTime)rd.GetValue(ri)),
            };
        }

        //  noticeList: { beforeAt?, beforeId?, unreadOnly?: bool } → { rows, more }. 30건씩, 최근 받은 것부터.
        //  다음 쪽 커서는 웹이 앞 쪽 마지막 줄의 값으로 보낸다: beforeAt = 그 줄의 받은 시각(createdAt), beforeId = 그 줄의 id.
        //  값으로 받으므로 그 사이 커서 줄이 합쳐져 받은 시각이 올라가거나 지워져도 이어 읽기가 끊기지 않는다(합친 줄은 받은 시각이 올라가 id 순서가 아니다).
        //  옛 모양 { before: notice_id } 도 받는다(그 줄의 받은 시각을 서버가 찾는다. 없으면 빈 쪽).
        private async Task<Dictionary<string, object?>> NoticeListAsync(JsonElement q, CancellationToken ct)
        {
            var cur = OptCursor(q, "beforeAt", "beforeId");
            long? before = cur != null ? cur.Value.Id : OptNoticeId(q, "before");
            bool unreadOnly = q.TryGetProperty("unreadOnly", out var uo) && uo.ValueKind == JsonValueKind.True;
            string login = SessionLoginId();
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await IdentityAsync(conn, null, login, ct);

            object? cursorAt = cur?.At;
            if (before != null && cur == null)
            {
                await using var c = new MySqlCommand("SELECT created_at FROM cal_notice_recv WHERE user_id=@me AND notice_id=@b", conn);
                c.Parameters.AddWithValue("@me", me.UserId);
                c.Parameters.AddWithValue("@b", before.Value);
                cursorAt = await c.ExecuteScalarAsync(ct);
                if (cursorAt == null || cursorAt == DBNull.Value)
                    return new Dictionary<string, object?> { ["rows"] = new List<object>(), ["more"] = false };
            }
            string sql = NoticeRowSql + "AND r.created_at >= @since " + (unreadOnly ? "AND r.read_at IS NULL " : "") +
                (before != null ? "AND (r.created_at < @ca OR (r.created_at = @ca AND r.notice_id < @b)) " : "") +
                "ORDER BY r.created_at DESC, r.notice_id DESC LIMIT " + (NoticeLimits.ListPage + 1).ToString(CultureInfo.InvariantCulture);
            var rows = new List<object>();
            await using (var cmd = new MySqlCommand(sql, conn))
            {
                cmd.Parameters.AddWithValue("@me", me.UserId);
                cmd.Parameters.AddWithValue("@since", NoticeSince());
                if (before != null) { cmd.Parameters.AddWithValue("@ca", cursorAt!); cmd.Parameters.AddWithValue("@b", before.Value); }
                await using var rd = await cmd.ExecuteReaderAsync(ct);
                while (await rd.ReadAsync(ct)) rows.Add(ReadNoticeRow(rd));
            }
            bool more = rows.Count > NoticeLimits.ListPage;
            if (more) rows.RemoveAt(rows.Count - 1);
            //  첫 쪽에는 newest = 거르기와 상관없이 내 받음 가운데 가장 최근 { id, at }(같은 읽기 스냅샷). [모두 지우기]의 커서다:
            //  "목록을 읽을 때까지 온 내 알림 전부"(안 읽음 거르기여도 읽은 것까지, 2026-12-09 사용자 결정). 없으면 null
            if (before != null) return new Dictionary<string, object?> { ["rows"] = rows, ["more"] = more };
            object? newest = null;
            const string newestSql = "SELECT r.notice_id, r.created_at FROM cal_notice_recv r WHERE r.user_id=@me AND r.created_at >= @since " +
                "ORDER BY r.created_at DESC, r.notice_id DESC LIMIT 1";
            await using (var nc = new MySqlCommand(newestSql, conn))
            {
                nc.Parameters.AddWithValue("@me", me.UserId);
                nc.Parameters.AddWithValue("@since", NoticeSince());
                await using var rd = await nc.ExecuteReaderAsync(ct);
                if (await rd.ReadAsync(ct))
                    newest = new Dictionary<string, object?>
                    {
                        ["id"] = Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture),
                        ["at"] = Iso((DateTime)rd["created_at"]),
                    };
            }
            return new Dictionary<string, object?> { ["rows"] = rows, ["more"] = more, ["newest"] = newest };
        }

        //  noticeGet: { id } → { notice, event }. 읽음도 같이 적는다. event 는 지금 DB 의 일정이고,
        //  지워졌거나(일정 삭제, 이 날짜만 삭제한 회차) 볼 수 없으면(숨긴 과제이고 내 과제도 아님, 과제 캘린더 읽기 판정과 같다) null.
        private async Task<Dictionary<string, object?>> NoticeGetAsync(JsonElement q, CancellationToken ct)
        {
            long id = OptNoticeId(q, "id") ?? throw new PcFail(Kind.Invalid, "알림 번호가 없습니다.");
            string login = SessionLoginId();
            string now = NowDb();
            await using var conn = await OpenAsync(WritePreambleSql, ct);
            await using var tx = await conn.BeginTransactionAsync(ct);
            try
            {
                var me = await IdentityAsync(conn, tx, login, ct);
                await Exec(conn, tx, "UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND notice_id=@n AND read_at IS NULL", ct,
                    P("@now", now), P("@me", me.UserId), P("@n", id));
                Dictionary<string, object?>? row = null;
                string targetType = "", occ = "";
                long targetId = 0;
                await using (var cmd = new MySqlCommand(NoticeRowSql + "AND r.notice_id=@n", conn, tx))
                {
                    cmd.Parameters.AddWithValue("@me", me.UserId);
                    cmd.Parameters.AddWithValue("@n", id);
                    await using var rd = await cmd.ExecuteReaderAsync(ct);
                    if (await rd.ReadAsync(ct))
                    {
                        row = ReadNoticeRow(rd);
                        targetType = Str(rd, "target_type");
                        targetId = Convert.ToInt64(rd["target_id"], CultureInfo.InvariantCulture);
                        occ = Str(rd, "occ");
                    }
                }
                if (row == null) throw new PcFail(KindNoticeGone, MsgNoticeGone);

                object? ev = null;
                if (targetType == "pevent" && !(row["targetGone"] is true))
                {
                    var e = await EventWhereAsync(conn, tx, "e.event_id=@e AND e.is_deleted=0", ct, P("@e", targetId));
                    if (e != null)
                    {
                        var readable = await ReadableProjectsAsync(conn, tx, me.UserId, new List<string> { e.ProjectUid }, ct);
                        if (readable.Count > 0)
                        {
                            //  [달력에서 보기]가 닿을 수 있는가: 과제 탭 왼쪽 목록에 있는 과제(내 과제, 또는 숨겨지지 않은 관심 과제)만이다.
                            //  읽을 수는 있어도(숨기지 않은 공식 과제) 목록에 없으면 달력이 그 과제를 켤 수 없다(pcGoEvent).
                            var p = readable[0];
                            bool inCal = p.Mine;
                            if (!inCal && p.Active)
                            {
                                await using var wc = new MySqlCommand("SELECT COUNT(*) FROM cal_project_watch WHERE user_id=@me AND project_id=@p", conn, tx);
                                wc.Parameters.AddWithValue("@me", me.UserId);
                                wc.Parameters.AddWithValue("@p", p.Id);
                                inCal = Convert.ToInt64(await wc.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) > 0;
                            }
                            ev = NoticeEventDto(e, p, occ.Length > 0 ? occ : null, me.UserId, inCal);
                        }
                    }
                }
                await CommitWithGateAsync(conn, tx, ct);
                return new Dictionary<string, object?> { ["notice"] = row, ["event"] = ev };
            }
            catch { await SafeRollbackAsync(tx); throw; }
        }

        //  오른쪽 자세히의 "지금 모습"(8.3). 모양은 snap 과 같고 참여자와 메모를 더한다.
        //  반복 일정 전체 알림(occ 없음)은 갈 날짜를 웹이 고른다(오늘 이후 첫 회차, 검색 이동 pcsGoDate 와 같은 규칙). 그래서 반복 규칙
        //  (recurFreq, recurExcept, seriesStart, seriesEnd)을 같이 싣는다. inCalendar = [달력에서 보기]가 닿을 수 있는 과제인가.
        private static Dictionary<string, object?> NoticeEventDto(Ev e, Proj p, string? occ, int meId, bool inCalendar)
        {
            bool allDay = e.F.StartTime == null;
            var people = new List<object>();
            foreach (var m in e.Members)
                people.Add(new Dictionary<string, object?> { ["name"] = m.Name, ["loginId"] = m.LoginId, ["me"] = m.UserId == meId });
            return new Dictionary<string, object?>
            {
                ["title"] = e.F.Title,
                ["projectId"] = p.Id,
                ["projectName"] = p.Display,
                ["projectIdent"] = p.IdentName,   // 지금 표시 이름(구조 26). 있으면 화면이 통상명칭 대신 쓴다
                ["date"] = occ != null ? NoticeRules.MdDow(occ) : NoticeRules.DateRangeDow(e.F.StartDate, e.F.EndDate),
                ["start"] = allDay ? "" : e.F.StartTime,
                ["end"] = allDay ? "" : e.F.EndTime,
                ["allDay"] = allDay,
                ["place"] = e.F.Location,
                ["occDate"] = occ,
                ["repeatName"] = NoticeRules.RepeatName(e.F.RecurFreq, e.F.StartDate),
                ["people"] = people,
                ["memo"] = e.F.Memo,
                ["projectUid"] = p.Uid,
                ["eventUid"] = e.Uid,
                ["startDate"] = occ ?? e.F.StartDate,
                ["endDate"] = occ ?? e.F.EndDate,
                ["recurFreq"] = e.F.RecurFreq,
                ["recurExcept"] = e.Except,
                ["seriesStart"] = e.F.StartDate,
                ["seriesEnd"] = e.F.EndDate,
                ["inCalendar"] = inCalendar,
            };
        }

        //  noticeRead: { id } → {}. 이미 읽었거나 내 것이 아니면 아무것도 바뀌지 않는다(그래도 ok).
        private async Task<Dictionary<string, object?>> NoticeReadAsync(JsonElement q, CancellationToken ct)
        {
            long id = OptNoticeId(q, "id") ?? throw new PcFail(Kind.Invalid, "알림 번호가 없습니다.");
            await NoticeWriteAsync(async (conn, tx, me, now) =>
                await Exec(conn, tx, "UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND notice_id=@n AND read_at IS NULL", ct,
                    P("@now", now), P("@me", me.UserId), P("@n", id)), ct);
            return new Dictionary<string, object?>();
        }

        //  noticeReadAll: { upToAt?, upToId? } → { n }. 웹이 화면에 읽어 둔 가장 최근 받음(받은 시각, id)까지만 읽음으로 한다.
        //  그 뒤에 온 것(사용자가 아직 못 본 것)은 그대로 둔다. 인자가 없으면 내 안 읽은 받음 전부(옛 동작).
        private async Task<Dictionary<string, object?>> NoticeReadAllAsync(JsonElement q, CancellationToken ct)
        {
            var upTo = OptCursor(q, "upToAt", "upToId");
            int n = await NoticeWriteAsync(async (conn, tx, me, now) => upTo == null
                ? await Exec(conn, tx, "UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND read_at IS NULL", ct,
                    P("@now", now), P("@me", me.UserId))
                : await Exec(conn, tx, "UPDATE cal_notice_recv SET read_at=@now WHERE user_id=@me AND read_at IS NULL " +
                    "AND (created_at < @ua OR (created_at = @ua AND notice_id <= @ui))", ct,
                    P("@now", now), P("@me", me.UserId), P("@ua", upTo.Value.At), P("@ui", upTo.Value.Id)), ct);
            return new Dictionary<string, object?> { ["n"] = n };
        }

        //  noticeDelete: { id } → { n }. 내 목록에서만 지운다: 이 사람의 받음 줄 하나(cal_notice_recv). 사건 행(cal_notice)은 지우지 않는다.
        //  다른 받는 사람의 줄과 전체 메시지 원본은 그대로다. 이미 없거나 내 것이 아니면 n 0(그래도 ok, 두 번 눌러도 같다).
        private async Task<Dictionary<string, object?>> NoticeDeleteAsync(JsonElement q, CancellationToken ct)
        {
            long id = OptNoticeId(q, "id") ?? throw new PcFail(Kind.Invalid, "알림 번호가 없습니다.");
            int n = await NoticeWriteAsync(async (conn, tx, me, now) =>
                await Exec(conn, tx, "DELETE FROM cal_notice_recv WHERE user_id=@me AND notice_id=@n", ct,
                    P("@me", me.UserId), P("@n", id)), ct);
            return new Dictionary<string, object?> { ["n"] = n };
        }

        //  noticeDeleteAll: { upToAt, upToId } → { n }. 내 받음 줄을 안 읽은 것까지 웹이 화면에 읽어 둔 가장 최근 받음(받은 시각, id)까지만 지운다.
        //  그 뒤에 온 줄은 그대로다. 커서는 꼭 있어야 한다(모두 읽음과 달리 인자 없는 "전부"는 없다). 사건 행은 지우지 않는다.
        //  ids = 지운 알림 번호. 웹은 이 번호의 줄만 목록에서 뺀다: 웹이 들고 있는 받은 시각은 낡을 수 있다(합치기가 받은 시각을 커서 뒤로 올린 줄은 서버에 남는다).
        //  같은 조건을 먼저 잠그는 읽기로 읽어 번호를 모은다. 잠근 범위라 그 사이 합치기나 새 받음이 끼지 못해 읽은 번호와 지운 줄이 같다.
        private async Task<Dictionary<string, object?>> NoticeDeleteAllAsync(JsonElement q, CancellationToken ct)
        {
            var upTo = OptCursor(q, "upToAt", "upToId") ?? throw new PcFail(Kind.Invalid, "지울 범위가 없습니다.");
            var ids = new List<long>();
            int n = await NoticeWriteAsync(async (conn, tx, me, now) =>
            {
                await using (var sel = new MySqlCommand("SELECT notice_id FROM cal_notice_recv WHERE user_id=@me AND (created_at < @ua OR (created_at = @ua AND notice_id <= @ui)) FOR UPDATE", conn, tx))
                {
                    sel.Parameters.AddWithValue("@me", me.UserId);
                    sel.Parameters.AddWithValue("@ua", upTo.At);
                    sel.Parameters.AddWithValue("@ui", upTo.Id);
                    await using var rd = await sel.ExecuteReaderAsync(ct);
                    while (await rd.ReadAsync(ct)) ids.Add(Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture));
                }
                return await Exec(conn, tx, "DELETE FROM cal_notice_recv WHERE user_id=@me " +
                    "AND (created_at < @ua OR (created_at = @ua AND notice_id <= @ui))", ct,
                    P("@me", me.UserId), P("@ua", upTo.At), P("@ui", upTo.Id));
            }, ct);
            return new Dictionary<string, object?> { ["n"] = n, ["ids"] = ids };
        }

        //  읽음 쓰기 한 번: 신원, 쓰기, 관문 커밋
        private async Task<int> NoticeWriteAsync(Func<MySqlConnection, MySqlTransaction, Me, string, Task<int>> body, CancellationToken ct)
        {
            string login = SessionLoginId();
            string now = NowDb();
            await using var conn = await OpenAsync(WritePreambleSql, ct);
            await using var tx = await conn.BeginTransactionAsync(ct);
            try
            {
                var me = await IdentityAsync(conn, tx, login, ct);
                int n = await body(conn, tx, me, now);
                await CommitWithGateAsync(conn, tx, ct);
                return n;
            }
            catch { await SafeRollbackAsync(tx); throw; }
        }

        //  이 실행 파일의 판 번호(0.33.0). csproj 의 AssemblyVersion 에서 온다. 웹이 보낸 값은 쓰지 않는다(2.4)
        internal static string ReleaseVersion()
        {
            var v = typeof(ProjectCalendarDb).Assembly.GetName().Version;
            return v == null ? "" : v.ToString(3);
        }

        //  noticeReleaseEnsure: {} → { created, id, version }. 새 버전 알림(2.4). 인자는 읽지 않는다. 판 번호는 ReleaseVersion(어셈블리)이다.
        //  세션 사람 한 사람에게만, 한 트랜잭션에서: 이 사람의 이 판 새 버전 사건 행(actor_user_id=나, kind release, title_snap v판)이
        //  이미 있으면 아무것도 만들지 않는다(created false). 받음 줄을 지운 뒤에도 사건 행이 남으므로 다른 PC 에서 다시 생기지 않는다.
        //  없으면 사건 한 줄(target_type release, target_id 0, 과제 없음, detail { v, version })과 내 받음 한 줄을 쓴다.
        //  같은 사람이 동시에 두 번 부르면 잠그는 읽기(FOR UPDATE)가 줄을 세운다(교착이면 하나가 실패하고 웹이 다음 확인 때 다시 부른다).
        private async Task<Dictionary<string, object?>> NoticeReleaseEnsureAsync(CancellationToken ct)
        {
            string ver = ReleaseVersion();
            if (ver.Length == 0) throw new PcFail(Kind.Invalid, "앱 판 번호를 읽지 못했습니다.");
            string title = "v" + ver;
            string login = SessionLoginId();
            string now = NowDb();
            await using var conn = await OpenAsync(WritePreambleSql, ct);
            await using var tx = await conn.BeginTransactionAsync(ct);
            try
            {
                var me = await IdentityAsync(conn, tx, login, ct);
                long have = 0;
                await using (var cmd = new MySqlCommand(
                    "SELECT notice_id FROM cal_notice WHERE actor_user_id=@me AND kind='release' AND target_type='release' AND title_snap=@t " +
                    "ORDER BY notice_id LIMIT 1 FOR UPDATE", conn, tx))
                {
                    cmd.Parameters.AddWithValue("@me", me.UserId);
                    cmd.Parameters.AddWithValue("@t", title);
                    var x = await cmd.ExecuteScalarAsync(ct);
                    if (x != null && x != DBNull.Value) have = Convert.ToInt64(x, CultureInfo.InvariantCulture);
                }
                if (have > 0)
                {
                    await CommitWithGateAsync(conn, tx, ct);
                    return new Dictionary<string, object?> { ["created"] = false, ["id"] = have, ["version"] = ver };
                }
                long id = await InsertNoticeRowAsync(conn, tx, NoticeKind.Release, me.UserId, "release", 0, null, null, title,
                    NoticeRules.ReleaseDetail(ver), now, ct);
                await InsertRecvAsync(conn, tx, id, new List<int> { me.UserId }, now, ct);
                await CommitWithGateAsync(conn, tx, ct);
                _log("새 버전 알림 만듦: " + title + ", 알림 " + id);
                return new Dictionary<string, object?> { ["created"] = true, ["id"] = id, ["version"] = ver };
            }
            catch { await SafeRollbackAsync(tx); throw; }
        }

        //  관리자 신원(app_user.edit_role='admin' 이고 활성). 요청 때마다 다시 읽는다(ProjectDb.OpenAdminAsync 와 같은 판정).
        private static async Task<Me> AdminIdentityAsync(MySqlConnection conn, MySqlTransaction? tx, string loginId, CancellationToken ct)
        {
            var me = await IdentityAsync(conn, tx, loginId, ct);   // 미등록, 비활성은 여기서 거부
            await using var cmd = new MySqlCommand("SELECT edit_role FROM app_user WHERE user_id=@u", conn, tx);
            cmd.Parameters.AddWithValue("@u", me.UserId);
            string role = Convert.ToString(await cmd.ExecuteScalarAsync(ct), CultureInfo.InvariantCulture) ?? "";
            if (!string.Equals(role, "admin", StringComparison.Ordinal)) throw new PcFail(Kind.Forbidden, MsgAdminOnly);
            return me;
        }

        //  broadcastSend: { title, body } → { id, n }. 관리자만. 받는 사람은 보낼 때의 활성 사용자 전원(보낸 사람 빼고).
        private async Task<Dictionary<string, object?>> BroadcastSendAsync(JsonElement q, CancellationToken ct)
        {
            string title = Str(q, "title").Trim();
            string body = Str(q, "body");
            if (body.Trim().Length == 0) body = "";
            if (title.Length == 0) throw new PcFail(Kind.Invalid, "제목을 입력하세요.");
            if (CountChars(title) > NoticeRules.TitleMax) throw new PcFail(Kind.Invalid, "제목은 " + NoticeRules.TitleMax + "자까지 쓸 수 있습니다.");
            if (CountChars(body) > NoticeRules.BroadcastBodyMax)
                throw new PcFail(Kind.Invalid, "내용은 " + NoticeRules.BroadcastBodyMax.ToString("N0", CultureInfo.InvariantCulture) + "자까지 쓸 수 있습니다.");

            string login = SessionLoginId();
            string now = NowDb();
            await using var conn = await OpenAsync(WritePreambleSql, ct);
            await using var tx = await conn.BeginTransactionAsync(ct);
            try
            {
                var me = await AdminIdentityAsync(conn, tx, login, ct);
                long id = await InsertNoticeRowAsync(conn, tx, NoticeKind.Broadcast, me.UserId, "broadcast", 0, null, null, title,
                    NoticeRules.BroadcastDetail(body), now, ct);
                int n = await Exec(conn, tx,
                    "INSERT INTO cal_notice_recv (user_id, notice_id, read_at, created_at) " +
                    "SELECT user_id, @n, NULL, @now FROM app_user WHERE is_active = 1 AND user_id <> @me", ct,
                    P("@n", id), P("@now", now), P("@me", me.UserId));
                await CommitWithGateAsync(conn, tx, ct);
                _log("전체 메시지 보냄: " + id + ", 받은 사람 " + n);
                return new Dictionary<string, object?> { ["id"] = id, ["n"] = n };
            }
            catch { await SafeRollbackAsync(tx); throw; }
        }

        //  broadcastList: {} → { rows: [{ id, title, createdAt, read, total, sender, mine }] }. 관리자만. 최근 100건.
        //  mine = 이 관리자가 보낸 것. 웹은 보내기가 시간 초과로 끝났을 때 이것으로 이미 보내졌는지 본다(두 번 보내지 않게).
        private async Task<Dictionary<string, object?>> BroadcastListAsync(CancellationToken ct)
        {
            string login = SessionLoginId();
            await using var conn = await OpenReadSnapshotAsync(ct);
            var me = await AdminIdentityAsync(conn, null, login, ct);
            var rows = new List<object>();
            await using var cmd = new MySqlCommand(
                "SELECT n.notice_id, n.title_snap, n.created_at, n.actor_user_id, IFNULL(u.name, '') AS sender, " +
                "COUNT(r.user_id) AS total, IFNULL(SUM(r.read_at IS NOT NULL), 0) AS read_n " +
                "FROM cal_notice n LEFT JOIN app_user u ON u.user_id = n.actor_user_id LEFT JOIN cal_notice_recv r ON r.notice_id = n.notice_id " +
                "WHERE n.kind='broadcast' GROUP BY n.notice_id, n.title_snap, n.created_at, n.actor_user_id, u.name " +
                "ORDER BY n.notice_id DESC LIMIT " + NoticeLimits.BroadcastList.ToString(CultureInfo.InvariantCulture), conn);
            await using var rd = await cmd.ExecuteReaderAsync(ct);
            while (await rd.ReadAsync(ct))
                rows.Add(new Dictionary<string, object?>
                {
                    ["id"] = Convert.ToInt64(rd["notice_id"], CultureInfo.InvariantCulture),
                    ["title"] = Str(rd, "title_snap"),
                    ["createdAt"] = Iso((DateTime)rd["created_at"]),
                    ["read"] = Convert.ToInt64(rd["read_n"], CultureInfo.InvariantCulture),
                    ["total"] = Convert.ToInt64(rd["total"], CultureInfo.InvariantCulture),
                    ["sender"] = Str(rd, "sender"),
                    ["mine"] = Convert.ToInt32(rd["actor_user_id"], CultureInfo.InvariantCulture) == me.UserId,
                });
            return new Dictionary<string, object?> { ["rows"] = rows };
        }

        //  커서(받은 시각 ISO, 알림 번호) 한 쌍. 둘 다 없으면 null, 하나만 있거나 모양이 틀리면 거절한다.
        //  받은 시각은 DB 의 UTC DATETIME(3) 글자로 바꿔 넘긴다(목록 회신의 createdAt 을 그대로 돌려받는다).
        private static (string At, long Id)? OptCursor(JsonElement q, string atKey, string idKey)
        {
            bool hasAt = q.TryGetProperty(atKey, out var a) && a.ValueKind != JsonValueKind.Null;
            long? id = OptNoticeId(q, idKey);
            if (!hasAt && id == null) return null;
            if (!hasAt || id == null || a.ValueKind != JsonValueKind.String
                || !DateTime.TryParse(a.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var at))
                throw new PcFail(Kind.Invalid, "알림 위치 형식이 잘못되었습니다.");
            return (at.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture), id.Value);
        }

        //  알림 번호: 없거나 null 이면 null, 있으면 1 이상의 정수
        private static long? OptNoticeId(JsonElement q, string key)
        {
            if (!q.TryGetProperty(key, out var v) || v.ValueKind == JsonValueKind.Null) return null;
            if (v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out long n) && n >= 1) return n;
            throw new PcFail(Kind.Invalid, "알림 번호 형식이 잘못되었습니다.");
        }
    }
}
