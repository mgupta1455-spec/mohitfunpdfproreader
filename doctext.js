// Full-document text extraction with progress, cancellation and caching.
// Text is extracted once per PDF and stored in IndexedDB, so re-opening Q&A,
// Synthesize or Video on a 3,000-page PDF is instant the second time.
import { getCache, setCache } from './db.js';
import { pageText } from './pdf.js';

const PARALLEL = 4;
const MAX_PAGE_CHARS = 20000; // guards against pathological pages

/**
 * @param {string} id        document id
 * @param {object} pdf       PDFDocumentProxy
 * @param {(info:{done:number,total:number,eta:number})=>void} onProgress
 * @param {{cancelled:boolean}} token  set token.cancelled = true to stop
 * @returns {Promise<string[]>} text per page
 */
export async function getDocText(id, pdf, onProgress, token = {}) {
  const key = `${id}:text`;
  const cached = await getCache(key).catch(() => null);
  if (cached && cached.length === pdf.numPages) { onProgress?.({ done: pdf.numPages, total: pdf.numPages, eta: 0 }); return cached; }

  const total = pdf.numPages;
  const pages = new Array(total).fill('');
  const start = performance.now();
  let done = 0;
  for (let i = 1; i <= total; i += PARALLEL) {
    if (token.cancelled) throw new Error('cancelled');
    const batch = [];
    for (let n = i; n < i + PARALLEL && n <= total; n++) {
      batch.push(pageText(pdf, n).then((t) => { pages[n - 1] = t.slice(0, MAX_PAGE_CHARS); }).catch(() => {}));
    }
    await Promise.all(batch);
    done = Math.min(total, i + PARALLEL - 1);
    const elapsed = (performance.now() - start) / 1000;
    onProgress?.({ done, total, eta: Math.round((elapsed / done) * (total - done)) });
    if (done % 200 < PARALLEL) pdf.cleanup?.(); // free memory on very large docs
  }
  setCache(key, pages);
  return pages;
}

export { wordCount, sampleText } from './text.js';
