#requires -Version 5.1
# Runs under the signed-in Windows user. No credentials in arguments or logs.
param(
    [Parameter(Mandatory)][string]$Base,
    [Parameter(Mandatory)][string]$Platform,
    [Parameter(Mandatory)][string]$Work,
    [string]$Docker="$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe",
    [ValidatePattern('^[a-z0-9-]+$')][string]$Container='bibliouchet-portal-api-1',
    [switch]$Force
)
$ErrorActionPreference='Stop'
$utf8=New-Object System.Text.UTF8Encoding($false)
$inputPath=Join-Path $work 'snapshot.json'
$outputPath=Join-Path $work 'result.txt'
$statePath=Join-Path $work 'last-success.txt'
function Save-SyncStatus([string]$Stage,[string]$Result='') {
    $record=[ordered]@{at=[datetime]::Now.ToString('o');stage=$Stage;result=$Result}
    [IO.File]::WriteAllText((Join-Path $work 'status.json'),($record | ConvertTo-Json -Compress),$utf8)
}
function Read-LocalSnapshot {
    $start=New-Object Diagnostics.ProcessStartInfo
    $start.FileName=$Docker
    $start.Arguments="-H npipe:////./pipe/dockerDesktopLinuxEngine exec $Container node dist/main.js sync-local"
    $start.UseShellExecute=$false
    $start.CreateNoWindow=$true
    $start.RedirectStandardOutput=$true
    $start.StandardOutputEncoding=$utf8
    $start.RedirectStandardError=$true
    $process=[Diagnostics.Process]::Start($start)
    try {
        $text=$process.StandardOutput.ReadToEndAsync()
        $errors=$process.StandardError.ReadToEndAsync()
        if (!$process.WaitForExit(20000)) { $process.Kill(); throw 'Timeout' }
        if ($process.ExitCode -ne 0) { throw 'Docker error' }
        return $text.Result
    } finally { $process.Dispose() }
}
function Start-LocalExchange {
    $script:stage='configuration'
    $file=Join-Path $Base '1Cv8.1CD'
    if (!(Test-Path -LiteralPath $file) -or !(Test-Path -LiteralPath $Platform)) { throw 'Missing 1C' }
    $script:stage='docker'
    $text=Read-LocalSnapshot
    $script:stage='snapshot'
    $data=$text | ConvertFrom-Json
    if ($data.version -ne 1 -or $data.items -isnot [array] -or $data.readers -isnot [array]) { throw 'Invalid snapshot' }
    $digest=[Security.Cryptography.SHA256]::Create()
    try { $hash=[Convert]::ToBase64String($digest.ComputeHash($utf8.GetBytes($Base+'|'+$text))) }
    finally { $digest.Dispose() }
    # Periodically replay even unchanged data to reconcile after a local restore.
    if (!$Force -and (Test-Path $statePath) -and (Get-Item $statePath).LastWriteTime -gt (Get-Date).AddDays(-1) -and [IO.File]::ReadAllText($statePath) -eq $hash) {
        Save-SyncStatus 'unchanged'
        return
    }
    $script:stage='1c'
    [IO.File]::WriteAllText($inputPath,$text,$utf8)
    $arguments='ENTERPRISE /F "{0}" /C "library-sync={1}" /DisableStartupDialogs /DisableStartupMessages /DisableSplash' -f $Base,$work
    $hostPath=Join-Path $PSScriptRoot 'SyncHost.exe'
    if (Test-Path -LiteralPath $hostPath) {
        [void][Reflection.Assembly]::LoadFrom($hostPath)
    } else {
        # Manual run from the source tree, without installing a scheduled task.
        Add-Type -Path (Join-Path $PSScriptRoot 'SyncHost.cs')
    }
    if ([SyncHost]::Import($Platform,$arguments) -ne 0 -or !(Test-Path $outputPath)) { throw 'No confirmation' }
    $message=[IO.File]::ReadAllText($outputPath).Trim()
    if (!$message.StartsWith('OK ')) {
        if ($message -eq 'CONFLICT') { $script:stage='conflict' }
        throw 'Import failed'
    }
    [IO.File]::WriteAllText($statePath,$hash,$utf8)
    Save-SyncStatus 'applied' $message
}

try { $lock=[IO.File]::Open((Join-Path $work 'running.lock'),'OpenOrCreate','Write','None') }
catch [IO.IOException] { exit 2 }
$stage='start'
try {
    [IO.File]::Delete($inputPath)
    [IO.File]::Delete($outputPath)
    Start-LocalExchange
} catch {
    Save-SyncStatus $stage 'failed'
    exit 1
} finally {
    [IO.File]::Delete($inputPath)
    [IO.File]::Delete($outputPath)
    $lock.Dispose()
}
