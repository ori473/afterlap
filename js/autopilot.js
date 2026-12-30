// ============================================================
// autopilot.js … 自動で走る運転手
// タイトル画面のデモ走行と、ゲームのむずかしさを確かめるテストに使う
// ============================================================
(function (G) {
  'use strict';
  const { at } = G.Course, { wrap, RULE } = G.Race;

  // aim(race, i) は「i番目の点では、まん中からどれだけずれて走りたいか」を返す
  function create(opt) {
    const o = Object.assign({ ahead: 0.30, delay: 0, dead: 0.05, miss: 0, random: Math.random, aim: () => 0 }, opt);
    const queue = [];
    let error = 0, wait = 0;
    return function drive(r) {
      const c = r.course, look = Math.max(8, r.speed * o.ahead / c.ds);
      const p = at(c, r.i + look, o.aim(r, Math.floor(r.i + look) % c.N));
      // 反応がおくれる分だけ、先の向きを予想する（人も同じことをしている）
      const coming = queue.filter(Boolean).length * RULE.dt * RULE.turn * r.dir;
      if (--wait < 0) { wait = 30; error = (o.random() - 0.5) * 2 * o.miss; }   // miss はねらいのずれ
      const lag = r.move + wrap(r.head - r.move) * 0.6 + coming * 0.8 + error;
      const need = wrap(Math.atan2(p[1] - r.y, p[0] - r.x) - lag) * r.course.dir[Math.floor(r.i) % c.N];
      queue.push(need > o.dead);
      return queue.length > o.delay ? queue.shift() : false;   // delay は反応のおくれ
    };
  }
  // 前の周の線をねらう運転手（まだ線がない1周目は、まん中を走る）
  const followLast = (r, i) => r.lines.length ? r.lines[0].off[i] : 0;

  G.Autopilot = { create, followLast };
})(typeof window === 'undefined' ? globalThis : window);
