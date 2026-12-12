$ErrorActionPreference = 'Stop'
# A clean Windows PowerShell session may not have mounted Cert: yet.
Import-Module "$PSHOME\Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1"
$null = Get-Item -LiteralPath Cert:\CurrentUser\My
$cert = $null
$rsa = $null
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    $compiler = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
    if (!(Test-Path $compiler)) { $compiler = (Get-Command ISCC.exe).Source }
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    $signTool = Get-Command signtool.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
    if (!$signTool) {
        $sdk = Join-Path "${env:ProgramFiles(x86)}" 'Windows Kits\10\bin'
        $signTool = Get-ChildItem "$sdk\*\x64\signtool.exe" -File -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending | Select-Object -ExpandProperty FullName -First 1
    }
    if (!$signTool) { throw 'Install Windows SDK Signing Tools for Desktop Apps (signtool.exe).' }

    # One non-exportable signing key for this build only. Never install a trust root.
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=DevilCoders Jarvis Experimental (self-signed)' `
        -CertStoreLocation Cert:\CurrentUser\My -KeyAlgorithm RSA -KeyLength 3072 `
        -Provider 'Microsoft Software Key Storage Provider' -KeyExportPolicy NonExportable `
        -HashAlgorithm SHA256 -NotAfter (Get-Date).AddYears(2)
    $thumb = $cert.Thumbprint
    $pem = [Convert]::ToBase64String($cert.RawData, [Base64FormattingOptions]::InsertLineBreaks)
    @('-----BEGIN CERTIFICATE-----', $pem, '-----END CERTIFICATE-----') |
        Set-Content -Encoding Ascii release\Jarvis-windows.pem
    foreach ($binary in @('Jarvis.exe', 'resources\service\service.exe')) {
        & $signTool sign /fd SHA256 /sha1 $thumb "release\Jarvis-win32-x64\$binary"
        if ($LASTEXITCODE) { throw "Authenticode signing failed for $binary" }
    }
    # Inno Setup replaces $q with quotes and $f with the quoted path to sign.
    $command = '/Sjarvis=$q{0}$q sign /fd SHA256 /sha1 {1} $f' -f $signTool, $thumb
    & $compiler /Qp "/DAppVersion=$version" $command scripts/windows.iss
    if ($LASTEXITCODE) { throw 'Installer creation failed' }
    # Keep dot directories such as the speech model cache in the portable distribution.
    $archive = Join-Path $PWD 'release\Jarvis-windows-x64.zip'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    if (Test-Path $archive) { Remove-Item -LiteralPath $archive }
    [IO.Compression.ZipFile]::CreateFromDirectory(
        (Resolve-Path release\Jarvis-win32-x64).Path, $archive,
        [IO.Compression.CompressionLevel]::Fastest, $true)

    # Detached signatures let users verify the exact download before unpacking.
    $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
    $sha256 = [Security.Cryptography.HashAlgorithmName]::SHA256
    $padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
    foreach ($path in @($archive, (Resolve-Path release\Jarvis-Setup-x64.exe).Path)) {
        $stream = [IO.File]::OpenRead($path)
        try {
            $signature = $rsa.SignData($stream, $sha256, $padding)
            $stream.Position = 0
            if (!$rsa.VerifyData($stream, $signature, $sha256, $padding)) {
                throw "Detached signature verification failed for $path"
            }
            [IO.File]::WriteAllBytes("$path.sig", $signature)
        } finally {
            $stream.Dispose()
        }
    }
} finally {
    if ($rsa) { $rsa.Dispose() }
    if ($cert) { Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey -Force }
    Pop-Location
}
