// Screenshot staging and the autopilot play-test: both drive the real game rules
// (movement, collision, pickups, hounds, timer) with a weighted pathfinder that
// routes around shadow hounds, so a staged frame is a moment of real play.
import { G, startRun, startLevel, update, playerCell, passableNeighbours, gatePhase } from './world.js';
import { GATE_OPEN, GATE_WARN } from './config.js';
import { input } from './input.js';

// Dijkstra over maze cells; cells near a hound cost extra so the keeper gives them room.
export function safePath(goal) {
  const start = playerCell();
  const dist = new Map([[start, 0]]);
  const prev = new Map();
  const open = [start];
  const enemyPenalty = (cell) => {
    let penalty = G.rifts.some((r) => r.cell === cell) ? 40 : 0;
    if (G.flare > 0 || G.invuln > 0.4) return penalty;
    for (const e of G.enemies) {
      if (e.stun > 0) continue;
      const d = Math.hypot(e.x - (cell.x + 0.5), e.y - (cell.y + 0.5));
      if (d < 1.4) penalty += 60;
      else if (d < 2.6) penalty += 14;
      else if (d < 3.8) penalty += 4;
    }
    return penalty;
  };
  while (open.length) {
    let bestI = 0;
    for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bestI])) bestI = i;
    const cur = open.splice(bestI, 1)[0];
    if (cur === goal) break;
    for (const next of passableNeighbours(cur)) {
      const cost = dist.get(cur) + 1 + enemyPenalty(next);
      if (cost < (dist.get(next) ?? Infinity)) {
        dist.set(next, cost);
        prev.set(next, cur);
        if (!open.includes(next)) open.push(next);
      }
    }
  }
  if (!prev.has(goal) && goal !== start) return null;
  const path = [];
  for (let c = goal; c; c = prev.get(c)) path.push(c);
  return path.reverse();
}

// Simulate real updates while steering to a cell. Returns true on arrival.
export function driveTo(goal, maxSeconds = 60) {
  const dt = 1 / 60;
  let replan = 0;
  for (let t = 0; t < maxSeconds; t += dt) {
    if (G.screen !== 'play') return G.screen === 'clear';
    const dx = goal.x + 0.5 - G.player.x, dy = goal.y + 0.5 - G.player.y;
    if (Math.hypot(dx, dy) < 0.42) return true;
    replan -= dt;
    if (replan <= 0 || !G.walkPath.length) {
      replan = 0.4;
      const path = safePath(goal);
      if (path) { G.walkPath = path.slice(1); G.walkTarget = goal; }
    }
    // Dash away when a hound is right on top of the keeper.
    const danger = G.enemies.some((e) => e.stun <= 0 && Math.hypot(e.x - G.player.x, e.y - G.player.y) < 1.5);
    if (danger && G.flare <= 0 && G.dashCd <= 0) input.dashQueued = true;
    update(dt);
  }
  return Math.hypot(goal.x + 0.5 - G.player.x, goal.y + 0.5 - G.player.y) < 0.6;
}

function nearestPickup(kind) {
  let best = null, bestD = Infinity;
  for (const p of G.pickups) {
    if (p.kind !== kind || p.taken) continue;
    const d = Math.hypot(p.x - G.player.x, p.y - G.player.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function collectGems(count) {
  for (let i = 0; i < count; i++) {
    const gem = nearestPickup('gem');
    if (!gem) return;
    driveTo(gem.cell, 45);
  }
}

function setBanner(text, sub) {
  // Mid-life banner so a screenshot catches it fully opaque, not fading in.
  G.banner = text; G.subBanner = sub; G.bannerT = 1.8;
}

// Full autopilot run of one level: key, then exit. Used to prove a level is completable.
export function autopilotLevel(seed = 7, level = 1) {
  startRun(seed);
  if (level > 1) { startLevel(level); G.screen = 'play'; }
  const keyOk = driveTo(G.keyCell, 90);
  const exitOk = keyOk && driveTo(G.exit, 90);
  return {
    keyOk, exitOk, screen: G.screen, score: G.score, lives: G.lives,
    moves: G.moves, gems: `${G.gemsGot}/${G.gemsTotal}`, timeLeft: Math.round(G.timeLeft),
    gates: G.gates.length, threaded: G.threaded,
    rifts: G.rifts.length, riftsUsed: G.riftsUsed,
  };
}

// Drive to the nearest moon gate and slip through it in its amber warning,
// earning the threading bonus under the real rules. Returns the gate used.
// With avoidBottom, gates hidden behind the banner are passed over for staging.
function threadNearestGate(avoidBottom = false) {
  let pool = G.gates;
  if (avoidBottom) {
    const upper = pool.filter((g) => g.y < G.maze.rows - 2);
    if (upper.length) pool = upper;
  }
  let gate = null, bestD = Infinity;
  for (const g of pool) {
    const d = Math.hypot(g.x - G.player.x, g.y - G.player.y);
    if (d < bestD) { bestD = d; gate = g; }
  }
  if (!gate) return null;
  const distTo = (c) => Math.hypot(c.x + 0.5 - G.player.x, c.y + 0.5 - G.player.y);
  const nearSide = distTo(gate.a) < distTo(gate.b) ? gate.a : gate.b;
  const farSide = nearSide === gate.a ? gate.b : gate.a;
  if (playerCell() !== nearSide) driveTo(nearSide, 40);
  gate.clock = GATE_OPEN - GATE_WARN + 0.05; // amber warning: thread it now
  driveTo(farSide, 8);
  // Step one cell clear so the gate medallion is not hidden behind the keeper.
  const onward = passableNeighbours(playerCell()).filter((c) => c !== nearSide);
  if (onward.length) driveTo(onward[0], 6);
  return gate;
}

// Freeze a readable spread of gate states for a still frame: the featured gate
// at the given clock, the farthest gate shut with red bars, the rest open.
function stageGateStates(featured, featuredClock) {
  const byDistance = [...G.gates].sort((g1, g2) =>
    Math.hypot(g2.x - G.player.x, g2.y - G.player.y)
    - Math.hypot(g1.x - G.player.x, g1.y - G.player.y));
  for (const g of G.gates) g.clock = 1.2;
  if (byDistance.length > 1) byDistance[0].clock = GATE_OPEN + 1.2;
  if (featured) featured.clock = featuredClock;
  for (const g of G.gates) g.openAmount = gatePhase(g).state === 'closed' ? 0 : 1;
}

function nearestGate() {
  let gate = null, bestD = Infinity;
  for (const g of G.gates) {
    const d = Math.hypot(g.x - G.player.x, g.y - G.player.y);
    if (d < bestD) { bestD = d; gate = g; }
  }
  return gate;
}


// Drive into a moon rift and ride it to its twin under the real rules.
// Prefers a rift whose twin lands in the upper maze so banners stay clear.
// Returns true if a teleport happened.
function rideRift(preferUpperTwin = false, clearSteps = 1) {
  if (!G.rifts.length) return false;
  let pool = G.rifts;
  if (preferUpperTwin) {
    const upper = pool.filter((r) => G.rifts[r.twin].cell.y < G.maze.rows - 3);
    if (upper.length) pool = upper;
  }
  let rift = null, bestD = Infinity;
  for (const r of pool) {
    const d = Math.hypot(r.x - G.player.x, r.y - G.player.y);
    if (d < bestD) { bestD = d; rift = r; }
  }
  const before = G.riftsUsed;
  const dt = 1 / 60;
  let replan = 0;
  for (let t = 0; t < 45 && G.screen === 'play'; t += dt) {
    if (G.riftsUsed > before) break;
    replan -= dt;
    if (replan <= 0 || !G.walkPath.length) {
      replan = 0.4;
      const path = safePath(rift.cell);
      if (path) { G.walkPath = path.slice(1); G.walkTarget = rift.cell; }
    }
    update(dt);
  }
  if (G.riftsUsed === before) return false;
  // Step clear of the portal so the keeper reads beside the swirl.
  const path = safePath(G.hasKey ? G.exit : G.keyCell);
  if (path && path.length > 1) driveTo(path[Math.min(clearSteps, path.length - 1)], 8);
  return true;
}

// Seeds chosen so the key, exit and keeper all frame clear of the banner.
const SHOT_SEEDS = { cover: 11, flare: 10, deep: 5, clear: 5 };

export function stageShot(name, seed) {
  seed = SHOT_SEEDS[name] ?? seed;
  if (name === 'cover') {
    startRun(seed);
    startLevel(2); G.screen = 'play';
    G.invuln = 999; // staging drives only; cleared before the frame
    collectGems(4);
    // Thread the nearest moon gate, then freeze it mid-warning beside the keeper
    // so the cover shows the mechanic, the key and the locked EXIT at once.
    const gate = threadNearestGate(true);
    // Then ride a moon rift so the cover shows the new portal, the threaded
    // gate checklist and the lantern trail to the key in one frame.
    rideRift(true, 3);
    stageGateStates(gate, GATE_OPEN - GATE_WARN + 0.2);
    // Keep hounds off the EXIT portal so its label reads clean in the frame.
    for (const e of G.enemies) {
      if (Math.hypot(e.x - (G.exit.x + 0.5), e.y - (G.exit.y + 0.5)) < 2.2) {
        e.cell = e.home; e.x = e.home.x + 0.5; e.y = e.home.y + 0.5; e.path = [];
      }
    }
    G.invuln = 0;
    setBanner('RIDE THE MOON RIFTS', 'Rifts teleport you across the vault. Hounds cannot follow.');
  } else if (name === 'flare') {
    startRun(seed);
    startLevel(2); G.screen = 'play';
    G.invuln = 999;
    collectGems(2);
    const star = nearestPickup('star');
    if (star) driveTo(star.cell, 60);
    // Chase the nearest hound under flare until one is banished or close.
    for (let i = 0; i < 60 && G.flare > 1.6 && G.banished === 0; i++) {
      let target = null, bestD = Infinity;
      for (const e of G.enemies) {
        if (e.stun > 0) continue;
        const d = Math.hypot(e.x - G.player.x, e.y - G.player.y);
        if (d < bestD) { bestD = d; target = e; }
      }
      if (!target) break;
      if (bestD < 2.2 && G.dashCd <= 0) input.dashQueued = true;
      driveTo(target.cell, 0.5);
    }
    // Step in from the maze edge so the keeper is not clipped by the frame.
    const pc = playerCell();
    const inner = G.maze.at(
      Math.max(2, Math.min(G.maze.cols - 3, pc.x)),
      Math.max(2, Math.min(G.maze.rows - 3, pc.y)),
    );
    if (inner && inner !== pc && G.flare > 2) driveTo(inner, 6);
    stageGateStates(nearestGate(), GATE_OPEN + 1.2);
    G.invuln = 0;
    setBanner('LANTERN FLARE', 'Hounds flee the light. A shut moon gate bars their way.');
  } else if (name === 'deep') {
    startRun(seed);
    startLevel(4); G.screen = 'play';
    G.invuln = 999;
    collectGems(4);
    driveTo(G.keyCell, 90);
    if (G.screen === 'play') threadNearestGate();
    if (G.screen === 'play') rideRift();
    collectGems(1);
    const path = safePath(G.exit);
    if (path && path.length > 8) driveTo(path[Math.floor(path.length * 0.45)], 50);
    stageGateStates(nearestGate(), GATE_OPEN - GATE_WARN + 0.3);
    G.invuln = 0;
    setBanner('EXIT UNLOCKED', 'Level 4. Thread the gates, ride the rifts, outrun the hounds.');
  } else if (name === 'clear') {
    // Real play is luck-dependent; retry nearby seeds until a run escapes so
    // the escape report is what the screenshot shows.
    for (let attempt = 0; attempt < 6; attempt++) {
      startRun(seed + attempt * 13);
      startLevel(3); G.screen = 'play';
      collectGems(3);
      driveTo(G.keyCell, 90);
      if (G.screen === 'play') threadNearestGate();
      if (G.screen === 'play') rideRift();
      if (G.screen === 'play') collectGems(1);
      if (G.screen === 'play') driveTo(G.exit, 90);
      if (G.screen === 'clear') break;
    }
  }
  window.__shotReady = true;
}
