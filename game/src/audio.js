// TUMBLEWORKS — audio.js
// A tiny WebAudio synth: thuds, cracks, booms and clicks from oscillators
// and filtered noise. No audio files, no network, nothing to download.
// Created lazily on the first user gesture (browsers block audio before one).
(function () {
  'use strict';

  var ctx = null;
  var master = null;
  var muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function noiseBuffer(dur) {
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    return buf;
  }

  function thud(strength) {
    if (!ensure() || muted) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120 + strength * 60, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.25 + strength * 0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + 0.18);
  }

  function crack() {
    if (!ensure() || muted) return;
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.09);
    var f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 1200;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
  }

  function boom(level) {
    if (!ensure() || muted) return;
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.7);
    var f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(90, t + 0.6);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.7 * (level || 1), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
    var osc = ctx.createOscillator();
    var og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.5);
    og.gain.setValueAtTime(0.5 * (level || 1), t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(og); og.connect(master);
    osc.start(t); osc.stop(t + 0.6);
  }

  function rumble() {
    if (!ensure() || muted) return;
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(1.2);
    src.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 120;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.2);
    g.gain.linearRampToValueAtTime(0.001, t + 1.2);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + 1.25);
  }

  function click(kind) {
    if (!ensure() || muted) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    if (kind === 'deny') {
      osc.type = 'square'; osc.frequency.value = 140;
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    } else if (kind === 'win') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523, t);
      osc.frequency.setValueAtTime(659, t + 0.1);
      osc.frequency.setValueAtTime(784, t + 0.2);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    } else if (kind === 'lose') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.setValueAtTime(175, t + 0.15);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    } else {
      osc.type = 'triangle'; osc.frequency.value = kind === 'pin' ? 700 : 500;
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    }
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + 0.55);
  }

  function setMuted(m) { muted = !!m; }
  function isMuted() { return muted; }

  window.TW = window.TW || {};
  window.TW.Audio = {
    ensure: ensure, thud: thud, crack: crack, boom: boom,
    rumble: rumble, click: click, setMuted: setMuted, isMuted: isMuted,
  };
})();
