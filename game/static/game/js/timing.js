// タイミング判定。目標時刻との差(ms)から判定を返す純粋関数群。
import { JUDGE } from './config.js';

export function scaledWindows(windowScale = 1) {
  const w = JUDGE.windows;
  return { CRITICAL: w.CRITICAL * windowScale, PERFECT: w.PERFECT * windowScale, GREAT: w.GREAT * windowScale, GOOD: w.GOOD * windowScale };
}

/**
 * @param {number} deltaMs 操作時刻 - 目標時刻(負なら早い)
 * @returns {{grade: 'CRITICAL'|'PERFECT'|'GREAT'|'GOOD'|'MISS', early: boolean, late: boolean}}
 */
export function judge(deltaMs, windows) {
  const abs = Math.abs(deltaMs);
  let grade = 'MISS';
  if (abs <= windows.CRITICAL) grade = 'CRITICAL';
  else if (abs <= windows.PERFECT) grade = 'PERFECT';
  else if (abs <= windows.GREAT) grade = 'GREAT';
  else if (abs <= windows.GOOD) grade = 'GOOD';
  return { grade, early: deltaMs < -windows.PERFECT, late: deltaMs > windows.PERFECT };
}

/** 目標時刻をこれ以上過ぎたら「操作なし = MISS」とみなす */
export function lateLimit(windows) {
  return windows.GOOD;
}
