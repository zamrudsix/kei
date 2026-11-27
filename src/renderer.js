const $ = (id) => document.getElementById(id);
let type = 'vocal';
let gender = 'm';
let results = [];
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function setApiStatus(ok) {
  $('apiStatus').classList.toggle('ok', !!ok);
  $('apiStatus').innerHTML = ok ? '<i></i> API tersimpan' : '<i></i> API belum diatur';
}
async function refreshKeyStatus() { try { setApiStatus(await window.composer.keyStatus()); } catch { setApiStatus(false); } }
function showSettings() { $('settingsModal').classList.remove('hidden'); $('settingsMessage').textContent = ''; $('apiKey').value = ''; $('apiKey').focus(); }
function hideSettings() { $('settingsModal').classList.add('hidden'); }

$('settingsBtn').onclick = showSettings;
$('topSettings').onclick = showSettings;
$('closeSettings').onclick = hideSettings;
$('settingsModal').addEventListener('click', e => { if (e.target === $('settingsModal')) hideSettings(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideSettings(); });
$('saveKey').onclick = async () => {
  const key = $('apiKey').value.trim();
  if (!key) { $('settingsMessage').textContent = 'Masukkan API key terlebih dahulu.'; return; }
  try { await window.composer.saveKey(key); $('settingsMessage').textContent = 'API key tersimpan secara terenkripsi.'; $('apiKey').value = ''; await refreshKeyStatus(); await refreshCredits(); }
  catch (e) { $('settingsMessage').textContent = e.message; }
};
$('clearKey').onclick = async () => { await window.composer.clearKey(); $('settingsMessage').textContent = 'API key dihapus dari komputer ini.'; await refreshKeyStatus(); await refreshCredits(); };

$('typeSwitch').querySelectorAll('button').forEach(btn => btn.onclick = () => {
  type = btn.dataset.type;
  $('typeSwitch').querySelectorAll('button').forEach(b => b.classList.toggle('selected', b === btn));
  $('vocalOptions').classList.toggle('hidden', type === 'instrumental');
  $('lyrics1').disabled = type === 'instrumental'; $('lyrics2').disabled = type === 'instrumental';
  $('lyrics1').placeholder = type === 'instrumental' ? 'Mode instrumental tidak menggunakan lirik.' : '[Verse 1]';
});
$('genderSwitch').querySelectorAll('button').forEach(btn => btn.onclick = () => { gender = btn.dataset.gender; $('genderSwitch').querySelectorAll('button').forEach(b => b.classList.toggle('selected', b === btn)); });
$('twoSongs').onchange = () => { $('secondLyricsBlock').classList.toggle('hidden', !$('twoSongs').checked); $('generateCount').textContent = $('twoSongs').checked ? '2 LAGU' : '1 LAGU'; };
$('variety').oninput = () => { const labels = ['0 · Minimal','1 · Normal','2 · Tinggi','3 · Ekstra','4 · Maksimal']; $('varietyValue').textContent = labels[Number($('variety').value)]; };
[['lyrics1','count1'],['lyrics2','count2'],['style','styleCount']].forEach(([a,b]) => $(a).oninput = () => $(b).textContent = $(a).value.length);
$('clearLyrics1').onclick = () => { $('lyrics1').value = ''; $('count1').textContent = '0'; };
$('clearLyrics2').onclick = () => { $('lyrics2').value = ''; $('count2').textContent = '0'; };
document.querySelectorAll('[data-copy]').forEach(btn => btn.onclick = async () => { const text = $(btn.dataset.copy).value; if (text) { await navigator.clipboard.writeText(text); btn.textContent = 'Tersalin'; setTimeout(() => btn.textContent = 'Salin', 1200); } });
$('resetBtn').onclick = () => { ['title','lyrics1','lyrics2','style','negative'].forEach(id => $(id).value = ''); ['count1','count2','styleCount'].forEach(id => $(id).textContent = '0'); $('errorBox').classList.add('hidden'); };

function parseTracks(record) {
  let parsed = record?.data?.response?.data || record?.data?.data || record?.response?.data || [];
  if (typeof record?.data?.resultJson === 'string') { try { const j = JSON.parse(record.data.resultJson); parsed = j?.data?.response?.data || j?.data || j?.resultUrls || parsed; } catch {} }
  if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch { parsed = []; } }
  if (!Array.isArray(parsed) && parsed && typeof parsed === 'object') parsed = parsed.data || parsed.resultUrls || [];
  if (Array.isArray(parsed) && parsed.length && typeof parsed[0] === 'string') parsed = parsed.map((url, i) => ({ audio_url: url, title: `Track ${i+1}` }));
  return Array.isArray(parsed) ? parsed.filter(x => x && (x.audio_url || x.stream_audio_url)) : [];
}
async function createTask(songTitle, lyrics, instrumental) {
  const input = { custom_mode: true, instrumental, model: $('model').value, title: songTitle.slice(0,80), style: $('style').value.trim(), variety: Number($('variety').value) };
  if (!instrumental) { input.lyrics = lyrics.trim(); input.vocal_gender = gender; }
  if ($('negative').value.trim()) input.negative_tags = $('negative').value.trim();
  const created = await window.composer.kieRequest({ endpoint: '/api/v1/jobs/createTask', method: 'POST', body: { model: 'ai-music-api/generate', input } });
  const taskId = created?.data?.taskId;
  if (!taskId) throw new Error(created.msg || 'Kie.ai tidak mengembalikan Task ID.');
  return taskId;
}
async function pollTask(taskId, label) {
  const start = Date.now();
  while (Date.now() - start < 12 * 60 * 1000) {
    await sleep(4000);
    const info = await window.composer.kieRequest({ endpoint: `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}` });
    const state = info?.data?.state;
    $('progressText').textContent = `${label}: ${state || 'memproses'}…`;
    if (state === 'success') {
      const tracks = parseTracks(info);
      if (tracks.length) return tracks;
      throw new Error(`${label} selesai, tetapi URL audio tidak ditemukan di respons API.`);
    }
    if (state === 'fail') throw new Error(info.data.failMsg || `${label} gagal diproses.`);
  }
  throw new Error(`${label} belum selesai setelah 12 menit. Coba cek task di dashboard Kie.ai.`);
}
function addTrack(track, label, songTitle) {
  const url = track.audio_url || track.stream_audio_url;
  const card = document.createElement('article'); card.className = 'track-card';
  const top = document.createElement('div'); top.className = 'track-top';
  const title = document.createElement('div'); title.className = 'track-title'; title.textContent = track.title || songTitle || label;
  const badge = document.createElement('span'); badge.className = 'track-status'; badge.textContent = label;
  top.append(title,badge);
  const audio = document.createElement('audio'); audio.controls = true; audio.preload = 'none'; audio.src = url;
  const meta = document.createElement('div'); meta.className = 'track-meta'; meta.textContent = `Durasi: ${track.duration ? `${Math.round(track.duration)} detik` : '—'} · Model: ${track.model_name || $('model').value}`;
  const actions = document.createElement('div'); actions.className = 'track-actions';
  const download = document.createElement('button'); download.textContent = '↓ Download MP3'; download.onclick = async () => { try { await window.composer.download(url, `${(songTitle || label).replace(/[^a-z0-9-_ ]/gi,'').trim() || 'music'}.mp3`); } catch(e) { showError(e.message); } };
  const open = document.createElement('button'); open.textContent = 'Buka URL Audio'; open.onclick = () => window.composer.openExternal(url);
  actions.append(download,open); card.append(top,audio,meta,actions); $('results').append(card);
  results.push({ title: songTitle, url });
}
function showError(message) { $('errorBox').textContent = message; $('errorBox').classList.remove('hidden'); }

$('generateBtn').onclick = async () => {
  $('errorBox').classList.add('hidden');
  const two = $('twoSongs').checked;
  const title = $('title').value.trim();
  const style = $('style').value.trim();
  const instrumental = type === 'instrumental';
  const lyrics1 = $('lyrics1').value.trim(), lyrics2 = $('lyrics2').value.trim();
  if (!title) return showError('Masukkan judul lagu terlebih dahulu.');
  if (!style) return showError('Style utama wajib diisi.');
  if (!instrumental && !lyrics1) return showError('Lirik Lagu 1 wajib diisi.');
  if (two && !instrumental && !lyrics2) return showError('Isi Lirik Lagu 2. Untuk menghasilkan dua lagu dengan lirik berbeda, kedua kolom harus berisi lirik masing-masing.');
  if (two && !instrumental && lyrics1.toLowerCase() === lyrics2.toLowerCase()) return showError('Lirik Lagu 1 dan Lagu 2 sama. Masukkan lirik yang berbeda.');
  $('generateBtn').disabled = true; $('progress').classList.remove('hidden'); $('taskLabel').textContent = 'GENERASI BERJALAN'; $('taskSub').textContent = 'Jangan tutup aplikasi sampai proses selesai.'; $('results').innerHTML = ''; results = [];
  const count = two ? 2 : 1; $('progressText').textContent = 'Mengirim request ke Kie.ai...';
  try {
    const jobs = [];
    for (let i=0; i<count; i++) {
      $('progressText').textContent = `Mengirim request Lagu ${i+1} dari ${count}...`;
      const songLyrics = i === 0 ? lyrics1 : lyrics2;
      const songTitle = count === 1 ? title : `${title} - Lagu ${i+1}`;
      jobs.push({ id: await createTask(songTitle, songLyrics, instrumental), songTitle, label: `LAGU ${i+1}` });
    }
    for (const job of jobs) {
      const tracks = await pollTask(job.id, job.label);
      addTrack(tracks[0], job.label, job.songTitle);
    }
    $('resultCount').textContent = `${results.length} hasil audio`; $('taskLabel').textContent = 'SELESAI'; $('taskSub').textContent = 'Audio siap diputar atau diunduh.';
    if (!results.length) showError('Task selesai tetapi tidak ada audio yang dapat ditampilkan. Periksa Logs Kie.ai.');
  } catch (e) { showError(e.message || 'Terjadi kesalahan saat generate.'); $('taskLabel').textContent = 'ADA KENDALA'; $('taskSub').textContent = 'Periksa pesan error di bawah.'; }
  finally { $('generateBtn').disabled = false; $('progress').classList.add('hidden'); await refreshCredits(); }
};

$('backComposer').onclick = () => { $('historyView').classList.add('hidden'); $('composerView').classList.remove('hidden'); };
document.querySelectorAll('.nav[data-view]').forEach(btn => btn.onclick = () => { const history = btn.dataset.view === 'history'; $('historyView').classList.toggle('hidden', !history); $('composerView').classList.toggle('hidden', history); document.querySelectorAll('.nav[data-view]').forEach(b => b.classList.toggle('active', b === btn)); });
refreshKeyStatus();

async function refreshCredits() {
  const badge = $('creditBadge');
  if (!await window.composer.keyStatus()) { badge.style.display = 'none'; return; }
  try {
    const res = await window.composer.kieRequest({ endpoint: '/api/v1/chat/credit', method: 'GET' });
    const credits = res?.data?.credits ?? res?.credits ?? res?.data?.balance ?? res?.data?.remaining ?? null;
    badge.style.display = 'inline-flex';
    $('creditValue').textContent = credits === null ? 'Tidak tersedia' : (Number.isFinite(Number(credits)) ? Number(credits).toLocaleString('id-ID') : String(credits));
    badge.title = credits === null ? 'Respons API tidak menyertakan saldo kredit' : 'Saldo kredit Kie.ai. Klik untuk memperbarui.';
  } catch (e) {
    badge.style.display = 'inline-flex'; $('creditValue').textContent = 'Gagal cek'; badge.title = e.message || 'Saldo kredit tidak dapat diperiksa';
  }
}
$('creditBadge').onclick = refreshCredits;
setTimeout(refreshCredits, 700);
setInterval(refreshCredits, 60000);
