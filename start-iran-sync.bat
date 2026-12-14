@echo off
chcp 65001 >nul
echo ======================================================
echo   Option Bot - Live Iran TSE Relay + Supabase Cloud
echo ======================================================
node scripts/tse-relay.mjs --push-cloud
pause
