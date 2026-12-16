// 譜面の生成。描画や入力には依存しない純粋なデータを作る。
//
// 小節の並び: [カウントイン] [かえす][つく] [かえす][つく] … 4 組ごとに [休み]
// - かえす小節: パターンのマスに ○ を置く(1〜4 個)。○ は餅の上の位置 pos を持ち、順番に長押しでつなぐ
// - つく小節: 直前のかえす小節と同じマスに「つく」音符を置く(かえす側のリズムをまねる)
// - パターンで空いているマスは休符。その小節の担当が休符で押すと「おてつき」
import { RHYTHM } from './config.js';

/**
 * @typedef {object} Note
 * @property {number} id
 * @property {'flip'|'pound'} role
 * @property {number} t 目標時刻(ゲーム開始からの ms)。つく音符は、かえす側の実演に合わせて後で動く
 * @property {number} chartT 譜面上の本来の時刻
 * @property {number} measure 小節番号
 * @property {number} slot 小節内のマス(0〜7)
 * @property {number} phrase かえす小節ごとのフレーズ番号(つく音符は対応するかえすのフレーズ番号)
 * @property {number} order フレーズ内の順番(0 始まり)
 * @property {number} count フレーズ内の音符の数
 * @property {{x:number, y:number}|null} pos かえす音符の位置(餅の中心を 0、半径を 1 とする)
 * @property {boolean} golden 金の音符
 * @property {number|null} twin 対応する音符の id(かえす ↔ つく)
 */

/** 前の ○ から適度に離れた、餅の中の位置を順に作る(一筆でなぞりやすい並び) */
function placeCircles(n, rand) {
  if (n === 1) return [{ x: (rand() - 0.5) * 0.5, y: (rand() - 0.5) * 0.4 }];
  const pts = [];
  let angle = rand() * Math.PI * 2;
  let p = { x: Math.cos(angle) * 0.55, y: Math.sin(angle) * 0.45 };
  pts.push(p);
  // 中心をまわるように少しずつ進める(交差しにくい)
  const dir = rand() < 0.5 ? 1 : -1;
  for (let i = 1; i < n; i += 1) {
    angle += dir * (Math.PI * (0.45 + rand() * 0.35));
    const r = 0.45 + rand() * 0.2;
    p = { x: Math.cos(angle) * r, y: Math.sin(angle) * r * 0.85 };
    pts.push(p);
  }
  return pts.map((q) => ({ x: +q.x.toFixed(3), y: +q.y.toFixed(3) }));
}

/**
 * @param {{bpm:number, patterns:number[][]}} diff
 * @param {()=>number} rand
 */
export function buildChart(diff, rand = Math.random) {
  const beatMs = 60_000 / diff.bpm;
  const slotMs = beatMs / (RHYTHM.slotsPerMeasure / RHYTHM.beatsPerMeasure);
  const measureMs = beatMs * RHYTHM.beatsPerMeasure;
  const totalMeasures = Math.max(RHYTHM.countInMeasures + 2, Math.floor(RHYTHM.targetDurationMs / measureMs));

  const measures = [];
  const notes = [];
  let id = 0;
  let phrase = 0;
  let pairs = 0;
  let lastPattern = null;

  for (let m = 0; m < RHYTHM.countInMeasures; m += 1) measures.push({ index: m, kind: 'count', start: m * measureMs });

  while (measures.length < totalMeasures) {
    const index = measures.length;
    const restTime = pairs > 0 && pairs % RHYTHM.restEveryPairs === 0 && measures.at(-1).kind !== 'rest';
    if (restTime) {
      measures.push({ index, kind: 'rest', start: index * measureMs });
      continue;
    }
    if (measures.length + 2 > totalMeasures) {
      // 最後に半端な 1 小節が残ったら休み(締め)にする
      measures.push({ index, kind: 'rest', start: index * measureMs });
      continue;
    }
    // 同じパターンが続かないようにする
    let pattern;
    do pattern = diff.patterns[Math.floor(rand() * diff.patterns.length)];
    while (diff.patterns.length > 1 && pattern === lastPattern);
    lastPattern = pattern;

    const pos = placeCircles(pattern.length, rand);
    const flipStart = index * measureMs;
    const poundStart = (index + 1) * measureMs;
    measures.push({ index, kind: 'flip', start: flipStart, pattern, phrase });
    measures.push({ index: index + 1, kind: 'pound', start: poundStart, pattern, phrase });

    pattern.forEach((slot, order) => {
      const golden = rand() < RHYTHM.goldenRate;
      const flip = { id: id++, role: 'flip', t: flipStart + slot * slotMs, chartT: flipStart + slot * slotMs, measure: index, slot, phrase, order, count: pattern.length, pos: pos[order], golden, twin: null };
      const pound = { id: id++, role: 'pound', t: poundStart + slot * slotMs, chartT: poundStart + slot * slotMs, measure: index + 1, slot, phrase, order, count: pattern.length, pos: null, golden, twin: flip.id };
      flip.twin = pound.id;
      notes.push(flip, pound);
    });
    phrase += 1;
    pairs += 1;
  }

  return {
    bpm: diff.bpm,
    beatMs,
    slotMs,
    measureMs,
    measures,
    notes,
    playStart: RHYTHM.countInMeasures * measureMs, // カウントインが終わる時刻
    endAt: measures.length * measureMs + RHYTHM.tailMs,
  };
}

/** 時刻 t(ms)を含む小節。範囲外なら null */
export function measureAt(chart, t) {
  const i = Math.floor(t / chart.measureMs);
  return chart.measures[i] ?? null;
}
