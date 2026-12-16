// Membaca link Spotify (tanpa akun / API key) menjadi daftar judul + artis. Audio TIDAK diambil dari Spotify (DRM);
// tiap judul nanti dicocokkan ke YouTube lewat fitur YouTube MP3. Parser berbasis halaman embed publik — bila Spotify mengubah
// formatnya, parser jatuh ke tag og: (nama saja) dan aplikasi mengalihkan ke pencarian YouTube.
const PATH_RE = /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(track|album|playlist|artist)\/([A-Za-z0-9]{10,30})\/?$/;

function parseLink(u) {
  try {
    const x = new URL(String(u).trim());
    if (x.protocol !== 'https:' || x.hostname !== 'open.spotify.com') return null;
    const m = PATH_RE.exec(x.pathname);
    return m ? { kind: m[1], id: m[2] } : null;
  } catch { return null; }
}
const decode = (s) => String(s).replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function meta(html, prop) {
  const a = new RegExp(`<meta[^>]+(?:property|name)="${prop}"[^>]+content="([^"]*)"`, 'i').exec(html);
  const b = a || new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${prop}"`, 'i').exec(html);
  return b ? decode(b[1]).trim() : '';
}
function walk(o, out, seen) {
  if (!o || typeof o !== 'object') return;
  if (Array.isArray(o)) { o.forEach(x => walk(x, out, seen)); return; }
  const uri = typeof o.uri === 'string' ? o.uri : '';
  if (/^spotify:track:/.test(uri) && !seen.has(uri)) {
    const title = String(o.title || o.name || '').trim();
    if (title) {
      seen.add(uri);
      const artist = String(o.subtitle || (Array.isArray(o.artists) ? o.artists.map(a => a?.name).filter(Boolean).join(', ') : '') || '').replace(/ /g, ' ').trim();
      const ms = Number(o.duration ?? o.durationMs ?? o.duration_ms ?? 0);
      out.push({ title, artist, duration: ms > 0 ? Math.round(ms > 10000 ? ms / 1000 : ms) : 0 });
    }
  }
  for (const v of Object.values(o)) walk(v, out, seen);
}
function parsePage(html, kind) {
  let name = '', tracks = [];
  const m = /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (m) {
    try {
      const j = JSON.parse(m[1]);
      const ent = j?.props?.pageProps?.state?.data?.entity;
      name = String(ent?.name || ent?.title || '');
      walk(j, tracks, new Set());
    } catch { /* format berubah: pakai tag og: */ }
  }
  const ogTitle = meta(html, 'og:title');
  if (!name) name = ogTitle;
  if (!tracks.length && kind === 'track' && ogTitle) {
    tracks.push({ title: ogTitle, artist: meta(html, 'og:description').split(' · ')[0].trim(), duration: 0 });
  }
  return { name: name.replace(/\s*\|\s*Spotify$/i, '').trim(), tracks: tracks.slice(0, 200) };
}

// Pilih video YouTube yang paling mungkin rekaman aslinya (hindari live / cover / karaoke bila tidak diminta; dekat durasi bila diketahui)
const BAD = /\b(live|cover|karaoke|remix|instrumental|reaction|nightcore|slowed|sped up|8d|lirik|lyrics?)\b/i;
function pickMatch(results, want) {
  const wanted = `${want.title || ''} ${want.artist || ''}`;
  let c = (results || []).filter(r => !BAD.test(r.title) || BAD.test(wanted));
  if (!c.length) c = results || [];
  if (want.duration > 0) {
    const near = c.filter(r => r.duration > 0 && Math.abs(r.duration - want.duration) <= 15);
    if (near.length) return near[0];
  }
  return c[0] || null;
}

// Mode "master asli" (dari gambar): durasi WAJIB <= maxSec (default 15 menit, buang kompilasi / mix / album penuh),
// judul harus mirip kata kunci, bukan live / cover / karaoke / remix (kecuali diminta), lalu pilih yang PALING BANYAK DITONTON.
const tokens = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 2);
function pickMaster(results, { query, maxSec } = {}) {
  const lim = maxSec > 0 ? maxSec : 900;
  let c = (results || []).filter(r => r.duration > 0 && r.duration <= lim);
  if (!c.length) return null;
  const nb = c.filter(r => !BAD.test(r.title) || BAD.test(query || ''));
  if (nb.length) c = nb;
  const q = tokens(query);
  if (q.length) {
    const ratio = (r) => { const have = new Set(tokens(`${r.title} ${r.by || ''}`)); return q.filter(w => have.has(w)).length / q.length; };
    const scored = c.map(r => ({ r, k: ratio(r) })), top = Math.max(...scored.map(x => x.k));
    const rel = scored.filter(x => x.k >= 0.6).map(x => x.r);
    c = rel.length ? rel : scored.filter(x => x.k === top).map(x => x.r);
  }
  return [...c].sort((a, b) => (b.views || 0) - (a.views || 0))[0] || null;   // urutan sama = urutan relevansi YouTube
}
module.exports = { parseLink, parsePage, pickMatch, pickMaster };
