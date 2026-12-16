// 報酬生成: 完成した餅の出来ばえからレアリティと種類を決める。
import { MOCHI_TYPES, RARITIES, RARITY_RULE } from './config.js';

export function craftScore({ quality, combo, accuracy }) {
  const w = RARITY_RULE.weights;
  const comboScore = (Math.min(combo, RARITY_RULE.comboCap) / RARITY_RULE.comboCap) * 100;
  return w.quality * quality + w.combo * comboScore + w.accuracy * accuracy * 100;
}

export function rarityFor(score) {
  let result = RARITIES[0];
  for (const r of RARITIES) if (score >= RARITY_RULE.thresholds[r]) result = r;
  return result;
}

/**
 * @param {{quality:number, combo:number, accuracy:number}} perf
 * @param {(id:string)=>boolean} isOwned
 */
export function rollMochi(perf, isOwned, rand = Math.random) {
  const score = craftScore(perf);
  let tier = RARITIES.indexOf(rarityFor(score));
  let lucky = false;
  if (tier < RARITIES.length - 1 && rand() < RARITY_RULE.luckyUpgradeRate) {
    tier += 1;
    lucky = true;
  }
  const rarity = RARITIES[tier];
  const pool = MOCHI_TYPES.filter((m) => m.rarity === rarity);
  const unowned = pool.filter((m) => !isOwned(m.id));
  const source = unowned.length && rand() < RARITY_RULE.preferUnownedRate ? unowned : pool;
  const type = source[Math.floor(rand() * source.length)];
  return { type, rarity, craftScore: Math.round(score), lucky };
}

export function mochiById(id) {
  return MOCHI_TYPES.find((m) => m.id === id);
}
