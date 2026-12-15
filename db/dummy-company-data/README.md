# 가짜 회사 데이터 (개발 PC 와 시험용)

이 폴더는 사용자, 조직, 직급 표(`app_user`, `org_unit`, `title_code`)를 채우는 **완전한 가짜 명부**입니다(2026-12-15).
이 저장소는 공개 저장소라 실제 직원 명단과 조직을 담지 않습니다. 여기 있는 이름, 로그인 ID, 조직 이름은 전부 지어낸 것입니다.

## 누가 읽나

- `db/deploy/setup-taskcalendar.ps1`: `-CompanyDataDir` 를 비우면 이 폴더를 씁니다(요약과 보고서에 "가짜 명부" 노란 줄이 찍힙니다).
- 개발 PC 의 `dist/rehearsal/run-loops.ps1`(setup 을 인자 없이 부릅니다), `tools/db-rehearsal/*.mjs`(`--company-data` 기본값).
- 시험: `tests/code-ids-db`, `user-admin`, `org-title-host`, `trash-host`, `setup-taskcalendar`, `dummy-company-data`.

## 실제 회사 데이터로 세울 때

폐쇄망에서 실제 명부로 DB 를 세울 때는 비공개 저장소 `taskmgr-company-data` 를 받아 **`-CompanyDataDir` 로 그 폴더를 꼭 줍니다**.

```
setup-taskcalendar.cmd -CompanyDataDir "D:\taskmgr-company-data"
```

인자를 비웠는데 예전 기본 자리(저장소의 형제 폴더 `taskmgr-company-data`)에 실제 시드가 있으면 setup 이 사전 점검에서 멈춥니다(종료코드 3).
예전 습관대로 인자 없이 돌려도 가짜 명부로 운영 DB 를 세우지 않게 하려는 것입니다.

## 파일

| 파일 | 내용 |
|---|---|
| `01-schema-users.sql` | 세 표의 구조. 열, 키, 제약, 표 COMMENT 는 실제 회사 데이터의 같은 파일과 같습니다(이관 경로와 글자까지 대조). 주석만 새로 썼습니다 |
| `02-seed-org.sql` | 직급 11개(번호 1~11, 일반 직급 이름)와 조직 12개(번호 1~12: 1 시험총괄, 2~5 본부, 6~12 팀) |
| `03-seed-users.sql` | 사람 89명(user_id 1~89, 빈 번호 없음). 로그인 ID `zzd001`~`zzd089`, 이름은 가나다표 한 줄에서 이어진 세 글자 |
| `04-permissions.sql` | 열람 범위, 편집 권한, 재직 상태. 전원을 기본값으로 되돌린 뒤 아래 경우만 바꿉니다 |
| `05-grants.sql` | 앱 계정 `taskmgr_app` 에 세 표 권한. 실제 회사 데이터의 같은 파일과 문장이 같습니다 |

번호를 1~89, 1~12 로 다 채우는 이유: 개발 PC 의 run-loops 4단계가 옛 DB `taskmgr` 의 캘린더 표(`cal_*`)를 **같은 user_id 로** 옮겨 옵니다.
번호만 같고 이름과 로그인 ID 는 그 DB 와 상관이 없습니다.

## 경우

| 경우 | user_id |
|---|---|
| 관리자(전체 보기, admin) | 58 |
| 본부 편집자(조직 이하, editor) | 2~5 |
| 팀장 열람(조직 이하, viewer) | 6~12 |
| 일반 편집자(본인, editor) | 20, 41, 66 |
| 전체 열람(전체 보기, viewer) | 1, 50 |
| 퇴사(is_active 0) | 15, 44, 77, 89 |
| 같은 이름 두 명(소속 다름) | 36, 72 |
| 직급 없음 | 88 |
| 나머지 | 본인만 보기, viewer |

user_id 58(`zzd058`)은 개발 PC 위젯이 로그인하는 계정입니다. 관리 루프(`loop-user-admin`, `loop-trash`, `loop-org-title`)는 위젯의 로그인 계정이
재직 중인 관리자여야 돕니다. 옛 DB 의 캘린더 기록을 같은 번호로 옮겨 오므로, 개발자 본인의 기록이 이 번호에 붙습니다.
관리자는 58 한 명뿐입니다. `loop-user-admin` C17 은 활성 관리자가 로그인 계정 하나뿐인 순간을 만들어 판정하는데, 다른 관리자가 있으면 그 칸이 건너뜀(판정 없음)이 됩니다.
로그인 계정을 잠시 내리는 시험(`loop-user-admin` C13, `loop-trash` C08)은 스스로 대역 관리자를 세웁니다.

## 규칙

- 사람 이름은 가나다표 한 줄에서 이어진 한글 세 글자, 로그인 ID 는 `zzd` + 세 자리 번호, 조직은 `시험...` 꼴, 직급은 일반 직급 11개만 씁니다.
  `tests/dummy-company-data.test.mjs` 가 이 꼴과 연락처(메일, 전화, IP, 웹 주소) 없음을 확인합니다.
- 로그인 ID 는 시험 루프가 정리하며 지우는 접두(`zzU`, `zzT`, `zzP`, `zzC`, `zzO`, `zzJ`, `zz_`)로 시작하지 않습니다(MySQL 비교는 대소문자를 가리지 않습니다).
- 직급 11개는 `db/deploy/migrate-2026-10-15-code-ids.sql` 의 고정 번호 지도와 같아야 합니다(`tests/code-ids-db.test.mjs`).
- 실제 회사 정보(실명, 실제 조직, 실제 로그인 ID, 회사명, 주소, 연락처)를 이 폴더에 넣지 않습니다.
