// CPU の相方。目標時刻のまわりに正規分布で揺らいだ時刻に操作する。
// 直前のプレイヤー操作がずれると目標時刻もずれるので、「相手に合わせる」テンポになる。
import { scaledWindows } from './timing.js';

function gaussian(rand) {
  // Box-Muller
  const u = 1 - rand();
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class CpuPartner {
  constructor({ sdMs, missRate, goodRate }, windowScale, rand = Math.random) {
    this.sdMs = sdMs;
    this.missRate = missRate;
    this.goodRate = goodRate;
    this.windows = scaledWindows(windowScale);
    this.rand = rand;
    this.mood = 0; // -1(慎重)〜 +1(前のめり)。コンボで少しずつ前のめりになる
  }

  /** 次の操作時刻を決める。null なら「操作しない(MISS)」 */
  plan(targetAt, combo) {
    this.mood = Math.max(-1, Math.min(1, this.mood * 0.9 + (combo > 20 ? 0.15 : -0.05)));
    const r = this.rand();
    if (r < this.missRate) return null;
    if (r < this.missRate + this.goodRate) {
      // たまに少し大きくずれる(GOOD〜GREAT あたり)
      const sign = this.rand() < 0.5 ? -1 : 1;
      return targetAt + sign * (this.windows.GREAT + this.rand() * (this.windows.GOOD - this.windows.GREAT) * 0.8);
    }
    const bias = -this.mood * 8; // 前のめりだと少し早め
    const offset = gaussian(this.rand) * this.sdMs + bias;
    return targetAt + Math.max(-this.windows.GREAT, Math.min(this.windows.GREAT, offset));
  }
}
