using System.Text.Json;

namespace Efir.Desktop;

internal sealed partial class OperatorWindow
{
    private readonly DisplayProfiles _profiles;
    private readonly List<DisplayProbe> _probes = new();
    private readonly Dictionary<string, string?> _identities = new();
    private readonly HashSet<string> _extraStages = new();
    private string _displayMessage = "";
    private bool _closing;
    private bool _initialized;
    private const string Stage = "/display/stage";

    private string RouteFor(string slot) => _profiles.Saved.GetValueOrDefault(slot)?.Route ??
        (Guid.TryParseExact(slot, "D", out _) ? Audience : slot);

    private void Forget(string slot)
    {
        if (_outputs.TryGetValue(slot, out var existing)) existing.Window.Close();
        _identities.Remove(slot);
        if (_profiles.Saved.Remove(slot)) _profiles.Save();
        UpdateAudienceMenu();
        SendStageMonitor();
    }

    private void RestoreDisplays()
    {
        if (_rehearsal || _closing || !_initialized) return;
        var devices = Screen.AllScreens.Select(s => (Screen:s, Identity:DisplayProfile.IdentityFor(s.DeviceName))).ToArray();
        foreach (var (slot, profile) in _profiles.Saved.ToArray())
        {
            if (_outputs.ContainsKey(slot)) continue;
            if (profile.Route != Audience && profile.Route != Stage && !_extraStages.Contains(profile.Route)) continue;
            var match = DisplayProfile.Resolve(profile.Identity, devices);
            if (match != null) OpenOutput(slot, profile.Route == Audience ? DesktopLanguage.T("Зал") : DesktopLanguage.T("Сцена"), match, restore:true);
        }
    }

    private void StartDisplays()
    {
        if (_rehearsal || _initialized) return;
        _initialized = true;
        var audience = Environment.GetEnvironmentVariable("EFIR_AUDIENCE_DISPLAY");
        var stage = Environment.GetEnvironmentVariable("EFIR_STAGE_DISPLAY");
        if (!string.Equals(audience, stage, StringComparison.OrdinalIgnoreCase))
        {
            foreach (var screen in Screen.AllScreens.Where(screen => !screen.Primary))
            {
                if (string.Equals(screen.DeviceName, audience, StringComparison.OrdinalIgnoreCase))
                    OpenOutput(Audience, DesktopLanguage.T("Зал"), screen, restore:true);
                if (string.Equals(screen.DeviceName, stage, StringComparison.OrdinalIgnoreCase))
                    OpenOutput(Stage, DesktopLanguage.T("Сцена"), screen, restore:true);
            }
        }
        RestoreDisplays();
    }

    private void HandleDisplays(string json)
    {
        if (_rehearsal || _closing) return;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var message = doc.RootElement;
            var action = message.GetProperty("action").GetString();
            // Обновления состояния и восстановление связи продолжаются во время служения.
            if (_serviceMode && action is not ("sync" or "stop-test" or "refresh")) return;
            _displayMessage = "";
            if (action == "sync")
            {
                _extraStages.Clear();
                foreach (var id in message.GetProperty("stages").EnumerateArray())
                    if (Guid.TryParseExact(id.GetString(), "D", out var guid)) _extraStages.Add($"{Stage}?screen={guid:D}");
                foreach (var key in _outputs.Keys.Where(k => k.StartsWith(Stage + "?") && !_extraStages.Contains(k)).ToArray())
                    Forget(key);
                RestoreDisplays();
            }
            else if (action == "stop-test") StopProbes();
            else if (action == "refresh") RefreshDisplays();
            else
            {
                var slot = message.GetProperty("slot").GetString() ?? "";
                var route = RouteFor(slot);
                if (!DisplayProfile.ValidRoute(route) || (route != Audience && route != Stage && !_extraStages.Contains(route))) return;
                if (action == "detach") Forget(slot);
                if (action == "assign")
                {
                    var device = message.GetProperty("device").GetString();
                    var monitor = Screen.AllScreens.FirstOrDefault(s => s.DeviceName == device);
                    if (monitor == null) _displayMessage = DesktopLanguage.T("Монитор отключён. Выберите доступный экран.");
                    else OpenOutput(slot, route == Audience ? DesktopLanguage.T("Зал") : DesktopLanguage.T("Сцена"), monitor);
                }
                if (action == "settings" && _outputs.TryGetValue(slot, out var output) && output.Window is OutputWindow window)
                {
                    var settings = message.GetProperty("settings").Clone();
                    if (settings.ValueKind != JsonValueKind.Object || settings.GetRawText().Length > 4096) return;
                    window.Configure(settings);
                    if (_profiles.Saved.TryGetValue(slot, out var profile))
                    {
                        _profiles.Saved[slot] = profile with { Settings = settings };
                        _profiles.Save();
                    }
                }
                if (action is "identify" or "bars" or "grid") Probe(action, slot);
            }
            SendStageMonitor();
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            _displayMessage = DesktopLanguage.T("Настройки изменились. Обновите список мониторов.");
            SendStageMonitor();
        }
    }

    private void StopProbes()
    {
        foreach (var probe in _probes.ToArray()) probe.Close();
    }

    private void Probe(string pattern, string slot)
    {
        StopProbes();
        foreach (var (label, screen) in Monitors())
        {
            if (pattern != "identify" && _outputs.GetValueOrDefault(slot).Device != screen.DeviceName) continue;
            var probe = new DisplayProbe(screen.Bounds, pattern, label);
            _probes.Add(probe);
            probe.FormClosed += (_, _) => _probes.Remove(probe);
            probe.Show();
            probe.Bounds = screen.Bounds;
        }
    }
}
