using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Efir.Desktop;

internal class ConsoleWindow : Form
{
    protected readonly WebView2 View = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(24, 25, 27) };
    protected MicrophoneAccess? Microphone { get; private set; }
    private readonly Uri _address;
    private readonly bool _output;
    private readonly StartupPanel? _startup;
    internal event Action<Uri>? LinkRequested;
    internal Uri Address => _address;
    internal RecoveryLimit Limit = new();
    /// <summary>The page opens only after the local server answers.</summary>
    internal Task Ready = Task.CompletedTask;
    internal bool RestartRequested { get; private set; }
    internal ConsoleWindow? MainWindow;

    internal void RequestRestart()
    {
        if (MainWindow != null) { MainWindow.RequestRestart(); return; }
        if (RestartRequested || IsDisposed || Disposing) return;
        RestartRequested = true;
        // Освобождаем WebView2 только после выхода из обработчика сбоя.
        BeginInvoke(Close);
    }

    internal ConsoleWindow(Uri address, string title, bool output = false)
    {
        Text = title;
        _address = address;
        _output = output;
        BackColor = Color.FromArgb(24, 25, 27);
        Controls.Add(View);
        if (!output)
        {
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            _startup = new StartupPanel();
            Controls.Add(_startup);
            _startup.BringToFront();
        }
        Shown += async (_, _) => await OpenPage();
    }

    protected override bool ShowWithoutActivation => _output;

    internal void ShowProgress(string text)
    {
        if (_startup is { IsDisposed: false } panel) panel.Explain(text);
    }

    private async Task OpenPage()
    {
        try
        {
            // По окну зала никто не щёлкает. Без этого разрешения звук ролика на выбранный выход не запускается.
            var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: DeskFolder.WebView, options: options);
            if (IsDisposed) return;
            await View.EnsureCoreWebView2Async(environment);
            await Ready;
            if (IsDisposed) return;
            var browser = View.CoreWebView2;
            browser.Settings.AreBrowserAcceleratorKeysEnabled = false;
            browser.Settings.AreDevToolsEnabled = false;
            browser.Settings.AreDefaultContextMenusEnabled = !_output;
            browser.ProcessFailed += (_, e) =>
            {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) RequestRestart();
            };
            if (!_output)
            {
                Microphone = new MicrophoneAccess(this, browser, _address);
                var recovery = new PageRecovery(this, browser);
                recovery.Attach();
                Disposed += (_, _) => recovery.Dispose();
            }
            if (_output)
                browser.WebMessageReceived += (_, message) =>
                {
                    if (!IsLocal(message.Source)) return;
                    if (message.WebMessageAsJson == "\"output-off\"") Hide();
                    if (message.WebMessageAsJson == "\"output-on\"" && !Visible) Show();
                };
            if (_output && _address.AbsolutePath == "/display/audience")
                browser.PermissionRequested += (_, request) =>
                {
                    if (request.PermissionKind == CoreWebView2PermissionKind.Autoplay && IsLocal(request.Uri))
                    {
                        request.SavesInProfile = false;
                        request.State = CoreWebView2PermissionState.Allow;
                    }
                };
            browser.NavigationStarting += (_, eventArgs) => eventArgs.Cancel = !IsLocal(eventArgs.Uri);
            browser.NewWindowRequested += (_, eventArgs) =>
            {
                eventArgs.Handled = true;
                if (IsLocal(eventArgs.Uri)) LinkRequested?.Invoke(new Uri(eventArgs.Uri));
            };
            browser.NavigationCompleted += (_, eventArgs) =>
            {
                if (eventArgs.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                _startup?.Dispose();
                if (!eventArgs.IsSuccess && !_output && !RestartRequested)
                    MessageBox.Show(this, (DesktopLanguage.English ? $"The desk at {_address} is unavailable. Once the server starts, choose View → Reload desk." : $"Пульт недоступен по адресу {_address}. После запуска сервера выберите «Вид → Обновить пульт»."), DesktopLanguage.T("Эфир"));
            };
            if (_output)
                View.KeyDown += (_, eventArgs) =>
                {
                    if (eventArgs.KeyCode != Keys.Escape) return;
                    eventArgs.Handled = true;
                    BeginInvoke(Close);
                };
            var page = _address;
            if (!_output && page.Query.Length == 0 && page.AbsolutePath is ("/" or "/scripture" or "/scripture/assistant"))
                page = new UriBuilder(page) { Query = "capture=desktop" }.Uri;
            browser.Navigate(page.AbsoluteUri);
        }
        catch (ServerFailure failure) when (!IsDisposed)
        {
            MessageBox.Show(this, failure.Message, DesktopLanguage.T("Эфир"), MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
        catch (Exception error) when (!IsDisposed)
        {
            _startup?.Dispose();
            MessageBox.Show(this, (DesktopLanguage.English ? $"Could not open the desk.\n{error.Message}" : $"Не удалось открыть пульт.\n{error.Message}"), DesktopLanguage.T("Эфир"));
        }
        catch (Exception) when (IsDisposed) { }
    }

    protected void ReloadPage() => View.CoreWebView2?.Reload();

    private bool IsLocal(string address) => Uri.TryCreate(address, UriKind.Absolute, out var uri) &&
        uri.Scheme == _address.Scheme && uri.Host == _address.Host && uri.Port == _address.Port && uri.UserInfo.Length == 0;
}
