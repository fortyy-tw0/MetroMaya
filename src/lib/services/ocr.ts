import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';
import { Unavailable } from '../errors';
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';

// Tesseract runs in a worker thread that starts from its own file. Naming it through require.resolve lets Vercel's
// bundler see it; the data files it opens are listed in astro.config.mjs (OCR_FILES).
const require = createRequire(import.meta.url);
const WORKER = require.resolve('tesseract.js/src/worker-script/node/index.js');
const ENGLISH = require.resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz');

/** The photo is scaled so its longer side is about this many pixels. */
const TARGET = 2000;

/** The most pixels a photo may have: phones' full-size photos fit. A tiny file can claim to be a gigantic picture. */
const MAX_PIXELS = 64_000_000;
/** A larger photo is shrunk to this longer side as it is opened; the text on an ID stays readable. */
const MAX_SIDE = 4096;

/** Scans running at once on this server, and how many may wait: each one needs a lot of memory. */
const MAX_RUNNING = 2, MAX_WAITING = 12;
let running = 0;
const waiting: (() => void)[] = [];

async function turn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_RUNNING) {
    if (waiting.length >= MAX_WAITING) throw new Unavailable('Many IDs are being scanned right now. Please try again in a minute.');
    await new Promise<void>((resolve) => waiting.push(resolve));   // the scan that ends hands over its place
  } else running++;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next(); else running--;
  }
}

/**
 * Text recognition for ID photos, inside this server (Tesseract compiled to WebAssembly). The photo stays in memory
 * and is never written to disk.
 *
 * Reads the card three ways and returns all three, each pass headed "== pass X ==", so the model can compare: a
 * cleaned-up copy (enlarged, grey, glare and shadows evened out) read as scattered text and as one block, and the
 * photo as uploaded. Glare or a small photo can make one pass cut a word short ("AGAT" for "AGATHA"); another pass
 * usually reads it whole. Empty when nothing could be read.
 */
export const readCard = (photo: Buffer): Promise<string[]> => turn(() => read(photo));

async function read(photo: Buffer): Promise<string[]> {
  // phones store "rotated" as a note in the file; apply it
  const upright = await sharp(photo, { limitInputPixels: MAX_PIXELS }).rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .png().toBuffer().catch(() => null);
  if (!upright) return [];   // a damaged or gigantic file: nothing to read
  const clean = await cleanUp(upright);
  let worker: Worker | null = null;
  try {
    worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: WORKER, langPath: path.dirname(ENGLISH), cacheMethod: 'none', gzip: true,
    });
    const out: string[] = [];
    const passes: [string, Buffer, PSM][] = [
      ['A', clean, PSM.SPARSE_TEXT],    // ID cards' scattered fields
      ['B', clean, PSM.SINGLE_BLOCK],   // keeps long name lines together
      ['C', upright, PSM.SPARSE_TEXT],
    ];
    for (const [name, image, psm] of passes) {
      await worker.setParameters({ tessedit_pageseg_mode: psm });
      const { data } = await worker.recognize(image, {}, { text: false, tsv: true });
      const { width = 1, height = 1 } = await sharp(image).metadata();
      const lines = positionedLines(data.tsv ?? '', width, height);
      if (lines.length >= 3) out.push(`== pass ${name} ==`, ...lines);
    }
    return out;
  } finally {
    await worker?.terminate();
  }
}

/**
 * Prepares an ID photo for OCR: scales it so the card's text is big enough for Tesseract (longer side about 2000px),
 * turns it grey, and evens out glare and shadows. Phone photos of IDs often have a bright reflection over part of
 * the name, which otherwise cuts words short.
 */
async function cleanUp(photo: Buffer): Promise<Buffer> {
  const { width = 1, height = 1 } = await sharp(photo).metadata();
  const scale = Math.min(3, TARGET / Math.max(width, height));
  const { data, info } = await sharp(photo).flatten({ background: '#fff' })
    .resize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), { fit: 'fill', kernel: 'cubic' })
    .greyscale().raw().toBuffer({ resolveWithObject: true });
  const even = normalise(data, info.width, info.height, info.channels,
    Math.max(15, Math.round(Math.max(info.width, info.height) * 0.04)));
  return sharp(even, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
}

/** Each pixel divided by the mean of the window around it (a summed-area table keeps this fast). */
export function normalise(px: Uint8Array, w: number, h: number, channels: number, radius: number): Buffer {
  const stride = w + 1;
  const sum = new Float64Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += px[(y * w + x) * channels];
      sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1] + row;
    }
  }
  const out = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const total = sum[y1 * stride + x1] - sum[y0 * stride + x1] - sum[y1 * stride + x0] + sum[y0 * stride + x0];
      const mean = total / ((y1 - y0) * (x1 - x0));
      out[y * w + x] = Math.max(0, Math.min(255, Math.round((px[(y * w + x) * channels] / (mean + 1e-3)) * 235)));
    }
  }
  return out;
}

/**
 * Groups Tesseract's words into lines, top to bottom, each tagged with where it starts and how tall it is as a
 * percentage of the image: "[x=8% y=31% h=4%] DELA CRUZ, JUAN PEDRO GARCIA".
 */
export function positionedLines(tsv: string, pageW: number, pageH: number): string[] {
  const lines = new Map<string, { left: number; top: number; height: number; words: string[] }>();
  for (const row of tsv.split(/\r?\n/)) {
    const c = row.split('\t');
    if (c.length < 12 || c[0] !== '5') continue;   // level 5 = a word
    const [left, top, , height, conf] = c.slice(6, 11).map(Number);
    const word = c[11].trim();
    if (conf < 30 || !/[\p{L}\p{N}]/u.test(word)) continue;
    const key = c.slice(2, 5).join('.');   // block.paragraph.line
    const line = lines.get(key);
    if (!line) { lines.set(key, { left, top, height, words: [word] }); continue; }
    line.left = Math.min(line.left, left);
    line.top = Math.min(line.top, top);
    line.height = Math.max(line.height, height);
    line.words.push(word);
  }
  const percent = (part: number, whole: number) => Math.round((100 * part) / whole);
  return [...lines.values()]
    // top to bottom by whole percent (so one printed row stays together), then left to right
    .sort((a, b) => percent(a.top, pageH) - percent(b.top, pageH) || a.left - b.left)
    .map((l) => `[x=${percent(l.left, pageW)}% y=${percent(l.top, pageH)}% h=${percent(l.height, pageH)}%] ${l.words.join(' ')}`);
}
