import type { ParticleConfig } from '../../lib/types/project';

/**
 * UniqueParticleEngine — 25 particle presets that each have their OWN motion law and OWN shape.
 * No preset reuses another one's movement (a firefly never falls, snow never orbits, rain never spirals…).
 *
 * Every particle is a pure function of (clock, its index): no per-frame random numbers and no integrated
 * velocities, so a paused frame stays still, seeking is exact and export matches preview. Audio only
 * changes size / brightness / reach (never speed), which avoids visible jumps.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type RGB = [number, number, number];

export const UNIQUE_PARTICLE_PRESETS = [
  'Fireflies Blink',
  'Snow Crystals',
  'Sakura Storm',
  'Rain Ripples',
  'Meteor Shower',
  'Tornado Funnel',
  'Orbit Satellites',
  'Heart Balloons',
  'Bubble Pop',
  'Warp Starfield',
  'Sunbeam Motes',
  'Pulse Rings',
  'Matrix Digits',
  'Paper Ribbons',
  'Autumn Gust',
  'Pixel Drift',
  'Spark Fountain',
  'Magnet Swarm',
  'Sky Lanterns',
  'Glitch Squares',
  'Smoke Rings',
  'Aurora Wisps',
  'DNA Helix',
  'Dot Grid Shockwave',
  'Kaleido Shards',
] as const;

const SET = new Set<string>(UNIQUE_PARTICLE_PRESETS);
export function isUniqueParticlePreset(p: string): boolean {
  return SET.has(p);
}

const TAU = Math.PI * 2;
const fract = (v: number) => v - Math.floor(v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const palCache = new Map<string, RGB[]>();
function rgbOf(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function pal(list: string[]): RGB[] {
  const k = list.join(',');
  let p = palCache.get(k);
  if (!p) {
    p = list.map(rgbOf);
    palCache.set(k, p);
  }
  return p;
}

const PALETTES: Record<string, string[]> = {
  'Fireflies Blink': ['#d9ff5a', '#b6ff3b', '#fff27a', '#8dff7a'],
  'Snow Crystals': ['#ffffff', '#dff4ff', '#b8e4ff', '#e9f6ff'],
  'Sakura Storm': ['#ffb7d5', '#ff8fb8', '#ffd6e7', '#ff9ec7'],
  'Rain Ripples': ['#7fd8ff', '#4cc2ff', '#a8e6ff', '#5aa8ff'],
  'Meteor Shower': ['#ffffff', '#bfe3ff', '#ffd9a0', '#9fb8ff'],
  'Tornado Funnel': ['#cfd8e8', '#9aa8c4', '#e8eefc', '#7e8fb3'],
  'Orbit Satellites': ['#00f5d4', '#f72585', '#fee440', '#9b5de5'],
  'Heart Balloons': ['#ff4d6d', '#ff758f', '#ffb3c1', '#ff2e63'],
  'Bubble Pop': ['#9be8ff', '#ffffff', '#b9f0ff', '#d6c8ff'],
  'Warp Starfield': ['#ffffff', '#aee1ff', '#d9d4ff', '#fff3c9'],
  'Sunbeam Motes': ['#ffe9a8', '#ffd36b', '#fff6d6', '#ffc94d'],
  'Pulse Rings': ['#00f5d4', '#f72585', '#4cc9f0', '#b5179e'],
  'Matrix Digits': ['#39ff6a', '#00d84a', '#8dffb0', '#00b33c'],
  'Paper Ribbons': ['#ff5d8f', '#ffd93d', '#4cc9f0', '#80ed99', '#b388ff'],
  'Autumn Gust': ['#e85d04', '#f48c06', '#d00000', '#a4531c', '#faa307'],
  'Pixel Drift': ['#ff2bd6', '#00e5ff', '#fff200', '#7c4dff', '#00ff95'],
  'Spark Fountain': ['#ffb300', '#ff7a00', '#ffe27a', '#ff4d00'],
  'Magnet Swarm': ['#4cc9f0', '#4361ee', '#b5179e', '#7209b7'],
  'Sky Lanterns': ['#ff9a3c', '#ffb84d', '#ff7a2f', '#ffd28a'],
  'Glitch Squares': ['#ff2e4d', '#00e5ff', '#ffffff', '#ffd400'],
  'Smoke Rings': ['#d8dde8', '#aab3c5', '#f0f2f7', '#8d97ad'],
  'Aurora Wisps': ['#3dffa5', '#2ee6d6', '#8f7bff', '#58c7ff'],
  'DNA Helix': ['#00f5d4', '#f72585', '#7df9ff', '#ff7ac6'],
  'Dot Grid Shockwave': ['#4cc9f0', '#80ffdb', '#b8c0ff', '#72efdd'],
  'Kaleido Shards': ['#ff4d9d', '#ffc233', '#2dd4bf', '#7c5cff', '#ff6b35'],
};

interface E {
  W: number;
  H: number;
  sf: number;
  t: number;
  n: number;
  size: number; // base px (already × sf)
  op: number;
  drive: number;
  bass: number;
  mid: number;
  treble: number;
  frame: number;
  palette: RGB[];
  user: RGB | null;
}

/** colour of particle i (the user's colour joins the preset palette on ~40% of particles) */
function colOf(e: E, i: number): RGB {
  if (e.user && hash(i * 9.13 + 1.7) < 0.4) return e.user;
  return e.palette[Math.floor(hash(i * 5.71 + 0.3) * e.palette.length) % e.palette.length];
}
const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp01(a).toFixed(3)})`;

function dot(ctx: Ctx, x: number, y: number, r: number, c: RGB, a: number) {
  ctx.fillStyle = rgba(c, a);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.3, r), 0, TAU);
  ctx.fill();
}
function glow(ctx: Ctx, x: number, y: number, r: number, c: RGB, a: number) {
  dot(ctx, x, y, r * 3, c, a * 0.12);
  dot(ctx, x, y, r * 1.8, c, a * 0.3);
  dot(ctx, x, y, r, c, a);
}
function heart(ctx: Ctx, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.4, y + s * 0.1, x - s * 0.8, y - s * 0.9, x, y - s * 0.3);
  ctx.bezierCurveTo(x + s * 0.8, y - s * 0.9, x + s * 1.4, y + s * 0.1, x, y + s * 0.9);
  ctx.closePath();
}

type Fn = (ctx: Ctx, e: E, i: number) => void;

const PRESETS: Record<string, Fn> = {
  /* soft wandering lights that blink on their own rhythm */
  'Fireflies Blink': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const x = a * e.W + Math.sin(e.t * 0.4 * (0.5 + c) + a * 20) * 90 * e.sf + Math.sin(e.t * 0.9 + d * 9) * 14 * e.sf;
    const y = b * e.H + Math.cos(e.t * 0.33 * (0.5 + d) + b * 20) * 70 * e.sf + Math.cos(e.t * 1.1 + c * 9) * 12 * e.sf;
    const blink = Math.pow(Math.max(0, Math.sin(e.t * (0.8 + c * 1.5) + d * TAU)), 3);
    const k = blink * (0.5 + e.drive * 0.9);
    if (k < 0.02) return;
    glow(ctx, x, y, e.size * (0.35 + 0.4 * c) * (1 + e.drive * 0.5), colOf(e, i), k * e.op);
  },

  /* six-armed crystals tumbling down */
  'Snow Crystals': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.025 + 0.035 * c) + a);
    const x = b * e.W + Math.sin(ph * 12 + d * 6.28) * 40 * e.sf;
    const y = -20 * e.sf + ph * (e.H + 40 * e.sf);
    const r = e.size * (0.7 + c * 1.1) * (1 + e.treble * 0.4);
    const rot = e.t * (c - 0.5) * 1.6 + d * 6;
    const col = colOf(e, i);
    ctx.strokeStyle = rgba(col, (0.5 + 0.5 * c) * e.op);
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const an = rot + (k * TAU) / 6;
      const ex = x + Math.cos(an) * r;
      const ey = y + Math.sin(an) * r;
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      const mx = x + Math.cos(an) * r * 0.6;
      const my = y + Math.sin(an) * r * 0.6;
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + Math.cos(an + 0.8) * r * 0.32, my + Math.sin(an + 0.8) * r * 0.32);
      ctx.moveTo(mx, my);
      ctx.lineTo(mx + Math.cos(an - 0.8) * r * 0.32, my + Math.sin(an - 0.8) * r * 0.32);
    }
    ctx.stroke();
  },

  /* petals blown diagonally, flipping like paper */
  'Sakura Storm': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.045 + 0.04 * c) + a);
    const x = (b * 1.3 - 0.15) * e.W + ph * e.W * 0.3 + Math.sin(ph * 10 + d * 6.28) * 50 * e.sf;
    const y = -20 * e.sf + ph * (e.H + 40 * e.sf);
    const flip = Math.cos(e.t * 2.2 + d * 9);
    const s = e.size * (0.9 + c * 0.8) * (1 + e.mid * 0.3);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(e.t * 0.5 + d * 6);
    ctx.fillStyle = rgba(colOf(e, i), (0.65 + 0.3 * Math.abs(flip)) * e.op);
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 1.2 * Math.max(0.12, Math.abs(flip)), s * 0.75, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba([255, 255, 255], 0.35 * e.op);
    ctx.beginPath();
    ctx.ellipse(-s * 0.2, -s * 0.1, s * 0.4 * Math.max(0.12, Math.abs(flip)), s * 0.25, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  },

  /* drops fall, hit the ground at their own depth and spread into ripples */
  'Rain Ripples': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.32 + 0.2 * c) + a);
    const ground = e.H * (0.5 + 0.45 * b);
    const x = d * e.W;
    const col = colOf(e, i);
    if (ph < 0.6) {
      const y = -20 * e.sf + (ph / 0.6) * (ground + 20 * e.sf);
      ctx.strokeStyle = rgba(col, 0.55 * e.op);
      ctx.lineWidth = Math.max(1, e.size * 0.2);
      ctx.beginPath();
      ctx.moveTo(x, y - e.size * (2.5 + e.drive * 3));
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      const q = (ph - 0.6) / 0.4;
      const rx = q * e.size * (5 + e.drive * 5) * (0.6 + b);
      ctx.strokeStyle = rgba(col, (1 - q) * 0.8 * e.op);
      ctx.lineWidth = Math.max(1, e.size * 0.2 * (1 - q * 0.5));
      ctx.beginPath();
      ctx.ellipse(x, ground, rx, rx * 0.3, 0, 0, TAU);
      ctx.stroke();
    }
  },

  /* long diagonal streaks with fading tails */
  'Meteor Shower': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2);
    const ph = fract(e.t * (0.16 + 0.22 * c) + a);
    const ang = 2.25; // heading down-left
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const sx = b * e.W * 1.5 + e.W * 0.1;
    const sy = -60 * e.sf;
    const dist = ph * e.H * 1.7;
    const x = sx + dx * dist;
    const y = sy + dy * dist;
    const tail = e.size * 16 * (0.5 + c) * (1 + e.drive * 1.2);
    const al = Math.sin(ph * Math.PI) * e.op;
    const col = colOf(e, i);
    const g = ctx.createLinearGradient(x, y, x - dx * tail, y - dy * tail);
    g.addColorStop(0, rgba(col, al));
    g.addColorStop(1, rgba(col, 0));
    ctx.strokeStyle = g;
    ctx.lineWidth = Math.max(1, e.size * (0.25 + 0.2 * c));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - dx * tail, y - dy * tail);
    ctx.stroke();
    glow(ctx, x, y, e.size * 0.3, [255, 255, 255], al);
  },

  /* a funnel cloud: rises while swirling, wider at the top */
  'Tornado Funnel': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.07 + 0.05 * c) + a);
    const r = e.sf * (30 + ph * 360) * (0.65 + 0.35 * b) * (1 + e.bass * 0.15);
    const ang = e.t * (2.6 - ph * 1.3) + d * TAU;
    const x = e.W / 2 + Math.cos(ang) * r + Math.sin(e.t * 0.3) * e.W * 0.05 * (1 - ph);
    const y = e.H * 0.92 - ph * e.H * 0.82 + Math.sin(ang) * r * 0.22;
    const near = 0.6 + 0.4 * Math.sin(ang);
    const al = Math.sin(Math.min(1, ph * 1.1) * Math.PI) * near * e.op;
    dot(ctx, x, y, e.size * (0.5 + c * 0.7) * near, colOf(e, i), al * 0.9);
  },

  /* dots on tilted elliptical rings, each ring turning its own way with a comet tail */
  'Orbit Satellites': (ctx, e, i) => {
    const k = i % 5;
    const a = hash(i);
    const m = Math.min(e.W, e.H);
    const rad = (0.1 + 0.075 * k) * m * (1 + e.bass * 0.06);
    const dir = k % 2 ? 1 : -1;
    const tilt = k * 0.35 + Math.sin(e.t * 0.1 + k) * 0.1;
    const col = colOf(e, i);
    for (let tr = 0; tr < 4; tr++) {
      const ang = e.t * (0.45 + k * 0.22) * dir + a * TAU - tr * 0.07 * dir;
      const ex = Math.cos(ang) * rad;
      const ey = Math.sin(ang) * rad * 0.5;
      const x = e.W / 2 + ex * Math.cos(tilt) - ey * Math.sin(tilt);
      const y = e.H / 2 + ex * Math.sin(tilt) + ey * Math.cos(tilt);
      dot(ctx, x, y, e.size * (0.75 - tr * 0.15) * (1 + e.drive * 0.5), col, (1 - tr * 0.25) * e.op);
    }
  },

  /* hearts rise on a string and throb */
  'Heart Balloons': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.035 + 0.03 * c) + a);
    const x = b * e.W + Math.sin(ph * 8 + d * 6.28) * 30 * e.sf;
    const y = e.H + 40 * e.sf - ph * (e.H + 100 * e.sf);
    const s = e.size * (1.1 + c * 0.8) * (1 + 0.1 * Math.sin(e.t * 3 + d * 9) + e.bass * 0.35);
    const col = colOf(e, i);
    ctx.strokeStyle = rgba(col, 0.35 * e.op);
    ctx.lineWidth = Math.max(1, e.sf);
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.quadraticCurveTo(x + Math.sin(e.t * 2 + d * 9) * s * 0.6, y + s * 2.4, x, y + s * 3.6);
    ctx.stroke();
    ctx.fillStyle = rgba(col, 0.9 * e.op);
    heart(ctx, x, y, s);
    ctx.fill();
    ctx.fillStyle = rgba([255, 255, 255], 0.4 * e.op);
    ctx.beginPath();
    ctx.ellipse(x - s * 0.45, y - s * 0.25, s * 0.2, s * 0.12, -0.6, 0, TAU);
    ctx.fill();
  },

  /* bubbles drift up and burst into a spray of droplets near the top */
  'Bubble Pop': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.055 + 0.045 * c) + a);
    const x = b * e.W + Math.sin(ph * 14 + d * 6.28) * 22 * e.sf;
    const y = e.H + 20 * e.sf - ph * e.H * 0.95;
    const r = e.size * (0.9 + c * 1.5) * (0.7 + ph * 0.5) * (1 + e.mid * 0.25);
    const col = colOf(e, i);
    if (ph < 0.92) {
      ctx.strokeStyle = rgba(col, 0.75 * e.op);
      ctx.fillStyle = rgba(col, 0.1 * e.op);
      ctx.lineWidth = Math.max(1, e.sf * 1.4);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      dot(ctx, x - r * 0.35, y - r * 0.35, Math.max(1, r * 0.18), [255, 255, 255], 0.8 * e.op);
    } else {
      const q = (ph - 0.92) / 0.08;
      ctx.strokeStyle = rgba(col, (1 - q) * 0.9 * e.op);
      ctx.lineWidth = Math.max(1, e.sf * 1.4);
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const an = (k / 7) * TAU + d * 3;
        ctx.moveTo(x + Math.cos(an) * r * (1 + q * 0.6), y + Math.sin(an) * r * (1 + q * 0.6));
        ctx.lineTo(x + Math.cos(an) * r * (1.5 + q * 1.4), y + Math.sin(an) * r * (1.5 + q * 1.4));
      }
      ctx.stroke();
    }
  },

  /* stars flying out of the vanishing point, stretching as they accelerate */
  'Warp Starfield': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2);
    const ph = fract(e.t * (0.13 + 0.18 * c) + a);
    const maxR = Math.hypot(e.W, e.H) / 2;
    const r = Math.pow(ph, 2.3) * maxR;
    const an = b * TAU;
    const dx = Math.cos(an), dy = Math.sin(an);
    const len = (r * 0.1 + 2 * e.sf) * (1 + e.drive * 2.2);
    const x = e.W / 2 + dx * r;
    const y = e.H / 2 + dy * r;
    const col = colOf(e, i);
    ctx.strokeStyle = rgba(col, Math.min(1, ph * 1.6) * e.op);
    ctx.lineWidth = Math.max(0.8, e.size * 0.18 * (0.4 + ph * 1.6));
    ctx.beginPath();
    ctx.moveTo(x - dx * len, y - dy * len);
    ctx.lineTo(x, y);
    ctx.stroke();
  },

  /* dust floating through a diagonal light shaft — bright only while inside it */
  'Sunbeam Motes': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const x = fract(a + e.t * 0.004 * (0.4 + c) + Math.sin(e.t * 0.05 + d * 6) * 0.04) * e.W;
    const y = fract(b + e.t * 0.003 * (0.4 + d) + Math.sin(e.t * 0.06 + c * 6) * 0.04) * e.H;
    // distance from the shaft's centre line (top-left → bottom-right)
    const nx = e.H, ny = -e.W;
    const len = Math.hypot(nx, ny);
    const dist = Math.abs((x - e.W * 0.15) * nx + (y - 0) * ny + 0) / len - e.W * 0.02;
    const width = e.W * (0.13 + e.bass * 0.03);
    const lit = Math.exp(-Math.pow(dist / width, 2));
    const al = (0.1 + lit * 0.9) * (0.6 + 0.4 * Math.sin(e.t * 1.3 + d * 9)) * e.op;
    dot(ctx, x, y, e.size * (0.25 + c * 0.35) * (1 + lit * 0.6), colOf(e, i), al);
    if (i === 0) {
      // the shaft itself, drawn once
      const g = ctx.createLinearGradient(0, 0, e.W, e.H);
      g.addColorStop(0, 'rgba(255,230,160,0)');
      g.addColorStop(0.5, rgba([255, 230, 160], 0.07 + e.bass * 0.05));
      g.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(e.W * 0.08, 0);
      ctx.lineTo(e.W * 0.38, 0);
      ctx.lineTo(e.W * 0.92, e.H);
      ctx.lineTo(e.W * 0.62, e.H);
      ctx.closePath();
      ctx.fill();
    }
  },

  /* thin rings that spread out from fixed points, like sonar pings */
  'Pulse Rings': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.18 + 0.14 * c) + a);
    const cx = b * e.W, cy = d * e.H;
    const col = colOf(e, i);
    const r = ph * e.size * 18 * (1 + e.drive * 0.8);
    ctx.lineWidth = Math.max(1, e.size * 0.22 * (1 - ph) + 0.5);
    ctx.strokeStyle = rgba(col, (1 - ph) * 0.85 * e.op);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    if (ph > 0.12) {
      ctx.strokeStyle = rgba(col, (1 - ph) * 0.35 * e.op);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.7, 0, TAU);
      ctx.stroke();
    }
    dot(ctx, cx, cy, e.size * 0.18, col, (1 - ph) * e.op);
  },

  /* falling code: a bright head with a fading column of changing characters */
  'Matrix Digits': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2);
    const cw = Math.max(10, e.size * 2.2);
    const cols = Math.max(1, Math.floor(e.W / cw));
    const x = (Math.floor(b * cols) + 0.5) * (e.W / cols);
    const trail = 9;
    const ph = fract(e.t * (0.1 + 0.16 * c) + a);
    const headY = ph * (e.H + trail * cw) - 0;
    const GL = '01234567890ABCDEF<>/\\+=*#$%&';
    ctx.font = `${cw}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const col = colOf(e, i);
    for (let k = 0; k < trail; k++) {
      const y = headY - k * cw;
      if (y < -cw || y > e.H + cw) continue;
      const ch = GL[Math.floor(hash(i * 3.3 + k * 1.7 + Math.floor(e.t * (2 + c * 3) + k)) * GL.length)];
      const al = (1 - k / trail) * e.op * (0.6 + e.treble * 0.5);
      ctx.fillStyle = k === 0 ? rgba([235, 255, 240], al) : rgba(col, al * 0.85);
      ctx.fillText(ch, x, y);
    }
  },

  /* streamers: a ribbon tail that snakes behind a falling head */
  'Paper Ribbons': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const speed = 0.05 + 0.035 * c;
    const col = colOf(e, i);
    const pts = 14;
    ctx.strokeStyle = rgba(col, 0.85 * e.op);
    ctx.lineWidth = Math.max(2, e.size * (0.5 + c * 0.4) * (1 + e.mid * 0.4));
    ctx.beginPath();
    let started = false;
    for (let k = 0; k < pts; k++) {
      const ph = fract(e.t * speed + a) - k * 0.012;
      if (ph < 0) continue;
      const x = b * e.W + Math.sin(ph * 6 + d * 6.28 - k * 0.45) * (60 + 30 * c) * e.sf + Math.sin(e.t * 1.7 + k * 0.5 + d * 9) * 12 * e.sf;
      const y = -20 * e.sf + ph * (e.H + 40 * e.sf);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },

  /* leaves tumbling sideways on gusts that swell and fade */
  'Autumn Gust': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const gust = 0.5 + 0.5 * Math.sin(e.t * 0.5 + a * 3);
    const x = fract(a + e.t * (0.018 + 0.03 * c)) * e.W * 1.2 - e.W * 0.1;
    const y = b * e.H + Math.sin(e.t * (0.6 + c) + d * 6.28) * 70 * e.sf * (0.5 + gust) + (x / e.W) * 40 * e.sf;
    const rot = e.t * (1 + c * 1.5) + d * 6;
    const s = e.size * (1 + c * 0.9) * (1 + e.mid * 0.3);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = rgba(colOf(e, i), 0.9 * e.op);
    ctx.beginPath();
    ctx.moveTo(-s * 1.1, 0);
    ctx.quadraticCurveTo(0, -s * 0.9, s * 1.1, 0);
    ctx.quadraticCurveTo(0, s * 0.9, -s * 1.1, 0);
    ctx.fill();
    ctx.strokeStyle = rgba([60, 30, 10], 0.5 * e.op);
    ctx.lineWidth = Math.max(1, e.sf);
    ctx.beginPath();
    ctx.moveTo(-s * 1.1, 0);
    ctx.lineTo(s * 1.1, 0);
    ctx.stroke();
    ctx.restore();
  },

  /* chunky 8-bit squares that snap to a grid and step instead of glide */
  'Pixel Drift': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const g = Math.max(4, e.size * 1.1);
    const step = Math.floor(e.t * 5 * (0.5 + c)); // discrete ticks
    const x = fract(a + step * 0.006 * (0.5 + c)) * e.W;
    const y = fract(b + step * 0.004 * (0.5 + d)) * e.H;
    const sx = Math.floor(x / g) * g;
    const sy = Math.floor(y / g) * g;
    const on = (Math.floor(e.t * 3 + d * 8) % 3) / 2;
    const sz = g * (1 + Math.floor(c * 3) * (1 + (e.drive > 0.5 ? 1 : 0)));
    ctx.fillStyle = rgba(colOf(e, i), (0.35 + 0.65 * on) * e.op);
    ctx.fillRect(sx, sy, sz - 1, sz - 1);
  },

  /* sparks shot up from the floor, arching and bouncing once */
  'Spark Fountain': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2);
    const T = 1.5 + c;
    const ph = fract(e.t / T + a);
    const tau = ph * T;
    const floor = e.H * 0.92;
    const vx = (b - 0.5) * 560 * e.sf;
    const vy = -(520 + 420 * c) * e.sf;
    const gr = 980 * e.sf;
    const col = colOf(e, i);
    for (let k = 0; k < 4; k++) {
      const tt = Math.max(0, tau - k * 0.02);
      let y = floor + vy * tt + 0.5 * gr * tt * tt;
      if (y > floor) y = floor - (y - floor) * 0.35;
      const x = e.W / 2 + vx * tt;
      dot(ctx, x, y, e.size * (0.5 - k * 0.09) * (1 + e.drive * 0.6), col, (1 - ph) * (1 - k * 0.22) * e.op);
    }
  },

  /* a swarm trailing a roaming magnet, tighter near it and spinning faster */
  'Magnet Swarm': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2);
    const lag = Math.pow(a, 1.5) * 0.7;
    const tt = e.t - lag;
    const mx = e.W / 2 + Math.sin(tt * 0.7) * e.W * 0.3 + Math.sin(tt * 0.31) * e.W * 0.05;
    const my = e.H / 2 + Math.sin(tt * 1.1 + 1) * e.H * 0.3;
    const rad = (0.02 + 0.32 * b * b) * Math.min(e.W, e.H) * (1 + e.bass * 0.2);
    const ang = e.t * (1 + (1 - b) * 2.4) * (c > 0.5 ? 1 : -1) + a * TAU;
    const x = mx + Math.cos(ang) * rad;
    const y = my + Math.sin(ang) * rad * 0.7;
    glow(ctx, x, y, e.size * (0.3 + 0.3 * (1 - b)) * (1 + e.drive * 0.5), colOf(e, i), (0.4 + 0.6 * (1 - b)) * e.op);
  },

  /* paper lanterns that float up slowly, flickering */
  'Sky Lanterns': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.018 + 0.018 * c) + a);
    const x = b * e.W + Math.sin(ph * 5 + d * 6.28) * 40 * e.sf;
    const y = e.H + 50 * e.sf - ph * (e.H + 140 * e.sf);
    const flick = 0.75 + 0.25 * Math.sin(e.t * 9 + d * 30) + e.bass * 0.25;
    const w = e.size * (1.2 + c * 0.6), h = w * 1.3;
    const col = colOf(e, i);
    dot(ctx, x, y, w * 3.6, col, 0.07 * flick * e.op);
    dot(ctx, x, y, w * 2, col, 0.14 * flick * e.op);
    const g = ctx.createLinearGradient(x, y - h / 2, x, y + h / 2);
    g.addColorStop(0, rgba([255, 240, 200], 0.95 * e.op));
    g.addColorStop(1, rgba(col, 0.95 * e.op));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.7, y - h / 2);
    ctx.lineTo(x + w * 0.7, y - h / 2);
    ctx.lineTo(x + w / 2, y + h / 2);
    ctx.lineTo(x - w / 2, y + h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba([90, 40, 10], 0.5 * e.op);
    ctx.lineWidth = Math.max(1, e.sf);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.7, y - h / 2);
    ctx.lineTo(x + w * 0.7, y - h / 2);
    ctx.moveTo(x - w / 2, y + h / 2);
    ctx.lineTo(x + w / 2, y + h / 2);
    ctx.stroke();
  },

  /* digital artefacts: squares that teleport and split into red/cyan ghosts */
  'Glitch Squares': (ctx, e, i) => {
    const a = hash(i), c = hash(i + 2), d = hash(i + 3);
    const rate = 0.8 + c * 2.2;
    const slot = Math.floor(e.t * rate + a * 10);
    const life = fract(e.t * rate + a * 10);
    const x = hash(slot * 3.17 + i) * e.W;
    const y = hash(slot * 5.31 + i * 2) * e.H;
    const s = e.size * (0.8 + hash(slot + i) * 3.2) * (1 + e.treble * 0.8);
    const al = (life < 0.8 ? 1 : (1 - life) * 5) * (0.5 + 0.5 * hash(Math.floor(e.t * 20) + i)) * e.op;
    const off = (2 + e.treble * 6) * e.sf * (0.5 + d);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba([255, 40, 70], al * 0.8);
    ctx.fillRect(x - off, y, s, s * (0.4 + hash(slot + 2) * 0.8));
    ctx.fillStyle = rgba([0, 230, 255], al * 0.8);
    ctx.fillRect(x + off, y, s, s * (0.4 + hash(slot + 2) * 0.8));
    ctx.fillStyle = rgba(colOf(e, i), al * 0.6);
    ctx.fillRect(x, y, s, s * (0.4 + hash(slot + 2) * 0.8));
    ctx.globalCompositeOperation = 'source-over';
  },

  /* flattened smoke rings that climb and thin out */
  'Smoke Rings': (ctx, e, i) => {
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const ph = fract(e.t * (0.07 + 0.05 * c) + a);
    const x = b * e.W + Math.sin(ph * 5 + d * 6.28) * 30 * e.sf;
    const y = e.H * 0.96 - ph * e.H * 0.9;
    const rx = e.size * (2 + ph * 9) * (0.7 + c * 0.6) * (1 + e.bass * 0.2);
    ctx.strokeStyle = rgba(colOf(e, i), Math.sin(ph * Math.PI) * 0.55 * e.op);
    ctx.lineWidth = Math.max(1, e.size * (0.9 - ph * 0.6));
    ctx.beginPath();
    ctx.ellipse(x, y, rx, rx * 0.32, 0, 0, TAU);
    ctx.stroke();
  },

  /* huge soft ribbons of light undulating across the upper sky */
  'Aurora Wisps': (ctx, e, i) => {
    if (i >= 48) return;
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const w = e.W * (0.16 + 0.14 * c);
    const h = Math.max(10, e.size * 2.6) * (1 + e.mid * 0.8);
    const x = fract(a + e.t * 0.008 * (0.3 + c)) * e.W * 1.4 - e.W * 0.2;
    const y = e.H * (0.12 + 0.4 * b) + Math.sin(e.t * 0.3 * (0.5 + c) + d * 6.28) * 40 * e.sf;
    const al = (0.1 + 0.16 * Math.pow(Math.sin(e.t * 0.4 + d * 6.28), 2) + e.drive * 0.14) * e.op;
    const col = colOf(e, i);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / h, 1);
    ctx.rotate(Math.sin(e.t * 0.2 + d * 9) * 0.1);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 2.2);
    g.addColorStop(0, rgba(col, al));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, h * 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  },

  /* two intertwined strands of beads with rungs, scrolling upward */
  'DNA Helix': (ctx, e, i) => {
    const half = Math.max(1, Math.floor(e.n / 2));
    const s = i % 2;
    const idx = Math.floor(i / 2);
    const u = fract(idx / half + e.t * 0.04);
    const y = e.H * 0.06 + u * e.H * 0.88;
    const ph = u * 15 + e.t * 1.6 + s * Math.PI;
    const amp = e.W * (0.1 + e.bass * 0.02);
    const x = e.W / 2 + Math.sin(ph) * amp;
    const depth = Math.cos(ph);
    const col = colOf(e, s + 2 * Math.floor(hash(idx) * 2));
    if (s === 0 && idx % 3 === 0) {
      const x2 = e.W / 2 + Math.sin(ph + Math.PI) * amp;
      ctx.strokeStyle = rgba([255, 255, 255], 0.18 * e.op);
      ctx.lineWidth = Math.max(1, e.sf);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
    }
    glow(ctx, x, y, e.size * (0.55 + 0.25 * depth) * (1 + e.drive * 0.4), col, (0.65 + 0.35 * depth) * e.op);
  },

  /* a still field of dots; a shockwave rolls out of the centre and shoves them aside */
  'Dot Grid Shockwave': (ctx, e, i) => {
    const cols = Math.max(2, Math.ceil(Math.sqrt((e.n * e.W) / e.H)));
    const rows = Math.max(1, Math.ceil(e.n / cols));
    const c = i % cols, r = Math.floor(i / cols);
    if (r >= rows) return;
    const bx = ((c + 0.5) / cols) * e.W;
    const by = ((r + 0.5) / rows) * e.H;
    const ox = e.W / 2, oy = e.H / 2;
    const dx = bx - ox, dy = by - oy;
    const dist = Math.hypot(dx, dy) || 1;
    const wave = fract(e.t * 0.22) * (Math.hypot(e.W, e.H) / 2 + 80 * e.sf);
    const wave2 = fract(e.t * 0.22 + 0.5) * (Math.hypot(e.W, e.H) / 2 + 80 * e.sf);
    const k1 = Math.exp(-Math.pow((dist - wave) / (70 * e.sf), 2));
    const k2 = Math.exp(-Math.pow((dist - wave2) / (70 * e.sf), 2));
    const k = Math.max(k1, k2);
    const push = (k1 + k2) * 46 * e.sf * (0.5 + e.drive);
    const x = bx + (dx / dist) * push;
    const y = by + (dy / dist) * push;
    dot(ctx, x, y, e.size * (0.28 + k * 0.9), colOf(e, i), (0.22 + k * 0.78) * e.op);
  },

  /* six-fold mirrored glass shards turning around the centre like a kaleidoscope */
  'Kaleido Shards': (ctx, e, i) => {
    const shards = Math.max(1, Math.floor(e.n / 6));
    if (i >= shards) return;
    const a = hash(i), b = hash(i + 1), c = hash(i + 2), d = hash(i + 3);
    const m = Math.min(e.W, e.H);
    const r = (0.05 + 0.42 * Math.pow(a, 1.4)) * m * (1 + e.bass * 0.08);
    const th = b * (TAU / 12) + e.t * 0.12 * (c - 0.5) + Math.sin(e.t * 0.3 + d * 6) * 0.15;
    const s = e.size * (1.2 + c * 2.2) * (1 + e.drive * 0.6);
    const col = colOf(e, i);
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.translate(e.W / 2, e.H / 2);
      ctx.rotate((k * TAU) / 6 + e.t * 0.05);
      if (k % 2) ctx.scale(1, -1);
      ctx.translate(Math.cos(th) * r, Math.sin(th) * r);
      ctx.rotate(e.t * (c - 0.5) * 2 + d * 6);
      ctx.fillStyle = rgba(col, (0.35 + 0.35 * c) * e.op);
      ctx.strokeStyle = rgba([255, 255, 255], 0.35 * e.op);
      ctx.lineWidth = Math.max(1, e.sf);
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.8, s * 0.6);
      ctx.lineTo(-s * 0.8, s * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  },
};

export class UniqueParticleEngine {
  private clock = 0;
  private frame = 0;
  private bass = 0;
  private mid = 0;
  private treble = 0;
  private level = 0;

  private readBands(audio: Uint8Array | undefined, active: boolean) {
    let b = 0, m = 0, t = 0;
    if (audio && audio.length) {
      const n = audio.length;
      const be = Math.max(1, Math.floor(n * 0.12));
      const ts = Math.floor(n * 0.68);
      for (let i = 0; i < be; i++) b += audio[i];
      for (let i = be; i < ts; i++) m += audio[i];
      for (let i = ts; i < n; i++) t += audio[i];
      b = b / be / 255;
      m = m / Math.max(1, ts - be) / 255;
      t = t / Math.max(1, n - ts) / 255;
    }
    if (!active) b = m = t = 0;
    const k = (cur: number, v: number) => (v > cur ? cur + (v - cur) * 0.6 : cur + (v - cur) * 0.15);
    this.bass = k(this.bass, b);
    this.mid = k(this.mid, m);
    this.treble = k(this.treble, t);
    this.level = (this.bass * 1.3 + this.mid + this.treble * 0.7) / 3;
  }

  render(ctx: Ctx, config: ParticleConfig, W: number, H: number, beatFactor: number, isMoving: boolean, audio?: Uint8Array) {
    const fn = PRESETS[config.preset];
    if (!fn) return;
    const sf = Math.min(W / 1920, H / 1080);
    this.readBands(audio, isMoving);
    if (isMoving) {
      this.clock += (1 / 60) * (config.speed ?? 1);
      this.frame++;
    }
    const follow = config.followBeat ? 1 + (beatFactor - 1) * (config.beatSensitivity ?? 1) * 0.6 : 1;
    const bassS = config.bassSensitivity ?? 1;
    const trebS = config.trebleSensitivity ?? 1;
    const drive = clamp01(this.level * (0.6 + 0.2 * (bassS + trebS)) * follow);

    const user = config.color && config.color.toLowerCase() !== '#ffffff' ? rgbOf(config.color) : null;
    const e: E = {
      W,
      H,
      sf,
      t: this.clock,
      n: Math.max(1, Math.min(800, Math.floor(config.count || 100))),
      size: Math.max(1, (config.size || 6) * sf),
      op: clamp01(config.opacity ?? 0.8),
      drive,
      bass: clamp01(this.bass * bassS * follow),
      mid: clamp01(this.mid),
      treble: clamp01(this.treble * trebS),
      frame: this.frame,
      palette: pal(PALETTES[config.preset] ?? ['#ffffff']),
      user,
    };

    ctx.save();
    if (config.rainbow) ctx.filter = `hue-rotate(${(this.frame * 2) % 360}deg)`;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < e.n; i++) fn(ctx, e, i);
    ctx.restore();
  }
}
