using System.Runtime.InteropServices;

namespace Efir.Desktop;

internal sealed class OperatorMenuRenderer : ToolStripProfessionalRenderer
{
    // The menu and the operator toolbar share one neutral surface.
    internal static readonly Color Bar = Color.FromArgb(52, 52, 52);
    internal const string UpdateMark = "update";
    private static readonly Color Panel = Color.FromArgb(42, 43, 46);
    private static readonly Color Hover = Color.FromArgb(61, 80, 94);
    private static readonly Color Selected = Color.FromArgb(53, 92, 123);
    private static readonly Color Line = Color.FromArgb(84, 86, 90);

    internal OperatorMenuRenderer() : base(new Palette()) => RoundedEdges = false;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    internal static void DarkTitleBar(IntPtr window)
    {
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 19041) || SystemInformation.HighContrast) return;
        const int immersiveDarkMode = 20;
        var enabled = 1;
        DwmSetWindowAttribute(window, immersiveDarkMode, ref enabled, sizeof(int));
    }

    protected override void OnRenderButtonBackground(ToolStripItemRenderEventArgs e)
    {
        if (e.ToolStrip is not OperatorTitleMenu) { base.OnRenderButtonBackground(e); return; }
        if (!e.Item.Selected && !e.Item.Pressed) return;
        using var brush = new SolidBrush(e.Item.AccessibleName == DesktopLanguage.T("Закрыть") ? Color.FromArgb(196, 43, 28) : Hover);
        e.Graphics.FillRectangle(brush, new Rectangle(Point.Empty, e.Item.Size));
    }

    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
    {
        if (!e.Item.Enabled || !(e.Item.Pressed || e.Item.Selected)) return;
        using var brush = new SolidBrush(e.Item.Pressed ? Selected : Hover);
        e.Graphics.FillRectangle(brush, new Rectangle(Point.Empty, e.Item.Size));
    }

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
    {
        e.TextColor = !e.Item.Enabled ? Color.Silver :
            e.Item.Name == UpdateMark && !e.Item.Selected ? Color.FromArgb(125, 190, 255) :
            e.ToolStrip is MenuStrip && !e.Item.Selected ? Color.Gainsboro : Color.WhiteSmoke;
        base.OnRenderItemText(e);
    }

    protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e)
    {
        e.ArrowColor = Color.Gainsboro;
        base.OnRenderArrow(e);
    }

    protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
    {
        var bounds = e.ImageRectangle;
        using var pen = new Pen(Color.WhiteSmoke, 2);
        int x = bounds.X, y = bounds.Y, w = bounds.Width, h = bounds.Height;
        e.Graphics.DrawLines(pen, new Point[] {
            new(x + w / 5, y + h / 2), new(x + 2 * w / 5, y + 3 * h / 4), new(x + 4 * w / 5, y + h / 4)
        });
    }

    private sealed class Palette : ProfessionalColorTable
    {
        public override Color MenuStripGradientBegin => Bar;
        public override Color MenuStripGradientEnd => Bar;
        public override Color ToolStripDropDownBackground => Panel;
        public override Color ImageMarginGradientBegin => Panel;
        public override Color ImageMarginGradientMiddle => Panel;
        public override Color ImageMarginGradientEnd => Panel;
        public override Color MenuBorder => Line;
        public override Color MenuItemBorder => Line;
        public override Color MenuItemSelected => Hover;
        public override Color MenuItemPressedGradientBegin => Selected;
        public override Color MenuItemPressedGradientMiddle => Selected;
        public override Color MenuItemPressedGradientEnd => Selected;
    }
}
