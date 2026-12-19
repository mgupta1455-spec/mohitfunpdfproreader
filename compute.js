import { generateOffline, keyPoints } from './qa.js';
import { synthesize } from './synth.js';

// Runs heavy text functions in a Web Worker (falls back to the main thread if unavailable).
let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (worker !== null) return worker;
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      pending.delete(data.id);
      data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
    };
    worker.onerror = (e) => {
      console.warn('Worker failed, using main thread', e);
      pending.forEach((p) => p.fallback());
      pending.clear();
      worker = false;
    };
  } catch {
    worker = false;
  }
  return worker;
}

const FNS = { generateOffline, keyPoints, synthesize };
async function inline(type, args) {
  await new Promise((r) => setTimeout(r, 0)); // let the UI paint first
  return FNS[type](...args);
}

export function compute(type, ...args) {
  const w = getWorker();
  if (!w) return inline(type, args);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject, fallback: () => inline(type, args).then(resolve, reject) });
    w.postMessage({ id, type, args });
  });
}
