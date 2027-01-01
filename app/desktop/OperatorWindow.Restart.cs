using System.Text.Json;

namespace Efir.Desktop;

internal sealed record WindowPlacement(Rectangle Bounds, FormWindowState State)
{
    internal static WindowPlacement Capture(Form window) =>
        new(window.WindowState == FormWindowState.Normal ? window.Bounds : window.RestoreBounds, window.WindowState);

    internal void Apply(Form window)
    {
        window.WindowState = FormWindowState.Normal;
        if (Screen.AllScreens.Any(screen => screen.WorkingArea.IntersectsWith(Bounds)))
        {
            window.StartPosition = FormStartPosition.Manual;
            window.Bounds = Bounds;
        }
        window.WindowState = State;
    }
}

internal sealed partial class OperatorWindow
{
    internal sealed record MonitorAssignment(string Slot, string Device, string? Identity, bool Primary, JsonElement? Settings);
    internal sealed record Companion(Uri Address, WindowPlacement Placement);
    internal sealed record Session(MonitorAssignment[] Monitors, Companion[] Windows);

    internal Session CaptureSession()
    {
        var monitors = _outputs.Where(pair => pair.Value.Window is OutputWindow).Select(pair =>
            new MonitorAssignment(pair.Key, pair.Value.Device, _identities.GetValueOrDefault(pair.Key),
                !pair.Value.Window.TopMost, ((OutputWindow)pair.Value.Window).Settings)).ToArray();
        var windows = OwnedForms.OfType<ConsoleWindow>().Select(window =>
            new Companion(window.Address, WindowPlacement.Capture(window))).ToArray();
        return new Session(monitors, windows);
    }

    internal void Resume(Session session)
    {
        // В той же сессии сохраняем и временные назначения. Не применяем заново параметры запуска.
        _initialized = true;
        Shown += (_, _) =>
        {
            foreach (var assignment in session.Monitors)
            {
                var screen = Screen.AllScreens.FirstOrDefault(s => s.DeviceName == assignment.Device);
                if (screen == null || screen.Primary != assignment.Primary ||
                    DisplayProfile.IdentityFor(screen.DeviceName) != assignment.Identity) continue;
                OpenOutput(assignment.Slot, RouteFor(assignment.Slot) == Audience ? DesktopLanguage.T("Зал") : DesktopLanguage.T("Сцена"),
                    screen, restore: true, previousAssignment: assignment);
            }
            RestoreDisplays();
            foreach (var (uri, placement) in session.Windows)
            {
                if (uri.AbsolutePath == "/scripture/assistant") OpenAssistant(uri, placement);
                else if (uri.AbsolutePath is "/display/obs" or "/display/scripture") OpenLayer(uri, placement);
                else if (_rehearsal) OpenPreview(uri, uri.AbsolutePath == Audience ? DesktopLanguage.T("Зал") : DesktopLanguage.T("Сцена"), placement);
            }
        };
    }
}
