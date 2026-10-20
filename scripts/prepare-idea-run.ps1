param([ValidateRange(10,600)][int]$TimeoutSeconds = 180)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$composeFile = Join-Path $projectRoot 'Web/backend/dev/compose.yml'
if (-not (Test-Path -LiteralPath (Join-Path $projectRoot '.local/platform/backend.env'))) {
    throw 'Prepare the local platform credentials first.'
}
# Both health checks authenticate using files; never print credentials.
& docker compose -f $composeFile up -d --wait --wait-timeout $TimeoutSeconds
if ($LASTEXITCODE -ne 0) { throw 'MySQL/Redis are not healthy. Do not start IDEA yet.' }

foreach ($port in @(13306,16379)) {
    $connection = [Net.Sockets.TcpClient]::new()
    try {
        $pending = $connection.ConnectAsync('127.0.0.1',$port)
        if (-not $pending.Wait(5000) -or -not $connection.Connected) {
            throw "Local dependency port $port is unavailable."
        }
        if ($port -eq 13306) {
            # Check the MySQL greeting too: a Docker port proxy can accept TCP
            # while mysqld is still starting, then close without a handshake.
            $stream = $connection.GetStream()
            $stream.ReadTimeout = 5000
            $header = [byte[]]::new(4)
            $offset = 0
            while ($offset -lt 4) {
                $count = $stream.Read($header,$offset,4-$offset)
                if ($count -eq 0) { throw 'MySQL closed before sending its greeting.' }
                $offset += $count
            }
            $protocol = $stream.ReadByte()
            if ($protocol -ne 10) { throw 'Expected a MySQL protocol greeting on port 13306.' }
        }
    } finally { $connection.Dispose() }
}

# Stops only a recorded instance with matching name and creation time.
# It never stops an unrecognized application or dependency container.
& (Join-Path $PSScriptRoot 'stop-local-platform.ps1') -Component backend
$listener = Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    throw 'Port 8080 is still occupied. Stop the existing IDEA/backend instance before starting another.'
}
Write-Output 'IDEA_READY: MySQL/Redis healthy; MySQL greeting received; port 8080 free.'
Write-Output 'In IDEA choose Vehicle IoT - Dev, then Run or Debug. Keep Docker running.'
