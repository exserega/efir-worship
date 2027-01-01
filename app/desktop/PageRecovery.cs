using Microsoft.Web.WebView2.Core;

namespace Efir.Desktop;

internal sealed class RecoveryLimit
{
    private readonly Queue<long> _attempts = new();

    internal bool TryStart(long now)
    {
        while (_attempts.TryPeek(out long oldest) && now - oldest >= 60000) _attempts.Dequeue();
        if (_attempts.Count >= 3) return false;
        _attempts.Enqueue(now);
        return true;
    }
}

internal sealed class PageRecovery(ConsoleWindow window, CoreWebView2 browser) : IDisposable
{
    private readonly System.Windows.Forms.Timer _reload = new() { Interval = 1500 };
    private long? _hungSince;
    private bool _stopped;

    internal void Attach()
    {
        _reload.Tick += (_, _) => Recover();
        browser.NavigationStarting += (_, _) =>
        {
            _reload.Stop();
            _hungSince = null;
        };
        browser.ProcessFailed += (_, e) =>
        {
            if (_stopped || window.IsDisposed || window.RestartRequested) return;
            switch (e.ProcessFailedKind)
            {
                case CoreWebView2ProcessFailedKind.RenderProcessExited:
                    _hungSince = null;
                    _reload.Start();
                    break;
                case CoreWebView2ProcessFailedKind.RenderProcessUnresponsive when !_reload.Enabled:
                    CheckHang(Environment.TickCount64);
                    break;
            }
        };
    }

    private async void CheckHang(long now)
    {
        if (_hungSince is long start)
        {
            if (now - start >= 14500)
            {
                _hungSince = null;
                window.BeginInvoke(Recover);
            }
            return;
        }

        // Ответ между двумя сигналами означает, что это разные зависания.
        _hungSince = now;
        try
        {
            await browser.ExecuteScriptAsync("0");
            if (_hungSince == now) _hungSince = null;
        }
        catch (InvalidOperationException) { }
        catch (System.Runtime.InteropServices.COMException) { }
    }

    private void Recover()
    {
        _reload.Stop();
        if (_stopped || window.IsDisposed || window.RestartRequested) return;
        if (window.Limit.TryStart(Environment.TickCount64))
        {
            try { browser.Reload(); return; }
            catch (InvalidOperationException) { window.RequestRestart(); return; }
            catch (System.Runtime.InteropServices.COMException) { window.RequestRestart(); return; }
        }
        _stopped = true;
        MessageBox.Show(window, DesktopLanguage.T("Страница несколько раз перестала отвечать. Автовосстановление остановлено. Откройте окно заново."), DesktopLanguage.T("Эфир"));
    }

    public void Dispose()
    {
        _stopped = true;
        _reload.Dispose();
    }
}
