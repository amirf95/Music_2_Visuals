// Audio_2_Visual shell — WebSocket features + ShaderDemo panel (minimal UI, no full app.js).

(function () {
  "use strict";

  var shaderDemo = null;
  var threeFx = null;
  var threeFxEnabled = true;
  var threeFxPreset = "tunnel";
  var currentVisualMode = 0;
  var demoActive = false;
  var ws = null;
  var reconnectTimer = null;

  var _demoPanelRows = [];
  var _demoPanelVisible = false;
  var _demoHudTimer = null;
  var _shellHintAdded = false;

  var _spectrumMeters = [];

  // Hidden #canvas: glyph preview JPEG/WebP from full server (same as app.js renderFrame)
  var glyphPreviewCanvas = null;
  var glyphPreviewCtx = null;
  var lastPreviewFormat = "jpeg";

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function isShaderShell() {
    return document.body.classList.contains("demo-shell");
  }

  function _setThreeModePresentation(isThreeMode) {
    var shaderCanvas = document.getElementById("demo-canvas");
    var threeCanvas = document.getElementById("three-fx-canvas");
    var threeReady = !!(threeFx && threeFx.renderer);
    var showThree = !!(isThreeMode && threeReady && threeFxEnabled);
    if (shaderCanvas) {
      shaderCanvas.style.opacity = showThree ? "0" : "1";
      shaderCanvas.classList.toggle("active", !showThree);
    }
    if (threeCanvas) {
      threeCanvas.style.opacity = showThree ? "1" : (threeFxEnabled && threeReady ? "1" : "0");
      threeCanvas.classList.toggle("active", !!(showThree || (threeFxEnabled && threeReady)));
    }
    if (showThree) {
      if (shaderDemo && shaderDemo.running) shaderDemo.stop();
      if (threeFx && typeof threeFx.start === "function") threeFx.start();
    } else {
      if (threeFx && typeof threeFx.stop === "function" && isThreeMode) threeFx.stop();
      if (shaderDemo && !shaderDemo.running) shaderDemo.start();
    }
  }

  function _ensureThreeFxReady() {
    var threeCanvasEl = document.getElementById("three-fx-canvas");
    if (!threeCanvasEl || !window.ThreeFxLayer) return false;
    threeCanvasEl.classList.add("active");
    if (!window.THREE) {
      console.error("[Audio_2_Visual][ThreeFx] THREE global not available yet");
      return false;
    }
    if (threeFx && !threeFx.renderer) {
      // Recreate after late Three.js load; first construction may have happened before window.THREE existed.
      threeFx = null;
    }
    if (!threeFx) {
      threeFx = new window.ThreeFxLayer(threeCanvasEl);
    }
    if (!threeFx || !threeFx.renderer) {
      console.error("[Audio_2_Visual][ThreeFx] Failed to initialize ThreeFx renderer", {
        hasThreeFx: !!threeFx,
        hasRenderer: !!(threeFx && threeFx.renderer),
        hasTHREEGlobal: !!window.THREE
      });
      return false;
    }
    if (typeof threeFx.setPreset === "function") threeFx.setPreset(threeFxPreset);
    if (typeof threeFx.setCinematicMode === "function") {
      threeFx.setCinematicMode(threeFxPreset === "anomaly");
    }
    if (typeof threeFx.setEnabled === "function") threeFx.setEnabled(threeFxEnabled);
    if (typeof threeFx.start === "function") threeFx.start();
    return true;
  }

  function _buildDemoPanel() {
    var panel = document.getElementById("demo-panel");
    if (!panel || _demoPanelRows.length > 0) return;

    var intro = document.createElement("p");
    intro.className = "demo-panel-intro";
    intro.textContent =
      "Visual mode and audio effects work immediately. Custom background is optional. With a checkpoint server, timbre/RMS steer the glyph model via CFG (see JSON mood_bridge); set CFG > 0 and live CFG in /full. Press P for FPS, pool, and mood readout.";
    panel.appendChild(intro);

    var titleRow = document.createElement("div");
    titleRow.className = "demo-panel-title-row";
    var title = document.createElement("span");
    title.className = "demo-panel-title";
    title.textContent = "Audio Effects";
    var collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "demo-panel-collapse-btn";
    collapseBtn.textContent = "−";
    collapseBtn.title = "Collapse panel (C)";
    collapseBtn.setAttribute("aria-label", "Collapse panel");
    collapseBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      toggleDemoPanel();
    });
    titleRow.appendChild(title);
    titleRow.appendChild(collapseBtn);
    panel.appendChild(titleRow);

    var keys = ShaderDemo.FEATURE_KEYS;
    var labels = ShaderDemo.FEATURE_LABELS;
    var descs = ShaderDemo.FEATURE_DESCS;

    for (var i = 0; i < keys.length; i++) {
      var row = document.createElement("div");
      row.className = "demo-panel-row";

      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.className = "demo-panel-toggle";
      cb.dataset.featureKey = keys[i];

      var label = document.createElement("span");
      label.className = "demo-panel-label";
      label.textContent = labels[i];

      var desc = document.createElement("span");
      desc.className = "demo-panel-desc";
      desc.textContent = descs[i];

      var barWrap = document.createElement("div");
      barWrap.className = "demo-panel-bar";
      var barFill = document.createElement("div");
      barFill.className = "demo-panel-bar-fill";
      barWrap.appendChild(barFill);

      var valSpan = document.createElement("span");
      valSpan.className = "demo-panel-val";
      valSpan.textContent = "0.00";

      row.appendChild(cb);
      row.appendChild(label);
      row.appendChild(desc);
      row.appendChild(barWrap);
      row.appendChild(valSpan);
      panel.appendChild(row);

      _demoPanelRows.push({ key: keys[i], row: row, cb: cb, bar: barFill, val: valSpan });

      (function (key, rowEl) {
        cb.addEventListener("change", function (e) {
          e.stopPropagation();
          if (shaderDemo) shaderDemo.setEnable(key, this.checked);
          rowEl.classList.toggle("disabled", !this.checked);
        });
      })(keys[i], row);
    }

    var modeRow = document.createElement("div");
    modeRow.className = "demo-panel-row demo-panel-row--visual-mode";

    var visualModeLabel = document.createElement("span");
    visualModeLabel.className = "demo-panel-label";
    visualModeLabel.textContent = "Visual Mode";

    var visualModeSelect = document.createElement("select");
    visualModeSelect.id = "demo-visual-select";
    visualModeSelect.className = "demo-visual-select";
    var modes = [
      "Tron Grid",
      "Audio Bars",
      "Hybrid Mix",
      "Glyph AI Echo",
      "3D: Tunnel Flythrough",
      "3D: Galaxy Drift",
      "3D: Liquid Blob",
      "3D: Anomaly Wireframe",
      "3D: Spectrum Ring",
      "3D: Voiceprint Grid",
      "3D: Lorenz Attractor",
      "3D: Terrain Wave",
      "3D: Wave Mesh",
      "3D: Radial EQ",
      "Kaleidoscope",
      "Lissajous",
      "AI Fullscreen",
    ];
    for (var m = 0; m < modes.length; m++) {
      var option = document.createElement("option");
      option.value = String(m);
      option.textContent = modes[m];
      visualModeSelect.appendChild(option);
    }
    visualModeSelect.value = "0";

    modeRow.appendChild(visualModeLabel);
    modeRow.appendChild(visualModeSelect);
    panel.appendChild(modeRow);

    var threeRow = document.createElement("div");
    threeRow.id = "demo-three-fx-row";
    threeRow.className = "demo-panel-row";
    var threeCb = document.createElement("input");
    threeCb.type = "checkbox";
    threeCb.checked = true;
    threeCb.className = "demo-panel-toggle";
    var threeLabel = document.createElement("span");
    threeLabel.className = "demo-panel-label";
    threeLabel.textContent = "Three.js FX";
    var threeDesc = document.createElement("span");
    threeDesc.className = "demo-panel-desc";
    threeDesc.textContent = "3D particles + pulse ring";
    var threeVal = document.createElement("span");
    threeVal.className = "demo-panel-val";
    threeVal.textContent = "ON";
    threeRow.appendChild(threeCb);
    threeRow.appendChild(threeLabel);
    threeRow.appendChild(threeDesc);
    threeRow.appendChild(threeVal);
    panel.appendChild(threeRow);
    threeCb.addEventListener("change", function () {
      threeFxEnabled = !!this.checked;
      threeVal.textContent = this.checked ? "ON" : "OFF";
      if (threeFx && typeof threeFx.setEnabled === "function") {
        threeFx.setEnabled(threeFxEnabled);
      }
      var btn = document.getElementById("demo-three-btn");
      if (btn) btn.classList.toggle("active", threeFxEnabled);
    });

    var threePresetRow = document.createElement("div");
    threePresetRow.id = "demo-three-preset-row";
    threePresetRow.className = "demo-panel-row demo-panel-row--visual-mode";
    var threePresetLabel = document.createElement("span");
    threePresetLabel.className = "demo-panel-label";
    threePresetLabel.textContent = "Three.js Preset";
    var threePresetSelect = document.createElement("select");
    threePresetSelect.id = "demo-three-preset";
    threePresetSelect.className = "demo-visual-select";
    var presets = [
      { value: "tunnel",     label: "Tunnel Flythrough" },
      { value: "galaxy",     label: "Galaxy Drift" },
      { value: "liquid",     label: "Liquid Blob" },
      { value: "anomaly",    label: "Anomaly Wireframe" },
      { value: "l1ve",       label: "Spectrum Ring" },
      { value: "threeaudio", label: "Voiceprint Grid" },
      { value: "lorenz",     label: "Lorenz Attractor" },
      { value: "terrain",    label: "Terrain Wave" },
      { value: "wavemesh",   label: "Wave Mesh" },
      { value: "radial",     label: "Radial EQ" }
    ];
    for (var tp = 0; tp < presets.length; tp++) {
      var p = document.createElement("option");
      p.value = presets[tp].value;
      p.textContent = presets[tp].label;
      threePresetSelect.appendChild(p);
    }
    threePresetSelect.value = threeFxPreset;
    threePresetSelect.addEventListener("change", function () {
      threeFxPreset = this.value;
      if (threeFx && typeof threeFx.setPreset === "function") {
        threeFx.setPreset(threeFxPreset);
      }
    });
    threePresetRow.appendChild(threePresetLabel);
    threePresetRow.appendChild(threePresetSelect);
    panel.appendChild(threePresetRow);

    // Three.js overlay controls are visible initially (default mode = Tron Grid = 0)
    // The change handler keeps them in sync from that point on

    var bgDetails = document.createElement("details");
    bgDetails.className = "demo-panel-bg-details";
    bgDetails.open = false;

    var bgSummary = document.createElement("summary");
    bgSummary.className = "demo-panel-bg-summary";
    bgSummary.textContent = "Background image (optional — skip for built-in)";
    bgDetails.appendChild(bgSummary);

    var bgHint = document.createElement("p");
    bgHint.className = "demo-panel-intro";
    bgHint.textContent =
      "You can ignore this block completely. No file is required for compilation or playback.";
    bgDetails.appendChild(bgHint);

    // Div (not <form>): file picker is never validated or submitted; shader runs without any image.
    var bgForm = document.createElement("div");
    bgForm.className = "demo-panel-bg-form";

    var bgRow = document.createElement("div");
    bgRow.className = "demo-panel-row demo-panel-row--bg-upload";

    var bgUpload = document.createElement("input");
    bgUpload.type = "file";
    bgUpload.accept = "image/*";
    bgUpload.className = "demo-bg-upload visually-hidden";
    bgUpload.id = "demo-bg-upload";
    bgUpload.removeAttribute("name");
    bgUpload.required = false;
    bgUpload.setAttribute("aria-required", "false");
    bgUpload.setAttribute("autocomplete", "off");
    bgUpload.tabIndex = -1;
    bgUpload.setAttribute(
      "title",
      "Optional — leave empty; shader uses a built-in procedural background."
    );
    if (bgUpload.setCustomValidity) bgUpload.setCustomValidity("");
    bgUpload.addEventListener("invalid", function (ev) {
      ev.preventDefault();
      if (bgUpload.setCustomValidity) bgUpload.setCustomValidity("");
    });

    var browseBgBtn = document.createElement("button");
    browseBgBtn.type = "button";
    browseBgBtn.className = "demo-bg-browse";
    browseBgBtn.textContent = "Add custom background…";
    browseBgBtn.title = "Optional — shaders already run without choosing a file";
    browseBgBtn.setAttribute("aria-label", "Optional: add a custom background image");
    browseBgBtn.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      bgUpload.click();
    });

    var clearBgBtn = document.createElement("button");
    clearBgBtn.type = "button";
    clearBgBtn.className = "demo-bg-clear";
    clearBgBtn.textContent = "Remove";
    clearBgBtn.title = "Clear background and use procedural only";

    bgRow.appendChild(bgUpload);
    bgRow.appendChild(browseBgBtn);
    bgRow.appendChild(clearBgBtn);
    bgForm.appendChild(bgRow);

    var reactRow = document.createElement("div");
    reactRow.className = "demo-panel-row demo-panel-row--bg-react";

    var bgReactLabel = document.createElement("span");
    bgReactLabel.className = "demo-panel-label";
    bgReactLabel.textContent = "Reactivity";

    var bgReactSlider = document.createElement("input");
    bgReactSlider.type = "range";
    bgReactSlider.min = "0";
    bgReactSlider.max = "1";
    bgReactSlider.step = "0.1";
    bgReactSlider.value = "1.0";
    bgReactSlider.className = "demo-bg-slider";

    var bgReactVal = document.createElement("span");
    bgReactVal.className = "demo-panel-val";
    bgReactVal.textContent = "1.0";

    reactRow.appendChild(bgReactLabel);
    reactRow.appendChild(bgReactSlider);
    reactRow.appendChild(bgReactVal);
    bgForm.appendChild(reactRow);
    bgDetails.appendChild(bgForm);
    panel.appendChild(bgDetails);

    clearBgBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      bgUpload.value = "";
      if (shaderDemo) shaderDemo.clearBackgroundImage();
    });

    bgUpload.addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (file && shaderDemo) {
        var reader = new FileReader();
        reader.onload = function (event) {
          shaderDemo.loadBackgroundImage(event.target.result);
        };
        reader.readAsDataURL(file);
      }
    });

    bgReactSlider.addEventListener("input", function () {
      var val = parseFloat(this.value);
      bgReactVal.textContent = val.toFixed(1);
      if (shaderDemo) shaderDemo.setBackgroundReact(val);
    });

    visualModeSelect.addEventListener("change", function () {
      var val = parseInt(this.value, 10);
      currentVisualMode = val;
      // Three.js overlay controls only make sense on Tron Grid mode
      var _fxRow = document.getElementById("demo-three-fx-row");
      var _presetRow = document.getElementById("demo-three-preset-row");
      var showOverlay = val === 0;
      if (_fxRow)     _fxRow.style.display     = showOverlay ? "flex" : "none";
      if (_presetRow) _presetRow.style.display  = showOverlay ? "flex" : "none";
      if (val >= 4 && val <= 13) {
        var preset = "tunnel";
        if (val === 5) preset = "galaxy";
        else if (val === 6) preset = "liquid";
        else if (val === 7) preset = "anomaly";
        else if (val === 8) preset = "l1ve";
        else if (val === 9) preset = "threeaudio";
        else if (val === 10) preset = "lorenz";
        else if (val === 11) preset = "terrain";
        else if (val === 12) preset = "wavemesh";
        else if (val === 13) preset = "radial";
        threeFxPreset = preset;
        threeFxEnabled = true;
        var threeOk = _ensureThreeFxReady();
        if (!threeOk) {
          console.error("[Audio_2_Visual][ThreeMode] Three.js mode selected but renderer not ready", {
            selectedMode: val,
            preset: preset
          });
        }
        if (shaderDemo) shaderDemo.setVisualMode(0);
        _setThreeModePresentation(true);
      } else {
        if (val === 0) {
          // Tron Grid: preserve threeFxEnabled from the checkbox and restore
          // the Three.js preset from the dropdown so the overlay reappears.
          if (threeFx && threeFxEnabled) {
            var gridPreset = threePresetSelect.value || threeFxPreset;
            threeFxPreset = gridPreset;
            if (typeof threeFx.setPreset === "function") threeFx.setPreset(gridPreset);
            if (typeof threeFx.setEnabled === "function") threeFx.setEnabled(true);
            if (typeof threeFx.start === "function") threeFx.start();
          }
        } else {
          // All other shader modes: disable Three.js overlay entirely.
          threeFxEnabled = false;
          if (threeFx && typeof threeFx.setEnabled === "function") {
            threeFx.setEnabled(false);
          }
        }
        if (shaderDemo) {
          // 0 => Grid, 1 => Bars, 2 => Hybrid mix, 3 => Glyph+Echo mix, 16 => AI Fullscreen.
          var shaderMode = 0;
          if (val === 1) shaderMode = 1;
          else if (val === 2) shaderMode = 2;
          else if (val === 3) shaderMode = 8;
          else if (val === 14) shaderMode = 11;
          else if (val === 15) shaderMode = 12;
          else if (val === 16) shaderMode = 16;
          shaderDemo.setVisualMode(shaderMode);
        }
        _setThreeModePresentation(false);
      }
      var btn = document.getElementById("demo-three-btn");
      if (btn) btn.classList.toggle("active", threeFxEnabled);
    });

    // ── AI Model loader ──────────────────────────────────────────────
    var aiDetails = document.createElement("details");
    aiDetails.className = "demo-panel-bg-details";
    aiDetails.id = "demo-ai-model-details";
    aiDetails.open = false;

    var aiSummary = document.createElement("summary");
    aiSummary.className = "demo-panel-bg-summary";
    aiSummary.textContent = "AI Model";
    aiDetails.appendChild(aiSummary);

    var aiStatus = document.createElement("p");
    aiStatus.id = "demo-ai-status";
    aiStatus.className = "demo-panel-intro";
    aiStatus.textContent = "No model loaded — visuals use procedural shaders only.";
    aiDetails.appendChild(aiStatus);

    var aiSelectRow = document.createElement("div");
    aiSelectRow.className = "demo-panel-row demo-panel-row--visual-mode";

    var aiSelectLabel = document.createElement("span");
    aiSelectLabel.className = "demo-panel-label";
    aiSelectLabel.textContent = "Checkpoint";

    var aiSelect = document.createElement("select");
    aiSelect.id = "demo-ai-select";
    aiSelect.className = "demo-visual-select";
    var aiPlaceholder = document.createElement("option");
    aiPlaceholder.value = "";
    aiPlaceholder.textContent = "Scanning…";
    aiSelect.appendChild(aiPlaceholder);

    aiSelectRow.appendChild(aiSelectLabel);
    aiSelectRow.appendChild(aiSelect);
    aiDetails.appendChild(aiSelectRow);

    var aiPathRow = document.createElement("div");
    aiPathRow.className = "demo-panel-row demo-panel-row--visual-mode";
    var aiPathLabel = document.createElement("span");
    aiPathLabel.className = "demo-panel-label";
    aiPathLabel.textContent = "Or path";
    var aiPathInput = document.createElement("input");
    aiPathInput.type = "text";
    aiPathInput.id = "demo-ai-path";
    aiPathInput.className = "demo-visual-select";
    aiPathInput.placeholder = "C:\\models\\my_model.pt";
    aiPathRow.appendChild(aiPathLabel);
    aiPathRow.appendChild(aiPathInput);
    aiDetails.appendChild(aiPathRow);

    var aiLoadRow = document.createElement("div");
    aiLoadRow.className = "demo-panel-row";
    var aiLoadBtn = document.createElement("button");
    aiLoadBtn.type = "button";
    aiLoadBtn.id = "demo-ai-load-btn";
    aiLoadBtn.className = "demo-panel-collapse-btn";
    aiLoadBtn.textContent = "Load Model";
    aiLoadBtn.style.cssText = "margin-left:auto;padding:4px 10px;cursor:pointer;";
    aiLoadRow.appendChild(aiLoadBtn);
    aiDetails.appendChild(aiLoadRow);

    panel.appendChild(aiDetails);

    // Fetch model list from backend
    function _fetchModelList() {
      fetch("/api/model/list")
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (!data) return;
          while (aiSelect.options.length) aiSelect.remove(0);
          var none = document.createElement("option");
          none.value = "";
          none.textContent = data.models.length ? "— pick a file —" : "No .pt files found in models/";
          aiSelect.appendChild(none);
          data.models.forEach(function (m) {
            var opt = document.createElement("option");
            opt.value = m.path;
            opt.textContent = m.name;
            aiSelect.appendChild(opt);
          });
          if (data.loaded && data.model_name) {
            aiStatus.textContent = "Loaded: " + data.model_name;
            aiStatus.style.color = "#00ffaa";
            // Pre-select it in the dropdown if present
            for (var i = 0; i < aiSelect.options.length; i++) {
              if (aiSelect.options[i].textContent === data.model_name) {
                aiSelect.value = aiSelect.options[i].value;
                break;
              }
            }
          }
        })
        .catch(function () {});
    }
    _fetchModelList();

    aiDetails.addEventListener("toggle", function () {
      if (aiDetails.open) _fetchModelList();
    });

    aiLoadBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var path = aiPathInput.value.trim() || aiSelect.value;
      if (!path) { aiStatus.textContent = "Pick a file or enter a path first."; return; }
      aiLoadBtn.disabled = true;
      aiLoadBtn.textContent = "Loading…";
      aiStatus.textContent = "Loading model, please wait…";
      aiStatus.style.color = "#48d5ff";
      fetch("/api/model/load", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: path }),
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data.ok) {
            aiStatus.textContent = "Loaded: " + data.name;
            aiStatus.style.color = "#00ffaa";
            aiDetails.open = false;
          } else {
            aiStatus.textContent = "Error: " + (data.detail || "unknown error");
            aiStatus.style.color = "#ff57cc";
          }
        })
        .catch(function (err) {
          aiStatus.textContent = "Request failed: " + err;
          aiStatus.style.color = "#ff57cc";
        })
        .finally(function () {
          aiLoadBtn.disabled = false;
          aiLoadBtn.textContent = "Load Model";
        });
    });

    panel.addEventListener("mousedown", function (e) {
      e.stopPropagation();
    });
    panel.addEventListener("click", function (e) {
      e.stopPropagation();
    });
    panel.addEventListener("mousemove", function (e) {
      e.stopPropagation();
    });
  }

  function _updateDemoPanel(features) {
    if (!_demoPanelVisible || !features) return;
    for (var i = 0; i < _demoPanelRows.length; i++) {
      var r = _demoPanelRows[i];
      var v = features[r.key] || 0;
      r.bar.style.width = (v * 100).toFixed(0) + "%";
      r.val.textContent = v.toFixed(2);
    }
  }

  function _updateSpectrumMeters(features) {
    if (!features) return;
    for (var i = 0; i < _spectrumMeters.length; i++) {
      var sm = _spectrumMeters[i];
      var v = features[sm.key] || 0;
      sm.fill.style.height = (v * 100).toFixed(0) + "%";
      sm.val.textContent = (v * 100).toFixed(0);
    }
  }

  function toggleDemoPanel() {
    var panel = document.getElementById("demo-panel");
    var btn = document.getElementById("demo-panel-btn");
    if (!panel) return;

    _demoPanelVisible = !_demoPanelVisible;
    panel.classList.toggle("active", _demoPanelVisible);
    if (btn) btn.classList.toggle("active", _demoPanelVisible);

    if (_demoPanelVisible && shaderDemo) {
      var enables = shaderDemo.getEnables();
      for (var i = 0; i < _demoPanelRows.length; i++) {
        var r = _demoPanelRows[i];
        r.cb.checked = enables[r.key];
        r.row.classList.toggle("disabled", !enables[r.key]);
      }
    }
  }

  function _appendShaderShellHint() {
    if (!isShaderShell() || _shellHintAdded) return;
    _shellHintAdded = true;
    var hint = document.createElement("div");
    hint.className = "demo-shell-hint";
    hint.innerHTML =
      "Live audio uses the <strong>server</strong> input device (the machine running Python), not the browser mic. " +
      "<kbd>Esc</kbd> pause demo · <kbd>D</kbd> demo · <kbd>C</kbd> panel — glyph AI tips appear below after connect.";
    document.body.appendChild(hint);
  }

  function deactivateDemo() {
    var canvasEl = document.getElementById("demo-canvas");
    var threeCanvasEl = document.getElementById("three-fx-canvas");
    var hud = document.getElementById("demo-hud");
    var btn = document.getElementById("btn-demo");
    if (!demoActive) return;
    demoActive = false;
    if (canvasEl) canvasEl.classList.remove("active");
    if (canvasEl) canvasEl.style.opacity = "1";
    if (threeCanvasEl) threeCanvasEl.classList.remove("active");
    if (hud) hud.classList.remove("active");
    if (btn) btn.classList.remove("active");
    if (shaderDemo) shaderDemo.stop();
    if (threeFx && typeof threeFx.stop === "function") threeFx.stop();
    _clearDemoHudTimer();
    var panel = document.getElementById("demo-panel");
    var panelBtn = document.getElementById("demo-panel-btn");
    if (panel) panel.classList.remove("active");
    if (panelBtn) panelBtn.classList.remove("active");
    _demoPanelVisible = false;
    if (document.body.classList.contains("demo-shell")) {
      document.body.classList.remove("demo-shell");
      _shellHintAdded = false;
    }
    document.querySelectorAll(".demo-shell-hint").forEach(function (n) {
      n.remove();
    });
  }

  function activateDemo() {
    var canvasEl = document.getElementById("demo-canvas");
    var threeCanvasEl = document.getElementById("three-fx-canvas");
    var hud = document.getElementById("demo-hud");
    var btn = document.getElementById("btn-demo");
    if (!canvasEl || !hud || !btn) return;
    if (demoActive) return;

    if (!shaderDemo) {
      if (!ShaderDemo.isWebGL2Supported()) {
        btn.classList.add("unsupported");
        btn.title = "WebGL2 not supported in this browser";
        return;
      }
      shaderDemo = new ShaderDemo(canvasEl);
      if (!shaderDemo.isSupported()) {
        btn.classList.add("unsupported");
        btn.title = "WebGL2 context creation failed";
        console.error("[Audio_2_Visual] ShaderDemo not supported");
        shaderDemo = null;
        return;
      }
    }

    demoActive = true;
    canvasEl.classList.add("active");
    canvasEl.style.opacity = "1";
    if (threeCanvasEl) {
      threeCanvasEl.classList.add("active");
      _ensureThreeFxReady();
    }
    hud.classList.add("active");
    btn.classList.add("active");
    shaderDemo._syncVisualModeSelect();
    if (currentVisualMode < 4 || currentVisualMode > 13) {
      shaderDemo.start();
    }
    _setThreeModePresentation(currentVisualMode >= 4 && currentVisualMode <= 13);
    _resetDemoHudTimer();
  }

  function toggleDemo() {
    var canvasEl = document.getElementById("demo-canvas");
    var hud = document.getElementById("demo-hud");
    var btn = document.getElementById("btn-demo");
    if (!canvasEl || !hud || !btn) return;

    if (demoActive) {
      deactivateDemo();
      return;
    }
    activateDemo();
  }

  function _resetDemoHudTimer() {
    var hud = document.getElementById("demo-hud");
    if (!hud) return;
    hud.classList.remove("faded");
    _clearDemoHudTimer();
    _demoHudTimer = setTimeout(function () {
      if (demoActive) hud.classList.add("faded");
    }, 3000);
  }

  function _clearDemoHudTimer() {
    if (_demoHudTimer) {
      clearTimeout(_demoHudTimer);
      _demoHudTimer = null;
    }
  }

  function initSpectrumRail() {
    var rail = document.getElementById("av-spectrum-rail");
    if (!rail || _spectrumMeters.length > 0) return;

    var keys = ShaderDemo.FEATURE_KEYS;
    var labels = ShaderDemo.FEATURE_LABELS;

    for (var i = 0; i < keys.length; i++) {
      var col = document.createElement("div");
      col.className = "av-meter-col";

      var barWrap = document.createElement("div");
      barWrap.className = "av-meter-bar-v";
      var fill = document.createElement("div");
      fill.className = "av-meter-fill-v";
      barWrap.appendChild(fill);

      var val = document.createElement("span");
      val.className = "av-meter-val-v";
      val.textContent = "0";

      var lab = document.createElement("span");
      lab.className = "av-meter-lab-v";
      lab.textContent = labels[i];

      col.appendChild(barWrap);
      col.appendChild(val);
      col.appendChild(lab);
      rail.appendChild(col);

      _spectrumMeters.push({ key: keys[i], fill: fill, val: val });
    }
  }

  function initSpectrumDragAndToggle() {
    var floatEl = document.getElementById("av-spectrum-float");
    var grip = document.getElementById("av-spectrum-grip");
    var hideBtn = document.getElementById("av-spectrum-hide");
    var showBtn = document.getElementById("av-spectrum-show");
    if (!floatEl) return;

    if (grip) {
      grip.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        var startX = e.clientX;
        var startY = e.clientY;
        var rect = floatEl.getBoundingClientRect();
        var baseLeft = rect.left;
        var baseTop = rect.top;
        floatEl.style.left = baseLeft + "px";
        floatEl.style.top = baseTop + "px";
        floatEl.style.right = "auto";
        floatEl.style.bottom = "auto";

        function move(ev) {
          floatEl.style.left = baseLeft + (ev.clientX - startX) + "px";
          floatEl.style.top = baseTop + (ev.clientY - startY) + "px";
        }
        function up() {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", up);
        }
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
      });
    }

    if (hideBtn && showBtn) {
      hideBtn.addEventListener("click", function () {
        floatEl.classList.add("is-collapsed");
        showBtn.classList.add("is-visible");
      });
      showBtn.addEventListener("click", function () {
        floatEl.classList.remove("is-collapsed");
        showBtn.classList.remove("is-visible");
      });
    }
  }

  function initGsapPanelDrift() {
    if (!window.Draggable || !window.gsap) return;
    var targets = [
      { el: document.getElementById("av-spectrum-float"), handle: "#av-spectrum-chrome" },
      { el: document.getElementById("demo-panel"), handle: null },
      { el: document.getElementById("av-style-float"), handle: "#av-style-chrome" }
    ];
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (!t.el || t.el.dataset.gsapDraggable === "1") continue;
      t.el.dataset.gsapDraggable = "1";
      var cfg = {
        type: "x,y",
        bounds: window,
        inertia: true,
        edgeResistance: 0.72,
        dragClickables: false
      };
      if (t.handle) cfg.handle = t.handle;
      window.Draggable.create(t.el, cfg);
    }
  }

  function _ensurePerfMonitor() {
    var wrap = document.querySelector(".av-minimal-header");
    if (!wrap || document.getElementById("av-perf-line")) return;
    var el = document.createElement("p");
    el.id = "av-perf-line";
    el.className = "av-perf-line is-hidden";
    el.setAttribute("aria-live", "polite");
    el.title =
      "Server FPS, pool, mood CFG (checkpoint server). WebGL FPS when demo runs. Press P to hide/show.";
    wrap.appendChild(el);
  }

  function _updatePerfMonitor(meta) {
    var el = document.getElementById("av-perf-line");
    if (!el || !meta) return;
    var parts = [];
    if (meta.fps_smooth !== undefined && meta.fps_smooth !== null) {
      parts.push("FPS ~" + Number(meta.fps_smooth).toFixed(1));
    }
    if (meta.pool !== undefined && meta.pool_target !== undefined) {
      parts.push("pool " + meta.pool + "/" + meta.pool_target);
    }
    if (meta.pool_ready !== undefined) {
      parts.push(meta.pool_ready ? "grid ready" : "grid filling");
    }
    if (meta.mood_bridge && typeof meta.mood_bridge === "object") {
      var mb = meta.mood_bridge;
      if (mb.cfg_scale_base != null && mb.cfg_scale_effective != null) {
        parts.push("CFG " + mb.cfg_scale_effective + "/" + mb.cfg_scale_base);
      } else if (mb.cfg_scale_effective != null) {
        parts.push("CFG* " + mb.cfg_scale_effective);
      }
      if (mb.spectral_centroid != null) {
        parts.push("centroid " + mb.spectral_centroid);
      }
    }
    if (meta.ai_health === "degraded") {
      parts.push("AI degraded");
      if (meta.last_rt_error && typeof meta.last_rt_error === "string") {
        var errShort = meta.last_rt_error.length > 48 ? meta.last_rt_error.slice(0, 45) + "…" : meta.last_rt_error;
        parts.push(errShort);
      }
    }
    if (shaderDemo && typeof shaderDemo.getClientFps === "function") {
      var cf = shaderDemo.getClientFps();
      if (cf > 0.5) {
        parts.push("WebGL ~" + cf.toFixed(0));
      }
    }
    if (parts.length === 0) {
      el.classList.add("is-hidden");
      el.textContent = "";
      return;
    }
    if (!el.classList.contains("av-perf-user-hidden")) {
      el.classList.remove("is-hidden");
    }
    el.textContent = parts.join(" · ");
  }

  function handleMeta(meta) {
    if (!meta) return;

    if (shaderDemo && demoActive) {
      if (meta.features) {
        shaderDemo.updateFeatures(meta.features);
        _updateDemoPanel(meta.features);
      }
      if (meta.bpm !== undefined && meta.bpm !== null) {
        shaderDemo.setBpmFromMeta(meta.bpm);
      }
    }
    if (meta.features) {
      _updateSpectrumMeters(meta.features);
      if (threeFx && typeof threeFx.updateFeatures === "function") {
        threeFx.updateFeatures(meta.features);
      }
    }
    _updatePerfMonitor(meta);
  }

  function renderGlyphPreviewFrame(buffer) {
    if (!glyphPreviewCanvas || !glyphPreviewCtx) return;
    var mime = lastPreviewFormat === "webp" ? "image/webp" : "image/jpeg";
    var blob = new Blob([buffer], { type: mime });
    createImageBitmap(blob)
      .then(function (bmp) {
        if (glyphPreviewCanvas.width !== bmp.width) glyphPreviewCanvas.width = bmp.width;
        if (glyphPreviewCanvas.height !== bmp.height) glyphPreviewCanvas.height = bmp.height;
        if (lastPreviewFormat === "webp") {
          glyphPreviewCtx.clearRect(0, 0, glyphPreviewCanvas.width, glyphPreviewCanvas.height);
        }
        glyphPreviewCtx.drawImage(bmp, 0, 0);
        // Pass the live ImageBitmap directly to the shader (same path as app.js).
        // This avoids the canvas read-back race and keeps the demo page in sync.
        // shader_demo.js takes ownership and closes the bitmap after texImage2D.
        if (shaderDemo && typeof shaderDemo.setPendingPreviewBitmap === "function") {
          shaderDemo.setPendingPreviewBitmap(bmp);
        } else {
          bmp.close();
          if (shaderDemo && typeof shaderDemo.notifyNewPreviewFrame === "function") {
            shaderDemo.notifyNewPreviewFrame();
          }
        }
      })
      .catch(function (e) {
        console.warn("[Audio_2_Visual] preview decode failed:", e);
      });
  }

  function _applyGlyphServerHint(parsed) {
    var id = "av-glyph-server-hint";
    var existing = document.getElementById(id);
    if (existing) existing.remove();

    var el = document.createElement("div");
    el.id = id;
    el.className = "demo-shell-hint av-shell-hint-ai";

    if (parsed.minimal === true) {
      // Hide the Full Console button — it has no separate backend in demo mode
      var fullBtn = document.querySelector(".av-full-console-btn");
      if (fullBtn) fullBtn.style.display = "none";

      el.innerHTML =
        "<strong>AI model not loaded yet.</strong> Open the effects panel (<kbd>C</kbd>), " +
        "scroll to <strong>AI Model</strong>, pick a checkpoint from the dropdown and click <strong>Load Model</strong>. " +
        "Then switch Visual Mode to <strong>AI Fullscreen</strong>, <strong>Glyph AI Echo</strong>, or <strong>Glyph (AI raw)</strong>.";
      document.body.appendChild(el);
      return;
    }

    if (parsed.checkpoint_path || parsed.shell === "audio_visual") {
      el.innerHTML =
        "<strong>Glyph AI is running.</strong> Open the effects panel (<kbd>C</kbd>) and choose Visual mode " +
        "<strong>Echo (preview)</strong>, <strong>Glyph (AI raw)</strong>, or <strong>Deck &amp; robots</strong> to mix the live preview into the shader " +
        "(preview cross-fades ~1.5s between frames). " +
        "<strong>Mood bridge:</strong> on <a href=\"/full\">/full</a>, set <strong>CFG scale &gt; 0</strong> and CFG audio to <strong>live</strong> so timbre/RMS steer conditioning (see <code>mood_bridge</code> in WebSocket meta). " +
        "Performance line (press <kbd>P</kbd>): FPS, pool, centroid, effective CFG.";
      document.body.appendChild(el);
    }
  }

  function processServerMetaJson(parsed) {
    if (!parsed || typeof parsed !== "object") return;
    if (parsed.preview_format) lastPreviewFormat = parsed.preview_format;
    if (parsed.type === "init_state") {
      _applyGlyphServerHint(parsed);
      _updatePerfMonitor(parsed);
      return;
    }
    if (parsed.type === "state_update") {
      if (
        parsed.features !== undefined ||
        parsed.bpm !== undefined ||
        parsed.fps_smooth !== undefined ||
        parsed.mood_bridge !== undefined
      ) {
        handleMeta(parsed);
      }
      return;
    }
    if (
      parsed.features !== undefined ||
      parsed.bpm !== undefined ||
      parsed.fps_smooth !== undefined ||
      parsed.mood_bridge !== undefined
    ) {
      handleMeta(parsed);
    }
  }

  function connect() {
    if (!isShaderShell()) return;

    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(proto + "//" + location.host + "/ws");
    ws.binaryType = "arraybuffer";

    ws.onopen = function () {
      var dot = document.getElementById("status-ws");
      if (dot) dot.className = "ws-dot connected";
      clearTimeout(reconnectTimer);
      send({ type: "mode", mode: "live" });
      _appendShaderShellHint();
      activateDemo();
      if (!_demoPanelVisible) toggleDemoPanel();
    };

    ws.onclose = function () {
      var dot = document.getElementById("status-ws");
      if (dot) dot.className = "ws-dot disconnected";
      reconnectTimer = setTimeout(connect, 2000);
    };

    ws.onerror = function () {
      if (ws) ws.close();
    };

    ws.onmessage = function (evt) {
      if (evt.data instanceof ArrayBuffer) {
        renderGlyphPreviewFrame(evt.data);
        return;
      }
      if (typeof evt.data !== "string") return;
      try {
        var parsed = JSON.parse(evt.data);
        processServerMetaJson(parsed);
      } catch (err) {
        console.error("[Audio_2_Visual] WS message error:", err);
      }
    };
  }

  function initDemo() {
    var btn = document.getElementById("btn-demo");
    var closeBtn = document.getElementById("demo-close");
    var canvasEl = document.getElementById("demo-canvas");
    var panelBtn = document.getElementById("demo-panel-btn");
    var threeBtn = document.getElementById("demo-three-btn");

    if (btn) btn.addEventListener("click", toggleDemo);
    if (closeBtn) closeBtn.addEventListener("click", toggleDemo);

    if (panelBtn) {
      panelBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleDemoPanel();
      });
    }
    if (threeBtn) {
      threeBtn.classList.toggle("active", threeFxEnabled);
      threeBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        threeFxEnabled = !threeFxEnabled;
        threeBtn.classList.toggle("active", threeFxEnabled);
        if (threeFx && typeof threeFx.setEnabled === "function") {
          threeFx.setEnabled(threeFxEnabled);
        }
      });
    }

    _buildDemoPanel();
    _ensurePerfMonitor();
    initSpectrumRail();
    initSpectrumDragAndToggle();
    initGsapPanelDrift();

    // Header expand/collapse toggle (H key or button)
    // In demo-shell CSS the header is collapsed by default; "is-expanded" shows it
    var headerMinBtn = document.getElementById("av-header-minimize");
    var avMain = document.getElementById("av-main");
    var _isDemoShell = document.body.classList.contains("demo-shell");
    function toggleHeaderMinimize() {
      if (!avMain) return;
      if (_isDemoShell) {
        // Demo shell: CSS hides by default, toggle "is-expanded"
        var expanded = avMain.classList.toggle("is-expanded");
        if (headerMinBtn) headerMinBtn.textContent = expanded ? "−" : "+";
      } else {
        // Normal page: toggle "is-minimized"
        var minimized = avMain.classList.toggle("is-minimized");
        if (headerMinBtn) headerMinBtn.textContent = minimized ? "+" : "−";
        try { localStorage.setItem("av-header-minimized", minimized ? "1" : "0"); } catch(e) {}
      }
    }
    if (headerMinBtn) {
      headerMinBtn.addEventListener("click", function (e) { e.stopPropagation(); toggleHeaderMinimize(); });
    }
    // In demo shell: start collapsed, button shows "+"
    if (_isDemoShell && headerMinBtn) headerMinBtn.textContent = "+";
    // In normal page: restore saved minimized state
    if (!_isDemoShell) {
      try {
        if (localStorage.getItem("av-header-minimized") === "1" && avMain) {
          avMain.classList.add("is-minimized");
          if (headerMinBtn) headerMinBtn.textContent = "+";
        }
      } catch(e) {}
    }
    // H key shortcut
    document.addEventListener("keydown", function (e) {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "h" || e.key === "H") { toggleHeaderMinimize(); e.preventDefault(); }
    });

    glyphPreviewCanvas = document.getElementById("canvas");
    if (glyphPreviewCanvas) glyphPreviewCtx = glyphPreviewCanvas.getContext("2d");

    if (canvasEl) {
      canvasEl.addEventListener("mousemove", function () {
        if (demoActive) _resetDemoHudTimer();
      });
    }

    document.addEventListener("keydown", function (e) {
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "d" || e.key === "D") {
        toggleDemo();
        e.preventDefault();
      }
      if ((e.key === "c" || e.key === "C") && demoActive) {
        toggleDemoPanel();
        e.preventDefault();
      }
      if (e.key === "Escape" && demoActive) {
        toggleDemo();
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.key === "p" || e.key === "P") {
        var pl = document.getElementById("av-perf-line");
        if (pl) {
          pl.classList.toggle("av-perf-user-hidden");
          if (pl.classList.contains("av-perf-user-hidden")) {
            pl.classList.add("is-hidden");
          } else if (pl.textContent) {
            pl.classList.remove("is-hidden");
          }
        }
        e.preventDefault();
      }
    });

    connect();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDemo);
  } else {
    initDemo();
  }
})();
