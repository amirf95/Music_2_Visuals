"""
Generate all UML / software-engineering diagrams for EASEy-GLYPH.
Run: python resources/diagrams/generate_diagrams.py
Output: resources/diagrams/*.png
"""

import os
import textwrap
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import matplotlib.patches as mp
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
from matplotlib.lines import Line2D

OUT = os.path.dirname(os.path.abspath(__file__))

# ─────────────────────────────────────────────────────────────────────────────
# Shared style
# ─────────────────────────────────────────────────────────────────────────────
BG   = "#0d1117"
FG   = "#e6edf3"
ACC1 = "#58a6ff"   # blue
ACC2 = "#3fb950"   # green
ACC3 = "#f78166"   # red/orange
ACC4 = "#d2a8ff"   # purple
ACC5 = "#ffa657"   # amber
ACC6 = "#79c0ff"   # light blue
GREY = "#30363d"

def new_fig(w=14, h=9, title=""):
    fig, ax = plt.subplots(figsize=(w, h), facecolor=BG)
    ax.set_facecolor(BG)
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.axis("off")
    if title:
        ax.text(0.5, 0.97, title, ha="center", va="top",
                fontsize=15, fontweight="bold", color=FG,
                fontfamily="monospace")
    return fig, ax

def box(ax, x, y, w, h, label, fontsize=9, color=ACC1, alpha=0.18,
        wrap=False, sublabel=""):
    rect = FancyBboxPatch((x - w/2, y - h/2), w, h,
                          boxstyle="round,pad=0.01",
                          linewidth=1.5, edgecolor=color,
                          facecolor=color, alpha=alpha)
    ax.add_patch(rect)
    lines = textwrap.wrap(label, 18) if wrap else [label]
    total = len(lines)
    for i, line in enumerate(lines):
        offset = (i - (total - 1) / 2) * 0.018
        ax.text(x, y + offset + (0.015 if sublabel else 0),
                line, ha="center", va="center",
                fontsize=fontsize, color=FG, fontfamily="monospace",
                fontweight="bold")
    if sublabel:
        ax.text(x, y - 0.025, sublabel, ha="center", va="center",
                fontsize=7, color=color, fontfamily="monospace")

def arrow(ax, x1, y1, x2, y2, color=ACC1, label="", lw=1.5):
    ax.annotate("", xy=(x2, y2), xytext=(x1, y1),
                arrowprops=dict(arrowstyle="-|>", color=color, lw=lw))
    if label:
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        ax.text(mx + 0.01, my, label, fontsize=7, color=color,
                fontfamily="monospace")

def dashed_arrow(ax, x1, y1, x2, y2, color=ACC4, label=""):
    ax.annotate("", xy=(x2, y2), xytext=(x1, y1),
                arrowprops=dict(arrowstyle="-|>", color=color, lw=1.2,
                                linestyle="dashed"))
    if label:
        mx, my = (x1 + x2) / 2, (y1 + y2) / 2
        ax.text(mx + 0.01, my, label, fontsize=7, color=color,
                fontfamily="monospace")

def save(fig, name):
    path = os.path.join(OUT, name)
    fig.savefig(path, dpi=150, bbox_inches="tight", facecolor=BG)
    plt.close(fig)
    print(f"  Saved {name}")


# ═══════════════════════════════════════════════════════════════════════════
# 01 — System Architecture Diagram
# ═══════════════════════════════════════════════════════════════════════════
def diagram_system_architecture():
    fig, ax = new_fig(16, 10, "EASEy-GLYPH — System Architecture")

    layers = [
        (0.5, 0.82, "PRESENTATION LAYER", "Browser: WebGL2 · Three.js · Control Panel", ACC1),
        (0.5, 0.60, "APPLICATION LAYER",  "FastAPI + asyncio: WebSocket · HTTP · Render Loop", ACC2),
        (0.5, 0.38, "CORE DOMAIN",        "Audio Engine · FlowUNet · GridPool · Render Pipeline", ACC5),
        (0.5, 0.16, "INFRASTRUCTURE",     "sounddevice · PyTorch · librosa · Pillow · safetensors", GREY),
    ]
    for x, y, title, sub, col in layers:
        rect = FancyBboxPatch((0.06, y - 0.10), 0.88, 0.20,
                              boxstyle="round,pad=0.01",
                              linewidth=2, edgecolor=col,
                              facecolor=col, alpha=0.12)
        ax.add_patch(rect)
        ax.text(0.12, y + 0.04, title, fontsize=11, fontweight="bold",
                color=col, fontfamily="monospace")
        ax.text(0.12, y - 0.03, sub, fontsize=9, color=FG,
                fontfamily="monospace")

    # Sub-boxes inside Application layer
    for xi, lbl in [(0.25, "WebSocket\nEndpoint"),
                    (0.50, "_shared_\nrender_loop"),
                    (0.75, "HTTP\nRoutes")]:
        box(ax, xi, 0.60, 0.18, 0.10, lbl, fontsize=8, color=ACC2, alpha=0.3)

    # Sub-boxes inside Core layer
    for xi, lbl in [(0.22, "AudioCapture\n+ Analyzer"),
                    (0.50, "FlowUNet\n34M params"),
                    (0.78, "GridPool\n+ Render")]:
        box(ax, xi, 0.38, 0.20, 0.10, lbl, fontsize=8, color=ACC5, alpha=0.3)

    # Arrows between layers
    arrow(ax, 0.50, 0.72, 0.50, 0.70, color=ACC1, label="WebSocket binary+JSON")
    arrow(ax, 0.50, 0.70, 0.50, 0.72, color=ACC2)
    arrow(ax, 0.50, 0.50, 0.50, 0.48, color=ACC2)
    arrow(ax, 0.50, 0.48, 0.50, 0.50, color=ACC5)
    arrow(ax, 0.50, 0.28, 0.50, 0.26, color=ACC5)

    save(fig, "01_system_architecture.png")


# ═══════════════════════════════════════════════════════════════════════════
# 02 — Class Diagram
# ═══════════════════════════════════════════════════════════════════════════
def diagram_class():
    fig, ax = new_fig(18, 11, "EASEy-GLYPH — Class Diagram (Simplified)")

    classes = [
        # (cx, cy, name, attrs, methods, color)
        (0.13, 0.75, "AudioCapture",
         ["device: str", "sample_rate: int", "_stream"],
         ["start()", "stop()", "latest_frame → AudioFrame"], ACC1),

        (0.13, 0.40, "AudioFrame",
         ["bpm: float", "is_beat: bool", "beat_phase: float",
          "rms, bass, mid, treble", "onset_strength: float", "spectral_*"],
         ["(frozen dataclass)"], ACC1),

        (0.50, 0.75, "ServerState",
         ["model: FlowUNet", "capture: AudioCapture",
          "mode: str", "pool: GridPool",
          "preview_size: int", "steps: int"],
         ["get_audio_frame()", "start()", "stop()"], ACC2),

        (0.50, 0.40, "GridPool",
         ["_queue: Queue", "pool_size: int", "low_water: int",
          "_worker: Thread"],
         ["start()", "next_grid()", "_fill_loop()"], ACC5),

        (0.84, 0.75, "FlowUNet",
         ["encoder: nn.ModuleList", "decoder: nn.ModuleList",
          "audio_embed: Linear", "time_embed"],
         ["forward(x, t, audio)", "sample(audio, steps)"], ACC4),

        (0.84, 0.40, "RenderPipeline",
         ["model: FlowUNet", "device: str",
          "superres: SuperResCNN"],
         ["load_model(path)", "generate_single_grid(audio)",
          "render_pixel_frame(grid)"], ACC3),
    ]

    for cx, cy, name, attrs, methods, col in classes:
        W, H = 0.22, 0.28
        # outer box
        rect = FancyBboxPatch((cx - W/2, cy - H/2), W, H,
                              boxstyle="round,pad=0.005",
                              linewidth=1.5, edgecolor=col,
                              facecolor=col, alpha=0.12)
        ax.add_patch(rect)
        # header
        ax.text(cx, cy + H/2 - 0.025, name, ha="center", va="center",
                fontsize=9, fontweight="bold", color=col,
                fontfamily="monospace")
        # divider
        ax.plot([cx - W/2 + 0.005, cx + W/2 - 0.005],
                [cy + H/2 - 0.05, cy + H/2 - 0.05], color=col, lw=0.8)
        # attrs
        for i, a in enumerate(attrs):
            ax.text(cx - W/2 + 0.01, cy + H/2 - 0.075 - i * 0.028,
                    a, fontsize=6.5, color=FG, fontfamily="monospace")
        # divider 2
        div2y = cy + H/2 - 0.075 - len(attrs) * 0.028 - 0.008
        ax.plot([cx - W/2 + 0.005, cx + W/2 - 0.005],
                [div2y, div2y], color=col, lw=0.8, linestyle="--")
        for i, m in enumerate(methods):
            ax.text(cx - W/2 + 0.01, div2y - 0.02 - i * 0.025,
                    m, fontsize=6.5, color=col, fontfamily="monospace")

    # Relationships
    arrow(ax, 0.13, 0.62, 0.13, 0.54, color=FG, label="produces")
    arrow(ax, 0.26, 0.75, 0.39, 0.75, color=FG, label="owns")
    arrow(ax, 0.50, 0.62, 0.50, 0.54, color=FG, label="manages")
    arrow(ax, 0.61, 0.75, 0.73, 0.75, color=FG, label="uses")
    dashed_arrow(ax, 0.73, 0.40, 0.61, 0.40, color=ACC4, label="calls")
    arrow(ax, 0.37, 0.40, 0.50, 0.55, color=FG, label="reads")

    save(fig, "02_class_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 03 — Use Case Diagram
# ═══════════════════════════════════════════════════════════════════════════
def diagram_use_case():
    fig, ax = new_fig(16, 10, "EASEy-GLYPH — Use Case Diagram")

    # System boundary
    rect = FancyBboxPatch((0.20, 0.08), 0.60, 0.84,
                          boxstyle="round,pad=0.01",
                          linewidth=2, edgecolor=ACC1,
                          facecolor=ACC1, alpha=0.05)
    ax.add_patch(rect)
    ax.text(0.50, 0.94, "EASEy-GLYPH System", ha="center", fontsize=10,
            color=ACC1, fontfamily="monospace")

    use_cases = [
        (0.50, 0.82, "Launch Visualizer"),
        (0.50, 0.70, "Select Audio Source\n(Mic / File / Idle)"),
        (0.50, 0.58, "Select Visual Mode\n(Shader / 3D)"),
        (0.50, 0.46, "Load AI Checkpoint"),
        (0.50, 0.34, "Adjust Parameters\n& Presets"),
        (0.50, 0.22, "Connect MIDI / Spotify"),
        (0.50, 0.12, "Export via NDI / Spout"),
    ]
    for x, y, label in use_cases:
        ellipse = mpatches.Ellipse((x, y), 0.30, 0.09,
                                   linewidth=1.5, edgecolor=ACC2,
                                   facecolor=ACC2, alpha=0.18)
        ax.add_patch(ellipse)
        ax.text(x, y, label, ha="center", va="center",
                fontsize=8, color=FG, fontfamily="monospace")

    # Actors
    def actor(ax, x, y, name):
        ax.plot(x, y + 0.06, "o", color=FG, ms=10)
        ax.plot([x, x], [y + 0.01, y - 0.04], color=FG, lw=1.5)
        ax.plot([x - 0.04, x + 0.04], [y - 0.01, y - 0.01], color=FG, lw=1.5)
        ax.plot([x, x - 0.03], [y - 0.04, y - 0.09], color=FG, lw=1.5)
        ax.plot([x, x + 0.03], [y - 0.04, y - 0.09], color=FG, lw=1.5)
        ax.text(x, y - 0.12, name, ha="center", fontsize=8,
                color=FG, fontfamily="monospace")

    actor(ax, 0.09, 0.62, "VJ /\nPerformer")
    actor(ax, 0.91, 0.62, "MIDI\nController")
    actor(ax, 0.09, 0.22, "Spotify\nAPI")
    actor(ax, 0.91, 0.22, "NDI / Spout\nReceiver")

    # Connect actors to use cases
    for uc_y in [0.82, 0.70, 0.58, 0.46, 0.34]:
        ax.plot([0.12, 0.35], [0.62, uc_y], color=GREY, lw=1)
    ax.plot([0.12, 0.35], [0.22, 0.22], color=GREY, lw=1)
    ax.plot([0.88, 0.65], [0.62, 0.34], color=GREY, lw=1)
    ax.plot([0.88, 0.65], [0.22, 0.12], color=GREY, lw=1)

    save(fig, "03_use_case_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 04 — Sequence Diagram (Beat-driven frame generation)
# ═══════════════════════════════════════════════════════════════════════════
def diagram_sequence():
    fig, ax = new_fig(18, 11, "EASEy-GLYPH — Sequence Diagram: Beat-Driven Frame Generation")

    lifelines = [
        (0.10, "Browser"),
        (0.25, "WebSocket\n/ws"),
        (0.40, "_shared_\nrender_loop"),
        (0.55, "GridPool"),
        (0.70, "FlowUNet"),
        (0.85, "AudioCapture"),
    ]

    TOP = 0.88
    BOT = 0.04

    for x, name in lifelines:
        ax.plot([x, x], [TOP - 0.05, BOT], color=GREY, lw=1, linestyle="--")
        box(ax, x, TOP, 0.10, 0.07, name, fontsize=8, color=ACC1, alpha=0.25)

    def msg(y, x1, x2, label, col=FG, ret=False):
        style = "<-" if ret else "-|>"
        ax.annotate("", xy=(x2, y), xytext=(x1, y),
                    arrowprops=dict(arrowstyle=style, color=col, lw=1.2,
                                   linestyle="dashed" if ret else "solid"))
        mx = (x1 + x2) / 2
        ax.text(mx, y + 0.012, label, ha="center", fontsize=7.5,
                color=col, fontfamily="monospace")

    def act(ax, x, y, h, col=ACC2):
        ax.add_patch(FancyBboxPatch((x - 0.015, y - h), 0.03, h,
                                   boxstyle="square,pad=0",
                                   facecolor=col, alpha=0.5,
                                   edgecolor=col))

    steps = [
        (0.80, 0.85, 0.40, "AudioCapture → AudioFrame (60 FPS)", ACC5),
        (0.74, 0.85, 0.40, "is_beat = True", ACC5),
        (0.68, 0.40, 0.55, "next_grid()", ACC2),
        (0.62, 0.55, 0.70, "generate_single_grid(audio_features)", ACC4),
        (0.56, 0.70, 0.55, "return glyph_grid", ACC4, True),
        (0.50, 0.55, 0.40, "return grid (from queue)", ACC2, True),
        (0.44, 0.40, 0.40, "SLERP(prev, new, beat_phase)", ACC2),
        (0.38, 0.40, 0.40, "render_pixel_frame(grid)", ACC2),
        (0.32, 0.40, 0.25, "send binary JPEG frame", ACC1),
        (0.26, 0.40, 0.25, "send JSON meta", ACC1),
        (0.20, 0.25, 0.10, "binary ArrayBuffer", ACC1, True),
        (0.14, 0.25, 0.10, "JSON: {bpm, rms, ...}", ACC1, True),
        (0.08, 0.10, 0.25, "requestAnimationFrame → draw", ACC6),
    ]

    for row in steps:
        y = row[0]
        x1, x2, label = row[1], row[2], row[3]
        col = row[4] if len(row) > 4 else FG
        ret = row[5] if len(row) > 5 else False
        msg(y, x1, x2, label, col, ret)

    save(fig, "04_sequence_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 05 — Flowchart: Server Startup
# ═══════════════════════════════════════════════════════════════════════════
def diagram_flowchart_startup():
    fig, ax = new_fig(12, 14, "EASEy-GLYPH — Server Startup Flowchart")

    nodes = [
        (0.50, 0.93, "START", "oval", ACC2),
        (0.50, 0.82, "Parse CLI Arguments", "rect", ACC1),
        (0.50, 0.71, "Checkpoint\nprovided?", "diamond", ACC5),
        (0.50, 0.60, "Load FlowUNet\nfrom .safetensors", "rect", ACC4),
        (0.50, 0.49, "Create GridPool\n(bg thread)", "rect", ACC4),
        (0.50, 0.38, "Create AudioCapture\n+ start()", "rect", ACC1),
        (0.50, 0.27, "Launch FastAPI\n+ asyncio event loop", "rect", ACC2),
        (0.50, 0.16, "_shared_render_loop\n(asyncio Task)", "rect", ACC2),
        (0.50, 0.06, "Serve /demo\nWait for WebSocket", "oval", ACC3),
        (0.82, 0.71, "Audio-only\ndemo mode", "rect", ACC3),
    ]

    def draw_node(ax, x, y, label, shape, col):
        if shape == "oval":
            e = mpatches.Ellipse((x, y), 0.28, 0.065,
                                 linewidth=1.5, edgecolor=col,
                                 facecolor=col, alpha=0.2)
            ax.add_patch(e)
        elif shape == "diamond":
            pts = np.array([[x, y + 0.04], [x + 0.16, y],
                            [x, y - 0.04], [x - 0.16, y]])
            ax.add_patch(plt.Polygon(pts, closed=True, linewidth=1.5,
                                     edgecolor=col, facecolor=col, alpha=0.2))
        else:
            rect = FancyBboxPatch((x - 0.14, y - 0.038), 0.28, 0.076,
                                  boxstyle="round,pad=0.005",
                                  linewidth=1.5, edgecolor=col,
                                  facecolor=col, alpha=0.2)
            ax.add_patch(rect)
        ax.text(x, y, label, ha="center", va="center",
                fontsize=8.5, color=FG, fontfamily="monospace")

    for x, y, lbl, shape, col in nodes:
        draw_node(ax, x, y, lbl, shape, col)

    # Arrows down main flow
    ys = [0.93, 0.82, 0.71, 0.60, 0.49, 0.38, 0.27, 0.16, 0.06]
    for i in range(len(ys) - 1):
        if i == 1:  # skip diamond → next
            arrow(ax, 0.50, ys[i] - 0.04, 0.50, ys[i+1] + 0.04, color=ACC2, label="Yes")
        else:
            arrow(ax, 0.50, ys[i] - 0.04, 0.50, ys[i+1] + 0.04, color=ACC2)

    # No branch from diamond
    arrow(ax, 0.66, 0.71, 0.74, 0.71, color=ACC3, label="No")

    save(fig, "05_flowchart_startup.png")


# ═══════════════════════════════════════════════════════════════════════════
# 06 — Flowchart: Audio Processing Pipeline
# ═══════════════════════════════════════════════════════════════════════════
def diagram_flowchart_audio():
    fig, ax = new_fig(14, 12, "EASEy-GLYPH — Audio Processing Pipeline Flowchart")

    steps = [
        (0.50, 0.92, "Microphone / File Input\n(sounddevice callback)", ACC1),
        (0.50, 0.80, "2 048-sample buffer\n@ 44 100 Hz", ACC1),
        (0.50, 0.68, "librosa STFT\n(FFT → spectrogram)", ACC5),
        (0.50, 0.56, "Extract 12 Features\nbass, mid, treble, RMS,\nonset, centroid, flux…", ACC5),
        (0.50, 0.44, "Normalise [0, 1]\n+ EMA smoothing", ACC5),
        (0.50, 0.32, "beat_this BPM track\nis_beat detection", ACC2),
        (0.25, 0.20, "Update\nAudioFrame", ACC2),
        (0.75, 0.20, "Trigger GridPool\nnext_grid()", ACC4),
        (0.50, 0.09, "Publish to\nShaderUniforms + WebSocket JSON", ACC1),
    ]

    for x, y, lbl, col in steps:
        box(ax, x, y, 0.38, 0.085, lbl, fontsize=8.5, color=col, alpha=0.22, wrap=False)

    # Main arrows
    main_ys = [0.92, 0.80, 0.68, 0.56, 0.44, 0.32]
    for i in range(len(main_ys) - 1):
        arrow(ax, 0.50, main_ys[i] - 0.043, 0.50, main_ys[i+1] + 0.043, color=ACC5)

    # Branch from beat detection
    arrow(ax, 0.37, 0.32, 0.25, 0.245, color=ACC2, label="AudioFrame")
    arrow(ax, 0.63, 0.32, 0.75, 0.245, color=ACC4, label="on is_beat")

    # Converge to publish
    arrow(ax, 0.25, 0.155, 0.44, 0.115, color=ACC2)
    arrow(ax, 0.75, 0.155, 0.56, 0.115, color=ACC4)

    save(fig, "06_flowchart_audio_pipeline.png")


# ═══════════════════════════════════════════════════════════════════════════
# 07 — Component Diagram
# ═══════════════════════════════════════════════════════════════════════════
def diagram_component():
    fig, ax = new_fig(16, 10, "EASEy-GLYPH — Component Diagram")

    components = [
        # (cx, cy, name, sub, col)
        (0.12, 0.75, "audio/capture.py",   "sounddevice\nInputStream", ACC1),
        (0.12, 0.50, "audio/analyzer.py",  "librosa STFT\n12 features", ACC1),
        (0.12, 0.25, "audio/beat.py",      "beat_this\nBPM + phase", ACC1),
        (0.38, 0.62, "server/state.py",    "ServerState\nGridPool", ACC2),
        (0.38, 0.35, "render/pipeline.py", "load_model()\ngenerate_grid()", ACC5),
        (0.62, 0.75, "server/app.py",      "FastAPI\nrender_loop", ACC2),
        (0.62, 0.45, "model/unet.py",      "FlowUNet\n34M params", ACC4),
        (0.62, 0.20, "model/superres.py",  "SuperRes CNN\n779K params", ACC4),
        (0.87, 0.75, "static/demo.html",   "Browser UI\nControl Panel", ACC6),
        (0.87, 0.50, "static/shader_demo.js","WebGL2 shaders\nThree.js", ACC6),
        (0.87, 0.25, "output/ndi_sender.py","NDI / Spout\nSyphon", ACC3),
    ]

    for cx, cy, name, sub, col in components:
        W, H = 0.16, 0.12
        rect = FancyBboxPatch((cx - W/2, cy - H/2), W, H,
                              boxstyle="round,pad=0.005",
                              linewidth=1.5, edgecolor=col,
                              facecolor=col, alpha=0.18)
        ax.add_patch(rect)
        # component stereotype symbol
        ax.text(cx - W/2 + 0.01, cy + H/2 - 0.015, "«component»",
                fontsize=6, color=col, fontfamily="monospace")
        ax.text(cx, cy + 0.01, name, ha="center", va="center",
                fontsize=7.5, fontweight="bold", color=FG, fontfamily="monospace")
        ax.text(cx, cy - 0.025, sub, ha="center", va="center",
                fontsize=7, color=col, fontfamily="monospace")

    edges = [
        (0.12, 0.50, 0.30, 0.62),
        (0.12, 0.25, 0.30, 0.62),
        (0.30, 0.62, 0.54, 0.75),
        (0.30, 0.35, 0.54, 0.45),
        (0.38, 0.56, 0.38, 0.41),
        (0.54, 0.75, 0.79, 0.75),
        (0.54, 0.75, 0.79, 0.50),
        (0.54, 0.45, 0.54, 0.25),
        (0.62, 0.38, 0.79, 0.25),
        (0.20, 0.50, 0.30, 0.35),
    ]
    for x1, y1, x2, y2 in edges:
        arrow(ax, x1, y1, x2, y2, color=GREY)

    save(fig, "07_component_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 08 — Deployment Diagram
# ═══════════════════════════════════════════════════════════════════════════
def diagram_deployment():
    fig, ax = new_fig(16, 10, "EASEy-GLYPH — Deployment Diagram")

    def node(ax, x, y, w, h, name, col):
        # 3D box effect
        off = 0.02
        rect_back = FancyBboxPatch((x - w/2 + off, y - h/2 + off), w, h,
                                   boxstyle="square,pad=0",
                                   linewidth=1, edgecolor=col,
                                   facecolor=BG, alpha=1.0)
        rect_front = FancyBboxPatch((x - w/2, y - h/2), w, h,
                                    boxstyle="round,pad=0.005",
                                    linewidth=2, edgecolor=col,
                                    facecolor=col, alpha=0.14)
        ax.add_patch(rect_back)
        ax.add_patch(rect_front)
        ax.text(x, y + h/2 - 0.03, f"«node»", ha="center",
                fontsize=7, color=col, fontfamily="monospace")
        ax.text(x, y + h/2 - 0.065, name, ha="center",
                fontsize=9, fontweight="bold", color=col, fontfamily="monospace")

    nodes_def = [
        (0.18, 0.65, 0.28, 0.50, "Performance PC\nWindows / Linux", ACC1),
        (0.58, 0.65, 0.28, 0.50, "Browser\nChrome / Firefox", ACC2),
        (0.18, 0.18, 0.28, 0.22, "MIDI Controller\n(USB HID)", ACC5),
        (0.58, 0.18, 0.28, 0.22, "NDI Receiver\nOBS / Resolume", ACC3),
        (0.88, 0.50, 0.18, 0.22, "Spotify API\n(HTTPS)", ACC4),
    ]
    for x, y, w, h, name, col in nodes_def:
        node(ax, x, y, w, h, name, col)

    # Artifacts inside PC node
    artifacts = [
        (0.18, 0.73, "FastAPI server\n:8000", ACC1),
        (0.18, 0.60, "FlowUNet\n(.safetensors)", ACC4),
        (0.18, 0.50, "AudioCapture\n(sounddevice)", ACC5),
    ]
    for x, y, lbl, col in artifacts:
        ax.text(x, y, lbl, ha="center", va="center",
                fontsize=7.5, color=col, fontfamily="monospace",
                bbox=dict(boxstyle="round,pad=0.2", facecolor=col, alpha=0.18,
                          edgecolor=col))

    # Artifacts inside Browser node
    for x, y, lbl, col in [
        (0.58, 0.73, "WebGL2 Canvas\n(shader_demo.js)", ACC2),
        (0.58, 0.60, "Three.js Canvas\n(three_fx.js)", ACC2),
        (0.58, 0.50, "Control Panel\n(demo.html)", ACC6),
    ]:
        ax.text(x, y, lbl, ha="center", va="center",
                fontsize=7.5, color=col, fontfamily="monospace",
                bbox=dict(boxstyle="round,pad=0.2", facecolor=col, alpha=0.18,
                          edgecolor=col))

    # Connections
    arrow(ax, 0.32, 0.65, 0.44, 0.65, color=ACC1, label="WebSocket ws://")
    arrow(ax, 0.44, 0.60, 0.32, 0.60, color=ACC2, label="JSON control msgs")
    arrow(ax, 0.18, 0.40, 0.18, 0.29, color=ACC5, label="USB/MIDI events")
    arrow(ax, 0.32, 0.52, 0.44, 0.25, color=ACC3, label="NDI stream")
    arrow(ax, 0.79, 0.50, 0.88, 0.50, color=ACC4, label="HTTPS OAuth")

    save(fig, "08_deployment_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 09 — Gantt / Timetable
# ═══════════════════════════════════════════════════════════════════════════
def diagram_gantt():
    fig, ax = plt.subplots(figsize=(16, 8), facecolor=BG)
    ax.set_facecolor(BG)

    tasks = [
        ("Research & Requirements",        1,  3, ACC1),
        ("Audio Engine (capture+analysis)", 3,  6, ACC5),
        ("FlowUNet Model Design",           4,  8, ACC4),
        ("Model Training (abstract style)", 6, 10, ACC4),
        ("Render Pipeline",                 8, 11, ACC3),
        ("WebGL2 Shader Modes",             9, 12, ACC2),
        ("Three.js 3D Modes",              10, 13, ACC2),
        ("FastAPI Server + WebSocket",     10, 13, ACC1),
        ("Additional Art Styles (×7)",     11, 15, ACC4),
        ("MIDI + Spotify Integration",     13, 15, ACC5),
        ("NDI / Spout / Syphon Output",    13, 16, ACC3),
        ("Performance Optimisation",       15, 17, ACC6),
        ("Testing & Documentation",        16, 18, ACC2),
        ("Presentation & Submission",      17, 18, ACC1),
    ]

    n = len(tasks)
    ax.set_xlim(0, 19)
    ax.set_ylim(-0.5, n + 0.5)

    # Week labels
    for w in range(1, 19):
        ax.axvline(w, color=GREY, lw=0.5, linestyle="--")
        ax.text(w + 0.5, n + 0.1, f"W{w}", ha="center", fontsize=7,
                color=GREY, fontfamily="monospace")

    ax.text(0.5, n + 0.35, "Project Timetable (Weeks)", ha="left",
            fontsize=13, fontweight="bold", color=FG, fontfamily="monospace")

    for i, (name, start, end, col) in enumerate(tasks):
        y = n - 1 - i
        ax.barh(y, end - start, left=start, height=0.6,
                color=col, alpha=0.75, edgecolor=col)
        ax.text(start + 0.1, y, name, va="center", fontsize=8,
                color=BG, fontweight="bold", fontfamily="monospace")

    ax.set_yticks([])
    ax.set_xticks([])
    ax.spines[:].set_visible(False)

    fig.savefig(os.path.join(OUT, "09_gantt_timetable.png"),
                dpi=150, bbox_inches="tight", facecolor=BG)
    plt.close(fig)
    print("  Saved 09_gantt_timetable.png")


# ═══════════════════════════════════════════════════════════════════════════
# 10 — Data Flow Diagram (DFD Level 1)
# ═══════════════════════════════════════════════════════════════════════════
def diagram_dfd():
    fig, ax = new_fig(16, 10, "EASEy-GLYPH — Data Flow Diagram (Level 1)")

    # External entities (rectangles)
    for x, y, label in [
        (0.08, 0.75, "Microphone\n/ File"),
        (0.08, 0.30, "MIDI\nController"),
        (0.92, 0.75, "Browser\nClient"),
        (0.92, 0.30, "NDI / Spout\nReceiver"),
    ]:
        rect = FancyBboxPatch((x - 0.07, y - 0.06), 0.14, 0.12,
                              boxstyle="square,pad=0",
                              linewidth=2, edgecolor=FG,
                              facecolor=FG, alpha=0.08)
        ax.add_patch(rect)
        ax.text(x, y, label, ha="center", va="center",
                fontsize=8.5, color=FG, fontfamily="monospace")

    # Processes (circles)
    processes = [
        (0.30, 0.75, "P1\nAudio\nAnalysis", ACC5),
        (0.55, 0.75, "P2\nAI\nGeneration", ACC4),
        (0.55, 0.45, "P3\nRender\nPipeline", ACC3),
        (0.30, 0.30, "P4\nMIDI\nMapping", ACC1),
        (0.55, 0.15, "P5\nWebSocket\nBroadcast", ACC2),
    ]
    for x, y, label, col in processes:
        circ = mpatches.Circle((x, y), 0.085,
                               linewidth=1.5, edgecolor=col,
                               facecolor=col, alpha=0.18)
        ax.add_patch(circ)
        ax.text(x, y, label, ha="center", va="center",
                fontsize=8, color=FG, fontfamily="monospace")

    # Data stores
    for x, y, label in [
        (0.78, 0.75, "DS1: GridPool\n(glyph queue)"),
        (0.78, 0.45, "DS2: AudioFrame\n(latest)"),
    ]:
        ax.plot([x - 0.09, x + 0.09], [y + 0.035, y + 0.035], color=ACC6, lw=1.5)
        ax.plot([x - 0.09, x + 0.09], [y - 0.035, y - 0.035], color=ACC6, lw=1.5)
        ax.text(x, y, label, ha="center", va="center",
                fontsize=7.5, color=ACC6, fontfamily="monospace")

    # Flows
    flows = [
        (0.15, 0.75, 0.215, 0.75, "raw audio"),
        (0.385, 0.75, 0.465, 0.75, "12 features"),
        (0.635, 0.75, 0.69, 0.75, "glyph grids"),
        (0.87, 0.75, 0.865, 0.75, "pull grids"),
        (0.55, 0.665, 0.55, 0.535, "pixel frame"),
        (0.465, 0.45, 0.55, 0.45),
        (0.55, 0.365, 0.55, 0.235, "JPEG+JSON"),
        (0.635, 0.15, 0.85, 0.15, "WebSocket"),
        (0.15, 0.30, 0.215, 0.30, "CC events"),
        (0.385, 0.30, 0.55, 0.45),
        (0.69, 0.45, 0.69, 0.45),
    ]
    for f in flows:
        x1, y1, x2, y2 = f[0], f[1], f[2], f[3]
        lbl = f[4] if len(f) > 4 else ""
        arrow(ax, x1, y1, x2, y2, color=GREY, label=lbl)

    save(fig, "10_data_flow_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 11 — Activity Diagram (user selects visual mode)
# ═══════════════════════════════════════════════════════════════════════════
def diagram_activity():
    fig, ax = new_fig(12, 14, "EASEy-GLYPH — Activity Diagram: Select Visual Mode")

    def oval(ax, x, y, label, col, filled=False):
        e = mpatches.Ellipse((x, y), 0.28, 0.07,
                             linewidth=2, edgecolor=col,
                             facecolor=col if filled else col,
                             alpha=1.0 if filled else 0.2)
        ax.add_patch(e)
        ax.text(x, y, label, ha="center", va="center",
                fontsize=9, color=BG if filled else FG,
                fontfamily="monospace", fontweight="bold")

    def act_box(ax, x, y, label, col=ACC1):
        box(ax, x, y, 0.38, 0.07, label, fontsize=8.5, color=col, alpha=0.22)

    def diamond_node(ax, x, y, label, col=ACC5):
        pts = np.array([[x, y + 0.045], [x + 0.17, y],
                        [x, y - 0.045], [x - 0.17, y]])
        ax.add_patch(plt.Polygon(pts, closed=True, linewidth=1.5,
                                 edgecolor=col, facecolor=col, alpha=0.2))
        ax.text(x, y, label, ha="center", va="center",
                fontsize=8, color=FG, fontfamily="monospace")

    oval(ax, 0.50, 0.93, "Start", ACC2, filled=True)
    act_box(ax, 0.50, 0.82, "User opens demo.html")
    act_box(ax, 0.50, 0.71, "Click Visual Mode selector")
    diamond_node(ax, 0.50, 0.60, "Mode type?")
    act_box(ax, 0.22, 0.49, "Set u_visualMode\nuniform (WebGL)", ACC2)
    act_box(ax, 0.78, 0.49, "Set three_mode\n(Three.js)", ACC4)
    diamond_node(ax, 0.50, 0.38, "AI mode\nselected?")
    act_box(ax, 0.50, 0.27, "Send WebSocket\n{type:param, visual_mode:N}", ACC1)
    act_box(ax, 0.50, 0.16, "Server updates\nServerState.visual_mode", ACC2)
    oval(ax, 0.50, 0.06, "End", ACC3, filled=True)

    arrow(ax, 0.50, 0.895, 0.50, 0.855, color=ACC2)
    arrow(ax, 0.50, 0.785, 0.50, 0.745, color=ACC1)
    arrow(ax, 0.50, 0.715, 0.50, 0.645, color=ACC1)
    arrow(ax, 0.33, 0.60, 0.22, 0.525, color=ACC2, label="Shader")
    arrow(ax, 0.67, 0.60, 0.78, 0.525, color=ACC4, label="3D")
    arrow(ax, 0.22, 0.455, 0.40, 0.415, color=ACC2)
    arrow(ax, 0.78, 0.455, 0.60, 0.415, color=ACC4)
    arrow(ax, 0.50, 0.355, 0.50, 0.305, color=ACC5, label="Yes")
    arrow(ax, 0.50, 0.305, 0.50, 0.195, color=ACC1)
    arrow(ax, 0.50, 0.155, 0.50, 0.095, color=ACC2)

    save(fig, "11_activity_diagram.png")


# ═══════════════════════════════════════════════════════════════════════════
# 12 — State Diagram (render loop state machine)
# ═══════════════════════════════════════════════════════════════════════════
def diagram_state():
    fig, ax = new_fig(14, 10, "EASEy-GLYPH — State Diagram: Render Loop")

    states = [
        (0.50, 0.88, "●  INITIAL", True, ACC2),
        (0.50, 0.72, "IDLE\nSynthetic beat clock", False, ACC5),
        (0.50, 0.52, "LIVE\nReal mic audio", False, ACC2),
        (0.50, 0.32, "FILE\nAudio file playback", False, ACC1),
        (0.50, 0.12, "LOADING\nCheckpoint loading", False, ACC4),
        (0.82, 0.52, "ERROR\nCapture failed", False, ACC3),
    ]

    for x, y, label, filled, col in states:
        if filled:
            circ = mpatches.Circle((x, y), 0.035,
                                   facecolor=col, edgecolor=col, linewidth=2)
            ax.add_patch(circ)
            ax.text(x + 0.06, y, label, va="center", fontsize=10,
                    color=col, fontfamily="monospace", fontweight="bold")
        else:
            e = mpatches.Ellipse((x, y), 0.30, 0.09,
                                 linewidth=2, edgecolor=col,
                                 facecolor=col, alpha=0.2)
            ax.add_patch(e)
            ax.text(x, y, label, ha="center", va="center",
                    fontsize=8.5, color=FG, fontfamily="monospace")

    transitions = [
        (0.50, 0.845, 0.50, 0.765, "server start", ACC2),
        (0.50, 0.675, 0.50, 0.565, "set mode=live /\nmic start OK", ACC2),
        (0.50, 0.565, 0.50, 0.365, "set mode=file", ACC1),
        (0.50, 0.365, 0.50, 0.565, "file ends /\nset mode=live", ACC1),
        (0.50, 0.675, 0.50, 0.365, "set mode=file\n(from idle)", ACC5),
        (0.65, 0.52, 0.67, 0.52, "mic fail →", ACC3),
        (0.50, 0.475, 0.50, 0.165, "POST /api/model/load", ACC4),
        (0.50, 0.165, 0.50, 0.475, "load complete", ACC4),
        (0.36, 0.52, 0.36, 0.72, "set mode=idle", GREY),
    ]

    for x1, y1, x2, y2, label, col in transitions:
        arrow(ax, x1, y1, x2, y2, color=col, label=label)

    # Error state arrow
    arrow(ax, 0.67, 0.52, 0.82, 0.52, color=ACC3)

    save(fig, "12_state_diagram.png")


# ─────────────────────────────────────────────────────────────────────────────
# Run all
# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    print("Generating EASEy-GLYPH diagrams …")
    diagram_system_architecture()
    diagram_class()
    diagram_use_case()
    diagram_sequence()
    diagram_flowchart_startup()
    diagram_flowchart_audio()
    diagram_component()
    diagram_deployment()
    diagram_gantt()
    diagram_dfd()
    diagram_activity()
    diagram_state()
    print("Done. All diagrams saved to:", OUT)
