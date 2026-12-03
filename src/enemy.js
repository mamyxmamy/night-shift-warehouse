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

export class CartEnemy {
  constructor(scene, sonar) {
    this.state = 'INACTIVE'; this.position = new THREE.Vector3(0, 0, -999); this.path = []; this.pathIndex = 0;
    this.speed = 0; this.alertTimer = 0; this.searchTimer = 0; this.frenzyTimer = 0; this.targetCell = null; this.sway = 0; this.active = false; this.heading = 0;
    this.group = new THREE.Group(); this.buildMesh(sonar); this.group.visible = false; scene.add(this.group);
  }
  buildMesh(sonar) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x050506 });
    const addBox = (w, h, d, x, y, z, m = mat) => { const geo = new THREE.BoxGeometry(w, h, d); const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); this.group.add(mesh); const lines = sonar.makeEdges(geo, SONAR.colorEnemy); lines.position.copy(mesh.position); this.group.add(lines); return mesh; };
    // cart basket frame
    addBox(1.1, 0.06, 0.7, 0, 0.55, -0.9); addBox(1.1, 0.06, 0.7, 0, 1.05, -0.9);
    addBox(0.06, 0.55, 0.7, -0.52, 0.8, -0.9); addBox(0.06, 0.55, 0.7, 0.52, 0.8, -0.9);
    addBox(1.1, 0.55, 0.06, 0, 0.8, -1.22); addBox(1.1, 0.55, 0.06, 0, 0.8, -0.58);
    addBox(1.0, 0.06, 0.06, 0, 1.1, -0.35); // handle
    // wheels
    const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10);
    [[-0.45, -1.15], [0.45, -1.15], [-0.45, -0.65], [0.45, -0.65]].forEach(([x, z]) => { const w = new THREE.Mesh(wheelGeo, mat); w.rotation.z = Math.PI / 2; w.position.set(x, 0.14, z); this.group.add(w); const l = sonar.makeEdges(wheelGeo, SONAR.colorEnemy); l.position.copy(w.position); l.rotation.copy(w.rotation); this.group.add(l); });
    // faceless tall figure behind cart
    addBox(0.5, 1.15, 0.28, 0, 1.15, 0.15); // torso leaning
    const headGeo = new THREE.SphereGeometry(0.21, 10, 8); const head = new THREE.Mesh(headGeo, mat); head.position.set(0, 2.05, 0.05); head.scale.set(0.85, 1.25, 0.9); this.group.add(head);
    const hl = sonar.makeEdges(headGeo, SONAR.colorEnemy); hl.position.copy(head.position); hl.scale.copy(head.scale).multiplyScalar(1.002); this.group.add(hl);
    addBox(0.11, 0.85, 0.11, -0.32, 1.45, -0.25); addBox(0.11, 0.85, 0.11, 0.32, 1.45, -0.25); // arms to handle
    addBox(0.14, 0.95, 0.14, -0.16, 0.48, 0.15); addBox(0.14, 0.95, 0.14, 0.16, 0.48, 0.15); // legs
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
    if (cfg.alertTime > 0) { this.state = 'ALERT'; this.alertTimer = cfg.alertTime; this.alertGoal = goal; }
    else { this.state = 'CHASE'; this.setPathTo(goal); }
  }
  enterFrenzy(playerPos) { this.state = 'FRENZY'; this.frenzyTimer = 0; this.setPathTo(worldToGrid(playerPos.x, playerPos.z)); }
  update(dt, playerPos, phase) {
    if (!this.active) return;
    const cfg = PHASES[phase];
    this.sway += dt * (this.state === 'CHASE' || this.state === 'FRENZY' ? 14 : 6);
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
  syncMesh(dt) { this.group.position.copy(this.position); this.group.position.y = Math.abs(Math.sin(this.sway)) * 0.02; this.group.rotation.y = this.heading + Math.PI; this.group.rotation.z = Math.sin(this.sway) * 0.015; }
  distanceTo(pos) { return this.position.distanceTo(pos); }
}
