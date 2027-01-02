using System.Text.Json;

namespace Efir.Desktop;

/// <summary>
/// Tells about a new version, downloads it while the desk keeps working and installs it when the operator says so.
/// It opens without taking the keyboard, so the keys of the show stay with the desk.
/// </summary>
internal sealed class UpdateWindow : Form
{
    private readonly Label _title = new() { AutoSize = true, Font = new Font("Segoe UI Semibold", 13F), ForeColor = Color.White };
    private readonly Label _text = new() { AutoSize = true, ForeColor = Color.Gainsboro, Margin = new Padding(3, 8, 3, 8) };
    private readonly LinkLabel _news = new() { AutoSize = true, LinkColor = Color.FromArgb(125, 190, 255), ActiveLinkColor = Color.White };
    private readonly ProgressBar _progress = new() { Height = 10, Maximum = 1000, Visible = false };
    private readonly CheckBox _skip = new() { AutoSize = true, ForeColor = Color.Gainsboro, Margin = new Padding(3, 10, 3, 3) };
    private readonly Button _main = Key(Color.FromArgb(53, 92, 123)), _later = Key(Color.FromArgb(61, 62, 66));
    private readonly CancellationTokenSource _stop = new();
    private readonly bool _quiet;
    private Action _next = () => { };
    private Release? _release;
    private bool _offers;

    /// <summary>The downloaded setup program that the operator agreed to run.</summary>
    internal event Action<string>? InstallRequested;

    protected override bool ShowWithoutActivation => _quiet;

    /// <param name="found">Null if the operator asked for a check from the menu.</param>
    internal UpdateWindow(Release? found)
    {
        _quiet = found != null;
        Text = DesktopLanguage.T("Обновление «Эфира»");
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96F, 96F);
        Font = new Font("Segoe UI", 10F);
        BackColor = Color.FromArgb(42, 43, 46);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = ShowInTaskbar = ShowIcon = false;
        StartPosition = FormStartPosition.CenterParent;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        const int width = 440;
        foreach (var label in new Control[] { _title, _text, _skip }) label.MaximumSize = new Size(width, 0);
        _progress.Width = width;
        var keys = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.RightToLeft, MinimumSize = new Size(width, 0), Margin = new Padding(0, 14, 0, 0) };
        keys.Controls.AddRange([_later, _main]);
        var page = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, FlowDirection = FlowDirection.TopDown, WrapContents = false, Padding = new Padding(20, 16, 20, 16) };
        page.Controls.AddRange([_title, _text, _news, _progress, _skip, keys]);
        Controls.Add(page);
        _news.Text = DesktopLanguage.T("Что нового");
        _news.LinkClicked += (_, _) => ProjectLinks.Open(_release is { } release ? $"releases/tag/{release.Tag}" : "releases/latest");
        _skip.Text = DesktopLanguage.T("Не показывать до следующей версии");
        _main.Click += (_, _) => _next();
        _later.Click += (_, _) => Close();
        CancelButton = _later;
        Shown += (_, _) => OperatorMenuRenderer.DarkTitleBar(Handle);
        FormClosed += (_, _) =>
        {
            _stop.Cancel();
            if (_release is { } release && _offers) Updates.Skip(release, _skip.Checked);
        };
        if (found != null) Offer(found);
        else Check();
    }

    private static Button Key(Color color) => new()
    {
        AutoSize = true, MinimumSize = new Size(110, 32), Padding = new Padding(8, 2, 8, 2),
        FlatStyle = FlatStyle.Flat, BackColor = color, ForeColor = Color.White, FlatAppearance = { BorderColor = Color.FromArgb(84, 86, 90) },
    };

    private void Page(string title, string text, string main, Action? next, string later, bool news = false, bool progress = false, bool skip = false)
    {
        _title.Text = title;
        _text.Text = text;
        _text.Visible = text.Length > 0;
        _main.Text = main;
        _main.Visible = next != null;
        _next = next ?? (() => { });
        _later.Text = later;
        _news.Visible = news;
        _progress.Visible = progress;
        _skip.Visible = _offers = skip;
    }

    private async void Check()
    {
        Page(DesktopLanguage.T("Проверяем обновления…"), "", "", null, DesktopLanguage.T("Отмена"));
        try
        {
            var found = await Updates.FindAsync(_stop.Token);
            if (IsDisposed) return;
            if (found != null) Offer(found);
            else Page(DesktopLanguage.T("У вас последняя версия"), $"{DesktopLanguage.T("Версия")} {ProjectLinks.Version}", "", null, DesktopLanguage.T("Закрыть"));
        }
        catch (Exception e) when (Expected(e))
        {
            if (!IsDisposed) Failed(DesktopLanguage.T("Не удалось проверить обновления"), DesktopLanguage.T("Проверьте подключение к интернету."), Check);
        }
    }

    internal static bool Expected(Exception error) => error is HttpRequestException or OperationCanceledException or JsonException or
        IOException or UnauthorizedAccessException or InvalidDataException or FormatException or KeyNotFoundException or InvalidOperationException;

    private void Failed(string title, string text, Action again) =>
        Page(title, text, DesktopLanguage.T("Повторить"), again, DesktopLanguage.T("Закрыть"), news: true);

    private void Offer(Release release)
    {
        _release = release;
        _skip.Checked = Updates.Skipped(release);
        var title = DesktopLanguage.English ? $"Efir {release.Name} is available" : $"Вышла новая версия {release.Name}";
        var size = release.Size / 1_000_000;
        if (Updates.CanInstall)
            Page(title, DesktopLanguage.English
                ? $"You have {ProjectLinks.Version}. The update takes {size} MB, and you can keep working while it downloads. Songs, plans and settings stay."
                : $"У вас {ProjectLinks.Version}. Обновление занимает {size} МБ, во время загрузки можно работать. Песни, планы и настройки останутся.",
                DesktopLanguage.T("Обновить"), Download, DesktopLanguage.T("Позже"), news: true, skip: true);
        else
            Page(title, DesktopLanguage.English
                ? $"You have {ProjectLinks.Version}. This copy runs without installation. Unpack the new version into a new folder and move “data” there."
                : $"У вас {ProjectLinks.Version}. Эта копия работает без установки. Распакуйте новую версию в новую папку и перенесите туда «data».",
                DesktopLanguage.T("Открыть страницу"), () => { ProjectLinks.Open($"releases/tag/{release.Tag}"); Close(); }, DesktopLanguage.T("Позже"), skip: true);
    }

    private async void Download()
    {
        var release = _release!;
        Updates.Skip(release, false);
        Page(DesktopLanguage.T("Загружаем обновление"), " ", "", null, DesktopLanguage.T("Отмена"), progress: true);
        var progress = new Progress<long>(done =>
        {
            if (IsDisposed || !_progress.Visible) return;
            _progress.Value = (int)Math.Clamp(done * 1000 / release.Size, 0, 1000);
            _text.Text = DesktopLanguage.English
                ? $"{done / 1_000_000} of {release.Size / 1_000_000} MB. You can keep working."
                : $"{done / 1_000_000} из {release.Size / 1_000_000} МБ. Можно продолжать работу.";
        });
        try
        {
            var setup = await Updates.DownloadAsync(release, progress, _stop.Token);
            if (!IsDisposed) Ready(release, setup);
        }
        catch (Exception e) when (Expected(e))
        {
            if (!IsDisposed) Failed(DesktopLanguage.T("Не удалось загрузить обновление"), e is InvalidDataException ? e.Message
                : DesktopLanguage.T("Связь прервалась или на диске нет места. Загрузка продолжится с того же места."), Download);
        }
    }

    private void Ready(Release release, string setup) => Page(
        DesktopLanguage.English ? $"Efir {release.Name} is ready to install" : $"Версия {release.Name} готова к установке",
        DesktopLanguage.T("«Эфир» закроется примерно на минуту и откроется снова. Экраны погаснут. Сохраните открытую правку и не устанавливайте во время служения."),
        DesktopLanguage.T("Установить сейчас"), () => InstallRequested?.Invoke(setup), DesktopLanguage.T("Позже"), news: true);

    protected override void Dispose(bool disposing)
    {
        if (disposing) _stop.Dispose();
        base.Dispose(disposing);
    }
}
