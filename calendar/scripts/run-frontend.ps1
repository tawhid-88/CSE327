$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue

if (-not $npm) {
    throw "npm was not found. Install Node.js 18 or newer, then run .\run.ps1 from the repository root."
}
if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    throw "Frontend dependencies are missing. Run .\run.ps1 from the repository root first."
}

Set-Location $frontend
& $npm.Source run dev
exit $LASTEXITCODE
