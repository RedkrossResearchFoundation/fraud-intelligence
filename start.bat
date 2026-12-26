@echo off
setlocal
title Fraud intelligence - RedKross
cd /d "%~dp0"

echo.
echo  Fraud intelligence: one-step setup and start
echo  ---------------------------------------------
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
