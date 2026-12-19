// Web Worker: heavy text processing off the main thread so huge PDFs never freeze the UI.
import { generateOffline, keyPoints } from './qa.js';
import { synthesize } from './synth.js';

const FNS = { generateOffline, keyPoints, synthesize };

self.onmessage = ({ data: { id, type, args } }) => {
  try {
    self.postMessage({ id, result: FNS[type](...args) });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
