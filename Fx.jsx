// Visual effects: aurora background, confetti, toasts, splash screen.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../lib/settings.jsx';

export function Background() {
  return (
    <div className="bg" aria-hidden="true">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />
      <div className="grain" />
    </div>
  );
}

export function Confetti() {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext('2d');
    let parts = [];
    let raf = 0;
    const resize = () => { c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio; };
    resize();
    addEventListener('resize', resize);
    const colors = () => {
      const cs = getComputedStyle(document.documentElement);
      return ['--a1', '--a2', '--a3', '--gold'].map((v) => cs.getPropertyValue(v).trim() || '#fff');
    };
    const loop = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      parts = parts.filter((p) => p.y < c.height + 40 && p.life > 0);
      for (const p of parts) {
        p.vy += 0.25 * devicePixelRatio; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.life--;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.min(1, p.life / 40);
        if (p.shape) ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        else { ctx.beginPath(); ctx.arc(0, 0, p.s / 3, 0, 7); ctx.fill(); }
        ctx.restore();
      }
      raf = parts.length ? requestAnimationFrame(loop) : 0;
    };
    const fire = (e) => {
      const n = e.detail?.count || 120;
      const cols = colors();
      const d = devicePixelRatio;
      for (let i = 0; i < n; i++) {
        const fromLeft = i % 2 === 0;
        parts.push({
          x: fromLeft ? 0 : c.width, y: c.height * 0.7,
          vx: (fromLeft ? 1 : -1) * (6 + Math.random() * 12) * d, vy: -(10 + Math.random() * 14) * d,
          r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, s: (8 + Math.random() * 8) * d,
          color: cols[i % cols.length], shape: Math.random() > 0.4, life: 160 + Math.random() * 60,
        });
      }
      if (!raf) raf = requestAnimationFrame(loop);
    };
    addEventListener('folio:confetti', fire);
    return () => { removeEventListener('folio:confetti', fire); removeEventListener('resize', resize); cancelAnimationFrame(raf); };
  }, []);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.icon && <span className="toast-icon">{t.icon}</span>}{t.text}
        </div>
      ))}
    </div>
  );
}

export function Splash() {
  const [gone, setGone] = useState(false);
  const [hide, setHide] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setHide(true), 1100);
    const b = setTimeout(() => setGone(true), 1600);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (gone) return null;
  return (
    <div className={`splash ${hide ? 'out' : ''}`}>
      <img src="/icons/icon-192.png" alt="" className="splash-logo" />
      <div className="splash-name">Folio</div>
    </div>
  );
}
