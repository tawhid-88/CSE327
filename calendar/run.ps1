param(
    [switch]$SetupOnly
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"
$venv = Join-Path $backend "venv"
$venvPython = Join-Path $venv "Scripts\python.exe"

if (-not (Test-Path (Join-Path $backend "manage.py")) -or -not (Test-Path (Join-Path $frontend "package-lock.json"))) {
    throw "Run this script from a complete CampusConnect repository; backend/manage.py or frontend/package-lock.json is missing."
}

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $nodeCommand -or -not $npmCommand) {
    throw "Node.js 18 or newer is required. Install the LTS release from https://nodejs.org/ and run this script again."
}

$nodeMajor = [int](& $nodeCommand.Source -p "process.versions.node.split('.')[0]")
if ($LASTEXITCODE -ne 0 -or $nodeMajor -lt 18) {
    throw "Node.js 18 or newer is required. Install the LTS release from https://nodejs.org/ and run this script again."
}

if (-not (Test-Path $venvPython)) {
    $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
    $createdEnvironment = $false
    if ($launcher) {
        foreach ($version in @("3.12", "3.11", "3.10")) {
            & $launcher.Source "-$version" -m venv $venv 2>$null
            if ($LASTEXITCODE -eq 0) {
                $createdEnvironment = $true
                break
            }
        }
    } else {
        $pythonCommand = Get-Command python.exe -ErrorAction SilentlyContinue
        if ($pythonCommand) {
            $pythonVersion = & $pythonCommand.Source -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
            if ($LASTEXITCODE -eq 0 -and $pythonVersion -in @("3.10", "3.11", "3.12")) {
                & $pythonCommand.Source -m venv $venv
                $createdEnvironment = $LASTEXITCODE -eq 0
            }
        }
    }

    if (-not $createdEnvironment) {
        throw "Python 3.10, 3.11, or 3.12 is required. Install Python 3.12 from https://www.python.org/downloads/ (enable the Python launcher), then run this script again."
    }
}

$pythonVersion = & $venvPython -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
if ($LASTEXITCODE -ne 0 -or $pythonVersion -notin @("3.10", "3.11", "3.12")) {
    throw "The backend virtual environment must use Python 3.10, 3.11, or 3.12; found $pythonVersion. Remove backend/venv and rerun this script."
}

$requirements = Join-Path $backend "requirements-dev.txt"
$runtimeRequirements = Join-Path $backend "requirements.txt"
$requirementsHash = (Get-FileHash $requirements -Algorithm SHA256).Hash +
    (Get-FileHash $runtimeRequirements -Algorithm SHA256).Hash
$requirementsStamp = Join-Path $venv ".requirements-hash"
$installedHash = if (Test-Path $requirementsStamp) { (Get-Content $requirementsStamp -Raw).Trim() } else { "" }
if ($installedHash -ne $requirementsHash) {
    Write-Host "Installing backend dependencies (including PaddleOCR; this can take a few minutes)..."
    & $venvPython -m pip install -r $requirements
    if ($LASTEXITCODE -ne 0) {
        throw "Backend dependency installation failed. Check the Python version and internet connection, then rerun this script."
    }
    Set-Content -Path $requirementsStamp -Value $requirementsHash
}

$backendEnv = Join-Path $backend ".env"
if (-not (Test-Path $backendEnv)) {
    Copy-Item (Join-Path $backend ".env.example") $backendEnv
}

$frontendEnv = Join-Path $frontend ".env.local"
if (-not (Test-Path $frontendEnv)) {
    Copy-Item (Join-Path $frontend ".env.example") $frontendEnv
}

if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    Write-Host "Installing frontend dependencies..."
    Push-Location $frontend
    try {
        & $npmCommand.Source ci
        if ($LASTEXITCODE -ne 0) {
            throw "Frontend dependency installation failed. Check the Node.js version and internet connection."
        }
    } finally {
        Pop-Location
    }
}

Write-Host "Preparing the local database and demo accounts..."
Push-Location $backend
try {
    & $venvPython manage.py migrate
    if ($LASTEXITCODE -ne 0) {
        throw "Database migration failed."
    }
    & $venvPython manage.py seed_calendar_demo
    if ($LASTEXITCODE -ne 0) {
        throw "Creating demo accounts and sample events failed."
    }
} finally {
    Pop-Location
}

if ($SetupOnly) {
    Write-Host "Setup is complete. Rerun .\run.ps1 without -SetupOnly to start the application."
    exit 0
}

$backendRunner = Join-Path $root "scripts\run-backend.ps1"
$frontendRunner = Join-Path $root "scripts\run-frontend.ps1"
$childPowerShell = Join-Path $PSHOME "powershell.exe"
if (-not (Test-Path $childPowerShell)) {
    $childPowerShell = Join-Path $PSHOME "pwsh.exe"
}
if (-not (Test-Path $childPowerShell)) {
    throw "Could not locate PowerShell to open the backend and frontend terminals."
}

Start-Process -FilePath $childPowerShell -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$backendRunner`"")
Start-Process -FilePath $childPowerShell -ArgumentList @("-NoExit", "-ExecutionPolicy", "Bypass", "-File", "`"$frontendRunner`"")

Write-Host ""
Write-Host "CampusConnect is starting in two new terminal windows."
Write-Host "Open http://localhost:5173 after Vite reports that it is ready."
