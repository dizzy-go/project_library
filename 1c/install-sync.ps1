#requires -Version 7.2
[CmdletBinding()]
param(
    [string]$Base="$env:LOCALAPPDATA\BibliouchetPortal\Sync1CDocker",
    [string]$Platform="C:\Program Files (x86)\1cv8t\8.5.1.1150\bin\1cv8t.exe",
    [switch]$Remove
)
$ErrorActionPreference='Stop'
$name='BiblioUchet-LocalSync'
$work=Join-Path $env:LOCALAPPDATA 'BibliouchetPortal\AutoSync'
$worker=Join-Path $work 'sync-local.ps1'
$hostPath="$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$current=Get-ScheduledTask -TaskPath '\' -TaskName $name -ErrorAction SilentlyContinue
if ($current) {
    if ($current.Actions.Count -ne 1 -or $current.Actions[0].Execute -ne $hostPath -or
        !$current.Actions[0].Arguments.Contains(' -File "'+$worker+'" ')) {
        throw 'Имя задания уже занято другой программой.'
    }
    if ($current.State -eq 'Running') { throw 'Дождитесь завершения текущего обмена.' }
}
if ($Remove) {
    if ($current) { Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false }
    return
}

$Base=(Resolve-Path -LiteralPath $Base).Path
$Platform=(Resolve-Path -LiteralPath $Platform).Path
$docker=(Get-Command docker.exe -CommandType Application | Select-Object -First 1).Source
if (!(Test-Path -LiteralPath (Join-Path $Base '1Cv8.1CD'))) { throw 'Укажите каталог локальной файловой базы 1С.' }
New-Item $work -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath "$PSScriptRoot/scripts/sync-local.ps1" -Destination $worker
$arguments='-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -Work "{1}" -Base "{2}" -Platform "{3}" -Docker "{4}"' -f $worker,$work,$Base,$Platform,$docker
$action=New-ScheduledTaskAction -Execute $hostPath -Argument $arguments
$trigger=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 4)
Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force -Description 'Локальный обмен читателями, выдачами и возвратами между Docker и 1С' | Out-Null
Start-ScheduledTask -TaskName $name -TaskPath '\'
Write-Host "Запущено задание $name. Журнал последней попытки хранится в $work\status.json."
