using System.Text.Json;

namespace Efir.Desktop;

internal sealed partial class OperatorWindow
{
    private void SendStageMonitor()
    {
        if (_closing || RestartRequested || IsDisposed || Disposing || View.CoreWebView2 is not { } browser || View.Source?.AbsolutePath != "/") return;
        var screens = Monitors().ToArray();
        var monitors = screens.ToDictionary(pair => pair.Monitor.DeviceName, pair => pair.Text);
        var labels = _outputs.ToDictionary(
            pair => pair.Key, pair => monitors.GetValueOrDefault(pair.Value.Device, DesktopLanguage.T("Просмотр в окне")));
        var devices = screens.Where(_ => !_rehearsal).Select(pair => new
        {
            device = pair.Monitor.DeviceName, primary = pair.Monitor.Primary,
            label = pair.Text,
            x = pair.Monitor.Bounds.X, y = pair.Monitor.Bounds.Y,
            width = pair.Monitor.Bounds.Width, height = pair.Monitor.Bounds.Height,
            route = _outputs.FirstOrDefault(entry => entry.Value.Device == pair.Monitor.DeviceName).Key,
        });
        var slots = _outputs.Keys.Union(_profiles.Saved.Keys).Select(slot =>
        {
            var profile = _profiles.Saved.GetValueOrDefault(slot);
            var (window, device) = _outputs.GetValueOrDefault(slot);
            return new
            {
                slot, route = RouteFor(slot), device, label = labels.GetValueOrDefault(slot) ?? profile?.Label,
                status = (window as OutputWindow)?.Status ?? (window == null ? "missing" : "preview"),
                saved = profile != null, settings = (window as OutputWindow)?.Settings ?? profile?.Settings,
            };
        });
        browser.PostWebMessageAsJson(JsonSerializer.Serialize(new
        {
            type = "stage-monitor", labels, devices, slots, rehearsal = _rehearsal,
            message = _displayMessage.Length > 0 ? _displayMessage : _profiles.Error
        }));
    }

    private void SelectStageTarget(string request)
    {
        if (_rehearsal) return;
        var parts = request.Split(':', 2);
        if (parts.Length != 2) return;
        var route = "/display/stage";
        if (parts[0].Length > 0)
        {
            if (!Guid.TryParseExact(parts[0], "D", out var id)) return;
            route += $"?screen={id:D}";
        }
        if (parts[1] == "disconnect")
        {
            Forget(route);
            return;
        }
        var monitor = Screen.AllScreens.FirstOrDefault(screen => screen.DeviceName == parts[1]);
        if (monitor != null)
            OpenOutput(route, DesktopLanguage.T("Сцена"), monitor);
        SendStageMonitor();
    }

    private void FillMonitors(ToolStripItemCollection items, string route, string label)
    {
        items.Clear();
        if (_serviceMode) return;
        foreach (var (text, monitor) in Monitors())
        {
            var occupied = _outputs.FirstOrDefault(entry => entry.Key != route && entry.Value.Device == monitor.DeviceName).Key;
            var assigned = _outputs.GetValueOrDefault(route).Device == monitor.DeviceName;
            var description = occupied is null ? text : text + (RouteFor(occupied) == Audience ? DesktopLanguage.T(" · занят залом") : DesktopLanguage.T(" · занят сценой"));
            items.Add(new ToolStripMenuItem(description, null, (_, _) =>
            {
                if (!_serviceMode) OpenOutput(route, label, monitor);
            }) { Checked = assigned, Enabled = occupied is null });
        }
        if (_outputs.ContainsKey(route) || _profiles.Saved.ContainsKey(route))
            items.Add(DesktopLanguage.T("Отключить монитор"), null, (_, _) => { if (!_serviceMode) Forget(route); });
    }

    private void UpdateAudienceMenu()
    {
        if (_rehearsal)
        {
            _audienceMenu.Text = DesktopLanguage.T("Репетиция · только в окне");
            return;
        }
        var target = _outputs.GetValueOrDefault(Audience).Device;
        var index = Array.FindIndex(Screen.AllScreens, screen => screen.DeviceName == target);
        _audienceMenu.Text = index < 0 ? DesktopLanguage.T("Зал · выбрать монитор") : (DesktopLanguage.English ? $"Audience · Monitor {index + 1}" : $"Зал · монитор {index + 1}");
    }

    private ToolStripMenuItem CreateScreenMenu(string label, string route)
    {
        var item = new ToolStripMenuItem(label);
        if (_rehearsal)
        {
            item.DropDownItems.Add(DesktopLanguage.T("Просмотр в окне"), null, (_, _) => OpenPreview(new Uri(_address, route), label));
            return item;
        }
        item.DropDownOpening += (_, _) => FillMonitors(item.DropDownItems, route, label);
        item.DropDownItems.Add(DesktopLanguage.T("Выбрать монитор"));
        return item;
    }

    private void FollowLink(Uri uri)
    {
        var route = uri.AbsolutePath;
        if (route is "/display/audience" or "/display/stage")
        {
            if (_serviceMode) return;
            if (route == "/display/stage" && uri.Query.Length > 0)
            {
                if (!uri.Query.StartsWith("?screen=") || !Guid.TryParseExact(uri.Query[8..], "D", out var id)) return;
                route += $"?screen={id:D}";
            }
            if (_rehearsal)
            {
                OpenPreview(uri, route.EndsWith("audience") ? DesktopLanguage.T("Зал") : DesktopLanguage.T("Сцена"));
                return;
            }
            var menu = new ContextMenuStrip { Renderer = new OperatorMenuRenderer() };
            FillMonitors(menu.Items, route, route == Audience ? DesktopLanguage.T("Зал") : DesktopLanguage.T("Сцена"));
            menu.Closed += (_, _) => menu.Dispose();
            menu.Show(Cursor.Position);
        }
        else if (route is "/display/obs" or "/display/scripture")
        {
            OpenLayer(uri);
        }
        else if (route == "/scripture/assistant") OpenAssistant(uri);
    }

    private void OpenLayer(Uri uri, WindowPlacement? placement = null)
    {
        var window = new ConsoleWindow(uri, DesktopLanguage.T("Эфир — просмотр слоя")) { MainWindow = this, Size = new Size(850, 510) };
        placement?.Apply(window);
        window.Show(this);
    }

    private void OpenPreview(Uri uri, string label, WindowPlacement? placement = null)
    {
        if (_outputs.TryGetValue(uri.PathAndQuery, out var previous)) previous.Window.Close();
        var window = new ConsoleWindow(uri, (DesktopLanguage.English ? $"Efir — Rehearsal · {label}" : $"Эфир — репетиция · {label}")) { MainWindow = this, Size = new Size(800, 420), StartPosition = FormStartPosition.CenterParent };
        placement?.Apply(window);
        _outputs[uri.PathAndQuery] = (window, "");
        window.FormClosed += (_, _) => _outputs.Remove(uri.PathAndQuery);
        window.Show(this);
    }

    private static IEnumerable<(string Text, Screen Monitor)> Monitors() => Screen.AllScreens.Select((monitor, index) =>
        (DesktopLanguage.T("Монитор") + $" {index + 1} · {monitor.Bounds.Width}×{monitor.Bounds.Height}{(monitor.Primary ? DesktopLanguage.T(" · основной") : "")}", monitor));

    private void OpenOutput(string slot, string label, Screen monitor, bool restore = false,
        MonitorAssignment? previousAssignment = null)
    {
        if (_rehearsal || _closing) return;
        var route = RouteFor(slot);
        _displayMessage = "";
        var device = monitor.DeviceName;
        if (!Screen.AllScreens.Any(s => s.DeviceName == device) ||
            _outputs.Any(entry => entry.Key != slot && entry.Value.Device == device))
        {
            _displayMessage = DesktopLanguage.T("Монитор занят другим выходом или отключён.");
            SendStageMonitor();
            return;
        }
        if (_outputs.TryGetValue(slot, out var previous) && previous.Device == device &&
            previous.Window is OutputWindow { Status: not "error" }) return;
        if (monitor.Primary && previousAssignment == null && (restore || MessageBox.Show(this,
            DesktopLanguage.T("Это основной монитор Windows. Показ может перекрыть пульт. Назначить его только до закрытия пульта?"),
            DesktopLanguage.T("Основной монитор"), MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes))
            return;
        var identity = DisplayProfile.IdentityFor(device);
        var settings = previousAssignment != null ? previousAssignment.Settings : _profiles.Saved.GetValueOrDefault(slot)?.Settings;
        var uri = new Uri(_address, route + (route.Contains('?') ? "&" : "?") + "physical=1" + (slot == route ? "" : "&mirror=1"));
        var window = new OutputWindow(uri, label, monitor.Bounds, settings) { MainWindow = this, TopMost = !monitor.Primary };
        if (previous.Window != null) previous.Window.Close();
        _outputs[slot] = (window, device);
        _identities[slot] = identity;
        if (!restore)
        {
            if (identity != null && !monitor.Primary)
                _profiles.Saved[slot] = new DisplayProfile(route, identity, $"{label} · {monitor.Bounds.Width}×{monitor.Bounds.Height}", settings);
            else _profiles.Saved.Remove(slot);
            _profiles.Save();
        }
        window.Changed += UpdatePower;
        window.Changed += SendStageMonitor;
        window.FormClosed += (_, _) =>
        {
            window.Changed -= UpdatePower;
            window.Changed -= SendStageMonitor;
            if (_outputs.GetValueOrDefault(slot).Window != window) return;
            _outputs.Remove(slot);
            UpdatePower();
            _identities.Remove(slot);
            if (!_closing && !IsDisposed && !Disposing)
            {
                UpdateAudienceMenu();
                SendStageMonitor();
            }
        };
        window.Show();
        window.Bounds = monitor.Bounds;
        UpdateAudienceMenu();
        SendStageMonitor();
    }

    private void DisplaysChanged(object? sender, EventArgs args)
    {
        if (!IsHandleCreated || _closing || IsDisposed) return;
        try { BeginInvoke(() => RefreshDisplays(topologyChanged: true)); }
        catch (InvalidOperationException) when (_closing || IsDisposed) { }
    }

    private void RefreshDisplays(bool topologyChanged = false)
    {
        if (_closing || IsDisposed) return;
        StopProbes();
        var monitors = Screen.AllScreens.ToDictionary(monitor => monitor.DeviceName);
        foreach (var (slot, (window, device)) in _outputs.ToArray())
        {
            if (device.Length == 0) continue;
            var identity = _identities.GetValueOrDefault(slot);
            if (monitors.TryGetValue(device, out var monitor) &&
                (!topologyChanged || (!monitor.Primary && identity != null)) &&
                DisplayProfile.IdentityFor(device) == identity)
                window.Bounds = monitor.Bounds;
            else window.Close();
        }
        RestoreDisplays();
        UpdateAudienceMenu();
        SendStageMonitor();
    }

    private void CloseOutputs()
    {
        foreach (var (window, _) in _outputs.Values.ToArray()) window.Close();
        if (!_closing && !_rehearsal)
        {
            _profiles.Saved.Clear();
            _profiles.Save();
            SendStageMonitor();
        }
    }
}
