// pdf.js wrapper built for PDFs of any size.
// Small files load into memory; large files are read lazily, chunk by chunk, straight
// from the stored Blob (PDFDataRangeTransport) – a 1 GB PDF only reads the pages you view.
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

const IN_MEMORY_LIMIT = 24 * 1024 * 1024; // files above 24 MB are streamed lazily
const COMMON = {
  cMapUrl: '/pdfjs/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: '/pdfjs/standard_fonts/',
  isEvalSupported: false,
};

class BlobRangeTransport extends pdfjsLib.PDFDataRangeTransport {
  constructor(blob, head) {
    super(blob.size, head);
    this.blob = blob;
  }
  requestDataRange(begin, end) {
    this.blob.slice(begin, end).arrayBuffer()
      .then((buf) => this.onDataRange(begin, new Uint8Array(buf)))
      .catch((e) => console.error('PDF range read failed', e));
  }
}

/** Open a PDF from a Blob/File (preferred) or an ArrayBuffer (older saved files). */
export async function openPdf(src, { password } = {}) {
  const blob = src instanceof Blob ? src : new Blob([src], { type: 'application/pdf' });
  if (blob.size <= IN_MEMORY_LIMIT) {
    const data = new Uint8Array(await blob.arrayBuffer());
    return pdfjsLib.getDocument({ data, password, ...COMMON }).promise;
  }
  const head = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
  const range = new BlobRangeTransport(blob, head);
  const task = pdfjsLib.getDocument({
    range, length: blob.size, password,
    disableAutoFetch: true, disableStream: true, rangeChunkSize: 512 * 1024, ...COMMON,
  });
  const pdf = await task.promise;
  range.transportReady();
  return pdf;
}

export async function pageText(pdf, num) {
  const page = await pdf.getPage(num);
  const tc = await page.getTextContent();
  page.cleanup();
  return tc.items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join('');
}

// Largest canvas most mobile browsers accept (~16.7 megapixels on iOS).
export const MAX_CANVAS_PIXELS = 16_000_000;

export async function pageCanvas(pdf, num, width = 600) {
  const page = await pdf.getPage(num);
  const base = page.getViewport({ scale: 1 });
  let scale = width / base.width;
  const area = base.width * base.height * scale * scale;
  if (area > MAX_CANVAS_PIXELS) scale *= Math.sqrt(MAX_CANVAS_PIXELS / area);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.floor(vp.width);
  c.height = Math.floor(vp.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  page.cleanup();
  return c;
}

export async function thumbnail(pdf, width = 260) {
  const c = await pageCanvas(pdf, 1, width);
  return c.toDataURL('image/jpeg', 0.8);
}
