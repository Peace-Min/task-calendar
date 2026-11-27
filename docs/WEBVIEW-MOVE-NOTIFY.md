# 창 옮긴 뒤 콤보박스 목록이 떨어져 뜨는 문제 고치기 (2026-11-20)

## 1. 증상

위젯 창이나 따로 뜨는 창(열람, 관리, 근태)을 끌어 옮긴 뒤 콤보박스(`<select>`)를 처음 열면 목록이 버튼에서 떨어진 자리에 뜬다. 바로 한 번 더 열면 붙는다. 사용자는 배율이 다른 모니터 사이로 옮길 때 보고했지만 같은 모니터 안에서 옮겨도 생긴다.

## 2. 원인

WebView2 는 펼친 목록(별도 팝업 창)의 화면 자리를 "마지막으로 부모 창 위치를 알려 받은 때"의 창 위치로 계산한다. 그 알림이 `CoreWebView2Controller.NotifyParentWindowPositionChanged` 다.

- WPF WebView2 컨트롤(Microsoft.Web.WebView2.Wpf 1.0.3179.45)은 이 알림을 `HwndHost.OnWindowPositionChanged` 에서만 부른다. 컨트롤의 창 안 자리나 크기가 바뀔 때만 불리고, 창 전체가 화면에서 움직일 때는 불리지 않는다. `Window.LocationChanged` 에서 알리는 것은 `WebView2CompositionControl` 쪽뿐이고 위젯은 일반 `WebView2` 를 쓴다.
- 호스트(위젯)도 부르지 않았다. 그래서 옮긴 뒤 첫 목록이 낡은 창 자리 기준으로 뜬다.
- 실험(워크트리 move-notify, 브랜치 exp/webview-move-notify)에서 메인 창 `LocationChanged` 마다 알림을 부르게 했더니 모든 이동에서 틈이 0 이었고, 그 호출만 끈 대조군은 재현했다(1번 화면 안 이동 뒤 -600, 50 등). 표와 측정 방법은 개발 PC 의 `dist/rehearsal/DPI-REPRO.md` 4-1, 4-2절.

## 3. 고칠 범위

WebView2 를 담는 창은 둘뿐이다(`widget/` 전체에서 `WebView2` 생성 위치를 찾아 확인).

| 창 | 컨트롤 | 비고 |
|---|---|---|
| 메인 창 `MainWindow` | XAML 의 `web` | 끌어 옮기기, 다음 모니터로, 최대화와 복원 |
| 따로 뜨는 창 `AppWindow` | `_web` | 열람 창, 관리 창, 근태 창. 일반 Windows 테두리로 옮긴다 |

회사 보고용 보조 WebView2(NetcusService 의 확인용 창 _w2win)도 같은 알림을 단다(0.30.0 배포 전 검토 P2-3 에서 빠진 것을 찾아 넣음). 근태 창이 닫힐 때 숨겨 두는 재사용 창도 같은 `AppWindow` 라 함께 덮인다.

## 4. 방법

1. 도우미 한 곳(`widget/WebViewMoveNotify.cs`, 정적 클래스)에 모은다.
   - 공개 API 로 컨트롤러를 얻는 길은 없다. `WebView2` 의 공개 멤버는 `CoreWebView2` 뿐이고, 컨트롤러는 비공개 필드 `m_webview2Base`(형 `WebView2Base`)의 internal 속성 `CoreWebView2Controller` 에 있다(1.0.3179.45 리플렉션으로 확인).
   - 필드와 속성 정보는 처음 한 번만 찾아 캐시한다.
   - 필드나 속성을 못 찾으면(SDK 가 바뀜) 로그를 한 번만 남기고 그 뒤로는 아무것도 안 한다. 앱은 고치기 전처럼 동작한다.
   - 컨트롤러가 아직 없으면(웹 초기화 전, 닫힌 뒤) 조용히 넘어간다. 실패가 아니다.
   - 알림 호출이 던지면 삼키고, 로그는 한 번만 남긴다.
2. 메인 창과 `AppWindow` 생성자에서 `LocationChanged` 에 이 도우미를 붙인다. `LocationChanged` 는 SetWindowPos 이동(끌기), 다음 모니터로, 최대화와 복원, DPI 변경 뒤 자리 이동을 모두 덮는다.
3. 실험 코드의 환경변수 스위치(`TC_EXP_NOTIFY`)는 넣지 않는다.

## 5. 시험

기존 하네스(`tests/harness.mjs`) 방식으로 새 시험 파일 하나.

- 소스 계약: 두 창 모두 생성자에서 `LocationChanged` 로 도우미를 부른다. 도우미는 리플렉션 정보를 정적 필드에 캐시하고, 실패 로그는 한 번만 남기며, 예외를 밖으로 던지지 않는다. `NotifyParentWindowPositionChanged` 를 부른다.
- 변이: 위 계약에서 하나씩 빼면(메인 창 연결, AppWindow 연결, 캐시, 한 번만 로그, try 감싸기, 알림 호출) 시험이 잡는다.
- SDK 지킴이: 실제 WebView2 DLL(빌드 출력이나 NuGet 캐시의 csproj 판)을 PowerShell 리플렉션으로 열어 `WebView2.m_webview2Base`(형 `WebView2Base`), `WebView2Base.CoreWebView2Controller`(형 `CoreWebView2Controller`), `CoreWebView2Controller.NotifyParentWindowPositionChanged()` 가 있는지 본다. SDK 를 올려 이름이 바뀌면 이 시험이 먼저 깨진다.

## 6. QA 기준

- 전체 `TC_TEST_STRICT=1 node tests/run-tests.mjs` exit 0, Debug 빌드 성공.
- 실측(개발 PC, `dist/rehearsal/dpi-exp.sh`): 고친 빌드에서 모든 "첫 열기" 줄의 틈이 1px 이하. 고치기 전 숫자는 DPI-REPRO.md 4-2절 표의 대조군.
- 따로 뜨는 창 하나 이상(근태 창 또는 열람 창)을 옮긴 뒤 첫 목록이 붙는다.

## 6-1. QA 결과 (2026-11-20, 개발 PC)

환경: 1번 화면 100%, 2번 화면(가상) 150%. 고치기 전은 data-table 워크트리 Debug 판(이 고침 없음), 고친 뒤는 이 브랜치 Debug 판. 숫자는 목록 왼쪽 위와 기대 자리의 차이(가로, 세로 px).

| 단계 | 메인 창 전(4-2 대조군) | 메인 창 후 | 근태 창 전 | 근태 창 후 |
|---|---|---|---|---|
| 1번 화면 안 이동 뒤 첫 열기 | -600, 50 | 0, 0 | -600, 50 | 0, 0 |
| 2번 화면으로 옮긴 뒤 첫 열기 | 115, -20 | 0, 0 | 310, -15 | 1, 0 |
| 2번 화면 안 이동 뒤 첫 열기 | -500, -168 | 1, 0 | -149, -167 | 1, 1 |
| 1번 화면으로 돌아온 뒤 첫 열기 | 600, 50 | 0, 0 | 820, 60 | 0, 0 |

- 1px 는 150% 배율의 반올림이다. 이어서 다시 열기는 전후 모두 0 이다.
- 근태 창 측정은 메인 창용 측정 스크립트를 창 핸들과 페이지 주소로 고를 수 있게 늘린 판(개발 PC dist/rehearsal 의 dpi-exp-win.sh 등)으로 했다. 근태 창은 Esc 가 창 닫기라 목록이 열렸을 때만 Esc 를 보낸다. 시험용 select 는 근태 편집 영역 안에 붙인다(body 바로 밑은 숨는다).
- 위젯 로그에 위치 알림 실패 줄이 없다.
- 실DB 루프는 돌리지 않았다. 이 변경은 호스트의 창 이동 알림뿐이라 DB, 웹 화면, 메시지 길을 건드리지 않는다(사용자 확인).

## 7. 남는 위험

- 비공개 필드 경유라 WebView2 SDK 를 올리면 조용히 꺼질 수 있다(앱은 안 깨지고 증상만 돌아온다). 5절 지킴이 시험이 막는다.
- 끌기 동안 이동마다 알림 한 번(COM 호출 하나)이 더 나간다. 실측에서 끌기가 느려지지 않는지 본다.
