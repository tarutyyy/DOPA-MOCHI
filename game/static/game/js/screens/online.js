// オンライン協力のロビー: 部屋を作る / コードで入る / だれかとマッチ。
// 2 人そろうとサーバーが同じシード・役割を配り、カウントダウンへ進む。
import { characterBody } from '../art.js';
import { DIFFICULTY, MATCHING, ROLE_LABEL } from '../config.js';
import { h, s, toast } from '../dom.js';
import { OnlineClient } from '../net.js';
import { STATES } from '../state.js';
import { screen, subHeader } from './common.js';

const avatar = (hue, role) => s('svg', { viewBox: '-44 -44 88 88', class: 'avatar', 'aria-hidden': 'true' },
  characterBody({ hue, band: role === 'pound' ? '#ff2bd6' : '#21f0a5', role }));

export function onlineScreen(root, app) {
  const ctrl = new AbortController();
  const timers = new Set();
  const st = app.store.settings;
  let handedOff = false;

  app.net?.close();
  const net = new OnlineClient();
  app.net = net;
  const profile = () => ({ name: st.nickname || 'あなた', role: st.rolePreference, difficulty: st.difficulty });

  const status = h('p.online-status', 'サーバーに接続中…');
  const panel = h('div.online-panel');
  const codeInput = h('input.code-input', {
    type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 4, placeholder: '0000', autocomplete: 'off', 'aria-label': '部屋コード(4 けた)',
  });
  const buttons = [];
  const button = (label, onclick, cls = '') => {
    const b = h(`button.btn${cls}`, { type: 'button', onclick, disabled: true }, label);
    buttons.push(b);
    return b;
  };
  const setEnabled = (on) => buttons.forEach((b) => { b.disabled = !on; });

  const doJoin = () => {
    const code = codeInput.value.replace(/\D/g, '');
    if (code.length !== 4) {
      status.textContent = '部屋コードは 4 けたの数字です。';
      return;
    }
    status.textContent = `部屋 ${code} に入っています…`;
    net.join(code, profile());
  };
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); }, { signal: ctrl.signal });

  const menu = h('div.online-menu',
    h('section.online-card',
      h('h3', '友だちと遊ぶ'),
      button('部屋を作る', () => { status.textContent = '部屋を作っています…'; net.create(profile()); }, '.primary'),
      h('div.join-row', codeInput, button('入る', doJoin))),
    h('section.online-card',
      h('h3', 'だれかと遊ぶ'),
      button('だれかとマッチ', () => { status.textContent = 'だれかを待っています…'; net.quick(profile()); showWaiting('だれかを待っています…'); })));

  const view = screen('online',
    subHeader(app, 'オンライン協力', ctrl.signal),
    h('p.sub', `あなた: ${st.nickname || 'あなた'} / 希望の役: ${st.rolePreference === 'auto' ? 'おまかせ' : ROLE_LABEL[st.rolePreference]} / ${DIFFICULTY[st.difficulty].label}(部屋を作った人の難易度で遊びます)`),
    status,
    menu,
    panel,
    h('p.mock-note', '別々の端末で同じページを開き、片方が部屋を作ってコードを伝えます。送るのはニックネームと操作のタイミングだけです。'));
  root.append(view);

  function showWaiting(text, code = null) {
    menu.hidden = true;
    const link = code ? `${location.origin}${location.pathname}?room=${code}` : null;
    panel.replaceChildren(h('div.online-card.waiting',
      code ? h('p.room-code', { 'aria-label': `部屋コード ${code.split('').join(' ')}` }, code) : null,
      code ? h('p', 'この番号(またはリンク)を相手に伝えてね') : null,
      link ? h('button.btn.small', {
        type: 'button',
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(link);
            toast('リンクをコピーしました');
          } catch {
            toast(link);
          }
        },
      }, 'リンクをコピー') : null,
      h('div.searching', { 'aria-hidden': 'true' }, [0, 1, 2].map((i) => h('span.search-dot', { style: { animationDelay: `${i * 0.12}s` } }))),
      h('p.sub', text),
      h('button.btn.ghost', { type: 'button', onclick: () => { net.leave(); panel.replaceChildren(); menu.hidden = false; status.textContent = 'キャンセルしました'; } }, 'やめる')));
  }

  const offs = [
    net.on('room', ({ code }) => {
      status.textContent = `部屋 ${code} を作りました`;
      showWaiting('相手が入るのを待っています…', code);
    }),
    net.on('waiting', () => { status.textContent = 'だれかを待っています…'; }),
    net.on('error', ({ message }) => {
      status.textContent = message;
      panel.replaceChildren();
      menu.hidden = false;
    }),
    net.on('close', () => {
      if (handedOff) return;
      status.textContent = 'サーバーとの接続が切れました。ページを再読み込みしてください。';
      setEnabled(false);
    }),
    net.on('start', (msg) => {
      app.sfx.matchFound();
      const humanRole = msg.role;
      const partnerRole = humanRole === 'pound' ? 'flip' : 'pound';
      const me = { label: st.nickname || 'あなた', hue: 22 };
      const partner = { label: msg.partner.name, hue: 200 };
      menu.hidden = true;
      status.textContent = 'あいてが見つかりました!';
      panel.replaceChildren(h('div.versus',
        h('div.player-card', { class: humanRole }, avatar(me.hue, humanRole), h('strong', me.label), h('span.role-chip', { class: humanRole }, ROLE_LABEL[humanRole])),
        h('div.vs', '×'),
        h('div.player-card', { class: partnerRole }, avatar(partner.hue, partnerRole),
          h('strong', partner.label, ' ', h('span.mock-tag', 'オンライン')),
          h('span.role-chip', { class: partnerRole }, ROLE_LABEL[partnerRole]))));
      const match = {
        mode: 'online', humanRole, seed: msg.seed, difficulty: msg.difficulty,
        players: { [humanRole]: me, [partnerRole]: partner },
      };
      // 開始前に相方が抜けたら、プレイ画面で CPU に切り替えられるよう印を付けておく
      offs.push(net.on('partner_left', () => { match.partnerGone = true; }));
      // 2 台がほぼ同時にカウントダウンを始められるよう、待ち時間は固定にする
      timers.add(setTimeout(() => {
        handedOff = true;
        app.go(STATES.COUNTDOWN, { match });
      }, MATCHING.revealMs));
    }),
  ];

  net.connect().then(() => {
    status.textContent = '接続しました。遊び方を選んでください。';
    setEnabled(true);
    const joinCode = app.state.context.joinCode;
    if (joinCode) {
      app.state.context.joinCode = null;
      codeInput.value = joinCode;
      doJoin();
    }
  }).catch(() => {
    status.textContent = 'サーバーに接続できませんでした。少しして再読み込みしてください。';
  });

  return {
    destroy() {
      ctrl.abort();
      timers.forEach(clearTimeout);
      offs.forEach((off) => off());
      if (!handedOff) {
        net.leave();
        net.close();
        if (app.net === net) app.net = null;
      }
    },
  };
}
