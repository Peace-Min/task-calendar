using System;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace TaskCalendarWidget
{
    // ============ 화면 엔진(WebView2) 켜기 (docs/WEBVIEW-LOCAL-NAME.md) ============
    //  앱 화면의 주소 tcapp.local 은 앱 안에서만 쓰는 이름인데, 브라우저는 화면을 읽을 때마다 윈도우에 이 이름을 묻는다.
    //  윈도우는 처음 묻는 .local 이름을 2초 넘게 찾는다. 그동안 화면이 멈춰 창과 앱 시작이 2초씩 늦었다.
    //  HostRules 는 이 이름을 브라우저 안에서 끝내 윈도우에 묻지 않게 한다. 이름(출처)은 그대로라 localStorage 도 그대로다.
    internal static class WebViewStart
    {
        internal const string HostRules = " --host-resolver-rules=\"MAP tcapp.local 127.0.0.1,MAP *.tcapp.local 127.0.0.1\"";

        //  같은 사용자 데이터 폴더를 다른 실행 인자로 열면 0x8007139F 로 실패한다.
        //  업데이트 바로 뒤처럼 옛 판의 브라우저 프로세스가 아직 남은 때다. 잠깐씩 기다리고, 끝내 남아 있으면 옛 인자로 켠다.
        private const int ArgsMismatch = unchecked((int)0x8007139F);
        private const int MaxRetry = 12;
        private const int RetryDelayMs = 500;

        internal static async Task<CoreWebView2Environment> StartAsync(WebView2 web, string userDataDir, string args, Action<string> log)
        {
            for (int n = 0; ; n++)
            {
                bool last = n >= MaxRetry;
                try
                {
                    var opts = new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = last ? args : args + HostRules };
                    var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, opts);
                    await web.EnsureCoreWebView2Async(env);
                    if (n > 0) log("WebView2 다시 시도 " + n + "번 뒤 준비" + (last ? "(이름 규칙 없이)" : ""));
                    return env;
                }
                catch (Exception ex) when (!last && (ex.HResult == ArgsMismatch || ex.InnerException?.HResult == ArgsMismatch))
                {
                    if (n == 0) log("WebView2: 이전 브라우저 프로세스가 남아 있어 기다림");
                    await Task.Delay(RetryDelayMs);
                }
            }
        }
    }
}
