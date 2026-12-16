// 画面遷移。状態(state.js)の変化を受けて、対応する画面を差し替える。
// 各画面は mount(root, app) で { destroy(), onState?() } を返し、離れるときに destroy でタイマー・リスナーを解放する。
import { STATES } from './state.js';

export class Router {
  #current = null; // { key, view }

  constructor(root, app, screens) {
    this.root = root;
    this.app = app;
    this.screens = screens; // { key: { states: [...], mount } }
    app.state.on('change', (e) => this.#render(e));
  }

  start() {
    this.#render({ prev: null, next: this.app.state.current, context: this.app.state.context });
  }

  #keyFor(state) {
    return Object.entries(this.screens).find(([, sc]) => sc.states.includes(state))?.[0];
  }

  #render({ next }) {
    const key = this.#keyFor(next);
    if (this.#current?.key === key) {
      // 同じ画面のまま状態だけ進む(COUNTDOWN → PLAYING など)
      this.#current.view.onState?.(next);
      return;
    }
    this.#current?.view.destroy();
    this.root.replaceChildren();
    const view = this.screens[key].mount(this.root, this.app);
    this.#current = { key, view };
    this.root.dataset.screen = key;
    // 画面の先頭へフォーカスを移し、キーボード・読み上げで迷わないようにする
    const focusTarget = this.root.querySelector('[data-autofocus]') ?? this.root.querySelector('h1, h2');
    focusTarget?.focus?.({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

export { STATES };
