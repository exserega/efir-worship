using System.ComponentModel;
using System.Diagnostics;
using System.Net.Http.Json;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Настоящий запуск пульта, сбой страницы и общего процесса WebView2.
// Всё идёт на отдельном рабочем столе Windows: окна не видны и не берут фокус.
internal static class RecoveryCheck
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StartupInfo
    {
        public int Size; public string Reserved, Desktop, Title;
        public int X, Y, Width, Height, CharsX, CharsY, Fill, Flags; public short Show, Extra;
        public IntPtr ExtraData, Input, Output, Error;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessInfo { public IntPtr Process, Thread; public int ProcessId, ThreadId; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CreateProcessW(string application, string command, IntPtr process, IntPtr thread, bool inherit,
        int flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInfo result);
    [DllImport("kernel32.dll")] private static extern uint SetThreadExecutionState(uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindowW(string type, string title);
    [DllImport("user32.dll")] private static extern IntPtr SendMessageW(IntPtr window, int message, IntPtr first, IntPtr second);

    private const BindingFlags Any = BindingFlags.Instance | BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public;
    private const uint Idle = 0x80000000, Awake = 0x80000003;
    private const string Hall = "/display/audience";

    internal static int Launch(string address)
    {
        const string name = "efir-check";
        if (CreateDesktopW(name, 0, 0, 0, 0x10000000, 0) == 0) throw new Win32Exception();
        var log = Path.GetTempFileName();
        Environment.SetEnvironmentVariable("EFIR_RECOVERY_CHECK", log);
        var startup = new StartupInfo { Desktop = "WinSta0\\" + name };
        startup.Size = Marshal.SizeOf(startup);
        if (!CreateProcessW(null, $"\"{Environment.ProcessPath}\" {address}", 0, 0, false, 0, 0, null, ref startup, out var info))
            throw new Win32Exception();
        using var child = Process.GetProcessById(info.ProcessId);
        _ = child.Handle;
        var done = child.WaitForExit(70000);
        if (!done) child.Kill(entireProcessTree: true);
        Console.WriteLine(File.ReadAllText(log));
        File.Delete(log);
        return done ? child.ExitCode : 1;
    }

    internal static void Run(Assembly assembly, string address, string log)
    {
        if (new Uri(address) is not { IsLoopback: true, Port: not 8784 }) throw new Exception("Нужен отдельный сервер");
        void Say(string text) => File.AppendAllText(log, text + Environment.NewLine);
        Environment.ExitCode = 1;
        new Thread(() =>
        {
            try { Drive(assembly, new Uri(address), Say); Environment.Exit(0); }
            catch (Exception error) { Say(error.ToString()); Environment.Exit(1); }
        }) { IsBackground = true }.Start();
        assembly.GetType("Efir.Desktop.Program", true).GetMethod("Main", Any).Invoke(null, [new[] { address }]);
        Thread.Sleep(3000);
    }

    private static void Until(Func<bool> done, string step, int limit = 15000)
    {
        for (var end = Environment.TickCount64 + limit; !done(); Thread.Sleep(20))
            if (Environment.TickCount64 > end) throw new TimeoutException(step);
    }

    private static void Drive(Assembly assembly, Uri address, Action<string> say)
    {
        var type = assembly.GetType("Efir.Desktop.OperatorWindow", true);
        using var http = new HttpClient { BaseAddress = address };
        void Arm(bool value)
        {
            var state = http.GetFromJsonAsync<JsonElement>("api/state").Result;
            http.PostAsJsonAsync("api/commands", new { id = Guid.NewGuid(), epoch = state.GetProperty("epoch"),
                revision = state.GetProperty("revision"), action = "arm", value }).Result.EnsureSuccessStatusCode();
        }

        Form desk = null;
        T On<T>(Func<T> read) => (T)desk.Invoke(read);
        WebView2 View(Form window) => (WebView2)type.BaseType.GetField("View", Any).GetValue(window);
        string Eval(string code)
        {
            var task = On(() => View(desk).CoreWebView2.ExecuteScriptAsync(code));
            return task.Wait(1500) ? task.Result : "";
        }
        // Закрытое окно и упавший процесс на время делают вызовы невозможными.
        bool Try(Func<bool> read)
        {
            try { return read(); }
            catch (Exception e) when (e is InvalidOperationException or COMException or AggregateException
                or TargetInvocationException or NullReferenceException) { return false; }
        }
        void Ready(Form previous, string step) => Until(() => Try(() =>
        {
            desk = Application.OpenForms.Cast<Form>().ToArray().FirstOrDefault(f => f.GetType() == type && f != previous);
            return desk is { IsHandleCreated: true } && Eval("!!document.querySelector('.show-next')") == "true";
        }), step);
        (string Status, string Device, bool Top) Output() => On(() =>
        {
            var outputs = (System.Collections.IDictionary)type.GetField("_outputs", Any).GetValue(desk);
            if (outputs[Hall] is null) return ("", "", false);
            object Field(string name) => outputs[Hall].GetType().GetField(name).GetValue(outputs[Hall]);
            var window = (Form)Field("Item1");
            return ((string)window.GetType().GetProperty("Status", Any).GetValue(window), (string)Field("Item2"), window.TopMost);
        });
        // Без ES_CONTINUOUS вызов только возвращает запрос, который поток держит сейчас.
        void Power(uint expected, string step) => Until(() => On(() => SetThreadExecutionState(1)) == expected, step);
        uint Browser() => On(() => View(desk).CoreWebView2.BrowserProcessId);

        Ready(null, "Открытие пульта");
        if (On(() => View(desk).CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled)) throw new Exception("F5 обновит пульт");
        Power(Idle, "Сон разрешён до показа");
        Arm(true);
        Power(Awake, "Запрет сна во время показа");
        say("Сон запрещён только во время показа, клавиши браузера отключены.");

        var place = new Rectangle(120, 90, 1180, 700);
        On(() => { desk.WindowState = FormWindowState.Normal; desk.Bounds = place; return true; });
        var second = Screen.AllScreens.FirstOrDefault(s => !s.Primary);
        if (second != null)
        {
            // restore: true не меняет сохранённые назначения мониторов.
            On(() => type.GetMethod("OpenOutput", Any).Invoke(desk, [Hall, "Зал", second, true, null]));
            Until(() => Output().Status == "live", "Окно зала");
        }

        Eval("window.checkMark = 1");
        var clock = Stopwatch.StartNew();
        On(() => { _ = View(desk).CoreWebView2.CallDevToolsProtocolMethodAsync("Page.crash", "{}"); return true; });
        Until(() => Try(() => Eval("!window.checkMark && !!document.querySelector('.show-next')") == "true"), "Страница после сбоя");
        say($"Страница пульта вернулась через {clock.ElapsedMilliseconds} мс.");
        Power(Awake, "Запрет сна после сбоя страницы");

        for (var attempt = 2; attempt <= 3; attempt++)
        {
            var previous = desk;
            clock.Restart();
            Process.GetProcessById((int)Browser()).Kill();
            Ready(previous, "Новое окно пульта");
            if (second != null)
            {
                Until(() => Try(() => Output().Status == "live"), "Окно зала после сбоя");
                if (Output() is var hall && (hall.Device != second.DeviceName || !hall.Top)) throw new Exception("Зал открылся не там: " + hall);
            }
            if (On(() => desk.Bounds) != place) throw new Exception("Положение окна потеряно: " + On(() => desk.Bounds));
            var count = Application.OpenForms.Cast<Form>().Count(f => f.GetType() == type);
            if (count != 1) throw new Exception("Окон пульта: " + count);
            Power(Awake, "Запрет сна в новом окне");
            say($"Окна{(second != null ? " пульта и зала" : " пульта")} вернулись через {clock.ElapsedMilliseconds} мс.");
        }
        Arm(false);
        Power(Idle, "Сон разрешён после показа");

        // Четвёртый сбой за минуту — сообщение вместо бесконечных попыток.
        Process.GetProcessById((int)Browser()).Kill();
        var dialog = IntPtr.Zero;
        Until(() => (dialog = FindWindowW("#32770", "Эфир")) != 0, "Сообщение о повторных сбоях");
        SendMessageW(dialog, 0x10, 0, 0);
        say("После трёх восстановлений за минуту попытки прекращаются с сообщением.");
    }
}
