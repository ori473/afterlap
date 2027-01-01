// ============================================================
// main.js … 全体をまとめるファイル
// 画面の切りかえ、操作、記録の保存、毎回の計算と絵の順番を受け持つ
//
// 画面の種類： title（タイトル） how（遊び方） count（3・2・1） race（走行中）
//              draw（コースをかく） pause（一時停止） goal（ゴール直後） result（結果）
// ============================================================
(function () {
  'use strict';
  const VERSION = '1.4.0';                    // 中身を変えたら、この数字も変える（アプリはこれで新しいかを見分ける）
  const { LIST, LAPS, LAP_COLORS } = Course, { RULE, LEVELS } = Race;
  const APP = /AfterlapApp/.test(navigator.userAgent);   // Androidアプリの中で動いているか（アプリは初めから全画面）
  const $ = id => document.getElementById(id);
  const draw = Draw.create($('view'));

  // 評価の目安（秒）。自動運転で何回も走らせた結果から決めた
  // ランダムなコースは長さから決める（調べると、タイムは長さでほぼ決まった）
  const RANK = {
    easy: { c1: [79, 83, 90], c2: [85, 89, 98], c3: [91, 99, 107], random: [25.6, 0.5, 5, 12] },
    normal: { c1: [64, 69, 76], c2: [69, 74, 83], c3: [75, 85, 93], random: [21, 0.2, 4.2, 10.2] },
    hard: { c1: [56, 60, 67], c2: [60, 64, 72], c3: [66, 73, 80], random: [18, 1.6, 4.6, 10.6] }
  };
  const goals = c => { if (c.goals) return c.goals[save.level];       // 自分でかいたコースは、保存する時に調べてある
     const k = RANK[save.level], [per, ...plus] = k.random; return k[c.id] || plus.map(v => Math.round(per * c.length / 1000 + v)); };
  const rankOf = (c, t) => 'SABC'[goals(c).filter(v => t > v).length];

  // ---------- 記録の保存（遊んだスマホやパソコンの中だけ） ----------
  // best＝コースごとの記録、favs＝お気に入りのコース、random＝今のランダムなコース
  // mine＝自分でかいたコース、made＝今までにかいた数（名前と番号に使う）
  // level＝難易度。記録はコースと難易度の組み合わせごとに残す（例：「c1:normal」）
  const KEY = 'afterlap-v3', FAV_MAX = 30;
  let save = { best: {}, favs: [], mine: [], made: 0, random: null, sound: true, course: 'c1', level: 'normal', seen: false };
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };   // 読めない時はそのまま遊ぶ
  const old = read('afterlap-v2');
  // ルールが変わってタイムを比べられないので、前の版（v2）からはお気に入りと音の設定だけを引きつぐ
  Object.assign(save, old && { favs: old.favs || [], random: old.random || null, sound: old.sound }, read(KEY));
  if (!LEVELS[save.level]) save.level = 'normal';
  const bestKey = id => id + ':' + save.level;
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 保存できない時は、そのまま遊ぶ */ } };

  // ---------- コースの一覧 ----------
  const newRandom = () => { save.random = Course.random(Math.floor(Math.random() * 36 ** 4)); };
  if (!save.random) newRandom();
  const isMine = id => save.mine.some(d => d.id === id);
  const isFav = id => save.favs.some(d => d.id === id);
  if (isFav(save.random.id)) newRandom();
  // 選べるコース：決まった3つ、ランダム、お気に入り、自分でかいたコース
  const menu = () => [...LIST, ...(isFav(save.random.id) ? [] : [save.random]), ...save.favs, ...save.mine];
  const built = {};                           // 一度作ったコースは、とっておいて使い回す
  const courseOf = id => built[id] || (built[id] = Course.build(menu().find(d => d.id === id)));
  // もう選べなくなったランダムコースの記録は消す
  function tidy() { const ids = menu().map(d => d.id); for (const k of Object.keys(save.best)) if (!ids.includes(k.split(':')[0])) delete save.best[k]; if (!ids.includes(pick)) pick = 'c1'; }

  // ---------- 今の状態 ----------
  let screen = 'title', pick = menu().some(d => d.id === save.course) ? save.course : 'c1';   // pick＝選んでいるコース
  let race, pilot = null, prev = { x: 0, y: 0, head: 0 }, left = 0, last = 0;
  let count = 0, countShown = '', goalWait = 0, tipTimer = 0;
  let tape = [], splits = [], tapeWait = 0;   // tape＝走った場所の記録、splits＝とちゅうのタイム
  const SPLIT = 8;                            // 1周を8つに分けて、ベストと比べる
  const pressing = new Map();                 // 今おしている指やキーと、その向き（-1＝左、1＝右）
  const steer = () => { let v = 0; for (const s of pressing.values()) v = s; return v; };   // 後からおしたほうに曲がる

  const fmt = t => { const c = Math.floor(t * 100 + 1e-6); return Math.floor(c / 6000) + ':' + String(Math.floor(c / 100) % 60).padStart(2, '0') + '.' + String(c % 100).padStart(2, '0'); };
  const signed = d => (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);

  function show(name) { screen = name; document.body.dataset.screen = name; }

  // コースを画面のどこに置くか。タイトルと結果では右側に置く
  function layout() {
    if (!race) return;                        // まだ準備中
    const w = innerWidth, h = innerHeight, side = ['title', 'how', 'result', 'draw'].includes(screen), blank = screen === 'draw' && !own;
    const bar = Math.max(44, Math.min(64, h * .1)); document.documentElement.style.setProperty('--hud', bar + 'px');
    const pad = document.body.classList.contains('touch') ? 86 : 8;          // スマホでは左右のボタンの場所を空ける
    const panel = $(['result', 'draw'].includes(screen) ? screen : 'title').offsetWidth || Math.min(400, w * .46);
    draw.layout(blank ? null : race.course, side ? { left: panel + 24, right: 16, top: 16, bottom: 16 } : { left: pad, right: pad, top: bar, bottom: 8 });
    if (!blank) draw.redraw(race);
  }

  // ---------- 画面ごとの始まり ----------
  const sameLine = (r, i) => r.lines.length ? r.lines[0].off[i] : r.course.dir[i] * 14;      // 1周目は内側、その後は1周目の線をねらう
  function demo(course = courseOf(pick)) {        // タイトルの後ろで走る、自動運転
    race = Race.create(course, save.level); pilot = Autopilot.create({ ahead: .5, delay: 6, miss: .05, dead: .06, aim: sameLine });
    race.speed = RULE.base * race.level.speed; ready();
  }
  function ready() { prev = { x: race.x, y: race.y, head: race.head }; left = 0; draw.clear(); layout(); }
  // 選んでいるコースが見える所まで、一覧を動かす
  const reveal = () => $('courses').querySelector('[aria-checked=true]').scrollIntoView({ block: 'nearest' });
  function toTitle() { Sound.music(false); Sound.drive(0, 0, false); if (isFav(save.random.id)) newRandom();     // お気に入りに入れたら、ランダムには新しいコースを出す
    tidy(); store(); show('title'); listCourses(); demo();
    reveal();
  }
  function start() {
    Sound.wake(); Sound.music(false); pilot = null; pressing.clear(); if (document.activeElement) document.activeElement.blur();
    race = Race.create(courseOf(pick), save.level); tape = []; splits = []; tapeWait = 0;
    show('count'); ready(); pips(); $('h-diff').textContent = ''; $('h-time').textContent = fmt(0); $('h-speed').textContent = '0';
    begin(3); if (!save.seen) tip(document.body.classList.contains('touch') ? '左右のボタンで曲がる' : '← → キーで曲がる', 9);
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
    if (e.type === 'wall') Sound.hit('wall');
    if (e.type === 'lap') {
      Sound.hit('lap'); Sound.music(true, race.lap); draw.redraw(race); pips();
      if (!save.seen && race.lap === 1) tip('さっき走った線に重なると加速する', 6);
      else if (!save.seen && race.lap === 2) tip('同じ所を走って線を重ねるほど、もっと速くなる', 5);
      else if (race.lap === LAPS - 1) tip('最後の1周', 2);
    }
    if (e.type === 'finish') { Sound.hit('finish'); Sound.music(false); Sound.drive(0, 0, false); draw.redraw(race); $('count').textContent = 'GOAL'; goalWait = 1.3; show('goal'); }
  }

  // とちゅうのタイムと、走った場所を記録する
  function log() {
    const done = race.done ? LAPS * SPLIT : Math.floor((race.lap + race.i / race.course.N) * SPLIT);
    const best = save.best[bestKey(race.course.id)];
    while (splits.length < done) {
      splits.push(Math.round(race.time * 1000) / 1000);
      if (best && splits.length < LAPS * SPLIT) { const d = race.time - best.splits[splits.length - 1], el = $('h-diff'); el.textContent = signed(d); el.className = 'diff ' + (d < 0 ? 'good' : 'bad'); }
    }
    if (race.time >= tapeWait) { tape.push(Math.round(race.x), Math.round(race.y), Math.round(race.head * 100)); tapeWait += .1; }
  }
  // ベスト記録の自分（白いふちの車）が今いる場所
  function ghost() {
    const b = !pilot && save.best[bestKey(race.course.id)]; if (!b || race.time <= 0) return null;
    const p = race.time / .1, i = Math.floor(p) * 3, f = p % 1, T = b.tape; if (i + 5 >= T.length) return null;
    return [T[i] + (T[i + 3] - T[i]) * f, T[i + 1] + (T[i + 4] - T[i + 1]) * f, T[i + 2] / 100 + Race.wrap((T[i + 5] - T[i + 2]) / 100) * f];
  }

  function result() {
    const c = race.course, t = race.time, old = save.best[bestKey(c.id)], isNew = !old || t < old.time;
    $('r-course').textContent = c.name; $('r-level').textContent = race.level.name; $('r-time').textContent = fmt(t); $('r-rank').textContent = rankOf(c, t); $('r-new').hidden = !isNew;
    const d = $('r-diff'), next = goals(c).filter(v => t > v).pop();
    d.textContent = old ? 'これまでのベスト ' + fmt(old.time) + '（' + signed(t - old.time) + '）' : '最初の記録'; d.className = 'rdiff ' + (old ? (t < old.time ? 'good' : 'bad') : '');
    const max = Math.max(...race.lapTimes);
    $('r-laps').innerHTML = race.lapTimes.map((v, i) => `<li><span>${i + 1}</span><i style="background:${LAP_COLORS[i]};width:${(v / max * 100).toFixed(1)}%"></i><span>${v.toFixed(2)}</span></li>`).join('');
    $('r-stats').textContent = `線に乗った時間 ${race.stats.ride.toFixed(1)}秒　最高 ${Math.round(race.stats.top * .75)}km/h` + (next ? `　次の評価まで あと${(t - next).toFixed(2)}秒` : '');
    if (isNew) save.best[bestKey(c.id)] = { time: t, laps: race.lapTimes, splits, tape };
    save.seen = true; store(); $('b-fav').hidden = $('b-other').hidden = c.seed === undefined; favLabel(); show('result'); draw.clear(); layout();
  }

  // ---------- コース選び ----------
  function listCourses() {
    const row = d => {
      const c = courseOf(d.id), b = save.best[bestKey(d.id)], on = d.id === pick, random = d === save.random;
      return `<button type="button" role="radio" data-id="${d.id}" aria-checked="${on}" tabindex="${on ? 0 : -1}">${Draw.thumb(c)}<span><b>${random ? 'RANDOM' : d.name}</b><small>${random ? '毎回ちがう形のコース' : d.note}</small></span><span class="best">${b ? `<i>${rankOf(c, b.time)}</i>${fmt(b.time)}` : '記録なし'}</span></button>`;
    };
    const favs = menu().filter(d => isFav(d.id)), fixed = menu().filter(d => !isFav(d.id) && !isMine(d.id));
    $('courses').innerHTML = fixed.map(row).join('') + (favs.length ? '<h2>★ お気に入り</h2>' + favs.map(row).join('') : '') + (save.mine.length ? '<h2>自分でかいたコース</h2>' + save.mine.map(row).join('') : '');
    $('levels').innerHTML = Object.keys(LEVELS).map(k => `<button type="button" role="radio" data-level="${k}" aria-checked="${k === save.level}" tabindex="${k === save.level ? 0 : -1}">${LEVELS[k].name}</button>`).join('');
    $('b-new').hidden = pick !== save.random.id; $('b-drop').hidden = !isFav(pick); $('b-del').hidden = !isMine(pick); $('b-del').textContent = '消す';
  }
  function choose(id, focus) {
    pick = id; save.course = id; store(); const top = $('courses').scrollTop; listCourses(); demo(); $('courses').scrollTop = top;
    const b = $('courses').querySelector('[aria-checked=true]'); if (b) { b.scrollIntoView({ block: 'nearest' }); if (focus) b.focus({ preventScroll: true }); }
  }
  $('courses').addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(b.dataset.id, true); });
  $('courses').addEventListener('keydown', e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault(); const ids = [...$('courses').querySelectorAll('button')].map(b => b.dataset.id); choose(ids[(ids.indexOf(pick) + d + ids.length) % ids.length], true);
  });

  // ---------- 難易度 ----------
  function setLevel(k) { save.level = k; choose(pick); $('levels').querySelector('[aria-checked=true]').focus({ preventScroll: true }); }
  $('levels').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setLevel(b.dataset.level); });
  $('levels').addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], ids = Object.keys(LEVELS); if (!d) return;
    e.preventDefault(); setLevel(ids[(ids.indexOf(save.level) + d + ids.length) % ids.length]);
  });

  // ---------- ランダムコースとお気に入り ----------
  function another() { newRandom(); pick = save.course = save.random.id; tidy(); store(); }
  function favLabel() { const f = isFav(pick); $('b-fav').textContent = f ? '★ 登録ずみ' : '☆ お気に入り'; $('b-fav').setAttribute('aria-pressed', f); }
  function toggleFav() {
    const c = race.course;
    if (isFav(c.id)) dropFav(c.id);
    else if (save.favs.length >= FAV_MAX) { $('b-fav').textContent = FAV_MAX + '個でいっぱい'; return; }
    else save.favs.push({ id: c.id, seed: c.seed, name: c.name, note: 'お気に入りのコース', ground: c.ground, contour: c.contour, start: c.start, points: c.points });
    store(); favLabel();
  }
  // 外したコースはすぐには消さず、ランダムの場所に置いておく（まちがえて外しても、記録が残る）
  function dropFav(id) { const d = save.favs.find(f => f.id === id); save.favs = save.favs.filter(f => f !== d); save.random = Object.assign({}, d, { note: 'ランダムなコース' }); }

  // ---------- コースをかく ----------
  let own = null, stroke = [], strokeId = null, strokeBad = false, keeping = false;   // own＝できたコース、stroke＝かいている線、strokeId＝かいている指
  const FAILED = { short: 'もう少し長くかいてください。', long: '線が長すぎます。もう少し短くかいてください。', near: '道が近すぎる所があります。間を空けてかいてください。', sharp: '急すぎる角があります。大きく、ゆるやかにかいてください。' };
  function drawText(text, bad) { $('d-text').textContent = text; $('d-text').className = bad ? 'bad' : ''; $('b-keep').hidden = !own; }
  function toDraw() {
    own = null; stroke = []; strokeId = null; strokeBad = false; show('draw'); layout();
    drawText('右の用紙に、一筆で輪をかこう。かき始めがスタートで、かいた向きに走る。');
  }
  // 指の場所を用紙の上の場所に直す。用紙の外に出た時は、ふちで止める
  const paper = e => { const p = draw.toWorld(e.clientX, e.clientY), A = Course.AREA; return [Race.clamp(p[0], A.x1, A.x2), Race.clamp(p[1], A.y1, A.y2)]; };
  function strokeStart(e) { if (keeping) return; strokeId = e.pointerId; strokeBad = false; stroke = [paper(e)]; try { $('view').setPointerCapture(strokeId); } catch (x) { /* 使えない時は、そのままでよい */ } }
  function strokeMove(e) {
    const many = e.getCoalescedEvents ? e.getCoalescedEvents() : [];                  // 速く動かした時の、とちゅうの点も使う
    for (const p of many.length ? many : [e]) { const a = paper(p), b = stroke[stroke.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 3) stroke.push(a); }
    if (stroke.length === 13 || (own && stroke.length > 12)) {                        // 新しくかき始めたら、前のコースは消す
      const had = own; own = null; if (had) layout();
      drawText('そのまま1周かこう。かき始めの近くではなすと、つながる。');
    }
  }
  function strokeEnd() {
    strokeId = null; if (own || stroke.length < 5) { if (own) stroke = []; return; }   // さわっただけの時は、何もしない
    const made = Course.fromStroke(stroke);
    if (made.error) { strokeBad = true; drawText(FAILED[made.error], true); return; }
    const look = Course.LOOKS[save.made % Course.LOOKS.length];
    own = { id: 'draw', name: 'MY-' + (save.made + 1), note: '自分でかいたコース', ground: look[0], contour: look[1], path: made.path };
    stroke = []; demo(Course.build(own));
    drawText('コースができた。急な角や近すぎる道は、走れるように直してある。かき直したい時は、もう一度かこう。');
  }
  // ブラウザは、指を速く動かしてはなした直後のタップを無視する（スクロールを止めるタップと考えるため）。
  // そのままだと「保存する」が1回で効かないので、用紙の上ではブラウザの指の動きを止めておく
  $('view').addEventListener('touchstart', e => { if (screen === 'draw') e.preventDefault(); }, { passive: false });
  // 評価の目安を決めるために、3つの難易度で自動運転を4回ずつ走らせる（画面には出さない）
  async function measure(c) {
    const all = {};
    for (const level of Object.keys(LEVELS)) {
      let sum = 0;
      for (let n = 1; n <= 4; n++) {
        const r = Race.create(c, level), drive = Autopilot.create({ ahead: .55, delay: 12, miss: .05, dead: .08, random: Course.dice(n * 991), aim: sameLine });
        while (!r.done && r.time < 400) { r.events.length = 0; Race.step(r, drive(r)); }
        sum += r.time; await rest();
      }
      all[level] = [.975, 1.035, 1.14].map(k => Math.round(sum / 4 * k));
    }
    return all;
  }
  async function keepOwn() {
    if (!own || keeping) return;
    if (save.mine.length >= FAV_MAX) { drawText(FAV_MAX + '個でいっぱいです。コース選びで、いらないコースを消してください。', true); return; }
    keeping = true; $('b-keep').textContent = '保存しています'; const made = own;
    made.goals = await measure(race.course);
    keeping = false; $('b-keep').textContent = '保存する'; if (screen !== 'draw' || own !== made) return;     // とちゅうでもどった時は、保存しない
    save.made++; made.id = 'd' + save.made; save.mine.push(made); pick = save.course = made.id; toTitle();
  }
  // 消すと元にもどせないので、2回おした時だけ消す
  function dropMine() {
    if ($('b-del').textContent === '消す') { $('b-del').textContent = '本当に消す？'; return; }
    save.mine = save.mine.filter(d => d.id !== pick); tidy(); choose(pick); reveal();
  }

  // ---------- ボタン ----------
  const on = (id, f) => $(id).addEventListener('click', f);
  on('b-start', start); on('b-again', start); on('b-retry', start); on('b-title', toTitle);
  on('b-fav', toggleFav); on('b-other', () => { another(); start(); }); on('b-new', () => { another(); choose(pick); }); on('b-drop', () => { dropFav(pick); tidy(); choose(pick); }); on('b-quit', toTitle); on('b-resume', resume); on('b-pause', pause);
  on('b-draw', toDraw); on('b-back', toTitle); on('b-keep', keepOwn); on('b-del', dropMine);
  on('b-how', () => { show('how'); $('b-how-close').focus(); }); on('b-how-close', () => { show('title'); $('b-how').focus(); });
  function soundLabel() { $('b-sound').textContent = save.sound ? '音 オン' : '音 オフ'; $('b-sound').setAttribute('aria-pressed', save.sound); }
  on('b-sound', () => { save.sound = !save.sound; Sound.set(save.sound); store(); soundLabel(); });
  // 全画面。使えるブラウザの時だけボタンを出す
  if (document.fullscreenEnabled && !APP) {
    $('b-full').hidden = false;
    on('b-full', async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await window.screen.orientation.lock('landscape'); } } catch (e) { /* 向きを固定できないスマホもある */ } });
  }

  // ---------- 操作（タッチ・マウス・キー） ----------
  // 画面の左半分なら左、右半分なら右。指をすべらせて反対側に行けば、向きも変わる
  const half = e => e.clientX < innerWidth / 2 ? -1 : 1;
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') touch();
    if (e.target.closest('button') || e.button > 0) return;
    if (screen === 'draw') { if (e.target === $('view') && strokeId === null) strokeStart(e); return; }
    Sound.wake(); if (screen === 'race' || screen === 'count') pressing.set('p' + e.pointerId, half(e));
  });
  addEventListener('pointermove', e => { if (e.pointerId === strokeId && screen === 'draw') strokeMove(e); if (pressing.has('p' + e.pointerId)) pressing.set('p' + e.pointerId, half(e)); });
  function touch() { if (!document.body.classList.contains('touch')) { document.body.classList.add('touch'); layout(); } }
  const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { pressing.delete('p' + e.pointerId); if (e.pointerId === strokeId) { if (screen === 'draw') strokeEnd(); else strokeId = null; } });
  addEventListener('keydown', e => {
    const run = screen === 'race' || screen === 'count';
    if (e.code === 'Escape' || e.code === 'KeyP') { if (run) pause(); else if (screen === 'pause') resume(); else if (screen === 'how') show('title'); else if (screen === 'draw') toTitle(); return; }
    if (e.code === 'KeyR' && !e.repeat && (run || screen === 'result')) return start();
    if (run && KEYS[e.code]) { e.preventDefault(); if (!e.repeat) pressing.set(e.code, KEYS[e.code]); }
  });
  addEventListener('keyup', e => pressing.delete(e.code));
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', () => { layout(); if (matchMedia('(orientation:portrait) and (max-width:700px)').matches) pause(); });

  // アプリの「もどる」ボタン。画面を1つもどせたら true、もどる所がなければ false（アプリを閉じる）
  window.appBack = () => {
    if (screen === 'race' || screen === 'count') pause(); else if (['pause', 'result', 'draw'].includes(screen)) toTitle(); else if (screen === 'how') show('title'); else return screen === 'goal';
    return true;
  };

  // ---------- 毎回の処理 ----------
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    const moving = screen === 'race' || (pilot && (screen === 'title' || screen === 'how' || (screen === 'draw' && own)));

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
        Race.step(race, pilot ? pilot(race) : steer());
        if (!pilot) log();
        while (race.events.length) happen(race.events.shift());
      }
      if (pilot && race.done) demo(race.course);
    }
    if (screen === 'race') {
      $('h-time').textContent = fmt(race.time); $('h-speed').textContent = Math.round(race.speed * .75);
      Sound.drive(race.speed, Math.abs(Race.wrap(race.head - race.move)), true);
    }
    if (screen === 'draw' && !own) { draw.sketch(stroke, strokeBad); return; }
    const running = moving || screen === 'goal';
    draw.frame(race, running ? dt : 0, { mix: moving ? Math.min(1, left / RULE.dt) : 1, prev, ghost: ['race', 'count', 'pause'].includes(screen) ? ghost() : null });
    const s = pilot ? 0 : steer(); $('pad-l').className = s < 0 ? 'on' : ''; $('pad-r').className = s > 0 ? 'on' : '';
  }

  $('ver').textContent = 'ver ' + VERSION + (APP ? ' アプリ版' : '');
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');

  // ---------- 最初の準備 ----------
  // ロゴ・コース・背景が全部そろってから、タイトルを出す。バーが止まって見えないように、少し作ったら画面をかく時間を空ける
  const rest = () => new Promise(r => { const t = setTimeout(r, 100); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r); }); });
  async function prepare() {
    const all = menu(); let t = performance.now(); Load.set(50); await rest();
    for (let i = 0; i < all.length; i++) {
      courseOf(all[i].id); Load.set(50 + (i + 1) / all.length * 35);
      if (performance.now() - t > 12) { await rest(); t = performance.now(); }
    }
    while (!innerWidth || !innerHeight) await rest();        // 画面の大きさが決まるまで待つ
    Draw.logo($('logo')); soundLabel(); Sound.set(save.sound); listCourses(); demo(); reveal(); Load.set(95);
    requestAnimationFrame(loop); await rest(); await rest();  // 背景と車が1回かかれるまで待つ
    Load.done();
  }
  prepare().catch(e => { console.error(e); Load.fail(); });
})();
