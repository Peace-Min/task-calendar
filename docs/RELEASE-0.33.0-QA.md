# 0.33.0 배포 전 점검(시니어 QA, 배포 담당 관점)

상태: 기획과 결과. 12/09 밤에 한 번 하고(사용자 퇴근 중), 12/10 사용자 검토 뒤 휴가 계산기를 다시 짜 처음부터 다시 했다. 아래 결과는 12/10 것이다. 틀은 [0.26.0 점검](RELEASE-0.26.0-QA.md)과 같다. 사용자는 퇴근해 있어 열린 질문은 추천 기본값으로 진행하고 "사용자 미확인"으로 적는다.

## 범위
- 기준: 0.32.0(`4ae6b5c`, DB 구조 26). 폐쇄망 서버는 12/09 0.32.0 배포로 구조 26 이다. 이번 판은 **DB 구조 26 에서 27**: release SQL 은 이관 조각 v27(휴가 표 둘) 하나만 돈다.
- 갈래 `feat/leave-calc`. 호스트는 `widget/LeaveDb.cs`, `widget/LeaveHost.cs`(새), `NoticeDb.cs`, `NoticeHost.cs`, `DbGate.cs`, `ProjectDb.cs`, `MainWindow.xaml.cs`. 나머지는 앱 html, 정본과 권한 파일, 시험, 리허설 도구, 문서.
  - 휴가 계산기(구조 27): 상단바 "휴가 사용/전체" 단추와 팝오버. 전체는 본인이 적고 기본 12일, 쓴 일수는 보낸 일간 보고의 근태(휴가 1, 반차 0.5)로 센다, 직접 보정 줄. 기획 [LEAVE-CALC.md](LEAVE-CALC.md).
  - **12/10 다시 짬(배포 전, 12/09 산출물은 아무 데도 올리지 않음, 사용자 확인)**: 표 셋(cal_leave_kind 종류, cal_leave_year 해마다 전체, cal_leave_day 날짜별 기록), 직접 보정 표 없앰. 일간 보고를 보낼 때 [휴가] 8시간은 연차, 4시간은 반차로 그날 기록을 넣는 한 방향 연결(보고와 같은 트랜잭션, 세이브포인트로 실패해도 보고는 저장). 계산기는 보고와 무관한 개인 기록이고 근태에서 들어온 줄에만 "근태" 표시. 게이지, 내역, 달별 세 보기, 기간 넣기. 단추 "휴가 남은 일수". 기획 [LEAVE-CALC.md](LEAVE-CALC.md).
  - 알림 목록 정리: 왼쪽 줄은 제목과 시각만(관리자 메시지는 "관리자" 표시), 오른쪽 제목 아래 "누가 무엇을 했는지" 한 줄, 단추 [이 일정 달력에서 찾기], 줄마다 ✕ 와 [모두 지우기](안 읽은 것도, 내 받음 줄만). 구조 변경 없음.

  - **12/10 밤 더함(사용자 퇴근 전 지시 "현재작업까지 포함해서 작업 완료후 배포 준비")**: 휴가 계산기를 상단바에서 빼서 사용자 정보 창 안 "휴가" 한 줄과 [휴가 계산기] 단추로 옮김(상단바는 0.32.0 그대로), 계산기는 게이지 하나(보기 전환, 내역, 달별 없앰). 다른 세션의 "내 기록 잔디"(갈래 feat/usage-grass, 사용자 정보 창, 서버 DB 구조 그대로)를 병합하고 GitHub 규칙(기본 최근 1년 53주, 오른쪽 연도 목록, 해를 고르면 1월부터 12월, 칸 10px, 창 856px)으로 바꿈. 위키 [사용자 정보 창](wiki/사용자-정보-창.md), 명세 [USAGE-GRASS.md](USAGE-GRASS.md).

## 위험(높은 순)
1. **release SQL(26 에서 27)**: 닫힘과 열림, 다시 돌리기, 중간 실패 뒤 이어 가기, 안전 갱신 모드(1175), 권한(표마다 권한을 주는 서버면 휴가 표 둘).
2. **보고에서 휴가로 넘기기**: [휴가] 시간 합과 종류 맞추기, 다시 보낸 보고, 실패해도 보고 저장, 남의 줄을 건드리지 않는지. 기간 넣기의 주말과 공휴일, 묶음 고치기.
3. **알림 지우기**: 내 받음 줄만, 원본 사건과 다른 사람 줄 그대로, 커서 뒤 새 알림 그대로, 종 숫자.
4. **상단바 폭**: 새 단추로 머리 줄이 늘거나 출렁이지 않는지(실측으로 맞춘 경계).

## 점검 항목과 방법
| # | 항목 | 방법 |
|---|---|---|
| A | 릴리스 SQL, 전환 창 | `tools/db-rehearsal/rehearse-upgrade-24-27.mjs --version 0.33.0`: 구조 26(폐쇄망 경로)과 24 DB 를 일회용으로 세워 release SQL(앞에 `sql_safe_updates=1`)을 돌린다. 정본 27 과 같음, 데이터 보존, 다시 돌리기, 실패 경로. 빌드 뒤 실제 Setup 해시(`--sha256`)로 한 번 더 |
| B | 호스트 리뷰 | 작업 트리의 `widget/`, `db/deploy/`, `tools/db-rehearsal/`(Opus, 보고만) |
| C | 웹 리뷰 | 작업 트리의 html(Opus, 보고만, B 와 한 번에) |
| D | 실제 위젯 | 휴가 단추와 계산기(세 보기, 근태 표시, 넣기와 고치기 칸), 알림 목록과 자세히, ✕, [이 일정 달력에서 찾기], 상단바 폭 훑기 |
| E | 회귀 | 전체 strict, 실DB 루프 `dist/rehearsal/run-loops.ps1`(이번 판 주력: loop-leave 를 목록에 더함, loop-notice), Release 컴파일 |
| F | 위키와 배포 문서 | 새 위키 [휴가 계산기], 알림 위키에 0.33.0 줄, CHANGELOG v0.33.0, DB-RELEASE-OPS 4.2 권한과 리허설 줄. 앱 안 패치노트와 RELEASE_NOTES 는 버전 올릴 때 |

## 결과(2026-12-10, 다시 짠 설계)

### 판정
P0 없음. 리뷰 P1 하나(주말이 낀 묶음을 그대로 저장하면 그 주말 날이 지워짐), P2 하나(구조 27 인데 휴가 표가 없는 DB 막기), P3 다섯을 고쳤다. 리허설 33/0, 실DB 루프 39/39, strict 는 아래.

### 항목별
| # | 항목 | 결과 |
|---|---|---|
| A | 릴리스 SQL, 전환 창 | 통과 33/0. 26 에서 27: 구조 27, 열림, information_schema 가 정본 27 과 같음(표 31개), 옛 데이터 그대로, 종류 표에 연차와 반차 두 줄(다시 돌려도 두 줄), 앱 쓰기(기간, 덮어쓰기, 지우기), CHECK 와 FK. 24 에서 27 은 v25 에서 v27 연달아. 다시 돌리기 그대로. 실패 경로 f1 에서 f6, f6(번호만 27 인 26 DB)은 이제 "구조 27 인데 새 휴가 표가 없다" 로 멈춤을 검사 |
| B, C | 리뷰(Opus, 한 번에) | P0 없음. 세이브포인트(실패하면 그 지점으로, 되돌리기도 실패하면 휴가 없이 보고만 다시), 세션 신원, 매개변수 SQL, 쓰기마다 user_id 조건, v27 조각(DELETE 없음, UPDATE 는 키 WHERE, 닫힘 확인, 검증), 정본과 권한 파일 일치, 웹 esc, guardEdit, 고정 크기 확인. 고친 것은 아래 |
| D | 실제 위젯(CDP, 개발 DB) | 단추 "휴가 8.5", 게이지(도넛, 전체 바로 고치기, 최근 줄), 내역(통장 모양 두 줄, 남은 일수, 올해 전체 +12), 달별(열두 달 막대, 고른 달 줄), 넣기와 고치기 칸, 근태 표시. 첫 캡처에서 내역 보기의 메모가 잘리고 머리가 없던 것을 찾아 시안 C 대로 고쳤다. 알림 자세히는 참여자 칩과 "-" 에서 줄 높이와 단추 위치가 같다. 캡처 `dist/qa-morning/release-0.33.0/captures-1210/` |
| E | 회귀 | 실DB 루프 39/39(`dist/rehearsal/loops-20261210-131405.txt`, loop-leave 24/0 에 보고로 휴가 넣기 포함, loop-notice 40/0). 고치기 전 판 한 번은 loop-org-title 이 관리 창을 못 찾아 판정 없음(창 타이밍, 이번 변경과 무관)이었고 고친 판에서 통과 |
| F | 위키와 배포 문서 | [휴가 계산기](wiki/휴가-계산기.md) 새로 씀(종류 더하는 SQL 포함), [기본 과제 휴가와 기타](wiki/기본-과제-휴가와-기타.md) FAQ, 알림 위키 0.33.0 줄, CHANGELOG, RELEASE_NOTES, 패치노트, DB-RELEASE-OPS 4.2(권한 세 표, 막는 검사) |

### 12/10 밤 더한 범위(사용자 정보 창, 잔디)
| # | 항목 | 결과 |
|---|---|---|
| A | 릴리스 SQL | 구조 그대로 27(새 표, 칸 없음). 마지막 빌드 해시로 리허설은 아래 관문 |
| B, C | 리뷰(Opus, 한 번에) | P0, P1 없음. 상단바는 0.32.0 과 같음(4ae6b5c 대조), 세션 신원, 매개변수 SQL, 유니온 갈래마다 사람 조건, 오늘 뒤 자름. 고친 것: P2 과제 기록이 이름 기준이라 같은 이름 사용자의 기록이 섞이던 것(같은 이름 활성 사용자가 둘 이상이면 과제 칸을 세지 않음, 한계는 USAGE-GRASS.md, 다음 구조 판 후보 cal_project_change.actor_user_id), P2 변경 이력 표 전체 훑기 줄임(연도 목록은 최근 1년 요청에서만, 첫 해는 첫 줄에서 멈춤), P3 계정 바뀜 중 잔디 빈 채로 남음, 팝오버가 창 본문 스크롤을 따라가게, 팝오버 초점 가두기와 맨 위 창일 때만 Esc, 아주 작은 창, 잔디 키보드(화살표), 좁은 창에서 오늘 쪽 먼저, 856px 은 잔디가 있을 때만, 창 명령 가드 |
| D | 실제 위젯(CDP, 개발 DB) | 사용자 정보 창 휴가 줄(8.5일 남음, 전체 12, 사용 3.5, 막대, [휴가 계산기]), 계산기 게이지, 잔디 최근 1년과 2026(1월부터, 오늘 뒤 비움), 상단바 휴가 단추 없음. 분류 막대가 넓어진 창 절반에서 끊기던 것을 찾아 끝까지 늘림. 캡처 `dist/qa-morning/release-0.33.0/captures-1210/`(g1, g2, g3, m0) |
| E | 회귀 | 리뷰 고치기 전 판 실DB 루프 39/39(`loops-20261210-192802.txt`, loop-leave 25/0 은 사용자 정보 창에서 여는 길). 고친 판은 아래 관문 |

### 12/11 아침 더한 범위(검토 뒤 손질)
| # | 항목 | 결과 |
|---|---|---|
| A | 릴리스 SQL | 구조 그대로 27. 호스트 잔디 명령만 바뀜(usageGrassGet 은 { year, withYears } 만, 최근 1년 없앰) |
| B, C | 바꾼 것 | 잔디는 해마다(기본 올해, 연도 목록은 기록이 처음 있는 해부터 올해까지). 휴가 계산기 머리는 "휴가 ‹ 2026 ›" 를 왼쪽에, 오른쪽 끝은 ✕ 만. 줄 일수는 소수 한 자리(2.0, 0.5). 단추 [+ 휴가 입력], [입력]. [입력]과 [저장] 글자 가운데(실측 좌우 15px). 열 때 초점은 팝오버 틀(전체 칸 아님). 사용자 정보 창은 UI 검토(dist/proto/leave-calc/userinfo-review.md) 시안 B: 계정 네 줄 표, 오른쪽 휴가 칸(104px 도넛, 전체와 사용), 분류 전환은 "내 기록" 옆, 격자와 고른 날과 범례는 상자 하나, 연도 목록은 상자 오른쪽(48px, 고른 해는 연한 바탕과 왼쪽 주황 선), 막대는 상자 폭 |
| D | 실제 위젯(CDP, 개발 DB) | 넣기와 고치기 칸, 사용자 정보 창 시안 B, 계산기를 연 모습. 캡처 `dist/qa-morning/release-0.33.0/captures-1210/`(a2~a5, b1, b2) |
| E | 회귀 | 관련 시험 15개 파일 940/0/0, 실DB 루프 39/39(`dist/rehearsal/loops-20261211-110647.txt`) |
| F | 위키와 문서 | USAGE-GRASS.md 4절, LEAVE-CALC.md 2절, 위키 사용자 정보 창과 휴가 계산기, 패치노트, RELEASE_NOTES, CHANGELOG |

### 12/11 오후 더한 범위(세 갈래 병합)
| # | 항목 | 결과 |
|---|---|---|
| A | 릴리스 SQL | 구조 그대로 27. 세 갈래 모두 웹만 바꿈(호스트와 DB 무관) |
| B | 병합 | 주간 보고 시간 막대(5a742c2, feat/leave-calc 위 커밋), feat/text-fit(79d5b8b), feat/attend-tabs(b185a42). 세 번 모두 충돌 없음. 겹치는 시험 6개 파일 244/0/0 |
| C | 근태 창 탭 | 기획 docs/ATTEND-TABS.md(R1~R17), 독립 리뷰 P1 둘, P2 하나, P3 넷 고침, attend-tabs 28/0, 그 갈래 strict 4541/0/0. QA docs/ATTEND-TABS-QA.md |
| C | 주간 시간 막대 | 안 C(40시간 끝, 8시간 눈금, 근무 시간 바탕, 모든 과제 범례, 같은 색 빗금). 관련 시험 195/0, 다섯 테마와 720, 600px 확인 |
| C | 이름 잘림 원칙 | docs/TEXT-FIT.md, 공용 표 엔진 kind:'name' 과 dtPlan(docs/DATA-TABLE.md 9절), text-fit 24/0, 그 갈래 strict 4537/0/0 |
| D | 실제 위젯(CDP, 개발 DB) | loop-text-fit 800, 1000, 1400px 여섯 화면 205/0/0(판정 불가 0, 건너뜀 12 는 가짜 사용자와 일정 묶음 머리). 측정 중 과제 탭 주간 이름 칸을 화면 폭 비례(170~240px, 세 줄)로 고침. 캡처 dist/qa-morning/text-fit/. 근태 창 탭은 실위젯을 버전 관문에서 봄(아래) |
| F | 문서 | 패치노트 0.33.0 에 세 줄, RELEASE_NOTES, CHANGELOG, 위키 근태 보고와 근태 주간 보고, run-loops 목록에 loop-text-fit |

### 12/11 저녁 더한 범위(새 버전 알림, 잔디 순서)
| # | 항목 | 결과 |
|---|---|---|
| A | 릴리스 SQL | 구조 그대로 27. 알림 종류 칸(VARCHAR)에 release 를 더할 뿐, 이관 조각 없음. 권한도 그대로(cal_notice, cal_notice_recv INSERT) |
| B | 호스트 | noticeReleaseEnsure(메인 창 전용, 인자 없음, 판 번호는 어셈블리, 세션 사람만, 사건 행 FOR UPDATE 로 확인 뒤 사건과 받음 한 줄씩 한 트랜잭션). 관리 화면 전체 메시지 목록은 kind='broadcast' 만 읽어 섞이지 않음 |
| C | 웹 | 종류 release, 표시 "새 버전", 시간순(고정 없음), 자세히는 패치노트 그 판(핵심, 그 외, 변경사항 전체 보기). 릴리스마다 #patchModal 판 머리 data-notice="1" 로 켬(기본 꺼짐, 0.33.0 켬). 내 기록 분류 순서 개인, 과제, 근태 |
| D | 실제 위젯(개발 DB) | 첫 실행에 사건 1, 받음 1(title v0.33.0, detail {v:1,version}), 계정 표시 tc_releaseSeen. 표시를 지우고 다시 켜도 사건 1, 받음 1 그대로(중복 없음). 캡처 captures/r1-release-notice.png |
| E | 시험 | release-notice 새 파일, notice-host, notice-web, version-sync, text-fit, usage-grass-web 맞춤. 관련 11파일 450/0, 스위치 뒤 33/0 |
| F | 문서 | NOTIFY-BELL.md 2.4절, NOTICE-DELIVERY.md, 위키 알림(0.33.0 부터), 패치노트와 RELEASE_NOTES, CHANGELOG 한 줄 |

### 12/14 더한 범위(새 버전 알림 짧게, 알림 머리 정리)
| # | 항목 | 결과 |
|---|---|---|
| A | 릴리스 SQL | 구조 그대로 27. 웹만 바뀜 |
| B, C | 바꾼 것 | 새 버전 알림 자세히 A+B(핵심 상자와 [열기], 그 외 넷, 외 n개). 짧은 글 data-short, [열기] data-open(leave). 줄 누름은 변경사항 창 그 줄로 굴리고 강조(창 모양은 그대로). 0.33.0 패치노트 순서 중요도 순. 알림 머리 거르기 없앰, 모두 읽음과 모두 지우기 글자 단추, 세로 선, ×. 시안 dist/proto/release-notice/prototype.html(사용자 조작 확인) |
| D | 실제 위젯(CDP, 개발 DB) | 자세히 짧은 모양, 줄 누름으로 변경사항 창 그 줄 강조, [열기]로 알림 닫고 사용자 정보 창과 휴가 계산기. 캡처 captures/r2-compact.png, r3-patch-flash.png, r4-open-leave.png |
| E | 시험 | release-notice 27/0, 관련 묶음 446/0, 전체 strict 4594/0/0 |
| F | 문서 | NOTIFY-BELL.md 2.4와 8.2, 위키 알림, RELEASE_NOTES 순서, CHANGELOG |

### 리뷰에서 고친 것
- P1: 기간 묶음은 두 날이 모두 일하는 날일 때만 잇고, 고치기에서 기간을 그대로 두면 묶음 날짜를 그대로 쓴다.
- P2: 구조가 이미 27 이상이어도 휴가 표 셋과 종류 줄이 있는지 보고, 없으면 멈춘다(옛 0.33.0 빌드가 돌았던 DB 막기).
- P3: 고치기를 leaveSave 한 번(remove 를 같은 트랜잭션), 세이브포인트 만들기를 try 안으로, 글자가 아닌 메모 거절, 계정이 바뀌면 쓰기 대기 비움, 달별 보기는 그 달 날만으로 묶음.

### 기록만(고치지 않음)
- 보고를 고쳐 [휴가]를 0시간이나 맞지 않는 시간으로 다시 보내도 이미 들어간 근태 줄은 남는다(사용자 확정 설계, 계산기에서 지운다).
- [모두 읽음]의 늦게 온 옛 수 틈(12/09 기록 그대로, 다음 판 후보).

### 버전 갱신 관문(2026-12-14, 최종)
- 12/11 저녁 산출물(Setup `b38f27a7`)은 새 버전 알림 짧게와 알림 머리 정리가 빠진 판이라 버렸다(아무 데도 올리지 않음).
- 실DB 루프 40/40(`dist/rehearsal/loops-20261214-112943.txt`).
- 빌드 전에 전체 strict 4594 pass / 0 fail / 0 skip, exit 0(그 뒤 앱 변경 없음).
- 빌드 한 번 성공, 산출물 뒤 다시 돌리지 않았다.
- `TaskCalendarWidget-Setup-v0.33.0.exe` sha256 `f4b8ebfc4c7a4049fab597fa5f9fca023227f3de1d8c8e5ce9df7f71524e7f2c` = latest.json sha256 = release-v0.33.0.sql 안 해시(2곳).
- `release-v0.33.0.sql` sha256 `03357b89…`. 처음 설치용 full exe `f9e8cceb…`.
- 실제 해시로 리허설 33/0.

### 버전 갱신 관문(2026-12-11 저녁, 버림)
- 12/11 오후 산출물(Setup `433d2fe1`)은 새 버전 알림과 잔디 순서가 빠진 판이라 버렸다(아무 데도 올리지 않음).
- 실DB 루프 40/40(`dist/rehearsal/loops-20261211-173859.txt`).
- 빌드 전에 전체 strict 4587 pass / 0 fail / 0 skip, exit 0.
- 빌드 한 번 성공, 산출물 뒤 다시 돌리지 않았다.
- `TaskCalendarWidget-Setup-v0.33.0.exe` sha256 `b38f27a71d8a382b8868ecd4a31fa750a82edcba946a8d6b7ea32506db2a40a5` = latest.json sha256 = release-v0.33.0.sql 안 해시(2곳).
- `release-v0.33.0.sql` sha256 `4499dce0…`. 처음 설치용 full exe `0756d08b…`.
- 실제 해시로 리허설 33/0.

### 버전 갱신 관문(2026-12-11 오후, 버림)
- 12/11 오전 산출물(Setup `4622662e`)은 세 갈래 병합 전 판이라 버렸다(아무 데도 올리지 않음).
- 실DB 루프 40/40(loop-text-fit 더함, `dist/rehearsal/loops-20261211-153915.txt`).
- 빌드 전에 전체 strict 4566 pass / 0 fail / 0 skip, exit 0.
- 실위젯 근태 창: 주간에서 [일간 보고] 탭, 다시 [주간 보고] 탭으로 창을 닫지 않고 오감(CDP, aria-selected 확인, 캡처).
- 빌드 한 번 성공, 산출물 뒤 다시 돌리지 않았다.
- `TaskCalendarWidget-Setup-v0.33.0.exe` sha256 `433d2fe1eb8e076b9d80d58c88d4d6572fbfe3ed7890b2368af71e2a1a073ea8` = latest.json sha256 = release-v0.33.0.sql 안 해시(2곳).
- `release-v0.33.0.sql` sha256 `78b8c712…`. 처음 설치용 full exe `e83809c0…`.
- 실제 해시로 리허설 33/0.

### 버전 갱신 관문(2026-12-11 오전, 버림)
- 12/10 밤 산출물(Setup `b9e81af2`)은 12/11 손질이 빠진 판이라 버렸다(아무 데도 올리지 않음).
- 실DB 루프 39/39(`dist/rehearsal/loops-20261211-110647.txt`).
- 빌드 전에 전체 strict 4513 pass / 0 fail / 0 skip, exit 0.
- 빌드 한 번 성공, 산출물 뒤 다시 돌리지 않았다.
- `TaskCalendarWidget-Setup-v0.33.0.exe` sha256 `4622662e467ecc65db39443e7040ccc82d1a5702514530426b6adf5168080521` = latest.json sha256 = release-v0.33.0.sql 안 해시(2곳).
- `release-v0.33.0.sql` sha256 `eca2d0f9019dff0b4f8e5919039b9e6905546f0090a57211ba852c34f0e3c67b`. 처음 설치용 full exe `2abe226e`.
- 실제 해시로 리허설 33/0.

### 버전 갱신 관문(2026-12-10 밤, 버림)
- 버전 0.33.0 그대로. 낮에 만든 산출물(Setup `764edb7f`)은 사용자 정보 창 이관과 잔디가 빠진 판이라 버렸다(아무 데도 올리지 않음).
- 실DB 루프 39/39(`dist/rehearsal/loops-20261210-194731.txt`, 리뷰 고친 최종 소스).
- 빌드 전에 전체 strict: `TC_TEST_STRICT=1 node tests/run-tests.mjs` 4504 pass / 0 fail / 0 skip, exit 0(낮에 빌드 뒤 strict 실패로 다시 빌드한 일이 있어 이번에는 strict 를 먼저 했다).
- 빌드 한 번(`installer\publish-update.ps1 -Build`, 출력은 자르지 않고 파일로) 성공. 산출물 뒤 다시 돌리지 않았다.
- `TaskCalendarWidget-Setup-v0.33.0.exe` sha256 `b9e81af21c5a2eccccebea8a37752c60a4e1596925cd28d3f2a3e09f5dd700c3` = latest.json sha256 = release-v0.33.0.sql 안 해시(2곳).
- `release-v0.33.0.sql` sha256 `674639dc60e4f074ab5c3f940844487403a2a6a960d73fecbcbb7a510a02be1e`. 서버(구조 26)에서는 v27 하나가 돈다. 처음 설치용 full exe `e187ba86`.
- 실제 해시로 리허설 33/0.

### 폐쇄망 확인 목록(사용자)
1. 폐쇄망에서 clone 해 빌드한 Setup 과 그 빌드의 release-v0.33.0.sql 을 짝으로 쓴다(외부망 SQL 을 넘기지 않는다).
2. Setup 을 공유 폴더에 올리고 latest.json 도 올린다. 옛 Setup 은 지우지 않는다.
3. Workbench Data Export 로 taskcalendar 백업(파일 끝 '-- Dump completed').
4. 실행 전에 `SHOW GRANTS FOR 'taskmgr_app'@'%';` 를 본다. `taskcalendar.*` 전체 권한이면 그대로, 표마다 권한이면 휴가 표 셋(cal_leave_kind: SELECT / cal_leave_year: SELECT, INSERT, UPDATE / cal_leave_day: SELECT, INSERT, UPDATE, DELETE) 권한을 먼저 준다(DB-RELEASE-OPS 4.2, 12/10 다시 짠 설계).
5. Workbench 에서 release-v0.33.0.sql 을 한 번 실행. 끝나면 meta db_structure_version 27, db_updating 0.
6. 위젯 하나로 업데이트, 사용자 정보 창의 휴가 줄과 [휴가 계산기], 내 기록 잔디(올해, 연도 목록), 휴가 8시간을 넣은 일간 보고 뒤 근태 줄, 알림 화면의 ✕ 를 본다.
