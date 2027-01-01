namespace Efir.Desktop;

// Keep an actual MenuStrip for keyboard access, mnemonics and the original command handlers.
internal sealed class OperatorTitleMenu : MenuStrip
{
    private readonly Form _owner;
    private readonly Font _symbols = new("Segoe MDL2 Assets", 9f);
    private readonly ToolStripButton _sizeButton;
    internal bool CustomFrame { get; } = !SystemInformation.HighContrast;

    internal OperatorTitleMenu(Form owner)
    {
        _owner = owner;
        Font = new Font("Segoe UI", 9F);
        AutoSize = false;
        Height = 30;
        Padding = new Padding(5, 0, 0, 0);
        ShowItemToolTips = true;
        _sizeButton = CaptionButton(DesktopLanguage.T("Восстановить"), "\uE923", () =>
            owner.WindowState = owner.WindowState == FormWindowState.Maximized
                ? FormWindowState.Normal : FormWindowState.Maximized);
        if (!CustomFrame) return;
        Items.Add(CaptionButton(DesktopLanguage.T("Закрыть"), "\uE8BB", () => owner.BeginInvoke(owner.Close)));
        Items.Add(_sizeButton);
        Items.Add(CaptionButton(DesktopLanguage.T("Свернуть"), "\uE921", () => owner.WindowState = FormWindowState.Minimized));
        owner.Resize += UpdateSizeButton;
        UpdateSizeButton(owner, EventArgs.Empty);
    }

    private ToolStripButton CaptionButton(string name, string symbol, Action action)
    {
        return new ToolStripButton(symbol, null, (_, _) => action())
        {
            Font = _symbols, AccessibleName = name, ToolTipText = name, AutoToolTip = false,
            Alignment = ToolStripItemAlignment.Right, DisplayStyle = ToolStripItemDisplayStyle.Text,
            AutoSize = false, Size = new Size(44, 30), Margin = Padding.Empty,
            Overflow = ToolStripItemOverflow.Never,
        };
    }

    internal void RefreshCaption() => UpdateSizeButton(_owner, EventArgs.Empty);

    private void UpdateSizeButton(object? sender, EventArgs args)
    {
        var maximized = _owner.WindowState == FormWindowState.Maximized;
        _sizeButton.Text = maximized ? "\uE923" : "\uE922";
        _sizeButton.AccessibleName = _sizeButton.ToolTipText = maximized ? DesktopLanguage.T("Восстановить") : DesktopLanguage.T("Развернуть");
    }

    internal bool IsCaption(Point point) => GetItemAt(point) is null or ToolStripLabel;

    internal bool ResizeEdge(Point point) =>
        _owner.WindowState == FormWindowState.Normal && point.Y < LogicalToDeviceUnits(4);

    protected override void WndProc(ref Message m)
    {
        const int hitTest = 0x0084, transparent = -1;
        if (m.Msg == hitTest && CustomFrame)
        {
            var point = PointToClient(new Point((int)m.LParam));
            if (ResizeEdge(point) || IsCaption(point))
            {
                // Let the form handle native drag, double-click and system menu on blank space.
                m.Result = transparent;
                return;
            }
        }
        base.WndProc(ref m);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _owner.Resize -= UpdateSizeButton;
            if (!CustomFrame) _sizeButton.Dispose();
            _symbols.Dispose();
        }
        base.Dispose(disposing);
    }
}
