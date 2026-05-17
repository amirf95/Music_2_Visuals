@echo off
cd /d "%~dp0"
echo =============================================
echo  EASEy-GLYPH Setup
echo =============================================
echo.

REM Check for Python
where python >nul 2>&1
if %errorlevel% neq 0 (
    echo ERROR: Python not found. Install Python 3.10-3.12 from python.org then re-run this script.
    pause
    exit /b 1
)

REM Check for uv, install if missing
set PATH=%USERPROFILE%\.local\bin;%PATH%
where uv >nul 2>&1
if %errorlevel% neq 0 (
    echo [1/3] Installing uv package manager...
    powershell -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
    set PATH=%USERPROFILE%\.local\bin;%PATH%
) else (
    echo [1/3] uv already installed. Skipping.
)

REM Install Python dependencies
echo.
echo [2/3] Installing Python dependencies...
uv sync --extra hf
if %errorlevel% neq 0 (
    echo ERROR: Dependency installation failed.
    pause
    exit /b 1
)

REM Download AI models from HuggingFace
echo.
echo [3/3] Downloading AI models from HuggingFace (~1.93 GB, this may take several minutes)...
uv run python -c "from huggingface_hub import snapshot_download; snapshot_download('FNAYNA/easey-glyph', local_dir='models')"
if %errorlevel% neq 0 (
    echo ERROR: Model download failed. Check your internet connection and try again.
    pause
    exit /b 1
)

echo.
echo =============================================
echo  Setup complete!
echo  Run run-audio-visual.cmd to start the app.
echo =============================================
pause
