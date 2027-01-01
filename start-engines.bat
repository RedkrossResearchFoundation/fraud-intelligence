@echo off
setlocal
title AI employees - RedKross
cd /d "%~dp0"

rem ---- Opened from inside the zip? Then Windows has unpacked this one file only. ----
if exist "engines\requirements.txt" goto found
echo.
echo  The rest of the project is not next to this file, so it cannot start.
echo   1. Close this window and go back to the zip file.
echo   2. Right-click the zip and choose "Extract All".
echo   3. Open the new folder and double-click start-engines.bat there.
echo.
pause
endlocal & exit /b 1

:found
cd engines
echo.
echo  AI employees: one-step setup and start
echo  ------------------------------------------
echo  Free to run: no account, no key, no payment.
echo.

rem ---- Python 3.10 or newer ----
if exist ".venv\Scripts\python.exe" goto packages
set "PY="
py -3 -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if defined PY goto venv
python -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>nul
if not errorlevel 1 set "PY=python"
if defined PY goto venv
echo  Python 3.10 or newer was not found. Trying to install it with winget...
where winget >nul 2>nul
if errorlevel 1 goto nopython
winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
rem winget changes PATH for new windows only, so look in the usual folder.
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY="%LOCALAPPDATA%\Programs\Python\Python312\python.exe""
if defined PY goto venv
goto nopython

:venv
echo  First start: preparing Python. This takes a minute.
%PY% -m venv .venv
if errorlevel 1 goto stopped

:packages
fc requirements.txt .venv\installed.txt >nul 2>nul
if not errorlevel 1 goto run
".venv\Scripts\python.exe" -m pip install --quiet --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto some
copy /y requirements.txt .venv\installed.txt >nul
goto run
:some
echo  Some packages could not be installed. The engines start anyway and say what is missing.

:run
".venv\Scripts\python.exe" -m intel_engines %*
if not errorlevel 1 goto end

:stopped
echo.
echo  The engines stopped. Read the message above, then run start-engines.bat again.
pause
goto end

:nopython
echo.
echo  Python could not be installed automatically.
echo  Install it from https://www.python.org/downloads/ and tick "Add python.exe to PATH". Then run this again.
pause

:end
endlocal
