import { characterBody } from '../art.js';
import { h, s, toast } from '../dom.js';
import { STATES } from '../state.js';
import { screen, subHeader } from './common.js';

const STATUS = { online: 'オンライン', playing: 'プレイ中', offline: 'オフライン' };

export function friendsScreen(root, app) {
  const ctrl = new AbortController();
  const list = h('ul.friend-list');

  const render = async () => {
    const friends = await app.api.getFriends();
    if (ctrl.signal.aborted) return;
    list.replaceChildren(...friends.map((f) => h('li.friend', { class: f.status },
      s('svg', { viewBox: '-44 -44 88 88', class: 'avatar small', 'aria-hidden': 'true' }, characterBody({ hue: f.hue, role: 'pound' })),
      h('div.friend-info', h('strong', f.name), h('span.sub', `Lv.${f.level}`)),
      h('span.status', { class: f.status }, h('span.dot'), STATUS[f.status]),
      h('button.btn.small', {
        type: 'button',
        disabled: f.status === 'offline',
        onclick: async (e) => {
          e.currentTarget.disabled = true;
          await app.api.invite(f.id);
          if (ctrl.signal.aborted) return;
          toast(`${f.name} さんを招待しました`, { mock: true });
          app.go(STATES.MATCHING, { friendId: f.id });
        },
      }, f.status === 'playing' ? '招待(待つ)' : '招待'))));
  };

  const view = screen('friends',
    subHeader(app, 'フレンド', ctrl.signal, { mock: true }),
    h('div.friend-tools',
      h('button.btn.small', { type: 'button', onclick: render }, '更新'),
      h('button.btn.small.ghost', { type: 'button', onclick: () => toast('フレンド追加は模擬機能です', { mock: true }) }, 'フレンドを追加')),
    list,
    h('p.mock-note', h('span.mock-tag', '模擬'), 'フレンドは架空です。招待すると、そのフレンド(を演じる CPU)と協力プレイします。'));
  root.append(view);
  render();
  return { destroy: () => ctrl.abort() };
}
