
function Get-SlashDevelopmentRuntime {
    param([string]$Repository, [string]$Mode)

    Push-Location -LiteralPath $Repository
    try {
        $reader = @"
const fs = require('node:fs');
const envFile = '.env';
const local = fs.existsSync(envFile) ? require('dotenv').parse(fs.readFileSync(envFile)) : {};
const config = { ...local, ...process.env };
console.log(JSON.stringify({
  port: config.PORT || '5000',
  host: config.HOST || '127.0.0.1',
  production: config.NODE_ENV === 'production',
  disposableDatabase: /^(localhost|127\.0\.0\.1)$/.test(config.DB_HOST || '127.0.0.1') &&
    /^(?:3306)?$/.test(config.DB_PORT || '') &&
    /^slash_legacy_test_[a-z0-9_]+$/.test(config.DB_NAME || '') &&
    Boolean(config.DB_USER && config.DB_USER !== 'root' && config.DB_PASSWORD)
}));
"@
        $metadata = $reader | node.exe -
        if ($LASTEXITCODE -ne 0) { throw 'Could not read the local development runtime settings.' }
        $config = $metadata | ConvertFrom-Json
    } finally {
        Pop-Location
    }

    if ($config.production) { throw 'Use a development runtime for the Windows development launcher.' }
    if ($config.host -notin @('127.0.0.1', 'localhost')) { throw 'Development requires a loopback bind address.' }
    if ($config.port -notmatch '^[0-9]{1,5}$' -or [int]$config.port -lt 1 -or [int]$config.port -gt 65535) {
        throw 'Set a valid development port.'
    }
    $port = [int]$config.port
    $candidate = $Repository -match '(?:^|[\\/])scratch(?:[\\/]|$)' -or
        (Split-Path -Leaf $Repository) -match '(?:^|-)candidate(?:-|$)'
    if ($candidate -and ($port -in @(5000, 5173) -or !$config.disposableDatabase)) {
        throw 'Use a separate port and a guarded disposable database with dedicated credentials for a candidate checkout.'
    }

    $entry = Join-Path $Repository 'dist/main.js'
    if ($Mode -eq 'Stable') {
        $buildVerifier = Join-Path $PSScriptRoot 'slash-development-build.cjs'
        & node.exe $buildVerifier verify
        if ($LASTEXITCODE -ne 0) { throw 'Stable mode requires a current local build. Rebuild with npm.cmd run build.' }
        if (!(Test-Path -LiteralPath $entry -PathType Leaf) -or
            ((Get-Item -LiteralPath $entry).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            ((Get-Item -LiteralPath (Split-Path -Parent $entry)).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Build the local checkout with npm.cmd run build before starting Stable mode.'
        }
        & node.exe --check $entry
        if ($LASTEXITCODE -ne 0) { throw 'The local compiled entry point failed its syntax check. Rebuild this checkout.' }
    }

    [pscustomobject]@{ Port = $port; Entry = $entry }
}

function Lock-SlashDevelopmentPort {
    param([int]$Port)

    $lock = [System.Threading.Mutex]::new($false, "Local\SlashCRM.Development.Port.$Port")
    $acquired = $false
    try {
        try { $acquired = $lock.WaitOne(0) }
        catch [System.Threading.AbandonedMutexException] { $acquired = $true }
        if (!$acquired -or (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)) {
            throw "Port $Port is already owned by a running application or launcher."
        }
        return $lock
    } catch {
        if ($acquired) { $lock.ReleaseMutex() }
        $lock.Dispose()
        throw
    }
}
