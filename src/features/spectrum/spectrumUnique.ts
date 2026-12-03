import type { SpectrumConfig } from '../../lib/types/project';
import { State, hex, rgba, mix, clamp01, pill, TAU, WHITE, type Ctx, type RGB } from './spectrum2d';

/**
 * SpectrumUniqueRenderer — 16 gaya dengan BENTUK/MEKANIK yang belum ada di koleksi lain:
 * string art, ECG, spectrogram air terjun, pohon fraktal, not jatuh, senar bergetar, bola memantul,
 * poligon bersarang, jarum VU analog, candlestick, activity rings, tabung cairan, domino, pin art,
 * barcode, dan batang kaca buram.
 *
 * Digerakkan hanya oleh bin analyzer + waktu lagu (songTime), jadi preview, pause, dan export identik.
 * State (riwayat/fisika) disimpan per layer spectrum (config.id).
 */

export const SPECTRUM_UNIQUE_STYLES = [
  'String Art Weave',
  'ECG Heartbeat Scroll',
  'Waterfall Spectrogram',
  'Fractal Pulse Tree',
  'Falling Notes Roll',
  'Vibrating Strings',
  'Bouncing Balls EQ',
  'Nested Polygons',
  'Analog VU Needles',
  'Candlestick Market',
  'Activity Rings',
  'Liquid Tubes',
  'Domino Tilt',
  'Pin Art Board',
  'Barcode Pulse',
  'Frosted Glass Bars',
] as const;

const STYLE_SET = new Set<string>(SPECTRUM_UNIQUE_STYLES);
export function isSpectrumUniqueStyle(style: string): boolean {
  return STYLE_SET.has(style);
}

const BINS: Record<string, number> = {
  'String Art Weave': 40,
  'ECG Heartbeat Scroll': 24,
  'Waterfall Spectrogram': 40,
  'Fractal Pulse Tree': 32,
  'Falling Notes Roll': 24,
  'Vibrating Strings': 8,
  'Bouncing Balls EQ': 24,
  'Nested Polygons': 48,
  'Analog VU Needles': 24,
  'Candlestick Market': 36,
  'Activity Rings': 5,
  'Liquid Tubes': 10,
  'Domino Tilt': 40,
  'Pin Art Board': 40,
  'Barcode Pulse': 64,
  'Frosted Glass Bars': 24,
};

interface Layer {
  S: State;
  style: string;
  d: Record<string, any>;
}

interface Ctx2 {
  c: Ctx;
  x: number;
  y: number;
  span: number;
  maxH: number;
  R: number;
  sf: number;
  S: State;
  d: Record<string, any>;
  t: number;
  c1: RGB;
  c2: RGB;
}

export class SpectrumUniqueRenderer {
  private layers = new Map<string, Layer>();

  private layerFor(id: string, style: string): Layer {
    let l = this.layers.get(id);
    if (!l) {
      l = { S: new State(), style, d: {} };
      this.layers.set(id, l);
      if (this.layers.size > 16) {
        const first = this.layers.keys().next().value;
        if (first !== undefined && first !== id) this.layers.delete(first);
      }
    }
    if (l.style !== style) {
      l.style = style;
      l.d = {};
    }
    return l;
  }

  render(
    ctx: Ctx,
    width: number,
    _height: number,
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
    const L = this.layerFor(config.id || 'default', style);
    L.S.update(frequencies, BINS[style] ?? 32, songTime, beatFactor);
    const o: Ctx2 = {
      c: ctx,
      x: posX,
      y: posY,
      span: width * 0.72 * (config.scale ?? 1),
      maxH: Math.max(20, (config.height || 200) * scale),
      R: Math.max(30 * sf, (config.radius || 150) * scale),
      sf,
      S: L.S,
      d: L.d,
      t: songTime ?? 0,
      c1: hex(config.color, [0, 245, 212]),
      c2: hex(config.secondaryColor, [247, 37, 133]),
    };
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    switch (style) {
      case 'String Art Weave': this.stringArt(o); break;
      case 'ECG Heartbeat Scroll': this.ecg(o); break;
      case 'Waterfall Spectrogram': this.waterfall(o); break;
      case 'Fractal Pulse Tree': this.tree(o); break;
      case 'Falling Notes Roll': this.notes(o); break;
      case 'Vibrating Strings': this.strings(o); break;
      case 'Bouncing Balls EQ': this.balls(o); break;
      case 'Nested Polygons': this.polygons(o); break;
      case 'Analog VU Needles': this.vu(o); break;
      case 'Candlestick Market': this.candles(o); break;
      case 'Activity Rings': this.rings(o); break;
      case 'Liquid Tubes': this.tubes(o); break;
      case 'Domino Tilt': this.dominoes(o); break;
      case 'Pin Art Board': this.pins(o); break;
      case 'Barcode Pulse': this.barcode(o); break;
      case 'Frosted Glass Bars': this.glassBars(o); break;
    }
    ctx.restore();
  }

  /** Jalankan `fn` sekali per `period` detik waktu lagu (aman untuk seek: batas langkah 6). */
  private ticks(o: Ctx2, key: string, period: number, fn: () => void) {
    let acc = (o.d[key] ?? 0) + o.S.dt;
    let guard = 0;
    while (acc >= period && guard++ < 6) {
      acc -= period;
      fn();
    }
    if (guard >= 6) acc = 0;
    o.d[key] = acc;
  }

  // ───────────── 1. String Art Weave ─────────────
  private stringArt(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const n = S.n;
    const x0 = x - span / 2;
    const gap = 14 * sf;
    const half = maxH / 2;
    const ax: number[] = [], ay: number[] = [], by: number[] = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const win = Math.pow(Math.sin(Math.PI * u), 0.5);
      const v = S.sm[i];
      const w = S.sm[n - 1 - i];
      ax.push(x0 + u * span);
      ay.push(y - gap - Math.max(2 * sf, v * half * (0.35 + win * 0.65)));
      by.push(y + gap + Math.max(2 * sf, w * half * (0.35 + win * 0.65)));
    }
    c.lineWidth = Math.max(1, 1.2 * sf);
    for (let i = 0; i < n; i++) {
      const col = mix(c1, c2, i / (n - 1));
      c.strokeStyle = rgba(col, 0.55);
      c.beginPath(); c.moveTo(ax[i], ay[i]); c.lineTo(ax[n - 1 - i], by[n - 1 - i]); c.stroke();
      c.strokeStyle = rgba(col, 0.2);
      c.beginPath(); c.moveTo(ax[i], ay[i]); c.lineTo(ax[i], by[i]); c.stroke();
    }
    for (const arr of [ay, by]) {
      c.beginPath();
      c.moveTo(ax[0], arr[0]);
      for (let i = 1; i < n; i++) c.lineTo(ax[i], arr[i]);
      c.strokeStyle = rgba(WHITE, 0.55);
      c.lineWidth = 1.6 * sf;
      c.stroke();
    }
  }

  // ───────────── 2. ECG Heartbeat Scroll ─────────────
  private ecg(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const N = 170;
    if (!o.d.h) { o.d.h = new Float32Array(N); o.d.q = []; o.d.cool = 0; o.d.k = 0; }
    const h: Float32Array = o.d.h;
    const q: number[] = o.d.q;
    o.d.cool = Math.max(0, o.d.cool - S.dt);
    if (S.kick > 0.22 && o.d.cool <= 0 && q.length === 0) {
      q.push(0.08, 0.16, 0.05, -0.18, 1, -0.55, 0.12, 0.05, 0.22, 0.3, 0.18, 0.06);
      o.d.cool = 0.28;
    }
    this.ticks(o, 'acc', 1 / 50, () => {
      o.d.k++;
      const base = Math.sin(o.d.k * 0.7) * 0.02 * (1 + S.level * 3);
      const v = q.length ? (q.shift() as number) * (0.55 + S.level * 1.1) : base;
      h.copyWithin(0, 1);
      h[N - 1] = v;
    });
    const x0 = x - span / 2;
    const half = maxH / 2;
    c.strokeStyle = rgba(WHITE, 0.07);
    c.lineWidth = sf;
    c.beginPath();
    for (let i = 0; i <= 10; i++) { c.moveTo(x0 + (i / 10) * span, y - half); c.lineTo(x0 + (i / 10) * span, y + half); }
    for (let j = -2; j <= 2; j++) { c.moveTo(x0, y + (j / 2) * half); c.lineTo(x0 + span, y + (j / 2) * half); }
    c.stroke();
    const g = c.createLinearGradient(x0, 0, x0 + span, 0);
    g.addColorStop(0, rgba(c1, 0));
    g.addColorStop(0.7, rgba(c1, 0.9));
    g.addColorStop(1, rgba(c2, 1));
    c.beginPath();
    for (let i = 0; i < N; i++) {
      const px = x0 + (i / (N - 1)) * span;
      const py = y - h[i] * half;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.strokeStyle = g;
    c.lineWidth = 2.6 * sf;
    c.shadowColor = rgba(c1, 0.8);
    c.shadowBlur = 12 * sf;
    c.stroke();
    c.shadowBlur = 0;
    const hx = x0 + span, hy = y - h[N - 1] * half;
    c.fillStyle = rgba(WHITE, 0.95);
    c.beginPath(); c.arc(hx, hy, 4 * sf, 0, TAU); c.fill();
    c.strokeStyle = rgba(c2, 0.5);
    c.beginPath(); c.arc(hx, hy, 9 * sf * (1 + S.kick * 0.5), 0, TAU); c.stroke();
  }

  // ───────────── 3. Waterfall Spectrogram ─────────────
  private waterfall(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const COLS = S.n, ROWS = 26;
    if (!o.d.g) o.d.g = new Float32Array(COLS * ROWS);
    const g: Float32Array = o.d.g;
    this.ticks(o, 'acc', 0.07, () => {
      g.copyWithin(COLS, 0, COLS * (ROWS - 1));
      for (let i = 0; i < COLS; i++) g[i] = S.sm[i];
    });
    const key = `${c1}|${c2}`;
    if (o.d.lutKey !== key) {
      o.d.lutKey = key;
      o.d.lut = Array.from({ length: 16 }, (_, k) => {
        const v = k / 15;
        const col = v < 0.5 ? mix([8, 10, 22], c2, v * 2) : v < 0.85 ? mix(c2, c1, (v - 0.5) / 0.35) : mix(c1, WHITE, (v - 0.85) / 0.15);
        return rgba(col, 0.15 + v * 0.85);
      });
    }
    const lut: string[] = o.d.lut;
    const cw = span / COLS, ch = maxH / ROWS;
    const x0 = x - span / 2, y0 = y - maxH;
    const pad = Math.max(0.8, Math.min(cw, ch) * 0.12);
    for (let r = 0; r < ROWS; r++) {
      for (let i = 0; i < COLS; i++) {
        const v = g[r * COLS + i] * (1 - r / (ROWS * 1.6));
        if (v < 0.03) continue;
        c.fillStyle = lut[Math.min(15, Math.floor(v * 16))];
        c.fillRect(x0 + i * cw + pad, y0 + r * ch + pad, cw - pad * 2, ch - pad * 2);
      }
    }
    c.strokeStyle = rgba(WHITE, 0.12);
    c.lineWidth = sf;
    c.strokeRect(x0, y0, span, maxH);
  }

  // ───────────── 4. Fractal Pulse Tree ─────────────
  private tree(o: Ctx2) {
    const { c, S, x, y, maxH, sf, c1, c2, t } = o;
    const DEPTH = 7;
    const L0 = maxH * 0.3;
    const spread = 0.36 + S.mid * 0.55 + S.kick * 0.1;
    const tips: number[] = [];
    const branch = (bx: number, by: number, ang: number, len: number, d: number) => {
      const e = S.sm[Math.min(S.n - 1, d * 4 + 1)];
      const l = len * (0.78 + e * 0.5);
      const ex = bx + Math.cos(ang) * l;
      const ey = by + Math.sin(ang) * l;
      c.strokeStyle = rgba(mix(c2, c1, d / DEPTH), 0.9);
      c.lineWidth = Math.max(1, 7 * sf * Math.pow(0.68, d));
      c.beginPath(); c.moveTo(bx, by); c.lineTo(ex, ey); c.stroke();
      if (d >= DEPTH) { tips.push(ex, ey); return; }
      const sway = Math.sin(t * 0.9 + d * 0.8) * 0.06 + (S.bass - 0.2) * 0.04;
      branch(ex, ey, ang - spread + sway, len * 0.74, d + 1);
      branch(ex, ey, ang + spread + sway, len * 0.74, d + 1);
    };
    c.shadowColor = rgba(c1, 0.5);
    c.shadowBlur = 8 * sf;
    branch(x, y, -Math.PI / 2, L0, 0);
    c.shadowBlur = 0;
    for (let i = 0; i < tips.length; i += 2) {
      const r = (2 + S.treble * 7 + S.kick * 3) * sf;
      c.fillStyle = rgba(mix(c1, WHITE, 0.5), 0.9);
      c.beginPath(); c.arc(tips[i], tips[i + 1], r, 0, TAU); c.fill();
    }
  }

  // ───────────── 5. Falling Notes Roll ─────────────
  private notes(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const n = S.n;
    if (!o.d.n) { o.d.n = Array.from({ length: n }, () => [] as { p: number; h: number; a: number }[]); o.d.cool = new Float32Array(n); o.d.key = new Float32Array(n); }
    const lanes: { p: number; h: number; a: number }[][] = o.d.n;
    const cool: Float32Array = o.d.cool, key: Float32Array = o.d.key;
    const fall = maxH * 0.9; // tinggi jatuh (px) ditempuh ~1.1 dtk
    const slot = span / n;
    const x0 = x - span / 2;
    for (let i = 0; i < n; i++) {
      cool[i] = Math.max(0, cool[i] - S.dt);
      if (S.sm[i] > 0.42 && S.raw[i] > S.sm[i] * 0.98 && cool[i] <= 0 && lanes[i].length < 5) {
        lanes[i].push({ p: 0, h: (0.06 + S.sm[i] * 0.16) * maxH, a: 0.6 + S.sm[i] * 0.4 });
        cool[i] = 0.16;
      }
      key[i] *= Math.exp(-S.dt * 7);
      for (const nt of lanes[i]) nt.p += S.dt / 1.1;
      lanes[i] = lanes[i].filter((nt) => {
        const bottom = nt.p * fall;
        if (bottom >= fall) { key[i] = Math.max(key[i], nt.a); return false; }
        return true;
      });
    }
    const w = Math.max(3 * sf, slot * 0.72);
    for (let i = 0; i < n; i++) {
      const col = mix(c1, c2, i / (n - 1));
      const bx = x0 + i * slot + (slot - w) / 2;
      for (const nt of lanes[i]) {
        const bottom = nt.p * fall;
        const top = Math.max(0, bottom - nt.h);
        c.fillStyle = rgba(col, nt.a);
        c.shadowColor = rgba(col, 0.6);
        c.shadowBlur = 8 * sf;
        pill(c, bx, y - maxH + top, w, Math.max(w * 0.8, bottom - top));
        c.fill();
      }
    }
    c.shadowBlur = 0;
    for (let i = 0; i < n; i++) {
      const col = mix(c1, c2, i / (n - 1));
      const bx = x0 + i * slot + (slot - w) / 2;
      c.fillStyle = key[i] > 0.04 ? rgba(mix(col, WHITE, 0.4), 0.35 + key[i] * 0.65) : rgba(WHITE, 0.09);
      c.beginPath(); c.roundRect(bx, y - maxH + fall + 4 * sf, w, maxH * 0.1, 3 * sf); c.fill();
    }
  }

  // ───────────── 6. Vibrating Strings ─────────────
  private strings(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2, t } = o;
    const K = 8, SEG = 64;
    const x0 = x - span / 2;
    const gap = maxH / (K - 1);
    for (let k = 0; k < K; k++) {
      const yy = y - maxH / 2 + k * gap;
      const amp = S.sm[k] * gap * 1.5;
      const w = TAU * (1.4 + k * 0.42);
      const col = mix(c1, c2, k / (K - 1));
      c.beginPath();
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG;
        const d = amp * (Math.sin(Math.PI * u) * Math.sin(w * t) + 0.4 * Math.sin(2 * Math.PI * u) * Math.sin(w * 2.07 * t + k));
        const px = x0 + u * span;
        if (i === 0) c.moveTo(px, yy + d); else c.lineTo(px, yy + d);
      }
      c.strokeStyle = rgba(col, 0.95);
      c.lineWidth = (4.2 - k * 0.38) * sf;
      c.shadowColor = rgba(col, 0.7);
      c.shadowBlur = (6 + S.sm[k] * 14) * sf;
      c.stroke();
      c.shadowBlur = 0;
      c.fillStyle = rgba(WHITE, 0.7);
      c.beginPath(); c.arc(x0, yy, 3.4 * sf, 0, TAU); c.arc(x0 + span, yy, 3.4 * sf, 0, TAU); c.fill();
    }
  }

  // ───────────── 7. Bouncing Balls EQ ─────────────
  private balls(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const n = S.n;
    if (!o.d.h) { o.d.h = new Float32Array(n); o.d.v = new Float32Array(n); }
    const hh: Float32Array = o.d.h, vv: Float32Array = o.d.v;
    const g = 2600 * sf;
    const slot = span / n;
    const x0 = x - span / 2;
    const r = Math.max(4 * sf, slot * 0.3);
    const dt = Math.min(0.05, S.dt);
    for (let i = 0; i < n; i++) {
      vv[i] -= g * dt;
      hh[i] += vv[i] * dt;
      const target = Math.max(0, S.sm[i]) * (maxH - r * 2);
      if (hh[i] <= 0) {
        hh[i] = 0;
        const imp = Math.sqrt(2 * g * Math.max(target, 6 * sf));
        vv[i] = Math.max(-vv[i] * 0.45, imp);
      }
    }
    c.fillStyle = rgba(WHITE, 0.14);
    c.fillRect(x0, y + r * 1.4, span, 2 * sf);
    for (let i = 0; i < n; i++) {
      const col = mix(c1, c2, i / (n - 1));
      const bx = x0 + i * slot + slot / 2;
      const by = y - r - hh[i];
      const sh = 1 - clamp01(hh[i] / maxH);
      c.fillStyle = rgba(col, 0.25 * sh);
      c.beginPath(); c.ellipse(bx, y + r * 1.4 - 1 * sf, r * (0.5 + sh * 0.7), r * 0.22, 0, 0, TAU); c.fill();
      for (let k = 3; k >= 1; k--) {
        c.fillStyle = rgba(col, 0.1 * (4 - k));
        c.beginPath(); c.arc(bx, by + clamp01(Math.abs(vv[i]) / (1800 * sf)) * k * r * 0.8 * Math.sign(vv[i]), r * (1 - k * 0.1), 0, TAU); c.fill();
      }
      const gr = c.createRadialGradient(bx - r * 0.3, by - r * 0.35, r * 0.1, bx, by, r);
      gr.addColorStop(0, rgba(WHITE, 0.95));
      gr.addColorStop(0.4, rgba(col, 1));
      gr.addColorStop(1, rgba(mix(col, c2, 0.4), 0.9));
      c.fillStyle = gr;
      c.shadowColor = rgba(col, 0.6);
      c.shadowBlur = 8 * sf;
      c.beginPath(); c.arc(bx, by, r, 0, TAU); c.fill();
    }
    c.shadowBlur = 0;
  }

  // ───────────── 8. Nested Polygons ─────────────
  private polygons(o: Ctx2) {
    const { c, S, x, y, R, sf, c1, c2, t } = o;
    const layers = 6;
    c.shadowBlur = 10 * sf;
    for (let k = 0; k < layers; k++) {
      const sides = 3 + k;
      const base = R * (0.28 + k * 0.14) * (1 + S.kick * 0.05);
      const rot = t * 0.28 * (k % 2 ? -1 : 1) * (0.5 + k * 0.15);
      const col = mix(c1, c2, k / (layers - 1));
      c.beginPath();
      const pts: number[] = [];
      for (let i = 0; i < sides; i++) {
        const a = rot + (i / sides) * TAU - Math.PI / 2;
        const v = S.sm[Math.min(S.n - 1, Math.floor(((i + k * 3) % sides) / sides * S.n * 0.9 + k))];
        const rr = base + v * R * 0.22;
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        pts.push(px, py);
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath();
      c.fillStyle = rgba(col, 0.05);
      c.fill();
      c.strokeStyle = rgba(col, 0.95 - k * 0.08);
      c.shadowColor = rgba(col, 0.7);
      c.lineWidth = (2.6 - k * 0.15) * sf;
      c.stroke();
      c.fillStyle = rgba(WHITE, 0.9);
      for (let i = 0; i < pts.length; i += 2) { c.beginPath(); c.arc(pts[i], pts[i + 1], 2.4 * sf, 0, TAU); c.fill(); }
    }
    c.shadowBlur = 0;
    const cr = R * 0.08 * (1 + S.bass * 0.6 + S.kick * 0.4);
    c.fillStyle = rgba(WHITE, 0.9);
    c.beginPath(); c.arc(x, y, cr, 0, TAU); c.fill();
  }

  // ───────────── 9. Analog VU Needles ─────────────
  private vu(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    if (!o.d.nd) o.d.nd = [0, 0, 0, 0]; // [posL, velL, posR, velR]
    const nd: number[] = o.d.nd;
    const dt = Math.min(0.05, S.dt);
    const target = [clamp01((S.bass * 0.9 + S.mid * 0.7) * 1.25), clamp01((S.mid * 0.8 + S.treble * 1.1) * 1.4)];
    for (let k = 0; k < 2; k++) {
      const p = k * 2, v = p + 1;
      const acc = (target[k] - nd[p]) * 180 - nd[v] * 16; // pegas teredam: ayunan wajar seperti jarum sungguhan
      nd[v] += acc * dt;
      nd[p] = clamp01(nd[p] + nd[v] * dt);
    }
    const w = Math.min(span / 2 - 10 * sf, maxH * 1.5);
    const h = w * 0.78;
    for (let k = 0; k < 2; k++) {
      const cx = x + (k ? 1 : -1) * (w / 2 + 8 * sf);
      const top = y - h;
      c.fillStyle = 'rgba(18,16,12,0.78)';
      c.beginPath(); c.roundRect(cx - w / 2, top, w, h, 12 * sf); c.fill();
      c.strokeStyle = rgba(mix(c1, WHITE, 0.4), 0.5);
      c.lineWidth = 2 * sf;
      c.stroke();
      const px = cx, py = y - h * 0.1;
      const rad = h * 0.82;
      const a0 = -Math.PI * 0.82, a1 = -Math.PI * 0.18;
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const a = a0 + (a1 - a0) * u;
        const hot = u > 0.72;
        const major = i % 4 === 0;
        c.strokeStyle = hot ? rgba(c2, 0.95) : rgba(WHITE, major ? 0.85 : 0.4);
        c.lineWidth = (major ? 2.2 : 1.2) * sf;
        c.beginPath();
        c.moveTo(px + Math.cos(a) * rad * (major ? 0.84 : 0.9), py + Math.sin(a) * rad * (major ? 0.84 : 0.9));
        c.lineTo(px + Math.cos(a) * rad, py + Math.sin(a) * rad);
        c.stroke();
      }
      c.strokeStyle = rgba(c2, 0.8);
      c.lineWidth = 4 * sf;
      c.beginPath(); c.arc(px, py, rad * 1.04, a0 + (a1 - a0) * 0.72, a1); c.stroke();
      c.fillStyle = rgba(WHITE, 0.75);
      c.font = `700 ${Math.round(h * 0.16)}px sans-serif`;
      c.textAlign = 'center';
      c.fillText(k ? 'R  VU' : 'L  VU', px, top + h * 0.42);
      const na = a0 + (a1 - a0) * nd[k * 2];
      c.strokeStyle = rgba(mix(c1, WHITE, 0.2), 1);
      c.lineWidth = 2.6 * sf;
      c.shadowColor = rgba(c1, 0.7);
      c.shadowBlur = 8 * sf;
      c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(na) * rad * 0.97, py + Math.sin(na) * rad * 0.97); c.stroke();
      c.shadowBlur = 0;
      c.fillStyle = rgba(WHITE, 0.9);
      c.beginPath(); c.arc(px, py, 6 * sf, 0, TAU); c.fill();
    }
  }

  // ───────────── 10. Candlestick Market ─────────────
  private candles(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const n = S.n;
    if (!o.d.open) { o.d.open = new Float32Array(n); o.d.ema = new Float32Array(n); }
    const open: Float32Array = o.d.open, ema: Float32Array = o.d.ema;
    if (!o.d.snap) o.d.snap = new Float32Array(n);
    const snap: Float32Array = o.d.snap;
    this.ticks(o, 'acc', 0.11, () => { for (let i = 0; i < n; i++) { open[i] = snap[i]; snap[i] = S.sm[i]; } });
    const slot = span / n, w = Math.max(3 * sf, slot * 0.5);
    const x0 = x - span / 2;
    c.strokeStyle = rgba(WHITE, 0.08);
    c.lineWidth = sf;
    c.beginPath();
    for (let j = 0; j <= 4; j++) { c.moveTo(x0, y - (j / 4) * maxH); c.lineTo(x0 + span, y - (j / 4) * maxH); }
    c.stroke();
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const cl = S.sm[i], op = open[i];
      const hi = Math.max(cl, op, S.raw[i]) + 0.02, lo = Math.max(0, Math.min(cl, op) - 0.03);
      const up = cl >= op;
      const col = up ? c1 : c2;
      const cx = x0 + i * slot + slot / 2;
      c.strokeStyle = rgba(col, 0.95);
      c.lineWidth = 1.6 * sf;
      c.beginPath(); c.moveTo(cx, y - hi * maxH); c.lineTo(cx, y - lo * maxH); c.stroke();
      const bt = y - Math.max(cl, op) * maxH;
      const bh = Math.max(2 * sf, Math.abs(cl - op) * maxH);
      c.fillStyle = up ? rgba(col, 0.9) : rgba(col, 0.25);
      c.fillRect(cx - w / 2, bt, w, bh);
      c.strokeRect(cx - w / 2, bt, w, bh);
      ema[i] = ema[i] + (cl - ema[i]) * 0.35;
    }
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const px = x0 + i * slot + slot / 2;
      const py = y - ema[i] * maxH;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.strokeStyle = rgba(WHITE, 0.7);
    c.lineWidth = 1.6 * sf;
    c.setLineDash([5 * sf, 4 * sf]);
    c.stroke();
    c.setLineDash([]);
  }

  // ───────────── 11. Activity Rings ─────────────
  private rings(o: Ctx2) {
    const { c, S, x, y, R, sf, c1, c2 } = o;
    const K = 5, th = R * 0.085;
    for (let k = 0; k < K; k++) {
      const rad = R * (0.4 + k * 0.14);
      const col = mix(c1, c2, k / (K - 1));
      c.lineWidth = th;
      c.strokeStyle = rgba(col, 0.14);
      c.beginPath(); c.arc(x, y, rad, 0, TAU); c.stroke();
      const v = clamp01(S.sm[k] * 1.15 + 0.02);
      const a0 = -Math.PI / 2, a1 = a0 + v * TAU;
      c.strokeStyle = rgba(col, 0.97);
      c.shadowColor = rgba(col, 0.7);
      c.shadowBlur = 10 * sf;
      c.beginPath(); c.arc(x, y, rad, a0, a1); c.stroke();
      c.shadowBlur = 0;
      c.fillStyle = rgba(WHITE, 0.95);
      c.beginPath(); c.arc(x + Math.cos(a1) * rad, y + Math.sin(a1) * rad, th * 0.22, 0, TAU); c.fill();
    }
  }

  // ───────────── 12. Liquid Tubes ─────────────
  private tubes(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2, t } = o;
    const K = S.n;
    const slot = span / K, w = Math.min(slot * 0.62, maxH * 0.32);
    const x0 = x - span / 2;
    for (let k = 0; k < K; k++) {
      const col = mix(c1, c2, k / (K - 1));
      const bx = x0 + k * slot + (slot - w) / 2;
      const top = y - maxH;
      const lvl = 0.06 + S.sm[k] * 0.9;
      const ly = y - lvl * maxH;
      c.save();
      c.beginPath(); c.roundRect(bx, top, w, maxH, w / 2); c.clip();
      const g = c.createLinearGradient(0, ly, 0, y);
      g.addColorStop(0, rgba(mix(col, WHITE, 0.25), 0.95));
      g.addColorStop(1, rgba(mix(col, c2, 0.5), 0.9));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(bx, y);
      for (let i = 0; i <= 12; i++) c.lineTo(bx + (i / 12) * w, ly + Math.sin(i * 0.9 + t * 3 + k) * 3 * sf);
      c.lineTo(bx + w, y);
      c.closePath(); c.fill();
      c.fillStyle = rgba(WHITE, 0.55);
      for (let b = 0; b < 3; b++) {
        const p = (t * (0.18 + b * 0.07) + k * 0.31 + b * 0.37) % 1;
        c.beginPath(); c.arc(bx + w * (0.3 + 0.4 * ((b * 0.37 + k * 0.13) % 1)), y - p * (y - ly), (1.5 + b) * sf, 0, TAU); c.fill();
      }
      c.restore();
      c.strokeStyle = rgba(WHITE, 0.4);
      c.lineWidth = 1.6 * sf;
      c.beginPath(); c.roundRect(bx, top, w, maxH, w / 2); c.stroke();
      c.strokeStyle = rgba(WHITE, 0.3);
      c.lineWidth = 2.2 * sf;
      c.beginPath(); c.moveTo(bx + w * 0.22, top + w * 0.6); c.lineTo(bx + w * 0.22, y - w * 0.6); c.stroke();
    }
  }

  // ───────────── 13. Domino Tilt ─────────────
  private dominoes(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const n = S.n;
    const slot = span / n, w = Math.max(4 * sf, slot * 0.42), h = maxH * 0.62;
    const x0 = x - span / 2;
    c.fillStyle = rgba(WHITE, 0.12);
    c.fillRect(x0 - 6 * sf, y, span + 12 * sf, 2 * sf);
    for (let i = 0; i < n; i++) {
      const col = mix(c1, c2, i / (n - 1));
      const ang = clamp01(S.sm[i] * 1.1) * 1.15;
      const px = x0 + i * slot + slot / 2 + w / 2;
      c.save();
      c.translate(px, y);
      c.rotate(ang);
      const g = c.createLinearGradient(-w, 0, 0, 0);
      g.addColorStop(0, rgba(mix(col, WHITE, 0.25), 0.95));
      g.addColorStop(1, rgba(col, 0.95));
      c.fillStyle = g;
      c.shadowColor = rgba(col, 0.5);
      c.shadowBlur = 6 * sf;
      c.beginPath(); c.roundRect(-w, -h, w, h, 3 * sf); c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = rgba(WHITE, 0.55);
      c.lineWidth = sf;
      c.beginPath(); c.moveTo(-w, -h / 2); c.lineTo(0, -h / 2); c.stroke();
      c.fillStyle = rgba(WHITE, 0.9);
      for (const q of [0.25, 0.75]) { c.beginPath(); c.arc(-w / 2, -h * q, Math.max(1.2, w * 0.13), 0, TAU); c.fill(); }
      c.restore();
    }
  }

  // ───────────── 14. Pin Art Board ─────────────
  private pins(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2, t } = o;
    const cols = S.n, rows = 14;
    const cw = span / cols, ch = maxH / rows;
    const x0 = x - span / 2, y0 = y - maxH;
    const r = Math.min(cw, ch) * 0.38;
    for (let j = 0; j < rows; j++) {
      const rj = Math.abs(j - (rows - 1) / 2) / ((rows - 1) / 2);
      for (let i = 0; i < cols; i++) {
        const v = clamp01(S.sm[i] * (1 - rj * 0.75) * 1.2 + Math.sin(i * 0.5 + j * 0.6 + t * 2) * 0.04 * S.level);
        const px = x0 + i * cw + cw / 2, py = y0 + j * ch + ch / 2;
        const lift = v * r * 0.7;
        c.fillStyle = 'rgba(0,0,0,0.35)';
        c.beginPath(); c.arc(px + lift * 0.6, py + lift * 0.6, r, 0, TAU); c.fill();
        const col = mix([64, 68, 84], mix(c1, c2, j / (rows - 1)), v);
        const g = c.createRadialGradient(px - lift - r * 0.3, py - lift - r * 0.3, r * 0.1, px - lift, py - lift, r * (1 + v * 0.15));
        g.addColorStop(0, rgba(mix(col, WHITE, 0.55), 1));
        g.addColorStop(1, rgba(col, 1));
        c.fillStyle = g;
        c.beginPath(); c.arc(px - lift, py - lift, r * (1 + v * 0.15), 0, TAU); c.fill();
      }
    }
  }

  // ───────────── 15. Barcode Pulse ─────────────
  private barcode(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2, t } = o;
    const n = S.n;
    const ws: number[] = [];
    let tot = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.35 + S.sm[i] * 2.4 + (i % 3 === 0 ? 0.5 : 0);
      ws.push(w);
      tot += w + 0.55;
    }
    const k = span / tot;
    const x0 = x - span / 2;
    const g = c.createLinearGradient(0, y - maxH, 0, y);
    g.addColorStop(0, rgba(c1, 1));
    g.addColorStop(1, rgba(mix(c1, c2, 0.6), 1));
    let px = x0;
    c.fillStyle = g;
    for (let i = 0; i < n; i++) {
      const w = ws[i] * k;
      const h = maxH * (i % 5 === 0 ? 1 : 0.84);
      c.fillRect(px, y - h, w, h);
      px += w + 0.55 * k;
    }
    const sx = x0 + ((t * 0.32) % 1) * span;
    c.strokeStyle = rgba(c2, 0.95);
    c.lineWidth = 2.5 * sf;
    c.shadowColor = rgba(c2, 0.9);
    c.shadowBlur = 14 * sf;
    c.beginPath(); c.moveTo(sx, y - maxH - 10 * sf); c.lineTo(sx, y + 10 * sf); c.stroke();
    c.shadowBlur = 0;
  }

  // ───────────── 16. Frosted Glass Bars ─────────────
  private glassBars(o: Ctx2) {
    const { c, S, x, y, span, maxH, sf, c1, c2 } = o;
    const n = S.n;
    const slot = span / n, w = Math.max(6 * sf, slot * 0.66);
    const x0 = x - span / 2;
    for (let i = 0; i < n; i++) {
      const col = mix(c1, c2, i / (n - 1));
      const bx = x0 + i * slot + (slot - w) / 2;
      c.fillStyle = rgba(WHITE, 0.07);
      pill(c, bx, y - maxH, w, maxH); c.fill();
      const h = Math.max(w, S.sm[i] * maxH);
      const g = c.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, rgba(mix(col, WHITE, 0.4), 0.9));
      g.addColorStop(1, rgba(col, 0.55));
      c.fillStyle = g;
      c.shadowColor = rgba(col, 0.55);
      c.shadowBlur = 12 * sf;
      pill(c, bx, y - h, w, h); c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = rgba(WHITE, 0.35);
      c.lineWidth = 1.2 * sf;
      pill(c, bx, y - maxH, w, maxH); c.stroke();
      c.strokeStyle = rgba(WHITE, 0.55);
      c.lineWidth = 2 * sf;
      c.beginPath(); c.moveTo(bx + w * 0.28, y - h + w * 0.5); c.lineTo(bx + w * 0.28, y - w * 0.5); c.stroke();
    }
  }
}
