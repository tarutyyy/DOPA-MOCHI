// 演出: パーティクル(canvas)、画面振動、浮かぶ文字。設定(振動オフ・動き軽減)を尊重する。

const COLORS = {
  rice: ['#fffaf0', '#f3ead8', '#ffffff'],
  spark: ['#f7c531', '#ffb13b', '#fff3a6'],
  pound: ['#e8112d', '#ff6b4a', '#fff4dc'],
  flip: ['#2fbf71', '#8fd49f', '#fff4dc'],
  // お正月の紙吹雪: 紅・金・白・松葉・梅
  rainbow: ['#e8112d', '#f7c531', '#fff4dc', '#2fbf71', '#ff8fb1', '#ffb13b'],
};

export class FxLayer {
  #particles = [];
  #resize = null;

  constructor(host, { reduced = false, shake = true } = {}) {
    this.host = host;
    this.reduced = reduced;
    this.shakeOn = shake && !reduced;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fx-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.#resize = new ResizeObserver(() => this.#fit());
    this.#resize.observe(host);
    this.#fit();
  }

  #fit() {
    const r = this.host.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = r.width;
    this.h = r.height;
  }

  /** x, y は host 左上からの px */
  burst(x, y, { kind = 'rice', count = 12, speed = 4, life = 600, size = 4, gravity = 0.18, shape = 'dot' } = {}) {
    const n = this.reduced ? Math.ceil(count / 4) : count;
    const palette = COLORS[kind] ?? COLORS.rice;
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.#particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - speed * 0.6,
        life, age: 0,
        size: size * (0.6 + Math.random() * 0.8),
        color: palette[Math.floor(Math.random() * palette.length)],
        gravity, shape,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
      });
    }
    if (this.#particles.length > 600) this.#particles.splice(0, this.#particles.length - 600);
  }

  /** 画面上部から紙吹雪 */
  confetti(count = 80) {
    const n = this.reduced ? 12 : count;
    for (let i = 0; i < n; i += 1) {
      this.#particles.push({
        x: Math.random() * this.w, y: -10 - Math.random() * this.h * 0.3,
        vx: (Math.random() - 0.5) * 1.5, vy: 1.5 + Math.random() * 2.5,
        life: 2600, age: 0, size: 5 + Math.random() * 4,
        color: COLORS.rainbow[i % COLORS.rainbow.length],
        gravity: 0.02, shape: 'rect', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.2,
      });
    }
  }

  update(dtMs) {
    const k = Math.min(3, dtMs / 16.67);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);
    const alive = [];
    for (const p of this.#particles) {
      p.age += dtMs;
      if (p.age >= p.life) continue;
      p.vy += p.gravity * k;
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.rot += p.vr * k;
      const t = p.age / p.life;
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else if (p.shape === 'star') {
        drawStar(ctx, p.x, p.y, p.size * (1 - t * 0.5), p.rot);
      } else {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size, p.size * 0.65, p.rot, 0, Math.PI * 2);
        ctx.fill();
      }
      alive.push(p);
    }
    ctx.globalAlpha = 1;
    this.#particles = alive;
  }

  get busy() {
    return this.#particles.length > 0;
  }

  shake(target, strength = 6) {
    if (!this.shakeOn || !target.animate) return;
    const s = strength;
    target.animate(
      [
        { transform: 'translate(0, 0)' },
        { transform: `translate(${-s}px, ${s * 0.6}px)` },
        { transform: `translate(${s * 0.7}px, ${-s * 0.4}px)` },
        { transform: `translate(${-s * 0.3}px, ${s * 0.2}px)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 160, easing: 'ease-out' },
    );
  }

  destroy() {
    this.#resize.disconnect();
    this.#particles = [];
    this.canvas.remove();
  }
}

function drawStar(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = rot + (i * Math.PI) / 5;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** 浮かんで消える文字(判定、加点など)。Web Animations API で動かす */
export function floatText(host, text, { x, y, className = '', reduced = false, duration = 700, rise = 40 } = {}) {
  const el = document.createElement('div');
  el.className = `float-text ${className}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  host.append(el);
  const frames = reduced
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [
      { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 0 },
      { transform: 'translate(-50%, -60%) scale(1.15)', opacity: 1, offset: 0.18 },
      { transform: 'translate(-50%, -60%) scale(1)', opacity: 1, offset: 0.55 },
      { transform: `translate(-50%, calc(-60% - ${rise}px)) scale(0.95)`, opacity: 0 },
    ];
  const anim = el.animate(frames, { duration, easing: 'ease-out', fill: 'forwards' });
  anim.onfinish = () => el.remove();
  return el;
}

/** 要素をぽんっと弾ませる */
export function bump(el, { scale = 1.25, duration = 180, reduced = false } = {}) {
  if (reduced || !el?.animate) return;
  el.animate([{ transform: 'scale(1)' }, { transform: `scale(${scale})` }, { transform: 'scale(1)' }], { duration, easing: 'ease-out' });
}
