using System.Runtime.InteropServices;
using System.Text.Json;

namespace Efir.Desktop;

internal sealed record DisplayProfile(string Route, string Identity, string Label, JsonElement? Settings = null)
{
    internal static bool ValidRoute(string route) => route is "/display/audience" or "/display/stage" ||
        (route.StartsWith("/display/stage?screen=") && Guid.TryParseExact(route["/display/stage?screen=".Length..], "D", out _));

    internal static string? IdentityFor(string adapter)
    {
        // Multiple active targets on one source mean Windows is duplicating the desktop.
        var found = new List<string>();
        for (uint index = 0; ; index++)
        {
            var info = new DisplayDevice { Size = Marshal.SizeOf<DisplayDevice>() };
            if (!EnumDisplayDevices(adapter, index, ref info, 1)) break;
            if ((info.Flags & 1) != 0 && !string.IsNullOrEmpty(info.Id)) found.Add(info.Id);
        }
        return found.Count == 1 ? found[0] : null;
    }

    internal static Screen? Resolve(string identity, IEnumerable<(Screen Screen, string? Identity)> devices)
    {
        var matches = devices.Where(d => d.Identity == identity).ToArray();
        return matches.Length == 1 && !matches[0].Screen.Primary ? matches[0].Screen : null;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DisplayDevice
    {
        public int Size;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string Name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string Description;
        public int Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string Id;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=128)] public string Key;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool EnumDisplayDevices(string device, uint index, ref DisplayDevice info, uint flags);
}

internal sealed class DisplayProfiles
{
    private readonly string _path;
    internal Dictionary<string, DisplayProfile> Saved { get; } = new();
    internal string Error { get; private set; } = "";

    internal DisplayProfiles(Uri address, bool rehearsal, int profilePort)
    {
        // У встроенного сервера порт может меняться от запуска к запуску.
        _path = Path.Combine(DeskFolder.Root, $"screens-{address.Host}-{profilePort}.json");
        if (rehearsal) return;
        try
        {
            var path = File.Exists(_path) ? _path : Path.Combine(DeskFolder.Root, $"screens-{address.Host}-{address.Port}.json");
            if (!File.Exists(path)) return;
            var items = JsonSerializer.Deserialize<Dictionary<string, DisplayProfile>>(File.ReadAllText(path));
            if (items == null) return;
            foreach (var (slot, profile) in items)
            {
                if (profile == null || string.IsNullOrEmpty(profile.Identity) || string.IsNullOrEmpty(profile.Route) ||
                    !DisplayProfile.ValidRoute(profile.Route)) continue;
                if (slot == profile.Route || (profile.Route == "/display/audience" && Guid.TryParseExact(slot, "D", out _)))
                    Saved[slot] = profile;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            Error = DesktopLanguage.T("Не удалось прочитать назначения мониторов. Проверьте настройки.");
        }
    }

    internal void Save()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
            var temp = _path + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(Saved));
            File.Move(temp, _path, true);
            Error = "";
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Error = DesktopLanguage.T("Назначения работают только до закрытия пульта. Не удалось сохранить файл настроек.");
        }
    }
}
