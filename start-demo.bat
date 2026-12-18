@echo off
rem Double-click to start the demo. 127.0.0.1, not localhost: localhost can reach an older server on the same port.
cd /d "%~dp0"
if not defined PORT set "PORT=3000"
set "HOST=127.0.0.1"
set "URL=http://127.0.0.1:%PORT%"

call :ready && goto open

set "PY=python"
python --version >nul 2>&1 || set "PY=py"
%PY% --version >nul 2>&1 || (echo Python 3 is not installed. Get it from https://www.python.org & pause & exit /b 1)

echo Starting Maruthuva TSL...
start "Maruthuva TSL server - close this window to stop" /min %PY% server.py
for /l %%i in (1,1,20) do (
  call :ready && goto open
  ping -n 2 127.0.0.1 >nul
)
echo The server did not start. Run "%PY% server.py" here to see why.
pause
exit /b 1

:open
start "" "%URL%"
exit /b 0

:ready
rem Only the current server reports "stt" in its health check.
curl -s -m 2 "%URL%/api/health" | findstr /c:"stt" >nul
exit /b %errorlevel%
