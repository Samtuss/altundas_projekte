@echo off
rem ManageIT per Doppelklick starten.
rem Beenden: dieses Fenster schließen (oder Strg + C).
title ManageIT
cd /d "%~dp0"

rem Web-App bauen, falls das noch nie passiert ist
if not exist "apps\web\build\index.html" (
  echo Baue die Web-App (nur beim ersten Mal) ...
  call npm.cmd run build || goto :fehler
)

rem Browser nach 3 Sekunden öffnen (der Server braucht kurz zum Starten)
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3001"

echo.
echo  ManageIT laeuft auf http://localhost:3001
echo  Zum Beenden dieses Fenster schliessen.
echo.
call npm.cmd start
goto :eof

:fehler
echo.
echo Etwas ist schiefgelaufen. Lies die Meldung oben.
pause
