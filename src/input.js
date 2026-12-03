export class InputManager {
  constructor(domElement) {
    this.el = domElement;
    this.keys = new Set();
    this.mouseDX = 0; this.mouseDY = 0;
    this.locked = false;
    this.clicked = false;
    this.onLockChange = null;
    this.onLockFailure = null;
    this.onPauseRequest = null;
    this._onKeyDown = (e) => {
      if (['Space','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.code === 'Space') this.sonarQueued = true;
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onMouseMove = (e) => { if (this.locked) { this.mouseDX += e.movementX || 0; this.mouseDY += e.movementY || 0; } };
    this._onMouseDown = (e) => { if (this.locked && e.button === 0) { this.clicked = true; this.sonarQueued = true; } };
    this._onLock = () => {
      this.locked = document.pointerLockElement === this.el;
      if (this.onLockChange) this.onLockChange(this.locked);
    };
    this._onLockError = () => { if (this.onLockFailure) this.onLockFailure(); };
    this.sonarQueued = false;
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    document.addEventListener('pointerlockchange', this._onLock);
    document.addEventListener('pointerlockerror', this._onLockError);

    // ---- Touch support (smartphone) ----
    // Detection per spec: 'ontouchstart' or a coarse primary pointer.
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.touchMode = ('ontouchstart' in window) || coarse;
    // Analog move state fed by the floating stick (left half of the screen).
    this.touchMove = { active: false, x: 0, y: 0, mag: 0 };
    this.crouchToggled = false;
    if (this.touchMode) this.initTouch();
  }
  // Pointer Lock is used only when a fine pointer (mouse) is the usable input.
  // Pure touch devices (coarse only, no fine pointer) skip the lock entirely.
  shouldUsePointerLock() {
    if (!this.touchMode) return true;
    return !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  }
  initTouch() {
    this.layer = document.getElementById('touch-layer');
    this.stickBase = document.getElementById('stick-base');
    this.stickKnob = document.getElementById('stick-knob');
    const STICK_RADIUS = 60;   // px of drag for full tilt
    const DEADZONE = 0.15;
    let stickId = null, stickOX = 0, stickOY = 0;
    let lookId = null, lookLX = 0, lookLY = 0;
    const setStickVisual = (dx, dy) => {
      if (this.stickKnob) this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const endStick = () => {
      stickId = null;
      this.touchMove.active = false; this.touchMove.x = 0; this.touchMove.y = 0; this.touchMove.mag = 0;
      if (this.stickBase) this.stickBase.style.display = 'none';
    };
    if (this.layer) {
      this.layer.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
        e.preventDefault();
        if (e.clientX < window.innerWidth / 2 && stickId === null) {
          stickId = e.pointerId; stickOX = e.clientX; stickOY = e.clientY;
          this.touchMove.active = true; this.touchMove.x = 0; this.touchMove.y = 0; this.touchMove.mag = 0;
          if (this.stickBase) {
            this.stickBase.style.display = 'block';
            this.stickBase.style.left = stickOX + 'px'; this.stickBase.style.top = stickOY + 'px';
            setStickVisual(0, 0);
          }
        } else if (lookId === null) {
          lookId = e.pointerId; lookLX = e.clientX; lookLY = e.clientY;
        }
      });
      this.layer.addEventListener('pointermove', (e) => {
        if (e.pointerId === stickId) {
          let dx = e.clientX - stickOX, dy = e.clientY - stickOY;
          const dist = Math.hypot(dx, dy);
          if (dist > STICK_RADIUS) { dx = dx / dist * STICK_RADIUS; dy = dy / dist * STICK_RADIUS; }
          setStickVisual(dx, dy);
          let mag = Math.min(1, dist / STICK_RADIUS);
          if (mag < DEADZONE) mag = 0;
          this.touchMove.mag = mag;
          this.touchMove.x = dist > 0 ? (dx / STICK_RADIUS) : 0;   // strafe: right +
          this.touchMove.y = dist > 0 ? -(dy / STICK_RADIUS) : 0;  // forward +
          if (mag === 0) { this.touchMove.x = 0; this.touchMove.y = 0; }
        } else if (e.pointerId === lookId) {
          // Same per-pixel sensitivity the mouse path uses (player multiplies by 0.0022).
          this.mouseDX += e.clientX - lookLX; this.mouseDY += e.clientY - lookLY;
          lookLX = e.clientX; lookLY = e.clientY;
        }
      });
      const onUp = (e) => {
        if (e.pointerId === stickId) endStick();
        if (e.pointerId === lookId) lookId = null;
      };
      this.layer.addEventListener('pointerup', onUp);
      this.layer.addEventListener('pointercancel', onUp);
    }
    // Buttons: feed the same virtual key/sonar interface the keyboard uses.
    const bindHold = (id, code) => {
      const b = document.getElementById(id); if (!b) return;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.keys.add(code); });
      const off = (e) => { e.stopPropagation(); this.keys.delete(code); };
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('pointerleave', off);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    bindHold('btn-act', 'KeyE');
    const sonarBtn = document.getElementById('btn-sonar');
    if (sonarBtn) {
      sonarBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.sonarQueued = true; });
      sonarBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const crouchBtn = document.getElementById('btn-crouch');
    if (crouchBtn) {
      crouchBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.crouchToggled = !this.crouchToggled;
        if (this.crouchToggled) this.keys.add('KeyC'); else this.keys.delete('KeyC');
        crouchBtn.classList.toggle('active', this.crouchToggled);
      });
      crouchBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.onPauseRequest) this.onPauseRequest(); });
      pauseBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    // Suppress page scroll / pinch-zoom gestures while playing on touch devices.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
  }
  // Combined move input: keyboard (digital) + touch stick (analog).
  // Returns forward/strafe in roughly -1..1 and a run flag. Keyboard-only
  // callers get exactly the values the old inline code produced.
  getMoveVector() {
    let f = 0, s = 0;
    if (this.has('KeyW')) f += 1; if (this.has('KeyS')) f -= 1;
    if (this.has('KeyD')) s += 1; if (this.has('KeyA')) s -= 1;
    let run = this.has('ShiftLeft') || this.has('ShiftRight');
    if (this.touchMove && this.touchMove.active && this.touchMove.mag > 0) {
      f += this.touchMove.y; s += this.touchMove.x;
      if (this.touchMove.mag >= 0.85) run = true;  // full tilt = run (Shift equivalent)
    }
    return { f, s, run };
  }
  resetTouchState() {
    this.touchMove.active = false; this.touchMove.x = 0; this.touchMove.y = 0; this.touchMove.mag = 0;
    if (this.crouchToggled) {
      this.crouchToggled = false; this.keys.delete('KeyC');
      const b = document.getElementById('btn-crouch'); if (b) b.classList.remove('active');
    }
    if (this.stickBase) this.stickBase.style.display = 'none';
  }
  requestLock() {
    // requestPointerLock() may return a Promise (Chrome). A rejection must not
    // surface as "Uncaught (in promise)", and a failed lock must be reported so
    // the caller can fall back to a click-driven path (pause screen / RESUME).
    let result;
    try { result = this.el.requestPointerLock(); } catch (err) { if (this.onLockFailure) this.onLockFailure(); return; }
    if (result && typeof result.catch === 'function') {
      result.catch(() => { if (this.onLockFailure) this.onLockFailure(); });
    }
  }
  has(code) { return this.keys.has(code); }
  consumeMouse() { const d = { dx: this.mouseDX, dy: this.mouseDY }; this.mouseDX = 0; this.mouseDY = 0; return d; }
  consumeSonar() { const v = this.sonarQueued; this.sonarQueued = false; this.clicked = false; return v; }
  clear() { this.keys.clear(); this.sonarQueued = false; }
}
