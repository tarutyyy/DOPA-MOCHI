// 画面共通の部品。
import { h } from '../dom.js';
import { STATES } from '../state.js';

/** サブ画面のヘッダー(戻るボタン + 見出し)。Esc でもホームに戻る */
export function subHeader(app, title, signal, { mock = false } = {}) {
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) app.go(STATES.HOME);
  }, { signal });
  return h('header.sub-header',
    h('button.btn.icon-btn', { type: 'button', 'aria-label': 'ホームへ戻る', onclick: () => app.go(STATES.HOME) }, '←'),
    h('h2', { tabindex: '-1' }, title),
    mock ? h('span.mock-tag.big', mock === true ? '模擬' : mock) : h('span'));
}

/** 選択式のボタン群(ラジオ) */
export function segmented(name, options, value, onChange, { label } = {}) {
  const wrap = h('div.segmented', { role: 'radiogroup', 'aria-label': label ?? name });
  const buttons = options.map(([v, text]) => h('button.seg', {
    type: 'button', role: 'radio', 'aria-checked': String(v === value), dataset: { value: v },
    onclick: () => {
      buttons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === v)));
      onChange(v);
    },
  }, text));
  wrap.append(...buttons);
  return wrap;
}

export function screen(className, ...children) {
  return h(`main.screen.${className}`, ...children);
}
