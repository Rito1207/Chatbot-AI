@echo off
setlocal
cd /d "%~dp0"
if not exist current.txt (
  echo Run Install-Update.cmd first. For a source checkout run Start-Portable.cmd.
  pause
  exit /b 1
)
set /p "slot="<current.txt
if not "%slot%"=="app-A" if not "%slot%"=="app-B" exit /b 1
set "RITO_USER_DIR=%~dp0Chatbot-AI"
"%~dp0node-v22.23.1-win-x64\node.exe" "%~dp0%slot%\Chatbot-AI\portable.js"
if errorlevel 1 pause
