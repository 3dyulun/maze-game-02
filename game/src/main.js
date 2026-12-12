// Boot, fixed-step loop, screen flow and pointer actions for Lantern Labyrinth.
import { VIEW } from './config.js';
import { G, startRun, startLevel, nextLevel, update, walkTo } from './world.js';
import { draw, cellAtPixel, layout } from './render.js';
import { attachInput, input } from './input.js';
import { sfx, setMuted, isMuted } from './audio.js';
import { stageShot, autopilotLevel } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.w;
canvas.height = VIEW.h;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const shot = params.get('shot');

G.seed = seed;
startLevel(1);
G.screen = 'title';
if (shot) stageShot(shot, seed);

function confirm() {
  sfx.unlockAudio();
  if (G.screen === 'title' || G.screen === 'over') { startRun(seed); sfx.click(); }
  else if (G.screen === 'clear') { nextLevel(); sfx.click(); }
  else if (G.screen === 'pause') G.screen = 'play';
}

attachInput(canvas, {
  onKey(code) {
    sfx.unlockAudio();
    if (code === 'Enter' || code === 'NumpadEnter') confirm();
    else if (code === 'KeyP' || code === 'Escape') {
      if (G.screen === 'play') G.screen = 'pause';
      else if (G.screen === 'pause') G.screen = 'play';
    } else if (code === 'KeyR') {
      if (G.screen === 'play' || G.screen === 'pause' || G.screen === 'over') startRun(seed);
    } else if (code === 'KeyM') setMuted(!isMuted());
  },
  onPointer() { sfx.unlockAudio(); },
  onTap(px, py) {
    if (G.screen !== 'play') { confirm(); return; }
    layout();
    const cell = cellAtPixel(px, py);
    if (cell) walkTo(cell);
  },
  onSwipe(dx, dy) {
    if (G.screen !== 'play') { confirm(); return; }
    const horizontal = Math.abs(dx) > Math.abs(dy);
    const pc = G.player.cell;
    const target = G.maze.at(
      pc.x + (horizontal ? Math.sign(dx) * 4 : 0),
      pc.y + (horizontal ? 0 : Math.sign(dy) * 4),
    );
    if (target) { walkTo(target); input.dashQueued = true; }
  },
});

let last = performance.now();
let acc = 0;
function frame(now) {
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  const step = 1 / 60;
  while (acc >= step) { update(step); acc -= step; }
  draw(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for the maker's play-test and screenshot staging; harmless in normal play.
window.__game = G;
window.__autopilotLevel = autopilotLevel;
if (!shot) window.__shotReady = true;
