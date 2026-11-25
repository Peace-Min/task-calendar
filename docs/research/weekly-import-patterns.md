# 주간 보고 가져오기: 상용 앱 조사 (2026-11-25)

지난 보고의 글(지난주 차주계획, 미처리사항, 이번 주 일간 보고)을 이번 보고 칸으로 옮기는 방법을 상용 앱에서 찾아봤다. 출처는 각 제품 도움말 위주이고, 문서에 없는 내용은 "확인 못 함"으로 적었다.

## 1. 제품별 정리

| 제품 | 들어가는 곳 | 원천 고르기 | 넣을 곳 표시 | 넣기 전 글 보임 | 단위 | 넣은 뒤 표시 |
|---|---|---|---|---|---|---|
| 15Five Check-in | 입력 양식 안 우선순위 구역의 지난 우선순위 목록 | 고정(직전 체크인) | 항목마다 완료, 이월, 댓글 아이콘 | 보임 | 항목 | 이월 여부를 참, 거짓 칸으로 기록 |
| Status Hero | 체크인 양식 위 지난 목표 | 고정(직전) | 달성 체크 하나 | 보임 | 체크인 전체 | 이월 없음, 다시 씀 |
| Geekbot | 첫 메시지 드롭다운 "Use previous response" | 고정(직전 답) | 미리 채운 모달 | 채운 채로 보임 | 전체 | 모달에서 고쳐 제출 |
| Range Check-in | 체크인 옆 제안 패널, 백로그 | 최근 활동(기간 선택 없음) | Plan, What happened 구역으로 끌기 | 카드로 보임 | 항목 | 체크하면 Plan 에서 What happened 로 옮겨짐 |
| Asana 상태 보고 | 작성 패널의 "Previous update" 탭 | 고정(직전) | 없음(참고용) | 보임 | 확인 못 함 | 복사 단추 없음(포럼 요청 있음) |
| Linear 주기 | 없음(자동) | 끝난 주기의 미완료 | 다음 주기 | 해당 없음 | 이슈 | 자동 이월 |
| Jira 스프린트 | "Complete sprint" 대화 상자 | 미완료 전체 | 다음 스프린트, 새 스프린트, 백로그 중 고름 | 개수만 | 전체 | 이슈 이동 |
| Sunsama | 하루 계획 단계, 오른쪽 백로그 패널 | 어제 미완료(자동 또는 고르기) | 날짜 칸으로 끌기 | 보임 | 할 일 | 여러 날 넘긴 일은 보관 |
| Todoist | Today 의 Overdue 머리 "Reschedule" | 기한 지난 일 | 오늘 | 보임 | 전체 또는 끌기 | 날짜 바뀜 |
| Clockify | 시간표 아래 "Copy last week" | 고정(지난주), 활동만 또는 시간까지 | 이번 주 시간표 | 안 보임 | 전체 | 복사 못 한 줄 안내 |
| Harvest | 주 보기 "Copy over all rows from most recent timesheet" | 고정(직전) | 이번 주 | 안 보임 | 전체 | 줄마다 x 로 지움 |
| Notion | 반복 템플릿, 동기화 블록 | 템플릿 또는 원본 블록 | 새 페이지, 붙인 자리 | 보임 | 블록 | 테두리, "ORIGINAL" 표시 |
| VS Code 병합 편집기 | 충돌마다 Accept 단추 | 왼쪽 Incoming, 오른쪽 Current | 아래 Result | 보임 | 덩어리 | 확인 못 함(공식 문서 응답 실패) |
| Beyond Compare, WinMerge | 덩어리 옆 Take, 복사 화살표 | 좌우 파일 | 반대편 | 보임 | 덩어리, 줄 | 가져온 덩어리는 원래 쪽 색 유지 |
| GitHub 제안 변경 | 리뷰 댓글 안 diff | 리뷰어 제안 | 같은 줄 | 보임 | 제안 하나 또는 묶음 | 공동 작성자 커밋 |
| Gmail 답장 | 접힌 "…" 인용 | 스레드 전체(선택 영역만 인용 가능) | 답장 끝 | 접혀 있음 | 전체 | 인용 표시 |

국내 그룹웨어(다우오피스, 네이버웍스, 플로우, 하이웍스, 잔디, 비즈박스)는 공개 문서에서 "이전 보고 불러오기"를 확인하지 못했다. 네이버웍스는 공유 보고 양식만, 다우오피스는 회차별 인쇄만 나온다. Lattice 와 Teams Updates 는 지난 기록 보기만 확인했다.

출처
- 15Five: https://success.15five.com/hc/en-us/articles/50988512284443 , https://success.15five.com/hc/en-us/articles/50988309138843
- Status Hero: https://runsteady.com/blog/delivering-incremental-value/
- Geekbot: https://help.geekbot.com/en/articles/4153311
- Range: https://www.range.co/help/article/how-to-plan-your-day-with-range , https://www.range.co/help/article/how-to-write-your-first-check-in , https://www.range.co/help/article/using-the-backlog
- Asana: https://help.asana.com/s/article/smart-status , https://forum.asana.com/t/duplicate-project-status-updates/153103
- Linear: https://linear.app/docs/use-cycles
- Jira: https://confluence.atlassian.com/jirasoftware/completing-a-sprint-1688898629.html
- Sunsama: https://help.sunsama.com/docs/task-rollover-and-recurring-tasks-the-basics , https://help.sunsama.com/docs/daily-planning-the-basics
- Todoist: https://www.todoist.com/help/todoist/get-started/plan-your-day-with-the-today-view-UVUXaiSs
- Clockify: https://clockify.me/help/time-tracking/timesheet-view , https://clockify.me/help/troubleshooting/optimize-tracking/cant-copy-last-week
- Harvest: https://support.getharvest.com/hc/en-us/articles/360048687531
- Notion: https://www.notion.com/help/synced-blocks , https://www.notion.com/help/guides/automate-work-repeating-database-templates
- VS Code: https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts
- Beyond Compare: https://scootersoftware.com/v5help/using_text_merge.html , WinMerge: https://manual.winmerge.org/en/Compare_files.html
- GitHub: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/incorporating-feedback-in-your-pull-request
- Gmail: https://it.stonybrook.edu/help/kb/understanding-whats-included-in-google-mail-replies
- 네이버웍스: https://help.worksmobile.com/ko/tips/better-business-reporting/ , 다우오피스: https://daouoffice.com/cloud_guide/setting/admin_06.pdf

## 2. 공통으로 보인 점

- 상용 앱은 원천을 고르게 하지 않는다. 대부분 "직전 것" 하나로 고정하고, 다른 기간은 아예 없거나 깊이 숨긴다.
- 넣을 곳은 고르게 하지 않거나(같은 자리), 의미로 정한다(15Five 완료와 이월, Range 체크하면 What happened).
- 글을 먼저 보여 주는 쪽(15Five, Range, 병합 도구, GitHub)은 항목이나 덩어리 단위다. 통째 복사(Clockify, Harvest, Geekbot)는 미리 보기가 없고 나중에 지우게 한다.
- "어디로 들어가나"가 가장 분명한 것은 병합 도구다. 원천과 결과가 나란히 있고 화살표 방향이 곧 목적지다.

## 3. 이 앱에 맞는 갈래

| 갈래 | 본보기 | 이 사용자에게 맞을 이유 | 위험 |
|---|---|---|---|
| A. 이어받기 표(항목 줄 x 넣을 칸 열) | 15Five, Status Hero | 줄이 "무엇", 열 머리가 "어디"라서 한눈에 읽힌다. 탭, 드롭다운, 단계가 없다. | 편집 칸 셋이 낮아진다. 동그라미 열이 표처럼 보여 딱딱할 수 있다. |
| B. 나란히 비교 + 화살표 | WinMerge, Beyond Compare, VS Code | 지난 보고를 같은 칸 모양으로 옆에 두니 원문이 다 보인다. 화살표 하나뿐이다. | 가운데가 세 열이 되어 좁다. 넣을 칸이 "마지막에 누른 칸"이라 처음엔 모를 수 있다. |
| C. 서랍에서 집어서 놓기 | Range 제안 패널, Sunsama 백로그 | 집으면 넣을 수 있는 칸이 점선으로 밝아져 목적지가 화면에 직접 보인다. 미리보기 자리를 건드리지 않는다. | 서랍이 열린 동안 과제 목록이 가려진다. 끌기는 손에 익어야 한다. |
| D. 칸 안 제안 | GitHub 제안 변경, Gmail 스마트 작성 | 꼬리표가 칸 안에 있어 목적지가 따로 필요 없다. 붙을 글이 붙을 자리에 흐리게 보인다. | 칸마다 꼬리표가 붙어 지난 거부안 9번(칸 머리 아이콘)과 비슷하게 느낄 수 있다. |
| E. 통째 이어 쓰기 + 정리 | Clockify, Harvest, Geekbot | 단추 하나, 가장 조용하다. | 무엇이 어디 들어갔는지 넣은 뒤에야 알고, 지울 일이 생긴다. 시안에서는 뺐다. |

시안: A = `docs/prototypes/weekly-imp-r1.html`, B = `weekly-imp-r2.html`, C = `weekly-imp-r3.html`, D = `weekly-imp-r4.html`.
