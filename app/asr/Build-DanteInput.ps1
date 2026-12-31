param([string]$Uv = 'uv')
$ErrorActionPreference = 'Stop'
$app = Split-Path $PSScriptRoot
$local = Join-Path (Split-Path $app) '.local'
$work = Join-Path $local 'dante-build'
New-Item -ItemType Directory -Force -Path $work | Out-Null
& $Uv run --no-project --python 3.12 --with 'pyinstaller==6.16.0' python -m PyInstaller --noconfirm --onedir --console --name Efir.Audio --paths $app --exclude-module torch --exclude-module numpy --exclude-module gigaam --workpath $work --specpath $work --distpath (Join-Path $local 'dante') (Join-Path $PSScriptRoot 'windows_capture.py')
exit $LASTEXITCODE
