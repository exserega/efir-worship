using System.Reflection;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

// Скрытый WebView2 оператора, физический WAV во временной папке, без открытия окон зала.
internal static class AudioDropCheck
{
    private static void Until(Func<bool> done, string step)
    {
        var end = Environment.TickCount64 + 9000;
        while (!done())
        {
            if (Environment.TickCount64 > end) throw new TimeoutException(step);
            Application.DoEvents();
            Thread.Sleep(15);
        }
    }

    private static T Await<T>(Task<T> task)
    {
        Until(() => task.IsCompleted, "Ответ WebView2");
        return task.GetAwaiter().GetResult();
    }

    internal static void Check(Assembly assembly, Uri address)
    {
        if (Environment.GetEnvironmentVariable("EFIR_SONG_CHECK") == null)
            CheckWindow(assembly, address, true);
        CheckWindow(assembly, address, false);
    }

    private static void CheckWindow(Assembly assembly, Uri address, bool leaveDraft)
    {
        if (!address.IsLoopback || address.Port == 8784) throw new Exception("Нужен отдельный сервер");
        // До установки виртуального входа запрещаем автоматический захват оборудования.
        address = new UriBuilder(address) { Query = "capture=manual" }.Uri;
        const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var type = assembly.GetType("Efir.Desktop.OperatorWindow", true);
        using var window = (Form)Activator.CreateInstance(type, flags, null, [address, true], null);
        window.WindowState = FormWindowState.Normal;
        window.Bounds = new Rectangle(-25000, -25000, 1400, 900);
        var view = (WebView2)type.BaseType.GetField("View", flags).GetValue(window);
        _ = window.Handle;
        _ = view.Handle;
        Console.WriteLine("WebView2: инициализация на временном профиле");
        var loaded = false;
        view.NavigationCompleted += (_, args) => loaded = args.IsSuccess;
        if (Environment.GetEnvironmentVariable("EFIR_SONG_CHECK") != null)
        {
            window.StartPosition = FormStartPosition.Manual;
            window.ShowInTaskbar = false;
            window.Show();
        }
        else
        {
            var open = (Task)type.BaseType.GetMethod("OpenPage", flags).Invoke(window, null);
            Until(() => open.IsCompleted, "Загрузка пульта");
            open.GetAwaiter().GetResult();
        }
        Until(() => loaded, "Навигация к пульту");
        var expected = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
        if (string.IsNullOrWhiteSpace(expected) ||
            !Path.GetFullPath(view.CoreWebView2.Environment.UserDataFolder).Equals(
                Path.GetFullPath(expected), StringComparison.OrdinalIgnoreCase))
            throw new Exception("Проверка требует отдельного профиля WebView2");
        if (!view.AllowExternalDrop) throw new Exception("WebView2 запрещает перенос файлов");
        string Eval(string code) => Await(view.CoreWebView2.ExecuteScriptAsync(code));
        Until(() => Eval("document.querySelector('#output-audio:not([hidden]) button[aria-label=\"Импортировать аудио\"]')?.disabled") == "false",
              "Готовность аудиотеки");
        // Оператор перетаскивает файл в активный пульт. У фоновой вкладки Chromium откладывает чтение аудио.
        Await(view.CoreWebView2.CallDevToolsProtocolMethodAsync("Emulation.setFocusEmulationEnabled", """{"enabled":true}"""));
        if (Environment.GetEnvironmentVariable("EFIR_SONG_CHECK") is { } folderName)
        {
            if (Environment.GetEnvironmentVariable("EFIR_SONG_WAV") != null)
            {
                MicrophoneCheck.Check(window, view.CoreWebView2, Eval, Until);
                if (Environment.GetEnvironmentVariable("EFIR_MIC_FIRST") == "1") return;
            }
            SongSearchCheck.Check(view.CoreWebView2, folderName, Eval, Until);
            return;
        }
        DraftCheck.Check(Eval, Until, leaveDraft);
        if (leaveDraft) return;
        var screens = window.MainMenuStrip.Items.OfType<ToolStripMenuItem>().Single(i => i.Text == "Экраны");
        var protectedItems = screens.DropDownItems.Cast<ToolStripItem>().Where(i =>
            i.Text is "Зал" or "Сцена" or "Закрыть окна вывода").ToArray();
        if (protectedItems.Length != 3) throw new Exception("Нет команд управления мониторами");
        Eval("document.querySelector('.desk-menu-button').click()");
        Until(() => Eval("!!document.querySelector('.service-toggle input')") == "true", "Меню панелей");
        foreach (var protect in new[] { true, false })
        {
            Eval("document.querySelector('.service-toggle input').click()");
            Until(() => protectedItems.All(i => i.Enabled != protect), "Защита экранов в меню Windows");
        }
        Eval("document.querySelector('.desk-menu header button').click()");
        Until(() => Eval("!!document.querySelector('.desk-menu')") == "false", "Возврат к пульту");
        Console.WriteLine("WebView2: защита и возврат команд экранов проверены");
        TimerCheck.Check(Eval, Until);
        SlideMenuCheck.Check(Eval, Until);
        Until(() => Eval("!!document.querySelector('#output-audio:not([hidden])')") == "true", "Возврат к аудио");
        var point = JsonSerializer.Deserialize<double[]>(Eval("""
            (() => {
              const dock = document.querySelector('#output-audio');
              dock.scrollIntoView({block:'center'});
              const r = dock.getBoundingClientRect();
              return [r.left + r.width / 2, r.top + r.height / 2];
            })()
            """));
        var folder = Directory.CreateTempSubdirectory("efir-audio-");
        string path = Path.Combine(folder.FullName, "Проверка переноса.wav");
        try
        {
            using (var writer = new BinaryWriter(File.Create(path)))
            {
                writer.Write("RIFF"u8);
                writer.Write(16036);
                writer.Write("WAVEfmt "u8);
                writer.Write(16);
                writer.Write((short)1);
                writer.Write((short)1);
                writer.Write(8000);
                writer.Write(16000);
                writer.Write((short)2);
                writer.Write((short)16);
                writer.Write("data"u8);
                writer.Write(16000);
                writer.Write(new byte[16000]);
            }
            foreach (var action in new[] { "dragEnter", "dragOver", "drop" })
            {
                var args = new { type = action, x = point[0], y = point[1],
                    data = new { files = new[] { path }, items = Array.Empty<string>(), dragOperationsMask = 1 } };
                Await(view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchDragEvent", JsonSerializer.Serialize(args)));
                if (action == "dragOver")
                    Until(() => Eval("!!document.querySelector('.audio-drop-target')") == "true", "Подсветка аудиотеки");
            }
            try
            {
                Until(() => Eval("!!document.querySelector('.audio-tracks button[title=\"Проверка переноса.wav\"]')") == "true",
                      "Дорожка в аудиотеке");
            }
            catch
            {
                Console.WriteLine(Eval("[document.querySelector('#output-audio').innerText, document.visibilityState]"));
                throw;
            }
            if (Eval("!!document.querySelector('audio')") != "false") throw new Exception("Запуск звука при переносе");
            var row = JsonSerializer.Deserialize<double[]>(Eval("""
                (() => {
                    const b = document.querySelector('.audio-tracks button[title="Проверка переноса.wav"]');
                    b.scrollIntoView({block:'center'});
                    const r = b.getBoundingClientRect();
                    return [r.left + 30, r.top + r.height / 2];
                })()
                """));
            foreach (var action in new[] { "mousePressed", "mouseReleased" })
            {
                var args = new { type = action, x = row[0], y = row[1], button = "right", clickCount = 1 };
                Await(view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", JsonSerializer.Serialize(args)));
            }
            Until(() => Eval("document.querySelectorAll('.media-menu [role=menuitem]').length") == "7"
                && Eval("!!document.querySelector('.media-menu [aria-label=\"Добавить в план\"]')") == "true", "Меню аудио");
            if (Eval("!!document.querySelector('audio')") != "false") throw new Exception("Запуск звука по ПКМ");
            Console.WriteLine("WebView2: перенос WAV и меню аудиозаписи без запуска звука проверены.");
            MediaOriginCheck.Check(path, Eval, Until,
                (method, payload) => Await(view.CoreWebView2.CallDevToolsProtocolMethodAsync(method, payload)));
        }
        finally
        {
            File.Delete(path);
            folder.Delete();
        }
    }
}
