import * as THREE from 'three';
import { CELL_SIZE, CEILING_HEIGHT, RACK_HEIGHT, WAREHOUSE_MAP, MAP_ROWS, MAP_COLS, gridToWorld, worldToGrid, SONAR, WALL_COLOR } from './config.js';

function noiseTexture(base, variation) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${variation},${Math.random() * 0.14})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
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
    this.colliders = []; // {minX,maxX,minZ,maxZ}
    this.breakers = [];
    this.freezerPositions = [];
    this.exitPosition = null; this.exitCell = null; this.startPosition = null;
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
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ color: 0x050506 }));
    floor.rotation.x = -Math.PI / 2; this.group.add(floor);
    const ceil = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ color: 0x030304 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = CEILING_HEIGHT; this.group.add(ceil);
    // floor grid lines every 2m with sonar shader
    const gridMat = this.sonar.makeMaterial(SONAR.colorWall);
    const pts = [];
    const W = MAP_COLS * CELL_SIZE / 2, D = MAP_ROWS * CELL_SIZE / 2;
    for (let x = -W; x <= W + 0.01; x += 2) { pts.push(new THREE.Vector3(x, 0.02, -D), new THREE.Vector3(x, 0.02, D)); }
    for (let z = -D; z <= D + 0.01; z += 2) { pts.push(new THREE.Vector3(-W, 0.02, z), new THREE.Vector3(W, 0.02, z)); }
    const gridGeo = new THREE.BufferGeometry().setFromPoints(pts);
    this.group.add(new THREE.LineSegments(gridGeo, gridMat));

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
        const geo = new THREE.BoxGeometry(2.6, 3.4, 0.3);
        const door = this.solidMesh(geo, x, 1.7, z + CELL_SIZE / 2 - 0.15, 0x0a0f0a);
        this.addEdges(door, geo, SONAR.colorWall);
        const signGeo = new THREE.BoxGeometry(1.2, 0.35, 0.1);
        const sign = new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ color: 0x00aa44 }));
        sign.position.set(x, 3.7, z + CELL_SIZE / 2 - 0.4); this.group.add(sign);
        const pl = new THREE.PointLight(0x00ff55, 2.5, 7); pl.position.set(x, 3.5, z); this.group.add(pl); this.exitLight = pl; this.exitDoor = door;
      }
      if (ch === 'B' && chosenKeys.has(c + ',' + r)) this.buildBreaker(c, r, x, z);
      if (ch === 'H') {
        // side posts + top beam at 1.0m marking the crouch gap; centre stays open so the player can enter
        const postGeo = new THREE.BoxGeometry(0.25, 1.0, 0.25);
        [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([dx, dz]) => { const p = this.solidMesh(postGeo, x + dx, 0.5, z + dz); this.addEdges(p, postGeo, SONAR.colorWall); });
        const beamGeo = new THREE.BoxGeometry(CELL_SIZE * 0.9, 0.22, CELL_SIZE * 0.9);
        const beam = this.solidMesh(beamGeo, x, 1.05, z); this.addEdges(beam, beamGeo, SONAR.colorWall);
      }
    }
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
  // circle vs AABB, axis separated handled by player; here check single axis position
  collides(pos, radius) {
    for (const b of this.colliders) {
      if (pos.x + radius > b.minX && pos.x - radius < b.maxX && pos.z + radius > b.minZ && pos.z - radius < b.maxZ) return true;
    }
    return false;
  }
  update(dt, t) {
    for (const br of this.breakers) if (!br.activated) { br.blink += dt * 3; br.ledMat.color.setHex(Math.sin(br.blink) > 0 ? 0xff2222 : 0x440000); }
  }
}
