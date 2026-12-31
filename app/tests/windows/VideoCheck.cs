using System.Reflection;
using System.Runtime.InteropServices;

// Настоящее окно выхода WebView2 для замера кадров. Страницей управляет run_video_smoothness.py через отладочный порт.
internal static class VideoCheck
{
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);

    internal static void Open(Assembly assembly, Uri address, string place)
    {
        if (!address.IsLoopback || address.Port == 8784) throw new Exception("Нужен отдельный сервер");
        const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var area = place.Split(',').Select(int.Parse).ToArray();
        var type = assembly.GetType("Efir.Desktop.OutputWindow", true);
        var window = (Form)Activator.CreateInstance(type, flags, null,
            [new Uri(address, "/display/audience?physical=1"), "Замер", new Rectangle(area[0], area[1], area[2], area[3]), null], null);
        var console = Environment.GetEnvironmentVariable("EFIR_VIDEO_CONSOLE") == null ? null : (Form)Activator.CreateInstance(
            assembly.GetType("Efir.Desktop.OperatorWindow", true), flags, null, [address, true], null);
        // Стенд закрывается вместе с вводом сценария, даже если сценарий упал.
        var closing = Task.Run(() => Console.In.ReadToEnd());
        var timer = new System.Windows.Forms.Timer { Interval = 100, Enabled = true };
        timer.Tick += (_, _) => { if (closing.IsCompleted) Application.ExitThread(); };
        window.Show();
        if (console != null)
        {
            console.StartPosition = FormStartPosition.Manual;
            console.WindowState = FormWindowState.Normal;
            console.Bounds = Screen.PrimaryScreen.WorkingArea;
            console.ShowInTaskbar = false;
            ShowWindow(console.Handle, 4); // без активации
            var view = (Control)type.BaseType.GetField("View", flags).GetValue(console);
            _ = view.Handle;
            type.BaseType.GetMethod("OpenPage", flags).Invoke(console, null);
        }
        Console.WriteLine("ready");
        Application.Run();
        console?.Dispose();
        window.Dispose();
    }
}
