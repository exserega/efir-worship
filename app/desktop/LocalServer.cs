using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

namespace Efir.Desktop;

/// <summary>The reason is ready to show to the operator.</summary>
internal sealed class ServerFailure(string message) : Exception(message);

/// <summary>Runs the server shipped with the installed application. A source checkout starts it separately.</summary>
internal sealed class LocalServer : IDisposable
{
    internal const int FirstPort = 8772;
    private const int PortCount = 10;
    private const int Repairable = 4, Lost = 5;
    private static readonly TimeSpan StartLimit = TimeSpan.FromMinutes(3);
    private static readonly UTF8Encoding Text = new(encoderShouldEmitUTF8Identifier: false);

    private readonly string _root, _python, _app;
    // Chosen on first use, when a desk that was closing has already released the usual port.
    private readonly Lazy<Uri> _address = new(() => new Uri($"http://127.0.0.1:{FreePort()}/"));
    private readonly Queue<string> _recent = new();
    private Process? _process;
    private ProcessJob? _job;
    private StreamWriter? _log;
    private bool _disposed, _tied, _answered;

    internal Uri Address => _address.Value;
    internal bool UsesOtherPort => Address.Port != FirstPort;
    internal event Action<string>? Progress;
    private static string Logs => Path.Combine(DeskFolder.Root, "logs");
    private static string LogFile => Path.Combine(Logs, "server.log");

    private LocalServer(string root, string python, string app)
    {
        _root = root;
        _python = python;
        _app = app;
        // A portable copy carries its library in the data folder next to the program.
        var portable = Path.Combine(root, "data");
        if (Directory.Exists(portable)) DeskFolder.Use(portable);
    }

    /// <summary>Looks for the packaged server next to the program.</summary>
    internal static LocalServer? Find()
    {
        var root = Path.TrimEndingDirectorySeparator(AppContext.BaseDirectory);
        var python = Path.Combine(root, "server", "python", "python.exe");
        var app = Path.Combine(root, "server", "app");
        return File.Exists(python) && File.Exists(Path.Combine(app, "backend", "supervisor.py"))
            ? new LocalServer(root, python, app) : null;
    }

    private static int FreePort()
    {
        // OBS and the browser profile remember the address, so prefer the same port every time.
        for (var port = FirstPort; port < FirstPort + PortCount; port++)
        {
            var probe = new TcpListener(IPAddress.Loopback, port) { ExclusiveAddressUse = true };
            try { probe.Start(); return port; }
            catch (SocketException) { }
            finally { probe.Stop(); }
        }
        using var any = new TcpListener(IPAddress.Loopback, 0);
        any.Start();
        return ((IPEndPoint)any.LocalEndpoint).Port;
    }

    /// <summary>Returns when the desk can be opened. Offers the newest good copy if the library is damaged.</summary>
    internal async Task StartAsync(IWin32Window owner)
    {
        for (var restored = false; ; restored = true)
        {
            try { Launch(); }
            catch (Exception e) when (e is Win32Exception or IOException or UnauthorizedAccessException)
            {
                throw new ServerFailure(DesktopLanguage.T("Не удалось запустить «Эфир».") + "\n\n" + e.Message);
            }
            if (await AnswersAsync()) return;
            var last = string.Join(Environment.NewLine, Recent());
            Stop();
            if (_disposed) return;
            if (restored || !await RestoreAsync(owner)) throw new ServerFailure(Reason(last));
        }
    }

    private static string Reason(string last)
    {
        var text = DesktopLanguage.T("Не удалось запустить «Эфир».");
        if (last.Contains("более новой версией")) text += "\n\n" + DesktopLanguage.T("Библиотека создана более новой версией «Эфира». Установите последнюю версию.");
        else if (last.Contains("База уже открыта")) text += "\n\n" + DesktopLanguage.T("Библиотека уже открыта другим окном «Эфира». Закройте его и повторите.");
        return text + "\n\n" + DesktopLanguage.T("Журнал: ") + LogFile;
    }

    private ProcessStartInfo Command(params string[] arguments)
    {
        var start = new ProcessStartInfo(_python, arguments)
        {
            WorkingDirectory = _app, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Text, StandardErrorEncoding = Text,
        };
        var env = start.Environment;
        // Another copy of the desk or a Python setup on this PC must not redirect this one.
        foreach (var name in env.Keys.Where(Inherited).ToArray()) env.Remove(name);
        env["PYTHONUTF8"] = "1";
        env["PYTHONDONTWRITEBYTECODE"] = "1";
        env["UVICORN_ACCESS_LOG"] = "false";
        env["EFIR_DB_PATH"] = Path.Combine(DeskFolder.Root, "library", "efir.sqlite3");
        env["EFIR_SPEECH_DIR"] = Path.Combine(_root, "speech");
        env["EFIR_LANGUAGE"] = DesktopLanguage.English ? "en" : "ru";
        return start;
    }

    private static bool Inherited(string name) =>
        name.StartsWith("PYTHON", StringComparison.OrdinalIgnoreCase) ||
        (name.StartsWith("EFIR_", StringComparison.OrdinalIgnoreCase) && !name.StartsWith("EFIR_CAMERA_", StringComparison.OrdinalIgnoreCase));

    private void Launch()
    {
        Directory.CreateDirectory(Logs);
        if (File.Exists(LogFile)) File.Move(LogFile, Path.Combine(Logs, "server.previous.log"), overwrite: true);
        var log = new StreamWriter(new FileStream(LogFile, FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete), Text) { AutoFlush = true };
        _log = log;
        void Write(string? line)
        {
            if (line == null) return;
            lock (_recent)
            {
                _recent.Enqueue(line);
                while (_recent.Count > 12) _recent.Dequeue();
                try { log.WriteLine(line); }
                catch (Exception e) when (e is IOException or ObjectDisposedException) { }
            }
        }

        var process = new Process { StartInfo = Command("-m", "backend.supervisor", "--port", Address.Port.ToString()) };
        process.OutputDataReceived += (_, e) => Write(e.Data);
        process.ErrorDataReceived += (_, e) => Write(e.Data);
        process.Start();
        _process = process;
        _tied = false;
        _job = new ProcessJob(process);
        _tied = true;
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
    }

    private string[] Recent()
    {
        lock (_recent) return [.. _recent];
    }

    private async Task<bool> AnswersAsync()
    {
        using var http = new HttpClient(new SocketsHttpHandler { UseProxy = false }) { BaseAddress = Address, Timeout = TimeSpan.FromSeconds(3) };
        var clock = Stopwatch.StartNew();
        var patient = false;
        while (!_disposed && _process is { HasExited: false } && clock.Elapsed < StartLimit)
        {
            try
            {
                using var reply = await http.GetAsync("api/state");
                if (reply.IsSuccessStatusCode) return _answered = true;
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { }
            if (!patient && clock.Elapsed > TimeSpan.FromSeconds(3))
            {
                patient = true;
                Progress?.Invoke(DesktopLanguage.T("Готовим библиотеку и переводы Библии. При первом запуске это может занять до минуты."));
            }
            await Task.Delay(150);
        }
        return false;
    }

    private async Task<(int Code, string Output)> RepairAsync(string action)
    {
        using var process = Process.Start(Command("-m", "backend.database_repair", action))!;
        var output = process.StandardOutput.ReadToEndAsync();
        var errors = process.StandardError.ReadToEndAsync();
        await process.WaitForExitAsync();
        await errors;
        return (process.ExitCode, await output);
    }

    private async Task<bool> RestoreAsync(IWin32Window owner)
    {
        var (code, output) = await RepairAsync("check");
        if (code == Lost) throw new ServerFailure(DesktopLanguage.T("Библиотека повреждена, исправных копий нет.") + "\n\n" + DesktopLanguage.T("Журнал: ") + LogFile);
        if (code != Repairable) return false;
        string date;
        try
        {
            using var found = JsonDocument.Parse(output);
            date = DateTime.ParseExact(found.RootElement.GetProperty("backup").GetString() ?? "", "dd.MM.yyyy HH:mm",
                CultureInfo.InvariantCulture).ToString("g");
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or FormatException) { return false; }
        var question = DesktopLanguage.English
            ? $"The library is damaged. Restore the copy made on {date}? The damaged file will be kept next to it."
            : $"Библиотека повреждена. Восстановить копию от {date}? Повреждённый файл сохранится рядом.";
        if (MessageBox.Show(owner, question, DesktopLanguage.T("Эфир"), MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2) != DialogResult.Yes) return false;
        return (await RepairAsync("restore")).Code == 0;
    }

    private void Stop()
    {
        _job?.Dispose();
        _job = null;
        if (_process is { } process)
        {
            // Without a job the tree would outlive the desk and keep the port and the library.
            if (!_tied && !process.HasExited) process.Kill(entireProcessTree: true);
            process.WaitForExit(5000);
            process.Dispose();
            _process = null;
        }
        lock (_recent)
        {
            _log?.Dispose();
            _log = null;
            _recent.Clear();
        }
    }

    private void Settle()
    {
        if (!_answered || _process is not { HasExited: false }) return;
        try
        {
            using var http = new HttpClient(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false });
            using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(Address, "api/data/settle"));
            request.Headers.Add("Origin", Address.GetLeftPart(UriPartial.Authority));
            // Ограничиваем само ожидание, даже если запрос не реагирует на отмену.
            using var reply = http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead)
                .WaitAsync(TimeSpan.FromSeconds(2)).GetAwaiter().GetResult();
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or TimeoutException) { }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        try { Settle(); }
        finally { Stop(); }
    }
}
