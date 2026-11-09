$ErrorActionPreference = 'Stop'
$webRoot = Split-Path -Parent $PSScriptRoot
$config = Get-Content -LiteralPath (Join-Path $webRoot '.local/backend-launch.json') -Raw | ConvertFrom-Json

# 只启动归并后的本项目依赖，不创建或迁移数据库。
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $webRoot '../../..')).Path
& docker compose -f (Join-Path $projectRoot 'deploy/local/compose.yml') up -d --wait
if ($LASTEXITCODE -ne 0) { throw '请检查 Docker Desktop 和 deploy/local 私有运行配置。' }

# 将8084交给IDEA，只停止本项目记录的后台JAR，不关闭未知进程或IDEA实例。
$listener = Get-NetTCPConnection -State Listen -LocalPort $config.port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $recordedId = [int](Get-Content -LiteralPath (Join-Path $webRoot '.local/backend.pid'))
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$recordedId"
    if ($listener.OwningProcess -ne $recordedId -or ($process.CommandLine -replace '\\','/') -notlike '*G-BOS 2.0/web/.local/backend.jar*') {
        throw '后端端口由其他实例占用，请在对应IDEA或终端中停止后再启动。'
    }
    Stop-Process -Id $recordedId
    Wait-Process -Id $recordedId -Timeout 15 -ErrorAction SilentlyContinue
}
Write-Output '依赖已就绪。现在在IDEA选择 G-BOS 2.0 - Local，点击Run或Debug。'
