// 模擬通信層。実際の通信は行わず、遅延付きの Promise でサーバー応答を真似る。
// 将来は同じメソッドを持つ RestApi / WebSocket 実装に差し替える。
import { MATCHING } from './config.js';

const DUMMY_NAMES = [
  'もちお', 'きなこ', 'あんこ', 'よもぎ', 'さくら', 'だいふく', 'しらたま', 'おはぎ',
  'みたらし', 'くずもち', 'ずんだ', 'いそべ', 'かがみ', 'ぜんざい', 'わらび', 'ごま',
  'ゆず', 'くろまめ', 'あられ', 'おぞうに', 'ぼたもち', 'ちから', 'うぐいす', 'つぶあん',
];

// 日付などから決まる疑似乱数(同じ日・同じ週なら同じダミーランキングになる)
function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 0x1_0000_0000;
  };
}

function hash(str) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      reject(new DOMException('aborted', 'AbortError'));
    }, { once: true });
  });
}

function periodKey(period, date = new Date()) {
  const y = date.getFullYear();
  if (period === 'daily') return `d-${y}-${date.getMonth() + 1}-${date.getDate()}`;
  if (period === 'weekly') {
    const start = new Date(y, 0, 1);
    const week = Math.floor((date - start) / (7 * 86_400_000));
    return `w-${y}-${week}`;
  }
  return 'all';
}

export class MockApi {
  isMock = true;

  constructor(rand = Math.random) {
    this.rand = rand;
    this.friendStatus = new Map();
  }

  /** マッチング(実際は CPU を相方として返す) */
  async findMatch({ preferredRole, friendId } = {}, signal) {
    const wait = MATCHING.searchMinMs + this.rand() * (MATCHING.searchMaxMs - MATCHING.searchMinMs);
    await delay(friendId ? wait * 0.5 : wait, signal);
    const friend = friendId ? (await this.getFriends()).find((f) => f.id === friendId) : null;
    const name = friend?.name ?? DUMMY_NAMES[Math.floor(this.rand() * DUMMY_NAMES.length)];
    const role = preferredRole === 'pound' || preferredRole === 'flip'
      ? preferredRole
      : this.rand() < 0.5 ? 'pound' : 'flip';
    return {
      partner: {
        name,
        level: friend?.level ?? 3 + Math.floor(this.rand() * 40),
        title: ['見習い', 'つき手', '名人', '師範'][Math.floor(this.rand() * 4)],
        hue: friend?.hue ?? [355, 45, 145, 340, 30][Math.floor(this.rand() * 5)],
        isCpu: true,
      },
      humanRole: role,
    };
  }

  /** ランキング(ダミー)。自分のスコアは引数で渡し、順位を計算して差し込む */
  async getRanking(period, me) {
    await delay(150);
    const rand = seeded(hash(periodKey(period)));
    const size = 50;
    const top = period === 'all' ? 62_000 : period === 'weekly' ? 50_000 : 38_000;
    const rows = Array.from({ length: size }, (_, i) => ({
      name: DUMMY_NAMES[Math.floor(rand() * DUMMY_NAMES.length)] + (rand() < 0.4 ? Math.floor(rand() * 99) : ''),
      score: Math.round(top * Math.pow(0.94, i) * (0.97 + rand() * 0.06)),
      isMe: false,
    })).sort((a, b) => b.score - a.score);
    if (me && me.score > 0) rows.push({ name: me.name, score: me.score, isMe: true });
    rows.sort((a, b) => b.score - a.score);
    rows.forEach((r, i) => { r.rank = i + 1; });
    const mine = rows.find((r) => r.isMe) ?? null;
    return { period, rows: rows.slice(0, 30), mine, total: rows.length, isDummy: true };
  }

  /** フレンド一覧(模擬)。オンライン状態は呼ぶたびに少し変わる */
  async getFriends() {
    const base = [
      { id: 'f1', name: 'しらたま', level: 24, hue: 48 },
      { id: 'f2', name: 'みたらし', level: 12, hue: 30 },
      { id: 'f3', name: 'よもぎ', level: 31, hue: 110 },
      { id: 'f4', name: 'さくら', level: 8, hue: 340 },
      { id: 'f5', name: 'くろまめ', level: 45, hue: 330 },
      { id: 'f6', name: 'ゆず', level: 17, hue: 55 },
    ];
    return base.map((f) => {
      let status = this.friendStatus.get(f.id);
      if (!status || this.rand() < 0.25) {
        const r = this.rand();
        status = r < 0.45 ? 'online' : r < 0.65 ? 'playing' : 'offline';
        this.friendStatus.set(f.id, status);
      }
      return { ...f, status };
    });
  }

  async invite(friendId) {
    await delay(400);
    return { ok: true, friendId };
  }

  /** スコア送信(模擬: 何もしない) */
  async submitScore() {
    await delay(50);
    return { ok: true, isMock: true };
  }
}
