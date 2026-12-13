// Procedural maze: recursive-backtracker carving, braiding for loops, BFS distances and paths.
import { shuffle } from './random.js';

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w' },
  { dx: 0, dy: 1, wall: 's', opp: 'n' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e' },
];

export function generateMaze(cols, rows, rng, braid = 0.12) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, n: true, e: true, s: true, w: true, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);
  const stack = [at(0, rows - 1)];
  stack[0].visited = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cur.x + d.dx, cur.y + d.dy) }))
      .filter((o) => o.next && !o.next.visited);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur[d.wall] = false;
    next[d.opp] = false;
    next.visited = true;
    stack.push(next);
  }
  // Braid: knock through some dead-end walls so chases have escape loops, not only traps.
  for (const cell of cells) {
    const open = DIRS.filter((d) => !cell[d.wall]).length;
    if (open === 1 && rng() < braid * 2.2) {
      const closed = DIRS.filter((d) => cell[d.wall] && at(cell.x + d.dx, cell.y + d.dy));
      if (closed.length) {
        const d = closed[Math.floor(rng() * closed.length)];
        cell[d.wall] = false;
        at(cell.x + d.dx, cell.y + d.dy)[d.opp] = false;
      }
    } else if (rng() < braid * 0.35) {
      const closed = DIRS.filter((d) => cell[d.wall] && at(cell.x + d.dx, cell.y + d.dy));
      if (closed.length) {
        const d = closed[Math.floor(rng() * closed.length)];
        cell[d.wall] = false;
        at(cell.x + d.dx, cell.y + d.dy)[d.opp] = false;
      }
    }
  }
  for (const cell of cells) delete cell.visited;
  return { cols, rows, cells, at };
}

// Open passages out of a cell. The optional pass(cell, next) predicate lets the
// world hide passages a closed moon gate currently blocks.
export function neighbours(maze, cell, pass = null) {
  const out = [];
  for (const d of DIRS) {
    if (!cell[d.wall]) {
      const next = maze.at(cell.x + d.dx, cell.y + d.dy);
      if (next && (!pass || pass(cell, next))) out.push(next);
    }
  }
  return out;
}

// Breadth-first distances from one cell; -1 means unreachable.
export function bfsDistances(maze, start, pass = null) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [start];
  dist[start.y * maze.cols + start.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist[cur.y * maze.cols + cur.x];
    for (const next of neighbours(maze, cur, pass)) {
      const i = next.y * maze.cols + next.x;
      if (dist[i] === -1) { dist[i] = d0 + 1; queue.push(next); }
    }
  }
  return dist;
}

// Shortest cell path from start to goal, both included, or null.
export function bfsPath(maze, start, goal, pass = null) {
  if (start === goal) return [start];
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [start];
  prev[start.y * maze.cols + start.x] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === goal) break;
    for (const next of neighbours(maze, cur, pass)) {
      const i = next.y * maze.cols + next.x;
      if (prev[i] === -2) { prev[i] = cur.y * maze.cols + cur.x; queue.push(next); }
    }
  }
  const goalI = goal.y * maze.cols + goal.x;
  if (prev[goalI] === -2) return null;
  const path = [];
  for (let i = goalI; i !== -1; i = prev[i]) path.push(maze.cells[i]);
  return path.reverse();
}

export function farthestCell(maze, dist, exclude = new Set()) {
  let best = null;
  let bestD = -1;
  for (const cell of maze.cells) {
    const d = dist[cell.y * maze.cols + cell.x];
    if (d > bestD && !exclude.has(cell)) { bestD = d; best = cell; }
  }
  return best;
}

export function deadEnds(maze) {
  return maze.cells.filter((c) => DIRS.filter((d) => !c[d.wall]).length === 1);
}

// Spread picks: shuffled candidates accepted only when far enough from earlier picks.
export function spreadPicks(rng, candidates, count, minGap) {
  const picks = [];
  for (const cell of shuffle(rng, [...candidates])) {
    if (picks.length >= count) break;
    if (picks.every((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= minGap)) picks.push(cell);
  }
  if (picks.length < count) {
    for (const cell of shuffle(rng, [...candidates])) {
      if (picks.length >= count) break;
      if (!picks.includes(cell)) picks.push(cell);
    }
  }
  return picks;
}

// Every wall as a segment in cell coordinates, each shared wall listed once.
export function wallSegments(maze) {
  const segs = [];
  for (const cell of maze.cells) {
    if (cell.n) segs.push([cell.x, cell.y, cell.x + 1, cell.y]);
    if (cell.w) segs.push([cell.x, cell.y, cell.x, cell.y + 1]);
    if (cell.y === maze.rows - 1 && cell.s) segs.push([cell.x, cell.y + 1, cell.x + 1, cell.y + 1]);
    if (cell.x === maze.cols - 1 && cell.e) segs.push([cell.x + 1, cell.y, cell.x + 1, cell.y + 1]);
  }
  return segs;
}
