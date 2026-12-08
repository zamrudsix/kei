// Analisis audio "langsung" untuk spectrum + beat. Dipakai LANGSUNG di dalam loop render (worker):
// tidak ada fase "Menganalisis audio" terpisah, tidak ada buffer frekuensi sepanjang lagu, dan tidak memakai jendela utama.
//
// Cara kerja (algoritma sama dengan analyzer lama: FFT radix-2 2048 titik, 128 pita log 35 Hz..20 kHz, kompensasi treble,
// normalisasi otomatis rentang 55 dB, penghalusan naik-cepat/turun-pelan, beat dari spectral flux bass 35-200 Hz):
//  * 1 FFT per frame video (30/dtk), dihitung tepat saat frame itu digambar -> render langsung jalan di frame pertama.
//  * Beat butuh "intip ke depan" ±W frame, jadi FFT berjalan W+1 frame di depan frame yang digambar (buffer cincin kecil).
//  * Normalisasi (puncak keras = tinggi penuh) memerlukan tahu seberapa keras lagunya. Itu diambil dari cuplikan jarang
//    (±1 FFT per 0,25 dtk, maks 3000 titik) = puluhan milidetik, bukan membaca seluruh lagu.
const FFT = 2048;
const HALF = FFT / 2;
const BINS = 128;
const LOW_BANDS = 14;          // ±35–200 Hz untuk deteksi beat
const QMUL = 2, QOFF = 110;    // dB disimpan sementara sebagai q = (dB + 110) * 2 (resolusi 0,5 dB)
const OLD_HOP = 512;           // jarak frame analyzer lama; dipakai untuk menyetarakan kecepatan penghalusan
const FLUX_WINDOW_SEC = 15 * OLD_HOP / 44100;   // ±0,174 dtk, sama dengan jendela beat lama (15 frame @ 44,1 kHz)

export class LiveAnalyzer {
  /** Waktu (detik) tiap beat yang sudah terdeteksi, berurutan. Bertambah seiring render maju. */
  readonly beats: number[] = [];

  private readonly ch0: Float32Array;
  private readonly ch1: Float32Array | null;
  private readonly len: number;
  private readonly sr: number;
  private readonly fps: number;
  private readonly sens: number;
  private readonly W: number;        // setengah jendela beat (frame)
  private readonly R: number;        // ukuran buffer cincin
  private readonly startK: number;
  private nextK: number;

  // tabel FFT / pita
  private readonly win = new Float32Array(FFT);
  private readonly cosT = new Float32Array(HALF);
  private readonly sinT = new Float32Array(HALF);
  private readonly rev = new Uint16Array(FFT);
  private readonly re = new Float32Array(FFT);
  private readonly im = new Float32Array(FFT);
  private readonly mag = new Float32Array(HALF + 1);
  private readonly lo = new Float32Array(BINS);
  private readonly hi = new Float32Array(BINS);
  private readonly tilt = new Float32Array(BINS);

  // normalisasi (dari cuplikan jarang) + penghalusan
  private readonly lut = new Float32Array(256);
  private fluxMean = 0;
  private readonly aUp: number;
  private readonly aDown: number;
  private readonly sm = new Float32Array(BINS);

  // buffer cincin: spektrum + flux per frame
  private readonly ringFreq: Uint8Array[];
  private readonly ringFlux: Float32Array;
  private readonly q = new Uint8Array(BINS);
  private low = new Float32Array(LOW_BANDS);
  private prevLow = new Float32Array(LOW_BANDS);
  private first = true;

  constructor(ch0: Float32Array, ch1: Float32Array | null, sampleRate: number, fps: number, startTime = 0, sensitivity = 1.2) {
    this.ch0 = ch0; this.ch1 = ch1 && ch1.length === ch0.length ? ch1 : null;
    this.len = ch0.length; this.sr = sampleRate; this.fps = fps; this.sens = sensitivity;
    this.W = Math.max(2, Math.round(FLUX_WINDOW_SEC * fps));
    this.R = 2 * this.W + 8;
    this.startK = this.nextK = Math.max(0, Math.round(startTime * fps));
    this.ringFreq = Array.from({ length: this.R }, () => new Uint8Array(BINS));
    this.ringFlux = new Float32Array(this.R);

    const { win, cosT, sinT, rev } = this;
    for (let i = 0; i < FFT; i++) win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT - 1)));
    for (let i = 0; i < HALF; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / FFT); sinT[i] = -Math.sin((2 * Math.PI * i) / FFT); }
    for (let i = 0, bits = Math.log2(FFT); i < FFT; i++) {
      let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      rev[i] = r;
    }
    const binHz = sampleRate / FFT;
    const fMin = 35, fMid = 8000, fMax = Math.min(20000, sampleRate / 2 * 0.95);
    const edge = (j: number) => j <= 64 ? fMin * Math.pow(fMid / fMin, j / 64) : fMid * Math.pow(fMax / fMid, (j - 64) / 64);
    for (let j = 0; j < BINS; j++) {
      const f0 = edge(j), f1 = edge(j + 1);
      this.lo[j] = f0 / binHz; this.hi[j] = f1 / binHz;
      this.tilt[j] = Math.max(0, 3 * Math.log2(Math.sqrt(f0 * f1) / 500));   // +3 dB/oktaf di atas 500 Hz
    }
    // penghalusan: koefisien lama (per 512 sampel) disetarakan ke jarak antar frame video
    const dt = 1 / fps, dt0 = OLD_HOP / sampleRate;
    this.aUp = 1 - Math.pow(1 - 0.6, dt / dt0);
    this.aDown = 1 - Math.pow(1 - 0.1, dt / dt0);

    this.calibrate();
  }

  /** FFT satu jendela mulai dari sampel `start` -> this.q (0..255), this.low (amplitudo bass); mengembalikan puncak q. */
  private fft(start: number): number {
    const { re, im, rev, win, cosT, sinT, mag, ch0, ch1, len } = this;
    const fast = start >= 0 && start + FFT <= len;
    for (let i = 0; i < FFT; i++) {
      const p = start + i, k = rev[i];
      let x = 0;
      if (fast || (p >= 0 && p < len)) x = ch1 ? (ch0[p] + ch1[p]) * 0.5 : ch0[p];
      re[k] = x * win[i]; im[k] = 0;
    }
    for (let size = 2; size <= FFT; size <<= 1) {
      const hs = size >> 1, step = FFT / size;
      for (let s0 = 0; s0 < FFT; s0 += size) {
        for (let k = 0, t = 0; k < hs; k++, t += step) {
          const a = s0 + k, b = a + hs;
          const tr = re[b] * cosT[t] - im[b] * sinT[t], ti = re[b] * sinT[t] + im[b] * cosT[t];
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    for (let k = 0; k <= HALF; k++) mag[k] = (4 / FFT) * Math.hypot(re[k], im[k]);   // sinus amplitudo 1.0 -> 1.0

    const { lo, hi, tilt, q, low } = this;
    let frameMax = 0;
    for (let j = 0; j < BINS; j++) {
      let m: number;
      if (hi[j] - lo[j] < 1) {
        const c = (lo[j] + hi[j]) / 2, i0 = Math.min(HALF - 1, Math.floor(c)), fr = c - i0;
        m = mag[i0] * (1 - fr) + mag[i0 + 1] * fr;
      } else {
        m = 0;
        const a = Math.max(1, Math.ceil(lo[j])), b = Math.min(HALF, Math.max(a, Math.floor(hi[j])));
        for (let k = a; k <= b; k++) if (mag[k] > m) m = mag[k];
      }
      if (j < LOW_BANDS) low[j] = m;
      const db = 20 * Math.log10(m + 1e-7) + tilt[j];
      const v = Math.max(0, Math.min(255, Math.round((db + QOFF) * QMUL)));
      q[j] = v;
      if (v > frameMax) frameMax = v;
    }
    return frameMax;
  }

  /** Cuplikan jarang di seluruh lagu -> tabel normalisasi (persentil 98 dari puncak) + rata-rata flux untuk ambang beat. */
  private calibrate() {
    const hop = Math.max(1, Math.round(this.sr / this.fps));
    const step = Math.max(Math.round(0.25 * this.sr), Math.floor(this.len / 3000), 1);
    const hist = new Uint32Array(256);
    const prev = new Float32Array(LOW_BANDS);
    let n = 0, fluxSum = 0;
    for (let pos = 0; pos + FFT + hop <= this.len; pos += step) {
      hist[this.fft(pos)]++;
      prev.set(this.low);
      this.fft(pos + hop);
      let fl = 0; for (let k = 0; k < LOW_BANDS; k++) { const d = this.low[k] - prev[k]; if (d > 0) fl += d; }
      fluxSum += fl; n++;
    }
    let ceilQ = Math.round((-20 + QOFF) * QMUL);   // lagu terlalu pendek untuk dicuplik: anggap puncak -20 dB
    if (n > 0) {
      const need = Math.max(1, Math.floor(n * 0.98));
      let acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= need) { ceilQ = v; break; } }
    }
    const ceilDb = Math.max(ceilQ / QMUL - QOFF + 1, -60), floorDb = ceilDb - 55;   // batas -60 dB: lagu nyaris hening tidak "dikuatkan" jadi penuh
    for (let v = 0; v < 256; v++) {
      const x = Math.max(0, Math.min(1, ((v / QMUL - QOFF) - floorDb) / (ceilDb - floorDb)));
      this.lut[v] = Math.pow(x, 1.15) * 255;
    }
    this.lut[0] = 0;   // q=0 (≤ -110 dB) = hening digital -> bar nol
    this.fluxMean = n ? fluxSum / n : 0;
    this.low.fill(0);
  }

  /** Hitung satu frame analisis berikutnya + putuskan beat untuk frame yang jendelanya sudah lengkap. */
  private step() {
    const k = this.nextK++;
    const start = Math.round(k * this.sr / this.fps);
    this.fft(start);

    const { q, lut, sm, aUp, aDown, R, W } = this;
    const out = this.ringFreq[k % R];
    for (let j = 0; j < BINS; j++) {
      const target = lut[q[j]];
      sm[j] += (target - sm[j]) * (target > sm[j] ? aUp : aDown);
      out[j] = Math.min(255, Math.round(sm[j]));
    }

    let flux = 0;
    if (this.first) { this.first = false; this.prevLow.set(this.low); }
    else for (let b = 0; b < LOW_BANDS; b++) { const d = this.low[b] - this.prevLow[b]; if (d > 0) flux += d; }
    this.prevLow.set(this.low);
    this.ringFlux[k % R] = flux;

    // kandidat beat = frame c yang flux di c-W..c+W sudah ada semua
    const c = k - W, F = this.ringFlux;
    if (c - W >= this.startK) {
      let sum = 0;
      for (let w = -W; w <= W; w++) sum += F[(c + w) % R];
      const f = F[c % R];
      if (f > (sum / (2 * W + 1)) * this.sens && f > F[(c - 1) % R] && f > F[(c + 1) % R] && f > this.fluxMean * 0.6) {
        const t = c / this.fps, b = this.beats;
        if (b.length === 0 || t - b[b.length - 1] > 0.2) b.push(t);
      }
    }
  }

  /** Pastikan analisis sudah siap sampai frame video k (+ intipan beat ke depan). */
  ensure(k: number) {
    const need = k + this.W + 1;
    while (this.nextK <= need) this.step();
  }

  /** 128 pita (0..255) untuk frame video k. Harus dipanggil dengan k naik berurutan. */
  getFreq(k: number): Uint8Array {
    this.ensure(k);
    return this.ringFreq[Math.max(k, this.startK) % this.R];
  }
}
