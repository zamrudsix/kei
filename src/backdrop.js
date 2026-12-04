// Backdrop = LATAR video (layer paling bawah), konsep seperti poncomod: gambar bergulir + gerak (Ken Burns, zoom, geser),
// transisi, skala, dan kecerahan. Murni ffmpeg.
// Alur: gambar -> 1 siklus video (xfade antar gambar, ujung = gambar pertama sehingga loop mulus) -> di-loop sepanjang lagu.
// Video sumber (grid) menjadi OVERLAY di atas backdrop — lihat overlay.js.
// Dipakai main.js (require) dan renderer (script tag): satu sumber daftar pilihan.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.BD = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_IMAGES = 400;   // 100 gambar referensi 2×2 x 4 potongan
  const MAX_SOURCES_SPLIT = 100;
  const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tif', 'tiff', 'gif'];
  const TRANSITIONS = [
    { id: 'fade', name: 'Crossfade halus', x: 'fade' },
    { id: 'fadeblack', name: 'Fade lewat hitam (dip to black)', x: 'fadeblack' },
    { id: 'dissolve', name: 'Dissolve (butiran)', x: 'dissolve' },
    { id: 'slideleft', name: 'Geser ke kiri', x: 'slideleft' },
    { id: 'slideright', name: 'Geser ke kanan', x: 'slideright' },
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
  // gerak gambar selama tampil (seperti "Motion Effect" di poncomod)
  const MOTIONS = [
    { id: 'random', name: 'Acak tiap gambar (disarankan)' },
    { id: 'kenburns', name: 'Ken Burns (zoom + geser sinematik)' },
    { id: 'zoomin', name: 'Zoom masuk perlahan' },
    { id: 'zoomout', name: 'Zoom keluar perlahan' },
    { id: 'panleft', name: 'Geser ke kiri' },
    { id: 'panright', name: 'Geser ke kanan' },
    { id: 'panup', name: 'Geser ke atas' },
    { id: 'pandown', name: 'Geser ke bawah' },
    { id: 'wobble', name: 'Melayang (breathing sway)' },
    { id: 'none', name: 'Diam (statis)' }
  ];
  const MOTION_POOL = ['kenburns', 'zoomin', 'zoomout', 'panleft', 'panright', 'panup', 'pandown', 'wobble'];
  const SCALES = [
    { id: 'cover', name: 'Cover (penuh, crop tengah)' },
    { id: 'contain', name: 'Contain (tepi hitam)' },
    { id: 'stretch', name: 'Stretch (regang pas)' }
  ];
  // mirror otomatis backdrop (seluruh gambar dibalik kiri ↔ kanan): supaya latar tidak terasa berulang pada lagu panjang
  const MIRRORS = [
    { id: 'off', name: 'Mati' },
    { id: 'alt', name: 'Otomatis bolak-balik (normal ↔ dibalik)' },
    { id: 'after', name: 'Dibalik setelah N menit' },
    { id: 'immediate', name: 'Langsung dibalik (kiri ↔ kanan)' }
  ];
  const SECONDS = [3, 5, 8, 10, 15, 20, 30, 60];
  const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  const oneOf = (v, list, d) => list.includes(v) ? v : d;
  const f3 = (n) => (Math.round(n * 1000) / 1000).toString();
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);

  // bersihkan pengaturan dari renderer (tidak dipercaya)
  function sanitize(bd) {
    const o = bd && typeof bd === 'object' ? bd : {}, mi = o.mirror && typeof o.mirror === 'object' ? o.mirror : {};
    const files = (Array.isArray(o.files) ? o.files : []).map(f => (typeof f === 'string' ? f : f && f.path)).filter(p => typeof p === 'string' && p).slice(0, MAX_IMAGES);
    const sec = clamp(o.sec, 1, 300, 8);
    const transition = TRANSITIONS.some(t => t.id === o.transition) ? o.transition : 'fade';
    const fade = transition === 'cut' ? 0 : Math.min(clamp(o.fade, 0.2, 4, 1), sec / 2);
    return {
      on: !!o.on && files.length > 0, files, sec, fade, transition, shuffle: o.shuffle !== false,
      motion: oneOf(o.motion, MOTIONS.map(m => m.id), 'random'), motionI: clamp(o.motionI, 0.3, 2.5, 1),
      bright: clamp(o.bright, 0.3, 1.8, 1), scale: oneOf(o.scale, SCALES.map(s => s.id), 'cover'),
      zoom: clamp(o.zoom, 0, 0.2, 0.03),   // zoom tipis ke tengah: garis pemisah / tulisan di tepi gambar terpotong
      mirror: { mode: oneOf(mi.mode, MIRRORS.map(x => x.id), 'off'), min: clamp(mi.min, 0.5, 60, 1), iv: clamp(mi.iv, 5, 600, 30) }
    };
  }

  // panjang satu siklus penuh (gambar terakhir kembali ke gambar pertama) dalam detik
  const cycleLength = (n, sec, fade) => n <= 1 ? sec : n * sec + fade;

  // ekspresi zoompan. p = kemajuan 0..1 selama gambar tampil; frozen = diam di p=0 (salinan penutup siklus supaya loop mulus)
  function motionExpr(effect, I, D, fps, frozen) {
    const a = f3(Math.min(0.5, 0.14 * I)), p = frozen ? '0' : `(on/${D})`, t = frozen ? '0' : `(on/${fps})`;
    const cx = '(iw-iw/zoom)/2', cy = '(ih-ih/zoom)/2', X = (k) => `(iw-iw/zoom)*${k}`, Y = (k) => `(ih-ih/zoom)*${k}`;
    switch (effect) {
      case 'zoomin': return { z: `1+${a}*${p}`, x: cx, y: cy };
      case 'zoomout': return { z: `1+${a}*(1-${p})`, x: cx, y: cy };
      case 'panleft': return { z: `1+${a}`, x: X(p), y: cy };
      case 'panright': return { z: `1+${a}`, x: X(`(1-${p})`), y: cy };
      case 'panup': return { z: `1+${a}`, x: cx, y: Y(p) };
      case 'pandown': return { z: `1+${a}`, x: cx, y: Y(`(1-${p})`) };
      case 'loop': { const w = `(6.2832*${p})`; return { z: `1+${a}*0.5*(1-cos${w})`, x: X(`(0.5+0.35*sin${w})`), y: Y(`(0.5+0.2*cos${w})`) }; }   // periodik: satu gambar yang di-loop tidak melompat
      case 'wobble': return { z: `1+${a}*0.6+${a}*0.3*sin(${t}*0.9)`, x: X(`(0.5+0.35*sin(${t}*0.7))`), y: Y(`(0.5+0.35*cos(${t}*0.55))`) };
      default: return { z: `1+${a}*${p}`, x: X(`(0.3+0.4*${p})`), y: Y(`(0.65-0.3*${p})`) };   // kenburns
    }
  }
  // z > 1 = zoom ke tengah: gambar diskalakan z kali lebih besar lalu dipotong ke w×h (tepi gambar terbuang)
  const fitChain = (scale, w, h, z = 1) => {
    if (!(z > 1.0005)) return scale === 'stretch' ? `scale=${w}:${h}:flags=bicubic`
      : scale === 'contain' ? `scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=bicubic,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black`
        : `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=bicubic,crop=${w}:${h}`;
    const w2 = even(w * z), h2 = even(h * z);
    return scale === 'stretch' ? `scale=${w2}:${h2}:flags=bicubic,crop=${w}:${h}`
      : scale === 'contain' ? `scale=${w2}:${h2}:force_original_aspect_ratio=decrease:flags=bicubic,pad=${w2}:${h2}:(ow-iw)/2:(oh-ih)/2:black,crop=${w}:${h}`
        : `scale=${w2}:${h2}:force_original_aspect_ratio=increase:flags=bicubic,crop=${w}:${h}`;
  };

  /**
   * Susun perintah ffmpeg untuk membuat 1 siklus backdrop.
   * @param {string[]} o.files  path gambar (sudah diurutkan/diacak; sebaiknya path pendek)
   * @param {number} o.limit    durasi maksimum yang dibutuhkan (detik); siklus dipotong bila lebih panjang dari ini
   * @param {string} o.motion   id gerak (MOTIONS), o.motionI intensitas, o.bright kecerahan, o.scale mode skala, o.zoom zoom potong tepi (0.03 = 3%)
   * @returns {{args:string[], script:string, duration:number, full:boolean}}  script = isi file -filter_complex_script
   */
  function buildBackdrop({ files, W, H, fps, sec, fade, transition, limit, out, scriptPath, seed = 1, motion = 'none', motionI = 1, bright = 1, scale = 'cover', zoom = 0 }) {
    const n = files.length, full = n > 1 && limit >= n * sec - 0.001;
    let seq, duration;
    if (n === 1) { seq = [files[0]]; duration = Math.min(limit, sec); }
    else if (full) { seq = [...files, files[0]]; duration = cycleLength(n, sec, fade); }
    else { const m = Math.max(1, Math.ceil(limit / sec)); seq = files.slice(0, m); duration = Math.min(limit, m * sec + fade); }
    const M = seq.length, cut = fade <= 0, moving = motion !== 'none', Z = 1 + Math.max(0, Number(zoom) || 0);
    const segDur = (i) => (n === 1 || cut ? sec : sec + fade);
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats'];
    // gambar diam: di-loop; gambar bergerak: 1 frame saja, zoompan yang memperbanyak frame
    seq.forEach((f, i) => { if (moving) args.push('-i', f); else args.push('-loop', '1', '-framerate', String(fps), '-t', f3(segDur(i)), '-i', f); });
    let prevEff = '', effOf0 = 'kenburns';
    const prep = seq.map((_, i) => {
      if (!moving) return `[${i}:v]${fitChain(scale, W, H, Z)},setsar=1,fps=${fps},format=yuv420p[p${i}]`;
      const frozen = full && i === M - 1;   // salinan penutup siklus = gambar pertama diam di awal geraknya -> loop menyambung mulus
      let eff = n === 1 ? 'loop' : motion;   // 1 gambar = klip pendek yang di-loop -> gerak harus periodik
      if (n > 1 && motion === 'random') {
        eff = frozen ? effOf0 : MOTION_POOL[((Math.imul(i + 1, 2654435761) ^ (seed >>> 0)) >>> 0) % MOTION_POOL.length];
        if (eff === prevEff && !frozen) eff = MOTION_POOL[(MOTION_POOL.indexOf(eff) + 1) % MOTION_POOL.length];
        if (i === 0) effOf0 = eff;
        prevEff = eff;
      }
      const D = Math.max(2, Math.round(segDur(i) * fps)), m = motionExpr(eff, motionI, D, fps, frozen), S1 = even(W * 1.5), S2 = even(H * 1.5);
      return `[${i}:v]trim=end_frame=1,setpts=PTS-STARTPTS,${fitChain(scale, S1, S2, Z)},zoompan=z='${m.z}':x='${m.x}':y='${m.y}':d=${D}:s=${W}x${H}:fps=${fps},setsar=1,format=yuv420p[p${i}]`;
    });
    const g = [...prep];
    if (M === 1) g.push('[p0]null[bdraw]');
    else if (cut) g.push(`${seq.map((_, i) => `[p${i}]`).join('')}concat=n=${M}:v=1:a=0[bdraw]`);
    else {
      let prev = 'p0', r = seed >>> 0 || 1;
      for (let i = 1; i < M; i++) {
        r = (Math.imul(r, 1664525) + 1013904223) >>> 0;
        const tr = transition === 'random' ? RANDOM_POOL[(r >>> 8) % RANDOM_POOL.length] : (TRANSITIONS.find(t => t.id === transition) || TRANSITIONS[0]).x;
        const last = i === M - 1;
        g.push(`[${prev}][p${i}]xfade=transition=${tr}:duration=${f3(fade)}:offset=${f3(i * sec)}[${last ? 'bdraw' : 'x' + i}]`);
        prev = 'x' + i;
      }
    }
    g.push(Math.abs(bright - 1) > 0.01 ? `[bdraw]lutyuv=y='clip(val*${f3(bright)},0,255)'[bd]` : '[bdraw]null[bd]');
    args.push('-filter_complex_script', scriptPath, '-map', '[bd]', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '17', '-pix_fmt', 'yuv420p', '-g', String(Math.max(1, Math.round(fps))), '-t', f3(duration), '-movflags', '+faststart', out);
    return { args, script: g.join(';'), duration, full };
  }

  // ke-acak (Fisher-Yates) dengan generator sederhana agar bisa diulang
  function shuffled(list, seed) {
    const a = [...list]; let r = (seed >>> 0) || 1;
    for (let i = a.length - 1; i > 0; i--) { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; const j = (r >>> 8) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  return { MAX_IMAGES, MAX_SOURCES_SPLIT, IMAGE_EXT, TRANSITIONS, MOTIONS, SCALES, MIRRORS, SECONDS, sanitize, cycleLength, buildBackdrop, shuffled, even };
});
