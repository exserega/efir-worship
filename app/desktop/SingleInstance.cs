using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace Efir.Desktop;

/// <summary>
/// A second start of the same installation brings the open desk forward. If the desk is closing,
/// the second start waits until the library is free and then opens a new one.
/// </summary>
internal sealed class SingleInstance : IDisposable
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(15);
    private readonly EventWaitHandle _signal;
    private RegisteredWaitHandle? _wait;
    internal bool First { get; }

    internal SingleInstance(string home)
    {
        // Installed and portable copies keep separate libraries, so each may run on its own.
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(home.ToUpperInvariant())))[..16];
        for (var clock = Stopwatch.StartNew(); ; _signal.Dispose())
        {
            _signal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\EfirWorship." + key, out var created);
            First = created;
            if (created) return;
            AllowSetForegroundWindow(AnyProcess);
            _signal.Set();
            Thread.Sleep(300);
            // An open desk takes the signal at once. A desk that is closing leaves it.
            if (!_signal.WaitOne(0) || clock.Elapsed > Patience) return;
        }
    }

    internal void OnSecondStart(Action show) =>
        _wait = ThreadPool.RegisterWaitForSingleObject(_signal, (_, _) => show(), null, Timeout.Infinite, executeOnlyOnce: false);

    /// <summary>The window is gone, so a second start has nothing to bring forward.</summary>
    internal void StopAnswering()
    {
        _wait?.Unregister(null);
        _wait = null;
    }

    public void Dispose()
    {
        StopAnswering();
        _signal.Dispose();
    }

    private const int AnyProcess = -1;
    [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(int process);
}
