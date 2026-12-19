// Pure text helpers (safe to use inside the Web Worker).
export const wordCount = (pages) => pages.reduce((n, p) => n + (p.match(/\S+/g)?.length || 0), 0);

/** Evenly samples text from the whole document up to `limit` characters (for AI calls). */
export function sampleText(pages, limit = 15000) {
  const full = pages.join('\n');
  if (full.length <= limit) return full;
  const parts = 12;
  const size = Math.floor(limit / parts);
  const step = Math.floor(full.length / parts);
  let out = '';
  for (let i = 0; i < parts; i++) out += full.slice(i * step, i * step + size) + '\n…\n';
  return out;
}
