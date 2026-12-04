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
    this.titleBg = this.el('title-bg-canvas'); this.titleClock = this.el('title-clock');
    this.scareCanvas = this.el('jumpscare-canvas'); this._scareRaf = 0; this._scareStart = 0; this._scareMode = null; this._scareDur = 0;
    this.paToast = this.el('pa-toast'); this._paTimer = null; this.hidePrompt = this.el('hide-prompt');
    this.touchEnabled = false;
    this._titleRaf = 0; this._titleSec = 10 * 60 + 4; this._titleClockTimer = null;
    this.startNoise();
    this.startTitleScene();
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
  // ---- Animated eerie CCTV warehouse feed behind the title screen ----
  startTitleScene() {
    if (!this.titleBg || this._titleRaf) return;
    const c = this.titleBg, g = c.getContext('2d');
    const W = 480, H = 270; c.width = W; c.height = H;
    let t = 0, last = performance.now();
    let silhouetteTimer = 3.5, silhouetteDur = 0, silhouetteDepth = 0.35;

    if (!this._titleClockTimer && this.titleClock) {
      this._titleClockTimer = setInterval(() => {
        if (!this.title || this.title.style.display === 'none') return;
        this._titleSec++;
        const hh = Math.floor(this._titleSec / 3600) % 24;
        const mm = Math.floor((this._titleSec % 3600) / 60);
        const ss = this._titleSec % 60;
        const glitch = Math.random() < 0.08;
        this.titleClock.textContent = glitch
          ? `00:10:${Math.floor(Math.random() * 9)}?`
          : `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
      }, 1000);
    }

    const draw = (now) => {
      if (!this.title || this.title.style.display === 'none') { this._titleRaf = 0; return; }
      this._titleRaf = requestAnimationFrame(draw);
      const dt = Math.min((now - last) / 1000, 0.1); last = now; t += dt;

      // Erratic dying fluorescent light flicker
      const flickWave = Math.sin(t * 2.1) * Math.sin(t * 13.7);
      const burst = Math.random() < 0.025 ? 0.55 : 0;
      const light = Math.max(0.05, Math.min(0.85, (flickWave > 0.72 ? 0.38 : 0.09) + burst));

      // Stalker silhouette timing (appears briefly in the aisle then vanishes)
      if (silhouetteDur > 0) {
        silhouetteDur -= dt;
      } else {
        silhouetteTimer -= dt;
        if (silhouetteTimer <= 0) {
          silhouetteDur = 0.45 + Math.random() * 0.9;
          silhouetteTimer = 4.2 + Math.random() * 5.0;
          silhouetteDepth = Math.random() < 0.35 ? 0.62 : 0.34; // occasionally much closer
        }
      }

      // Base dark concrete tone
      g.fillStyle = `rgb(${Math.floor(3 + light * 7)},${Math.floor(5 + light * 12)},${Math.floor(6 + light * 11)})`;
      g.fillRect(0, 0, W, H);

      const vx = W * 0.5 + Math.sin(t * 0.35) * 6;
      const vy = H * 0.47 + Math.cos(t * 0.28) * 3;

      // Dying overhead ceiling lamp glow
      const lampGrad = g.createRadialGradient(vx, vy - 55, 2, vx, vy - 35, 190);
      lampGrad.addColorStop(0, `rgba(170,225,215,${(light * 0.32).toFixed(3)})`);
      lampGrad.addColorStop(0.45, `rgba(40,95,88,${(light * 0.12).toFixed(3)})`);
      lampGrad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lampGrad;
      g.fillRect(0, 0, W, H);

      // Perspective warehouse racks & floor aisle
      const sonarPhase = (t * 0.22) % 1;
      const depths = [0.08, 0.16, 0.27, 0.42, 0.62, 0.88];
      g.lineWidth = 1;
      for (const d of depths) {
        const hw = W * 0.46 * d, hh = H * 0.48 * d;
        const x1 = vx - hw, x2 = vx + hw, y1 = vy - hh, y2 = vy + hh;
        const nearSonar = Math.max(0, 1 - Math.abs(d - (1 - sonarPhase)) * 5.5);
        const alpha = 0.08 + light * 0.18 + nearSonar * 0.42;
        g.strokeStyle = nearSonar > 0.25
          ? `rgba(0,255,204,${alpha.toFixed(3)})`
          : `rgba(130,175,168,${alpha.toFixed(3)})`;
        // Left & right rack uprights + shelf tiers
        g.strokeRect(x1 - hw * 0.35, y1, hw * 0.35, hh * 2);
        g.strokeRect(x2, y1, hw * 0.35, hh * 2);
        for (let tier = 1; tier <= 2; tier++) {
          const ty = y1 + (hh * 2) * (tier / 3);
          g.beginPath();
          g.moveTo(x1 - hw * 0.35, ty); g.lineTo(x1, ty);
          g.moveTo(x2, ty); g.lineTo(x2 + hw * 0.35, ty);
          g.stroke();
        }
        // Floor aisle joints
        g.beginPath(); g.moveTo(x1, y2); g.lineTo(x2, y2); g.stroke();
      }
      // Perspective vanishing rails
      g.strokeStyle = `rgba(110,160,152,${(0.1 + light * 0.14).toFixed(3)})`;
      g.beginPath();
      g.moveTo(vx, vy); g.lineTo(0, 0);
      g.moveTo(vx, vy); g.lineTo(W, 0);
      g.moveTo(vx, vy); g.lineTo(0, H);
      g.moveTo(vx, vy); g.lineTo(W, H);
      g.stroke();

      // Creepy faceless figure + shopping cart silhouette in aisle
      if (silhouetteDur > 0) {
        const s = silhouetteDepth;
        const figH = H * 0.46 * s;
        const baseY = vy + H * 0.46 * s;
        const fx = vx + (s > 0.5 ? 8 : -5);
        const jitter = (Math.random() - 0.5) * 3;
        g.save();
        g.fillStyle = 'rgba(4,2,3,0.94)';
        g.strokeStyle = `rgba(220,30,38,${(0.32 + Math.random() * 0.35).toFixed(2)})`;
        g.lineWidth = 1.2;
        // Tall slender figure
        const headR = figH * 0.085;
        g.beginPath(); g.arc(fx + jitter, baseY - figH + headR, headR, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillRect(fx - figH * 0.09 + jitter, baseY - figH + headR * 2.1, figH * 0.18, figH * 0.44);
        g.strokeRect(fx - figH * 0.09 + jitter, baseY - figH + headR * 2.1, figH * 0.18, figH * 0.44);
        // Legs
        g.fillRect(fx - figH * 0.075 + jitter, baseY - figH * 0.38, figH * 0.055, figH * 0.38);
        g.fillRect(fx + figH * 0.02 + jitter, baseY - figH * 0.38, figH * 0.055, figH * 0.38);
        // Shopping cart frame beside/front
        const cw = figH * 0.36, ch = figH * 0.24;
        g.strokeRect(fx - cw * 0.5 + jitter, baseY - ch - figH * 0.12, cw, ch);
        g.beginPath();
        g.moveTo(fx - cw * 0.45 + jitter, baseY - figH * 0.12); g.lineTo(fx - cw * 0.45 + jitter, baseY);
        g.moveTo(fx + cw * 0.45 + jitter, baseY - figH * 0.12); g.lineTo(fx + cw * 0.45 + jitter, baseY);
        g.stroke();
        g.restore();
      }

      // Subtle VHS tracking bar & grain speckles
      const barY = (t * 36) % (H + 40) - 20;
      g.fillStyle = 'rgba(255,255,255,0.035)';
      g.fillRect(0, barY, W, 14);
      if (Math.random() < 0.12) {
        const gy = Math.random() * H;
        g.fillStyle = 'rgba(200,255,240,0.08)';
        g.fillRect(0, gy, W, 2 + Math.random() * 4);
      }
      g.fillStyle = 'rgba(220,255,245,0.06)';
      for (let i = 0; i < 65; i++) {
        g.fillRect(Math.random() * W, Math.random() * H, 2, 1);
      }
    };
    this._titleRaf = requestAnimationFrame(draw);
  }
  stopTitleScene() {
    if (this._titleRaf) { cancelAnimationFrame(this._titleRaf); this._titleRaf = 0; }
  }
  show(screen) {
    [this.title, this.pause, this.result, this.clearScreen].forEach(s => { if (s) s.style.display = 'none'; });
    if (screen) screen.style.display = 'flex';
    if (this.hud) this.hud.style.display = screen ? 'none' : 'block';
    this.hideTouchUI();
    if (screen === this.title) this.startTitleScene(); else this.stopTitleScene();
  }
  showHUD() { [this.title, this.pause, this.result, this.clearScreen].forEach(s => { if (s) s.style.display = 'none'; }); this.stopTitleScene(); if (this.hud) this.hud.style.display = 'block'; this.showTouchUI(); }
  showIntro(text) {
    [this.title, this.pause, this.result, this.clearScreen].forEach(s => { if (s) s.style.display = 'none'; });
    this.stopTitleScene();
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
  setHidePrompt(show) { if (this.hidePrompt) this.hidePrompt.style.display = show ? 'block' : 'none'; }
  showCapture() { this.capturing = true; this.hideTouchUI(); if (this.captureOverlay) { this.captureOverlay.style.display = 'flex'; } if (this.noiseCanvas) this.noiseCanvas.style.display = 'block'; }
  // ---- Full-screen Lunging Jumpscare & Mini-Scare Canvas Renderer ----
  startJumpscare() {
    if (!this.scareCanvas) return;
    this.stopJumpscare();
    this.scareCanvas.style.display = 'block';
    this.scareCanvas.style.opacity = '1';
    this._scareMode = 'full';
    this._scareStart = performance.now();
    this._scareDur = 680;
    this._runScareLoop();
  }
  triggerMiniScare(durationMs = 230) {
    if (!this.scareCanvas || this.capturing) return;
    this.stopJumpscare();
    this.scareCanvas.style.display = 'block';
    this.scareCanvas.style.opacity = '0.72';
    this._scareMode = 'mini';
    this._scareStart = performance.now();
    this._scareDur = durationMs;
    this._runScareLoop();
  }
  stopJumpscare() {
    if (this._scareRaf) { cancelAnimationFrame(this._scareRaf); this._scareRaf = 0; }
    this._scareMode = null;
    if (this.scareCanvas) { this.scareCanvas.style.display = 'none'; this.scareCanvas.style.opacity = '1'; }
  }
  _runScareLoop() {
    const c = this.scareCanvas, g = c.getContext('2d');
    const W = 320, H = 180;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const drawFace = (ox, oy, scale, tint, alpha) => {
      g.save();
      g.globalAlpha = alpha;
      g.translate(W * 0.5 + ox, H * 0.52 + oy);
      g.scale(scale, scale);
      g.rotate((Math.random() - 0.5) * 0.16);

      // Gaunt stretched pale/ashen skull
      const grad = g.createRadialGradient(0, -6, 6, 0, 0, 74);
      grad.addColorStop(0, tint === 'red' ? '#ff3a3a' : tint === 'cyan' ? '#44ffdd' : '#dcd6ce');
      grad.addColorStop(0.55, tint === 'red' ? '#66080a' : '#585250');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.beginPath(); g.ellipse(0, 0, 56, 78, 0, 0, Math.PI * 2); g.fill();

      // Deep sunken cheekbones & dark streaks
      g.fillStyle = 'rgba(4,0,2,0.72)';
      g.beginPath(); g.ellipse(-34, 10, 12, 26, 0.25, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(34, 10, 12, 26, -0.25, 0, Math.PI * 2); g.fill();

      // Wide hollow pitch-black eye sockets
      g.fillStyle = '#020001';
      g.beginPath(); g.ellipse(-21, -18, 15, 19, -0.14, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(21, -18, 15, 19, 0.14, 0, Math.PI * 2); g.fill();

      // Piercing pinpoint bloodshot/white pupils + trypophobic uneven extra micro-eyes
      const extraEyes = [[-21, -18, 4.4], [21, -18, 4.4], [-12, -28, 2.2], [29, -11, 2.0], [-28, -8, 1.8], [11, -26, 1.9]];
      for (const [ex, ey, er] of extraEyes) {
        const jx2 = (Math.random() - 0.5) * 2.2, jy2 = (Math.random() - 0.5) * 2.2;
        g.fillStyle = '#ff1818';
        g.beginPath(); g.arc(ex + jx2, ey + jy2, er, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffffff';
        g.beginPath(); g.arc(ex + jx2 * 0.5, ey + jy2 * 0.5, er * 0.4, 0, Math.PI * 2); g.fill();
      }

      // Dark blood/tear streaks from eyes
      g.fillStyle = 'rgba(28,0,4,0.85)';
      g.fillRect(-25, -2, 5, 24); g.fillRect(-18, 0, 3, 16);
      g.fillRect(20, -2, 5, 26); g.fillRect(15, 0, 3, 18);

      // Enormous gaping jagged screaming mouth
      g.fillStyle = '#030001';
      g.beginPath();
      g.moveTo(-34, 16);
      g.quadraticCurveTo(0, 4, 34, 16);
      g.quadraticCurveTo(32, 66, 0, 70);
      g.quadraticCurveTo(-32, 66, -34, 16);
      g.fill();

      // Crooked jagged teeth
      g.fillStyle = tint === 'red' ? '#ff9999' : '#c9bfb2';
      for (let i = -4; i <= 4; i++) {
        const tx = i * 6.8;
        g.beginPath();
        g.moveTo(tx - 2.6, 15 + Math.abs(i) * 0.7);
        g.lineTo(tx, 27 + (i % 2 ? 4 : 0));
        g.lineTo(tx + 2.6, 15 + Math.abs(i) * 0.7);
        g.fill();
        g.beginPath();
        g.moveTo(tx - 2.4, 62 - Math.abs(i) * 1.1);
        g.lineTo(tx + 0.5, 51 - (i % 2 ? 3 : 0));
        g.lineTo(tx + 2.4, 62 - Math.abs(i) * 1.1);
        g.fill();
      }
      g.restore();
    };

    const step = (now) => {
      if (!this._scareMode) return;
      const elapsed = now - this._scareStart;
      if (this._scareMode === 'mini' && elapsed >= this._scareDur) {
        this.stopJumpscare();
        return;
      }
      this._scareRaf = requestAnimationFrame(step);
      const p = Math.min(1, elapsed / Math.max(1, this._scareDur));

      // Background strobe (black / blood-red / brief white flash)
      const frameIdx = Math.floor(elapsed / 32);
      if (this._scareMode === 'full') {
        const invertFlash = frameIdx === 4 || frameIdx === 11;
        g.fillStyle = invertFlash ? '#e6e0dc' : frameIdx % 5 === 0 ? '#5a0006' : frameIdx % 7 === 0 ? '#1b0405' : '#020001';
        g.fillRect(0, 0, W, H);
      } else {
        g.clearRect(0, 0, W, H);
        g.fillStyle = frameIdx % 2 === 0 ? 'rgba(90,0,8,0.45)' : 'rgba(0,0,0,0.6)';
        g.fillRect(0, 0, W, H);
      }

      // Aggressive lunge scale + violent jitter
      const lunge = this._scareMode === 'full' ? (0.72 + Math.pow(p, 0.55) * 0.82) : (0.95 + p * 0.25);
      const shake = this._scareMode === 'full' ? 18 : 12;
      const jx = (Math.random() - 0.5) * shake;
      const jy = (Math.random() - 0.5) * shake;

      // RGB chromatic ghosting layers + main face
      drawFace(jx - 6, jy, lunge, 'red', 0.55);
      drawFace(jx + 5, jy - 2, lunge, 'cyan', 0.35);
      drawFace(jx, jy, lunge, 'base', this._scareMode === 'full' ? 0.96 : 0.78 * (1 - p * 0.5));

      // Horizontal VHS tear slices & noise specks
      for (let i = 0; i < 6; i++) {
        const sy = Math.floor(Math.random() * H);
        const sh = 2 + Math.floor(Math.random() * 10);
        const shift = Math.floor((Math.random() - 0.5) * 28);
        g.drawImage(c, 0, sy, W, sh, shift, sy, W, sh);
      }
      g.fillStyle = 'rgba(255,30,40,0.16)';
      for (let i = 0; i < 90; i++) g.fillRect(Math.random() * W, Math.random() * H, 3, 1);
    };
    this._scareRaf = requestAnimationFrame(step);
  }
  setCapturePhase(phase) { if (this.el('signal-lost')) this.el('signal-lost').style.display = phase >= 2 ? 'block' : 'none'; if (this.noiseCanvas) this.noiseCanvas.style.opacity = phase === 1 ? '1' : phase >= 2 ? '0' : '0.4'; }
  hideCapture() { this.capturing = false; this.stopJumpscare(); if (this.captureOverlay) this.captureOverlay.style.display = 'none'; if (this.noiseCanvas) this.noiseCanvas.style.display = 'none'; }
  showPAToast(msg, durationMs = 3400) {
    if (!this.paToast) return;
    this.paToast.textContent = msg;
    this.paToast.classList.add('show');
    if (this._paTimer) clearTimeout(this._paTimer);
    this._paTimer = setTimeout(() => { if (this.paToast) this.paToast.classList.remove('show'); }, durationMs);
  }
  showResult(stats, cleared) {
    this.show(cleared ? this.clearScreen : this.result);
    const txt = `TIME ${stats.time}  /  POWER ${stats.power} / 3  /  SONAR ${stats.sonarCount}`;
    if (cleared) {
      const e = this.el('clear-stats'); if (e) e.textContent = txt;
      const rEl = this.el('clear-rank'); if (rEl) rEl.textContent = stats.rank || '';
      const bEl = this.el('clear-best'); if (bEl) bEl.textContent = stats.bestText || '';
    } else if (this.resultStats) this.resultStats.textContent = txt;
    if (!cleared && this.resultTitle) this.resultTitle.textContent = 'SIGNAL LOST';
  }
}
