-- 회사 서버에 앱 접속 계정(taskmgr_app)을 만들고 taskcalendar 권한을 준다.
-- 언제: taskcalendar 를 개발 PC 에서 통째로 떠서 서버에 부은 직후, 한 번.
-- 어떻게: 아래 비밀번호를 앱 배포 설정의 DbPassword 와 같은 값으로 바꾼 뒤
--   mysql -u root -p < server-app-account.sql
--   (서버 root 가 auth_socket 이면 sudo mysql < server-app-account.sql)
-- 권한은 2026-10-16 개발 PC 의 SHOW GRANTS(taskcalendar 분) 그대로다.
-- cal_todo_day_note 에 UPDATE 가 없는 것은 의도다(앱은 지우고 다시 넣는다).
-- 2026-10-21 회의실 공용화(구조 번호 15): cal_room 을 지우고 room_code 를 더했다(docs/SHARED-ROOMS.md).
-- 2026-10-22 과제 캘린더(구조 번호 16): cal_project_ 표 둘을 더했다. 둘 다 DELETE 없음(docs/PROJECT-CALENDAR-PLAN.md §4.6).
-- 2026-10-22 월간보고(구조 번호 17): project_schedule_image 를 더했다. 그림 삭제가 실제 행 삭제라 DELETE 까지(docs/MONTHLY-REPORT-PLAN.md §6.4).
--   그림은 사람마다 따로다(2026-10-23). 행을 가르는 것은 앱(세션의 사람)이고 권한은 그대로다.
-- 2026-10-26 Git, SVN 삭제(구조 번호 18): cal_entry_commit 을 지웠다. 그 GRANT 줄도 뺐다(docs/GIT-SVN-REMOVAL.md §2).
-- 2026-10-30 주간 과제투입시간(구조 번호 20, 결정 14): cal_report_weekly_hours 를 더했다. 다시 보내기가 그 주 줄을 지우고 넣어 DELETE 까지(grants-calendar.sql).
-- 2026-11-02 과제 일정 반복(구조 번호 20, docs/PC-RECUR.md): cal_project_event_except 를 더했다. 개인 cal_entry_except 와 같은 SELECT, INSERT, DELETE(grants-calendar.sql).
-- 2026-11-04 과제 탭 다른 과제 보기(구조 번호 21, docs/PC-WATCH.md): cal_project_watch 를 더했다. SELECT, INSERT, DELETE(grants-calendar.sql).
-- 2026-11-06 일간보고 과제별 줄(구조 번호 22, docs/DB-V22-REPORT-HOURS.md): 안 쓰는 표 셋(cal_task_hours, cal_migration_log, cal_user_pref)을 지웠다.
--   그 GRANT 줄도 뺐다. cal_report_hours, cal_report_daily, cal_report_weekly_hours 의 새 칸과 색인은 표 단위 권한이 그대로 닿는다.
-- 2026-11-19 과제 일정 결과와 참여자(구조 번호 23, docs/PC-EVENT-INLINE.md): cal_project_event_member 를 더했다. SELECT, INSERT, DELETE(grants-calendar.sql).
--   cal_project_event 의 결과 칸 셋은 표 단위 권한이 그대로 닿는다.
-- 2026-12-04 알림 종(구조 번호 25, docs/NOTIFY-BELL.md): cal_notice, cal_notice_recv 를 더했다. 둘 다 SELECT, INSERT, UPDATE, DELETE(grants-calendar.sql).
-- 2026-12-10 휴가 계산기(구조 번호 27, docs/LEAVE-CALC.md): cal_leave_kind(SELECT), cal_leave_year(SELECT, INSERT, UPDATE), cal_leave_day(SELECT, INSERT, UPDATE, DELETE)를 더했다(grants-calendar.sql).
-- 파일에 바꾼 비밀번호를 남기지 말 것. 실행 뒤 이 줄을 다시 자리표시로 되돌린다.

CREATE USER IF NOT EXISTS 'taskmgr_app'@'%' IDENTIFIED BY 'CHANGE_ME_ON_DEPLOY';

GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`app_user` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_attendance` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_category` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, DELETE ON `taskcalendar`.`cal_entry_except` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_entry` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_leave_day` TO 'taskmgr_app'@'%';
GRANT SELECT ON `taskcalendar`.`cal_leave_kind` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`cal_leave_year` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_notice` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_notice_recv` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT ON `taskcalendar`.`cal_project_change` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`cal_project_event` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, DELETE ON `taskcalendar`.`cal_project_event_except` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, DELETE ON `taskcalendar`.`cal_project_event_member` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, DELETE ON `taskcalendar`.`cal_project_watch` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`cal_report_daily` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_report_hours` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`cal_report_weekly` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_report_weekly_hours` TO 'taskmgr_app'@'%';
GRANT SELECT ON `taskcalendar`.`cal_schema_meta` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, DELETE ON `taskcalendar`.`cal_todo_day_note` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_todo` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`cal_user_rev` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`customer` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`org_unit` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`project` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`project_schedule_image` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`room_code` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`section_code` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON `taskcalendar`.`status_code` TO 'taskmgr_app'@'%';
GRANT SELECT, INSERT, UPDATE ON `taskcalendar`.`title_code` TO 'taskmgr_app'@'%';

SHOW GRANTS FOR 'taskmgr_app'@'%';
