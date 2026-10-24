param([ValidateSet('backend','frontend','dependencies')][string]$Component = 'backend', [switch]$Lan)
$ErrorActionPreference = 'Stop'
if ($Lan -and $Component -ne 'frontend') { throw '-Lan applies only to frontend; keep backend and dependencies local.' }
$siteRoot = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent (Split-Path -Parent $siteRoot)
$compose = Join-Path $siteRoot 'backend/dev/compose.yml'
if ($Component -eq 'dependencies') {
    & docker compose -f $compose up -d --wait --wait-timeout 180
    if ($LASTEXITCODE -ne 0) { throw 'G-BOS dependency startup failed' }
    exit
}
if ($Component -eq 'frontend') {
    Set-Location (Join-Path $siteRoot 'frontend')
    if ($Lan) { & npm.cmd run dev -- --host 0.0.0.0 --strictPort }
    else { & npm.cmd run dev }
    exit $LASTEXITCODE
}
$envFile = Join-Path $repoRoot '.local/gbos/backend.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Run G-BOS scripts/prepare.py first' }
if (Get-NetTCPConnection -LocalPort 8081 -State Listen -ErrorAction SilentlyContinue) { throw 'Port 8081 in use; stop its G-BOS owner before starting another backend' }
& docker compose -f $compose up -d --wait --wait-timeout 180
if ($LASTEXITCODE -ne 0) { throw 'G-BOS dependencies not ready' }
foreach ($line in [IO.File]::ReadAllLines($envFile)) {
    if ($line -match '^([A-Z0-9_]+)=(.*)$') { [Environment]::SetEnvironmentVariable($Matches[1],$Matches[2],'Process') }
}
$jdkPath = [Environment]::GetEnvironmentVariable('JAVA_HOME','User')
if (-not $jdkPath) { $jdkPath = $env:JAVA_HOME }
if (-not $jdkPath) { throw 'Configure JDK 21 JAVA_HOME' }
Set-Location (Join-Path $siteRoot 'backend')
if (-not (Test-Path -LiteralPath 'gbos-admin/target/gbos-admin.jar')) { throw 'Build G-BOS backend first' }
& (Join-Path $jdkPath 'bin/java.exe') -Xms128m -Xmx512m '-Dfile.encoding=UTF-8' '-Dsun.stdout.encoding=UTF-8' '-Dsun.stderr.encoding=UTF-8' -jar gbos-admin/target/gbos-admin.jar --spring.profiles.active=dev
exit $LASTEXITCODE
