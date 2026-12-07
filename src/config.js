export const CELL_SIZE = 4.0;
export const CEILING_HEIGHT = 8.0;
export const RACK_HEIGHT = 6.5;
export const WALL_COLOR = 0x050506;
export const FOG_COLOR = 0x020203;
export const FOG_DENSITY = 0.115;

// 19x15 (76m x 60m) expanded warehouse map
// W: Wall, F: Freezer (North), R: Giant Rack, H: Hiding Gap (crouch only),
// B: Breaker candidate (West / East / North), E: Start & Exit (sealed on both sides)
export const WAREHOUSE_MAP = [
  "WWWWWWWFFFFFWWWWWWW",
  "W..B...........B..W",
  "W.RRR.RRR.RRR.RRR.W",
  "W.RHR.R.R.R.R.RHR.W",
  "W.................W",
  "W.RRR.R.R.R.R.RRR.W",
  "W.R.R.RHR.RHR.R.R.W",
  "W.................W",
  "W.RRR.R.R.R.R.RRR.W",
  "W.RHR.R.R.R.R.RHR.W",
  "W.................W",
  "W.RRR.RRR.RRR.RRR.W",
  "W.R.R...RHR...R.R.W",
  "W..B...........B..W",
  "WWWWWWWWWEWWWWWWWWW",
];
export const MAP_ROWS = WAREHOUSE_MAP.length;
export const MAP_COLS = WAREHOUSE_MAP[0].length;

export const PLAYER = {
  radius: 0.45,
  walkSpeed: 3.8,
  runSpeed: 7.5,
  crouchSpeed: 1.8,
  standHeight: 1.65,
  crouchHeight: 0.85,
  staminaMax: 140,
  staminaDrain: 20,
  staminaRegen: 18,
  staminaRegenIdle: 24,
  exhaustTime: 2.5,
  runNoiseRadius: 15,
  crashNoiseRadius: 20,
  eyeHeightLerp: 10,
};

export const SONAR = {
  speed: 13.0,
  maxRadius: 30.0,
  tailWidth: 5.0,
  persist: 13.0,
  cooldown: 3.0,
  hearingRange: 48,
  colorWall: 0x00ffcc,
  colorHide: 0x55aaff,
  colorBreakerOff: 0xffdd00,
  colorBreakerOn: 0x00ff66,
  colorEnemy: 0xff1122,
};

export const BREAKER = { interactDistance: 2.6, holdTime: 1.8, leakRadius: 14 };

export const ENEMY = { captureDistance: 2.2, searchTime: 2.0, frenzyRepath: 4.0 };

export const PHASES = [
  { power: 0, state: 'INACTIVE', patrolSpeed: 0, chaseSpeed: 0, alertTime: 0 },
  { power: 1, state: 'PATROL', patrolSpeed: 2.4, chaseSpeed: 6.2, alertTime: 0.85 },
  { power: 2, state: 'PATROL', patrolSpeed: 3.0, chaseSpeed: 7.0, alertTime: 0.55 },
  { power: 3, state: 'FRENZY', patrolSpeed: 3.0, chaseSpeed: 6.8, alertTime: 0 },
];

export function gridToWorld(col, row) {
  return {
    x: (col - (MAP_COLS - 1) / 2) * CELL_SIZE,
    z: (row - (MAP_ROWS - 1) / 2) * CELL_SIZE,
  };
}
export function worldToGrid(x, z) {
  return {
    col: Math.round(x / CELL_SIZE + (MAP_COLS - 1) / 2),
    row: Math.round(z / CELL_SIZE + (MAP_ROWS - 1) / 2),
  };
}
export function cellAt(col, row) {
  if (row < 0 || row >= MAP_ROWS || col < 0 || col >= MAP_COLS) return 'W';
  return WAREHOUSE_MAP[row][col];
}
export function isWalkablePlayer(col, row, crouched) {
  const c = cellAt(col, row);
  if (c === 'H') return !!crouched;
  return c === '.' || c === 'B' || c === 'E';
}
export function isWalkableEnemy(col, row) {
  const c = cellAt(col, row);
  return c === '.' || c === 'B' || c === 'E';
}
