using System.Reflection;
using System.Runtime.InteropServices;

// Create a hidden HWND and initialize the real WebView2 against a fresh, offline test program.
internal static class Program
{
    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong(IntPtr handle, int index);

    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        const BindingFlags instance = BindingFlags.Instance | BindingFlags.NonPublic;
        const BindingFlags shared = BindingFlags.Static | BindingFlags.NonPublic;
        var assembly = Assembly.Load("Efir.Desktop");
        if (Environment.GetEnvironmentVariable("EFIR_KEYS_CHECK") != null)
        {
            Console.OutputEncoding = System.Text.Encoding.UTF8;
            ShowKeysCheck.Check(assembly, new Uri(args.Single()));
            return;
        }
        if (Environment.GetEnvironmentVariable("EFIR_RECOVERY_CHECK") is { } log)
        {
            Console.OutputEncoding = System.Text.Encoding.UTF8;
            if (log == "start") Environment.ExitCode = RecoveryCheck.Launch(args.Single());
            else RecoveryCheck.Run(assembly, args.Single(), log);
            return;
        }
        if (Environment.GetEnvironmentVariable("EFIR_VIDEO_CHECK") is { } place)
        {
            VideoCheck.Open(assembly, new Uri(args.Single()), place);
            return;
        }
        var songs = Environment.GetEnvironmentVariable("EFIR_SONG_CHECK") != null;
        if (!songs) OperatorFrameCheck.Check(assembly, new Uri(args.Single()));
        try { AudioDropCheck.Check(assembly, new Uri(args.Single())); }
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            Environment.ExitCode = 1;
            return;
        }
        if (songs) return;
        var type = assembly.GetType("Efir.Desktop.OutputWindow", true);
        var profile = assembly.GetType("Efir.Desktop.DisplayProfile", true);
        var resolve = profile.GetMethod("Resolve", shared);
        var devices = Screen.AllScreens.Select(s => (s, (string)profile.GetMethod("IdentityFor", shared)
            .Invoke(null, [s.DeviceName]))).ToArray();
        Console.WriteLine($"Windows displays: {devices.Length}, unique hardware paths: {devices.Select(d => d.Item2).OfType<string>().Distinct().Count()}");
        var monitor = Screen.PrimaryScreen;
        var single = new[] { (monitor, "A") };
        if (resolve.Invoke(null, ["A", single]) != null) throw new Exception("Primary restored");
        if (Screen.AllScreens.FirstOrDefault(s => !s.Primary) is { } second)
        {
            var targets = new[] { (second, "B") };
            if (resolve.Invoke(null, ["B", targets]) != second ||
                resolve.Invoke(null, ["C", targets]) != null ||
                resolve.Invoke(null, ["B", targets.Concat(targets).ToArray()]) != null)
                throw new Exception("Incorrect identity matching");
        }
        foreach (var route in new[] { "audience", "stage" })
        {
            var uri = new Uri($"{args.Single()}/display/{route}?physical=1");
            if (!uri.IsLoopback || uri.Port == 8784) throw new Exception("Expected an isolated server");
            using var w = (Form)Activator.CreateInstance(type, instance, null,
                [uri, "Тест", new Rectangle(-25000, -25000, 480, 270), null], null);
            int style = GetWindowLong(w.Handle, -20);
            if (w.ShowInTaskbar || (style & 0x08000080) != 0x08000080 ||
                (style & 0x40000) != 0 || w.FormBorderStyle != FormBorderStyle.None)
                throw new Exception($"Unexpected window style {style:X}");
            var view = (Control)type.BaseType.GetField("View", instance).GetValue(w);
            _ = view.Handle;
            var task = (Task)type.BaseType.GetMethod("OpenPage", instance).Invoke(w, null);
            string Status() => (string)type.GetProperty("Status", instance).GetValue(w);
            long end = Environment.TickCount64 + 15000;
            while (Status() == "loading" && Environment.TickCount64 < end)
            {
                Application.DoEvents();
                Thread.Sleep(10);
            }
            Console.WriteLine($"{route}: {style:X}, {Status()}, visible={w.Visible}");
            if (!task.IsCompletedSuccessfully || w.Visible || Status() != "ready")
                throw new Exception("Missing output-off acknowledgement");
        }
    }
}
