// 役割とターンの管理。「つく → かえす → つく …」の順序以外では操作が成立しない。
import { ROLES } from './config.js';

const ORDER = [ROLES.POUND, ROLES.FLIP];

export class TurnManager {
  #index = 0;

  get current() {
    return ORDER[this.#index];
  }

  get next() {
    return ORDER[(this.#index + 1) % ORDER.length];
  }

  isTurnOf(role) {
    return this.current === role;
  }

  advance() {
    this.#index = (this.#index + 1) % ORDER.length;
    return this.current;
  }

  reset() {
    this.#index = 0;
  }
}

/** 誰がどの役割を操作するか。controller は 'human' | 'cpu' | 'remote' */
export function assignControllers(mode, humanRole) {
  if (mode === 'local') return { [ROLES.POUND]: 'human', [ROLES.FLIP]: 'human' };
  const other = humanRole === ROLES.POUND ? ROLES.FLIP : ROLES.POUND;
  // online: 相方は別の端末の人間(判定はネットワーク越しに届く)
  return { [humanRole]: 'human', [other]: mode === 'online' ? 'remote' : 'cpu' };
}

export function otherRole(role) {
  return role === ROLES.POUND ? ROLES.FLIP : ROLES.POUND;
}
