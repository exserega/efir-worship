$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$venv = Join-Path $project '.local/asr-en'
$python = Join-Path $venv 'Scripts/python.exe'
$models = Join-Path $project '.local/models/zipformer-en'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    & uv venv --python 3.12 $venv
    if ($LASTEXITCODE -ne 0) { throw 'Unable to create the English ASR environment.' }
}
& uv pip install --python $python --only-binary :all: 'sherpa-onnx==1.12.40' 'sherpa-onnx-core==1.12.40' 'numpy==2.2.6'
if ($LASTEXITCODE -ne 0) { throw 'Unable to install the CPU recognizer.' }

$base = 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-2023-06-26/resolve/672fbf1b30579d6585301139bb363f42a0ad4a24'
$assets = [ordered]@{
    'tokens.txt' = '49e3c2646595fd907228b3c6787069658f67b17377c60aeb8619c4551b2316fb'
    'decoder.onnx' = '98da299f471e38bb4e1a8df579b8cc9122d6039576a77e357b3c60f17dd83b02'
    'joiner.onnx' = 'd944208d660d67c8d72cd2acaeac971fa5ceb8c80e76c1968148846fedd6e297'
    'encoder.onnx' = '563fde436d16cf7607cf408cd6b30909819d03162652ef389c2450ced3f45ac1'
}
New-Item -ItemType Directory -Force -Path $models | Out-Null
foreach ($name in $assets.Keys) {
    $path = Join-Path $models $name
    if ((Test-Path -LiteralPath $path -PathType Leaf) -and
        (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -eq $assets[$name]) { continue }
    $file = $name.Replace('.onnx', '-epoch-99-avg-1-chunk-16-left-128.int8.onnx')
    $candidate = "$path.partial"
    & curl.exe -fLSs --retry 2 --connect-timeout 25 "$base/$file" -o $candidate
    if ($LASTEXITCODE -ne 0) { throw "Download failed for $file" }
    if ((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash -ne $assets[$name]) {
        throw "SHA-256 mismatch for $file"
    }
    Move-Item -LiteralPath $candidate -Destination $path -Force
}
Write-Output "English speech recognition installed at $models"
