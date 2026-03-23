/* global ShaderDemo, AudioFeatureEngine */
(function () {
  "use strict";

  var FEATURE_KEYS = ShaderDemo.FEATURE_KEYS || [
    "bass", "mid", "treble", "rms", "beat_phase", "onset_strength",
    "spectral_centroid", "spectral_flux", "spectral_flatness",
    "spectral_rolloff", "spectral_bandwidth", "zero_crossing_rate"
  ];
  var FEATURE_LABELS = ShaderDemo.FEATURE_LABELS || FEATURE_KEYS;

  var canvas = document.getElementById("demo-canvas");
  var btnStart = document.getElementById("btn-start");
  var btnStop = document.getElementById("btn-stop");
  var btnMic = document.getElementById("btn-mic");
  var fileInput = document.getElementById("file-input");
  var bgInput = document.getElementById("bg-input");
  var bgReact = document.getElementById("bg-react");
  var visualMode = document.getElementById("visual-mode");
  var audioStatus = document.getElementById("audio-status");
  var beatStatus = document.getElementById("beat-status");
  var bpmStatus = document.getElementById("bpm-status");
  var panel = document.getElementById("feature-panel");

  var shader = null;
  var engine = new AudioFeatureEngine();
  var rows = {};

  function setAudioStatus(text) {
    audioStatus.textContent = "Audio: " + text;
  }

  function buildPanel() {
    panel.innerHTML = "";
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var key = FEATURE_KEYS[i];
      var label = FEATURE_LABELS[i] || key;
      var row = document.createElement("div");
      row.className = "row";

      var name = document.createElement("span");
      name.textContent = label;

      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.addEventListener("change", (function (k) {
        return function () {
          if (shader) shader.setEnable(k, this.checked);
          rows[k].row.classList.toggle("disabled", !this.checked);
        };
      })(key));

      var val = document.createElement("span");
      val.className = "value";
      val.textContent = "0.00";

      row.appendChild(name);
      row.appendChild(cb);
      row.appendChild(val);
      panel.appendChild(row);
      rows[key] = { row: row, cb: cb, val: val };
    }
  }

  function onFeatures(features) {
    if (!features) return;
    if (shader) shader.updateFeatures(features);
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var key = FEATURE_KEYS[i];
      var v = Number(features[key] || 0);
      if (rows[key]) rows[key].val.textContent = v.toFixed(2);
    }
    beatStatus.textContent = "Beat: " + (features._isBeat ? "yes" : "no");
    bpmStatus.textContent = "BPM: " + (features._bpm || "--");
  }

  function ensureShader() {
    if (shader) return true;
    if (!ShaderDemo || !ShaderDemo.isWebGL2Supported()) {
      alert("WebGL2 is not available in this browser.");
      return false;
    }
    shader = new ShaderDemo(canvas);
    if (!shader.isSupported()) {
      alert("Failed to initialize ShaderDemo.");
      shader = null;
      return false;
    }
    shader.setBackgroundReact(parseFloat(bgReact.value));
    shader.setVisualMode(parseInt(visualMode.value, 10) || 0);
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var k = FEATURE_KEYS[i];
      shader.setEnable(k, rows[k].cb.checked);
    }
    return true;
  }

  btnStart.addEventListener("click", function () {
    if (!ensureShader()) return;
    shader.start();
    engine.start(onFeatures);
    btnStart.disabled = true;
    btnStop.disabled = false;
  });

  btnStop.addEventListener("click", function () {
    if (shader) shader.stop();
    engine.stop();
    setAudioStatus("idle");
    btnStart.disabled = false;
    btnStop.disabled = true;
  });

  btnMic.addEventListener("click", async function () {
    try {
      await engine.startMic();
      setAudioStatus("microphone");
    } catch (e) {
      console.error(e);
      alert("Could not start microphone. Check browser permissions.");
    }
  });

  fileInput.addEventListener("change", async function (evt) {
    var file = evt.target.files && evt.target.files[0];
    if (!file) return;
    try {
      await engine.startFile(file);
      setAudioStatus("file: " + file.name);
    } catch (e) {
      console.error(e);
      alert("Could not play selected audio file.");
    }
  });

  bgInput.addEventListener("change", function (evt) {
    var file = evt.target.files && evt.target.files[0];
    if (!file || !shader) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      shader.loadBackgroundImage(ev.target.result);
    };
    reader.readAsDataURL(file);
  });

  bgReact.addEventListener("input", function () {
    if (shader) shader.setBackgroundReact(parseFloat(this.value));
  });

  visualMode.addEventListener("change", function () {
    if (shader) shader.setVisualMode(parseInt(this.value, 10) || 0);
  });

  buildPanel();
  setAudioStatus("idle");
})();
