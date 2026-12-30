// ============================================================
// sound.js … 音を作るファイル
//
// 音のファイルは使わず、すべてプログラムで音の波を作っている。
// 音楽は1周ごとに1つずつ音が重なっていく（コースに線が重なるのと同じ）
// ============================================================
(function (G) {
  'use strict';
  let ac = null, out, engine, engine2, engineGain, tone, slide, slideGain, noise, on = true;
  let playing = false, layers = 0, stepNo = 0, nextAt = 0, timer = 0;

  // スマホでは、画面をおした後でないと音を出せない
  function wake() {
    if (!on) return;
    if (ac) { if (ac.state !== 'running') ac.resume(); return; }
    const AC = G.AudioContext || G.webkitAudioContext; if (!AC) return;
    ac = new AC();
    out = ac.createGain(); out.gain.value = .8;
    const limit = ac.createDynamicsCompressor(); out.connect(limit); limit.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // エンジンの音
    tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 400;
    engineGain = ac.createGain(); engineGain.gain.value = 0; tone.connect(engineGain); engineGain.connect(out);
    engine = ac.createOscillator(); engine.type = 'sawtooth'; engine.connect(tone); engine.start();
    engine2 = ac.createOscillator(); engine2.type = 'square'; engine2.connect(tone); engine2.start();
    // タイヤがすべる音
    slide = ac.createBufferSource(); slide.buffer = noise; slide.loop = true;
    const band = ac.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1500; band.Q.value = 1.4;
    slideGain = ac.createGain(); slideGain.gain.value = 0; slide.connect(band); band.connect(slideGain); slideGain.connect(out); slide.start();
  }
  function note(freq, at, len, vol, type, to) {
    const o = ac.createOscillator(), v = ac.createGain(); o.type = type || 'triangle'; o.frequency.setValueAtTime(freq, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
    v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(vol, at + .006); v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(v); v.connect(out); o.start(at); o.stop(at + len + .02);
  }
  function hiss(at, len, vol, freq) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = freq;
    v.gain.setValueAtTime(vol, at); v.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(f); f.connect(v); v.connect(out); s.start(at, Math.random() * .5, len + .02);
  }
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);

  // 音楽。1小節を16に分けて、少し先の分まで予約する
  const ROOT = [45, 45, 41, 43], ARP = [0, 7, 12, 15, 19, 15, 12, 7];
  function beat() {
    if (!playing || !ac) return;
    const len = 60 / 118 / 4;
    while (nextAt < ac.currentTime + .15) {
      const s = stepNo % 16, root = ROOT[Math.floor(stepNo / 16) % 4], t = nextAt;
      if (s % 4 === 0) note(130, t, .2, .32, 'sine', 42);                                    // 1周目：ドラム
      if (layers > 0 && s % 4 === 2) hiss(t, .05, .07, 7000);                                 // 2周目：シンバル
      if (layers > 1 && [0, 3, 6, 10, 14].includes(s)) note(hz(root), t, .2, .16, 'triangle'); // 3周目：低い音
      if (layers > 2 && (s === 4 || s === 12)) hiss(t, .12, .1, 1800);                        // 4周目：スネア
      if (layers > 3 && s % 2 === 0) note(hz(root + 24 + ARP[(s / 2) % 8]), t, .16, .045, 'square'); // 5周目：メロディー
      if (layers > 4 && s === 0) for (const k of [12, 19, 27]) note(hz(root + k), t, len * 15, .035, 'sawtooth'); // 6周目：和音
      stepNo++; nextAt += len;
    }
  }
  function music(play, lap) {
    layers = lap || 0; if (!ac || !on) play = false;
    if (play && !playing) { playing = true; stepNo = 0; nextAt = ac.currentTime + .05; timer = setInterval(beat, 40); }
    if (!play && playing) { playing = false; clearInterval(timer); }
  }
  // 走りに合わせてエンジンとタイヤの音を変える
  function drive(speed, slip, active) {
    if (!ac) return; const t = ac.currentTime, v = active && on;
    engine.frequency.setTargetAtTime(42 + speed * .28, t, .05); engine2.frequency.setTargetAtTime(21 + speed * .14, t, .05);
    tone.frequency.setTargetAtTime(220 + speed * 2.2, t, .08); engineGain.gain.setTargetAtTime(v ? .05 : 0, t, .08);
    slideGain.gain.setTargetAtTime(v && speed > 100 ? Math.max(0, slip - .12) * .16 : 0, t, .05);
  }
  const play = {
    ride(n) { [0, 3, 7, 10, 14].slice(0, n).forEach((k, i) => note(hz(69 + k), ac.currentTime + i * .04, .2, .07, 'triangle')); },
    cross() { note(170, ac.currentTime, .22, .2, 'sawtooth', 60); hiss(ac.currentTime, .12, .12, 900); },
    wall() { note(90, ac.currentTime, .14, .22, 'square', 45); hiss(ac.currentTime, .1, .1, 500); },
    lap() { [0, 7, 12].forEach((k, i) => note(hz(72 + k), ac.currentTime + i * .07, .28, .1, 'triangle')); },
    count() { note(440, ac.currentTime, .14, .16, 'square'); }, go() { note(880, ac.currentTime, .4, .16, 'square'); },
    finish() { [0, 4, 7, 12, 16].forEach((k, i) => note(hz(69 + k), ac.currentTime + i * .09, .6, .1, 'triangle')); }
  };
  function hit(name, n) { if (ac && on && ac.state === 'running') play[name](n); }
  function set(v) { on = v; if (!on) { music(false); if (ac) { drive(0, 0, false); ac.suspend(); } } else wake(); }
  G.Sound = { wake, hit, drive, music, set, get on() { return on; } };
})(window);
