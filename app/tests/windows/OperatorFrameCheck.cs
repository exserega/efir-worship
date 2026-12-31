using System.Reflection;
using System.Runtime.InteropServices;

internal static class OperatorFrameCheck
{
    [DllImport("user32.dll", EntryPoint = "SendMessageW")]
    private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

    internal static void Check(Assembly assembly, Uri address)
    {
        if (SystemInformation.HighContrast) return;
        using var form = (Form)Activator.CreateInstance(assembly.GetType("Efir.Desktop.OperatorWindow", true),
            BindingFlags.Instance | BindingFlags.NonPublic, null, [address, false], null);
        form.WindowState = FormWindowState.Normal;
        form.StartPosition = FormStartPosition.Manual;
        form.Bounds = new Rectangle(50, 50, 1400, 720);
        var menu = form.MainMenuStrip;
        _ = form.Handle;
        _ = menu.Handle;
        form.Width += 1;
        form.PerformLayout();
        menu.PerformLayout();
        var offset = menu.PointToScreen(Point.Empty).Y - form.Top;
        var mark = form.Controls.Cast<Control>().Single(c => c.GetType().Name == "OperatorHeaderMark");
        var place = mark.GetType().GetMethod("Place", BindingFlags.NonPublic | BindingFlags.Instance);
        foreach (int scale in new[] { 1, 2 })
        {
            place.Invoke(mark, [2560 * scale, 30 * scale, 50 * scale]);
            if (mark.Width != mark.Height || mark.Left + mark.Width / 2 != 1280 * scale || mark.Top + mark.Height / 2 != 40 * scale)
                throw new Exception("Mark not centered across menu and toolbar");
        }
        place.Invoke(mark, [form.ClientSize.Width, menu.Height, 0]);
        var groups = menu.Items.OfType<ToolStripMenuItem>().ToDictionary(i => i.Text);
        foreach (var (group, command) in new[] {
            ("Эфир", "О приложении"), ("Эфир", "Настройки…"), ("Эфир", "Доступ к микрофону…"),
            ("Эфир", "Выйти из пульта"), ("Презентация", "Снять до логотипа"), ("Вид", "Обновить пульт"),
            ("Вид", "Левая панель · песни и сет-листы"), ("Вид", "Левая панель · классическая"),
            ("Окно", "Помощник Писания"), ("Справка", "Управление показом") })
            if (!groups.TryGetValue(group, out var item) ||
                !item.DropDownItems.Cast<ToolStripItem>().Any(i => i.Text == command))
                throw new Exception($"Missing {command}");
        if (groups["Файл"].DropDownItems.Cast<ToolStripItem>().Any(i => i.Text is "Настройки…" or "Выйти из пульта"))
            throw new Exception("Settings and exit belong to the Efir menu");
        if (menu.Items[0] != groups["Эфир"]) throw new Exception("Efir menu must come first");
        if (offset > 1 || !form.ShowInTaskbar || form.Icon == null)
            throw new Exception($"Unexpected title bar offset {offset}");
        var buttons = menu.Items.OfType<ToolStripButton>().ToArray();
        if (buttons.Length != 3 || buttons.Any(b => b.Bounds.Width < 30))
            throw new Exception("Missing window controls");
        int Hit(Control c, Point location)
        {
            var p = menu.PointToScreen(location);
            return (int)SendMessage(c.Handle, 0x84, 0, (p.Y << 16) | (p.X & 0xffff));
        }
        var app = groups["Эфир"];
        var appPoint = new Point(app.Bounds.Left + app.Width / 2, menu.Height / 2);
        if (app.Bounds.Right > groups["Файл"].Bounds.Left || Hit(form, appPoint) != 1)
            throw new Exception("The Efir menu must be clickable before File");
        var blank = new Point(menu.Width / 2, menu.Height / 2);
        if (Hit(menu, blank) != -1 || Hit(form, blank) != 2 || Hit(form, new Point(100, 1)) != 12)
            throw new Exception("Missing drag or resize region");
        if (Hit(form, new Point(groups["Файл"].Bounds.Left + 5, blank.Y)) != 1)
            throw new Exception("The menu cannot receive clicks");
        void Click(string label, FormWindowState expected)
        {
            buttons.Single(b => b.AccessibleName == label).PerformClick();
            if (form.WindowState != expected || form.Visible) throw new Exception(label);
        }
        Click("Развернуть", FormWindowState.Maximized);
        Click("Свернуть", FormWindowState.Minimized);
        Console.WriteLine($"Operator: top={offset}, drag/resize, menu and window commands OK");
    }
}
