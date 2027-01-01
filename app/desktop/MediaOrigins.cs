using System.Diagnostics;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Efir.Desktop;

// Только локальный профиль оператора. В сообщение из JS не принимаем произвольные пути.
internal static class MediaOrigins
{
    private record Result(string? path = null, bool available = false, string? error = null);

    internal static async Task Handle(CoreWebView2 browser, CoreWebView2WebMessageReceivedEventArgs message,
                                      string command)
    {
        var parts = command.Split(':');
        if (parts.Length != 4 || !Guid.TryParseExact(parts[2], "N", out var id) ||
            !Guid.TryParseExact(parts[3], "D", out var request) || parts[1] is not ("read" or "link" or "show")) return;
        var source = message.Source;
        var directory = Path.Combine(browser.Environment.UserDataFolder, "EfirOriginals");
        Result result;
        try
        {
            var selected = parts[1] == "link" && message.AdditionalObjects is [CoreWebView2File file]
                ? file.Path : null;
            result = await Task.Run(() => ProcessRequest(directory, id, parts[1], selected));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException
                                        or System.ComponentModel.Win32Exception or NotSupportedException)
        {
            result = new(error: DesktopLanguage.T("Не удалось получить доступ к исходному файлу. Проверьте диск и права доступа."));
        }
        try
        {
            if (browser.Source == source)
                browser.PostWebMessageAsJson(JsonSerializer.Serialize(new { mediaOrigin = request, result }));
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.Runtime.InteropServices.COMException)
        {
            // Пульт уже закрыт.
        }
    }

    private static Result ProcessRequest(string directory, Guid id, string action, string? selected)
    {
        var entry = Path.Combine(directory, id.ToString("N"));
        if (action == "link")
        {
            if (string.IsNullOrEmpty(selected) || !Path.IsPathFullyQualified(selected) || !File.Exists(selected))
                return new(error: DesktopLanguage.T("Выберите доступный файл в Проводнике."));
            if (Path.GetFileName(selected).Equals(id.ToString("N"), StringComparison.OrdinalIgnoreCase))
                return new(error: DesktopLanguage.T("Выберите исходный файл за пределами рабочей копии."));
            Directory.CreateDirectory(directory);
            var temporary = Path.Combine(directory, Path.GetRandomFileName());
            try
            {
                File.WriteAllText(temporary, selected);
                File.Move(temporary, entry, true);
            }
            finally { File.Delete(temporary); }
        }
        if (!File.Exists(entry)) return new();
        var path = File.ReadAllText(entry);
        if (!Path.IsPathFullyQualified(path) || !File.Exists(path)) return new(path);
        if (action == "show")
        {
            var start = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),
                                                         "explorer.exe")) { UseShellExecute = false };
            start.ArgumentList.Add("/select,");
            start.ArgumentList.Add(path);
            using var explorer = Process.Start(start);
        }
        return new(path, true);
    }
}
