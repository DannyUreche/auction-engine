# Starts the whole app locally with one command: the database (Docker), the API
# on http://localhost:8080 and the UI on http://localhost:5173, then opens the browser.
#   .\start.ps1         start (anything already running is left alone)
#   .\start.ps1 -Stop   stop the API, the UI and the database container
# Double-click start.cmd / stop.cmd, or press Ctrl+Shift+B in VS Code, to do the same.
param([switch]$Stop)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
Set-Location $root

function Write-Step($text) { Write-Host "==> $text" -ForegroundColor Cyan }

# Asks Windows whether something listens on the port (Vite listens only on IPv6 ::1,
# so trying to connect over IPv4 would miss it).
function Test-Port([int]$port) {
    return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

# Runs a native command quietly through cmd (Windows PowerShell 5.1 turns redirected
# stderr into errors, which would stop the script) and tells whether it succeeded.
function Test-Command([string]$command) {
    cmd /c "$command >nul 2>&1"
    return $LASTEXITCODE -eq 0
}

function Wait-Until([scriptblock]$ready, [int]$seconds, [string]$what) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while (-not (& $ready)) {
        if ((Get-Date) -gt $deadline) { throw "$what nu a pornit in $seconds secunde." }
        Start-Sleep -Seconds 2
    }
}

function Stop-Port([int]$port, [string]$name) {
    $owners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique
    if (-not $owners) { Write-Host "    $name nu rula."; return }
    foreach ($id in $owners) {
        # /T also ends the processes it started
        & taskkill /PID $id /T /F | Out-Null
    }
    Write-Host "    $name oprit."
}

if ($Stop) {
    Write-Step 'Opresc aplicatia'
    Stop-Port 8080 'Serverul (8080)'
    Stop-Port 5173 'Interfata (5173)'
    Test-Command 'docker compose stop' | Out-Null
    Write-Host '    Baza de date oprita.'
    return
}

# 1. Docker and the database
Write-Step 'Baza de date (Docker, portul 5433)'
if (-not (Test-Command 'docker info')) {
    # installed for all users (Program Files) or only for this user (AppData\Local\Programs)
    $desktop = @(
        (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe')
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $desktop) { $desktop = 'missing' }
    if (-not (Test-Path $desktop)) { throw 'Docker nu ruleaza si Docker Desktop nu e instalat.' }
    Write-Host '    Pornesc Docker Desktop...'
    Start-Process $desktop
    Wait-Until { Test-Command 'docker info' } 180 'Docker'
}
cmd /c 'docker compose up -d 2>&1'
Wait-Until { Test-Command 'docker exec auction_db pg_isready -U admin -d auction_db' } 60 'Baza de date'

# 2. The API
Write-Step 'Serverul (http://localhost:8080)'
if (-not (Test-Path (Join-Path $root 'local.properties'))) {
    throw 'Lipseste local.properties: copiaza local.properties.example si pune un jwt.secret.'
}
if (Test-Port 8080) {
    Write-Host '    Ruleaza deja.'
} else {
    if (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
        # IntelliJ / VS Code download JDKs here; take the newest one
        $jdk = Get-ChildItem (Join-Path $env:USERPROFILE '.jdks') -Directory -ErrorAction SilentlyContinue |
            Where-Object { Test-Path (Join-Path $_.FullName 'bin\java.exe') } |
            Sort-Object Name -Descending | Select-Object -First 1
        if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
        elseif (-not (Get-Command java -ErrorAction SilentlyContinue)) { throw 'Nu gasesc niciun JDK (JAVA_HOME).' }
    }
    $api = "`$host.UI.RawUI.WindowTitle = 'Licitatii - server 8080'; `$env:JAVA_HOME = '$env:JAVA_HOME'; " +
        "Set-Location '$root'; .\mvnw.cmd spring-boot:run '-Dmaven.test.skip=true'"
    Start-Process powershell -ArgumentList '-NoExit', '-NoProfile', '-Command', $api
}

# 3. The UI
Write-Step 'Interfata (http://localhost:5173)'
$frontend = Join-Path $root 'frontend'
if (Test-Port 5173) {
    Write-Host '    Ruleaza deja.'
} else {
    if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
        Write-Host '    Prima pornire: npm install...'
        Push-Location $frontend; npm install; Pop-Location
    }
    $ui = "`$host.UI.RawUI.WindowTitle = 'Licitatii - interfata 5173'; Set-Location '$frontend'; npm run dev"
    Start-Process powershell -ArgumentList '-NoExit', '-NoProfile', '-Command', $ui
}

# 4. Open the site once the API answers (the UI alone would show empty pages)
Write-Step 'Astept serverul...'
Wait-Until {
    try { (Invoke-WebRequest 'http://localhost:8080/api/health' -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200 }
    catch { $false }
} 300 'Serverul'
Wait-Until { Test-Port 5173 } 60 'Interfata'
Start-Process 'http://localhost:5173'
Write-Host ''
Write-Host 'Gata! Site: http://localhost:5173   API: http://localhost:8080/swagger-ui.html' -ForegroundColor Green
Write-Host 'Oprire: stop.cmd sau .\start.ps1 -Stop (sau Ctrl+C in cele doua ferestre).'
