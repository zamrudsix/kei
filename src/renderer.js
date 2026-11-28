/* kampunglaguponco — renderer v1.5 */
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const icon = (name, cls = '') => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MODELS = { V6: 'V6', V6_MINI: 'V6 Mini', V6_WILD: 'V6 Wild' };
const VARIETY = ['0 · Minimal', '1 · Normal', '2 · Tinggi', '3 · Ekstra', '4 · Maksimal'];
const STORE = 'klp.library.v1', DRAFT = 'klp.draft.v1', LIMIT_KEY = 'klp.limit.v1', SRC_KEY = 'klp.source.v1';
const nf = new Intl.NumberFormat('id-ID');
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan penuh */ } }
};

/* Kie.ai menagih 12 kredit PER TASK, dan 1 task menghasilkan 2 versi lagu (A & B). */
const TASK_COST = 12, VERS = ['A', 'B', 'C', 'D'];
const SRC_TTL = 23 * 3600 * 1000, MAX_SRC_SEC = 480, MAX_SRC_BYTES = 60 * 1024 * 1024;

/* ---------------- state ---------------- */
let mode = 'create', type = 'vocal', gender = 'm', plan = 'one', lyricTab = 1;
let library = loadLibrary();
let filter = 'all', query = '';
let selectedId = null, playingId = null;
let keys = [];            // [{id,hint,active}]
let credits = {};         // id -> {loading, value, error}
let busy = false, uploading = false;
let limit = Number(ls.get(LIMIT_KEY, 12));          // batas kredit per klik (0 = tanpa batas)
let source = loadSource();                          // lagu sumber untuk Cover

function loadLibrary() { const v = ls.get(STORE, []); return Array.isArray(v) ? v : []; }
function saveLibrary() { ls.set(STORE, library); }
function loadSource() { const s = ls.get(SRC_KEY, null); return s && s.url && Date.now() - s.at < SRC_TTL ? s : null; }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------------- util ---------------- */
function toast(msg) {
  const t = $('toast'); t.innerHTML = icon('check', 'xs') + `<span>${esc(msg)}</span>`; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2400);
}
function fmtTime(sec) { if (!Number.isFinite(sec)) return '0:00'; const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function fmtSize(b) { return b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`; }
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
  const eq = t.id === playingId && !$('audio').paused ? '<span class="eq"><i></i><i></i><i></i><i></i></span>' : '';
  const ver = t.ver ? `<span class="ver">${esc(t.ver)}</span>` : '';
  const inner = t.image
    ? `<img src="${esc(t.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : icon(t.kind === 'cover' ? 'disc' : 'note');
  return `<div class="cover ${extra}"${t.image ? '' : ` style="${coverStyle(t)}"`}>${inner}${ver}${eq}</div>`;
}
function fileName(t) { return `${(t.title || 'music').replace(/[^a-z0-9-_ ]/gi, '').trim() || 'music'}.mp3`; }
const baseOf = (t) => t.base ?? String(t.title || '').replace(/ - Lagu \d+$/, '');
const slotOf = (t) => t.slot ?? (Number((/Lagu (\d+)$/.exec(t.title || '') || [])[1]) || 1);
function mkTitle(t, ver, multi) { return `${baseOf(t)}${t.showSlot ? ` - Lagu ${t.slot}` : ''}${multi && ver ? ` (${ver})` : ''}`; }

/* ---------------- logo kustom ---------------- */
{ const img = new Image(); img.onload = () => { const m = $('brandMark'); m.innerHTML = ''; m.classList.add('has-logo'); m.append(img); }; img.alt = 'Ponco'; img.src = 'assets/logo.png'; }

/* ====================================================
   MODE · BIAYA
   ==================================================== */
const planNow = () => (mode === 'create' && type === 'vocal') ? plan : 'one';
const taskCount = () => planNow() === 'two' ? 2 : 1;
const jobCost = () => taskCount() * TASK_COST;
const limitOk = (cost) => !limit || cost <= limit;

/* ====================================================
   API KEY & KREDIT (sinkron online)
   ==================================================== */
const activeKey = () => keys.find(k => k.active) || null;
const keyNo = (id) => keys.findIndex(k => k.id === id) + 1;
const creditOf = (id) => Number.isFinite(credits[id]?.value) ? credits[id].value : null;
const totalCredits = () => keys.reduce((s, k) => s + (creditOf(k.id) || 0), 0);
let lastSync = 0;

// Bagi n task (masing-masing 12 kredit) ke key: key utama dulu, lalu key lain yang saldonya cukup.
function allocate(n) {
  const pref = activeKey();
  const order = [pref, ...keys.filter(k => k !== pref)].filter(Boolean);
  const bal = new Map(order.map(k => [k.id, creditOf(k.id)]));   // null = belum diketahui → server yang menilai
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = order.find(x => (bal.get(x.id) ?? Infinity) >= TASK_COST);
    if (!k) return { keys: null };
    out.push(k);
    if (bal.get(k.id) !== null) bal.set(k.id, bal.get(k.id) - TASK_COST);
  }
  return { keys: out };
}

function renderKeyUI() {
  const known = keys.some(k => creditOf(k.id) !== null);
  const al = keys.length ? allocate(taskCount()).keys : null;
  const label = al ? [...new Set(al.map(k => keyNo(k.id)))].map(n => '#' + n).join('+') : '';
  $('creditDot').className = 'dot ' + (!keys.length ? '' : known ? 'ok' : keys.every(k => credits[k.id]?.error) ? 'err' : '');
  $('creditMain').textContent = !keys.length ? 'Belum ada API key' : known ? `${nf.format(totalCredits())} kredit` : 'menyinkronkan…';
  $('creditSub').textContent = !keys.length ? 'Klik untuk menambahkan' : `${keys.length} kunci · ${Math.floor(totalCredits() / TASK_COST)}× task`;
  const first = al?.[0];
  $('keyPill').lastElementChild.textContent = !keys.length ? 'Belum ada API key' : al ? `API ${label}${first && creditOf(first.id) !== null ? ` · ${nf.format(creditOf(first.id))} kredit` : ''}` : 'Kredit tidak cukup';
  $('keyPill').classList.toggle('warn', !!keys.length && !al);
  $('genKey').textContent = al ? `${jobCost()} kredit · API ${label}` : `${jobCost()} kredit`;
  renderKeyList();
  renderPlanUI();
}
function renderKeyList() {
  const anyLoading = keys.some(k => credits[k.id]?.loading);
  $('totalCredits').textContent = !keys.length ? '—' : `${nf.format(totalCredits())} kredit`;
  $('syncStamp').innerHTML = !keys.length ? '' : anyLoading ? '<span class="spinner"></span> menyinkronkan…' : lastSync ? `Tersinkron otomatis · ${new Date(lastSync).toLocaleTimeString('id-ID')}` : '';
  $('keyList').innerHTML = keys.length ? keys.map((k, i) => {
    const v = creditOf(k.id), c = credits[k.id];
    const cr = v !== null ? `${nf.format(v)} <small>kredit · ${Math.floor(v / TASK_COST)}× task</small>`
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
document.querySelectorAll('#limitSwitch button').forEach(b => b.onclick = () => {
  limit = Number(b.dataset.limit); ls.set(LIMIT_KEY, limit);
  if (plan === 'two' && !limitOk(2 * TASK_COST)) plan = 'one';
  renderKeyUI(); saveDraft();
  toast(limit ? `Batas ${limit} kredit per klik` : 'Batas kredit dimatikan');
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSettings(); });

/* ====================================================
   MODE KREDIT · LAYOUT
   ==================================================== */
function renderPlanUI() {
  const lockTwo = !limitOk(2 * TASK_COST);
  if (lockTwo && plan === 'two') plan = 'one';
  document.querySelectorAll('#planSwitch button').forEach(b => {
    b.classList.toggle('selected', b.dataset.plan === plan);
    if (b.dataset.plan === 'two') b.disabled = lockTwo;
  });
  document.querySelectorAll('#limitSwitch button').forEach(b => b.classList.toggle('selected', Number(b.dataset.limit) === limit));
  $('limitPill').lastElementChild.textContent = limit ? `Batas ${limit}` : 'Tanpa batas';
  $('planHint').textContent = plan === 'two'
    ? '2 task × 12 kredit = 24 kredit → 4 lagu: Lagu 1 (A & B) dan Lagu 2 (A & B). Dua task bisa jalan di key berbeda.'
    : `Kie.ai menagih 12 kredit per task, dan tiap task menghasilkan 2 versi (A & B) dari lirik yang sama. Lirik yang dipakai: tab yang sedang terbuka (Lirik Lagu ${lyricTab}).${lockTwo ? ' Mode Duo Lirik terkunci oleh batas kredit — ubah di Pengaturan.' : ''}`;
  const cover = mode === 'cover';
  $('genLabel').textContent = cover ? 'BUAT COVER · 2 VERSI' : planNow() === 'two' ? 'BUAT 4 LAGU · 2 LIRIK' : 'BUAT 2 LAGU';
}
function applyLayout() {
  const cover = mode === 'cover', vocal = type === 'vocal';
  $('planGroup').classList.toggle('hidden', !(mode === 'create' && vocal));
  $('coverGroup').classList.toggle('hidden', !cover);
  $('vocalOptions').classList.toggle('hidden', !vocal);
  $('lyricsGroup').classList.toggle('hidden', !vocal);
  $('labAudio').classList.toggle('hidden', !(cover && vocal));
  $('tab2').classList.toggle('hidden', cover);
  $('tab1Label').textContent = cover ? 'Lirik Baru' : 'Lirik Lagu 1';
  $('styleReq').textContent = cover ? 'opsional' : 'wajib';
  $('style').placeholder = cover
    ? 'Kosongkan = ikuti gaya lagu aslimu. Atau ubah gayanya: Dangdut koplo, kendang, suling, female vocal...'
    : 'Emotional contemporary worship ballad, 70 BPM, warm male vocal, piano and strings...';
  $('lyrics1').placeholder = cover ? '[Verse 1]\n\nLirik baru yang akan menggantikan lirik lagu aslimu...' : '[Verse 1]\n\nTulis lirik di sini...';
  $('navCompose').classList.toggle('active', !cover);
  $('navCover').classList.toggle('active', cover);
  $('headTitle').textContent = cover ? 'Cover Lagu Saya' : 'Buat Lagu';
  $('headEyebrow').textContent = cover ? 'Workspace › Ganti Lirik Lagu Sendiri' : 'Workspace › Komposer';
  $('headIc').innerHTML = icon(cover ? 'disc' : 'note');
  if (cover && lyricTab === 2) setTab(1);
  renderKeyUI();
}
function setMode(m) { mode = m; applyLayout(); renderSource(); saveDraft(); }
$('navCompose').onclick = () => setMode('create');
$('navCover').onclick = () => setMode('cover');
function setPlan(p) { plan = p; renderKeyUI(); saveDraft(); }
document.querySelectorAll('#planSwitch button').forEach(b => b.onclick = () => { if (!b.disabled) setPlan(b.dataset.plan); });

/* ====================================================
   FORM
   ==================================================== */
function updateDots() {
  $('dot1').classList.toggle('on', !!$('lyrics1').value.trim());
  $('dot2').classList.toggle('on', !!$('lyrics2').value.trim());
  $('lyricCount').textContent = $('lyrics' + lyricTab).value.length;
  $('styleCount').textContent = $('style').value.length;
  const st = $('style').value;
  document.querySelectorAll('#presetChips .chip').forEach(c => c.classList.toggle('on', st.includes(PRESETS[Number(c.dataset.i)][1])));
}
function setTab(n) {
  lyricTab = n;
  document.querySelectorAll('#lyricTabs .tab').forEach(b => b.classList.toggle('active', Number(b.dataset.tab) === n));
  $('lyrics1').classList.toggle('hidden', n !== 1); $('lyrics2').classList.toggle('hidden', n !== 2);
  updateDots(); renderPlanUI();
}
document.querySelectorAll('#lyricTabs .tab').forEach(b => b.onclick = () => setTab(Number(b.dataset.tab)));
['lyrics1', 'lyrics2', 'style'].forEach(id => $(id).addEventListener('input', updateDots));

function setType(t) {
  type = t;
  document.querySelectorAll('#typeSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.type === t));
  applyLayout(); saveDraft();
}
document.querySelectorAll('#typeSwitch button').forEach(b => b.onclick = () => setType(b.dataset.type));
function setGender(g) { gender = g; document.querySelectorAll('#genderSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.gender === g)); saveDraft(); }
document.querySelectorAll('#genderSwitch button').forEach(b => b.onclick = () => setGender(b.dataset.gender));
$('variety').oninput = () => { $('varietyValue').textContent = VARIETY[Number($('variety').value)]; };

async function copyOf(el, btn) {
  if (!el.value) return;
  await navigator.clipboard.writeText(el.value);
  const s = btn.querySelector('span'); s.textContent = 'Tersalin'; setTimeout(() => s.textContent = 'Salin', 1200);
}
$('copyLyrics').onclick = () => copyOf($('lyrics' + lyricTab), $('copyLyrics'));
$('copyStyle').onclick = () => copyOf($('style'), $('copyStyle'));
$('clearLyrics').onclick = () => { $('lyrics' + lyricTab).value = ''; updateDots(); saveDraft(); };
$('clearStyle').onclick = () => { $('style').value = ''; updateDots(); saveDraft(); };
$('resetBtn').onclick = () => {
  ['title', 'lyrics1', 'lyrics2', 'style', 'negative', 'personaId'].forEach(id => $(id).value = '');
  ['style_weight', 'weirdness_constraint', 'audio_weight', 'duration'].forEach(n => setLab(n, null));
  hideError(); setTab(1); updateDots(); saveDraft();
};

function showError(message) { const b = $('errorBox'); b.innerHTML = icon('alert', 'sm'); const s = document.createElement('span'); s.textContent = message; b.append(s); b.classList.remove('hidden'); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
function hideError() { $('errorBox').classList.add('hidden'); }

/* ---------- tag lirik ---------- */
const TAGS = ['[Intro]', '[Verse]', '[Pre-Chorus]', '[Chorus]', '[Bridge]', '[Hook]', '[Instrumental]', '[Guitar Solo]', '[Drop]', '[Whisper]', '[Spoken]', '[Outro]'];
$('tagBar').innerHTML = TAGS.map(t => `<button type="button" class="tag-btn" data-tag="${t}">${t}</button>`).join('');
$('tagBar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tag]'); if (!b) return;
  const ta = $('lyrics' + lyricTab), s = ta.selectionStart ?? ta.value.length, en = ta.selectionEnd ?? s;
  const before = ta.value.slice(0, s), after = ta.value.slice(en);
  const gap = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const ins = `${gap}${b.dataset.tag}\n`;
  if (ta.value.length - (en - s) + ins.length > 5000) return toast('Lirik sudah mencapai 5000 karakter');
  ta.value = before + ins + after; ta.focus(); ta.selectionStart = ta.selectionEnd = (before + ins).length;
  updateDots(); saveDraft();
});

/* ---------- genre nusantara & acak ramuan ---------- */
const PRESETS = [
  ['Koplo Jawa', 'Dangdut koplo, kendang ketipung, suling, groovy bass, 140 BPM, energetic Javanese vocal'],
  ['Campursari', 'Campursari, Javanese pop, gamelan, keyboard, kendang, soft emotional vocal, 85 BPM'],
  ['Dangdut Klasik', 'Classic Indonesian dangdut, tabla, mandolin, flute, nostalgic, 100 BPM'],
  ['Pop Jawa Galau', 'Sad Javanese pop ballad, acoustic guitar, strings, heartbroken vocal, 72 BPM'],
  ['Keroncong', 'Keroncong, ukulele cak and cuk, flute, cello, vintage warm, 80 BPM'],
  ['Gamelan Fusion', 'Gamelan fusion, bonang, gender, modern electronic beat, cinematic, 95 BPM'],
  ['Akustik Senja', 'Acoustic indie folk, fingerpicked guitar, soft vocal, golden hour mood, 78 BPM'],
  ['Lo-fi Hujan', 'Lo-fi chill, rain ambience, mellow keys, vinyl crackle, dreamy, 70 BPM'],
  ['Worship Ballad', 'Contemporary worship ballad, piano, strings, building dynamics, uplifting, 70 BPM'],
  ['Qasidah Modern', 'Modern qasidah pop, rebana frame drum, oud, warm choir, devotional, 90 BPM'],
  ['Reggae Santai', 'Reggae, offbeat guitar skank, deep bass, relaxed island vibe, 85 BPM'],
  ['Hip-hop Jawa', 'Boom bap hip-hop, Javanese rap flow, kendang samples, gritty bass, 90 BPM'],
  ['Rock Anthem', 'Anthemic pop rock, driving drums, crunchy guitars, stadium chorus, 120 BPM'],
  ['EDM Festival', 'Festival EDM, big drop, supersaw leads, four on the floor, euphoric, 128 BPM']
];
$('presetChips').innerHTML = PRESETS.map((p, i) => `<button type="button" class="chip" data-i="${i}">${esc(p[0])}</button>`).join('');
$('presetChips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  const text = PRESETS[Number(b.dataset.i)][1], cur = $('style').value.trim();
  if (cur.includes(text)) { $('style').value = cur.replace(text, '').replace(/^[,\s]+|[,\s]+$/g, '').replace(/,\s*,/g, ','); }
  else {
    const next = cur ? `${cur}, ${text}` : text;
    if (next.length > 1000) return toast('Style melebihi 1000 karakter');
    $('style').value = next;
  }
  updateDots(); saveDraft();
});
const ROLL = {
  genre: ['Dangdut koplo', 'Campursari', 'Javanese pop ballad', 'Keroncong', 'Gamelan fusion', 'Acoustic folk', 'Lo-fi chill', 'Reggae', 'Synthwave', 'Pop rock', 'Modern R&B', 'Country', 'Festival EDM', 'Jazz ballad'],
  mood: ['nostalgic', 'euphoric', 'melancholic', 'dreamy', 'energetic', 'romantic', 'epic', 'mysterious', 'warm', 'rebellious'],
  inst: ['kendang', 'suling', 'gamelan bonang', 'piano', 'acoustic guitar', 'string section', 'synth pads', 'electric bass', 'ukulele', 'saxophone', 'mandolin', 'brass section'],
  tempo: [68, 74, 82, 90, 100, 110, 120, 128, 140],
  voc: ['warm male vocal', 'soft female vocal', 'powerful female vocal', 'raspy male vocal', 'airy vocal', 'duet vocals', 'choir backing vocals']
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
$('rollStyle').onclick = () => {
  const i1 = pick(ROLL.inst); let i2 = pick(ROLL.inst); while (i2 === i1) i2 = pick(ROLL.inst);
  let s = `${pick(ROLL.genre)}, ${pick(ROLL.mood)}, ${i1} and ${i2}, ${pick(ROLL.tempo)} BPM`;
  if (type === 'vocal') s += `, ${pick(ROLL.voc)}`;
  $('style').value = s; updateDots(); saveDraft(); toast('Ramuan baru diacak');
};

/* ---------- Studio Lab ---------- */
document.querySelectorAll('.lab-row[data-lab]').forEach(row => {
  const name = row.dataset.lab, range = row.querySelector('input'), chip = row.querySelector('.auto-chip'), val = row.querySelector('.lab-val');
  const fmt = name === 'duration' ? (v) => fmtTime(Number(v)) : (v) => (Number(v) / 100).toFixed(2);
  row._sync = () => { const auto = chip.classList.contains('on'); range.disabled = auto; val.textContent = auto ? 'Auto' : fmt(range.value); };
  chip.onclick = () => { chip.classList.toggle('on'); row._sync(); saveDraft(); };
  range.addEventListener('input', () => { row._sync(); saveDraft(); });
  row._sync();
});
const labRow = (n) => document.querySelector(`.lab-row[data-lab="${n}"]`);
function labValue(name) {
  const row = labRow(name); if (!row || row.querySelector('.auto-chip').classList.contains('on')) return null;
  const v = Number(row.querySelector('input').value); return name === 'duration' ? v : Math.round(v) / 100;
}
function setLab(name, v) {
  const row = labRow(name); if (!row) return;
  row.querySelector('.auto-chip').classList.toggle('on', v == null);
  if (v != null) row.querySelector('input').value = name === 'duration' ? v : Math.round(v * 100);
  row._sync();
}
const labSnapshot = () => ({ style_weight: labValue('style_weight'), weirdness_constraint: labValue('weirdness_constraint'), audio_weight: labValue('audio_weight'), duration: labValue('duration') });

/* ---------- draft otomatis ---------- */
function saveDraft() {
  clearTimeout(saveDraft.t);
  saveDraft.t = setTimeout(() => ls.set(DRAFT, {
    mode, type, gender, plan, model: $('model').value, title: $('title').value, l1: $('lyrics1').value, l2: $('lyrics2').value,
    style: $('style').value, neg: $('negative').value, variety: $('variety').value, persona: $('personaId').value, personaModel: $('personaModel').value, lab: labSnapshot()
  }), 400);
}
function loadDraft() {
  const d = ls.get(DRAFT, null); if (!d) return;
  mode = d.mode === 'cover' ? 'cover' : 'create'; type = d.type === 'instrumental' ? 'instrumental' : 'vocal'; plan = d.plan === 'two' ? 'two' : 'one';
  setGender(d.gender === 'f' ? 'f' : 'm');
  if (MODELS[d.model]) $('model').value = d.model;
  $('title').value = d.title || ''; $('lyrics1').value = d.l1 || ''; $('lyrics2').value = d.l2 || ''; $('style').value = d.style || ''; $('negative').value = d.neg || '';
  if (d.variety != null) { $('variety').value = d.variety; $('variety').oninput(); }
  $('personaId').value = d.persona || ''; if (d.personaModel) $('personaModel').value = d.personaModel;
  Object.entries(d.lab || {}).forEach(([k, v]) => setLab(k, v));
  document.querySelectorAll('#typeSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.type === type));
}
document.querySelector('.composer').addEventListener('input', saveDraft);
document.querySelector('.composer').addEventListener('change', saveDraft);

/* ====================================================
   LAGU SUMBER (Cover)
   ==================================================== */
const srcAudio = $('srcAudio');
function renderSource() {
  const has = !!source;
  $('dzEmpty').classList.toggle('hidden', has || uploading);
  $('dzFile').classList.toggle('hidden', !has || uploading);
  $('dzBusy').classList.toggle('hidden', !uploading);
  $('dropzone').classList.toggle('has-file', has && !uploading);
  if (has) {
    const left = Math.max(1, Math.round((source.at + SRC_TTL - Date.now()) / 3600000));
    $('dzName').textContent = source.name;
    $('dzMeta').textContent = `${source.size ? fmtSize(source.size) : 'file tersimpan'} · ${source.duration ? fmtTime(source.duration) : 'durasi ?'} · aktif ±${left} jam lagi`;
  }
  const playing = has && !srcAudio.paused && !!srcAudio.src;
  $('dzPlay').innerHTML = `${icon(playing ? 'pause' : 'play', 'xs')}<span>${playing ? 'Jeda' : 'Dengar'}</span>`;
  $('dzDisc').classList.toggle('spin', playing);
}
function probeDuration(file) {
  return new Promise(resolve => {
    const a = new Audio(), u = URL.createObjectURL(file);
    const done = (v) => { URL.revokeObjectURL(u); resolve(v); };
    a.preload = 'metadata'; a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : 0); a.onerror = () => done(0);
    setTimeout(() => done(0), 6000); a.src = u;
  });
}
async function pickSource(file) {
  if (!file || uploading) return;
  if (!keys.length) { showError('Tambahkan API key Kie.ai dulu untuk mengunggah lagu.'); return openSettings(); }
  if (file.size > MAX_SRC_BYTES) return showError('File terlalu besar. Maksimal 60 MB.');
  if (!/^audio\//.test(file.type) && !/\.(mp3|wav|m4a|flac|ogg|aac)$/i.test(file.name)) return showError('Format tidak didukung. Gunakan MP3, WAV, M4A, FLAC, atau OGG.');
  hideError(); uploading = true; $('dzBusyText').textContent = 'Membaca file…'; renderSource();
  try {
    const duration = await probeDuration(file);
    if (duration > MAX_SRC_SEC) throw new Error(`Durasi ${fmtTime(duration)} melebihi batas 8 menit. Potong lagunya dulu.`);
    $('dzBusyText').textContent = 'Mengunggah ke Kie.ai…';
    const key = activeKey() || keys[0];
    const res = await window.composer.uploadAudio({ keyId: key.id, name: file.name, mime: file.type, data: await file.arrayBuffer() });
    srcAudio.pause(); srcAudio.removeAttribute('src');
    source = { ...res, name: file.name, duration }; ls.set(SRC_KEY, source);
    if (!$('title').value.trim()) $('title').value = file.name.replace(/\.[^.]+$/, '').slice(0, 72);
    toast('Lagu sumber siap dipakai');
  } catch (e) { showError(e.message || 'Upload gagal'); }
  finally { uploading = false; renderSource(); saveDraft(); }
}
const dz = $('dropzone');
dz.addEventListener('click', (e) => { if (source || uploading || e.target.closest('button')) return; $('audioFile').click(); });
dz.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !source && !uploading) { e.preventDefault(); $('audioFile').click(); } });
['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
dz.addEventListener('drop', (e) => pickSource(e.dataTransfer?.files?.[0]));
$('audioFile').onchange = (e) => { pickSource(e.target.files[0]); e.target.value = ''; };
$('dzChange').onclick = () => $('audioFile').click();
$('dzRemove').onclick = () => { srcAudio.pause(); srcAudio.removeAttribute('src'); source = null; ls.set(SRC_KEY, null); renderSource(); };
$('dzPlay').onclick = () => {
  if (!source) return;
  if (!srcAudio.src) srcAudio.src = source.url;
  if (srcAudio.paused) { $('audio').pause(); srcAudio.play().catch(e => showError('Tidak bisa memutar: ' + e.message)); } else srcAudio.pause();
};
['play', 'pause', 'ended'].forEach(ev => srcAudio.addEventListener(ev, renderSource));

/* ====================================================
   KIE.AI
   ==================================================== */
function parseTracks(record) {
  let parsed = record?.data?.response?.data || record?.data?.data || record?.response?.data || [];
  if (typeof record?.data?.resultJson === 'string') { try { const j = JSON.parse(record.data.resultJson); parsed = j?.data?.response?.data || j?.data || j?.resultUrls || parsed; } catch { /* abaikan */ } }
  if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch { parsed = []; } }
  if (!Array.isArray(parsed) && parsed && typeof parsed === 'object') parsed = parsed.data || parsed.resultUrls || [];
  if (Array.isArray(parsed) && parsed.length && typeof parsed[0] === 'string') parsed = parsed.map((url, i) => ({ audio_url: url, title: `Track ${i + 1}` }));
  return (Array.isArray(parsed) ? parsed : []).filter(x => x && (x.audio_url || x.audioUrl || x.stream_audio_url || x.streamAudioUrl)).map(x => ({
    id: x.id || '', url: x.audio_url || x.audioUrl || x.stream_audio_url || x.streamAudioUrl,
    image: x.image_url || x.imageUrl || x.cover || '', duration: Number(x.duration) || 0
  }));
}
function buildPayload(it) {
  const cover = it.kind === 'cover', lab = it.lab || {};
  const input = { instrumental: it.instrumental, model: it.model, title: it.apiTitle.slice(0, 80), variety: it.variety };
  if (cover) input.upload_url = it.sourceUrl; else input.custom_mode = true;
  if (it.style) input.style = it.style;
  if (!it.instrumental) { input.lyrics = it.lyrics; input.vocal_gender = it.gender; }
  if (it.negative) input.negative_tags = it.negative;
  if (lab.style_weight != null) input.style_weight = lab.style_weight;
  if (lab.weirdness_constraint != null) input.weirdness_constraint = lab.weirdness_constraint;
  if (cover && !it.instrumental && lab.audio_weight != null) input.audio_weight = lab.audio_weight;   // tidak didukung tanpa vokal
  if (lab.duration != null) input.duration = lab.duration;
  if (it.persona) { input.persona_id = it.persona; input.persona_model = it.personaModel || 'style_persona'; }
  return { model: cover ? 'ai-music-api/upload-and-cover-audio' : 'ai-music-api/generate', input };
}
async function createTask(it) {
  const res = await window.composer.kieRequest({ keyId: it.keyId, endpoint: '/api/v1/jobs/createTask', method: 'POST', body: buildPayload(it) });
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
    onState?.(state || 'memproses', Number(info?.data?.progress));
    if (state === 'success') {
      const tracks = parseTracks(info);
      if (!tracks.length) throw new Error('Selesai, tetapi URL audio tidak ditemukan di respons API.');
      const spent = Number(info?.data?.creditsConsumed);
      return { tracks, spent: Number.isFinite(spent) ? spent : null };
    }
    if (state === 'fail') throw new Error(info.data.failMsg || 'Generasi gagal diproses.');
  }
  throw new Error('Belum selesai setelah 12 menit. Cek task di dashboard Kie.ai.');
}
// 1 task = 2 versi: kedua versi disimpan ke Library (tidak ada lagi yang terbuang)
function applyTracks(it, tracks, spent) {
  const multi = tracks.length > 1, extra = [];
  tracks.slice(0, VERS.length).forEach((t, i) => {
    const target = i === 0 ? it : { ...it, id: uid(), liked: false };
    Object.assign(target, { status: 'success', error: '', ver: multi ? VERS[i] : '', url: t.url, image: t.image, duration: t.duration, trackId: t.id, spent, base: baseOf(it), title: mkTitle(it, VERS[i], multi) });
    if (i > 0) extra.push(target);
  });
  if (extra.length) library.splice(library.indexOf(it) + 1, 0, ...extra);
}
const STATE_ID = { waiting: 'menunggu', queuing: 'antre', generating: 'membuat', success: 'selesai', fail: 'gagal' };
async function runTask(item, line) {
  const setState = (t, pr) => {
    const el = $(`task${line}State`); if (!el) return;
    el.textContent = (STATE_ID[t] || t) + (pr >= 1 && pr <= 100 && t !== 'success' ? ` · ${Math.round(pr)}%` : '');
  };
  try {
    setState('mengirim…');
    item.taskId = await createTask(item);
    bumpCredit(item.keyId, -TASK_COST);
    $(`task${line}Id`).textContent = item.taskId; saveLibrary();
    const { tracks, spent } = await pollItem(item, setState);
    applyTracks(item, tracks, spent);
    setState('selesai');
    return tracks.length;
  } catch (e) { Object.assign(item, { status: 'fail', error: e.message || 'Gagal' }); setState('gagal'); throw e; }
  finally { saveLibrary(); renderLibrary(); if (selectedId === item.id) renderDetail(); }
}

async function generate() {
  if (busy) return;
  hideError();
  const cover = mode === 'cover', instrumental = type === 'instrumental';
  const tasks = taskCount(), cost = jobCost();
  const lyr = [$('lyrics1').value.trim(), $('lyrics2').value.trim()];
  let title = $('title').value.trim(), style = $('style').value.trim();
  if (!title && cover && source) title = source.name.replace(/\.[^.]+$/, '').slice(0, 72);
  if (!title) return showError('Masukkan judul terlebih dahulu.');
  if (!cover && !style) return showError('Style utama wajib diisi.');
  if (cover) {
    if (!source) return showError('Unggah lagu sumber terlebih dahulu.');
    if (!instrumental && !lyr[0]) { setTab(1); return showError('Lirik Baru wajib diisi — inilah yang menggantikan lirik lagu aslimu.'); }
  } else if (!instrumental) {
    if (tasks === 2) {
      if (!lyr[0]) { setTab(1); return showError('Lirik Lagu 1 wajib diisi.'); }
      if (!lyr[1]) { setTab(2); return showError('Lirik Lagu 2 wajib diisi untuk mode Duo Lirik. Atau pakai mode Hemat (12 kredit) dengan 1 lirik.'); }
      if (lyr[0].toLowerCase() === lyr[1].toLowerCase()) return showError('Lirik Lagu 1 dan Lagu 2 sama. Masukkan lirik yang berbeda.');
    } else if (!lyr[lyricTab - 1]) return showError(`Lirik Lagu ${lyricTab} masih kosong.`);
  }
  if (!limitOk(cost)) return showError(`Biaya ${cost} kredit melebihi batas ${limit} kredit per klik. Pakai mode Hemat atau ubah batas di Pengaturan.`);
  if (!keys.length) { showError('Tambahkan API key Kie.ai terlebih dahulu.'); return openSettings(); }

  busy = true; $('generateBtn').disabled = true; $('genKey').textContent = 'cek saldo…';
  await refreshKeys(true);                      // saldo terbaru langsung dari server Kie.ai
  const alloc = allocate(tasks);
  if (!alloc.keys) {
    busy = false; $('generateBtn').disabled = false; renderKeyUI();
    const bal = keys.map(k => `API #${keyNo(k.id)} = ${nf.format(creditOf(k.id) ?? 0)}`).join(', ');
    return showError(`Kredit tidak cukup. ${tasks} task × ${TASK_COST} = ${cost} kredit, dan 1 task butuh minimal ${TASK_COST} kredit dalam satu key.\nSaldo: ${bal} (total ${nf.format(totalCredits())}).`);
  }
  const common = {
    kind: cover ? 'cover' : 'create', base: title, style, negative: $('negative').value.trim(), variety: Number($('variety').value), model: $('model').value,
    instrumental, gender, lab: labSnapshot(), persona: $('personaId').value.trim(), personaModel: $('personaModel').value,
    srcName: cover ? source.name : '', sourceUrl: cover ? source.url : ''
  };
  const slots = tasks === 2 ? [1, 2] : [cover || instrumental ? null : lyricTab];
  const items = slots.map((slot, i) => {
    const it = {
      ...common, id: uid(), slot, showSlot: tasks === 2, status: 'pending', createdAt: Date.now(), liked: false,
      keyId: alloc.keys[i].id, keyNo: keyNo(alloc.keys[i].id),
      lyrics: instrumental ? '' : cover ? lyr[0] : lyr[(slot || 1) - 1]
    };
    it.apiTitle = tasks === 2 ? `${title} - Lagu ${slot}` : title; it.title = mkTitle(it, '', false);
    return it;
  });
  library.unshift(...items); saveLibrary();
  filter = 'all'; query = ''; $('search').value = ''; syncFilterUI();
  selectedId = items[0].id; renderLibrary(); renderDetail();
  [1, 2].forEach(n => { $(`task${n}Id`).textContent = '—'; $(`task${n}State`).textContent = 'menunggu…'; });
  $('taskLine2').classList.toggle('hidden', tasks < 2);
  document.querySelector('#taskLine1 span').textContent = tasks === 2 ? 'Lagu 1' : 'Task';
  document.querySelector('#taskLine2 span').textContent = 'Lagu 2';
  $('taskBox').classList.remove('hidden');

  const out = await Promise.allSettled(items.map((it, i) => runTask(it, i + 1)));
  const fails = out.map((r, i) => r.status === 'rejected' ? `${tasks === 2 ? `Lagu ${i + 1}` : 'Task'}: ${r.reason?.message || 'gagal'}` : null).filter(Boolean);
  const songs = out.reduce((s, r) => s + (r.status === 'fulfilled' ? r.value : 0), 0);
  if (fails.length) showError(fails.join('\n'));
  if (songs) toast(`${songs} lagu selesai dibuat`);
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
    pollItem(it).then(({ tracks, spent }) => applyTracks(it, tracks, spent))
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
  return t.status === 'success' ? `<span class="badge ok">${icon('check', 'xs')}Success</span>`
    : t.status === 'fail' ? '<span class="badge fail">Gagal</span>'
    : '<span class="badge wait"><span class="spinner"></span>Proses</span>';
}
function itemHtml(t) {
  const ok = t.status === 'success', now = t.id === playingId && !$('audio').paused;
  return `<article class="item ${t.id === selectedId ? 'selected' : ''} ${t.id === playingId ? 'playing' : ''}" data-id="${t.id}">
    ${coverHtml(t)}
    <div class="item-body">
      <div class="item-title" title="${esc(t.title)}">${esc(t.title)}</div>
      <div class="item-sub">${ago(t.createdAt)}${t.duration ? ' · ' + fmtTime(t.duration) : ''}${t.keyNo ? ' · API #' + t.keyNo : ''}</div>
      <div class="badges">${badgeStatus(t)}${t.kind === 'cover' ? '<span class="badge cov">Cover</span>' : ''}<span class="badge">${t.instrumental ? 'Instrumental' : 'Vokal'}</span><span class="badge">${esc(MODELS[t.model] || t.model)}</span></div>
      ${t.status === 'fail' ? `<div class="item-err">${esc(t.error || 'Gagal')}</div>` : ''}
      <div class="item-actions">
        <button class="play" data-act="play" ${ok ? '' : 'disabled'}>${icon(now ? 'pause' : 'play', 'xs')}<span>${now ? 'Jeda' : 'Putar'}</span></button>
        <button data-act="download" ${ok ? '' : 'disabled'}>${icon('download', 'xs')}<span>Unduh</span></button>
        <button data-act="redo">${icon('repeat', 'xs')}<span>Ulang</span></button>
        <button class="del" data-act="delete" title="Hapus">${icon('trash', 'xs')}</button>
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
async function downloadItem(t) {
  try { const r = await window.composer.download(t.url, fileName(t)); if (!r?.canceled) toast('Tersimpan'); } catch (err) { showError(err.message); }
}
function deleteItem(t) {
  if (playingId === t.id) stopPlayback();
  library = library.filter(x => x.id !== t.id); if (selectedId === t.id) selectedId = null;
  saveLibrary(); renderLibrary(); renderDetail();
}
function toggleLike(t) { t.liked = !t.liked; saveLibrary(); renderLibrary(); if (selectedId === t.id) renderDetail(); }
$('libList').addEventListener('click', async (e) => {
  const card = e.target.closest('.item'); if (!card) return;
  const t = library.find(x => x.id === card.dataset.id); if (!t) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'play') return play(t.id);
  if (act === 'download') return downloadItem(t);
  if (act === 'like') return toggleLike(t);
  if (act === 'delete') return deleteItem(t);
  if (act === 'redo') return loadIntoForm(t);
  select(t.id);
});
function loadIntoForm(t) {
  const cover = t.kind === 'cover';
  mode = cover ? 'cover' : 'create'; plan = 'one';
  setGender(t.gender || 'm'); setType(t.instrumental ? 'instrumental' : 'vocal');
  $('model').value = t.model; $('title').value = baseOf(t).slice(0, 72); $('style').value = t.style || ''; $('negative').value = t.negative || '';
  if (t.variety != null) { $('variety').value = t.variety; $('variety').oninput(); }
  ['style_weight', 'weirdness_constraint', 'audio_weight', 'duration'].forEach(n => setLab(n, t.lab?.[n] ?? null));
  $('personaId').value = t.persona || ''; if (t.personaModel) $('personaModel').value = t.personaModel;
  const n = cover ? 1 : slotOf(t); $('lyrics' + n).value = t.lyrics || ''; setTab(n);
  if (cover && !source && t.sourceUrl && Date.now() - t.createdAt < SRC_TTL) { source = { url: t.sourceUrl, name: t.srcName || 'lagu-sumber', size: 0, at: t.createdAt, duration: 0 }; ls.set(SRC_KEY, source); }
  applyLayout(); renderSource(); updateDots(); hideError(); saveDraft();
  toast('Parameter dimuat ke Komposer');
}

/* ---------------- detail ---------------- */
function select(id) { selectedId = id; renderLibrary(); renderDetail(); $('detailPane').classList.add('open'); }
$('detailClose').onclick = () => $('detailPane').classList.remove('open');
function renderDetail() {
  const t = library.find(x => x.id === selectedId);
  $('detailEmpty').classList.toggle('hidden', !!t); $('detailBody').classList.toggle('hidden', !t);
  if (!t) return;
  const ok = t.status === 'success', now = t.id === playingId && !$('audio').paused;
  $('detailBody').innerHTML = `
    <div class="d-head">${coverHtml(t)}
      <div><div class="d-title">${esc(t.title)}</div>
        <div class="d-meta">${badgeStatus(t)}${t.kind === 'cover' ? '<span class="badge cov">Cover</span>' : ''}<span class="badge">${t.instrumental ? 'Instrumental' : 'Vokal'}</span><span class="badge">${esc(MODELS[t.model] || t.model)}</span>
        <button class="like ${t.liked ? 'on' : ''}" style="position:static;width:auto;height:auto;padding:2px 6px" data-dact="like">${icon('heart', 'sm')}</button></div></div></div>
    <div class="d-actions">
      <button class="play" data-dact="play" ${ok ? '' : 'disabled'}>${icon(now ? 'pause' : 'play', 'sm')}${now ? 'Jeda' : 'Putar'}</button>
      <button data-dact="download" ${ok ? '' : 'disabled'}>${icon('download', 'sm')}Unduh</button>
      <button data-dact="redo">${icon('repeat', 'sm')}Ulang</button>
    </div>
    <div class="d-sec"><div class="d-sec-head"><span>${icon('palette', 'xs')}Style</span><button class="small-btn" data-dcopy="style">${icon('copy', 'xs')}<span>Salin</span></button></div>
      <div class="d-text style-text">${esc(t.style) || '—'}</div></div>
    ${t.instrumental ? '' : `<div class="d-sec"><div class="d-sec-head"><span>${icon('text', 'xs')}Lirik</span><button class="small-btn" data-dcopy="lyrics">${icon('copy', 'xs')}<span>Salin</span></button></div>
      <div class="d-text">${esc(t.lyrics) || '—'}</div></div>`}
    <div class="d-sec"><div class="d-sec-head"><span>${icon('info', 'xs')}Info</span></div><div class="d-kv">
      <span>Dibuat</span><b>${new Date(t.createdAt).toLocaleString('id-ID')}</b>
      <span>Jenis</span><b>${t.kind === 'cover' ? 'Cover lagu sendiri' : 'Lagu baru'}${t.ver ? ` · Versi ${esc(t.ver)}` : ''}</b>
      ${t.kind === 'cover' ? `<span>Sumber</span><b>${esc(t.srcName || '—')}</b>` : ''}
      <span>Durasi</span><b>${t.duration ? fmtTime(t.duration) : '—'}</b>
      <span>API key</span><b>${t.keyNo ? '#' + t.keyNo : '—'}</b>
      <span>Kredit task</span><b>${t.spent != null ? nf.format(t.spent) : '—'}</b>
      <span>Task ID</span><code>${esc(t.taskId || '—')}</code></div></div>`;
}
$('detailBody').addEventListener('click', async (e) => {
  const t = library.find(x => x.id === selectedId); if (!t) return;
  const c = e.target.closest('[data-dcopy]');
  if (c) { await navigator.clipboard.writeText(t[c.dataset.dcopy] || ''); toast('Tersalin'); return; }
  const a = e.target.closest('[data-dact]')?.dataset.dact;
  if (a === 'like') return toggleLike(t);
  if (a === 'play') return play(t.id);
  if (a === 'download') return downloadItem(t);
  if (a === 'redo') return loadIntoForm(t);
});

/* ====================================================
   PLAYER
   ==================================================== */
const audio = $('audio');
const setP = (el, v) => el.style.setProperty('--p', `${v}%`);
function play(id) {
  const t = library.find(x => x.id === id); if (!t?.url) return;
  if (playingId === id) { audio.paused ? audio.play() : audio.pause(); return; }
  srcAudio.pause();
  playingId = id; selectedId = id; audio.src = t.url; audio.play().catch(e => showError('Tidak bisa memutar: ' + e.message));
  $('player').classList.remove('hidden'); document.body.classList.add('has-player');
  $('pTitle').textContent = t.title; $('pSub').textContent = `${MODELS[t.model] || t.model} · ${t.instrumental ? 'Instrumental' : 'Vokal'}${t.kind === 'cover' ? ' · Cover' : ''}`;
  $('pCover').innerHTML = t.image ? `<img src="${esc(t.image)}" alt="" referrerpolicy="no-referrer">` : icon(t.kind === 'cover' ? 'disc' : 'note');
  if (!t.image) $('pCover').setAttribute('style', coverStyle(t)); else $('pCover').removeAttribute('style');
  renderLibrary(); renderDetail();
}
function stopPlayback() { audio.pause(); audio.removeAttribute('src'); playingId = null; $('player').classList.add('hidden'); document.body.classList.remove('has-player', 'is-playing'); renderLibrary(); }
function step(d) {
  const list = visible().filter(t => t.url); if (!list.length) return;
  const i = list.findIndex(t => t.id === playingId); play(list[(i + d + list.length) % list.length].id);
}
audio.addEventListener('play', () => { $('pPlay').innerHTML = icon('pause'); document.body.classList.add('is-playing'); renderLibrary(); renderDetail(); });
audio.addEventListener('pause', () => { $('pPlay').innerHTML = icon('play'); document.body.classList.remove('is-playing'); renderLibrary(); renderDetail(); });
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
$('pDownload').onclick = () => { const t = library.find(x => x.id === playingId); if (t) downloadItem(t); };
audio.volume = 0.8; setP($('pVol'), 80);

/* ====================================================
   INIT
   ==================================================== */
loadDraft();
setTab(1); setType(type); applyLayout(); updateDots(); renderLibrary(); renderDetail(); renderKeyUI(); renderSource();
(async () => {
  await refreshKeys(true);            // sinkron saldo online saat aplikasi dibuka
  resumePending();
  setInterval(() => { if (!document.hidden && !busy) autoSync(); }, 30000);   // semua key, tiap 30 detik
  window.addEventListener('focus', () => { if (!busy) autoSync(5000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy) autoSync(5000); });
  setInterval(renderLibrary, 60000);  // perbarui "x mnt lalu"
})();
