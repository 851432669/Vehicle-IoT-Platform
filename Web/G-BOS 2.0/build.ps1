param([string]$MavenRepository, [switch]$SkipTests)
$ErrorActionPreference = 'Stop'
$backendPath = Join-Path $PSScriptRoot 'backend'
$mavenArgs = @('-B', '-pl', 'gbos-admin', '-am', 'package', '-Dgroups=dev', '-Dmaven.test.skip=false')
$mavenArgs += "-DskipTests=$($SkipTests.IsPresent.ToString().ToLowerInvariant())"
if ($MavenRepository) { $mavenArgs += "-Dmaven.repo.local=$MavenRepository" }
Push-Location $backendPath
try { & mvn @mavenArgs; $buildExit = $LASTEXITCODE } finally { Pop-Location }
exit $buildExit
