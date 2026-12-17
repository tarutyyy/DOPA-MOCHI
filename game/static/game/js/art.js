// SVG で描く独自のキャラクター・餅アイコン。外部画像は使わない。
import { s } from './dom.js';

const INK = '#3b2a1d';

/** 図鑑・リザルト用の餅アイコン */
export function mochiIcon(type, { size = 64, locked = false } = {}) {
  const id = `g-${type.id}-${Math.random().toString(36).slice(2, 7)}`;
  const fill = locked ? '#d9cbb3' : type.accent === 'rainbow' ? `url(#${id})` : type.color;
  const defs = s('defs', {},
    type.accent === 'rainbow' && !locked
      ? s('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '1' },
        ...['#e8112d', '#ffb13b', '#f7c531', '#fff4dc', '#2fbf71', '#ff8fb1'].map((c, i) => s('stop', { offset: `${i * 20}%`, 'stop-color': c })))
      : null);
  const parts = [
    defs,
    s('ellipse', { cx: 32, cy: 52, rx: 24, ry: 5, fill: 'rgba(59,42,29,.15)' }),
    type.leaf && !locked ? s('path', { d: 'M8 42 Q14 18 40 22 Q30 40 8 42Z', fill: '#6c9a4b', stroke: INK, 'stroke-width': 2.5 }) : null,
    s('path', { d: 'M8 44 Q8 20 32 18 Q56 20 56 44 Q56 52 32 52 Q8 52 8 44Z', fill, stroke: INK, 'stroke-width': 3 }),
  ];
  if (locked) {
    parts.push(s('text', { x: 32, y: 44, 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 800, fill: '#a08d70' }, '?'));
  } else {
    if (type.dots) [[20, 34], [40, 30], [30, 42], [46, 42]].forEach(([x, y]) => parts.push(s('ellipse', { cx: x, cy: y, rx: 3.2, ry: 2.4, fill: type.accent })));
    if (type.id === 'ichigo') parts.push(s('path', { d: 'M26 18 Q32 6 38 18 Q32 24 26 18Z', fill: '#e2475c', stroke: INK, 'stroke-width': 2 }));
    if (type.stars) [[20, 32, 2], [40, 28, 1.6], [34, 42, 2.2], [48, 38, 1.4]].forEach(([x, y, r]) => parts.push(s('circle', { cx: x, cy: y, r, fill: '#fff' })));
    if (type.id === 'kinako') parts.push(s('path', { d: 'M14 40 Q32 30 50 40', stroke: type.accent, 'stroke-width': 3, fill: 'none', 'stroke-dasharray': '2 4', 'stroke-linecap': 'round' }));
    parts.push(
      s('circle', { cx: 25, cy: 38, r: 2.4, fill: type.stars ? '#fff' : INK }),
      s('circle', { cx: 39, cy: 38, r: 2.4, fill: type.stars ? '#fff' : INK }),
      s('path', { d: 'M29 43 q3 2.5 6 0', stroke: type.stars ? '#fff' : INK, 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }),
      s('ellipse', { cx: 20, cy: 42, rx: 3, ry: 1.8, fill: '#ff9fb0', opacity: 0.7 }),
      s('ellipse', { cx: 44, cy: 42, rx: 3, ry: 1.8, fill: '#ff9fb0', opacity: 0.7 }),
    );
    if (type.shine) parts.push(s('path', { d: 'M16 28 Q20 22 27 21', stroke: '#fff', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round', opacity: 0.85 }));
  }
  return s('svg', { viewBox: '0 0 64 60', width: size, height: size * (60 / 64), class: 'mochi-icon', 'aria-hidden': 'true' }, ...parts);
}

/** キャラクターの顔(丸い体)。hue で色を変える */
export function characterBody({ hue = 20, band = '#e2474b', role = 'pound' }) {
  const body = `hsl(${hue} 70% 72%)`;
  const g = s('g', { class: 'char-body' },
    s('ellipse', { cx: 0, cy: 34, rx: 34, ry: 6, fill: 'rgba(59,42,29,.18)' }),
    s('path', { d: 'M-32 30 Q-36 -30 0 -32 Q36 -30 32 30 Z', fill: body, stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' }),
    // はちまき(つく役)/ 手ぬぐい(かえす役)
    role === 'pound'
      ? s('g', {}, s('path', { d: 'M-31 -12 Q0 -20 31 -12 L31 -4 Q0 -12 -31 -4Z', fill: band, stroke: INK, 'stroke-width': 2.5 }),
        s('path', { d: 'M28 -10 l12 -6 l-2 10Z', fill: band, stroke: INK, 'stroke-width': 2 }))
      : s('path', { d: 'M-30 -14 Q0 -40 30 -14 Q0 -22 -30 -14Z', fill: band, stroke: INK, 'stroke-width': 2.5 }),
    s('g', { class: 'eyes' },
      s('ellipse', { class: 'eye', cx: -11, cy: 4, rx: 3.6, ry: 4.6, fill: INK }),
      s('ellipse', { class: 'eye', cx: 11, cy: 4, rx: 3.6, ry: 4.6, fill: INK })),
    s('path', { class: 'mouth', d: 'M-6 14 Q0 19 6 14', stroke: INK, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }),
    s('ellipse', { cx: -20, cy: 12, rx: 5, ry: 3, fill: '#ff8fa0', opacity: 0.7 }),
    s('ellipse', { cx: 20, cy: 12, rx: 5, ry: 3, fill: '#ff8fa0', opacity: 0.7 }),
  );
  return g;
}

/** ホーム画面のロゴ用、杵と餅の小さな絵 */
export function logoArt() {
  return s('svg', { viewBox: '0 0 160 110', class: 'logo-art', 'aria-hidden': 'true' },
    s('ellipse', { cx: 80, cy: 98, rx: 56, ry: 8, fill: 'rgba(59,42,29,.15)' }),
    s('path', { d: 'M30 62 h100 l-8 34 h-84z', fill: '#b8733d', stroke: INK, 'stroke-width': 3.5, 'stroke-linejoin': 'round' }),
    s('ellipse', { cx: 80, cy: 62, rx: 50, ry: 10, fill: '#d08a4f', stroke: INK, 'stroke-width': 3.5 }),
    s('path', { d: 'M46 62 Q46 36 80 34 Q114 36 114 62 Q80 70 46 62Z', fill: '#fffaf0', stroke: INK, 'stroke-width': 3.5 }),
    s('circle', { cx: 70, cy: 50, r: 3, fill: INK }),
    s('circle', { cx: 90, cy: 50, r: 3, fill: INK }),
    s('path', { d: 'M75 56 q5 4 10 0', stroke: INK, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }),
    // 鏡餅の橙と葉
    s('path', { d: 'M80 32 Q70 22 60 26 Q68 34 80 32Z', fill: '#2fbf71', stroke: INK, 'stroke-width': 2.5 }),
    s('circle', { cx: 82, cy: 27, r: 9, fill: '#ff9a1f', stroke: INK, 'stroke-width': 3 }),
    s('g', { class: 'logo-kine' },
      s('rect', { x: 92, y: 4, width: 50, height: 9, rx: 4, fill: '#e0b27a', stroke: INK, 'stroke-width': 3, transform: 'rotate(28 92 8)' }),
      s('rect', { x: 128, y: 4, width: 24, height: 40, rx: 8, fill: '#c98a4b', stroke: INK, 'stroke-width': 3.5, transform: 'rotate(28 92 8)' })),
  );
}

/** メニュー用の線画アイコン(絵文字はフォント依存で表示されない環境があるため SVG で描く) */
export function menuIcon(name) {
  const p = { stroke: INK, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const shapes = {
    book: [s('path', { ...p, d: 'M4 6 Q10 4 16 7 Q22 4 28 6 V25 Q22 23 16 26 Q10 23 4 25Z', fill: '#fffaf0' }), s('path', { ...p, d: 'M16 7 V26' }),
      s('ellipse', { cx: 10, cy: 15, rx: 3.2, ry: 2.4, fill: '#f7b8c8', stroke: INK, 'stroke-width': 1.6 })],
    trophy: [s('path', { ...p, d: 'M10 5 H22 V12 Q22 19 16 19 Q10 19 10 12Z', fill: '#f6c945' }), s('path', { ...p, d: 'M10 8 H6 Q6 14 10 14 M22 8 H26 Q26 14 22 14 M16 19 V24 M11 27 H21 M12 24 H20' })],
    friends: [s('circle', { ...p, cx: 11, cy: 12, r: 5, fill: '#f7b8c8' }), s('circle', { ...p, cx: 22, cy: 13, r: 4.5, fill: '#8fd49f' }),
      s('path', { ...p, d: 'M3 27 Q4 18 11 18 Q18 18 19 27 M17 21 Q19 19 22 19 Q28 19 29 27' })],
    chart: [s('path', { ...p, d: 'M4 27 H28' }), s('rect', { ...p, x: 6, y: 16, width: 5, height: 11, fill: '#8fc3ff' }),
      s('rect', { ...p, x: 14, y: 9, width: 5, height: 18, fill: '#f6c945' }), s('rect', { ...p, x: 22, y: 13, width: 5, height: 14, fill: '#f7b8c8' })],
    gear: [s('circle', { ...p, cx: 16, cy: 16, r: 7, fill: '#e0d4bf' }), s('circle', { ...p, cx: 16, cy: 16, r: 2.5 }),
      s('path', { ...p, d: 'M16 3 V8 M16 24 V29 M3 16 H8 M24 16 H29 M6.8 6.8 L10.3 10.3 M21.7 21.7 L25.2 25.2 M6.8 25.2 L10.3 21.7 M21.7 10.3 L25.2 6.8' })],
  };
  return s('svg', { viewBox: '0 0 32 32', width: 30, height: 30, 'aria-hidden': 'true' }, ...(shapes[name] ?? []));
}

const CAPSULE_COLOR = {
  COMMON: '#c9b89a', UNCOMMON: '#2fbf71', RARE: '#ff8fb1', EPIC: '#b06ae0', LEGENDARY: 'rainbow',
};

/** ガチャのカプセル。上半分の色でレアリティをほのめかす */
export function capsuleIcon(rarity, { size = 56 } = {}) {
  const id = `cap-${Math.random().toString(36).slice(2, 8)}`;
  const color = CAPSULE_COLOR[rarity] ?? CAPSULE_COLOR.COMMON;
  const top = color === 'rainbow' ? `url(#${id})` : color;
  return s('svg', { viewBox: '0 0 64 64', width: size, height: size, class: 'capsule-icon', 'aria-hidden': 'true' },
    s('defs', {}, color === 'rainbow'
      ? s('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '0' },
        ...['#e8112d', '#f7c531', '#fff4dc', '#2fbf71', '#ff8fb1'].map((c, i) => s('stop', { offset: `${i * 25}%`, 'stop-color': c })))
      : null),
    s('path', { d: 'M6 32 A26 26 0 0 1 58 32 Z', fill: top, stroke: INK, 'stroke-width': 4 }),
    s('path', { d: 'M6 32 A26 26 0 0 0 58 32 Z', fill: '#ffffff', stroke: INK, 'stroke-width': 4 }),
    s('rect', { x: 4, y: 29, width: 56, height: 6, rx: 3, fill: INK }),
    s('path', { d: 'M17 18 Q23 11 32 10', stroke: '#fff', 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round', opacity: 0.85 }),
    s('text', { x: 32, y: 52, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 900, fill: INK }, '?'));
}
