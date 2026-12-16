import { KEYS } from '../config.js';
import { h, toast } from '../dom.js';
import { screen, segmented, subHeader } from './common.js';

const keyName = (code) => code.replace(/^Key/, '').replace('Semicolon', ';');

export function settingsScreen(root, app) {
  const ctrl = new AbortController();
  const st = app.store.settings;
  const set = (patch) => {
    app.store.updateSettings(patch);
    app.applySettings();
  };

  const volLabel = h('span.vol-value', `${Math.round(st.volume * 100)}`);
  const volume = h('input', {
    type: 'range', min: 0, max: 100, step: 5, value: Math.round(st.volume * 100), 'aria-label': '音量', id: 'vol',
  });
  volume.addEventListener('input', () => {
    volLabel.textContent = volume.value;
    set({ volume: volume.value / 100 });
  }, { signal: ctrl.signal });
  volume.addEventListener('change', () => app.sfx.pound('PERFECT'), { signal: ctrl.signal });

  const offsetLabel = h('span.vol-value', `${st.inputOffsetMs ?? 0} ms`);
  const offset = h('input', { type: 'range', min: -120, max: 120, step: 5, value: st.inputOffsetMs ?? 0, id: 'offset', 'aria-label': '判定の補正' });
  offset.addEventListener('input', () => {
    offsetLabel.textContent = `${offset.value} ms`;
    set({ inputOffsetMs: Number(offset.value) });
  }, { signal: ctrl.signal });

  const nickname = h('input', { type: 'text', maxlength: 10, value: st.nickname, id: 'nick', autocomplete: 'off' });
  nickname.addEventListener('change', () => set({ nickname: nickname.value.trim() || 'あなた' }), { signal: ctrl.signal });

  const toggle = (key, label) => {
    const input = h('input', { type: 'checkbox', role: 'switch', checked: st[key] });
    input.addEventListener('change', () => set({ [key]: input.checked }), { signal: ctrl.signal });
    return h('label.switch', input, h('span.switch-ui', { 'aria-hidden': 'true' }), h('span', label));
  };

  const confirmDialog = h('dialog.detail',
    h('div.detail-body',
      h('h3', 'データをリセットしますか?'),
      h('p', '自己ベスト・図鑑・統計がこの端末から消えます。設定は残ります。元に戻せません。'),
      h('div.row',
        h('button.btn', { type: 'button', onclick: () => confirmDialog.close(), autofocus: true }, 'やめる'),
        h('button.btn.danger', {
          type: 'button',
          onclick: () => {
            app.store.resetAll();
            confirmDialog.close();
            toast('データをリセットしました');
          },
        }, 'リセットする'))));

  const view = screen('settings',
    subHeader(app, '設定', ctrl.signal),
    h('section.settings-list',
      h('div.setting', h('label', { for: 'vol' }, '音量'), h('div.row', volume, volLabel)),
      h('div.setting', toggle('muted', 'ミュート')),
      h('div.setting', toggle('shake', '画面の振動')),
      h('div.setting',
        h('span.field-label', '動きを減らす'),
        segmented('motion', [['auto', '端末に合わせる'], ['on', 'オン'], ['off', 'オフ']], st.reducedMotion,
          (v) => set({ reducedMotion: v }), { label: '動きを減らす' })),
      h('div.setting',
        h('span.field-label', '刺激の強さ'),
        segmented('intensity', [['max', '最大(脳がとける)'], ['mid', 'ふつう'], ['low', '控えめ']], st.intensity,
          (v) => set({ intensity: v }), { label: '刺激の強さ' }),
        h('span.sub', '控えめ: 背景の回転・ズーム・フラッシュを止めます。画面全体のフラッシュは最大でも 1 秒に 3 回までです。')),
      h('div.setting', h('label', { for: 'offset' }, '判定の補正'), h('div.row', offset, offsetLabel),
        h('span.sub', '音より遅れて判定される感じがするなら + に、早いなら - にします。')),
      h('div.setting', h('label', { for: 'nick' }, 'ニックネーム(この端末だけ)'), nickname),
      h('div.setting',
        h('span.field-label', '操作'),
        h('ul.key-guide',
          h('li', h('strong', 'かえす: '), '光る ○ をマウス/指で長押しして、そのまま次の ○ へなぞる(キーの代わり: ', h('kbd', 'J'), h('kbd', 'Space'), ')'),
          h('li', h('strong', 'つく(1人): '), ...KEYS.solo.slice(0, 2).map((k) => h('kbd', k)), ' またはボタン/舞台をタップ'),
          h('li', h('strong', '2人 つく: '), ...KEYS.pound.map((k) => h('kbd', keyName(k)))),
          h('li', h('strong', '2人 かえす: '), ...KEYS.flip.map((k) => h('kbd', keyName(k)))),
          h('li', h('strong', '一時停止: '), h('kbd', 'Esc'), h('kbd', 'P')))),
      h('div.setting', h('button.btn.danger.ghost', { type: 'button', onclick: () => confirmDialog.showModal() }, 'データをリセット'))),
    confirmDialog);
  root.append(view);
  return { destroy: () => { ctrl.abort(); if (confirmDialog.open) confirmDialog.close(); } };
}
