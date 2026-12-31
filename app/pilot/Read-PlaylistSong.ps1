#requires -Version 7.0
param(
    [Parameter(Mandatory)][string] $Playlist,
    [Parameter(Mandatory)][ValidateRange(1, 10000)][int] $Position,
    [Parameter(Mandatory)][string] $OutputPath,
    [switch] $WideLyrics,
    [string] $ShowRoot = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'ProPresenter'),
    [string] $InstallRoot = (Join-Path $env:ProgramFiles 'Renewed Vision/ProPresenter')
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Reflection.Assembly]::LoadFrom((Join-Path $InstallRoot 'Google.Protobuf.dll')) | Out-Null
[Reflection.Assembly]::LoadFrom((Join-Path $InstallRoot 'Pro.SerializationInterop.dll')) | Out-Null

$bytes = [IO.File]::ReadAllBytes((Join-Path $ShowRoot 'Playlists/Library'))
$library = [Pro.SerializationInterop.RVProtoData.PlaylistDocument]::Parser.ParseFrom($bytes)
$lists = @($library.RootNode.Playlists.Playlists | Where-Object Name -ceq $Playlist)
if ($lists.Count -ne 1) { throw 'Для пробы выберите однозначный плейлист верхнего уровня.' }
$list = $lists[0]
if ($Position -gt $list.Items.Items.Count) { throw 'Позиция отсутствует в плейлисте.' }
$item = $list.Items.Items[$Position - 1]
$relative = $item.Presentation.DocumentPath.Local.Path
if (!$relative) { throw 'У позиции нет ссылки на локальную презентацию.' }
$bytes = [IO.File]::ReadAllBytes((Join-Path $ShowRoot $relative))
$doc = [Pro.SerializationInterop.RVProtoData.Presentation]::Parser.ParseFrom($bytes)
$arrId = $item.Presentation.Arrangement.String
$arr = @($doc.Arrangements | Where-Object { $_.Uuid.String -eq $arrId })
if ($arr.Count -ne 1) { throw 'В файле нет явно указанной аранжировки. Требуется сверка с оператором.' }

$groups = @{}
foreach ($group in $doc.CueGroups) { $groups[$group.Group.Uuid.String] = $group }
$cues = @{}
foreach ($cue in $doc.Cues) { $cues[$cue.Uuid.String] = $cue }
$box = [Windows.Forms.RichTextBox]::new()
try {
    $slides = @(foreach ($groupId in $arr[0].GroupIdentifiers) {
        $group = $groups[$groupId.String]
        if (!$group) { throw 'В аранжировке отсутствует группа.' }
        foreach ($cueId in $group.CueIdentifiers) {
            $cue = $cues[$cueId.String]
            if (!$cue.IsEnabled -or $cue.Actions.Count -ne 1 -or !$cue.Actions[0].IsEnabled) {
                throw 'Для этой позиции требуется разбор дополнительных или отключённых действий.'
            }
            $slide = $cue.Actions[0].Slide.Presentation.BaseSlide
            if (!$slide) { throw 'Действие не содержит слайд презентации.' }
            $texts = @(foreach ($entry in $slide.Elements) {
                if ($entry.Element_.Hidden) { continue }
                $rtf = $entry.Element_.Text.RtfData
                if ($rtf -and $rtf.Length) {
                    $box.Rtf = [Text.Encoding]::Latin1.GetString($rtf.ToByteArray())
                    if ($box.Text.Trim()) {
                        $element = $entry.Element_
                        $font = $element.Text.Attributes.Font
                        $bounds = $element.Bounds
                        if ($WideLyrics -and ($slide.Size.Width -ne 1920 -or $slide.Size.Height -ne 720 -or
                            $font.Name -ne 'DrukWideCyr-Medium' -or $font.Size -ne 60 -or
                            [Math]::Abs($bounds.Origin.X - 47.32) -gt 1 -or
                            [Math]::Abs($bounds.Origin.Y - 29.83) -gt 1 -or
                            [Math]::Abs($bounds.Size.Width - 1825.36) -gt 1 -or
                            [Math]::Abs($bounds.Size.Height - 149.65) -gt 1)) {
                            throw 'Геометрия или шрифт отличаются от проверенного широкого макета.'
                        }
                        $box.Text.Replace("`r`n", "`n")
                    }
                }
            })
            if ($texts.Count -ne 1) { throw 'Проба рассчитана на один непустой текстовый блок на слайде.' }
            [ordered]@{ cue = $cueId.String; section = $group.Group.Name; text = $texts[0] }
        }
    })
} finally {
    $box.Dispose()
}
if (!$slides.Count) { throw 'В аранжировке нет слайдов.' }
$result = [ordered]@{
    playlist = $list.Name; playlist_id = $list.Uuid.String; item_id = $item.Uuid.String
    source = $relative; presentation_id = $doc.Uuid.String; arrangement = $arrId
    title = $doc.Name; slides = $slides
}
if ($WideLyrics) { $result.layout = 'lyrics_1920x720' }
# Create a new rehearsal manifest. Never overwrite the source or a previous export.
$stream = [IO.File]::Open($OutputPath, [IO.FileMode]::CreateNew)
try {
    $json = [Text.Encoding]::UTF8.GetBytes(($result | ConvertTo-Json -Depth 6))
    $stream.Write($json, 0, $json.Length)
} finally { $stream.Dispose() }
