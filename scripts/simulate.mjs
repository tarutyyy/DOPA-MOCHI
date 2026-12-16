// 難易度・レア出現率の調整用シミュレーター(ブラウザ不要)。
// 使い方: node scripts/simulate.mjs
// 人間の入力を「目標時刻 + 正規分布のズレ(sd ms)」で真似て、各条件で 15 回ずつ遊ばせた平均を出す。
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { GameSession } = await import(`file://${root}/game/static/game/js/session.js`);
const g = () => { const u = 1 - Math.random(), v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
function run(role, sd, diff = 'normal', oopsRate = 0) {
  let t = 0; const clock = () => t;
  const s = new GameSession({ mode: 'solo', humanRole: role, difficulty: diff, isOwned: () => false, clock });
  let fin = null, oops = 0, waits = 0; s.on('finish', (r) => fin = r); s.on('oops', () => oops++); s.on('wait', () => waits++);
  s.start();
  const planned = new Map();
  while (s.phase === 'running') {
    t += 2; s.update();
    const now = s.now();
    for (const n of s.notes) {
      if (n.role !== role || s.resultOf(n.id) || planned.has(n.id)) continue;
      if (n.role === 'pound' && !s.resultOf(n.twin)) continue;
      if (n.t - now < 400) planned.set(n.id, n.t + g() * sd);
    }
    for (const [id, at] of planned) {
      if (at === null || now < at) continue;
      planned.set(id, null);
      const n = s.notes.find((x) => x.id === id);
      if (s.resultOf(id)) continue;
      if (role === 'pound') s.tap('pound', t);
      else if (n.order === 0) s.flipDown(n.pos, t);
      else s.flipMove(n.pos, t);
      if (role === 'flip' && n.order === n.count - 1) s.flipUp();
    }
    if (oopsRate && Math.random() < oopsRate) s.tap(role, t);
  }
  return { ...fin, oops, waits };
}
for (const [role, sd, diff, oops] of [['pound', 20, 'normal'], ['flip', 20, 'normal'], ['pound', 60, 'normal'], ['flip', 60, 'normal'], ['pound', 40, 'hard'], ['flip', 40, 'easy'], ['pound', 30, 'normal', 0.003]]) {
  const rs = Array.from({ length: 15 }, () => run(role, sd, diff, oops));
  const avg = (f) => (rs.reduce((a, r) => a + f(r), 0) / rs.length).toFixed(1);
  const rc = {}; rs.forEach((r) => r.mochis.forEach((x) => rc[x.rarity] = (rc[x.rarity] || 0) + 1));
  console.log(role, diff, 'sd', sd, 'oopsRate', oops ?? 0, '| score', avg((r) => r.score), 'mochi', avg((r) => r.completed), 'maxCombo', avg((r) => r.maxCombo), 'acc', avg((r) => r.accuracy * 100), 'chains', avg((r) => r.stats.chains), 'golden', avg((r) => r.stats.golden), 'fevers', avg((r) => r.stats.fevers), 'oops', avg((r) => r.oops), JSON.stringify(rc));
}
