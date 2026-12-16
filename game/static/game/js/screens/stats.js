import { DIFFICULTY, MOCHI_TYPES } from '../config.js';
import { formatDate, formatNumber, formatPercent, h } from '../dom.js';
import { screen, subHeader } from './common.js';

export function statsScreen(root, app) {
  const ctrl = new AbortController();
  const d = app.store.data;
  const owned = MOCHI_TYPES.filter((m) => app.store.isOwned(m.id)).length;
  const avgAcc = d.history.length ? d.history.reduce((a, x) => a + x.accuracy, 0) / d.history.length : 0;

  const view = screen('stats',
    subHeader(app, '統計', ctrl.signal),
    h('section.stat-grid',
      cell('自己ベスト', formatNumber(d.best.score)),
      cell('プレイ回数', `${d.plays} 回`),
      cell('累計生産数', `${formatNumber(d.totalMochi)} 個`),
      cell('最大コンボ', d.maxCombo),
      cell('平均精度(直近)', formatPercent(avgAcc)),
      cell('図鑑', `${owned} / ${MOCHI_TYPES.length}`)),
    h('h3', 'プレイ履歴(直近)'),
    d.history.length
      ? h('ol.history', d.history.slice(0, 15).map((x) => h('li',
        h('span.when', formatDate(x.at)),
        h('span.what', `${formatNumber(x.score)} 点`),
        h('span.sub', `${x.completed}個・${x.maxCombo}コンボ・${formatPercent(x.accuracy)}・${DIFFICULTY[x.difficulty]?.label ?? ''}${x.mode === 'local' ? '・2人' : ''}`))))
      : h('p.empty', 'まだ記録がありません。'));
  root.append(view);
  return { destroy: () => ctrl.abort() };
}

function cell(label, value) {
  return h('div.stat', h('span.hud-label', label), h('strong', value));
}
