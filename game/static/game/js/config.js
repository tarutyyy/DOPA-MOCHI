// ゲーム定数はすべてここに集約する。調整はこのファイルだけで行えるようにする。

export const ROLES = Object.freeze({ POUND: 'pound', FLIP: 'flip' });
export const ROLE_LABEL = Object.freeze({ pound: 'つく', flip: 'かえす' });

export const GAME = Object.freeze({
  durationMs: 60_000,
  leadInMs: 900, // GO! から最初の「つく」の目標時刻まで
  actionsPerMochi: 10, // つく 5 回 + かえす 5 回で 1 個完成
  // 次の目標時刻 = 直前の操作時刻 + interval。コンボが続くとテンポが上がる。
  tempoRampCombo: 60, // このコンボ数でテンポ上昇が最大になる
  tempoRampRate: 0.28, // 最大でこの割合だけ間隔が短くなる
});

// 判定窓(ms, 目標時刻との差の絶対値)。難易度ごとに windowScale を掛ける。
export const JUDGE = Object.freeze({
  windows: { PERFECT: 45, GREAT: 90, GOOD: 150 },
  points: { PERFECT: 100, GREAT: 70, GOOD: 40, MISS: 0 }, // 1 操作の基礎点 & 品質点
  accuracy: { PERFECT: 1, GREAT: 0.75, GOOD: 0.45, MISS: 0 },
});
export const GRADES = Object.freeze(['PERFECT', 'GREAT', 'GOOD', 'MISS']);
export const GRADE_LABEL = Object.freeze({ PERFECT: 'PERFECT!', GREAT: 'GREAT', GOOD: 'GOOD', MISS: 'MISS' });

export const DIFFICULTY = Object.freeze({
  easy: { label: 'かんたん', intervalMs: 820, minIntervalMs: 600, windowScale: 1.3, cpu: { sdMs: 22, missRate: 0.004, goodRate: 0.03 } },
  normal: { label: 'ふつう', intervalMs: 700, minIntervalMs: 500, windowScale: 1.0, cpu: { sdMs: 30, missRate: 0.008, goodRate: 0.05 } },
  hard: { label: 'むずかしい', intervalMs: 600, minIntervalMs: 420, windowScale: 0.8, cpu: { sdMs: 26, missRate: 0.01, goodRate: 0.06 } },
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
  { min: 10, name: 'いい調子!', className: 'tier-1' },
  { min: 25, name: 'ぺったん絶好調!', className: 'tier-2' },
  { min: 50, name: '餅つき名人!', className: 'tier-3' },
  { min: 80, name: '伝説の二人!', className: 'tier-4' },
]);

export const MATCHING = Object.freeze({ searchMinMs: 1400, searchMaxMs: 2600, revealMs: 1600 });
export const COUNTDOWN = Object.freeze({ stepMs: 650, steps: ['3', '2', '1'], goText: 'ぺったん!' });

export const STORAGE = Object.freeze({
  prefix: 'dopamochi:',
  schemaVersion: 1,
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
});

// ローカル 2 人協力のキー割り当て(1 人プレイでは全キーが自分の役割)
export const KEYS = Object.freeze({
  solo: ['Space', 'Enter', 'KeyF', 'KeyJ'],
  pound: ['KeyF', 'KeyD', 'KeyA'],
  flip: ['KeyJ', 'KeyK', 'Semicolon', 'KeyL'],
  pause: ['Escape', 'KeyP'],
});
