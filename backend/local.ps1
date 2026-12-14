param([switch]$Stop)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$bin=(Resolve-Path node_modules/@embedded-postgres/windows-x64/native/bin).Path
$dir='C:\BiblioWeb16'
$source=Split-Path $bin
$bin="$dir/native/bin"
if($Stop){ & "$bin/pg_ctl.exe" stop -D "$dir/db" -m fast; exit $LASTEXITCODE }
function New-BiblioSecret {
 $bytes=New-Object byte[] 32
 [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
 [BitConverter]::ToString($bytes).Replace('-','')
}
if(!(Test-Path "$dir/db/PG_VERSION")){
 if((Test-Path .env) -or (Test-Path $dir)){throw 'Existing configuration. Check manually.'}
 New-Item -ItemType Directory $dir | Out-Null
 icacls $dir /inheritance:r /grant:r "$([Security.Principal.WindowsIdentity]::GetCurrent().Name):(OI)(CI)F" | Out-Null
 if($LASTEXITCODE){throw 'ACL'}
 Copy-Item -LiteralPath $source -Destination "$dir/native" -Recurse
 $pwdDb=New-BiblioSecret
 [IO.File]::WriteAllText("$dir/pw",$pwdDb)
 try {
 & "$bin/initdb.exe" -D "$dir/db" -U biblio -A scram-sha-256 "--pwfile=$dir/pw" -E UTF8 --locale=C
 if($LASTEXITCODE){throw 'initdb failed'}
 } finally {Remove-Item -LiteralPath "$dir/pw"}
 "DATABASE_URL=postgres://biblio:$pwdDb@127.0.0.1:55438/biblioweb","JWT_SECRET=$(New-BiblioSecret)","DEMO=true" | Set-Content .env -Encoding ascii
}
& "$bin/pg_ctl.exe" status -D "$dir/db" | Out-Null
if($LASTEXITCODE){
 & "$bin/pg_ctl.exe" start -D "$dir/db" -l "$dir/server.log" -o "-h 127.0.0.1 -p 55438" -w
 if($LASTEXITCODE){throw 'start failed'}
}
node --input-type=module -e "import 'dotenv/config';import pg from 'pg';const c=new pg.Client({connectionString:process.env.DATABASE_URL.replace(/biblioweb$/, 'postgres')}); await c.connect();if(!(await c.query('select 1 from pg_database where datname=\'biblioweb\'')).rowCount)await c.query('create database biblioweb');await c.end()"
