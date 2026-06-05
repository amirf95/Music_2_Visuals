# 07 — Deployment & Installation

## Requirements

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| Python | 3.10 | 3.11+ |
| GPU | NVIDIA GTX 1060 | RTX 3080+ |
| VRAM | 4 GB | 8 GB+ |
| RAM | 8 GB | 16 GB+ |
| OS | Windows 10 / Ubuntu 20.04 | Windows 11 / Ubuntu 22.04 |
| Browser | Chrome 100+ / Firefox 100+ | Chrome 120+ |
| CUDA | 11.8 | 12.1+ |

## Installation

```bash
# 1. Clone the repository
git clone https://github.com/your-org/easey-glyph.git
cd easey-glyph

# 2. Create and activate a virtual environment
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux / macOS:
source .venv/bin/activate

# 3. Install dependencies
pip install -e ".[dev]"

# 4. (Optional) Install GPU extras
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121
```

## Checkpoint Files

Place `.safetensors` checkpoint files in the project root or in a `checkpoints/` directory.
The server scans for them at startup and via `/api/checkpoints`.

Download pretrained checkpoints:
```
easey-glyph-flow-abstract-v2.safetensors   (~130 MB)
easey-glyph-flow-ukiyo-e-v1.safetensors    (~130 MB)
easey-glyph-flow-dark-psy-v1.safetensors   (~130 MB)
```

## Launch Commands

### Full server (with AI model)
```bash
python -m easey_glyph \
  --checkpoint easey-glyph-flow-abstract-v2.safetensors \
  --host 0.0.0.0 \
  --port 8000 \
  --steps 8 \
  --preview-size 512
```

### Lightweight demo (no model, audio-only shaders)
```bash
python -m easey_glyph.server.audio_visual_app \
  --host 0.0.0.0 \
  --port 8000
```

### Key CLI Flags

| Flag | Default | Description |
|------|---------|-------------|
| `--checkpoint` | *(none)* | Path to `.safetensors` model file |
| `--host` | `127.0.0.1` | Bind address |
| `--port` | `8000` | TCP port |
| `--steps` | `8` | ODE solver steps per generation |
| `--preview-size` | `512` | JPEG preview resolution (pixels) |
| `--pool-size` | `32` | GridPool queue depth |
| `--device` | `cuda` | PyTorch device (`cuda` / `cpu`) |
| `--mode` | `live` | Initial audio mode |
| `--no-superres` | — | Disable SuperRes CNN upscaler |

## Accessing the UI

After starting the server, open:
```
http://localhost:8000/demo
```

For LAN access from another device:
```
http://<server-ip>:8000/demo
```

For multi-user jam session (QR code sharing):
```
http://<server-ip>:8000/demo?jam=1
```

## SSL / HTTPS (Production)

Microphone access in browsers requires HTTPS (except `localhost`). Use a reverse proxy:

### nginx example
```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
```

## Output Senders

### NDI (Network Device Interface)
```bash
pip install cyndilib
python -m easey_glyph --checkpoint ... --ndi
```
Outputs a 1080p30 NDI stream named `EASEy-GLYPH`. Receive in OBS, Resolume, etc.

### Spout (Windows GPU share)
```bash
pip install SpoutGL
python -m easey_glyph --checkpoint ... --spout
```
Shares the render texture directly in GPU memory (zero-copy). Use in MadMapper or TouchDesigner.

### Syphon (macOS GPU share)
```bash
pip install syphon-python
python -m easey_glyph --checkpoint ... --syphon
```

### PNG Frame Recorder
```bash
python -m easey_glyph --checkpoint ... --record ./output_frames/
```
Saves each rendered frame as a numbered PNG. Encode to video offline with ffmpeg:
```bash
ffmpeg -framerate 30 -i output_frames/%06d.png -c:v libx264 -crf 18 output.mp4
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `EASEY_DEVICE` | Override `--device` flag |
| `EASEY_PORT` | Override `--port` flag |
| `EASEY_CHECKPOINT_DIR` | Extra directory to scan for checkpoints |
| `SPOTIFY_CLIENT_ID` | Spotify OAuth client ID |
| `SPOTIFY_CLIENT_SECRET` | Spotify OAuth client secret |
