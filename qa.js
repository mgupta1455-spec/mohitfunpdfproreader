// Vercel serverless function: AI-powered Q&A generation.
// Activates automatically when ANTHROPIC_API_KEY or OPENAI_API_KEY is set in Vercel.
// Without a key it returns 501 and the app falls back to its free offline generator.
import { askJson, readBody } from './_lib/llm.js';

export const config = { maxDuration: 60 };

const PROMPT = (text, count) => `You are a teacher writing a quiz from a document.
Write ${count} multiple-choice questions that test understanding of the most important ideas in the text below.
The text may be excerpts sampled from across a long document ("…" marks gaps).
Rules: exactly 4 options per question, exactly one correct, plausible distractors, short explanation quoting or paraphrasing the text.
Return ONLY JSON in this shape, no prose:
{"questions":[{"q":"...","options":["...","...","...","..."],"answer":0,"explanation":"..."}]}

TEXT:
"""${text}"""`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const body = readBody(req);
  const text = String(body.text || '').slice(0, 16000);
  const count = Math.max(3, Math.min(30, Number(body.count) || 10));
  if (text.length < 200) return res.status(400).json({ error: 'Not enough text' });

  try {
    const parsed = await askJson(PROMPT(text, count), 4000);
    const questions = (parsed.questions || [])
      .filter((q) => q && q.q && Array.isArray(q.options) && q.options.length >= 2)
      .map((q) => ({
        q: String(q.q),
        options: q.options.slice(0, 4).map(String),
        answer: Math.max(0, Math.min(3, Number(q.answer) || 0)),
        explanation: String(q.explanation || ''),
      }));
    return res.status(200).json({ questions });
  } catch (err) {
    if (err.status === 501) return res.status(501).json({ error: 'No AI key configured' });
    console.error(err);
    return res.status(502).json({ error: 'AI generation failed' });
  }
}
