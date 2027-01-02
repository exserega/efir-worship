# Reads the phrases of the parser tests aloud with a voice of Windows and writes WAV files for asr.benchmark:
#   .\app\asr\new-prompts.ps1 -Language ru -Out .local\prompts-ru
param(
    [Parameter(Mandatory)][ValidateSet('en', 'ru')][string]$Language,
    [Parameter(Mandatory)][string]$Out,
    [string]$Voice,
    [ValidateRange(-5, 5)][int]$Rate = 0
)
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $Out) { throw "Choose a new folder: $Out" }
$phrases = Join-Path $PSScriptRoot "..\tests\fixtures\spoken-$Language.txt"
$lines = Get-Content -Encoding utf8 -LiteralPath $phrases | Where-Object { $_ -and !$_.StartsWith('#') }
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    if (!$Voice) {
        $culture = [Globalization.CultureInfo]@{ en = 'en-US'; ru = 'ru-RU' }[$Language]
        $installed = $speaker.GetInstalledVoices($culture) | Select-Object -First 1
        if (!$installed) { throw "Windows has no voice for $culture. Add one in Settings, Time and language, Speech." }
        $Voice = $installed.VoiceInfo.Name
    }
    $speaker.SelectVoice($Voice)
    $speaker.Rate = $Rate
    $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, 'Sixteen', 'Mono')
    $folder = (New-Item -ItemType Directory -Path $Out).FullName
    $number = 0
    $manifest = foreach ($line in $lines) {
        $text, $verse = $line -split ' -> ', 2
        $audio = '{0:000}.wav' -f ++$number
        $speaker.SetOutputToWaveFile((Join-Path $folder $audio), $format)
        $speaker.Speak($text)
        @{ audio = $audio; text = $text; expected = $verse }
    }
    $speaker.SetOutputToNull()
    [IO.File]::WriteAllText((Join-Path $folder 'manifest.json'), (ConvertTo-Json @($manifest) -Depth 3))
    Write-Host "$number phrases, voice $Voice, rate $Rate"
} finally { $speaker.Dispose() }
