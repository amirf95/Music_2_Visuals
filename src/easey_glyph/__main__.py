"""Audio_2_Visual — Emir Fenina.

Default (no --checkpoint): lightweight server — live mic/line-in → WebSocket → WebGL shader only.

With --checkpoint: full glyph generation console (legacy UI in full_app.html).

Usage:
    uv run python -m easey_glyph
    uv run python -m easey_glyph --checkpoint path/to/model.pt
"""

import argparse
import logging
import socket
import threading
import webbrowser
from pathlib import Path


def _get_lan_ip() -> str:
    """Return the machine's LAN IP (the one reachable from the hotspot)."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return socket.gethostbyname(socket.gethostname())


def _print_jam_banner(port: int) -> None:
    """Print the /join URL so devices on the same hotspot know where to connect."""
    ip = _get_lan_ip()
    join_url = f"http://{ip}:{port}/join"
    jam_url  = f"http://{ip}:{port}/jam"
    bar = "─" * 48
    print(f"\n  ┌{bar}┐")
    print(f"  │{'  JAM SESSION — share with devices on this network':^48}│")
    print(f"  │{'':48}│")
    print(f"  │  Join page (QR code):  {join_url:<24}│")
    print(f"  │  Direct audience URL:  {jam_url:<24}│")
    print(f"  │{'':48}│")
    print(f"  └{bar}┘\n")


def _maybe_open_browser(url: str, no_open: bool, delay_sec: float = 1.25) -> None:
    """Open the UI after a short delay so uvicorn has bound the port (avoids empty first tab)."""
    if no_open:
        return

    def _open() -> None:
        import time

        time.sleep(delay_sec)
        webbrowser.open(url)

    threading.Thread(target=_open, daemon=True).start()


def _ssl_kwargs(args: argparse.Namespace) -> dict:
    """Return SSL kwargs for uvicorn if --ssl was requested."""
    if not getattr(args, "ssl", False):
        return {}
    certs = Path(__file__).parent.parent.parent / "certs"
    key = certs / "localhost.key"
    crt = certs / "localhost.crt"
    if not key.exists() or not crt.exists():
        print("ERROR: SSL certs not found. Run first:  python scripts/gen_certs.py")
        raise SystemExit(1)
    return {"ssl_keyfile": str(key), "ssl_certfile": str(crt)}


def _run_demo_only(args: argparse.Namespace) -> None:
    """Full server without a pre-loaded checkpoint — user picks model from the UI."""
    from easey_glyph.server.app import app, set_shell_flags

    import uvicorn

    models_dir = Path(args.models_dir).resolve() if args.models_dir else (Path.cwd() / "models").resolve()
    set_shell_flags(True, models_dir if models_dir.is_dir() else None)

    scheme = "https" if getattr(args, "ssl", False) else "http"
    url = f"{scheme}://localhost:{args.port}"
    hostname = socket.gethostname()
    print("Audio_2_Visual — Emir Fenina")
    print("  No checkpoint — open the panel (C → AI Model) to load one at runtime.")
    print(f"  Open:       {url}")
    print(f"  Console:    {url}/full")
    print(f"  Also:       {scheme}://{hostname}.local:{args.port}\n")

    _print_jam_banner(args.port)
    _maybe_open_browser(url, args.no_open)

    uvicorn.run(
        app,
        host=args.host,
        port=args.port,
        log_level="warning",
        ws="wsproto",
        **_ssl_kwargs(args),
    )


def _run_full_server(args: argparse.Namespace) -> None:
    import torch

    print("Audio_2_Visual — full console (glyph generation)")
    print(f"  Device: {args.device}")
    print(f"  Checkpoint: {args.checkpoint}")

    # Device selection
    if args.device == "auto":
        if torch.cuda.is_available():
            device = torch.device("cuda")
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            device = torch.device("mps")
        else:
            device = torch.device("cpu")
    else:
        device = torch.device(args.device)

    if device.type == "cuda":
        torch.set_float32_matmul_precision("high")
        torch.backends.cudnn.benchmark = True

    from easey_glyph.render.pipeline import load_model

    model, model_cfg = load_model(args.checkpoint, device)

    if device.type == "cuda":
        import warnings

        warnings.filterwarnings("ignore", message=".*Online softmax is disabled.*")
        print("Compiling FlowUNet with torch.compile (one-time warmup)...")
        model = torch.compile(model)

    superres_model = None
    if args.superres:
        from easey_glyph.model.superres import load_superres

        superres_model = load_superres(args.superres, device)
        if device.type == "cuda":
            superres_model = superres_model.half()
            print("SuperRes: fp16 enabled")

    coreml_model = None
    coreml_superres = None
    if args.coreml_unet or args.coreml_superres:
        from easey_glyph.model.coreml_backend import CoreMLFlowModel, CoreMLSuperRes

        if args.coreml_unet:
            coreml_model = CoreMLFlowModel(args.coreml_unet)
            print(f"CoreML FlowUNet: {args.coreml_unet}")
        if args.coreml_superres:
            coreml_superres = CoreMLSuperRes(args.coreml_superres)
            print(f"CoreML SuperRes: {args.coreml_superres}")

    from easey_glyph.server.state import ServerState

    ck_name = Path(args.checkpoint).name

    state = ServerState(
        model,
        model_cfg,
        device,
        steps=args.steps,
        preview_size=args.preview_size,
        pool_size=args.pool_size,
        checkpoint_path=ck_name,
    )
    state.grid_pool.update_solver(args.solver)
    state.grid_pool.update_schedule(args.schedule)
    state.grid_pool.update_cfg(cfg_scale=args.cfg_scale, cfg_audio=args.cfg_audio)
    if superres_model is not None:
        state.superres_model = superres_model
    if coreml_model is not None:
        state.coreml_model = coreml_model
        state.grid_pool.coreml_model = coreml_model
    if coreml_superres is not None:
        state.coreml_superres = coreml_superres

    state.target_fps = float(args.target_fps)
    state.output_size = tuple(args.output_size)
    state.output_base = max(args.output_size)

    state.start()

    from easey_glyph.output import HAS_NDI, HAS_SYPHON, HAS_SPOUT

    if args.ndi:
        if HAS_NDI:
            state.start_output_sender("ndi", args.ndi_name)
        else:
            print("  Warning: --ndi requested but cyndilib not installed (pip install cyndilib)")
    if args.syphon:
        if HAS_SYPHON:
            state.start_output_sender("syphon")
        else:
            print("  Warning: --syphon requested but syphon-python not installed")
    if args.spout:
        if HAS_SPOUT:
            state.start_output_sender("spout")
        else:
            print("  Warning: --spout requested but SpoutGL not installed")
    if args.record:
        state.start_recording(args.record)

    if args.midi:
        state.start_midi(args.midi_port)

    solver_label = args.solver.capitalize()
    nfe = args.steps * (2 if args.solver in ("heun", "midpoint") else 1)
    cfg_str = f", CFG {args.cfg_scale} ({args.cfg_audio})" if args.cfg_scale > 0 else ""
    print(f"  Solver: {solver_label} {args.steps} steps ({nfe} NFE, {args.schedule}){cfg_str}")
    print(f"  Pool: {state.grid_pool.pool_size} (refill below {state.grid_pool.low_water})")
    print(f"  Target FPS: {int(state.target_fps)}")
    print(f"  Output: {state.output_size[0]}x{state.output_size[1]}")
    if state.output_enabled:
        senders = [s.name for s in state.output_senders]
        if state.png_recorder and state.png_recorder.active:
            senders.append("Recording")
        print(f"  Active outputs: {', '.join(senders)}")

    from easey_glyph.server.app import app, set_shell_flags, set_state

    models_dir = Path(args.models_dir).resolve() if args.models_dir else Path("models").resolve()
    set_shell_flags(args.audio_visual, models_dir if models_dir.is_dir() else None)
    set_state(state)

    scheme = "https" if getattr(args, "ssl", False) else "http"
    url = f"{scheme}://localhost:{args.port}"
    hostname = socket.gethostname()
    print(f"\n  Open: {url}")
    if args.audio_visual:
        print("  UI: minimal Audio_2_Visual at / (glyph preview + model remix)")
        print(f"  Full console: {url}/full")
    else:
        print(f"  Shader-only shell: {url}/shader-demo")
    print(f"  Mobile: {scheme}://{hostname}.local:{args.port}\n")

    _print_jam_banner(args.port)
    _maybe_open_browser(url, args.no_open)

    import uvicorn

    try:
        uvicorn.run(
            app,
            host=args.host,
            port=args.port,
            log_level="warning",
            ws="wsproto",
            **_ssl_kwargs(args),
        )
    finally:
        state.stop()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Audio_2_Visual — Emir Fenina (demo by default; add --checkpoint for full UI)"
    )
    parser.add_argument(
        "--checkpoint",
        type=str,
        default=None,
        help="Model checkpoint for full glyph console (omit for shader-only demo server)",
    )
    parser.add_argument(
        "--audio-visual",
        action="store_true",
        help="Serve minimal Audio_2_Visual UI at / (requires --checkpoint); use /full for full console",
    )
    parser.add_argument(
        "--models-dir",
        type=str,
        default=None,
        help="Folder scanned for realtime checkpoints (default: ./models next to CWD)",
    )
    parser.add_argument("--port", type=int, default=8420, help="Server port (default: 8420)")
    parser.add_argument(
        "--host", type=str, default="0.0.0.0", help="Bind address (default: 0.0.0.0)"
    )
    parser.add_argument(
        "--device",
        type=str,
        default="auto",
        help="Device for full server: auto, cuda, cpu (ignored for demo-only)",
    )
    parser.add_argument("--steps", type=int, default=8, help="Initial ODE steps")
    parser.add_argument(
        "--solver",
        type=str,
        default="euler",
        choices=["euler", "heun", "midpoint"],
        help="ODE solver",
    )
    parser.add_argument(
        "--schedule",
        type=str,
        default="uniform",
        choices=["uniform", "cosine", "poly"],
        help="Time step schedule",
    )
    parser.add_argument(
        "--cfg-scale",
        type=float,
        default=2.0,
        help="Classifier-free guidance scale (0=off). Default 2 enables audio-conditioned "
        "generation + mood bridge (spectral centroid / RMS reshape CFG tensor). Use 0 for fastest unconditional pool.",
    )
    parser.add_argument(
        "--cfg-audio",
        type=str,
        default="live",
        choices=["random", "live"],
        help="CFG conditioning: live mic features (default, ties AI to music) or random.",
    )
    parser.add_argument("--preview-size", type=int, default=512, help="Preview resolution")
    parser.add_argument("--superres", type=str, default=None, help="Super-resolution checkpoint")
    parser.add_argument("--no-open", action="store_true", help="Do not open a browser tab")
    parser.add_argument(
        "--output-size",
        type=int,
        nargs=2,
        default=[1920, 1080],
        metavar=("W", "H"),
        help="Output resolution",
    )
    parser.add_argument("--target-fps", type=int, default=60, help="Render target FPS")
    parser.add_argument("--ndi", action="store_true", help="Auto-start NDI sender")
    parser.add_argument(
        "--ndi-name",
        type=str,
        default="Audio_2_Visual",
        help="NDI sender display name",
    )
    parser.add_argument("--syphon", action="store_true", help="Auto-start Syphon (macOS)")
    parser.add_argument("--spout", action="store_true", help="Auto-start Spout (Windows)")
    parser.add_argument("--record", type=str, default=None, metavar="DIR", help="PNG recording dir")
    parser.add_argument("--midi", action="store_true", help="Enable MIDI input")
    parser.add_argument("--midi-port", type=str, default=None, help="MIDI port name")
    parser.add_argument("--pool-size", type=int, default=64, help="Grid pool size")
    parser.add_argument("--debug-beat", action="store_true", help="Verbose beat detection logs")
    parser.add_argument("--coreml-unet", type=str, default=None, help="CoreML FlowUNet path")
    parser.add_argument("--coreml-superres", type=str, default=None, help="CoreML SuperRes path")
    parser.add_argument(
        "--ssl",
        action="store_true",
        help="Serve over HTTPS using certs/localhost.crt + certs/localhost.key (run scripts/gen_certs.py first)",
    )
    args = parser.parse_args()

    if args.debug_beat:
        logging.basicConfig(level=logging.WARNING, format="%(message)s")
        logging.getLogger("easey_glyph.audio.beat").setLevel(logging.DEBUG)

    if args.checkpoint is None:
        _run_demo_only(args)
    else:
        _run_full_server(args)


if __name__ == "__main__":
    main()
