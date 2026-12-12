// Screenshot staging and the autopilot play-test: both drive the real game rules
// (movement, collision, pickups, hounds, timer) with a weighted pathfinder that
// routes around shadow hounds, so a staged frame is a moment of real play.
import { G, startRun, startLevel, update, playerCell } from './world.js';
import { neighbours } from './maze.js';
import { input } from './input.js';

// Dijkstra over maze cells; cells near a hound cost extra so the keeper gives them room.
export function safePath(goal) {
  const { maze } = G;
  const start = playerCell();
  const dist = new Map([[start, 0]]);
  const prev = new Map();
  const open = [start];
  const enemyPenalty = (cell) => {
    if (G.flare > 0 || G.invuln > 0.4) return 0;
    let penalty = 0;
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
    for (const next of neighbours(maze, cur)) {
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
    const danger = G.enemies.some((e) => e.stun <= 0 && Math.hypot(e.x - G.player.x, e.y - G.player.y) < 1.05);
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
  G.banner = text; G.subBanner = sub; G.bannerT = 2.4;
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
  };
}

export function stageShot(name, seed) {
  if (name === 'cover') {
    startRun(seed);
    startLevel(2); G.screen = 'play';
    collectGems(4);
    const key = nearestPickup('key');
    if (key) {
      // Head for the key but stop mid-route so key, hounds and gems share the frame.
      const path = safePath(key.cell);
      if (path && path.length > 6) driveTo(path[Math.floor(path.length * 0.55)], 40);
    }
    if (G.hasKey) setBanner('EXIT UNLOCKED', 'Key in hand. Run for the glowing portal.');
    else setBanner('LEVEL 2', 'Golden key ahead. Shadow hounds are hunting.');
  } else if (name === 'flare') {
    startRun(seed);
    startLevel(2); G.screen = 'play';
    collectGems(2);
    const star = nearestPickup('star');
    if (star) driveTo(star.cell, 60);
    // Chase the nearest hound under flare until one is banished or close.
    for (let i = 0; i < 40 && G.flare > 2.5 && G.banished === 0; i++) {
      let target = null, bestD = Infinity;
      for (const e of G.enemies) {
        if (e.stun > 0) continue;
        const d = Math.hypot(e.x - G.player.x, e.y - G.player.y);
        if (d < bestD) { bestD = d; target = e; }
      }
      if (!target) break;
      driveTo(target.cell, 1.2);
    }
    setBanner('LANTERN FLARE', 'Hounds flee the light. Touch one to banish it.');
  } else if (name === 'deep') {
    startRun(seed);
    startLevel(4); G.screen = 'play';
    collectGems(4);
    driveTo(G.keyCell, 90);
    collectGems(2);
    const path = safePath(G.exit);
    if (path && path.length > 8) driveTo(path[Math.floor(path.length * 0.45)], 50);
    setBanner('EXIT UNLOCKED', 'Level 4. The portal is open, the hounds are faster.');
  } else if (name === 'clear') {
    startRun(seed);
    startLevel(3); G.screen = 'play';
    collectGems(4);
    driveTo(G.keyCell, 90);
    collectGems(1);
    driveTo(G.exit, 90);
  }
  window.__shotReady = true;
}
