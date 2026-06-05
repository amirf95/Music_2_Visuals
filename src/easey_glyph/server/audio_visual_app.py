"""Minimal FastAPI app: live audio features over WebSocket + static Audio_2_Visual UI.

Supports runtime model loading via /api/model/load so no --checkpoint flag is needed.
"""

from __future__ import annotations

import asyncio
import io
import json
import socket
import threading
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse

from easey_glyph.audio.capture import AudioCapture
from easey_glyph.audio.frame import AudioFrame

STATIC_DIR = Path(__file__).parent.parent / "static"

app = FastAPI(title="Audio_2_Visual", description="Live audio → WebGL (Emir Fenina)")

_capture: AudioCapture | None = None

# ---------------------------------------------------------------------------
# Runtime AI model state (None until user loads a checkpoint from the UI)
# ---------------------------------------------------------------------------
_ai_state = None          # ServerState | None
_ai_state_lock = threading.Lock()
_preview_latest: bytes | None = None
_preview_lock = threading.Lock()
_preview_thread: threading.Thread | None = None

# Optional: scanned models directory (can be set before uvicorn.run)
_models_dir: Path | None = None


def set_models_dir(p: Path | None) -> None:
    global _models_dir
    _models_dir = p


def _candidate_model_dirs() -> list[Path]:
    """Return directories to scan for checkpoint files."""
    dirs: list[Path] = []
    if _models_dir and _models_dir.is_dir():
        dirs.append(_models_dir)
    for d in (Path.cwd() / "models", Path("models")):
        resolved = d.resolve()
        if d.is_dir() and all(x.resolve() != resolved for x in dirs):
            dirs.append(d)
    return dirs


def _do_load_model(path: Path):
    """Load checkpoint, create and start ServerState. Runs in thread-pool."""
    import torch

    from easey_glyph.render.pipeline import load_model
    from easey_glyph.server.state import ServerState

    if torch.cuda.is_available():
        device = torch.device("cuda")
        torch.set_float32_matmul_precision("high")
    elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        device = torch.device("mps")
    else:
        device = torch.device("cpu")

    print(f"[AI Loader] Loading {path.name} on {device} …")
    model, model_cfg = load_model(str(path), device)

    new_state = ServerState(
        model, model_cfg, device,
        steps=8,
        preview_size=512,
        pool_size=32,
        checkpoint_path=path.name,
    )
    # Share live audio capture
    new_state.capture = _capture
    new_state.mode = "live" if _capture is not None else "idle"
    new_state.start()
    print(f"[AI Loader] Ready — {path.name}")
    return new_state


def _preview_worker() -> None:
    """Background thread: renders AI preview frames when a model is loaded."""
    import time

    global _preview_latest

    from easey_glyph.audio.reactive import frame_to_render_params, render_pixel_frame
    from PIL import Image

    while True:
        with _ai_state_lock:
            s = _ai_state
        if s is None:
            time.sleep(0.1)
            continue

        s.try_seed_grids()
        grid = s.current_grid
        if grid is None:
            time.sleep(0.05)
            continue

        try:
            af = s.get_audio_frame()
            params = frame_to_render_params(af)
            arr = render_pixel_frame(grid, params)           # [32, 32, 4] RGBA uint8
            img = Image.fromarray(arr, "RGBA")
            img = img.resize((512, 512), Image.NEAREST)
            buf = io.BytesIO()
            img.convert("RGB").save(buf, format="JPEG", quality=80)
            with _preview_lock:
                _preview_latest = buf.getvalue()
        except Exception as e:
            print(f"[Preview worker] {e}")

        time.sleep(1.0 / 30.0)  # ~30 fps preview


def _meta_json(af: AudioFrame) -> str:
    meta = {
        "bpm": round(af.bpm, 1),
        "is_beat": af.is_beat,
        "rms": round(af.rms, 3),
        "pool": 64,
        "pool_target": 64,
        "pool_ready": True,
        "mode": "live",
        "morph": "ambient",
        "gen_mode": "pool",
        "features": {
            "bass": round(af.bass, 3),
            "mid": round(af.mid, 3),
            "treble": round(af.treble, 3),
            "rms": round(af.rms, 3),
            "beat_phase": round(af.beat_phase, 3),
            "onset_strength": round(af.onset_strength, 3),
            "spectral_centroid": round(af.spectral_centroid, 3),
            "spectral_flux": round(af.spectral_flux, 3),
            "spectral_flatness": round(af.spectral_flatness, 3),
            "spectral_rolloff": round(af.spectral_rolloff, 3),
            "spectral_bandwidth": round(af.spectral_bandwidth, 3),
            "zero_crossing_rate": round(af.zero_crossing_rate, 3),
        },
        "mapped": {},
        "preview_format": "jpeg",
        "preview_fraction": 1.0,
        "ab_mode": False,
        "superres": False,
        "midi_active": False,
        "has_model": _ai_state is not None,
        "checkpoint_path": _ai_state.checkpoint_path if _ai_state is not None else None,
    }
    return json.dumps(meta)


def _jam_qr_data_url(jam_url: str) -> str:
    """Return base64 PNG data URL for a QR code pointing at jam_url, or '' on failure."""
    import base64

    try:
        import qrcode

        qr = qrcode.QRCode(
            error_correction=qrcode.constants.ERROR_CORRECT_M,
            box_size=6,
            border=2,
        )
        qr.add_data(jam_url)
        qr.make(fit=True)
        img = qr.make_image(fill_color="white", back_color="black")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
    except Exception:
        return ""


def _detect_lan_ip() -> str | None:
    """Best-effort LAN IPv4 for other devices on the same network."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    try:
        _, _, addrs = socket.gethostbyname_ex(socket.gethostname())
        for ip in addrs:
            if ip.startswith(("10.", "172.", "192.168.")) and not ip.startswith("127."):
                return ip
    except Exception:
        pass
    return None


def _best_jam_url(request: Request) -> str:
    """Build a jam URL that is most likely reachable from phones/tablets."""
    port = request.url.port or 8420
    req_host = (request.url.hostname or "").strip("[]")
    if req_host and req_host not in {"localhost", "127.0.0.1", "0.0.0.0", "::1"}:
        return f"http://{req_host}:{port}/jam"
    lan_ip = _detect_lan_ip() or "localhost"
    return f"http://{lan_ip}:{port}/jam"


@app.on_event("startup")
def _startup() -> None:
    global _capture
    _capture = AudioCapture()
    if not _capture.start():
        print(
            "Audio_2_Visual: no audio device — features stay at zero until input is available."
        )


@app.on_event("shutdown")
def _shutdown() -> None:
    global _capture
    if _capture is not None:
        _capture.stop()
        _capture = None


@app.get("/", response_class=HTMLResponse)
async def index() -> HTMLResponse:
    path = STATIC_DIR / "index.html"
    return HTMLResponse(
        path.read_text(encoding="utf-8"),
        headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
    )


@app.get("/shader-demo", response_class=HTMLResponse)
async def shader_demo_page() -> HTMLResponse:
    """Alias of home — minimal UI is already shader-first."""
    return await index()


@app.get("/full", response_class=HTMLResponse)
async def full_console() -> HTMLResponse:
    """In demo mode the main page IS the console — redirect there."""
    return await index()


@app.get("/jam", response_class=HTMLResponse)
async def jam_page(request: Request) -> HTMLResponse:
    """Fullscreen shader demo for jam sessions — QR code injected inline."""
    jam_url = _best_jam_url(request)
    qr_data_url = _jam_qr_data_url(jam_url)
    html = (STATIC_DIR / "join.html").read_text(encoding="utf-8")
    html = html.replace("__QR_DATA_URL__", qr_data_url)
    html = html.replace("__JAM_URL__", jam_url)
    return HTMLResponse(
        html,
        headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
    )


@app.get("/join", response_class=HTMLResponse)
async def join_page(request: Request) -> HTMLResponse:
    """Alias of /jam so QR behavior stays identical in one place."""
    jam_url = _best_jam_url(request)
    qr_data_url = _jam_qr_data_url(jam_url)
    html = (STATIC_DIR / "jam.html").read_text(encoding="utf-8")
    html = html.replace("__QR_DATA_URL__", qr_data_url)
    html = html.replace("__JAM_URL__", jam_url)
    return HTMLResponse(
        html,
        headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
    )


@app.get("/api/model/list")
async def api_model_list() -> JSONResponse:
    """Return available checkpoint files + current load status."""
    models = []
    seen: set[str] = set()
    for d in _candidate_model_dirs():
        for f in sorted(d.iterdir()):
            if f.suffix in (".pt", ".safetensors") and f.is_file():
                key = str(f.resolve())
                if key not in seen:
                    seen.add(key)
                    models.append({"name": f.name, "path": str(f.resolve())})
    with _ai_state_lock:
        s = _ai_state
    return JSONResponse({
        "models": models,
        "loaded": s is not None,
        "model_name": s.checkpoint_path if s else None,
    })


@app.get("/api/model/status")
async def api_model_status() -> JSONResponse:
    with _ai_state_lock:
        s = _ai_state
    return JSONResponse({
        "loaded": s is not None,
        "model_name": s.checkpoint_path if s else None,
    })


@app.post("/api/model/load")
async def api_model_load(request: Request) -> JSONResponse:
    """Load a checkpoint at runtime. Body: {"path": "/absolute/path/to/model.pt"}"""
    global _ai_state, _preview_thread

    data = await request.json()
    raw_path = str(data.get("path", "")).strip()

    if not raw_path or ".." in raw_path:
        raise HTTPException(status_code=400, detail="Invalid path")
    p = Path(raw_path)
    if not p.is_file() or p.suffix not in (".pt", ".safetensors"):
        raise HTTPException(status_code=404, detail="Model file not found or unsupported format")

    loop = asyncio.get_running_loop()
    try:
        new_state = await loop.run_in_executor(None, _do_load_model, p)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    with _ai_state_lock:
        old = _ai_state
        _ai_state = new_state
    if old is not None:
        try:
            old.stop()
        except Exception:
            pass

    if _preview_thread is None or not _preview_thread.is_alive():
        _preview_thread = threading.Thread(target=_preview_worker, daemon=True, name="preview-worker")
        _preview_thread.start()

    return JSONResponse({"ok": True, "name": new_state.checkpoint_path})


@app.get("/static/{path:path}")
async def serve_static(path: str):
    file = STATIC_DIR / path
    if file.exists() and file.is_file():
        suffix = file.suffix.lower()
        media = {
            ".css": "text/css",
            ".js": "application/javascript",
            ".html": "text/html",
            ".png": "image/png",
            ".svg": "image/svg+xml",
        }.get(suffix, "application/octet-stream")
        return FileResponse(
            file,
            media_type=media,
            headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
        )
    return HTMLResponse("Not found", status_code=404)


async def _drain_client(ws: WebSocket) -> None:
    try:
        while True:
            await ws.receive()
    except WebSocketDisconnect:
        pass
    except Exception:
        pass


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    drain = asyncio.create_task(_drain_client(ws))
    try:
        hello = {
            "type": "init_state",
            "preset_names": ["Default"],
            "active_preset": "Default",
            "minimal": True,
        }
        await ws.send_text(json.dumps(hello))
        while True:
            await asyncio.sleep(1.0 / 60.0)
            if _capture is None:
                af = AudioFrame()
            else:
                af = _capture.latest_frame

            # Push preview bytes first when AI model is loaded
            with _preview_lock:
                frame_bytes = _preview_latest
            if frame_bytes is not None:
                await ws.send_bytes(frame_bytes)

            await ws.send_text(_meta_json(af))
    except WebSocketDisconnect:
        pass
    finally:
        drain.cancel()
        try:
            await drain
        except asyncio.CancelledError:
            pass
