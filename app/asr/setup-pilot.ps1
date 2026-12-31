$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$asrDir = Join-Path $project '.local/asr'
$venv = Join-Path $asrDir 'venv'
$python = Join-Path $venv 'Scripts/python.exe'
$models = Join-Path $project '.local/models/gigaam'
$previousCache = $env:UV_CACHE_DIR
try {
    $env:UV_CACHE_DIR = Join-Path $asrDir 'uv-cache'
    if (-not (Test-Path -LiteralPath $python)) {
        & uv venv --python 3.12 $venv
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать окружение ASR.' }
    }
    & uv pip sync --python $python (Join-Path $PSScriptRoot 'pilot-win-cpu.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось установить зависимости ASR.' }
}
finally {
    $env:UV_CACHE_DIR = $previousCache
}

$base = 'https://cdn.chatwm.opensmodel.sberdevices.ru/GigaAM'
$assets = [ordered]@{
    'v4_rnnt_e2e_tokenizer.model' = 'F547BCB38E071694EF1DDB25D9D40C86B4AB88CD0B16AB9FD52F27DD52C48E39'
    'v4_rnnt_raw_tokenizer.model' = 'DCBE2598D1B374065091832970593A06065D498A43FBB1787DE73E180D0556BC'
    'v4_rnnt.ckpt' = '3B44D3F09AF3619E5A36EFA86DEBC2807158E077457D41F683B9155CA7BD5F19'
}
New-Item -ItemType Directory -Force $models | Out-Null
foreach ($name in $assets.Keys) {
    $path = Join-Path $models $name
    $exists = Test-Path -LiteralPath $path -PathType Leaf
    $candidate = $path
    if (-not $exists) {
        $candidate = "$path.partial"
        & curl.exe -fLSs --retry 2 "$base/$name" -o $candidate
        if ($LASTEXITCODE -ne 0) { throw "Не удалось получить $name." }
    }
    if ((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash -ne $assets[$name]) {
        throw "SHA-256 не совпадает: $candidate"
    }
    if (-not $exists) { Move-Item -LiteralPath $candidate -Destination $path }
}
Write-Output "Окружение: $python"
Write-Output "Модель: $models"
