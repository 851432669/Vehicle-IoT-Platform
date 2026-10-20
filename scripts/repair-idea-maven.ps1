$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
if (Get-Process idea64 -ErrorAction SilentlyContinue) { throw 'Close IDEA before repairing its project model.' }
$ideaDirectory = Join-Path $projectRoot '.idea'
if (-not (Test-Path -LiteralPath (Join-Path $ideaDirectory 'misc.xml'))) { throw 'Expected local IDEA project not found.' }
$backupRoot = Join-Path $projectRoot ('.local/idea-maven-repair-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backupRoot | Out-Null
Copy-Item -LiteralPath $ideaDirectory -Destination (Join-Path $backupRoot 'idea') -Recurse

function Save-ProjectXml([xml]$Document, [string]$Path) {
    $settings = [Xml.XmlWriterSettings]::new()
    $settings.Encoding = [Text.UTF8Encoding]::new($false)
    $settings.Indent = $true
    $writer = [Xml.XmlWriter]::Create($Path, $settings)
    try { $Document.Save($writer) } finally { $writer.Dispose() }
}
function Set-Option([xml]$Document, [Xml.XmlElement]$Parent, [string]$Name, [string]$Value) {
    $option = @($Parent.SelectNodes('option') | Where-Object { $_.GetAttribute('name') -eq $Name }) | Select-Object -First 1
    if (-not $option) { $option = $Document.CreateElement('option'); [void]$Parent.AppendChild($option) }
    $option.SetAttribute('name', $Name)
    $option.SetAttribute('value', $Value)
}
$compilerPath = Join-Path $ideaDirectory 'compiler.xml'
$compiler = [xml][IO.File]::ReadAllText($compilerPath)
$configuration = $compiler.project.component | Where-Object name -eq 'CompilerConfiguration'
$target = $configuration.SelectSingleNode('bytecodeTargetLevel')
if (-not $target) { $target = $compiler.CreateElement('bytecodeTargetLevel'); [void]$configuration.AppendChild($target) }
$target.SetAttribute('target', '21')
$moduleNames = Get-ChildItem -LiteralPath (Join-Path $projectRoot 'Web/backend') -Recurse -File -Filter 'pom.xml' | Where-Object {
    $_.FullName -notmatch '[\\/]target[\\/]'
} | ForEach-Object { ([xml][IO.File]::ReadAllText($_.FullName)).project.artifactId } | Sort-Object -Unique
foreach ($moduleName in $moduleNames) {
    $module = @($target.SelectNodes('module') | Where-Object { $_.GetAttribute('name') -eq $moduleName }) | Select-Object -First 1
    if (-not $module) { $module = $compiler.CreateElement('module'); [void]$target.AppendChild($module) }
    $module.SetAttribute('name', $moduleName)
    $module.SetAttribute('target', '21')
}
Save-ProjectXml $compiler $compilerPath
$workspacePath = Join-Path $ideaDirectory 'workspace.xml'
$workspace = [xml][IO.File]::ReadAllText($workspacePath)
$runManager = $workspace.project.component | Where-Object name -eq 'RunManager'
foreach ($run in @($runManager.configuration | Where-Object name -eq 'DromaraApplication')) {
    Set-Option $workspace $run 'SHORTEN_COMMAND_LINE' 'ARGS_FILE'
    Set-Option $workspace $run 'ALTERNATIVE_JRE_PATH' 'ms-21'
    Set-Option $workspace $run 'ALTERNATIVE_JRE_PATH_ENABLED' 'true'
}
Save-ProjectXml $workspace $workspacePath

# Only this identified project's derived models/build cache; preserve recoverable copies.
$systemRoot = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'JetBrains/IntelliJIdea2026.2'))
$relativeCaches = @(
    'projects/vehicle-iot-platform.8f845c98/external_build_system',
    'projects/vehicle-iot-platform.8f845c98/project-model-cache',
    'Maven/Projects/8f845c98',
    'compiler/vehicle-iot-platform.8f845c98'
)
foreach ($relative in $relativeCaches) {
    $source = [IO.Path]::GetFullPath((Join-Path $systemRoot $relative))
    $destination = [IO.Path]::GetFullPath((Join-Path (Join-Path $backupRoot 'system') $relative))
    $sourceWithinRoot = $source.StartsWith($systemRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
    $destinationWithinRoot = $destination.StartsWith($backupRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
    if (-not $sourceWithinRoot -or -not $destinationWithinRoot) {
        throw 'Resolved cache path escaped the intended directory.'
    }
    if (Test-Path -LiteralPath $source) {
        New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
        Move-Item -LiteralPath $source -Destination $destination
    }
}
Write-Output "IDEA_PROJECT_MODEL_RESET; BYTECODE=21; MODULES=$($moduleNames.Count); BACKUP=$backupRoot"
