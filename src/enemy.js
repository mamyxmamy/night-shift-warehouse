import * as THREE from 'three';
import { CELL_SIZE, MAP_ROWS, MAP_COLS, gridToWorld, worldToGrid, cellAt, isWalkableEnemy, ENEMY, PHASES, SONAR } from './config.js';

export function bfsPath(start, goal) {
  if (start.col === goal.col && start.row === goal.row) return [goal];
  const key = (c, r) => c + ',' + r;
  const q = [start]; const prev = new Map(); const seen = new Set([key(start.col, start.row)]);
  while (q.length) {
    const cur = q.shift();
    for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nc = cur.col + dc, nr = cur.row + dr, k = key(nc, nr);
      if (seen.has(k) || !isWalkableEnemy(nc, nr)) continue;
      seen.add(k); prev.set(k, cur);
      if (nc === goal.col && nr === goal.row) {
        const path = [{ col: nc, row: nr }]; let p = cur;
        while (p) { path.unshift({ col: p.col, row: p.row }); p = prev.get(key(p.col, p.row)); }
        return path.slice(1);
      }
      q.push({ col: nc, row: nr });
    }
  }
  return [];
}
export function nearestWalkable(col, row) {
  if (isWalkableEnemy(col, row)) return { col, row };
  for (const [dc, dr] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) if (isWalkableEnemy(col + dc, row + dr)) return { col: col + dc, row: row + dr };
  return { col, row };
}
function randomWalkable() {
  while (true) { const c = 1 + Math.floor(Math.random() * (MAP_COLS - 2)), r = 1 + Math.floor(Math.random() * (MAP_ROWS - 2)); if (isWalkableEnemy(c, r)) return { col: c, row: r }; }
}

// Procedural eerie distorted face texture (zero assets)
function makeCreepyFaceTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#08080a';
  g.fillRect(0, 0, 128, 160);

  // Pale sickly skull/face smudge
  const grad = g.createRadialGradient(64, 72, 10, 64, 78, 62);
  grad.addColorStop(0, 'rgba(175,168,162,0.92)');
  grad.addColorStop(0.65, 'rgba(92,86,84,0.75)');
  grad.addColorStop(1, 'rgba(6,6,8,0)');
  g.fillStyle = grad;
  g.beginPath(); g.ellipse(64, 78, 48, 66, 0, 0, Math.PI * 2); g.fill();

  // Grimy vertical dark stains
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(10,5,5,${0.06 + Math.random() * 0.14})`;
    g.fillRect(Math.random() * 128, Math.random() * 160, 2 + Math.random() * 4, 8 + Math.random() * 20);
  }

  // Deep hollow eye sockets
  g.fillStyle = '#020102';
  g.beginPath(); g.ellipse(42, 62, 14, 18, -0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(86, 62, 14, 18, 0.15, 0, Math.PI * 2); g.fill();

  // Dark tear/blood streaks below sockets
  g.fillStyle = 'rgba(25,4,6,0.75)';
  g.fillRect(38, 76, 5, 28); g.fillRect(45, 78, 3, 18);
  g.fillRect(83, 76, 5, 32); g.fillRect(78, 79, 3, 20);

  // Stretched gaping jagged maw
  g.fillStyle = '#030001';
  g.beginPath();
  g.moveTo(32, 108);
  g.quadraticCurveTo(64, 96, 96, 108);
  g.quadraticCurveTo(92, 148, 64, 150);
  g.quadraticCurveTo(36, 148, 32, 108);
  g.fill();

  // Faint crooked teeth scratches inside mouth
  g.fillStyle = 'rgba(185,175,160,0.65)';
  for (let i = 0; i < 8; i++) {
    const tx = 40 + i * 6.5;
    g.fillRect(tx, 105 + Math.sin(i) * 2, 3, 7 + (i % 2) * 3);
    g.fillRect(tx + 1, 137 - (i % 2) * 2, 3, 6);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export class CartEnemy {
  constructor(scene, sonar) {
    this.state = 'INACTIVE'; this.position = new THREE.Vector3(0, 0, -999); this.path = []; this.pathIndex = 0;
    this.speed = 0; this.alertTimer = 0; this.searchTimer = 0; this.frenzyTimer = 0; this.targetCell = null;
    this.sway = 0; this.active = false; this.heading = 0;
    this.twitchTimer = 0; this.twitchAngle = 0; this.alertTiltDir = 1;
    this.group = new THREE.Group(); this.buildMesh(sonar); this.group.visible = false; scene.add(this.group);
  }
  buildMesh(sonar) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x050506 });
    const litDarkMat = new THREE.MeshLambertMaterial({ color: 0x181517 });
    const addBox = (w, h, d, x, y, z, parent = this.group, m = mat) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      const lines = sonar.makeEdges(geo, SONAR.colorEnemy);
      lines.position.copy(mesh.position);
      parent.add(lines);
      return { mesh, lines };
    };

    // ---- Shopping Cart ----
    addBox(1.12, 0.06, 0.78, 0, 0.55, -0.92);
    addBox(1.12, 0.06, 0.78, 0, 1.08, -0.92);
    addBox(0.06, 0.56, 0.78, -0.53, 0.82, -0.92);
    addBox(0.06, 0.56, 0.78, 0.53, 0.82, -0.92);
    addBox(1.12, 0.56, 0.06, 0, 0.82, -1.28);
    addBox(1.12, 0.56, 0.06, 0, 0.82, -0.56);
    addBox(1.04, 0.06, 0.06, 0, 1.14, -0.34); // handle
    // Uncanny lump / tangled cargo inside the cart basket
    const lumpGeo = new THREE.DodecahedronGeometry(0.32, 0);
    const lump = new THREE.Mesh(lumpGeo, mat);
    lump.position.set(0.04, 0.86, -0.92); lump.scale.set(1.25, 0.8, 0.95);
    this.group.add(lump);
    const lumpLines = sonar.makeEdges(lumpGeo, SONAR.colorEnemy);
    lumpLines.position.copy(lump.position); lumpLines.scale.copy(lump.scale).multiplyScalar(1.003);
    this.group.add(lumpLines);

    // Cart wheels
    const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10);
    [[-0.46, -1.2], [0.46, -1.2], [-0.46, -0.64], [0.46, -0.64]].forEach(([x, z]) => {
      const w = new THREE.Mesh(wheelGeo, mat); w.rotation.z = Math.PI / 2; w.position.set(x, 0.14, z); this.group.add(w);
      const l = sonar.makeEdges(wheelGeo, SONAR.colorEnemy); l.position.copy(w.position); l.rotation.copy(w.rotation); this.group.add(l);
    });

    // ---- Elongated Hunched Monster Body (~2.45m tall) ----
    this.bodyGroup = new THREE.Group();
    this.group.add(this.bodyGroup);

    // Long gaunt legs
    addBox(0.13, 1.12, 0.14, -0.18, 0.56, 0.22, this.bodyGroup, litDarkMat);
    addBox(0.13, 1.12, 0.14, 0.18, 0.56, 0.22, this.bodyGroup, litDarkMat);

    // Hunched slender torso leaning forward over the cart
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 1.1, 0.2);
    this.torsoPivot.rotation.x = -0.22; // hunched forward toward -Z
    this.bodyGroup.add(this.torsoPivot);

    addBox(0.56, 0.96, 0.26, 0, 0.48, 0, this.torsoPivot, litDarkMat);
    // Jagged rib / spine protrusions visible in sonar
    for (let i = 0; i < 4; i++) {
      addBox(0.64 - i * 0.04, 0.05, 0.32, 0, 0.22 + i * 0.19, 0.02, this.torsoPivot, mat);
    }
    // Crooked wide gaunt shoulders
    addBox(0.84, 0.16, 0.24, 0, 0.92, -0.02, this.torsoPivot, litDarkMat);

    // Unnaturally long bent arms reaching down to the cart handle
    const mkArm = (side) => {
      const upper = addBox(0.09, 0.68, 0.09, side * 0.4, 0.62, -0.14, this.torsoPivot, litDarkMat);
      upper.mesh.rotation.x = 0.45; upper.lines.rotation.x = 0.45;
      const fore = addBox(0.08, 0.66, 0.08, side * 0.38, 0.18, -0.36, this.torsoPivot, litDarkMat);
      fore.mesh.rotation.x = 0.95; fore.lines.rotation.x = 0.95;
      // Spindly claws gripping handle
      for (let f = -1; f <= 1; f++) {
        addBox(0.025, 0.025, 0.14, side * 0.38 + f * 0.035, 0.02, -0.62, this.torsoPivot, mat);
      }
    };
    mkArm(-1); mkArm(1);

    // ---- Long Neck & Distorted Head Pivot (for twitching / neck cocking) ----
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.98, -0.06);
    this.torsoPivot.add(this.headPivot);

    // Thin elongated neck
    addBox(0.11, 0.26, 0.11, 0, 0.12, -0.02, this.headPivot, litDarkMat);

    // Stretched skull
    const headGeo = new THREE.SphereGeometry(0.22, 12, 10);
    const head = new THREE.Mesh(headGeo, litDarkMat);
    head.position.set(0, 0.42, -0.04);
    head.scale.set(0.86, 1.38, 0.92);
    this.headPivot.add(head);
    const hl = sonar.makeEdges(headGeo, SONAR.colorEnemy);
    hl.position.copy(head.position); hl.scale.copy(head.scale).multiplyScalar(1.003);
    this.headPivot.add(hl);

    // Procedural eerie face plate on the front (-Z) of the skull
    const faceTex = makeCreepyFaceTexture();
    const faceMat = new THREE.MeshLambertMaterial({ map: faceTex, transparent: true, opacity: 0.96, side: THREE.FrontSide });
    const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.50), faceMat);
    facePlane.position.set(0, 0.42, -0.245);
    facePlane.rotation.y = Math.PI; // face toward -Z (enemy forward)
    this.headPivot.add(facePlane);

    // Two tiny dark-piercing red eyes (visible down dark aisles even without sonar!)
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xaa0c0c });
    const eyeGeo = new THREE.SphereGeometry(0.022, 6, 6);
    const leftEye = new THREE.Mesh(eyeGeo, this.eyeMat);
    leftEye.position.set(-0.068, 0.47, -0.252);
    const rightEye = new THREE.Mesh(eyeGeo, this.eyeMat);
    rightEye.position.set(0.068, 0.47, -0.252);
    this.headPivot.add(leftEye, rightEye);

    this.group.traverse(o => { o.frustumCulled = false; });
  }
  spawn(pos) { this.position.copy(pos); this.group.visible = true; this.active = true; this.state = 'PATROL'; this.path = []; this.pickPatrol(); this.syncMesh(0); }
  despawn() { this.active = false; this.group.visible = false; this.state = 'INACTIVE'; this.position.set(0, 0, -999); }
  cell() { return worldToGrid(this.position.x, this.position.z); }
  setPathTo(cell) { const goal = nearestWalkable(cell.col, cell.row); this.targetCell = goal; this.path = bfsPath(this.cell(), goal); this.pathIndex = 0; }
  pickPatrol() { this.setPathTo(randomWalkable()); }
  hearNoise(playerPos, phase, isFootstep) {
    if (!this.active) return;
    const cfg = PHASES[phase];
    const goalRaw = worldToGrid(playerPos.x, playerPos.z);
    const goal = cellAt(goalRaw.col, goalRaw.row) === 'H' ? nearestWalkable(goalRaw.col, goalRaw.row) : goalRaw;
    this.heardCell = goal;
    if (this.state === 'CHASE' || this.state === 'FRENZY') { this.setPathTo(goal); return; }
    if (cfg.alertTime > 0) {
      this.state = 'ALERT'; this.alertTimer = cfg.alertTime; this.alertGoal = goal;
      this.alertTiltDir = Math.random() < 0.5 ? 1 : -1;
    } else { this.state = 'CHASE'; this.setPathTo(goal); }
  }
  enterFrenzy(playerPos) { this.state = 'FRENZY'; this.frenzyTimer = 0; this.setPathTo(worldToGrid(playerPos.x, playerPos.z)); }
  update(dt, playerPos, phase) {
    if (!this.active) return;
    const cfg = PHASES[phase];
    this.sway += dt * (this.state === 'CHASE' || this.state === 'FRENZY' ? 16 : 5.5);
    if (this.state === 'ALERT') {
      this.alertTimer -= dt; this.speed = 0;
      if (this.alertGoal) { const w = gridToWorld(this.alertGoal.col, this.alertGoal.row); this.heading = Math.atan2(w.x - this.position.x, w.z - this.position.z); }
      if (this.alertTimer <= 0) { this.state = 'CHASE'; this.setPathTo(this.alertGoal); }
      this.syncMesh(dt); return;
    }
    if (this.state === 'SEARCH') {
      this.searchTimer -= dt; this.heading += Math.sin(this.searchTimer * 3.2) * dt * 1.8; this.speed = 0;
      if (this.searchTimer <= 0) { this.state = phase >= 3 ? 'FRENZY' : 'PATROL'; if (this.state === 'PATROL') this.pickPatrol(); }
      this.syncMesh(dt); return;
    }
    if (this.state === 'FRENZY') { this.frenzyTimer -= dt; if (this.frenzyTimer <= 0) { this.frenzyTimer = ENEMY.frenzyRepath; this.setPathTo(worldToGrid(playerPos.x, playerPos.z)); } this.speed = cfg.chaseSpeed; }
    else if (this.state === 'CHASE') this.speed = cfg.chaseSpeed;
    else if (this.state === 'PATROL') this.speed = cfg.patrolSpeed;
    // follow path
    if (this.path && this.pathIndex < this.path.length) {
      const node = this.path[this.pathIndex]; const w = gridToWorld(node.col, node.row);
      const dx = w.x - this.position.x, dz = w.z - this.position.z; const dist = Math.hypot(dx, dz);
      if (dist < 0.25) this.pathIndex++;
      else { this.heading = Math.atan2(dx, dz); this.position.x += (dx / dist) * this.speed * dt; this.position.z += (dz / dist) * this.speed * dt; }
    } else {
      if (this.state === 'PATROL') this.pickPatrol();
      else if (this.state === 'CHASE') { this.state = 'SEARCH'; this.searchTimer = ENEMY.searchTime; }
      else if (this.state === 'FRENZY') this.setPathTo(worldToGrid(playerPos.x, playerPos.z));
    }
    this.syncMesh(dt);
  }
  syncMesh(dt) {
    this.group.position.copy(this.position);
    this.group.position.y = Math.abs(Math.sin(this.sway)) * (this.state === 'CHASE' || this.state === 'FRENZY' ? 0.045 : 0.018);
    this.group.rotation.y = this.heading + Math.PI;
    this.group.rotation.z = Math.sin(this.sway) * (this.state === 'CHASE' || this.state === 'FRENZY' ? 0.04 : 0.014);

    if (!this.headPivot) return;

    // Uncanny head/neck animation + glowing eye intensity by state
    if (this.state === 'ALERT') {
      // Abrupt unnatural neck cock + tense micro-tremble
      this.headPivot.rotation.z = THREE.MathUtils.lerp(this.headPivot.rotation.z, 0.58 * this.alertTiltDir, Math.min(1, dt * 14));
      this.headPivot.rotation.y = (Math.random() - 0.5) * 0.08;
      this.headPivot.rotation.x = 0.14;
      this.eyeMat.color.setHex(0xff1818);
    } else if (this.state === 'CHASE' || this.state === 'FRENZY') {
      // Violent J-horror / Silent Hill high-frequency head spasm
      this.headPivot.rotation.z = (Math.random() - 0.5) * 0.72;
      this.headPivot.rotation.y = (Math.random() - 0.5) * 0.48;
      this.headPivot.rotation.x = 0.24 + (Math.random() - 0.5) * 0.22;
      this.torsoPivot.rotation.x = -0.34 + Math.sin(this.sway * 1.5) * 0.05;
      const pulse = Math.sin(this.sway * 3) > 0 ? 0xff2222 : 0xff6633;
      this.eyeMat.color.setHex(pulse);
    } else if (this.state === 'SEARCH') {
      this.headPivot.rotation.z = Math.sin(this.sway * 0.7) * 0.35;
      this.headPivot.rotation.y = Math.sin(this.sway * 0.5) * 0.55;
      this.headPivot.rotation.x = 0.08;
      this.torsoPivot.rotation.x = -0.22;
      this.eyeMat.color.setHex(0xcc1414);
    } else {
      // PATROL: eerie slow tilt with occasional sudden twitch
      this.twitchTimer -= dt;
      if (this.twitchTimer <= 0) {
        this.twitchAngle = Math.random() < 0.35 ? (Math.random() - 0.5) * 0.7 : 0;
        this.twitchTimer = this.twitchAngle !== 0 ? 0.14 : (1.2 + Math.random() * 2.4);
      }
      this.headPivot.rotation.z = Math.sin(this.sway * 0.35) * 0.22 + this.twitchAngle;
      this.headPivot.rotation.y = Math.sin(this.sway * 0.22) * 0.16;
      this.headPivot.rotation.x = 0.1;
      this.torsoPivot.rotation.x = -0.22;
      this.eyeMat.color.setHex(0x880a0a);
    }
  }
  distanceTo(pos) { return this.position.distanceTo(pos); }
}
