@echo off
setlocal
if not exist "%ProgramFiles%\nodejs\node.exe" (
  echo SubCast requires Node.js in Program Files.
  pause
  exit /b 1
)
"%ProgramFiles%\nodejs\node.exe" "%~dp0src\prepare.cjs"
if errorlevel 1 goto done
"%ProgramFiles%\nodejs\node.exe" "%~dp0src\install.cjs"
:done
set "result=%errorlevel%"
if /i not "%~1"=="--quiet" pause
exit /b %result%
