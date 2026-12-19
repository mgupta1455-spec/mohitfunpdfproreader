import { useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { InstallCard } from './Install.jsx';
import { saveDoc, deleteDoc, uid, storageInfo, askPersistentStorage, fmtBytes } from '../lib/db.js';
import { openPdf, thumbnail } from '../lib/pdf.js';
import { useApp } from '../lib/settings.jsx';
import { sfx } from '../lib/sound.js';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};
const fmtSize = fmtBytes;

export default function Library({ docs, refresh, open }) {
  const g = useApp();
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState('');

  async function addFiles(files) {
    const pdfs = [...files].filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (!pdfs.length) { g.toast('Please choose a PDF file', 'bad', '📄'); return; }
    askPersistentStorage();
    for (const f of pdfs) {
      try {
        const space = await storageInfo();
        if (space && space.quota && f.size > space.free * 0.95) {
          g.toast(`Not enough device storage for ${f.name} (${fmtBytes(f.size)}). Free some space or remove PDFs.`, 'bad', '💾');
          continue;
        }
        setBusy(`Opening ${f.name} (${fmtBytes(f.size)})…`);
        // The File is read lazily – even a 1 GB PDF is never loaded into memory at once.
        const pdf = await openPdf(f);
        setBusy(`Saving ${pdf.numPages.toLocaleString()} pages to your library…`);
        const meta = {
          id: uid(), name: f.name.replace(/\.pdf$/i, ''), size: f.size, pages: pdf.numPages,
          added: Date.now(), opened: Date.now(), lastPage: 1, read: [], bookmarks: [], best: 0,
          thumb: await thumbnail(pdf).catch(() => ''),
        };
        pdf.destroy();
        await saveDoc(meta, f);
        sfx.whoosh();
        g.toast(`Added “${meta.name}”`, 'good', '📄');
      } catch (e) {
        console.error(e);
        const msg = e?.name === 'PasswordException' ? 'it is password-protected'
          : /quota|storage|abort/i.test(String(e?.message || e?.name)) ? 'device storage is full'
          : 'it may be damaged or not a real PDF';
        g.toast(`Couldn't add ${f.name}: ${msg}`, 'bad', '⚠️');
      }
    }
    setBusy('');
    refresh();
  }

  async function loadSample() {
    setBusy('Loading sample…');
    const r = await fetch('/sample.pdf');
    const blob = await r.blob();
    await addFiles([new File([blob], 'A Short Guide to the Solar System.pdf', { type: 'application/pdf' })]);
  }

  async function remove(d) {
    if (!confirm(`Remove “${d.name}” from your library?`)) return;
    await deleteDoc(d.id);
    sfx.pop();
    refresh();
  }

  return (
    <div className="page library">
      <header className="hero card glass">
        <div className="grow">
          <p className="muted small">{greeting()} 👋</p>
          <h1 className="display">Read it. <span className="grad">Quiz it. Watch it.</span></h1>
          <p className="muted">Open a PDF of any size, then synthesize it into a summary, Q&amp;A or a short video.</p>
          <div className="feature-pills">
            <span className="pill"><Icon name="book" size={14} />Smart reader</span>
            <span className="pill"><Icon name="summary" size={14} />Synthesize</span>
            <span className="pill"><Icon name="brain" size={14} />PDF → Q&amp;A</span>
            <span className="pill"><Icon name="film" size={14} />PDF → Video</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="ha-page p1" /><div className="ha-page p2" /><div className="ha-page p3"><Icon name="sparkle" size={28} /></div>
        </div>
      </header>

      <InstallCard />

      <label
        className={`drop card ${drag ? 'drag' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
      >
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <div className="drop-ic"><Icon name="upload" size={30} /></div>
        <div>
          <b>{busy || 'Drop a PDF here or tap to browse'}</b>
          <div className="muted small">Any size – large files stream page by page · stored privately on this device</div>
        </div>
        {busy && <div className="spinner" />}
      </label>

      <div className="section-head">
        <h2>Your library</h2>
        <span className="muted small">{docs.length} document{docs.length === 1 ? '' : 's'}</span>
      </div>

      {!docs.length && (
        <div className="empty card">
          <div className="empty-art"><span>📚</span></div>
          <p>Your shelf is empty. Add a PDF or try our sample.</p>
          <button className="btn primary" onClick={loadSample} disabled={!!busy}><Icon name="sparkle" size={18} />Try a sample PDF</button>
        </div>
      )}

      <div className="grid">
        {docs.map((d, i) => {
          const pct = Math.round(((d.read?.length || 0) / d.pages) * 100);
          return (
            <article key={d.id} className="doc card" style={{ animationDelay: `${i * 60}ms` }}>
              <button className="doc-cover" onClick={() => open('reader', d.id)} aria-label={`Read ${d.name}`}>
                <img src={d.thumb} alt="" loading="lazy" />
                <span className="doc-pages">{d.pages} p</span>
                {d.best > 0 && <span className="doc-best">Quiz best {d.best}%</span>}
              </button>
              <div className="doc-body">
                <h3 title={d.name}>{d.name}</h3>
                <div className="muted tiny">{fmtSize(d.size)} · {pct}% read</div>
                <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                <div className="doc-actions">
                  <button className="btn sm" onClick={() => open('reader', d.id)}><Icon name="book" size={16} />Read</button>
                  <button className="btn sm" onClick={() => open('synth', d.id)}><Icon name="summary" size={16} />Synthesize</button>
                  <button className="btn sm" onClick={() => open('quiz', d.id)}><Icon name="brain" size={16} />Q&A</button>
                  <button className="btn sm" onClick={() => open('video', d.id)}>
                    <Icon name="film" size={16} />Video
                  </button>
                  <button className="icon-btn danger" onClick={() => remove(d)} aria-label="Delete"><Icon name="trash" size={16} /></button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {docs.length > 0 && (
        <button className="btn ghost sample-link" onClick={loadSample} disabled={!!busy}><Icon name="plus" size={16} />Add sample PDF</button>
      )}
    </div>
  );
}
