# 01 — Project Overview & Motivation

## Problem Statement

Traditional music visualizers display pre-recorded animations or simple frequency bars. They lack
adaptive intelligence, cannot respond to the _character_ of a musical performance, and offer no
way to blend generative AI with live audio. Professional VJ tools (Resolume, VDMX) require
expensive licences and powerful dedicated hardware. There was no open, browser-native, AI-driven
alternative.

## Project Goals

1. **Real-time AI generation** — produce stylized visual frames at music tempo with < 50 ms
   audio-to-visual latency.
2. **Zero install** — run entirely in the browser; no plugins, drivers, or client software.
3. **Multi-modal control** — support mic, audio file, MIDI controller, Spotify Now Playing, and
   webcam source simultaneously.
4. **Open & extensible** — MIT licence; new art styles can be trained in < 8 h on a single GPU.

## Scope

| In Scope | Out of Scope |
|----------|-------------|
| Real-time audio feature extraction (12 features) | Full digital audio workstation |
| Flow-based generative model for glyph grids | Lyrics generation model training |
| WebGL2 shader modes + Three.js 3D modes | Mobile native app |
| MIDI, Spotify, NDI/Syphon/Spout output | Cloud GPU inference service |
| Multi-user jam session (QR code) | Plugin ecosystem / marketplace |

## Key Contributions

- **Audio-conditioned flow matching** with FiLM conditioning and classifier-free guidance driven
  by live spectral features.
- **Glyph representation** — images encoded as 32×32 grids of 16-channel Unicode glyph embeddings
  instead of raw pixels, reducing model parameter count by 4×.
- **Mood bridge** — spectral centroid and RMS reshape the CFG conditioning tensor frame-by-frame so
  generation stays semantically aligned to the music's mood.
- **Browser-native pipeline** — JPEG-compressed preview frames streamed via WebSocket binary
  messages; the shader uses the preview as a texture, enabling AI visuals in any browser.

## Metrics Achieved

| Metric | Value |
|--------|-------|
| Render frame rate | 60 FPS (GPU-limited, not CPU) |
| Audio-to-visual latency | < 50 ms |
| ODE steps (default) | 8 Euler |
| Audio features | 12 per 60 FPS frame |
| Visual modes (total) | 16 (6 shader + 10 Three.js) |
| Trained art styles | 8 styles × 3 model variants |
| Browser install required | None (WebGL2 only) |
