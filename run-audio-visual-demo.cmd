@echo off
setlocal
cd /d "%~dp0"

:: Add uv to PATH if it lives in the standard user install location
set "UV_BIN=%USERPROFILE%\.local\bin"
if exist "%UV_BIN%\uv.exe" (
    set "PATH=%UV_BIN%;%PATH%"
)

echo Audio_2_Visual — shader demo + live audio
echo Models in models/ will appear in the panel (C - AI Model).
echo Opens http://localhost:8420 in your browser after the server starts.
echo.
uv run python -m easey_glyph
pause
