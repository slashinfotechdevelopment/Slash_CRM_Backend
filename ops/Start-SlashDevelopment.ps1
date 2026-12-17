[CmdletBinding()]
param(
    [switch]$InitializeSettingsKey,
    [switch]$CheckSettingsKey,
    [string]$AuthenticationVaultPath,
    [ValidateSet('Watch', 'Stable')][string]$Mode = 'Watch',
    [switch]$BuildIfNeeded
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repo '.env'
$hasEnvFile = Test-Path -LiteralPath $envFile -PathType Leaf
$vaultDirectory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'SlashCRM\Settings'
$vault = Join-Path $vaultDirectory 'development-dev-v1.dpapi'
$keyVersion = 'dev-v1'
$configuredVersion = [bool]$env:SLASH_SETTINGS_KEY_VERSION
$configuredKeys = [bool]$env:SLASH_SETTINGS_KEYS
if ($configuredVersion -ne $configuredKeys) { throw 'The existing Settings key environment is incomplete.' }
if ($configuredVersion -and $InitializeSettingsKey) { throw 'Existing external Settings keys are configured.' }

if (!$configuredVersion) {
    if ($hasEnvFile -and (Select-String -LiteralPath $envFile -Pattern '^\s*(SLASH_SETTINGS_KEY_VERSION|SLASH_SETTINGS_KEYS)\s*=' -Quiet)) {
        throw 'Existing Settings key configuration requires independent review.'
    }
    Add-Type -AssemblyName System.Security
    $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
    if ($InitializeSettingsKey -and !(Test-Path -LiteralPath $vault)) {
        [void][IO.Directory]::CreateDirectory($vaultDirectory)
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            $rng.GetBytes($bytes)
            $blob = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, $scope)
            $file = [IO.File]::Open($vault, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
            try { $file.Write($blob, 0, $blob.Length) } finally { $file.Dispose() }
        } finally {
            $rng.Dispose()
            [Array]::Clear($bytes, 0, $bytes.Length)
        }
    }
    if (!(Test-Path -LiteralPath $vault -PathType Leaf)) { throw 'No protected development Settings key is configured.' }
    $key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($vault), $null, $scope)
    try {
        if ($key.Length -ne 32) { throw 'The protected Settings key is invalid.' }
        if (!$CheckSettingsKey) {
            $env:SLASH_SETTINGS_KEY_VERSION = $keyVersion
            $encoded = [Convert]::ToBase64String($key)
            $env:SLASH_SETTINGS_KEYS = ConvertTo-Json -InputObject @{ $keyVersion = $encoded } -Compress
            $encoded = $null
        }
    } finally { [Array]::Clear($key, 0, $key.Length) }
}

if ($CheckSettingsKey) {
    Write-Output 'Development Settings key custody is available.'
    return
}

. (Join-Path $PSScriptRoot 'SlashDevelopmentRuntime.ps1')
$runtime = Get-SlashDevelopmentRuntime -Repository $repo

$externalSigning = [bool]$env:JWT_SECRET
$externalOtp = [bool]$env:OTP_HMAC_SECRET
if ($externalSigning -ne $externalOtp) { throw 'The existing authentication key environment is incomplete.' }
if (!$externalSigning) {
    if (!$AuthenticationVaultPath) {
        $AuthenticationVaultPath = Resolve-SlashDevelopmentAuthenticationVault
    }
    & (Join-Path $PSScriptRoot 'SlashAuthenticationKeys.ps1') -VaultPath $AuthenticationVaultPath -Export
}

$configureLocalOrigins = $null -eq $env:SLASH_CORS_TRUSTED_ORIGINS -and
    (!$hasEnvFile -or !(Select-String -LiteralPath $envFile -Pattern '^\s*SLASH_CORS_TRUSTED_ORIGINS\s*=' -Quiet))
if ($configureLocalOrigins -and $env:NODE_ENV -ne 'production') {
    $env:SLASH_CORS_TRUSTED_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
}

$previousHost = $env:HOST
$previousPort = $env:PORT
$portLock = $null
Push-Location -LiteralPath $repo
try {
    $portLock = Lock-SlashDevelopmentPort -Port $runtime.Port
    if ($Mode -eq 'Stable') {
        Assert-SlashDevelopmentStableBuild -Entry $runtime.Entry -BuildIfNeeded:$BuildIfNeeded
    }
    $env:HOST = '127.0.0.1'
    $env:PORT = [string]$runtime.Port
    Write-Output "Slash CRM development mode is $Mode on 127.0.0.1:$($runtime.Port)."
    if ($Mode -eq 'Stable') {
        & node.exe $runtime.Entry
    } else {
        & node.exe (Join-Path $repo 'node_modules/@nestjs/cli/bin/nest.js') start --watch
    }
    $serviceExit = $LASTEXITCODE
} finally {
    Pop-Location
    $env:HOST = $previousHost
    $env:PORT = $previousPort
    if ($portLock) { $portLock.ReleaseMutex(); $portLock.Dispose() }
    if ($configureLocalOrigins) { Remove-Item Env:SLASH_CORS_TRUSTED_ORIGINS -ErrorAction SilentlyContinue }
    if (!$configuredVersion) {
        Remove-Item Env:SLASH_SETTINGS_KEYS, Env:SLASH_SETTINGS_KEY_VERSION -ErrorAction SilentlyContinue
    }
    if (!$externalSigning) { Remove-Item Env:JWT_SECRET, Env:OTP_HMAC_SECRET -ErrorAction SilentlyContinue }
}
exit $serviceExit
