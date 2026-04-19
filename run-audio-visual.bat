@echo off
setlocal
cd /d "%~dp0"
if "%~1"=="" (
  set "CKPT=models/easey-glyph-flow-abstract-v2-realtime.safetensors"
) else (
  set "CKPT=%~1"
)
echo Audio_2_Visual - checkpoint: %CKPT%
uv run python -m easey_glyph --checkpoint "%CKPT%" --audio-visual
