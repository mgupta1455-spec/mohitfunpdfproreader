import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { storageInfo, fmtBytes } from '../lib/db.js';
import { useInstall } from './Install.jsx';
import { useApp, THEMES, SOUND_PACKS, DEFAULTS, confetti } from '../lib/settings.jsx';
import { sfx } from '../lib/sound.js';

const READ_MODES = [['day', 'Day', 'sun'], ['sepia', 'Sepia', 'book'], ['night', 'Night', 'moon']];

export default function Settings({ docs, clearLibrary }) {
  const { settings: s, update, toast } = useApp();
  const inst = useInstall();
  const [space, setSpace] = useState(null);
  useEffect(() => { storageInfo().then(setSpace); }, [docs.length]);

  const test = () => { setTimeout(() => { sfx.correct(); setTimeout(sfx.flip, 450); setTimeout(sfx.success, 900); }, 30); };

  return (
    <div className="page settings-page">
      <header className="settings-head">
        <h1 className="display">Settings</h1>
        <p className="muted">Make Folio look, sound and move the way you like.</p>
      </header>

      {/* Appearance */}
      <section className="card glass set-section slide-up">
        <h3><Icon name="sparkle" size={18} />Theme</h3>
        <div className="themes">
          {THEMES.map((t) => (
            <button key={t.id} className={`theme-card card ${s.theme === t.id ? 'on' : ''}`} onClick={() => { update({ theme: t.id }); sfx.pop(); }}>
              <div className="theme-prev" style={{ background: `linear-gradient(135deg, ${t.colors.join(',')})` }}>
                {s.theme === t.id && <span className="theme-check"><Icon name="check" size={16} stroke={3} /></span>}
              </div>
              <b>{t.name}</b>
            </button>
          ))}
        </div>
        <h3><Icon name="book" size={18} />Default reading mode</h3>
        <div className="seg">
          {READ_MODES.map(([id, label, icon]) => (
            <button key={id} className={s.readMode === id ? 'on' : ''} onClick={() => { update({ readMode: id }); sfx.click(); }}>
              <Icon name={icon} size={16} /> {label}
            </button>
          ))}
        </div>
      </section>

      {/* Sound */}
      <section className="card glass set-section slide-up" style={{ animationDelay: '60ms' }}>
        <h3><Icon name="volume" size={18} />Sound effects</h3>
        <label className="switch row-between">
          <span>Play sounds</span>
          <span><input type="checkbox" checked={s.sound} onChange={(e) => update({ sound: e.target.checked })} /><i /></span>
        </label>
        <div className={`set-row ${s.sound ? '' : 'disabled'}`}>
          <span>Volume</span>
          <div className="vol">
            <Icon name="mute" size={16} />
            <input type="range" min="0" max="1" step="0.05" value={s.volume} disabled={!s.sound}
              onChange={(e) => update({ volume: +e.target.value })} onPointerUp={() => sfx.pop()} onKeyUp={() => sfx.pop()} />
            <Icon name="volume" size={16} />
            <span className="mono small">{Math.round(s.volume * 100)}%</span>
          </div>
        </div>
        <div className={`set-row col ${s.sound ? '' : 'disabled'}`}>
          <span>Sound pack</span>
          <div className="packs">
            {SOUND_PACKS.map((p) => (
              <button key={p.id} disabled={!s.sound} className={`pack card ${s.pack === p.id ? 'on' : ''}`}
                onClick={() => { update({ pack: p.id }); test(); }}>
                <b>{p.name}</b><span className="tiny muted">{p.desc}</span>
                <span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>
              </button>
            ))}
          </div>
        </div>
        <button className="btn" onClick={test} disabled={!s.sound}><Icon name="play" size={16} />Test sounds</button>
      </section>

      {/* Animation */}
      <section className="card glass set-section slide-up" style={{ animationDelay: '120ms' }}>
        <h3><Icon name="refresh" size={18} />Animations</h3>
        <div className="seg">
          <button className={s.motion === 'full' ? 'on' : ''} onClick={() => { update({ motion: 'full' }); setTimeout(() => confetti({ count: 80 }), 60); sfx.pop(); }}>Full</button>
          <button className={s.motion === 'reduced' ? 'on' : ''} onClick={() => { update({ motion: 'reduced' }); sfx.click(); }}>Reduced</button>
        </div>
        <p className="muted small">Reduced turns off page flips, floating backgrounds and confetti. Good for older devices and motion sensitivity.</p>
      </section>

      {/* Install */}
      <section className="card glass set-section slide-up" style={{ animationDelay: '180ms' }}>
        <h3><Icon name="phone" size={18} />Install the app</h3>
        {inst.installed ? <p className="muted">Folio is installed on this device. ✅</p> : (
          <>
            {inst.canPrompt && <button className="btn primary" onClick={inst.prompt}><Icon name="download" size={16} />Install Folio on this device</button>}
            <ul className="install-list small">
              <li><b>Android (Chrome):</b> menu ⋮ → <i>Install app</i></li>
              <li><b>iPhone / iPad (Safari):</b> Share → <i>Add to Home Screen</i></li>
              <li><b>Windows / Mac / Linux (Chrome or Edge):</b> install icon in the address bar, or menu → <i>Install Folio</i></li>
              <li><b>Mac (Safari 17+):</b> File → <i>Add to Dock</i></li>
            </ul>
          </>
        )}
      </section>

      {/* Data */}
      <section className="card glass set-section slide-up" style={{ animationDelay: '240ms' }}>
        <h3><Icon name="trash" size={18} />Data</h3>
        {space && space.quota > 0 && (
          <div className="storage">
            <div className="row-between"><span>Device storage used by Folio</span><b className="small">{fmtBytes(space.used)} of {fmtBytes(space.quota)}</b></div>
            <div className="bar big"><i style={{ width: `${Math.min(100, (space.used / space.quota) * 100)}%` }} /></div>
          </div>
        )}
        <div className="row-between">
          <span>{docs.length} PDF{docs.length === 1 ? '' : 's'} stored on this device ({fmtBytes(docs.reduce((n, d) => n + (d.size || 0), 0))})</span>
          <button className="btn sm danger" disabled={!docs.length} onClick={async () => {
            if (!confirm('Delete every PDF from this device?')) return;
            await clearLibrary(); sfx.pop(); toast('Library cleared', 'info', '🧹');
          }}>Clear library</button>
        </div>
        <div className="row-between">
          <span>Reset all settings</span>
          <button className="btn sm ghost" onClick={() => { update(DEFAULTS); sfx.click(); }}>Reset</button>
        </div>
      </section>
    </div>
  );
}
