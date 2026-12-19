// Offline "Synthesize" engine – an extractive summarizer that scales to very large PDFs.
// Produces: overview, key points, section-by-section summaries, key terms, key facts and stats.
// Pure JS (no DOM), so it runs inside a Web Worker without freezing the UI.
import { stats, scoreSentence, STOP } from './qa.js';

export const LEVELS = {
  brief: { overview: 3, points: 5, sections: 6, perSection: 1, terms: 16, facts: 6 },
  standard: { overview: 5, points: 8, sections: 10, perSection: 2, terms: 24, facts: 10 },
  detailed: { overview: 8, points: 14, sections: 16, perSection: 3, terms: 36, facts: 16 },
};

const SENT_RE = /(?:[^.!?]|[.](?=\d))+[.!?]+["”')\]]*/g;
const FACT_RE = /\b\d[\d,.]*\s*(?:%|percent|million|billion|thousand|km|kg|mph|years?|days?|hours?|minutes?|degrees|°)|\b(?:1[5-9]|20)\d\d\b/i;

const tokens = (s) => new Set((s.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []).filter((w) => !STOP.has(w)));
function jaccard(a, b) {
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i || 1);
}

function isHeading(l) {
  const words = l.split(' ');
  if (words.length > 9 || l.length < 3 || l.length > 80) return false;
  if (/[.,;:!?]$/.test(l) || !/[A-Za-z]{3}/.test(l) || !/^[A-Z0-9]/.test(l)) return false;
  if (/^(chapter|section|part|appendix|unit|lesson)\b/i.test(l) || /^\d+(\.\d+)*\.?\s+[A-Z]/.test(l)) return true;
  const caps = words.filter((w) => /^[A-Z0-9]/.test(w) || STOP.has(w.toLowerCase())).length;
  return caps / words.length >= 0.75 && words.length >= 1;
}

// Splits pages into an ordered stream of headings and sentences.
function parse(pages) {
  const items = [];
  pages.forEach((t, pi) => {
    const lines = (t || '').replace(/-\n(\w)/g, '$1').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    let buf = '';
    const flush = () => {
      if (!buf) return;
      for (const raw of buf.match(SENT_RE) || []) {
        const s = raw.trim();
        const w = s.split(' ').length;
        const letters = (s.match(/[A-Za-z]/g) || []).length;
        if (w >= 6 && w <= 60 && letters / s.length > 0.55 && !/https?:|www\.|©/.test(s)) items.push({ kind: 's', s, page: pi + 1 });
      }
      buf = '';
    };
    for (const l of lines) {
      if (isHeading(l)) { flush(); items.push({ kind: 'h', s: l.replace(/^\d+(\.\d+)*\.?\s+/, ''), page: pi + 1 }); }
      else buf += (buf ? ' ' : '') + l;
    }
    flush();
  });
  return items;
}

// Maximal Marginal Relevance: important but non-repetitive sentences.
function mmr(cands, k, lambda = 0.72) {
  const pool = cands.slice(0, Math.max(k * 10, 80)).map((c) => ({ ...c, tok: c.tok || tokens(c.s) }));
  const top = pool[0]?.score || 1;
  const chosen = [];
  while (chosen.length < k && pool.length) {
    let best = -Infinity, bi = 0;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i];
      let sim = 0;
      for (const x of chosen) sim = Math.max(sim, jaccard(c.tok, x.tok));
      const v = lambda * (c.score / top) - (1 - lambda) * sim;
      if (v > best) { best = v; bi = i; }
    }
    const [c] = pool.splice(bi, 1);
    if (chosen.every((x) => jaccard(c.tok, x.tok) < 0.6)) chosen.push(c);
  }
  return chosen;
}

const byScore = (a, b) => b.score - a.score;
const byPos = (a, b) => a.i - b.i;
const trim = (s, n = 260) => (s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s);

function buildSections(items, sents, L, nPages, st) {
  // Headings that repeat on many pages are running headers/footers – ignore them.
  const norm = (h) => h.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
  const exact = new Map(), loose = new Map();
  items.forEach((it) => {
    if (it.kind !== 'h') return;
    exact.set(it.s, (exact.get(it.s) || 0) + 1);
    loose.set(norm(it.s), (loose.get(norm(it.s)) || 0) + 1);
  });
  const running = (h) => exact.get(h) > 3 || loose.get(norm(h)) > Math.max(3, nPages * 0.15);
  const heads = new Set(items.filter((it) => it.kind === 'h' && (nPages <= 4 || !running(it.s))));

  let groups = [];
  if (heads.size >= 2) {
    let cur = { title: 'Introduction', sents: [] };
    for (const it of items) {
      if (it.kind === 'h' && heads.has(it)) {
        if (cur.sents.length) groups.push(cur);
        cur = { title: it.s, sents: [] };
      } else if (it.kind === 's') cur.sents.push(it.ref);
    }
    if (cur.sents.length) groups.push(cur);
  }
  if (groups.length < 2) {
    // Fall back to equal page ranges
    const count = Math.min(L.sections, Math.max(1, Math.ceil(nPages / 2)));
    const size = Math.ceil(nPages / count);
    for (let p = 1; p <= nPages; p += size) {
      const to = Math.min(nPages, p + size - 1);
      groups.push({ title: null, sents: sents.filter((x) => x.page >= p && x.page <= to), from: p, to });
    }
    groups = groups.filter((g) => g.sents.length);
  }
  // Merge down to at most L.sections groups, balancing by sentence count.
  if (groups.length > L.sections) {
    const total = groups.reduce((n, g) => n + g.sents.length, 0);
    const target = total / L.sections;
    const merged = [];
    let cur = null;
    for (const g of groups) {
      if (!cur) cur = { title: g.title, more: 0, sents: [...g.sents] };
      else { cur.sents.push(...g.sents); cur.more++; }
      if (cur.sents.length >= target && merged.length < L.sections - 1) { merged.push(cur); cur = null; }
    }
    if (cur) merged.push(cur);
    groups = merged;
  }
  return groups.map((g) => {
    const from = g.from || g.sents[0].page;
    const to = g.to || g.sents[g.sents.length - 1].page;
    let title = g.title;
    if (!title) {
      const local = stats(g.sents);
      const phrase = [...local.caps.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const word = [...local.freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      title = phrase || (word ? word[0].toUpperCase() + word.slice(1) : `Pages ${from}–${to}`);
    }
    if (g.more) title += ` (+${g.more} more)`;
    const picked = mmr([...g.sents].sort(byScore), L.perSection).sort(byPos);
    return { title, from, to, summary: picked.map((x) => trim(x.s, 320)) };
  });
}

function keyTerms(sents, st, L) {
  const wordPages = new Map();
  for (const x of sents) {
    for (const w of tokens(x.s)) {
      if (w.length < 5) continue;
      let set = wordPages.get(w);
      if (!set) wordPages.set(w, (set = new Set()));
      if (set.size < 500) set.add(x.page);
    }
  }
  const out = [];
  const phrases = [...st.caps.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(L.terms * 0.45));
  for (const [p, c] of phrases) out.push({ term: p, count: c, page: sents.find((x) => x.s.includes(p))?.page || 1 });
  const lowerPhrases = out.map((o) => o.term.toLowerCase());
  const words = [...st.freq.entries()]
    .filter(([w, c]) => c >= 2 && w.length >= 5 && !lowerPhrases.some((p) => p.includes(w)))
    .map(([w, c]) => ({ w, c, score: c * Math.log(1 + (wordPages.get(w)?.size || 1)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, L.terms - out.length);
  for (const { w, c } of words) {
    out.push({ term: w, count: c, page: [...(wordPages.get(w) || [1])].sort((a, b) => a - b)[0] });
  }
  return out.sort((a, b) => b.count - a.count);
}

export function synthesize(pages, detail = 'standard') {
  const L = LEVELS[detail] || LEVELS.standard;
  const items = parse(pages);
  const sents = [];
  items.forEach((it) => { if (it.kind === 's') { const x = { s: it.s, page: it.page, i: sents.length }; it.ref = x; sents.push(x); } });
  const words = pages.reduce((n, p) => n + ((p || '').match(/\S+/g)?.length || 0), 0);
  const base = { stats: { pages: pages.length, words, minutes: Math.max(1, Math.round(words / 230)), sentences: sents.length } };
  if (sents.length < 3) return { ...base, empty: true, overview: [], points: [], sections: [], terms: [], facts: [] };

  const st = stats(sents);
  for (const x of sents) {
    const w = x.s.split(' ').length;
    x.score = scoreSentence(x.s, st.freq) * (w >= 10 && w <= 35 ? 1 : 0.8);
  }
  const ranked = [...sents].sort(byScore);

  const overview = mmr(ranked, L.overview).sort(byPos);
  const used = new Set(overview.map((x) => x.i));
  const points = mmr(ranked.filter((x) => !used.has(x.i)), L.points).sort(byPos);
  points.forEach((x) => used.add(x.i));
  const factCands = ranked.filter((x) => FACT_RE.test(x.s) && !used.has(x.i)).map((x) => ({ ...x, score: x.score + 0.3 }));
  const facts = mmr(factCands, L.facts).sort(byPos);

  return {
    ...base,
    overview: overview.map((x) => trim(x.s, 360)),
    points: points.map((x) => ({ text: trim(x.s), page: x.page })),
    sections: buildSections(items, sents, L, pages.length, st),
    terms: keyTerms(sents, st, L),
    facts: facts.map((x) => ({ text: trim(x.s), page: x.page })),
  };
}

// ---------- Exports ----------
export function synthToMarkdown(name, r) {
  const L = [`# ${name} – Synthesis`, '', `*${r.stats.pages} pages · ${r.stats.words.toLocaleString()} words · ~${r.stats.minutes} min read*`, ''];
  L.push('## Overview', '', r.overview.join(' '), '');
  if (r.points.length) { L.push('## Key points', ''); r.points.forEach((p) => L.push(`- ${p.text}${p.page ? ` *(p. ${p.page})*` : ''}`)); L.push(''); }
  if (r.sections.length) {
    L.push('## Section by section', '');
    r.sections.forEach((s) => { L.push(`### ${s.title} (pages ${s.from}–${s.to})`, '', s.summary.join(' '), ''); });
  }
  if (r.facts.length) { L.push('## Key facts & figures', ''); r.facts.forEach((f) => L.push(`- ${f.text} *(p. ${f.page})*`)); L.push(''); }
  if (r.terms.length) L.push('## Key terms', '', r.terms.map((t) => `${t.term} (${t.count})`).join(' · '), '');
  return L.join('\n');
}

export function synthToText(name, r) {
  return synthToMarkdown(name, r).replace(/^#+\s*/gm, '').replace(/\*/g, '');
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function synthToCSV(r) {
  const rows = [['type', 'title', 'text', 'page_from', 'page_to', 'count']];
  rows.push(['overview', '', r.overview.join(' '), '', '', '']);
  r.points.forEach((p, i) => rows.push(['key_point', `Point ${i + 1}`, p.text, p.page || '', p.page || '', '']));
  r.sections.forEach((s) => rows.push(['section', s.title, s.summary.join(' '), s.from, s.to, '']));
  r.facts.forEach((f) => rows.push(['fact', '', f.text, f.page, f.page, '']));
  r.terms.forEach((t) => rows.push(['term', t.term, '', t.page, '', t.count]));
  return '\uFEFF' + rows.map((r2) => r2.map(csvCell).join(',')).join('\r\n');
}
