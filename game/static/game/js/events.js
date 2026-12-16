// 小さなイベントエミッター。購読解除関数を返すので、画面破棄時に確実に外せる。
export class Emitter {
  #handlers = new Map();

  on(type, fn) {
    if (!this.#handlers.has(type)) this.#handlers.set(type, new Set());
    this.#handlers.get(type).add(fn);
    return () => this.#handlers.get(type)?.delete(fn);
  }

  emit(type, payload) {
    for (const fn of [...(this.#handlers.get(type) ?? [])]) fn(payload);
  }

  clear() {
    this.#handlers.clear();
  }
}
