// Menyusun mobile/www (isi aplikasi web untuk Capacitor) dari ../src:
//  - salin halaman, gaya, skrip, bundel render (worker.bundle.js + exporter.bundle.js), aset
//  - ganti CSP, sisipkan cap-shim.js (pengganti Electron preload/main) dan mobile.css / mobile-boot.js
// Prasyarat: `npm run build:render` di folder induk sudah dijalankan.
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
const www = path.join(__dirname, 'www');

const need = ['render/worker.bundle.js', 'render/exporter.bundle.js'];
for (const f of need) if (!fs.existsSync(path.join(src, f))) { console.error(`Belum ada src/${f}. Jalankan "npm run build:render" di folder induk dulu.`); process.exit(1); }

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(path.join(www, 'render'), { recursive: true });
const copy = (rel) => fs.cpSync(path.join(src, rel), path.join(www, rel), { recursive: true });
['styles.css', 'fx.js', 'backdrop.js', 'overlay.js', 'promo.js', 'renderer.js', 'render/presets.js', 'render/worker.bundle.js', 'render/exporter.bundle.js', 'assets'].forEach(copy);

let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const csp = "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; media-src 'self' https: blob: data:; img-src 'self' https: data: blob:; connect-src 'self' blob: https:; font-src 'self' data:;";
const rep = (re, to, label) => { if (!re.test(html)) throw new Error(`index.html: bagian "${label}" tidak ditemukan (strukturnya berubah?)`); html = html.replace(re, to); };
rep(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="${csp}">`, 'CSP');
rep(/<link rel="stylesheet" href="styles.css">/, '<link rel="stylesheet" href="styles.css">\n<link rel="stylesheet" href="mobile.css">', 'styles.css');
rep(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">', 'viewport');
rep(/<script src="render\/exporter\.bundle\.js"><\/script>/, '<script src="cap-shim.js"></script>\n<script src="render/exporter.bundle.js"></script>', 'exporter.bundle.js');
rep(/<script src="renderer\.js"><\/script>/, '<script src="renderer.js"></script>\n<script src="mobile-boot.js"></script>', 'renderer.js');
fs.writeFileSync(path.join(www, 'index.html'), html);

fs.copyFileSync(path.join(__dirname, 'shim', 'mobile.css'), path.join(www, 'mobile.css'));
fs.copyFileSync(path.join(__dirname, 'shim', 'mobile-boot.js'), path.join(www, 'mobile-boot.js'));
esbuild.buildSync({ entryPoints: [path.join(__dirname, 'shim', 'cap-shim.js')], outfile: path.join(www, 'cap-shim.js'), bundle: true, format: 'iife', target: 'chrome100', minify: true, legalComments: 'none', logLevel: 'info' });
console.log('mobile/www siap.');
