# Verify a download with the release's public certificate, without changing trust stores.
param(
    [Parameter(Mandatory)][string]$File,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$Fingerprint
)
$ErrorActionPreference = 'Stop'
$path = (Resolve-Path -LiteralPath $File).Path
$pem = Join-Path (Split-Path -Parent $path) 'Jarvis-windows.pem'
$cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new($pem)
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $actual = [BitConverter]::ToString($sha.ComputeHash($cert.RawData)).Replace('-', '')
    if ($actual -ne $Fingerprint) { throw 'Unexpected signing certificate.' }
    $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($cert)
    $stream = [IO.File]::OpenRead($path)
    try {
        $signature = [IO.File]::ReadAllBytes("$path.sig")
        $ok = $rsa.VerifyData($stream, $signature, [Security.Cryptography.HashAlgorithmName]::SHA256,
            [Security.Cryptography.RSASignaturePadding]::Pkcs1)
        if (!$ok) { throw 'Invalid download signature.' }
        Write-Output "Verified $path"
    } finally {
        $stream.Dispose()
        $rsa.Dispose()
    }
} finally {
    $cert.Dispose()
    $sha.Dispose()
}
