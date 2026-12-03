/**
 * Klien Kie.ai untuk Kie Studio — memakai endpoint yang sama dengan poncomodslagu v1.14.0:
 *
 *  POST {BASE}/api/v1/jobs/createTask      model: ai-music-api/generate  -> { data: { taskId } }
 *  GET  {BASE}/api/v1/jobs/recordInfo?taskId=...                         -> { data: { state, progress, resultJson ... } }
 *  GET  {BASE}/api/v1/chat/credit                                        -> saldo kredit
 *
 * Mode Unggah Cover:
 *  POST {UPLOAD_BASE}/api/file-stream-upload   (multipart)               -> { data: { downloadUrl } }   (gratis, dihapus Kie setelah 24 jam)
 *  POST {BASE}/api/v1/jobs/createTask          model: ai-music-api/upload-and-cover-audio, input.upload_url
 *
 * Kie.ai menagih 12 kredit PER TASK, dan 1 task menghasilkan 2 versi lagu (A & B).
 */

export const KIE_BASE = 'https://api.kie.ai';
export const UPLOAD_BASE = 'https://kieai.redpandaai.co';
export const TASK_COST = 12;
export const VERSION_LETTERS = ['A', 'B', 'C', 'D'];
export const POLL_INTERVAL_MS = 4000;
export const POLL_TIMEOUT_MS = 12 * 60 * 1000;
export const FILE_RETENTION_DAYS = 14;

export const KIE_MODELS: Record<string, string> = {
  V6: 'V6 — terbaru',
  V6_MINI: 'V6 Mini',
  V6_WILD: 'V6 Wild',
};
export const MODEL_SHORT: Record<string, string> = { V6: 'V6', V6_MINI: 'V6 Mini', V6_WILD: 'V6 Wild' };
export const VARIETY_LABELS = ['0 · Minimal', '1 · Normal', '2 · Tinggi', '3 · Ekstra', '4 · Maksimal'];

export type LabKey = 'style_weight' | 'weirdness_constraint' | 'duration' | 'audio_weight';
export type LabValues = Record<LabKey, number | null>;

/** Semua yang dibutuhkan untuk membuat 1 task. */
export interface KieCreateInput {
  /** 'cover' = ubah audio unggahan jadi gaya baru (butuh uploadUrl). Default 'new'. */
  mode?: 'new' | 'cover';
  uploadUrl?: string;
  model: string;
  apiTitle: string;
  variety: number;
  instrumental: boolean;
  style: string;
  lyrics: string;
  /** '' = pakai default API (tidak mengirim vocal_gender) */
  gender: 'm' | 'f' | '';
  negative: string;
  lab: LabValues;
  persona: string;
  personaModel: string;
}

export interface KieApiTrack {
  id: string;
  url: string;
  image: string;
  duration: number;
}

export type KieErrorKind = 'auth' | 'credits' | 'rate' | 'invalid' | 'network' | 'server' | 'task';

export class KieError extends Error {
  kind: KieErrorKind;
  code?: number;
  constructor(kind: KieErrorKind, message: string, code?: number) {
    super(message);
    this.name = 'KieError';
    this.kind = kind;
    this.code = code;
  }
}

function mapError(code: number, msg: string | undefined, http: number): KieError {
  const m = msg ? ` (${msg})` : '';
  const c = code || http;
  if (c === 401) return new KieError('auth', 'API key Kie tidak valid atau sudah dicabut.' + m, c);
  if (c === 402) return new KieError('credits', 'Kredit Kie.ai tidak cukup. Top up dulu di dashboard Kie.' + m, c);
  if (c === 429) return new KieError('rate', 'Terlalu banyak permintaan ke Kie (rate limit). Tunggu sebentar lalu coba lagi.' + m, c);
  if (c === 400 || c === 422) return new KieError('invalid', `Kie menolak permintaan${msg ? ': ' + msg : ' (parameter tidak valid)'}.`, c);
  if (c >= 500) return new KieError('server', `Server Kie sedang bermasalah (${c}).${m}`, c);
  return new KieError('server', msg || `Kie.ai mengembalikan error ${c}.`, c);
}

export async function kieFetch(apiKey: string, endpoint: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<any> {
  if (!apiKey.trim()) throw new KieError('auth', 'Masukkan API key Kie.ai dulu.');
  let res: Response;
  try {
    res = await fetch(KIE_BASE + endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new KieError('network', 'Tidak bisa terhubung ke api.kie.ai. Periksa koneksi internet kamu.');
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* body bukan JSON */
  }
  const code = typeof json?.code === 'number' ? json.code : res.status;
  if (!res.ok || code !== 200) throw mapError(code, json?.msg, res.status);
  return json;
}

export function parseCredits(res: any): number | null {
  const d = res?.data;
  if (typeof d === 'number') return d;
  const v = res?.credits ?? d?.credits ?? d?.balance ?? d?.remaining;
  return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
}

export async function fetchCredit(apiKey: string): Promise<number | null> {
  return parseCredits(await kieFetch(apiKey, '/api/v1/chat/credit'));
}

/* ---------- payload ---------- */

export function buildPayload(it: KieCreateInput): { model: string; input: Record<string, unknown> } {
  const cover = it.mode === 'cover';
  const input: Record<string, unknown> = {
    model: it.model,
    title: it.apiTitle.slice(0, 80),
    variety: it.variety,
    instrumental: it.instrumental,
  };
  if (cover) input.upload_url = it.uploadUrl; // cover tidak memakai custom_mode
  else input.custom_mode = true;
  if (it.style) input.style = it.style;
  if (!it.instrumental) {
    if (it.lyrics) input.lyrics = it.lyrics;
    if (it.gender) input.vocal_gender = it.gender;
  }
  if (it.negative) input.negative_tags = it.negative;
  if (it.lab.style_weight != null) input.style_weight = it.lab.style_weight;
  if (it.lab.weirdness_constraint != null) input.weirdness_constraint = it.lab.weirdness_constraint;
  if (cover && it.lab.audio_weight != null) input.audio_weight = it.lab.audio_weight;
  if (it.lab.duration != null) input.duration = it.lab.duration;
  if (it.persona) {
    input.persona_id = it.persona;
    input.persona_model = it.personaModel || 'style_persona';
  }
  return { model: cover ? 'ai-music-api/upload-and-cover-audio' : 'ai-music-api/generate', input };
}

export async function createTask(apiKey: string, it: KieCreateInput): Promise<string> {
  const res = await kieFetch(apiKey, '/api/v1/jobs/createTask', 'POST', buildPayload(it));
  const taskId = res?.data?.taskId;
  if (typeof taskId !== 'string' || !taskId) throw new KieError('server', res?.msg || 'Kie.ai tidak mengembalikan Task ID.');
  return taskId;
}

/* ---------- unggah audio sumber (mode cover) ---------- */

/** Unggah audio ke penyimpanan sementara Kie (gratis) dan kembalikan URL publiknya untuk `upload_url`. */
export async function uploadAudio(apiKey: string, blob: Blob, fileName: string): Promise<string> {
  if (!apiKey.trim()) throw new KieError('auth', 'Masukkan API key Kie.ai dulu.');
  const form = new FormData();
  form.append('file', blob, fileName);
  form.append('uploadPath', 'poncomod/cover');
  form.append('fileName', fileName);
  let res: Response;
  try {
    res = await fetch(UPLOAD_BASE + '/api/file-stream-upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
      body: form,
    });
  } catch {
    throw new KieError('network', 'Gagal mengunggah audio ke Kie. Periksa koneksi internet kamu.');
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* body bukan JSON */
  }
  const code = typeof json?.code === 'number' ? json.code : res.status;
  const url = json?.data?.downloadUrl;
  if ((!res.ok && !json) || code !== 200 || typeof url !== 'string' || !url) {
    if (code === 401) throw new KieError('auth', 'API key Kie tidak valid atau sudah dicabut.', 401);
    throw new KieError('server', `Unggah audio gagal${json?.msg ? `: ${json.msg}` : ` (HTTP ${res.status})`}.`, code);
  }
  return url;
}

/* ---------- hasil ---------- */

const URL_KEYS = ['audio_url', 'audioUrl', 'stream_audio_url', 'streamAudioUrl', 'source_audio_url', 'sourceAudioUrl'];
const urlOf = (x: any): string => {
  if (!x || typeof x !== 'object') return '';
  for (const k of URL_KEYS) if (typeof x[k] === 'string' && x[k]) return x[k];
  return '';
};
const isHttp = (s: unknown): s is string => typeof s === 'string' && /^https?:\/\//.test(s);

/** Cari array track audio di bentuk respons apa pun (bentuk respons Kie bervariasi per model). */
function findTracks(o: any, depth = 0): any[] {
  if (!o || depth > 6) return [];
  if (typeof o === 'string') {
    try {
      return findTracks(JSON.parse(o), depth + 1);
    } catch {
      return isHttp(o) ? [{ audio_url: o }] : [];
    }
  }
  if (Array.isArray(o)) {
    const hit = o.filter((x) => urlOf(x));
    if (hit.length) return hit;
    if (o.length && o.every(isHttp)) return o.map((u) => ({ audio_url: u }));
    for (const x of o) {
      const r = findTracks(x, depth + 1);
      if (r.length) return r;
    }
    return [];
  }
  if (typeof o === 'object') {
    for (const k of ['response', 'data', 'sunoData', 'resultJson', 'resultUrls', 'tracks', 'result']) {
      if (o[k] != null) {
        const r = findTracks(o[k], depth + 1);
        if (r.length) return r;
      }
    }
    for (const v of Object.values(o)) {
      if (v && typeof v === 'object') {
        const r = findTracks(v, depth + 1);
        if (r.length) return r;
      }
    }
  }
  return [];
}

export function parseTracks(record: any): KieApiTrack[] {
  return findTracks(record?.data).map((x) => ({
    id: String(x.id || ''),
    url: urlOf(x),
    image: String(x.image_url || x.imageUrl || x.cover || ''),
    duration: Number(x.duration) || 0,
  }));
}

export interface PollResult {
  tracks: KieApiTrack[];
  spent: number | null;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function pollTask(
  apiKey: string,
  taskId: string,
  onState?: (state: string, progress: number) => void
): Promise<PollResult> {
  const start = Date.now();
  let netFails = 0;
  while (Date.now() - start < POLL_TIMEOUT_MS) {
    await sleep(POLL_INTERVAL_MS);
    let info: any;
    try {
      info = await kieFetch(apiKey, `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`);
      netFails = 0;
    } catch (e) {
      // gangguan jaringan sesaat tidak boleh menggagalkan task yang sudah berjalan di server
      if (e instanceof KieError && (e.kind === 'network' || e.kind === 'server' || e.kind === 'rate') && ++netFails < 6) continue;
      throw e;
    }
    const state: string | undefined = info?.data?.state;
    onState?.(state || 'memproses', Number(info?.data?.progress));
    if (state === 'success') {
      const tracks = parseTracks(info).filter((t) => t.url);
      if (!tracks.length) throw new KieError('task', 'Selesai, tetapi URL audio tidak ditemukan di respons API.');
      const spent = Number(info?.data?.creditsConsumed);
      return { tracks, spent: Number.isFinite(spent) ? spent : null };
    }
    if (state === 'fail') throw new KieError('task', friendlyFail(info?.data?.failMsg));
  }
  throw new KieError('task', 'Belum selesai setelah 12 menit. Cek task di dashboard Kie.ai.');
}

export function friendlyFail(m: unknown): string {
  const t = String(m || 'Generasi gagal diproses.');
  if (/existing recording|catalog|copyright/i.test(t)) {
    return 'Ditolak Suno: teks/audio terdeteksi sebagai karya yang sudah ada. Pakai lirik dan style orisinal (tanpa nama artis/band).';
  }
  if (/upload|audio.*(duration|length|long)|too long/i.test(t)) {
    return 'Audio sumber ditolak Kie (terlalu panjang atau format tidak terbaca). Potong ke maksimal 4 menit, lalu coba lagi.';
  }
  if (/sensitive/i.test(t)) return 'Teks terkena filter kata sensitif. Hindari nama artis/band, lirik berhak cipta, atau kata yang dilarang.';
  return t;
}

/* ---------- util ---------- */

export function sanitizeFileName(name: string): string {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return (cleaned || 'Lagu Kie').slice(0, 100);
}

export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ago(ts: number): string {
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'baru saja';
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

/** Gradien emas/hangat deterministik per judul — dipakai sebagai cover bila belum ada gambar. */
export function coverStyle(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const a = 38 + (h % 22);
  const b = (a + 18 + ((h >> 5) % 26)) % 360;
  return `background:linear-gradient(${(h >> 3) % 360}deg,hsl(${a} 85% 62%),hsl(${b} 70% 48%))`;
}
