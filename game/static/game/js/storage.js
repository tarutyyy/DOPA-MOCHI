// 永続化層。リポジトリ(インターフェース)と localStorage 実装を分け、
// 将来 Django REST API 版の実装に差し替えられるようにする。
import { DEFAULT_SETTINGS, LEVEL, STORAGE } from './config.js';
import { fillMissions, missionValue, xpForPlay, xpToNext } from './missions.js';

const KEY = `${STORAGE.prefix}v${STORAGE.schemaVersion}:save`;

export function emptySave() {
  return {
    schema: STORAGE.schemaVersion,
    best: { score: 0, at: null },
    plays: 0,
    totalMochi: 0,
    maxCombo: 0,
    collection: {}, // { [mochiId]: { count, firstAt } }
    history: [], // 新しい順 [{at, score, completed, maxCombo, accuracy, difficulty, mode}]
    settings: { ...DEFAULT_SETTINGS },
    level: 1,
    xp: 0, // 現在のレベル内の XP
    missions: fillMissions([]),
    missionsDone: 0,
  };
}

// スキーマ移行。キー `dopamochi:v{n}:save` の n を上げたら、ここに n-1 → n の関数を足す。
// 例: MIGRATIONS[2] = (v1) => ({ ...v1, schema: 2, newField: ... })
const MIGRATIONS = {
  // v1 → v2: レベル・XP・ミッションを追加。既存の記録はそのまま引き継ぐ
  2: (v1) => ({ ...v1, schema: 2, level: 1, xp: 0, missions: [], missionsDone: 0 }),
};

function safeStorage() {
  try {
    const s = window.localStorage;
    const probe = `${STORAGE.prefix}probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null; // プライベートモード等。メモリ上だけで動かす
  }
}

function normalize(data) {
  const base = emptySave();
  return {
    ...base,
    ...data,
    best: { ...base.best, ...data.best },
    settings: { ...base.settings, ...data.settings },
    collection: { ...data.collection },
    history: Array.isArray(data.history) ? data.history.slice(0, STORAGE.historyLimit) : [],
    missions: fillMissions(Array.isArray(data.missions) ? data.missions : []),
  };
}

export class LocalSaveRepository {
  constructor(storage = safeStorage()) {
    this.storage = storage;
    this.memory = null;
  }

  load() {
    if (!this.storage) return this.memory ?? emptySave();
    try {
      const raw = this.storage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
      return this.#migrateFromOlder() ?? emptySave();
    } catch {
      return emptySave();
    }
  }

  save(data) {
    if (!this.storage) {
      this.memory = data;
      return;
    }
    try {
      this.storage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* 容量超過などは無視(モックなので致命的にしない) */
    }
  }

  reset() {
    this.memory = null;
    this.storage?.removeItem(KEY);
  }

  #migrateFromOlder() {
    for (let v = STORAGE.schemaVersion - 1; v >= 1; v -= 1) {
      const raw = this.storage.getItem(`${STORAGE.prefix}v${v}:save`);
      if (!raw) continue;
      let data = JSON.parse(raw);
      for (let n = v + 1; n <= STORAGE.schemaVersion; n += 1) data = MIGRATIONS[n](data);
      const migrated = normalize(data);
      this.save(migrated);
      return migrated;
    }
    return null;
  }
}

/** セーブデータの操作をまとめたストア。画面はここを通して読み書きする */
export class SaveStore {
  constructor(repo = new LocalSaveRepository()) {
    this.repo = repo;
    this.data = repo.load();
  }

  get settings() {
    return this.data.settings;
  }

  updateSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this.repo.save(this.data);
  }

  isOwned(id) {
    return (this.data.collection[id]?.count ?? 0) > 0;
  }

  /** プレイ結果を記録し、新規獲得・自己ベスト更新などの差分を返す */
  recordResult(result, meta) {
    const d = this.data;
    const now = new Date().toISOString();
    const newIds = [];
    for (const m of result.mochis) {
      const entry = d.collection[m.type.id] ?? { count: 0, firstAt: now };
      if (entry.count === 0) newIds.push(m.type.id);
      entry.count += 1;
      d.collection[m.type.id] = entry;
    }
    const prevBest = d.best.score;
    const isBest = result.score > prevBest;
    if (isBest) d.best = { score: result.score, at: now };
    d.plays += 1;
    d.totalMochi += result.completed;
    d.maxCombo = Math.max(d.maxCombo, result.maxCombo);
    d.history.unshift({
      at: now,
      score: result.score,
      completed: result.completed,
      maxCombo: result.maxCombo,
      accuracy: Math.round(result.accuracy * 1000) / 1000,
      difficulty: meta.difficulty,
      mode: meta.mode,
    });
    d.history = d.history.slice(0, STORAGE.historyLimit);

    // ミッション: 達成したものは外して補充する
    const missions = d.missions.map((m) => ({ ...m, value: missionValue(m, result) }));
    const cleared = missions.filter((m) => m.value >= m.target);
    d.missions = fillMissions(d.missions.filter((m) => !cleared.some((c) => c.id === m.id)));
    d.missionsDone += cleared.length;

    // XP とレベル(何回でも上がりうる)
    const prevLevel = d.level;
    const prevXp = d.xp;
    const gainedXp = xpForPlay(result) + cleared.length * LEVEL.missionXp;
    d.xp += gainedXp;
    while (d.xp >= xpToNext(d.level)) {
      d.xp -= xpToNext(d.level);
      d.level += 1;
    }
    this.repo.save(d);
    return {
      newIds: [...new Set(newIds)], isBest, prevBest,
      missions, cleared, gainedXp, prevLevel, prevXp, level: d.level, xp: d.xp,
    };
  }

  resetAll() {
    const settings = this.data.settings;
    this.repo.reset();
    this.data = emptySave();
    this.data.settings = settings;
    this.repo.save(this.data);
  }
}
