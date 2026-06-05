# 02 — System Architecture

## High-Level Layers

```
┌─────────────────────────────────────────────────────────────────┐
│  PRESENTATION LAYER (Browser)                                    │
│  WebGL2 shader   │  Three.js 3D   │  Control panel (HTML/JS)    │
└──────────────────────┬──────────────────────────────────────────┘
                       │  WebSocket (binary JPEG + JSON meta)
┌──────────────────────▼──────────────────────────────────────────┐
│  APPLICATION LAYER (FastAPI + asyncio)                           │
│  _shared_render_loop  │  WebSocket endpoint  │  HTTP routes      │
└──────────────────────┬──────────────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────────────┐
│  CORE DOMAIN                                                     │
│  Audio Engine     │  AI Model (FlowUNet)  │  Render Pipeline     │
│  12 features/60fps│  GridPool (bg thread) │  JPEG encode         │
└──────────────────────┬──────────────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────────────┐
│  INFRASTRUCTURE                                                  │
│  sounddevice  │  PyTorch  │  librosa  │  Pillow  │  safetensors  │
└─────────────────────────────────────────────────────────────────┘
```

## Module Map

```
src/easey_glyph/
├── __main__.py          Entry point; argument parsing; server bootstrap
├── audio/
│   ├── capture.py       sounddevice InputStream → AudioFrame @ 60 FPS
│   ├── analyzer.py      librosa STFT → 12 features (bass, mid, treble …)
│   ├── beat.py          Onset detection → BPM + beat phase
│   ├── features.py      Feature normalisation & smoothing
│   ├── frame.py         AudioFrame dataclass (frozen)
│   └── reactive.py      frame_to_render_params() mapping helper
├── model/
│   ├── unet.py          FlowUNet — 34 M param U-Net backbone
│   ├── film.py          FiLM conditioning block
│   ├── attention.py     Self-attention at 4×4 / 8×8 resolutions
│   ├── embeddings.py    Sinusoidal time embed + audio linear embed
│   └── superres.py      Optional 779 K-param CNN upscaler (32→256)
├── render/
│   └── pipeline.py      load_model(), generate_single_grid(),
│                        image enhancement (grain, posterize, scanlines …)
├── server/
│   ├── app.py           FastAPI app; WebSocket; HTTP routes; render loop
│   ├── state.py         ServerState; GridPool; preset snapshot
│   └── audio_visual_app.py  Lightweight demo app (audio-only mode)
├── glyph/
│   ├── vocabulary.py    Unicode glyph set (Braille + block chars)
│   ├── embedding.py     PCA-compressed glyph embeddings (8 channels)
│   ├── converter.py     Image → 32×32 glyph grid
│   └── rasterizer.py   Glyph → RGBA pixel array
├── mapping/
│   └── resolve.py       Mapping resolution: audio feature → param value
├── midi/
│   ├── input.py         mido RtMIDI real-time input
│   └── mapping.py       MIDI CC/note → parameter binding
├── output/
│   ├── ndi_sender.py    cyndilib NDI video sender
│   ├── spout_sender.py  SpoutGL GPU texture share (Windows)
│   ├── syphon_sender.py syphon-python metal texture share (macOS)
│   └── png_recorder.py  Async PNG frame sequence recorder
├── spotify/
│   └── client.py        OAuth 2.0; now-playing; album art; lyrics
└── training/
    ├── dataset.py       GlyphDataset (PyTorch Dataset subclass)
    ├── ema.py           Exponential moving average of model weights
    └── smooth_reg.py    Temporal smoothness regularisation loss
```

## Data Flow Summary

```
Mic/File ──→ AudioCapture ──→ AudioFrame (12 features, bpm, beat)
                                    │
                    ┌───────────────▼────────────────┐
                    │  ServerState / _render_loop     │
                    │  On beat: GridPool.next_grid()  │
                    │  SLERP(prev_grid, new_grid, t)  │
                    │  render_pixel_frame()           │
                    │  JPEG encode @ preview_size     │
                    └───────────────┬────────────────┘
                                    │  binary + JSON meta
                              WebSocket
                                    │
                    ┌───────────────▼────────────────┐
                    │  Browser                        │
                    │  createImageBitmap(JPEG)        │
                    │  upload to GL texture           │
                    │  requestAnimationFrame          │
                    │  GLSL shader / Three.js         │
                    └────────────────────────────────┘
```

## Concurrency Model

| Component | Thread / Coroutine |
|-----------|-------------------|
| Audio capture | OS callback thread (sounddevice) |
| Feature extraction | Same audio callback thread |
| GridPool generation | Dedicated daemon ThreadPoolExecutor worker |
| Render loop | asyncio Task (event loop) |
| WebSocket send | asyncio Task per client |
| WebSocket receive | asyncio Task per client |
| Output senders (NDI/Spout) | Dedicated output thread |
