using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace Efir.Desktop;

// Клавиши «Дальше» и «Назад» ведут показ из любой программы. Заняты, только пока об этом просит страница пульта.
internal sealed class ShowKeys : NativeWindow, IDisposable
{
    private const int HotkeyMessage = 0x0312;
    private const uint NoRepeat = 0x4000;

    // Имена как у KeyboardEvent.key в showKeyChoice.ts. Клавиш для печати и правки текста здесь быть не должно:
    // занятая клавиша перестаёт действовать во всех программах.
    private static readonly Dictionary<string, Keys> Allowed = new[]
    {
        Keys.F1, Keys.F3, Keys.F4, Keys.F5, Keys.F6, Keys.F7, Keys.F8, Keys.F9, Keys.F10, Keys.F11, Keys.F13, Keys.F14,
        Keys.F15, Keys.F16, Keys.F17, Keys.F18, Keys.F19, Keys.F20, Keys.F21, Keys.F22, Keys.F23, Keys.F24,
    }.ToDictionary(key => key.ToString());

    private readonly Func<CoreWebView2?> _page;
    private (string Name, Keys Key)[] _keys = [];
    private bool _picking;
    internal bool Holding { get; private set; }
    private readonly HashSet<int> _taken = [];
    // Другая программа может освободить клавишу во время службы.
    private readonly System.Windows.Forms.Timer _retry = new() { Interval = 3000 };
    // Назначенную клавишу сообщаем после отпускания, иначе её удержание сразу сменит слайд.
    private readonly System.Windows.Forms.Timer _lifted = new() { Interval = 30 };
    private int _picked = -1;

    [DllImport("user32.dll")]
    private static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);

    [DllImport("user32.dll")]
    private static extern bool UnregisterHotKey(IntPtr window, int id);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int key);

    static ShowKeys()
    {
        Allowed["ScrollLock"] = Keys.Scroll;
        Allowed["Pause"] = Keys.Pause;
        Allowed["MediaTrackNext"] = Keys.MediaNextTrack;
        Allowed["MediaTrackPrevious"] = Keys.MediaPreviousTrack;
        Allowed["MediaPlayPause"] = Keys.MediaPlayPause;
        Allowed["MediaStop"] = Keys.MediaStop;
        Allowed["AudioVolumeMute"] = Keys.VolumeMute;
        Allowed["AudioVolumeDown"] = Keys.VolumeDown;
        Allowed["AudioVolumeUp"] = Keys.VolumeUp;
        Allowed["BrowserBack"] = Keys.BrowserBack;
        Allowed["BrowserForward"] = Keys.BrowserForward;
        Allowed["BrowserRefresh"] = Keys.BrowserRefresh;
        Allowed["BrowserStop"] = Keys.BrowserStop;
        Allowed["BrowserSearch"] = Keys.BrowserSearch;
        Allowed["BrowserFavorites"] = Keys.BrowserFavorites;
        Allowed["BrowserHome"] = Keys.BrowserHome;
        Allowed["LaunchMail"] = Keys.LaunchMail;
        Allowed["LaunchMediaPlayer"] = Keys.SelectMedia;
        Allowed["LaunchApplication1"] = Keys.LaunchApplication1;
        Allowed["LaunchApplication2"] = Keys.LaunchApplication2;
    }

    internal ShowKeys(Func<CoreWebView2?> page)
    {
        _page = page;
        // Отдельное окно сообщений не зависит от пересоздания окна пульта.
        CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
        _retry.Tick += (_, _) =>
        {
            if (Take()) Report();
        };
        _lifted.Tick += (_, _) =>
        {
            if (GetAsyncKeyState((int)_keys[_picked].Key) < 0) return;
            _lifted.Stop();
            Send(new { type = "show-keys-pick", key = _keys[_picked].Name });
        };
    }

    // «Дальше» и «Назад» через запятую. Ответ получает и страница, которую открыли заново.
    internal void Hold(string names)
    {
        var pair = names.Split(',');
        if (pair.Length != 2 || pair[0] == pair[1] || !pair.All(Allowed.ContainsKey)) return;
        Release();
        Holding = true;
        _keys = [.. pair.Select(name => (name, Allowed[name]))];
        Take();
        Report();
    }

    // Назначение клавиши: занимаем все разрешённые и ждём, какую нажмут. Сама клавиша при этом ничего не запустит.
    internal void Pick()
    {
        Release();
        _picking = true;
        _keys = [.. Allowed.Select(key => (key.Key, key.Value))];
        Take();
    }

    internal void Release()
    {
        _retry.Stop();
        _lifted.Stop();
        foreach (var id in _taken) UnregisterHotKey(Handle, id);
        _taken.Clear();
        Holding = false;
        _picking = false;
        _picked = -1;
    }

    private bool Take()
    {
        var before = _taken.Count;
        for (var id = 0; id < _keys.Length; id++)
            if (!_taken.Contains(id) && RegisterHotKey(Handle, id, NoRepeat, (uint)_keys[id].Key)) _taken.Add(id);
        _retry.Enabled = !_picking && _taken.Count < _keys.Length;
        return _taken.Count != before;
    }

    private void Report() => Send(new
    {
        type = "show-keys", busy = _keys.Where((_, id) => !_taken.Contains(id)).Select(key => key.Name),
    });

    private void Send(object message) => _page()?.PostWebMessageAsJson(JsonSerializer.Serialize(message));

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == HotkeyMessage)
        {
            var id = (int)m.WParam;
            // Нажатие могло встать в очередь до смены клавиш, поэтому сверяем и саму клавишу.
            if (!_taken.Contains(id) || (uint)m.LParam >> 16 != (uint)_keys[id].Key) return;
            if (!_picking) _page()?.PostWebMessageAsString(id == 0 ? "show-key:next" : "show-key:previous");
            else if (_picked < 0)
            {
                _picked = id;
                _lifted.Start();
            }
            return;
        }
        base.WndProc(ref m);
    }

    public void Dispose()
    {
        Release();
        _retry.Dispose();
        _lifted.Dispose();
        DestroyHandle();
    }
}
