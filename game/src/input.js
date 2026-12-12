// Keyboard, mouse click-to-walk and touch swipe / tap, normalised for the world update.
export const input = {
  keys: new Set(),
  clickCell: null,      // {x, y} cell the player asked to walk to, consumed by world
  dashQueued: false,
  anyKey: false,
};

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};

export function moveVector() {
  let x = 0, y = 0;
  if (input.keys.has('left')) x -= 1;
  if (input.keys.has('right')) x += 1;
  if (input.keys.has('up')) y -= 1;
  if (input.keys.has('down')) y += 1;
  if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
  return { x, y };
}

export function attachInput(canvas, hooks) {
  window.addEventListener('keydown', (ev) => {
    if (KEYMAP[ev.code]) { input.keys.add(KEYMAP[ev.code]); ev.preventDefault(); }
    if (ev.code === 'Space' || ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
      input.dashQueued = true; ev.preventDefault();
    }
    input.anyKey = true;
    hooks.onKey(ev.code);
  });
  window.addEventListener('keyup', (ev) => {
    if (KEYMAP[ev.code]) input.keys.delete(KEYMAP[ev.code]);
  });
  window.addEventListener('blur', () => input.keys.clear());

  let touchStart = null;
  const toCanvas = (ev) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - r.left) * (canvas.width / r.width),
      y: (ev.clientY - r.top) * (canvas.height / r.height),
    };
  };
  canvas.addEventListener('pointerdown', (ev) => {
    hooks.onPointer();
    const p = toCanvas(ev);
    touchStart = { ...p, t: performance.now() };
    if (ev.pointerType === 'mouse') hooks.onTap(p.x, p.y);
  });
  canvas.addEventListener('pointerup', (ev) => {
    if (!touchStart || ev.pointerType === 'mouse') return;
    const p = toCanvas(ev);
    const dx = p.x - touchStart.x, dy = p.y - touchStart.y;
    if (Math.hypot(dx, dy) > 34) hooks.onSwipe(dx, dy);
    else hooks.onTap(p.x, p.y);
    touchStart = null;
  });
}
