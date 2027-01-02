using System.Diagnostics;
using System.Net.Http.Json;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

// Настоящие нажатия F9 и F8, пока активна чужая программа. Окно стенда не берёт фокус и стоит за краем экрана.
internal static class ShowKeysCheck
{
    private const uint NoRepeat = 0x4000;

    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr window, int id);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] private static extern void keybd_event(byte key, byte scan, uint flags, nuint extra);

    private static void Until(Func<bool> done, string step)
    {
        var end = Environment.TickCount64 + 9000;
        while (!done())
        {
            if (Environment.TickCount64 > end) throw new TimeoutException(step);
            Application.DoEvents();
            Thread.Sleep(5);
        }
    }

    private static T Await<T>(Task<T> task)
    {
        Until(() => task.IsCompleted, "Ответ стенда");
        return task.GetAwaiter().GetResult();
    }

    // Свободную клавишу можно занять. Нажатие для этой проверки не нужно.
    private static bool Free(Keys key)
    {
        if (!RegisterHotKey(0, 77, NoRepeat, (uint)key)) return false;
        UnregisterHotKey(0, 77);
        return true;
    }

    internal static void Check(Assembly assembly, Uri address)
    {
        if (!address.IsLoopback || address.Port == 8784) throw new Exception("Нужен отдельный сервер");
        if (!Free(Keys.F9) || !Free(Keys.F8)) throw new Exception("F9 или F8 уже занята на этом компьютере");
        const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var type = assembly.GetType("Efir.Desktop.OperatorWindow", true);
        using var http = new HttpClient { BaseAddress = address };
        JsonElement State() => Await(http.GetFromJsonAsync<JsonElement>("api/state"));
        string Shown() => State().GetProperty("program").GetProperty("base_id").GetString();
        void Send(string action, object value)
        {
            var state = State();
            var command = new Dictionary<string, object>
            {
                ["id"] = Guid.NewGuid(), ["epoch"] = state.GetProperty("epoch"), ["revision"] = state.GetProperty("revision"),
                ["action"] = action, [action == "publish" ? "slide_id" : "value"] = value,
            };
            if (action == "publish") command["targets"] = "program";
            Await(http.PostAsJsonAsync("api/commands", command)).EnsureSuccessStatusCode();
        }

        using var window = (Form)Activator.CreateInstance(type, flags, null,
            [new UriBuilder(address) { Query = "capture=manual" }.Uri, true], null);
        window.StartPosition = FormStartPosition.Manual;
        window.WindowState = FormWindowState.Normal;
        window.Bounds = new Rectangle(-25000, -25000, 1920, 1040);
        window.ShowInTaskbar = false;
        var view = (WebView2)type.BaseType.GetField("View", flags).GetValue(window);
        var loaded = false;
        view.NavigationCompleted += (_, args) => loaded = args.IsSuccess;
        ShowWindow(window.Handle, 4); // без активации
        _ = view.Handle;
        var open = (Task)type.BaseType.GetMethod("OpenPage", flags).Invoke(window, null);
        Until(() => open.IsCompleted, "Открытие пульта");
        Until(() => loaded, "Навигация к пульту");
        string Eval(string code) => Await(view.CoreWebView2.ExecuteScriptAsync(code));
        void Labels(string expected, string step) => Until(() =>
            Eval("[...document.querySelectorAll('.show-key kbd')].map(k => k.dataset.key + (k.dataset.busy ? '!' : '')).join(' ')") == $"\"{expected}\"", step);

        void Others(string step)
        {
            GetWindowThreadProcessId(GetForegroundWindow(), out var owner);
            if (owner == Environment.ProcessId || owner == view.CoreWebView2.BrowserProcessId)
                throw new Exception("Пульт забрал фокус: " + step);
        }
        void Press(Keys key, int repeats = 1)
        {
            // Незанятая клавиша дошла бы до программы, открытой на этом компьютере.
            if (Free(key)) throw new Exception($"{key} не занята");
            for (var i = 0; i < repeats; i++) keybd_event((byte)key, 0, 0, 0);
            keybd_event((byte)key, 0, 2, 0);
        }
        var times = new List<long>();
        void Step(Keys key, string slide, string step)
        {
            var watch = Stopwatch.StartNew();
            Press(key);
            Until(() => Shown() == slide, step);
            times.Add(watch.ElapsedMilliseconds);
            Until(() => Eval("document.querySelector('.slide-tile[aria-current=true]')?.dataset.slide") == $"\"{slide}\"", step + ", пульт");
            Others(step);
        }
        void Freed(string step) => Until(() => Free(Keys.F9) && Free(Keys.F8), "Клавиши не освобождены: " + step);

        Until(() => Eval("!!document.querySelector('.show-next')") == "true", "Полоса показа");
        Until(() => State().GetProperty("armed").GetBoolean() == false, "Экраны выключены");
        Labels("", "Подписи при выключенных экранах");
        Freed("экраны выключены");

        Send("arm", true);
        Labels("F8 F9", "Клавиши при включённых экранах");
        var plan = State().GetProperty("plan").EnumerateArray().Select(s => s.GetProperty("id").GetString()).ToArray();
        Send("publish", plan[0]);
        Until(() => Eval("document.querySelector('.slide-tile[aria-current=true]')?.dataset.slide") == $"\"{plan[0]}\"", "Первый слайд");
        Step(Keys.F9, plan[1], "Вперёд");
        Step(Keys.F9, plan[2], "Ещё вперёд");
        Step(Keys.F8, plan[1], "Назад");
        // Рамка в пульте перешла к показанному слайду, но активной осталась чужая программа.
        Until(() => Eval("document.visibilityState + ' ' + document.activeElement?.dataset.slide") == $"\"visible {plan[1]}\"", "Рамка в пульте");
        Others("Рамка в пульте");
        Press(Keys.F9, 12);
        Until(() => Shown() == plan[2], "Удержание клавиши");
        var end = Environment.TickCount64 + 700;
        Until(() => Environment.TickCount64 > end, "Пауза");
        if (Shown() != plan[2]) throw new Exception("Удержание клавиши пролистало несколько слайдов");
        Press(Keys.F8);
        Press(Keys.F8);
        Until(() => Shown() == plan[0], "Два быстрых нажатия");
        Console.WriteLine("F9 и F8: чужая программа активна, удержание и быстрые нажатия проверены");

        ShowWindow(window.Handle, 7); // свернуть без активации
        end = Environment.TickCount64 + 2500;
        Until(() => Environment.TickCount64 > end, "Пауза");
        Step(Keys.F9, plan[1], "Пульт свёрнут");
        Step(Keys.F9, plan[2], "Пульт свёрнут, второй слайд");
        ShowWindow(window.Handle, 4);
        Console.WriteLine($"F9: свёрнутый пульт, отклик {string.Join(", ", times)} мс");

        Eval("document.querySelector('.show-next').ownerDocument.defaultView.chrome.webview.dispatchEvent(new MessageEvent('message', {data:'settings'}))");
        Until(() => Eval("!!document.querySelector('dialog[open]')") == "true", "Окно настроек");
        Step(Keys.F8, plan[1], "Открыты настройки");
        Eval("document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', {cancelable:true}))");

        loaded = false;
        type.BaseType.GetMethod("ReloadPage", flags).Invoke(window, null);
        Until(() => loaded, "Обновление пульта");
        Labels("F8 F9", "Клавиши после обновления пульта");
        Step(Keys.F9, plan[2], "После обновления пульта");

        // Назначение: нажатие без фокуса пульта, долгое удержание, перезагрузка, обмен и возврат.
        void Settings() => Eval("chrome.webview.dispatchEvent(new MessageEvent('message', {data:'settings'}))");
        void Close() => Eval("document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', {cancelable:true}))");
        void Assign(string command, Keys key, string step)
        {
            Until(() => Eval($"!!document.querySelector('[data-setting=\"keys.{command}\"] button:last-child')") == "true", step + ", настройки");
            Eval($"document.querySelector('[data-setting=\"keys.{command}\"] button:last-child').click()");
            Until(() => !Free(Keys.Pause) && !Free(key), step + ", ожидание нажатия");
            for (var i = 0; i < 40; i++) { keybd_event((byte)key, 0, 0, 0); Application.DoEvents(); Thread.Sleep(25); }
            if (Eval($"document.querySelector('[data-setting=\"keys.{command}\"]').textContent.includes('Жду нажатия')") != "true")
                throw new Exception("Клавиша назначена до отпускания");
            keybd_event((byte)key, 0, 2, 0);
        }
        Settings();
        Assign("next", Keys.MediaNextTrack, "Следующий трек");
        Labels("F8 MediaTrackNext", "Назначен следующий трек");
        if (!Free(Keys.F9) || !Free(Keys.Pause)) throw new Exception("Лишние клавиши не освобождены");
        Assign("previous", Keys.VolumeDown, "Тише");
        Labels("AudioVolumeDown MediaTrackNext", "Назначена клавиша громкости");
        if (Shown() != plan[2]) throw new Exception("Назначение сменило слайд");
        Close();
        Step(Keys.VolumeDown, plan[1], "Назад клавишей громкости");
        Step(Keys.MediaNextTrack, plan[2], "Вперёд клавишей трека");
        loaded = false;
        type.BaseType.GetMethod("ReloadPage", flags).Invoke(window, null);
        Until(() => loaded, "Обновление пульта");
        Labels("AudioVolumeDown MediaTrackNext", "Выбор после обновления");
        Step(Keys.VolumeDown, plan[1], "Назад после обновления");
        Settings();
        Assign("next", Keys.VolumeDown, "Обмен");
        Labels("MediaTrackNext AudioVolumeDown", "Клавиши поменялись местами");
        Eval("[...document.querySelectorAll('dialog button')].find(b => b.textContent === 'Вернуть F9 и F8').click()");
        Labels("F8 F9", "Возврат F9 и F8");
        if (!Free(Keys.MediaNextTrack) || !Free(Keys.VolumeDown)) throw new Exception("Прежние клавиши не освобождены");
        Close();
        Step(Keys.F9, plan[2], "F9 после возврата");
        Console.WriteLine("Назначение: трек и громкость, удержание, обмен, обновление и возврат проверены");

        Send("arm", false);
        Labels("", "Подписи после выключения экранов");
        Freed("экраны выключены снова");
        if (!RegisterHotKey(0, 78, NoRepeat, (uint)Keys.F8)) throw new Exception("F8 не свободна");
        Send("arm", true);
        Labels("F8! F9", "Предупреждение о занятой F8");
        if (!Eval("document.body.innerText").Contains("Другая программа заняла F8")) throw new Exception("Нет сообщения о занятой клавише");
        UnregisterHotKey(0, 78);
        Labels("F8 F9", "Клавиша освободилась");
        Console.WriteLine("F8: предупреждение и автоматическое подключение проверены");
        // При включённых экранах обычное закрытие ждёт ответа оператора.
        type.BaseType.GetMethod("RequestRestart", flags).Invoke(window, null);
        Until(() => window.IsDisposed, "Закрытие пульта при перезапуске");
        Freed("пульт закрыт");
    }
}
