// ミッションとレベル。常に 3 つのミッションがあり、達成するとすぐ次が補充される。
import { LEVEL, MISSIONS, RARITIES } from './config.js';

export function xpToNext(level) {
  return LEVEL.xpBase + LEVEL.xpStep * (level - 1);
}

/** 1 プレイで得る XP(どんなプレイでも 0 にはならない) */
export function xpForPlay(result) {
  return Math.max(20, Math.round(result.score * LEVEL.xpPerScore + result.completed * LEVEL.xpPerMochi));
}

export function newMission(existing, rand = Math.random) {
  const used = new Set(existing.map((m) => m.type));
  const pool = MISSIONS.templates.filter((t) => !used.has(t.type));
  const tpl = pool[Math.floor(rand() * pool.length)] ?? MISSIONS.templates[0];
  const target = tpl.targets[Math.floor(rand() * tpl.targets.length)];
  return { type: tpl.type, target, id: `${tpl.type}-${target}-${Date.now().toString(36)}${Math.floor(rand() * 1e4)}` };
}

export function missionLabel(m) {
  return MISSIONS.templates.find((t) => t.type === m.type)?.label(m.target) ?? m.type;
}

/** このプレイでの達成度(0〜target) */
export function missionValue(m, result) {
  const s = result.stats ?? {};
  switch (m.type) {
    case 'perfect': return (result.counts?.PERFECT ?? 0) + (result.counts?.CRITICAL ?? 0);
    case 'critical': return s.critical ?? 0; // 人間の CRITICAL だけ数える
    case 'combo': return result.maxCombo;
    case 'mochi': return result.completed;
    case 'golden': return s.golden ?? 0;
    case 'chain': return s.chains ?? 0;
    case 'fever': return s.fevers ?? 0;
    case 'rarity': return result.mochis.some((x) => RARITIES.indexOf(x.rarity) >= m.target) ? m.target : 0;
    default: return 0;
  }
}

export function fillMissions(list, rand = Math.random) {
  const out = [...list];
  while (out.length < MISSIONS.active) out.push(newMission(out, rand));
  return out;
}
