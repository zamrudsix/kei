/* kampunglaguponco — renderer */
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MODELS = { V6: 'V6', V6_MINI: 'V6 Mini', V6_WILD: 'V6 Wild' };
const VARIETY = ['0 · Minimal', '1 · Normal', '2 · Tinggi', '3 · Ekstra', '4 · Maksimal'];
const STORE = 'klp.library.v1';
const nf = new Intl.NumberFormat('id-ID');

/* ---------------- state ---------------- */
let type = 'vocal', gender = 'm', lyricTab = 1;
let library = loadLibrary();
let filter = 'all', query = '';
let selectedId = null, playingId = null;
let keys = [];            // [{id,hint,active}]
let credits = {};         // id -> {loading, value, error}
let busy = false;

function loadLibrary() { try { const v = JSON.parse(localStorage.getItem(STORE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function saveLibrary() { try { localStorage.setItem(STORE, JSON.stringify(library)); } catch { /* penyimpanan penuh */ } }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------------- util ---------------- */
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2200);
}
function fmtTime(sec) { if (!Number.isFinite(sec)) return '0:00'; const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function ago(ts) {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'baru saja'; if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`; return `${Math.floor(s / 86400)} hari lalu`;
}
function coverStyle(t) { // gradien emas/hangat deterministik per judul
  let h = 0; for (const c of t.title || '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const a = 28 + (h % 30), b = 38 + ((h >> 3) % 24);
  return `background:linear-gradient(135deg,hsl(${a} 85% 62%),hsl(${b + 10} 70% 38%))`;
}
function coverHtml(t, extra = '') {
  return t.image
    ? `<div class="cover ${extra}"><img src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`
    : `<div class="cover ${extra}" style="${coverStyle(t)}">${icon('note')}</div>`;
}
function fileName(t) { return `${(t.title || 'music').replace(/[^a-z0-9-_ ]/gi, '').trim() || 'music'}.mp3`; }

/* ---------------- logo kustom (opsional) ---------------- */
{ const img = new Image(); img.onload = () => { const m = $('brandMark'); m.innerHTML = ''; m.append(img); }; img.alt = 'logo'; img.src = 'assets/logo.png'; }

/* ====================================================
   API KEY & KREDIT (sinkron online)
   ==================================================== */
const COST_PER_SONG = 6, SONGS = 2, JOB_COST = COST_PER_SONG * SONGS;   // 1 lagu = 6 kredit → 2 lagu = 12
const activeKey = () => keys.find(k => k.active) || null;
const keyNo = (id) => keys.findIndex(k => k.id === id) + 1;
const creditOf = (id) => Number.isFinite(credits[id]?.value) ? credits[id].value : null;
const totalCredits = () => keys.reduce((s, k) => s + (creditOf(k.id) || 0), 0);   // saldo gabungan semua key
let lastSync = 0;

// Pilih key untuk 1x generate (2 lagu = 12 kredit): key pilihan dulu, kalau saldo kurang pindah ke key lain yang cukup.
function chooseKey() {
  const pref = activeKey();
  const ordered = [pref, ...keys.filter(k => k !== pref)].filter(Boolean);
  const enough = ordered.find(k => (creditOf(k.id) ?? -1) >= JOB_COST);
  if (enough) return { key: enough };
  const unknown = ordered.find(k => creditOf(k.id) === null);   // saldo belum diketahui → biar server yang menilai
  if (unknown) return { key: unknown };
  const best = [...ordered].sort((x, y) => creditOf(y.id) - creditOf(x.id))[0];
  return { key: null, best };
}

function renderKeyUI() {
  const known = keys.some(k => creditOf(k.id) !== null);
  const sel = chooseKey().key;
  $('creditDot').className = 'dot ' + (!keys.length ? '' : known ? 'ok' : keys.every(k => credits[k.id]?.error) ? 'err' : '');
  $('creditMain').textContent = !keys.length ? 'Belum ada API key' : known ? `${nf.format(totalCredits())} kredit` : 'menyinkronkan…';
  $('creditSub').textContent = !keys.length ? 'Klik untuk menambahkan' : `${keys.length} kunci · sinkron otomatis`;
  $('keyPill').textContent = !keys.length ? 'Belum ada API key' : sel ? `API #${keyNo(sel.id)}${creditOf(sel.id) !== null ? ` · ${nf.format(creditOf(sel.id))} kredit` : ''}` : 'Kredit tidak cukup';
  $('genKey').textContent = sel ? `${JOB_COST} kredit · API #${keyNo(sel.id)}` : `${JOB_COST} kredit`;
  renderKeyList();
}
function renderKeyList() {
  const anyLoading = keys.some(k => credits[k.id]?.loading);
  $('totalCredits').textContent = !keys.length ? '—' : `${nf.format(totalCredits())} kredit`;
  $('syncStamp').innerHTML = !keys.length ? '' : anyLoading ? '<span class="spinner"></span> menyinkronkan…' : lastSync ? `Tersinkron otomatis · ${new Date(lastSync).toLocaleTimeString('id-ID')}` : '';
  $('keyList').innerHTML = keys.length ? keys.map((k, i) => {
    const v = creditOf(k.id), c = credits[k.id];
    const cr = v !== null ? `${nf.format(v)} <small>kredit · ${Math.floor(v / JOB_COST)}× generate</small>`
      : c?.error ? `<span class="key-credit err" title="${esc(c.error)}">Gagal cek</span>` : `<span class="spinner"></span>`;
    return `<div class="key-row ${k.active ? 'active' : ''}" data-id="${k.id}">
      <div class="key-no">#${i + 1}</div>
      <div class="key-info"><b>API #${i + 1} ${k.active ? '<span class="badge wait">Utama</span>' : ''}</b><code>${esc(k.hint)}</code></div>
      <div class="key-credit">${cr}</div>
      <div class="key-actions">
        ${k.active ? '' : `<button class="small-btn" data-kact="use">Jadikan utama</button>`}
        <button class="small-btn danger" data-kact="del" title="Hapus key">${icon('trash', 'xs')}</button>
      </div></div>`;
  }).join('') : `<div class="hint" style="margin:0">Belum ada key. Tambahkan API key Kie.ai di bawah.</div>`;
}
async function fetchCredit(id) {
  credits[id] = { value: credits[id]?.value, loading: true }; renderKeyUI();
  try { credits[id] = { value: await window.composer.keyCredits(id) }; }
  catch (e) { credits[id] = { value: credits[id]?.value, error: e.message || 'Gagal' }; }
  renderKeyUI();
}
async function refreshKeys(syncCredits = true) {
  try { keys = await window.composer.listKeys(); } catch { keys = []; }
  Object.keys(credits).forEach(id => { if (!keys.some(k => k.id === id)) delete credits[id]; });
  renderKeyUI();
  if (syncCredits) { await Promise.all(keys.map(k => fetchCredit(k.id))); lastSync = Date.now(); renderKeyUI(); }
}
// sinkron otomatis: tanpa perlu menekan tombol apa pun
async function autoSync(minGapMs = 0) { if (Date.now() - lastSync < minGapMs) return; await refreshKeys(true); }
function bumpCredit(id, delta) { const c = credits[id]; if (c && Number.isFinite(c.value)) { c.value = Math.max(0, c.value + delta); renderKeyUI(); } }

function openSettings() { $('settingsModal').classList.remove('hidden'); setMsg(''); $('apiKey').value = ''; $('apiKey').focus(); refreshKeys(true); }
function closeSettings() { $('settingsModal').classList.add('hidden'); }
function setMsg(t, err) { const m = $('settingsMessage'); m.textContent = t; m.classList.toggle('err', !!err); }
$('creditCard').onclick = openSettings; $('navSettings').onclick = openSettings; $('closeSettings').onclick = closeSettings;
$('settingsModal').addEventListener('click', e => { if (e.target === $('settingsModal')) closeSettings(); });
$('addKey').onclick = async () => {
  const v = $('apiKey').value.trim();
  if (!v) return setMsg('Masukkan API key terlebih dahulu.', true);
  const before = totalCredits();
  try {
    await window.composer.addKey(v); $('apiKey').value = ''; setMsg('Key ditambahkan. Mengambil saldo…');
    await refreshKeys(true);
    const added = totalCredits() - before;
    setMsg(`Tersimpan. Saldo +${nf.format(added)} → total sekarang ${nf.format(totalCredits())} kredit.`);
  } catch (e) { setMsg(e.message, true); }
};
$('apiKey').addEventListener('keydown', e => { if (e.key === 'Enter') $('addKey').click(); });
$('keyList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-kact]'); if (!b) return;
  const id = b.closest('.key-row').dataset.id;
  if (b.dataset.kact === 'use') { await window.composer.activateKey(id); await refreshKeys(false); toast(`API #${keyNo(id)} dijadikan utama`); }
  else if (confirm(`Hapus API #${keyNo(id)} dari komputer ini?`)) { await window.composer.removeKey(id); await refreshKeys(false); lastSync = Date.now(); renderKeyUI(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSettings(); });

/* ====================================================
   FORM
   ==================================================== */
function updateDots() {
  $('dot1').classList.toggle('on', !!$('lyrics1').value.trim());
  $('dot2').classList.toggle('on', !!$('lyrics2').value.trim());
  $('lyricCount').textContent = $('lyrics' + lyricTab).value.length;
  $('styleCount').textContent = $('style').value.length;
}
function setTab(n) {
  lyricTab = n;
  document.querySelectorAll('#lyricTabs .tab').forEach(b => b.classList.toggle('active', Number(b.dataset.tab) === n));
  $('lyrics1').classList.toggle('hidden', n !== 1); $('lyrics2').classList.toggle('hidden', n !== 2);
  updateDots();
}
document.querySelectorAll('#lyricTabs .tab').forEach(b => b.onclick = () => setTab(Number(b.dataset.tab)));
['lyrics1', 'lyrics2', 'style'].forEach(id => $(id).addEventListener('input', updateDots));

function setType(t) {
  type = t;
  document.querySelectorAll('#typeSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.type === t));
  $('vocalOptions').classList.toggle('hidden', t === 'instrumental');
  $('lyricsGroup').classList.toggle('hidden', t === 'instrumental');
}
document.querySelectorAll('#typeSwitch button').forEach(b => b.onclick = () => setType(b.dataset.type));
function setGender(g) { gender = g; document.querySelectorAll('#genderSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.gender === g)); }
document.querySelectorAll('#genderSwitch button').forEach(b => b.onclick = () => setGender(b.dataset.gender));
$('variety').oninput = () => { $('varietyValue').textContent = VARIETY[Number($('variety').value)]; };

async function copyOf(el, btn) {
  if (!el.value) return;
  await navigator.clipboard.writeText(el.value);
  const s = btn.querySelector('span'); s.textContent = 'Tersalin'; setTimeout(() => s.textContent = 'Salin', 1200);
}
$('copyLyrics').onclick = () => copyOf($('lyrics' + lyricTab), $('copyLyrics'));
$('copyStyle').onclick = () => copyOf($('style'), $('copyStyle'));
$('clearLyrics').onclick = () => { $('lyrics' + lyricTab).value = ''; updateDots(); };
$('clearStyle').onclick = () => { $('style').value = ''; updateDots(); };
$('resetBtn').onclick = () => { ['title', 'lyrics1', 'lyrics2', 'style', 'negative'].forEach(id => $(id).value = ''); hideError(); setTab(1); updateDots(); };

function showError(message) { const b = $('errorBox'); b.innerHTML = icon('alert', 'sm'); const s = document.createElement('span'); s.textContent = message; b.append(s); b.classList.remove('hidden'); }
function hideError() { $('errorBox').classList.add('hidden'); }

/* ====================================================
   KIE.AI
   ==================================================== */
function parseTracks(record) {
  let parsed = record?.data?.response?.data || record?.data?.data || record?.response?.data || [];
  if (typeof record?.data?.resultJson === 'string') { try { const j = JSON.parse(record.data.resultJson); parsed = j?.data?.response?.data || j?.data || j?.resultUrls || parsed; } catch { /* abaikan */ } }
  if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch { parsed = []; } }
  if (!Array.isArray(parsed) && parsed && typeof parsed === 'object') parsed = parsed.data || parsed.resultUrls || [];
  if (Array.isArray(parsed) && parsed.length && typeof parsed[0] === 'string') parsed = parsed.map((url, i) => ({ audio_url: url, title: `Track ${i + 1}` }));
  return Array.isArray(parsed) ? parsed.filter(x => x && (x.audio_url || x.stream_audio_url)) : [];
}
async function createTask(p, item, keyId) {
  const input = { custom_mode: true, instrumental: p.instrumental, model: p.model, title: item.title.slice(0, 80), style: p.style, variety: p.variety };
  if (!p.instrumental) { input.lyrics = item.lyrics; input.vocal_gender = p.gender; }
  if (p.negative) input.negative_tags = p.negative;
  const res = await window.composer.kieRequest({ keyId, endpoint: '/api/v1/jobs/createTask', method: 'POST', body: { model: 'ai-music-api/generate', input } });
  const taskId = res?.data?.taskId;
  if (!taskId) throw new Error(res?.msg || 'Kie.ai tidak mengembalikan Task ID.');
  return taskId;
}
async function pollItem(item, onState) {
  const start = Date.now();
  while (Date.now() - start < 12 * 60 * 1000) {
    await sleep(4000);
    const info = await window.composer.kieRequest({ keyId: item.keyId, endpoint: `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(item.taskId)}` });
    const state = info?.data?.state;
    onState?.(state || 'memproses');
    if (state === 'success') {
      const t = parseTracks(info)[0];
      if (!t) throw new Error('Selesai, tetapi URL audio tidak ditemukan di respons API.');
      return t;
    }
    if (state === 'fail') throw new Error(info.data.failMsg || 'Generasi gagal diproses.');
  }
  throw new Error('Belum selesai setelah 12 menit. Cek task di dashboard Kie.ai.');
}
const STATE_ID = { waiting: 'menunggu', queuing: 'antre', generating: 'membuat', success: 'selesai', fail: 'gagal' };
async function runItem(item, p, slot) {
  const setState = (t) => { const el = $(`task${slot}State`); if (el) el.textContent = STATE_ID[t] || t; };
  try {
    setState('mengirim…');
    item.taskId = await createTask(p, item, item.keyId);
    bumpCredit(item.keyId, -COST_PER_SONG);
    $(`task${slot}Id`).textContent = item.taskId; saveLibrary();
    const t = await pollItem(item, setState);
    Object.assign(item, { status: 'success', url: t.audio_url || t.stream_audio_url, image: t.image_url || t.imageUrl || t.cover || '', duration: t.duration || 0 });
    setState('selesai');
  } catch (e) { Object.assign(item, { status: 'fail', error: e.message || 'Gagal' }); setState('gagal'); throw e; }
  finally { saveLibrary(); renderLibrary(); if (selectedId === item.id) renderDetail(); }
}

async function generate() {
  if (busy) return;
  hideError();
  const instrumental = type === 'instrumental';
  const p = {
    instrumental, gender, model: $('model').value, variety: Number($('variety').value),
    title: $('title').value.trim(), style: $('style').value.trim(), negative: $('negative').value.trim(),
    lyrics: [$('lyrics1').value.trim(), $('lyrics2').value.trim()]
  };
  if (!p.title) return showError('Masukkan judul terlebih dahulu.');
  if (!p.style) return showError('Style utama wajib diisi.');
  if (!instrumental) {
    if (!p.lyrics[0]) { setTab(1); return showError('Lirik Lagu 1 wajib diisi.'); }
    if (!p.lyrics[1]) { setTab(2); return showError('Lirik Lagu 2 wajib diisi — satu kali generate menghasilkan 2 lagu dengan lirik berbeda.'); }
    if (p.lyrics[0].toLowerCase() === p.lyrics[1].toLowerCase()) return showError('Lirik Lagu 1 dan Lagu 2 sama. Masukkan lirik yang berbeda.');
  }
  if (!keys.length) { showError('Tambahkan API key Kie.ai terlebih dahulu.'); return openSettings(); }

  busy = true; $('generateBtn').disabled = true; $('genKey').textContent = 'cek saldo…';
  await refreshKeys(true);                      // saldo terbaru langsung dari server Kie.ai
  const pick = chooseKey();
  if (!pick.key) {
    busy = false; $('generateBtn').disabled = false; renderKeyUI();
    const b = pick.best;
    return showError(`Kredit tidak cukup. 2 lagu = ${JOB_COST} kredit (${COST_PER_SONG} per lagu) dan memakai 1 key. Saldo tertinggi: API #${keyNo(b.id)} = ${nf.format(creditOf(b.id))} kredit. Total semua key ${nf.format(totalCredits())} kredit.`);
  }
  const key = pick.key;
  const items = [1, 2].map(n => ({
    id: uid(), title: `${p.title} - Lagu ${n}`, style: p.style, lyrics: instrumental ? '' : p.lyrics[n - 1], model: p.model,
    instrumental, gender, status: 'pending', createdAt: Date.now(), keyId: key.id, keyNo: keyNo(key.id), liked: false
  }));
  library.unshift(items[0], items[1]); saveLibrary();
  filter = 'all'; query = ''; $('search').value = ''; syncFilterUI();
  selectedId = items[0].id; renderLibrary(); renderDetail();
  ['1', '2'].forEach(n => { $(`task${n}Id`).textContent = '—'; $(`task${n}State`).textContent = 'menunggu…'; });
  $('taskBox').classList.remove('hidden');

  // satu klik → 2 lagu, keduanya berjalan paralel dengan key yang sama
  const out = await Promise.allSettled(items.map((it, i) => runItem(it, p, i + 1)));
  const fails = out.map((r, i) => r.status === 'rejected' ? `Lagu ${i + 1}: ${r.reason?.message || 'gagal'}` : null).filter(Boolean);
  if (fails.length) showError(fails.join('\n'));
  else toast('2 lagu selesai dibuat');
  $('taskBox').classList.add('hidden');
  busy = false; $('generateBtn').disabled = false; renderKeyUI();
  autoSync();
}
$('generateBtn').onclick = generate;
document.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Enter') generate(); });

// lanjutkan task yang terputus saat aplikasi ditutup
async function resumePending() {
  for (const it of library.filter(x => x.status === 'pending')) {
    if (!it.taskId) { it.status = 'fail'; it.error = 'Terputus sebelum task dikirim.'; continue; }
    if (!keys.some(k => k.id === it.keyId)) it.keyId = activeKey()?.id;
    pollItem(it).then(t => Object.assign(it, { status: 'success', url: t.audio_url || t.stream_audio_url, image: t.image_url || t.imageUrl || '', duration: t.duration || 0 }))
      .catch(e => Object.assign(it, { status: 'fail', error: e.message }))
      .finally(() => { saveLibrary(); renderLibrary(); if (selectedId === it.id) renderDetail(); });
  }
  saveLibrary(); renderLibrary();
}

/* ====================================================
   LIBRARY
   ==================================================== */
function visible() {
  const q = query.trim().toLowerCase();
  return library.filter(t => (filter === 'all' || t.liked) && (!q || `${t.title} ${t.style}`.toLowerCase().includes(q)));
}
function badgeStatus(t) {
  return t.status === 'success' ? '<span class="badge ok">Success</span>'
    : t.status === 'fail' ? '<span class="badge fail">Gagal</span>'
    : '<span class="badge wait"><span class="spinner"></span>Proses</span>';
}
function itemHtml(t) {
  const ok = t.status === 'success';
  return `<article class="item ${t.id === selectedId ? 'selected' : ''} ${t.id === playingId ? 'playing' : ''}" data-id="${t.id}">
    ${coverHtml(t)}
    <div class="item-body">
      <div class="item-title" title="${esc(t.title)}">${esc(t.title)}</div>
      <div class="item-sub">${ago(t.createdAt)}${t.duration ? ' · ' + fmtTime(t.duration) : ''}${t.keyNo ? ' · API #' + t.keyNo : ''}</div>
      <div class="badges">${badgeStatus(t)}<span class="badge">${t.instrumental ? 'Instrumental' : 'Vokal'}</span><span class="badge">${esc(MODELS[t.model] || t.model)}</span></div>
      ${t.status === 'fail' ? `<div class="item-err">${esc(t.error || 'Gagal')}</div>` : ''}
      <div class="item-actions">
        <button class="play" data-act="play" ${ok ? '' : 'disabled'}>${playingId === t.id && !$('audio').paused ? 'Jeda' : 'Putar'}</button>
        <button data-act="download" ${ok ? '' : 'disabled'}>Unduh</button>
        <button data-act="redo">Ulang</button>
        <button class="del" data-act="delete">Hapus</button>
      </div>
    </div>
    <button class="like ${t.liked ? 'on' : ''}" data-act="like" title="Sukai">${icon('heart', 'sm')}</button>
  </article>`;
}
function renderLibrary() {
  const items = visible();
  $('libCount').textContent = library.length;
  $('libList').innerHTML = items.length ? items.map(itemHtml).join('') : `
    <div class="empty"><div class="empty-ic">${icon('note', 'lg')}</div>
      <b>${library.length ? 'Tidak ada yang cocok' : 'Library masih kosong'}</b>
      <p>${library.length ? 'Coba kata kunci atau filter lain.' : 'Lagu yang kamu buat tersimpan di sini dan tetap ada saat aplikasi dibuka lagi.'}</p></div>`;
}
function syncFilterUI() { document.querySelectorAll('#filters button').forEach(b => b.classList.toggle('selected', b.dataset.filter === filter)); }
document.querySelectorAll('#filters button').forEach(b => b.onclick = () => { filter = b.dataset.filter; syncFilterUI(); renderLibrary(); });
$('search').oninput = () => { query = $('search').value; renderLibrary(); };
$('clearAll').onclick = () => {
  if (!library.length) return;
  if (!confirm(`Hapus semua ${library.length} lagu dari Library? (File MP3 yang sudah diunduh tidak terhapus)`)) return;
  stopPlayback(); library = []; selectedId = null; saveLibrary(); renderLibrary(); renderDetail();
};

$('libList').addEventListener('click', async (e) => {
  const card = e.target.closest('.item'); if (!card) return;
  const t = library.find(x => x.id === card.dataset.id); if (!t) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'play') return play(t.id);
  if (act === 'download') { try { const r = await window.composer.download(t.url, fileName(t)); if (!r?.canceled) toast('Tersimpan'); } catch (err) { showError(err.message); } return; }
  if (act === 'like') { t.liked = !t.liked; saveLibrary(); renderLibrary(); if (selectedId === t.id) renderDetail(); return; }
  if (act === 'delete') { if (playingId === t.id) stopPlayback(); library = library.filter(x => x.id !== t.id); if (selectedId === t.id) selectedId = null; saveLibrary(); renderLibrary(); renderDetail(); return; }
  if (act === 'redo') return loadIntoForm(t);
  select(t.id);
});
function loadIntoForm(t) {
  setType(t.instrumental ? 'instrumental' : 'vocal'); setGender(t.gender || 'm');
  $('model').value = t.model; $('title').value = t.title.replace(/ - Lagu \d+$/, ''); $('style').value = t.style || '';
  const n = /Lagu 2$/.test(t.title) ? 2 : 1; $('lyrics' + n).value = t.lyrics || ''; setTab(n); updateDots(); hideError();
  toast('Parameter dimuat ke Komposer');
}

/* ---------------- detail ---------------- */
function select(id) { selectedId = id; renderLibrary(); renderDetail(); $('detailPane').classList.add('open'); }
$('detailClose').onclick = () => $('detailPane').classList.remove('open');
function renderDetail() {
  const t = library.find(x => x.id === selectedId);
  $('detailEmpty').classList.toggle('hidden', !!t); $('detailBody').classList.toggle('hidden', !t);
  if (!t) return;
  $('detailBody').innerHTML = `
    <div class="d-head">${coverHtml(t)}
      <div><div class="d-title">${esc(t.title)}</div>
        <div class="d-meta">${badgeStatus(t)}<span class="badge">${t.instrumental ? 'Instrumental' : 'Vokal'}</span><span class="badge">${esc(MODELS[t.model] || t.model)}</span>
        <button class="like ${t.liked ? 'on' : ''}" style="position:static;width:auto;height:auto;padding:2px 6px" data-dact="like">${icon('heart', 'sm')}</button></div></div></div>
    <div class="d-sec"><div class="d-sec-head"><span>Style</span><button class="small-btn" data-dcopy="style">${icon('copy', 'xs')}<span>Salin</span></button></div>
      <div class="d-text style-text">${esc(t.style) || '—'}</div></div>
    ${t.instrumental ? '' : `<div class="d-sec"><div class="d-sec-head"><span>Lirik</span><button class="small-btn" data-dcopy="lyrics">${icon('copy', 'xs')}<span>Salin</span></button></div>
      <div class="d-text">${esc(t.lyrics) || '—'}</div></div>`}
    <div class="d-sec"><div class="d-sec-head"><span>Info</span></div><div class="d-kv">
      <span>Dibuat</span><b>${new Date(t.createdAt).toLocaleString('id-ID')}</b>
      <span>Durasi</span><b>${t.duration ? fmtTime(t.duration) : '—'}</b>
      <span>API key</span><b>${t.keyNo ? '#' + t.keyNo : '—'}</b>
      <span>Task ID</span><code>${esc(t.taskId || '—')}</code></div></div>`;
}
$('detailBody').addEventListener('click', async (e) => {
  const t = library.find(x => x.id === selectedId); if (!t) return;
  const c = e.target.closest('[data-dcopy]');
  if (c) { await navigator.clipboard.writeText(t[c.dataset.dcopy] || ''); toast('Tersalin'); return; }
  if (e.target.closest('[data-dact="like"]')) { t.liked = !t.liked; saveLibrary(); renderLibrary(); renderDetail(); }
});

/* ====================================================
   PLAYER
   ==================================================== */
const audio = $('audio');
const setP = (el, v) => el.style.setProperty('--p', `${v}%`);
function play(id) {
  const t = library.find(x => x.id === id); if (!t?.url) return;
  if (playingId === id) { audio.paused ? audio.play() : audio.pause(); return; }
  playingId = id; selectedId = id; audio.src = t.url; audio.play().catch(e => showError('Tidak bisa memutar: ' + e.message));
  $('player').classList.remove('hidden'); document.body.classList.add('has-player');
  $('pTitle').textContent = t.title; $('pSub').textContent = `${MODELS[t.model] || t.model} · ${t.instrumental ? 'Instrumental' : 'Vokal'}`;
  $('pCover').innerHTML = t.image ? `<img src="${esc(t.image)}" alt="" referrerpolicy="no-referrer">` : icon('note'); if (!t.image) $('pCover').setAttribute('style', coverStyle(t)); else $('pCover').removeAttribute('style');
  renderLibrary(); renderDetail();
}
function stopPlayback() { audio.pause(); audio.removeAttribute('src'); playingId = null; $('player').classList.add('hidden'); document.body.classList.remove('has-player'); renderLibrary(); }
function step(d) {
  const list = visible().filter(t => t.url); if (!list.length) return;
  const i = list.findIndex(t => t.id === playingId); play(list[(i + d + list.length) % list.length].id);
}
audio.addEventListener('play', () => { $('pPlay').innerHTML = icon('pause'); renderLibrary(); });
audio.addEventListener('pause', () => { $('pPlay').innerHTML = icon('play'); renderLibrary(); });
audio.addEventListener('ended', () => step(1));
audio.addEventListener('loadedmetadata', () => { $('pDur').textContent = fmtTime(audio.duration); });
audio.addEventListener('timeupdate', () => {
  const v = audio.duration ? (audio.currentTime / audio.duration) * 1000 : 0;
  if (!seeking) { $('pBar').value = v; setP($('pBar'), v / 10); }
  $('pCur').textContent = fmtTime(audio.currentTime);
});
let seeking = false;
$('pBar').addEventListener('input', () => { seeking = true; setP($('pBar'), $('pBar').value / 10); });
$('pBar').addEventListener('change', () => { if (audio.duration) audio.currentTime = (Number($('pBar').value) / 1000) * audio.duration; seeking = false; });
$('pVol').addEventListener('input', () => { audio.volume = $('pVol').value / 100; setP($('pVol'), $('pVol').value); });
$('pPlay').onclick = () => playingId && (audio.paused ? audio.play() : audio.pause());
$('pPrev').onclick = () => step(-1); $('pNext').onclick = () => step(1); $('pClose').onclick = stopPlayback;
$('pDownload').onclick = async () => { const t = library.find(x => x.id === playingId); if (t) try { await window.composer.download(t.url, fileName(t)); } catch (e) { showError(e.message); } };
audio.volume = 0.8; setP($('pVol'), 80);

/* ====================================================
   INIT
   ==================================================== */
setTab(1); setType('vocal'); updateDots(); renderLibrary(); renderDetail(); renderKeyUI();
(async () => {
  await refreshKeys(true);            // sinkron saldo online saat aplikasi dibuka
  resumePending();
  setInterval(() => { if (!document.hidden && !busy) autoSync(); }, 30000);   // semua key, tiap 30 detik
  window.addEventListener('focus', () => { if (!busy) autoSync(5000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) autoSync(5000); });
  setInterval(renderLibrary, 60000);  // perbarui "x mnt lalu"
})();
