$ErrorActionPreference = 'Stop'
$root = Join-Path $env:TEMP ("Jarvis test " + [guid]::NewGuid())
$target = Join-Path $root 'Installed App'
$installer = (Resolve-Path release\Jarvis-Setup-x64.exe).Path
$archive = (Resolve-Path release\Jarvis-windows-x64.zip).Path
$portable = Join-Path $root 'Jarvis-win32-x64'
$public = [Security.Cryptography.X509Certificates.X509Certificate2]::new((Resolve-Path release\Jarvis-windows.pem).Path)
function Assert-JarvisSignature([string]$file) {
    $signed = Get-AuthenticodeSignature -LiteralPath $file
    # Windows can report an untrusted chain. Pin the exact build certificate.
    if ($signed.SignerCertificate.Thumbprint -ne $public.Thumbprint -or
        $signed.Status -notin @('Valid', 'NotTrusted', 'UnknownError')) {
        throw "Unexpected signature on $file ($($signed.Status))"
    }
}
function Invoke-Setup([string]$file, [string[]]$options) {
    $result = Start-Process -FilePath $file -ArgumentList $options -PassThru -Wait
    if ($result.ExitCode -ne 0) { throw "$file failed with exit code $($result.ExitCode)" }
}
try {
    $fingerprint = $public.GetCertHashString([Security.Cryptography.HashAlgorithmName]::SHA256)
    foreach ($path in @($archive, $installer)) {
        & "$PSScriptRoot\..\scripts\verify-windows.ps1" -File $path -Fingerprint $fingerprint
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $root)
    Assert-JarvisSignature $installer
    foreach ($binary in @('Jarvis.exe', 'resources\service\service.exe')) {
        Assert-JarvisSignature (Join-Path $portable $binary)
    }
    $env:JARVIS_SERVICE = Join-Path $portable 'resources\service\service.exe'
    $env:CHROMIUM = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    npm.cmd run test:ui
    if ($LASTEXITCODE) { throw 'Portable UI and service test failed' }
    npm.cmd run test:ai
    if ($LASTEXITCODE) { throw 'Packaged AI provider test failed' }
    npm.cmd run test:station
    if ($LASTEXITCODE) { throw 'Packaged workbench test failed' }

    Invoke-Setup $installer @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/DIR=`"$target`"")
    $env:JARVIS_BINARY = Join-Path $target 'Jarvis.exe'
    foreach ($binary in @('Jarvis.exe', 'resources\service\service.exe', 'unins000.exe')) {
        Assert-JarvisSignature (Join-Path $target $binary)
    }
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
