namespace Efir.Desktop;

/// <summary>Per-user data of this edition: browser profile, screen assignments and the library of an installed copy.</summary>
internal static class DeskFolder
{
    internal static string Root { get; private set; } = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Efir Worship");

    internal static void Use(string folder) => Root = folder;

    internal static string WebView
    {
        get
        {
            var chosen = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
            return string.IsNullOrWhiteSpace(chosen) ? Path.Combine(Root, "WebView2") : chosen;
        }
    }
}
