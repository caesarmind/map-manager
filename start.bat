@echo off
rem ASCII only: cmd mis-parses UTF-8 batch text after chcp; the server prints Georgian messages itself.
chcp 65001 >nul
cd /d "%~dp0"
rem Node.js: PATH first; if missing, take it from fnm's install folder
where node >nul 2>nul
if not errorlevel 1 goto :haveNode
for /d %%D in ("%APPDATA%\fnm\node-versions\*") do if exist "%%D\installation\node.exe" set "PATH=%%D\installation;%PATH%"
where node >nul 2>nul
if not errorlevel 1 goto :haveNode
echo Node.js not found. Install it from https://nodejs.org or with fnm: fnm install --lts
pause
exit /b 1
:haveNode
if not exist node_modules (
  echo Installing dependencies...
  call npm install --no-audit --no-fund
)
echo.
echo Starting ubnebi... the browser opens automatically.
echo Close this window or press Ctrl+C to stop.
echo.
node server.js --open
pause
