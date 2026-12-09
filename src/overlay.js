// Overlay video = lapisan DI ATAS backdrop (konsep seperti poncomod): blend mode, opacity, chroma key (green screen),
// kecepatan gerak (10–100%, slow motion), layar penuh atau posisi/ukuran bebas (ukuran 15–200%, bisa digeser/ditarik langsung di preview), dan mirror (langsung / setelah N menit / bolak-balik).
// Video sumber (hasil bagi 2×2 atau susunan 4 video) adalah overlay-nya; backdrop gambar adalah latar di bawahnya.
// Dipakai main.js / videogrid.js (require) dan renderer (script tag).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OV = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // neutral = warna lapisan yang tidak mengubah latar saat diblend (dipakai untuk area di luar video bila ukuran < layar penuh)
  const BLENDS = [
    { id: 'normal', name: 'Normal', css: 'normal' },
    { id: 'screen', name: 'Screen (sembunyikan hitam)', css: 'screen', neutral: 'black' },
    { id: 'lighten', name: 'Lighten', css: 'lighten', neutral: 'black' },
    { id: 'multiply', name: 'Multiply (sembunyikan putih)', css: 'multiply', neutral: 'white' },
    { id: 'overlay', name: 'Overlay', css: 'overlay', neutral: '0x808080' },
    { id: 'dodge', name: 'Color Dodge', css: 'color-dodge', neutral: 'black' }
  ];
  const MIRRORS = [
    { id: 'off', name: 'Mati' },
    { id: 'immediate', name: 'Langsung dibalik (kiri ↔ kanan)' },
    { id: 'after', name: 'Dibalik setelah N menit' },
    { id: 'alt', name: 'Bolak-balik (normal ↔ dibalik)' }
  ];
  const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  const oneOf = (v, list, d) => list.includes(v) ? v : d;
  const f3 = (n) => (Math.round(n * 1000) / 1000).toString();
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);

  const DEFAULTS = {
    on: false,                                  // false = hanya backdrop (video sumber tidak dipakai)
    blend: 'normal', op: 1,
    chroma: { on: false, color: '#00ff00', sim: 0.3, smooth: 0.1 },
    speed: 1,                                   // kecepatan gerak video overlay (1 = normal, 0.5 = setengah / slow motion)
    full: true, x: 0.5, y: 0.5, scale: 0.6,     // x,y = titik tengah (0..1), scale = lebar relatif terhadap layar
    mirror: { mode: 'off', min: 1, iv: 60 }
  };

  // bersihkan pengaturan dari renderer (tidak dipercaya)
  function sanitize(ov) {
    const o = ov && typeof ov === 'object' ? ov : {}, c = o.chroma && typeof o.chroma === 'object' ? o.chroma : {}, m = o.mirror && typeof o.mirror === 'object' ? o.mirror : {};
    const chroma = { on: !!c.on, color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color.toLowerCase() : DEFAULTS.chroma.color, sim: clamp(c.sim, 0.05, 0.8, 0.3), smooth: clamp(c.smooth, 0, 0.5, 0.1) };
    return {
      on: !!o.on,
      blend: chroma.on ? 'normal' : oneOf(o.blend, BLENDS.map(b => b.id), 'normal'),   // chroma key memakai alpha -> blend Normal
      op: clamp(o.op, 0.05, 1, 1), chroma, speed: clamp(o.speed, 0.1, 1, 1),
      full: o.full !== false, x: clamp(o.x, 0, 1, 0.5), y: clamp(o.y, 0, 1, 0.5), scale: clamp(o.scale, 0.15, 2, 0.6),
      mirror: { mode: oneOf(m.mode, MIRRORS.map(x => x.id), 'off'), min: clamp(m.min, 0.5, 60, 1), iv: clamp(m.iv, 5, 600, 60) }
    };
  }

  // awalan filter untuk memperlambat video sumber (dipasang SEBELUM filter fps supaya frame diulang rata); '' bila kecepatan normal
  // filter mirror (hflip) menurut mode; '' bila mati. Dipakai overlay dan backdrop.
  const mirrorFilter = (mm) => {
    if (!mm) return '';
    if (mm.mode === 'immediate') return 'hflip';
    if (mm.mode === 'after') return `hflip=enable='gte(t,${f3(mm.min * 60)})'`;
    if (mm.mode === 'alt') return `hflip=enable='gte(mod(t,${f3(mm.iv * 2)}),${f3(mm.iv)})'`;
    return '';
  };
  const slowPrefix = (ov) => ov && ov.speed < 0.999 ? `setpts=PTS/${f3(ov.speed)},` : '';

  /**
   * Filter untuk menumpuk video sumber (label vin, ukuran W×H) di atas backdrop (label bin, ukuran W×H) -> label out.
   * Urutan input blend: lapisan atas (video) dulu, lalu latar — dihitung di RGB (gbrp) supaya warna benar.
   */
  function overlayFilters({ ov, vin, bin, out, W, H }) {
    const f = [], c = [], bl = BLENDS.find(b => b.id === ov.blend) || BLENDS[0];
    const mf = mirrorFilter(ov.mirror); if (mf) c.push(mf);
    const w = ov.full ? W : even(W * ov.scale), h = ov.full ? H : even(H * ov.scale);
    if (!ov.full) c.push(`scale=${w}:${h}:flags=bicubic`);
    const px = Math.round(ov.x * W - w / 2), py = Math.round(ov.y * H - h / 2);
    if (bl.id === 'normal') {
      const alpha = ov.chroma.on || ov.op < 0.999;
      if (alpha) c.push('format=yuva420p');
      if (ov.chroma.on) c.push(`colorkey=0x${ov.chroma.color.slice(1)}:${f3(ov.chroma.sim)}:${f3(ov.chroma.smooth)}`);
      if (ov.op < 0.999) c.push(`colorchannelmixer=aa=${f3(ov.op)}`);
      f.push(`[${vin}]${c.length ? c.join(',') : 'null'}[ovv]`);
      f.push(`[${bin}][ovv]overlay=x=${ov.full ? 0 : px}:y=${ov.full ? 0 : py}:format=auto:eof_action=repeat,format=yuv420p[${out}]`);
    } else {
      if (!ov.full) {   // bagian yang keluar layar dipotong, sisanya ditempel di kanvas netral (posisi bebas, ukuran boleh > layar)
        const x0 = Math.max(0, px), y0 = Math.max(0, py), cw = Math.max(2, Math.floor((Math.min(W, px + w) - x0) / 2) * 2), ch = Math.max(2, Math.floor((Math.min(H, py + h) - y0) / 2) * 2);
        c.push(`crop=${cw}:${ch}:${x0 - px}:${y0 - py}`, `pad=${W}:${H}:${x0}:${y0}:color=${bl.neutral}`);
      }
      c.push('format=gbrp');
      f.push(`[${vin}]${c.join(',')}[ovv]`);
      f.push(`[${bin}]format=gbrp[ovb]`);
      f.push(`[ovv][ovb]blend=all_mode=${bl.id}:all_opacity=${f3(ov.op)},format=yuv420p[${out}]`);
    }
    return f;
  }

  /**
   * Zoom + geser video sumber MODE BAGI 2×2 (diedit langsung di kotak video sumber).
   * tf = {z, x, y}: z = zoom (1 = pas menutup bingkai 16:9 / "cover", maks 8), x,y = titik tengah video dalam pecahan bingkai (0.5 = tengah).
   * Video selalu menutup bingkai penuh (tidak ada tepi hitam), jadi x,y dibatasi sesuai zoom. sa = aspek video, ta = aspek bingkai (16/9).
   */
  const TF_MAX = 8, TF_DEFAULT = () => ({ z: 1, x: 0.5, y: 0.5 });
  const tfDims = (sa, ta) => ({ cw: Math.max(sa / ta, 1), ch: Math.max(ta / sa, 1) });   // ukuran video "cover" dalam satuan bingkai
  function sanitizeTf(tf, sa, ta) {
    const t = tf && typeof tf === 'object' ? tf : {}, z = clamp(t.z, 1, TF_MAX, 1), d = tfDims(sa > 0 ? sa : ta, ta), mx = (d.cw * z - 1) / 2, my = (d.ch * z - 1) / 2;
    return { z, x: clamp(t.x, 0.5 - mx, 0.5 + mx, 0.5), y: clamp(t.y, 0.5 - my, 0.5 + my, 0.5) };
  }
  // bagian video (0..1) yang masuk ke cell 0..3 (kiri atas, kanan atas, kiri bawah, kanan bawah); cell 4 = seluruh bingkai (mode 1 penuh)
  function cellCrop(tf, sa, ta, cell) {
    const t = sanitizeTf(tf, sa, ta), d = tfDims(sa, ta), vw = d.cw * t.z, vh = d.ch * t.z, left = t.x - vw / 2, top = t.y - vh / 2;
    if (cell === 4) return { x: -left / vw, y: -top / vh, width: 1 / vw, height: 1 / vh };   // cell 4 = "1 penuh": seluruh bingkai, tanpa dibagi 2×2
    return { x: ((cell % 2) * 0.5 - left) / vw, y: (Math.floor(cell / 2) * 0.5 - top) / vh, width: 0.5 / vw, height: 0.5 / vh };
  }

  return { BLENDS, MIRRORS, DEFAULTS, sanitize, slowPrefix, mirrorFilter, overlayFilters, TF_MAX, TF_DEFAULT, tfDims, sanitizeTf, cellCrop };
});
