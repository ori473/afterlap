// ============================================================
// race.js … 走り方とルールを計算するファイル（絵や音はここでは出さない）
//
// ・車はいつも自動で前に進む
// ・おしている間だけ、次のカーブの向きに曲がる
// ・前の周の自分の線に重なると加速、横切ると減速
// ============================================================
(function (G) {
  'use strict';
  const { HALF, LAPS } = G.Course;

  // 遊びごこちを決める数字。ここを変えるとゲームの感じが変わる
  const RULE = {
    dt: 1 / 120,        // 1秒を120回に分けて計算する
    base: 215,          // ふつうの速さ
    accel: 130,         // ふつうの速さまでの加速
    fade: 34,           // 線からはなれた時、速さが落ちる勢い
    turn: 2.75,         // 曲がる強さ
    turnUp: 11,         // おしてから曲がり始めるまでの速さ
    grip: 7.5,          // タイヤのグリップ。小さいほどすべる
    scrub: 0.65,        // 横すべりで失う速さ。速いほど大きく失うので、曲がることがブレーキになる
    straighten: 2.4,    // 直線で、車が道の向きにもどる強さ
    rideWidth: 11,      // 線からこのきょり以内なら「重なっている」
    rideAngle: 0.24,    // 線との角度がこれより小さければ「重なっている」
    edgeKeep: 16,       // 直線でかべからこのきょり以内なら、少しだけ内側にもどす
    rideHold: 9,        // カーブで線にそって曲がる強さ
    ridePull: 0.045,    // 線に吸いつく強さ
    boost: [0, 62, 86, 106, 122, 134],  // 重なった線の数ごとの、速さの上乗せ
    boostAccel: 95,     // 線に乗っている時の加速
    crossAngle: 0.24,   // これより大きい角度で線をまたぐと「横切った」
    crossLoss: 0.15,    // 1本横切るごとに失う速さの割合
    wall: 0.62,         // かべに当たっている間の、速さの上限（baseの何倍か）
    carHalf: 9          // 車のはばの半分
  };
  const EDGE = HALF - RULE.carHalf;

  const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function create(course) {
    const a = course.ang[0];
    return {
      course, time: 0, lap: 0, done: false,
      i: 0, off: 0, x: course.x[0], y: course.y[0],
      head: a, move: a,            // head＝車の向き、move＝実際に進む向き
      speed: 0, turning: 0,        // turning は 0〜1（どれだけ曲がっているか）
      held: false, dir: course.dir[0],
      lines: [],                   // 前の周までの線
      now: newLine(course),        // 今かいている線
      ride: 0, rideLine: -1, rideTime: 0, wall: false,
      side: [], cool: [],          // 線のどちら側にいるか／続けて減速しないための待ち時間
      lapTimes: [], lapStart: 0,
      stats: { ride: 0, cross: 0, wall: 0 },
      events: []                   // 「横切った」などの出来事。絵と音のファイルが読む
    };
  }
  function newLine(course) { return { off: new Float32Array(course.N), rel: new Float32Array(course.N), filled: 0 }; }

  // 1回分（120分の1秒）進める。press はおしているかどうか
  function step(r, press) {
    if (r.done) return;
    const c = r.course, N = c.N, dt = RULE.dt, k = Math.floor(r.i) % N;
    r.time += dt;

    // --- 曲がる向き。おした時に決まり、はなすまで変わらない ---
    if (press && !r.held) r.dir = c.dir[k];
    if (!press) r.dir = c.dir[k];
    r.held = press;
    r.turning += clamp((press ? 1 : 0) - r.turning, -RULE.turnUp * dt, RULE.turnUp * dt);

    // --- 線との関係を調べる ---
    let road = c.ang[k], rel = wrap(r.move - road);
    let count = 0, near = -1, nearGap = 99;
    r.lines.forEach((ln, n) => {
      const gap = r.off - ln.off[k], angle = Math.abs(rel - ln.rel[k]);
      if (r.cool[n] > 0) r.cool[n] -= dt;
      if (!r.wall && Math.abs(gap) < RULE.rideWidth && angle < RULE.rideAngle) {
        count++; r.side[n] = 0;                 // 0 は「線の上」。ここから出る時は減速しない
        if (Math.abs(gap) < Math.abs(nearGap)) { near = n; nearGap = gap; }
      }
      const s = gap > 0 ? 1 : -1;
      if (r.side[n] && s !== r.side[n] && angle > RULE.crossAngle) {
        r.side[n] = s;
        if (r.cool[n] > 0) return;
        r.speed *= 1 - RULE.crossLoss; r.cool[n] = 0.5; r.stats.cross++;
        r.events.push({ type: 'cross', line: n, x: r.x, y: r.y });
      }
      if (Math.abs(gap) > RULE.rideWidth) r.side[n] = s;
    });
    if (count > r.ride) r.events.push({ type: 'ride', count, line: near });
    r.ride = count; r.rideLine = near;
    if (count) { r.rideTime += dt; r.stats.ride += dt; } else r.rideTime = 0;

    // --- おしている時は曲がる。線に乗ったままカーブに入ると、線にそって曲がる ---
    // ただし曲がる強さには限りがあるので、速すぎると線から外側へふくらむ
    let turn = RULE.turn;
    if (near >= 0 && c.corner[k] >= 0 && r.dir === c.dir[k]) {
      const ln = r.lines[near], bend = lineBend(c, ln, k) * r.speed * r.dir;       // 線と同じだけ曲がる強さ
      const want = road + ln.rel[k] + r.dir * bend / RULE.grip - clamp(nearGap * RULE.ridePull, -0.3, 0.3);
      turn = clamp(bend + wrap(want - r.head) * r.dir * RULE.rideHold, 0, RULE.turn * 1.12);
    }
    r.head += r.dir * turn * r.turning * dt;

    // --- おしていない時は、直線では道の向きに、線の上では線の向きにもどる ---
    if (!press) {
      if (near >= 0) {
        const want = road + r.lines[near].rel[k] - clamp(nearGap * RULE.ridePull, -0.3, 0.3);
        r.head += clamp(wrap(want - r.head), -0.5, 0.5) * RULE.straighten * 1.6 * dt;
      } else if (c.corner[k] < 0) {
        const close = Math.max(0, Math.abs(r.off) - (EDGE - RULE.edgeKeep)) / RULE.edgeKeep;
        r.head += wrap(road - Math.sign(r.off) * close * 0.22 - r.head) * RULE.straighten * dt;
      }
    }
    r.head = road + clamp(wrap(r.head - road), -1.25, 1.25);   // 逆走はしない
    r.move += wrap(r.head - r.move) * Math.min(1, RULE.grip * dt);

    // --- 速さ ---
    const top = RULE.base + RULE.boost[Math.min(count, RULE.boost.length - 1)];
    if (r.speed < top) r.speed = Math.min(top, r.speed + (r.speed < RULE.base ? RULE.accel : RULE.boostAccel) * dt);
    else r.speed = Math.max(top, r.speed - RULE.fade * dt);
    const slip = Math.abs(wrap(r.head - r.move));
    r.speed -= r.speed * slip * RULE.scrub * dt;

    // --- 進む ---
    r.x += Math.cos(r.move) * r.speed * dt; r.y += Math.sin(r.move) * r.speed * dt;

    // --- 道の何番目の点にいるかを調べる（近くの点だけ見る） ---
    let best = r.i, bestD = 1e9; const from = Math.floor(r.i);
    for (let j = from - 2; j <= from + 10; j++) {
      const q = ((j % N) + N) % N, dx = r.x - c.x[q], dy = r.y - c.y[q], d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = j; }
    }
    best = Math.max(best, from);
    let q = best % N, cs = Math.cos(c.ang[q]), sn = Math.sin(c.ang[q]);
    r.off = -(r.x - c.x[q]) * sn + (r.y - c.y[q]) * cs;

    // --- かべ。すりぬけず、かべにそってすべる ---
    const hit = Math.abs(r.off) > EDGE;
    if (hit) {
      const s = Math.sign(r.off), push = s * EDGE - r.off;
      r.x += -sn * push; r.y += cs * push; r.off = s * EDGE;
      road = c.ang[q];
      const into = wrap(r.move - road) * s;
      if (into > 0) { r.move -= s * into * Math.min(1, 14 * dt); r.head -= s * Math.max(0, wrap(r.head - road) * s) * Math.min(1, 9 * dt); }
      const max = RULE.base * RULE.wall;
      if (r.speed > max) r.speed -= (r.speed - max) * Math.min(1, 5 * dt);
      r.stats.wall += dt;
      if (!r.wall) r.events.push({ type: 'wall', x: r.x - sn * s * RULE.carHalf, y: r.y + cs * s * RULE.carHalf, power: into });
    }
    r.wall = hit;

    // --- 今の周の線をかく（飛んだ点はうめる） ---
    record(r, Math.min(best, N - 1));
    r.i = best;
    if (best >= N) finishLap(r);
  }

  // k番目の点で、線がどれだけ曲がっているか
  function lineBend(c, ln, k) {
    const b = Math.min(c.N - 1, k + 5), a = Math.max(0, b - 8), len = (b - a) * c.ds * (1 - c.curve[k] * ln.off[k]);
    return (wrap(c.ang[b] - c.ang[a]) + ln.rel[b] - ln.rel[a]) / len;
  }

  function record(r, to) {
    const ln = r.now, from = ln.filled, start = from ? ln.off[from - 1] : r.off;
    for (let j = from; j <= to; j++) ln.off[j] = start + (r.off - start) * (to === from ? 1 : (j - from + 1) / (to - from + 1));
    ln.filled = Math.max(from, to + 1);
  }

  // 1周走り終えた時。今の線を「前の周の線」に加える
  function finishLap(r) {
    const c = r.course, N = c.N, ln = r.now;
    const src = Float32Array.from(ln.off);
    for (let j = 0; j < N; j++) {              // 少しだけなめらかにする
      let sum = 0, m = 0; for (let d = -3; d <= 3; d++) if (j + d >= 0 && j + d < N) { sum += src[j + d]; m++; }
      ln.off[j] = sum / m;
    }
    for (let j = 0; j < N; j++) {              // 線の向き（道の向きとの差）
      const a = Math.max(0, j - 2), b = Math.min(N - 1, j + 2);
      ln.rel[j] = Math.atan2(ln.off[b] - ln.off[a], (b - a) * c.ds * (1 - c.curve[j] * ln.off[j]));
    }
    r.lines.push(ln);
    r.lapTimes.push(r.time - r.lapStart); r.lapStart = r.time;
    r.i -= N; r.lap++; r.side = []; r.cool = [];
    if (r.lap >= LAPS) { r.done = true; r.lap = LAPS - 1; r.events.push({ type: 'finish' }); }
    else { r.now = newLine(c); r.events.push({ type: 'lap', lap: r.lap }); }
  }

  G.Race = { RULE, create, step, wrap, clamp };
})(typeof window === 'undefined' ? globalThis : window);
