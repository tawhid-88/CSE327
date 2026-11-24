$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$python = Join-Path $backend "venv\Scripts\python.exe"

if (-not (Test-Path $python)) {
    throw "Backend environment is missing. Run .\run.ps1 from the repository root first."
}

Set-Location $backend
& $python manage.py runserver 127.0.0.1:8001
exit $LASTEXITCODE
