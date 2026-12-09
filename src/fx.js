// Efek Video Grid: spectrum audio, particles, teks overlay. Murni filtergraph ffmpeg.
// File ini dipakai main.js (require) dan renderer (script tag) -> satu sumber daftar preset.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.FX = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const FRAME_AR = 16 / 9;
  const RING_FOV = 265;   // sudut pandang proyeksi ring: makin besar makin kecil ring-nya, seluruh batang tetap di dalam kotak layer

  const PALETTES = [
    { id: 'auto', name: 'Bawaan', hex: '#FFFFFF' },
    { id: 'gold', name: 'Emas', hex: '#FFC83D' },
    { id: 'cyan', name: 'Cyan', hex: '#38E8FF' },
    { id: 'pink', name: 'Pink', hex: '#FF3D9A' },
    { id: 'green', name: 'Hijau', hex: '#4DFF88' },
    { id: 'violet', name: 'Ungu', hex: '#9B6BFF' },
    { id: 'orange', name: 'Oranye', hex: '#FF8A2B' },
    { id: 'red', name: 'Merah', hex: '#FF3B3B' },
    { id: 'white', name: 'Putih', hex: '#FFFFFF' },
    { id: 'rainbow', name: 'Pelangi', hex: '#FF3D9A' }
  ];
  const pal = (id) => PALETTES.find(p => p.id === id) || PALETTES[0];
  const hexRgb = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const f3 = (n) => (Math.round(n * 1000) / 1000).toString();

  // ---------- warna ----------
  // Layer dirender putih/natural di atas hitam, lalu diwarnai. Hitam + mode "screen" = transparan.
  function tint(colorId, def, natural) {
    let id = colorId || 'auto';
    if (id === 'auto') { if (natural) return ''; id = def || 'white'; }
    const p = pal(id), [r, g, b] = hexRgb(p.hex).map(v => f3(v / 255));
    let s = `,format=gray,format=gbrp,colorchannelmixer=rr=${r}:gg=${g}:bb=${b}`;
    if (id === 'rainbow') s += `,format=yuv444p,hue=h='t*70',format=gbrp`;
    return s;
  }
  const glow = (p, sigma) => `,split=2[${p}a][${p}b];[${p}b]gblur=sigma=${sigma}[${p}c];[${p}a][${p}c]blend=all_mode=addition`;
  const thick = (n) => ',dilation'.repeat(n);
  const BOOST = ',lutrgb=r=val*2.2:g=val*2.2:b=val*2.2';

  // ---------- SPECTRUM (45) ----------
  // src(o): rantai filter dari audio [o.in] sampai video RGB; o = {in,p,w,h,fps}
  const FQ = (o, mode, extra = '') => `[${o.in}]showfreqs=s=${o.w}x${o.h}:rate=${o.fps}:mode=${mode}:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white${extra},format=gbrp`;
  const WV = (o, mode) => `[${o.in}]showwaves=s=${o.w}x${o.h}:rate=${o.fps}:mode=${mode}:colors=white:n=${Math.max(1, Math.round(44100 / o.fps / (o.w / 4)))},format=gbrp`;
  // bar diskrit: dihitung di n kolom lalu diperbesar + celah hitam (gaya equalizer viral)
  const BARS = (o, n, gap = 2) => `[${o.in}]showfreqs=s=${n}x${o.h}:rate=${o.fps}:mode=bar:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white,format=gbrp,scale=${o.w}:${o.h}:flags=neighbor,drawgrid=w=${f3(o.w / n)}:h=ih+8:t=${gap}:c=black`;
  // energi lagu (0..255 di luminansi) -> video gray berukuran w x h; band 'bass' = hanya nada rendah
  const ENERGY = (inL, w, h, fps, band, gain) => `[${inL}]${band === 'bass' ? 'lowpass=f=180,' : ''}showvolume=r=${fps}:w=80:h=16:b=0:t=0:v=0:f=0.9:c=0xffffffff,format=gray,scale=1:1:flags=area${gain ? ',format=gbrp,lutrgb=r=clip(64+(val-90)*1.9\\,64\\,255):g=clip(64+(val-90)*1.9\\,64\\,255):b=clip(64+(val-90)*1.9\\,64\\,255)' : ''},scale=${w}:${h}:flags=neighbor,format=gbrp`;
  const PULSE = 'clip((B-90)/100,0,1)';
  // lingkaran berdenyut: dihitung di resolusi kecil (ringan) lalu diperbesar & dihaluskan
  const pulseCircle = (o, band, expr) => { const lw = even(Math.max(96, o.w / 4)), lh = even(Math.max(96, o.h / 4)); return `${ENERGY(o.in, lw, lh, o.fps, band)}[${o.p}e];color=c=black:s=${lw}x${lh}:r=${o.fps},format=gbrp[${o.p}k];[${o.p}k][${o.p}e]blend=all_expr='${expr}',scale=${o.w}:${o.h}:flags=bicubic,gblur=sigma=1.2`; };
  const mirror = (o, chain) => `${chain},split=2[${o.p}m1][${o.p}m2];[${o.p}m2]vflip[${o.p}m3];[${o.p}m1][${o.p}m3]vstack`;
  const ring = (o, mode) => `[${o.in}]showfreqs=s=${even(o.w * 2.2)}x${even(o.h * 0.6)}:rate=${o.fps}:mode=${mode}:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white,format=gbrp,split=2[${o.p}m1][${o.p}m2];[${o.p}m2]vflip[${o.p}m3];[${o.p}m1][${o.p}m3]vstack,v360=input=equirect:output=sg:pitch=-90:d_fov=${RING_FOV}:w=${o.w}:h=${o.h}`;
  // spektrogram: dihitung di lebar kecil lalu diperbesar -> cepat penuh & bergaya piksel
  const SPG = (o, args) => `[${o.in}]showspectrum=s=${even(o.w / 4)}x${even(o.h / 2)}:${args}:fscale=log:legend=0:fps=${o.fps},format=gbrp,scale=${o.w}:${o.h}:flags=neighbor`;
  const persp = (o, x0, x1, y1, y3) => `perspective=x0=${x0}:y0=0:x1=${x1}:y1=${y1}:x2=0:y2=${o.h}:x3=${o.w}:y3=${y3}:sense=destination:interpolation=linear`;


  // ---------- helper untuk 20 spectrum baru (v1.12) ----------
  const hmirror = (o, chain, tag = 'h') => `${chain},split=2[${o.p}${tag}1][${o.p}${tag}2];[${o.p}${tag}2]hflip[${o.p}${tag}3];[${o.p}${tag}3][${o.p}${tag}1]hstack`;
  // ring generik: chain = bar/garis horizontal lebar 2.2w x 0.6h; inward = batang menunjuk ke dalam
  const ringFrom = (o, chain, inward) => `${chain},split=2[${o.p}r1][${o.p}r2];[${o.p}r2]vflip[${o.p}r3];${inward ? `[${o.p}r3][${o.p}r1]` : `[${o.p}r1][${o.p}r3]`}vstack,v360=input=equirect:output=sg:pitch=-90:d_fov=${RING_FOV}:w=${o.w}:h=${o.h}`;
  const ringFQ = (o, mode, extra = '') => `[${o.in}]showfreqs=s=${even(o.w * 2.2)}x${even(o.h * 0.6)}:rate=${o.fps}:mode=${mode}:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white${extra},format=gbrp`;
  const SPGO = (o, w, h, args) => `[${o.in}]showspectrum=s=${even(w)}x${even(h)}:${args}:fscale=log:legend=0:fps=${o.fps},format=gbrp`;
  // warna per posisi: r/g/b dihitung dari kecerahan bar (kanal r)
  const edge0 = 'drawbox=x=0:y=0:w=iw:h=ih:c=black:t=3,';   // tepi hitam agar perspective tidak menyeret piksel tepi
  const gradeRGB = (r, g, b) => `,geq=r='${r}':g='${g}':b='${b}'`;
  // v1.17.6: gradasi warna STATIS (hanya bergantung posisi X/Y) dihitung SEKALI pada satu frame lalu diulang, kemudian dikalikan ke bar
  // (blend multiply). Hasil identik dengan geq per-frame, tetapi ±8x lebih ringan. fr/fg/fb = faktor 0..1 per kanal (tanpa r(X,Y));
  // w,h = ukuran frame pada titik itu (harus sama dengan ukuran chain, karena blend butuh ukuran sama).
  const gradeMul = (o, w, h, fr, fg, fb) => {
    const A = `${o.p}gma`, B = `${o.p}gmb`, e = (f) => `255*clip(${f},0,1)`;
    return `,format=gbrp[${A}];color=c=black:s=${even(w)}x${even(h)}:r=${o.fps},trim=end_frame=1,format=gbrp,geq=r='${e(fr)}':g='${e(fg)}':b='${e(fb)}',loop=loop=-1:size=1:start=0,fps=${o.fps},format=gbrp[${B}];[${A}][${B}]blend=all_mode=multiply`;
  };
  const bandWave = (o, id, filt, vol, rgb) => `[${o.p}s${id}]${filt}volume=${vol},showwaves=s=${o.w}x${o.h}:rate=${o.fps}:mode=p2p:colors=white:n=${Math.max(1, Math.round(44100 / o.fps / (o.w / 4)))},format=gray,format=gbrp,dilation,colorchannelmixer=rr=${rgb[0]}:gg=${rgb[1]}:bb=${rgb[2]}[${o.p}w${id}]`;

  // ---------- helper v1.15 (20 spectrum tren baru) ----------
  // pulseGeq: seperti pulseCircle tetapi dihitung dengan geq (aman untuk st()/ld() dan multi-thread; blend berbagi state ekspresi antar thread)
  // energi lagu dibaca lewat p(0,0) (layer energi seragam), jadi PG = nilai denyut 0..1
  const PG = 'clip((p(0,0)-90)/100,0,1)', PGR = 'clip((r(0,0)-90)/100,0,1)';
  const pulseLow = (o) => [even(Math.max(96, o.w / 4)), even(Math.max(96, o.h / 4))];
  const pulseGeq = (o, band, expr) => { const [lw, lh] = pulseLow(o); return `${ENERGY(o.in, lw, lh, o.fps, band)},format=gray,geq=lum='${expr}',format=gbrp,scale=${o.w}:${o.h}:flags=bicubic,gblur=sigma=1.2`; };
  const pulseRGB = (o, band, eR, eG, eB) => { const [lw, lh] = pulseLow(o); return `${ENERGY(o.in, lw, lh, o.fps, band)},geq=r='${eR}':g='${eG}':b='${eB}',scale=${o.w}:${o.h}:flags=bicubic,gblur=sigma=1.2`; };
  const P_ = PG;
  // koordinat polar relatif pusat (dihitung di resolusi kecil): ld(0)=jarak, ld(1)=sudut
  const POLAR = 'st(0,hypot(X-W/2,Y-H/2));st(1,atan2(Y-H/2,X-W/2))';
  const siriW = (f, s, ph) => `clip(1-abs(Y-(H/2+H*0.33*(0.12+0.88*${PGR})*exp(-pow((X/W-0.5)*3.4,2))*sin(X/W*6.2832*${f}+T*${s}+${ph})))/(0.03*H),0,1)`;
  const SIRI = [siriW(2.2, 2.6, 0), siriW(3, -2, 1.7), siriW(1.6, 3.3, 3.1)];
  const mixW = (a, b, c) => `255*clip(${SIRI[0]}*${a}+${SIRI[1]}*${b}+${SIRI[2]}*${c},0,1)`;
  const RADAR_BLIPS = [[0.9, 0.31], [2.3, 0.2], [-1.2, 0.38], [-2.6, 0.12], [0.1, 0.22]];

  const SPECTRUMS = [
    { id: 'neon-bars', name: 'Neon Bars', cat: 'Bars', ar: 16 / 9, color: 'gold', glow: 5, src: (o) => BARS(o, 64) },
    { id: 'mirror-bars', name: 'Mirror Bars', cat: 'Bars', ar: 16 / 9, color: 'cyan', glow: 5, src: (o) => mirror(o, BARS({ ...o, h: even(o.h / 2) }, 48)) },
    { id: 'neon-line', name: 'Neon Line', cat: 'Bars', ar: 16 / 9, color: 'pink', glow: 4, src: (o) => FQ(o, 'line') + thick(1) },
    { id: 'dot-matrix', name: 'Dot Matrix', cat: 'Bars', ar: 16 / 9, color: 'green', glow: 4, src: (o) => FQ(o, 'dot') + thick(2) },
    { id: 'led-eq', name: 'LED Equalizer', cat: 'Bars', ar: 16 / 9, color: 'green', glow: 4, src: (o) => `${BARS(o, 28, 4)},drawgrid=w=iw+8:h=${Math.max(6, Math.round(o.h / 14))}:t=3:c=black` },
    { id: 'ring-line', name: 'Ring Line', cat: '3D & Ring', ar: 1, color: 'pink', glow: 6, src: (o) => ring(o, 'line') + thick(1) },
    { id: 'wave-ring', name: 'Wave Ring', cat: '3D & Ring', ar: 1, color: 'cyan', glow: 6,
      src: (o) => `[${o.in}]volume=0.3,showwaves=s=${even(o.w * 2)}x${o.h}:rate=${o.fps}:mode=p2p:colors=white:n=${Math.max(1, Math.round(44100 / o.fps / (o.w / 2)))},format=gbrp${thick(1)},v360=input=equirect:output=sg:pitch=-90:d_fov=${RING_FOV}:w=${o.w}:h=${o.h}` },
    { id: 'bass-ring', heavy: 1, name: 'Bass Pulse Ring', cat: 'Pulse', ar: 1, color: 'orange', glow: 7, bass: true,
      src: (o) => pulseCircle(o, 'bass', `255*clip(1-abs(hypot(X-W/2,Y-H/2)-(0.14+0.3*${PULSE})*H)/2.2,0,1)`) },
    { id: 'bass-orb', heavy: 1, name: 'Bass Orb', cat: 'Pulse', ar: 1, color: 'violet', glow: 8, bass: true,
      src: (o) => pulseCircle(o, 'bass', `255*pow(clip(1-hypot(X-W/2,Y-H/2)/((0.1+0.36*${PULSE})*H),0,1),0.7)`) },
    { id: 'circle-ring', name: 'Circle Ring', cat: '3D & Ring', ar: 1, color: 'cyan', glow: 6, src: (o) => ring(o, 'bar') },
    { id: 'floor-3d', name: '3D Floor Bars', cat: '3D & Ring', ar: 16 / 9, color: 'violet', glow: 5,
      src: (o) => { const hh = even(o.h / 2); return `${FQ({ ...o, h: hh }, 'bar')},split=2[${o.p}m1][${o.p}m2];[${o.p}m2]vflip,lutrgb=r=val*0.3:g=val*0.3:b=val*0.3[${o.p}m3];[${o.p}m1][${o.p}m3]vstack,${persp(o, o.w * 0.14, o.w * 0.86, 0, o.h)}`; } },
    { id: 'tunnel-3d', name: '3D Tunnel', cat: '3D & Ring', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => `${SPG(o, 'mode=combined:slide=scroll:color=cool')},${persp(o, 0, o.w, o.h * 0.3, o.h * 0.7)}` },
    { id: 'wave-cline', name: 'Wave Cline', cat: 'Wave', ar: 16 / 9, color: 'pink', glow: 5, src: (o) => WV(o, 'cline') },
    { id: 'wave-line', name: 'Wave Line', cat: 'Wave', ar: 16 / 9, color: 'cyan', glow: 4, src: (o) => WV(o, 'line') },
    { id: 'wave-dots', name: 'Wave Dots', cat: 'Wave', ar: 16 / 9, color: 'gold', glow: 4, src: (o) => WV(o, 'point') + thick(2) + BOOST },
    { id: 'wave-angular', name: 'Wave Angular', cat: 'Wave', ar: 16 / 9, color: 'green', glow: 4, src: (o) => WV(o, 'p2p') + thick(1) + BOOST },
    { id: 'piano-cqt', name: 'Piano CQT', cat: 'Pro', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => `[${o.in}]showcqt=s=${o.w}x${o.h}:fps=${o.fps}:axis_h=0:sono_h=0:count=6:bar_g=2:csp=bt709,format=gbrp` },
    { id: 'waterfall-cqt', name: 'Waterfall CQT', cat: 'Pro', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => `[${o.in}]showcqt=s=${o.w}x${o.h}:fps=${o.fps}:axis_h=0:bar_h=${even(o.h / 3)}:sono_h=${even(o.h * 2 / 3)}:count=6,format=gbrp` },
    { id: 'magma-spec', name: 'Magma Spectrogram', cat: 'Spectrogram', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => SPG(o, 'mode=combined:slide=scroll:color=magma') },
    { id: 'rainbow-spec', name: 'Rainbow Spectrogram', cat: 'Spectrogram', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => SPG(o, 'mode=separate:slide=scroll:color=rainbow') },
    { id: 'nebula-spec', name: 'Nebula Spectrogram', cat: 'Spectrogram', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => SPG(o, 'mode=combined:slide=scroll:color=nebulae') },
    { id: 'lissajous', name: 'Lissajous', cat: 'Scope', ar: 1, color: 'green', glow: 4,
      src: (o) => `[${o.in}]avectorscope=s=${o.w}x${o.h}:rate=${o.fps}:mode=lissajous_xy:zoom=2:draw=line:rf=40:gf=40:bf=40,format=gbrp` },
    { id: 'polar-scope', name: 'Polar Scope', cat: 'Scope', ar: 1, color: 'pink', glow: 4,
      src: (o) => `[${o.in}]avectorscope=s=${o.w}x${o.h}:rate=${o.fps}:mode=polar:zoom=2:draw=line:rf=40:gf=40:bf=40,format=gbrp` },
    { id: 'histogram', name: 'Histogram', cat: 'Scope', ar: 16 / 9, color: 'orange', glow: 3,
      src: (o) => `[${o.in}]ahistogram=s=${even(o.w / 4)}x${even(o.h / 2)}:rate=${o.fps}:dmode=separate:scale=log:ascale=log:rheight=0.1,format=gbrp,scale=${o.w}:${o.h}:flags=neighbor` },
    { id: 'vu-meter', name: 'VU Meter', cat: 'Scope', ar: 8, color: 'gold', glow: 3,
      src: (o) => `[${o.in}]showvolume=r=${o.fps}:w=${o.w}:h=${even(o.h / 2 - 2)}:b=0:t=0:v=0:f=0.9,scale=${o.w}:${o.h},format=gbrp` }
    ,
    // ===== v1.12: 20 spectrum baru =====
    { id: 'rainbow-bars', name: 'Rainbow Bars', cat: 'Warna', mk: 'bars', mc: 'rainbow', ar: 16 / 9, color: 'auto', glow: 5, natural: true,
      src: (o) => `${BARS(o, 48, 3)}${gradeMul(o, o.w, o.h, '0.55+0.45*sin(X/W*6.2832)', '0.55+0.45*sin(X/W*6.2832+2.094)', '0.55+0.45*sin(X/W*6.2832+4.189)')}` },
    { id: 'fire-bars', name: 'Fire Bars', cat: 'Warna', mk: 'bars', mc: 'fire', ar: 16 / 9, color: 'auto', glow: 6, natural: true,
      src: (o) => `${BARS(o, 56, 3)}${gradeMul(o, o.w, o.h, '1', 'clip((1-Y/H)*2.4,0,1)', '0.18*pow(clip((1-Y/H)*1.6,0,1),3)')}` },
    { id: 'stack-led', name: 'Stack LED Warna', cat: 'Warna', mk: 'led', mc: 'led', ar: 16 / 9, color: 'auto', glow: 4, natural: true,
      src: (o) => `${BARS(o, 24, 5)},drawgrid=w=iw+8:h=${Math.max(6, Math.round(o.h / 16))}:t=3:c=black${gradeMul(o, o.w, o.h, 'clip((1-Y/H)*2.2,0,1)', 'clip(2.2-(1-Y/H)*2.2,0,1)', '0')}` },
    { id: 'wings', name: 'Mirror Wings', cat: 'Bars', mk: 'wings', ar: 16 / 9, color: 'cyan', glow: 5,
      src: (o) => hmirror(o, BARS({ ...o, w: even(o.w / 2) }, 30, 3)) },
    { id: 'reflect-bars', name: 'Reflection Bars', cat: 'Bars', mk: 'reflect', ar: 16 / 9, color: 'pink', glow: 5,
      src: (o) => { const ht = even(o.h * 0.64), hb = even(o.h - ht); return `${BARS({ ...o, h: ht }, 44, 3)},split=2[${o.p}f1][${o.p}f2];[${o.p}f2]vflip,crop=iw:${hb}:0:0${gradeMul(o, o.w, hb, '0.5*(1-Y/H)', '0.5*(1-Y/H)', '0.5*(1-Y/H)')}[${o.p}f3];[${o.p}f1][${o.p}f3]vstack`; } },
    { id: 'mountain', name: 'Smooth Mountain', cat: 'Bars', mk: 'mountain', ar: 16 / 9, color: 'violet', glow: 7,
      src: (o) => `${FQ(o, 'bar')},gblur=sigma=5:sigmaV=0.6,lutrgb=r=val*2.6:g=val*2.6:b=val*2.6` },
    { id: 'needles', name: 'Needle Mirror', cat: 'Bars', mk: 'needles', ar: 16 / 9, color: 'white', glow: 6,
      src: (o) => mirror(o, BARS({ ...o, h: even(o.h / 2) }, 110, 2)) },
    { id: 'wall-3d', name: '3D Wall', cat: '3D & Ring', mk: 'wall', ar: 16 / 9, color: 'cyan', glow: 5,
      src: (o) => `${BARS(o, 40, 4)},${edge0}${persp(o, 0, o.w, o.h * 0.2, o.h * 0.8)}` },
    { id: 'terrain-3d', name: '3D Synthwave Terrain', cat: '3D & Ring', mk: 'spectro', ar: 16 / 9, color: 'auto', glow: 0, natural: true,
      src: (o) => `${SPGO(o, o.w / 4, o.h / 2, 'mode=combined:slide=scroll:color=plasma:orientation=horizontal')},scale=${o.w}:${o.h}:flags=neighbor,${edge0}${persp(o, o.w * 0.3, o.w * 0.7, 0, o.h)}` },
    { id: 'wave-floor-3d', name: '3D Wave Floor', cat: '3D & Ring', mk: 'wave', ar: 16 / 9, color: 'cyan', glow: 6,
      src: (o) => `${WV(o, 'p2p')}${thick(1)}${BOOST},${edge0}${persp(o, o.w * 0.22, o.w * 0.78, 0, o.h)}` },
    { id: 'tilt-ring-3d', name: '3D Tilt Ring', cat: '3D & Ring', mk: 'tilt', ar: 16 / 9, color: 'pink', glow: 6,
      src: (o) => { const d = even(o.h); return `${ringFrom({ ...o, w: d, h: d }, ringFQ({ ...o, w: d, h: d }, 'bar'), false)}${thick(0)},pad=${o.w}:${o.h}:${even((o.w - d) / 2)}:0:black,${edge0}${persp(o, o.w * 0.12, o.w * 0.88, o.h * 0.3, o.h)}`; } },
    { id: 'vortex', name: 'Vortex Tunnel', cat: '3D & Ring', mk: 'ring', ar: 1, color: 'auto', glow: 4, natural: true,
      src: (o) => `${SPGO(o, o.w / 2, o.h / 2, 'mode=combined:slide=scroll:color=rainbow:orientation=horizontal')},scale=${even(o.w * 2)}:${o.h}:flags=bilinear,v360=input=equirect:output=sg:pitch=-90:w=${o.w}:h=${o.h}` },
    { id: 'radial-spec', name: 'Radial Spectrogram', cat: 'Spectrogram', mk: 'ring', ar: 1, color: 'auto', glow: 4, natural: true,
      src: (o) => `${SPGO(o, o.w / 2, o.h / 2, 'mode=combined:slide=scroll:color=magma')},scale=${even(o.w * 2)}:${o.h}:flags=bilinear,v360=input=equirect:output=sg:pitch=-90:w=${o.w}:h=${o.h}` },
    { id: 'dot-ring', heavy: 1, name: 'Dot Ring', cat: '3D & Ring', mk: 'ring', ar: 1, color: 'gold', glow: 6,
      src: (o) => ringFrom(o, ringFQ(o, 'dot') + thick(2), false) },
    { id: 'inner-ring', name: 'Inner Ring', cat: '3D & Ring', mk: 'ring', ar: 1, color: 'green', glow: 6,
      src: (o) => ringFrom(o, ringFQ(o, 'bar'), true) },
    { id: 'double-ring', name: 'Double Ring', cat: '3D & Ring', mk: 'ring', ar: 1, color: 'violet', glow: 6,
      src: (o) => `${ringFrom(o, ringFQ(o, 'bar'), false)},split=2[${o.p}d1][${o.p}d2];[${o.p}d2]scale=${even(o.w * 0.5)}:${even(o.h * 0.5)},pad=${o.w}:${o.h}:${even(o.w * 0.25)}:${even(o.h * 0.25)}:black[${o.p}d3];[${o.p}d1][${o.p}d3]blend=all_mode=addition` },
    { id: 'flower-ring', name: 'Flower Ring', cat: '3D & Ring', mk: 'ring', ar: 1, color: 'orange', glow: 7,
      src: (o) => ringFrom(o, `[${o.in}]showfreqs=s=18x${even(o.h * 0.6)}:rate=${o.fps}:mode=bar:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white,format=gbrp,scale=${even(o.w * 2.2)}:${even(o.h * 0.6)}:flags=bicubic`, false) },
    { id: 'tri-wave', name: 'Tri-Band Wave', cat: 'Wave', mk: 'tri', mc: 'tri', ar: 16 / 9, color: 'auto', glow: 5, natural: true,
      src: (o) => `[${o.in}]asplit=3[${o.p}s1][${o.p}s2][${o.p}s3];${bandWave(o, 1, 'lowpass=f=300,', 1.6, [1, 0.24, 0.6])};${bandWave(o, 2, 'highpass=f=300,lowpass=f=3000,', 1.8, [1, 0.8, 0.24])};${bandWave(o, 3, 'highpass=f=3000,', 3, [0.22, 0.9, 1])};[${o.p}w1][${o.p}w2]blend=all_mode=screen[${o.p}w12];[${o.p}w12][${o.p}w3]blend=all_mode=screen` },
    { id: 'kaleido', name: 'Kaleidoscope', cat: 'Spectrogram', mk: 'spectro', ar: 1, color: 'auto', glow: 3, natural: true,
      src: (o) => `${SPGO(o, o.w / 4, o.h / 4, 'mode=combined:slide=scroll:color=rainbow')},scale=${even(o.w / 2)}:${even(o.h / 2)}:flags=neighbor,split=2[${o.p}k1][${o.p}k2];[${o.p}k2]hflip[${o.p}k3];[${o.p}k1][${o.p}k3]hstack,split=2[${o.p}k4][${o.p}k5];[${o.p}k5]vflip[${o.p}k6];[${o.p}k4][${o.p}k6]vstack` },
    { id: 'vector-dots', name: 'Vector Stars', cat: 'Scope', mk: 'scope', ar: 1, color: 'cyan', glow: 6,
      src: (o) => `[${o.in}]avectorscope=s=${o.w}x${o.h}:rate=${o.fps}:mode=lissajous_xy:zoom=3:draw=dot:rf=70:gf=70:bf=70,format=gbrp${thick(1)}` }
    ,
    // ===== v1.15: 20 spectrum tren baru (2D & 3D) =====
    { id: 'crt-scope', name: 'Retro CRT Scope', cat: 'Retro', v15: 1, mk: 'crt', ar: 16 / 9, color: 'green', glow: 5,
      src: (o) => `${WV(o, 'p2p')}${thick(1)},lagfun=decay=0.86[${o.p}a];color=c=black:s=${o.w}x${o.h}:r=${o.fps},format=gbrp,drawgrid=w=${f3(o.w / 10)}:h=${f3(o.h / 8)}:t=1:c=white@0.22[${o.p}b];[${o.p}a][${o.p}b]blend=all_mode=addition,drawgrid=w=iw:h=3:t=1:c=black@0.3` },
    { id: 'chroma-bars', name: 'Chromatic Glitch Bars', cat: 'Bars', v15: 1, mk: 'chroma', ar: 16 / 9, color: 'auto', glow: 4, natural: true,
      src: (o) => `${BARS(o, 56, 4)},rgbashift=rh=${-Math.max(3, Math.round(o.w / 110))}:bh=${Math.max(3, Math.round(o.w / 110))}:rv=-2:bv=2` },
    { id: 'sonar-ripple', name: 'Sonar Ripple', cat: 'Pulse', v15: 1, mk: 'sonar', bass: true, ar: 1, color: 'cyan', glow: 6,
      src: (o) => pulseGeq(o, 'bass', `255*pow(0.5+0.5*cos(6.2832*(hypot(X-W/2,Y-H/2)/H*5-T*0.7)),5)*clip(1-hypot(X-W/2,Y-H/2)/H*2.05,0,1)*(0.3+0.7*${P_})`) },
    { id: 'heart-pulse', name: 'Heart Pulse', cat: 'Pulse', v15: 1, mk: 'heart', bass: true, ar: 1, color: 'pink', glow: 8,
      src: (o) => pulseGeq(o, 'bass', `st(0,(X-W/2)/((0.2+0.12*${P_})*H));st(1,0.3-(Y-H/2)/((0.2+0.12*${P_})*H));st(2,hypot(ld(0),ld(1)-sqrt(abs(ld(0)))));255*clip((1-ld(2))*7,0,1)`) },
    { id: 'star-burst', name: 'Star Burst', cat: 'Pulse', v15: 1, mk: 'starburst', bass: true, ar: 1, color: 'gold', glow: 8,
      src: (o) => pulseGeq(o, 'bass', `${POLAR};st(1,ld(1)+T*0.6);st(2,(0.1+0.28*${P_})*H*(0.32+0.68*pow(abs(cos(4*ld(1))),3)));255*clip((ld(2)-ld(0))/(0.035*H),0,1)*(1-0.35*ld(0)/max(ld(2),1))`) },
    { id: 'halftone', name: 'Halftone Pulse', cat: 'Pulse', v15: 1, mk: 'halftone', bass: true, ar: 1, color: 'pink', glow: 5,
      src: (o) => pulseGeq(o, 'bass', `st(0,0.07*H);st(1,floor(X/ld(0))*ld(0)+ld(0)/2);st(2,floor(Y/ld(0))*ld(0)+ld(0)/2);st(3,hypot(ld(1)-W/2,ld(2)-H/2)/H);st(4,ld(0)*0.52*clip(0.1+0.9*pow(0.5+0.5*cos(ld(3)*11-T*2.6),2)*(0.35+0.65*${P_}),0,1));255*clip((ld(4)-hypot(X-ld(1),Y-ld(2)))/1.1,0,1)*clip((0.47-ld(3))*12,0,1)`) },
    { id: 'vinyl', name: 'Vinyl Record', cat: 'Retro', v15: 1, mk: 'vinyl', bass: true, ar: 1, color: 'gold', glow: 5,
      src: (o) => pulseGeq(o, 'bass', `${POLAR};st(0,ld(0)/H);st(2,0.43*(1+0.025*${P_}));st(3,0.5+0.5*cos(ld(0)*140));st(4,pow(0.5+0.5*cos(2*(ld(1)-T*1.8)),5));255*clip(lt(ld(0),ld(2))*gt(ld(0),0.16)*(0.1+0.1*ld(3)+0.6*ld(4)*(0.5+0.5*ld(3))+0.1*${P_})+clip(1-abs(ld(0)-ld(2))/0.012,0,1)*0.9+lt(ld(0),0.14)*gt(ld(0),0.02)*(0.5+0.4*ld(4))+clip(1-abs(ld(0)-0.15)/0.01,0,1)*0.9,0,1)`) },
    { id: 'radar', name: 'Radar Sweep', cat: 'Retro', v15: 1, mk: 'radar', bass: true, ar: 1, color: 'green', glow: 5,
      src: (o) => pulseGeq(o, 'bass', `${POLAR};st(0,ld(0)/H);st(2,mod(T*1.9-ld(1)+6.2832,6.2832));255*clip(pow(clip(1-ld(2)/2.4,0,1),2)*lt(ld(0),0.45)*0.85+(clip(1-abs(ld(0)-0.15)/0.008,0,1)+clip(1-abs(ld(0)-0.3)/0.008,0,1)+clip(1-abs(ld(0)-0.45)/0.008,0,1)+max(clip(1-abs(X-W/2)/1.2,0,1),clip(1-abs(Y-H/2)/1.2,0,1))*lt(ld(0),0.45))*0.35+${RADAR_BLIPS.map(([a, r]) => `clip(1-hypot(X-W/2-${f3(Math.cos(a) * r)}*H,Y-H/2-${f3(Math.sin(a) * r)}*H)/(0.025*H*(0.7+0.8*${P_})),0,1)*pow(clip(1-mod(T*1.9-${f3(a)}+12.5664,6.2832)/4.5,0,1),1.2)`).join('+')},0,1)`) },
    { id: 'hang-bars', name: 'Curtain Lights', cat: 'Bars', v15: 1, mk: 'hang', ar: 16 / 9, color: 'cyan', glow: 5,
      src: (o) => `${BARS(o, 60, 3)},vflip${gradeMul(o, o.w, o.h, '1-0.6*Y/H', '1-0.6*Y/H', '1-0.6*Y/H')}` },
    { id: 'ghost-bars', name: 'Gravity Ghost Bars', cat: 'Bars', v15: 1, mk: 'ghost', ar: 16 / 9, color: 'violet', glow: 5,
      src: (o) => `${BARS(o, 40, 4)},lagfun=decay=0.94` },
    { id: 'ridges', name: 'Ridge Lines (Unknown Pleasures)', cat: 'Wave', v15: 1, mk: 'ridges', ar: 16 / 9, color: 'white', glow: 3,
      src: (o) => { const N = 16, lh = even(Math.max(8, Math.floor(o.h / N))); return `[${o.in}]showfreqs=s=${o.w}x${lh}:rate=15:mode=line:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white,format=gbrp${thick(1)},tile=layout=1x${N}:overlap=${N - 1}:init_padding=${N - 1},fps=${o.fps},scale=${o.w}:${o.h}${gradeMul(o, o.w, o.h, '0.3+0.7*Y/H', '0.3+0.7*Y/H', '0.3+0.7*Y/H')}`; } },
    { id: 'liquid-blob', name: 'Liquid Blob', cat: 'Pulse', v15: 1, mk: 'blob', bass: true, ar: 1, color: 'violet', glow: 8,
      src: (o) => pulseGeq(o, 'bass', `${POLAR};st(2,H*(0.17+0.13*${P_})*(1+(0.06+0.1*${P_})*sin(3*ld(1)+T*2.3)+(0.05+0.07*${P_})*sin(5*ld(1)-T*1.7)+0.04*sin(2*ld(1)+T*3.1)));255*clip((ld(2)-ld(0))/(0.03*H),0,1)*(0.55+0.45*clip(ld(0)/ld(2),0,1))`) },
    { id: 'mandala', name: 'Mandala Pulse', cat: 'Pulse', v15: 1, mk: 'mandala', bass: true, ar: 1, color: 'orange', glow: 6,
      src: (o) => pulseGeq(o, 'bass', `st(0,hypot(X-W/2,Y-H/2)/H);st(1,atan2(Y-H/2,X-W/2));st(2,0.8+0.2*${P_});255*clip(clip(1-abs(ld(0)-ld(2)*0.46*(0.3+0.7*abs(cos(3*ld(1)+T*0.4))))/0.016,0,1)+clip(1-abs(ld(0)-ld(2)*0.36*(0.3+0.7*abs(cos(2*ld(1)-T*0.5))))/0.016,0,1)+clip(1-abs(ld(0)-ld(2)*0.26*(0.25+0.75*abs(cos(4*ld(1)+T*0.7))))/0.016,0,1)+clip(1-abs(ld(0)-0.05*(1+${P_}))/0.014,0,1),0,1)`) },
    { id: 'synth-sun', name: 'Synthwave Sun', cat: 'Retro', v15: 1, mk: 'sun', bass: true, ar: 1, color: 'auto', glow: 7, natural: true,
      src: (o) => `${pulseGeq(o, 'bass', `st(0,hypot(X-W/2,Y-H/2));st(1,(0.36+0.05*${P_})*H);st(2,Y/H-0.5);st(3,gt(ld(2),0)*lt(mod(Y/H*13-mod(T*0.35,1)+1,1),clip(ld(2)*2.4,0,0.85)));255*clip((ld(1)-ld(0))/(0.02*H),0,1)*(1-ld(3))`)}${gradeMul(o, o.w, o.h, '1', '0.9-0.75*clip((Y/H-0.2)/0.6,0,1)', '0.15+0.55*clip((Y/H-0.2)/0.6,0,1)')}` },
    { id: 'side-meters', name: 'Horizontal Meters', cat: 'Bars', v15: 1, mk: 'side', ar: 16 / 9, color: 'auto', glow: 5, natural: true,
      src: (o) => `${BARS({ ...o, w: o.h, h: o.w }, 26, 3)},transpose=1${gradeMul(o, o.w, o.h, '0.25+0.75*X/W', '0.95-0.7*X/W', '1-0.2*X/W')}` },
    { id: 'dna-helix', name: '3D DNA Helix', cat: '3D & Ring', v15: 1, mk: 'dna', bass: true, ar: 16 / 9, color: 'cyan', glow: 6,
      src: (o) => pulseGeq(o, 'bass', `st(0,X/W*6.2832*2.4+T*2.6);st(1,H*0.3*(0.5+0.5*${P_}));st(2,H/2+ld(1)*sin(ld(0)));st(3,H/2-ld(1)*sin(ld(0)));st(4,0.5+0.5*cos(ld(0)));st(5,clip(1-abs(Y-ld(2))/(H*0.034*(0.6+0.7*ld(4))),0,1)*(0.35+0.65*ld(4)));st(6,clip(1-abs(Y-ld(3))/(H*0.034*(1.3-0.7*ld(4))),0,1)*(0.35+0.65*(1-ld(4))));st(7,between(Y,min(ld(2),ld(3)),max(ld(2),ld(3)))*clip(1-abs(mod(X+W/48,W/24)-W/48)/1.1,0,1)*0.45);255*clip(max(ld(5),ld(6))+ld(7),0,1)`) },
    { id: 'globe-3d', name: '3D Wireframe Globe', cat: '3D & Ring', v15: 1, mk: 'globe', bass: true, ar: 1, color: 'cyan', glow: 6,
      src: (o) => pulseGeq(o, 'bass', `st(0,(X-W/2)/((0.33+0.04*${P_})*H));st(1,(Y-H/2)/((0.33+0.04*${P_})*H));st(2,ld(0)*ld(0)+ld(1)*ld(1));st(3,sqrt(max(1-ld(2),0)));st(4,atan2(ld(0),ld(3))+T*0.7);st(5,asin(clip(ld(1),-1,1)));st(6,max(clip(1-abs(sin(ld(4)*6))*6,0,1),clip(1-abs(sin(ld(5)*6))*6,0,1)));255*clip(lt(ld(2),1)*ld(6)*(0.25+0.75*ld(3))+clip(1-abs(sqrt(ld(2))-1)*14,0,1)*0.85+lt(ld(2),1)*0.06,0,1)`) },
    { id: 'warp-squares', name: '3D Warp Squares', cat: '3D & Ring', v15: 1, mk: 'warp', bass: true, ar: 1, color: 'pink', glow: 6,
      src: (o) => pulseGeq(o, 'bass', `st(0,(X-W/2)/H);st(1,(Y-H/2)/H);st(2,sin(T*0.4)*0.25);st(3,ld(0)*cos(ld(2))-ld(1)*sin(ld(2)));st(4,ld(0)*sin(ld(2))+ld(1)*cos(ld(2)));st(5,max(abs(ld(3)),abs(ld(4)))*2.8+0.002);255*clip((pow(0.5+0.5*cos(6.2832*(0.35/(ld(5)+0.03)+T*0.8)),9)+0.5*clip(1-abs(abs(ld(3))-abs(ld(4)))*14,0,1)*clip(ld(5),0,1))*clip(ld(5)*2.5,0,1)*clip((1.05-ld(5))*6,0,1)*(0.35+0.65*${P_}),0,1)`) },
    { id: 'siri-wave', name: 'Siri Wave', cat: 'Wave', v15: 1, mk: 'siri', bass: true, ar: 16 / 9, color: 'auto', glow: 6, natural: true,
      src: (o) => pulseRGB(o, 'bass', mixW(1, 0.15, 0.5), mixW(0.2, 0.85, 0.35), mixW(0.85, 1, 1)) },
    { id: 'dot-grid', name: 'Dot Grid Equalizer', cat: 'Bars', v15: 1, mk: 'dotgrid', ar: 16 / 9, color: 'auto', glow: 5, natural: true,
      src: (o) => { const cw = f3(o.w / 24), ch = f3(o.h / 16), L = `r(floor(X/${cw})*${cw}+${cw}/2,floor(Y/${ch})*${ch}+${ch}/2)*clip(1.7*(1-hypot(mod(X,${cw})-${cw}/2,mod(Y,${ch})-${ch}/2)/(${f3(Math.min(o.w / 24, o.h / 16) * 0.44)})),0,1)`; return `[${o.in}]showfreqs=s=24x16:rate=${o.fps}:mode=bar:fscale=log:ascale=sqrt:win_size=4096:overlap=0.8:averaging=3:colors=white,format=gbrp,scale=${o.w}:${o.h}:flags=neighbor${gradeRGB(`${L}*(1-0.8*Y/H)`, `${L}*(0.25+0.7*Y/H)`, `${L}*(0.65+0.35*Y/H)`)}`; } }
  ];

  // ---------- PARTICLES (18) ----------
  // Koordinat di resolusi 480 lebar (skala otomatis). dir: 1 jatuh, -1 naik. S=ukuran sel, d=kepadatan, v=kecepatan px/dtk, r=radius
  const PARTICLES = [
    { id: 'snow', name: 'Salju Lembut', color: 'white', shape: 'dot', S: 22, d: 0.2, v: 38, r: 3.2, sw: 7, dir: 1, tw: 0.15, blur: 0.7 },
    { id: 'firefly', name: 'Kunang-kunang', color: 'green', shape: 'dot', S: 36, d: 0.14, v: 9, r: 4.2, sw: 14, dir: -1, tw: 0.85, blur: 1.4 },
    { id: 'gold-dust', name: 'Debu Emas', color: 'gold', shape: 'spark', S: 26, d: 0.2, v: 16, r: 5, sw: 5, dir: -1, tw: 0.7, blur: 0.8 },
    { id: 'rain', name: 'Hujan', color: 'cyan', shape: 'streak', ext: 3.4, S: 40, d: 0.18, v: 260, r: 3.4, sw: 0, dir: 1, tw: 0.1, blur: 0.5 },
    { id: 'bokeh', name: 'Bokeh Cahaya', color: 'pink', shape: 'bokeh', S: 56, d: 0.4, v: 8, r: 13, sw: 8, dir: -1, tw: 0.4, blur: 1.6 },
    { id: 'stars', name: 'Bintang Berkelip', color: 'white', shape: 'spark', S: 30, d: 0.16, v: 0, r: 5.5, sw: 0, dir: 1, tw: 0.95, blur: 0.6 },
    { id: 'ember', name: 'Bara Api', color: 'orange', shape: 'dot', S: 26, d: 0.2, v: 62, r: 2.6, sw: 10, dir: -1, tw: 0.6, blur: 0.9 },
    { id: 'petals', name: 'Kelopak Sakura', color: 'pink', shape: 'petal', S: 34, d: 0.13, v: 24, r: 7.5, sw: 13, dir: 1, tw: 0.1, blur: 0.6 },
    { id: 'bubbles', name: 'Gelembung', color: 'cyan', shape: 'ring', S: 46, d: 0.13, v: 22, r: 8, sw: 9, dir: -1, tw: 0.2, blur: 0.7 },
    { id: 'hearts', name: 'Hati Melayang', color: 'pink', shape: 'heart', S: 70, d: 0.55, v: 26, r: 15, sw: 9, dir: -1, tw: 0.2, blur: 0.9 },
    { id: 'dust', name: 'Debu Cahaya', color: 'white', shape: 'dot', S: 14, d: 0.22, v: 6, r: 1.8, sw: 5, dir: -1, tw: 0.8, blur: 0.9 },
    { id: 'rainbow-spark', name: 'Percikan Pelangi', color: 'rainbow', shape: 'spark', S: 30, d: 0.18, v: 30, r: 5.5, sw: 6, dir: 1, tw: 0.8, blur: 0.8 }
    ,{ id: 'meteor', name: 'Hujan Meteor', color: 'gold', shape: 'meteor', ext: 7, uni: 1, ang: 0.6, S: 72, d: 0.3, v: 220, dx: 150, r: 3.2, sw: 0, dir: 1, tw: 0.15, blur: 0.6 }
    ,{ id: 'blizzard', name: 'Badai Salju', color: 'white', shape: 'dot', S: 18, d: 0.26, v: 110, dx: 80, r: 2.4, sw: 4, dir: 1, tw: 0.1, blur: 0.6 }
    ,{ id: 'digital-rain', name: 'Hujan Digital', color: 'green', shape: 'streak', ext: 7, S: 46, d: 0.4, v: 150, r: 2.4, sw: 0, dir: 1, tw: 0.4, blur: 0.5 }
    ,{ id: 'glitter', name: 'Kilau Glitter', color: 'white', shape: 'spark', S: 16, d: 0.26, v: 0, r: 3.4, sw: 0, dir: 1, tw: 1, tws: 9, blur: 0.5 }
    ,{ id: 'aurora', name: 'Aurora', color: 'green', kind: 'aurora', blur: 3 }
    ,{ id: 'fog', name: 'Kabut Mistis', color: 'white', kind: 'fog', blur: 3.5 }
    // ===== v1.15: 20 particles tren baru =====
    ,{ id: 'notes', n15: 1, name: 'Nada Musik ♪', color: 'gold', shape: 'note', S: 64, d: 0.5, v: 22, r: 10, sw: 18, dir: -1, tw: 0.15, blur: 0.6, glow: 1 }
    ,{ id: 'confetti', n15: 1, name: 'Konfeti Pesta', color: 'rainbow', shape: 'confetti', S: 30, d: 0.35, v: 70, r: 5.5, sw: 16, dir: 1, tw: 0.1, blur: 0.4 }
    ,{ id: 'star5', n15: 1, name: 'Bintang Emas Jatuh', color: 'gold', shape: 'star5', S: 52, d: 0.3, v: 28, r: 8, sw: 8, dir: 1, tw: 0.55, tws: 4, blur: 0.5, glow: 1 }
    ,{ id: 'flake', heavy: 1, n15: 1, name: 'Kristal Salju', color: 'white', shape: 'flake', S: 56, d: 0.28, v: 20, r: 9, sw: 14, dir: 1, tw: 0.1, blur: 0.5, glow: 1 }
    ,{ id: 'leaf', heavy: 1, n15: 1, name: 'Daun Gugur', color: 'orange', shape: 'leaf', S: 56, d: 0.35, v: 30, r: 11, sw: 26, dir: 1, tw: 0.05, blur: 0.6 }
    ,{ id: 'crystal', n15: 1, name: 'Berlian Berputar', color: 'cyan', shape: 'crystal', S: 44, d: 0.22, v: 14, r: 7, sw: 6, dir: -1, tw: 0.7, tws: 2.5, blur: 0.5, glow: 1 }
    ,{ id: 'lantern', heavy: 1, n15: 1, name: 'Lampion Langit', color: 'orange', shape: 'lantern', S: 80, d: 0.45, v: 15, r: 12, sw: 8, dir: -1, tw: 0.25, blur: 1.1, glow: 1 }
    ,{ id: 'triangle', n15: 1, name: 'Segitiga Neon', color: 'pink', shape: 'poly', n: 3, S: 64, d: 0.3, v: 14, r: 14, sw: 10, dir: -1, tw: 0.2, blur: 0.6, glow: 1 }
    ,{ id: 'hexagon', n15: 1, name: 'Heksagon Neon', color: 'violet', shape: 'poly', n: 6, S: 60, d: 0.22, v: 12, r: 12, sw: 10, dir: 1, tw: 0.2, blur: 0.6, glow: 1 }
    ,{ id: 'crescent', n15: 1, name: 'Bulan Sabit', color: 'gold', shape: 'crescent', S: 90, d: 0.3, v: 9, r: 16, sw: 10, dir: -1, tw: 0.2, blur: 0.8, glow: 1 }
    ,{ id: 'pixel', n15: 1, name: 'Piksel 8-bit', color: 'green', shape: 'pixel', S: 26, d: 0.28, v: 55, r: 4, sw: 0, dir: 1, tw: 0.3, blur: 0.3 }
    ,{ id: 'butterfly', heavy: 1, n15: 1, name: 'Kupu-kupu', color: 'pink', shape: 'butterfly', S: 80, d: 0.32, v: 18, r: 15, sw: 32, dir: -1, tw: 0.1, blur: 0.6 }
    ,{ id: 'balloon', n15: 1, name: 'Balon Terbang', color: 'red', shape: 'balloon', S: 90, d: 0.4, v: 24, r: 14, sw: 10, dir: -1, tw: 0.05, blur: 0.6 }
    ,{ id: 'fireworks', heavy: 1, n15: 1, name: 'Kembang Api', color: 'rainbow', shape: 'burst', S: 120, d: 0.95, v: 0, r: 29, sw: 0, dir: 1, tw: 0.05, blur: 0.7, glow: 1 }
    ,{ id: 'warp', heavy: 1, n15: 1, name: '3D Warp Speed', color: 'white', kind: 'warp', blur: 0.8, glow: 1 }
    ,{ id: 'synth-grid', n15: 1, name: '3D Grid Synthwave', color: 'pink', kind: 'grid', blur: 0.8, glow: 1 }
    ,{ id: 'lava', n15: 1, name: 'Lava Lamp', color: 'orange', kind: 'lava', blur: 2 }
    ,{ id: 'godrays', n15: 1, name: 'Sinar Surya', color: 'gold', kind: 'rays', blur: 2.5 }
    ,{ id: 'galaxy', n15: 1, name: 'Galaksi Spiral', color: 'violet', kind: 'galaxy', blur: 0.8 }
    ,{ id: 'lasers', heavy: 1, n15: 1, name: 'Laser Konser', color: 'green', kind: 'laser', blur: 1.2, glow: 1 }
  ];

  // kualitas particles: resolusi & fps internal (diperbesar ke ukuran layer) -> makin kecil makin ringan
  const QUALITY = { 1: { w: 240, fps: 15 }, 2: { w: 320, fps: 20 }, 3: { w: 480, fps: 30 } };
  const fr = (v) => `mod(abs(${v}),1)`;
  const UV = ['st(0,ld(7)/ld(9))', 'st(1,ld(8)/ld(9))'];   // u,v = posisi relatif partikel, dinormalkan radius (v ke bawah)
  const rotUV = (ang) => ['st(3,ld(0))', 'st(4,ld(1))', `st(0,ld(3)*cos(${ang})+ld(4)*sin(${ang}))`, `st(1,ld(4)*cos(${ang})-ld(3)*sin(${ang}))`];
  const BF = '(0.35+0.65*abs(sin(T*6+ld(5)*50)))';   // kepakan sayap kupu-kupu
  function shapeExpr(shape, ext, p) {   // memakai ld(7)=dx ld(8)=dy ld(9)=r (bentuk baru: ld(0)=u ld(1)=v)
    switch (shape) {
      case 'spark': return 'clip(1-(min(abs(ld(7)),abs(ld(8)))*4+max(abs(ld(7)),abs(ld(8)))*0.9)/ld(9),0,1)';
      case 'streak': return `clip(1-hypot(ld(7)*4,ld(8)/${f3(ext || 3.2)})/ld(9),0,1)`;
      case 'meteor': return `clip(1-hypot(ld(0)*5,ld(1)/${f3(ext || 7)})/ld(9),0,1)`;
      case 'ring': return '(clip(1-abs(hypot(ld(7),ld(8))/ld(9)-0.85)*6,0,1)+0.1*lt(hypot(ld(7),ld(8)),ld(9)*0.85))';
      case 'bokeh': return 'lt(hypot(ld(7),ld(8)),ld(9))*(0.22+0.5*pow(hypot(ld(7),ld(8))/ld(9),4))';
      case 'petal': return 'clip(1-hypot(ld(7)*1.8,ld(8)*0.8)/ld(9),0,1)';
      case 'heart': return 'clip(0.5-(ld(2)*ld(2)*ld(2)-ld(0)*ld(0)*ld(1)*ld(1)*ld(1))*150,0,1)';
      // --- v1.15 ---
      case 'note': return 'max(max(clip(1.6*(1-hypot((ld(0)+0.3)/0.5,(ld(1)-0.62)/0.34)),0,1),clip(10*(0.08-abs(ld(0)-0.16)),0,1)*between(ld(1),-0.9,0.62)),clip(8*(0.12-abs(ld(1)+0.9-(ld(0)-0.16)*1.6)/1.9),0,1)*between(ld(0),0.16,0.62))';
      case 'confetti': return 'clip(6*(1-abs(ld(0))),0,1)*clip(8*(0.45*(0.25+0.75*abs(cos(T*5+ld(5)*60)))-abs(ld(1))),0,1)';
      case 'star5': return 'clip((0.3+0.7*pow(abs(cos(2.5*ld(2))),1.6)-ld(3))*6,0,1)';
      case 'flake': return 'clip(max(clip(1-abs(ld(6))/0.1,0,1)*lt(ld(3),1)+clip(1-ld(3)/0.18,0,1),between(ld(4),0.42,0.88)*clip(1-abs(abs(ld(6))-(ld(4)-0.42)*0.75)/0.09,0,1)),0,1)';
      case 'leaf': return 'clip(6*(0.46*pow(clip(1-ld(1)*ld(1),0,1),0.7)-abs(ld(0))),0,1)*lt(abs(ld(1)),1)*(1-0.4*clip(1-abs(ld(0))/0.04,0,1))';
      case 'crystal': return 'clip(5*(1-(abs(ld(0))/(0.25+0.6*abs(cos(T*0.9+ld(5)*40)))+abs(ld(1))*0.8)),0,1)';
      case 'lantern': return 'clip(clip(5*(1-pow(pow(abs(ld(0))/0.55,4)+pow(abs(ld(1))/0.8,4),0.25)),0,1)*(0.7+0.3*clip(ld(1)+0.4,0,1))*(1-0.55*gt(abs(ld(1)),0.68))+0.3*clip(1.15-hypot(ld(0),ld(1)*0.8),0,1),0,1)';
      case 'poly': { const n = p.n || 3, sec = f3(2 * Math.PI / n), ap = f3(Math.cos(Math.PI / n)); return `(clip(1-abs(ld(6)-${ap})/0.1,0,1)+0.12*lt(ld(6),${ap}))*lt(ld(3),1.05)`; }
      case 'crescent': return 'clip(6*(1-hypot(ld(0),ld(1))),0,1)*clip(6*(hypot(ld(0)-0.45,ld(1))-0.8),0,1)';
      case 'pixel': return 'clip(8*(1-max(abs(ld(0)),abs(ld(1)))),0,1)';
      case 'butterfly': return `clip(max(max(clip(2.5*(1-hypot((abs(ld(0))/${BF}-0.55)/0.5,(ld(1)+0.25)/0.55)),0,1),clip(2.5*(1-hypot((abs(ld(0))/${BF}-0.4)/0.35,(ld(1)-0.4)/0.4)),0,1)),clip(10*(0.07-abs(ld(0))),0,1)*between(ld(1),-0.55,0.6)),0,1)`;
      case 'balloon': return 'max(max(clip(5*(1-hypot(ld(0)/0.62,(ld(1)+0.3)/0.72)),0,1),between(ld(1),0.38,0.5)*clip(9*((ld(1)-0.36)*0.9-abs(ld(0))+0.02),0,1)),clip(10*(0.04-abs(ld(0)-0.12*sin(ld(1)*7+T*3))),0,1)*between(ld(1),0.5,1)*0.7)';
      case 'burst': return 'clip(clip(1-abs(ld(3)-ld(4)*0.95)/0.17,0,1)*pow(0.5+0.5*cos(11*ld(2)),3)*pow(1-ld(4),0.8)*1.6+clip(1-abs(ld(3)-ld(4)*0.7)/0.12,0,1)*pow(0.5+0.5*cos(11*ld(2)),2)*0.7*pow(1-ld(4),1)+0.9*clip(1-ld(3)/0.2,0,1)*clip(1-ld(4)*5,0,1),0,1)';
      default: return 'pow(clip(1-hypot(ld(7),ld(8))/ld(9),0,1),0.8)';
    }
  }
  const shapePre = (shape, ang, p) => {
    switch (shape) {
      case 'heart': return ['st(0,ld(7)/ld(9))', 'st(1,0.1-ld(8)/ld(9))', 'st(2,ld(0)*ld(0)+ld(1)*ld(1)-1)'];
      case 'meteor': return [`st(0,ld(7)*${f3(Math.cos(ang))}-ld(8)*${f3(Math.sin(ang))})`, `st(1,ld(7)*${f3(Math.sin(ang))}+ld(8)*${f3(Math.cos(ang))})`];
      case 'note': case 'pixel': case 'crystal': case 'lantern': case 'butterfly': case 'balloon': return UV;
      case 'confetti': return [...UV, ...rotUV('T*2.4*(0.5+ld(5))+ld(5)*40')];
      case 'leaf': return [...UV, ...rotUV('sin(T*1.3+ld(5)*40)*1.1+ld(5)*6.2832')];
      case 'crescent': return [...UV, ...rotUV('0.6+sin(T*0.8+ld(5)*30)*0.3')];
      case 'star5': return [...UV, 'st(2,atan2(ld(1),ld(0))+T*0.7*(0.5+ld(5))+ld(5)*30)', 'st(3,hypot(ld(0),ld(1)))'];
      case 'flake': return [...UV, 'st(2,atan2(ld(1),ld(0))+T*0.4+ld(5)*30)', 'st(3,hypot(ld(0),ld(1)))', 'st(2,ld(2)-1.0472*floor(ld(2)/1.0472+0.5))', 'st(4,ld(3)*cos(ld(2)))', 'st(6,ld(3)*sin(ld(2)))'];
      case 'poly': { const n = p.n || 3, sec = f3(2 * Math.PI / n); return ['st(2,atan2(ld(8),ld(7))+3.1416+T*0.6*(0.4+ld(5))+ld(5)*30)', 'st(3,hypot(ld(7),ld(8))/ld(9))', `st(6,ld(3)*cos(mod(ld(2),${sec})-${f3(Math.PI / n)}))`]; }
      case 'burst': return [...UV, 'st(4,mod(T*0.45+ld(5)*9,1))', 'st(1,ld(1)-0.28*ld(4)*ld(4))', 'st(2,atan2(ld(1),ld(0)))', 'st(3,hypot(ld(0),ld(1)))'];
      default: return [];
    }
  };
  // efek "medan" (tanpa sel): aurora & kabut, dihitung langsung per piksel
  function fieldExpr(p, k, spd, ox, oy, fw, fh) {
    const U = `((X+${f3(ox)})/${f3(k)})`, V = `((Y+${f3(oy)})/${f3(k)})`, TT = `(T*${f3(spd)})`;
    if (p.kind === 'fog') return `255*0.6*clip(0.2+0.34*(sin(${U}*0.012+${TT}*0.35+sin(${V}*0.015+${TT}*0.2)*2)+sin(${V}*0.02-${TT}*0.28+${U}*0.008)),0,1)`;
    if (p.kind === 'aurora') return `255*0.9*pow(clip(0.55+0.45*sin(${U}*0.02+sin(${TT}*0.5+${V}*0.015)*2.2+${TT}*0.4),0,1),2)*clip(1-abs(Y/H-0.38-0.12*sin(${U}*0.01+${TT}*0.3))*3.2,0,1)*(0.7+0.3*sin(${U}*0.4+${TT}*1.5))`;
    // ---- v1.15: efek medan 3D / atmosfer. Koordinat dalam ruang 480 lebar; FW,FH = ukuran layer ----
    const FW = (fw || 480 * k) / k, FH = (fh || 270 * k) / k, CU = `(${U}-${f3(FW / 2)})`, CV = `(${V}-${f3(FH / 2)})`;
    if (p.kind === 'warp') {   // terbang menembus bintang (hyperspace): tiap sektor sudut punya satu bintang bergaris yang melesat keluar dari pusat
      const Rmax = f3(Math.hypot(FW, FH) / 2 * 1.05);
      const layer = (N, seed, wid) => { const sec = f3(2 * Math.PI / N); return [
        `st(4,floor((ld(3)+3.1416)/${sec}))`,
        `st(5,${fr(`sin(ld(4)*12.9898+${seed})*43758.5453`)})`,
        `st(6,mod(${TT}*(0.35+0.5*${fr(`sin(ld(4)*78.233+${seed})*12345.678`)})+ld(5),1))`,
        `st(7,ld(6)*ld(6)*${Rmax})`,
        `st(8,(ld(4)+0.15+0.7*${fr(`sin(ld(4)*39.3+${seed})*9876.5`)})*${sec}-3.1416)`,
        `st(9,max(ld(9),clip(1-ld(2)*abs(sin(ld(3)-ld(8)))/(${wid}*(0.6+0.8*ld(6))),0,1)*gt(cos(ld(3)-ld(8)),0)*clip(1-(ld(7)-ld(2))/(0.1+0.3*ld(7)),0,1)*lt(ld(2),ld(7))*clip(ld(6)*3,0,1)))`
      ].join(';'); };
      return [`st(0,${CU})`, `st(1,${CV})`, 'st(2,hypot(ld(0),ld(1)))', 'st(3,atan2(ld(1),ld(0)))', 'st(9,0)', layer(36, 1.7, 0.8), layer(60, 4.2, 0.65), layer(90, 8.1, 0.5), '255*ld(9)'].join(';');
    }
    if (p.kind === 'grid') {   // lantai grid synthwave berperspektif yang bergerak ke arah penonton
      const hy = f3(FH * 0.38);
      return [`st(0,${V}-${hy})`, 'st(1,150/max(ld(0),0.5))',
        `st(2,mod(ld(1)+${TT}*1.3,1))`, 'st(2,min(ld(2),1-ld(2)))',
        `st(3,mod(abs(${CU}*ld(1)/90),1))`, 'st(3,min(ld(3),1-ld(3)))',
        'st(4,clip(1-ld(2)/max(0.035,150/(max(ld(0),1)*max(ld(0),1))),0,1))',
        'st(5,clip(1-ld(3)/max(0.05,ld(1)/90),0,1))',
        '255*clip(gt(ld(0),1)*max(ld(4),ld(5))*clip(ld(0)/22,0,1)+0.55*clip(1-abs(ld(0))/5,0,1),0,1)'].join(';');
    }
    if (p.kind === 'lava') {   // lava lamp: gumpalan metaball naik-turun
      const balls = [[0.22, 0.31, 0.0, 0.35, 1.0, 42], [0.31, 0.26, 2.1, 0.28, 3.0, 36], [0.17, 0.4, 4.0, 0.41, 5.2, 30], [0.27, 0.22, 1.2, 0.3, 0.4, 46], [0.35, 0.3, 5.5, 0.37, 2.4, 26]];
      const sc = FH / 270;
      const terms = balls.map(([sx, ax, ph1, sy, ph2, rad]) => `${f3(rad * rad * sc * sc)}/(pow(${U}-${f3(FW)}*(0.5+${ax}*sin(${TT}*${sx}+${ph1})),2)+pow(${V}-${f3(FH)}*(0.5+0.42*sin(${TT}*${sy}+${ph2})),2)+4)`);
      return `st(0,${terms.join('+')});255*clip((ld(0)-0.85)*2,0,1)*(0.5+0.5*clip((ld(0)-1)*0.6,0,1))`;
    }
    if (p.kind === 'rays') {   // sinar matahari menembus dari pojok kiri atas
      return [`st(0,${U}-${f3(FW * 0.15)})`, `st(1,${V}+${f3(FH * 0.25)})`, 'st(2,atan2(ld(1),ld(0)))', 'st(3,hypot(ld(0),ld(1)))',
        `255*clip(pow((0.5+0.5*sin(ld(2)*19+${TT}*0.35+2*sin(ld(2)*5-${TT}*0.2)))*(0.55+0.45*sin(ld(2)*7-${TT}*0.25+1.3)),2)*clip(1.15-ld(3)/${f3(FW * 1.25)},0,1)*1.1,0,1)`].join(';');
    }
    if (p.kind === 'galaxy') {   // galaksi spiral miring dengan inti terang dan taburan bintang
      return [`st(0,${CU})`, `st(1,${CV}*1.7)`, 'st(2,hypot(ld(0),ld(1)))', 'st(3,atan2(ld(1),ld(0)))',
        `st(4,pow(0.5+0.5*cos(2*(ld(3)-3*log(ld(2)+10)+${TT}*0.3)),2.5))`,
        `st(5,${fr(`sin(floor(${U})*12.9898+floor(${V})*78.233)*43758.5453`)})`,
        `255*clip(ld(4)*exp(-ld(2)/${f3(FW * 0.2)})*(0.5+0.9*ld(5))*0.95+1.15*exp(-ld(2)/${f3(FW * 0.035)})+gt(ld(5),0.993)*(0.2+ld(4))*(0.6+0.4*sin(T*3+ld(5)*600)),0,1)`].join(';');
    }
    if (p.kind === 'laser') {   // sinar laser kipas dari bawah tengah, menyapu dan berkedip
      const beams = Array.from({ length: 6 }, (_, i) => `st(9,max(ld(9),clip(1-ld(3)*abs(sin(ld(2)-(-1.5708+1*sin(${TT}*${f3(0.5 + 0.17 * i)}+${f3(i * 1.9)}))))/(0.9+ld(3)*0.004),0,1)*gt(cos(ld(2)-(-1.5708+1*sin(${TT}*${f3(0.5 + 0.17 * i)}+${f3(i * 1.9)}))),0)*(0.65+0.35*sin(${TT}*8+${i * 2}))))`);
      return [`st(0,${CU})`, `st(1,${V}-${f3(FH * 1.05)})`, 'st(2,atan2(ld(1),ld(0)))', 'st(3,hypot(ld(0),ld(1)))', 'st(9,0)', ...beams, '255*ld(9)'].join(';');
    }
    return '0';
  }
  function particleExpr(p, k, den, spd, ox = 0, oy = 0, fw, fh) {
    if (p.kind) return fieldExpr(p, k, spd, ox, oy, fw, fh);
    const XX = `(X+${f3(ox)}-${f3((p.dx || 0) * k * spd)}*T)`, YY = `(Y+${f3(oy)})`;
    const mg = Math.min(0.45, 1.3 * p.r * 1.4 * (p.ext || 1) / p.S), pos = (h) => `${f3(mg)}+${f3(1 - 2 * mg)}*${h}`;
    const S = f3(p.S * k), v = f3(p.v * k * spd), r = f3(p.r * k), sw = f3(p.sw * k), d = Math.min(0.9, p.d * den), sg = p.dir >= 0 ? 1 : -1;
    return [
      `st(1,floor(${XX}/${S}))`,
      `st(3,${p.uni ? '1' : `0.6+0.8*${fr('sin(ld(1)*3.17)*91.7')}`})`,
      `st(4,${YY}+${sg}*T*${v}*ld(3))`,
      `st(2,floor(ld(4)/${S}))`,
      `st(5,${fr('sin(ld(1)*12.9898+ld(2)*78.233)*43758.5453')})`,
      `st(6,ld(4)-ld(2)*${S})`,
      `st(7,${XX}-ld(1)*${S}-${S}*(${pos(fr('ld(5)*91.7'))})-${sw}*sin(T*1.3+ld(5)*40))`,
      `st(8,ld(6)-${S}*(${pos(fr('ld(5)*53.3'))}))`,
      `st(9,${r}*(0.6+0.8*${fr('ld(5)*17.7')}))`,
      ...shapePre(p.shape, p.ang || 0, p),
      `255*gt(ld(5),${f3(1 - d)})*${shapeExpr(p.shape, p.ext, p)}*(${f3(1 - p.tw)}+${f3(p.tw)}*(0.5+0.5*sin(T*${p.tws || 3}+ld(5)*100)))`
    ].join(';');
  }

  // ---------- TEKS ----------
  const FONTS = [
    { id: 'impact', name: 'Impact', file: 'impact.ttf' },
    { id: 'arialbd', name: 'Arial Bold', file: 'arialbd.ttf' },
    { id: 'segoe', name: 'Segoe UI Bold', file: 'segoeuib.ttf' },
    { id: 'georgia', name: 'Georgia Bold', file: 'georgiab.ttf' },
    { id: 'trebuc', name: 'Trebuchet Bold', file: 'trebucbd.ttf' },
    { id: 'comic', name: 'Comic Bold', file: 'comicbd.ttf' },
    { id: 'times', name: 'Times Bold', file: 'timesbd.ttf' },
    { id: 'consola', name: 'Consolas Bold', file: 'consolab.ttf' }
  ];
  const TEXT_STYLES = [{ id: 'plain', name: 'Polos' }, { id: 'neon', name: 'Neon glow' }, { id: 'outline', name: 'Outline' }, { id: 'box', name: 'Kotak' }, { id: '3d', name: '3D' }];
  const TEXT_ANIMS = [{ id: 'static', name: 'Diam' }, { id: 'fade', name: 'Fade' }, { id: 'pulse', name: 'Berdenyut' }, { id: 'bounce', name: 'Memantul' }, { id: 'marquee', name: 'Crawling (Running Text)' }];

  // ---------- geometri ----------
  const spectrumDef = (id) => SPECTRUMS.find(s => s.id === id) || SPECTRUMS[0];
  const particleDef = (id) => PARTICLES.find(s => s.id === id) || PARTICLES[0];
  const layerAr = (l) => l.type === 'spectrum' ? spectrumDef(l.fx).ar : FRAME_AR;
  // tinggi layer dalam satuan tinggi frame (0..1)
  const layerH = (l) => l.w * FRAME_AR / layerAr(l);
  function textBox(l) {   // perkiraan kotak teks, satuan frame
    const n = Math.max(1, String(l.text || '').length + (l.useTitle ? 18 : 0));
    const wN = Math.min(1.4, n * l.size * 0.56 / FRAME_AR);
    return { w: wN, h: l.size * 1.25 };
  }
  function bbox(l) {
    if (l.type === 'text' && l.anim === 'marquee') { const hh = l.size * 1.25; return { x0: 0, x1: 1, y0: l.y - hh / 2, y1: l.y + hh / 2 }; }
    if (l.type === 'text') { const b = textBox(l); return { x0: l.x - b.w / 2, x1: l.x + b.w / 2, y0: l.y - b.h / 2, y1: l.y + b.h / 2 }; }
    const h = layerH(l);
    return { x0: l.x - l.w / 2, x1: l.x + l.w / 2, y0: l.y - h / 2, y1: l.y + h / 2 };
  }
  const REGIONS = [{ x: 0, y: 0, w: .5, h: .5 }, { x: 0, y: .5, w: .5, h: .5 }, { x: .5, y: 0, w: .5, h: .5 }, { x: .5, y: .5, w: .5, h: .5 }];
  const FULL = { x: 0, y: 0, w: 1, h: 1 };
  const hits = (l, r) => { const b = bbox(l); return b.x1 > r.x && b.x0 < r.x + r.w && b.y1 > r.y && b.y0 < r.y + r.h; };
  const activeLayers = (layers, r) => (layers || []).filter(l => l && l.on !== false && hits(l, r));
  // layer yang butuh salinan audio: spectrum selalu; particles/teks hanya bila "ikut lagu" aktif
  const tapNeeded = (l) => l.type === 'spectrum' || ((l.type === 'particles' || l.type === 'text') && !!l.react);
  const tapCount = (layers) => (layers || []).filter(tapNeeded).length;
  const needsAudio = (layers) => tapCount(layers) > 0;

  const escPath = (p) => String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
  const hex6 = (h) => '0x' + String(h || '#FFFFFF').replace('#', '').slice(0, 6).toUpperCase();

  // geometri satu layer pada kanvas W×H (dipakai graf utama dan pembuat loop particles agar hasilnya identik)
  function layerGeom(l, region, W, H) {
    const ar = layerAr(l), kx = W / region.w;
    const wPx = even(Math.min(Math.max(l.w * kx, 64), W * 2)), hPx = even(wPx / ar);
    const cx = (l.x - region.x) / region.w * W, cy = (l.y - region.y) / region.h * H;
    const x = Math.round(cx - wPx / 2), y = Math.round(cy - hPx / 2);
    const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(W, x + wPx), y1 = Math.min(H, y + hPx);
    return { wPx, hPx, x, y, x0, y0, x1, y1, vw: x1 - x0, vh: y1 - y0 };
  }
  // rantai filter mentah particles (sumber -> geq -> blur -> warna -> glow), resolusi rendah. p = awalan label.
  function particleChain(l, region, W, H, fps, fast, p) {
    const g = layerGeom(l, region, W, H), { wPx, hPx, x, y, x0, y0, vw, vh } = g;
    const def = particleDef(l.fx), Q = fast ? QUALITY[1] : (QUALITY[l.q] || QUALITY[2]), pf = Math.min(Q.fps, fps);
    const m = W / Q.w, k = Q.w / 480;
    const LW = Math.max(8, even(vw / m)), LH = Math.max(8, even(vh / m));
    const expr = particleExpr(def, k, l.den || 1, l.spd == null ? 1 : l.spd, (x0 - x) / m, (y0 - y) / m, wPx / m, hPx / m);
    let chain = `color=c=black:s=${LW}x${LH}:r=${pf},format=gray,geq=lum='${expr}',format=gbrp,gblur=sigma=${def.blur || 0.7}` + tint(l.color, def.color, false);
    if (def.glow || ['spark', 'bokeh', 'meteor', 'streak'].includes(def.shape)) chain += glow(p, f3(Math.max(0.4, 4 / m)));
    return { chain, LW, LH, pf, vw, vh };
  }
  // Pekerjaan pra-render loop particles (TURBO): rantai yang sama, durasi loop+tumpang-tindih, ujungnya di-crossfade supaya loop menyambung.
  const LOOP_SEC = 16, LOOP_X = 2;
  function particleLoopJob(l, { region = FULL, W, H, fps, fast = false, turbo = 0 }) {
    if (turbo > 0) { W = even(W / 2); H = even(H / 2); fps = Math.min(turbo, fps); }
    const pc = particleChain(l, region, W, H, fps, fast, 'LP'), L = LOOP_SEC, X = LOOP_X;
    const graph = `${pc.chain.replace(/^color=c=black:s=(\d+x\d+):r=(\d+)/, `color=c=black:s=$1:r=$2:d=${L + X}`)},split=2[sa][sb];[sa]trim=start=${L}:end=${L + X},setpts=PTS-STARTPTS[a];[sb]trim=start=0:end=${L},setpts=PTS-STARTPTS[b];[a][b]xfade=transition=fade:duration=${X}:offset=0,format=gbrp[o]`;
    return { graph, seconds: L, key: JSON.stringify([l.fx, l.color, l.w, l.q, l.den, l.spd, l.x, l.y, region, W, H, fps, fast]) };
  }

  /**
   * Susun filtergraph efek di atas video dasar.
   * @param {object} a
   *  layers  : layer yang sudah difilter (activeLayers)
   *  region  : bagian frame penuh yang sedang dirender
   *  W,H,fps : ukuran output
   *  vin     : label video dasar (yuv420p)
   *  ains    : label audio untuk tiap layer spectrum (urut)
   *  segs    : [{start,end,title}] lagu per posisi waktu (untuk {judul})
   *  total   : durasi
   *  fontFile(font): path font (sudah escape-ready) ; textFile(str): path file teks
   * @returns {{filters:string[], vout:string, audioTaps:number}}
   */
  function buildFxGraph({ layers, region, W, H, fps, vin, ains = [], segs = [], total = 0, fontFile, textFile, fast = false, turbo = 0, loops = null }) {
    // TURBO: spectrum + particles dihitung & di-blend di 1/2 resolusi + fps rendah (turbo = fps efek), digabung jadi 1 bidang efek,
    // lalu diperbesar SEKALI dan di-screen ke video penuh. Video dasar tetap tajam 30 fps; hanya efeknya yang lebih lembut/15 fps.
    const T = turbo > 0, W0 = W, H0 = H, fps0 = fps;
    if (T) { W = even(W0 / 2); H = even(H0 / 2); fps = Math.min(turbo, fps0); }
    const f = [T ? `color=c=black:s=${W}x${H}:r=${fps},format=gbrp[b0]` : `[${vin}]format=gbrp[b0]`];
    let cur = 'b0', n = 0, ai = 0;
    const texts = [];
    layers.forEach((l, i) => {
      const p = `L${i}`;
      let tap = null;
      if (tapNeeded(l)) {
        tap = ains[ai++];
        if (tap && l.sens && Math.abs(l.sens - 1) > 0.01) { f.push(`[${tap}]volume=${f3(l.sens)}[${p}v]`); tap = `${p}v`; }
      }
      if (l.type === 'text') { texts.push({ l, tap, p }); return; }
      const gm = layerGeom(l, region, W, H), { wPx, hPx, x, y, x0, y0, x1, y1 } = gm;
      if (x1 - x0 < 2 || y1 - y0 < 2) { if (tap) f.push(`[${tap}]anullsink`); return; }
      const out = `${p}o`, vw = x1 - x0, vh = y1 - y0;
      let chain, visibleOnly = false;
      if (l.type === 'spectrum') {
        const def = spectrumDef(l.fx), o = { in: tap, p, w: wPx, h: hPx, fps };
        chain = def.src(o) + tint(l.color, def.color, def.natural);
        const gl = l.glow === false ? 0 : (def.glow || 0);
        if (gl) chain += glow(p, gl);
      } else {
        // v1.17.5: SEMUA langkah dikerjakan di resolusi rendah, diperbesar di akhir. v1.18 (turbo): sumbernya bisa loop pra-render.
        const pc = particleChain(l, region, W, H, fps, fast, p), LW = pc.LW, LH = pc.LH, pf = pc.pf;
        chain = loops && loops[i] ? `[${loops[i]}]null` : pc.chain;
        visibleOnly = true;
        if (l.react && tap) {   // berdenyut mengikuti energi lagu (juga di resolusi rendah)
          f.push(`${chain}[${p}x]`); f.push(`${ENERGY(tap, LW, LH, pf, 'full', true)}[${p}e]`);
          chain = `[${p}x][${p}e]blend=all_mode=multiply`;
        } else if (tap) f.push(`[${tap}]anullsink`);
        chain += `,scale=${vw}:${vh}:flags=bilinear,fps=${fps}`;
      }
      const needCrop = !visibleOnly && (x0 !== x || y0 !== y || vw !== wPx || vh !== hPx), needPad = !(x0 === 0 && y0 === 0 && vw === W && vh === H);
      chain += `${needCrop ? `,crop=${vw}:${vh}:${x0 - x}:${y0 - y}` : ''}${needPad ? `,pad=${W}:${H}:${x0}:${y0}:black` : ''}`;
      f.push(`${chain}[${out}]`);
      f.push(`[${cur}][${out}]blend=all_mode=screen:all_opacity=${f3(l.op == null ? 1 : l.op)}[b${++n}]`);
      cur = `b${n}`;
    });

    if (T) {   // bidang efek low-res -> 1x scale + 1x blend di resolusi penuh
      W = W0; H = H0; fps = fps0;
      // blend langsung di YUV (tanpa konversi RGB 720p/1080p penuh): luma = screen, chroma = grainmerge (A+B-128); bidang efek full-range (hitam = 0/128/128)
      f.push(`[${cur}]scale=${W}:${H}:flags=bilinear:out_range=full,format=yuv420p,fps=${fps}[fxp]`, `[${vin}]format=yuv420p[bfull]`, `[bfull][fxp]blend=c0_mode=screen:c1_mode=grainmerge:c2_mode=grainmerge[bm]`);
      cur = 'bm';
    }
    // ---- teks ----
    const drawList = (l) => {
      const fsz = Math.max(12, Math.round(l.size * H / region.h));
      const cxe = f3((l.x - region.x) / region.w * W), cye = f3((l.y - region.y) / region.h * H);
      const col = hex6(pal(l.color === 'auto' ? 'white' : l.color).hex);
      const parts = l.useTitle && segs.length ? segs.map(sg => ({ text: sg.title, a: sg.start, b: sg.end })) : [{ text: l.text || '', a: 0, b: total || 1e6, whole: true }];
      const out = [];
      parts.forEach((pt) => {
        if (!String(pt.text).trim()) return;
        const txt = String(pt.text).replace(/\r/g, '').slice(0, 140);
        const alpha = l.anim === 'fade' ? `min(1,(t-${f3(pt.a)})/0.8)*min(1,(${f3(pt.b)}-t)/0.8)` : l.anim === 'pulse' ? '0.72+0.28*sin(t*3.2)' : '1';
        const yy = l.anim === 'bounce' ? `${cye}-text_h/2+${f3(fsz * 0.12)}*sin(t*4)` : `${cye}-text_h/2`;
        let s = `drawtext=fontfile='${escPath(fontFile(l.font))}':textfile='${escPath(textFile(txt))}':expansion=none:fontsize=${fsz}:fontcolor=${col}:x=${cxe}-text_w/2:y=${yy}`;
        if (alpha !== '1') s += `:alpha='${alpha}'`;
        if (l.style === 'neon') s += `:borderw=${Math.max(2, Math.round(fsz / 14))}:bordercolor=${col}@0.5:shadowcolor=${col}@0.6:shadowx=0:shadowy=0`;
        else if (l.style === 'outline') s += `:borderw=${Math.max(2, Math.round(fsz / 16))}:bordercolor=0x000000`;
        else if (l.style === 'box') s += `:box=1:boxcolor=0x000000@0.55:boxborderw=${Math.round(fsz / 3)}`;
        else if (l.style === '3d') s += `:borderw=2:bordercolor=0x000000@0.85:shadowcolor=0x000000@0.85:shadowx=${Math.max(3, Math.round(fsz / 12))}:shadowy=${Math.max(3, Math.round(fsz / 12))}`;
        else s += `:shadowcolor=0x000000@0.6:shadowx=2:shadowy=2`;
        if (!pt.whole) s += `:enable='between(t,${f3(pt.a)},${f3(pt.b)})'`;
        out.push(s);
      });
      return out;
    };
    const plain = [];
    texts.forEach(({ l, tap, p }) => {
      const dts = drawList(l);
      if (!dts.length) { if (tap) f.push(`[${tap}]anullsink`); return; }
      if (l.react && tap) {   // teks ikut lagu: digambar di layer hitam lalu dikalikan energi
        f.push(`color=c=black:s=${W}x${H}:r=${fps},format=gbrp,${dts.join(',')}[${p}x]`);
        f.push(`${ENERGY(tap, W, H, fps, 'full', true)}[${p}e]`);
        f.push(`[${p}x][${p}e]blend=all_mode=multiply[${p}y]`);
        f.push(`[${cur}][${p}y]blend=all_mode=screen:all_opacity=${f3(l.op == null ? 1 : l.op)}[b${++n}]`);
        cur = `b${n}`;
      } else { if (tap) f.push(`[${tap}]anullsink`); plain.push(...dts); }
    });
    if (plain.length) { f.push(`[${cur}]${plain.join(',')}[bt]`); cur = 'bt'; }
    f.push(`[${cur}]format=yuv420p[vfx]`);
    return { filters: f, vout: 'vfx', audioTaps: ains.length };
  }

  // ---------- validasi layer dari renderer ----------
  const clamp = (v, a, b, d) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
  const oneOf = (v, list, d) => list.includes(v) ? v : d;
  // Daftar efek = daftar poncomod (render/presets.js). Daftar lama (ffmpeg) diganti isinya supaya UI, validasi, dan render memakai preset yang sama.
  (function usePoncoPresets() {
    let PP = null;
    try { PP = (typeof module === 'object' && module.exports) ? require('./render/presets.js') : (typeof PONCO_PRESETS !== 'undefined' ? PONCO_PRESETS : null); } catch { PP = null; }
    if (!PP) return;
    SPECTRUMS.length = 0; PP.spectrums.forEach((p) => SPECTRUMS.push({ id: p.id, name: p.name, cat: p.cat, ar: 16 / 9, color: 'auto', natural: true }));
    PARTICLES.length = 0; PP.particles.forEach((p) => PARTICLES.push({ id: p.id, name: p.name, cat: p.cat, color: 'auto', natural: true }));
  })();

  function sanitizeLayers(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 12).map((l) => {
      if (!l || typeof l !== 'object') return null;
      const type = oneOf(l.type, ['spectrum', 'particles', 'text'], null); if (!type) return null;
      const m = l.sc > 0 && l.sc < 1 ? Number(l.sc) : 1;   // layer hasil mergeCells (mode 1 penuh): ukuran sudah diperkecil, batas minimum ikut diperkecil
      const o = { type, on: l.on !== false, x: clamp(l.x, -0.2, 1.2, 0.5), y: clamp(l.y, -0.2, 1.2, 0.5), color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color.toLowerCase() : oneOf(l.color, PALETTES.map(p => p.id), 'auto'), op: clamp(l.op, 0.05, 1, 1) };
      if (type === 'spectrum') { o.fx = oneOf(l.fx, SPECTRUMS.map(s => s.id), SPECTRUMS[0].id); o.w = clamp(l.w, 0.08 * m, 2, 0.5); o.glow = l.glow !== false; }
      else if (type === 'particles') { o.fx = oneOf(l.fx, PARTICLES.map(s => s.id), PARTICLES[0].id); o.w = clamp(l.w, 0.2 * m, 2, 1); o.q = oneOf(Number(l.q), [1, 2, 3], 2); o.den = clamp(l.den, 0.3, 3, 1); o.spd = clamp(l.spd, 0, 3, 1); }
      else { o.text = String(l.text || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 100000); o.font = oneOf(l.font, FONTS.map(f => f.id), 'arialbd'); o.size = clamp(l.size, 0.02 * m, 0.4, 0.08); o.style = oneOf(l.style, TEXT_STYLES.map(s => s.id), 'neon'); o.anim = oneOf(l.anim, TEXT_ANIMS.map(s => s.id), 'static'); o.useTitle = !!l.useTitle; o.w = 0.3; o.crawlSpeed = clamp(l.crawlSpeed, 20 * m, 1000, 160); o.crawlSpacing = clamp(l.crawlSpacing, 0, 800, 120); }
      if (type === 'particles') o.react = l.react !== false;   // particles ikut lagu secara default (v1.17.3)
      else if (type !== 'spectrum') o.react = !!l.react;
      o.sens = clamp(l.sens, 0.3, 3, 1);
      if (m < 1) o.sc = m;
      return o;
    }).filter(Boolean);
  }

  /**
   * Mode "1 penuh" (v10.34): 1 video penuh = susunan 2×2 dari 4 tab. Efek tiap tab (1 kiri atas · 2 kiri bawah · 3 kanan atas · 4 kanan bawah)
   * koordinatnya relatif terhadap tab (seperti di stage), jadi tiap layer dikecilkan 50% dan digeser ke kuadran tab itu.
   * sc = 0.5 menandai layer yang sudah diperkecil (ukuran partikel/garis ikut dikecilkan oleh pembuat konfigurasi).
   */
  function mergeCells(sets) {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const r = REGIONS[i];
      for (const l of sanitizeLayers(sets && sets[i]).filter(x => x.on !== false)) {
        const q = { ...l, x: r.x + l.x * r.w, y: r.y + l.y * r.h, sc: 0.5 };
        if (q.w != null) q.w = l.w * 0.5;
        if (q.type === 'text') { q.size = l.size * 0.5; q.crawlSpeed = l.crawlSpeed * 0.5; q.crawlSpacing = l.crawlSpacing * 0.5; q.w = l.w * 0.5; }
        out.push(q);
      }
    }
    return out;
  }

  return { mergeCells, tapNeeded, tapCount, sanitizeLayers, QUALITY, FRAME_AR, PALETTES, SPECTRUMS, PARTICLES, FONTS, TEXT_STYLES, TEXT_ANIMS, REGIONS, FULL, even, layerAr, layerH, bbox, textBox, activeLayers, needsAudio, buildFxGraph, spectrumDef, particleDef, particleLoopJob };
});
