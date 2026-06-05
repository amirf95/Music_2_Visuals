// Audio_2_Visual — Emir Fenina — WebGL2 spectral shader grid.
// WebGL2, 12 audio feature uniforms for live visual effects.

var ShaderDemo = (function () {
  "use strict";

  // Feature key mapping: server feature names → uniform names
  var FEATURE_KEYS = [
    "bass", "mid", "treble", "rms", "beat_phase", "onset_strength",
    "spectral_centroid", "spectral_flux", "spectral_flatness",
    "spectral_rolloff", "spectral_bandwidth", "zero_crossing_rate"
  ];
  var UNIFORM_NAMES = [
    "u_bass", "u_mid", "u_treble", "u_rms", "u_phase", "u_onset",
    "u_centroid", "u_flux", "u_flatness", "u_rolloff", "u_bandwidth", "u_zcr"
  ];
  var FEATURE_LABELS = [
    "Bass", "Mid", "Treble", "RMS", "Phase", "Onset",
    "Centroid", "Flux", "Flatness", "Rolloff", "Bandwidth", "ZCR"
  ];
  var FEATURE_DESCS = [
    "Terrain mass", "Horizon glow", "Fine lattice", "Neon gain",
    "Hue wheel", "Transient hits", "Warm / cool", "Motion / scroll",
    "Line softness", "Air / depth", "Cell scale", "Camera / grit"
  ];

  // ─── GLSL: shared vertex shader (fullscreen quad) ──────────────

  var VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

  // ─── GLSL: Pass 1 — Tron Grid (ray-plane + 12 audio effects) ──

  var FRAG_GRID = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform float u_time;
uniform float u_scroll;
uniform vec2 u_resolution;
uniform int u_visualMode;  // 0=Grid, 1=Bars, 2=Hybrid mix, 8=Glyph+Echo mix, 16=AI Fullscreen
uniform float u_bpm;       // 0–1 normalized (~60–180 BPM), drives hand / deck motion speed
uniform sampler2D u_backgroundTex;  // Background image texture
uniform sampler2D u_previewTex;      // Stable glyph preview
uniform sampler2D u_previewTexNext; // Incoming frame (cross-fade target)
uniform float u_previewCrossFade;   // 0..1 blend toward u_previewTexNext
uniform int u_previewTransitioning; // 1 while cross-fading AI frames
uniform float u_backgroundReact;    // How much the background reacts to audio (0-1)
uniform int u_hasBackground;        // 1 if background texture is loaded, 0 otherwise
uniform int u_hasPreview;           // 1 if preview canvas captured this frame
uniform float u_paletteHue;       // Global hue rotation (beat-sync palette)

// Audio feature uniforms (0.0 when effect disabled)
uniform float u_bass;
uniform float u_mid;
uniform float u_treble;
uniform float u_rms;
uniform float u_phase;
uniform float u_onset;
uniform float u_centroid;
uniform float u_flux;
uniform float u_flatness;
uniform float u_rolloff;
uniform float u_bandwidth;
uniform float u_zcr;
uniform float u_onset_time;

// HSV-based hue rotation — preserves saturation and value
vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
vec3 hueShift(vec3 c, float shift) {
  vec3 hsv = rgb2hsv(c);
  hsv.x = fract(hsv.x + shift);
  return hsv2rgb(hsv);
}

// Grid line with per-axis AA using fwidth of grid coordinates
// Returns line intensity [0,1], properly anti-aliased
float gridLine(vec2 gridUV, vec2 gridFW, float softness) {
  // Distance to nearest line in each axis (normalized 0..0.5)
  float dX = min(gridUV.x, 1.0 - gridUV.x);
  float dZ = min(gridUV.y, 1.0 - gridUV.y);

  // AA width: half the screen-space derivative, clamped to a minimum
  float aaX = max(0.015 * softness, gridFW.x * 0.6);
  float aaZ = max(0.015 * softness, gridFW.y * 0.6);

  float lx = 1.0 - smoothstep(0.0, aaX, dX);
  float lz = 1.0 - smoothstep(0.0, aaZ, dZ);
  float line = max(lx, lz);

  // Fade when cells are sub-pixel (< ~2px per cell)
  float cellPx = 1.0 / max(gridFW.x, gridFW.y);
  line *= smoothstep(1.0, 2.5, cellPx);

  return line;
}

// ─── Mode-specific visual functions ──

// One sampler per band — mirrors the 12 UI meters (Bass … ZCR)
float barFeature(int i) {
  if (i == 0) return u_bass;
  if (i == 1) return u_mid;
  if (i == 2) return u_treble;
  if (i == 3) return u_rms;
  if (i == 4) return u_phase;
  if (i == 5) return u_onset;
  if (i == 6) return u_centroid;
  if (i == 7) return u_flux;
  if (i == 8) return u_flatness;
  if (i == 9) return u_rolloff;
  if (i == 10) return u_bandwidth;
  return u_zcr;
}

// Blend previous and incoming AI preview (smooth temporal transition)
vec3 samplePreview(vec2 puv) {
  vec3 a = texture(u_previewTex, puv).rgb;
  if (u_previewTransitioning == 0) return a;
  vec3 b = texture(u_previewTexNext, puv).rgb;
  return mix(a, b, clamp(u_previewCrossFade, 0.0, 1.0));
}

// Glitch-dissolve cross-fade for AI Fullscreen mode — block dissolve + chromatic split
vec3 samplePreviewGlitch(vec2 uv) {
  if (u_previewTransitioning == 0) return texture(u_previewTex, uv).rgb;
  float t = clamp(u_previewCrossFade, 0.0, 1.0);
  vec2 block = floor(uv / 0.07);
  float blockNoise = fract(sin(dot(block, vec2(127.1, 311.7))) * 43758.5453);
  float blockT = smoothstep(max(0.0, blockNoise - 0.25), min(1.0, blockNoise + 0.25), t);
  float transient = t * (1.0 - t) * 4.0;
  float bandNoise = fract(sin(floor(uv.y * 30.0) * 93.4 + u_onset_time * 500.0) * 43758.5453);
  float gx = (bandNoise - 0.5) * transient * 0.03;
  float chrom = transient * 0.008;
  vec3 result;
  result.r = mix(texture(u_previewTex,    uv + vec2(gx + chrom, 0.0)).r,
                 texture(u_previewTexNext, uv + vec2(gx + chrom, 0.0)).r, blockT);
  result.g = mix(texture(u_previewTex,    uv + vec2(gx, 0.0)).g,
                 texture(u_previewTexNext, uv + vec2(gx, 0.0)).g, blockT);
  result.b = mix(texture(u_previewTex,    uv + vec2(gx - chrom, 0.0)).b,
                 texture(u_previewTexNext, uv + vec2(gx - chrom, 0.0)).b, blockT);
  return result;
}

vec3 barFillGradient(float t, float hueOff) {
  vec3 cold = vec3(0.04, 0.75, 1.0);
  vec3 midc = vec3(0.35, 0.25, 1.0);
  vec3 hot = vec3(1.0, 0.92, 0.45);
  vec3 c = mix(cold, midc, smoothstep(0.0, 0.5, t));
  c = mix(c, hot, smoothstep(0.35, 1.0, t));
  return hueShift(c, hueOff + u_phase * 0.12);
}

// Bars: 12 columns, height ∝ feature (like vertical meters), glow + reflection
vec3 drawBarsMode(vec2 uv, vec3 bgColor) {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  float nx = clamp(uv.x / aspect * 0.5 + 0.5, 0.0, 0.9999);
  const float NB = 12.0;
  int idx = int(floor(nx * NB));
  float lx = nx * NB - float(idx);

  float hRaw = barFeature(idx);
  float h = max(0.035, hRaw) * 0.86;
  float y0 = -0.5;
  float y1 = y0 + h;

  float edge = smoothstep(0.5, 0.34, abs(lx - 0.5));
  float inCol = step(y0, uv.y) * step(uv.y, y1);
  float body = edge * inCol;

  float tUp = (uv.y - y0) / max(h, 1e-4);
  vec3 core = barFillGradient(clamp(tUp, 0.0, 1.0), float(idx) * 0.018) * body;

  float cap = exp(-abs(uv.y - y1) * 140.0) * edge * step(uv.y, y1 + 0.04);
  core += vec3(1.0, 0.95, 1.0) * cap * (0.55 + hRaw * 0.6);

  float sideGlow = exp(-abs(lx - 0.5) * 5.5) * smoothstep(y1 + 0.12, y1 - 0.02, uv.y);
  core += barFillGradient(1.0, float(idx) * 0.022) * sideGlow * 0.28 * hRaw;

  vec3 col = mix(bgColor, bgColor * 0.35, 0.45) * (0.35 + u_rms * 0.45);
  float gap = smoothstep(0.07, 0.02, min(lx, 1.0 - lx));
  col *= 0.82 + 0.18 * gap;

  for (int g = 1; g <= 5; g++) {
    float yy = y0 + float(g) * 0.135;
    float dL = abs(uv.y - yy);
    col += vec3(0.12, 0.14, 0.2) * exp(-dL * dL * 2500.0) * (0.25 + u_flatness * 0.35);
  }

  col += core;

  if (uv.y < y0) {
    float mirY = 2.0 * y0 - uv.y;
    if (mirY >= y0 && mirY <= y1) {
      float mr = (mirY - y0) / max(h, 1e-4);
      float e2 = smoothstep(0.5, 0.36, abs(lx - 0.5));
      col += barFillGradient(clamp(1.0 - mr, 0.0, 1.0), 0.0) * e2 * 0.2 * (0.35 + u_rms * 0.5);
    }
  }

  float ot = u_time - u_onset_time;
  if (ot >= 0.0 && ot < 0.4) {
    float fp = 1.0 - ot / 0.4;
    col += vec3(1.0, 0.75, 1.0) * fp * fp * u_onset * 0.5;
  }
  if (ot >= 0.0 && ot < 1.0) {
    float ringRadius = ot * 1.55;
    float d = abs(length(uv - vec2(0.0, -0.1)) - ringRadius);
    float ring = 1.0 - smoothstep(0.0, 0.06 + ot * 0.18, d);
    ring *= (1.0 - ot / 1.0) * u_onset;
    col += vec3(1.0, 0.42, 1.0) * ring * 0.8;
  }

  col *= 0.92 + u_rms * 0.12;
  return col;
}

// Rings (mode 2): twelve-feature polar readout + moiré + phase-locked spiral accent
vec3 drawLoopsMode(vec2 uv, vec3 bgColor) {
  const float TAU = 6.2831853;
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  float ang = a + 3.14159265;

  float ia = ang / TAU * 12.0;
  float i0f = floor(ia);
  float tsec = fract(ia);
  int i0 = int(mod(i0f, 12.0));
  int i1 = int(mod(i0f + 1.0, 12.0));
  float featBlend = mix(barFeature(i0), barFeature(i1), smoothstep(0.0, 1.0, tsec));

  vec3 col = mix(bgColor * 0.06, bgColor * 0.18, 0.4 + u_rms * 0.22);

  float targetR = 0.1 + 0.62 * featBlend;
  float thick = 0.035 + u_flatness * 0.07;
  float shell = exp(-abs(r - targetR) / max(thick, 0.018));
  shell *= 0.5 + 0.5 * sin(ang * 3.0 + u_time * 0.38 + u_mid * 2.8);

  vec3 acc = hueShift(vec3(0.15, 0.82, 1.0), u_centroid * 0.45 + u_phase * 0.28);
  acc = mix(acc, vec3(1.0, 0.42, 0.32), u_treble * 0.5);
  col += acc * shell * (0.42 + u_rms * 0.72);

  float moA = sin(r * (14.0 + u_bandwidth * 11.0) - u_time * (1.85 + u_flux * 2.4) + u_phase * 1.3);
  float moB = sin(r * (15.0 + u_flux * 9.0) + a * (2.2 + u_mid * 1.6) - u_time * 2.05);
  float moire = moA * moB;
  float moShow = smoothstep(0.22, 0.9, 0.5 + 0.5 * moire);
  col += hueShift(vec3(0.32, 0.62, 1.0), u_phase * 0.22 + u_rolloff * 0.15)
    * moShow * exp(-r * 0.9) * (0.11 + u_rolloff * 0.24);

  float spPhase = a * (1.0 + u_bass * 2.8) + r * (6.2 + u_treble * 4.5) - u_time * (u_phase * 1.6 + 0.45);
  float spiral = abs(sin(spPhase));
  spiral = 1.0 - smoothstep(0.0, 0.18, spiral);
  col += vec3(1.0, 0.94, 0.78) * spiral * exp(-r * 1.35) * (0.07 + u_onset * 0.18 + u_rms * 0.14);

  float op = u_time - u_onset_time;
  if (op >= 0.0 && op < 1.0) {
    float env = smoothstep(0.0, 0.1, op) * (1.0 - smoothstep(0.72, 1.0, op));
    float shock = abs(r - op * 3.45);
    col += vec3(1.0, 0.96, 1.0) * env * exp(-shock * 24.0) * 2.9 * u_onset;
  }

  col *= 0.52 + 0.48 * exp(-r * r * 0.42);
  col += vec3(0.02, 0.032, 0.055) * (1.0 - exp(-r * 2.9));
  return col;
}

// Phase field (mode 3): traveling interference + zero-crossing filaments + onset ripple
vec3 drawWavesMode(vec2 uv, vec3 bgColor) {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = vec2(uv.x / aspect, uv.y);
  float pr = length(p);
  float t = u_time;

  vec3 col = mix(bgColor * 0.1, bgColor * 0.26, 0.32 + u_rms * 0.38);

  vec2 dir = vec2(0.32 + u_bass * 0.55 - u_mid * 0.28, 0.26 + u_treble * 0.45 - u_flux * 0.32);
  float dlen = length(dir);
  dir = dlen > 1e-3 ? dir / dlen : vec2(0.7071, 0.7071);
  vec2 perp = vec2(-dir.y, dir.x);

  float k0 = 4.0 + u_centroid * 8.5;
  float k1 = 7.2 + u_bandwidth * 6.0;
  float sp = 1.05 + u_rms * 1.05 + u_flux * 0.55;
  float ph = u_phase * 6.2831853;

  float w0 = dot(p, dir) * k0 - t * sp + ph * 0.14;
  float w1 = dot(p, perp) * k1 - t * (sp * 0.68) - ph * 0.22 + u_bass * 2.2;
  float car = sin(w0) * 0.62 + sin(w0 * 1.6180339 + w1 * 0.85) * 0.38;
  float modu = cos(w1 * 0.52 + pr * (3.2 + u_flatness * 5.0)) * (0.22 + u_flatness * 0.55);
  float field = car * (0.72 + modu) + sin(w0 * 0.5 + w1 * 1.1) * 0.2 * u_zcr;
  field *= 1.0 + u_onset * 0.35;

  float fil = 1.0 - smoothstep(0.0, 0.11, abs(field));
  fil *= fil * fil;
  vec3 wc = mix(vec3(0.04, 0.42, 1.0), vec3(1.0, 0.2, 0.62), u_centroid);
  wc = hueShift(wc, u_phase * 0.2 + u_flux * 0.1);
  col += wc * fil * (0.5 + u_rms * 0.85);

  float soft = smoothstep(0.38, 0.78, field * 0.5 + 0.5);
  col += hueShift(vec3(0.15, 0.88, 0.92), u_phase * 0.14 + u_treble * 0.12)
    * soft * 0.14 * (0.35 + u_mid);

  float op = u_time - u_onset_time;
  if (op >= 0.0 && op < 0.6) {
    float ring = abs(pr - op * 3.0);
    col += vec3(1.0, 0.88, 0.98) * exp(-ring * 38.0) * (1.0 - op / 0.6) * u_onset * 0.65;
  }

  float vig = 1.0 - pr * pr * 0.35;
  col *= 0.78 + 0.22 * clamp(vig, 0.0, 1.0);
  return col;
}

// Fluid / smoke: layered advective sine fBm + bright hotspots on onset
vec3 drawFluidMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  vec2 p = uv + vec2(u_scroll * 0.012, u_time * 0.018 * (0.3 + u_flux));
  vec2 vel = vec2(
    sin(p.y * 2.4 + u_bass * 5.0 + u_time * 0.6) * (0.08 + u_mid * 0.12),
    cos(p.x * 2.1 - u_time * 0.55) * (0.07 + u_treble * 0.1)
  );
  p += vel;
  float smoke = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    smoke += amp * sin(p.x * (1.4 + fi * 0.35) + u_time * (0.35 + u_rms * 0.8))
            * sin(p.y * (1.1 + fi * 0.28) - u_scroll * 0.015 - fi);
    p *= 1.74;
    p += vec2(u_phase * 0.12, u_flux * 0.09);
    amp *= 0.5;
  }
  smoke = smoke * 0.5 + 0.5;
  smoke = pow(clamp(smoke, 0.0, 1.0), 0.62 + u_flatness * 0.45);
  vec3 c0 = vec3(0.015, 0.025, 0.08);
  vec3 c1 = hueShift(vec3(0.12, 0.55, 0.92), u_centroid * 0.35 + u_phase * 0.18);
  vec3 c2 = hueShift(vec3(0.95, 0.4, 0.55), u_bandwidth * 0.25 + u_time * 0.05);
  vec3 col = mix(c0, mix(c1, c2, smoke * smoke), smoke);
  float hot = max(0.0, smoke - 0.82);
  col += vec3(1.0, 0.92, 0.75) * hot * hot * 8.0 * (0.2 + u_onset);
  float vig = 1.0 - dot(scrUV - 0.5, scrUV - 0.5) * 0.85;
  col *= 0.55 + 0.45 * clamp(vig, 0.0, 1.0);
  return mix(bgColor * 0.25, col, 0.94);
}

// Glyph field: interference from all 12 features + screen-space glyph grid
vec3 drawGlyphFieldMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  float s = 0.0;
  s += u_bass * sin(dot(uv, vec2(2.1, 1.3)) * 6.2 + u_time * 1.05);
  s += u_mid * sin(dot(uv, vec2(-1.6, 2.85)) * 5.4 - u_time * 0.88);
  s += u_treble * cos(dot(uv, vec2(3.05, 3.15)) * 7.0 + u_scroll * 0.4);
  s += u_rms * sin((uv.x + uv.y) * 7.8 + u_time * (1.0 + u_flux * 1.8));
  s += u_phase * cos(uv.x * 9.5 - uv.y * 6.8);
  s += u_onset * sin(length(uv) * 11.5 - u_time * 4.5);
  s += u_centroid * sin(uv.x * 14.0 + u_time * 0.7);
  s += u_flux * cos(uv.y * 13.5 - u_scroll * 0.35);
  s += u_flatness * sin(dot(uv, vec2(4.8, 3.2)) * 4.5);
  s += u_rolloff * cos(length(uv - vec2(0.15, -0.12)) * 19.0);
  s += u_bandwidth * sin(uv.x * 10.5 * (0.5 + u_zcr) + uv.y * 8.8);
  s += u_zcr * cos((uv.x * uv.y) * 38.0 + u_time * 2.8);
  float v = tanh(s * 0.32) * 0.5 + 0.5;
  vec2 guv = scrUV * 24.0;
  float asp = u_resolution.x / max(u_resolution.y, 1.0);
  guv.x *= asp;
  float gcell = gridLine(fract(guv), fwidth(guv), 1.15 + u_flatness * 2.2);
  vec3 fill = hueShift(vec3(0.12, 0.38, 0.98), v * 0.55 + u_phase * 0.22);
  fill = mix(fill, vec3(0.98, 0.52, 0.12), v * v * u_centroid);
  vec3 col = mix(vec3(0.008, 0.012, 0.03), fill, v);
  vec3 gcol = hueShift(vec3(0.55, 0.85, 1.0), u_phase * 0.15);
  col += gcol * gcell * v * (0.18 + u_treble * 0.65);
  return mix(bgColor * 0.18, col, 0.93);
}

// Echo: blurred live preview + neon screen grid (falls back if no preview)
vec3 drawEchoMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  if (u_hasPreview == 0) {
    return drawFluidMode(uv, bgColor, scrUV);
  }
  vec2 puv = vec2(scrUV.x, 1.0 - scrUV.y);
  vec2 px = vec2(1.0) / max(u_resolution, vec2(1.0));
  vec3 acc = samplePreview(puv) * 0.22;
  acc += samplePreview(puv + vec2(5.0, 0.0) * px.x) * 0.14;
  acc += samplePreview(puv - vec2(5.0, 0.0) * px.x) * 0.14;
  acc += samplePreview(puv + vec2(0.0, 5.0) * px.y) * 0.14;
  acc += samplePreview(puv - vec2(0.0, 5.0) * px.y) * 0.14;
  acc += samplePreview(puv + vec2(3.5, 3.5) * px) * 0.1;
  acc += samplePreview(puv - vec2(3.5, 3.5) * px) * 0.1;
  acc /= 0.98;
  float asp = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 suv = vec2(scrUV.x * asp * 26.0, scrUV.y * 26.0);
  float g = gridLine(fract(suv), fwidth(suv), 1.05);
  vec3 gcol = hueShift(vec3(0.72, 0.12, 1.0), u_phase * 0.25 + u_centroid * 0.15);
  vec3 col = acc * (0.72 + u_rms * 0.42) + gcol * g * (0.1 + u_treble * 0.55);
  col = mix(col, col + vec3(0.15, 0.12, 0.2) * u_flux, 0.25);
  return mix(bgColor * 0.12, col, 0.96);
}

// Mode 8: nearly raw server preview — use this to *see* checkpoint / style differences
// (Echo mode blurs + grids the same signal, so styles look similar.)
vec3 drawGlyphRawMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  if (u_hasPreview == 0) {
    return drawFluidMode(uv, bgColor, scrUV);
  }
  vec2 puv = vec2(scrUV.x, 1.0 - scrUV.y);
  vec3 g = samplePreview(puv);
  float vig = 1.0 - dot(uv, uv) * 0.35;
  vig = clamp(vig, 0.0, 1.0);
  g *= (0.88 + u_rms * 0.18) * vig;
  g = hueShift(g, u_paletteHue * 0.08);
  return mix(bgColor * 0.04, g, 0.99);
}

// Club-style base (preview wash + smoke + RMS) — shared by main(), Clean spectrum, and Deck mode
vec3 deckAmbienceBackdropWithAb(vec2 uv, vec2 scrUV, float abChrom, float smokeT, float blendKick) {
  vec3 bg = vec3(0.015, 0.0, 0.035);
  if (u_hasPreview == 1) {
    vec2 puv = vec2(scrUV.x, 1.0 - scrUV.y);
    vec3 ai = vec3(
      samplePreview(puv + vec2(abChrom * 2.2, 0.0)).r,
      samplePreview(puv + vec2(-abChrom * 0.9, abChrom * 1.1)).g,
      samplePreview(puv + vec2(-abChrom * 2.0, -abChrom * 0.6)).b
    );
    float blendAmt = clamp(0.42 + u_bass * 0.22 + blendKick, 0.0, 1.0);
    bg = mix(bg, ai * vec3(0.92, 0.96, 1.05), blendAmt);
  }
  float smoke = sin(scrUV.x * 16.0 + smokeT * 1.05) * cos(scrUV.y * 12.0 - smokeT * 0.85);
  smoke += sin(length(uv) * 9.0 + u_centroid * 6.28318) * 0.28;
  bg += vec3(0.14, 0.02, 0.2) * smoke * u_flux * 0.18;
  bg += u_rms * vec3(0.06, 0.07, 0.11);
  float noise = sin(scrUV.x * 50.0 + smokeT * 2.0) * cos(scrUV.y * 30.0 + smokeT * 1.5);
  bg += noise * u_zcr * 0.08;
  return bg;
}

vec3 deckAmbienceBackdrop(vec2 uv, vec2 scrUV) {
  vec2 px = vec2(1.0 / max(u_resolution.x, 1.0), 1.0 / max(u_resolution.y, 1.0));
  float ab = (0.12 + u_bass * 0.2 + u_flux * 0.1) * (10.0 + u_flux * 4.0) * max(px.x, px.y);
  return deckAmbienceBackdropWithAb(uv, scrUV, ab, u_time, 0.0);
}

// Mode 9: minimal music visualizer — same club base as Deck, 12 smooth spectrum bars
vec3 drawCleanSpectrumMode(vec2 uv, vec2 scrUV) {
  vec3 bg = deckAmbienceBackdrop(uv, scrUV);
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  float nx = clamp(uv.x / aspect * 0.5 + 0.5, 0.0, 0.9999);
  const float NB = 12.0;
  float ix = floor(nx * NB);
  int idx = int(ix);
  float lx = nx * NB - ix;

  float raw = barFeature(idx);
  float hRaw = sqrt(max(0.0, raw)) * 0.92;
  float h = max(0.04, 0.06 + hRaw * 0.72);
  float y0 = -0.5;
  float y1 = y0 + h;

  float px = max(fwidth(lx), 0.002);
  float barEdge = smoothstep(0.0, px * 4.0, lx) * smoothstep(1.0, 1.0 - px * 4.0, lx);
  float inY = step(y0, uv.y) * step(uv.y, y1);
  float body = barEdge * inY;

  float tUp = (uv.y - y0) / max(h, 1e-4);
  vec3 lowc = vec3(0.14, 0.2, 0.28);
  vec3 highc = vec3(0.75, 0.9, 1.0);
  vec3 bcol = mix(lowc, highc, pow(clamp(tUp, 0.0, 1.0), 0.75));

  vec3 col = bg;
  col += bcol * body;
  float capGlow = exp(-abs(uv.y - y1) * 100.0) * barEdge * step(uv.y, y1 + 0.04);
  col += vec3(0.85, 0.93, 1.0) * capGlow * (0.12 + raw * 0.4);

  float baseLine = exp(-abs(uv.y + 0.5) * 95.0);
  col += vec3(0.07, 0.08, 0.1) * baseLine * (0.35 + u_rms * 0.45);
  col *= 0.94 + u_rms * 0.06;
  return col;
}

// Forward declaration for hybrid mode (GLSL requires known signature before first use on some drivers).
vec3 drawAuroraMode(vec2 uv, vec3 bgColor, vec2 scrUV);

// Hybrid mode: spectrum rings + phase field + fluid + glyph field + aurora.
vec3 drawHybridMixMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  vec3 loops = drawLoopsMode(uv, bgColor);
  vec3 phaseF = drawWavesMode(uv, bgColor);
  vec3 fluid = drawFluidMode(uv, bgColor, scrUV);
  vec3 glyph = drawGlyphFieldMode(uv, bgColor, scrUV);
  vec3 aur = drawAuroraMode(uv, bgColor, scrUV);

  // Beat-locked slow morph across the five looks, while keeping all visible.
  float tt = u_time * (0.16 + u_phase * 0.08);
  float w0 = 0.2 + 0.8 * (0.5 + 0.5 * sin(tt + 0.0));
  float w1 = 0.2 + 0.8 * (0.5 + 0.5 * sin(tt + 1.256));
  float w2 = 0.2 + 0.8 * (0.5 + 0.5 * sin(tt + 2.513));
  float w3 = 0.2 + 0.8 * (0.5 + 0.5 * sin(tt + 3.769));
  float w4 = 0.2 + 0.8 * (0.5 + 0.5 * sin(tt + 5.026));
  float ws = max(1e-4, w0 + w1 + w2 + w3 + w4);
  vec3 col = (loops * w0 + phaseF * w1 + fluid * w2 + glyph * w3 + aur * w4) / ws;

  return col * (0.95 + u_rms * 0.12);
}

// AI-rich mode: blend raw glyph with echo texture.
vec3 drawGlyphEchoMixMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  vec3 raw = drawGlyphRawMode(uv, bgColor, scrUV);
  vec3 echo = drawEchoMode(uv, bgColor, scrUV);
  float k = clamp(0.45 + u_flux * 0.35 + u_onset * 0.25, 0.25, 0.9);
  return mix(raw, echo, k);
}

// Mode 16: AI Fullscreen — AI image is the primary visual; audio reactive effects layered on top.
// Falls back to fluid mode when no checkpoint is running (u_hasPreview == 0).
vec3 drawAIFullscreenMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  if (u_hasPreview == 0) {
    return drawFluidMode(uv, bgColor, scrUV);
  }
  // Bass + onset drive a zoom pulse (pull in on beat)
  float zoomPulse = 1.0 - u_bass * 0.06;
  float onsetAge = u_time - u_onset_time;
  if (onsetAge >= 0.0 && onsetAge < 0.25) {
    float op = 1.0 - onsetAge / 0.25;
    zoomPulse -= u_onset * op * op * 0.08;
  }
  zoomPulse = clamp(zoomPulse, 0.82, 1.0);
  // Center zoom + flip Y for texture convention
  vec2 puv = vec2(scrUV.x, 1.0 - scrUV.y);
  puv = (puv - 0.5) * zoomPulse + 0.5;
  // Scanline horizontal micro-displacement from ZCR
  float scanOff = sin(puv.y * u_resolution.y * 0.4 + u_time * 45.0) * u_zcr * 0.004;
  // Hard row-glitch on onset transient
  float glitchRowOff = 0.0;
  if (onsetAge >= 0.0 && onsetAge < 0.12 && u_onset > 0.3) {
    float rowNoise = fract(sin(floor(puv.y * 35.0) * 127.1 + u_onset_time * 333.7) * 43758.5453);
    glitchRowOff = (rowNoise - 0.5) * (1.0 - onsetAge / 0.12) * u_onset * 0.035;
  }
  puv = clamp(puv + vec2(scanOff + glitchRowOff, 0.0), 0.0, 1.0);
  // Chromatic aberration from spectral flux + onset decay
  float onsetDecay = max(0.0, 1.0 - onsetAge * 8.0);
  float abAmt = 0.003 + u_flux * 0.015 + u_onset * 0.018 * onsetDecay;
  vec3 g;
  g.r = samplePreviewGlitch(puv + vec2( abAmt,  abAmt * 0.3)).r;
  g.g = samplePreviewGlitch(puv).g;
  g.b = samplePreviewGlitch(puv + vec2(-abAmt * 0.9, -abAmt * 0.5)).b;
  // Audio reactive color grading
  g.r *= 1.0 + u_bass * 0.30;
  g.b *= 1.0 + u_treble * 0.28;
  g   *= 0.7 + u_rms * 0.65;
  // Beat-phase hue rotation
  g = hueShift(g, u_phase * 0.6 + u_paletteHue * 0.05);
  // Neon edge bloom: bright areas gain a hue-shifted halo
  float lum = dot(g, vec3(0.2126, 0.7152, 0.0722));
  float edge = max(0.0, lum - 0.55) * (0.6 + u_mid * 0.7);
  g += hueShift(vec3(0.15, 0.55, 1.0), u_centroid * 0.8) * edge * 1.8;
  // CRT scanline texture from ZCR
  g *= 1.0 - (0.5 + 0.5 * sin(puv.y * u_resolution.y * 0.5)) * u_zcr * 0.12;
  // Brief white flash on hard onset
  if (onsetAge >= 0.0 && onsetAge < 0.06 && u_onset > 0.4) {
    float fl = (1.0 - onsetAge / 0.06) * u_onset * 0.4;
    g += vec3(fl * 0.7, fl * 0.5, fl * 0.9);
  }
  // Vignette to frame the image
  vec2 vq = puv - 0.5;
  g *= clamp(1.0 - dot(vq, vq) * 1.8, 0.0, 1.0);
  return g;
}

// Rounded-rect SDF (half-extents b, corner radius r)
float deckSdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Mode 10: club / VJ — twin decks + stylized robot hands; motion speed ∝ u_bpm; AI preview = bg wash
vec3 drawDeckRobotMode(vec2 uv, vec2 scrUV) {
  float bpmN = clamp(u_bpm, 0.0, 1.0);
  float spd = mix(0.35, 2.85, bpmN);
  float t = u_time * spd + u_phase * 6.2831853;
  float ot = u_time - u_onset_time;
  float kick = 0.0;
  if (ot >= 0.0 && ot < 0.35) {
    kick = (1.0 - ot / 0.35) * (1.0 - ot / 0.35) * u_onset;
  }

  float hitPulse = 0.0;
  if (ot >= 0.0 && ot < 0.22) {
    hitPulse = (1.0 - ot / 0.22) * u_onset * 1.15;
  }

  vec2 px = vec2(1.0 / max(u_resolution.x, 1.0), 1.0 / max(u_resolution.y, 1.0));
  float hit = kick * 0.9 + u_onset * exp(-max(ot, 0.0) * 14.0) * 0.85;
  float ab = hit * (10.0 + u_flux * 6.0) * max(px.x, px.y);
  vec3 bg = deckAmbienceBackdropWithAb(uv, scrUV, ab, t, kick * 0.2);
  vec3 col = bg;

  float deckY = -0.38;
  float deckMask = smoothstep(deckY + 0.42, deckY - 0.02, uv.y);
  vec3 deckCol = vec3(0.045, 0.05, 0.065);
  col = mix(col, deckCol, deckMask * 0.94);

  vec2 lp = uv - vec2(-0.46, -0.2);
  vec2 rp = uv - vec2(0.46, -0.2);
  float platL = length(lp) - 0.155;
  float platR = length(rp) - 0.155;
  float plat = (1.0 - smoothstep(0.0, 0.02, abs(platL))) + (1.0 - smoothstep(0.0, 0.02, abs(platR)));
  col += vec3(0.06, 0.08, 0.1) * plat * 0.9;
  col += vec3(0.0, 0.75, 0.95) * (exp(-abs(platL) * 80.0) + exp(-abs(platR) * 80.0)) * 0.35;

  float hitJit = hitPulse * 2.9 + kick * 1.15;
  float amp = 1.0 + hitJit;
  vec2 offL = vec2(
    sin(t * 1.15) * 0.11 * amp + kick * 0.07,
    cos(t * 1.05) * 0.055 * amp
  );
  vec2 offR = vec2(
    sin(t * 1.15 + 1.85) * 0.1 * amp + kick * 0.08,
    cos(t * 1.05 + 1.4) * 0.052 * amp
  );
  offL += vec2(sin(uv.y * 62.0 + t * 4.0), cos(uv.x * 54.0 - t * 3.5)) * hitJit * 0.045;
  offR += vec2(cos(uv.y * 58.0 - t * 3.5), sin(uv.x * 51.0 + t * 4.2)) * hitJit * 0.045;

  float hitEarly = 0.0;
  if (ot >= 0.0 && ot < 0.18) {
    hitEarly = (1.0 - ot / 0.18) * u_onset;
  }
  vec2 shake = vec2(
    hitEarly * 0.05 * sin(uv.y * 130.0 + u_time * 55.0),
    hitEarly * 0.042 * cos(uv.x * 118.0 - u_time * 48.0)
  );

  vec2 hL = uv - vec2(-0.46, -0.02) - offL - shake;
  float dL = deckSdRoundBox(hL, vec2(0.13, 0.095), 0.038);
  dL = min(dL, deckSdRoundBox(hL - vec2(-0.06, 0.11), vec2(0.022, 0.055), 0.01));
  dL = min(dL, deckSdRoundBox(hL - vec2(0.02, 0.11), vec2(0.022, 0.055), 0.01));
  dL = min(dL, deckSdRoundBox(hL - vec2(0.1, 0.11), vec2(0.022, 0.055), 0.01));
  dL = min(dL, deckSdRoundBox(hL - vec2(0.18, 0.11), vec2(0.022, 0.055), 0.01));

  vec2 hR = uv - vec2(0.46, -0.02) - offR + shake * vec2(0.92, -1.0);
  float dR = deckSdRoundBox(hR, vec2(0.13, 0.095), 0.038);
  dR = min(dR, deckSdRoundBox(hR - vec2(-0.06, 0.11), vec2(0.022, 0.055), 0.01));
  dR = min(dR, deckSdRoundBox(hR - vec2(0.02, 0.11), vec2(0.022, 0.055), 0.01));
  dR = min(dR, deckSdRoundBox(hR - vec2(0.1, 0.11), vec2(0.022, 0.055), 0.01));
  dR = min(dR, deckSdRoundBox(hR - vec2(0.18, 0.11), vec2(0.022, 0.055), 0.01));

  float aa = max(fwidth(dL), fwidth(dR)) * 1.5;
  float mL = 1.0 - smoothstep(-aa, aa, dL);
  float mR = 1.0 - smoothstep(-aa, aa, dR);
  vec3 metalL = mix(vec3(0.22, 0.26, 0.32), vec3(0.5, 0.58, 0.62), hL.x * 0.4 + 0.5);
  vec3 metalR = mix(vec3(0.22, 0.26, 0.32), vec3(0.5, 0.58, 0.62), hR.x * 0.4 + 0.5);
  metalL = hueShift(metalL, u_paletteHue * 0.05);
  metalR = hueShift(metalR, u_paletteHue * 0.05);
  col = mix(col, metalL, mL * 0.96);
  col = mix(col, metalR, mR * 0.96);

  float edgeL = exp(-max(dL, 0.0) * 90.0) * mL;
  float edgeR = exp(-max(dR, 0.0) * 90.0) * mR;
  col += vec3(0.0, 0.9, 1.0) * edgeL * 0.45;
  col += vec3(1.0, 0.15, 0.85) * edgeR * 0.45;

  float scan = sin(uv.y * 130.0 + u_time * 2.2) * 0.5 + 0.5;
  col += scan * (mL + mR) * 0.05 * u_treble;

  if (ot >= 0.0 && ot < 0.4) {
    float e = 1.0 - ot / 0.4;
    col += vec3(1.0, 0.95, 1.0) * e * e * u_onset * 0.55;
  }

  // Onset → chromatic split + scan glitch (kick/snare reads as physical "hit")
  col.r += hitPulse * 0.52;
  col.b -= hitPulse * 0.39;
  col.g += hitPulse * 0.1;
  col.rg += vec2(-1.0, 1.0) * hitPulse * vec2(0.2, 0.14);
  vec2 uvJ = uv + vec2(hitPulse * 0.042 * sin(uv.y * 95.0), hitPulse * 0.034 * cos(uv.x * 88.0));
  vec3 split = vec3(
    col.r + hitPulse * 0.22 * sin(uvJ.y * 210.0),
    col.g,
    col.b - hitPulse * 0.18 * sin(uvJ.x * 195.0)
  );
  col = mix(col, split, hitPulse * (mL + mR) * 0.55);
  col += (mL + mR) * hitPulse * 0.22 * sin(uvJ.x * 120.0 + uvJ.y * 100.0);
  col += vec3(0.2, 0.06, 0.32) * hitPulse * hitPulse * sin(uv.x * 200.0 + u_time * 40.0);

  float vig = 1.0 - dot(uv, uv) * 0.28;
  col *= 0.55 + 0.45 * clamp(vig, 0.0, 1.0);
  return col;
}

// Aurora (mode 7): layered light curtains, soft bloom, grain — all 12 features (no ML)
vec3 drawAuroraMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  float t = u_time;
  float r = length(uv);
  float ang = atan(uv.y, uv.x);

  vec2 w = uv + vec2(
    sin(uv.y * 3.2 + t * 0.9 + u_bass * 3.0) * (0.06 + u_flux * 0.14),
    cos(uv.x * 2.1 - t * 0.7 + u_mid * 2.5) * (0.05 + u_bandwidth * 0.08)
  );

  float f = 0.0;
  f += sin(w.x * 2.1 + t * 1.1) * 0.5 + 0.5;
  f += sin(w.x * 5.5 - t * 1.6 + u_treble * 6.0) * 0.22;
  f += sin(w.y * 4.0 + w.x * 2.5 + t * 0.85) * (0.18 + u_flatness * 0.12);
  f = pow(clamp(f * 0.35 + u_rms * 0.45, 0.0, 1.0), 0.85 + u_flatness * 0.35);

  float curtain = exp(-abs(uv.y - sin(uv.x * 1.8 + t * 0.5) * 0.35) * (2.5 + u_treble * 4.0));
  curtain += exp(-abs(uv.y + 0.2 - cos(uv.x * 2.2 - t * 0.4) * 0.28) * (1.8 + u_mid * 3.0)) * 0.65;

  vec3 baseA = hueShift(vec3(0.12, 0.55, 1.0), u_phase * 0.3 + u_centroid * 0.25);
  vec3 baseB = hueShift(vec3(0.8, 0.15, 0.75), u_flux * 0.2 + ang * 0.08);
  vec3 blend = mix(baseA, baseB, smoothstep(0.15, 0.85, sin(ang * 3.0 + t * 0.3) * 0.5 + 0.5));
  vec3 fill = mix(blend, vec3(0.35, 0.95, 0.85), u_flatness * 0.35);

  float veil = exp(-r * (0.55 + u_rolloff * 0.5)) * (0.35 + u_rms * 0.45);
  vec3 col = fill * f * curtain + fill * veil * 0.85;
  col += hueShift(vec3(0.4, 0.9, 1.0), u_phase * 0.15) * curtain * u_bass * 0.35;

  float gx = sin(127.0 * scrUV.x * u_resolution.x + 89.0 * scrUV.y * u_resolution.y + t * 7.0);
  col += vec3(1.0) * gx * gx * u_zcr * 0.025;

  float op = u_time - u_onset_time;
  if (op >= 0.0 && op < 0.5) {
    float e = 1.0 - op / 0.5;
    col += vec3(1.0, 0.9, 1.0) * e * e * u_onset * 0.65;
  }

  float vig = 1.0 - dot(uv, uv) * 0.38;
  col *= 0.55 + 0.45 * clamp(vig, 0.0, 1.0);
  return mix(bgColor * (0.12 + u_rms * 0.08), col, 0.94);
}

// Mode 11: Kaleidoscope — fold UV into N-way mirror symmetry then run grid shader inside
vec3 drawKaleidoscopeMode(vec2 uv, vec3 bgColor, vec2 scrUV) {
  const float TAU = 6.2831853;
  const float N = 7.0;
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  float seg = TAU / N;
  a = mod(a + u_time * (0.04 + u_flux * 0.06) + u_phase * 0.5, seg);
  if (a > seg * 0.5) a = seg - a;
  vec2 fUV = vec2(cos(a), sin(a)) * r;
  // Color the folded UV using aurora + overlay
  vec3 col = drawAuroraMode(fUV, bgColor, scrUV) * 0.65;
  float rings = sin(r * (18.0 + u_bandwidth * 12.0) - u_time * (2.0 + u_bass * 2.5));
  rings = pow(max(rings, 0.0), 2.5);
  col += hueShift(vec3(0.3, 0.8, 1.0), u_centroid * 0.4 + u_phase * 0.3) * rings * (0.4 + u_rms * 0.6);
  float spokes = abs(sin(a * N * 0.5));
  spokes = smoothstep(0.88, 1.0, spokes) * exp(-r * 0.6);
  col += hueShift(vec3(1.0, 0.6, 0.2), u_phase * 0.25) * spokes * (0.5 + u_treble * 0.6);
  col *= 0.92 + u_rms * 0.12;
  return col;
}

// Mode 12: Lissajous oscilloscope — classic XY figures driven by spectral features
vec3 drawLissajousMode(vec2 uv, vec3 bgColor) {
  float a = 2.0 + floor(u_bass * 4.5 + 0.5);
  float b = 3.0 + floor(u_treble * 3.5 + 0.5);
  float delta = u_phase * 3.14159265 + u_centroid * 1.2;
  float scale = 0.68 + u_rms * 0.18;
  vec3 col = bgColor * 0.06;
  float minD = 1e6;
  const int STEPS = 320;
  for (int i = 0; i < STEPS; i++) {
    float tt = float(i) / float(STEPS) * 6.2831853;
    vec2 p = vec2(sin(a * tt + delta), sin(b * tt)) * scale;
    float d = length(uv - p);
    if (d < minD) minD = d;
  }
  float line = exp(-minD * (55.0 + u_flux * 30.0));
  float line2 = exp(-minD * (20.0 + u_bandwidth * 15.0));
  vec3 lineCol = hueShift(vec3(0.15, 0.85, 1.0), u_centroid * 0.5 + u_phase * 0.35);
  col += lineCol * line * (0.85 + u_rms * 0.8);
  col += hueShift(lineCol, 0.12) * line2 * 0.28;
  float ot = u_time - u_onset_time;
  if (ot >= 0.0 && ot < 0.5) {
    float e = 1.0 - ot / 0.5;
    col += vec3(1.0, 0.9, 1.0) * e * e * u_onset * 0.6;
  }
  return col * (0.9 + u_rms * 0.1);
}

void main() {
  vec2 uv = v_uv * 2.0 - 1.0;
  float aspect = u_resolution.x / u_resolution.y;
  uv.x *= aspect;

  vec3 col = vec3(0.0);

  // BACKGROUND: uploaded photo or procedural base — same audio-reactive treatment either way
  vec2 bgUV = v_uv;
  bgUV += vec2(sin(bgUV.y * 10.0 + u_time * 0.5) * u_flux * u_backgroundReact * 0.1,
               cos(bgUV.x * 8.0 + u_time * 0.3) * u_flatness * u_backgroundReact * 0.1);

  vec3 bgColor;
  vec3 deckBase = deckAmbienceBackdrop(uv, v_uv);
  if (u_hasBackground == 1) {
    vec3 tex = texture(u_backgroundTex, bgUV).rgb;
    float k = clamp(u_backgroundReact, 0.0, 1.0);
    bgColor = mix(deckBase, tex, 0.35 + 0.50 * k);
  } else {
    bgColor = deckBase;
  }

  col = bgColor;

  // Route to appropriate visualization mode
  if (u_visualMode == 1) {
    col = drawBarsMode(uv, bgColor);
  } else if (u_visualMode == 2) {
    col = drawHybridMixMode(uv, bgColor, v_uv);
  } else if (u_visualMode == 8) {
    col = drawGlyphEchoMixMode(uv, bgColor, v_uv);
  } else if (u_visualMode == 11) {
    col = drawKaleidoscopeMode(uv, bgColor, v_uv);
  } else if (u_visualMode == 12) {
    col = drawLissajousMode(uv, bgColor);
  } else if (u_visualMode == 16) {
    col = drawAIFullscreenMode(uv, bgColor, v_uv);
  } else {
    // Default: Grid mode (u_visualMode == 0)
    
    // Camera: height modulated by ZCR
    vec3 ro = vec3(0.0, 2.5 + u_zcr * 2.0, 0.0);
    vec3 lookAt = vec3(0.0, 0.0, 20.0);

    vec3 fwd = normalize(lookAt - ro);
    vec3 right = normalize(cross(fwd, vec3(0.0, 1.0, 0.0)));
    vec3 up = cross(right, fwd);
    vec3 rd = normalize(fwd * 1.8 + right * uv.x + up * uv.y);

    // Ray-plane intersection with optional terrain displacement
    float denom = rd.y;
    if (denom < -0.001) {
      // First pass: flat-plane intersection for terrain height estimate
      float t0 = -ro.y / denom;
      vec3 p0 = ro + rd * t0;

      // Terrain wave displacement (bass) — gentle rolling hills
      float wz = p0.z + u_scroll;
      float waveHeight = u_bass * 0.7* (
        sin(p0.x * 0.4 + wz * 0.25 + u_time * 0.4) * 0.6 +
        sin(p0.x * 0.7 - wz * 0.4 + u_time * 0.7) * 0.4
      );

      // Second pass: intersect with displaced plane at y=waveHeight
      float t = -(ro.y - waveHeight) / denom;
      if (t < 0.0) t = t0;
      vec3 hitPos = ro + rd * t;

      // World-space XZ with scroll
      vec2 worldXZ = hitPos.xz + vec2(0.0, u_scroll);

      // Grid parameters: scale from bandwidth (subtle breathing)
      float gridSize = 0.8 + u_bandwidth * 0.4;
      float majorSize = gridSize * 5.0;

      // Line softness from flatness
      float softness = 1.0 + u_flatness * 3.0;

      // Grid coordinates + screen-space derivatives for AA
      vec2 minorUV = fract(worldXZ / gridSize);
      vec2 minorFW = fwidth(worldXZ / gridSize);
      float line = gridLine(minorUV, minorFW, softness);

      vec2 majorUV = fract(worldXZ / majorSize);
      vec2 majorFW = fwidth(worldXZ / majorSize);
      float majorLine = gridLine(majorUV, majorFW, softness);

      // Distance fog: draw distance from rolloff
      float fogExp = 0.02 + (1.0 - u_rolloff) * 0.06;
      float fog = exp(-t * fogExp);

      // Base neon colors: neon purple
      vec3 lineColor = vec3(0.8, 0.0, 1.0);
      vec3 majorColor = vec3(1.0, 0.2, 1.0);

      // Color temperature: purple ↔ pink (centroid) - reduced intensity
      lineColor = mix(lineColor, vec3(1.0, 0.3, 0.8), u_centroid * 0.5);
      majorColor = mix(majorColor, vec3(1.0, 0.4, 0.9), u_centroid * 0.5);

      // Hue rotation from beat_phase
      if (u_phase > 0.001) {
        lineColor = hueShift(lineColor, u_phase);
        majorColor = hueShift(majorColor, u_phase);
      }

      // Minor line brightness from treble — dim at rest, treble reveals them
      float minorBright = 0.12 + u_treble * 0.88;

      // Combine: minor lines + major lines
      col = bgColor + lineColor * line * minorBright + majorColor * majorLine * 1.2;
      col *= fog;

      // Proximity glow: also scaled by minorBright so treble controls ALL minor visibility
      float proxGlow = smoothstep(30.0, 2.0, t) * (0.4 + u_flux * 0.2);
      col += lineColor * line * proxGlow * minorBright * fog;

      // Overall brightness from RMS (higher floor, smoother scaling)
      col *= 0.65 + u_rms * 0.7;

      // Pulse ring from onset — bright expanding ring
      float ringAge = u_time - u_onset_time;
      if (ringAge >= 0.0 && ringAge < 1.2) {
        float ringRadius = ringAge * 25.0;
        float distFromCenter = length(hitPos.xz - vec2(0.0, 8.0));
        float ringDist = abs(distFromCenter - ringRadius);
        float ringWidth = 0.2 + ringAge * 1.0;
        float ring = 1.0 - smoothstep(0.0, ringWidth, ringDist);
        ring *= max(0.0, 1.0 - ringAge / 1.2);
        // Bright purple flash, distinct from grid lines
        vec3 ringColor = vec3(1.0, 0.4, 1.0);
        col += ringColor * ring * fog * 3.0;
      }

      // Horizon glow: tight band at horizon only (rd.y ≈ 0)
      float horizonBand = exp(-abs(rd.y) * 80.0);
      float horizonIntensity = 0.15 + u_mid * 0.45;
      vec3 horizonCol = mix(vec3(0.3, 0.0, 0.5), vec3(0.8, 0.2, 0.9), u_centroid);
      col += horizonCol * horizonBand * horizonIntensity;

      float star = sin(hitPos.x * 0.07 + hitPos.z * 0.05 + u_time * 0.35);
      star = star * sin(hitPos.z * 0.11 - u_time * 0.28);
      star = pow(max(0.0, star), 10.0);
      col += hueShift(lineColor, u_phase * 0.2) * star * (0.08 + u_treble * 0.35) * fog;

      if (u_hasPreview == 1) {
        vec2 puv = vec2(v_uv.x, 1.0 - v_uv.y);
        vec3 ai = samplePreview(puv);
        ai = hueShift(ai, u_paletteHue * 0.08 + u_phase * 0.04);
        float aiMix = (0.15 + u_rms * 0.2) * fog;
        col = mix(col, col + ai * (0.4 + u_flux * 0.28), clamp(aiMix, 0.0, 0.5));
      }
    }
  }

  col = hueShift(col, u_paletteHue);

  float gOt = u_time - u_onset_time;
  if (gOt >= 0.0 && gOt < 0.2) {
    float gw = smoothstep(0.2, 0.0, gOt) * clamp(u_onset, 0.0, 1.0);
    float rn = fract(sin(dot(uv + vec2(gOt * 3.1), vec2(12.9898, 78.233))) * 43758.5453);
    col.r += gw * 0.38 * rn;
    col.b *= 1.0 - 0.42 * gw * fract(rn * 6.18 + gOt);
    col += (rn - 0.5) * gw * 0.28;
    float scn = sin(v_uv.y * u_resolution.y * 0.62 + u_time * 52.0);
    col *= 1.0 - 0.24 * gw * scn * scn;
  }

  fragColor = vec4(col, 1.0);
}`;

  // ─── GLSL: Pass 2 — Output (ACES tonemap + vignette) ──────────

  var FRAG_OUTPUT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_color;

vec3 aces(vec3 x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
}

void main() {
  vec3 col = texture(u_color, v_uv).rgb;

  col = aces(col);

  // Vignette
  vec2 q = v_uv - 0.5;
  float vig = 1.0 - dot(q, q) * 1.6;
  vig = smoothstep(0.0, 1.0, clamp(vig, 0.0, 1.0));
  col *= vig;

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}`;

  // ─── ShaderDemo class ─────────────────────────────────────────

  function ShaderDemo(canvasEl) {
    this.canvas = canvasEl;
    this.gl = null;
    this.running = false;
    this.rafId = null;
    this.startTime = 0;
    this._lastFrameTime = 0;

    this.programs = {};
    this.fbos = {};
    this.quadVAO = null;
    this.uniformLocs = {};

    this._resizeObs = null;
    this._needsResize = true;

    // Audio features
    this.features = {};
    this.rawFeatures = {};
    this.enables = {};
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var k = FEATURE_KEYS[i];
      this.features[k] = 0;
      this.rawFeatures[k] = 0;
      this.enables[k] = true;
    }

    this._scrollOffset = 0;
    this._onsetActive = false;
    this._onsetTime = -10;
    this.visualMode = 0;  // default: Grid
    this.bpmNormalized = 0.5;  // 0–1 (~60–180 BPM), smoothed toward _bpmTargetNorm
    this._bpmTargetNorm = 0.5;
    this.backgroundTex = null;
    this.previewTex = null;
    this.previewTexNext = null;
    this._previewHasFirstFrame = false;
    this._previewFramePending = false;
    this._pendingBitmap = null;
    this._previewTransitioning = false;
    this._previewTransitionT0 = 0;
    this._previewCrossFade = 0;
    this._previewCrossFadeMs = 1500;
    this._fpsT0 = 0;
    this._fpsFrameCount = 0;
    this.fpsSmooth = 0;
    this.backgroundReact = 1.0;
    this.paletteHue = 0.0;
    this.beatSyncModes = false;
    this.beatSyncPalette = false;
    this.timerCycleModes = false;
    this._timerCycleNextAt = 0;
    this._boundRender = this._render.bind(this);

    this._init();
  }

  ShaderDemo.VISUAL_MODE_COUNT = 9;

  // Expose static arrays for panel construction
  ShaderDemo.FEATURE_KEYS = FEATURE_KEYS;
  ShaderDemo.FEATURE_LABELS = FEATURE_LABELS;
  ShaderDemo.FEATURE_DESCS = FEATURE_DESCS;

  // ─── Init ─────────────────────────────────────────────────────

  ShaderDemo.prototype._init = function () {
    var gl = this.canvas.getContext("webgl2", {
      alpha: false, antialias: false, depth: false,
      stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false
    });
    if (!gl) return;
    this.gl = gl;

    this._hasFloatFBO = !!gl.getExtension("EXT_color_buffer_float");
    if (!this._hasFloatFBO) {
      this._hasFloatFBO = !!gl.getExtension("EXT_color_buffer_half_float");
    }

    this._buildQuad();

    this.programs.grid   = this._buildProgram(VERT_SRC, FRAG_GRID);
    this.programs.output = this._buildProgram(VERT_SRC, FRAG_OUTPUT);

    if (!this.programs.grid || !this.programs.output) {
      console.error("[ShaderDemo] Failed to compile shaders");
      this.gl = null;
      return;
    }

    this._cacheUniforms();
    this._createFBOs();

    this.previewTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.previewTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.previewTexNext = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.previewTexNext);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Placeholder for u_backgroundTex when no user image — keeps sampler valid (u_hasBackground still gates shader use)
    this.backgroundDummyTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.backgroundDummyTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);

    var self = this;
    this._resizeObs = new ResizeObserver(function () {
      self._needsResize = true;
    });
    this._resizeObs.observe(this.canvas);
  };

  // ─── Quad geometry ────────────────────────────────────────────

  ShaderDemo.prototype._buildQuad = function () {
    var gl = this.gl;
    var verts = new Float32Array([-1,-1, 1,-1, -1,1, 1,1]);
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVAO = vao;
  };

  // ─── Shader compilation ───────────────────────────────────────

  ShaderDemo.prototype._compileShader = function (type, src) {
    var gl = this.gl;
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error("[ShaderDemo] Shader compile error:", gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  };

  ShaderDemo.prototype._buildProgram = function (vertSrc, fragSrc) {
    var gl = this.gl;
    var vs = this._compileShader(gl.VERTEX_SHADER, vertSrc);
    var fs = this._compileShader(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "a_pos");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("[ShaderDemo] Program link error:", gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  };

  // ─── Uniform caching ─────────────────────────────────────────

  ShaderDemo.prototype._cacheUniforms = function () {
    var gl = this.gl;
    var locs = this.uniformLocs;

    var gp = this.programs.grid;
    locs.grid = {
      u_time:       gl.getUniformLocation(gp, "u_time"),
      u_scroll:     gl.getUniformLocation(gp, "u_scroll"),
      u_resolution: gl.getUniformLocation(gp, "u_resolution"),
      u_visualMode: gl.getUniformLocation(gp, "u_visualMode"),
      u_backgroundTex: gl.getUniformLocation(gp, "u_backgroundTex"),
      u_backgroundReact: gl.getUniformLocation(gp, "u_backgroundReact"),
      u_hasBackground: gl.getUniformLocation(gp, "u_hasBackground"),
      u_previewTex: gl.getUniformLocation(gp, "u_previewTex"),
      u_previewTexNext: gl.getUniformLocation(gp, "u_previewTexNext"),
      u_previewCrossFade: gl.getUniformLocation(gp, "u_previewCrossFade"),
      u_previewTransitioning: gl.getUniformLocation(gp, "u_previewTransitioning"),
      u_hasPreview: gl.getUniformLocation(gp, "u_hasPreview"),
      u_paletteHue: gl.getUniformLocation(gp, "u_paletteHue"),
      u_onset_time: gl.getUniformLocation(gp, "u_onset_time"),
      u_bpm: gl.getUniformLocation(gp, "u_bpm")
    };
    // Cache all 12 audio feature uniform locations
    for (var i = 0; i < UNIFORM_NAMES.length; i++) {
      locs.grid[UNIFORM_NAMES[i]] = gl.getUniformLocation(gp, UNIFORM_NAMES[i]);
    }

    var op = this.programs.output;
    locs.output = {
      u_color: gl.getUniformLocation(op, "u_color")
    };
  };

  // ─── FBO management ───────────────────────────────────────────

  ShaderDemo.prototype._createFBO = function (w, h) {
    var gl = this.gl;
    var fb = gl.createFramebuffer();
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this._hasFloatFBO) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { fb: fb, tex: tex, w: w, h: h };
  };

  ShaderDemo.prototype._deleteFBO = function (fbo) {
    if (!fbo) return;
    this.gl.deleteFramebuffer(fbo.fb);
    this.gl.deleteTexture(fbo.tex);
  };

  ShaderDemo.prototype._createFBOs = function () {
    var w = this.canvas.width || 1;
    var h = this.canvas.height || 1;
    this.fbos.main = this._createFBO(w, h);
  };

  ShaderDemo.prototype._resizeFBOs = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 1.0);
    var w = Math.round(this.canvas.clientWidth * dpr);
    var h = Math.round(this.canvas.clientHeight * dpr);
    if (w < 1) w = 1;
    if (h < 1) h = 1;
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;

    this._deleteFBO(this.fbos.main);
    this.fbos.main = this._createFBO(w, h);
  };

  // ─── Draw quad ────────────────────────────────────────────────

  ShaderDemo.prototype._drawQuad = function () {
    var gl = this.gl;
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  };

  ShaderDemo.prototype._glErrorName = function (code) {
    var gl = this.gl;
    if (!gl) return "UNKNOWN_GL_CONTEXT";
    if (code === gl.NO_ERROR) return "NO_ERROR";
    if (code === gl.INVALID_ENUM) return "INVALID_ENUM";
    if (code === gl.INVALID_VALUE) return "INVALID_VALUE";
    if (code === gl.INVALID_OPERATION) return "INVALID_OPERATION";
    if (code === gl.INVALID_FRAMEBUFFER_OPERATION) return "INVALID_FRAMEBUFFER_OPERATION";
    if (code === gl.OUT_OF_MEMORY) return "OUT_OF_MEMORY";
    if (code === gl.CONTEXT_LOST_WEBGL) return "CONTEXT_LOST_WEBGL";
    return "UNKNOWN_ERROR_CODE";
  };

  ShaderDemo.prototype._checkGlError = function (stage, extra) {
    var gl = this.gl;
    if (!gl) return false;
    var hadError = false;
    var code = gl.getError();
    while (code !== gl.NO_ERROR) {
      hadError = true;
      console.error("[ShaderDemo][WebGL][" + stage + "]", {
        code: code,
        name: this._glErrorName(code),
        mode: this.visualMode,
        running: this.running,
        extra: extra || null
      });
      code = gl.getError();
    }
    return hadError;
  };

  // ─── Feature smoothing ────────────────────────────────────────

  ShaderDemo.prototype._smoothFeatures = function (dt) {
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var key = FEATURE_KEYS[i];
      var raw = this.rawFeatures[key];
      var cur = this.features[key];

      // Phase is a continuous ramp, pass through directly
      if (key === "beat_phase") {
        this.features[key] = raw;
        continue;
      }

      // Per-feature asymmetric smoothing: fast attack, slower release
      var attack = 12.0;
      var release = 5.0;
      if (key === "onset_strength") {
        attack = 25.0;
        release = 3.0;
      } else if (key === "spectral_flux" || key === "spectral_rolloff" ||
                 key === "spectral_bandwidth") {
        // Faster response for effects that feel sluggish when smoothed
        attack = 18.0;
        release = 10.0;
      }

      var rate = raw > cur ? attack : release;
      this.features[key] = cur + (raw - cur) * Math.min(1.0, rate * dt);
    }
  };

  ShaderDemo.prototype._syncVisualModeSelect = function () {
    var sel = document.getElementById("demo-visual-select");
    if (sel) sel.value = String(this.visualMode);
  };

  // ─── Render loop ──────────────────────────────────────────────

  ShaderDemo.prototype._render = function (timestamp) {
    if (!this.running) return;
    var gl = this.gl;
    if (!gl) return;
    try {
      if (this._needsResize) {
        this._resizeFBOs();
        this._needsResize = false;
        this._checkGlError("resize-fbos", { canvasW: this.canvas.width, canvasH: this.canvas.height });
      }

      var t = (timestamp - this.startTime) * 0.001;
      var dt = this._lastFrameTime > 0 ? (timestamp - this._lastFrameTime) * 0.001 : 0.016;
      this._lastFrameTime = timestamp;
      if (dt > 0.1) dt = 0.016; // clamp large gaps

      var w = this.canvas.width;
      var h = this.canvas.height;

      // Smooth audio features
      this._smoothFeatures(dt);

      // Ease BPM toward server estimate (reduces jittery hand speed in Deck mode)
      var bpmAlpha = Math.min(1.0, 4.5 * dt);
      this.bpmNormalized += (this._bpmTargetNorm - this.bpmNormalized) * bpmAlpha;

      // Onset edge-trigger for pulse ring (use raw value, gate by enable)
      // Higher reset threshold so it re-arms in fast music (psytrance etc.)
      // Minimum 0.25s between triggers to avoid overlapping rings
      var rawOnset = this.rawFeatures.onset_strength;
      var timeSinceLast = t - this._onsetTime;
      var beatFired = false;
      if (rawOnset > 0.25 && !this._onsetActive && this.enables.onset_strength && timeSinceLast > 0.25) {
        this._onsetActive = true;
        this._onsetTime = t;
        beatFired = true;
      }
      if (rawOnset < 0.15) {
        this._onsetActive = false;
      }

      if (beatFired) {
        if (this.beatSyncModes) {
          this.visualMode = (this.visualMode + 1) % ShaderDemo.VISUAL_MODE_COUNT;
          this._syncVisualModeSelect();
        }
        if (this.beatSyncPalette) {
          this.paletteHue = (this.paletteHue + 0.14 + Math.random() * 0.1) % 1.0;
        }
      }

      if (this.timerCycleModes) {
        if (this._timerCycleNextAt <= 0) this._timerCycleNextAt = t + 20.0;
        while (t >= this._timerCycleNextAt) {
          this._timerCycleNextAt += 20.0;
          this.visualMode = (this.visualMode + 1) % ShaderDemo.VISUAL_MODE_COUNT;
          this._syncVisualModeSelect();
        }
      } else {
        this._timerCycleNextAt = 0;
      }

      // Scroll accumulation: speed = base + flux contribution
      var fluxVal = this.features.spectral_flux * (this.enables.spectral_flux ? 1.0 : 0.0);
      var speed = 2.0 + fluxVal * 6.0;
      this._scrollOffset += speed * dt;

      // --- Pass 1: Grid → FBO ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos.main.fb);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.programs.grid);
      var gl_ = this.uniformLocs.grid;
      gl.uniform1f(gl_.u_time, t);
      gl.uniform1f(gl_.u_scroll, this._scrollOffset);
      gl.uniform2f(gl_.u_resolution, w, h);
      gl.uniform1i(gl_.u_visualMode, this.visualMode);
      gl.uniform1f(gl_.u_backgroundReact, this.backgroundReact);
      gl.uniform1i(gl_.u_hasBackground, this.backgroundTex ? 1 : 0);
      gl.uniform1f(gl_.u_onset_time, this._onsetTime);
      gl.uniform1f(gl_.u_paletteHue, this.paletteHue);
      gl.uniform1f(gl_.u_bpm, this.bpmNormalized);

      var previewCanvas = document.getElementById("canvas");
      var hasPreview = 0;
      var trans = 0;
      var pcf = 0;

      if (this._previewTransitioning) {
        var elapsed = performance.now() - this._previewTransitionT0;
        this._previewCrossFade = Math.min(1, elapsed / this._previewCrossFadeMs);
        if (this._previewCrossFade >= 1) {
          var tmpT = this.previewTex;
          this.previewTex = this.previewTexNext;
          this.previewTexNext = tmpT;
          this._previewTransitioning = false;
          this._previewCrossFade = 0;
        }
      }

      // Upload pending AI frame to GPU texture.
      // KEY INVARIANT: never restart a cross-fade already in progress.
      // Binary frames arrive at ~30 fps; without this guard every RAF
      // resets _previewTransitionT0 so pcf never rises above ~0.01 and
      // the art is frozen on the first frame forever.
      if (this._pendingBitmap) {
        var bmp = this._pendingBitmap;
        this._pendingBitmap = null;
        if (!this._previewHasFirstFrame) {
          // Seed the stable texture with the very first decoded frame.
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, this.previewTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          this._previewHasFirstFrame = true;
        } else if (!this._previewTransitioning) {
          // Previous cross-fade done — start a new one to the latest frame.
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, this.previewTexNext);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          this._previewTransitioning = true;
          this._previewTransitionT0 = performance.now();
          this._previewCrossFade = 0;
        }
        // Always close: frees the decoded bitmap whether uploaded or discarded.
        bmp.close();
      } else if (this._previewFramePending && previewCanvas &&
                 previewCanvas.width > 2 && previewCanvas.height > 2) {
        // Canvas fallback (audio_visual.js calls notifyNewPreviewFrame instead
        // of setPendingPreviewBitmap).  Same no-restart guard applies.
        if (!this._previewHasFirstFrame) {
          this._previewFramePending = false;
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, this.previewTex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, previewCanvas);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          this._previewHasFirstFrame = true;
        } else if (!this._previewTransitioning) {
          // Consume the pending flag and start cross-fade to latest canvas content.
          this._previewFramePending = false;
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, this.previewTexNext);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, previewCanvas);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          this._previewTransitioning = true;
          this._previewTransitionT0 = performance.now();
          this._previewCrossFade = 0;
        }
        // When transitioning: leave _previewFramePending = true so the flag
        // immediately triggers the NEXT cross-fade once this one completes.
      }

      // Gate preview uniforms only for modes that read u_previewTex in GLSL.
      // Mode 16 (AI Fullscreen) was previously missing from this list — that was
      // the root cause of the art not updating without a hard refresh.
      var usePrev =
        (this.visualMode === 0 || this.visualMode === 6 || this.visualMode === 8 ||
         this.visualMode === 10 || this.visualMode === 16) &&
        this._previewHasFirstFrame;

      if (usePrev) {
        hasPreview = 1;
        trans = this._previewTransitioning ? 1 : 0;
        pcf = this._previewCrossFade;
      }

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.previewTex);
      gl.uniform1i(gl_.u_previewTex, 2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.previewTexNext);
      gl.uniform1i(gl_.u_previewTexNext, 3);
      gl.uniform1f(gl_.u_previewCrossFade, pcf);
      gl.uniform1i(gl_.u_previewTransitioning, trans);
      gl.uniform1i(gl_.u_hasPreview, hasPreview);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.backgroundTex || this.backgroundDummyTex);
      gl.uniform1i(gl_.u_backgroundTex, 1);

      // Set all 12 audio feature uniforms (multiplied by enable flag and global amplification)
      for (var i = 0; i < FEATURE_KEYS.length; i++) {
        var loc = gl_[UNIFORM_NAMES[i]];
        if (loc === null) continue;
        var val = this.features[FEATURE_KEYS[i]] * (this.enables[FEATURE_KEYS[i]] ? 1.0 : 0.0);
        gl.uniform1f(loc, val);
      }

      this._drawQuad();

      // --- Pass 2: Output → screen ---
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.programs.output);
      var ol = this.uniformLocs.output;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fbos.main.tex);
      gl.uniform1i(ol.u_color, 0);
      this._drawQuad();

      this._fpsFrameCount++;
      var fpsElapsed = timestamp - this._fpsT0;
      if (fpsElapsed >= 500) {
        this.fpsSmooth = (this._fpsFrameCount * 1000) / fpsElapsed;
        this._fpsFrameCount = 0;
        this._fpsT0 = timestamp;
      }

      this.rafId = requestAnimationFrame(this._boundRender);
    } catch (err) {
      console.error("[ShaderDemo][RenderCrash]", {
        message: err && err.message ? err.message : String(err),
        stack: err && err.stack ? err.stack : null,
        timestamp: timestamp,
        visualMode: this.visualMode,
        running: this.running,
        canvasW: this.canvas ? this.canvas.width : null,
        canvasH: this.canvas ? this.canvas.height : null,
        hasPreviewTex: !!this.previewTex,
        hasPreviewTexNext: !!this.previewTexNext,
        hasBackgroundTex: !!this.backgroundTex
      });
      this.running = false;
      this.rafId = null;
    }
  };

  // ─── Public API ───────────────────────────────────────────────

  ShaderDemo.prototype.isSupported = function () {
    return !!this.gl;
  };

  ShaderDemo.prototype.start = function () {
    if (!this.gl || this.running) return;
    this.running = true;
    this.startTime = performance.now();
    this._lastFrameTime = 0;
    this._scrollOffset = 0;
    this._timerCycleNextAt = 0;
    this._needsResize = true;
    this._fpsT0 = performance.now();
    this._fpsFrameCount = 0;
    this.fpsSmooth = 0;
    this.rafId = requestAnimationFrame(this._boundRender);
  };

  ShaderDemo.prototype.stop = function () {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  ShaderDemo.prototype.updateFeatures = function (obj) {
    if (!obj) return;
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var key = FEATURE_KEYS[i];
      if (obj[key] !== undefined) {
        this.rawFeatures[key] = obj[key];
      }
    }
  };

  ShaderDemo.prototype.setEnable = function (key, val) {
    if (this.enables.hasOwnProperty(key)) {
      this.enables[key] = !!val;
    }
  };

  ShaderDemo.prototype.getEnables = function () {
    var copy = {};
    for (var k in this.enables) copy[k] = this.enables[k];
    return copy;
  };

  ShaderDemo.prototype.setVisualMode = function (mode) {
    this.visualMode = Math.max(0, Math.min(ShaderDemo.VISUAL_MODE_COUNT - 1, Math.floor(mode)));
  };

  /** @param {number} bpm - beats per minute from analyzer (e.g. 60–180); drives deck mode motion */
  ShaderDemo.prototype.setBpmFromMeta = function (bpm) {
    var x = Number(bpm);
    if (!isFinite(x) || x <= 0) x = 120;
    this._bpmTargetNorm = Math.max(0, Math.min(1, (x - 60) / 120));
  };

  /** Call after a new glyph preview is drawn to #canvas (enables 1.5s cross-fade between AI frames). */
  ShaderDemo.prototype.notifyNewPreviewFrame = function () {
    this._previewFramePending = true;
  };

  /**
   * Pass a decoded ImageBitmap for direct GPU texture upload on the next RAF tick.
   * Preferred over notifyNewPreviewFrame — eliminates the intermediate 2D-canvas read.
   * The bitmap is closed by ShaderDemo after texImage2D; caller must NOT close it.
   */
  ShaderDemo.prototype.setPendingPreviewBitmap = function (bitmap) {
    if (this._pendingBitmap) this._pendingBitmap.close();
    this._pendingBitmap = bitmap;
  };

  /** Smoothed WebGL frame rate (updated ~2×/s) for perf overlay. */
  ShaderDemo.prototype.getClientFps = function () {
    return this.fpsSmooth || 0;
  };

  ShaderDemo.prototype.loadBackgroundImage = function (dataUrl) {
    var gl = this.gl;
    if (!gl) return;

    var img = new Image();
    var self = this;
    img.onload = function() {
      if (self.backgroundTex) {
        gl.deleteTexture(self.backgroundTex);
      }
      self.backgroundTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, self.backgroundTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
    };
    img.src = dataUrl;
  };

  /** Drop user background; shader keeps procedural base (u_hasBackground = 0). */
  ShaderDemo.prototype.clearBackgroundImage = function () {
    var gl = this.gl;
    if (!gl) return;
    if (this.backgroundTex) {
      gl.deleteTexture(this.backgroundTex);
      this.backgroundTex = null;
    }
  };

  ShaderDemo.prototype.setBackgroundReact = function (val) {
    this.backgroundReact = Math.max(0.0, Math.min(1.0, val));
  };

  ShaderDemo.prototype.destroy = function () {
    this.stop();
    if (this._resizeObs) {
      this._resizeObs.disconnect();
      this._resizeObs = null;
    }
    if (this.gl) {
      var gl = this.gl;
      this._deleteFBO(this.fbos.main);
      for (var name in this.programs) {
        if (this.programs[name]) gl.deleteProgram(this.programs[name]);
      }
      if (this.quadVAO) gl.deleteVertexArray(this.quadVAO);
      if (this.previewTex) gl.deleteTexture(this.previewTex);
      this.previewTex = null;
      if (this.previewTexNext) gl.deleteTexture(this.previewTexNext);
      this.previewTexNext = null;
      if (this.backgroundTex) gl.deleteTexture(this.backgroundTex);
      this.backgroundTex = null;
      if (this.backgroundDummyTex) gl.deleteTexture(this.backgroundDummyTex);
      this.backgroundDummyTex = null;
      this.gl = null;
    }
  };

  ShaderDemo.isWebGL2Supported = function () {
    try {
      var c = document.createElement("canvas");
      var g = c.getContext("webgl2");
      var ok = !!g;
      if (g) { var ext = g.getExtension("WEBGL_lose_context"); if (ext) ext.loseContext(); }
      return ok;
    } catch (e) { return false; }
  };

  return ShaderDemo;
})();
