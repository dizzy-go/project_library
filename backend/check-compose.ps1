# Requires PowerShell 7. Uses only one-off API containers, without published ports.
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
$project = 'biblio-check-' + [guid]::NewGuid().ToString('N')
$blank = New-TemporaryFile
$created = $false
$saved = @{}
function Invoke-BiblioCompose([string[]]$CommandArgs, [int]$Seconds = 600) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = (Get-Command docker.exe).Source
    $start.WorkingDirectory = $PSScriptRoot
    $start.UseShellExecute = $false
    foreach ($arg in (@('--context','desktop-linux','compose','--env-file',$blank.FullName,
                         '-p',$project,'-f','compose.yaml') + $CommandArgs)) {
        $start.ArgumentList.Add($arg)
    }
    $proc = [Diagnostics.Process]::Start($start)
    try {
        if (!$proc.WaitForExit($Seconds * 1000)) {
            $proc.Kill($true)
            throw "Docker Desktop timeout during $CommandArgs"
        }
        if ($proc.ExitCode) { throw "Compose failed during $CommandArgs" }
    } finally { $proc.Dispose() }
}
try {
    foreach ($key in 'JWT_SECRET','POSTGRES_PASSWORD','DEMO') {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key)
        $value = if ($key -eq 'DEMO') { 'true' } else { [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }
        [Environment]::SetEnvironmentVariable($key,$value)
    }
    Invoke-BiblioCompose @('config','-q') 30
    Write-Host "Compose configuration OK ($project)"
    Invoke-BiblioCompose @('build','api')
    $created = $true
    Invoke-BiblioCompose @('up','-d','--wait','db')
    Invoke-BiblioCompose @('exec','-T','db','psql','-U','biblio','-d','biblioweb','-Atc','show server_version')
    $run = @('run','--rm','--no-deps','-T','api')
    Invoke-BiblioCompose ($run + @('node','--version'))
    Invoke-BiblioCompose ($run + @('npm','run','migrate'))
    Invoke-BiblioCompose ($run + @('npm','run','demo'))
    Invoke-BiblioCompose ($run + @('npm','test'))
} finally {
    try {
        if ($created) { Invoke-BiblioCompose @('down','--volumes','--rmi','local') 90 }
    } finally {
        foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key,$saved[$key]) }
        Remove-Item -LiteralPath $blank.FullName
        Pop-Location
    }
}
