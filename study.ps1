# study.ps1 — start the local server and open the app, on Windows (PowerShell).
# Usage: .\study.ps1 [-Port 8081]
param(
    [int]$Port = 8081
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Url = "http://127.0.0.1:$Port/"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Node was not found. Install Node.js and run this script again." -ForegroundColor Red
    exit 1
}

# Already running? Then just open it.
$up = $false
try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', $Port)
    $client.Close()
    $up = $true
} catch { }

if ($up) {
    Start-Process $Url
    exit 0
}

$serve = Join-Path $Root 'scripts\serve.mjs'
& node $serve $Port --open
if ($LASTEXITCODE -ne 0) {
    Write-Host "The server exited with code $LASTEXITCODE." -ForegroundColor Red
    Read-Host "Press Enter to close"
    exit $LASTEXITCODE
}
