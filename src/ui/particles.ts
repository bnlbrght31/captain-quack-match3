/** Confetti-like pop particles drawn on a canvas laid over the board. */
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

export class Particles {
  private ctx: CanvasRenderingContext2D;
  private items: Particle[] = [];
  private running = false;
  private last = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(width: number, height: number): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  burst(x: number, y: number, color: string, size: number, count = 9): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const speed = size * (2.2 + Math.random() * 2.2);
      const life = 0.35 + Math.random() * 0.25;
      this.items.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - size,
        r: size * (0.06 + Math.random() * 0.06),
        life,
        maxLife: life,
        color,
      });
    }
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number): void => {
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.items = this.items.filter((p) => (p.life -= dt) > 0);
    for (const p of this.items) {
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.life / p.maxLife;
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * k), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      // A thin dark rim keeps white and black particles visible on any background.
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(30, 40, 60, 0.25)';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (this.items.length > 0) requestAnimationFrame(this.frame);
    else this.running = false;
  };
}
