import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { getFile } from '../lib/db.js';
import { openPdf, pageCanvas } from '../lib/pdf.js';
import { getDocText } from '../lib/doctext.js';
import { compute } from '../lib/compute.js';
import { STYLES, drawFrame, totalTime, makeMusic, pickMime, sceneAt } from '../lib/video.js';
import { useApp, confetti } from '../lib/settings.jsx';
import { sfx } from '../lib/sound.js';

const FORMATS = { landscape: [1280, 720], portrait: [720, 1280] };

export default function VideoStudio({ meta, onBack }) {
  const g = useApp();
  const [ready, setReady] = useState(false);
  const [loadMsg, setLoadMsg] = useState('Opening your PDF…');
  const [error, setError] = useState('');
  const [style, setStyle] = useState('aurora');
  const [format, setFormat] = useState('landscape');
  const [count, setCount] = useState(5);
  const [dur, setDur] = useState(5);
  const [narrate, setNarrate] = useState(true);
  const [music, setMusic] = useState(true);
  const [scenes, setScenes] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [exporting, setExporting] = useState(null);
  const [output, setOutput] = useState(null);
  const canvasRef = useRef(null);
  const pdfRef = useRef(null);
  const pagesRef = useRef([]);
  const images = useRef({});
  const raf = useRef(0);
  const tRef = useRef(0);
  const lastScene = useRef(-2);
  const previewAudio = useRef(null);

  const [W, H] = FORMATS[format];
  const total = totalTime(scenes.length, dur);
  const opts = { scenes, images: images.current, style, dur, title: meta.name, watermark: false };

  useEffect(() => {
    let alive = true;
    const token = { cancelled: false };
    (async () => {
      try {
        const pdf = await openPdf(await getFile(meta.id));
        if (!alive) { pdf.destroy(); return; }
        pdfRef.current = pdf;
        pagesRef.current = await getDocText(meta.id, pdf, ({ done, total, eta }) =>
          alive && setLoadMsg(`Reading page ${done.toLocaleString()} of ${total.toLocaleString()}${eta > 3 ? ` · ~${eta}s left` : ''}`), token);
        if (alive) { setLoadMsg('Directing your video…'); setReady(true); }
      } catch (e) { if (!alive) return; console.error(e); setError('Could not read this PDF.'); }
    })();
    return () => { alive = false; token.cancelled = true; cancelAnimationFrame(raf.current); speechSynthesis?.cancel(); previewAudio.current?.close?.(); pdfRef.current?.destroy(); };
  }, [meta.id]);

  // Build scenes whenever the count changes
  useEffect(() => {
    if (!ready) return;
    (async () => {
      const pts = await compute('keyPoints', pagesRef.current, count);
      if (!pts.length) { setError('This PDF doesn’t have enough selectable text to build a video.'); return; }
      for (const p of pts) {
        if (!images.current[p.page]) {
          try { images.current[p.page] = await pageCanvas(pdfRef.current, p.page, 720); } catch { /* ignore */ }
        }
      }
      setScenes(pts);
    })();
  }, [ready, count]);

  // Static redraw
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !scenes.length || playing || exporting) return;
    drawFrame(c.getContext('2d'), W, H, tRef.current, opts);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  function stopPreview() {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
    speechSynthesis?.cancel();
    previewAudio.current?.close?.(); previewAudio.current = null;
  }

  function play() {
    if (playing) { stopPreview(); return; }
    sfx.click();
    if (tRef.current >= total - 0.05) tRef.current = 0;
    setPlaying(true);
    lastScene.current = -2;
    if (music) {
      const C = window.AudioContext || window.webkitAudioContext;
      const ac = new C(); previewAudio.current = ac;
      makeMusic(ac, ac.destination, total - tRef.current);
    }
    const start = performance.now() - tRef.current * 1000;
    const ctx = canvasRef.current.getContext('2d');
    const loop = () => {
      const now = (performance.now() - start) / 1000;
      tRef.current = Math.min(now, total);
      drawFrame(ctx, W, H, tRef.current, opts);
      setT(tRef.current);
      const sIdx = sceneAt(tRef.current, scenes.length, dur);
      if (narrate && sIdx !== lastScene.current && 'speechSynthesis' in window) {
        lastScene.current = sIdx;
        speechSynthesis.cancel();
        const line = sIdx === -1 ? meta.name : sIdx < scenes.length ? scenes[sIdx].text : 'That’s a wrap. Thanks for watching.';
        const u = new SpeechSynthesisUtterance(line); u.rate = 1.05; speechSynthesis.speak(u);
      }
      if (now < total) raf.current = requestAnimationFrame(loop);
      else stopPreview();
    };
    raf.current = requestAnimationFrame(loop);
  }

  function scrub(v) {
    stopPreview();
    tRef.current = v; setT(v);
  }

  async function exportVideo() {
    const mime = pickMime();
    const c = canvasRef.current;
    if (mime === null || !c.captureStream) { g.toast('Video export isn’t supported in this browser – try Chrome, Edge or Safari 17+', 'bad', '🎬'); return; }
    stopPreview(); setOutput(null); sfx.whoosh();
    setExporting(0);
    const stream = c.captureStream(30);
    const C = window.AudioContext || window.webkitAudioContext;
    const ac = new C();
    if (music) {
      const dest = ac.createMediaStreamDestination();
      makeMusic(ac, dest, total);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
      const blob = new Blob(chunks, { type });
      setOutput({ url: URL.createObjectURL(blob), blob, ext: type.includes('mp4') ? 'mp4' : 'webm' });
      setExporting(null);
      ac.close();
      g.toast('Your video is ready!', 'good', '🎬');
      sfx.success(); confetti({ count: 140 });
    };
    rec.start(250);
    const ctx = c.getContext('2d');
    const start = performance.now();
    const loop = () => {
      const now = (performance.now() - start) / 1000;
      drawFrame(ctx, W, H, Math.min(now, total), { ...opts, watermark: false });
      setExporting(Math.min(1, now / total));
      if (now < total + 0.2) raf.current = requestAnimationFrame(loop);
      else rec.stop();
    };
    raf.current = requestAnimationFrame(loop);
  }

  async function share() {
    const file = new File([output.blob], `${meta.name}.${output.ext}`, { type: output.blob.type });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: meta.name }); } catch { /* cancelled */ } }
    else g.toast('Sharing isn’t available here – use Download', 'info');
  }

  return (
    <div className="page studio">
      <header className="sub-top">
        <button className="icon-btn" onClick={onBack} aria-label="Back"><Icon name="left" size={22} /></button>
        <div className="grow ellipsis"><b>Video Studio</b><div className="muted tiny ellipsis">{meta.name}</div></div>
      </header>

      {error && <div className="empty card"><p>{error}</p></div>}

      <div className="studio-grid">
        <div className="preview card glass">
          <div className={`screen ${format}`}>
            <canvas ref={canvasRef} width={W} height={H} />
            {(!ready || !scenes.length) && !error && <div className="screen-load"><div className="spinner" /><span>{loadMsg}</span></div>}
            {exporting !== null && (
              <div className="screen-load rec"><span className="rec-dot" />Recording {Math.round(exporting * 100)}%<div className="bar big"><i style={{ width: `${exporting * 100}%` }} /></div><span className="tiny">Keep this tab open</span></div>
            )}
          </div>
          <div className="transport">
            <button className="icon-btn big" onClick={play} disabled={!scenes.length || exporting !== null} aria-label="Play preview"><Icon name={playing ? 'pause' : 'play'} size={22} /></button>
            <input type="range" min="0" max={total} step="0.05" value={t} onChange={(e) => scrub(+e.target.value)} disabled={exporting !== null} />
            <span className="tiny muted mono">{Math.floor(t)}s / {Math.round(total)}s</span>
          </div>
        </div>

        <div className="controls card glass">
          <label className="ctl-label">Style</label>
          <div className="swatches">
            {Object.entries(STYLES).map(([id, s]) => (
              <button key={id} className={`swatch ${style === id ? 'on' : ''}`} onClick={() => { setStyle(id); sfx.click(); }}
                style={{ background: `linear-gradient(135deg, ${s.blobs[0]}, ${s.blobs[1]}, ${s.blobs[2]})` }}><span>{s.name}</span></button>
            ))}
          </div>
          <label className="ctl-label">Format</label>
          <div className="seg">
            <button className={format === 'landscape' ? 'on' : ''} onClick={() => { stopPreview(); setFormat('landscape'); }}>16:9 Landscape</button>
            <button className={format === 'portrait' ? 'on' : ''} onClick={() => { stopPreview(); setFormat('portrait'); }}>9:16 Story</button>
          </div>
          <label className="ctl-label">Key ideas <b>{count}</b></label>
          <input type="range" min="3" max="10" value={count} onChange={(e) => { stopPreview(); setCount(+e.target.value); }} />
          <label className="ctl-label">Seconds per idea <b>{dur}</b></label>
          <input type="range" min="3" max="9" value={dur} onChange={(e) => { stopPreview(); setDur(+e.target.value); }} />
          <div className="toggles">
            <label className="switch"><input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} /><i />Background music</label>
            <label className="switch"><input type="checkbox" checked={narrate} onChange={(e) => setNarrate(e.target.checked)} /><i />Voice narration (preview)</label>
          </div>
          <button className="btn primary wide" onClick={exportVideo} disabled={!scenes.length || exporting !== null}>
            <Icon name="download" />Export video
          </button>
          <p className="muted tiny">Exports {W}×{H} {pickMime()?.includes('mp4') ? 'MP4' : 'WebM'} with music. Voice narration plays in preview only.</p>
        </div>
      </div>

      {output && (
        <div className="card glass output pop-in">
          <video src={output.url} controls playsInline />
          <div className="row gap wrap">
            <a className="btn primary" href={output.url} download={`${meta.name}.${output.ext}`}><Icon name="download" />Download .{output.ext}</a>
            <button className="btn" onClick={share}><Icon name="share" />Share</button>
          </div>
        </div>
      )}
    </div>
  );
}
