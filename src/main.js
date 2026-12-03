import * as THREE from 'three';
import { FOG_COLOR, FOG_DENSITY, PHASES, SONAR, BREAKER, gridToWorld, worldToGrid, cellAt } from './config.js';
import { SonarSystem } from './sonar.js';
import { WarehouseMap } from './map.js';
import { InputManager } from './input.js';
import { Player } from './player.js';
import { CartEnemy } from './enemy.js';
import { AudioEngine } from './audio.js';
import { UIManager } from './ui.js';
import { DebugSystem } from './debug.js';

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

function threatLevel() {
  if (!enemy.active) return 0;
  const d = enemy.distanceTo(player.position);
  return THREE.MathUtils.clamp((16 - d) / (16 - 3.5), 0, 1);
}
function findSpawnCell() {
  const candidates = [];
  for (let r = 0; r < 11; r++) for (let c = 0; c < 15; c++) {
    if (cellAt(c, r) !== '.') continue;
    const w = gridToWorld(c, r); const dist = Math.hypot(w.x - player.position.x, w.z - player.position.z);
    if (dist >= 20) candidates.push(w);
  }
  candidates.sort((a, b) => (Math.hypot(b.x - player.position.x, b.z - player.position.z) - Math.hypot(a.x - player.position.x, a.z - player.position.z)));
  const pool = candidates.slice(0, Math.max(1, Math.floor(candidates.length / 2)));
  const pickW = pool[Math.floor(Math.random() * pool.length)] || { x: 0, z: -20 };
  return new THREE.Vector3(pickW.x, 0, pickW.z);
}
function activateBreaker(br) {
  map.setBreakerActivated(br); powerCount++;
  audio.playBreakerDone();
  if (powerCount === 1) {
    enemy.spawn(findSpawnCell());
    if (enemy.state === 'INACTIVE') enemy.state = 'PATROL';
    audio.startCart();
  } else if (powerCount === 2) {
    flashTimer = 0.18; flashLight.intensity = 60; audio.playFlash();
  } else if (powerCount === 3) {
    audio.playAlarm(); enemy.enterFrenzy(player.position);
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
  powerCount = 0; elapsed = 0; sonarCount = 0; holdTime = 0; captureTimer = 0; captureAudioCut = false; flashTimer = 0;
  if (input.resetTouchState) input.resetTouchState();
  for (const br of map.breakers) { br.activated = false; br.ledMat.color.setHex(0xff2222); br.lines.material = sonar.makeMaterial(SONAR.colorBreakerOff); if (br.lever) br.lever.rotation.x = 0.6; }
  // Note: breaker positions stay as initially selected for this page load; full reload re-randomises.
  enemy.despawn(); audio.stopChaseBGM(0.1); prevEnemyState = 'INACTIVE'; sonar.reset(); player.reset(map.startPosition);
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
function beginFromTitle() {
  audio.init(); audio.resume();
  state = 'intro'; introPage = 0; introFading = false;
  ui.showIntro(INTRO_PAGES[0]);
}
function finishIntro() {
  if (state !== 'intro') return;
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
function startCapture() {
  if (debug.invincible) return;
  state = 'capturing'; captureTimer = 0; captureAudioCut = false; audio.stopChaseBGM(0.15); audio.playCapture(); ui.showCapture();
  document.exitPointerLock && document.exitPointerLock();
}
function finishCapture() {
  audio.cutAll(); ui.showResult({ time: fmtTime(), power: powerCount, sonarCount }, false); state = 'dead'; ui.setCapturePhase(0);
}
function clearGame() {
  state = 'clear'; audio.stopChaseBGM(0.5); audio.playClear(); document.exitPointerLock && document.exitPointerLock();
  ui.showResult({ time: fmtTime(), power: powerCount, sonarCount }, true);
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
    // timeline 1.4s
    if (captureTimer < 0.55) {
      ui.setCapturePhase(0);
      // force camera toward enemy at 0.15s+
      if (captureTimer > 0.15 && enemy.active) {
        const targetYaw = Math.atan2(-(enemy.position.x - player.position.x), -(enemy.position.z - player.position.z));
        player.yaw += (targetYaw - player.yaw) * 0.25;
        camera.position.copy(player.eyePos); camera.rotation.order = 'YXZ'; camera.rotation.y = player.yaw; camera.rotation.x = THREE.MathUtils.lerp(camera.rotation.x, -0.1, 0.2);
        camera.position.x += (Math.random() - 0.5) * 0.08; camera.position.y += (Math.random() - 0.5) * 0.08;
        playerLight.color.setHex(0xff2222); playerLight.intensity = 8;
      }
    } else if (captureTimer < 0.95) {
      ui.setCapturePhase(1);
      // Spec: at 0.55s (start of the full-static phase) cut ALL audio, not at 1.0s.
      if (!captureAudioCut) { captureAudioCut = true; audio.cutAll(); }
    }
    else { ui.setCapturePhase(2); if (captureTimer >= 1.0) audio.cutAll(); }
    if (captureTimer >= 1.4) { playerLight.color.setHex(0xaaffee); playerLight.intensity = 2; finishCapture(); }
    renderer.render(scene, camera); return;
  }
  if (state !== 'playing') { renderer.render(scene, camera); return; }
  const dt = rawDt; elapsed += dt;
  player.update(dt, input, map);
  playerLight.position.copy(player.eyePos);
  audio.setListener(player.eyePos, player.yaw);
  // sonar input
  if (input.consumeSonar()) {
    if (sonar.trigger(player.eyePos)) { sonarCount++; player.fireLaser(); const prox = enemy.active ? threatLevel() : 0; audio.playSonar(powerCount >= 2 && enemy.active && enemy.distanceTo(player.position) < 12 ? 1 : prox); if (enemy.active) enemy.hearNoise(player.position, powerCount, false); }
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
    let nearestLeakDist = Infinity;
    for (const br of map.breakers) {
      if (br.activated) continue;
      const d = Math.hypot(br.position.x - player.position.x, br.position.z - player.position.z);
      if (d < nearestLeakDist) nearestLeakDist = d;
    }
    if (nearestLeakDist <= BREAKER.leakRadius) audio.updateLeak(nearestLeakDist);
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
      if (isHot && !wasHot) { audio.playSting(); audio.startChaseBGM(); }
      else if (!isHot && es !== 'SEARCH' && es !== 'ALERT') audio.stopChaseBGM(2);
      prevEnemyState = es;
    }
    if (es === 'CHASE' || es === 'FRENZY') audio.updateChaseBGM(dt, es === 'FRENZY' ? Math.max(0.85, threatLevel()) : 0.45 + threatLevel() * 0.5);
    else if (es === 'SEARCH') audio.updateChaseBGM(dt, 0.22);
    if (!player.isHiding && !debug.invincible && enemy.distanceTo(player.position) < 2.2) { startCapture(); }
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
  debug.draw(player.position, enemy, map);
  renderer.render(scene, camera);
}
loop();
