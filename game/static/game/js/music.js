// 伴奏の先読みスケジューラ。ゲーム時計(ms)で決まる 8 分音符のマスを、
// 少し先(lookahead)まで AudioContext の時刻に変換して予約する。
// 一時停止中は予約しない。予約済みの音(最大 lookahead 分)だけはそのまま鳴る。

const ROOTS = [110, 87.31, 130.81, 98]; // A2 F2 C3 G2
const STABS = [[440, 523.25, 659.25], [349.23, 440, 523.25], [523.25, 659.25, 783.99], [392, 493.88, 587.33]];

export class BackingTrack {
  constructor(sfx, chart, { lookaheadMs = 120 } = {}) {
    this.sfx = sfx;
    this.chart = chart;
    this.lookahead = lookaheadMs;
    this.nextSlot = 0; // 次に予約する 8 分音符のマス(通し番号)
    this.fever = false;
  }

  /** 毎フレーム呼ぶ。now = ゲーム時計(ms) */
  update(now) {
    if (!this.sfx.ready) {
      // 音が使えない間は、時間だけ進めておく(あとで一気に鳴らさないため)
      this.nextSlot = Math.max(this.nextSlot, Math.ceil(now / this.chart.slotMs));
      return;
    }
    const { slotMs, measures } = this.chart;
    const perMeasure = Math.round(this.chart.measureMs / slotMs);
    while (this.nextSlot * slotMs < now + this.lookahead) {
      const i = this.nextSlot;
      this.nextSlot += 1;
      const at = i * slotMs;
      if (at < now - 20) continue; // 遅れたマスは鳴らさない
      const m = measures[Math.floor(i / perMeasure)];
      if (!m) continue;
      const slot = i % perMeasure;
      this.#play(m, slot, (at - now) / 1000);
    }
  }

  #play(m, slot, delay) {
    const s = this.sfx;
    const f = this.fever;
    const root = ROOTS[m.index % 4];
    const beat = slot % 2 === 0;
    if (m.kind === 'count') {
      if (beat) s.countdown(slot === 6);
      return;
    }
    if (m.kind === 'rest') {
      // 休み: 低いキックだけ + 次の小節に向けて盛り上げる
      if (slot === 0) { s.kick(delay, 0.6); s.bass(root, delay, 0.5, 0.15); }
      if (slot === 2) s.riser(delay, (this.chart.slotMs * 6) / 1000);
      return;
    }
    if (slot === 0 || slot === 4 || (f && beat)) s.kick(delay, slot === 0 ? 0.85 : 0.7);
    if (m.kind === 'pound' && (slot === 2 || slot === 6)) s.snare(delay);
    if (m.kind === 'flip' && slot === 6) s.snare(delay, 0.2);
    s.hat(delay, beat ? 0.06 : 0.09, f && !beat);
    if (beat) s.bass(slot === 4 && f ? root * 2 : root, delay, 0.18, f ? 0.24 : 0.18);
    if (f && slot === 0) s.stab(STABS[m.index % 4], delay);
    // かえす小節では譜面の位置に目安の音を鳴らす(呼びかけが聞こえるように)
    if (m.kind === 'flip' && m.pattern.includes(slot)) {
      const golden = this.chart.notes.some((n) => n.role === 'flip' && n.phrase === m.phrase && n.slot === slot && n.golden);
      s.guide(delay, golden);
    }
  }
}
