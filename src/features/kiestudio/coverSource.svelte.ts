import { GroqService } from '../lyrics';
import { COVER_CUT_SEC, COVER_LIMIT_SEC, baseName, decodeBlob, encodeWav, readDuration } from './coverAudio';

export type CoverLang = 'id' | 'en' | 'auto';
export const COVER_LANG_LABEL: Record<CoverLang, string> = { id: 'Indo', en: 'English', auto: 'Auto' };

/**
 * Audio sumber untuk mode Unggah Cover. Berkas tidak disimpan ke draft (hanya hidup selama sesi);
 * pemotongan berjalan di perangkat pengguna sebelum diunggah ke Kie.
 */
export class CoverSource {
  blob = $state.raw<Blob | null>(null);
  name = $state('');
  previewUrl = $state('');
  duration = $state(0);
  /** durasi file asli sebelum dipotong (0 = belum pernah dipotong) */
  trimmedFrom = $state(0);
  busy = $state<'' | 'baca' | 'potong' | 'lirik'>('');
  progress = $state('');
  error = $state('');

  get has(): boolean {
    return !!this.blob;
  }
  get overLimit(): boolean {
    return this.duration > COVER_LIMIT_SEC;
  }

  private setBlob(blob: Blob, name: string, duration: number) {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.blob = blob;
    this.name = name;
    this.previewUrl = URL.createObjectURL(blob);
    this.duration = duration;
  }

  async load(file: File): Promise<void> {
    this.error = '';
    if (!(file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg|opus|wma)$/i.test(file.name))) {
      this.error = 'Pilih file audio (mp3, wav, m4a, flac, ogg).';
      return;
    }
    this.busy = 'baca';
    try {
      const url = URL.createObjectURL(file);
      let d = 0;
      try {
        d = await readDuration(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      this.trimmedFrom = 0;
      this.setBlob(file, file.name, d);
    } catch (e: any) {
      this.error = e?.message || 'Audio tidak bisa dibaca.';
    } finally {
      this.busy = '';
    }
  }

  /** Buang bagian belakang sampai tersisa 3:59 (dilakukan di perangkat). */
  async trim(): Promise<void> {
    if (!this.blob || this.busy) return;
    this.error = '';
    this.busy = 'potong';
    try {
      const before = this.duration;
      const buf = await decodeBlob(this.blob);
      const wav = encodeWav(buf, COVER_CUT_SEC);
      const out = `${baseName(this.name)} (potong ${COVER_CUT_SEC / 60 | 0}-${String(COVER_CUT_SEC % 60).padStart(2, '0')}).wav`;
      this.setBlob(wav, out, Math.min(before, COVER_CUT_SEC));
      this.trimmedFrom = before;
    } catch (e: any) {
      this.error = 'Gagal memotong audio di perangkat: ' + (e?.message || 'format tidak didukung browser.');
    } finally {
      this.busy = '';
    }
  }

  clear() {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.blob = null;
    this.name = '';
    this.previewUrl = '';
    this.duration = 0;
    this.trimmedFrom = 0;
    this.error = '';
    this.busy = '';
    this.progress = '';
  }

  /** Transkripsi lirik dari audio sumber lewat Groq Whisper (key dibagi dengan modul Lyrics). */
  async autoLyrics(lang: CoverLang): Promise<string> {
    if (!this.blob) throw new Error('Unggah audio sumber dulu.');
    const key = (localStorage.getItem('groq_api_key') || '').trim();
    if (!key) throw new Error('Auto Lyric memakai Groq (Whisper). Isi Groq API key dulu di panel Lyrics, lalu coba lagi.');
    this.busy = 'lirik';
    this.progress = 'Menyiapkan audio…';
    try {
      const buf = await decodeBlob(this.blob);
      const segs = await GroqService.transcribeAudioBuffer(
        buf,
        key,
        undefined,
        undefined,
        (status) => (this.progress = status),
        lang
      );
      const lines = segs.map((s) => s.text.trim()).filter(Boolean);
      if (!lines.length) throw new Error('Tidak ada lirik yang terdeteksi di audio ini.');
      return lines.join('\n');
    } finally {
      this.busy = '';
      this.progress = '';
    }
  }
}
