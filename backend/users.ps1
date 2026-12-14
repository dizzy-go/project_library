param([switch]$Docker)
$ErrorActionPreference='Stop'
foreach($role in 'admin','head','librarian'){
 $pass=Read-Host "Password for $role (10-128 characters)" -AsSecureString
 try{
  $env:USER_PASSWORD=[Net.NetworkCredential]::new('', $pass).Password
  if($Docker){docker compose run --rm -e USER_PASSWORD api node dist/main.js user $role $role $role}
  else {node dist/main.js user $role $role $role}
  if($LASTEXITCODE){throw "Cannot create $role"}
 }finally{Remove-Item Env:USER_PASSWORD}
}
