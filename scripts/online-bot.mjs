// オンライン協力の相方ボット(テスト・デモ用)。ブラウザ 1 つでオンライン協力を試せる。
// ゲームロジックはブラウザと同じ session.js を使い、自分の役割を CPU として遊んで判定を送る。
//
// 使い方(Node 22 以上):
//   node scripts/online-bot.mjs --code 1234            # ブラウザで作った部屋に入る
//   node scripts/online-bot.mjs --create               # 部屋を作ってコードを表示(ブラウザで入る)
//   node scripts/online-bot.mjs --quick                # だれかとマッチ
// オプション: --url ws://127.0.0.1:8000/ws/play/ --origin http://127.0.0.1:8000 --name ボット --role auto|pound|flip
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { GameSession } = await import(`file://${root}/game/static/game/js/session.js`);
const { MATCHING } = await import(`file://${root}/game/static/game/js/config.js`);

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
};
const flag = (name) => args.includes(`--${name}`);
const url = opt('url', 'ws://127.0.0.1:8000/ws/play/');
const origin = opt('origin', 'http://127.0.0.1:8000');
const profile = { name: opt('name', 'もちボット'), role: opt('role', 'auto'), difficulty: opt('difficulty', 'normal') };

// Node の WebSocket(undici)は第 2 引数で Origin ヘッダーを付けられる
const ws = new WebSocket(url, { headers: { Origin: origin } });
const send = (data) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(data));
let session = null;
let loop = 0;

ws.addEventListener('open', () => {
  if (opt('code')) send({ t: 'join', code: opt('code'), ...profile });
  else if (flag('quick')) send({ t: 'quick', ...profile });
  else send({ t: 'create', ...profile });
});

ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  switch (msg.t) {
    case 'room': console.log(`部屋コード: ${msg.code}(ブラウザの「コードで入る」に入力)`); break;
    case 'waiting': console.log('だれかを待っています…'); break;
    case 'error': console.log(`エラー: ${msg.message}`); if (msg.code !== 'bad_note') process.exit(1); break;
    case 'start': start(msg); break;
    case 'note': session?.applyRemote(msg); break;
    case 'oops': session?.applyRemoteOops(); break;
    case 'partner_left': console.log('相手が抜けました'); finish(); break;
    default: break;
  }
});
ws.addEventListener('close', () => { clearInterval(loop); });
ws.addEventListener('error', () => { console.log('接続できませんでした'); process.exit(1); });

function start(msg) {
  const role = msg.role;
  const other = role === 'pound' ? 'flip' : 'pound';
  console.log(`開始: あなた(ボット)=${role} 相手=${msg.partner.name} 難易度=${msg.difficulty} seed=${msg.seed}`);
  session = new GameSession({
    mode: 'online', humanRole: role, difficulty: msg.difficulty, isOwned: () => false, seed: msg.seed,
    controllers: { [role]: 'cpu', [other]: 'remote' },
  });
  const counts = {};
  session.on('note', (a) => {
    if (a.note.role !== role) return;
    counts[a.grade] = (counts[a.grade] ?? 0) + 1;
    send({ t: 'note', id: a.note.id, grade: a.grade, delta: Number.isFinite(a.delta) ? Math.round(a.delta * 10) / 10 : null, chain: a.chain || 0 });
  });
  session.on('finish', (r) => {
    console.log(`終了: スコア ${r.score} / 餅 ${r.completed} 個 / ボットの判定 ${JSON.stringify(counts)}`);
    finish();
  });
  // ブラウザと同じく、相手表示のあと(revealMs)にカウントダウンを始める
  setTimeout(() => {
    session.start();
    let lastHand = 0;
    loop = setInterval(() => {
      session.update();
      const now = performance.now();
      if (role === 'flip' && session.cpuHand && now - lastHand > 50) {
        lastHand = now;
        send({ t: 'hand', x: session.cpuHand.pos.x, y: session.cpuHand.pos.y, down: session.cpuHand.down });
      }
    }, 4);
  }, MATCHING.revealMs);
}

function finish() {
  clearInterval(loop);
  send({ t: 'done' });
  setTimeout(() => { ws.close(); process.exit(0); }, 200);
}
