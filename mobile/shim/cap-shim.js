// Pengganti preload.js + main.js (Electron) untuk Android: mengisi window.composer memakai API web + plugin Capacitor.
// Hanya fitur Video Grid yang disediakan; fitur Kie.ai (generate lagu, key, library) belum ada di versi Android.
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const QUAD = ['kiri atas', 'kanan atas', 'kiri bawah', 'kanan bawah'];
const OUT_DIR = 'poncomodslagu';
const UNSUPPORTED = () => Promise.reject(new Error('Fitur ini belum tersedia di versi Android (hanya Video Grid).'));

// ---- pengaturan awal khusus HP (hanya bila belum pernah disimpan)
try {
  if (!localStorage.getItem('klp.vgrid.v1')) localStorage.setItem('klp.vgrid.v1', JSON.stringify({ par: 1, hw: true, dir: 'Movies/' + OUT_DIR, profile: '720' }));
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

// Banner hasil penyimpanan yang tidak bisa terlewat (toast biasa terlalu singkat)
function saveBanner(html, warn) {
  try {
    document.getElementById('ponco-save-banner')?.remove();
    const d = document.createElement('div');
    d.id = 'ponco-save-banner';
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:99998;padding:12px 14px;border-radius:12px;font:13px/1.4 system-ui,sans-serif;color:#fff;background:#141416;border:1px solid ' + (warn ? '#ff6b5b' : '#C9A24B');
    d.innerHTML = html + '<div style="margin-top:8px;text-align:right"><button style="border:0;background:transparent;color:#E6C77A;font-weight:800;font-size:13px">TUTUP</button></div>';
    d.querySelector('button').onclick = () => d.remove();
    document.body.appendChild(d);
  } catch { /* abaikan */ }
}
const fmtMB = (n) => (n / 1048576).toFixed(1) + ' MB';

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
  // Android tidak punya dialog folder bawaan di sini: tampilkan pilihan lokasi umum (Download, Documents, Movies, ...), hasil masuk ke subfolder poncomodslagu
  pickDir: () => new Promise((resolve) => {
    const roots = [['Movies', 'Movies (Video)'], ['DCIM', 'DCIM (Galeri)']];
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px';
    const card = document.createElement('div');
    card.style.cssText = 'background:#141416;border:1px solid #C9A24B;border-radius:14px;padding:16px;width:100%;max-width:360px;color:#fff;font:14px system-ui,sans-serif';
    card.innerHTML = '<div style="font-weight:800;margin-bottom:4px">Simpan video ke…</div><div style="opacity:.7;font-size:12px;margin-bottom:12px">Video masuk ke subfolder <b>' + OUT_DIR + '</b> di lokasi yang dipilih.</div>';
    const done = (v) => { ov.remove(); resolve(v); };
    for (const [root, label] of roots) {
      const b = document.createElement('button');
      b.textContent = label + '/' + OUT_DIR;
      b.style.cssText = 'display:block;width:100%;text-align:left;margin:6px 0;padding:12px;border-radius:10px;border:1px solid #C9A24B;background:transparent;color:#E6C77A;font-weight:700;font-size:14px';
      b.onclick = () => done(root + '/' + OUT_DIR);
      card.appendChild(b);
    }
    const c = document.createElement('button');
    c.textContent = 'Batal';
    c.style.cssText = 'display:block;width:100%;margin-top:8px;padding:10px;border:0;background:transparent;color:#aaa';
    c.onclick = () => done(null);
    card.appendChild(c); ov.appendChild(card); document.body.appendChild(ov);
  }),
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

  outOpen: async ({ name, dir }) => {
    const safe = String(name || 'video').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'video';
    const target = String(dir || 'Documents/' + OUT_DIR).replace(/^\/+|\/+$/g, '');
    const root = target.split('/')[0];
    const isDocs = root === 'Documents';
    const base = isDocs ? (target.split('/').slice(1).join('/') || OUT_DIR) : target;   // Documents: relatif ke Directory.Documents; lainnya: relatif ke penyimpanan utama
    const where = isDocs ? Directory.Documents : Directory.ExternalStorage;
    let file = `${base}/${safe}.mp4`;
    for (let i = 1; i < 100 && (await exists(file, where)); i++) file = `${base}/${safe} (${i}).mp4`;
    try { const pm = await Filesystem.checkPermissions(); if (pm.publicStorage !== 'granted') await Filesystem.requestPermissions(); } catch { /* izin tidak berlaku di versi Android ini */ }
    const id = ++outSeq;
    const shown = isDocs ? `Documents/${file}` : file;
    outs.set(id, { file, dir: where, started: false, shown });
    return { id, path: shown };
  },
  outChunk: async (id, chunk) => {
    const o = outs.get(id); if (!o) throw new Error('Berkas keluaran tidak terbuka.');
    const data = await toB64(chunk);
    if (!o.started) {
      try { await Filesystem.writeFile({ path: o.file, directory: o.dir, data, recursive: true }); }
      catch (e1) {   // lokasi ditolak -> cache; hasil dibagikan lewat Share
        o.fallback = String((e1 && e1.message) || e1).slice(0, 120);
        o.dir = Directory.Cache; await Filesystem.writeFile({ path: o.file, directory: o.dir, data, recursive: true });
      }
      o.started = true;
    } else await Filesystem.appendFile({ path: o.file, directory: o.dir, data });
    return true;
  },
  outClose: async (id, keep) => {
    const o = outs.get(id); if (!o) return false;
    outs.delete(id);
    if (keep) {
      let size = 0;
      try { size = Number((await Filesystem.stat({ path: o.file, directory: o.dir })).size) || 0; } catch { /* tidak terbaca */ }
      if (!size) { saveBanner('⚠ <b>Video TIDAK tersimpan</b>: file hasil tidak ditemukan / kosong setelah ditulis. Cek ruang penyimpanan HP lalu ulangi.', true); throw new Error('File hasil kosong / tidak ditemukan setelah ditulis.'); }
      if (o.fallback) {
        o.shown = 'Cache aplikasi (BUKAN di ' + o.shown.replace(/\/[^/]*$/, '') + ')';
        saveBanner('⚠ Android <b>menolak</b> menulis ke folder pilihanmu (' + o.fallback + '). Video (' + fmtMB(size) + ') hanya ada di cache aplikasi. Di lembar <b>Bagikan</b> yang muncul, pilih <b>Simpan ke Files</b> / Galeri supaya tidak hilang.', true);
      } else {
        saveBanner('✅ Tersimpan <b>' + fmtMB(size) + '</b><br>Di aplikasi Files: <b>Penyimpanan internal → ' + o.file.replace(/\//g, ' → ') + '</b>');
      }
      finished.set(o.shown, o);
    } else { try { await Filesystem.deleteFile({ path: o.file, directory: o.dir }); } catch { /* belum ada */ } }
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
