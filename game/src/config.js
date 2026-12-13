// Lantern Labyrinth tuning: canvas layout, palette and per-level difficulty.
export const VIEW = { w: 1280, h: 800 };
export const MAZE_BOX = { x: 24, y: 92, w: 872, h: 684 };
export const SIDE_BOX = { x: 920, y: 92, w: 336, h: 684 };

export const PALETTE = {
  bg: '#0a0e24', panel: '#1c2350', panelEdge: '#4a57a8',
  floor: '#1d2552', floorAlt: '#181f42', floorSeen: '#4856a2', floorSeenAlt: '#3e4c94',
  wall: '#6d5ac0', wallTop: '#cdb4ff', wallShadow: '#0c1130',
  gold: '#ffd23e', goldDeep: '#e08a1e', teal: '#2effd2', coral: '#ff7a59',
  ink: '#f2f4ff', dim: '#b3bdf0', faint: '#7d89c4', danger: '#ff4d6d',
  violet: '#9a7bff', green: '#5ee08a',
};

export function levelSpec(level) {
  return {
    cols: Math.min(13 + level * 2, 27),
    rows: Math.min(9 + level + Math.floor(level / 2), 17),
    time: 72 + level * 16,
    enemies: Math.min(1 + level, 6),
    enemySpeed: Math.min(1.18 + level * 0.13, 2.05),
    gems: 8 + level * 3,
    stars: 2,
    clocks: 2,
    gates: Math.min(2 + level, 5),
    braid: 0.10 + Math.min(level * 0.012, 0.08),
  };
}

export const PLAYER_SPEED = 4.6;      // cells per second
export const PLAYER_RADIUS = 0.30;    // in cell units
export const DASH_TIME = 0.32;
export const DASH_COOLDOWN = 1.6;
export const FLARE_TIME = 8;
export const REVEAL_RADIUS = 2.35;

// Moon gates: portcullis gates on shortcut passages that slam shut on a cycle,
// blocking keeper and hounds alike. Threading one as it closes pays a bonus.
export const GATE_PERIOD = 9;         // full open/closed cycle, seconds
export const GATE_OPEN = 5.6;         // open portion of the cycle
export const GATE_WARN = 1.1;         // amber warning before the slam (still passable)
export const GATE_THREAD_BONUS = 75;
