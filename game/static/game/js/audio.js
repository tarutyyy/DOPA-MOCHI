// 効果音。Web Audio API で毎回合成する(音源ファイルなし)。
// AudioContext はブラウザの自動再生制限のため、最初のユーザー操作で作る。

export class Sfx {
  #ctx = null;
  #master = null;
  #noise = null;
  volume = 0.7;
  muted = false;

  unlock() {
    if (!this.#ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.#ctx = new Ctx({ latencyHint: 'interactive' });
      this.#master = this.#ctx.createGain();
      this.#master.connect(this.#ctx.destination);
      this.#applyVolume();
    }
    if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
  }

  setVolume(v) {
    this.volume = v;
    this.#applyVolume();
  }

  setMuted(m) {
    this.muted = m;
    this.#applyVolume();
  }

  #applyVolume() {
    if (this.#master) this.#master.gain.value = this.muted ? 0 : this.volume * 0.8;
  }

  get #ready() {
    return this.#ctx && !this.muted && this.volume > 0;
  }

  #noiseBuffer() {
    if (!this.#noise) {
      const len = this.#ctx.sampleRate * 0.5;
      this.#noise = this.#ctx.createBuffer(1, len, this.#ctx.sampleRate);
      const d = this.#noise.getChannelData(0);
      for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
    }
    return this.#noise;
  }

  #tone({ type = 'sine', freq, to, dur = 0.15, gain = 0.4, delay = 0, attack = 0.005 }) {
    const c = this.#ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.#master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  #burst({ dur = 0.08, gain = 0.3, filter = 'lowpass', freq = 1200, q = 1, delay = 0 }) {
    const c = this.#ctx;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.#noiseBuffer();
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.#master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** 杵が餅に当たる「ぺったん」 */
  pound(grade) {
    if (!this.#ready) return;
    const strong = grade === 'PERFECT' ? 1 : grade === 'GREAT' ? 0.85 : 0.65;
    this.#tone({ type: 'sine', freq: 150, to: 55, dur: 0.18, gain: 0.7 * strong });
    this.#burst({ dur: 0.07, gain: 0.35 * strong, freq: 900 });
  }

  /** 餅を返す「ぺちっ」 */
  flip(grade) {
    if (!this.#ready) return;
    const strong = grade === 'PERFECT' ? 1 : 0.75;
    this.#burst({ dur: 0.05, gain: 0.3 * strong, filter: 'bandpass', freq: 2200, q: 2 });
    this.#tone({ type: 'triangle', freq: 420, to: 300, dur: 0.07, gain: 0.18 * strong });
  }

  /** 判定の上乗せ音。PERFECT は高い鈴、GREAT は短いチャイム */
  grade(grade, combo = 0) {
    if (!this.#ready) return;
    const lift = Math.min(combo, 60) * 4; // コンボが続くと少しずつ音程が上がる
    if (grade === 'PERFECT') {
      this.#tone({ type: 'triangle', freq: 1320 + lift, dur: 0.18, gain: 0.16, delay: 0.01 });
      this.#tone({ type: 'sine', freq: 1980 + lift, dur: 0.12, gain: 0.08, delay: 0.03 });
    } else if (grade === 'GREAT') {
      this.#tone({ type: 'triangle', freq: 990 + lift, dur: 0.12, gain: 0.1, delay: 0.01 });
    } else if (grade === 'MISS') {
      this.#tone({ type: 'square', freq: 140, to: 90, dur: 0.22, gain: 0.12 });
    }
  }

  wait() {
    if (!this.#ready) return;
    this.#tone({ type: 'sine', freq: 300, dur: 0.05, gain: 0.08 });
  }

  comboMilestone(tier) {
    if (!this.#ready) return;
    [0, 4, 7, 12].forEach((s, i) => this.#tone({ type: 'triangle', freq: 523 * 2 ** ((s + tier * 2) / 12), dur: 0.16, gain: 0.12, delay: i * 0.06 }));
  }

  /** 餅の完成。レアリティが高いほど長く豪華に */
  complete(rarityIndex) {
    if (!this.#ready) return;
    const scale = [0, 4, 7, 12, 16, 19, 24];
    const n = 3 + rarityIndex;
    for (let i = 0; i < n; i += 1) {
      this.#tone({ type: rarityIndex >= 3 ? 'sawtooth' : 'triangle', freq: 523 * 2 ** (scale[i] / 12), dur: 0.22, gain: rarityIndex >= 3 ? 0.07 : 0.14, delay: i * 0.07 });
    }
    if (rarityIndex >= 3) this.#burst({ dur: 0.6, gain: 0.08, filter: 'highpass', freq: 5000, delay: 0.05 });
  }

  newEntry() {
    if (!this.#ready) return;
    [0, 7, 12, 19].forEach((s, i) => this.#tone({ type: 'sine', freq: 784 * 2 ** (s / 12), dur: 0.3, gain: 0.12, delay: 0.25 + i * 0.09 }));
  }

  countdown(final = false) {
    if (!this.#ready) return;
    this.#tone({ type: 'square', freq: final ? 1046 : 523, dur: final ? 0.35 : 0.12, gain: 0.12 });
  }

  click() {
    if (!this.#ready) return;
    this.#tone({ type: 'triangle', freq: 660, to: 880, dur: 0.06, gain: 0.1 });
  }

  matchFound() {
    if (!this.#ready) return;
    [0, 5, 9].forEach((s, i) => this.#tone({ type: 'triangle', freq: 659 * 2 ** (s / 12), dur: 0.16, gain: 0.12, delay: i * 0.08 }));
  }

  finish() {
    if (!this.#ready) return;
    this.#tone({ type: 'square', freq: 880, to: 440, dur: 0.5, gain: 0.1 });
  }

  fanfare() {
    if (!this.#ready) return;
    const seq = [0, 4, 7, 12, 7, 12, 16];
    seq.forEach((s, i) => this.#tone({ type: 'triangle', freq: 523 * 2 ** (s / 12), dur: 0.2, gain: 0.14, delay: i * 0.1 }));
  }

  // ---------- 伴奏(先読みスケジュール) ----------
  get ready() {
    return this.#ready;
  }

  kick(delay = 0, gain = 0.8) {
    if (!this.#ready) return;
    this.#tone({ type: 'sine', freq: 140, to: 42, dur: 0.22, gain, delay });
    this.#burst({ dur: 0.02, gain: gain * 0.25, freq: 3000, delay });
  }

  snare(delay = 0, gain = 0.35) {
    if (!this.#ready) return;
    this.#burst({ dur: 0.14, gain, filter: 'bandpass', freq: 1800, q: 0.8, delay });
    this.#tone({ type: 'triangle', freq: 220, to: 160, dur: 0.08, gain: gain * 0.5, delay });
  }

  hat(delay = 0, gain = 0.08, open = false) {
    if (!this.#ready) return;
    this.#burst({ dur: open ? 0.16 : 0.035, gain, filter: 'highpass', freq: 7000, delay });
  }

  bass(freq, delay = 0, dur = 0.22, gain = 0.22) {
    if (!this.#ready) return;
    this.#tone({ type: 'sawtooth', freq, dur, gain, delay, attack: 0.01 });
    this.#tone({ type: 'sine', freq: freq / 2, dur, gain: gain * 0.8, delay, attack: 0.01 });
  }

  stab(freqs, delay = 0, gain = 0.05) {
    if (!this.#ready) return;
    for (const f of freqs) this.#tone({ type: 'square', freq: f, dur: 0.12, gain, delay, attack: 0.004 });
  }

  /** かえす小節の譜面の位置に鳴らす、小さな目安の音(木魚風) */
  guide(delay = 0, golden = false) {
    if (!this.#ready) return;
    this.#tone({ type: 'sine', freq: golden ? 1760 : 1175, to: golden ? 1320 : 880, dur: 0.06, gain: 0.07, delay });
  }

  riser(delay = 0, dur = 1.2) {
    if (!this.#ready) return;
    const c = this.#ctx;
    const t0 = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.#noiseBuffer();
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(400, t0);
    f.frequency.exponentialRampToValueAtTime(6000, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.12, t0 + dur * 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.#master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /** 休符でのおてつき */
  oops() {
    if (!this.#ready) return;
    this.#tone({ type: 'square', freq: 320, to: 120, dur: 0.18, gain: 0.1 });
    this.#tone({ type: 'square', freq: 330, to: 125, dur: 0.18, gain: 0.06, delay: 0.02 });
  }

  golden() {
    if (!this.#ready) return;
    [0, 7, 12, 16, 19, 24].forEach((s, i) => this.#tone({ type: 'triangle', freq: 1046 * 2 ** (s / 12), dur: 0.12, gain: 0.09, delay: i * 0.035 }));
    this.#burst({ dur: 0.3, gain: 0.05, filter: 'highpass', freq: 8000 });
  }

  chain(count) {
    if (!this.#ready) return;
    for (let i = 0; i < count + 1; i += 1) this.#tone({ type: 'sine', freq: 880 * 2 ** ((i * 3) / 12), dur: 0.1, gain: 0.09, delay: 0.02 + i * 0.04 });
  }

  feverOn() {
    if (!this.#ready) return;
    this.#tone({ type: 'sawtooth', freq: 220, to: 1760, dur: 0.5, gain: 0.08 });
    this.#burst({ dur: 0.5, gain: 0.08, filter: 'highpass', freq: 3000 });
  }

  levelUp() {
    if (!this.#ready) return;
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.#tone({ type: 'square', freq: 523 * 2 ** (s / 12), dur: 0.14, gain: 0.07, delay: i * 0.07 }));
  }

  tick() {
    if (!this.#ready) return;
    this.#tone({ type: 'sine', freq: 1500, dur: 0.03, gain: 0.05 });
  }
}
