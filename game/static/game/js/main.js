// エントリーポイント。各層(状態・永続化・模擬通信・音・画面)を組み立てる。
import { MockApi } from './api.js';
import { Sfx } from './audio.js';
import { Router } from './router.js';
import { AppState, STATES } from './state.js';
import { SaveStore } from './storage.js';
import { collectionScreen } from './screens/collection.js';
import { friendsScreen } from './screens/friends.js';
import { homeScreen } from './screens/home.js';
import { matchingScreen } from './screens/matching.js';
import { onlineScreen } from './screens/online.js';
import { playScreen } from './screens/play.js';
import { rankingScreen } from './screens/ranking.js';
import { resultScreen } from './screens/result.js';
import { settingsScreen } from './screens/settings.js';
import { statsScreen } from './screens/stats.js';

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const app = {
  state: new AppState(),
  store: new SaveStore(),
  api: new MockApi(), // 将来: new RestApi('/api/') に差し替える
  sfx: new Sfx(),
  /** 画面遷移。キー操作とボタンが同時に発火した場合などの二重遷移は黙って無視する */
  go(next, context) {
    if (!this.state.can(next)) return false;
    this.state.go(next, context);
    return true;
  },
  get reducedMotion() {
    const pref = this.store.settings.reducedMotion;
    return pref === 'on' || (pref === 'auto' && motionQuery.matches);
  },
  applySettings() {
    const st = this.store.settings;
    this.sfx.setVolume(st.volume);
    this.sfx.setMuted(st.muted);
    const html = document.documentElement;
    html.classList.toggle('reduced-motion', this.reducedMotion);
    for (const level of ['max', 'mid', 'low']) html.classList.toggle(`intensity-${level}`, st.intensity === level);
  },
};

app.applySettings();
motionQuery.addEventListener('change', () => app.applySettings());

// 自動再生制限: 最初の操作で AudioContext を作る
const unlock = () => app.sfx.unlock();
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

// ボタンの「押した感」: クリック音
document.addEventListener('click', (e) => {
  if (e.target.closest('button:not([data-silent])')) app.sfx.click();
});

const root = document.getElementById('app');
const router = new Router(root, app, {
  home: { states: [STATES.HOME], mount: homeScreen },
  matching: { states: [STATES.MATCHING], mount: matchingScreen },
  online: { states: [STATES.ONLINE], mount: onlineScreen },
  play: { states: [STATES.COUNTDOWN, STATES.PLAYING], mount: playScreen },
  result: { states: [STATES.RESULT], mount: resultScreen },
  collection: { states: [STATES.COLLECTION], mount: collectionScreen },
  ranking: { states: [STATES.RANKING], mount: rankingScreen },
  friends: { states: [STATES.FRIENDS], mount: friendsScreen },
  stats: { states: [STATES.STATS], mount: statsScreen },
  settings: { states: [STATES.SETTINGS], mount: settingsScreen },
});
router.start();

// 共有リンク(?room=1234)から来たら、そのままオンラインの部屋に入る
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam && /^\d{4}$/.test(roomParam)) {
  history.replaceState(null, '', location.pathname);
  app.go(STATES.ONLINE, { joinCode: roomParam });
}

// デバッグ用(コンソールから状態を確認できる)。本番でも害はない
window.__dopamochi = app;
