@echo off
chcp 65001 >nul
echo ======================================================
echo   MohsenBot - Expert bot (continuous watch)
echo   Press Ctrl+C to stop. Reports: data\reports
echo ======================================================
node --import tsx scripts/bot.ts watch --interval=120
pause
