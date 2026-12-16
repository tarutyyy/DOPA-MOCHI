// アプリ全体の状態遷移。許可された遷移以外は例外にして、不正な順序を早期に検出する。
import { Emitter } from './events.js';

export const STATES = Object.freeze({
  HOME: 'HOME',
  MATCHING: 'MATCHING',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  RESULT: 'RESULT',
  ONLINE: 'ONLINE', // オンライン協力のロビー
  // ホームから開くサブ画面(ゲーム進行とは独立)
  COLLECTION: 'COLLECTION',
  RANKING: 'RANKING',
  FRIENDS: 'FRIENDS',
  STATS: 'STATS',
  SETTINGS: 'SETTINGS',
});

const MENU = [STATES.COLLECTION, STATES.RANKING, STATES.FRIENDS, STATES.STATS, STATES.SETTINGS];

const TRANSITIONS = {
  [STATES.HOME]: [STATES.MATCHING, STATES.ONLINE, ...MENU],
  [STATES.MATCHING]: [STATES.COUNTDOWN, STATES.HOME],
  [STATES.ONLINE]: [STATES.COUNTDOWN, STATES.HOME],
  [STATES.COUNTDOWN]: [STATES.PLAYING, STATES.HOME],
  [STATES.PLAYING]: [STATES.RESULT, STATES.HOME],
  [STATES.RESULT]: [STATES.MATCHING, STATES.ONLINE, STATES.HOME, STATES.COLLECTION],
  ...Object.fromEntries(MENU.map((s) => [s, [STATES.HOME, STATES.MATCHING, ...MENU]])),
};

export class AppState extends Emitter {
  current = STATES.HOME;
  /** 画面間で受け渡すデータ(マッチ情報、結果など) */
  context = {};

  can(next) {
    return TRANSITIONS[this.current]?.includes(next) ?? false;
  }

  go(next, context = {}) {
    if (!this.can(next)) {
      throw new Error(`Invalid transition: ${this.current} -> ${next}`);
    }
    const prev = this.current;
    this.current = next;
    this.context = { ...this.context, ...context };
    this.emit('change', { prev, next, context: this.context });
  }
}
