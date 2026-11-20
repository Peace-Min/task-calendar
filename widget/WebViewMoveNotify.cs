using System;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace TaskCalendarWidget
{
    //  창을 옮긴 뒤 WebView2 에 부모 창 위치가 바뀌었다고 알린다(docs/WEBVIEW-MOVE-NOTIFY.md).
    //  원인: WPF WebView2 는 창 전체가 화면에서 움직일 때 NotifyParentWindowPositionChanged 를 부르지 않는다.
    //  그래서 옮긴 뒤 처음 여는 콤보박스 목록이 낡은 창 자리 기준으로 떨어져 뜬다.
    //  공개 API 로 컨트롤러를 얻는 길이 없어 비공개 필드 m_webview2Base 의 internal 속성을 리플렉션으로 읽는다.
    //  SDK 를 올려 이름이 바뀌면 로그 한 번 남기고 고치기 전처럼 동작한다(tests/webview-move-notify.test.mjs 지킴이가 먼저 깨진다).
    internal static class WebViewMoveNotify
    {
        private static bool _looked;          // 찾기를 이미 했는가(실패도 기억해 다시 찾지 않는다)
        private static FieldInfo? _baseField;
        private static PropertyInfo? _ctlProp;
        private static bool _logged;          // 실패 로그는 프로세스 전체에서 한 번만

        //  LocationChanged 에서 부른다. UI 스레드 전용. 밖으로 예외를 던지지 않는다.
        internal static void Notify(WebView2 web, Action<string> log)
        {
            try
            {
                if (!_looked)
                {
                    _looked = true;
                    _baseField = typeof(WebView2).GetField("m_webview2Base", BindingFlags.NonPublic | BindingFlags.Instance);
                    _ctlProp = _baseField?.FieldType.GetProperty("CoreWebView2Controller", BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance);
                    if (_ctlProp == null || _ctlProp.PropertyType != typeof(CoreWebView2Controller))
                    {
                        _ctlProp = null;
                        LogOnce(log, "WebView2 위치 알림 끔: 컨트롤러 경로를 찾지 못함(SDK 바뀜)");
                    }
                }
                if (_baseField == null || _ctlProp == null) return;
                var wb = _baseField.GetValue(web);
                if (wb == null) return;
                //  웹 초기화 전이나 닫힌 뒤에는 컨트롤러가 없다. 실패가 아니니 조용히 넘어간다.
                if (_ctlProp.GetValue(wb) is not CoreWebView2Controller ctl) return;
                ctl.NotifyParentWindowPositionChanged();
            }
            catch (Exception ex)
            {
                LogOnce(log, "WebView2 위치 알림 실패: " + ex.Message);
            }
        }

        private static void LogOnce(Action<string> log, string msg)
        {
            if (_logged) return;
            _logged = true;
            try { log(msg); } catch { }
        }
    }
}
