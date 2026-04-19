@echo off
setlocal
cd /d "%~dp0"
echo Audio_2_Visual — shader demo + live audio (no checkpoint)
echo Opens http://localhost:8420 in your browser after the server starts.
echo.
uv run python -m easey_glyph
