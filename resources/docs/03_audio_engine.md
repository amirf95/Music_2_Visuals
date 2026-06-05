# 03 — Audio Analysis Engine

## Overview

The audio engine captures a live microphone (or plays back an audio file) and publishes 12
normalised floating-point features at 60 FPS via `AudioCapture.latest_frame`.

## 12 Audio Features

| # | Name | Frequency Range | Description | Typical Mapping |
|---|------|----------------|-------------|-----------------|
| 1 | **Bass** | 0–250 Hz | Sub-bass + bass energy | Brightness, zoom pulse |
| 2 | **Mid** | 250–2 000 Hz | Vocals, most instruments | Saturation, contrast |
| 3 | **Treble** | 2 000–8 000 Hz | Highs, sibilance | Edge detail, colour tint |
| 4 | **RMS** | full-band | Overall loudness | Opacity, glow radius |
| 5 | **Beat Phase** | — | 0 → 1 per beat cycle | Rotation speed, phase |
| 6 | **Onset** | — | Transient strength (0–1) | Flash, morph trigger |
| 7 | **Centroid** | — | Spectral brightness (Hz) | Hue shift |
| 8 | **Flux** | — | Frame-to-frame change rate | Particle speed |
| 9 | **Flatness** | — | Noise-likeness (0=tonal, 1=noise) | Texture grain |
| 10 | **Rolloff** | — | 85 % energy cutoff (Hz) | Blur radius |
| 11 | **Bandwidth** | — | Spectral spread (Hz) | Field of view |
| 12 | **ZCR** | — | Zero-crossing rate | Scanline intensity |

All values are normalised to **[0, 1]** before being sent to the model and shader uniforms.

## Beat Detection Pipeline

```
Audio buffer (2 048 samples @ 44 100 Hz)
    │
    ▼
Onset strength envelope  ─────────────────────────────────────┐
(librosa onset_strength)                                       │
    │                                                          │
    ▼                                                          ▼
Threshold gate ──── BPM track (beat_this)            beat_phase = t / period
(user-configurable)       │
                          ▼
                    is_beat = True on each rising edge
```

## AudioFrame Dataclass

```python
@dataclass(frozen=True)
class AudioFrame:
    bpm:                float = 120.0
    is_beat:            bool  = False
    beat_phase:         float = 0.0   # 0.0 → 1.0 within each beat
    rms:                float = 0.0
    bass:               float = 0.0
    mid:                float = 0.0
    treble:             float = 0.0
    onset_strength:     float = 0.0
    spectral_centroid:  float = 0.0
    spectral_flux:      float = 0.0
    spectral_flatness:  float = 0.0
    spectral_rolloff:   float = 0.0
    spectral_bandwidth: float = 0.0
    zero_crossing_rate: float = 0.0
```

## Audio Input Modes

| Mode | Source | Latency | Use Case |
|------|--------|---------|----------|
| **Idle** | Synthetic beat clock | 0 | Demo / no microphone |
| **Live** | System microphone / line-in | ~15 ms | Live performance |
| **File** | WAV / FLAC / MP3 playback | 0 | Rehearsal / curated shows |

## Shader Uniforms (WebGL side)

Each feature is exposed as a `float` uniform after being multiplied by its per-feature
enable flag and a global amplification factor:

```glsl
uniform float u_bass;          // 0–1 (gated by enable)
uniform float u_mid;
uniform float u_treble;
uniform float u_rms;
uniform float u_phase;         // beat_phase
uniform float u_onset;         // onset_strength
uniform float u_centroid;
uniform float u_flux;
uniform float u_flatness;
uniform float u_rolloff;
uniform float u_bandwidth;
uniform float u_zcr;
```
