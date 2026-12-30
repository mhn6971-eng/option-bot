@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set PORT=4173
echo ======================================================
echo   MohsenBot - اجرای نسخه وب روی سیستم شما
echo   آدرس در مرورگر: http://127.0.0.1:4173/
echo   برای توقف: Ctrl+C یا بستن همین پنجره
echo ======================================================
if not exist "%~dp0dist\index.html" (
  echo [ERROR] پوشه dist پیدا نشد؛ فایل ZIP را کامل Extract کنید.
  echo اگر پوشه کد را دارید: اول install-bot.bat و بعد npm run build را اجرا کنید.
  pause
  exit /b 1
)

where node >nul 2>&1
if not errorlevel 1 (
  echo سرور با Node.js اجرا می‌شود...
  start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:4173/'"
  set HOST=127.0.0.1
  node scripts\serve.mjs
  goto done
)

echo Node.js پیدا نشد؛ سرور با پاورشل داخلی ویندوز اجرا می‌شود (بدون نصب هیچ‌چیز)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port %PORT% -OpenBrowser
if not errorlevel 1 goto done

echo پاورشل هم در دسترس نبود؛ تلاش با Python...
where python >nul 2>&1
if not errorlevel 1 (
  start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:4173/'"
  python -m http.server %PORT% --directory "%~dp0dist" --bind 127.0.0.1
  goto done
)
echo [ERROR] هیچ سروری پیدا نشد (Node / PowerShell / Python). روی ویندوز معمولاً PowerShell هست.
:done
pause
