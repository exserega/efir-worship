# Installs the recognizer into the desk environment and downloads the verified English model.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    & uv sync --locked --python 3.12 --all-extras
    if ($LASTEXITCODE) { throw 'Unable to install the CPU recognizer.' }
    & uv run --no-sync python -m asr.models en
    if ($LASTEXITCODE) { throw 'Unable to download the English model. Run the script again to continue.' }
} finally { Pop-Location }
