import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { getFile, updateMeta, getCache } from '../lib/db.js';
import { openPdf, pageText, pageCanvas, MAX_CANVAS_PIXELS } from '../lib/pdf.js';
import { useApp, confetti } from '../lib/settings.jsx';
import { sfx } from '../lib/sound.js';

const MODES = [
  { id: 'day', icon: 'sun', label: 'Day' },
  { id: 'sepia', icon: 'book', label: 'Sepia' },
  { id: 'night', icon: 'moon', label: 'Night' },
];

function Thumb({ pdf, n, active, onClick }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let done = false;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || done) return;
      done = true; io.disconnect();
      try { const c = await pageCanvas(pdf, n, 150); setSrc(c.toDataURL('image/jpeg', 0.7)); } catch { /* ignore */ }
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [pdf, n]);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [active]);
  return (
    <button ref={ref} className={`thumb ${active ? 'on' : ''}`} onClick={onClick}>
      {src ? <img src={src} alt={`Page ${n}`} /> : <div className="thumb-ph shimmer" />}
      <span>{n}</span>
    </button>
  );
}

function chunks(text) {
  const parts = text.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*\s*/g) || [];
  const out = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + p).length > 220) { if (cur) out.push(cur); cur = p; } else cur += p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

export default function Reader({ meta: initial, onBack, open, onChange }) {
  const g = useApp();
  const [meta, setMeta] = useState(initial);
  const metaRef = useRef(initial);
  const [pdf, setPdf] = useState(null);
  const [err, setErr] = useState('');
  const [page, setPage] = useState(initial.lastPage || 1);
  const pageRef = useRef(page);
  const [zoom, setZoom] = useState(0); // 0 = fit width
  const fitRef = useRef(1);
  const mode = g.settings.readMode;
  const [panel, setPanel] = useState(null);
  const [dir, setDir] = useState(1);
  const [flipKey, setFlipKey] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const speakingRef = useRef(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchPage, setSearchPage] = useState(0);
  const [stageW, setStageW] = useState(0);
  const [pageInput, setPageInput] = useState(String(page));
  const canvasRef = useRef(null);
  const stageRef = useRef(null);
  const taskRef = useRef(null);
  const textCache = useRef({});
  const touch = useRef(null);

  const patch = (fn) => {
    const m = fn(metaRef.current);
    metaRef.current = m;
    setMeta(m);
    updateMeta(m).then(() => onChange?.());
  };

  // Load PDF
  useEffect(() => {
    let doc, alive = true;
    (async () => {
      try {
        const file = await getFile(initial.id);
        if (!file) throw new Error('missing file');
        doc = await openPdf(file);
        if (alive) setPdf(doc); else doc.destroy();
        // Re-use text extracted earlier (by Synthesize / Q&A) for instant search on huge PDFs.
        const cached = await getCache(`${initial.id}:text`).catch(() => null);
        if (cached && alive) cached.forEach((t, i) => { textCache.current[i + 1] = t; });
      } catch (e) { console.error(e); setErr('Could not open this PDF.'); }
    })();
    return () => { alive = false; doc?.destroy(); window.speechSynthesis?.cancel(); speakingRef.current = false; };
  }, [initial.id]);

  // Track stage width
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setStageW(Math.round(e.contentRect.width)));
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, []);

  // Render page
  useEffect(() => {
    if (!pdf || !stageW) return;
    let cancelled = false;
    (async () => {
      const p = await pdf.getPage(page);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      const fit = Math.min((stageW - 24) / base.width, 2);
      fitRef.current = fit;
      const scale = zoom || fit;
      const vp = p.getViewport({ scale });
      let dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      // Stay under the browser's maximum canvas size (important on phones when zoomed in).
      const area = vp.width * vp.height * dpr * dpr;
      if (area > MAX_CANVAS_PIXELS) dpr *= Math.sqrt(MAX_CANVAS_PIXELS / area);
      const c = canvasRef.current;
      taskRef.current?.cancel();
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      c.style.width = `${Math.floor(vp.width)}px`;
      c.style.height = `${Math.floor(vp.height)}px`;
      const task = p.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      taskRef.current = task;
      try { await task.promise; } catch { /* cancelled */ }
    })();
    return () => { cancelled = true; };
  }, [pdf, page, zoom, stageW]);

  // Reading progress
  useEffect(() => {
    pageRef.current = page;
    setPageInput(String(page));
    if (!pdf) return;
    const read = metaRef.current.read || [];
    const fresh = !read.includes(page);
    patch((m) => ({ ...m, lastPage: page, opened: Date.now(), read: fresh ? [...read, page] : read }));
    if (fresh && read.length + 1 === pdf.numPages) { g.toast('You finished this document!', 'good', '🎉'); sfx.success(); confetti({ count: 120 }); }
  }, [page, pdf]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (n) => {
    if (!pdf) return;
    n = Math.max(1, Math.min(pdf.numPages, n));
    if (n === pageRef.current) return;
    setDir(n > pageRef.current ? 1 : -1);
    setFlipKey((k) => k + 1);
    sfx.flip();
    pageRef.current = n;
    setPage(n);
  };

  // Keyboard
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); go(pageRef.current + 1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(pageRef.current - 1); }
      if (e.key === '+' || e.key === '=') zoomBy(1.2);
      if (e.key === '-') zoomBy(1 / 1.2);
      if (e.key === 'Escape') setPanel(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  const zoomBy = (f) => setZoom((z) => Math.max(0.3, Math.min(5, (z || fitRef.current) * f)));
  const zoomPct = Math.round(((zoom || fitRef.current) / fitRef.current) * 100);

  const onTouchStart = (e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY, t: Date.now() }; };
  const onTouchEnd = (e) => {
    const s = touch.current; if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    const st = stageRef.current;
    const pannable = st.scrollWidth > st.clientWidth + 4;
    if (!pannable && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - s.t < 600) go(pageRef.current + (dx < 0 ? 1 : -1));
  };

  const setReadMode = (m) => { g.update({ readMode: m }); sfx.click(); };

  const getText = async (n) => (textCache.current[n] ??= await pageText(pdf, n));

  const searchId = useRef(0);
  async function runSearch(q) {
    setQuery(q);
    const id = ++searchId.current;
    if (q.trim().length < 2 || !pdf) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const res = [];
    const lq = q.toLowerCase();
    for (let i = 1; i <= pdf.numPages && res.length < 200; i++) {
      if (id !== searchId.current) return; // a newer search started
      if (i % 25 === 0) { setResults([...res]); setSearchPage(i); }
      const t = (await getText(i)).replace(/\s+/g, ' ');
      let idx = t.toLowerCase().indexOf(lq);
      let count = 0;
      while (idx >= 0 && count < 3) {
        res.push({ page: i, before: t.slice(Math.max(0, idx - 40), idx), hit: t.slice(idx, idx + q.length), after: t.slice(idx + q.length, idx + q.length + 60) });
        idx = t.toLowerCase().indexOf(lq, idx + 1); count++;
      }
    }
    if (id !== searchId.current) return;
    setResults(res);
    setSearching(false);
  }

  async function speakPage(n) {
    const text = (await getText(n)).trim();
    const parts = text ? chunks(text) : ['This page has no readable text.'];
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.rate = 1;
      if (i === parts.length - 1) u.onend = () => {
        if (!speakingRef.current) return;
        if (n < pdf.numPages) { go(n + 1); speakPage(n + 1); } else { speakingRef.current = false; setSpeaking(false); }
      };
      speechSynthesis.speak(u);
    });
  }
  function toggleSpeak() {
    if (!('speechSynthesis' in window)) { g.toast('Read-aloud is not supported in this browser', 'bad'); return; }
    if (speakingRef.current) { speakingRef.current = false; setSpeaking(false); speechSynthesis.cancel(); return; }
    speakingRef.current = true; setSpeaking(true); speechSynthesis.cancel(); speakPage(pageRef.current);
  }

  const marked = meta.bookmarks?.includes(page);
  const toggleMark = () => {
    sfx.pop();
    patch((m) => ({ ...m, bookmarks: marked ? m.bookmarks.filter((b) => b !== page) : [...(m.bookmarks || []), page].sort((a, b) => a - b) }));
    g.toast(marked ? 'Bookmark removed' : `Page ${page} bookmarked`, 'info', '🔖');
  };

  const fullscreen = () => {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.().catch(() => {});
  };

  const togglePanel = (p) => { sfx.click(); setPanel((x) => (x === p ? null : p)); };
  const num = pdf?.numPages || meta.pages;

  return (
    <div className={`reader mode-${mode}`}>
      <div className="reader-progress"><i style={{ width: `${(page / num) * 100}%` }} /></div>
      <header className="reader-top">
        <button className="icon-btn" onClick={onBack} aria-label="Back"><Icon name="left" size={22} /></button>
        <div className="reader-title">
          <b>{meta.name}</b>
          <span className="muted tiny">{meta.read?.length || 0}/{num} pages read</span>
        </div>
        <button className="btn sm" onClick={() => open('synth', meta.id)}><Icon name="summary" size={16} /><span className="hide-xs">Synthesize</span></button>
        <button className="btn sm" onClick={() => open('quiz', meta.id)}><Icon name="brain" size={16} /><span className="hide-xs">Q&A</span></button>
        <button className="btn sm" onClick={() => open('video', meta.id)}><Icon name="film" size={16} /><span className="hide-xs">Video</span></button>
      </header>

      <div className="reader-body">
        {panel && (
          <aside className="side card glass slide-in">
            {panel === 'thumbs' && (
              <div className="thumbs">
                {/* Only ±50 pages around the current one are listed, so 5,000-page PDFs stay smooth. */}
                {pdf && Math.max(1, page - 50) > 1 && <button className="btn sm" onClick={() => go(Math.max(1, page - 100))}>↑ Earlier pages</button>}
                {pdf && Array.from({ length: Math.min(num, page + 50) - Math.max(1, page - 50) + 1 }, (_, k) => {
                  const n = Math.max(1, page - 50) + k;
                  return <Thumb key={n} pdf={pdf} n={n} active={page === n} onClick={() => go(n)} />;
                })}
                {pdf && page + 50 < num && <button className="btn sm" onClick={() => go(Math.min(num, page + 100))}>↓ Later pages</button>}
              </div>
            )}
            {panel === 'search' && (
              <div className="search">
                <input autoFocus placeholder="Search this PDF…" value={query} onChange={(e) => runSearch(e.target.value)} />
                <div className="muted tiny">{searching ? `Searching… page ${searchPage.toLocaleString()} of ${num.toLocaleString()} · ${results.length} found` : query.length > 1 ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'Type at least 2 letters'}</div>
                <div className="results">
                  {results.map((r, i) => (
                    <button key={i} className="result" onClick={() => go(r.page)}>
                      <span className="tiny muted">Page {r.page}</span>
                      <span>…{r.before}<mark>{r.hit}</mark>{r.after}…</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {panel === 'marks' && (
              <div className="marks">
                <h4>Bookmarks</h4>
                {!meta.bookmarks?.length && <p className="muted small">No bookmarks yet. Tap the bookmark icon on any page.</p>}
                {meta.bookmarks?.map((b) => (
                  <button key={b} className="result" onClick={() => go(b)}><Icon name="bookmark" size={14} /> Page {b}</button>
                ))}
              </div>
            )}
          </aside>
        )}

        <div className="stage" ref={stageRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {err && <div className="empty card">{err}</div>}
          {!pdf && !err && <div className="page-skel shimmer" />}
          <div key={flipKey} className={`sheet ${flipKey ? (dir > 0 ? 'flip-next' : 'flip-prev') : 'fade-in'}`}>
            <canvas ref={canvasRef} className="pdf-canvas" />
          </div>
          <button className="edge edge-l" onClick={() => go(page - 1)} aria-label="Previous page" disabled={page <= 1}><Icon name="left" size={28} /></button>
          <button className="edge edge-r" onClick={() => go(page + 1)} aria-label="Next page" disabled={page >= num}><Icon name="right" size={28} /></button>
        </div>
      </div>

      <div className="dock glass">
        <div className="dock-group">
          <button className="icon-btn" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous"><Icon name="left" /></button>
          <form className="pager" onSubmit={(e) => { e.preventDefault(); go(parseInt(pageInput, 10) || page); }}>
            <input inputMode="numeric" value={pageInput} onChange={(e) => setPageInput(e.target.value)} onBlur={() => go(parseInt(pageInput, 10) || page)} aria-label="Page number" />
            <span>/ {num}</span>
          </form>
          <button className="icon-btn" onClick={() => go(page + 1)} disabled={page >= num} aria-label="Next"><Icon name="right" /></button>
        </div>
        <div className="dock-group">
          <button className="icon-btn" onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out"><Icon name="zoomOut" /></button>
          <button className="zoom-lbl" onClick={() => setZoom(0)} title="Fit width">{zoomPct}%</button>
          <button className="icon-btn" onClick={() => zoomBy(1.2)} aria-label="Zoom in"><Icon name="zoomIn" /></button>
        </div>
        <div className="dock-group">
          {MODES.map((m) => (
            <button key={m.id} className={`icon-btn ${mode === m.id ? 'on' : ''}`} onClick={() => setReadMode(m.id)} title={m.label} aria-label={m.label}><Icon name={m.icon} /></button>
          ))}
        </div>
        <div className="dock-group">
          <button className={`icon-btn ${panel === 'thumbs' ? 'on' : ''}`} onClick={() => togglePanel('thumbs')} aria-label="Pages"><Icon name="grid" /></button>
          <button className={`icon-btn ${panel === 'search' ? 'on' : ''}`} onClick={() => togglePanel('search')} aria-label="Search"><Icon name="search" /></button>
          <button className={`icon-btn ${marked ? 'on gold-ic' : ''}`} onClick={toggleMark} aria-label="Bookmark"><Icon name="bookmark" fill={marked ? 'currentColor' : 'none'} /></button>
          <button className={`icon-btn ${panel === 'marks' ? 'on' : ''}`} onClick={() => togglePanel('marks')} aria-label="Bookmarks list"><Icon name="cards" /></button>
          <button className={`icon-btn ${speaking ? 'on pulse' : ''}`} onClick={toggleSpeak} aria-label="Read aloud"><Icon name={speaking ? 'mute' : 'volume'} /></button>
          <button className="icon-btn" onClick={fullscreen} aria-label="Fullscreen"><Icon name="expand" /></button>
        </div>
      </div>
    </div>
  );
}
