// ゲーム画面(COUNTDOWN と PLAYING)。セッションのイベントを、描画・演出・音に振り分ける。
// 1 人プレイ: 自分の役割の一人称視点を 1 つ。2 人プレイ: つく視点とかえす視点を並べる(分割画面)。
import { capsuleIcon } from '../art.js';
import { measureAt } from '../chart.js';
import {
  COMBO_TIERS, COUNTDOWN, GRADE_LABEL, isPerfectOrBetter, KEYS, RARITIES, RARITY_LABEL, RARITY_RULE, RHYTHM, ROLE_LABEL,
} from '../config.js';
import { formatNumber, h, toast } from '../dom.js';
import { bump, floatText, FxLayer } from '../fx.js';
import { BackingTrack } from '../music.js';
import { Stage } from '../scene.js';
import { GameSession } from '../session.js';
import { STATES } from '../state.js';

const tierFor = (combo) => [...COMBO_TIERS].reverse().find((t) => combo >= t.min);
const STICKERS = {
  pound: ['ぺったん!!', 'ドン!!', 'もっちぃ!', 'ズドン!', 'ぺたーん!'],
  flip: ['ぺちっ', 'くるっ', 'もにゅ', 'ぺろん'],
};

export function playScreen(root, app) {
  const ctrl = new AbortController();
  const { signal } = ctrl;
  const st = app.store.settings;
  const reduced = app.reducedMotion;
  const intensity = reduced ? 'low' : st.intensity;
  const wild = intensity === 'max';
  const match = app.state.context.match;
  const solo = match.mode !== 'local'; // 画面 1 つ(CPU と協力 / オンライン)
  const online = match.mode === 'online';
  const net = online ? app.net : null;
  const humanRole = match.humanRole;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
  };

  const session = new GameSession({
    mode: match.mode,
    humanRole,
    difficulty: online ? match.difficulty : st.difficulty,
    isOwned: (id) => app.store.isOwned(id),
    inputOffsetMs: st.inputOffsetMs ?? 0,
    seed: online ? match.seed : null,
  });
  const chart = session.chart;
  const music = new BackingTrack(app.sfx, chart);

  // ---------- DOM ----------
  const timeText = h('strong.hud-time', '60');
  const timeBar = h('div.time-bar-fill');
  const scoreText = h('strong.hud-score', '0');
  const comboText = h('strong.hud-combo', '0');
  const feverFill = h('div.fever-fill');
  const comboBox = h('div.hud-item.combo', h('span.hud-label', 'コンボ'), comboText, h('div.fever-bar', { title: 'FEVER ゲージ' }, feverFill));
  const pauseBtn = h('button.btn.icon-btn.pause-btn', { type: 'button', 'aria-label': '一時停止', onclick: () => togglePause() }, 'Ⅱ');

  const views = solo ? [humanRole] : ['pound', 'flip'];
  const players = {
    pound: { ...match.players.pound },
    flip: { ...match.players.flip },
  };
  const stages = {};
  const wraps = {};
  const fxs = {};
  for (const role of views) {
    const canvas = h('canvas.stage-canvas', { 'aria-label': role === 'pound' ? 'つく側の視点' : 'かえす側の視点', role: 'img' });
    wraps[role] = h('div.stage-wrap', { class: `view-${role}` }, canvas,
      !solo ? h('span.view-label', { class: role }, `${players[role].label}: ${ROLE_LABEL[role]}`) : null);
  }
  const stageRow = h('div.stage-row', { class: solo ? 'single' : 'split' }, views.map((r) => wraps[r]));

  const turnText = h('p.turn-text', '');
  const progressFill = h('div.progress-fill');
  const doneCount = h('strong', '0');
  const doneStrip = h('div.done-strip', { 'aria-label': 'このプレイで作った餅' });
  const overlay = h('div.overlay', { hidden: true });
  const countdownEl = h('div.countdown', { 'aria-live': 'assertive' });

  const poundButton = views.includes('pound') && (!solo || humanRole === 'pound')
    ? h('button.btn.action-btn.pound', { type: 'button', 'data-silent': true, 'aria-label': 'つく(Space / F)' },
      h('span.action-label', 'つく'), h('small', solo ? 'Space / タップ' : 'F / Space'))
    : null;

  const under = h('section.under',
    turnText,
    h('div.progress-row',
      h('span.hud-label', '完成度'),
      h('div.progress', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, progressFill),
      h('span.done-count', '完成 ', doneCount, ' 個')),
    doneStrip);

  const view = h('main.screen.play', { class: `${solo ? 'solo' : 'local'} intensity-${intensity}` },
    h('header.hud',
      h('div.hud-item.time', h('span.hud-label', 'のこり'), timeText, h('div.time-bar', timeBar)),
      h('div.hud-item.score', h('span.hud-label', 'スコア'), scoreText),
      comboBox,
      pauseBtn),
    stageRow,
    under,
    poundButton && solo
      ? h('div.actions', poundButton)
      : h('div.actions', poundButton, h('p.flip-hint', '○ が光ったら長押しで押さえて、そのまま次の ○ へなぞる(キーなら J)')),
    overlay);
  root.append(view);
  (wraps.flip ?? wraps.pound).append(countdownEl);

  for (const role of views) {
    stages[role] = new Stage(wraps[role].querySelector('canvas'), {
      view: role, players, intensity, reduced, mine: !solo || role === humanRole,
    });
    fxs[role] = new FxLayer(wraps[role], { reduced, shake: st.shake && intensity !== 'low' });
  }
  const allStages = Object.values(stages);
  const mainRole = solo ? humanRole : 'flip';

  // ---------- 入力 ----------
  const isPlaying = () => app.state.current === STATES.PLAYING && session.phase === 'running';

  function pressPound(timeStamp) {
    if (!isPlaying()) return;
    if (poundButton) {
      poundButton.classList.remove('pressed');
      void poundButton.offsetWidth;
      poundButton.classList.add('pressed');
    }
    session.tap('pound', timeStamp);
  }

  if (poundButton) {
    poundButton.addEventListener('pointerdown', (e) => { e.preventDefault(); pressPound(e.timeStamp); }, { signal });
    poundButton.addEventListener('click', (e) => e.preventDefault(), { signal });
  }
  if (wraps.pound && (!solo || humanRole === 'pound')) {
    wraps.pound.addEventListener('pointerdown', (e) => { e.preventDefault(); pressPound(e.timeStamp); }, { signal });
  }

  // かえす: 長押しで ○ をつなぐ
  if (stages.flip && (!solo || humanRole === 'flip')) {
    const stage = stages.flip;
    const { canvas } = stage;
    let activePointer = null;
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!isPlaying() || activePointer !== null) return;
      activePointer = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* 取得できなくても長押しは続けられる */ }
      const pos = stage.toMochi(e.clientX, e.clientY);
      stage.setPointer(pos);
      session.flipDown(pos, e.timeStamp);
      net?.sendHand(pos, true);
    }, { signal });
    canvas.addEventListener('pointermove', (e) => {
      stage.setPointer(stage.toMochi(e.clientX, e.clientY));
      if (e.pointerId !== activePointer || !isPlaying()) return;
      // 速いなぞりでも ○ を取りこぼさないよう、間の座標も渡す
      const list = e.getCoalescedEvents?.() ?? [];
      for (const ce of list.length ? list : [e]) session.flipMove(stage.toMochi(ce.clientX, ce.clientY), ce.timeStamp);
      net?.sendHand(stage.toMochi(e.clientX, e.clientY), true);
    }, { signal });
    const end = (e) => {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      session.flipUp();
      net?.sendHand(stage.toMochi(e.clientX, e.clientY), false);
    };
    canvas.addEventListener('pointerup', end, { signal });
    canvas.addEventListener('pointercancel', end, { signal });
    canvas.addEventListener('pointerleave', () => { if (activePointer === null) stage.setPointer(null); }, { signal });
  }

  window.addEventListener('keydown', (e) => {
    if (KEYS.pause.includes(e.code)) {
      e.preventDefault();
      togglePause();
      return;
    }
    if (e.repeat) return;
    let role = null;
    if (solo) {
      if (KEYS.solo.includes(e.code) || KEYS.pound.includes(e.code) || KEYS.flip.includes(e.code)) role = humanRole;
    } else if (KEYS.pound.includes(e.code)) role = 'pound';
    else if (KEYS.flip.includes(e.code)) role = 'flip';
    if (!role) return;
    e.preventDefault();
    if (!isPlaying()) return;
    if (role === 'pound') pressPound(e.timeStamp);
    else session.tap('flip', e.timeStamp);
  }, { signal });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.phase === 'running' && !online) togglePause();
  }, { signal });

  // ---------- セッションのイベント ----------
  let lastTier = COMBO_TIERS[0];
  let lastSecond = -1;

  const spotFor = (note) => {
    const role = views.includes(note.role) ? note.role : mainRole;
    const stage = stages[role];
    if (note.role === 'flip' && note.pos) return { role, ...stage.toPx(note.pos) };
    const p = stage.mochiTop;
    return { role, x: p.x, y: p.y };
  };

  session.on('note', (a) => {
    if (net && a.human) net.sendNote(a.note.id, a.grade, a.delta, a.chain);
    const now = session.now();
    for (const sg of allStages) sg.onNote(a, now);
    if (a.grade !== 'MISS') {
      if (a.note.role === 'pound') app.sfx.pound(a.grade); else app.sfx.flip(a.grade);
    }
    app.sfx.grade(a.grade, a.combo, a.human ? a.perfectStreak : 0);

    const spot = spotFor(a.note);
    const wrap = wraps[spot.role];
    const fx = fxs[spot.role];
    floatText(wrap, GRADE_LABEL[a.grade], {
      x: spot.x, y: spot.y - 30, className: `judge judge-${a.grade.toLowerCase()} ${a.human ? '' : 'judge-cpu'}`, reduced, duration: a.grade === 'CRITICAL' ? 820 : 620,
    });
    // PERFECT 以上の連続: 10 回ごとに節目
    if (a.human && a.perfectStreak > 0 && a.perfectStreak % 10 === 0) {
      app.sfx.streak(a.perfectStreak);
      const w = wraps[mainRole];
      floatText(w, `PERFECT×${a.perfectStreak} 連続!!`, { x: w.clientWidth / 2, y: 110, className: 'tier-banner streak', reduced, duration: 1000, rise: 10 });
    }
    if (a.human && !isPerfectOrBetter(a.grade) && a.grade !== 'MISS' && (a.early || a.late)) {
      floatText(wrap, a.early ? 'はやい' : 'おそい', { x: spot.x, y: spot.y + 2, className: 'judge-sub', reduced, duration: 520 });
    }

    if (a.grade !== 'MISS') {
      const strong = isPerfectOrBetter(a.grade);
      const critical = a.grade === 'CRITICAL';
      const pound = a.note.role === 'pound';
      if (critical) {
        fx.burst(spot.x, spot.y, { kind: 'rainbow', count: 36, speed: 9, shape: 'star', size: 8, gravity: 0.04, life: 750 });
        if (a.human && wild) {
          const c = floatText(wrap, ['会心!!', 'キマった!!', '神!!', '完璧!!'][Math.floor(Math.random() * 4)], { x: spot.x + (Math.random() - 0.5) * 120, y: spot.y - 90, className: 'sticker critical', reduced, duration: 800, rise: 30 });
          c.style.setProperty('--rot', `${(Math.random() - 0.5) * 30}deg`);
        }
      }
      fx.burst(spot.x, spot.y + 10, { kind: a.fever ? 'rainbow' : pound ? 'pound' : 'flip', count: pound ? (strong ? 22 : 12) : 10, speed: pound ? 6 : 4, shape: strong ? 'star' : 'dot', size: 5 });
      if (pound || critical) fx.shake(wrap, critical ? 13 : strong ? 9 : a.grade === 'GREAT' ? 5 : 3);
      if (wild && a.human && Math.random() < (a.fever ? 0.7 : 0.35)) {
        const list = STICKERS[a.note.role];
        const sticker = floatText(wrap, list[Math.floor(Math.random() * list.length)], {
          x: spot.x + (Math.random() - 0.5) * wrap.clientWidth * 0.6, y: spot.y - 40 - Math.random() * 60, className: 'sticker', reduced, duration: 700, rise: 30,
        });
        sticker.style.setProperty('--rot', `${(Math.random() - 0.5) * 40}deg`);
        sticker.style.setProperty('--hue', `${[355, 45, 145, 340, 30][Math.floor(Math.random() * 5)]}`);
      }
      if (a.gained) {
        const box = scoreText.parentElement;
        floatText(box, `+${formatNumber(a.gained)}`, { x: box.clientWidth - 34, y: 18, className: 'gain', reduced, duration: 600, rise: 14 });
      }
    } else {
      fx.shake(wrap, 3);
      flashMiss();
    }
    if (a.goldenHit) {
      app.sfx.golden();
      fx.burst(spot.x, spot.y, { kind: 'spark', count: 30, speed: 7, shape: 'star', size: 7, gravity: 0.05, life: 800 });
      floatText(wrap, `GOLD!! +${RHYTHM.goldenBonus}`, { x: spot.x, y: spot.y - 64, className: 'sticker gold', reduced, duration: 900, rise: 24 });
    }
    if (a.chain) {
      app.sfx.chain(a.note.count);
      floatText(wrap, `一筆!! +${a.chain}`, { x: spot.x, y: spot.y - 64, className: 'sticker chain', reduced, duration: 900, rise: 24 });
    }

    scoreText.textContent = formatNumber(a.score);
    if (a.gained) bump(scoreText, { scale: 1.12, reduced });
    setCombo(a.combo);
    progressFill.style.width = `${Math.min(100, a.progress * 100)}%`;
  });

  function flashMiss() {
    view.classList.remove('missed');
    void view.offsetWidth;
    view.classList.add('missed');
  }

  function setCombo(combo) {
    comboText.textContent = combo;
    if (combo > 0) bump(comboText, { scale: 1.2 + Math.min(combo, 50) / 150, reduced });
    feverFill.style.width = `${Math.min(100, (combo / RHYTHM.feverCombo) * 100)}%`;
    const tier = tierFor(combo);
    if (tier === lastTier) return;
    view.classList.remove(lastTier.className);
    view.classList.add(tier.className);
    const w = wraps[mainRole];
    if (tier.min > lastTier.min && tier.name) {
      app.sfx.comboMilestone(COMBO_TIERS.indexOf(tier));
      floatText(w, `${tier.min} COMBO ${tier.name}`, { x: w.clientWidth / 2, y: 74, className: 'tier-banner', reduced, duration: 1100, rise: 8 });
    } else if (tier.min < lastTier.min && lastTier.min >= 8) {
      floatText(w, 'コンボがとぎれた…', { x: w.clientWidth / 2, y: 74, className: 'tier-banner broken', reduced, duration: 800, rise: 6 });
    }
    lastTier = tier;
  }

  session.on('oops', ({ role, remote }) => {
    if (net && !remote) net.sendOops();
    app.sfx.oops();
    const r = views.includes(role) ? role : mainRole;
    const p = stages[r].mochiTop;
    floatText(wraps[r], remote ? 'あいてがおてつき!' : 'おてつき! 休符だよ', { x: p.x, y: p.y - 30, className: 'judge judge-miss oops', reduced, duration: 650 });
    setCombo(0);
    flashMiss();
  });

  session.on('wait', ({ role }) => {
    app.sfx.wait();
    const r = views.includes(role) ? role : mainRole;
    const p = stages[r].mochiTop;
    floatText(wraps[r], 'まって! あいての番', { x: p.x, y: p.y + 20, className: 'wait-text', reduced, duration: 450, rise: 10 });
  });

  session.on('fever', ({ on }) => {
    music.fever = on;
    view.classList.toggle('fever', on);
    if (on) {
      app.sfx.feverOn();
      const w = wraps[mainRole];
      floatText(w, 'FEVER!!', { x: w.clientWidth / 2, y: w.clientHeight / 2, className: 'fever-text', reduced, duration: 1000, rise: 0 });
    }
  });

  session.on('mochi', (m) => {
    const now = session.now();
    for (const sg of allStages) sg.onMochi(m, now);
    progressFill.style.width = '0%';
    const rIdx = RARITIES.indexOf(m.rarity);
    app.sfx.complete(rIdx);
    app.sfx.rattle(0.6 + rIdx * 0.2);
    const p = stages[mainRole].mochiTop;
    fxs[mainRole].burst(p.x, p.y, { kind: rIdx >= 4 ? 'rainbow' : rIdx >= 2 ? 'spark' : 'rice', count: 16 + rIdx * 12, speed: 6 + rIdx, shape: rIdx >= 2 ? 'star' : 'dot', size: 5 + rIdx });

    // あと少しで上の段階だった(ニアミス)
    const nextR = RARITIES[rIdx + 1];
    const gap = nextR ? Math.ceil(RARITY_RULE.thresholds[nextR] - m.craftScore) : 0;
    const near = nextR && gap > 0 && gap <= 6 ? h('small.near', `あと ${gap} で${RARITY_LABEL[nextR]}!`) : null;

    // ガチャ風: 中身はリザルトで開ける。カプセルの色と言葉でレアリティだけほのめかす
    const hints = ['カプセル GET!', 'カプセル GET! ちょっと光ってる…?', 'カプセル GET!! 光ってる!', 'カプセル GET!!! 金色の予感!!', '虹色カプセル!? 確定演出!!!'];
    const card = h('div.mochi-pop.capsule-pop', { class: `rarity-${m.rarity.toLowerCase()}` },
      capsuleIcon(m.rarity, { size: 46 }),
      h('div',
        h('strong', hints[rIdx]),
        h('small', `品質 ${m.quality} / +${formatNumber(m.bonus)} ・ 中身はリザルトで`),
        near));
    under.append(card);
    const dur = 1000 + rIdx * 250;
    if (card.animate && !reduced) {
      card.animate([
        { transform: 'translate(-50%, 10px) scale(0.6) rotate(-6deg)', opacity: 0 },
        { transform: 'translate(-50%, 0) scale(1.1) rotate(2deg)', opacity: 1, offset: 0.15 },
        { transform: 'translate(-50%, 0) scale(1) rotate(0)', opacity: 1, offset: 0.8 },
        { transform: 'translate(-50%, -8px) scale(0.98)', opacity: 0 },
      ], { duration: dur, easing: 'ease-out', fill: 'forwards' });
    }
    later(() => card.remove(), dur);

    doneCount.textContent = session.mochis.length;
    bump(doneCount, { scale: 1.5, reduced });
    doneStrip.append(h('span.done-item', { class: `rarity-${m.rarity.toLowerCase()}`, title: 'カプセル' }, capsuleIcon(m.rarity, { size: 28 })));
    scoreText.textContent = formatNumber(m.score);
  });

  // ---------- オンラインの相方 ----------
  const netOffs = [];
  const partnerGone = () => {
    if (!session.partnerConnected) return;
    session.partnerLeft();
  };
  if (net) {
    netOffs.push(
      net.on('note', (m) => session.applyRemote(m)),
      net.on('oops', () => session.applyRemoteOops()),
      net.on('hand', (m) => session.setRemoteHand({ x: m.x, y: m.y }, m.down)),
      net.on('partner_left', partnerGone),
      net.on('close', partnerGone),
    );
    if (match.partnerGone || net.state !== 'open') later(partnerGone, 0);
  }
  session.on('partner-left', () => {
    toast('あいてとの接続が切れました。ここからは CPU が代わりにやります');
    const other = humanRole === 'pound' ? 'flip' : 'pound';
    players[other].label = `${players[other].label}→CPU`;
  });

  session.on('finish', (result) => {
    net?.done();
    app.sfx.finish();
    showOverlay(h('div.overlay-card.finish', h('p.big-text', 'そこまで!')));
    const record = app.store.recordResult(result, { difficulty: online ? match.difficulty : st.difficulty, mode: match.mode, role: humanRole });
    app.api.submitScore(result).catch(() => {});
    later(() => app.go(STATES.RESULT, { result, record }), 900);
  });

  // ---------- 一時停止 ----------
  function showOverlay(content) {
    overlay.replaceChildren(content);
    overlay.hidden = false;
  }

  function togglePause() {
    if (online) {
      toast('オンライン中は一時停止できません');
      return;
    }
    if (session.phase === 'running') {
      session.pause();
      const resume = h('button.btn.primary', { type: 'button', onclick: () => togglePause() }, 'つづける');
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

  // ---------- 手番の表示 ----------
  let lastMeasure = -1;
  function updateTurn(now) {
    const m = measureAt(chart, now);
    if (!m || m.index === lastMeasure) return m;
    lastMeasure = m.index;
    let text = '';
    let cls = 'turn-text';
    if (m.kind === 'count') {
      text = solo ? `あなたは「${ROLE_LABEL[humanRole]}」担当!` : '左: つく(F / Space) / 右: かえす(マウスで ○ をなぞる)';
    } else if (m.kind === 'rest') {
      text = '休み! 次にそなえて…';
      cls += ' rest';
    } else {
      const ctrlBy = session.controllers[m.kind];
      const name = players[m.kind].label;
      if (ctrlBy === 'human') {
        text = m.kind === 'flip' ? `${solo ? 'あなた' : name}: ○ を順に長押しでつなげ!` : `${solo ? 'あなた' : name}: さっきのリズムをまねてつけ!`;
        cls += ` mine ${m.kind}`;
      } else {
        text = m.kind === 'flip' ? `${name} がかえす… リズムを覚えて!` : `${name} がまねしてつく…`;
        cls += ` theirs ${m.kind}`;
      }
    }
    turnText.textContent = text;
    turnText.className = cls;
    poundButton?.classList.toggle('ready', m.kind === 'pound');
    return m;
  }

  // ---------- メインループ ----------
  let raf = 0;
  let prev = performance.now();
  let countStep = -1;
  const frame = (realNow) => {
    raf = requestAnimationFrame(frame);
    const dt = realNow - prev;
    prev = realNow;
    session.update();
    if (session.phase === 'paused') return;
    const now = session.now();
    music.update(now);

    // カウントイン(最初の小節): 拍ごとに 3, 2, 1, ぺったん!
    if (now < chart.playStart) {
      const step = Math.floor(now / chart.beatMs);
      if (step !== countStep && step < COUNTDOWN.texts.length) {
        countStep = step;
        countdownEl.textContent = COUNTDOWN.texts[step];
        countdownEl.classList.toggle('go', step === COUNTDOWN.texts.length - 1);
        if (!reduced) countdownEl.animate?.([{ transform: 'scale(1.8) rotate(-8deg)', opacity: 0 }, { transform: 'scale(1) rotate(0)', opacity: 1 }], { duration: 200, easing: 'ease-out' });
      }
    } else if (app.state.current === STATES.COUNTDOWN) {
      countdownEl.remove();
      app.go(STATES.PLAYING);
    }

    const m = updateTurn(now);
    const drawState = {
      now, chart, measure: m, resultOf: (id) => session.resultOf(id), fever: session.fever, combo: session.board.combo,
      drag: session.drag, cpuHand: session.controllers.flip === 'remote' ? session.remoteHand : session.cpuHand, controllers: session.controllers,
    };
    for (const sg of allStages) sg.draw(drawState);

    const remain = session.remainingMs;
    const sec = Math.ceil(remain / 1000);
    if (sec !== lastSecond) {
      lastSecond = sec;
      timeText.textContent = sec;
      if (sec <= 10 && sec > 0) {
        timeText.parentElement.classList.add('hurry');
        bump(timeText, { scale: 1.3, reduced });
      }
    }
    timeBar.style.transform = `scaleX(${(remain / chart.endAt).toFixed(4)})`;
    for (const fx of Object.values(fxs)) fx.update(Math.min(dt, 50));
  };

  session.start();
  raf = requestAnimationFrame(frame);
  // 検証用: コンソールから進行状態を見られるようにする(ゲームの動作には使わない)
  app.debug = { session, stages };

  return {
    destroy() {
      app.debug = null;
      netOffs.forEach((off) => off());
      if (online) {
        // 再戦はロビーからやり直すので、接続はここで閉じる
        app.net?.close();
        app.net = null;
      }
      cancelAnimationFrame(raf);
      ctrl.abort();
      timers.forEach(clearTimeout);
      timers.clear();
      session.destroy();
      for (const sg of allStages) sg.destroy();
      for (const fx of Object.values(fxs)) fx.destroy();
    },
  };
}
