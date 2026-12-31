using System.Drawing.Drawing2D;

namespace Efir.Desktop;

// A single mark spans the WinForms menu and the WebView2 toolbar.
internal sealed class OperatorHeaderMark : Control
{
    private readonly Bitmap _mark;

    internal OperatorHeaderMark()
    {
        using var stream = typeof(OperatorHeaderMark).Assembly.GetManifestResourceStream("ether.png")!;
        using var source = Image.FromStream(stream);
        _mark = new Bitmap(source);
        BackColor = OperatorMenuRenderer.Bar;
        Enabled = false;
        TabStop = false;
        Visible = false;
        DoubleBuffered = true;
        ResizeRedraw = true;
    }

    internal void Place(int clientWidth, int menuHeight, int rowHeight)
    {
        if (rowHeight <= 0)
        {
            Visible = false;
            return;
        }
        // At 100% scale, 30 px of menu + 50 px of controls put the center at y=40.
        var height = rowHeight;
        var width = height;
        Bounds = new Rectangle((clientWidth - width) / 2, menuHeight / 2, width, height);
        BringToFront();
        Visible = true;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        float height = (float)Width * _mark.Height / _mark.Width;
        e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
        e.Graphics.DrawImage(_mark, 0f, (Height - height) / 2, Width, height);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _mark.Dispose();
        base.Dispose(disposing);
    }
}
