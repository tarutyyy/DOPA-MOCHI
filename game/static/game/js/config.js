// ゲーム定数はすべてここに集約する。調整はこのファイルだけで行えるようにする。

export const ROLES = Object.freeze({ POUND: 'pound', FLIP: 'flip' });
export const ROLE_LABEL = Object.freeze({ pound: 'つく', flip: 'かえす' });

// リズム: 1 小節 = 4 拍 = 8 分音符 8 マス。「かえす小節」と「つく小節」が交互に来る(呼びかけと応答)。
// かえす側が譜面のリズムで ○ をつなぎ、次の小節でつく側がそのタイミングをまねてつく。
export const RHYTHM = Object.freeze({
  beatsPerMeasure: 4,
  slotsPerMeasure: 8,
  countInMeasures: 1, // 最初の 1 小節はカウントイン(3, 2, 1, ぺったん)
  targetDurationMs: 60_000, // この長さに収まるだけ小節を並べる
  restEveryPairs: 4, // かえす+つく を 4 組やるごとに、全員休みの小節を 1 つ入れる
  notesPerMochi: 8, // 判定 8 回で餅が 1 個完成
  goldenRate: 0.09, // 金の音符の出現率
  feverCombo: 16, // このコンボで FEVER
  feverMultiplier: 1.5,
  goldenBonus: 500,
  chainBonusPerNote: 60, // ○ を 1 回の長押しで全部つないだときのボーナス(1 個あたり)
  hitRadius: 0.36, // ○ の当たり判定(餅の半径に対する比)
  tailMs: 600, // 最後の小節のあと、終了までの余韻
});

// 判定窓(ms, 目標時刻との差の絶対値)。難易度ごとに windowScale を掛ける。
export const JUDGE = Object.freeze({
  // CRITICAL は PERFECT のさらに中心。狙って出すとご褒美が大きい
  windows: { CRITICAL: 16, PERFECT: 45, GREAT: 90, GOOD: 150 },
  points: { CRITICAL: 130, PERFECT: 100, GREAT: 70, GOOD: 40, MISS: 0 }, // 1 操作の基礎点 & 品質点(品質は 100 で頭打ち)
  accuracy: { CRITICAL: 1, PERFECT: 1, GREAT: 0.75, GOOD: 0.45, MISS: 0 },
});
export const GRADES = Object.freeze(['CRITICAL', 'PERFECT', 'GREAT', 'GOOD', 'MISS']);
export const GRADE_LABEL = Object.freeze({ CRITICAL: 'CRITICAL!!!', PERFECT: 'PERFECT!!', GREAT: 'GREAT', GOOD: 'GOOD', MISS: 'MISS' });
/** PERFECT 以上(CRITICAL を含む) */
export const isPerfectOrBetter = (g) => g === 'CRITICAL' || g === 'PERFECT';

// patterns: 1 小節の中で音符を置く 8 分音符のマス(0〜7)。空いているマスは休符。○ の数 = 音符の数(1〜4)
export const DIFFICULTY = Object.freeze({
  easy: {
    label: 'かんたん', bpm: 96, windowScale: 1.3,
    patterns: [[0], [0, 4], [0, 4], [0, 2, 4], [0, 4, 6], [2, 6], [0, 2, 4, 6], [4]],
    cpu: { sdMs: 20, missRate: 0.004, goodRate: 0.03 },
  },
  normal: {
    label: 'ふつう', bpm: 116, windowScale: 1.0,
    patterns: [[0, 4], [0, 2, 4], [0, 3, 6], [0, 2, 4, 6], [0, 2, 3, 6], [2, 4, 6], [0, 3, 4], [0, 6], [0, 1, 4], [1, 4, 6]],
    cpu: { sdMs: 26, missRate: 0.008, goodRate: 0.05 },
  },
  hard: {
    label: 'むずかしい', bpm: 136, windowScale: 0.85,
    patterns: [[0, 2, 3, 6], [0, 3, 5, 6], [1, 2, 5, 6], [0, 1, 4, 5], [0, 3, 4, 7], [2, 3, 6, 7], [0, 2, 5], [1, 3, 6], [0, 1, 2, 4]],
    cpu: { sdMs: 24, missRate: 0.01, goodRate: 0.06 },
  },
});

export const SCORE = Object.freeze({
  comboMultiplierPer: 50, // combo / 50 だけ倍率が加算される
  maxMultiplier: 3,
  rarityBonus: { COMMON: 200, UNCOMMON: 400, RARE: 800, EPIC: 1600, LEGENDARY: 3200 },
});

export const RARITIES = Object.freeze(['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY']);
export const RARITY_LABEL = Object.freeze({
  COMMON: 'コモン', UNCOMMON: 'アンコモン', RARE: 'レア', EPIC: 'エピック', LEGENDARY: 'レジェンド',
});

// レア判定: 品質・コンボ・精度から「出来ばえ値」(0-100)を出し、しきい値で段階を決める。
// 運の要素は「1 段階上がる」小さな確率だけにして、上手に作るほど確実に良い餅になる。
export const RARITY_RULE = Object.freeze({
  weights: { quality: 0.55, combo: 0.25, accuracy: 0.2 },
  comboCap: 60,
  thresholds: { COMMON: 0, UNCOMMON: 55, RARE: 72, EPIC: 86, LEGENDARY: 95 },
  luckyUpgradeRate: 0.1,
  preferUnownedRate: 0.4, // 同じ段階の中では未獲得の餅が少し出やすい
});

export const MOCHI_TYPES = Object.freeze([
  { id: 'shiro', name: '白餅', rarity: 'COMMON', color: '#fbf8f1', accent: '#e9e1cf', desc: 'つきたての基本。やわらかくて、よくのびる。' },
  { id: 'mame', name: '豆餅', rarity: 'COMMON', color: '#f3eee2', accent: '#6b4f3a', dots: true, desc: '黒豆がごろごろ。噛むほど香ばしい。' },
  { id: 'kusa', name: '草餅', rarity: 'UNCOMMON', color: '#8fbf6a', accent: '#6c9a4b', desc: 'よもぎをつき込んだ、春の香りの餅。' },
  { id: 'kinako', name: 'きなこ餅', rarity: 'UNCOMMON', color: '#e8c77a', accent: '#c9a24f', desc: 'きなこをまぶした、ほっとする甘さ。' },
  { id: 'sakura', name: '桜餅', rarity: 'RARE', color: '#f7b8c8', accent: '#e08aa2', leaf: true, desc: '桜の葉で包んだ、ほんのり塩気の一品。' },
  { id: 'ichigo', name: '苺大福', rarity: 'RARE', color: '#fde9ee', accent: '#e2475c', desc: '真っ赤な苺がまるごと。断面が自慢。' },
  { id: 'kogane', name: '黄金餅', rarity: 'EPIC', color: '#f6c945', accent: '#d39a12', shine: true, desc: '息の合ったつきでしか生まれない、金色の餅。' },
  { id: 'yuki', name: '雪見餅', rarity: 'EPIC', color: '#e8f4ff', accent: '#9cc7ee', shine: true, desc: 'ひんやり冷たい、雪のように白い餅。' },
  { id: 'niji', name: '虹色餅', rarity: 'LEGENDARY', color: '#ffd7f0', accent: 'rainbow', shine: true, desc: '七色にかがやく。完璧なリズムの証。' },
  { id: 'ginga', name: '銀河餅', rarity: 'LEGENDARY', color: '#2b2f6b', accent: '#9fb3ff', stars: true, shine: true, desc: '星を練り込んだと言われる、伝説の餅。' },
]);

// コンボの節目。演出と効果音を変える。
export const COMBO_TIERS = Object.freeze([
  { min: 0, name: '', className: 'tier-0' },
  { min: 8, name: 'のってきた!', className: 'tier-1' },
  { min: 16, name: 'FEVER!!', className: 'tier-2' },
  { min: 32, name: '脳がとろける!!', className: 'tier-3' },
  { min: 56, name: '餅と一体化!!!', className: 'tier-4' },
]);

// 待ち時間は短く(退屈させない)。マッチングはスキップもできる
export const MATCHING = Object.freeze({ searchMinMs: 500, searchMaxMs: 1000, revealMs: 900 });
export const COUNTDOWN = Object.freeze({ texts: ['3', '2', '1', 'ぺったん!'] });

export const STORAGE = Object.freeze({
  prefix: 'dopamochi:',
  schemaVersion: 2,
  historyLimit: 30,
});

export const DEFAULT_SETTINGS = Object.freeze({
  volume: 0.7,
  muted: false,
  shake: true,
  reducedMotion: 'auto', // 'auto' | 'on' | 'off'
  difficulty: 'normal',
  mode: 'solo', // 'solo'(CPU と協力) | 'local'(同じ端末で 2 人)
  rolePreference: 'auto', // 'auto' | 'pound' | 'flip'
  nickname: 'あなた',
  intensity: 'max', // 刺激の強さ: 'max' | 'mid' | 'low'
  inputOffsetMs: 0, // 判定の補正(音や入力の遅れを打ち消す。+ なら遅めに押しても合う)
});

// レベル: どんなプレイでも XP が入り、バーが必ず少し進む
export const LEVEL = Object.freeze({
  xpBase: 300, // レベル 1→2 に必要な XP
  xpStep: 150, // レベルごとの増分
  xpPerScore: 1 / 80,
  xpPerMochi: 12,
  missionXp: 150,
});

// ミッション: 常に 3 つ。達成すると次がすぐ補充される
export const MISSIONS = Object.freeze({
  active: 3,
  templates: [
    { type: 'perfect', label: (n) => `1 回で PERFECT 以上を ${n} 回`, targets: [40, 60, 80] },
    { type: 'critical', label: (n) => `1 回で CRITICAL を ${n} 回`, targets: [5, 10, 15] },
    { type: 'combo', label: (n) => `${n} コンボを出す`, targets: [24, 40, 60] },
    { type: 'mochi', label: (n) => `1 回で餅を ${n} 個作る`, targets: [7, 9, 11] },
    { type: 'golden', label: (n) => `金の音符を ${n} 個とる`, targets: [3, 4, 5] },
    { type: 'chain', label: (n) => `○ を一筆で ${n} 回つなぐ`, targets: [5, 8, 11] },
    { type: 'rarity', label: (n) => `${['', 'アンコモン', 'レア', 'エピック', 'レジェンド'][n]} 以上の餅を作る`, targets: [2, 3, 4] },
    { type: 'fever', label: (n) => `FEVER に ${n} 回入る`, targets: [2, 3, 4] },
  ],
});

// キー割り当て。かえすの本来の操作は「○ を長押しでつなぐ」(マウス/タッチ)。キーはその代わり(つなぎボーナスなし)
export const KEYS = Object.freeze({
  solo: ['Space', 'Enter', 'KeyF', 'KeyJ'],
  pound: ['KeyF', 'KeyD', 'KeyA', 'Space'],
  flip: ['KeyJ', 'KeyK', 'Semicolon', 'KeyL'],
  pause: ['Escape', 'KeyP'],
});
