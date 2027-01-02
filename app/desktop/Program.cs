using Microsoft.Web.WebView2.Core;

namespace Efir.Desktop;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Length == 0 && LocalServer.Find() is { } server)
        {
            RunInstalled(server);
            Updates.StartPending();
            return;
        }
        DesktopLanguage.Start();
        var address = args.Length == 0 ? "http://127.0.0.1:8772/" : args[0];
        var rehearsal = args.Length == 2 && args[1] == "--rehearsal";
        if ((args.Length > 1 && !rehearsal) || !Uri.TryCreate(address, UriKind.Absolute, out var uri) ||
            uri.Scheme != "http" || uri.Host is not ("127.0.0.1" or "localhost") ||
            uri.AbsolutePath is not ("/" or "/scripture/assistant") ||
            (uri.AbsolutePath == "/" && uri.Query.Length != 0) || uri.Fragment.Length != 0 || uri.UserInfo.Length != 0)
        {
            MessageBox.Show(DesktopLanguage.T("Укажите адрес локального пульта, например http://127.0.0.1:8772/."), DesktopLanguage.T("Эфир"));
            return;
        }
        Run(() => uri.AbsolutePath == "/scripture/assistant"
            ? OperatorWindow.CreateAssistant(uri) : new OperatorWindow(uri, rehearsal));
    }

    /// <summary>One icon starts both the server and the desk. Closing the desk stops the server.</summary>
    private static void RunInstalled(LocalServer server)
    {
        DesktopLanguage.Start();
        using var instance = new SingleInstance(DeskFolder.Root);
        // Setup looks for this name and asks to close the desk instead of replacing files under it.
        using var running = new Mutex(initiallyOwned: false, "EfirWorship");
        // До записи базы и остановки сервера не пускаем второй экземпляр.
        using var lifetime = server;
        if (!instance.First) return;
        ConsoleWindow? current = null;
        Task? start = null;
        instance.OnSecondStart(() =>
        {
            var window = current;
            try { window?.BeginInvoke(() => BringForward(window)); }
            catch (InvalidOperationException) { }
        });
        Run(() =>
        {
            var window = new OperatorWindow(server.Address, rehearsal: false, profilePort: LocalServer.FirstPort);
            current = window;
            server.Progress += text => { if (ReferenceEquals(window, current)) window.ShowProgress(text); };
            // The window owns the questions about a damaged library, so the server starts after it exists.
            window.Ready = start ??= server.StartAsync(window);
            window.Shown += async (_, _) => await window.WatchUpdatesAsync();
            if (server.UsesOtherPort) window.Shown += async (_, _) => await ExplainPort(window, server.Address);
            return window;
        });
        instance.StopAnswering();
    }

    private static async Task ExplainPort(ConsoleWindow window, Uri address)
    {
        try { await window.Ready; }
        catch (ServerFailure) { return; }
        if (window.IsDisposed) return;
        MessageBox.Show(window, DesktopLanguage.English
            ? $"Another program uses the usual address, so Efir opened at {address}\nIf OBS shows an Efir Browser Source, change its address for this session."
            : $"Обычный адрес занят другой программой. «Эфир» открыт по адресу {address}\nЕсли в OBS есть браузерный источник «Эфира», на этот сеанс измените его адрес.",
            DesktopLanguage.T("Эфир"), MessageBoxButtons.OK, MessageBoxIcon.Information);
    }

    private static void BringForward(Form window)
    {
        if (window.WindowState == FormWindowState.Minimized) window.WindowState = FormWindowState.Maximized;
        window.Activate();
    }

    private static void Run(Func<ConsoleWindow> open)
    {
        if (Path.GetFileName(Environment.ProcessPath)?.Equals("EfirWorship.exe", StringComparison.OrdinalIgnoreCase) == true &&
            !File.Exists(Path.Combine(AppContext.BaseDirectory, "WebView2Loader.dll")))
        {
            MissingFiles();
            return;
        }
        try
        {
            CoreWebView2Environment.GetAvailableBrowserVersionString();
            var limit = new RecoveryLimit();
            WindowPlacement? placement = null;
            OperatorWindow.Session? session = null;
            while (true)
            {
                using var window = open();
                window.Limit = limit;
                placement?.Apply(window);
                if (session != null && window is OperatorWindow desk) desk.Resume(session);
                window.FormClosing += (_, e) =>
                {
                    if (e.Cancel || !window.RestartRequested) return;
                    placement = WindowPlacement.Capture(window);
                    session = (window as OperatorWindow)?.CaptureSession();
                };
                Application.Run(window);
                if (!window.RestartRequested) break;
                if (limit.TryStart(Environment.TickCount64)) continue;
                MessageBox.Show(DesktopLanguage.T("Окно «Эфира» несколько раз закрылось из-за сбоя. Запустите «Эфир» заново."), DesktopLanguage.T("Эфир"));
                break;
            }
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(DesktopLanguage.T("Для запуска «Эфира» установите Microsoft Edge WebView2 Runtime."), DesktopLanguage.T("Эфир"));
        }
        catch (DllNotFoundException)
        {
            MissingFiles();
        }
    }

    private static void MissingFiles() => MessageBox.Show(
        DesktopLanguage.T("Не хватает файлов «Эфира». Распакуйте архив целиком или запустите установщик ещё раз."),
        DesktopLanguage.T("Эфир"));
}
