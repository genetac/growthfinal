@echo off
setlocal
cd /d "%~dp0"
where code.cmd >nul 2>nul
if errorlevel 1 (
  echo Visual Studio Code command-line launcher "code" was not found.
  echo Open VS Code manually and choose File ^> Open Folder...
  echo Select: %CD%
  pause
  exit /b 1
)
code.cmd "%CD%"
