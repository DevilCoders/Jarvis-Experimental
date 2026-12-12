$ErrorActionPreference = 'Stop'
$root = Join-Path $env:TEMP ("Jarvis test " + [guid]::NewGuid())
$target = Join-Path $root 'Installed App'
$installer = (Resolve-Path release\Jarvis-Setup-x64.exe).Path
$archive = (Resolve-Path release\Jarvis-windows-x64.zip).Path
$portable = Join-Path $root 'Jarvis-win32-x64'
function Invoke-Setup([string]$file, [string[]]$options) {
    $result = Start-Process -FilePath $file -ArgumentList $options -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "$file failed with exit code $($result.ExitCode)" }
}
try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $root)
    $env:JARVIS_SERVICE = Join-Path $portable 'resources\service\service.exe'
    $env:CHROMIUM = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    npm.cmd run test:ui
    if ($LASTEXITCODE) { throw 'Portable UI and service test failed' }

    Invoke-Setup $installer @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/DIR=`"$target`"")
    $env:JARVIS_BINARY = Join-Path $target 'Jarvis.exe'
    npm.cmd run test:desktop
    if ($LASTEXITCODE) { throw 'Installed desktop app test failed' }
} finally {
    $uninstaller = Join-Path $target 'unins000.exe'
    if (Test-Path $uninstaller) {
        Invoke-Setup $uninstaller @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')
        if (Test-Path (Join-Path $target 'Jarvis.exe')) { throw 'Uninstall left the executable behind' }
    }
    if (Test-Path $root) { Remove-Item -LiteralPath $root -Force -Recurse }
}
