@echo off
setlocal
cd /d "%~dp0"
echo [提示] 这是早期设计样稿的启动器（端口 8717，模型联调版.html）。
echo [提示] #21 参赛成品请改用上级目录的「启动21号联调.cmd」（端口 8718，21会员助手.html）。
echo.
where node >nul 2>&1 || (echo Install Node.js 22+ and retry. & pause & exit /b 1)
if not defined MARKYIN_API_KEY if not exist "%LOCALAPPDATA%\SAIG\Taoxianju\markyin.dpapi" (
  powershell.exe -NoProfile -File backend\configure.ps1
  if errorlevel 1 (pause & exit /b 1)
)
echo Open http://127.0.0.1:8717/ after the server starts. Press Ctrl+C to stop.
node backend\server.mjs
if errorlevel 1 pause
