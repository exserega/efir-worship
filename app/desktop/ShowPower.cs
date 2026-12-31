using System.Runtime.InteropServices;

namespace Efir.Desktop;

// Windows связывает запрос с потоком. Все изменения приходят из окон на одном потоке.
internal sealed class ShowPower
{
    private const uint Continuous = 0x80000000, SystemRequired = 1, DisplayRequired = 2;
    private bool _active;

    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint flags);

    internal void SetActive(bool active)
    {
        if (active == _active) return;
        if (SetThreadExecutionState(active ? Continuous | SystemRequired | DisplayRequired : Continuous) != 0)
            _active = active;
    }
}
