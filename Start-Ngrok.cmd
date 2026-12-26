@echo off
setlocal
cd /d "%~dp0"
where ngrok >nul 2>&1 || (
  echo Install ngrok and configure your authtoken first.
  pause
  exit /b 1
)
echo Meta callback: https://YOUR-NGROK-DOMAIN/webhook/facebook
ngrok http http://127.0.0.1:3000 --inspect=false --traffic-policy-file "%~dp0ngrok-facebook.yml"
if errorlevel 1 pause
