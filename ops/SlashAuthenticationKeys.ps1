[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$VaultPath,
    [switch]$Provision,
    [switch]$Export
)

$ErrorActionPreference = 'Stop'
if ($Provision -eq $Export) { throw 'Select either Provision or Export.' }
Add-Type -AssemblyName System.Security
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser

if ($Provision) {
    $parent = Split-Path -Parent ([IO.Path]::GetFullPath($VaultPath))
    if (!(Test-Path -LiteralPath $parent -PathType Container)) { throw 'Create the restricted vault directory first.' }
    $bytes = New-Object byte[] 64
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
        $protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $scope)
        $file = [IO.File]::Open($VaultPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $file.Write($protected, 0, $protected.Length); $file.Flush($true) }
        finally { $file.Dispose() }
    } finally {
        $rng.Dispose()
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
    return
}

$bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($VaultPath), $null, $scope)
try {
    if ($bytes.Length -ne 64) { throw 'The protected authentication key pair is invalid.' }
    $env:JWT_SECRET = [BitConverter]::ToString($bytes, 0, 32).Replace('-', '').ToLowerInvariant()
    $env:OTP_HMAC_SECRET = [BitConverter]::ToString($bytes, 32, 32).Replace('-', '').ToLowerInvariant()
} finally { [Array]::Clear($bytes, 0, $bytes.Length) }
