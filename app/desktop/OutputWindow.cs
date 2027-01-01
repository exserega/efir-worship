using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Efir.Desktop;

internal sealed class OutputWindow : ConsoleWindow
{
    private const int InitialDelay = 2500;
    private readonly System.Windows.Forms.Timer _retry = new() { Interval = InitialDelay };
    private readonly System.Windows.Forms.Timer _startup = new() { Interval = 15000 };
    private readonly Uri _address;
    private JsonElement? _settings;
    internal JsonElement? Settings => _settings;
    internal event Action? Changed;
    internal string Status { get; private set; } = "loading";

    internal OutputWindow(Uri address, string label, Rectangle bounds, JsonElement? settings)
        : base(address, (DesktopLanguage.English ? $"Efir — {label}" : $"Эфир — {label}"), output: true)
    {
        _address = address;
        _settings = settings;
        ShowInTaskbar = false;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.Black;
        Bounds = bounds;
        Opacity = 0;
        _startup.Tick += (_, _) =>
        {
            _startup.Stop();
            if (Status == "loading") SetStatus("error");
        };
        Shown += (_, _) => _startup.Start();
        View.DefaultBackgroundColor = Color.Black;
        View.CoreWebView2InitializationCompleted += (_, args) =>
        {
            if (!args.IsSuccess) { SetStatus("error"); return; }
            var browser = View.CoreWebView2;
            browser.Settings.IsZoomControlEnabled = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.WebMessageReceived += (_, e) =>
            {
                if (e.Source != _address.AbsoluteUri || !e.WebMessageAsJson.StartsWith('"')) return;
                var message = e.TryGetWebMessageAsString();
                if (message == "output-ready") Configure(_settings);
                if (message is "output-off" or "output-on" or "output-lost")
                {
                    _retry.Stop();
                    _retry.Interval = InitialDelay;
                    if (message != "output-lost") Opacity = 1;
                    SetStatus(message == "output-on" ? "live" : message == "output-off" ? "ready" : "lost");
                }
            };
            browser.NavigationCompleted += (_, e) =>
            {
                if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) Recover();
            };
            browser.ProcessFailed += (_, e) =>
            {
                if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited
                    or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) Recover();
                else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                    _retry.Stop();
            };
        };
        _retry.Tick += (_, _) =>
        {
            _retry.Stop();
            _retry.Interval = Math.Min(15000, _retry.Interval * 2);
            if (!IsDisposed && MainWindow?.RestartRequested != true && View.CoreWebView2 is { } browser)
                try { browser.Navigate(_address.AbsoluteUri); }
                catch (InvalidOperationException) { Recover(); }
                catch (System.Runtime.InteropServices.COMException) { Recover(); }
        };
    }

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            const int toolWindow = 0x80, noActivate = 0x08000000, appWindow = 0x40000;
            cp.ExStyle = (cp.ExStyle & ~appWindow) | toolWindow | noActivate;
            return cp;
        }
    }

    internal void Configure(JsonElement? settings)
    {
        _settings = settings;
        if (IsDisposed || View.CoreWebView2 is not { } browser) return;
        browser.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "output-settings", settings }));
    }

    private void Recover()
    {
        if (IsDisposed) return;
        View.Visible = false;
        SetStatus("error");
        _retry.Start();
    }

    private void SetStatus(string value)
    {
        if (IsDisposed) return;
        if (value is "ready" or "live") View.Visible = true;
        _startup.Stop();
        if (Status == value) return;
        Status = value;
        Changed?.Invoke();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { _retry.Dispose(); _startup.Dispose(); }
        base.Dispose(disposing);
    }
}
