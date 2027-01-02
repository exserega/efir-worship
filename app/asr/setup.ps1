# Installs the recognizer into the desk environment and downloads the verified speech models.
# One language is enough:  .\app\asr\setup.ps1 -Language en
param([ValidateSet('en', 'ru')][string[]]$Language = @('en', 'ru'))
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    & uv sync --locked --python 3.12 --all-extras
    if ($LASTEXITCODE) { throw 'Unable to install the recognizer.' }
    & uv run --no-sync python -m asr.models @Language
    if ($LASTEXITCODE) { throw 'Unable to download the speech models. Run the script again to continue.' }
} finally { Pop-Location }
