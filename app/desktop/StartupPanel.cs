using System.Drawing.Drawing2D;

namespace Efir.Desktop;

internal sealed class StartupPanel : Panel
{
    private readonly Bitmap _logo;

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
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _logo.Dispose();
        base.Dispose(disposing);
    }
}
