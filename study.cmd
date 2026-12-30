@echo off
rem study.cmd — start the local server and open the app, on Windows.
rem Usage: study.cmd [port]   (default 8081)
setlocal
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8081"
set "DIR=%~dp0"

set "NODE=node"
where node >nul 2>nul || goto :nonode

rem Already running? Then just open it.
powershell -NoProfile -Command "try { (New-Object Net.Sockets.TcpClient('127.0.0.1',%PORT%)).Close(); exit 0 } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  start "" "http://127.0.0.1:%PORT%/"
  exit /b 0
)

"%NODE%" "%DIR%scripts\serve.mjs" %PORT% --open
if errorlevel 1 pause
exit /b 0

:nonode
echo Node was not found. Install it, or edit this file to point at node.exe.
pause
exit /b 1
