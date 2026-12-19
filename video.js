// Canvas-based motion-graphics renderer + generative background music for the Video Studio.
export const STYLES = {
  aurora: { name: 'Aurora', bg: ['#0b0f1f', '#1b1446'], blobs: ['#7c5cff', '#22d3ee', '#ff5fa2'], text: '#ffffff', accent: '#22d3ee' },
  sunset: { name: 'Sunset', bg: ['#1a0b12', '#3a1424'], blobs: ['#ff7a59', '#ffc857', '#ff4d8d'], text: '#ffffff', accent: '#ffc857' },
  ocean: { name: 'Ocean', bg: ['#02141c', '#06283a'], blobs: ['#00c2a8', '#3b82f6', '#a78bfa'], text: '#ffffff', accent: '#00c2a8' },
  paper: { name: 'Paper', bg: ['#f6f1e7', '#ece3d0'], blobs: ['#e98a5a', '#4f9d69', '#2fa4a9'], text: '#1d1a16', accent: '#d9653b' },
};
export const INTRO = 3;
export const OUTRO = 3.5;
export const totalTime = (n, dur) => INTRO + n * dur + OUTRO;

const FONT = '"Plus Jakarta Sans", system-ui, -apple-system, Segoe UI, sans-serif';
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => 1 - Math.pow(1 - clamp(t), 3);
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function wrap(ctx, text, maxW, maxLines = 99) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const l = lines.slice(0, maxLines); l[maxLines - 1] += '…'; return l; }
  return lines;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function sceneAt(t, n, dur) {
  if (t < INTRO) return -1;
  const i = Math.floor((t - INTRO) / dur);
  return i < n ? i : n;
}

export function drawFrame(ctx, W, H, t, o) {
  const { scenes, images, style, dur, title } = o;
  const S = STYLES[style] || STYLES.aurora;
  const u = Math.min(W, H) / 720;
  const portrait = H > W;
  const n = scenes.length;
  const total = totalTime(n, dur);

  ctx.save();
  ctx.globalAlpha = 1;
  const gr = ctx.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, S.bg[0]); gr.addColorStop(1, S.bg[1]);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  S.blobs.forEach((c, i) => {
    const x = W * (0.5 + 0.4 * Math.sin(t * 0.33 + i * 2.1));
    const y = H * (0.5 + 0.36 * Math.cos(t * 0.27 + i * 1.7));
    const r = Math.max(W, H) * 0.42;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rgba(c, 0.42)); rg.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  });
  for (let i = 0; i < 36; i++) {
    const x = ((i * 137.5) % W + t * 12 * (1 + (i % 3))) % W;
    const y = (((i * 91.7) % H) - t * 18 * (1 + (i % 2)) + H * 100) % H;
    ctx.fillStyle = rgba(S.text, 0.08 + (i % 4) * 0.04);
    ctx.beginPath(); ctx.arc(x, y, (1.5 + (i % 3)) * u, 0, 7); ctx.fill();
  }

  ctx.textBaseline = 'top';
  if (t < INTRO) drawIntro(ctx, W, H, t, u, S, title, n, total);
  else if (t < INTRO + n * dur) {
    const i = Math.floor((t - INTRO) / dur);
    drawScene(ctx, W, H, t - INTRO - i * dur, u, S, scenes[i], i, n, images[scenes[i].page], dur, portrait);
  } else drawOutro(ctx, W, H, t - INTRO - n * dur, u, S, scenes);

  // progress bar
  ctx.globalAlpha = 1;
  ctx.fillStyle = rgba(S.text, 0.12);
  ctx.fillRect(0, H - 6 * u, W, 6 * u);
  const pg = ctx.createLinearGradient(0, 0, W, 0);
  pg.addColorStop(0, S.blobs[0]); pg.addColorStop(1, S.blobs[1]);
  ctx.fillStyle = pg; ctx.fillRect(0, H - 6 * u, W * clamp(t / total), 6 * u);

  ctx.restore();
}

function drawIntro(ctx, W, H, t, u, S, title, n, total) {
  const a = ease(t / 0.8) * (t > INTRO - 0.4 ? clamp((INTRO - t) / 0.4) : 1);
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.fillStyle = S.accent;
  ctx.font = `700 ${20 * u}px ${FONT}`;
  ctx.fillText('F O L I O   P R E S E N T S', W / 2, H * 0.3);
  const sc = 0.9 + 0.1 * ease(t / 1.2);
  ctx.save();
  ctx.translate(W / 2, H * 0.4); ctx.scale(sc, sc);
  ctx.fillStyle = S.text;
  ctx.font = `800 ${60 * u}px ${FONT}`;
  const lines = wrap(ctx, title, W * 0.8, 3);
  lines.forEach((l, i) => ctx.fillText(l, 0, i * 70 * u));
  ctx.restore();
  ctx.globalAlpha = a * ease((t - 0.6) / 0.6);
  ctx.fillStyle = rgba(S.text, 0.7);
  ctx.font = `500 ${24 * u}px ${FONT}`;
  ctx.fillText(`${n} key ideas · ${Math.round(total)} seconds`, W / 2, H * 0.4 + lines.length * 70 * u + 30 * u);
  ctx.textAlign = 'left';
}

function drawScene(ctx, W, H, lt, u, S, sc, i, n, img, dur, portrait) {
  const a = ease(lt / 0.6);
  const out = lt > dur - 0.4 ? clamp((dur - lt) / 0.4) : 1;
  ctx.globalAlpha = a * out;
  const pad = 60 * u;
  let ix, iy, iw, ih, tx, ty, tw;
  if (portrait) {
    ix = pad; iy = 120 * u; iw = W - pad * 2; ih = H * 0.36;
    tx = pad; ty = iy + ih + 50 * u; tw = W - pad * 2;
  } else {
    ix = pad; iy = 80 * u; iw = W * 0.36; ih = H - 180 * u;
    tx = ix + iw + 60 * u; ty = 110 * u; tw = W - tx - pad;
  }
  // page image card with Ken Burns
  if (img) {
    ctx.save();
    const lift = (1 - a) * 40 * u;
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 40 * u; ctx.shadowOffsetY = 16 * u;
    roundRect(ctx, ix, iy + lift, iw, ih, 22 * u);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    const k = 1.05 + 0.12 * (lt / dur);
    const s = Math.max(iw / img.width, ih / img.height) * k;
    const dw = img.width * s, dh = img.height * s;
    const pan = (lt / dur) * Math.max(0, dh - ih) * 0.35;
    ctx.drawImage(img, ix + (iw - dw) / 2, iy + lift - pan, dw, dh);
    ctx.restore();
  }
  // number badge
  const slide = (1 - a) * 50 * u;
  ctx.fillStyle = S.accent;
  ctx.font = `800 ${28 * u}px ${FONT}`;
  ctx.fillText(`${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`, tx + slide, ty);
  // title
  ctx.fillStyle = S.text;
  ctx.font = `800 ${50 * u}px ${FONT}`;
  const tl = wrap(ctx, sc.title, tw, 2);
  tl.forEach((l, k) => ctx.fillText(l, tx + slide, ty + 50 * u + k * 58 * u));
  const by = ty + 60 * u + tl.length * 58 * u + 10 * u;
  // underline
  const ul = ctx.createLinearGradient(tx, 0, tx + 160 * u, 0);
  ul.addColorStop(0, S.blobs[0]); ul.addColorStop(1, S.blobs[1]);
  ctx.fillStyle = ul; ctx.fillRect(tx, by, 160 * u * ease((lt - 0.3) / 0.6), 6 * u);
  // typewriter body
  ctx.font = `500 ${30 * u}px ${FONT}`;
  ctx.fillStyle = rgba(S.text, 0.88);
  const reveal = Math.floor(sc.text.length * clamp((lt - 0.5) / (dur * 0.55)));
  const lines = wrap(ctx, sc.text, tw, portrait ? 9 : 8);
  let left = reveal;
  lines.forEach((l, k) => {
    if (left <= 0) return;
    const part = l.slice(0, left);
    left -= l.length + 1;
    ctx.fillText(part, tx, by + 34 * u + k * 42 * u);
  });
  // page tag
  ctx.font = `700 ${18 * u}px ${FONT}`;
  const tag = `PAGE ${sc.page}`;
  const tgw = ctx.measureText(tag).width + 28 * u;
  roundRect(ctx, portrait ? ix + 16 * u : ix + 16 * u, iy + 16 * u, tgw, 34 * u, 17 * u);
  ctx.fillStyle = rgba('#000000', 0.55); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(tag, ix + 30 * u, iy + 24 * u);
}

function drawOutro(ctx, W, H, lt, u, S, scenes) {
  const a = ease(lt / 0.6) * (lt > OUTRO - 0.6 ? clamp((OUTRO - lt) / 0.6) : 1);
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.fillStyle = S.text;
  ctx.font = `800 ${48 * u}px ${FONT}`;
  ctx.fillText('Recap', W / 2, H * 0.14);
  ctx.font = `600 ${26 * u}px ${FONT}`;
  const show = scenes.slice(0, 8);
  const gap = Math.min(54 * u, (H * 0.6) / Math.max(1, show.length));
  show.forEach((s, i) => {
    const k = ease((lt - 0.3 - i * 0.15) / 0.4);
    ctx.globalAlpha = a * k;
    ctx.fillStyle = S.accent;
    ctx.fillText(`✓  ${s.title}`, W / 2 + (1 - k) * 30 * u, H * 0.26 + i * gap);
  });
  ctx.globalAlpha = a;
  ctx.fillStyle = rgba(S.text, 0.6);
  ctx.font = `600 ${20 * u}px ${FONT}`;
  ctx.fillText('Made with Folio', W / 2, H * 0.88);
  ctx.textAlign = 'left';
}

// Generative ambient soundtrack routed into any AudioNode (speakers or a recorder).
export function makeMusic(ac, dest, total) {
  const now = ac.currentTime + 0.05;
  const master = ac.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.22, now + 1.2);
  master.gain.setValueAtTime(0.22, now + Math.max(1.3, total - 1.5));
  master.gain.exponentialRampToValueAtTime(0.0001, now + total);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 1800;
  lp.connect(master); master.connect(dest);
  const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  const bar = 2.4;
  const note = (f, start, len, vol, type) => {
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.3, len / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, start + len);
    o.connect(g).connect(lp); o.start(start); o.stop(start + len + 0.05);
  };
  for (let b = 0; b * bar < total; b++) {
    const ch = chords[b % chords.length];
    const s = now + b * bar;
    ch.forEach((f) => note(f, s, bar + 0.4, 0.05, 'triangle'));
    note(ch[0] / 2, s, bar, 0.09, 'sine');
    for (let k = 0; k < 8; k++) note(ch[[0, 1, 2, 1][k % 4]] * 2, s + k * (bar / 8), 0.35, 0.025, 'sine');
  }
  return master;
}

export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const list = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}
