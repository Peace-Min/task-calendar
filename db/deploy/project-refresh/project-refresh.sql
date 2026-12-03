-- =====================================================================
--  과제 최신화 틀(사업부 과제 장표 엑셀에서 만든 글을 넣어 돌리는 SQL 하나). 데이터는 들어 있지 않다.
--  쓰는 법 전체: docs/PROJECT-REFRESH.md
--
--  왜 있나
--    과제 장표(엑셀)는 폐쇄망 밖으로 나가지 않는다. 장표 시트를 통째로 복사해 HTML 도구
--    (db/deploy/project-refresh/project-refresh.html)에 붙이면 도구가 이 틀의 붙여 넣는 자리를 채운 SQL 전체를 만든다.
--    그 SQL 을 Workbench 에서 돌린다. 장표와 지금 DB 를 견주어 다른 것만 바꾼다. 이 파일을 손으로 고쳐 쓰지 않는다.
--
--  돌리는 법(MySQL Workbench)
--    0) Data Export 로 taskcalendar 백업을 먼저 받는다.
--    1) taskcalendar 를 기본 스키마로 둔다(왼쪽 목록에서 두 번 눌러 굵게).
--    2) HTML 도구에 장표의 View_Projects, View_Customer 시트를 통째로(Ctrl+A, Ctrl+C) 붙이고 미리보기 SQL 을 복사한다.
--    3) Workbench 새 SQL 탭에 붙여 전체 실행(Ctrl+Shift+Enter). @apply 가 0 이라 아무것도 바꾸지 않고 결과 탭만 보여 준다.
--       1 요약, 2 새로 넣을 과제, 3 바뀌는 과제(칸마다 한 줄), 4 숨길 과제, 5 발주처 변화.
--    4) 숫자와 목록이 맞으면 도구에서 적용 SQL(@apply 1)을 복사해 같은 방법으로 돌린다. 끝에 6 결과 탭이 나온다.
--    5) 앱에서 다시 읽기(새로 고침).
--    오류가 나면 멈추는 Workbench 기본 설정 그대로 둔다. 멈추면 오류 1146(또는 1059)의 표 이름이 멈춘 이유다.
--    앱 계정(taskmgr_app) 권한으로 돈다. project, customer 에는 SELECT, INSERT, UPDATE 만 쓰고(지우지 않는다),
--    나머지 표는 읽기만 한다. 안전 갱신 모드(sql_safe_updates)를 켠 채로 돈다(모든 UPDATE 에 키 칸 조건이 있다).
--    같은 붙여 넣기로 다시 돌리면 바뀌는 행이 0 이다.
--
--  덮어쓰기 규칙(2026-10-26 사용자 확정: 장표가 원본이다)
--    같은 과제 = 발주처(이름), 계약명(앞뒤 공백 무시), 계약시작일(둘 다 비었으면 같다)이 같은 과제. 통상명칭은 기준이 아니다.
--    1) 장표에도 DB 에도 있는 과제: 구분, 사업명, 계약명, 통상명칭, 계약종료일, 상태, 순서를 장표 값으로 고친다.
--       숨김이었으면 다시 보이게 한다. 과제 번호(uid), 개발시작일, 개발종료일, 비고는 건드리지 않는다.
--       글자가 정말로 다른 칸이 있는 과제만 고친다(대소문자, 공백까지 견준다). 그대로인 과제는 고친 시각도 그대로다.
--    2) 장표에만 있는 과제: 새로 넣는다. 개발 날짜는 계약시작 + 1달, 계약종료 - 1달
--       (두 날짜가 다 있고 시작 + 1달이 종료 - 1달보다 늦지 않을 때만, 아니면 비운다).
--    3) DB 에만 있는 보이는 과제: 숨긴다(is_active = 0). 지우지 않는다. 관리 화면 휴지통에서 되살릴 수 있다.
--    4) 발주처: 발주처 장표의 이름과 과제 줄이 쓰는 이름 가운데 DB 에 없는 것은 넣고, 숨김이면 보이게 한다.
--       그 목록에 없고 보이는 과제가 쓰지 않는 보이는 발주처는 숨긴다.
--    순서(sort_no): 구분마다 장표의 줄 순서대로 1 부터 매긴다(장표 No 가 아니라 줄 순서).
--    구분: 소제목이 없으면 일반계약, 소제목에 '선진행'이 들어 있으면 선진행, '사업부'가 들어 있으면 사업부관리,
--      그 밖에는 구분표 이름과 글자가 같아야 한다. 이름이 맞는 행이 없으면 정본 번호(일반계약 1, 선진행 2, 사업부관리 3)로 찾는다.
--      둘 다 없으면 모르는 구분으로 멈춘다.
--    상태: 빈칸은 진행중. 상태표 이름으로 찾고, 없으면 정본 번호(진행중 1, 종료 2, 1차 납품완료 3, 미정 4)로 찾는다. 둘 다 없으면 멈춘다.
--    날짜: 2024-01-05(2024.01.05, 2024/01/05 도 된다)는 날짜로, 빈칸, -, 미정은 비운다. 그 밖에는 멈춘다.
--
--  멈추는 경우(바꾸기 전에 확인한다. 아무것도 바뀌지 않는다)
--    과제 표에 순서 칸, 개발 시작일 칸이 없음(기본 스키마를 볼 것), 붙여 넣는 자리 글이 남았거나 비었음,
--    붙여 넣은 글이 JSON 이 아님, 줄 수 머리가 없거나 줄 수가 맞지 않음(글이 잘림),
--    과제 0 건, 발주처 0 건, 발주처 빈칸, 모르는 구분, 모르는 상태, 이상한 날짜, 글자 수 초과,
--    장표 안 같은 과제 중복, DB 에 같은 과제가 둘 이상, 보이는 과제의 절반 넘게 숨김(아래 @allow_mass_hide).
--    멈추기 전에 문제 줄 탭에 어느 줄이 왜 걸렸는지 보여 준다.
-- =====================================================================

SET NAMES utf8mb4;
ROLLBACK;   -- 앞서 돌린 것이 중간에 멈춰 열린 트랜잭션이 남았으면 버린다(이 틀은 끝에서만 확정한다)

-- ── 실행 방식 ────────────────────────────────────────────────────────
SET @apply := 0;             -- 0 = 미리보기(아무것도 바꾸지 않는다). 1 = 적용. 저장소에는 늘 0 으로 둔다
SET @allow_mass_hide := 0;   -- 1 = 보이는 과제의 절반 넘게 숨겨도 멈추지 않는다(장표가 정말로 크게 바뀌었을 때만 1)

-- ── 붙여 넣는 자리 ───────────────────────────────────────────────────
--  HTML 도구(project-refresh.html)가 자리 글 줄을 장표 글로 바꾼다. 한 줄에 하나씩 줄 수 머리, 과제, 소제목, 발주처(JSON).
--  이 자리는 역슬래시를 글자 그대로 읽는 모드(NO_BACKSLASH_ESCAPES)로 읽는다. 도구가 작은따옴표를 이미 겹쳐 두었다.
SET @prf_sql_mode := @@SESSION.sql_mode;
SET SESSION sql_mode := CONCAT_WS(',', NULLIF(@@SESSION.sql_mode, ''), 'NO_BACKSLASH_ESCAPES');

SET @rows_sheet := '
(붙여 넣는 자리: project-refresh.html 이 채운다)
';

SET SESSION sql_mode := @prf_sql_mode;

-- ── 1. 바꾸기 전 확인 ────────────────────────────────────────────────
SET @m_cols := (SELECT COUNT(*) FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project' AND COLUMN_NAME IN ('sort_no', 'dev_start_date', 'dev_end_date'));
SET @g := IF(@m_cols = 3, 'DO 0', 'SELECT 1 FROM `중단: 과제 표에 순서 칸이나 개발 날짜 칸이 없다. 기본 스키마가 taskcalendar 인지 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

SET @g := IF(INSTR(@rows_sheet, '(붙여 넣는 자리') = 0, 'DO 0',
             'SELECT 1 FROM `중단: 붙여 넣는 자리 글이 남아 있다. HTML 도구에서 SQL 을 복사해 돌릴 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  줄바꿈을 걷고 앞뒤 공백, 맨 끝 쉼표를 떼어 [ ] 로 감싼다
SET @pj := TRIM(REPLACE(REPLACE(@rows_sheet, CHAR(13), ''), CHAR(10), ''));
SET @pj := IF(RIGHT(@pj, 1) = ',', LEFT(@pj, CHAR_LENGTH(@pj) - 1), @pj);
SET @g := IF(@pj <> '', 'DO 0', 'SELECT 1 FROM `중단: 붙여 넣은 것이 없다. HTML 도구에 장표를 붙였는지 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @pj := CONCAT('[', @pj, ']');
SET @g := IF(JSON_VALID(@pj), 'DO 0', 'SELECT 1 FROM `중단: 붙여 넣기가 깨졌다. HTML 도구가 만든 SQL 을 고치지 말고 다시 복사할 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  줄 수 머리({"t":"n"})와 실제로 읽은 줄 수를 견준다. 복사나 붙여 넣기 중에 글이 잘리면 여기서 걸린다. 줄 수 한도는 없다.
SET @h_cnt := (SELECT COUNT(*) FROM JSON_TABLE(@pj, '$[*]' COLUMNS(t VARCHAR(20) PATH '$.t')) j WHERE j.t = 'n');
SET @g := IF(@h_cnt = 1, 'DO 0', 'SELECT 1 FROM `중단: 줄 수 머리가 없다(또는 둘 이상이다). HTML 도구에서 SQL 을 다시 복사할 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SELECT j.p, j.s, j.c INTO @h_p, @h_s, @h_c
  FROM JSON_TABLE(@pj, '$[*]' COLUMNS(t VARCHAR(20) PATH '$.t', p INT PATH '$.p', s INT PATH '$.s', c INT PATH '$.c')) j WHERE j.t = 'n';
SELECT CAST(SUM(j.t = 'p') AS SIGNED), CAST(SUM(j.t = 's') AS SIGNED), CAST(SUM(j.t = 'c') AS SIGNED),
       CAST(SUM(COALESCE(j.t, '') NOT IN ('n', 'p', 's', 'c')) AS SIGNED) INTO @g_p, @g_s, @g_c, @g_x
  FROM JSON_TABLE(@pj, '$[*]' COLUMNS(t VARCHAR(20) PATH '$.t')) j;
SET @g := IF(@h_p <=> @g_p AND @h_s <=> @g_s AND @h_c <=> @g_c AND @g_x = 0, 'DO 0',
             CONCAT('SELECT 1 FROM `중단: 줄 수 다름(과제 ', COALESCE(@g_p, 0), '/', COALESCE(@h_p, 0), ', 소제목 ', COALESCE(@g_s, 0), '/', COALESCE(@h_s, 0),
                    ', 발주처 ', COALESCE(@g_c, 0), '/', COALESCE(@h_c, 0), '). 다시 복사할 것`'));
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  장표 줄을 한 번 풀어 정리해 둔다(@norm). 구분(바로 위 소제목), 상태 번호, 날짜, 구분 안 순서를 여기서 정한다.
SET @norm := (
  SELECT JSON_ARRAYAGG(JSON_OBJECT(
           'line', z.line, 'no', z.no_txt, 'sec_raw', z.sec_raw, 'sec', z.sec_name, 'sid', z.sid,
           'cust', z.cust, 'pname', z.pname, 'cname', z.cname, 'common', z.common,
           'sd_raw', z.sd_raw, 'ed_raw', z.ed_raw, 'sd', DATE_FORMAT(z.sd, '%Y-%m-%d'), 'ed', DATE_FORMAT(z.ed, '%Y-%m-%d'),
           'sd_bad', z.sd_bad, 'ed_bad', z.ed_bad, 'st_raw', z.st_raw, 'st', z.st_name, 'stid', z.stid, 'ord', z.ord))
    FROM (
      SELECT y.*, ROW_NUMBER() OVER (PARTITION BY y.sid ORDER BY y.line, y.seq) AS ord
        FROM (
          SELECT x.*,
                 --  코드 이름은 관리 화면에서 바꿀 수 있고 번호는 고정이다(docs/CODE-TABLE-IDS.md). 이름이 맞는 행이 없으면
                 --  정본 번호로 찾는다(2026-12-03 서버에서 '모르는 구분' 으로 멈춤: 서버 구분 이름이 정본과 다르다)
                 COALESCE((SELECT sc.section_id FROM section_code sc WHERE sc.name = x.sec_name LIMIT 1),
                          (SELECT sc.section_id FROM section_code sc WHERE sc.section_id =
                             CASE x.sec_name WHEN '일반계약' THEN 1 WHEN '선진행' THEN 2 WHEN '사업부관리' THEN 3 END)) AS sid,
                 COALESCE((SELECT st.status_id FROM status_code st WHERE st.name = x.st_name LIMIT 1),
                          (SELECT st.status_id FROM status_code st WHERE st.status_id =
                             CASE x.st_name WHEN '진행중' THEN 1 WHEN '종료' THEN 2 WHEN '1차 납품완료' THEN 3 WHEN '미정' THEN 4 END)) AS stid,
                 IF(x.sd_txt IN ('', '-', '미정'), NULL, IF(x.sd_txt REGEXP '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$', STR_TO_DATE(x.sd_txt, '%Y-%m-%d'), NULL)) AS sd,
                 IF(x.ed_txt IN ('', '-', '미정'), NULL, IF(x.ed_txt REGEXP '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$', STR_TO_DATE(x.ed_txt, '%Y-%m-%d'), NULL)) AS ed,
                 IF(x.sd_txt IN ('', '-', '미정'), 0, IF(x.sd_txt REGEXP '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$' AND STR_TO_DATE(x.sd_txt, '%Y-%m-%d') IS NOT NULL, 0, 1)) AS sd_bad,
                 IF(x.ed_txt IN ('', '-', '미정'), 0, IF(x.ed_txt REGEXP '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$' AND STR_TO_DATE(x.ed_txt, '%Y-%m-%d') IS NOT NULL, 0, 1)) AS ed_bad
            FROM (
              SELECT v.seq, v.line,
                     TRIM(COALESCE(v.no_txt, '')) AS no_txt,
                     v.sec AS sec_raw,
                     CASE WHEN v.sec = '' THEN '일반계약'
                          WHEN INSTR(v.sec, '선진행') > 0 THEN '선진행'
                          WHEN INSTR(v.sec, '사업부') > 0 THEN '사업부관리'
                          ELSE v.sec END AS sec_name,
                     TRIM(COALESCE(v.cust, '')) AS cust,
                     TRIM(COALESCE(v.pname, '')) AS pname,
                     TRIM(COALESCE(v.cname, '')) AS cname,
                     TRIM(COALESCE(v.common, '')) AS common,
                     TRIM(COALESCE(v.sd, '')) AS sd_raw,
                     TRIM(COALESCE(v.ed, '')) AS ed_raw,
                     REPLACE(REPLACE(TRIM(COALESCE(v.sd, '')), '.', '-'), '/', '-') AS sd_txt,
                     REPLACE(REPLACE(TRIM(COALESCE(v.ed, '')), '.', '-'), '/', '-') AS ed_txt,
                     TRIM(COALESCE(v.st, '')) AS st_raw,
                     IF(TRIM(COALESCE(v.st, '')) = '', '진행중', TRIM(v.st)) AS st_name
                FROM (
                  --  구분 = 이 줄보다 위에 있는 가장 가까운 소제목. 없으면 빈 글(일반계약)
                  SELECT w.*,
                         COALESCE((SELECT TRIM(s.label)
                                     FROM JSON_TABLE(@pj, '$[*]' COLUMNS(
                                            t     VARCHAR(20)   PATH '$.t',
                                            label VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.label',
                                            line  INT           PATH '$.line')) AS s
                                    WHERE s.t = 's' AND s.line < w.line
                                    ORDER BY s.line DESC LIMIT 1), '') AS sec
                    FROM (
                      SELECT j.seq, COALESCE(CAST(NULLIF(TRIM(j.line), '') AS UNSIGNED), 0) AS line,
                             j.no_txt, j.cust, j.pname, j.cname, j.common, j.sd, j.ed, j.st
                        FROM JSON_TABLE(@pj, '$[*]' COLUMNS(
                               seq    FOR ORDINALITY,
                               t      VARCHAR(20)   PATH '$.t',
                               line   VARCHAR(40)   COLLATE utf8mb4_0900_ai_ci PATH '$.line',
                               no_txt VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.no',
                               cust   VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust',
                               pname  VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
                               cname  VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname',
                               common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
                               sd     VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.sd',
                               ed     VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.ed',
                               st     VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.st')) AS j
                       WHERE j.t = 'p'
                    ) w
                ) v
            ) x
        ) y
    ) z);
SET @n_src := COALESCE(JSON_LENGTH(@norm), 0);
SET @g := IF(@n_src >= 1, 'DO 0', 'SELECT 1 FROM `중단: 붙여 넣은 과제가 0 건이다. HTML 도구의 View_Projects 칸에 장표를 붙였는지 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@g_c >= 1, 'DO 0', 'SELECT 1 FROM `중단: 발주처가 0 건이다. HTML 도구의 View_Customer 칸에 장표 발주처 시트를 붙였는지 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  발주처 목록(@cset) = 발주처 시트 이름 + 과제 줄이 쓰는 이름. 대소문자만 다른 이름은 하나로 본다.
SET @cset := (
  SELECT JSON_ARRAYAGG(g.name) FROM (
    SELECT MIN(u.name) AS name FROM (
      SELECT TRIM(COALESCE(k.name, '')) AS name
        FROM JSON_TABLE(@pj, '$[*]' COLUMNS(t VARCHAR(20) PATH '$.t', name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.name')) AS k
       WHERE k.t = 'c'
      UNION ALL
      SELECT n.cust FROM JSON_TABLE(@norm, '$[*]' COLUMNS(cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust')) AS n
    ) u WHERE u.name <> '' GROUP BY u.name
  ) g);
SET @cset := COALESCE(@cset, JSON_ARRAY());

--  문제 줄 세기
SET @p_cust := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(cust VARCHAR(2000) PATH '$.cust')) n WHERE n.cust = '');
SET @p_sec  := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(sid SMALLINT UNSIGNED PATH '$.sid')) n WHERE n.sid IS NULL);
SET @p_st   := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(stid SMALLINT UNSIGNED PATH '$.stid')) n WHERE n.stid IS NULL);
SET @p_date := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(sd_bad INT PATH '$.sd_bad', ed_bad INT PATH '$.ed_bad')) n WHERE n.sd_bad = 1 OR n.ed_bad = 1);
SET @p_len  := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                  cust VARCHAR(2000) PATH '$.cust', pname VARCHAR(2000) PATH '$.pname', cname VARCHAR(2000) PATH '$.cname', common VARCHAR(2000) PATH '$.common')) n
                 WHERE CHAR_LENGTH(n.cust) > 100 OR CHAR_LENGTH(n.pname) > 200 OR CHAR_LENGTH(n.cname) > 200 OR CHAR_LENGTH(n.common) > 200)
             + (SELECT COUNT(*) FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) PATH '$')) k WHERE CHAR_LENGTH(k.name) > 100);
SET @p_dup  := (SELECT COUNT(*) FROM (
                  SELECT n.cust, n.cname, n.sd FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                    cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', sd DATE PATH '$.sd')) n
                  GROUP BY n.cust, n.cname, n.sd HAVING COUNT(*) > 1) d);
SET @p_dbdup := (SELECT COUNT(*) FROM (
                  SELECT p.customer_id, TRIM(p.contract_name) AS cn, p.start_date FROM project p
                   GROUP BY p.customer_id, TRIM(p.contract_name), p.start_date HAVING COUNT(*) > 1) d
                  JOIN customer c ON c.customer_id = d.customer_id
                 WHERE EXISTS (SELECT 1 FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                    cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', sd DATE PATH '$.sd')) n
                   WHERE n.cust = c.name AND n.cname = d.cn AND n.sd <=> d.start_date));
SET @p_all := @p_cust + @p_sec + @p_st + @p_date + @p_len + @p_dup + @p_dbdup;

--  문제 줄 탭(문제가 있을 때만 보인다)
SET @g := IF(@p_all = 0, 'DO 0', 'SELECT q.엑셀_행, q.No, q.발주처, q.계약명, q.문제 FROM (
    SELECT n.line AS 엑셀_행, n.no_txt AS No, n.cust AS 발주처, n.cname AS 계약명,
           CONCAT_WS('', '',
             IF(n.cust = '''', ''발주처 빈칸'', NULL),
             IF(n.sid IS NULL, CONCAT(''모르는 구분: '', n.sec_raw), NULL),
             IF(n.stid IS NULL, CONCAT(''모르는 상태: '', n.st_raw), NULL),
             IF(n.sd_bad = 1, CONCAT(''이상한 계약시작일: '', n.sd_raw), NULL),
             IF(n.ed_bad = 1, CONCAT(''이상한 계약종료일: '', n.ed_raw), NULL),
             IF(CHAR_LENGTH(n.cust) > 100 OR CHAR_LENGTH(n.pname) > 200 OR CHAR_LENGTH(n.cname) > 200 OR CHAR_LENGTH(n.common) > 200,
                ''글자 수 초과(발주처 100, 사업명, 계약명, 통상명칭 200)'', NULL),
             IF((SELECT COUNT(*) FROM JSON_TABLE(@norm, ''$[*]'' COLUMNS(
                   cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.cust'', cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.cname'', sd DATE PATH ''$.sd'')) n2
                 WHERE n2.cust = n.cust AND n2.cname = n.cname AND n2.sd <=> n.sd) > 1, ''장표 안에 같은 과제(발주처, 계약명, 계약시작일)가 또 있다'', NULL),
             IF((SELECT COUNT(*) FROM project p JOIN customer c ON c.customer_id = p.customer_id
                 WHERE c.name = n.cust AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd) > 1, ''DB 에 같은 과제가 둘 이상 있다(관리 화면에서 먼저 정리)'', NULL)) AS 문제
      FROM JSON_TABLE(@norm, ''$[*]'' COLUMNS(
             line INT PATH ''$.line'', no_txt VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.no'', sec_raw VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.sec_raw'',
             sid SMALLINT UNSIGNED PATH ''$.sid'', stid SMALLINT UNSIGNED PATH ''$.stid'', st_raw VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.st_raw'',
             cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.cust'', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.pname'',
             cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.cname'', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.common'',
             sd DATE PATH ''$.sd'', sd_raw VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.sd_raw'', ed_raw VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH ''$.ed_raw'',
             sd_bad INT PATH ''$.sd_bad'', ed_bad INT PATH ''$.ed_bad'')) n
  ) q WHERE q.문제 <> '''' ORDER BY q.엑셀_행');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  멈추기(문제 줄 탭에서 줄을 보고 엑셀을 고친 뒤 HTML 도구에 다시 붙인다)
SET @g := IF(@p_cust = 0, 'DO 0', 'SELECT 1 FROM `중단: 발주처가 빈 과제 줄이 있다. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@p_sec = 0, 'DO 0', 'SELECT 1 FROM `중단: 모르는 구분(소제목)이 있다. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@p_st = 0, 'DO 0', 'SELECT 1 FROM `중단: 모르는 상태가 있다. 상태 칸은 비우거나 상태표 이름으로. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@p_date = 0, 'DO 0', 'SELECT 1 FROM `중단: 날짜로 읽을 수 없는 날짜 칸이 있다. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@p_len = 0, 'DO 0', 'SELECT 1 FROM `중단: 글자 수가 DB 칸보다 긴 이름이 있다. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@p_dup = 0, 'DO 0', 'SELECT 1 FROM `중단: 장표 안에 같은 과제(발주처, 계약명, 계약시작일)가 둘 이상이다. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@p_dbdup = 0, 'DO 0', 'SELECT 1 FROM `중단: DB 에 같은 과제가 둘 이상 있다. 관리 화면에서 먼저 정리할 것. 문제 줄 탭을 볼 것`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- ── 2. 견주기(무엇이 바뀌는지 미리 센다. 적용도 이 계획대로 한다) ──────────
SET @v_before := (SELECT COUNT(*) FROM project WHERE is_active = 1);
SET @n_new := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                  cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', sd DATE PATH '$.sd')) n
                WHERE NOT EXISTS (SELECT 1 FROM project p JOIN customer c ON c.customer_id = p.customer_id
                                   WHERE c.name = n.cust AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd));
SET @chg_json := (
  SELECT JSON_ARRAYAGG(p.id)
    FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
           sid SMALLINT UNSIGNED PATH '$.sid', stid SMALLINT UNSIGNED PATH '$.stid', ord INT UNSIGNED PATH '$.ord',
           cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
           cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
           sd DATE PATH '$.sd', ed DATE PATH '$.ed')) n
    JOIN customer c ON c.name = n.cust
    JOIN project p ON p.customer_id = c.customer_id AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd
   WHERE NOT (p.section_id <=> n.sid)
      OR NOT (p.project_name COLLATE utf8mb4_0900_bin <=> n.pname COLLATE utf8mb4_0900_bin)
      OR NOT (p.contract_name COLLATE utf8mb4_0900_bin <=> n.cname COLLATE utf8mb4_0900_bin)
      OR NOT (p.common_name COLLATE utf8mb4_0900_bin <=> n.common COLLATE utf8mb4_0900_bin)
      OR NOT (p.end_date <=> n.ed)
      OR NOT (p.status_id <=> n.stid)
      OR NOT (p.sort_no <=> n.ord)
      OR p.is_active <> 1);
SET @chg_json := COALESCE(@chg_json, JSON_ARRAY());
SET @n_chg := JSON_LENGTH(@chg_json);
SET @n_reshow := (SELECT COUNT(*) FROM project p WHERE p.is_active = 0 AND p.id MEMBER OF (@chg_json));
SET @hide_json := (
  SELECT JSON_ARRAYAGG(p.id) FROM project p
   WHERE p.is_active = 1
     AND NOT EXISTS (SELECT 1 FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                       cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', sd DATE PATH '$.sd')) n
                       JOIN customer c ON c.name = n.cust
                      WHERE p.customer_id = c.customer_id AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd));
SET @hide_json := COALESCE(@hide_json, JSON_ARRAY());
SET @n_hide := JSON_LENGTH(@hide_json);
SET @n_same := @n_src - @n_new - @n_chg;
SET @c_new := (SELECT COUNT(*) FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k
                WHERE NOT EXISTS (SELECT 1 FROM customer c WHERE c.name = k.name));
SET @c_reshow := (SELECT COUNT(*) FROM customer c WHERE c.is_active = 0
                   AND EXISTS (SELECT 1 FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k WHERE k.name = c.name));
SET @c_hide := (SELECT COUNT(*) FROM customer c WHERE c.is_active = 1
                 AND NOT EXISTS (SELECT 1 FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k WHERE k.name = c.name));
SET @sec_counts := (
  SELECT GROUP_CONCAT(CONCAT(s.name, ' ', g.cnt) ORDER BY s.sort_order, s.section_id SEPARATOR ', ')
    FROM (SELECT n.sid, COUNT(*) AS cnt FROM JSON_TABLE(@norm, '$[*]' COLUMNS(sid SMALLINT UNSIGNED PATH '$.sid')) n GROUP BY n.sid) g
    JOIN section_code s ON s.section_id = g.sid);

-- ── 3. 미리보기 탭(미리보기와 적용 둘 다 보인다) ─────────────────────────
--  1 요약
SELECT IF(@apply = 1, '적용', '미리보기(바꾸지 않음)') AS 방식,
       @n_src AS 장표_과제, @sec_counts AS 구분별,
       @n_new AS 새로_넣음, @n_chg AS 바뀜, @n_reshow AS 그중_다시_보임, @n_hide AS 숨김, @n_same AS 그대로,
       @c_new AS 새_발주처, @c_reshow AS 다시_보일_발주처, @c_hide AS 숨길_발주처,
       @v_before AS 지금_보이는_과제, @v_before - @n_hide + @n_reshow + @n_new AS 바뀐_뒤_보이는_과제;

--  2 새로 넣을 과제
SELECT n.line AS 엑셀_행, n.sec AS 구분, n.ord AS 순서, n.cust AS 발주처, n.pname AS 사업명, n.cname AS 계약명, n.common AS 통상명칭,
       n.sd AS 계약시작일, n.ed AS 계약종료일, n.st AS 상태,
       IF(n.sd IS NOT NULL AND n.ed IS NOT NULL AND DATE_ADD(n.sd, INTERVAL 1 MONTH) <= DATE_SUB(n.ed, INTERVAL 1 MONTH), DATE_ADD(n.sd, INTERVAL 1 MONTH), NULL) AS 개발시작일,
       IF(n.sd IS NOT NULL AND n.ed IS NOT NULL AND DATE_ADD(n.sd, INTERVAL 1 MONTH) <= DATE_SUB(n.ed, INTERVAL 1 MONTH), DATE_SUB(n.ed, INTERVAL 1 MONTH), NULL) AS 개발종료일,
       IF(EXISTS (SELECT 1 FROM customer c WHERE c.name = n.cust), '', '새 발주처') AS 비고
  FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
         line INT PATH '$.line', sec VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.sec', ord INT UNSIGNED PATH '$.ord',
         st VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.st',
         cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
         cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
         sd DATE PATH '$.sd', ed DATE PATH '$.ed')) n
 WHERE NOT EXISTS (SELECT 1 FROM project p JOIN customer c ON c.customer_id = p.customer_id
                    WHERE c.name = n.cust AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd)
 ORDER BY n.line;

--  3 바뀌는 과제(바뀌는 칸마다 한 줄)
WITH m AS (
  SELECT n.line, n.cust, n.cname AS k_cname, n.sec, n.st, n.sid, n.stid, n.ord, n.pname, n.cname, n.common, n.ed,
         p.id, p.section_id AS o_sid, p.status_id AS o_stid, p.sort_no AS o_ord, p.project_name AS o_pname,
         p.contract_name AS o_cname, p.common_name AS o_common, p.end_date AS o_ed, p.is_active AS o_active
    FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
           line INT PATH '$.line', sec VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.sec', st VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.st',
           sid SMALLINT UNSIGNED PATH '$.sid', stid SMALLINT UNSIGNED PATH '$.stid', ord INT UNSIGNED PATH '$.ord',
           cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
           cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
           sd DATE PATH '$.sd', ed DATE PATH '$.ed')) n
    JOIN customer c ON c.name = n.cust
    JOIN project p ON p.customer_id = c.customer_id AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd
)
SELECT d.엑셀_행, d.발주처, d.계약명, d.칸, d.지금_값, d.장표_값 FROM (
  SELECT m.line AS 엑셀_행, m.cust AS 발주처, m.k_cname AS 계약명, 1 AS k, '숨김 해제' AS 칸, '숨김' AS 지금_값, '보임' AS 장표_값
    FROM m WHERE m.o_active <> 1
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 2, '구분', COALESCE((SELECT s.name FROM section_code s WHERE s.section_id = m.o_sid), ''), m.sec
    FROM m WHERE NOT (m.o_sid <=> m.sid)
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 3, '사업명', m.o_pname, m.pname
    FROM m WHERE NOT (m.o_pname COLLATE utf8mb4_0900_bin <=> m.pname COLLATE utf8mb4_0900_bin)
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 4, '계약명', m.o_cname, m.cname
    FROM m WHERE NOT (m.o_cname COLLATE utf8mb4_0900_bin <=> m.cname COLLATE utf8mb4_0900_bin)
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 5, '통상명칭', m.o_common, m.common
    FROM m WHERE NOT (m.o_common COLLATE utf8mb4_0900_bin <=> m.common COLLATE utf8mb4_0900_bin)
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 6, '계약종료일', COALESCE(DATE_FORMAT(m.o_ed, '%Y-%m-%d'), ''), COALESCE(DATE_FORMAT(m.ed, '%Y-%m-%d'), '')
    FROM m WHERE NOT (m.o_ed <=> m.ed)
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 7, '상태', COALESCE((SELECT s.name FROM status_code s WHERE s.status_id = m.o_stid), ''), m.st
    FROM m WHERE NOT (m.o_stid <=> m.stid)
  UNION ALL
  SELECT m.line, m.cust, m.k_cname, 8, '순서', COALESCE(CAST(m.o_ord AS CHAR), ''), CAST(m.ord AS CHAR)
    FROM m WHERE NOT (m.o_ord <=> m.ord)
) d ORDER BY d.엑셀_행, d.k;

--  4 숨길 과제. 이 과제를 가리키는 개인 과제, 과제 일정, 개발 일정 그림 수도 센다(그 표가 없거나 읽을 수 없으면 빈칸)
SET @x_cat := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_category' AND COLUMN_NAME = 'project_uid') = 1,
                 '(SELECT COUNT(*) FROM cal_category k WHERE k.project_uid = p.uid)', 'NULL');
SET @x_evt := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cal_project_event' AND COLUMN_NAME IN ('project_id', 'is_deleted')) = 2,
                 '(SELECT COUNT(*) FROM cal_project_event e WHERE e.project_id = p.id AND e.is_deleted = 0)', 'NULL');
SET @x_img := IF((SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project_schedule_image' AND COLUMN_NAME = 'project_id') = 1,
                 '(SELECT COUNT(*) FROM project_schedule_image i WHERE i.project_id = p.id)', 'NULL');
SET @g := CONCAT('SELECT c.name AS 발주처, p.contract_name AS 계약명, p.start_date AS 계약시작일, p.project_name AS 사업명, p.common_name AS 통상명칭, ',
                 's.name AS 구분, ', @x_cat, ' AS 연결된_개인_과제, ', @x_evt, ' AS 과제_일정, ', @x_img, ' AS 개발_일정_그림 ',
                 'FROM project p JOIN customer c ON c.customer_id = p.customer_id LEFT JOIN section_code s ON s.section_id = p.section_id ',
                 'WHERE p.id MEMBER OF (@hide_json) ORDER BY s.sort_order, p.sort_no, p.id');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  5 발주처 변화
SELECT d.변화, d.발주처 FROM (
  SELECT 1 AS k, '새로 넣음' AS 변화, k.name AS 발주처
    FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k
   WHERE NOT EXISTS (SELECT 1 FROM customer c WHERE c.name = k.name)
  UNION ALL
  SELECT 2, '다시 보임', c.name FROM customer c
   WHERE c.is_active = 0 AND EXISTS (SELECT 1 FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k WHERE k.name = c.name)
  UNION ALL
  SELECT 3, '숨김', c.name FROM customer c
   WHERE c.is_active = 1 AND NOT EXISTS (SELECT 1 FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k WHERE k.name = c.name)
) d ORDER BY d.k, d.발주처;

--  한꺼번에 많이 숨기기 막기(미리보기 탭을 본 뒤 멈춘다)
SET @g := IF(@n_hide * 2 <= @v_before OR @allow_mass_hide = 1, 'DO 0',
             'SELECT 1 FROM `중단: 과제 절반 넘게 숨기게 된다. 4 탭을 보고 맞으면 @allow_mass_hide 를 1 로`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

-- ── 4. 적용(@apply = 1 일 때만 바뀐다. 한 트랜잭션) ─────────────────────
START TRANSACTION;

--  발주처: 목록에 있는데 DB 에 없으면 넣는다
INSERT INTO customer (name, is_active)
SELECT k.name, 1
  FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k
 WHERE @apply = 1 AND NOT EXISTS (SELECT 1 FROM customer c WHERE c.name = k.name);
SET @r_c_new := ROW_COUNT();

--  발주처: 목록에 있는데 숨김이면 보이게
UPDATE customer c SET c.is_active = 1
 WHERE @apply = 1 AND c.customer_id > 0 AND c.is_active = 0
   AND EXISTS (SELECT 1 FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k WHERE k.name = c.name);
SET @r_c_reshow := ROW_COUNT();

--  장표에도 DB 에도 있는 과제: 다른 칸이 있는 과제만 장표 값으로 고친다(uid, 개발 날짜, 비고는 그대로)
UPDATE project p
  JOIN (SELECT n.*, c.customer_id AS cid
          FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                 sid SMALLINT UNSIGNED PATH '$.sid', stid SMALLINT UNSIGNED PATH '$.stid', ord INT UNSIGNED PATH '$.ord',
                 cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
                 cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
                 sd DATE PATH '$.sd', ed DATE PATH '$.ed')) n
          JOIN customer c ON c.name = n.cust) x
    ON p.customer_id = x.cid AND TRIM(p.contract_name) = x.cname AND p.start_date <=> x.sd
   SET p.section_id = x.sid, p.project_name = x.pname, p.contract_name = x.cname, p.common_name = x.common,
       p.end_date = x.ed, p.status_id = x.stid, p.sort_no = x.ord, p.is_active = 1
 WHERE @apply = 1 AND p.id > 0
   AND (NOT (p.section_id <=> x.sid)
        OR NOT (p.project_name COLLATE utf8mb4_0900_bin <=> x.pname COLLATE utf8mb4_0900_bin)
        OR NOT (p.contract_name COLLATE utf8mb4_0900_bin <=> x.cname COLLATE utf8mb4_0900_bin)
        OR NOT (p.common_name COLLATE utf8mb4_0900_bin <=> x.common COLLATE utf8mb4_0900_bin)
        OR NOT (p.end_date <=> x.ed)
        OR NOT (p.status_id <=> x.stid)
        OR NOT (p.sort_no <=> x.ord)
        OR p.is_active <> 1);
SET @r_chg := ROW_COUNT();

--  장표에만 있는 과제: 새로 넣는다(개발 날짜는 앱 규칙)
INSERT INTO project (section_id, customer_id, project_name, contract_name, common_name, start_date, end_date,
                     dev_start_date, dev_end_date, status_id, sort_no, is_active)
SELECT n.sid, c.customer_id, n.pname, n.cname, n.common, n.sd, n.ed,
       IF(n.sd IS NOT NULL AND n.ed IS NOT NULL AND DATE_ADD(n.sd, INTERVAL 1 MONTH) <= DATE_SUB(n.ed, INTERVAL 1 MONTH), DATE_ADD(n.sd, INTERVAL 1 MONTH), NULL),
       IF(n.sd IS NOT NULL AND n.ed IS NOT NULL AND DATE_ADD(n.sd, INTERVAL 1 MONTH) <= DATE_SUB(n.ed, INTERVAL 1 MONTH), DATE_SUB(n.ed, INTERVAL 1 MONTH), NULL),
       n.stid, n.ord, 1
  FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
         line INT PATH '$.line', sid SMALLINT UNSIGNED PATH '$.sid', stid SMALLINT UNSIGNED PATH '$.stid', ord INT UNSIGNED PATH '$.ord',
         cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
         cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
         sd DATE PATH '$.sd', ed DATE PATH '$.ed')) n
  JOIN customer c ON c.name = n.cust
 WHERE @apply = 1
   AND NOT EXISTS (SELECT 1 FROM project p WHERE p.customer_id = c.customer_id AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd)
 ORDER BY n.line;
SET @r_new := ROW_COUNT();

--  DB 에만 있는 보이는 과제: 숨긴다(2 견주기에서 정한 목록 그대로. 지우지 않는다)
UPDATE project p SET p.is_active = 0
 WHERE @apply = 1 AND p.id > 0 AND p.is_active = 1 AND p.id MEMBER OF (@hide_json);
SET @r_hide := ROW_COUNT();

--  발주처: 목록에 없고 보이는 과제가 쓰지 않는 보이는 발주처는 숨긴다
UPDATE customer c SET c.is_active = 0
 WHERE @apply = 1 AND c.customer_id > 0 AND c.is_active = 1
   AND NOT EXISTS (SELECT 1 FROM JSON_TABLE(@cset, '$[*]' COLUMNS(name VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$')) k WHERE k.name = c.name)
   AND NOT EXISTS (SELECT 1 FROM project p WHERE p.customer_id = c.customer_id AND p.is_active = 1);
SET @r_c_hide := ROW_COUNT();

--  끝 확인(적용일 때만): 보이는 과제 수 = 장표 과제 수, 장표 줄마다 보이는 과제가 꼭 하나, 다른 칸이 남은 과제 없음
SET @k_vis := (SELECT COUNT(*) FROM project WHERE is_active = 1);
SET @k_hit := (SELECT COUNT(*) FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
                  cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', sd DATE PATH '$.sd')) n
                WHERE (SELECT COUNT(*) FROM project p JOIN customer c ON c.customer_id = p.customer_id
                        WHERE p.is_active = 1 AND c.name = n.cust AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd) = 1);
SET @k_left := (
  SELECT COUNT(*)
    FROM JSON_TABLE(@norm, '$[*]' COLUMNS(
           sid SMALLINT UNSIGNED PATH '$.sid', stid SMALLINT UNSIGNED PATH '$.stid', ord INT UNSIGNED PATH '$.ord',
           cust VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cust', pname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.pname',
           cname VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.cname', common VARCHAR(2000) COLLATE utf8mb4_0900_ai_ci PATH '$.common',
           sd DATE PATH '$.sd', ed DATE PATH '$.ed')) n
    JOIN customer c ON c.name = n.cust
    JOIN project p ON p.customer_id = c.customer_id AND TRIM(p.contract_name) = n.cname AND p.start_date <=> n.sd
   WHERE NOT (p.section_id <=> n.sid)
      OR NOT (p.project_name COLLATE utf8mb4_0900_bin <=> n.pname COLLATE utf8mb4_0900_bin)
      OR NOT (p.contract_name COLLATE utf8mb4_0900_bin <=> n.cname COLLATE utf8mb4_0900_bin)
      OR NOT (p.common_name COLLATE utf8mb4_0900_bin <=> n.common COLLATE utf8mb4_0900_bin)
      OR NOT (p.end_date <=> n.ed)
      OR NOT (p.status_id <=> n.stid)
      OR NOT (p.sort_no <=> n.ord)
      OR p.is_active <> 1);
SET @ok := IF(@apply = 1, @k_vis = @n_src AND @k_hit = @n_src AND @k_left = 0, 1);
SET @g := IF(@apply = 1 AND @ok, 'COMMIT', 'ROLLBACK');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;
SET @g := IF(@ok, 'DO 0', 'SELECT 1 FROM `중단: 끝 확인 실패. 되돌렸다(아무것도 바뀌지 않았다). 6 결과 탭 없이 멈춤`');
PREPARE _g FROM @g; EXECUTE _g; DEALLOCATE PREPARE _g;

--  6 결과
SELECT IF(@apply = 1, '적용했다', '미리보기만 했다. 바꾸려면 SET @apply := 1; 로 고쳐 다시 돌린다') AS 결과,
       IF(@apply = 1, @r_new, 0) AS 새로_넣음, IF(@apply = 1, @r_chg, 0) AS 고침, IF(@apply = 1, @r_hide, 0) AS 숨김,
       IF(@apply = 1, @r_c_new, 0) AS 새_발주처, IF(@apply = 1, @r_c_reshow, 0) AS 다시_보인_발주처, IF(@apply = 1, @r_c_hide, 0) AS 숨긴_발주처,
       @k_vis AS 보이는_과제, @n_src AS 장표_과제;
