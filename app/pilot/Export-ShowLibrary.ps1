#requires -Version 7.0
param(
    [Parameter(Mandatory)][string] $Destination,
    [string] $ShowRoot = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'ProPresenter'),
    [string] $InstallRoot = (Join-Path $env:ProgramFiles 'Renewed Vision/ProPresenter')
)
$ErrorActionPreference = 'Stop'
$dest = [IO.Directory]::CreateDirectory($Destination).FullName
Add-Type -AssemblyName System.Windows.Forms
[Reflection.Assembly]::LoadFrom((Join-Path $InstallRoot 'Google.Protobuf.dll')) | Out-Null
[Reflection.Assembly]::LoadFrom((Join-Path $InstallRoot 'Pro.SerializationInterop.dll')) | Out-Null

foreach ($name in 'Library','Media','Audio') {
    $bytes = [IO.File]::ReadAllBytes((Join-Path $ShowRoot "Playlists/$name"))
    $doc = [Pro.SerializationInterop.RVProtoData.PlaylistDocument]::Parser.ParseFrom($bytes)
    [IO.File]::WriteAllText((Join-Path $dest "$name.json"), $doc.ToString())
}
$box = [Windows.Forms.RichTextBox]::new()
$stream = [IO.StreamWriter]::new((Join-Path $dest 'presentations.jsonl'), $false)
try {
    foreach ($file in Get-ChildItem (Join-Path $ShowRoot 'Libraries') -Recurse -Filter *.pro -File) {
        $path = [IO.Path]::GetRelativePath($ShowRoot, $file.FullName).Replace('\','/')
        try {
            $pres = [Pro.SerializationInterop.RVProtoData.Presentation]::Parser.ParseFrom([IO.File]::ReadAllBytes($file.FullName))
            $doc = $pres.ToString() | ConvertFrom-Json -AsHashtable -Depth 95
            $rows = @(foreach ($cue in $doc.cues) {
                $actions = @($cue.actions | Where-Object isEnabled)
                $content = $actions[0].slide.presentation.baseSlide
                $graphic = $false
                $layers = @(foreach ($entry in $content.elements) {
                    $element = $entry.element
                    if ($element.hidden) { continue }
                    $fill = $element.fill
                    $blackRect = $element.path.shape.type -eq 'TYPE_RECTANGLE' -and $fill.color -and
                        !($fill.color.red -or $fill.color.green -or $fill.color.blue) -and
                        $element.bounds.size.width -eq $content.size.width -and
                        $element.bounds.size.height -eq $content.size.height
                    if (($fill.enable -and !$blackRect) -or $element.stroke.enable -or $entry.dataLinks -or
                        $entry.buildIn -or $entry.buildOut) { $graphic = $true }
                    if (!$element.text.rtfData) { continue }
                    $box.Rtf = [Text.Encoding]::Latin1.GetString([Convert]::FromBase64String($element.text.rtfData))
                    $text = $box.Text.Trim()
                    if (!$text) { continue }
                    $attributes = $element.text.attributes
                    [ordered]@{text=$text; bounds=$element.bounds; font=$attributes.font
                        color=$attributes.textSolidFill; paragraph=$attributes.paragraphStyle
                        vertical=$element.text.verticalAlignment; caps=$attributes.capitalization
                        kerning=$attributes.kerning; hidden=$element.hidden}
                })
                [ordered]@{id=$cue.uuid.string; enabled=$cue.isEnabled; actions=@($actions.type)
                    size=$content.size; layers=$layers; graphic=$graphic}
            })
            $record = @{path=$path; id=$doc.uuid.string; title=$file.BaseName; selected=$doc.selectedArrangement.string
                arrangements=$doc.arrangements; groups=$doc.cueGroups; cues=$rows}
        } catch { $record = @{path=$path; error=$_.Exception.Message} }
        $stream.WriteLine(($record | ConvertTo-Json -Depth 18 -Compress))
    }
} finally { $stream.Dispose(); $box.Dispose() }
