param()
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$web=Join-Path $root 'Web/G-BOS 2.0/web'
# 先恢复同一组数据库，再复用现有后端和网页，避免重复启动实例。
& docker compose -f (Join-Path $root 'deploy/local/compose.yml') up -d --wait
if($LASTEXITCODE -ne 0){throw 'G-BOS 数据库未就绪，请检查 Docker Desktop。'}
Push-Location $web
try {
    & node --input-type=module -e "import{ensureBackend}from'./scripts/backend-runtime.mjs';await ensureBackend(process.cwd())"
    if($LASTEXITCODE -ne 0){throw '后端未启动，请检查 web/.local/backend.log。'}
    if(-not (Get-NetTCPConnection -State Listen -LocalPort 5175 -ErrorAction SilentlyContinue)){
        & npm run start:background
        if($LASTEXITCODE -ne 0){throw '网页未启动，请检查 web/.local/web-5175.log。'}
    }
} finally {Pop-Location}
Write-Output 'G-BOS 网页：http://127.0.0.1:5175/'
Write-Output 'Java 后端：http://127.0.0.1:8084/'
