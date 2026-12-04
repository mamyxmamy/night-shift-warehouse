import * as THREE from 'three';
import { FOG_COLOR, FOG_DENSITY, PHASES, SONAR, BREAKER, PLAYER, MAP_ROWS, MAP_COLS, gridToWorld, worldToGrid, cellAt } from './config.js';
import { SonarSystem } from './sonar.js';
import { WarehouseMap } from './map.js';
import { InputManager } from './input.js';
import { Player } from './player.js';
import { CartEnemy, CrawlerEnemy, GiantEnemy } from './enemy.js';
import { AudioEngine } from './audio.js';
import { UIManager } from './ui.js';
import { DebugSystem } from './debug.js';


// ---- PWA Service Worker registration ----
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

const container = document.getElementById('game-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(FOG_COLOR);
scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 120);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
container.appendChild(renderer.domElement);

const sonar = new SonarSystem();
const map = new WarehouseMap(scene, sonar);
const player = new Player(camera, scene, map.startPosition);
scene.add(camera);
// faint player light
const playerLight = new THREE.PointLight(0xaaffee, 0.18, 3.5); playerLight.distance = 3.5; scene.add(playerLight);
// spec intensity expressed also as distance-limited light; three r160+ uses physical units-ish, scale up a bit for visibility
playerLight.intensity = 2.0;
const emergencyLight = new THREE.PointLight(0xff2222, 0, 30); emergencyLight.position.set(0, 7.5, 0); scene.add(emergencyLight);
const flashLight = new THREE.PointLight(0xffffff, 0, 40); flashLight.position.set(0, 7.5, 0); scene.add(flashLight);

const enemy = new CartEnemy(scene, sonar);
const crawler = new CrawlerEnemy(scene, sonar);
const giant = new GiantEnemy(scene, sonar);
let captureTarget = enemy;
const audio = new AudioEngine();
const ui = new UIManager();
const input = new InputManager(renderer.domElement);
const debug = new DebugSystem(scene, document.getElementById('minimap'));

// Touch devices: enable the touch UI layer and swap help texts to touch wording.
// PC (no touch) never enters this branch, so desktop behaviour is unchanged.
if (input.touchMode) {
  document.body.classList.add('touch');
  ui.setTouchEnabled(true);
  const hudHelp = document.getElementById('hud-help');
  if (hudHelp) hudHelp.textContent = '左スティック 移動（大きく倒すと走る）/ 右側ドラッグ 視点 / SONAR・ACT・CROUCH ボタン';
  const titleControls = document.getElementById('title-controls');
  if (titleControls) titleControls.textContent = '左スティック 移動 / 右側ドラッグ 視点 / SONAR ソナー / ACT 長押し ブレーカー / CROUCH しゃがみ / | | ポーズ';
  const interactLabel = document.getElementById('interact-label');
  if (interactLabel) interactLabel.textContent = '[ACT] 長押しで起動';
  const hidePrompt = document.getElementById('hide-prompt');
  if (hidePrompt) hidePrompt.textContent = '[CROUCH] しゃがんで隠れる';
}

// Intro scene pages, shown once between the title screen and the first game
// start (retries / PLAY AGAIN skip it and start immediately, as before).
const INTRO_PAGES = [
  '会員制倉庫型スーパー――深夜0時。今夜の夜勤は、俺ひとりだけ。',
  'インフルエンザの大流行で、スタッフは全員欠勤。店長からも『今日は休んでいい』と連絡が来ていた。',
  '――なのに、俺は出勤してしまった。シフトに穴を開けたくなかった、ただそれだけの理由で。',
  '今夜の作業は、ひと区画分の検品だけ。バーコードスキャナーで在庫を読み取り、朝までに終わらせる。それだけのはずだった。',
  '――作業を始めて10分後、店内の電気が、落ちた。',
];
let introPage = 0;
let introFading = false;

let state = 'title'; // title, intro, playing, paused, capturing, dead, clear
let powerCount = 0, elapsed = 0, sonarCount = 0, holdTime = 0, currentBreaker = null;
let captureTimer = 0, flashTimer = 0, emergencyTimer = 0, startedAt = 0;
let captureAudioCut = false;
let miniScareCooldown = 0, miniScareCount = 0;
let chimePlayed = false, chimeTimer = 24, whisperTimer = 18, crashPlayed = false, crashTimer = 36;
let enemyPulseTimer = 0, hidingCloseCall = false;

// ---- Settings (Volume & Sensitivity, saved to localStorage) ----
const SETTINGS_KEY = 'nsw_settings_v1';
const BEST_KEY = 'nsw_best_time_v1';
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    const vol = typeof s.volume === 'number' ? Math.max(0, Math.min(100, s.volume)) : 80;
    const sens = typeof s.sens === 'number' ? Math.max(40, Math.min(220, s.sens)) : 100;
    return { volume: vol, sens };
  } catch (e) { return { volume: 80, sens: 100 }; }
}
function applySettings(vol, sens) {
  audio.setMasterVolume(vol / 100);
  player.sensitivity = sens / 100;
  const vEl = document.getElementById('opt-volume'), vVal = document.getElementById('opt-volume-val');
  const sEl = document.getElementById('opt-sens'), sVal = document.getElementById('opt-sens-val');
  if (vEl) vEl.value = String(vol);
  if (vVal) vVal.textContent = `${vol}%`;
  if (sEl) sEl.value = String(sens);
  if (sVal) sVal.textContent = `${(sens / 100).toFixed(1)}x`;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ volume: vol, sens })); } catch (e) {}
}
{
  const initSet = loadSettings();
  applySettings(initSet.volume, initSet.sens);
  const vEl = document.getElementById('opt-volume');
  const sEl = document.getElementById('opt-sens');
  if (vEl) vEl.addEventListener('input', () => applySettings(Number(vEl.value), Number(sEl ? sEl.value : 100)));
  if (sEl) sEl.addEventListener('input', () => applySettings(Number(vEl ? vEl.value : 80), Number(sEl.value)));
}
let f2Prev = false, rPrev = false;
// Previous enemy state, compared each frame to drive the chase BGM
// (sting on entering CHASE/FRENZY, fade-out when the hunt ends).
let prevEnemyState = 'INACTIVE';
// Touch only: true while the game is paused *because* the device is in portrait.
// Distinguishes the orientation auto-pause from a manual pause so that only the
// auto-pause is auto-resumed when the device returns to landscape.
let portraitPaused = false;

player.onFootstep = (running) => {
  audio.playFootstep(running);
  if (running && enemy.active && enemy.distanceTo(player.position) <= 14) enemy.hearNoise(player.position, powerCount, true);
};
player.onExhausted = () => audio.playBreath();
player.onWallBump = (type, running, hitPos) => {
  audio.playWallBump(type, running);
  sonar.triggerTouch(hitPos);
  if (input.touchMode && navigator.vibrate) { try { navigator.vibrate(running ? 60 : 22); } catch (e) {} }
  if (running && enemy.active && enemy.distanceTo(player.position) <= PLAYER.crashNoiseRadius) {
    enemy.hearNoise(player.position, powerCount, true);
  }
};

function threatLevel() {
  let minD = Infinity;
  if (enemy.active) minD = Math.min(minD, enemy.distanceTo(player.position));
  if (crawler.active) minD = Math.min(minD, crawler.distanceTo(player.position));
  if (giant.active) minD = Math.min(minD, giant.distanceTo(player.position));
  if (!isFinite(minD)) return 0;
  return THREE.MathUtils.clamp((18 - minD) / (18 - 3.5), 0, 1);
}
function findSpawnCell(minDist = 22) {
  const candidates = [];
  for (let r = 0; r < MAP_ROWS; r++) for (let c = 0; c < MAP_COLS; c++) {
    if (cellAt(c, r) !== '.') continue;
    const w = gridToWorld(c, r); const dist = Math.hypot(w.x - player.position.x, w.z - player.position.z);
    if (dist >= minDist) candidates.push(w);
  }
  candidates.sort((a, b) => (Math.hypot(b.x - player.position.x, b.z - player.position.z) - Math.hypot(a.x - player.position.x, a.z - player.position.z)));
  const pool = candidates.slice(0, Math.max(1, Math.floor(candidates.length / 2)));
  const pickW = pool[Math.floor(Math.random() * pool.length)] || { x: 0, z: -20 };
  return new THREE.Vector3(pickW.x, 0, pickW.z);
}
function findEscapeSpawnCell() {
  // Spawn Giant along the south/central corridor between player and exit (rows 7..12)
  const candidates = [];
  for (let r = 7; r <= 12; r++) for (let c = 2; c < MAP_COLS - 2; c++) {
    if (cellAt(c, r) !== '.') continue;
    const w = gridToWorld(c, r); const dist = Math.hypot(w.x - player.position.x, w.z - player.position.z);
    if (dist >= 16) candidates.push(w);
  }
  const pickW = candidates[Math.floor(Math.random() * candidates.length)];
  return pickW ? new THREE.Vector3(pickW.x, 0, pickW.z) : findSpawnCell(18);
}
function activateBreaker(br) {
  map.setBreakerActivated(br); powerCount++;
  audio.playBreakerDone();
  if (powerCount === 1) {
    enemy.spawn(findSpawnCell());
    if (enemy.state === 'INACTIVE') enemy.state = 'PATROL';
    audio.startCart();
  } else if (powerCount === 2) {
    flashTimer = 0.24; flashLight.intensity = 70; audio.playFlash(); audio.playMiniScare(); ui.triggerMiniScare(240);
    crawler.spawn(findSpawnCell(20));
    ui.showPAToast('……目を離すな……', 2800);
  } else if (powerCount === 3) {
    audio.playAlarm(); audio.playShutter(); map.openExit();
    ui.showPAToast('搬出口シャッター開放――南へ逃げろ', 3800);
    enemy.enterFrenzy(player.position);
    giant.spawn(findEscapeSpawnCell());
  }
}
function nearestInteractBreaker() {
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  let best = null, bestDist = 1e9;
  for (const br of map.breakers) {
    if (br.activated) continue;
    const d = br.position.distanceTo(camera.position);
    if (d > BREAKER.interactDistance) continue;
    const to = br.position.clone().sub(camera.position).normalize();
    if (dir.dot(to) < 0.45) continue;
    if (d < bestDist) { bestDist = d; best = br; }
  }
  return best;
}
function resetGame() {
  powerCount = 0; elapsed = 0; sonarCount = 0; holdTime = 0; captureTimer = 0; captureAudioCut = false; flashTimer = 0; miniScareCooldown = 0; miniScareCount = 0;
  chimePlayed = false; chimeTimer = 20 + Math.random() * 14; whisperTimer = 15 + Math.random() * 10; crashPlayed = false; crashTimer = 30 + Math.random() * 15;
  enemyPulseTimer = 0; hidingCloseCall = false;
  map.resetWatchers(); map.resetExit();
  if (input.resetTouchState) input.resetTouchState();
  for (const br of map.breakers) { br.activated = false; br.ledMat.color.setHex(0xff2222); br.lines.material = sonar.makeMaterial(SONAR.colorBreakerOff); if (br.lever) br.lever.rotation.x = 0.6; if (br.light) { br.light.color.setHex(0xff2222); br.light.intensity = 2.2; } if (br.pingSprite) { br.pingSprite.material.opacity = 0; br.pingTimer = 0; } }
  // Note: breaker positions stay as initially selected for this page load; full reload re-randomises.
  enemy.despawn(); crawler.despawn(); giant.despawn(); captureTarget = enemy; audio.stopIntroBGM(0.1); audio.stopChaseBGM(0.1); prevEnemyState = 'INACTIVE'; sonar.reset(); player.reset(map.startPosition);
  ui.hideCapture(); emergencyLight.intensity = 0;
}
function startGame() {
  audio.init(); audio.resume();
  resetGame();
  portraitPaused = false;
  state = 'playing'; startedAt = performance.now();
  ui.showHUD();
  audio.playShutter(); setTimeout(() => audio.playPowerDown(), 350);
  audio.startFreezer(map.freezerPositions);
  // Touch devices start without Pointer Lock; PC (fine pointer) locks as before.
  if (input.shouldUsePointerLock()) input.requestLock();
}
// Title -> intro. AudioContext init/resume stays inside the START SHIFT
// click/tap event (guardrail); Pointer Lock is NOT requested here — on PC it
// is requested inside the click that ends the intro (last-page advance or
// SKIP), which is still a user-gesture event. Touch devices never lock.

// ---- Fullscreen API helpers (PC & Android browsers; graceful no-op on iOS Safari) ----
function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function enterFullscreen() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (input.touchMode && screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      }).catch(() => {});
    }
  } catch (e) {}
}
function exitFullscreen() {
  const ex = document.exitFullscreen || document.webkitExitFullscreen;
  if (!ex || !isFullscreen()) return;
  try { const p = ex.call(document); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
}
function toggleFullscreen() {
  if (isFullscreen()) exitFullscreen(); else enterFullscreen();
}
function syncFullscreenButtons() {
  const active = isFullscreen();
  const supported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  ['fs-btn-title', 'fs-btn-pause'].forEach((id) => {
    const b = document.getElementById(id);
    if (!b) return;
    if (!supported) { b.style.display = 'none'; return; }
    b.classList.toggle('is-fs', active);
    b.textContent = id === 'fs-btn-title' ? (active ? '[ ✕ ]' : '[ ⛶ ]') : (active ? 'EXIT FULLSCREEN' : 'FULLSCREEN');
  });
}
document.addEventListener('fullscreenchange', syncFullscreenButtons);
document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);
document.addEventListener('contextmenu', (e) => {
  if (state === 'playing' || state === 'intro') e.preventDefault();
});

function beginFromTitle() {
  audio.init(); audio.resume();
  enterFullscreen();
  audio.startIntroBGM();
  audio.setIntroTension(0);
  state = 'intro'; introPage = 0; introFading = false;
  ui.showIntro(INTRO_PAGES[0]);
}
function finishIntro() {
  if (state !== 'intro') return;
  audio.stopIntroBGM(0.6);
  ui.hideIntro();
  // Flush any sonar queued by the Space presses used to advance the pages.
  input.clear();
  // startGame() requests Pointer Lock (PC) from within this click/key event.
  startGame();
}
function advanceIntro() {
  if (state !== 'intro' || introFading) return;
  if (introPage >= INTRO_PAGES.length - 1) { finishIntro(); return; }
  introPage++; introFading = true;
  audio.playIntroAdvance();
  audio.setIntroTension(introPage / Math.max(1, INTRO_PAGES.length - 1));
  ui.setIntroText(INTRO_PAGES[introPage], () => { introFading = false; });
}
function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused'; audio.suspend(); ui.show(document.getElementById('pause-screen'));
}
function resumeGame() {
  audio.init(); audio.resume(); state = 'playing'; ui.showHUD();
  if (input.shouldUsePointerLock()) input.requestLock();
}
function fmtTime() { const m = Math.floor(elapsed / 60), s = Math.floor(elapsed % 60); return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`; }
function startCapture(target = enemy) {
  if (debug.invincible) return;
  captureTarget = target || enemy;
  state = 'capturing'; captureTimer = 0; captureAudioCut = false; audio.stopChaseBGM(0.1); audio.playJumpscare(); ui.showCapture(); ui.startJumpscare();
  document.exitPointerLock && document.exitPointerLock();
}
function finishCapture() {
  audio.cutAll(); ui.showResult({ time: fmtTime(), power: powerCount, sonarCount }, false); state = 'dead'; ui.setCapturePhase(0);
}
function fmtSec(sec) { const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`; }
function clearGame() {
  state = 'clear'; audio.stopChaseBGM(0.5); audio.playClear(); document.exitPointerLock && document.exitPointerLock();
  let rank = 'RANK B // ESCAPED';
  if (elapsed < 180 && sonarCount <= 12) rank = 'RANK S // NIGHT WATCHER';
  else if (elapsed < 270) rank = 'RANK A // SURVIVOR';
  let bestText = '';
  try {
    const prev = Number(localStorage.getItem(BEST_KEY));
    if (!prev || elapsed < prev) {
      localStorage.setItem(BEST_KEY, String(Math.floor(elapsed)));
      bestText = `BEST TIME ${fmtSec(elapsed)}  ★ NEW RECORD`;
    } else {
      bestText = `BEST TIME ${fmtSec(prev)}`;
    }
  } catch (e) {}
  ui.showResult({ time: fmtTime(), power: powerCount, sonarCount, rank, bestText }, true);
}

input.onLockChange = (locked) => {
  if (!locked && state === 'playing') pauseGame();
};
// Touch PAUSE button: go straight to the pause state (no Pointer Lock involved).
input.onPauseRequest = () => pauseGame();
// Fallback for locks requested outside a click handler (e.g. the R-key retry):
// the game state is already reset/restarted by startGame(), but if Pointer Lock
// cannot be acquired (promise rejection / pointerlockerror / still unlocked),
// show the pause screen so the player can re-acquire the lock via the existing
// click-driven RESUME button instead of being stuck playing without a lock.
input.onLockFailure = () => {
  if (state === 'playing' && !input.locked) { state = 'paused'; audio.suspend(); ui.show(document.getElementById('pause-screen')); }
};

document.getElementById('start-btn').addEventListener('click', beginFromTitle);
const fsTitleBtn = document.getElementById('fs-btn-title');
if (fsTitleBtn) fsTitleBtn.addEventListener('click', toggleFullscreen);
const fsPauseBtn = document.getElementById('fs-btn-pause');
if (fsPauseBtn) fsPauseBtn.addEventListener('click', toggleFullscreen);
syncFullscreenButtons();
document.getElementById('intro-screen').addEventListener('click', advanceIntro);
document.getElementById('intro-skip').addEventListener('click', (e) => { e.stopPropagation(); finishIntro(); });
document.getElementById('resume-btn').addEventListener('click', resumeGame);
document.getElementById('restart-btn-pause').addEventListener('click', () => { audio.init(); audio.resume(); resetGame(); state = 'playing'; ui.showHUD(); if (input.shouldUsePointerLock()) input.requestLock(); });
document.getElementById('retry-btn').addEventListener('click', startGame);
document.getElementById('again-btn').addEventListener('click', startGame);
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
window.addEventListener('keydown', (e) => {
  // Intro advance: Space / Enter turn the page (and finish on the last page).
  if (state === 'intro' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); if (!e.repeat) advanceIntro(); return; }
  if (e.code === 'F2') { e.preventDefault(); if (!f2Prev) debug.toggle(scene); f2Prev = true; }
  // R = instant retry: reset/restart immediately via startGame(). If Pointer Lock
  // acquisition fails from this non-click path, input.onLockFailure falls back to
  // the pause screen (RESUME re-acquires the lock from a real click).
  if (e.code === 'KeyR' && (state === 'dead' || state === 'clear')) { startGame(); }
});
window.addEventListener('keyup', (e) => { if (e.code === 'F2') f2Prev = false; });

// ---- Landscape-only on touch devices ----
// Portrait on a touch device shows a full-screen rotate notice (topmost layer,
// so it also blocks START on the title screen) and auto-pauses mid-game.
// Returning to landscape hides the notice and resumes *only* if the pause was
// caused by the orientation (portraitPaused flag); a manual pause stays paused.
// This whole block is gated on input.touchMode: non-touch (PC) never enters it,
// so desktop behaviour is unchanged regardless of window shape.
if (input.touchMode) {
  const portraitQuery = window.matchMedia ? window.matchMedia('(orientation: portrait)') : null;
  const updateOrientation = () => {
    const portrait = portraitQuery ? portraitQuery.matches : (window.innerHeight > window.innerWidth);
    if (portrait) {
      document.body.classList.add('portrait-blocked');
      if (state === 'playing') { portraitPaused = true; pauseGame(); }
    } else {
      document.body.classList.remove('portrait-blocked');
      if (portraitPaused) {
        portraitPaused = false;
        if (state === 'paused') resumeGame();
      }
    }
  };
  window.addEventListener('resize', updateOrientation);
  window.addEventListener('orientationchange', updateOrientation);
  if (portraitQuery && typeof portraitQuery.addEventListener === 'function') portraitQuery.addEventListener('change', updateOrientation);
  updateOrientation(); // evaluate the orientation at startup as well
}

const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  if (state === 'capturing') {
    captureTimer += rawDt;
    // timeline 1.5s: 0.00-0.65s full jumpscare + violent camera snap -> 0.65-1.05s static + audio cut -> 1.05-1.50s SIGNAL LOST
    if (captureTimer < 0.65) {
      ui.setCapturePhase(0);
      if (captureTarget && captureTarget.active) {
        const targetYaw = Math.atan2(-(captureTarget.position.x - player.position.x), -(captureTarget.position.z - player.position.z));
        player.yaw += (targetYaw - player.yaw) * 0.35;
        camera.position.copy(player.eyePos); camera.rotation.order = 'YXZ'; camera.rotation.y = player.yaw; camera.rotation.x = THREE.MathUtils.lerp(camera.rotation.x, 0.05, 0.25);
        camera.position.x += (Math.random() - 0.5) * 0.14; camera.position.y += (Math.random() - 0.5) * 0.14;
        playerLight.color.setHex(0xff1a1a); playerLight.intensity = Math.floor(captureTimer * 25) % 2 === 0 ? 12 : 4;
      }
    } else if (captureTimer < 1.05) {
      ui.stopJumpscare();
      ui.setCapturePhase(1);
      if (!captureAudioCut) { captureAudioCut = true; audio.cutAll(); }
    } else {
      ui.stopJumpscare();
      ui.setCapturePhase(2);
    }
    if (captureTimer >= 1.5) { ui.stopJumpscare(); playerLight.color.setHex(0xaaffee); playerLight.intensity = 2; finishCapture(); }
    renderer.render(scene, camera); return;
  }
  if (state !== 'playing') { renderer.render(scene, camera); return; }
  const dt = rawDt; elapsed += dt;
  player.update(dt, input, map);
  playerLight.position.copy(player.eyePos);
  audio.setListener(player.eyePos, player.yaw);
  // sonar input
  if (miniScareCooldown > 0) miniScareCooldown -= dt;
  if (input.consumeSonar()) {
    if (sonar.trigger(player.eyePos)) {
      sonarCount++; player.fireLaser();
      map.triggerBreakerSonarPing(player.eyePos);
      const prox = enemy.active ? threatLevel() : 0;
      audio.playSonar(powerCount >= 2 && enemy.active && enemy.distanceTo(player.position) < 12 ? 1 : prox);
      if (enemy.active) {
        // Close-range sonar reveal mini-jumpscare if enemy is right in front of the player
        const dist = enemy.distanceTo(player.position);
        if (dist < 8.5 && miniScareCooldown <= 0 && miniScareCount < 2) {
          const look = new THREE.Vector3(); camera.getWorldDirection(look);
          const toE = enemy.position.clone().sub(player.position).setY(0).normalize();
          if (look.setY(0).normalize().dot(toE) > 0.35) {
            miniScareCooldown = 25; miniScareCount++;
            setTimeout(() => { if (state === 'playing') { audio.playMiniScare(); ui.triggerMiniScare(210); } }, Math.min(280, dist * 35));
          }
        }
        enemy.hearNoise(player.position, powerCount, false);
      }
    }
    else audio.playClick();
  } else input.consumeSonar;
  sonar.update(dt); player.setLED(sonar.ready); ui.setSonarReady(sonar.ready);
  map.update(dt, elapsed);
  // breaker interact
  currentBreaker = nearestInteractBreaker();
  if (currentBreaker) {
    if (input.has('KeyE')) {
      if (holdTime === 0) audio.playBreakerCharge();
      holdTime += dt; ui.showInteract(Math.min(1, holdTime / BREAKER.holdTime));
      if (holdTime >= BREAKER.holdTime) { activateBreaker(currentBreaker); holdTime = 0; ui.hideInteract(); }
    } else { holdTime = 0; ui.showInteract(0); }
  } else { holdTime = 0; ui.hideInteract(); }
  // Leak crackle (FAIL-4): spec is "unactivated breaker, within 8m" — independent
  // of line-of-sight / interact state. Call updateLeak once per frame with the
  // horizontal distance to the nearest unactivated breaker when inside leakRadius.
  {
    let nearestLeakDist = Infinity, nearestBr = null;
    for (const br of map.breakers) {
      if (br.activated) continue;
      const d = Math.hypot(br.position.x - player.position.x, br.position.z - player.position.z);
      if (d < nearestLeakDist) { nearestLeakDist = d; nearestBr = br; }
    }
    if (nearestBr && nearestLeakDist <= BREAKER.leakRadius) audio.updateLeak(nearestLeakDist, nearestBr.position);
  }
  // enemy
  if (enemy.active) {
    enemy.update(dt, player.position, powerCount);
    audio.updateCart(enemy.position, enemy.state, dt);
    // Chase BGM: entering CHASE/FRENZY from any non-hunting state fires the
    // discovery sting and starts the loop; SEARCH keeps it low; returning to
    // PATROL (lost the player) fades it out over 2s. Intensity follows the
    // state plus the distance-based threat level, and FRENZY floors it high.
    const es = enemy.state;
    if (es !== prevEnemyState) {
      const wasHot = prevEnemyState === 'CHASE' || prevEnemyState === 'FRENZY';
      const isHot = es === 'CHASE' || es === 'FRENZY';
      if (es === 'ALERT') { audio.playEnemyAlert(); sonar.triggerEnemyWave(enemy.position); }
      if (isHot && !wasHot) { audio.playSting(); audio.startChaseBGM(); sonar.triggerEnemyWave(enemy.position); }
      else if (!isHot && es !== 'SEARCH' && es !== 'ALERT') audio.stopChaseBGM(2);
      prevEnemyState = es;
    }
    if (es === 'CHASE' || es === 'FRENZY') audio.updateChaseBGM(dt, es === 'FRENZY' ? Math.max(0.85, threatLevel()) : 0.45 + threatLevel() * 0.5);
    else if (es === 'SEARCH') audio.updateChaseBGM(dt, 0.22);
    if (!player.isHiding && !debug.invincible && enemy.distanceTo(player.position) < 2.2) { startCapture(); }
  }
  // Periodic red reverse-sonar pulse from monster during chase/frenzy
  if (enemy.active && (enemy.state === 'CHASE' || enemy.state === 'FRENZY')) {
    enemyPulseTimer -= dt;
    if (enemyPulseTimer <= 0) {
      sonar.triggerEnemyWave(enemy.position);
      enemyPulseTimer = 2.6;
    }
  }
  // Phase 2 Crawler (Gaze-Freeze) & Phase 3 Giant (Exit-Blocker) + Hide Prompt
  {
    const camDir = new THREE.Vector3(); camera.getWorldDirection(camDir);
    if (crawler.active) {
      crawler.update(dt, player.position, camDir, (pos) => audio.playCrawlerDrag(pos));
      if (!player.isHiding && !debug.invincible && crawler.distanceTo(player.position) < 2.0) { startCapture(crawler); }
    }
    if (giant.active) {
      giant.update(dt, player.position, (pos) => { audio.playGiantStep(pos); sonar.triggerEnemyWave(pos); });
      if (!player.isHiding && !debug.invincible && giant.distanceTo(player.position) < 2.3) { startCapture(giant); }
    }
    // Hiding spot proximity prompt when standing near an H cell
    let showHide = false;
    if (!player.crouched && !currentBreaker) {
      for (const hp of map.hidingSpots) {
        const d = Math.hypot(hp.x - player.position.x, hp.z - player.position.z);
        if (d < 3.0) {
          const toH = new THREE.Vector3(hp.x - player.position.x, 0, hp.z - player.position.z).normalize();
          const lookFlat = new THREE.Vector3(camDir.x, 0, camDir.z).normalize();
          if (lookFlat.dot(toH) > 0.35) { showHide = true; break; }
        }
      }
    }
    ui.setHidePrompt(showHide);
    // High-Rack Watchers (creepy multi-eyed figures peering down from top shelves)
    map.updateWatchers(dt, player.eyePos, camDir, powerCount, (wPos) => {
      audio.playWatcherRetreat(wPos);
      sonar.triggerEnemyWave(wPos);
      ui.showPAToast('……上……から……見ている……', 2200);
    });
  }
  // Physiological ambient horror events (Phase 1+)
  if (powerCount >= 1) {
    if (!chimePlayed) {
      chimeTimer -= dt;
      if (chimeTimer <= 0) {
        chimePlayed = true;
        audio.playDistortedChime();
        ui.showPAToast('「……まもなく……閉店……いたし……ま……す……」', 3800);
      }
    }
    if (!crashPlayed && powerCount >= 1) {
      crashTimer -= dt;
      if (crashTimer <= 0) {
        crashPlayed = true;
        const angle = Math.random() * Math.PI * 2;
        const cPos = { x: player.position.x + Math.cos(angle) * 16, y: 1.5, z: player.position.z + Math.sin(angle) * 16 };
        audio.playDistantCrash(cPos);
      }
    }
    whisperTimer -= dt;
    if (whisperTimer <= 0) {
      const dist = enemy.active ? enemy.distanceTo(player.position) : 99;
      if (player.isHiding || dist < 15 || powerCount >= 2) {
        audio.playEarWhisper();
      }
      whisperTimer = (powerCount >= 2 ? 16 : 24) + Math.random() * 14;
    }
  }
  // Hiding close-call relief exhale
  if (enemy.active) {
    const ed = enemy.distanceTo(player.position);
    if (player.isHiding && ed < 5.2) hidingCloseCall = true;
    else if (hidingCloseCall && ed > 8.5) {
      hidingCloseCall = false;
      audio.playReliefExhale();
    }
  }
  // phase 3 emergency light flashing 2s period
  if (powerCount >= 3) { emergencyTimer += dt; const phase = (emergencyTimer % 2) / 2; emergencyLight.intensity = phase < 0.5 ? 18 : 0; emergencyLight.position.set(player.position.x, 7.5, player.position.z); }
  if (flashTimer > 0) { flashTimer -= dt; if (flashTimer <= 0) flashLight.intensity = 0; }
  // exit check
  if (powerCount >= 3 && map.exitPosition && player.position.distanceTo(map.exitPosition) < 2.2) { clearGame(); }
  const threat = threatLevel();
  audio.updateHeartbeat(dt, threat);
  ui.updateHUD({ elapsed, power: powerCount, stamina: player.stamina, threat, exitOpen: powerCount >= 3 });
  ui.setHiding(player.isHiding);
  debug.draw(player.position, enemy, map, crawler, giant);
  renderer.render(scene, camera);
}
loop();
