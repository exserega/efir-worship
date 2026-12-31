using System.Reflection;
using Microsoft.Web.WebView2.Core;

internal static class MicrophoneCheck
{
    // Используем только виртуальное устройство WebView2 в изолированном профиле.
    internal static void Check(Form window, CoreWebView2 view, Func<string, string> eval,
                               Action<Func<bool>, string> until)
    {
        if (Environment.GetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")
            ?.Split(' ').Contains("--use-fake-device-for-media-stream") != true)
            throw new InvalidOperationException("Нет виртуального микрофона");
        const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
        var access = window.GetType().BaseType.GetProperty("Microphone", flags).GetValue(window);
        var confirm = access.GetType().GetProperty("Confirm", flags);
        var previous = confirm.GetValue(access);
        int prompts = 0;
        var choice = DialogResult.Cancel;
        confirm.SetValue(access, new Func<DialogResult>(() => { prompts++; return choice; }));
        void Open(bool allowed, int expected)
        {
            eval("""
                window.micResult = null;
                navigator.mediaDevices.getUserMedia({audio:true}).then(stream => {
                    stream.getTracks().forEach(t=>t.stop())
                    window.micResult=true
                }).catch(error=>window.micResult=error.name)
                """);
            until(() => eval("window.micResult != null") == "true", "Решение о доступе");
            var result = eval("window.micResult");
            if (result != (allowed ? "true" : "\"NotAllowedError\"") || prompts != expected)
                throw new Exception($"Результат микрофона {result}, запросов {prompts}, ожидалось {expected}");
        }
        void Edit(DialogResult value)
        {
            choice = value;
            var menu = window.MainMenuStrip.Items.OfType<ToolStripMenuItem>().Single(m => m.Text == "Файл");
            menu.DropDownItems.Cast<ToolStripItem>().Single(item => item.Text == "Доступ к микрофону…").PerformClick();
            var expected = value == DialogResult.Yes ? "granted" : "denied";
            until(() => {
                eval("navigator.permissions.query({name:'microphone'}).then(p=>window.permission=p.state)");
                return eval("window.permission === '" + expected + "'") == "true";
            }, "Сохранение решения");
        }
        try
        {
            if (Environment.GetEnvironmentVariable("EFIR_MIC_FIRST") != "1")
            {
                Open(true, 0);
                Console.WriteLine("WebView2: новый процесс открыл виртуальный микрофон без запроса.");
                Edit(DialogResult.No);
                Open(false, 1);
                Edit(DialogResult.Yes);
                Open(true, 2);
                Console.WriteLine("WebView2: запрет и возврат доступа через меню проверены.");
                return;
            }
            Open(false, 1);
            choice = DialogResult.Yes;
            Open(true, 2);
            view.Reload();
            until(() => eval("typeof window.micResult === 'undefined' && !!document.querySelector('.song-quick')") == "true",
                "Повторный вход в пульт");
            Open(true, 2);
            Console.WriteLine("WebView2: отмена, разрешение и повторный вход проверены.");
        }
        finally { confirm.SetValue(access, previous); }
    }
}
