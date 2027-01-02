; Per-user setup in English and Russian. No administrator rights are needed.
; Built by packaging/build.py --installer, which passes Version, Source and the output file.

#define Name "Efir Worship"
#define Program "EfirWorship.exe"
#define Site "https://github.com/exserega/efir-worship"

[Setup]
AppId={{3C8FAFFC-84D4-4A10-BB4A-F281EAA8711F}
AppName={#Name}
AppVersion={#Version}
AppVerName={#Name} {#Version}
AppPublisher=Efir contributors
AppPublisherURL={#Site}
AppSupportURL={#Site}/issues
AppUpdatesURL={#Site}/releases
AppMutex=EfirWorship
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\{#Name}
DisableProgramGroupPage=yes
ShowLanguageDialog=auto
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
SetupIconFile=..\app\frontend\public\assets\ether.ico
UninstallDisplayIcon={app}\{#Program}
VersionInfoVersion={#Version}
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[CustomMessages]
en.InstallWebView=Microsoft Edge WebView2 Runtime
en.WebViewDownload=Efir uses this Windows component from Microsoft to draw its screens.
en.WebViewFailed=Microsoft Edge WebView2 Runtime could not be installed. Efir needs it to start. You can install it later from https://developer.microsoft.com/microsoft-edge/webview2/
en.LibraryKept=Your songs, service plans and settings are still in this folder:%n%n%1%n%nDelete it if you no longer need them.
ru.InstallWebView=Microsoft Edge WebView2 Runtime
ru.WebViewDownload=«Эфир» рисует свои экраны с помощью этого компонента Windows от Microsoft.
ru.WebViewFailed=Не удалось установить Microsoft Edge WebView2 Runtime. Он нужен для запуска «Эфира». Его можно установить позже: https://developer.microsoft.com/microsoft-edge/webview2/
ru.LibraryKept=Песни, планы служений и настройки остались в этой папке:%n%n%1%n%nУдалите её, если они больше не нужны.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; The server folder is replaced as a whole, so files removed from a new version never stay behind.
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\speech"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{autoprograms}\{#Name}"; Filename: "{app}\{#Program}"
Name: "{autodesktop}\{#Name}"; Filename: "{app}\{#Program}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#Program}"; Description: "{cm:LaunchProgram,{#Name}}"; Flags: nowait postinstall skipifsilent
; The desk starts setup with /RELAUNCH=1 when it updates itself.
Filename: "{app}\{#Program}"; Flags: nowait; Check: UpdatedFromDesk

[Code]
const
  WebViewKey = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  WebViewSetup = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703';

var
  Download: TDownloadWizardPage;

function UpdatedFromDesk: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:RELAUNCH|0}') = '1');
end;

function HasWebView: Boolean;
var
  Found: String;
begin
  Result := (RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\' + WebViewKey, 'pv', Found) or
             RegQueryStringValue(HKCU, 'Software\' + WebViewKey, 'pv', Found)) and
            (Found <> '') and (Found <> '0.0.0.0');
end;

procedure InitializeWizard;
begin
  Download := CreateDownloadPage(CustomMessage('InstallWebView'), CustomMessage('WebViewDownload'), nil);
end;

{ Windows 11 and updated Windows 10 already have the runtime. Others get Microsoft's own small installer. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := '';
  if HasWebView then
    Exit;
  Download.Clear;
  Download.Add(WebViewSetup, 'MicrosoftEdgeWebview2Setup.exe', '');
  Download.Show;
  try
    try
      Download.Download;
      Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_SHOW, ewWaitUntilTerminated, Code);
    except
      Log(GetExceptionMessage);
    end;
  finally
    Download.Hide;
  end;
  { Efir itself explains what is missing when it starts, so setup goes on. }
  if not HasWebView then
    SuppressibleMsgBox(CustomMessage('WebViewFailed'), mbInformation, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Library: String;
begin
  Library := ExpandConstant('{localappdata}\{#Name}');
  if (CurUninstallStep = usPostUninstall) and DirExists(Library) then
    SuppressibleMsgBox(FmtMessage(CustomMessage('LibraryKept'), [Library]), mbInformation, MB_OK, IDOK);
end;
