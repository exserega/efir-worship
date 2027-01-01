using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace Efir.Desktop;

/// <summary>A second start of the same installation brings the open desk forward.</summary>
internal sealed class SingleInstance : IDisposable
{
    private readonly EventWaitHandle _signal;
    private RegisteredWaitHandle? _wait;
    internal bool First { get; }

    internal SingleInstance(string home)
    {
        // Installed and portable copies keep separate libraries, so each may run on its own.
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(home.ToUpperInvariant())))[..16];
        _signal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\EfirWorship." + key, out var created);
        First = created;
        if (created) return;
        AllowSetForegroundWindow(AnyProcess);
        _signal.Set();
    }

    internal void OnSecondStart(Action show) =>
        _wait = ThreadPool.RegisterWaitForSingleObject(_signal, (_, _) => show(), null, Timeout.Infinite, executeOnlyOnce: false);

    public void Dispose()
    {
        _wait?.Unregister(null);
        _signal.Dispose();
    }

    private const int AnyProcess = -1;
    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int process);
}
