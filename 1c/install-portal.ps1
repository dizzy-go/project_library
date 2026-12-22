#requires -Version 7.2
param([switch]$Local, [string]$Platform="C:\Program Files (x86)\1cv8t\8.5.1.1150\bin\1cv8t.exe")
$ErrorActionPreference="Stop"
$root=Join-Path $env:LOCALAPPDATA 'BibliouchetPortal'
$folder=if($Local){'Sync1CDocker'}else{'Sync1C'}
$base=Join-Path $root $folder
$list=Join-Path $env:APPDATA '1C\1CEStartt\ibases.v8i'
$release=(Resolve-Path "$PSScriptRoot/../docs/release/portal/BiblioUchet-Portal.dt").Path
$name=if($Local){'БиблиоУчёт — синхронизация Docker'}else{'БиблиоУчёт — синхронизация'}
if(!(Test-Path $Platform)){throw "Укажите путь к 1cv8t.exe параметром -Platform"}
if(Get-Process 1cv8st -ErrorAction SilentlyContinue){throw 'Закройте окно выбора базы учебной 1С и повторите запуск.'}
New-Item $root -ItemType Directory -Force | Out-Null
function Invoke-Portal1C([string]$Step,[string]$Options){
 $log=Join-Path $root "$Step.log"
 $process=Start-Process -FilePath $Platform -ArgumentList "$Options /Out `"$log`" /DisableStartupDialogs /DisableStartupMessages" -WindowStyle Hidden -PassThru
 if(!$process.WaitForExit(150000) -or $process.ExitCode -ne 0){throw "Ошибка 1С. См. $log"}
}
if(!(Test-Path $base)){
 $temp=Join-Path $root ('restore-'+[guid]::NewGuid())
 Invoke-Portal1C 'create' "CREATEINFOBASE File=`"$temp`""
 Invoke-Portal1C 'restore' "DESIGNER /F `"$temp`" /RestoreIB `"$release`""
 Rename-Item -LiteralPath $temp -NewName $folder
}
if(!(Test-Path "$base/1Cv8.1CD")){throw "Проверьте папку $base"}
New-Item (Split-Path $list) -ItemType Directory -Force|Out-Null
$old=''
if(Test-Path $list){
 $old=[IO.File]::ReadAllText($list)
 if($old.Contains($base)){Write-Host "База уже подключена. $base";return}
 if($old.Contains("[$name]")){throw "Такое имя уже занято. $list"}
 Copy-Item -LiteralPath $list -Destination (Join-Path $root ("ibases-"+[guid]::NewGuid()+".bak"))
}
$lines=@("[$name]", "Connect=File=`"$base`";","ID=$([guid]::NewGuid())",'OrderInList=49152','Folder=/','OrderInTree=49152','External=0','App=Auto','WA=1','')
$prefix=if($old -and !$old.EndsWith("`n")){"`r`n"}else{""}
[IO.File]::AppendAllText($list,$prefix+($lines -join "`r`n"),[Text.UTF8Encoding]::new($true))
Write-Host "Добавлена база $name"
