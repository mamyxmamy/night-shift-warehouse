export class AudioEngine {
  constructor() { this.ctx = null; this.master = null; this.masterVolume = 0.8; this.enabled = false; this.heartbeatTimer = 0; this.noiseBuf = null; this.cartNodes = null; this.freezerNodes = []; this.cartRate = 0; this.chase = null; this.intro = null; }
  init() {
    if (this.ctx) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.masterVolume; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2; this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.enabled = true;
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  setMasterVolume(v) { this.masterVolume = Math.max(0, Math.min(1, v)); if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterVolume, this.now(), 0.04); }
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
  // ---- Full Jumpscare Audio (explosive sub-drop + shrieking dissonant cluster + metallic tear) ----
  playJumpscare() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    // 1. Massive sub-bass impact drop
    const sub = ctx.createOscillator(), subG = ctx.createGain();
    sub.type = 'sine'; sub.frequency.setValueAtTime(145, t); sub.frequency.exponentialRampToValueAtTime(26, t + 0.55);
    subG.gain.setValueAtTime(0.85, t); subG.gain.exponentialRampToValueAtTime(0.0001, t + 0.68);
    sub.connect(subG); subG.connect(this.master); sub.start(t); sub.stop(t + 0.72);
    // 2. Harsh distorted scream cluster (minor 2nd & tritone screech)
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1650, t); bp.frequency.exponentialRampToValueAtTime(720, t + 0.62); bp.Q.value = 1.6;
    bp.connect(this.master);
    [293.66, 311.13, 415.30, 587.33, 622.25, 1174.66, 1244.51].forEach((f, idx) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = idx % 2 === 0 ? 'sawtooth' : 'square';
      o.frequency.setValueAtTime(f * (1 + (Math.random() - 0.5) * 0.04), t);
      o.frequency.exponentialRampToValueAtTime(f * (idx < 3 ? 0.65 : 1.18), t + 0.62);
      g.gain.setValueAtTime(idx < 3 ? 0.16 : 0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      o.connect(g); g.connect(bp); o.start(t); o.stop(t + 0.68);
    });
    // 3. Piercing white-noise shriek + metallic crash
    this.noise(t, 0.62, 0.58, 2200, 'bandpass');
    this.noise(t, 0.28, 0.45, 3600, 'highpass');
  }
  // ---- Short Mini-Jumpscare Stinger (for 2nd breaker flash & close-range sonar reveal) ----
  playMiniScare() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const sub = ctx.createOscillator(), subG = ctx.createGain();
    sub.type = 'sine'; sub.frequency.setValueAtTime(115, t); sub.frequency.exponentialRampToValueAtTime(34, t + 0.24);
    subG.gain.setValueAtTime(0.55, t); subG.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    sub.connect(subG); subG.connect(this.master); sub.start(t); sub.stop(t + 0.3);
    [466.16, 493.88, 932.33, 1396.91].forEach(f => this.osc('sawtooth', f, t, 0.22, 0.11));
    this.noise(t, 0.20, 0.34, 2800, 'bandpass');
  }
  // ---- Enemy ALERT sound (abrupt cart brake screech + guttural inhale from enemy position) ----
  playEnemyAlert() {
    if (!this.ctx) return;
    const t = this.now(), dest = this.cartNodes ? this.cartNodes.panner : this.master;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(1150, t + 0.18);
    g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.25);
    this.noise(t + 0.05, 0.35, 0.22, 650, 'bandpass', dest);
    this.playJointCrack(dest, t + 0.08);
  }
  // ---- Wet bone/neck-snap & insectoid joint clicks ----
  playJointCrack(dest, t0) {
    if (!this.ctx) return;
    const t = t0 || this.now();
    const out = dest || this.master;
    [0, 0.045, 0.085, 0.14].forEach((dt, idx) => {
      const f = 1400 + Math.random() * 1400 - idx * 180;
      this.noise(t + dt, 0.025, 0.28 - idx * 0.04, f, 'bandpass', out);
      this.osc('triangle', 420 + Math.random() * 260, t + dt, 0.03, 0.16, out);
    });
  }
  // ---- High-Rack Watcher wet chittering retreat from above ----
  playWatcherRetreat(pos) {
    if (!this.ctx) return;
    const t = this.now();
    const p = this.makePanner(pos, 5, 35);
    for (let i = 0; i < 7; i++) {
      const dt = i * 0.052;
      this.noise(t + dt, 0.03, 0.32, 2200 + (i % 3) * 700, 'bandpass', p);
      this.osc('sawtooth', 950 + Math.random() * 600, t + dt, 0.035, 0.11, p);
    }
    this.playJointCrack(p, t);
    setTimeout(() => { try { p.disconnect(); } catch (e) {} }, 1200);
  }
  // ---- Binaural "Right Behind Your Ear" Wet Raspy Breath / Whisper ----
  playEarWhisper(side = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    const pan = side || (Math.random() < 0.5 ? -0.94 : 0.94);
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const dest = panner || this.master;
    if (panner) { panner.pan.value = pan; panner.connect(this.master); }
    // Wet raspy inhale + shaky exhale right next to the ear
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 4.2;
    bp.frequency.setValueAtTime(1150, t);
    bp.frequency.linearRampToValueAtTime(1650, t + 0.55);
    bp.frequency.linearRampToValueAtTime(780, t + 1.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.35);
    g.gain.linearRampToValueAtTime(0.06, t + 0.7);
    g.gain.linearRampToValueAtTime(0.20, t + 0.95);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.55);
    s.connect(bp); bp.connect(g); g.connect(dest);
    s.start(t); s.stop(t + 1.65);
    // Faint guttural vocal-fry undertone
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(64, t + 0.15); o.frequency.linearRampToValueAtTime(48, t + 1.3);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    og.gain.setValueAtTime(0.0001, t + 0.15); og.gain.linearRampToValueAtTime(0.07, t + 0.45); og.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(lp); lp.connect(og); og.connect(dest); o.start(t + 0.15); o.stop(t + 1.45);
    if (panner) setTimeout(() => { try { panner.disconnect(); } catch (e) {} }, 2000);
  }
  // ---- Distorted Supermarket Closing PA Chime (tape-melt pitch sag into tritone + static) ----
  playDistortedChime() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.now();
    // PA speaker bandpass + cavern echo
    const paBP = ctx.createBiquadFilter(); paBP.type = 'bandpass'; paBP.frequency.value = 1150; paBP.Q.value = 1.4;
    const delay = ctx.createDelay(1.0); delay.delayTime.value = 0.28;
    const fb = ctx.createGain(); fb.gain.value = 0.48;
    paBP.connect(this.master); paBP.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(this.master);
    // PA mic click + static hiss
    this.noise(t, 0.08, 0.18, 2200, 'highpass', paBP);
    this.noise(t + 0.05, 3.6, 0.055, 1600, 'bandpass', paBP);
    // 4-note closing chime: E5 -> C5 -> D5 (sags flat) -> G4 (melts down into sickly dissonant droop)
    const notes = [
      { f0: 659.25, f1: 655.0, at: 0.25, dur: 0.65 },
      { f0: 523.25, f1: 515.0, at: 0.90, dur: 0.65 },
      { f0: 587.33, f1: 538.0, at: 1.55, dur: 0.78 },
      { f0: 392.00, f1: 277.18, at: 2.32, dur: 1.35 },
    ];
    for (const n of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(n.f0, t + n.at);
      o.frequency.exponentialRampToValueAtTime(n.f1, t + n.at + n.dur);
      g.gain.setValueAtTime(0.0001, t + n.at);
      g.gain.linearRampToValueAtTime(0.22, t + n.at + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.at + n.dur);
      o.connect(g); g.connect(paBP); o.start(t + n.at); o.stop(t + n.at + n.dur + 0.05);
    }
    setTimeout(() => { try { paBP.disconnect(); delay.disconnect(); } catch (e) {} }, 5200);
  }
  // ---- Distant Box Collapse in another aisle ----
  playDistantCrash(pos) {
    if (!this.ctx) return;
    const t = this.now(), p = this.makePanner(pos, 7, 50);
    this.noise(t, 0.45, 0.42, 650, 'lowpass', p);
    this.noise(t + 0.12, 0.35, 0.28, 1200, 'bandpass', p);
    this.osc('sine', 75, t, 0.35, 0.35, p);
    setTimeout(() => { try { p.disconnect(); } catch (e) {} }, 1200);
  }
  // ---- Shaky Relief Exhale after surviving a close call while hiding ----
  playReliefExhale() {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.95, 0.14, 720, 'bandpass');
  }
  playClear() { if (!this.ctx) return; const t = this.now(); [523, 659, 784].forEach((f, i) => this.osc('sine', f, t + i * 0.16, 0.4, 0.2)); }
  // ---- Unsettling Intro BGM (procedural ambient drone + hollow wind + haunting notes) ----
  startIntroBGM() {
    if (!this.ctx || this.intro) return;
    const ctx = this.ctx, t = this.now();
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.28, t + 2.2);
    out.connect(this.master);

    const nodes = [];
    // 1. Deep detuned sub-bass / minor-2nd warehouse drone
    const droneLP = ctx.createBiquadFilter();
    droneLP.type = 'lowpass'; droneLP.frequency.value = 135; droneLP.Q.value = 1.2;
    droneLP.connect(out);
    const droneLfo = ctx.createOscillator(); droneLfo.type = 'sine'; droneLfo.frequency.value = 0.11;
    const droneLfoG = ctx.createGain(); droneLfoG.gain.value = 45;
    droneLfo.connect(droneLfoG); droneLfoG.connect(droneLP.frequency); droneLfo.start(); nodes.push(droneLfo);

    const addDrone = (type, freq, gVal) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = freq; og.gain.value = gVal;
      o.connect(og); og.connect(droneLP); o.start(); nodes.push(o);
      return og;
    };
    addDrone('sine', 36.71, 0.55);      // D1 root
    addDrone('sine', 37.18, 0.40);      // detuned D1 -> slow unsettling beating
    const dissGain = addDrone('sine', 38.89, 0.10); // Eb1 minor-2nd dread (rises with tension)
    addDrone('triangle', 73.42, 0.12);  // D2 body

    // 2. Hollow cavernous metallic air / refrigeration wind
    const windSrc = ctx.createBufferSource(); windSrc.buffer = this.noiseBuf; windSrc.loop = true;
    const windBP = ctx.createBiquadFilter(); windBP.type = 'bandpass'; windBP.frequency.value = 420; windBP.Q.value = 5.5;
    const windGain = ctx.createGain(); windGain.gain.value = 0.12;
    windSrc.connect(windBP); windBP.connect(windGain); windGain.connect(out); windSrc.start(); nodes.push(windSrc);
    const windLfo = ctx.createOscillator(); windLfo.type = 'sine'; windLfo.frequency.value = 0.07;
    const windLfoG = ctx.createGain(); windLfoG.gain.value = 130;
    windLfo.connect(windLfoG); windLfoG.connect(windBP.frequency); windLfo.start(); nodes.push(windLfo);

    // 3. Faint electrical tinnitus hum (rises as intro approaches the blackout)
    const tinnitusGain = ctx.createGain(); tinnitusGain.gain.value = 0.0001; tinnitusGain.connect(out);
    [1860, 1865.5].forEach(fr => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = fr; og.gain.value = 0.5;
      o.connect(og); og.connect(tinnitusGain); o.start(); nodes.push(o);
    });

    // 4. Dark echo bus for sparse lonely chimes
    const delay = ctx.createDelay(1.2); delay.delayTime.value = 0.43;
    const fb = ctx.createGain(); fb.gain.value = 0.56;
    const echoLP = ctx.createBiquadFilter(); echoLP.type = 'lowpass'; echoLP.frequency.value = 1050;
    const echoOut = ctx.createGain(); echoOut.gain.value = 0.36;
    delay.connect(echoLP); echoLP.connect(fb); fb.connect(delay); echoLP.connect(echoOut); echoOut.connect(out);

    const state = { out, droneLP, dissGain, tinnitusGain, delay, nodes, timer: null, stopped: false, step: 0 };
    this.intro = state;

    const scale = [587.33, 622.25, 698.46, 830.61, 440.00, 554.37, 622.25, 415.30]; // D5, Eb5, F5, Ab5, A4, C#5, Eb5, Ab4
    const scheduleNote = () => {
      if (state.stopped || this.intro !== state || !this.ctx) return;
      if (this.ctx.state === 'running') {
        const now = this.now();
        const base = scale[state.step % scale.length];
        state.step++;
        const detune = (Math.random() - 0.5) * 9; // slight eerie detune
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = Math.random() < 0.65 ? 'sine' : 'triangle';
        o.frequency.setValueAtTime(base + detune, now);
        o.frequency.linearRampToValueAtTime(base + detune - 4, now + 2.4);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.085, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
        o.connect(g); g.connect(out); g.connect(delay);
        o.start(now); o.stop(now + 2.6);
      }
      state.timer = setTimeout(scheduleNote, 2600 + Math.random() * 1900);
    };
    state.timer = setTimeout(scheduleNote, 1300);
  }
  setIntroTension(ratio = 0) {
    if (!this.ctx || !this.intro) return;
    const r = Math.max(0, Math.min(1, ratio)), t = this.now();
    this.intro.droneLP.frequency.setTargetAtTime(135 + r * 140, t, 0.5);
    this.intro.dissGain.gain.setTargetAtTime(0.10 + r * 0.24, t, 0.5);
    this.intro.tinnitusGain.gain.setTargetAtTime(0.0001 + r * r * 0.022, t, 0.6);
  }
  playIntroAdvance() {
    if (!this.ctx) return;
    const t = this.now();
    this.osc('sine', 78, t, 0.22, 0.09);
    this.noise(t, 0.05, 0.04, 2400, 'bandpass');
  }
  stopIntroBGM(fade = 0.7) {
    if (!this.ctx || !this.intro) return;
    const s = this.intro; this.intro = null;
    s.stopped = true;
    if (s.timer) { clearTimeout(s.timer); s.timer = null; }
    const t = this.now(), f = Math.max(0.05, fade);
    s.out.gain.cancelScheduledValues(t);
    s.out.gain.setValueAtTime(Math.max(0.0001, s.out.gain.value), t);
    s.out.gain.linearRampToValueAtTime(0.0001, t + f);
    setTimeout(() => {
      for (const n of s.nodes) { try { n.stop(); } catch (e) {} }
      try { s.out.disconnect(); s.delay.disconnect(); } catch (e) {}
    }, (f + 0.25) * 1000);
  }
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
  startChaseBGM() {
    if (!this.ctx || this.chase) return;
    const ctx = this.ctx, t = this.now();
    const gain = ctx.createGain(); gain.gain.value = 0; gain.connect(this.master);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 220; filter.Q.value = 0.7; filter.connect(gain);
    const droneGain = ctx.createGain(); droneGain.gain.value = 0.55; droneGain.connect(filter);
    const oscs = [];
    const mkDrone = (type, freq, g) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; const og = ctx.createGain(); og.gain.value = g; o.connect(og); og.connect(droneGain); o.start(); oscs.push(o); };
    mkDrone('sine', 55, 0.9);
    mkDrone('sine', 55.4, 0.55);
    mkDrone('triangle', 82.41, 0.4);
    mkDrone('sine', 110, 0.16);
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
    const interval = 0.52 - i * 0.26;
    if (c.nextPulse < t) c.nextPulse = t + 0.05;
    while (c.nextPulse < t + 0.18) { this._chasePulse(c, c.nextPulse, i, c.pulseCount); c.nextPulse += interval; c.pulseCount++; }
  }
  _chasePulse(c, t, intensity, count) {
    const notes = [110, 130.81, 110, 155.56];
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = notes[count % notes.length];
    const peak = 0.05 + intensity * 0.16;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    o.connect(g); g.connect(c.filter); o.start(t); o.stop(t + 0.24);
    if (count % 4 === 0) {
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
  cutAll() { if (this.master && this.ctx) { this.master.gain.cancelScheduledValues(this.now()); this.master.gain.setValueAtTime(0.0001, this.now()); if (this._cutRestoreTimer) clearTimeout(this._cutRestoreTimer); this._cutRestoreTimer = setTimeout(() => { if (this.master) this.master.gain.value = this.masterVolume; }, 600); } }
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
    // Eerie positional monster vocalization (low raspy groan / jaw-click)
    this.cartVoiceTimer = (this.cartVoiceTimer || 2.5) - dt;
    if (vol > 0 && this.cartVoiceTimer <= 0) {
      const hot = state === 'CHASE' || state === 'FRENZY';
      const baseF = hot ? (130 + Math.random() * 65) : (78 + Math.random() * 28);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(baseF, t);
      o.frequency.linearRampToValueAtTime(baseF * (hot ? 0.72 : 0.86), t + (hot ? 0.42 : 0.65));
      f.type = 'bandpass'; f.frequency.value = hot ? 520 : 280; f.Q.value = 3.2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(hot ? 0.16 : 0.075, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (hot ? 0.45 : 0.68));
      o.connect(f); f.connect(g); g.connect(this.cartNodes.panner);
      o.start(t); o.stop(t + 0.72);
      this.cartVoiceTimer = hot ? (1.1 + Math.random() * 1.1) : (3.8 + Math.random() * 3.5);
    }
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
  playWallBump(type, running) {
    if (!this.ctx) return;
    const t = this.now();
    if (running) {
      // Loud sprint crash into rack/wall (alerts nearby monsters!)
      this.noise(t, 0.36, 0.52, 950, 'bandpass');
      this.osc('sawtooth', 165, t, 0.28, 0.26);
      this.osc('triangle', 480, t, 0.20, 0.18);
      return;
    }
    if (type === 'R') {
      // Steel rack clank + cardboard rustle
      this.osc('triangle', 320 + Math.random() * 80, t, 0.09, 0.14);
      this.noise(t + 0.02, 0.12, 0.12, 1200, 'bandpass');
    } else if (type === 'H') {
      // Low steel beam bonk (hint to crouch)
      this.osc('sine', 240, t, 0.11, 0.16);
      this.osc('triangle', 520, t, 0.06, 0.10);
    } else {
      // Concrete wall dull thud
      this.osc('sine', 85, t, 0.10, 0.16);
      this.noise(t, 0.07, 0.10, 320, 'lowpass');
    }
  }
  playCrawlerDrag(pos) {
    if (!this.ctx) return;
    const t = this.now(), p = this.makePanner(pos, 3, 28);
    this.noise(t, 0.22, 0.24, 1500, 'bandpass', p);
    this.osc('triangle', 220 + Math.random() * 120, t, 0.05, 0.06, p);
    setTimeout(() => { try { p.disconnect(); } catch (e) {} }, 600);
  }
  playGiantStep(pos) {
    if (!this.ctx) return;
    const t = this.now(), p = this.makePanner(pos, 8, 55);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(68, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.32);
    g.gain.setValueAtTime(0.62, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    o.connect(g); g.connect(p); o.start(t); o.stop(t + 0.4);
    this.noise(t, 0.18, 0.24, 240, 'lowpass', p);
    setTimeout(() => { try { p.disconnect(); } catch (e) {} }, 900);
  }
  updateLeak(dist, pos) {
    if (!this.ctx || dist > 14 || Math.random() >= 0.032) return;
    const t = this.now();
    const vol = 0.14 * (1 - dist / 14);
    if (pos) {
      const p = this.makePanner(pos, 4, 18);
      this.noise(t, 0.07, vol, 3200, 'highpass', p);
      this.osc('sawtooth', 120, t, 0.04, vol * 0.35, p);
      setTimeout(() => { try { p.disconnect(); } catch (e) {} }, 300);
    } else {
      this.noise(t, 0.06, vol, 3200, 'highpass');
    }
  }
}
