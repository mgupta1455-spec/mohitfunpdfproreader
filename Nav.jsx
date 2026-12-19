import Icon from './Icon.jsx';
import { sfx } from '../lib/sound.js';
import { useApp } from '../lib/settings.jsx';

const TABS = [
  { id: 'library', label: 'Library', icon: 'book' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export default function Nav({ active, onNav }) {
  const { settings, update } = useApp();
  return (
    <nav className="nav">
      <div className="brand" onClick={() => onNav('library')}>
        <img src="/icons/icon-192.png" alt="" /><span>Folio</span>
      </div>
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${active === t.id ? 'on' : ''}`}
            onClick={() => { sfx.click(); onNav(t.id); }} aria-label={t.label}>
            <Icon name={t.icon} size={22} /><span>{t.label}</span>
          </button>
        ))}
      </div>
      <div className="nav-stats">
        <button className="icon-btn" title={settings.sound ? 'Mute sounds' : 'Turn sounds on'}
          aria-label="Toggle sound" onClick={() => { update({ sound: !settings.sound }); if (!settings.sound) setTimeout(() => sfx.pop(), 50); }}>
          <Icon name={settings.sound ? 'volume' : 'mute'} />
        </button>
      </div>
    </nav>
  );
}
