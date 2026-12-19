// Synthesized sound effects (Web Audio API) – no audio files needed.
// Options: on/off, volume (0–1) and sound pack ('soft' | 'arcade' | 'nature').
let ctx = null;
let opts = { enabled: true, volume: 0.7, pack: 'soft' };

export const setSoundOptions = (o) => { opts = { ...opts, ...o }; };

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq = 440, type = 'sine', dur = 0.15, vol = 0.12, delay = 0, slide = 0 }) {
  const c = ac();
  if (!c) return;
  if (opts.pack === 'arcade' && type !== 'sawtooth') { type = 'square'; vol *= 0.55; }
  if (opts.pack === 'nature') { type = 'sine'; freq *= 0.75; dur *= 1.4; }
  vol = Math.max(0.0002, vol * opts.volume * 1.4);
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise({ dur = 0.2, vol = 0.1, from = 800, to = 3000 }) {
  const c = ac();
  if (!c) return;
  if (opts.pack === 'nature') { from *= 0.5; to *= 0.6; dur *= 1.5; }
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = 0.8;
  const t = c.currentTime;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.value = vol * opts.volume * 1.4;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
}

const raw = {
  click: () => tone({ freq: 720, type: 'triangle', dur: 0.06, vol: 0.06 }),
  flip: () => noise({ dur: 0.22, vol: 0.18, from: 600, to: 4000 }),
  whoosh: () => noise({ dur: 0.4, vol: 0.1, from: 300, to: 2500 }),
  correct: () => { tone({ freq: 660, dur: 0.12 }); tone({ freq: 990, dur: 0.22, delay: 0.09 }); },
  wrong: () => tone({ freq: 240, type: 'sawtooth', dur: 0.28, vol: 0.06, slide: -110 }),
  success: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.3, vol: 0.1, delay: i * 0.1 })),
  tick: () => tone({ freq: 1400, type: 'square', dur: 0.025, vol: 0.025 }),
  combo: (n = 1) => tone({ freq: 520 + Math.min(n, 10) * 90, type: 'triangle', dur: 0.14, vol: 0.09 }),
  pop: () => tone({ freq: 400, type: 'sine', dur: 0.1, vol: 0.1, slide: 500 }),
  chime: () => [784, 988, 1175].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.35, vol: 0.1, delay: i * 0.08 })),
};

export const sfx = Object.fromEntries(
  Object.entries(raw).map(([k, fn]) => [k, (...a) => { if (opts.enabled && opts.volume > 0) try { fn(...a); } catch { /* ignore */ } }])
);
