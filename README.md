# EASEy-GLYPH — Music to Visuals

Real-time audio-reactive visual art system. Generates live Unicode glyph animations driven by music using a flow-matching AI model.

---

## How It Works

1. **Audio Analysis** — captures live audio and extracts 12 features (bass, mid, treble, beat phase, spectral flux, etc.) in real time
2. **Beat Detection** — 3-stage pipeline (onset → tempo → scheduler) syncs visuals to the rhythm
3. **AI Generation** — a 34M-parameter FlowUNet generates new 32×32 glyph grids conditioned on the audio features
4. **Rendering** — grids are upscaled to 1920×1080 via a super-resolution CNN and served at ~60 FPS through a browser UI

---

## Quick Start

### Requirements
- Python 3.10–3.12
- [uv](https://github.com/astral-sh/uv) package manager
- NVIDIA GPU (RTX series recommended) — or Apple Silicon via CoreML

### Install
```bash
git clone https://github.com/amirf95/Music_2_Visuals
cd Music_2_Visuals
uv sync
```

### Run
```bash
# Windows
.\run-audio-visual.ps1

# or manually with a specific model
uv run python -m easey_glyph --checkpoint models/easey-glyph-flow-abstract-v2-realtime.safetensors --audio-visual
```

Then open **http://localhost:8420** in your browser.

---

## Available Models

| Model | Style |
|-------|-------|
| `easey-glyph-flow-abstract-v2-realtime` | Abstract generative art |
| `easey-glyph-flow-nature-realtime` | Nature / organic textures |
| `easey-glyph-flow-darkpsy-realtime` | Dark psychedelic patterns |
| `easey-glyph-flow-botanical-realtime` | Botanical / plant forms |
| `easey-glyph-flow-pixel-realtime` | Pixel art style |
| `easey-glyph-flow-ukiyoe-realtime` | Ukiyo-e Japanese art |
| `easey-glyph-flow-albums-realtime` | Album cover aesthetics |

Pass any `.safetensors` file from the `models/` folder as `--checkpoint`.

---

## UI Features

- **Live glyph preview** at `http://localhost:8420`
- **Full console** at `http://localhost:8420/full` — real-time audio meters, beat visualizer, preset controls
- **Jam session** at `http://localhost:8420/jam` — shareable audience view on your local network
- **17 audio-visual presets** — tuned for different music genres
- **MIDI control** — bind any CC knob to visual parameters
- **Spotify integration** — displays Now Playing + AI-generated lyrics overlay

---

## Professional Output

Supports broadcast-grade output protocols:
- **NDI** — network video output (OBS, vMix, etc.)
- **Spout** (Windows) — GPU texture sharing
- **Syphon** (macOS) — GPU texture sharing

Install extras: `uv sync --extra ndi` / `--extra spout` / `--extra syphon`

---

## Training Your Own Model

```bash
# 1. Preprocess your image dataset into glyph grids
uv run python scripts/preprocess_dataset.py --input /path/to/images --output data/

# 2. Train the FlowUNet
uv run python scripts/train_glyph.py --config configs/glyph_base.yaml

# 3. (Optional) Train super-resolution CNN
uv run python scripts/train_superres.py
```

Training takes ~4–8 hours on a single RTX 3090/4090.

---

## Project Structure

```
Music_2_Visuals/
├── models/              # Pretrained .safetensors checkpoints
├── configs/             # Model & training hyperparameters (YAML)
├── scripts/             # Training, preprocessing, export scripts
├── src/easey_glyph/
│   ├── audio/           # FFT analysis, beat detection
│   ├── glyph/           # Unicode encoding, PCA embedding
│   ├── model/           # FlowUNet, FiLM conditioning, super-res CNN
│   ├── server/          # FastAPI live server
│   ├── static/          # Browser UI (JS/HTML/CSS)
│   ├── output/          # NDI / Spout / Syphon senders
│   └── spotify/         # Spotify Now Playing integration
└── resources/           # Diagrams and documentation
```

---

## Built By

**Emir Fenina** — Computer Engineering, Near East University  
Graduation Project — May 2026
