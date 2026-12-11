# Serve the Privacy Vault SPA + API on one port; fetch local MailHog if needed.
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Frontend = Join-Path $Root 'frontend'
$Backend = Join-Path $Root 'backend'
$Port = if ($env:PORT) { $env:PORT } else { 8000 }

if(-not $env:VAULT_ADMIN_EMAILS) { $env:VAULT_ADMIN_EMAILS='head@vault.local' }
if((-not $env:VAULT_MAIL_BACKEND -or $env:VAULT_MAIL_BACKEND -eq 'smtp') -and
   (-not $env:VAULT_SMTP_HOST -or $env:VAULT_SMTP_HOST -eq '127.0.0.1')) {
    & (Join-Path $PSScriptRoot 'start_mailhog.ps1')
}

$dist = Join-Path $Frontend 'dist\index.html'
$needBuild = $false
if (-not (Test-Path $dist)) {
    $needBuild = $true
} else {
    $distTime = (Get-Item $dist).LastWriteTimeUtc
    $buildInputs = @(Get-ChildItem (Join-Path $Frontend 'src') -Recurse -File)
    $buildInputs += Get-Item (Join-Path $Frontend 'package.json'), (Join-Path $Frontend 'package-lock.json'), (Join-Path $Frontend 'vite.config.ts')
    $newer = $buildInputs |
        Where-Object { $_.LastWriteTimeUtc -gt $distTime } |
        Select-Object -First 1
    if ($newer) { $needBuild = $true }
}

if ($needBuild) {
    Write-Host '[run_demo] frontend build is missing or stale; building...'
    Push-Location $Frontend
    npm run build
    if($LASTEXITCODE -ne 0) { throw 'Frontend build failed; refusing to serve stale output' }
    Pop-Location
} else {
    Write-Host '[run_demo] frontend/dist is up to date'
}

$py = Join-Path $Root '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { $py = Join-Path $Backend 'venv\Scripts\python.exe' }
if (-not (Test-Path $py)) { $py = 'python' }

$env:VAULT_SERVE_SPA = '1'
# Local demo default: in-memory stores. Override to use Supabase/Postgres.
if (-not $env:VAULT_DB_BACKEND) { $env:VAULT_DB_BACKEND = 'memory' }
if (-not $env:VAULT_BLOB_BACKEND) { $env:VAULT_BLOB_BACKEND = 'memory' }
Write-Host "[run_demo] local:  http://localhost:$Port"
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    ForEach-Object { Write-Host "[run_demo] LAN:    http://$($_.IPAddress):$Port" }

Write-Host '[run_demo] tunnel for a phone or second PC (run in a second terminal):'
Write-Host "  cloudflared tunnel --url http://localhost:$Port"
if (Get-Command cloudflared -ErrorAction SilentlyContinue) {
    Write-Host '[run_demo] cloudflared is installed. Run the command above to get an HTTPS URL.'
} else {
    Write-Host '[run_demo] cloudflared not found. Install it yourself; this script installs nothing.'
}

Write-Host "[run_demo] starting uvicorn on 0.0.0.0:$Port"
Push-Location $Backend
& $py -m uvicorn app.main:app --host 0.0.0.0 --port $Port
Pop-Location
