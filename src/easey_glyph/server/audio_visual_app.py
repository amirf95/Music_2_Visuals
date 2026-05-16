"""Minimal FastAPI app: live audio features over WebSocket + static Audio_2_Visual UI.

No model, no glyph generation — only microphone/line-in analysis for the shader demo.
"""

from __future__ import annotations

import asyncio
import io
import json
import socket
from pathlib import Path

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, HTMLResponse

from easey_glyph.audio.capture import AudioCapture
from easey_glyph.audio.frame import AudioFrame

STATIC_DIR = Path(__file__).parent.parent / "static"

app = FastAPI(title="Audio_2_Visual", description="Live audio → WebGL (Emir Fenina)")

_capture: AudioCapture | None = None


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
            await ws.send_text(_meta_json(af))
    except WebSocketDisconnect:
        pass
    finally:
        drain.cancel()
        try:
            await drain
        except asyncio.CancelledError:
            pass
