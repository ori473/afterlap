// ============================================================
// course.js … コースの形を決めるファイル
//
// 1. 曲がり角の場所（points）を書いておく
// 2. 角を丸くして、道のまん中の線を作る
// 3. まん中の線を STEP ごとに区切り、たくさんの点（サンプル）にする
//    車やあとの線の場所は「何番目の点か」と「まん中から何ピクセルずれているか」で表す
// ============================================================
(function (G) {
  'use strict';

  const WORLD = { w: 1280, h: 720 };   // ゲームの世界の大きさ
  const HALF = 46;                     // 道のはばの半分
  const STEP = 4;                      // 点と点の間かく

  // points は [横, たて, 角の丸さ]。最初の点から順に走る
  // start は、最初の直線のどこをスタートにするか（0〜1）
  const LIST = [
    {
      id: 'c1', name: 'HARBOR', note: 'ゆるいカーブが多い、最初のコース', ground: '#0f1419', contour: '#18212a',
      start: 0.34,
      points: [[1190, 640, 140], [1190, 160, 130], [830, 160, 105], [650, 400, 105], [440, 160, 105], [90, 160, 125], [90, 640, 140]]
    },
    {
      id: 'c2', name: 'FOUNDRY', note: '左右の折り返しが続くコース', ground: '#17120f', contour: '#251c17',
      start: 0.34,
      points: [[1190, 640, 112], [1190, 160, 108], [965, 160, 108], [965, 440, 104], [735, 440, 104], [735, 160, 104], [90, 160, 120], [90, 420, 88], [300, 420, 88], [300, 640, 104]]
    },
    {
      id: 'c3', name: 'RIDGELINE', note: '急カーブばかりの、難しいコース', ground: '#10121b', contour: '#1b1e2d',
      start: 0.34,
      points: [[1190, 645, 100], [1190, 155, 112], [745, 155, 88], [870, 430, 84], [410, 430, 84], [555, 155, 84], [90, 155, 112], [90, 645, 112]]
    }
  ];

  const LAPS = 6;                      // 何周走るか
  const LAP_COLORS = ['#ff3d81', '#29d3ff', '#ffd24a', '#5ee38a', '#b18cff', '#ffffff'];

  function build(def) {
    const P = def.points, n = P.length;
    // --- 角ごとに、丸いカーブの始まり・終わり・中心を計算する ---
    const corners = P.map((p, i) => {
      const a = P[(i + n - 1) % n], b = P[(i + 1) % n];
      const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const d1 = [(p[0] - a[0]) / la, (p[1] - a[1]) / la], d2 = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
      const cross = d1[0] * d2[1] - d1[1] * d2[0], dot = d1[0] * d2[0] + d1[1] * d2[1];
      const angle = Math.atan2(Math.abs(cross), dot), r = p[2], cut = r * Math.tan(angle / 2);
      const dir = cross > 0 ? 1 : -1;  // 1 なら右、-1 なら左に曲がる角
      const s = [p[0] - d1[0] * cut, p[1] - d1[1] * cut], e = [p[0] + d2[0] * cut, p[1] + d2[1] * cut];
      const c = [s[0] - d1[1] * r * dir, s[1] + d1[0] * r * dir];
      return { dir, r, angle, s, e, c, cut, la };
    });
    // --- 直線とカーブをつないで、細かい点の列にする ---
    const raw = [];
    const add = (x, y, corner) => raw.push({ x, y, corner });
    const last = corners[n - 1], first = corners[0];
    const S = [last.e[0] + (first.s[0] - last.e[0]) * def.start, last.e[1] + (first.s[1] - last.e[1]) * def.start];
    const line = (a, b) => { const m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 0; k < m; k++) add(a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m, -1); };
    line(S, first.s);
    corners.forEach((c, i) => {
      const a0 = Math.atan2(c.s[1] - c.c[1], c.s[0] - c.c[0]), m = Math.ceil(c.r * c.angle);
      for (let k = 0; k < m; k++) { const a = a0 + c.dir * c.angle * k / m; add(c.c[0] + Math.cos(a) * c.r, c.c[1] + Math.sin(a) * c.r, i); }
      line(c.e, i === n - 1 ? S : corners[i + 1].s);
    });
    // --- 同じ間かくに並べ直す ---
    let total = 0; const acc = [0];
    for (let i = 0; i < raw.length; i++) { const q = raw[(i + 1) % raw.length]; total += Math.hypot(q.x - raw[i].x, q.y - raw[i].y); acc.push(total); }
    const N = Math.round(total / STEP), ds = total / N;
    const x = new Float32Array(N), y = new Float32Array(N), ang = new Float32Array(N), corner = new Int8Array(N), dir = new Int8Array(N), curve = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++) {
      const at = i * ds; while (acc[j + 1] < at) j++;
      const a = raw[j], b = raw[(j + 1) % raw.length], t = (at - acc[j]) / (acc[j + 1] - acc[j] || 1);
      x[i] = a.x + (b.x - a.x) * t; y[i] = a.y + (b.y - a.y) * t; corner[i] = a.corner;
    }
    for (let i = 0; i < N; i++) {
      const p = (i + N - 1) % N, q = (i + 1) % N;
      ang[i] = Math.atan2(y[q] - y[p], x[q] - x[p]);
      curve[i] = corner[i] < 0 ? 0 : corners[corner[i]].dir / corners[corner[i]].r;
    }
    // --- それぞれの場所で「次はどちらに曲がるか」を調べる（道の矢印や自動運転で使う） ---
    // カーブの中ならそのカーブの向き。直線なら次のカーブの向き
    let next = corners[0].dir;
    for (let i = N * 2 - 1; i >= 0; i--) { const k = i % N; if (corner[k] >= 0) next = corners[corner[k]].dir; dir[k] = next; }
    return { ...def, corners, N, ds, length: total, x, y, ang, corner, dir, curve };
  }

  // ============================================================
  // ランダムなコースを作る
  //
  // 1. 横6×たて3のマスに、ランダムにマスをぬって、つながった形を作る
  // 2. その形のふちを1周なぞると、必ず1つの輪になる。これが道になる
  // 3. 角を少し動かして丸くし、道どうしが近すぎないかなどを調べる
  // 4. だめなら作り直す
  // 種（seed）の数字が同じなら、いつも同じコースになる
  // ============================================================
  const GRID = { cols: 6, rows: 3, x: 90, y: 160, w: 1100 / 6, h: 160 };
  const LOOKS = [['#0f1419', '#18212a'], ['#17120f', '#251c17'], ['#10121b', '#1b1e2d'], ['#0f1613', '#18251f'], ['#17101a', '#251a2a']];

  // 種から、でたらめに見える数（0〜1）を順番に作る
  function dice(seed) { let s = seed % 2147483646 + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }

  function random(seed) {
    const rnd = dice(seed); let made = null;
    for (let t = 0; t < 4000 && !made; t++) made = tryRandom(rnd);
    const look = LOOKS[Math.floor(rnd() * LOOKS.length)];
    return { id: 'r' + seed, seed, name: 'R-' + seed.toString(36).toUpperCase().padStart(4, '0'), note: 'ランダムなコース', ground: look[0], contour: look[1], start: 0.34, points: made || LIST[0].points };
  }
  function tryRandom(rnd) {
    const { cols, rows } = GRID, fill = new Set(), key = (a, b) => a + ',' + b, has = (a, b) => fill.has(key(a, b));
    // --- マスをぬる ---
    let a = Math.floor(rnd() * cols), b = Math.floor(rnd() * rows); fill.add(key(a, b));
    const want = 6 + Math.floor(rnd() * 8);
    for (let t = 0; t < 200 && fill.size < want; t++) {
      const cell = [...fill][Math.floor(rnd() * fill.size)].split(',').map(Number), d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rnd() * 4)];
      a = cell[0] + d[0]; b = cell[1] + d[1];
      if (a >= 0 && b >= 0 && a < cols && b < rows) fill.add(key(a, b));
    }
    // 横いっぱいに広がっていない形は、せまいので使わない
    const xs = [...fill].map(k => +k.split(',')[0]); if (Math.max(...xs) - Math.min(...xs) < 4) return null;
    // --- ふちをなぞる ---
    const next = new Map(); let edges = 0;
    const edge = (x1, y1, x2, y2) => { edges++; next.set(key(x1, y1), [x2, y2]); };
    for (const k of fill) {
      const [x, y] = k.split(',').map(Number);
      if (!has(x, y - 1)) edge(x, y, x + 1, y); if (!has(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
      if (!has(x, y + 1)) edge(x + 1, y + 1, x, y + 1); if (!has(x - 1, y)) edge(x, y + 1, x, y);
    }
    if (next.size !== edges) return null;                    // 角だけでくっついた形は使わない
    const first = next.keys().next().value; let at = first.split(',').map(Number); const loop = [];
    do { loop.push(at); at = next.get(key(at[0], at[1])); } while (key(at[0], at[1]) !== first && loop.length <= edges);
    if (loop.length !== edges) return null;                  // 中に穴がある形は使わない
    // --- 角だけを残し、場所を少し動かす ---
    let P = loop.filter((p, i) => { const q = loop[(i + loop.length - 1) % loop.length], r = loop[(i + 1) % loop.length]; return (p[0] - q[0]) * (r[1] - p[1]) !== (p[1] - q[1]) * (r[0] - p[0]); })
      .map(p => [GRID.x + p[0] * GRID.w, GRID.y + p[1] * GRID.h]);
    P = P.map(p => [p[0] + (rnd() - 0.5) * 70, p[1] + (rnd() - 0.5) * 44]).map(p => [Math.min(1190, Math.max(90, p[0])), Math.min(645, Math.max(155, p[1]))]);
    if (rnd() < 0.5) P.reverse();                            // 右回りか左回りか
    // --- いちばん長い直線をスタートにする ---
    const n = P.length, len = i => Math.hypot(P[(i + 1) % n][0] - P[i][0], P[(i + 1) % n][1] - P[i][1]);
    let long = 0; for (let i = 1; i < n; i++) if (len(i) > len(long)) long = i;
    P = P.map((_, i) => P[(i + long + 1) % n]);
    if (n < 6 || n > 14 || len(n - 1) < 330) return null;
    // --- 角の丸さを決める。となりの角とぶつからない大きさにする ---
    const points = [];
    for (let i = 0; i < n; i++) {
      const q = P[(i + n - 1) % n], p = P[i], s = P[(i + 1) % n];
      const turn = Math.abs(wrapAngle(Math.atan2(s[1] - p[1], s[0] - p[0]) - Math.atan2(p[1] - q[1], p[0] - q[0])));
      const room = Math.min(len((i + n - 1) % n), len(i)) / 2 - 2, r = Math.min(80 + rnd() * 60, room / Math.tan(turn / 2));
      if (r < 72) return null;
      points.push([Math.round(p[0]), Math.round(p[1]), Math.floor(r)]);
    }
    // --- 道の長さと、道どうしのすき間を調べる ---
    const c = build({ points, start: 0.34 });
    if (c.length < 2700 || c.length > 3500) return null;
    const gap = 124, far = Math.ceil(260 / c.ds);
    for (let i = 0; i < c.N; i += 6) for (let j = i + far; j < c.N && j - i <= c.N - far; j += 6) if (Math.hypot(c.x[i] - c.x[j], c.y[i] - c.y[j]) < gap) return null;
    return points;
  }
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

  // i番目の点から、横に off ずれた場所
  function at(c, i, off) {
    const k = ((Math.floor(i) % c.N) + c.N) % c.N, f = i - Math.floor(i), a = c.ang[k];
    return [c.x[k] + Math.cos(a) * f * c.ds - Math.sin(a) * off, c.y[k] + Math.sin(a) * f * c.ds + Math.cos(a) * off];
  }

  G.Course = { WORLD, HALF, STEP, LAPS, LAP_COLORS, LIST, build, random, at };
})(typeof window === 'undefined' ? globalThis : window);
