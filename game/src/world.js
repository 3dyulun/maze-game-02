// Lantern Labyrinth rules and state: levels, key and locked exit, gems, shadow hounds
// that hunt by BFS pathfinding, lantern flare, dash, timer, score, lives and the filling map.
import { levelSpec, PLAYER_SPEED, PLAYER_RADIUS, DASH_TIME, DASH_COOLDOWN, FLARE_TIME, REVEAL_RADIUS } from './config.js';
import { makeRng } from './random.js';
import { generateMaze, bfsDistances, bfsPath, farthestCell, deadEnds, spreadPicks, wallSegments, neighbours } from './maze.js';
import { Particles } from './particles.js';
import { sfx } from './audio.js';
import { input, moveVector } from './input.js';

export const G = {
  screen: 'title', // title | play | clear | over | pause
  seed: 1, level: 1, score: 0, lives: 3, best: 0,
  time: 0, timeLeft: 0, moves: 0, gemsGot: 0, gemsTotal: 0, banished: 0,
  hasKey: false, exitOpen: false, flare: 0, dashLeft: 0, dashCd: 0, invuln: 0,
  combo: 0, comboT: 0, shake: 0, flash: 0, banner: '', bannerT: 0, subBanner: '',
  maze: null, segments: [], start: null, exit: null, keyCell: null,
  player: { x: 0.5, y: 0.5, vx: 0, vy: 0, face: 1, moving: false, cell: null },
  enemies: [], pickups: [], explored: new Set(), walkPath: [], walkTarget: null,
  particles: new Particles(), clearStats: null, lockedHintT: 0, levelTime: 0,
  rng: makeRng(1),
};

try { G.best = Number(localStorage.getItem('lantern-labyrinth-best') || 0) || 0; } catch { G.best = 0; }

function banner(text, sub = '', seconds = 2.4) {
  G.banner = text; G.subBanner = sub; G.bannerT = seconds;
}

export function startRun(seed) {
  G.seed = seed;
  G.level = 1; G.score = 0; G.lives = 3; G.moves = 0; G.banished = 0; G.time = 0;
  startLevel(1);
  G.screen = 'play';
}

export function startLevel(level) {
  G.level = level;
  const spec = levelSpec(level);
  const rng = makeRng(G.seed * 100003 + level * 7919);
  G.rng = rng;
  const maze = generateMaze(spec.cols, spec.rows, rng, spec.braid);
  G.maze = maze;
  G.segments = wallSegments(maze);
  G.start = maze.at(0, maze.rows - 1);
  const distStart = bfsDistances(maze, G.start);
  G.exit = farthestCell(maze, distStart);
  const distExit = bfsDistances(maze, G.exit);
  // The golden key sits on the longest detour: far from both start and exit.
  let keyCell = null, keyScore = -1;
  for (const cell of maze.cells) {
    if (cell === G.start || cell === G.exit) continue;
    const dS = distStart[cell.y * maze.cols + cell.x];
    const dE = distExit[cell.y * maze.cols + cell.x];
    const detour = dS + dE + rng() * 6;
    if (dS > 5 && detour > keyScore) { keyScore = detour; keyCell = cell; }
  }
  G.keyCell = keyCell;
  G.hasKey = false; G.exitOpen = false;
  G.timeLeft = spec.time; G.levelTime = 0;
  G.flare = 0; G.dashLeft = 0; G.dashCd = 0; G.invuln = 1.2; G.combo = 0;
  G.explored = new Set();
  G.walkPath = []; G.walkTarget = null;
  G.player.x = G.start.x + 0.5; G.player.y = G.start.y + 0.5;
  G.player.vx = 0; G.player.vy = 0; G.player.face = 1; G.player.cell = G.start;

  const reserved = new Set([G.start, G.exit, keyCell]);
  const farCells = maze.cells.filter((c) => distStart[c.y * maze.cols + c.x] >= 7 && !reserved.has(c));
  const ends = deadEnds(maze).filter((c) => !reserved.has(c) && distStart[c.y * maze.cols + c.x] >= 3);
  const gemCells = spreadPicks(rng, [...ends, ...farCells], spec.gems, 3);
  gemCells.forEach((c) => reserved.add(c));
  const starCells = spreadPicks(rng, farCells.filter((c) => !reserved.has(c)), spec.stars, 6);
  starCells.forEach((c) => reserved.add(c));
  const clockCells = spreadPicks(rng, maze.cells.filter((c) => !reserved.has(c) && distStart[c.y * maze.cols + c.x] >= 5), spec.clocks, 6);
  clockCells.forEach((c) => reserved.add(c));
  const heartCells = level % 2 === 0
    ? spreadPicks(rng, farCells.filter((c) => !reserved.has(c)), 1, 8) : [];

  G.pickups = [
    { kind: 'key', x: keyCell.x + 0.5, y: keyCell.y + 0.5, cell: keyCell, taken: false, phase: rng() * 6 },
    ...gemCells.map((c) => ({ kind: 'gem', x: c.x + 0.5, y: c.y + 0.5, cell: c, taken: false, phase: rng() * 6 })),
    ...starCells.map((c) => ({ kind: 'star', x: c.x + 0.5, y: c.y + 0.5, cell: c, taken: false, phase: rng() * 6 })),
    ...clockCells.map((c) => ({ kind: 'clock', x: c.x + 0.5, y: c.y + 0.5, cell: c, taken: false, phase: rng() * 6 })),
    ...heartCells.map((c) => ({ kind: 'heart', x: c.x + 0.5, y: c.y + 0.5, cell: c, taken: false, phase: rng() * 6 })),
  ];
  G.gemsGot = 0; G.gemsTotal = gemCells.length;

  const spawnCells = spreadPicks(rng, farCells.filter((c) => !reserved.has(c)), spec.enemies, 5);
  G.enemies = spawnCells.map((c, i) => ({
    x: c.x + 0.5, y: c.y + 0.5, cell: c, home: c, path: [], repath: i * 0.13,
    speed: spec.enemySpeed * (0.9 + rng() * 0.25), phase: rng() * 6,
    stun: 0, face: -1, kind: i % 3 === 2 ? 'wraith' : 'hound',
  }));
  reveal();
  banner(`LEVEL ${level}`, level === 1 ? 'Find the golden key, then reach the EXIT' : 'The labyrinth deepens. Key first, exit second.');
}

export function playerCell() {
  const cx = Math.max(0, Math.min(G.maze.cols - 1, Math.floor(G.player.x)));
  const cy = Math.max(0, Math.min(G.maze.rows - 1, Math.floor(G.player.y)));
  return G.maze.at(cx, cy);
}

function reveal() {
  const pc = playerCell();
  const r = Math.ceil(REVEAL_RADIUS);
  for (let y = pc.y - r; y <= pc.y + r; y++) {
    for (let x = pc.x - r; x <= pc.x + r; x++) {
      const cell = G.maze.at(x, y);
      if (!cell) continue;
      const d = Math.hypot(cell.x + 0.5 - G.player.x, cell.y + 0.5 - G.player.y);
      if (d <= REVEAL_RADIUS) G.explored.add(cell.y * G.maze.cols + cell.x);
    }
  }
}

export function exploredPct() {
  return Math.round((G.explored.size / (G.maze.cols * G.maze.rows)) * 100);
}

// Circle versus wall segments, pushed out along the closest point normal.
function collide(p, radius) {
  for (let pass = 0; pass < 3; pass++) {
    for (const [x1, y1, x2, y2] of G.segments) {
      if (Math.max(x1, x2) < p.x - 1 || Math.min(x1, x2) > p.x + 1) continue;
      if (Math.max(y1, y2) < p.y - 1 || Math.min(y1, y2) > p.y + 1) continue;
      const dx = x2 - x1, dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((p.x - x1) * dx + (p.y - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = x1 + dx * t, cy = y1 + dy * t;
      let nx = p.x - cx, ny = p.y - cy;
      const d = Math.hypot(nx, ny);
      if (d < radius) {
        if (d < 0.0001) { nx = -dy; ny = dx; const m = Math.hypot(nx, ny) || 1; nx /= m; ny /= m; }
        else { nx /= d; ny /= d; }
        p.x = cx + nx * radius;
        p.y = cy + ny * radius;
      }
    }
  }
  p.x = Math.max(radius, Math.min(G.maze.cols - radius, p.x));
  p.y = Math.max(radius, Math.min(G.maze.rows - radius, p.y));
}

export function walkTo(cell) {
  if (!cell || G.screen !== 'play') return;
  const path = bfsPath(G.maze, playerCell(), cell);
  if (path && path.length > 1) {
    G.walkPath = path.slice(1);
    G.walkTarget = cell;
  }
}

function addScore(points, x, y, label) {
  G.score += points;
  G.particles.floatText(x, y - 0.35, label || `+${points}`);
}

function collect(pickup) {
  pickup.taken = true;
  const { x, y } = pickup;
  if (pickup.kind === 'gem') {
    G.gemsGot++;
    G.combo = G.comboT > 0 ? G.combo + 1 : 1;
    G.comboT = 2.2;
    const pts = 50 + (G.combo - 1) * 10;
    addScore(pts, x, y, G.combo > 2 ? `+${pts} x${G.combo}` : `+${pts}`);
    G.particles.burst(x, y, '#3ee6c4', 14, 2.0, 0.6);
    sfx.gem(G.combo);
  } else if (pickup.kind === 'key') {
    G.hasKey = true; G.exitOpen = true;
    addScore(150, x, y, 'KEY! +150');
    G.particles.ring(x, y, '#ffc94d');
    G.particles.burst(x, y, '#ffc94d', 26, 2.6, 0.9);
    banner('EXIT UNLOCKED', 'The portal is open. Run for the glowing gate.');
    sfx.key();
  } else if (pickup.kind === 'star') {
    G.flare = FLARE_TIME;
    addScore(100, x, y, 'LANTERN FLARE!');
    G.particles.ring(x, y, '#ffe9a3');
    banner('LANTERN FLARE', 'Shadow hounds flee. Touch one to banish it for +200.');
    sfx.star();
  } else if (pickup.kind === 'clock') {
    G.timeLeft += 12;
    addScore(25, x, y, '+12s');
    G.particles.burst(x, y, '#8fd0ff', 16, 2.0, 0.7);
    sfx.clock();
  } else if (pickup.kind === 'heart') {
    G.lives = Math.min(5, G.lives + 1);
    addScore(100, x, y, '+1 HEART');
    G.particles.burst(x, y, '#ff7a9e', 18, 2.0, 0.8);
    sfx.star();
  }
}

function hurt() {
  G.lives--;
  G.shake = 0.45; G.flash = 0.5;
  G.particles.burst(G.player.x, G.player.y, '#ff4d6d', 30, 3, 0.9);
  sfx.hurt();
  if (G.lives <= 0) { gameOver('The shadows caught the lantern keeper.'); return; }
  banner('CAUGHT!', `${G.lives} ${G.lives === 1 ? 'heart' : 'hearts'} left. The lantern flares and scatters them.`);
  G.walkPath = []; G.walkTarget = null;
  G.invuln = 3;
  // The keeper keeps their ground and progress; nearby hounds are scattered home, stunned.
  for (const e of G.enemies) {
    if (Math.hypot(e.x - G.player.x, e.y - G.player.y) < 5) {
      e.x = e.home.x + 0.5; e.y = e.home.y + 0.5; e.cell = e.home; e.path = []; e.stun = 2;
    }
  }
  reveal();
}

function gameOver(reason) {
  G.screen = 'over';
  G.overReason = reason;
  if (G.score > G.best) {
    G.best = G.score;
    try { localStorage.setItem('lantern-labyrinth-best', String(G.best)); } catch { /* offline file play */ }
  }
  sfx.over();
}

function levelClear() {
  const timeBonus = Math.round(G.timeLeft) * 10;
  const gemBonus = G.gemsGot === G.gemsTotal ? 400 : G.gemsGot * 10;
  const mapBonus = exploredPct() * 2;
  G.score += 500 + timeBonus + gemBonus + mapBonus;
  G.clearStats = {
    level: G.level, timeLeft: Math.ceil(G.timeLeft), timeBonus, gemBonus, mapBonus,
    gemsGot: G.gemsGot, gemsTotal: G.gemsTotal, map: exploredPct(),
    moves: G.moves, score: G.score,
  };
  G.screen = 'clear';
  G.particles.ring(G.exit.x + 0.5, G.exit.y + 0.5, '#5ee08a');
  for (let i = 0; i < 5; i++) {
    G.particles.burst(G.exit.x + 0.5 + (Math.random() - 0.5) * 2, G.exit.y + 0.5 + (Math.random() - 0.5) * 2,
      ['#ffc94d', '#3ee6c4', '#ff7a59', '#8b6ff0'][i % 4], 22, 2.8, 1.1);
  }
  sfx.clear();
}

export function nextLevel() {
  startLevel(G.level + 1);
  G.screen = 'play';
}

function updateEnemies(dt) {
  const pc = playerCell();
  const distFromPlayer = bfsDistances(G.maze, pc);
  for (const e of G.enemies) {
    if (e.stun > 0) { e.stun -= dt; continue; }
    e.repath -= dt;
    if (e.repath <= 0 || !e.path.length) {
      e.repath = 0.45;
      let goal = pc;
      if (G.flare > 0) {
        // Flee: head for the reachable cell farthest from the player within a short hunt.
        let bestD = -1;
        for (const cell of G.maze.cells) {
          const d = distFromPlayer[cell.y * G.maze.cols + cell.x];
          const near = Math.abs(cell.x - e.cell.x) + Math.abs(cell.y - e.cell.y);
          if (near <= 9 && d > bestD) { bestD = d; goal = cell; }
        }
      } else if (distFromPlayer[e.cell.y * G.maze.cols + e.cell.x] > (e.kind === 'wraith' ? 7 : 9)) {
        // Out of scent range a hound patrols its own corridors instead of beelining
        // across the whole vault, so the hunt stays fair and readable.
        const options = neighbours(G.maze, e.cell);
        goal = options[Math.floor(Math.random() * options.length)] || pc;
      }
      const path = bfsPath(G.maze, e.cell, goal);
      e.path = path ? path.slice(1) : [];
    }
    if (!e.path.length) continue;
    const target = e.path[0];
    const tx = target.x + 0.5, ty = target.y + 0.5;
    const dx = tx - e.x, dy = ty - e.y;
    const d = Math.hypot(dx, dy);
    const step = e.speed * (G.flare > 0 ? 1.12 : 1) * dt;
    if (d <= step) { e.x = tx; e.y = ty; e.cell = target; e.path.shift(); }
    else { e.x += (dx / d) * step; e.y += (dy / d) * step; e.face = dx >= 0 ? 1 : -1; }
    e.cell = G.maze.at(
      Math.max(0, Math.min(G.maze.cols - 1, Math.floor(e.x))),
      Math.max(0, Math.min(G.maze.rows - 1, Math.floor(e.y))),
    );
  }
}

export function update(dt) {
  G.time += dt;
  G.particles.update(dt);
  if (G.bannerT > 0) G.bannerT -= dt;
  if (G.shake > 0) G.shake -= dt;
  if (G.flash > 0) G.flash -= dt;
  if (G.screen !== 'play') return;

  G.levelTime += dt;
  G.timeLeft -= dt;
  if (G.timeLeft <= 0) {
    G.timeLeft = 0;
    gameOver('The lantern burned out. The run is timed, so keep moving.');
    return;
  }
  if (G.flare > 0) G.flare -= dt;
  if (G.invuln > 0) G.invuln -= dt;
  if (G.dashCd > 0) G.dashCd -= dt;
  if (G.lockedHintT > 0) G.lockedHintT -= dt;
  if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }

  const p = G.player;
  const mv = moveVector();
  let vx = 0, vy = 0;
  if (mv.x || mv.y) {
    G.walkPath = []; G.walkTarget = null;
    vx = mv.x; vy = mv.y;
  } else if (G.walkPath.length) {
    const target = G.walkPath[0];
    const dx = target.x + 0.5 - p.x, dy = target.y + 0.5 - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.09) G.walkPath.shift();
    else { vx = dx / d; vy = dy / d; }
    if (!G.walkPath.length) G.walkTarget = null;
  }
  if (input.dashQueued) {
    input.dashQueued = false;
    if (G.dashCd <= 0 && (vx || vy)) {
      G.dashLeft = DASH_TIME; G.dashCd = DASH_COOLDOWN;
      G.particles.ring(p.x, p.y, '#ffc94d');
      sfx.dash();
    }
  }
  const speed = PLAYER_SPEED * (G.dashLeft > 0 ? 1.85 : 1);
  if (G.dashLeft > 0) G.dashLeft -= dt;
  p.moving = Boolean(vx || vy);
  if (p.moving) {
    p.face = vx < -0.1 ? -1 : vx > 0.1 ? 1 : p.face;
    p.x += vx * speed * dt;
    p.y += vy * speed * dt;
    collide(p, PLAYER_RADIUS);
    if (Math.random() < 0.75) G.particles.trail(p.x, p.y + 0.18, G.flare > 0 ? '#ffe9a3' : '#ffb35c');
  }
  const cell = playerCell();
  if (cell !== p.cell) { p.cell = cell; G.moves++; }
  reveal();

  for (const pickup of G.pickups) {
    if (!pickup.taken && Math.hypot(pickup.x - p.x, pickup.y - p.y) < 0.46) collect(pickup);
  }

  updateEnemies(dt);
  for (const e of G.enemies) {
    if (e.stun > 0) continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) < 0.52) {
      if (G.flare > 0) {
        e.stun = 3.5;
        e.x = e.home.x + 0.5; e.y = e.home.y + 0.5; e.cell = e.home; e.path = [];
        G.banished++;
        addScore(200, p.x, p.y, 'BANISHED +200');
        G.particles.burst(p.x, p.y, '#c9b8ff', 30, 3, 0.9);
        sfx.banish();
      } else if (G.invuln <= 0) {
        hurt();
        return;
      }
    }
  }

  if (cell === G.exit) {
    if (G.exitOpen) { levelClear(); return; }
    if (G.lockedHintT <= 0) {
      G.lockedHintT = 2.5;
      banner('EXIT LOCKED', 'The gate needs the golden key first.');
      sfx.locked();
    }
  }
}

export function objectiveText() {
  if (!G.hasKey) return 'Find the GOLDEN KEY';
  return 'Reach the glowing EXIT';
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
