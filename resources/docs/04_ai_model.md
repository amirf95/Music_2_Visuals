# 04 — AI Generative Model

## Architecture: FlowUNet

```
Audio features (12-dim)
        │
        ▼
  audio_embed (Linear 12→96)
        │                         Time embedding (sinusoidal 256-dim)
        └──────────┬──────────────────────────┘
                   │  FiLM conditioning
         ┌─────────▼──────────────────────────────────────────────┐
         │  Encoder                                                │
         │  Conv2D → ResBlock × 2  (96ch,  32×32)                 │
         │  ↓ stride-2  → ResBlock × 2  (192ch, 16×16)            │
         │  ↓ stride-2  → ResBlock × 2  (384ch,  8×8)  ← Attn     │
         │  ↓ stride-2  → ResBlock × 2  (384ch,  4×4)  ← Attn     │
         └──────────────────────┬──────────────────────────────────┘
                                │  skip connections
         ┌──────────────────────▼──────────────────────────────────┐
         │  Decoder (symmetric mirror of encoder)                   │
         │  ResBlock × 2 + upsample × 4                            │
         └──────────────────────┬──────────────────────────────────┘
                                │
                          Conv2D → 16 channels
                                │
                         32×32 glyph grid
```

**Parameter count:** ~34 M (base / realtime variants identical)
**Input:** noise tensor + audio embedding + time scalar
**Output:** 32×32 × 16 channel glyph grid

## FiLM Conditioning

Feature-wise Linear Modulation applies per-channel scale/shift from the audio embedding
at every residual block:

```
y = γ(audio) ⊙ x + β(audio)
```

This keeps the audio semantics coupled to every layer of the generator, not just the input.

## Classifier-Free Guidance (CFG)

When `cfg_scale > 0`, each generation step combines conditional and unconditional predictions:

```
output = uncond + cfg_scale × (cond − uncond)
```

With `cfg_audio = "live"`, the conditioning tensor is built from the current
`AudioFrame` each generation step via the **mood bridge**:

```python
# Spectral centroid drives hue; RMS drives brightness
t[..., 0] += spectral_centroid × 0.4
t[..., 1] += rms × 0.3
```

This ties the _character_ of the generation directly to the music's timbre and energy.

## ODE Solvers

| Solver | NFE / step | Quality | Speed |
|--------|-----------|---------|-------|
| **Euler** | 1 | Good | Fastest |
| **Heun** | 2 | Better | 2× slower |
| **Midpoint** | 2 | Better | 2× slower |

Default: **8 Euler steps** (8 NFE total) for live performance.

## Grid Pool

The `GridPool` runs a background daemon thread that continuously pre-generates glyph grids
into a `queue.Queue`. The render loop pulls grids on beat edges:

```
pool_size = 32 (default for full server)
low_water = 8   (refill trigger)

On beat:  current_grid ← pool.get_nowait()
          display = slerp(beat_phase, prev_grid, current_grid)
```

**SLERP** (spherical linear interpolation) blends `prev_grid` and `current_grid` as
`beat_phase` ticks 0 → 1, creating smooth transitions between AI frames.

## Feedback & Persistence

| Parameter | Range | Effect |
|-----------|-------|--------|
| `feedback_strength` | 0–0.95 | Blend previous grid into new generation (evolution) |
| `persistence` | 0–0.95 | Blend old grid into arriving grids (texture memory) |

## Upscaling Pipeline

```
32×32 glyph grid
    │
    ├─ bilinear / nearest / lanczos ──→ 32n × 32n (render_scale 1–16)
    ├─ Scale2x (optional) ──────────→ 64×64 pixel-art style
    └─ SuperRes CNN (optional) ─────→ 256×256 with learned detail
```

## Trained Styles

| Style | Character | Best For |
|-------|-----------|----------|
| Abstract v2 | Geometric / neon | Electronic, techno |
| Ukiyo-e | Woodblock print lines | Ambient, classical |
| Botanical | Organic plant forms | Downtempo, nature |
| Dark Psy | Acidic, alien | Psytrance, industrial |
| Pixel Art | 8-bit retro | Chiptune, lo-fi |
| Albums | Photography-derived | Hip-hop, R&B |
| Nature | Landscapes, clouds | Ambient, drone |
| Pipeline | Geometric flow | Minimal, techno |
