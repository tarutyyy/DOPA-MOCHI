import { mochiIcon } from '../art.js';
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

  const again = () => app.go(STATES.MATCHING);
  const home = () => app.go(STATES.HOME);

  const scoreEl = h('strong.result-score', '0');
  const grouped = new Map();
  for (const m of result.mochis) {
    const g = grouped.get(m.type.id) ?? { type: m.type, rarity: m.rarity, count: 0 };
    g.count += 1;
    grouped.set(m.type.id, g);
  }
  const items = [...grouped.values()].sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity));
  const c = result.counts;

  // ニアミス: いちばん惜しかった餅(次の段階まで最小の差)
  let near = null;
  for (const m of result.mochis) {
    const next = RARITIES[RARITIES.indexOf(m.rarity) + 1];
    if (!next) continue;
    const gap = Math.ceil(RARITY_RULE.thresholds[next] - m.craftScore);
    if (gap > 0 && (!near || gap < near.gap)) near = { gap, next, name: m.type.name };
  }
  const bestGap = record.isBest ? 0 : app.store.data.best.score - result.score;

  const xpFill = h('div.xp-fill', { style: { width: `${(record.prevXp / xpToNext(record.prevLevel)) * 100}%` } });
  const levelText = h('span.level-badge', `Lv.${record.prevLevel}`);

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
        near ? `${near.name} はあと ${near.gap} で${RARITY_LABEL[near.next]}だった!` : '')
      : null,
    h('p.grade-breakdown',
      h('span.judge-perfect', `PERFECT ${c.PERFECT}`), ' / ',
      h('span.judge-great', `GREAT ${c.GREAT}`), ' / ',
      h('span.judge-good', `GOOD ${c.GOOD}`), ' / ',
      h('span.judge-miss', `MISS ${c.MISS}`)),
    h('section.earned',
      h('h3', '手に入れた餅'),
      items.length
        ? h('ul.earned-list', items.map((it, i) => h('li.earned-item', { class: `rarity-${it.rarity.toLowerCase()}`, style: { animationDelay: `${0.4 + i * 0.12}s` } },
          mochiIcon(it.type, { size: 52 }),
          h('span.name', it.type.name),
          h('span.rarity-chip', { class: `rarity-${it.rarity.toLowerCase()}` }, RARITY_LABEL[it.rarity]),
          h('span.count', `×${it.count}`),
          record.newIds.includes(it.type.id) ? h('span.new-badge', 'NEW!') : null)))
        : h('p.empty', '今回は完成しませんでした。リズムよく交互に押してみよう!')),
    record.newIds.length
      ? h('p.new-note', `図鑑に ${record.newIds.length} 種類 登録されました: ${record.newIds.map((id) => mochiById(id).name).join('、')}`)
      : null,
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
  if (record.isBest && result.score > 0) {
    later(() => { app.sfx.fanfare(); fx.confetti(120); }, 500);
  }
  if (record.newIds.length) later(() => app.sfx.newEntry(), record.isBest ? 1400 : 600);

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
