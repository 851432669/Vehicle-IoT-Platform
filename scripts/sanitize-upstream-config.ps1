param([string]$BackendRoot = (Join-Path (Split-Path -Parent $PSScriptRoot) 'Web/backend'))
$ErrorActionPreference = 'Stop'
$backendPath = (Resolve-Path -LiteralPath $BackendRoot).Path
if (-not (Test-Path -LiteralPath (Join-Path $backendPath 'ruoyi-admin/src/main/resources/application.yml'))) {
    throw 'Expected backend configuration missing; refusing to edit unrelated files.'
}
$utf8 = [Text.UTF8Encoding]::new($false)
$pomPath = Join-Path $backendPath 'pom.xml'
$pom = [IO.File]::ReadAllText($pomPath)
# Monitoring credentials belong to Spring runtime configuration, never Maven filtering.
$pom = [regex]::Replace($pom, '(?m)^\s*<monitor\.(?:username|password)>[^<]*</monitor\.(?:username|password)>\r?\n', '')
[IO.File]::WriteAllText($pomPath, $pom, $utf8)

$smsConfig = @'
--- # 短信：未配置供应商时不注册任何外部通道
sms:
  config-type: yaml
  restricted: true
  minute-max: 1
  account-max: 30
  blends: {}

'@
$socialConfig = @'
--- # 第三方登录：配置自有应用之前不启用任何供应商
justauth:
  address: ${VIO_SOCIAL_CALLBACK_BASE_URL:http://127.0.0.1:5173}
  type: {}
'@
Get-ChildItem -LiteralPath $backendPath -Recurse -File -Filter '*.yml' | Where-Object {
    $_.FullName -notmatch '[\\/]target[\\/]'
} | ForEach-Object {
    $file = $_
    $text = [IO.File]::ReadAllText($file.FullName)
    $text = $text.Replace('@monitor.username@', '${VIO_MONITOR_USERNAME:}')
    $text = [regex]::Replace($text, '(?ms)^spring\.boot\.admin\.client:\r?\n.*?(?=^---|\z)', {
        param($match)
        $block = $match.Value
        $block = [regex]::Replace($block, '(?m)^(  enabled:)\s*true\s*$', '$1 false')
        $block = [regex]::Replace($block, '(?m)^  url:.*$', '  url: ${VIO_MONITOR_URL:http://127.0.0.1:9090/admin}')
        $block = [regex]::Replace($block, '(?m)^  password:.*$', '  password: ${VIO_MONITOR_PASSWORD:}')
        $block = [regex]::Replace($block, '(?m)^      username:.*$', '      username: ${VIO_ACTUATOR_USERNAME:}')
        $block = [regex]::Replace($block, '(?m)^      userpassword:.*$', '      userpassword: ${VIO_ACTUATOR_PASSWORD:}')
        return $block
    })
    $text = [regex]::Replace($text, '(?ms)^snail-job:\r?\n.*?(?=^---|\z)', {
        param($match)
        $block = [regex]::Replace($match.Value, '(?m)^(  enabled:)\s*true\s*$', '$1 false')
        return [regex]::Replace($block, '(?m)^  token:.*$', '  token: ${VIO_SNAIL_JOB_TOKEN:}')
    })
    if ($file.FullName -match '[\\/]ruoyi-monitor-admin[\\/]') {
        $text = [regex]::Replace($text, '(?m)^      password:.*$', '      password: ${VIO_MONITOR_PASSWORD:}')
    }
    if ($file.FullName -match '[\\/]ruoyi-admin[\\/]' -and $file.Name -in @('application-dev.yml','application-prod.yml')) {
        # Replace the inherited example-only provider sections, retaining their extension points.
        $text = [regex]::Replace($text, '(?ms)^--- # sms .*?(?=^---|\z)', [Text.RegularExpressions.MatchEvaluator]{ param($match) $smsConfig + "`n" })
        $text = [regex]::Replace($text, '(?ms)^--- # 三方授权\r?\n.*?\z', [Text.RegularExpressions.MatchEvaluator]{ param($match) $socialConfig + "`n" })
        $text = [regex]::Replace($text, '(?m)^  host: smtp\.163\.com\r?$', '  host: ${VIO_MAIL_HOST:}')
        $text = [regex]::Replace($text, '(?m)^  from: xxx@163\.com\r?$', '  from: ${VIO_MAIL_FROM:}')
        $text = [regex]::Replace($text, '(?m)^  user: xxx@163\.com\r?$', '  user: ${VIO_MAIL_USER:}')
        $text = [regex]::Replace($text, '(?m)^  pass: x+\r?$', '  pass: ${VIO_MAIL_PASSWORD:}')
    }
    $text = [regex]::Replace($text, '(?m)^([ \t]*#.*(?:私钥|公钥).*?)[ \t]+[A-Za-z0-9+/=]{64,}[ \t]*\r?$', '$1 [示例密钥已移除]')
    [IO.File]::WriteAllText($file.FullName, $text, $utf8)
}
# Empty provider maps must remain usable by the existing unsupported-provider handling.
$socialPropertiesPath = Join-Path $backendPath 'ruoyi-common/ruoyi-common-social/src/main/java/org/dromara/common/social/config/properties/SocialProperties.java'
$social = [IO.File]::ReadAllText($socialPropertiesPath)
if ($social -notmatch 'import java\.util\.HashMap;') {
    $social = $social.Replace('import java.util.Map;', "import java.util.HashMap;`nimport java.util.Map;")
}
$social = $social.Replace('private Map<String, SocialLoginConfigProperties> type;', 'private Map<String, SocialLoginConfigProperties> type = new HashMap<>();')
[IO.File]::WriteAllText($socialPropertiesPath, $social, $utf8)
Write-Output 'RUNTIME_CONFIG_SANITIZED; MAVEN_MONITOR_CREDENTIALS_REMOVED; OPTIONAL_CLIENTS_DISABLED'
