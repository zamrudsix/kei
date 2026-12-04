import type { SpectrumConfig } from '../../lib/types/project';

/**
 * UniqueSpectrumRenderer — 24 spectrum styles with one rule: no two of them share a drawing idea.
 * Each is its own little scene (a jellyfish, a lava lamp, a cassette deck, a flag in the wind …)
 * and not a recoloured bar / ring / wave.
 *
 * Like the 3D / Genre renderers everything is driven by the SONG clock (`songTime`) and the analyzer
 * bins only — no Date.now / Math.random per frame — so the preview, a paused frame and the exported
 * video draw the same picture for the same moment of the song.
 *
 * Colours: the user's Color / Secondary Color lead every style; a few "physical" styles (Prism,
 * Aurora, Pixel Critters) add their own hues because that is what makes them recognisable.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type RGB = [number, number, number];

export const UNIQUE_SPECTRUM_STYLES = [
  'Aurora Curtain',
  'Sonic Jellyfish',
  'Firework Bloom',
  'Mountain Parallax',
  'Heartbeat Monitor',
  'Spiral Galaxy Arms',
  'Waterfall Curtain',
  'Pixel Critters',
  'Dandelion Drift',
  'Harp Strings',
  'Elastic Net',
  'Sonar Radar',
  'Planetary Orbits',
  'Liquid Ink Bloom',
  'Lava Lamp',
  'Cassette Deck',
  'Prism Dispersion',
  'Spectrum Tree',
  'Fiber Optic Fountain',
  'Bubble Choir',
  'Constellation Net',
  'Domino Wave',
  'Arc Reactor HUD',
  'Silk Flag',
] as const;

const STYLE_SET = new Set<string>(UNIQUE_SPECTRUM_STYLES);
export function isUniqueSpectrumStyle(style: string): boolean {
  return STYLE_SET.has(style);
}

const TAU = Math.PI * 2;
const N = 64;
const WHITE: RGB = [255, 255, 255];

/* ───────────────────────── helpers ───────────────────────── */

const colorCache = new Map<string, RGB>();
function hex(c: string | undefined, fallback: RGB): RGB {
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

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp01(a).toFixed(3)})`;
const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};
/** deterministic pseudo-random in [0,1) */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const fract = (v: number) => v - Math.floor(v);

function hsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Everything a style needs, computed once per frame. */
interface G {
  x: number;
  y: number;
  w: number;
  h: number;
  span: number;
  maxH: number;
  R: number;
  sf: number;
  kick: number;
  t: number;
  c1: RGB;
  c2: RGB;
  bins: Float32Array;
  bass: number;
  mid: number;
  treble: number;
  level: number;
}

/** Smoothed 0..1 value at position u∈[0,1] (linear interpolation between bins). */
function at(g: G, u: number): number {
  const f = clamp01(u) * (N - 1);
  const i = Math.floor(f);
  const j = Math.min(N - 1, i + 1);
  return g.bins[i] + (g.bins[j] - g.bins[i]) * (f - i);
}

/** Per-layer smoothing state (fast attack, soft release) so shapes do not jitter. */
class State {
  sm = new Float32Array(N);
  lastT = NaN;
  bass = 0;
  mid = 0;
  treble = 0;
  level = 0;
}

export class UniqueSpectrumRenderer {
  private states = new Map<string, State>();

  private analyse(st: State, freq: Uint8Array, t: number | undefined) {
    let dt = 1 / 60;
    if (t !== undefined) {
      if (Number.isFinite(st.lastT)) {
        const d = t - st.lastT;
        dt = d === 0 ? 0 : d > 0 && d < 0.25 ? Math.max(1 / 240, d) : d < 0 ? 1 / 60 : 0.25;
      }
      st.lastT = t;
    }
    const atk = 1 - Math.exp(-dt * 24);
    const rel = 1 - Math.exp(-dt * 8);
    const usable = Math.max(8, Math.floor(freq.length * 0.78));
    for (let i = 0; i < N; i++) {
      const a = Math.floor(Math.pow(i / N, 1.55) * usable);
      const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / N, 1.55) * usable));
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
      v = clamp01((v / 255) * (1 + (i / N) * 0.45));
      const cur = st.sm[i];
      st.sm[i] = cur + (v - cur) * (v > cur ? atk : rel);
    }
    const seg = (from: number, to: number) => {
      const a = Math.floor(from * N);
      const b = Math.max(a + 1, Math.floor(to * N));
      let s = 0;
      for (let i = a; i < b; i++) s += st.sm[i];
      return s / (b - a);
    };
    st.bass = seg(0, 0.14);
    st.mid = seg(0.14, 0.55);
    st.treble = seg(0.55, 1);
    st.level = (st.bass * 1.4 + st.mid + st.treble * 0.6) / 3;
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
    const key = config.id ?? 'default';
    let st = this.states.get(key);
    if (!st) {
      st = new State();
      this.states.set(key, st);
    }
    this.analyse(st, frequencies, songTime);

    const g: G = {
      x: posX,
      y: posY,
      w: width,
      h: height,
      span: width * 0.72 * (config.scale ?? 1),
      maxH: Math.max(20, (config.height || 200) * scale),
      R: Math.max(30 * scaleFactor, (config.radius || 150) * scale),
      sf: scaleFactor,
      kick: Math.max(0, beatFactor - 1),
      t: songTime ?? 0,
      c1: hex(config.color, [0, 245, 212]),
      c2: hex(config.secondaryColor, [247, 37, 133]),
      bins: st.sm,
      bass: st.bass,
      mid: st.mid,
      treble: st.treble,
      level: st.level,
    };

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    switch (style) {
      case 'Aurora Curtain': this.aurora(ctx, g); break;
      case 'Sonic Jellyfish': this.jellyfish(ctx, g); break;
      case 'Firework Bloom': this.firework(ctx, g); break;
      case 'Mountain Parallax': this.mountains(ctx, g); break;
      case 'Heartbeat Monitor': this.heartbeat(ctx, g); break;
      case 'Spiral Galaxy Arms': this.galaxy(ctx, g); break;
      case 'Waterfall Curtain': this.waterfall(ctx, g); break;
      case 'Pixel Critters': this.critters(ctx, g); break;
      case 'Dandelion Drift': this.dandelion(ctx, g); break;
      case 'Harp Strings': this.harp(ctx, g); break;
      case 'Elastic Net': this.elasticNet(ctx, g); break;
      case 'Sonar Radar': this.sonar(ctx, g); break;
      case 'Planetary Orbits': this.planets(ctx, g); break;
      case 'Liquid Ink Bloom': this.ink(ctx, g); break;
      case 'Lava Lamp': this.lava(ctx, g); break;
      case 'Cassette Deck': this.cassette(ctx, g); break;
      case 'Prism Dispersion': this.prism(ctx, g); break;
      case 'Spectrum Tree': this.tree(ctx, g); break;
      case 'Fiber Optic Fountain': this.fiber(ctx, g); break;
      case 'Bubble Choir': this.bubbles(ctx, g); break;
      case 'Constellation Net': this.constellation(ctx, g); break;
      case 'Domino Wave': this.dominoes(ctx, g); break;
      case 'Arc Reactor HUD': this.arcHud(ctx, g); break;
      case 'Silk Flag': this.flag(ctx, g); break;
    }
    ctx.restore();
  }

  /* ───────────────────────── 1. Aurora Curtain ─────────────────────────
   * Three translucent veils hang from a wavy top edge; the edge height is the spectrum and thin
   * "rays" fall from it like the folds of a northern-lights curtain. */
  private aurora(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const x0 = x - span / 2;
    const cols = 90;
    const floor = y + maxH * 0.55;
    ctx.globalCompositeOperation = 'lighter';
    const hues: RGB[] = [g.c1, mix(g.c1, g.c2, 0.5), g.c2];
    for (let L = 0; L < 3; L++) {
      const top: number[] = [];
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const v = at(g, u * 0.92);
        const sway = Math.sin(u * 8 + t * (0.7 + L * 0.25) + L * 2) * 0.1 + Math.sin(u * 19 - t * 1.3 + L) * 0.045;
        top.push(floor - maxH * (0.28 + v * 0.95 - L * 0.1 + sway));
      }
      const gr = ctx.createLinearGradient(0, floor - maxH * 1.3, 0, floor);
      gr.addColorStop(0, rgba(hues[L], 0));
      gr.addColorStop(0.35, rgba(hues[L], 0.34));
      gr.addColorStop(1, rgba(hues[L], 0.03));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(x0, floor);
      for (let i = 0; i <= cols; i++) ctx.lineTo(x0 + (i / cols) * span, top[i]);
      ctx.lineTo(x0 + span, floor);
      ctx.closePath();
      ctx.fill();
      // luminous top edge
      ctx.strokeStyle = rgba(mix(hues[L], WHITE, 0.35), 0.55);
      ctx.lineWidth = Math.max(1.2, 2 * sf);
      ctx.beginPath();
      for (let i = 0; i <= cols; i++) {
        const px = x0 + (i / cols) * span;
        if (i === 0) ctx.moveTo(px, top[i]);
        else ctx.lineTo(px, top[i]);
      }
      ctx.stroke();
    }
    // vertical folds
    for (let i = 0; i < cols; i += 2) {
      const u = i / cols;
      const v = at(g, u * 0.92);
      const px = x0 + u * span;
      const top = floor - maxH * (0.28 + v * 0.95);
      const len = (floor - top) * (0.45 + 0.4 * hash(i));
      const gr = ctx.createLinearGradient(0, top, 0, top + len);
      gr.addColorStop(0, rgba(mix(g.c1, g.c2, u), 0.5 * (0.3 + v)));
      gr.addColorStop(1, rgba(mix(g.c1, g.c2, u), 0));
      ctx.strokeStyle = gr;
      ctx.lineWidth = Math.max(1, (1.4 + hash(i + 7) * 2.2) * sf);
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + len);
      ctx.stroke();
    }
  }

  /* ───────────────────────── 2. Sonic Jellyfish ─────────────────────────
   * The bell breathes with the bass; every tentacle trails as far as its own frequency band. */
  private jellyfish(ctx: Ctx, g: G) {
    const { x, y, R, maxH, sf, t, kick } = g;
    const rw = R * (0.85 + g.bass * 0.3 + kick * 0.2);
    const rh = R * (0.62 + g.bass * 0.22 + kick * 0.15);
    const cy = y - maxH * 0.25 - Math.sin(t * 1.4) * 6 * sf;
    // tentacles first (behind the bell)
    ctx.globalCompositeOperation = 'lighter';
    const tent = 28;
    for (let i = 0; i < tent; i++) {
      const u = i / (tent - 1);
      const v = at(g, u < 0.5 ? u * 2 : 2 - u * 2);
      const sx = x + (u - 0.5) * rw * 1.7;
      const L = maxH * (0.4 + v * 1.05);
      const col = mix(g.c1, g.c2, u);
      ctx.strokeStyle = rgba(col, 0.25 + v * 0.5);
      ctx.lineWidth = Math.max(1, (1.2 + v * 2.6) * sf);
      ctx.beginPath();
      const segs = 14;
      for (let k = 0; k <= segs; k++) {
        const s = k / segs;
        const px = sx + Math.sin(s * 5.5 - t * 2.2 + i * 0.7) * (6 + 22 * s) * sf * (0.6 + v);
        const py = cy + rh * 0.85 + s * L;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // oral arms
    for (let k = 0; k < 4; k++) {
      const v = at(g, 0.1 + k * 0.08);
      ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.3), 0.35 + v * 0.35);
      ctx.lineWidth = Math.max(2, (4 + v * 4) * sf);
      ctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const p = s / 12;
        const px = x + (k - 1.5) * rw * 0.18 + Math.sin(p * 4 - t * 1.8 + k * 1.4) * 14 * sf * p;
        const py = cy + rh * 0.5 + p * maxH * (0.5 + v * 0.5);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // bell
    ctx.globalCompositeOperation = 'source-over';
    const gr = ctx.createRadialGradient(x, cy - rh * 0.3, rh * 0.1, x, cy, rw);
    gr.addColorStop(0, rgba(mix(g.c1, WHITE, 0.55), 0.85));
    gr.addColorStop(0.6, rgba(g.c1, 0.5));
    gr.addColorStop(1, rgba(g.c2, 0.28));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(x - rw, cy);
    ctx.bezierCurveTo(x - rw, cy - rh * 1.45, x + rw, cy - rh * 1.45, x + rw, cy);
    const lobes = 9;
    for (let i = lobes; i >= 0; i--) {
      const px = x - rw + (i / lobes) * rw * 2;
      const wob = Math.sin(t * 2.4 + i) * 3 * sf;
      ctx.quadraticCurveTo(px + (rw / lobes), cy + rh * 0.26 + wob, px, cy + wob * 0.4);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.6), 0.6);
    ctx.lineWidth = Math.max(1.5, 2.2 * sf);
    ctx.stroke();
    // bioluminescent spots
    for (let i = 0; i < 12; i++) {
      const a = Math.PI + (i / 11) * Math.PI;
      const rr = (0.55 + 0.3 * hash(i)) ;
      const v = at(g, i / 11);
      ctx.fillStyle = rgba(WHITE, 0.25 + v * 0.55);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * rw * rr, cy + Math.sin(a) * rh * rr * 1.1, (2 + v * 4) * sf, 0, TAU);
      ctx.fill();
    }
  }

  /* ───────────────────────── 3. Firework Bloom ─────────────────────────
   * Each band shoots a spark that arcs out and droops under gravity; fresh bursts keep blooming. */
  private firework(ctx: Ctx, g: G) {
    const { x, y, R, maxH, sf, t } = g;
    const n = 54;
    const reach = Math.max(R * 1.6, maxH * 1.3);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = at(g, u < 0.5 ? u * 2 : 2 - u * 2);
      const a = u * TAU - Math.PI / 2 + Math.sin(t * 0.2) * 0.2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const L = reach * (0.28 + v * 0.8);
      const col = mix(g.c1, g.c2, (Math.sin(u * TAU * 2) + 1) / 2);
      const head = 0.35 + ((t * 0.55 + hash(i) * 2) % 1) * 0.65; // spark travelling out
      const pts = 9;
      let lx = 0;
      let ly = 0;
      for (let k = 0; k <= pts; k++) {
        const s = (k / pts) * head;
        const px = x + dx * (R * 0.25 + s * L);
        const py = y + dy * (R * 0.25 + s * L) + s * s * L * 0.38;
        if (k > 0) {
          ctx.strokeStyle = rgba(col, (k / pts) * (0.25 + v * 0.7));
          ctx.lineWidth = Math.max(1, (1 + (k / pts) * 2.2) * sf);
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
        lx = px;
        ly = py;
      }
      ctx.fillStyle = rgba(mix(col, WHITE, 0.7), 0.5 + v * 0.5);
      ctx.beginPath();
      ctx.arc(lx, ly, (1.8 + v * 3.4) * sf, 0, TAU);
      ctx.fill();
      // trailing glitter
      for (let k = 0; k < 2; k++) {
        const s = Math.max(0, head - 0.12 * (k + 1) - hash(i * 3 + k) * 0.08);
        ctx.fillStyle = rgba(col, 0.35 * v);
        ctx.beginPath();
        ctx.arc(x + dx * (R * 0.25 + s * L) + (hash(i + k) - 0.5) * 8 * sf, y + dy * (R * 0.25 + s * L) + s * s * L * 0.38 + 6 * sf * k, 1.4 * sf, 0, TAU);
        ctx.fill();
      }
    }
    const core = R * (0.16 + g.bass * 0.2 + g.kick * 0.2);
    const gr = ctx.createRadialGradient(x, y, 0, x, y, core * 2.4);
    gr.addColorStop(0, rgba(WHITE, 0.9));
    gr.addColorStop(0.35, rgba(g.c1, 0.55));
    gr.addColorStop(1, rgba(g.c1, 0));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, core * 2.4, 0, TAU);
    ctx.fill();
  }

  /* ───────────────────────── 4. Mountain Parallax ─────────────────────────
   * Four ridgelines slide at different speeds; the nearer the ridge, the more the music shapes it. */
  private mountains(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const x0 = x - span / 2;
    const base = y + maxH * 0.55;
    // sun / moon
    const sx = x + span * 0.22;
    const sy = base - maxH * (0.95 + g.bass * 0.12);
    const sr = maxH * (0.2 + g.bass * 0.06 + g.kick * 0.05);
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.6);
    sg.addColorStop(0, rgba(mix(g.c2, WHITE, 0.5), 0.95));
    sg.addColorStop(0.3, rgba(g.c2, 0.6));
    sg.addColorStop(1, rgba(g.c2, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.6, 0, TAU);
    ctx.fill();
    const layers = 4;
    const dark: RGB = [8, 10, 24];
    for (let L = 0; L < layers; L++) {
      const depth = L / (layers - 1); // 0 far .. 1 near
      const col = mix(mix(g.c1, g.c2, 0.5 - depth * 0.4), dark, 0.78 - depth * 0.55);
      const speed = 0.04 + depth * 0.28;
      const amp = maxH * (0.22 + depth * 0.2);
      const react = 0.15 + depth * 0.85;
      const steps = 120;
      ctx.beginPath();
      ctx.moveTo(x0, base + maxH * 0.1);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const s = u * (3.1 + L * 1.2) + t * speed + L * 9.3;
        const ridge = Math.sin(s * 2.1) * 0.5 + Math.sin(s * 4.7 + 1.3) * 0.28 + Math.sin(s * 9.4 + 2.1) * 0.12;
        const v = at(g, u);
        const py = base - maxH * 0.12 - L * maxH * 0.1 - amp * (0.45 + ridge * 0.5) * (1 + v * react * 0.9) + (1 - depth) * 0;
        ctx.lineTo(x0 + u * span, py);
      }
      ctx.lineTo(x0 + span, base + maxH * 0.1);
      ctx.closePath();
      const gr = ctx.createLinearGradient(0, base - maxH * 1.1, 0, base + maxH * 0.1);
      gr.addColorStop(0, rgba(mix(col, g.c2, 0.25 * (1 - depth)), 0.97));
      gr.addColorStop(1, rgba(dark, 0.98));
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.strokeStyle = rgba(mix(col, WHITE, 0.4), 0.28 + depth * 0.2);
      ctx.lineWidth = Math.max(1, 1.5 * sf);
      ctx.stroke();
    }
  }

  /* ───────────────────────── 5. Heartbeat Monitor ─────────────────────────
   * A hospital-monitor trace: a P-QRS-T complex repeats along the line and its spike height is the bass. */
  private heartbeat(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const x0 = x - span / 2;
    // faint monitor grid
    ctx.strokeStyle = rgba(g.c1, 0.07);
    ctx.lineWidth = 1;
    const gs = 28 * sf;
    ctx.beginPath();
    for (let gx = 0; gx <= span; gx += gs) {
      ctx.moveTo(x0 + gx, y - maxH * 0.75);
      ctx.lineTo(x0 + gx, y + maxH * 0.75);
    }
    for (let gy = -maxH * 0.75; gy <= maxH * 0.75; gy += gs) {
      ctx.moveTo(x0, y + gy);
      ctx.lineTo(x0 + span, y + gy);
    }
    ctx.stroke();
    const complex = (p: number) => {
      // p ∈ [0,1): one heartbeat
      const bump = (c: number, w: number, a: number) => a * Math.exp(-Math.pow((p - c) / w, 2));
      return bump(0.14, 0.035, 0.16) + bump(0.3, 0.012, -0.22) + bump(0.34, 0.014, 1) + bump(0.385, 0.014, -0.4) + bump(0.62, 0.05, 0.28);
    };
    const beats = 3.2;
    const scroll = t * 0.55;
    const pts = 260;
    const head = fract(t * 0.38); // beam head position 0..1 — everything behind it fades
    const spike = maxH * (0.35 + g.bass * 0.85 + g.kick * 0.3);
    const ys: number[] = [];
    for (let i = 0; i <= pts; i++) {
      const u = i / pts;
      const p = fract(u * beats - scroll);
      const ripple = (at(g, u) - 0.25) * maxH * 0.09 * Math.sin(u * 60 + t * 9);
      ys.push(y - complex(p) * spike + ripple);
    }
    ctx.shadowColor = rgba(g.c1, 1);
    ctx.shadowBlur = 10 * sf;
    const chunk = 6;
    for (let i = 0; i < pts; i += chunk) {
      const u = i / pts;
      const behind = fract(head - u); // 0 = at the head, →1 = just ahead
      const a = behind > 0.82 ? 0.05 : 1 - behind * 1.1;
      ctx.strokeStyle = rgba(mix(g.c1, WHITE, clamp01(1 - behind * 4) * 0.7), clamp01(a));
      ctx.lineWidth = Math.max(1.5, 2.6 * sf);
      ctx.beginPath();
      ctx.moveTo(x0 + u * span, ys[i]);
      for (let k = 1; k <= chunk && i + k <= pts; k++) ctx.lineTo(x0 + ((i + k) / pts) * span, ys[i + k]);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    const hi = Math.min(pts, Math.floor(head * pts));
    ctx.fillStyle = rgba(WHITE, 0.95);
    ctx.shadowColor = rgba(g.c2, 1);
    ctx.shadowBlur = 16 * sf;
    ctx.beginPath();
    ctx.arc(x0 + head * span, ys[hi], (3.5 + g.bass * 3) * sf, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  /* ───────────────────────── 6. Spiral Galaxy Arms ─────────────────────────
   * Stars along three logarithmic arms; each star's size is the band at its distance from the core. */
  private galaxy(ctx: Ctx, g: G) {
    const { x, y, R, sf, t } = g;
    const arms = 3;
    const per = 46;
    const tilt = 0.58;
    const rot = t * 0.28;
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(x, y, 0, x, y, R * 1.6);
    halo.addColorStop(0, rgba(g.c2, 0.28 + g.bass * 0.25));
    halo.addColorStop(0.5, rgba(g.c1, 0.1));
    halo.addColorStop(1, rgba(g.c1, 0));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, tilt);
    ctx.translate(-x, -y);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, R * 1.6, 0, TAU);
    ctx.fill();
    for (let a = 0; a < arms; a++) {
      for (let j = 0; j < per; j++) {
        const s = j / (per - 1);
        const r = R * (0.1 + 1.15 * Math.pow(s, 0.9));
        const ang = (a / arms) * TAU + s * 4.4 + rot * (1.25 - s * 0.6);
        const v = at(g, s);
        const col = mix(g.c2, g.c1, s);
        for (let k = 0; k < 3; k++) {
          const jr = (hash(a * 100 + j * 3 + k) - 0.5) * R * 0.2 * (0.3 + s);
          const ja = (hash(a * 77 + j * 5 + k) - 0.5) * 0.35;
          const px = x + Math.cos(ang + ja) * (r + jr);
          const py = y + Math.sin(ang + ja) * (r + jr);
          const size = (k === 0 ? 1.6 + v * 7 : 0.7 + v * 2.2) * sf;
          ctx.fillStyle = rgba(mix(col, WHITE, k === 0 ? 0.35 : 0.1), (k === 0 ? 0.75 : 0.4) * (0.35 + v));
          ctx.beginPath();
          ctx.arc(px, py, size, 0, TAU);
          ctx.fill();
        }
      }
    }
    // bright core
    const core = R * (0.14 + g.bass * 0.18 + g.kick * 0.12);
    const cg = ctx.createRadialGradient(x, y, 0, x, y, core * 2.2);
    cg.addColorStop(0, rgba(WHITE, 0.95));
    cg.addColorStop(0.4, rgba(g.c1, 0.6));
    cg.addColorStop(1, rgba(g.c1, 0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, core * 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ───────────────────────── 7. Waterfall Curtain ─────────────────────────
   * A row of falls drops from a rocky ledge into a pool; the band decides how thick each stream runs. */
  private waterfall(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const n = 46;
    const x0 = x - span / 2;
    const w = span / n;
    const ledge = y - maxH * 0.55;
    const pool = y + maxH * 0.55;
    const fall = pool - ledge;
    // rock ledge
    ctx.fillStyle = rgba(mix(g.c1, [10, 14, 24], 0.82), 0.97);
    ctx.fillRect(x0 - 10 * sf, ledge - 14 * sf, span + 20 * sf, 14 * sf);
    ctx.fillStyle = rgba(mix(g.c1, WHITE, 0.3), 0.35);
    ctx.fillRect(x0 - 10 * sf, ledge - 14 * sf, span + 20 * sf, 2 * sf);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const v = at(g, u * 0.95);
      const sw = w * (0.2 + v * 0.85);
      const px = x0 + u * span + w / 2;
      const gr = ctx.createLinearGradient(0, ledge, 0, pool);
      const col = mix(g.c1, g.c2, u);
      gr.addColorStop(0, rgba(mix(col, WHITE, 0.55), 0.8));
      gr.addColorStop(0.7, rgba(col, 0.38 + v * 0.3));
      gr.addColorStop(1, rgba(col, 0.1));
      ctx.fillStyle = gr;
      ctx.fillRect(px - sw / 2, ledge, sw, fall);
      // falling drops
      ctx.fillStyle = rgba(WHITE, 0.55 + v * 0.35);
      for (let k = 0; k < 3; k++) {
        const p = fract(t * (0.5 + v * 0.7) + hash(i * 5 + k) + k / 3);
        ctx.beginPath();
        ctx.ellipse(px + (hash(i + k) - 0.5) * sw, ledge + p * fall, 1.3 * sf, (3 + v * 5) * sf, 0, 0, TAU);
        ctx.fill();
      }
      // splash
      for (let k = 0; k < 4; k++) {
        const p = fract(t * 1.3 + hash(i * 9 + k));
        const dir = k % 2 ? 1 : -1;
        const sh = (6 + v * 26) * sf * Math.sin(p * Math.PI);
        ctx.fillStyle = rgba(mix(col, WHITE, 0.6), (1 - p) * 0.7 * v);
        ctx.beginPath();
        ctx.arc(px + dir * p * 18 * sf * (0.5 + k * 0.3), pool - sh, 1.6 * sf, 0, TAU);
        ctx.fill();
      }
    }
    // mist + pool
    const mist = ctx.createLinearGradient(0, pool - maxH * 0.18, 0, pool + maxH * 0.12);
    mist.addColorStop(0, rgba(g.c1, 0));
    mist.addColorStop(0.5, rgba(mix(g.c1, WHITE, 0.6), 0.2 + g.bass * 0.25));
    mist.addColorStop(1, rgba(g.c1, 0.05));
    ctx.fillStyle = mist;
    ctx.fillRect(x0 - 10 * sf, pool - maxH * 0.18, span + 20 * sf, maxH * 0.3);
    ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.4), 0.4);
    ctx.lineWidth = Math.max(1, 1.5 * sf);
    for (let r = 0; r < 3; r++) {
      const p = fract(t * 0.5 + r / 3);
      ctx.globalAlpha *= 1;
      ctx.beginPath();
      ctx.ellipse(x, pool + maxH * 0.05, span * 0.5 * (0.3 + p * 0.7), maxH * 0.05 * (0.4 + p), 0, 0, TAU);
      ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.5), (1 - p) * 0.35);
      ctx.stroke();
    }
  }

  /* ───────────────────────── 8. Pixel Critters ─────────────────────────
   * A troupe of procedurally-drawn 8-bit creatures (random symmetric sprites, not any known game);
   * each hops by its own band and flashes when the band is hot. */
  private critters(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const n = 9;
    const cell = Math.max(3, Math.min(span / n / 8.5, maxH / 6)) ;
    const x0 = x - span / 2;
    const rowsN = 2;
    for (let r = 0; r < rowsN; r++) {
      for (let i = 0; i < n; i++) {
        const idx = r * n + i;
        const u = (i + 0.5) / n;
        const v = at(g, ((u + r * 0.5) % 1) * 0.92);
        // symmetric 5x6 sprite: 3 mirrored columns × 6 rows from a hash
        const bits: number[] = [];
        for (let k = 0; k < 18; k++) bits.push(hash(idx * 31 + k + 3) > 0.46 ? 1 : 0);
        bits[7] = 1; // always a body column
        bits[10] = 1;
        const hue = (idx * 47 + t * 12) % 360;
        const base = hsl(hue, 0.85, 0.58);
        const col = mix(mix(base, g.c1, 0.35), g.c2, r * 0.35);
        const cx = x0 + u * span;
        const baseY = y + (r - 0.5) * maxH * 0.62 + maxH * 0.25;
        const hop = Math.abs(Math.sin(t * (2.2 + hash(idx) * 1.5) + idx)) * v * maxH * 0.22;
        const squash = 1 + v * 0.25;
        const wob = Math.sin(t * 5 + idx) * v * cell * 0.35;
        ctx.shadowColor = rgba(col, 0.9);
        ctx.shadowBlur = (4 + v * 12) * sf;
        for (let row = 0; row < 6; row++) {
          for (let c = 0; c < 3; c++) {
            if (!bits[row * 3 + c]) continue;
            for (const side of c === 2 ? [0] : [-1, 1]) {
              const px = cx + (c === 2 ? 0 : side * (2 - c) * cell + (side < 0 ? -cell * 0 : 0)) - cell / 2 + wob;
              const py = baseY - hop - (6 - row) * cell * squash;
              ctx.fillStyle = rgba(mix(col, WHITE, v * 0.55), 0.55 + v * 0.45);
              ctx.fillRect(px, py, cell - 1, cell * squash - 1);
            }
          }
        }
        ctx.shadowBlur = 0;
        // eyes
        ctx.fillStyle = rgba([10, 10, 20], 0.95);
        ctx.fillRect(cx - cell * 1.1 + wob, baseY - hop - 5 * cell * squash, cell * 0.7, cell * 0.7);
        ctx.fillRect(cx + cell * 0.4 + wob, baseY - hop - 5 * cell * squash, cell * 0.7, cell * 0.7);
        // ground shadow
        ctx.fillStyle = rgba([0, 0, 0], 0.3);
        ctx.beginPath();
        ctx.ellipse(cx, baseY + 3 * sf, cell * 2.1 * (1 - hop / (maxH * 0.5)), cell * 0.4, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  /* ───────────────────────── 9. Dandelion Drift ─────────────────────────
   * A seed-head whose filaments are the spectrum; loose seeds float away on the wind. */
  private dandelion(ctx: Ctx, g: G) {
    const { x, y, R, maxH, sf, t } = g;
    const hx = x;
    const hy = y - maxH * 0.1;
    // stem
    ctx.strokeStyle = rgba(mix(g.c1, [40, 120, 70], 0.6), 0.8);
    ctx.lineWidth = Math.max(2, 4 * sf);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(hx - R * 0.25, hy + maxH * 0.5, hx + R * 0.05 + Math.sin(t * 0.8) * 6 * sf, y + maxH * 0.85);
    ctx.stroke();
    const n = 58;
    const core = R * 0.1;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = at(g, u < 0.5 ? u * 2 : 2 - u * 2);
      const a = u * TAU + Math.sin(t * 0.5) * 0.05;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const L = R * (0.38 + v * 0.8);
      const col = mix(g.c1, WHITE, 0.25 + v * 0.4);
      ctx.strokeStyle = rgba(col, 0.3 + v * 0.45);
      ctx.lineWidth = Math.max(1, 1.3 * sf);
      ctx.beginPath();
      ctx.moveTo(hx + dx * core, hy + dy * core);
      ctx.lineTo(hx + dx * (core + L), hy + dy * (core + L));
      ctx.stroke();
      const tx = hx + dx * (core + L);
      const ty = hy + dy * (core + L);
      // fluffy bristles
      ctx.strokeStyle = rgba(col, 0.25 + v * 0.4);
      ctx.beginPath();
      for (let b = 0; b < 5; b++) {
        const ba = a + (b - 2) * 0.32;
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + Math.cos(ba) * (6 + v * 9) * sf, ty + Math.sin(ba) * (6 + v * 9) * sf);
      }
      ctx.stroke();
      ctx.fillStyle = rgba(WHITE, 0.4 + v * 0.5);
      ctx.beginPath();
      ctx.arc(tx, ty, (1.5 + v * 2.5) * sf, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = rgba(g.c2, 0.85);
    ctx.beginPath();
    ctx.arc(hx, hy, core * (1 + g.bass * 0.5), 0, TAU);
    ctx.fill();
    // detached seeds
    for (let m = 0; m < 16; m++) {
      const s = fract(t * (0.07 + hash(m) * 0.06) + hash(m + 40));
      const a = hash(m + 7) * TAU;
      const dist = R * (0.9 + s * 2.6);
      const px = hx + Math.cos(a) * dist * 0.55 + s * R * 1.8;
      const py = hy + Math.sin(a) * dist * 0.4 - s * R * 0.7 + Math.sin(s * 14 + m) * 8 * sf;
      const al = Math.sin(s * Math.PI) * (0.4 + g.treble);
      ctx.strokeStyle = rgba(WHITE, al * 0.7);
      ctx.lineWidth = Math.max(1, 1.1 * sf);
      ctx.beginPath();
      for (let b = 0; b < 5; b++) {
        const ba = -Math.PI / 2 + (b - 2) * 0.4 + Math.sin(t + m) * 0.2;
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(ba) * 10 * sf, py + Math.sin(ba) * 10 * sf);
      }
      ctx.stroke();
      ctx.fillStyle = rgba(g.c2, al);
      ctx.beginPath();
      ctx.arc(px, py + 1 * sf, 1.8 * sf, 0, TAU);
      ctx.fill();
    }
  }

  /* ───────────────────────── 10. Harp Strings ─────────────────────────
   * Nine plucked strings; each rings at its own band's strength, with motion-blur ghosts. */
  private harp(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const strings = 9;
    const x0 = x - span / 2;
    const top = y - maxH * 0.62;
    const gap = (maxH * 1.24) / (strings - 1);
    // frame
    ctx.strokeStyle = rgba(mix(g.c1, [90, 60, 30], 0.7), 0.85);
    ctx.lineWidth = Math.max(3, 7 * sf);
    ctx.beginPath();
    ctx.moveTo(x0 - 6 * sf, top - gap * 0.5);
    ctx.lineTo(x0 - 6 * sf, top + gap * (strings - 0.5));
    ctx.moveTo(x0 + span + 6 * sf, top - gap * 0.5);
    ctx.lineTo(x0 + span + 6 * sf, top + gap * (strings - 0.5));
    ctx.stroke();
    for (let k = 0; k < strings; k++) {
      const u = k / (strings - 1);
      const v = at(g, u * 0.9);
      const yk = top + k * gap;
      const col = mix(g.c1, g.c2, u);
      const A = gap * (0.18 + v * 1.15);
      const w1 = 7 + k * 2.1;
      for (let gh = 3; gh >= 0; gh--) {
        const tt = t - gh * 0.014;
        ctx.strokeStyle = rgba(mix(col, WHITE, gh === 0 ? 0.35 : 0), gh === 0 ? 0.95 : 0.2 - gh * 0.04);
        ctx.lineWidth = Math.max(1, (gh === 0 ? 2.6 - u * 1.2 : 3 - u) * sf);
        if (gh === 0) {
          ctx.shadowColor = rgba(col, 1);
          ctx.shadowBlur = (3 + v * 12) * sf;
        }
        ctx.beginPath();
        const segs = 48;
        for (let s = 0; s <= segs; s++) {
          const p = s / segs;
          const env = Math.sin(Math.PI * p);
          const h2 = Math.sin(2 * Math.PI * p) * 0.35 * at(g, Math.min(1, u * 0.9 + 0.08));
          const off = A * (env * Math.sin(tt * w1) + h2 * Math.sin(tt * w1 * 2.01 + k));
          const px = x0 + p * span;
          if (s === 0) ctx.moveTo(px, yk + off);
          else ctx.lineTo(px, yk + off);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      ctx.fillStyle = rgba(mix(col, WHITE, 0.5), 0.9);
      ctx.beginPath();
      ctx.arc(x0 - 6 * sf, yk, 3.2 * sf, 0, TAU);
      ctx.arc(x0 + span + 6 * sf, yk, 3.2 * sf, 0, TAU);
      ctx.fill();
    }
  }

  /* ───────────────────────── 11. Elastic Net ─────────────────────────
   * A rubber mesh seen from the front: columns are pushed by their band and a ripple rolls out of the centre. */
  private elasticNet(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const cols = 30;
    const rows = 11;
    const x0 = x - span / 2;
    const hh = maxH * 1.3;
    const y0 = y - hh / 2;
    const px: number[] = new Array((cols + 1) * (rows + 1));
    const py: number[] = new Array((cols + 1) * (rows + 1));
    const hot: number[] = new Array((cols + 1) * (rows + 1));
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const vv = r / rows;
        const v = at(g, u * 0.95);
        const dx = (u - 0.5) * span;
        const dy = (vv - 0.5) * hh;
        const dist = Math.hypot(dx, dy);
        const ripple = Math.sin(dist / (60 * sf) - t * 3.4) * Math.exp(-dist / (span * 0.6)) * (0.3 + g.bass * 1.6) * 16 * sf;
        const push = (vv - 0.5) * 2 * v * maxH * 0.38; // columns bulge outward vertically
        const i = r * (cols + 1) + c;
        px[i] = x0 + u * span + ripple * 0.4;
        py[i] = y0 + vv * hh + push + ripple;
        hot[i] = clamp01(Math.abs(push) / (maxH * 0.3) + Math.abs(ripple) / (14 * sf));
      }
    }
    ctx.lineWidth = Math.max(1, 1.5 * sf);
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * (cols + 1) + c;
        ctx.strokeStyle = rgba(mix(g.c1, g.c2, (hot[i] + hot[i + 1]) / 2), 0.35 + hot[i] * 0.55);
        ctx.beginPath();
        ctx.moveTo(px[i], py[i]);
        ctx.lineTo(px[i + 1], py[i + 1]);
        ctx.stroke();
      }
    }
    for (let c = 0; c <= cols; c++) {
      for (let r = 0; r < rows; r++) {
        const i = r * (cols + 1) + c;
        const j = i + cols + 1;
        ctx.strokeStyle = rgba(mix(g.c1, g.c2, (hot[i] + hot[j]) / 2), 0.3 + hot[i] * 0.5);
        ctx.beginPath();
        ctx.moveTo(px[i], py[i]);
        ctx.lineTo(px[j], py[j]);
        ctx.stroke();
      }
    }
    for (let i = 0; i < px.length; i++) {
      if (hot[i] < 0.35) continue;
      ctx.fillStyle = rgba(mix(g.c2, WHITE, hot[i] * 0.6), hot[i]);
      ctx.beginPath();
      ctx.arc(px[i], py[i], (1.5 + hot[i] * 3) * sf, 0, TAU);
      ctx.fill();
    }
  }

  /* ───────────────────────── 12. Sonar Radar ─────────────────────────
   * A sweep passes over blips scattered on the scope; a blip glows when its band is loud as the beam crosses it. */
  private sonar(ctx: Ctx, g: G) {
    const { x, y, R, sf, t } = g;
    const rr = R * 1.25;
    ctx.strokeStyle = rgba(g.c1, 0.28);
    ctx.lineWidth = Math.max(1, 1.5 * sf);
    for (let k = 1; k <= 4; k++) {
      ctx.beginPath();
      ctx.arc(x, y, (rr * k) / 4, 0, TAU);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - rr, y);
    ctx.lineTo(x + rr, y);
    ctx.moveTo(x, y - rr);
    ctx.lineTo(x, y + rr);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, 1 * sf);
    for (let d = 0; d < 360; d += 10) {
      const a = (d * Math.PI) / 180;
      const l = d % 30 === 0 ? 10 : 5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      ctx.lineTo(x + Math.cos(a) * (rr + l * sf), y + Math.sin(a) * (rr + l * sf));
      ctx.stroke();
    }
    const theta = t * 1.5;
    ctx.globalCompositeOperation = 'lighter';
    // sweep wedge
    const slices = 28;
    for (let s = 0; s < slices; s++) {
      const a1 = theta - (s / slices) * 1.3;
      const a0 = theta - ((s + 1) / slices) * 1.3;
      ctx.fillStyle = rgba(g.c1, 0.3 * Math.pow(1 - s / slices, 2));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, rr, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.5), 0.95);
    ctx.lineWidth = Math.max(1.5, 2.2 * sf);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(theta) * rr, y + Math.sin(theta) * rr);
    ctx.stroke();
    // blips
    const blips = 44;
    for (let i = 0; i < blips; i++) {
      const a = hash(i) * TAU;
      const r = rr * (0.12 + 0.85 * Math.sqrt(hash(i + 99)));
      const v = at(g, hash(i + 5));
      const since = fract((theta - a) / TAU); // 0 just swept → 1 about to be swept
      const glow = Math.pow(1 - since, 2.2) * (0.25 + v * 0.95);
      if (glow < 0.02) continue;
      const col = mix(g.c1, g.c2, hash(i + 3));
      ctx.fillStyle = rgba(mix(col, WHITE, 0.5), clamp01(glow));
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, (2 + v * 5) * sf, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(col, clamp01(glow * 0.6));
      ctx.lineWidth = Math.max(1, 1.2 * sf);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, (5 + v * 9 + (1 - since) * 6) * sf, 0, TAU);
      ctx.stroke();
    }
    // bass ping
    const p = fract(t * 0.8);
    ctx.strokeStyle = rgba(g.c2, (1 - p) * (0.2 + g.bass * 0.6));
    ctx.lineWidth = Math.max(1.5, 3 * sf);
    ctx.beginPath();
    ctx.arc(x, y, rr * p, 0, TAU);
    ctx.stroke();
  }

  /* ───────────────────────── 13. Planetary Orbits ─────────────────────────
   * A tiny solar system: six planets on tilted orbits, each planet's size is one band; a few have moons or rings. */
  private planets(ctx: Ctx, g: G) {
    const { x, y, R, sf, t } = g;
    const n = 6;
    const tilt = 0.5;
    // sun
    const sr = R * (0.17 + g.bass * 0.1 + g.kick * 0.08);
    ctx.globalCompositeOperation = 'lighter';
    const sg = ctx.createRadialGradient(x, y, 0, x, y, sr * 2.8);
    sg.addColorStop(0, rgba(WHITE, 0.95));
    sg.addColorStop(0.25, rgba(mix(g.c2, WHITE, 0.4), 0.8));
    sg.addColorStop(0.6, rgba(g.c2, 0.25));
    sg.addColorStop(1, rgba(g.c2, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(x, y, sr * 2.8, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    const draws: Array<() => void> = [];
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1);
      const v = at(g, 0.04 + u * 0.8);
      const orb = R * (0.38 + k * 0.17);
      ctx.strokeStyle = rgba(mix(g.c1, g.c2, u), 0.12 + v * 0.3);
      ctx.lineWidth = Math.max(1, 1.2 * sf);
      ctx.beginPath();
      ctx.ellipse(x, y, orb, orb * tilt, 0, 0, TAU);
      ctx.stroke();
      const ang = t * (0.9 / (0.6 + k * 0.55)) + k * 1.9;
      const px = x + Math.cos(ang) * orb;
      const py = y + Math.sin(ang) * orb * tilt;
      const pr = (4 + v * 15 + (k === 3 ? 4 : 0)) * sf;
      const col = mix(g.c1, g.c2, u);
      const front = Math.sin(ang) > 0;
      const draw = () => {
        if (k === 3) {
          ctx.strokeStyle = rgba(mix(col, WHITE, 0.4), 0.7);
          ctx.lineWidth = Math.max(1.5, 2.5 * sf);
          ctx.beginPath();
          ctx.ellipse(px, py, pr * 2.1, pr * 0.65, -0.35, Math.PI, TAU);
          ctx.stroke();
        }
        const pg = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.35, pr * 0.1, px, py, pr);
        pg.addColorStop(0, rgba(mix(col, WHITE, 0.55), 1));
        pg.addColorStop(1, rgba(mix(col, [5, 5, 20], 0.55), 1));
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, TAU);
        ctx.fill();
        if (k === 3) {
          ctx.strokeStyle = rgba(mix(col, WHITE, 0.4), 0.8);
          ctx.beginPath();
          ctx.ellipse(px, py, pr * 2.1, pr * 0.65, -0.35, 0, Math.PI);
          ctx.stroke();
        }
        if (k % 2 === 1) {
          const ma = t * 2.4 + k;
          ctx.fillStyle = rgba(WHITE, 0.85);
          ctx.beginPath();
          ctx.arc(px + Math.cos(ma) * pr * 2, py + Math.sin(ma) * pr * 1.1, Math.max(1.5, pr * 0.22), 0, TAU);
          ctx.fill();
        }
      };
      if (front) draws.push(draw);
      else draw();
    }
    for (const d of draws) d();
  }

  /* ───────────────────────── 14. Liquid Ink Bloom ─────────────────────────
   * Ink drops spreading in water: soft cells orbit the centre, each swelling with its band. */
  private ink(ctx: Ctx, g: G) {
    const { x, y, R, t } = g;
    const n = 26;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = at(g, u < 0.5 ? u * 2 : 2 - u * 2);
      const dir = i % 2 ? 1 : -1;
      const ang = u * TAU + t * 0.18 * dir + Math.sin(t * 0.4 + i) * 0.15;
      const dist = R * (0.12 + 0.78 * v + 0.12 * Math.sin(t * 0.9 + i * 1.7));
      const r = R * (0.1 + v * 0.34);
      const px = x + Math.cos(ang) * dist;
      const py = y + Math.sin(ang) * dist;
      const col = mix(g.c1, g.c2, (Math.sin(u * TAU * 1.5 + t * 0.3) + 1) / 2);
      const gr = ctx.createRadialGradient(px, py, 0, px, py, r);
      gr.addColorStop(0, rgba(col, 0.5 + v * 0.3));
      gr.addColorStop(0.55, rgba(col, 0.2));
      gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fill();
    }
    const core = R * (0.28 + g.bass * 0.3 + g.kick * 0.2);
    const cg = ctx.createRadialGradient(x, y, 0, x, y, core);
    cg.addColorStop(0, rgba(mix(g.c2, WHITE, 0.5), 0.85));
    cg.addColorStop(0.5, rgba(g.c2, 0.4));
    cg.addColorStop(1, rgba(g.c2, 0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, core, 0, TAU);
    ctx.fill();
    // thin droplets thrown out by treble
    for (let k = 0; k < 18; k++) {
      const s = fract(t * 0.3 + hash(k));
      const a = hash(k + 20) * TAU;
      const d = R * (0.5 + s * 1.0);
      ctx.fillStyle = rgba(mix(g.c1, WHITE, 0.4), (1 - s) * (0.15 + g.treble) * 0.8);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 2.2 * g.sf * (1 - s * 0.6), 0, TAU);
      ctx.fill();
    }
  }

  /* ───────────────────────── 15. Lava Lamp ─────────────────────────
   * A glass capsule with wax blobs; blob size = band, blobs drift up and down on slow cycles. */
  private lava(ctx: Ctx, g: G) {
    const { x, y, R, maxH, sf, t } = g;
    const cw = Math.max(R * 0.95, maxH * 0.5);
    const ch = maxH * 1.55;
    const top = y - ch / 2;
    const rad = cw / 2;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(x - rad * 0.8, top + rad * 0.5);
      ctx.quadraticCurveTo(x - rad * 0.8, top, x, top);
      ctx.quadraticCurveTo(x + rad * 0.8, top, x + rad * 0.8, top + rad * 0.5);
      ctx.lineTo(x + rad, top + ch - rad * 0.6);
      ctx.quadraticCurveTo(x + rad, top + ch, x + rad * 0.7, top + ch);
      ctx.lineTo(x - rad * 0.7, top + ch);
      ctx.quadraticCurveTo(x - rad, top + ch, x - rad, top + ch - rad * 0.6);
      ctx.closePath();
    };
    // glass backdrop
    path();
    const bg = ctx.createLinearGradient(0, top, 0, top + ch);
    bg.addColorStop(0, rgba(mix(g.c1, [5, 5, 15], 0.8), 0.9));
    bg.addColorStop(1, rgba(mix(g.c2, [5, 5, 15], 0.7), 0.9));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.save();
    path();
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const blobs = 8;
    for (let i = 0; i < blobs; i++) {
      const v = at(g, (i + 0.5) / blobs);
      const bx = x + Math.sin(t * (0.28 + hash(i) * 0.25) + i * 2.1) * rad * 0.45;
      const by = y + Math.sin(t * (0.2 + hash(i + 9) * 0.22) + i * 1.3) * ch * 0.36;
      const br = rad * (0.34 + v * 0.55) * (0.8 + 0.2 * Math.sin(t + i));
      const col = mix(g.c1, g.c2, i / (blobs - 1));
      const gr = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
      gr.addColorStop(0, rgba(mix(col, WHITE, 0.4), 0.95));
      gr.addColorStop(0.6, rgba(col, 0.7));
      gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fill();
    }
    // warm pool at the bottom
    const pg = ctx.createLinearGradient(0, top + ch * 0.75, 0, top + ch);
    pg.addColorStop(0, rgba(g.c2, 0));
    pg.addColorStop(1, rgba(g.c2, 0.45 + g.bass * 0.4));
    ctx.fillStyle = pg;
    ctx.fillRect(x - rad, top + ch * 0.75, rad * 2, ch * 0.25);
    ctx.restore();
    // glass highlights + frame
    path();
    ctx.strokeStyle = rgba(WHITE, 0.45);
    ctx.lineWidth = Math.max(2, 3 * sf);
    ctx.stroke();
    ctx.strokeStyle = rgba(WHITE, 0.22);
    ctx.lineWidth = Math.max(2, 5 * sf);
    ctx.beginPath();
    ctx.moveTo(x - rad * 0.62, top + rad * 0.9);
    ctx.lineTo(x - rad * 0.74, top + ch * 0.78);
    ctx.stroke();
    // metal cap and base
    ctx.fillStyle = rgba(mix(g.c1, [30, 30, 40], 0.8), 0.98);
    ctx.fillRect(x - rad * 0.55, top - 12 * sf, rad * 1.1, 12 * sf);
    ctx.fillRect(x - rad * 0.9, top + ch, rad * 1.8, 18 * sf);
    ctx.fillStyle = rgba(WHITE, 0.2);
    ctx.fillRect(x - rad * 0.9, top + ch, rad * 1.8, 2 * sf);
  }

  /* ───────────────────────── 16. Cassette Deck ─────────────────────────
   * Two reels turn, tape unwinds from one to the other and the tape run between them is the spectrum. */
  private cassette(ctx: Ctx, g: G) {
    const { x, y, span, R, maxH, sf, t } = g;
    const bw = Math.min(span * 0.9, R * 4.4);
    const bh = bw * 0.62;
    const bx = x - bw / 2;
    const by = y - bh / 2;
    ctx.fillStyle = rgba(mix(g.c1, [14, 14, 22], 0.85), 0.95);
    this.rrect(ctx, bx, by, bw, bh, 14 * sf);
    ctx.fill();
    ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.35), 0.6);
    ctx.lineWidth = Math.max(1.5, 2.5 * sf);
    ctx.stroke();
    // label
    ctx.fillStyle = rgba(mix(g.c2, WHITE, 0.82), 0.92);
    this.rrect(ctx, bx + bw * 0.07, by + bh * 0.07, bw * 0.86, bh * 0.3, 6 * sf);
    ctx.fill();
    ctx.fillStyle = rgba(g.c2, 0.85);
    ctx.fillRect(bx + bw * 0.07, by + bh * 0.07, bw * 0.86, bh * 0.07);
    ctx.strokeStyle = rgba([40, 40, 60], 0.5);
    ctx.lineWidth = Math.max(1, 1.2 * sf);
    for (let l = 0; l < 2; l++) {
      ctx.beginPath();
      ctx.moveTo(bx + bw * 0.12, by + bh * (0.26 + l * 0.06));
      ctx.lineTo(bx + bw * 0.88, by + bh * (0.26 + l * 0.06));
      ctx.stroke();
    }
    // window
    const wx = bx + bw * 0.14;
    const wy = by + bh * 0.42;
    const ww = bw * 0.72;
    const wh = bh * 0.34;
    ctx.fillStyle = rgba([6, 6, 12], 0.95);
    this.rrect(ctx, wx, wy, ww, wh, wh / 2);
    ctx.fill();
    const prog = fract(t * 0.03);
    const rl = wh * (0.46 - prog * 0.18);
    const rrT = wh * (0.28 + prog * 0.18);
    const cl = wx + wh * 0.62;
    const cr = wx + ww - wh * 0.62;
    const cyR = wy + wh / 2;
    const reel = (cx: number, tape: number, dir: number) => {
      ctx.fillStyle = rgba([60, 36, 24], 0.95);
      ctx.beginPath();
      ctx.arc(cx, cyR, tape, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(mix(g.c1, WHITE, 0.55), 0.95);
      ctx.beginPath();
      ctx.arc(cx, cyR, wh * 0.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba([10, 10, 20], 0.95);
      ctx.lineWidth = Math.max(1.5, 2 * sf);
      const rot = t * 2.6 * dir;
      for (let s = 0; s < 6; s++) {
        const a = rot + (s / 6) * TAU;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * wh * 0.07, cyR + Math.sin(a) * wh * 0.07);
        ctx.lineTo(cx + Math.cos(a) * wh * 0.19, cyR + Math.sin(a) * wh * 0.19);
        ctx.stroke();
      }
    };
    reel(cl, rl, -1);
    reel(cr, rrT, -1);
    // tape run along the bottom of the window = spectrum
    ctx.strokeStyle = rgba([100, 60, 40], 1);
    ctx.lineWidth = Math.max(1.5, 2.4 * sf);
    ctx.beginPath();
    const x1 = cl + rl * 0.2;
    const x2 = cr - rrT * 0.2;
    const baseY = wy + wh * 0.93;
    ctx.moveTo(cl, cyR + rl);
    ctx.lineTo(x1, baseY);
    const steps = 40;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const px = x1 + (x2 - x1) * u;
      const env = Math.sin(Math.PI * u);
      ctx.lineTo(px, baseY - env * at(g, u * 0.9) * maxH * 0.2);
    }
    ctx.lineTo(cr, cyR + rrT);
    ctx.stroke();
    ctx.shadowColor = rgba(g.c1, 1);
    ctx.shadowBlur = 8 * sf;
    ctx.strokeStyle = rgba(g.c1, 0.8);
    ctx.lineWidth = Math.max(1, 1.4 * sf);
    ctx.beginPath();
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const px = x1 + (x2 - x1) * u;
      const env = Math.sin(Math.PI * u);
      const py = baseY - env * at(g, u * 0.9) * maxH * 0.2;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    // screws + bottom trapezoid
    ctx.fillStyle = rgba(WHITE, 0.4);
    for (const [sx, sy] of [[0.04, 0.05], [0.96, 0.05], [0.04, 0.95], [0.96, 0.95]] as const) {
      ctx.beginPath();
      ctx.arc(bx + bw * sx, by + bh * sy, 3 * sf, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = rgba([8, 8, 16], 0.9);
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.22, by + bh);
    ctx.lineTo(bx + bw * 0.3, by + bh * 0.84);
    ctx.lineTo(bx + bw * 0.7, by + bh * 0.84);
    ctx.lineTo(bx + bw * 0.78, by + bh);
    ctx.closePath();
    ctx.fill();
  }

  /* ───────────────────────── 17. Prism Dispersion ─────────────────────────
   * A white beam hits a glass prism and splits into seven colours; each colour's reach is one band. */
  private prism(ctx: Ctx, g: G) {
    const { x, y, R, maxH, sf, t, span } = g;
    const ps = R * 0.62;
    const ax = x - ps * 0.1;
    const ay = y;
    // triangle (apex up)
    const p1: [number, number] = [ax, ay - ps * 0.95];
    const p2: [number, number] = [ax - ps * 0.85, ay + ps * 0.55];
    const p3: [number, number] = [ax + ps * 0.85, ay + ps * 0.55];
    const entry: [number, number] = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
    const exitP: [number, number] = [(p1[0] + p3[0]) / 2 + ps * 0.04, (p1[1] + p3[1]) / 2 + ps * 0.22];
    ctx.globalCompositeOperation = 'lighter';
    // incoming beam
    const inLen = Math.min(span * 0.4, R * 2.4);
    const beamA = 0.45 + g.level * 0.9;
    const ig = ctx.createLinearGradient(entry[0] - inLen, entry[1] + inLen * 0.18, entry[0], entry[1]);
    ig.addColorStop(0, rgba(WHITE, 0));
    ig.addColorStop(1, rgba(WHITE, beamA));
    ctx.strokeStyle = ig;
    ctx.lineWidth = Math.max(2, (5 + g.bass * 5) * sf);
    ctx.beginPath();
    ctx.moveTo(entry[0] - inLen, entry[1] + inLen * 0.18);
    ctx.lineTo(entry[0], entry[1]);
    ctx.lineTo(exitP[0], exitP[1]);
    ctx.stroke();
    // coloured fan
    const bands = 7;
    for (let k = 0; k < bands; k++) {
      const u = k / (bands - 1);
      const v = at(g, 0.04 + u * 0.85);
      const col = hsl(0 + u * 270, 0.95, 0.58); // red → violet
      const ang = 0.02 + (u - 0.5) * 0.62 + 0.18 + Math.sin(t * 0.6 + k) * 0.01;
      const L = Math.max(R * 1.2, maxH * 1.2) * (0.35 + v * 0.95);
      const ex = exitP[0] + Math.cos(ang) * L;
      const ey = exitP[1] + Math.sin(ang) * L;
      const gr = ctx.createLinearGradient(exitP[0], exitP[1], ex, ey);
      gr.addColorStop(0, rgba(col, 0.95));
      gr.addColorStop(1, rgba(col, 0));
      ctx.strokeStyle = gr;
      ctx.lineWidth = Math.max(2, (4 + v * 12) * sf);
      ctx.beginPath();
      ctx.moveTo(exitP[0], exitP[1]);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = rgba(mix(col, WHITE, 0.6), 0.5 + v * 0.5);
      ctx.beginPath();
      ctx.arc(ex, ey, (2 + v * 5) * sf, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // glass body
    const gg = ctx.createLinearGradient(p2[0], p2[1], p3[0], p1[1]);
    gg.addColorStop(0, rgba(mix(g.c1, WHITE, 0.6), 0.25));
    gg.addColorStop(1, rgba(mix(g.c2, WHITE, 0.6), 0.14));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(WHITE, 0.75);
    ctx.lineWidth = Math.max(1.5, 2.4 * sf);
    ctx.stroke();
    ctx.strokeStyle = rgba(WHITE, 0.3);
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(ax, ay + ps * 0.2);
    ctx.lineTo(p2[0], p2[1]);
    ctx.moveTo(ax, ay + ps * 0.2);
    ctx.lineTo(p3[0], p3[1]);
    ctx.stroke();
  }

  /* ───────────────────────── 18. Spectrum Tree ─────────────────────────
   * A fractal tree: every depth level listens to one band (trunk = bass, twigs = treble), the branches
   * spread with the bass and the leaves bloom on the highs. */
  private tree(ctx: Ctx, g: G) {
    const { x, y, maxH, sf, t } = g;
    const depthMax = 8;
    const baseY = y + maxH * 0.62;
    const trunk = maxH * 0.42;
    const spread = 0.36 + g.bass * 0.3 + g.kick * 0.1;
    const leaves: Array<[number, number, number]> = [];
    const paths: Path2D[] = [];
    for (let d = 0; d <= depthMax; d++) paths.push(new Path2D());
    const grow = (px: number, py: number, ang: number, len: number, d: number, id: number) => {
      const sway = Math.sin(t * 1.1 + d * 0.7 + id * 0.9) * 0.035 * (d / depthMax + 0.2) * (1 + g.mid * 2);
      const a = ang + sway;
      const ex = px + Math.cos(a) * len;
      const ey = py + Math.sin(a) * len;
      paths[d].moveTo(px, py);
      paths[d].lineTo(ex, ey);
      if (d === depthMax) {
        leaves.push([ex, ey, id]);
        return;
      }
      const k = at(g, d / depthMax);
      const nl = len * (0.72 + k * 0.08);
      grow(ex, ey, a - spread * (0.8 + hash(id * 2 + d) * 0.4), nl, d + 1, id * 2);
      grow(ex, ey, a + spread * (0.8 + hash(id * 2 + d + 1) * 0.4), nl, d + 1, id * 2 + 1);
    };
    grow(x, baseY, -Math.PI / 2, trunk, 0, 1);
    for (let d = 0; d <= depthMax; d++) {
      const u = d / depthMax;
      const v = at(g, u);
      const col = mix([120, 80, 50], mix(g.c1, g.c2, u), clamp01(u * 1.3));
      ctx.strokeStyle = rgba(mix(col, WHITE, v * 0.45), 0.55 + v * 0.45);
      ctx.lineWidth = Math.max(1, (9 - d * 0.95) * sf * (0.8 + v * 0.5));
      if (d >= 4) {
        ctx.shadowColor = rgba(col, 1);
        ctx.shadowBlur = (2 + v * 8) * sf;
      }
      ctx.stroke(paths[d]);
      ctx.shadowBlur = 0;
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const [lx, ly, id] of leaves) {
      const v = at(g, 0.55 + hash(id) * 0.45);
      const col = mix(g.c2, g.c1, hash(id + 3));
      ctx.fillStyle = rgba(mix(col, WHITE, 0.35), 0.25 + v * 0.7);
      ctx.beginPath();
      ctx.arc(lx, ly, (1.8 + v * 6) * sf, 0, TAU);
      ctx.fill();
    }
    // falling leaves
    for (let m = 0; m < 12; m++) {
      const s = fract(t * 0.1 + hash(m));
      const lx = x + (hash(m + 3) - 0.5) * maxH * 1.5 + Math.sin(s * 9 + m) * 24 * sf;
      const ly = y - maxH * 0.3 + s * maxH * 0.95;
      ctx.fillStyle = rgba(mix(g.c2, g.c1, hash(m)), Math.sin(s * Math.PI) * 0.7);
      ctx.beginPath();
      ctx.ellipse(lx, ly, 3.5 * sf, 1.8 * sf, s * 8 + m, 0, TAU);
      ctx.fill();
    }
  }

  /* ───────────────────────── 19. Fiber Optic Fountain ─────────────────────────
   * Glass fibres arc out of a hub like a fibre-optic lamp; a pulse of light runs along every strand. */
  private fiber(ctx: Ctx, g: G) {
    const { x, y, maxH, R, sf, t } = g;
    const n = 44;
    const ox = x;
    const oy = y + maxH * 0.62;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const v = at(g, u < 0.5 ? u * 2 : 2 - u * 2);
      const a = -Math.PI / 2 + (u - 0.5) * 2.5;
      const L = Math.max(R * 1.3, maxH * 1.1) * (0.5 + v * 0.9);
      const col = mix(g.c1, g.c2, u);
      const grav = 0.55;
      const pt = (s: number): [number, number] => [ox + Math.cos(a) * L * s, oy + Math.sin(a) * L * s + grav * L * s * s];
      ctx.strokeStyle = rgba(col, 0.3 + v * 0.3);
      ctx.lineWidth = Math.max(1, 1.6 * sf);
      ctx.beginPath();
      const segs = 18;
      for (let s = 0; s <= segs; s++) {
        const [px, py] = pt(s / segs);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      const p = fract(t * (0.35 + 0.3 * hash(i)) + hash(i + 11));
      const [hx, hy] = pt(p);
      const hr = (3 + v * 7) * sf;
      const gr = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr * 2.2);
      gr.addColorStop(0, rgba(WHITE, 0.95));
      gr.addColorStop(0.4, rgba(col, 0.6));
      gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(hx, hy, hr * 2.2, 0, TAU);
      ctx.fill();
      // bright fibre tip
      const [tx, ty] = pt(1);
      ctx.fillStyle = rgba(mix(col, WHITE, 0.55), 0.55 + v * 0.45);
      ctx.beginPath();
      ctx.arc(tx, ty, (2.5 + v * 5) * sf, 0, TAU);
      ctx.fill();
    }
    const hub = (10 + g.bass * 12) * sf;
    const hg = ctx.createRadialGradient(ox, oy, 0, ox, oy, hub * 2.4);
    hg.addColorStop(0, rgba(WHITE, 0.95));
    hg.addColorStop(0.4, rgba(g.c1, 0.5));
    hg.addColorStop(1, rgba(g.c1, 0));
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(ox, oy, hub * 2.4, 0, TAU);
    ctx.fill();
  }

  /* ───────────────────────── 20. Bubble Choir ─────────────────────────
   * Twenty columns of rising bubbles — each column "sings" with its band, so louder = bigger bubbles. */
  private bubbles(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const cols = 20;
    const per = 6;
    const x0 = x - span / 2;
    const floor = y + maxH * 0.6;
    const hh = maxH * 1.25;
    ctx.lineWidth = Math.max(1, 1.5 * sf);
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols;
      const v = at(g, u * 0.93);
      const colX = x0 + u * span;
      const col = mix(g.c1, g.c2, u);
      for (let k = 0; k < per; k++) {
        const s = fract(t * (0.1 + hash(i * 7 + k) * 0.08) + k / per + hash(i) );
        const r = (3 + v * 20) * sf * (0.45 + s * 0.75);
        const px = colX + Math.sin(s * 9 + hash(i + k) * 6.28 + t * 0.6) * span / cols * 0.4;
        const py = floor - s * hh;
        const fade = Math.sin(Math.min(1, s * 1.05) * Math.PI) * (0.35 + v * 0.65);
        ctx.strokeStyle = rgba(mix(col, WHITE, 0.3), fade * 0.9);
        ctx.fillStyle = rgba(col, fade * 0.16);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = rgba(WHITE, fade * 0.75);
        ctx.beginPath();
        ctx.arc(px - r * 0.35, py - r * 0.35, Math.max(1, r * 0.17), 0, TAU);
        ctx.fill();
      }
    }
    // liquid surface at the bottom
    ctx.beginPath();
    ctx.moveTo(x0, floor + maxH * 0.2);
    for (let i = 0; i <= 80; i++) {
      const u = i / 80;
      ctx.lineTo(x0 + u * span, floor + Math.sin(u * 14 + t * 2) * 5 * sf * (0.5 + g.bass * 2) + Math.sin(u * 31 - t * 3) * 2 * sf);
    }
    ctx.lineTo(x0 + span, floor + maxH * 0.2);
    ctx.closePath();
    const lg = ctx.createLinearGradient(0, floor - 6 * sf, 0, floor + maxH * 0.2);
    lg.addColorStop(0, rgba(mix(g.c1, WHITE, 0.2), 0.5));
    lg.addColorStop(1, rgba(g.c1, 0.08));
    ctx.fillStyle = lg;
    ctx.fill();
  }

  /* ───────────────────────── 21. Constellation Net ─────────────────────────
   * Stars that drift slowly; neighbours link up when close and the whole net tightens on the bass. */
  private constellation(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const n = 40;
    const xs: number[] = [];
    const ys: number[] = [];
    const vs: number[] = [];
    for (let i = 0; i < n; i++) {
      const ph = hash(i + 200) * TAU;
      xs.push(x + (hash(i) - 0.5) * span * 0.98 + Math.sin(t * 0.35 + ph) * 20 * sf);
      ys.push(y + (hash(i + 70) - 0.5) * maxH * 1.5 + Math.cos(t * 0.3 + ph * 1.3) * 16 * sf);
      vs.push(at(g, hash(i + 9) * 0.95));
    }
    const thr = span * (0.14 + g.bass * 0.12);
    ctx.lineWidth = Math.max(1, 1.2 * sf);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = Math.hypot(xs[i] - xs[j], ys[i] - ys[j]);
        if (d > thr) continue;
        const a = (1 - d / thr) * (0.18 + (vs[i] + vs[j]) * 0.5);
        ctx.strokeStyle = rgba(mix(g.c1, g.c2, (i + j) / (2 * n)), a);
        ctx.beginPath();
        ctx.moveTo(xs[i], ys[i]);
        ctx.lineTo(xs[j], ys[j]);
        ctx.stroke();
      }
    }
    for (let i = 0; i < n; i++) {
      const v = vs[i];
      const col = mix(g.c1, g.c2, hash(i + 4));
      const r = (2 + v * 7) * sf;
      const gr = ctx.createRadialGradient(xs[i], ys[i], 0, xs[i], ys[i], r * 3);
      gr.addColorStop(0, rgba(mix(col, WHITE, 0.6), 0.9));
      gr.addColorStop(0.3, rgba(col, 0.5));
      gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(xs[i], ys[i], r * 3, 0, TAU);
      ctx.fill();
      if (v > 0.55) {
        ctx.strokeStyle = rgba(WHITE, (v - 0.4) * 1.1);
        ctx.beginPath();
        ctx.moveTo(xs[i] - r * 3.2, ys[i]);
        ctx.lineTo(xs[i] + r * 3.2, ys[i]);
        ctx.moveTo(xs[i], ys[i] - r * 3.2);
        ctx.lineTo(xs[i], ys[i] + r * 3.2);
        ctx.stroke();
      }
    }
  }

  /* ───────────────────────── 22. Domino Wave ─────────────────────────
   * A line of dominoes, each leaning forward by its band; a travelling highlight shows the wave. */
  private dominoes(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const n = 34;
    const x0 = x - span / 2;
    const pitch = span / n;
    const dw = Math.max(5 * sf, pitch * 0.42);
    const dh = maxH * 0.62;
    const floor = y + maxH * 0.5;
    ctx.fillStyle = rgba(WHITE, 0.08);
    ctx.fillRect(x0 - 10 * sf, floor, span + 20 * sf, 3 * sf);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const v = at(g, u * 0.93);
      const tilt = (v * 1.15 - 0.12) * (0.75 + 0.25 * Math.sin(t * 1.2 + i * 0.5));
      const px = x0 + i * pitch + pitch / 2;
      const wave = fract(t * 0.4 - u);
      const hl = Math.pow(Math.max(0, 1 - wave * 4), 2);
      const col = mix(g.c1, g.c2, u);
      ctx.fillStyle = rgba([0, 0, 0], 0.28);
      ctx.beginPath();
      ctx.ellipse(px + Math.sin(tilt) * dh * 0.5, floor + 2 * sf, dw * 1.4 + Math.abs(Math.sin(tilt)) * dh * 0.45, 3 * sf, 0, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(px, floor);
      ctx.rotate(tilt);
      const gr = ctx.createLinearGradient(-dw / 2, 0, dw / 2, 0);
      gr.addColorStop(0, rgba(mix(col, WHITE, 0.25 + hl * 0.5), 0.95));
      gr.addColorStop(1, rgba(mix(col, [10, 10, 25], 0.45), 0.95));
      ctx.fillStyle = gr;
      this.rrect(ctx, -dw / 2, -dh, dw, dh, Math.min(3 * sf, dw / 3));
      ctx.fill();
      ctx.strokeStyle = rgba(WHITE, 0.4 + hl * 0.5);
      ctx.lineWidth = Math.max(1, 1.2 * sf);
      ctx.stroke();
      // divider + pips
      ctx.strokeStyle = rgba([10, 10, 25], 0.55);
      ctx.beginPath();
      ctx.moveTo(-dw / 2 + 1, -dh * 0.5);
      ctx.lineTo(dw / 2 - 1, -dh * 0.5);
      ctx.stroke();
      ctx.fillStyle = rgba(WHITE, 0.92);
      const pips = 1 + (i % 5);
      for (let p = 0; p < pips; p++) {
        ctx.beginPath();
        ctx.arc(0, -dh * (0.58 + (p / 5) * 0.34), Math.max(1, dw * 0.1), 0, TAU);
        ctx.fill();
      }
      const pips2 = 1 + ((i * 3) % 5);
      for (let p = 0; p < pips2; p++) {
        ctx.beginPath();
        ctx.arc(0, -dh * (0.08 + (p / 5) * 0.34), Math.max(1, dw * 0.1), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ───────────────────────── 23. Arc Reactor HUD ─────────────────────────
   * Concentric rings made of arc segments, spinning in alternating directions; each segment's length is a band. */
  private arcHud(ctx: Ctx, g: G) {
    const { x, y, R, sf, t } = g;
    const rings = 5;
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < rings; k++) {
      const r = R * (0.34 + k * 0.17);
      const segs = 8 + k * 5;
      const dir = k % 2 ? 1 : -1;
      const rot = t * (0.35 + k * 0.12) * dir + k;
      const width = Math.max(2, (7 - k * 0.8) * sf);
      const col = mix(g.c1, g.c2, k / (rings - 1));
      ctx.lineWidth = width;
      ctx.lineCap = 'butt';
      for (let s = 0; s < segs; s++) {
        const u = s / segs;
        const v = at(g, (u < 0.5 ? u * 2 : 2 - u * 2) * 0.9 * (0.55 + k * 0.1));
        const a0 = rot + u * TAU;
        const span = (TAU / segs) * (0.18 + v * 0.7);
        ctx.strokeStyle = rgba(mix(col, WHITE, v * 0.5), 0.3 + v * 0.7);
        ctx.beginPath();
        ctx.arc(x, y, r, a0, a0 + span);
        ctx.stroke();
      }
      // thin guide ring
      ctx.lineWidth = Math.max(1, 1 * sf);
      ctx.strokeStyle = rgba(col, 0.18);
      ctx.beginPath();
      ctx.arc(x, y, r + width * 1.3, 0, TAU);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    // outer tick ring
    const ro = R * (0.34 + rings * 0.17) + 6 * sf;
    ctx.strokeStyle = rgba(g.c1, 0.5);
    ctx.lineWidth = Math.max(1, 1.4 * sf);
    ctx.beginPath();
    for (let d = 0; d < 120; d++) {
      const a = (d / 120) * TAU + t * 0.1;
      const l = d % 5 === 0 ? 9 : 4;
      ctx.moveTo(x + Math.cos(a) * ro, y + Math.sin(a) * ro);
      ctx.lineTo(x + Math.cos(a) * (ro + l * sf), y + Math.sin(a) * (ro + l * sf));
    }
    ctx.stroke();
    // reactor core: hexagon + glow
    const cr = R * (0.16 + g.bass * 0.1 + g.kick * 0.08);
    const cg = ctx.createRadialGradient(x, y, 0, x, y, cr * 2.2);
    cg.addColorStop(0, rgba(WHITE, 0.95));
    cg.addColorStop(0.4, rgba(g.c1, 0.6));
    cg.addColorStop(1, rgba(g.c1, 0));
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, cr * 2.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(mix(g.c1, WHITE, 0.6), 0.9);
    ctx.lineWidth = Math.max(1.5, 2.4 * sf);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 0.5;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * cr, y + Math.sin(a) * cr);
      else ctx.lineTo(x + Math.cos(a) * cr, y + Math.sin(a) * cr);
    }
    ctx.closePath();
    ctx.stroke();
  }

  /* ───────────────────────── 24. Silk Flag ─────────────────────────
   * A striped silk flag on a pole; the wind is the bass, the ripples along the cloth are the bands. */
  private flag(ctx: Ctx, g: G) {
    const { x, y, span, maxH, sf, t } = g;
    const fw = Math.min(span * 0.82, maxH * 3.2);
    const fh = maxH * 0.95;
    const x0 = x - fw / 2;
    const top = y - fh / 2;
    const cols = 70;
    const stripes = 7;
    const offs: number[] = [];
    const shade: number[] = [];
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const v = at(g, u * 0.9);
      const wind = 0.35 + g.bass * 1.1 + g.kick * 0.4;
      const o =
        Math.sin(u * 7.5 - t * 3.4) * maxH * 0.1 * u * wind +
        Math.sin(u * 15 - t * 5.1 + 1.2) * maxH * 0.035 * u * (0.4 + v * 1.6);
      offs.push(o);
      const d =
        Math.cos(u * 7.5 - t * 3.4) * 7.5 * maxH * 0.1 * wind * u +
        Math.cos(u * 15 - t * 5.1 + 1.2) * 15 * maxH * 0.035 * u * (0.4 + v * 1.6);
      shade.push(d / (maxH * 0.9));
    }
    // pole
    ctx.fillStyle = rgba(mix(g.c1, [160, 160, 170], 0.75), 0.95);
    ctx.fillRect(x0 - 7 * sf, top - fh * 0.12, 7 * sf, fh * 1.9);
    ctx.fillStyle = rgba(mix(g.c2, WHITE, 0.4), 0.95);
    ctx.beginPath();
    ctx.arc(x0 - 3.5 * sf, top - fh * 0.12, 6 * sf, 0, TAU);
    ctx.fill();
    for (let s = 0; s < stripes; s++) {
      const col = mix(g.c1, g.c2, s / (stripes - 1));
      ctx.fillStyle = rgba(col, 0.95);
      ctx.beginPath();
      for (let i = 0; i <= cols; i++) {
        const px = x0 + (i / cols) * fw;
        const py = top + (s / stripes) * fh + offs[i];
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let i = cols; i >= 0; i--) {
        const px = x0 + (i / cols) * fw;
        const py = top + ((s + 1) / stripes) * fh + offs[i];
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    // cloth shading: light where the surface faces us, dark in the folds
    for (let i = 0; i < cols; i++) {
      const sh = shade[i];
      const px = x0 + (i / cols) * fw;
      const w = fw / cols + 0.8;
      ctx.fillStyle = sh > 0 ? rgba(WHITE, Math.min(0.3, sh * 0.55)) : rgba([0, 0, 0], Math.min(0.4, -sh * 0.7));
      ctx.beginPath();
      ctx.moveTo(px, top + offs[i]);
      ctx.lineTo(px + w, top + offs[Math.min(cols, i + 1)]);
      ctx.lineTo(px + w, top + fh + offs[Math.min(cols, i + 1)]);
      ctx.lineTo(px, top + fh + offs[i]);
      ctx.closePath();
      ctx.fill();
    }
    // star emblem that follows the cloth
    const mid = Math.floor(cols * 0.5);
    const ex = x0 + fw * 0.5;
    const ey = top + fh * 0.5 + offs[mid];
    const er = fh * 0.2 * (1 + g.treble * 0.3);
    ctx.fillStyle = rgba(WHITE, 0.88);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const r = i % 2 === 0 ? er : er * 0.42;
      const px = ex + Math.cos(a) * r;
      const py = ey + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  /* ───────────────────────── shape utils ───────────────────────── */
  private rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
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
}
