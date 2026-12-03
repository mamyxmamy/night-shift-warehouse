export class AudioEngine {
  constructor() { this.ctx = null; this.master = null; this.enabled = false; this.heartbeatTimer = 0; this.noiseBuf = null; this.cartNodes = null; this.freezerNodes = []; this.cartRate = 0; this.chase = null; }
  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2; this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.enabled = true;
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  now() { return this.ctx ? this.ctx.currentTime : 0; }
  osc(type, freq, t0, dur, gainVal, dest) {
    if (!this.ctx) return null;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gainVal, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.master); o.start(t0); o.stop(t0 + dur + 0.05); return o;
  }
  noise(t0, dur, gainVal, filterFreq, type = 'lowpass', dest) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gainVal, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(dest || this.master); s.start(t0); s.stop(t0 + dur + 0.05);
  }
  playSonar(proximity = 0) {
    if (!this.ctx) return; const t = this.now(); const freq = proximity > 0.6 ? 2350 : 2600;
    const delay = this.ctx.createDelay(1); delay.delayTime.value = 0.22;
    const fb = this.ctx.createGain(); fb.gain.value = 0.68;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(this.master);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g); g.connect(this.master); g.connect(delay); o.start(t); o.stop(t + 0.1);
  }
  playClick() { if (this.ctx) this.osc('square', 1200, this.now(), 0.03, 0.08); }
  playFootstep(running) { if (this.ctx) this.noise(this.now(), running ? 0.14 : 0.09, running ? 0.22 : 0.1, running ? 700 : 500); }
  playBreath() { if (this.ctx) { this.noise(this.now(), 0.7, 0.2, 900, 'bandpass'); setTimeout(() => this.ctx && this.noise(this.now(), 0.6, 0.16, 800, 'bandpass'), 750); } }
  playBreakerCharge() { if (!this.ctx) return; const t = this.now(); for (let i = 0; i < 6; i++) this.osc('sawtooth', 90 + Math.random() * 60, t + i * 0.28, 0.12, 0.12); }
  playBreakerDone() { if (!this.ctx) return; const t = this.now(); this.noise(t, 0.2, 0.4, 2000, 'highpass'); this.osc('square', 180, t, 0.25, 0.3); this.osc('sine', 880, t + 0.15, 0.3, 0.15); }
  playShutter() { if (this.ctx) { this.noise(this.now(), 1.2, 0.35, 400); this.osc('sawtooth', 55, this.now(), 1.0, 0.2); } }
  playPowerDown() { if (!this.ctx) return; const t = this.now(); const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.9); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1); }
  playFlash() { if (this.ctx) this.noise(this.now(), 0.15, 0.3, 5000, 'highpass'); }
  playAlarm() { if (!this.ctx) return; const t = this.now(); for (let i = 0; i < 4; i++) { this.osc('square', 720, t + i * 0.5, 0.22, 0.12); this.osc('square', 540, t + i * 0.5 + 0.25, 0.22, 0.12); } }
  playCapture() { if (!this.ctx) return; const t = this.now(); this.noise(t, 0.5, 0.6, 1200); [110, 116, 220, 233].forEach(f => this.osc('sawtooth', f, t, 1.0, 0.2)); }
  playClear() { if (!this.ctx) return; const t = this.now(); [523, 659, 784].forEach((f, i) => this.osc('sine', f, t + i * 0.16, 0.4, 0.2)); }
  // ---- Chase BGM (all synthesised, no assets) ----
  // Discovery sting: a ~1s dissonant cluster hit + rising sweep, fired once at
  // the moment the enemy enters CHASE/FRENZY so "spotted" reads instantly.
  playSting() {
    if (!this.ctx) return; const t = this.now();
    [98, 103.83, 196, 207.65].forEach(f => this.osc('sawtooth', f, t, 0.7, 0.13)); // G2/Ab2 minor-2nd cluster
    this.noise(t, 0.3, 0.22, 3000, 'highpass');
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.55);
    f.type = 'lowpass'; f.frequency.value = 2400;
    g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.85);
  }
  // Tense loop that runs only while the enemy hunts (CHASE/FRENZY, kept low in
  // SEARCH). Layers: detuned low drone (A minor) through an intensity-driven
  // lowpass, a scheduled pulse pattern whose rate/brightness follow intensity,
  // and a quiet high tremolo shimmer that only emerges at high intensity.
  // Pulses are scheduled from updateChaseBGM(), which the main loop calls only
  // in the 'playing' state, so pausing (ctx.suspend) freezes the whole loop.
  startChaseBGM() {
    if (!this.ctx || this.chase) return;
    const ctx = this.ctx, t = this.now();
    const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(this.master);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 220; filter.Q.value = 0.7; filter.connect(gain);
    const droneGain = ctx.createGain(); droneGain.gain.value = 0.55; droneGain.connect(filter);
    const oscs = [];
    const mkDrone = (type, freq, g) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; const og = ctx.createGain(); og.gain.value = g; o.connect(og); og.connect(droneGain); o.start(); oscs.push(o); };
    mkDrone('sine', 55, 0.9);         // A1 root
    mkDrone('sine', 55.4, 0.55);      // detuned root -> slow beating
    mkDrone('triangle', 82.41, 0.4);  // E2 fifth
    mkDrone('sine', 110, 0.16);       // A2 body
    const tremLevel = ctx.createGain(); tremLevel.gain.value = 0; tremLevel.connect(this.master);
    const tremDepth = ctx.createGain(); tremDepth.gain.value = 0.5; tremDepth.connect(tremLevel);
    [1174.66, 1244.51].forEach(fr => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr; const og = ctx.createGain(); og.gain.value = 0.5; o.connect(og); og.connect(tremDepth); o.start(); oscs.push(o); });
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 5.6;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.5; lfo.connect(lfoGain); lfoGain.connect(tremDepth.gain); lfo.start(); oscs.push(lfo);
    this.chase = { gain, filter, tremLevel, oscs, intensity: 0, nextPulse: t + 0.1, pulseCount: 0 };
  }
  updateChaseBGM(dt, intensity) {
    if (!this.ctx || !this.chase || this.ctx.state !== 'running') return;
    const c = this.chase, t = this.now();
    const target = Math.max(0, Math.min(1, intensity));
    c.intensity += (target - c.intensity) * Math.min(1, dt * 2.5 + 0.02);
    const i = c.intensity;
    c.gain.gain.setTargetAtTime(0.05 + i * 0.17, t, 0.25);
    c.filter.frequency.setTargetAtTime(220 + i * 1150, t, 0.25);
    c.tremLevel.gain.setTargetAtTime(i * i * 0.05, t, 0.3);
    const interval = 0.52 - i * 0.26; // pulse quickens 0.52s -> 0.26s with intensity
    if (c.nextPulse < t) c.nextPulse = t + 0.05;
    while (c.nextPulse < t + 0.18) { this._chasePulse(c, c.nextPulse, i, c.pulseCount); c.nextPulse += interval; c.pulseCount++; }
  }
  _chasePulse(c, t, intensity, count) {
    const notes = [110, 130.81, 110, 155.56]; // A2 / C3 / A2 / Eb3 (minor)
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = notes[count % notes.length];
    const peak = 0.05 + intensity * 0.16;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    o.connect(g); g.connect(c.filter); o.start(t); o.stop(t + 0.24);
    if (count % 4 === 0) { // low thump on the bar head
      const b = this.ctx.createOscillator(), bg = this.ctx.createGain();
      b.type = 'sine'; b.frequency.value = 55;
      bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.16 + intensity * 0.14, t + 0.015); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      b.connect(bg); bg.connect(c.filter); b.start(t); b.stop(t + 0.35);
    }
  }
  stopChaseBGM(fade = 2) {
    if (!this.ctx || !this.chase) return;
    const c = this.chase; this.chase = null;
    const t = this.now(), f = Math.max(0.05, fade);
    c.gain.gain.cancelScheduledValues(t); c.gain.gain.setValueAtTime(c.gain.gain.value, t); c.gain.gain.linearRampToValueAtTime(0.0001, t + f);
    c.tremLevel.gain.cancelScheduledValues(t); c.tremLevel.gain.setValueAtTime(c.tremLevel.gain.value, t); c.tremLevel.gain.linearRampToValueAtTime(0.0001, t + f);
    setTimeout(() => { for (const o of c.oscs) { try { o.stop(); } catch (e) {} } try { c.gain.disconnect(); c.tremLevel.disconnect(); } catch (e) {} }, (f + 0.3) * 1000);
  }
  chaseBGMActive() { return !!this.chase; }
  cutAll() { if (this.master && this.ctx) { this.master.gain.cancelScheduledValues(this.now()); this.master.gain.setValueAtTime(0.0001, this.now()); if (this._cutRestoreTimer) clearTimeout(this._cutRestoreTimer); this._cutRestoreTimer = setTimeout(() => { if (this.master) this.master.gain.value = 0.8; }, 600); } }
  // positional helpers using PannerNode
  makePanner(pos, ref = 6, max = 45) {
    const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.maxDistance = max; p.positionX.value = pos.x; p.positionY.value = pos.y || 1.5; p.positionZ.value = pos.z; p.connect(this.master); return p;
  }
  setListener(pos, yaw) {
    if (!this.ctx) return; const l = this.ctx.listener; const t = this.now();
    if (l.positionX) { l.positionX.setValueAtTime(pos.x, t); l.positionY.setValueAtTime(pos.y, t); l.positionZ.setValueAtTime(pos.z, t); l.forwardX.setValueAtTime(-Math.sin(yaw), t); l.forwardZ.setValueAtTime(-Math.cos(yaw), t); l.forwardY.setValueAtTime(0, t); l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t); }
  }
  startFreezer(positions) {
    if (!this.ctx || this.freezerNodes.length) return;
    for (const pos of positions) {
      const p = this.makePanner(pos, 6, 45); const g = this.ctx.createGain(); g.gain.value = 0.12; g.connect(p);
      [60, 120].forEach(f => { const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(); });
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; const ng = this.ctx.createGain(); ng.gain.value = 0.3; s.connect(f); f.connect(ng); ng.connect(g); s.start();
      this.freezerNodes.push({ p, g });
    }
  }
  startCart() {
    if (!this.ctx || this.cartNodes) return;
    const p = this.makePanner({ x: 0, y: 1, z: 0 }, 4, 45); const g = this.ctx.createGain(); g.gain.value = 0.0; g.connect(p);
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; s.connect(f); f.connect(g); s.start();
    this.cartNodes = { panner: p, gain: g, source: s };
    this.cartSqueakTimer = 0;
  }
  updateCart(pos, state, dt) {
    if (!this.cartNodes || !this.ctx) return;
    const t = this.now(); this.cartNodes.panner.positionX.setValueAtTime(pos.x, t); this.cartNodes.panner.positionY.setValueAtTime(1, t); this.cartNodes.panner.positionZ.setValueAtTime(pos.z, t);
    let vol = 0.14, rate = 1;
    if (state === 'PATROL') { vol = 0.12; rate = 0.8; } else if (state === 'ALERT' || state === 'INACTIVE') { vol = 0; rate = 0; }
    else if (state === 'CHASE' || state === 'FRENZY') { vol = 0.22; rate = 2.2; } else if (state === 'SEARCH') { vol = 0.05; rate = 0.4; }
    this.cartNodes.gain.gain.setTargetAtTime(vol, t, 0.1); if (rate) this.cartNodes.source.playbackRate.setTargetAtTime(rate, t, 0.1);
    this.cartSqueakTimer = (this.cartSqueakTimer || 0) - dt;
    if (vol > 0 && this.cartSqueakTimer <= 0) { this.osc('sine', 3200, t, 0.06, 0.04, this.cartNodes.panner); this.cartSqueakTimer = 1.5 / (rate || 1); }
  }
  updateHeartbeat(dt, threat) {
    if (!this.ctx || threat <= 0) return;
    this.heartbeatTimer -= dt;
    const interval = 1.1 - threat * (1.1 - 0.45);
    if (this.heartbeatTimer <= 0) {
      const t = this.now(); this.osc('sine', 50, t, 0.14, 0.5); this.osc('sine', 50, t + 0.18, 0.12, 0.35);
      if (threat > 0.7) this.noise(t, 0.08, 0.12, 4000, 'highpass');
      this.heartbeatTimer = interval;
    }
  }
  updateLeak(dist) { /* leak crackle handled by proximity check in main via occasional call */ if (this.ctx && dist < 8 && Math.random() < 0.02) this.noise(this.now(), 0.05, 0.08 * (1 - dist / 8), 3000, 'highpass'); }
}
