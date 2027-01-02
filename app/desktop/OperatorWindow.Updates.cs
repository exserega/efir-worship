namespace Efir.Desktop;

internal sealed partial class OperatorWindow
{
    private static readonly TimeSpan FirstCheck = TimeSpan.FromSeconds(8), NextCheck = TimeSpan.FromHours(12);
    private UpdateWindow? _updates;
    private ToolStripMenuItem? _updateMark;

    /// <summary>Looks for a new version after the desk has opened. Without the internet nothing happens.</summary>
    internal async Task WatchUpdatesAsync()
    {
        try { await Ready; }
        catch (ServerFailure) { return; }
        Updates.Clean();
        for (var pause = FirstCheck; ; pause = NextCheck)
        {
            await Task.Delay(pause);
            if (IsDisposed || _closing) return;
            if (!Updates.Automatic || _updates is { IsDisposed: false }) continue;
            Release? found;
            try { found = await Updates.FindAsync(CancellationToken.None); }
            catch (Exception e) when (UpdateWindow.Expected(e)) { continue; }
            if (found == null || IsDisposed || _closing || Updates.Skipped(found)) continue;
            MarkUpdate(found);
            // Nothing may cover the desk while the room watches the screens.
            if (!Live && !_serviceMode && _updates is not { IsDisposed: false }) ShowUpdates(found);
        }
    }

    private void MarkUpdate(Release release)
    {
        if (_updateMark == null)
        {
            _updateMark = new ToolStripMenuItem { Alignment = ToolStripItemAlignment.Right, Name = OperatorMenuRenderer.UpdateMark };
            _updateMark.Click += (_, _) => ShowUpdates(null);
            MainMenuStrip!.Items.Add(_updateMark);
        }
        _updateMark.Text = DesktopLanguage.English ? $"Update to {release.Name}" : $"Обновить до {release.Name}";
        _updateMark.Visible = true;
    }

    private void ShowUpdates(Release? found)
    {
        if (_updates is { IsDisposed: false } open) { open.Activate(); return; }
        var window = _updates = new UpdateWindow(found);
        window.InstallRequested += setup =>
        {
            Updates.InstallAfterClosing(setup);
            Close();
            // The operator may keep the desk open when it asks about the screens.
            if (!_closing) Updates.InstallAfterClosing(null);
        };
        window.FormClosed += (_, _) =>
        {
            if (_updateMark != null && Updates.SkipsLatest) _updateMark.Visible = false;
        };
        window.Show(this);
    }

    private void AddUpdateCommands(ToolStripMenuItem help)
    {
        help.DropDownItems.Add("Проверить обновления…", null, (_, _) => ShowUpdates(null));
        var automatic = new ToolStripMenuItem("Сообщать о новых версиях") { CheckOnClick = true };
        automatic.Click += (_, _) => Updates.Automatic = automatic.Checked;
        help.DropDownOpening += (_, _) => automatic.Checked = Updates.Automatic;
        help.DropDownItems.Add(automatic);
    }
}
