import type { SpectrumConfig } from '../../lib/types/project';

/**
 * Spectrum2DRenderer — "Pro 2D" collection: clean, flat, broadcast-style visualizers.
 *
 * Design goals
 *   - Professional look: smoothed motion (fast attack / slow release), peak-hold caps, gradients
 *     between the user's Color and Secondary Color, restrained glow, no jittery raw FFT bars.
 *   - Deterministic: driven only by analyzer bins + song clock (`songTime`) — the preview, a
 *     paused frame and the exported video all show the same picture for the same moment.
 *   - State is kept per spectrum layer (keyed by config.id) so several layers can share a renderer.
 */

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type RGB = [number, number, number];

export const SPECTRUM_2D_STYLES = [
  'Pro Capsule Bars',
  'Pro Mirror Capsules',
  'Pro Smooth Area',
  'Pro Dual Wave',
  'Pro Radial Ticks',
  'Pro Ring Wave',
  'Pro Dot Matrix',
  'Pro Peak Meter',
  'Pro Pulse Line',
  'Pro Orbit Dots',
  'Pro Layered Hills',
  'Pro Voice Pills',
] as const;

const STYLE_SET = new Set<string>(SPECTRUM_2D_STYLES);
export function isSpectrum2DStyle(style: string): boolean {
  return STYLE_SET.has(style);
}

export const TAU = Math.PI * 2;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp01(a).toFixed(3)})`;
export const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
export const WHITE: RGB = [255, 255, 255];

const colorCache = new Map<string, RGB>();
export function hex(c: string | undefined, fallback: RGB): RGB {
  if (!c) return fallback;
  const hit = colorCache.get(c);
  if (hit) return hit;
  let out = fallback;
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c.trim());
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    out = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  colorCache.set(c, out);
  return out;
}

/** Per-layer smoothed analysis state. */
export class State {
  n = 0;
  /** selisih waktu lagu terakhir (detik) — untuk gerak berbasis fisika/riwayat */
  dt = 1 / 60;
  sm = new Float32Array(0); // smoothed bins 0..1
  pk = new Float32Array(0); // peak-hold value
  pkV = new Float32Array(0); // peak fall velocity
  raw = new Float32Array(0);
  bass = 0;
  mid = 0;
  treble = 0;
  level = 0;
  kick = 0;
  lastT = NaN;

  ensure(n: number) {
    if (this.n === n) return;
    this.n = n;
    this.sm = new Float32Array(n);
    this.pk = new Float32Array(n);
    this.pkV = new Float32Array(n);
    this.raw = new Float32Array(n);
    this.lastT = NaN;
  }

  update(freq: Uint8Array, n: number, songTime: number | undefined, beatFactor: number) {
    this.ensure(n);
    let dt = 1 / 60;
    if (songTime !== undefined) {
      if (Number.isFinite(this.lastT)) {
        const d = songTime - this.lastT;
        dt = d >= 0 && d < 0.25 ? Math.max(1 / 240, d) : d < 0 ? 1 / 60 : 0.25;
      }
      this.lastT = songTime;
    }
    this.dt = dt;
    const usable = Math.max(8, Math.floor(freq.length * 0.78));
    const atk = 1 - Math.exp(-dt * 26);
    const rel = 1 - Math.exp(-dt * 7.5);
    let sb = 0;
    let sm = 0;
    let st = 0;
    let cb = 0;
    let cm = 0;
    let ct = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.floor(Math.pow(i / n, 1.55) * usable);
      const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / n, 1.55) * usable));
      let sum = 0;
      let peak = 0;
      let cnt = 0;
      for (let k = a; k < b && k < freq.length; k++) {
        const v = freq[k];
        sum += v;
        cnt++;
        if (v > peak) peak = v;
      }
      let v = cnt ? (sum / cnt) * 0.5 + peak * 0.5 : 0;
      v = clamp01((v / 255) * (1 + (i / n) * 0.45)); // gentle treble tilt so highs are visible
      v = Math.pow(v, 1.12);
      this.raw[i] = v;
      const cur = this.sm[i];
      this.sm[i] = cur + (v - cur) * (v > cur ? atk : rel);
      // peak hold: sticks, then falls with gravity
      if (this.sm[i] >= this.pk[i]) {
        this.pk[i] = this.sm[i];
        this.pkV[i] = 0;
      } else {
        this.pkV[i] += dt * 1.6;
        this.pk[i] = Math.max(this.sm[i], this.pk[i] - this.pkV[i] * dt);
      }
      const f = i / n;
      if (f < 0.14) {
        sb += this.sm[i];
        cb++;
      } else if (f < 0.55) {
        sm += this.sm[i];
        cm++;
      } else {
        st += this.sm[i];
        ct++;
      }
    }
    this.bass = cb ? sb / cb : 0;
    this.mid = cm ? sm / cm : 0;
    this.treble = ct ? st / ct : 0;
    this.level = (this.bass * 1.3 + this.mid + this.treble * 0.7) / 3;
    const k = Math.max(0, beatFactor - 1);
    this.kick = Math.max(k, this.kick * Math.exp(-dt * 6));
  }
}

/** Smooth closed/open curve through points using quadratic mid-point joins. */
export function curveThrough(ctx: Ctx, xs: Float32Array | number[], ys: Float32Array | number[], n: number, moveFirst = true) {
  if (moveFirst) ctx.moveTo(xs[0], ys[0]);
  else ctx.lineTo(xs[0], ys[0]);
  for (let i = 1; i < n - 1; i++) {
    ctx.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2);
  }
  ctx.lineTo(xs[n - 1], ys[n - 1]);
}

export function pill(ctx: Ctx, x: number, y: number, w: number, h: number) {
  const r = Math.min(w, h) / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export class Spectrum2DRenderer {
  private states = new Map<string, State>();
  private xs = new Float32Array(160);
  private ys = new Float32Array(160);
  private ys2 = new Float32Array(160);

  private stateFor(id: string): State {
    let s = this.states.get(id);
    if (!s) {
      s = new State();
      this.states.set(id, s);
      if (this.states.size > 16) {
        const first = this.states.keys().next().value;
        if (first !== undefined && first !== id) this.states.delete(first);
      }
    }
    return s;
  }

  render(
    ctx: Ctx,
    width: number,
    height: number,
    posX: number,
    posY: number,
    scale: number,
    sf: number,
    config: SpectrumConfig,
    frequencies: Uint8Array,
    beatFactor: number,
    songTime: number | undefined,
    style: string
  ) {
    const t = songTime ?? 0;
    const span = width * 0.72 * (config.scale ?? 1);
    const maxH = Math.max(20, (config.height || 200) * scale);
    const R = Math.max(30 * sf, (config.radius || 150) * scale);
    const c1 = hex(config.color, [0, 245, 212]);
    const c2 = hex(config.secondaryColor, [247, 37, 133]);
    const nBins = style === 'Pro Dot Matrix' ? 36 : style === 'Pro Peak Meter' ? 28 : style === 'Pro Capsule Bars' ? 48 : 64;
    const S = this.stateFor(config.id || 'default');
    S.update(frequencies, nBins, songTime, beatFactor);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    switch (style) {
      case 'Pro Capsule Bars': this.capsules(ctx, posX, posY, span, maxH, sf, S, c1, c2); break;
      case 'Pro Mirror Capsules': this.mirrorCapsules(ctx, posX, posY, span, maxH, sf, S, c1, c2); break;
      case 'Pro Smooth Area': this.smoothArea(ctx, posX, posY, span, maxH, sf, S, c1, c2); break;
      case 'Pro Dual Wave': this.dualWave(ctx, posX, posY, span, maxH, sf, S, t, c1, c2); break;
      case 'Pro Radial Ticks': this.radialTicks(ctx, posX, posY, R, maxH, sf, S, t, c1, c2); break;
      case 'Pro Ring Wave': this.ringWave(ctx, posX, posY, R, maxH, sf, S, t, c1, c2); break;
      case 'Pro Dot Matrix': this.dotMatrix(ctx, posX, posY, span, maxH, sf, S, c1, c2); break;
      case 'Pro Peak Meter': this.peakMeter(ctx, posX, posY, span, maxH, sf, S, c1, c2); break;
      case 'Pro Pulse Line': this.pulseLine(ctx, posX, posY, span, maxH, sf, S, t, c1, c2); break;
      case 'Pro Orbit Dots': this.orbitDots(ctx, posX, posY, R, sf, S, t, c1, c2); break;
      case 'Pro Layered Hills': this.layeredHills(ctx, posX, posY, span, maxH, sf, S, c1, c2); break;
      case 'Pro Voice Pills': this.voicePills(ctx, posX, posY, maxH, sf, S, t, c1, c2); break;
    }
    ctx.restore();
  }

  // ───────────────────────── 1. Capsule bars with reflection + peak caps ─────────────────────────
  private capsules(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, c1: RGB, c2: RGB) {
    const n = S.n;
    const slot = span / n;
    const w = Math.max(3 * sf, slot * 0.58);
    const x0 = x - span / 2;
    const minH = w;

    const g = ctx.createLinearGradient(0, y - maxH, 0, y);
    g.addColorStop(0, rgba(c2, 1));
    g.addColorStop(1, rgba(c1, 1));
    const gr = ctx.createLinearGradient(0, y + 4 * sf, 0, y + maxH * 0.45);
    gr.addColorStop(0, rgba(c1, 0.28));
    gr.addColorStop(1, rgba(c1, 0));

    ctx.shadowColor = rgba(c1, 0.55);
    ctx.shadowBlur = 10 * sf;
    ctx.fillStyle = g;
    for (let i = 0; i < n; i++) {
      const h = Math.max(minH, S.sm[i] * maxH);
      pill(ctx, x0 + i * slot + (slot - w) / 2, y - h, w, h);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // reflection (shorter, fading)
    ctx.fillStyle = gr;
    for (let i = 0; i < n; i++) {
      const h = Math.max(minH, S.sm[i] * maxH) * 0.45;
      pill(ctx, x0 + i * slot + (slot - w) / 2, y + 4 * sf, w, h);
      ctx.fill();
    }

    // peak caps
    ctx.fillStyle = rgba(WHITE, 0.85);
    const cap = Math.max(2 * sf, w * 0.34);
    for (let i = 0; i < n; i++) {
      const py = y - Math.max(minH, S.pk[i] * maxH) - cap * 2.2;
      if (S.pk[i] < 0.04) continue;
      pill(ctx, x0 + i * slot + (slot - w) / 2, py, w, cap);
      ctx.fill();
    }
  }

  // ───────────────────────── 2. Mirrored capsules (centre-line) ─────────────────────────
  private mirrorCapsules(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, c1: RGB, c2: RGB) {
    const n = 56;
    const slot = span / n;
    const w = Math.max(3 * sf, slot * 0.5);
    const x0 = x - span / 2;
    const half = maxH / 2;
    const g = ctx.createLinearGradient(x0, 0, x0 + span, 0);
    g.addColorStop(0, rgba(c1, 1));
    g.addColorStop(0.5, rgba(mix(c1, c2, 0.5), 1));
    g.addColorStop(1, rgba(c2, 1));

    // thin guide line
    ctx.strokeStyle = rgba(WHITE, 0.1);
    ctx.lineWidth = 1 * sf;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + span, y);
    ctx.stroke();

    ctx.fillStyle = g;
    ctx.shadowColor = rgba(mix(c1, c2, 0.5), 0.5);
    ctx.shadowBlur = 12 * sf;
    const c = (n - 1) / 2;
    for (let i = 0; i < n; i++) {
      const idx = Math.min(S.n - 1, Math.floor((Math.abs(i - c) / c) * (S.n - 1) * 0.92));
      const h = Math.max(w, S.sm[idx] * half);
      const bx = x0 + i * slot + (slot - w) / 2;
      ctx.globalAlpha = 1;
      pill(ctx, bx, y - h, w, h - 1.5 * sf);
      ctx.fill();
      ctx.globalAlpha = 0.6;
      pill(ctx, bx, y + 1.5 * sf, w, h - 1.5 * sf);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ───────────────────────── 3. Smooth gradient area ─────────────────────────
  private smoothArea(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, c1: RGB, c2: RGB) {
    const n = S.n;
    const xs = this.xs;
    const ys = this.ys;
    const x0 = x - span / 2;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const win = Math.pow(Math.sin(Math.PI * u), 0.55); // taper both ends to the baseline
      const v = (S.sm[i] + (S.sm[i - 1] ?? S.sm[i]) * 0.5 + (S.sm[i + 1] ?? S.sm[i]) * 0.5) / 2;
      xs[i] = x0 + u * span;
      ys[i] = y - Math.max(2 * sf, v * maxH * win);
    }
    const fill = ctx.createLinearGradient(0, y - maxH, 0, y);
    fill.addColorStop(0, rgba(c2, 0.62));
    fill.addColorStop(0.7, rgba(c1, 0.16));
    fill.addColorStop(1, rgba(c1, 0));
    ctx.beginPath();
    ctx.moveTo(xs[0], y);
    curveThrough(ctx, xs, ys, n, false);
    ctx.lineTo(xs[n - 1], y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    // faint reflection
    const refl = ctx.createLinearGradient(0, y, 0, y + maxH * 0.4);
    refl.addColorStop(0, rgba(c1, 0.14));
    refl.addColorStop(1, rgba(c1, 0));
    ctx.beginPath();
    ctx.moveTo(xs[0], y);
    for (let i = 0; i < n; i++) ctx.lineTo(xs[i], y + (y - ys[i]) * 0.4);
    ctx.lineTo(xs[n - 1], y);
    ctx.closePath();
    ctx.fillStyle = refl;
    ctx.fill();

    const line = ctx.createLinearGradient(x0, 0, x0 + span, 0);
    line.addColorStop(0, rgba(c1, 1));
    line.addColorStop(1, rgba(c2, 1));
    ctx.beginPath();
    curveThrough(ctx, xs, ys, n);
    ctx.strokeStyle = line;
    ctx.lineWidth = 3 * sf;
    ctx.shadowColor = rgba(c1, 0.7);
    ctx.shadowBlur = 12 * sf;
    ctx.stroke();
  }

  // ───────────────────────── 4. Dual / triple wave ribbons ─────────────────────────
  private dualWave(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, t: number, c1: RGB, c2: RGB) {
    const n = S.n;
    const xs = this.xs;
    const ys = this.ys;
    const x0 = x - span / 2;
    const layers: Array<{ col: RGB; a: number; w: number; ph: number; k: number }> = [
      { col: c1, a: 1, w: 3.2, ph: 0, k: 1 },
      { col: mix(c1, c2, 0.5), a: 0.6, w: 2.2, ph: 1.7, k: 0.78 },
      { col: c2, a: 0.38, w: 1.6, ph: 3.4, k: 0.55 },
    ];
    for (const L of layers) {
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const win = Math.pow(Math.sin(Math.PI * u), 1.2);
        const carrier = Math.sin(i * 0.62 + t * 3.1 + L.ph) * 0.8 + Math.sin(i * 0.23 - t * 1.7 + L.ph) * 0.35;
        xs[i] = x0 + u * span;
        ys[i] = y + carrier * S.sm[i] * (maxH / 2) * win * L.k * (1 + S.kick * 0.4);
      }
      ctx.beginPath();
      curveThrough(ctx, xs, ys, n);
      ctx.strokeStyle = rgba(L.col, L.a);
      ctx.lineWidth = L.w * sf;
      ctx.shadowColor = rgba(L.col, 0.7);
      ctx.shadowBlur = (L.a > 0.9 ? 14 : 6) * sf;
      ctx.stroke();
    }
  }

  // ───────────────────────── 5. Radial rounded ticks ─────────────────────────
  private radialTicks(ctx: Ctx, x: number, y: number, R: number, maxH: number, sf: number, S: State, t: number, c1: RGB, c2: RGB) {
    const n = 96;
    const rot = -Math.PI / 2 + t * 0.06;
    const thick = Math.max(2 * sf, ((TAU * R) / n) * 0.46);
    const lenMax = Math.min(maxH * 0.7, R * 1.1);
    ctx.lineWidth = thick;
    for (let i = 0; i < n; i++) {
      const m = i < n / 2 ? i : n - 1 - i; // symmetric left/right
      const idx = Math.min(S.n - 1, Math.floor((m / (n / 2)) * (S.n - 1) * 0.9));
      const len = 4 * sf + S.sm[idx] * lenMax;
      const a = rot + (i / n) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const r0 = R * (1 + S.kick * 0.04);
      const col = mix(c1, c2, m / (n / 2));
      ctx.strokeStyle = rgba(col, 0.95);
      ctx.beginPath();
      ctx.moveTo(x + ca * r0, y + sa * r0);
      ctx.lineTo(x + ca * (r0 + len), y + sa * (r0 + len));
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2 * sf;
    ctx.strokeStyle = rgba(c1, 0.35);
    ctx.beginPath();
    ctx.arc(x, y, R * 0.9, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba(c2, 0.2 + S.kick * 0.4);
    ctx.lineWidth = 1.5 * sf;
    ctx.beginPath();
    ctx.arc(x, y, R * (0.78 + S.kick * 0.06), 0, TAU);
    ctx.stroke();
    // soft core
    const core = ctx.createRadialGradient(x, y, 0, x, y, R * 0.7);
    core.addColorStop(0, rgba(c1, 0.18 + S.bass * 0.2));
    core.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, R * 0.7, 0, TAU);
    ctx.fill();
  }

  // ───────────────────────── 6. Ring wave (smooth blob ring) ─────────────────────────
  private ringWave(ctx: Ctx, x: number, y: number, R: number, maxH: number, sf: number, S: State, t: number, c1: RGB, c2: RGB) {
    const m = 120;
    const xs = this.xs.length >= m + 3 ? this.xs : (this.xs = new Float32Array(m + 3));
    const ys = this.ys.length >= m + 3 ? this.ys : (this.ys = new Float32Array(m + 3));
    const amp = Math.min(maxH * 0.5, R * 0.9);
    const rot = t * 0.12;
    const build = (rad: number, k: number) => {
      for (let i = 0; i < m; i++) {
        const u = i / m;
        const mm = u < 0.5 ? u * 2 : (1 - u) * 2; // mirrored so the ring is symmetric
        const idx = Math.min(S.n - 1, Math.floor(mm * (S.n - 1) * 0.9));
        const v = (S.sm[idx] + S.sm[Math.min(S.n - 1, idx + 1)]) * 0.5;
        const a = -Math.PI / 2 + u * TAU + rot;
        const r = rad * (1 + S.kick * 0.05) + v * amp * k;
        xs[i] = x + Math.cos(a) * r;
        ys[i] = y + Math.sin(a) * r;
      }
      xs[m] = xs[0];
      ys[m] = ys[0];
      xs[m + 1] = xs[1];
      ys[m + 1] = ys[1];
      ctx.beginPath();
      ctx.moveTo((xs[0] + xs[1]) / 2, (ys[0] + ys[1]) / 2);
      for (let i = 1; i <= m; i++) ctx.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2);
      ctx.closePath();
    };

    build(R * 0.9, 0.55);
    const fill = ctx.createRadialGradient(x, y, R * 0.2, x, y, R * 1.4);
    fill.addColorStop(0, rgba(c1, 0.02));
    fill.addColorStop(1, rgba(c2, 0.22));
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = rgba(c2, 0.55);
    ctx.lineWidth = 1.8 * sf;
    ctx.stroke();

    build(R, 1);
    ctx.strokeStyle = rgba(c1, 1);
    ctx.lineWidth = 3.2 * sf;
    ctx.shadowColor = rgba(c1, 0.75);
    ctx.shadowBlur = 16 * sf;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = rgba(WHITE, 0.14);
    ctx.lineWidth = 1 * sf;
    ctx.beginPath();
    ctx.arc(x, y, R * 0.62, 0, TAU);
    ctx.stroke();
  }

  // ───────────────────────── 7. LED dot matrix ─────────────────────────
  private dotMatrix(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, c1: RGB, c2: RGB) {
    const cols = S.n;
    const rows = 14;
    const cw = span / cols;
    const ch = maxH / rows;
    const r = Math.max(1.5 * sf, Math.min(cw, ch) * 0.34);
    const x0 = x - span / 2 + cw / 2;
    const yb = y - ch / 2;

    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    for (let i = 0; i < cols; i++) {
      const lit = Math.round(S.sm[i] * rows);
      for (let j = lit; j < rows; j++) {
        const cx = x0 + i * cw;
        const cy = yb - j * ch;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, TAU);
      }
    }
    ctx.fill();

    ctx.shadowBlur = 8 * sf;
    for (let i = 0; i < cols; i++) {
      const lit = Math.round(S.sm[i] * rows);
      const pkRow = Math.min(rows - 1, Math.round(S.pk[i] * rows));
      for (let j = 0; j < lit; j++) {
        const col = mix(c1, c2, j / (rows - 1));
        ctx.fillStyle = rgba(col, 1);
        ctx.shadowColor = rgba(col, 0.8);
        ctx.beginPath();
        ctx.arc(x0 + i * cw, yb - j * ch, r, 0, TAU);
        ctx.fill();
      }
      if (pkRow >= lit && pkRow > 0) {
        ctx.fillStyle = rgba(WHITE, 0.9);
        ctx.shadowColor = rgba(WHITE, 0.6);
        ctx.beginPath();
        ctx.arc(x0 + i * cw, yb - pkRow * ch, r * 0.85, 0, TAU);
        ctx.fill();
      }
    }
  }

  // ───────────────────────── 8. Segmented peak meter ─────────────────────────
  private peakMeter(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, c1: RGB, c2: RGB) {
    const cols = S.n;
    const rows = 18;
    const cw = span / cols;
    const bw = cw * 0.72;
    const ch = maxH / rows;
    const bh = ch * 0.7;
    const x0 = x - span / 2 + (cw - bw) / 2;

    ctx.fillStyle = 'rgba(255,255,255,0.055)';
    ctx.beginPath();
    for (let i = 0; i < cols; i++) {
      const lit = Math.round(S.sm[i] * rows);
      for (let j = lit; j < rows; j++) ctx.roundRect(x0 + i * cw, y - (j + 1) * ch + (ch - bh), bw, bh, 2 * sf);
    }
    ctx.fill();

    for (let i = 0; i < cols; i++) {
      const lit = Math.round(S.sm[i] * rows);
      for (let j = 0; j < lit; j++) {
        const u = j / (rows - 1);
        const col = j >= rows - 2 ? mix(c2, WHITE, 0.45) : mix(c1, c2, u);
        ctx.fillStyle = rgba(col, 1);
        ctx.beginPath();
        ctx.roundRect(x0 + i * cw, y - (j + 1) * ch + (ch - bh), bw, bh, 2 * sf);
        ctx.fill();
      }
      const pj = Math.min(rows - 1, Math.round(S.pk[i] * rows));
      if (pj >= lit && pj > 0) {
        ctx.fillStyle = rgba(WHITE, 0.92);
        ctx.beginPath();
        ctx.roundRect(x0 + i * cw, y - (pj + 1) * ch + (ch - bh), bw, bh * 0.55, 2 * sf);
        ctx.fill();
      }
    }
  }

  // ───────────────────────── 9. Pulse line with peak markers ─────────────────────────
  private pulseLine(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, t: number, c1: RGB, c2: RGB) {
    const n = 96;
    const xs = this.xs.length >= n ? this.xs : (this.xs = new Float32Array(n));
    const ys = this.ys.length >= n ? this.ys : (this.ys = new Float32Array(n));
    const x0 = x - span / 2;

    // baseline + ticks
    ctx.strokeStyle = rgba(WHITE, 0.12);
    ctx.lineWidth = 1 * sf;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + span, y);
    for (let i = 0; i <= 12; i++) {
      const tx = x0 + (i / 12) * span;
      ctx.moveTo(tx, y - 5 * sf);
      ctx.lineTo(tx, y + 5 * sf);
    }
    ctx.stroke();

    const half = maxH / 2;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const bi = Math.min(S.n - 1, Math.floor(u * (S.n - 1) * 0.95));
      const win = Math.pow(Math.sin(Math.PI * u), 0.8);
      const sign = Math.sin(i * 1.15 + t * 5.5);
      xs[i] = x0 + u * span;
      ys[i] = y - sign * S.sm[bi] * half * win;
    }
    const g = ctx.createLinearGradient(x0, 0, x0 + span, 0);
    g.addColorStop(0, rgba(c1, 0.15));
    g.addColorStop(0.5, rgba(mix(c1, c2, 0.5), 1));
    g.addColorStop(1, rgba(c2, 0.15));
    ctx.beginPath();
    curveThrough(ctx, xs, ys, n);
    ctx.strokeStyle = g;
    ctx.lineWidth = 2.6 * sf;
    ctx.shadowColor = rgba(mix(c1, c2, 0.5), 0.8);
    ctx.shadowBlur = 14 * sf;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // markers on local peaks
    ctx.fillStyle = rgba(WHITE, 0.95);
    for (let i = 2; i < n - 2; i++) {
      const d = Math.abs(ys[i] - y);
      if (d > half * 0.45 && d >= Math.abs(ys[i - 1] - y) && d >= Math.abs(ys[i + 1] - y) && d >= Math.abs(ys[i - 2] - y) && d >= Math.abs(ys[i + 2] - y)) {
        ctx.beginPath();
        ctx.arc(xs[i], ys[i], 3.2 * sf, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = rgba(c1, 0.5);
        ctx.lineWidth = 1 * sf;
        ctx.beginPath();
        ctx.arc(xs[i], ys[i], 7 * sf, 0, TAU);
        ctx.stroke();
      }
    }
  }

  // ───────────────────────── 10. Orbit dots ─────────────────────────
  private orbitDots(ctx: Ctx, x: number, y: number, R: number, sf: number, S: State, t: number, c1: RGB, c2: RGB) {
    const rings = 4;
    for (let k = 0; k < rings; k++) {
      const rad = R * (0.4 + k * 0.2) * (1 + S.kick * 0.03);
      const count = 22 + k * 8;
      ctx.strokeStyle = rgba(mix(c1, c2, k / (rings - 1)), 0.14);
      ctx.lineWidth = 1 * sf;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, TAU);
      ctx.stroke();
      const dir = k % 2 === 0 ? 1 : -1;
      const base = t * 0.16 * (k + 1) * dir;
      for (let i = 0; i < count; i++) {
        const idx = Math.min(S.n - 1, Math.floor(((i + k * 5) % count) / count * (S.n - 1) * 0.9));
        const v = S.sm[idx];
        const a = base + (i / count) * TAU;
        const col = mix(c1, c2, (k + i / count) / rings);
        ctx.fillStyle = rgba(col, 0.55 + v * 0.45);
        ctx.shadowColor = rgba(col, 0.8);
        ctx.shadowBlur = (4 + v * 10) * sf;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * rad, y + Math.sin(a) * rad, (2 + v * 5.5) * sf, 0, TAU);
        ctx.fill();
      }
    }
    ctx.shadowBlur = 0;
    const cr = R * 0.14 * (1 + S.kick * 0.5 + S.bass * 0.3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, cr * 2.4);
    g.addColorStop(0, rgba(WHITE, 0.95));
    g.addColorStop(0.35, rgba(c1, 0.8));
    g.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, cr * 2.4, 0, TAU);
    ctx.fill();
  }

  // ───────────────────────── 11. Layered hills (flat paper-cut) ─────────────────────────
  private layeredHills(ctx: Ctx, x: number, y: number, span: number, maxH: number, sf: number, S: State, c1: RGB, c2: RGB) {
    const n = S.n;
    const xs = this.xs;
    const ys = this.ys;
    const tmp = this.ys2;
    const x0 = x - span / 2;
    const layers = 4;
    for (let j = 0; j < layers; j++) {
      const depth = j / (layers - 1); // 0 = back, 1 = front
      for (let i = 0; i < n; i++) tmp[i] = S.sm[Math.min(n - 1, Math.max(0, i + (j - 1)))];
      // wider smoothing for the back layers
      const passes = (layers - 1 - j) * 2 + 1;
      for (let p = 0; p < passes; p++) {
        let prev = tmp[0];
        for (let i = 1; i < n - 1; i++) {
          const cur = tmp[i];
          tmp[i] = (prev + cur * 2 + tmp[i + 1]) / 4;
          prev = cur;
        }
      }
      const k = 0.55 + depth * 0.45;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const win = Math.pow(Math.sin(Math.PI * u), 0.4);
        xs[i] = x0 + u * span;
        ys[i] = y - Math.max(3 * sf, tmp[i] * maxH * k * win) - (layers - 1 - j) * 6 * sf;
      }
      const col = mix(c2, c1, depth);
      const g = ctx.createLinearGradient(0, y - maxH, 0, y);
      g.addColorStop(0, rgba(col, 0.82 - (1 - depth) * 0.3));
      g.addColorStop(1, rgba(mix(col, [10, 12, 24], 0.5), 0.9));
      ctx.beginPath();
      ctx.moveTo(xs[0], y);
      curveThrough(ctx, xs, ys, n, false);
      ctx.lineTo(xs[n - 1], y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.beginPath();
      curveThrough(ctx, xs, ys, n);
      ctx.strokeStyle = rgba(WHITE, 0.16 + depth * 0.2);
      ctx.lineWidth = 1.4 * sf;
      ctx.stroke();
    }
  }

  // ───────────────────────── 12. Voice assistant pills ─────────────────────────
  private voicePills(ctx: Ctx, x: number, y: number, maxH: number, sf: number, S: State, t: number, c1: RGB, c2: RGB) {
    const count = 7;
    const w = Math.max(10 * sf, maxH * 0.14);
    const gap = w * 0.7;
    const total = count * w + (count - 1) * gap;
    const x0 = x - total / 2;
    const energy = [S.treble, S.mid, (S.mid + S.bass) / 2, S.bass, (S.mid + S.bass) / 2, S.mid, S.treble];
    const half = maxH / 2;
    const gradLen = half;
    for (let i = 0; i < count; i++) {
      const idle = 0.07 + Math.sin(t * 2.4 + i * 0.9) * 0.025;
      const v = clamp01(idle + energy[i] * 1.5 + (i === 3 ? S.kick * 0.4 : 0));
      const h = Math.max(w, v * maxH);
      const px = x0 + i * (w + gap);
      const col = mix(c1, c2, i / (count - 1));
      const g = ctx.createLinearGradient(0, y - gradLen, 0, y + gradLen);
      g.addColorStop(0, rgba(mix(col, WHITE, 0.35), 1));
      g.addColorStop(0.5, rgba(col, 1));
      g.addColorStop(1, rgba(mix(col, c2, 0.5), 0.9));
      ctx.fillStyle = g;
      ctx.shadowColor = rgba(col, 0.55 + v * 0.3);
      ctx.shadowBlur = (10 + v * 14) * sf;
      pill(ctx, px, y - h / 2, w, h);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
}
