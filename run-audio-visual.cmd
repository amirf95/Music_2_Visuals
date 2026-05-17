@echo off
REM Starts full glyph server + minimal Audio_2_Visual UI (uv + Python).
REM Your default browser opens to http://localhost:8420 shortly after startup (unless --no-open).
setlocal EnableDelayedExpansion
set PATH=%USERPROFILE%\.local\bin;%PATH%
cd /d "%~dp0"
if "%~1"=="" (
  set "CKPT=models/easey-glyph-flow-abstract-v2-realtime.safetensors"
) else (
  set "CKPT=%~1"
)
set "BASE_PORT=8420"
set "MAX_PORT=8440"
set "PORT="
for /f %%P in ('powershell -NoProfile -Command "$base=%BASE_PORT%; $max=%MAX_PORT%; $chosen=$null; for($p=$base; $p -le $max; $p++){ if(-not (Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue)){ $chosen=$p; break } }; if($null -eq $chosen){ Write-Output -1 } else { Write-Output $chosen }"') do set "PORT=%%P"
if "%PORT%"=="" (
  echo [ERROR] Could not determine a free port.
  exit /b 1
)
if "%PORT%"=="-1" (
  echo [ERROR] No free port found between %BASE_PORT% and %MAX_PORT%.
  echo         Close an existing server or expand the scan range in run-audio-visual.cmd.
  exit /b 1
)
echo Audio_2_Visual - checkpoint: %CKPT%
echo Audio_2_Visual - selected port: %PORT%
echo Open: http://localhost:%PORT%
echo Browser opens automatically when the server is ready ^(add --no-open to disable^).
uv run python -m easey_glyph --checkpoint "%CKPT%" --audio-visual --port %PORT% %2 %3 %4 %5 %6 %7 %8 %9
