// ゲーム画面(COUNTDOWN と PLAYING)。セッションのイベントを、描画・演出・音に振り分ける。
import { mochiIcon } from '../art.js';
import {
  COMBO_TIERS, COUNTDOWN, GAME, GRADE_LABEL, KEYS, RARITIES, RARITY_LABEL, ROLE_LABEL,
} from '../config.js';
import { bump, floatText, FxLayer } from '../fx.js';
import { formatNumber, h } from '../dom.js';
import { Scene } from '../scene.js';
import { GameSession } from '../session.js';
import { STATES } from '../state.js';

const tierFor = (combo) => [...COMBO_TIERS].reverse().find((t) => combo >= t.min);

export function playScreen(root, app) {
  const ctrl = new AbortController();
  const { signal } = ctrl;
  const st = app.store.settings;
  const reduced = app.reducedMotion;
  const match = app.state.context.match;
  const solo = match.mode === 'solo';
  const humanRole = match.humanRole;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };

  const session = new GameSession({
    mode: match.mode,
    humanRole,
    difficulty: st.difficulty,
    isOwned: (id) => app.store.isOwned(id),
  });

  // ---------- DOM ----------
  const timeText = h('strong.hud-time', '60');
  const timeBar = h('div.time-bar-fill');
  const scoreText = h('strong.hud-score', '0');
  const comboText = h('strong.hud-combo', '0');
  const comboBox = h('div.hud-item.combo', { 'aria-label': 'コンボ' }, h('span.hud-label', 'コンボ'), comboText);
  const pauseBtn = h('button.btn.icon-btn.pause-btn', { type: 'button', 'aria-label': '一時停止', onclick: () => togglePause() }, 'Ⅱ');

  const scene = new Scene({
    pounder: { ...match.players.pound, label: labelFor('pound') },
    flipper: { ...match.players.flip, label: labelFor('flip') },
    reducedMotion: reduced,
  });
  const stage = h('div.stage', scene.el);
  const stageWrap = h('div.stage-wrap', stage);
  const fx = new FxLayer(stageWrap, { reduced, shake: st.shake });

  const turnText = h('p.turn-text', { 'aria-live': 'off' }, '');
  const progressFill = h('div.progress-fill');
  const doneCount = h('strong', '0');
  const doneStrip = h('div.done-strip', { 'aria-label': 'このプレイで作った餅' });
  const overlay = h('div.overlay', { hidden: true });

  const actionButtons = solo
    ? [actionButton(humanRole, true)]
    : [actionButton('pound', false), actionButton('flip', false)];

  const under = h('section.under',
    turnText,
    h('div.progress-row',
      h('span.hud-label', '完成度'),
      h('div.progress', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, progressFill),
      h('span.done-count', '完成 ', doneCount, ' 個')),
    doneStrip);

  const view = h('main.screen.play', { class: solo ? 'solo' : 'local' },
    h('header.hud',
      h('div.hud-item.time', h('span.hud-label', 'のこり'), timeText, h('div.time-bar', timeBar)),
      h('div.hud-item.score', h('span.hud-label', 'スコア'), scoreText),
      comboBox,
      pauseBtn),
    stageWrap,
    under,
    h('div.actions', actionButtons),
    overlay);
  root.append(view);

  function labelFor(role) {
    if (!solo) return match.players[role].label;
    return role === humanRole ? match.players[role].label : `${match.players[role].label}(CPU)`;
  }

  function actionButton(role, big) {
    const keys = solo ? 'Space' : role === 'pound' ? 'F' : 'J';
    const btn = h(`button.btn.action-btn.${role}`, {
      type: 'button',
      'data-silent': true,
      'aria-label': `${ROLE_LABEL[role]}(${keys})`,
      dataset: { role },
    }, h('span.action-label', ROLE_LABEL[role]), h('small', keys));
    if (big) btn.classList.add('big');
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault(); // ダブルタップ拡大・フォーカス移動を防ぐ
      press(role, e.timeStamp);
    }, { signal });
    // キーボードの Enter/Space による click は keydown 側で処理するので無視する
    btn.addEventListener('click', (e) => e.preventDefault(), { signal });
    return btn;
  }

  // ---------- 入力 ----------
  function press(role, timeStamp) {
    if (app.state.current !== STATES.PLAYING) return;
    const btn = actionButtons.find((b) => b.dataset.role === role);
    btn?.classList.remove('pressed');
    void btn?.offsetWidth; // アニメーションを毎回やり直す
    btn?.classList.add('pressed');
    session.input(role, Math.min(timeStamp || performance.now(), performance.now()));
  }

  window.addEventListener('keydown', (e) => {
    if (KEYS.pause.includes(e.code)) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (e.repeat) return; // 押しっぱなしは連打とみなさない
    let role = null;
    if (solo && (KEYS.solo.includes(e.code) || KEYS.pound.includes(e.code) || KEYS.flip.includes(e.code))) role = humanRole;
    else if (!solo && KEYS.pound.includes(e.code)) role = 'pound';
    else if (!solo && KEYS.flip.includes(e.code)) role = 'flip';
    if (!role) return;
    e.preventDefault();
    if (session.phase === 'paused') return;
    press(role, e.timeStamp);
  }, { signal });

  // 1 人プレイでは舞台のタップでも操作できる(大きな当たり判定)
  if (solo) {
    stage.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      press(humanRole, e.timeStamp);
    }, { signal });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.phase === 'running') togglePause(true);
  }, { signal });

  // ---------- セッションのイベント ----------
  let lastTier = COMBO_TIERS[0];
  let lastSecond = 60;

  session.on('action', (a) => {
    scene.onAction(a);
    const top = scene.toLocal(scene.mochiTop.x, scene.mochiTop.y, stageWrap);
    if (a.grade !== 'MISS') {
      if (a.role === 'pound') app.sfx.pound(a.grade); else app.sfx.flip(a.grade);
    }
    app.sfx.grade(a.grade, a.combo);

    // 判定文字
    const sub = a.human && a.grade !== 'PERFECT' && a.grade !== 'MISS' ? (a.early ? 'はやい' : a.late ? 'おそい' : '') : '';
    const missSub = a.grade === 'MISS' ? (a.reason === 'timeout' ? 'おそい!' : a.early ? 'はやすぎ!' : '') : '';
    floatText(stageWrap, GRADE_LABEL[a.grade], {
      x: top.x, y: top.y - 24, className: `judge judge-${a.grade.toLowerCase()} ${a.human ? '' : 'judge-cpu'}`, reduced,
      duration: a.grade === 'PERFECT' ? 760 : 620,
    });
    if (sub || missSub) floatText(stageWrap, sub || missSub, { x: top.x, y: top.y + 6, className: 'judge-sub', reduced, duration: 600 });

    // パーティクルと振動
    if (a.grade !== 'MISS') {
      const strong = a.grade === 'PERFECT';
      fx.burst(top.x, top.y + 20, { kind: 'rice', count: a.role === 'pound' ? (strong ? 18 : 10) : 6, speed: a.role === 'pound' ? 5 : 3 });
      if (strong) fx.burst(top.x, top.y + 10, { kind: 'spark', count: 10, speed: 6, shape: 'star', size: 6, gravity: 0.05, life: 500 });
      if (a.role === 'pound') fx.shake(stage, strong ? 7 : a.grade === 'GREAT' ? 4 : 2);
      if (a.gained) {
        const box = scoreText.parentElement;
        floatText(box, `+${a.gained}`, { x: box.clientWidth - 30, y: 18, className: 'gain', reduced, duration: 600, rise: 14 });
      }
    } else {
      fx.shake(stage, 3);
      view.classList.remove('missed');
      void view.offsetWidth;
      view.classList.add('missed');
    }

    scoreText.textContent = formatNumber(a.score);
    if (a.gained) bump(scoreText, { scale: 1.12, reduced });
    comboText.textContent = a.combo;
    if (a.combo > 0) bump(comboText, { scale: 1.2 + Math.min(a.combo, 50) / 200, reduced });

    const tier = tierFor(a.combo);
    if (tier !== lastTier) {
      view.classList.remove(lastTier.className);
      view.classList.add(tier.className);
      if (tier.min > lastTier.min) {
        app.sfx.comboMilestone(COMBO_TIERS.indexOf(tier));
        floatText(stageWrap, `${tier.min} COMBO! ${tier.name}`, { x: stageWrap.clientWidth / 2, y: 36, className: 'tier-banner', reduced, duration: 1200, rise: 10 });
      } else if (lastTier.min >= 10) {
        floatText(stageWrap, 'コンボがとぎれた…', { x: stageWrap.clientWidth / 2, y: 36, className: 'tier-banner broken', reduced, duration: 900, rise: 6 });
      }
      lastTier = tier;
    }
    scene.setProgress(Math.min(1, a.progress));
    progressFill.style.width = `${Math.min(100, a.progress * 100)}%`;
  });

  session.on('mochi', (m) => {
    scene.onMochi(m, session.now());
    scene.setProgress(0);
    progressFill.style.width = '0%';
    const rIdx = RARITIES.indexOf(m.rarity);
    app.sfx.complete(rIdx);
    const isNew = !app.store.isOwned(m.type.id) && !session.mochis.slice(0, -1).some((x) => x.type.id === m.type.id);
    if (isNew) app.sfx.newEntry();

    const top = scene.toLocal(scene.mochiTop.x, scene.mochiTop.y, stageWrap);
    fx.burst(top.x, top.y, { kind: rIdx >= 4 ? 'rainbow' : rIdx >= 2 ? 'spark' : 'rice', count: 14 + rIdx * 10, speed: 5 + rIdx, shape: rIdx >= 2 ? 'star' : 'dot', size: 5 + rIdx });
    if (rIdx >= 3) {
      stageWrap.classList.remove('flash', 'flash-legend');
      void stageWrap.offsetWidth;
      stageWrap.classList.add(rIdx >= 4 ? 'flash-legend' : 'flash');
    }

    // 完成カード(判定文字と重ならないよう舞台の下に出す。pointer-events なし)
    const card = h('div.mochi-pop', { class: `rarity-${m.rarity.toLowerCase()}` },
      mochiIcon(m.type, { size: 44 }),
      h('div',
        h('span.rarity-chip', { class: `rarity-${m.rarity.toLowerCase()}` }, RARITY_LABEL[m.rarity], m.lucky ? ' ✦' : ''),
        h('strong', m.type.name),
        isNew ? h('span.new-badge', 'NEW!') : null,
        h('small', `品質 ${m.quality} / +${formatNumber(m.bonus)}`)));
    under.append(card);
    const dur = 900 + rIdx * 250;
    if (card.animate && !reduced) {
      card.animate([
        { transform: 'translate(-50%, 10px) scale(0.7)', opacity: 0 },
        { transform: 'translate(-50%, 0) scale(1.05)', opacity: 1, offset: 0.15 },
        { transform: 'translate(-50%, 0) scale(1)', opacity: 1, offset: 0.8 },
        { transform: 'translate(-50%, -8px) scale(0.98)', opacity: 0 },
      ], { duration: dur, easing: 'ease-out', fill: 'forwards' });
    }
    later(() => card.remove(), dur);

    doneCount.textContent = session.mochis.length;
    bump(doneCount, { scale: 1.5, reduced });
    doneStrip.append(h('span.done-item', { class: `rarity-${m.rarity.toLowerCase()}`, title: m.type.name }, mochiIcon(m.type, { size: 28 })));
    scoreText.textContent = formatNumber(m.score);
  });

  session.on('turn', (t) => {
    if (t.controller === 'human') {
      turnText.textContent = solo ? `あなたの番: ${ROLE_LABEL[t.role]}!` : `${match.players[t.role].label}: ${ROLE_LABEL[t.role]}!`;
      turnText.className = `turn-text mine ${t.role}`;
    } else {
      turnText.textContent = `${match.players[t.role].label} が${ROLE_LABEL[t.role]}…`;
      turnText.className = `turn-text theirs ${t.role}`;
    }
    for (const b of actionButtons) b.classList.toggle('ready', b.dataset.role === t.role && t.controller === 'human');
  });

  session.on('wait', ({ role }) => {
    app.sfx.wait();
    const btn = actionButtons.find((b) => b.dataset.role === role);
    if (btn) floatText(btn, 'まって!', { x: btn.clientWidth / 2, y: 0, className: 'wait-text', reduced, duration: 450, rise: 14 });
  });

  session.on('finish', (result) => {
    app.sfx.finish();
    for (const b of actionButtons) b.classList.remove('ready');
    showOverlay(h('div.overlay-card.finish', h('p.big-text', 'そこまで!')));
    const record = app.store.recordResult(result, { difficulty: st.difficulty, mode: match.mode });
    app.api.submitScore(result).catch(() => {});
    later(() => app.go(STATES.RESULT, { result, record }), 1300);
  });

  // ---------- 一時停止 ----------
  function showOverlay(content) {
    overlay.replaceChildren(content);
    overlay.hidden = false;
  }

  function togglePause(force) {
    if (session.phase === 'running' || force === true) {
      if (session.phase !== 'running') return;
      session.pause();
      const resume = h('button.btn.primary', { type: 'button', onclick: () => togglePause(), 'data-autofocus': true }, 'つづける');
      showOverlay(h('div.overlay-card',
        h('p.big-text', '一時停止中'),
        resume,
        h('button.btn.ghost', { type: 'button', onclick: () => app.go(STATES.HOME) }, 'やめてホームへ(記録されません)')));
      resume.focus();
    } else if (session.phase === 'paused') {
      overlay.hidden = true;
      overlay.replaceChildren();
      session.resume();
    }
  }

  // ---------- カウントダウン ----------
  const mountedAt = performance.now();
  const countdownEnd = mountedAt + COUNTDOWN.stepMs * COUNTDOWN.steps.length;
  const countdownEl = h('div.countdown', { 'aria-live': 'assertive' });
  stageWrap.append(countdownEl);
  let shownStep = -1;
  turnText.textContent = solo ? `あなたは「${ROLE_LABEL[humanRole]}」! ${solo ? 'Space / タップ' : ''}` : 'F: つく / J: かえす';

  function updateCountdown(now) {
    const step = Math.floor((now - mountedAt) / COUNTDOWN.stepMs);
    if (step === shownStep) return;
    shownStep = step;
    if (step < COUNTDOWN.steps.length) {
      countdownEl.textContent = COUNTDOWN.steps[step];
      app.sfx.countdown(false);
    } else {
      countdownEl.textContent = COUNTDOWN.goText;
      countdownEl.classList.add('go');
      app.sfx.countdown(true);
      later(() => countdownEl.remove(), 600);
      app.go(STATES.PLAYING);
    }
    if (!reduced) countdownEl.animate?.([{ transform: 'scale(1.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }

  // ---------- メインループ ----------
  let raf = 0;
  let prev = performance.now();
  const frame = (realNow) => {
    raf = requestAnimationFrame(frame);
    const dt = realNow - prev;
    prev = realNow;
    if (app.state.current === STATES.COUNTDOWN) {
      updateCountdown(realNow);
      scene.update({ now: realNow, role: 'pound', targetAt: countdownEnd + GAME.leadInMs, startedAt: mountedAt, controller: session.controllers.pound });
    } else if (session.phase !== 'idle') {
      session.update();
      if (session.phase === 'paused') return;
      const now = session.now();
      scene.update({ now, role: session.turns.current, targetAt: session.targetAt, startedAt: session.turnStartedAt, controller: session.controllers[session.turns.current] });
      const remain = session.remainingMs;
      const sec = Math.ceil(remain / 1000);
      if (sec !== lastSecond) {
        lastSecond = sec;
        timeText.textContent = sec;
        if (sec <= 10 && sec > 0) {
          app.sfx.tick();
          timeText.parentElement.classList.add('hurry');
          bump(timeText, { scale: 1.3, reduced });
        }
      }
      timeBar.style.transform = `scaleX(${(remain / GAME.durationMs).toFixed(4)})`;
    }
    fx.update(Math.min(dt, 50));
  };
  raf = requestAnimationFrame(frame);

  return {
    onState(next) {
      if (next === STATES.PLAYING) session.start();
    },
    destroy() {
      cancelAnimationFrame(raf);
      ctrl.abort();
      timers.forEach(clearTimeout);
      timers.clear();
      session.destroy();
      fx.destroy();
    },
  };
}
