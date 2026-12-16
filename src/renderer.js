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
let view = 'compose';   // compose | video
let mode = 'create', type = 'vocal', gender = 'm', lyricTab = 1, method = 'vocals';
let forms = {};          // isian form terpisah: forms.create & forms.cover
let library = loadLibrary();
let filter = 'all', query = '';
let selectedId = null, playingId = null;
let keys = [];            // [{id,hint,active}]
let credits = {};         // id -> {loading, value, error}
let uploading = false, activeTasks = 0, lastGen = 0;
const reserved = {};      // kredit yang sudah dialokasikan tapi task-nya belum terkirim
const limit = 0;                                    // tanpa batas kredit (mode Duo Lirik sudah dihapus)
let source = loadSource();                          // lagu sumber untuk Cover

function loadLibrary() { const v = ls.get(STORE, []); return Array.isArray(v) ? v : []; }
function saveLibrary() { ls.set(STORE, library); }
function loadSource() { const s = ls.get(SRC_KEY, null); return s && s.url && Date.now() - s.at < SRC_TTL ? s : null; }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------------- util ---------------- */
function toast(msg, ms = 2400) {
  const t = $('toast'); t.innerHTML = icon('check', 'xs') + `<span>${esc(msg)}</span>`; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), ms);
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
const taskCount = () => 1;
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
  const bal = new Map(order.map(k => [k.id, creditOf(k.id) === null ? null : creditOf(k.id) - (reserved[k.id] || 0)]));   // null = belum diketahui → server yang menilai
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
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSettings(); });

/* ====================================================
   MODE KREDIT · LAYOUT
   ==================================================== */
function renderPlanUI() {
  $('genLabel').textContent = mode === 'cover' ? 'BUAT COVER · 2 VERSI' : 'BUAT 2 LAGU';
}
function applyLayout() {
  const cover = mode === 'cover';
  if (cover && method === 'vocals' && type === 'instrumental') { type = 'vocal'; paintType(); }
  const vocal = type === 'vocal', addv = cover && method === 'vocals';
  $('coverGroup').classList.toggle('hidden', !cover);
  $('vocalOptions').classList.toggle('hidden', !vocal);
  $('lyricsGroup').classList.toggle('hidden', !vocal);
  $('typeSwitch').querySelector('[data-type="instrumental"]').disabled = addv;
  document.querySelectorAll('#methodSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.method === method));
  $('methodHint').textContent = addv
    ? 'Paling pas untuk file instrumental / backsound. Kalau lagu aslimu sudah ada vokalnya, vokal lama bisa ikut terbawa — pakai "Cover Lagu Lengkap" atau upload versi tanpa vokal.'
    : 'Untuk lagu lengkap (ada vokal): AI membuat ulang dengan melodi & aransemen yang sama, tapi liriknya diganti liriknya kamu.';
  $('personaBox').classList.toggle('hidden', addv);
  labRow('duration').classList.toggle('hidden', addv);
  $('labAudio').classList.toggle('hidden', !(cover && vocal));
  $('tab1Label').textContent = cover ? 'Lirik Baru' : 'Lirik Lagu';
  $('styleReq').textContent = addv ? 'wajib' : cover ? 'opsional' : 'wajib';
  $('style').placeholder = addv ? 'Wajib: gaya vokal & musik, mis. Dangdut koplo, female vocal, energetic...'
    : cover ? 'Kosongkan = ikuti gaya lagu aslimu. Atau ubah gayanya: Dangdut koplo, kendang, suling...'
    : 'Emotional contemporary worship ballad, 70 BPM, warm male vocal, piano and strings...';
  $('lyrics1').placeholder = cover ? '[Verse 1]\n\nLirik yang akan dinyanyikan di atas lagu sumber...' : '[Verse 1]\n\nTulis lirik di sini...';
  $('navCompose').classList.toggle('active', !cover && view === 'compose');
  $('navCover').classList.toggle('active', cover && view === 'compose');
  $('navVideo').classList.toggle('active', view === 'video');
  $('navYt').classList.toggle('active', view === 'yt');
  $('headTitle').textContent = cover ? 'Cover Lagu Saya' : 'Buat Lagu';
  $('headEyebrow').textContent = cover ? 'Workspace › Pakai Lagu Sendiri' : 'Workspace › Komposer';
  $('headIc').innerHTML = icon(cover ? 'disc' : 'note');
  renderKeyUI();
}
document.querySelectorAll('#methodSwitch button').forEach(b => b.onclick = () => { method = b.dataset.method; applyLayout(); saveDraft(); });
function setMode(m) {
  if (view !== 'compose') showView('compose');
  if (m !== mode) { forms[mode] = captureForm(); mode = m; applyForm(forms[m]); }   // tiap mode punya isian sendiri
  applyLayout(); renderSource(); saveDraft();
}
$('navCompose').onclick = () => setMode('create');
$('navCover').onclick = () => setMode('cover');

/* ====================================================
   FORM
   ==================================================== */
function updateDots() {
  $('dot1').classList.toggle('on', !!$('lyrics1').value.trim());
  $('lyricCount').textContent = $('lyrics1').value.length;
  $('styleCount').textContent = $('style').value.length;
  const st = $('style').value;
  document.querySelectorAll('#presetChips .chip').forEach(c => c.classList.toggle('on', st.includes(PRESETS[Number(c.dataset.i)][1])));
  document.querySelectorAll('#boostChips .chip').forEach(c => c.classList.toggle('on', st.includes(BOOST[Number(c.dataset.b)][1])));
}
function setTab() { lyricTab = 1; updateDots(); renderPlanUI(); }
['lyrics1', 'style'].forEach(id => $(id).addEventListener('input', updateDots));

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
$('copyLyrics').onclick = () => copyOf($('lyrics1'), $('copyLyrics'));
$('copyStyle').onclick = () => copyOf($('style'), $('copyStyle'));
$('clearLyrics').onclick = () => { $('lyrics1').value = ''; updateDots(); saveDraft(); };
$('clearStyle').onclick = () => { $('style').value = ''; updateDots(); saveDraft(); };
$('resetBtn').onclick = () => {
  ['title', 'lyrics1', 'style', 'negative', 'personaId'].forEach(id => $(id).value = '');
  ['style_weight', 'weirdness_constraint', 'audio_weight', 'duration'].forEach(n => setLab(n, null));
  hideError(); setTab(1); updateDots(); saveDraft();
};

function friendlyError(m) {
  const t = String(m || '');
  if (/existing recording|catalog|copyright/i.test(t)) return 'Ditolak Suno: audio ini terdeteksi sebagai rekaman rilisan yang sudah ada, jadi tidak bisa diproses. Fitur ini hanya untuk audio milikmu sendiri (karya sendiri / backsound berlisensi). Untuk lagu baru yang fresh, pakai menu Buat Lagu dengan lirik dan melodi orisinal.';
  return t;
}
function showError(message, append = false) {
  message = friendlyError(message);
  const b = $('errorBox'); if (!append) b.innerHTML = '';
  const d = document.createElement('div'); d.className = 'err-line'; d.innerHTML = icon('alert', 'sm');
  const sp = document.createElement('span'); sp.textContent = message; d.append(sp); b.append(d);
  b.classList.remove('hidden'); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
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
const SUF = {
  'Viral': 'modern polished mix, punchy low end, wide stereo, instantly memorable hook within 15 seconds, fresh original melody and chord progression',
  'Jazz': 'authentic live-room feel, warm natural tone, tasteful improvised phrasing, rich original harmony, clean balanced mix',
  'Reggae': 'organic live band feel, deep warm bass, tight pocket groove, catchy original melody, clean spacious mix',
  'Pop': 'radio-ready polished mix, catchy original hook, layered harmonies, clear expressive lead vocal',
  'Hip-hop & R&B': 'tight punchy drums, clean vocal-forward mix, memorable original hook, fresh melodic ideas',
  'EDM': 'festival-grade powerful mix, tight low end, tension build into a big drop, original lead sound design',
  'Rock': 'live band energy, tight dynamic drums, expressive lead vocal, memorable original riff and hook',
  'Nusantara': 'authentic traditional instrument tones, groovy live feel, catchy original melody, clean vocal-forward mix',
  'Religi & Chill': 'warm sincere atmosphere, clear expressive vocal, soft dynamic build, clean balanced mix'
};
const CORE = [
  // [nama, inti style (detail), kategori]
  ['Slowed + Reverb','Slowed and reverb, 68 BPM, A minor, dreamy washed-out female vocal with long hall reverb, warm detuned pads, soft sub bass, muffled lo-fi drums, melancholic late-night mood','Viral'],
  ['Sped Up Nightcore','Sped-up nightcore pop, 165 BPM, bright pitched-up vocal, sparkling synth plucks, bouncy kick and claps, euphoric major-key hook, high-energy','Viral'],
  ['Phonk Drift','Brazilian phonk, 135 BPM, D minor, rolling cowbell melody, distorted 808 sub, crisp hi-hat rolls, chopped dark vocal texture, aggressive drift energy','Viral'],
  ['Amapiano','Amapiano, 112 BPM, deep log drum bassline, shaker and soft percussion, jazzy Rhodes chords, airy pads, smooth laid-back vocal, sunset groove','Viral'],
  ['Afrobeats','Afrobeats, 104 BPM, bouncy percussion, talking drum, clean guitar plucks, warm sub bass, sunny call-and-response vocals, feel-good dance groove','Viral'],
  ['City Pop','City pop, 108 BPM, slap bass, glossy FM electric piano, bright brass stabs, crisp funk guitar, silky vocal, nostalgic neon night drive','Viral'],
  ['DJ Remix Viral','Viral club remix, 128 BPM, punchy kick, rolling bassline, catchy plucked synth hook, riser into big drop, short vocal chops, dance-challenge energy','Viral'],
  ['Hyperpop','Hyperpop, 150 BPM, glitchy stuttering synths, pitched-up vocal layers, distorted 808, bright supersaw bursts, playful chaotic energy, sharp transitions','Viral'],
  ['Jersey Club','Jersey club, 140 BPM, rapid kick pattern, chopped vocal phrases, bouncy snare, deep bass hits, playful energetic dance feel','Viral'],
  ['Melodic Rap','Melodic trap rap, 140 BPM, auto-tuned emotive vocal, plucked guitar loop, hard 808 slides, airy pads, crisp hi-hats, confident yet vulnerable mood','Viral'],
  ['Brazilian Funk','Brazilian funk, 130 BPM, tamborzao drum pattern, heavy sub bass, chanted hook, sharp claps, club party energy','Viral'],
  ['Cinematic Epic','Epic cinematic, 90 BPM, D minor, huge taiko drums, soaring strings, brass swells, powerful choir, long emotional build to a heroic climax','Viral'],
  ['Sad Piano Ballad','Emotional piano ballad, 65 BPM, close-mic grand piano, slow string swells, raw breathy vocal, dynamic build to a big heartfelt chorus','Viral'],
  ['Dreamy Indie','Dreamy indie pop, 95 BPM, shimmering reverb guitars, soft drum machine, warm bass, airy intimate vocal, bedroom-pop nostalgia','Viral'],
  ['Dangdut Viral Remix','Modern dangdut EDM remix, 132 BPM, koplo kendang pattern, suling hook, punchy bass, festive drop, joget party energy, expressive vocal','Viral'],
  ['Pop Galau Viral','Modern emotional Indonesian pop, 78 BPM, soft piano and acoustic guitar, airy strings, heartfelt vocal with a catchy singalong chorus, cinematic build','Viral'],

  ['Smooth Jazz','Smooth jazz, 85 BPM, mellow saxophone lead, Rhodes piano, soft brushed drums, round upright bass, relaxed late-night lounge','Jazz'],
  ['Jazz Ballad','Slow jazz ballad, 60 BPM, warm piano trio, upright bass, soft brushes, intimate close-mic vocal, candlelight mood','Jazz'],
  ['Bossa Nova','Bossa nova, 100 BPM, nylon guitar syncopation, gentle brush drums, soft flute, breathy vocal, sunny cafe afternoon','Jazz'],
  ['Swing Jazz','Swing jazz, 140 BPM, walking bass, bright brass section, driving swing drums, call-and-response horns, vintage dance hall energy','Jazz'],
  ['Big Band','Big band jazz, 150 BPM, full brass and woodwinds, punchy horn hits, tight rhythm section, grand lively arrangement','Jazz'],
  ['Acid Jazz','Acid jazz, 105 BPM, funky bass groove, wah guitar, tight drums, warm Rhodes, cool urban vibe, smooth vocal','Jazz'],
  ['Latin Jazz','Latin jazz, 120 BPM, congas and timbales, bright piano montuno, muted trumpet, fiery syncopated rhythm','Jazz'],
  ['Jazz Fusion','Jazz fusion, 110 BPM, intricate electric bass, synth solos, tight complex drums, virtuosic interplay, energetic and modern','Jazz'],
  ['Gypsy Jazz','Gypsy jazz, 150 BPM, fast acoustic guitar picking, swinging violin, upright bass, lively street cafe energy','Jazz'],
  ['Lo-fi Jazz Hop','Lo-fi jazz hop, 80 BPM, dusty drum loop, mellow jazz chords, vinyl crackle, soft upright bass, cozy study chill','Jazz'],
  ['Vocal Jazz Lounge','Vocal jazz lounge, 75 BPM, velvet female vocal, soft piano, muted trumpet, brushed snare, elegant bar mood','Jazz'],
  ['Neo Soul Jazz','Neo soul jazz, 90 BPM, lush electric piano, warm layered vocals, laid-back drum pocket, sensual groove','Jazz'],

  ['Roots Reggae','Roots reggae, 75 BPM, offbeat guitar skank, deep dub bass, one-drop drums, warm organ bubble, spiritual soulful vocal','Reggae'],
  ['Reggae Pop','Reggae pop, 90 BPM, sunny offbeat guitar, catchy sing-along melody, light organ bubble, beach feel-good, bright vocal','Reggae'],
  ['Reggae Santai','Relaxed reggae, 85 BPM, offbeat guitar, warm round bass, soft percussion, laid-back island vibe, mellow vocal','Reggae'],
  ['Reggae SKA','Reggae ska, 130 BPM, upbeat skank guitar, bright horn section, fast walking bass, danceable and joyful','Reggae'],
  ['Dancehall','Modern dancehall, 100 BPM, dembow-style riddim, heavy sub bass, vocal chants, sparkling synth stabs, party energy','Reggae'],
  ['Reggaeton','Reggaeton, 95 BPM, dembow beat, latin guitar, catchy hook, warm bass, sensual summer vibe','Reggae'],
  ['Dub Reggae','Dub reggae, 70 BPM, heavy echo and reverb, deep sub bass, sparse skank, hypnotic spacey effects','Reggae'],
  ['Lovers Rock','Lovers rock reggae, 78 BPM, smooth romantic vocal, soft organ, gentle bass, tender groove','Reggae'],
  ['Tropical Reggae','Tropical reggae, 88 BPM, steel drum, ukulele, warm bass, sunset beach, breezy vocal','Reggae'],
  ['Reggae Rock','Reggae rock, 100 BPM, crunchy guitar riffs with offbeat skank, driving drums, energetic vocal','Reggae'],

  ['Synth-pop','Synth-pop, 118 BPM, shimmering analog synths, punchy drum machine, pulsing bass, catchy chorus, bright vocal','Pop'],
  ['Dream Pop','Dream pop, 90 BPM, reverb-drenched guitars, floating airy vocal, soft pads, hazy romantic atmosphere','Pop'],
  ['K-pop Dance','K-pop dance, 122 BPM, tight rhythmic hooks, dynamic beat switch, polished layered vocals, bright synths, sharp drops','Pop'],
  ['Acoustic Pop','Acoustic pop, 92 BPM, strummed guitar, warm vocal, gentle percussion, heartfelt singalong chorus','Pop'],
  ['Power Ballad','Power ballad, 68 BPM, piano and strings, big emotional vocal, soaring chorus, climactic key change','Pop'],
  ['Pop Punk','Pop punk, 170 BPM, fast power chords, driving drums, shout-along chorus, youthful energy','Pop'],
  ['Electropop','Electropop, 120 BPM, glossy synths, pulsing bass, sleek female vocal, club-ready chorus','Pop'],
  ['Disco Pop','Disco pop, 118 BPM, groovy bassline, string stabs, funky guitar, glittering dancefloor','Pop'],
  ['Retro 80s Pop','80s pop, 110 BPM, gated reverb drums, analog synths, bright chorus, nostalgic','Pop'],
  ['Bubblegum Pop','Bubblegum pop, 125 BPM, sweet playful melody, bouncy synths, cheerful catchy hook','Pop'],

  ['Trap','Modern trap, 140 BPM, rolling hi-hats, booming 808, dark melodic loop, confident flow','Hip-hop & R&B'],
  ['Boom Bap','Boom bap hip-hop, 90 BPM, dusty drum break, jazzy chord loop, gritty bass, sharp lyrical flow','Hip-hop & R&B'],
  ['Lo-fi Hip-hop','Lo-fi hip-hop, 78 BPM, mellow keys, vinyl crackle, laid-back drums, chill study beat','Hip-hop & R&B'],
  ['Drill','Drill, 142 BPM, sliding 808s, sharp hi-hat triplets, dark piano, menacing atmosphere','Hip-hop & R&B'],
  ['Contemporary R&B','Contemporary R&B, 85 BPM, silky vocal, smooth 808s, airy pads, sensual groove','Hip-hop & R&B'],
  ['Neo Soul','Neo soul, 88 BPM, warm Rhodes, live drums, soulful layered vocal, organic groove','Hip-hop & R&B'],
  ['Old School Funk','Funk, 108 BPM, slap bass, wah guitar, tight horns, danceable groove','Hip-hop & R&B'],
  ['Gospel Choir','Gospel, 100 BPM, powerful choir, Hammond organ, handclaps, joyful and uplifting','Hip-hop & R&B'],

  ['House','House, 124 BPM, four-on-the-floor kick, groovy bassline, piano stabs, filtered vocal chops, club energy','EDM'],
  ['Deep House','Deep house, 120 BPM, warm sub bass, soft pads, hypnotic groove, sunset lounge','EDM'],
  ['Tropical House','Tropical house, 100 BPM, marimba plucks, airy vocal chops, sunny chill drop','EDM'],
  ['Future Bass','Future bass, 150 BPM, supersaw chords, vocal chops, emotional wobbling drop','EDM'],
  ['Techno','Driving techno, 135 BPM, pounding kick, hypnotic synth loop, dark warehouse','EDM'],
  ['Trance','Uplifting trance, 138 BPM, soaring lead, rolling arpeggios, euphoric breakdown','EDM'],
  ['Drum and Bass','Drum and bass, 174 BPM, fast breakbeats, rolling bassline, energetic atmospheric pads','EDM'],
  ['Eurodance 90s','90s eurodance, 140 BPM, catchy synth hook, pumping beat, rap and sung chorus','EDM'],
  ['Synthwave','Synthwave, 100 BPM, retro analog arps, gated drums, neon night drive','EDM'],
  ['Hardstyle','Hardstyle, 150 BPM, distorted reverse-bass kick, euphoric lead, festival power','EDM'],
  ['Funkot','Funkot Indonesian hard house, 160 BPM, fast kick, pitched synth riff, party chants','EDM'],

  ['Pop Rock','Pop rock, 118 BPM, bright guitars, steady drums, singalong chorus','Rock'],
  ['Rock Anthem','Anthemic rock, 120 BPM, driving drums, crunchy guitars, stadium chorus','Rock'],
  ['Indie Rock','Indie rock, 112 BPM, jangly guitars, laid-back drums, earnest vocal','Rock'],
  ['Alternative Rock','Alternative rock, 125 BPM, heavy riffs, quiet-loud dynamic shifts, intense vocal','Rock'],
  ['Punk Rock','Punk rock, 180 BPM, fast power chords, raw drums, shouted vocals','Rock'],
  ['Hard Rock','Hard rock, 130 BPM, big riffs, gritty vocal, thunderous drums, guitar solo','Rock'],
  ['Emo Rock','Emo rock, 140 BPM, emotional vocal, melodic guitars, cathartic build','Rock'],
  ['Shoegaze','Shoegaze, 100 BPM, wall of fuzzy guitars, buried dreamy vocal','Rock'],
  ['Country Pop','Country pop, 105 BPM, twangy guitar, banjo, warm vocal, singalong hook','Rock'],
  ['Blues Rock','Blues rock, 95 BPM, soulful guitar bends, shuffle groove, gritty vocal','Rock'],

  ['Koplo Jawa','Dangdut koplo, 140 BPM, kendang ketipung groove, suling hook, groovy bass, energetic Javanese vocal','Nusantara'],
  ['Dangdut Remix DJ','Dangdut remix DJ, 135 BPM, koplo kendang, EDM drop, bass heavy, joget energy','Nusantara'],
  ['Koplo Reggae','Koplo reggae fusion, 100 BPM, kendang with offbeat skank, suling, relaxed joget','Nusantara'],
  ['Campursari','Campursari, 85 BPM, gamelan, keyboard, kendang, soft emotional Javanese vocal','Nusantara'],
  ['Dangdut Klasik','Classic Indonesian dangdut, 100 BPM, tabla, mandolin, flute, nostalgic vocal','Nusantara'],
  ['Pop Jawa Galau','Sad Javanese pop ballad, 72 BPM, acoustic guitar, strings, heartbroken vocal','Nusantara'],
  ['Keroncong','Keroncong, 80 BPM, ukulele cak and cuk, flute, cello, vintage warm vocal','Nusantara'],
  ['Gamelan Fusion','Gamelan fusion, 95 BPM, bonang, gender, modern electronic beat, cinematic','Nusantara'],
  ['Pop Sunda','Pop Sunda, 90 BPM, kacapi suling, gentle kendang, sweet vocal, serene highland mood','Nusantara'],
  ['Jaipong','Jaipong, 120 BPM, energetic kendang Sunda, rebab, lively dance rhythm','Nusantara'],
  ['Pop Melayu','Pop Melayu, 88 BPM, accordion, gambus, soft drums, romantic nostalgic vocal','Nusantara'],
  ['Pop Indonesia Galau','Indonesian pop ballad, 70 BPM, piano, strings, emotional heartbreak vocal','Nusantara'],
  ['Akustik Senja','Acoustic indie folk, 78 BPM, fingerpicked guitar, soft vocal, golden hour mood','Nusantara'],
  ['Hip-hop Jawa','Boom bap hip-hop, 90 BPM, Javanese rap flow, kendang samples, gritty bass','Nusantara'],

  ['Worship Ballad','Contemporary worship ballad, 70 BPM, piano, strings, building dynamics, uplifting','Religi & Chill'],
  ['Worship Anthem','Worship anthem, 76 BPM, big drums, soaring guitars, congregation singalong','Religi & Chill'],
  ['Qasidah Modern','Modern qasidah pop, 90 BPM, rebana frame drum, oud, warm choir, devotional','Religi & Chill'],
  ['Sholawat Modern','Modern sholawat, 80 BPM, soft rebana, warm strings, gentle choir, peaceful devotion','Religi & Chill'],
  ['Nasyid','Nasyid, 95 BPM, layered harmonies, light hand percussion, uplifting','Religi & Chill'],
  ['Lo-fi Hujan','Lo-fi chill, 70 BPM, rain ambience, mellow keys, vinyl crackle, dreamy','Religi & Chill'],
  ['Ambient Relax','Ambient, 60 BPM, soft evolving pads, gentle piano, calm and spacious, meditation','Religi & Chill'],
  ['Piano Instrumental','Solo piano instrumental, 70 BPM, emotional, gentle dynamics, cinematic and intimate','Religi & Chill']
];
const PRESETS = CORE.map(([n, c, k]) => [n, `${c}, ${SUF[k]}`, k]);
const BOOST = [
  ['Hook 15 detik', 'instantly memorable hook within the first 15 seconds'],
  ['Melodi orisinal', 'completely original melody and chord progression, unique signature sound'],
  ['Vokal ekspresif', 'clear expressive lead vocal with natural emotion and tasteful harmonies'],
  ['Build → Drop', 'dynamic arrangement with tension build and a satisfying drop'],
  ['Mix premium', 'studio-grade polished mix, wide stereo, punchy low end, crisp clean highs'],
  ['Aransemen berlapis', 'layered arrangement with evolving textures and surprising transitions'],
  ['Intro unik', 'distinctive attention-grabbing intro'],
  ['Bridge emosional', 'emotional bridge that lifts into a powerful final chorus']
];
const NEG_FRESH = 'generic, cliche melody, stock loop, copied melody, muddy mix, off-key, harsh distortion, robotic vocal, thin sound';
const CATS = ['Semua', ...new Set(PRESETS.map(p => p[2]))];
let presetCat = 'Viral';
function renderPresets() {
  $('presetCats').innerHTML = CATS.map(c => `<button type="button" class="cat ${c === presetCat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $('presetChips').innerHTML = PRESETS.map((p, i) => [p, i]).filter(([p]) => presetCat === 'Semua' || p[2] === presetCat)
    .map(([p, i]) => `<button type="button" class="chip" data-i="${i}">${esc(p[0])}</button>`).join('');
  updateDots();
}
$('presetCats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; presetCat = b.dataset.cat; renderPresets(); });
renderPresets();
function toggleStyle(text) {
  const cur = $('style').value.trim();
  if (cur.includes(text)) $('style').value = cur.replace(text, '').replace(/^[,\s]+|[,\s]+$/g, '').replace(/,\s*,/g, ',');
  else { const next = cur ? `${cur}, ${text}` : text; if (next.length > 1000) return toast('Style melebihi 1000 karakter'); $('style').value = next; }
  updateDots(); saveDraft();
}
$('boostChips').innerHTML = BOOST.map((b, i) => `<button type="button" class="chip boost" data-b="${i}">${esc(b[0])}</button>`).join('');
$('boostChips').addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b) toggleStyle(BOOST[Number(b.dataset.b)][1]); });
$('freshNeg').onclick = () => { const cur = $('negative').value.trim(); if (cur.includes(NEG_FRESH)) return; $('negative').value = cur ? `${cur}, ${NEG_FRESH}` : NEG_FRESH; saveDraft(); toast('Negative tags anti-klise ditambahkan'); };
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
  row._sync = () => { const auto = chip.classList.contains('on'); row.classList.toggle('is-auto', auto); val.textContent = auto ? 'Auto' : fmt(range.value); chip.textContent = auto ? 'Auto' : 'Reset'; };
  chip.onclick = () => { chip.classList.add('on'); row._sync(); saveDraft(); };                       // kembali ke Auto
  range.addEventListener('input', () => { chip.classList.remove('on'); row._sync(); saveDraft(); });  // geser = otomatis manual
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

/* ---------- form terpisah per mode + draft otomatis ---------- */
const FORM_DEFAULT = () => ({ type: 'vocal', gender: 'm', model: 'V6', title: '', l1: '', style: '', neg: '', variety: 2, persona: '', personaModel: 'style_persona', lab: {} });
function captureForm() {
  return { type, gender, model: $('model').value, title: $('title').value, l1: $('lyrics1').value, style: $('style').value, neg: $('negative').value,
    variety: Number($('variety').value), persona: $('personaId').value, personaModel: $('personaModel').value, lab: labSnapshot() };
}
function paintType() {
  document.querySelectorAll('#typeSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.type === type));
  document.querySelectorAll('#genderSwitch button').forEach(b => b.classList.toggle('selected', b.dataset.gender === gender));
}
function applyForm(f) {
  const d = { ...FORM_DEFAULT(), ...(f || {}) };
  type = d.type === 'instrumental' ? 'instrumental' : 'vocal'; gender = d.gender === 'f' ? 'f' : 'm';
  if (MODELS[d.model]) $('model').value = d.model;
  $('title').value = d.title; $('lyrics1').value = d.l1; $('style').value = d.style; $('negative').value = d.neg;
  $('variety').value = d.variety; $('variety').oninput();
  $('personaId').value = d.persona; $('personaModel').value = d.personaModel || 'style_persona';
  ['style_weight', 'weirdness_constraint', 'audio_weight', 'duration'].forEach(n => setLab(n, d.lab?.[n] ?? null));
  paintType(); setTab(1); updateDots();
}
function saveDraft() {
  clearTimeout(saveDraft.t);
  saveDraft.t = setTimeout(() => ls.set(DRAFT, { v: 2, mode, method, forms: { ...forms, [mode]: captureForm() } }), 400);
}
function loadDraft() {
  const d = ls.get(DRAFT, null);
  if (d?.v === 2) { forms = d.forms || {}; mode = d.mode === 'cover' ? 'cover' : 'create'; method = d.method === 'cover' ? 'cover' : 'vocals'; }
  else if (d) { forms.create = { type: d.type, gender: d.gender, model: d.model, title: d.title, l1: d.l1, style: d.style, neg: d.neg, variety: d.variety, persona: d.persona, personaModel: d.personaModel, lab: d.lab }; }
  applyForm(forms[mode]);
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
function findTracks(o, depth = 0) {   // cari array track audio di bentuk respons apa pun
  if (!o || depth > 6) return [];
  if (typeof o === 'string') { try { return findTracks(JSON.parse(o), depth + 1); } catch { return /^https?:\/\//.test(o) ? [{ audio_url: o }] : []; } }
  const urlOf = (x) => x && typeof x === 'object' && (x.audio_url || x.audioUrl || x.stream_audio_url || x.streamAudioUrl || x.source_audio_url || x.sourceAudioUrl);
  if (Array.isArray(o)) {
    const hit = o.filter(urlOf); if (hit.length) return hit;
    if (o.length && o.every(x => typeof x === 'string' && /^https?:\/\//.test(x))) return o.map(u => ({ audio_url: u }));
    for (const x of o) { const r = findTracks(x, depth + 1); if (r.length) return r; }
    return [];
  }
  if (typeof o === 'object') {
    for (const k of ['response', 'data', 'sunoData', 'resultJson', 'resultUrls', 'tracks', 'result']) if (o[k] != null) { const r = findTracks(o[k], depth + 1); if (r.length) return r; }
    for (const v of Object.values(o)) if (v && typeof v === 'object') { const r = findTracks(v, depth + 1); if (r.length) return r; }
  }
  return [];
}
function parseTracks(record) {
  return findTracks(record?.data).map(x => ({
    id: x.id || '', url: x.audio_url || x.audioUrl || x.stream_audio_url || x.streamAudioUrl || x.source_audio_url || x.sourceAudioUrl,
    image: x.image_url || x.imageUrl || x.cover || '', duration: Number(x.duration) || 0
  }));
}
function buildPayload(it) {
  const m = it.kind === 'cover' ? (it.method || 'cover') : 'create', lab = it.lab || {};
  const input = { model: it.model, title: it.apiTitle.slice(0, 80), variety: it.variety };
  if (m === 'create') { input.custom_mode = true; input.instrumental = it.instrumental; }
  else if (m === 'cover') { input.instrumental = it.instrumental; input.upload_url = it.sourceUrl; }
  else { input.upload_url = it.sourceUrl; input.negative_tags = it.negative || 'low quality, noise'; }   // Add Vocals: negative_tags wajib
  if (it.style) input.style = it.style;
  if (!it.instrumental) { input.lyrics = it.lyrics; input.vocal_gender = it.gender; }
  if (it.negative && m !== 'vocals') input.negative_tags = it.negative;
  if (lab.style_weight != null) input.style_weight = lab.style_weight;
  if (lab.weirdness_constraint != null) input.weirdness_constraint = lab.weirdness_constraint;
  if (m !== 'create' && !it.instrumental && lab.audio_weight != null) input.audio_weight = lab.audio_weight;
  if (m !== 'vocals' && lab.duration != null) input.duration = lab.duration;
  if (m !== 'vocals' && it.persona) { input.persona_id = it.persona; input.persona_model = it.personaModel || 'style_persona'; }
  return { model: m === 'create' ? 'ai-music-api/generate' : m === 'cover' ? 'ai-music-api/upload-and-cover-audio' : 'ai-music-api/add-vocals', input };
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
function addTaskRow(label) {
  const d = document.createElement('div'); d.className = 'task-line';
  d.innerHTML = `<span title="${esc(label)}">${esc(label)}</span><code>—</code><em>menunggu…</em>`;
  $('taskList').append(d); return d;
}
function updateTaskBox() {
  $('taskBox').classList.toggle('hidden', activeTasks === 0);
  $('taskTitle').textContent = `${activeTasks} task berjalan`;
}
async function runTask(item, row) {
  const em = row.querySelector('em');
  const setState = (t, pr) => { em.textContent = (STATE_ID[t] || t) + (pr >= 1 && pr <= 100 && t !== 'success' ? ` · ${Math.round(pr)}%` : ''); };
  try {
    setState('mengirim…');
    try { item.taskId = await createTask(item); }
    finally { reserved[item.keyId] = Math.max(0, (reserved[item.keyId] || 0) - TASK_COST); }
    bumpCredit(item.keyId, -TASK_COST);
    row.querySelector('code').textContent = item.taskId; saveLibrary();
    const { tracks, spent } = await pollItem(item, setState);
    applyTracks(item, tracks, spent);
    setState('selesai');
    return tracks.length;
  } catch (e) { Object.assign(item, { status: 'fail', error: e.message || 'Gagal' }); setState('gagal'); throw e; }
  finally { saveLibrary(); renderLibrary(); if (selectedId === item.id) renderDetail(); }
}

async function generate() {
  hideError();
  const cover = mode === 'cover', instrumental = type === 'instrumental' && !(cover && method === 'vocals');
  const tasks = taskCount(), cost = jobCost();
  const lyr = [$('lyrics1').value.trim()];
  let title = $('title').value.trim(), style = $('style').value.trim();
  if (!title && cover && source) title = source.name.replace(/\.[^.]+$/, '').slice(0, 72);
  if (!title) return showError('Masukkan judul terlebih dahulu.');
  if ((!cover || method === 'vocals') && !style) return showError('Style utama wajib diisi' + (cover ? ' untuk mode Soundnya + Liriknya.' : '.'));
  if (cover) {
    if (!source) return showError('Unggah lagu sumber terlebih dahulu.');
    if (!instrumental && !lyr[0]) { setTab(1); return showError('Lirik Baru wajib diisi — inilah yang menggantikan lirik lagu aslimu.'); }
  } else if (!instrumental) {
    if (!lyr[0]) { setTab(1); return showError('Lirik masih kosong.'); }
  }
  if (!keys.length) { showError('Tambahkan API key Kie.ai terlebih dahulu.'); return openSettings(); }
  if (Date.now() - lastGen < 1200) return toast('Tunggu sebentar, klik kedua terlalu cepat');
  lastGen = Date.now();

  await autoSync(8000);                         // saldo terbaru dari server (dilewati bila baru saja sinkron)
  const alloc = allocate(tasks);
  if (!alloc.keys) {
    renderKeyUI();
    const bal = keys.map(k => `API #${keyNo(k.id)} = ${nf.format(Math.max(0, (creditOf(k.id) ?? 0) - (reserved[k.id] || 0)))}`).join(', ');
    return showError(`Kredit tidak cukup. ${tasks} task × ${TASK_COST} = ${cost} kredit, dan 1 task butuh minimal ${TASK_COST} kredit dalam satu key.\nSaldo tersedia: ${bal}.`);
  }
  alloc.keys.forEach(k => { reserved[k.id] = (reserved[k.id] || 0) + TASK_COST; });   // kunci saldo agar generate berikutnya tidak bentrok
  const common = {
    kind: cover ? 'cover' : 'create', method: cover ? method : 'create', base: title, style, negative: $('negative').value.trim(), variety: Number($('variety').value), model: $('model').value,
    instrumental, gender, lab: labSnapshot(), persona: $('personaId').value.trim(), personaModel: $('personaModel').value,
    srcName: cover ? source.name : '', sourceUrl: cover ? source.url : ''
  };
  const slots = [null];
  const items = slots.map((slot, i) => {
    const it = {
      ...common, id: uid(), slot, showSlot: false, status: 'pending', createdAt: Date.now(), liked: false,
      keyId: alloc.keys[i].id, keyNo: keyNo(alloc.keys[i].id),
      lyrics: instrumental ? '' : lyr[0]
    };
    it.apiTitle = title; it.title = mkTitle(it, '', false);
    return it;
  });
  library.unshift(...items); saveLibrary();
  filter = 'all'; query = ''; $('search').value = ''; syncFilterUI();
  selectedId = items[0].id; renderLibrary(); renderDetail(); renderKeyUI();
  toast(`${items.length === 2 ? '2 task' : '1 task'} dikirim — boleh generate lagi`);

  // jalan di latar belakang: tombol tetap aktif, tidak perlu menunggu selesai
  items.forEach((it) => {
    const row = addTaskRow(it.title.length > 26 ? it.title.slice(0, 25) + '…' : it.title);
    activeTasks++; updateTaskBox();
    runTask(it, row)
      .then((n) => toast(`${n} lagu selesai: ${it.base}`))
      .catch((e) => showError(`${it.title}: ${e.message || 'gagal'}`, true))
      .finally(() => { activeTasks--; setTimeout(() => row.remove(), 3500); updateTaskBox(); renderKeyUI(); autoSync(4000); });
  });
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
const covBadge = (t) => t.kind !== 'cover' ? '' : `<span class="badge cov">${t.method === 'vocals' ? '+ Vokal' : 'Cover'}</span>`;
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
      <div class="badges">${badgeStatus(t)}${covBadge(t)}<span class="badge">${t.instrumental ? 'Instrumental' : 'Vokal'}</span><span class="badge">${esc(MODELS[t.model] || t.model)}</span></div>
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
  if (view === 'video') renderVSongs();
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
  const target = cover ? 'cover' : 'create';
  if (target !== mode) { forms[mode] = captureForm(); mode = target; applyForm(forms[target]); }
  if (cover) method = t.method === 'cover' ? 'cover' : 'vocals';
  setGender(t.gender || 'm'); setType(t.instrumental ? 'instrumental' : 'vocal');
  $('model').value = t.model; $('title').value = baseOf(t).slice(0, 72); $('style').value = t.style || ''; $('negative').value = t.negative || '';
  if (t.variety != null) { $('variety').value = t.variety; $('variety').oninput(); }
  ['style_weight', 'weirdness_constraint', 'audio_weight', 'duration'].forEach(n => setLab(n, t.lab?.[n] ?? null));
  $('personaId').value = t.persona || ''; if (t.personaModel) $('personaModel').value = t.personaModel;
  $('lyrics1').value = t.lyrics || ''; setTab(1);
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
        <div class="d-meta">${badgeStatus(t)}${covBadge(t)}<span class="badge">${t.instrumental ? 'Instrumental' : 'Vokal'}</span><span class="badge">${esc(MODELS[t.model] || t.model)}</span>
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
      <span>Jenis</span><b>${t.kind !== 'cover' ? 'Lagu baru' : t.method === 'vocals' ? 'Soundnya + lirik baru' : 'Cover lagu lengkap'}${t.ver ? ` · Versi ${esc(t.ver)}` : ''}</b>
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

/* ====================================================
   VIDEO GRID
   ==================================================== */
const VG_KEY = 'klp.vgrid.v1';
const vg = Object.assign({ mode: 'split', source: null, cells: [true, true, true, true], shuffle: false, songs: [], videos: [null, null, null, null], layout: 'grid', profile: '720', kf: 2, name: '', dir: '', audio: true, engine: 'gpu', load: 'adem', seq: false, turbo: true, fxTurbo: true, par: 2, hw: false, one: false, tf: { z: 1, x: 0.5, y: 0.5 }, tfs: [0, 1, 2, 3].map(() => ({ z: 1, x: 0.5, y: 0.5 })) }, ls.get(VG_KEY, {}));
if (!Array.isArray(vg.tfs) || vg.tfs.length !== 4) vg.tfs = [0, 1, 2, 3].map(() => ({ z: 1, x: 0.5, y: 0.5 }));   // zoom/geser tiap bagian (mode Bagi 2×2) sendiri-sendiri
const DEF_TF = () => ({ z: 1, x: 0.5, y: 0.5 });
const resetAllTf = () => { vg.tf = DEF_TF(); vg.tfs = [0, 1, 2, 3].map(DEF_TF); };
const CBR = { '720': '720 · 2500 · 30fps', '1080': '1080 · 6500 · 30fps' };
let vGpu = null;   // {engine, label, cores} hasil deteksi
if (!Array.isArray(vg.cells) || vg.cells.length !== 4) vg.cells = [true, true, true, true];
vg.sMin = Math.max(0, parseInt(vg.sMin, 10) || 0); vg.sMax = Math.max(0, parseInt(vg.sMax, 10) || 0);   // v10.41: jumlah lagu per render (0 = semua)
if (vg.parVer !== 1) { vg.par = 0; vg.parVer = 1; }   // v10.39: default "Otomatis" = jumlah video yang dirender bersamaan sama dengan jumlah bagian aktif
if (vg.shuffleV !== 2) { vg.shuffle = true; vg.shuffleV = 2; }   // v1.13.1: acak urutan lagu jadi default
const CELLS = ['Kiri atas', 'Kiri bawah', 'Kanan atas', 'Kanan bawah'];   // v10.34: 1 kiri atas · 2 kiri bawah · 3 kanan atas · 4 kanan bawah
const vOne = () => vg.mode === 'split' && !!vg.one;   // mode 1 penuh: seluruh video jadi 1 video (tanpa dibagi 2×2); set efek = set "gabungan" (4)
if (!Array.isArray(vg.videos) || vg.videos.length !== 4) vg.videos = [null, null, null, null];
if (!Array.isArray(vg.songs)) vg.songs = [];
let vRendering = false, vQuery = '';
const vErr = (m) => toast(m, 9000);
const saveVG = () => ls.set(VG_KEY, vg);
const vSong = (sid) => library.find(t => t.id === sid && t.status === 'success' && t.url);
const vRes = (e) => e.local ? e.local : vSong(e.id);   // entri playlist: lagu Library atau file dari komputer

/* ---- v10.42: putar lagu langsung dari playlist Video Grid (tombol ▶ per baris, lanjut otomatis ke lagu berikutnya) ---- */
const vpAudio = new Audio(); let vpU = null;
const vpFileUrl = (p) => window.composer.mediaUrl ? window.composer.mediaUrl(p)
  : /^(blob:|https?:|file:)/i.test(p) ? p : 'file:///' + encodeURI(String(p).replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F');
const vpSrc = (e) => e.local ? vpFileUrl(e.local.path) : (vSong(e.id)?.url || '');
function vpPauseOthers() { for (const f of [() => $('audio').pause(), () => srcAudio.pause(), () => ytAudio.pause()]) { try { f(); } catch { /* belum siap */ } } }
function vpStop() { vpAudio.pause(); vpAudio.removeAttribute('src'); const had = vpU; vpU = null; if (had) renderVPlaylist(); }
function vpPlay(e) {
  if (vpU === e.u) { vpAudio.paused ? vpAudio.play().catch(() => { /* diabaikan */ }) : vpAudio.pause(); return; }
  const url = vpSrc(e); if (!url) return toast('Lagu ini tidak bisa diputar');
  vpPauseOthers(); vpU = e.u; vpAudio.src = url;
  vpAudio.play().catch(er => { toast('Tidak bisa memutar: ' + er.message); vpU = null; renderVPlaylist(); });
  renderVPlaylist();
}
function vpNext() { const i = vg.songs.findIndex(x => x.u === vpU), nx = i >= 0 ? vg.songs[i + 1] : null; if (nx) { vpU = null; vpPlay(nx); } else vpStop(); }
vpAudio.addEventListener('ended', vpNext);
vpAudio.addEventListener('timeupdate', () => { const e = vg.songs.find(x => x.u === vpU); if (e && e.limit > 0 && vpAudio.currentTime >= e.limit) vpNext(); });   // hormati batas durasi per lagu
['play', 'pause'].forEach(ev => vpAudio.addEventListener(ev, () => { if (vpU) renderVPlaylist(); }));
$('audio').addEventListener('play', () => { try { vpAudio.pause(); } catch { /* belum siap */ } });

function showView(v) {
  view = v;
  $('panes').classList.toggle('hidden', v !== 'compose');
  $('videoView').classList.toggle('hidden', v !== 'video');
  $('ytView').classList.toggle('hidden', v !== 'yt');
  if (v !== 'yt') { try { ytAudio.pause(); } catch { /* belum siap */ } }
  if (v !== 'video') { try { vpAudio.pause(); } catch { /* belum siap */ } }
  applyLayout();
  if (v === 'video') { renderVideoView(); detectGpuOnce(); }
  if (v === 'yt') renderYtView();
}
$('navVideo').onclick = () => showView('video');

function renderVSongs() {
  const q = vQuery.trim().toLowerCase();
  const list = library.filter(t => t.status === 'success' && t.url && (!q || `${t.title} ${t.style}`.toLowerCase().includes(q)));
  $('vSongList').innerHTML = list.length ? list.map(t => `
    <div class="vrow" data-id="${t.id}">
      ${coverHtml(t)}
      <div class="vrow-b"><div class="t" title="${esc(t.title)}">${esc(t.title)}</div><div class="s">${t.duration ? fmtTime(t.duration) : '—'}${t.instrumental ? ' · Instrumental' : ''}</div></div>
      <div class="vrow-a"><button data-vact="play" title="Putar">${icon('play', 'xs')}</button><button class="add" data-vact="add" title="Masukkan ke playlist">+</button></div>
    </div>`).join('') : `<div class="empty"><div class="empty-ic">${icon('note', 'lg')}</div><b>Belum ada lagu</b><p>Lagu yang sudah selesai dibuat akan muncul di sini.</p></div>`;
}
const vEff = (e) => { const d = vRes(e).duration || 0; return e.limit > 0 ? (d > 0 ? Math.min(d, e.limit) : e.limit) : d; };   // durasi efektif (setelah dipotong)
function parseDur(str) {   // "5" = 5 menit · "5,5" = 5,5 menit · "5:30" = 5 mnt 30 dtk · "1:02:03" = jam:mnt:dtk
  const t = String(str).trim().replace(',', '.'); if (!t) return 0;
  const p = t.split(':').map(Number); if (p.some(x => !Number.isFinite(x) || x < 0)) return NaN;
  if (p.length === 1) return p[0] * 60;
  if (p.length === 2) return p[0] * 60 + p[1];
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  return NaN;
}
function renderVPlaylist() {
  vg.songs = vg.songs.filter(e => vRes(e));
  if (vpU && !vg.songs.some(x => x.u === vpU)) { vpAudio.pause(); vpAudio.removeAttribute('src'); vpU = null; }
  const total = vg.songs.reduce((s, e) => s + vEff(e), 0);
  $('vTotal').textContent = `${vg.songs.length} lagu · ${fmtTime(total)}`;
  $('vPlaylist').innerHTML = vg.songs.length ? vg.songs.map((e, i) => {
    const t = vRes(e);
    const vpOn = vpU === e.u, vpNow = vpOn && !vpAudio.paused;
    return `<div class="vrow${vpOn ? ' vp-on' : ''}" data-u="${e.u}"><span class="idx">${i + 1}</span>
      <div class="vrow-b"><div class="t" title="${esc(t.title)}">${esc(t.title)}${e.local ? '<span class="tag-local">KOMPUTER</span>' : ''}</div><div class="s">Durasi <input class="vdur${e.limit > 0 ? ' cut' : ''}" data-vdur value="${t.duration || e.limit ? fmtTime(vEff(e)) : ''}" placeholder="m:ss" title="Ketik menit (5) atau m:ss (5:30). Kosongkan / isi sama dengan durasi asli = lagu penuh. Render hanya sebanyak ini.">${t.duration ? '/ ' + fmtTime(t.duration) : ''}${e.limit > 0 ? ' ✂' : ''}</div></div>
      <div class="vrow-a"><button data-vact="play" class="${vpNow ? 'on' : ''}" title="${vpNow ? 'Jeda' : 'Putar lagu ini'}">${vpNow ? '❚❚' : icon('play', 'xs')}</button><button data-vact="up" ${i === 0 ? 'disabled' : ''}>↑</button><button data-vact="down" ${i === vg.songs.length - 1 ? 'disabled' : ''}>↓</button><button data-vact="rm" title="Hapus">✕</button></div></div>`;
  }).join('') : `<div class="empty"><div class="empty-ic">${icon('layers', 'lg')}</div><b>Playlist kosong</b><p>Tekan + pada lagu di kiri. Video akan berdurasi sama dengan total lagu.</p></div>`;
  const split = vg.mode === 'split', n = vOne() ? 1 : vg.cells.filter(Boolean).length;
  const ok = vg.songs.length && (split ? (vg.source || bdNoVideo()) && n : (vg.videos.some(Boolean) || bdNoVideo())) && vg.dir;
  $('vRender').disabled = vRendering || !ok;
  $('vRenderLabel').textContent = vRendering ? 'SEDANG MERENDER…' : !vg.dir ? 'PILIH FOLDER DULU' : split ? `RENDER ${n} VIDEO${total && !(vg.shuffle && songRange(vg.songs.filter(vRes).length).active) ? ' · @' + fmtTime(total) : ''}` : `RENDER VIDEO${total ? ' · ' + fmtTime(total) : ''}`;
  renderVSplitHint(total);
  return total;
}
function renderVPreview() {
  const el = $('vPreview'); el.className = 'vprev layout-' + vg.layout;
  el.innerHTML = vg.videos.map((v, i) => `<button class="vcell" data-slot="${i}" title="Pilih video untuk slot ${i + 1}"><span class="vnum">${i + 1}</span>${v ? `<video src="${esc(v.url)}" muted loop autoplay playsinline></video>` : '+ Video'}</button>`).join('');
  $('vSlots').innerHTML = vg.videos.map((v, i) => `<div class="vslot"><b>${i + 1}</b><span class="${v ? '' : 'empty-s'}" title="${esc(v?.path || '')}">${v ? esc(v.name) : 'Kosong (hitam)'}</span>
    <button class="small-btn" data-slot="${i}" data-sact="pick">${v ? 'Ganti' : 'Pilih'}</button>${v ? `<button class="small-btn danger" data-slot="${i}" data-sact="rm">✕</button>` : ''}</div>`).join('');
  document.querySelectorAll('#vLayout button').forEach(b => b.classList.toggle('selected', b.dataset.v === vg.layout));
  renderOvSrc();
}
function renderVRange(rg) {
  const n = rg.n, off = !vg.shuffle;
  $('vRange').classList.toggle('off', off);
  $('vMin').disabled = $('vMax').disabled = off;
  if (document.activeElement !== $('vMin')) $('vMin').value = vg.sMin || '';
  if (document.activeElement !== $('vMax')) $('vMax').value = vg.sMax || '';
  $('vMin').max = $('vMax').max = n || '';
  $('vRangeInfo').textContent = off ? 'Aktifkan "Acak tiap video" untuk memakai pengaturan ini.'
    : !n ? 'Tambahkan lagu ke playlist dulu.'
    : rg.active ? `Playlist ${n} lagu → tiap render ${rg.lo === rg.hi ? rg.lo : rg.lo + '–' + rg.hi} lagu acak.` : `Playlist ${n} lagu → tiap render memakai semua lagu.`;
}
function renderVSplitHint(total) {
  const rg = songRange(vg.songs.filter(vRes).length), rangeOn = vg.shuffle && rg.active;
  const perDur = (t, lead) => rangeOn ? `, tiap video berisi ${rg.lo === rg.hi ? rg.lo : rg.lo + '–' + rg.hi} lagu acak (durasinya mengikuti isi lagu)` : (t ? `${lead} ${fmtTime(t)} (total lagu)` : '');
  renderVRange(rg);
  const n = vg.cells.filter(Boolean).length;
  if (vOne()) { $('vSplitHint').textContent = !vg.source ? 'Upload 1 video. Mode 1 penuh: hasilnya 1 video utuh 16:9 (tidak dibagi). Zoom/geser langsung di kotak video (scroll = zoom, seret = geser). Tab efek 1–4 = 4 set efek berkanvas penuh yang ditumpuk di video yang sama. Mau zoom/geser berbeda-beda per tab? Pakai mode Bagi 2×2.' : `1 video utuh akan dirender${perDur(total, ', berdurasi')}, di-loop sampai lagu habis. Efek diatur di tab 1–4 (4 set efek berkanvas penuh, ditumpuk di video yang sama).`; return; }
  $('vSplitHint').textContent = !vg.source ? 'Upload 1 video 16:9 biasa. Tab 1–4 (kiri atas, kiri bawah, kanan atas, kanan bawah) masing-masing menampilkan video penuh; atur zoom/geser tiap tab sendiri-sendiri (scroll = zoom, seret = geser). Tiap bagian yang aktif dirender jadi 1 video 16:9 sendiri.'
    : `${n} video akan dirender${perDur(total, ', masing-masing berdurasi')}. Tiap video = video penuh dengan zoom/geser tab-nya sendiri, di-loop sampai lagu habis. ${vg.shuffle ? 'Urutan lagu diacak berbeda untuk tiap video dan diacak ulang setiap kali render.' : 'Urutan lagu sesuai playlist.'}`;
}
/* ---- zoom + geser video sumber langsung di kotak (scroll = zoom, seret = geser, cubit 2 jari di HP) ---- */
const SRC_TA = 16 / 9;                                           // bingkai selalu 16:9
const srcAr = () => vg.source && vg.source.ar > 0 ? vg.source.ar : SRC_TA;
const srcCell = () => vg.fx && vg.fx.tab >= 0 && vg.fx.tab < 4 ? vg.fx.tab : 0;   // bagian (tab) yang sedang dilihat
const srcView = () => ({ k: 1, col: 0, row: 0 });   // v10.36: kotak = seluruh video (full) untuk tab aktif; tiap tab punya zoom/geser sendiri
const srcTfGet = () => vOne() ? vg.tf : vg.tfs[srcCell()];   // 1 penuh: 1 zoom/geser untuk seluruh video · Bagi 2×2: zoom/geser tiap tab sendiri
const srcTfPut = (t) => { if (vOne()) vg.tf = t; else vg.tfs[srcCell()] = t; };
const srcTfFix = () => { const t = OV.sanitizeTf(srcTfGet(), srcAr(), SRC_TA); srcTfPut(t); return t; };
const srcTfIsDefault = () => { const t = srcTfFix(); return t.z <= 1.0005 && Math.abs(t.x - 0.5) < 0.0005 && Math.abs(t.y - 0.5) < 0.0005; };
function srcTfRect() { const t = srcTfFix(), d = OV.tfDims(srcAr(), SRC_TA), vw = d.cw * t.z, vh = d.ch * t.z; return { t, vw, vh, left: t.x - vw / 2, top: t.y - vh / 2 }; }
const srcTfStyle = () => { const r = srcTfRect(), V = srcView(); return `width:${r.vw * V.k * 100}%;height:${r.vh * V.k * 100}%;left:${(V.k * r.left - V.col) * 100}%;top:${(V.k * r.top - V.row) * 100}%`; };
function srcTfApply() {   // perbarui kotak editor + preview stage tanpa menggambar ulang (video tidak restart)
  const r = srcTfRect(), v = document.querySelector('#vSrcBox .vsrc video');
  if (v) { const V = srcView(); Object.assign(v.style, { width: r.vw * V.k * 100 + '%', height: r.vh * V.k * 100 + '%', left: (V.k * r.left - V.col) * 100 + '%', top: (V.k * r.top - V.row) * 100 + '%' }); }
  const b = document.querySelector('#vSrcBox .vtf-reset'); if (b) { b.classList.toggle('hidden', srcTfIsDefault()); b.textContent = '↺ ' + Math.round(r.t.z * 100) + '%'; }
  const sv = vg.fx && $("fxBg") && $("fxBg").querySelector('.ov-vid video.q');
  if (sv) { const k = 1, col = 0, row = 0; Object.assign(sv.style, { width: r.vw * k * 100 + '%', height: r.vh * k * 100 + '%', left: (k * r.left - col) * 100 + '%', top: (k * r.top - row) * 100 + '%' }); }
}
let srcSaveT = 0;
function srcTfSet(z, x, y) { srcTfPut({ z, x, y }); srcTfFix(); srcTfApply(); clearTimeout(srcSaveT); srcSaveT = setTimeout(saveVG, 250); }
function srcTfZoomAt(newZ, ax, ay) {   // zoom dengan titik (ax, ay) pada bingkai (0..1) tetap diam
  const V = srcView(); ax = (ax + V.col) / V.k; ay = (ay + V.row) / V.k;   // titik di kotak -> titik di bingkai penuh
  const r = srcTfRect(), z = Math.min(OV.TF_MAX, Math.max(1, newZ)), d = OV.tfDims(srcAr(), SRC_TA);
  const u = (ax - r.left) / r.vw, v = (ay - r.top) / r.vh, nw = d.cw * z, nh = d.ch * z;
  srcTfSet(z, ax - u * nw + nw / 2, ay - v * nh + nh / 2);
}
const srcProbing = new Set();   // sumber yang sedang dibaca aspeknya (jangan disimpan ke localStorage)
function ensureSrcAr() {   // aspek asli video (untuk menghitung bingkai); dibaca sekali lalu disimpan
  const src = vg.source; if (!src || src.ar > 0 || srcProbing.has(src.url)) return;
  srcProbing.add(src.url);
  const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
  const done = () => { srcProbing.delete(src.url); v.removeAttribute('src'); v.load(); };
  v.onloadedmetadata = () => { if (v.videoWidth > 0 && v.videoHeight > 0 && vg.source === src) { src.ar = v.videoWidth / v.videoHeight; srcTfFix(); saveVG(); srcTfApply(); } done(); };
  v.onerror = done;
  v.src = src.url;
}
let srcMoved = false;
(function srcEditor() {
  const box = $('vSrcBox'), pts = new Map();
  let g = null;   // gesture: { rect, tf0, d0, mx, my }
  const frame = (e) => e.target.closest && e.target.closest('.vsrc');
  const begin = (fr) => {
    const rect = fr.getBoundingClientRect(), a = [...pts.values()];
    g = { rect, tf0: { ...srcTfFix() }, p0: a[0] ? { ...a[0] } : null, d0: a.length > 1 ? Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y) : 0, fr };
  };
  box.addEventListener('pointerdown', (e) => {
    const fr = frame(e); if (!fr || vRendering || e.button > 0 || e.target.closest('.vtf-reset')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); srcMoved = false; begin(fr);
    fr.classList.add('grab');
    const move = (ev) => {
      if (!pts.has(ev.pointerId) || !g) return;
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const a = [...pts.values()], R = g.rect;
      if (a.length >= 2 && g.d0 > 0) {   // cubit 2 jari = zoom
        const d = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y), mx = ((a[0].x + a[1].x) / 2 - R.left) / R.width, my = ((a[0].y + a[1].y) / 2 - R.top) / R.height;
        srcMoved = true; srcTfPut({ ...g.tf0 }); srcTfZoomAt(g.tf0.z * d / g.d0, mx, my);
      } else if (a.length === 1 && g.p0) {   // seret = geser (video ikut jari)
        const dx = a[0].x - g.p0.x, dy = a[0].y - g.p0.y;
        if (!srcMoved && Math.hypot(dx, dy) < 4) return;   // di bawah 4px = klik biasa (aktif/matikan bagian grid)
        srcMoved = true; const V = srcView(); srcTfSet(g.tf0.z, g.tf0.x + dx / R.width / V.k, g.tf0.y + dy / R.height / V.k);
      }
    };
    const up = (ev) => {
      if (!pts.has(ev.pointerId)) return;
      pts.delete(ev.pointerId);
      if (pts.size) { const f = g && g.fr; if (f) begin(f); return; }   // masih ada 1 jari: lanjut geser dari posisi sekarang
      g = null; fr.classList.remove('grab');
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (srcMoved) { clearTimeout(srcSaveT); saveVG(); srcTfApply(); setTimeout(() => { srcMoved = false; }, 60); }   // flag menahan klik yang menyusul setelah seret
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
  box.addEventListener('wheel', (e) => {
    const fr = frame(e); if (!fr || vRendering) return;
    e.preventDefault();
    const R = fr.getBoundingClientRect();
    srcTfZoomAt(srcTfFix().z * Math.exp(-e.deltaY * 0.0015), (e.clientX - R.left) / R.width, (e.clientY - R.top) / R.height);
    clearTimeout(srcEditor.t); srcEditor.t = setTimeout(() => { saveVG(); }, 200);
  }, { passive: false });
})();
function srcTfReset() { srcTfPut(DEF_TF()); saveVG(); srcTfApply(); }
function renderVSplit() {
  const box = $('vSrcBox');
  if (!vg.source) box.innerHTML = `<button class="vdrop" id="vPickSrc">${icon('upload', 'lg')}<span>Pilih video 16:9</span><small>Video biasa (mp4 / mov / mkv / webm). Setelah masuk, otomatis dibagi grid 2×2.</small></button>`;
  else box.innerHTML = `${vOne() ? '' : `<div class="vsrctabs">${[0, 1, 2, 3].map(i => `<button class="vst${i === srcCell() ? ' sel' : ''}${vg.cells[i] ? '' : ' off'}" data-stab="${i}" title="${vg.cells[i] ? '' : 'Bagian ini tidak dirender'}">${i + 1} · ${CELLS[i]}${vg.cells[i] ? '' : ' (skip)'}</button>`).join('')}</div>`}<div class="vsrc" title="Scroll = zoom · seret = geser · cubit 2 jari = zoom"><video src="${esc(vg.source.url)}" muted loop autoplay playsinline style="${srcTfStyle()}"></video><button class="vtf-reset${srcTfIsDefault() ? ' hidden' : ''}" title="Kembalikan zoom & posisi">↺ ${Math.round(srcTfFix().z * 100)}%</button></div>
    <div class="vsrcbar"><span title="${esc(vg.source.path)}">${esc(vg.source.name)}</span><button class="small-btn" id="vPickSrc">Ganti</button><button class="small-btn danger" id="vRmSrc">✕</button></div>`;
  if (vg.source) ensureSrcAr();
  document.querySelectorAll('#vDiv button').forEach(b => b.classList.toggle('selected', (b.dataset.v === '1') === vOne()));
  $('vCountRow').classList.toggle('hidden', vOne());
  document.querySelectorAll('#vCount button').forEach(b => b.classList.toggle('selected', b.dataset.v === 'all' ? vg.cells.every(Boolean) : !!vg.cells[Number(b.dataset.v) - 1]));
  document.querySelectorAll('#vShuffle button').forEach(b => b.classList.toggle('selected', (b.dataset.v === '1') === !!vg.shuffle));
  renderOvSrc();
}
function renderVMode() {
  document.querySelectorAll('#vMode button').forEach(b => b.classList.toggle('selected', b.dataset.v === vg.mode));
  $('vSplit').classList.toggle('hidden', vg.mode !== 'split');
  $('vCompose').classList.toggle('hidden', vg.mode !== 'compose');
  renderOvSrc();
}
const useGpu = () => vg.engine === 'gpu' && !!vGpu?.engine;
function renderVOpts() {
  document.querySelectorAll('#vProfile button').forEach(b => b.classList.toggle('selected', b.dataset.v === vg.profile));
  $('vCbrMeta').textContent = CBR[vg.profile];
  document.querySelectorAll('#vKf button').forEach(b => b.classList.toggle('selected', Number(b.dataset.v) === vg.kf));
  document.querySelectorAll('#vLoad button').forEach(b => b.classList.toggle('selected', b.dataset.v === vg.load));
  if ($('vName').value !== vg.name) $('vName').value = vg.name;
  $('vDir').textContent = vg.dir || 'Belum dipilih'; $('vDir').classList.toggle('set', !!vg.dir); $('vDir').title = vg.dir;
  $('vAudio').checked = !!vg.audio;
  const nJobs = vg.mode === 'split' && !vOne() ? Math.max(1, vg.cells.filter(Boolean).length) : 1, auto = !(vg.par > 0), par = auto ? 4 : Math.min(Math.max(1, vg.par | 0), 4);
  document.querySelectorAll('#vPar button').forEach(b => b.classList.toggle('selected', Number(b.dataset.v) === (auto ? 0 : par)));
  $('vParHint').textContent = vg.mode !== 'split' ? 'Mode Susun 4 video menghasilkan 1 video, jadi tidak ada yang dirender bersamaan.'
    : `${auto ? `Otomatis: ${nJobs} video` : `${Math.min(par, nJobs)} dari ${nJobs} video`} dirender bersamaan. Makin banyak makin cepat secara total, tapi CPU dan RAM makin terpakai (lagu panjang × 4 bersamaan butuh RAM besar). Jika PC lag atau render gagal, turunkan angkanya.`;
  $('vHw').checked = !!vg.hw;
  const gpuBtn = document.querySelector('#vEngine [data-v="gpu"]');
  gpuBtn.disabled = vGpu ? !vGpu.engine : true;
  document.querySelectorAll('#vEngine button').forEach(b => b.classList.toggle('selected', (b.dataset.v === 'gpu') === useGpu()));
  $('vEngineHint').textContent = !vGpu ? 'Mendeteksi GPU…'
    : vGpu.engine ? (useGpu() ? `GPU terdeteksi: ${vGpu.label}. Encoding memakai chip khusus di GPU, jadi CPU hampir tidak terpakai. Jika GPU gagal, otomatis pindah ke CPU.` : `GPU tersedia (${vGpu.label}), saat ini pakai CPU.`)
    : 'GPU tidak terdeteksi (butuh NVIDIA / AMD / Intel dengan driver terbaru). Render memakai CPU.';
}
var renderVideoView = function () { renderVSongs(); renderVMode(); renderVSplit(); renderVOpts(); renderVPlaylist(); renderVPreview(); try { renderOv(); fxRenderBg(); } catch { /* panel belum siap */ } };
async function detectGpuOnce() { if (vGpu) return; try { vGpu = await window.composer.detectGpu(); } catch { vGpu = { engine: null, label: null, cores: 4 }; } renderVOpts(); }
document.querySelectorAll('#vProfile button').forEach(b => b.onclick = () => { vg.profile = b.dataset.v; saveVG(); renderVOpts(); });
document.querySelectorAll('#vKf button').forEach(b => b.onclick = () => { vg.kf = Number(b.dataset.v); saveVG(); renderVOpts(); });
document.querySelectorAll('#vPar button').forEach(b => b.onclick = () => { vg.par = Number(b.dataset.v); saveVG(); renderVOpts(); });
$('vHw').addEventListener('change', e => { vg.hw = e.target.checked; saveVG(); });
const vTurboEl = document.getElementById('vTurbo');
if (vTurboEl) { vTurboEl.checked = vg.turbo !== false; vTurboEl.onchange = () => { vg.turbo = vTurboEl.checked; saveVG(); }; }
const vFxTurboEl = document.getElementById('vFxTurbo');
if (vFxTurboEl) { vFxTurboEl.checked = vg.fxTurbo !== false; vFxTurboEl.onchange = () => { vg.fxTurbo = vFxTurboEl.checked; saveVG(); }; }
const vSeqEl = document.getElementById('vSeq');
if (vSeqEl) { vSeqEl.checked = !!vg.seq; vSeqEl.onchange = () => { vg.seq = vSeqEl.checked; saveVG(); }; }
document.querySelectorAll('#vLoad button').forEach(b => b.onclick = () => { vg.load = b.dataset.v; saveVG(); renderVOpts(); });
document.querySelectorAll('#vEngine button').forEach(b => b.onclick = () => { if (b.disabled) return; vg.engine = b.dataset.v; saveVG(); renderVOpts(); });
$('vName').addEventListener('input', e => { vg.name = e.target.value.replace(/[<>:"/\\|?*]/g, ''); saveVG(); });
$('vAudio').addEventListener('change', e => { vg.audio = e.target.checked; saveVG(); });
$('vBrowse').onclick = async () => { try { const d = await window.composer.pickDir(); if (d) { vg.dir = d; saveVG(); renderVOpts(); renderVPlaylist(); } } catch (e) { vErr(e.message); } };
async function pickSource() {
  try { const f = (await window.composer.pickVideos(false))[0]; if (f) { vg.source = f; resetAllTf(); saveVG(); renderVSplit(); renderVPlaylist(); } } catch (e) { vErr(e.message); }
}
$('vSrcBox').addEventListener('click', e => {
  if (vRendering) return;
  if (srcMoved) { srcMoved = false; return; }   // klik yang menyusul seret/zoom bukan klik sungguhan
  if (e.target.closest('.vtf-reset')) return srcTfReset();
  if (e.target.closest('#vPickSrc')) return pickSource();
  if (e.target.closest('#vRmSrc')) { vg.source = null; resetAllTf(); saveVG(); renderVSplit(); renderVPlaylist(); return; }
  const st = e.target.closest('[data-stab]');
  if (st) { vg.fx.tab = Number(st.dataset.stab); fxSel = null; fxSave(); renderVSplit(); fxAll(); return; }   // tab 1–4: tampilkan bagian itu penuh (sinkron dengan tab efek)
  const q = e.target.closest('[data-cell]'); if (!q) return;
  const i = Number(q.dataset.cell);
  if (vg.cells[i] && vg.cells.filter(Boolean).length === 1) return vErr('Minimal 1 bagian harus aktif.');
  vg.cells[i] = !vg.cells[i]; saveVG(); renderVSplit(); renderVPlaylist();
});
document.querySelectorAll('#vDiv button').forEach(b => b.onclick = () => {
  if (vRendering) return;
  vg.one = b.dataset.v === '1'; saveVG(); renderVSplit(); renderVPlaylist(); renderVOpts(); fxAll(); if (typeof fxRenderBg === 'function') fxRenderBg();
});
document.querySelectorAll('#vCount button').forEach(b => b.onclick = () => {
  if (vRendering) return;
  if (b.dataset.v === 'all') vg.cells = [true, true, true, true];
  else {
    const i = Number(b.dataset.v) - 1;
    if (vg.cells[i] && vg.cells.filter(Boolean).length === 1) return vErr('Minimal 1 bagian harus aktif.');
    vg.cells[i] = !vg.cells[i];
  }
  saveVG(); renderVSplit(); renderVPlaylist();
});
function vRangeChanged(which) {
  vg.sMin = Math.max(0, parseInt($('vMin').value, 10) || 0); vg.sMax = Math.max(0, parseInt($('vMax').value, 10) || 0);
  if (vg.sMin && vg.sMax && vg.sMin > vg.sMax) { if (which === 'min') vg.sMax = vg.sMin; else vg.sMin = vg.sMax; $('vMin').value = vg.sMin; $('vMax').value = vg.sMax; }
  saveVG(); renderVSplit();
}
$('vMin').addEventListener('change', () => vRangeChanged('min'));
$('vMax').addEventListener('change', () => vRangeChanged('max'));
document.querySelectorAll('#vShuffle button').forEach(b => b.onclick = () => { vg.shuffle = b.dataset.v === '1'; saveVG(); renderVSplit(); renderVPlaylist(); });
document.querySelectorAll('#vMode button').forEach(b => b.onclick = () => { if (vRendering) return; vg.mode = b.dataset.v; saveVG(); renderVMode(); renderVPlaylist(); });
// urutan acak untuk k video: sebisa mungkin tiap video urutannya berbeda (selama jumlah kemungkinan cukup)
// Urutan acak untuk k video: tiap video punya urutan sendiri, dan di SETIAP posisi (lagu ke-1, ke-2, …) k video memainkan lagu yang berbeda
// (selama jumlah lagu >= k). Jadi 10 lagu × 4 video tidak pernah mulai dengan lagu yang sama.
// v10.41: rentang jumlah lagu per render. Kosong = semua lagu; hanya min diisi = min…semua; hanya max diisi = tepat max lagu.
function songRange(n) {
  if (n < 1) return { lo: 0, hi: 0, n, active: false };
  const mn = Math.max(0, vg.sMin | 0), mx = Math.max(0, vg.sMax | 0);
  if (!mn && !mx) return { lo: n, hi: n, n, active: false };
  const hi = mx ? Math.min(mx, n) : n, lo = mn ? Math.min(mn, hi) : hi;
  return { lo, hi, n, active: !(lo === n && hi === n) };
}
// Jumlah lagu tiap render: acak di antara lo…hi; bila rentang cukup lebar, tiap render dapat jumlah yang berbeda (mis. 11, 12, 18).
function pickCounts(k, lo, hi) {
  const span = hi - lo + 1, pool = Array.from({ length: span }, (_, i) => lo + i);
  const out = [];
  while (out.length < k) { for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; } out.push(...pool.slice(0, k - out.length)); }
  return out;
}
// Urutan lagu semua render: tiap render = pilihan lagu acak (jumlahnya acak min…max) dengan urutan acak sendiri.
// Di tiap posisi urutan, render-render yang berjalan bersamaan memainkan lagu yang berbeda (selama lagu >= jumlah render).
function buildOrders(n, k) {
  const full = distinctOrders(n, k), { lo, hi } = songRange(n), cnt = pickCounts(k, lo, hi);
  return full.map((o, i) => o.slice(0, cnt[i]));
}
function distinctOrders(n, k) {
  const ok = (rows) => rows.every((o, a) => rows.every((p, b) => a === b || o.every((v, i) => v !== p[i])));
  if (n < 2 || k < 2) return Array.from({ length: k }, () => shuffled(n));
  if (n >= k) {
    for (let tries = 0; tries < 300; tries++) {
      const rows = [];
      for (let r = 0; r < k; r++) {
        const o = shuffled(n);
        for (let i = 0; i < n; i++) {   // perbaiki bentrokan: tukar dengan posisi lain yang aman
          const clash = (v, pos) => rows.some(q => q[pos] === v);
          if (!clash(o[i], i)) continue;
          const m = o.findIndex((v, j) => j > i && !clash(v, i) && !clash(o[i], j));
          if (m >= 0) [o[i], o[m]] = [o[m], o[i]];
        }
        rows.push(o);
      }
      if (ok(rows)) return rows;
    }
    const base = shuffled(n), step = Math.floor(n / k) || 1;   // cadangan: urutan sama digeser jauh
    return Array.from({ length: k }, (_, r) => base.map((_, i) => base[(i + r * step) % n]));
  }
  const out = [], seen = new Set();   // lagu lebih sedikit dari video: minimal urutan tidak identik
  for (let tries = 0; out.length < k; tries++) { const o = shuffled(n), key = o.join(','); if (!seen.has(key) || tries > 60) { seen.add(key); out.push(o); } }
  return out;
}
function shuffled(n) { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

async function pickInto(slot) {
  try {
    const files = await window.composer.pickVideos();
    files.slice(0, 4 - slot).forEach((f, k) => { vg.videos[slot + k] = f; });
    if (files.length) { saveVG(); renderVPreview(); renderVPlaylist(); }
  } catch (e) { vErr(e.message); }
}
$('vPreview').addEventListener('click', e => { const c = e.target.closest('[data-slot]'); if (c && !vRendering) pickInto(Number(c.dataset.slot)); });
$('vSlots').addEventListener('click', e => {
  const b = e.target.closest('[data-sact]'); if (!b || vRendering) return;
  const i = Number(b.dataset.slot);
  if (b.dataset.sact === 'pick') pickInto(i); else { vg.videos[i] = null; saveVG(); renderVPreview(); renderVPlaylist(); }
});
document.querySelectorAll('#vLayout button').forEach(b => b.onclick = () => { vg.layout = b.dataset.v; saveVG(); renderVPreview(); });
$('vSearch').addEventListener('input', e => { vQuery = e.target.value; renderVSongs(); });
const addSong = (id) => { vg.songs.push({ id, u: uid() }); };
$('vSongList').addEventListener('click', e => {
  const b = e.target.closest('[data-vact]'); if (!b) return;
  const id = b.closest('.vrow').dataset.id;
  if (b.dataset.vact === 'play') return play(id);
  addSong(id); saveVG(); renderVPlaylist(); toast('Masuk playlist');
});
$('vAddAll').onclick = () => {
  const q = vQuery.trim().toLowerCase();
  library.filter(t => t.status === 'success' && t.url && (!q || `${t.title} ${t.style}`.toLowerCase().includes(q))).reverse().forEach(t => addSong(t.id));
  saveVG(); renderVPlaylist();
};
$('vPlaylist').addEventListener('click', e => {
  const b = e.target.closest('[data-vact]'); if (!b) return;
  const i = vg.songs.findIndex(x => x.u === b.closest('.vrow').dataset.u); if (i < 0) return;
  if (b.dataset.vact === 'play') return vpPlay(vg.songs[i]);
  if (b.dataset.vact === 'rm') vg.songs.splice(i, 1);
  else { const j = b.dataset.vact === 'up' ? i - 1 : i + 1; [vg.songs[i], vg.songs[j]] = [vg.songs[j], vg.songs[i]]; }
  saveVG(); renderVPlaylist();
});
$('vPlaylist').addEventListener('change', e => {
  const inp = e.target.closest('[data-vdur]'); if (!inp) return;
  const en = vg.songs.find(x => x.u === inp.closest('.vrow').dataset.u); if (!en) return;
  const full = vRes(en).duration || 0, sec = parseDur(inp.value);
  if (Number.isNaN(sec)) toast('Durasi tidak valid. Contoh: 5 (menit) atau 5:30');
  else if (sec <= 0 || (full > 0 && sec >= full - 0.5)) delete en.limit;   // kosong / sama dengan aslinya = lagu penuh
  else en.limit = Math.max(1, Math.round(sec));
  saveVG(); renderVPlaylist();
});
$('vAddLocal').onclick = async () => {
  if (vRendering) return;
  try {
    const { files, skipped } = await window.composer.pickAudio();
    files.forEach(f => vg.songs.push({ u: uid(), local: { path: f.path, title: f.title, duration: f.duration } }));
    if (files.length) { saveVG(); renderVPlaylist(); toast(`${files.length} lagu dari komputer masuk playlist`); }
    if (skipped.length) vErr(`${skipped.length} file dilewati (bukan audio / tidak terbaca): ${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? '…' : ''}`);
  } catch (e) { vErr(e.message); }
};
$('vClear').onclick = () => { if (vg.songs.length && confirm('Kosongkan playlist?')) { vg.songs = []; saveVG(); renderVPlaylist(); } };

function vProgress({ phase, pct }) {
  $('vProg').classList.remove('hidden');
  $('vProgText').textContent = phase; $('vProgPct').textContent = `${pct}%`; $('vProgBar').style.width = `${pct}%`;
}
window.composer.onRenderProgress(vProgress);   // unduhan lagu dari main
$('vCancel').onclick = () => { try { window.PonoRender.cancel(); } catch { /* belum jalan */ } window.composer.cancelRender(); };
$('vRender').onclick = async () => {
  const songs = vg.songs.filter(vRes).map(e => { const t = vRes(e), lim = e.limit > 0 ? { limit: e.limit } : {}; return t.path ? { path: t.path, title: t.title, ...lim } : { url: t.url, title: t.title, ...lim }; });
  const split = vg.mode === 'split';
  if (!songs.length) return vErr('Tambahkan minimal 1 lagu ke playlist.');
  if (split && !vg.source && !bdNoVideo()) return vErr('Pilih video sumber dulu (atau aktifkan backdrop gambar dan matikan overlay video).');
  if (!split && !vg.videos.some(Boolean) && !bdNoVideo()) return vErr('Pilih minimal 1 video (atau aktifkan backdrop gambar dan matikan overlay video).');
  if (!vg.dir) return vErr('Pilih folder simpan dulu (tombol Browse).');
  vRendering = true; $('vCancel').classList.remove('hidden'); renderVPlaylist();
  try {
    const opts = { par: vg.par, hw: !!vg.hw, profile: vg.profile, kf: vg.kf, audio: vg.audio, load: vg.load, seq: !!vg.seq, loop: vg.turbo !== false, turbo: vg.fxTurbo !== false, name: vg.name, dir: vg.dir, engine: useGpu() ? vGpu.engine : 'cpu' };
    // Mesin render = mesin poncomod (canvas + WebCodecs di worker); lihat src/render/
    const r = await window.PonoRender.run({
      mode: split ? 'split' : 'stack', songs, source: vg.source?.path || null, srcTf: vg.tf, srcTfs: vg.tfs, videos: vg.videos.map(v => v?.path || null), layout: vg.layout,
      opts, backdrop: bdPayload(), overlay: vg.bd.ov, fx: { sets: vg.fx.sets }, jobs: split ? (() => { const act = vOne() ? [4] : vg.cells.map((on, cell) => on ? cell : -1).filter(c => c >= 0), ord = vg.shuffle ? buildOrders(songs.length, act.length) : act.map(() => [...songs.keys()]); return act.map((cell, k) => ({ cell, order: ord[k] })); })() : null
    }, vProgress);
    if (r?.canceled) toast('Render dibatalkan');
    else { toast(`${r.files.length} video tersimpan`, 2400); window.composer.revealFile(r.files[0]); }
  } catch (e) { vErr(e.message || 'Render gagal'); }
  finally { vRendering = false; $('vCancel').classList.add('hidden'); $('vProg').classList.add('hidden'); $('vProgBar').style.width = '0'; renderVPlaylist(); }
};


/* ====================================================
   YOUTUBE → MP3 (VBR) — hasil dilist, bisa diputar & dimasukkan ke playlist Video Grid
   ==================================================== */
const YT_OK = typeof window.composer?.ytInfo === 'function';   // versi Android (Capacitor) tidak punya yt-dlp: menu disembunyikan
if (!YT_OK) $('navYt').classList.add('hidden');
const YT_KEY = 'klp.ytmp3.v1';
const yt = Object.assign({ dir: '', quality: '0', addPl: false, maxMin: 15, list: [] }, ls.get(YT_KEY, {}));
if (!Array.isArray(yt.list)) yt.list = [];
if (!['0', '2', '4'].includes(String(yt.quality))) yt.quality = '0';
yt.maxMin = Math.min(60, Math.max(1, parseInt(yt.maxMin, 10) || 15));
const YT_Q_HINT = { 0: 'VBR V0 — kualitas tertinggi (±220–260 kbps, file paling besar).', 2: 'VBR V2 — seimbang (±170–210 kbps), hampir tak terbedakan dari V0.', 4: 'VBR V4 — hemat tempat (±140–185 kbps).' };
let yBusy = false, yPlayPath = null, yMissing = new Set(), yToolInfo = null;
const ytAudio = new Audio();
const saveYT = () => ls.set(YT_KEY, yt);
const ytErr = (e) => vErr(String(e?.message || e).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, ''));
const ytFmtSize = (b) => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const ytDirOf = (p) => p.replace(/[\\/][^\\/]*$/, '');
ytAudio.onended = ytAudio.onpause = () => { yPlayPath = ytAudio.paused && ytAudio.ended ? null : yPlayPath; renderYtList(); };

function renderYtTool() {
  const t = yToolInfo;
  $('yTool').innerHTML = !t ? '' : t.version
    ? `yt-dlp ${esc(t.version)} · <a href="#" id="yUpdate">Perbarui yt-dlp</a> (lakukan ini bila unduhan tiba-tiba gagal)`
    : 'yt-dlp belum terpasang — akan diunduh otomatis (sekali saja) saat unduhan pertama.';
}
function renderYtView() {
  document.querySelectorAll('#yQuality button').forEach(b => b.classList.toggle('selected', b.dataset.v === String(yt.quality)));
  $('yQualityHint').textContent = YT_Q_HINT[yt.quality];
  $('yDir').textContent = yt.dir || '—'; $('yDir').title = yt.dir;
  $('yAddPl').checked = !!yt.addPl;
  renderYtList(); renderYtTool(); renderYtQueue(); renderYtResults();
  window.composer.ytInfo().then(async (i) => {
    yToolInfo = i; if (!yt.dir) { yt.dir = i.dir; saveYT(); $('yDir').textContent = yt.dir; $('yDir').title = yt.dir; }
    renderYtTool();
    const ex = await window.composer.ytExists(yt.list.map(x => x.path));
    yMissing = new Set(yt.list.filter((_, k) => !ex[k]).map(x => x.id)); renderYtList();
  }).catch(() => { /* abaikan */ });
}
function renderYtList() {
  const total = yt.list.reduce((s, x) => s + (x.duration || 0), 0);
  $('yCount').textContent = `${yt.list.length} lagu · ${fmtTime(total)}`;
  $('yList').innerHTML = yt.list.length ? yt.list.map(x => {
    const miss = yMissing.has(x.id), now = yPlayPath === x.path && !ytAudio.paused;
    return `<div class="vrow y-row${now ? ' playing' : ''}${miss ? ' missing' : ''}" data-id="${x.id}">
      <div class="y-ic">${icon('note', 'sm')}</div>
      <div class="vrow-b"><div class="t" title="${esc(x.title)}">${esc(x.title)}</div><div class="s" title="${esc(x.path)}">${x.duration ? fmtTime(x.duration) : '—'} · MP3 VBR · ${ytFmtSize(x.size || 0)} · ${miss ? '<span class="miss">file tidak ditemukan</span>' : esc(ytDirOf(x.path))}</div></div>
      <div class="vrow-a"><button data-yact="play" title="Putar" ${miss ? 'disabled' : ''}>${now ? '❚❚' : icon('play', 'xs')}</button><button class="add" data-yact="add" title="Masukkan ke playlist Video Grid" ${miss ? 'disabled' : ''}>+</button><button data-yact="reveal" title="Tampilkan di folder" ${miss ? 'disabled' : ''}>📂</button><button data-yact="rm" title="Hapus">✕</button></div></div>`;
  }).join('') : `<div class="empty"><div class="empty-ic">${icon('note', 'lg')}</div><b>Belum ada lagu</b><p>Tempel link YouTube di kiri, lalu tekan Unduh MP3. Hasilnya muncul di sini dan bisa langsung dimasukkan ke playlist.</p></div>`;
}
function ytToPlaylist(items) {
  if (vRendering) return toast('Video Grid sedang merender — tunggu selesai dulu.');
  const ok = items.filter(x => !yMissing.has(x.id));
  ok.forEach(x => vg.songs.push({ u: uid(), local: { path: x.path, title: x.title, duration: x.duration } }));
  if (ok.length) { saveVG(); toast(`${ok.length} lagu masuk playlist Video Grid`); }
}
$('navYt').onclick = () => showView('yt');
$('yToVideo').onclick = () => showView('video');
document.querySelectorAll('#yQuality button').forEach(b => b.onclick = () => { yt.quality = b.dataset.v; saveYT(); renderYtView(); });
$('yAddPl').onchange = (e) => { yt.addPl = e.target.checked; saveYT(); };
$('yBrowse').onclick = async () => { const d = await window.composer.ytPickDir(yt.dir); if (d) { yt.dir = d; saveYT(); renderYtView(); } };
$('yTool').addEventListener('click', async (e) => {
  if (e.target.id !== 'yUpdate') return; e.preventDefault();
  $('yTool').textContent = 'Memperbarui yt-dlp…';
  try { yToolInfo = { ...(yToolInfo || {}), ...(await window.composer.ytUpdate()) }; toast('yt-dlp diperbarui'); } catch (er) { ytErr(er); }
  renderYtTool();
});
$('yAddAll').onclick = () => ytToPlaylist([...yt.list].reverse());
// buang lagu yang filenya dihapus dari playlist Video Grid (agar render tidak gagal karena file hilang)
function ytPurgeFromPlaylist(paths) {
  if (vRendering || !paths.size) return 0;
  const before = vg.songs.length; vg.songs = vg.songs.filter(e => !(e.local && paths.has(e.local.path)));
  if (vg.songs.length !== before) { saveVG(); renderVPlaylist(); }
  return before - vg.songs.length;
}
$('yClear').onclick = async () => {
  if (yBusy) return toast('Tunggu unduhan selesai (atau Batal semua) dulu.');
  const n = yt.list.length; if (!n) return toast('Daftar sudah kosong');
  if (!confirm(`Clear all: hapus semua ${n} lagu dari daftar DAN hapus file MP3-nya dari komputer?\nTindakan ini tidak bisa dibatalkan.`)) return;
  try { ytAudio.pause(); ytAudio.removeAttribute('src'); } catch { /* belum ada */ } yPlayPath = null;
  const files = yt.list.map(x => x.path), gone = new Set(files);
  await Promise.all(files.map(f => window.composer.ytRemove(f)));
  yt.list = []; yMissing = new Set(); saveYT(); renderYtList(); if (typeof renderYtSp === 'function') renderYtSp(); renderYtResults();
  const cut = ytPurgeFromPlaylist(gone);
  toast(`${n} lagu dihapus${cut ? `, ${cut} ikut keluar dari playlist Video Grid` : ''}`, 3200);
};
$('yList').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-yact]'); if (!b) return;
  const x = yt.list.find(i => i.id === b.closest('.vrow').dataset.id); if (!x) return;
  const a = b.dataset.yact;
  if (a === 'play') {
    if (yPlayPath === x.path) { ytAudio.paused ? ytAudio.play() : ytAudio.pause(); }
    else { try { $('audio').pause(); vpAudio.pause(); } catch { /* belum ada */ } yPlayPath = x.path; ytAudio.src = x.url; ytAudio.play().catch(er => vErr('Tidak bisa memutar: ' + er.message)); }
    renderYtList();
  } else if (a === 'add') ytToPlaylist([x]);
  else if (a === 'reveal') window.composer.revealFile(x.path);
  else if (a === 'rm') {
    const miss = yMissing.has(x.id);
    if (!miss && !confirm(`Hapus "${x.title}" dari daftar dan hapus file MP3-nya dari komputer?`)) return;
    if (yPlayPath === x.path) { ytAudio.pause(); ytAudio.removeAttribute('src'); yPlayPath = null; }
    if (!miss) await window.composer.ytRemove(x.path);
    yt.list = yt.list.filter(i => i.id !== x.id); saveYT(); renderYtList(); if (!miss) ytPurgeFromPlaylist(new Set([x.path]));
  }
});
/* --- antrean unduhan: banyak link, atau pilih hasil pencarian --- */
const yQueue = [];   // {qid, url, title, state: 'wait' | 'run' | 'err', pct, phase, error}
let yCur = null, yResults = [], ySearching = false, yMode = 'link';
const ytValidUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(x.hostname); } catch { return false; } };
const ytKey = (it) => it.query ? 'q:' + it.query : it.url;
const ytInQueue = (key) => yQueue.some(q => ytKey(q) === key);
function renderYtQueue() {
  const n = yQueue.filter(q => q.state !== 'err').length;
  $('yCancel').classList.toggle('hidden', !yQueue.some(q => q.state === 'wait' || q.state === 'run'));
  $('yQueue').innerHTML = yQueue.length ? yQueue.map(q => `<div class="y-q ${q.state}" data-q="${q.qid}"><span class="t" title="${esc(q.title || q.url)}">${esc(q.title || q.url)}</span>
    <span class="st">${q.state === 'run' ? esc(q.phase || 'Memulai…') + ' ' + (q.pct || 0) + '%' : q.state === 'err' ? esc(q.error) : 'menunggu'}</span>${q.state !== 'run' ? '<button data-qact="rm" title="Hapus dari antrean">✕</button>' : ''}</div>`).join('') : '<div class="vhint">Antrean kosong.</div>';
  if (!n) $('yProg').classList.add('hidden');
}
function ytEnqueue(items) {
  if (!yt.dir) return vErr('Pilih folder simpan dulu.');
  let added = 0;
  for (const it of items) { if (ytInQueue(ytKey(it))) continue; yQueue.push({ qid: uid(), url: it.url || '', query: it.query || '', want: it.want || null, master: !!it.master, maxSec: it.maxSec || 0, title: it.title || '', state: 'wait', pct: 0, phase: '' }); added++; }
  if (added) toast(`${added} lagu masuk antrean unduhan`);
  else if (items.length) toast('Sudah ada di antrean');
  renderYtQueue(); renderYtResults(); if (typeof renderYtSp === 'function') renderYtSp(); ytRun();
}
async function ytRun() {
  if (yBusy) return;
  yBusy = true;
  try {
    for (let it; (it = yQueue.find(q => q.state === 'wait'));) {
      yCur = it; it.state = 'run'; it.pct = 0; it.phase = 'Memulai…'; renderYtQueue();
      try {
        if (!it.url) {   // item dari Spotify: cari dulu di YouTube
          it.phase = 'Mencari di YouTube…'; renderYtQueue();
          const m = await window.composer.ytResolve({ query: it.query, ...(it.want || {}), master: !!it.master, maxSec: it.maxSec });
          if (!m) throw new Error(it.master ? `Tidak ada hasil ≤ ${Math.round((it.maxSec || 900) / 60)} menit` : 'Tidak ditemukan di YouTube');
          it.url = m.url; if (m.title) it.title = m.title;
        }
        const r = await window.composer.ytDownload({ url: it.url, dir: yt.dir, quality: yt.quality });
        const item = { id: uid(), src: it.url, sq: it.query || '', ...r }; yt.list.unshift(item); saveYT();
        yQueue.splice(yQueue.indexOf(it), 1);
        renderYtList(); toast(`MP3 tersimpan: ${r.title}`, 2600);
        if (yt.addPl) ytToPlaylist([item]);
      } catch (er) {
        const msg = String(er?.message || er).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
        const i = yQueue.indexOf(it);
        if (/Dibatalkan/.test(msg)) { if (i >= 0) yQueue.splice(i, 1); }
        else { it.state = 'err'; it.error = msg.slice(0, 160); }
      }
      yCur = null; renderYtQueue(); renderYtResults(); if (typeof renderYtSp === 'function') renderYtSp();
    }
  } finally { yBusy = false; yCur = null; renderYtQueue(); window.composer.ytInfo().then(i => { yToolInfo = i; renderYtTool(); }).catch(() => { /* abaikan */ }); }
}
if (YT_OK) window.composer.onYtProgress(({ phase, pct }) => {
  if (!yCur) return; yCur.phase = phase; yCur.pct = pct;
  const left = yQueue.filter(q => q.state === 'wait').length;
  $('yProg').classList.remove('hidden'); $('yProgText').textContent = `${phase}${left ? ` · ${left} menunggu` : ''}`; $('yProgPct').textContent = `${pct}%`; $('yProgBar').style.width = `${pct}%`;
  renderYtQueue();
});
$('yCancel').onclick = () => { for (let i = yQueue.length - 1; i >= 0; i--) if (yQueue[i].state === 'wait') yQueue.splice(i, 1); window.composer.ytCancel(); renderYtQueue(); };
$('yQueue').addEventListener('click', (e) => { const b = e.target.closest('[data-qact]'); if (!b) return; const i = yQueue.findIndex(q => q.qid === b.closest('.y-q').dataset.q); if (i >= 0 && yQueue[i].state !== 'run') yQueue.splice(i, 1); renderYtQueue(); renderYtResults(); });

function ytSetMode(m) {
  yMode = m;
  document.querySelectorAll('#yMode button').forEach(x => x.classList.toggle('selected', x.dataset.v === m));
  $('yLinkBox').classList.toggle('hidden', m !== 'link'); $('yGo').classList.toggle('hidden', m !== 'link');
  $('ySearchBox').classList.toggle('hidden', m !== 'search'); $('ySpBox').classList.toggle('hidden', m !== 'spotify');
  $('yImgBox').classList.toggle('hidden', m !== 'image');
  ({ link: $('yUrl'), search: $('yQ'), spotify: $('ySp'), image: $('yImgText') })[m].focus();
}
document.querySelectorAll('#yMode button').forEach(b => b.onclick = () => ytSetMode(b.dataset.v));
$('yGo').onclick = () => {
  const raw = $('yUrl').value.split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
  if (!raw.length) return vErr('Tempel minimal 1 link YouTube.');
  const ok = [...new Set(raw.filter(ytValidUrl))], bad = raw.length - raw.filter(ytValidUrl).length;
  if (bad) vErr(`${bad} baris dilewati (bukan link youtube.com / youtu.be).`);
  if (!ok.length) return;
  $('yUrl').value = bad ? raw.filter(x => !ytValidUrl(x)).join('\n') : '';
  ytEnqueue(ok.map(url => ({ url })));
};
function renderYtResults() {
  $('yResults').innerHTML = yResults.map((r, i) => {
    const done = yt.list.some(x => x.src === r.url), q = ytInQueue(r.url);
    return `<button class="y-res${q ? ' queued' : ''}" data-i="${i}" title="${q ? 'Sudah di antrean' : 'Klik untuk unduh MP3'}"><img src="https://i.ytimg.com/vi/${r.id}/mqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer">
      <div class="vrow-b"><div class="t">${esc(r.title)}</div><div class="s">${esc(r.by)}${r.duration ? ' · ' + fmtTime(r.duration) : ''}${done ? ' · ✓ sudah diunduh' : ''}</div></div><span class="go">${q ? '…' : '+'}</span></button>`;
  }).join('');
}
async function ytDoSearch() {
  if (ySearching) return;
  const q = $('yQ').value.trim(); if (!q) return vErr('Ketik judul atau artis dulu.');
  ySearching = true; $('ySearch').disabled = true; $('ySearch').textContent = '…'; $('ySearchHint').textContent = `Mencari "${q}"…`;
  try {
    yResults = await window.composer.ytSearch(q); renderYtResults();
    $('ySearchHint').textContent = yResults.length ? `${yResults.length} hasil — klik untuk langsung masuk antrean unduhan.` : 'Tidak ada hasil. Coba kata kunci lain.';
  } catch (er) { ytErr(er); $('ySearchHint').textContent = 'Pencarian gagal.'; }
  finally { ySearching = false; $('ySearch').disabled = false; $('ySearch').textContent = 'Cari'; }
}
$('ySearch').onclick = ytDoSearch;
$('yQ').addEventListener('keydown', e => { if (e.key === 'Enter') ytDoSearch(); });
$('yResults').addEventListener('click', (e) => { const b = e.target.closest('.y-res'); const r = b && yResults[Number(b.dataset.i)]; if (r) ytEnqueue([{ url: r.url, title: r.title }]); });


/* --- impor Spotify: link → daftar judul → dicocokkan ke YouTube → antrean --- */
let ySpTracks = [], ySpBusy = false;
const ytSpQuery = (t) => `${t.artist ? t.artist + ' - ' : ''}${t.title}`;
const ytSpItem = (t) => ({ query: ytSpQuery(t), title: ytSpQuery(t), want: { title: t.title, artist: t.artist, duration: t.duration } });
function renderYtSp() {
  $('ySpHead').classList.toggle('hidden', !ySpTracks.length);
  $('ySpList').innerHTML = ySpTracks.map((t, i) => { const q = ytInQueue('q:' + ytSpQuery(t));
    return `<div class="y-sp${q ? ' queued' : ''}" data-i="${i}"><div class="vrow-b"><div class="t" title="${esc(t.title)}">${esc(t.title)}</div><div class="s">${esc(t.artist)}${t.duration ? ' · ' + fmtTime(t.duration) : ''}${yt.list.some(x => x.sq === ytSpQuery(t)) ? ' · ✓ sudah diunduh' : ''}</div></div><button data-spact="pick" title="Lihat pilihan versi di YouTube">🔍</button><button class="go" data-spact="add" title="Cocokkan otomatis & unduh">${q ? '…' : '+'}</button></div>`; }).join('');
}
async function ytSpFetch() {
  if (ySpBusy) return;
  const url = $('ySp').value.trim(); if (!url) return vErr('Tempel link Spotify dulu.');
  ySpBusy = true; $('ySpGo').disabled = true; $('ySpGo').textContent = '…'; $('ySpHint').textContent = 'Membaca link Spotify…';
  try {
    const r = await window.composer.spotifyFetch(url);
    ySpTracks = r.tracks; $('ySpName').textContent = `${r.name || 'Spotify'} · ${r.tracks.length} lagu`;
    if (!r.tracks.length && r.name) {   // mis. halaman artis: tidak ada daftar lagu → cari nama artisnya di YouTube
      ySpTracks = []; renderYtSp(); ytSetMode('search'); $('yQ').value = r.name; toast(`Daftar lagu tidak terbaca — mencari "${r.name}" di YouTube`, 3200); return ytDoSearch();
    }
    renderYtSp(); $('ySpHint').textContent = `${r.tracks.length} lagu terbaca. + = cocokkan otomatis lalu unduh · 🔍 = pilih versi YouTube sendiri.`;
  } catch (er) { ytErr(er); $('ySpHint').textContent = 'Gagal membaca link Spotify.'; }
  finally { ySpBusy = false; $('ySpGo').disabled = false; $('ySpGo').textContent = 'Ambil'; }
}
$('ySpGo').onclick = ytSpFetch;
$('ySp').addEventListener('keydown', e => { if (e.key === 'Enter') ytSpFetch(); });
$('ySpAll').onclick = () => {
  const todo = ySpTracks.filter(t => !yt.list.some(x => x.sq === ytSpQuery(t)));   // yang sudah pernah diunduh dilewati
  if (!todo.length) return toast('Semua lagu ini sudah pernah diunduh');
  if (todo.length < ySpTracks.length) toast(`${ySpTracks.length - todo.length} lagu dilewati (sudah diunduh)`);
  ytEnqueue(todo.map(ytSpItem)); renderYtSp();
};
$('ySpList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-spact]'); if (!b) return;
  const t = ySpTracks[Number(b.closest('.y-sp').dataset.i)]; if (!t) return;
  if (b.dataset.spact === 'add') { ytEnqueue([ytSpItem(t)]); renderYtSp(); }
  else { ytSetMode('search'); $('yQ').value = ytSpQuery(t); ytDoSearch(); }
});


/* --- dari gambar: screenshot / foto daftar lagu -> OCR -> daftar yang bisa diedit -> cari "master asli" (<= N menit, paling banyak ditonton) --- */
let yImgBusy = false;
const yImgLines = () => [...new Set($('yImgText').value.split(/\r?\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x.length >= 2))].slice(0, 200);
function yImgQueries() {
  const l = yImgLines();
  if (!$('yImgPair').checked) return l;
  const out = []; for (let i = 0; i < l.length; i += 2) out.push(l[i + 1] ? `${l[i + 1]} - ${l[i]}` : l[i]);   // baris ganjil = judul, genap = artis
  return out;
}
function renderYtImgInfo() {
  const q = yImgQueries();
  $('yImgInfo').textContent = q.length ? `${q.length} lagu akan dicari · contoh: "${q[0].slice(0, 70)}"` : 'Belum ada judul.';
  $('yImgGo').disabled = !q.length;
}
async function ytImgRead(payload) {
  if (yImgBusy) return;
  yImgBusy = true; $('yImgDrop').classList.add('busy'); $('yImgHint').textContent = 'Membaca gambar… (pertama kali bisa beberapa detik)';
  try {
    const r = await window.composer.ytOcr(payload);
    $('yImgText').value = r.lines.join('\n'); renderYtImgInfo();
    $('yImgHint').textContent = r.lines.length ? `${r.lines.length} baris terbaca (keyakinan ${r.confidence}%). Hapus baris yang bukan judul lagu, perbaiki salah huruf, lalu tekan tombol di bawah.` : 'Tidak ada teks judul yang terbaca. Coba gambar yang lebih jelas / lebih besar.';
  } catch (er) { ytErr(er); $('yImgHint').textContent = 'Gagal membaca gambar.'; }
  finally { yImgBusy = false; $('yImgDrop').classList.remove('busy'); }
}
async function ytImgFromBlob(f) {
  if (!f || !/^image\//.test(f.type || '')) return vErr('Itu bukan file gambar.');
  ytImgRead({ bytes: new Uint8Array(await f.arrayBuffer()) });
}
$('yImgPick').onclick = async () => { const p = await window.composer.ytImgPick(); if (p) ytImgRead({ path: p }); };
['dragenter', 'dragover'].forEach(ev => $('yImgDrop').addEventListener(ev, (e) => { e.preventDefault(); $('yImgDrop').classList.add('drag'); }));
['dragleave', 'drop'].forEach(ev => $('yImgDrop').addEventListener(ev, (e) => { e.preventDefault(); $('yImgDrop').classList.remove('drag'); }));
$('yImgDrop').addEventListener('drop', (e) => ytImgFromBlob(e.dataTransfer?.files?.[0]));
document.addEventListener('paste', (e) => {
  if (view !== 'yt' || yMode !== 'image') return;
  const f = [...(e.clipboardData?.items || [])].find(i => i.kind === 'file' && /^image\//.test(i.type))?.getAsFile();
  if (f) { e.preventDefault(); ytImgFromBlob(f); }
});
$('yImgText').addEventListener('input', renderYtImgInfo);
$('yImgPair').onchange = renderYtImgInfo;
$('yMaxMin').value = yt.maxMin;
$('yMaxMin').addEventListener('change', () => { yt.maxMin = Math.min(60, Math.max(1, parseInt($('yMaxMin').value, 10) || 15)); $('yMaxMin').value = yt.maxMin; saveYT(); });
$('yImgGo').onclick = () => {
  const q = yImgQueries(); if (!q.length) return vErr('Belum ada judul. Masukkan gambar dulu atau ketik daftar judul.');
  const maxSec = yt.maxMin * 60;
  ytEnqueue(q.map(line => ({ query: line, title: line, master: true, maxSec, want: { title: line, artist: '', duration: 0 } })));
};
renderYtImgInfo();


/* ====================================================
   BACKDROP (latar gambar, layer paling bawah) + OVERLAY (video di atas backdrop) — konsep seperti poncomod
   ==================================================== */
vg.bd = Object.assign({ on: false, split: true, files: [], sec: 8, fade: 1, transition: 'fade', shuffle: true, motion: 'random', motionI: 1, bright: 1, scale: 'cover', zoom: 0.03 }, vg.bd && typeof vg.bd === 'object' ? vg.bd : {});
if (!Array.isArray(vg.bd.files)) vg.bd.files = [];
vg.bd.mirror = Object.assign({ mode: 'off', min: 1, iv: 30 }, vg.bd.mirror && typeof vg.bd.mirror === 'object' ? vg.bd.mirror : {});
// migrasi v1.16: "Ganti video" -> overlay mati · "Campur dengan video" -> overlay hidup (opacity video = 1 - kekuatan backdrop)
if (!vg.bd.ov || typeof vg.bd.ov !== 'object') vg.bd.ov = vg.bd.mode === 'mix' ? { on: true, op: Math.max(0.05, 1 - (Number(vg.bd.mix) || 0.5)) } : { on: false };
vg.bd.ov = OV.sanitize(vg.bd.ov); delete vg.bd.mode; delete vg.bd.mix;
const bdIsQuad = (f) => !!(f && (f.quad || /· (kiri|kanan) (atas|bawah)$/.test(f.name || '')));
function bdActive() { return !!(vg.bd && vg.bd.on && Array.isArray(vg.bd.files) && vg.bd.files.length); }
function bdNoVideo() { return bdActive() && !vg.bd.ov.on; }   // hanya backdrop: video sumber tidak dipakai
// Overlay video dipakai bila tidak ada backdrop (video = dasar) atau backdrop hidup + overlay dinyalakan. Posisi/ukuran/blend/dll berlaku di KEDUA kasus (preview = render).
const ovUse = () => !bdActive() || vg.bd.ov.on;
const ovHasVideo = () => vg.mode === 'split' ? !!vg.source : vg.videos.some(Boolean);
function bdPayload() { const b = vg.bd; return bdActive() ? { on: true, files: b.files.map(f => f.path), sec: b.sec, fade: b.fade, transition: b.transition, shuffle: b.shuffle, motion: b.motion, motionI: b.motionI, bright: b.bright, scale: b.scale, zoom: b.zoom, mirror: b.mirror, overlay: b.ov } : null; }
let bdTimer = null;
let bdMirTimer = null;
const bdStop = () => { if (bdTimer) { clearInterval(bdTimer); bdTimer = null; } if (bdMirTimer) { clearInterval(bdMirTimer); bdMirTimer = null; } };
const bdAmp = () => Math.min(0.5, 0.14 * vg.bd.motionI);
// preview di kotak: dua <img> bergantian dengan crossfade + gerak CSS (perkiraan; gerak & transisi asli dirender ffmpeg)
function bdAttach(bg) {
  const b = vg.bd, files = b.files, roll = document.createElement('div'), eff = b.motion === 'random' ? 'kenburns' : b.motion, a = bdAmp();
  roll.className = 'bd-roll s-' + b.scale + (eff !== 'none' ? ' m-' + eff : '');
  roll.style.setProperty('--fade', (b.transition === 'cut' ? 0 : Math.min(b.fade, b.sec / 2)) + 's');
  roll.style.setProperty('--sec', b.sec + 's'); roll.style.setProperty('--a', a); roll.style.setProperty('--d', (a / 2 / (1 + a) * 100).toFixed(2));
  if (Math.abs(b.bright - 1) > 0.01) roll.style.filter = `brightness(${b.bright})`;
  if (b.zoom > 0.0005) roll.style.scale = String(1 + b.zoom);   // zoom potong tepi (sama dengan render)
  const mi = b.mirror, flip = (on) => { roll.style.transform = on ? 'scaleX(-1)' : ''; };   // mirror otomatis (sama dengan hflip render)
  if (mi.mode === 'immediate') flip(true);
  else if (mi.mode === 'alt' || mi.mode === 'after') {
    const t0 = Date.now(), tick = () => { const t = (Date.now() - t0) / 1000; flip(mi.mode === 'after' ? t >= mi.min * 60 : t % (mi.iv * 2) >= mi.iv); };
    tick(); bdMirTimer = setInterval(tick, 500);
  }
  roll.innerHTML = '<img class="on" alt=""><img alt="">';
  let [cur, nxt] = roll.children, i = 0;
  cur.src = files[0].url; bg.appendChild(roll);
  if (files.length > 1) bdTimer = setInterval(() => {
    i = (i + 1) % files.length;
    nxt.onload = () => { nxt.onload = null; nxt.style.animation = 'none'; void nxt.offsetWidth; nxt.style.animation = ''; nxt.classList.add('on'); cur.classList.remove('on'); [cur, nxt] = [nxt, cur]; };
    nxt.src = files[i].url;
  }, Math.max(1, b.sec) * 1000);
}
// gaya preview video overlay: opacity, blend (mix-blend-mode CSS sama dengan blend ffmpeg), posisi/ukuran bebas, mirror langsung
function ovApply(wrap) {
  const o = vg.bd.ov, bl = OV.BLENDS.find(x => x.id === o.blend) || OV.BLENDS[0], st = wrap.style;
  st.opacity = o.op; st.mixBlendMode = bl.css;
  wrap.classList.toggle('free', !o.full);
  st.width = st.height = st.left = st.top = '';
  if (!o.full) Object.assign(st, { width: o.scale * 100 + '%', height: o.scale * 100 + '%', left: (o.x - o.scale / 2) * 100 + '%', top: (o.y - o.scale / 2) * 100 + '%' });
  st.transform = o.mirror.mode === 'immediate' ? 'scaleX(-1)' : '';
  wrap.querySelectorAll('video').forEach(v => { v.defaultPlaybackRate = o.speed; v.playbackRate = o.speed; });   // preview slow motion
}
// bingkai overlay di preview: geser (seret), ubah ukuran (tarik sudut / scroll), klik 2x = layar penuh
function ovFrameSync() {
  const f = $('ovFrame'); if (!f) return;
  const o = vg.bd.ov, show = ovUse() && (bdActive() || ovHasVideo());   // mode 1 penuh: stage = video penuh, bingkai overlay bisa dipakai
  f.classList.toggle('hidden', !show); if (!show) return;
  const s = o.full ? 1 : o.scale, cx = o.full ? 0.5 : o.x, cy = o.full ? 0.5 : o.y;
  Object.assign(f.style, { left: (cx - s / 2) * 100 + '%', top: (cy - s / 2) * 100 + '%', width: s * 100 + '%', height: s * 100 + '%' });
  f.classList.toggle('full', !!o.full);
  f.querySelector('em').textContent = '✥ ' + (o.full ? 'Overlay · layar penuh' : `Overlay ${Math.round(o.scale * 100)}%`);
}
function ovLive() {   // dipanggil saat seret: perbarui video overlay, bingkai, dan slider tanpa menggambar ulang panel
  const o = vg.bd.ov, w = $('fxBg').querySelector('.ov-vid'); if (w) ovApply(w);
  ovFrameSync();
  const set = (id, v, t) => { const el = $(id); if (el) el.value = v; const tv = $(id + 'Val'); if (tv) tv.textContent = t; };
  set('ovX', Math.round(o.x * 100), Math.round(o.x * 100) + '%'); set('ovY', Math.round(o.y * 100), Math.round(o.y * 100) + '%'); set('ovSc', Math.round(o.scale * 100), Math.round(o.scale * 100) + '%');
  const ck = $('ovFull'); if (ck) ck.checked = !!o.full; $('ovFree')?.classList.toggle('hidden', !!o.full);
  saveVG();
}
function ovToFree() { const o = vg.bd.ov; if (o.full) { o.full = false; o.scale = 1; o.x = 0.5; o.y = 0.5; } }
function ovDragStart(e, corner) {
  if (vRendering || e.button > 0) return;
  e.preventDefault();
  const f = $('ovFrame'), o = vg.bd.ov, st = fxStageEl().getBoundingClientRect();
  ovToFree();
  const sx = e.clientX, sy = e.clientY, ox = o.x, oy = o.y, os = o.scale;
  const [kx, ky] = corner ? corner.dataset.c.split(',').map(Number) : [0, 0];
  const Fx = (ox - kx * os / 2) * st.width, Fy = (oy - ky * os / 2) * st.height;   // sudut yang berseberangan tetap diam
  f.classList.add('drag');
  const move = (ev) => {
    if (corner) {
      const px = ev.clientX - st.left, py = ev.clientY - st.top;
      const s = Math.min(2, Math.max(0.15, Math.max(Math.abs(px - Fx), Math.abs(py - Fy) * st.width / st.height) / st.width));
      o.scale = s; o.x = Math.min(1, Math.max(0, (Fx + kx * s * st.width / 2) / st.width)); o.y = Math.min(1, Math.max(0, (Fy + ky * s * st.height / 2) / st.height));
    } else {
      let nx = ox + (ev.clientX - sx) / st.width, ny = oy + (ev.clientY - sy) / st.height;
      if ($('fxSnap').checked && !ev.altKey) for (const g of SNAP) { if (Math.abs(nx - g) < 0.022) nx = g; if (Math.abs(ny - g) < 0.022) ny = g; }
      o.x = Math.min(1, Math.max(0, nx)); o.y = Math.min(1, Math.max(0, ny));
    }
    ovLive();
  };
  const up = () => { f.classList.remove('drag'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); ovLive(); renderOv(); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
// Pegangan (label emas + 4 sudut) selalu di atas semua efek, jadi tetap bisa diseret walau ada efek berukuran penuh (mis. particles).
$('ovFrame').addEventListener('pointerdown', (e) => ovDragStart(e, e.target.closest('i[data-c]')));
// Badan bingkai tidak menangkap klik (efek di bawahnya tetap bisa dipilih); seret area kosong di dalam bingkai = geser overlay.
$('fxStage').addEventListener('pointerdown', (e) => {
  if (e.target.closest('.fx-l') || e.target.closest('#ovFrame') || $('ovFrame').classList.contains('hidden')) return;
  const r = $('ovFrame').getBoundingClientRect();
  if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) ovDragStart(e, null);
});
$('ovFrame').addEventListener('wheel', (e) => {
  if (vRendering) return; e.preventDefault();
  const o = vg.bd.ov; ovToFree();
  o.scale = Math.min(2, Math.max(0.15, o.scale * Math.exp(-e.deltaY * 0.0015)));
  ovLive(); clearTimeout(ovFrameSync.t); ovFrameSync.t = setTimeout(renderOv, 200);
}, { passive: false });
$('ovFrame').addEventListener('dblclick', () => { if (vRendering) return; vg.bd.ov.full = true; ovLive(); renderOv(); });
function renderBd() {
  const b = vg.bd, n = b.files.length, cut = b.transition === 'cut';
  $('bdSplit').checked = b.split !== false;
  $('bdOn').checked = !!b.on; $('bdBody').classList.toggle('hidden', !b.on); $('bdIntro').classList.toggle('hidden', !!b.on);
  const unsplit = b.files.filter(f => !bdIsQuad(f)).length;
  $('bdCount').textContent = n ? `${n} gambar${unsplit ? ` · ${unsplit} belum dipecah` : ` (${n / 4} referensi × 4)`} · 1 putaran ±${fmtTime(Math.round(n * b.sec))}` : '';
  $('bdResplit').classList.toggle('hidden', !unsplit);
  $('bdThumbs').innerHTML = n ? b.files.map((f, i) => `<div class="bd-th" title="${esc(f.name)}"><img src="${esc(f.url)}" loading="lazy" decoding="async" alt=""><i>${i + 1}</i><button data-i="${i}" title="Hapus">✕</button></div>`).join('') : '<div class="bd-empty">Belum ada gambar. Tekan “+ Tambah gambar” (bisa pilih banyak sekaligus). Gambar 2×2 otomatis dipecah jadi 4.</div>';
  const secs = BD.SECONDS.includes(b.sec) ? BD.SECONDS : [...BD.SECONDS, b.sec].sort((x, y) => x - y);
  $('bdSec').innerHTML = secs.map(v => `<option value="${v}" ${v === b.sec ? 'selected' : ''}>${v} detik</option>`).join('');
  $('bdTr').innerHTML = BD.TRANSITIONS.map(t => `<option value="${t.id}" ${t.id === b.transition ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  $('bdMotion').innerHTML = BD.MOTIONS.map(m => `<option value="${m.id}" ${m.id === b.motion ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  $('bdScale').innerHTML = BD.SCALES.map(m => `<option value="${m.id}" ${m.id === b.scale ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  document.querySelectorAll('#bdShuffle button').forEach(x => x.classList.toggle('selected', (x.dataset.v === '1') === !!b.shuffle));
  const fadeMax = Math.max(3, Math.min(40, Math.floor(b.sec / 2 * 10)));
  $('bdFadeRow').classList.toggle('hidden', cut); $('bdFade').max = fadeMax; $('bdFade').value = Math.round(Math.min(b.fade, fadeMax / 10) * 10); $('bdFadeVal').textContent = Math.min(b.fade, fadeMax / 10).toFixed(1) + ' dtk';
  $('bdMotIRow').classList.toggle('hidden', b.motion === 'none'); $('bdMotI').value = Math.round(b.motionI * 100); $('bdMotIVal').textContent = Math.round(b.motionI * 100) + '%';
  $('bdBright').value = Math.round(b.bright * 100); $('bdBrightVal').textContent = Math.round(b.bright * 100) + '%';
  $('bdZoom').value = Math.round(b.zoom * 100); $('bdZoomVal').textContent = Math.round(b.zoom * 100) + '%';
  $('bdMirror').innerHTML = BD.MIRRORS.map(m => `<option value="${m.id}" ${m.id === b.mirror.mode ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  $('bdMirIvRow').classList.toggle('hidden', b.mirror.mode !== 'alt'); $('bdMirIv').value = b.mirror.iv; $('bdMirIvVal').textContent = b.mirror.iv + ' dtk';
  $('bdMirMinRow').classList.toggle('hidden', b.mirror.mode !== 'after'); $('bdMirMin').value = b.mirror.min; $('bdMirMinVal').textContent = b.mirror.min + ' menit';
  $('bdHint').textContent = 'Backdrop adalah latar paling bawah; video sumber, spectrum, particles, dan teks ditumpuk di atasnya. Gambar disesuaikan ke 16:9 menurut “Skala gambar”, putaran terakhir menyambung mulus ke gambar pertama, dan diulang sepanjang lagu. Semua video yang dirender memakai backdrop yang sama. Preview animasi di kotak hanya perkiraan — gerak & transisi asli dirender ffmpeg (pakai “Preview hasil asli”).';
  renderOv();
}
function renderOv() {
  const o = vg.bd.ov, act = bdActive(), use = ovUse(), ck = o.chroma.on, fx = (id, v) => { $(id).value = v; };
  renderOvSrc();
  $('ovOn').checked = use; $('ovOn').disabled = !act; $('ovBody').classList.toggle('hidden', !use);
  $('ovIntro').textContent = !act ? 'Tanpa backdrop, video sumber menjadi dasar video, tetapi tetap bisa digeser, diperkecil/diperbesar, diberi blend, opacity, chroma key, dan mirror (hasil render sama dengan preview). Tambahkan gambar backdrop bila ingin latar di bawah video.' : o.on
    ? `Video sumber (${vg.mode === 'split' ? 'hasil bagi 2×2' : 'susunan 4 video'}) ditumpuk di atas backdrop. Atur blend, opacity, chroma key, ukuran/posisi, dan mirror. Spectrum, particles, dan teks tetap di atasnya.`
    : 'Mati: hanya backdrop gambar yang menjadi video — video sumber tidak perlu dipilih. Hidupkan untuk menumpuk video di atas backdrop (mis. video loop/green screen dengan blend Screen atau chroma key).';
  if (!use) return;
  $('ovBlend').innerHTML = OV.BLENDS.map(m => `<option value="${m.id}" ${m.id === o.blend ? 'selected' : ''}>${esc(m.name)}</option>`).join(''); $('ovBlend').disabled = ck;
  $('ovMirror').innerHTML = OV.MIRRORS.map(m => `<option value="${m.id}" ${m.id === o.mirror.mode ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  fx('ovOp', Math.round(o.op * 100)); $('ovOpVal').textContent = Math.round(o.op * 100) + '%';
  fx('ovSpeed', Math.round(o.speed * 100)); $('ovSpeedVal').textContent = Math.round(o.speed * 100) + '%';
  $('ovMinRow').classList.toggle('hidden', o.mirror.mode !== 'after'); fx('ovMin', o.mirror.min); $('ovMinVal').textContent = o.mirror.min + ' menit';
  $('ovIvRow').classList.toggle('hidden', o.mirror.mode !== 'alt'); fx('ovIv', o.mirror.iv); $('ovIvVal').textContent = o.mirror.iv + ' dtk';
  $('ovCk').checked = ck; $('ovCkBody').classList.toggle('hidden', !ck);
  fx('ovCkColor', o.chroma.color); $('ovCkHex').textContent = o.chroma.color;
  fx('ovCkSim', Math.round(o.chroma.sim * 100)); $('ovCkSimVal').textContent = Math.round(o.chroma.sim * 100) + '%';
  fx('ovCkSm', Math.round(o.chroma.smooth * 100)); $('ovCkSmVal').textContent = Math.round(o.chroma.smooth * 100) + '%';
  $('ovFull').checked = o.full; $('ovFree').classList.toggle('hidden', o.full);
  fx('ovX', Math.round(o.x * 100)); $('ovXVal').textContent = Math.round(o.x * 100) + '%';
  fx('ovY', Math.round(o.y * 100)); $('ovYVal').textContent = Math.round(o.y * 100) + '%';
  fx('ovSc', Math.round(o.scale * 100)); $('ovScVal').textContent = Math.round(o.scale * 100) + '%';
  $('ovHint').textContent = (ck ? 'Chroma key aktif: blend dikunci “Normal” (chroma memakai transparansi). ' : 'Screen menyembunyikan hitam, Multiply menyembunyikan putih. ') +
    'Di preview: seret bingkai emas untuk menggeser, tarik sudutnya (atau scroll) untuk mengubah ukuran, klik 2× untuk layar penuh. Preview memperlihatkan blend, opacity, ukuran/posisi, dan mirror “langsung”; chroma key serta mirror terjadwal hanya terlihat di hasil render (tidak ada di preview kotak); nilainya sama persis dengan yang diset di sini.';
}
/* masukkan video OVERLAY langsung dari kotak Overlay (backdrop = gambar, overlay = video) */
function renderOvSrc() {
  const box = $('ovSrc'); if (!box) return;
  if (vg.mode === 'split') {
    box.innerHTML = vg.source
      ? `<div class="vsrcbar"><span title="${esc(vg.source.path)}">🎞 ${esc(vg.source.name)}</span><button class="small-btn" data-ov="pick">Ganti video</button><button class="small-btn danger" data-ov="rm">✕</button></div>`
      : `<button class="vdrop" data-ov="pick">${icon('upload', 'lg')}<span>Masukkan video overlay</span><small>Video 16:9 (mp4 / mov / mkv / webm). Otomatis dibagi 2×2; bagian yang dirender dipilih di “Render bagian nomor”.</small></button>`;
  } else {
    box.innerHTML = '<div class="vlabel">Video overlay <span class="optional">4 slot (susunan 2×2 / kolom / baris)</span></div>' + vg.videos.map((v, i) => `<div class="vslot"><b>${i + 1}</b><span class="${v ? '' : 'empty-s'}" title="${esc(v?.path || '')}">${v ? esc(v.name) : 'Kosong (hitam)'}</span>
      <button class="small-btn" data-ovslot="${i}" data-ov="pickslot">${v ? 'Ganti' : 'Pilih'}</button>${v ? `<button class="small-btn danger" data-ovslot="${i}" data-ov="rmslot">✕</button>` : ''}</div>`).join('');
  }
}
$('ovSrc').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-ov]'); if (!b || vRendering) return;
  const i = Number(b.dataset.ovslot);
  if (b.dataset.ov === 'pick') await pickSource();
  else if (b.dataset.ov === 'rm') { vg.source = null; resetAllTf(); saveVG(); renderVSplit(); renderVPlaylist(); }
  else if (b.dataset.ov === 'pickslot') await pickInto(i);
  else if (b.dataset.ov === 'rmslot') { vg.videos[i] = null; saveVG(); renderVPreview(); renderVPlaylist(); }
  const has = vg.mode === 'split' ? !!vg.source : vg.videos.some(Boolean);
  if (has && !vg.bd.ov.on) { vg.bd.ov.on = true; saveVG(); }   // masukin video di kotak Overlay = overlay langsung hidup
  renderOv(); fxRenderBg();
});
const bdChanged = () => { saveVG(); renderBd(); fxRenderBg(); renderVPlaylist(); };
const ovChanged = () => { saveVG(); renderOv(); fxRenderBg(); renderVPlaylist(); };
const bdLive = () => { saveVG(); fxRenderBg(); };                 // geser slider: simpan + segarkan preview tanpa menggambar ulang panel
$('bdOn').onchange = (e) => { vg.bd.on = e.target.checked; bdChanged(); };
let bdBusy = false;
window.composer.onImageProgress && window.composer.onImageProgress((d) => { if (bdBusy) { const bt = $('bdResplit').disabled ? $('bdResplit') : $('bdAdd'); bt.textContent = `Memecah ${d.done}/${d.total}…`; } });
$('bdSplit').onchange = (e) => { vg.bd.split = e.target.checked; saveVG(); };
$('bdAdd').onclick = async () => {
  if (vRendering || bdBusy) return;
  const split = vg.bd.split !== false;
  bdBusy = true; $('bdAdd').disabled = true; if (split) $('bdAdd').textContent = 'Memecah gambar…';
  try {
    const { files: picked, failed } = await window.composer.pickImages(split); if (!picked.length && !failed.length) return;
    const have = new Set(vg.bd.files.map(f => f.path));
    let room = BD.MAX_IMAGES - vg.bd.files.length; if (split) room -= room % 4;
    const fresh = picked.filter(f => !have.has(f.path)), add = fresh.slice(0, Math.max(0, room));
    vg.bd.files.push(...add); if (add.length) vg.bd.on = true;
    if (failed.length) vErr(`${failed.length} gambar gagal dipecah — ${failed[0]}`);
    else if (add.length < fresh.length) toast(`Maksimal ${BD.MAX_IMAGES} gambar`);
    else if (add.length < picked.length) toast(`${picked.length - add.length} gambar dilewati (sudah ada)`);
    else if (split && add.length) toast(`${add.length / 4} gambar 2×2 dipecah → ${add.length} gambar`);
    bdChanged();
  } catch (e) { vErr(e.message); }
  finally { bdBusy = false; $('bdAdd').disabled = false; $('bdAdd').textContent = '+ Tambah gambar'; }
};
$('bdResplit').onclick = async () => {
  if (vRendering || bdBusy) return;
  const targets = vg.bd.files.filter(f => !bdIsQuad(f)); if (!targets.length) return;
  bdBusy = true; $('bdResplit').disabled = true; $('bdAdd').disabled = true; $('bdResplit').textContent = 'Memecah…';
  try {
    const { results, failed } = await window.composer.splitImages(targets.map(f => f.path));
    const map = new Map(results.map(r => [r.src, r.files]));
    const next = [];
    for (const f of vg.bd.files) { const q = map.get(f.path); if (q) next.push(...q); else next.push(f); }
    const seen = new Set(), uniq = next.filter(f => !seen.has(f.path) && seen.add(f.path));
    vg.bd.files = uniq.slice(0, BD.MAX_IMAGES);
    if (failed.length) vErr(`${failed.length} gambar gagal dipecah — ${failed[0]}`); else toast(`${results.length} gambar 2×2 dipecah → ${results.length * 4} gambar`);
    bdChanged();
  } catch (e) { vErr(e.message); }
  finally { bdBusy = false; $('bdResplit').disabled = false; $('bdAdd').disabled = false; $('bdResplit').textContent = '✂ Pecah yang sudah ada'; }
};
$('bdClear').onclick = () => { if (vRendering) return; vg.bd.files = []; bdChanged(); };
$('bdThumbs').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (!b || vRendering) return; vg.bd.files.splice(Number(b.dataset.i), 1); bdChanged(); });
$('bdSec').onchange = (e) => { vg.bd.sec = Number(e.target.value); vg.bd.fade = Math.min(vg.bd.fade, vg.bd.sec / 2); bdChanged(); };
$('bdTr').onchange = (e) => { vg.bd.transition = e.target.value; bdChanged(); };
$('bdMotion').onchange = (e) => { vg.bd.motion = e.target.value; bdChanged(); };
$('bdScale').onchange = (e) => { vg.bd.scale = e.target.value; bdChanged(); };
document.querySelectorAll('#bdShuffle button').forEach(x => x.onclick = () => { vg.bd.shuffle = x.dataset.v === '1'; bdChanged(); });
$('bdFade').oninput = (e) => { vg.bd.fade = Number(e.target.value) / 10; $('bdFadeVal').textContent = vg.bd.fade.toFixed(1) + ' dtk'; bdLive(); };
$('bdMotI').oninput = (e) => { vg.bd.motionI = Number(e.target.value) / 100; $('bdMotIVal').textContent = e.target.value + '%'; bdLive(); };
$('bdMirror').onchange = (e) => { vg.bd.mirror.mode = e.target.value; bdChanged(); };
$('bdMirIv').oninput = (e) => { vg.bd.mirror.iv = Number(e.target.value); $('bdMirIvVal').textContent = e.target.value + ' dtk'; bdLive(); };
$('bdMirMin').oninput = (e) => { vg.bd.mirror.min = Number(e.target.value); $('bdMirMinVal').textContent = e.target.value + ' menit'; bdLive(); };
$('bdZoom').oninput = (e) => { vg.bd.zoom = Number(e.target.value) / 100; $('bdZoomVal').textContent = e.target.value + '%'; bdLive(); };
$('bdBright').oninput = (e) => { vg.bd.bright = Number(e.target.value) / 100; $('bdBrightVal').textContent = e.target.value + '%'; bdLive(); };

// ----- overlay video -----
$('ovOn').onchange = (e) => { vg.bd.ov.on = e.target.checked; ovChanged(); };
$('ovBlend').onchange = (e) => { vg.bd.ov.blend = e.target.value; ovChanged(); };
$('ovMirror').onchange = (e) => { vg.bd.ov.mirror.mode = e.target.value; ovChanged(); };
$('ovCk').onchange = (e) => { vg.bd.ov.chroma.on = e.target.checked; if (e.target.checked) vg.bd.ov.blend = 'normal'; ovChanged(); };
$('ovFull').onchange = (e) => { vg.bd.ov.full = e.target.checked; ovChanged(); };
const ovSlider = (id, valId, apply, fmt) => { $(id).oninput = (e) => { apply(Number(e.target.value)); $(valId).textContent = fmt(Number(e.target.value)); bdLive(); }; };
ovSlider('ovOp', 'ovOpVal', v => vg.bd.ov.op = v / 100, v => v + '%');
ovSlider('ovSpeed', 'ovSpeedVal', v => vg.bd.ov.speed = v / 100, v => v + '%');
ovSlider('ovMin', 'ovMinVal', v => vg.bd.ov.mirror.min = v, v => v + ' menit');
ovSlider('ovIv', 'ovIvVal', v => vg.bd.ov.mirror.iv = v, v => v + ' dtk');
ovSlider('ovCkSim', 'ovCkSimVal', v => vg.bd.ov.chroma.sim = v / 100, v => v + '%');
ovSlider('ovCkSm', 'ovCkSmVal', v => vg.bd.ov.chroma.smooth = v / 100, v => v + '%');
ovSlider('ovX', 'ovXVal', v => vg.bd.ov.x = v / 100, v => v + '%');
ovSlider('ovY', 'ovYVal', v => vg.bd.ov.y = v / 100, v => v + '%');
ovSlider('ovSc', 'ovScVal', v => vg.bd.ov.scale = v / 100, v => v + '%');
$('ovCkColor').oninput = (e) => { vg.bd.ov.chroma.color = e.target.value; $('ovCkHex').textContent = e.target.value; saveVG(); };

/* ====================================================
   EFEK VISUAL (spectrum · particles · teks) — tiap cell punya efek sendiri
   ==================================================== */
if (!vg.fx || typeof vg.fx !== 'object') vg.fx = {};
if (!Array.isArray(vg.fx.sets)) { vg.fx.sets = [[], [], [], [], []]; if (Array.isArray(vg.fx.layers)) vg.fx.sets[4] = vg.fx.layers; delete vg.fx.layers; }
while (vg.fx.sets.length < 5) vg.fx.sets.push([]);
if (!(vg.fx.tab >= 0 && vg.fx.tab < 4)) vg.fx.tab = 0;
// v1.17.3: particles kini ikut lagu secara default -> hidupkan sekali untuk particles lama (bisa dimatikan lagi lewat centang)
if (!vg.fx.reactV2) { vg.fx.sets.forEach(s => (s || []).forEach(l => { if (l && l.type === 'particles') l.react = true; })); vg.fx.reactV2 = 1; }
let fxSel = null;
const fxMock = new Map();   // keadaan animasi mock per layer
const FONT_CSS = { impact: 'Impact', arialbd: 'Arial', segoe: '"Segoe UI"', georgia: 'Georgia', trebuc: '"Trebuchet MS"', comic: '"Comic Sans MS"', times: '"Times New Roman"', consola: 'Consolas' };
const fxIdx = () => vg.mode === 'split' ? vg.fx.tab : 4;           // mode 1 penuh: set tab 1-4 = efek tiap kuadran (A, B, C, D) di 1 video           // set efek aktif: cell 0-3 atau hasil gabungan (4)
const fxSet = () => vg.fx.sets[fxIdx()];
const HEXRE = /^#[0-9a-f]{6}$/i;
const fxPal = (id) => HEXRE.test(id) ? { id, name: id, hex: id } : FX.PALETTES.find(p => p.id === id) || FX.PALETTES[0];
const fxLayer = (id) => fxSet().find(l => l.id === id);
const fxDef = (l) => l.type === 'spectrum' ? FX.spectrumDef(l.fx) : l.type === 'particles' ? FX.particleDef(l.fx) : null;
const fxName = (l) => l.type === 'text' ? `Teks: ${(l.text || (l.useTitle ? 'Judul lagu' : '…')).slice(0, 14)}` : fxDef(l).name;
const fxIcon = (l) => ({ spectrum: '▮▮', particles: '✦', text: 'T' }[l.type]);
const fxStageEl = () => $('fxStage');

function fxNew(type) {
  const base = { id: uid(), type, on: true, color: 'auto', op: 1, sens: 1 };
  const n = fxSet().length;
  if (type === 'spectrum') return { ...base, fx: FX.SPECTRUMS[0].id, x: 0.5, y: 0.82, w: 0.5, glow: true };
  if (type === 'particles') return { ...base, fx: FX.PARTICLES[0].id, x: 0.5, y: 0.5, w: 1, q: 2, den: 1, spd: 1, react: true };
  return { ...base, type: 'text', text: 'PONCO', font: 'impact', size: 0.1, color: 'gold', style: 'neon', anim: 'static', useTitle: false, react: false, x: 0.5, y: 0.2 + (n % 3) * 0.1, w: 0.3 };
}

/* ---------- tab cell + stage ---------- */
function fxRenderTabs() {
  const el = $('fxTabs'), split = vg.mode === 'split';
  $('fxCopy').style.display = split ? '' : 'none';
  if (!split) { el.innerHTML = '<span class="fx-tabnote">Efek untuk video hasil gabungan</span>'; return; }
  el.innerHTML = CELLS.map((c, i) => `<button class="fx-tab${i === vg.fx.tab ? ' sel' : ''}${vOne() || vg.cells[i] ? '' : ' off'}" data-tab="${i}" title="${vOne() ? 'Set efek ' + (i + 1) + ' (kanvas penuh) pada video 1 penuh' : vg.cells[i] ? '' : 'Cell ini tidak dirender'}">${i + 1} · ${c}${vg.fx.sets[i].length ? `<i>${vg.fx.sets[i].length}</i>` : ''}</button>`).join('');
}
function fxRenderBg() {
  bdStop();
  const bg = $('fxBg'), split = vg.mode === 'split', bda = bdActive(), vidOn = !bda || vg.bd.ov.on;
  bg.className = 'fx-bg'; bg.innerHTML = '';
  ovFrameSync();
  let host = bg;
  // stage = scene penuh (latar + video): Bagi 2×2 = zoom/geser tab aktif · 1 penuh = zoom/geser tunggal
  if (bda) bdAttach(host);               // 1) latar: backdrop gambar (paling bawah)
  if (!vidOn) return;                    // overlay video mati -> hanya backdrop
  const wrap = document.createElement('div');   // 2) overlay: video sumber di atas backdrop
  if (split) {
    const vidHtml = (i, whole) => { const t = OV.sanitizeTf(vOne() ? vg.tf : vg.tfs[i], srcAr(), SRC_TA), d = OV.tfDims(srcAr(), SRC_TA), vw = d.cw * t.z, vh = d.ch * t.z, l = t.x - vw / 2, tp = t.y - vh / 2; return `<video class="q" data-i="${i}" src="${esc(vg.source.url)}" muted loop autoplay playsinline style="width:${vw * 100}%;height:${vh * 100}%;left:${l * 100}%;top:${tp * 100}%"></video>`; };
    if (vg.source) ensureSrcAr();
    wrap.className = 'ov-vid';
    wrap.innerHTML = vg.source ? vidHtml(vg.fx.tab) : bda ? '' : '<div class="fx-empty">Pilih video sumber untuk preview</div>';
  } else {
    wrap.className = 'ov-vid layout-' + vg.layout;
    wrap.innerHTML = vg.videos.map(v => `<div>${v ? `<video src="${esc(v.url)}" muted loop autoplay playsinline></video>` : ''}</div>`).join('');
  }
  ovApply(wrap);   // posisi/ukuran/opacity/blend/mirror juga tanpa backdrop (sama dengan render)
  host.appendChild(wrap);
}
function fxRenderGrid() {   // mode Bagi 2×2: layar sudah 1 cell penuh -> tanpa garis pecah grid; garis hanya untuk video gabungan
  const g = $('fxGrid'), split = vg.mode === 'split';
  g.innerHTML = split ? '' : '<i></i><i></i><i></i><i></i>'; g.className = split ? 'fx-grid none' : 'fx-grid';
}
function fxRenderLayers() {
  const box = $('fxLayers'), H = fxStageEl().clientHeight || 300;
  box.innerHTML = fxSet().map((l) => {
    const sel = l.id === fxSel ? ' sel' : '', off = l.on === false ? ' off' : '', rc = l.react ? ' react' : '';
    if (l.type === 'text') {
      const st = `left:${l.x * 100}%;top:${l.y * 100}%;font-size:${Math.max(8, l.size * H)}px;font-family:${FONT_CSS[l.font] || 'Arial'};color:${fxPal(l.color === 'auto' ? 'white' : l.color).hex};opacity:${l.op ?? 1}`;
      const label = esc(l.useTitle ? '♪ Judul lagu otomatis' : (l.text || 'Teks'));
      if (l.anim === 'marquee') return `<div class="fx-l t-text t-crawl st-${l.style}${sel}${off}${rc}" data-id="${l.id}" style="${st}"><div class="cr-track"><span>${label}</span></div></div>`;
      return `<div class="fx-l t-text st-${l.style}${sel}${off}${rc}" data-id="${l.id}" style="${st}">${label}</div>`;
    }
    const h = FX.layerH(l);
    const st = `left:${(l.x - l.w / 2) * 100}%;top:${(l.y - h / 2) * 100}%;width:${l.w * 100}%;height:${h * 100}%;opacity:${l.op ?? 1}`;
    return `<div class="fx-l t-${l.type}${sel}${off}${rc}" data-id="${l.id}" style="${st}"><canvas></canvas><em>${esc(fxName(l))}</em><b class="fx-h" title="Tarik untuk ubah ukuran"></b></div>`;
  }).join('');
}
function fxRenderChips() {
  const L = fxSet();
  $('fxChips').innerHTML = L.length ? L.map(l => `<span class="fx-chip${l.id === fxSel ? ' sel' : ''}${l.on === false ? ' off' : ''}" data-id="${l.id}"><i>${fxIcon(l)}</i><u data-a="sel">${esc(fxName(l))}</u><button data-a="eye" title="Tampil / sembunyi">${l.on === false ? '○' : '●'}</button><button data-a="del" title="Hapus">✕</button></span>`).join('') : '<span class="fx-none">Belum ada efek di sini. Tambahkan Spectrum, Particles, atau Teks.</span>';
}
/* dropdown pilihan efek: dikelompokkan per kategori (optgroup) + tombol ◀ ▶ untuk lompat ke efek sebelum/sesudahnya */
function fxPicker(l, list, catOf) {
  const groups = new Map(); list.forEach(d => { const c = catOf(d); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(d); });
  const opts = [...groups].map(([c, ds]) => `<optgroup label="${esc(c)} (${ds.length})">${ds.map(d => `<option value="${d.id}" ${d.id === l.fx ? 'selected' : ''}>${esc(d.name)}${d.heavy ? ' ⚡berat' : ''}</option>`).join('')}</optgroup>`).join('');
  return `<div class="fx-r"><b>Efek</b><button class="small-btn" data-step="-1" title="Efek sebelumnya">◀</button><select class="vin fx-sel" data-k="fx">${opts}</select><button class="small-btn" data-step="1" title="Efek berikutnya">▶</button></div><div class="hint fx-count">${list.length} pilihan · gunakan ◀ ▶ untuk menjelajah cepat · ⚡berat = render jauh lebih lambat (±2–3×)</div>`;
}
function fxRenderInsp() {
  const l = fxLayer(fxSel), el = $('fxInsp');
  if (!l) { el.innerHTML = ''; return; }
  const sw = FX.PALETTES.filter(p => l.type === 'text' ? p.id !== 'auto' && p.id !== 'rainbow' : true)
    .map(p => `<button class="fx-sw${l.color === p.id ? ' sel' : ''}" data-k="color" data-v="${p.id}" title="${p.name}" style="${p.id === 'rainbow' ? 'background:conic-gradient(#f33,#fc3,#3f6,#3cf,#93f,#f33)' : p.id === 'auto' ? 'background:linear-gradient(135deg,#fff 50%,#555 50%)' : 'background:' + p.hex}"></button>`).join('');
  const rng = (k, label, min, max, val, unit = '') => `<div class="fx-r"><b>${label}</b><input type="range" data-k="${k}" min="${min}" max="${max}" value="${Math.round(val)}"><span>${Math.round(val)}${unit}</span></div>`;
  let h = '';
  if (l.type === 'spectrum') {
    h += fxPicker(l, FX.SPECTRUMS, (d) => d.cat);
  } else if (l.type === 'particles') {
    h += fxPicker(l, FX.PARTICLES, (d) => d.cat);
  } else {
    h += `<div class="fx-r"><b>Teks</b><input class="vin" data-k="text" spellcheck="false" value="${esc(l.text || '')}" placeholder="Tulis teks…"></div>
    <div class="fx-r"><b>Font</b><select class="vin" data-k="font">${FX.FONTS.map(f => `<option value="${f.id}" ${f.id === l.font ? 'selected' : ''}>${f.name}</option>`).join('')}</select>
      <select class="vin" data-k="style">${FX.TEXT_STYLES.map(f => `<option value="${f.id}" ${f.id === l.style ? 'selected' : ''}>${f.name}</option>`).join('')}</select>
      <select class="vin" data-k="anim">${FX.TEXT_ANIMS.map(f => `<option value="${f.id}" ${f.id === l.anim ? 'selected' : ''}>${f.name}</option>`).join('')}</select></div>
    <div class="fx-r"><label class="fx-snap"><input type="checkbox" data-k="useTitle" ${l.useTitle ? 'checked' : ''}> Pakai judul lagu (ganti otomatis tiap lagu)</label></div>`;
    if (l.anim === 'marquee') {
      const sp = l.crawlSpeed ?? 160, gp = l.crawlSpacing ?? 120;
      h += `<div class="fx-crawl"><div class="fx-crawl-h"><b>Crawling Text (Running Text)</b><small>Geser ke kiri tak terbatas</small></div>
      <div class="fx-crawl-r"><label>Kecepatan (Speed): <u data-cv="crawlSpeed">${sp} px/s</u></label><input type="range" data-cr="crawlSpeed" min="20" max="1000" step="5" value="${sp}"></div>
      <div class="fx-crawl-r"><label>Jarak Antar Teks (Spacing): <u data-cv="crawlSpacing">${gp} px</u></label><input type="range" data-cr="crawlSpacing" min="0" max="800" step="5" value="${gp}"></div></div>`;
    }
  }
  const cur = HEXRE.test(l.color) ? l.color : (l.type === 'text' ? fxPal(l.color).hex : '#ffffff');
  h += `<div class="fx-r"><b>Warna</b><div class="fx-sws">${sw}<label class="fx-cp${HEXRE.test(l.color) ? ' sel' : ''}" title="Pilih warna sendiri"><input type="color" data-cc value="${cur}"><span>Pilih warna…</span><code>${HEXRE.test(l.color) ? l.color.toUpperCase() : ''}</code></label></div></div>`;
  h += l.type === 'text' ? rng('size', 'Ukuran', 2, 40, l.size * 100, '%') : rng('w', l.type === 'particles' ? 'Area' : 'Ukuran', l.type === 'particles' ? 20 : 8, 200, l.w * 100, '%');
  h += rng('op', 'Opasitas', 10, 100, (l.op ?? 1) * 100, '%');
  if (l.type === 'particles') {
    h += rng('den', 'Kepadatan', 30, 300, (l.den || 1) * 100, '%') + rng('spd', 'Kecepatan', 0, 300, (l.spd ?? 1) * 100, '%');
    h += `<div class="fx-r"><b>Kualitas</b><div class="segmented compact">${[[1, 'Hemat'], [2, 'Normal'], [3, 'Halus']].map(([v, n]) => `<button data-k="q" data-v="${v}" class="${(l.q || 2) === v ? 'selected' : ''}">${n}</button>`).join('')}</div></div>`;
  }
  if (l.type === 'spectrum') {
    h += `<div class="fx-r"><label class="fx-snap"><input type="checkbox" data-k="glow" ${l.glow !== false ? 'checked' : ''}> Efek glow (lebih cerah, sedikit lebih berat)</label></div>`;
    h += rng('sens', 'Sensitif', 30, 300, (l.sens || 1) * 100, '%');
    if (FX.spectrumDef(l.fx).bass) h += '<div class="hint">Preset ini berdenyut mengikuti nada rendah (bass) lagu.</div>';
  } else {
    h += `<div class="fx-r"><label class="fx-snap"><input type="checkbox" data-k="react" ${l.react ? 'checked' : ''}> Ikut lagu (terang-redup mengikuti dentuman musik; mati = jalan sendiri)</label></div>`;
    if (l.react) h += rng('sens', 'Sensitif', 30, 300, (l.sens || 1) * 100, '%');
  }
  h += `<div class="fx-r"><b>Taruh di</b><div class="fx-pos"><button data-pos="tl">↖ Kiri atas</button><button data-pos="tr">↗ Kanan atas</button><button data-pos="bl">↙ Kiri bawah</button><button data-pos="br">↘ Kanan bawah</button><button data-pos="c">● Tengah</button></div></div>`;
  el.innerHTML = h;
}
const fxAll = () => { fxRenderTabs(); fxRenderBg(); fxRenderGrid(); fxRenderLayers(); fxRenderChips(); fxRenderInsp(); };
/* undo / redo (snapshot seluruh set efek) */
const fxHist = { stack: [JSON.stringify(vg.fx.sets)], i: 0, t: 0, key: '' };
const fxClip = { items: [], n: 0 };
function fxSave(key) {   // key = jenis aksi kontinu (drag/slider/ketik) -> digabung jadi 1 langkah undo; tanpa key = selalu langkah baru
  saveVG();
  const snap = JSON.stringify(vg.fx.sets);
  if (snap === fxHist.stack[fxHist.i]) return;
  const now = Date.now();
  fxHist.stack.length = fxHist.i + 1;
  if (key && key === fxHist.key && now - fxHist.t < 700 && fxHist.i > 0) fxHist.stack[fxHist.i] = snap;   // geseran slider / drag digabung jadi 1 langkah
  else { fxHist.stack.push(snap); fxHist.i++; if (fxHist.stack.length > 60) { fxHist.stack.shift(); fxHist.i--; } }
  fxHist.t = now; fxHist.key = key || '';
}
function fxHistGo(d) {
  const i = fxHist.i + d; if (i < 0 || i >= fxHist.stack.length) return;
  fxHist.i = i; fxHist.t = 0; fxHist.key = '';
  vg.fx.sets = JSON.parse(fxHist.stack[i]);
  if (!fxLayer(fxSel)) fxSel = null;
  saveVG(); fxAll();
}

/* ---------- aksi ---------- */
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
  if (fxSet().length >= 10) return vErr('Maksimal 10 efek per cell.');
  const l = fxNew(b.dataset.add); fxSet().push(l); fxSel = l.id; fxSave(); fxAll();
});
$('fxTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  vg.fx.tab = Number(b.dataset.tab); fxSel = null; fxSave(); fxAll(); if (vg.mode === 'split' && vg.source) renderVSplit();
});
$('fxCopy').onclick = () => {
  const src = vg.fx.sets[vg.fx.tab];
  if (!src.length) return vErr('Cell ini belum punya efek untuk disalin.');
  for (let i = 0; i < 4; i++) if (i !== vg.fx.tab) vg.fx.sets[i] = src.map(l => ({ ...l, id: uid() }));
  fxSave(); fxRenderTabs();
};
$('fxChips').addEventListener('click', (e) => {
  const c = e.target.closest('.fx-chip'); if (!c) return;
  const id = c.dataset.id, a = e.target.closest('[data-a]')?.dataset.a, l = fxLayer(id); if (!l) return;
  if (a === 'del') { vg.fx.sets[fxIdx()] = fxSet().filter(x => x.id !== id); if (fxSel === id) fxSel = null; fxMock.delete(id); fxSave(); return fxAll(); }
  if (a === 'eye') { l.on = l.on === false; fxSave(); fxRenderLayers(); return fxRenderChips(); }
  fxSel = id; fxRenderLayers(); fxRenderChips(); fxRenderInsp();
});
$('fxPreview').onclick = async () => {
  if (vRendering) return;
  const split = vg.mode === 'split', e0 = vg.songs.map(vRes).filter(Boolean)[0];
  if (!e0) return vErr('Tambahkan minimal 1 lagu ke playlist dulu (dipakai untuk audio preview).');
  if (split && !vg.source && !bdNoVideo()) return vErr('Pilih video sumber dulu.');
  if (!split && !vg.videos.some(Boolean) && !bdNoVideo()) return vErr('Pilih minimal 1 video.');
  vRendering = true; $('vCancel').classList.remove('hidden'); $('fxPreview').disabled = true; renderVPlaylist();
  try {
    const r = await window.composer.previewFx({
      mode: vg.mode, source: vg.source?.path, srcTf: vg.tf, srcTfs: vg.tfs, videos: vg.videos.map(v => v?.path || null), layout: vg.layout, cell: vOne() ? 4 : vg.fx.tab, profile: vg.profile, backdrop: bdPayload(),
      song: e0.path ? { path: e0.path, title: e0.title } : { url: e0.url, title: e0.title }, fx: { sets: vg.fx.sets }
    });
    if (r?.canceled) return toast('Preview dibatalkan');
    const v = $('fxPrevVideo'); v.src = r.url; $('fxPrevInfo').textContent = `Hasil asli ${Math.round(r.seconds)} detik pertama · resolusi ${CBR[vg.profile]} · ${split ? (vOne() ? 'video 1 penuh' : 'Cell ' + (vg.fx.tab + 1)) : 'video gabungan'}`;
    $('fxPrev').hidden = false; v.play().catch(() => { });
  } catch (e) { vErr(e.message || 'Preview gagal'); }
  finally { vRendering = false; $('vCancel').classList.add('hidden'); $('vProg').classList.add('hidden'); $('vProgBar').style.width = '0'; $('fxPreview').disabled = false; renderVPlaylist(); }
};
const fxPrevClose = () => { $('fxPrev').hidden = true; const v = $('fxPrevVideo'); v.pause(); v.removeAttribute('src'); v.load(); };
$('fxPrevClose').onclick = fxPrevClose;
$('fxPrev').addEventListener('pointerdown', (e) => { if (e.target === $('fxPrev')) fxPrevClose(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('fxPrev').hidden) fxPrevClose(); });
$('fxSnap').checked = vg.fxSnap !== false;
$('fxSnap').onchange = (e) => { vg.fxSnap = e.target.checked; fxSave(); };
$('fxInsp').addEventListener('click', (e) => {
  const l = fxLayer(fxSel); if (!l) return;
  const k = e.target.closest('[data-k]'), pos = e.target.closest('[data-pos]'), stp = e.target.closest('[data-step]');
  if (stp && (l.type === 'spectrum' || l.type === 'particles')) {
    const list = l.type === 'spectrum' ? FX.SPECTRUMS : FX.PARTICLES, i = list.findIndex(d => d.id === l.fx);
    l.fx = list[(i + Number(stp.dataset.step) + list.length) % list.length].id; fxMock.delete(l.id);
    fxSave(); fxRenderLayers(); fxRenderChips(); return fxRenderInsp();
  }
  if (pos) {
    const P = { tl: [0.25, 0.25], tr: [0.75, 0.25], bl: [0.25, 0.75], br: [0.75, 0.75], c: [0.5, 0.5] }[pos.dataset.pos];
    l.x = P[0]; l.y = P[1];
    if (pos.dataset.pos === 'c') { if (l.type === 'particles') l.w = 1; }
    else if (l.type === 'particles') l.w = 0.5; else if (l.type === 'spectrum') l.w = Math.min(l.w, 0.46);
    fxSave(); return fxAll();
  }
  if (k && k.tagName === 'BUTTON' && (k.dataset.k === 'color' || k.dataset.k === 'q')) {
    l[k.dataset.k] = k.dataset.k === 'q' ? Number(k.dataset.v) : k.dataset.v;
    if (k.dataset.k === 'fx') fxMock.delete(l.id);
    fxSave(); fxRenderLayers(); fxRenderChips(); fxRenderInsp();
  }
});
$('fxInsp').addEventListener('input', (e) => {
  const l0 = fxLayer(fxSel), t0 = e.target;
  if (l0 && t0.dataset.cc !== undefined) {   // pemilih warna bebas
    l0.color = t0.value.toLowerCase();
    const lb = t0.closest('.fx-cp'); lb.classList.add('sel'); lb.querySelector('code').textContent = t0.value.toUpperCase();
    t0.closest('.fx-sws').querySelectorAll('.fx-sw.sel').forEach(x => x.classList.remove('sel'));
    fxSave('cc:' + l0.id); fxRenderLayers(); return;
  }
  if (l0 && t0.dataset.cr) {   // slider Crawling Text
    const v = Number(t0.value), k0 = t0.dataset.cr; l0[k0] = v;
    const u = t0.parentElement.querySelector('[data-cv]'); if (u) u.textContent = v + (k0 === 'crawlSpeed' ? ' px/s' : ' px');
    fxSave('c:' + l0.id + k0); return;
  }
  const l = fxLayer(fxSel), t = e.target, k = t.dataset.k; if (!l || !k) return;
  if (t.type === 'range') {
    const v = Number(t.value); t.nextElementSibling.textContent = v + '%';
    if (k === 'size') l.size = v / 100; else l[k] = v / 100;
    if (k === 'den' || k === 'spd') fxMock.delete(l.id);
    fxSave('r:' + l.id + k); fxRenderLayers();
  } else if (t.tagName === 'INPUT' && t.type === 'text') { l.text = t.value; fxSave('t:' + l.id); fxRenderLayers(); fxRenderChips(); }
});
$('fxInsp').addEventListener('change', (e) => {
  const l = fxLayer(fxSel), t = e.target, k = t.dataset.k; if (!l || !k) return;
  const v0 = t.value;
  if (t.type === 'checkbox') l[k] = t.checked; else if (t.tagName === 'SELECT') l[k] = t.value; else return;
  if (k === 'fx') fxMock.delete(l.id);
  if (k === 'anim' && v0 === 'marquee') { if (l.crawlSpeed == null) l.crawlSpeed = 160; if (l.crawlSpacing == null) l.crawlSpacing = 120; }
  fxSave(); fxRenderLayers(); fxRenderChips(); if (k === 'react' || k === 'fx' || k === 'anim') fxRenderInsp();
});
const fxEditing = () => {   // sedang mengetik di kolom teks? biarkan Ctrl+C/V/Z dll bekerja normal
  const a = document.activeElement; if (!a) return false;
  if (a.isContentEditable || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') return true;
  return a.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/.test(a.type);
};
const fxClone = (l, dx = 0, dy = 0) => ({ ...JSON.parse(JSON.stringify(l)), id: uid(), x: l.x + dx, y: l.y + dy });
function fxDelete() { if (!fxSel) return; vg.fx.sets[fxIdx()] = fxSet().filter(x => x.id !== fxSel); fxMock.delete(fxSel); fxSel = null; fxSave(); fxAll(); }
function fxClipCopy(cut) {
  const l = fxLayer(fxSel); if (!l) return;
  fxClip.items = [JSON.parse(JSON.stringify(l))]; fxClip.n = 0;
  if (cut) fxDelete();
}
function fxPaste() {
  if (!fxClip.items.length) return;
  if (fxSet().length >= 10) return vErr('Maksimal 10 efek per cell.');
  fxClip.n++; const o = 0.03 * fxClip.n;
  const l = fxClone(fxClip.items[0], o, o); l.x = Math.min(1.1, l.x); l.y = Math.min(1.1, l.y);
  fxSet().push(l); fxSel = l.id; fxSave(); fxAll();
}
function fxDuplicate() {
  const l = fxLayer(fxSel); if (!l) return;
  if (fxSet().length >= 10) return vErr('Maksimal 10 efek per cell.');
  const c = fxClone(l, 0.04, 0.04), L = fxSet(); L.splice(L.indexOf(l) + 1, 0, c); fxSel = c.id; fxSave(); fxAll();
}
function fxMoveLayer(d) {   // [ turun · ] naik (urutan tumpukan)
  const L = fxSet(), i = L.findIndex(x => x.id === fxSel), j = i + d; if (i < 0 || j < 0 || j >= L.length) return;
  [L[i], L[j]] = [L[j], L[i]]; fxSave(); fxAll();
}
const fxCyclable = (l) => !!l && (l.type === 'spectrum' || l.type === 'particles');
function fxStepEffect(l, dir, n = 1, keepFocus = false) {   // ← → : efek sebelumnya / berikutnya (urutan sama dengan tombol ◀ ▶)
  const list = l.type === 'spectrum' ? FX.SPECTRUMS : FX.PARTICLES, i = Math.max(0, list.findIndex(d => d.id === l.fx)), L = list.length;
  const d = list[(((i + dir * n) % L) + L) % L];
  l.fx = d.id; fxMock.delete(l.id);
  fxSave('step:' + l.id); fxRenderLayers(); fxRenderChips(); fxRenderInsp();
  if (keepFocus) { const sel = document.querySelector('#fxInsp .fx-sel'); if (sel) sel.focus(); }
  toast(`${list.indexOf(d) + 1}/${L} · ${d.name}`);
}
window.addEventListener('keydown', (e) => {
  if (view !== 'video' || vRendering || e.defaultPrevented) return;
  const stageStyle = $('fxStage').classList; if (e.key === 'Control') stageStyle.add('ctrl');
  const lr = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
  const act = document.activeElement;
  if (lr && !e.altKey && !e.ctrlKey && !e.metaKey && act && act.classList && act.classList.contains('fx-sel')) {   // fokus di dropdown efek
    const l = fxLayer(fxSel);
    if (fxCyclable(l)) { e.preventDefault(); return fxStepEffect(l, e.key === 'ArrowRight' ? 1 : -1, e.shiftKey ? 5 : 1, true); }
  }
  if (fxEditing()) return;
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); return fxHistGo(-1); }
  if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); return fxHistGo(1); }
  if (ctrl && k === 'c') { if (!fxSel) return; e.preventDefault(); return fxClipCopy(false); }
  if (ctrl && k === 'x') { if (!fxSel) return; e.preventDefault(); return fxClipCopy(true); }
  if (ctrl && k === 'v') { if (!fxClip.items.length) return; e.preventDefault(); return fxPaste(); }
  if (ctrl && k === 'd') { e.preventDefault(); return fxDuplicate(); }
  if (ctrl || e.metaKey) return;
  if (/^[1-4]$/.test(e.key) && vg.mode === 'split' && !e.altKey) {   // 1-4: pindah cell
    e.preventDefault(); vg.fx.tab = Number(e.key) - 1; fxSel = null; fxSave(); if (vg.source) renderVSplit(); return fxAll();
  }
  if (lr && !e.altKey) {   // ← → : efek spectrum/particles sebelumnya / berikutnya (tanpa pilihan: pakai efek pertama cell ini)
    let l = fxLayer(fxSel);
    if (!fxCyclable(l)) { const first = fxSet().find(fxCyclable); if (first && !(l && l.type === 'text')) { l = first; fxSel = l.id; } }
    if (fxCyclable(l)) { e.preventDefault(); return fxStepEffect(l, e.key === 'ArrowRight' ? 1 : -1, e.shiftKey ? 5 : 1); }
  }
  if (!fxSel) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return fxDelete(); }
  if (e.key === 'Escape') { fxSel = null; return fxAll(); }
  if (e.key === '[') { e.preventDefault(); return fxMoveLayer(-1); }
  if (e.key === ']') { e.preventDefault(); return fxMoveLayer(1); }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (dir) {   // geser posisi: ↑ ↓ biasa · ← → hanya untuk efek Teks, atau Alt + panah untuk semua efek
    e.preventDefault(); const l = fxLayer(fxSel), st = e.shiftKey ? 0.05 : 0.005;
    l.x = Math.min(1.1, Math.max(-0.1, l.x + dir[0] * st)); l.y = Math.min(1.1, Math.max(-0.1, l.y + dir[1] * st));
    fxSave('a:' + l.id); fxRenderLayersKeepSel(); fxRenderInsp();
  }
});
window.addEventListener('keyup', (e) => { if (e.key === 'Control') $('fxStage').classList.remove('ctrl'); });
window.addEventListener('blur', () => $('fxStage').classList.remove('ctrl'));

/* ---------- drag & resize ---------- */
const SNAP = [0.25, 0.5, 0.75];
$('fxLayers').addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.fx-l'); if (!el || vRendering) return;
  let l = fxLayer(el.dataset.id); if (!l) return;
  e.preventDefault();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();   // supaya Delete / Ctrl+C langsung berfungsi
  const resize = !!e.target.closest('.fx-h');
  if ((e.ctrlKey || e.metaKey) && !resize) {          // Ctrl + seret = duplikat, lalu salinannya yang digeser
    if (fxSet().length >= 10) return vErr('Maksimal 10 efek per cell.');
    const c = fxClone(l), L = fxSet(); L.splice(L.indexOf(l) + 1, 0, c); l = c; fxSel = c.id; fxAll();
  } else if (fxSel !== l.id) { fxSel = l.id; fxRenderLayers(); fxRenderChips(); fxRenderInsp(); }
  const st = fxStageEl().getBoundingClientRect();
  const sx = e.clientX, sy = e.clientY, ox = l.x, oy = l.y;
  const move = (ev) => {
    if (resize && l.type !== 'text') {
      const cx = l.x * st.width, px = ev.clientX - st.left;
      l.w = Math.min(2, Math.max(l.type === 'particles' ? 0.2 : 0.08, 2 * Math.abs(px - cx) / st.width));
    } else {
      let nx = ox + (ev.clientX - sx) / st.width, ny = oy + (ev.clientY - sy) / st.height;
      if ($('fxSnap').checked && !ev.altKey) for (const g of SNAP) { if (Math.abs(nx - g) < 0.022) nx = g; if (Math.abs(ny - g) < 0.022) ny = g; }
      l.x = Math.min(1.1, Math.max(-0.1, nx)); l.y = Math.min(1.1, Math.max(-0.1, ny));
    }
    fxRenderLayersKeepSel();
  };
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); fxSave('d:' + l.id); fxRenderInsp(); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
});
function fxRenderLayersKeepSel() {   // update posisi tanpa membangun ulang (supaya drag mulus)
  fxSet().forEach((l) => {
    const el = $('fxLayers').querySelector(`[data-id="${l.id}"]`); if (!el) return;
    if (l.type === 'text') { el.style.left = l.x * 100 + '%'; el.style.top = l.y * 100 + '%'; return; }
    const h = FX.layerH(l);
    el.style.left = (l.x - l.w / 2) * 100 + '%'; el.style.top = (l.y - h / 2) * 100 + '%'; el.style.width = l.w * 100 + '%'; el.style.height = h * 100 + '%';
  });
}
$('fxStage').addEventListener('pointerdown', (e) => { if (e.target.closest('.fx-l')) return; if (fxSel) { fxSel = null; fxRenderLayers(); fxRenderChips(); fxRenderInsp(); } });
new ResizeObserver(() => { if (view === 'video') fxRenderLayers(); }).observe($('fxStage'));

/* ---------- preview animasi (perkiraan visual, hasil asli dirender ffmpeg) ---------- */
function fxColor(l, t) {
  const def = fxDef(l); let id = l.color || 'auto';
  if (id === 'auto') id = def?.natural ? null : (def?.color || 'white');
  if (!id) return null;
  if (id === 'rainbow') return `hsl(${(t * 70) % 360},90%,60%)`;
  return fxPal(id).hex;
}
const bandH = (i, n, t) => (0.18 + 0.82 * Math.abs(Math.sin(t * 2.1 + i * 0.55) * Math.sin(t * 1.3 + i * 0.23 + 1))) * (1 - 0.45 * i / n);
const kick = (t) => Math.pow(0.5 + 0.5 * Math.sin(t * 7), 3);
function fxMockSpectrum(c, w, h, l, t) {
  if (window.PonoRender) { try { window.PonoRender.drawPreview(c, w, h, l, t); return; } catch (e) { console.warn('preview', e); } }
  const id = l.fx, col = fxColor(l, t), n = 36;
  c.shadowBlur = 0; c.lineWidth = Math.max(1.5, w / 160);
  { const d = FX.spectrumDef(id); if (FX.SPECTRUMS.indexOf(d) >= 25) return fxMockNew(c, w, h, l, t, d, col); }
  if (!col) {   // spektrogram / CQT: kolom warna bergulir
    for (let x = 0; x < w; x += 3) for (let y = 0; y < h; y += 4) {
      const v = Math.abs(Math.sin((x * 0.03 - t * 3) + y * 0.05) * Math.cos(y * 0.07 + t));
      c.fillStyle = `hsl(${260 - v * 240 + (id === 'rainbow-spec' ? 90 : 0)},90%,${12 + v * 50}%)`; c.fillRect(x, y, 3, 4);
    }
    return;
  }
  c.fillStyle = c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = l.glow === false ? 0 : 8;
  const wob = (a, r) => r * (1 + 0.25 * Math.sin(a * 9 + t * 5) * Math.sin(a * 4 - t * 3));
  if (id === 'bass-ring' || id === 'bass-orb') {
    const k = kick(t), r = Math.min(w, h) * (id === 'bass-ring' ? 0.2 + 0.25 * k : 0.12 + 0.34 * k);
    if (id === 'bass-ring') { c.lineWidth = Math.max(2, w / 45); c.beginPath(); c.arc(w / 2, h / 2, r, 0, 7); c.stroke(); }
    else { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r); g.addColorStop(0, '#fff'); g.addColorStop(0.5, col); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.beginPath(); c.arc(w / 2, h / 2, r, 0, 7); c.fill(); }
    return;
  }
  if (/^wave-ring|ring-line$/.test(id)) {
    const r0 = Math.min(w, h) * 0.31; c.beginPath();
    for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, r = wob(a, r0); i ? c.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r) : c.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
    c.closePath(); c.stroke(); return;
  }
  if (/^wave/.test(id)) {
    c.beginPath();
    for (let x = 0; x <= w; x += 2) { const a = Math.sin(x * 0.05 + t * 4) * Math.sin(x * 0.011 + t) * h * 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2)); x ? c.lineTo(x, h / 2 + a) : c.moveTo(x, h / 2 + a); }
    c.stroke(); return;
  }
  if (id === 'circle-ring') {
    const r0 = Math.min(w, h) * 0.31; c.translate(w / 2, h / 2);
    for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, L = r0 * (0.05 + bandH(i % 36, 36, t) * 0.38); c.beginPath(); c.moveTo(Math.cos(a) * (r0 - L), Math.sin(a) * (r0 - L)); c.lineTo(Math.cos(a) * (r0 + L), Math.sin(a) * (r0 + L)); c.stroke(); }
    return;
  }
  if (id === 'lissajous' || id === 'polar-scope') {
    c.beginPath();
    for (let i = 0; i < 300; i++) { const a = i / 300 * Math.PI * 2; const x = w / 2 + Math.sin(a * 3 + t * 2) * w * 0.4, y = h / 2 + Math.sin(a * 2 + t) * h * 0.4; i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke(); return;
  }
  if (id === 'vu-meter') { for (let k = 0; k < 2; k++) c.fillRect(0, k * h / 2 + 2, w * (0.2 + 0.75 * Math.abs(Math.sin(t * 2 + k))), h / 2 - 4); return; }
  if (id === 'neon-line') { c.beginPath(); for (let i = 0; i < n; i++) { const x = i / (n - 1) * w, y = h - bandH(i, n, t) * h; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); return; }
  if (id === 'dot-matrix') { for (let i = 0; i < n; i++) { const y = h - bandH(i, n, t) * h; c.beginPath(); c.arc(i / n * w + w / n / 2, y, Math.max(1.5, w / n / 4), 0, 7); c.fill(); } return; }
  if (id === 'histogram') { for (let i = 0; i < n; i++) { const bh = bandH(i, n, t) * h; c.globalAlpha = 0.6; c.fillRect(i / n * w, h - bh, w / n - 1, bh); } c.globalAlpha = 1; return; }
  const mir = id === 'mirror-bars', led = id === 'led-eq';
  for (let i = 0; i < n; i++) {
    const bh = bandH(i, n, t) * (mir ? h / 2 : h), x = i / n * w + 1, bw = w / n - 2;
    if (mir) c.fillRect(x, h / 2 - bh, bw, bh * 2); else c.fillRect(x, h - bh, bw, bh);
  }
  if (led) { c.globalCompositeOperation = 'destination-out'; c.shadowBlur = 0; for (let y = 0; y < h; y += Math.max(5, h / 14)) c.fillRect(0, y, w, 2); c.globalCompositeOperation = 'source-over'; }
}
/* preview 20 spectrum baru (perkiraan visual; hasil asli dirender ffmpeg) */
function fxMockNew(c, w, h, l, t, d, col) {
  if (d.v15) return fxMockV15(c, w, h, l, t, d, col);
  const mk = d.mk, n = 40, glow = l.glow === false ? 0 : 8, mc = col ? null : d.mc;
  c.lineWidth = Math.max(1.5, w / 160); c.shadowBlur = glow; c.shadowColor = col || '#fff';
  const rainbow = (i, m) => `hsl(${(i / m) * 330},95%,60%)`;
  const setC = (i, m, y) => { c.fillStyle = c.strokeStyle = col || (mc === 'rainbow' ? rainbow(i, m) : '#fff'); };
  const bars = (x0, wid, base, maxH, m, up = true, cb) => { for (let i = 0; i < m; i++) { const bh = bandH(i, m, t) * maxH, x = x0 + i / m * wid; setC(i, m); if (cb) cb(i, x, bh); c.fillRect(x + 1, up ? base - bh : base, wid / m - 2, bh); } };
  if (mk === 'bars' && mc === 'fire') { const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, '#ff2a00'); g.addColorStop(1, '#ffe14a'); c.fillStyle = col || g; for (let i = 0; i < n; i++) { const bh = bandH(i, n, t) * h; c.fillRect(i / n * w + 1, h - bh, w / n - 2, bh); } return; }
  if (mk === 'bars') return bars(0, w, h, h, n);
  if (mk === 'led') { const bw = w / 22; for (let i = 0; i < 22; i++) { const bh = bandH(i, 22, t) * h, k = Math.max(5, h / 14); for (let y = h; y > h - bh; y -= k) { const p = 1 - y / h; c.fillStyle = col || `hsl(${120 - p * 130},95%,50%)`; c.fillRect(i * bw + 2, y - k + 2, bw - 4, k - 3); } } return; }
  if (mk === 'wings') { for (let i = 0; i < 30; i++) { const bh = bandH(i, 30, t) * h * 0.9, bw = w / 60; c.fillStyle = col; c.fillRect(w / 2 + i * bw + 1, h - bh, bw - 2, bh); c.fillRect(w / 2 - (i + 1) * bw + 1, h - bh, bw - 2, bh); } return; }
  if (mk === 'reflect') { const base = h * 0.64; c.fillStyle = col; for (let i = 0; i < 44; i++) { const bh = bandH(i, 44, t) * base, x = i / 44 * w + 1; c.fillRect(x, base - bh, w / 44 - 2, bh); c.globalAlpha = 0.28; c.fillRect(x, base, w / 44 - 2, bh * 0.55); c.globalAlpha = 1; } return; }
  if (mk === 'mountain') { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, col); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.strokeStyle = col; c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= 80; i++) c.lineTo(i / 80 * w, h - bandH(i, 80, t) * h * 0.95); c.lineTo(w, h); c.closePath(); c.fill(); c.stroke(); return; }
  if (mk === 'needles') { c.fillStyle = col; for (let i = 0; i < 110; i++) { const bh = bandH(i, 110, t) * h / 2, x = i / 110 * w; c.fillRect(x, h / 2 - bh, Math.max(1, w / 110 - 2), bh * 2); } return; }
  if (mk === 'wall') { c.fillStyle = col; for (let i = 0; i < n; i++) { const k = 1 - 0.3 * i / n, bh = bandH(i, n, t) * h * 0.8 * k, x = i / n * w; c.fillRect(x + 1, h * (0.9 - 0.15 * i / n) - bh, w / n - 2, bh); } return; }
  if (mk === 'wave' || mk === 'tri') {
    const cols = mc === 'tri' ? ['#ff3d9a', '#ffc83d', '#38e8ff'] : [col];
    cols.forEach((cc, k) => { c.strokeStyle = cc; c.shadowColor = cc; c.beginPath(); for (let x = 0; x <= w; x += 2) { const a = Math.sin(x * (0.03 + k * 0.03) + t * (3 + k)) * Math.sin(x * 0.01 + t) * h * (0.32 - k * 0.07); x ? c.lineTo(x, h / 2 + a) : c.moveTo(x, h / 2 + a); } c.stroke(); });
    return;
  }
  if (mk === 'scope') { c.fillStyle = col; for (let i = 0; i < 160; i++) { const a = i * 2.399 + t, r = (0.2 + 0.8 * ((i * 37) % 100) / 100) * Math.min(w, h) * 0.45 * (0.7 + 0.3 * Math.sin(t * 3 + i)); c.fillRect(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a * 1.3) * r, 2.5, 2.5); } return; }
  if (mk === 'tilt') { c.save(); c.translate(w / 2, h / 2); c.scale(1, 0.55); const r0 = Math.min(w, h) * 0.34; c.strokeStyle = col; for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, L = r0 * (0.1 + bandH(i % 36, 36, t) * 0.45); c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * (r0 + L), Math.sin(a) * (r0 + L)); c.stroke(); } c.restore(); return; }
  if (mk === 'ring' || mk === 'spectro') {
    const r0 = Math.min(w, h) * 0.3; c.translate(w / 2, h / 2);
    if (!col) { for (let k = 6; k > 0; k--) { c.strokeStyle = `hsl(${(k * 50 + t * 60) % 360},90%,55%)`; c.lineWidth = Math.max(3, r0 / 7); c.beginPath(); c.arc(0, 0, r0 * k / 6.2, 0, 7); c.stroke(); } return; }
    c.strokeStyle = col; c.fillStyle = col;
    const rings = d.id === 'double-ring' ? [1, 0.5] : [1];
    rings.forEach((m) => { c.beginPath(); for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, r = r0 * m * (1 + 0.25 * bandH(i % 40, 40, t) * (d.id === 'inner-ring' ? -1 : 1)); i ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.stroke(); });
    return;
  }
  bars(0, w, h, h, n);
}
/* preview 20 spectrum tren v1.15 (perkiraan visual; hasil asli dirender ffmpeg) */
function fxMockV15(c, w, h, l, t, d, col) {
  const mk = d.mk, glow = l.glow === false ? 0 : 8, k = kick(t), P = 0.25 + 0.75 * k, cx = w / 2, cy = h / 2, R = Math.min(w, h);
  const cc = col || (mk === 'sun' ? '#ffd23a' : mk === 'siri' ? '#ff3da8' : '#fff');
  c.lineWidth = Math.max(1.5, w / 160); c.shadowBlur = glow; c.shadowColor = cc; c.fillStyle = c.strokeStyle = cc;
  const poly = (pts, close) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (close) c.closePath(); };
  const bars = (n, fn) => { for (let i = 0; i < n; i++) fn(i, bandH(i, n, t), i / n * w, w / n); };
  switch (mk) {
    case 'crt': { c.strokeStyle = 'rgba(255,255,255,.12)'; c.shadowBlur = 0; c.lineWidth = 1; for (let i = 1; i < 10; i++) { c.beginPath(); c.moveTo(w * i / 10, 0); c.lineTo(w * i / 10, h); c.stroke(); } for (let j = 1; j < 8; j++) { c.beginPath(); c.moveTo(0, h * j / 8); c.lineTo(w, h * j / 8); c.stroke(); }
      c.strokeStyle = cc; c.lineWidth = Math.max(1.5, w / 200); c.shadowBlur = glow; const pts = []; for (let x = 0; x <= w; x += 3) pts.push([x, cy + Math.sin(x * 0.07 + t * 6) * Math.sin(x * 0.013 + t) * h * 0.38 * (0.4 + 0.6 * k)]); poly(pts); c.stroke(); return; }
    case 'chroma': { const draw = (dx, color) => { c.fillStyle = color; c.shadowBlur = 0; bars(56, (i, v, x, bw) => c.fillRect(x + dx, h - v * h, bw - 4, v * h)); }; c.globalCompositeOperation = 'lighter'; const s = Math.max(2, w / 110); draw(-s, '#f00'); draw(0, '#0f0'); draw(s, '#00f'); c.globalCompositeOperation = 'source-over'; return; }
    case 'sonar': { c.lineWidth = Math.max(2, R / 60); for (let i = 0; i < 5; i++) { const p = ((i / 5 + t * 0.14) % 1); c.globalAlpha = (1 - p) * (0.3 + 0.7 * k); c.beginPath(); c.arc(cx, cy, p * R * 0.46, 0, 7); c.stroke(); } c.globalAlpha = 1; return; }
    case 'heart': { const s = R * (0.2 + 0.12 * k) / 1.2; c.beginPath(); for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, x = 16 * Math.pow(Math.sin(a), 3), y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); i ? c.lineTo(cx + x * s / 14, cy - y * s / 14 + s * 0.2) : c.moveTo(cx + x * s / 14, cy - y * s / 14 + s * 0.2); } c.fill(); return; }
    case 'starburst': { const r0 = R * (0.1 + 0.28 * k), a0 = t * 0.6; c.beginPath(); for (let i = 0; i <= 160; i++) { const a = i / 160 * Math.PI * 2, r = r0 * (0.32 + 0.68 * Math.pow(Math.abs(Math.cos(4 * (a + a0))), 3)); i ? c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.fill(); return; }
    case 'halftone': { const n = 14, cs = R / n * 0.9; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = cx + (i - n / 2 + 0.5) * cs, y = cy + (j - n / 2 + 0.5) * cs, dd = Math.hypot(x - cx, y - cy) / R; if (dd > 0.47) continue; const rad = cs * 0.52 * Math.min(1, 0.1 + 0.9 * Math.pow(0.5 + 0.5 * Math.cos(dd * 11 - t * 2.6), 2) * (0.35 + 0.65 * k)); c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); } return; }
    case 'vinyl': { const r0 = R * 0.43; c.globalAlpha = 0.45; c.beginPath(); c.arc(cx, cy, r0, 0, 7); c.fill(); c.globalAlpha = 1; c.lineWidth = 1; for (let r = r0 * 0.4; r < r0; r += R / 40) { c.globalAlpha = 0.35; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke(); } c.globalAlpha = 0.9; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r0, t * 1.8, t * 1.8 + 0.5); c.closePath(); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(cx, cy, R * 0.14, 0, 7); c.fill(); c.fillStyle = '#10141c'; c.beginPath(); c.arc(cx, cy, R * 0.02, 0, 7); c.fill(); return; }
    case 'radar': { c.lineWidth = 1; c.shadowBlur = 0; [0.15, 0.3, 0.45].forEach(r => { c.globalAlpha = 0.4; c.beginPath(); c.arc(cx, cy, R * r, 0, 7); c.stroke(); }); c.beginPath(); c.moveTo(cx - R * 0.45, cy); c.lineTo(cx + R * 0.45, cy); c.moveTo(cx, cy - R * 0.45); c.lineTo(cx, cy + R * 0.45); c.stroke(); const a = t * 1.9; for (let i = 0; i < 24; i++) { c.globalAlpha = 0.5 * (1 - i / 24); c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R * 0.45, a - i * 0.04 - 0.04, a - i * 0.04); c.closePath(); c.fill(); } c.globalAlpha = 1; [[0.9, 0.31], [2.3, 0.2], [-1.2, 0.38], [-2.6, 0.12]].forEach(([an, r]) => { c.beginPath(); c.arc(cx + Math.cos(an) * R * r, cy + Math.sin(an) * R * r, R * 0.02 * (0.7 + 0.8 * k), 0, 7); c.fill(); }); return; }
    case 'hang': { bars(60, (i, v, x, bw) => { const g = c.createLinearGradient(0, 0, 0, v * h); g.addColorStop(0, cc); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(x + 1, 0, bw - 3, v * h * 0.9); }); return; }
    case 'ghost': { bars(40, (i, v, x, bw) => { c.globalAlpha = 0.28; c.fillRect(x + 2, h - Math.min(1, v * 1.25) * h, bw - 4, Math.min(1, v * 1.25) * h); c.globalAlpha = 1; c.fillRect(x + 2, h - v * h, bw - 4, v * h); }); return; }
    case 'ridges': { const N = 14; for (let j = 0; j < N; j++) { const y0 = (j + 1) / N * h, a = 0.4 + 0.6 * j / N; c.globalAlpha = a; const pts = []; for (let x = 0; x <= w; x += 3) pts.push([x, y0 - Math.abs(Math.sin(x * 0.04 + t * 3 - j * 0.35) * Math.sin(x * 0.011 + j)) * h / N * 1.6 * (0.4 + 0.6 * k)]); poly(pts); c.stroke(); } c.globalAlpha = 1; return; }
    case 'blob': { const r0 = R * (0.17 + 0.13 * k); c.beginPath(); for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, r = r0 * (1 + (0.06 + 0.1 * k) * Math.sin(3 * a + t * 2.3) + (0.05 + 0.07 * k) * Math.sin(5 * a - t * 1.7) + 0.04 * Math.sin(2 * a + t * 3.1)); i ? c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.fill(); return; }
    case 'mandala': { const sc = 0.8 + 0.2 * k; [[3, 0.46, 0.4], [2, 0.36, -0.5], [4, 0.26, 0.7]].forEach(([n, rr, sp]) => { c.beginPath(); for (let i = 0; i <= 200; i++) { const a = i / 200 * Math.PI * 2, r = R * sc * rr * (0.3 + 0.7 * Math.abs(Math.cos(n * a + t * sp))); i ? c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.stroke(); }); c.beginPath(); c.arc(cx, cy, R * 0.05 * (1 + k), 0, 7); c.stroke(); return; }
    case 'sun': { const r0 = R * (0.36 + 0.05 * k), g = c.createLinearGradient(0, cy - r0, 0, cy + r0); g.addColorStop(0.1, col || '#ffe83a'); g.addColorStop(0.9, col || '#ff2a9a'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r0, 0, 7); c.fill(); c.globalCompositeOperation = 'destination-out'; c.shadowBlur = 0; for (let i = 0; i < 7; i++) { const y = cy + r0 * 0.05 + (i + (t * 0.35) % 1) * r0 * 0.17, th = Math.min(r0 * 0.14, (y - cy) * 0.22); if (y < cy + r0) c.fillRect(cx - r0, y, r0 * 2, Math.max(1, th)); } c.globalCompositeOperation = 'source-over'; return; }
    case 'side': { const n = 26; for (let i = 0; i < n; i++) { const v = bandH(i, n, t), y = i / n * h; const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, col || '#38e8ff'); g.addColorStop(1, col || '#ff3d9a'); c.fillStyle = g; c.fillRect(0, y + 1, v * w, h / n - 3); } return; }
    case 'dna': { const A = h * 0.3 * (0.5 + 0.5 * k), ph = (x) => x / w * Math.PI * 2 * 2.4 + t * 2.6; for (let x = 0; x < w; x += w / 24) { c.globalAlpha = 0.4; c.beginPath(); c.moveTo(x, cy + A * Math.sin(ph(x))); c.lineTo(x, cy - A * Math.sin(ph(x))); c.stroke(); } c.globalAlpha = 1; for (const sg of [1, -1]) { c.lineWidth = Math.max(2, h / 30); const pts = []; for (let x = 0; x <= w; x += 3) pts.push([x, cy + sg * A * Math.sin(ph(x))]); poly(pts); c.stroke(); } return; }
    case 'globe': { const r0 = R * (0.33 + 0.04 * k); c.beginPath(); c.arc(cx, cy, r0, 0, 7); c.stroke(); c.save(); c.lineWidth = Math.max(1, w / 220); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6 + t * 0.7; c.beginPath(); c.ellipse(cx, cy, Math.abs(Math.cos(a)) * r0, r0, 0, 0, 7); c.stroke(); } for (let j = -2; j <= 2; j++) { const y = cy + j * r0 / 3, rx = Math.sqrt(Math.max(0, r0 * r0 - (j * r0 / 3) ** 2)); c.beginPath(); c.ellipse(cx, y, rx, rx * 0.12, 0, 0, 7); c.stroke(); } c.restore(); return; }
    case 'warp': { c.save(); c.translate(cx, cy); c.rotate(Math.sin(t * 0.4) * 0.25); const S = R * (0.45 + 0.02 * k); c.lineWidth = Math.max(1.5, R / 90); for (let i = 0; i < 7; i++) { const p = ((i / 7 + t * 0.13) % 1), s = Math.pow(p, 2.2) * S; c.globalAlpha = Math.min(1, p * 3) * (1 - p * 0.3) * (0.4 + 0.6 * k); c.strokeRect(-s, -s, s * 2, s * 2); } c.restore(); c.globalAlpha = 1; return; }
    case 'siri': { c.shadowBlur = glow; [['#ff3da8', 2.2, 2.6, 0], ['#38e8ff', 3, -2, 1.7], ['#9b6bff', 1.6, 3.3, 3.1]].forEach(([cl, f, sp, ph]) => { c.strokeStyle = col || cl; c.shadowColor = col || cl; c.lineWidth = Math.max(2, h / 40); const pts = []; for (let x = 0; x <= w; x += 3) pts.push([x, cy + h * 0.33 * (0.12 + 0.88 * k) * Math.exp(-Math.pow((x / w - 0.5) * 3.4, 2)) * Math.sin(x / w * 6.2832 * f + t * sp + ph)]); poly(pts); c.stroke(); }); return; }
    case 'dotgrid': { const nx = 24, ny = 16, cw = w / nx, ch = h / ny; for (let i = 0; i < nx; i++) { const v = Math.round(bandH(i, nx, t) * ny); for (let j = 0; j < v; j++) { const y = h - (j + 0.5) * ch, tt = y / h; c.fillStyle = col || `rgb(255,${60 + 160 * tt | 0},${160 + 95 * tt | 0})`; c.beginPath(); c.arc((i + 0.5) * cw, y, Math.min(cw, ch) * 0.44, 0, 7); c.fill(); } } return; }
    default: bars(40, (i, v, x, bw) => c.fillRect(x + 1, h - v * h, bw - 2, v * h));
  }
}
/* preview particles v1.15: bentuk (mengembalikan true bila bentuk ditangani) dan efek medan 3D/atmosfer */
function fxShape15(c, def, x, y, r, p, t, w) {
  const sh = def.shape; c.lineWidth = Math.max(1, r * 0.2);
  switch (sh) {
    case 'note': c.font = `${r * 3.2}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♪', x, y); return true;
    case 'confetti': c.save(); c.translate(x, y); c.rotate(t * 2.4 * (0.5 + p.s) + p.ph); c.fillRect(-r, -r * 0.4 * (0.25 + 0.75 * Math.abs(Math.cos(t * 5 + p.ph * 9))), r * 2, r * 0.8 * (0.25 + 0.75 * Math.abs(Math.cos(t * 5 + p.ph * 9)))); c.restore(); return true;
    case 'star5': c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5 + t * 0.7 * (0.5 + p.s), rr = i % 2 ? r * 0.45 : r * 1.4; i ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); return true;
    case 'flake': c.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + t * 0.4 + p.ph; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5); const bx = x + Math.cos(a) * r * 0.9, by = y + Math.sin(a) * r * 0.9; c.moveTo(bx, by); c.lineTo(bx + Math.cos(a + 0.8) * r * 0.5, by + Math.sin(a + 0.8) * r * 0.5); c.moveTo(bx, by); c.lineTo(bx + Math.cos(a - 0.8) * r * 0.5, by + Math.sin(a - 0.8) * r * 0.5); } c.stroke(); return true;
    case 'leaf': c.beginPath(); c.ellipse(x, y, r * 0.55, r * 1.5, Math.sin(t * 1.3 + p.ph * 9) * 1.1 + p.ph, 0, 7); c.fill(); return true;
    case 'crystal': { const wd = r * (0.35 + 0.8 * Math.abs(Math.cos(t * 0.9 + p.ph * 9))); c.beginPath(); c.moveTo(x, y - r * 1.5); c.lineTo(x + wd, y); c.lineTo(x, y + r * 1.5); c.lineTo(x - wd, y); c.closePath(); c.fill(); return true; }
    case 'lantern': { c.shadowBlur = 12; c.beginPath(); c.roundRect ? c.roundRect(x - r * 0.7, y - r, r * 1.4, r * 2, r * 0.4) : c.rect(x - r * 0.7, y - r, r * 1.4, r * 2); c.fill(); return true; }
    case 'poly': { const n = def.n || 3, rr = r * 1.4, a0 = t * 0.6 * (0.4 + p.s) + p.ph * 9; c.beginPath(); for (let i = 0; i < n; i++) { const a = a0 + i * Math.PI * 2 / n; i ? c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.stroke(); return true; }
    case 'crescent': { c.save(); c.beginPath(); c.arc(x, y, r * 1.4, 0, 7); c.clip(); c.beginPath(); c.rect(x - r * 2, y - r * 2, r * 4, r * 4); c.arc(x + r * 0.6, y - r * 0.1, r * 1.15, 0, 7, true); c.fill('evenodd'); c.restore(); return true; }
    case 'pixel': c.shadowBlur = 0; c.fillRect(Math.round(x), Math.round(y), r * 1.6, r * 1.6); return true;
    case 'butterfly': { const f = 0.35 + 0.65 * Math.abs(Math.sin(t * 6 + p.ph * 50)); c.beginPath(); c.ellipse(x - r * 0.8 * f, y - r * 0.3, r * 0.75 * f, r * 0.9, 0, 0, 7); c.ellipse(x + r * 0.8 * f, y - r * 0.3, r * 0.75 * f, r * 0.9, 0, 0, 7); c.ellipse(x - r * 0.55 * f, y + r * 0.6, r * 0.5 * f, r * 0.6, 0, 0, 7); c.ellipse(x + r * 0.55 * f, y + r * 0.6, r * 0.5 * f, r * 0.6, 0, 0, 7); c.fill(); c.fillRect(x - r * 0.07, y - r * 0.7, r * 0.14, r * 1.5); return true; }
    case 'balloon': c.beginPath(); c.ellipse(x, y - r * 0.4, r * 0.95, r * 1.25, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - r * 0.2, y + r * 0.8); c.lineTo(x + r * 0.2, y + r * 0.8); c.lineTo(x, y + r * 0.6); c.fill(); c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + r * 0.8); c.quadraticCurveTo(x + r * 0.5 * Math.sin(t * 3), y + r * 1.6, x, y + r * 2.2); c.stroke(); return true;
    case 'burst': { const ph = (t * 0.45 + p.ph * 9) % 1, R = r * 3; c.lineWidth = Math.max(1.5, r * 0.18); for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2, d1 = R * ph * 0.95, d0 = R * ph * 0.7, dy = 0.28 * ph * ph * R; c.globalAlpha = Math.max(0, 1 - ph); c.beginPath(); c.moveTo(x + Math.cos(a) * d0, y + Math.sin(a) * d0 + dy); c.lineTo(x + Math.cos(a) * d1, y + Math.sin(a) * d1 + dy); c.stroke(); } return true; }
  }
  return false;
}
function fxMockField(c, w, h, l, t, def) {
  const col = fxColor(l, t) || '#fff', k = def.kind; c.shadowBlur = 0; c.fillStyle = c.strokeStyle = col;
  const h32 = (i, s) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };
  if (k === 'warp') { c.save(); c.translate(w / 2, h / 2); const Rm = Math.hypot(w, h) / 2; c.lineWidth = Math.max(1, w / 400); for (let i = 0; i < 130; i++) { const a = h32(i, 1) * 6.2832, dp = (t * (0.35 + 0.5 * h32(i, 2)) + h32(i, 3)) % 1, rs = dp * dp * Rm, tail = rs * (0.1 + 0.3 * dp); c.globalAlpha = Math.min(1, dp * 3); c.beginPath(); c.moveTo(Math.cos(a) * (rs - tail), Math.sin(a) * (rs - tail)); c.lineTo(Math.cos(a) * rs, Math.sin(a) * rs); c.stroke(); } c.restore(); }
  else if (k === 'grid') { const hy = h * 0.38; c.lineWidth = Math.max(1, w / 300); c.globalAlpha = 0.9; for (let i = 0; i < 14; i++) { const dpt = 1 + i + ((t * 1.3) % 1) - 1, y = hy + (h - hy) * (1 / dpt) * 1.0; if (y > hy && y < h) { c.globalAlpha = Math.min(1, (y - hy) / (h * 0.15)); c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } } c.globalAlpha = 0.9; for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(w / 2 + i * w * 0.02, hy); c.lineTo(w / 2 + i * w * 0.14, h); c.stroke(); } c.globalAlpha = 0.5; c.fillRect(0, hy - 1, w, 2); }
  else if (k === 'lava') { for (let i = 0; i < 5; i++) { const x = w * (0.5 + [0.22, 0.31, 0.17, 0.27, 0.35][i] * Math.sin(t * 0.3 + i * 1.7)), y = h * (0.5 + 0.42 * Math.sin(t * (0.3 + i * 0.03) + i * 2.1)), r0 = h * (0.1 + 0.03 * i % 0.1); const g = c.createRadialGradient(x, y, 0, x, y, r0 * 1.6); g.addColorStop(0, col); g.addColorStop(0.65, col); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r0 * 1.6, 0, 7); c.fill(); } }
  else if (k === 'rays') { c.save(); c.translate(w * 0.15, -h * 0.25); for (let i = 0; i < 9; i++) { const a = 0.15 + i * 0.17 + Math.sin(t * 0.3 + i) * 0.04, g = c.createLinearGradient(0, 0, Math.cos(a) * w * 1.3, Math.sin(a) * w * 1.3); g.addColorStop(0, col); g.addColorStop(1, 'transparent'); c.globalAlpha = 0.18 + 0.2 * (0.5 + 0.5 * Math.sin(t * 0.5 + i * 2)); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a - 0.04) * w * 1.4, Math.sin(a - 0.04) * w * 1.4); c.lineTo(Math.cos(a + 0.04) * w * 1.4, Math.sin(a + 0.04) * w * 1.4); c.closePath(); c.fill(); } c.restore(); }
  else if (k === 'galaxy') { c.save(); c.translate(w / 2, h / 2); c.scale(1, 0.6); for (let i = 0; i < 420; i++) { const rr = Math.pow(h32(i, 1), 0.7) * w * 0.42, a = Math.log(rr + 10) * 3 / 2 * 2 + (i % 2) * Math.PI + t * 0.3 + (h32(i, 2) - 0.5) * 0.5; c.globalAlpha = 0.25 + 0.6 * h32(i, 3); c.fillRect(Math.cos(a) * rr, Math.sin(a) * rr, 1.6, 1.6); } const g = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.1); g.addColorStop(0, col); g.addColorStop(1, 'transparent'); c.globalAlpha = 0.9; c.fillStyle = g; c.beginPath(); c.arc(0, 0, w * 0.1, 0, 7); c.fill(); c.restore(); }
  else if (k === 'laser') { c.lineWidth = Math.max(1.5, w / 300); c.shadowBlur = 6; c.shadowColor = col; for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + Math.sin(t * (0.5 + 0.17 * i) + i * 1.9); c.globalAlpha = 0.65 + 0.35 * Math.sin(t * 8 + i * 2); c.beginPath(); c.moveTo(w / 2, h * 1.05); c.lineTo(w / 2 + Math.cos(a) * w * 1.5, h * 1.05 + Math.sin(a) * w * 1.5); c.stroke(); } }
  c.globalAlpha = 1;
}
function fxMockParticles(c, w, h, l, t, dt) {
  if (window.PonoRender) { try { window.PonoRender.drawPreview(c, w, h, l, t); return; } catch (e) { console.warn('preview', e); } }
  const def = fxDef(l);
  if (def.kind && !['aurora', 'fog'].includes(def.kind)) return fxMockField(c, w, h, l, t, def);
  if (def.kind) {   // aurora / kabut
    const col = fxColor(l, t) || '#fff'; c.shadowBlur = 0;
    for (let i = 0; i < 4; i++) {
      const x = w * (0.2 + 0.2 * i + 0.1 * Math.sin(t * 0.4 + i)), y = h * (def.kind === 'aurora' ? 0.35 + 0.08 * Math.sin(t * 0.6 + i) : 0.3 + 0.4 * ((i * 0.37 + t * 0.03) % 1));
      const g = c.createRadialGradient(x, y, 0, x, y, w * (def.kind === 'aurora' ? 0.3 : 0.25)); g.addColorStop(0, col); g.addColorStop(1, 'transparent');
      c.globalAlpha = def.kind === 'aurora' ? 0.55 : 0.28; c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    c.globalAlpha = 1; return;
  }
  let st = fxMock.get(l.id);
  // jumlah partikel = jumlah sel (ukuran sel S dalam frame 480x270) x kepadatan, sama dengan filtergraph render
  const stW = fxStageEl().clientWidth || w;
  const cells = (l.w * 480 / def.S) * (l.w * 270 / def.S);
  const N = Math.round(Math.min(400, Math.max(1, cells * Math.min(0.9, def.d * (l.den || 1)))));
  if (!st || st.n !== N) st = { n: N, p: Array.from({ length: N }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.8, ph: Math.random() * 7 })) }, fxMock.set(l.id, st);
  const col = fxColor(l, t) || '#fff', R = Math.max(1.2, def.r * stW / 480), spd = (def.v / 480) * (l.spd ?? 1) * dt * (def.dir >= 0 ? 1 : -1) * 0.9;
  c.fillStyle = c.strokeStyle = col; c.shadowColor = col; c.shadowBlur = 5;
  st.p.forEach((p) => {
    p.y += spd * p.s * (w / h); p.x += Math.sin(t * 1.3 + p.ph) * def.sw / 480 * dt * 0.8 + (def.dx || 0) / 480 * (l.spd ?? 1) * dt;
    if (p.y > 1.05) p.y = -0.05; if (p.y < -0.05) p.y = 1.05; if (p.x > 1.05) p.x = -0.05;
    const x = p.x * w, y = p.y * h, r = R * p.s, a = 1 - def.tw + def.tw * (0.5 + 0.5 * Math.sin(t * (def.tws || 3) + p.ph * 9));
    c.globalAlpha = Math.max(0.15, a);
    if (fxShape15(c, def, x, y, r, p, t, w)) { c.globalAlpha = 1; return; }
    if (def.shape === 'streak') { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + r * (def.ext || 3.4) * 1.2); c.stroke(); }
    else if (def.shape === 'meteor') { c.beginPath(); c.moveTo(x, y); c.lineTo(x - r * 4, y - r * 6); c.stroke(); }
    else if (def.shape === 'ring') { c.beginPath(); c.arc(x, y, r * 1.6, 0, 7); c.stroke(); }
    else if (def.shape === 'spark') { c.fillRect(x - r, y - 0.5, r * 2, 1.2); c.fillRect(x - 0.5, y - r, 1.2, r * 2); }
    else if (def.shape === 'heart') { c.font = `${r * 2.6}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('♥', x, y); }
    else if (def.shape === 'petal') { c.beginPath(); c.ellipse(x, y, r * 0.7, r * 1.5, p.ph, 0, 7); c.fill(); }
    else { c.beginPath(); c.arc(x, y, def.shape === 'bokeh' ? r * 1.8 : r, 0, 7); c.globalAlpha *= def.shape === 'bokeh' ? 0.5 : 1; c.fill(); }
  });
  c.globalAlpha = 1;
}
/* preview Crawling Text: rumus sama dengan render (geser = t * speed mod (lebar teks + jarak), skala = lebar stage / 1920) */
function fxCrawlTick(t) {
  const stage = fxStageEl(), W = stage.clientWidth; if (!W) return;
  const sc = W / 1920;
  $('fxLayers').querySelectorAll('.t-crawl').forEach((el) => {
    const l = fxLayer(el.dataset.id); if (!l) return;
    const tr = el.firstElementChild, first = tr.firstElementChild; if (!first) return;
    const gap = (l.crawlSpacing ?? 120) * sc, unit = first.offsetWidth + gap; if (unit < 4) return;
    const need = Math.ceil(W / unit) + 2;
    while (tr.children.length < need) tr.appendChild(first.cloneNode(true));
    while (tr.children.length > need) tr.lastElementChild.remove();
    for (const c of tr.children) c.style.marginRight = gap + 'px';
    tr.style.transform = `translateX(${-((t * (l.crawlSpeed ?? 160) * sc) % unit)}px)`;
  });
}
let fxLast = 0;
function fxTick(ms) {
  requestAnimationFrame(fxTick);
  if (view !== 'video' || document.hidden) return;
  const t = ms / 1000, dt = Math.min(0.1, t - fxLast); fxLast = t;
  fxCrawlTick(t);
  $('fxLayers').querySelectorAll('.fx-l canvas').forEach((cv) => {
    const l = fxLayer(cv.parentElement.dataset.id); if (!l || l.on === false) return;
    const w = Math.max(16, Math.round(cv.parentElement.clientWidth)), h = Math.max(16, Math.round(cv.parentElement.clientHeight));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    c.save(); if (l.type === 'spectrum') fxMockSpectrum(c, w, h, l, t); else fxMockParticles(c, w, h, l, t, dt); c.restore();
  });
}
requestAnimationFrame(fxTick);
// segarkan stage saat mode / video / sel berubah
const _rvv = renderVideoView;
renderVideoView = function () { _rvv(); renderBd(); fxAll(); };
const fxRefresh = () => { if (view === 'video') { fxRenderTabs(); fxRenderBg(); fxRenderGrid(); fxRenderLayers(); fxRenderChips(); fxRenderInsp(); } };
{ const o = renderVSplit; renderVSplit = function () { o(); fxRefresh(); }; }
{ const o = renderVPreview; renderVPreview = function () { o(); fxRefresh(); }; }
{ const o = renderVMode; renderVMode = function () { o(); fxRefresh(); }; }

(async () => {
  await refreshKeys(true);            // sinkron saldo online saat aplikasi dibuka
  resumePending();
  setInterval(() => { if (!document.hidden) autoSync(); }, 30000);   // semua key, tiap 30 detik
  window.addEventListener('focus', () => { autoSync(5000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) autoSync(5000); });
  setInterval(renderLibrary, 60000);  // perbarui "x mnt lalu"
})();
