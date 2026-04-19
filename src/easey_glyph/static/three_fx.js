(function () {
  "use strict";

  function clamp01(x) {
    return Math.max(0, Math.min(1, Number(x) || 0));
  }

  function ThreeFxLayer(canvasEl) {
    this.canvas = canvasEl;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.clock = null;
    this.running = false;
    this.rafId = null;
    this.enabled = true;
    this.cinematicMode = false;
    this.features = {};
    this.preset = "tunnel";

    this._group = null;
    this._particleMat = null;
    this._ring = null;
    this._anomaly = null;
    this._anomalyGlow = null;
    this._anomalyUniforms = null;
    this._anomalyGlowUniforms = null;
    this._barsGroup = null;
    this._bars = [];
    this._voiceGrid = null;
    this._voiceCols = 48;
    this._voiceRows = 22;
    this._voiceHistory = [];
    this._pulseLight = null;
    this._ambient = null;
    this._lastDebugAt = 0;
    this._lastPresetLogged = "";
    this._warnedMissingThree = false;
    this._warnedInitFailure = false;

    this._init();
  }

  ThreeFxLayer.prototype._init = function () {
    if (!window.THREE || !this.canvas) {
      if (!this._warnedMissingThree) {
        console.error("[ThreeFx][Init] Missing THREE or canvas", {
          hasTHREE: !!window.THREE,
          hasCanvas: !!this.canvas
        });
        this._warnedMissingThree = true;
      }
      return;
    }
    var THREE = window.THREE;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance"
      });
    } catch (e) {
      if (!this._warnedInitFailure) {
        console.error("[ThreeFx][Init] Renderer creation failed", {
          message: e && e.message ? e.message : String(e),
          stack: e && e.stack ? e.stack : null
        });
        this._warnedInitFailure = true;
      }
      return;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 120);
    this.camera.position.set(0, 0.3, 7.5);
    this.clock = new THREE.Clock();

    this._group = new THREE.Group();
    this.scene.add(this._group);

    var ringGeo = new THREE.TorusKnotGeometry(1.7, 0.22, 200, 24);
    var ringMat = new THREE.MeshStandardMaterial({
      color: 0x48d5ff,
      emissive: 0x351067,
      emissiveIntensity: 1.2,
      metalness: 0.25,
      roughness: 0.38,
      transparent: true,
      opacity: 0.85
    });
    this._ring = new THREE.Mesh(ringGeo, ringMat);
    this._group.add(this._ring);

    this._buildAnomalyObjects();
    this._buildSpectrumBars();
    this._buildVoiceGrid();

    var pCount = 1500;
    var pPos = new Float32Array(pCount * 3);
    for (var i = 0; i < pCount; i++) {
      var r = 3.0 + Math.random() * 5.0;
      var a = Math.random() * Math.PI * 2.0;
      var y = (Math.random() - 0.5) * 4.0;
      pPos[i * 3] = Math.cos(a) * r;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = Math.sin(a) * r;
    }
    var pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    this._particleMat = new THREE.PointsMaterial({
      color: 0xc0f5ff,
      size: 0.03,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var points = new THREE.Points(pGeo, this._particleMat);
    this._group.add(points);

    this._ambient = new THREE.AmbientLight(0x6f67ff, 0.65);
    this.scene.add(this._ambient);
    this._pulseLight = new THREE.PointLight(0xff57cc, 2.0, 18.0, 2.0);
    this._pulseLight.position.set(0, 0, 2.6);
    this.scene.add(this._pulseLight);

    this._onResize();
    var self = this;
    window.addEventListener("resize", function () {
      self._onResize();
    });
  };

  ThreeFxLayer.prototype._checkRendererState = function (stage) {
    if (!this.renderer) {
      console.error("[ThreeFx][" + stage + "] Missing renderer");
      return false;
    }
    var gl = this.renderer.getContext ? this.renderer.getContext() : null;
    if (!gl) {
      console.error("[ThreeFx][" + stage + "] Missing WebGL context");
      return false;
    }
    if (gl.isContextLost && gl.isContextLost()) {
      console.error("[ThreeFx][" + stage + "] WebGL context lost");
      return false;
    }
    return true;
  };

  ThreeFxLayer.prototype._logFrameDebug = function (t, f) {
    var now = performance.now();
    var presetChanged = this._lastPresetLogged !== this.preset;
    if (!presetChanged && (now - this._lastDebugAt) < 2000) return;
    this._lastDebugAt = now;
    this._lastPresetLogged = this.preset;
    console.log("[ThreeFx][Frame]", {
      preset: this.preset,
      enabled: this.enabled,
      running: this.running,
      cinematicMode: this.cinematicMode,
      time: Number(t.toFixed(3)),
      bass: clamp01(f.bass),
      mid: clamp01(f.mid),
      treble: clamp01(f.treble),
      rms: clamp01(f.rms),
      onset: clamp01(f.onset_strength),
      flux: clamp01(f.spectral_flux)
    });
  };

  ThreeFxLayer.prototype._buildVoiceGrid = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;
    this._voiceGrid = new THREE.Group();
    this._voiceGrid.visible = false;
    this._voiceHistory = [];
    for (var r = 0; r < this._voiceRows; r++) {
      var row = [];
      for (var c = 0; c < this._voiceCols; c++) {
        var cell = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.08, 0.08),
          new THREE.MeshStandardMaterial({
            color: 0x59c9ff,
            emissive: 0x0f1b2f,
            emissiveIntensity: 0.45,
            roughness: 0.42,
            metalness: 0.1,
            transparent: true,
            opacity: 0.86
          })
        );
        cell.position.set(
          (c - this._voiceCols * 0.5) * 0.1,
          (r - this._voiceRows * 0.5) * 0.09 - 0.2,
          -1.8
        );
        this._voiceGrid.add(cell);
        row.push(cell);
      }
      this._voiceHistory.push(row);
    }
    this._group.add(this._voiceGrid);
  };

  ThreeFxLayer.prototype._buildSpectrumBars = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;
    this._barsGroup = new THREE.Group();
    this._barsGroup.visible = false;
    var count = 56;
    var radius = 2.55;
    for (var i = 0; i < count; i++) {
      var a = (i / count) * Math.PI * 2.0;
      var g = new THREE.BoxGeometry(0.09, 0.24, 0.09);
      var m = new THREE.MeshStandardMaterial({
        color: 0x69e2ff,
        emissive: 0x122449,
        emissiveIntensity: 0.55,
        roughness: 0.32,
        metalness: 0.15,
        transparent: true,
        opacity: 0.92
      });
      var b = new THREE.Mesh(g, m);
      b.position.set(Math.cos(a) * radius, 0.0, Math.sin(a) * radius);
      b.lookAt(0, 0, 0);
      this._barsGroup.add(b);
      this._bars.push(b);
    }
    this._group.add(this._barsGroup);
  };

  ThreeFxLayer.prototype._buildAnomalyObjects = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;

    var anomalyGeo = new THREE.IcosahedronGeometry(1.45, 6);
    this._anomalyUniforms = {
      u_time: { value: 0 },
      u_audio: { value: 0 },
      u_distortion: { value: 0.38 },
      u_colorA: { value: new THREE.Color(0xff6a2f) },
      u_colorB: { value: new THREE.Color(0xffffff) }
    };

    var anomalyMat = new THREE.ShaderMaterial({
      uniforms: this._anomalyUniforms,
      transparent: true,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: [
        "uniform float u_time;",
        "uniform float u_audio;",
        "uniform float u_distortion;",
        "varying vec3 vNormalW;",
        "varying vec3 vPosW;",
        "float hash(vec3 p) {",
        "  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));",
        "  p *= 17.0;",
        "  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));",
        "}",
        "float noise3(vec3 p) {",
        "  vec3 i = floor(p);",
        "  vec3 f = fract(p);",
        "  f = f * f * (3.0 - 2.0 * f);",
        "  float n000 = hash(i + vec3(0.0, 0.0, 0.0));",
        "  float n100 = hash(i + vec3(1.0, 0.0, 0.0));",
        "  float n010 = hash(i + vec3(0.0, 1.0, 0.0));",
        "  float n110 = hash(i + vec3(1.0, 1.0, 0.0));",
        "  float n001 = hash(i + vec3(0.0, 0.0, 1.0));",
        "  float n101 = hash(i + vec3(1.0, 0.0, 1.0));",
        "  float n011 = hash(i + vec3(0.0, 1.0, 1.0));",
        "  float n111 = hash(i + vec3(1.0, 1.0, 1.0));",
        "  float nx00 = mix(n000, n100, f.x);",
        "  float nx10 = mix(n010, n110, f.x);",
        "  float nx01 = mix(n001, n101, f.x);",
        "  float nx11 = mix(n011, n111, f.x);",
        "  float nxy0 = mix(nx00, nx10, f.y);",
        "  float nxy1 = mix(nx01, nx11, f.y);",
        "  return mix(nxy0, nxy1, f.z) * 2.0 - 1.0;",
        "}",
        "void main() {",
        "  vec3 p = position;",
        "  float n = noise3(normalize(p) * 3.2 + vec3(u_time * 0.35));",
        "  float a = 0.12 + u_audio * 0.7;",
        "  p += normal * n * u_distortion * a;",
        "  vec4 world = modelMatrix * vec4(p, 1.0);",
        "  vPosW = world.xyz;",
        "  vNormalW = normalize(mat3(modelMatrix) * normal);",
        "  gl_Position = projectionMatrix * viewMatrix * world;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float u_time;",
        "uniform float u_audio;",
        "uniform vec3 u_colorA;",
        "uniform vec3 u_colorB;",
        "varying vec3 vNormalW;",
        "varying vec3 vPosW;",
        "void main() {",
        "  vec3 V = normalize(cameraPosition - vPosW);",
        "  float fres = 1.0 - max(0.0, dot(normalize(vNormalW), V));",
        "  fres = pow(fres, 2.0 + u_audio * 2.5);",
        "  float pulse = 0.82 + 0.18 * sin(u_time * 2.0);",
        "  vec3 col = mix(u_colorA, u_colorB, fres) * pulse * (1.0 + u_audio * 0.9);",
        "  float alpha = clamp(fres * (0.86 - u_audio * 0.3), 0.06, 0.95);",
        "  gl_FragColor = vec4(col, alpha);",
        "}"
      ].join("\n")
    });
    this._anomaly = new THREE.Mesh(anomalyGeo, anomalyMat);
    this._anomaly.visible = false;
    this._group.add(this._anomaly);

    var glowGeo = new THREE.SphereGeometry(1.95, 72, 72);
    this._anomalyGlowUniforms = {
      u_time: { value: 0 },
      u_audio: { value: 0 },
      u_color: { value: new THREE.Color(0xff7d40) }
    };
    var glowMat = new THREE.ShaderMaterial({
      uniforms: this._anomalyGlowUniforms,
      transparent: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: [
        "varying vec3 vN;",
        "varying vec3 vP;",
        "void main() {",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  vP = wp.xyz;",
        "  vN = normalize(mat3(modelMatrix) * normal);",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float u_time;",
        "uniform float u_audio;",
        "uniform vec3 u_color;",
        "varying vec3 vN;",
        "varying vec3 vP;",
        "void main() {",
        "  vec3 V = normalize(cameraPosition - vP);",
        "  float fres = pow(1.0 - max(0.0, dot(normalize(vN), V)), 1.7);",
        "  float pulse = 0.55 + 0.45 * sin(u_time * 1.5);",
        "  float a = (0.08 + u_audio * 0.24) * fres * pulse;",
        "  gl_FragColor = vec4(u_color, a);",
        "}"
      ].join("\n")
    });
    this._anomalyGlow = new THREE.Mesh(glowGeo, glowMat);
    this._anomalyGlow.visible = false;
    this._group.add(this._anomalyGlow);
  };

  ThreeFxLayer.prototype._onResize = function () {
    if (!this.renderer || !this.camera || !this.canvas) return;
    var w = this.canvas.clientWidth || window.innerWidth || 1;
    var h = this.canvas.clientHeight || window.innerHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
  };

  ThreeFxLayer.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (this.canvas) {
      this.canvas.style.opacity = this.enabled ? "1" : "0";
    }
  };

  ThreeFxLayer.prototype.setCinematicMode = function (on) {
    this.cinematicMode = !!on;
    if (!this.renderer) return;
    if (this.cinematicMode) {
      this.renderer.setClearColor(0x030306, 1);
    } else {
      this.renderer.setClearColor(0x000000, 0);
    }
  };

  ThreeFxLayer.prototype.updateFeatures = function (features) {
    this.features = features || {};
  };

  ThreeFxLayer.prototype.setPreset = function (name) {
    var n = String(name || "").toLowerCase();
    if (n !== "tunnel" && n !== "galaxy" && n !== "liquid" && n !== "anomaly" && n !== "l1ve" && n !== "threeaudio") n = "tunnel";
    this.preset = n;
    if (this._ring) this._ring.visible = n !== "anomaly";
    if (this._anomaly) this._anomaly.visible = n === "anomaly";
    if (this._anomalyGlow) this._anomalyGlow.visible = n === "anomaly";
    if (this._barsGroup) this._barsGroup.visible = n === "l1ve";
    if (this._voiceGrid) this._voiceGrid.visible = n === "threeaudio";
    console.log("[ThreeFx][Preset]", {
      preset: n,
      ringVisible: !!(this._ring && this._ring.visible),
      anomalyVisible: !!(this._anomaly && this._anomaly.visible),
      anomalyGlowVisible: !!(this._anomalyGlow && this._anomalyGlow.visible),
      barsVisible: !!(this._barsGroup && this._barsGroup.visible),
      voiceGridVisible: !!(this._voiceGrid && this._voiceGrid.visible)
    });
  };

  ThreeFxLayer.prototype.getPreset = function () {
    return this.preset;
  };

  ThreeFxLayer.prototype.start = function () {
    if (this.running || !this.renderer) return;
    this.running = true;
    this.clock.start();
    this._tick();
  };

  ThreeFxLayer.prototype.stop = function () {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  ThreeFxLayer.prototype._tick = function () {
    if (!this.running) return;
    var self = this;
    this.rafId = requestAnimationFrame(function () {
      self._tick();
    });
    if (!this.enabled) return;
    if (!this._checkRendererState("tick-pre")) return;
    try {
      var t = this.clock.getElapsedTime();
      var f = this.features || {};
      var bass = clamp01(f.bass);
      var mid = clamp01(f.mid);
      var treble = clamp01(f.treble);
      var rms = clamp01(f.rms);
      var onset = clamp01(f.onset_strength);
      var phase = clamp01(f.beat_phase);
      var flux = clamp01(f.spectral_flux);
      var band = clamp01(f.spectral_bandwidth);
      this._logFrameDebug(t, f);

      if (this.preset === "threeaudio") {
        if (!this._voiceHistory.length || !this._voiceHistory[0] || !this._voiceHistory[0].length) {
          console.error("[ThreeFx][threeaudio] Voice grid not initialized", {
            rows: this._voiceRows,
            cols: this._voiceCols,
            historyRows: this._voiceHistory.length
          });
        }
        this._group.rotation.y += 0.002 + flux * 0.01;
        this._group.rotation.x = Math.sin(t * 0.28) * 0.04;
        var centroid = clamp01(f.spectral_centroid);
        var rolloff = clamp01(f.spectral_rolloff);
        var zcr = clamp01(f.zero_crossing_rate);
        var frame = new Array(this._voiceCols);
        for (var vc = 0; vc < this._voiceCols; vc++) {
          var x = vc / Math.max(1, this._voiceCols - 1);
          var env =
            bass * Math.max(0, 1.0 - x * 1.2) +
            mid * (1.0 - Math.abs(x - 0.5) * 1.8) +
            treble * Math.max(0, (x - 0.2) * 1.1);
          var shimmer = 0.5 + 0.5 * Math.sin(t * (2.8 + flux * 2.1) + x * (10.0 + zcr * 10.0));
          frame[vc] = Math.max(0, env * 0.95 + shimmer * 0.38 + rms * 0.25 + onset * 0.3);
        }
        for (var rr = this._voiceRows - 1; rr > 0; rr--) {
          for (var cc = 0; cc < this._voiceCols; cc++) {
            var prev = this._voiceHistory[rr - 1][cc];
            var cur = this._voiceHistory[rr][cc];
            cur.scale.z += ((0.15 + prev.scale.z * 0.92) - cur.scale.z) * 0.35;
            cur.position.z = -1.8 + cur.scale.z * 0.18 + rr * 0.03;
            var hue2 = (0.52 + (cc / this._voiceCols) * 0.25 + phase * 0.16 + centroid * 0.08) % 1;
            cur.material.color.setHSL(hue2, 0.92, 0.58);
            cur.material.emissive.setHSL(hue2, 0.78, 0.25);
            cur.material.emissiveIntensity = 0.35 + rms * 0.9 + rolloff * 0.5;
          }
        }
        for (var fc = 0; fc < this._voiceCols; fc++) {
          var head = this._voiceHistory[0][fc];
          var h2 = 0.15 + frame[fc] * (0.25 + rolloff * 0.6);
          head.scale.z += (h2 - head.scale.z) * 0.48;
          head.position.z = -1.8 + head.scale.z * 0.2;
        }
        var rScale = 0.7 + rms * 0.2;
        this._ring.scale.set(rScale, rScale, rScale);
        this._ring.material.emissiveIntensity = 0.3 + rms * 0.6;
        this._ring.material.color.setHSL((0.56 + phase * 0.18) % 1, 0.75, 0.5);
        this._particleMat.size = 0.01 + treble * 0.035;
        this._particleMat.opacity = 0.12 + rms * 0.3;
        this._pulseLight.intensity = 0.5 + onset * 3.0 + bass * 1.2;
        this._ambient.intensity = 0.2 + rms * 0.55;
        this.camera.position.z += (7.9 - this.camera.position.z) * 0.07;
      } else if (this.preset === "l1ve") {
      this._group.rotation.y += 0.005 + flux * 0.014;
      this._group.rotation.x = Math.sin(t * 0.35) * 0.06;
      var core = 0.9 + rms * 0.32 + bass * 0.2;
      this._ring.scale.set(core, core, core);
      this._ring.material.emissiveIntensity = 0.45 + rms * 1.2 + treble * 0.6;
      this._ring.material.color.setHSL((0.58 + phase * 0.34) % 1, 0.85, 0.56);

      for (var bi = 0; bi < this._bars.length; bi++) {
        var bar = this._bars[bi];
        var k = bi / Math.max(1, this._bars.length - 1);
        var wave = 0.5 + 0.5 * Math.sin(t * (2.5 + flux * 2.0) + k * 12.0 + phase * 6.28318);
        var energy = (bass * (1.0 - k) * 0.7) + (mid * (1.0 - Math.abs(k - 0.5) * 2.0) * 0.9) + (treble * k * 0.8);
        var h = 0.25 + (wave * 0.35 + energy * 1.25 + onset * 0.25);
        bar.scale.y += (h - bar.scale.y) * 0.22;
        bar.position.y = -0.45 + bar.scale.y * 0.58;
        var hue = (0.54 + k * 0.28 + phase * 0.18) % 1;
        bar.material.color.setHSL(hue, 0.92, 0.62);
        bar.material.emissive.setHSL(hue, 0.85, 0.28);
        bar.material.emissiveIntensity = 0.45 + rms * 0.95 + onset * 0.65;
      }

      this._particleMat.size = 0.012 + treble * 0.05;
      this._particleMat.opacity = 0.2 + rms * 0.45;
      this._particleMat.color.setHSL((0.57 + flux * 0.3) % 1, 0.9, 0.8);
      this._pulseLight.intensity = 0.8 + onset * 5.0 + bass * 2.1;
      this._pulseLight.position.x = Math.cos(t * 0.9) * 1.2;
      this._pulseLight.position.z = 2.0 + Math.sin(t * 1.15) * 0.8;
      this._ambient.intensity = 0.26 + rms * 0.8;
      this.camera.position.z += (7.0 - this.camera.position.z) * 0.06;
      } else if (this.preset === "anomaly") {
      this._group.rotation.y += 0.003 + mid * 0.01;
      this._group.rotation.x = Math.sin(t * 0.22) * 0.06 + bass * 0.12;
      if (this._anomalyUniforms) {
        this._anomalyUniforms.u_time.value = t;
        this._anomalyUniforms.u_audio.value = Math.min(1.0, rms * 0.75 + onset * 0.65);
        this._anomalyUniforms.u_distortion.value = 0.34 + band * 0.38;
      }
      if (this._anomalyGlowUniforms) {
        this._anomalyGlowUniforms.u_time.value = t;
        this._anomalyGlowUniforms.u_audio.value = Math.min(1.0, rms * 0.85 + onset * 0.45);
      }
      this._particleMat.size = 0.012 + treble * 0.038;
      this._particleMat.opacity = 0.22 + rms * 0.4;
      this._particleMat.color.setHSL((0.08 + phase * 0.09) % 1, 0.85, 0.8);
      this._pulseLight.intensity = 0.7 + onset * 4.5 + bass * 1.4;
      this._pulseLight.color.setHSL((0.06 + phase * 0.08) % 1, 0.95, 0.6);
      this._pulseLight.position.set(
        Math.sin(t * 0.9) * 0.45,
        Math.cos(t * 0.75) * 0.35,
        2.5 + Math.sin(t * 1.4) * 0.5
      );
      this._ambient.intensity = 0.2 + rms * 0.6;
      this.camera.position.z += ((this.cinematicMode ? 5.9 : 6.4) - this.camera.position.z) * 0.06;
      } else if (this.preset === "galaxy") {
      this._group.rotation.y += 0.001 + 0.01 * mid;
      this._group.rotation.z = Math.sin(t * 0.15) * 0.22;
      this._group.rotation.x = Math.cos(t * 0.17) * 0.12;

      var gs = 1.08 + rms * 0.35 + bass * 0.18;
      this._ring.scale.set(gs, gs, gs);
      this._ring.material.emissiveIntensity = 0.3 + rms * 1.0;
      this._ring.material.color.setHSL((0.68 + phase * 0.2) % 1, 0.55, 0.5);

      this._particleMat.size = 0.016 + treble * 0.04;
      this._particleMat.opacity = 0.4 + rms * 0.5;
      this._particleMat.color.setHSL((0.62 + phase * 0.25 + flux * 0.1) % 1, 0.85, 0.78);

      this._pulseLight.intensity = 0.9 + onset * 4.2 + bass * 1.2;
      this._pulseLight.position.z = 1.2 + Math.sin(t * 0.6) * 0.5;
      this._pulseLight.position.x = Math.cos(t * 0.5) * 1.0;
      this._ambient.intensity = 0.45 + rms * 0.55;
      this.camera.position.z += (7.5 - this.camera.position.z) * 0.05;
      } else if (this.preset === "liquid") {
      this._group.rotation.y += 0.006 + flux * 0.015;
      this._group.rotation.x = Math.sin(t * 0.75) * 0.2 + bass * 0.28;

      var ls = 0.86 + bass * 0.5 + onset * 0.35;
      this._ring.scale.set(1.15 * ls, 0.78 * ls, 1.15 * ls);
      this._ring.material.emissiveIntensity = 0.8 + onset * 1.8 + rms * 0.7;
      this._ring.material.color.setHSL((0.42 + phase * 0.5) % 1, 0.88, 0.56);

      this._particleMat.size = 0.02 + treble * 0.08 + onset * 0.04;
      this._particleMat.opacity = 0.28 + rms * 0.62;
      this._particleMat.color.setHSL((0.36 + flux * 0.45) % 1, 0.95, 0.72);

      this._pulseLight.intensity = 1.5 + onset * 9.0 + bass * 3.0;
      this._pulseLight.position.z = 2.8 + Math.sin(t * 2.6) * (0.8 + mid);
      this._pulseLight.position.y = Math.cos(t * 1.6) * 0.6;
      this._ambient.intensity = 0.22 + rms * 0.82;
      this.camera.position.z += (7.2 - this.camera.position.z) * 0.05;
      } else {
      this._group.rotation.y += 0.004 + 0.018 * mid;
      this._group.rotation.x = Math.sin(t * 0.35) * 0.12 + bass * 0.2;

      var s = 0.92 + bass * 0.42 + onset * 0.26;
      this._ring.scale.set(s, s, s);
      this._ring.material.emissiveIntensity = 0.55 + rms * 1.6 + onset * 1.2;
      this._ring.material.color.setHSL((0.55 + phase * 0.45) % 1, 0.8, 0.58);

      this._particleMat.size = 0.018 + treble * 0.06 + onset * 0.025;
      this._particleMat.opacity = 0.3 + rms * 0.55;
      this._particleMat.color.setHSL((0.52 + flux * 0.32) % 1, 0.9, 0.78);

      this._pulseLight.intensity = 1.0 + onset * 8.0 + bass * 2.2;
      this._pulseLight.position.z = 2.2 + Math.sin(t * 1.8) * (0.4 + mid * 0.9);
      this._ambient.intensity = 0.28 + rms * 0.95;
      this.camera.position.z += (7.5 - this.camera.position.z) * 0.05;
      }

      this.renderer.render(this.scene, this.camera);
      if (!this._checkRendererState("tick-post")) {
        console.error("[ThreeFx][Render] Renderer state invalid after render", {
          preset: this.preset
        });
      }
    } catch (e) {
      console.error("[ThreeFx][TickCrash]", {
        preset: this.preset,
        message: e && e.message ? e.message : String(e),
        stack: e && e.stack ? e.stack : null,
        enabled: this.enabled,
        running: this.running,
        hasGroup: !!this._group,
        hasRing: !!this._ring,
        hasParticleMat: !!this._particleMat,
        hasVoiceGrid: !!this._voiceGrid,
        voiceRows: this._voiceRows,
        voiceCols: this._voiceCols
      });
    }
  };

  window.ThreeFxLayer = ThreeFxLayer;
})();
