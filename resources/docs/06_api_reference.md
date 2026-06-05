# 06 — API Reference

## HTTP Endpoints

### `GET /`
Redirects to `/demo` (main WebGL demo page).

### `GET /demo`
Serves `static/demo.html` — full WebGL2 + Three.js visualizer with control panel.

### `GET /static/{path}`
Serves any file from `src/easey_glyph/static/`.

---

### `GET /api/state`
Returns the current server state snapshot.

**Response**
```json
{
  "mode": "live",
  "bpm": 128.0,
  "rms": 0.42,
  "visual_mode": 16,
  "three_mode": 3,
  "pool": 28,
  "pool_ready": true,
  "checkpoint_path": "easey-glyph-flow-abstract-v2.safetensors",
  "preview_size": 256,
  "steps": 8,
  "cfg_scale": 2.0,
  "fps_smooth": 59.8
}
```

---

### `POST /api/mode`
Set audio input mode.

**Body**
```json
{ "mode": "live" }
```
`mode` ∈ `"idle"` | `"live"` | `"file"`

---

### `POST /api/param`
Set a single render parameter.

**Body**
```json
{ "key": "fg_brightness", "value": 1.4 }
```

**Settable Parameters**

| Key | Type | Range | Description |
|-----|------|-------|-------------|
| `fg_brightness` | float | 0.5–3.0 | Foreground glyph brightness |
| `bg_brightness` | float | 0–1.0 | Background brightness |
| `cfg_scale` | float | 0–10 | Classifier-free guidance scale |
| `steps` | int | 1–50 | ODE solver steps |
| `feedback_strength` | float | 0–0.95 | Prev-grid feedback mix |
| `persistence` | float | 0–0.95 | Grid memory between beats |
| `render_scale` | int | 1–16 | Upscale factor (32 → 32n px) |
| `hue_shift` | float | 0–360 | Global hue rotation |
| `visual_mode` | int | 0–16 | WebGL shader mode |
| `three_mode` | int | 0–10 | Three.js mode (0 = off) |
| `preview_fraction` | float | 0–1 | Fraction of frames with JPEG |

---

### `POST /api/preset`
Activate a named preset.

**Body**
```json
{ "name": "Bass Pulse" }
```

**Built-in Presets**: `Bass Pulse`, `Ambient Drift`, `Techno Grid`, `Psychedelic`, `Minimal`

---

### `POST /api/morph`
Trigger a parameter morph transition.

**Body**
```json
{ "mode": "beat" }
```
`mode` ∈ `"beat"` | `"smooth"` | `"instant"`

---

### `POST /api/model/load`
Load a checkpoint file at runtime (no server restart required).

**Body**
```json
{ "path": "easey-glyph-flow-abstract-v2.safetensors" }
```

**Response**
```json
{ "status": "loading", "path": "easey-glyph-flow-abstract-v2.safetensors" }
```

Loading is asynchronous. Monitor via WebSocket JSON meta frame field `checkpoint_path` and `pool_ready`.

---

### `GET /api/checkpoints`
List available `.safetensors` checkpoint files.

**Response**
```json
{
  "checkpoints": [
    "easey-glyph-flow-abstract-v2.safetensors",
    "easey-glyph-flow-ukiyo-e-v1.safetensors"
  ]
}
```

---

### `POST /api/midi/learn`
Arm MIDI learn for a parameter.

**Body**
```json
{ "param": "fg_brightness" }
```

---

### `GET /api/spotify/now-playing`
Returns current Spotify track (requires OAuth token).

**Response**
```json
{
  "track": "Strobe",
  "artist": "deadmau5",
  "album": "For Lack of a Better Name",
  "bpm": 128.0,
  "album_art_url": "https://..."
}
```

---

## WebSocket Endpoint

### `WS /ws`
Bi-directional stream for real-time audio features and control.

#### Server → Browser

**Binary frame** — JPEG or WebP encoded preview image (ArrayBuffer).

**JSON meta frame** (30–60 fps)
```json
{
  "bpm": 128.0,
  "is_beat": false,
  "rms": 0.45,
  "features": {
    "bass": 0.6, "mid": 0.3, "treble": 0.2,
    "onset": 0.0, "centroid": 0.5, "flux": 0.2,
    "flatness": 0.1, "rolloff": 0.7, "bandwidth": 0.4, "zcr": 0.3
  },
  "pool": 28,
  "pool_ready": true,
  "checkpoint_path": "easey-glyph-flow-abstract-v2.safetensors",
  "preview_format": "jpeg",
  "fps_smooth": 59.8
}
```

#### Browser → Server

```json
{ "type": "mode",       "mode": "live" }
{ "type": "param",      "key": "fg_brightness", "value": 1.4 }
{ "type": "morph",      "mode": "beat" }
{ "type": "preset",     "name": "Bass Pulse" }
{ "type": "midi_learn", "param": "fg_brightness" }
{ "type": "model_load", "path": "easey-glyph-flow-abstract-v2.safetensors" }
```
