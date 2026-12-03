// Backdrop: slideshow gambar yang berputar (rolling) sebagai latar video. Murni ffmpeg.
// Alur: gambar -> 1 siklus video (xfade antar gambar, ujung = gambar pertama sehingga loop mulus) -> di-loop sepanjang lagu.
// Dipakai main.js (require) dan renderer (script tag): satu sumber daftar transisi.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.BD = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_IMAGES = 100;
  const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'gif'];
  const TRANSITIONS = [
    { id: 'fade', name: 'Fade halus', x: 'fade' },
    { id: 'fadeblack', name: 'Fade lewat hitam', x: 'fadeblack' },
    { id: 'dissolve', name: 'Dissolve (butiran)', x: 'dissolve' },
    { id: 'slideleft', name: 'Geser ke kiri', x: 'slideleft' },
    { id: 'slideup', name: 'Geser ke atas', x: 'slideup' },
    { id: 'wipeleft', name: 'Sapu ke kiri', x: 'wipeleft' },
    { id: 'circleopen', name: 'Lingkaran membuka', x: 'circleopen' },
    { id: 'zoomin', name: 'Zoom masuk', x: 'zoomin' },
    { id: 'pixelize', name: 'Piksel', x: 'pixelize' },
    { id: 'radial', name: 'Radial', x: 'radial' },
    { id: 'random', name: 'Acak (campur semua)' },
    { id: 'cut', name: 'Potong langsung (tanpa transisi)' }
  ];
  const RANDOM_POOL = TRANSITIONS.filter(t => t.x).map(t => t.x);
  const SECONDS = [3, 5, 8, 10, 15, 20, 30, 60];
  const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  const f3 = (n) => (Math.round(n * 1000) / 1000).toString();
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);

  // bersihkan pengaturan dari renderer (tidak dipercaya)
  function sanitize(bd) {
    const o = bd && typeof bd === 'object' ? bd : {};
    const files = (Array.isArray(o.files) ? o.files : []).map(f => (typeof f === 'string' ? f : f && f.path)).filter(p => typeof p === 'string' && p).slice(0, MAX_IMAGES);
    const sec = clamp(o.sec, 1, 300, 8);
    const transition = TRANSITIONS.some(t => t.id === o.transition) ? o.transition : 'fade';
    const fade = transition === 'cut' ? 0 : Math.min(clamp(o.fade, 0.2, 4, 1), sec / 2);
    return { on: !!o.on && files.length > 0, files, sec, fade, transition, shuffle: o.shuffle !== false, mode: o.mode === 'mix' ? 'mix' : 'replace', mix: clamp(o.mix, 0.05, 1, 0.5) };
  }

  // panjang satu siklus penuh (gambar terakhir kembali ke gambar pertama) dalam detik
  const cycleLength = (n, sec, fade) => n <= 1 ? sec : n * sec + fade;

  /**
   * Susun perintah ffmpeg untuk membuat 1 siklus backdrop.
   * @param {string[]} o.files  path gambar (sudah diurutkan/diacak; sebaiknya path pendek)
   * @param {number} o.limit    durasi maksimum yang dibutuhkan (detik); siklus dipotong bila lebih panjang dari ini
   * @returns {{args:string[], script:string, duration:number, full:boolean}}  script = isi file -filter_complex_script
   */
  function buildBackdrop({ files, W, H, fps, sec, fade, transition, limit, out, scriptPath, seed = 1 }) {
    const n = files.length, full = n > 1 && limit >= n * sec - 0.001;
    let seq, duration;
    if (n === 1) { seq = [files[0]]; duration = Math.min(limit, sec); }
    else if (full) { seq = [...files, files[0]]; duration = cycleLength(n, sec, fade); }
    else { const m = Math.max(1, Math.ceil(limit / sec)); seq = files.slice(0, m); duration = Math.min(limit, m * sec + fade); }
    const M = seq.length, cut = fade <= 0;
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats'];
    seq.forEach((f, i) => args.push('-loop', '1', '-framerate', String(fps), '-t', f3(i === M - 1 && !cut ? sec + fade : (cut ? sec : sec + fade)), '-i', f));
    const prep = seq.map((_, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=bicubic,crop=${W}:${H},setsar=1,fps=${fps},format=yuv420p[p${i}]`);
    const g = [...prep];
    if (M === 1) g.push('[p0]null[bd]');
    else if (cut) g.push(`${seq.map((_, i) => `[p${i}]`).join('')}concat=n=${M}:v=1:a=0[bd]`);
    else {
      let prev = 'p0', r = seed >>> 0 || 1;
      for (let i = 1; i < M; i++) {
        r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
        const tr = transition === 'random' ? RANDOM_POOL[(r >>> 8) % RANDOM_POOL.length] : (TRANSITIONS.find(t => t.id === transition) || TRANSITIONS[0]).x;
        const last = i === M - 1;
        g.push(`[${prev}][p${i}]xfade=transition=${tr}:duration=${f3(fade)}:offset=${f3(i * sec)}[${last ? 'bd' : 'x' + i}]`);
        prev = 'x' + i;
      }
    }
    args.push('-filter_complex_script', scriptPath, '-map', '[bd]', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '17', '-pix_fmt', 'yuv420p', '-g', String(Math.max(1, Math.round(fps))), '-t', f3(duration), '-movflags', '+faststart', out);
    return { args, script: g.join(';'), duration, full };
  }

  // ke-acak (Fisher-Yates) dengan generator sederhana agar bisa diulang
  function shuffled(list, seed) {
    const a = [...list]; let r = (seed >>> 0) || 1;
    for (let i = a.length - 1; i > 0; i--) { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; const j = (r >>> 8) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  return { MAX_IMAGES, IMAGE_EXT, TRANSITIONS, SECONDS, sanitize, cycleLength, buildBackdrop, shuffled, even };
});
