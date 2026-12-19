import { sampleText } from './text.js';

// Q&A engine. Hybrid: tries the AI endpoint (/api/qa) first, falls back to a free,
// fully offline generator that builds fill-in-the-blank, true/false and definition questions.

export const STOP = new Set(('a an the and or but if then else of to in on at by for with from as is are was were be been being this that these ' +
  'those it its into than which who whom whose what when where why how all any both each few more most other some such no nor not only ' +
  'own same so too very can will just should now also may might must shall would could our we you your they them their he she his her ' +
  'i me my do does did done have has had having about above after again against below between during before over under further once ' +
  'here there out up down off per via within without upon among while because until whether however therefore thus etc using used use ' +
  'one two three new many much make made like even well still often called known about around through every another').split(/\s+/));

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Treat short lines without end punctuation (headings, captions) as hard breaks.
function clean(t) {
  const lines = t.replace(/-\n(\w)/g, '$1').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines
    .map((l) => (l.split(/\s+/).length <= 8 && !/[.!?:;,]$/.test(l) ? `\n${l}\n` : l))
    .join(' ')
    .split('\n')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function sentencesOf(pages) {
  const out = [];
  pages.forEach((t, pi) => {
    const parts = clean(t).split('\n').flatMap((para) => para.match(/(?:[^.!?]|[.](?=\d))+[.!?]+["”')\]]*/g) || []);
    parts.forEach((s) => {
      s = s.trim();
      const words = s.split(' ').length;
      const letters = (s.match(/[A-Za-z]/g) || []).length;
      if (words >= 7 && words <= 45 && letters / s.length > 0.6 && !/https?:|www\.|@|©/.test(s)) {
        out.push({ s, page: pi + 1 });
      }
    });
  });
  return out;
}

export function stats(sents) {
  const freq = new Map();
  const caps = new Map();
  const nums = new Set();
  for (const { s } of sents) {
    (s.match(/[A-Za-z][A-Za-z'-]+/g) || []).forEach((w) => {
      const lw = w.toLowerCase();
      if (lw.length < 4 || STOP.has(lw)) return;
      freq.set(lw, (freq.get(lw) || 0) + 1);
    });
    (s.match(/\b[A-Z][a-z]+(?:\s+(?:of\s+)?[A-Z][a-z]+)+\b|\b[A-Z]{2,}\b/g) || []).forEach((p) => {
      p = p.replace(/^(The|A|An|In|On|At|This|These)\s+/, '');
      if (p.length > 2 && /\s|^[A-Z]{2,}$/.test(p)) caps.set(p, (caps.get(p) || 0) + 1);
    });
    (s.match(/\b\d[\d,.]*\b/g) || []).forEach((n) => nums.add(n.replace(/[.,]$/, '')));
  }
  return { freq, caps, nums: [...nums] };
}

export function scoreSentence(s, freq) {
  const words = (s.match(/[A-Za-z][A-Za-z'-]+/g) || []).map((w) => w.toLowerCase());
  const sum = words.reduce((acc, w) => acc + (STOP.has(w) || w.length < 4 ? 0 : Math.log(1 + (freq.get(w) || 0))), 0);
  return sum / Math.sqrt(words.length || 1);
}

export function pickTerm(s, st, usedTerms = new Set()) {
  const cands = [];
  (s.match(/\b\d[\d,.]*\b/g) || []).forEach((n) => {
    n = n.replace(/[.,]$/, '');
    if (n.length >= 2) cands.push({ term: n, kind: 'num', score: 3 });
  });
  for (const [p, c] of st.caps) {
    if (s.includes(p) && !s.startsWith(p + ' ')) cands.push({ term: p, kind: 'cap', score: 2.5 + c * 0.3 });
    else if (s.includes(p) && p.includes(' ')) cands.push({ term: p, kind: 'cap', score: 2 + c * 0.3 });
  }
  (s.match(/[A-Za-z][A-Za-z'-]+/g) || []).forEach((w, i) => {
    const lw = w.toLowerCase();
    const f = st.freq.get(lw) || 0;
    if (i === 0 || lw.length < 5 || STOP.has(lw) || f < 2) return;
    cands.push({ term: w, kind: 'word', score: Math.log(1 + f) + lw.length / 10 });
  });
  cands.forEach((c) => { if (usedTerms.has(c.term.toLowerCase())) c.score -= 2.5; });
  cands.sort((a, b) => b.score - a.score);
  return cands[0];
}

function distractorsFor(term, kind, st) {
  let pool = [];
  if (kind === 'num') {
    const n = parseFloat(term.replace(/,/g, ''));
    pool = st.nums.filter((x) => x !== term && x.length >= 2);
    if (!isNaN(n)) {
      const isYear = /^(1[5-9]|20)\d\d$/.test(term);
      const fmt = (v) => (term.includes(',') ? Math.round(v).toLocaleString('en-US') : String(Number.isInteger(n) ? Math.round(v) : +v.toFixed(1)));
      const gen = isYear ? [n - 3, n + 5, n - 11, n + 14] : [n * 0.5, n * 1.5, n * 2, n * 0.25, n + 10];
      pool = shuffle(pool).slice(0, 2).concat(gen.map(fmt));
    }
  } else if (kind === 'cap') {
    pool = [...st.caps.keys()].filter((p) => p !== term && !p.includes(term) && !term.includes(p));
  } else {
    const len = term.length;
    pool = [...st.freq.entries()]
      .filter(([w, f]) => f >= 1 && w !== term.toLowerCase() && Math.abs(w.length - len) <= 4 && !STOP.has(w))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([w]) => (term[0] === term[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w));
  }
  const uniq = [...new Set(pool.map(String))].filter((x) => x && x.toLowerCase() !== term.toLowerCase());
  return shuffle(uniq).slice(0, 3);
}

const DEF_RE = /^(?:The |An? )?([A-Z][A-Za-z0-9\- ]{2,40}?)\s+(is|are|refers to|means)\s+(?:a |an |the )?(.{12,160})[.!?]$/;

export function generateOffline(pages, count = 10) {
  const sents = sentencesOf(pages);
  if (sents.length < 3) return [];
  const st = stats(sents);
  const ranked = sents
    .map((x) => ({ ...x, score: scoreSentence(x.s, st.freq) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(count * 4, 20));

  const defs = sents
    .map((x) => ({ x, m: x.s.match(DEF_RE) }))
    .filter((d) => d.m)
    .map(({ x, m }) => ({ term: m[1].trim(), verb: m[2], pred: m[3].trim(), page: x.page, s: x.s }));

  const questions = [];
  const used = new Set();
  const usedTerms = new Set();

  // Definition questions
  if (defs.length >= 4) {
    for (const d of shuffle(defs).slice(0, Math.ceil(count * 0.2))) {
      const wrong = shuffle(defs.filter((o) => o.term !== d.term)).slice(0, 3).map((o) => o.pred);
      if (wrong.length < 3) continue;
      const options = shuffle([d.pred, ...wrong]);
      questions.push({
        type: 'mcq',
        q: `Which statement best completes: “${d.term} ${d.verb} …”?`,
        options, answer: options.indexOf(d.pred), explanation: d.s, page: d.page,
      });
      used.add(d.s);
    }
  }

  // Cloze & true/false questions
  for (const c of ranked) {
    if (questions.length >= count) break;
    if (used.has(c.s)) continue;
    const pick = pickTerm(c.s, st, usedTerms);
    if (!pick) continue;
    usedTerms.add(pick.term.toLowerCase());
    const wrong = distractorsFor(pick.term, pick.kind, st);
    if (wrong.length < 3) continue;
    used.add(c.s);
    const blanked = c.s.replace(new RegExp(`\\b${escapeRe(pick.term)}\\b`), '_____');
    if (blanked === c.s) continue;

    if (questions.length % 4 === 3) {
      const truth = pick.kind === 'word' || Math.random() < 0.5;
      const statement = truth ? c.s : c.s.replace(pick.term, wrong[0]);
      questions.push({
        type: 'tf',
        q: `True or false? “${statement}”`,
        options: ['True', 'False'], answer: truth ? 0 : 1,
        explanation: truth ? 'This is exactly what the document says.' : `The document says: “${c.s}”`,
        page: c.page,
      });
    } else {
      const options = shuffle([pick.term, ...wrong]);
      questions.push({
        type: 'mcq', q: `Fill in the blank: “${blanked}”`, options, answer: options.indexOf(pick.term),
        explanation: c.s, page: c.page,
      });
    }
  }
  return shuffle(questions).slice(0, count);
}

// Hybrid entry point. `offline` lets the caller run the offline generator in a Web Worker.
export async function generateQA(pages, count = 10, offline = (p, c) => generateOffline(p, c)) {
  const text = sampleText(pages, 15000).replace(/\s+/g, ' ');
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    const r = await fetch('/api/qa', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, count }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (r.ok) {
      const data = await r.json();
      if (Array.isArray(data.questions) && data.questions.length >= 3) {
        return { source: 'ai', questions: data.questions.map((q) => ({ type: q.options.length === 2 ? 'tf' : 'mcq', ...q })) };
      }
    }
  } catch { /* offline or no key – fall through */ }
  return { source: 'offline', questions: await offline(pages, count) };
}

// Key ideas for the video summary
export function keyPoints(pages, n = 6) {
  const sents = sentencesOf(pages);
  if (!sents.length) return [];
  const st = stats(sents);
  const top = sents
    .map((x, i) => ({ ...x, i, score: scoreSentence(x.s, st.freq) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .sort((a, b) => a.i - b.i);
  return top.map((x) => {
    const subj = x.s.match(/^(?:The |An? )?(.{3,42}?)\s+(?:is|are|was|were|has|have|had|takes|contains|lies|rotates|became|helps|keeps|can|will|may|provides|includes|shows)\b/);
    let title = subj ? subj[1] : (pickTerm(x.s, st)?.term || x.s.split(' ').slice(0, 4).join(' '));
    title = title.replace(/[,;:]$/, '');
    title = title[0].toUpperCase() + title.slice(1);
    return { title, text: x.s, page: x.page };
  });
}

export function toMarkdown(name, questions) {
  const lines = [`# Q&A – ${name}`, ''];
  questions.forEach((q, i) => {
    lines.push(`**${i + 1}. ${q.q}**`, '');
    q.options.forEach((o, j) => lines.push(`- ${j === q.answer ? '✅' : '◻️'} ${o}`));
    if (q.explanation) lines.push('', `> ${q.explanation}${q.page ? ` (page ${q.page})` : ''}`);
    lines.push('');
  });
  return lines.join('\n');
}
