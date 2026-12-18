@echo off
setlocal
cd /d "%~dp0"
if not defined BOSS_EXTENSION_ID set /p "BOSS_EXTENSION_ID=Paste BOSS Greet extension ID: "
node jd-service.cjs
pause
