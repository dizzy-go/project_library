param([string]$Destination="$env:LOCALAPPDATA\BiblioBackups",[string]$Bin='C:\Program Files\PostgreSQL\18\bin',[string]$Restore)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$uri=[uri]((Get-Content .env | Where-Object { $_ -match '^DATABASE_URL=' }) -replace '^DATABASE_URL=','')
$env:PGHOST=$uri.Host
$env:PGPORT=$uri.Port
$env:PGUSER=$uri.UserInfo.Split(':')[0]
$env:PGPASSWORD=[uri]::UnescapeDataString($uri.UserInfo.Split(':',2)[1])
try {
 if($Restore){
  $db='biblio_restore_'+(Get-Date -Format yyyyMMddHHmmss)
  & "$Bin/createdb.exe" $db
  if($LASTEXITCODE){throw 'createdb failed'}
  # pg_restore 18 emits a session parameter that PostgreSQL 16 does not know.
  $sql=[IO.Path]::GetTempFileName()
  try {
   & "$Bin/pg_restore.exe" -f $sql $Restore
   if($LASTEXITCODE){throw 'archive read failed'}
   $text=[IO.File]::ReadAllText($sql)
   $text=[regex]::new('(?m)^SET transaction_timeout = 0;\r?$').Replace($text,'',1)
   [IO.File]::WriteAllText($sql,$text,[Text.UTF8Encoding]::new($false))
   & "$Bin/psql.exe" -X -q -1 -v ON_ERROR_STOP=1 -d $db -f $sql | Out-Null
   if($LASTEXITCODE){throw 'restore failed'}
   & "$Bin/psql.exe" -X -At -d $db -c 'select (select count(*) from book),(select count(*) from reader),(select count(*) from loan)'
  } finally {Remove-Item -LiteralPath $sql}
  if($LASTEXITCODE){throw 'restore failed'}
  Write-Output $db
 } else {
  New-Item -ItemType Directory -Force $Destination | Out-Null
  $file=Join-Path $Destination ((Get-Date -Format yyyyMMddHHmmss)+'.dump')
  & "$Bin/pg_dump.exe" -Fc -f $file $uri.AbsolutePath.TrimStart('/')
  if($LASTEXITCODE){throw 'dump failed'}
  Write-Output $file
 }
} finally { Remove-Item Env:PGPASSWORD }
