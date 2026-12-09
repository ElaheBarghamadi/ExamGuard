@echo off
REM ExamGuard one-click launcher for Windows.
REM Double-click this file, or run:  run.bat
REM It finds Python, prepares the project and opens the browser.

setlocal
cd /d "%~dp0"

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo.
  echo [x] Python was not found.
  echo     Install Python 3.11 or newer from https://www.python.org/downloads/
  echo     and tick "Add python.exe to PATH" during setup.
  echo.
  pause
  exit /b 1
)

%PY% tools/dev.py --port 8000 %*
if errorlevel 1 (
  echo.
  echo [x] ExamGuard could not start. Read the message above.
  pause
  exit /b 1
)
endlocal
