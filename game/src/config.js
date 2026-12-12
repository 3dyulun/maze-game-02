// Lantern Labyrinth tuning: canvas layout, palette and per-level difficulty.
export const VIEW = { w: 1280, h: 800 };
export const MAZE_BOX = { x: 24, y: 92, w: 872, h: 684 };
export const SIDE_BOX = { x: 920, y: 92, w: 336, h: 684 };

export const PALETTE = {
  bg: '#10142b', panel: '#1a2042', panelEdge: '#39437a',
  floor: '#252e57', floorAlt: '#212951', floorSeen: '#33407a', floorSeenAlt: '#2c3870',
  wall: '#5d4f9e', wallTop: '#a58fe0', wallShadow: '#171d3d',
  gold: '#ffc94d', goldDeep: '#e08a1e', teal: '#3ee6c4', coral: '#ff7a59',
  ink: '#eef1ff', dim: '#a9b4e6', faint: '#6f7bb8', danger: '#ff4d6d',
  violet: '#8b6ff0', green: '#5ee08a',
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
    braid: 0.10 + Math.min(level * 0.012, 0.08),
  };
}

export const PLAYER_SPEED = 4.6;      // cells per second
export const PLAYER_RADIUS = 0.30;    // in cell units
export const DASH_TIME = 0.32;
export const DASH_COOLDOWN = 1.6;
export const FLARE_TIME = 8;
export const REVEAL_RADIUS = 2.35;
