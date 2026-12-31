param(
    [Parameter(Mandatory)][string]$OutDir,
    [string]$Voice = 'Microsoft Irina Desktop',
    [string]$CorpusPath
)

$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $OutDir) {
    throw "Укажите новый каталог для пилота: $OutDir"
}
Add-Type -AssemblyName System.Speech
$speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $speaker.SelectVoice($Voice)
    $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(
        16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
        [System.Speech.AudioFormat.AudioChannel]::Mono
    )
    $directory = New-Item -ItemType Directory -Path $OutDir
    $corpus = @(
        @{audio='01.wav'; text='Бытие, первая глава, второй стих.'; expected=@('Бытие 1:2')},
        @{audio='02.wav'; text='Откройте Бытие, глава один, стих один.'; expected=@('Бытие 1:1')},
        @{audio='03.wav'; text='Евангелие от Иоанна, глава три, стих шестнадцать.'; expected=@('Иоанна 3:16')},
        @{audio='04.wav'; text='Иоанна, третья глава, семнадцатый стих. Теперь прочитаем этот отрывок вместе.'; expected=@('Иоанна 3:17')},
        @{audio='05.wav'; text='Откройте книгу Бытие. Сегодня мы поговорим о сотворении мира.'; expected=@()},
        @{audio='06.wav'; text='На третьей странице прочитайте второй абзац.'; expected=@()},
        @{audio='07.wav'; text='После репетиции Иоанна позвала двоих друзей.'; expected=@()},
        @{audio='08.wav'; text=''; expected=@()}
    )
    if ($CorpusPath) {
        $corpus = @(Get-Content -Raw -Encoding utf8 -LiteralPath $CorpusPath | ConvertFrom-Json -AsHashtable)
    }
    foreach ($item in $corpus) {
        if ($item.audio -notmatch '^[0-9]+\.wav$' -or $item.text -isnot [string] -or $item.expected -isnot [array]) {
            throw 'У каждой строки корпуса должны быть имя вида 01.wav, text и массив expected.'
        }
    }
    if (-not $corpus.Count -or @($corpus.audio | Sort-Object -Unique).Count -ne $corpus.Count) {
        throw 'Корпус должен быть непустым. Имена WAV должны быть уникальными.'
    }
    foreach ($item in $corpus | Where-Object text) {
        $speaker.SetOutputToWaveFile((Join-Path $directory.FullName $item.audio), $format)
        $speaker.Speak($item.text)
        $speaker.SetOutputToNull()
    }
    foreach ($item in $corpus | Where-Object { -not $_.text }) {
        $silent = Join-Path $directory.FullName $item.audio
        & ffmpeg -hide_banner -loglevel error -n -f lavfi -i 'anullsrc=r=16000:cl=mono' -t 1 -c:a pcm_s16le $silent
        if ($LASTEXITCODE -ne 0) { throw "Не удалось создать контрольную тишину." }
    }
    $manifest = $corpus | ForEach-Object {
        $source = if ($_.text) { "Windows SAPI $Voice" } else { 'FFmpeg anullsrc' }
        @{audio=$_.audio; expected=$_.expected; source=$source; spoken_text=$_.text}
    }
    ConvertTo-Json -InputObject @($manifest) -Depth 4 |
        Set-Content -LiteralPath (Join-Path $directory.FullName 'manifest.json') -Encoding utf8
}
finally {
    $speaker.Dispose()
}
