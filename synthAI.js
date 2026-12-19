// AI synthesis (map-reduce) for PDFs of any size, built on top of the offline result.
// Each section is summarized separately (max 16 requests, 3 at a time), then combined.
// Returns null when no AI key is configured or the API is unreachable (e.g. in `npm run dev`).
import { sampleText } from './text.js';

async function post(body, timeout = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch('/api/synthesize', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal,
    });
    if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function aiSynthesize({ name, pages, offline, detail, onProgress, token = {} }) {
  const secs = offline.sections.length ? offline.sections : [{ title: name, from: 1, to: pages.length, summary: [] }];
  const total = secs.length + 1;
  const results = new Array(secs.length);
  const textOf = (s) => sampleText(pages.slice(s.from - 1, s.to), 13000);

  // Probe with the first section – bail out fast if there is no key / no API.
  try {
    results[0] = await post({ mode: 'map', title: name, section: secs[0].title, text: textOf(secs[0]), detail });
  } catch { return null; }
  let done = 1;
  onProgress?.(done / total);

  let next = 1;
  const runner = async () => {
    while (next < secs.length) {
      if (token.cancelled) throw new Error('cancelled');
      const i = next++;
      try {
        results[i] = await post({ mode: 'map', title: name, section: secs[i].title, text: textOf(secs[i]), detail });
      } catch {
        results[i] = { title: secs[i].title, summary: secs[i].summary.join(' '), points: [] }; // offline fallback
      }
      onProgress?.(++done / total);
    }
  };
  await Promise.all([runner(), runner(), runner()]);

  const sections = secs.map((s, i) => ({
    ...s,
    title: results[i]?.title || s.title,
    summary: results[i]?.summary ? [results[i].summary] : s.summary,
  }));

  let overview = offline.overview;
  let points = offline.points;
  try {
    const red = await post({ mode: 'reduce', title: name, detail, sections: sections.map((s) => ({ title: s.title, summary: s.summary.join(' ') })) });
    if (red.overview) overview = [red.overview];
    if (red.points?.length) points = red.points.map((t) => ({ text: t }));
  } catch { /* keep offline overview */ }
  onProgress?.(1);

  return { ...offline, source: 'ai', overview, points, sections };
}
