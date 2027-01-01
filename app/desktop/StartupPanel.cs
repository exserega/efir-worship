using System.Drawing.Drawing2D;

namespace Efir.Desktop;

internal sealed class StartupPanel : Panel
{
    private readonly Bitmap _logo;
    private string _status = "";

    /// <summary>Explains a long first start below the logo.</summary>
    internal void Explain(string text)
    {
        _status = text;
        Invalidate();
    }

    internal StartupPanel()
    {
        using var stream = typeof(StartupPanel).Assembly.GetManifestResourceStream("ether.png")!;
        using var original = Image.FromStream(stream);
        _logo = new Bitmap(original);
        Dock = DockStyle.Fill;
        BackColor = Color.FromArgb(34, 35, 38);
        DoubleBuffered = true;
        ResizeRedraw = true;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        // Положение совпадает с экраном подключения в браузере.
        var width = Math.Min(LogicalToDeviceUnits(144), Math.Min(Width * .40f, Height * .42f));
        var height = width * _logo.Height / _logo.Width;
        e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
        e.Graphics.DrawImage(_logo, (Width - width) / 2, (Height - height) / 2, width, height);
        if (_status.Length == 0) return;
        using var font = new Font("Segoe UI", 11F);
        var margin = LogicalToDeviceUnits(24);
        var area = new Rectangle(margin, (int)((Height + height) / 2) + margin, Width - 2 * margin, LogicalToDeviceUnits(80));
        TextRenderer.DrawText(e.Graphics, _status, font, area, Color.FromArgb(200, 203, 209),
            TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _logo.Dispose();
        base.Dispose(disposing);
    }
}
