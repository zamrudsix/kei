// Penyusun perintah ffmpeg untuk Video Grid. Dipakai main.js dan bisa dites terpisah.
const FX = require('./fx.js');
const OV = require('./overlay.js');
const LAYOUTS = {
  grid: { label: '2×2', cols: 2, rows: 2 },
  cols: { label: '4 kolom', cols: 4, rows: 1 },
  rows: { label: '4 baris', cols: 1, rows: 4 }
};
// Target CBR: tinggi · bitrate (kbps) · fps
const PROFILES = {
  '720': { w: 1280, h: 720, kbps: 2500, fps: 30 },
  '1080': { w: 1920, h: 1080, kbps: 6500, fps: 30 }
};
const CELL_NAMES = ['Kiri atas', 'Kiri bawah', 'Kanan atas', 'Kanan bawah'];   // v10.34: urutan tab 1 kiri atas · 2 kiri bawah · 3 kanan atas · 4 kanan bawah
const GPU_ENCODERS = { nvenc: 'h264_nvenc', amf: 'h264_amf', qsv: 'h264_qsv' };
const GPU_LABEL = { nvenc: 'NVIDIA NVENC', amf: 'AMD AMF', qsv: 'Intel Quick Sync' };
const prof = (k) => PROFILES[k] || PROFILES['720'];

/**
 * Argumen encoding (codec video + keyframe + audio + container), CBR.
 * @param {string} o.engine  'cpu' | 'nvenc' | 'amf' | 'qsv'
 * @param {string} o.profile '720' | '1080'
 * @param {number} o.kf      interval keyframe (detik)
 * @param {boolean} o.audio  AAC 160k / tanpa audio
 * @param {string} o.load    'adem' (hemat resource) | 'cepat' | 'brutal' (secepat mungkin: semua core, preset tercepat, filter diringankan)
 * @param {number} o.cores   jumlah core CPU
 */
function encodeArgs({ engine = 'cpu', profile = '720', kf = 2, audio = true, load = 'adem', cores = 4 }) {
  const { kbps, fps } = prof(profile), k = `${kbps}k`, buf = `${kbps * 2}k`, gop = String(Math.round(fps * kf)), adem = load === 'adem', brutal = load === 'brutal';
  const a = [];
  if (engine === 'nvenc') a.push('-c:v', 'h264_nvenc', '-preset', adem ? 'p2' : 'p4', '-rc', 'cbr', '-b:v', k, '-maxrate', k, '-bufsize', buf, '-g', gop, '-forced-idr', '1');
  else if (engine === 'amf') a.push('-c:v', 'h264_amf', '-usage', 'transcoding', '-quality', adem ? 'speed' : 'balanced', '-rc', 'cbr', '-b:v', k, '-maxrate', k, '-bufsize', buf, '-g', gop);
  else if (engine === 'qsv') a.push('-c:v', 'h264_qsv', '-preset', adem ? 'veryfast' : 'medium', '-b:v', k, '-maxrate', k, '-bufsize', buf, '-g', gop);
  else {
    // adem = setengah core · cepat = semua core · brutal = semua core (atau jatahnya kalau render paralel) + preset ultrafast
    const threads = adem ? Math.max(1, Math.floor(cores / 2)) : brutal ? Math.max(1, cores) : 0;
    a.push('-c:v', 'libx264', '-preset', 'veryfast', '-b:v', k, '-minrate', k, '-maxrate', k, '-bufsize', buf, '-x264-params', 'nal-hrd=cbr:force-cfr=1', '-g', gop, '-sc_threshold', '0', '-threads', String(threads));
  }
  a.push('-force_key_frames', `expr:gte(t,n_forced*${kf})`, '-pix_fmt', 'yuv420p', '-r', String(fps));
  if (adem) a.push('-filter_threads', '2', '-filter_complex_threads', '2');
  else if (brutal) a.push('-filter_threads', String(Math.max(2, cores)), '-filter_complex_threads', String(Math.max(2, cores)));
  if (audio) a.push('-c:a', 'aac', '-b:a', '160k'); else a.push('-an');
  a.push('-movflags', '+faststart');
  return a;
}

function audioGraph(audios, firstIdx) {
  const f = audios.map((_, i) => `[${firstIdx + i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a${i}]`);
  f.push(`${audios.map((_, i) => `[a${i}]`).join('')}concat=n=${audios.length}:v=0:a=1[aout]`);
  return f;
}

/**
 * Sisipkan efek (spectrum / particles / teks) di atas video dasar.
 * fx = {layers, segs, fontFile, textFile}; region = bagian frame penuh yang dirender.
 * Mengembalikan label video akhir, label audio yang di-map, dan filter tambahan.
 */
function applyFx({ fx, region, W, H, fps, total, audio, baseLabel, hasAudioGraph, fast = false, turbo = 0 }) {
  const act = fx ? FX.activeLayers(fx.layers, region) : [];
  if (!act.length) return { active: false, filters: [], vlabel: baseLabel, amap: audio ? '[aout]' : null, needAudio: audio };
  const spec = FX.tapCount(act), filters = [];
  const taps = Array.from({ length: spec }, (_, i) => `fa${i}`);
  let amap = audio ? '[aout]' : null;
  if (spec) {
    const outs = audio ? ['aout2', ...taps] : taps;
    filters.push(outs.length === 1 ? `[aout]anull[${outs[0]}]` : `[aout]asplit=${outs.length}${outs.map(x => `[${x}]`).join('')}`);
    if (audio) amap = '[aout2]';
  }
  // loop particles pra-render (TURBO): fx.loops = Map(layer -> file). Label diganti indeks input asli oleh pemanggil (lihat addLoops).
  const loopFiles = [], loops = act.map(l => { const fl = fx.loops && fx.loops.get(l); return fl ? `@@LOOP${loopFiles.push(fl) - 1}@@:v` : null; });
  // kualitas efek SELALU sama di semua mode (Adem/Cepat/Brutal): tanpa kualitas Hemat paksa, tanpa setengah resolusi/15 fps
  const g = FX.buildFxGraph({ layers: act, region, W, H, fps, vin: baseLabel, ains: taps, segs: fx.segs || [], total, fontFile: fx.fontFile, textFile: fx.textFile, fast: false, turbo, loops: loopFiles.length ? loops : null });   // loop (bila ada) dirender dengan kualitas layer yang sama persis
  // mode brutal: FFT spectrum lebih ringan (jendela 2048, overlap 0.6) -> separuh beban hitung, tampilan nyaris sama
  filters.push(...g.filters);
  return { active: true, filters, vlabel: g.vout, amap, needAudio: audio || spec > 0, loopFiles };
}

// pasang input loop (di akhir daftar -i) dan ganti penanda @@LOOPn@@ dengan indeks input sebenarnya
function addLoops(args, n, fxo, graph) {
  (fxo.loopFiles || []).forEach((file, i) => { args.push('-stream_loop', '-1', '-i', file); graph = graph.split(`@@LOOP${i}@@`).join(String(n++)); });
  return graph;
}

const head = ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats'];

function xstackLayout(layout, w, h, cols) {
  const parts = [];
  for (let i = 0; i < 4; i++) parts.push(`${(i % cols) * w}_${Math.floor(i / cols) * h}`);
  return parts.join('|');
}

/**
 * Tumpuk video sumber (label vtop) di atas backdrop. bd = {file, ov} dari prepareBackdrop; ov.on=false -> hanya backdrop.
 * Mengembalikan input backdrop yang harus ditambahkan ke daftar -i (dipasang oleh pemanggil) dan filter pembangunnya.
 */
function backdropFilters({ bd, bIdx, hasTop, W, H, fps, base }) {
  const mir = OV.mirrorFilter(bd.mirror), f = [`[${bIdx}:v]${mir ? mir + ',' : ''}scale=${W}:${H},setsar=1,fps=${fps},format=yuv420p[${hasTop ? 'vbd' : base}]`];
  if (hasTop) f.push(...OV.overlayFilters({ ov: bd.ov, vin: 'vtop', bin: 'vbd', out: base, W, H }));
  return f;
}

/** Mode "Susun": 4 video berbeda → 1 video grid. bd = {file, ov}: backdrop gambar sebagai latar, video grid sebagai overlay di atasnya. */
function buildArgs({ videos, audios, total, layout, profile, enc, audio = true, out, fx = null, fast = false, bd = null, turbo = 0 }) {
  const { w: W, h: H, fps } = prof(profile), L = LAYOUTS[layout] || LAYOUTS.grid, w = W / L.cols, h = H / L.rows;
  const fxo = applyFx({ fx, region: FX.FULL, W, H, fps, total, audio, baseLabel: 'vbase', fast, turbo });
  const hasTop = !bd || bd.ov.on;     // tanpa backdrop video selalu jadi dasar; dengan backdrop, video = overlay (boleh dimatikan)
  const args = [...head];
  let n = 0;
  if (hasTop) for (let i = 0; i < 4; i++) {
    if (videos[i]) args.push('-stream_loop', '-1', '-i', videos[i]);
    else args.push('-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}:r=${fps}`);
    n++;
  }
  const aIdx = n;
  if (fxo.needAudio) audios.forEach(a => { args.push('-i', a); n++; });
  const bIdx = n;
  if (bd) { args.push('-stream_loop', '-1', '-i', bd.file); n++; }
  const base = fxo.active ? 'vbase' : 'vout', f = [];
  if (hasTop) {
    const slow = bd ? OV.slowPrefix(bd.ov) : '';   // overlay diperlambat: setpts sebelum scale/fps
    for (let i = 0; i < 4; i++) f.push(`[${i}:v]${slow}scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${fps},format=yuv420p[v${i}]`);
    f.push(`[v0][v1][v2][v3]xstack=inputs=4:layout=${xstackLayout(layout, w, h, L.cols)}[${bd ? 'vtop' : base}]`);
  }
  if (bd) f.push(...backdropFilters({ bd, bIdx, hasTop, W, H, fps, base }));
  if (fxo.needAudio) f.push(...audioGraph(audios, aIdx));
  f.push(...fxo.filters);
  args.push('-filter_complex', addLoops(args, n, fxo, f.join(';')), '-map', `[${fxo.active ? fxo.vlabel : 'vout'}]`);
  if (audio) args.push('-map', fxo.amap);
  args.push(...enc, '-t', total.toFixed(3), out);
  return { args };
}

// Potongan 1 cell dari video sumber setelah di-cover ke bingkai (W:H), di-zoom/geser tf = {z,x,y} (lihat OV.sanitizeTf). Dihitung dengan ekspresi ffmpeg dari iw/ih.
function splitCropFilter(tf, cell, W, H) {
  const t = tf && typeof tf === 'object' ? tf : {}, num = (v, d) => Number.isFinite(Number(v)) ? Number(v) : d;
  const z = Math.min(OV.TF_MAX, Math.max(1, num(t.z, 1))), ta = (W / H).toFixed(8), one = true, col = 0, row = 0, f = 1;   // v10.36: tiap bagian = seluruh video (full), bukan potongan kuadran
  void cell;   // cell 4 = 1 penuh (tidak dibagi)
  const vw = `(max(iw/ih/${ta},1)*${z})`, vh = `(max(${ta}*ih/iw,1)*${z})`;
  const cx = `clip(${num(t.x, 0.5)},0.5-(${vw}-1)/2,0.5+(${vw}-1)/2)`, cy = `clip(${num(t.y, 0.5)},0.5-(${vh}-1)/2,0.5+(${vh}-1)/2)`;
  return `crop=w='iw*${f}/${vw}':h='ih*${f}/${vh}':x='iw*(${col * 0.5}-(${cx}-${vw}/2))/${vw}':y='ih*(${row * 0.5}-(${cy}-${vh}/2))/${vh}'`;
}

/** Mode "Bagi": 1 video 16:9 dibagi 2×2 → ambil 1 bagian (cell 0..3), perbesar ke 16:9, loop sepanjang lagu. bd = {file, ov} (opsional). */
function buildSplitArgs({ source, cell, audios, total, profile, enc, audio = true, out, fx = null, fast = false, bd = null, turbo = 0, tf = null, tfs = null }) {
  const comp = cell === 4 && Array.isArray(tfs) && tfs.length === 4;   // mode 1 penuh: 4 bagian, masing-masing zoom/geser sendiri, disusun 2×2 jadi 1 video
  const { w: W, h: H, fps } = prof(profile), col = cell >> 1, row = cell & 1;
  const fxo = applyFx({ fx, region: FX.FULL, W, H, fps, total, audio, baseLabel: 'vbase', fast, turbo });
  const hasTop = !bd || bd.ov.on;
  const args = [...head];
  let n = 0, sIdx = -1;
  if (hasTop) { args.push('-stream_loop', '-1', '-i', source); sIdx = n++; }
  const aIdx = n;
  if (fxo.needAudio) audios.forEach(a => { args.push('-i', a); n++; });
  const bIdx = n;
  if (bd) { args.push('-stream_loop', '-1', '-i', bd.file); n++; }
  const base = fxo.active ? 'vbase' : 'vout', f = [];
  if (comp) {   // mode 1 penuh: 4 scene penuh (latar + video tab) diperkecil ke kuadran masing-masing
    const w2 = W / 2, h2 = H / 2, mir = bd ? OV.mirrorFilter(bd.mirror) : '';
    if (bd) f.push(`[${bIdx}:v]split=4[bs0][bs1][bs2][bs3]`);
    if (hasTop) f.push(`[${sIdx}:v]${bd ? OV.slowPrefix(bd.ov) : ''}split=4[c0][c1][c2][c3]`);
    for (let i = 0; i < 4; i++) {
      const crop = `${splitCropFilter(tfs[i], i, W, H)},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=${fps},format=yuv420p`;
      if (bd) {
        f.push(`[bs${i}]${mir ? mir + ',' : ''}scale=${W}:${H},setsar=1,fps=${fps},format=yuv420p[vbd${i}]`);
        if (hasTop) { f.push(`[c${i}]${crop}[vt${i}]`); f.push(...OV.overlayFilters({ ov: bd.ov, vin: `vt${i}`, bin: `vbd${i}`, out: `sc${i}`, W, H })); }
        else f.push(`[vbd${i}]null[sc${i}]`);
      } else f.push(`[c${i}]${crop}[sc${i}]`);
      f.push(`[sc${i}]scale=${w2}:${h2}:flags=lanczos,setsar=1[q${i}]`);
    }
    f.push(`[q0][q1][q2][q3]xstack=inputs=4:layout=0_0|0_${h2}|${w2}_0|${w2}_${h2}[${base}]`);   // urutan tab: 1 kiri atas · 2 kiri bawah · 3 kanan atas · 4 kanan bawah
  } else if (hasTop) f.push(`[${sIdx}:v]${bd ? OV.slowPrefix(bd.ov) : ''}${splitCropFilter(tf, cell, W, H)},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=${fps},format=yuv420p[${bd ? 'vtop' : base}]`);
  if (bd && !comp) f.push(...backdropFilters({ bd, bIdx, hasTop, W, H, fps, base }));
  if (fxo.needAudio) f.push(...audioGraph(audios, aIdx));
  f.push(...fxo.filters);
  args.push('-filter_complex', addLoops(args, n, fxo, f.join(';')), '-map', `[${fxo.active ? fxo.vlabel : 'vout'}]`);
  if (audio) args.push('-map', fxo.amap);
  args.push(...enc, '-t', total.toFixed(3), out);
  return { args };
}

// uji-encode 0,1 detik: hanya lolos kalau GPU/driver benar-benar ada
const probeArgs = (engine) => ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=256x144:r=30:d=0.2', '-an', '-c:v', GPU_ENCODERS[engine], '-b:v', '500k', '-f', 'null', '-'];

// "Duration: 00:03:12.45" dari keluaran `ffmpeg -i file`
function parseDuration(text) {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text || '');
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}
// "out_time_us=1234567" dari -progress
function parseProgress(chunk) {
  let last = null;
  for (const m of String(chunk).matchAll(/out_time_(?:us|ms)=(\d+)/g)) last = Number(m[1]) / 1e6;
  return last;
}

module.exports = { LAYOUTS, PROFILES, CELL_NAMES, GPU_ENCODERS, GPU_LABEL, encodeArgs, buildArgs, buildSplitArgs, probeArgs, parseDuration, parseProgress };
