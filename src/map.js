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
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.25})`;
    g.fillRect(Math.random() * 256, Math.random() * 96, 3 + Math.random() * 8, 8 + Math.random() * 25);
  }
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

function makeHazardTapeTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#181814'; g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#c89b14';
  for (let x = -32; x < 160; x += 28) {
    g.beginPath();
    g.moveTo(x, 32); g.lineTo(x + 14, 32); g.lineTo(x + 28, 0); g.lineTo(x + 14, 0);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

function makeBreakerPingTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,230,90,0.95)');
  grad.addColorStop(0.35, 'rgba(255,200,40,0.45)');
  grad.addColorStop(1, 'rgba(255,180,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.needsUpdate = true; return t;
}

export class Breaker {
  constructor(col, row, world, mesh, ledMat, edgesMatHolder) {
    this.col = col; this.row = row; this.position = new THREE.Vector3(world.x, 1.4, world.z);
    this.mesh = mesh; this.ledMat = ledMat; this.activated = false; this.edgesHolder = edgesMatHolder;
    this.blink = Math.random() * 2;
    this.light = null;
    this.pingSprite = null;
    this.pingTimer = 0;
    this.pingDelay = 0;
  }
}

export class WarehouseMap {
  constructor(scene, sonar) {
    this.scene = scene; this.sonar = sonar;
    this.colliders = []; // {minX,maxX,minZ,maxZ,type}
    this.breakers = [];
    this.freezerPositions = [];
    this.watchers = [];
    this.hidingSpots = [];
    this.exitPosition = null; this.exitCell = null; this.startPosition = null;
    this.exitOpenAnim = false; this.exitShutterY = 1.7; this.exitCollider = null;
    this.hidingCells = new Set();
    this.group = new THREE.Group(); scene.add(this.group);
    this.hazardTex = makeHazardTapeTexture();
    this.pingTex = makeBreakerPingTexture();
    this.build();
  }
  addCollider(cx, cz, hw, hd, type = 'W') {
    const col = { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, type, active: true };
    this.colliders.push(col);
    return col;
  }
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
    const floorGeo = new THREE.PlaneGeometry(MAP_COLS * CELL_SIZE, MAP_ROWS * CELL_SIZE);
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshLambertMaterial({ color: 0x0b0c0d, map: floorTex }));
    floor.rotation.x = -Math.PI / 2; this.group.add(floor);
    const ceil = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ color: 0x030304 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = CEILING_HEIGHT; this.group.add(ceil);

    // Subtle yellow safety stripes along the three main horizontal cross-aisles (rows 4, 7, 10)
    const stripeMat = new THREE.MeshLambertMaterial({ color: 0x4a3e0c });
    for (const row of [4, 7, 10]) {
      const { z } = gridToWorld(9, row);
      for (const dz of [-1.65, 1.65]) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry((MAP_COLS - 2) * CELL_SIZE, 0.14), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(0, 0.012, z + dz);
        this.group.add(stripe);
      }
    }

    // Floor grid lines every 2m with sonar shader
    const gridMat = this.sonar.makeMaterial(SONAR.colorWall);
    const pts = [];
    const W = MAP_COLS * CELL_SIZE / 2, D = MAP_ROWS * CELL_SIZE / 2;
    for (let x = -W; x <= W + 0.01; x += 2) { pts.push(new THREE.Vector3(x, 0.02, -D), new THREE.Vector3(x, 0.02, D)); }
    for (let z = -D; z <= D + 0.01; z += 2) { pts.push(new THREE.Vector3(-W, 0.02, z), new THREE.Vector3(W, 0.02, z)); }
    const gridGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this.group.add(new THREE.LineSegments(gridGeo, gridMat));

    // Hanging overhead aisle signs (AISLE 01 - 05 + EXIT -> S)
    const aisleDefs = [
      { col: 3, row: 4, label: 'AISLE 01' },
      { col: 7, row: 4, label: 'AISLE 02' },
      { col: 11, row: 4, label: 'AISLE 03' },
      { col: 15, row: 4, label: 'AISLE 04' },
      { col: 9, row: 7, label: 'AISLE 05' },
      { col: 9, row: 10, label: 'EXIT -> S' },
    ];
    for (const a of aisleDefs) {
      const { x, z } = gridToWorld(a.col, a.row);
      const signGeo = new THREE.BoxGeometry(2.2, 0.72, 0.08);
      const tex = makeAisleSignTexture(a.label);
      const signMat = a.label.startsWith('EXIT')
        ? new THREE.MeshBasicMaterial({ map: tex, fog: false })
        : new THREE.MeshLambertMaterial({ map: tex });
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(x, 6.2, z);
      this.group.add(sign);
      this.addEdges(sign, signGeo, SONAR.colorWall);
    }

    // Breaker candidates grouped: North, South-West, South-East
    const candidates = [];
    for (let r = 0; r < MAP_ROWS; r++) for (let c = 0; c < MAP_COLS; c++) if (WAREHOUSE_MAP[r][c] === 'B') candidates.push({ col: c, row: r });
    const north = candidates.filter(p => p.row <= 2);
    const west = candidates.filter(p => p.row > 2 && p.col < MAP_COLS / 2);
    const east = candidates.filter(p => p.row > 2 && p.col >= MAP_COLS / 2);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const chosen = [pick(north), pick(west), pick(east)].filter(Boolean);
    const chosenKeys = new Set(chosen.map(p => p.col + ',' + p.row));

    for (let r = 0; r < MAP_ROWS; r++) for (let c = 0; c < MAP_COLS; c++) {
      const ch = WAREHOUSE_MAP[r][c]; const { x, z } = gridToWorld(c, r);
      if (ch === 'H') {
        this.hidingCells.add(c + ',' + r);
        this.hidingSpots.push(new THREE.Vector3(x, 0.9, z));
      }
      if (ch === 'W' || ch === 'F') {
        const h = ch === 'F' ? 5 : CEILING_HEIGHT;
        const geo = new THREE.BoxGeometry(CELL_SIZE, h, CELL_SIZE);
        const mesh = this.solidMesh(geo, x, h / 2, z, ch === 'F' ? 0x060a0c : WALL_COLOR);
        this.addEdges(mesh, geo, SONAR.colorWall);
        this.addCollider(x, z, CELL_SIZE / 2, CELL_SIZE / 2, ch);
        if (ch === 'F') this.freezerPositions.push(new THREE.Vector3(x, 1.5, z));
      } else if (ch === 'R') {
        this.buildRack(x, z);
        this.addCollider(x, z, CELL_SIZE / 2, CELL_SIZE / 2, 'R');
      } else if (ch === 'E') {
        this.exitPosition = new THREE.Vector3(x, 0, z + CELL_SIZE * 0.28);
        this.exitCell = { col: c, row: r };
        this.startPosition = new THREE.Vector3(x, 0, z - CELL_SIZE * 0.55);
        // Animated steel shutter door + physical collider blocking exit until powerCount === 3
        const geo = new THREE.BoxGeometry(3.8, 3.6, 0.3);
        const door = this.solidMesh(geo, x, 1.8, z + CELL_SIZE / 2 - 0.15, 0x0a0f0a);
        const doorLines = this.addEdges(door, geo, SONAR.colorWall);
        this.exitDoor = door; this.exitDoorLines = doorLines;
        this.exitCollider = this.addCollider(x, z + CELL_SIZE / 2 - 0.15, CELL_SIZE / 2, 0.35, 'W');

        const outGlow = new THREE.Mesh(
          new THREE.PlaneGeometry(3.6, 3.6),
          new THREE.MeshBasicMaterial({ color: 0x88bbff, transparent: true, opacity: 0 })
        );
        outGlow.position.set(x, 1.8, z + CELL_SIZE / 2 - 0.01);
        outGlow.rotation.y = Math.PI;
        this.group.add(outGlow);
        this.exitOutGlow = outGlow;
        const outLight = new THREE.PointLight(0x88ccff, 0, 22);
        outLight.position.set(x, 2.2, z + CELL_SIZE / 2 - 0.6);
        this.group.add(outLight);
        this.exitOutLight = outLight;

        const signGeo = new THREE.BoxGeometry(1.7, 0.5, 0.1);
        const sign = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ color: 0x00dd55, fog: false }));
        sign.position.set(x, 3.9, z + CELL_SIZE / 2 - 0.4); this.group.add(sign);
        const pl = new THREE.PointLight(0x00ff55, 7, 14); pl.position.set(x, 3.6, z); this.group.add(pl); this.exitLight = pl;
      }
      if (ch === 'B' && chosenKeys.has(c + ',' + r)) this.buildBreaker(c, r, x, z);
      if (ch === 'H') this.buildHidingRack(x, z);
    }

    // High-Rack Watchers perched on top of 3rd-tier racks overlooking main corridors
    const watcherSpots = [
      { col: 3, row: 5, minPhase: 1 },
      { col: 15, row: 5, minPhase: 2 },
      { col: 9, row: 2, minPhase: 2 },
      { col: 5, row: 8, minPhase: 2 },
    ];
    for (const s of watcherSpots) {
      const { x, z } = gridToWorld(s.col, s.row);
      this.buildWatcher(x, z, s.minPhase);
    }
  }
  buildHidingRack(x, z) {
    // Full-height rack with bottom tier hollowed out + pale-blue sonar color + yellow-black hazard tape beam
    const hideColor = SONAR.colorHide;
    const postGeo = new THREE.BoxGeometry(0.22, RACK_HEIGHT, 0.22);
    [[-1.75, -1.65], [1.75, -1.65], [-1.75, 1.65], [1.75, 1.65]].forEach(([dx, dz]) => {
      const p = this.solidMesh(postGeo, x + dx, RACK_HEIGHT / 2, z + dz);
      this.addEdges(p, postGeo, hideColor);
    });
    // Overhead clearance beam at 1.15m with hazard tape texture
    const beamGeo = new THREE.BoxGeometry(CELL_SIZE * 0.92, 0.22, CELL_SIZE * 0.86);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshLambertMaterial({ map: this.hazardTex }));
    beam.position.set(x, 1.18, z);
    this.group.add(beam);
    this.addEdges(beam, beamGeo, hideColor);

    // Upper 2 shelf tiers with boxes (so it looks like a real rack with an empty bottom bay)
    for (let level = 1; level < 3; level++) {
      const y = 1.1 + level * 2.1;
      const shelfGeo = new THREE.BoxGeometry(CELL_SIZE * 0.92, 0.18, CELL_SIZE * 0.82);
      const shelf = this.solidMesh(shelfGeo, x, y, z, WALL_COLOR);
      this.addEdges(shelf, shelfGeo, hideColor);
      const boxGeo = new THREE.BoxGeometry(1.1, 0.9, 1.0);
      for (let i = 0; i < 3; i++) {
        const bx = x - 1.2 + i * 1.2, bz = z + (level % 2 ? 0.55 : -0.55);
        const b = this.solidMesh(boxGeo, bx, y + 0.55, bz, 0x080706);
        this.addEdges(b, boxGeo, hideColor);
      }
    }
  }
  buildWatcher(x, z, minPhase) {
    const root = new THREE.Group();
    root.position.set(x, 6.25, z);
    root.visible = false;
    const mat = new THREE.MeshBasicMaterial({ color: 0x040304 });
    const addPart = (geo, px, py, pz, parent = root) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); parent.add(m);
      const l = this.sonar.makeEdges(geo, SONAR.colorEnemy, 0.012); l.position.copy(m.position); parent.add(l);
      return { m, l };
    };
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
    const hl = this.sonar.makeEdges(hGeo, SONAR.colorEnemy, 0.012); hl.scale.copy(hm.scale).multiplyScalar(1.003); headPivot.add(hl);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xdd1118, fog: false });
    const eyeOffsets = [[-0.07, 0.05, 0.19], [0.06, 0.04, 0.19], [-0.03, 0.11, 0.18], [0.09, 0.10, 0.17], [0.01, -0.02, 0.20]];
    for (const [ex, ey, ez] of eyeOffsets) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 5), eyeMat);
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
      const dx = playerEye.x - w.basePos.x, dy = playerEye.y - w.basePos.y, dz = playerEye.z - w.basePos.z;
      const dist = Math.hypot(dx, dy, dz);
      w.root.rotation.y = Math.atan2(dx, dz);
      w.headPivot.rotation.x = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.9, 0.9);
      w.headPivot.rotation.z = Math.sin(performance.now() * 0.002 + w.basePos.x) * 0.28;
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
  openExit() {
    this.exitOpenAnim = true;
    if (this.exitCollider) this.exitCollider.active = false;
  }
  resetExit() {
    this.exitOpenAnim = false; this.exitShutterY = 1.8;
    if (this.exitCollider) this.exitCollider.active = true;
    if (this.exitDoor) this.exitDoor.position.y = 1.8;
    if (this.exitDoorLines) this.exitDoorLines.position.y = 1.8;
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
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), ledMat);
    led.position.set(x, 2.15, z - CELL_SIZE / 2 + 0.48); this.group.add(led);
    // Stage 3 (Near): Faint blinking red PointLight illuminating nearby floor & racks
    const bLight = new THREE.PointLight(0xff2222, 2.2, 7.5);
    bLight.position.set(x, 2.2, z - CELL_SIZE / 2 + 0.85);
    this.group.add(bLight);
    // Stage 1 (Far, Sonar-only): Through-wall subtle yellow ping sprite
    const pingMat = new THREE.SpriteMaterial({ map: this.pingTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const pingSprite = new THREE.Sprite(pingMat);
    pingSprite.position.set(x, 1.7, z - CELL_SIZE / 2 + 0.45);
    pingSprite.scale.set(2.2, 2.2, 1);
    pingSprite.renderOrder = 999;
    this.group.add(pingSprite);

    const lever = this.solidMesh(new THREE.BoxGeometry(0.12, 0.5, 0.12), x, 1.35, z - CELL_SIZE / 2 + 0.68, 0x222222);
    lever.rotation.x = 0.6;
    const br = new Breaker(c, r, { x, z: z - 1 }, mesh, ledMat, lines);
    br.lines = lines; br.led = led; br.lever = lever; br.light = bLight; br.pingSprite = pingSprite;
    this.breakers.push(br);
  }
  triggerBreakerSonarPing(origin) {
    for (const br of this.breakers) {
      if (br.activated) continue;
      const dist = br.position.distanceTo(origin);
      if (dist <= SONAR.maxRadius + 2) {
        br.pingDelay = dist / SONAR.speed;
        br.pingTimer = 1.25;
      }
    }
  }
  setBreakerActivated(br) {
    br.activated = true; br.ledMat.color.setHex(0x00ff66);
    br.lines.material = this.sonar.makeMaterial(SONAR.colorBreakerOn);
    if (br.lever) br.lever.rotation.x = -0.6;
    if (br.light) { br.light.color.setHex(0x00ff66); br.light.intensity = 1.4; }
    if (br.pingSprite) { br.pingSprite.material.opacity = 0; br.pingTimer = 0; }
  }
  isHidingAt(pos) { const g = worldToGrid(pos.x, pos.z); return this.hidingCells.has(g.col + ',' + g.row); }
  cellAtWorld(pos) { const g = worldToGrid(pos.x, pos.z); return { ...g, ch: WAREHOUSE_MAP[g.row]?.[g.col] ?? 'W' }; }
  collidesType(pos, radius) {
    for (const b of this.colliders) {
      if (!b.active) continue;
      if (pos.x + radius > b.minX && pos.x - radius < b.maxX && pos.z + radius > b.minZ && pos.z - radius < b.maxZ) return b.type;
    }
    return null;
  }
  collides(pos, radius) { return !!this.collidesType(pos, radius); }
  update(dt, t) {
    for (const br of this.breakers) {
      if (!br.activated) {
        br.blink += dt * 3.2;
        const on = Math.sin(br.blink) > 0;
        br.ledMat.color.setHex(on ? 0xff2222 : 0x440000);
        if (br.light) br.light.intensity = on ? 2.4 : 0.35;
        if (br.pingTimer > 0 && br.pingSprite) {
          if (br.pingDelay > 0) {
            br.pingDelay -= dt;
          } else {
            br.pingTimer -= dt;
            const r = Math.max(0, br.pingTimer / 1.25);
            br.pingSprite.material.opacity = r * 0.72;
            const s = 1.6 + (1 - r) * 1.4;
            br.pingSprite.scale.set(s, s, 1);
          }
        }
      }
    }
    if (this.exitOpenAnim && this.exitShutterY < 5.2) {
      this.exitShutterY = Math.min(5.2, this.exitShutterY + dt * 1.15);
      if (this.exitDoor) this.exitDoor.position.y = this.exitShutterY;
      if (this.exitDoorLines) this.exitDoorLines.position.y = this.exitShutterY;
      const ratio = (this.exitShutterY - 1.8) / (5.2 - 1.8);
      if (this.exitOutGlow) this.exitOutGlow.material.opacity = ratio * 0.6;
      if (this.exitOutLight) this.exitOutLight.intensity = ratio * 18;
    }
  }
}
