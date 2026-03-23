/* global AudioContext, webkitAudioContext */
(function () {
  "use strict";

  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  var FEATURE_KEYS = [
    "bass", "mid", "treble", "rms", "beat_phase", "onset_strength",
    "spectral_centroid", "spectral_flux", "spectral_flatness",
    "spectral_rolloff", "spectral_bandwidth", "zero_crossing_rate"
  ];

  function clamp01(v) {
    if (v < 0) return 0;
    if (v > 1) return 1;
    return v;
  }

  function AudioFeatureEngine() {
    this.ctx = null;
    this.analyser = null;
    this.source = null;
    this.mediaEl = null;
    this.stream = null;
    this.fftSize = 2048;
    this.freqData = null;
    this.timeData = null;
    this.prevFreq = null;
    this.features = {};

    this._env = 0;
    this._onset = 0;
    this._lastBeatAt = 0;
    this._lastStrongOnset = 0;
    this._intervalEMA = 0.5; // ~120 BPM

    this._running = false;
    this._raf = null;
    this._listener = null;
  }

  AudioFeatureEngine.prototype._zeroFeatures = function () {
    for (var i = 0; i < FEATURE_KEYS.length; i++) this.features[FEATURE_KEYS[i]] = 0;
  };

  AudioFeatureEngine.prototype._ensureContext = function () {
    if (!AudioCtx) throw new Error("Web Audio API unavailable");
    if (!this.ctx) this.ctx = new AudioCtx();
  };

  AudioFeatureEngine.prototype._buildGraph = function (node) {
    this._ensureContext();
    this._teardownSourceOnly();

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = this.fftSize;
    this.analyser.smoothingTimeConstant = 0.0;

    this.freqData = new Float32Array(this.analyser.frequencyBinCount);
    this.timeData = new Float32Array(this.fftSize);
    this.prevFreq = new Float32Array(this.analyser.frequencyBinCount);
    for (var i = 0; i < this.prevFreq.length; i++) this.prevFreq[i] = -120;

    this.source = node;
    this.source.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  };

  AudioFeatureEngine.prototype._teardownSourceOnly = function () {
    if (this.source) {
      try { this.source.disconnect(); } catch (_e1) {}
      this.source = null;
    }
    if (this.analyser) {
      try { this.analyser.disconnect(); } catch (_e2) {}
      this.analyser = null;
    }
    if (this.mediaEl) {
      try {
        this.mediaEl.pause();
        this.mediaEl.src = "";
      } catch (_e3) {}
      this.mediaEl = null;
    }
    if (this.stream) {
      var tracks = this.stream.getTracks();
      for (var t = 0; t < tracks.length; t++) tracks[t].stop();
      this.stream = null;
    }
  };

  AudioFeatureEngine.prototype.startMic = async function () {
    this._ensureContext();
    var stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    this.stream = stream;
    var src = this.ctx.createMediaStreamSource(stream);
    this._buildGraph(src);
    await this.ctx.resume();
  };

  AudioFeatureEngine.prototype.startFile = async function (file) {
    this._ensureContext();
    var url = URL.createObjectURL(file);
    var audio = new Audio();
    audio.src = url;
    audio.loop = true;
    audio.crossOrigin = "anonymous";
    audio.preload = "auto";
    this.mediaEl = audio;
    var src = this.ctx.createMediaElementSource(audio);
    this._buildGraph(src);
    await this.ctx.resume();
    await audio.play();
  };

  AudioFeatureEngine.prototype.stopSource = function () {
    this._teardownSourceOnly();
    this._zeroFeatures();
  };

  AudioFeatureEngine.prototype.start = function (onFrame) {
    this._listener = onFrame || null;
    this._running = true;
    this._zeroFeatures();
    this._tick();
  };

  AudioFeatureEngine.prototype.stop = function () {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    this.stopSource();
  };

  AudioFeatureEngine.prototype._bandAvg = function (fromHz, toHz, nyquist) {
    if (!this.freqData || !this.freqData.length) return 0;
    var n = this.freqData.length;
    var i0 = Math.max(0, Math.floor((fromHz / nyquist) * n));
    var i1 = Math.min(n - 1, Math.ceil((toHz / nyquist) * n));
    if (i1 < i0) return 0;
    var sum = 0;
    var c = 0;
    for (var i = i0; i <= i1; i++) {
      sum += Math.pow(10, this.freqData[i] / 20);
      c++;
    }
    return c > 0 ? (sum / c) : 0;
  };

  AudioFeatureEngine.prototype._tick = function () {
    if (!this._running) return;

    if (this.analyser && this.ctx) {
      this.analyser.getFloatFrequencyData(this.freqData);
      this.analyser.getFloatTimeDomainData(this.timeData);

      var sr = this.ctx.sampleRate || 48000;
      var nyquist = sr * 0.5;
      var n = this.freqData.length;

      var bassLin = this._bandAvg(20, 250, nyquist);
      var midLin = this._bandAvg(250, 2000, nyquist);
      var trebLin = this._bandAvg(2000, 8000, nyquist);

      var rms = 0;
      var zc = 0;
      for (var t = 0; t < this.timeData.length; t++) {
        var x = this.timeData[t];
        rms += x * x;
        if (t > 0) {
          var p = this.timeData[t - 1];
          if ((p >= 0 && x < 0) || (p < 0 && x >= 0)) zc++;
        }
      }
      rms = Math.sqrt(rms / this.timeData.length);
      var zcr = zc / this.timeData.length;

      var sumMag = 0;
      var sumWeighted = 0;
      var sumWeighted2 = 0;
      var logSum = 0;
      var rollTarget;
      var flux = 0;
      for (var i = 0; i < n; i++) {
        var mag = Math.pow(10, this.freqData[i] / 20);
        if (!isFinite(mag)) mag = 0;
        var f = (i / n) * nyquist;
        sumMag += mag;
        sumWeighted += mag * f;
        sumWeighted2 += mag * f * f;
        logSum += Math.log(Math.max(mag, 1e-8));
        var d = mag - Math.pow(10, this.prevFreq[i] / 20);
        if (d > 0) flux += d;
      }

      rollTarget = sumMag * 0.85;
      var run = 0;
      var rolloffHz = 0;
      for (var j = 0; j < n; j++) {
        run += Math.pow(10, this.freqData[j] / 20);
        if (run >= rollTarget) {
          rolloffHz = (j / n) * nyquist;
          break;
        }
      }

      var centroid = sumMag > 0 ? sumWeighted / sumMag : 0;
      var variance = sumMag > 0 ? (sumWeighted2 / sumMag) - (centroid * centroid) : 0;
      var bandwidth = Math.sqrt(Math.max(0, variance));
      var flatness = sumMag > 0 ? Math.exp(logSum / n) / (sumMag / n) : 0;

      for (var k = 0; k < n; k++) this.prevFreq[k] = this.freqData[k];

      this._env = this._env * 0.92 + rms * 0.08;
      var onsetRaw = Math.max(0, rms - this._env);
      this._onset = this._onset * 0.8 + onsetRaw * 0.2;

      var now = performance.now() * 0.001;
      var strongThreshold = 0.03;
      if (this._onset > strongThreshold && now - this._lastStrongOnset > 0.20) {
        var interval = now - this._lastBeatAt;
        if (interval > 0.20 && interval < 2.0) {
          this._intervalEMA = this._intervalEMA * 0.85 + interval * 0.15;
        }
        this._lastBeatAt = now;
        this._lastStrongOnset = now;
      }
      var beatPhase = clamp01((now - this._lastBeatAt) / Math.max(0.2, this._intervalEMA));
      var bpm = clamp01(60 / Math.max(0.2, this._intervalEMA) / 240); // map ~0..240 BPM to 0..1

      this.features.bass = clamp01(Math.log10(1 + bassLin * 20) / 1.5);
      this.features.mid = clamp01(Math.log10(1 + midLin * 20) / 1.5);
      this.features.treble = clamp01(Math.log10(1 + trebLin * 20) / 1.5);
      this.features.rms = clamp01(rms * 4.0);
      this.features.beat_phase = beatPhase;
      this.features.onset_strength = clamp01(this._onset * 25.0);
      this.features.spectral_centroid = clamp01(centroid / 8000);
      this.features.spectral_flux = clamp01(flux / 90);
      this.features.spectral_flatness = clamp01(flatness * 2.5);
      this.features.spectral_rolloff = clamp01(rolloffHz / 12000);
      this.features.spectral_bandwidth = clamp01(bandwidth / 5000);
      this.features.zero_crossing_rate = clamp01(zcr * 8);
      this.features._bpm = Math.round(bpm * 240);
      this.features._isBeat = this._onset > strongThreshold;
    }

    if (this._listener) this._listener(this.features);
    this._raf = requestAnimationFrame(this._tick.bind(this));
  };

  window.AudioFeatureEngine = AudioFeatureEngine;
})();
