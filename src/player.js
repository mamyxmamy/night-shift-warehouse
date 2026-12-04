import * as THREE from 'three';
import { PLAYER, CELL_SIZE, worldToGrid, cellAt } from './config.js';

export class Player {
  constructor(camera, scene, startPos) {
    this.camera = camera; this.position = new THREE.Vector3(startPos.x, 0, startPos.z);
    this.yaw = 0; this.pitch = 0; this.stamina = PLAYER.staminaMax; this.exhausted = false; this.exhaustTimer = 0;
    this.crouched = false; this.isHiding = false; this.moving = false; this.running = false; this.bobTime = 0; this.bobAmp = 0;
    this.stepTimer = 0; this.bumpCooldown = 0; this.onFootstep = null; this.onExhausted = null; this.onWallBump = null;
    this.velocity = new THREE.Vector3();
    this.buildScanner(scene);
    this.recoil = 0;
    this.sensitivity = 1.0;
  }
  buildScanner(parentScene) {
    const camHolder = this.camera;
    const g = new THREE.Group(); g.position.set(0.28, -0.24, -0.45); this.scanner = g;
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0x1a1d22 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.28), bodyMat); g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.12), new THREE.MeshBasicMaterial({ color: 0x252a30 })); head.position.set(0, 0.11, -0.04); g.add(head);
    const window_ = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: 0x330000 })); window_.position.set(0, 0.11, -0.11); g.add(window_);
    this.ledMat = new THREE.MeshBasicMaterial({ color: 0x00ff66 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.02), this.ledMat); led.position.set(0.04, 0.02, 0.15); g.add(led); this.led = led;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.08), bodyMat); grip.position.set(0, -0.14, 0.05); grip.rotation.x = 0.3; g.add(grip);
    // laser
    const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.11, -0.11), new THREE.Vector3(0, 0.11, -6)]);
    this.laserMat = new THREE.LineBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0 });
    this.laser = new THREE.Line(laserGeo, this.laserMat); g.add(this.laser);
    camHolder.add(g);
    if (parentScene) parentScene.add(camHolder);
    this.scannerBase = g.position.clone(); this.lagYaw = 0; this.lagPitch = 0;
  }
  triggerRecoil() { this.recoil = 0.12; }
  reset(startPos) { this.position.set(startPos.x, 0, startPos.z); this.yaw = 0; this.pitch = 0; this.stamina = PLAYER.staminaMax; this.exhausted = false; this.crouched = false; }
  get eyePos() { return new THREE.Vector3(this.position.x, this.currentHeight || PLAYER.standHeight, this.position.z); }
  update(dt, input, map) {
    const md = input.consumeMouse();
    const sens = 0.0022 * this.sensitivity;
    const targetYawDelta = -md.dx * sens, targetPitchDelta = -md.dy * sens;
    this.yaw += targetYawDelta; this.pitch = THREE.MathUtils.clamp(this.pitch + targetPitchDelta, -1.45, 1.45);
    this.lagYaw = THREE.MathUtils.lerp(this.lagYaw, targetYawDelta, 0.35); this.lagPitch = THREE.MathUtils.lerp(this.lagPitch, targetPitchDelta, 0.35);

    const inH = map.isHidingAt(this.position);
    const wantCrouch = input.has('KeyC') || input.has('ControlLeft') || input.has('ControlRight');
    if (inH) this.crouched = true; else this.crouched = wantCrouch;
    this.isHiding = inH && this.crouched;

    // Move input comes from InputManager.getMoveVector(): keyboard WASD/Shift
    // or the touch stick (analog). Keyboard-only play yields f/s in {-1,0,1}
    // and mag 1, i.e. exactly the pre-touch behaviour.
    const mv = input.getMoveVector ? input.getMoveVector() : { f: 0, s: 0, run: false };
    let f = mv.f, s = mv.s;
    const mag = Math.min(1, Math.hypot(f, s));
    const hasMove = mag > 0;
    const wantRun = mv.run;
    this.running = wantRun && hasMove && !this.crouched && !this.exhausted && this.stamina > 0;
    // stamina
    if (this.exhaustTimer > 0) this.exhaustTimer -= dt;
    if (this.running) { this.stamina -= PLAYER.staminaDrain * dt; if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; this.exhaustTimer = PLAYER.exhaustTime; if (this.onExhausted) this.onExhausted(); } }
    else { const regen = (!hasMove || this.crouched) ? PLAYER.staminaRegenIdle : PLAYER.staminaRegen; this.stamina = Math.min(PLAYER.staminaMax, this.stamina + regen * dt); if (this.exhausted && this.exhaustTimer <= 0) this.exhausted = false; }
    const speed = (this.crouched ? PLAYER.crouchSpeed : (this.running ? PLAYER.runSpeed : PLAYER.walkSpeed)) * (mag > 0 ? mag : 1);
    this.moving = hasMove;
    const len = Math.hypot(f, s) || 1; f /= len; s /= len;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const dx = (s * cos - f * sin) * speed * dt;
    const dz = (-f * cos - s * sin) * speed * dt;
    // H entry gate: if destination cell is H and not crouched, block both axes
    // axis separated sliding
    const tryPos = this.position.clone();
    if (this.bumpCooldown > 0) this.bumpCooldown -= dt;
    let bumpedType = null;
    // X axis
    let nx = this.position.x + dx;
    let test = new THREE.Vector3(nx, 0, this.position.z);
    const hitX = this.collideType(test, map);
    if (!hitX) this.position.x = nx; else if (Math.abs(dx) > 0.002) bumpedType = hitX;
    // Z axis
    let nz = this.position.z + dz;
    test = new THREE.Vector3(this.position.x, 0, nz);
    const hitZ = this.collideType(test, map);
    if (!hitZ) this.position.z = nz; else if (Math.abs(dz) > 0.002) bumpedType = bumpedType || hitZ;
    if (bumpedType && hasMove && this.bumpCooldown <= 0) {
      this.bumpCooldown = this.running ? 0.45 : 0.36;
      if (this.onWallBump) this.onWallBump(bumpedType, this.running, this.eyePos);
    }
    // head bob & footsteps
    if (hasMove) {
      this.bobTime += dt * (this.running ? 11 : this.crouched ? 5 : 7.5); this.bobAmp = THREE.MathUtils.lerp(this.bobAmp, this.crouched ? 0.012 : 0.035, 0.1);
      this.stepTimer -= dt;
      const interval = this.running ? 0.32 : 0.48;
      if (this.stepTimer <= 0 && !this.crouched) { if (this.onFootstep) this.onFootstep(this.running); this.stepTimer = interval; }
    } else { this.bobAmp = THREE.MathUtils.lerp(this.bobAmp, 0, 0.1); }
    const targetH = this.crouched ? PLAYER.crouchHeight : PLAYER.standHeight;
    this.currentHeight = THREE.MathUtils.damp(this.currentHeight || PLAYER.standHeight, targetH, PLAYER.eyeHeightLerp, dt);
    const bobY = Math.sin(this.bobTime * 2) * this.bobAmp;
    this.camera.position.set(this.position.x, this.currentHeight + bobY, this.position.z);
    this.camera.rotation.order = 'YXZ'; this.camera.rotation.y = this.yaw; this.camera.rotation.x = this.pitch; this.camera.rotation.z = Math.sin(this.bobTime) * this.bobAmp * 0.3;
    // scanner lag / recoil / laser
    if (this.recoil > 0) this.recoil -= dt;
    const recoilZ = this.recoil > 0 ? -0.06 * (this.recoil / 0.12) : 0;
    this.scanner.position.set(this.scannerBase.x - this.lagYaw * 2.2, this.scannerBase.y - this.lagPitch * 2.2 + bobY * 0.6, this.scannerBase.z + recoilZ);
    this.scanner.rotation.set(this.lagPitch * 3, this.lagYaw * 3, 0);
    this.laserMat.opacity = this.recoil > 0 ? Math.max(0, (this.recoil / 0.12)) * 0.9 : (this.laserTimer > 0 ? 0.7 : 0);
    if (this.laserTimer > 0) this.laserTimer -= dt;
    return { dx, dz };
  }
  fireLaser() { this.laserTimer = 0.15; this.triggerRecoil(); }
  setLED(ready) { this.ledMat.color.setHex(ready ? 0x00ff66 : 0xff2222); if (!ready && Math.floor(performance.now() / 250) % 2 === 0) this.ledMat.color.setHex(0x440000); }
  collideType(pos, map) {
    const g = worldToGrid(pos.x, pos.z);
    if (cellAt(g.col, g.row) === 'H' && !this.crouched) return 'H';
    return map.collidesType ? map.collidesType(pos, PLAYER.radius) : (map.collides(pos, PLAYER.radius) ? 'W' : null);
  }
  wouldCollide(pos, map) { return !!this.collideType(pos, map); }
}
