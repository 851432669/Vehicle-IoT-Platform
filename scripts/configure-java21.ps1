# User-authorized system Java configuration. Does not uninstall Java 8.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$BackupPath,
    [Parameter(Mandatory = $true)][string]$ResultPath
)

$ErrorActionPreference = 'Stop'
$jdkHome = 'D:\jdks\ms-21.0.12.1'
$jdkBin = Join-Path $jdkHome 'bin'
$changed = $false
$result = @{ Status = 'failed'; MachineChanged = $false; Error = $null }
try {
    if (-not (Test-Path -LiteralPath (Join-Path $jdkBin 'javac.exe'))) {
        throw 'The verified JDK 21 installation is missing.'
    }
    $backup = Get-Content -LiteralPath $BackupPath -Raw | ConvertFrom-Json
    $oldHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'Machine')
    $oldPath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    if ($oldHome -ne $backup.MachineJavaHome -or $oldPath -ne $backup.MachinePath) {
        throw 'System settings changed after backup; refusing to overwrite them.'
    }
    $newPath = "$jdkBin;$oldPath"
    try {
        [Environment]::SetEnvironmentVariable('JAVA_HOME', $jdkHome, 'Machine')
        $changed = $true
        [Environment]::SetEnvironmentVariable('Path', $newPath, 'Machine')
    } catch {
        if ($changed) {
            [Environment]::SetEnvironmentVariable('JAVA_HOME', $oldHome, 'Machine')
            [Environment]::SetEnvironmentVariable('Path', $oldPath, 'Machine')
            $changed = $false
        }
        throw
    }
    if ([Environment]::GetEnvironmentVariable('JAVA_HOME', 'Machine') -ne $jdkHome -or
        [Environment]::GetEnvironmentVariable('Path', 'Machine') -ne $newPath) {
        throw 'Persisted settings did not match the intended values.'
    }
    # Notify desktop applications. Existing process environments remain unchanged.
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class JavaEnvironmentNotification {
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr SendMessageTimeout(IntPtr window, uint message,
        UIntPtr wParam, string lParam, uint flags, uint timeout, out UIntPtr result);
}
'@
    $notificationResult = [UIntPtr]::Zero
    [void][JavaEnvironmentNotification]::SendMessageTimeout(
        [IntPtr]0xffff, 0x1a, [UIntPtr]::Zero, 'Environment', 2, 5000,
        [ref]$notificationResult)
    $result.Status = 'success'
    $result.MachineChanged = $true
} catch {
    $result.Error = $_.Exception.Message
    $result.MachineChanged = $changed
} finally {
    $result | ConvertTo-Json | Set-Content -LiteralPath $ResultPath -Encoding UTF8
}
if ($result.Status -ne 'success') { exit 1 }
