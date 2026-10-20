# Import reviewed, pinned upstream snapshots without nested Git repositories.
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendSource = Join-Path $projectRoot '.local\upstream-backend'
$frontendSource = Join-Path $projectRoot '.local\upstream-frontend'
$webRoot = Join-Path $projectRoot 'Web'
$backendTarget = Join-Path $webRoot 'backend'
$frontendTarget = Join-Path $webRoot 'frontend'
if ((Test-Path -LiteralPath $backendTarget) -or (Test-Path -LiteralPath $frontendTarget)) {
    throw 'Import targets already exist; refusing to overwrite existing work.'
}
foreach ($source in @($backendSource, $frontendSource)) {
    if (-not (Test-Path -LiteralPath (Join-Path $source 'LICENSE'))) {
        throw "Reviewed upstream snapshot is missing: $source"
    }
}
New-Item -ItemType Directory -Path $webRoot -Force | Out-Null
New-Item -ItemType Directory -Path $backendTarget, $frontendTarget | Out-Null
foreach ($entry in @('ruoyi-admin', 'ruoyi-common', 'ruoyi-modules', 'ruoyi-extend',
        'pom.xml', 'LICENSE', 'README.md', '.editorconfig', '.gitignore')) {
    Copy-Item -LiteralPath (Join-Path $backendSource $entry) -Destination $backendTarget -Recurse
}
Get-ChildItem -LiteralPath $frontendSource -Force | Where-Object {
    $_.Name -notin @('.git', 'bin', 'html', '.env.development', '.env.production')
} | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $frontendTarget -Recurse }

# Upstream example credentials are not project credentials. Use environment placeholders.
$utf8 = New-Object System.Text.UTF8Encoding($false)
$credentialPattern = '(?im)^(\s*(?:#\s*)?(?:password|userpassword|jwt-secret-key|privateKey|publicKey|secret-key|access-key|access-key-id|access-key-secret|client-secret|clientSecret|secret|alipay-public-key):)[ \t]*([^\s\r\n][^\r\n]*)'
$script:credentialIndex = 0
Get-ChildItem -LiteralPath $backendTarget -Recurse -File -Filter '*.yml' | Sort-Object FullName | ForEach-Object {
    $file = $_
    $prefix = ($file.Directory.Parent.Name + '_' + $file.BaseName) -replace '[^a-zA-Z0-9]', '_'
    $text = [IO.File]::ReadAllText($file.FullName)
    $text = [regex]::Replace($text, $credentialPattern, {
        param($match)
        $script:credentialIndex++
        $key = "VIO_${prefix}_CREDENTIAL_$script:credentialIndex".ToUpperInvariant()
        return $match.Groups[1].Value + ' ${' + $key + ':}'
    })
    [IO.File]::WriteAllText($file.FullName, $text, $utf8)
}
$pomPath = Join-Path $backendTarget 'pom.xml'
$pom = [IO.File]::ReadAllText($pomPath)
$pom = $pom.Replace('<java.version>17</java.version>', '<java.version>21</java.version>')
if ($pom -notmatch '<maven.compiler.release>') {
    $pom = $pom.Replace('<java.version>21</java.version>', "<java.version>21</java.version>`n        <maven.compiler.release>" + '${java.version}' + "</maven.compiler.release>`n        <maven.compiler.source>" + '${java.version}' + "</maven.compiler.source>`n        <maven.compiler.target>" + '${java.version}' + '</maven.compiler.target>')
}
[IO.File]::WriteAllText($pomPath, $pom, $utf8)
$mavenConfigDirectory = Join-Path $backendTarget '.mvn'
New-Item -ItemType Directory -Path $mavenConfigDirectory -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $mavenConfigDirectory 'maven.config'), "-Drevision=5.6.2`n", $utf8)
$bomPath = Join-Path $backendTarget 'ruoyi-common/ruoyi-common-bom/pom.xml'
$bom = [IO.File]::ReadAllText($bomPath)
$bom = $bom.Replace('<revision>5.6.2</revision>', "<revision>5.6.2</revision>`n        <maven.compiler.release>21</maven.compiler.release>`n        <maven.compiler.source>21</maven.compiler.source>`n        <maven.compiler.target>21</maven.compiler.target>")
[IO.File]::WriteAllText($bomPath, $bom, $utf8)
& (Join-Path $PSScriptRoot 'sanitize-upstream-config.ps1') -BackendRoot $backendTarget

foreach ($mode in @('development', 'production')) {
    $envSource = Join-Path $frontendSource ".env.$mode"
    $envText = [IO.File]::ReadAllText($envSource)
    $envText = [regex]::Replace($envText,
        '(?im)^([^#\r\n=]*(?:PRIVATE_KEY|PUBLIC_KEY|SECRET|PASSWORD)[^=\r\n]*=)[^\r\n]*', '$1')
    [IO.File]::WriteAllText((Join-Path $frontendTarget ".env.$mode.example"), $envText, $utf8)
    # Ignored local copies allow compile checks; required runtime keys are still unset.
    [IO.File]::WriteAllText((Join-Path $frontendTarget ".env.$mode"), $envText, $utf8)
}
& node (Join-Path $PSScriptRoot 'reorganize-web-frontend.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Frontend layer reorganization failed.' }
Write-Output 'Imported pinned Web/backend and layered Web/frontend; runtime credentials remain unconfigured.'
