using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace TaskCalendarWidget
{
    public partial class MainWindow : Window, INetcusHost
    {
        private readonly string _dataDir;
        //  (없앤 것) _dataFile — %APPDATA%\TaskCalendar\data.xml 경로.
        private readonly string _settingsFile;
        private readonly string _webviewDir;
        private readonly string _logFile;

        private CoreWebView2Environment? _cwvEnv;      // Window_Loaded에서 할당 — 보조 WebView2(netcus)가 같은 환경(쿠키·세션) 재사용
        private readonly NetcusService _netcus;        // 회사 일간보고(netcus) 전용 서비스(행위보존 추출 Phase1)
        private readonly ProjectDb _projectDb;         // 과제 DB 연동(READ 경로) — 로컬 MySQL(taskmgr)의 공식 과제를 읽어 웹으로 넘김

        private WidgetSettings _settings = new();
        private RECT _gestureRect;   // 이동/리사이즈 시작 시점의 창 물리 좌표
        private bool _desktopApplied = false;   // 바탕화면 모드 1회 적용 플래그

        private System.Windows.Forms.NotifyIcon? _tray;   // 옵션 트레이 아이콘 (DisposeTray가 멱등이라 별도 플래그 불필요)
        private bool _focusMode = false;                  // 맨 앞에 띄우기(Topmost 만, 크기와 위치는 그대로) 활성 여부
        private bool _maximized = false;                  // 창 버튼 최대화(작업 영역 채움) 상태. WindowState 는 Normal 그대로다
        private RECT _normalRect;                         // 최대화 직전 창 물리 좌표(복원과 설정 저장 기준)
        private string? _appDir;                          // 이번 실행의 가상 호스트 폴더(tcapp.local). 열람 창이 같은 곳을 매핑한다
        //  따로 뜨는 창(WINDOW-UI §4 열람 창, ADMIN-WINDOW 관리 창). 종류마다 하나만 뜬다. 닫히면 빠진다. UI 스레드에서만 만진다
        private readonly Dictionary<WinKind, AppWindow> _wins = new();

        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "TaskCalendarWidget";

        // 업데이트 소스 초기 디폴트는 배포 구성(DeployConfig.UpdateSourceUrl) 한 곳에서 온다.
        // 빈 값이면 기능 휴면 — 이후 설정 모달의 '업데이트 소스 URL'로 언제든 설정/변경(재빌드 불필요).

        public MainWindow()
        {
            InitializeComponent();
            StateChanged += Window_StateChanged;   // Win+위 화살표 같은 시스템 최대화를 작업 영역 최대화로 바꾼다

            // 비클라이언트(리사이즈) 테두리를 0으로 → 클라이언트=창 전체(WebView2가 꽉 채워 검은 테두리 없음).
            // ResizeMode=CanResize라 프로그램적 SetWindowPos 리사이즈가 허용됨(NoResize는 크기를 고정해 막음).
            WindowChrome.SetWindowChrome(this, new WindowChrome
            {
                CaptionHeight = 0,
                CornerRadius = new CornerRadius(0),
                GlassFrameThickness = new Thickness(0),
                ResizeBorderThickness = new Thickness(0),
                UseAeroCaptionButtons = false
            });

            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            _dataDir = Path.Combine(appData, "TaskCalendar");

            _settingsFile = Path.Combine(_dataDir, "widget.settings.json");
            _webviewDir = Path.Combine(_dataDir, "WebView2");
            _logFile = Path.Combine(_dataDir, "widget.log");

            LoadSettings();
            ReconcileAutoStart();   // 옛 빌드 경로로 등록된 자동시작을 현재 실행 exe로 자가 치유(ISSUES #1)
            ApplyWindowBounds();
            ApplyWindowIcon();   // 작업표시줄/Alt+Tab 버튼 브랜드 아이콘(트레이 모드 노출 시 빈 아이콘 방지)
            _netcus = new NetcusService(this);   // Env/DataDir은 라이브 getter로 읽으므로 이른 생성 안전
            GateHostInit();   // 버전 관문 판정을 웹에 미는 구독(VERSION-GATE §2.3). 웹이 뜨기 전 조회의 판정도 받는다
            _projectDb = new ProjectDb(_dataDir, Log);   // 과제 DB. 접속정보는 DeployConfig 상수이고 이 폴더에 쓰는 설정 파일은 없다
                                                        //   (옛 db-config.json 은 2026-07-30 에 폐지 — ProjectDb.cs 머리말 참조).
                                                        //   _dataDir 을 넘기는 것은 쓰기 관문이 UserSession.Load(_dataDir) 로
                                                        //   로그인 신원을 읽어야 하기 때문이다(ProjectDb.OpenWriteAsync).
        }

        // ============ 설정 ============
        private void LoadSettings()
        {
            try
            {
                if (File.Exists(_settingsFile))
                {
                    var s = JsonSerializer.Deserialize<WidgetSettings>(File.ReadAllText(_settingsFile, Encoding.UTF8));
                    if (s != null) _settings = s;
                }
            }
            catch (Exception ex) { Debug.WriteLine("설정 로드 오류: " + ex); }
            // 업데이트 소스가 비어 있으면 배포 구성 기본값으로 시드(부트스트랩 빌드용). 여전히 비면 기능 휴면.
            if (string.IsNullOrEmpty(_settings.UpdateSourceUrl)) _settings.UpdateSourceUrl = DeployConfig.UpdateSourceUrl;
        }

        // 현재 창의 실제 물리 좌표(GetWindowRect)를 DIP로 환산해 저장 → 고정/플로팅 모두 정확
        private void SaveSettings()
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                //  최대화 중에는 지금 좌표가 작업 영역이다. 최대화 직전 좌표를 평소 창으로 저장하고 최대화 여부는
                //  Maximized 에 따로 둔다(WINDOW-UI §1). 맨 앞에 띄우기는 크기를 바꾸지 않으므로 따로 볼 것이 없다.
                //  최소화 중에는 GetWindowRect 가 -32000 자리의 작은 창을 준다. 그때는 좌표를 건드리지 않는다(마지막 저장값 유지).
                RECT r = default;
                bool have = hwnd != IntPtr.Zero && (_maximized ? (r = _normalRect).Right > r.Left
                                                               : WindowState != WindowState.Minimized && GetWindowRect(hwnd, out r));
                if (have)
                {
                    var dpi = VisualTreeHelper.GetDpi(this);
                    _settings.Left = r.Left / dpi.DpiScaleX;
                    _settings.Top = r.Top / dpi.DpiScaleY;
                    _settings.Width = (r.Right - r.Left) / dpi.DpiScaleX;
                    _settings.Height = (r.Bottom - r.Top) / dpi.DpiScaleY;
                    _settings.Maximized = _maximized;
                }
                Directory.CreateDirectory(_dataDir);
                File.WriteAllText(_settingsFile,
                    JsonSerializer.Serialize(_settings, new JsonSerializerOptions { WriteIndented = true }),
                    new UTF8Encoding(false));
            }
            catch (Exception ex) { Debug.WriteLine("설정 저장 오류: " + ex); }
        }

        private void ApplyWindowBounds()
        {
            if (_settings.Width >= MinWidth) Width = _settings.Width;
            if (_settings.Height >= MinHeight) Height = _settings.Height;

            if (!double.IsNaN(_settings.Left) && !double.IsNaN(_settings.Top))
            {
                double vl = SystemParameters.VirtualScreenLeft, vt = SystemParameters.VirtualScreenTop;
                double vr = vl + SystemParameters.VirtualScreenWidth, vb = vt + SystemParameters.VirtualScreenHeight;
                Left = Math.Min(Math.Max(_settings.Left, vl), Math.Max(vl, vr - Width));
                Top = Math.Min(Math.Max(_settings.Top, vt), Math.Max(vt, vb - Height));
            }
            else
            {
                //  첫 실행(기억한 자리가 없음): 작업 영역 7할 크기로 가운데에 놓고 최대화로 연다(Window_SourceInitialized).
                //  복원 단추를 누르면 이 가운데 창으로 돌아온다. 예전엔 오른쪽 아래 작은 창이라 처음 쓰는 사람이 창을 못 찾았다(2026-11-02 사용자).
                var wa = SystemParameters.WorkArea;
                Width = Math.Max(MinWidth, Math.Round(wa.Width * 0.7));
                Height = Math.Max(MinHeight, Math.Round(wa.Height * 0.7));
                Left = wa.Left + (wa.Width - Width) / 2;
                Top = wa.Top + (wa.Height - Height) / 2;
                _firstRun = true;
            }
        }
        private bool _firstRun;

        private void ResetBounds()
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            var dpi = VisualTreeHelper.GetDpi(this);
            var wa = SystemParameters.WorkArea;
            UnMinimize();   // 최소화 중이면 먼저 되살린다(최소화된 창에 SetWindowPos 하면 자리가 -32000 쪽에 남는다)
            if (_maximized) { _maximized = false; SendWinState(); }   // 초기화는 평소 창으로
            int w = (int)(380 * dpi.DpiScaleX), h = (int)(470 * dpi.DpiScaleY);
            int x = (int)((wa.Right - 380 - 16) * dpi.DpiScaleX);
            int y = (int)((wa.Bottom - 470 - 16) * dpi.DpiScaleY);
            SetWindowPos(hwnd, IntPtr.Zero, x, y, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
            SaveSettings();
        }

        private void SetSize(double w, double h)
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            UnMinimize();       // 최소화 중이면 먼저 되살린다
            RestoreFromMax();   // 최대화 중이면 먼저 평소 창으로(크기 프리셋은 평소 창의 크기다)
            var dpi = VisualTreeHelper.GetDpi(this);
            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, (int)(w * dpi.DpiScaleX), (int)(h * dpi.DpiScaleY),
                SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
            SaveSettings();
        }

        // ============ WebView2 + 브리지 ============
        private async void Window_Loaded(object sender, RoutedEventArgs e)
        {
            bool firstRun = _settings.FirstRun;
            RotateLog();   // 시작 시 비우지 않는다 — 재시작 후 제보하면 증거가 사라지므로(크기·기간 상한으로 회전)
            var _ver = System.Reflection.Assembly.GetExecutingAssembly().GetName().Version;   // csproj AssemblyVersion에서 자동(현재 0.2.0)
            Log($"=== 시작 v{(_ver != null ? _ver.ToString(3) : "0.2.0")} === pinned={_settings.Pinned} firstRun={firstRun} tray={_settings.TrayEnabled}");
            if (_settings.TrayEnabled) EnsureTray();   // 설정돼 있으면 트레이 아이콘 생성

            // 콜드 스타트(WebView2 브라우저 프로세스 준비 ~4초) 동안 빈 창 대신 로딩 표시.
            // 트레이 ON(일반 창 모드)에서만 — 바탕화면 위젯 모드는 조용히 시작해야 하고,
            // WPF 렌더 영역이 남으면 부착 시 검게 렌더되는 이슈가 있어 그 모드에선 아예 띄우지 않는다.
            ShowLoading("준비 중…");

            if (firstRun)
            {
                // 최초 실행 시 1회만 묻는다(묻지 않고 자동 등록하지 않음). 이후 ⚙에서 변경.
                var ans = MessageBox.Show(
                    "Windows를 켤 때 이 위젯을 자동으로 실행할까요?\n\n나중에 ⚙(설정) 메뉴에서 언제든 바꿀 수 있습니다.",
                    "수행과제 캘린더 자동 시작 설정",
                    MessageBoxButton.YesNo, MessageBoxImage.Question);
                bool on = ans == MessageBoxResult.Yes;
                SetAutoStart(on);
                _settings.AutoStart = on;
                _settings.FirstRun = false;
                SaveSettings();
                Log("최초 실행 자동시작 선택: " + on);
            }

            try
            {
                // 진짜 투명도: 창(AllowsTransparency)·WebView2를 투명하게 만들어 HTML 앱 배경(body --bg)이
                // 바탕화면 위로 비치게 한다. (기존엔 OS 테마색으로 초기 불투명 배경을 깔아 흰 플래시를 막았으나,
                // 투명 창에서는 투명이어야 desktop이 보인다. HTML 초기 배경이 불투명이라 로드 후 플래시는 무시 가능.)
                web.DefaultBackgroundColor = System.Drawing.Color.Transparent;
                Directory.CreateDirectory(_webviewDir);

                string ver = "";
                try { ver = CoreWebView2Environment.GetAvailableBrowserVersionString(); }
                catch (Exception vx) { Log("런타임 조회 예외: " + vx.Message); }
                Log("WebView2 런타임: " + (string.IsNullOrEmpty(ver) ? "미설치/미탐지" : ver));
                if (string.IsNullOrEmpty(ver))
                    MessageBox.Show("이 PC에 WebView2 런타임이 없습니다.\nMicrosoft Edge WebView2(Evergreen) 런타임을 설치한 뒤 다시 실행하세요.",
                        "수행과제 캘린더", MessageBoxButton.OK, MessageBoxImage.Warning);

                // VM/원격데스크톱/그래픽 드라이버 환경의 '흰 화면' 방지 — GPU 가속/합성 끄기
                string browserArgs = "--disable-gpu --disable-gpu-compositing --disable-features=msWebView2EnableDraggableRegions";
                // 테스트 전용(옵트인) — 환경변수 TC_DEBUG_PORT가 있을 때만 WebView2 원격 디버깅 포트를 연다.
                // 미설정이면 인자 자체가 붙지 않아 배포 동작·보안에 영향 없음. 자동화 검증(CDP로 실위젯 JS 실행)에서 사용.
                {
                    var dbgPort = Environment.GetEnvironmentVariable("TC_DEBUG_PORT");
                    if (!string.IsNullOrWhiteSpace(dbgPort) && int.TryParse(dbgPort, out var dp) && dp > 0 && dp < 65536)
                    {
                        browserArgs += " --remote-debugging-port=" + dp;
                        Log("원격 디버깅 포트 활성(TC_DEBUG_PORT=" + dp + ") — 테스트 전용");
                    }
                }
                var opts = new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = browserArgs };
                var env = await CoreWebView2Environment.CreateAsync(null, _webviewDir, opts);
                _cwvEnv = env;   // 회사 보고 전송용 보조 WebView2가 같은 환경(쿠키·세션) 재사용
                await web.EnsureCoreWebView2Async(env);
                Log("CoreWebView2 준비: " + web.CoreWebView2.Environment.BrowserVersionString);
                ShowLoading("화면 준비 중…");   // 병목(브라우저 프로세스 준비) 통과 — 남은 건 내비게이션뿐

                var s = web.CoreWebView2.Settings;
                s.AreDevToolsEnabled = false;
                s.AreDefaultContextMenusEnabled = false;
                s.IsStatusBarEnabled = false;
                s.AreBrowserAcceleratorKeysEnabled = false;
                s.IsZoomControlEnabled = false;

                web.CoreWebView2.WebMessageReceived += OnMainWebMessage;   // 따로 뜨는 창(AppWindow: 열람 창, 관리 창)도 같은 처리기(OnWebMessage)로 온다
                web.CoreWebView2.NavigationCompleted += (_, ev) =>
                {
                    HideLoading();   // 반드시 ApplyDesktopMode보다 먼저 — WPF 렌더 영역이 남은 채 부착되면 검게 렌더됨
                    Log($"NavigationCompleted: success={ev.IsSuccess} status={ev.WebErrorStatus}");
                    if (!_desktopApplied)
                    {
                        _desktopApplied = true;
                        ApplyDesktopMode();              // 렌더 완료 후 부착(렌더-우선 → 흰화면 회피)
                        if (firstRun) MoveToCursorMonitor();
                    }
                };
                string html = LoadHtml();
                // 가상 호스트(실제 origin)에서 로드 — NavigateToString은 opaque origin이라 localStorage가
                // 영속되지 않음(설정·테마·근태·패치노트 '봤음' 등 손실). 파일로 써서 https 가상 호스트로 서빙.
                try
                {
                    // ⚠️ 실측으로 밝혀진 함정: 서빙 중인 index.html을 매 실행 덮어쓰는데, 이전 인스턴스(또는 잔류
                    // msedgewebview2)가 그 파일을 아직 잡고 있으면 쓰기가 막히고 그 폴더 전체가 ERR_ACCESS_DENIED가
                    // 되어 페이지가 통째로 안 뜬다. "재시작하면 되기도/안 되기도" 하던 증상의 원인.
                    // → 실행마다 '새 폴더'에 쓰고 그쪽을 매핑한다(잠긴 파일과 절대 경합하지 않음). 옛 폴더는 뒤에서 정리.
                    string appRoot = Path.Combine(_dataDir, "app");
                    Directory.CreateDirectory(appRoot);
                    string appDir = Path.Combine(appRoot, "v" + DateTime.Now.ToString("yyyyMMddHHmmssfff"));
                    Directory.CreateDirectory(appDir);
                    File.WriteAllText(Path.Combine(appDir, "index.html"), html, new UTF8Encoding(false));
                    web.CoreWebView2.SetVirtualHostNameToFolderMapping("tcapp.local", appDir, CoreWebView2HostResourceAccessKind.Allow);
                    GuideMapInit(web.CoreWebView2);   // 사용 영상: guide.tcapp.local 을 캐시 루트에 한 번(첫 Navigate 전이어야 이 문서에 적용된다, GuideHost.cs)
                    _appDir = appDir;   // 따로 뜨는 창(AppWindow)도 같은 폴더를 같은 이름으로 매핑한다(같은 출처라 localStorage 가 하나)
                    Log($"가상 호스트 로드(localStorage 영속) — HTML {html.Length}자 · dir={Path.GetFileName(appDir)}");
                    web.CoreWebView2.Navigate("https://tcapp.local/index.html");
                    PruneOldAppDirs(appRoot, appDir);   // 이전 회차 폴더 정리(잠겨 있으면 조용히 건너뜀)
                }
                catch (Exception nx)
                {
                    Log("가상 호스트 실패 → NavigateToString 폴백: " + nx.Message);
                    // 여기서 내리지 않는다 — 폴백 내비게이션 동안 로딩 표시를 유지(빈 화면 방지).
                    // 완료 시 NavigationCompleted가, 그마저 안 오면 4초 폴백 타이머가 내려준다.
                    web.CoreWebView2.NavigateToString(html);
                }
            }
            catch (Exception ex)
            {
                Log("초기화 예외: " + ex);
                HideLoading();   // 실패해도 로딩 표시가 화면에 영원히 남지 않게
                MessageBox.Show("WebView2 초기화 실패:\n\n" + ex.Message + "\n\n로그: " + _logFile,
                    "수행과제 캘린더", MessageBoxButton.OK, MessageBoxImage.Error);
            }

            // 안전장치: NavigationCompleted가 안 와도 4초 뒤 부착 적용
            var t = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromSeconds(4) };
            t.Tick += (_, _) =>
            {
                t.Stop();
                if (!_desktopApplied)
                {
                    _desktopApplied = true;
                    Log("타이머 폴백으로 부착 적용");
                    HideLoading();   // 부착 전에 먼저 내린다(검게 렌더 방지)
                    ApplyDesktopMode();
                    if (firstRun) MoveToCursorMonitor();
                }
            };
            t.Start();

            UpdateInit();   // 자동 업데이트: 시작 후 지연 1회 + 주기(30분) 백그라운드 확인(전부 무음). 시작 차단 없음.
        }

        private static string LoadHtml()
        {
            var asm = Assembly.GetExecutingAssembly();
            string? name = asm.GetManifestResourceNames()
                .FirstOrDefault(n => n.EndsWith("index.html", StringComparison.OrdinalIgnoreCase));
            if (name == null) throw new InvalidOperationException("임베디드 HTML 리소스(index.html)를 찾을 수 없습니다.");
            using var stream = asm.GetManifestResourceStream(name)!;
            using var reader = new StreamReader(stream, Encoding.UTF8);
            return reader.ReadToEnd();
        }

        // 로그 회전 — 시작 시 truncate하면 "이상해서 재시작해봤어요" 뒤에 제보가 오는 순간 증거가 이미 없다.
        // 그렇다고 무한정 쌓으면 연결 실패 재시도 같은 폭주에서 파일이 커진다. 그래서 양쪽에 상한을 건다:
        //   · 용량 — 1MB 넘으면 widget.log.1로 밀고 새로 시작(2세대 = 최대 2MB 고정)
        //   · 기간 — 백업(.1)이 30일 지나면 삭제. 로그엔 과제명·발주처명이 평문으로 남으므로 오래 두지 않는다.
        // 통상 사용은 하루 수 KB라 1MB를 채우는 데 수개월 걸린다(실측 기준).
        private void RotateLog()
        {
            const long MaxBytes = 1024 * 1024;   // 1MB
            const int KeepDays = 30;
            try
            {
                Directory.CreateDirectory(_dataDir);
                string bak = _logFile + ".1";
                var cur = new FileInfo(_logFile);
                if (cur.Exists && cur.Length > MaxBytes)
                {
                    try { if (File.Exists(bak)) File.Delete(bak); } catch { }
                    try { File.Move(_logFile, bak); } catch { }
                }
                var old = new FileInfo(bak);
                if (old.Exists && (DateTime.Now - old.LastWriteTime).TotalDays > KeepDays)
                {
                    try { File.Delete(bak); } catch { }
                }
            }
            catch { }
        }

        private void Log(string msg)
        {
            try { Directory.CreateDirectory(_dataDir); File.AppendAllText(_logFile, DateTime.Now.ToString("HH:mm:ss.fff") + "  " + msg + Environment.NewLine); }
            catch { }
        }

        // 최초 실행 시 커서가 있는 모니터(주로 쓰는 화면)의 우하단에 배치
        private void MoveToCursorMonitor()
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero || !GetCursorPos(out POINT pt)) return;
                IntPtr mon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
                var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                if (!GetMonitorInfo(mon, ref mi)) return;
                GetWindowRect(hwnd, out RECT wr);
                int w = wr.Right - wr.Left, h = wr.Bottom - wr.Top;
                int x = mi.rcWork.Right - w - 16, y = mi.rcWork.Bottom - h - 16;
                SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
                SaveSettings();
                Log($"커서 모니터로 이동 ({x},{y})");
            }
            catch (Exception ex) { Log("MoveToCursorMonitor 오류: " + ex.Message); }
        }

        // ⚙ 메뉴: 다음 모니터의 우하단으로 이동
        private void MoveToNextMonitor()
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;
                var mons = new System.Collections.Generic.List<RECT>();
                EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr h, IntPtr hdc, ref RECT r, IntPtr d) =>
                {
                    var info = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                    if (GetMonitorInfo(h, ref info)) mons.Add(info.rcWork);
                    return true;
                }, IntPtr.Zero);
                if (mons.Count < 2) { Log("모니터 1개 — 이동 안 함"); return; }
                UnMinimize();       // 최소화 중이면 먼저 되살린다(최소화된 창의 GetWindowRect 는 -32000 자리다)
                RestoreFromMax();   // 최대화 중이면 평소 창으로 돌린 뒤 옮긴다
                var curMi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                GetMonitorInfo(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), ref curMi);
                int idx = mons.FindIndex(m => m.Left == curMi.rcWork.Left && m.Top == curMi.rcWork.Top);
                var next = mons[(idx + 1) % mons.Count];
                GetWindowRect(hwnd, out RECT wr);
                int w = wr.Right - wr.Left, h = wr.Bottom - wr.Top;
                int x = next.Right - w - 16, y = next.Bottom - h - 16;
                SetWindowPos(hwnd, IntPtr.Zero, x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
                SaveSettings();
                Log($"다음 모니터로 이동 ({x},{y})");
            }
            catch (Exception ex) { Log("MoveToNextMonitor 오류: " + ex.Message); }
        }

        // ★ ValueKind 를 먼저 본다 — TryGetInt32 는 숫자가 아닌 값(null·문자열)에서 false 가 아니라
        //   InvalidOperationException 을 던진다. 그러면 OnWebMessage 의 바깥 catch 가 메시지를 통째로 삼켜
        //   회신도 로그도 없이 사라진다(2026-09-10 실측: saveUser 에 orgId:null → 화면이 저장 중으로 굳음).
        //   GetIntArray 는 처음부터 ValueKind 를 봤는데 이쪽만 빠져 있었다.
        private static int GetInt(JsonDocument d, string key) =>
            d.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : 0;

        private static string GetStr(JsonDocument d, string key) =>
            d.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : "";

        private static bool GetBool(JsonDocument d, string key) =>
            d.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.True;

        // 문자열 배열 필드 → List<string>(비문자열 원소는 건너뜀). 코드 순서변경(codeReorder)의 names 수집용.
        private static List<string> GetStrArray(JsonDocument d, string key)
        {
            var list = new List<string>();
            if (d.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Array)
                foreach (var e in v.EnumerateArray())
                    if (e.ValueKind == JsonValueKind.String) list.Add(e.GetString() ?? "");
            return list;
        }

        // 정수 배열 필드 → List<int>(정수가 아닌 원소는 건너뜀). 명부 순서 저장(saveUserOrder)의 userIds 수집용.
        //   ★ 문자열판을 재사용하지 않는다 — user_id 는 번호가 정체성이라(01-schema-users.sql) 이름으로 오가면 안 된다.
        private static List<int> GetIntArray(JsonDocument d, string key)
        {
            var list = new List<int>();
            if (d.RootElement.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Array)
                foreach (var e in v.EnumerateArray())
                    if (e.ValueKind == JsonValueKind.Number && e.TryGetInt32(out var n)) list.Add(n);
            return list;
        }

        private void OnMainWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e) => OnWebMessage(e, web.CoreWebView2);
        internal void OnWinWebMessage(CoreWebView2WebMessageReceivedEventArgs e, CoreWebView2 core) => OnWebMessage(e, core);   // AppWindow(열람 창, 관리 창, 근태 창)가 부른다

        // ============ 따로 뜨는 창(AppWindow)의 메시지 길(WINDOW-UI §4, ADMIN-WINDOW §3) ============
        //  창 종류마다 보낼 수 있는 명령이 정해져 있다(WinKind.Commands). 나머지(저장, 보고, 창 조작, 부팅 ready 등)는
        //  OnWebMessage 가 거절하고 로그를 남긴다.
        //  ★ 웹도 같은 목록으로 hpost 를 막지만(PEERWIN_CMD, ADMINWIN_CMD) 그것을 믿지 않는다. 판정은 여기다.
        //  열람 창: 읽기 넷(열람 창 웹이 뜸, 남의 일정 조회, 사람 고르기 명부, 내 일정 겹)과 관문 재확인.
        internal static readonly HashSet<string> PeerWinCommands = new(StringComparer.Ordinal)
        {
            "peerWinReady", "peerSchedule", "membersGet", "peerMine",
            "gateRecheck",   // 버전 관문 재확인(VERSION-GATE §2.5). 읽기 하나라 열람 창의 차단 카드도 쓴다
            "openUrl",       // 메모 링크 열기(2026-11-02). 열람 프레임의 메모 링크도 이 창을 거쳐 연다. http, https 만
        };
        //  관리 창: 관리 화면(⚙ 관리 허브와 거기 붙는 화면들)이 쓰는 명령만(ADMIN-WINDOW §3).
        //  ★ 관리자 판정은 여기서 하지 않는다. 쓰기마다 지금처럼 ProjectDb.OpenAdminAsync(또는 편집 관문)가 요청 시점에 판정한다.
        //    창을 여는 것만 OpenAdminWindowAsync 가 세션의 사람으로 한 번 더 본다.
        internal static readonly HashSet<string> AdminWinCommands = new(StringComparer.Ordinal)
        {
            "adminWinReady", "userInfoGet", "gateRecheck",                          // 창이 뜸, 관리자 확인(허브의 틀), 관문 재확인
            "loadProjects", "loadCustomers", "loadCodes",                           // 목록 읽기(회신은 목록 갱신 알림. 메인 창도 함께 받는다)
            "saveProject", "setProjectActive", "projectReorder", "exportProjectsXlsx", "openFolder",  // 공식 과제(저장, 숨김, 순서, 엑셀 내보내기와 그 폴더 열기)
            "loadCustomersFull", "addCustomer", "renameCustomer", "setCustomerActive", "customerRefCount",   // 발주처
            "getCodesFull", "codeAdd", "codeRename", "codeSetActive", "codeReorder", "codeRefCount",         // 구분, 상태
            "roomsFull", "roomAdd", "roomRename", "roomDelete", "roomReorder",                               // 회의실
            "membersGet", "saveUser", "setUserActive", "saveUserOrder",                                      // 구성원, 직원 등록과 수정
            "orgTitleGet", "titleAdd", "titleRename", "titleSetActive", "titleReorder",                      // 직급
            "unitAdd", "unitRename", "unitSetActive", "unitMove", "unitReorder",                             // 소속
            "trashGet", "trashRestore", "trashDelete",                                                       // 휴지통
        };
        //  근태 창(ATTENDANCE-PLAN §3.2): 준비 알림, 날짜 이동 요청(메인 창이 payload 를 다시 만든다), 보고한 날 목록, 회사 보고 전송.
        //  ★ 웹의 ATTENDWIN_CMD 와 같아야 한다(tests/attendance-host.test.mjs). 근태 창은 내 달력을 읽거나 저장하지 않는다.
        //  과제 블록(결정 12, 2026-10-29): 인트라넷 불러오기(netcusWeekMerge)를 근태 창에서 뺐다(주간보고 병합은 메인 창에서 그대로 쓴다).
        //    attendCatNew 는 [내 과제 열기]: 메인 창의 내 과제 창을 연다(근태 창은 내 과제를 만들 수 없다).
        //  주간보고(결정 13, 2026-10-29): 근태 창의 주간 모드가 주간 기록을 읽고(reportWeeklyList) 회사 주간 폼을 채운다(netcusWeekSubmit).
        internal static readonly HashSet<string> AttendWinCommands = new(StringComparer.Ordinal)
        {
            "attendWinReady", "attendNav", "reportDailyList", "netcusSubmit",
            "attendSourceReq", "netcusViewMonth", "attendCatNew",   // 가져오기(다른 날짜 캘린더 기록 청하기), 인트라넷 달력 보기(읽기만), 새 과제. attendSourcePush 는 메인 창만 보낸다
            "reportWeeklyList", "netcusWeekSubmit",                 // 주간 기록 읽기(읽기만), 주간 임시저장(제출은 사용자가 인트라넷에서, 2026-11-06)
            "netcusViewWeek",                                       // 주간 편집 화면의 [인트라넷에서 확인]: 그 주 글의 보기 화면(읽기만, 2026-11-06)
        };
        //  요청 번호의 머리. 회신은 이 표시를 보고 그 창으로 간다(ReplyCore). 창끼리 번호가 겹치지 않는다.
        internal const string PeerReqPrefix = "pw:";
        internal const string AdminReqPrefix = "aw:";
        internal const string AttendReqPrefix = "tw:";

        //  그 종류의 살아 있는 창. 이미 닫힌 창(밖에서 닫혔다)이 남아 있으면 참조를 비우고 null 이다(닫힌 창을 다시 쓰지 않는다).
        private AppWindow? WinOf(WinKind k)
        {
            if (!_wins.TryGetValue(k, out var w)) return null;
            if (w.IsClosed) { _wins.Remove(k); return null; }
            return w;
        }

        //  이 CoreWebView2 가 어느 종류의 창인가. 메인 창이거나 모르는 창이면 null.
        private WinKind? KindOfCore(CoreWebView2? origin)
        {
            if (origin == null) return null;
            foreach (var kv in _wins) if (ReferenceEquals(origin, kv.Value.Core)) return kv.Key;
            return null;
        }

        //  머리를 단 요청을 보낸 창의 CoreWebView2. 요청이 올 때(OnWebMessage) 적고 회신할 때(ReplyCore) 꺼내 지운다.
        //  ★ 회신 때 그 종류의 지금 창을 그대로 쓰면, 창을 닫았다 다시 연 뒤에 옛 창의 늦은 회신이 새 창으로 간다
        //    (웹의 번호는 페이지마다 0 부터 다시 센다). 그래서 보낸 창을 기억해 두고 그 창이 아직 그 종류의 지금 창일 때만 보낸다.
        private readonly Dictionary<string, CoreWebView2> _winReqOrigin = new(StringComparer.Ordinal);

        private void RememberWinReq(string reqId, CoreWebView2 origin)
        {
            lock (_winReqOrigin)
            {
                if (_winReqOrigin.Count > 256) _winReqOrigin.Clear();   // 회신 없이 쌓이기만 하는 번호(웹이 직접 쏜 것)를 끝없이 들고 있지 않는다
                _winReqOrigin[reqId] = origin;
            }
        }

        //  그 종류의 창이 닫혔다. 그 창에 갈 회신은 이제 없다(다른 종류의 창에 갈 회신은 그대로 둔다).
        private void ForgetWinReqs(WinKind k)
        {
            lock (_winReqOrigin)
            {
                foreach (var key in _winReqOrigin.Keys.Where(x => x.StartsWith(k.ReqPrefix, StringComparison.Ordinal)).ToList()) _winReqOrigin.Remove(key);
            }
        }

        //  회신을 받을 쪽. 머리('pw:', 'aw:')가 있으면 그 요청을 보낸 창, 없으면 메인 창.
        //  보낸 창이 닫혔거나 다른 창(다시 연 창)으로 바뀌었으면 null 이다(회신을 버리고 로그를 남긴다).
        private CoreWebView2? ReplyCore(string reqId)
        {
            var k = WinKind.OfReq(reqId);
            if (k == null) return web.CoreWebView2;
            CoreWebView2? from;
            lock (_winReqOrigin) { if (!_winReqOrigin.Remove(reqId, out from)) from = null; }
            var cur = WinOf(k)?.Core;
            if (from == null || cur == null || !ReferenceEquals(from, cur))
            {
                Log(k.Name + " 회신 버림(보낸 창이 닫혔거나 바뀜): " + reqId);
                return null;
            }
            return cur;
        }

        //  파일 대화상자의 주인. 따로 뜨는 창이 요청했으면 그 창(그 창 위에 뜬다), 아니면 메인 창(ADMIN-WINDOW §3).
        private Window DialogOwner(WinKind? from) => (Window?)(from != null ? WinOf(from) : null) ?? this;

        //  메인 창과 따로 뜨는 창의 웹 메시지가 모두 여기로 온다. origin = 보낸 CoreWebView2.
        //  ★ 따로 뜨는 창에서 온 것은 그 종류의 허용 목록(WinKind.Commands)과 그 종류의 번호 머리만 받는다
        //    (번호 없이 받는 것: 준비 알림, 관리 창은 회신 없는 명령). 메인 창이 머리 달린 번호를 쓰면 버린다(회신 길이 섞이지 않게).
        private void OnWebMessage(CoreWebView2WebMessageReceivedEventArgs e, CoreWebView2? origin)
        {
            //  보낸 창 가르기와 출처, 본문 읽기는 모두 try 안이다. 닫히는 중인 창의 Core 나 e.Source 가 던져도 메시지를 버리고 끝난다.
            WinKind? fromWin;   // 보낸 창의 종류. null = 메인 창
            string raw;
            try
            {
                fromWin = KindOfCore(origin);
                if (fromWin == null && (origin == null || !ReferenceEquals(origin, web.CoreWebView2))) return;   // 모르는 창
                if (fromWin != null && !(e.Source ?? "").StartsWith("https://tcapp.local/", StringComparison.OrdinalIgnoreCase)) return;
                raw = e.TryGetWebMessageAsString();
            }
            catch { return; }
            if (string.IsNullOrEmpty(raw)) return;
            bool fromPeer = fromWin == WinKind.Peer;

            try
            {
                using var doc = JsonDocument.Parse(raw);
                if (!doc.RootElement.TryGetProperty("cmd", out var cmdEl)) return;
                string cmd = cmdEl.ValueKind == JsonValueKind.String ? (cmdEl.GetString() ?? "") : "";
                string rq = GetStr(doc, "reqId");
                WinKind? rqKind = WinKind.OfReq(rq);   // 번호 머리가 가리키는 창(머리가 없으면 메인 창의 번호)
                if (fromWin != null)
                {
                    bool ownReq = rqKind == fromWin;
                    if (ownReq) RememberWinReq(rq, origin!);   // 회신은 이 창이 아직 그 종류의 지금 창일 때만 간다(ReplyCore)
                    //  번호가 있으면 이 창의 머리여야 한다. 번호 없이 받는 것은 준비 알림(관리 창은 회신 없는 명령도)뿐이다.
                    if (!fromWin.Commands.Contains(cmd) || !(ownReq || (rq.Length == 0 && fromWin.AcceptsWithoutReq(cmd))))
                    {
                        Log(fromWin.Name + " 명령 거부: " + cmd);
                        if (ownReq) HostReply(rq, new { ok = false, error = fromWin.Name + "에서는 할 수 없는 요청입니다" });
                        return;
                    }
                }
                else if (rqKind != null) return;
                var hwnd = new WindowInteropHelper(this).Handle;
                //  이 명령을 처리하는 동안 관문이 막으면 { ok:false } 회신에 kind 'gate' 가 붙는다(GateHost.WithGate).
                //  여기서 시작한 비동기 작업은 이 흐름 표시를 들고 간다(AsyncLocal).
                using var gateFlow = DbGate.BeginFlow();

                switch (cmd)
                {
                    case "ready":
                        //  ★ 2026-09-01 — 데이터 출처는 **DB 하나**다(XmlRetired = true).
                        //    갈래가 있던 자리다: TC_DATA_SOURCE 로 파일을 고를 수 있었고, 파일이면
                        //    data.xml 을 읽어 window.__applyXml 로 주입했다. 이관이 끝난 지금 그 파일은
                        //    **정의상 낡은 데이터**라 읽는 것 자체가 버그다 — 사용자에게는 "내 최신 편집이
                        //    사라졌다" 로 보이고, 거기서 편집하면 되돌릴 경로도 없다.
                        //    옛 파일을 되살릴 일이 생기면 그건 부팅이 아니라 「XML 가져오기」로 한다.
                        OfflineHostInit();       // DB 실패 분류·연결 끊김 통지 구독(1회 · OFFLINE-RESILIENCE §3/S12)
                        GateOnReady();           // 설치 실패 기록 확인(1회)과 이미 막힌 상태 다시 밀기(VERSION-GATE §2.5, §2.6)
                        _ = BootFromDbAsync();   // async — 실패도 웹에 명시적으로 알린다(조용한 XML 폴백 없음)
                        SendPinState();
                        SendTrayState();
                        SendFocusState();
                        SendWinState();
                        ReminderInit();   // 시작 알림 타이머·확인 이력 1회 초기화(타이머는 항상 가동 — 전역 on/off 없음)
                        break;
                    case "reloadState":   // 충돌 뒤 '새로고침' — 부팅 조회를 다시 돌려 스냅샷과 화면을 함께 갱신한다.
                        _ = BootFromDbAsync();
                        break;
                    case "dbPing":       // 재연결 확인(OFFLINE-RESILIENCE §5) — 끊긴 뒤에만 웹이 부른다(정상일 때 폴링 없음)
                        _ = RunDbPingAsync(GetStr(doc, "reqId"));
                        break;
                    case "gateRecheck":  // 버전 관문 재확인(VERSION-GATE §2.5). 메인 창과 열람 창의 차단 카드가 부른다
                        _ = GateRecheckAsync(rq);
                        break;
                    case "unsavedState":  // §6 닫기 경고 — 웹의 「저장되지 않은 변경」 표시를 받아 둔다(회신 없음)
                        SetWebUnsaved(GetBool(doc, "on"));
                        break;
                    case "__dbFault":     // §7 장애 주입 — TC_DEBUG_PORT 실행에서만 받는다(RunDbFault 가 거부한다)
                        RunDbFault(GetStr(doc, "reqId"), GetStr(doc, "mode"));
                        break;
                    case "saveState":   // DB 모드 저장(§3.1~3.4). 파일 모드의 "save" 와 별개다 —
                                        //   섞지 않는다. 한 곳이 둘을 다 하면 어느 저장소로 갔는지 호출층이 모른다.
                    {
                        string rid = doc.RootElement.TryGetProperty("reqId", out var sReq) ? (sReq.GetString() ?? "") : "";
                        string sj  = doc.RootElement.TryGetProperty("state", out var sSt) ? sSt.GetRawText() : "";
                        _ = SaveStateToDbAsync(rid, sj);
                        break;
                    }
                    case "replaceAllState":   // 「XML 가져오기」 — 교체·병합 둘 다 여기로 온다.
                        //   앱이 이미 합쳐서(교체=파일 그대로 / 병합=현재+파일) 완성한 state 를 준다.
                        //   호스트는 그것을 **통째로** 반영하기만 한다 — 합치는 판단은 앱의 몫이다.
                        //   ★ saveState 와 굳이 명령을 나눈 이유: 전량 교체는 되돌릴 수 없는 조작이라
                        //     "평범한 저장" 과 같은 문으로 들어오면 안 된다. 호출부를 눈으로 셀 수 있어야 한다.
                    {
                        string rid = doc.RootElement.TryGetProperty("reqId", out var rReq) ? (rReq.GetString() ?? "") : "";
                        string rj  = doc.RootElement.TryGetProperty("state", out var rSt) ? rSt.GetRawText() : "";
                        _ = SaveStateToDbAsync(rid, rj, replaceAll: true);
                        break;
                    }
                    //  (없앤 것) case "save" / case "backupdata" — data.xml 쓰기와 그 원본 백업.
                    //    저장은 saveState(차분) · replaceAllState(전량 교체) 두 문으로만 간다.

                    // ----- 회사 일간보고(netcus) 자동 전송 -----
                    case "netcusSaveCreds":
                        _netcus.SaveCreds(GetStr(doc, "id"), GetStr(doc, "pw"));
                        break;
                    case "netcusCredsGet":
                        _netcus.SendCredsState();
                        break;
                    case "netcusSubmit":
                    {
                        bool dryRun = !(doc.RootElement.TryGetProperty("dryRun", out var drEl) && drEl.ValueKind == JsonValueKind.False);
                        // ★ 근태 미기록 규약: 웹은 status에 null을 싣고, GetStr은 JSON null(문자열이 아님)을 ""로 환원한다.
                        //   즉 웹→호스트 경계에서 '미기록'은 빈 문자열로 보존된다(NetcusReq.Status 주석과 한 쌍).
                        //   NetcusService는 빈 값이면 사이트의 status를 건드리지 않고 기존 근태를 유지한다.
                        //  hours 는 웹이 본문을 만들 때 이미 갖고 있는 값이다 — 파싱이 아니라 전달이다(§5.9.3).
                        //  없으면 빈 문자열 — 구버전 웹이 붙어도 전송은 그대로 동작하고 본문 기록도 남는다.
                        //  공식 과제 연결(공수 옮기기) 중에는 보내지 않는다(구조 22: 옮기는 줄과 새로 쓰는 줄이 엇갈리지 않게).
                        if (!RelinkBlocksSend()) _ = _netcus.SubmitDaily(GetInt(doc, "y"), GetInt(doc, "m"), GetInt(doc, "d"),
                            GetStr(doc, "status"), GetInt(doc, "overtime"), GetStr(doc, "content"), dryRun,
                            doc.RootElement.TryGetProperty("hours", out var hrsEl) ? hrsEl.GetRawText() : "",   // async — 진행/결과는 __netcusProgress/__netcusResult로 보고
                            //  memo = 자유 메모(구조 22). 문자열이 아니면 ''(기록은 NULL 을 쓰지 않는다)
                            doc.RootElement.TryGetProperty("memo", out var mmEl) && mmEl.ValueKind == JsonValueKind.String ? (mmEl.GetString() ?? "") : "");
                        break;
                    }
                    // ----- 시작 알림(리마인더) -----
                    case "reminderSync":
                        RemSync(doc);
                        foreach (var w in _wins.Values) w.SetDark(_remTheme == "dark");   // 테마가 바뀌면 따로 뜨는 창의 제목줄도 따라간다(알림 동기화가 해석된 테마를 싣는다)
                        break;

                    // ----- 자동 업데이트(FTP/파일 기반) -----
                    case "updateCheck":     // 설정에서 '지금 확인'(userInitiated — 최신/실패도 조용히 __updateResult로 알림)
                        _ = CheckForUpdateAsync(userInitiated: true);
                        break;
                    case "updateApply":     // 배너 '지금 업데이트' — 내려받기·검증·설치·재시작
                        _ = ApplyUpdateAsync();
                        break;
                    case "updateSetSource": // 설정에서 소스 URL 저장
                        _settings.UpdateSourceUrl = GetStr(doc, "url").Trim();
                        SaveSettings();
                        Log("업데이트 소스 URL 저장: " + (_settings.UpdateSourceUrl.Length == 0 ? "(비움 — 휴면)" : _settings.UpdateSourceUrl));
                        break;
                    case "updateSourceGet": // 설정 열 때 현재 값 반영
                        JsCall("window.__updateSource && window.__updateSource(" + JsonSerializer.Serialize(_settings.UpdateSourceUrl ?? "") + ")");
                        break;

                    // ----- 과제 DB 연동 — 연결정보는 배포 구성(ProjectDb 상수), 설정 UI 없음 -----
                    case "dbInfoGet":       // 설정 열 때 현재 접속 대상 반영 — 배포 시 서버 주소를 제대로 넣었는지 눈으로 확인
                        // ★ 주소와 포트만 보낸다 — 자동 업데이트가 '소스 URL' 하나만 보여주는 것과 같다.
                        //   DbName·DbUser는 배포 담당자가 확인할 대상이 아니고(빌드에 고정), 화면에 노출할 이유가 없다.
                        //   DbPassword는 말할 것도 없다 — 넘기는 순간 DOM에 남는다.
                        JsCall("window.__dbInfo && window.__dbInfo(" + JsonSerializer.Serialize(new
                        {
                            host = DeployConfig.DbHost,
                            port = DeployConfig.DbPort
                        }) + ")");
                        break;
                    case "loadProjects":    // 공식 과제 읽어 웹으로(__applyProjects). 실패 시 ""를 넘기면 웹은 목록을 비운다(로컬 캐시 없음 — ADR-18).
                        _ = LoadProjectsToWebAsync();
                        break;
                    case "loadCustomers":   // 편집 폼의 발주처 드롭다운 소스(customer 마스터) → __applyCustomers
                        _ = LoadCustomersToWebAsync();
                        break;

                    // ----- 공식 과제 쓰기(P3.2) — 관리자 편집. 결과는 __projectSaved(ok,msg) + 성공 시 자동 재조회 -----
                    case "saveProject":     // uid 없으면 신규 INSERT, 있으면 그 uid UPDATE. confirm=true면 소프트 경고 검사 건너뜀.
                        //  ★ 구분·발주처·상태는 번호로 받는다(CODE-TABLE-IDS §4). statusId 0 = 상태 없음.
                        _ = SaveProjectAsync(GetStr(doc, "uid"), GetInt(doc, "sectionId"), GetInt(doc, "customerId"),
                            GetStr(doc, "projectName"), GetStr(doc, "contractName"), GetStr(doc, "commonName"),
                            GetStr(doc, "startDate"), GetStr(doc, "endDate"), GetStr(doc, "devStartDate"), GetStr(doc, "devEndDate"), GetInt(doc, "statusId"),
                            GetStr(doc, "note"), GetBool(doc, "confirm"), GetBool(doc, "autoSub"));
                        break;
                    case "setProjectActive":   // 소프트삭제(active=false)/복구 — 목록에서 감추기
                        _ = SetProjectActiveAsync(GetStr(doc, "uid"), GetBool(doc, "active"));
                        break;
                    case "projectReorder":     // 구분 하나의 보이는 과제 전부를 새 순서로(PROJECT-ADMIN-UX §1.1). 회신 {ok,msg,stale}
                        //  ★ 구분은 번호(sectionId), 과제는 uid 배열(uids)이다. 권한은 과제 편집과 같다(ProjectDb.OpenWriteAsync).
                        _ = RunReorderProjectsAsync(GetStr(doc, "reqId"), GetInt(doc, "sectionId"), GetStrArray(doc, "uids"));
                        break;

                    // ----- 발주처(customer) 마스터 관리 — 이름만. 회신은 ReplyOnUi(reqId)로 {ok,msg,count?} -----
                    //   ★ 추가만 이름으로 받고 나머지(개명·숨김·참조 수)는 번호(customerId)로 받는다(CODE-TABLE-IDS §4).
                    case "addCustomer":
                        _ = RunAddCustomerAsync(GetStr(doc, "reqId"), GetStr(doc, "name"));
                        break;
                    case "renameCustomer":
                        _ = RunRenameCustomerAsync(GetStr(doc, "reqId"), GetInt(doc, "customerId"), GetStr(doc, "newName"));
                        break;
                    case "setCustomerActive":
                        _ = RunSetCustomerActiveAsync(GetStr(doc, "reqId"), GetInt(doc, "customerId"), GetBool(doc, "active"));
                        break;
                    case "customerRefCount":   // 이 발주처를 쓰는 활성 과제 수(숨김 확인 UX용)
                        _ = RunCustomerRefCountAsync(GetStr(doc, "reqId"), GetInt(doc, "customerId"));
                        break;
                    case "loadCustomersFull":  // 관리 화면 전용 — 숨김 포함 전체 [{id,name,active}]
                        _ = RunLoadCustomersFullAsync(GetStr(doc, "reqId"));
                        break;

                    // ----- 구분/상태 코드테이블 관리 — kind('section'|'status')로 분기. 발주처 브리지 패턴 복제. -----
                    //   ★ 추가만 이름으로 받고 나머지(개명·숨김·순서·참조 수)는 번호(id · ids)로 받는다(CODE-TABLE-IDS §4).
                    case "loadCodes":          // 드롭다운 소스(활성 코드값) + 공용 회의실 → __applyCodes(sections, statuses, rooms)
                        _ = LoadCodesToWebAsync();
                        break;
                    case "getCodesFull":       // 관리 화면 전용 — 숨김 포함 전체 [{id,name,active,sort}]
                        _ = RunLoadCodesFullAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"));
                        break;
                    case "codeAdd":
                        _ = RunAddCodeAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetStr(doc, "name"));
                        break;
                    case "codeRename":
                        _ = RunRenameCodeAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetInt(doc, "id"), GetStr(doc, "newName"));
                        break;
                    case "codeSetActive":
                        _ = RunSetCodeActiveAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetInt(doc, "id"), GetBool(doc, "active"));
                        break;
                    case "codeReorder":
                        _ = RunReorderCodesAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetIntArray(doc, "ids"));
                        break;
                    case "codeRefCount":       // 이 코드값을 쓰는 활성 과제 수(숨김 확인 UX용)
                        _ = RunCodeRefCountAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetInt(doc, "id"));
                        break;

                    // ----- 공용 회의실(room_code, docs/SHARED-ROOMS.md): 관리자 전용. 회신은 ReplyOnUi(reqId)로 {ok,msg,list} -----
                    //   ★ 일반 사용자의 목록은 loadCodes 가 세 번째 목록으로 싣는다(__applyCodes). 여기 다섯은 관리 화면 것이다.
                    //   ★ 권한은 여기서 보지 않는다. 쓰기 넷의 판정은 요청 시점에 ProjectDb.OpenAdminAsync 한 곳이 한다.
                    //   ★ 추가만 이름으로 받고 나머지(이름변경, 삭제, 순서)는 번호(id, ids)로 받는다(CODE-TABLE-IDS §4).
                    case "roomsFull":
                        _ = RunRoomsFullAsync(GetStr(doc, "reqId"));
                        break;
                    case "roomAdd":
                        _ = RunRoomAddAsync(GetStr(doc, "reqId"), GetStr(doc, "name"));
                        break;
                    case "roomRename":
                        _ = RunRoomRenameAsync(GetStr(doc, "reqId"), GetInt(doc, "id"), GetStr(doc, "newName"));
                        break;
                    case "roomDelete":
                        _ = RunRoomDeleteAsync(GetStr(doc, "reqId"), GetInt(doc, "id"));
                        break;
                    case "roomReorder":
                        _ = RunRoomReorderAsync(GetStr(doc, "reqId"), GetIntArray(doc, "ids"));
                        break;

                    // ★ 관리자 브리지(adminLogin/adminLogout/adminStateGet/saveAdminCred)는 폐지됐다(USER-LOGIN §3.3).
                    //   공용 관리자 비밀번호로 편집을 여는 모델 자체를 없앴다 — 편집 권한은 로그인 신원으로
                    //   '작업 요청 시점'에 DB 쓰기 관문(ProjectDb.OpenWriteAsync)이 판정한다.

                    // ----- 사용자 로그인(세션 유지) — 계약 3개, 실패 code 없음(USER-LOGIN §2.2) -----
                    case "userSessionGet":   // ★ 부팅 경로다. 세션 파일만 읽는다 — netcus 접속 코드가 한 줄도 없어야 한다.
                        RunUserSessionGet(GetStr(doc, "reqId"));
                        break;
                    case "userLogin":        // 게이트에서 [로그인]을 눌렀을 때만 — 여기서만 netcus로 나간다
                        _ = RunUserLoginAsync(GetStr(doc, "reqId"), GetStr(doc, "id"), GetStr(doc, "pw"));
                        break;
                    case "userLogout":       // 세션 + netcus 자격 동시 삭제(둘 중 하나만 지우면 반쪽 상태가 남는다)
                        RunUserLogout(GetStr(doc, "reqId"));
                        break;
                    case "userInfoGet":      // 사용자 정보 모달 — 권한을 '열 때마다' DB에서 새로 읽는다(세션에 없음)
                        _ = RunUserInfoGetAsync(GetStr(doc, "reqId"));
                        break;
                    case "membersGet":       // 구성원 모달 — 조직 트리 + 내 열람 범위 안의 사람들(열 때마다 재조회)
                        //   includeInactive 는 관리자의 「퇴사자 보기」다. 여기서 판정하지 않는다 —
                        //   호스트가 DB 에서 읽은 edit_role 로 ProjectDb 가 무시하거나 반영한다(웹은 신뢰 경계 밖).
                        //   열람 창의 사람 고르기는 재직자 명부만 쓴다(퇴사자 보기, 서열 순은 관리 창의 구성원 편집 것이다).
                        _ = RunMembersGetAsync(GetStr(doc, "reqId"), !fromPeer && GetBool(doc, "includeInactive"), !fromPeer && GetBool(doc, "flat"));   // flat = 「구성원 편집」(전사 서열 순)
                        break;

                    // ----- 직원 정보 쓰기(USER-ADMIN §4.2) — 관리자 전용. 회신은 ReplyOnUi(reqId)로 {ok,msg,roster} -----
                    //   ★ 권한은 여기서 보지 않는다. 판정은 요청 시점에 ProjectDb.OpenAdminAsync 한 곳이 한다.
                    //   ★ 2026-09-14 — 옛 판은 결과를 **푸시**(__userSaved)로 내보내고 갱신된 명부를 또 다른
                    //     푸시(__applyMembers)로 따로 밀었다. 푸시에는 상관관계가 없어 웹이 그것을 손으로 한 벌
                    //     더 지었다(__uaReq · __ueTok · 워치독 · await/빚). 이 저장소에 이미 있는 요청/회신
                    //     배관으로 옮겨 그 복제를 통째로 지운다 — 결과와 갱신 명부가 **한 회신**으로 온다
                    //     (발주처·코드 브리지와 같은 모양이다).
                    case "saveUser":         // userId 없으면 신규 INSERT, 있으면 그 user_id UPDATE
                        _ = SaveUserAsync(GetStr(doc, "reqId"), GetInt(doc, "userId"), GetStr(doc, "loginId"), GetStr(doc, "name"),
                            GetInt(doc, "titleId"), GetInt(doc, "orgId"), GetStr(doc, "viewScope"), GetStr(doc, "editRole"),
                            GetBool(doc, "includeInactive"));
                        break;
                    case "setUserActive":    // 퇴사 처리(active=false) / 복구(true) — 행은 남는다
                        _ = SetUserActiveAsync(GetStr(doc, "reqId"), GetInt(doc, "userId"), GetBool(doc, "active"), GetBool(doc, "includeInactive"));
                        break;
                    case "saveUserOrder":    // 화면에 보이는 순서 그대로 → 호스트가 10·20·30… 전량 재작성
                        _ = SaveUserOrderAsync(GetStr(doc, "reqId"), GetIntArray(doc, "userIds"), GetBool(doc, "includeInactive"));
                        break;

                    // ----- 휴지통(TRASH-DELETE §4.2) — 관리자 전용. 숨긴 항목만 모아 복구/영구 삭제한다 -----
                    //   ★ 조회도 복구·삭제도 reqId 왕복이다(membersGet 과 같은 모양). 2026-09-14 부터 복구·삭제의
                    //     회신 {ok,msg,trash,roster} 가 결과와 갱신된 휴지통(인력이면 명부까지)을 **함께** 나른다.
                    //     성공하면 **관련 목록**(과제·발주처·코드)만 푸시로 민다 — 그쪽은 다른 화면이다.
                    //     명부는 아니다: 「구성원 편집」 은 그 회신의 roster 하나로 칠한다(겹쳐 밀면 두 번 그린다).
                    //   ★ 권한은 여기서 보지 않는다 — 판정은 요청 시점에 ProjectDb.OpenAdminAsync 한 곳이 한다.
                    case "trashGet":
                        _ = RunTrashGetAsync(GetStr(doc, "reqId"));
                        break;
                    //   ★ key 는 과제면 uid, 나머지(인력·발주처·구분·상태)는 번호 문자열이다(CODE-TABLE-IDS §4).
                    case "trashRestore":
                        _ = TrashRestoreAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetStr(doc, "key"), GetBool(doc, "includeInactive"));
                        break;
                    case "trashDelete":      // confirm = 사용자가 입력한 이름. 가공 없이 그대로 넘긴다(TRIM 금지 · §5.2)
                        _ = TrashDeleteAsync(GetStr(doc, "reqId"), GetStr(doc, "kind"), GetStr(doc, "key"), GetStr(doc, "confirm"), GetBool(doc, "includeInactive"));
                        break;

                    // ----- 직급·소속 관리(ORG-TITLE-ADMIN §4.2) — 관리자 전용. 조회도 쓰기도 reqId 왕복이다 -----
                    //   ★ 쓰기 회신 {ok,msg,orgTitle} 하나가 결과와 갱신 목록을 함께 나른다(휴지통·명부와 같은 모양).
                    //     푸시는 없다 — 갱신된 목록을 따로 밀면 배달이 둘로 갈린다(USER-ADMIN §11-34 교훈).
                    //   ★ 권한은 여기서 보지 않는다 — 판정은 요청 시점에 ProjectDb.OpenAdminAsync 한 곳이 한다.
                    case "orgTitleGet":
                        _ = RunOrgTitleGetAsync(GetStr(doc, "reqId"));
                        break;
                    case "titleAdd":
                        _ = TitleAddAsync(GetStr(doc, "reqId"), GetStr(doc, "name"));
                        break;
                    //   ★ 직급도 소속과 같이 번호(titleId · titleIds)로 받는다. 추가만 이름이다(CODE-TABLE-IDS §4).
                    case "titleRename":
                        _ = TitleRenameAsync(GetStr(doc, "reqId"), GetInt(doc, "titleId"), GetStr(doc, "newName"));
                        break;
                    case "titleSetActive":
                        _ = TitleSetActiveAsync(GetStr(doc, "reqId"), GetInt(doc, "titleId"), GetBool(doc, "active"));
                        break;
                    case "titleReorder":
                        _ = TitleReorderAsync(GetStr(doc, "reqId"), GetIntArray(doc, "titleIds"));
                        break;
                    case "unitAdd":          // parentId 는 필수다(0 이면 호스트가 「상위 조직을 고르세요」로 거부한다)
                        _ = UnitAddAsync(GetStr(doc, "reqId"), GetStr(doc, "name"), GetInt(doc, "parentId"));
                        break;
                    case "unitRename":
                        _ = UnitRenameAsync(GetStr(doc, "reqId"), GetInt(doc, "orgId"), GetStr(doc, "newName"));
                        break;
                    case "unitSetActive":
                        _ = UnitSetActiveAsync(GetStr(doc, "reqId"), GetInt(doc, "orgId"), GetBool(doc, "active"));
                        break;
                    case "unitMove":         // 상위 변경 — 순환·최상위(NULL)·자기 자신은 호스트가 거부한다
                        _ = UnitMoveAsync(GetStr(doc, "reqId"), GetInt(doc, "orgId"), GetInt(doc, "parentId"));
                        break;
                    case "unitReorder":      // 형제 안 순서 — 그 상위의 활성 하위 전부가 와야 한다
                        _ = UnitReorderAsync(GetStr(doc, "reqId"), GetInt(doc, "parentId"), GetIntArray(doc, "orgIds"));
                        break;

                    case "peerSchedule":     // 타인 일정 열람(C4) — 읽기 전용.
                        //   ★ 대상만 받는다. **보는 사람은 웹이 정하지 않는다** — 호스트가 세션에서
                        //     읽는다. 웹이 viewer 를 실어 보내게 하면 그 값을 바꾸는 것만으로
                        //     남의 권한을 빌려 쓴다.
                        _ = RunPeerScheduleAsync(GetStr(doc, "reqId"), GetStr(doc, "loginId"));
                        break;
                    case "peerOpen":         // WINDOW-UI §4 — 메인 창의 입구(툴바 👥, 구성원 보기 행). 열람 창을 열거나 앞으로 가져와 대상을 바꾼다
                        OpenPeerWindow(GetStr(doc, "loginId"), GetStr(doc, "name"));
                        break;
                    case "attendWinReady":   // 근태 창도 같은 길이다(대상은 __attendWinOpen 으로 넘긴다)
                    case "peerWinReady":     // 따로 뜨는 창의 웹이 떴다. 기다리던 대상을 넘긴다(열람 창 __peerWinOpen, 관리 창 __adminWinOpen)
                    case "adminWinReady":
                        if (fromWin != null && cmd == fromWin.ReadyCmd)
                        {
                            WinOf(fromWin)?.OnWebReady();
                            GatePushToWin(fromWin);   // 버전 관문이 막혀 있으면 그 창에도 같은 카드(VERSION-GATE §3)
                        }
                        break;
                    case "adminOpen":        // ADMIN-WINDOW §1. 메인 창의 ⚙ 관리, 내 과제의 공식 과제 편집 링크. 관리 창을 열거나 앞으로 가져온다
                        if (fromWin == null) _ = OpenAdminWindowAsync(rq, GetStr(doc, "item"));
                        break;
                    case "attendOpen":       // ATTENDANCE-PLAN §3.2. 메인 창의 근태 달력만 연다. 이미 떠 있으면 대상만 바꾸고 앞으로 가져온다
                        if (fromWin == null) OpenAttendWindow(rq, doc);
                        break;
                    case "attendNav":        // 근태 창의 날짜 이동(‹ ›)과 앞으로 올 때의 새로 읽기. payload 는 메인 창이 다시 만들어 attendOpen 으로 보낸다
                        if (fromWin == WinKind.Attend) AttendNavToMain(GetStr(doc, "date"), GetBool(doc, "refresh"));
                        break;
                    case "attendSourceReq":  // 근태 창의 가져오기(캘린더, 다른 날짜). 메인 창의 __attendSourceFor 로 넘긴다(메인 창이 attendSourcePush 로 돌려준다)
                        if (fromWin == WinKind.Attend) AttendSourceToMain(GetStr(doc, "date"));
                        break;
                    case "attendCatNew":     // 근태 창의 [내 과제 열기]. 메인 창을 앞으로 가져와 내 과제 창(openCatModal)을 연다
                        if (fromWin == WinKind.Attend) AttendCatNewToMain();
                        break;
                    case "attendSourcePush": // 메인 창이 만든 그 날짜의 캘린더 기록. 근태 창의 __attendSource 로 넘긴다
                        if (fromWin == null) AttendSourceToWin(doc);
                        break;
                    case "reportDailyList":  // 그 기간에 이 앱으로 보낸 일간 보고(cal_report_daily). 메인 창과 근태 창이 읽는다. 사람은 세션에서 읽는다
                        //  detail = 메모와 과제별 줄(내용 포함)도 싣는다(구조 22: 주간 [일간 불러오기], 근태 [이전 보고], 보고한 날 다시 열기)
                        _ = RunReportDailyListAsync(rq, GetStr(doc, "from"), GetStr(doc, "to"),
                            doc.RootElement.TryGetProperty("detail", out var dtEl) && dtEl.ValueKind == JsonValueKind.True);
                        break;
                    case "reportRelink":     // 공식 과제로 연결: 옛 개인 과제의 보고 공수 줄을 공식 과제로 옮긴다(구조 22). 메인 창만. 사람은 세션에서 읽는다
                        if (fromWin == null) _ = RunReportRelinkAsync(rq, GetStr(doc, "catId"), GetStr(doc, "projectUid"));
                        break;
                    case "reportWeeklyList": // 그 기간에 이 앱으로 작성한 주간보고(cal_report_weekly, 결정 13). 읽기만. 사람은 세션에서 읽는다
                        _ = RunReportWeeklyListAsync(rq, GetStr(doc, "from"), GetStr(doc, "to"));
                        break;
                    case "peerMine":         // 열람 창의 내 일정 겹. 메인 창의 지금 상태를 물어 와 넘긴다(DB 를 다시 읽지 않는다)
                        _ = RunPeerMineAsync(rq);
                        break;

                    case "netcusWeekSubmit":
                        if (!RelinkBlocksSend()) _ = _netcus.WeekFill(GetStr(doc, "sdate"), GetStr(doc, "edate"), GetStr(doc, "subject"),
                            GetStr(doc, "content"), GetStr(doc, "endwork"), GetStr(doc, "planwork"),
                            //  resultwork = 회의내용(결정 13). 칸이 없으면 null(보고서 창의 옛 전송): 인트라넷의 회의내용을 빈 값으로 덮지 않는다
                            doc.RootElement.TryGetProperty("resultwork", out var rw) && rw.ValueKind == JsonValueKind.String ? (rw.GetString() ?? "") : null,
                            //  hours = 과제투입시간 구조(결정 14). 배열일 때만 넘긴다(없으면 null: 그 주의 시간 줄을 건드리지 않는다)
                            doc.RootElement.TryGetProperty("hours", out var whEl) && whEl.ValueKind == JsonValueKind.Array ? whEl.GetRawText() : null);   // 주간보고는 임시저장('n')까지 하고 되읽어 확인한다(제출은 사용자가 인트라넷에서, 2026-11-06)
                        break;
                    case "netcusWeekMerge":   // 주간보고 병합(Phase2) — 기간 일간보고 content를 '읽기만' 해서 reqId로 회신
                    {
                        string reqId = GetStr(doc, "reqId"), from = GetStr(doc, "from"), to = GetStr(doc, "to");
                        _ = _netcus.WeekMerge(reqId, from, to);   // async — days 배열을 __hostReply(reqId, ...)로 회신
                        break;
                    }
                    case "netcusViewMonth":   // 인트라넷 근태관리 달력을 그 날짜로 열어 보이기(읽기만, 근태 창의 [인트라넷에서 확인])
                    {
                        string reqId = GetStr(doc, "reqId");
                        _ = _netcus.ViewMonth(reqId, GetInt(doc, "y"), GetInt(doc, "m"), GetInt(doc, "d"));   // async, { ok, error, marked } 를 __hostReply(reqId, ...)로 회신
                        break;
                    }
                    case "netcusViewWeek":   // 인트라넷 주간보고에서 그 주 글의 보기 화면을 열어 보이기(읽기만, 주간 편집 화면의 [인트라넷에서 확인])
                    {
                        string reqId = GetStr(doc, "reqId");
                        _ = _netcus.ViewWeek(reqId, GetStr(doc, "sdate"), GetStr(doc, "edate"));   // async, { ok, error, marked } 를 __hostReply(reqId, ...)로 회신
                        break;
                    }
                    case "netcusWeeklyRangeRead":   // 주간보고 범위 읽기(Phase2) — 기간에 걸치는 netcus 주간보고들을 '읽기만' 해서 reqId로 회신
                    {
                        string reqId = GetStr(doc, "reqId"), from = GetStr(doc, "from"), to = GetStr(doc, "to");
                        _ = _netcus.WeeklyRangeRead(reqId, from, to);   // async — weeks 배열을 __hostReply(reqId, ...)로 회신
                        break;
                    }
                    case "netcusProbe":   // 주간보고 구조 캡처 창 열기(읽기 전용) — 가시 로그인 후 사용자가 HTML 저장
                        _ = _netcus.Probe();
                        break;

                    // ----- 이동 (부착 상태에서는 잠금) -----
                    case "dragbegin":
                        if (_settings.Pinned) break;
                        if (_maximized) RestoreUnderCursor(hwnd, GetInt(doc, "fxm"), GetInt(doc, "capw"));   // 최대화 중 끌면 평소 크기로 돌아와 커서 밑에 온다
                        GetWindowRect(hwnd, out _gestureRect);
                        break;
                    case "dragmove":
                        if (_settings.Pinned || _maximized) break;
                        SetWindowPos(hwnd, IntPtr.Zero,
                            _gestureRect.Left + GetInt(doc, "dx"), _gestureRect.Top + GetInt(doc, "dy"),
                            0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
                        break;
                    case "dragend":
                        if (!_settings.Pinned) SaveSettings();
                        break;
                    // ----- 리사이즈 (부착/플로팅 모두 가능) -----
                    case "resizebegin":
                        if (_maximized) break;   // 최대화 중에는 가장자리 크기 조절이 없다(웹도 손잡이를 숨긴다)
                        GetWindowRect(hwnd, out _gestureRect);
                        break;
                    case "resizemove":
                        if (_maximized) break;
                        {
                            var dpi = VisualTreeHelper.GetDpi(this);
                            int minW = (int)(MinWidth * dpi.DpiScaleX), minH = (int)(MinHeight * dpi.DpiScaleY);
                            int dx = GetInt(doc, "dx"), dy = GetInt(doc, "dy");
                            string edge = GetStr(doc, "edge");
                            if (string.IsNullOrEmpty(edge)) edge = "se";   // 구버전(그립=우하단) 호환
                            int left = _gestureRect.Left, top = _gestureRect.Top, right = _gestureRect.Right, bottom = _gestureRect.Bottom;
                            if (edge.Contains("e")) right = _gestureRect.Right + dx;   // 끄는 변만 이동(반대편 고정)
                            if (edge.Contains("w")) left  = _gestureRect.Left + dx;
                            if (edge.Contains("s")) bottom = _gestureRect.Bottom + dy;
                            if (edge.Contains("n")) top   = _gestureRect.Top + dy;
                            if (right - left < minW) { if (edge.Contains("w")) left = right - minW; else right = left + minW; }
                            if (bottom - top < minH) { if (edge.Contains("n")) top = bottom - minH; else bottom = top + minH; }
                            SetWindowPos(hwnd, IntPtr.Zero, left, top, right - left, bottom - top, SWP_NOZORDER | SWP_NOACTIVATE);
                        }
                        break;
                    case "resizeend":
                        if (!_maximized) SaveSettings();
                        break;

                    case "pickImportXml":   // 「XML 가져오기」 파일 선택 — 기본 폴더를 데이터 폴더로 연다.
                        //   ★ <input type=file> 을 쓰지 않는 이유: 그 대화상자의 시작 폴더를 웹이 정할 수
                        //     없다. 옮길 파일(%APPDATA%\TaskCalendar\data.xml)이 바로 거기 있는데,
                        //     사용자가 숨은 폴더 경로를 손으로 찾아 들어가야 한다면 이관을 안 하게 된다.
                        //     89명이 각자 통과해야 하는 문이라 그 마찰이 그대로 미이관자 수가 된다.
                    {
                        string reqId = GetStr(doc, "reqId");
                        PickImportXml(reqId);   // UI 스레드에서 모달 다이얼로그
                        break;
                    }
                    case "legacyXmlProbe":   // 이전 버전 기록 감지 — 데이터 폴더 *.xml 의 이름·크기·시각만(내용은 안 읽는다 · LegacyXmlProbe.cs)
                        ProbeLegacyXml(GetStr(doc, "reqId"));
                        break;
                    case "readLegacyXml":    // 감지한 파일 읽기 — 사용자가 「가져오기」를 누른 뒤에만 온다(회신은 pickImportXml 과 같다)
                        ReadLegacyXml(GetStr(doc, "reqId"), GetStr(doc, "name"));
                        break;
                    case "exportResearch":   // 과제 데이터 내보내기: 웹이 만든 캘린더 md 를 사용자가 고른 폴더로
                    {
                        //  2026-10-26 Git, SVN 삭제(docs/GIT-SVN-REMOVAL.md §3): 커밋 patch 는 더 만들지 않는다.
                        //    옛 웹이 gitRepo, gitAuthor, svnRepo, svnAuthor 를 함께 보내도 읽지 않는다.
                        string reqId = GetStr(doc, "reqId"), project = GetStr(doc, "project"), calendarMd = GetStr(doc, "calendarMd"),
                               from = GetStr(doc, "from"), to = GetStr(doc, "to");
                        RunResearchExport(reqId, project, calendarMd, from, to);
                        break;
                    }

                    case "exportProjectsXlsx":   // 사업부 과제목록(+발주처) → Excel(.xlsx) 2시트. 데이터는 웹(화면 필터 결과 + 활성 발주처)이 주고 호스트는 서식만 만든다.
                    {
                        string reqId = GetStr(doc, "reqId"), subtitle = GetStr(doc, "subtitle"), fileName = GetStr(doc, "fileName");
                        // doc는 이 메서드가 끝나면 dispose된다 → 백그라운드로 넘기기 전에 여기서 값(행)으로 확정한다.
                        var xrows = ReadProjectExportRows(doc);
                        var custRows = ReadCustomerExportRows(doc);
                        RunProjectsXlsxExport(DialogOwner(fromWin), reqId, subtitle, fileName, xrows, custRows);   // 관리 창이 물었으면 그 창 위에 뜬다
                        break;
                    }

                    case "openFolder":   // 내보내기 결과 폴더 다시 열기(자동 열기는 1회뿐 — 창을 닫았으면 되돌아갈 길이 없다)
                    {
                        OpenFolderSafe(GetStr(doc, "path"));
                        break;
                    }

                    case "openUrl":   // 메모 속 링크(2026-11-02). 기본 브라우저로 연다. http, https 절대 주소만(파일, 실행 경로는 버린다)
                    {
                        OpenUrlSafe(GetStr(doc, "url"));
                        string urq = GetStr(doc, "reqId");
                        if (urq.Length > 0) HostReply(urq, new { ok = true });   // 열람 창은 번호를 달아야 받아 준다. 기다리는 쪽을 풀어 준다
                        break;
                    }

                    case "openLogFolder":   // 문의 모달의 '로그 폴더 열기' — ★ 웹이 경로를 보내지 않는다(doc에서 아무것도 읽지 않음)
                    {
                        OpenLogFolder();    // 호스트 자신의 _dataDir/_logFile만 연다 → 웹발 문자열이 explorer 인자로 샐 표면이 0
                        break;
                    }

                    // ----- 과제 캘린더(docs/PROJECT-CALENDAR-PLAN.md §5.4): 메인 창 전용. 관리 창과 열람 창 허용 목록에 넣지 않는다 -----
                    //  회신은 ReplyOnUi(reqId)로 { ok, data?, error?: { kind, message } }. 판정과 SQL 은 ProjectCalendarDb 한 곳(ProjectCalendarHost.cs).
                    case "projectCalendarBootstrap":
                    case "projectCalendarLoad":
                    case "projectCalendarSave":
                    case "projectCalendarDelete":
                    case "projectCalendarChanges":
                    case "projectCalendarCopy":
                    case "projectCalendarMembers":
                    case "projectCalendarSearch":
                    case "projectCalendarPatch":
                    case "pcWatchList":
                    case "pcWatchAdd":
                    case "pcWatchRemove":
                    case "pcWatchCatalog":
                        _ = RunProjectCalendarAsync(cmd, GetStr(doc, "reqId"), raw);   // 원문을 넘긴다(doc 은 이 처리 뒤에 닫힌다)
                        break;

                    // ----- 사용 영상(docs/GUIDE-VIDEOS.md): 메인 창 전용. 관리 창과 열람 창 허용 목록에 넣지 않는다. 본문은 GuideHost.cs -----
                    case "guideManifest":
                    case "guideFetch":
                        _ = RunGuideAsync(cmd, GetStr(doc, "reqId"), GetStr(doc, "file"));
                        break;

                    // ----- 월간보고(docs/MONTHLY-REPORT-PLAN.md §6.3, §7.4): 메인 창 전용. 관리 창과 열람 창 허용 목록에 넣지 않는다 -----
                    //  본문은 MonthlyReportExport.cs(저장 창, 그림 명령 배선)와 ScheduleImageDb.cs(DB, PC 사본). 원문을 넘긴다(doc 은 이 처리 뒤에 닫힌다).
                    case "exportMonthlyDocx": RunMonthlyDocxExport(DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;
                    case "scheduleImageList": _ = RunScheduleImageAsync(cmd, DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;
                    case "scheduleImageAdd": _ = RunScheduleImageAsync(cmd, DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;
                    case "scheduleImageDelete": _ = RunScheduleImageAsync(cmd, DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;
                    case "scheduleImageMove": _ = RunScheduleImageAsync(cmd, DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;
                    case "scheduleImageThumb": _ = RunScheduleImageAsync(cmd, DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;
                    case "scheduleImagePreview": _ = RunScheduleImageAsync(cmd, DialogOwner(fromWin), GetStr(doc, "reqId"), raw); break;

                    case "menu": ShowSettingsMenu(); break;
                    case "pin": TogglePin(); break;
                    case "focus": ToggleFocusMode(); break;
                    case "winMinimize": MinimizeWindow(); break;          // 창 버튼(WINDOW-UI §1)
                    case "winMaximizeToggle": ToggleMaximize(); break;    // 창 버튼, 제목줄 빈 곳 두 번 누르기
                    case "hide": HideToTray(); break;   // 트레이 켜졌을 때만 HTML이 버튼 노출
                    case "close":
                        if (_settings.TrayEnabled) HideToTray();   // 트레이 사용 시 ✕ = 트레이로 숨김
                        else ExitApp();                            // 기본(트레이 미사용) = 종료
                        break;
                }
            }
            // ★ Debug 출력만이면 배포본에서는 아무 데도 안 남는다 — 위젯 로그에도 적는다(2026-09-10).
            catch (Exception ex) { Debug.WriteLine("웹 메시지 처리 오류: " + ex); Log("웹 메시지 처리 오류: " + ex.GetType().Name + " " + ex.Message); }
        }

        private void SendPinState()
        {
            try
            {
                _ = web.CoreWebView2?.ExecuteScriptAsync(
                    "window.__setPinned && window.__setPinned(" + (_settings.Pinned ? "true" : "false") + ")");
            }
            catch { }
        }

        //  (없앤 것) SaveData(string xml) — data.xml 원자 저장(tmp → File.Move).
        //    XML 저장 경로 폐기(2026-09-01)와 함께 사라졌다. 쓰기는 CalendarWriteDb 로만 간다.

        //  마지막으로 「가져오기」로 고른 파일의 **경로**(P1-8, 설계 §8).
        //  ★ 이 값은 **웹에 절대 나가지 않는다.** 파일창 회신은 지금도 내용만 준다 —
        //    경로가 웹으로 새면 "그 경로를 저장해 두자" 가 되고 data.xml 이 다시 출처가 된다.
        //    여기 두는 목적은 하나뿐이다: 이관이 **성공한 뒤** 그 파일을 개명해 두는 것.
        //  ★ pick 에서만 세팅하고, 개명을 시도한 즉시 null 로 되돌린다(RenameImportedSource).
        //    남겨 두면 다음 전량 교체(전체 초기화)가 엉뚱한 파일을 건드린다.
        private string? _lastImportPath;

        //  「XML 가져오기」 파일 선택 + 읽기. 회신: { ok, name, text, error }
        //    ★ 파일을 여기서 읽어 텍스트로 넘긴다 — 웹에 경로를 주지 않는다. 경로를 주면
        //      다음에 "그 경로를 저장해 두자" 가 되고, 그 순간 data.xml 이 다시 데이터 출처가 된다.
        //      한 번 고르고 한 번 읽는다. 그것이 이관이 일회성이라는 사실과도 맞는다.
        private void PickImportXml(string reqId)
        {
            try
            {
                var dlg = new Microsoft.Win32.OpenFileDialog
                {
                    Title = "XML 가져오기: 옮길 파일을 고르세요",
                    Filter = "캘린더 XML (*.xml)|*.xml|모든 파일 (*.*)|*.*",
                    CheckFileExists = true,
                    Multiselect = false,
                    //  ★ 기본 폴더 = 데이터 폴더. 옛 data.xml 이 여기 있다(개명해 뒀어도 같은 폴더다).
                    InitialDirectory = Directory.Exists(_dataDir) ? _dataDir : "",
                };
                _lastImportPath = null;   // 새 선택이 시작됐다 — 지난 선택의 흔적을 남기지 않는다
                if (dlg.ShowDialog(this) != true) { HostReply(reqId, new { ok = false, canceled = true }); return; }
                //  용량 상한 — 사용자가 엉뚱한 큰 파일을 골랐을 때 위젯이 굳지 않게 한다.
                var fi = new FileInfo(dlg.FileName);
                if (fi.Length > 64L * 1024 * 1024)
                {
                    HostReply(reqId, new { ok = false, error = "파일이 너무 큽니다(64MB 초과): " + fi.Name });
                    return;
                }
                string text = File.ReadAllText(dlg.FileName, Encoding.UTF8);
                _lastImportPath = dlg.FileName;   // 이관 성공 뒤 개명할 대상(P1-8). 실패·취소면 위에서 null 이다
                Log("가져오기 파일 선택: " + fi.Name + " (" + fi.Length + "B)");
                HostReply(reqId, new { ok = true, name = fi.Name, text });
            }
            catch (Exception ex)
            {
                Log("가져오기 파일 읽기 실패: " + ex.Message);
                HostReply(reqId, new { ok = false, error = ex.Message });
            }
        }

        // ============ 과제 데이터 내보내기 ============
        // 선택 과제 1개 + 기간의 캘린더 기록(md, 웹이 만든다)을 사용자가 고른 폴더로 내보낸다.
        // 폴더 선택(모달)은 UI 스레드에서 먼저, 파일 쓰기는 백그라운드 스레드(UI 비블로킹). 실적 정리 등에 LLM 입력으로 쓴다.
        //  2026-10-26 Git, SVN 삭제로 커밋 patch(git/, svn/ 폴더)는 없앴다. 남는 것은 calendar/캘린더.md 와 요약 파일이다.
        private void RunResearchExport(string reqId, string project, string calendarMd, string from, string to)
        {
            // 1) 저장 폴더 선택: UI 스레드(OnWebMessage에서 호출). 취소면 조용히 회신(오류 아님).
            string basePath;
            try
            {
                var dlg = new OpenFolderDialog { Title = "과제 데이터를 저장할 폴더 선택", Multiselect = false };
                if (dlg.ShowDialog(this) != true) { HostReply(reqId, new { ok = false, cancelled = true }); return; }
                basePath = dlg.FolderName;
            }
            catch (Exception ex) { HostReply(reqId, new { ok = false, error = ex.Message }); return; }

            // 2) 파일 쓰기는 백그라운드 스레드에서(IO, UI 비블로킹)
            _ = Task.Run(() =>
            {
                try
                {
                    string safe = SanitizeName(project);
                    string outDir = Path.Combine(basePath, $"과제데이터_{safe}_{from}_{to}");
                    Directory.CreateDirectory(Path.Combine(outDir, "calendar"));
                    // 캘린더 md(BOM 없는 UTF-8)
                    File.WriteAllText(Path.Combine(outDir, "calendar", "캘린더.md"), calendarMd ?? "", new UTF8Encoding(false));

                    // 내보내기 요약: 폴더에 남겨 무엇을 언제 뽑았는지 자명하게
                    var summary = new StringBuilder();
                    summary.Append("과제 데이터 내보내기 요약\n");
                    summary.Append("================================\n");
                    summary.Append("과제: ").Append(project).Append('\n');
                    summary.Append("기간: ").Append(from).Append(" ~ ").Append(to).Append('\n');
                    summary.Append("생성: ").Append(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")).Append('\n');
                    summary.Append('\n');
                    summary.Append("[캘린더] calendar/캘린더.md 생성\n");
                    File.WriteAllText(Path.Combine(outDir, "내보내기_요약.txt"), summary.ToString(), new UTF8Encoding(false));

                    // 편의: 결과 폴더 열기(실패해도 무시, 필수 아님)
                    try { Process.Start(new ProcessStartInfo { FileName = outDir, UseShellExecute = true }); } catch { }

                    //  백그라운드 스레드라 UI 스레드로 넘겨 회신한다(HostReply 를 여기서 부르면 웹뷰 접근이 스레드 오류로 묻혀 웹이 끝없이 기다렸다)
                    ReplyOnUi(reqId, new { ok = true, outPath = outDir, calendar = true });
                }
                catch (Exception ex) { ReplyOnUi(reqId, new { ok = false, error = ex.Message }); }
            });
        }

        // ============ 사업부 과제목록 → Excel(.xlsx) 추출 (P4) ============
        // 책임 분리: 웹 = '무엇을'(카탈로그 화면에 지금 보이는 필터 결과·정보줄) / 호스트 = '어떻게'(xlsx 바이트).
        // 호스트가 DB를 다시 읽지 않는 이유 — 화면과 파일이 어긋나면 "내가 본 것"이 아닌 장표가 나온다.
        // 읽기 산출물이라 관리자 인증은 걸지 않는다(뷰어도 뽑을 수 있다).
        //
        // ★ 장표 컬럼 정의의 단일 소스(템플릿 v2 — 자체 서식 확정, 2026-07-22 사용자 승인).
        //   Field = 웹이 보내는 행 객체의 키(웹은 값만 만들고 순서·제목·너비·정렬은 모른다).
        //   Field가 빈 문자열인 열 = 연번(No) — 호스트가 배열 순서로 채운다(화면 정렬 순서가 곧 연번).
        //     ★ 2026-10-26(PROJECT-ADMIN-UX §1.1): No 는 그 구분 안의 순서다(사업부 장표의 No). 웹이 행마다 싣는 no(화면의 No,
        //       거른 뒤에도 전체 목록 기준)가 1 이상의 정수면 그 값을 쓴다. 없으면 구분마다 1 부터 센다(행의 구분 sectionId,
        //       없으면 section 이름이 앞 행과 달라지면 1 로 돌아간다). 웹은 구분 묶음 순서대로 보낸다(offExportRows).
        //   '사용여부' 열은 두지 않는다 — LoadProjectsJsonAsync가 is_active=1만 읽어 숨김 행이 애초에 오지 않으므로
        //   전 행이 "사용"인 상수 열이 된다(장표에서 상수 열은 노이즈). 그 사실은 부제의 '숨김 과제 제외'가 담는다.
        private static readonly (string Header, string Field, double Width, XlsxWriter.Align Align, bool IsDate, bool Wrap)[] ProjectExportCols =
        {
            ("No",       "",             6,  XlsxWriter.Align.Center, false, false),
            ("구분",     "section",      12, XlsxWriter.Align.Center, false, false),
            ("발주처",   "customer",     18, XlsxWriter.Align.Left,   false, false),
            ("사업명",   "projectName",  40, XlsxWriter.Align.Left,   false, true),
            ("통상명칭", "commonName",   20, XlsxWriter.Align.Left,   false, false),
            ("계약명",   "contractName", 34, XlsxWriter.Align.Left,   false, true),   // 길고 덜 보는 열은 뒤로
            ("시작일",   "startDate",    12, XlsxWriter.Align.Center, true,  false),
            ("종료일",   "endDate",      12, XlsxWriter.Align.Center, true,  false),
            ("개발시작일", "devStartDate", 12, XlsxWriter.Align.Center, true,  false),   // 월간보고 과제 수행 기간의 시작(구조 17). 계약시작일과 별개
            ("개발종료일", "devEndDate",   12, XlsxWriter.Align.Center, true,  false),   // 계약종료일과 별개(개발 완료 목표·실제)
            ("상태",     "status",       14, XlsxWriter.Align.Center, false, false),
        };

        private const string ProjectExportTitle = "사업부 과제 목록";
        private const string ProjectExportSheet = "과제목록";
        private static readonly int ProjectExportStatusCol =
            Array.FindIndex(ProjectExportCols, c => c.Field == "status");   // 상태색 힌트를 붙일 열

        // 상태 → 강조색(도메인 지식). XlsxWriter는 '진행중이 초록'인 걸 모른다 — 힌트 키만 받는다.
        // 이 표에 없는 값(미정·빈값)은 힌트가 매칭되지 않아 기본(줄무늬) 스타일로 떨어진다.
        //   ★ 2026-10-15 — 기준은 상태 **번호**다(CODE-TABLE-IDS §3). 이름을 바꿔도 색이 따라간다.
        //     웹이 행마다 statusId 를 함께 보내고, 힌트 키는 StatusAccentKey 한 곳이 만든다.
        private static readonly Dictionary<int, XlsxWriter.Accent> ProjectStatusAccents = new Dictionary<int, XlsxWriter.Accent>
        {
            [CodeIds.StatusActive]    = new XlsxWriter.Accent("FFE8F3EC", "FF1E7A45"),   // 진행중(초록)
            [CodeIds.StatusDelivered] = new XlsxWriter.Accent("FFE9F0FA", "FF1F5FA8"),   // 1차 납품완료(파랑)
            [CodeIds.StatusEnded]     = new XlsxWriter.Accent("FFF0F1F3", "FF6B7280"),   // 종료(회색)
        };
        private static string StatusAccentKey(int statusId) =>
            "status:" + statusId.ToString(System.Globalization.CultureInfo.InvariantCulture);

        private static XlsxWriter.Col[] ProjectExportColDefs() =>
            ProjectExportCols.Select(c => new XlsxWriter.Col(c.Header, c.Width, c.Align, c.IsDate, c.Wrap)).ToArray();

        // 시트2 '발주처' — 이름만 관리하므로 2열(No·발주처). 더미 View_Customer(No+이름)와 같은 모양.
        private const string CustomerExportTitle = "발주처 목록";
        private const string CustomerExportSheet = "발주처";
        private static XlsxWriter.Col[] CustomerExportColDefs() => new[]
        {
            new XlsxWriter.Col("No", 6, XlsxWriter.Align.Center),
            new XlsxWriter.Col("발주처", 30, XlsxWriter.Align.Left),
        };

        // 웹이 보낸 활성 발주처 이름 배열(customers) → 이름·번호 행. 번호는 호스트가 배열 순서로 매긴다(웹이 이름순 정렬해 보냄).
        private static List<XlsxWriter.Row> ReadCustomerExportRows(JsonDocument doc)
        {
            var list = new List<XlsxWriter.Row>();
            if (!doc.RootElement.TryGetProperty("customers", out var arr) || arr.ValueKind != JsonValueKind.Array) return list;
            int no = 0;
            foreach (var v in arr.EnumerateArray())
            {
                if (v.ValueKind != JsonValueKind.String) continue;
                string name = (v.GetString() ?? "").Trim();
                if (name.Length == 0) continue;
                no++;
                list.Add(new XlsxWriter.Row(no.ToString(System.Globalization.CultureInfo.InvariantCulture), name));
            }
            return list;
        }

        // 엑셀 No: 웹이 실은 no(1 이상의 정수)가 있으면 그것, 없으면 구분마다 센 값(running).
        private static int ProjectExportNo(JsonElement r, int running) =>
            r.TryGetProperty("no", out var nv) && nv.ValueKind == JsonValueKind.Number && nv.TryGetInt32(out int n) && n >= 1 ? n : running;

        // 엑셀 No 의 묶음 열쇠: 구분 번호(sectionId)가 있으면 번호, 없으면 구분 이름(section). 둘 다 없으면 빈 묶음 하나.
        private static string ProjectExportGroupKey(JsonElement r)
        {
            if (r.TryGetProperty("sectionId", out var sid) && sid.ValueKind == JsonValueKind.Number && sid.TryGetInt32(out int n))
                return "#" + n.ToString(System.Globalization.CultureInfo.InvariantCulture);
            if (r.TryGetProperty("section", out var sn) && sn.ValueKind == JsonValueKind.String) return "@" + (sn.GetString() ?? "").Trim();
            return "";
        }

        // 웹이 보낸 rows(객체 배열)를 컬럼 순서의 문자열 배열로 확정. 없는 키/비문자열 값은 빈 문자열
        // (웹이 이미 정규화해 보내지만, 여기서도 "null" 문자열이 새지 않게 한 번 더 잠근다).
        private static List<XlsxWriter.Row> ReadProjectExportRows(JsonDocument doc)
        {
            var list = new List<XlsxWriter.Row>();
            if (!doc.RootElement.TryGetProperty("rows", out var arr) || arr.ValueKind != JsonValueKind.Array) return list;
            int no = 0;
            string? groupKey = null;
            foreach (var r in arr.EnumerateArray())
            {
                if (r.ValueKind != JsonValueKind.Object) continue;
                string key = ProjectExportGroupKey(r);
                if (!string.Equals(key, groupKey, StringComparison.Ordinal)) { groupKey = key; no = 0; }   // 구분이 바뀌면 No 를 1 부터
                no++;
                var cells = new string[ProjectExportCols.Length];
                for (int i = 0; i < ProjectExportCols.Length; i++)
                {
                    string field = ProjectExportCols[i].Field;
                    // WPF 파일이라 using System.Globalization을 들이지 않는다(Calendar 등 이름 충돌 여지) — 한 곳뿐이므로 전체 한정.
                    if (field.Length == 0) { cells[i] = ProjectExportNo(r, no).ToString(System.Globalization.CultureInfo.InvariantCulture); continue; }   // No = 구분 안 순서
                    cells[i] = r.TryGetProperty(field, out var v) && v.ValueKind == JsonValueKind.String
                        ? (v.GetString() ?? "") : "";
                }
                var row = new XlsxWriter.Row(cells);
                // 상태 **번호**를 스타일 힌트로 — 색 규칙(ProjectStatusAccents)은 이 파일에만 있다. 번호가 없으면(상태 없음) 힌트도 없다.
                if (ProjectExportStatusCol >= 0 && r.TryGetProperty("statusId", out var sid) &&
                    sid.ValueKind == JsonValueKind.Number && sid.TryGetInt32(out int stId) && stId > 0)
                    row.WithHint(ProjectExportStatusCol, StatusAccentKey(stId));
                list.Add(row);
            }
            return list;
        }

        // 저장 위치 선택(UI 스레드 모달) → 실제 쓰기는 백그라운드. 취소는 오류가 아니라 조용한 회신.
        // 2시트: ① 과제목록(부제=웹이 준 필터 요약) ② 발주처(마스터 전체 — 과제 필터와 무관하므로 부제에 '전체'로 명시).
        private void RunProjectsXlsxExport(Window owner, string reqId, string subtitle, string fileName,
            List<XlsxWriter.Row> rows, List<XlsxWriter.Row> customerRows)
        {
            string target;
            try
            {
                string suggest = SanitizeName(string.IsNullOrWhiteSpace(fileName)
                    ? "사업부_과제목록_" + DateTime.Now.ToString("yyyyMMdd") : fileName);
                if (!suggest.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase)) suggest += ".xlsx";
                var dlg = new SaveFileDialog
                {
                    Title = "사업부 과제목록을 저장할 위치 선택",
                    Filter = "Excel 통합 문서 (*.xlsx)|*.xlsx",
                    DefaultExt = "xlsx",
                    AddExtension = true,
                    OverwritePrompt = true,
                    FileName = suggest,
                };
                if (dlg.ShowDialog(owner) != true) { ReplyOnUi(reqId, new { ok = false, cancelled = true }); return; }
                target = dlg.FileName;
            }
            catch (Exception ex) { ReplyOnUi(reqId, new { ok = false, error = ex.Message }); return; }

            var xdoc = new XlsxWriter.Doc();
            foreach (var kv in ProjectStatusAccents) xdoc.Accents[StatusAccentKey(kv.Key)] = kv.Value;

            var sheets = new List<XlsxWriter.Sheet>
            {
                // 시트1 과제목록 — 여러 쪽으로 넘어갈 수 있어 헤더행 반복 인쇄 ON.
                new XlsxWriter.Sheet
                {
                    TabName = ProjectExportSheet, Title = ProjectExportTitle, Subtitle = subtitle ?? "",
                    Cols = ProjectExportColDefs(), Rows = rows, RepeatHeaderRow = true,
                },
            };
            // 시트2 발주처 — 발주처가 하나라도 있으면 추가(빈 시트로 혼동 방지). 작아서 1페이지 → 헤더 반복 불필요.
            if (customerRows != null && customerRows.Count > 0)
            {
                string custSubtitle = DateTime.Now.ToString("yyyy-MM-dd") + " 추출 · 전체 발주처 " + customerRows.Count + "개";
                sheets.Add(new XlsxWriter.Sheet
                {
                    TabName = CustomerExportSheet, Title = CustomerExportTitle, Subtitle = custSubtitle,
                    Cols = CustomerExportColDefs(), Rows = customerRows, RepeatHeaderRow = false,
                });
            }
            int count = rows.Count;
            _ = Task.Run(() =>
            {
                try
                {
                    XlsxWriter.Write(target, xdoc, sheets);
                    ReplyOnUi(reqId, new { ok = true, path = target, dir = Path.GetDirectoryName(target) ?? "", count });
                }
                catch (IOException)
                {
                    // 가장 흔한 실패 — Excel에서 같은 파일을 열어둔 채 덮어쓰기. 원인을 그대로 말해 준다.
                    ReplyOnUi(reqId, new { ok = false, error = "파일이 열려 있어 저장할 수 없습니다. Excel에서 닫고 다시 시도하세요." });
                }
                catch (UnauthorizedAccessException)
                {
                    ReplyOnUi(reqId, new { ok = false, error = "이 위치에 저장할 권한이 없습니다. 다른 폴더를 선택하세요." });
                }
                catch (Exception ex) { ReplyOnUi(reqId, new { ok = false, error = ex.Message }); }
            });
        }

        // HostReply(=window.__hostReply)를 UI 스레드에서 호출하도록 마샬. CoreWebView2는 스레드 친화성이 있어
        // 백그라운드에서 그대로 부르면 회신이 통째로 유실될 수 있다(JsCall과 같은 이유로 Dispatcher를 거친다).
        private void ReplyOnUi(string reqId, object payload)
        {
            var p = WithGate(payload);   // 관문 흐름 표시는 이 스레드에서 읽는다(Invoke 너머로 흐른다고 기대하지 않는다)
            try { Dispatcher.Invoke(() => HostReply(reqId, p)); }
            catch (Exception ex) { Log("ReplyOnUi 오류: " + ex.Message); }
        }

        // 폴더 열기 — 웹에서 온 문자열이므로 '실재하는 디렉터리'만 통과시킨다. UseShellExecute에 임의 문자열을
        // 그대로 넘기면 exe·URL 실행으로 새는 경로가 되므로, explorer.exe에 인자로만 건넨다.
        private void OpenUrlSafe(string url)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(url) || url.Length > 2048) return;
                if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var u)) return;
                if (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps) return;
                Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
                Log("openUrl " + u.Host);   // 주소 전체(키 값)는 남기지 않는다
            }
            catch (Exception ex) { Log("openUrl 실패: " + ex.Message); }
        }

        private static void OpenFolderSafe(string path)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(path)) return;
                var full = Path.GetFullPath(path);
                if (!Directory.Exists(full)) return;
                Process.Start(new ProcessStartInfo("explorer.exe", "\"" + full + "\"") { UseShellExecute = true });
            }
            catch { }
        }

        // 로그 폴더 열기(문의 모달) — OpenFolderSafe와 달리 **경로 인자를 받지 않는다**.
        // 웹은 { cmd:"openLogFolder" }만 보내고, 여는 대상은 이 클래스가 아는 _dataDir/_logFile뿐이다.
        // → 웹이 문자열을 못 넘기므로 explorer 인자 주입 표면이 아예 없다(openFolder는 '호스트가 준 경로만'
        //   되돌리는 규약이라 한 단계 더 방어가 필요했지만, 로그는 그럴 이유조차 없다).
        // 목적이 '이 파일을 첨부해 달라'이므로 파일이 있으면 /select 로 **선택된 채** 연다 — 폴더만 열면 또 찾아야 한다.
        private void OpenLogFolder()
        {
            try
            {
                if (string.IsNullOrWhiteSpace(_dataDir)) return;
                string dir = Path.GetFullPath(_dataDir);
                Directory.CreateDirectory(dir);   // 첫 실행 등으로 폴더가 없으면 만들고 연다(아무 반응 없는 실패 방지)
                string file = string.IsNullOrWhiteSpace(_logFile) ? "" : Path.GetFullPath(_logFile);
                if (file.Length > 0 && File.Exists(file))
                {
                    Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + file + "\"") { UseShellExecute = true });
                    return;
                }
                OpenFolderSafe(dir);   // 로그가 아직 없으면 폴더만 — 빈값·GetFullPath·존재확인 방어는 그쪽을 재사용
            }
            catch (Exception ex) { Log("로그 폴더 열기 실패: " + ex.Message); }
        }

        // 파일/폴더명 안전화 — Windows 금지문자(\ / : * ? " < > |)와 제어문자를 '_'로. 트림 후 비면 "과제".
        private static string SanitizeName(string s)
        {
            if (string.IsNullOrWhiteSpace(s)) return "과제";
            var sb = new StringBuilder(s.Length);
            foreach (char ch in s)
            {
                if (ch == '\\' || ch == '/' || ch == ':' || ch == '*' || ch == '?' || ch == '"' || ch == '<' || ch == '>' || ch == '|' || char.IsControl(ch))
                    sb.Append('_');
                else sb.Append(ch);
            }
            string r = sb.ToString().Trim();
            return r.Length == 0 ? "과제" : r;
        }

        // 결과를 window.__hostReply(reqId, payload) 로 전달 (UI 스레드에서 호출)
        private void HostReply(string reqId, object payload)
        {
            if (string.IsNullOrEmpty(reqId)) return;
            try
            {
                string json = JsonSerializer.Serialize(WithGate(payload));   // 관문이 막은 실패면 kind 'gate' 가 붙는다(GateHost)
                string call = "window.__hostReply(" + JsonSerializer.Serialize(reqId) + "," + json + ")";
                _ = ReplyCore(reqId)?.ExecuteScriptAsync(call);   // 머리 달린 번호면 그 창으로('pw:' 열람 창, 'aw:' 관리 창)
            }
            catch (Exception ex) { Log("HostReply 오류: " + ex.Message); }
        }

        // 메인 웹뷰로 임의 JS 실행(UI 스레드 마샬 + try/catch). netcus·리마인더·업데이트 통지 공유.
        private void JsCall(string js) { try { Dispatcher.Invoke(() => { try { _ = web.CoreWebView2?.ExecuteScriptAsync(js); } catch { } }); } catch { } }

        //  목록 갱신 알림(ADMIN-WINDOW §3). 메인 창과, 목록을 받는 종류의 창(관리 창)에 함께 민다(UI 스레드 마샬).
        //  관리 창에서 고친 과제, 발주처, 구분, 상태, 회의실이 메인 창 목록에 바로 반영되고, 메인 창이 읽어 온 목록도 관리 창에 간다.
        //  ★ 열람 창은 받지 않는다(이 목록을 쓰지 않는다). __projectSaved 는 보낸 창이 아니면 웹의 세대 가드가 무시한다.
        private void CatalogPush(string js)
        {
            try
            {
                Dispatcher.Invoke(() =>
                {
                    try { _ = web.CoreWebView2?.ExecuteScriptAsync(js); } catch { }
                    foreach (var w in _wins.Values.ToList())
                        if (w.Kind.GetsCatalog) { try { _ = w.Core?.ExecuteScriptAsync(js); } catch { } }
                });
            }
            catch { }
        }

        //  보고 알림(ATTENDANCE-PLAN §3.2): __netcusProgress, __netcusResult, __reportDailySaved.
        //  메인 창에 먼저 보내고, 근태 창이 떠 있으면 거기에도 보낸다(UI 스레드 마샬). 어느 창이 보낸 요청인지는 각 웹이 가린다.
        private void ReportPush(string js)
        {
            try
            {
                Dispatcher.Invoke(() =>
                {
                    try { _ = web.CoreWebView2?.ExecuteScriptAsync(js); } catch { }
                    try { _ = WinOf(WinKind.Attend)?.Core?.ExecuteScriptAsync(js); } catch { }
                });
            }
            catch { }
        }

        // ============ 과제 DB 연동 ============
        // 공식 과제(project, is_active=1)를 읽어 웹으로 넘긴다. 오프라인/실패면 ""를 넘기고, 웹은 폴백 없이 목록을 비운다(ADR-18).
        private async Task LoadProjectsToWebAsync()
        {
            string? json = await _projectDb.LoadProjectsJsonAsync();
            // null(연결/조회 실패) → "" 전달 → 웹 __applyProjects가 dbCatalog를 비우고 오프라인 안내를 띄운다
            CatalogPush("window.__applyProjects && window.__applyProjects(" + JsonSerializer.Serialize(json ?? "") + ")");
        }

        // 발주처 마스터 → 편집 폼 드롭다운. 실패면 ""(웹이 기존 목록의 distinct 발주처로 폴백).
        private async Task LoadCustomersToWebAsync()
        {
            string? json = await _projectDb.LoadCustomersJsonAsync();
            CatalogPush("window.__applyCustomers && window.__applyCustomers(" + JsonSerializer.Serialize(json ?? "") + ")");
        }

        // 쓰기 결과 통지(성공/실패 + 한국어 사유 + 소프트경고 여부). 웹 __projectSaved(ok, msg, needConfirm):
        //   needConfirm=true는 실패가 아니라 '비슷한 과제 확인 요청' — 웹이 confirmBox 후 confirm:true로 재전송한다.
        //   기존 2인자 호출부(setProjectActive)와의 정합: needConfirm 기본 false.
        private void ProjectSaved(bool ok, string msg, bool needConfirm = false) =>
            CatalogPush("window.__projectSaved && window.__projectSaved(" + (ok ? "true" : "false") + ","
                + JsonSerializer.Serialize(msg ?? "") + "," + (needConfirm ? "true" : "false") + ")");

        // 공식 과제 추가/수정 — 성공하면 곧바로 재조회해서 목록(dbCategories)까지 갱신한다(사용자가 새로고침을 누를 필요 없게).
        private async Task SaveProjectAsync(string uid, int sectionId, int customerId, string projectName,
            string contractName, string commonName, string startDate, string endDate, string devStartDate, string devEndDate, int statusId, string note, bool confirm,
            bool autoSub = false)
        {
            var (ok, msg, needConfirm) = await _projectDb.UpsertProjectAsync(uid, sectionId, customerId, projectName,
                contractName, commonName, startDate, endDate, devStartDate, devEndDate, statusId > 0 ? statusId : (int?)null, note: note, confirmSimilar: confirm);
            ProjectSaved(ok, msg, needConfirm);
            //  새 과제를 편집 폼으로 등록했으면(autoSub) 만든 사람의 캘린더(메인 창)에 자동으로 넣는다(만든 사람은 쓸 것). 저장은 관리 창에서
            //  하므로 메인 창에 대상을 알려 둔다. 바로 뒤의 목록 알림(__applyProjects)이 그 대상을 찾아 넣는다(같은 웹뷰라 순서가 지켜진다).
            //  ★ 폼이 아닌 saveProject(시험, 루프의 직접 전송)는 편입하지 않는다. 예전에도 편입은 폼의 저장(__offEdSubmit)에서만 났다.
            //    가리지 않으면 루프가 만든 과제마다 내 캘린더에 편입분이 쌓이고, 루프의 SQL 정리가 그 행을 앱 몰래 지워 다음 저장이 충돌한다.
            if (ok && autoSub && string.IsNullOrEmpty(uid))
                JsCall("window.__autoSubNext && window.__autoSubNext(" + JsonSerializer.Serialize(new { customerId, projectName }) + ")");
            if (ok) await LoadProjectsToWebAsync();
        }

        // 공식 과제 숨김(소프트삭제)/복구 — 성공 시 재조회하면 is_active=0인 행은 목록에서 사라진다.
        private async Task SetProjectActiveAsync(string uid, bool active)
        {
            var (ok, msg) = await _projectDb.SetProjectActiveAsync(uid, active);
            ProjectSaved(ok, msg);   // needConfirm 기본 false — 숨김/복구엔 소프트경고 없음
            if (ok) await LoadProjectsToWebAsync();
        }

        // 과제 순서 저장(PROJECT-ADMIN-UX §1.1). 회신 {ok, msg, stale, kind, error}: stale=true(kind "stale")는 그사이 다른 관리자가
        //   그 구분의 과제를 바꿔 받은 목록이 낡았다는 뜻이다(아무것도 쓰지 않았다). 그 밖의 실패는 kind "error" 이고 error 가 사용자 문장이다
        //   (msg 와 같은 글자). 성공이든 낡음이든 새 목록을 두 창에 다시 보낸다(__applyProjects). 웹은 따로 loadProjects 를 보내지 않아도 된다.
        private async Task RunReorderProjectsAsync(string reqId, int sectionId, List<string> uids)
        {
            var (ok, msg, stale) = await _projectDb.ReorderProjectsAsync(sectionId, uids);
            string kind = ok ? "" : stale ? "stale" : "error";
            ReplyOnUi(reqId, new { ok, msg, stale, kind, error = ok ? "" : msg });
            if (ok || stale) await LoadProjectsToWebAsync();
        }

        // ----- 발주처(customer) 관리 — 회신은 ReplyOnUi(=UI 스레드 마샬)로만. 재조회(loadProjects/loadCustomers)는
        //       웹이 성공 응답을 받고 스스로 트리거한다(웹=무엇을, 호스트=어떻게). -----
        private async Task RunAddCustomerAsync(string reqId, string name)
        {
            var (ok, msg) = await _projectDb.AddCustomerAsync(name);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunRenameCustomerAsync(string reqId, int customerId, string newName)
        {
            var (ok, msg) = await _projectDb.RenameCustomerAsync(customerId, newName);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunSetCustomerActiveAsync(string reqId, int customerId, bool active)
        {
            var (ok, msg) = await _projectDb.SetCustomerActiveAsync(customerId, active);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunCustomerRefCountAsync(string reqId, int customerId)
        {
            var (ok, count, msg) = await _projectDb.CountActiveProjectsByCustomerAsync(customerId);
            ReplyOnUi(reqId, new { ok, count, msg });
        }
        // list = JSON 배열 문자열(웹이 JSON.parse). __applyProjects와 같은 '문자열로 전달' 규약(이중 인코딩 회피).
        private async Task RunLoadCustomersFullAsync(string reqId)
        {
            string? json = await _projectDb.LoadCustomersFullJsonAsync();
            ReplyOnUi(reqId, json == null
                ? (object)new { ok = false, list = "", msg = "발주처 목록을 불러오지 못했습니다." }
                : new { ok = true, list = json, msg = "" });
        }

        // ----- 구분/상태 코드테이블 관리 — 발주처와 대칭. 회신은 ReplyOnUi. 재조회(loadCodes/loadProjects)는 웹이 트리거. -----
        // 드롭다운 소스(활성 코드값) — sections/statuses 두 배열 + 공용 회의실(rooms, SHARED-ROOMS)을 한 번에 __applyCodes로.
        //   실패는 각각 ""(웹이 그 목록만 지금 것을 그대로 둔다).
        private async Task LoadCodesToWebAsync()
        {
            string? sec = await _projectDb.LoadSectionCodesJsonAsync();
            string? st = await _projectDb.LoadStatusCodesJsonAsync();
            string? rooms = await _projectDb.LoadRoomsJsonAsync();
            CatalogPush("window.__applyCodes && window.__applyCodes("
                + JsonSerializer.Serialize(sec ?? "") + "," + JsonSerializer.Serialize(st ?? "") + "," + JsonSerializer.Serialize(rooms ?? "") + ")");
        }
        private async Task RunLoadCodesFullAsync(string reqId, string kind)
        {
            string? json = await _projectDb.LoadCodesFullJsonAsync(kind);
            ReplyOnUi(reqId, json == null
                ? (object)new { ok = false, list = "", msg = "목록을 불러오지 못했습니다." }
                : new { ok = true, list = json, msg = "" });
        }
        private async Task RunAddCodeAsync(string reqId, string kind, string name)
        {
            var (ok, msg) = await _projectDb.AddCodeAsync(kind, name);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunRenameCodeAsync(string reqId, string kind, int id, string newName)
        {
            var (ok, msg) = await _projectDb.RenameCodeAsync(kind, id, newName);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunSetCodeActiveAsync(string reqId, string kind, int id, bool active)
        {
            var (ok, msg) = await _projectDb.SetCodeActiveAsync(kind, id, active);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunReorderCodesAsync(string reqId, string kind, List<int> ids)
        {
            var (ok, msg) = await _projectDb.ReorderCodesAsync(kind, ids);
            ReplyOnUi(reqId, new { ok, msg });
        }
        private async Task RunCodeRefCountAsync(string reqId, string kind, int id)
        {
            var (ok, count, msg) = await _projectDb.CountActiveProjectsByCodeAsync(kind, id);
            ReplyOnUi(reqId, new { ok, count, msg });
        }

        // ----- 공용 회의실 관리(SHARED-ROOMS): 회신 {ok,msg,list}. list = 관리 화면 목록 JSON 문자열(쓰기 뒤에도 새로 읽어 싣는다).
        //   ★ 장소 칸(일반 사용자)의 목록 갱신은 웹이 성공 회신을 받고 loadCodes 로 스스로 한다(웹=무엇을, 호스트=어떻게).
        private async Task ReplyRoomsAsync(string reqId, bool ok, string msg)
        {
            string? json = await _projectDb.LoadRoomsFullJsonAsync();
            ReplyOnUi(reqId, new { ok, msg, list = json ?? "" });
        }
        private async Task RunRoomsFullAsync(string reqId)
        {
            string? json = await _projectDb.LoadRoomsFullJsonAsync();
            ReplyOnUi(reqId, json == null
                ? (object)new { ok = false, msg = "회의실 목록을 불러오지 못했습니다.", list = "" }
                : new { ok = true, msg = "", list = json });
        }
        private async Task RunRoomAddAsync(string reqId, string name)
        {
            var (ok, msg) = await _projectDb.AddRoomAsync(name);
            await ReplyRoomsAsync(reqId, ok, msg);
        }
        private async Task RunRoomRenameAsync(string reqId, int id, string newName)
        {
            var (ok, msg) = await _projectDb.RenameRoomAsync(id, newName);
            await ReplyRoomsAsync(reqId, ok, msg);
        }
        private async Task RunRoomDeleteAsync(string reqId, int id)
        {
            var (ok, msg) = await _projectDb.DeleteRoomAsync(id);
            await ReplyRoomsAsync(reqId, ok, msg);
        }
        private async Task RunRoomReorderAsync(string reqId, List<int> ids)
        {
            var (ok, msg) = await _projectDb.ReorderRoomsAsync(ids);
            await ReplyRoomsAsync(reqId, ok, msg);
        }

        // ============ 사용자 로그인(세션 유지) — USER-LOGIN §2.2 ============
        // 인증(정말 본인인가) = 회사 사이트(netcus) · 인가(이름·소속·권한) = 우리 DB(app_user).
        // 계약은 3개뿐이고 실패 code는 만들지 않는다 — 웹은 msg를 그대로 보여줄 뿐 분기하지 않는다.

        // 세션 → 웹 회신 payload. 비밀번호는 애초에 저장하지 않으므로 샐 것이 없다.
        // ★ 4개뿐이다(USER-LOGIN §3.3) — 권한(view_scope/edit_role)은 웹으로 내려보내지 않는다.
        //   권한은 '작업 요청 시점'에 DB 쓰기 관문(ProjectDb.OpenWriteAsync)이 판정한다.
        private static object UserPayload(UserSession s) => new
        {
            loginId = s.LoginId, name = s.Name, title = s.Title, orgUnit = s.OrgUnit,
        };

        // app_user 행 JSON → 필드 튜플. 행 없음("{}")이면 전부 빈 문자열로 나온다.
        // ★ edit_role은 여기서 읽지 않는다 — 로그인 시점의 권한을 캐시하지 않기 위해서다.
        //   등록 여부 판정은 name/org_unit으로 하고, is_active만 로그인 거부에 쓴다.
        private static (string name, string title, string orgUnit, int? isActive) ParseAppUser(string json)
        {
            try
            {
                using var d = JsonDocument.Parse(json);
                var r = d.RootElement;
                string S(string k) => r.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : "";
                int? act = r.TryGetProperty("is_active", out var a) && a.ValueKind == JsonValueKind.Number ? a.GetInt32() : (int?)null;
                return (S("name"), S("title"), S("org_unit"), act);
            }
            catch { return ("", "", "", null); }
        }

        // 부팅 세션 복원 — ★ 로컬 세션 파일(DPAPI)만 읽는다. netcus도 DB도 건드리지 않는다.
        // ★ 회신 뒤 app_user 백그라운드 재조회를 '하지 않는다'(USER-LOGIN §2.5): 그 30줄이 로그아웃과 경합해
        //   방금 삭제한 세션을 되살린 적이 있다. 이름·소속 변경은 다음 로그인에 반영되면 충분하다.
        //   재조회가 없으므로 세대 토큰·경합 방어도 필요 없다.
        private void RunUserSessionGet(string reqId)
        {
            UserSession? s = null;
            try { s = UserSession.Load(_dataDir, Log); }
            catch (Exception ex) { Log("사용자 세션 복원 예외(로그인 화면으로): " + ex.Message); }
            if (s == null) { HostReply(reqId, new { ok = false }); return; }
            Log("사용자 세션 복원: " + s.LoginId + " — netcus 접속 없음");
            HostReply(reqId, new { ok = true, user = UserPayload(s) });
        }

        // 로그인 — 인증(netcus) → 인가(app_user) → 저장 2개. ★ 비밀번호는 로그·회신·예외 메시지 어디에도 넣지 않는다.
        // 저장은 둘 다 성공해야 ok:true다. 하나라도 실패하면 둘 다 정리한다 — 반쪽 상태가 남으면
        // (세션만) 보고 전송이 깨지고 (자격만) 유령 상태가 된다.
        private async Task RunUserLoginAsync(string reqId, string id, string pw)
        {
            void Fail(string m) => ReplyOnUi(reqId, new { ok = false, msg = m });   // 실패 회신은 msg 하나뿐(code 없음)
            try
            {
                id = (id ?? "").Trim();
                pw = pw ?? "";
                if (id.Length == 0 || pw.Length == 0) { Fail("ID와 비밀번호를 입력하세요."); return; }
                // ★ 인증 시도 '전에' 진행 중 여부를 본다. 그냥 부르면 LoginVerify가 false를 돌려
                //   '다른 작업 중'이 'ID/비밀번호 오류'로 표시된다(이전 구현의 실제 결함).
                if (_netcus.IsBusy) { Fail("다른 회사 시스템 작업이 진행 중입니다. 잠시 후 다시 시도하세요."); return; }

                // ① 인증 — netcus 보호 페이지 도달로 판정(최소화·비활성 창).
                //    자격 불일치와 사내망 미연결을 구분할 신호가 없으므로 단정하지 않는다.
                if (!await _netcus.LoginVerify(id, pw)) { Fail("로그인하지 못했습니다. ID/비밀번호 또는 사내망 연결을 확인하세요."); return; }

                // ② 인가 — app_user 조회. null=연결 실패 / "{}"=미등록 / is_active=0 → 비활성.
                string? json;
                using (var cap = DbErrors.Capture())   // 원인 종류(kind)를 서명 변경 없이 받아 온다(DbErrors.Capture)
                {
                    json = await _projectDb.LoadAppUserJsonAsync(id);
                    if (json == null)
                    {
                        //  OFFLINE-RESILIENCE S2 — 「DB에 연결하지 못했습니다」를 원인 종류별로 가른다. 회신에 kind·detail.
                        string k = cap.HasError ? cap.Kind : DbErrorKind.Unknown;
                        string dm = k == DbErrorKind.Network ? "DB에 연결하지 못했습니다. 서버가 꺼져 있거나 네트워크 문제입니다."
                                  : k == DbErrorKind.Auth ? "DB 접근이 거부되었습니다. 관리자에게 문의하세요."
                                  : "DB에 연결하지 못했습니다.";
                        ReplyOnUi(reqId, new { ok = false, msg = dm, kind = k, detail = cap.Detail });
                        return;
                    }
                }
                var u = ParseAppUser(json);
                if (json.Trim() == "{}" || (u.name.Length == 0 && u.orgUnit.Length == 0))
                { Fail("사용자 정보가 등록되어 있지 않습니다. 관리자에게 문의하세요."); return; }
                if (u.isActive == 0) { Fail("비활성 처리된 계정입니다."); return; }

                // ③ 저장 2개 — 세션(신원) + netcus 자격(보고 전송이 valid:true를 보고 다시 묻지 않는다).
                //    둘 다 '되읽어 확인'된 경우에만 성공이고, 하나라도 실패하면 양쪽을 지운다(반쪽 상태 금지).
                const string SaveFail = "로그인 정보를 이 PC에 저장하지 못했습니다. 다시 시도하세요.";
                var fresh = new UserSession { LoginId = id, Name = u.name, Title = u.title, OrgUnit = u.orgUnit };
                var (sok, _) = UserSession.Save(_dataDir, id, u.name, u.title, u.orgUnit, Log);
                if (!sok) { UserSession.Clear(_dataDir, Log); _netcus.ClearCredsForLogout(); Fail(SaveFail); return; }
                var (cok, _) = _netcus.SaveCredsForLogin(id, pw);
                if (!cok) { UserSession.Clear(_dataDir, Log); _netcus.ClearCredsForLogout(); Fail(SaveFail); return; }

                Log("사용자 로그인 완료: " + id + " (" + u.name + " · " + u.orgUnit + ")");
                Dispatcher.Invoke(CloseSubWindows);   // 계정이 바뀌었다. 앞 계정으로 연 열람 창, 관리 창, 근태 창을 남기지 않는다
                ReplyOnUi(reqId, new { ok = true, user = UserPayload(fresh) });
            }
            catch (Exception ex)
            {
                // 어떤 예외에도 회신은 나가야 한다 — 회신이 없으면 게이트의 로그인 버튼이 영원히 '로그인 중…'에 갇힌다.
                // ex 전체(스택)는 로그로만, 회신 문구는 고정 — 예외 메시지에 입력값이 섞여 나가지 않게.
                Log("사용자 로그인 예외: " + ex);
                Fail("로그인 처리 중 오류가 발생했습니다.");
            }
        }

        // 로그아웃 — 세션과 netcus 자격을 함께 지운다. 둘 중 하나만 지우면 다음 시작에 되돌아오거나
        // 이름만 지워진 채 보고 전송이 계속 그 사람 자격으로 돈다.
        private void RunUserLogout(string reqId)
        {
            try
            {
                UserSession.Clear(_dataDir, Log);
                _netcus.ClearCredsForLogout();
                CloseSubWindows();   // 로그아웃하면 열람 창, 관리 창, 근태 창도 닫는다(WINDOW-UI §4, ADMIN-WINDOW §1, ATTENDANCE-PLAN §3.1)
                Log("사용자 로그아웃 — 세션·자격증명 삭제");
            }
            catch (Exception ex) { Log("사용자 로그아웃 예외: " + ex.Message); }
            HostReply(reqId, new { ok = true });
        }

        // 사용자 정보(권한) 조회 — 상단바 「사용자 정보」 모달이 열릴 때마다 부른다.
        // ★ 세션에는 권한이 없다(4필드뿐) — 그래서 DB를 다시 읽는다. 캐시하면 관리자가 역할을 바꾼 뒤
        //   화면이 낡은 값으로 거짓말을 한다.
        // ★ 읽기 경로다(ProjectDb.LoadUserInfoJsonAsync → OpenReadAsync). 쓰기 관문을 쓰면
        //   viewer 가 자기 권한을 확인조차 못 한다("권한을 보려면 먼저 권한이 있어야 한다"는 순환).
        // ★ 표시 전용이다 — 웹은 이 값으로 무엇도 막지 않는다. 실제 판정은 쓰기 요청 시점(USER-LOGIN §3.3).
        // async 이므로 회신은 UI 스레드로 마샬하는 ReplyOnUi 를 쓴다(RunUserLoginAsync 와 같은 경로).
        private async Task RunUserInfoGetAsync(string reqId)
        {
            try
            {
                UserSession? s = UserSession.Load(_dataDir, Log);
                if (s == null || s.LoginId.Length == 0)
                { ReplyOnUi(reqId, new { ok = false, msg = "로그인이 필요합니다." }); return; }

                string? json = await _projectDb.LoadUserInfoJsonAsync(s.LoginId);
                if (json == null)
                { ReplyOnUi(reqId, new { ok = false, msg = "서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요." }); return; }

                // Deserialize<JsonElement> 는 복제본을 돌려준다 — JsonDocument 수명에 묶이지 않아 회신에 그대로 실을 수 있다.
                var info = JsonSerializer.Deserialize<JsonElement>(json);
                bool found = info.TryGetProperty("found", out var f) && f.ValueKind == JsonValueKind.True;
                if (!found)
                { ReplyOnUi(reqId, new { ok = false, msg = "사용자 정보가 등록되어 있지 않습니다. 관리자에게 문의하세요." }); return; }

                ReplyOnUi(reqId, new { ok = true, info });
            }
            catch (Exception ex)
            {
                // 예외 원문(스택)은 로그에만 — 회신 문구는 고정이다. 내부 사정이 화면으로 새 나가면 안 된다.
                Log("사용자 정보 조회 예외: " + ex);
                ReplyOnUi(reqId, new { ok = false, msg = "사용자 정보를 확인하지 못했습니다." });
            }
        }

        // 구성원 조회 — 구성원 모달이 열릴 때마다 부른다(캐시 없음: 인사이동·권한변경이 낡은 채 남으면 화면이 거짓말을 한다).
        // ★ 범위 밖 사람은 payload 에 아예 담기지 않는다(ProjectDb 가 자른다) — 화면 필터로 가리면
        //   개발자도구로 전부 보인다. 조직 트리는 구조만 함께 보내고 범위 밖 노드는 allowed=false 로 표시한다.
        // ★ 읽기 경로다(ProjectDb.LoadMembersJsonAsync → OpenReadAsync). 쓰기 관문을 쓰면
        //   unit_tree 를 가진 viewer 전원이 명부를 못 본다 — 열람 권한과 편집 권한은 다른 축이다.
        // 회신 문구는 RunUserInfoGetAsync 와 같은 3분기다(세션 없음 / 연결 실패 / 미등록) — 사유가 다르면 대처도 다르다.
        //  타인 일정 조회(C4). 회신: { ok, allowed, categories, entries, error }
        //    ★ viewer 는 **세션에서** 읽는다(CurrentLoginId) — 웹이 준 값을 쓰지 않는다.
        //      그리고 CalendarDb 가 그 둘로 권한을 **다시** 판정한다. 여기서 한 번 더 거르지
        //      않는 이유는 판정을 두 곳에 두면 갈라지기 때문이다 — 한 곳(ProjectDb)에만 둔다.
        private async Task RunPeerScheduleAsync(string reqId, string targetLoginId)
        {
            string? me = CurrentLoginId();
            if (string.IsNullOrEmpty(me))
            {
                HostReply(reqId, new { ok = false, error = "로그인 정보가 없습니다. 다시 시작하세요" });
                return;
            }
            try
            {
                string? json = await new CalendarDb(Log).LoadPeerScheduleJsonAsync(me, targetLoginId);
                if (json == null) { HostReply(reqId, new { ok = false, error = "서버에서 일정을 받지 못했습니다" }); return; }
                //  ★ allowed:false 도 **성공 회신**이다 — 통신 실패와 권한 없음은 사용자에게 다른 사실이다.
                //    한 덩어리로 묶으면 화면이 "서버가 이상한가?" 와 "내가 볼 수 없는가?" 를 구분 못 한다.
                //  회신은 물은 창으로 간다(열람 창이면 'pw:' 번호다. ReplyCore).
                _ = ReplyCore(reqId)?.ExecuteScriptAsync(
                    "window.__hostReply(" + JsonSerializer.Serialize(reqId) + ", Object.assign({ok:true}, " + json + "))");
            }
            catch (Exception ex)
            {
                Log("타인 일정 조회 예외: " + ex.Message);
                HostReply(reqId, new { ok = false, error = ex.Message });
            }
        }

        // ============ 다른 사람 일정 보기 창(WINDOW-UI §4) ============
        //  메인 창의 입구(peerOpen)가 부른다. 창은 하나다: 없으면 만들어 띄우고, 있으면 앞으로 가져와(최소화면 되살려) 대상만 바꾼다.
        //  ★ 대상(loginId)과 표시 이름만 웹에서 받는다. 보는 사람(me)은 세션에서 읽는다. me 는 웹의 즐겨찾기 키와
        //    「나 자신 빼기」에만 쓰이고, 권한 판정은 열람 창이 보내는 peerSchedule 마다 RunPeerScheduleAsync 가 세션으로 다시 한다.
        private void OpenPeerWindow(string loginId, string name)
        {
            loginId = (loginId ?? "").Trim();
            if (loginId.Length == 0) return;
            UserSession? s = null;
            try { s = UserSession.Load(_dataDir, Log); } catch { }
            if (s == null || s.LoginId.Length == 0) { Log("열람 창: 로그인 정보가 없어 열지 않음"); return; }
            string json = JsonSerializer.Serialize(new { loginId, name = name ?? "", me = UserPayload(s) });
            ShowWin(WinKind.Peer, json);
        }

        //  그 종류의 창을 띄운다. 창은 종류마다 하나다: 없으면 만들어 띄우고, 있으면 앞으로 가져와(최소화면 되살려, 숨겨 둔 근태 창이면 보여) 대상만 바꾼다.
        //  ★ 만들기, 보이기, 대상 넣기가 던지면 로그를 남기고 그 창을 버린다(다음 열기 때 새로 만든다). 메인 창은 영향이 없다.
        //  열기 시각(요청, 보임, 화면 준비)은 widget.log 에 ms 와 함께 남긴다(첫 열기와 다시 열기 비교, TraceOpenReady).
        private readonly Dictionary<WinKind, (long t0, bool first)> _openTrace = new();

        private AppWindow? ShowWin(WinKind k, string json)
        {
            if (_cwvEnv == null || _appDir == null) { Log(k.Name + ": WebView2 환경이나 가상 호스트가 없어 열지 않음"); return null; }
            var w = WinOf(k);
            //  숨겨 둔 창을 믿을 수 없으면(화면 엔진이 없다, 숨긴 채 준비가 풀렸다) 버리고 새로 만든다(WINDOW-INPAGE §4).
            if (w != null && k.ReuseOnClose && (w.Core == null || (!w.IsVisible && !w.IsReady)))
            {
                Log(k.Name + " 숨겨 둔 창을 쓸 수 없어 버림");
                _wins.Remove(k);
                ForgetWinReqs(k);
                try { w.CloseNow(); } catch { }
                w = null;
            }
            bool first = w == null;
            long t0 = Environment.TickCount64;
            _openTrace[k] = (t0, first);
            Log($"{k.Name} 열기 요청 ({(first ? "첫 열기" : "다시 열기")})");
            try
            {
                if (w == null)
                {
                    var (r, max) = WinStartBounds(k);
                    var made = new AppWindow(this, k, _cwvEnv, _appDir, r, max, _remTheme == "dark");
                    made.Closed += (_, _) => { if (ReferenceEquals(WinOf(k), made)) _wins.Remove(k); ForgetWinReqs(k); };
                    _wins[k] = made;
                    w = made;
                    made.Show();
                    Log($"{k.Name} 열기 ({r.Left:0},{r.Top:0} {r.Width:0}x{r.Height:0}{(max ? " 최대화" : "")})");
                }
                w.ShowTarget(json);
                w.BringToFront();   // 맨 앞에 띄우기 중이면 이 창도 맨 위 띠에 둔다(BringToFront 가 FrontActive 를 본다)
                if (k.ReuseOnClose) Log($"{k.Name} 보임 ({(first ? "첫 열기" : "다시 열기")}) +{Environment.TickCount64 - t0}ms");
                return w;
            }
            catch (Exception ex)
            {
                Log(k.Name + " 열기 실패, 창을 버림: " + ex.Message);
                _openTrace.Remove(k);
                if (w != null)
                {
                    if (ReferenceEquals(WinOf(k), w)) _wins.Remove(k);
                    ForgetWinReqs(k);
                    try { w.CloseNow(); } catch { }
                }
                return null;
            }
        }

        //  대상이 웹에 들어갔다(AppWindow.PushAsync). 요청부터의 ms 를 남긴다. 근태 창은 "근태 화면 준비", 그 밖은 "<창 이름> 화면 준비".
        internal void TraceOpenReady(WinKind k)
        {
            if (!_openTrace.Remove(k, out var t)) return;
            string label = k == WinKind.Attend ? "근태 화면 준비" : k.Name + " 화면 준비";
            Log($"{label} ({(t.first ? "첫 열기" : "다시 열기")}) +{Environment.TickCount64 - t.t0}ms");
        }

        //  AppWindow 가 숨겨졌다(ReuseOnClose). 그 창에 갈 회신은 이제 없다. 창은 _wins 에 남는다(다시 열 때 쓴다).
        internal void WinHidden(WinKind k)
        {
            ForgetWinReqs(k);
            Log(k.Name + " 숨김");
        }

        // ============ 관리 창(ADMIN-WINDOW) ============
        //  메인 창의 ⚙ 관리(⋯ 메뉴)와 내 과제의 "공식 과제 편집은 관리에서" 링크가 부른다(adminOpen). 창은 하나다.
        //  - 이미 열려 있으면 앞으로 가져오고 고른 항목만 넘긴다(다시 묻지 않는다, §2.3). 항목이 없으면 보던 항목 그대로다.
        //  - 새로 열 때는 세션의 사람이 관리자인지 DB 에서 읽어 본다(읽기 경로, 열 때마다 새로). 아니면 열지 않고 거절을 회신한다.
        //  ★ 이 판정은 창을 열지만 정한다. 관리 화면의 조회와 쓰기는 지금처럼 요청마다 ProjectDb.OpenAdminAsync 가 판정한다.
        //  ★ 대상(item, me)만 넘긴다. 권한은 웹으로 내려보내지 않는다(관리 창의 허브는 지금처럼 userInfoGet 으로 틀을 열지 정한다).
        private bool _adminOpening;   // DB 확인 중(두 번 눌러도 창은 하나)
        private async Task OpenAdminWindowAsync(string reqId, string item)
        {
            item = (item ?? "").Trim();
            if (item.Length > 32 || !item.All(c => c is >= 'a' and <= 'z')) item = "";   // 항목 id 는 소문자 몇 글자다(웹의 AH_ITEMS)
            UserSession? s = null;
            try { s = UserSession.Load(_dataDir, Log); } catch { }
            if (s == null || s.LoginId.Length == 0) { ReplyOnUi(reqId, new { ok = false, msg = "로그인이 필요합니다." }); return; }
            if (WinOf(WinKind.Admin) != null)
            {
                ShowWin(WinKind.Admin, AdminTargetJson(item, s));
                ReplyOnUi(reqId, new { ok = true });
                return;
            }
            if (_adminOpening) { ReplyOnUi(reqId, new { ok = true }); return; }
            _adminOpening = true;
            bool? admin;
            try { admin = AdminFromUserInfo(await _projectDb.LoadUserInfoJsonAsync(s.LoginId)); }
            catch (Exception ex) { Log("관리 창: 관리자 확인 예외: " + ex.Message); admin = null; }
            finally { _adminOpening = false; }
            if (admin == null) { ReplyOnUi(reqId, new { ok = false, msg = "서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요." }); return; }
            if (admin == false)
            {
                Log("관리 창: 관리자가 아니라 열지 않음(" + s.LoginId + ")");
                ReplyOnUi(reqId, new { ok = false, admin = false, msg = "관리자만 사용할 수 있습니다" });
                return;
            }
            //  기다리는 사이 로그아웃했거나 계정이 바뀌었으면 열지 않는다(앞 계정으로 확인한 결과다).
            UserSession? now = null;
            try { now = UserSession.Load(_dataDir, Log); } catch { }
            if (now == null || now.LoginId != s.LoginId) { ReplyOnUi(reqId, new { ok = false, msg = "로그인이 바뀌어 열지 않았습니다." }); return; }
            Dispatcher.Invoke(() => ShowWin(WinKind.Admin, AdminTargetJson(item, now)));
            ReplyOnUi(reqId, new { ok = true });
        }

        private static string AdminTargetJson(string item, UserSession s) => JsonSerializer.Serialize(new { item, me = UserPayload(s) });

        // ============ 근태 창(ATTENDANCE-PLAN §3) ============
        //  메인 창의 근태 달력이 부른다(attendOpen). 창은 하나다: 없으면 만들어 띄우고, 있으면 대상만 바꿔 앞으로 가져온다(ShowWin).
        //  ★ payload 는 메인 창이 자기 달력에서 만든 것을 그대로 넘긴다(근태 창은 내 달력을 읽지 않는다). 객체가 아니면 열지 않는다.
        //    DB 를 읽는 것(reportDailyList)과 보내는 것(netcusSubmit)은 요청마다 세션의 사람으로 하므로 payload 의 me 를 믿지 않는다.
        private void OpenAttendWindow(string reqId, JsonDocument doc)
        {
            if (!doc.RootElement.TryGetProperty("payload", out var p) || p.ValueKind != JsonValueKind.Object)
            { HostReply(reqId, new { ok = false, error = "열 날짜 정보가 없습니다." }); return; }
            UserSession? s = null;
            try { s = UserSession.Load(_dataDir, Log); } catch { }
            if (s == null || s.LoginId.Length == 0) { HostReply(reqId, new { ok = false, error = "로그인이 필요합니다." }); return; }
            var w = ShowWin(WinKind.Attend, p.GetRawText());
            HostReply(reqId, w != null ? new { ok = true, error = "" } : new { ok = false, error = "근태 창을 열지 못했습니다." });
        }

        //  근태 창의 날짜 이동을 메인 창에 넘긴다. 날짜는 'YYYY-MM-DD' 만 받는다(그 밖은 버린다). 인자는 JSON 으로 싣는다.
        private void AttendNavToMain(string date, bool refresh)
        {
            if (!ReportDb.TryParseYmd(date, out _)) { Log("근태 창 날짜 이동 거부: 날짜 형식이 아님"); return; }
            JsCall("window.__attendNavFromWin && window.__attendNavFromWin(" + JsonSerializer.Serialize(date) + "," + (refresh ? "true" : "false") + ")");
        }

        //  근태 창의 새 과제 만들기(결정 12): 메인 창을 앞으로 가져오고 과제 창을 연다. 인자는 없다(근태 창이 보낸 값을 싣지 않는다).
        //    만든 과제는 근태 창이 다시 앞으로 올 때(__attendWinActivated, attendNav refresh) 새 payload 의 과제 목록으로 들어간다.
        private void AttendCatNewToMain()
        {
            SummonToFront();
            JsCall("window.__attendCatNew && window.__attendCatNew()");
        }

        //  가져오기 중계 1(근태 창 → 메인 창). 날짜는 'YYYY-MM-DD' 만 받고 JSON 인자로 싣는다.
        private void AttendSourceToMain(string date)
        {
            if (!ReportDb.TryParseYmd(date, out _)) { Log("근태 창 가져오기 거부: 날짜 형식이 아님"); return; }
            JsCall("window.__attendSourceFor && window.__attendSourceFor(" + JsonSerializer.Serialize(date) + ")");
        }

        //  가져오기 중계 2(메인 창 → 근태 창). 날짜를 다시 확인하고 source 가 객체일 때만 {date, source} 를 JSON 으로 다시 써서 넘긴다
        //  (받은 글자를 그대로 이어 붙이지 않는다). 근태 창이 없으면 버린다.
        private void AttendSourceToWin(JsonDocument doc)
        {
            string date = GetStr(doc, "date");
            if (!ReportDb.TryParseYmd(date, out _)) { Log("근태 창 가져오기 회신 거부: 날짜 형식이 아님"); return; }
            if (!doc.RootElement.TryGetProperty("source", out var src) || src.ValueKind != JsonValueKind.Object) return;
            var core = WinOf(WinKind.Attend)?.Core;
            if (core == null) return;
            string js = "window.__attendSource && window.__attendSource(" + JsonSerializer.Serialize(new { date, source = src }) + ")";
            try { _ = core.ExecuteScriptAsync(js); } catch { }
        }

        //  그 기간에 이 앱으로 보낸 일간 보고 목록. 사람은 세션에서 읽는다(웹이 정하지 않는다).
        //  기간은 'YYYY-MM-DD' 두 개이고 ReportDb.ListMaxDays 일까지다. DB 는 UI 스레드 밖에서 읽고 회신은 ReplyOnUi 로 한다.
        //  회신: { ok:true, rows:[{date, status, overtime, content, sentAt, (detail 이면) memo, lines}] } | { ok:false, error }
        //    detail 은 ReportDb.ListDailyAsync 주석(memo NULL = 옛 보고, lines = [{catUid, projectUid, name, hours, body}]).
        private async Task RunReportDailyListAsync(string reqId, string from, string to, bool withLines = false)
        {
            if (!ReportDb.TryParseYmd(from, out var f) || !ReportDb.TryParseYmd(to, out var t) || f > t)
            { ReplyOnUi(reqId, new { ok = false, error = "기간이 올바르지 않습니다." }); return; }
            if ((t - f).TotalDays > ReportDb.ListMaxDays)
            { ReplyOnUi(reqId, new { ok = false, error = "기간은 " + ReportDb.ListMaxDays + "일까지 읽을 수 있습니다." }); return; }
            string? loginId = CurrentLoginId();
            if (string.IsNullOrEmpty(loginId)) { ReplyOnUi(reqId, new { ok = false, error = "로그인이 필요합니다." }); return; }
            try
            {
                var db = new ReportDb(Log);
                var rows = await Task.Run(() => db.ListDailyAsync(loginId, f, t, withLines));
                if (rows == null) { ReplyOnUi(reqId, new { ok = false, error = "보고 기록을 불러오지 못했습니다." }); return; }
                ReplyOnUi(reqId, new { ok = true, rows });
            }
            catch (Exception ex)
            {
                Log("보고 기록 목록 예외: " + ex.Message);
                ReplyOnUi(reqId, new { ok = false, error = "보고 기록을 불러오지 못했습니다." });
            }
        }

        //  공식 과제로 연결할 때 보고 공수 줄 옮기기(구조 22, docs/DB-V22-REPORT-HOURS.md 앱 변경 6). 웹 runRelink 이 과제마다 먼저 부르고, 성공한 과제만 일정과 할 일을 옮긴다.
        //    catId = 옛 개인 과제 id, projectUid = 공식 과제 uid. 사람은 세션에서 읽는다. 옮기는 동안 보고 보내기를 막는다(_reportRelinkBusy).
        //    회신: { ok:true, daily, weekly } | { ok:false, error }. 실패면 웹은 옛 과제를 지우지 않는다.
        private bool _reportRelinkBusy;
        //  보고 기록 DB 저장(일간, 주간과 그 10, 30, 60초 재시도)이 진행 중인 수. 주간 재시도는 _netcus 가 풀린 뒤에도 백그라운드에서 돈다.
        //  그 사이에 공수 옮기기가 돌면 옮긴 뒤에 옛 과제 id 줄이 다시 써질 수 있어 0 보다 크면 연결을 막는다(Interlocked 로만 바꾼다).
        private int _reportSavesPending;
        internal const string ReportSavingMsg = "보고 기록을 저장하는 중입니다. 잠시 뒤 다시 연결해 주세요.";
        internal const string RelinkBusyMsg = "공식 과제 연결 중입니다. 끝난 뒤 다시 보내세요.";
        //  연결 중이면 보내기를 막고 두 창에 실패를 알린다. 막았으면 true.
        private bool RelinkBlocksSend()
        {
            if (!_reportRelinkBusy) return false;
            ReportPush("window.__netcusResult && window.__netcusResult(false," + JsonSerializer.Serialize(RelinkBusyMsg) + ")");
            return true;
        }
        private async Task RunReportRelinkAsync(string reqId, string catId, string projectUid)
        {
            string? loginId = CurrentLoginId();
            if (string.IsNullOrEmpty(loginId)) { ReplyOnUi(reqId, new { ok = false, error = "로그인이 필요합니다." }); return; }
            if (_reportRelinkBusy || _netcus.IsBusy) { ReplyOnUi(reqId, new { ok = false, error = "보고를 보내는 중입니다. 끝난 뒤 다시 연결하세요." }); return; }
            if (System.Threading.Volatile.Read(ref _reportSavesPending) > 0) { ReplyOnUi(reqId, new { ok = false, error = ReportSavingMsg }); return; }
            _reportRelinkBusy = true;
            try
            {
                var db = new ReportDb(Log);
                var (ok, msg, daily, weekly) = await Task.Run(() => db.RelinkHoursAsync(loginId, catId, projectUid));
                if (ok) ReplyOnUi(reqId, new { ok = true, daily, weekly });
                else ReplyOnUi(reqId, new { ok = false, error = msg });
            }
            catch (Exception ex)
            {
                Log("공수 옮기기 예외: " + ex.Message);
                ReplyOnUi(reqId, new { ok = false, error = ReportDb.RelinkFailMsg });
            }
            finally { _reportRelinkBusy = false; }
        }

        //  그 기간에 이 앱으로 작성한 주간보고 목록(결정 13, ATTENDANCE-PLAN §13.3). 일간 목록(RunReportDailyListAsync)과 같은 틀이다:
        //  사람은 세션에서 읽고(웹이 정하지 않는다), 기간은 'YYYY-MM-DD' 두 개에 ReportDb.ListMaxDays 일까지, 회신은 ReplyOnUi.
        //  기간은 period_start(월요일) 기준이고 period_end 는 토요일이다(회사 보고 기간 월~토, 웹이 준 sdate, edate 를 그대로 쓴다). 회신: { ok:true, rows:[{periodStart, periodEnd, subject, content, endwork, plan, meeting, composedAt}] } | { ok:false, error }
        private async Task RunReportWeeklyListAsync(string reqId, string from, string to)
        {
            if (!ReportDb.TryParseYmd(from, out var f) || !ReportDb.TryParseYmd(to, out var t) || f > t)
            { ReplyOnUi(reqId, new { ok = false, error = "기간이 올바르지 않습니다." }); return; }
            if ((t - f).TotalDays > ReportDb.ListMaxDays)
            { ReplyOnUi(reqId, new { ok = false, error = "기간은 " + ReportDb.ListMaxDays + "일까지 읽을 수 있습니다." }); return; }
            string? loginId = CurrentLoginId();
            if (string.IsNullOrEmpty(loginId)) { ReplyOnUi(reqId, new { ok = false, error = "로그인이 필요합니다." }); return; }
            try
            {
                var db = new ReportDb(Log);
                var rows = await Task.Run(() => db.ListWeeklyAsync(loginId, f, t));
                if (rows == null) { ReplyOnUi(reqId, new { ok = false, error = "주간보고 기록을 불러오지 못했습니다." }); return; }
                ReplyOnUi(reqId, new { ok = true, rows });
            }
            catch (Exception ex)
            {
                Log("주간보고 목록 예외: " + ex.Message);
                ReplyOnUi(reqId, new { ok = false, error = "주간보고 기록을 불러오지 못했습니다." });
            }
        }

        //  userInfoGet 과 같은 읽기(LoadUserInfoJsonAsync)의 결과로 관리자인지. 웹의 ahProbe 와 같은 규칙이다
        //  (edit_role 이 admin 이고 is_active 가 0 이 아니다. is_active 가 비어 있으면 재직으로 본다). 읽지 못했으면 null.
        internal static bool? AdminFromUserInfo(string? json)
        {
            if (json == null) return null;
            try
            {
                using var d = JsonDocument.Parse(json);
                var r = d.RootElement;
                if (!(r.TryGetProperty("found", out var f) && f.ValueKind == JsonValueKind.True)) return false;
                string role = r.TryGetProperty("edit_role", out var er) && er.ValueKind == JsonValueKind.String ? (er.GetString() ?? "").Trim() : "";
                bool active = !(r.TryGetProperty("is_active", out var ia) && ia.ValueKind == JsonValueKind.Number && ia.TryGetDouble(out var n) && n == 0);
                return role == "admin" && active;
            }
            catch { return null; }
        }

        //  메인 창이 맨 앞에 떠 있는지. 따로 뜨는 창이 앞으로 올 때 자기 Topmost 를 여기에 맞춘다.
        internal bool FrontActive => _focusMode;

        //  맨 앞에 띄우기를 켜고 끌 때 따로 뜨는 창(열람 창, 관리 창)의 Topmost 를 함께 맞춘다. 메인 창만 Topmost 면 그 창들은
        //  메인 창 뒤에 깔리고, 끈 뒤에도 Topmost 로 남으면 다른 창들을 계속 가린다.
        private void SyncWinTopmost()
        {
            foreach (var w in _wins.Values.ToList())
            {
                try { w.Topmost = _focusMode; }
                catch (Exception ex) { Log(w.Kind.Name + " 맨 앞 맞추기 오류: " + ex.Message); }
            }
        }

        //  앱 종료, 로그아웃, 계정 바뀜. 따로 뜨는 창을 모두 묻지 않고 진짜로 닫는다(숨겨 둔 근태 창도 _wins 에 있으므로 함께 닫힌다, WINDOW-INPAGE §4).
        //  닫히면서 자리를 남긴다(AppWindow.Closing 이 RememberWinBounds 를 부른다).
        //  메인 창을 트레이로 숨기는 것과는 무관하다(거기서는 부르지 않는다).
        private void CloseSubWindows()
        {
            var all = _wins.ToList();
            _wins.Clear();
            foreach (var kv in all)
            {
                ForgetWinReqs(kv.Key);   // 그 창에 갈 회신은 이제 없다
                try { kv.Value.CloseNow(); } catch (Exception ex) { Log(kv.Key.Name + " 닫기 오류: " + ex.Message); }
            }
        }

        //  AppWindow 가 닫힐 때 부른다. 자리는 종류마다 PC 에 하나(_settings.Peer, _settings.Admin)다.
        internal void RememberWinBounds(WinKind k, Rect r, bool maximized)
        {
            if (r.IsEmpty || double.IsNaN(r.Width) || r.Width < k.MinWidth || r.Height < k.MinHeight) return;
            k.SetBounds(_settings, new PeerWindowBounds { Left = r.Left, Top = r.Top, Width = r.Width, Height = r.Height, Maximized = maximized });
            SaveSettings();
        }

        internal void WinLog(string msg) => Log(msg);

        //  처음 열 때의 자리. 저장값이 있으면 그것을 지금 화면에 맞추고(FitWinRect), 없으면 메인 창이 있는 모니터 가운데에
        //  그 종류의 기본 크기(열람 창 1400x900, 관리 창 1200x800. 작업 영역의 90% 를 넘지 않게)로 연다. 좌표는 WPF DIP 다.
        private (Rect rect, bool maximized) WinStartBounds(WinKind k)
        {
            var dpi = VisualTreeHelper.GetDpi(this);
            double sx = dpi.DpiScaleX > 0 ? dpi.DpiScaleX : 1, sy = dpi.DpiScaleY > 0 ? dpi.DpiScaleY : 1;
            Rect Dip(System.Drawing.Rectangle p) => new Rect(p.Left / sx, p.Top / sy, p.Width / sx, p.Height / sy);
            var works = System.Windows.Forms.Screen.AllScreens.Select(sc => Dip(sc.WorkingArea)).ToList();
            var hwnd = new WindowInteropHelper(this).Handle;
            Rect home = hwnd != IntPtr.Zero ? Dip(System.Windows.Forms.Screen.FromHandle(hwnd).WorkingArea) : SystemParameters.WorkArea;
            var virt = new Rect(SystemParameters.VirtualScreenLeft, SystemParameters.VirtualScreenTop,
                                SystemParameters.VirtualScreenWidth, SystemParameters.VirtualScreenHeight);
            var p = k.GetBounds(_settings);
            Rect saved = p == null ? Rect.Empty : new Rect(p.Left, p.Top, Math.Max(0, p.Width), Math.Max(0, p.Height));
            return (FitWinRect(saved, virt, works, home, SystemParameters.WorkArea, k.MinWidth, k.MinHeight, k.DefaultWidth, k.DefaultHeight), p != null && p.Maximized);
        }

        //  따로 뜨는 창 자리 맞추기(순수 함수). saved 가 비었거나 최소 크기(minW x minH)보다 작으면 home(메인 창 모니터) 가운데
        //  기본 크기(defW x defH, 작업 영역의 90% 이하). saved 의 제목줄이 어느 모니터 작업 영역에도 걸치지 않으면(그 모니터를 뺐다)
        //  주 모니터(primary) 가운데로 끌어온다. 그 밖에는 크기를 가상 화면 안으로 줄이고 위치를 가상 화면 안으로 당긴다.
        internal static Rect FitWinRect(Rect saved, Rect virt, IReadOnlyList<Rect> works, Rect home, Rect primary,
                                        double minW, double minH, double defW, double defH)
        {
            static Rect Center(Rect wa, double w, double h)
            {
                w = Math.Min(w, wa.Width); h = Math.Min(h, wa.Height);
                return new Rect(wa.Left + (wa.Width - w) / 2, wa.Top + (wa.Height - h) / 2, w, h);
            }
            bool valid = !saved.IsEmpty && !double.IsNaN(saved.Left) && !double.IsNaN(saved.Top)
                      && !double.IsInfinity(saved.Left) && !double.IsInfinity(saved.Top)
                      && saved.Width >= minW && saved.Height >= minH;
            if (!valid) return Center(home, Math.Min(defW, home.Width * 0.9), Math.Min(defH, home.Height * 0.9));
            double sw = Math.Min(saved.Width, virt.Width), sh = Math.Min(saved.Height, virt.Height);
            var bar = new Rect(saved.Left, saved.Top, sw, 32);   // 제목줄(끌어서 옮기는 자리)
            bool onScreen = works.Any(wa => { var i = Rect.Intersect(wa, bar); return !i.IsEmpty && i.Width >= 100 && i.Height >= 16; });
            if (!onScreen) return Center(primary, sw, sh);
            double x = Math.Min(Math.Max(saved.Left, virt.Left), Math.Max(virt.Left, virt.Right - sw));
            double y = Math.Min(Math.Max(saved.Top, virt.Top), Math.Max(virt.Top, virt.Bottom - sh));
            return new Rect(x, y, sw, sh);
        }

        //  열람 창의 내 일정 겹(peerMine). 메인 창 웹에 지금 상태를 묻고(__peerMineSnapshot: 겹 모양만) 그대로 회신한다.
        //  ★ 메인 창이 정본이다(저장 전 편집도 보인다). DB 를 다시 읽지 않는다.
        //  ★ 메인 창의 답이 배열이 아니면 빈 배열로 보낸다(JSON 을 다시 읽어 확인한 뒤에만 회신에 싣는다).
        private async Task RunPeerMineAsync(string reqId)
        {
            string arr = "[]";
            try
            {
                string? r = web.CoreWebView2 == null ? null : await web.CoreWebView2.ExecuteScriptAsync(
                    "(function(){try{return window.__peerMineSnapshot?window.__peerMineSnapshot():[];}catch(e){return [];}})()");
                if (!string.IsNullOrEmpty(r))
                {
                    using var d = JsonDocument.Parse(r);
                    if (d.RootElement.ValueKind == JsonValueKind.Array) arr = d.RootElement.GetRawText();
                }
            }
            catch (Exception ex) { Log("열람 창 내 일정 겹 조회 오류: " + ex.Message); }
            try { _ = ReplyCore(reqId)?.ExecuteScriptAsync("window.__hostReply(" + JsonSerializer.Serialize(reqId) + ", {ok:true, entries:" + arr + "})"); }
            catch (Exception ex) { Log("열람 창 회신 오류: " + ex.Message); }
        }

        private async Task RunMembersGetAsync(string reqId, bool includeInactive, bool flatOrder = false)
        {
            try
            {
                UserSession? s = UserSession.Load(_dataDir, Log);
                if (s == null || s.LoginId.Length == 0)
                { ReplyOnUi(reqId, new { ok = false, msg = "로그인이 필요합니다." }); return; }

                string? json = await _projectDb.LoadMembersJsonAsync(s.LoginId, includeInactive, flatOrder);
                if (json == null)
                { ReplyOnUi(reqId, new { ok = false, msg = "서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요." }); return; }

                // Deserialize<JsonElement> 는 복제본을 돌려준다 — JsonDocument 수명에 묶이지 않아 회신에 그대로 실을 수 있다.
                var data = JsonSerializer.Deserialize<JsonElement>(json);
                bool found = data.TryGetProperty("found", out var f) && f.ValueKind == JsonValueKind.True;
                if (!found)
                { ReplyOnUi(reqId, new { ok = false, msg = "사용자 정보가 등록되어 있지 않습니다. 관리자에게 문의하세요." }); return; }

                ReplyOnUi(reqId, new { ok = true, data });
            }
            catch (Exception ex)
            {
                // 예외 원문(스택)은 로그에만 — 회신 문구는 고정이다. 내부 사정이 화면으로 새 나가면 안 된다.
                Log("구성원 조회 예외: " + ex);
                ReplyOnUi(reqId, new { ok = false, msg = "구성원 목록을 불러오지 못했습니다." });
            }
        }

        // ----- 직원 정보 쓰기(USER-ADMIN §4.2) — 관리자 전용 -----
        //  ★ 2026-09-14 — 이 셋(saveUser · setUserActive · saveUserOrder)과 휴지통 둘(trashRestore ·
        //    trashDelete)은 이 저장소의 관리자 쓰기 중 **유일하게** 요청/회신 배관(hostRequest ↔ ReplyOnUi)을
        //    쓰지 않던 자리였다. 결과를 푸시(__userSaved · __trashDone)로 내보내면 그 회신에는 상관관계가
        //    없다 — 그래서 웹이 배관이 이미 보장하는 것을 손으로 한 벌 더 지었다(__uaReq · __ueTok ·
        //    __ueTokSeq · __trReq · 워치독 둘 · await/빚 한 쌍). 그 복제를 깁는 대신 다섯을 배관 위로
        //    옮겨 통째로 지운다. 갱신된 명부도 별도 푸시가 아니라 **회신에 함께**(roster) 싣는다 —
        //    회신 하나가 도착하면 결과와 화면이 같은 시점의 것이라, 웹이 뒤따르는 푸시를 기다릴 이유가
        //    없다(그 기다림이 있었기 때문에 워치독이 필요했다).
        //  ★ 이것은 **전송 방식만의 변경**이다: 거부 문구·관문(OpenAdminAsync)·트랜잭션 규칙은 한 글자도
        //    바뀌지 않았고, 명부를 다시 읽는 **조건**도 옛 푸시의 조건 그대로다.
        //  ★ needConfirm 짝이 없다: 직원 등록에는 「비슷한 사람」 같은 소프트 경고가 없다
        //    (login_id 가 UNIQUE 라 중복은 소프트 경고가 아니라 그냥 실패다).

        // 회신에 실을 명부 — 다시 읽어 그 JSON **문자열**을 돌려준다(옛 __applyMembers 푸시가 나르던 그 문자열).
        //   ★ includeInactive 를 그대로 물려받는다 — 「퇴사자 보기」를 켠 채 저장했는데 갱신된 명부에서
        //     퇴사자가 사라지면 화면이 제멋대로 움직인 것으로 보인다.
        //   ★ 못 읽었으면 ""(회신 자체는 그대로 나간다). 빈 명부를 실어 보내면 저장 성공 직후 화면이 통째로
        //     비어 "내가 뭘 지웠나" 로 읽힌다 — 낡은 명부가 남아 있는 편이 낫다(다시 열면 갱신된다).
        //   ★ 이 명부가 가는 곳은 「구성원 편집」 화면이다 — 그 화면의 순서는 전사 서열이다(flatOrder: true).
        private async Task<string> ReadMembersJsonAsync(bool includeInactive)
        {
            UserSession? s = UserSession.Load(_dataDir, Log);
            if (s == null || s.LoginId.Length == 0) return "";
            string? json = await _projectDb.LoadMembersJsonAsync(s.LoginId, includeInactive, flatOrder: true);
            if (json == null) { Log("명부 재조회 실패 — 화면은 직전 명부를 유지한다"); return ""; }
            return json;
        }

        // 명부를 웹으로 **미는** 경로는 없다(2026-09-14). 옛 LoadMembersToWebAsync 가 window.__applyMembers
        //   로 밀었고, 푸시에는 상관관계가 없어 웹이 그것을 손으로 한 벌 더 지어야 했다(요청 표·폼 표·워치독).
        //   다섯 쓰기가 요청/회신 배관으로 옮겨 가며 마지막 호출부(휴지통의 인력 복구·삭제)까지 사라졌고,
        //   부르는 곳이 없는 방출부는 죽은 길이라 지웠다 — 갱신 명부는 언제나 그 조작의 **회신**(roster)을
        //   타고 간다. 그 부재는 계약⑭-h4 가 지킨다(widget/*.cs 전부 + 웹).

        // 직원 등록/수정 — userId 0 은 '없음'(신규)이다. orgId 0 도 마찬가지로 '소속 없음'(NULL)이다
        //   — org_unit.org_id 는 AUTO_INCREMENT 라 0 인 조직이 존재할 수 없다.
        //   ★ 회신에 갱신된 명부(roster)를 함께 싣는다 — **성공했을 때만**이다(옛 `if (ok)` 푸시의 조건
        //     그대로). 실패면 명부가 바뀌지 않았으므로 실을 것이 없다("" — 웹은 목록을 그대로 둔다).
        //   ★ titleId 0 도 '직급 없음'(NULL)이다(title_id 도 AUTO_INCREMENT · CODE-TABLE-IDS §2).
        private async Task SaveUserAsync(string reqId, int userId, string loginId, string name, int titleId,
            int orgId, string viewScope, string editRole, bool includeInactive)
        {
            var (ok, msg) = await _projectDb.UpsertUserAsync(userId > 0 ? userId : (int?)null, loginId, name,
                titleId > 0 ? titleId : (int?)null, orgId > 0 ? orgId : (int?)null, viewScope, editRole);
            string roster = ok ? await ReadMembersJsonAsync(includeInactive) : "";
            ReplyOnUi(reqId, new { ok, msg, roster });
        }

        //  ★ 2026-09-11 적대 검토(R5) — 퇴사/복구도 **성공만으로는 모자라다**. 복구가 "이미 복구된 항목입니다 —
        //    목록을 새로고침합니다."(ProjectDb.AlreadyActiveMsg)로 거부할 때, 그 문장은 정확히 **실패**로 나오면서
        //    새로고침을 약속한다. 성공(ok)에만 명부를 실으면 관리자는 그 약속을 읽으면서 퇴사자가 그대로 남아 있는
        //    낡은 명부를 보고 같은 [복구] 를 다시 눌러 같은 거부만 반복한다 — 휴지통이 R2 에서 닫은 그 구멍이다.
        //    그 문장 대조의 정본은 ProjectDb.AlreadyActiveMsg **한 줄**이다(여기 한 벌 더 적지 않는다 · 순서
        //    저장의 StaleRosterMsg 와 같은 규율). 나머지 실패(권한·연결·DB)는 명부가 바뀌지 않았으므로 안 싣는다.
        //  ★ 2026-09-14 — 그 명부는 이제 푸시가 아니라 **회신의 roster** 로 간다. 조건은 한 글자도 안 바뀌었다.
        private async Task SetUserActiveAsync(string reqId, int userId, bool active, bool includeInactive)
        {
            var (ok, msg) = await _projectDb.SetUserActiveAsync(userId, active);
            string roster = ok || string.Equals(msg, ProjectDb.AlreadyActiveMsg, StringComparison.Ordinal)
                ? await ReadMembersJsonAsync(includeInactive) : "";
            ReplyOnUi(reqId, new { ok, msg, roster });
        }

        //  ★ 순서 저장만은 **실패해도** 명부를 다시 실어 준다(2026-09-11 적대 검토 R2).
        //    호스트가 거부하는 대표 경우가 「낡은 명부」(StaleRosterMsg — 목록 밖에 활성 직원이 있다)인데,
        //    그건 "화면이 낡았다" 는 뜻이다. 아무것도 내려보내지 않으면 관리자는 **같은 낡은 명부로 다시**
        //    저장을 눌러 같은 거부만 반복한다 — 새로고침하라는 문구를 읽어도 그 자리에 새로고침이 없다.
        //  ★ 2026-09-11 적대 검토(R3-H2) — 그 '무조건' 이 **너무 넓었다**. 명부가 **바뀌지도 않은**
        //    실패(권한·연결·DB)까지 실으면 화면은 같은 명부를 한 번 더 그릴 뿐이다. 그래서 둘로만 좁힌다:
        //    성공(ok) · 낡은 명부 거부(StaleRosterMsg). 그 둘만이 "지금 화면의 명부를 갈아 끼워야 한다" 는 뜻이다.
        //    ★ 문장 대조의 정본은 ProjectDb.StaleRosterMsg 한 줄이다 — 여기 한 벌 더 적으면 갈린다.
        //  ★ 2026-09-14 — 결과와 명부가 **한 회신**으로 같이 간다. 옛 판은 회신 푸시(__userSaved) 와 명부
        //    푸시(__applyMembers) 둘이어서 "회신이 먼저여야 앉는다" 는 순서 규칙이 필요했다 — 하나가 되면
        //    그 규칙도, 그 규칙을 지키려고 웹이 세워 둔 대기·워치독도 함께 사라진다.
        private async Task SaveUserOrderAsync(string reqId, List<int> userIds, bool includeInactive)
        {
            var (ok, msg) = await _projectDb.SaveUserOrderAsync(userIds);
            string roster = ok || string.Equals(msg, ProjectDb.StaleRosterMsg, StringComparison.Ordinal)
                ? await ReadMembersJsonAsync(includeInactive) : "";
            ReplyOnUi(reqId, new { ok, msg, roster });
        }

        // ----- 휴지통(TRASH-DELETE §4.2) — 관리자 전용 -----
        // 조회는 membersGet 과 같은 왕복이다(ReplyOnUi = UI 스레드 마샬). 다만 ok 를 found 로 싣는다 —
        //   휴지통은 '볼 수 없는 사람'(admin:false)과 '서버가 안 된다'(found:false)를 화면에서 갈라 보여 준다.
        private async Task RunTrashGetAsync(string reqId)
        {
            try
            {
                UserSession? s = UserSession.Load(_dataDir, Log);
                if (s == null || s.LoginId.Length == 0)
                { ReplyOnUi(reqId, new { ok = false, msg = "로그인이 필요합니다." }); return; }

                string? json = await _projectDb.LoadTrashJsonAsync(s.LoginId);
                if (json == null)
                { ReplyOnUi(reqId, new { ok = false, msg = "휴지통을 불러오지 못했습니다." }); return; }

                // Deserialize<JsonElement> 는 복제본을 돌려준다 — JsonDocument 수명에 묶이지 않아 회신에 그대로 실을 수 있다.
                var data = JsonSerializer.Deserialize<JsonElement>(json);
                bool found = data.TryGetProperty("found", out var f) && f.ValueKind == JsonValueKind.True;
                string msg = data.TryGetProperty("msg", out var m) && m.ValueKind == JsonValueKind.String ? (m.GetString() ?? "") : "";
                ReplyOnUi(reqId, new { ok = found, data, msg });
            }
            catch (Exception ex)
            {
                // 예외 원문(스택)은 로그에만 — 회신 문구는 고정이다. 내부 사정이 화면으로 새 나가면 안 된다.
                Log("휴지통 조회 예외: " + ex);
                ReplyOnUi(reqId, new { ok = false, msg = "휴지통을 불러오지 못했습니다." });
            }
        }

        // 회신에 실을 휴지통 — 다시 읽어 그 JSON **문자열**을 돌려준다(옛 __applyTrash 푸시가 나르던 그 문자열).
        //   ★ 못 읽었으면 ""(회신 자체는 그대로 나간다). 빈 휴지통을 실어 보내면 "내가 뭘 지웠나"로 읽힌다
        //     — 낡은 목록이 남아 있는 편이 낫다(명부와 같은 규칙).
        private async Task<string> ReadTrashJsonAsync()
        {
            UserSession? s = UserSession.Load(_dataDir, Log);
            if (s == null || s.LoginId.Length == 0) return "";
            string? json = await _projectDb.LoadTrashJsonAsync(s.LoginId);
            if (json == null) { Log("휴지통 재조회 실패 — 화면은 직전 목록을 유지한다"); return ""; }
            return json;
        }

        // 복구·삭제 뒤 화면 갱신 — **그 종류의 목록**을 민다(§5.3). 휴지통도 명부도 여기 없다 — 회신이 나른다.
        //   ★ 과제·코드 3종은 카탈로그(dbGone 재판정)가 걸려 있어 LoadProjectsToWebAsync 가 필수고,
        //     발주처·구분·상태는 **복구**로 드롭다운 소스(활성 목록)가 바뀌므로 그 소스도 함께 민다
        //     (설계 §5.3 이 "실제 페이로드 구성은 구현 때 확인"으로 남겨 둔 자리 — §11 정정).
        //   ★ 2026-09-11(R2) — 휴지통 자체를 미는 일은 부르는 쪽으로 옮겼다(성공·실패 모두 밀어야 하므로).
        //     여기 남은 것은 **성공했을 때만** 미는 관련 목록이다.
        //   ★ 2026-09-14 — 인력(kind=="user")은 여기서 **아무것도 밀지 않는다**. 갱신된 명부는 그 조작의
        //     회신에 roster 로 실려 가고, 웹이 「구성원 편집」과 같은 문(uaSeatReply)으로 앉힌다
        //     (task-calendar-prototype.html §trSend). 푸시를 겹치면 같은 명부를 DB 에서 두 번 읽고
        //     #uaList 를 두 번 칠한다 — 배달은 한 번이어야 한다.
        //     ★ 여기가 명부 푸시의 **마지막 호출부**였다 — 그래서 방출부(LoadMembersToWebAsync →
        //       window.__applyMembers)도 웹 수신부도 함께 지웠다. 이 갈래는 이제 「퇴사자 보기」를
        //       알 필요가 없다(그래서 includeInactive 를 받지 않는다).
        private async Task TrashRefreshRelatedAsync(string kind)
        {
            if (kind == "user") return;   // 명부는 그 조작의 회신(roster)으로 이미 갔다 — 여기서 또 밀지 않는다
            await LoadProjectsToWebAsync();
            if (kind == "customer") await LoadCustomersToWebAsync();
            else if (kind == "section" || kind == "status") await LoadCodesToWebAsync();
        }

        // ★ 2026-09-11 적대 검토(R2) — 실패해도 **휴지통 목록은 반드시 다시 보낸다**.
        //   거부 문구 둘이 "…목록을 새로고침합니다"(TrashGoneMsg · AlreadyActiveMsg)라고 약속하는데,
        //   옛 판은 성공했을 때만 갱신했다 — 그 두 문장은 정확히 **실패**할 때 나오는 말이라,
        //   사용자는 "새로고침한다"는 문장을 읽으면서 사라진 항목이 그대로 남아 있는 목록을 봤다.
        //   (그 둘은 '실패'라기보다 목록이 낡았다는 신호다. 낡은 것을 고치는 것이 곧 새로고침이다.)
        //   ★ 2026-09-14 — 그 갱신은 이제 푸시가 아니라 **회신에 실려**(trash) 간다. 그래서 ok 와 무관하게
        //     매번 읽는다 — R2 의 규칙이 전송 방식만 바꾼 채 한 글자도 안 바뀌고 그대로 살아 있다.
        //   관련 목록(과제·발주처·코드)은 그대로 **성공했을 때만** 민다 — 실패했으면 그쪽은 안 바뀌었다.
        //   인력이면 명부도 회신에 함께 싣는다(roster) — 옛 명부 푸시와 **같은 조건**(ok && kind=="user")이다.
        private async Task TrashRestoreAsync(string reqId, string kind, string key, bool includeInactive)
        {
            var (ok, msg) = await _projectDb.RestoreTrashAsync(kind, key);
            string trash = await ReadTrashJsonAsync();
            string roster = ok && kind == "user" ? await ReadMembersJsonAsync(includeInactive) : "";
            ReplyOnUi(reqId, new { ok, msg, trash, roster });
            if (ok) await TrashRefreshRelatedAsync(kind);
        }

        private async Task TrashDeleteAsync(string reqId, string kind, string key, string confirm, bool includeInactive)
        {
            var (ok, msg) = await _projectDb.DeleteTrashAsync(kind, key, confirm);
            string trash = await ReadTrashJsonAsync();
            string roster = ok && kind == "user" ? await ReadMembersJsonAsync(includeInactive) : "";
            ReplyOnUi(reqId, new { ok, msg, trash, roster });
            if (ok) await TrashRefreshRelatedAsync(kind);
        }

        // ----- 직급·소속 관리(ORG-TITLE-ADMIN §4) — 관리자 전용 -----
        // 조회는 휴지통과 같은 왕복이다(ReplyOnUi = UI 스레드 마샬). ok 를 found 로 싣는 이유도 같다 —
        //   '볼 수 없는 사람'(admin:false)과 '서버가 안 된다'(found:false)를 화면이 갈라 보여 준다.
        private async Task RunOrgTitleGetAsync(string reqId)
        {
            try
            {
                UserSession? s = UserSession.Load(_dataDir, Log);
                if (s == null || s.LoginId.Length == 0)
                { ReplyOnUi(reqId, new { ok = false, msg = "로그인이 필요합니다." }); return; }

                string? json = await _projectDb.LoadOrgTitleJsonAsync(s.LoginId);
                if (json == null)
                { ReplyOnUi(reqId, new { ok = false, msg = "직급·소속을 불러오지 못했습니다." }); return; }

                // Deserialize<JsonElement> 는 복제본을 돌려준다 — JsonDocument 수명에 묶이지 않아 회신에 그대로 실을 수 있다.
                var data = JsonSerializer.Deserialize<JsonElement>(json);
                bool found = data.TryGetProperty("found", out var f) && f.ValueKind == JsonValueKind.True;
                string msg = data.TryGetProperty("msg", out var m) && m.ValueKind == JsonValueKind.String ? (m.GetString() ?? "") : "";
                ReplyOnUi(reqId, new { ok = found, data, msg });
            }
            catch (Exception ex)
            {
                // 예외 원문(스택)은 로그에만 — 회신 문구는 고정이다. 내부 사정이 화면으로 새 나가면 안 된다.
                Log("직급·소속 조회 예외: " + ex);
                ReplyOnUi(reqId, new { ok = false, msg = "직급·소속을 불러오지 못했습니다." });
            }
        }

        // 회신에 실을 직급·소속 — 다시 읽어 그 JSON **문자열**을 돌려준다(명부·휴지통의 roster/trash 와 같은 자리).
        //   ★ 못 읽었으면 ""(회신 자체는 그대로 나간다). 빈 목록을 실어 보내면 "내가 뭘 지웠나"로 읽힌다 —
        //     낡은 목록이 남아 있는 편이 낫다.
        private async Task<string> ReadOrgTitleJsonAsync()
        {
            UserSession? s = UserSession.Load(_dataDir, Log);
            if (s == null || s.LoginId.Length == 0) return "";
            string? json = await _projectDb.LoadOrgTitleJsonAsync(s.LoginId);
            if (json == null) { Log("직급·소속 재조회 실패 — 화면은 직전 목록을 유지한다"); return ""; }
            return json;
        }

        // 아홉 쓰기의 공통 회신 — 성공이면 갱신 목록을 싣는다.
        //   ★ 거부 둘은 **실패로 나오면서 새로고침을 약속한다**(OrgTitleStaleMsg「목록이 바뀌었습니다」·
        //     OrgTitleAlreadyMsg「이미 그 상태입니다」). 그때 목록을 안 실으면 관리자는 그 약속을 읽으면서
        //     낡은 화면으로 같은 버튼을 다시 눌러 같은 거부만 반복한다(SetUserActiveAsync·SaveUserOrderAsync 와 같은 규율).
        //   ★ 문장 대조의 정본은 ProjectDb 의 두 상수다 — 여기 한 벌 더 적으면 한쪽만 고쳐지는 순간 그 새로고침이 멈춘다.
        //   ★ 나머지 실패(권한·연결·DB·규칙 위반)는 목록이 바뀌지 않았으므로 싣지 않는다.
        private async Task ReplyOrgTitleAsync(string reqId, bool ok, string msg)
        {
            bool stale = string.Equals(msg, ProjectDb.OrgTitleStaleMsg, StringComparison.Ordinal)
                      || string.Equals(msg, ProjectDb.OrgTitleAlreadyMsg, StringComparison.Ordinal);
            string orgTitle = ok || stale ? await ReadOrgTitleJsonAsync() : "";
            ReplyOnUi(reqId, new { ok, msg, orgTitle });
        }

        private async Task TitleAddAsync(string reqId, string name)
        {
            var (ok, msg) = await _projectDb.TitleAddAsync(name);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task TitleRenameAsync(string reqId, int titleId, string newName)
        {
            var (ok, msg) = await _projectDb.TitleRenameAsync(titleId, newName);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task TitleSetActiveAsync(string reqId, int titleId, bool active)
        {
            var (ok, msg) = await _projectDb.TitleSetActiveAsync(titleId, active);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task TitleReorderAsync(string reqId, List<int> titleIds)
        {
            var (ok, msg) = await _projectDb.TitleReorderAsync(titleIds);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task UnitAddAsync(string reqId, string name, int parentId)
        {
            var (ok, msg) = await _projectDb.UnitAddAsync(name, parentId);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task UnitRenameAsync(string reqId, int orgId, string newName)
        {
            var (ok, msg) = await _projectDb.UnitRenameAsync(orgId, newName);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task UnitSetActiveAsync(string reqId, int orgId, bool active)
        {
            var (ok, msg) = await _projectDb.UnitSetActiveAsync(orgId, active);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task UnitMoveAsync(string reqId, int orgId, int parentId)
        {
            var (ok, msg) = await _projectDb.UnitMoveAsync(orgId, parentId);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        private async Task UnitReorderAsync(string reqId, int parentId, List<int> orgIds)
        {
            var (ok, msg) = await _projectDb.UnitReorderAsync(parentId, orgIds);
            await ReplyOrgTitleAsync(reqId, ok, msg);
        }

        // ----- INetcusHost (NetcusService 호스트 어댑터) -----
        // Dispatcher는 Window(DispatcherObject)의 상속 프로퍼티가 인터페이스를 만족한다.
        CoreWebView2Environment? INetcusHost.Env => _cwvEnv;
        string INetcusHost.DataDir => _dataDir;
        void INetcusHost.Eval(string js) => JsCall(js);
        void INetcusHost.EvalReport(string js) => ReportPush(js);   // 진행과 결과는 메인 창과 근태 창 둘 다로(ATTENDANCE-PLAN §3.2)
        void INetcusHost.Reply(string reqId, object payload) => HostReply(reqId, payload);
        void INetcusHost.Log(string msg) => Log(msg);

        //  보고 기록 저장(설계 §5.9). NetcusService 는 통신만 하고 DB 를 모른다 —
        //  페이로드 해석과 저장은 호스트인 여기서 한다.
        //  ★ 결정 9(ATTENDANCE-PLAN §3.4): NetcusService 가 이 저장을 기다린 뒤에 결과를 알린다. 백그라운드 재시도는 없다.
        //    true(커밋 확인)일 때만 __reportDailySaved 를 메인 창과 근태 창에 보낸다. 실패는 false 로 돌려주고 로그를 남긴다.
        async Task<bool> INetcusHost.SaveDailyReport(int y, int m, int d, string status, int overtime, string content, string memo, string hoursJson)
        {
            string? loginId = CurrentLoginId();
            var hours = ParseHoursJson(hoursJson, out bool hoursUnreadable);
            //  ★ 쓰기 직전 재검증(2026-09-09 CHECK 도메인 · chk_crd_status / chk_crd_overtime).
            //    값 하나가 3819 를 내면 **그 날 보고 저장 트랜잭션 전체가 롤백**된다 — 전송은 이미 성공한 뒤라
            //    가장 나쁜 실패다(ReportDb 클래스 주석). 그래서 도메인 밖 값은 여기서 안전한 값으로 내리고,
            //    무엇을 내렸는지 로그에 남긴다(사이트로 나간 값은 이미 정해졌다 — 여기서 바꾸는 것은 기록뿐이다).
            string st = SafeReportStatus(status);
            int ot = SafeOvertime(overtime);
            var db = new ReportDb(Log);
            bool ok;
            //  ★ 블록 배열 전체를 읽지 못했으면(hoursUnreadable) 줄 0개의 '새 보고'로 굳히지 않고 memo 를 NULL(옛 보고)로 남긴다.
            //    다시 열 때 content 를 해석하므로 블록이 살아난다.
            System.Threading.Interlocked.Increment(ref _reportSavesPending);   // 공수 옮기기와 겹치지 않게(RunReportRelinkAsync)
            try { ok = await Task.Run(() => db.SaveDailyAsync(loginId, y, m, d, st, ot, content, memo ?? "", hours, legacyMemo: hoursUnreadable)); }
            catch (Exception ex) { Log("보고 기록 저장 예외(일간): " + ex.Message); ok = false; }
            finally { System.Threading.Interlocked.Decrement(ref _reportSavesPending); }
            if (ok)
            {
                string date = $"{y:D4}-{m:D2}-{d:D2}";
                ReportPush("window.__reportDailySaved && window.__reportDailySaved(" + JsonSerializer.Serialize(new { date, status = st, overtime = ot }) + ")");
            }
            return ok;
        }

        void INetcusHost.SaveWeeklyReport(string sdate, string edate, string subject, string content, string endwork, string planwork, string? meeting, string? hoursJson)
        {
            string? loginId = CurrentLoginId();
            var hours = hoursJson == null ? null : ParseWeeklyHoursJson(hoursJson);
            var db = new ReportDb(Log);
            //  재시도까지 끝날 때까지 저장 중으로 센다(공수 옮기기를 막는다, RunReportRelinkAsync)
            System.Threading.Interlocked.Increment(ref _reportSavesPending);
            _ = Task.Run(async () =>
            {
                try
                {
                    await SaveReportRecordWithRetryAsync("weekly", sdate, db,   // 실패 시 10·30·60초 재시도(OfflineHost.cs · S10)
                        async () =>
                        {
                            bool ok = await db.SaveWeeklyAsync(loginId, sdate, edate, subject, content, endwork, planwork, meeting, hours);
                            //  기록이 커밋된 뒤에만 알린다(결정 13): 웹은 그 주 임시 저장을 지우고 목록 상태를 완료로 바꾼다.
                            //    폼 채우기 성공 회신만 보고 지우면, 기록이 끝내 실패했을 때 글이 어디에도 남지 않는다.
                            if (ok) ReportPush("window.__reportWeeklySaved && window.__reportWeeklySaved(" + JsonSerializer.Serialize(new { periodStart = sdate }) + ")");
                            return ok;
                        });
                }
                finally { System.Threading.Interlocked.Decrement(ref _reportSavesPending); }
            });
        }

        // ================================================================================
        //  데이터 출처(1c) — DB 읽기 배선
        // ================================================================================
        //  이 단계에서 하는 것은 **읽기뿐**이다. 쓰기 경로(설계 2단계)가 없으므로 웹이 save() 를
        //  (없앤 것) DataSourceIsDb — TC_DATA_SOURCE 환경변수로 파일/DB 를 고르던 스위치.
        //    이관 기간에만 필요한 임시 배선이었고, 이관이 끝나 갈래 자체가 사라졌다.

        //  세션 동안 유지하는 부팅 스냅샷. 쓰기의 **낙관적 잠금 토큰과 번호 맵**이 여기 있다
        //  (계약 H-2 — "부팅 조회 때 함께 만들어 세션이 끝날 때까지 유지한다. 유지 주체는 호출자").
        //  ★ 저장에 성공할 때마다 갱신한다. 안 하면 두 번째 저장이 낡은 토큰을 보내 전부 충돌한다.
        //  ★ 번호는 재사용되므로 삭제된 항목의 번호가 남아 있으면 나중에 '다른 행'을 가리킨다(H-1) —
        //    그래서 통째로 교체한다(부분 갱신 금지).
        private CalendarSnapshot? _calSnap;

        private async Task BootFromDbAsync()
        {
            string js;
            CalendarSnapshot? newSnap = null;
            try
            {
                var s = UserSession.Load(_dataDir, Log);
                string? loginId = s?.LoginId;
                if (string.IsNullOrEmpty(loginId))
                {
                    //  ★ 로그인 전이면 '빈 캘린더'가 아니라 **이유**를 보여준다. 빈 화면은
                    //    "내 데이터가 사라졌다"로 읽힌다 — 실제로는 누구 것인지 모를 뿐이다.
                    ApplyStateError("로그인 정보가 없습니다. 로그인 후 다시 시작하세요", retryable: false);
                    return;
                }

                CalendarSnapshot? snap;
                using (var cap = DbErrors.Capture())   // 조회 실패의 원인 종류(network·auth·schema·unknown) — OFFLINE-RESILIENCE §3
                {
                    snap = await new CalendarDb(Log).LoadSnapshotAsync(loginId);
                    if (snap == null && cap.HasError) { ApplyBootDbError(cap); return; }
                }
                if (snap == null) { ApplyStateError("서버에서 캘린더를 받지 못했습니다"); return; }

                newSnap = snap;   // 쓰기가 쓸 토큰·번호 맵. 화면에 넣기가 성공한 뒤에 _calSnap 으로 삼는다(아래)
                //  ★ gate 는 버전 관문의 판정이다(VERSION-GATE §2.1). 여기까지 왔으면 관문을 지났으니 보통 'ok' 다.
                //    expectedSchema·schemaMismatch 는 옛 웹을 위해 남긴 거울이고 이제 gate 와 관문 상수에서 나온다
                //    (진짜 방어는 연결마다 관문과 쓰기 계층(CalendarWriteDb)이 한다).
                string gate = DbGate.Last?.State ?? "ok";
                string expectedSchema = DbGate.AppStructureVersion.ToString(System.Globalization.CultureInfo.InvariantCulture);
                bool schemaMismatch = gate != "ok" || !string.Equals(snap.SchemaVersion, expectedSchema, StringComparison.Ordinal);
                var meta = JsonSerializer.Serialize(new { schemaVersion = snap.SchemaVersion, expectedSchema, schemaMismatch, gate, rev = snap.Rev, userId = snap.UserId, canWrite = true, db = DeployConfig.DbName, host = DeployConfig.DbHost });
                //  주입이 웹 안에서 실패해도 알 수 있게 결과를 돌려받는다('ok' 가 아니면 실패). __applyState 는 예외를 삼키고 false 를 돌려주므로 반환값으로 가른다
                js = "(function(){try{return window.__applyState(" + JsonSerializer.Serialize(snap.StateJson) + "," + meta + ")===false?'err':'ok'}catch(e){return 'err'}})()";
                Log($"DB 부팅 조회: user_id={snap.UserId} rev={snap.Rev} schema=v{snap.SchemaVersion}");
            }
            catch (CalendarUserNotFoundException ex)
            {
                //  '오프라인'과 반드시 구분해야 하는 실패다(§3.6) — 사용자가 원인을 오해하면
                //  관리자도 엉뚱한 곳을 본다.
                Log("DB 부팅 조회 실패(미등록 사용자): " + ex.Message);
                ApplyStateError("이 계정이 서버에 등록돼 있지 않습니다. 관리자에게 문의하세요", retryable: false);
                return;
            }
            catch (Exception ex)
            {
                Log("DB 부팅 조회 실패: " + ex);
                ApplyStateError("서버에 연결하지 못했습니다: " + ex.Message);
                return;
            }
            //  스냅샷은 화면에 넣기가 성공했을 때만 바꾼다(0.28.0). 서버 내용으로 스냅샷만 바뀌고 화면은 옛것이면,
            //  화면에 없는 새 행(예: 방금 개인 일정에 등록한 일정)을 다음 저장이 '지운 것'으로 보고 DB 에서 지운다.
            //  실패하면 옛 스냅샷을 두어 화면과 짝을 맞춘다(그 rev 차이는 ProjectCalendarHost 의 복사 뒤 맞춤이 다룬다).
            try
            {
                var res = await web.CoreWebView2.ExecuteScriptAsync(js);
                if (res == "\"ok\"") { if (newSnap != null) _calSnap = newSnap; }
                else Log("DB 상태 주입 실패(웹): " + res + ", 스냅샷은 그대로");
            }
            catch (Exception ex) { Log("DB 상태 주입 실패: " + ex.Message + ", 스냅샷은 그대로"); }
        }

        //  DB 모드 저장 — 웹이 상태 전체를 넘기면 CalendarWriteDb 가 차이만 쓴다(§3.1~3.4).
        //  회신 계약: { ok, conflict, error, rev, ins, upd, del }
        //  ★ 성공하면 스냅샷을 **통째로 교체**한다. 토큰이 낡으면 다음 저장이 전부 충돌하고,
        //    번호 맵이 낡으면 재사용된 번호가 다른 행을 가리킨다(계약 H-1).
        //  replaceAll=true 는 「XML 가져오기」 전용이다 — 이 사용자의 캘린더를 통째로 바꾼다.
        //  통상 저장과 **같은 함수**를 쓰는 이유: 스냅샷 교체·충돌 처리·회신 계약이 한 벌이어야
        //  하고, 두 벌이 되면 한쪽만 고치는 사고가 난다(실제로 그렇게 커밋 표가 빠졌었다).
        private async Task SaveStateToDbAsync(string reqId, string stateJson, bool replaceAll = false)
        {
            var snap = _calSnap;
            if (snap == null)
            {
                HostReply(reqId, new { ok = false, conflict = false, error = "부팅 스냅샷이 없습니다. 위젯을 다시 시작하세요", kind = "", detail = "" });
                return;
            }
            try
            {
                var r = await new CalendarWriteDb(Log).SaveAsync(snap, stateJson, replaceAll);
                //  S9 — 앞선 저장이 network 로 끊겼고 이번이 충돌이면, 서버가 이미 같은 내용인지 본다(OfflineHost.cs).
                if (!r.Ok && !replaceAll && await TryResolveAmbiguousSaveAsync(reqId, r, stateJson, snap)) return;
                if (r.Ok)
                {
                    _lastSaveNetworkFail = false;   // S9 — 성공한 저장 뒤에는 '앞선 저장이 애매하다'가 사라진다
                    _calSnap = new CalendarSnapshot(stateJson, r.Tokens, r.Rev, snap.SchemaVersion, snap.UserId,
                                                    r.CategoryNoByUid, r.EntryNoByUid, r.TodoNoByUid);
                    //  P1-8 — 이관이 **실제로 DB 에 들어간 뒤에만** 원본을 개명한다.
                    //    ★ 저장 전에 개명하면 저장이 실패했을 때 사용자는 원본을 잃은 것처럼 본다.
                    //    ★ 개명 실패는 **가져오기 실패가 아니다** — ok=true 를 그대로 두고 사유만 싣는다.
                    var rn = replaceAll ? RenameImportedSource() : ("", "");
                    HostReply(reqId, new { ok = true, conflict = false, error = "", rev = r.Rev, ins = r.Inserted, upd = r.Updated, del = r.Deleted, renamedTo = rn.Item1, renameError = rn.Item2 });
                }
                else
                {
                    //  ★ 실패했으면 스냅샷을 **건드리지 않는다.** 트랜잭션이 통째로 롤백됐으므로
                    //    DB 는 저장 전 상태이고, 우리 토큰도 그때 것이 맞다.
                    if (r.Kind == DbErrorKind.Network) _lastSaveNetworkFail = true;   // S9 — COMMIT 이 들어갔는지 모른다
                    HostReply(reqId, new { ok = false, conflict = r.Conflict, schemaMismatch = r.SchemaMismatch, error = r.Message ?? "저장하지 못했습니다", kind = r.Kind, detail = r.Detail });
                }
            }
            catch (Exception ex)
            {
                Log("DB 저장 예외: " + ex);
                var (ek, ed) = DbErrors.Observe(ex, Log);
                if (ek == DbErrorKind.Network) _lastSaveNetworkFail = true;
                HostReply(reqId, new { ok = false, conflict = false, error = DbErrors.Sanitize(ex.Message), kind = ek, detail = ed });
            }
        }

        //  가져오기 원본 개명(P1-8, 설계 §8) — `data.xml` → `data.xml.migrated-<yyyyMMdd>`.
        //  왜 하나: 이관을 마친 파일이 원래 이름 그대로 남아 있으면 **다음에 또 가져온다.**
        //    그 사이의 편집이 통째로 옛 파일로 덮이고, 되돌릴 경로가 없다. 이름에 이관 사실이
        //    적혀 있으면 파일창에서 눈으로 걸러진다.
        //  ★ 지우지 않고 **개명한다.** 이관 결과를 사람이 대조할 유일한 원본이다(설계 §8).
        //  ★ 데이터 폴더 **안**의 파일만 건드린다 — 사용자가 바탕화면·공유폴더에서 고른 파일을
        //    말없이 개명하는 것은 위젯의 권한 밖이다. 밖이면 로그만 남기고 그대로 둔다.
        //  ★ 같은 이름이 이미 있으면 `-2`,`-3` 을 붙인다. **덮어쓰지 않는다** — 그 자리에 있는 것은
        //    지난 이관본이고, 덮으면 그때의 원본이 사라진다.
        //  반환: (개명된 파일명, 실패 사유). 둘 다 "" 면 개명할 대상이 없었다는 뜻이다.
        private (string, string) RenameImportedSource()
        {
            string? p = _lastImportPath;
            _lastImportPath = null;   // ★ 한 번만 쓴다(성공·실패 무관) — 남기면 다음 전량 교체가 엉뚱한 파일을 건드린다
            if (string.IsNullOrEmpty(p)) return ("", "");   // pick 없이 온 전량 교체(전체 초기화 등)
            try
            {
                if (!File.Exists(p)) return ("", "");
                string dir = Path.GetFullPath(Path.GetDirectoryName(p) ?? "").TrimEnd(Path.DirectorySeparatorChar);
                string data = Directory.Exists(_dataDir) ? Path.GetFullPath(_dataDir).TrimEnd(Path.DirectorySeparatorChar) : "";
                if (data.Length == 0 || !string.Equals(dir, data, StringComparison.OrdinalIgnoreCase))
                {
                    Log("가져오기 원본이 데이터 폴더 밖이라 개명하지 않았다: " + p);
                    return ("", "");
                }
                string stem = Path.GetFileName(p) + ".migrated-" +
                              DateTime.Now.ToString("yyyyMMdd", System.Globalization.CultureInfo.InvariantCulture);
                string target = Path.Combine(data, stem);
                for (int n = 2; File.Exists(target) && n <= 99; n++) target = Path.Combine(data, stem + "-" + n);
                if (File.Exists(target)) return ("", "같은 날짜의 이관 파일이 이미 너무 많습니다");
                File.Move(p, target);   // ★ overwrite 오버로드를 쓰지 않는다(덮어쓰기 금지)
                string name = Path.GetFileName(target);
                Log("가져오기 원본 개명: " + Path.GetFileName(p) + " → " + name);
                return (name, "");
            }
            catch (Exception ex)
            {
                //  개명 실패는 가져오기 실패가 아니다 — DB 는 이미 새 데이터다. 알리기만 한다.
                Log("가져오기 원본 개명 실패(가져오기 자체는 성공): " + ex.Message);
                return ("", ex.Message);
            }
        }

        //  부팅 실패 통지. retryable 은 **기다리면 풀릴 실패인가**를 가른다(P1-2):
        //    · true  — 서버 미기동·네트워크 단절. 아침 부팅이 서버보다 빠른 경우가 이 부류라
        //              웹이 15·30·60초 백오프로 스스로 다시 시도한다(사람이 재시작하지 않아도 된다).
        //    · false — 로그인 없음·미등록 사용자. 몇 번을 다시 걸어도 같은 답이 온다.
        //              자동 재시도는 서버만 두드리고 사용자에게는 "계속 실패 중"으로만 보인다.
        //  ★ [다시 시도] 버튼은 두 경우 모두 남는다 — 로그인·등록은 이 창 밖에서 해결되고,
        //    해결한 사람이 위젯을 재시작하지 않고 이어 갈 유일한 문이 그 버튼이다.
        //  ★ OFFLINE-RESILIENCE §3 — 옵션은 {retryable, kind, detail, db, host}. 아래 두 줄 오버로드는 분류 없는 자리
        //    (로그인 없음·미등록 = unregistered / 그 밖 = unknown)이고, 분류된 DB 실패는 ApplyBootDbError 가 4인자로 부른다.
        private void ApplyStateError(string msg, bool retryable = true) =>
            ApplyStateError(msg, retryable, retryable ? DbErrorKind.Unknown : DbErrorKind.Unregistered, "");

        private void ApplyStateError(string msg, bool retryable, string kind, string detail)
        {
            string opt = StateErrorOpt(retryable, kind, detail);
            try { _ = web.CoreWebView2.ExecuteScriptAsync("window.__applyStateError(" + JsonSerializer.Serialize(msg) + "," + opt + ")"); }
            catch (Exception ex) { Log("오류 통지 실패: " + ex.Message); }
        }

        //  cal_* 가 저장하는 것은 user_id 이고, 그 해석의 열쇠는 login_id 다(설계 §3.6).
        //  세션은 파일 한 번 읽기라 값싸다 — 필드로 캐시하지 않는 이유: 로그아웃/재로그인 뒤에도
        //  낡은 값으로 남의 계정에 쓰는 사고를 원천 차단한다.
        private string? CurrentLoginId()
        {
            try { return UserSession.Load(_dataDir, Log)?.LoginId; } catch { return null; }
        }

        //  근태 코드 집합 — cal_report_daily 의 CHECK(chk_crd_status)와 **같은 집합**이어야 한다.
        //    ★ 값을 여기 박아 두는 것이 계약이 아니라 '정본과 같다'가 계약이다 —
        //      tests/report-wiring.test.mjs 가 db/deploy/schema-calendar.sql 의 chk_crd_status 를 파싱해
        //      이 배열과 대조한다(정본이 움직이면 여기도 함께 움직여야 한다). ''(빈 값) = 미기록.
        private static readonly string[] ReportStatusCodes =
        {
            "", "1", "2", "3", "4", "5", "6", "7", "9", "10", "11", "12",
        };

        //  근태 코드 재검증 — 집합 밖이면 ''(미기록)으로 내린다. 미기록은 이 앱이 이미 쓰는 값이라
        //    기록이 '거짓말'이 되지 않는다(사이트의 기존 근태를 건드리지 않는다는 규약과 같은 값).
        private string SafeReportStatus(string? status)
        {
            string v = (status ?? "").Trim();
            if (Array.IndexOf(ReportStatusCodes, v) >= 0) return v;
            Log("보고 기록: 근태 코드가 허용 집합 밖이라 미기록('')으로 내렸다 — 받은 값 [" + v + "]");
            return "";
        }

        //  잔업 시간 재검증 — chk_crd_overtime 은 0~11 이다. 밖이면 0(잔업 없음)으로 내린다.
        private int SafeOvertime(int overtime)
        {
            if (overtime >= 0 && overtime <= 11) return overtime;
            Log("보고 기록: 잔업 시간이 허용 범위(0~11) 밖이라 0 으로 내렸다 — 받은 값 " + overtime);
            return 0;
        }

        //  웹이 보낸 과제별 블록 배열 [{name, catUid, projectUid, hours, body}] → ReportHourLine 목록(구조 22).
        //  catUid = 앱 과제 id(없으면 null), projectUid = 공식 과제 id(꼴이 아니면 과제 id 'db-<uid>' 에서 읽고, 그것도 아니면 null).
        //  0시간 블록은 내용(body)이 있을 때만 남긴다(ReportDb.DailyLineKept). 같은 과제 id 블록 합치기는 ReportDb 저장이 한다.
        //  ★ 파싱 실패는 빈 목록이다 — 예외를 던지지 않는다. 시간줄이 없다고 본문 기록까지
        //    날리면 "보고한 사실" 자체를 잃는다.
        //  unreadable = 배열 전체를 읽지 못했다(JSON 이 깨졌거나 배열이 아니다). 호출자는 이때 memo 를 NULL(옛 보고)로 남긴다.
        //    줄 하나를 거른 것과 빈 값(블록 없음)은 unreadable 이 아니다.
        private List<ReportHourLine> ParseHoursJson(string? json, out bool unreadable)
        {
            unreadable = false;
            var list = new List<ReportHourLine>();
            if (string.IsNullOrWhiteSpace(json)) return list;
            try
            {
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.ValueKind != JsonValueKind.Array) { unreadable = true; Log("보고 시간줄이 배열이 아니다(옛 보고로 남긴다)"); return list; }
                foreach (var el in doc.RootElement.EnumerateArray())
                {
                    if (el.ValueKind != JsonValueKind.Object) continue;
                    string name = el.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String ? (n.GetString() ?? "") : "";
                    if (name.Trim().Length == 0) continue;
                    decimal h = 0m;
                    if (el.TryGetProperty("hours", out var hv))
                    {
                        if (hv.ValueKind == JsonValueKind.Number) hv.TryGetDecimal(out h);
                        else if (hv.ValueKind == JsonValueKind.String) decimal.TryParse(hv.GetString(), System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out h);
                    }
                    //  ★ chk_crh_hours 는 `hours >= 0 AND hours <= 24` 다(구조 22). 범위 밖 줄이 하나라도 섞이면 3819 로
                    //    **그 날 보고 저장 트랜잭션 전체**가 롤백된다(전송은 이미 나간 뒤다). 줄 하나를 버리는 쪽이 낫다 —
                    //    ReportDb 가 저장 직전에 같은 판정을 한 번 더 하지만, 걸러야 할 자리는 값이 들어오는 여기다.
                    //  ★ 그 '같은 판정'을 **글자까지 같게** 하려고 판정 자체는 ReportDb.HoursInDomain 한 곳에만 둔다
                    //    (2026-09-11 R5 — 전에는 `0`·`24` 가 두 파일에 두 벌 적혀 있어 한쪽만 고치면 갈렸다).
                    if (!ReportDb.HoursInDomain(h))
                    {
                        Log("보고 시간줄 제외(허용 범위 0 이상 ~ 24 이하 밖): " + name.Trim() + " " +
                            h.ToString(System.Globalization.CultureInfo.InvariantCulture) + "시간");
                        continue;
                    }
                    string body = el.TryGetProperty("body", out var bv) && bv.ValueKind == JsonValueKind.String ? (bv.GetString() ?? "") : "";
                    if (!ReportDb.DailyLineKept(name, h, body)) continue;   // 내용 없는 0시간 블록은 기록할 것이 없다
                    string? cat = ReportDb.CatUidOrNull(el.TryGetProperty("catUid", out var cv) && cv.ValueKind == JsonValueKind.String ? cv.GetString() : null);
                    string? puid = el.TryGetProperty("projectUid", out var pv) && pv.ValueKind == JsonValueKind.String ? pv.GetString() : null;
                    list.Add(new ReportHourLine { TaskName = name.Trim(), CatUid = cat, ProjectUid = ReportDb.ProjectUidFor(cat, puid), Hours = h, Body = body });
                }
            }
            catch (Exception ex) { unreadable = true; list.Clear(); Log("보고 시간줄 파싱 실패(본문 기록은 계속하고 옛 보고로 남긴다): " + ex.Message); }
            return list;
        }

        //  웹이 보낸 주간 과제투입시간 배열 → WeeklyHourLine 목록(결정 14). ParseHoursJson 과 같은 원칙이다:
        //    값이 들어오는 여기서 거른다(과제명 1~200자, 시간 0 초과 168 이하, 공식 과제 id 는 36자 uuid 꼴만, 아니면 개인 과제 null).
        //    줄 하나가 CHECK 나 칸 폭에 걸리면 그 주 기록 트랜잭션 전체가 롤백되므로 그 줄만 버리고 로그를 남긴다. 파싱 실패는 빈 목록이다.
        private List<WeeklyHourLine> ParseWeeklyHoursJson(string? json)
        {
            var list = new List<WeeklyHourLine>();
            if (string.IsNullOrWhiteSpace(json)) return list;
            try
            {
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.ValueKind != JsonValueKind.Array) return list;
                foreach (var el in doc.RootElement.EnumerateArray())
                {
                    if (el.ValueKind != JsonValueKind.Object) continue;
                    string name = (el.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String ? (n.GetString() ?? "") : "").Trim();
                    if (name.Length == 0) continue;
                    if (name.Length > 200) { Log("주간 시간줄 제외(과제명 200자 초과): " + name.Substring(0, 40) + "…"); continue; }
                    decimal h = 0m;
                    if (el.TryGetProperty("hours", out var hv))
                    {
                        if (hv.ValueKind == JsonValueKind.Number) hv.TryGetDecimal(out h);
                        else if (hv.ValueKind == JsonValueKind.String) decimal.TryParse(hv.GetString(), System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out h);
                    }
                    if (!ReportDb.WeeklyHoursInDomain(h))
                    {
                        if (h != 0m) Log("주간 시간줄 제외(허용 범위 0 초과 ~ 168 이하 밖): " + name + " " + h.ToString(System.Globalization.CultureInfo.InvariantCulture) + "시간");
                        continue;   // 0 시간은 기록할 것이 없다(로그도 남기지 않는다)
                    }
                    string uid = el.TryGetProperty("projectUid", out var u) && u.ValueKind == JsonValueKind.String ? (u.GetString() ?? "").Trim() : "";
                    if (uid.Length > 0 && !ReportDb.ProjectUidOk(uid)) { Log("주간 시간줄: 공식 과제 id 꼴이 아니라 개인 과제로 남긴다: " + name); uid = ""; }
                    string? cat = ReportDb.CatUidOrNull(el.TryGetProperty("catUid", out var cv) && cv.ValueKind == JsonValueKind.String ? cv.GetString() : null);   // 과제 id(구조 22)
                    list.Add(new WeeklyHourLine { TaskName = name, CatUid = cat, ProjectUid = uid.Length > 0 ? uid : null, Hours = h });
                }
            }
            catch (Exception ex) { Log("주간 시간줄 파싱 실패(본문 기록은 계속한다): " + ex.Message); }
            return list;
        }

        private void TogglePin()
        {
            _settings.Pinned = !_settings.Pinned;
            ApplyDesktopMode();
            SaveSettings();
            SendPinState();
        }

        private void ShowSettingsMenu()
        {
            var menu = new ContextMenu();

            var pin = new MenuItem { Header = "바탕화면에 부착", IsCheckable = true, IsChecked = _settings.Pinned };
            pin.Click += (_, _) => TogglePin();

            var size = new MenuItem { Header = "크기 프리셋" };
            (string label, double w, double h)[] presets =
            {
                ("작게 (360 × 470)", 360, 470),
                ("보통 (440 × 560)", 440, 560),
                ("크게 (560 × 680)", 560, 680),
                ("와이드 (900 × 640)", 900, 640),
            };
            foreach (var ps in presets)
            {
                var mi = new MenuItem { Header = ps.label };
                mi.Click += (_, _) => SetSize(ps.w, ps.h);
                size.Items.Add(mi);
            }

            var tray = new MenuItem { Header = "트레이 아이콘 사용 (작업표시줄·Alt+Tab에 표시, 닫기→트레이)", IsCheckable = true, IsChecked = _settings.TrayEnabled };
            tray.Click += (_, _) => SetTrayEnabled(!_settings.TrayEnabled);

            var focus = new MenuItem { Header = _focusMode ? "맨 앞 해제 (Esc)" : "맨 앞에 띄우기" };
            focus.Click += (_, _) => ToggleFocusMode();

            var auto = new MenuItem { Header = "Windows 시작 시 자동 실행", IsCheckable = true, IsChecked = IsAutoStart() };
            auto.Click += (_, _) =>
            {
                bool on = !IsAutoStart();
                SetAutoStart(on);
                _settings.AutoStart = on;
                SaveSettings();
            };

            var nextMon = new MenuItem { Header = "다른 모니터로 이동" };
            nextMon.Click += (_, _) => MoveToNextMonitor();

            var reset = new MenuItem { Header = "위치·크기 초기화" };
            reset.Click += (_, _) => ResetBounds();

            var quit = new MenuItem { Header = "위젯 종료" };
            quit.Click += (_, _) => ExitApp();

            menu.Items.Add(pin);
            menu.Items.Add(focus);
            menu.Items.Add(size);
            menu.Items.Add(nextMon);
            menu.Items.Add(tray);
            menu.Items.Add(auto);
            menu.Items.Add(reset);
            menu.Items.Add(new Separator());
            menu.Items.Add(quit);

            menu.Placement = System.Windows.Controls.Primitives.PlacementMode.Mouse;
            menu.IsOpen = true;
        }

        // ============ 바탕화면 부착 ============
        private void Window_SourceInitialized(object? sender, EventArgs e)
        {
            ApplyWindowMode();   // 트레이 모드면 일반 앱 창(작업표시줄+Alt+Tab), 아니면 도구 창(제외)
            HwndSource.FromHwnd(new WindowInteropHelper(this).Handle)?.AddHook(WndProc);   // 작업 영역, 해상도 바뀜(최대화 다시 맞추기)
            if (_settings.Maximized || _firstRun) MaximizeCore();   // 최대화로 닫았으면 최대화로 연다(평소 창은 ApplyWindowBounds 가 이미 놓았다)
        }

        // 창 노출 모드: 트레이 모드 = '일반 앱 창'(작업표시줄+Alt+Tab 노출, 최하위 강제 해제 → 다른 앱 쓰는 중 Alt+Tab으로 불러와 볼 수 있음).
        // 트레이 OFF = '바탕화면 위젯'(WS_EX_TOOLWINDOW로 작업표시줄·Alt+Tab 제외 + 항상 최하위).
        private void ApplyWindowMode()
        {
            bool normal = _settings.TrayEnabled;
            ShowInTaskbar = normal;   // WPF: 작업표시줄/Alt+Tab 등록(owner 정리 포함)
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            int ex = GetWindowLong(hwnd, GWL_EXSTYLE);
            if (normal) ex = (ex & ~WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW;   // 노출 강제(Alt+Tab 확실)
            else        ex = (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW;   // 제외
            SetWindowLong(hwnd, GWL_EXSTYLE, ex);
            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            Log("창 모드: " + (normal ? "일반(작업표시줄+Alt+Tab)" : "바탕화면 위젯(제외)"));
        }

        // 런타임 토글: 모드 재적용 + z-order 전환(일반=앞으로, 위젯=최하위)
        private void RefreshWindowMode()
        {
            ApplyWindowMode();
            if (_settings.TrayEnabled)
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd != IntPtr.Zero && IsVisible)
                {
                    SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                    Activate();
                }
            }
            else ApplyDesktopMode();   // 위젯 모드: 다시 최하위로
        }

        // ============ 콜드 스타트 로딩 표시 ============
        // 트레이 ON(일반 창 모드)에서만 표시. 위젯 모드는 조용히 시작해야 하고, WPF 렌더 영역이
        // 남은 채 바탕화면에 부착되면 그 영역이 검게 렌더되는 이슈가 있어 아예 띄우지 않는다.
        // 이전 회차 서빙 폴더 정리 — 현재 회차만 남긴다. 아직 잠긴 폴더는 실패해도 조용히 건너뛴다
        // (다음 실행에서 정리되므로 누적되지 않는다). 구버전이 쓰던 프로필 내부 폴더도 함께 치운다.
        private void PruneOldAppDirs(string appRoot, string keepDir)
        {
            try
            {
                foreach (var d in Directory.GetDirectories(appRoot))
                {
                    if (string.Equals(d, keepDir, StringComparison.OrdinalIgnoreCase)) continue;
                    try { Directory.Delete(d, true); } catch { }
                }
                // 옛 배치(프로필 내부)에서 넘어온 잔여물
                try
                {
                    string legacy = Path.Combine(_webviewDir, "app");
                    if (Directory.Exists(legacy)) Directory.Delete(legacy, true);
                }
                catch { }
                // 옛 배치(app 바로 아래 index.html)도 정리
                try
                {
                    string legacyFile = Path.Combine(appRoot, "index.html");
                    if (File.Exists(legacyFile)) File.Delete(legacyFile);
                }
                catch { }
            }
            catch { }
        }

        private void ShowLoading(string status)
        {
            try
            {
                if (!_settings.TrayEnabled) return;   // 위젯 모드에선 어떤 호출 경로에서도 뜨지 않게
                if (loadingPanel == null) return;
                if (loadingStatus != null) loadingStatus.Text = status;
                loadingPanel.Visibility = Visibility.Visible;
            }
            catch { }
        }

        // 로딩 표시 제거 — 반드시 시각 트리에서 내린다(Collapsed). 남겨두면 바탕화면 부착 시 검게 렌더될 수 있다.
        private void HideLoading()
        {
            try
            {
                if (loadingPanel == null) return;
                if (loadingPanel.Visibility == Visibility.Collapsed) return;
                if (loadingBar != null) loadingBar.IsIndeterminate = false;   // 애니메이션 타이머 정지
                loadingPanel.Visibility = Visibility.Collapsed;
                Log("로딩 표시 제거");
            }
            catch { }
        }

        // 바탕화면 배치: 창을 Progman 자식으로 reparent하면 일부 환경(VM/RDP/그래픽 제한)에서
        // WebView2가 흰 화면이 됨이 확인됨 → reparent하지 않고 '톱레벨 최하위'로 앱들 뒤(바탕화면 레이어)에 둔다.
        // (멀티 모니터 자유 배치도 가능해짐. 📌는 이동 잠금 역할.)
        private void ApplyDesktopMode()
        {
            if (_focusMode) return;   // 포커스 모드 중에는 최하위로 내리지 않음(늦은 타이머/핀 토글 방어)
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            SetParent(hwnd, IntPtr.Zero);   // 항상 톱레벨 (reparent 안 함 → 렌더 안전)
            if (_settings.TrayEnabled) { Log("일반 창 모드 — 최하위 강제 안 함"); return; }   // Alt+Tab으로 띄우면 앞에 와야 함
            SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            Log("바탕화면 모드 적용(톱레벨 최하위)");
        }

        private void Window_Deactivated(object? sender, EventArgs e)
        {
            if (_focusMode) return;   // 포커스 모드 중에는 맨 앞 유지(클릭해도 안 내려감)
            if (_settings.TrayEnabled) return;   // 일반 창 모드: 비활성화돼도 가라앉지 않음(Alt+Tab으로 보기)
            // 다른 창을 클릭해 비활성화되면 다시 최하위로 보내 바탕화면 뒤에 유지
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }

        private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
        {
            if (!ConfirmCloseIfUnsaved("창 닫기")) { e.Cancel = true; return; }   // §6 — 세션·시스템 종료는 묻지 않는다
            CloseSubWindows();   // 앱을 닫으면 열람 창과 관리 창도 닫는다. 그 창들의 자리를 먼저 _settings 에 남긴 뒤 아래에서 함께 저장한다
            SaveSettings();
            CleanupTray();   // 창이 실제로 닫히면 트레이 정리(잔상 방지)
            CleanupReminders();   // 열린 알림 창·타이머 정리
        }

        // ============ 트레이 아이콘 (옵션) ============
        // WinForms NotifyIcon을 WPF Dispatcher 펌프로 구동(Application.Run 미사용). 종료 시 1회 정리해 잔상 방지.
        private void EnsureTray()
        {
            if (_tray != null) return;
            try
            {
                var menu = new System.Windows.Forms.ContextMenuStrip();
                menu.Items.Add("보이기", null, (_, __) => ShowFromTray());
                menu.Items.Add("숨기기", null, (_, __) => HideToTray());
                menu.Items.Add(new System.Windows.Forms.ToolStripSeparator());
                menu.Items.Add("설정…", null, (_, __) => ShowSettingsMenu());
                menu.Items.Add(new System.Windows.Forms.ToolStripSeparator());
                menu.Items.Add("종료", null, (_, __) => ExitApp());
                _tray = new System.Windows.Forms.NotifyIcon
                {
                    Icon = BuildTrayIcon(),
                    Text = "수행과제 캘린더",
                    Visible = true,
                    ContextMenuStrip = menu
                };
                _tray.DoubleClick += (_, __) => ShowFromTray();
                _tray.MouseClick += (_, ev) => { if (ev.Button == System.Windows.Forms.MouseButtons.Left) ShowFromTray(); };
                Log("트레이 아이콘 생성");
            }
            catch (Exception ex) { Log("트레이 생성 오류: " + ex.Message); }
        }

        // 외부 .ico 의존 없이 코드로 브랜드 아이콘 비트맵을 그린다(단일파일 publish 안전, 오프라인). 32 기준 좌표를 크기에 비례 스케일.
        private static System.Drawing.Bitmap BuildBrandBitmap(int s)
        {
            var bmp = new System.Drawing.Bitmap(s, s);
            using var g = System.Drawing.Graphics.FromImage(bmp);
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            float u = s / 32f;   // 32px 기준 스케일
            using var bg = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(62, 91, 224)); // var(--accent)
            g.FillRectangle(bg, 0, 0, s, s);                       // 전체 채움(투명 픽셀 0 → HBITMAP 변환 시 검은 테두리 방지)
            using var white = new System.Drawing.SolidBrush(System.Drawing.Color.White);
            g.FillRectangle(white, 6 * u, 9 * u, 20 * u, 16 * u);  // 달력 본체
            using var top = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(46, 68, 173));
            g.FillRectangle(top, 6 * u, 9 * u, 20 * u, 5 * u);     // 상단 띠
            using var dot = new System.Drawing.SolidBrush(System.Drawing.Color.FromArgb(62, 91, 224));
            g.FillRectangle(dot, 9 * u, 17 * u, 4 * u, 4 * u); g.FillRectangle(dot, 15 * u, 17 * u, 4 * u, 4 * u); g.FillRectangle(dot, 21 * u, 17 * u, 3 * u, 4 * u);
            return bmp;
        }

        // 트레이 아이콘(NotifyIcon용 System.Drawing.Icon)
        private static System.Drawing.Icon BuildTrayIcon()
        {
            try
            {
                using var bmp = BuildBrandBitmap(32);
                IntPtr h = bmp.GetHicon();
                try { using var tmp = System.Drawing.Icon.FromHandle(h); return (System.Drawing.Icon)tmp.Clone(); }
                finally { DestroyIcon(h); }   // GDI 핸들 누수 방지
            }
            catch
            {
                try { var ico = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath ?? ""); if (ico != null) return ico; } catch { }
                return System.Drawing.SystemIcons.Application;
            }
        }

        // 창 아이콘(WPF Window.Icon) — 작업표시줄/Alt+Tab 버튼에 브랜드 아이콘 노출(트레이 모드에서 빈 아이콘 방지)
        private void ApplyWindowIcon()
        {
            try
            {
                using var bmp = BuildBrandBitmap(64);   // 크게 그려 작업표시줄/Alt+Tab에서 선명
                IntPtr hbmp = bmp.GetHbitmap();
                try
                {
                    var src = System.Windows.Interop.Imaging.CreateBitmapSourceFromHBitmap(
                        hbmp, IntPtr.Zero, System.Windows.Int32Rect.Empty,
                        System.Windows.Media.Imaging.BitmapSizeOptions.FromEmptyOptions());
                    src.Freeze();
                    Icon = src;
                }
                finally { DeleteObject(hbmp); }   // GDI 핸들 누수 방지
            }
            catch (Exception ex) { Log("창 아이콘 설정 오류: " + ex.Message); }
        }

        private void ShowFromTray()
        {
            Show();
            UnMinimize();   // 최소화된 채로 아이콘이나 '보이기' 를 누르면 되살린다(Show 만으로는 최소화가 풀리지 않는다)
            if (_settings.TrayEnabled) { Activate(); Log("트레이에서 복귀(앞으로)"); }   // 일반 창: 앞으로
            else { ApplyDesktopMode(); Log("트레이에서 복귀"); }                         // 위젯: 다시 최하위
        }

        private void HideToTray()
        {
            if (_focusMode) LeaveFront();   // 숨기면 맨 앞도 푼다(다시 보일 때 다른 창을 가리지 않게)
            if (_tray == null) EnsureTray();
            Hide();
            if (!_settings.TrayHintShown)
            {
                try { _tray?.ShowBalloonTip(3000, "수행과제 캘린더", "트레이로 숨겼습니다. 아이콘을 클릭하면 다시 표시됩니다.", System.Windows.Forms.ToolTipIcon.Info); } catch { }
                _settings.TrayHintShown = true; SaveSettings();
            }
            Log("트레이로 숨김");
        }

        private void SetTrayEnabled(bool on)
        {
            _settings.TrayEnabled = on;
            if (on) EnsureTray();
            //  숨김이나 최소화 상태에서 끄면 먼저 창 복귀(고립 방지). 트레이를 끈 위젯은 작업 표시줄 단추가 없어 최소화를 되돌릴 길이 없다.
            else { if (!IsVisible || WindowState == WindowState.Minimized) ShowFromTray(); DisposeTray(); }
            SaveSettings();
            SendTrayState();
            RefreshWindowMode();   // 작업표시줄/Alt+Tab 노출 + z-order 전환(일반↔위젯)
        }

        private void DisposeTray()
        {
            if (_tray == null) return;
            try
            {
                _tray.Visible = false;
                _tray.ContextMenuStrip?.Dispose();
                var ico = _tray.Icon; _tray.Icon = null;
                _tray.Dispose();
                if (ico != null && ico != System.Drawing.SystemIcons.Application) ico.Dispose();
            }
            catch { }
            _tray = null;
        }

        // App.OnExit / 크래시 훅 / 창 종료에서 호출 — 1회만 실제 정리
        public void CleanupTray() => DisposeTray();

        // 두 번째 인스턴스가 신호했을 때 — 이미 떠 있는(특히 바탕화면 모드라 안 보이는) 위젯을 앞으로 끌어올린다.
        public void SummonToFront()
        {
            try
            {
                if (!IsVisible) Show();
                if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
                bool prev = Topmost;
                Topmost = true;
                Activate();
                Topmost = prev;   // 원래 z-order 정책 복원(위젯 모드면 이후 동기화가 최하위 처리)
            }
            catch { }
        }

        private void ExitApp()
        {
            if (!ConfirmCloseIfUnsaved("종료")) return;   // §6 — 저장되지 않은 변경이 있으면 묻는다(「아니오」= 닫지 않음)
            DisposeTray();
            Application.Current.Shutdown();
        }

        private void SendTrayState()
        {
            try { _ = web.CoreWebView2?.ExecuteScriptAsync("window.__setTray && window.__setTray(" + (_settings.TrayEnabled ? "true" : "false") + ")"); } catch { }
        }
        private void SendFocusState()
        {
            try { _ = web.CoreWebView2?.ExecuteScriptAsync("window.__setFocus && window.__setFocus(" + (_focusMode ? "true" : "false") + ")"); } catch { }
        }

        private void SendWinState()
        {
            try { _ = web.CoreWebView2?.ExecuteScriptAsync("window.__setWinState && window.__setWinState('" + (_maximized ? "max" : "normal") + "')"); } catch { }
        }

        // ============ 맨 앞에 띄우기 (Topmost 만, 크기와 위치는 그대로) ============
        //  WINDOW-UI §2(2026-10-16): 예전에는 화면 가운데 1100x800 으로 키우고 뒤를 어둡게 했다. 크게 보기는 창 버튼 최대화가 맡고,
        //  이 기능은 다른 창들 위로 올리기만 한다. 다시 누르거나 Esc(웹이 "focus" 를 보낸다)로 푼다.
        //  WPF Topmost 속성을 쓴다. SummonToFront 가 Topmost 를 잠깐 바꿨다 되돌릴 때 이 상태를 그대로 돌려놓는다.
        private void ToggleFocusMode() { if (!_focusMode) EnterFront(); else LeaveFront(); }

        private void EnterFront()
        {
            if (_focusMode) return;
            //  숨었거나 최소화된 채로 누르면 맨 위로 올라가도 보이지 않는다. 먼저 보이게 한다(BUG-FOCUS-RESTORE).
            if (!IsVisible) Show();
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            _focusMode = true;                    // Topmost 보다 먼저: Deactivated/ApplyDesktopMode 가 최하위로 내리지 않게
            SyncWinTopmost();                     // 열람 창, 관리 창도 맨 위 띠로(메인 창보다 먼저 올려 메인 창이 그 위에 온다)
            Topmost = true;
            Activate();                           // Esc 수신용 키보드 포커스
            SendFocusState();
            Log("맨 앞에 띄우기 켬");
        }

        private void LeaveFront()
        {
            if (!_focusMode) return;
            _focusMode = false;
            Topmost = false;
            SyncWinTopmost();                     // 열람 창, 관리 창도 맨 위 띠에서 내린다(풀린 뒤에도 다른 창을 가리지 않게)
            ApplyDesktopMode();                   // 위젯 모드면 다시 최하위로(일반 창 모드는 그 자리)
            SendFocusState();
            Log("맨 앞에 띄우기 해제");
        }

        // ============ 창 버튼: 최소화, 최대화 (WINDOW-UI §1) ============
        //  WindowStyle=None + AllowsTransparency 라 WindowState.Maximized 는 작업 표시줄까지 덮는다. 그래서 최대화는 직전 좌표를
        //  _normalRect 에 두고 창을 그 모니터의 작업 영역(rcWork, 물리 px)에 직접 맞춘다. WindowState 는 Normal 그대로다.
        private void MinimizeWindow()
        {
            //  바탕화면 위젯 모드(트레이 끔)는 작업 표시줄 단추가 없어 최소화하면 되돌릴 길이 없다. 웹도 이 모드에서는 버튼을 숨긴다.
            if (!_settings.TrayEnabled) return;
            WindowState = WindowState.Minimized;
        }

        private void ToggleMaximize() { if (_maximized) RestoreFromMax(); else MaximizeWindow(); }

        private void MaximizeWindow()
        {
            if (_maximized) return;
            if (!IsVisible) Show();
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            MaximizeCore();
            SaveSettings();
        }

        //  시작 복원(SourceInitialized)에서도 부른다. 그때는 Show 와 저장을 부르지 않는다.
        private void MaximizeCore()
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero || _maximized || !GetWindowRect(hwnd, out _normalRect)) return;
            var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
            if (!GetMonitorInfo(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), ref mi)) return;
            var wa = mi.rcWork;                   // 그 창이 있는 모니터의 작업 영역(작업 표시줄 제외)
            _maximized = true;
            SetWindowPos(hwnd, IntPtr.Zero, wa.Left, wa.Top, wa.Right - wa.Left, wa.Bottom - wa.Top, SWP_NOZORDER | SWP_NOACTIVATE);
            SendWinState();
            Log($"최대화 ({wa.Left},{wa.Top} {wa.Right - wa.Left}x{wa.Bottom - wa.Top})");
        }

        private void RestoreFromMax()
        {
            if (!_maximized) return;
            var hwnd = new WindowInteropHelper(this).Handle;
            _maximized = false;
            if (hwnd != IntPtr.Zero)
            {
                //  화면 구성이 바뀌었을 수 있다: 복원 좌표를 그 자리에서 가장 가까운 모니터의 작업 영역 안으로 당긴다.
                //  ★ 물리 px 끼리 맞춘다. SystemParameters.VirtualScreen* 는 시스템 DPI 의 DIP 라, 창 DPI 를 곱하면
                //    모니터마다 배율이 다를 때 어긋난다. 모니터 하나에 맞추면 모니터 사이 빈 곳에 놓이지도 않는다.
                int w = _normalRect.Right - _normalRect.Left, h = _normalRect.Bottom - _normalRect.Top;
                int rx = _normalRect.Left, ry = _normalRect.Top;
                var nr = _normalRect;
                var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
                if (GetMonitorInfo(MonitorFromRect(ref nr, MONITOR_DEFAULTTONEAREST), ref mi))
                {
                    var wa = mi.rcWork;
                    w = Math.Min(w, wa.Right - wa.Left); h = Math.Min(h, wa.Bottom - wa.Top);
                    rx = Math.Min(Math.Max(rx, wa.Left), wa.Right - w);
                    ry = Math.Min(Math.Max(ry, wa.Top), wa.Bottom - h);
                }
                SetWindowPos(hwnd, IntPtr.Zero, rx, ry, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
            }
            SendWinState();
            SaveSettings();
            Log("이전 크기로");
        }

        //  최대화 중 제목줄을 끌면 Windows 처럼 평소 크기로 돌아와 커서 밑에 붙는다(위쪽은 그대로).
        //  웹은 최대화 중에 4px 넘게 움직여야 dragbegin 을 보낸다(그냥 누르거나 두 번 누르기로는 여기 오지 않는다).
        //  fxm = 끌기 칸 안에서 커서의 가로 위치(천분율), capw = 오른쪽 버튼 묶음 폭(물리 px). 복원된 창에서도 커서가
        //  끌기 칸 같은 비율 자리에 오게 한다. 값이 없으면 창 전체 비율로 놓는다.
        private void RestoreUnderCursor(IntPtr hwnd, int fxm, int capw)
        {
            int nw = _normalRect.Right - _normalRect.Left, nh = _normalRect.Bottom - _normalRect.Top;
            if (!_maximized || nw <= 0 || nh <= 0 || !GetCursorPos(out POINT pt) || !GetWindowRect(hwnd, out RECT cur)) return;
            int cw = Math.Max(1, cur.Right - cur.Left);
            int x = (fxm > 0 && fxm <= 1000 && capw > 0 && capw < nw)
                ? pt.X - (int)((long)fxm * (nw - capw) / 1000)
                : pt.X - (int)((long)(pt.X - cur.Left) * nw / cw);
            x = Math.Min(Math.Max(x, cur.Left), Math.Max(cur.Left, cur.Right - nw));
            _maximized = false;
            SetWindowPos(hwnd, IntPtr.Zero, x, cur.Top, nw, nh, SWP_NOZORDER | SWP_NOACTIVATE);
            SendWinState();
            Log("최대화 중 끌기: 평소 크기로");
        }

        //  Win+위 화살표 같은 시스템 최대화(WindowState.Maximized)는 작업 표시줄까지 덮는다. 바로 되돌리고 작업 영역 최대화로 바꾼다.
        //  바탕화면 위젯 모드(트레이 끔)에서 최소화되면(Win+아래 화살표 등) 바로 되살린다. 그 모드는 작업 표시줄 단추가 없어
        //  최소화하면 되돌릴 길이 없다. 창 버튼 최대화 중이었으면 Windows 의 Win+아래처럼 이전 크기로 돌린다.
        private void Window_StateChanged(object? sender, EventArgs e)
        {
            if (WindowState == WindowState.Minimized)
            {
                if (!_settings.TrayEnabled)
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        if (WindowState != WindowState.Minimized || _settings.TrayEnabled) return;
                        WindowState = WindowState.Normal;
                        if (_maximized) RestoreFromMax();
                        ApplyDesktopMode();
                        Log("위젯 모드 최소화 되돌림");
                    }));
                return;
            }
            if (WindowState != WindowState.Maximized) return;
            WindowState = WindowState.Normal;
            Dispatcher.BeginInvoke(new Action(() => { if (!_maximized) { MaximizeCore(); SaveSettings(); } }));
        }

        //  최소화를 푼다. 창 버튼 최대화(_maximized)에서 최소화했으면, 되살린 뒤 지금 모니터의 작업 영역에 다시 맞춘다(RefitMax).
        //  WindowState 는 Normal 로만 돌린다(이 창은 WindowState.Maximized 를 쓰지 않는다).
        private void UnMinimize()
        {
            if (WindowState != WindowState.Minimized) return;
            WindowState = WindowState.Normal;
            if (_maximized) RefitMax();
        }

        //  최대화 중에 작업 영역이 바뀌면(작업 표시줄 크기나 위치, 해상도, 모니터 구성) 지금 모니터의 작업 영역에 다시 맞춘다.
        //  _normalRect(복원 좌표)는 건드리지 않는다.
        private void RefitMax()
        {
            if (!_maximized || WindowState == WindowState.Minimized) return;
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            var mi = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
            if (!GetMonitorInfo(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), ref mi)) return;
            var wa = mi.rcWork;
            SetWindowPos(hwnd, IntPtr.Zero, wa.Left, wa.Top, wa.Right - wa.Left, wa.Bottom - wa.Top, SWP_NOZORDER | SWP_NOACTIVATE);
            Log($"최대화 다시 맞춤 ({wa.Left},{wa.Top} {wa.Right - wa.Left}x{wa.Bottom - wa.Top})");
        }

        private const int WM_SETTINGCHANGE = 0x001A, WM_DISPLAYCHANGE = 0x007E, SPI_SETWORKAREA = 0x002F;

        //  창 메시지 훅(Window_SourceInitialized 에서 건다). 작업 영역 바뀜(WM_SETTINGCHANGE + SPI_SETWORKAREA)과
        //  해상도 바뀜(WM_DISPLAYCHANGE)만 본다. 메시지는 그대로 흘려보낸다(handled 를 세우지 않는다).
        private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (_maximized && (msg == WM_DISPLAYCHANGE || (msg == WM_SETTINGCHANGE && wParam.ToInt64() == SPI_SETWORKAREA)))
                Dispatcher.BeginInvoke(new Action(RefitMax));   // 새 작업 영역이 자리 잡은 뒤에 맞춘다
            return IntPtr.Zero;
        }

        // ============ 자동 시작 ============
        private static string ExePath =>
            Environment.ProcessPath ?? Process.GetCurrentProcess().MainModule?.FileName ?? "";

        private static bool IsAutoStart()
        {
            try { using var k = Registry.CurrentUser.OpenSubKey(RunKeyPath); return k?.GetValue(RunValueName) != null; }
            catch { return false; }
        }

        private static void SetAutoStart(bool on)
        {
            try
            {
                using var k = Registry.CurrentUser.OpenSubKey(RunKeyPath, true)
                              ?? Registry.CurrentUser.CreateSubKey(RunKeyPath);
                if (k == null) return;
                if (on) k.SetValue(RunValueName, "\"" + ExePath + "\"");
                else k.DeleteValue(RunValueName, false);
            }
            catch (Exception ex) { Debug.WriteLine("자동 시작 설정 오류: " + ex); }
        }

        // 자동시작이 켜져 있으면(Run 값 존재) 그 경로가 현재 실행 중인 exe와 다를 때 현재 경로로 갱신한다.
        // 옛 빌드(예: widget\bin\Release\...) 경로가 stale로 남아 로그인 시 옛 exe가 단일인스턴스를
        // 선점해 새 배포본이 조용히 종료되던 문제(ISSUES #1)를 매 실행 시 자가 치유.
        private static void ReconcileAutoStart()
        {
            try
            {
                using var k = Registry.CurrentUser.OpenSubKey(RunKeyPath, true);
                if (k == null) return;                    // Run 키를 못 열면 정리할 것 없음(이후 k는 non-null → CS8602 해소)
                var cur = k.GetValue(RunValueName) as string;
                if (string.IsNullOrEmpty(cur)) return;    // 자동시작 꺼짐 → 새로 만들지 않음(사용자 선택 존중)
                var want = "\"" + ExePath + "\"";
                if (!string.Equals(cur.Trim(), want, StringComparison.OrdinalIgnoreCase))
                    k.SetValue(RunValueName, want);
            }
            catch (Exception ex) { Debug.WriteLine("자동시작 경로 정리 오류: " + ex); }
        }

        // ============ Win32 ============
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_APPWINDOW = 0x00040000;
        private static readonly IntPtr HWND_BOTTOM = new(1);
        private static readonly IntPtr HWND_TOPMOST = new(-1);
        private static readonly IntPtr HWND_NOTOPMOST = new(-2);
        private const uint SWP_NOSIZE = 0x0001, SWP_NOMOVE = 0x0002, SWP_NOZORDER = 0x0004, SWP_NOACTIVATE = 0x0010, SWP_FRAMECHANGED = 0x0020, SWP_SHOWWINDOW = 0x0040;

        [DllImport("user32.dll", SetLastError = true)] private static extern bool DestroyIcon(IntPtr hIcon);
        [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr hObject);

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string? lpClassName, string? lpWindowName);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        // ----- 멀티 모니터 -----
        [StructLayout(LayoutKind.Sequential)] private struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] private struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
        private const uint MONITOR_DEFAULTTONEAREST = 2;
        private delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdc, ref RECT lprc, IntPtr data);
        [DllImport("user32.dll")] private static extern bool GetCursorPos(out POINT pt);
        [DllImport("user32.dll")] private static extern IntPtr MonitorFromPoint(POINT pt, uint flags);
        [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] private static extern IntPtr MonitorFromRect(ref RECT lprc, uint flags);
        [DllImport("user32.dll")] private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
        [DllImport("user32.dll")] private static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorEnumProc callback, IntPtr data);
        [DllImport("user32.dll", SetLastError = true, EntryPoint = "GetWindowLongPtr")]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", SetLastError = true, EntryPoint = "GetWindowLong")]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll", SetLastError = true, EntryPoint = "SetWindowLongPtr")]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
        [DllImport("user32.dll", SetLastError = true, EntryPoint = "SetWindowLong")]
        private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

        private static int GetWindowLong(IntPtr hWnd, int nIndex) =>
            IntPtr.Size == 8 ? (int)GetWindowLongPtr64(hWnd, nIndex) : GetWindowLong32(hWnd, nIndex);

        private static void SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong)
        {
            if (IntPtr.Size == 8) SetWindowLongPtr64(hWnd, nIndex, new IntPtr(dwNewLong));
            else SetWindowLong32(hWnd, nIndex, dwNewLong);
        }
    }

    public class WidgetSettings
    {
        public double Left { get; set; } = double.NaN;
        public double Top { get; set; } = double.NaN;
        public double Width { get; set; } = 380;
        public double Height { get; set; } = 470;
        public bool AutoStart { get; set; } = true;
        public bool FirstRun { get; set; } = true;
        public bool Pinned { get; set; } = false;   // 첫 설치 기본: 부착 끔(옮기고 크기 바꿀 수 있게, 2026-11-02)
        public bool TrayEnabled { get; set; } = true;   // 첫 설치 기본: 트레이 켬 = 일반 앱 창(작업 표시줄, Alt+Tab). 위젯 모드로 깔리면 처음 쓰는 사람이 앱이 뜬 줄 모른다(2026-11-02 사용자). 설정 파일이 있는 사람은 그대로
        public bool TrayHintShown { get; set; } = false;  // '트레이로 숨김' 안내는 1회만
        public bool Maximized { get; set; } = false;      // 창 버튼 최대화로 닫았는지. Left..Height 는 그때도 최대화 직전 평소 창이다
        // 자동 업데이트 소스 폴더 URL(ftp:// · http(s):// · UNC/로컬 경로). 빈 값 = 업데이트 기능 휴면.
        public string UpdateSourceUrl { get; set; } = "";
        // 다른 사람 일정 보기 창(WINDOW-UI §4)의 마지막 자리. PC 에 하나다. null = 아직 연 적 없음(기본 크기로 연다)
        public PeerWindowBounds? Peer { get; set; }
        // 관리 창(ADMIN-WINDOW)의 마지막 자리. 열람 창과 따로 PC 에 하나다. null = 아직 연 적 없음(1200x800 으로 연다)
        public PeerWindowBounds? Admin { get; set; }
        // 근태 창(ATTENDANCE-PLAN §3.1)의 마지막 자리. 다른 창과 따로 PC 에 하나다. null = 아직 연 적 없음(1200x860 으로 연다)
        public PeerWindowBounds? Attend { get; set; }
    }

    // 따로 뜨는 창의 자리(DIP). 열람 창부터 쓰던 이름 그대로 관리 창도 같은 모양을 쓴다.
    // Left..Height 는 평소 창이다(최대화로 닫았어도 그 직전 자리). Maximized 면 최대화로 연다.
    public class PeerWindowBounds
    {
        public double Left { get; set; }
        public double Top { get; set; }
        public double Width { get; set; }
        public double Height { get; set; }
        public bool Maximized { get; set; }
    }
}
