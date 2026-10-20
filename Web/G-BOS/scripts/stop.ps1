[CmdletBinding(SupportsShouldProcess=$true)]
param([ValidateSet('backend','frontend','dependencies')][string]$Component = 'backend')
$ErrorActionPreference = 'Stop'
$siteRoot = Split-Path -Parent $PSScriptRoot
if ($Component -eq 'dependencies') {
    if ($PSCmdlet.ShouldProcess('gbos-dev containers (volumes retained)', 'Stop')) {
        & docker compose -f (Join-Path $siteRoot 'backend/dev/compose.yml') stop
        if ($LASTEXITCODE -ne 0) { throw 'G-BOS dependency stop failed' }
    }
    return
}
$port = if ($Component -eq 'backend') { 8081 } else { 5174 }
$owners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
if (-not $owners.Count) { Write-Output "G-BOS $Component already stopped"; return }
foreach ($ownerId in $owners) {
    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId=$ownerId"
    $isGbos = if ($Component -eq 'backend') {
        $processInfo.Name -eq 'java.exe' -and ($processInfo.CommandLine -match 'gbos-admin[/\\]target[/\\]gbos-admin\.jar')
    } else {
        $processInfo.Name -eq 'node.exe' -and ($processInfo.CommandLine -match '[/\\]Web[/\\]G-BOS[/\\]frontend[/\\]') -and ($processInfo.CommandLine -match 'vite')
    }
    if (-not $isGbos) { throw "Port $port owner is not the expected tool-started G-BOS $Component; use its own IDE/terminal Stop" }
    if ($PSCmdlet.ShouldProcess("G-BOS $Component PID $ownerId on port $port", 'Stop')) {
        Stop-Process -Id $ownerId
    }
}
