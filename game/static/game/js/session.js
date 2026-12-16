// 1 プレイ(60 秒)の進行。描画や音には依存せず、イベントを発行するだけにする。
// 時刻はすべて「ゲーム時計」(一時停止中は進まない)で扱う。
import { DIFFICULTY, GAME, ROLES } from './config.js';
import { CpuPartner } from './cpu.js';
import { Emitter } from './events.js';
import { rollMochi } from './rewards.js';
import { assignControllers, TurnManager } from './rules.js';
import { MochiProgress, ScoreBoard } from './score.js';
import { judge, lateLimit, scaledWindows } from './timing.js';

export class GameSession extends Emitter {
  /**
   * @param {object} opts
   * @param {'solo'|'local'} opts.mode
   * @param {'pound'|'flip'} opts.humanRole 1 人プレイ時の担当
   * @param {'easy'|'normal'|'hard'} opts.difficulty
   * @param {(id:string)=>boolean} opts.isOwned 図鑑の獲得状況(未獲得を出やすくするため)
   * @param {()=>number} [opts.clock] 実時間(ms)
   */
  constructor({ mode, humanRole, difficulty, isOwned, clock = () => performance.now(), rand = Math.random }) {
    super();
    this.mode = mode;
    this.humanRole = humanRole;
    this.diff = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
    this.windows = scaledWindows(this.diff.windowScale);
    this.controllers = assignControllers(mode, humanRole);
    this.cpu = new CpuPartner(this.diff.cpu, this.diff.windowScale, rand);
    this.isOwned = isOwned;
    this.realClock = clock;
    this.rand = rand;

    this.turns = new TurnManager();
    this.board = new ScoreBoard();
    this.progress = new MochiProgress();
    this.mochis = []; // 完成した餅 [{type, rarity, quality, ...}]
    this.phase = 'idle'; // idle | running | paused | finished
    this.pausedTotal = 0;
    this.pausedAt = 0;
  }

  /** ゲーム時計(ms)。一時停止中は止まる */
  now(real = this.realClock()) {
    if (this.phase === 'paused') return this.pausedAt - this.pausedTotal;
    return real - this.pausedTotal;
  }

  get interval() {
    const ramp = Math.min(this.board.combo, GAME.tempoRampCombo) / GAME.tempoRampCombo;
    return Math.max(this.diff.minIntervalMs, this.diff.intervalMs * (1 - ramp * GAME.tempoRampRate));
  }

  get remainingMs() {
    if (this.phase === 'idle') return GAME.durationMs;
    return Math.max(0, this.endAt - this.now());
  }

  start() {
    if (this.phase !== 'idle') return;
    const t = this.now();
    this.phase = 'running';
    this.startAt = t;
    this.endAt = t + GAME.durationMs;
    this.turns.reset();
    this.targetAt = t + GAME.leadInMs;
    this.turnStartedAt = t;
    this.#planCpu();
    this.emit('turn', this.#turnInfo());
  }

  pause() {
    if (this.phase !== 'running') return;
    this.pausedAt = this.realClock();
    this.phase = 'paused';
    this.emit('pause');
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.pausedTotal += this.realClock() - this.pausedAt;
    this.phase = 'running';
    this.emit('resume');
  }

  /** 毎フレーム呼ぶ。タイムアウトと CPU の操作を処理する */
  update() {
    if (this.phase !== 'running') return;
    const t = this.now();
    if (t >= this.endAt) {
      this.#finish();
      return;
    }
    const role = this.turns.current;
    if (this.controllers[role] === 'cpu' && this.cpuAt !== null && t >= this.cpuAt) {
      this.#resolve(role, this.cpuAt, false);
      return;
    }
    if (t > this.targetAt + lateLimit(this.windows)) {
      // 誰も操作しなかった: その役割の MISS として扱い、リズムは目標時刻から続ける
      this.#resolve(role, null, this.controllers[role] === 'human', 'timeout');
    }
  }

  /**
   * 人間の入力。
   * @param {'pound'|'flip'} role 押されたキーが表す役割
   * @param {number} [realTime] 入力イベントの時刻(performance.now 基準)
   */
  input(role, realTime = this.realClock()) {
    if (this.phase !== 'running') return { accepted: false, reason: 'not-running' };
    if (this.controllers[role] !== 'human') return { accepted: false, reason: 'not-yours' };
    if (!this.turns.isTurnOf(role)) {
      this.emit('wait', { role });
      return { accepted: false, reason: 'not-your-turn' };
    }
    const t = Math.min(this.now(realTime), this.now());
    this.#resolve(role, t, true);
    return { accepted: true };
  }

  #turnInfo() {
    const role = this.turns.current;
    return {
      role,
      controller: this.controllers[role],
      targetAt: this.targetAt,
      startedAt: this.turnStartedAt,
      interval: this.targetAt - this.turnStartedAt,
    };
  }

  #planCpu() {
    const role = this.turns.current;
    this.cpuAt = this.controllers[role] === 'cpu' ? this.cpu.plan(this.targetAt, this.board.combo) : null;
  }

  #resolve(role, actedAt, human, reason = 'input') {
    const delta = actedAt === null ? Infinity : actedAt - this.targetAt;
    const { grade, early, late } = actedAt === null ? { grade: 'MISS', early: false, late: true } : judge(delta, this.windows);
    const gained = this.board.addAction(grade, { human });
    this.progress.add(grade);

    this.emit('action', {
      role, grade, human, early, late, delta, gained, reason,
      combo: this.board.combo, score: this.board.score,
      progress: this.progress.actions / GAME.actionsPerMochi,
      at: actedAt ?? this.targetAt,
    });

    if (this.progress.actions >= GAME.actionsPerMochi) this.#completeMochi();

    // 次のターン: 成功なら実際の操作時刻を基準にする(相手に合わせる)。MISS なら元のリズムを保つ
    const base = grade === 'MISS' ? Math.max(this.targetAt, Math.min(actedAt ?? this.targetAt, this.now())) : actedAt;
    this.turns.advance();
    this.turnStartedAt = base;
    this.targetAt = base + this.interval;
    this.#planCpu();
    this.emit('turn', this.#turnInfo());
  }

  #completeMochi() {
    const quality = this.progress.quality;
    const result = rollMochi(
      { quality, combo: this.board.combo, accuracy: this.board.accuracy },
      (id) => this.isOwned(id) || this.mochis.some((m) => m.type.id === id),
      this.rand,
    );
    const bonus = this.board.addMochiBonus(result.rarity, quality);
    const mochi = { ...result, quality: Math.round(quality), bonus, index: this.mochis.length };
    this.mochis.push(mochi);
    this.progress.reset();
    this.emit('mochi', { ...mochi, score: this.board.score });
  }

  #finish() {
    this.phase = 'finished';
    const b = this.board;
    this.emit('finish', {
      score: b.score,
      completed: this.mochis.length,
      maxCombo: b.maxCombo,
      accuracy: b.accuracy,
      counts: { ...b.counts },
      mochis: this.mochis,
    });
  }

  destroy() {
    this.phase = 'finished';
    this.clear();
  }
}

export { ROLES };
