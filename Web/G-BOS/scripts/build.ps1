param([string]$Maven = 'mvn.cmd')
$ErrorActionPreference = 'Stop'
$siteRoot = Split-Path -Parent $PSScriptRoot
$jdkPath = [Environment]::GetEnvironmentVariable('JAVA_HOME','User')
if ($jdkPath) { $env:JAVA_HOME = $jdkPath }
Set-Location (Join-Path $siteRoot 'backend')
& $Maven -B -ntp -f gbos-common/gbos-common-bom/pom.xml -DskipTests install
if ($LASTEXITCODE -ne 0) { throw 'G-BOS BOM install failed' }
& $Maven -B -ntp -pl gbos-admin -am -DskipTests install
if ($LASTEXITCODE -ne 0) { throw 'G-BOS backend build failed' }
Set-Location (Join-Path $siteRoot 'frontend')
& npm.cmd ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'G-BOS frontend dependencies failed' }
& npm.cmd run build:prod
if ($LASTEXITCODE -ne 0) { throw 'G-BOS frontend build failed' }
