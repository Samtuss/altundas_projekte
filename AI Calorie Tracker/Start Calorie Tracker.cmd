@echo off
title AI Calorie Tracker
cd /d "%~dp0"
set URL=http://localhost:5173

rem Already running? Then just open it.
curl.exe -s -o nul --max-time 2 %URL% && (
  echo AI Calorie Tracker is already running. Opening %URL%
  start "" %URL%
  timeout /t 3 >nul
  goto :eof
)

if not exist node_modules (
  echo Installing dependencies, first start only...
  call npm install || goto :error
)

echo Starting AI Calorie Tracker at %URL%
echo Keep this window open while you use the app. Close it to stop.
echo.
rem Fixed port: your data is stored per address, so it must always be the same one.
rem --bypass-lock: allow this even if another dev server for this folder runs on a different port.
call npm run dev -- --port 5173 --strictPort --bypass-lock --open
if errorlevel 1 goto :error
goto :eof

:error
echo.
echo The app could not start - see the message above.
echo If port 5173 is used by another program, close that program and try again.
pause
