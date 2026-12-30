@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ======================================================
echo   MohsenBot - ساخت ZIP قابل‌حمل (بدون exe)
echo   خروجی: release\MohsenBot-Portable-v*.zip
echo ======================================================
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js پیدا نشد. اول Node.js 20+ را نصب کنید: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules call npm ci
if errorlevel 1 ( echo [ERROR] npm ci ناموفق بود. & pause & exit /b 1 )
call npm run build
if errorlevel 1 ( echo [ERROR] بیلد ناموفق بود. & pause & exit /b 1 )
node scripts\make-portable.mjs
if errorlevel 1 ( echo [ERROR] ساخت ZIP ناموفق بود. & pause & exit /b 1 )
echo.
echo تمام شد. فایل ZIP در پوشه release است؛ آن را Extract کنید و start-web.bat را اجرا کنید.
pause
