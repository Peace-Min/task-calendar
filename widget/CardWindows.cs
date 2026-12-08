using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Threading;

namespace TaskCalendarWidget
{
    // ================================================================================
    //  카드뷰 공용 틀(docs/NOTICE-DELIVERY.md 1-3, 2, 3)
    // ================================================================================
    //  일정 미리알림 카드(ReminderWindow)와 알림 카드(NoticeCardWindow)가 같은 틀을 쓴다.
    //  틀이 맡는 것: 테두리 모서리와 그림자, 머리 띠(색, 왼쪽 글, 오른쪽 시각과 ✕), 본문 자리(Body),
    //  Topmost, 작업 표시줄 단추, 포커스를 뺏지 않음, 화면 오른쪽 아래 쌓기(CardStack), FlashWindowEx, 테마 팔레트.
    //  틀은 무엇을 보일지 정하지 않는다. 내용과 단추 동작은 파생 창이 정한다.
    internal abstract class CardWindowBase : Window
    {
        [DllImport("user32.dll")] private static extern bool FlashWindowEx(ref FLASHWINFO pwfi);
        [StructLayout(LayoutKind.Sequential)] private struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags; public uint uCount; public uint dwTimeout; }
        private const uint FLASHW_ALL = 3, FLASHW_TIMERNOFG = 12;

        public const double CardWidth = 300;   // 미리알림과 알림 카드의 창 폭(그림자 여백 포함)

        public bool Alive { get; private set; } = true;
        protected readonly Border Card, Head;
        protected readonly TextBlock HeadLeft, HeadRight;
        protected readonly StackPanel Body;

        protected static SolidColorBrush SB(string hex) => new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex));

        //  headColor = 머리 띠와 테두리 색, headText = 머리 글자 색, panel = 본문 바탕색
        protected CardWindowBase(string windowTitle, string headColor, string headText, string panel, string leftText, string rightText)
        {
            Title = windowTitle; Width = CardWidth; SizeToContent = SizeToContent.Height;
            WindowStyle = WindowStyle.None; ResizeMode = ResizeMode.NoResize;
            Topmost = true; ShowInTaskbar = true; ShowActivated = false;
            AllowsTransparency = true; Background = Brushes.Transparent;
            WindowStartupLocation = WindowStartupLocation.Manual;

            Card = new Border
            {
                CornerRadius = new CornerRadius(12), Background = SB(panel),
                BorderBrush = SB(headColor), BorderThickness = new Thickness(2), Margin = new Thickness(10),
                Effect = new DropShadowEffect { BlurRadius = 22, ShadowDepth = 4, Opacity = 0.4, Color = Colors.Black },
                SnapsToDevicePixels = true,
            };
            var root = new StackPanel();

            //  머리 띠: 왼쪽 글, 오른쪽 시각과 닫기(✕)
            Head = new Border { Background = SB(headColor), Padding = new Thickness(12, 7, 9, 7) };
            var hg = new Grid();
            hg.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            hg.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            HeadLeft = new TextBlock { Text = leftText, Foreground = SB(headText), FontSize = 12.5, FontWeight = FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center };
            var hr = new StackPanel { Orientation = Orientation.Horizontal };
            HeadRight = new TextBlock { Text = rightText, Foreground = SB(headText), FontSize = 12, Opacity = 0.92, Margin = new Thickness(0, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
            hr.Children.Add(HeadRight);
            var x = new TextBlock { Text = "✕", Foreground = SB(headText), FontSize = 12, Opacity = 0.9, Cursor = Cursors.Hand, VerticalAlignment = VerticalAlignment.Center };
            x.MouseLeftButtonUp += (_, _) => OnCloseClick();
            hr.Children.Add(x);
            Grid.SetColumn(HeadLeft, 0); Grid.SetColumn(hr, 1);
            hg.Children.Add(HeadLeft); hg.Children.Add(hr);
            Head.Child = hg;

            Body = new StackPanel { Margin = new Thickness(14, 12, 14, 13) };

            root.Children.Add(Head);
            root.Children.Add(Body);
            Card.Child = root;
            Content = Card;

            //  높이가 바뀌면(내용 갱신, 첫 렌더) 쌓기를 다시 맞춘다. 닫히면 쌓기에서 빠지고 나머지가 내려온다.
            SizeChanged += (_, _) => CardStack.Relayout();
            Closed += (_, _) => { Alive = false; CardStack.Remove(this); };
        }

        //  머리의 ✕. 기본은 치우기(닫기)다. 알림 카드는 웹에 'ack' 를 알리도록 바꾼다.
        protected virtual void OnCloseClick() => CloseHard();

        //  머리 띠와 테두리 색을 함께 바꾼다(미리알림 단계 갱신).
        protected void SetHeadColor(string hex)
        {
            Head.Background = SB(hex);
            Card.BorderBrush = SB(hex);
        }

        //  카드 단추. filled = 진한 채움(미리알림의 확인 단추와 같은 색), 아니면 테두리만.
        protected static Border MakeButton(string text, RemTheme pal, bool filled, Action onClick)
        {
            var b = new Border
            {
                Background = filled ? SB(pal.BtnBg) : Brushes.Transparent,
                BorderBrush = filled ? null : SB(pal.Line), BorderThickness = filled ? new Thickness(0) : new Thickness(1.5),
                CornerRadius = new CornerRadius(8), Cursor = Cursors.Hand,
            };
            b.Child = new TextBlock
            {
                Text = text, Foreground = SB(filled ? pal.BtnText : pal.Text), FontSize = 13.5, FontWeight = FontWeights.SemiBold,
                HorizontalAlignment = HorizontalAlignment.Center, Margin = filled ? new Thickness(0, 9, 0, 9) : new Thickness(0, 7.5, 0, 7.5),
            };
            b.MouseEnter += (_, _) => b.Opacity = 0.9;
            b.MouseLeave += (_, _) => b.Opacity = 1.0;
            b.MouseLeftButtonUp += (_, _) => { try { onClick(); } catch { } };
            return b;
        }

        //  화면 오른쪽 아래에 띄운다. 쌓기 순서의 맨 위(마지막)로 들어간다.
        public void ShowCard()
        {
            CardStack.Add(this);
            CardStack.Place(this);   // 첫 렌더 전에는 추정 높이로 놓는다
            Show();
            //  실제 높이로 위치 보정(첫 렌더 후)
            Dispatcher.BeginInvoke(new Action(CardStack.Relayout), DispatcherPriority.Loaded);
            Flash();
        }

        //  같은 창을 다시 알린다(내용 갱신 뒤). z-order 를 위로 올리고 다시 깜빡인다.
        protected void Raise()
        {
            Topmost = false; Topmost = true;   // z-order 위로
            Flash();
        }

        protected void Flash()
        {
            try
            {
                var h = new WindowInteropHelper(this).Handle;
                if (h == IntPtr.Zero) return;
                var fi = new FLASHWINFO { cbSize = (uint)Marshal.SizeOf<FLASHWINFO>(), hwnd = h, dwFlags = FLASHW_ALL | FLASHW_TIMERNOFG, uCount = uint.MaxValue, dwTimeout = 0 };
                FlashWindowEx(ref fi);
            }
            catch { }
        }

        public void CloseHard()
        {
            Alive = false;
            try { Close(); } catch { }
        }

        //  테마별 카드 팔레트(앱 6테마). 머리 띠와 테두리 색은 파생 창이 따로 정한다(미리알림 단계색, 알림 고정색).
        internal static RemTheme Palette(string theme) => theme switch
        {
            "dark"     => new RemTheme { Panel = "#1a2031", Text = "#e6e9f2", Muted = "#a8b0c3", Line = "#3a4357", BtnBg = "#e9ecf4", BtnText = "#141a28", HeadText = "#ffffff" },
            "forest"   => new RemTheme { Panel = "#ffffff", Text = "#1d2a22", Muted = "#54665b", Line = "#c3d6c8", BtnBg = "#243027", BtnText = "#ffffff", HeadText = "#ffffff" },
            "sepia"    => new RemTheme { Panel = "#fbf6ec", Text = "#4a3a28", Muted = "#7a6a52", Line = "#d4c2a3", BtnBg = "#3a2e20", BtnText = "#fbf6ec", HeadText = "#ffffff" },
            "contrast" => new RemTheme { Panel = "#ffffff", Text = "#000000", Muted = "#2a2a2a", Line = "#111111", BtnBg = "#000000", BtnText = "#ffffff", HeadText = "#000000" },
            _          => new RemTheme { Panel = "#ffffff", Text = "#1d2433", Muted = "#5b6373", Line = "#d6dbe6", BtnBg = "#2a2f3a", BtnText = "#ffffff", HeadText = "#ffffff" },
        };
    }

    internal sealed class RemTheme
    {
        public string Panel = "", Text = "", Muted = "", Line = "", BtnBg = "", BtnText = "", HeadText = "";
    }

    // ================================================================================
    //  공용 쌓기: 열린 카드 목록 하나(아래에서 위 순서). 미리알림 카드와 알림 카드가 같은 자리에 위로 쌓인다.
    // ================================================================================
    //  맨 아래 카드는 작업 영역 아래 끝에서 16 위, 그 위 카드는 아래 카드 위로 8 간격. 카드가 닫히면 Remove 가
    //  나머지를 다시 놓는다(위 카드들이 내려온다). 모든 카드의 높이가 같으면 옛 ShowReminder(stackIndex) 의 자리와 같다.
    //  UI 스레드에서만 부른다.
    internal static class CardStack
    {
        private const double Edge = 16, Gap = 8, EstHeight = 160;
        private static readonly List<CardWindowBase> _order = new();

        public static IReadOnlyList<CardWindowBase> Order => _order;

        public static void Add(CardWindowBase w)
        {
            if (!_order.Contains(w)) _order.Add(w);
        }

        public static void Remove(CardWindowBase w)
        {
            _order.Remove(w);
            Relayout();
        }

        private static double H(CardWindowBase w) => w.ActualHeight > 0 ? w.ActualHeight : EstHeight;

        //  한 카드의 자리(아래 카드들의 높이를 더한 위). 아직 그리지 않은 카드는 추정 높이를 쓴다.
        public static void Place(CardWindowBase w)
        {
            var wa = SystemParameters.WorkArea;
            double bottom = wa.Bottom - Edge;
            foreach (var c in _order)
            {
                if (ReferenceEquals(c, w)) break;
                bottom -= H(c) + Gap;
            }
            try { w.Left = wa.Right - w.Width - Edge; w.Top = bottom - H(w); } catch { }
        }

        public static void Relayout()
        {
            _order.RemoveAll(c => !c.Alive);
            var wa = SystemParameters.WorkArea;
            double bottom = wa.Bottom - Edge;
            foreach (var c in _order.ToList())
            {
                try { c.Left = wa.Right - c.Width - Edge; c.Top = bottom - H(c); } catch { }
                bottom -= H(c) + Gap;
            }
        }
    }

    // ================================================================================
    //  알림 카드(카드뷰, docs/NOTICE-DELIVERY.md 3, 4). 한 장만 띄운다. 무엇을 보일지는 웹이 정한다.
    // ================================================================================
    internal sealed class NoticeCardData
    {
        public string Key = "", Tag = "", TagBg = "", TagFg = "", Title = "", Line2 = "", Line3 = "", At = "";
        public bool Multi;
    }

    internal sealed class NoticeCardWindow : CardWindowBase
    {
        public const string HeadColor = "#8a5a2b";   // 머리 띠 색. 테마와 무관하게 고정, 글자는 흰색
        private readonly Action<string, string> _onAction;   // (동작 'open' 또는 'ack', key)
        private NoticeCardData _data;

        public string Key => _data.Key;

        public NoticeCardWindow(NoticeCardData data, RemTheme pal, Action<string, string> onAction)
            : base("알림", HeadColor, "#ffffff", pal.Panel, "알림", data.At)
        {
            _onAction = onAction;
            _data = data;
            Fill(data, pal);
        }

        //  ✕ 는 확인과 같다(카드만 닫고 웹에 'ack')
        protected override void OnCloseClick() => Fire("ack");

        private bool _fired, _quiet;

        //  호스트가 닫을 때(noticeCardClose, 계정 전환, 종료, 단추 뒤). 웹에 다시 알리지 않는다
        public void CloseQuiet() { _quiet = true; CloseHard(); }

        private void Fire(string act)
        {
            if (_fired) return;
            _fired = true;
            try { _onAction(act, _data.Key); } catch { }
        }

        //  창 쪽에서 닫힌 경우(작업 표시줄 닫기, Alt+F4)도 웹에 'ack' 를 보내 웹의 카드 상태가 남지 않게 한다(리뷰 P2)
        protected override void OnClosed(EventArgs e)
        {
            base.OnClosed(e);
            if (!_quiet && !_fired) Fire("ack");
        }

        //  같은 창의 내용을 바꾸고 다시 깜빡인다
        public void UpdateCard(NoticeCardData data, RemTheme pal)
        {
            if (!Alive) return;
            try { Fill(data, pal); Raise(); } catch { }
        }

        //  본문 세 줄과 단추 둘. 1줄 = [태그] 제목(여러 건이면 태그 없이 제목만), 2줄 = line2, 3줄 = line3(흐린 글자).
        private void Fill(NoticeCardData d, RemTheme pal)
        {
            _data = d;
            Card.Background = SB(pal.Panel);
            HeadRight.Text = d.At;
            Body.Children.Clear();

            var l1 = new DockPanel { LastChildFill = true };
            if (!d.Multi && d.Tag.Length > 0)
            {
                var chip = new Border { Background = SB(d.TagBg), CornerRadius = new CornerRadius(4), Padding = new Thickness(6, 1, 6, 1), Margin = new Thickness(0, 0, 7, 0), VerticalAlignment = VerticalAlignment.Center };
                chip.Child = new TextBlock { Text = d.Tag, Foreground = SB(d.TagFg), FontSize = 11, FontWeight = FontWeights.Bold };
                DockPanel.SetDock(chip, Dock.Left);
                l1.Children.Add(chip);
            }
            l1.Children.Add(new TextBlock { Text = d.Title, Foreground = SB(pal.Text), FontSize = 14.5, FontWeight = FontWeights.SemiBold, TextTrimming = TextTrimming.CharacterEllipsis, TextWrapping = TextWrapping.NoWrap, VerticalAlignment = VerticalAlignment.Center });
            Body.Children.Add(l1);
            Body.Children.Add(new TextBlock { Text = d.Line2, Foreground = SB(pal.Text), FontSize = 12.5, Margin = new Thickness(0, 6, 0, 0), TextTrimming = TextTrimming.CharacterEllipsis, TextWrapping = TextWrapping.NoWrap });
            Body.Children.Add(new TextBlock { Text = d.Line3, Foreground = SB(pal.Muted), FontSize = 12.5, Margin = new Thickness(0, 3, 0, 0), TextTrimming = TextTrimming.CharacterEllipsis, TextWrapping = TextWrapping.NoWrap });

            var bg = new Grid { Margin = new Thickness(0, 12, 0, 0) };
            bg.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            bg.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(8) });
            bg.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            var open = MakeButton("보기", pal, true, () => Fire("open"));
            var ack = MakeButton("확인", pal, false, () => Fire("ack"));
            Grid.SetColumn(open, 0); Grid.SetColumn(ack, 2);
            bg.Children.Add(open); bg.Children.Add(ack);
            Body.Children.Add(bg);
        }
    }
}
