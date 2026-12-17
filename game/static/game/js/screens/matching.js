import { characterBody } from '../art.js';
import { KEYS, MATCHING, ROLE_LABEL } from '../config.js';
import { h, s } from '../dom.js';
import { STATES } from '../state.js';
import { screen } from './common.js';

function avatar(hue, role) {
  return s('svg', { viewBox: '-44 -44 88 88', class: 'avatar', 'aria-hidden': 'true' },
    characterBody({ hue, band: role === 'pound' ? '#e2474b' : '#3f9a5c', role }));
}

const keyName = (code) => code.replace(/^Key/, '').replace('Semicolon', ';');

export function matchingScreen(root, app) {
  const ctrl = new AbortController();
  const timers = new Set();
  const later = (fn, ms) => timers.add(setTimeout(fn, ms));
  const st = app.store.settings;
  const friendId = app.state.context.friendId ?? null;
  const me = { name: st.nickname || 'あなた', hue: 22 };

  const cancel = () => app.go(STATES.HOME);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancel(); }, { signal: ctrl.signal });

  const body = h('div.match-body');
  const view = screen('matching',
    h('h2', { tabindex: '-1' }, st.mode === 'local' ? '2人で協力' : friendId ? 'フレンドを待っています' : 'あいてをさがしています'),
    body,
    h('button.btn.ghost', { type: 'button', onclick: cancel }, 'やめる(Esc)'));
  root.append(view);

  const goCountdown = (match) => app.go(STATES.COUNTDOWN, { match });

  if (st.mode === 'local') {
    // 同じ端末で 2 人: 検索はせず、キー割り当てを見せてから始める
    const match = {
      mode: 'local',
      humanRole: 'pound',
      players: { pound: { label: 'プレイヤー1', hue: 22 }, flip: { label: 'プレイヤー2', hue: 145 } },
    };
    const startBtn = h('button.btn.primary', { type: 'button', onclick: () => goCountdown(match), 'data-autofocus': true }, 'はじめる(Enter)');
    body.append(
      h('div.versus',
        h('div.player-card.pound', avatar(22, 'pound'), h('strong', 'プレイヤー1'), h('span.role-chip.pound', 'つく'),
          h('span.keys', ['F', 'D', 'A'].map((k) => h('kbd', k)), ' / 左ボタン')),
        h('div.vs', '×'),
        h('div.player-card.flip', avatar(200, 'flip'), h('strong', 'プレイヤー2'), h('span.role-chip.flip', 'かえす'),
          h('span.keys', KEYS.flip.slice(0, 3).map((k) => h('kbd', keyName(k))), ' / 右ボタン'))),
      startBtn);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); goCountdown(match); }
    }, { signal: ctrl.signal });
    startBtn.focus();
    return { destroy: () => ctrl.abort() };
  }

  const status = h('p.match-status', '検索中…');
  body.append(
    h('div.searching', { 'aria-hidden': 'true' }, [0, 1, 2].map((i) => h('span.search-dot', { style: { animationDelay: `${i * 0.15}s` } }))),
    status,
    h('p.mock-note', h('span.mock-tag', '模擬'), 'オンライン対戦は未実装です。CPU が相手になります。'));

  app.api.findMatch({ preferredRole: st.rolePreference, friendId }, ctrl.signal).then((found) => {
    app.sfx.matchFound();
    const { partner, humanRole } = found;
    const partnerRole = humanRole === 'pound' ? 'flip' : 'pound';
    const players = {
      [humanRole]: { label: me.name, hue: me.hue },
      [partnerRole]: { label: `${partner.name}`, hue: partner.hue },
    };
    body.replaceChildren(
      h('p.match-found', 'あいてが見つかりました!'),
      h('div.versus',
        h('div.player-card', { class: humanRole }, avatar(me.hue, humanRole), h('strong', me.name), h('span.role-chip', { class: humanRole }, ROLE_LABEL[humanRole])),
        h('div.vs', '×'),
        h('div.player-card', { class: partnerRole }, avatar(partner.hue, partnerRole),
          h('strong', partner.name, ' ', h('span.mock-tag', 'CPU')),
          h('span.sub', `Lv.${partner.level} ${partner.title}`),
          h('span.role-chip', { class: partnerRole }, ROLE_LABEL[partnerRole]))),
      h('p.role-note', `あなたは「${ROLE_LABEL[humanRole]}」担当です`),
      h('p.sub', 'Enter / タップですぐ始める'),
    );
    const match = { mode: 'solo', humanRole, partner, players };
    // 待たせない: タップか Enter で即開始
    const skip = (e) => { e.preventDefault?.(); goCountdown(match); };
    window.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.code === 'Space') skip(e); }, { signal: ctrl.signal });
    body.addEventListener('pointerdown', skip, { signal: ctrl.signal });
    later(() => goCountdown(match), MATCHING.revealMs);
  }).catch((err) => {
    if (err.name !== 'AbortError') status.textContent = 'マッチングに失敗しました';
  });

  return {
    destroy() {
      ctrl.abort();
      timers.forEach(clearTimeout);
    },
  };
}
