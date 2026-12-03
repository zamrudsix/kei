import type { ParticleConfig } from '../../lib/types/project';

/**
 * GenreParticleEngine — 24 particle presets designed around three music families:
 *   EDM    : sharp neon, strobing, laser streaks, bass-drop bursts
 *   Reggae : warm rasta colours, floating leaves, sun dust, slow rising bubbles & smoke
 *   Jazz   : soft bokeh, smoke wisps, music notes, embers, falling petals, starlit night
 *
 * One small data-driven engine (a spec per preset) instead of 24 hand-written loops, so every
 * preset follows the same Size / Count / Speed / Opacity / Follow Beat / Bass & Treble sliders.
 * Motion is advanced once per rendered frame (same convention as the existing ParticleSystem),
 * and is frozen when the preview is paused.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Shape =
  | 'circle' | 'glow' | 'star' | 'diamond' | 'square' | 'pixel'
  | 'streak' | 'leaf' | 'note' | 'petal' | 'ring' | 'bubble';
type Spawn = 'anywhere' | 'bottom' | 'top' | 'left' | 'center';
type Band = 'bass' | 'mid' | 'treble' | 'level';

interface Spec {
  palette: string[];
  /** EDM presets let the user's Color Tint lead the palette */
  userFirst?: boolean;
  shape: Shape;
  spawn: Spawn;
  /** px per frame at 1080p. For `radial` specs vx is the speed range. */
  vx: [number, number];
  vy: [number, number];
  /** multipliers of the Particle Size slider */
  size: [number, number];
  /** lifetime in frames; omit = lives until it leaves the screen */
  life?: [number, number];
  radial?: boolean;
  wobble?: number;
  gravity?: number;
  spin?: number;
  twinkle?: number;
  additive?: boolean;
  audio?: Band;
  alpha?: number;
  /** streak length multiplier */
  trail?: number;
  /** snap spawn position to a grid (px at 1080p) */
  grid?: number;
  /** sine-wave row: amplitude in px at 1080p */
  waveAmp?: number;
}

const NEON = ['#22d3ee', '#e879f9', '#f43f5e', '#8b5cf6', '#a3e635'];
const RASTA = ['#22c55e', '#facc15', '#ef4444', '#fb923c'];
const GREENS = ['#16a34a', '#22c55e', '#4ade80', '#facc15'];
const JAZZ_WARM = ['#f59e0b', '#fbbf24', '#fef3c7', '#b45309'];
const JAZZ_NIGHT = ['#fef3c7', '#2dd4bf', '#93c5fd', '#f59e0b'];

export const GENRE_PARTICLE_SPECS: Record<string, Spec> = {
  // ───────────── EDM ─────────────
  'EDM Laser Sparks': { palette: NEON, userFirst: true, shape: 'star', spawn: 'center', radial: true, vx: [2, 9], vy: [0, 0], size: [0.5, 1.4], life: [40, 95], additive: true, audio: 'bass', spin: 0.12 },
  'EDM Bass Drop Burst': { palette: NEON, userFirst: true, shape: 'glow', spawn: 'center', radial: true, vx: [3, 13], vy: [0, 0], size: [0.6, 1.6], life: [30, 70], additive: true, audio: 'bass' },
  'EDM Neon Rain': { palette: NEON, userFirst: true, shape: 'streak', spawn: 'top', vx: [-0.8, 0.8], vy: [9, 17], size: [0.35, 0.8], additive: true, trail: 4.5, audio: 'treble' },
  'EDM Confetti Cannon': { palette: ['#22d3ee', '#f43f5e', '#fbbf24', '#a3e635', '#e879f9', '#ffffff'], shape: 'square', spawn: 'bottom', vx: [-4, 4], vy: [-15, -7], size: [0.6, 1.2], life: [110, 190], gravity: 0.2, spin: 0.2, audio: 'bass' },
  'EDM Strobe Dots': { palette: ['#ffffff', ...NEON], userFirst: true, shape: 'circle', spawn: 'anywhere', vx: [-0.2, 0.2], vy: [-0.2, 0.2], size: [0.6, 1.5], life: [14, 40], twinkle: 0.9, additive: true, audio: 'treble' },
  'EDM Rising Orbs': { palette: NEON, userFirst: true, shape: 'bubble', spawn: 'bottom', vx: [-0.4, 0.4], vy: [-2.8, -0.9], size: [0.8, 2.2], wobble: 0.8, additive: true, audio: 'mid' },
  'EDM Light Streaks': { palette: NEON, userFirst: true, shape: 'streak', spawn: 'left', vx: [11, 24], vy: [-0.15, 0.15], size: [0.3, 0.7], additive: true, trail: 8, audio: 'level' },
  'EDM Pixel Grid': { palette: NEON, userFirst: true, shape: 'pixel', spawn: 'anywhere', vx: [0, 0], vy: [-0.4, -0.1], size: [1.2, 2.4], life: [30, 80], twinkle: 0.5, grid: 36, additive: true, audio: 'treble' },

  // ───────────── Reggae ─────────────
  'Reggae Rasta Orbs': { palette: RASTA, shape: 'glow', spawn: 'anywhere', vx: [-0.3, 0.3], vy: [-1.3, -0.4], size: [1, 2.6], wobble: 0.6, alpha: 0.8, audio: 'bass' },
  'Reggae Floating Leaves': { palette: GREENS, shape: 'leaf', spawn: 'top', vx: [-0.5, 0.5], vy: [0.7, 1.9], size: [1.2, 2.4], wobble: 1.7, spin: 0.03, audio: 'mid' },
  'Reggae Sun Dust': { palette: ['#fde68a', '#facc15', '#fb923c'], shape: 'circle', spawn: 'anywhere', vx: [-0.3, 0.3], vy: [-0.3, 0.1], size: [0.5, 1.4], twinkle: 0.12, additive: true, audio: 'treble' },
  'Reggae Smoke Rise': { palette: ['#a3a380', '#facc15', '#86efac'], shape: 'glow', spawn: 'bottom', vx: [-0.5, 0.5], vy: [-1.5, -0.5], size: [4, 8], life: [200, 330], wobble: 0.5, alpha: 0.28, audio: 'bass' },
  'Reggae Bass Bubbles': { palette: RASTA, shape: 'bubble', spawn: 'bottom', vx: [-0.4, 0.4], vy: [-3.2, -1], size: [1, 3], wobble: 0.7, audio: 'bass' },
  'Reggae Gold Fireflies': { palette: ['#facc15', '#bef264', '#fde68a'], shape: 'glow', spawn: 'anywhere', vx: [-0.7, 0.7], vy: [-0.7, 0.7], size: [0.5, 1.2], twinkle: 0.1, wobble: 1.2, additive: true, audio: 'mid' },
  'Reggae Island Sparks': { palette: ['#fb923c', '#facc15', '#ef4444'], shape: 'streak', spawn: 'bottom', vx: [-1.3, 1.3], vy: [-7.5, -3], size: [0.5, 1.1], life: [70, 140], trail: 3, additive: true, audio: 'bass' },
  'Reggae Wave Dots': { palette: RASTA, shape: 'circle', spawn: 'left', vx: [1, 3.2], vy: [0, 0], size: [0.7, 1.5], waveAmp: 90, audio: 'bass' },

  // ───────────── Jazz ─────────────
  'Jazz Bokeh Lights': { palette: JAZZ_WARM, shape: 'glow', spawn: 'anywhere', vx: [-0.15, 0.15], vy: [-0.25, 0.1], size: [3, 7], twinkle: 0.03, additive: true, alpha: 0.38, audio: 'mid' },
  'Jazz Smoke Wisps': { palette: ['#a78bfa', '#d6a56b', '#cbd5e1'], shape: 'glow', spawn: 'bottom', vx: [-0.4, 0.4], vy: [-1.0, -0.35], size: [5, 10], life: [260, 400], wobble: 0.45, alpha: 0.22, audio: 'level' },
  'Jazz Gold Dust': { palette: ['#fbbf24', '#fde68a', '#f59e0b'], shape: 'diamond', spawn: 'anywhere', vx: [-0.2, 0.2], vy: [-0.35, 0.05], size: [0.5, 1.3], twinkle: 0.08, additive: true, spin: 0.02, audio: 'treble' },
  'Jazz Music Notes': { palette: JAZZ_WARM, shape: 'note', spawn: 'bottom', vx: [-0.3, 0.3], vy: [-1.7, -0.6], size: [1.6, 3], wobble: 1.1, spin: 0.0, alpha: 0.9, audio: 'mid' },
  'Jazz Warm Embers': { palette: ['#f97316', '#f59e0b', '#fbbf24', '#dc2626'], shape: 'circle', spawn: 'bottom', vx: [-0.7, 0.7], vy: [-3.2, -1.2], size: [0.5, 1.3], life: [150, 270], wobble: 0.9, additive: true, audio: 'bass' },
  'Jazz Falling Petals': { palette: ['#be123c', '#fda4af', '#fef3c7', '#9f1239'], shape: 'petal', spawn: 'top', vx: [-0.4, 0.4], vy: [0.5, 1.5], size: [1.2, 2.3], wobble: 1.4, spin: 0.035, audio: 'mid' },
  'Jazz Starlit Night': { palette: JAZZ_NIGHT, shape: 'star', spawn: 'anywhere', vx: [-0.02, 0.02], vy: [-0.02, 0.02], size: [0.5, 1.6], life: [120, 260], twinkle: 0.05, additive: true, audio: 'treble' },
  'Jazz Soft Rain': { palette: ['#7dd3fc', '#5eead4', '#cbd5e1'], shape: 'streak', spawn: 'top', vx: [-0.5, -0.1], vy: [5.5, 9], size: [0.35, 0.7], trail: 5, alpha: 0.65, audio: 'level' },
};

export const EDM_PARTICLE_PRESETS = Object.keys(GENRE_PARTICLE_SPECS).filter((k) => k.startsWith('EDM '));
export const REGGAE_PARTICLE_PRESETS = Object.keys(GENRE_PARTICLE_SPECS).filter((k) => k.startsWith('Reggae '));
export const JAZZ_PARTICLE_PRESETS = Object.keys(GENRE_PARTICLE_SPECS).filter((k) => k.startsWith('Jazz '));

export function isGenreParticlePreset(preset: string): boolean {
  return Object.prototype.hasOwnProperty.call(GENRE_PARTICLE_SPECS, preset);
}

interface GP {
  x: number; y: number; vx: number; vy: number;
  size: number; rot: number; vr: number;
  age: number; life: number;
  color: number; phase: number; baseY: number; alpha: number;
}

const TAU = Math.PI * 2;
const rnd = (r: [number, number]) => r[0] + Math.random() * (r[1] - r[0]);

function toRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class GenreParticleEngine {
  private ps: GP[] = [];
  private preset = '';
  private count = -1;
  private w = 0;
  private h = 0;
  private colorKey = '';
  private palette: [number, number, number][] = [];
  private frame = 0;
  private bass = 0;
  private mid = 0;
  private treble = 0;
  private level = 0;

  private rebuildPalette(spec: Spec, config: ParticleConfig) {
    const user = config.color && config.color.toLowerCase() !== '#ffffff' ? config.color : '';
    const list = spec.userFirst && user ? [user, ...spec.palette] : spec.palette;
    this.palette = list.map(toRgb);
    this.colorKey = `${spec.userFirst ? user : ''}|${this.preset}`;
  }

  private spawn(p: GP, spec: Spec, sf: number, initial: boolean) {
    const W = this.w;
    const H = this.h;
    const pad = 40 * sf;
    p.color = Math.floor(Math.random() * this.palette.length);
    p.phase = Math.random() * TAU;
    p.rot = Math.random() * TAU;
    p.vr = (Math.random() - 0.5) * 2 * (spec.spin ?? 0);
    p.age = 0;
    p.life = spec.life ? rnd(spec.life) : 0;
    p.alpha = 0.55 + Math.random() * 0.45;
    p.size = rnd(spec.size);

    switch (spec.spawn) {
      case 'anywhere': p.x = Math.random() * W; p.y = Math.random() * H; break;
      case 'bottom': p.x = Math.random() * W; p.y = initial ? Math.random() * H : H + pad; break;
      case 'top': p.x = Math.random() * W; p.y = initial ? Math.random() * H : -pad; break;
      case 'left': p.x = initial ? Math.random() * W : -pad * 2; p.y = Math.random() * H; break;
      case 'center':
        p.x = W / 2 + (Math.random() - 0.5) * 30 * sf;
        p.y = H / 2 + (Math.random() - 0.5) * 30 * sf;
        break;
    }
    if (spec.grid) {
      const g = spec.grid * sf;
      p.x = Math.round(p.x / g) * g;
      p.y = Math.round(p.y / g) * g;
    }
    if (spec.radial) {
      const a = Math.random() * TAU;
      const sp = rnd(spec.vx) * sf;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
    } else {
      p.vx = rnd(spec.vx) * sf;
      p.vy = rnd(spec.vy) * sf;
    }
    p.baseY = p.y;
    if (initial && p.life > 0) p.age = Math.random() * p.life; // stagger so nothing pops in unison
  }

  private ensure(spec: Spec, config: ParticleConfig, W: number, H: number, sf: number) {
    const userKey = spec.userFirst ? config.color : '';
    const key = `${userKey}|${config.preset}`;
    const changed = this.preset !== config.preset || this.w !== W || this.h !== H;
    if (changed) this.preset = config.preset;
    if (changed || key !== this.colorKey) this.rebuildPalette(spec, config);
    if (changed) { this.ps.length = 0; this.count = -1; }
    this.w = W; this.h = H;
    if (this.count !== config.count) {
      while (this.ps.length > config.count) this.ps.pop();
      while (this.ps.length < config.count) {
        const p = { x: 0, y: 0, vx: 0, vy: 0, size: 1, rot: 0, vr: 0, age: 0, life: 0, color: 0, phase: 0, baseY: 0, alpha: 1 } as GP;
        this.spawn(p, spec, sf, true);
        this.ps.push(p);
      }
      this.count = config.count;
    }
  }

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
    if (!active) { b = m = t = 0; }
    // fast attack, slower release
    const k = (cur: number, v: number) => (v > cur ? cur + (v - cur) * 0.6 : cur + (v - cur) * 0.15);
    this.bass = k(this.bass, b);
    this.mid = k(this.mid, m);
    this.treble = k(this.treble, t);
    this.level = (this.bass * 1.3 + this.mid + this.treble * 0.7) / 3;
  }

  render(
    ctx: Ctx,
    config: ParticleConfig,
    W: number,
    H: number,
    beatFactor: number,
    isMoving: boolean,
    audio?: Uint8Array
  ) {
    const spec = GENRE_PARTICLE_SPECS[config.preset];
    if (!spec) return;
    const sf = Math.min(W / 1920, H / 1080);
    this.ensure(spec, config, W, H, sf);
    this.readBands(audio, isMoving);

    const speed = (config.speed ?? 1) * (isMoving ? 1 : 0);
    const follow = config.followBeat ? 1 + (beatFactor - 1) * (config.beatSensitivity ?? 1) * 0.6 : 1;
    const bassS = config.bassSensitivity ?? 1;
    const trebS = config.trebleSensitivity ?? 1;
    const bandVal = (b?: Band) =>
      b === 'bass' ? this.bass * bassS :
      b === 'treble' ? this.treble * trebS :
      b === 'mid' ? this.mid :
      b === 'level' ? this.level : 0;
    const drive = bandVal(spec.audio);
    const sizeBoost = 1 + drive * 0.9 * follow;
    const moveBoost = (1 + drive * 1.2) * follow;
    const baseSize = (config.size || 6) * sf;
    const opacity = config.opacity ?? 0.8;
    if (isMoving) this.frame++;

    ctx.save();
    if (config.rainbow) ctx.filter = `hue-rotate(${(this.frame * 2) % 360}deg)`;
    if (spec.additive) ctx.globalCompositeOperation = 'lighter';

    const margin = 80 * sf;
    for (let i = 0; i < this.ps.length; i++) {
      const p = this.ps[i];
      if (speed > 0) {
        p.age += 1;
        const wob = spec.wobble ? Math.sin(p.age * 0.03 + p.phase) * spec.wobble * sf : 0;
        p.x += (p.vx + wob) * speed * moveBoost;
        if (spec.waveAmp) {
          p.y = p.baseY + Math.sin(p.x * 0.006 / Math.max(0.3, sf) + p.phase) * spec.waveAmp * sf * (1 + drive * 1.3);
        } else {
          p.y += p.vy * speed * moveBoost;
          if (spec.wobble && !spec.waveAmp && Math.abs(p.vy) < 1.5 * sf) p.y += Math.cos(p.age * 0.027 + p.phase) * spec.wobble * 0.5 * sf * speed;
        }
        if (spec.gravity) p.vy += spec.gravity * sf * speed;
        p.rot += p.vr * speed;

        const dead = p.life > 0 && p.age >= p.life;
        const out = p.x < -margin || p.x > this.w + margin || p.y < -margin || p.y > this.h + margin;
        if (dead || (out && spec.spawn !== 'anywhere')) {
          this.spawn(p, spec, sf, false);
        } else if (out) {
          // 'anywhere' presets wrap around the screen edges
          if (p.x < -margin) p.x = this.w + margin;
          else if (p.x > this.w + margin) p.x = -margin;
          if (p.y < -margin) p.y = this.h + margin;
          else if (p.y > this.h + margin) p.y = -margin;
        }
      }

      // alpha: lifetime fade-in/out + twinkle
      let a = p.alpha * opacity * (spec.alpha ?? 1);
      if (p.life > 0) a *= Math.sin(Math.min(1, p.age / p.life) * Math.PI);
      if (spec.twinkle) {
        const tw = 0.5 + 0.5 * Math.sin(p.age * (spec.twinkle * 2.2) + p.phase * 3);
        a *= spec.twinkle > 0.3 ? (tw > 0.45 ? 1 : 0.08) : 0.35 + tw * 0.65;
      }
      if (a < 0.01) continue;

      const s = Math.max(0.8, baseSize * p.size * sizeBoost);
      const c = this.palette[p.color % this.palette.length];
      this.draw(ctx, spec.shape, p, s, c, a, spec, sf);
    }
    ctx.restore();
  }

  private draw(ctx: Ctx, shape: Shape, p: GP, s: number, c: [number, number, number], a: number, spec: Spec, sf: number) {
    const col = `rgb(${c[0]},${c[1]},${c[2]})`;
    ctx.globalAlpha = Math.min(1, a);
    switch (shape) {
      case 'circle':
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.fill();
        break;
      case 'glow': {
        // soft round light: gradient-free (cheap) — 3 stacked discs
        ctx.fillStyle = col;
        ctx.globalAlpha = Math.min(1, a * 0.14);
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 2.2, 0, TAU); ctx.fill();
        ctx.globalAlpha = Math.min(1, a * 0.3);
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 1.4, 0, TAU); ctx.fill();
        ctx.globalAlpha = Math.min(1, a * 0.85);
        ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.7, 0, TAU); ctx.fill();
        break;
      }
      case 'star': {
        // 4-point sparkle
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * TAU + p.rot;
          const r = i % 2 === 0 ? s * 1.5 : s * 0.38;
          const px = p.x + Math.cos(ang) * r;
          const py = p.y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'diamond':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.3); ctx.lineTo(s * 0.8, 0); ctx.lineTo(0, s * 1.3); ctx.lineTo(-s * 0.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      case 'square':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = col;
        ctx.fillRect(-s, -s * 0.5, s * 2, s);
        ctx.restore();
        break;
      case 'pixel':
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), Math.round(s), Math.round(s));
        break;
      case 'streak': {
        const len = (spec.trail ?? 4) * s * 2.2;
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const dx = (p.vx / sp) * len;
        const dy = (p.vy / sp) * len;
        const g = ctx.createLinearGradient(p.x, p.y, p.x - dx, p.y - dy);
        g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},1)`);
        g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1, s * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - dx, p.y - dy);
        ctx.stroke();
        break;
      }
      case 'leaf':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-s * 1.4, 0);
        ctx.quadraticCurveTo(0, -s * 1.0, s * 1.4, 0);
        ctx.quadraticCurveTo(0, s * 1.0, -s * 1.4, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = Math.max(0.8, s * 0.08);
        ctx.beginPath(); ctx.moveTo(-s * 1.2, 0); ctx.lineTo(s * 1.2, 0); ctx.stroke();
        ctx.restore();
        break;
      case 'petal':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.2);
        ctx.bezierCurveTo(s * 1.0, -s * 0.5, s * 0.8, s * 0.8, 0, s * 1.2);
        ctx.bezierCurveTo(-s * 0.8, s * 0.8, -s * 1.0, -s * 0.5, 0, -s * 1.2);
        ctx.fill();
        ctx.restore();
        break;
      case 'note': {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin(p.age * 0.02 + p.phase) * 0.25);
        ctx.fillStyle = col;
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.2, s * 0.16);
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.62, s * 0.44, -0.45, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * 0.55, -s * 0.1);
        ctx.lineTo(s * 0.55, -s * 2.0);
        ctx.quadraticCurveTo(s * 1.4, -s * 1.5, s * 1.1, -s * 0.8);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'ring':
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, s * 0.18);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.stroke();
        break;
      case 'bubble':
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, s * 0.14);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = Math.min(1, a * 0.14);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.globalAlpha = Math.min(1, a * 0.7);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x - s * 0.35, p.y - s * 0.35, Math.max(0.8, s * 0.16), 0, TAU);
        ctx.fill();
        break;
    }
  }
}
