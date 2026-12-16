// スコア・コンボ・精度・餅の品質の計算。
import { JUDGE, SCORE } from './config.js';

export function comboMultiplier(combo) {
  return Math.min(SCORE.maxMultiplier, 1 + combo / SCORE.comboMultiplierPer);
}

export class ScoreBoard {
  score = 0;
  combo = 0;
  maxCombo = 0;
  counts = { CRITICAL: 0, PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
  humanActions = 0;
  humanAccuracySum = 0;

  /** 1 操作を記録し、加算点を返す */
  addAction(grade, { human }) {
    this.counts[grade] += 1;
    if (human) {
      this.humanActions += 1;
      this.humanAccuracySum += JUDGE.accuracy[grade];
    }
    if (grade === 'MISS') {
      this.combo = 0;
      return 0;
    }
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const gained = Math.round(JUDGE.points[grade] * comboMultiplier(this.combo));
    this.score += gained;
    return gained;
  }

  addMochiBonus(rarity, quality) {
    const gained = Math.round(SCORE.rarityBonus[rarity] * (quality / 100 + 0.5));
    this.score += gained;
    return gained;
  }

  /** 人間プレイヤーの精度(0-1)。操作がまだなければ 0 */
  get accuracy() {
    return this.humanActions ? this.humanAccuracySum / this.humanActions : 0;
  }
}

/** 餅 1 個ぶんの品質(0-100) = その餅に対する操作の平均点 */
export class MochiProgress {
  actions = 0;
  pointsSum = 0;

  add(grade) {
    this.actions += 1;
    this.pointsSum += Math.min(100, JUDGE.points[grade]); // CRITICAL の上乗せはスコアだけ。品質は PERFECT と同じ扱い
  }

  get quality() {
    return this.actions ? this.pointsSum / this.actions : 0;
  }

  reset() {
    this.actions = 0;
    this.pointsSum = 0;
  }
}
