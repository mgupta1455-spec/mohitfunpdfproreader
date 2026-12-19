// Vercel serverless function: AI synthesis of PDFs of any size using map-reduce.
//   mode "map":    summarize ONE section of the document (the browser sends each section separately)
//   mode "reduce": combine the section summaries into an overview + key points
// The PDF itself never leaves the device – only extracted text (≤ 14k characters per request),
// which keeps every request far below Vercel's 4.5 MB body limit.
import { askJson, readBody } from './_lib/llm.js';

export const config = { maxDuration: 60 };

const DETAIL = { brief: '2-3 sentences', standard: '3-5 sentences', detailed: '6-8 sentences' };

const MAP = (doc, section, text, detail) => `You are summarizing one section of the document "${doc}".
Section: "${section}". The text may contain sampled excerpts ("…" marks gaps).
Write a faithful summary in ${DETAIL[detail] || DETAIL.standard}, plus up to 4 short key points. Use only facts in the text.
Return ONLY JSON: {"title":"short descriptive section title","summary":"...","points":["..."]}

TEXT:
"""${text}"""`;

const REDUCE = (doc, sections, detail) => `You are synthesizing the document "${doc}" from its section summaries below.
Write an overview of ${DETAIL[detail] || DETAIL.standard} that explains what the document is about, its main argument or purpose and its conclusions.
Then list the ${detail === 'brief' ? 5 : detail === 'detailed' ? 12 : 8} most important key points across the whole document.
Use only information from the summaries.
Return ONLY JSON: {"overview":"...","points":["..."]}

SECTION SUMMARIES:
${sections.map((s, i) => `${i + 1}. ${s.title}: ${s.summary}`).join('\n')}`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const b = readBody(req);
  const doc = String(b.title || 'Document').slice(0, 200);
  const detail = ['brief', 'standard', 'detailed'].includes(b.detail) ? b.detail : 'standard';

  try {
    if (b.mode === 'map') {
      const text = String(b.text || '').slice(0, 14000);
      if (text.length < 50) return res.status(200).json({ title: b.section || '', summary: '', points: [] });
      const r = await askJson(MAP(doc, String(b.section || '').slice(0, 200), text, detail), 1200);
      return res.status(200).json({
        title: String(r.title || b.section || ''),
        summary: String(r.summary || ''),
        points: (r.points || []).slice(0, 4).map(String),
      });
    }
    if (b.mode === 'reduce') {
      const sections = (b.sections || []).slice(0, 24).map((s) => ({ title: String(s.title || '').slice(0, 200), summary: String(s.summary || '').slice(0, 1500) }));
      const r = await askJson(REDUCE(doc, sections, detail), 2000);
      return res.status(200).json({ overview: String(r.overview || ''), points: (r.points || []).slice(0, 14).map(String) });
    }
    return res.status(400).json({ error: 'mode must be "map" or "reduce"' });
  } catch (err) {
    if (err.status === 501) return res.status(501).json({ error: 'No AI key configured' });
    console.error(err);
    return res.status(502).json({ error: 'AI synthesis failed' });
  }
}
