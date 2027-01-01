@echo off
setlocal
title Fraud intelligence - RedKross
cd /d "%~dp0"

rem ---- Opened from inside the zip? Then Windows has unpacked this one file only. ----
if exist "scripts\setup.mjs" goto found
echo.
echo  The rest of the project is not next to this file, so it cannot start.
echo  This happens when start.bat is opened from inside the zip.
echo.
echo   1. Close this window and go back to the zip file.
echo   2. Right-click the zip and choose "Extract All".
echo   3. Open the new folder and double-click start.bat there.
echo.
pause
endlocal & exit /b 1

:found

echo.
echo  Fraud intelligence: one-step setup and start
echo  ---------------------------------------------
echo  This one window starts the site and the AI employees.
echo  Free to run: no account, no key, no payment.
echo.

rem ---- Node.js 22 or newer ----
set "NODE_OK="
where node >nul 2>nul
if errorlevel 1 goto neednode
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do if %%v GEQ 22 set "NODE_OK=1"
if defined NODE_OK goto run

:neednode
echo  Node.js 22 or newer was not found. Trying to install it with winget...
where winget >nul 2>nul
if errorlevel 1 goto nonode
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
rem winget changes PATH for new windows only, so add the usual folder for this one.
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto nonode

:run
node scripts\setup.mjs %*
set "CODE=%ERRORLEVEL%"
if "%CODE%"=="0" goto end
echo.
echo  Setup stopped. Read the message above, then run start.bat again.
pause
goto end

:nonode
echo.
echo  Node.js could not be installed automatically.
echo  Install "Node.js LTS" from https://nodejs.org and then run start.bat again.
pause
set "CODE=1"

:end
endlocal & exit /b %CODE%
