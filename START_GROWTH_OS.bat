@echo off
setlocal EnableExtensions
title Growth OS - Standalone Research Workspace
cd /d "%~dp0"

echo ============================================================
echo   GROWTH OS - STANDALONE LOCAL WORKSPACE
echo   Root: %CD%
echo ============================================================
echo.

rem Launch from the Growth OS project root.
for %%F in (package.json package-lock.json product.config.json) do (
  if not exist "%%F" goto :not_root
)
for %%D in (app worker collector scripts) do (
  if not exist "%%D\" goto :not_root
)
if not exist "scripts\start-local.mjs" goto :not_root

set "GROWTH_OS_NODE=node.exe"
set "GROWTH_OS_PORTABLE=0"
if exist "%CD%\runtime\node.exe" (
  set "GROWTH_OS_NODE=%CD%\runtime\node.exe"
  set "GROWTH_OS_PORTABLE=1"
)

if "%GROWTH_OS_PORTABLE%"=="0" where node.exe >nul 2>nul
if errorlevel 1 if "%GROWTH_OS_PORTABLE%"=="0" goto :node_missing

for /f "delims=" %%V in ('"%GROWTH_OS_NODE%" --version') do set "NODE_VERSION=%%V"
"%GROWTH_OS_NODE%" -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 goto :node_old

if "%GROWTH_OS_PORTABLE%"=="1" if not exist "%CD%\runtime\npm.cmd" goto :npm_missing
if "%GROWTH_OS_PORTABLE%"=="0" where npm.cmd >nul 2>nul
if errorlevel 1 if "%GROWTH_OS_PORTABLE%"=="0" goto :npm_missing

rem Avoid the remote Request.cf metadata fetch during local startup.
set "CLOUDFLARE_CF_FETCH_ENABLED=false"
set "WRANGLER_WRITE_LOGS=false"
set "GROWTH_OS_LOCAL=true"

echo Node: %NODE_VERSION%
if "%GROWTH_OS_PORTABLE%"=="1" echo Runtime: private portable Node from runtime\node.exe
echo Growth OS project root verified. Scout and Google Places are optional.
echo.
echo First launch may run npm ci automatically.
echo Keep this window open while Growth OS is running.
echo.

"%GROWTH_OS_NODE%" scripts\start-local.mjs
set "EXIT_CODE=%ERRORLEVEL%"
if "%EXIT_CODE%"=="0" exit /b 0

echo.
echo ============================================================
echo Growth OS stopped with error code %EXIT_CODE%.
echo Full launcher output: %CD%\GROWTH_OS_LAUNCH.log
echo.
echo If the log contains "write EOF" or workerd/Miniflare errors:
echo   1. Install the latest Microsoft Visual C++ Redistributable x64:
echo      https://aka.ms/vs/17/release/vc_redist.x64.exe
echo   2. Make sure the project is outside OneDrive, in a short folder such as C:\dev\Growth-OS.
echo   3. Use Node.js 22 LTS or newer.
echo   4. If Windows local workerd still fails, use WSL2 only after BIOS virtualization is enabled.
echo See START-HERE.md for the VS Code and WSL launch paths.
echo ============================================================
echo.
pause
exit /b %EXIT_CODE%

:not_root
echo.
echo ERROR: This BAT is not running from the Growth OS project root.
echo Extract the ZIP first, then run START_GROWTH_OS.bat from the folder that contains:
echo   package.json, package-lock.json, app\, worker\, collector\
echo.
pause
exit /b 1

:node_missing
echo.
echo ERROR: Node.js is not installed or not in PATH.
echo Install Node.js 22 LTS, close this window, and launch this BAT again.
echo https://nodejs.org/
echo.
pause
exit /b 1

:node_old
echo.
echo ERROR: Growth OS requires Node.js 22.13 or newer. Installed: %NODE_VERSION%
echo Install/update Node.js 22 LTS and retry.
echo.
pause
exit /b 1

:npm_missing
echo.
echo ERROR: npm.cmd was not found. Reinstall the full Node.js 22 LTS package.
echo.
pause
exit /b 1
