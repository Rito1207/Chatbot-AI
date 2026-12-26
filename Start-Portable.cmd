@echo off
setlocal
cd /d "%~dp0"
if exist "..\runtime\node.exe" (
  "..\runtime\node.exe" portable.js
  goto done
)
where node >nul 2>&1 || (
  echo Install Node.js LTS first.
  pause
  exit /b 1
)
if not exist "..\LoanCorp-API\database\portable.js" (
  echo Place the updated LoanCorp-API folder next to Chatbot-AI.
  pause
  exit /b 1
)
if not exist "node_modules\@electric-sql\pglite\package.json" call npm.cmd ci || goto failed
if not exist "..\LoanCorp-API\node_modules\@electric-sql\pglite\package.json" call npm.cmd ci --prefix "..\LoanCorp-API" || goto failed
node portable.js
:done
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
