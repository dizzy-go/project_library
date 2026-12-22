#requires -Version 7.2
param([string]$Platform="C:\Program Files (x86)\1cv8t\8.5.1.1150\bin\1cv8t.exe")
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$dump=(Resolve-Path "$root/docs/release/portal/BiblioUchet-Portal.dt").Path
$work=(New-Item -ItemType Directory "$root/build/sync-test-$([guid]::NewGuid())").FullName
$base="$work/db"
$src="$work/config"
Write-Host "Тестовая копия и протоколы в $work"
function Invoke-SyncTestStep([string]$Step,[string]$Options) {
    $log="$work/$Step.log"
    $process=Start-Process -FilePath $Platform -ArgumentList "$Options /Out `"$log`" /DisableStartupDialogs /DisableStartupMessages" -WindowStyle Hidden -PassThru
    if(!$process.WaitForExit(150000) -or $process.ExitCode -ne 0){throw "Ошибка 1С. См. $log"}
}
Copy-Item "$root/1c/config" $src -Recurse
Copy-Item "$PSScriptRoot/sync-test.bsl" "$src/Ext/ManagedApplicationModule.bsl"
Invoke-SyncTestStep create "CREATEINFOBASE File=`"$base`""
Invoke-SyncTestStep restore "DESIGNER /F `"$base`" /RestoreIB `"$dump`""
Invoke-SyncTestStep load "DESIGNER /F `"$base`" /LoadConfigFromFiles `"$src`""
Invoke-SyncTestStep update "DESIGNER /F `"$base`" /UpdateDBCfg"
Invoke-SyncTestStep run "ENTERPRISE /F `"$base`" /C `"$work`""
$result=Get-Content "$work/result.txt" -Raw -Encoding utf8
if($result.Trim() -ne 'OK'){throw $result}
Write-Host 'OK. Выдача, срок, возврат, повтор, конфликт и разделение серверов.'
