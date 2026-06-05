# EASEy-GLYPH — Project Documentation Index

**Real-Time Audio-Driven Visual Generation System**
Emir Fenina · Final Year Project · Near East University · 2025–2026

---

## What Is This Project?

EASEy-GLYPH turns live music into visual art in real time. A microphone (or audio file) feeds 12
spectral features to a flow-based generative AI that produces 32×32 glyph grids every beat. Those
grids are upscaled, streamed over a WebSocket, and rendered by a WebGL2 shader or one of ten
Three.js 3D modes — all at 60 FPS, entirely inside a browser window with no plugins required.

---

## Documentation Files

| File | Contents |
|------|----------|
| [docs/01_overview.md](docs/01_overview.md) | Problem statement, motivation, goals |
| [docs/02_architecture.md](docs/02_architecture.md) | System layers, module breakdown |
| [docs/03_audio_engine.md](docs/03_audio_engine.md) | 12 audio features, beat detection |
| [docs/04_ai_model.md](docs/04_ai_model.md) | FlowUNet, FiLM, ODE solvers, training |
| [docs/05_frontend.md](docs/05_frontend.md) | WebGL2 shader modes, Three.js 3D modes |
| [docs/06_api_reference.md](docs/06_api_reference.md) | All HTTP + WebSocket endpoints |
| [docs/07_deployment.md](docs/07_deployment.md) | Installation, launch commands, SSL |
| [docs/08_user_guide.md](docs/08_user_guide.md) | Controls, presets, MIDI, Spotify |

---

## Diagrams (`diagrams/`)

Run `python resources/diagrams/generate_diagrams.py` to regenerate all PNGs.

| File | Diagram Type |
|------|-------------|
| 01_system_architecture.png | Layered system architecture |
| 02_class_diagram.png | UML class diagram — main Python classes |
| 03_use_case_diagram.png | UML use case diagram |
| 04_sequence_diagram.png | UML sequence — audio → WebGL pipeline |
| 05_flowchart_startup.png | Application startup flowchart |
| 06_flowchart_audio_pipeline.png | Real-time audio processing loop |
| 07_component_diagram.png | UML component diagram |
| 08_deployment_diagram.png | UML deployment diagram |
| 09_gantt_timetable.png | Project Gantt / development timetable |
| 10_data_flow_diagram.png | Level-1 data flow diagram (DFD) |
| 11_activity_diagram.png | UML activity diagram — live performance |
| 12_state_diagram.png | UML state machine — server state |

---

## Presentation

`presentation/EASEy-GLYPH_Presentation.pptx` — 12-slide academic deck (regenerate with
`python generate_presentation.py` at the project root).

---

## Quick Start

```bash
# Demo mode (no AI model needed — shader only)
uv run python -m easey_glyph

# Full mode with AI model
uv run python -m easey_glyph --checkpoint models/easey-glyph-flow-abstract-v2.safetensors
```

Open **http://localhost:8420** in any WebGL2-capable browser.

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python 3.10+, FastAPI, uvicorn, asyncio |
| AI | PyTorch, flow-matching (U-Net + FiLM) |
| Audio | librosa, sounddevice, numpy/scipy |
| Frontend | WebGL2 + GLSL 300 es, Three.js r152 |
| Animation | GSAP 3, Draggable, post-processing |
| DevOps | uv, Git LFS, Windows/macOS/Linux |

---

## License

MIT — Copyright © 2024-2026 Emir Fenina (original architecture: Kevin Raymond).
