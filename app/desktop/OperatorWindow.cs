using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using System.Text.Json;

namespace Efir.Desktop;

internal sealed partial class OperatorWindow : ConsoleWindow
{
    private readonly Uri _address;
    private readonly Dictionary<string, (ConsoleWindow Window, string Device)> _outputs = new();
    private ConsoleWindow? _assistant;
    private readonly bool _rehearsal;
    private const string Audience = "/display/audience";
    private readonly ToolStripMenuItem _audienceMenu;
    private bool _serviceMode;
    private readonly ShowKeys _showKeys;
    private readonly ShowPower _power = new();

    private bool Live => _showKeys.Holding || _outputs.Values.Any(output => output.Window is OutputWindow { Status: "live" });

    private void UpdatePower() => _power.SetActive(!_closing && Live);

    private void ReleaseKeys()
    {
        _showKeys.Release();
        UpdatePower();
    }

    internal OperatorWindow(Uri address, bool rehearsal = false) : this(address, rehearsal, address.Port) { }

    internal OperatorWindow(Uri address, bool rehearsal, int profilePort)
        : base(address, rehearsal ? "Эфир — репетиция" : "Эфир — пульт оператора")
    {
        _address = address;
        _rehearsal = rehearsal;
        _profiles = new DisplayProfiles(address, rehearsal, profilePort);
        _showKeys = new ShowKeys(() => View.CoreWebView2);
        MinimumSize = new Size(760, 520);
        WindowState = FormWindowState.Maximized;
        var menu = new OperatorTitleMenu(this);
        ToolStripMenuItem Commands(string title, params (string Label, string Command)[] entries)
        {
            var group = new ToolStripMenuItem(title);
            foreach (var (label, command) in entries)
                group.DropDownItems.Add(label, null, async (_, _) =>
                {
                    if (command is "import-audio" or "import-media") await ImportFiles(command);
                    else View.CoreWebView2?.PostWebMessageAsString(command);
                });
            group.DropDownOpening += (_, _) =>
            {
                for (int i = 0; i < entries.Length; i++)
                    group.DropDownItems[i].Enabled = View.Source?.AbsolutePath == "/" &&
                        (!_serviceMode || entries[i].Command != "delete");
            };
            return group;
        }
        var app = new ToolStripMenuItem("Эфир") { Font = new Font(menu.Font, FontStyle.Bold) };
        app.DropDownItems.Add("О приложении", null, (_, _) => ProjectLinks.ShowAbout(this, _address));
        app.DropDownItems.Add(new ToolStripSeparator());
        var settings = new ToolStripMenuItem("Настройки…", null,
            (_, _) => View.CoreWebView2?.PostWebMessageAsString("settings")) { ShortcutKeyDisplayString = "Ctrl+," };
        app.DropDownItems.Add(settings);
        var permission = app.DropDownItems.Add("Доступ к микрофону…", null, async (_, _) =>
        {
            if (Microphone != null) await Microphone.EditAsync();
        });
        app.DropDownOpening += (_, _) =>
        {
            permission.Enabled = Microphone != null;
            settings.Enabled = View.Source?.AbsolutePath == "/";
        };
        app.DropDownItems.Add(new ToolStripSeparator());
        app.DropDownItems.Add("Выйти из пульта", null, (_, _) => Close());
        menu.Items.Insert(0, app);
        var file = Commands("Файл", ("Создать презентацию…", "new-presentation"), ("Создать плейлист…", "new-plan"),
            ("Создать папку библиотеки…", "new-folder"), ("Импорт музыки…", "import-audio"), ("Импорт мультимедиа…", "import-media"));
        var edit = Commands("Правка", ("Редактировать слайд…", "edit"), ("Дублировать слайд", "duplicate"),
            ("Удалить слайд…", "delete"), ("Найти слайд", "search"));
        var presentation = Commands("Презентация", ("Создать слайд…", "add"), ("Следующий слайд", "next"),
            ("Предыдущий слайд", "previous"), ("Снять слайд", "clear_slide"), ("Снять мультимедиа", "clear_media"),
            ("Снять стих", "dismiss"), ("Снять графику", "clear_prop"), ("Остановить музыку", "stop-audio"),
            ("Снять сообщение", "clear_message"), ("Снять до логотипа", "clear_logo"));
        var screens = new ToolStripMenuItem("Экраны");
        void ScreenCommand(string label, string command, string shortcut)
        {
            var option = new ToolStripMenuItem(label, null, (_, _) => View.CoreWebView2?.PostWebMessageAsString(command))
                { ShortcutKeyDisplayString = shortcut };
            screens.DropDownItems.Add(option);
            screens.DropDownOpening += (_, _) => option.Enabled = View.Source?.AbsolutePath == "/" &&
                (!_serviceMode || command is not ("audience" or "stage-output"));
        }
        ScreenCommand("Включить / выключить зал", "audience", "Ctrl+1");
        ScreenCommand("Включить / выключить сцену", "stage-output", "Ctrl+2");
        ScreenCommand("Сценические макеты…", "stage-layouts", "Ctrl+4");
        screens.DropDownItems.Add(new ToolStripSeparator());
        ScreenCommand("Настроить экраны…", "screens", "Ctrl+Alt+1");
        var hall = CreateScreenMenu("Зал", Audience);
        var stage = CreateScreenMenu("Сцена", Stage);
        screens.DropDownItems.Add(hall);
        screens.DropDownItems.Add(stage);
        var closeOutputs = screens.DropDownItems.Add("Закрыть окна вывода", null, (_, _) =>
        {
            if (_serviceMode) return;
            if (_rehearsal || MessageBox.Show(this, DesktopLanguage.T("Закрыть все выходы и снять сохранённые назначения мониторов?"),
                DesktopLanguage.T("Экраны"), MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes)
                CloseOutputs();
        });
        var view = Commands("Вид", ("Показ", "show"), ("Библия", "bible"), ("Мультимедиа", "media"),
            ("Аудио", "audio"), ("Сцена", "stage"), ("Таймеры", "timers"), ("Сообщения", "messages"),
            ("Оверлеи", "props"), ("Макросы", "macros"), ("Стих по речи", "voice"),
            ("Левая панель · песни и сет-листы", "catalog-songs"), ("Левая панель · классическая", "catalog-classic"),
            ("Правая панель · вкладки слева", "dock-side"), ("Правая панель · вкладки сверху", "dock-classic"));
        view.DropDownItems.Add(new ToolStripSeparator());
        view.DropDownItems.Add("Обновить пульт", null, (_, _) => ReloadPage());
        var window = new ToolStripMenuItem("Окно");
        window.DropDownItems.Add("Помощник Писания", null, (_, _) => OpenAssistant(new Uri(_address, "/scripture/assistant")));
        window.DropDownItems.Add(new ToolStripSeparator());
        window.DropDownItems.Add("Восстановить", null, (_, _) => WindowState = FormWindowState.Normal);
        window.DropDownItems.Add("Свернуть", null, (_, _) => WindowState = FormWindowState.Minimized);
        window.DropDownItems.Add("Развернуть", null, (_, _) => WindowState = FormWindowState.Maximized);
        window.DropDownItems.Add("Просмотр OBS", null, (_, _) => FollowLink(new Uri(_address, "/display/obs")));
        var help = new ToolStripMenuItem("Справка");
        help.DropDownItems.Add("Управление показом", null, (_, _) => MessageBox.Show(this,
            (_rehearsal ? DesktopLanguage.T("Репетиция. Выходы доступны только в окне.\n") :
                DesktopLanguage.T("Назначьте монитор в «Экраны → Настроить экраны» (Ctrl+Alt+1). Дождитесь готовности окна.\n")) +
            DesktopLanguage.T("Выберите слайд и фон. Кнопки «Зрительный зал» и «Сцена» включают показ на сервере.\n") +
            DesktopLanguage.T("Вкладка «Таймеры»: выберите экран и нажмите «Старт».\n") +
            DesktopLanguage.T("/ — поиск слайда, F2 — редактор, Ctrl+K — Библия, B — затемнение, F — удержание, L — снять до логотипа.\n") +
            DesktopLanguage.T("F9 — дальше, F8 — назад. При включённых экранах работают и из других программ.\n") +
            DesktopLanguage.T("Другие клавиши назначьте в «Эфир → Настройки → Общее»."),
            DesktopLanguage.T("Управление показом")));
        help.DropDownItems.Add("Руководство", null, (_, _) => ProjectLinks.OpenGuide());
        help.DropDownItems.Add("Сообщить о проблеме", null, (_, _) => ProjectLinks.Open("issues"));
        help.DropDownItems.Add("Проверить обновления", null, (_, _) => ProjectLinks.Open("releases/latest"));
        menu.Items.AddRange([file, edit, presentation, screens, view, window, help]);
        _audienceMenu = CreateScreenMenu("Зал", Audience);
        _audienceMenu.Alignment = ToolStripItemAlignment.Right;
        menu.Items.Add(_audienceMenu);
        UpdateAudienceMenu();
        menu.Renderer = new OperatorMenuRenderer();
        menu.ForeColor = Color.WhiteSmoke;
        Controls.Add(menu);
        MainMenuStrip = menu;
        var setLanguage = DesktopLanguage.Bind(this, menu);
        var mark = new OperatorHeaderMark();
        Controls.Add(mark);
        int rowHeight = 0;
        void PositionMark() => mark.Place(ClientSize.Width, menu.Height, rowHeight);
        SizeChanged += (_, _) => PositionMark();
        LinkRequested += FollowLink;
        View.CoreWebView2InitializationCompleted += (_, args) =>
        {
            if (!args.IsSuccess) return;
            View.CoreWebView2.NavigationStarting += (_, _) =>
            {
                rowHeight = 0;
                mark.Visible = false;
                ReleaseKeys();
            };
            // Без страницы выполнять команду некому. Возвращаем клавиши остальным программам.
            View.CoreWebView2.ProcessFailed += (_, failure) =>
            {
                if (failure.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited
                    or CoreWebView2ProcessFailedKind.RenderProcessExited) ReleaseKeys();
            };
            View.CoreWebView2.WebMessageReceived += (_, message) =>
            {
                if (!Uri.TryCreate(message.Source, UriKind.Absolute, out var source) ||
                    source.GetLeftPart(UriPartial.Authority) != _address.GetLeftPart(UriPartial.Authority) ||
                    source.AbsolutePath is not ("/" or "/scripture") || !message.WebMessageAsJson.StartsWith('"')) return;
                var command = message.TryGetWebMessageAsString();
                if (command is "ui-language:en" or "ui-language:ru")
                {
                    setLanguage(command == "ui-language:en");
                    UpdateAudienceMenu();
                    return;
                }
                if (command == "header:ready")
                {
                    View.CoreWebView2.PostWebMessageAsString("header:native");
                    return;
                }
                if (command.StartsWith("header:height:") &&
                    int.TryParse(command["header:height:".Length..], out int height) && height is >= 0 and <= 300)
                {
                    rowHeight = height;
                    PositionMark();
                    return;
                }
                if (source.AbsolutePath != "/") return;
                if (command.StartsWith("media-origin:") && source.IsLoopback)
                {
                    _ = MediaOrigins.Handle(View.CoreWebView2, message, command);
                    return;
                }
                if (command is "service-mode:on" or "service-mode:off")
                {
                    _serviceMode = command == "service-mode:on";
                    _audienceMenu.Enabled = hall.Enabled = stage.Enabled = closeOutputs.Enabled = !_serviceMode;
                    return;
                }
                const string showKeys = "show-keys:on:";
                if (command.StartsWith(showKeys)) _showKeys.Hold(command[showKeys.Length..]);
                if (command == "show-keys:pick") _showKeys.Pick();
                if (command == "show-keys:off") _showKeys.Release();
                if (command.StartsWith("show-keys:")) UpdatePower();
                if (command == "stage-monitor") SendStageMonitor();
                if (command.StartsWith("displays:")) HandleDisplays(command["displays:".Length..]);
                const string targetPrefix = "stage-target:";
                if (!_serviceMode && command.StartsWith(targetPrefix)) SelectStageTarget(command[targetPrefix.Length..]);
                const string removed = "stage-removed:";
                if (command.StartsWith(removed) && Guid.TryParseExact(command[removed.Length..], "D", out var id))
                    Forget($"{Stage}?screen={id:D}");
            };
        };
        Shown += (_, _) =>
        {
            OperatorMenuRenderer.DarkTitleBar(Handle);
            StartDisplays();
        };
        SystemEvents.DisplaySettingsChanged += DisplaysChanged;
        FormClosing += (_, e) =>
        {
            if (e.Cancel || e.CloseReason != CloseReason.UserClosing || RestartRequested || !(_serviceMode || Live)) return;
            e.Cancel = MessageBox.Show(this,
                DesktopLanguage.T("Закрыть «Эфир»? Экраны погаснут, распознавание речи остановится."), DesktopLanguage.T("Эфир"),
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes;
        };
        FormClosed += (_, _) =>
        {
            _closing = true;
            SystemEvents.DisplaySettingsChanged -= DisplaysChanged;
            _power.SetActive(false);
            _showKeys.Dispose();
            StopProbes();
            CloseOutputs();
        };
    }

    private async Task ImportFiles(string command)
    {
        var browser = View.CoreWebView2;
        if (browser is null || View.Source?.AbsolutePath != "/") return;
        bool audio = command == "import-audio";
        using var dialog = new OpenFileDialog
        {
            Multiselect = true,
            Title = audio ? DesktopLanguage.T("Импорт музыки") : DesktopLanguage.T("Импорт мультимедиа"),
            Filter = audio ? DesktopLanguage.T("Аудиофайлы|*.mp3;*.wav;*.m4a;*.flac;*.ogg;*.opus") : DesktopLanguage.T("Изображения и видео|*.png;*.jpg;*.jpeg;*.webp;*.mp4;*.webm"),
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            browser.PostWebMessageAsString(command);
            var root = await browser.CallDevToolsProtocolMethodAsync("DOM.getDocument", "{}");
            using var document = JsonDocument.Parse(root);
            var selector = audio ? "#import-audio-files" : "#import-visual-files";
            var query = JsonSerializer.Serialize(new { nodeId = document.RootElement.GetProperty("root").GetProperty("nodeId").GetInt32(), selector });
            using var input = JsonDocument.Parse(await browser.CallDevToolsProtocolMethodAsync("DOM.querySelector", query));
            var nodeId = input.RootElement.GetProperty("nodeId").GetInt32();
            if (nodeId == 0) throw new InvalidOperationException(DesktopLanguage.T("Откройте пульт презентации."));
            await browser.CallDevToolsProtocolMethodAsync("DOM.setFileInputFiles",
                JsonSerializer.Serialize(new { nodeId, files = dialog.FileNames }));
        }
        catch (Exception error) when (!IsDisposed)
        {
            MessageBox.Show(this, error.Message, DesktopLanguage.T("Импорт файлов"));
        }
    }

    private void OpenAssistant(Uri uri, WindowPlacement? placement = null)
    {
        if (_assistant is { IsDisposed: false } existing)
        {
            if (existing.WindowState == FormWindowState.Minimized) existing.WindowState = FormWindowState.Normal;
            existing.Activate();
            return;
        }

        _assistant = CreateAssistant(uri, this);
        placement?.Apply(_assistant);
        _assistant.Show(this);
    }

    internal static ConsoleWindow CreateAssistant(Uri address, ConsoleWindow? mainWindow = null) => new(address, DesktopLanguage.T("Эфир — помощник Писания"))
    {
        MainWindow = mainWindow,
        ClientSize = new Size(410, 535),
        MinimumSize = new Size(340, 400),
        StartPosition = FormStartPosition.CenterScreen,
        TopMost = true,
    };

}
