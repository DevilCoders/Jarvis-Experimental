# Run from PowerShell with Python 3.12 x64 and Node.js 24 on PATH.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    python -m venv .venv
    if ($LASTEXITCODE) { throw 'Could not create Python environment' }
    $python = '.\.venv\Scripts\python.exe'
    & $python -m pip install -r requirements.txt
    if ($LASTEXITCODE) { throw 'Python dependency installation failed' }
    & $python scripts/model.py
    if ($LASTEXITCODE) { throw 'Speech model installation failed' }
    $env:electron_config_cache = Join-Path $PWD '.cache\electron'
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'Node dependency installation failed' }
    node node_modules/electron/install.js
    if ($LASTEXITCODE) { throw 'Electron installation failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Frontend build failed' }
} finally {
    Pop-Location
}
