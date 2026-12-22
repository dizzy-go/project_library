#requires -Version 7.2
param([string]$Platform="C:\Program Files (x86)\1cv8t\8.5.1.1150\bin\1cv8t.exe")
$ErrorActionPreference='Stop'
Add-Type -Path "$PSScriptRoot/../scripts/SyncHost.cs"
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
# Проверяем рабочий модуль запуска из поставки до подмены тестовым.
$ticket='WEB000000000002'
$loan=@{
    reservation_id=$null; external_loan_id='W0123456789abcdef012346'
    reader_id=$ticket; book_code='B0001'
    issue_date='2025-11-12'; due_date='2025-11-26'; return_date=$null
}
$packet=@{
    version=1
    readers=@(
        @{reader_id=$ticket; fio='Тестовый Читатель'; group_name='Без группы'; phone='+79000000002'; email='reader@example.org'}
        @{reader_id='TEST02'; fio='Читатель Второй'; group_name='Группа 01'; phone=$null; email=$null}
    )
    items=@($loan)
}
function Test-BackgroundExchange([string]$Step,[int]$Readers,[int]$Changes) {
    $folder=(New-Item -ItemType Directory "$work/$Step").FullName
    $packet | ConvertTo-Json -Depth 5 -Compress | Set-Content "$folder/snapshot.json" -Encoding utf8
    $options='ENTERPRISE /F "{0}" /C "library-sync={1}" /DisableStartupDialogs /DisableStartupMessages /DisableSplash' -f $base,$folder
    if ([SyncHost]::Import($Platform,$options) -ne 0) { throw "Ошибка фонового сеанса 1С на шаге $Step." }
    $result=Get-Content "$folder/result.txt" -Raw -Encoding utf8
    if (!$result.Contains("Добавлено читателей: $Readers. Обновлено выдач: $Changes.")) { throw $result }
}
Test-BackgroundExchange issue 2 1
$loan.return_date='2025-11-22'
Test-BackgroundExchange return 0 1
Test-BackgroundExchange replay 0 0
Invoke-SyncTestStep resetCopy "DESIGNER /F `"$base`" /RestoreIB `"$dump`""
Invoke-SyncTestStep load "DESIGNER /F `"$base`" /LoadConfigFromFiles `"$src`""
Invoke-SyncTestStep update "DESIGNER /F `"$base`" /UpdateDBCfg"
Invoke-SyncTestStep run "ENTERPRISE /F `"$base`" /C `"$work`""
$result=Get-Content "$work/result.txt" -Raw -Encoding utf8
if($result.Trim() -ne 'OK'){throw $result}
Write-Host 'OK. Фоновая загрузка, читатели, прямые выдачи и брони, сроки, возвраты, повтор, конфликты и разделение серверов.'
