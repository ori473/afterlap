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
    if (def.path) return buildPath(def);       // 自分でかいたコース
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
    const { N, ds, total, x, y, ang, from } = spread(raw, STEP);
    const corner = Int8Array.from(from, j => raw[j].corner);
    const curve = Float32Array.from(corner, n => n < 0 ? 0 : corners[n].dir / corners[n].r);
    return { ...def, corners, N, ds, length: total, x, y, ang, corner, dir: turns(corners, corner), curve };
  }

  // 輪になった点の列を、同じ間かくに並べ直す。from は「もとの何番目の点から作ったか」
  function spread(raw, step) {
    let total = 0; const acc = [0];
    for (let i = 0; i < raw.length; i++) { const q = raw[(i + 1) % raw.length]; total += Math.hypot(q.x - raw[i].x, q.y - raw[i].y); acc.push(total); }
    const N = Math.round(total / step), ds = total / N;
    const x = new Float32Array(N), y = new Float32Array(N), ang = new Float32Array(N), from = new Int32Array(N);
    for (let i = 0, j = 0; i < N; i++) {
      const at = i * ds; while (acc[j + 1] < at) j++;
      const a = raw[j], b = raw[(j + 1) % raw.length], t = (at - acc[j]) / (acc[j + 1] - acc[j] || 1);
      x[i] = a.x + (b.x - a.x) * t; y[i] = a.y + (b.y - a.y) * t; from[i] = j;
    }
    for (let i = 0; i < N; i++) { const p = (i + N - 1) % N, q = (i + 1) % N; ang[i] = Math.atan2(y[q] - y[p], x[q] - x[p]); }
    return { N, ds, total, x, y, ang, from };
  }
  // それぞれの場所で「次はどちらに曲がるか」を調べる（道の矢印や自動運転で使う）
  // カーブの中ならそのカーブの向き。直線なら次のカーブの向き
  function turns(corners, corner) {
    const N = corner.length, dir = new Int8Array(N); let next = corners[0].dir;
    for (let i = N * 2 - 1; i >= 0; i--) { const k = i % N; if (corner[k] >= 0) next = corners[corner[k]].dir; dir[k] = next; }
    return dir;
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

  // ============================================================
  // 自分でかいたコースを作る
  //
  // 1. 一筆でかいた線の、かき終わりとかき始めをつないで輪にする。かき始めがスタート、かいた向きが走る向き
  // 2. 手のふるえを取り、急すぎる角を丸くし、ならんだ道がくっついていたら少しずつはなす
  // 3. 走れる形になったかを調べる。線が交わる所は、そのまま交差点にする
  // できた輪を path（横、たて、横、たて…）として保存する
  // ============================================================
  const AREA = { x1: 90, y1: 155, x2: 1190, y2: 645 };   // 道のまん中の線を置ける場所
  const OWN = { node: 20, round: 80, gap: 124, turn: 164, near: 104, far: 260, shortest: 1500, longest: 6500 };
  const keep = (v, a, b) => Math.min(b, Math.max(a, v));

  // stroke は [[横, たて], …]。できたら { path }、だめなら { error: 'short'（短い） / 'long'（長い） / 'near'（道が近い） / 'sharp'（角が急） }
  function fromStroke(stroke) {
    let P = stroke.map(p => ({ x: keep(p[0], AREA.x1, AREA.x2), y: keep(p[1], AREA.y1, AREA.y2) }));
    P = P.filter((p, i) => !i || Math.hypot(p.x - P[i - 1].x, p.y - P[i - 1].y) > 0.5);
    const go = [0]; for (let i = 1; i < P.length; i++) go.push(go[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
    const whole = go[go.length - 1] || 0;
    if (whole < 300) return { error: 'short' };
    if (whole > OWN.longest * 1.3) return { error: 'long' };
    // --- かき始めを通りすぎていたら、いちばん近い所で切る ---
    let cut = P.length - 1, best = 90;
    for (let i = P.length - 1; i > 0 && go[i] > whole * 0.7; i--) { const d = Math.hypot(P[i].x - P[0].x, P[i].y - P[0].y); if (d < best) { best = d; cut = i; } }
    P = P.slice(0, cut + 1);
    let c = spread(P, OWN.node); for (let i = 0; i < 3; i++) smooth(c);
    c = grow(c);
    // --- 少し動かしては調べる。走れる形になったら、かいた形からはなれないように、そこで止める ---
    let error = '';
    for (let i = 0; i < 60; i++) {
      const t = spread(list(c), OWN.node), path = []; smooth(t);
      for (let k = 0; k < t.N; k++) path.push(Math.round(t.x[k] * 10) / 10, Math.round(t.y[k] * 10) / 10);
      error = check(buildPath({ path })); if (!error) return { path };
      if (error === 'long') break;
      c = error === 'short' ? grow(t) : t;
      for (let k = 0; k < 6; k++) relax(c);
    }
    return { error };
  }
  // 小さくかいた時は、形を変えずに、置ける場所いっぱいまで大きくする
  function grow(c) {
    const side = a => [Math.min(...a), Math.max(...a)], [l, r] = side(c.x), [t, b] = side(c.y);
    const big = Math.min(OWN.shortest * 1.1 / c.total, (AREA.x2 - AREA.x1) / (r - l || 1), (AREA.y2 - AREA.y1) / (b - t || 1));
    if (big <= 1) return c;
    const mx = (l + r) / 2, my = (t + b) / 2, w = (r - l) / 2 * big, h = (b - t) / 2 * big, nx = keep(mx, AREA.x1 + w, AREA.x2 - w), ny = keep(my, AREA.y1 + h, AREA.y2 - h);
    return spread(Array.from(c.x, (x, i) => ({ x: nx + (x - mx) * big, y: ny + (c.y[i] - my) * big })), OWN.node);
  }
  const list = c => Array.from(c.x, (x, i) => ({ x, y: c.y[i] }));
  function smooth(c) {                         // となりの点との間に少し寄せて、なめらかにする
    for (const a of [c.x, c.y]) { const o = Float32Array.from(a); for (let i = 0; i < c.N; i++) a[i] = o[i] / 2 + (o[(i + c.N - 1) % c.N] + o[(i + 1) % c.N]) / 4; }
  }
  // 急な角を丸くし、近い道をはなす。1回では少しだけ動かし、何回もくり返す
  function relax(c) {
    const { N, ds, x, y } = c, mx = new Float32Array(N), my = new Float32Array(N), tx = new Float32Array(N), ty = new Float32Array(N), far = Math.ceil(OWN.far / ds);
    for (let i = 0; i < N; i++) {
      const p = (i + N - 2) % N, q = (i + 2) % N, d = Math.hypot(x[q] - x[p], y[q] - y[p]) || 1; tx[i] = (x[q] - x[p]) / d; ty[i] = (y[q] - y[p]) / d;
      const turn = Math.abs(wrapAngle(Math.atan2(y[q] - y[i], x[q] - x[i]) - Math.atan2(y[i] - y[p], x[i] - x[p])));
      if (turn > 2 * ds / OWN.round) { mx[i] += ((x[p] + x[q]) / 2 - x[i]) * 0.25; my[i] += ((y[p] + y[q]) / 2 - y[i]) * 0.25; }
    }
    for (let i = 0; i < N; i++) for (let j = i + far; j < N && j - i <= N - far; j++) {
      let dx = x[i] - x[j], dy = y[i] - y[j], d = Math.hypot(dx, dy); if (d >= OWN.turn) continue;
      const gap = Math.min(j - i, N - j + i) < far * 2 ? OWN.turn : OWN.gap; if (d >= gap) continue;      // 折り返しの所は、広めに空ける
      const along = Math.abs(tx[i] * tx[j] + ty[i] * ty[j]); if (along < 0.72) continue;     // 大きな角度で交わる所は、交差点なのではなさない
      if (d < 6) { dx = -ty[i]; dy = tx[i]; d = 1; }                       // ぴったり重なっている時は、横にずらす
      const f = Math.min(6, (gap + 4 - d) * 0.12) / d * Math.min(1, (along - 0.72) * 5); mx[i] += dx * f; my[i] += dy * f; mx[j] -= dx * f; my[j] -= dy * f;
    }
    for (let k = 0; k < 2; k++) smooth({ N, x: mx, y: my });                // 動かす量をならして、角ばらないようにする
    for (let i = 0; i < N; i++) { x[i] = keep(x[i] + keep(mx[i], -12, 12), AREA.x1, AREA.x2); y[i] = keep(y[i] + keep(my[i], -12, 12), AREA.y1, AREA.y2); }
  }
  function check(c) {
    if (c.length < OWN.shortest * 0.8) return 'short';
    if (c.length > OWN.longest) return 'long';
    if (Math.max(...c.curve.map(Math.abs)) > 1 / 62) return 'sharp';
    const far = Math.ceil(OWN.far / c.ds);
    for (let i = 0; i < c.N; i += 5) for (let j = i + far; j < c.N && j - i <= c.N - far; j += 5)
      if (Math.hypot(c.x[i] - c.x[j], c.y[i] - c.y[j]) < OWN.near && Math.abs(Math.cos(c.ang[i] - c.ang[j])) > 0.77) return 'near';
    return '';
  }

  // path から、ほかのコースと同じ形のデータを作る
  function buildPath(def) {
    const n = def.path.length / 2, p = (i, k) => def.path[(i + n) % n * 2 + k], raw = [];
    for (let i = 0; i < n; i++) for (let m = 0; m < 8; m++) {              // 点の間を、なめらかな曲線でつなぐ
      const t = m / 8, f = k => { const a = p(i - 1, k), b = p(i, k), c = p(i + 1, k), d = p(i + 2, k); return b + t * (c - a) / 2 + t * t * (a - 2.5 * b + 2 * c - d / 2) + t * t * t * (1.5 * (b - c) + (d - a) / 2); };
      raw.push({ x: f(0), y: f(1) });
    }
    const { N, ds, total, x, y, ang } = spread(raw, STEP), curve = new Float32Array(N), corner = new Int8Array(N).fill(-1), corners = [];
    for (let i = 0; i < N; i++) curve[i] = wrapAngle(ang[(i + 6) % N] - ang[(i + N - 6) % N]) / (12 * ds);
    // --- 曲がり方が大きい所をカーブ、それ以外を直線とみなす ---
    const side = i => Math.abs(curve[i]) < 1 / 450 ? 0 : Math.sign(curve[i]);
    for (let i = 0; i < N;) {
      let j = i + 1, angle = Math.abs(curve[i]) * ds; const s = side(i);
      while (j < N && side(j) === s && angle < 2.6) angle += Math.abs(curve[j++]) * ds;     // 長いカーブは、いくつかに分ける
      if (s && angle > 0.18 && corners.length < 120) { corner.fill(corners.length, i, j); corners.push({ dir: s, r: (j - i) * ds / angle, angle }); }
      i = j;
    }
    if (!corners.length) corners.push({ dir: 1, r: 999, angle: 0 });
    return { ...def, corners, N, ds, length: total, x, y, ang, corner, dir: turns(corners, corner), curve };
  }

  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

  // i番目の点から、横に off ずれた場所
  function at(c, i, off) {
    const k = ((Math.floor(i) % c.N) + c.N) % c.N, f = i - Math.floor(i), a = c.ang[k];
    return [c.x[k] + Math.cos(a) * f * c.ds - Math.sin(a) * off, c.y[k] + Math.sin(a) * f * c.ds + Math.cos(a) * off];
  }

  G.Course = { WORLD, HALF, STEP, LAPS, LAP_COLORS, LIST, LOOKS, AREA, build, random, fromStroke, dice, at };
})(typeof window === 'undefined' ? globalThis : window);
