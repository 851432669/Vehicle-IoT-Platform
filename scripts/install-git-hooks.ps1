# Worktree configuration is a mistake guard, not proof of the assigned identity.
param(
    [ValidateSet('developer','coordinator')][string]$Role = 'developer',
    [ValidateSet('a','b')][string]$Agent
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
if ($Role -eq 'developer' -and -not $Agent) { throw 'Provide the assigned ZCode agent: -Agent a or -Agent b.' }
if ($Role -eq 'coordinator' -and $Agent) { throw 'Agent applies only to the developer role.' }
$previousPath = git -C $repoRoot config --get core.hooksPath
if ($previousPath -and $previousPath -ne 'scripts/hooks') { throw 'A different hooksPath is already configured; inspect and preserve it before installing.' }
if ((git -C $repoRoot config --local --get core.worktree) -or (git -C $repoRoot config --local --get core.bare) -eq 'true') { throw 'Move repository-specific core.worktree/core.bare configuration before enabling worktreeConfig.' }
git -C $repoRoot config --local extensions.worktreeConfig true
if ($LASTEXITCODE -ne 0) { throw 'Cannot enable per-worktree configuration.' }
git -C $repoRoot config --worktree core.hooksPath scripts/hooks
if ($LASTEXITCODE -ne 0) { throw 'Cannot configure hooksPath.' }
git -C $repoRoot config --worktree vehicleiot.role $Role
if ($LASTEXITCODE -ne 0) { throw 'Cannot configure local role.' }
if ($Role -eq 'developer') {
    git -C $repoRoot config --worktree vehicleiot.agent $Agent.ToLowerInvariant()
    if ($LASTEXITCODE -ne 0) { throw 'Cannot configure assigned branch.' }
} else {
    git -C $repoRoot config --worktree --unset-all vehicleiot.agent 2>$null
    if ($LASTEXITCODE -notin 0,5) { throw 'Cannot clear obsolete branch assignment.' }
}
foreach ($key in @('vehicleiot.role','vehicleiot.agent','vehicleiot.developmentBranch')) {
    git -C $repoRoot config --local --unset-all $key 2>$null
    if ($LASTEXITCODE -notin 0,5) { throw 'Cannot remove obsolete shared role configuration.' }
}
Write-Output "Worktree hooks installed for role=$Role agent=$Agent. Direct dev/master pushes are denied; local role settings are not authentication."
exit 0
