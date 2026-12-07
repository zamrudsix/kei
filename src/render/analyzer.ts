import type { BeatMap } from './lib/types/project';

export class AudioAnalyzer {
  /**
   * Encodes an AudioBuffer into an optimized 16kHz mono WAV Blob suitable for Whisper API (Max 25MB).
   */
  static audioBufferToWavBlob(buffer: AudioBuffer, targetSampleRate: number = 16000): Blob {
    // 1. Convert to Mono & Downsample to 16kHz for Whisper
    const srcRate = buffer.sampleRate;
    const srcLength = buffer.length;
    const duration = buffer.duration;
    const targetLength = Math.round(duration * targetSampleRate);

    // Mix stereo/multi-channel to mono
    const monoSrc = new Float32Array(srcLength);
    const numChannels = buffer.numberOfChannels;
    for (let ch = 0; ch < numChannels; ch++) {
      const channelData = buffer.getChannelData(ch);
      for (let i = 0; i < srcLength; i++) {
        monoSrc[i] += channelData[i] / numChannels;
      }
    }

    // Downsample linearly
    const monoTarget = new Float32Array(targetLength);
    const ratio = srcLength / targetLength;
    for (let i = 0; i < targetLength; i++) {
      const srcIdx = Math.floor(i * ratio);
      monoTarget[i] = monoSrc[srcIdx] || 0;
    }

    // 2. Encode to 16-bit PCM WAV (1 channel, 16000 Hz)
    const numTargetChannels = 1;
    const bitDepth = 16;
    const bytesPerSample = bitDepth / 8;
    const blockAlign = numTargetChannels * bytesPerSample;
    const dataSize = targetLength * blockAlign;
    const headerSize = 44;
    const totalSize = headerSize + dataSize;

    const arrayBuffer = new ArrayBuffer(totalSize);
    const view = new DataView(arrayBuffer);

    function writeString(offset: number, string: string) {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    }

    // RIFF header
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true); // SubChunk1Size (16 for PCM)
    view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
    view.setUint16(22, numTargetChannels, true); // NumChannels (1 = Mono)
    view.setUint32(24, targetSampleRate, true); // SampleRate (16000)
    view.setUint32(28, targetSampleRate * blockAlign, true); // ByteRate
    view.setUint16(32, blockAlign, true); // BlockAlign
    view.setUint16(34, bitDepth, true); // BitsPerSample
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < targetLength; i++) {
      let sample = monoTarget[i];
      sample = Math.max(-1, Math.min(1, sample));
      const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, intSample, true);
      offset += 2;
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  static concatenateAudioBuffers(buffers: AudioBuffer[]): AudioBuffer {
    if (buffers.length === 0) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      return ctx.createBuffer(2, 44100, 44100);
    }
    if (buffers.length === 1) return buffers[0];

    const sampleRate = buffers[0].sampleRate;
    const numberOfChannels = Math.max(...buffers.map((b) => b.numberOfChannels));
    const totalLength = buffers.reduce((acc, b) => acc + b.length, 0);

    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const merged = ctx.createBuffer(numberOfChannels, totalLength, sampleRate);

    for (let ch = 0; ch < numberOfChannels; ch++) {
      const channelData = merged.getChannelData(ch);
      let offset = 0;
      for (const buffer of buffers) {
        const srcData = ch < buffer.numberOfChannels ? buffer.getChannelData(ch) : buffer.getChannelData(0);
        channelData.set(srcData, offset);
        offset += buffer.length;
      }
    }

    return merged;
  }

  /**
   * Computes offline FFT frequency slices and deterministic beat timestamps using Spectral Flux / Energy difference.
   */
  static async extractBeatMap(
    audioBuffer: AudioBuffer,
    sensitivity: number = 1.2,
    onProgress?: (progress: number) => void
  ): Promise<{
    beatMap: BeatMap;
    frequencyFrames: Uint8Array[];
    flatFrequencyBuffer: Uint8Array;
    frameDuration: number;
  }> {
    const sampleRate = audioBuffer.sampleRate;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const totalSamples = ch0.length;
    const duration = audioBuffer.duration;

    // FFT sungguhan (radix-2, jendela Hann 2048) -> 128 pita berskala log 35 Hz..16 kHz.
    // (Versi lama hanya mengalikan sampel waveform dengan jendela: bar kiri ~0 dan tidak mengikuti musik.)
    const fftSize = 2048;
    const hopSize = 512;
    const frameCount = Math.max(0, Math.floor((totalSamples - fftSize) / hopSize));
    const frameDuration = hopSize / sampleRate;

    const spectralFlux: number[] = new Array(frameCount).fill(0);
    const frequencyFrames: Uint8Array[] = new Array(frameCount);
    const visualBins = 128;
    const flatFrequencyBuffer = new Uint8Array(frameCount * visualBins);
    for (let f = 0; f < frameCount; f++) {
      frequencyFrames[f] = flatFrequencyBuffer.subarray(f * visualBins, (f + 1) * visualBins);
    }

    const half = fftSize / 2;
    const win = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    const cosT = new Float32Array(half), sinT = new Float32Array(half);
    for (let i = 0; i < half; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / fftSize); sinT[i] = -Math.sin((2 * Math.PI * i) / fftSize); }
    const rev = new Uint16Array(fftSize);
    for (let i = 0, bits = Math.log2(fftSize); i < fftSize; i++) {
      let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      rev[i] = r;
    }
    const re = new Float32Array(fftSize), im = new Float32Array(fftSize), mag = new Float32Array(half + 1);

    // peta pita log -> bin FFT
    const binHz = sampleRate / fftSize;
    // 64 bin pertama (dipakai kebanyakan preset: barCount 64) = 35 Hz..8 kHz; 64 bin sisanya = 8 kHz..ujung
    const fMin = 35, fMid = 8000, fMax = Math.min(20000, sampleRate / 2 * 0.95);
    const edge = (j: number) => j <= 64 ? fMin * Math.pow(fMid / fMin, j / 64) : fMid * Math.pow(fMax / fMid, (j - 64) / 64);
    const lo = new Float32Array(visualBins), hi = new Float32Array(visualBins), tilt = new Float32Array(visualBins);
    for (let j = 0; j < visualBins; j++) {
      const f0 = edge(j), f1 = edge(j + 1);
      lo[j] = f0 / binHz; hi[j] = f1 / binHz;
      tilt[j] = Math.max(0, 3 * Math.log2(Math.sqrt(f0 * f1) / 500)); // +3 dB/oktaf di atas 500 Hz (musik jatuh ke treble)
    }
    const LOW_BANDS = 14; // ±35–200 Hz untuk deteksi beat
    const lowAmp = new Float32Array(LOW_BANDS), prevLow = new Float32Array(LOW_BANDS);
    const hist = new Uint32Array(256);
    const QMUL = 2, QOFF = 110; // simpan dB sementara: q = (dB + 110) * 2 (resolusi 0,5 dB)

    for (let f = 0; f < frameCount; f++) {
      const off = f * hopSize;
      for (let i = 0; i < fftSize; i++) {
        const k = rev[i];
        const x = ch1 ? (ch0[off + i] + ch1[off + i]) * 0.5 : ch0[off + i];
        re[k] = x * win[i]; im[k] = 0;
      }
      for (let size = 2; size <= fftSize; size <<= 1) {
        const hs = size >> 1, step = fftSize / size;
        for (let s0 = 0; s0 < fftSize; s0 += size) {
          for (let k = 0, t = 0; k < hs; k++, t += step) {
            const a = s0 + k, b = a + hs;
            const tr = re[b] * cosT[t] - im[b] * sinT[t], ti = re[b] * sinT[t] + im[b] * cosT[t];
            re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          }
        }
      }
      for (let k = 0; k <= half; k++) mag[k] = (4 / fftSize) * Math.hypot(re[k], im[k]); // amplitudo sinus = 1.0 -> 1.0

      const out = frequencyFrames[f];
      let frameMax = 0;
      for (let j = 0; j < visualBins; j++) {
        let m: number;
        if (hi[j] - lo[j] < 1) {
          const c = (lo[j] + hi[j]) / 2, i0 = Math.min(half - 1, Math.floor(c)), fr = c - i0;
          m = mag[i0] * (1 - fr) + mag[i0 + 1] * fr;
        } else {
          m = 0;
          const a = Math.max(1, Math.ceil(lo[j])), b = Math.min(half, Math.max(a, Math.floor(hi[j])));
          for (let k = a; k <= b; k++) if (mag[k] > m) m = mag[k];
        }
        if (j < LOW_BANDS) lowAmp[j] = m;
        const db = 20 * Math.log10(m + 1e-7) + tilt[j];
        const q = Math.max(0, Math.min(255, Math.round((db + QOFF) * QMUL)));
        out[j] = q;
        if (q > frameMax) frameMax = q;
      }
      hist[frameMax]++;

      let flux = 0;
      for (let k = 0; k < LOW_BANDS; k++) { const d = lowAmp[k] - prevLow[k]; if (d > 0) flux += d; prevLow[k] = lowAmp[k]; }
      spectralFlux[f] = flux;

      if (f % 1000 === 0) {
        if (onProgress) onProgress(f / frameCount);
        await new Promise<void>((r) => setTimeout(r, 0));   // beri napas ke UI: tanpa ini jendela beku & bar progres tidak bergerak saat analisis lagu panjang
      }
    }

    // normalisasi otomatis: puncak keras (persentil 98 dari puncak tiap frame) = tinggi penuh, rentang 55 dB
    let acc = 0, ceilQ = 0;
    const need = Math.floor(frameCount * 0.98);
    for (let q = 0; q < 256; q++) { acc += hist[q]; if (acc >= need) { ceilQ = q; break; } }
    const ceilDb = ceilQ / QMUL - QOFF + 1, floorDb = ceilDb - 55;
    const lut = new Float32Array(256);
    for (let q = 0; q < 256; q++) {
      const v = Math.max(0, Math.min(1, ((q / QMUL - QOFF) - floorDb) / (ceilDb - floorDb)));
      lut[q] = Math.pow(v, 1.15) * 255;
    }
    // penghalusan asimetris: naik cepat, turun pelan
    const sm = new Float32Array(visualBins);
    for (let f = 0; f < frameCount; f++) {
      const out = frequencyFrames[f];
      for (let j = 0; j < visualBins; j++) {
        const target = lut[out[j]];
        sm[j] += (target - sm[j]) * (target > sm[j] ? 0.6 : 0.1);
        out[j] = Math.min(255, Math.round(sm[j]));
      }
    }

    const beats: number[] = [];
    const windowSize = 15;
    let fluxMean = 0;
    for (let i = 0; i < frameCount; i++) fluxMean += spectralFlux[i];
    fluxMean = frameCount ? fluxMean / frameCount : 0;

    for (let i = windowSize; i < frameCount - windowSize; i++) {
      let sum = 0;
      for (let w = -windowSize; w <= windowSize; w++) sum += spectralFlux[i + w];
      const threshold = (sum / (windowSize * 2 + 1)) * sensitivity;
      if (
        spectralFlux[i] > threshold &&
        spectralFlux[i] > spectralFlux[i - 1] &&
        spectralFlux[i] > spectralFlux[i + 1] &&
        spectralFlux[i] > fluxMean * 0.6
      ) {
        const beatTime = i * frameDuration;
        if (beats.length === 0 || beatTime - beats[beats.length - 1] > 0.2) beats.push(beatTime);
      }
    }

    return {
      beatMap: {
        duration,
        sampleRate,
        beats,
        spectralFlux,
      },
      frequencyFrames,
      flatFrequencyBuffer,
      frameDuration,
    };
  }
}
