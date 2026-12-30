@echo off
chcp 65001 >nul
echo ======================================================
echo   MohsenBot - Install local expert bot (Iran TSE)
echo   Node.js 20+ required: https://nodejs.org
echo ======================================================
node --version
if errorlevel 1 (
  echo [ERROR] Node.js پیدا نشد. اول Node.js 20 یا بالاتر را نصب کنید: https://nodejs.org
  pause
  exit /b 1
)
call npm ci
if errorlevel 1 (
  echo [ERROR] npm ci ناموفق بود. اتصال اینترنت را بررسی کنید.
  pause
  exit /b 1
)
call npm run check
if errorlevel 1 (
  echo [ERROR] تست/بررسی کد ناموفق بود.
  pause
  exit /b 1
)
echo.
echo Installation OK. تست سریع بدون اینترنت:
echo   npm run bot -- demo
echo راهنمای کامل: BOT-README-fa.md
pause
