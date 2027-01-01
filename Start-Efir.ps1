#requires -Version 5.1
param(
    [ValidateRange(1024,65535)][int]$Port = 8772,
    [switch]$Rebuild,
    [switch]$Check
)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot 'app')
try {
    if ($Rebuild -or !(Test-Path 'frontend/dist/index.html') -or !(Test-Path '.venv/Scripts/python.exe')) {
        Write-Host 'Preparing Efir. The first build requires uv, Node.js 22.22+ and internet access.'
        & uv sync --locked --python 3.12 --all-extras
        if ($LASTEXITCODE) { throw 'Python dependency setup failed.' }
        Push-Location frontend
        try {
            & npm.cmd ci --no-audit --no-fund
            if ($LASTEXITCODE) { throw 'npm ci failed.' }
            & npm.cmd run build
            if ($LASTEXITCODE) { throw 'Frontend build failed.' }
        } finally { Pop-Location }
    }
    if ($Check) {
        & .\.venv\Scripts\python.exe tests\smoke_public.py
    } else {
        if (!$env:EFIR_LANGUAGE) {
            $env:EFIR_LANGUAGE = if ((Get-UICulture).TwoLetterISOLanguageName -in 'ru', 'be', 'kk', 'ky', 'tg', 'uz') { 'ru' } else { 'en' }
        }
        Write-Host "Open http://127.0.0.1:$Port/ in Chrome or Edge when startup completes. Ctrl+C stops the server."
        & .\.venv\Scripts\python.exe -m backend.supervisor --host 127.0.0.1 --port $Port
    }
    if ($LASTEXITCODE) { throw "Efir exited with code $LASTEXITCODE." }
} finally { Pop-Location }
