# 수행과제 캘린더 위키

사내 일정과 과제를 관리하는 위젯 **수행과제 캘린더**의 사용 및 운영 안내입니다. 개발 기록은 저장소의 `docs/`, 배포 절차는 `DEPLOY.md` 가 정본입니다.

## 사용자

- [창 버튼과 트레이](창-버튼과-트레이): 맨 앞에 띄우기, 부착, ☰, ✕(트레이를 쓰면 숨기기)
- [과제 캘린더](과제-캘린더): 개인 / 과제 탭, 내 과제에 넣은 공식 과제의 공용 일정, 그날 일정 목록과 [수정], 다른 사람과 동시에 고쳤을 때, 언제 새로 읽나, 최근 변경, 개인 일정에 등록, 상단바 공유 날짜 이동과 과제 일정 검색(0.30.0), 상세 창에서 바로 고치는 참여자, 메모, 결과(0.30.0), 일정 말풍선과 칩을 누르면 바로 상세 창(0.30.0), 통상명칭 대신 보이는 표시 이름(0.32.0 부터)
- [알림](알림): 상단바의 종과 빨간 숫자, 내가 참여자인 과제 일정이 바뀌었을 때와 관리자 전체 메시지, 알림 화면(왼쪽 목록, 오른쪽 자세히, [이 일정 달력에서 찾기], 내 목록에서 지우기), 새 알림 토스트, 관리자가 전체 메시지 보내기(0.32.0 부터, 서버 DB 구조 25)
- [사용자 정보 창](사용자-정보-창): 상단바 👤, 계정과 권한, 휴가 한 줄과 [휴가 계산기], 내 기록 잔디(최근 26주 기록한 날, 근태, 개인, 과제 분류)(휴가와 내 기록은 0.33.0 이후)
- [휴가 계산기](휴가-계산기): 사용자 정보 창의 휴가 줄과 [휴가 계산기], 일간 보고 [휴가] 8시간은 연차, 4시간은 반차로 저절로 기록, 게이지, 내역, 달별 보기, 기간 넣기, 해마다 전체 일수(적지 않으면 12일)(0.33.0 이후, 서버 DB 구조 27)
- [근태 보고](근태-보고): 근태 탭 [일간 | 주간 | 월간](2026-11-26 부터 개인, 과제 탭과 같은 맨 위 줄), 보고 검색(2026-11-26), 달력, 따로 뜨는 근태 창과 그 안의 [일간 보고 | 주간 보고] 탭(2026-12-11 개발), 개인 일정이나 보고한 날짜에서 불러오기, 고정 과제(0.30.0), 근태 보고 설정(자동 가져오기, 2026-11-30), 이 PC 임시 저장과 작성 취소(0.30.0), 회사에 보고(기록 저장까지 끝나야 성공), 월간(월간 보고 DOCX), 주간보고 목록 찾기(2026-11-27 부터 한 달 화면과 검색), 같은 이름 과제의 블록 나누기와 회사 글 합치기(0.32.0 부터)
- [근태 주간 보고](근태-주간-보고): 근태 탭 [주간], 한 달 화면의 주 카드(상태, 과제별 시간 막대, 합계, 2026-11-27)와 달에 걸친 주, 진행사항과 차주계획 과제 블록, 과제투입시간 합계, 입력 방식(자유 입력, 과제별)과 주간 보고나 일간 보고 전체 가져오기(0.30.0, [입력 방식과 과제별 화면](근태-주간-보고#입력-방식과-과제별-화면-0300)), 인트라넷 폼 모양 미리보기, 기간 고르기
- [보고서 회사 전송](보고서-회사-전송), [보고서 글 편집](보고서-글-편집): 지워진 기능의 안내(보고서 창은 2026-11-03 에 없어짐, 지금은 근태 탭)
- [월간 보고](월간-보고): 근태 [월간] 화면, 회사 월간보고 양식 .docx 저장, 자동으로 채우는 칸(수행 실적, 기타)과 직접 쓰는 칸, 개발 일정 그림, 저장 위치, Word 와 한컴
- [개인 및 타인 일정 월간/주간 모드](Person-Schedule): 상단 [월간 | 주간] 전환, 주간은 과제별 줄 표(같은 공식 과제는 상대와 나를 한 줄에), 7일 이동, 창별 보기 설정 기억
- [과제 필터와 보기](과제-필터): 날짜 줄 [월간 | 주간] 옆 ⚲ 보기 단추 하나로 기록 종류([전체 | 일정 | 할 일] 한 줄 고르기)와 과제 고르기, 단추 요약, 이 PC 에 기억, 달력과 패널과 할 일 목록 팝업에 같은 보기
- [개인 달력 패널](개인-달력-패널): 오른쪽 패널은 고른 날짜만(일정 n, 할 일 n 두 묶음), 머리의 [+ 추가] 하나, 맨 아래 할 일 목록 줄과 팝업(기한 초과, 기한 없음, 완료), 칸 안은 일정 다음 할 일(넘치면 +n개 더보기), 칩을 누르면 강조
- [다른 사람 일정 보기](다른-사람-일정-보기): 툴바의 '👥 다른 사람 일정', 사람/조직도 탭, 즐겨찾기와 최근 본 사람, 사람 바꾸기, 보이는 것과 안 보이는 것, 밀도, 겹쳐 보기와 나란히 보기, 시간 겹침
- [날짜 누르기와 기간 일정](날짜-누르기와-기간-일정): 여러 날 일정과 할 일의 막대 모양, 무엇을 누르면 어느 날짜가 선택되는지, 잡은 날 기준으로 끌어 옮기기
- [일정 입력 창](일정-입력-창): 모든 칸이 보이는 한 화면 입력 창, 과제 칸 묶음 머리와 10분 단위 시각 칸(0.30.0), 반복(안 함, 매주, 매월)과 예전 세부 값 보존, 좁은 창의 아래 시트
- [내 과제와 과제 추가](내-과제와-과제-추가): 내 과제 목록(구분 열, ⋯ 메뉴, 수정, 합치기, 빼기), 과제 추가 창(공식 과제 표, 일반 과제), 공식 과제로 연결
- [과제 순서 바꾸기](과제-순서-바꾸기): '🏷️ 내 과제'에서 ⠿ 끌기나 ⋯ 메뉴로 순서를 정하면 근태 보고와 월간 순서가 따라갑니다
- [장소 입력과 회의실](장소-입력과-회의실): 장소 칸에서 회사 공용 회의실을 고르거나 직접 적습니다. 목록은 관리자가 관리합니다
- [기본 과제 휴가와 기타](기본-과제-휴가와-기타): 늘 있는 휴가, 기타 과제, 과제 삭제 시 데이터 삭제, 다른 과제와 합치기
- [서버 연결이 끊겼을 때](서버-연결이-끊겼을-때): 화면에 무엇이 뜨고, 무엇을 하면 되는지
- [앱 업데이트와 서버 갱신](앱-업데이트와-서버-갱신): 새 버전 알림, 서버 갱신 중, 업데이트 필요, 설치 실패, 관리자 문의 카드와 할 일
- [사용 영상](사용-영상): "?" 의 [사용 영상], 켤 때 한 번 묻기와 세 단추, 운영자가 올리는 guide 폴더와 판 번호 올리기
- [지운 기능](지운-기능): XML 가져오기(2026-11-26), XML로 내보내기와 과제 데이터 내보내기(0.30.0, 회의 보안 의견), Git, SVN 연동(2026-10-26, 커밋 기록은 바꾸지 않고 지움), 선진행 잠금과 '진행중만'(2026-10-26), 보고서 버튼과 창, 옛 일간 주간 탭, 인트라넷 일간 출처, 기간 빠른 단추(2026-11-03), 패널 탭과 새 기록 단추, 달력 칸 할 일 구역, 근태 가져오기 서식(2026-11-03 ~ 11-06), 근태 일간의 전체 초기화와 미리보기 탭(0.30.0)

## 운영·관리자

- [구성원 소속별 편집](구성원-소속별-편집): 조직 선택, 구성원 수정, 전체 명부 하나를 기준으로 소속 안 순서 조정

- [설치기 런타임](설치기-런타임): 공유폴더 업데이트용과 처음 설치용 Full, WebView2 준비 및 미설치 PC 차단
- [관리 화면](관리-화면): '⚙ 관리' 한 화면에서 구성원, 직급/소속, 공식 과제, 발주처, 구분/상태, 휴지통을 관리하고, 모두에게 전체 메시지를 보냅니다(0.32.0 부터). 과제마다 앱 화면에 보일 표시 이름을 적습니다(0.32.0 부터)
- [공식 과제 순서와 거르기](공식-과제-순서와-거르기): 구분 안 No 순서, 끌기와 ⋯ 메뉴로 옮기기, 상태 체크박스, 구분, 상태와 날짜는 서로 따로(2026-10-26)
- [서버 장애 시 동작과 진단](서버-장애-시-동작과-진단): 장애 종류별 동작, 재연결 주기, 로그 보는 법, 자주 나는 원인

## 개발·QA

- [화면 파일 구조](화면-파일-구조): 화면별 파일(core, main, admin), 고칠 때 지킬 것, 버전 번호 위치
- 기획서: [`docs/OFFLINE-RESILIENCE.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/OFFLINE-RESILIENCE.md)
- 실 위젯 장애 주입 루프: `tests/loop-offline.mjs` (디버그 실행에서만 동작)
- 과제 순서 기획서: [`docs/CATEGORY-ORDER.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/CATEGORY-ORDER.md), 실 위젯 루프 `tests/loop-category-order.mjs`
- 기간 칩 클릭 버그 기획서: [`docs/BUG-RANGE-CHIP-CLICK.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/BUG-RANGE-CHIP-CLICK.md), 실 위젯 루프 `tests/loop-range-chip.mjs`
- 타인 일정 보기 기획서: [`docs/PEER-VIEW-FULL.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PEER-VIEW-FULL.md), [`docs/PEER-OVERLAY-REDESIGN.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PEER-OVERLAY-REDESIGN.md), [`docs/PEER-SIDE-BY-SIDE.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PEER-SIDE-BY-SIDE.md), [`docs/PEER-PICKER.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PEER-PICKER.md), [`docs/PEER-PICKER-ORG.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PEER-PICKER-ORG.md), [`docs/PEER-ORG-RECENT.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PEER-ORG-RECENT.md)
  - 루프: `tests/loop-peer-view.mjs`, `tests/loop-peer-frame.mjs`
- 관리 화면 기획서: [`docs/ADMIN-HUB.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/ADMIN-HUB.md), 루프 `tests/loop-admin-hub.mjs`
- XML 병합 제거 기획서: [`docs/XML-MERGE-REMOVAL.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/XML-MERGE-REMOVAL.md)
- 기본 과제 기획서: [`docs/DEFAULT-TASKS.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/DEFAULT-TASKS.md), 실 위젯 루프 `tests/loop-default-tasks.mjs`
- 보고서 글 편집 기획서: [`docs/REPORT-EDIT.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/REPORT-EDIT.md), 실 위젯 루프 `tests/loop-report-edit.mjs`
- 주간 글 편집 기획서: [`docs/WEEKLY-EDIT.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/WEEKLY-EDIT.md), 실 위젯 루프 `tests/loop-weekly-edit.mjs`
- 버전 관문 기획서: [`docs/VERSION-GATE.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/VERSION-GATE.md), 운영 정본 [`docs/DB-RELEASE-OPS.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/DB-RELEASE-OPS.md), 실 위젯 루프 `tests/loop-schema-gate.mjs`
- 개인 탭 개선 기획서: [`docs/PERSONAL-IMPROVE-PLAN.md`](https://github.com/Peace-Min/task-calendar/blob/feat/personal-improve/docs/PERSONAL-IMPROVE-PLAN.md), 화면 시험 `tests/personal-improve.test.mjs`, 실 위젯 루프 `tests/loop-personal-improve.mjs`
- 개인 및 타인 일정 월간/주간 모드 기획서: [`docs/PERSONAL-PEER-WEEK-VIEW.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PERSONAL-PEER-WEEK-VIEW.md), 화면 시험 `tests/personal-peer-week-view.test.mjs`
- 과제 공용 캘린더 기획서: [`docs/PROJECT-CALENDAR-PLAN.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PROJECT-CALENDAR-PLAN.md), 실 위젯 루프 `tests/loop-project-calendar.mjs`, DB 계약 `tests/db-project-calendar.mjs`
- 월간보고 기획서: [`docs/MONTHLY-REPORT-PLAN.md`](https://github.com/Peace-Min/task-calendar/blob/feat/monthly-report-plan/docs/MONTHLY-REPORT-PLAN.md), 화면 시험 `tests/monthly-report.test.mjs`, 실 위젯 루프 `tests/loop-monthly-report.mjs`
- 사용 영상 규칙과 구현 메모: [`docs/GUIDE-VIDEOS.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/GUIDE-VIDEOS.md), 화면 시험 `tests/guide-videos.test.mjs`, 실 위젯 루프 `tests/loop-guide-videos.mjs`
- 과제 관리 화면 개선 기획서(No 순서, 상태 체크박스, 연결 규칙 삭제): [`docs/PROJECT-ADMIN-UX.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/PROJECT-ADMIN-UX.md), 이관 조각 `db/deploy/migrations/v19-project-order.sql`(구조 19), 시험 `tests/project-order.test.mjs`, `tests/project-order-web.test.mjs`
- Git, SVN 삭제 기획서: [`docs/GIT-SVN-REMOVAL.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/GIT-SVN-REMOVAL.md), 이관 조각 `db/deploy/migrations/v18-remove-git.sql`(구조 18), 시험 `tests/git-removal.test.mjs`, `tests/git-removal-web.test.mjs`
- 알림 기획서: [`docs/NOTIFY-BELL.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/NOTIFY-BELL.md), 이관 조각 `db/deploy/migrations/v25-notice.sql`(구조 25), 시험 `tests/notice-host.test.mjs`, `tests/notice-web.test.mjs`, 실 위젯 루프 `tests/loop-notice.mjs`
- 휴가 계산기 기획서: [`docs/LEAVE-CALC.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/LEAVE-CALC.md), 이관 조각 `db/deploy/migrations/v27-leave.sql`(구조 27), 시험 `tests/leave-host.test.mjs`, `tests/leave-web.test.mjs`, 실 위젯 루프 `tests/loop-leave.mjs`
- 화면 혼란 3건 기획서: [`docs/UI-CLARITY-2026-10-01.md`](https://github.com/Peace-Min/task-calendar/blob/feat/db-app/docs/UI-CLARITY-2026-10-01.md)
