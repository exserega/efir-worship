namespace Efir.Desktop;

/// <summary>Короткая локальная диагностика. Кадр программы и выход OBS не затрагиваются.</summary>
internal sealed class DisplayProbe : Form
{
    private readonly string _pattern;
    private readonly string _label;
    private readonly System.Windows.Forms.Timer _timer = new();

    internal DisplayProbe(Rectangle bounds, string pattern, string label)
    {
        _label = label;
        _pattern = pattern;
        ShowInTaskbar = false;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.Black;
        Bounds = bounds;
        TopMost = true;
        DoubleBuffered = true;
        _timer.Interval = pattern == "identify" ? 3000 : 10000;
        _timer.Tick += (_, _) => Close();
        Shown += (_, _) => _timer.Start();
        MouseDown += (_, _) => Close();
    }

    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= 0x08000080;
            return cp;
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        var w = ClientSize.Width;
        var h = ClientSize.Height;
        if (_pattern == "bars")
        {
            Brush[] bars = [Brushes.White, Brushes.Yellow, Brushes.Cyan, Brushes.Lime,
                            Brushes.Magenta, Brushes.Red, Brushes.Blue, Brushes.Black];
            for (var i = 0; i < bars.Length; i++)
                g.FillRectangle(bars[i], i * w / bars.Length, 0, w / bars.Length + 1, h);
            return;
        }
        if (_pattern == "grid")
        {
            for (var x = 1; x < 16; x++) g.DrawLine(Pens.DimGray, x*w/16, 0, x*w/16, h);
            for (var y = 1; y < 9; y++) g.DrawLine(Pens.DimGray, 0, y*h/9, w, y*h/9);
            g.DrawLine(Pens.Lime, 0, h/2, w, h/2);
            g.DrawLine(Pens.Lime, w/2, 0, w/2, h);
            g.DrawRectangle(Pens.White, 0, 0, w-1, h-1);
            var size = Math.Min(w,h)*8/10;
            g.DrawEllipse(Pens.White, (w-size)/2, (h-size)/2, size, size);
        }
        using var font = new Font("Segoe UI", Math.Max(14, Math.Min(w/24,h/12)), FontStyle.Bold, GraphicsUnit.Pixel);
        TextRenderer.DrawText(g, _label, font, ClientRectangle, Color.White,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _timer.Dispose();
        base.Dispose(disposing);
    }
}
