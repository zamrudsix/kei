import type { SpectrumConfig } from '../../lib/types/project';

/**
 * GenreSpectrumRenderer — spectrum styles tuned for three music families:
 *   EDM     : neon, hard-edged, strobe + bass-drop energy (uses the user's Color / Secondary colour)
 *   Reggae  : warm rasta palette (red / gold / green), round, bouncy, sun & island moods
 *   Jazz    : smooth curves, brass / amber / midnight-blue palette, lounge-club atmosphere
 *
 * Like Spectrum3DRenderer, everything is driven by the SONG clock (`songTime`) and the analyzer
 * bins only (no Date.now / Math.random per frame), so the preview, paused state and the exported
 * video all produce the same picture for the same moment of the song.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type RGB = [number, number, number];

export const EDM_SPECTRUM_STYLES = [
  'EDM Neon Pillars',
  'EDM Drop Rings',
  'EDM Laser Fan',
  'EDM Festival Strobe',
  'EDM Bass Cannon',
  'EDM Synth Lines',
  'EDM Hex Reactor',
  'EDM LED Wall',
] as const;

export const REGGAE_SPECTRUM_STYLES = [
  'Reggae Rasta Bars',
  'Reggae Sunset Waves',
  'Reggae Dub Echo',
  'Reggae Roots Circle',
  'Reggae Sun Rays',
  'Reggae One Drop',
  'Reggae Skank Dots',
  'Reggae Smoke Ripple',
] as const;

export const JAZZ_SPECTRUM_STYLES = [
  'Jazz Smooth Waves',
  'Jazz Piano Keys',
  'Jazz Brass Bloom',
  'Jazz Smoky Club',
  'Jazz Vinyl Record',
  'Jazz Sax Ribbons',
  'Jazz Midnight Skyline',
  'Jazz Lounge Lights',
] as const;

const STYLE_SET = new Set<string>([
  ...EDM_SPECTRUM_STYLES,
  ...REGGAE_SPECTRUM_STYLES,
  ...JAZZ_SPECTRUM_STYLES,
]);

export function isGenreSpectrumStyle(style: string): boolean {
  return STYLE_SET.has(style);
}

const TAU = Math.PI * 2;

// ───────────────────────── palettes ─────────────────────────
const RASTA: RGB[] = [[22, 163, 74], [250, 204, 21], [220, 38, 38]]; // green, gold, red
const RASTA_HEX = ['#16a34a', '#facc15', '#dc2626'];
const BRASS: RGB[] = [[120, 53, 15], [217, 119, 6], [251, 191, 36], [254, 243, 199]];
const JAZZ_NIGHT: RGB = [15, 23, 42];
const JAZZ_TEAL: RGB = [45, 212, 191];
const JAZZ_WINE: RGB = [159, 18, 57];
const JAZZ_AMBER: RGB = [245, 158, 11];

// ───────────────────────── helpers ─────────────────────────
const colorCache = new Map<string, RGB>();
function hex(c: string | undefined, fallback: RGB): RGB {
  if (!c) return fallback;
  const hit = colorCache.get(c);
  if (hit) return hit;
  let out = fallback;
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (m) {
    const n = parseInt(m[1], 16);
    out = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else {
    const s = /^#?([0-9a-f]{3})$/i.exec(c.trim());
    if (s) {
      const [r, g, b] = s[1].split('').map((ch) => parseInt(ch + ch, 16));
      out = [r, g, b];
    }
  }
  colorCache.set(c, out);
  return out;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const rgba = (c: RGB, a: number) =>
  `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp01(a).toFixed(3)})`;
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
function ramp(stops: RGB[], t: number): RGB {
  const x = clamp01(t) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mix(stops[i], stops[i + 1], x - i);
}

/** Deterministic pseudo-random in [0,1) from an integer seed (stable across frames). */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

interface Bands {
  bins: Float32Array;
  bass: number;
  mid: number;
  treble: number;
  level: number;
}

export class GenreSpectrumRenderer {
  private binBuf = new Float32Array(128);
  private bands: Bands = { bins: this.binBuf, bass: 0, mid: 0, treble: 0, level: 0 };

  /** Resample analyzer data into `n` log-spaced, 0..1 bins and compute band energies. */
  private analyse(freq: Uint8Array, n: number): Bands {
    if (this.binBuf.length < n) this.binBuf = new Float32Array(n);
    const bins = this.binBuf;
    const usable = Math.max(8, Math.floor(freq.length * 0.78));
    for (let i = 0; i < n; i++) {
      const a = Math.floor(Math.pow(i / n, 1.55) * usable);
      const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / n, 1.55) * usable));
      let sum = 0;
      let peak = 0;
      for (let k = a; k < b && k < freq.length; k++) {
        const v = freq[k];
        sum += v;
        if (v > peak) peak = v;
      }
      const avg = sum / Math.max(1, Math.min(b, freq.length) - a);
      bins[i] = clamp01((avg * 0.5 + peak * 0.5) / 255);
    }
    const seg = (from: number, to: number) => {
      let s = 0;
      const a = Math.floor(from * n);
      const b = Math.max(a + 1, Math.floor(to * n));
      for (let i = a; i < b; i++) s += bins[i];
      return s / (b - a);
    };
    const bass = seg(0, 0.14);
    const mid = seg(0.14, 0.55);
    const treble = seg(0.55, 1);
    const bands = this.bands;
    bands.bins = bins;
    bands.bass = bass;
    bands.mid = mid;
    bands.treble = treble;
    bands.level = (bass * 1.4 + mid + treble * 0.6) / 3;
    return bands;
  }

  render(
    ctx: Ctx,
    width: number,
    height: number,
    posX: number,
    posY: number,
    scale: number,
    scaleFactor: number,
    config: SpectrumConfig,
    frequencies: Uint8Array,
    beatFactor: number,
    songTime: number | undefined,
    style: string
  ) {
    const t = songTime ?? 0;
    const span = width * 0.72 * (config.scale ?? 1);
    const maxH = Math.max(20, (config.height || 200) * scale);
    const R = Math.max(30 * scaleFactor, (config.radius || 150) * scale);
    const kick = Math.max(0, beatFactor - 1);
    const n = style.includes('Rings') || style.includes('Circle') || style.includes('Reactor') ? 72 : 64;
    const b = this.analyse(frequencies, n);

    const c1 = hex(config.color, [0, 245, 212]);
    const c2 = hex(config.secondaryColor, [247, 37, 133]);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    switch (style) {
      // ─────────── EDM ───────────
      case 'EDM Neon Pillars': this.edmPillars(ctx, posX, posY, span, maxH, scaleFactor, b, kick, c1, c2); break;
      case 'EDM Drop Rings': this.edmDropRings(ctx, posX, posY, R, scaleFactor, b, kick, t, c1, c2); break;
      case 'EDM Laser Fan': this.edmLaserFan(ctx, width, height, posX, posY, maxH, scaleFactor, b, t, c1, c2); break;
      case 'EDM Festival Strobe': this.edmStrobe(ctx, posX, posY, span, maxH, scaleFactor, b, kick, t, c1, c2); break;
      case 'EDM Bass Cannon': this.edmBassCannon(ctx, posX, posY, R, scaleFactor, b, kick, t, c1, c2); break;
      case 'EDM Synth Lines': this.edmSynthLines(ctx, posX, posY, span, maxH, scaleFactor, b, t, c1, c2); break;
      case 'EDM Hex Reactor': this.edmHexReactor(ctx, posX, posY, R, scaleFactor, b, kick, t, c1, c2); break;
      case 'EDM LED Wall': this.edmLedWall(ctx, posX, posY, span, maxH, scaleFactor, b, c1, c2); break;

      // ─────────── Reggae ───────────
      case 'Reggae Rasta Bars': this.reggaeBars(ctx, posX, posY, span, maxH, scaleFactor, b); break;
      case 'Reggae Sunset Waves': this.reggaeSunset(ctx, width, posX, posY, span, maxH, scaleFactor, b, kick, t); break;
      case 'Reggae Dub Echo': this.reggaeDubEcho(ctx, posX, posY, span, maxH, scaleFactor, b); break;
      case 'Reggae Roots Circle': this.reggaeRoots(ctx, posX, posY, R, scaleFactor, b, kick, t); break;
      case 'Reggae Sun Rays': this.reggaeSunRays(ctx, posX, posY, R, scaleFactor, b, kick, t); break;
      case 'Reggae One Drop': this.reggaeOneDrop(ctx, posX, posY, R, scaleFactor, b, kick, t); break;
      case 'Reggae Skank Dots': this.reggaeSkankDots(ctx, posX, posY, span, maxH, scaleFactor, b, t); break;
      case 'Reggae Smoke Ripple': this.reggaeSmoke(ctx, posX, posY, R, scaleFactor, b, kick, t); break;

      // ─────────── Jazz ───────────
      case 'Jazz Smooth Waves': this.jazzWaves(ctx, posX, posY, span, maxH, scaleFactor, b, t); break;
      case 'Jazz Piano Keys': this.jazzPiano(ctx, posX, posY, span, maxH, scaleFactor, b); break;
      case 'Jazz Brass Bloom': this.jazzBloom(ctx, posX, posY, R, scaleFactor, b, kick, t); break;
      case 'Jazz Smoky Club': this.jazzSmoky(ctx, posX, posY, span, maxH, scaleFactor, b, t); break;
      case 'Jazz Vinyl Record': this.jazzVinyl(ctx, posX, posY, R, scaleFactor, b, kick, t); break;
      case 'Jazz Sax Ribbons': this.jazzRibbons(ctx, posX, posY, span, maxH, scaleFactor, b, t); break;
      case 'Jazz Midnight Skyline': this.jazzSkyline(ctx, posX, posY, span, maxH, scaleFactor, b, t); break;
      case 'Jazz Lounge Lights': this.jazzLounge(ctx, posX, posY, span, maxH, scaleFactor, b, t); break;
    }
    ctx.restore();
  }

  // ════════════════════════════════ EDM ════════════════════════════════

  /** Thick rounded neon pillars grow up AND down from a centre line, flash white on kicks. */
  private edmPillars(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, kick: number, c1: RGB, c2: RGB) {
    const n = 40;
    const gap = 6 * sf;
    const w = Math.max(4 * sf, span / n - gap);
    const x0 = x - (n * (w + gap) - gap) / 2;
    ctx.shadowBlur = 18 * sf;
    for (let i = 0; i < n; i++) {
      // mirror the spectrum so bass sits in the centre, treble at the edges
      const idx = Math.floor((Math.abs(i - (n - 1) / 2) / (n / 2)) * 56);
      const v = b.bins[Math.min(63, idx)];
      const h = Math.max(6 * sf, v * maxH * (1 + kick * 0.25));
      const col = mix(c1, c2, i / (n - 1));
      const hot = mix(col, [255, 255, 255], clamp01(kick * 0.9 * v));
      ctx.fillStyle = rgba(hot, 0.95);
      ctx.shadowColor = rgba(col, 0.9);
      const px = x0 + i * (w + gap);
      this.rr(ctx, px, y - h, w, h, w / 2);
      ctx.fill();
      this.rr(ctx, px, y + 4 * sf, w, h * 0.45, w / 2);
      ctx.globalAlpha *= 0.45;
      ctx.fill();
      ctx.globalAlpha /= 0.45;
    }
  }

  /** Concentric shockwave rings; a radial bar crown reacts to the spectrum, rings expand on bass. */
  private edmDropRings(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number, c1: RGB, c2: RGB) {
    const n = 72;
    const inner = R * (0.55 + b.bass * 0.18 + kick * 0.12);
    ctx.shadowBlur = 16 * sf;
    ctx.lineWidth = Math.max(2, 3.2 * sf);
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((Math.abs(i - n / 2) / (n / 2)) * 60)];
      const a = (i / n) * TAU - Math.PI / 2 + t * 0.15;
      const len = R * (0.08 + v * 0.55);
      const col = mix(c1, c2, v);
      ctx.strokeStyle = rgba(col, 0.95);
      ctx.shadowColor = rgba(col, 0.9);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
      ctx.lineTo(x + Math.cos(a) * (inner + len), y + Math.sin(a) * (inner + len));
      ctx.stroke();
    }
    // expanding rings keyed to song time, speed follows bass
    ctx.shadowBlur = 0;
    for (let k = 0; k < 4; k++) {
      const ph = (t * (0.55 + b.bass * 0.8) + k / 4) % 1;
      const rr = inner * (0.4 + ph * 1.5);
      ctx.strokeStyle = rgba(mix(c2, c1, ph), (1 - ph) * (0.35 + b.bass * 0.5));
      ctx.lineWidth = Math.max(1.5, (4 - ph * 3) * sf);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = rgba(mix(c1, [255, 255, 255], 0.5), 0.12 + b.bass * 0.35);
    ctx.beginPath();
    ctx.arc(x, y, inner * 0.92, 0, TAU);
    ctx.fill();
  }

  /** Concert laser beams sweeping from a floor point; angle and brightness follow the bins. */
  private edmLaserFan(ctx: Ctx, w: number, h: number, x: number, y: number, maxH: number, sf: number, b: Bands, t: number, c1: RGB, c2: RGB) {
    const beams = 24;
    const reach = Math.max(maxH * 2.2, h * 0.55);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'butt';
    for (let i = 0; i < beams; i++) {
      const v = b.bins[Math.floor((i / beams) * 60)];
      const sweep = Math.sin(t * (0.9 + (i % 5) * 0.15) + i) * 0.22;
      const ang = -Math.PI / 2 + ((i / (beams - 1)) - 0.5) * 2.1 + sweep * (0.4 + b.bass);
      const col = mix(c1, c2, i / (beams - 1));
      const len = reach * (0.25 + v * 0.85);
      const ex = x + Math.cos(ang) * len;
      const ey = y + Math.sin(ang) * len;
      const g = ctx.createLinearGradient(x, y, ex, ey);
      g.addColorStop(0, rgba(col, 0.9));
      g.addColorStop(1, rgba(col, 0));
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(1.5, (2 + v * 7) * sf);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = rgba([255, 255, 255], 0.5 + b.bass * 0.5);
    ctx.shadowBlur = 20 * sf;
    ctx.shadowColor = rgba(c1, 1);
    ctx.beginPath();
    ctx.arc(x, y, (5 + b.bass * 9) * sf, 0, TAU);
    ctx.fill();
  }

  /** Full-height light columns; strobe white flash when the bass hits hard. */
  private edmStrobe(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, kick: number, t: number, c1: RGB, c2: RGB) {
    const n = 24;
    const w = span / n;
    const x0 = x - span / 2;
    const flash = clamp01(Math.max(0, b.bass - 0.62) * 3 + kick * 0.8);
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((i / n) * 60)];
      const col = mix(c1, c2, (i / n + t * 0.05) % 1);
      const hh = maxH * (0.35 + v * 0.9);
      const g = ctx.createLinearGradient(0, y, 0, y - hh);
      g.addColorStop(0, rgba(col, 0.1 + v * 0.8));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x0 + i * w + w * 0.12, y - hh, w * 0.76, hh);
      ctx.fillStyle = rgba([255, 255, 255], 0.35 + v * 0.65);
      ctx.fillRect(x0 + i * w + w * 0.42, y - hh * (0.2 + v * 0.8), w * 0.16, hh * (0.2 + v * 0.8));
    }
    if (flash > 0.05) {
      const fg = ctx.createLinearGradient(0, y, 0, y - maxH * 1.3);
      fg.addColorStop(0, rgba([255, 255, 255], flash * 0.35));
      fg.addColorStop(1, rgba([255, 255, 255], 0));
      ctx.fillStyle = fg;
      ctx.fillRect(x0, y - maxH * 1.3, span, maxH * 1.3);
    }
    ctx.fillStyle = rgba(c1, 0.9);
    ctx.fillRect(x0, y, span, 3 * sf);
  }

  /** A big speaker cone: woofer pumps on bass, treble throws spikes, rotating ring marks. */
  private edmBassCannon(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number, c1: RGB, c2: RGB) {
    const cone = R * (0.42 + b.bass * 0.22 + kick * 0.15);
    ctx.shadowBlur = 24 * sf;
    ctx.shadowColor = rgba(c1, 0.9);
    ctx.strokeStyle = rgba(c1, 0.95);
    ctx.lineWidth = Math.max(3, 6 * sf);
    ctx.beginPath();
    ctx.arc(x, y, R * 0.9, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
    const g = ctx.createRadialGradient(x, y, cone * 0.1, x, y, cone);
    g.addColorStop(0, rgba(mix(c2, [255, 255, 255], 0.5), 0.95));
    g.addColorStop(0.55, rgba(c2, 0.75));
    g.addColorStop(1, rgba(c1, 0.35));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, cone, 0, TAU);
    ctx.fill();
    const spikes = 56;
    ctx.lineWidth = Math.max(1.5, 2.6 * sf);
    ctx.shadowBlur = 10 * sf;
    for (let i = 0; i < spikes; i++) {
      const v = b.bins[8 + (i % 48)];
      const a = (i / spikes) * TAU + t * 0.4;
      const r0 = R * 0.9 - 2 * sf;
      const len = (6 + v * 0.35 * R) * (0.6 + b.treble);
      ctx.strokeStyle = rgba(mix(c1, c2, v), 0.9);
      ctx.shadowColor = rgba(mix(c1, c2, v), 0.9);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      ctx.lineTo(x + Math.cos(a) * (r0 + len), y + Math.sin(a) * (r0 + len));
      ctx.stroke();
    }
  }

  /** Three stacked chrome synth lines with phase offsets, thicker on louder passages. */
  private edmSynthLines(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number, c1: RGB, c2: RGB) {
    const pts = 96;
    const x0 = x - span / 2;
    ctx.shadowBlur = 14 * sf;
    for (let L = 0; L < 3; L++) {
      const col = mix(c1, c2, L / 2);
      ctx.strokeStyle = rgba(col, 0.95 - L * 0.2);
      ctx.shadowColor = rgba(col, 0.9);
      ctx.lineWidth = Math.max(1.5, (4.5 - L * 1.2 + b.level * 4) * sf);
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const u = i / pts;
        const bin = b.bins[Math.min(63, Math.floor(Math.abs(u - 0.5) * 2 * 60))];
        const env = Math.sin(u * Math.PI);
        const yy = y - maxH * 0.5 - Math.sin(u * 14 + t * (2.2 + L) + L * 1.7) * bin * maxH * 0.55 * env - (L - 1) * 14 * sf * (1 + b.bass);
        if (i === 0) ctx.moveTo(x0, yy);
        else ctx.lineTo(x0 + u * span, yy);
      }
      ctx.stroke();
    }
  }

  /** Rotating nested hexagons; each vertex is pushed outward by a spectrum bin. */
  private edmHexReactor(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number, c1: RGB, c2: RGB) {
    ctx.shadowBlur = 14 * sf;
    for (let ring = 0; ring < 4; ring++) {
      const base = R * (0.3 + ring * 0.2) * (1 + kick * 0.08);
      const rot = t * (0.3 + ring * 0.12) * (ring % 2 ? -1 : 1);
      const col = mix(c1, c2, ring / 3);
      ctx.strokeStyle = rgba(col, 0.95 - ring * 0.12);
      ctx.shadowColor = rgba(col, 0.9);
      ctx.lineWidth = Math.max(1.5, (4 - ring * 0.6) * sf);
      ctx.beginPath();
      const per = 6;
      const sub = 4;
      for (let s = 0; s < per * sub; s++) {
        const v0 = Math.floor(s / sub);
        const f = (s % sub) / sub;
        const a0 = (v0 / per) * TAU + rot;
        const a1 = ((v0 + 1) / per) * TAU + rot;
        const ex = Math.cos(a0) * (1 - f) + Math.cos(a1) * f;
        const ey = Math.sin(a0) * (1 - f) + Math.sin(a1) * f;
        const v = b.bins[(s * 3 + ring * 11) % 64];
        const rr = base * (1 + v * 0.35);
        const px = x + ex * rr;
        const py = y + ey * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = rgba(c1, 0.15 + b.bass * 0.5);
    ctx.beginPath();
    ctx.arc(x, y, R * 0.22 * (1 + b.bass * 0.5), 0, TAU);
    ctx.fill();
  }

  /** Segmented LED equalizer with peak caps, hot pink-to-cyan gradient. */
  private edmLedWall(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, c1: RGB, c2: RGB) {
    const cols = 32;
    const rows = 14;
    const gap = 3 * sf;
    const cw = span / cols - gap;
    const rh = Math.max(3 * sf, maxH / rows - gap);
    const x0 = x - span / 2;
    for (let i = 0; i < cols; i++) {
      const v = b.bins[Math.floor((i / cols) * 62)];
      const lit = Math.round(v * rows);
      for (let r = 0; r < rows; r++) {
        const on = r < lit;
        const col = mix(c1, c2, r / (rows - 1));
        ctx.fillStyle = on ? rgba(col, 0.95) : rgba(col, 0.07);
        ctx.fillRect(x0 + i * (cw + gap), y - (r + 1) * (rh + gap), cw, rh);
      }
      if (lit > 0) {
        ctx.fillStyle = rgba([255, 255, 255], 0.95);
        ctx.fillRect(x0 + i * (cw + gap), y - (Math.min(rows, lit + 1) + 0) * (rh + gap), cw, rh * 0.5);
      }
    }
  }

  // ════════════════════════════════ REGGAE ════════════════════════════════

  /** Rounded bars coloured green → gold → red by height, like a rasta flag stripe. */
  private reggaeBars(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands) {
    const n = 36;
    const gap = 7 * sf;
    const w = Math.max(5 * sf, span / n - gap);
    const x0 = x - (n * (w + gap) - gap) / 2;
    const g = ctx.createLinearGradient(0, y, 0, y - maxH * 1.05);
    g.addColorStop(0, RASTA_HEX[0]);
    g.addColorStop(0.5, RASTA_HEX[1]);
    g.addColorStop(1, RASTA_HEX[2]);
    ctx.fillStyle = g;
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((i / n) * 60)];
      const h = Math.max(8 * sf, v * maxH);
      this.rr(ctx, x0 + i * (w + gap), y - h, w, h, w / 2);
      ctx.fill();
    }
    // star caps in gold
    ctx.fillStyle = 'rgba(250,204,21,0.95)';
    for (let i = 0; i < n; i += 3) {
      const v = b.bins[Math.floor((i / n) * 60)];
      const h = Math.max(8 * sf, v * maxH);
      ctx.beginPath();
      ctx.arc(x0 + i * (w + gap) + w / 2, y - h - 9 * sf, 3 * sf, 0, TAU);
      ctx.fill();
    }
  }

  /** Three layered waves in red/gold/green under a sun that rises with the bass. */
  private reggaeSunset(ctx: Ctx, width: number, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, kick: number, t: number) {
    const sunR = maxH * (0.42 + b.bass * 0.14 + kick * 0.08);
    const sy = y - maxH * 0.62 - b.bass * maxH * 0.1;
    const sg = ctx.createRadialGradient(x, sy, sunR * 0.1, x, sy, sunR * 1.6);
    sg.addColorStop(0, 'rgba(254,240,138,0.95)');
    sg.addColorStop(0.45, 'rgba(250,204,21,0.8)');
    sg.addColorStop(1, 'rgba(220,38,38,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(x, sy, sunR * 1.6, 0, TAU);
    ctx.fill();
    const x0 = x - span / 2;
    const pts = 80;
    for (let L = 2; L >= 0; L--) {
      const col = RASTA[L]; // front = green, middle = gold, back = red
      ctx.fillStyle = rgba(col, 0.88 - L * 0.06);
      ctx.beginPath();
      ctx.moveTo(x0, y + 4 * sf);
      for (let i = 0; i <= pts; i++) {
        const u = i / pts;
        const bin = b.bins[Math.floor(Math.abs(u - 0.5) * 2 * 56)];
        const yy = y - (L * 0.12 + 0.06) * maxH - bin * maxH * (0.34 - L * 0.06) - Math.sin(u * 8 + t * (1 + L * 0.5) + L) * 7 * sf;
        ctx.lineTo(x0 + u * span, yy);
      }
      ctx.lineTo(x0 + span, y + 4 * sf);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** Dub-style echo: every bar repeats to the right as fading, shrinking copies. */
  private reggaeDubEcho(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands) {
    const n = 28;
    const w = Math.max(5 * sf, span / (n * 1.45));
    const x0 = x - span / 2;
    for (let e = 3; e >= 0; e--) {
      const off = e * w * 0.9;
      const k = 1 - e * 0.22;
      for (let i = 0; i < n; i++) {
        const v = b.bins[Math.floor((i / n) * 60)];
        const h = Math.max(6 * sf, v * maxH * k);
        const col = ramp(RASTA, v);
        ctx.fillStyle = rgba(col, (e === 0 ? 0.95 : 0.4 - e * 0.09));
        this.rr(ctx, x0 + i * (span / n) + off, y - h, w, h, w * 0.4);
        ctx.fill();
      }
    }
  }

  /** Radial crown split in three arcs (green / gold / red) that slowly turn like a roots wheel. */
  private reggaeRoots(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number) {
    const n = 60;
    const inner = R * (0.52 + b.bass * 0.1 + kick * 0.08);
    ctx.lineWidth = Math.max(3, 5.5 * sf);
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((Math.abs(i - n / 2) / (n / 2)) * 60)];
      const a = (i / n) * TAU - Math.PI / 2 + t * 0.2;
      const col = RASTA[Math.floor((i / n) * 3) % 3];
      const len = R * (0.07 + v * 0.5);
      ctx.strokeStyle = rgba(col, 0.95);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
      ctx.lineTo(x + Math.cos(a) * (inner + len), y + Math.sin(a) * (inner + len));
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(2, 3 * sf);
    ctx.strokeStyle = rgba(RASTA[1], 0.85);
    ctx.beginPath();
    ctx.arc(x, y, inner * 0.9, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = rgba(RASTA[1], 0.15 + b.bass * 0.25);
    ctx.beginPath();
    ctx.arc(x, y, inner * 0.85, 0, TAU);
    ctx.fill();
  }

  /** A sun with long tapered rays, each ray length driven by a bin; gold → orange → red. */
  private reggaeSunRays(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number) {
    const rays = 40;
    const core = R * (0.38 + b.bass * 0.12 + kick * 0.08);
    for (let i = 0; i < rays; i++) {
      const v = b.bins[Math.floor((Math.abs(i - rays / 2) / (rays / 2)) * 58)];
      const a = (i / rays) * TAU + t * 0.12;
      const len = R * (0.18 + v * 0.8);
      const half = (TAU / rays) * 0.28;
      const col = ramp([RASTA[1], [249, 115, 22], RASTA[2]], v);
      ctx.fillStyle = rgba(col, 0.9);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a - half) * core, y + Math.sin(a - half) * core);
      ctx.lineTo(x + Math.cos(a) * (core + len), y + Math.sin(a) * (core + len));
      ctx.lineTo(x + Math.cos(a + half) * core, y + Math.sin(a + half) * core);
      ctx.closePath();
      ctx.fill();
    }
    const g = ctx.createRadialGradient(x, y, 0, x, y, core);
    g.addColorStop(0, 'rgba(254,249,195,1)');
    g.addColorStop(1, 'rgba(250,204,21,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, core, 0, TAU);
    ctx.fill();
  }

  /** "One drop": big heartbeat circles that thump on the strong beat in rasta colours. */
  private reggaeOneDrop(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number) {
    for (let k = 0; k < 3; k++) {
      const col = RASTA[k];
      const pulse = clamp01(b.bass * 1.15 + kick * 0.8);
      const r = R * (0.3 + k * 0.22) * (1 + pulse * (0.22 - k * 0.05));
      ctx.lineWidth = Math.max(3, (10 - k * 2) * sf);
      ctx.strokeStyle = rgba(col, 0.9);
      ctx.fillStyle = rgba(col, 0.1 + (2 - k) * 0.05 + pulse * 0.1);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    // orbiting seeds read the mids/treble
    for (let i = 0; i < 12; i++) {
      const v = b.bins[10 + i * 4];
      const a = (i / 12) * TAU + t * 0.5;
      const r = R * 0.95;
      ctx.fillStyle = rgba(RASTA[i % 3], 0.9);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, (3 + v * 12) * sf, 0, TAU);
      ctx.fill();
    }
  }

  /** Rows of dots; off-beat "skank" bounce - odd columns lag half a cycle behind. */
  private reggaeSkankDots(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number) {
    const cols = 30;
    const rows = 10;
    const cw = span / cols;
    const x0 = x - span / 2 + cw / 2;
    const rad = Math.min(cw * 0.36, (maxH / rows) * 0.4);
    for (let i = 0; i < cols; i++) {
      const v = b.bins[Math.floor((i / cols) * 60)];
      const sk = (i % 2 === 0 ? 1 : 0.55 + 0.45 * Math.abs(Math.sin(t * 5)));
      const lit = Math.round(v * rows * sk);
      for (let r = 0; r < rows; r++) {
        const col = ramp(RASTA, r / (rows - 1));
        ctx.fillStyle = r < lit ? rgba(col, 0.95) : rgba(col, 0.1);
        ctx.beginPath();
        ctx.arc(x0 + i * cw, y - r * (maxH / rows) - rad, rad, 0, TAU);
        ctx.fill();
      }
    }
  }

  /** Soft translucent smoke rings billow outward in warm rasta tones. */
  private reggaeSmoke(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number) {
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 9; k++) {
      const ph = (t * (0.18 + b.level * 0.35) + k / 9) % 1;
      const r = R * (0.2 + ph * 1.1) * (1 + kick * 0.1);
      const wob = Math.sin(t * 1.3 + k * 2.1) * R * 0.1;
      const cx = x + wob;
      const cy = y - ph * R * 0.5;
      const col = RASTA[k % 3];
      const g = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(0.75, rgba(col, (1 - ph) * (0.18 + b.mid * 0.4)));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    const n = 48;
    ctx.lineWidth = Math.max(2, 3.5 * sf);
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((Math.abs(i - n / 2) / (n / 2)) * 58)];
      const a = (i / n) * TAU - Math.PI / 2;
      ctx.strokeStyle = rgba(RASTA[i % 3], 0.9);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * R * 0.6, y + Math.sin(a) * R * 0.6);
      ctx.lineTo(x + Math.cos(a) * R * (0.62 + v * 0.35), y + Math.sin(a) * R * (0.62 + v * 0.35));
      ctx.stroke();
    }
  }

  // ════════════════════════════════ JAZZ ════════════════════════════════

  /** Two silky filled waves (smooth quadratic curves) in brass tones. */
  private jazzWaves(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number) {
    const pts = 28;
    const x0 = x - span / 2;
    for (let L = 0; L < 2; L++) {
      const ys: number[] = [];
      for (let i = 0; i <= pts; i++) {
        const u = i / pts;
        const bin = b.bins[Math.floor(Math.abs(u - 0.5) * 2 * 56)];
        ys.push(y - maxH * 0.15 - bin * maxH * (0.9 - L * 0.28) - Math.sin(u * 5 + t * (0.8 + L * 0.4) + L * 2) * 10 * sf);
      }
      const g = ctx.createLinearGradient(0, y - maxH, 0, y);
      g.addColorStop(0, rgba(BRASS[L === 0 ? 3 : 2], 0.9 - L * 0.25));
      g.addColorStop(1, rgba(BRASS[L === 0 ? 1 : 0], 0.15));
      ctx.fillStyle = g;
      ctx.strokeStyle = rgba(BRASS[3], 0.9 - L * 0.3);
      ctx.lineWidth = Math.max(1.5, 3 * sf);
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0, ys[0]);
      this.smoothPath(ctx, x0, span, ys);
      ctx.lineTo(x0 + span, y);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x0, ys[0]);
      this.smoothPath(ctx, x0, span, ys);
      ctx.stroke();
    }
  }

  /** A piano keyboard: white keys + black keys press down according to the spectrum. */
  private jazzPiano(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands) {
    const whites = 28;
    const kw = span / whites;
    const kh = Math.max(40 * sf, maxH * 0.7);
    const x0 = x - span / 2;
    const top = y - kh;
    for (let i = 0; i < whites; i++) {
      const v = b.bins[Math.floor((i / whites) * 60)];
      const press = v * 14 * sf;
      const g = ctx.createLinearGradient(0, top, 0, y);
      g.addColorStop(0, rgba(mix([254, 243, 199], JAZZ_AMBER, v), 1));
      g.addColorStop(1, rgba(mix([245, 245, 244], BRASS[2], v * 0.7), 1));
      ctx.fillStyle = g;
      this.rr(ctx, x0 + i * kw + 1, top + press, kw - 2, kh - press, 4 * sf);
      ctx.fill();
    }
    const pattern = [1, 1, 0, 1, 1, 1, 0];
    for (let i = 0; i < whites - 1; i++) {
      if (!pattern[i % 7]) continue;
      const v = b.bins[Math.floor(((i + 0.5) / whites) * 60)];
      const bw = kw * 0.58;
      const bh = kh * 0.6;
      ctx.fillStyle = rgba(mix([24, 24, 27], JAZZ_WINE, v), 1);
      this.rr(ctx, x0 + (i + 1) * kw - bw / 2, top + v * 8 * sf, bw, bh - v * 8 * sf, 3 * sf);
      ctx.fill();
    }
    ctx.fillStyle = rgba(BRASS[0], 0.9);
    ctx.fillRect(x0, top - 6 * sf, span, 6 * sf);
  }

  /** Smooth petal bloom — each petal is a bezier whose length is one bin; brass gradient. */
  private jazzBloom(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number) {
    const petals = 24;
    const core = R * (0.2 + b.bass * 0.08);
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < petals; i++) {
        const v = b.bins[Math.floor((Math.abs(i - petals / 2) / (petals / 2)) * 58)];
        const a = (i / petals) * TAU + t * (layer ? -0.08 : 0.1) + layer * (Math.PI / petals);
        const len = R * (0.35 + v * 0.75) * (layer ? 0.72 : 1) * (1 + kick * 0.08);
        const wid = (TAU / petals) * 0.55;
        const col = ramp(BRASS, 0.25 + v * 0.75);
        ctx.fillStyle = rgba(col, layer ? 0.55 : 0.8);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * core, y + Math.sin(a) * core);
        ctx.quadraticCurveTo(
          x + Math.cos(a - wid) * (core + len * 0.6), y + Math.sin(a - wid) * (core + len * 0.6),
          x + Math.cos(a) * (core + len), y + Math.sin(a) * (core + len)
        );
        ctx.quadraticCurveTo(
          x + Math.cos(a + wid) * (core + len * 0.6), y + Math.sin(a + wid) * (core + len * 0.6),
          x + Math.cos(a) * core, y + Math.sin(a) * core
        );
        ctx.fill();
      }
    }
    ctx.fillStyle = rgba(BRASS[3], 0.95);
    ctx.beginPath();
    ctx.arc(x, y, core * 0.75, 0, TAU);
    ctx.fill();
  }

  /** Wide blurred bars glowing like stage lights seen through cigar smoke. */
  private jazzSmoky(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number) {
    const n = 14;
    const w = span / n;
    const x0 = x - span / 2;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((i / n) * 58)];
      const h = maxH * (0.25 + v * 0.85);
      const col = i % 3 === 0 ? JAZZ_WINE : i % 3 === 1 ? JAZZ_AMBER : JAZZ_TEAL;
      const sway = Math.sin(t * 0.8 + i * 1.3) * 8 * sf;
      const cx = x0 + i * w + w / 2 + sway;
      const g = ctx.createLinearGradient(0, y, 0, y - h);
      g.addColorStop(0, rgba(col, 0.45 + v * 0.4));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, y - h / 2, w * 0.46, h / 2, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** A rotating vinyl record whose grooves ripple with the music; label glows with the bass. */
  private jazzVinyl(ctx: Ctx, x: number, y: number, R: number, sf: number, b: Bands, kick: number, t: number) {
    const rot = t * 0.9;
    ctx.fillStyle = 'rgba(10,10,14,0.92)';
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.fill();
    for (let g = 0; g < 9; g++) {
      const gr = R * (0.38 + g * 0.065);
      ctx.strokeStyle = rgba(BRASS[2], 0.1 + b.bins[g * 6] * 0.6);
      ctx.lineWidth = Math.max(1, 1.6 * sf);
      ctx.beginPath();
      for (let s = 0; s <= 90; s++) {
        const a = (s / 90) * TAU + rot;
        const rr = gr + Math.sin(a * 6 + g) * b.bins[g * 6 + 2] * 4 * sf;
        const px = x + Math.cos(a) * rr;
        const py = y + Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // light glint
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, R, rot - 0.4, rot + 0.15);
    ctx.fill();
    const label = R * (0.28 + b.bass * 0.04 + kick * 0.03);
    ctx.fillStyle = rgba(mix(JAZZ_WINE, JAZZ_AMBER, b.bass), 1);
    ctx.beginPath();
    ctx.arc(x, y, label, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(JAZZ_NIGHT, 1);
    ctx.beginPath();
    ctx.arc(x, y, label * 0.12, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(BRASS[3], 0.8);
    ctx.lineWidth = Math.max(1.5, 3 * sf);
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.stroke();
  }

  /** Three flowing brass ribbons that swell with low, mid and high energy. */
  private jazzRibbons(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number) {
    const x0 = x - span / 2;
    const pts = 36;
    const amps = [b.bass, b.mid, b.treble];
    for (let L = 0; L < 3; L++) {
      const ys: number[] = [];
      const amp = 0.2 + amps[L] * 0.9;
      for (let i = 0; i <= pts; i++) {
        const u = i / pts;
        ys.push(y - maxH * 0.5 + Math.sin(u * (3 + L * 1.4) * Math.PI + t * (0.9 + L * 0.35) + L * 2.2) * maxH * 0.42 * amp * Math.sin(Math.min(1, u * 1.06) * Math.PI));
      }
      ctx.strokeStyle = rgba(ramp(BRASS, 0.35 + L * 0.3), 0.9 - L * 0.15);
      ctx.lineWidth = Math.max(3, (14 - L * 3 + amps[L] * 14) * sf);
      ctx.beginPath();
      ctx.moveTo(x0, ys[0]);
      this.smoothPath(ctx, x0, span, ys);
      ctx.stroke();
      ctx.strokeStyle = rgba(BRASS[3], 0.55);
      ctx.lineWidth = Math.max(1, 2 * sf);
      ctx.stroke();
    }
  }

  /** City skyline silhouette; each tower is a bin, lit windows climb with the level. */
  private jazzSkyline(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number) {
    const n = 22;
    const w = span / n;
    const x0 = x - span / 2;
    for (let i = 0; i < n; i++) {
      const v = b.bins[Math.floor((i / n) * 58)];
      const baseH = maxH * (0.25 + hash(i * 3.7) * 0.4);
      const h = baseH + v * maxH * 0.45;
      const bx = x0 + i * w;
      ctx.fillStyle = rgba(mix(JAZZ_NIGHT, [30, 41, 90], 0.35 + hash(i) * 0.4), 0.97);
      ctx.fillRect(bx + 1, y - h, w - 2, h);
      const rowsN = Math.max(1, Math.floor(h / (14 * sf)));
      const colsN = Math.max(1, Math.floor((w - 6 * sf) / (9 * sf)));
      const litRows = Math.floor(rowsN * (0.25 + v * 0.75));
      for (let r = 0; r < rowsN; r++) {
        for (let c = 0; c < colsN; c++) {
          const on = r < litRows && hash(i * 31 + r * 7 + c) > 0.35;
          ctx.fillStyle = on ? rgba(JAZZ_AMBER, 0.85) : 'rgba(255,255,255,0.04)';
          ctx.fillRect(bx + 4 * sf + c * 9 * sf, y - h + 6 * sf + r * 14 * sf, 5 * sf, 7 * sf);
        }
      }
    }
    // moon
    ctx.fillStyle = rgba([254, 243, 199], 0.9);
    ctx.beginPath();
    ctx.arc(x0 + span * 0.86, y - maxH * 1.12, (10 + b.bass * 6) * sf, 0, TAU);
    ctx.fill();
  }

  /** Warm bokeh lounge lamps on a gentle wave; diameter is the bin, hue drifts amber ↔ wine ↔ teal. */
  private jazzLounge(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, b: Bands, t: number) {
    const n = 22;
    const x0 = x - span / 2;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const v = b.bins[Math.floor(u * 58)];
      const cy = y - maxH * 0.5 + Math.sin(u * 7 + t * 0.9) * maxH * 0.26;
      const r = (12 + v * 54) * sf;
      const col = ramp([JAZZ_AMBER, JAZZ_WINE, JAZZ_TEAL, JAZZ_AMBER], (u + t * 0.03) % 1);
      const g = ctx.createRadialGradient(x0 + u * span, cy, 0, x0 + u * span, cy, r);
      g.addColorStop(0, rgba(col, 0.75));
      g.addColorStop(0.7, rgba(col, 0.3));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x0 + u * span, cy, r, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ───────────────────────── shape utils ─────────────────────────
  private rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  /** Midpoint quadratic smoothing through evenly-spaced samples (path must already be at ys[0]). */
  private smoothPath(ctx: Ctx, x0: number, span: number, ys: number[]) {
    const n = ys.length - 1;
    for (let i = 1; i < n; i++) {
      const cx = x0 + (i / n) * span;
      const cy = ys[i];
      const nx = x0 + ((i + 0.5) / n) * span;
      const ny = (ys[i] + ys[i + 1]) / 2;
      ctx.quadraticCurveTo(cx, cy, nx, ny);
    }
    ctx.lineTo(x0 + span, ys[n]);
  }
}
