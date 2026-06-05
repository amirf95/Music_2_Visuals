# 05 — Frontend: WebGL2 Shaders & Three.js 3D

## WebGL2 Shader Pipeline

```
JS (requestAnimationFrame)
    │
    ├─ Update audio uniforms (u_bass, u_rms … × 12)
    ├─ Upload preview texture if new frame pending
    │
    ├─ Pass 1: grid shader → FBO (main)
    │    Fragment shader selects mode via u_visualMode uniform
    │
    └─ Pass 2: output shader → screen
         Reads FBO texture, applies vignette / output
```

## Shader Visual Modes (`u_visualMode`)

| Value | Name | Description |
|-------|------|-------------|
| 0 | **Tron Grid** | Ray-marched procedural grid; audio controls height, glow, scroll, hue |
| 1 | **Audio Bars** | Frequency spectrum bars with gradient colours and neon bloom |
| 2 | **Hybrid Mix** | Crossfade between Grid and Bars driven by RMS energy |
| 8 | **Glyph AI Echo** | AI preview frame overlaid with 1.5 s cross-fade transition |
| 11 | **Kaleidoscope** | Radial mirror of shader; rotation follows beat phase |
| 12 | **Lissajous** | Parametric curves; frequency ratio + phase from spectral features |
| 16 | **AI Fullscreen** | AI image fills screen; zoom pulse, chromatic aberration, CRT scanlines |

### AI Fullscreen mode (16) — effects chain

```glsl
1. Bass-driven zoom pulse  → 6 % pull on beat
2. Onset row-glitch        → horizontal row displacement on transients
3. Chromatic aberration    → R/G/B channel offsets from spectral flux
4. Neon edge bloom         → bright areas gain hue-shifted halo
5. CRT scanlines           → ZCR modulates scanline depth
6. White flash             → strong onset → brief white pulse
7. Vignette                → darkened corners frame the image
8. Glitch-dissolve         → block-noise cross-fade between AI frames
```

## Three.js 3D Modes

The Three.js layer renders to a separate `<canvas id="three-fx-canvas">` overlay.
Post-processing: `UnrealBloomPass` + `AfterimagePass`. Beat flash via GSAP.

| # | Name | Technique | Key Audio Drives |
|---|------|-----------|-----------------|
| 1 | Tunnel Flythrough | 28 torus rings, z-position scroll | Bass speed, flux colour |
| 2 | Galaxy Drift | 4 500 sprite particles, spiral | Onset size, treble brightness |
| 3 | Liquid Blob | Icosahedron + GLSL noise displace | RMS displace, centroid hue |
| 4 | Anomaly Wireframe | Fresnel sphere + GLSL noise | Mid distort, onset pulse |
| 5 | Spectrum Ring | 56 radial bars, CAVA gravity | All bands, beat explosion |
| 6 | Voiceprint Grid | 48×22 voxel history scroll | Live spectrum per column |
| 7 | Lorenz Attractor | 9 000 point cloud, strange attractor | Mid rotation, flux colour |
| 8 | Terrain Wave | 80×80 vertex wireframe terrain | Bass/mid/treble per band |
| 9 | Wave Mesh | 4 GLSL-deformed planes | RMS + onset deformation |
| 10 | Radial EQ | 32 straight bars + reflection | Full spectrum real-time |

## WebSocket Data Protocol

### Binary frames (server → browser)
```
ArrayBuffer  — JPEG or WebP encoded preview frame
              (size: ~5–30 KB depending on preview_size)
```

### JSON meta frames (server → browser, 30–60 fps)
```json
{
  "bpm": 128.0,
  "is_beat": false,
  "rms": 0.45,
  "features": { "bass": 0.6, "mid": 0.3, "treble": 0.2, … },
  "pool": 28,
  "pool_ready": true,
  "checkpoint_path": "easey-glyph-flow-abstract-v2.safetensors",
  "preview_format": "jpeg",
  "fps_smooth": 59.8
}
```

### Control messages (browser → server)
```json
{ "type": "mode",     "mode": "live" }
{ "type": "param",    "key": "fg_brightness", "value": 1.4 }
{ "type": "morph",    "mode": "beat" }
{ "type": "preset",   "name": "Bass Pulse" }
{ "type": "midi_learn", "param": "fg_brightness" }
```
