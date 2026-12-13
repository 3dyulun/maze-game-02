// Sparkles, bursts, lantern trail and floating score text, all in cell coordinates.
export class Particles {
  constructor() { this.items = []; this.texts = []; }

  burst(x, y, color, count = 16, speed = 2.2, life = 0.7, size = 0.055) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.items.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.5,
        life: life * (0.6 + Math.random() * 0.7), age: 0,
        color, size: size * (0.6 + Math.random() * 0.9), drag: 2.4, grav: 1.6,
      });
    }
  }

  trail(x, y, color) {
    this.items.push({
      x: x + (Math.random() - 0.5) * 0.16, y: y + (Math.random() - 0.5) * 0.16,
      vx: (Math.random() - 0.5) * 0.25, vy: -0.35 - Math.random() * 0.3,
      life: 0.55, age: 0, color, size: 0.045 + Math.random() * 0.04, drag: 1, grav: -0.4,
    });
  }

  ring(x, y, color) {
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      this.items.push({
        x, y, vx: Math.cos(a) * 3.2, vy: Math.sin(a) * 3.2,
        life: 0.55, age: 0, color, size: 0.06, drag: 3.2, grav: 0,
      });
    }
  }

  floatText(x, y, text, color = '#ffc94d') {
    this.texts.push({ x, y, text, color, age: 0, life: 1.15 });
  }

  update(dt) {
    for (const p of this.items) {
      p.age += dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.items = this.items.filter((p) => p.age < p.life);
    for (const t of this.texts) { t.age += dt; t.y -= dt * 0.55; }
    this.texts = this.texts.filter((t) => t.age < t.life);
  }

  draw(ctx, project, cellPx) {
    for (const p of this.items) {
      const k = 1 - p.age / p.life;
      const [sx, sy] = project(p.x, p.y);
      ctx.globalAlpha = Math.max(0, k) * 0.95;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1, p.size * cellPx * (0.5 + k * 0.7)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = `900 ${Math.max(14, cellPx * 0.46)}px system-ui, sans-serif`;
    for (const t of this.texts) {
      const k = 1 - t.age / t.life;
      const [rawX, sy] = project(t.x, t.y);
      const half = ctx.measureText(t.text).width / 2 + 6;
      const sx = Math.max(half, Math.min(1280 - half, rawX));
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,12,30,0.85)';
      ctx.strokeText(t.text, sx, sy);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
