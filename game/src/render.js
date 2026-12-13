// All drawing: the readable maze, lantern keeper, shadow hounds, pickups, glowing exit,
// HUD with score and time, and the sidebar map that fills in as you explore.
import { VIEW, MAZE_BOX, SIDE_BOX, PALETTE as C, FLARE_TIME } from './config.js';
import { G, exploredPct, objectiveText, formatTime, gatePhase } from './world.js';
import { hash2 } from './random.js';
import { isMuted } from './audio.js';

let cellPx = 40, originX = 0, originY = 0;

export function layout() {
  cellPx = Math.min(MAZE_BOX.w / G.maze.cols, MAZE_BOX.h / G.maze.rows);
  originX = MAZE_BOX.x + (MAZE_BOX.w - cellPx * G.maze.cols) / 2;
  originY = MAZE_BOX.y + (MAZE_BOX.h - cellPx * G.maze.rows) / 2;
  return { cellPx, originX, originY };
}

export function project(x, y) { return [originX + x * cellPx, originY + y * cellPx]; }

export function cellAtPixel(px, py) {
  const cx = Math.floor((px - originX) / cellPx);
  const cy = Math.floor((py - originY) / cellPx);
  return G.maze.at(cx, cy);
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function text(ctx, str, x, y, size, color = C.ink, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// Small dark pill behind a label so EXIT / KEY / YOU read at a glance.
function labelPill(ctx, str, cx, cy, size, color) {
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  const w = ctx.measureText(str).width + size * 0.95;
  ctx.fillStyle = 'rgba(8,10,26,0.80)';
  rr(ctx, cx - w / 2, cy - size * 0.74, w, size * 1.48, size * 0.74); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.6;
  rr(ctx, cx - w / 2, cy - size * 0.74, w, size * 1.48, size * 0.74); ctx.stroke();
  text(ctx, str, cx, cy + 0.5, size, color, 'center', 900);
}

function drawBackdrop(ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#1b2250');
  grad.addColorStop(0.55, '#10142f');
  grad.addColorStop(1, '#070a1e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // A pale moon watching over the vault.
  const moonGlow = ctx.createRadialGradient(428, 42, 0, 428, 42, 130);
  moonGlow.addColorStop(0, 'rgba(205,216,255,0.20)');
  moonGlow.addColorStop(1, 'rgba(205,216,255,0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath(); ctx.arc(428, 42, 130, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8ecff';
  ctx.beginPath(); ctx.arc(428, 42, 27, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1b2250';
  ctx.beginPath(); ctx.arc(414, 33, 23, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 170; i++) {
    const x = hash2(i, 7, 3) * VIEW.w, y = hash2(i, 13, 5) * VIEW.h;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(G.time * 0.9 + i));
    ctx.globalAlpha = 0.22 * tw;
    ctx.fillStyle = '#cdd8ff';
    ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloor(ctx) {
  const { cols, rows } = G.maze;
  // Stone slab under the whole maze.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, originX - 10, originY - 6, cols * cellPx + 20, rows * cellPx + 20, 18); ctx.fill();
  for (const cell of G.maze.cells) {
    const seen = G.explored.has(cell.y * cols + cell.x);
    const alt = (cell.x + cell.y) % 2 === 0;
    ctx.fillStyle = seen ? (alt ? C.floorSeen : C.floorSeenAlt) : (alt ? C.floor : C.floorAlt);
    ctx.fillRect(originX + cell.x * cellPx, originY + cell.y * cellPx, cellPx + 0.5, cellPx + 0.5);
    if (seen) {
      // Lantern warmth pooling on explored stone, strongest near the keeper.
      const d = Math.hypot(cell.x + 0.5 - G.player.x, cell.y + 0.5 - G.player.y);
      const warm = Math.max(0, 0.36 - d * 0.085);
      if (warm > 0.01) {
        ctx.fillStyle = `rgba(255,176,92,${warm})`;
        ctx.fillRect(originX + cell.x * cellPx, originY + cell.y * cellPx, cellPx + 0.5, cellPx + 0.5);
      }
    } else {
      // Unexplored corridors sink into blue dark so the lit map reads at once.
      ctx.fillStyle = 'rgba(5,7,22,0.34)';
      ctx.fillRect(originX + cell.x * cellPx, originY + cell.y * cellPx, cellPx + 0.5, cellPx + 0.5);
    }
    // Faint carved rune dots, fixed per cell.
    const h = hash2(cell.x, cell.y, G.level * 31 + G.seed);
    if (h > 0.72) {
      ctx.globalAlpha = seen ? 0.5 : 0.28;
      ctx.fillStyle = h > 0.9 ? C.gold : '#7f8fd0';
      const [cx, cy] = project(cell.x + 0.5, cell.y + 0.5);
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.6, cellPx * 0.045), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  // Click-to-walk route dots.
  if (G.walkPath.length) {
    ctx.fillStyle = C.teal;
    for (const cell of G.walkPath) {
      const [cx, cy] = project(cell.x + 0.5, cell.y + 0.5);
      ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(2.5, cellPx * 0.09), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawWalls(ctx) {
  const thick = Math.max(8.5, cellPx * 0.28);
  ctx.lineCap = 'round';
  // Drop shadow pass, then stone body, then lit top edge.
  for (const [pass, color, width, dy] of [
    [0, C.wallShadow, thick + 6, thick * 0.36],
    [1, C.wall, thick, 0],
    [2, C.wallTop, thick * 0.36, -thick * 0.32],
  ]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of G.segments) {
      const [ax, ay] = project(x1, y1);
      const [bx, by] = project(x2, y2);
      ctx.moveTo(ax, ay + dy);
      ctx.lineTo(bx, by + dy);
    }
    ctx.stroke();
    void pass;
  }
  // Wall torches at some junctions, flickering.
  for (let y = 0; y <= G.maze.rows; y++) {
    for (let x = 0; x <= G.maze.cols; x++) {
      if (hash2(x, y, 99 + G.level) < 0.905) continue;
      const [cx, cy] = project(x, y);
      const flick = 0.8 + 0.3 * Math.sin(G.time * 9 + x * 3 + y * 7);
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cellPx * 0.72 * flick);
      glow.addColorStop(0, 'rgba(255,170,60,0.30)');
      glow.addColorStop(1, 'rgba(255,170,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cx, cy, cellPx * 0.72 * flick, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, cellPx * 0.07), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawExit(ctx) {
  const [cx, cy] = project(G.exit.x + 0.5, G.exit.y + 0.5);
  const open = G.exitOpen;
  const pulse = 0.85 + 0.15 * Math.sin(G.time * 4);
  const glowColor = open ? 'rgba(94,224,138,' : 'rgba(255,210,62,';
  // Rotating light rays so the portal is the brightest thing in the vault.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(G.time * (open ? 0.55 : 0.22));
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.fillStyle = `${glowColor}${open ? 0.16 : 0.10})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cellPx * 1.35, -cellPx * 0.16);
    ctx.lineTo(cellPx * 1.35, cellPx * 0.16);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cellPx * 1.7 * pulse);
  glow.addColorStop(0, `${glowColor}0.62)`);
  glow.addColorStop(1, `${glowColor}0)`);
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, cellPx * 1.7 * pulse, 0, Math.PI * 2); ctx.fill();
  // Portal arch, drawn over the wall line so it reads as set into the stone.
  const w = cellPx * 0.88, h = cellPx * 1.10;
  ctx.fillStyle = open ? '#0f3d27' : '#3d2c0e';
  rr(ctx, cx - w / 2, cy - h / 2, w, h, w / 2); ctx.fill();
  ctx.lineWidth = Math.max(3.5, cellPx * 0.10);
  ctx.strokeStyle = open ? C.green : C.gold;
  rr(ctx, cx - w / 2, cy - h / 2, w, h, w / 2); ctx.stroke();
  ctx.lineWidth = Math.max(1.6, cellPx * 0.04);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  rr(ctx, cx - w / 2 + cellPx * 0.07, cy - h / 2 + cellPx * 0.07, w - cellPx * 0.14, h - cellPx * 0.14, w / 2); ctx.stroke();
  // Swirl inside.
  ctx.save();
  rr(ctx, cx - w / 2 + 3, cy - h / 2 + 3, w - 6, h - 6, w / 2); ctx.clip();
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = open ? 'rgba(140,255,190,0.85)' : 'rgba(255,224,140,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const r = cellPx * (0.14 + i * 0.12);
    const a0 = G.time * (open ? 2.4 : 0.9) + i * 2.1;
    ctx.arc(cx, cy + cellPx * 0.05, r, a0, a0 + Math.PI * 1.35);
    ctx.stroke();
  }
  ctx.restore();
  if (!open) {
    // Padlock.
    ctx.fillStyle = C.gold;
    rr(ctx, cx - cellPx * 0.20, cy - cellPx * 0.02, cellPx * 0.40, cellPx * 0.37, 5); ctx.fill();
    ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(3.5, cellPx * 0.10);
    ctx.beginPath(); ctx.arc(cx, cy - cellPx * 0.05, cellPx * 0.175, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#5a3a08';
    ctx.beginPath(); ctx.arc(cx, cy + cellPx * 0.13, cellPx * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(cx - cellPx * 0.028, cy + cellPx * 0.13, cellPx * 0.056, cellPx * 0.13);
  }
  // EXIT label pill clear of the arch.
  const labelY = G.exit.y === 0 ? cy + h / 2 + cellPx * 0.30 : cy - h / 2 - cellPx * 0.32;
  labelPill(ctx, 'EXIT', cx, labelY, Math.max(13, cellPx * 0.34), open ? '#9dffc4' : C.gold);
}

// Moon gates: a sliding portcullis across a shortcut passage. Teal and retracted
// when open, amber and flashing in the warning, red bars across when shut. The
// crescent medallion carries a countdown arc for the current state.
const GATE_COLORS = { open: '#2effd2', warn: '#ffb02e', closed: '#ff4d6d' };

function drawGate(ctx, gate) {
  const s = cellPx;
  const { state, frac } = gatePhase(gate);
  const color = GATE_COLORS[state];
  const [cx, cy] = project(gate.x, gate.y);
  const flash = state === 'warn' ? 0.65 + 0.35 * Math.sin(G.time * 16) : 1;
  // Glow pool in the doorway, tinted by state.
  const pool = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.95);
  pool.addColorStop(0, state === 'open' ? 'rgba(46,255,210,0.30)'
    : state === 'warn' ? `rgba(255,176,46,${0.34 * flash})` : 'rgba(255,77,109,0.30)');
  pool.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pool;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.95, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  if (!gate.vertical) ctx.rotate(Math.PI / 2);
  // Local frame: x across the passage thickness, y along the span (-s/2..s/2).
  // In the warning the panel creeps down as the countdown drains.
  const amt = state === 'warn' ? gate.openAmount * (1 - frac * 0.5) : gate.openAmount;
  const panelLen = s * (1 - amt * 0.84)
    + (state === 'warn' ? Math.sin(G.time * 42) * s * 0.012 : 0);
  const y0 = -s / 2;
  // Track the panel slides in.
  ctx.fillStyle = 'rgba(10,13,34,0.85)';
  rr(ctx, -s * 0.27, y0 - s * 0.05, s * 0.54, s * 1.10, s * 0.10); ctx.fill();
  // Bars: state-tinted halo pass, then bright steel core.
  for (const [width, style] of [[Math.max(5, s * 0.13), color], [Math.max(2.4, s * 0.055), '#e6ebff']]) {
    ctx.strokeStyle = style;
    ctx.globalAlpha = style === color ? 0.45 * flash : 1;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const off of [-0.18, -0.09, 0, 0.09, 0.18]) {
      ctx.moveTo(off * s, y0 + s * 0.03);
      ctx.lineTo(off * s, y0 + panelLen);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Crossbars and the leading edge beam.
  ctx.strokeStyle = '#8f9bd8';
  ctx.lineWidth = Math.max(2.4, s * 0.06);
  ctx.beginPath();
  for (let t = 0.16; t < panelLen / s; t += 0.20) {
    ctx.moveTo(-s * 0.24, y0 + t * s);
    ctx.lineTo(s * 0.24, y0 + t * s);
  }
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.globalAlpha = flash;
  rr(ctx, -s * 0.28, y0 + panelLen - s * 0.055, s * 0.56, s * 0.11, s * 0.05); ctx.fill();
  ctx.globalAlpha = 1;
  // Stone posts with gold orbs at both ends of the span.
  for (const end of [-1, 1]) {
    const py = end * s * 0.52;
    ctx.fillStyle = '#4a3f8f';
    rr(ctx, -s * 0.20, py - s * 0.17, s * 0.40, s * 0.34, s * 0.09); ctx.fill();
    ctx.strokeStyle = C.wallTop; ctx.lineWidth = Math.max(1.6, s * 0.04);
    rr(ctx, -s * 0.20, py - s * 0.17, s * 0.40, s * 0.34, s * 0.09); ctx.stroke();
    const orb = ctx.createRadialGradient(0, py, 0, 0, py, s * 0.22);
    orb.addColorStop(0, 'rgba(255,210,62,0.85)');
    orb.addColorStop(1, 'rgba(255,210,62,0)');
    ctx.fillStyle = orb;
    ctx.beginPath(); ctx.arc(0, py, s * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.gold;
    ctx.beginPath(); ctx.arc(0, py, Math.max(2.6, s * 0.085), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Crescent medallion with the state countdown arc.
  const medR = Math.max(11, s * 0.30);
  ctx.fillStyle = 'rgba(10,13,34,0.92)';
  ctx.beginPath(); ctx.arc(cx, cy, medR, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.globalAlpha = flash;
  ctx.beginPath(); ctx.arc(cx, cy, medR, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(cx + medR * 0.12, cy, medR * 0.52, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(10,13,34,0.92)';
  ctx.beginPath(); ctx.arc(cx - medR * 0.16, cy - medR * 0.14, medR * 0.44, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, s * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, medR + Math.max(3.5, s * 0.09), -Math.PI / 2, -Math.PI / 2 + (1 - frac) * Math.PI * 2);
  ctx.stroke();
  if (s >= 40) labelPill(ctx, 'MOON GATE', cx, cy - medR - s * 0.30, Math.max(10, s * 0.24), color);
}

function drawPickup(ctx, p) {
  const bob = Math.sin(G.time * 3.2 + p.phase) * cellPx * 0.06;
  const [cx, cy0] = project(p.x, p.y);
  const cy = cy0 + bob;
  const s = cellPx;
  if (p.kind === 'gem') {
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.58);
    glow.addColorStop(0, 'rgba(62,230,196,0.55)'); glow.addColorStop(1, 'rgba(62,230,196,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, s * 0.58, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.teal;
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.32); ctx.lineTo(cx + s * 0.22, cy - s * 0.06);
    ctx.lineTo(cx, cy + s * 0.34); ctx.lineTo(cx - s * 0.22, cy - s * 0.06);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.32); ctx.lineTo(cx + s * 0.22, cy - s * 0.06); ctx.lineTo(cx - s * 0.22, cy - s * 0.06);
    ctx.closePath(); ctx.fill();
  } else if (p.kind === 'key') {
    // A column of light and a pulsing ring mark the key across the whole vault.
    const beam = ctx.createLinearGradient(0, cy - s * 1.7, 0, cy);
    beam.addColorStop(0, 'rgba(255,210,62,0)');
    beam.addColorStop(1, 'rgba(255,210,62,0.28)');
    ctx.fillStyle = beam;
    ctx.fillRect(cx - s * 0.26, cy - s * 1.7, s * 0.52, s * 1.7);
    const ringFrac = (G.time * 0.9 + p.phase) % 1;
    ctx.strokeStyle = `rgba(255,210,62,${(1 - ringFrac) * 0.75})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, s * (0.34 + ringFrac * 0.34), 0, Math.PI * 2); ctx.stroke();
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 1.1);
    glow.addColorStop(0, 'rgba(255,210,62,0.72)'); glow.addColorStop(1, 'rgba(255,210,62,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, s * 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(4.5, s * 0.14); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx - s * 0.20, cy - s * 0.13, s * 0.21, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.05, cy + s * 0.02); ctx.lineTo(cx + s * 0.38, cy + s * 0.38);
    ctx.moveTo(cx + s * 0.20, cy + s * 0.20); ctx.lineTo(cx + s * 0.38, cy + s * 0.12);
    ctx.moveTo(cx + s * 0.33, cy + s * 0.33); ctx.lineTo(cx + s * 0.48, cy + s * 0.23);
    ctx.stroke();
    labelPill(ctx, 'KEY', cx, cy - s * 0.68, Math.max(12, s * 0.32), C.gold);
  } else if (p.kind === 'star') {
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.82);
    glow.addColorStop(0, 'rgba(255,233,163,0.75)'); glow.addColorStop(1, 'rgba(255,233,163,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, s * 0.82, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a3';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? s * 0.37 : s * 0.17;
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2 + Math.sin(G.time * 2 + p.phase) * 0.2;
      const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
  } else if (p.kind === 'clock') {
    ctx.fillStyle = '#dff2ff';
    ctx.beginPath(); ctx.arc(cx, cy, s * 0.29, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = Math.max(3, s * 0.085); ctx.strokeStyle = '#5aa7e8'; ctx.stroke();
    ctx.strokeStyle = '#1d4e79'; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - s * 0.18);
    ctx.moveTo(cx, cy); ctx.lineTo(cx + s * 0.13, cy + s * 0.06);
    ctx.stroke();
    labelPill(ctx, '+12s', cx, cy - s * 0.56, Math.max(11, s * 0.28), '#8fd0ff');
  } else if (p.kind === 'heart') {
    ctx.fillStyle = '#ff5c85';
    const r = s * 0.24;
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 1.25);
    ctx.bezierCurveTo(cx - r * 2, cy - r * 0.2, cx - r * 0.9, cy - r * 1.5, cx, cy - r * 0.45);
    ctx.bezierCurveTo(cx + r * 0.9, cy - r * 1.5, cx + r * 2, cy - r * 0.2, cx, cy + r * 1.25);
    ctx.fill();
  }
}

function drawPlayer(ctx) {
  const p = G.player;
  const [cx, cy] = project(p.x, p.y);
  const s = cellPx;
  const bob = p.moving ? Math.abs(Math.sin(G.time * 11)) * s * 0.05 : Math.sin(G.time * 2.4) * s * 0.02;
  // Lantern light pool.
  const lightR = s * (G.flare > 0 ? 3.8 : 2.65) * (0.94 + 0.06 * Math.sin(G.time * 7));
  const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, lightR);
  light.addColorStop(0, G.flare > 0 ? 'rgba(255,233,163,0.46)' : 'rgba(255,190,90,0.34)');
  light.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = light;
  ctx.beginPath(); ctx.arc(cx, cy, lightR, 0, Math.PI * 2); ctx.fill();
  // Bright halo so the hero pops out of the stone.
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.92);
  halo.addColorStop(0, 'rgba(255,240,200,0.40)');
  halo.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.92, 0, Math.PI * 2); ctx.fill();
  if (G.invuln > 0 && G.screen === 'play' && Math.floor(G.time * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.40, s * 0.36, s * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  const y = cy - bob;
  ctx.save();
  ctx.translate(cx, cy + s * 0.08);
  ctx.scale(1.30, 1.30);
  ctx.translate(-cx, -(cy + s * 0.08));
  // Cloak body.
  ctx.fillStyle = '#e85d3d';
  ctx.beginPath();
  ctx.moveTo(cx, y - s * 0.34);
  ctx.quadraticCurveTo(cx + s * 0.34, y - s * 0.05, cx + s * 0.30, y + s * 0.34);
  ctx.quadraticCurveTo(cx, y + s * 0.22, cx - s * 0.30, y + s * 0.34);
  ctx.quadraticCurveTo(cx - s * 0.34, y - s * 0.05, cx, y - s * 0.34);
  ctx.fill();
  ctx.fillStyle = '#ff8a5c';
  ctx.beginPath();
  ctx.moveTo(cx, y - s * 0.34);
  ctx.quadraticCurveTo(cx + s * 0.20, y - s * 0.02, cx + s * 0.16, y + s * 0.30);
  ctx.quadraticCurveTo(cx, y + s * 0.20, cx - s * 0.16, y + s * 0.30);
  ctx.quadraticCurveTo(cx - s * 0.20, y - s * 0.02, cx, y - s * 0.34);
  ctx.fill();
  // Fox ears.
  ctx.fillStyle = '#e85d3d';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * s * 0.10, y - s * 0.34);
    ctx.lineTo(cx + side * s * 0.24, y - s * 0.62);
    ctx.lineTo(cx + side * s * 0.30, y - s * 0.28);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd9c4';
    ctx.beginPath();
    ctx.moveTo(cx + side * s * 0.17, y - s * 0.36);
    ctx.lineTo(cx + side * s * 0.24, y - s * 0.52);
    ctx.lineTo(cx + side * s * 0.27, y - s * 0.32);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e85d3d';
  }
  // Face.
  ctx.fillStyle = '#ffe3c2';
  ctx.beginPath(); ctx.arc(cx, y - s * 0.16, s * 0.235, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2033';
  const look = p.face * s * 0.035;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(cx + side * s * 0.09 + look, y - s * 0.19, s * 0.032, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#b45a3c'; ctx.lineWidth = Math.max(1.6, s * 0.035); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx + look, y - s * 0.10, s * 0.07, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.fillStyle = 'rgba(255,120,110,0.55)';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(cx + side * s * 0.16, y - s * 0.10, s * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  // Scarf.
  ctx.fillStyle = C.teal;
  rr(ctx, cx - s * 0.20, y + s * 0.03, s * 0.40, s * 0.11, s * 0.05); ctx.fill();
  // Lantern in hand, swinging.
  const swing = Math.sin(G.time * (p.moving ? 9 : 3)) * s * 0.05;
  const lx = cx + p.face * s * 0.38, ly = y + s * 0.16 + swing;
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = Math.max(2, s * 0.045);
  ctx.beginPath(); ctx.moveTo(cx + p.face * s * 0.22, y + s * 0.10); ctx.lineTo(lx, ly - s * 0.14); ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lx, ly, 0, lx, ly, s * 0.55);
  lampGlow.addColorStop(0, 'rgba(255,220,130,0.85)'); lampGlow.addColorStop(1, 'rgba(255,220,130,0)');
  ctx.fillStyle = lampGlow; ctx.beginPath(); ctx.arc(lx, ly, s * 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a3a16';
  rr(ctx, lx - s * 0.11, ly - s * 0.15, s * 0.22, s * 0.30, 3); ctx.fill();
  ctx.fillStyle = G.flare > 0 ? '#fff6d8' : '#ffd98a';
  rr(ctx, lx - s * 0.075, ly - s * 0.11, s * 0.15, s * 0.22, 2); ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 1;
  // Name tag so the hero reads at a glance.
  labelPill(ctx, 'YOU', cx, y - s * 1.04, Math.max(11, s * 0.30), '#ffd9a8');
}

function drawEnemy(ctx, e) {
  if (e.stun > 0) return;
  const [cx, cy] = project(e.x, e.y);
  const s = cellPx;
  const fleeing = G.flare > 0;
  const bob = Math.sin(G.time * 8 + e.phase) * s * 0.04;
  // Danger under-glow.
  const under = ctx.createRadialGradient(cx, cy + s * 0.2, 0, cx, cy + s * 0.2, s * 0.72);
  under.addColorStop(0, fleeing ? 'rgba(255,233,163,0.28)' : 'rgba(255,77,109,0.34)');
  under.addColorStop(1, 'rgba(255,77,109,0)');
  ctx.fillStyle = under;
  ctx.beginPath(); ctx.arc(cx, cy + s * 0.2, s * 0.72, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.38, s * 0.38, s * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  const y = cy + bob;
  ctx.save();
  ctx.translate(cx, cy + s * 0.06);
  ctx.scale(1.18, 1.18);
  ctx.translate(-cx, -(cy + s * 0.06));
  const body = fleeing ? '#7d74b8' : e.kind === 'wraith' ? '#3d2a63' : '#2a2148';
  // Smoky tail wisps.
  ctx.fillStyle = body;
  for (let i = 0; i < 3; i++) {
    const wx = cx - e.face * s * (0.24 + i * 0.10);
    const wy = y + s * 0.16 + Math.sin(G.time * 6 + e.phase + i * 1.7) * s * 0.06;
    ctx.globalAlpha = 0.55 - i * 0.15;
    ctx.beginPath(); ctx.arc(wx, wy, s * (0.17 - i * 0.035), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Body and head.
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(cx, y + s * 0.08, s * 0.34, s * 0.27, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + e.face * s * 0.20, y - s * 0.16, s * 0.24, 0, Math.PI * 2); ctx.fill();
  // Pointed ears / horns.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + e.face * s * 0.20 + side * s * 0.08, y - s * 0.34);
    ctx.lineTo(cx + e.face * s * 0.20 + side * s * 0.20, y - s * 0.60);
    ctx.lineTo(cx + e.face * s * 0.20 + side * s * 0.24, y - s * 0.30);
    ctx.closePath(); ctx.fill();
  }
  // Snout and fangs.
  ctx.fillStyle = fleeing ? '#9890cc' : '#46356e';
  ctx.beginPath(); ctx.ellipse(cx + e.face * s * 0.38, y - s * 0.08, s * 0.14, s * 0.10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  for (const off of [0.30, 0.44]) {
    ctx.beginPath();
    ctx.moveTo(cx + e.face * s * off, y - s * 0.02);
    ctx.lineTo(cx + e.face * s * (off + 0.045), y + s * 0.09);
    ctx.lineTo(cx + e.face * s * (off + 0.09), y - s * 0.02);
    ctx.closePath(); ctx.fill();
  }
  // Glowing eyes.
  const eye = fleeing ? '#ffe9a3' : '#ff4d6d';
  const glow = ctx.createRadialGradient(cx + e.face * s * 0.24, y - s * 0.20, 0, cx + e.face * s * 0.24, y - s * 0.20, s * 0.30);
  glow.addColorStop(0, fleeing ? 'rgba(255,233,163,0.5)' : 'rgba(255,77,109,0.55)');
  glow.addColorStop(1, 'rgba(255,77,109,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx + e.face * s * 0.24, y - s * 0.20, s * 0.30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = eye;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + e.face * s * 0.24 + side * s * 0.10, y - s * 0.20, s * 0.058, s * 0.078, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (fleeing) text(ctx, '!', cx, y - s * 0.86, Math.max(16, s * 0.5), '#ffe9a3', 'center', 900);
}

function chip(ctx, x, y, w, label, value, color) {
  ctx.fillStyle = 'rgba(28,35,80,0.94)';
  rr(ctx, x, y, w, 58, 13); ctx.fill();
  ctx.strokeStyle = C.panelEdge; ctx.lineWidth = 1.6;
  rr(ctx, x, y, w, 58, 13); ctx.stroke();
  text(ctx, label, x + w / 2, y + 15, 11.5, C.faint, 'center', 900);
  text(ctx, value, x + w / 2, y + 41, 27, color, 'center', 900);
}

function drawHud(ctx) {
  ctx.save();
  ctx.shadowColor = 'rgba(255,210,62,0.55)';
  ctx.shadowBlur = 16;
  text(ctx, 'LANTERN LABYRINTH', 24, 28, 30, C.gold, 'left', 900);
  ctx.restore();
  text(ctx, 'Find the key. Time the moon gates. Escape.', 24, 57, 15, C.dim, 'left', 700);
  const urgent = G.timeLeft <= 15 && G.screen === 'play';
  chip(ctx, 498, 8, 126, 'SCORE', String(G.score), C.ink);
  chip(ctx, 632, 8, 126, 'TIME', formatTime(G.timeLeft), urgent && Math.floor(G.time * 4) % 2 ? C.danger : C.teal);
  chip(ctx, 766, 8, 98, 'LEVEL', String(G.level), C.ink);
  chip(ctx, 872, 8, 126, 'MOVES', String(G.moves), C.ink);
  chip(ctx, 1006, 8, 118, 'MAP', `${exploredPct()}%`, C.violet);
  // Hearts.
  for (let i = 0; i < 5; i++) {
    const cx = 1146 + i * 26, cy = 30;
    ctx.fillStyle = i < G.lives ? '#ff5c85' : 'rgba(120,130,190,0.35)';
    const r = 8;
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 1.2);
    ctx.bezierCurveTo(cx - r * 1.9, cy - r * 0.2, cx - r * 0.85, cy - r * 1.45, cx, cy - r * 0.4);
    ctx.bezierCurveTo(cx + r * 0.85, cy - r * 1.45, cx + r * 1.9, cy - r * 0.2, cx, cy + r * 1.2);
    ctx.fill();
  }
  text(ctx, isMuted() ? 'M sound off' : 'M sound on', 1198, 58, 12, C.faint, 'center', 700);
}

function drawMinimap(ctx, x, y, w, h) {
  const { cols, rows } = G.maze;
  const s = Math.min(w / cols, h / rows);
  const ox = x + (w - s * cols) / 2, oy = y + (h - s * rows) / 2;
  ctx.fillStyle = '#141a38';
  rr(ctx, ox - 6, oy - 6, s * cols + 12, s * rows + 12, 10); ctx.fill();
  for (const cell of G.maze.cells) {
    const seen = G.explored.has(cell.y * cols + cell.x);
    ctx.fillStyle = seen ? '#3d4c96' : '#1c2347';
    ctx.fillRect(ox + cell.x * s, oy + cell.y * s, s - 0.5, s - 0.5);
  }
  ctx.strokeStyle = '#8f7fe0';
  ctx.lineWidth = Math.max(1.4, s * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of G.segments) {
    ctx.moveTo(ox + x1 * s, oy + y1 * s);
    ctx.lineTo(ox + x2 * s, oy + y2 * s);
  }
  ctx.stroke();
  // Exit, key, moon gates and player markers stay findable on the map.
  const mark = (cell, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(ox + (cell.x + 0.5) * s, oy + (cell.y + 0.5) * s, r, 0, Math.PI * 2); ctx.fill();
  };
  mark(G.exit, G.exitOpen ? C.green : C.gold, Math.max(4.5, s * 0.38));
  if (!G.hasKey) mark(G.keyCell, '#ffd98a', Math.max(3.5, s * 0.30));
  for (const gate of G.gates) {
    const gx = ox + gate.x * s, gy = oy + gate.y * s;
    const r = Math.max(4, s * 0.32);
    ctx.fillStyle = GATE_COLORS[gatePhase(gate).state];
    ctx.beginPath();
    ctx.moveTo(gx, gy - r); ctx.lineTo(gx + r, gy); ctx.lineTo(gx, gy + r); ctx.lineTo(gx - r, gy);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(8,10,26,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  for (const e of G.enemies) {
    if (e.stun > 0) continue;
    ctx.fillStyle = C.danger;
    ctx.beginPath(); ctx.arc(ox + e.x * s, oy + e.y * s, Math.max(3, s * 0.23), 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(ox + G.player.x * s, oy + G.player.y * s, Math.max(4.5, s * 0.36), 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.coral;
  ctx.beginPath(); ctx.arc(ox + G.player.x * s, oy + G.player.y * s, Math.max(3, s * 0.24), 0, Math.PI * 2); ctx.fill();
}

function checkRow(ctx, x, y, done, label, value) {
  ctx.fillStyle = done ? C.green : 'rgba(120,130,190,0.4)';
  ctx.beginPath(); ctx.arc(x + 9, y, 9.5, 0, Math.PI * 2); ctx.fill();
  text(ctx, done ? '✓' : '·', x + 9, y + 0.5, 13.5, '#10142b', 'center', 900);
  text(ctx, label, x + 29, y, 16.5, done ? C.ink : C.dim, 'left', 700);
  text(ctx, value, x + 300, y, 16.5, C.gold, 'right', 900);
}

function drawSidebar(ctx) {
  const { x, y, w } = SIDE_BOX;
  ctx.fillStyle = 'rgba(24,30,66,0.95)';
  rr(ctx, x, y, w, SIDE_BOX.h, 18); ctx.fill();
  ctx.strokeStyle = C.panelEdge; ctx.lineWidth = 1.6;
  rr(ctx, x, y, w, SIDE_BOX.h, 18); ctx.stroke();

  text(ctx, 'OBJECTIVE', x + 22, y + 28, 13, C.faint, 'left', 900);
  text(ctx, objectiveText(), x + 22, y + 57, 23, G.hasKey ? C.green : C.gold, 'left', 900);

  text(ctx, 'MAP — fills as you explore', x + 22, y + 90, 13, C.faint, 'left', 900);
  drawMinimap(ctx, x + 18, y + 104, w - 36, 216);
  // Map progress bar.
  const pct = exploredPct();
  ctx.fillStyle = '#141a38'; rr(ctx, x + 22, y + 330, w - 44, 16, 8); ctx.fill();
  ctx.fillStyle = C.violet; rr(ctx, x + 22, y + 330, Math.max(16, (w - 44) * pct / 100), 16, 8); ctx.fill();
  text(ctx, `Explored ${pct}%`, x + w / 2, y + 338, 12.5, '#fff', 'center', 900);
  text(ctx, '◆ moon gates turn on a cycle — thread one for +75', x + w / 2, y + 362, 13, C.teal, 'center', 800);

  let rowY = y + 392;
  checkRow(ctx, x + 18, rowY, G.hasKey, 'Golden key', G.hasKey ? 'held' : 'missing'); rowY += 30;
  checkRow(ctx, x + 18, rowY, G.gemsGot === G.gemsTotal, 'Ember gems', `${G.gemsGot} / ${G.gemsTotal}`); rowY += 30;
  checkRow(ctx, x + 18, rowY, G.exitOpen, 'Exit portal', G.exitOpen ? 'OPEN' : 'locked'); rowY += 30;
  checkRow(ctx, x + 18, rowY, G.threaded > 0, 'Moon gates threaded', String(G.threaded)); rowY += 30;
  checkRow(ctx, x + 18, rowY, G.banished > 0, 'Hounds banished', String(G.banished)); rowY += 38;

  // Flare and dash meters.
  text(ctx, 'LANTERN FLARE', x + 22, rowY, 12, C.faint, 'left', 900);
  ctx.fillStyle = '#141a38'; rr(ctx, x + 150, rowY - 8, w - 172, 16, 8); ctx.fill();
  if (G.flare > 0) {
    ctx.fillStyle = '#ffe9a3';
    rr(ctx, x + 150, rowY - 8, Math.max(16, (w - 172) * G.flare / FLARE_TIME), 16, 8); ctx.fill();
    text(ctx, `${G.flare.toFixed(0)}s`, x + 150 + (w - 172) / 2, rowY, 12, G.flare / FLARE_TIME > 0.45 ? '#5a3a08' : '#ffe9a3', 'center', 900);
  } else {
    text(ctx, 'grab a star', x + 150 + (w - 172) / 2, rowY, 12, C.faint, 'center', 700);
  }
  rowY += 30;
  text(ctx, 'DASH', x + 22, rowY, 12, C.faint, 'left', 900);
  ctx.fillStyle = '#141a38'; rr(ctx, x + 150, rowY - 8, w - 172, 16, 8); ctx.fill();
  const dashReady = G.dashCd <= 0;
  ctx.fillStyle = dashReady ? C.teal : '#3d6b8f';
  rr(ctx, x + 150, rowY - 8, Math.max(16, (w - 172) * (dashReady ? 1 : 1 - G.dashCd / 1.6)), 16, 8); ctx.fill();
  text(ctx, dashReady ? 'READY — Space' : 'charging', x + 150 + (w - 172) / 2, rowY, 12, dashReady ? '#0b2b26' : C.dim, 'center', 900);
  rowY += 42;
  text(ctx, 'WASD / arrows move · click a cell to walk there', x + w / 2, rowY, 13.5, C.dim, 'center', 700);
  text(ctx, 'Space dash · P pause · R restart · M mute', x + w / 2, rowY + 22, 13.5, C.dim, 'center', 700);
  text(ctx, 'Touch: tap a cell, swipe to dash that way', x + w / 2, rowY + 44, 13.5, C.faint, 'center', 600);
}

function drawBanner(ctx) {
  if (G.bannerT <= 0 || G.screen !== 'play') return;
  const alpha = Math.min(1, G.bannerT / 0.4, (2.4 - G.bannerT) / 0.25 + 0.2);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const cx = MAZE_BOX.x + MAZE_BOX.w / 2;
  const bh = G.subBanner ? 78 : 56;
  const by = MAZE_BOX.y + MAZE_BOX.h - bh - 12;
  ctx.fillStyle = 'rgba(14,18,42,0.92)';
  rr(ctx, cx - 330, by, 660, bh, 16); ctx.fill();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 2.5;
  rr(ctx, cx - 330, by, 660, bh, 16); ctx.stroke();
  text(ctx, G.banner, cx, by + 28, 30, C.gold, 'center', 900);
  if (G.subBanner) text(ctx, G.subBanner, cx, by + 59, 16.5, C.ink, 'center', 700);
  ctx.globalAlpha = 1;
}

function panel(ctx, w, h) {
  const cx = MAZE_BOX.x + MAZE_BOX.w / 2;
  const x = cx - w / 2, y = (VIEW.h - h) / 2;
  ctx.fillStyle = 'rgba(8,10,26,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = 'rgba(24,30,64,0.97)';
  rr(ctx, x, y, w, h, 24); ctx.fill();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 2.5;
  rr(ctx, x, y, w, h, 24); ctx.stroke();
  return { x, y, cx };
}

function drawTitle(ctx) {
  const { cx, y } = panel(ctx, 780, 560);
  // Crescent moon over the title.
  const moonGlow = ctx.createRadialGradient(cx, y + 66, 0, cx, y + 66, 90);
  moonGlow.addColorStop(0, 'rgba(205,216,255,0.35)');
  moonGlow.addColorStop(1, 'rgba(205,216,255,0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath(); ctx.arc(cx, y + 66, 90, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8ecff';
  ctx.beginPath(); ctx.arc(cx, y + 66, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(24,30,64,0.97)';
  ctx.beginPath(); ctx.arc(cx - 15, y + 56, 25, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(cx - 320, 0, cx + 320, 0);
  grad.addColorStop(0, '#ffd23e');
  grad.addColorStop(0.55, '#ffb35c');
  grad.addColorStop(1, '#ff7a59');
  ctx.save();
  ctx.shadowColor = 'rgba(255,176,92,0.6)';
  ctx.shadowBlur = 22;
  text(ctx, 'LANTERN LABYRINTH', cx, y + 140, 52, grad, 'center', 900);
  ctx.restore();
  text(ctx, 'The Gloaming Vault', cx, y + 182, 22, C.teal, 'center', 800);
  const lines = [
    'You are the lantern keeper. Every vault is a new maze.',
    'Find the GOLDEN KEY, unlock the glowing EXIT, and escape',
    'before the clock runs out. MOON GATES slam shut on a cycle,',
    'blocking keeper and hounds alike: wait, detour, or thread',
    'one as it closes for +75. Shadow hounds hunt by scent, so',
    'a wrong turn costs hearts. Grab a star to flare your lantern:',
    'hounds flee, and touching one banishes it. Ember gems, time',
    'crystals and a map that fills as you explore reward detours.',
  ];
  lines.forEach((line, i) => text(ctx, line, cx, y + 224 + i * 27, 17.5, C.ink, 'center', 600));
  text(ctx, 'WASD / arrows move · click a cell to walk · Space dash', cx, y + 462, 16, C.dim, 'center', 800);
  const pulse = 0.75 + 0.25 * Math.sin(G.time * 4);
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER or click to start', cx, y + 502, 22, C.green, 'center', 900);
  ctx.globalAlpha = 1;
  if (G.best > 0) text(ctx, `Best score ${G.best}`, cx, y + 532, 14, C.faint, 'center', 700);
}

function drawClear(ctx) {
  const s = G.clearStats;
  if (!s) return;
  const { cx, y } = panel(ctx, 660, 540);
  text(ctx, '✦ ESCAPED! ✦', cx, y + 56, 44, C.green, 'center', 900);
  text(ctx, `Level ${s.level} cleared with ${s.timeLeft}s to spare`, cx, y + 100, 19, C.ink, 'center', 700);
  const rows = [
    ['Escape bonus', '+500'],
    ['Time bonus', `+${s.timeBonus}`],
    [`Ember gems ${s.gemsGot} / ${s.gemsTotal}`, `+${s.gemBonus}`],
    [`Map explored ${s.map}%`, `+${s.mapBonus}`],
    ['Moon gates threaded', String(s.threaded)],
    ['Moves this run', String(s.moves)],
    ['Score', String(s.score)],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 148 + i * 40;
    text(ctx, label, cx - 230, ry, 19, C.dim, 'left', 700);
    text(ctx, value, cx + 230, ry, 21, i === rows.length - 1 ? C.gold : C.ink, 'right', 900);
  });
  const pulse = 0.75 + 0.25 * Math.sin(G.time * 4);
  ctx.globalAlpha = pulse;
  text(ctx, `Press ENTER for level ${s.level + 1} — bigger maze, faster hounds`, cx, y + 490, 19, C.green, 'center', 900);
  ctx.globalAlpha = 1;
}

function drawOver(ctx) {
  const { cx, y } = panel(ctx, 640, 430);
  text(ctx, 'THE LANTERN FADES', cx, y + 66, 38, C.danger, 'center', 900);
  text(ctx, G.overReason || '', cx, y + 116, 18, C.ink, 'center', 600);
  const rows = [
    ['Level reached', String(G.level)],
    ['Score', String(G.score)],
    ['Best score', String(G.best)],
    ['Gems gathered', String(G.gemsGot)],
    ['Hounds banished', String(G.banished)],
    ['Moves', String(G.moves)],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 166 + i * 36;
    text(ctx, label, cx - 200, ry, 18, C.dim, 'left', 700);
    text(ctx, value, cx + 200, ry, 20, C.ink, 'right', 900);
  });
  const pulse = 0.75 + 0.25 * Math.sin(G.time * 4);
  ctx.globalAlpha = pulse;
  text(ctx, 'Press ENTER to try a new labyrinth', cx, y + 392, 20, C.green, 'center', 900);
  ctx.globalAlpha = 1;
}

export function draw(ctx) {
  layout();
  drawBackdrop(ctx);
  ctx.save();
  if (G.shake > 0) {
    const m = G.shake * 14;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  drawFloor(ctx);
  for (const p of G.pickups) if (!p.taken && p.kind !== 'key') drawPickup(ctx, p);
  drawWalls(ctx);
  drawExit(ctx);
  for (const gate of G.gates) drawGate(ctx, gate);
  for (const p of G.pickups) if (!p.taken && p.kind === 'key') drawPickup(ctx, p);
  for (const e of G.enemies) drawEnemy(ctx, e);
  drawPlayer(ctx);
  G.particles.draw(ctx, project, cellPx);
  ctx.restore();
  // Vignette: corners sink so the lit maze carries the frame.
  const vig = ctx.createRadialGradient(
    MAZE_BOX.x + MAZE_BOX.w / 2, MAZE_BOX.y + MAZE_BOX.h / 2, 320,
    MAZE_BOX.x + MAZE_BOX.w / 2, MAZE_BOX.y + MAZE_BOX.h / 2, 860,
  );
  vig.addColorStop(0, 'rgba(4,6,18,0)');
  vig.addColorStop(1, 'rgba(4,6,18,0.40)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  if (G.flash > 0) {
    ctx.fillStyle = `rgba(255,60,90,${G.flash * 0.35})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  drawHud(ctx);
  drawSidebar(ctx);
  drawBanner(ctx);
  if (G.screen === 'title') drawTitle(ctx);
  else if (G.screen === 'clear') drawClear(ctx);
  else if (G.screen === 'over') drawOver(ctx);
  else if (G.screen === 'pause') {
    const { cx, y } = panel(ctx, 460, 240);
    text(ctx, 'PAUSED', cx, y + 80, 40, C.gold, 'center', 900);
    text(ctx, 'Press P or ENTER to keep exploring', cx, y + 140, 17, C.ink, 'center', 700);
    text(ctx, 'R restarts the run', cx, y + 176, 15, C.dim, 'center', 600);
  }
}
