// DOM ヘルパー。innerHTML に任意の文字列を入れないよう、要素は h() で組み立てる。

/**
 * h('button.btn.primary', { onclick, 'aria-label': '…' }, '子要素', …)
 */
export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs === null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    children.unshift(attrs);
    attrs = {};
  }
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** SVG 要素版。属性はそのまま setAttribute する */
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === 'class') el.setAttribute('class', v);
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function formatNumber(n) {
  return Math.round(n).toLocaleString('ja-JP');
}

export function formatPercent(r) {
  return `${(r * 100).toFixed(1)}%`;
}

export function formatDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 数値をカウントアップ表示する。動き軽減時は即時に最終値 */
export function countUp(el, to, { duration = 900, reduced = false, signal } = {}) {
  if (reduced || to === 0) {
    el.textContent = formatNumber(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    if (signal?.aborted) return;
    const t = Math.min(1, (now - start) / duration);
    el.textContent = formatNumber(to * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** 画面下部に短い通知を出す */
export function toast(message, { mock = false } = {}) {
  const host = document.querySelector('.toasts') ?? document.body.appendChild(h('div.toasts', { role: 'status' }));
  const el = h('div.toast', mock ? h('span.mock-tag', '模擬') : null, message);
  host.append(el);
  setTimeout(() => el.classList.add('out'), 1800);
  setTimeout(() => el.remove(), 2200);
}
