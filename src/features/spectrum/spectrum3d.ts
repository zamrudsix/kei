import type { SpectrumConfig } from '../../lib/types/project';

/**
 * Spectrum3DRenderer — pseudo-3D (software projection) audio visualizers for Canvas 2D.
 *
 * Works identically in the preview canvas and in the export render worker because it only
 * needs a 2D context. Everything is driven by the SONG clock (`songTime`) instead of
 * Date.now(), so rotation / scrolling / ripples are deterministic: paused preview = frozen
 * scene, and exported video frames line up exactly with the music even when the export
 * renders faster than real time.
 *
 * What "follows the song" here:
 *   - level : smoothed overall loudness (drives rotation speed, wobble, glow)
 *   - kick  : beat-map pulse (drives core size, camera push, ripples)
 *   - bins  : 64 smoothed spectrum bands (drive spikes, terrain, bars, shards, ...)
 *   - time  : song position (drives sway and scrolling)
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type RGB = [number, number, number];

export const SPECTRUM_3D_STYLES = [
  '3D Spike Sphere',
  '3D Particle Globe',
  '3D Liquid Orb',
  '3D Synthwave Terrain',
  '3D Ridgeline Pulse',
  '3D Bar City',
  '3D Cylinder Bars',
  '3D Tunnel Rings',
  '3D Crystal Core',
  '3D Galaxy Vortex',
  '3D Torus Pulse',
] as const;

const STYLE_SET = new Set<string>(SPECTRUM_3D_STYLES);
export function isSpectrum3DStyle(style: string): boolean {
  return STYLE_SET.has(style);
}

const TAU = Math.PI * 2;
const BINS = 64;

// ───────────────────────── colour helpers ─────────────────────────

const colorCache = new Map<string, RGB>();
const DEFAULT_C1: RGB = [0, 245, 212];
const DEFAULT_C2: RGB = [247, 37, 133];

function parseColor(input: string | undefined, fallback: RGB): RGB {
  if (!input) return fallback;
  const hit = colorCache.get(input);
  if (hit) return hit;
  let out = fallback;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    out = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  colorCache.set(input, out);
  return out;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const clampInt = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.round(v)));
const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash1 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function mixRGB(a: RGB, b: RGB, t: number): RGB {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
function lit(c: RGB, k: number): RGB {
  return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
}
function rgba(c: RGB, a: number): string {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a < 0 ? 0 : a > 1 ? 1 : a})`;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────── audio sync ─────────────────────────

class AudioSync {
  bins = new Float32Array(BINS);
  /** Heavily smoothed copy of bins for organic shapes (orb, torus, tunnel, ...) */
  soft = new Float32Array(BINS);
  level = 0;
  kick = 0;
  time = 0;
  dt = 0;
  spin = 0;
  rippleT = -100;
  private target = new Float32Array(BINS);
  private tmp = new Float32Array(BINS);
  private lastT = NaN;
  private armed = false;

  update(
    freq: ArrayLike<number>,
    beatFactor: number,
    songTime: number | undefined,
    kickGain: number
  ) {
    // 1. Clock: song time if provided (deterministic), wall clock only as a fallback.
    let t: number;
    if (songTime !== undefined && Number.isFinite(songTime)) {
      t = songTime;
    } else {
      t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    }
    let dt = t - this.lastT;
    if (!(dt > 0) || dt > 0.25) dt = 0; // paused, rewound, seeked, or first frame
    this.lastT = t;
    this.time = t;
    this.dt = dt;

    // 2. Resample to 64 bands. The analyzer's 128 bins ramp up with its Hann window, so
    //    compensate lightly to keep the bands even.
    const n = freq.length;
    const compensate = n === 128;
    for (let i = 0; i < BINS; i++) {
      const a = Math.floor((i * n) / BINS);
      const b = Math.max(a + 1, Math.floor(((i + 1) * n) / BINS));
      let sum = 0;
      let cnt = 0;
      for (let k = a; k < b && k < n; k++) {
        sum += freq[k];
        cnt++;
      }
      let v = cnt > 0 ? sum / (cnt * 255) : 0;
      if (compensate) {
        const s = Math.sin((Math.PI * (4 * i + 1)) / 1023);
        const ramp = (s * s) / 0.5;
        v /= 0.4 + 0.6 * ramp;
      }
      this.target[i] = clamp01(v);
    }

    // 3. Spatial + temporal smoothing (fast attack, slow release)
    const sm = dt > 0 ? Math.min(dt, 0.1) : 0.05;
    const up = 1 - Math.exp(-sm / 0.035);
    const dn = 1 - Math.exp(-sm / 0.18);
    let total = 0;
    for (let i = 0; i < BINS; i++) {
      const l = this.target[i === 0 ? 0 : i - 1];
      const r = this.target[i === BINS - 1 ? BINS - 1 : i + 1];
      const v = 0.25 * l + 0.5 * this.target[i] + 0.25 * r;
      const cur = this.bins[i];
      const next = cur + (v - cur) * (v > cur ? up : dn);
      this.bins[i] = next;
      total += next;
    }
    this.level = clamp01((total / BINS) * 1.2);

    this.soft.set(this.bins);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < BINS; i++) {
        this.tmp[i] =
          0.25 * this.soft[i === 0 ? 0 : i - 1] + 0.5 * this.soft[i] + 0.25 * this.soft[i === BINS - 1 ? BINS - 1 : i + 1];
      }
      this.soft.set(this.tmp);
    }

    // 4. Beat pulse from the beat map (1.0 .. ~1.25 -> 0 .. 1)
    const rawKick = Math.min(1.25, Math.max(0, (beatFactor - 1) / 0.25));
    this.kick = rawKick * kickGain;
    if (rawKick > 0.8) {
      if (!this.armed) {
        this.armed = true;
        this.rippleT = t;
      }
    } else if (rawKick < 0.35) {
      this.armed = false;
    }

    // 5. Energy-driven rotation: loud/kick parts spin faster; paused = frozen (dt = 0)
    this.spin += dt * (0.28 + 1.1 * this.level + 0.9 * this.kick);
  }

  /** Linear-interpolated band value for u in [0,1] */
  band(u: number, smooth = false): number {
    const arr = smooth ? this.soft : this.bins;
    const x = clamp01(u) * (BINS - 1);
    const i = Math.floor(x);
    const f = x - i;
    const a = arr[i];
    const b = arr[i + 1 > BINS - 1 ? BINS - 1 : i + 1];
    return a + (b - a) * f;
  }

  /** Symmetric lookup: u=0 and u=1 map to the same band, u=0.5 is the far end. */
  mirror(u: number, smooth = false): number {
    const w = u - Math.floor(u);
    return this.band(w < 0.5 ? w * 2 : (1 - w) * 2, smooth);
  }
}

// ───────────────────────── 3D camera ─────────────────────────

class Cam {
  ox = 0;
  oy = 0;
  unit = 1;
  dist = 3.4;
  // outputs of p()
  rx = 0;
  ry = 0;
  rz = 0;
  sx = 0;
  sy = 0;
  k = 1;
  private cyw = 1;
  private syw = 0;
  private cp = 1;
  private sp = 0;
  private cr = 1;
  private sr = 0;

  set(ox: number, oy: number, unit: number, dist: number, yaw: number, pitch: number, roll: number) {
    this.ox = ox;
    this.oy = oy;
    this.unit = unit;
    this.dist = dist;
    this.cyw = Math.cos(yaw);
    this.syw = Math.sin(yaw);
    this.cp = Math.cos(pitch);
    this.sp = Math.sin(pitch);
    this.cr = Math.cos(roll);
    this.sr = Math.sin(roll);
  }

  /** y is up, +z points away from the viewer. Positive pitch looks down on the scene. */
  p(x: number, y: number, z: number) {
    const x1 = x * this.cyw + z * this.syw;
    const z1 = -x * this.syw + z * this.cyw;
    const y1 = y * this.cp + z1 * this.sp;
    const z2 = -y * this.sp + z1 * this.cp;
    const x2 = x1 * this.cr - y1 * this.sr;
    const y2 = x1 * this.sr + y1 * this.cr;
    this.rx = x2;
    this.ry = y2;
    this.rz = z2;
    const d = this.dist + z2;
    const k = this.dist / (d > 0.1 ? d : 0.1);
    this.k = k;
    this.sx = this.ox + x2 * this.unit * k;
    this.sy = this.oy - y2 * this.unit * k;
  }
}

// ───────────────────────── batching helpers ─────────────────────────

class SegBuf {
  private data: Float32Array[];
  private count: Int32Array;
  private buckets: number;
  constructor(buckets: number, cap: number) {
    this.buckets = buckets;
    this.data = Array.from({ length: buckets }, () => new Float32Array(cap * 4));
    this.count = new Int32Array(buckets);
  }
  reset() {
    this.count.fill(0);
  }
  add(b: number, x1: number, y1: number, x2: number, y2: number) {
    const i = b < 0 ? 0 : b >= this.buckets ? this.buckets - 1 : b;
    const c = this.count[i];
    const d = this.data[i];
    if ((c + 1) * 4 > d.length) return;
    const o = c * 4;
    d[o] = x1;
    d[o + 1] = y1;
    d[o + 2] = x2;
    d[o + 3] = y2;
    this.count[i] = c + 1;
  }
  flush(ctx: Ctx, style: (bucket: number) => void) {
    for (let b = 0; b < this.buckets; b++) {
      const c = this.count[b];
      if (c === 0) continue;
      style(b);
      const d = this.data[b];
      ctx.beginPath();
      for (let i = 0; i < c; i++) {
        const o = i * 4;
        ctx.moveTo(d[o], d[o + 1]);
        ctx.lineTo(d[o + 2], d[o + 3]);
      }
      ctx.stroke();
    }
    this.reset();
  }
}

class DotBuf {
  private data: Float32Array[];
  private count: Int32Array;
  private buckets: number;
  constructor(buckets: number, cap: number) {
    this.buckets = buckets;
    this.data = Array.from({ length: buckets }, () => new Float32Array(cap * 3));
    this.count = new Int32Array(buckets);
  }
  reset() {
    this.count.fill(0);
  }
  add(b: number, x: number, y: number, r: number) {
    const i = b < 0 ? 0 : b >= this.buckets ? this.buckets - 1 : b;
    const c = this.count[i];
    const d = this.data[i];
    if ((c + 1) * 3 > d.length) return;
    const o = c * 3;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = r;
    this.count[i] = c + 1;
  }
  flush(ctx: Ctx, style: (bucket: number) => void) {
    for (let b = 0; b < this.buckets; b++) {
      const c = this.count[b];
      if (c === 0) continue;
      style(b);
      const d = this.data[b];
      ctx.beginPath();
      for (let i = 0; i < c; i++) {
        const o = i * 3;
        ctx.moveTo(d[o] + d[o + 2], d[o + 1]);
        ctx.arc(d[o], d[o + 1], d[o + 2], 0, TAU);
      }
      ctx.fill();
    }
    this.reset();
  }
}

/** Scrolling history of spectrum snapshots: new rows spawn far away and travel toward the camera. */
class RowHistory {
  rows: Float32Array[];
  frac = 0;
  serial = 0;
  primed = false;
  constructor(n: number, cols: number) {
    this.rows = Array.from({ length: n }, () => new Float32Array(cols));
  }
  prime(fill: (row: Float32Array, serial: number) => void) {
    for (const r of this.rows) fill(r, ++this.serial);
    this.primed = true;
  }
  advance(dt: number, rate: number, fill: (row: Float32Array, serial: number) => void) {
    this.frac += dt * rate;
    let guard = 0;
    while (this.frac >= 1 && guard++ < 8) {
      this.frac -= 1;
      const r = this.rows.shift()!;
      fill(r, ++this.serial);
      this.rows.push(r);
    }
    if (this.frac >= 1) this.frac = 0;
  }
}

// ───────────────────────── static geometry ─────────────────────────

function buildFibonacci(n: number): Float32Array {
  // [x, y, z, lon] per point
  const out = new Float32Array(n * 4);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = i * golden;
    const x = Math.cos(phi) * r;
    const z = Math.sin(phi) * r;
    out[i * 4] = x;
    out[i * 4 + 1] = y;
    out[i * 4 + 2] = z;
    out[i * 4 + 3] = Math.atan2(x, z);
  }
  return out;
}

interface Icosphere {
  base: Float32Array; // 12 verts
  edges: Int32Array; // unique edges of the base icosahedron
  verts: Float32Array; // subdivided verts
  faces: Int32Array; // 3 indices per face
  faceCount: number;
}

function buildIcosphere(): Icosphere {
  const t = (1 + Math.sqrt(5)) / 2;
  const raw: number[][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];
  const norm = (v: number[]): number[] => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const verts: number[][] = raw.map(norm);
  const baseFaces: number[][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const base = new Float32Array(12 * 3);
  for (let i = 0; i < 12; i++) {
    base[i * 3] = verts[i][0];
    base[i * 3 + 1] = verts[i][1];
    base[i * 3 + 2] = verts[i][2];
  }
  const edgeSet = new Set<string>();
  const edgeList: number[] = [];
  for (const f of baseFaces) {
    for (let k = 0; k < 3; k++) {
      const a = f[k];
      const b = f[(k + 1) % 3];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edgeSet.has(key)) {
        edgeSet.add(key);
        edgeList.push(a, b);
      }
    }
  }
  // one subdivision level -> 80 faces
  const cache = new Map<string, number>();
  const mid = (a: number, b: number): number => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const m = norm([
      (verts[a][0] + verts[b][0]) / 2,
      (verts[a][1] + verts[b][1]) / 2,
      (verts[a][2] + verts[b][2]) / 2,
    ]);
    verts.push(m);
    cache.set(key, verts.length - 1);
    return verts.length - 1;
  };
  const faces: number[] = [];
  for (const [a, b, c] of baseFaces) {
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    faces.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const vFlat = new Float32Array(verts.length * 3);
  verts.forEach((v, i) => {
    vFlat[i * 3] = v[0];
    vFlat[i * 3 + 1] = v[1];
    vFlat[i * 3 + 2] = v[2];
  });
  return {
    base,
    edges: Int32Array.from(edgeList),
    verts: vFlat,
    faces: Int32Array.from(faces),
    faceCount: faces.length / 3,
  };
}

interface GalaxyData {
  r: Float32Array;
  th: Float32Array;
  y: Float32Array;
  size: Float32Array;
}

function buildGalaxy(count: number): GalaxyData {
  const rnd = mulberry32(20261201);
  const r = new Float32Array(count);
  const th = new Float32Array(count);
  const y = new Float32Array(count);
  const size = new Float32Array(count);
  const arms = 3;
  for (let i = 0; i < count; i++) {
    const rr = Math.pow(rnd(), 0.62) * 0.98 + 0.02;
    const arm = Math.floor(rnd() * arms);
    r[i] = rr;
    const field = rnd() < 0.2; // diffuse dust between the arms
    th[i] = field
      ? rnd() * TAU
      : (arm * TAU) / arms + rr * 5.2 + (rnd() - 0.5) * (0.7 * (1.2 - rr));
    y[i] = (rnd() - 0.5) * 0.26 * (1 - rr * 0.6);
    size[i] = 0.9 + rnd() * 1.9;
  }
  return { r, th, y, size };
}

// ───────────────────────── renderer ─────────────────────────

interface Frame {
  ctx: Ctx;
  width: number;
  height: number;
  cx: number;
  cy: number;
  scale: number;
  sf: number;
  R: number; // pixels per model unit for round objects
  c1: RGB;
  c2: RGB;
  amp: number;
  count: number;
}

const LIGHT = (() => {
  const l = Math.hypot(-0.35, 0.8, -0.45);
  return [-0.35 / l, 0.8 / l, -0.45 / l];
})();

export class Spectrum3DRenderer {
  private sync = new AudioSync();
  private cam = new Cam();
  private seg = new SegBuf(14, 3072);
  private dots = new DotBuf(20, 2048);
  private fibCache = new Map<number, Float32Array>();
  private ico: Icosphere = buildIcosphere();
  private galaxy: GalaxyData = buildGalaxy(2800);
  private histories = new Map<string, RowHistory>();
  private f!: Frame;
  private scratchF = new Map<string, Float32Array>();
  private scratchN = new Map<string, number[]>();

  /** Reusable per-frame buffers (no heap allocation while rendering). */
  private fbuf(key: string, len: number): Float32Array {
    let b = this.scratchF.get(key);
    if (!b || b.length < len) {
      b = new Float32Array(len);
      this.scratchF.set(key, b);
    }
    return b;
  }
  private order(key: string, len: number): number[] {
    let a = this.scratchN.get(key);
    if (!a) {
      a = [];
      this.scratchN.set(key, a);
    }
    a.length = len;
    for (let i = 0; i < len; i++) a[i] = i;
    return a;
  }

  // scratch for boxes
  private bx = new Float32Array(8);
  private by = new Float32Array(8);
  private brx = new Float32Array(8);
  private bry = new Float32Array(8);
  private brz = new Float32Array(8);

  /** Returns false if `style` is not a 3D style (caller should fall back). */
  render(
    ctx: Ctx,
    width: number,
    height: number,
    posX: number,
    posY: number,
    scale: number,
    scaleFactor: number,
    config: SpectrumConfig,
    freq: ArrayLike<number>,
    beatFactor: number,
    songTime: number | undefined,
    style: string
  ): boolean {
    if (!STYLE_SET.has(style)) return false;

    this.sync.update(freq, beatFactor, songTime, config.followBeat ? 1 : 0.3);

    this.f = {
      ctx,
      width,
      height,
      cx: posX,
      cy: posY,
      scale,
      sf: scaleFactor,
      R: Math.max(40, config.radius || 140) * scale * 1.55,
      c1: parseColor(config.color, DEFAULT_C1),
      c2: parseColor(config.secondaryColor, DEFAULT_C2),
      amp: Math.max(0.25, (config.height || 120) / 120),
      count: Math.max(16, config.barCount || 64),
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.seg.reset();
    this.dots.reset();

    switch (style) {
      case '3D Spike Sphere': this.spikeSphere(); break;
      case '3D Particle Globe': this.particleGlobe(); break;
      case '3D Liquid Orb': this.liquidOrb(); break;
      case '3D Synthwave Terrain': this.synthwaveTerrain(); break;
      case '3D Ridgeline Pulse': this.ridgeline(); break;
      case '3D Bar City': this.barCity(); break;
      case '3D Cylinder Bars': this.cylinderBars(); break;
      case '3D Tunnel Rings': this.tunnelRings(); break;
      case '3D Crystal Core': this.crystalCore(); break;
      case '3D Galaxy Vortex': this.galaxyVortex(); break;
      case '3D Torus Pulse': this.torusPulse(); break;
    }

    ctx.restore();
    return true;
  }

  // ───────── shared drawing helpers ─────────

  private halo(x: number, y: number, r: number, c: RGB, a: number) {
    const { ctx } = this.f;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.5, rgba(c, a * 0.35));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  private fibonacci(n: number): Float32Array {
    let pts = this.fibCache.get(n);
    if (!pts) {
      pts = buildFibonacci(n);
      this.fibCache.set(n, pts);
    }
    return pts;
  }

  private history(key: string, rows: number, cols: number): RowHistory {
    let h = this.histories.get(key);
    if (!h) {
      h = new RowHistory(rows, cols);
      this.histories.set(key, h);
    }
    return h;
  }

  /** Axis-aligned (optionally Y-rotated) box with 3 visible faces, flat shaded. */
  private box(
    cx: number, cy: number, cz: number,
    hx: number, hy: number, hz: number,
    rotY: number,
    base: RGB, alpha: number, edge: number
  ) {
    const { ctx, sf } = this.f;
    const cam = this.cam;
    const ca = Math.cos(rotY);
    const sa = Math.sin(rotY);
    for (let i = 0; i < 8; i++) {
      const lx = i & 1 ? hx : -hx;
      const ly = i & 2 ? hy : -hy;
      const lz = i & 4 ? hz : -hz;
      cam.p(cx + lx * ca + lz * sa, cy + ly, cz - lx * sa + lz * ca);
      this.bx[i] = cam.sx;
      this.by[i] = cam.sy;
      this.brx[i] = cam.rx;
      this.bry[i] = cam.ry;
      this.brz[i] = cam.rz;
    }
    cam.p(cx, cy, cz);
    const ccx = cam.rx;
    const ccy = cam.ry;
    const ccz = cam.rz;
    const eyeZ = -cam.dist;
    // faces: 4 corner indices each; hidden ones are culled below
    const faces = FACES;
    for (let fi = 0; fi < faces.length; fi++) {
      const q = faces[fi];
      const fx = (this.brx[q[0]] + this.brx[q[1]] + this.brx[q[2]] + this.brx[q[3]]) / 4;
      const fy = (this.bry[q[0]] + this.bry[q[1]] + this.bry[q[2]] + this.bry[q[3]]) / 4;
      const fz = (this.brz[q[0]] + this.brz[q[1]] + this.brz[q[2]] + this.brz[q[3]]) / 4;
      const nx = fx - ccx;
      const ny = fy - ccy;
      const nz = fz - ccz;
      // visible if the outward normal faces the eye at (0,0,-dist)
      if (nx * (0 - fx) + ny * (0 - fy) + nz * (eyeZ - fz) <= 0) continue;
      const nl = Math.hypot(nx, ny, nz) || 1;
      const d = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / nl;
      const shade = 0.34 + 0.8 * Math.max(0, d);
      const fc = lit(base, shade);
      ctx.fillStyle = rgba(fc, alpha);
      ctx.beginPath();
      ctx.moveTo(this.bx[q[0]], this.by[q[0]]);
      ctx.lineTo(this.bx[q[1]], this.by[q[1]]);
      ctx.lineTo(this.bx[q[2]], this.by[q[2]]);
      ctx.lineTo(this.bx[q[3]], this.by[q[3]]);
      ctx.closePath();
      ctx.fill();
      if (edge > 0) {
        ctx.strokeStyle = rgba(lit(base, 1.5), edge);
        ctx.lineWidth = Math.max(0.6, sf * 0.9);
        ctx.stroke();
      }
    }
  }

  // ───────── 1. Spike Sphere ─────────

  private spikeSphere() {
    const { ctx, cx, cy, R, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    const n = clampInt(count * 5, 200, 640);
    const pts = this.fibonacci(n);
    const r0 = 1 + 0.16 * s.kick + 0.1 * s.level;
    cam.set(cx, cy, R, 3.6, s.spin, 0.38 + 0.12 * Math.sin(t * 0.35), 0.12 * Math.sin(t * 0.23));

    this.halo(cx, cy, R * r0 * 2.3, c1, 0.22 + 0.22 * s.kick + 0.12 * s.level);

    const spikes = (back: boolean) => {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const x = pts[i * 4];
        const y = pts[i * 4 + 1];
        const z = pts[i * 4 + 2];
        const lon = pts[i * 4 + 3];
        cam.p(x * r0, y * r0, z * r0);
        if (cam.rz > 0 !== back) continue;
        const bxp = cam.sx;
        const byp = cam.sy;
        const v = clamp01(s.mirror((y + 1) / 2) * (0.7 + 0.3 * Math.sin(lon * 3 + s.time * 2.2)) * 1.15);
        const len = Math.min(1.6, 0.05 + 1.0 * v * amp * (0.85 + 0.4 * s.kick));
        const e = r0 + len;
        cam.p(x * e, y * e, z * e);
        this.seg.add(Math.min(5, Math.floor(v * 6)), bxp, byp, cam.sx, cam.sy);
      }
      this.seg.flush(ctx, (b) => {
        ctx.strokeStyle = rgba(mixRGB(c2, c1, b / 5), back ? 0.32 : 0.85);
        ctx.lineWidth = (1 + b * 0.5) * sf * (back ? 0.8 : 1);
      });
      ctx.globalCompositeOperation = 'source-over';
    };

    spikes(true);

    // glossy core between back and front spikes -> real depth
    const cr = R * r0;
    const g = ctx.createRadialGradient(cx - cr * 0.32, cy - cr * 0.36, cr * 0.08, cx, cy, cr);
    g.addColorStop(0, rgba(lit(c2, 0.7), 0.97));
    g.addColorStop(0.6, rgba(lit(c1, 0.16), 0.97));
    g.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(c1, 0.55 + 0.3 * s.kick);
    ctx.lineWidth = 2 * sf;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, TAU);
    ctx.stroke();

    spikes(false);
  }

  // ───────── 2. Particle Globe ─────────

  private particleGlobe() {
    const { ctx, cx, cy, R, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    const n = clampInt(count * 20, 700, 1900);
    const pts = this.fibonacci(n);
    cam.set(cx, cy, R * 1.05, 3.4, s.spin * 0.8, 0.3 + 0.1 * Math.sin(t * 0.3), 0.18);

    this.halo(cx, cy, R * 2.0, c2, 0.18 + 0.2 * s.kick);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < n; i++) {
      const x = pts[i * 4];
      const y = pts[i * 4 + 1];
      const z = pts[i * 4 + 2];
      const lon = pts[i * 4 + 3];
      const u = Math.abs(lon) / Math.PI;
      const lat = Math.sqrt(Math.max(0, 1 - y * y));
      const v = clamp01(s.band(u * 0.95 + 0.02, true) * (0.55 + 0.45 * lat) * 1.25);
      const r = 1 + v * 0.34 * amp + s.kick * 0.06;
      cam.p(x * r, y * r, z * r);
      const depth = clamp01((cam.rz + 1.6) / 3.2); // 0 near .. 1 far
      const cb = Math.min(5, Math.floor(v * 6));
      const ab = depth < 0.34 ? 2 : depth < 0.67 ? 1 : 0;
      this.dots.add(cb * 3 + ab, cam.sx, cam.sy, (1.15 + 2.7 * v) * sf * cam.k);
    }

    // two tilted orbit rings of satellites
    for (let ring = 0; ring < 2; ring++) {
      const rr = ring === 0 ? 1.55 : 1.85;
      const tilt = ring === 0 ? 0.5 : -0.38;
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const dir = ring === 0 ? 1 : -0.7;
      for (let i = 0; i < 80; i++) {
        const a = (i / 80) * TAU + s.spin * 0.9 * dir;
        const px = Math.cos(a) * rr;
        const pz = Math.sin(a) * rr;
        cam.p(px, -pz * st, pz * ct);
        const depth = clamp01((cam.rz + 2) / 4);
        this.dots.add(ring === 0 ? 18 : 19, cam.sx, cam.sy, (1.1 + s.kick * 1.4) * sf * cam.k * (depth < 0.5 ? 1.15 : 0.8));
      }
    }

    this.dots.flush(ctx, (b) => {
      if (b >= 18) {
        ctx.fillStyle = rgba(b === 18 ? c1 : c2, 0.75);
      } else {
        const cb = Math.floor(b / 3);
        const ab = b % 3;
        ctx.fillStyle = rgba(mixRGB(c2, c1, cb / 5), 0.38 + ab * 0.27);
      }
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // ───────── 3. Liquid Orb ─────────

  private liquidOrb() {
    const { ctx, cx, cy, R, sf, c1, c2, amp } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    cam.set(cx, cy, R * 1.05, 3.6, s.spin * 0.5, 0.35 + 0.1 * Math.sin(t * 0.31), 0.1 * Math.sin(t * 0.2));

    // soft body glow
    this.halo(cx, cy, R * (2.1 + 0.25 * s.kick), c1, 0.2 + 0.22 * s.level);
    const body = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.3, R * 0.1, cx, cy, R * (1.05 + 0.1 * s.kick));
    body.addColorStop(0, rgba(lit(c2, 0.9), 0.5));
    body.addColorStop(0.7, rgba(c1, 0.16));
    body.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, R * (1.1 + 0.1 * s.kick), 0, TAU);
    ctx.fill();

    const wobAmp = 0.07 + 0.2 * s.level;
    const radius = (th: number, ph: number): number => {
      const wob =
        0.5 * Math.sin(2 * ph + 3 * th + t * 1.3) +
        0.3 * Math.sin(3 * th - 2 * ph - t * 0.9) +
        0.2 * Math.sin(5 * ph + th * 2 + t * 2.1);
      const u = Math.abs(ph / Math.PI - 1);
      const sph = Math.pow(Math.sin(th), 0.7);
      return 1 + wob * wobAmp + 0.22 * s.band(u, true) * sph * amp + 0.12 * s.kick;
    };

    ctx.globalCompositeOperation = 'lighter';
    const rings = 20;
    const seg = 64;
    let px = 0;
    let py = 0;
    let first = true;
    for (let j = 1; j < rings; j++) {
      const th = (j / rings) * Math.PI;
      first = true;
      for (let i = 0; i <= seg; i++) {
        const ph = (i / seg) * TAU;
        const r = radius(th, ph);
        cam.p(r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph));
        if (!first) this.seg.add(Math.min(3, Math.floor(clamp01((cam.rz + 1.5) / 3) * 4)), px, py, cam.sx, cam.sy);
        px = cam.sx;
        py = cam.sy;
        first = false;
      }
    }
    const meridians = 16;
    const mseg = 36;
    for (let m = 0; m < meridians; m++) {
      const ph = (m / meridians) * TAU;
      first = true;
      for (let i = 0; i <= mseg; i++) {
        const th = (i / mseg) * Math.PI;
        const r = radius(th, ph);
        cam.p(r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph));
        if (!first) this.seg.add(Math.min(3, Math.floor(clamp01((cam.rz + 1.5) / 3) * 4)), px, py, cam.sx, cam.sy);
        px = cam.sx;
        py = cam.sy;
        first = false;
      }
    }
    this.seg.flush(ctx, (b) => {
      // bucket 0 = near the viewer (brightest), 3 = far side
      ctx.strokeStyle = rgba(mixRGB(c1, c2, b / 3), 0.75 - b * 0.16);
      ctx.lineWidth = (1.7 - b * 0.28) * sf;
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // ───────── 4. Synthwave Terrain ─────────

  private synthwaveTerrain() {
    const { ctx, cx, cy, scale, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const ROWS = 26;
    const COLS = clampInt(count * 0.75, 32, 72);
    const hist = this.history(`terrain${COLS}`, ROWS, COLS);
    const fill = (row: Float32Array, serial: number) => {
      for (let c = 0; c < COLS; c++) {
        const x = (c / (COLS - 1)) * 2 - 1;
        const ax = Math.abs(x);
        const env = smoothstep(0.1, 0.62, ax);
        const v = s.band(0.08 + 0.9 * ax);
        const rough = 0.82 + 0.35 * hash1(c * 13.37 + serial * 7.77);
        row[c] = clamp01(v * rough * 1.2) * env;
      }
    };
    if (!hist.primed) hist.prime(fill);
    hist.advance(s.dt, 1.2 + 4.2 * s.level + 3.4 * s.kick, fill);

    const Wd = 960 * scale;
    const hy = cy - this.f.R * 0.5;
    const F = Wd * 0.62;
    const camH = 0.5;
    const zN = 0.8;
    const dz = 0.3;
    const hMax = 0.8 * amp;

    // ── sun
    const sunR = Wd * 0.2 * (1 + 0.05 * s.kick);
    const sunY = hy - sunR * 0.3;
    const sunG = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sunG.addColorStop(0, rgba(c2, 0.95));
    sunG.addColorStop(1, rgba(c1, 0.95));
    this.halo(cx, sunY, sunR * 2.1, c1, 0.2 + 0.18 * s.kick);
    ctx.fillStyle = sunG;
    const bands = 9;
    for (let b = 0; b < bands; b++) {
      const top = sunY - sunR + (b / bands) * sunR * 2;
      const hh = (sunR * 2) / bands;
      // lower half gets progressively thicker gaps (retro slats)
      const gap = b < bands / 2 ? 0 : ((b - bands / 2) / (bands / 2)) * hh * 0.7;
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - sunR, top, sunR * 2, hh - gap);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // horizon glow
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(c1, 0.55);
    ctx.lineWidth = 2 * sf;
    ctx.beginPath();
    ctx.moveTo(cx - Wd, hy);
    ctx.lineTo(cx + Wd, hy);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';

    // ── project rows
    const sxs = this.fbuf('tSx', ROWS * COLS);
    const sys = this.fbuf('tSy', ROWS * COLS);
    for (let i = 0; i < ROWS; i++) {
      const z = zN + (i + 1 - hist.frac) * dz;
      const k = F / z;
      const row = hist.rows[i];
      for (let c = 0; c < COLS; c++) {
        const X = ((c / (COLS - 1)) * 2 - 1) * 1.7;
        const h = row[c] * hMax * (0.8 + 0.45 * s.kick);
        sxs[i * COLS + c] = cx + X * k;
        sys[i * COLS + c] = hy + (camH - h) * k;
      }
    }

    // ── far -> near strips (painter's algorithm gives real occlusion)
    const dark = rgba(lit(c2, 0.06), 0.9);
    for (let i = ROWS - 2; i >= 0; i--) {
      const near = i * COLS;
      const far = (i + 1) * COLS;
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(sxs[far], sys[far]);
      for (let c = 1; c < COLS; c++) ctx.lineTo(sxs[far + c], sys[far + c]);
      for (let c = COLS - 1; c >= 0; c--) ctx.lineTo(sxs[near + c], sys[near + c]);
      ctx.closePath();
      ctx.fill();

      const q = (i + 1 - hist.frac) / ROWS; // 0 near .. 1 far
      const fade = Math.pow(1 - q, 1.25);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(mixRGB(c1, c2, q), 0.12 + 0.88 * fade);
      ctx.lineWidth = (0.8 + 1.7 * (1 - q)) * sf;
      ctx.beginPath();
      ctx.moveTo(sxs[near], sys[near]);
      for (let c = 1; c < COLS; c++) ctx.lineTo(sxs[near + c], sys[near + c]);
      for (let c = 0; c < COLS; c += 2) {
        ctx.moveTo(sxs[far + c], sys[far + c]);
        ctx.lineTo(sxs[near + c], sys[near + c]);
      }
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ───────── 5. Ridgeline Pulse ─────────

  private ridgeline() {
    const { ctx, cx, cy, R, sf, c1, c2, amp } = this.f;
    const s = this.sync;
    const ROWS = 34;
    const COLS = 64;
    const hist = this.history('ridge', ROWS, COLS);
    const fill = (row: Float32Array, serial: number) => {
      for (let c = 0; c < COLS; c++) {
        const x = (c / (COLS - 1)) * 2 - 1;
        const env = Math.exp(-Math.pow(x * 1.55, 2));
        const v = s.band(Math.abs(x) * 0.9 + 0.04);
        const rough = 0.7 + 0.5 * hash1(c * 5.13 + serial * 3.1);
        row[c] = clamp01(v * rough * 1.25) * env;
      }
    };
    if (!hist.primed) hist.prime(fill);
    hist.advance(s.dt, 1.5 + 3.5 * s.level + 2.5 * s.kick, fill);

    const H0 = R * 2.6;
    const W0 = R * 2.5;
    const baseY = cy - H0 * 0.3;
    for (let i = ROWS - 1; i >= 0; i--) {
      const q = (i + 1 - hist.frac) / ROWS; // 0 near .. 1 far
      const z = 1 + 3 * q;
      const yBase = baseY + H0 * (0.62 / z - 0.12) * 1.75;
      const hw = W0 * (1 - 0.5 * q);
      const ampPx = H0 * 0.5 * (1 - 0.4 * q) * amp * (1 + 0.35 * s.kick);
      const row = hist.rows[i];

      ctx.beginPath();
      for (let c = 0; c < COLS; c++) {
        const x = (c / (COLS - 1)) * 2 - 1;
        const px = cx + x * hw;
        const py = yBase - row[c] * ampPx;
        if (c === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      // occlusion fill
      ctx.lineTo(cx + hw, yBase + 6 * sf);
      ctx.lineTo(cx - hw, yBase + 6 * sf);
      ctx.closePath();
      ctx.fillStyle = rgba(lit(c2, 0.05), 0.92);
      ctx.fill();

      // line on top
      ctx.beginPath();
      for (let c = 0; c < COLS; c++) {
        const x = (c / (COLS - 1)) * 2 - 1;
        const px = cx + x * hw;
        const py = yBase - row[c] * ampPx;
        if (c === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(mixRGB(c1, c2, q * 0.9), 0.3 + 0.7 * (1 - q));
      ctx.lineWidth = (1 + 1.3 * (1 - q) + 0.5 * s.kick * (1 - q)) * sf;
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ───────── 6. Bar City ─────────

  private barCity() {
    const { ctx, cx, cy, R, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    const G = clampInt(Math.sqrt(count * 3), 8, 16);
    const E = 1.5;
    const cell = (2 * E) / G;
    cam.set(cx, cy + R * 0.25, R * 0.95, 4.4, 0.6 + s.spin * 0.35, 0.58, 0);

    // floor grid
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(c2, 0.2);
    ctx.lineWidth = Math.max(0.8, sf);
    ctx.beginPath();
    for (let i = 0; i <= G; i++) {
      const a = -E + i * cell;
      cam.p(a, 0, -E);
      ctx.moveTo(cam.sx, cam.sy);
      cam.p(a, 0, E);
      ctx.lineTo(cam.sx, cam.sy);
      cam.p(-E, 0, a);
      ctx.moveTo(cam.sx, cam.sy);
      cam.p(E, 0, a);
      ctx.lineTo(cam.sx, cam.sy);
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';

    const total = G * G;
    const hs = this.fbuf('cH', total);
    const zs = this.fbuf('cZ', total);
    const order = this.order('cO', total);
    const ripAge = t - s.rippleT;
    const ripR = ripAge * 7;
    for (let gz = 0; gz < G; gz++) {
      for (let gx = 0; gx < G; gx++) {
        const idx = gz * G + gx;
        const x = -E + (gx + 0.5) * cell;
        const z = -E + (gz + 0.5) * cell;
        const d = Math.hypot(x, z) / (E * 1.4142);
        let v = s.band(d * 0.92) * (0.65 + 0.35 * Math.sin(d * 6 - t * 2.4));
        v = clamp01(v * 1.25);
        let rip = 0;
        if (ripAge >= 0 && ripAge < 1.3) {
          const dc = Math.hypot(x, z) / cell;
          rip = Math.exp(-Math.pow(dc - ripR, 2) / 2.2) * (1 - ripAge / 1.3);
        }
        hs[idx] = 0.06 + (v * 1.4 + rip * 0.6) * amp * (0.85 + 0.3 * s.kick);
        cam.p(x, 0, z);
        zs[idx] = cam.rz;
      }
    }
    order.sort((a, b) => zs[b] - zs[a]); // far first

    for (let k = 0; k < total; k++) {
      const idx = order[k];
      const gx = idx % G;
      const gz = (idx / G) | 0;
      const h = Math.min(hs[idx], 2.6);
      const x = -E + (gx + 0.5) * cell;
      const z = -E + (gz + 0.5) * cell;
      const tone = clamp01(h / 1.7);
      this.box(x, h / 2, z, cell * 0.42, h / 2, cell * 0.42, 0, mixRGB(c2, c1, tone), 0.96, tone > 0.45 ? 0.55 : 0.18);
    }
  }

  // ───────── 7. Cylinder Bars ─────────

  private cylinderBars() {
    const { ctx, cx, cy, R, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const N = clampInt(count, 24, 96);
    const rr = 1.15;
    const half = ((Math.PI * rr) / N) * 0.62;
    cam.set(cx, cy + R * 0.2, R * 1.2, 4.2, s.spin * 0.45, 0.46, 0);

    this.halo(cx, cy + R * 0.2, R * 1.3, c1, 0.12 + 0.28 * s.kick);

    // floor ring
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(c1, 0.5);
    ctx.lineWidth = 1.5 * sf;
    ctx.beginPath();
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU;
      cam.p(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      if (i === 0) ctx.moveTo(cam.sx, cam.sy);
      else ctx.lineTo(cam.sx, cam.sy);
    }
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';

    const hs = this.fbuf('yH', N);
    const zs = this.fbuf('yZ', N);
    const order = this.order('yO', N);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const v = clamp01(s.mirror(i / N) * 1.2);
      hs[i] = 0.05 + v * 1.55 * amp * (0.85 + 0.3 * s.kick);
      cam.p(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      zs[i] = cam.rz;
    }
    order.sort((a, b) => zs[b] - zs[a]);

    // glass-floor reflections first (dim), then the bars
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < N; k++) {
        const i = order[k];
        const a = (i / N) * TAU;
        const h = Math.min(hs[i], 2.4);
        const tone = clamp01(h / 1.6);
        const col = mixRGB(mixRGB(c1, c2, 0.5 + 0.5 * Math.sin(a * 2)), c1, tone * 0.5);
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        const rot = -a + Math.PI / 2;
        if (pass === 0) {
          this.box(x, -h / 2, z, half, h / 2, half * 0.8, rot, col, 0.14, 0);
        } else {
          this.box(x, h / 2, z, half, h / 2, half * 0.8, rot, col, 0.96, tone > 0.4 ? 0.5 : 0.15);
        }
      }
    }
  }

  // ───────── 8. Tunnel Rings ─────────

  private tunnelRings() {
    const { ctx, cx, cy, R, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const t = s.time;
    const ROWS = 24;
    const S = clampInt(count * 0.75, 24, 64);
    const hist = this.history('tunnel', ROWS, BINS);
    const fill = (row: Float32Array) => row.set(s.soft);
    if (!hist.primed) hist.prime(fill);
    hist.advance(s.dt, 2.2 + 5 * s.level + 3 * s.kick, fill);

    const U = R * 0.95;
    const zN = 0.55;
    const dz = 0.42;
    const camX = Math.sin(t * 0.7) * 0.22 * (0.6 + s.level);
    const camY = Math.cos(t * 0.5) * 0.14 * (0.6 + s.level);
    const roll = s.spin * 0.12;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);

    const pts = this.fbuf('uP', ROWS * S * 2);
    for (let i = 0; i < ROWS; i++) {
      const z = zN + (i + 1 - hist.frac) * dz;
      const k = U / z;
      const row = hist.rows[i];
      const near = 1 - i / ROWS;
      for (let j = 0; j < S; j++) {
        const u = j / S;
        const bnd = u < 0.5 ? u * 2 : (1 - u) * 2;
        const v = row[Math.min(BINS - 1, Math.floor(bnd * (BINS - 1)))];
        const r = 1 + 0.3 * v * amp + 0.1 * s.kick * near;
        const a = u * TAU + z * 0.35 + t * 0.15;
        const x = Math.cos(a) * r - camX;
        const y = Math.sin(a) * r - camY;
        pts[(i * S + j) * 2] = cx + (x * cr - y * sr) * k;
        pts[(i * S + j) * 2 + 1] = cy + (x * sr + y * cr) * k;
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    const flashW = 1 + 0.5 * s.kick;
    for (let i = ROWS - 1; i >= 1; i--) {
      const q = (i + 1 - hist.frac) / ROWS;
      const bucket = Math.min(5, Math.floor(q * 6));
      for (let j = 0; j < S; j++) {
        const a = (i * S + j) * 2;
        const b = (i * S + ((j + 1) % S)) * 2;
        this.seg.add(bucket, pts[a], pts[a + 1], pts[b], pts[b + 1]);
        if (j % 4 === 0) {
          const c = ((i - 1) * S + j) * 2;
          this.seg.add(bucket, pts[a], pts[a + 1], pts[c], pts[c + 1]);
        }
      }
    }
    this.seg.flush(ctx, (b) => {
      // bucket 0 = nearest (c1, strong) .. 5 = far (c2, faint)
      ctx.strokeStyle = rgba(mixRGB(c1, c2, b / 5), 0.9 - b * 0.13);
      ctx.lineWidth = (2.4 - b * 0.28) * sf * flashW;
    });

    // nearest ring fades out smoothly instead of popping
    const base = ctx.globalAlpha;
    ctx.globalAlpha = base * (1 - hist.frac);
    ctx.strokeStyle = rgba(c1, 0.95);
    ctx.lineWidth = 3 * sf * flashW;
    ctx.beginPath();
    for (let j = 0; j <= S; j++) {
      const a = (0 * S + (j % S)) * 2;
      if (j === 0) ctx.moveTo(pts[a], pts[a + 1]);
      else ctx.lineTo(pts[a], pts[a + 1]);
    }
    ctx.stroke();
    ctx.globalAlpha = base;
    ctx.globalCompositeOperation = 'source-over';

    this.halo(cx - camX * U * 0.2, cy - camY * U * 0.2, R * 0.55, c2, 0.25 + 0.3 * s.kick);
  }

  // ───────── 9. Crystal Core ─────────

  private crystalCore() {
    const { ctx, cx, cy, R, sf, c1, c2, amp } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    const ico = this.ico;
    const F = ico.faceCount;
    cam.set(cx, cy, R * 0.95, 3.8, s.spin * 0.7, 0.4 + 0.12 * Math.sin(t * 0.3), 0.15 * Math.sin(t * 0.21));

    // inner energy core (behind the shards)
    this.halo(cx, cy, R * (0.95 + 0.3 * s.kick + 0.2 * s.level), mixRGB(c1, c2, 0.5), 0.5 + 0.3 * s.kick);

    const zs = this.fbuf('kZ', F);
    const push = this.fbuf('kP', F);
    const cen = this.fbuf('kC', F * 3);
    const qx = this.fbuf('kQx', 3);
    const qy = this.fbuf('kQy', 3);
    const order = this.order('kO', F);
    for (let f = 0; f < F; f++) {
      const a = ico.faces[f * 3] * 3;
      const b = ico.faces[f * 3 + 1] * 3;
      const c = ico.faces[f * 3 + 2] * 3;
      let x = ico.verts[a] + ico.verts[b] + ico.verts[c];
      let y = ico.verts[a + 1] + ico.verts[b + 1] + ico.verts[c + 1];
      let z = ico.verts[a + 2] + ico.verts[b + 2] + ico.verts[c + 2];
      const l = Math.hypot(x, y, z) || 1;
      x /= l;
      y /= l;
      z /= l;
      cen[f * 3] = x;
      cen[f * 3 + 1] = y;
      cen[f * 3 + 2] = z;
      const u = Math.abs(Math.atan2(x, z)) / Math.PI;
      const lat = Math.sqrt(Math.max(0, 1 - y * y));
      const vary = 0.75 + 0.5 * hash1(f * 3.7);
      const v = clamp01(s.band(u * 0.92 + 0.03, true) * (0.55 + 0.45 * lat) * vary * 1.3);
      const p = 0.03 + v * 0.46 * amp + s.kick * 0.17 * (0.5 + hash1(f * 1.9));
      push[f] = p;
      cam.p(x * (1 + p), y * (1 + p), z * (1 + p));
      zs[f] = cam.rz;
    }
    order.sort((a, b) => zs[b] - zs[a]); // far shards first

    for (let k = 0; k < F; k++) {
      const f = order[k];
      const nx = cen[f * 3];
      const ny = cen[f * 3 + 1];
      const nz = cen[f * 3 + 2];
      const p = push[f];
      const tone = clamp01(p / 0.55);
      // shard vertices: pushed out along the face normal, shrunk a little to open gaps
      for (let v = 0; v < 3; v++) {
        const vi = ico.faces[f * 3 + v] * 3;
        cam.p(
          nx * (1 + p) + (ico.verts[vi] - nx) * 0.95,
          ny * (1 + p) + (ico.verts[vi + 1] - ny) * 0.95,
          nz * (1 + p) + (ico.verts[vi + 2] - nz) * 0.95
        );
        qx[v] = cam.sx;
        qy[v] = cam.sy;
      }
      // flat shading from the rotated (unit) face normal
      cam.p(nx, ny, nz);
      const diff = Math.max(0, cam.rx * LIGHT[0] + cam.ry * LIGHT[1] + cam.rz * LIGHT[2]);
      const col = lit(mixRGB(c2, c1, tone), 0.35 + 0.85 * diff);

      ctx.fillStyle = rgba(col, 0.62 + 0.34 * tone);
      ctx.beginPath();
      ctx.moveTo(qx[0], qy[0]);
      ctx.lineTo(qx[1], qy[1]);
      ctx.lineTo(qx[2], qy[2]);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(lit(mixRGB(c2, c1, tone), 1.35), 0.35 + 0.5 * tone);
      ctx.lineWidth = (1 + tone) * sf;
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }

    // outer wireframe shell counter-rotating
    cam.set(cx, cy, R * 0.95, 3.8, -s.spin * 0.35, 0.4, 0.1);
    ctx.globalCompositeOperation = 'lighter';
    const shell = 1.9 + 0.12 * s.kick;
    for (let e = 0; e < ico.edges.length; e += 2) {
      const a = ico.edges[e] * 3;
      const b = ico.edges[e + 1] * 3;
      cam.p(ico.base[a] * shell, ico.base[a + 1] * shell, ico.base[a + 2] * shell);
      const ax = cam.sx;
      const ay = cam.sy;
      const adz = cam.rz;
      cam.p(ico.base[b] * shell, ico.base[b + 1] * shell, ico.base[b + 2] * shell);
      this.seg.add(adz + cam.rz > 0 ? 0 : 1, ax, ay, cam.sx, cam.sy);
    }
    this.seg.flush(ctx, (b) => {
      ctx.strokeStyle = rgba(c1, b === 0 ? 0.18 : 0.5);
      ctx.lineWidth = (b === 0 ? 0.9 : 1.3) * sf;
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // ───────── 10. Galaxy Vortex ─────────

  private galaxyVortex() {
    const { ctx, cx, cy, R, sf, c1, c2, amp } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    const g = this.galaxy;
    const n = g.r.length;
    cam.set(cx, cy, R * 1.95, 3.4, 0, 1.0 + 0.1 * Math.sin(t * 0.2), 0.28);

    this.halo(cx, cy, R * (1.1 + 0.3 * s.kick + 0.3 * s.level), mixRGB(c2, [255, 255, 255], 0.35), 0.45 + 0.3 * s.kick);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < n; i++) {
      const r = g.r[i];
      const v = s.band(r * 0.96 + 0.02, true);
      const ang = g.th[i] + s.spin * 0.45 * (1.15 - r);
      const rr = r * (1 + 0.22 * v * amp + 0.14 * s.kick * (1 - r));
      const y = g.y[i] + 0.18 * v * Math.sin(r * 9 - t * 2.2) * amp;
      cam.p(Math.cos(ang) * rr, y, Math.sin(ang) * rr);
      const bright = clamp01(0.3 + 0.55 * (1 - r) + 0.7 * v);
      const cb = Math.min(5, Math.floor(r * 6));
      const ab = bright > 0.75 ? 2 : bright > 0.5 ? 1 : 0;
      this.dots.add(cb * 3 + ab, cam.sx, cam.sy, g.size[i] * sf * cam.k * (0.8 + 0.9 * v + 0.5 * (1 - r)));
    }
    this.dots.flush(ctx, (b) => {
      const cb = Math.floor(b / 3);
      const ab = b % 3;
      ctx.fillStyle = rgba(mixRGB(c1, c2, cb / 5), 0.4 + ab * 0.28);
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  // ───────── 11. Torus Pulse ─────────

  private torusPulse() {
    const { ctx, cx, cy, R, sf, c1, c2, amp, count } = this.f;
    const s = this.sync;
    const cam = this.cam;
    const t = s.time;
    const M = clampInt(count * 0.9, 36, 72);
    const m = 16;
    cam.set(cx, cy, R * 1.1, 4.0, s.spin * 0.8, 0.85 + 0.25 * Math.sin(t * 0.37), s.spin * 0.25);

    this.halo(cx, cy, R * 2.1, c2, 0.16 + 0.2 * s.kick);

    const sxs = this.fbuf('oX', M * m);
    const sys = this.fbuf('oY', M * m);
    const zz = this.fbuf('oZ', M * m);
    for (let i = 0; i < M; i++) {
      const phi = (i / M) * TAU;
      const rt = 0.3 + 0.2 * clamp01(s.mirror(i / M, true) * 1.25) * amp + 0.06 * s.kick;
      const Rm = 1 + 0.05 * Math.sin(phi * 3 + t * 2);
      for (let j = 0; j < m; j++) {
        const th = (j / m) * TAU;
        const rad = Rm + rt * Math.cos(th);
        cam.p(rad * Math.cos(phi), rt * Math.sin(th), rad * Math.sin(phi));
        sxs[i * m + j] = cam.sx;
        sys[i * m + j] = cam.sy;
        zz[i * m + j] = cam.rz;
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < M; i++) {
      const phi = (i / M) * TAU;
      const cf = 0.5 + 0.5 * Math.sin(phi * 2 + t * 1.5);
      const cband = Math.min(3, Math.floor(cf * 4));
      const i2 = (i + 1) % M;
      for (let j = 0; j < m; j++) {
        const j2 = (j + 1) % m;
        const a = i * m + j;
        const bR = i * m + j2;
        const d = Math.min(2, Math.floor(clamp01((zz[a] + 2.2) / 4.4) * 3));
        this.seg.add(d * 4 + cband, sxs[a], sys[a], sxs[bR], sys[bR]);
        if (j % 2 === 0) {
          const c = i2 * m + j;
          this.seg.add(d * 4 + cband, sxs[a], sys[a], sxs[c], sys[c]);
        }
      }
    }
    this.seg.flush(ctx, (b) => {
      const depth = Math.floor(b / 4); // 0 near .. 2 far
      const cb = b % 4;
      ctx.strokeStyle = rgba(mixRGB(c1, c2, cb / 3), 0.85 - depth * 0.3);
      ctx.lineWidth = (1.6 - depth * 0.35) * sf;
    });
    ctx.globalCompositeOperation = 'source-over';
  }
}

// Box faces as quads of corner indices (corner bits: x=1, y=2, z=4). Back-face culled per frame.
const FACES: number[][] = [
  [1, 3, 7, 5], // +X
  [0, 4, 6, 2], // -X
  [2, 6, 7, 3], // +Y (top)
  [4, 5, 7, 6], // +Z
  [0, 2, 3, 1], // -Z
  [0, 1, 5, 4], // -Y (bottom)
];
