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
  const bandWave = (o, id, filt, vol, rgb) => `[${o.p}s${id}]${filt}volume=${vol},showwaves=s=${o.w}x${o.h}:rate=${o.fps}:mode=p2p:colors=white:n=${Math.max(1, Math.round(44100 / o.fps / (o.w / 4)))},format=gray,format=gbrp,dilation,colorchannelmixer=rr=${rgb[0]}:gg=${rgb[1]}:bb=${rgb[2]}[${o.p}w${id}]`;

  const SPECTRUMS = [
    { id: 'neon-bars', name: 'Neon Bars', cat: 'Bars', ar: 16 / 9, color: 'gold', glow: 5, src: (o) => BARS(o, 64) },
    { id: 'mirror-bars', name: 'Mirror Bars', cat: 'Bars', ar: 16 / 9, color: 'cyan', glow: 5, src: (o) => mirror(o, BARS({ ...o, h: even(o.h / 2) }, 48)) },
    { id: 'neon-line', name: 'Neon Line', cat: 'Bars', ar: 16 / 9, color: 'pink', glow: 4, src: (o) => FQ(o, 'line') + thick(1) },
    { id: 'dot-matrix', name: 'Dot Matrix', cat: 'Bars', ar: 16 / 9, color: 'green', glow: 4, src: (o) => FQ(o, 'dot') + thick(2) },
    { id: 'led-eq', name: 'LED Equalizer', cat: 'Bars', ar: 16 / 9, color: 'green', glow: 4, src: (o) => `${BARS(o, 28, 4)},drawgrid=w=iw+8:h=${Math.max(6, Math.round(o.h / 14))}:t=3:c=black` },
    { id: 'ring-line', name: 'Ring Line', cat: '3D & Ring', ar: 1, color: 'pink', glow: 6, src: (o) => ring(o, 'line') + thick(1) },
    { id: 'wave-ring', name: 'Wave Ring', cat: '3D & Ring', ar: 1, color: 'cyan', glow: 6,
      src: (o) => `[${o.in}]volume=0.3,showwaves=s=${even(o.w * 2)}x${o.h}:rate=${o.fps}:mode=p2p:colors=white:n=${Math.max(1, Math.round(44100 / o.fps / (o.w / 2)))},format=gbrp${thick(1)},v360=input=equirect:output=sg:pitch=-90:d_fov=${RING_FOV}:w=${o.w}:h=${o.h}` },
    { id: 'bass-ring', name: 'Bass Pulse Ring', cat: 'Pulse', ar: 1, color: 'orange', glow: 7, bass: true,
      src: (o) => pulseCircle(o, 'bass', `255*clip(1-abs(hypot(X-W/2,Y-H/2)-(0.14+0.3*${PULSE})*H)/2.2,0,1)`) },
    { id: 'bass-orb', name: 'Bass Orb', cat: 'Pulse', ar: 1, color: 'violet', glow: 8, bass: true,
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
      src: (o) => `${BARS(o, 48, 3)}${gradeRGB('r(X,Y)*(0.55+0.45*sin(X/W*6.2832))', 'r(X,Y)*(0.55+0.45*sin(X/W*6.2832+2.094))', 'r(X,Y)*(0.55+0.45*sin(X/W*6.2832+4.189))')}` },
    { id: 'fire-bars', name: 'Fire Bars', cat: 'Warna', mk: 'bars', mc: 'fire', ar: 16 / 9, color: 'auto', glow: 6, natural: true,
      src: (o) => `${BARS(o, 56, 3)}${gradeRGB('r(X,Y)', 'r(X,Y)*clip((1-Y/H)*2.4,0,1)', 'r(X,Y)*0.18*pow(clip((1-Y/H)*1.6,0,1),3)')}` },
    { id: 'stack-led', name: 'Stack LED Warna', cat: 'Warna', mk: 'led', mc: 'led', ar: 16 / 9, color: 'auto', glow: 4, natural: true,
      src: (o) => `${BARS(o, 24, 5)},drawgrid=w=iw+8:h=${Math.max(6, Math.round(o.h / 16))}:t=3:c=black${gradeRGB('r(X,Y)*clip((1-Y/H)*2.2,0,1)', 'r(X,Y)*clip(2.2-(1-Y/H)*2.2,0,1)', '0')}` },
    { id: 'wings', name: 'Mirror Wings', cat: 'Bars', mk: 'wings', ar: 16 / 9, color: 'cyan', glow: 5,
      src: (o) => hmirror(o, BARS({ ...o, w: even(o.w / 2) }, 30, 3)) },
    { id: 'reflect-bars', name: 'Reflection Bars', cat: 'Bars', mk: 'reflect', ar: 16 / 9, color: 'pink', glow: 5,
      src: (o) => { const ht = even(o.h * 0.64), hb = even(o.h - ht); return `${BARS({ ...o, h: ht }, 44, 3)},split=2[${o.p}f1][${o.p}f2];[${o.p}f2]vflip,crop=iw:${hb}:0:0${gradeRGB('r(X,Y)*0.5*(1-Y/H)', 'g(X,Y)*0.5*(1-Y/H)', 'b(X,Y)*0.5*(1-Y/H)')}[${o.p}f3];[${o.p}f1][${o.p}f3]vstack`; } },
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
    { id: 'dot-ring', name: 'Dot Ring', cat: '3D & Ring', mk: 'ring', ar: 1, color: 'gold', glow: 6,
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
  ];

  // kualitas particles: resolusi & fps internal (diperbesar ke ukuran layer) -> makin kecil makin ringan
  const QUALITY = { 1: { w: 240, fps: 15 }, 2: { w: 320, fps: 20 }, 3: { w: 480, fps: 30 } };
  const fr = (v) => `mod(abs(${v}),1)`;
  function shapeExpr(shape, ext) {   // memakai ld(7)=dx ld(8)=dy ld(9)=r
    switch (shape) {
      case 'spark': return 'clip(1-(min(abs(ld(7)),abs(ld(8)))*4+max(abs(ld(7)),abs(ld(8)))*0.9)/ld(9),0,1)';
      case 'streak': return `clip(1-hypot(ld(7)*4,ld(8)/${f3(ext || 3.2)})/ld(9),0,1)`;
      case 'meteor': return `clip(1-hypot(ld(0)*5,ld(1)/${f3(ext || 7)})/ld(9),0,1)`;
      case 'ring': return '(clip(1-abs(hypot(ld(7),ld(8))/ld(9)-0.85)*6,0,1)+0.1*lt(hypot(ld(7),ld(8)),ld(9)*0.85))';
      case 'bokeh': return 'lt(hypot(ld(7),ld(8)),ld(9))*(0.22+0.5*pow(hypot(ld(7),ld(8))/ld(9),4))';
      case 'petal': return 'clip(1-hypot(ld(7)*1.8,ld(8)*0.8)/ld(9),0,1)';
      case 'heart': return 'clip(0.5-(ld(2)*ld(2)*ld(2)-ld(0)*ld(0)*ld(1)*ld(1)*ld(1))*150,0,1)';
      default: return 'pow(clip(1-hypot(ld(7),ld(8))/ld(9),0,1),0.8)';
    }
  }
  const shapePre = (shape, ang) => shape === 'heart' ? ['st(0,ld(7)/ld(9))', 'st(1,0.1-ld(8)/ld(9))', 'st(2,ld(0)*ld(0)+ld(1)*ld(1)-1)'] : shape === 'meteor' ? [`st(0,ld(7)*${f3(Math.cos(ang))}-ld(8)*${f3(Math.sin(ang))})`, `st(1,ld(7)*${f3(Math.sin(ang))}+ld(8)*${f3(Math.cos(ang))})`] : [];
  // efek "medan" (tanpa sel): aurora & kabut, dihitung langsung per piksel
  function fieldExpr(p, k, spd, ox, oy) {
    const U = `((X+${f3(ox)})/${f3(k)})`, V = `((Y+${f3(oy)})/${f3(k)})`, TT = `(T*${f3(spd)})`;
    if (p.kind === 'fog') return `255*0.6*clip(0.2+0.34*(sin(${U}*0.012+${TT}*0.35+sin(${V}*0.015+${TT}*0.2)*2)+sin(${V}*0.02-${TT}*0.28+${U}*0.008)),0,1)`;
    return `255*0.9*pow(clip(0.55+0.45*sin(${U}*0.02+sin(${TT}*0.5+${V}*0.015)*2.2+${TT}*0.4),0,1),2)*clip(1-abs(Y/H-0.38-0.12*sin(${U}*0.01+${TT}*0.3))*3.2,0,1)*(0.7+0.3*sin(${U}*0.4+${TT}*1.5))`;
  }
  function particleExpr(p, k, den, spd, ox = 0, oy = 0) {
    if (p.kind) return fieldExpr(p, k, spd, ox, oy);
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
      ...shapePre(p.shape, p.ang || 0),
      `255*gt(ld(5),${f3(1 - d)})*${shapeExpr(p.shape, p.ext)}*(${f3(1 - p.tw)}+${f3(p.tw)}*(0.5+0.5*sin(T*${p.tws || 3}+ld(5)*100)))`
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
  const TEXT_ANIMS = [{ id: 'static', name: 'Diam' }, { id: 'fade', name: 'Fade' }, { id: 'pulse', name: 'Berdenyut' }, { id: 'bounce', name: 'Memantul' }];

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
    if (l.type === 'text') { const b = textBox(l); return { x0: l.x - b.w / 2, x1: l.x + b.w / 2, y0: l.y - b.h / 2, y1: l.y + b.h / 2 }; }
    const h = layerH(l);
    return { x0: l.x - l.w / 2, x1: l.x + l.w / 2, y0: l.y - h / 2, y1: l.y + h / 2 };
  }
  const REGIONS = [{ x: 0, y: 0, w: .5, h: .5 }, { x: .5, y: 0, w: .5, h: .5 }, { x: 0, y: .5, w: .5, h: .5 }, { x: .5, y: .5, w: .5, h: .5 }];
  const FULL = { x: 0, y: 0, w: 1, h: 1 };
  const hits = (l, r) => { const b = bbox(l); return b.x1 > r.x && b.x0 < r.x + r.w && b.y1 > r.y && b.y0 < r.y + r.h; };
  const activeLayers = (layers, r) => (layers || []).filter(l => l && l.on !== false && hits(l, r));
  // layer yang butuh salinan audio: spectrum selalu; particles/teks hanya bila "ikut lagu" aktif
  const tapNeeded = (l) => l.type === 'spectrum' || ((l.type === 'particles' || l.type === 'text') && !!l.react);
  const tapCount = (layers) => (layers || []).filter(tapNeeded).length;
  const needsAudio = (layers) => tapCount(layers) > 0;

  const escPath = (p) => String(p).replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
  const hex6 = (h) => '0x' + String(h || '#FFFFFF').replace('#', '').slice(0, 6).toUpperCase();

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
  function buildFxGraph({ layers, region, W, H, fps, vin, ains = [], segs = [], total = 0, fontFile, textFile }) {
    const f = [`[${vin}]format=gbrp[b0]`];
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
      const ar = layerAr(l), kx = W / region.w;
      const wPx = even(Math.min(Math.max(l.w * kx, 64), W * 2)), hPx = even(wPx / ar);
      const cx = (l.x - region.x) / region.w * W, cy = (l.y - region.y) / region.h * H;
      const x = Math.round(cx - wPx / 2), y = Math.round(cy - hPx / 2);
      const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(W, x + wPx), y1 = Math.min(H, y + hPx);
      if (x1 - x0 < 2 || y1 - y0 < 2) { if (tap) f.push(`[${tap}]anullsink`); return; }
      const out = `${p}o`, vw = x1 - x0, vh = y1 - y0;
      let chain, visibleOnly = false;
      if (l.type === 'spectrum') {
        const def = spectrumDef(l.fx), o = { in: tap, p, w: wPx, h: hPx, fps };
        chain = def.src(o) + tint(l.color, def.color, def.natural);
        const gl = l.glow === false ? 0 : (def.glow || 0);
        if (gl) chain += glow(p, gl);
      } else {
        // ukuran partikel mengikuti video hasil (bukan kotak layer); hanya bagian yang terlihat yang dihitung
        const def = particleDef(l.fx), Q = QUALITY[l.q] || QUALITY[2], pf = Math.min(Q.fps, fps);
        const m = W / Q.w, k = Q.w / 480;
        const LW = Math.max(8, even(vw / m)), LH = Math.max(8, even(vh / m));
        const expr = particleExpr(def, k, l.den || 1, l.spd == null ? 1 : l.spd, (x0 - x) / m, (y0 - y) / m);
        chain = `color=c=black:s=${LW}x${LH}:r=${pf},format=gray,geq=lum='${expr}',format=gbrp,fps=${fps},gblur=sigma=${def.blur || 0.7},scale=${vw}:${vh}:flags=bicubic` + tint(l.color, def.color, false);
        visibleOnly = true;
        if (['spark', 'bokeh', 'meteor', 'streak'].includes(def.shape)) chain += glow(p, 4);
        if (l.react && tap) {   // berdenyut mengikuti energi lagu
          f.push(`${chain}[${p}x]`); f.push(`${ENERGY(tap, vw, vh, fps, 'full', true)}[${p}e]`);
          chain = `[${p}x][${p}e]blend=all_mode=multiply`;
        } else if (tap) f.push(`[${tap}]anullsink`);
      }
      chain += `${visibleOnly ? '' : `,crop=${vw}:${vh}:${x0 - x}:${y0 - y}`},pad=${W}:${H}:${x0}:${y0}:black`;
      f.push(`${chain}[${out}]`);
      f.push(`[${cur}][${out}]blend=all_mode=screen:all_opacity=${f3(l.op == null ? 1 : l.op)}[b${++n}]`);
      cur = `b${n}`;
    });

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
  function sanitizeLayers(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 12).map((l) => {
      if (!l || typeof l !== 'object') return null;
      const type = oneOf(l.type, ['spectrum', 'particles', 'text'], null); if (!type) return null;
      const o = { type, on: l.on !== false, x: clamp(l.x, -0.2, 1.2, 0.5), y: clamp(l.y, -0.2, 1.2, 0.5), color: oneOf(l.color, PALETTES.map(p => p.id), 'auto'), op: clamp(l.op, 0.05, 1, 1) };
      if (type === 'spectrum') { o.fx = oneOf(l.fx, SPECTRUMS.map(s => s.id), SPECTRUMS[0].id); o.w = clamp(l.w, 0.08, 2, 0.5); o.glow = l.glow !== false; }
      else if (type === 'particles') { o.fx = oneOf(l.fx, PARTICLES.map(s => s.id), PARTICLES[0].id); o.w = clamp(l.w, 0.2, 2, 1); o.q = oneOf(Number(l.q), [1, 2, 3], 2); o.den = clamp(l.den, 0.3, 3, 1); o.spd = clamp(l.spd, 0, 3, 1); }
      else { o.text = String(l.text || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 140); o.font = oneOf(l.font, FONTS.map(f => f.id), 'arialbd'); o.size = clamp(l.size, 0.02, 0.4, 0.08); o.style = oneOf(l.style, TEXT_STYLES.map(s => s.id), 'neon'); o.anim = oneOf(l.anim, TEXT_ANIMS.map(s => s.id), 'static'); o.useTitle = !!l.useTitle; o.w = 0.3; }
      if (type !== 'spectrum') o.react = !!l.react;
      o.sens = clamp(l.sens, 0.3, 3, 1);
      return o;
    }).filter(Boolean);
  }

  return { tapNeeded, tapCount, sanitizeLayers, QUALITY, FRAME_AR, PALETTES, SPECTRUMS, PARTICLES, FONTS, TEXT_STYLES, TEXT_ANIMS, REGIONS, FULL, even, layerAr, layerH, bbox, textBox, activeLayers, needsAudio, buildFxGraph, spectrumDef, particleDef };
});
