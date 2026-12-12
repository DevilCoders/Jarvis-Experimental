$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    $compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
    if (!(Test-Path $compiler)) { $compiler = (Get-Command ISCC.exe).Source }
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    & $compiler /Qp "/DAppVersion=$version" scripts/windows.iss
    if ($LASTEXITCODE) { throw 'Installer creation failed' }
    # Keep dot directories such as the speech model cache in the portable distribution.
    $archive = Join-Path $PWD 'release\Jarvis-windows-x64.zip'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path $archive) { Remove-Item -LiteralPath $archive }
    [IO.Compression.ZipFile]::CreateFromDirectory(
        (Resolve-Path release\Jarvis-win32-x64).Path, $archive,
        [IO.Compression.CompressionLevel]::Fastest, $true)
} finally {
    Pop-Location
}
