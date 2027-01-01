using Microsoft.Web.WebView2.Core;
using State = Microsoft.Web.WebView2.Core.CoreWebView2PermissionState;

namespace Efir.Desktop;

internal sealed class MicrophoneAccess
{
    private const CoreWebView2PermissionKind Kind = CoreWebView2PermissionKind.Microphone;
    private readonly Form _window;
    private readonly CoreWebView2Profile _profile;
    private readonly string _origin;
    internal Func<DialogResult> Confirm { get; set; }

    internal MicrophoneAccess(Form window, CoreWebView2 browser, Uri address)
    {
        _window = window;
        _profile = browser.Profile;
        _origin = address.GetLeftPart(UriPartial.Authority);
        Confirm = Ask;
        browser.PermissionRequested += OnRequest;
    }

    private DialogResult Ask() => MessageBox.Show(_window,
        DesktopLanguage.T("Разрешить «Эфиру» использовать микрофон для распознавания песен и Писания?\n\n") +
        DesktopLanguage.T("Звук обрабатывается на этом компьютере. Выбор сохранится для ") + _origin +
        DesktopLanguage.T(".\nИзменить его можно в меню «Эфир → Доступ к микрофону»."),
        DesktopLanguage.T("Доступ к микрофону"), MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question,
        MessageBoxDefaultButton.Button3);

    private State Choose() => Confirm() switch
    {
        DialogResult.Yes => State.Allow,
        DialogResult.No => State.Deny,
        _ => State.Default
    };

    private async void OnRequest(object? sender, CoreWebView2PermissionRequestedEventArgs request)
    {
        if (request.PermissionKind != Kind) return;
        using var deferral = request.GetDeferral();
        request.SavesInProfile = false;
        request.State = State.Deny;
        if (!Uri.TryCreate(request.Uri, UriKind.Absolute, out var uri) || !uri.IsLoopback ||
            uri.GetLeftPart(UriPartial.Authority) != _origin || uri.UserInfo.Length != 0) return;

        // Открываем модальный диалог после возврата из обратного вызова WebView2.
        await Task.Yield();
        if (_window.IsDisposed || _window.Disposing) return;
        var choice = Choose();
        if (choice == State.Default || _window.IsDisposed) return;
        request.State = choice;
        request.SavesInProfile = true;
    }

    internal async Task EditAsync()
    {
        var choice = Choose();
        if (choice == State.Default) return;
        try { await _profile.SetPermissionStateAsync(Kind, _origin, choice); }
        catch (Exception error) when (error is InvalidOperationException or NotImplementedException
                                      or System.Runtime.InteropServices.COMException)
        {
            if (!_window.IsDisposed && !_window.Disposing)
                MessageBox.Show(_window, DesktopLanguage.T("Не удалось сохранить доступ к микрофону. Проверьте профиль WebView2."),
                    DesktopLanguage.T("Эфир"), MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
