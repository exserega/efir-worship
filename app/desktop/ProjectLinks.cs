using System.ComponentModel;
using System.Diagnostics;
using System.Reflection;

namespace Efir.Desktop;

/// <summary>Opens the public project in the default browser. The desk itself never navigates away from this PC.</summary>
internal static class ProjectLinks
{
    private const string Project = "https://github.com/exserega/efir-worship";

    internal static string Version => (typeof(ProjectLinks).Assembly
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "").Split('+')[0];

    internal static void Open(string page)
    {
        try { Process.Start(new ProcessStartInfo($"{Project}/{page}") { UseShellExecute = true })?.Dispose(); }
        catch (Win32Exception) { }
    }

    internal static void OpenGuide() => Open(DesktopLanguage.English ? "#readme" : "blob/main/docs/ru.md");

    internal static void ShowAbout(Form owner, Uri address)
    {
        var page = new TaskDialogPage
        {
            Caption = DesktopLanguage.T("О приложении"),
            Heading = DesktopLanguage.T("Эфир · Пульт служения\n").Trim(),
            Text = $"{DesktopLanguage.T("Версия")} {Version}\n{address}\n\n" +
                DesktopLanguage.T("Свободная программа под лицензией GNU GPL версии 3. Поставляется без гарантий.") +
                $"\n<a href=\"\">{Project}</a>",
            EnableLinks = true,
            Buttons = { TaskDialogButton.OK },
        };
        page.LinkClicked += (_, _) => Open("");
        TaskDialog.ShowDialog(owner, page);
    }
}
