import { mochiIcon } from '../art.js';
import { MOCHI_TYPES, RARITY_LABEL, RARITY_RULE } from '../config.js';
import { formatDate, h } from '../dom.js';
import { screen, subHeader } from './common.js';

export function collectionScreen(root, app) {
  const ctrl = new AbortController();
  const col = app.store.data.collection;
  const owned = MOCHI_TYPES.filter((m) => (col[m.id]?.count ?? 0) > 0);
  const rate = owned.length / MOCHI_TYPES.length;

  const dialog = h('dialog.detail');
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }, { signal: ctrl.signal });

  const open = (m) => {
    const entry = col[m.id];
    const has = (entry?.count ?? 0) > 0;
    dialog.replaceChildren(
      h('div.detail-body', { class: `rarity-${m.rarity.toLowerCase()}` },
        mochiIcon(m, { size: 120, locked: !has }),
        h('span.rarity-chip', { class: `rarity-${m.rarity.toLowerCase()}` }, RARITY_LABEL[m.rarity]),
        h('h3', has ? m.name : '???'),
        h('p', has ? m.desc : `出来ばえ ${RARITY_RULE.thresholds[m.rarity]} 以上で出やすくなる。品質・コンボ・精度を上げよう。`),
        has ? h('p.sub', `獲得数 ${entry.count} / 初獲得 ${formatDate(entry.firstAt)}`) : null,
        h('button.btn', { type: 'button', onclick: () => dialog.close(), autofocus: true }, 'とじる')));
    dialog.showModal();
  };

  const view = screen('collection',
    subHeader(app, '餅図鑑', ctrl.signal),
    h('section.collection-rate',
      h('span', `達成率 ${owned.length} / ${MOCHI_TYPES.length}`),
      h('div.progress', h('div.progress-fill', { style: { width: `${rate * 100}%` } })),
      h('strong', `${Math.round(rate * 100)}%`)),
    h('ul.collection-grid', MOCHI_TYPES.map((m) => {
      const count = col[m.id]?.count ?? 0;
      return h('li', h('button.card.mochi-card', {
        type: 'button', class: `rarity-${m.rarity.toLowerCase()} ${count ? 'owned' : 'locked'}`, onclick: () => open(m),
        'aria-label': count ? `${m.name} ${RARITY_LABEL[m.rarity]} ${count}個` : `未獲得 ${RARITY_LABEL[m.rarity]}`,
      },
      mochiIcon(m, { size: 64, locked: !count }),
      h('span.name', count ? m.name : '???'),
      h('span.rarity-chip', { class: `rarity-${m.rarity.toLowerCase()}` }, RARITY_LABEL[m.rarity]),
      h('span.count', count ? `×${count}` : '未獲得')));
    })),
    dialog);
  root.append(view);
  return { destroy: () => { ctrl.abort(); if (dialog.open) dialog.close(); } };
}
