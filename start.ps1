param([int]$Port=8000, [switch]$Rebuild, [switch]$SetupOnly)
$ErrorActionPreference="Stop"
Set-Location -LiteralPath $PSScriptRoot
function Invoke-RosterCommand {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Failed to run $Program $Arguments" }
}
$python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (!(Test-Path -LiteralPath $python)) {
    Invoke-RosterCommand python @("-m","venv",".venv")
}
Invoke-RosterCommand $python @("-m","pip","install","--disable-pip-version-check","-q","-r","requirements.txt")
Invoke-RosterCommand $python @("-m","alembic","upgrade","head")
Invoke-RosterCommand $python @("-m","api.seed")
if ($Rebuild -or !(Test-Path -LiteralPath "web\out\index.html")) {
    $env:NEXT_TELEMETRY_DISABLED="1"
    Invoke-RosterCommand npm.cmd @("--prefix","web","ci","--no-audit","--no-fund")
    Invoke-RosterCommand npm.cmd @("--prefix","web","run","build")
}
if ($SetupOnly) { return }
Invoke-RosterCommand $python @("-m","uvicorn","api.main:app","--host","127.0.0.1","--port","$Port","--no-server-header")
