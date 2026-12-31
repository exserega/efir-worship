using System.Text.Json;

internal static class MediaOriginCheck
{
    internal static void Check(string path, Func<string, string> eval, Action<Func<bool>, string> until,
                               Func<string, string, string> devTools)
    {
        void Pick(string selector, string filename)
        {
            using var document = JsonDocument.Parse(devTools("DOM.getDocument", "{}"));
            var id = document.RootElement.GetProperty("root").GetProperty("nodeId").GetInt32();
            using var field = JsonDocument.Parse(devTools("DOM.querySelector",
                JsonSerializer.Serialize(new { nodeId = id, selector })));
            var nodeId = field.RootElement.GetProperty("nodeId").GetInt32();
            if (nodeId == 0) throw new Exception("Нет поля " + selector);
            devTools("DOM.setFileInputFiles", JsonSerializer.Serialize(new { nodeId, files = new[] { filename } }));
        }
        void Properties()
        {
            until(() => eval("""
                (() => {
                  const button = [...document.querySelectorAll('.media-menu [role=menuitem]')]
                    .find(b => b.innerText.includes('Свойства'));
                  if (!button) return false;
                  button.click();
                  return true;
                })()
                """) == "true", "Открытие свойств");
        }
        void Close()
        {
            eval("document.querySelector('.cue-inspector [aria-label=Закрыть]').click()");
            until(() => eval("!!document.querySelector('.cue-inspector')") == "false", "Закрытие свойств");
        }
        void Open(int index)
        {
            eval("document.querySelectorAll('.audio-tracks button.catalog-row')[" + index +
                 "].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:500,clientY:300}))");
            Properties();
        }
        bool Linked(string filename) => eval("document.querySelector('.original-path')?.title === " +
            JsonSerializer.Serialize(filename) + " && document.querySelector('.cue-original button.icon-button')?.disabled === false") == "true";

        Properties();
        until(() => Linked(path), "Путь после переноса WAV");
        until(() => eval("!document.querySelector('.cue-info').innerText.includes('.sqlite3.media')") == "true", "Только исходный путь WAV");
        Close();
        var folder = Directory.CreateTempSubdirectory("efir-second-");
        var other = Path.Combine(folder.FullName, Path.GetFileName(path));
        var moved = Path.Combine(folder.FullName, "Переезд.wav");
        try
        {
            var content = File.ReadAllBytes(path);
            content[^1] ^= 1;
            File.WriteAllBytes(other, content);
            Pick("#import-audio-files", other);
            until(() => eval("document.querySelectorAll('.audio-tracks button.catalog-row').length") == "2", "Второй WAV");
            Open(0);
            until(() => Linked(other), "Выбор файла с таким же именем");
            Close();
            File.Move(path, moved);
            Open(1);
            until(() => eval("!!document.querySelector('.original-missing')") == "true", "Оригинал перемещён");
            Pick(".cue-original input.origin-picker", other);
            until(() => eval("document.querySelector('.cue-original')?.innerText.includes('отличается')") == "true",
                  "Отказ привязки разных записей одного размера");
            Pick(".cue-original input.origin-picker", moved);
            until(() => Linked(moved), "Путь уточнён");
            Close();
            eval("window.beforeOriginReload = true; setTimeout(() => location.reload(), 0)");
            until(() => eval("!window.beforeOriginReload && document.querySelectorAll('.audio-tracks button.catalog-row').length === 2") == "true",
                  "Перезагрузка пульта");
            Open(1);
            until(() => Linked(moved), "Повторное открытие свойств после перезагрузки");
            Close();
            Console.WriteLine("WebView2: пути переноса, выбора, одинаковые имена, перенос и сверка WAV проверены.");
        }
        finally
        {
            File.Delete(moved);
            File.Delete(other);
            folder.Delete();
        }
    }
}
