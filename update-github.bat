@echo off
chcp 65001 >nul
echo ======================================================
echo   Option Bot - Auto Sync to GitHub Pages (Zero Git)
echo ======================================================
node scripts/sync-github.mjs
pause
