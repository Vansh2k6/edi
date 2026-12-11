# Local development inbox. Mail never leaves MailHog unless manually released.
$ErrorActionPreference='Stop'
$taskRoot=Split-Path -Parent $PSScriptRoot
try {
    $taskHealth=Invoke-RestMethod 'http://127.0.0.1:8025/api/v2/messages?limit=1' -TimeoutSec 2
    if($null -ne $taskHealth.total) {
        Write-Host 'MailHog is available at http://127.0.0.1:8025'
        exit 0
    }
} catch { }
$taskDirectory=Join-Path $taskRoot '.tools\mailhog\v1.0.1'
New-Item -ItemType Directory -Force -Path $taskDirectory | Out-Null
$taskExecutable=Join-Path $taskDirectory 'MailHog.exe'
if(-not (Test-Path -LiteralPath $taskExecutable)) {
    Write-Host 'Downloading MailHog v1.0.1 from its official GitHub release...'
    Invoke-WebRequest 'https://github.com/mailhog/MailHog/releases/download/v1.0.1/MailHog_windows_amd64.exe' -OutFile $taskExecutable
}
$taskProcess=Start-Process -FilePath $taskExecutable -WindowStyle Hidden -PassThru `
    -ArgumentList @('-smtp-bind-addr','127.0.0.1:1025','-api-bind-addr','127.0.0.1:8025','-ui-bind-addr','127.0.0.1:8025') `
    -RedirectStandardOutput (Join-Path $taskDirectory 'stdout.log') `
    -RedirectStandardError (Join-Path $taskDirectory 'stderr.log')
$taskProcess.Id | Set-Content (Join-Path $taskDirectory 'process.pid')
for($taskAttempt=0;$taskAttempt -lt 30;$taskAttempt++) {
    Start-Sleep -Milliseconds 200
    try {
        $taskHealth=Invoke-RestMethod 'http://127.0.0.1:8025/api/v2/messages?limit=1' -TimeoutSec 1
        if($null -ne $taskHealth.total) {
            Write-Host 'MailHog ready: SMTP 127.0.0.1:1025; inbox http://127.0.0.1:8025'
            exit 0
        }
    } catch { }
    if($taskProcess.HasExited){throw 'MailHog exited; inspect .tools/mailhog/v1.0.1/stderr.log'}
}
throw 'MailHog did not become ready on port 8025'
