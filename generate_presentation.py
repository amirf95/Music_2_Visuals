"""Generate EASEy-GLYPH academic presentation (.pptx)."""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN

# ── Palette (matches project CSS) ────────────────────────────────────────────
BG   = RGBColor(0x0a, 0x0a, 0x0f)
BG2  = RGBColor(0x0f, 0x0f, 0x1c)
CYAN = RGBColor(0x48, 0xd5, 0xff)
PINK = RGBColor(0xff, 0x57, 0xcc)
GRN  = RGBColor(0x00, 0xff, 0xaa)
WH   = RGBColor(0xe8, 0xf4, 0xf8)
MUT  = RGBColor(0x8d, 0xb0, 0xc0)

SW = Inches(13.33)
SH = Inches(7.5)

# ── Helpers ───────────────────────────────────────────────────────────────────

def _prs():
    p = Presentation()
    p.slide_width  = SW
    p.slide_height = SH
    return p

def _blank(prs):
    return prs.slide_layouts[6]

def _bg(slide, col=BG):
    f = slide.background.fill
    f.solid()
    f.fore_color.rgb = col

def _rect(slide, x, y, w, h, col):
    s = slide.shapes.add_shape(1, x, y, w, h)
    s.fill.solid()
    s.fill.fore_color.rgb = col
    s.line.fill.background()
    return s

def _txt(slide, text, x, y, w, h, sz=18, bold=False, col=WH,
         align=PP_ALIGN.LEFT, italic=False):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    para = tf.paragraphs[0]
    para.alignment = align
    run = para.add_run()
    run.text = text
    run.font.size     = Pt(sz)
    run.font.bold     = bold
    run.font.italic   = italic
    run.font.color.rgb = col
    run.font.name     = "Segoe UI"
    return tb

def _header(slide, title, accent=CYAN, num=None):
    _rect(slide, Inches(0), Inches(0), SW, Inches(0.055), accent)
    _txt(slide, title,
         Inches(0.65), Inches(0.18), Inches(11.8), Inches(0.85),
         sz=30, bold=True, col=accent)
    _rect(slide, Inches(0.65), Inches(1.0), Inches(1.4), Inches(0.04), accent)
    if num:
        _txt(slide, f"{num} / 12",
             Inches(12.4), Inches(7.1), Inches(0.85), Inches(0.35),
             sz=12, col=MUT, align=PP_ALIGN.RIGHT)

# ── Slide 1: Title ────────────────────────────────────────────────────────────

def s01_title(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _rect(slide, Inches(0),    Inches(0), Inches(0.12), SH, CYAN)
    _rect(slide, Inches(0.12), Inches(0), Inches(0.06), SH, PINK)
    _rect(slide, Inches(0), Inches(7.3), SW, Inches(0.2), BG2)

    _txt(slide, "EASEy-GLYPH",
         Inches(1.0), Inches(1.2), Inches(11.5), Inches(1.7),
         sz=72, bold=True, col=CYAN)
    _txt(slide, "Real-Time Audio-Driven Visual Generation System",
         Inches(1.0), Inches(2.85), Inches(10.5), Inches(0.9),
         sz=26, col=WH)
    _txt(slide, "Deep Learning  ·  WebGL2 Shaders  ·  Three.js 3D  ·  Live Audio",
         Inches(1.0), Inches(3.65), Inches(10.5), Inches(0.55),
         sz=18, col=MUT)
    _rect(slide, Inches(1.0), Inches(4.35), Inches(3.5), Inches(0.045), PINK)
    _txt(slide, "Emir Fenina",
         Inches(1.0), Inches(4.55), Inches(7.0), Inches(0.55),
         sz=20, bold=True, col=WH)
    _txt(slide, "Final Year Project  ·  2025 – 2026  ·  Near East University",
         Inches(1.0), Inches(5.05), Inches(9.0), Inches(0.45),
         sz=15, col=MUT)

# ── Slide 2: Agenda ───────────────────────────────────────────────────────────

def s02_agenda(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Agenda", num=2)

    items = [
        ("01", "Problem Statement & Motivation"),
        ("02", "System Architecture"),
        ("03", "Audio Analysis Engine"),
        ("04", "AI Generative Model"),
        ("05", "Shader Visual Modes (WebGL2)"),
        ("06", "Three.js 3D Modes"),
        ("07", "Key Integrations"),
        ("08", "Technical Stack"),
        ("09", "Results & Performance"),
        ("10", "Conclusion & Future Work"),
    ]
    half = len(items) // 2
    for ci, chunk in enumerate([items[:half], items[half:]]):
        for ri, (num, label) in enumerate(chunk):
            bx = Inches(0.65 + ci * 6.4)
            by = Inches(1.25 + ri * 1.1)
            _rect(slide, bx, by, Inches(0.55), Inches(0.55), CYAN)
            _txt(slide, num, bx, by + Inches(0.07), Inches(0.55), Inches(0.42),
                 sz=15, bold=True, col=BG, align=PP_ALIGN.CENTER)
            _txt(slide, label, bx + Inches(0.65), by + Inches(0.08),
                 Inches(5.5), Inches(0.45), sz=18, col=WH)

# ── Slide 3: Problem Statement ────────────────────────────────────────────────

def s03_problem(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Problem Statement & Motivation", accent=PINK, num=3)

    _txt(slide, "The Gap", Inches(0.65), Inches(1.15), Inches(5.5), Inches(0.45),
         sz=20, bold=True, col=PINK)
    problems = [
        "Music visualizers are mostly pre-recorded loops",
        "Existing tools offer limited audio-reactive parameters",
        "No bridge between generative AI and live visuals",
        "Professional VJ tools require expensive hardware",
    ]
    for i, p in enumerate(problems):
        _rect(slide, Inches(0.65), Inches(1.7 + i * 1.15),
              Inches(0.045), Inches(0.7), PINK)
        _txt(slide, p, Inches(0.85), Inches(1.67 + i * 1.15),
             Inches(5.4), Inches(0.7), sz=17, col=WH)

    _txt(slide, "Our Solution", Inches(7.15), Inches(1.15), Inches(5.7), Inches(0.45),
         sz=20, bold=True, col=GRN)
    solutions = [
        "12 audio features drive every visual parameter in real time",
        "AI flow model generates art-styled frames from live audio",
        "Runs entirely in the browser — zero install, zero plugins",
        "Open source, extensible, multi-output (NDI / Spout / Syphon)",
    ]
    for i, s in enumerate(solutions):
        _rect(slide, Inches(7.15), Inches(1.7 + i * 1.15),
              Inches(0.045), Inches(0.7), GRN)
        _txt(slide, s, Inches(7.35), Inches(1.67 + i * 1.15),
             Inches(5.75), Inches(0.7), sz=17, col=WH)

    _rect(slide, Inches(6.85), Inches(1.15), Inches(0.04), Inches(5.3), BG2)

# ── Slide 4: Architecture ─────────────────────────────────────────────────────

def s04_architecture(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "System Architecture", num=4)

    boxes = [
        ("Audio\nInput",      Inches(0.35),  CYAN),
        ("Feature\nExtract",  Inches(2.85),  CYAN),
        ("AI Model\n(Flow)",  Inches(5.35),  PINK),
        ("Shader\nEngine",    Inches(7.85),  PINK),
        ("Browser\nDisplay",  Inches(10.35), GRN),
    ]
    by, bw, bh = Inches(2.2), Inches(2.2), Inches(1.5)
    for label, bx, col in boxes:
        _rect(slide, bx, by, bw, bh, BG2)
        _rect(slide, bx, by, bw, Inches(0.06), col)
        _txt(slide, label, bx, by + Inches(0.18), bw, bh - Inches(0.1),
             sz=16, bold=True, col=col, align=PP_ALIGN.CENTER)
        if bx < Inches(10.35):
            _rect(slide, bx + bw + Inches(0.06), by + bh / 2 - Inches(0.025),
                  Inches(0.44), Inches(0.05), MUT)

    sublabels = [
        "Mic · File · Idle",
        "librosa · numpy\n12 features / frame",
        "PyTorch · U-Net\nFiLM + CFG",
        "WebGL2 GLSL\nThree.js r152",
        "Chrome · Edge\nWebSocket",
    ]
    for i, (_, bx, _) in enumerate(boxes):
        _txt(slide, sublabels[i], bx, by + bh + Inches(0.18), bw, Inches(0.75),
             sz=13, col=MUT, align=PP_ALIGN.CENTER)

    _rect(slide, Inches(0.35), Inches(4.6), Inches(6.9), Inches(0.04), CYAN)
    _rect(slide, Inches(7.6), Inches(4.6), Inches(5.3), Inches(0.04), PINK)
    _txt(slide, "Python Backend (FastAPI + asyncio + PyTorch)",
         Inches(0.35), Inches(4.7), Inches(6.9), Inches(0.4), sz=13, col=MUT)
    _txt(slide, "Browser Frontend (JS + WebGL2)",
         Inches(7.6), Inches(4.7), Inches(5.2), Inches(0.4), sz=13, col=MUT)
    _txt(slide, "⟵  WebSocket — JSON features + binary preview frames  ⟶",
         Inches(1.0), Inches(5.45), Inches(11.0), Inches(0.4),
         sz=14, col=MUT, align=PP_ALIGN.CENTER)

# ── Slide 5: Audio Engine ─────────────────────────────────────────────────────

def s05_audio(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Audio Analysis Engine — 12 Real-Time Features", num=5)

    features = [
        ("Bass",       "0–250 Hz energy"),
        ("Mid",        "250–2k Hz"),
        ("Treble",     "2k–8k Hz"),
        ("RMS",        "Overall loudness"),
        ("Beat Phase", "0→1 beat clock"),
        ("Onset",      "Transient hits"),
        ("Centroid",   "Brightness"),
        ("Flux",       "Spectral change"),
        ("Flatness",   "Noise vs tone"),
        ("Rolloff",    "High-freq cut"),
        ("Bandwidth",  "Spectral spread"),
        ("ZCR",        "Zero-crossings"),
    ]
    fw, fh = Inches(2.95), Inches(1.5)
    sx, sy = Inches(0.4), Inches(1.2)
    for i, (name, desc) in enumerate(features):
        col_i = i % 4
        row_i = i // 4
        bx = sx + col_i * (fw + Inches(0.1))
        by = sy + row_i * (fh + Inches(0.1))
        acc = CYAN if i % 3 == 0 else (PINK if i % 3 == 1 else GRN)
        _rect(slide, bx, by, fw, fh, BG2)
        _rect(slide, bx, by, fw, Inches(0.055), acc)
        _txt(slide, name, bx + Inches(0.14), by + Inches(0.1),
             fw - Inches(0.2), Inches(0.5), sz=18, bold=True, col=acc)
        _txt(slide, desc, bx + Inches(0.14), by + Inches(0.65),
             fw - Inches(0.2), Inches(0.65), sz=14, col=MUT)

    _txt(slide, "Processed at 60 FPS  ·  BPM detection  ·  Beat flash & onset gating  ·  3 input modes",
         Inches(0.65), Inches(6.95), Inches(12.0), Inches(0.4),
         sz=14, col=MUT, align=PP_ALIGN.CENTER)

# ── Slide 6: AI Model ─────────────────────────────────────────────────────────

def s06_ai(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "AI Generative Model", accent=PINK, num=6)

    points = [
        ("Architecture",
         "Flow-based generative model with U-Net backbone and FiLM (Feature-wise Linear Modulation) conditioning"),
        ("Input → Output",
         "12 audio feature embeddings → 32×32 glyph grid → upscaled 4–16× (bilinear / Scale2x / SuperRes CNN)"),
        ("CFG Steering",
         "Classifier-free guidance: CFG scale > 0 with live audio mode lets timbre and RMS steer generation in real time"),
        ("ODE Solver",
         "Euler / Heun / Midpoint solvers, 1–50 configurable steps. Default: 8 Euler steps for live performance"),
        ("Feedback & Persist",
         "Feedback loop blends previous grid into next generation. Persistence blends old grids for evolving textures"),
        ("img2img",
         "Upload image / video / webcam as source. Strength slider 0–1 controls faithfulness to source vs. free generation"),
    ]
    ty = Inches(1.2)
    for title, body in points:
        _rect(slide, Inches(0.65), ty + Inches(0.1), Inches(0.045), Inches(0.65), PINK)
        _txt(slide, title, Inches(0.85), ty, Inches(8.1), Inches(0.38),
             sz=16, bold=True, col=PINK)
        _txt(slide, body,  Inches(0.85), ty + Inches(0.36), Inches(8.3), Inches(0.52),
             sz=14, col=WH)
        ty += Inches(1.0)

    _txt(slide, "Trained Styles", Inches(9.65), Inches(1.2), Inches(3.3), Inches(0.4),
         sz=17, bold=True, col=CYAN)
    styles = ["Abstract", "Ukiyo-e", "Botanical", "Dark Psy",
              "Pixel Art", "Albums", "Nature", "Pipeline"]
    for i, s in enumerate(styles):
        bx = Inches(9.65 + (i % 2) * 1.75)
        by = Inches(1.72 + (i // 2) * 0.8)
        _rect(slide, bx, by, Inches(1.6), Inches(0.55), BG2)
        _rect(slide, bx, by, Inches(0.05), Inches(0.55), PINK)
        _txt(slide, s, bx + Inches(0.12), by + Inches(0.08),
             Inches(1.4), Inches(0.4), sz=14, col=WH)

# ── Slide 7: Shader Modes ─────────────────────────────────────────────────────

def s07_shaders(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Visual Engine — Shader Modes (WebGL2 + GLSL)", num=7)

    modes = [
        ("Tron Grid",
         "Ray-marched procedural grid. 12 audio uniforms control terrain height, neon glow, parallax scroll and hue shift."),
        ("Audio Bars",
         "Frequency spectrum displayed as a reactive bar field with gradient colors and neon bloom."),
        ("Hybrid Mix",
         "Dynamically blends Grid and Bars layers; crossfade driven by RMS energy and onset transients."),
        ("Glyph AI Echo",
         "Overlays the AI-generated preview frame onto the shader with a smooth 1.5-second cross-fade transition."),
        ("Kaleidoscope",
         "Radial mirror effect applied to the shader output in real time; rotation angle follows beat phase."),
        ("Lissajous",
         "Parametric Lissajous figure; frequency ratio and phase continuously modulated by spectral features."),
    ]
    for i, (name, desc) in enumerate(modes):
        row = i // 2
        col = i % 2
        bx = Inches(0.4  + col * 6.45)
        by = Inches(1.22 + row * 2.02)
        _rect(slide, bx, by, Inches(6.1), Inches(1.75), BG2)
        _rect(slide, bx, by, Inches(6.1), Inches(0.055), CYAN)
        _txt(slide, name, bx + Inches(0.15), by + Inches(0.1),
             Inches(5.8), Inches(0.45), sz=17, bold=True, col=CYAN)
        _txt(slide, desc, bx + Inches(0.15), by + Inches(0.52),
             Inches(5.8), Inches(1.05), sz=13, col=WH)

    _txt(slide, "All modes driven by 12 audio uniforms  ·  Custom GLSL 300 es fragment shaders  ·  WebGL2 required",
         Inches(0.4), Inches(7.12), Inches(12.5), Inches(0.34),
         sz=13, col=MUT, align=PP_ALIGN.CENTER)

# ── Slide 8: Three.js 3D ──────────────────────────────────────────────────────

def s08_threejs(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Visual Engine — Three.js 3D Modes (10 Presets)", accent=PINK, num=8)

    left = [
        ("Tunnel Flythrough", "28 neon torus rings flying toward the camera; speed driven by bass & flux"),
        ("Galaxy Drift",      "4 500-star spiral galaxy; star size and brightness react to onset & treble"),
        ("Liquid Blob",       "Icosahedron with GLSL noise displacement; iridescent colors follow RMS"),
        ("Anomaly Wireframe", "Fresnel-lit wireframe sphere; distortion intensity tied to audio signal"),
        ("Spectrum Ring",     "56-bar radial EQ ring with CAVA gravity, peak hold and beat explosions"),
    ]
    right = [
        ("Voiceprint Grid",  "48×22 voxel grid scrolling audio history — 3D scrolling sonogram"),
        ("Lorenz Attractor", "9 000-point strange attractor; rotation and brightness from mid & flux"),
        ("Terrain Wave",     "80×80 vertex wireframe terrain; wave height driven by bass / mid / treble"),
        ("Wave Mesh",        "4 GLSL-deformed wireframe planes forming a neon audio-reactive corridor"),
        ("Radial EQ",        "32-bar straight EQ row with gradient colors and Astrofox-style reflection"),
    ]
    for i, (name, desc) in enumerate(left):
        by = Inches(1.25 + i * 1.2)
        _rect(slide, Inches(0.4), by + Inches(0.05), Inches(0.045), Inches(0.85), PINK)
        _txt(slide, name, Inches(0.6), by, Inches(5.8), Inches(0.42),
             sz=15, bold=True, col=PINK)
        _txt(slide, desc, Inches(0.6), by + Inches(0.4), Inches(5.9), Inches(0.62),
             sz=12, col=MUT)
    for i, (name, desc) in enumerate(right):
        by = Inches(1.25 + i * 1.2)
        _rect(slide, Inches(6.95), by + Inches(0.05), Inches(0.045), Inches(0.85), CYAN)
        _txt(slide, name, Inches(7.15), by, Inches(5.8), Inches(0.42),
             sz=15, bold=True, col=CYAN)
        _txt(slide, desc, Inches(7.15), by + Inches(0.4), Inches(5.9), Inches(0.62),
             sz=12, col=MUT)

    _rect(slide, Inches(6.65), Inches(1.2), Inches(0.04), Inches(5.8), BG2)
    _txt(slide, "Post-processing: UnrealBloom + AfterimagePass  ·  Beat flash  ·  GSAP camera punch on onset",
         Inches(0.4), Inches(7.12), Inches(12.5), Inches(0.34),
         sz=13, col=MUT, align=PP_ALIGN.CENTER)

# ── Slide 9: Integrations ─────────────────────────────────────────────────────

def s09_integrations(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Key Integrations & Features", accent=GRN, num=9)

    cards = [
        (CYAN, "Spotify OAuth 2.0",
         "Authorization Code flow with token persistence. Now Playing track, artist, album art. "
         "AI-generated synced lyrics. Auto-polls every 3 s."),
        (PINK, "MIDI Controller",
         "Map any hardware knob, fader, or pad to any visual parameter. "
         "Learn mode: click Assign then move a knob. Supports CC and note messages."),
        (GRN,  "Audio Inputs",
         "Three modes: Idle (synthetic beat clock), File (WAV / MP3 / FLAC playback), "
         "Live (server microphone, real-time capture)."),
        (CYAN, "Video Output",
         "NDI (cyndilib), Spout (Windows GPU share), Syphon (macOS GPU share), "
         "PNG frame sequence recording. Resolution and FPS configurable."),
        (PINK, "Multi-User / Jam",
         "/jam generates a QR code — audience joins on their phones. "
         "/join is a read-only audience view. WebSocket broadcast to all clients."),
        (GRN,  "Source Input (img2img)",
         "Upload an image, video, or GIF — or use a live webcam. "
         "The model reimagines it in the trained art style. Strength slider 0–1."),
    ]
    for i, (col, name, desc) in enumerate(cards):
        row = i // 2
        c   = i % 2
        bx = Inches(0.4  + c * 6.48)
        by = Inches(1.18 + row * 2.05)
        _rect(slide, bx, by, Inches(6.1), Inches(1.82), BG2)
        _rect(slide, bx, by, Inches(0.06), Inches(1.82), col)
        _txt(slide, name, bx + Inches(0.2), by + Inches(0.13),
             Inches(5.65), Inches(0.42), sz=17, bold=True, col=col)
        _txt(slide, desc, bx + Inches(0.2), by + Inches(0.55),
             Inches(5.7), Inches(1.12), sz=13, col=WH)

# ── Slide 10: Tech Stack ──────────────────────────────────────────────────────

def s10_stack(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Technical Stack", num=10)

    cols_data = [
        (CYAN,  "Backend",
         ["Python 3.10", "FastAPI + uvicorn", "asyncio / WebSocket", "librosa + sounddevice",
          "numpy + scipy"]),
        (PINK,  "AI / ML",
         ["PyTorch", "Flow model (U-Net)", "FiLM conditioning", "safetensors", "EMA training"]),
        (GRN,   "Frontend",
         ["WebGL2 + GLSL 300 es", "Three.js r152", "EffectComposer", "GSAP 3 + Draggable",
          "Vanilla JavaScript"]),
        (CYAN,  "DevOps / Tools",
         ["uv (package manager)", "uvicorn ASGI server", "Pillow (image post-proc)",
          "python-pptx", "Windows / macOS / Linux"]),
    ]
    cw = Inches(2.95)
    for i, (col, cat, items) in enumerate(cols_data):
        bx = Inches(0.45 + i * 3.1)
        by = Inches(1.18)
        bh = Inches(5.95)
        _rect(slide, bx, by, cw, bh, BG2)
        _rect(slide, bx, by, cw, Inches(0.055), col)
        _txt(slide, cat, bx + Inches(0.12), by + Inches(0.1),
             cw - Inches(0.2), Inches(0.5), sz=18, bold=True, col=col)
        for j, item in enumerate(items):
            _txt(slide, "▸  " + item,
                 bx + Inches(0.12), by + Inches(0.68 + j * 1.0),
                 cw - Inches(0.2), Inches(0.75), sz=15, col=WH)

# ── Slide 11: Results ─────────────────────────────────────────────────────────

def s11_results(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Results & Performance", accent=GRN, num=11)

    metrics = [
        (GRN,  "60 FPS",        "Shader & 3D rendering\n(GPU-limited, not CPU-bound)"),
        (CYAN, "< 50 ms",       "Audio-to-visual latency\n(WebSocket + WebGL pipeline)"),
        (PINK, "8 ODE steps",   "Default solver steps\n(optimal quality / speed trade-off)"),
        (GRN,  "12 features",   "Real-time audio features\nmapped to visual parameters"),
        (CYAN, "10 + 6 modes",  "3D presets + shader effects\nall switchable live"),
        (PINK, "Zero install",  "Runs in any WebGL2 browser\nno plugins, no downloads"),
    ]
    mw = Inches(3.9)
    mh = Inches(2.45)
    for i, (col, val, desc) in enumerate(metrics):
        row = i // 3
        c   = i % 3
        bx = Inches(0.4  + c * 4.17)
        by = Inches(1.18 + row * 2.6)
        _rect(slide, bx, by, mw, mh, BG2)
        _rect(slide, bx, by, mw, Inches(0.055), col)
        _txt(slide, val, bx + Inches(0.18), by + Inches(0.14),
             mw - Inches(0.28), Inches(0.95),
             sz=32, bold=True, col=col)
        _txt(slide, desc, bx + Inches(0.18), by + Inches(1.1),
             mw - Inches(0.28), Inches(1.2), sz=14, col=MUT)

# ── Slide 12: Conclusion ──────────────────────────────────────────────────────

def s12_conclusion(prs):
    slide = prs.slides.add_slide(_blank(prs))
    _bg(slide)
    _header(slide, "Conclusion & Future Work", accent=PINK, num=12)

    _txt(slide, "What We Achieved",
         Inches(0.65), Inches(1.12), Inches(5.7), Inches(0.45),
         sz=19, bold=True, col=CYAN)
    achieved = [
        "Real-time AI-driven music visualization system",
        "Flow model with live audio CFG steering",
        "10 Three.js 3D modes + 6 WebGL2 shader modes",
        "Spotify / MIDI / NDI / Spout / Syphon integration",
        "Browser-based — no install, no plugins required",
    ]
    for i, a in enumerate(achieved):
        _rect(slide, Inches(0.65), Inches(1.7 + i * 1.02),
              Inches(0.05), Inches(0.65), CYAN)
        _txt(slide, a, Inches(0.85), Inches(1.67 + i * 1.02),
             Inches(5.5), Inches(0.65), sz=16, col=WH)

    _txt(slide, "Future Work",
         Inches(7.2), Inches(1.12), Inches(5.7), Inches(0.45),
         sz=19, bold=True, col=PINK)
    future = [
        "Mobile companion app (React Native / Expo)",
        "Cloud GPU deployment for faster AI inference",
        "More trained art styles & fine-tuning UI",
        "Gesture control via webcam pose estimation",
        "Multi-display VJ performance mode",
    ]
    for i, f in enumerate(future):
        _rect(slide, Inches(7.2), Inches(1.7 + i * 1.02),
              Inches(0.05), Inches(0.65), PINK)
        _txt(slide, f, Inches(7.4), Inches(1.67 + i * 1.02),
             Inches(5.65), Inches(0.65), sz=16, col=WH)

    _rect(slide, Inches(6.87), Inches(1.1), Inches(0.04), Inches(5.7), BG2)
    _rect(slide, Inches(0), Inches(6.82), SW, Inches(0.68), BG2)
    _txt(slide, "Thank you  ·  Questions?  ·  Emir Fenina  ·  Near East University  ·  2025 – 2026",
         Inches(0), Inches(6.87), SW, Inches(0.5),
         sz=16, col=MUT, align=PP_ALIGN.CENTER)

# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    prs = _prs()
    s01_title(prs)
    s02_agenda(prs)
    s03_problem(prs)
    s04_architecture(prs)
    s05_audio(prs)
    s06_ai(prs)
    s07_shaders(prs)
    s08_threejs(prs)
    s09_integrations(prs)
    s10_stack(prs)
    s11_results(prs)
    s12_conclusion(prs)

    out = "EASEy-GLYPH_Presentation.pptx"
    prs.save(out)
    print(f"Saved → {out}  ({len(prs.slides)} slides)")

if __name__ == "__main__":
    main()
