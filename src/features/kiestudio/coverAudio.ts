/**
 * Util audio untuk mode Unggah Cover — semuanya berjalan di perangkat pengguna:
 * membaca durasi, memotong bagian belakang, dan meng-encode hasilnya ke WAV 16-bit stereo.
 */

/** Batas durasi audio referensi di UI: 4 menit (dipotong ke 3:59 supaya aman di bawah batas). */
export const COVER_LIMIT_SEC = 240;
export const COVER_CUT_SEC = 239;

export function fmtDur(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Durasi dari metadata (cepat, tanpa decode penuh). */
export function readDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const a = new Audio();
    a.preload = 'metadata';
    const done = (fn: () => void) => {
      a.removeAttribute('src');
      a.load();
      fn();
    };
    a.onloadedmetadata = () => {
      const d = a.duration;
      done(() => (Number.isFinite(d) && d > 0 ? resolve(d) : reject(new Error('Durasi audio tidak terbaca.'))));
    };
    a.onerror = () => done(() => reject(new Error('Format audio tidak didukung atau file rusak.')));
    a.src = url;
  });
}

/** Decode ke 44.1 kHz stereo-capable AudioBuffer (di-resample otomatis oleh decoder). */
export async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const Offline = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const ctx = new Offline(2, 1, 44100);
  const data = await blob.arrayBuffer();
  return await new Promise<AudioBuffer>((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, reject);
    if (p && typeof (p as Promise<AudioBuffer>).catch === 'function') (p as Promise<AudioBuffer>).catch(reject);
  });
}

/** Encode `[0, maxSec]` dari buffer menjadi WAV 16-bit stereo. */
export function encodeWav(buf: AudioBuffer, maxSec: number): Blob {
  const rate = buf.sampleRate;
  const frames = Math.min(buf.length, Math.floor(maxSec * rate));
  const left = buf.getChannelData(0);
  const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left;
  const pcm = new Int16Array(frames * 2);
  for (let i = 0, j = 0; i < frames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    pcm[j++] = l < 0 ? l * 0x8000 : l * 0x7fff;
    pcm[j++] = r < 0 ? r * 0x8000 : r * 0x7fff;
  }
  const dataSize = pcm.byteLength;
  const head = new ArrayBuffer(44);
  const v = new DataView(head);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 2, true); // stereo
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, dataSize, true);
  return new Blob([head, pcm], { type: 'audio/wav' });
}

export function baseName(name: string): string {
  return name.replace(/\.[^.\\/]+$/, '').trim() || 'audio';
}

export function extOf(blob: Blob, name: string): string {
  const m = /\.([a-z0-9]{2,5})$/i.exec(name);
  if (m) return m[1].toLowerCase();
  if (blob.type.includes('wav')) return 'wav';
  if (blob.type.includes('mp4') || blob.type.includes('m4a')) return 'm4a';
  if (blob.type.includes('ogg')) return 'ogg';
  return 'mp3';
}
