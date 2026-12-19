// App-wide settings (theme, sound, animation) + toasts. Saved on the device.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setSoundOptions } from './sound.js';

const KEY = 'folio.settings.v2';

export const DEFAULTS = {
  theme: 'aurora', sound: true, volume: 0.7, pack: 'soft', motion: 'full', quizCount: 10, readMode: 'day',
};

export const THEMES = [
  { id: 'aurora', name: 'Aurora', colors: ['#7c5cff', '#22d3ee', '#ff5fa2'] },
  { id: 'sunset', name: 'Sunset', colors: ['#ff7a59', '#ffc857', '#ff4d8d'] },
  { id: 'ocean', name: 'Deep Ocean', colors: ['#00c2a8', '#3b82f6', '#a78bfa'] },
  { id: 'matcha', name: 'Matcha Light', colors: ['#4f9d69', '#2fa4a9', '#e98a5a'] },
];

export const SOUND_PACKS = [
  { id: 'soft', name: 'Soft', desc: 'Gentle chimes' },
  { id: 'arcade', name: 'Arcade', desc: 'Retro 8-bit' },
  { id: 'nature', name: 'Calm', desc: 'Low & mellow' },
];

function load() {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return DEFAULTS; }
}

export const confetti = (o = {}) => {
  if (document.documentElement.dataset.motion === 'reduced') return;
  window.dispatchEvent(new CustomEvent('folio:confetti', { detail: o }));
};

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(load);
  const [toasts, setToasts] = useState([]);

  const update = useCallback((patch) => setSettings((s) => ({ ...s, ...patch })), []);

  const toast = useCallback((text, kind = 'info', icon) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, text, kind, icon }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
    setSoundOptions({ enabled: settings.sound, volume: settings.volume, pack: settings.pack });
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.motion = settings.motion;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--bg').trim() || '#0b0f1f';
  }, [settings]);

  return <Ctx.Provider value={{ settings, update, toast, toasts }}>{children}</Ctx.Provider>;
}
