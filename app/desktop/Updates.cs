using System.ComponentModel;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;

namespace Efir.Desktop;

/// <summary>A published version that is newer than this one. Setup is its file on GitHub.</summary>
internal sealed record Release(Version Number, string Tag, Uri Setup, long Size, string Sha256)
{
    internal string Name => Number.ToString();
}

/// <summary>Asks GitHub for the latest release, downloads its setup program and starts it after the desk has closed.</summary>
internal static class Updates
{
    private const string Latest = "https://api.github.com/repos/exserega/efir-worship/releases/latest";
    private const string Files = "https://github.com/exserega/efir-worship/releases/download/";
    private const string SetupName = "Efir-Worship-Setup.exe";
    private const int Attempts = 6;
    private static readonly TimeSpan Silence = TimeSpan.FromSeconds(30);

    private sealed record Choice(string Skip = "", bool Auto = true);

    private static string? _pending;
    private static string Folder => Path.Combine(DeskFolder.Root, "updates");
    private static string ChoiceFile => Path.Combine(DeskFolder.Root, "updates.json");

    /// <summary>Only the setup program knows how to replace an installed copy. Others are updated by hand.</summary>
    internal static bool CanInstall => File.Exists(Path.Combine(AppContext.BaseDirectory, "unins000.exe"));

    private static Version Current => Version.TryParse(ProjectLinks.Version, out var version) ? version : new Version(0, 0);

    // The check of the finished package plays GitHub on this computer. Nothing else may replace the address.
    private static Uri? Rehearsal => Uri.TryCreate(Environment.GetEnvironmentVariable("EFIR_UPDATE_REHEARSAL"), UriKind.Absolute, out var uri) &&
        uri is { Scheme: "http", Host: "127.0.0.1" } ? uri : null;

    private static Choice Read()
    {
        try { return JsonSerializer.Deserialize<Choice>(File.ReadAllText(ChoiceFile)) ?? new(); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { return new(); }
    }

    private static void Write(Choice choice)
    {
        try
        {
            Directory.CreateDirectory(DeskFolder.Root);
            File.WriteAllText(ChoiceFile, JsonSerializer.Serialize(choice));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    internal static bool Automatic
    {
        get => Read().Auto;
        set => Write(Read() with { Auto = value });
    }

    internal static bool SkipsLatest => Read().Skip.Length > 0;

    internal static bool Skipped(Release release) => Read().Skip == release.Name;

    internal static void Skip(Release release, bool skip)
    {
        if (skip != Skipped(release)) Write(Read() with { Skip = skip ? release.Name : "" });
    }

    private static HttpClient Connect()
    {
        // The limit covers the wait for an answer. Reading a large file has its own limit for silence.
        var http = new HttpClient { Timeout = Silence };
        http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("Efir-Worship", ProjectLinks.Version));
        return http;
    }

    /// <summary>Returns null if this version is the latest one.</summary>
    internal static async Task<Release?> FindAsync(CancellationToken stop)
    {
        using var http = Connect();
        using var answer = JsonDocument.Parse(await http.GetStringAsync(Rehearsal ?? new Uri(Latest), stop));
        var tag = answer.RootElement.GetProperty("tag_name").GetString() ?? "";
        if (!Version.TryParse(tag.TrimStart('v'), out var number)) throw new FormatException(tag);
        if (number <= Current) return null;
        foreach (var file in answer.RootElement.GetProperty("assets").EnumerateArray())
        {
            if (file.GetProperty("name").GetString() != SetupName) continue;
            var address = new Uri(file.GetProperty("browser_download_url").GetString() ?? "");
            var digest = file.GetProperty("digest").GetString() ?? "";
            var trusted = address.AbsoluteUri.StartsWith(Files, StringComparison.Ordinal) ||
                (Rehearsal is { } local && address.Authority == local.Authority);
            if (!trusted || !digest.StartsWith("sha256:", StringComparison.Ordinal)) break;
            return new Release(number, tag, address, file.GetProperty("size").GetInt64(), digest["sha256:".Length..]);
        }
        throw new FormatException($"{tag}: {SetupName}");
    }

    /// <summary>Continues a broken download. The file gets its final name only after its checksum matches.</summary>
    internal static async Task<string> DownloadAsync(Release release, IProgress<long> progress, CancellationToken stop)
    {
        Directory.CreateDirectory(Folder);
        var ready = Path.Combine(Folder, $"Efir-Worship-Setup-{release.Name}.exe");
        var part = ready + ".part";
        foreach (var old in Directory.EnumerateFiles(Folder).Where(file => file != ready && file != part)) Delete(old);
        if (File.Exists(ready))
        {
            if (await MatchesAsync(ready, release, stop)) return ready;
            Delete(ready);
        }
        using var http = Connect();
        for (var failures = 0; ;)
        {
            var before = Length(part);
            try
            {
                await ContinueAsync(http, release, part, progress, stop);
                break;
            }
            catch (Exception e) when (!stop.IsCancellationRequested && Dropped(e))
            {
                failures = Length(part) > before ? 1 : failures + 1;
                if (failures >= Attempts) throw;
                await Task.Delay(TimeSpan.FromSeconds(2 * failures), stop);
            }
        }
        if (!await MatchesAsync(part, release, stop))
        {
            Delete(part);
            throw new InvalidDataException(DesktopLanguage.T("Файл загрузился с ошибкой. Попробуйте ещё раз."));
        }
        File.Move(part, ready, overwrite: true);
        return ready;
    }

    private static bool Dropped(Exception error) => error is HttpIOException or OperationCanceledException or
        HttpRequestException { StatusCode: null or >= HttpStatusCode.InternalServerError or HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests } ||
        error is IOException { InnerException: System.Net.Sockets.SocketException };

    private static async Task ContinueAsync(HttpClient http, Release release, string part, IProgress<long> progress, CancellationToken stop)
    {
        var done = Length(part);
        if (done > release.Size) { Delete(part); done = 0; }
        if (done == release.Size) return;
        using var request = new HttpRequestMessage(HttpMethod.Get, release.Setup);
        if (done > 0) request.Headers.Range = new RangeHeaderValue(done, null);
        using var answer = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, stop);
        answer.EnsureSuccessStatusCode();
        if (answer.StatusCode != HttpStatusCode.PartialContent) done = 0;
        await using var source = await answer.Content.ReadAsStreamAsync(stop);
        await using var target = new FileStream(part, done > 0 ? FileMode.Append : FileMode.Create, FileAccess.Write);
        var buffer = new byte[1 << 17];
        using var silence = CancellationTokenSource.CreateLinkedTokenSource(stop);
        while (true)
        {
            silence.CancelAfter(Silence);
            var count = await source.ReadAsync(buffer, silence.Token);
            if (count == 0) break;
            if (done + count > release.Size) throw new InvalidDataException(DesktopLanguage.T("Файл загрузился с ошибкой. Попробуйте ещё раз."));
            await target.WriteAsync(buffer.AsMemory(0, count), stop);
            progress.Report(done += count);
        }
        if (done < release.Size) throw new HttpIOException(HttpRequestError.ResponseEnded);
    }

    private static async Task<bool> MatchesAsync(string file, Release release, CancellationToken stop)
    {
        await using var source = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20, useAsync: true);
        var sum = Convert.ToHexString(await SHA256.HashDataAsync(source, stop));
        return sum.Equals(release.Sha256, StringComparison.OrdinalIgnoreCase);
    }

    private static long Length(string file) => new FileInfo(file) is { Exists: true } info ? info.Length : 0;

    private static void Delete(string file)
    {
        try { File.Delete(file); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>A downloaded setup program is useless once its version runs.</summary>
    internal static void Clean()
    {
        try
        {
            foreach (var file in Directory.Exists(Folder) ? Directory.GetFiles(Folder, $"Efir-Worship-Setup-{Current}.exe*") : []) Delete(file);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>Setup replaces the files of this program, so it waits until the desk and its server have stopped.</summary>
    internal static void InstallAfterClosing(string? setup) => _pending = setup;

    internal static void StartPending()
    {
        if (_pending == null) return;
        try
        {
            // Setup asks nothing, shows its progress and opens the new version.
            Process.Start(new ProcessStartInfo(_pending, "/SILENT /NOCANCEL /NORESTART /RELAUNCH=1") { UseShellExecute = false })?.Dispose();
        }
        catch (Win32Exception e)
        {
            MessageBox.Show(DesktopLanguage.T("Не удалось запустить установку.") + "\n\n" + e.Message, DesktopLanguage.T("Эфир"),
                MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
