// "Install app" support: Android + Windows/Mac/Linux Chrome & Edge (beforeinstallprompt),
// iPhone/iPad (Add to Home Screen) and Mac Safari (Add to Dock).
import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';

let deferred = null;
const listeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isMacSafari = () => /Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|Firefox/.test(navigator.userAgent) && navigator.maxTouchPoints <= 1;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => listeners.delete(f); }, []);
  return {
    canPrompt: !!deferred,
    ios: isIOS() && !isStandalone(),
    macSafari: isMacSafari() && !isStandalone(),
    installed: isStandalone(),
    prompt: async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; force((n) => n + 1); },
  };
}

export function InstallCard() {
  const inst = useInstall();
  const [closed, setClosed] = useState(() => sessionStorage.getItem('folio.install.closed') === '1');
  if (inst.installed || closed || (!inst.canPrompt && !inst.ios && !inst.macSafari)) return null;
  const close = () => { sessionStorage.setItem('folio.install.closed', '1'); setClosed(true); };
  return (
    <div className="install card pop-in">
      <div className="install-ic"><Icon name="phone" size={22} /></div>
      <div className="grow">
        <b>Install Folio</b>
        <div className="muted small">
          {inst.canPrompt ? 'Install on this phone or laptop – opens in its own window and works offline.'
            : inst.ios ? <>Tap <Icon name="share" size={14} /> Share, then “Add to Home Screen”.</>
            : <>In Safari choose File → “Add to Dock”.</>}
        </div>
      </div>
      {inst.canPrompt && <button className="btn primary sm" onClick={inst.prompt}>Install</button>}
      <button className="icon-btn" onClick={close} aria-label="Dismiss"><Icon name="x" size={18} /></button>
    </div>
  );
}
