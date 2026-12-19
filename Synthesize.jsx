import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { getFile, getCache, setCache, updateMeta } from '../lib/db.js';
import { openPdf } from '../lib/pdf.js';
import { getDocText } from '../lib/doctext.js';
import { compute } from '../lib/compute.js';
import { aiSynthesize } from '../lib/synthAI.js';
import { synthToMarkdown, synthToText, synthToCSV } from '../lib/synth.js';
import { useApp, confetti } from '../lib/settings.jsx';
import { sfx } from '../lib/sound.js';

const DETAILS = [['brief', 'Brief'], ['standard', 'Standard'], ['detailed', 'Detailed']];

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

export default function Synthesize({ meta, onBack, open, onChange }) {
  const g = useApp();
  const [detail, setDetail] = useState('standard');
  const [phase, setPhase] = useState('loading');
  const [stage, setStage] = useState('Opening your PDF…');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [openSec, setOpenSec] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [run, setRun] = useState(0); // bump to force regeneration
  const pagesRef = useRef(null);

  useEffect(() => {
    let alive = true, pdf = null;
    const token = { cancelled: false };
    (async () => {
      try {
        setPhase('loading'); setError('');
        const cacheKey = `${meta.id}:synth`;
        if (!run) {
          const cached = await getCache(cacheKey).catch(() => null);
          if (cached?.detail === detail && cached.result) { if (alive) { setResult(cached.result); setPhase('done'); } return; }
        }
        let pages = pagesRef.current;
        if (!pages) {
          pdf = await openPdf(await getFile(meta.id));
          pages = await getDocText(meta.id, pdf, ({ done, total, eta }) => {
            if (!alive) return;
            setProgress((done / total) * 0.6);
            setStage(`Reading page ${done.toLocaleString()} of ${total.toLocaleString()}${eta > 3 ? ` · ~${eta}s left` : ''}`);
          }, token);
          pagesRef.current = pages;
        }
        if (!alive) return;
        setStage('Finding the key ideas…'); setProgress(0.65);
        const offline = { ...(await compute('synthesize', pages, detail)), source: 'offline' };
        if (offline.empty) {
          setError('This PDF has no selectable text (it may be a scanned document), so it can’t be synthesized yet.');
          setPhase('error'); return;
        }
        if (!alive) return;
        setStage('Polishing with AI (if enabled)…'); setProgress(0.7);
        const ai = await aiSynthesize({
          name: meta.name, pages, offline, detail, token,
          onProgress: (p) => alive && (setProgress(0.7 + p * 0.3), setStage(`AI is summarizing section ${Math.max(1, Math.round(p * offline.sections.length))} of ${offline.sections.length}…`)),
        }).catch(() => null);
        const final = ai || offline;
        if (!alive) return;
        setResult(final);
        setPhase('done');
        setCache(cacheKey, { detail, result: final });
        sfx.success();
        confetti({ count: 70 });
      } catch (e) {
        if (!alive) return;
        console.error(e);
        setError('Could not read this PDF.'); setPhase('error');
      } finally {
        pdf?.destroy();
      }
    })();
    return () => { alive = false; token.cancelled = true; speechSynthesis?.cancel(); };
  }, [meta.id, detail, run]);

  const jump = async (page) => {
    if (!page) return;
    sfx.click();
    await updateMeta({ ...meta, lastPage: page });
    await onChange?.();
    open('reader', meta.id);
  };

  const listen = () => {
    if (!('speechSynthesis' in window)) return g.toast('Read-aloud isn’t supported here', 'bad');
    if (speaking) { speechSynthesis.cancel(); setSpeaking(false); return; }
    const text = [result.overview.join(' '), ...result.points.map((p) => p.text)].join(' ');
    const parts = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      if (i === parts.length - 1) u.onend = () => setSpeaking(false);
      speechSynthesis.speak(u);
    });
    setSpeaking(true);
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(synthToText(meta.name, result)); g.toast('Copied to clipboard', 'good', '📋'); sfx.pop(); }
    catch { g.toast('Copy isn’t allowed here – use a download instead', 'bad'); }
  };

  const Top = (
    <header className="sub-top">
      <button className="icon-btn" onClick={onBack} aria-label="Back"><Icon name="left" size={22} /></button>
      <div className="grow ellipsis"><b>Synthesize</b><div className="muted tiny ellipsis">{meta.name}</div></div>
      <div className="seg mini">
        {DETAILS.map(([id, label]) => (
          <button key={id} className={detail === id ? 'on' : ''} disabled={phase === 'loading'} onClick={() => { sfx.click(); setRun(0); setDetail(id); }}>{label}</button>
        ))}
      </div>
    </header>
  );

  if (phase === 'loading') return (
    <div className="page synth">
      {Top}
      <div className="loading card glass center">
        <div className="orbit"><span /><span /><span /><Icon name="summary" size={34} /></div>
        <h3>{stage}</h3>
        <div className="bar big"><i style={{ width: `${progress * 100}%` }} /></div>
        <p className="muted small">{meta.pages.toLocaleString()} pages · large PDFs are read once, then cached on this device</p>
      </div>
    </div>
  );

  if (phase === 'error') return (
    <div className="page synth">{Top}<div className="empty card"><p>{error}</p><button className="btn" onClick={onBack}>Go back</button></div></div>
  );

  const r = result;
  const maxCount = Math.max(...r.terms.map((t) => t.count), 1);

  return (
    <div className="page synth">
      {Top}

      <section className="synth-hero card glass pop-in">
        <div className="row gap wrap">
          <span className={`pill ${r.source === 'ai' ? 'pill-ai' : ''}`}>{r.source === 'ai' ? '✨ AI synthesis' : '⚡ Offline synthesis'}</span>
          <span className="chip"><Icon name="file" size={14} />{r.stats.pages.toLocaleString()} pages</span>
          <span className="chip">{r.stats.words.toLocaleString()} words</span>
          <span className="chip">~{r.stats.minutes.toLocaleString()} min read</span>
          <span className="chip">{r.sections.length} sections</span>
        </div>
        <h2 className="display">Overview</h2>
        <p className="overview">{r.overview.join(' ')}</p>
        <div className="row gap wrap">
          <button className={`btn sm ${speaking ? 'primary' : ''}`} onClick={listen}><Icon name={speaking ? 'mute' : 'volume'} size={16} />{speaking ? 'Stop' : 'Listen'}</button>
          <button className="btn sm" onClick={copy}><Icon name="copy" size={16} />Copy</button>
          <button className="btn sm" onClick={() => download(`${meta.name} - synthesis.md`, synthToMarkdown(meta.name, r), 'text/markdown')}><Icon name="download" size={16} />.md</button>
          <button className="btn sm" onClick={() => download(`${meta.name} - synthesis.txt`, synthToText(meta.name, r), 'text/plain')}><Icon name="download" size={16} />.txt</button>
          <button className="btn sm" onClick={() => download(`${meta.name} - synthesis.csv`, synthToCSV(r), 'text/csv')}><Icon name="download" size={16} />.csv</button>
          <button className="btn sm ghost" onClick={() => { sfx.click(); setRun((n) => n + 1); }}><Icon name="refresh" size={16} />Regenerate</button>
        </div>
      </section>

      <div className="synth-grid">
        <section className="card glass synth-block">
          <h3><Icon name="sparkle" size={18} />Key points</h3>
          <ol className="points">
            {r.points.map((p, i) => (
              <li key={i} style={{ animationDelay: `${i * 60}ms` }}>
                <span>{p.text}</span>
                {p.page && <button className="page-chip" onClick={() => jump(p.page)}>p. {p.page}</button>}
              </li>
            ))}
          </ol>
        </section>

        <section className="card glass synth-block">
          <h3><Icon name="bulb" size={18} />Key facts & figures</h3>
          {!r.facts.length && <p className="muted small">No numeric facts detected.</p>}
          <ul className="facts">
            {r.facts.map((f, i) => (
              <li key={i} style={{ animationDelay: `${i * 60}ms` }}><span>{f.text}</span><button className="page-chip" onClick={() => jump(f.page)}>p. {f.page}</button></li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card glass synth-block">
        <h3><Icon name="book" size={18} />Section by section</h3>
        <div className="timeline">
          {r.sections.map((s, i) => (
            <div key={i} className={`tl-item ${openSec === i ? 'open' : ''}`}>
              <button className="tl-head" onClick={() => { sfx.click(); setOpenSec(openSec === i ? -1 : i); }}>
                <span className="tl-dot">{i + 1}</span>
                <span className="grow"><b>{s.title}</b><span className="muted tiny"> · pages {s.from}–{s.to}</span></span>
                <Icon name="right" size={16} className="tl-chev" />
              </button>
              {openSec === i && (
                <div className="tl-body slide-up">
                  <p>{s.summary.join(' ')}</p>
                  <button className="btn sm" onClick={() => jump(s.from)}><Icon name="book" size={14} />Read this section</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="card glass synth-block">
        <h3><Icon name="search" size={18} />Key terms</h3>
        <div className="cloud">
          {r.terms.map((t, i) => (
            <button key={t.term} className="term" onClick={() => jump(t.page)} title={`${t.count} mentions · first on page ${t.page}`}
              style={{ fontSize: `${12 + (t.count / maxCount) * 14}px`, animationDelay: `${i * 25}ms` }}>{t.term}</button>
          ))}
        </div>
      </section>

      <div className="row gap wrap center">
        <button className="btn primary" onClick={() => open('quiz', meta.id)}><Icon name="brain" size={16} />Turn into Q&A</button>
        <button className="btn" onClick={() => open('video', meta.id)}><Icon name="film" size={16} />Turn into video</button>
      </div>
    </div>
  );
}
