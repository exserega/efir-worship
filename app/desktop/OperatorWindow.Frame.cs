using System.Runtime.InteropServices;

namespace Efir.Desktop;

internal sealed partial class OperatorWindow
{
    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr window);

    protected override void WndProc(ref Message m)
    {
        const int calcSize = 0x0083, hitTest = 0x0084;
        const int client = 1, caption = 2, top = 12, topLeft = 13, topRight = 14;
        if (MainMenuStrip is OperatorTitleMenu { CustomFrame: true } menu)
        {
            if (m.Msg == calcSize && m.WParam != 0)
            {
                // The first RECT is the proposed window. Keep native side and bottom borders.
                var left = Marshal.ReadInt32(m.LParam);
                var y = Marshal.ReadInt32(m.LParam, sizeof(int));
                base.WndProc(ref m);
                // A maximized window extends beyond the monitor by the resize border.
                var inset = IsZoomed(m.HWnd) ? Marshal.ReadInt32(m.LParam) - left : 0;
                Marshal.WriteInt32(m.LParam, sizeof(int), y + inset);
                m.Result = 0;
                return;
            }
            if (m.Msg == hitTest && menu.IsHandleCreated)
            {
                var point = menu.PointToClient(new Point((int)m.LParam));
                if (menu.ClientRectangle.Contains(point))
                {
                    if (menu.ResizeEdge(point))
                    {
                        var edge = LogicalToDeviceUnits(8);
                        m.Result = point.X < edge ? topLeft : point.X >= menu.Width - edge ? topRight : top;
                    }
                    else m.Result = menu.IsCaption(point) ? caption : client;
                    return;
                }
            }
        }
        base.WndProc(ref m);
    }
}
