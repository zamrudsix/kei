/**
 * Klien Lirik Studio — memakai API Kie.ai (model `ai-music-api/generate-lyrics`),
 * endpoint yang sama dengan Kie Studio, jadi API key dan saldo kreditnya dibagi bersama.
 *
 *  POST {BASE}/api/v1/jobs/createTask   { model: 'ai-music-api/generate-lyrics', input: { prompt } } -> { data: { taskId } }
 *  GET  {BASE}/api/v1/jobs/recordInfo?taskId=...  -> data.state: waiting | queuing | generating | success | fail
 *       hasil: data.resultJson (string JSON) -> resultObject.lyricsData[] { title, text, status, error_message }
 *
 * Kie mengembalikan 2–3 variasi lirik per permintaan. Judul & lirik datang dari Kie;
 * "style" disusun di sini dari pilihan genre / mood / vokal / suasana (Kie tidak membuat style).
 */
import { ATMOSPHERES, LANGUAGES } from './lirikData';
import { KieError, friendlyFail, kieFetch } from '../kiestudio/kieApi';

export const LIRIK_MAX = 4200; // batas aman (Kie Studio menerima 5000)
export const STYLE_MAX = 950; // Kie Studio menerima 1000
export const TITLE_MAX = 72;
export const WISH_MAX = 240;

export const LYRICS_MODEL = 'ai-music-api/generate-lyrics';
const POLL_MS = 2500;
const TIMEOUT_MS = 3 * 60 * 1000;
const PROMPT_MAX_WORDS = 190; // batas prompt lirik Suno ± 200 kata

export interface LirikRequest {
  wish: string;
  language: string;
  category: string;
  genre: string;
  mood: string;
  vocal: string;
  spoken: string;
  atmosphere: string;
  instrumental: boolean;
  /** prompt Suno / style manual dari pengguna (opsional) */
  customStyle?: string;
  /** true: ditambahkan ke style otomatis; false: menggantikan style otomatis sepenuhnya */
  customAppend?: boolean;
}

export interface LirikResult {
  title: string;
  lyrics: string;
  style: string;
}

/** Satu key Kie yang boleh dipakai (diambil dari Kie Studio). */
export interface KieKeyRef {
  id: string;
  key: string;
}

export class LirikError extends Error {
  kind: 'config' | 'auth' | 'credits' | 'rate' | 'network' | 'server' | 'task' | 'parse' | 'abort';
  constructor(kind: LirikError['kind'], message: string) {
    super(message);
    this.name = 'LirikError';
    this.kind = kind;
  }
}

const find = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v);

/* ───────── prompt ───────── */

const SPOKEN_PROMPT: Record<string, string> = {
  intro: 'a short spoken-word intro tagged [Spoken Word]',
  bridge: 'a spoken-word bridge tagged [Spoken Word]',
  outro: 'a short spoken-word outro tagged [Spoken Word]',
  'intro-outro': 'spoken-word intro and outro tagged [Spoken Word]',
  verse: 'verses as spoken-word poetry, only the chorus is sung',
};
const VOCAL_PROMPT: Record<string, string> = {
  Pria: 'solo male singer',
  Wanita: 'solo female singer',
  Duet: 'male and female duet, mark lines [Male Vocal] / [Female Vocal] / [Both]',
  'Paduan Suara': 'choir with a lead voice, mark choir lines [Choir]',
  Grup: 'group vocals with harmonies',
};

/** Prompt untuk Kie (Inggris, ringkas, di bawah ±200 kata). */
export function buildPrompt(r: LirikRequest): string {
  const lang = find(LANGUAGES, r.language)?.value ?? r.language;
  const parts: string[] = [
    `Write original, singable song lyrics in ${lang}.`,
    `Theme (may be Indonesian): ${r.wish.trim().replace(/\s+/g, ' ')}.`,
    `Genre: ${r.genre}. Category: ${r.category.replace(/\s*\(.*\)\s*$/, '')}. Mood: ${r.mood}.`,
  ];
  const vocal = VOCAL_PROMPT[r.vocal];
  if (vocal) parts.push(`Vocal: ${vocal}.`);
  const sp = SPOKEN_PROMPT[r.spoken];
  if (sp) parts.push(`Include ${sp}.`);
  const atm = find(ATMOSPHERES, r.atmosphere) as { hint?: string } | undefined;
  if (atm?.hint) parts.push(`Feel: ${atm.hint}.`);
  parts.push(
    'Use structure tags [Intro] [Verse 1] [Chorus] [Verse 2] [Bridge] [Final Chorus] [Outro]. Consistent syllables, natural rhymes, concrete imagery, a memorable chorus that repeats the title idea. Never use real artist names or existing lyrics.'
  );
  const words = parts.join(' ').split(/\s+/);
  return words.length > PROMPT_MAX_WORDS ? words.slice(0, PROMPT_MAX_WORDS).join(' ') : words.join(' ');
}

/* ───────── style (disusun lokal) ───────── */

const MOOD_TAGS: Record<string, string> = {
  'Sendu / Melankolis': 'melancholic, wistful',
  'Syahdu / Khusyuk': 'devout, serene, reverent',
  'Harapan / Optimis': 'hopeful, uplifting',
  'Syukur / Bahagia': 'grateful, joyful',
  'Ceria / Riang': 'cheerful, playful',
  'Semangat / Energik': 'energetic, driving',
  Romantis: 'romantic, tender',
  'Galau / Patah Hati': 'heartbroken, emotional',
  'Nostalgia / Rindu': 'nostalgic, longing',
  'Tenang / Damai': 'calm, peaceful',
  'Dramatis / Epik': 'dramatic, epic',
  'Marah / Intens': 'angry, intense',
  'Gelap / Misterius': 'dark, mysterious',
};
const VOCAL_STYLE: Record<string, string> = {
  Pria: 'male vocal',
  Wanita: 'female vocal',
  Duet: 'male and female duet',
  'Paduan Suara': 'choir vocals, vocal ensemble',
  Grup: 'group vocals, tight harmonies',
};
const SPOKEN_STYLE: Record<string, string> = {
  intro: 'spoken word intro',
  bridge: 'spoken word bridge',
  outro: 'spoken word outro',
  'intro-outro': 'spoken word intro and outro',
  verse: 'spoken word verses',
};

/** Dasar style lengkap untuk genre tertentu (tanpa vokal & pengucapan — keduanya ditambahkan menyesuaikan pilihan). */
const GENRE_BASE: Record<string, { base: string; vocal: string }> = {
  'Worship Kontemporer': {
    base: 'Emotional uplifting contemporary Christian worship ballad, 70 BPM, 4/4, warm soulful expressive delivery, heartfelt devotional atmosphere, beautiful grand piano introduction, gentle acoustic guitar arpeggios, lush atmospheric pads, warm melodic bass, emotional electric guitar swells, rich cinematic orchestral strings, organic live worship drums, intimate melodic verses, powerful unforgettable anthemic chorus, beautiful layered backing vocals, gradual dynamic crescendo, passionate soaring worship bridge, majestic final chorus with full band and rich harmonies, joyful hopeful heavenly atmosphere, polished modern Christian worship production',
    vocal: 'powerful mature male tenor vocal',
  },
  Gospel: {
    base: 'Joyful uplifting traditional gospel choir celebration, 104 BPM, 4/4, energetic call-and-response, warm Hammond B3 organ swells, bright acoustic piano, tight handclaps and foot stomps, warm walking bass, live drum kit with crisp snare, subtle brass stabs, rich layered backing vocals, soulful ad-libs and vocal runs, building energy verse by verse, explosive singalong chorus, key change before the final chorus, joyful victorious heavenly atmosphere, polished live church recording production',
    vocal: 'powerful soulful lead vocal with a large mixed gospel choir',
  },
};

const uniqTags = (tags: string[]) => {
  const seen = new Set<string>();
  return tags
    .flatMap((t) => t.split(','))
    .map((t) => t.trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
};

/** Gabung tag; bila melebihi batas, buang tag dari belakang (bukan memotong di tengah kata). */
const joinTags = (tags: string[], max = STYLE_MAX) => {
  const list = uniqTags(tags);
  while (list.length > 1 && list.join(', ').length > max) list.pop();
  return list.join(', ').slice(0, max);
};

export function buildStyle(r: LirikRequest): string {
  const custom = (r.customStyle ?? '').replace(/\s*\n\s*/g, ' ').trim();
  if (custom && !r.customAppend) return custom.slice(0, STYLE_MAX);

  const lang = find(LANGUAGES, r.language)?.value ?? r.language;
  const gb = GENRE_BASE[r.genre];
  const tags: string[] = [];
  tags.push(gb ? gb.base : r.genre.replace(/\s*\(([^)]*)\)\s*/g, ', $1').replace(/\s*\/\s*/g, ' / ').trim());
  if (r.instrumental) {
    tags.push('instrumental', 'no vocals');
  } else {
    tags.push(VOCAL_STYLE[r.vocal] ?? gb?.vocal ?? '');
  }
  const mood = MOOD_TAGS[r.mood] ?? r.mood;
  if (mood) tags.push(mood);
  if (!r.instrumental) {
    if (!gb) tags.push(`${lang} lyrics`);
    const sp = SPOKEN_STYLE[r.spoken];
    if (sp) tags.push(sp);
  }
  const atm = (find(ATMOSPHERES, r.atmosphere) as { hint?: string } | undefined)?.hint;
  if (atm) tags.push(atm);
  tags.push(gb ? 'polished mix' : 'professional studio mix');
  if (gb && !r.instrumental) tags.push(`clear natural ${lang} pronunciation`);
  if (gb) tags.push('completely original melody and composition');
  if (custom) tags.push(custom); // mode tambahkan
  return joinTags(tags);
}

/** Judul cadangan dari ide pengguna (dipakai untuk mode instrumental / bila Kie tidak memberi judul). */
export function fallbackTitle(wish: string): string {
  const w = wish.trim().replace(/[.!?,;:"“”]+/g, '').split(/\s+/).filter(Boolean).slice(0, 6).join(' ');
  if (!w) return 'Tanpa Judul';
  return (w.charAt(0).toUpperCase() + w.slice(1)).slice(0, TITLE_MAX);
}

/* ───────── hasil Kie ───────── */

interface RawLyric {
  title?: string;
  text?: string;
  status?: string;
  error_message?: string;
}

/** Cari array lyricsData di bentuk respons apa pun (resultJson bisa berupa string JSON). */
function findLyricsData(o: any, depth = 0): RawLyric[] {
  if (o == null || depth > 6) return [];
  if (typeof o === 'string') {
    try {
      return findLyricsData(JSON.parse(o), depth + 1);
    } catch {
      return [];
    }
  }
  if (Array.isArray(o)) {
    if (o.length && o.every((x) => x && typeof x === 'object' && ('text' in x || 'lyrics' in x))) return o as RawLyric[];
    for (const x of o) {
      const r = findLyricsData(x, depth + 1);
      if (r.length) return r;
    }
    return [];
  }
  if (typeof o === 'object') {
    for (const k of ['lyricsData', 'resultObject', 'resultJson', 'response', 'data', 'result']) {
      if (o[k] != null) {
        const r = findLyricsData(o[k], depth + 1);
        if (r.length) return r;
      }
    }
    for (const v of Object.values(o)) {
      if (v && typeof v === 'object') {
        const r = findLyricsData(v, depth + 1);
        if (r.length) return r;
      }
    }
  }
  return [];
}

const cleanLyrics = (s: string) =>
  s
    .replace(/\r/g, '')
    .replace(/^```[a-z]*\n?|```$/gim, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, LIRIK_MAX);

export function parseVariants(record: any, req: LirikRequest): LirikResult[] {
  const style = buildStyle(req);
  const items = findLyricsData(record?.data);
  const out: LirikResult[] = [];
  let firstError = '';
  for (const it of items) {
    const text = cleanLyrics(String((it as any).text ?? (it as any).lyrics ?? ''));
    const st = String(it.status || '').toLowerCase();
    if (!text || st === 'failed' || st === 'error' || st === 'fail') {
      if (!firstError && it.error_message) firstError = String(it.error_message);
      continue;
    }
    const title = String(it.title || '')
      .replace(/^["'“”]+|["'“”]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, TITLE_MAX);
    out.push({ title: title || fallbackTitle(req.wish), lyrics: text, style });
  }
  if (!out.length) {
    throw new LirikError('task', firstError ? friendlyFail(firstError) : 'Kie.ai tidak mengembalikan lirik. Coba buat lagi.');
  }
  return out;
}

/* ───────── panggilan API ───────── */

function toLirikError(e: unknown): LirikError {
  if (e instanceof LirikError) return e;
  if (e instanceof KieError) {
    const map: Record<string, LirikError['kind']> = {
      auth: 'auth',
      credits: 'credits',
      rate: 'rate',
      network: 'network',
      server: 'server',
      task: 'task',
      invalid: 'server',
    };
    return new LirikError(map[e.kind] ?? 'server', e.message);
  }
  return new LirikError('server', (e as Error)?.message || 'Gagal menghubungi Kie.ai.');
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new LirikError('abort', 'Dibatalkan.'));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new LirikError('abort', 'Dibatalkan.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

async function createLyricsTask(apiKey: string, prompt: string): Promise<string> {
  const body: Record<string, unknown> = { model: LYRICS_MODEL, input: { prompt } };
  let res: any;
  try {
    res = await kieFetch(apiKey, '/api/v1/jobs/createTask', 'POST', body);
  } catch (e) {
    // sebagian endpoint Kie mewajibkan callBackUrl; polling tetap dipakai, callback tidak diperlukan
    if (e instanceof KieError && e.kind === 'invalid' && /call\s*back/i.test(e.message)) {
      res = await kieFetch(apiKey, '/api/v1/jobs/createTask', 'POST', { ...body, callBackUrl: 'https://example.com/kie-callback' });
    } else {
      throw e;
    }
  }
  const taskId = res?.data?.taskId;
  if (typeof taskId !== 'string' || !taskId) throw new KieError('server', res?.msg || 'Kie.ai tidak mengembalikan Task ID.');
  return taskId;
}

async function pollLyrics(apiKey: string, taskId: string, signal?: AbortSignal): Promise<any> {
  const start = Date.now();
  let softFails = 0;
  while (Date.now() - start < TIMEOUT_MS) {
    await sleep(POLL_MS, signal);
    let info: any;
    try {
      info = await kieFetch(apiKey, `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`);
      softFails = 0;
    } catch (e) {
      // gangguan sesaat tidak boleh menggagalkan task yang sudah berjalan di server
      if (e instanceof KieError && (e.kind === 'network' || e.kind === 'server' || e.kind === 'rate') && ++softFails < 6) continue;
      throw e;
    }
    const state: string | undefined = info?.data?.state;
    if (state === 'success') return info;
    if (state === 'fail') throw new KieError('task', friendlyFail(info?.data?.failMsg));
  }
  throw new KieError('task', 'Kie.ai belum selesai menulis lirik setelah 3 menit. Coba lagi.');
}

/** Judul/style untuk mode instrumental: tidak perlu memanggil Kie. */
export function instrumentalResult(req: LirikRequest): LirikResult {
  return { title: fallbackTitle(req.wish), lyrics: '', style: buildStyle(req) };
}

/**
 * Minta lirik ke Kie.ai. Key dicoba berurutan mulai dari `keys[0]`; bila sebuah key ditolak /
 * kreditnya habis / kena rate limit, otomatis lanjut ke key berikutnya.
 * Mengembalikan semua variasi dan key yang berhasil dipakai.
 */
export async function generateLirik(
  keys: KieKeyRef[],
  req: LirikRequest,
  signal?: AbortSignal
): Promise<{ variants: LirikResult[]; keyId: string }> {
  const usable = keys.filter((k) => k.key.trim());
  if (!usable.length) throw new LirikError('config', 'Belum ada API key Kie.ai. Tambahkan key di Pengaturan.');

  const prompt = buildPrompt(req);
  let lastErr: LirikError | null = null;
  for (const k of usable) {
    try {
      const taskId = await createLyricsTask(k.key, prompt);
      const info = await pollLyrics(k.key, taskId, signal);
      return { variants: parseVariants(info, req), keyId: k.id };
    } catch (e) {
      const err = toLirikError(e);
      if (err.kind === 'abort' || err.kind === 'config' || err.kind === 'network') throw err;
      lastErr = err;
      if (err.kind === 'task' || err.kind === 'parse') throw err; // gagal di sisi isi, bukan key
    }
  }
  throw lastErr ?? new LirikError('server', 'Gagal menghubungi Kie.ai.');
}
