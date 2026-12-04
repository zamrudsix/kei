// Membundel mesin render poncomod (TypeScript) menjadi dua file JS biasa yang dimuat Electron:
//   src/render/worker.bundle.js    -> Web Worker (OffscreenCanvas + WebCodecs + Mediabunny)
//   src/render/exporter.bundle.js  -> dimuat index.html, mengekspos window.PonoRender
// Jalankan: npm run build:render  (otomatis dipanggil oleh npm start / package:win)
const path = require('path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..', 'src', 'render');
const common = { bundle: true, format: 'iife', target: 'chrome120', minify: true, legalComments: 'none', logLevel: 'info' };
(async () => {
  await esbuild.build({ ...common, entryPoints: [path.join(root, 'worker.ts')], outfile: path.join(root, 'worker.bundle.js') });
  await esbuild.build({ ...common, entryPoints: [path.join(root, 'entry.ts')], outfile: path.join(root, 'exporter.bundle.js') });
  console.log('Mesin render poncomod siap.');
})().catch((e) => { console.error(e); process.exit(1); });
