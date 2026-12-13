// Lantern Labyrinth rules and state: levels, key and locked exit, moon gates that
// slam shut on a cycle, moon rifts that teleport the keeper, gems, shadow hounds
// that hunt by BFS pathfinding, lantern
// flare, dash, timer, score, lives and the filling map.
import {
  levelSpec, PLAYER_SPEED, PLAYER_RADIUS, DASH_TIME, DASH_COOLDOWN, FLARE_TIME,
  REVEAL_RADIUS, GATE_PERIOD, GATE_OPEN, GATE_WARN, GATE_THREAD_BONUS,
  RIFT_BONUS, RIFT_COOLDOWN,
} from './config.js';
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
  gates: [], gateMap: new Map(), threaded: 0, gateSfxCd: 0,
  rifts: [], riftCd: 0, riftsUsed: 0, riftArmed: true,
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
  G.threaded = 0; G.riftsUsed = 0;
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
  placeGates(spec, rng, distStart);
  placeRifts(rng, distStart);
  G.hasKey = false; G.exitOpen = false;
  G.timeLeft = spec.time; G.levelTime = 0;
  G.flare = 0; G.dashLeft = 0; G.dashCd = 0; G.invuln = 1.2; G.combo = 0; G.riftCd = 0;
  G.explored = new Set();
  G.walkPath = []; G.walkTarget = null;
  G.player.x = G.start.x + 0.5; G.player.y = G.start.y + 0.5;
  G.player.vx = 0; G.player.vy = 0; G.player.face = 1; G.player.cell = G.start;

  const reserved = new Set([G.start, G.exit, keyCell, ...G.rifts.map((r) => r.cell)]);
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
  banner(`LEVEL ${level}`, level === 1
    ? 'Find the golden key. Moon gates slam shut on a cycle.'
    : `The labyrinth deepens. ${G.gates.length} moon gates turn. Key first, exit second.`);
}

// --- Moon gates -------------------------------------------------------------
// Portcullis gates on shortcut passages. Each cycles open, amber warning, then
// slammed shut, blocking keeper and hounds alike, so a route is a timing
// decision: wait for the gate, take the long way round, or thread it as it
// closes for a bonus. A gate never slams on anyone standing in its doorway,
// and placement keeps the maze connected even with every gate shut.

function edgeKey(a, b) {
  const ia = a.y * G.maze.cols + a.x, ib = b.y * G.maze.cols + b.x;
  return ia < ib ? `${ia}-${ib}` : `${ib}-${ia}`;
}

export function gateBetween(a, b) {
  if (!a || !b) return null;
  return G.gateMap.get(edgeKey(a, b)) || null;
}

// state: 'open' | 'warn' (closing soon, still passable) | 'closed'.
// frac: progress through the current state, for the countdown arc.
export function gatePhase(gate) {
  const t = ((gate.clock % GATE_PERIOD) + GATE_PERIOD) % GATE_PERIOD;
  if (t < GATE_OPEN - GATE_WARN) return { state: 'open', frac: t / (GATE_OPEN - GATE_WARN) };
  if (t < GATE_OPEN) return { state: 'warn', frac: (t - (GATE_OPEN - GATE_WARN)) / GATE_WARN };
  return { state: 'closed', frac: (t - GATE_OPEN) / (GATE_PERIOD - GATE_OPEN) };
}

// Pathfinding predicate: a passage is passable unless its moon gate is shut.
export function passable(a, b) {
  const gate = gateBetween(a, b);
  return !gate || gatePhase(gate).state !== 'closed';
}

export function passableNeighbours(cell) {
  return neighbours(G.maze, cell, passable);
}

function placeGates(spec, rng, distStart) {
  const maze = G.maze;
  const idx = (c) => c.y * maze.cols + c.x;
  const degree = (c) => neighbours(maze, c).length;
  // Passages on the key route are worth gating: they force the timing choice.
  const onRoute = new Set();
  for (const [from, to] of [[G.start, G.keyCell], [G.keyCell, G.exit]]) {
    const path = bfsPath(maze, from, to);
    if (path) for (let i = 0; i + 1 < path.length; i++) onRoute.add(edgeKey(path[i], path[i + 1]));
  }
  const candidates = [];
  for (const a of maze.cells) {
    for (const b of neighbours(maze, a)) {
      if (idx(a) > idx(b)) continue; // each passage once
      if (a === G.start || b === G.start || a === G.exit || b === G.exit) continue;
      if (a === G.keyCell || b === G.keyCell) continue;
      if (degree(a) < 2 || degree(b) < 2) continue;
      if (Math.min(distStart[idx(a)], distStart[idx(b)]) < 4) continue;
      candidates.push({ a, b, score: rng() * 2 + (onRoute.has(edgeKey(a, b)) ? 4 : 0) });
    }
  }
  candidates.sort((p, q) => q.score - p.score);
  const chosen = [];
  const blocked = new Set();
  for (const cand of candidates) {
    if (chosen.length >= spec.gates) break;
    const x = (cand.a.x + cand.b.x) / 2 + 0.5;
    const y = (cand.a.y + cand.b.y) / 2 + 0.5;
    if (chosen.some((g) => Math.abs(g.x - x) + Math.abs(g.y - y) < 4)) continue;
    blocked.add(edgeKey(cand.a, cand.b));
    const dist = bfsDistances(maze, G.start, (u, v) => !blocked.has(edgeKey(u, v)));
    if (!dist.every((d) => d >= 0)) { blocked.delete(edgeKey(cand.a, cand.b)); continue; }
    chosen.push({
      a: cand.a, b: cand.b, x, y,
      vertical: cand.a.y === cand.b.y, // passage runs east-west, bars hang in a vertical plane
      clock: (chosen.length * 2.3 + rng() * 1.5) % GATE_PERIOD,
      openAmount: 1, held: false,
    });
  }
  for (const gate of chosen) gate.openAmount = gatePhase(gate).state === 'closed' ? 0 : 1;
  G.gates = chosen;
  G.gateMap = new Map(chosen.map((g) => [edgeKey(g.a, g.b), g]));
}

// The segment a shut gate blocks, in cell coordinates.
export function gateSegment(gate) {
  return gate.vertical
    ? [gate.x, gate.a.y, gate.x, gate.a.y + 1]
    : [gate.a.x, gate.y, gate.a.x + 1, gate.y];
}

function doorwayOccupied(gate) {
  const [x1, y1, x2, y2] = gateSegment(gate);
  const near = (px, py) => {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t)) < 0.42;
  };
  if (near(G.player.x, G.player.y)) return true;
  return G.enemies.some((e) => e.stun <= 0 && near(e.x, e.y));
}

function updateGates(dt) {
  if (G.gateSfxCd > 0) G.gateSfxCd -= dt;
  for (const gate of G.gates) {
    const before = gatePhase(gate).state;
    const nextT = (((gate.clock + dt) % GATE_PERIOD) + GATE_PERIOD) % GATE_PERIOD;
    const wouldSlam = before !== 'closed' && nextT >= GATE_OPEN;
    gate.held = wouldSlam && doorwayOccupied(gate);
    if (!gate.held) gate.clock += dt;
    const after = gatePhase(gate).state;
    const target = after === 'closed' ? 0 : 1;
    const delta = target - gate.openAmount;
    gate.openAmount += Math.sign(delta) * Math.min(Math.abs(delta), dt * 2.4);
    if (G.screen === 'play' && before !== after && G.gateSfxCd <= 0
      && Math.hypot(gate.x - G.player.x, gate.y - G.player.y) < 5.5) {
      if (after === 'closed') { sfx.gateSlam(); G.gateSfxCd = 0.4; }
      else if (after === 'open') { sfx.gateOpen(); G.gateSfxCd = 0.4; }
    }
  }
}


// --- Moon rifts -------------------------------------------------------------
// A pair of violet portals on opposite sides of the vault. Stepping into one
// drops the keeper out of its twin; hounds cannot follow, so a rift breaks a
// chase and shortcuts the long way round. Kept off the key route so riding
// one is always a choice, never an accident on the obvious path.
function placeRifts(rng, distStart) {
  const maze = G.maze;
  const idx = (c) => c.y * maze.cols + c.x;
  const degree = (c) => neighbours(maze, c).length;
  const onRoute = new Set();
  for (const [from, to] of [[G.start, G.keyCell], [G.keyCell, G.exit]]) {
    const path = bfsPath(maze, from, to);
    if (path) for (const c of path) onRoute.add(c);
  }
  const candidates = maze.cells.filter((c) =>
    c !== G.start && c !== G.exit && c !== G.keyCell && !onRoute.has(c)
    && degree(c) >= 2 && distStart[idx(c)] >= 5);
  let best = null, bestSep = -1;
  for (let i = 0; i < 240 && candidates.length >= 2; i++) {
    const a = candidates[Math.floor(rng() * candidates.length)];
    const b = candidates[Math.floor(rng() * candidates.length)];
    if (a === b) continue;
    const sep = Math.hypot(a.x - b.x, a.y - b.y) + rng() * 2;
    if (sep > bestSep) { bestSep = sep; best = [a, b]; }
  }
  G.rifts = best && bestSep >= maze.cols * 0.5
    ? best.map((cell, i) => ({
      cell, x: cell.x + 0.5, y: cell.y + 0.5, twin: 1 - i, phase: rng() * 6,
    }))
    : [];
}

function checkRifts() {
  if (!G.rifts.length) return;
  const p = G.player;
  // Re-arm only once the keeper has stepped clear, so standing in the twin
  // portal does not bounce them straight back when the cooldown ends.
  if (!G.riftArmed && G.rifts.every((r) => Math.hypot(r.x - p.x, r.y - p.y) > 0.62)) {
    G.riftArmed = true;
  }
  if (G.riftCd > 0 || !G.riftArmed) return;
  for (const rift of G.rifts) {
    if (Math.hypot(rift.x - p.x, rift.y - p.y) >= 0.34) continue;
    const twin = G.rifts[rift.twin];
    G.particles.ring(rift.x, rift.y, '#c39bff');
    G.particles.burst(rift.x, rift.y, '#9a7bff', 26, 2.6, 0.8);
    p.x = twin.x; p.y = twin.y; p.cell = twin.cell;
    G.walkPath = []; G.walkTarget = null;
    G.riftCd = RIFT_COOLDOWN;
    G.riftArmed = false;
    G.invuln = Math.max(G.invuln, 1.6);
    G.riftsUsed++;
    addScore(RIFT_BONUS, twin.x, twin.y - 0.45, `RIFT! +${RIFT_BONUS}`);
    G.particles.ring(twin.x, twin.y, '#c39bff');
    G.particles.burst(twin.x, twin.y, '#c39bff', 30, 2.8, 0.9);
    if (G.riftsUsed === 1) banner('MOON RIFT', 'Hounds cannot follow you through.');
    sfx.rift();
    reveal();
    return;
  }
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
// A shut moon gate adds its segment, so it blocks like a wall until it lifts.
function collide(p, radius) {
  const segments = [...G.segments];
  for (const gate of G.gates) {
    if (gatePhase(gate).state === 'closed') segments.push(gateSegment(gate));
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const [x1, y1, x2, y2] of segments) {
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
  const path = bfsPath(G.maze, playerCell(), cell, passable);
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
  G.invuln = 4;
  // The keeper keeps their ground and progress; nearby hounds are scattered home, stunned.
  for (const e of G.enemies) {
    if (Math.hypot(e.x - G.player.x, e.y - G.player.y) < 6.5) {
      e.x = e.home.x + 0.5; e.y = e.home.y + 0.5; e.cell = e.home; e.path = []; e.stun = 2.5;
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
    moves: G.moves, score: G.score, threaded: G.threaded, riftsUsed: G.riftsUsed,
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
  const distFromPlayer = bfsDistances(G.maze, pc, passable);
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
      } else if (distFromPlayer[e.cell.y * G.maze.cols + e.cell.x] > (e.kind === 'wraith' ? 6 : 8)) {
        // Out of scent range a hound patrols its own corridors instead of beelining
        // across the whole vault, so the hunt stays fair and readable.
        const options = neighbours(G.maze, e.cell, passable);
        goal = options[Math.floor(Math.random() * options.length)] || pc;
      }
      const path = bfsPath(G.maze, e.cell, goal, passable);
      e.path = path ? path.slice(1) : [];
    }
    if (!e.path.length) continue;
    const target = e.path[0];
    // A gate that slammed since the path was planned bars the way: wait or reroute.
    const gate = gateBetween(e.cell, target);
    if (gate && gatePhase(gate).state === 'closed') { e.repath = Math.min(e.repath, 0.2); continue; }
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
  if (G.screen === 'play' || G.screen === 'title') updateGates(dt);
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
  if (G.riftCd > 0) G.riftCd -= dt;

  const p = G.player;
  const mv = moveVector();
  let vx = 0, vy = 0;
  if (mv.x || mv.y) {
    G.walkPath = []; G.walkTarget = null;
    vx = mv.x; vy = mv.y;
  } else if (G.walkPath.length) {
    const target = G.walkPath[0];
    const gate = gateBetween(playerCell(), target);
    if (gate && gatePhase(gate).state === 'closed') {
      // The gate slammed since the route was planned: reroute if a way round
      // exists, otherwise wait at the bars for it to lift.
      const alt = G.walkTarget ? bfsPath(G.maze, playerCell(), G.walkTarget, passable) : null;
      if (alt && alt.length > 1 && alt[1] !== target) G.walkPath = alt.slice(1);
      else { vx = 0; vy = 0; }
    }
    if (!vx && !vy && G.walkPath.length) {
      const next = G.walkPath[0];
      const dx = next.x + 0.5 - p.x, dy = next.y + 0.5 - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.09) G.walkPath.shift();
      else if (!(gate && gatePhase(gate).state === 'closed' && next === target)) { vx = dx / d; vy = dy / d; }
    }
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
  if (cell !== p.cell) {
    // Slipping through a moon gate in its amber warning pays the threading bonus.
    const gate = gateBetween(p.cell, cell);
    if (gate && gatePhase(gate).state === 'warn') {
      G.threaded++;
      addScore(GATE_THREAD_BONUS, gate.x, gate.y - 0.4, `THREADED! +${GATE_THREAD_BONUS}`);
      G.particles.burst(gate.x, gate.y, '#2effd2', 22, 2.4, 0.8);
      sfx.thread();
    }
    p.cell = cell; G.moves++;
  }
  reveal();
  checkRifts();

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
