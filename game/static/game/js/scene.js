// 舞台の描画(Canvas 2D)。視点は 2 種類:
//   view 'pound' … つく側の一人称。手前に自分の杵、中央に餅、奥にかえす人
//   view 'flip'  … かえす側の一人称。手前に自分の手、中央に餅と ○、奥に杵を振り上げる人
// 状態は読むだけで変更しない。毎フレーム draw(state) を呼ぶ。

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (t) => 1 - (1 - t) ** 3;
const INK = '#1f0608';
const LANE_H = 48;

// お正月の色: 紅・金・松葉・梅
const PALETTE = {
  flip: '#2fbf71',
  pound: '#e8112d',
  rest: '#ff8fb1',
  count: '#f7c531',
  gold: '#f7c531',
};
/** 色相を一周させず、紅(-15)〜金(45)〜松葉(145)の間をなめらかに往復させる */
const festHue = (x) => (345 + 160 * (0.5 - 0.5 * Math.cos(x))) % 360;
const FEST_HUES = [355, 45, 145, 340, 30];

export class Stage {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} o
   * @param {'pound'|'flip'} o.view
   * @param {{pound:{label:string,hue:number}, flip:{label:string,hue:number}}} o.players
   * @param {'max'|'mid'|'low'} o.intensity
   * @param {boolean} o.reduced
   * @param {boolean} o.mine この視点の役割を、この画面の人間が操作するか
   */
  constructor(canvas, { view, players, intensity, reduced, mine }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = view;
    this.players = players;
    this.intensity = reduced ? 'low' : intensity;
    this.mine = mine;
    this.pointer = null; // かえす側視点: マウス/指の位置(餅座標)
    this.trail = [];
    this.lastFlash = -Infinity;
    this.flash = null;
    this.punch = { at: -Infinity, s: 0 };
    this.lastPound = { at: -Infinity, grade: 'GOOD' };
    this.lastFlip = { at: -Infinity, grade: 'GOOD' };
    this.lastHit = { at: -Infinity, kind: 'pound', strength: 1 };
    this.ripples = []; // {x,y,at,color}
    this.pop = null;
    this.resize = new ResizeObserver(() => this.#fit());
    this.resize.observe(canvas);
    this.#fit();
  }

  #fit() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
    this.w = r.width;
    this.h = r.height;
    const playH = this.h - LANE_H;
    this.R = Math.max(40, Math.min(this.w * 0.33, playH * 0.36));
    this.cx = this.w / 2;
    this.my = LANE_H + playH * 0.6;
  }

  destroy() {
    this.resize.disconnect();
  }

  /** client 座標 → 餅座標(中心 0、半径 R を 1) */
  toMochi(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (clientX - r.left - this.cx) / this.R, y: (clientY - r.top - this.my) / this.R };
  }

  /** 餅座標 → canvas 内 px */
  toPx(p) {
    return { x: this.cx + p.x * this.R, y: this.my + p.y * this.R };
  }

  get mochiTop() {
    return { x: this.cx, y: this.my - this.R * 0.45 };
  }

  setPointer(p) {
    this.pointer = p;
  }

  // ---------- 演出のきっかけ ----------
  onNote(e, now) {
    const { note, grade } = e;
    if (grade === 'MISS') {
      if (note.role === 'pound') this.lastPound = { at: e.at, grade, miss: true };
      else this.lastFlip = { at: e.at, grade, miss: true };
      return;
    }
    const strength = grade === 'CRITICAL' ? 1.25 : grade === 'PERFECT' ? 1 : grade === 'GREAT' ? 0.8 : 0.6;
    if (note.role === 'pound') {
      this.lastPound = { at: e.at, grade };
      this.lastHit = { at: e.at, kind: 'pound', strength };
      if (this.intensity !== 'low') this.punch = { at: now, s: strength * (this.view === 'pound' ? 0.07 : 0.045) };
      const p = this.mochiTop;
      this.ripples.push({ x: p.x, y: p.y + this.R * 0.3, at: now, color: note.golden ? PALETTE.gold : PALETTE.pound, big: true });
    } else {
      this.lastFlip = { at: e.at, grade };
      this.lastHit = { at: e.at, kind: 'flip', strength };
      const p = this.toPx(note.pos);
      this.ripples.push({ x: p.x, y: p.y, at: now, color: note.golden ? PALETTE.gold : PALETTE.flip });
    }
    if (note.golden || grade === 'CRITICAL' || (e.fever && grade === 'PERFECT')) this.#requestFlash(now, note.golden ? PALETTE.gold : grade === 'CRITICAL' ? PALETTE.pound : '#ffffff');
  }

  onMochi(m, now) {
    this.pop = { at: now, type: m.type };
    this.#requestFlash(now, m.type.color);
  }

  /** 画面全体のフラッシュは 1 秒に 3 回まで(光過敏への配慮) */
  #requestFlash(now, color) {
    if (this.intensity === 'low' || now - this.lastFlash < 340) return;
    this.lastFlash = now;
    this.flash = { at: now, color };
  }

  // ---------- 描画 ----------
  /**
   * @param {object} s
   * @param {number} s.now ゲーム時計(ms)
   * @param {object} s.chart
   * @param {(id:number)=>object|null} s.resultOf
   * @param {boolean} s.fever
   * @param {number} s.combo
   * @param {{pos:{x,y}}|null} s.drag 人間のかえすの長押し
   * @param {{pos:{x,y}, down:boolean}|null} s.cpuHand
   * @param {{flip:string, pound:string}} s.controllers
   */
  draw(s) {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);

    const beat = s.chart.beatMs;
    const beatPhase = ((s.now % beat) + beat) % beat / beat; // 0 → 1
    const pulse = this.intensity === 'low' ? 0 : (1 - beatPhase) ** 3;

    ctx.save();
    // カメラのパンチ(打撃時のズーム)と FEVER のゆらぎ
    const pd = s.now - this.punch.at;
    let zoom = 1 + (pd >= 0 && pd < 400 ? this.punch.s * Math.exp(-pd / 90) : 0);
    if (this.intensity === 'max') zoom += pulse * 0.012;
    const wobble = s.fever && this.intensity === 'max' ? Math.sin(s.now / 260) * 0.018 : 0;
    ctx.translate(this.cx, this.my);
    ctx.rotate(wobble);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.cx, -this.my);

    this.#background(s, pulse);
    const partner = this.view === 'pound' ? 'flip' : 'pound';
    this.#farCharacter(s, partner);
    this.#usu();
    this.#mochi(s);
    this.#poundMarkers(s);
    this.#circles(s);
    this.#ripples(s.now);
    if (this.view === 'pound') {
      this.#partnerHands(s);
      this.#myKine(s);
    } else {
      this.#myHands(s);
    }
    this.#completionPop(s.now);
    ctx.restore();

    this.#lane(s);
    this.#flash(s.now);
  }

  #background(s, pulse) {
    const { ctx, w, h } = this;
    const m = s.measure;
    const kindHue = { flip: 145, pound: 352, rest: 340, count: 42 }[m?.kind ?? 'count'];
    if (this.intensity === 'low') {
      ctx.fillStyle = `hsl(${kindHue} 60% 22%)`;
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const t = s.now / 1000;
    const speed = s.fever ? 0.9 : 0.25;
    const rays = 18;
    // 色相は紅金の範囲でゆらす(一周はしない)
    const baseHue = (kindHue + Math.sin(t * (s.fever ? 3 : 0.8)) * 14 + 360) % 360;
    const shift = Math.floor(t * 4);
    const rad = Math.hypot(w, h);
    ctx.save();
    ctx.translate(this.cx, this.my);
    ctx.rotate(t * speed);
    for (let i = 0; i < rays; i += 1) {
      const a0 = (i / rays) * TAU;
      const a1 = ((i + 1) / rays) * TAU;
      // fever では紅・金・松・梅・橙の帯がぐるぐる入れ替わる。ふだんは金の帯をはさむ
      const hue = s.fever ? FEST_HUES[(i + shift) % FEST_HUES.length] : i % 2 ? baseHue : 44;
      const light = (i % 2 ? 40 : 56) + pulse * 10;
      ctx.fillStyle = `hsl(${hue} 92% ${light}%)`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rad, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // 拍ごとに広がる輪
    if (this.intensity === 'max') {
      const beatPhase = 1 - Math.cbrt(pulse || 0.0001);
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - beatPhase)})`;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(this.cx, this.my, this.R * (1.2 + beatPhase * 2.5), 0, TAU);
      ctx.stroke();
    }
    // 中央を少し暗くして、餅と ○ を読みやすくする
    const g = ctx.createRadialGradient(this.cx, this.my, this.R * 0.4, this.cx, this.my, this.R * 2.2);
    g.addColorStop(0, 'rgba(30,4,6,0.35)');
    g.addColorStop(1, 'rgba(30,4,6,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  /** 丸い体のキャラクター(ぎょろ目)。fever で目がぐるぐる */
  #character(x, y, size, hue, s, { squash = 0, look = 0 } = {}) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 + squash * 0.12, 1 - squash * 0.14);
    ctx.lineWidth = Math.max(3, size * 0.06);
    ctx.strokeStyle = INK;
    ctx.fillStyle = `hsl(${s.fever ? festHue(s.now / 300) : hue} 100% 62%)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, size, size * 0.92, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // 目(左右で違う方向を見る)
    const eyes = [[-0.38, -0.12, 0.3], [0.36, -0.18, 0.24]];
    for (const [ex, ey, er] of eyes) {
      const r = size * er;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex * size, ey * size, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      if (s.fever && this.intensity !== 'low') {
        this.#spiral(ex * size, ey * size, r * 0.8, s.now / 120);
      } else {
        const a = s.now / 700 + ex * 3 + look;
        ctx.beginPath();
        ctx.arc(ex * size + Math.cos(a) * r * 0.4, ey * size + Math.sin(a * 1.3) * r * 0.4, r * 0.42, 0, TAU);
        ctx.fill();
      }
    }
    // 口
    ctx.fillStyle = '#ff3d6e';
    ctx.beginPath();
    const open = 0.12 + squash * 0.25 + (s.fever ? 0.12 : 0);
    ctx.ellipse(0, size * 0.42, size * 0.32, size * open, 0, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #spiral(x, y, r, rot) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.beginPath();
    for (let i = 0; i <= 40; i += 1) {
      const k = i / 40;
      const a = rot + k * TAU * 2.5;
      ctx.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
    }
    ctx.stroke();
    ctx.restore();
  }

  #farCharacter(s, role) {
    const p = this.players[role];
    const x = this.cx;
    const y = this.my - this.R * 1.02;
    const size = this.R * 0.55;
    const last = role === 'pound' ? this.lastPound : this.lastFlip;
    const d = s.now - last.at;
    const squash = d >= 0 && d < 300 ? Math.exp(-d / 80) : 0;
    if (role === 'pound') this.#farKine(s, x, y, size);
    this.#character(x, y, size, p.hue, s, { squash });
    // 名札
    // 名札はキャラの左横(上のリズムレーンと杵に重ならない位置)
    const suffix = { cpu: '(CPU)', remote: '(オンライン)' }[s.controllers[role]] ?? '';
    this.#tag(x - size * 1.75, y - size * 0.2, `${p.label}${suffix}`, role);
  }

  /** 奥の人が振り上げる杵。つく瞬間に手前(餅)へ向かって大きくなりながら振り下ろす */
  #farKine(s, x, y, size) {
    const { ctx } = this;
    const next = this.#nextNote(s, 'pound');
    const d = s.now - this.lastPound.at;
    let k; // 0 = 振り上げ(頭上)、1 = 餅に当たった
    if (d >= 0 && d < 90 && !this.lastPound.miss) k = 1;
    else if (d >= 90 && d < 260) k = 1 - easeOut((d - 90) / 170);
    else if (next && next.t - s.now < 260 && next.t - s.now > 0) k = 0.15 * (1 - (next.t - s.now) / 260); // ため
    else k = 0;
    const top = { x: x + size * 0.9, y: y - size * 1.6 };
    const hit = { x: this.cx, y: this.my - this.R * 0.55 };
    const hx = top.x + (hit.x - top.x) * k;
    const hy = top.y + (hit.y - top.y) * k;
    const scale = 0.55 + k * 0.75; // 手前に来るほど大きい
    // 柄
    ctx.strokeStyle = INK;
    ctx.lineWidth = size * 0.22 * scale + 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + size * 0.5, y + size * 0.1);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = size * 0.22 * scale;
    ctx.stroke();
    this.#kineHead(hx, hy, size * 1.1 * scale, k > 0.9);
  }

  #kineHead(x, y, size, impact) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = Math.max(3, size * 0.07);
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#e07a1f';
    ctx.beginPath();
    ctx.roundRect(-size * 0.55, -size * 0.32, size * 1.1, size * 0.64, size * 0.18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.ellipse(0, size * 0.32, size * 0.55, size * 0.16, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (impact) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i += 1) {
        const a = Math.PI * (0.1 + i * 0.16);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * size * 0.7, size * 0.3 + Math.sin(a) * size * 0.3);
        ctx.lineTo(Math.cos(a) * size * 1.05, size * 0.3 + Math.sin(a) * size * 0.55);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  #usu() {
    const { ctx, cx, my, R } = this;
    ctx.lineWidth = Math.max(4, R * 0.05);
    ctx.strokeStyle = INK;
    // 胴(画面下までのびる)
    ctx.fillStyle = '#ff7a1a';
    ctx.beginPath();
    ctx.moveTo(cx - R * 1.32, my + R * 0.1);
    ctx.lineTo(cx - R * 1.12, this.h + 10);
    ctx.lineTo(cx + R * 1.12, this.h + 10);
    ctx.lineTo(cx + R * 1.32, my + R * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(31,6,8,.45)';
    ctx.lineWidth = Math.max(2, R * 0.03);
    for (let i = 1; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(cx - R * (1.3 - i * 0.03), my + R * (0.1 + i * 0.32));
      ctx.lineTo(cx + R * (1.3 - i * 0.03), my + R * (0.1 + i * 0.32));
      ctx.stroke();
    }
    // ふち
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(4, R * 0.05);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.ellipse(cx, my + R * 0.1, R * 1.32, R * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7a2e00';
    ctx.beginPath();
    ctx.ellipse(cx, my + R * 0.1, R * 1.12, R * 0.38, 0, 0, TAU);
    ctx.fill();
  }

  #mochi(s) {
    const { ctx, cx, my, R } = this;
    const dt = s.now - this.lastHit.at;
    let sx = 1;
    let sy = 1;
    if (dt >= 0 && dt < 700) {
      const e = Math.exp(-dt / (this.intensity === 'low' ? 50 : 120)) * this.lastHit.strength;
      const osc = this.intensity === 'low' ? 1 : Math.cos(dt / 30);
      if (this.lastHit.kind === 'pound') { sx = 1 + 0.35 * e * osc; sy = 1 - 0.4 * e * osc; } else { sx = 1 - 0.12 * e * osc; sy = 1 + 0.18 * e * osc; }
    }
    // 完成直後は新しい餅がふくらむ
    let grow = 1;
    if (this.pop) {
      const g = (s.now - this.pop.at - 250) / 300;
      if (g < 0) grow = 0.05;
      else if (g < 1) grow = easeOut(g);
    }
    const melt = this.intensity === 'low' ? 0 : s.fever ? 0.09 : 0.045;
    const t = s.now / 1000;
    const hue = festHue(s.now / 250);
    ctx.save();
    ctx.translate(cx, my);
    ctx.scale(sx * grow, sy * grow);
    ctx.lineWidth = Math.max(4, R * 0.05);
    ctx.strokeStyle = INK;
    ctx.fillStyle = s.fever ? `hsl(${hue} 100% 90%)` : '#fffaf0';
    ctx.beginPath();
    for (let i = 0; i <= 64; i += 1) {
      const a = (i / 64) * TAU;
      let r = 1 + melt * Math.sin(3 * a + t * 2.1) + melt * 0.7 * Math.sin(5 * a - t * 3.3);
      // 下側は垂れる(溶けている)
      if (Math.sin(a) > 0) r += melt * 1.6 * Math.max(0, Math.sin(a * 7 + t * 1.5)) * Math.sin(a);
      ctx.lineTo(Math.cos(a) * R * r, Math.sin(a) * R * 0.62 * r - R * 0.12);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // ツヤ
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = R * 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-R * 0.35, -R * 0.3, R * 0.25, Math.PI * 1.05, Math.PI * 1.5);
    ctx.stroke();
    // 顔
    const hit = dt >= 0 && dt < 180;
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2.5, R * 0.035);
    if (hit) {
      for (const ex of [-0.3, 0.3]) {
        ctx.beginPath();
        ctx.moveTo((ex - 0.08) * R, -R * 0.2);
        ctx.lineTo((ex + 0.08) * R, -R * 0.12);
        ctx.moveTo((ex + 0.08) * R, -R * 0.2);
        ctx.lineTo((ex - 0.08) * R, -R * 0.12);
        ctx.stroke();
      }
    } else if (s.fever && this.intensity !== 'low') {
      this.#spiral(-R * 0.3, -R * 0.16, R * 0.1, s.now / 100);
      this.#spiral(R * 0.3, -R * 0.16, R * 0.1, -s.now / 100);
    } else {
      ctx.beginPath();
      ctx.arc(-R * 0.3, -R * 0.16, R * 0.05, 0, TAU);
      ctx.arc(R * 0.3, -R * 0.16, R * 0.05, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#ff3d6e';
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.02, R * 0.09, hit ? R * 0.08 : R * 0.03, 0, 0, Math.PI * (hit ? 2 : 1));
    ctx.fill();
    ctx.restore();
  }

  #nextNote(s, role) {
    for (const n of s.chart.notes) {
      if (n.role !== role || s.resultOf(n.id)) continue;
      if (n.t < s.now - 200) continue;
      return n;
    }
    return null;
  }

  /** つく音符の輪(餅の中心で縮む) */
  #poundMarkers(s) {
    const { ctx, cx, my, R } = this;
    const mine = this.view === 'pound';
    const approach = s.chart.measureMs * 0.5;
    let shown = 0;
    for (const n of s.chart.notes) {
      if (n.role !== 'pound' || s.resultOf(n.id)) continue;
      if (!s.resultOf(n.twin)) continue; // 目標が決まっていない
      const dtn = n.t - s.now;
      if (dtn > approach || dtn < -150) continue;
      const k = clamp01(dtn / approach);
      const base = R * 0.42;
      const r = base * (1 + k * 1.8);
      ctx.save();
      ctx.globalAlpha = (mine ? 1 : 0.35) * (shown ? 0.5 : 1);
      ctx.lineWidth = mine ? 8 : 4;
      ctx.strokeStyle = n.golden ? PALETTE.gold : PALETTE.pound;
      ctx.beginPath();
      ctx.ellipse(cx, my - R * 0.12, r, r * 0.62, 0, 0, TAU);
      ctx.stroke();
      if (shown === 0) {
        ctx.setLineDash([8, 8]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(cx, my - R * 0.12, base, base * 0.62, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
      shown += 1;
      if (shown >= 2) break;
    }
  }

  /** かえす音符の ○(番号つき)と、つなぐ順の線 */
  #circles(s) {
    const { ctx, R } = this;
    const mine = this.view === 'flip';
    const approach = s.chart.measureMs * 0.5;
    const visible = s.chart.notes.filter((n) => n.role === 'flip' && n.chartT - s.now < s.chart.measureMs * 0.9 && n.chartT - s.now > -s.chart.measureMs * 0.6);
    const phrases = new Map();
    for (const n of visible) {
      if (!phrases.has(n.phrase)) phrases.set(n.phrase, []);
      phrases.get(n.phrase).push(n);
    }
    const cr = R * 0.2;
    for (const ns of phrases.values()) {
      const alpha = (mine ? 1 : 0.55) * clamp01(1 - (ns[0].chartT - s.now - s.chart.measureMs * 0.4) / (s.chart.measureMs * 0.5));
      if (alpha <= 0) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      // 線
      for (let i = 1; i < ns.length; i += 1) {
        const a = this.toPx(ns[i - 1].pos);
        const b = this.toPx(ns[i].pos);
        const done = s.resultOf(ns[i].id) && s.resultOf(ns[i].id).grade !== 'MISS' && s.resultOf(ns[i - 1].id)?.grade !== 'MISS';
        ctx.lineCap = 'round';
        ctx.strokeStyle = INK;
        ctx.lineWidth = cr * 0.55 + 6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.strokeStyle = done ? PALETTE.flip : 'rgba(255,255,255,.85)';
        ctx.lineWidth = cr * 0.55;
        ctx.setLineDash(done ? [] : [cr * 0.4, cr * 0.5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // ○
      for (const n of ns) {
        const p = this.toPx(n.pos);
        const res = s.resultOf(n.id);
        const dtn = n.t - s.now;
        if (res) {
          const age = s.now - (res.at ?? n.t);
          if (age > 400) continue;
          ctx.globalAlpha = alpha * (1 - age / 400);
        }
        ctx.lineWidth = 5;
        ctx.strokeStyle = INK;
        ctx.fillStyle = res ? (res.grade === 'MISS' ? '#777' : PALETTE.flip) : n.golden ? PALETTE.gold : '#fff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, cr, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = `900 ${Math.round(cr * 1.1)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(res?.grade === 'MISS' ? '×' : String(n.order + 1), p.x, p.y + 1);
        // 縮む輪
        if (!res && dtn <= approach && dtn > -150) {
          const k = clamp01(dtn / approach);
          ctx.strokeStyle = n.golden ? PALETTE.gold : PALETTE.flip;
          ctx.lineWidth = mine ? 6 : 3;
          ctx.beginPath();
          ctx.arc(p.x, p.y, cr * (1 + k * 2.4), 0, TAU);
          ctx.stroke();
        }
        ctx.globalAlpha = alpha;
      }
      ctx.restore();
    }
  }

  #ripples(now) {
    const { ctx } = this;
    this.ripples = this.ripples.filter((r) => now - r.at < 450);
    for (const r of this.ripples) {
      const k = (now - r.at) / 450;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 8 * (1 - k) + 2;
      ctx.beginPath();
      const rr = this.R * (r.big ? 0.4 + k * 1.4 : 0.2 + k * 0.6);
      ctx.ellipse(r.x, r.y, rr, rr * (r.big ? 0.6 : 1), 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** つく側視点: 手前の自分の杵 */
  #myKine(s) {
    const { cx, my, R, h } = this;
    const next = this.#nextNote(s, 'pound');
    const d = s.now - this.lastPound.at;
    // y: 0 = 振り上げ(画面上)、1 = 餅に当たった
    let k;
    if (d >= 0 && d < 80 && !this.lastPound.miss) k = 1;
    else if (d >= 80 && d < 260) k = 1 - easeOut((d - 80) / 180) * 0.7;
    else if (next && this.mine && next.t - s.now < 300 && next.t - s.now > -100) k = 0.3 - 0.3 * clamp01(1 - (next.t - s.now) / 300); // 振りかぶる
    else k = 0.3;
    if (this.lastPound.miss && d >= 0 && d < 300) k = 0.1 + Math.sin(d / 25) * 0.04;
    // 振りかぶっている間は右上に逃がし(奥の人が見えるように)、つく瞬間だけ中央へ振り下ろす
    const top = LANE_H - R * 0.35;
    const hitY = my - R * 0.72;
    const y = top + (hitY - top) * k;
    const hx = cx + R * 1.05 * (1 - k);
    const size = R * (0.95 + k * 0.4);
    // 柄は右下(自分の手元)へ
    const { ctx } = this;
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = R * 0.24 + 6;
    ctx.beginPath();
    ctx.moveTo(hx + size * 0.2, y + size * 0.1);
    ctx.lineTo(this.w * 0.92, h + 20);
    ctx.stroke();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = R * 0.24;
    ctx.stroke();
    this.#kineHead(hx, y, size, k > 0.95);
    // 手
    this.#glove(this.w * 0.86, h - R * 0.25, R * 0.32, -0.6, s);
  }

  /** つく側視点: 奥からのびる、かえす人の手 */
  #partnerHands(s) {
    // 相方の手: CPU は予定から、オンラインは届いた位置から。2 人ローカルは自分たちの長押し
    const hand = s.controllers.flip === 'human' ? (s.drag ? { pos: s.drag.pos, down: true } : null) : s.cpuHand;
    if (!hand) return;
    const p = this.toPx(hand.pos);
    this.#glove(p.x, p.y - (hand.down ? 0 : this.R * 0.1), this.R * 0.2, Math.PI, s, true);
  }

  /** かえす側視点: 自分の手(マウス/指の位置) */
  #myHands(s) {
    const { R, h, w } = this;
    // 左手は休み
    this.#glove(w * 0.12, h - R * 0.15, R * 0.34, 0.5, s);
    let p;
    let down = false;
    if (!this.mine && s.cpuHand) { // 2 人プレイでない CPU のかえす(ここは通常は来ない)
      p = this.toPx(s.cpuHand.pos);
      down = s.cpuHand.down;
    } else if (s.drag) {
      p = this.toPx(s.drag.pos);
      down = true;
    } else if (this.pointer) {
      p = this.toPx(this.pointer);
    } else {
      p = { x: w * 0.85, y: h - R * 0.2 };
    }
    // なぞった跡
    if (down) {
      this.trail.push({ x: p.x, y: p.y, at: s.now });
    }
    this.trail = this.trail.filter((q) => s.now - q.at < 260);
    if (this.trail.length > 1 && this.intensity !== 'low') {
      const { ctx } = this;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < this.trail.length; i += 1) {
        const a = this.trail[i - 1];
        const b = this.trail[i];
        const k = 1 - (s.now - b.at) / 260;
        ctx.strokeStyle = `hsla(${festHue(b.at / 120)} 100% 62% / ${k})`;
        ctx.lineWidth = R * 0.12 * k + 2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    const d = s.now - this.lastFlip.at;
    const squish = d >= 0 && d < 150 ? 1 - d / 150 : 0;
    this.#glove(p.x, p.y + R * 0.18, R * 0.3 * (1 - squish * 0.15), -0.25, s, false, down);
  }

  /** 手袋の手 */
  #glove(x, y, size, rot, s, fromBack = false, pressed = false) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.lineWidth = Math.max(3, size * 0.12);
    ctx.strokeStyle = INK;
    ctx.fillStyle = fromBack ? `hsl(${this.players.flip.hue} 100% 70%)` : pressed ? '#fff36b' : '#ffffff';
    // 指
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.ellipse(-size * 0.45 + i * size * 0.3, -size * 0.75, size * 0.16, size * 0.38, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.7, size * 0.6, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #completionPop(now) {
    if (!this.pop) return;
    const k = (now - this.pop.at) / 600;
    if (k < 0 || k >= 1) return;
    const { ctx, cx, my, R } = this;
    const x = cx + R * 2 * k * (this.view === 'pound' ? 1 : -1);
    const y = my - R * 0.2 - Math.sin(k * Math.PI) * R * 1.6;
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    ctx.translate(x, y);
    ctx.rotate(k * 6);
    ctx.scale(1 - k * 0.5, 1 - k * 0.5);
    ctx.fillStyle = this.pop.type.accent === 'rainbow' ? `hsl(${festHue(now / 120)} 100% 72%)` : this.pop.type.color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.7, R * 0.45, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #tag(x, y, text, role) {
    const { ctx } = this;
    ctx.save();
    ctx.font = `900 ${Math.max(11, Math.round(this.R * 0.13))}px system-ui, sans-serif`;
    const tw = ctx.measureText(text).width + 18;
    const th = Math.max(20, this.R * 0.2);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(x - tw / 2, y - th / 2, tw, th, th / 2);
    ctx.fill();
    ctx.fillStyle = PALETTE[role];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
    ctx.restore();
  }

  /** 上部のリズムレーン: 小節(かえす/つく/休み)・音符・休符・再生位置 */
  #lane(s) {
    const { ctx, w } = this;
    const { measureMs, slotMs } = s.chart;
    const span = measureMs * 2.2;
    const headX = w * 0.16;
    const pxPerMs = (w - headX) / (span * 0.82);
    const x = (t) => headX + (t - s.now) * pxPerMs;
    ctx.save();
    ctx.fillStyle = 'rgba(24,4,6,.84)';
    ctx.fillRect(0, 0, w, LANE_H);
    const labels = { flip: 'かえす', pound: 'つく', rest: '休み', count: 'じゅんび' };
    for (const m of s.chart.measures) {
      const x0 = x(m.start);
      const x1 = x(m.start + measureMs);
      if (x1 < 0 || x0 > w) continue;
      const myMeasure = m.kind === this.view;
      ctx.fillStyle = PALETTE[m.kind];
      ctx.globalAlpha = myMeasure ? 0.34 : 0.14;
      ctx.fillRect(x0, 0, x1 - x0, LANE_H);
      ctx.globalAlpha = 1;
      ctx.fillStyle = PALETTE[m.kind];
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(labels[m.kind] + (myMeasure ? '(あなた)' : ''), x0 + 4, 3);
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0, LANE_H);
      ctx.stroke();
      // 休符: 音符のない 8 分マスに小さな印
      if (m.kind === 'flip' || m.kind === 'pound') {
        for (let k = 0; k < 8; k += 1) {
          if (m.pattern.includes(k)) continue;
          const rx = x(m.start + k * slotMs);
          ctx.strokeStyle = 'rgba(255,255,255,.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(rx - 3, 30);
          ctx.lineTo(rx + 2, 34);
          ctx.lineTo(rx - 2, 38);
          ctx.lineTo(rx + 3, 42);
          ctx.stroke();
        }
      }
    }
    for (const n of s.chart.notes) {
      const nx = x(n.t);
      if (nx < -10 || nx > w + 10) continue;
      const res = s.resultOf(n.id);
      if (res && s.now - (res.at ?? n.t) > 250) continue;
      ctx.globalAlpha = res ? 0.4 : 1;
      ctx.fillStyle = n.golden ? PALETTE.gold : PALETTE[n.role];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (n.role === 'flip') ctx.arc(nx, 31, 8, 0, TAU);
      else ctx.roundRect(nx - 7, 24, 14, 14, 3);
      ctx.fill();
      ctx.stroke();
      if (n.role === 'flip') {
        ctx.fillStyle = INK;
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(n.order + 1), nx, 32);
      }
      ctx.globalAlpha = 1;
    }
    // 再生位置
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(headX, 0);
    ctx.lineTo(headX, LANE_H);
    ctx.stroke();
    ctx.restore();
  }

  #flash(now) {
    if (!this.flash) return;
    const k = (now - this.flash.at) / 220;
    if (k < 0 || k >= 1) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = 0.45 * (1 - k);
    ctx.fillStyle = this.flash.color;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.restore();
  }
}

export { PALETTE, LANE_H };
