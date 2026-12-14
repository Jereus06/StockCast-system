param(
    [string]$ConfigPath = (Join-Path $PSScriptRoot '../backups/laptop-config.json'),
    [switch]$RunOnce
)
$ErrorActionPreference = 'Stop'
$resolvedConfig = (Resolve-Path -LiteralPath $ConfigPath).Path
$nodeCommand = (Get-Command node -ErrorAction Stop).Source
$pullScript = Join-Path $PSScriptRoot 'pull-backups.mjs'
if ($RunOnce) {
    $taskLog = Join-Path (Split-Path -Parent $resolvedConfig) 'laptop-backup-task.log'
    # Windows PowerShell 5.1 treats native stderr as error records. Preserve Node's
    # actual result (including the distinct stale-backup result) after logging.
    $savedPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $nodeCommand $pullScript $resolvedConfig *> $taskLog
        $downloadExit = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $savedPreference
    }
    exit $downloadExit
}

# Verify one real transfer before scheduling; no credentials are stored in the task.
Get-Command sftp -ErrorAction Stop | Out-Null
& $nodeCommand $pullScript $resolvedConfig
if ($LASTEXITCODE -ne 0) { throw 'Download check failed. Fix it before scheduling.' }
$taskName = 'StockCast-Backup-Download'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    throw "Task $taskName already exists. Review it in Task Scheduler before replacing it."
}
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
$actionArgs = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}" -ConfigPath "{1}" -RunOnce' -f $PSCommandPath, $resolvedConfig
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $actionArgs
$hourly = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
$logon = New-ScheduledTaskTrigger -AtLogOn -User $account
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 40) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($hourly, $logon) `
    -Principal $principal -Settings $settings -Description 'Download and verify the latest StockCast server database backup while signed in.' | Out-Null
Write-Output 'Scheduled hourly backup downloads and a check at sign-in. The laptop must be on, signed in, and connected.'
