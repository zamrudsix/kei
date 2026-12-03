import { projectStore } from '../../lib/stores/project.svelte';
import { audioEngine } from '../../lib/audio/player';
import { isDesktop } from '../../lib/utils/platform';
import {
  KieError,
  TASK_COST,
  VERSION_LETTERS,
  createTask,
  fetchCredit,
  pollTask,
  uploadAudio,
  sanitizeFileName,
  friendlyFail,
  type KieApiTrack,
  type KieCreateInput,
  type LabKey,
  type LabValues,
} from './kieApi';
import { CoverSource, type CoverLang } from './coverSource.svelte';
import { extOf } from './coverAudio';

/* ───────────────────────── tipe ───────────────────────── */

export interface KieKeyEntry {
  id: string;
  key: string;
}

export interface CreditState {
  value: number | null;
  loading: boolean;
  error: string;
}

export interface KieTrack {
  id: string;
  /** judul dasar (tanpa penanda versi) */
  base: string;
  title: string;
  apiTitle: string;
  style: string;
  negative: string;
  variety: number;
  model: string;
  instrumental: boolean;
  gender: 'm' | 'f' | '';
  lab: LabValues;
  persona: string;
  personaModel: string;
  lyrics: string;
  /** 'cover' = hasil Unggah Cover (audio sumber diubah gayanya) */
  kind?: 'new' | 'cover';
  /** nama file audio sumber (hanya untuk kind = cover) */
  source?: string;
  status: 'pending' | 'success' | 'fail';
  error: string;
  stateText: string;
  createdAt: number;
  liked: boolean;
  keyId: string;
  keyNo: number;
  taskId: string;
  ver: string;
  url: string;
  image: string;
  duration: number;
  trackId: string;
  spent: number | null;
}

export interface KieForm {
  /** 'new' = Buat Baru, 'cover' = Unggah Cover */
  mode: 'new' | 'cover';
  type: 'vocal' | 'instrumental';
  /** '' = Gunakan default API */
  gender: 'm' | 'f' | '';
  /** bahasa untuk Auto Lyric (mode cover) */
  lang: CoverLang;
  model: string;
  title: string;
  lyrics: string;
  style: string;
  negative: string;
  variety: number;
  lab: LabValues;
  persona: string;
  personaModel: string;
}

export interface RunningTask {
  id: string;
  label: string;
  taskId: string;
  state: string;
}

export const emptyLab = (): LabValues => ({ style_weight: null, weirdness_constraint: null, duration: null, audio_weight: null });

export const defaultForm = (): KieForm => ({
  mode: 'new',
  type: 'vocal',
  gender: 'm',
  lang: 'id',
  model: 'V6',
  title: '',
  lyrics: '',
  style: '',
  negative: '',
  variety: 2,
  lab: emptyLab(),
  persona: '',
  personaModel: 'style_persona',
});

/* ───────────────────────── util ───────────────────────── */

const LS_KEYS = 'kiestudio_keys_v1';
const LS_LIB = 'kiestudio_library_v1';
const LS_DRAFT = 'kiestudio_draft_v1';
const LS_MIGRATED = 'kiestudio_migrated_v1';
const MAX_TRACKS = 400;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('[KieStudio] gagal menyimpan', key, e);
  }
}

export function keyHint(key: string): string {
  const k = key.trim();
  return k.length <= 10 ? '••••' : `${k.slice(0, 4)}••••••${k.slice(-4)}`;
}

export async function openExternal(url: string): Promise<void> {
  if (isDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_external_url', { url });
      return;
    } catch {
      try {
        const { openUrl } = await import('@tauri-apps/plugin-opener');
        await openUrl(url);
        return;
      } catch {
        /* lanjut ke window.open */
      }
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

async function fetchAudioBlob(url: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new KieError('network', 'Gagal mengunduh audio dari Kie (koneksi atau CORS).');
  }
  if (!res.ok) {
    throw new KieError(
      'server',
      res.status === 404 || res.status === 403
        ? 'File audio sudah kedaluwarsa di Kie (disimpan hanya 14 hari).'
        : `Unduhan audio gagal (HTTP ${res.status}).`,
      res.status
    );
  }
  const blob = await res.blob();
  if (blob.size < 10_000) throw new KieError('server', 'File audio dari Kie kosong atau rusak.');
  return blob;
}

const mkTitle = (base: string, ver: string, multi: boolean) => `${base}${multi && ver ? ` (${ver})` : ''}`;

/* ───────────────────────── store ───────────────────────── */

class KieStudio {
  /* API key & kredit */
  keys = $state<KieKeyEntry[]>([]);
  activeKeyId = $state('');
  credits = $state<Record<string, CreditState>>({});
  lastSync = $state(0);
  keysOpen = $state(false);

  /* form komposer */
  form = $state<KieForm>(defaultForm());
  errors = $state<string[]>([]);
  /** audio sumber untuk mode Unggah Cover (tidak ikut draft) */
  cover = new CoverSource();

  /* library */
  library = $state<KieTrack[]>([]);
  filter = $state<'all' | 'liked'>('all');
  query = $state('');
  selectedId = $state<string | null>(null);
  detailOpen = $state(false);
  tasks = $state<RunningTask[]>([]);
  busyIds = $state<string[]>([]);
  checked = $state<string[]>([]);

  /* player */
  playingId = $state<string | null>(null);
  isPlaying = $state(false);
  curTime = $state(0);
  durTime = $state(0);
  volume = $state(0.8);

  /* toast */
  toastMsg = $state('');

  private audio: HTMLAudioElement | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private reserved: Record<string, number> = {};
  /** audio sumber yang menunggu diunggah, per id task */
  private coverBlobs = new Map<string, { blob: Blob; name: string }>();
  private lastGen = 0;
  private started = false;

  /** Dipanggil sekali saat halaman Kie Studio pertama dibuka. */
  start() {
    if (this.started) return;
    this.started = true;
    this.loadKeys();
    this.migrateLegacy();
    this.library = readJson<KieTrack[]>(LS_LIB, []).filter((t) => t && typeof t.id === 'string');
    const draft = readJson<Partial<KieForm> | null>(LS_DRAFT, null);
    if (draft) this.form = { ...defaultForm(), ...draft, lab: { ...emptyLab(), ...(draft.lab || {}) } };
    void this.refreshCredits();
    this.resumePending();
  }

  /* ───────── API key & kredit ───────── */

  private loadKeys() {
    const saved = readJson<{ keys: KieKeyEntry[]; active: string } | null>(LS_KEYS, null);
    this.keys = Array.isArray(saved?.keys) ? saved!.keys.filter((k) => k && k.key) : [];
    this.activeKeyId = saved?.active ?? '';
    if (this.keys.length === 0) {
      // bawa API key dari versi lama (tombol "Buat Lagu (Kie)" di Playlist)
      const legacy = (localStorage.getItem('kie_api_key') || '').trim();
      if (legacy) this.keys = [{ id: uid(), key: legacy }];
    }
    if (!this.keys.some((k) => k.id === this.activeKeyId)) this.activeKeyId = this.keys[0]?.id ?? '';
    this.saveKeys();
  }

  private saveKeys() {
    writeJson(LS_KEYS, { keys: this.keys, active: this.activeKeyId });
  }

  keyNo(id: string): number {
    return this.keys.findIndex((k) => k.id === id) + 1;
  }

  creditOf(id: string): number | null {
    const v = this.credits[id]?.value;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  get totalCredits(): number {
    return this.keys.reduce((s, k) => s + (this.creditOf(k.id) ?? 0), 0);
  }

  get anyCreditKnown(): boolean {
    return this.keys.some((k) => this.creditOf(k.id) !== null);
  }

  get allCreditsFailed(): boolean {
    return this.keys.length > 0 && this.keys.every((k) => !!this.credits[k.id]?.error);
  }

  get anyCreditLoading(): boolean {
    return this.keys.some((k) => this.credits[k.id]?.loading);
  }

  /** Kunci yang akan dipakai untuk generate berikutnya (utama dulu), atau null bila saldo tidak cukup. */
  nextKey(): KieKeyEntry | null {
    const pref = this.keys.find((k) => k.id === this.activeKeyId);
    const order = [pref, ...this.keys.filter((k) => k !== pref)].filter(Boolean) as KieKeyEntry[];
    for (const k of order) {
      const bal = this.creditOf(k.id);
      // saldo belum diketahui → biar server yang menilai
      if (bal === null || bal - (this.reserved[k.id] || 0) >= TASK_COST) return k;
    }
    return null;
  }

  async addKey(raw: string): Promise<string> {
    const key = raw.trim();
    if (!key) throw new Error('Masukkan API key terlebih dahulu.');
    if (this.keys.some((k) => k.key === key)) throw new Error('API key itu sudah ada.');
    const before = this.totalCredits;
    const entry: KieKeyEntry = { id: uid(), key };
    this.keys.push(entry);
    if (!this.activeKeyId) this.activeKeyId = entry.id;
    this.saveKeys();
    await this.fetchCreditFor(entry.id);
    const c = this.credits[entry.id];
    if (c?.error) return `Key tersimpan, tapi saldo belum terbaca: ${c.error}`;
    return `Tersimpan. Saldo +${Math.max(0, this.totalCredits - before).toLocaleString('id-ID')} → total ${this.totalCredits.toLocaleString('id-ID')} kredit.`;
  }

  removeKey(id: string) {
    this.keys = this.keys.filter((k) => k.id !== id);
    delete this.credits[id];
    if (this.activeKeyId === id) this.activeKeyId = this.keys[0]?.id ?? '';
    this.saveKeys();
  }

  activateKey(id: string) {
    this.activeKeyId = id;
    this.saveKeys();
    this.toast(`API #${this.keyNo(id)} dijadikan utama`);
  }

  async fetchCreditFor(id: string) {
    const entry = this.keys.find((k) => k.id === id);
    if (!entry) return;
    this.credits[id] = { value: this.credits[id]?.value ?? null, loading: true, error: '' };
    try {
      const v = await fetchCredit(entry.key);
      this.credits[id] = { value: v, loading: false, error: '' };
    } catch (e: any) {
      this.credits[id] = { value: this.credits[id]?.value ?? null, loading: false, error: e?.message || 'Gagal' };
    }
  }

  async refreshCredits() {
    await Promise.all(this.keys.map((k) => this.fetchCreditFor(k.id)));
    this.lastSync = Date.now();
  }

  private async autoSync(minGapMs: number) {
    if (Date.now() - this.lastSync < minGapMs) return;
    await this.refreshCredits();
  }

  private bumpCredit(id: string, delta: number) {
    const c = this.credits[id];
    if (c && typeof c.value === 'number') c.value = Math.max(0, c.value + delta);
  }

  /* ───────── form ───────── */

  resetForm() {
    const keep = { mode: this.form.mode, type: this.form.type, gender: this.form.gender, model: this.form.model, lang: this.form.lang };
    this.form = { ...defaultForm(), ...keep };
    this.cover.clear();
    this.errors = [];
  }

  saveDraft() {
    writeJson(LS_DRAFT, this.form);
  }

  showError(msg: string, append = false) {
    this.errors = append ? [...this.errors, msg] : [msg];
  }

  clearErrors() {
    this.errors = [];
  }

  /** Muat parameter sebuah lagu kembali ke komposer ("Ulang"). */
  loadIntoForm(t: KieTrack) {
    const isCover = t.kind === 'cover';
    this.form = {
      mode: isCover ? 'cover' : 'new',
      type: t.instrumental ? 'instrumental' : 'vocal',
      gender: t.gender ?? 'm',
      lang: this.form.lang,
      model: t.model,
      title: t.base.slice(0, 72),
      lyrics: t.lyrics || '',
      style: t.style || '',
      negative: t.negative || '',
      variety: t.variety ?? 2,
      lab: { ...emptyLab(), ...(t.lab || {}) },
      persona: t.persona || '',
      personaModel: t.personaModel || 'style_persona',
    };
    this.errors = [];
    this.toast(isCover ? 'Parameter dimuat — pilih lagi audio sumbernya' : 'Parameter dimuat ke Komposer');
  }

  setLab(name: LabKey, v: number | null) {
    this.form.lab[name] = v;
  }

  /** Mode Unggah Cover: pilih/ganti audio sumber. */
  async pickCover(file: File) {
    await this.cover.load(file);
    if (this.cover.error) return this.showError(this.cover.error);
    this.clearErrors();
    if (!this.form.title.trim()) this.form.title = file.name.replace(/\.[^.]+$/, '').slice(0, 72);
    if (this.cover.overLimit) this.toast('Audio lebih dari 4 menit — potong dulu sebelum dibuat cover', 3600);
  }

  /** Isi kolom lirik dari transkripsi audio sumber (Groq Whisper). */
  async autoLyrics() {
    this.clearErrors();
    try {
      const text = await this.cover.autoLyrics(this.form.lang);
      this.form.lyrics = text.slice(0, 5000);
      this.toast('Lirik terdeteksi — periksa dan rapikan sebelum dibuat');
    } catch (e: any) {
      this.showError(e?.message || 'Auto Lyric gagal.');
    }
  }

  /* ───────── generate ───────── */

  /** Mengembalikan pesan error (untuk ditampilkan di komposer) atau null bila task terkirim. */
  async generate(): Promise<string | null> {
    this.errors = [];
    const f = this.form;
    const instrumental = f.type === 'instrumental';
    const title = f.title.trim();
    const style = f.style.trim();
    const lyrics = f.lyrics.trim();
    const isCover = f.mode === 'cover';
    if (isCover) {
      if (!this.cover.blob) return 'Unggah audio sumber dulu untuk dijadikan cover.';
      if (this.cover.busy === 'potong') return 'Tunggu, audio sedang dipotong…';
      if (this.cover.overLimit) return 'Audio sumber melebihi 4 menit. Tekan tombol potong dulu.';
    }
    if (!title) return 'Masukkan judul terlebih dahulu.';
    if (!style) return 'Style utama wajib diisi.';
    if (!isCover && !instrumental && !lyrics) return 'Lirik masih kosong.';
    if (this.keys.length === 0) {
      this.keysOpen = true;
      return 'Tambahkan API key Kie.ai terlebih dahulu.';
    }
    if (Date.now() - this.lastGen < 1200) {
      this.toast('Tunggu sebentar, klik kedua terlalu cepat');
      return null;
    }
    this.lastGen = Date.now();

    await this.autoSync(8000); // saldo terbaru dari server (dilewati bila baru saja sinkron)
    const key = this.nextKey();
    if (!key) {
      const bal = this.keys
        .map((k) => `API #${this.keyNo(k.id)} = ${Math.max(0, (this.creditOf(k.id) ?? 0) - (this.reserved[k.id] || 0)).toLocaleString('id-ID')}`)
        .join(', ');
      return `Kredit tidak cukup. 1 task butuh minimal ${TASK_COST} kredit dalam satu key.\nSaldo tersedia: ${bal}.`;
    }
    this.reserved[key.id] = (this.reserved[key.id] || 0) + TASK_COST; // kunci saldo agar generate berikutnya tidak bentrok

    const id = uid();
    this.library.unshift({
      id,
      base: title,
      title,
      apiTitle: title,
      style,
      negative: f.negative.trim(),
      variety: f.variety,
      model: f.model,
      instrumental,
      gender: f.gender,
      lab: { ...f.lab },
      persona: f.persona.trim(),
      personaModel: f.personaModel,
      lyrics: instrumental ? '' : lyrics,
      kind: isCover ? 'cover' : 'new',
      source: isCover ? this.cover.name : '',
      status: 'pending',
      error: '',
      stateText: 'mengirim…',
      createdAt: Date.now(),
      liked: false,
      keyId: key.id,
      keyNo: this.keyNo(key.id),
      taskId: '',
      ver: '',
      url: '',
      image: '',
      duration: 0,
      trackId: '',
      spent: null,
    });
    if (isCover && this.cover.blob) this.coverBlobs.set(id, { blob: this.cover.blob, name: this.cover.name });
    this.filter = 'all';
    this.query = '';
    this.selectedId = id;
    this.saveLibrary();
    this.toast(isCover ? 'Cover dikirim — audio diunggah dulu, boleh generate lagi' : '1 task dikirim — boleh generate lagi');
    void this.runTask(id, true);
    return null;
  }

  private find(id: string): KieTrack | undefined {
    return this.library.find((t) => t.id === id);
  }

  private input(t: KieTrack): KieCreateInput {
    return {
      mode: t.kind === 'cover' ? 'cover' : 'new',
      model: t.model,
      apiTitle: t.apiTitle,
      variety: t.variety,
      instrumental: t.instrumental,
      style: t.style,
      lyrics: t.lyrics,
      gender: t.gender,
      negative: t.negative,
      lab: t.lab,
      persona: t.persona,
      personaModel: t.personaModel,
    };
  }

  private async runTask(id: string, fresh: boolean) {
    const first = this.find(id);
    if (!first) return;
    const apiKey = (this.keys.find((k) => k.id === first.keyId) ?? this.keys.find((k) => k.id === this.activeKeyId) ?? this.keys[0])?.key;
    const label = first.title.length > 26 ? first.title.slice(0, 25) + '…' : first.title;
    const row: RunningTask = { id, label, taskId: first.taskId, state: fresh ? 'mengirim…' : 'melanjutkan…' };
    this.tasks.push(row);
    const live = () => this.tasks.find((r) => r.id === id);
    const setState = (s: string, progress = NaN) => {
      const r = live();
      const txt = s + (progress >= 1 && progress <= 100 && s !== 'selesai' ? ` · ${Math.round(progress)}%` : '');
      if (r) r.state = txt;
      const t = this.find(id);
      if (t) t.stateText = txt;
    };
    const STATE_ID: Record<string, string> = { waiting: 'menunggu', queuing: 'antre', generating: 'membuat', success: 'selesai', fail: 'gagal' };

    try {
      if (!apiKey) throw new KieError('auth', 'API key tidak ditemukan. Tambahkan lagi di Kelola API key.');
      if (fresh) {
        try {
          let uploadUrl = '';
          if (first.kind === 'cover') {
            const src = this.coverBlobs.get(id);
            if (!src) throw new KieError('task', 'Audio sumber hilang sebelum sempat diunggah. Pilih audionya lagi lalu kirim ulang.');
            setState('mengunggah audio');
            uploadUrl = await uploadAudio(apiKey, src.blob, `cover-${id}.${extOf(src.blob, src.name)}`);
            this.coverBlobs.delete(id);
            setState('mengirim…');
          }
          const taskId = await createTask(apiKey, { ...this.input(first), uploadUrl });
          const t = this.find(id);
          if (t) t.taskId = taskId;
          const r = live();
          if (r) r.taskId = taskId;
          this.saveLibrary();
        } finally {
          this.reserved[first.keyId] = Math.max(0, (this.reserved[first.keyId] || 0) - TASK_COST);
        }
        this.bumpCredit(first.keyId, -TASK_COST);
      }
      const cur = this.find(id);
      if (!cur?.taskId) throw new KieError('task', 'Terputus sebelum task dikirim.');
      const { tracks, spent } = await pollTask(apiKey, cur.taskId, (s, p) => setState(STATE_ID[s] || s, p));
      this.applyTracks(id, tracks, spent);
      setState('selesai');
      const done = this.find(id);
      this.toast(`${tracks.length} lagu selesai: ${done?.base ?? ''}`);
    } catch (e: any) {
      const t = this.find(id);
      const msg = e instanceof KieError ? e.message : friendlyFail(e?.message);
      this.coverBlobs.delete(id);
      if (t) {
        t.status = 'fail';
        t.error = msg;
        t.stateText = 'gagal';
      }
      setState('gagal');
      this.showError(`${first.title}: ${msg}`, true);
    } finally {
      this.saveLibrary();
      setTimeout(() => {
        this.tasks = this.tasks.filter((r) => r.id !== id);
      }, 3500);
      void this.autoSync(4000);
    }
  }

  // 1 task = 2 versi: kedua versi disimpan ke Library
  private applyTracks(id: string, tracks: KieApiTrack[], spent: number | null) {
    const it = this.find(id);
    if (!it) return;
    const multi = tracks.length > 1;
    const extra: KieTrack[] = [];
    tracks.slice(0, VERSION_LETTERS.length).forEach((t, i) => {
      const ver = multi ? VERSION_LETTERS[i] : '';
      const patch = {
        status: 'success' as const,
        error: '',
        ver,
        url: t.url,
        image: t.image,
        duration: t.duration,
        trackId: t.id,
        spent,
        title: mkTitle(it.base, ver, multi),
        stateText: 'selesai',
      };
      if (i === 0) Object.assign(it, patch);
      else extra.push({ ...JSON.parse(JSON.stringify(it)), ...patch, id: uid(), liked: false });
    });
    if (extra.length) {
      const idx = this.library.findIndex((x) => x.id === id);
      this.library.splice(idx + 1, 0, ...extra);
    }
  }

  /** Lanjutkan task yang terputus saat aplikasi ditutup. */
  private resumePending() {
    for (const t of this.library.filter((x) => x.status === 'pending')) {
      if (!t.taskId) {
        t.status = 'fail';
        t.error = 'Terputus sebelum task dikirim.';
        continue;
      }
      if (!this.keys.some((k) => k.id === t.keyId)) t.keyId = this.activeKeyId;
      void this.runTask(t.id, false);
    }
    this.saveLibrary();
  }

  /* ───────── library ───────── */

  saveLibrary() {
    writeJson(LS_LIB, this.library.slice(0, MAX_TRACKS));
  }

  visible(): KieTrack[] {
    const q = this.query.trim().toLowerCase();
    return this.library.filter((t) => (this.filter === 'all' || t.liked) && (!q || `${t.title} ${t.style}`.toLowerCase().includes(q)));
  }

  get selected(): KieTrack | undefined {
    return this.selectedId ? this.find(this.selectedId) : undefined;
  }

  select(id: string) {
    this.selectedId = id;
    this.detailOpen = true;
  }

  toggleLike(t: KieTrack) {
    t.liked = !t.liked;
    this.saveLibrary();
  }

  remove(id: string) {
    if (this.playingId === id) this.stop();
    this.library = this.library.filter((x) => x.id !== id);
    this.checked = this.checked.filter((x) => x !== id);
    if (this.selectedId === id) this.selectedId = null;
    this.saveLibrary();
  }

  clearAll() {
    this.stop();
    this.library = [];
    this.checked = [];
    this.selectedId = null;
    this.saveLibrary();
  }

  isReady(t: KieTrack): boolean {
    return t.status === 'success' && !!t.url;
  }

  isExpired(t: KieTrack): boolean {
    return t.status === 'success' && Date.now() - t.createdAt > 14 * 24 * 3600 * 1000;
  }

  /* ───────── unduh & playlist proyek ───────── */

  fileNameOf(t: KieTrack): string {
    const base = sanitizeFileName(t.title);
    const dup = this.library.filter((x) => x.status === 'success' && sanitizeFileName(x.title).toLowerCase() === base.toLowerCase()).length > 1;
    return `${dup ? `${base} [${t.id.slice(-4)}]` : base}.mp3`;
  }

  isInPlaylist(t: KieTrack): boolean {
    const name = this.fileNameOf(t);
    return !!projectStore.project.audio.tracks?.some((x) => x.name === name);
  }

  toggleChecked(id: string) {
    this.checked = this.checked.includes(id) ? this.checked.filter((x) => x !== id) : [...this.checked, id];
  }

  get selectableIds(): string[] {
    return this.visible()
      .filter((t) => this.isReady(t) && !this.isInPlaylist(t))
      .map((t) => t.id);
  }

  async downloadTrack(t: KieTrack) {
    if (!t.url) return;
    try {
      const blob = await fetchAudioBlob(t.url);
      const a = document.createElement('a');
      const href = URL.createObjectURL(blob);
      a.href = href;
      a.download = this.fileNameOf(t);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 15000);
      this.toast('Mengunduh ke folder Download');
    } catch {
      await openExternal(t.url);
      this.toast('Dibuka di browser — simpan dari sana');
    }
  }

  /** Unduh lagu terpilih lalu masukkan ke Playlist proyek (satu batch, audio dianalisis sekali). */
  async addToPlaylist(ids: string[]): Promise<void> {
    const files: File[] = [];
    const failed: string[] = [];
    for (const id of ids) {
      const t = this.find(id);
      if (!t || !this.isReady(t) || this.isInPlaylist(t)) continue;
      this.busyIds = [...this.busyIds, id];
      try {
        const blob = await fetchAudioBlob(t.url);
        files.push(new File([blob], this.fileNameOf(t), { type: blob.type || 'audio/mpeg' }));
      } catch (e: any) {
        failed.push(`${t.title}: ${e?.message || 'gagal diunduh'}`);
      } finally {
        this.busyIds = this.busyIds.filter((x) => x !== id);
      }
    }
    let added = 0;
    if (files.length > 0) {
      const before = projectStore.project.audio.tracks?.length ?? 0;
      await projectStore.addAudioTracks(files);
      added = Math.max(0, (projectStore.project.audio.tracks?.length ?? 0) - before);
      if (added < files.length) failed.push('Sebagian lagu gagal diproses oleh playlist.');
    }
    this.checked = this.checked.filter((x) => !ids.includes(x));
    if (added > 0) this.toast(`${added} lagu ditambahkan ke Playlist proyek`);
    if (failed.length) this.showError(failed.join('\n'), true);
  }

  /* ───────── player ───────── */

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = 'none';
    a.volume = this.volume;
    a.addEventListener('play', () => (this.isPlaying = true));
    a.addEventListener('pause', () => (this.isPlaying = false));
    a.addEventListener('ended', () => this.step(1));
    a.addEventListener('loadedmetadata', () => (this.durTime = a.duration || 0));
    a.addEventListener('timeupdate', () => {
      this.curTime = a.currentTime;
      if (a.duration) this.durTime = a.duration;
    });
    a.addEventListener('error', () => {
      if (!a.getAttribute('src')) return;
      this.isPlaying = false;
      this.toast('Gagal memutar (file mungkin sudah kedaluwarsa di Kie)');
    });
    this.audio = a;
    return a;
  }

  get playing(): KieTrack | undefined {
    return this.playingId ? this.find(this.playingId) : undefined;
  }

  play(id: string) {
    const t = this.find(id);
    if (!t?.url) return;
    const a = this.ensureAudio();
    if (this.playingId === id) {
      if (a.paused) void a.play().catch(() => {});
      else a.pause();
      return;
    }
    try {
      audioEngine.stop(); // jangan tabrakan dengan pemutar proyek
    } catch {
      /* belum ada audio proyek */
    }
    this.playingId = id;
    this.selectedId = id;
    this.curTime = 0;
    this.durTime = t.duration || 0;
    a.src = t.url;
    void a.play().catch((e) => this.toast('Tidak bisa memutar: ' + (e?.message || e)));
  }

  toggle() {
    if (this.playingId) this.play(this.playingId);
  }

  step(d: number) {
    const list = this.visible().filter((t) => this.isReady(t));
    if (!list.length) return;
    const i = list.findIndex((t) => t.id === this.playingId);
    this.play(list[(i + d + list.length) % list.length].id);
  }

  seek(frac: number) {
    if (this.audio && this.audio.duration) this.audio.currentTime = Math.max(0, Math.min(1, frac)) * this.audio.duration;
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.audio) this.audio.volume = this.volume;
  }

  stop() {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.playingId = null;
    this.isPlaying = false;
    this.curTime = 0;
    this.durTime = 0;
  }

  /* ───────── toast ───────── */

  toast(msg: string, ms = 2600) {
    this.toastMsg = msg;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (this.toastMsg = ''), ms);
  }

  /* ───────── migrasi dari versi lama (modal Kie di Playlist) ───────── */

  private migrateLegacy() {
    if (localStorage.getItem(LS_MIGRATED)) return;
    localStorage.setItem(LS_MIGRATED, '1');
    if (readJson<unknown[]>(LS_LIB, []).length > 0) return;
    const old = readJson<any[]>('kie_songs_v1', []);
    if (!Array.isArray(old) || old.length === 0) return;
    const tracks: KieTrack[] = old
      .filter((s) => s && (s.audioUrl || s.streamUrl))
      .map((s) => ({
        id: 'old_' + s.id,
        base: s.title || 'Lagu Kie',
        title: s.title || 'Lagu Kie',
        apiTitle: s.title || 'Lagu Kie',
        style: s.params?.style || s.tags || '',
        negative: s.params?.negativeTags || '',
        variety: 2,
        model: s.model || 'V5',
        instrumental: !!s.params?.instrumental,
        gender: s.params?.vocalGender === 'f' ? 'f' : 'm',
        lab: emptyLab(),
        persona: s.params?.personaId || '',
        personaModel: 'style_persona',
        lyrics: s.lyrics || (s.params?.mode === 'custom' ? s.params?.prompt : '') || '',
        status: 'success',
        error: '',
        stateText: '',
        createdAt: Number(s.createdAt) || Date.now(),
        liked: false,
        keyId: '',
        keyNo: 0,
        taskId: s.taskId || '',
        ver: '',
        url: s.audioUrl || s.streamUrl,
        image: s.imageUrl || '',
        duration: Number(s.duration) || 0,
        trackId: s.id || '',
        spent: null,
      }));
    if (tracks.length) writeJson(LS_LIB, tracks);
  }
}

export const kieStudio = new KieStudio();
