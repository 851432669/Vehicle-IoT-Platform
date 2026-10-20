param([ValidateSet('backend','frontend','all')][string]$Component = 'all', [switch]$Dependencies)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$recordPath = Join-Path $projectRoot '.local/platform/processes.json'
if (Test-Path -LiteralPath $recordPath) {
    $records = @(Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json)
    foreach ($record in $records) {
        if ($Component -ne 'all' -and $record.component -ne $Component) { continue }
        $process = Get-Process -Id $record.pid -ErrorAction SilentlyContinue
        if (-not $process) { continue }
        # PowerShell 7 deserializes ISO JSON dates as DateTime; compare instants,
        # not a formatted string with an implicitly culture-formatted date.
        $recordedStart = ([DateTime]$record.startTimeUtc).ToUniversalTime()
        if ($process.ProcessName -ne $record.name -or $process.StartTime.ToUniversalTime().Ticks -ne $recordedStart.Ticks) {
            throw 'Process identity changed; refusing to stop an unrelated process.'
        }
        Stop-Process -Id $process.Id
        Write-Output ($record.component + ' stopped')
    }
} else {
    Write-Output 'No managed process record; stop a manually started app from its own terminal or IDEA.'
}
if ($Dependencies) {
    & docker compose -f (Join-Path $projectRoot 'Web/backend/dev/compose.yml') stop
    if ($LASTEXITCODE -ne 0) { throw 'Dependency stop failed' }
}
