// Lantern Labyrinth tuning: canvas layout, palette and per-level difficulty.
export const VIEW = { w: 1280, h: 800 };
export const MAZE_BOX = { x: 20, y: 88, w: 924, h: 692 };
export const SIDE_BOX = { x: 960, y: 88, w: 300, h: 692 };

export const PALETTE = {
  bg: '#0a0e24', panel: '#1c2350', panelEdge: '#5a68c4',
  floor: '#232c5e', floorAlt: '#1b2350', floorSeen: '#5a6ac8', floorSeenAlt: '#4e5eb8',
  wall: '#7d66dc', wallTop: '#e9d8ff', wallShadow: '#0a0f2c',
  gold: '#ffd23e', goldDeep: '#e08a1e', teal: '#2effd2', coral: '#ff7a59',
  ink: '#f2f4ff', dim: '#b3bdf0', faint: '#7d89c4', danger: '#ff4d6d',
  violet: '#9a7bff', green: '#5ee08a',
};

export function levelSpec(level) {
  return {
    cols: Math.min(11 + level * 2, 25),
    rows: Math.min(8 + level + Math.floor(level / 2), 16),
    time: 72 + level * 16,
    enemies: Math.min(1 + Math.floor(level * 0.8), 5),
    enemySpeed: Math.min(0.92 + level * 0.09, 1.70),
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

// Moon rifts: a pair of violet portals. Step into one and you emerge from its
// twin across the vault; hounds cannot follow, so a rift is an escape hatch
// and a shortcut in one, if you dare where it drops you.
export const RIFT_BONUS = 25;
export const RIFT_COOLDOWN = 2.5;     // seconds before a rift can trigger again
