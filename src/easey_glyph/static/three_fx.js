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
    this._barGlows = [];
    this._barQuickTos = [];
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

    // Distinct geometry per preset
    this._tunnelGroup = null;
    this._tunnelRings = [];
    this._galaxyPoints = null;
    this._galaxyMat = null;
    this._liquidBlob = null;
    this._liquidUniforms = null;
    this._lorenzPoints = null;
    this._lorenzMat = null;
    this._terrain = null;
    this._terrainOrigPos = null;
    this._terrainMat = null;

    // Post-processing
    this._composer = null;
    this._bloomPass = null;
    this._afterimagePass = null;

    // Electric arc (l1ve)
    this._arcLines = [];
    this._arcLifes = [];

    // Beat flash DOM element
    this._beatFlashEl = document.getElementById("beat-flash");

    // Explosion particle pool
    this._explPool = 0;
    this._explPos = null;
    this._explVel = null;
    this._explLife = null;
    this._explGeo = null;
    this._explMat = null;
    this._explPoints = null;
    this._lastOnsetLevel = 0;
    this._onsetCooldown = 0;

    // CAVA-style gravity + smoothing for l1ve bars
    this._barPeaks = [];
    this._barFalls = [];
    this._barMems = [];
    this._peakMeshes = [];
    this._barShadows = [];

    // Wave mesh (l1ve4code-inspired: audio-reactive wireframe planes)
    this._waveMeshGroup = null;
    this._waveMeshUniforms = null;

    // Radial EQ bars (Astrofox BarSpectrumDisplay-inspired)
    this._radialBarsGroup = null;
    this._radialBars = [];
    this._radialShadows = [];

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

    this._buildTunnelScene();
    this._buildGalaxyScene();
    this._buildLiquidScene();
    this._buildLorenzAttractor();
    this._buildTerrainScene();
    this._buildWaveMeshScene();
    this._buildRadialBarsScene();
    this._buildAnomalyObjects();
    this._buildSpectrumBars();
    this._buildElectricArcSystem();
    this._buildExplosionSystem();
    this._buildVoiceGrid();
    this._setupPostProcessing();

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
    this._bars = [];
    this._barGlows = [];
    this._barQuickTos = [];
    var count = 56;
    var radius = 2.55;
    for (var i = 0; i < count; i++) {
      var a = (i / count) * Math.PI * 2.0;

      // Core bar
      var g = new THREE.BoxGeometry(0.09, 0.24, 0.09);
      var m = new THREE.MeshStandardMaterial({
        color: 0x69e2ff,
        emissive: 0x122449,
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.55,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide
      });
      var b = new THREE.Mesh(g, m);
      b.position.set(Math.cos(a) * radius, 0.0, Math.sin(a) * radius);
      b.lookAt(0, 0, 0);
      this._barsGroup.add(b);
      this._bars.push(b);

      // Glow halo — larger box, additive blending, fake bloom
      var glowG = new THREE.BoxGeometry(0.28, 0.28, 0.28);
      var glowM = new THREE.MeshBasicMaterial({
        color: 0x69e2ff,
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var glow = new THREE.Mesh(glowG, glowM);
      glow.position.copy(b.position);
      glow.lookAt(0, 0, 0);
      this._barsGroup.add(glow);
      this._barGlows.push(glow);

      // GSAP quickTo for smooth bar height — falls back to null if GSAP not loaded
      this._barQuickTos.push(
        window.gsap ? window.gsap.quickTo(b.scale, "y", { duration: 0.1, ease: "power2.out" }) : null
      );
    }

    // CAVA gravity arrays
    this._barPeaks = new Array(count).fill(0);
    this._barFalls = new Array(count).fill(0);
    this._barMems  = new Array(count).fill(0);

    // Peak indicator: thin bright cap that holds peak then falls (CAVA-style)
    this._peakMeshes = [];
    for (var pi = 0; pi < count; pi++) {
      var pa = (pi / count) * Math.PI * 2.0;
      var pkGeo = new THREE.BoxGeometry(0.13, 0.03, 0.13);
      var pkMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var pk = new THREE.Mesh(pkGeo, pkMat);
      pk.position.set(Math.cos(pa) * radius, 0.25, Math.sin(pa) * radius);
      pk.lookAt(0, pk.position.y, 0);
      this._barsGroup.add(pk);
      this._peakMeshes.push(pk);
    }

    // Shadow reflection bars — dimmer ghost below y=0 (Astrofox-inspired)
    this._barShadows = [];
    for (var si = 0; si < count; si++) {
      var sa = (si / count) * Math.PI * 2.0;
      var shGeo = new THREE.BoxGeometry(0.09, 0.24, 0.09);
      var shMat = new THREE.MeshBasicMaterial({
        color: 0x69e2ff,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var sh = new THREE.Mesh(shGeo, shMat);
      sh.position.set(Math.cos(sa) * radius, -0.6, Math.sin(sa) * radius);
      sh.lookAt(0, sh.position.y, 0);
      this._barsGroup.add(sh);
      this._barShadows.push(sh);
    }

    this._group.add(this._barsGroup);
  };

  // ---- Wave Mesh (l1ve4code 3d-music-visualizer) --------------------------------
  // 4 wireframe planes (floor/ceiling/walls) deformed by audio via vertex shader
  ThreeFxLayer.prototype._buildWaveMeshScene = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;

    var vertexShader = [
      "varying float vZ;",
      "uniform float u_time;",
      "uniform float u_bass;",
      "uniform float u_mid;",
      "uniform float u_treble;",
      "uniform float u_rms;",
      "uniform float u_amplitude;",
      "void main() {",
      "  float xn = position.x / 4.0;",
      "  float yn = position.y / 4.0;",
      "  float zd = sin(xn * 2.5 + u_time * 1.3 + u_bass  * 2.0) * u_bass   * u_amplitude",
      "           + sin(yn * 2.0 - u_time * 1.1 + u_mid   * 1.5) * u_mid    * u_amplitude * 0.85",
      "           + sin(xn * 5.5 + yn * 4.0 + u_time * 2.8) * u_treble * u_amplitude * 0.5",
      "           + cos(xn * 3.0 - yn * 3.5 + u_time * 1.9 + u_rms * 3.0) * u_rms * u_amplitude * 0.4;",
      "  vZ = zd;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, position.y, zd, 1.0);",
      "}"
    ].join("\n");

    var fragmentShader = [
      "varying float vZ;",
      "uniform float u_bass;",
      "uniform float u_treble;",
      "uniform float u_rms;",
      "void main() {",
      "  float intensity = abs(vZ) * 0.55 + u_rms * 0.3;",
      "  float r = clamp(u_bass * 0.85 + intensity * 0.35, 0.0, 1.0);",
      "  float g = clamp(intensity * 0.28, 0.0, 1.0);",
      "  float b = clamp(0.62 + u_treble * 0.38 - u_bass * 0.22 + intensity * 0.22, 0.0, 1.0);",
      "  float a = clamp(0.55 + intensity * 0.45, 0.0, 1.0);",
      "  gl_FragColor = vec4(r, g, b, a);",
      "}"
    ].join("\n");

    this._waveMeshUniforms = {
      u_time:      { value: 0.0 },
      u_bass:      { value: 0.0 },
      u_mid:       { value: 0.0 },
      u_treble:    { value: 0.0 },
      u_rms:       { value: 0.0 },
      u_amplitude: { value: 1.4 }
    };

    this._waveMeshGroup = new THREE.Group();
    this._waveMeshGroup.visible = false;

    // Floor, ceiling, left wall, right wall — each a 64×64 vertex plane
    // Walls use w=12 so after Y-rotation their depth matches the floor's 12-unit depth
    var configs = [
      { rx: -Math.PI / 2, pos: [0, -2.5,  0], w: 8,  h: 12 },
      { rx:  Math.PI / 2, pos: [0,  2.5,  0], w: 8,  h: 12 },
      { ry:  Math.PI / 2, pos: [-4.0, 0,  0], w: 12, h: 6  },
      { ry: -Math.PI / 2, pos: [ 4.0, 0,  0], w: 12, h: 6  }
    ];
    for (var wci = 0; wci < configs.length; wci++) {
      var wc = configs[wci];
      var wGeo = new THREE.PlaneGeometry(wc.w, wc.h, 64, 64);
      var wMat = new THREE.ShaderMaterial({
        vertexShader:   vertexShader,
        fragmentShader: fragmentShader,
        uniforms:       this._waveMeshUniforms,
        wireframe:      true,
        transparent:    true,
        side:           THREE.DoubleSide,
        depthWrite:     false
      });
      var wMesh = new THREE.Mesh(wGeo, wMat);
      if (wc.rx) wMesh.rotation.x = wc.rx;
      if (wc.ry) wMesh.rotation.y = wc.ry;
      wMesh.position.set(wc.pos[0], wc.pos[1], wc.pos[2]);
      this._waveMeshGroup.add(wMesh);
    }
    this.scene.add(this._waveMeshGroup);
  };

  // ---- Radial EQ bars (Astrofox BarSpectrumDisplay + shadow reflection) --------
  // 32 vertical bars in a straight row with color gradient + ghost reflections below
  ThreeFxLayer.prototype._buildRadialBarsScene = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;

    this._radialBarsGroup = new THREE.Group();
    this._radialBarsGroup.visible = false;
    this._radialBars = [];
    this._radialShadows = [];

    var count = 32;
    var totalW = 9.0;
    var c = new THREE.Color();

    for (var ri = 0; ri < count; ri++) {
      var xPos = (ri / (count - 1) - 0.5) * totalW;
      var kR = ri / (count - 1);
      // Bass=warm (red/orange), treble=cool (cyan) — like Astrofox gradient
      var hueR = 0.60 - kR * 0.42;
      c.setHSL(hueR, 0.9, 0.55);

      // Main bar — tall, metallic
      var bGeo = new THREE.BoxGeometry(0.22, 0.5, 0.22);
      var bMat = new THREE.MeshStandardMaterial({
        color: c.clone(),
        emissive: c.clone(),
        emissiveIntensity: 0.7,
        roughness: 0.14,
        metalness: 0.55,
        transparent: true,
        opacity: 0.96
      });
      var rBar = new THREE.Mesh(bGeo, bMat);
      rBar.position.set(xPos, 0.25, 0);
      this._radialBarsGroup.add(rBar);

      // Glow halo (Astrofox additive layer)
      var gGeo = new THREE.BoxGeometry(0.36, 0.5, 0.36);
      var gMat = new THREE.MeshBasicMaterial({
        color: c.clone(),
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var rGlow = new THREE.Mesh(gGeo, gMat);
      rGlow.position.set(xPos, 0.25, 0);
      this._radialBarsGroup.add(rGlow);

      // Shadow reflection below floor (Astrofox shadow bars)
      var sGeo = new THREE.BoxGeometry(0.22, 0.5, 0.22);
      var sMat = new THREE.MeshBasicMaterial({
        color: c.clone(),
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var rShadow = new THREE.Mesh(sGeo, sMat);
      rShadow.position.set(xPos, -0.25, 0);
      this._radialBarsGroup.add(rShadow);

      this._radialBars.push({ bar: rBar, glow: rGlow, hue: hueR, k: kR, smoothH: 0.1 });
      this._radialShadows.push(rShadow);
    }

    // Reflective floor plane (Astrofox-style)
    var flGeo = new THREE.PlaneGeometry(12, 6);
    var flMat = new THREE.MeshBasicMaterial({
      color: 0x04031a,
      transparent: true,
      opacity: 0.88
    });
    var flMesh = new THREE.Mesh(flGeo, flMat);
    flMesh.rotation.x = -Math.PI / 2;
    flMesh.position.y = -0.01;
    this._radialBarsGroup.add(flMesh);

    this.scene.add(this._radialBarsGroup);
  };

  ThreeFxLayer.prototype._setupPostProcessing = function () {
    var THREE = window.THREE;
    if (!THREE || !THREE.EffectComposer || !this.renderer) return;
    try {
      this._composer = new THREE.EffectComposer(this.renderer);
      var renderPass = new THREE.RenderPass(this.scene, this.camera);
      this._composer.addPass(renderPass);
      this._afterimagePass = new THREE.AfterimagePass(0.0); // off by default
      this._composer.addPass(this._afterimagePass);
      this._bloomPass = new THREE.UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.4, 0.55, 0.18
      );
      this._composer.addPass(this._bloomPass);
    } catch (e) {
      console.warn("[ThreeFx] Post-processing setup failed:", e.message);
      this._composer = null;
    }
  };

  ThreeFxLayer.prototype._buildLorenzAttractor = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;
    var N = 9000;
    var pos = new Float32Array(N * 3);
    var col = new Float32Array(N * 3);
    var x = 0.1, y = 0, z = 0;
    var sigma = 10, rho = 28, beta = 8 / 3, dt = 0.005;
    var c = new THREE.Color();
    var scale = 0.16;
    for (var i = 0; i < N; i++) {
      var dx = sigma * (y - x);
      var dy = x * (rho - z) - y;
      var dz = x * y - beta * z;
      x += dx * dt; y += dy * dt; z += dz * dt;
      pos[i * 3]     = x * scale;
      pos[i * 3 + 1] = (y - 24) * scale;
      pos[i * 3 + 2] = (z - 25) * scale - 1.5;
      c.setHSL((0.58 + (z / 50) * 0.38) % 1, 0.9, 0.35 + (z / 50) * 0.4);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this._lorenzMat = new THREE.PointsMaterial({
      size: 0.038,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true
    });
    this._lorenzPoints = new THREE.Points(geo, this._lorenzMat);
    this._lorenzPoints.visible = false;
    this.scene.add(this._lorenzPoints);
  };

  ThreeFxLayer.prototype._buildTerrainScene = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;
    var geo = new THREE.PlaneGeometry(16, 16, 80, 80);
    geo.rotateX(-Math.PI / 2);
    this._terrainOrigPos = new Float32Array(geo.attributes.position.array);
    this._terrainMat = new THREE.MeshStandardMaterial({
      color: 0x00ffaa,
      emissive: 0x001a0d,
      emissiveIntensity: 0.6,
      wireframe: true,
      transparent: true,
      opacity: 0.88
    });
    this._terrain = new THREE.Mesh(geo, this._terrainMat);
    this._terrain.position.y = -2.2;
    this._terrain.visible = false;
    this.scene.add(this._terrain);
  };

  ThreeFxLayer.prototype._buildElectricArcSystem = function () {
    var THREE = window.THREE;
    if (!THREE || !this._barsGroup) return;
    var SEG = 18;
    for (var a = 0; a < 4; a++) {
      var pts = new Float32Array(SEG * 3);
      var geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
      var mat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var line = new THREE.Line(geo, mat);
      this._barsGroup.add(line);
      this._arcLines.push({ line: line, pts: pts, geo: geo });
      this._arcLifes.push(0);
    }
  };

  ThreeFxLayer.prototype._triggerArc = function (onset, phase) {
    if (!this._bars.length || !this._arcLines.length) return;
    var THREE = window.THREE;
    var SEG = 18;
    for (var a = 0; a < this._arcLines.length; a++) {
      if (this._arcLifes[a] > 0.05) continue; // busy
      var arc = this._arcLines[a];
      var b1 = this._bars[Math.floor(Math.random() * this._bars.length)];
      var b2 = this._bars[Math.floor(Math.random() * this._bars.length)];
      var p1 = { x: b1.position.x, y: b1.position.y + b1.scale.y * 0.1, z: b1.position.z };
      var p2 = { x: b2.position.x, y: b2.position.y + b2.scale.y * 0.1, z: b2.position.z };
      // Midpoint displacement for jagged lightning
      var pts = arc.pts;
      for (var s = 0; s < SEG; s++) {
        var t = s / (SEG - 1);
        var jitter = (1 - Math.abs(t * 2 - 1)) * (0.4 + onset * 0.6);
        pts[s * 3]     = p1.x + (p2.x - p1.x) * t + (Math.random() - 0.5) * jitter;
        pts[s * 3 + 1] = p1.y + (p2.y - p1.y) * t + (Math.random() - 0.5) * jitter;
        pts[s * 3 + 2] = p1.z + (p2.z - p1.z) * t + (Math.random() - 0.5) * jitter;
      }
      arc.geo.attributes.position.needsUpdate = true;
      arc.line.material.color.setHSL((0.54 + phase * 0.18) % 1, 1.0, 0.85);
      arc.line.material.opacity = 0.9 + onset * 0.1;
      this._arcLifes[a] = 0.22;
      break;
    }
  };

  ThreeFxLayer.prototype._buildTunnelScene = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;
    this._tunnelGroup = new THREE.Group();
    this._tunnelGroup.visible = false;
    this._tunnelRings = [];
    var count = 28;
    for (var i = 0; i < count; i++) {
      var radius = 1.5 + Math.random() * 0.7;
      var geo = new THREE.TorusGeometry(radius, 0.025 + Math.random() * 0.025, 8, 80);
      var hue = (i / count * 0.45 + 0.48) % 1;
      var mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setHSL(hue, 1.0, 0.6),
        transparent: true,
        opacity: 0.55 + Math.random() * 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = Math.random() * Math.PI;
      ring.position.z = -(i / count) * 55;
      this._tunnelGroup.add(ring);
      this._tunnelRings.push({ mesh: ring, baseHue: hue, baseRadius: radius, baseOp: mat.opacity });
    }
    this.scene.add(this._tunnelGroup);
  };

  ThreeFxLayer.prototype._buildGalaxyScene = function () {
    var THREE = window.THREE;
    if (!THREE || !this.scene) return;
    var count = 4500;
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    var c = new THREE.Color();
    for (var i = 0; i < count; i++) {
      var r, angle, spread;
      if (i < count * 0.82) {
        var arm = (i % 2 === 0) ? 0 : Math.PI;
        var tp = Math.pow(Math.random(), 0.5);
        angle = tp * Math.PI * 5.5 + arm;
        r = 0.2 + tp * 4.2;
        spread = (1.0 - tp) * 0.5 + 0.04;
      } else {
        r = Math.random() * 2.8;
        angle = Math.random() * Math.PI * 2;
        spread = r * 0.55;
      }
      pos[i * 3]     = Math.cos(angle) * r + (Math.random() - 0.5) * spread;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 0.18;
      pos[i * 3 + 2] = Math.sin(angle) * r + (Math.random() - 0.5) * spread;
      var normR = Math.min(r / 4.4, 1.0);
      c.setHSL(0.62 - normR * 0.12, 0.85 - normR * 0.3, 0.28 + normR * 0.55);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this._galaxyMat = new THREE.PointsMaterial({
      size: 0.028,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexColors: true
    });
    this._galaxyPoints = new THREE.Points(geo, this._galaxyMat);
    this._galaxyPoints.rotation.x = Math.PI / 7;
    this._galaxyPoints.visible = false;
    this.scene.add(this._galaxyPoints);
  };

  ThreeFxLayer.prototype._buildLiquidScene = function () {
    var THREE = window.THREE;
    if (!THREE || !this._group) return;
    var geo = new THREE.IcosahedronGeometry(1.9, 5);
    this._liquidUniforms = {
      u_time:  { value: 0 },
      u_bass:  { value: 0 },
      u_rms:   { value: 0 },
      u_onset: { value: 0 },
      u_phase: { value: 0 },
      u_colorA: { value: new THREE.Color(0x00ccff) },
      u_colorB: { value: new THREE.Color(0xff00aa) },
      u_colorC: { value: new THREE.Color(0xaaff22) }
    };
    var mat = new THREE.ShaderMaterial({
      uniforms: this._liquidUniforms,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      vertexShader: [
        "uniform float u_time;",
        "uniform float u_bass;",
        "uniform float u_onset;",
        "varying vec3 vN;",
        "varying float vD;",
        "float h(vec3 p){",
        "  p=fract(p*0.3183099+vec3(0.1,0.2,0.3));p*=17.0;",
        "  return fract(p.x*p.y*p.z*(p.x+p.y+p.z));",
        "}",
        "float noise(vec3 p){",
        "  vec3 i=floor(p);vec3 f=fract(p);f=f*f*(3.0-2.0*f);",
        "  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),",
        "             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z)*2.0-1.0;",
        "}",
        "void main(){",
        "  vN=normalize(normalMatrix*normal);",
        "  float n=noise(normal*2.4+vec3(u_time*0.38))*0.6+noise(normal*5.2-vec3(u_time*0.22))*0.3;",
        "  float d=n*(0.28+u_bass*0.65+u_onset*0.38);",
        "  vD=d;",
        "  gl_Position=projectionMatrix*modelViewMatrix*vec4(position+normal*d,1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform float u_time;",
        "uniform float u_rms;",
        "uniform float u_phase;",
        "uniform vec3 u_colorA;",
        "uniform vec3 u_colorB;",
        "uniform vec3 u_colorC;",
        "varying vec3 vN;",
        "varying float vD;",
        "void main(){",
        "  vec3 N=normalize(vN);",
        "  float ang=abs(N.y)*0.5+abs(N.x)*0.35+vD*0.6;",
        "  float t1=sin(ang*6.2831+u_time*0.5+u_phase*3.14)*0.5+0.5;",
        "  float t2=sin(ang*12.566-u_time*0.3)*0.5+0.5;",
        "  vec3 col=mix(u_colorA,u_colorB,t1);",
        "  col=mix(col,u_colorC,t2*0.45);",
        "  float rim=pow(1.0-max(0.0,N.z),3.0);",
        "  col+=vec3(1.0)*rim*0.55;",
        "  col*=0.65+u_rms*0.55;",
        "  gl_FragColor=vec4(col,0.78+vD*0.18);",
        "}"
      ].join("\n")
    });
    this._liquidBlob = new THREE.Mesh(geo, mat);
    this._liquidBlob.visible = false;
    this._group.add(this._liquidBlob);
  };

  ThreeFxLayer.prototype._buildExplosionSystem = function () {
    var THREE = window.THREE;
    if (!THREE || !this._barsGroup) return;
    var POOL = 300;
    this._explPool = POOL;
    this._explPos = new Float32Array(POOL * 3);
    this._explVel = new Float32Array(POOL * 3);
    this._explLife = new Float32Array(POOL);
    // Park all particles far away initially
    for (var i = 0; i < POOL; i++) {
      this._explPos[i * 3] = 0;
      this._explPos[i * 3 + 1] = -999;
      this._explPos[i * 3 + 2] = 0;
      this._explLife[i] = 0;
    }
    this._explGeo = new THREE.BufferGeometry();
    this._explGeo.setAttribute("position", new THREE.BufferAttribute(this._explPos, 3));
    this._explMat = new THREE.PointsMaterial({
      size: 0.09,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: 0xffffff
    });
    this._explPoints = new THREE.Points(this._explGeo, this._explMat);
    this._barsGroup.add(this._explPoints);
  };

  ThreeFxLayer.prototype._triggerExplosion = function (onset, phase) {
    if (!this._explLife || !this._bars.length) return;
    var count = Math.floor(12 + onset * 40);
    var activated = 0;
    for (var p = 0; p < this._explPool && activated < count; p++) {
      if (this._explLife[p] > 0.05) continue;
      var bar = this._bars[Math.floor(Math.random() * this._bars.length)];
      var topY = bar.position.y + bar.scale.y * 0.12 * 0.5;
      this._explPos[p * 3]     = bar.position.x + (Math.random() - 0.5) * 0.3;
      this._explPos[p * 3 + 1] = topY + Math.random() * 0.2;
      this._explPos[p * 3 + 2] = bar.position.z + (Math.random() - 0.5) * 0.3;
      var speed = 0.04 + Math.random() * 0.06;
      var angle = Math.random() * Math.PI * 2;
      this._explVel[p * 3]     = Math.cos(angle) * speed;
      this._explVel[p * 3 + 1] = Math.random() * 0.06 + 0.02;
      this._explVel[p * 3 + 2] = Math.sin(angle) * speed;
      this._explLife[p] = 0.7 + Math.random() * 0.5;
      activated++;
    }
    this._explGeo.attributes.position.needsUpdate = true;
  };

  ThreeFxLayer.prototype._stepExplosions = function (dt) {
    if (!this._explLife) return;
    var anyAlive = false;
    for (var p = 0; p < this._explPool; p++) {
      if (this._explLife[p] <= 0) {
        this._explPos[p * 3 + 1] = -999; // hide dead particle
        continue;
      }
      this._explLife[p] -= dt * 1.4;
      this._explPos[p * 3]     += this._explVel[p * 3];
      this._explPos[p * 3 + 1] += this._explVel[p * 3 + 1];
      this._explPos[p * 3 + 2] += this._explVel[p * 3 + 2];
      this._explVel[p * 3 + 1] -= dt * 0.04; // gravity
      anyAlive = true;
    }
    this._explGeo.attributes.position.needsUpdate = true;
    if (this._explMat) {
      this._explMat.opacity = anyAlive ? 0.88 : 0.0;
    }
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
    if (this._composer) this._composer.setSize(w, h);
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
    var valid = { tunnel:1, galaxy:1, liquid:1, anomaly:1, l1ve:1, threeaudio:1, lorenz:1, terrain:1, wavemesh:1, radial:1 };
    if (!valid[n]) n = "tunnel";
    this.preset = n;
    var ringPresets = { l1ve: true, threeaudio: true };
    if (this._ring) this._ring.visible = !!ringPresets[n];
    if (this._anomaly) this._anomaly.visible = n === "anomaly";
    if (this._anomalyGlow) this._anomalyGlow.visible = n === "anomaly";
    if (this._barsGroup) this._barsGroup.visible = n === "l1ve";
    if (this._voiceGrid) this._voiceGrid.visible = n === "threeaudio";
    if (this._tunnelGroup) this._tunnelGroup.visible = n === "tunnel";
    if (this._galaxyPoints) this._galaxyPoints.visible = n === "galaxy";
    if (this._liquidBlob) this._liquidBlob.visible = n === "liquid";
    if (this._lorenzPoints) this._lorenzPoints.visible = n === "lorenz";
    if (this._terrain) this._terrain.visible = n === "terrain";
    if (this._waveMeshGroup) this._waveMeshGroup.visible = n === "wavemesh";
    if (this._radialBarsGroup) this._radialBarsGroup.visible = n === "radial";
    // Afterimage: heavy smear for tunnel/lorenz/wavemesh
    if (this._afterimagePass) {
      this._afterimagePass.uniforms["damp"].value =
        (n === "tunnel" || n === "lorenz" || n === "wavemesh") ? 0.88 : 0.0;
    }
    // Bloom strength per preset
    if (this._bloomPass) {
      this._bloomPass.strength = (n === "anomaly")  ? 2.2 :
                                 (n === "lorenz")   ? 1.8 :
                                 (n === "l1ve")     ? 1.6 :
                                 (n === "wavemesh") ? 1.8 :
                                 (n === "radial")   ? 1.5 : 1.2;
    }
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
        // Keep group stationary so the voiceprint depth effect reads correctly
        this._group.rotation.y *= 0.92;
        this._group.rotation.x *= 0.92;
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
            // Older rows go further away (more negative z) — correct voiceprint depth
            cur.position.z = -1.8 - rr * 0.14;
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
          head.position.z = -1.8;
        }
        var rScale = 0.7 + rms * 0.2;
        this._ring.scale.set(rScale, rScale, rScale);
        this._ring.material.emissiveIntensity = 0.3 + rms * 0.6;
        this._ring.material.color.setHSL((0.56 + phase * 0.18) % 1, 0.75, 0.5);
        this._particleMat.size = 0.01 + treble * 0.035;
        this._particleMat.opacity = 0.12 + rms * 0.3;
        this._pulseLight.intensity = 0.5 + onset * 3.0 + bass * 1.2;
        this._ambient.intensity = 0.2 + rms * 0.55;
        this.camera.position.z += (5.5 - this.camera.position.z) * 0.07;
        this.camera.position.y += (0.5 - this.camera.position.y) * 0.07;
        this.camera.position.x += (0.0 - this.camera.position.x) * 0.07;
        this.camera.lookAt(0, 0, -2.5);
      } else if (this.preset === "l1ve") {
      this._group.rotation.y += 0.0015 + flux * 0.004;
      this._group.rotation.x = Math.sin(t * 0.35) * 0.04;
      var core = 0.9 + rms * 0.32 + bass * 0.2;
      this._ring.scale.set(core, core, core);
      this._ring.material.emissiveIntensity = 0.45 + rms * 1.2 + treble * 0.6;
      this._ring.material.color.setHSL((0.58 + phase * 0.34) % 1, 0.85, 0.56);

      // --- CAVA-style preprocessing: Monstercat smoothing + EMA + gravity falloff ---
      var NB = this._bars.length;
      var rawE = new Array(NB);
      for (var bi0 = 0; bi0 < NB; bi0++) {
        var k0 = bi0 / Math.max(1, NB - 1);
        var w0 = 0.5 + 0.5 * Math.sin(t * (2.5 + flux * 2.0) + k0 * 12.0 + phase * 6.28318);
        rawE[bi0] = 0.25 + w0 * 0.35 + ((bass*(1.0-k0)*0.7)+(mid*(1.0-Math.abs(k0-0.5)*2.0)*0.9)+(treble*k0*0.8))*1.25 + onset * 0.25;
      }
      // Monstercat: spread each bar's energy exponentially to neighbors
      var mcat = 1.7;
      for (var ni = 0; ni < NB; ni++) {
        for (var mi2 = ni - 1; mi2 >= 0; mi2--) {
          rawE[mi2] = Math.max(rawE[ni] / Math.pow(mcat, ni - mi2), rawE[mi2]);
        }
        for (var mi3 = ni + 1; mi3 < NB; mi3++) {
          rawE[mi3] = Math.max(rawE[ni] / Math.pow(mcat, mi3 - ni), rawE[mi3]);
        }
      }
      // EMA smoothing (Astrofox smoothingTimeConstant)
      var alpha = 0.32;
      for (var ni2 = 0; ni2 < NB; ni2++) {
        this._barMems[ni2] = alpha * rawE[ni2] + (1.0 - alpha) * (this._barMems[ni2] || 0);
        rawE[ni2] = this._barMems[ni2];
      }
      // CAVA gravity: peak hold + quadratic fall (fall[n] += 0.028 per frame)
      for (var ni3 = 0; ni3 < NB; ni3++) {
        if (rawE[ni3] >= (this._barPeaks[ni3] || 0)) {
          this._barPeaks[ni3] = rawE[ni3];
          this._barFalls[ni3] = 0;
        } else {
          this._barFalls[ni3] = (this._barFalls[ni3] || 0) + 0.028;
          var grav = this._barFalls[ni3] * this._barFalls[ni3] * 2.0;
          rawE[ni3] = (this._barPeaks[ni3] || 0) * Math.max(0, 1.0 - grav);
          if (rawE[ni3] < 0.02) { this._barPeaks[ni3] = 0; this._barFalls[ni3] = 0; }
        }
      }

      for (var bi = 0; bi < this._bars.length; bi++) {
        var bar = this._bars[bi];
        var k = bi / Math.max(1, this._bars.length - 1);
        var h = rawE[bi];

        // Smooth height via GSAP quickTo, fallback to lerp
        if (this._barQuickTos[bi]) {
          this._barQuickTos[bi](h);
        } else {
          bar.scale.y += (h - bar.scale.y) * 0.22;
        }
        bar.position.y = -0.45 + bar.scale.y * 0.58;

        var hue = (0.54 + k * 0.28 + phase * 0.18) % 1;
        bar.material.color.setHSL(hue, 0.92, 0.62);
        bar.material.emissive.setHSL(hue, 0.85, 0.28);
        var emInt = 0.55 + rms * 1.2 + onset * 0.9;
        bar.material.emissiveIntensity = emInt;

        // Update glow halo — scale with bar, brighten on onset
        if (this._barGlows[bi]) {
          var glow = this._barGlows[bi];
          glow.scale.y = bar.scale.y;
          glow.position.y = bar.position.y;
          glow.material.color.setHSL(hue, 1.0, 0.7);
          glow.material.opacity = Math.min(0.38, 0.06 + rms * 0.18 + onset * 0.22 + (bar.scale.y - 0.25) * 0.06);
        }

        // CAVA peak indicator — bright cap that holds and falls
        if (this._peakMeshes[bi]) {
          var pk = this._peakMeshes[bi];
          pk.position.y = -0.45 + (this._barPeaks[bi] || 0) * 0.58 + 0.08;
          pk.material.opacity = Math.min(0.95, (this._barPeaks[bi] || 0) * 1.1);
          pk.material.color.setHSL(hue, 1.0, 0.96);
        }

        // Astrofox shadow reflection — ghost bar fading below floor
        if (this._barShadows[bi]) {
          var shb = this._barShadows[bi];
          shb.scale.y = bar.scale.y * 0.42;
          shb.position.y = -0.55 - shb.scale.y * 0.07;
          shb.material.color.setHSL(hue, 0.8, 0.5);
          shb.material.opacity = Math.min(0.20, 0.03 + bar.scale.y * 0.04);
        }
      }

      // Beat explosion: fire on onset spike, gated by cooldown
      this._onsetCooldown = (this._onsetCooldown || 0) - 0.016;
      var onsetSpike = onset > 0.45 && onset > this._lastOnsetLevel + 0.08 && this._onsetCooldown <= 0;
      if (onsetSpike) {
        this._triggerExplosion(onset, phase);
        this._triggerArc(onset, phase);
        this._onsetCooldown = 0.35;
        // GSAP camera punch toward scene then back
        if (window.gsap) {
          window.gsap.to(this.camera.position, {
            z: 4.8,
            duration: 0.12,
            ease: "power2.out",
            yoyo: true,
            repeat: 1
          });
        }
        // Flash the explosion particles color to match current hue
        if (this._explMat) {
          var flashHue = (0.54 + phase * 0.18) % 1;
          this._explMat.color.setHSL(flashHue, 1.0, 0.85);
          this._explMat.size = 0.12 + onset * 0.08;
        }
      }
      this._lastOnsetLevel = onset;
      this._stepExplosions(0.016);

      this._particleMat.size = 0.012 + treble * 0.05;
      this._particleMat.opacity = 0.2 + rms * 0.45;
      this._particleMat.color.setHSL((0.57 + flux * 0.3) % 1, 0.9, 0.8);
      this._pulseLight.intensity = 0.8 + onset * 5.0 + bass * 2.1;
      this._pulseLight.position.x = Math.cos(t * 0.9) * 1.2;
      this._pulseLight.position.z = 2.0 + Math.sin(t * 1.15) * 0.8;
      this._ambient.intensity = 0.26 + rms * 0.8;
      if (!window.gsap || !onsetSpike) {
        this.camera.position.z += (7.0 - this.camera.position.z) * 0.06;
      }
      this.camera.position.y += (0.0 - this.camera.position.y) * 0.06;
      this.camera.position.x += (0.0 - this.camera.position.x) * 0.06;
      this.camera.lookAt(0, 0, 0);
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
      this.camera.position.z += ((this.cinematicMode ? 4.8 : 5.5) - this.camera.position.z) * 0.06;
      this.camera.position.y += (0.0 - this.camera.position.y) * 0.06;
      this.camera.position.x += (0.0 - this.camera.position.x) * 0.06;
      this.camera.lookAt(0, 0, 0);
      } else if (this.preset === "galaxy") {
      // Spiral galaxy — flat star field, slow rotation, beat-reactive brightness
      this._group.rotation.set(0, 0, 0);
      if (this._galaxyPoints) {
        this._galaxyPoints.rotation.y += 0.0006 + mid * 0.002;
        this._galaxyMat.size = 0.022 + treble * 0.028 + onset * 0.018;
        this._galaxyMat.opacity = 0.55 + rms * 0.4 + onset * 0.2;
      }
      this._particleMat.size = 0.008 + treble * 0.02;
      this._particleMat.opacity = 0.08 + rms * 0.18;
      this._particleMat.color.setHSL((0.62 + phase * 0.1) % 1, 0.9, 0.8);
      this._pulseLight.intensity = 0.4 + onset * 3.0 + bass * 0.8;
      this._pulseLight.position.set(Math.cos(t * 0.4) * 3.0, 1.0, Math.sin(t * 0.4) * 3.0);
      this._ambient.intensity = 0.12 + rms * 0.28;
      this.camera.position.x += (0   - this.camera.position.x) * 0.04;
      this.camera.position.z += (9.0 - this.camera.position.z) * 0.04;
      this.camera.position.y += (4.0 - this.camera.position.y) * 0.04;
      this.camera.lookAt(0, 0, 0);
      } else if (this.preset === "liquid") {
      // Iridescent morphing blob — audio drives surface displacement
      this._group.rotation.y += 0.007 + mid * 0.01;
      this._group.rotation.x = Math.sin(t * 0.42) * 0.14;
      if (this._liquidUniforms) {
        this._liquidUniforms.u_time.value  = t;
        this._liquidUniforms.u_bass.value  = bass;
        this._liquidUniforms.u_rms.value   = rms;
        this._liquidUniforms.u_onset.value = onset;
        this._liquidUniforms.u_phase.value = phase;
        this._liquidUniforms.u_colorA.value.setHSL((0.55 + phase * 0.14) % 1, 0.9, 0.6);
        this._liquidUniforms.u_colorB.value.setHSL((0.88 + phase * 0.1)  % 1, 0.85, 0.62);
        this._liquidUniforms.u_colorC.value.setHSL((0.3  + phase * 0.2)  % 1, 0.9, 0.6);
      }
      if (this._liquidBlob) {
        var bs = 0.88 + bass * 0.28 + onset * 0.22;
        this._liquidBlob.scale.set(bs, bs, bs);
      }
      this._particleMat.size = 0.01 + treble * 0.03;
      this._particleMat.opacity = 0.1 + rms * 0.22;
      this._particleMat.color.setHSL((0.55 + flux * 0.25) % 1, 0.95, 0.72);
      this._pulseLight.intensity = 1.2 + onset * 6.0 + bass * 2.5;
      this._pulseLight.position.set(Math.sin(t * 1.2) * 2.2, Math.cos(t * 0.8) * 1.5, 3.2 + Math.sin(t * 1.6) * 0.5);
      this._pulseLight.color.setHSL((0.6 + phase * 0.15) % 1, 1.0, 0.6);
      this._ambient.intensity = 0.28 + rms * 0.65;
      this.camera.position.z += (5.5 - this.camera.position.z) * 0.05;
      this.camera.position.y += (0.0 - this.camera.position.y) * 0.05;
      this.camera.position.x += (0.0 - this.camera.position.x) * 0.05;
      this.camera.lookAt(0, 0, 0);
      } else if (this.preset === "tunnel") {
      // Tunnel — neon torus rings flying toward the camera
      this._group.rotation.y += (0 - this._group.rotation.y) * 0.05;
      this._group.rotation.x += (0 - this._group.rotation.x) * 0.05;
      if (this._tunnelRings && this._tunnelRings.length) {
        var tSpeed = 0.28 + bass * 1.8 + flux * 0.9;
        for (var ti = 0; ti < this._tunnelRings.length; ti++) {
          var tr = this._tunnelRings[ti];
          tr.mesh.position.z += tSpeed * 0.1;
          if (tr.mesh.position.z > 3) tr.mesh.position.z -= 55;
          var dist = Math.abs(tr.mesh.position.z - 2);
          var fade = Math.min(1.0, dist / 5.0);
          tr.mesh.material.opacity = tr.baseOp * fade * (0.5 + rms * 0.6);
          var tHue = (tr.baseHue + phase * 0.35 + t * 0.018) % 1;
          tr.mesh.material.color.setHSL(tHue, 1.0, 0.45 + treble * 0.3);
          var tScl = 1.0 + bass * 0.12 + onset * 0.1;
          tr.mesh.scale.set(tScl, tScl, 1);
          tr.mesh.rotation.z += (0.002 + flux * 0.004) * (ti % 2 === 0 ? 1 : -1);
        }
      }
      this._particleMat.size = 0.01 + treble * 0.028;
      this._particleMat.opacity = 0.1 + rms * 0.2;
      this._particleMat.color.setHSL((0.53 + flux * 0.2) % 1, 0.9, 0.8);
      this._pulseLight.intensity = 0.5 + onset * 4.5 + bass * 1.6;
      this._pulseLight.position.set(Math.cos(t * 0.9) * 0.8, Math.sin(t * 0.7) * 0.6, 1.5);
      this._ambient.intensity = 0.14 + rms * 0.45;
      this.camera.position.z += (2.0 - this.camera.position.z) * 0.05;
      this.camera.position.y += (0.3 - this.camera.position.y) * 0.05;
      } else if (this.preset === "lorenz") {
      // Lorenz strange attractor — audio warps rotation and brightness
      this._group.rotation.set(0, 0, 0);
      if (this._lorenzPoints) {
        this._lorenzPoints.rotation.y += 0.003 + mid * 0.008 + flux * 0.005;
        this._lorenzPoints.rotation.x = Math.sin(t * 0.22) * 0.15 + bass * 0.12;
        this._lorenzMat.size = 0.03 + treble * 0.04 + onset * 0.025;
        this._lorenzMat.opacity = 0.65 + rms * 0.3;
        // Shift hue of all points by updating the material color (vertex colors handle the gradient)
        this._lorenzMat.color.setHSL((0.58 + phase * 0.22) % 1, 1.0, 0.5 + rms * 0.3);
      }
      this._particleMat.size = 0.009 + treble * 0.018;
      this._particleMat.opacity = 0.08 + rms * 0.15;
      this._pulseLight.intensity = 0.6 + onset * 4.0 + bass * 1.8;
      this._pulseLight.color.setHSL((0.58 + phase * 0.2) % 1, 1.0, 0.6);
      this._ambient.intensity = 0.1 + rms * 0.35;
      this.camera.position.z += (6.5 - this.camera.position.z) * 0.04;
      this.camera.position.y += (7.0 - this.camera.position.y) * 0.04;
      this.camera.lookAt(0, 0, 0);
      } else if (this.preset === "terrain") {
      // Audio-reactive wireframe terrain
      this._group.rotation.set(0, 0, 0);
      if (this._terrain && this._terrainOrigPos) {
        var posAttr = this._terrain.geometry.attributes.position;
        var orig = this._terrainOrigPos;
        var count = posAttr.count;
        for (var ti2 = 0; ti2 < count; ti2++) {
          var ox = orig[ti2 * 3];
          var oz = orig[ti2 * 3 + 2];
          var wave =
            Math.sin(ox * 1.1 + t * (1.4 + flux * 1.8)) * bass * 1.5 +
            Math.sin(oz * 0.85 + t * (1.7 + rms * 1.4)) * mid * 1.0 +
            Math.sin((ox + oz) * 0.65 + t * 2.1) * treble * 0.55 +
            Math.sin(ox * 2.2 - oz * 1.8 + t * 3.0 + onset * 2.0) * onset * 0.8;
          posAttr.setY(ti2, wave);
        }
        posAttr.needsUpdate = true;
        this._terrain.geometry.computeVertexNormals();
        var tHue = (0.38 + phase * 0.2 + bass * 0.1) % 1;
        this._terrainMat.color.setHSL(tHue, 0.9, 0.5 + rms * 0.25);
        this._terrainMat.emissiveIntensity = 0.4 + rms * 0.8;
      }
      this._particleMat.size = 0.008 + treble * 0.02;
      this._particleMat.opacity = 0.08 + rms * 0.15;
      this._pulseLight.intensity = 0.5 + onset * 3.5 + bass * 1.5;
      this._pulseLight.position.set(Math.cos(t * 0.6) * 4, 3, Math.sin(t * 0.5) * 4);
      this._ambient.intensity = 0.18 + rms * 0.5;
      this.camera.position.z += (0.5 - this.camera.position.z) * 0.04;
      this.camera.position.y += (9.0 - this.camera.position.y) * 0.04;
      this.camera.position.x += (0 - this.camera.position.x) * 0.04;
      this.camera.lookAt(0, 0, 0);
      } else if (this.preset === "wavemesh") {
      // l1ve4code-style: 4 wireframe planes deformed by audio vertex shader
      this._group.rotation.y += 0.0003;
      if (this._waveMeshUniforms) {
        this._waveMeshUniforms.u_time.value      = t;
        this._waveMeshUniforms.u_bass.value      = bass;
        this._waveMeshUniforms.u_mid.value       = mid;
        this._waveMeshUniforms.u_treble.value    = treble;
        this._waveMeshUniforms.u_rms.value       = rms;
        this._waveMeshUniforms.u_amplitude.value = 1.2 + bass * 1.6 + onset * 0.9;
      }
      this._particleMat.size    = 0.010 + treble * 0.024;
      this._particleMat.opacity = 0.10  + rms   * 0.20;
      this._particleMat.color.setHSL((0.62 + phase * 0.15) % 1, 0.9, 0.8);
      this._pulseLight.intensity = 0.5 + onset * 3.5 + bass * 1.2;
      this._pulseLight.color.setHSL((0.62 + phase * 0.15) % 1, 0.9, 0.6);
      this._pulseLight.position.set(Math.cos(t * 0.7) * 2.0, 0.5, Math.sin(t * 0.5) * 2.0);
      this._ambient.intensity = 0.15 + rms * 0.40;
      // Camera inside the corridor looking down the tunnel
      this.camera.position.z += (2.5 - this.camera.position.z) * 0.04;
      this.camera.position.y += (-0.3 - this.camera.position.y) * 0.04;
      this.camera.position.x += (0.0 - this.camera.position.x) * 0.04;
      this.camera.lookAt(0, -0.3, -4.0);
      } else if (this.preset === "radial") {
      // Astrofox-style: straight EQ row with gradient + shadow reflections
      this._group.rotation.set(0, 0, 0);
      if (this._radialBarsGroup) this._radialBarsGroup.rotation.y = 0;
      var NR = this._radialBars.length;
      for (var ri = 0; ri < NR; ri++) {
        var rd = this._radialBars[ri];
        var kR = rd.k;
        var eR = bass*(1.0-kR)*0.9 + mid*(1.0-Math.abs(kR-0.5)*2.0)*1.1 + treble*kR*0.9 + onset*0.28;
        var hR = Math.max(0.06, eR * 2.5 + 0.06);
        rd.smoothH = rd.smoothH + (hR - rd.smoothH) * 0.22;
        hR = rd.smoothH;

        rd.bar.scale.y  = hR;
        rd.bar.position.y = hR * 0.25;
        rd.glow.scale.y = hR;
        rd.glow.position.y = hR * 0.25;

        var hueR = (rd.hue + phase * 0.12) % 1;
        rd.bar.material.color.setHSL(hueR, 0.92, 0.55 + rms * 0.18);
        rd.bar.material.emissive.setHSL(hueR, 0.85, 0.28);
        rd.bar.material.emissiveIntensity = 0.55 + rms * 1.2 + onset * 0.8;
        rd.glow.material.color.setHSL(hueR, 1.0, 0.7);
        rd.glow.material.opacity = 0.05 + rms * 0.10 + hR * 0.03;

        // Astrofox shadow bar — faint reflection below floor
        var shR = this._radialShadows[ri];
        if (shR) {
          shR.scale.y  = hR * 0.45;
          shR.position.y = -(hR * 0.45 * 0.25);
          shR.material.color.setHSL(hueR, 0.9, 0.4);
          shR.material.opacity = Math.min(0.20, 0.04 + hR * 0.06);
        }
      }
      this._particleMat.size    = 0.010 + treble * 0.024;
      this._particleMat.opacity = 0.12  + rms   * 0.25;
      this._particleMat.color.setHSL((0.55 + flux * 0.25) % 1, 0.9, 0.75);
      this._pulseLight.intensity = 0.5 + onset * 3.8 + bass * 1.3;
      this._pulseLight.color.setHSL((0.55 + phase * 0.15) % 1, 0.9, 0.6);
      this._pulseLight.position.set(Math.sin(t * 0.8) * 3.5, 2.8, Math.cos(t * 0.6) * 2.0);
      this._ambient.intensity = 0.18 + rms * 0.45;
      this.camera.position.z += (5.5 - this.camera.position.z) * 0.04;
      this.camera.position.y += (2.0 - this.camera.position.y) * 0.04;
      this.camera.position.x += (0.0 - this.camera.position.x) * 0.04;
      }

      // Step electric arcs (l1ve only, but step fade always)
      for (var ai = 0; ai < this._arcLines.length; ai++) {
        if (this._arcLifes[ai] > 0) {
          this._arcLifes[ai] -= 0.016;
          this._arcLines[ai].line.material.opacity = Math.max(0, this._arcLifes[ai] / 0.22) * 0.9;
        }
      }

      // Beat flash overlay
      var flashOnset = onset > 0.72 && onset > this._lastOnsetLevel + 0.1 && this._onsetCooldown <= 0;
      if (flashOnset && this._beatFlashEl && window.gsap) {
        window.gsap.fromTo(this._beatFlashEl,
          { opacity: 0.28 + onset * 0.18 },
          { opacity: 0, duration: 0.18, ease: "power2.out" }
        );
      }

      if (this._composer) {
        this._composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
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
