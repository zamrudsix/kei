import "./polyfill";
import {
  Output,
  Mp4OutputFormat,
  Target,
  EncodedPacket,
  EncodedVideoPacketSource,
  AudioSample,
  AudioSampleSource,
  Input,
  BlobSource,
  VideoSampleSink,
  VideoSample,
  ALL_FORMATS,
  InputVideoTrack,
} from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import { ParticleSystem, setParticleClock, PARTICLE_STEP_HZ } from './features/particles/particles';
import { SpectrumRenderer } from './features/spectrum/spectrum';
import { textOverlayManager } from './features/texts/textOverlay';
import { LiveAnalyzer } from './liveAnalyzer';
import { computeOverlayTransition } from './lib/utils/transition';
import { computeImageMotion, computeTransition, type MotionTransform } from './lib/utils/motion';
import type { ProjectConfig, BackgroundItem, ImageOverlayItem, VideoOverlayItem } from './lib/types/project';

// Register AAC Encoder polyfill (critical for Safari/WebKit/Tauri which lack WebCodecs AudioEncoder)
registerAacEncoder();

/**
 * ElasticBlockTarget: Block-paged Target implementation that supports true random-access writes.
 * Fixes the 4GB / 2GB single ArrayBuffer limit on long audio (>1 hour) without corrupting
 * MP4 headers (which require in-place seek/overwrite for ftyp, moov, and mdat boxes).
 */
const TARGET_BLOCK_SIZE = 16 * 1024 * 1024; // 16MB blocks
class ElasticBlockTarget extends Target {
  private blocks = new Map<number, Uint8Array>();
  private maxPos = 0;

  _start() {}

  _write(data: Uint8Array, pos: number) {
    let offset = 0;
    const total = data.byteLength;
    while (offset < total) {
      const currentPos = pos + offset;
      const blockIndex = Math.floor(currentPos / TARGET_BLOCK_SIZE);
      const blockOffset = currentPos % TARGET_BLOCK_SIZE;
      const toWrite = Math.min(total - offset, TARGET_BLOCK_SIZE - blockOffset);

      let block = this.blocks.get(blockIndex);
      if (!block) {
        block = new Uint8Array(TARGET_BLOCK_SIZE);
        this.blocks.set(blockIndex, block);
      }
      block.set(data.subarray(offset, offset + toWrite), blockOffset);
      offset += toWrite;
    }
    this.maxPos = Math.max(this.maxPos, pos + data.byteLength);
    (this as any)._dispatchWrite?.(pos, pos + data.byteLength);
  }

  async _flush() {}

  async _finalize() {
    (this as any)._emit?.('finalized');
  }

  async _close() {}

  getBlob(): Blob {
    const parts: BlobPart[] = [];
    const totalBlocks = Math.ceil(this.maxPos / TARGET_BLOCK_SIZE);
    for (let i = 0; i < totalBlocks; i++) {
      const block = this.blocks.get(i) || new Uint8Array(TARGET_BLOCK_SIZE);
      const isLast = (i === totalBlocks - 1);
      if (isLast) {
        const rem = this.maxPos % TARGET_BLOCK_SIZE;
        parts.push(rem === 0 ? (block as unknown as BlobPart) : (block.subarray(0, rem) as unknown as BlobPart));
      } else {
        parts.push(block as unknown as BlobPart);
      }
    }
    return new Blob(parts, { type: 'video/mp4' });
  }

  clear() {
    this.blocks.clear();
    this.maxPos = 0;
  }
}

/**
 * DiskBackedTarget: Disk-backed target utilizing Origin Private File System (OPFS)
 * via synchronous file handles in Web Worker context.
 * Writes video data directly to disk to prevent RAM/SWAP exhaustion on long projects (>1 hour).
 */
class DiskBackedTarget extends Target {
  private fileHandle: FileSystemFileHandle | null = null;
  private accessHandle: any = null;
  private maxPos = 0;
  private fallbackTarget: ElasticBlockTarget | null = null;
  private isOpfs = false;

  async init() {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.getDirectory === 'function') {
        const root = await navigator.storage.getDirectory();

        // Auto-sweep old stale render files left behind from previous renders or crashes
        try {
          if (typeof (root as any).entries === 'function') {
            // @ts-ignore
            for await (const [name] of (root as any).entries()) {
              if (typeof name === 'string' && name.startsWith('render_') && name.endsWith('.mp4')) {
                await root.removeEntry(name).catch(() => {});
              }
            }
          }
        } catch (_) {}

        const filename = `render_${Date.now()}_temp.mp4`;
        this.fileHandle = await root.getFileHandle(filename, { create: true });
        if (typeof (this.fileHandle as any).createSyncAccessHandle === 'function') {
          this.accessHandle = await (this.fileHandle as any).createSyncAccessHandle();
          this.isOpfs = true;
          console.log('[Worker] OPFS Disk-Backed Target initialized successfully!');
          return;
        }
      }
    } catch (e) {
      console.warn('[Worker] OPFS Target init failed, falling back to ElasticBlockTarget:', e);
    }
    this.fallbackTarget = new ElasticBlockTarget();
  }

  _start() {
    if (this.fallbackTarget) this.fallbackTarget._start();
  }

  _write(data: Uint8Array, pos: number) {
    if (this.isOpfs && this.accessHandle) {
      this.accessHandle.write(data, { at: pos });
      this.maxPos = Math.max(this.maxPos, pos + data.byteLength);
      (this as any)._dispatchWrite?.(pos, pos + data.byteLength);
    } else if (this.fallbackTarget) {
      this.fallbackTarget._write(data, pos);
    }
  }

  async _flush() {
    if (this.isOpfs && this.accessHandle) {
      this.accessHandle.flush();
    } else if (this.fallbackTarget) {
      await this.fallbackTarget._flush();
    }
  }

  async _finalize() {
    if (this.isOpfs && this.accessHandle) {
      this.accessHandle.flush();
    } else if (this.fallbackTarget) {
      await this.fallbackTarget._finalize();
    }
    (this as any)._emit?.('finalized');
  }

  async _close() {
    if (this.fallbackTarget) {
      await this.fallbackTarget._close();
    }
  }

  async getBlob(): Promise<Blob> {
    if (this.isOpfs && this.fileHandle) {
      try {
        if (this.accessHandle) {
          this.accessHandle.flush();
          this.accessHandle.close();
          this.accessHandle = null;
        }
        const file = await this.fileHandle.getFile();
        return file;
      } catch (e) {
        console.warn('[Worker] Error reading OPFS blob:', e);
      }
    }
    if (this.fallbackTarget) {
      return this.fallbackTarget.getBlob();
    }
    return new Blob([], { type: 'video/mp4' });
  }

  async clear() {
    if (this.accessHandle) {
      try { this.accessHandle.close(); } catch (e) {}
      this.accessHandle = null;
    }
    if (this.fallbackTarget) {
      this.fallbackTarget.clear();
      this.fallbackTarget = null;
    }
    this.maxPos = 0;
  }

  async removeTempFile() {
    await this.clear();
    if (this.isOpfs && this.fileHandle) {
      try {
        const root = await navigator.storage.getDirectory();
        await root.removeEntry(this.fileHandle.name);
      } catch (e) {}
      this.fileHandle = null;
      this.isOpfs = false;
    }
  }
}

// Anti-menggantung: batas waktu untuk tahap yang bisa macet (encoder/decoder HP).
function withTimeout<T>(pr: Promise<T> | T, ms: number, label: string): Promise<T> {
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`${label} tidak selesai dalam ${Math.round(ms / 1000)} detik (macet). Coba resolusi 720 / matikan Encoder GPU, lalu ulangi.`)), ms);
    Promise.resolve(pr).then((v) => { clearTimeout(t); res(v as T); }, (e) => { clearTimeout(t); rej(e); });   // pr bisa nilai biasa (mis. getBlob() sinkron di target memori)
  });
}

/**
 * SequentialVideoReader (Pipelined): Decodes video samples ahead-of-time on a background
 * loop into a bounded FIFO buffer, decoupled from the render/encode loop. This prevents
 * decode latency (especially on Windows where decode throughput is more variable) from
 * serializing with per-frame draw+encode work, closing the platform speed gap.
 */
class SequentialVideoReader {
  public input: Input;
  public track: InputVideoTrack;
  public duration: number;
  public lastError: any = null;   // error decode terakhir (supaya video hitam tidak diam-diam)

  private sink: VideoSampleSink | null = null;
  private iterator: AsyncIterableIterator<VideoSample> | null = null;

  private currentSample: VideoSample | null = null;
  private nextSample: VideoSample | null = null;

  private queue: VideoSample[] = [];
  private readonly bufferDepth: number;

  private isDisposed = false;
  private streamToken = 0;          // invalidates stale prefetch loops after a restart
  private prefetchDone = false;     // true when current stream's iterator is exhausted

  private notFullResolver: (() => void) | null = null;
  private notEmptyResolver: (() => void) | null = null;

  // Telemetry: track buffer starvation
  private dequeueCount = 0;
  private starveCount = 0;

  constructor(input: Input, track: InputVideoTrack, duration: number, bufferDepth = 8) {
    this.input = input;
    this.track = track;
    this.duration = duration;
    this.bufferDepth = bufferDepth;
    this.restartStream();
  }

  private restartStream() {
    this.streamToken++;
    const token = this.streamToken;

    this.closeSamples(); // drops currentSample/nextSample AND flushes queued samples
    this.prefetchDone = false;

    this.sink = new VideoSampleSink(this.track);
    this.iterator = this.sink.samples();

    // Wake up anything waiting on the old stream so it doesn't hang forever
    this.wakeNotEmpty();
    this.wakeNotFull();

    // Fire-and-forget background prefetch loop for this stream generation
    void this.runPrefetchLoop(token);
  }

  private async runPrefetchLoop(token: number) {
    try {
      while (!this.isDisposed && token === this.streamToken) {
        // Backpressure: don't decode further ahead than bufferDepth
        if (this.queue.length >= this.bufferDepth) {
          await new Promise<void>((resolve) => { this.notFullResolver = resolve; });
          continue;
        }
        if (token !== this.streamToken || this.isDisposed) break;

        const next = await this.iterator!.next();

        // Stream was restarted/disposed while we were awaiting decode — discard stale sample
        if (token !== this.streamToken || this.isDisposed) {
          if (!next.done && next.value) next.value.close();
          break;
        }

        if (next.done || !next.value) {
          this.prefetchDone = true;
          this.wakeNotEmpty(); // let dequeue() know it should stop waiting (EOF)
          break;
        }

        this.queue.push(next.value);
        this.wakeNotEmpty();
      }
    } catch (err) {
      console.warn('[SequentialVideoReader] Prefetch loop decode error:', err);
      this.lastError = err;
      if (token === this.streamToken) {
        this.prefetchDone = true;
        this.wakeNotEmpty();
      }
    }
  }

  private wakeNotEmpty() {
    if (this.notEmptyResolver) {
      const r = this.notEmptyResolver;
      this.notEmptyResolver = null;
      r();
    }
  }

  private wakeNotFull() {
    if (this.notFullResolver) {
      const r = this.notFullResolver;
      this.notFullResolver = null;
      r();
    }
  }

  /** Pull the next decoded sample from the prefetch buffer, waiting only if it's genuinely empty. */
  private async dequeue(): Promise<VideoSample | null> {
    this.dequeueCount++;
    while (this.queue.length === 0) {
      if (this.prefetchDone || this.isDisposed) return null;
      this.starveCount++;
      await new Promise<void>((resolve) => { this.notEmptyResolver = resolve; });
    }
    const sample = this.queue.shift()!;
    this.wakeNotFull();
    return sample;
  }

  public async getSampleForTime(videoTime: number): Promise<VideoSample | null> {
    if (this.isDisposed) return null;

    // Looped backwards or restarted playback — reset the whole pipeline
    if (this.currentSample && videoTime < this.currentSample.timestamp - 0.5) {
      this.restartStream();
    }

    try {
      if (!this.currentSample) {
        this.currentSample = await this.dequeue();
        if (!this.currentSample) {
          this.restartStream();
          return null;
        }
      }

      if (!this.nextSample) {
        this.nextSample = await this.dequeue(); // null is valid here (near EOF), not an error
      }

      while (this.nextSample && this.nextSample.timestamp <= videoTime) {
        this.currentSample.close();
        this.currentSample = this.nextSample;
        this.nextSample = await this.dequeue();
      }

      return this.currentSample;
    } catch (err) {
      console.warn('[SequentialVideoReader] Stream consume error, resetting stream:', err);
      this.lastError = err;
      this.restartStream();
      return null;
    }
  }

  public closeSamples() {
    if (this.currentSample) {
      try { this.currentSample.close(); } catch (e) {}
      this.currentSample = null;
    }
    if (this.nextSample) {
      try { this.nextSample.close(); } catch (e) {}
      this.nextSample = null;
    }
    // Flush anything sitting in the prefetch buffer too
    for (const s of this.queue) {
      try { s.close(); } catch (e) {}
    }
    this.queue.length = 0;
  }

  public async dispose() {
    this.isDisposed = true;
    this.streamToken++; // invalidate any in-flight prefetch loop
    this.wakeNotEmpty();
    this.wakeNotFull();
    this.closeSamples();
    try {
      if (this.iterator?.return) {
        await this.iterator.return();
      }
    } catch (e) {}
    try {
      await this.input.dispose();
    } catch (e) {}
  }
}

type VideoDecoderItem = SequentialVideoReader;

interface RenderRequest {
  type: 'START_RENDER';
  project: ProjectConfig;
  frequencyFrames?: Uint8Array[];
  flatFrequencyBuffer?: Uint8Array;
  beats?: number[];
  frameDuration?: number;
  audioRawData?: Float32Array[];
  /** false = video tanpa suara; audioRawData tetap dikirim karena dipakai spectrum & beat. */
  encodeAudio?: boolean;
  sampleRate: number;
  videoBlobs?: Record<string, Blob>;
  videoFramesMap?: Record<string, ImageBitmap[]>;
  videoDurationsMap?: Record<string, number>;
  fontBuffers?: Array<{ name: string; buffer: ArrayBuffer }>;
}



// ---------------------------------------------------------------------------------------------
// Pemilihan encoder video yang tahan banting (penting di Android / WebView).
// isConfigSupported() sering bilang "didukung" padahal pembuatan encoder sungguhan gagal belakangan
// ("Encoder creation error"), jadi setiap kandidat diuji dengan benar-benar meng-encode 1 frame.
// Urutan: H.264 (mode yang diminta dulu) -> H.264 (mode lain) -> VP9 (software, ada di semua Chromium/WebView).
// ---------------------------------------------------------------------------------------------
type EncChoice = {
  codec: string;
  mbCodec: 'avc' | 'vp9';
  hw: 'prefer-hardware' | 'prefer-software';
  bitrateMode: 'constant' | 'variable';
  latencyMode: 'realtime' | 'quality';
};

function avcCandidates(width: number, height: number, fps: number): string[] {
  // daftar asli (urutan desktop tidak berubah) + level yang pas dengan resolusi/fps (Android sering menolak level 5.1 / 3.1 yang salah)
  const base = width > 1280 || height > 720
    ? ['avc1.640033', 'avc1.4d002a', 'avc1.42e01f']
    : ['avc1.4d0020', 'avc1.42e01e', 'avc1.64001f'];
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  const mbps = mbs * fps;
  // [kode level, maks MB/frame, maks MB/detik]
  const levels: Array<[number, number, number]> = [
    [0x1f, 3600, 108000], [0x20, 5120, 216000], [0x28, 8192, 245760], [0x29, 8192, 245760], [0x2a, 8704, 522240], [0x32, 22080, 589824], [0x33, 36864, 983040],
  ];
  const ok = levels.filter(([, f, r]) => mbs <= f && mbps <= r).map(([c]) => c);
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  const extra: string[] = [];
  for (const lv of ok.slice(0, 3)) {
    for (const prof of ['640000', '4d0000', '42e000', '420000']) extra.push(`avc1.${prof.slice(0, 4)}${hex(lv)}`);
  }
  return Array.from(new Set([...base, ...extra]));
}

async function probeEncoder(c: EncChoice, width: number, height: number, bitrate: number, fps: number): Promise<{ ok: boolean; err?: string }> {
  let enc: VideoEncoder | null = null;
  let frame: VideoFrame | null = null;
  let cbErr: any = null;
  try {
    enc = new VideoEncoder({ output: () => { /* hasil probe dibuang */ }, error: (er) => { cbErr = er; } });
    enc.configure({
      codec: c.codec, width, height, bitrate, framerate: fps,
      bitrateMode: c.bitrateMode, latencyMode: c.latencyMode, hardwareAcceleration: c.hw,
    } as any);
    frame = new VideoFrame(new Uint8Array(width * height * 4), { format: 'RGBA', codedWidth: width, codedHeight: height, timestamp: 0 });
    enc.encode(frame, { keyFrame: true });
    frame.close(); frame = null;
    await Promise.race([
      enc.flush(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout (encoder tidak merespons)')), 10000)),
    ]);
    if (cbErr) throw cbErr;
    if (enc.state === 'closed') throw new Error('encoder tertutup');
    return { ok: true };
  } catch (er: any) {
    return { ok: false, err: String((cbErr && (cbErr.message || cbErr)) || er?.message || er) };
  } finally {
    try { frame?.close(); } catch { /* sudah ditutup */ }
    try { if (enc && enc.state !== 'closed') enc.close(); } catch { /* sudah ditutup */ }
    await new Promise((r) => setTimeout(r, 40));   // beri waktu MediaCodec melepas encoder sebelum yang asli dibuat
  }
}

async function pickEncoder(width: number, height: number, bitrate: number, fps: number, hwWanted: boolean, wantCbr: boolean): Promise<{ choice: EncChoice; tried: string[] }> {
  const tried: string[] = [];
  const hwOrder: Array<'prefer-hardware' | 'prefer-software'> = hwWanted ? ['prefer-hardware', 'prefer-software'] : ['prefer-software', 'prefer-hardware'];
  const brModes: Array<'constant' | 'variable'> = wantCbr ? ['constant', 'variable'] : ['variable', 'constant'];
  const lats: Array<'realtime' | 'quality'> = ['realtime', 'quality'];
  const t0 = performance.now();
  const support = async (c: EncChoice) => {
    try {
      if (typeof (VideoEncoder as any).isConfigSupported !== 'function') return true;
      const r: any = await Promise.race([
        (VideoEncoder as any).isConfigSupported({ codec: c.codec, width, height, bitrate, framerate: fps, bitrateMode: c.bitrateMode, latencyMode: c.latencyMode, hardwareAcceleration: c.hw }),
        new Promise((res) => setTimeout(() => res(null), 4000)),   // di beberapa WebView isConfigSupported bisa menggantung selamanya
      ]);
      return !!(r && r.supported);
    } catch { return false; }
  };
  const attempt = async (c: EncChoice): Promise<boolean> => {
    if (performance.now() - t0 > 30000) return false;   // batas total supaya tidak menunggu lama
    if (!(await support(c))) return false;
    self.postMessage({ type: 'STATUS', text: `Menguji encoder ${c.codec} ${c.hw === 'prefer-hardware' ? 'HW' : 'SW'}…` });
    const r = await probeEncoder(c, width, height, bitrate, fps);
    if (!r.ok) tried.push(`${c.codec}/${c.hw === 'prefer-hardware' ? 'hw' : 'sw'}/${c.bitrateMode === 'constant' ? 'cbr' : 'vbr'}: ${r.err}`);
    return r.ok;
  };
  for (const hw of hwOrder) for (const codec of avcCandidates(width, height, fps)) for (const bitrateMode of brModes) for (const latencyMode of lats) {
    const c: EncChoice = { codec, mbCodec: 'avc', hw, bitrateMode, latencyMode };
    if (await attempt(c)) return { choice: c, tried };
  }
  // cadangan: VP9 software (WebView Android biasanya tidak punya encoder H.264 yang bisa dipakai)
  const vp9 = width > 1280 || height > 720 ? 'vp09.00.41.08' : 'vp09.00.31.08';
  for (const bitrateMode of brModes) for (const latencyMode of lats) {
    const c: EncChoice = { codec: vp9, mbCodec: 'vp9', hw: 'prefer-software', bitrateMode, latencyMode };
    if (await attempt(c)) return { choice: c, tried };
  }
  throw new Error(`Encoder video tidak bisa dibuat di perangkat ini untuk ${width}x${height} @${fps}fps. Coba resolusi 720 (atau tutup aplikasi lain lalu ulangi). Rincian: ${tried.slice(0, 4).join(' | ') || 'tidak ada konfigurasi yang didukung'}`);
}

let cancelRequested = false;

self.onmessage = async (e: MessageEvent<RenderRequest | { type: 'CANCEL' }>) => {
  if (e.data.type === 'CANCEL') {
    // Dulu hanya membalas CANCELLED tanpa menghentikan apa pun; kini loop render memeriksa flag ini tiap frame.
    cancelRequested = true;
    self.postMessage({ type: 'CANCELLED' });
    return;
  }

  if (e.data.type === 'START_RENDER') {
    cancelRequested = false;
    const { 
      project, 
      frequencyFrames: passedFrequencyFrames, 
      flatFrequencyBuffer,
      beats = [], 
      frameDuration = 512 / 44100, 
      sampleRate, 
      videoBlobs = {},
      videoFramesMap = {}, 
      videoDurationsMap = {}, 
      fontBuffers = []
    } = e.data;
    const { width, height, fps, videoBitrate, exportRange } = project.exportSettings;
    const maxDuration = project.audio.duration || 10;
    const isRangeEnabled = Boolean(
      exportRange?.enabled && 
      typeof exportRange.startTime === 'number' && 
      typeof exportRange.endTime === 'number' && 
      exportRange.endTime > exportRange.startTime
    );
    const renderStart = isRangeEnabled ? Math.max(0, exportRange!.startTime) : 0;
    const renderEnd = isRangeEnabled ? Math.min(exportRange!.endTime, maxDuration) : maxDuration;
    const renderDuration = Math.max(0.1, renderEnd - renderStart);
    const totalFrames = Math.floor(renderDuration * fps);

    // Fast zero-allocation unpack of frequency frames if flat buffer was transferred
    let frequencyFrames: Uint8Array[];
    if (flatFrequencyBuffer && flatFrequencyBuffer.byteLength > 0) {
      const visualBins = 128;
      const totalFreqFrames = Math.floor(flatFrequencyBuffer.byteLength / visualBins);
      frequencyFrames = new Array(totalFreqFrames);
      for (let i = 0; i < totalFreqFrames; i++) {
        frequencyFrames[i] = flatFrequencyBuffer.subarray(i * visualBins, (i + 1) * visualBins);
      }
    } else {
      frequencyFrames = passedFrequencyFrames || [];
    }

    // Register custom fonts in Web Worker context if provided
    if (fontBuffers.length > 0 && typeof (self as any).FontFace !== 'undefined') {
      for (const fb of fontBuffers) {
        try {
          const fontFace = new (self as any).FontFace(fb.name, fb.buffer);
          await fontFace.load();
          (self as any).fonts.add(fontFace);
          console.log(`[Worker] Loaded custom font: ${fb.name}`);
        } catch (fErr) {
          console.warn(`[Worker] Could not register custom font ${fb.name}:`, fErr);
        }
      }
    }

    // Hardware-accelerated OffscreenCanvas
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false });   // tanpa 'desynchronized': render offline tidak butuh latensi rendah, dan mode itu bisa membuat frame sobek di beberapa GPU
    if (!ctx) {
      self.postMessage({ type: 'ERROR', message: 'Failed to get OffscreenCanvas 2D context' });
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = (project as any).fastDraw ? 'low' : 'high';

    // 1. Dynamic Bitmap Pool for Background (Anti-Crash for 260+ / 1000+ images)
    const bgItems = project.background?.items || [];
    const bgBitmapPool = new DynamicBitmapPool(bgItems, width, height);
    if (bgItems[0]) await bgBitmapPool.get(bgItems[0].id);
    if (bgItems[1]) await bgBitmapPool.get(bgItems[1].id);
    const overlayBitmaps = await preloadBitmaps(project.overlays?.images);

    // 1b. Initialize On-Demand Video Decoders via Mediabunny (Stream decoding without memory footprint)
    const videoDecoders = new Map<string, VideoDecoderItem>();
    for (const [id, blob] of Object.entries(videoBlobs)) {
      try {
        const input = new Input({
          source: new BlobSource(blob),
          formats: ALL_FORMATS,
        });
        const track = await input.getPrimaryVideoTrack();
        if (!track) {
          throw new Error('Tidak ditemukan video track pada file.');
        }
        const canDecode = await track.canDecode();
        if (!canDecode) {
          self.postMessage({
            type: 'WARNING',
            message: `Video (${id}) memiliki format/codec yang tidak didukung decoder perangkat keras/browser ini. Solusi: Gunakan video dengan format MP4 (H.264 / AVC).`,
          });
          await input.dispose();
          continue;
        }
        const trackDur = (await track.computeDuration()) || (await input.computeDuration()) || 10;
        const reader = new SequentialVideoReader(input, track, trackDur);
        // Uji nyata: ambil frame pertama. Bila decoder HP gagal, jangan lanjut diam-diam jadi video hitam.
        const first = await withTimeout(reader.getSampleForTime(0), 20000, 'Decode frame pertama video');
        if (!first) {
          throw new Error('Frame pertama tidak bisa di-decode' + (reader.lastError ? ': ' + (reader.lastError.message || reader.lastError) : ''));
        }
        videoDecoders.set(id, reader);
        console.log(`[Worker] Sequential video decoder initialized for ${id}: dur=${trackDur.toFixed(1)}s, codec=${track.codec}`);
      } catch (vidErr: any) {
        console.warn(`[Worker] Failed to create VideoDecoder for ${id}:`, vidErr);
        self.postMessage({
          type: 'WARNING',
          message: `Gagal membaca video (${id}): ${vidErr.message || 'File mungkin korup'}. Solusi: Pastikan format video adalah MP4 standard atau coba encode ulang.`,
        });
      }
    }

    if (Object.keys(videoBlobs).length > 0 && videoDecoders.size === 0) {
      throw new Error('Semua video sumber gagal dibaca/di-decode di perangkat ini, jadi hasilnya akan hitam. Pakai video MP4 H.264 (AVC), resolusi lebih kecil (mis. 720p), lalu ulangi.');
    }

    // 2. Initialize Render Engines & Prepare Static Offscreen Text Cache
    const particleList: any[] = (project.overlays as any).particles || (project.overlays.particle ? [project.overlays.particle] : []);
    const particleSystems = particleList.map(() => new ParticleSystem(width, height));
    const spectrum = new SpectrumRenderer();
    if (project.overlays?.texts && typeof textOverlayManager.prepareCache === 'function') {
      textOverlayManager.prepareCache(width, height, project.overlays.texts);
    }

    // Setup Mediabunny Output & Tracks (using ElasticBlockTarget in-memory block paging).
    // Zero disk writes to Drive C, zero hidden cache, and zero duplicate temp files!
    // Pilih encoder yang benar-benar bisa dibuat di perangkat ini (diuji dengan meng-encode 1 frame).
    const hwWanted = Boolean((project.exportSettings as any).hwEncode);
    const wantCbr = project.exportSettings.bitrateMode === 'constant';
    self.postMessage({ type: 'STATUS', text: 'Memilih encoder video…' });
    const picked = await pickEncoder(width, height, videoBitrate || (width <= 1280 ? 8_000_000 : 14_000_000), fps, hwWanted, wantCbr);
    const enc = picked.choice;
    self.postMessage({ type: 'STATUS', text: `Encoder: ${enc.mbCodec === 'avc' ? 'H.264' : 'VP9'} ${enc.hw === 'prefer-hardware' ? 'HW' : 'SW'} · memulai render…` });
    if (enc.mbCodec !== 'avc') self.postMessage({ type: 'WARNING', message: 'Encoder H.264 tidak tersedia di perangkat ini; video dibuat dengan VP9 (tetap .mp4).' });

    const target = new ElasticBlockTarget();
    const output = new Output({
      target,
      format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    });

    const videoSource = new EncodedVideoPacketSource(enc.mbCodec);
    output.addVideoTrack(videoSource);

    const hasAudio = Boolean(e.data.audioRawData && e.data.audioRawData.length > 0 && e.data.encodeAudio !== false);
    let audioSource: AudioSampleSource | null = null;
    if (hasAudio) {
      audioSource = new AudioSampleSource({
        codec: 'aac',
        bitrate: project.exportSettings.audioBitrate || 192_000,
      });
      output.addAudioTrack(audioSource);
    }

    await output.start();

    let encoderError: any = null;
    let encodedVideoPacketsCount = 0;
    let queueDrainResolver: (() => void) | null = null;

    // WebCodecs VideoEncoder with Hardware Acceleration & low-latency mode
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        try {
          const packet = EncodedPacket.fromEncodedChunk(chunk);
          const addPromise = videoSource.add(packet, meta);
          if (addPromise && typeof addPromise.catch === 'function') {
            addPromise.catch((err) => {
              encoderError = err;
            });
          }
          encodedVideoPacketsCount++;
        } catch (err) {
          encoderError = err;
        }
      },
      error: (e) => {
        encoderError = e;
        // Bangunkan loop yang menunggu antrean encoder; encoder yang error tidak akan pernah memicu ondequeue lagi (dulu: render menggantung selamanya).
        if (queueDrainResolver) { const r = queueDrainResolver; queueDrainResolver = null; r(); }
      },
    });

    const defaultBitrate = width <= 1280 ? 8_000_000 : 14_000_000;
    const isMac = typeof navigator !== 'undefined' && /Macintosh|Mac OS X|iPhone|iPad/i.test(navigator.userAgent || '');

    // WebCodecs VideoEncoder: Set latencyMode to 'quality' on ALL platforms (Mac & Windows).
    // CRITICAL: On Windows Media Foundation, 'realtime' clamps encoder pacing to display refresh rate (60 FPS).
    // Using 'quality' enables full unconstrained offline hardware transcode speed (7x-12x+).
    // Simple CBR/VBR like v4.3.39 (hardware encoder)
    videoEncoder.configure({
      codec: enc.codec,
      width,
      height,
      bitrate: videoBitrate || defaultBitrate,
      bitrateMode: enc.bitrateMode,
      framerate: fps,
      hardwareAcceleration: enc.hw,
      latencyMode: enc.latencyMode,
    } as any);
    console.log(`[Encoder] ${enc.codec} ${enc.hw === 'prefer-hardware' ? 'HW' : 'SW'} ${enc.bitrateMode === 'constant' ? 'CBR' : 'VBR'} ${enc.latencyMode} bitrate=${((videoBitrate || defaultBitrate)/1_000_000).toFixed(1)}Mbps`);

    // Setup zero-latency ondequeue backpressure to prevent VRAM overflow while keeping pipeline saturated
    videoEncoder.ondequeue = () => {
      const threshold = isMac ? 6 : 4;
      if (queueDrainResolver && videoEncoder.encodeQueueSize <= threshold) {
        const resolve = queueDrainResolver;
        queueDrainResolver = null;
        resolve();
      }
    };

    // Start concurrent audio encoding in background while video frames render
    // Since audioRawData is already available, AAC compression runs concurrently without blocking video loop
    let audioEncodingPromise: Promise<void> | null = null;
    let audioError: any = null;
    if (hasAudio && audioSource && e.data.audioRawData) {
      let channelsToEncode = e.data.audioRawData;
      if (isRangeEnabled) {
        const sr = sampleRate || 44100;
        const startSample = Math.floor(renderStart * sr);
        const endSample = Math.min(channelsToEncode[0].length, Math.floor(renderEnd * sr));
        if (startSample > 0 || endSample < channelsToEncode[0].length) {
          channelsToEncode = channelsToEncode.map((ch) => ch.subarray(startSample, endSample));
        }
      }
      audioEncodingPromise = encodeAudioTrack(
        audioSource,
        channelsToEncode,
        sampleRate || 44100
      );
      audioEncodingPromise.catch((err) => { audioError = err; });   // loop render memeriksa ini tiap frame, jadi tidak membuang waktu merender video tanpa audio
    }

    const fallbackFreq = new Uint8Array(128);

    // Analisis audio langsung di dalam loop render (tanpa fase analisis terpisah): spectrum + beat dihitung per frame.
    // Hanya dipakai bila pemanggil tidak mengirim hasil analisis jadi (flatFrequencyBuffer).
    const rawForAnalysis = e.data.audioRawData;
    const live: LiveAnalyzer | null = (!(flatFrequencyBuffer && flatFrequencyBuffer.byteLength > 0) && rawForAnalysis && rawForAnalysis.length > 0 && rawForAnalysis[0].length > 0)
      ? new LiveAnalyzer(rawForAnalysis[0], rawForAnalysis[1] || null, sampleRate || 44100, fps, renderStart, 1.2)
      : null;
    const beatList: number[] = live ? live.beats : beats;
    const totalBgItems = bgItems.length;
    const bgBrightness = project.background?.brightness ?? 1.0;

    // Start instantaneous sliding window timer for accurate realtime FPS telemetry
    const renderStartTime = performance.now();
    let windowStartTime = renderStartTime;
    let windowStartFrame = 0;

    let perfBg = 0, perfFx = 0, perfEnc = 0, perfN = 0;   // rata-rata ms per frame: latar+overlay | efek | encode (untuk diagnosa kecepatan)
    let beatCursor = 0;
    if (isRangeEnabled && beatList.length > 0) {
      while (beatCursor + 1 < beatList.length && beatList[beatCursor + 1] <= renderStart) {
        beatCursor++;
      }
    }

    try {
      for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
        if (encoderError) throw encoderError;
        if (audioError) throw audioError;
        if (cancelRequested) throw new Error('Dibatalkan');

        const _t0 = performance.now();
        const outputTime = frameIdx / fps;
        const currentTime = renderStart + outputTime;
        const timestampMicroseconds = Math.round(outputTime * 1_000_000);
        const kfInterval = project.exportSettings.keyframeIntervalSeconds || 2;
        const isKeyFrame = frameIdx % Math.round(fps * kfInterval) === 0;

        // 1. Determine Beat Hit (O(1) cursor with smooth exponential decay and clean resting clamp)
        const analysisK = Math.round(currentTime * fps);
        if (live) live.ensure(analysisK);   // FFT + beat sampai frame ini (+ intipan ke depan), dihitung tepat saat dibutuhkan
        let rawBeatFactor = 1.0;
        if (beatList.length > 0) {
          while (beatCursor + 1 < beatList.length && beatList[beatCursor + 1] <= currentTime + 0.02) {
            beatCursor++;
          }
          const deltaT = currentTime - beatList[beatCursor];
          if (deltaT >= 0 && deltaT < 0.32) {
            const energy = Math.exp(-deltaT / 0.16);
            if (energy > 0.01) {
              rawBeatFactor = 1.0 + energy * 0.25;
            }
          }
        } else if (!live) {
          const beatInterval = 0.5;
          const phase = currentTime % beatInterval;
          if (phase < 0.32) {
            const energy = Math.exp(-phase / 0.16);
            if (energy > 0.01) {
              rawBeatFactor = 1.0 + energy * 0.25;
            }
          }
        }

        // 2. Frequency Data for Spectrum (Direct zero-cost read of pre-smoothed frames)
        let currentFreq: Uint8Array;
        if (live) {
          currentFreq = live.getFreq(analysisK);
        } else if (frequencyFrames.length > 0) {
          const fIdx = Math.min(
            frequencyFrames.length - 1,
            Math.floor(currentTime / frameDuration)
          );
          currentFreq = frequencyFrames[fIdx] || fallbackFreq;
        } else {
          currentFreq = fallbackFreq;
        }

        // 3. Render Background (Image or Video)
        ctx.fillStyle = '#0a0a0c';
        ctx.fillRect(0, 0, width, height);

        // Mirror otomatis backdrop (hanya latar yang dibalik; overlay/teks/efek tidak): off | immediate | after-minutes | alternating
        const bgMir: any = (project.background as any)?.mirror;
        let bgFlip = false;
        if (bgMir && bgMir.mode && bgMir.mode !== 'off') {
          if (bgMir.mode === 'immediate') bgFlip = true;
          else if (bgMir.mode === 'after-minutes') bgFlip = currentTime >= (bgMir.min ?? 1) * 60;
          else if (bgMir.mode === 'alternating') bgFlip = Math.floor(currentTime / Math.max(1, bgMir.iv ?? 30)) % 2 === 1;
        }
        ctx.save();
        if (bgFlip) { ctx.translate(width, 0); ctx.scale(-1, 1); }
        await drawBackground(
          ctx,
          width,
          height,
          project.background,
          bgItems,
          currentTime,
          rawBeatFactor,
          bgBitmapPool,
          videoFramesMap,
          videoDurationsMap,
          videoDecoders
        );
        ctx.restore();

        // 4. Render Video Overlays
        await drawVideoOverlays(
          ctx,
          width,
          height,
          project.overlays?.videos,
          currentTime,
          rawBeatFactor,
          videoFramesMap,
          videoDurationsMap,
          videoDecoders
        );

        // 5. Render Image Overlays
        drawImageOverlays(
          ctx,
          width,
          height,
          project.overlays?.images,
          currentTime,
          rawBeatFactor,
          overlayBitmaps
        );

        // 5. Render Text Overlays
        if (project.overlays?.texts && project.overlays.texts.length > 0) {
          textOverlayManager.render(
            ctx,
            width,
            height,
            project.overlays.texts,
            currentTime,
            rawBeatFactor
          );
        }

        const _t1 = performance.now();
        // 6. Render Layers (Particles, Spectrum)
        // Mesin particles bergerak 60 langkah/dtk (sama dengan preview); video 30 fps -> 2 langkah per frame supaya
        // kecepatan hasil render = kecepatan di preview. Area layer memotong particles (config.area).
        setParticleClock(currentTime);
        const pSteps = Math.max(1, Math.round(PARTICLE_STEP_HZ / fps));
        for (let pIdx = 0; pIdx < particleSystems.length; pIdx++) {
          particleSystems[pIdx].updateAndRender(ctx, particleList[pIdx], rawBeatFactor, true, currentFreq, pSteps);
        }
        if (project.overlays.spectrums && project.overlays.spectrums.length > 0) {
          for (let sIdx = 0; sIdx < project.overlays.spectrums.length; sIdx++) {
            spectrum.render(ctx, width, height, project.overlays.spectrums[sIdx], currentFreq, rawBeatFactor, currentTime);
          }
        } else if (project.overlays.spectrum) {
          spectrum.render(ctx, width, height, project.overlays.spectrum, currentFreq, rawBeatFactor, currentTime);
        }
        const _t2 = performance.now();
        if (frameIdx % 30 === 0) {
          for (const [vid, dec] of videoDecoders) {
            if (dec.lastError) throw new Error(`Decoder video gagal di tengah render (${vid}): ${dec.lastError.message || dec.lastError}. Coba video MP4 H.264 dengan resolusi lebih kecil.`);
          }
        }
        // 7. Create VideoFrame from OffscreenCanvas
        const frame = new VideoFrame(canvas, {
          timestamp: timestampMicroseconds,
          duration: Math.round((1 / fps) * 1_000_000),
        });


        // 8. Platform-optimized GPU Queue Backpressure
        // VideoToolbox on Apple Silicon reaches peak 7x-9x+ efficiency with a 16-frame depth
        // Windows iGPU/dGPU is set to 12 frames for smooth unconstrained throughput without VRAM spikes
        const maxQueue = isMac ? 16 : 12;
        if (videoEncoder.encodeQueueSize >= maxQueue) {
          // Tunggu antrean encoder berkurang. Dicek ulang tiap 100 ms (event 'dequeue' bisa tidak datang di Android) dan
          // bila encoder tidak bergerak 20 detik -> error jelas, bukan menggantung selamanya.
          const waitStart = performance.now();
          while (videoEncoder.encodeQueueSize >= maxQueue && !encoderError && !cancelRequested && videoEncoder.state !== 'closed') {
            await new Promise<void>((resolve) => { queueDrainResolver = resolve; setTimeout(resolve, 8); });
            if (performance.now() - waitStart > 20000) {
              frame.close();
              throw new Error(`Encoder video macet (antrean ${videoEncoder.encodeQueueSize} frame tidak berkurang 20 detik). Coba matikan "Encoder GPU" atau pakai resolusi 720.`);
            }
          }
        }
        if (encoderError || cancelRequested || videoEncoder.state === 'closed') {
          frame.close();
          if (cancelRequested) throw new Error('Dibatalkan');
          throw encoderError || new Error('Video encoder berhenti tiba-tiba.');
        }

        videoEncoder.encode(frame, { keyFrame: isKeyFrame });
        frame.close();
        { const _t3 = performance.now(); perfBg += _t1 - _t0; perfFx += _t2 - _t1; perfEnc += _t3 - _t2; perfN++; }

        // 9. Post Instant Sliding-Window Progress Telemetry (Real-time FPS & Accurate Multiplier)
        if (frameIdx % 15 === 0 || frameIdx === totalFrames - 1 || performance.now() - windowStartTime > 1000) {
          const now = performance.now();
          const windowElapsedSec = (now - windowStartTime) / 1000;
          const framesInWindow = frameIdx - windowStartFrame + 1;

          let currentFPS = windowElapsedSec > 0.05 ? framesInWindow / windowElapsedSec : 150;
          currentFPS = Math.min(800, Math.max(0.1, currentFPS));

          windowStartTime = now;
          windowStartFrame = frameIdx + 1;

          const remainingFrames = totalFrames - (frameIdx + 1);
          const etaSeconds = currentFPS > 0 ? Math.max(0, Math.round(remainingFrames / currentFPS)) : 0;
          const speedMultiplier = Number((currentFPS / fps).toFixed(2));

          self.postMessage({
            type: 'PROGRESS',
            progress: (frameIdx + 1) / totalFrames,
            frame: frameIdx + 1,
            totalFrames,
            currentFPS: Math.round(currentFPS),
            speedMultiplier,
            enc: `${enc.mbCodec === 'avc' ? 'H.264' : 'VP9'} ${enc.hw === 'prefer-hardware' ? 'HW' : 'SW'}`,
            perf: perfN ? `latar ${(perfBg / perfN).toFixed(0)} · efek ${(perfFx / perfN).toFixed(0)} · encode ${(perfEnc / perfN).toFixed(0)} ms/frame` : '',
            fpsNow: Number(currentFPS.toFixed(1)),
            etaSeconds,
          });
          perfBg = 0; perfFx = 0; perfEnc = 0; perfN = 0;
        }
      }

      await withTimeout(videoEncoder.flush(), 90000, 'Penutupan encoder video');
      videoEncoder.close();
      videoSource.close();

      // Ensure concurrent audio track encoding has finished
      if (audioEncodingPromise) {
        await withTimeout(audioEncodingPromise, 90000, 'Encode audio');
      }

      if (encoderError) {
        throw encoderError;
      }

      if (encodedVideoPacketsCount === 0) {
        throw new Error('Video encoder tidak menghasilkan frame paket. Pastikan resolusi dan durasi audio valid.');
      }

      self.postMessage({
        type: 'STAGE_CHANGE',
        stage: 'finalizing',
      });

      // Finalize Mediabunny Output
      await withTimeout(output.finalize(), 120000, 'Penyelesaian file MP4');

      // Free Bitmaps, Decoders & Caches immediately to release RAM
      bgBitmapPool.dispose();
      overlayBitmaps.forEach((bmp) => bmp.close());
      overlayBitmaps.clear();
      if (videoFramesMap) {
        Object.values(videoFramesMap).forEach((frames) => {
          frames.forEach((bmp) => { try { bmp.close(); } catch (e) {} });
        });
      }
      for (const dec of videoDecoders.values()) {
        try { await dec.dispose(); } catch (e) {}
      }
      videoDecoders.clear();
      textOverlayManager?.clearCache?.();

      const blob = await withTimeout(target.getBlob(), 120000, 'Pembacaan file hasil');
      await target.clear();

      if (!blob || blob.size === 0) {
        throw new Error('Gagal menghasilkan video output dari Mediabunny');
      }

      self.postMessage({
        type: 'COMPLETE',
        blob,
      });

    } catch (err: any) {
      try {
        videoEncoder.close();
      } catch (e) {}
      bgBitmapPool?.dispose?.();
      overlayBitmaps.forEach((bmp) => bmp.close());
      overlayBitmaps.clear();
      if (videoFramesMap) {
        Object.values(videoFramesMap).forEach((frames) => {
          frames.forEach((bmp) => { try { bmp.close(); } catch (e) {} });
        });
      }
      for (const dec of videoDecoders.values()) {
        try { await dec.dispose(); } catch (e) {}
      }
      videoDecoders.clear();
      textOverlayManager?.clearCache?.();
      target.clear();

      self.postMessage({
        type: 'ERROR',
        message: err.message || 'Unknown render error occurred',
      });
    }
  }
};

/**
 * DynamicBitmapPool: Sliding-window bitmap cache with eager prefetching & pruning.
 * Guarantees zero out-of-memory crashes for 260+ or 1,000+ slideshow images while
 * keeping hardware texture decode latency at 0ms.
 */
class DynamicBitmapPool {
  private cache = new Map<string, ImageBitmap>();
  private itemsMap = new Map<string, BackgroundItem>();
  private pendingPromises = new Map<string, Promise<ImageBitmap | null>>();

  constructor(items: BackgroundItem[], private canvasW = 0, private canvasH = 0) {
    for (const item of items) {
      this.itemsMap.set(item.id, item);
    }
  }

  async get(id: string): Promise<ImageBitmap | null> {
    if (this.cache.has(id)) {
      return this.cache.get(id)!;
    }
    const item = this.itemsMap.get(id);
    if (!item || (!item.url && !(item as any).blob)) return null;

    if (this.pendingPromises.has(id)) {
      return await this.pendingPromises.get(id)!;
    }

    const p = this.loadOne(item);
    this.pendingPromises.set(id, p);
    const res = await p;
    this.pendingPromises.delete(id);
    if (res) {
      this.cache.set(id, res);
    }
    return res;
  }

  private async loadOne(item: BackgroundItem): Promise<ImageBitmap | null> {
    try {
      const blob: Blob = (item as any).blob || await (await fetch(item.url)).blob();
      const full = await createImageBitmap(blob);
      let sx = 0, sy = 0, sw = full.width, sh = full.height;
      if (item.crop && item.crop.width > 0 && item.crop.height > 0) {
        sx = Math.max(0, Math.round(item.crop.x * full.width));
        sy = Math.max(0, Math.round(item.crop.y * full.height));
        sw = Math.min(full.width - sx, Math.round(item.crop.width * full.width));
        sh = Math.min(full.height - sy, Math.round(item.crop.height * full.height));
      }
      // Latar digambar dengan rumus cover/contain yang hanya bergantung pada RASIO gambar, jadi aman diperkecil SEKALI di awal.
      // Kerapatan piksel dijaga 2x kebutuhan canvas (zoom + beat terbesar ≈ 1.7x), jadi hasil tetap tajam & sama; yang hilang hanya
      // beban memperkecil foto 12 MP di setiap frame (sangat berat di CPU HP).
      let rw = sw, rh = sh;
      if (this.canvasW > 0 && this.canvasH > 0) {
        const cover = Math.max(this.canvasW / sw, this.canvasH / sh);
        const k = Math.min(1, cover * 2);
        if (k < 0.98) { rw = Math.max(1, Math.round(sw * k)); rh = Math.max(1, Math.round(sh * k)); }
      }
      let bmp: ImageBitmap;
      if (rw !== sw || rh !== sh || sx !== 0 || sy !== 0 || sw !== full.width || sh !== full.height) {
        bmp = await createImageBitmap(full, sx, sy, sw, sh, { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'high' });
        full.close();
      } else {
        bmp = full;
      }
      return bmp;
    } catch (e) {
      console.warn('Failed to load image bitmap in worker:', item.name, e);
      return null;
    }
  }

  prefetch(ids: string[]) {
    for (const id of ids) {
      if (id && !this.cache.has(id) && !this.pendingPromises.has(id)) {
        this.get(id).catch(() => {});
      }
    }
  }

  prune(keepIds: Set<string>) {
    if (this.cache.size <= 12) return;
    for (const [id, bmp] of this.cache.entries()) {
      if (!keepIds.has(id)) {
        bmp.close();
        this.cache.delete(id);
      }
    }
  }

  dispose() {
    for (const bmp of this.cache.values()) {
      try { bmp.close(); } catch (e) {}
    }
    this.cache.clear();
  }
}

/**
 * Preload background & overlay images as ImageBitmaps in Web Worker (Zero-copy hardware textures)
 * If crop is specified, crops one-time during ImageBitmap creation so frame render loops do zero crop math!
 */
async function preloadBitmaps(
  items: Array<{ id: string; type?: string; url?: string; crop?: import('../../lib/types/project').CropRect }> | undefined
): Promise<Map<string, ImageBitmap>> {
  const map = new Map<string, ImageBitmap>();
  if (!items) return map;

  for (const item of items) {
    if ((!item.type || item.type === 'image') && item.url) {
      try {
        const resp = await fetch(item.url);
        const blob = await resp.blob();

        let bmp: ImageBitmap;
        if (item.crop && item.crop.width > 0 && item.crop.height > 0) {
          // Pre-decode full bitmap to get natural dimensions, then crop one-time
          const fullBmp = await createImageBitmap(blob);
          const fullW = fullBmp.width;
          const fullH = fullBmp.height;
          const sx = Math.max(0, Math.round(item.crop.x * fullW));
          const sy = Math.max(0, Math.round(item.crop.y * fullH));
          const sw = Math.min(fullW - sx, Math.round(item.crop.width * fullW));
          const sh = Math.min(fullH - sy, Math.round(item.crop.height * fullH));
          bmp = await createImageBitmap(fullBmp, sx, sy, sw, sh, { resizeQuality: 'high' });
          fullBmp.close();
        } else {
          bmp = await createImageBitmap(blob, { resizeQuality: 'high' });
        }
        map.set(item.id, bmp);
      } catch (err) {
        console.warn('Could not load image bitmap in worker:', err);
      }
    }
  }
  return map;
}

/**
 * Encodes audio PCM channels to AAC format via Mediabunny AAC Encoder
 */
async function encodeAudioTrack(
  audioSource: AudioSampleSource,
  channels: Float32Array[],
  sampleRate: number
): Promise<void> {
  try {
    const numChannels = channels.length;
    const totalAudioSamples = channels[0].length;
    console.log(`Encoding audio track: ${numChannels}ch, ${totalAudioSamples} samples, ${sampleRate}Hz, ${(totalAudioSamples / sampleRate).toFixed(1)}s`);
    // 16384 samples (~370ms per buffer) drastically cuts async Promise & memory loop overhead from 10k loops to <1k loops
    const chunkSize = 16384;

    let sampleOffset = 0;
    while (sampleOffset < totalAudioSamples) {
      const count = Math.min(chunkSize, totalAudioSamples - sampleOffset);
      const planarBuffer = new Float32Array(count * numChannels);
      for (let ch = 0; ch < numChannels; ch++) {
        planarBuffer.set(channels[ch].subarray(sampleOffset, sampleOffset + count), ch * count);
      }

      const sample = new AudioSample({
        data: planarBuffer,
        format: 'f32-planar',
        sampleRate,
        numberOfChannels: numChannels,
        timestamp: sampleOffset / sampleRate,
      });

      await audioSource.add(sample);
      sample.close();
      sampleOffset += count;
    }

    audioSource.close();
    console.log('Audio track encoded successfully via @mediabunny/aac-encoder!');
  } catch (audioErr: any) {
    console.error('Audio encoding failed:', audioErr);
    // Dulu error ditelan: video selesai tanpa suara / file tidak tertutup rapi. Kini render dihentikan dengan pesan jelas.
    throw new Error(`Gagal meng-encode audio: ${audioErr?.message || audioErr}`);
  }
}

let workerChromaCanvas: OffscreenCanvas | null = null;
let workerChromaCtx: OffscreenCanvasRenderingContext2D | null = null;

function renderWorkerChromaKey(
  targetCtx: OffscreenCanvasRenderingContext2D,
  source: CanvasImageSource,
  drawW: number,
  drawH: number,
  chroma: { color: string; similarity: number; smoothness: number },
  src?: { sx: number; sy: number; sw: number; sh: number }
) {
  const w = Math.round(drawW);
  const h = Math.round(drawH);
  if (w <= 0 || h <= 0) return;

  // Allocate canvas with headroom to prevent continuous GC churn when scaling
  if (!workerChromaCanvas || workerChromaCanvas.width < w || workerChromaCanvas.height < h) {
    const targetW = Math.max(w, workerChromaCanvas ? workerChromaCanvas.width : 512);
    const targetH = Math.max(h, workerChromaCanvas ? workerChromaCanvas.height : 512);
    workerChromaCanvas = new OffscreenCanvas(targetW, targetH);
    workerChromaCtx = workerChromaCanvas.getContext('2d', { willReadFrequently: true }) as any;
  }
  if (!workerChromaCtx) return;

  workerChromaCtx.clearRect(0, 0, w, h);
  if (src) workerChromaCtx.drawImage(source, src.sx, src.sy, src.sw, src.sh, 0, 0, w, h);
  else workerChromaCtx.drawImage(source, 0, 0, w, h);
  const imgData = workerChromaCtx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Dulu `parseInt(...) || 255` untuk hijau: kunci biru (#0000ff) / merah (#ff0000) / hitam salah terbaca G=255.
  let hex = String(chroma.color || '').replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  const rgbN = /^[0-9a-f]{6}$/i.test(hex) ? parseInt(hex, 16) : 0x00ff00;   // tidak valid -> hijau (default green screen)
  const targetR = (rgbN >> 16) & 255;
  const targetG = (rgbN >> 8) & 255;
  const targetB = rgbN & 255;

  // Toleransi & kehalusan = pecahan jarak RGB maksimum (255·√3), sama dengan colorkey ffmpeg yang dulu dipakai
  // (dulu ×255 saja -> 30% hanya setara ±17%, jauh lebih lemah dari setelan).
  const MAXD = 255 * Math.sqrt(3);
  const simThreshold = (chroma.similarity ?? 0.3) * MAXD;
  const smooth = Math.max(1e-6, (chroma.smoothness ?? 0.1) * MAXD);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const diff = Math.sqrt((r - targetR) ** 2 + (g - targetG) ** 2 + (b - targetB) ** 2);

    if (diff < simThreshold) {
      data[i + 3] = 0;
    } else if (diff < simThreshold + smooth) {
      data[i + 3] = Math.round(((diff - simThreshold) / smooth) * 255);
    }
  }

  workerChromaCtx.putImageData(imgData, 0, 0);
  targetCtx.drawImage(workerChromaCanvas, 0, 0, w, h, -drawW / 2, -drawH / 2, drawW, drawH);
}

/**
 * Draws background image or video (using on-demand WebCodecs decoding via videoDecoders or dynamic bitmap pool)
 */
async function drawBackground(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  bgConfig: ProjectConfig['background'],
  bgItems: BackgroundItem[],
  currentTime: number,
  rawBeatFactor: number,
  bgBitmapPool: DynamicBitmapPool,
  videoFramesMap: Record<string, ImageBitmap[]>,
  videoDurationsMap: Record<string, number> = {},
  videoDecoders: Map<string, VideoDecoderItem> = new Map()
): Promise<void> {
  const totalBgItems = bgItems.length;
  if (totalBgItems === 0) return;

  const bgBrightness = bgConfig?.brightness ?? 1.0;
  let activeItem = bgItems[0];
  let nextItem: any = null;
  let blendFactor = 0;
  let progressInActive = 0;
  let progressInNext = 0;

  if (totalBgItems > 1 && bgConfig.type.startsWith('multi')) {
    const itemDuration = bgItems[0]?.duration || 5.0;
    const cycleIndex = Math.floor(currentTime / itemDuration) % totalBgItems;
    progressInActive = (currentTime % itemDuration) / itemDuration;

    activeItem = bgItems[cycleIndex];
    const nextIndex = (cycleIndex + 1) % totalBgItems;
    nextItem = bgItems[nextIndex];

    const transDurationNorm = Math.min(0.5, (bgConfig.transitionDuration || 1.0) / itemDuration);
    if (progressInActive > 1 - transDurationNorm && bgConfig.transition !== 'cut') {
      blendFactor = (progressInActive - (1 - transDurationNorm)) / transDurationNorm;
      progressInNext = blendFactor * transDurationNorm;
    }

    // Prefetch upcoming slides in background pool & prune old ones
    const prefetch1 = bgItems[(nextIndex + 1) % totalBgItems]?.id;
    const prefetch2 = bgItems[(nextIndex + 2) % totalBgItems]?.id;
    bgBitmapPool.prefetch([nextItem?.id, prefetch1, prefetch2].filter(Boolean) as string[]);
    bgBitmapPool.prune(new Set([activeItem.id, nextItem?.id, prefetch1, prefetch2].filter(Boolean) as string[]));
  } else {
    const dur = activeItem.duration || 5.0;
    progressInActive = (currentTime % dur) / dur;
  }

  const bgSens = bgConfig.beatSensitivity ?? 1.0;
  const bgBeat = 1.0 + (rawBeatFactor - 1.0) * bgSens;
  const scaleFactor = bgConfig.followBeat ? 1 + (bgBeat - 1) * 0.03 : 1.0;

  const motionEffect = activeItem.motionEffect || bgConfig.motionEffect || 'random';
  const motionIntensity = bgConfig.motionIntensity ?? 1.0;
  const activeMotion = activeItem.type === 'image'
    ? computeImageMotion(progressInActive, motionEffect, activeItem.id, motionIntensity, width, height)
    : null;

  const transitionState = computeTransition(bgConfig.transition || 'crossfade', blendFactor, width, height);

  await drawSingleBgItem(
    ctx,
    width,
    height,
    activeItem,
    bgConfig.scaleMode,
    scaleFactor,
    transitionState.activeAlpha,
    currentTime,
    bgBitmapPool,
    videoFramesMap,
    videoDurationsMap,
    videoDecoders,
    activeMotion,
    transitionState.activeTransform
  );

  // Transition next slide
  if (nextItem && blendFactor > 0 && transitionState.nextAlpha > 0) {
    const nextMotionEffect = nextItem.motionEffect || bgConfig.motionEffect || 'random';
    const nextMotion = nextItem.type === 'image'
      ? computeImageMotion(progressInNext, nextMotionEffect, nextItem.id, motionIntensity, width, height)
      : null;

    await drawSingleBgItem(
      ctx,
      width,
      height,
      nextItem,
      bgConfig.scaleMode,
      scaleFactor,
      transitionState.nextAlpha,
      currentTime,
      bgBitmapPool,
      videoFramesMap,
      videoDurationsMap,
      videoDecoders,
      nextMotion,
      transitionState.nextTransform
    );
  }

  // Zero-overhead brightness adjustment (solid pass without expensive canvas filter)
  if (bgBrightness < 0.99) {
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1.0, 1.0 - bgBrightness)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (bgBrightness > 1.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.7, (bgBrightness - 1.0) * 0.55)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

async function drawSingleBgItem(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  item: BackgroundItem,
  scaleMode: string = 'cover',
  scaleFactor: number,
  alpha: number,
  currentTime: number,
  bgBitmapPool: DynamicBitmapPool,
  videoFramesMap: Record<string, ImageBitmap[]>,
  videoDurationsMap: Record<string, number> = {},
  videoDecoders: Map<string, VideoDecoderItem> = new Map(),
  motion?: MotionTransform | null,
  transitionTransform?: { translateX: number; translateY: number; scale: number }
): Promise<void> {
  if (alpha <= 0.001) return;
  let sourceCanvas: CanvasImageSource | null = null;
  let natW = width;
  let natH = height;

  if (item.type === 'video') {
    const decoder = videoDecoders.get(item.id);
    if (decoder) {
      try {
        const vidDur = decoder.duration || 10;
        const rate = item.playbackRate ?? 1.0;
        const videoTime = (currentTime * rate) % vidDur;
        const sample = await decoder.getSampleForTime(videoTime);
        if (sample) {
          sourceCanvas = sample.toCanvasImageSource();
          natW = sample.displayWidth;
          natH = sample.displayHeight;
        }
      } catch (err) {
        console.warn(`[Worker] Error decoding sample for bg video ${item.id} at ${currentTime.toFixed(2)}s:`, err);
      }
    }

    // Fallback to videoFramesMap if on-demand decoder not present or failed
    if (!sourceCanvas) {
      const frames = videoFramesMap[item.id];
      if (frames && frames.length > 0) {
        const vidDur = videoDurationsMap[item.id] || 15;
        const rate = item.playbackRate ?? 1.0;
        const progressInVid = ((currentTime * rate) % vidDur) / vidDur;
        const frameIdx = Math.min(frames.length - 1, Math.floor(progressInVid * frames.length));
        sourceCanvas = frames[frameIdx];
        natW = (sourceCanvas as ImageBitmap).width;
        natH = (sourceCanvas as ImageBitmap).height;
      }
    }
  } else {
    const bmp = await bgBitmapPool.get(item.id);
    if (bmp) {
      sourceCanvas = bmp;
      natW = bmp.width;
      natH = bmp.height;
    }
  }

  if (!sourceCanvas) {
    return;
  }

  // Calculate scaled and centered dimensions
  let drawW = width;
  let drawH = height;
  let drawX = 0;
  let drawY = 0;

  if (scaleMode === 'contain') {
    const scale = Math.min(width / natW, height / natH) * scaleFactor;
    drawW = natW * scale;
    drawH = natH * scale;
    drawX = (width - drawW) / 2;
    drawY = (height - drawH) / 2;
  } else if (scaleMode === 'stretch') {
    drawW = width * scaleFactor;
    drawH = height * scaleFactor;
    drawX = (width - drawW) / 2;
    drawY = (height - drawH) / 2;
  } else {
    // cover (default)
    const scale = Math.max(width / natW, height / natH) * scaleFactor;
    drawW = natW * scale;
    drawH = natH * scale;
    drawX = (width - drawW) / 2;
    drawY = (height - drawH) / 2;
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  // Dynamic transforms around center
  const cx = width / 2;
  const cy = height / 2;
  ctx.translate(cx, cy);

  if (transitionTransform) {
    if (transitionTransform.translateX || transitionTransform.translateY) {
      ctx.translate(transitionTransform.translateX, transitionTransform.translateY);
    }
    if (transitionTransform.scale && transitionTransform.scale !== 1.0) {
      ctx.scale(transitionTransform.scale, transitionTransform.scale);
    }
  }

  if (motion) {
    if (motion.translateX || motion.translateY) {
      ctx.translate(motion.translateX, motion.translateY);
    }
    if (motion.scale && motion.scale !== 1.0) {
      ctx.scale(motion.scale, motion.scale);
    }
    if (motion.rotation) {
      ctx.rotate(motion.rotation);
    }
  }

  ctx.translate(-cx, -cy);

  if (item.crop && item.crop.width > 0 && item.crop.height > 0 && item.type === 'video') {
    // Crop video on-the-fly for on-demand decoder
    const sx = Math.max(0, Math.round(item.crop.x * natW));
    const sy = Math.max(0, Math.round(item.crop.y * natH));
    const sw = Math.min(natW - sx, Math.round(item.crop.width * natW));
    const sh = Math.min(natH - sy, Math.round(item.crop.height * natH));
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, drawX, drawY, drawW, drawH);
  } else {
    ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);
  }

  ctx.restore();
}

/**
 * Draws video sticker overlays (with position, scale, beat reactivity, animation, chroma key, and on-demand decoding)
 */
async function drawVideoOverlays(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  videos: VideoOverlayItem[] | undefined,
  currentTime: number,
  rawBeatFactor: number,
  videoFramesMap: Record<string, ImageBitmap[]>,
  videoDurationsMap: Record<string, number> = {},
  videoDecoders: Map<string, VideoDecoderItem> = new Map()
): Promise<void> {
  if (!videos || videos.length === 0) return;

  for (const item of videos) {
    const transState = computeOverlayTransition(
      currentTime,
      item.startTime,
      item.endTime,
      item.transition,
      item.transitionDuration,
      height
    );
    if (!transState.isVisible) continue;

    let sourceCanvas: CanvasImageSource | null = null;
    let vidW = width;
    let vidH = height;

    const decoder = videoDecoders.get(item.id);
    if (decoder) {
      try {
        const vidDur = decoder.duration || 10;
        const videoTime = (currentTime * (item.playbackRate ?? 1.0)) % vidDur;
        const sample = await decoder.getSampleForTime(videoTime);
        if (sample) {
          sourceCanvas = sample.toCanvasImageSource();
          vidW = sample.displayWidth;
          vidH = sample.displayHeight;
        }
      } catch (err) {
        console.warn(`[Worker] Error decoding sample for overlay video ${item.id} at ${currentTime.toFixed(2)}s:`, err);
      }
    }

    if (!sourceCanvas) {
      const frames = videoFramesMap[item.id];
      if (frames && frames.length > 0) {
        const vidDur = videoDurationsMap[item.id] || 15;
        const progressInVid = ((currentTime * (item.playbackRate ?? 1.0)) % vidDur) / vidDur;
        const frameIdx = Math.min(frames.length - 1, Math.floor(progressInVid * frames.length));
        sourceCanvas = frames[frameIdx];
        vidW = (sourceCanvas as ImageBitmap).width;
        vidH = (sourceCanvas as ImageBitmap).height;
      }
    }

    if (!sourceCanvas) {
      continue;
    }

    // Crop sumber (mis. satu bagian dari grid 2x2) — dipakai slagu
    let cropSx = 0, cropSy = 0, cropSw = vidW, cropSh = vidH, hasCrop = false;
    const oc = (item as any).crop;
    if (oc && oc.width > 0 && oc.height > 0) {
      cropSx = Math.max(0, Math.round(oc.x * vidW));
      cropSy = Math.max(0, Math.round(oc.y * vidH));
      cropSw = Math.max(1, Math.min(vidW - cropSx, Math.round(oc.width * vidW)));
      cropSh = Math.max(1, Math.min(vidH - cropSy, Math.round(oc.height * vidH)));
      vidW = cropSw; vidH = cropSh; hasCrop = true;
    }

    // Mirror terjadwal (off | immediate | after-minutes | alternating)
    let flipX = false;
    if (item.mirrorEnabled !== false && item.mirrorMode && item.mirrorMode !== 'off') {
      if (item.mirrorMode === 'immediate') flipX = true;
      else if (item.mirrorMode === 'after-minutes') flipX = currentTime >= (item.mirrorAfterMinutes ?? 1) * 60;
      else if (item.mirrorMode === 'alternating') flipX = Math.floor(currentTime / Math.max(1, item.mirrorInterval ?? 60)) % 2 === 1;
    }

    const sens = item.beatSensitivity ?? 1.0;
    const beatFactor = 1.0 + (rawBeatFactor - 1.0) * sens;
    const isFull = !!item.isFullScreen;
    const posX = isFull ? width / 2 : (item.x ?? 0.5) * width;
    let posY = (isFull ? height / 2 : (item.y ?? 0.5) * height) + transState.offsetY;
    let rawOpacity = typeof item.opacity === 'number' && Number.isFinite(item.opacity) ? item.opacity : 1.0;
    let drawAlpha = Math.max(0, Math.min(1, rawOpacity * transState.alphaMultiplier));
    let animScale = 1.0 * transState.scaleMultiplier;

    // Animation options
    if (item.animation === 'floating') {
      posY += Math.sin(currentTime * 2.5 + (item.x ?? 0.5) * 10) * 12;
    } else if (item.animation === 'pulse-beat') {
      if (item.followBeat) {
        animScale *= 1.0 + (beatFactor - 1.0) * 0.15;
      } else {
        animScale *= 1.0 + Math.sin(currentTime * 3) * 0.05;
      }
    } else if (item.animation === 'shimmer') {
      drawAlpha *= 0.6 + Math.sin(currentTime * 4) * 0.4;
    } else if (item.animation === 'glow-pulse') {
      drawAlpha *= 0.75 + Math.sin(currentTime * 5) * 0.25;
    }
    drawAlpha = Math.max(0, Math.min(1, drawAlpha));

    const beatScale = item.followBeat ? 1 + (beatFactor - 1) * 0.2 : 1.0;

    let drawW: number;
    let drawH: number;

    if (isFull) {
      const fitMode = item.fitMode || 'cover';
      if (fitMode === 'fill') {
        drawW = width * animScale * beatScale;
        drawH = height * animScale * beatScale;
      } else if (fitMode === 'fit') {
        const s = Math.min(width / vidW, height / vidH);
        drawW = vidW * s * animScale * beatScale;
        drawH = vidH * s * animScale * beatScale;
      } else {
        // cover (default)
        const s = Math.max(width / vidW, height / vidH);
        drawW = vidW * s * animScale * beatScale;
        drawH = vidH * s * animScale * beatScale;
      }
    } else if ((item as any).box) {
      // kotak bebas (sama dengan preview): lebar/tinggi = pecahan frame, isi video di-cover (dipotong, tidak gepeng)
      const bx = (item as any).box;
      drawW = bx.w * width * animScale * beatScale;
      drawH = bx.h * height * animScale * beatScale;
      const ar = drawW / drawH, sar = cropSw / cropSh;
      if (sar > ar) { const nw = cropSh * ar; cropSx += (cropSw - nw) / 2; cropSw = nw; }
      else { const nh = cropSw / ar; cropSy += (cropSh - nh) / 2; cropSh = nh; }
      hasCrop = true;
    } else {
      const baseScale = item.scale ?? 1.0;
      const scale = baseScale * beatScale * animScale;
      drawW = vidW * scale;
      drawH = vidH * scale;
    }

    ctx.save();
    ctx.globalAlpha = drawAlpha;
    ctx.globalCompositeOperation = (item.blendMode as GlobalCompositeOperation) || 'source-over';
    ctx.translate(posX, posY);
    if (flipX) ctx.scale(-1, 1);

    if (item.chromaKey?.enabled) {
      renderWorkerChromaKey(ctx, sourceCanvas, drawW, drawH, item.chromaKey, { sx: cropSx, sy: cropSy, sw: cropSw, sh: cropSh });
    } else if (hasCrop) {
      ctx.drawImage(sourceCanvas, cropSx, cropSy, cropSw, cropSh, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      ctx.drawImage(sourceCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
    }

    ctx.restore();
  }
}

/**
 * Draws image sticker overlays with animations
 */
function drawImageOverlays(
  ctx: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  images: ImageOverlayItem[] | undefined,
  currentTime: number,
  rawBeatFactor: number,
  overlayBitmaps: Map<string, ImageBitmap>
): void {
  if (!images || images.length === 0) return;

  const scaleFactor = Math.min(width / 1920, height / 1080);
  for (const imgItem of images) {
    const transState = computeOverlayTransition(
      currentTime,
      imgItem.startTime,
      imgItem.endTime,
      imgItem.transition,
      imgItem.transitionDuration,
      height
    );
    if (!transState.isVisible) continue;

    const bmp = overlayBitmaps.get(imgItem.id);
    if (bmp) {
      const sens = imgItem.beatSensitivity ?? 1.0;
      const imgBeat = 1.0 + (rawBeatFactor - 1.0) * sens;
      const isFull = !!imgItem.isFullScreen;

      const posX = isFull ? width / 2 : (imgItem.x ?? 0.5) * width;
      let posY = (isFull ? height / 2 : (imgItem.y ?? 0.5) * height) + transState.offsetY;
      let rawOpacity = typeof imgItem.opacity === 'number' && Number.isFinite(imgItem.opacity) ? imgItem.opacity : 1.0;
      let drawAlpha = Math.max(0, Math.min(1, rawOpacity * transState.alphaMultiplier));
      let animScale = 1.0 * transState.scaleMultiplier;

      // Animation options
      if (imgItem.animation === 'floating') {
        posY += Math.sin(currentTime * 2.5 + (imgItem.x ?? 0.5) * 10) * 12 * scaleFactor;
      } else if (imgItem.animation === 'pulse-beat') {
        if (imgItem.followBeat) {
          animScale *= 1.0 + (imgBeat - 1.0) * 0.15;
        } else {
          animScale *= 1.0 + Math.sin(currentTime * 3) * 0.05;
        }
      } else if (imgItem.animation === 'shimmer') {
        drawAlpha *= 0.6 + Math.sin(currentTime * 4) * 0.4;
      } else if (imgItem.animation === 'glow-pulse') {
        drawAlpha *= 0.75 + Math.sin(currentTime * 5) * 0.25;
      }
      drawAlpha = Math.max(0, Math.min(1, drawAlpha));

      const beatScale = imgItem.followBeat ? 1 + (imgBeat - 1) * 0.25 : 1.0;
      let drawW: number;
      let drawH: number;

      if (isFull) {
        const fitMode = imgItem.fitMode || 'cover';
        if (fitMode === 'fill') {
          drawW = width * animScale * beatScale;
          drawH = height * animScale * beatScale;
        } else if (fitMode === 'fit') {
          const s = Math.min(width / bmp.width, height / bmp.height);
          drawW = bmp.width * s * animScale * beatScale;
          drawH = bmp.height * s * animScale * beatScale;
        } else {
          // cover (default)
          const s = Math.max(width / bmp.width, height / bmp.height);
          drawW = bmp.width * s * animScale * beatScale;
          drawH = bmp.height * s * animScale * beatScale;
        }
      } else {
        const baseScale = (imgItem.scale ?? 1.0) * scaleFactor;
        const scale = baseScale * beatScale * animScale;
        drawW = bmp.width * scale;
        drawH = bmp.height * scale;
      }

      ctx.save();
      ctx.globalAlpha = drawAlpha;
      ctx.globalCompositeOperation = (imgItem.blendMode as GlobalCompositeOperation) || 'source-over';
      ctx.translate(posX, posY);
      if (imgItem.rotation) ctx.rotate((imgItem.rotation * Math.PI) / 180);
      ctx.drawImage(bmp, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }
  }
}

