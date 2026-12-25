import node from '@astrojs/node';
import vercel from '@astrojs/vercel';
import { defineConfig } from 'astro/config';

/** Vercel's adapter switches pages to /book/index.html. Integrations run after it, so this puts /book.html back. */
const keepHtmlAddresses = {
  name: 'keep-html-addresses',
  hooks: { 'astro:config:setup': ({ updateConfig }) => updateConfig({ build: { format: 'file' } }) },
};

// Data files that ID scanning (src/lib/services/ocr.ts) opens by path, which Vercel's bundler can't discover itself.
// Tesseract picks one of its .wasm builds to suit the processor it lands on.
const OCR_FILES = [
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  ...['', '-simd', '-relaxedsimd', '-lstm', '-simd-lstm', '-relaxedsimd-lstm']
    .map((build) => `tesseract.js-core/tesseract-core${build}.wasm`),
].map((file) => 'node_modules/' + file);

export default defineConfig({
  // Pages are plain HTML files, made at build time. Only the API (src/pages/api) runs on the server.
  output: 'static',
  // Vercel builds with its own adapter; anywhere else `npm start` runs a small Node server.
  adapter: process.env.VERCEL
    ? vercel({ maxDuration: 120, includeFiles: OCR_FILES })   // reading an ID takes a few seconds, a day of reminders longer
    : node({ mode: 'standalone' }),
  integrations: [keepHtmlAddresses],   // people have saved /book.html and /manage.html?ref=…
  compressHTML: false,
  devToolbar: { enabled: false },
  security: {
    // Nothing here signs people in with cookies: every private request carries its own code or token in a header.
    checkOrigin: false,
  },
  vite: {
    ssr: { external: ['sharp', 'tesseract.js'] },
  },
});
