// ============================================================
// main.js … 全体をまとめるファイル
// 画面の切りかえ、操作、記録の保存、毎回の計算と絵の順番を受け持つ
//
// 画面の種類： title（タイトル） how（遊び方） count（3・2・1） race（走行中）
//              pause（一時停止） goal（ゴール直後） result（結果）
// ============================================================
(function () {
  'use strict';
  const { LIST, LAPS, LAP_COLORS, build } = Course, { RULE } = Race;
  const $ = id => document.getElementById(id);
  const courses = LIST.map(build), draw = Draw.create($('view'));

  // 評価の目安（秒）。自動運転で何回も走らせた結果から決めた
  const RANK = { c1: [66, 72, 80], c2: [72, 80, 88], c3: [78, 88, 97] };
  const rankOf = (id, t) => 'SABC'[RANK[id].filter(v => t > v).length];

  // ---------- 記録の保存（遊んだスマホやパソコンの中だけ） ----------
  const KEY = 'afterlap-v1';
  let save = { best: {}, sound: true, course: 'c1', seen: false };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* 保存できない時はそのまま遊ぶ */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 同上 */ } };

  // ---------- 今の状態 ----------
  let screen = 'title', pick = Math.max(0, LIST.findIndex(c => c.id === save.course));
  let race, pilot = null, prev = { x: 0, y: 0, head: 0 }, left = 0, last = 0;
  let count = 0, countShown = '', goalWait = 0, tipTimer = 0;
  let tape = [], splits = [], tapeWait = 0;   // tape＝走った場所の記録、splits＝とちゅうのタイム
  const SPLIT = 8;                            // 1周を8つに分けて、ベストと比べる
  const pressing = new Set();                 // 今おしている指やキー

  const fmt = t => { const c = Math.floor(t * 100 + 1e-6); return Math.floor(c / 6000) + ':' + String(Math.floor(c / 100) % 60).padStart(2, '0') + '.' + String(c % 100).padStart(2, '0'); };
  const signed = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);

  function show(name) { screen = name; document.body.dataset.screen = name; }

  // コースを画面のどこに置くか。タイトルと結果では右側に置く
  function layout() {
    const w = innerWidth, h = innerHeight, side = ['title', 'how', 'result'].includes(screen);
    const bar = Math.max(44, Math.min(64, h * .1)); document.documentElement.style.setProperty('--hud', bar + 'px');
    const panel = $(screen === 'result' ? 'result' : 'title').offsetWidth || Math.min(400, w * .46);
    draw.layout(race.course, side ? { left: panel + 24, right: 16, top: 16, bottom: 16 } : { left: 8, right: 8, top: bar, bottom: 8 });
    draw.redraw(race);
  }

  // ---------- 画面ごとの始まり ----------
  function demo() {        // タイトルの後ろで走る、自動運転
    race = Race.create(courses[pick]); pilot = Autopilot.create({ ahead: .5, delay: 6, miss: .05, dead: .06, aim: (r, i) => r.lines.length ? r.lines[0].off[i] : r.course.dir[i] * 14 });
    race.speed = RULE.base; ready();
  }
  function ready() { prev = { x: race.x, y: race.y, head: race.head }; left = 0; draw.clear(); layout(); }
  function toTitle() { Sound.music(false); Sound.drive(0, 0, false); show('title'); listCourses(); demo(); }
  function start() {
    Sound.wake(); Sound.music(false); pilot = null; pressing.clear(); if (document.activeElement) document.activeElement.blur();
    race = Race.create(courses[pick]); tape = []; splits = []; tapeWait = 0;
    show('count'); ready(); pips(); $('h-diff').textContent = ''; $('h-time').textContent = fmt(0); $('h-speed').textContent = '0';
    begin(3); if (!save.seen) tip('画面をおしている間だけ、三角の向きに曲がる', 9);
  }
  function begin(sec) { count = sec; countShown = ''; show('count'); }
  function pause() { if (screen !== 'race' && screen !== 'count') return; pressing.clear(); Sound.music(false); Sound.drive(0, 0, false); show('pause'); }
  function resume() { Sound.wake(); pressing.clear(); if (document.activeElement) document.activeElement.blur(); begin(race.time > 0 ? 2 : 3); }

  function tip(text, sec) { $('tip').textContent = text; $('tip').classList.add('on'); clearTimeout(tipTimer); tipTimer = setTimeout(() => $('tip').classList.remove('on'), sec * 1000); }
  function pips() { $('h-lap').textContent = race.lap + 1; $('h-pips').innerHTML = LAP_COLORS.map((c, i) => `<i style="${i <= race.lap ? 'background:' + c : ''}"></i>`).join(''); }

  // ---------- 出来事に合わせて、音や表示を変える ----------
  function happen(e) {
    draw.happen(e, race);
    if (pilot) { if (e.type === 'lap') draw.redraw(race); return; }
    if (e.type === 'ride') Sound.hit('ride', e.count);
    if (e.type === 'cross') Sound.hit('cross');
    if (e.type === 'wall') Sound.hit('wall');
    if (e.type === 'lap') {
      Sound.hit('lap'); Sound.music(true, race.lap); draw.redraw(race); pips();
      if (!save.seen && race.lap === 1) tip('さっき走った線に重なると加速、横切ると減速', 6);
      else if (!save.seen && race.lap === 2) tip('線が重なっている所ほど、速くなる', 5);
      else if (race.lap === LAPS - 1) tip('最後の1周', 2);
    }
    if (e.type === 'finish') { Sound.hit('finish'); Sound.music(false); Sound.drive(0, 0, false); draw.redraw(race); $('count').textContent = 'GOAL'; goalWait = 1.3; show('goal'); }
  }

  // とちゅうのタイムと、走った場所を記録する
  function log() {
    const done = race.done ? LAPS * SPLIT : Math.floor((race.lap + race.i / race.course.N) * SPLIT);
    const best = save.best[race.course.id];
    while (splits.length < done) {
      splits.push(Math.round(race.time * 1000) / 1000);
      if (best && splits.length < LAPS * SPLIT) { const d = race.time - best.splits[splits.length - 1], el = $('h-diff'); el.textContent = signed(d); el.className = 'diff ' + (d < 0 ? 'good' : 'bad'); }
    }
    if (race.time >= tapeWait) { tape.push(Math.round(race.x), Math.round(race.y), Math.round(race.head * 100)); tapeWait += .1; }
  }
  // ベスト記録の自分（白いふちの車）が今いる場所
  function ghost() {
    const b = !pilot && save.best[race.course.id]; if (!b || race.time <= 0) return null;
    const p = race.time / .1, i = Math.floor(p) * 3, f = p % 1, T = b.tape; if (i + 5 >= T.length) return null;
    return [T[i] + (T[i + 3] - T[i]) * f, T[i + 1] + (T[i + 4] - T[i + 1]) * f, T[i + 2] / 100 + Race.wrap((T[i + 5] - T[i + 2]) / 100) * f];
  }

  function result() {
    const c = race.course, t = race.time, old = save.best[c.id], isNew = !old || t < old.time;
    $('r-course').textContent = c.name; $('r-time').textContent = fmt(t); $('r-rank').textContent = rankOf(c.id, t); $('r-new').hidden = !isNew;
    const d = $('r-diff'), next = RANK[c.id].filter(v => t > v).pop();
    d.textContent = old ? 'これまでのベスト ' + fmt(old.time) + '（' + signed(t - old.time) + '）' : '最初の記録'; d.className = 'rdiff ' + (old ? (t < old.time ? 'good' : 'bad') : '');
    const max = Math.max(...race.lapTimes);
    $('r-laps').innerHTML = race.lapTimes.map((v, i) => `<li><span>${i + 1}</span><i style="background:${LAP_COLORS[i]};width:${(v / max * 100).toFixed(1)}%"></i><span>${v.toFixed(2)}</span></li>`).join('');
    $('r-stats').textContent = `線に乗った時間 ${race.stats.ride.toFixed(1)}秒　横切った ${race.stats.cross}回` + (next ? `　次の評価まで あと${(t - next).toFixed(2)}秒` : '');
    if (isNew) save.best[c.id] = { time: t, laps: race.lapTimes, splits, tape };
    save.seen = true; store(); show('result'); draw.clear(); layout();
  }

  // ---------- コース選び ----------
  function listCourses() {
    $('courses').innerHTML = courses.map((c, i) => { const b = save.best[c.id]; return `<button type="button" role="radio" data-i="${i}" aria-checked="${i === pick}" tabindex="${i === pick ? 0 : -1}">${Draw.thumb(c)}<span><b>${c.name}</b><small>${c.note}</small></span><span class="best">${b ? `<i>${rankOf(c.id, b.time)}</i>${fmt(b.time)}` : '記録なし'}</span></button>`; }).join('');
  }
  function choose(i, focus) { pick = i; save.course = LIST[i].id; store(); listCourses(); demo(); if (focus) $('courses').children[i].focus(); }
  $('courses').addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(+b.dataset.i, true); });
  $('courses').addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); choose((pick + d + LIST.length) % LIST.length, true); } });

  // ---------- ボタン ----------
  const on = (id, f) => $(id).addEventListener('click', f);
  on('b-start', start); on('b-again', start); on('b-retry', start); on('b-title', toTitle); on('b-quit', toTitle); on('b-resume', resume); on('b-pause', pause);
  on('b-how', () => { show('how'); $('b-how-close').focus(); }); on('b-how-close', () => { show('title'); $('b-how').focus(); });
  function soundLabel() { $('b-sound').textContent = save.sound ? '音 オン' : '音 オフ'; $('b-sound').setAttribute('aria-pressed', save.sound); }
  on('b-sound', () => { save.sound = !save.sound; Sound.set(save.sound); store(); soundLabel(); });
  // 全画面。使えるブラウザの時だけボタンを出す
  if (document.fullscreenEnabled) {
    $('b-full').hidden = false;
    on('b-full', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await window.screen.orientation.lock('landscape'); } } catch (e) { /* 向きを固定できないスマホもある */ } });
  }

  // ---------- 操作（タッチ・マウス・キー） ----------
  addEventListener('pointerdown', e => { if (e.target.closest('button') || e.button > 0) return; Sound.wake(); if (screen === 'race' || screen === 'count') pressing.add('p' + e.pointerId); });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => pressing.delete('p' + e.pointerId));
  addEventListener('keydown', e => {
    const run = screen === 'race' || screen === 'count';
    if (e.code === 'Escape' || e.code === 'KeyP') { if (run) pause(); else if (screen === 'pause') resume(); else if (screen === 'how') show('title'); return; }
    if (e.code === 'KeyR' && !e.repeat && (run || screen === 'result')) return start();
    if (run && ['Space', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) { e.preventDefault(); pressing.add(e.code); }
  });
  addEventListener('keyup', e => pressing.delete(e.code));
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', () => { layout(); if (matchMedia('(orientation:portrait) and (max-width:700px)').matches) pause(); });

  // ---------- 毎回の処理 ----------
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    const moving = screen === 'race' || (pilot && (screen === 'title' || screen === 'how'));

    if (screen === 'count') {
      count -= dt; const text = count > 0 ? String(Math.ceil(count)) : '';
      if (text !== countShown) { countShown = text; $('count').textContent = text; if (text) Sound.hit('count'); }
      if (count <= 0) { Sound.hit('go'); Sound.music(true, race.lap); last = now; show('race'); }
    }
    if (screen === 'goal' && (goalWait -= dt) <= 0) result();

    if (moving) {
      left += dt;
      while (left >= RULE.dt && !race.done) {    // 決まった細かさで計算するので、どのスマホやパソコンでも同じ速さになる
        prev.x = race.x; prev.y = race.y; prev.head = race.head; left -= RULE.dt;
        Race.step(race, pilot ? pilot(race) : pressing.size > 0);
        if (!pilot) log();
        while (race.events.length) happen(race.events.shift());
      }
      if (pilot && race.done) demo();
    }
    if (screen === 'race') {
      $('h-time').textContent = fmt(race.time); $('h-speed').textContent = Math.round(race.speed * .75);
      Sound.drive(race.speed, Math.abs(Race.wrap(race.head - race.move)), true);
    }
    const running = moving || screen === 'goal';
    draw.frame(race, running ? dt : 0, { mix: moving ? Math.min(1, left / RULE.dt) : 1, prev, ghost: ['race', 'count', 'pause'].includes(screen) ? ghost() : null, arrow: !pilot });
  }

  Draw.logo($('logo')); soundLabel(); Sound.set(save.sound); listCourses(); demo(); requestAnimationFrame(loop);
})();
