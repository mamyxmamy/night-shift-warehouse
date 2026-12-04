import * as THREE from 'three';
import { CELL_SIZE, CEILING_HEIGHT, RACK_HEIGHT, WAREHOUSE_MAP, MAP_ROWS, MAP_COLS, gridToWorld, worldToGrid, SONAR, WALL_COLOR } from './config.js';

function noiseTexture(base, variation) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${variation},${Math.random() * 0.14})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function makeAisleSignTexture(label) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#0c1210'; g.fillRect(0, 0, 256, 96);
  g.strokeStyle = '#3c524a'; g.lineWidth = 4; g.strokeRect(4, 4, 248, 88);
  g.fillStyle = '#a8c2b8'; g.font = 'bold 42px ui-monospace, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, 128, 50);
  // Grime streaks
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.25})`;
    g.fillRect(Math.random() * 256, Math.random() * 96, 3 + Math.random() * 8, 8 + Math.random() * 25);
  }
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

export class Breaker {
  constructor(col, row, world, mesh, ledMat, edgesMatHolder) {
    this.col = col; this.row = row; this.position = new THREE.Vector3(world.x, 1.4, world.z);
    this.mesh = mesh; this.ledMat = ledMat; this.activated = false; this.edgesHolder = edgesMatHolder; this.blink = Math.random() * 2;
  }
}

export class WarehouseMap {
  constructor(scene, sonar) {
    this.scene = scene; this.sonar = sonar;
    this.colliders = [];
    this.breakers = [];
    this.freezerPositions = [];
    this.watchers = [];
    this.exitPosition = null; this.exitCell = null; this.startPosition = null;
    this.exitOpenAnim = false; this.exitShutterY = 1.7;
    this.hidingCells = new Set();
    this.group = new THREE.Group(); scene.add(this.group);
    this.build();
  }
  addCollider(cx, cz, hw, hd) { this.colliders.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd }); }
  solidMesh(geo, x, y, z, color = WALL_COLOR) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    m.position.set(x, y, z); this.group.add(m); return m;
  }
  addEdges(mesh, geo, color) {
    const lines = this.sonar.makeEdges(geo, color); lines.position.copy(mesh.position); lines.rotation.copy(mesh.rotation); this.group.add(lines); return lines;
  }
  build() {
    const floorTex = noiseTexture('#070708', '255,255,255');
    floorTex.repeat.set(MAP_COLS * 2, MAP_ROWS * 2);
    // floor + ceiling as occluders
    const floorGeo = new THREE.PlaneGeometry(MAP_COLS * CELL_SIZE, MAP_ROWS * CELL_SIZE);
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ color: 0x0b0c0d, map: floorTex }));
    floor.rotation.x = -Math.PI / 2; this.group.add(floor);
    const ceil = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ color: 0x030304 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = CEILING_HEIGHT; this.group.add(ceil);

    // Subtle yellow safety stripes along the two main horizontal cross-aisles (rows 4 & 7)
    const stripeMat = new THREE.MeshLambertMaterial({ color: 0x4a3e0c });
    for (const row of [4, 7]) {
      const { z } = gridToWorld(7, row);
      for (const dz of [-1.65, 1.65]) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry((MAP_COLS - 2) * CELL_SIZE, 0.14), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(0, 0.012, z + dz);
        this.group.add(stripe);
      }
    }

    // floor grid lines every 2m with sonar shader
    const gridMat = this.sonar.makeMaterial(SONAR.colorWall);
    const pts = [];
    const W = MAP_COLS * CELL_SIZE / 2, D = MAP_ROWS * CELL_SIZE / 2;
    for (let x = -W; x <= W + 0.01; x += 2) { pts.push(new THREE.Vector3(x, 0.02, -D), new THREE.Vector3(x, 0.02, D)); }
    for (let z = -D; z <= D + 0.01; z += 2) { pts.push(new THREE.Vector3(-W, 0.02, z), new THREE.Vector3(W, 0.02, z)); }
    const gridGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this.group.add(new THREE.LineSegments(gridGeo, gridMat));

    // Hanging overhead aisle signs
    const aisleDefs = [
      { col: 3, row: 4, label: 'AISLE 01' },
      { col: 7, row: 4, label: 'AISLE 02' },
      { col: 11, row: 4, label: 'AISLE 03' },
      { col: 7, row: 7, label: 'EXIT -> S' },
    ];
    for (const a of aisleDefs) {
      const { x, z } = gridToWorld(a.col, a.row);
      const signGeo = new THREE.BoxGeometry(2.2, 0.72, 0.08);
      const tex = makeAisleSignTexture(a.label);
      const signMat = new THREE.MeshLambertMaterial({ map: tex });
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(x, 6.2, z);
      this.group.add(sign);
      this.addEdges(sign, signGeo, SONAR.colorWall);
    }

    // breaker candidates grouped
    const candidates = [];
    for (let r = 0; r < MAP_ROWS; r++) for (let c = 0; c < MAP_COLS; c++) if (WAREHOUSE_MAP[r][c] === 'B') candidates.push({ col: c, row: r });
    const north = candidates.filter(p => p.row <= 1);
    const west = candidates.filter(p => p.row > 1 && p.col <= 3);
    const east = candidates.filter(p => p.row > 1 && p.col > 3);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const chosen = [pick(north), pick(west), pick(east)].filter(Boolean);
    const chosenKeys = new Set(chosen.map(p => p.col + ',' + p.row));

    for (let r = 0; r < MAP_ROWS; r++) for (let c = 0; c < MAP_COLS; c++) {
      const ch = WAREHOUSE_MAP[r][c]; const { x, z } = gridToWorld(c, r);
      if (ch === 'H') this.hidingCells.add(c + ',' + r);
      if (ch === 'W' || ch === 'F') {
        const h = ch === 'F' ? 5 : CEILING_HEIGHT;
        const geo = new THREE.BoxGeometry(CELL_SIZE, h, CELL_SIZE);
        const mesh = this.solidMesh(geo, x, h / 2, z, ch === 'F' ? 0x060a0c : WALL_COLOR);
        this.addEdges(mesh, geo, SONAR.colorWall); this.addCollider(x, z, CELL_SIZE / 2, CELL_SIZE / 2);
        if (ch === 'F') this.freezerPositions.push(new THREE.Vector3(x, 1.5, z));
      } else if (ch === 'R') {
        this.buildRack(x, z); this.addCollider(x, z, CELL_SIZE / 2, CELL_SIZE / 2);
      } else if (ch === 'E') {
        this.exitPosition = new THREE.Vector3(x, 0, z + CELL_SIZE * 0.3); this.exitCell = { col: c, row: r };
        this.startPosition = new THREE.Vector3(x, 0, z - CELL_SIZE * 0.4);
        // Animated steel shutter door
        const geo = new THREE.BoxGeometry(2.8, 3.4, 0.25);
        const door = this.solidMesh(geo, x, 1.7, z + CELL_SIZE / 2 - 0.15, 0x0a0f0a);
        const doorLines = this.addEdges(door, geo, SONAR.colorWall);
        this.exitDoor = door; this.exitDoorLines = doorLines;
        // Cold outdoor street-glow behind the shutter (revealed when shutter rises)
        const outGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(2.8, 3.4),
          new THREE.MeshBasicMaterial({ color: 0x88bbff, transparent: true, opacity: 0 })
        );
        outGlow.position.set(x, 1.7, z + CELL_SIZE / 2 - 0.02);
        outGlow.rotation.y = Math.PI;
        this.group.add(outGlow);
        this.exitOutGlow = outGlow;
        const outLight = new THREE.PointLight(0x88ccff, 0, 18);
        outLight.position.set(x, 2.2, z + CELL_SIZE / 2 - 0.6);
        this.group.add(outLight);
        this.exitOutLight = outLight;

        const signGeo = new THREE.BoxGeometry(1.2, 0.35, 0.1);
        const sign = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ color: 0x00aa44 }));
        sign.position.set(x, 3.7, z + CELL_SIZE / 2 - 0.4); this.group.add(sign);
        const pl = new THREE.PointLight(0x00ff55, 2.5, 7); pl.position.set(x, 3.5, z); this.group.add(pl); this.exitLight = pl;
      }
      if (ch === 'B' && chosenKeys.has(c + ',' + r)) this.buildBreaker(c, r, x, z);
      if (ch === 'H') {
        const postGeo = new THREE.BoxGeometry(0.25, 1.0, 0.25);
        [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([dx, dz]) => { const p = this.solidMesh(postGeo, x + dx, 0.5, z + dz); this.addEdges(p, postGeo, SONAR.colorWall); });
        const beamGeo = new THREE.BoxGeometry(CELL_SIZE * 0.9, 0.22, CELL_SIZE * 0.9);
        const beam = this.solidMesh(beamGeo, x, 1.05, z); this.addEdges(beam, beamGeo, SONAR.colorWall);
      }
    }

    // High-Rack Watchers perched on top of 3rd-tier racks overlooking main corridors
    const watcherSpots = [
      { col: 4, row: 5, minPhase: 1 },
      { col: 10, row: 5, minPhase: 2 },
      { col: 7, row: 2, minPhase: 2 },
    ];
    for (const s of watcherSpots) {
      const { x, z } = gridToWorld(s.col, s.row);
      this.buildWatcher(x, z, s.minPhase);
    }
  }
  buildWatcher(x, z, minPhase) {
    const root = new THREE.Group();
    root.position.set(x, 6.25, z);
    root.visible = false;
    const mat = new THREE.MeshBasicMaterial({ color: 0x040304 });
    const addPart = (geo, px, py, pz, parent = root) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); parent.add(m);
      const l = this.sonar.makeEdges(geo, SONAR.colorEnemy); l.position.copy(m.position); parent.add(l);
      return { m, l };
    };
    // Crouching spider-like hunched torso & splayed spindly limbs hanging over shelf edge
    addPart(new THREE.BoxGeometry(0.55, 0.42, 0.45), 0, 0.22, 0);
    for (const sx of [-1, 1]) {
      const arm = addPart(new THREE.BoxGeometry(0.08, 0.95, 0.08), sx * 0.36, -0.15, 0.38);
      arm.m.rotation.x = 0.55; arm.l.rotation.x = 0.55;
      const leg = addPart(new THREE.BoxGeometry(0.09, 0.72, 0.09), sx * 0.32, 0.12, -0.25);
      leg.m.rotation.x = -0.65; leg.l.rotation.x = -0.65;
    }
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.36, 0.25);
    root.add(headPivot);
    const hGeo = new THREE.SphereGeometry(0.22, 10, 8);
    const hm = new THREE.Mesh(hGeo, mat); hm.scale.set(0.85, 1.35, 0.95); headPivot.add(hm);
    const hl = this.sonar.makeEdges(hGeo, SONAR.colorEnemy); hl.scale.copy(hm.scale).multiplyScalar(1.003); headPivot.add(hl);
    // Unsettling asymmetric cluster of 5 tiny uneven red eyes peering down
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xdd1118 });
    const eyeOffsets = [[-0.07, 0.05, 0.19], [0.06, 0.04, 0.19], [-0.03, 0.11, 0.18], [0.09, 0.10, 0.17], [0.01, -0.02, 0.20]];
    for (const [ex, ey, ez] of eyeOffsets) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.016, 5, 5), eyeMat);
      e.position.set(ex, ey, ez); headPivot.add(e);
    }
    this.group.add(root);
    this.watchers.push({
      root, headPivot, basePos: new THREE.Vector3(x, 6.25, z),
      minPhase, state: 'idle', retreatT: 0, cooldown: 0
    });
  }
  updateWatchers(dt, playerEye, cameraDir, powerCount, onRetreat) {
    for (const w of this.watchers) {
      if (powerCount < w.minPhase) { w.root.visible = false; continue; }
      if (w.cooldown > 0) { w.cooldown -= dt; w.root.visible = false; continue; }
      w.root.visible = true;
      if (w.state === 'retreating') {
        w.retreatT += dt;
        w.root.position.y = w.basePos.y - w.retreatT * 2.2;
        w.headPivot.rotation.z = (Math.random() - 0.5) * 0.9;
        if (w.retreatT >= 0.45) {
          w.state = 'idle'; w.retreatT = 0; w.cooldown = 28 + Math.random() * 18;
          w.root.position.copy(w.basePos); w.root.visible = false;
        }
        continue;
      }
      // Track player silently from above
      const dx = playerEye.x - w.basePos.x, dy = playerEye.y - w.basePos.y, dz = playerEye.z - w.basePos.z;
      const dist = Math.hypot(dx, dy, dz);
      w.root.rotation.y = Math.atan2(dx, dz);
      w.headPivot.rotation.x = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.9, 0.9);
      w.headPivot.rotation.z = Math.sin(performance.now() * 0.002 + w.basePos.x) * 0.28;
      // If player looks UP directly at the watcher within 16m, it twitches & scuttles away
      if (dist < 16 && cameraDir.y > 0.22) {
        const toW = new THREE.Vector3(-dx, -dy, -dz).normalize();
        if (cameraDir.dot(toW) > 0.72) {
          w.state = 'retreating'; w.retreatT = 0;
          if (onRetreat) onRetreat(w.basePos);
        }
      }
    }
  }
  resetWatchers() {
    for (const w of this.watchers) {
      w.state = 'idle'; w.retreatT = 0; w.cooldown = 0;
      w.root.position.copy(w.basePos); w.root.visible = false;
    }
  }
  openExit() { this.exitOpenAnim = true; }
  resetExit() {
    this.exitOpenAnim = false; this.exitShutterY = 1.7;
    if (this.exitDoor) this.exitDoor.position.y = 1.7;
    if (this.exitDoorLines) this.exitDoorLines.position.y = 1.7;
    if (this.exitOutGlow) this.exitOutGlow.material.opacity = 0;
    if (this.exitOutLight) this.exitOutLight.intensity = 0;
  }
  buildRack(x, z) {
    const frameMat = WALL_COLOR;
    for (let level = 0; level < 3; level++) {
      const y = 1.1 + level * 2.1;
      const shelfGeo = new THREE.BoxGeometry(CELL_SIZE * 0.92, 0.18, CELL_SIZE * 0.82);
      const shelf = this.solidMesh(shelfGeo, x, y, z, frameMat); this.addEdges(shelf, shelfGeo, SONAR.colorWall);
      const boxGeo = new THREE.BoxGeometry(1.1, 0.9, 1.0);
      for (let i = 0; i < 3; i++) {
        const bx = x - 1.2 + i * 1.2, bz = z + (level % 2 ? 0.6 : -0.6);
        const b = this.solidMesh(boxGeo, bx, y + 0.55, bz, 0x080706); this.addEdges(b, boxGeo, SONAR.colorWall);
      }
    }
    const postGeo = new THREE.BoxGeometry(0.22, RACK_HEIGHT, 0.22);
    [[-1.8, -1.5], [1.8, -1.5], [-1.8, 1.5], [1.8, 1.5]].forEach(([dx, dz]) => { const p = this.solidMesh(postGeo, x + dx, RACK_HEIGHT / 2, z + dz); this.addEdges(p, postGeo, SONAR.colorWall); });
  }
  buildBreaker(c, r, x, z) {
    const geo = new THREE.BoxGeometry(0.9, 1.3, 0.35);
    const mesh = this.solidMesh(geo, x, 1.4, z - CELL_SIZE / 2 + 0.45, 0x0c0c08);
    const lines = this.sonar.makeEdges(geo, SONAR.colorBreakerOff); lines.position.copy(mesh.position); this.group.add(lines);
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.06), ledMat); led.position.set(x + 0.25, 1.85, z - CELL_SIZE / 2 + 0.68); this.group.add(led);
    const lever = this.solidMesh(new THREE.BoxGeometry(0.12, 0.5, 0.12), x, 1.35, z - CELL_SIZE / 2 + 0.68, 0x222222);
    lever.rotation.x = 0.6;
    const br = new Breaker(c, r, { x, z: z - 1 }, mesh, ledMat, lines);
    br.lines = lines; br.led = led; br.lever = lever;
    this.breakers.push(br);
  }
  setBreakerActivated(br) {
    br.activated = true; br.ledMat.color.setHex(0x00ff66);
    br.lines.material = this.sonar.makeMaterial(SONAR.colorBreakerOn);
    if (br.lever) br.lever.rotation.x = -0.6;
  }
  isHidingAt(pos) { const g = worldToGrid(pos.x, pos.z); return this.hidingCells.has(g.col + ',' + g.row); }
  cellAtWorld(pos) { const g = worldToGrid(pos.x, pos.z); return { ...g, ch: WAREHOUSE_MAP[g.row]?.[g.col] ?? 'W' }; }
  collides(pos, radius) {
    for (const b of this.colliders) {
      if (pos.x + radius > b.minX && pos.x - radius < b.maxX && pos.z + radius > b.minZ && pos.z - radius < b.maxZ) return true;
    }
    return false;
  }
  update(dt, t) {
    for (const br of this.breakers) if (!br.activated) { br.blink += dt * 3; br.ledMat.color.setHex(Math.sin(br.blink) > 0 ? 0xff2222 : 0x440000); }
    // Exit shutter rising animation
    if (this.exitOpenAnim && this.exitShutterY < 5.0) {
      this.exitShutterY = Math.min(5.0, this.exitShutterY + dt * 1.15);
      if (this.exitDoor) this.exitDoor.position.y = this.exitShutterY;
      if (this.exitDoorLines) this.exitDoorLines.position.y = this.exitShutterY;
      const ratio = (this.exitShutterY - 1.7) / (5.0 - 1.7);
      if (this.exitOutGlow) this.exitOutGlow.material.opacity = ratio * 0.55;
      if (this.exitOutLight) this.exitOutLight.intensity = ratio * 14;
    }
  }
}
