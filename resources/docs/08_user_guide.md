# 08 — User Guide

## Quick Start

1. Start the server (see `07_deployment.md`)
2. Open `http://localhost:8000/demo` in Chrome or Firefox
3. Allow microphone access when prompted
4. Play music — the visualizer responds in real time

## Control Panel

The control panel is on the right side of the screen. Click the **☰** button to show/hide it.

### Audio Source

| Control | Description |
|---------|-------------|
| **Mode** | `Idle` (demo clock) / `Live` (mic) / `File` (upload audio) |
| **Upload Audio** | Drag-and-drop or click to load a WAV / MP3 / FLAC file |
| **BPM** | Detected BPM (read-only display) |
| **Beat Sensitivity** | Threshold for onset/beat detection (higher = fewer beats) |

### Visual Mode

| Control | Description |
|---------|-------------|
| **Shader Mode** | Select WebGL2 shader (Tron Grid, Audio Bars, Hybrid, Glyph Echo, Kaleidoscope, Lissajous, AI Fullscreen) |
| **3D Mode** | Select Three.js overlay (Off, Tunnel, Galaxy, Blob, Anomaly, Spectrum Ring, Voiceprint, Lorenz, Terrain, Wave Mesh, Radial EQ) |
| **Brightness** | Overall output brightness |
| **Hue Shift** | Global hue rotation (0–360°) |

### AI Generation

| Control | Description |
|---------|-------------|
| **Checkpoint** | Select trained art style |
| **CFG Scale** | Guidance strength — higher = more style-faithful |
| **Steps** | ODE solver steps — more steps = slower but higher quality |
| **Feedback** | Blend previous frame into new generation (0 = fresh, 0.95 = persistent) |
| **Persistence** | Memory of old grids arriving (temporal smoothing) |
| **Render Scale** | Upscale factor for glyph grid (1×–16×) |
| **SuperRes** | Enable CNN super-resolution (32 → 256 px) |
| **Pool Status** | Number of pre-generated grids ready in the pool |

### Presets

Click any preset button to instantly apply a bundle of settings:

| Preset | Character |
|--------|-----------|
| **Bass Pulse** | Deep sub-bass drives zoom and colour |
| **Ambient Drift** | Slow morphing, low energy, ethereal |
| **Techno Grid** | Sharp grid, high BPM response |
| **Psychedelic** | Maximum colour shift and feedback |
| **Minimal** | Clean lines, subtle reaction |

### Morph Transitions

| Button | Effect |
|--------|--------|
| **Beat Morph** | Transition parameters on the next beat |
| **Smooth Morph** | Interpolate parameters over 2 seconds |
| **Instant** | Jump to target values immediately |

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Toggle play/pause (file mode) |
| `F` | Toggle fullscreen |
| `H` | Hide/show control panel |
| `1`–`7` | Select shader visual mode |
| `Shift+1`–`Shift+9` | Select Three.js 3D mode |
| `P` | Cycle through presets |
| `M` | Trigger beat morph |
| `R` | Reset all parameters to defaults |

## MIDI Controller

### Connecting a MIDI Device

1. Connect your MIDI controller via USB (Web MIDI API is used — no driver needed in Chrome)
2. The server detects MIDI automatically; a green "MIDI Connected" indicator appears

### MIDI Learn

1. Click **MIDI Learn** next to any parameter slider
2. Move the knob or fader on your controller
3. The binding is saved instantly — the slider now follows that CC

### Default MIDI Mappings

| CC | Parameter |
|----|-----------|
| 1 (Mod wheel) | `fg_brightness` |
| 7 (Volume) | `cfg_scale` |
| 11 (Expression) | `feedback_strength` |
| 74 | `hue_shift` |
| 71 | `render_scale` |

## Spotify Integration

1. Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` environment variables
2. Visit `http://localhost:8000/spotify/auth` to complete OAuth
3. Once authorized, album art and track BPM are pulled from now-playing data
4. Album art is blended into the AI conditioning — the visuals adapt to the album's colour palette

## Multi-User Jam Session

1. Start the server with `--host 0.0.0.0`
2. Share the QR code shown at `http://localhost:8000/demo?jam=1`
3. Up to 4 connected users can each send parameter changes
4. Last-write-wins — changes from any user affect the shared visual output

## Webcam Input

Enable webcam mode in the control panel to use the camera feed as an additional conditioning signal:
- The camera frame is resized to 32×32 and blended into the AI conditioning tensor
- Audio features still drive the primary generation; webcam adds visual context

## Tips for Live Performance

- **Load checkpoints in advance**: Use `POST /api/model/load` to pre-warm the pool before switching styles
- **Use Beat Morph**: Tie parameter transitions to the beat for musical phrasing
- **Set Feedback 0.5–0.8**: Creates evolving visuals without losing track character
- **Lower Steps for faster response**: 4–6 Euler steps is imperceptible in live use
- **Use NDI output**: Send to OBS or Resolume for a professional broadcast setup
- **MIDI map BPM Sensitivity**: Quickly tune beat detection without touching the mouse

## Troubleshooting

| Issue | Solution |
|-------|----------|
| No audio detected | Check browser mic permissions; try `Mode → Live` |
| High latency / lag | Reduce `Preview Size` to 256, `Steps` to 4, `Pool Size` to 8 |
| Pool always empty | GPU too slow for current step count — reduce Steps |
| Black screen | Check WebGL2 support: `chrome://gpu` → WebGL2 = Hardware accelerated |
| MIDI not detected | Use Chrome (Firefox lacks full Web MIDI API support) |
| Spotify not connecting | Re-run OAuth at `/spotify/auth`; check token expiry |
