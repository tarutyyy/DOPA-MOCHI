import { logoArt, menuIcon } from '../art.js';
import { DIFFICULTY, MOCHI_TYPES } from '../config.js';
import { formatNumber, h } from '../dom.js';
import { missionLabel, xpToNext } from '../missions.js';
import { STATES } from '../state.js';
import { screen, segmented } from './common.js';

const MENU = [
  [STATES.COLLECTION, '餅図鑑', 'book'],
  [STATES.RANKING, 'ランキング', 'trophy'],
  [STATES.FRIENDS, 'フレンド', 'friends'],
  [STATES.STATS, '統計', 'chart'],
  [STATES.SETTINGS, '設定', 'gear'],
];

export function homeScreen(root, app) {
  const ctrl = new AbortController();
  const { store } = app;
  const st = store.settings;
  const owned = MOCHI_TYPES.filter((m) => store.isOwned(m.id)).length;

  const start = () => (store.settings.mode === 'online'
    ? app.go(STATES.ONLINE, { joinCode: null })
    : app.go(STATES.MATCHING, { friendId: null }));

  const roleRow = h('div.field', { hidden: st.mode === 'local' },
    h('span.field-label', 'あなたの役'),
    segmented('role', [['pound', 'つく'], ['flip', 'かえす'], ['auto', 'おまかせ']], st.rolePreference,
      (v) => store.updateSettings({ rolePreference: v }), { label: 'あなたの役' }));

  const view = screen('home',
    h('section.hero',
      h('p.greeting', { 'aria-label': '謹賀新年' }, ...'謹賀新年'.split('').map((ch) => h('span', ch))),
      logoArt(),
      h('h1.title', { tabindex: '-1' }, 'DOPA', h('span.title-dash', '-'), 'MOCHI'),
      h('p.tagline', 'ついて、返して、もう一個。')),
    h('section.best-row',
      h('div.best', h('span.best-label', '自己ベスト'), h('strong.best-score', formatNumber(store.data.best.score))),
      h('div.best', h('span.best-label', 'プレイ'), h('strong', `${store.data.plays}回`)),
      h('div.best', h('span.best-label', '図鑑'), h('strong', `${owned}/${MOCHI_TYPES.length}`))),
    h('section.level-row',
      h('span.level-badge', `Lv.${store.data.level}`),
      h('div.xp-bar', h('div.xp-fill', { style: { width: `${(store.data.xp / xpToNext(store.data.level)) * 100}%` } })),
      h('span.sub', `${store.data.xp} / ${xpToNext(store.data.level)} XP`)),
    h('section.missions',
      h('h3', 'ミッション', h('span.sub', ' 達成で +150 XP')),
      h('ul', store.data.missions.map((m) => h('li', missionLabel(m))))),
    h('section.setup',
      h('div.field',
        h('span.field-label', 'あそびかた'),
        segmented('mode', [['solo', 'CPU と協力'], ['local', '2人で(同じ端末)'], ['online', 'オンライン(別の端末)']], st.mode, (v) => {
          store.updateSettings({ mode: v });
          roleRow.hidden = v === 'local';
        }, { label: 'あそびかた' })),
      roleRow,
      h('div.field',
        h('span.field-label', 'むずかしさ'),
        segmented('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label]), st.difficulty,
          (v) => store.updateSettings({ difficulty: v }), { label: 'むずかしさ' }))),
    h('button.btn.primary.play-btn', { type: 'button', onclick: start, 'data-autofocus': true },
      h('span', 'あそぶ'), h('small', 'Enter')),
    h('p.howto', 'かえす: 光る ○ を長押しでなぞってつなぐ。', h('br'), 'つく: かえしたリズムをまねてつく。休符で押すとおてつき!'),
    h('nav.menu', { 'aria-label': 'メニュー' },
      MENU.map(([state, label, icon]) => h('button.btn.menu-btn', { type: 'button', onclick: () => app.go(state) },
        h('span.menu-icon', menuIcon(icon)), h('span', label)))),
    h('p.mock-note', h('span.mock-tag', 'モック'), '授業用の試作です。マッチング・ランキング・フレンドは模擬で、データはすべてダミーです。'),
  );

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target === document.body) start();
  }, { signal: ctrl.signal });

  root.append(view);
  return { destroy: () => ctrl.abort() };
}
