using Microsoft.Web.WebView2.Core;

namespace Efir.Desktop;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        var address = args.Length == 0 ? "http://127.0.0.1:8772/" : args[0];
        var rehearsal = args.Length == 2 && args[1] == "--rehearsal";
        if ((args.Length > 1 && !rehearsal) || !Uri.TryCreate(address, UriKind.Absolute, out var uri) ||
            uri.Scheme != "http" || uri.Host is not ("127.0.0.1" or "localhost") ||
            uri.AbsolutePath is not ("/" or "/scripture/assistant") ||
            (uri.AbsolutePath == "/" && uri.Query.Length != 0) || uri.Fragment.Length != 0 || uri.UserInfo.Length != 0)
        {
            MessageBox.Show("Укажите адрес локального пульта, например http://127.0.0.1:8772/.", "Эфир");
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
                using var window = uri.AbsolutePath == "/scripture/assistant"
                    ? OperatorWindow.CreateAssistant(uri) : new OperatorWindow(uri, rehearsal);
                window.Limit = limit;
                placement?.Apply(window);
                if (session != null && window is OperatorWindow desk) desk.Resume(session);
                window.FormClosing += (_, _) =>
                {
                    if (!window.RestartRequested) return;
                    placement = WindowPlacement.Capture(window);
                    session = (window as OperatorWindow)?.CaptureSession();
                };
                Application.Run(window);
                if (!window.RestartRequested) break;
                if (limit.TryStart(Environment.TickCount64)) continue;
                MessageBox.Show("Окно «Эфира» несколько раз закрылось из-за сбоя. Запустите «Эфир» заново.", "Эфир");
                break;
            }
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show("Для запуска «Эфира» установите Microsoft Edge WebView2 Runtime.", "Эфир");
        }
    }
}
