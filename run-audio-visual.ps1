# Audio_2_Visual - minimal UI + glyph pipeline (repo root).
# Usage:
#   .\run-audio-visual.ps1
#   .\run-audio-visual.ps1 models/easey-glyph-flow-nature-realtime.safetensors

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$checkpoint = $args[0]
if (-not $checkpoint) {
  $checkpoint = "models/easey-glyph-flow-abstract-v2-realtime.safetensors"
}

Write-Host "Audio_2_Visual - checkpoint: $checkpoint" -ForegroundColor Cyan
uv run python -m easey_glyph --checkpoint $checkpoint --audio-visual
