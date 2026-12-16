// オンライン協力の通信層(WebSocket)。サーバーは部屋の管理と中継だけを行う。
// 模擬通信(api.js)と同じく、画面やゲームロジックからはこのクラスを通してだけ通信する。
import { Emitter } from './events.js';

const HAND_INTERVAL_MS = 50; // 長押しの位置は 20 回/秒まで

export class OnlineClient extends Emitter {
  #ws = null;
  #lastHand = 0;
  #pendingHand = null;
  #handTimer = 0;

  constructor(url = OnlineClient.defaultUrl()) {
    super();
    this.url = url;
    this.state = 'idle'; // idle | connecting | open | closed
  }

  static defaultUrl() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws/play/`;
  }

  /** 接続する。すでに開いていれば何もしない */
  connect() {
    if (this.#ws && (this.state === 'open' || this.state === 'connecting')) return this.ready;
    this.state = 'connecting';
    const ws = new WebSocket(this.url);
    this.#ws = ws;
    this.ready = new Promise((resolve, reject) => {
      ws.addEventListener('open', () => {
        this.state = 'open';
        this.emit('open');
        resolve();
      }, { once: true });
      ws.addEventListener('error', () => reject(new Error('connect-failed')), { once: true });
    });
    ws.addEventListener('message', (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg && typeof msg.t === 'string') this.emit(msg.t, msg);
    });
    ws.addEventListener('close', () => {
      this.state = 'closed';
      this.emit('close');
    });
    return this.ready;
  }

  #send(data) {
    if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify(data));
  }

  // ---------- ロビー ----------
  create(profile) { this.#send({ t: 'create', ...profile }); }

  join(code, profile) { this.#send({ t: 'join', code, ...profile }); }

  quick(profile) { this.#send({ t: 'quick', ...profile }); }

  leave() { this.#send({ t: 'leave' }); }

  // ---------- プレイ中 ----------
  /** 自分の判定を送る。chain は一筆ボーナス(相方の画面のスコアにも足すため) */
  sendNote(id, grade, delta, chain = 0) {
    this.#send({ t: 'note', id, grade, delta: Number.isFinite(delta) ? Math.round(delta * 10) / 10 : null, chain });
  }

  sendOops() { this.#send({ t: 'oops' }); }

  /** かえすの手の位置。送りすぎないよう間引き、最後の位置は必ず送る */
  sendHand(pos, down) {
    this.#pendingHand = { t: 'hand', x: pos.x, y: pos.y, down };
    const now = performance.now();
    if (now - this.#lastHand >= HAND_INTERVAL_MS) {
      this.#flushHand();
    } else if (!this.#handTimer) {
      this.#handTimer = setTimeout(() => this.#flushHand(), HAND_INTERVAL_MS - (now - this.#lastHand));
    }
  }

  #flushHand() {
    clearTimeout(this.#handTimer);
    this.#handTimer = 0;
    if (!this.#pendingHand) return;
    this.#lastHand = performance.now();
    this.#send(this.#pendingHand);
    this.#pendingHand = null;
  }

  done() { this.#send({ t: 'done' }); }

  close() {
    clearTimeout(this.#handTimer);
    this.clear();
    if (this.#ws && this.#ws.readyState <= WebSocket.OPEN) this.#ws.close();
    this.#ws = null;
    this.state = 'closed';
  }
}
