export class UIManager {
  constructor() {
    this.el = (id) => document.getElementById(id);
    this.title = this.el('title-screen'); this.pause = this.el('pause-screen'); this.result = this.el('result-screen'); this.clearScreen = this.el('clear-screen');
    this.hud = this.el('hud'); this.timer = this.el('hud-timer'); this.power = this.el('hud-power');
    this.stamina = this.el('stamina-fill'); this.staminaWrap = this.el('stamina-wrap');
    this.interact = this.el('interact-prompt'); this.interactRing = this.el('interact-ring');
    this.centerDot = this.el('center-dot'); this.threatText = this.el('hud-threat');
    this.resultTitle = this.el('result-title'); this.resultStats = this.el('result-stats');
    this.captureOverlay = this.el('capture-overlay'); this.noiseCanvas = this.el('noise-canvas');
    this.touchUI = this.el('touch-ui'); this.btnSonar = this.el('btn-sonar');
    this.intro = this.el('intro-screen'); this.introText = this.el('intro-text');
    this.touchEnabled = false;
    this.startNoise();
  }
  setTouchEnabled(v) { this.touchEnabled = !!v; if (!v && this.touchUI) this.touchUI.style.display = 'none'; }
  showTouchUI() { if (this.touchEnabled && this.touchUI) this.touchUI.style.display = 'block'; }
  hideTouchUI() { if (this.touchUI) this.touchUI.style.display = 'none'; }
  setSonarReady(ready) { if (this.btnSonar) this.btnSonar.classList.toggle('cooldown', !ready); }
  startNoise() {
    if (!this.noiseCanvas) return; const g = this.noiseCanvas.getContext('2d'); this.noiseCanvas.width = 160; this.noiseCanvas.height = 90;
    this._noiseTimer = setInterval(() => {
      if (this.noiseCanvas.style.display === 'none' && !this.capturing) return;
      const img = g.createImageData(160, 90); for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i+1] = img.data[i+2] = v; img.data[i+3] = 255; } g.putImageData(img, 0, 0);
    }, 50);
  }
  show(screen) { [this.title, this.pause, this.result, this.clearScreen].forEach(s => { if (s) s.style.display = 'none'; }); if (screen) screen.style.display = 'flex'; if (this.hud) this.hud.style.display = screen ? 'none' : 'block'; this.hideTouchUI(); }
  showHUD() { [this.title, this.pause, this.result, this.clearScreen].forEach(s => { if (s) s.style.display = 'none'; }); if (this.hud) this.hud.style.display = 'block'; this.showTouchUI(); }
  showIntro(text) {
    [this.title, this.pause, this.result, this.clearScreen].forEach(s => { if (s) s.style.display = 'none'; });
    if (this.hud) this.hud.style.display = 'none';
    this.hideTouchUI();
    if (this.introText) { this.introText.classList.remove('fade'); this.introText.textContent = text; }
    if (this.intro) this.intro.style.display = 'flex';
  }
  setIntroText(text, done) {
    if (!this.introText) { if (done) done(); return; }
    this.introText.classList.add('fade');
    setTimeout(() => {
      this.introText.textContent = text;
      this.introText.classList.remove('fade');
      setTimeout(() => { if (done) done(); }, 320);
    }, 320);
  }
  hideIntro() { if (this.intro) this.intro.style.display = 'none'; }
  setThreat(v) { document.documentElement.style.setProperty('--threat', v.toFixed(3)); }
  setHiding(h) { document.body.classList.toggle('hiding', !!h); }
  updateHUD({ elapsed, power, stamina, threat, exitOpen }) {
    if (this.timer) { const m = Math.floor(elapsed / 60), s = Math.floor(elapsed % 60); this.timer.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`; }
    if (this.power) { this.power.textContent = exitOpen ? 'EXIT OPEN' : `POWER: ${power} / 3`; this.power.classList.toggle('exit-open', !!exitOpen); }
    if (this.staminaWrap) { this.staminaWrap.style.opacity = stamina < 100 ? '1' : '0'; if (this.stamina) this.stamina.style.width = stamina + '%'; }
    this.setThreat(threat);
  }
  showInteract(ratio) { if (!this.interact) return; this.interact.style.display = 'block'; if (this.interactRing) this.interactRing.style.setProperty('--hold', ratio); if (this.interactRing) this.interactRing.style.background = `conic-gradient(#0fc ${ratio*360}deg, rgba(255,255,255,0.15) ${ratio*360}deg)`; }
  hideInteract() { if (this.interact) this.interact.style.display = 'none'; }
  showCapture() { this.capturing = true; this.hideTouchUI(); if (this.captureOverlay) { this.captureOverlay.style.display = 'flex'; } if (this.noiseCanvas) this.noiseCanvas.style.display = 'block'; }
  setCapturePhase(phase) { if (this.el('signal-lost')) this.el('signal-lost').style.display = phase >= 2 ? 'block' : 'none'; if (this.noiseCanvas) this.noiseCanvas.style.opacity = phase === 1 ? '1' : phase >= 2 ? '0' : '0.4'; }
  hideCapture() { this.capturing = false; if (this.captureOverlay) this.captureOverlay.style.display = 'none'; if (this.noiseCanvas) this.noiseCanvas.style.display = 'none'; }
  showResult(stats, cleared) {
    this.show(cleared ? this.clearScreen : this.result);
    const txt = `TIME ${stats.time}  /  POWER ${stats.power} / 3  /  SONAR ${stats.sonarCount}`;
    if (cleared) { const e = this.el('clear-stats'); if (e) e.textContent = txt; } else if (this.resultStats) this.resultStats.textContent = txt;
    if (!cleared && this.resultTitle) this.resultTitle.textContent = 'SIGNAL LOST';
  }
}
