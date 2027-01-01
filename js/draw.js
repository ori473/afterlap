// ============================================================
// draw.js … 絵をかくファイル（キャンバス）
//
// 軽く動かすために、3枚に分けている
//   base  … 地面とコース。最初に1回だけかく
//   trail … 残った線。1周ごとにかき直す
//   画面  … 上の2枚をはって、車や光だけを毎回かく
// ============================================================
(function (G) {
  'use strict';
  const { HALF, LAP_COLORS, AREA, at } = G.Course;
  const TAU = Math.PI * 2;
  const calm = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function create(canvas) {
    const g = canvas.getContext('2d', { alpha: false });
    const base = document.createElement('canvas'), trail = document.createElement('canvas');
    const bg = base.getContext('2d', { alpha: false }), tg = trail.getContext('2d');
    let course = null, scale = 1, ox = 0, oy = 0, W = 0, H = 0, shake = 0;
    let bits = [], pops = [];   // 火花とけむり／車の近くに出る文字

    // --- 画面の大きさに合わせる。area はコースを入れる場所（画面に対する割合とピクセル） ---
    function layout(c, area) {
      const dpr = Math.min(2, G.devicePixelRatio || 1);   // 細かすぎる画面では重くなるので2倍まで
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const nw = Math.round(w * dpr), nh = Math.round(h * dpr);
      if (nw !== W || nh !== H) { for (const k of [canvas, base, trail]) { k.width = nw; k.height = nh; } W = nw; H = nh; }
      course = c;
      const aw = (w - area.left - area.right), ah = (h - area.top - area.bottom);
      const box = { x: 26, y: 92, w: 1228, h: 616 };      // コースが入っている四角
      const s = Math.min(aw / box.w, ah / box.h);
      scale = s * dpr;
      ox = (area.left + (aw - box.w * s) / 2) * dpr - box.x * scale;
      oy = (area.top + (ah - box.h * s) / 2) * dpr - box.y * scale;
      drawBase();
    }
    const world = k => k.setTransform(scale, 0, 0, scale, ox, oy);

    // --- コースのまん中の線をなぞる ---
    function road(k, from, to) {
      k.beginPath();
      for (let i = from; i <= to; i += 2) { const j = i % course.N; i === from ? k.moveTo(course.x[j], course.y[j]) : k.lineTo(course.x[j], course.y[j]); }
    }
    function drawBase() {
      const c = course, k = bg;
      if (!c) return drawPaper(k);
      k.setTransform(1, 0, 0, 1, 0, 0); k.fillStyle = c.ground; k.fillRect(0, 0, W, H);
      world(k); k.lineJoin = 'round'; k.lineCap = 'butt';
      const loop = () => { road(k, 0, c.N - 1); k.closePath(); };
      // 地面のもよう（地図の等高線のように、コースから広がる）
      for (let w = 1100; w > 130; w -= 44) {
        loop(); k.strokeStyle = c.contour; k.lineWidth = w; k.stroke();
        k.strokeStyle = c.ground; k.lineWidth = w - 3; k.stroke();
      }
      // 道のふち
      loop(); k.strokeStyle = 'rgba(0,0,0,.45)'; k.lineWidth = HALF * 2 + 34; k.stroke();
      loop(); k.strokeStyle = '#7d858f'; k.lineWidth = HALF * 2 + 5; k.stroke();
      // カーブの赤と白のふち
      for (let i = 0; i < c.corners.length; i++) {
        let a = c.corner.indexOf(i), b = a; while (c.corner[b % c.N] === i) b++;
        road(k, Math.max(0, a - 6), b + 6);
        k.lineWidth = HALF * 2 + 15; k.strokeStyle = '#e8e4da'; k.stroke();
        k.setLineDash([15, 15]); k.strokeStyle = '#c8372f'; k.stroke(); k.setLineDash([]);
      }
      // アスファルト
      loop(); k.strokeStyle = '#262a32'; k.lineWidth = HALF * 2; k.stroke();
      loop(); k.strokeStyle = '#2b3039'; k.lineWidth = HALF * 1.25; k.stroke();
      let seed = 9; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (let i = 0; i < 2600; i++) {
        const p = at(c, rnd() * c.N, (rnd() * 2 - 1) * (HALF - 2));
        k.fillStyle = rnd() > .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.16)'; k.fillRect(p[0], p[1], 2.2, 2.2);
      }
      loop(); k.setLineDash([18, 22]); k.strokeStyle = '#3d444f'; k.lineWidth = 2; k.stroke(); k.setLineDash([]);
      // カーブの前の矢印
      c.corners.forEach((cn, n) => {
        const first = c.corner.indexOf(n);
        for (let m = 0; m < 3; m++) {
          const i = first - 30 + m * 8, j = ((i % c.N) + c.N) % c.N;
          let free = true; for (let q = i; q < first; q++) if (c.corner[(q + c.N) % c.N] >= 0) free = false;   // 間に別のカーブがある時はかかない
          if (!free) continue;
          k.save(); k.translate(c.x[j], c.y[j]); k.rotate(c.ang[j]); k.scale(1, cn.dir);
          k.strokeStyle = `rgba(243,241,234,${.2 + m * .12})`; k.lineWidth = 6; k.lineJoin = 'miter';
          k.beginPath(); k.moveTo(-12, 0); k.lineTo(0, 13); k.lineTo(12, 0); k.stroke(); k.restore();
        }
      });
      // スタートの白黒もよう
      k.save(); k.translate(c.x[0], c.y[0]); k.rotate(c.ang[0]);
      const q = HALF * 2 / 10;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 10; b++) { k.fillStyle = (a + b) % 2 ? '#14171c' : '#f3f1ea'; k.fillRect(-q + a * q, -HALF + b * q, q, q); }
      k.restore();
    }

    // --- コースをかく画面：まだ何もない用紙 ---
    function drawPaper(k) {
      const x = AREA.x1 - HALF, y = AREA.y1 - HALF, w = AREA.x2 - AREA.x1 + HALF * 2, h = AREA.y2 - AREA.y1 + HALF * 2;
      k.setTransform(1, 0, 0, 1, 0, 0); k.fillStyle = '#0f1419'; k.fillRect(0, 0, W, H); world(k);
      k.fillStyle = '#151b22'; k.fillRect(x, y, w, h);
      k.fillStyle = '#2c3540'; for (let a = x + 42; a < x + w - 20; a += 50) for (let b = y + 41; b < y + h - 20; b += 50) k.fillRect(a - 1.5, b - 1.5, 3, 3);
      k.setLineDash([14, 12]); k.strokeStyle = '#566270'; k.lineWidth = 2.5; k.strokeRect(x, y, w, h); k.setLineDash([]);
    }
    // かいている線を、道のはばで見せる。pts は [[横, たて], …]、bad は「コースにできなかった線」
    function sketch(pts, bad) {
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(base, 0, 0);
      if (!pts.length) return;
      const a = pts[0], z = pts[pts.length - 1], b = pts[Math.max(0, pts.length - 6)];
      world(g); g.lineJoin = 'round'; g.lineCap = 'round';
      const line = (color, w) => { g.beginPath(); g.moveTo(a[0], a[1]); for (const p of pts) g.lineTo(p[0], p[1]); g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
      line('#7d858f', HALF * 2 + 5); line('#262a32', HALF * 2);
      g.setLineDash([10, 16]); g.beginPath(); g.moveTo(z[0], z[1]); g.lineTo(a[0], a[1]); g.strokeStyle = '#7d858f'; g.lineWidth = 3; g.stroke(); g.setLineDash([]);   // かき終わりとかき始めは、あとでつながる
      const color = bad ? '#ff7a68' : LAP_COLORS[0]; line(color, 5);
      g.fillStyle = '#f3f1ea'; g.beginPath(); g.arc(a[0], a[1], 13, 0, TAU); g.fill();                     // スタート
      if (pts.length > 2) { g.save(); g.translate(z[0], z[1]); g.rotate(Math.atan2(z[1] - b[1], z[0] - b[0])); g.fillStyle = color; g.beginPath(); g.moveTo(26, 0); g.lineTo(-10, -18); g.lineTo(-10, 18); g.fill(); g.restore(); }   // 進む向き
    }
    // 画面の場所（ピクセル）を、ゲームの世界の場所に直す
    function toWorld(px, py) { const dpr = W / canvas.clientWidth; return [(px * dpr - ox) / scale, (py * dpr - oy) / scale]; }

    // --- 線をかく ---
    function path(k, off, from, to) {
      k.beginPath();
      for (let i = from; i <= to; i += 1) { const p = at(course, i, off[i % course.N]); i === from ? k.moveTo(p[0], p[1]) : k.lineTo(p[0], p[1]); }
    }
    function redraw(race) {
      tg.setTransform(1, 0, 0, 1, 0, 0); tg.clearRect(0, 0, W, H); world(tg);
      tg.lineJoin = 'round'; tg.lineCap = 'round'; tg.globalCompositeOperation = 'lighter';
      race.lines.forEach((ln, n) => {
        path(tg, ln.off, 0, course.N - 1); tg.strokeStyle = LAP_COLORS[n];
        tg.globalAlpha = .10; tg.lineWidth = 17; tg.stroke();
        tg.globalAlpha = .20; tg.lineWidth = 9; tg.stroke();
        tg.globalAlpha = .82; tg.lineWidth = 3.4; tg.stroke();
      });
      tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over';
    }

    function car(k, x, y, a, color, ghost, brake) {
      const box = (px, py, w, h, r) => { k.beginPath(); k.moveTo(px + r, py); k.arcTo(px + w, py, px + w, py + h, r); k.arcTo(px + w, py + h, px, py + h, r); k.arcTo(px, py + h, px, py, r); k.arcTo(px, py, px + w, py, r); k.closePath(); };
      k.save(); k.translate(x, y); k.rotate(a);
      if (ghost) { k.globalAlpha = .6; k.strokeStyle = '#dfe5ea'; k.lineWidth = 2; box(-19, -9.5, 38, 19, 6); k.stroke(); box(-8, -7, 14, 14, 3); k.stroke(); k.restore(); return; }
      k.fillStyle = 'rgba(0,0,0,.5)'; box(-20, -7, 40, 21, 7); k.fill();
      k.fillStyle = '#0c0e12'; for (const s of [-1, 1]) { k.fillRect(-14, s * 9.6 - 1.8, 9, 3.6); k.fillRect(7, s * 9.6 - 1.8, 9, 3.6); }   // タイヤ
      k.fillStyle = color; box(-20, -9.5, 40, 19, 6); k.fill();
      k.fillStyle = 'rgba(255,255,255,.28)'; k.fillRect(8, -1.6, 11, 3.2); k.fillRect(-18, -1.6, 7, 3.2);
      k.fillStyle = '#14181e'; box(-10, -7.6, 18, 15.2, 4); k.fill();              // まどと屋根
      k.fillStyle = color; box(-6.5, -6, 9, 12, 2.5); k.fill();
      k.fillStyle = '#14181e'; k.fillRect(-19.5, -8.5, 3, 17);                      // 後ろの羽根
      k.fillStyle = '#fffbe8'; k.fillRect(17, -8, 3, 4); k.fillRect(17, 4, 3, 4);
      k.fillStyle = brake ? '#ff2b2b' : '#a11a1a'; k.fillRect(-20.5, -8, 2.4, 4.5); k.fillRect(-20.5, 3.5, 2.4, 4.5);
      k.restore();
    }

    // --- 出来事（線に乗った・かべ）に合わせて、火花や文字を出す ---
    function happen(e, race) {
      if (e.type === 'ride') { pop(race.x, race.y, '×' + e.count, LAP_COLORS[e.line]); }
      if (e.type === 'wall') { burst(e.x, e.y, '#ffc06a', 10, 150); if (e.power > .2) shake = 4; }
    }
    function pop(x, y, text, color) { pops = pops.filter(p => p.life > .25); pops.push({ x, y, text, color, life: 1 }); }
    function burst(x, y, color, n, v) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = v * (.3 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: .5, size: 2.2, color }); } }

    // --- 1画面分をかく。t は計算のすき間をうめる割合（0〜1） ---
    function frame(race, dt, o) {
      const c = course, mix = o.mix, x = o.prev.x + (race.x - o.prev.x) * mix, y = o.prev.y + (race.y - o.prev.y) * mix;
      const head = o.prev.head + G.Race.wrap(race.head - o.prev.head) * mix, color = LAP_COLORS[race.lap];
      g.setTransform(1, 0, 0, 1, 0, 0);
      shake = Math.max(0, shake - dt * 22);
      const sx = calm ? 0 : (Math.random() - .5) * shake * scale, sy = calm ? 0 : (Math.random() - .5) * shake * scale;
      g.drawImage(base, sx, sy); g.globalCompositeOperation = 'lighter'; g.drawImage(trail, sx, sy);
      g.setTransform(scale, 0, 0, scale, ox + sx, oy + sy);
      g.lineJoin = 'round'; g.lineCap = 'round';

      // 今かいている線。車の近くほど明るい
      const f = race.now.filled - 1;
      if (f > 1 && !race.done) {
        g.strokeStyle = color;
        path(g, race.now.off, 0, f); g.globalAlpha = .55; g.lineWidth = 3; g.stroke();
        for (const [len, w, a] of [[70, 9, .18], [36, 8, .3], [16, 6, .7]]) { path(g, race.now.off, Math.max(0, f - len), f); g.globalAlpha = a; g.lineWidth = w; g.stroke(); }
      }
      // 乗っている線の、この先を光らせる
      if (race.ride && !race.done) {
        const ln = race.lines[race.rideLine], i = Math.floor(race.i), end = Math.min(c.N - 1, i + 46);
        if (end > i + 2) { g.strokeStyle = LAP_COLORS[race.rideLine]; path(g, ln.off, i, end); g.globalAlpha = .28 + race.ride * .05; g.lineWidth = 14; g.stroke(); g.strokeStyle = '#fff'; g.globalAlpha = .75; g.lineWidth = 2.6; g.stroke(); }
      }
      // ヘッドライト
      if (!race.done) {
        g.save(); g.translate(x, y); g.rotate(head); const L = g.createRadialGradient(18, 0, 4, 18, 0, 150);
        L.addColorStop(0, 'rgba(255,240,205,.42)'); L.addColorStop(1, 'rgba(255,240,205,0)'); g.globalAlpha = 1; g.fillStyle = L;
        g.beginPath(); g.moveTo(16, -7); g.lineTo(160, -56); g.lineTo(160, 56); g.lineTo(16, 7); g.fill(); g.restore();
      }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;

      // けむり・火花
      const slip = Math.abs(G.Race.wrap(race.head - race.move));
      if (dt > 0 && !race.done && slip > .22 && race.speed > 120 && Math.random() < .75) bits.push({ x: x - Math.cos(head) * 16 + (Math.random() - .5) * 12, y: y - Math.sin(head) * 16 + (Math.random() - .5) * 12, vx: 0, vy: 0, life: .55, size: 7, smoke: true });
      if (dt > 0 && race.wall && race.speed > 100 && Math.random() < .5) burst(x, y, '#ffc06a', 2, 120);
      if (dt > 0 && race.ride && Math.random() < .3 + race.ride * .1) bits.push({ x: x - Math.cos(head) * 20, y: y - Math.sin(head) * 20, vx: -Math.cos(head) * 90 + (Math.random() - .5) * 70, vy: -Math.sin(head) * 90 + (Math.random() - .5) * 70, life: .4, size: 2.2, color: LAP_COLORS[race.rideLine] });
      if (bits.length > 160) bits.splice(0, bits.length - 160);
      bits = bits.filter(b => (b.life -= dt) > 0);
      for (const b of bits) {
        b.x += b.vx * dt; b.y += b.vy * dt;
        g.globalAlpha = b.smoke ? b.life * .28 : Math.min(1, b.life * 2.4); g.fillStyle = b.smoke ? '#c9d0d8' : b.color;
        g.beginPath(); g.arc(b.x, b.y, b.smoke ? b.size + (.55 - b.life) * 26 : b.size, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;

      if (o.ghost) car(g, o.ghost[0], o.ghost[1], o.ghost[2], '', true);
      if (!race.done) {
        car(g, x, y, head, color, false, race.steer !== 0);
      }
      // 車の近くの文字
      pops = pops.filter(p => (p.life -= dt * 1.3) > 0);
      g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(10,13,16,.85)'; g.font = `700 ${Math.max(24, 15 * Math.min(2, G.devicePixelRatio || 1) / scale)}px Bahnschrift,"BIZ UDPGothic","Noto Sans JP",sans-serif`;
      for (const p of pops) { const py = p.y - 32 - (1 - p.life) * 22; g.globalAlpha = Math.min(1, p.life * 2); g.strokeText(p.text, p.x, py); g.fillStyle = p.color; g.fillText(p.text, p.x, py); }
      g.globalAlpha = 1;
    }
    function clear() { bits = []; pops = []; shake = 0; }
    return { layout, redraw, frame, happen, clear, sketch, toWorld };
  }

  // 一文字ずつ「走った線」のようにかいたロゴ
  const LETTERS = ['M0 60V20Q0 0 20 0T40 20V60M0 38H40', 'M0 60V0H36M0 30H28', 'M0 0H40M20 0V60', 'M36 0H0V60H36M0 30H28', 'M0 60V0H24Q40 0 40 16T24 32H0M18 32L40 60', 'M0 0V60H34', 'M0 60V20Q0 0 20 0T40 20V60M0 38H40', 'M0 60V0H24Q40 0 40 17T24 34H0'];
  const PLACE = [0, 56, 105, 160, 210, 266, 312, 368];   // それぞれの文字の左はし
  function logo(svg) {
    const layer = (dx, dy, color, o) => `<g transform="translate(${dx} ${dy})" stroke="${color}" opacity="${o}">` + LETTERS.map((d, i) => `<path transform="translate(${PLACE[i]} 0)" d="${d}"/>`).join('') + '</g>';
    svg.innerHTML = '<g fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">' + layer(-7, 7, LAP_COLORS[0], .95) + layer(-3.5, 3.5, LAP_COLORS[1], 1) + layer(0, 0, '#f7f5ee', 1) + '</g>';
  }
  // コース選びの小さな絵
  function thumb(c) { let d = ''; for (let i = 0; i < c.N; i += 8) d += (i ? 'L' : 'M') + c.x[i].toFixed(0) + ' ' + c.y[i].toFixed(0); return `<svg viewBox="20 90 1240 620" aria-hidden="true"><path d="${d}Z"/></svg>`; }

  G.Draw = { create, logo, thumb };
})(window);
