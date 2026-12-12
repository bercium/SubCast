@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\portable\" goto missing
if not exist "runtime\vlc.exe" goto missing
if not exist "runtime\portable\lua\extensions\subcast.lua" goto missing
set "VLC_PLUGIN_PATH="
if exist "%ProgramFiles%\nodejs\node.exe" if exist "node_modules\multicast-dns\index.js" start "" /b "%ProgramFiles%\nodejs\node.exe" "%~dp0src\discover.cjs" >nul 2>&1
if not exist "%ProgramFiles%\nodejs\node.exe" goto missing
if not exist "tools\ffmpeg.exe" goto missing
start "SubCast - keep open during playback" /min "%ProgramFiles%\nodejs\node.exe" "%~dp0src\launch.cjs" %*
exit /b
:missing
echo SubCast needs the portable runtime and plugin. See README.md.
pause
exit /b 1
