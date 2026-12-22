#requires -Version 7.2
param([switch]$Cloud,[switch]$Stop,[switch]$Build,[switch]$Test,[ValidateSet("reader","librarian")][string]$CopyPassword)
$ErrorActionPreference='Stop'
$folder=Join-Path $env:LOCALAPPDATA 'BibliouchetPortal'
if($Cloud){
 if(!$CopyPassword){throw "Укажите -CopyPassword reader или -CopyPassword librarian"}
 $folder=Join-Path $env:LOCALAPPDATA 'BibliouchetVercel'
}
if($CopyPassword -and !(Test-Path (Join-Path $folder "$CopyPassword.xml"))){throw "Сохранённый пароль этой роли на компьютере не найден"}
New-Item $folder -ItemType Directory -Force | Out-Null
function Get-PortalKey($name){
 $file=Join-Path $folder "$name.xml"
 if(!(Test-Path $file)){
  $secret=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(20))
  [pscredential]::new($name,(ConvertTo-SecureString $secret -AsPlainText -Force))|Export-Clixml $file
 }
 (Import-Clixml $file).GetNetworkCredential().Password
}
if($CopyPassword){Get-PortalKey $CopyPassword | Set-Clipboard; Write-Host "Пароль скопирован для $CopyPassword";return}
function Invoke-PortalCompose {
 docker compose -p bibliouchet-portal @args
 if($LASTEXITCODE){throw 'Ошибка Compose. Проверьте Docker Desktop и порт 3000.'}
}
$old=@{}
Push-Location $PSScriptRoot
try{
 foreach($k in 'POSTGRES_PASSWORD','JWT_SECRET','DEMO','USER_PASSWORD'){$old[$k]=[Environment]::GetEnvironmentVariable($k)}
 $env:POSTGRES_PASSWORD=Get-PortalKey postgres
 $env:JWT_SECRET=Get-PortalKey jwt
 $env:DEMO='true'
 if($Stop){Invoke-PortalCompose down;return}
 Invoke-PortalCompose up -d --wait db
 if($Build){Invoke-PortalCompose build api}
 if($Test){Invoke-PortalCompose run --rm -T api npm test;Invoke-PortalCompose run --rm -T api node tests/reservations.mjs;return}
 Invoke-PortalCompose run --rm -T api npm run migrate
 # Нулевая история выдач допустима и в заполненной библиотеке.
 $empty=Invoke-PortalCompose exec -T db psql -U biblio -d biblioweb -Atc 'select not exists(select 1 from book) and not exists(select 1 from reader)'
 if($empty -eq 't'){Invoke-PortalCompose run --rm -T api npm run demo}
 foreach($role in 'reader','librarian'){
  $n=Invoke-PortalCompose exec -T db psql -U biblio -d biblioweb -Atc "select count(*) from app_user where login='$role'"
  if($n -eq '0'){
   $env:USER_PASSWORD=Get-PortalKey $role
   Invoke-PortalCompose run --rm -T -e USER_PASSWORD api node dist/main.js user $role $role $role R0001
  }
 }
 # The portal uses real dates. Only the historical fixtures use the demo clock.
 $env:DEMO='false'
 Invoke-PortalCompose up -d api
 Write-Host 'Каталог http://127.0.0.1:3000/site/'
}finally{
 foreach($key in $old.Keys){[Environment]::SetEnvironmentVariable($key,$old[$key])}
 Pop-Location
}
