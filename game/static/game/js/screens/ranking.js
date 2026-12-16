import { formatNumber, h } from '../dom.js';
import { screen, segmented, subHeader } from './common.js';

const PERIODS = [['daily', 'デイリー'], ['weekly', 'ウィークリー'], ['all', '全期間']];

function bestIn(history, period) {
  const now = new Date();
  const from = new Date(now);
  if (period === 'daily') from.setHours(0, 0, 0, 0);
  else if (period === 'weekly') from.setDate(now.getDate() - 7);
  else return Math.max(0, ...history.map((x) => x.score));
  return Math.max(0, ...history.filter((x) => new Date(x.at) >= from).map((x) => x.score));
}

export function rankingScreen(root, app) {
  const ctrl = new AbortController();
  const list = h('div.ranking-list', { 'aria-live': 'polite' });
  const mine = h('div.my-rank');
  let reqId = 0;

  const load = async (period) => {
    const id = ++reqId;
    list.classList.add('loading');
    const { history, best } = app.store.data;
    const myScore = period === 'all' ? best.score : bestIn(history, period);
    const data = await app.api.getRanking(period, { name: app.store.settings.nickname || 'あなた', score: myScore });
    if (id !== reqId || ctrl.signal.aborted) return;
    list.classList.remove('loading');
    mine.replaceChildren(
      data.mine
        ? h('p', 'あなたの順位 ', h('strong', `${data.mine.rank} 位`), ` / ${data.total} 人中 ・ スコア ${formatNumber(data.mine.score)}`)
        : h('p', 'この期間の記録はまだありません。遊んでランクインしよう!'),
      h('p.sub', `自己ベスト ${formatNumber(best.score)}`));
    list.replaceChildren(h('ol.rank-rows', data.rows.map((r) => h('li.rank-row', { class: r.isMe ? 'me' : '' },
      h('span.rank', { class: r.rank <= 3 ? `top top-${r.rank}` : '' }, r.rank),
      h('span.name', r.name, r.isMe ? h('span.me-tag', 'あなた') : null),
      h('span.score', formatNumber(r.score))))));
  };

  const view = screen('ranking',
    subHeader(app, 'ランキング', ctrl.signal, { mock: 'ダミーデータ' }),
    segmented('period', PERIODS, 'daily', load, { label: '期間' }),
    mine,
    list,
    h('p.mock-note', h('span.mock-tag', 'ダミー'), 'ほかのプレイヤーは架空です。あなたのスコアだけが実際の記録です。'));
  root.append(view);
  load('daily');
  return { destroy: () => ctrl.abort() };
}
