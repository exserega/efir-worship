# Installs Efir for the current user, starts it, upgrades it and removes it again.
# Run it on a clean machine: it stops if Efir or its library is already there.
#requires -Version 5.1
param(
    [Parameter(Mandatory)][string]$Setup,
    [string]$Shots = (Join-Path $PSScriptRoot '..\.local\release\shots'),
    [ValidateSet('en', 'ru')][string]$Language = 'en'
)
$ErrorActionPreference = 'Stop'
$program = Join-Path $env:LOCALAPPDATA 'Programs\Efir Worship'
$library = Join-Path $env:LOCALAPPDATA 'Efir Worship'
if ((Test-Path $program) -or (Test-Path $library)) { throw 'Efir is already on this computer. Use a clean machine.' }

function Invoke-Program([string]$File, [string[]]$Options) {
    $done = Start-Process -FilePath $File -ArgumentList $Options -Wait -PassThru
    if ($done.ExitCode) { throw "$File ended with code $($done.ExitCode)" }
}

function Install-Efir {
    $log = Join-Path $Shots 'setup.log'
    Invoke-Program $Setup @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"")
    if (!(Test-Path (Join-Path $program 'EfirWorship.exe'))) { throw 'Setup did not install the program' }
}

function Test-Efir([string[]]$Options) {
    $python = Join-Path $program 'server\python\python.exe'
    & $python -X utf8 -B (Join-Path $PSScriptRoot 'check.py') $program --data $library --shots $Shots @Options
    if ($LASTEXITCODE) { throw 'The installed program did not pass the check' }
}

New-Item -ItemType Directory -Force $Shots | Out-Null
$Shots = (Resolve-Path $Shots).Path
Write-Host 'First installation'
Install-Efir
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Efir Worship.lnk'
if (!(Test-Path $link)) { throw 'The Start menu has no Efir' }
Test-Efir @('--language', $Language)

Write-Host 'Upgrade over the installed version'
$leftover = Join-Path $program 'server\app\backend\removed_in_this_version.py'
Set-Content -Path $leftover -Value '# left by the previous version' -Encoding ASCII
Install-Efir
if (Test-Path $leftover) { throw 'Setup kept a server file from the previous version' }
Test-Efir @('--language', $Language, '--kept')

Write-Host 'Update from the desk'
# The English window is pressed by the text of its buttons.
if ($Language -eq 'en') {
    # Setup closes every program that runs from the folder, so the check needs its own Python.
    $python = Join-Path ([IO.Path]::GetTempPath()) 'efir-check-python'
    Copy-Item (Join-Path $program 'server\python') $python -Recurse
    & (Join-Path $python 'python.exe') -X utf8 -B (Join-Path $PSScriptRoot 'check_update.py') $program --setup $Setup --shots $Shots
    if ($LASTEXITCODE) { throw 'The desk could not update itself' }
    Remove-Item $python -Recurse -Force
}

Write-Host 'Removal'
Invoke-Program (Join-Path $program 'unins000.exe') @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')
# The uninstaller finishes from a temporary copy of itself.
for ($i = 0; $i -lt 60 -and (Test-Path $program); $i++) { Start-Sleep -Milliseconds 500 }
if (Test-Path $program) { throw "Files are left in ${program}: $((Get-ChildItem $program -Recurse -File | Select-Object -First 5).FullName)" }
if (Test-Path $link) { throw 'The Start menu still has Efir' }
if (!(Test-Path (Join-Path $library 'library\efir.sqlite3'))) { throw 'Removal must keep the library' }
Write-Host 'PASS: install, start, upgrade with the same library, update from the desk and removal'
