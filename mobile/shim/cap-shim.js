// Pengganti preload.js + main.js (Electron) untuk Android: mengisi window.composer memakai API web + plugin Capacitor.
// Hanya fitur Video Grid yang disediakan; fitur Kie.ai (generate lagu, key, library) belum ada di versi Android.
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const QUAD = ['kiri atas', 'kanan atas', 'kiri bawah', 'kanan bawah'];
const OUT_DIR = 'poncomodslagu';
const UNSUPPORTED = () => Promise.reject(new Error('Fitur ini belum tersedia di versi Android (hanya Video Grid).'));

// ---- pengaturan awal khusus HP (hanya bila belum pernah disimpan)
try {
  if (!localStorage.getItem('klp.vgrid.v1')) localStorage.setItem('klp.vgrid.v1', JSON.stringify({ par: 1, hw: true, dir: 'Documents/' + OUT_DIR, profile: '720' }));
} catch { /* penyimpanan tidak tersedia */ }

// ---- registri file: path = "mem:<n>:<nama>" -> Blob/File (hidup selama aplikasi terbuka)
const files = new Map(), urls = new Map();
let seq = 0;
const reg = (blob, name) => { const id = `mem:${++seq}:${name}`; files.set(id, blob); return id; };
const getBlob = (p) => {
  const b = files.get(p);
  if (!b && String(p).startsWith('mem:')) throw new Error('File sudah tidak tersedia (aplikasi sempat ditutup). Pilih ulang filenya.');
  return b || null;
};
const objUrl = (p) => { let u = urls.get(p); if (!u) { u = URL.createObjectURL(getBlob(p)); urls.set(p, u); } return u; };
window.__ponco = { blob: getBlob, url: (p) => (files.has(p) ? objUrl(p) : null) };
const baseName = (id) => String(id).split(':').slice(2).join(':');
const stripExt = (n) => n.replace(/\.[^.]+$/, '');

function pickFiles(accept, multiple) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; inp.multiple = !!multiple; inp.style.display = 'none';
    inp.onchange = () => { const l = [...inp.files]; inp.remove(); resolve(l); };
    inp.oncancel = () => { inp.remove(); resolve([]); };
    document.body.appendChild(inp); inp.click();
  });
}

async function audioDuration(file) {
  const meta = await new Promise((res) => {
    const a = new Audio(), u = URL.createObjectURL(file);
    const done = (v) => { URL.revokeObjectURL(u); a.src = ''; res(v); };
    a.preload = 'metadata'; a.onloadedmetadata = () => done(a.duration); a.onerror = () => done(0);
    setTimeout(() => done(0), 8000); a.src = u;
  });
  if (Number.isFinite(meta) && meta > 0) return meta;
  try {   // format yang durasinya tidak terbaca dari metadata: decode sebentar
    const ctx = new OfflineAudioContext(1, 44100, 44100);
    return (await ctx.decodeAudioData(await file.arrayBuffer())).duration;
  } catch { return 0; }
}

// ---- pecah gambar 2x2 -> 4 gambar (kiri atas, kanan atas, kiri bawah, kanan bawah)
let imgCb = null;
async function splitQuad(file, name) {
  const bmp = await createImageBitmap(file);
  const w = Math.floor(bmp.width / 2), h = Math.floor(bmp.height / 2), base = stripExt(name), out = [];
  for (let q = 0; q < 4; q++) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, (q % 2) * w, Math.floor(q / 2) * h, w, h, 0, 0, w, h);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
    cv.width = cv.height = 0;
    if (!blob) throw new Error('Gambar tidak bisa dipecah');
    const path = reg(blob, `${base} · ${QUAD[q]}.jpg`);
    out.push({ path, name: `${base} · ${QUAD[q]}`, url: objUrl(path), quad: true });
  }
  bmp.close();
  return out;
}

// ---- keluaran: MP4 ditulis per potongan ke Documents/poncomodslagu (cadangan: cache, lalu dibagikan lewat lembar Share)
const outs = new Map(), finished = new Map();
let outSeq = 0;
const toB64 = (u8) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(new Blob([u8])); });
const exists = async (path, directory) => { try { await Filesystem.stat({ path, directory }); return true; } catch { return false; } };

let progCb = null;
const emit = (d) => { try { progCb && progCb(d); } catch { /* abaikan */ } };

window.composer = {
  // ---- Kie.ai & Library: belum ada di Android
  listKeys: async () => [], addKey: UNSUPPORTED, removeKey: UNSUPPORTED, activateKey: UNSUPPORTED, keyCredits: UNSUPPORTED,
  kieRequest: UNSUPPORTED, uploadAudio: UNSUPPORTED, previewFx: UNSUPPORTED, renderSplit: UNSUPPORTED, renderVideo: UNSUPPORTED,
  download: UNSUPPORTED,
  openExternal: async (url) => { if (/^https:\/\//i.test(String(url))) window.open(url, '_blank'); },

  // ---- pemilih file
  pickVideos: async (multi = true) => {
    const l = await pickFiles('video/*', multi);
    return l.map((f) => { const path = reg(f, f.name); return { path, name: f.name, url: objUrl(path) }; });
  },
  mediaUrl: (p) => objUrl(p),   // v10.42: putar lagu lokal dari playlist Video Grid
  pickAudio: async () => {
    const l = await pickFiles('audio/*,.mp3,.wav,.m4a,.flac,.ogg,.opus,.aac', true);
    const out = [], skipped = [];
    for (const f of l) {
      const dur = await audioDuration(f);
      if (!(dur > 0)) { skipped.push(f.name); continue; }
      out.push({ path: reg(f, f.name), name: f.name, title: stripExt(f.name), duration: dur });
    }
    return { files: out, skipped };
  },
  pickImages: async (split = true) => {
    const l = await pickFiles('image/*', true);
    if (!l.length) return { files: [], failed: [] };
    const max = split ? ((window.BD && window.BD.MAX_SOURCES_SPLIT) || 100) : ((window.BD && window.BD.MAX_IMAGES) || 400);
    const picks = l.slice(0, max), res = [], failed = [];
    if (!split) return { files: picks.map((f) => { const path = reg(f, f.name); return { path, name: f.name, url: objUrl(path) }; }), failed };
    for (let i = 0; i < picks.length; i++) {
      imgCb && imgCb({ done: i, total: picks.length });
      try { res.push(...(await splitQuad(picks[i], picks[i].name))); } catch (e) { failed.push(`${picks[i].name}: ${String(e.message || e).slice(0, 100)}`); }
    }
    imgCb && imgCb({ done: picks.length, total: picks.length });
    return { files: res, failed };
  },
  splitImages: async (paths) => {
    const list = (Array.isArray(paths) ? paths : []).filter((p) => files.has(p)), results = [], failed = [];
    for (let i = 0; i < list.length; i++) {
      imgCb && imgCb({ done: i, total: list.length });
      try { results.push({ src: list[i], files: await splitQuad(files.get(list[i]), baseName(list[i])) }); } catch (e) { failed.push(`${baseName(list[i])}: ${String(e.message || e).slice(0, 100)}`); }
    }
    imgCb && imgCb({ done: list.length, total: list.length });
    return { results, failed };
  },
  onImageProgress: (cb) => { imgCb = cb; },
  pickDir: async () => 'Documents/' + OUT_DIR,   // HP tidak punya dialog folder: selalu Documents/poncomodslagu
  detectGpu: async () => ({ engine: null, label: null, cores: navigator.hardwareConcurrency || 4 }),

  // ---- render
  prepareSongs: async (songs) => {
    const out = [];
    for (let i = 0; i < songs.length; i++) {
      if (songs[i].path) { out.push(songs[i].path); continue; }
      emit({ phase: `Mengunduh lagu ${i + 1}/${songs.length}…`, pct: 0 });
      const r = await fetch(songs[i].url);
      if (!r.ok) throw new Error(`Gagal mengunduh lagu: HTTP ${r.status}`);
      out.push(reg(await r.blob(), `lagu${i}.audio`));
    }
    return out;
  },
  prepareCleanup: async () => true,
  cancelRender: async () => true,
  onRenderProgress: (cb) => { progCb = cb; },

  outOpen: async ({ name }) => {
    const safe = String(name || 'video').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
    let file = `${OUT_DIR}/${safe}.mp4`;
    for (let i = 1; i < 100 && (await exists(file, Directory.Documents)); i++) file = `${OUT_DIR}/${safe} (${i}).mp4`;
    const id = ++outSeq;
    outs.set(id, { file, dir: Directory.Documents, started: false });
    return { id, path: `Documents/${file}` };
  },
  outChunk: async (id, chunk) => {
    const o = outs.get(id); if (!o) throw new Error('Berkas keluaran tidak terbuka.');
    const data = await toB64(chunk);
    if (!o.started) {
      try { await Filesystem.writeFile({ path: o.file, directory: o.dir, data, recursive: true }); }
      catch { o.dir = Directory.Cache; await Filesystem.writeFile({ path: o.file, directory: o.dir, data, recursive: true }); }   // Documents ditolak -> cache; hasil dibagikan lewat Share
      o.started = true;
    } else await Filesystem.appendFile({ path: o.file, directory: o.dir, data });
    return true;
  },
  outClose: async (id, keep) => {
    const o = outs.get(id); if (!o) return false;
    outs.delete(id);
    if (keep) finished.set(`Documents/${o.file}`, o);
    else { try { await Filesystem.deleteFile({ path: o.file, directory: o.dir }); } catch { /* belum ada */ } }
    return true;
  },
  removeFile: async (p) => {
    const o = finished.get(p); if (!o) return true;
    try { await Filesystem.deleteFile({ path: o.file, directory: o.dir }); } catch { /* sudah hilang */ }
    finished.delete(p); return true;
  },
  // dipanggil renderer setelah render selesai: buka lembar Share supaya video bisa disimpan ke galeri / Files / dikirim
  revealFile: async (p) => {
    const o = finished.get(p); if (!o) return;
    try {
      const { uri } = await Filesystem.getUri({ path: o.file, directory: o.dir });
      await Share.share({ title: 'Video poncomodslagu', files: [uri], dialogTitle: 'Simpan / bagikan video' });
    } catch { /* pengguna menutup lembar Share */ }
  }
};
