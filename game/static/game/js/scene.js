// ゲーム画面の舞台(臼・杵・餅・2 人のキャラクター)を SVG で描き、毎フレーム動かす。
// ゲームの状態は読むだけで、変更しない。
import { characterBody } from './art.js';
import { s } from './dom.js';

const INK = '#3b2a1d';
const ROLE_COLOR = { pound: '#e2474b', flip: '#3f9a5c' };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

const PIVOT = { x: 112, y: 134 }; // 杵の回転中心(つく人の手)
const MOCHI = { x: 200, y: 190 }; // 餅の底の中心
const HAND = { rest: 300, near: 250, dip: { x: 238, y: 182 }, y: 168 };
const RING = { cx: 200, cy: 166, r: 58, spread: 92 };

export class Scene {
  constructor({ pounder, flipper, reducedMotion }) {
    this.reduced = reducedMotion;
    this.lastPound = { at: -Infinity, grade: 'GOOD' };
    this.lastFlip = { at: -Infinity, grade: 'GOOD' };
    this.lastHit = { at: -Infinity, kind: 'pound', strength: 1 };
    this.pop = null; // 完成した餅が飛んでいく演出
    this.grow = { at: -Infinity };
    this.progress = 0;
    this.el = this.#build(pounder, flipper);
  }

  #build(pounder, flipper) {
    const svg = s('svg', { viewBox: '0 0 400 280', class: 'scene-svg', role: 'img', 'aria-label': '餅つきの舞台' });

    // 床
    svg.append(
      s('rect', { x: -40, y: 218, width: 480, height: 80, fill: '#e9c99a' }),
      s('path', { d: 'M-40 218 H440', stroke: INK, 'stroke-width': 3 }),
      ...[40, 120, 200, 280, 360].map((x) => s('path', { d: `M${x} 230 l-12 50`, stroke: '#d9b27f', 'stroke-width': 3 })),
    );

    // 判定リング(目標の輪 + 縮んでくる輪)
    this.ringTarget = s('circle', { cx: RING.cx, cy: RING.cy, r: RING.r, fill: 'none', stroke: INK, 'stroke-width': 3, 'stroke-dasharray': '6 8', opacity: 0.35 });
    this.ringApproach = s('circle', { cx: RING.cx, cy: RING.cy, r: RING.r + RING.spread, fill: 'none', stroke: ROLE_COLOR.pound, 'stroke-width': 6, opacity: 0.9 });
    svg.append(this.ringTarget, this.ringApproach);

    // 足元の光(手番の人)
    this.glowPound = s('ellipse', { cx: 64, cy: 232, rx: 46, ry: 9, fill: ROLE_COLOR.pound, opacity: 0 });
    this.glowFlip = s('ellipse', { cx: 336, cy: 232, rx: 46, ry: 9, fill: ROLE_COLOR.flip, opacity: 0 });
    svg.append(this.glowPound, this.glowFlip);

    // 臼(奥側)
    svg.append(
      s('path', { d: 'M128 188 h144 l-12 44 h-120z', fill: '#b8733d', stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M134 206 h132 M138 222 h124', stroke: '#9a5d2e', 'stroke-width': 3 }),
      s('ellipse', { cx: 200, cy: 188, rx: 74, ry: 15, fill: '#d08a4f', stroke: INK, 'stroke-width': 3.5 }),
      s('ellipse', { cx: 200, cy: 188, rx: 58, ry: 10, fill: '#7a4524' }),
    );

    // 餅
    this.mochiGroup = s('g', { class: 'mochi' });
    this.mochiBody = s('path', { d: 'M-54 0 Q-56 -40 0 -42 Q56 -40 54 0 Q0 8 -54 0Z', fill: '#fffaf0', stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' });
    this.mochiGrains = s('g', { opacity: 1 },
      ...[[-30, -14], [-12, -26], [8, -12], [28, -22], [-4, -32], [36, -8], [-38, -6], [18, -32]]
        .map(([x, y]) => s('ellipse', { cx: x, cy: y, rx: 3.4, ry: 2, fill: '#e8dcc4', transform: `rotate(${(x * 7) % 40} ${x} ${y})` })));
    this.mochiShine = s('path', { d: 'M-34 -24 Q-26 -36 -8 -37', stroke: '#fff', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round', opacity: 0 });
    this.mochiEyesOpen = s('g', {},
      s('circle', { cx: -14, cy: -18, r: 3.2, fill: INK }), s('circle', { cx: 14, cy: -18, r: 3.2, fill: INK }),
      s('path', { d: 'M-5 -11 q5 4 10 0', stroke: INK, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round' }));
    this.mochiEyesHit = s('g', { opacity: 0 },
      s('path', { d: 'M-19 -18 l5 -4 l5 4 M9 -18 l5 -4 l5 4', stroke: INK, 'stroke-width': 2.8, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
      s('ellipse', { cx: 0, cy: -9, rx: 4, ry: 3, fill: INK }));
    this.mochiGroup.append(this.mochiBody, this.mochiGrains, this.mochiShine, this.mochiEyesOpen, this.mochiEyesHit,
      s('ellipse', { cx: -30, cy: -12, rx: 5, ry: 3, fill: '#ff9fb0', opacity: 0.6 }),
      s('ellipse', { cx: 30, cy: -12, rx: 5, ry: 3, fill: '#ff9fb0', opacity: 0.6 }));
    svg.append(this.mochiGroup);

    // 臼のふち(手前)
    svg.append(s('path', { d: 'M126 188 Q200 214 274 188', fill: 'none', stroke: INK, 'stroke-width': 3.5 }));

    // 完成して飛んでいく餅
    this.popGroup = s('g', { opacity: 0 });
    this.popBody = s('path', { d: 'M-40 0 Q-42 -30 0 -32 Q42 -30 40 0 Q0 6 -40 0Z', fill: '#fff', stroke: INK, 'stroke-width': 3.5 });
    this.popGroup.append(this.popBody);

    // つく人
    this.pounder = s('g', { transform: 'translate(64 198)' });
    this.pounderBody = characterBody({ hue: pounder.hue, band: '#e2474b', role: 'pound' });
    this.pounder.append(this.pounderBody);
    this.kine = s('g', {},
      s('rect', { x: -16, y: -5, width: 108, height: 10, rx: 5, fill: '#e0b27a', stroke: INK, 'stroke-width': 3 }),
      s('rect', { x: 78, y: -17, width: 34, height: 34, rx: 9, fill: '#c98a4b', stroke: INK, 'stroke-width': 3.5 }),
      s('path', { d: 'M86 -17 v34 M104 -17 v34', stroke: '#a96e36', 'stroke-width': 2.5 }),
      s('circle', { cx: 2, cy: 0, r: 8.5, fill: `hsl(${pounder.hue} 70% 72%)`, stroke: INK, 'stroke-width': 3 }),
      s('circle', { cx: 24, cy: 0, r: 8.5, fill: `hsl(${pounder.hue} 70% 72%)`, stroke: INK, 'stroke-width': 3 }));
    this.kineWrap = s('g', { transform: `translate(${PIVOT.x} ${PIVOT.y})` }, this.kine);

    // かえす人
    this.flipper = s('g', { transform: 'translate(336 198)' });
    this.flipperBody = characterBody({ hue: flipper.hue, band: '#3f9a5c', role: 'flip' });
    this.flipper.append(this.flipperBody);
    this.hand = s('g', {},
      s('ellipse', { cx: 0, cy: 0, rx: 12, ry: 9, fill: `hsl(${flipper.hue} 70% 72%)`, stroke: INK, 'stroke-width': 3 }),
      s('path', { d: 'M-8 -3 h-6 M-8 3 h-6', stroke: INK, 'stroke-width': 2.5, 'stroke-linecap': 'round' }));

    svg.append(this.pounder, this.flipper, this.popGroup, this.kineWrap, this.hand);

    // 名札
    const tag = (x, label, role) => s('g', { transform: `translate(${x} 262)` },
      s('rect', { x: -52, y: -13, width: 104, height: 24, rx: 12, fill: '#fffaf0', stroke: ROLE_COLOR[role], 'stroke-width': 3 }),
      s('text', { x: 0, y: 5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: INK }, label));
    svg.append(tag(64, pounder.label, 'pound'), tag(336, flipper.label, 'flip'));

    this.svg = svg;
    return svg;
  }

  /** SVG 座標を、要素 base の左上からのピクセル座標に変換(パーティクル用) */
  toLocal(x, y, base) {
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = new DOMPoint(x, y).matrixTransform(ctm);
    const r = base.getBoundingClientRect();
    return { x: pt.x - r.left, y: pt.y - r.top };
  }

  get mochiTop() {
    return { x: MOCHI.x, y: MOCHI.y - 40 };
  }

  onAction({ role, grade, at }) {
    if (grade === 'MISS') {
      if (role === 'pound') this.lastPound = { at, grade, miss: true };
      else this.lastFlip = { at, grade, miss: true };
      return;
    }
    const strength = grade === 'PERFECT' ? 1 : grade === 'GREAT' ? 0.8 : 0.6;
    if (role === 'pound') this.lastPound = { at, grade };
    else this.lastFlip = { at, grade };
    this.lastHit = { at, kind: role, strength };
  }

  onMochi({ type }, at) {
    this.pop = { at, type };
    this.grow = { at: at + 220 };
    this.popBody.setAttribute('fill', type.accent === 'rainbow' ? '#ffd7f0' : type.color);
  }

  setProgress(p) {
    this.progress = p;
  }

  /**
   * @param {object} v
   * @param {number} v.now ゲーム時計
   * @param {'pound'|'flip'} v.role 現在の手番
   * @param {number} v.targetAt
   * @param {number} v.startedAt
   * @param {'human'|'cpu'} v.controller
   */
  update(v) {
    const { now, role, targetAt, startedAt } = v;
    const turnP = clamp01((now - startedAt) / Math.max(1, targetAt - startedAt));

    // --- 杵 ---
    const sincePound = now - this.lastPound.at;
    let angle;
    if (sincePound >= 0 && sincePound < 80 && !this.lastPound.miss) angle = 4;
    else if (role === 'flip') angle = -38 * easeOut(clamp01((sincePound - 80) / Math.max(1, targetAt - this.lastPound.at)));
    else {
      angle = -38 - 40 * easeInOut(turnP);
      if (now > targetAt) angle += Math.sin((now - targetAt) / 40) * 2; // 待ちのぷるぷる
    }
    if (this.lastPound.miss && sincePound < 300) angle = -60 + Math.sin(sincePound / 30) * 6; // 空振り
    this.kine.setAttribute('transform', `rotate(${angle.toFixed(2)})`);

    // --- 手 ---
    const sinceFlip = now - this.lastFlip.at;
    let hx;
    let hy = HAND.y;
    if (sinceFlip >= 0 && sinceFlip < 130 && !this.lastFlip.miss) {
      const t = sinceFlip / 130;
      hx = HAND.dip.x + (HAND.near - HAND.dip.x) * t;
      hy = HAND.dip.y + (HAND.y - HAND.dip.y) * t;
    } else if (role === 'flip') {
      hx = HAND.rest - (HAND.rest - HAND.near) * easeOut(turnP);
    } else {
      hx = HAND.near + (HAND.rest - HAND.near) * easeOut(clamp01((sinceFlip - 130) / 160));
    }
    this.hand.setAttribute('transform', `translate(${hx.toFixed(1)} ${hy.toFixed(1)})`);

    // --- 餅の変形(Squash & Stretch) ---
    const dt = now - this.lastHit.at;
    let sx = 1;
    let sy = 1;
    let rot = 0;
    if (dt >= 0 && dt < 600) {
      const e = Math.exp(-dt / (this.reduced ? 50 : 110)) * this.lastHit.strength;
      const osc = this.reduced ? 1 : Math.cos(dt / 26);
      if (this.lastHit.kind === 'pound') {
        sx = 1 + 0.42 * e * osc;
        sy = 1 - 0.38 * e * osc;
      } else {
        sx = 1 - 0.16 * e * osc;
        sy = 1 + 0.2 * e * osc;
        rot = -10 * e;
      }
    }
    // 完成直後は新しい餅が臼から膨らむ
    const g = now - this.grow.at;
    const growScale = g < 0 && this.pop && now - this.pop.at >= 0 ? 0 : g >= 0 && g < 260 ? easeOut(g / 260) : 1;
    this.mochiGroup.setAttribute('transform',
      `translate(${MOCHI.x} ${MOCHI.y}) rotate(${rot.toFixed(2)}) scale(${(sx * growScale).toFixed(3)} ${(sy * growScale).toFixed(3)})`);
    const hit = dt >= 0 && dt < 160;
    this.mochiEyesOpen.setAttribute('opacity', hit ? 0 : 1);
    this.mochiEyesHit.setAttribute('opacity', hit ? 1 : 0);
    this.mochiGrains.setAttribute('opacity', (1 - this.progress).toFixed(2));
    this.mochiShine.setAttribute('opacity', (this.progress * 0.9).toFixed(2));

    // --- 完成した餅が飛ぶ ---
    if (this.pop) {
      const pt = (now - this.pop.at) / 520;
      if (pt >= 0 && pt < 1) {
        const x = MOCHI.x + 150 * pt;
        const y = MOCHI.y - 150 * Math.sin(pt * Math.PI * 0.85) - 30 * pt;
        const sc = 1 - 0.55 * pt;
        this.popGroup.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(pt * 220).toFixed(1)}) scale(${sc.toFixed(3)})`);
        this.popGroup.setAttribute('opacity', (1 - pt * pt).toFixed(2));
      } else {
        this.popGroup.setAttribute('opacity', 0);
      }
    }

    // --- 判定リング ---
    const human = v.controller === 'human';
    const remain = clamp01((targetAt - now) / Math.max(1, targetAt - startedAt));
    this.ringApproach.setAttribute('r', (RING.r + RING.spread * remain).toFixed(1));
    this.ringApproach.setAttribute('stroke', ROLE_COLOR[role]);
    this.ringApproach.setAttribute('stroke-width', human ? 7 : 3);
    this.ringApproach.setAttribute('stroke-dasharray', human ? 'none' : '4 8');
    this.ringApproach.setAttribute('opacity', now > targetAt ? 0.25 : human ? 0.95 : 0.4);
    this.ringTarget.setAttribute('stroke', human ? ROLE_COLOR[role] : INK);
    this.ringTarget.setAttribute('opacity', human ? 0.7 : 0.25);

    // --- 手番の人を強調、体の弾み ---
    this.glowPound.setAttribute('opacity', role === 'pound' ? 0.45 : 0);
    this.glowFlip.setAttribute('opacity', role === 'flip' ? 0.45 : 0);
    const bob = (t0, phase) => {
      const d = now - t0;
      const e = d >= 0 && d < 400 ? Math.exp(-d / 90) : 0;
      const breathe = this.reduced ? 0 : Math.sin(now / 320 + phase) * 0.018;
      return `translate(0 30) scale(${(1 + 0.12 * e - breathe).toFixed(3)} ${(1 - 0.14 * e + breathe).toFixed(3)}) translate(0 -30)`;
    };
    this.pounderBody.setAttribute('transform', bob(this.lastPound.at, 0));
    this.flipperBody.setAttribute('transform', bob(this.lastFlip.at, 1.7));
  }
}

export { ROLE_COLOR };
