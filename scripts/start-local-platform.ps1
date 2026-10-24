param([ValidateSet('backend','frontend','dependencies')][string]$Component = 'backend', [switch]$Lan)
$ErrorActionPreference = 'Stop'
if ($Lan -and $Component -ne 'frontend') { throw '-Lan applies only to frontend; keep backend and dependencies local.' }
$projectRoot = Split-Path -Parent $PSScriptRoot
if ($Component -eq 'dependencies') {
    & docker compose -f (Join-Path $projectRoot 'Web/backend/dev/compose.yml') up -d --wait --wait-timeout 180
    if ($LASTEXITCODE -ne 0) { throw 'Dependency startup failed' }
    exit
}
if ($Component -eq 'frontend') {
    Set-Location (Join-Path $projectRoot 'Web/frontend')
    if ($Lan) { & npm.cmd run dev -- --host 0.0.0.0 --strictPort }
    else { & npm.cmd run dev }
    exit $LASTEXITCODE
}
$envFile = Join-Path $projectRoot '.local/platform/backend.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Prepare local platform configuration first.' }
foreach ($line in [IO.File]::ReadAllLines($envFile)) {
    if ($line -match '^([A-Z0-9_]+)=(.*)$') { [Environment]::SetEnvironmentVariable($Matches[1],$Matches[2],'Process') }
}
$env:SPRING_DATASOURCE_DYNAMIC_P6SPY = 'false'
$env:SERVER_ADDRESS = '127.0.0.1'
$jdkPath = [Environment]::GetEnvironmentVariable('JAVA_HOME','User')
if (-not $jdkPath) { $jdkPath = $env:JAVA_HOME }
Set-Location (Join-Path $projectRoot 'Web/backend')
& (Join-Path $jdkPath 'bin/java.exe') -Xms128m -Xmx512m '-Dfile.encoding=UTF-8' '-Dsun.stdout.encoding=UTF-8' '-Dsun.stderr.encoding=UTF-8' -jar ruoyi-admin/target/ruoyi-admin.jar --spring.profiles.active=dev
exit $LASTEXITCODE
