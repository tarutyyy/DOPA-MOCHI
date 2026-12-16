import { capsuleIcon, mochiIcon } from '../art.js';
import { LEVEL, RARITIES, RARITY_LABEL, RARITY_RULE } from '../config.js';
import { countUp, formatNumber, formatPercent, h } from '../dom.js';
import { FxLayer } from '../fx.js';
import { missionLabel, xpToNext } from '../missions.js';
import { mochiById } from '../rewards.js';
import { STATES } from '../state.js';
import { screen } from './common.js';

export function resultScreen(root, app) {
  const ctrl = new AbortController();
  const timers = new Set();
  const later = (fn, ms) => timers.add(setTimeout(fn, ms));
  const reduced = app.reducedMotion;
  const { result, record } = app.state.context;

  // オンラインは同じ相手との再戦がまだないので、ロビーに戻る
  const again = () => app.go(app.state.context.match?.mode === 'online' ? STATES.ONLINE : STATES.MATCHING);
  const home = () => app.go(STATES.HOME);

  const scoreEl = h('strong.result-score', '0');
  // ガチャ: レアリティの低い順に開ける(いちばん良いものが最後に出る)
  const capsules = result.mochis
    .map((m, i) => ({ ...m, order: i, rIdx: RARITIES.indexOf(m.rarity) }))
    .sort((a, b) => a.rIdx - b.rIdx || a.order - b.order);
  const firstNew = new Set();
  const seenNew = new Set();
  for (const cap of capsules) {
    if (record.newIds.includes(cap.type.id) && !seenNew.has(cap.type.id)) {
      seenNew.add(cap.type.id);
      firstNew.add(cap);
    }
  }
  const c = result.counts;

  // ニアミス: いちばん惜しかった餅(次の段階まで最小の差)
  let near = null;
  for (const m of result.mochis) {
    const next = RARITIES[RARITIES.indexOf(m.rarity) + 1];
    if (!next) continue;
    const gap = Math.ceil(RARITY_RULE.thresholds[next] - m.craftScore);
    if (gap > 0 && (!near || gap < near.gap)) near = { gap, next, label: "カプセルの 1 つ" };
  }
  const bestGap = record.isBest ? 0 : app.store.data.best.score - result.score;

  const xpFill = h('div.xp-fill', { style: { width: `${(record.prevXp / xpToNext(record.prevLevel)) * 100}%` } });
  const levelText = h('span.level-badge', `Lv.${record.prevLevel}`);

  const capsuleList = h('ul.earned-list.capsule-list');
  const openAllBtn = h('button.btn.small', { type: 'button', onclick: () => openAll() }, 'まとめて開ける(Space)');
  const newNote = h('p.new-note', { hidden: true });
  const view = screen('result',
    h('h2', { tabindex: '-1' }, 'けっか'),
    record.isBest ? h('p.best-banner', '★ 自己ベスト更新! ★') : null,
    h('section.score-box',
      h('span.hud-label', 'スコア'),
      scoreEl,
      h('span.sub', record.isBest ? `これまでの記録 ${formatNumber(record.prevBest)}` : `自己ベスト ${formatNumber(app.store.data.best.score)}`)),
    h('section.result-stats',
      stat('完成した餅', `${result.completed} 個`),
      stat('最大コンボ', `${result.maxCombo}`),
      stat('精度', formatPercent(result.accuracy))),
    h('section.level-row.result-level',
      levelText,
      h('div.xp-bar', xpFill),
      h('span.sub', `+${record.gainedXp} XP`)),
    h('section.missions',
      h('h3', 'ミッション'),
      h('ul', record.missions.map((m) => {
        const done = m.value >= m.target;
        return h('li', { class: done ? 'cleared' : '' }, done ? '✔ ' : '', missionLabel(m),
          h('span.sub', done ? ` クリア! +${LEVEL.missionXp} XP` : ` (${m.value}/${m.target})`));
      }))),
    near || bestGap > 0
      ? h('p.near-miss',
        bestGap > 0 ? `自己ベストまであと ${formatNumber(bestGap)} 点!` : '',
        near && bestGap > 0 ? ' / ' : '',
        near ? `${near.label}はあと ${near.gap} で${RARITY_LABEL[near.next]}だった!` : '')
      : null,
    h('p.grade-breakdown',
      h('span.judge-critical', `CRITICAL ${c.CRITICAL ?? 0}`), ' / ',
      h('span.judge-perfect', `PERFECT ${c.PERFECT}`), ' / ',
      h('span.judge-great', `GREAT ${c.GREAT}`), ' / ',
      h('span.judge-good', `GOOD ${c.GOOD}`), ' / ',
      h('span.judge-miss', `MISS ${c.MISS}`)),
    h('section.earned',
      h('h3', capsules.length ? 'カプセルを開けよう!' : '手に入れた餅'),
      capsules.length
        ? [capsuleList, h('div.row', openAllBtn)]
        : h('p.empty', '今回は完成しませんでした。リズムよく交互に押してみよう!')),
    newNote,
    h('div.result-actions',
      h('button.btn.primary', { type: 'button', onclick: again, 'data-autofocus': true }, 'もう一度(Enter)'),
      h('button.btn', { type: 'button', onclick: home }, 'ホームへ(Esc)'),
      h('button.btn.ghost', { type: 'button', onclick: () => app.go(STATES.COLLECTION) }, '図鑑を見る')),
    h('p.mock-note', h('span.mock-tag', '模擬'), 'スコアはこの端末にだけ保存されます(ランキング送信は模擬)。'),
  );
  root.append(view);

  const fx = new FxLayer(view, { reduced, shake: false });
  let raf = 0;
  let prev = performance.now();
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    fx.update(Math.min(50, now - prev));
    prev = now;
  };
  raf = requestAnimationFrame(loop);

  countUp(scoreEl, result.score, { duration: 1100, reduced, signal: ctrl.signal });

  // ---------- ガチャの開封 ----------
  const items = capsules.map((cap) => {
    const li = h('li.earned-item.capsule', { class: `rarity-${cap.rarity.toLowerCase()} sealed`, title: 'タップで開ける' },
      capsuleIcon(cap.rarity, { size: 56 }));
    li.addEventListener('click', () => open(cap, li, true), { signal: ctrl.signal });
    capsuleList.append(li);
    return { cap, li, opened: false };
  });
  let opening = null;

  function reveal(item) {
    const { cap, li } = item;
    li.classList.remove('sealed', 'shaking');
    li.classList.add('opened');
    // replaceChildren は null を文字列 "null" にしてしまうので、使う要素だけ渡す
    li.replaceChildren(...[
      mochiIcon(cap.type, { size: 52 }),
      h('span.name', cap.type.name),
      h('span.rarity-chip', { class: `rarity-${cap.rarity.toLowerCase()}` }, RARITY_LABEL[cap.rarity], cap.lucky ? ' ✦' : ''),
      firstNew.has(cap) ? h('span.new-badge', 'NEW!') : null,
    ].filter(Boolean));
    app.sfx.capsuleOpen(cap.rIdx);
    if (firstNew.has(cap)) later(() => app.sfx.newEntry(), 150);
    const r = li.getBoundingClientRect();
    const v = view.getBoundingClientRect();
    fx.burst(r.left - v.left + r.width / 2, r.top - v.top + r.height / 2, {
      kind: cap.rIdx >= 4 ? 'rainbow' : cap.rIdx >= 2 ? 'spark' : 'rice', count: 10 + cap.rIdx * 14, speed: 4 + cap.rIdx * 1.5, shape: cap.rIdx >= 2 ? 'star' : 'dot', size: 5 + cap.rIdx,
    });
    if (cap.rIdx >= 4) fx.confetti(80);
    if (items.every((x) => x.opened)) finishOpening();
  }

  /** 揺らしてから開ける。レアほど長く揺れる(溜め) */
  function open(cap, li, now = false) {
    const item = items.find((x) => x.cap === cap);
    if (!item || item.opened) return;
    item.opened = true;
    if (now || reduced) {
      reveal(item);
      return;
    }
    li.classList.add('shaking');
    app.sfx.rattle(0.6 + cap.rIdx * 0.25);
    later(() => reveal(item), 280 + cap.rIdx * 170);
  }

  function openNext() {
    const item = items.find((x) => !x.opened);
    if (!item) return;
    open(item.cap, item.li);
    opening = setTimeout(openNext, 420 + item.cap.rIdx * 170);
    timers.add(opening);
  }

  function openAll() {
    clearTimeout(opening);
    items.filter((x) => !x.opened).forEach((x, i) => later(() => open(x.cap, x.li, true), i * 70));
  }

  function finishOpening() {
    openAllBtn.hidden = true;
    if (record.newIds.length) {
      newNote.textContent = `図鑑に ${record.newIds.length} 種類 登録されました: ${record.newIds.map((id) => mochiById(id).name).join('、')}`;
      newNote.hidden = false;
    }
  }

  if (items.length) later(openNext, 900);
  if (record.isBest && result.score > 0) {
    later(() => { app.sfx.fanfare(); fx.confetti(120); }, 500);
  }

  // XP バーを伸ばす。レベルが上がったら一度満タンにしてから次のレベルへ
  later(() => {
    if (record.level > record.prevLevel) {
      xpFill.style.width = '100%';
      later(() => {
        app.sfx.levelUp();
        levelText.textContent = `Lv.${record.level}`;
        levelText.classList.add('up');
        fx.confetti(60);
        xpFill.style.transition = 'none';
        xpFill.style.width = '0%';
        void xpFill.offsetWidth;
        xpFill.style.transition = '';
        xpFill.style.width = `${(record.xp / xpToNext(record.level)) * 100}%`;
        view.querySelector('.result-level .sub').textContent = `+${record.gainedXp} XP  LEVEL UP!!`;
      }, 650);
    } else {
      xpFill.style.width = `${(record.xp / xpToNext(record.level)) * 100}%`;
    }
  }, 700);

  // 直後の誤入力(ゲーム中の連打)で即リトライしないよう、ほんの少し待ってからキーを受け付ける
  later(() => {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.code === 'KeyR') { e.preventDefault(); again(); }
      if (e.code === 'Space') { e.preventDefault(); openAll(); }
      if (e.key === 'Escape' || e.code === 'KeyH') home();
    }, { signal: ctrl.signal });
  }, 400);

  return {
    destroy() {
      ctrl.abort();
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      fx.destroy();
    },
  };
}

function stat(label, value) {
  return h('div.stat', h('span.hud-label', label), h('strong', value));
}
