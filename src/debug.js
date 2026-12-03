import * as THREE from 'three';
import { WAREHOUSE_MAP, MAP_ROWS, MAP_COLS } from './config.js';

export class DebugSystem {
  constructor(scene, canvas) {
    this.enabled = false; this.invincible = false; this.scene = scene;
    this.canvas = canvas; this.ctx = canvas ? canvas.getContext('2d') : null;
    this.ambient = new THREE.AmbientLight(0xffffff, 2.2); this.ambient.visible = false; scene.add(this.ambient);
    this.savedFog = null;
  }
  toggle(scene) {
    this.enabled = !this.enabled; this.invincible = this.enabled; this.ambient.visible = this.enabled;
    if (this.enabled) { this.savedFog = scene.fog; scene.fog = null; if (this.canvas) this.canvas.style.display = 'block'; }
    else { scene.fog = this.savedFog; if (this.canvas) this.canvas.style.display = 'none'; }
    return this.enabled;
  }
  draw(playerPos, enemy, map) {
    if (!this.enabled || !this.ctx) return;
    const c = this.ctx, cw = this.canvas.width, ch = this.canvas.height;
    const sx = cw / MAP_COLS, sy = ch / MAP_ROWS;
    c.clearRect(0, 0, cw, ch); c.fillStyle = 'rgba(0,10,10,0.85)'; c.fillRect(0, 0, cw, ch);
    for (let r = 0; r < MAP_ROWS; r++) for (let col = 0; col < MAP_COLS; col++) {
      const ch2 = WAREHOUSE_MAP[r][col];
      c.fillStyle = ch2 === 'W' || ch2 === 'R' || ch2 === 'F' ? '#335' : ch2 === 'H' ? '#0a5' : ch2 === 'E' ? '#0f0' : '#111';
      c.fillRect(col * sx + 1, r * sy + 1, sx - 2, sy - 2);
    }
    for (const b of map.breakers) { c.fillStyle = b.activated ? '#0f6' : '#fd0'; c.fillRect(b.col * sx + 3, b.row * sy + 3, sx - 6, sy - 6); }
    // BFS path red line
    if (enemy && enemy.active && enemy.path && enemy.path.length) {
      c.strokeStyle = '#f00'; c.lineWidth = 2; c.beginPath();
      const ec = enemy.cell(); c.moveTo((ec.col + 0.5) * sx, (ec.row + 0.5) * sy);
      for (let i = enemy.pathIndex; i < enemy.path.length; i++) c.lineTo((enemy.path[i].col + 0.5) * sx, (enemy.path[i].row + 0.5) * sy);
      c.stroke();
    }
    const toCell = (p) => ({ x: (p.x / 4 + (MAP_COLS - 1) / 2 + 0.5) * sx, y: (p.z / 4 + (MAP_ROWS - 1) / 2 + 0.5) * sy });
    // worldToGrid inverse for drawing: use helper via map coords computed in main? use formula above approx via grid conversion duplicated
    const drawDot = (pos, color, r = 5) => { const col = Math.round(pos.x / 4 + (MAP_COLS - 1) / 2), row = Math.round(pos.z / 4 + (MAP_ROWS - 1) / 2); c.fillStyle = color; c.beginPath(); c.arc((col + 0.5) * sx, (row + 0.5) * sy, r, 0, Math.PI * 2); c.fill(); };
    drawDot(playerPos, '#0ff', 5);
    if (enemy && enemy.active) drawDot(enemy.position, '#f22', 6);
    c.fillStyle = '#fff'; c.font = '11px monospace'; c.fillText('DEBUG F2  INVINCIBLE', 6, ch - 6);
  }
}
