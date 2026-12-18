@echo off
cd /d "%~dp0"
title P4 Image-Text Retrieval Server

echo ============================================
echo   Project 4 - Image/Text Retrieval Server
echo ============================================
echo.
echo   Loading model and encoding 10 demo images...
echo   Browser will open automatically when ready.
echo.

rem Open the browser after ~12s (model pre-encoding takes time)
start "" /B cmd /c "ping -n 13 127.0.0.1 >nul & start http://127.0.0.1:8000"

rem Run the server in the foreground; close this window to stop it
python -B web_app.py

echo.
echo   Server stopped. Press any key to close this window...
pause >nul
