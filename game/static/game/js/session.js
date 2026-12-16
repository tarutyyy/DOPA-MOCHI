// 1 プレイ(約 60 秒)の進行。描画や音には依存せず、イベントを発行するだけにする。
// 時刻はすべて「ゲーム時計」(start() の瞬間が 0。一時停止中は進まない)で扱う。
//
// 呼びかけと応答:
//   かえす小節 … かえす担当が、餅の上の ○ を順番に、縮む輪が重なるタイミングで長押しのままつなぐ
//   つく小節   … つく担当が、直前のかえす小節と同じリズムでつく(目標時刻は、かえす側が実際に押した時刻 + 1 小節)
import { DIFFICULTY, isPerfectOrBetter, RHYTHM, ROLES } from './config.js';
import { buildChart, measureAt } from './chart.js';
import { CpuPartner } from './cpu.js';
import { Emitter } from './events.js';
import { rollMochi } from './rewards.js';
import { assignControllers } from './rules.js';
import { MochiProgress, ScoreBoard } from './score.js';
import { judge, scaledWindows } from './timing.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** シード付き乱数(mulberry32)。オンラインでは両端末が同じ譜面・同じレア判定になる */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 相方の判定がこれだけ遅れても届かなければ MISS にする(通信の遅れ・切断対策) */
const REMOTE_GRACE_MS = 1500;

export class GameSession extends Emitter {
  /**
   * @param {object} opts
   * @param {'solo'|'local'} opts.mode
   * @param {'pound'|'flip'} opts.humanRole 1 人プレイ時の担当
   * @param {'easy'|'normal'|'hard'} opts.difficulty
   * @param {(id:string)=>boolean} opts.isOwned 図鑑の獲得状況
   * @param {number} [opts.inputOffsetMs] 判定補正
   * @param {()=>number} [opts.clock] 実時間(ms, performance.now 基準)
   * @param {number} [opts.seed] オンライン用。指定すると譜面とレア判定がシードで決まる
   * @param {object} [opts.controllers] 操作者の上書き(テスト・ボット用)
   */
  constructor({ mode, humanRole, difficulty, isOwned, inputOffsetMs = 0, clock = () => performance.now(), rand = Math.random, seed = null, controllers = null }) {
    super();
    this.mode = mode;
    this.humanRole = humanRole;
    this.diff = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
    this.windows = scaledWindows(this.diff.windowScale);
    this.controllers = controllers ?? assignControllers(mode, humanRole);
    this.cpu = new CpuPartner(this.diff.cpu, this.diff.windowScale, rand);
    this.isOwned = isOwned;
    this.offset = inputOffsetMs;
    this.realClock = clock;
    this.rand = rand;

    this.seed = seed;
    this.chart = buildChart(this.diff, seed === null ? rand : seededRandom(seed));
    this.byId = new Map(this.chart.notes.map((n) => [n.id, n]));
    /** 判定状態: id -> {grade, at, human} */
    this.results = new Map();
    /** CPU の操作予定: id -> 時刻(null は「操作しない」) */
    this.cpuPlan = new Map();
    this.board = new ScoreBoard();
    this.progress = new MochiProgress();
    this.mochis = [];
    this.stats = { golden: 0, chains: 0, fevers: 0, oops: 0, critical: 0, perfectStreak: 0, bestPerfectStreak: 0 };
    this.fever = false;

    /** かえすの長押し状態(人間) */
    this.drag = null; // { pos, phrase, last: order, chainOk, insideSince }
    /** CPU のかえす手の位置(描画用) */
    this.cpuHand = null;
    /** オンラインの相方の手の位置 */
    this.remoteHand = null;
    this.partnerConnected = mode === 'online';

    this.phase = 'idle'; // idle | running | paused | finished
    this.startReal = 0;
    this.pausedTotal = 0;
    this.pausedAt = 0;
    this.nextPending = 0; // 未判定の音符を探し始める位置(高速化)
  }

  // ---------- 時計 ----------
  now(real = this.realClock()) {
    if (this.phase === 'idle') return 0;
    const r = this.phase === 'paused' ? this.pausedAt : real;
    return r - this.startReal - this.pausedTotal;
  }

  /** 入力イベントの時刻をゲーム時計に変換(補正込み)。未来の時刻にはしない */
  #inputTime(realTime) {
    const t = Math.min(this.now(realTime ?? this.realClock()), this.now());
    return t - this.offset;
  }

  get remainingMs() {
    return Math.max(0, this.chart.endAt - this.now());
  }

  get notes() {
    return this.chart.notes;
  }

  resultOf(id) {
    return this.results.get(id) ?? null;
  }

  start() {
    if (this.phase !== 'idle') return;
    this.startReal = this.realClock();
    this.phase = 'running';
    this.emit('start', { chart: this.chart });
  }

  pause() {
    if (this.phase !== 'running') return;
    this.pausedAt = this.realClock();
    this.phase = 'paused';
    this.drag = null;
    this.emit('pause');
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.pausedTotal += this.realClock() - this.pausedAt;
    this.phase = 'running';
    this.emit('resume');
  }

  // ---------- 毎フレーム ----------
  update() {
    if (this.phase !== 'running') return;
    const t = this.now();
    if (t >= this.chart.endAt) {
      this.#finish();
      return;
    }
    const late = this.windows.GOOD;
    for (let i = this.nextPending; i < this.chart.notes.length; i += 1) {
      const n = this.chart.notes[i];
      if (n.chartT - 2 * this.chart.measureMs > t) break; // 先の音符は見ない
      if (this.results.has(n.id)) {
        if (i === this.nextPending) this.nextPending += 1;
        continue;
      }
      const ctrl = this.controllers[n.role];
      if (ctrl === 'remote') {
        if (this.#targetFixed(n) && t > n.t + late + REMOTE_GRACE_MS) this.#judge(n, null, false, 'timeout');
        continue;
      }
      if (ctrl === 'cpu') {
        if (!this.#targetFixed(n)) continue;
        if (!this.cpuPlan.has(n.id)) this.cpuPlan.set(n.id, this.cpu.plan(n.t, this.board.combo));
        const at = this.cpuPlan.get(n.id);
        if (at !== null && t >= at) this.#judge(n, at, false);
        else if (t > n.t + late) this.#judge(n, null, false);
      } else {
        // 長押しで ○ の中に先に入って待っている場合: 判定窓が開いた瞬間に GOOD
        if (n.role === ROLES.FLIP && this.drag && this.#isNextInDrag(n) && dist(this.drag.pos, n.pos) <= RHYTHM.hitRadius && t >= n.t - this.windows.GOOD && t < n.t - this.windows.GREAT) {
          this.#judge(n, n.t - this.windows.GOOD, true);
          continue;
        }
        if (t > n.t + late && this.#targetFixed(n)) this.#judge(n, null, true, 'timeout');
      }
    }
    this.#updateCpuHand(t);
  }

  /** つく音符は、対応するかえす音符の判定が済むまで目標時刻が決まらない */
  #targetFixed(n) {
    return n.role === ROLES.FLIP || this.results.has(n.twin);
  }

  // ---------- 入力 ----------
  /**
   * タップ(つく / かえすのキー代替)。
   * @returns {{accepted:boolean, reason?:string}}
   */
  tap(role, realTime) {
    if (this.phase !== 'running') return { accepted: false, reason: 'not-running' };
    if (this.controllers[role] !== 'human') return { accepted: false, reason: 'not-yours' };
    const t = this.#inputTime(realTime);
    const n = this.#nearestPending(role, t);
    if (n) {
      this.#judge(n, t, true);
      return { accepted: true };
    }
    return this.#emptyPress(role, t);
  }

  /** かえす: 押した(長押し開始) */
  flipDown(pos, realTime) {
    if (this.phase !== 'running' || this.controllers.flip !== 'human') return { accepted: false };
    const t = this.#inputTime(realTime);
    const n = this.#nearestPending(ROLES.FLIP, t);
    if (n && dist(pos, n.pos) <= RHYTHM.hitRadius) {
      this.drag = { pos, phrase: n.phrase, last: n.order, chainOk: n.order === 0 };
      this.#judge(n, t, true);
      return { accepted: true };
    }
    if (n) {
      // 判定窓の中だが ○ から外れている: ○ の近くまで寄せれば拾えるよう、押した状態だけ作る
      this.drag = { pos, phrase: n.phrase, last: n.order - 1, chainOk: false };
      return { accepted: false, reason: 'off-circle' };
    }
    this.drag = { pos, phrase: -1, last: -1, chainOk: false };
    return this.#emptyPress(ROLES.FLIP, t);
  }

  /** かえす: 長押ししたまま動かした */
  flipMove(pos, realTime) {
    if (!this.drag || this.phase !== 'running') return;
    this.drag.pos = pos;
    const t = this.#inputTime(realTime);
    const n = this.#nearestPending(ROLES.FLIP, t);
    if (n && dist(pos, n.pos) <= RHYTHM.hitRadius) {
      const continuing = n.phrase === this.drag.phrase && n.order === this.drag.last + 1;
      if (!continuing) this.drag.chainOk = n.order === 0;
      this.drag.phrase = n.phrase;
      this.drag.last = n.order;
      this.#judge(n, t, true);
    }
  }

  /** かえす: 指を離した */
  flipUp() {
    this.drag = null;
  }

  #isNextInDrag(n) {
    return this.drag && n.phrase === this.drag.phrase && n.order === this.drag.last + 1;
  }

  #nearestPending(role, t) {
    let best = null;
    for (let i = this.nextPending; i < this.chart.notes.length; i += 1) {
      const n = this.chart.notes[i];
      if (n.chartT - this.chart.measureMs * 2 > t) break;
      if (n.role !== role || this.results.has(n.id) || !this.#targetFixed(n)) continue;
      const d = Math.abs(t - n.t);
      if (d <= this.windows.GOOD && (!best || d < Math.abs(t - best.t))) best = n;
    }
    return best;
  }

  /** 音符のないところで押した。自分の小節なら休符でのおてつき(コンボが切れる) */
  #emptyPress(role, t) {
    const m = measureAt(this.chart, t);
    if (m && m.kind === role) {
      this.board.combo = 0;
      this.#setFever(false);
      this.stats.oops += 1;
      this.emit('oops', { role, at: t, combo: 0 });
      return { accepted: false, reason: 'rest' };
    }
    this.emit('wait', { role, at: t });
    return { accepted: false, reason: 'not-your-measure' };
  }

  // ---------- オンラインの相方 ----------
  /** 相方の端末で出た判定を反映する。delta は相方の目標時刻とのずれ(ms) */
  applyRemote({ id, grade, delta, chain = 0 }) {
    if (this.phase === 'idle' || this.phase === 'finished') return;
    const n = this.byId.get(id);
    if (!n || this.controllers[n.role] !== 'remote' || this.results.has(n.id)) return;
    const actedAt = delta === null || delta === undefined ? null : n.t + delta;
    this.#judge(n, actedAt, false, 'remote', grade, Number.isFinite(chain) ? Math.max(0, chain) : 0);
  }

  applyRemoteOops() {
    if (this.phase !== 'running') return;
    this.board.combo = 0;
    this.#setFever(false);
    const role = Object.keys(this.controllers).find((r) => this.controllers[r] === 'remote');
    this.emit('oops', { role, at: this.now(), combo: 0, remote: true });
  }

  setRemoteHand(pos, down) {
    this.remoteHand = { pos, down, at: this.now() };
  }

  /** 相方が切断した: その役割を CPU に切り替えて続ける */
  partnerLeft() {
    if (!this.partnerConnected) return;
    this.partnerConnected = false;
    for (const role of Object.keys(this.controllers)) {
      if (this.controllers[role] === 'remote') this.controllers[role] = 'cpu';
    }
    this.remoteHand = null;
    this.emit('partner-left');
  }

  // ---------- 判定 ----------
  #judge(n, actedAt, human, reason = 'input', forcedGrade = null, remoteChain = 0) {
    const delta = actedAt === null ? Infinity : actedAt - n.t;
    let j = actedAt === null ? { grade: 'MISS', early: false, late: true } : judge(delta, this.windows);
    // 相方の端末で決まった判定はそのまま使う(両端末の表示をそろえる)
    if (forcedGrade && forcedGrade !== j.grade) j = { ...j, grade: forcedGrade };
    const { grade } = j;
    this.results.set(n.id, { grade, at: actedAt, human });

    // つく音符の目標を、かえす側の実際のタイミングに合わせる(倣う)
    if (n.role === ROLES.FLIP) {
      const twin = this.byId.get(n.twin);
      if (twin && actedAt !== null && grade !== 'MISS') twin.t = actedAt + this.chart.measureMs;
    }

    // オンラインは 2 人の判定をまとめた「チームの精度」にする(両端末で同じレア判定・同じスコアにするため)
    let gained = this.board.addAction(grade, { human: human || this.mode === 'online' });
    if (gained && this.fever) {
      const extra = Math.round(gained * (RHYTHM.feverMultiplier - 1));
      this.board.score += extra;
      gained += extra;
    }
    let goldenHit = false;
    if (n.golden && (isPerfectOrBetter(grade) || grade === 'GREAT')) {
      this.board.score += RHYTHM.goldenBonus;
      gained += RHYTHM.goldenBonus;
      goldenHit = true;
      if (human) this.stats.golden += 1;
    }
    this.progress.add(grade);
    if (human) {
      if (grade === 'CRITICAL') this.stats.critical += 1;
      // PERFECT 以上の連続(効果音の音程が上がっていく)
      this.stats.perfectStreak = isPerfectOrBetter(grade) ? this.stats.perfectStreak + 1 : 0;
      this.stats.bestPerfectStreak = Math.max(this.stats.bestPerfectStreak, this.stats.perfectStreak);
    }
    this.#setFever(grade !== 'MISS' && this.board.combo >= RHYTHM.feverCombo);

    // 一筆つなぎ: 長押しのまま、フレーズの最初から最後まで MISS なしでつないだ
    let chain = remoteChain;
    if (chain) {
      this.board.score += chain;
      gained += chain;
    }
    if (human && n.role === ROLES.FLIP && this.drag) {
      if (grade === 'MISS') this.drag.chainOk = false;
      if (this.drag.chainOk && n.order === n.count - 1 && n.count >= 2) {
        chain = RHYTHM.chainBonusPerNote * n.count;
        this.board.score += chain;
        gained += chain;
        this.stats.chains += 1;
      }
    }

    this.emit('note', {
      note: n, grade, human, early: j.early, late: j.late, delta, gained, reason, goldenHit, chain, perfectStreak: this.stats.perfectStreak,
      combo: this.board.combo, score: this.board.score, fever: this.fever,
      progress: this.progress.actions / RHYTHM.notesPerMochi,
      at: actedAt ?? n.t,
    });

    if (this.progress.actions >= RHYTHM.notesPerMochi) this.#completeMochi();
  }

  #setFever(on) {
    if (on === this.fever) return;
    this.fever = on;
    if (on) this.stats.fevers += 1;
    this.emit('fever', { on, combo: this.board.combo });
  }

  #updateCpuHand(t) {
    if (this.controllers.flip !== 'cpu') return;
    // 今のかえす小節の音符の間を、予定時刻に合わせて手が移動する
    const m = measureAt(this.chart, t);
    if (!m || m.kind !== 'flip') {
      this.cpuHand = null;
      return;
    }
    const ns = this.chart.notes.filter((n) => n.role === ROLES.FLIP && n.phrase === m.phrase);
    const times = ns.map((n) => this.cpuPlan.get(n.id) ?? n.t);
    let pos = ns[0].pos;
    let down = false;
    for (let i = 0; i < ns.length; i += 1) {
      if (t < times[i]) {
        if (i === 0) {
          pos = ns[0].pos;
        } else {
          const k = (t - times[i - 1]) / Math.max(1, times[i] - times[i - 1]);
          const e = k * k * (3 - 2 * k);
          pos = { x: ns[i - 1].pos.x + (ns[i].pos.x - ns[i - 1].pos.x) * e, y: ns[i - 1].pos.y + (ns[i].pos.y - ns[i - 1].pos.y) * e };
          down = true;
        }
        break;
      }
      pos = ns[i].pos;
      down = t - times[i] < 120 || i < ns.length - 1;
    }
    this.cpuHand = { pos, down };
  }

  #completeMochi() {
    const quality = this.progress.quality;
    // オンラインでは餅ごとにシードから乱数を作り、両端末で同じレアリティになるようにする
    const rand = this.seed === null ? this.rand : seededRandom((this.seed ^ Math.imul(this.mochis.length + 1, 0x9e3779b1)) >>> 0);
    const result = rollMochi(
      { quality, combo: this.board.combo, accuracy: this.board.accuracy },
      (id) => this.isOwned(id) || this.mochis.some((m) => m.type.id === id),
      rand,
    );
    const bonus = this.board.addMochiBonus(result.rarity, quality);
    const mochi = { ...result, quality: Math.round(quality), bonus, index: this.mochis.length };
    this.mochis.push(mochi);
    this.progress.reset();
    this.emit('mochi', { ...mochi, score: this.board.score });
  }

  #finish() {
    this.phase = 'finished';
    this.drag = null;
    const b = this.board;
    this.emit('finish', {
      score: b.score,
      completed: this.mochis.length,
      maxCombo: b.maxCombo,
      accuracy: b.accuracy,
      counts: { ...b.counts },
      mochis: this.mochis,
      stats: { ...this.stats },
    });
  }

  destroy() {
    this.phase = 'finished';
    this.clear();
  }
}

export { ROLES };
