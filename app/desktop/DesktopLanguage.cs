using System.Globalization;

namespace Efir.Desktop;

// The desk owns the language choice. Only translate known UI strings, never command IDs.
internal static class DesktopLanguage
{
    internal static bool English { get; private set; }
    // The same list as in frontend/src/i18n.ts.
    private static readonly string[] RussianFirst = ["ru", "be", "kk", "ky", "tg", "uz"];
    private static string Saved => Path.Combine(DeskFolder.Root, "language");

    /// <summary>Until the page reports its choice, use the last one or the language of Windows.</summary>
    internal static void Start()
    {
        var code = "";
        try { if (File.Exists(Saved)) code = File.ReadAllText(Saved).Trim(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (code is not ("en" or "ru")) code = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        English = !RussianFirst.Contains(code);
    }

    private static void Remember(bool english)
    {
        try
        {
            Directory.CreateDirectory(DeskFolder.Root);
            File.WriteAllText(Saved, english ? "en" : "ru");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private static readonly Dictionary<string, string> Labels = new()
    {
        [" · занят залом"] = " · audience output",
        [" · занят сценой"] = " · stage output",
        [".\nИзменить его можно в меню «Эфир → Доступ к микрофону»."] = ".\nTo change this, go to Efir → Microphone access.",
        ["/ — поиск слайда, F2 — редактор, Ctrl+K — Библия, B — затемнение, F — удержание, L — снять до логотипа.\n"] = "/ finds a slide, F2 opens the editor, Ctrl+K opens the Bible. B blacks out the screen, F freezes it, L clears to logo.\n",
        ["F9 — дальше, F8 — назад. При включённых экранах работают и из других программ.\n"] = "F9 goes forward and F8 goes back, even in other apps while outputs are active.\n",
        ["Библиотека повреждена, исправных копий нет."] = "The library is damaged and there is no good copy.",
        ["Библиотека создана более новой версией «Эфира». Установите последнюю версию."] = "The library was made by a newer version of Efir. Install the latest version.",
        ["Библиотека уже открыта другим окном «Эфира». Закройте его и повторите."] = "Another Efir window is using this library. Close it and try again.",
        ["Готовим библиотеку и переводы Библии. При первом запуске это может занять до минуты."] = "Preparing the library and Bible translations. The first start can take up to a minute.",
        ["Журнал: "] = "Log: ",
        ["Не удалось запустить «Эфир»."] = "Efir could not start.",
        ["Проверить обновления…"] = "Check for updates…",
        ["Сообщать о новых версиях"] = "Tell me about new versions",
        ["Обновление «Эфира»"] = "Efir update",
        ["Что нового"] = "What is new",
        ["Не показывать до следующей версии"] = "Do not show again until the next version",
        ["Проверяем обновления…"] = "Checking for updates…",
        ["Отмена"] = "Cancel",
        ["У вас последняя версия"] = "You have the latest version",
        ["Не удалось проверить обновления"] = "Could not check for updates",
        ["Проверьте подключение к интернету."] = "Check the internet connection.",
        ["Повторить"] = "Try again",
        ["Обновить"] = "Update",
        ["Позже"] = "Later",
        ["Открыть страницу"] = "Open the page",
        ["Загружаем обновление"] = "Downloading the update",
        ["Не удалось загрузить обновление"] = "Could not download the update",
        ["Связь прервалась или на диске нет места. Загрузка продолжится с того же места."] = "The connection broke or the disk is full. The download continues from where it stopped.",
        ["Файл загрузился с ошибкой. Попробуйте ещё раз."] = "The downloaded file is damaged. Try again.",
        ["«Эфир» закроется примерно на минуту и откроется снова. Экраны погаснут. Сохраните открытую правку и не устанавливайте во время служения."] = "Efir closes for about a minute and opens again. The screens go dark. Save open edits first, and do not install during a service.",
        ["Установить сейчас"] = "Install now",
        ["Не удалось запустить установку."] = "Could not start the installation.",
        ["Руководство"] = "User guide",
        ["Сообщить о проблеме"] = "Report a problem",
        ["Свободная программа под лицензией GNU GPL версии 3. Поставляется без гарантий."] = "Free software under the GNU GPL version 3. It comes with no warranty.",
        ["Версия"] = "Version",
        ["Аудио"] = "Audio",
        ["Аудиофайлы|*.mp3;*.wav;*.m4a;*.flac;*.ogg;*.opus"] = "Audio files|*.mp3;*.wav;*.m4a;*.flac;*.ogg;*.opus",
        ["Библия"] = "Bible",
        ["Вид"] = "View",
        ["Вкладка «Таймеры»: выберите экран и нажмите «Старт».\n"] = "In Timers, choose a screen and click Start.\n",
        ["Включить / выключить зал"] = "Toggle audience output",
        ["Включить / выключить сцену"] = "Toggle stage output",
        ["Восстановить"] = "Restore",
        ["Выберите доступный файл в Проводнике."] = "Select an available file in File Explorer.",
        ["Выберите исходный файл за пределами рабочей копии."] = "Choose a source file outside the working copy.",
        ["Выберите слайд и фон. Кнопки «Зрительный зал» и «Сцена» включают показ на сервере.\n"] = "Choose a slide and a background. Audience screen and Stage monitor start the server outputs.\n",
        ["Выбрать монитор"] = "Select monitor",
        ["Выйти из пульта"] = "Exit desk",
        ["Для запуска «Эфира» установите Microsoft Edge WebView2 Runtime."] = "Install Microsoft Edge WebView2 Runtime to run Efir.",
        ["Доступ к микрофону"] = "Microphone access",
        ["Доступ к микрофону…"] = "Microphone access…",
        ["Другие клавиши назначьте в «Эфир → Настройки → Общее»."] = "Change keyboard shortcuts in Efir → Settings → General.",
        ["Дублировать слайд"] = "Duplicate slide",
        ["Закрыть"] = "Close",
        ["Закрыть все выходы и снять сохранённые назначения мониторов?"] = "Close all output windows and clear saved monitor assignments?",
        ["Закрыть окна вывода"] = "Close output windows",
        ["Закрыть «Эфир»? Экраны погаснут, распознавание речи остановится."] = "Close Efir? The screens go dark and speech recognition stops.",
        ["Не хватает файлов «Эфира». Распакуйте архив целиком или запустите установщик ещё раз."] = "Some files of Efir are missing. Unpack the whole ZIP or run the setup program again.",
        ["Зал"] = "Audience",
        ["Зал · выбрать монитор"] = "Audience · Select monitor",
        ["Звук обрабатывается на этом компьютере. Выбор сохранится для "] = "Audio is processed locally. Your choice will be saved for ",
        ["Изображения и видео|*.png;*.jpg;*.jpeg;*.webp;*.mp4;*.webm"] = "Images and videos|*.png;*.jpg;*.jpeg;*.webp;*.mp4;*.webm",
        ["Импорт музыки"] = "Import music",
        ["Импорт музыки…"] = "Import music…",
        ["Импорт мультимедиа"] = "Import media",
        ["Импорт мультимедиа…"] = "Import media…",
        ["Импорт файлов"] = "Import files",
        ["Левая панель · классическая"] = "Left panel · Classic",
        ["Левая панель · песни и сет-листы"] = "Left panel · Songs and setlists",
        ["Макросы"] = "Macros",
        ["Монитор занят другим выходом или отключён."] = "Monitor disconnected or in use by another output.",
        ["Монитор отключён. Выберите доступный экран."] = "Monitor disconnected. Choose an available screen.",
        ["Мультимедиа"] = "Media",
        ["Назначения работают только до закрытия пульта. Не удалось сохранить файл настроек."] = "Could not save settings. Monitor assignments will be lost when the desk closes.",
        ["Назначьте монитор в «Экраны → Настроить экраны» (Ctrl+Alt+1). Дождитесь готовности окна.\n"] = "Assign a monitor in Screens → Configure screens (Ctrl+Alt+1) and wait for the window to be ready.\n",
        ["Найти слайд"] = "Find slide",
        ["Настроить экраны…"] = "Configure screens…",
        ["Настройки изменились. Обновите список мониторов."] = "Settings changed. Refresh the monitor list.",
        ["Настройки…"] = "Settings…",
        ["Не удалось получить доступ к исходному файлу. Проверьте диск и права доступа."] = "Cannot open the source file. Check the drive and file permissions.",
        ["Не удалось прочитать назначения мониторов. Проверьте настройки."] = "Could not read the monitor assignments. Check settings.",
        ["Не удалось сохранить доступ к микрофону. Проверьте профиль WebView2."] = "Could not save microphone permissions. Check the WebView2 profile.",
        ["О приложении"] = "About Efir",
        ["Обновить пульт"] = "Reload desk",
        ["Оверлеи"] = "Overlays",
        ["Окно"] = "Window",
        ["Окно «Эфира» несколько раз закрылось из-за сбоя. Запустите «Эфир» заново."] = "Efir closed unexpectedly several times. Restart Efir.",
        ["Основной монитор"] = "Primary monitor",
        ["Остановить музыку"] = "Stop music",
        ["Отключить монитор"] = "Disconnect monitor",
        ["Откройте пульт презентации."] = "Open the presentation desk.",
        ["Показ"] = "Show",
        ["Помощник Писания"] = "Scripture assistant",
        ["Правая панель · вкладки сверху"] = "Right panel · Tabs on top",
        ["Правая панель · вкладки слева"] = "Right panel · Tabs on the left",
        ["Правка"] = "Edit",
        ["Предыдущий слайд"] = "Previous slide",
        ["Презентация"] = "Presentation",
        ["Просмотр OBS"] = "OBS preview",
        ["Просмотр в окне"] = "Window preview",
        ["Развернуть"] = "Maximize",
        ["Разрешить «Эфиру» использовать микрофон для распознавания песен и Писания?\n\n"] = "Allow Efir to use the microphone for song and Scripture recognition?\n\n",
        ["Редактировать слайд…"] = "Edit slide…",
        ["Репетиция · только в окне"] = "Rehearsal · Window only",
        ["Репетиция. Выходы доступны только в окне.\n"] = "Rehearsal mode. Outputs are available in windows only.\n",
        ["Свернуть"] = "Minimize",
        ["Следующий слайд"] = "Next slide",
        ["Снять графику"] = "Clear graphics",
        ["Снять до логотипа"] = "Clear to logo",
        ["Снять мультимедиа"] = "Clear media",
        ["Снять слайд"] = "Clear slide",
        ["Снять сообщение"] = "Clear message",
        ["Снять стих"] = "Clear verse",
        ["Создать папку библиотеки…"] = "New library folder…",
        ["Создать плейлист…"] = "New playlist…",
        ["Создать презентацию…"] = "New presentation…",
        ["Создать слайд…"] = "New slide…",
        ["Сообщения"] = "Messages",
        ["Справка"] = "Help",
        ["Стих по речи"] = "Spoken verses",
        ["Страница несколько раз перестала отвечать. Автовосстановление остановлено. Откройте окно заново."] = "The page stopped responding several times. Automatic recovery has stopped. Reopen the window.",
        ["Сцена"] = "Stage",
        ["Сценические макеты…"] = "Stage layouts…",
        ["Таймеры"] = "Timers",
        ["Удалить слайд…"] = "Delete slide…",
        ["Укажите адрес локального пульта, например http://127.0.0.1:8772/."] = "Enter the local desk address, for example http://127.0.0.1:8772/.",
        ["Управление показом"] = "Show controls",
        ["Файл"] = "File",
        ["Экраны"] = "Screens",
        ["Это основной монитор Windows. Показ может перекрыть пульт. Назначить его только до закрытия пульта?"] = "This is the primary Windows monitor. The output may cover the desk. Use it only for this session?",
        ["Эфир"] = "Efir",
        ["Эфир · Пульт служения\n"] = "Efir · Worship desk\n",
        ["Эфир — помощник Писания"] = "Efir — Scripture assistant",
        ["Эфир — просмотр слоя"] = "Efir — Layer preview",
        ["Эфир — пульт оператора"] = "Efir — Operator desk",
        ["Эфир — репетиция"] = "Efir — Rehearsal",
        [" · основной"] = " · primary",
        ["Монитор"] = "Monitor",
    };

    internal static string T(string label) => English ? Labels.GetValueOrDefault(label, label) : label;

    // Capture the original menu once. Monitor entries are built when a submenu opens.
    internal static Action<bool> Bind(Form owner, OperatorTitleMenu menu)
    {
        var title = owner.Text;
        var entries = new List<(ToolStripItem Item, string Label)>();
        void Capture(ToolStripItemCollection items)
        {
            foreach (ToolStripItem item in items)
            {
                if (item is ToolStripButton && item.AccessibleName is string hint) entries.Add((item, hint));
                if (item is not ToolStripMenuItem command) continue;
                entries.Add((command, command.Text ?? ""));
                if (command.HasDropDownItems) Capture(command.DropDownItems);
            }
        }
        Capture(menu.Items);
        void Apply()
        {
            owner.Text = T(title);
            foreach (var (item, label) in entries)
            {
                if (item.IsDisposed) continue;
                if (item is ToolStripButton) item.AccessibleName = item.ToolTipText = T(label);
                else item.Text = T(label);
            }
            menu.RefreshCaption();
        }
        if (English) Apply();
        return english =>
        {
            if (English != english) Remember(english);
            English = english;
            Apply();
        };
    }
}
