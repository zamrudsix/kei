// Mesin render poncomodslagu = mesin render poncomod (OffscreenCanvas + WebCodecs + Mediabunny di Web Worker).
// File ini berjalan di jendela utama: menyiapkan audio (FFT + beat), mengubah pengaturan slagu menjadi konfigurasi
// proyek poncomod, menjalankan worker (render.worker), lalu menyimpan MP4 ke disk lewat IPC.
import { SpectrumRenderer } from './features/spectrum/spectrum';
import { ParticleSystem, setParticleClock, PARTICLE_STEP_HZ } from './features/particles/particles';
import type { ProjectConfig, SpectrumConfig, ParticleConfig, TextOverlayItem, VideoOverlayItem, BackgroundItem } from './lib/types/project';

declare const FX: any;
declare const OV: any;
const W: any = window;

const PROFILES: Record<string, { w: number; h: number; kbps: number; fps: number }> = {
  '480': { w: 848, h: 480, kbps: 1500, fps: 30 },   // ngebut: ±2.2× lebih sedikit piksel dari 720 (848 = kelipatan 16, aman untuk encoder HP)
  '720': { w: 1280, h: 720, kbps: 2500, fps: 30 },
  '1080': { w: 1920, h: 1080, kbps: 6500, fps: 30 },
  // Mode KILAT (HP): lebih sedikit piksel DAN lebih sedikit frame. Piksel x frame jauh lebih kecil dari 720p30.
  '480f': { w: 848, h: 480, kbps: 1000, fps: 15 },   // ±4.5x lebih sedikit kerja dari 720p30
  '360f': { w: 640, h: 360, kbps: 700, fps: 15 }     // ±9x lebih sedikit kerja dari 720p30
};
const FONT_FAMILY: Record<string, string> = {
  impact: 'Impact, "Arial Black", sans-serif', arialbd: 'Arial, Helvetica, sans-serif', segoe: '"Segoe UI", Arial, sans-serif',
  georgia: 'Georgia, serif', trebuc: '"Trebuchet MS", sans-serif', comic: '"Comic Sans MS", cursive', times: '"Times New Roman", serif', consola: 'Consolas, monospace'
};
const BLEND: Record<string, string> = { normal: 'source-over', screen: 'screen', lighten: 'lighten', multiply: 'multiply', overlay: 'overlay', dodge: 'color-dodge' };
const MIRROR: Record<string, string> = { off: 'off', immediate: 'immediate', after: 'after-minutes', alt: 'alternating' };
const TEXT_ANIM: Record<string, string> = { static: 'none', fade: 'shimmer', pulse: 'pulse-beat', bounce: 'floating', marquee: 'marquee-left' };
const BG_TRANSITION: Record<string, string> = {
  fade: 'crossfade', fadeblack: 'fade', dissolve: 'crossfade', slideleft: 'slide-left', slideright: 'slide-right', slideup: 'slide-left',
  wipeleft: 'slide-left', circleopen: 'zoom', zoomin: 'zoom', pixelize: 'crossfade', radial: 'crossfade', random: 'crossfade', cut: 'cut'
};
const BG_MOTION: Record<string, string> = {
  random: 'random', kenburns: 'ken-burns', zoomin: 'zoom-in', zoomout: 'zoom-out', panleft: 'pan-left', panright: 'pan-right', panup: 'pan-up', pandown: 'pan-down', float: 'wobble', none: 'none', still: 'none'
};

// Versi Android: file dipilih lewat <input type=file> dan didaftarkan di window.__ponco (mobile/shim/cap-shim.js); desktop memakai ponco-media://
const mediaUrl = (p: string) => (W.__ponco && W.__ponco.url(p)) || 'ponco-media://f/' + encodeURIComponent(String(p).replace(/\\/g, '/'));
const fetchBlob = async (p: string): Promise<Blob> => {
  const reg = W.__ponco && W.__ponco.blob(p);
  if (reg) return reg;
  const r = await fetch(mediaUrl(p));
  if (!r.ok) throw new Error(`File tidak bisa dibaca: ${String(p).split(/[\\/]/).pop()}`);
  return r.blob();
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const palHex = (id: string, fallback: string) => {
  if (!id || id === 'auto') return fallback;
  if (/^#[0-9a-f]{6}$/i.test(id)) return id;
  const p = (FX.PALETTES as any[]).find((x) => x.id === id);
  return p ? p.hex : fallback;
};

// ---------------------------------------------------------------- layer efek slagu -> konfigurasi poncomod
type Region = { x: number; y: number; w: number; h: number };
const loc = (l: any, r: Region) => ({ x: (l.x - r.x) / r.w, y: (l.y - r.y) / r.h, w: l.w / r.w });

function spectrumConfig(l: any, r: Region, idx: number): SpectrumConfig {
  const g = loc(l, r), rainbow = l.color === 'rainbow';
  return {
    id: `sp-${idx}`, name: `Spectrum ${idx + 1}`, enabled: true, style: l.fx,
    barCount: 64, color: rainbow ? '#ff3d9a' : palHex(l.color, '#38bdf8'), secondaryColor: rainbow ? '#38e8ff' : (l.color && l.color !== 'auto' ? palHex(l.color, '#ec4899') : '#ec4899'),
    height: 120, radius: 140, opacity: l.op ?? 1, mirror: false, followBeat: true, beatSensitivity: 1.2 * (l.sens ?? 1),
    x: g.x, y: g.y, scale: clamp(g.w / 0.5, 0.15, 4)
  } as SpectrumConfig;
}
function particleConfig(l: any): ParticleConfig {
  const rainbow = l.color === 'rainbow';
  return {
    enabled: true, preset: l.fx, count: Math.round(60 * (l.den ?? 1) * (l.q === 3 ? 1.5 : l.q === 1 ? 0.6 : 1)), size: 4, speed: l.spd ?? 1,
    color: rainbow ? '#ff3d9a' : palHex(l.color, '#ffffff'), opacity: l.op ?? 1, gravity: 'float',
    followBeat: l.react !== false, beatSensitivity: l.sens ?? 1, bassSensitivity: 1, trebleSensitivity: 1, glow: true, rainbow,
    area: { x: l.x ?? 0.5, y: l.y ?? 0.5, w: clamp(l.w ?? 1, 0.2, 2) }   // setelan "Area": particles hanya tampil di kotak ini (sama dengan preview)
  } as ParticleConfig;
}
function textItems(l: any, r: Region, idx: number, segs: Array<{ title: string; start: number; end: number }>, total: number): TextOverlayItem[] {
  const g = loc(l, r), color = palHex(l.color, '#ffffff');
  const base = {
    fontFamily: FONT_FAMILY[l.font] || FONT_FAMILY.arialbd, fontSize: Math.round((l.size ?? 0.08) * 1080), color, accentColor: color,
    x: g.x, y: g.y, alignment: 'center' as const, opacity: l.op ?? 1, rotation: 0,
    shadow: l.style === 'neon' || l.style === 'box' || l.style === '3d', shadowColor: l.style === '3d' ? '#000000' : color,
    crawlSpeed: l.crawlSpeed ?? 160, crawlSpacing: l.crawlSpacing ?? 120,
    animation: (TEXT_ANIM[l.anim] || 'none') as any, followBeat: !!l.react, beatSensitivity: l.sens ?? 1,
    stroke: l.style === 'outline' || l.style === '3d', strokeColor: '#000000', strokeWidth: 4
  };
  if (l.useTitle && segs.length) {
    return segs.map((s, i) => ({ ...base, id: `tx-${idx}-${i}`, text: s.title, startTime: s.start, endTime: s.end, transition: 'fade', transitionDuration: 0.6 } as any));
  }
  return [{ ...base, id: `tx-${idx}`, text: l.text || '', startTime: 0, endTime: total } as any];
}

// ---------------------------------------------------------------- audio
let _ctx: OfflineAudioContext | null = null;
async function decodeFile(path: string): Promise<{ ch: Float32Array[]; sampleRate: number; length: number }> {
  const buf = await (await fetchBlob(path)).arrayBuffer();
  _ctx = _ctx || new OfflineAudioContext(2, 44100, 44100);
  const ab = await _ctx.decodeAudioData(buf);
  const ch = [0, 1].map((i) => ab.getChannelData(Math.min(i, ab.numberOfChannels - 1)).slice());
  return { ch, sampleRate: ab.sampleRate, length: ab.length };
}
function concat(parts: Array<{ ch: Float32Array[]; length: number }>) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = [new Float32Array(total), new Float32Array(total)];
  let off = 0;
  for (const p of parts) { out[0].set(p.ch[0], off); out[1].set(p.ch[1], off); off += p.length; }
  return out;
}
const videoSize = (path: string) => new Promise<{ w: number; h: number }>((res, rej) => {
  const v = document.createElement('video'); v.preload = 'metadata';
  v.onloadedmetadata = () => { res({ w: v.videoWidth, h: v.videoHeight }); v.src = ''; };
  v.onerror = () => rej(new Error(`Video tidak terbaca: ${path.split(/[\\/]/).pop()}`));
  v.src = mediaUrl(path);
});
const shuffled = <T,>(a: T[]) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ---------------------------------------------------------------- satu job render
interface JobSpec { songs: any[]; order: number[]; cell: number | null; outName: string; }
const jobWorkers = new Set<Worker>();                    // semua worker yang sedang berjalan (bisa lebih dari satu: render bersamaan)
const jobAborts = new Set<(e: Error) => void>();         // membatalkan promise penantian worker (worker yang di-terminate tidak mengirim pesan apa pun)
let canceled = false;
function stopAllJobs(reason: string) {
  for (const w of jobWorkers) { try { w.postMessage({ type: 'CANCEL' }); w.terminate(); } catch { /* sudah berhenti */ } }
  for (const a of [...jobAborts]) a(new Error(reason));
}

async function renderOne(args: any, spec: JobSpec, decoded: any[], onProgress: (f: number, speed: number, phase?: string) => void): Promise<string> {
  const { opts, fx, backdrop, source, videos, layout, mode } = args;
  const prof = PROFILES[opts.profile] || PROFILES['720'];
  const parts = spec.order.map((i) => decoded[i]);
  const chans = concat(parts);
  const sampleRate = parts[0].sampleRate;
  const length = chans[0].length, duration = length / sampleRate;

  // posisi tiap lagu (untuk teks judul otomatis)
  const segs: Array<{ title: string; start: number; end: number }> = [];
  { let t = 0; spec.order.forEach((i, k) => { const d = parts[k].length / sampleRate; segs.push({ title: spec.songs[i].title || '', start: t, end: t + d }); t += d; }); }

  // Koordinat layer di UI = koordinat stage (mode Bagi 2×2: stage = 1 cell penuh, video sudah di-crop ke cell itu),
  // jadi TIDAK ada konversi region 2×2. (Bug lama: memakai FX.REGIONS[cell] -> spectrum/teks/particles bergeser & keluar layar.)
  const region: Region = FX.FULL;
  const layers = (FX.sanitizeLayers((fx && fx.sets && fx.sets[spec.cell == null ? 4 : spec.cell]) || []) as any[]).filter((l) => l.on !== false);
  const act = FX.activeLayers(layers, region) as any[];

  const spectrums = act.filter((l) => l.type === 'spectrum').map((l, i) => spectrumConfig(l, region, i));
  const particles = act.filter((l) => l.type === 'particles').map(particleConfig);
  const texts: TextOverlayItem[] = act.filter((l) => l.type === 'text').flatMap((l, i) => textItems(l, region, i, segs, duration));

  // ---- backdrop (gambar) + overlay (video)
  const bd = backdrop && backdrop.on ? backdrop : null;
  // Panel & preview overlay hanya aktif bila backdrop gambar hidup; tanpa backdrop, setelan overlay lama (chroma/mirror/kecepatan/blend) TIDAK boleh ikut ke render.
  // Pengaturan overlay (posisi/ukuran/blend/chroma/mirror/kecepatan) berlaku dengan atau tanpa backdrop, sama seperti panel & preview.
  const ovRaw = args.overlay || (bd && bd.overlay) || {};
  const ov = OV.sanitize({ ...ovRaw, on: bd ? ovRaw.on : true });
  const items: BackgroundItem[] = [];
  const imageBlobs: Record<string, Blob> = {};
  if (bd) {
    const files: string[] = bd.shuffle ? shuffled<string>(bd.files) : bd.files.slice();
    const z = clamp(Number(bd.zoom) || 0, 0, 0.15);
    for (let i = 0; i < files.length; i++) {
      const id = `bd${i}`;
      imageBlobs[id] = await fetchBlob(files[i]);
      items.push({
        id, name: files[i].split(/[\\/]/).pop() || id, type: 'image', url: '', duration: bd.sec || 8,
        crop: z > 0.0005 ? { x: z / 2, y: z / 2, width: 1 - z, height: 1 - z } : undefined
      } as any);
      (items[i] as any).blob = imageBlobs[id];
      if (canceled) throw new Error('Dibatalkan');
    }
  }
  const background: any = {
    type: items.length > 1 ? 'multi-image' : 'single-image', items,
    transition: (BG_TRANSITION[bd?.transition] || 'crossfade'), transitionDuration: bd ? Math.min(bd.fade || 1, (bd.sec || 8) / 2) : 1,
    scaleMode: bd?.scale || 'cover', brightness: bd?.bright ?? 1, followBeat: false, beatSensitivity: 1,
    motionEffect: (BG_MOTION[bd?.motion] || 'random'), motionIntensity: bd?.motionI ?? 1,
    mirror: bd && bd.mirror && MIRROR[bd.mirror.mode] ? { mode: MIRROR[bd.mirror.mode], min: clamp(Number(bd.mirror.min) || 1, 0.5, 60), iv: clamp(Number(bd.mirror.iv) || 30, 5, 600) } : { mode: 'off', min: 1, iv: 30 }
  };

  const videoBlobs: Record<string, Blob> = {};
  const overlayVideos: VideoOverlayItem[] = [];
  const useVideo = bd ? ov.on : true;
  const overlayCommon = (id: string, over: any) => ({
    id, name: id, url: '', x: ov.full ? 0.5 : ov.x, y: ov.full ? 0.5 : ov.y, scale: 1, opacity: ov.op, isFullScreen: !!ov.full && !over.noFull, fitMode: 'cover',
    blendMode: (BLEND[ov.blend] || 'source-over') as any,
    chromaKey: { enabled: ov.chroma.on, color: ov.chroma.color, similarity: ov.chroma.sim, smoothness: ov.chroma.smooth },
    animation: 'none', followBeat: false, beatSensitivity: 1, startTime: 0, endTime: 0, transition: 'none',
    playbackRate: ov.speed, mirrorEnabled: ov.mirror.mode !== 'off', mirrorMode: (MIRROR[ov.mirror.mode] || 'off') as any,
    mirrorAfterMinutes: ov.mirror.min, mirrorInterval: ov.mirror.iv, ...over
  });
  if (useVideo) {
    if (mode === 'split') {
      const cell = spec.cell as number, id = 'ov0';
      videoBlobs[id] = args._srcBlob;
      const sz = args._srcSize;
      // Sama dengan preview: video di-cover dulu ke bingkai 16:9, baru dibagi 2×2 (untuk video non-16:9 hasilnya beda bila dibalik urutannya)
      const sa = sz.w / sz.h, ta = prof.w / prof.h;
      const vw = sa > ta ? ta / sa : 1, vh = sa > ta ? 1 : sa / ta, x0 = (1 - vw) / 2, y0 = (1 - vh) / 2;
      const crop = { x: x0 + (cell % 2) * 0.5 * vw, y: y0 + Math.floor(cell / 2) * 0.5 * vh, width: 0.5 * vw, height: 0.5 * vh };
      const over: any = { crop };
      if (!ov.full) over.box = { w: ov.scale, h: ov.scale };   // sama dengan preview: kotak scale × scale dari frame
      overlayVideos.push(overlayCommon(id, over) as any);
    } else {
      // Susun 4 video -> satu grid (layout: grid 2x2 | cols 4 | rows 4)
      const L = ({ grid: [2, 2], cols: [4, 1], rows: [1, 4] } as any)[layout] || [2, 2];
      const [cols, rows] = L;
      const free = !ov.full, sc = free ? ov.scale : 1, ox = free ? ov.x - sc / 2 : 0, oy = free ? ov.y - sc / 2 : 0;   // overlay bebas: seluruh susunan masuk kotak (sama dengan preview)
      for (let i = 0; i < 4; i++) {
        const p = videos[i]; if (!p) continue;
        const id = `ov${i}`; videoBlobs[id] = args._vidBlobs[i];
        overlayVideos.push(overlayCommon(id, {
          noFull: true, isFullScreen: false, box: { w: sc / cols, h: sc / rows },
          x: ox + (((i % cols) + 0.5) / cols) * sc, y: oy + ((Math.floor(i / cols) + 0.5) / rows) * sc, scale: 1, blendMode: (BLEND[ov.blend] || 'source-over') as any
        }) as any);
      }
    }
  }

  const project: any = {
    id: 'slagu', title: spec.outName, createdAt: 0, updatedAt: 0,
    audio: { fileName: spec.outName, fileSize: 0, duration, beatSensitivity: 1.2, tracks: [] },
    background,
    overlays: {
      particle: particles[0] || { enabled: false, preset: 'Floating Particles', count: 0, size: 1, speed: 1, color: '#fff', opacity: 0, gravity: 'float', followBeat: false, beatSensitivity: 1 },
      particles,
      spectrum: spectrums[0] || { enabled: false, style: 'Classic Spectrum Visualizer', barCount: 64, color: '#fff', secondaryColor: '#fff', height: 100, radius: 100, opacity: 1, mirror: false, followBeat: false, beatSensitivity: 1, x: 0.5, y: 0.5, scale: 1 },
      spectrums, images: [], videos: overlayVideos, texts,
      layerOrder: ['background', 'videos', 'images', 'texts', 'spectrum', 'particle']
    },
    lyrics: { segments: [], config: { enabled: false } },
    exportSettings: {
      resolution: '1280x720', width: prof.w, height: prof.h, fps: prof.fps, format: 'mp4', videoBitrate: prof.kbps * 1000,
      bitrateMode: 'constant', keyframeIntervalSeconds: opts.kf || 2, audioBitrate: 160_000, hwEncode: !!opts.hw
    },
    fastDraw: document.documentElement.classList.contains('mobile')   // HP: filter gambar 'low' (jauh lebih ringan, selisih visual kecil)
  } as any;

  // Audio selalu dikirim ke worker: spectrum & beat dihitung di sana, per frame, saat render berjalan (tidak ada fase analisis terpisah).
  // opts.audio === false hanya berarti suara tidak dimasukkan ke MP4.
  const transfer: Transferable[] = chans.map((c) => c.buffer);

  const worker = new Worker('render/worker.bundle.js');
  jobWorkers.add(worker);
  let myAbort: ((e: Error) => void) | null = null;
  let dog: any = null;
  const blob: Blob = await new Promise<Blob>((resolve, reject) => {
    myAbort = reject; jobAborts.add(reject);
    if (canceled) { reject(new Error('Dibatalkan')); return; }
    // Watchdog: worker diam 90 detik (sebelum tahap "menyelesaikan file") = macet -> tampilkan error, jangan menggantung.
    let lastMsg = performance.now(), finalizing = false;
    dog = setInterval(() => {
      if (performance.now() - lastMsg > (finalizing ? 240000 : 90000)) { clearInterval(dog); reject(new Error('Mesin render tidak merespons selama 90 detik (macet). Coba resolusi 720 / matikan Encoder GPU, lalu ulangi.')); }
    }, 5000);
    worker.onmessage = (e: MessageEvent) => {
      const d = e.data;
      lastMsg = performance.now();
      if (d.type === 'STAGE_CHANGE') finalizing = true;
      if (d.type === 'STATUS') onProgress(0, 0, d.text);
      else if (d.type === 'PROGRESS') {
        const eta = d.etaSeconds > 0 ? ` · sisa ${d.etaSeconds >= 60 ? Math.floor(d.etaSeconds / 60) + 'm ' + (d.etaSeconds % 60) + 'd' : d.etaSeconds + 'd'}` : '';
        const diag = document.documentElement.classList.contains('mobile') && d.perf ? ` · ${d.fpsNow} fps · ${d.enc} · ${d.perf}` : '';   // diagnosa kecepatan hanya di HP
        onProgress(0.99 * d.progress, d.speedMultiplier, 'Merender video…' + eta + diag);
      }
      else if (d.type === 'STAGE_CHANGE') onProgress(0.99, 0, 'Menyelesaikan file…');
      else if (d.type === 'WARNING') { console.warn('[render]', d.message); onProgress(0, 0, '⚠ ' + String(d.message).slice(0, 160)); }
      else if (d.type === 'COMPLETE') resolve(d.blob);
      else if (d.type === 'CANCELLED') reject(new Error('Dibatalkan'));
      else if (d.type === 'ERROR') reject(new Error(d.message || 'Render gagal'));
    };
    worker.onerror = (e) => reject(new Error(e.message || 'Worker render error'));
    worker.onmessageerror = () => reject(new Error('Data render tidak bisa dikirim ke worker (memori tidak cukup?)'));
    worker.postMessage({
      type: 'START_RENDER', project, audioRawData: chans, encodeAudio: opts.audio !== false, sampleRate, videoBlobs
    }, transfer);
  }).finally(() => { if (dog) clearInterval(dog); if (myAbort) jobAborts.delete(myAbort); try { worker.terminate(); } catch { /* sudah berhenti */ } jobWorkers.delete(worker); });

  // simpan ke disk per potongan 4 MB (tidak ada payload IPC raksasa)
  const out = await W.composer.outOpen({ dir: opts.dir, name: spec.outName });
  try {
    const CH = 4 * 1024 * 1024;
    const mb = (n: number) => (n / 1048576).toFixed(0);
    for (let off = 0; off < blob.size; off += CH) {
      onProgress(0.99 + 0.01 * (off / blob.size), 0, `Menyimpan file… ${mb(off)}/${mb(blob.size)} MB`);
      await Promise.race([
        W.composer.outChunk(out.id, new Uint8Array(await blob.slice(off, off + CH).arrayBuffer())),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Penyimpanan file macet (60 detik tanpa respons). Cek ruang penyimpanan HP lalu ulangi.')), 60000))
      ]);
    }
    onProgress(1, 0, 'Selesai menyimpan…');
    await W.composer.outClose(out.id, true);
  } catch (e) { await W.composer.outClose(out.id, false); throw e; }
  return out.path;
}

// ---------------------------------------------------------------- API publik
async function run(args: any, onProgress: (d: { phase: string; pct: number }) => void) {
  canceled = false;
  const { mode, opts } = args;
  const names = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
  const base = names(opts.name || 'poncomodslagu');
  const send = (phase: string, f: number, speed = 0) => onProgress({ phase: phase + (speed ? ` · ${speed.toFixed(speed < 1 ? 2 : 1)}×` : ''), pct: Math.round(clamp(f, 0, 1) * 100) });

  send('Menyiapkan lagu…', 0);
  const paths: string[] = await W.composer.prepareSongs(args.songs);
  const decoded: any[] = [];
  for (let i = 0; i < paths.length; i++) {
    send(`Membaca lagu ${i + 1}/${paths.length}…`, 0);
    const d = await decodeFile(paths[i]);
    const lim = Number(args.songs[i]?.limit) > 0 ? Math.floor(Number(args.songs[i].limit) * d.sampleRate) : 0;   // potong durasi lagu (menit yang diminta)
    if (lim > 0 && lim < d.length) { d.ch = d.ch.map((c) => c.slice(0, lim)); d.length = lim; }
    decoded.push(d);
    if (canceled) throw new Error('Dibatalkan');
  }

  const files: string[] = [];
  try {
    if (mode === 'split') {
      const bdOnly = args.backdrop && args.backdrop.on && !OV.sanitize(args.backdrop.overlay).on;
      if (!bdOnly) { args._srcBlob = await fetchBlob(args.source); args._srcSize = await videoSize(args.source); }
      const jobs: Array<{ cell: number; order: number[] }> = args.jobs;
      const n = jobs.length, par = clamp(Math.round(Number(opts.par) || 1), 1, 4), lanes = Math.min(par, n);
      const prog = jobs.map(() => 0), spd = jobs.map(() => 0), out: string[] = new Array(n);
      let next = 0, done = 0, running = 0, failure: any = null;
      const report = (ph: string) => {
        const f = prog.reduce((a, b) => a + b, 0) / n, sp = spd.reduce((a, b) => a + b, 0);
        send(lanes > 1 ? `${done}/${n} selesai · ${running} dirender bersamaan · ${ph}` : `Video ${Math.min(n, done + 1)}/${n} · ${ph}`, f, sp);
      };
      // Beberapa video dirender BERSAMAAN (tiap video = 1 worker sendiri): tiap lane mengambil video berikutnya begitu selesai.
      const lane = async () => {
        while (!failure && !canceled) {
          const k = next++; if (k >= n) return;
          const cellName = (['kiri-atas', 'kanan-atas', 'kiri-bawah', 'kanan-bawah'])[jobs[k].cell];
          running++;
          try {
            out[k] = await renderOne(args, { songs: args.songs, order: jobs[k].order, cell: jobs[k].cell, outName: `${base}-${jobs[k].cell + 1}-${cellName}` },
              decoded, (p, sp, ph) => { prog[k] = p; spd[k] = sp; report(ph || 'Merender'); });
            prog[k] = 1; spd[k] = 0; done++;
          } finally { running--; }
        }
      };
      await Promise.all(Array.from({ length: lanes }, () => lane().catch((e) => {
        if (!failure) { failure = e; if (!canceled) stopAllJobs('Dihentikan karena video lain gagal'); }   // satu gagal -> yang lain dihentikan; yang sudah selesai tetap
      })));
      for (const f of out) if (f) files.push(f);
      if (failure) throw failure;
    } else {
      args._vidBlobs = []; args._vidSizes = [];
      for (let i = 0; i < 4; i++) {
        if (args.videos[i]) { args._vidBlobs[i] = await fetchBlob(args.videos[i]); args._vidSizes[i] = await videoSize(args.videos[i]); }
      }
      files.push(await renderOne(args, { songs: args.songs, order: args.songs.map((_: any, i: number) => i), cell: null, outName: base },
        decoded, (p, sp, ph) => send(ph || 'Merender video…', p, sp)));
    }
  } catch (e) {
    if (canceled) { for (const f of files) { try { await W.composer.removeFile(f); } catch { /* sudah hilang */ } } return { canceled: true, files: [] };
    }
    throw e;
  } finally { await W.composer.prepareCleanup(); }
  send('Selesai', 1);
  return { canceled: false, files, dir: opts.dir };
}
function cancel() {
  canceled = true;
  // Dulu: worker di-terminate tapi promise penantian tidak pernah selesai -> render menggantung selamanya setelah Batal.
  stopAllJobs('Dibatalkan');
}

// ---------------------------------------------------------------- preview kotak efek (memakai renderer yang sama dengan render akhir)
const pv = new Map<string, { sp: SpectrumRenderer; ps: ParticleSystem; fw: number; off: OffscreenCanvas | HTMLCanvasElement }>();
const FREQ = new Uint8Array(128);
function fakeFreq(t: number) {
  for (let i = 0; i < 128; i++) {
    const env = (1 - i / 160) * (0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + i * 0.21) * Math.sin(t * 1.3 + i * 0.07 + 1)));
    FREQ[i] = Math.min(255, Math.floor(255 * env));
  }
  return FREQ;
}
const PV_REF_W = 1280, PV_REF_H = 720;   // particles di preview dihitung di resolusi render 720p lalu diperkecil -> ukuran/kecepatan titik sama dengan hasil render
function drawPreview(c: CanvasRenderingContext2D, w: number, h: number, l: any, t: number) {
  const region: Region = FX.FULL, g = loc(l, region);
  const isP = l.type === 'particles';
  const fw = isP ? PV_REF_W : clamp(Math.round(w / Math.max(0.08, g.w)), 160, 1920), fh = isP ? PV_REF_H : Math.round(fw * 9 / 16);
  let st: any = pv.get(l.id);
  if (!st || st.fw !== fw) {
    const off = document.createElement('canvas'); off.width = fw; off.height = fh;
    st = { sp: new SpectrumRenderer(), ps: new ParticleSystem(fw, fh), fw, off, acc: 0, last: t, primed: false }; pv.set(l.id, st);
  }
  const oc = (st.off as HTMLCanvasElement).getContext('2d')!;
  const beat = 1 + 0.25 * Math.pow(Math.max(0, Math.sin(t * 7)), 3);
  if (l.type === 'spectrum') {
    oc.clearRect(0, 0, fw, fh);
    st.sp.render(oc, fw, fh, spectrumConfig(l, region, 0), fakeFreq(t), beat, t);
  } else if (isP) {
    // langkah simulasi tetap 60/dtk, tidak tergantung refresh rate monitor (dulu tiap frame layar = 1 langkah)
    const dt = Math.min(0.1, Math.max(0, t - st.last)); st.last = t;
    st.acc += dt * PARTICLE_STEP_HZ;
    let n = Math.floor(st.acc); st.acc -= n; if (!st.primed) { n = Math.max(n, 1); st.primed = true; }
    if (n > 0) {
      n = Math.min(n, 6);
      oc.clearRect(0, 0, fw, fh);
      setParticleClock(t);
      st.ps.updateAndRender(oc, particleConfig(l), beat, true, fakeFreq(t), n);
    }
  }
  const sx = g.x * fw - (g.w * fw) / 2, sy = g.y * fh - (g.w * fh) / 2;
  if (isP) c.drawImage(st.off as HTMLCanvasElement, sx, sy, g.w * fw, g.w * fh, 0, 0, w, h);
  else c.drawImage(st.off as HTMLCanvasElement, g.x * fw - w / 2, g.y * fh - h / 2, w, h, 0, 0, w, h);
}
W.PonoRender = { run, cancel, drawPreview, forget: (id: string) => pv.delete(id) };
