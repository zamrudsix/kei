import type { ParticleConfig } from '../../lib/types/project';

/**
 * UniqueParticleEngine — 18 preset dengan GERAK sendiri-sendiri (bukan variasi warna dari preset lain).
 * Setiap preset punya perilaku yang berbeda: orbit, spiral lubang hitam, kembang api, kurva Lissajous,
 * komet berpita, hujan huruf, jaring konstelasi, debu pilar frekuensi, flow field, riak hati, bandul
 * gelombang, gelembung pecah, warp bintang, heliks DNA, tornado, grid halftone, pecahan prisma, sel heksagon.
 *
 * Kerangka sama seperti GenreParticleEngine: gerak maju sekali per frame yang dirender, beku saat preview
 * di-pause, dan mengikuti slider Size / Count / Speed / Opacity / Follow Beat / Bass & Treble.
 */

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Env {
  ctx: Ctx;
  W: number;
  H: number;
  /** skala terhadap 1920×1080 */
  sf: number;
  cx: number;
  cy: number;
  /** jumlah partikel dari slider Count */
  n: number;
  /** ukuran dasar (px) dari slider Size */
  s: number;
  /** kecepatan: pengali integrasi gerak per frame (0 saat pause) */
  dt: number;
  /** waktu terakumulasi berskala kecepatan (detik) — untuk fase sinus */
  tt: number;
  op: number;
  follow: number;
  bass: number;
  mid: number;
  treble: number;
  level: number;
  /** 0..1, melonjak saat ada beat lalu meluruh */
  kick: number;
  beat: boolean;
  frame: number;
  moving: boolean;
  /** palet "r,g,b" */
  pal: string[];
  audio?: Uint8Array;
}

interface Mode {
  additive: boolean;
  reset(e: Env): void;
  draw(e: Env): void;
}

const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const A = (a: number) => clamp(a).toFixed(3);
const col = (e: Env, i: number, a: number) => {
  const n = e.pal.length;
  return `rgba(${e.pal[((Math.floor(i) % n) + n) % n]},${A(a)})`;
};

/** Titik cahaya lembut tanpa gradient (3 lingkaran bertumpuk). */
function glow(e: Env, x: number, y: number, r: number, ci: number, a: number) {
  const c = e.ctx;
  c.fillStyle = col(e, ci, a * 0.14);
  c.beginPath(); c.arc(x, y, r * 2.4, 0, TAU); c.fill();
  c.fillStyle = col(e, ci, a * 0.32);
  c.beginPath(); c.arc(x, y, r * 1.5, 0, TAU); c.fill();
  c.fillStyle = col(e, ci, a * 0.9);
  c.beginPath(); c.arc(x, y, r * 0.75, 0, TAU); c.fill();
}

/* ───────────────────────── 1. Orbit Satellites ───────────────────────── */
class OrbitSatellites implements Mode {
  additive = true;
  private a = new Float32Array(0);
  private w = new Float32Array(0);
  private ring = new Uint8Array(0);
  private sz = new Float32Array(0);
  private static RINGS = 6;
  reset(e: Env) {
    const n = e.n;
    this.a = new Float32Array(n);
    this.w = new Float32Array(n);
    this.ring = new Uint8Array(n);
    this.sz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = i % OrbitSatellites.RINGS;
      this.ring[i] = r;
      this.a[i] = rnd(0, TAU);
      this.w[i] = (0.004 + 0.016 / (r + 1)) * rnd(0.85, 1.15) * (r % 2 ? -1 : 1);
      this.sz[i] = rnd(0.6, 1.4);
    }
  }
  draw(e: Env) {
    const c = e.ctx;
    const R0 = Math.min(e.W, e.H) * 0.15;
    const step = Math.min(e.W, e.H) * 0.072;
    const pulse = 1 + e.bass * 0.22 + e.kick * 0.08;
    const tilt = (r: number) => r * 0.5 - 1.2;
    c.lineWidth = Math.max(1, e.sf);
    for (let r = 0; r < OrbitSatellites.RINGS; r++) {
      c.strokeStyle = col(e, r, 0.07 * e.op);
      c.beginPath();
      c.ellipse(e.cx, e.cy, (R0 + r * step) * pulse, (R0 + r * step) * pulse * 0.42, tilt(r), 0, TAU);
      c.stroke();
    }
    for (let i = 0; i < this.a.length; i++) {
      const r = this.ring[i];
      this.a[i] += this.w[i] * e.dt * (1 + e.mid * 0.8);
      const rad = (R0 + r * step) * pulse;
      const cs = Math.cos(tilt(r));
      const sn = Math.sin(tilt(r));
      for (let k = 4; k >= 0; k--) {
        const ang = this.a[i] - k * this.w[i] * 9;
        const lx = Math.cos(ang) * rad;
        const ly = Math.sin(ang) * rad * 0.42;
        const depth = (Math.sin(ang) + 1) / 2;
        const size = e.s * this.sz[i] * (0.55 + depth * 0.9) * e.follow * (k === 0 ? 1 : 0.75 - k * 0.12);
        const alpha = (k === 0 ? 1 : (5 - k) / 7) * (0.45 + depth * 0.55) * e.op;
        const x = e.cx + lx * cs - ly * sn;
        const y = e.cy + lx * sn + ly * cs;
        if (k === 0) glow(e, x, y, size, r + i, alpha);
        else {
          c.fillStyle = col(e, r + i, alpha * 0.5);
          c.beginPath(); c.arc(x, y, Math.max(0.6, size * 0.6), 0, TAU); c.fill();
        }
      }
    }
  }
}

/* ───────────────────────── 2. Black Hole Spiral ───────────────────────── */
class BlackHoleSpiral implements Mode {
  additive = true;
  private r = new Float32Array(0);
  private a = new Float32Array(0);
  private px = new Float32Array(0);
  private py = new Float32Array(0);
  private ci = new Uint8Array(0);
  reset(e: Env) {
    const n = e.n;
    this.r = new Float32Array(n);
    this.a = new Float32Array(n);
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.ci = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.spawn(e, i, true);
  }
  private spawn(e: Env, i: number, initial: boolean) {
    const maxR = Math.hypot(e.W, e.H) * 0.5;
    this.r[i] = initial ? rnd(40 * e.sf, maxR) : rnd(maxR * 0.55, maxR);
    this.a[i] = rnd(0, TAU);
    this.ci[i] = Math.floor(rnd(0, 4));
    this.px[i] = e.cx + Math.cos(this.a[i]) * this.r[i];
    this.py[i] = e.cy + Math.sin(this.a[i]) * this.r[i] * 0.62;
  }
  draw(e: Env) {
    const c = e.ctx;
    const maxR = Math.hypot(e.W, e.H) * 0.5;
    const hole = 30 * e.sf * (1 + e.bass * 0.35 + e.kick * 0.12);
    c.lineCap = 'round';
    for (let i = 0; i < this.r.length; i++) {
      const x0 = this.px[i];
      const y0 = this.py[i];
      if (e.dt > 0) {
        const r = this.r[i];
        // makin dekat ke pusat makin cepat berputar & jatuh
        this.a[i] += e.dt * (0.006 + 7 / (r + 40)) * (1 + e.mid * 0.6);
        this.r[i] -= e.dt * (r * 0.007 * (1 + e.bass * 1.4) + 0.5 * e.sf);
        if (this.r[i] < hole * 0.7) { this.spawn(e, i, false); continue; }
      }
      const r2 = this.r[i];
      const x = e.cx + Math.cos(this.a[i]) * r2;
      const y = e.cy + Math.sin(this.a[i]) * r2 * 0.62;
      this.px[i] = x;
      this.py[i] = y;
      const near = 1 - clamp(r2 / maxR);
      c.strokeStyle = col(e, this.ci[i] + Math.floor(near * 3), (0.25 + near * 0.75) * e.op);
      c.lineWidth = Math.max(0.8, e.s * (0.18 + near * 0.5) * e.follow);
      c.beginPath();
      c.moveTo(e.dt > 0 ? x0 : x - 1, e.dt > 0 ? y0 : y);
      c.lineTo(x, y);
      c.stroke();
    }
    // cincin akresi + horizon hitam
    const g = c.createRadialGradient(e.cx, e.cy, hole * 0.8, e.cx, e.cy, hole * 3.2);
    g.addColorStop(0, col(e, 1, 0.55 * e.op));
    g.addColorStop(0.35, col(e, 0, 0.18 * e.op));
    g.addColorStop(1, col(e, 0, 0));
    c.fillStyle = g;
    c.beginPath(); c.arc(e.cx, e.cy, hole * 3.2, 0, TAU); c.fill();
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(0,0,0,0.92)';
    c.beginPath(); c.arc(e.cx, e.cy, hole, 0, TAU); c.fill();
    c.globalCompositeOperation = 'lighter';
  }
}

/* ───────────────────────── 3. Firework Bloom ───────────────────────── */
class FireworkBloom implements Mode {
  additive = true;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private age = new Float32Array(0);
  private life = new Float32Array(0);
  private ci = new Uint8Array(0);
  private cool = 0;
  reset(e: Env) {
    const n = Math.max(40, e.n * 2);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n); // 0 = slot kosong
    this.ci = new Uint8Array(n);
    this.cool = 0;
  }
  private burst(e: Env, strong: boolean) {
    const bx = rnd(e.W * 0.15, e.W * 0.85);
    const by = rnd(e.H * 0.14, e.H * 0.52);
    const want = Math.min(strong ? 70 : 46, Math.max(16, Math.floor(e.n * 0.5)));
    const ci = Math.floor(rnd(0, e.pal.length));
    const power = (strong ? 6.5 : 5) * e.sf;
    let made = 0;
    for (let i = 0; i < this.life.length && made < want; i++) {
      if (this.life[i] > 0) continue;
      const ang = (made / want) * TAU + rnd(-0.06, 0.06);
      const sp = power * rnd(0.55, 1) * (made % 2 ? 1 : 0.62); // dua lapis cincin
      this.x[i] = bx; this.y[i] = by;
      this.vx[i] = Math.cos(ang) * sp;
      this.vy[i] = Math.sin(ang) * sp;
      this.age[i] = 0;
      this.life[i] = rnd(55, 95);
      this.ci[i] = (ci + (made % 3 === 0 ? 1 : 0)) % e.pal.length;
      made++;
    }
  }
  draw(e: Env) {
    const c = e.ctx;
    if (e.dt > 0) {
      this.cool -= e.dt;
      if (e.beat) { this.burst(e, e.bass > 0.55); this.cool = 40; }
      else if (this.cool <= -150) { this.burst(e, false); this.cool = 40; }
    }
    c.lineCap = 'round';
    for (let i = 0; i < this.life.length; i++) {
      if (this.life[i] <= 0) continue;
      if (e.dt > 0) {
        this.age[i] += e.dt;
        this.vx[i] *= Math.pow(0.975, e.dt);
        this.vy[i] = this.vy[i] * Math.pow(0.975, e.dt) + 0.07 * e.sf * e.dt;
        this.x[i] += this.vx[i] * e.dt;
        this.y[i] += this.vy[i] * e.dt;
        if (this.age[i] >= this.life[i]) { this.life[i] = 0; continue; }
      }
      const p = this.age[i] / this.life[i];
      const flick = p > 0.7 ? (Math.sin(this.age[i] * 1.9 + i) > 0 ? 1 : 0.25) : 1;
      const a = (1 - p) * flick * e.op;
      c.strokeStyle = col(e, this.ci[i], a);
      c.lineWidth = Math.max(0.8, e.s * 0.3 * (1 - p * 0.6) * e.follow);
      c.beginPath();
      c.moveTo(this.x[i] - this.vx[i] * 3.2, this.y[i] - this.vy[i] * 3.2);
      c.lineTo(this.x[i], this.y[i]);
      c.stroke();
      if (p < 0.15) {
        c.fillStyle = `rgba(255,255,255,${A((1 - p / 0.15) * 0.8 * e.op)})`;
        c.beginPath(); c.arc(this.x[i], this.y[i], e.s * 0.35, 0, TAU); c.fill();
      }
    }
  }
}

/* ───────────────────────── 4. Lissajous Fireflies ───────────────────────── */
class LissajousFireflies implements Mode {
  additive = true;
  private fx = new Float32Array(0);
  private fy = new Float32Array(0);
  private ph = new Float32Array(0);
  private ph2 = new Float32Array(0);
  private amp = new Float32Array(0);
  private sz = new Float32Array(0);
  reset(e: Env) {
    const n = e.n;
    this.fx = new Float32Array(n);
    this.fy = new Float32Array(n);
    this.ph = new Float32Array(n);
    this.ph2 = new Float32Array(n);
    this.amp = new Float32Array(n);
    this.sz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.fx[i] = 1 + Math.floor(rnd(0, 4));
      this.fy[i] = 1 + Math.floor(rnd(0, 5));
      this.ph[i] = rnd(0, TAU);
      this.ph2[i] = rnd(0, TAU);
      this.amp[i] = rnd(0.55, 1);
      this.sz[i] = rnd(0.55, 1.3);
    }
  }
  draw(e: Env) {
    const c = e.ctx;
    const Ax = e.W * 0.44;
    const Ay = e.H * 0.4;
    const swell = 1 + e.bass * 0.1 + e.kick * 0.05;
    for (let i = 0; i < this.fx.length; i++) {
      const at = (tt: number) => {
        const k = tt * 0.16;
        return [
          e.cx + Math.sin(this.fx[i] * k + this.ph[i]) * Ax * this.amp[i] * swell,
          e.cy + Math.sin(this.fy[i] * k + this.ph2[i]) * Ay * this.amp[i] * swell,
        ] as const;
      };
      const pulse = 0.5 + 0.5 * Math.sin(e.tt * 2.4 + this.ph[i] * 3);
      for (let k = 6; k >= 1; k--) {
        const [tx, ty] = at(e.tt - k * 0.12);
        c.fillStyle = col(e, i, (0.2 - k * 0.028) * e.op);
        c.beginPath(); c.arc(tx, ty, Math.max(0.6, e.s * this.sz[i] * 0.32), 0, TAU); c.fill();
      }
      const [x, y] = at(e.tt);
      glow(e, x, y, e.s * this.sz[i] * (0.5 + pulse * 0.45 + e.treble * 0.6) * e.follow, i, (0.45 + pulse * 0.55) * e.op);
    }
  }
}

/* ───────────────────────── 5. Ribbon Comets ───────────────────────── */
class RibbonComets implements Mode {
  additive = true;
  private hx: Float32Array[] = [];
  private hy: Float32Array[] = [];
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private dir = new Float32Array(0);
  private spd = new Float32Array(0);
  private turn = new Float32Array(0);
  private ph = new Float32Array(0);
  private static LEN = 34;
  reset(e: Env) {
    const n = Math.max(5, Math.min(24, Math.round(e.n / 10)));
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.dir = new Float32Array(n);
    this.spd = new Float32Array(n);
    this.turn = new Float32Array(n);
    this.ph = new Float32Array(n);
    this.hx = []; this.hy = [];
    for (let i = 0; i < n; i++) {
      this.hx.push(new Float32Array(RibbonComets.LEN));
      this.hy.push(new Float32Array(RibbonComets.LEN));
      this.spawn(e, i, true);
    }
  }
  private spawn(e: Env, i: number, initial: boolean) {
    const fromLeft = Math.random() < 0.5;
    this.x[i] = initial ? rnd(0, e.W) : fromLeft ? -60 * e.sf : e.W + 60 * e.sf;
    this.y[i] = rnd(e.H * 0.1, e.H * 0.9);
    this.dir[i] = (fromLeft ? 0 : Math.PI) + rnd(-0.5, 0.5);
    this.spd[i] = rnd(4, 8) * e.sf;
    this.turn[i] = rnd(0.008, 0.026);
    this.ph[i] = rnd(0, TAU);
    for (let k = 0; k < RibbonComets.LEN; k++) { this.hx[i][k] = this.x[i]; this.hy[i][k] = this.y[i]; }
  }
  draw(e: Env) {
    const c = e.ctx;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let i = 0; i < this.x.length; i++) {
      if (e.dt > 0) {
        this.dir[i] += Math.sin(e.tt * 0.9 + this.ph[i]) * this.turn[i] * e.dt * 2.4;
        const sp = this.spd[i] * e.dt * (1 + e.level * 1.2);
        this.x[i] += Math.cos(this.dir[i]) * sp;
        this.y[i] += Math.sin(this.dir[i]) * sp;
        const hx = this.hx[i], hy = this.hy[i];
        for (let k = RibbonComets.LEN - 1; k > 0; k--) { hx[k] = hx[k - 1]; hy[k] = hy[k - 1]; }
        hx[0] = this.x[i]; hy[0] = this.y[i];
        const m = 120 * e.sf;
        if (this.x[i] < -m || this.x[i] > e.W + m || this.y[i] < -m || this.y[i] > e.H + m) this.spawn(e, i, false);
      }
      const hx = this.hx[i], hy = this.hy[i];
      // pita meruncing: ruas panjang ke ekor makin tipis & transparan
      for (let k = RibbonComets.LEN - 1; k >= 1; k--) {
        const f = 1 - k / RibbonComets.LEN;
        c.strokeStyle = col(e, i + (k > 14 ? 1 : 0), f * f * 0.9 * e.op);
        c.lineWidth = Math.max(0.6, e.s * 0.9 * f * e.follow);
        c.beginPath();
        c.moveTo(hx[k], hy[k]);
        c.lineTo(hx[k - 1], hy[k - 1]);
        c.stroke();
      }
      glow(e, this.x[i], this.y[i], e.s * 0.8 * e.follow, i, e.op);
    }
  }
}

/* ───────────────────────── 6. Matrix Glyph Rain ───────────────────────── */
class MatrixGlyphRain implements Mode {
  additive = false;
  private col = new Int16Array(0);
  private head = new Float32Array(0);
  private spd = new Float32Array(0);
  private len = new Uint8Array(0);
  private cell = 20;
  private rows = 0;
  private static CH = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ﾊﾋﾌﾍﾎ<>=+*';
  reset(e: Env) {
    this.cell = Math.max(14 * e.sf, e.s * 2.6);
    const cols = Math.max(4, Math.floor(e.W / this.cell));
    this.rows = Math.ceil(e.H / this.cell);
    const n = Math.min(Math.max(8, e.n), 140);
    this.col = new Int16Array(n);
    this.head = new Float32Array(n);
    this.spd = new Float32Array(n);
    this.len = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      this.col[i] = Math.floor((i / n) * cols + rnd(0, cols / n));
      this.spd[i] = rnd(0.12, 0.42);
      this.len[i] = Math.floor(rnd(7, 16));
      this.head[i] = rnd(-this.rows, this.rows);
    }
  }
  draw(e: Env) {
    const c = e.ctx;
    c.font = `${Math.round(this.cell * 0.82)}px "Cascadia Mono", Consolas, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const flicker = Math.floor(e.frame / 5);
    const CH = MatrixGlyphRain.CH;
    for (let i = 0; i < this.col.length; i++) {
      if (e.dt > 0) {
        this.head[i] += this.spd[i] * e.dt * (1 + e.level * 1.1);
        if (this.head[i] - this.len[i] > this.rows) {
          this.head[i] = -rnd(2, this.rows * 0.6);
          this.spd[i] = rnd(0.12, 0.42);
          this.len[i] = Math.floor(rnd(7, 16));
        }
      }
      const x = this.col[i] * this.cell + this.cell / 2;
      const hr = Math.floor(this.head[i]);
      for (let k = 0; k < this.len[i]; k++) {
        const row = hr - k;
        if (row < 0 || row > this.rows) continue;
        const f = 1 - k / this.len[i];
        const h = ((this.col[i] * 73856093) ^ (row * 19349663) ^ ((k === 0 ? flicker : (flicker >> 2)) * 83492791)) >>> 0;
        const ch = CH[h % CH.length];
        c.fillStyle = k === 0 ? `rgba(235,255,245,${A(e.op)})` : col(e, i, f * f * 0.95 * e.op);
        c.fillText(ch, x, row * this.cell + this.cell / 2);
      }
    }
  }
}

/* ───────────────────────── 7. Constellation Web ───────────────────────── */
class ConstellationWeb implements Mode {
  additive = true;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private ph = new Float32Array(0);
  reset(e: Env) {
    const n = Math.min(Math.max(12, e.n), 170);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = rnd(0, e.W);
      this.y[i] = rnd(0, e.H);
      const a = rnd(0, TAU);
      const sp = rnd(0.25, 0.9) * e.sf;
      this.vx[i] = Math.cos(a) * sp;
      this.vy[i] = Math.sin(a) * sp;
      this.ph[i] = rnd(0, TAU);
    }
  }
  draw(e: Env) {
    const c = e.ctx;
    const n = this.x.length;
    const link = e.H * 0.17 * (1 + e.bass * 0.45 + e.kick * 0.2);
    const link2 = link * link;
    if (e.dt > 0) {
      for (let i = 0; i < n; i++) {
        this.x[i] += this.vx[i] * e.dt * (1 + e.mid);
        this.y[i] += this.vy[i] * e.dt * (1 + e.mid);
        if (this.x[i] < 0 || this.x[i] > e.W) this.vx[i] *= -1;
        if (this.y[i] < 0 || this.y[i] > e.H) this.vy[i] *= -1;
      }
    }
    const paths = [new Path2D(), new Path2D(), new Path2D()];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = this.x[i] - this.x[j];
        const dy = this.y[i] - this.y[j];
        const d2 = dx * dx + dy * dy;
        if (d2 > link2) continue;
        const b = d2 < link2 * 0.2 ? 2 : d2 < link2 * 0.55 ? 1 : 0;
        paths[b].moveTo(this.x[i], this.y[i]);
        paths[b].lineTo(this.x[j], this.y[j]);
      }
    }
    c.lineWidth = Math.max(0.8, e.sf * (1 + e.treble));
    const alphas = [0.1, 0.22, 0.42];
    for (let b = 0; b < 3; b++) {
      c.strokeStyle = col(e, 0, alphas[b] * e.op);
      c.stroke(paths[b]);
    }
    for (let i = 0; i < n; i++) {
      const tw = 0.55 + 0.45 * Math.sin(e.tt * 2 + this.ph[i]);
      glow(e, this.x[i], this.y[i], e.s * 0.38 * (1 + e.kick * 0.9) * e.follow, i % 3 === 0 ? 1 : 2, (0.5 + tw * 0.5) * e.op);
    }
  }
}

/* ───────────────────────── 8. Spectrum Dust Columns ───────────────────────── */
class SpectrumDustColumns implements Mode {
  additive = true;
  private static COLS = 44;
  private amp = new Float32Array(SpectrumDustColumns.COLS);
  private col = new Uint8Array(0);
  private p = new Float32Array(0);
  private sp = new Float32Array(0);
  private jit = new Float32Array(0);
  reset(e: Env) {
    const n = Math.max(40, e.n * 2);
    this.col = new Uint8Array(n);
    this.p = new Float32Array(n);
    this.sp = new Float32Array(n);
    this.jit = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.col[i] = i % SpectrumDustColumns.COLS;
      this.p[i] = Math.random();
      this.sp[i] = rnd(0.006, 0.02);
      this.jit[i] = rnd(-1, 1);
    }
    this.amp.fill(0);
  }
  draw(e: Env) {
    const c = e.ctx;
    const COLS = SpectrumDustColumns.COLS;
    const baseY = e.H * 0.9;
    const slot = e.W / COLS;
    const au = e.audio;
    for (let k = 0; k < COLS; k++) {
      let v = 0.05 + 0.03 * Math.sin(e.tt * 1.6 + k * 0.5);
      if (au && au.length && e.moving) {
        const use = Math.floor(au.length * 0.7);
        const a = Math.floor(Math.pow(k / COLS, 1.5) * use);
        const b = Math.max(a + 1, Math.floor(Math.pow((k + 1) / COLS, 1.5) * use));
        let m = 0;
        for (let q = a; q < b; q++) if (au[q] > m) m = au[q];
        v = Math.max(v, (m / 255) * (0.8 + (k / COLS) * 0.6));
      }
      if (!e.moving) v = 0.04;
      this.amp[k] += (v - this.amp[k]) * (v > this.amp[k] ? 0.5 : 0.12);
    }
    // alas bercahaya tipis
    for (let k = 0; k < COLS; k++) {
      c.fillStyle = col(e, k * 0.12, (0.1 + this.amp[k] * 0.4) * e.op);
      c.fillRect(k * slot + slot * 0.2, baseY, slot * 0.6, Math.max(2, 3 * e.sf));
    }
    for (let i = 0; i < this.col.length; i++) {
      if (e.dt > 0) {
        this.p[i] += this.sp[i] * e.dt * (1 + e.level);
        if (this.p[i] > 1) { this.p[i] = 0; this.jit[i] = rnd(-1, 1); }
      }
      const k = this.col[i];
      const h = (this.amp[k] * 0.72 + 0.02) * e.H;
      const p = this.p[i];
      const x = (k + 0.5) * slot + this.jit[i] * slot * 0.38 + Math.sin(p * 9 + i) * slot * 0.12;
      const y = baseY - p * h;
      const a = (1 - p) * (0.35 + this.amp[k] * 0.9) * e.op;
      const r = Math.max(0.7, e.s * 0.32 * (1 - p * 0.7) * (1 + this.amp[k]) * e.follow);
      c.fillStyle = col(e, k * 0.12 + p, a);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
  }
}

/* ───────────────────────── 9. Flow Field Streams ───────────────────────── */
class FlowFieldStreams implements Mode {
  additive = true;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private age = new Float32Array(0);
  private life = new Float32Array(0);
  reset(e: Env) {
    const n = Math.max(30, e.n * 2);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
    for (let i = 0; i < n; i++) this.spawn(e, i, true);
  }
  private spawn(e: Env, i: number, initial: boolean) {
    this.x[i] = rnd(0, e.W);
    this.y[i] = rnd(0, e.H);
    this.life[i] = rnd(120, 300);
    this.age[i] = initial ? rnd(0, this.life[i]) : 0;
    this.vx[i] = 0; this.vy[i] = 0;
  }
  private angle(e: Env, x: number, y: number) {
    const u = x / e.W;
    const v = y / e.H;
    const t = e.tt;
    return (Math.sin(u * 5.2 + t * 0.35) + Math.cos(v * 4.4 - t * 0.28) + Math.sin((u + v) * 3.1 + t * 0.2)) * 1.25;
  }
  draw(e: Env) {
    const c = e.ctx;
    c.lineCap = 'round';
    for (let i = 0; i < this.x.length; i++) {
      if (e.dt > 0) {
        const a = this.angle(e, this.x[i], this.y[i]);
        const sp = (1.3 + e.level * 2.6) * e.sf * e.dt * 2;
        this.vx[i] += (Math.cos(a) * sp - this.vx[i]) * 0.2;
        this.vy[i] += (Math.sin(a) * sp - this.vy[i]) * 0.2;
        this.x[i] += this.vx[i];
        this.y[i] += this.vy[i];
        this.age[i] += e.dt;
        if (this.age[i] > this.life[i] || this.x[i] < -20 || this.x[i] > e.W + 20 || this.y[i] < -20 || this.y[i] > e.H + 20) {
          this.spawn(e, i, false);
          continue;
        }
      }
      const f = Math.sin(clamp(this.age[i] / this.life[i]) * Math.PI);
      const ang = Math.atan2(this.vy[i], this.vx[i]);
      c.strokeStyle = col(e, (ang / TAU + 1) * e.pal.length, f * 0.85 * e.op);
      c.lineWidth = Math.max(0.8, e.s * 0.28 * e.follow);
      c.beginPath();
      c.moveTo(this.x[i] - this.vx[i] * 7, this.y[i] - this.vy[i] * 7);
      c.lineTo(this.x[i], this.y[i]);
      c.stroke();
    }
  }
}

/* ───────────────────────── 10. Heart Ripple Pulse ───────────────────────── */
class HeartRipplePulse implements Mode {
  additive = true;
  private rings: { age: number; ci: number }[] = [];
  private cool = 0;
  private dots = 40;
  reset(e: Env) {
    this.rings = [{ age: 0, ci: 0 }];
    this.cool = 0;
    this.dots = Math.max(18, Math.min(110, Math.round(e.n * 0.5)));
  }
  draw(e: Env) {
    const c = e.ctx;
    const grow = 3.6 * e.sf;
    const maxAge = (Math.hypot(e.W, e.H) * 0.55) / grow;
    if (e.dt > 0) {
      this.cool -= e.dt;
      if ((e.beat || this.cool < -95) && this.rings.length < 6) {
        this.rings.push({ age: 0, ci: this.rings.length + Math.floor(rnd(0, 3)) });
        this.cool = 0;
      }
      for (const r of this.rings) r.age += e.dt * (1 + e.bass * 0.5);
      this.rings = this.rings.filter((r) => r.age < maxAge);
    }
    for (const r of this.rings) {
      const p = r.age / maxAge;
      const scale = (22 + r.age * grow * 1.0) / 17; // jari-jari hati ≈ 17 satuan
      const a = Math.pow(1 - p, 1.4) * e.op;
      for (let k = 0; k < this.dots; k++) {
        const th = (k / this.dots) * TAU;
        const hx = 16 * Math.pow(Math.sin(th), 3);
        const hy = -(13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th));
        const x = e.cx + hx * scale;
        const y = e.cy + hy * scale - 12 * scale * 0.2;
        const s = Math.max(0.7, e.s * (0.55 - p * 0.3) * e.follow);
        if (k % 4 === 0) glow(e, x, y, s, r.ci, a);
        else {
          c.fillStyle = col(e, r.ci + 1, a * 0.75);
          c.beginPath(); c.arc(x, y, s * 0.7, 0, TAU); c.fill();
        }
      }
    }
    // inti hati yang berdenyut
    const pulse = 1 + e.kick * 0.5 + e.bass * 0.25;
    const base = 1.1 * pulse;
    c.fillStyle = col(e, 0, 0.9 * e.op);
    c.beginPath();
    for (let k = 0; k <= 48; k++) {
      const th = (k / 48) * TAU;
      const hx = 16 * Math.pow(Math.sin(th), 3);
      const hy = -(13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th));
      const x = e.cx + hx * base * e.sf * 1.2;
      const y = e.cy + hy * base * e.sf * 1.2 - 2 * e.sf;
      if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath(); c.fill();
  }
}

/* ───────────────────────── 11. Pendulum Wave Balls ───────────────────────── */
class PendulumWaveBalls implements Mode {
  additive = false;
  private N = 24;
  reset(e: Env) {
    this.N = Math.max(10, Math.min(36, Math.round(e.n / 6)));
  }
  draw(e: Env) {
    const c = e.ctx;
    const N = this.N;
    const N0 = 15;
    const pivotY = e.H * 0.08;
    const Lmax = e.H * 0.6;
    const amp = 0.5 + e.bass * 0.22;
    c.lineCap = 'round';
    c.strokeStyle = `rgba(255,255,255,${A(0.2 * e.op)})`;
    c.lineWidth = Math.max(1, 2 * e.sf);
    c.beginPath();
    c.moveTo(e.W * 0.07, pivotY);
    c.lineTo(e.W * 0.93, pivotY);
    c.stroke();
    for (let i = 0; i < N; i++) {
      const px = e.W * 0.1 + (i / (N - 1)) * e.W * 0.8;
      const L = Lmax * Math.pow(N0 / (N0 + i), 2);
      const th = amp * Math.cos(TAU * ((N0 + i) / 30) * e.tt);
      const bx = px + Math.sin(th) * L;
      const by = pivotY + Math.cos(th) * L;
      c.strokeStyle = col(e, i, 0.28 * e.op);
      c.lineWidth = Math.max(0.8, e.sf);
      c.beginPath(); c.moveTo(px, pivotY); c.lineTo(bx, by); c.stroke();
      const r = Math.max(2, e.s * 1.25 * e.follow);
      const g = c.createRadialGradient(bx - r * 0.3, by - r * 0.3, r * 0.1, bx, by, r);
      g.addColorStop(0, `rgba(255,255,255,${A(0.95 * e.op)})`);
      g.addColorStop(0.35, col(e, i, 0.95 * e.op));
      g.addColorStop(1, col(e, i + 1, 0.85 * e.op));
      c.fillStyle = g;
      c.beginPath(); c.arc(bx, by, r, 0, TAU); c.fill();
    }
  }
}

/* ───────────────────────── 12. Bubble Pop Burst ───────────────────────── */
class BubblePopBurst implements Mode {
  additive = false;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private r = new Float32Array(0);
  private vy = new Float32Array(0);
  private ph = new Float32Array(0);
  private popY = new Float32Array(0);
  private ci = new Uint8Array(0);
  private pops: { x: number; y: number; r: number; age: number; ci: number }[] = [];
  reset(e: Env) {
    const n = e.n;
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.r = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.ph = new Float32Array(n);
    this.popY = new Float32Array(n);
    this.ci = new Uint8Array(n);
    this.pops = [];
    for (let i = 0; i < n; i++) this.spawn(e, i, true);
  }
  private spawn(e: Env, i: number, initial: boolean) {
    this.x[i] = rnd(0, e.W);
    this.y[i] = initial ? rnd(e.H * 0.2, e.H) : e.H + rnd(10, 90) * e.sf;
    this.r[i] = e.s * rnd(0.9, 2.6);
    this.vy[i] = rnd(0.6, 1.8) * e.sf;
    this.ph[i] = rnd(0, TAU);
    this.popY[i] = rnd(e.H * 0.08, e.H * 0.6);
    this.ci[i] = Math.floor(rnd(0, 4));
  }
  draw(e: Env) {
    const c = e.ctx;
    for (let i = 0; i < this.x.length; i++) {
      if (e.dt > 0) {
        this.y[i] -= this.vy[i] * e.dt * (1 + e.bass * 1.2 + e.kick * 0.6);
        this.x[i] += Math.sin(e.tt * 1.7 + this.ph[i]) * 0.55 * e.sf * e.dt;
        if (this.y[i] < this.popY[i]) {
          if (this.pops.length < 60) this.pops.push({ x: this.x[i], y: this.y[i], r: this.r[i], age: 0, ci: this.ci[i] });
          this.spawn(e, i, false);
          continue;
        }
      }
      const r = this.r[i] * e.follow;
      const x = this.x[i], y = this.y[i];
      c.fillStyle = col(e, this.ci[i], 0.09 * e.op);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.strokeStyle = col(e, this.ci[i], 0.75 * e.op);
      c.lineWidth = Math.max(1, r * 0.1);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
      c.strokeStyle = `rgba(255,255,255,${A(0.7 * e.op)})`;
      c.lineWidth = Math.max(1, r * 0.12);
      c.beginPath(); c.arc(x, y, r * 0.66, Math.PI * 1.15, Math.PI * 1.45); c.stroke();
    }
    // letupan: cincin melebar + tetesan memancar
    for (const p of this.pops) {
      if (e.dt > 0) p.age += e.dt;
      const f = p.age / 18;
      const a = (1 - f) * e.op;
      c.strokeStyle = col(e, p.ci, a * 0.8);
      c.lineWidth = Math.max(1, p.r * 0.08 * (1 - f));
      c.beginPath(); c.arc(p.x, p.y, p.r * (1 + f * 0.7), 0, TAU); c.stroke();
      c.strokeStyle = `rgba(255,255,255,${A(a)})`;
      c.lineWidth = Math.max(1, e.s * 0.25);
      c.beginPath();
      for (let k = 0; k < 7; k++) {
        const ang = (k / 7) * TAU + p.ci;
        const r0 = p.r * (1.1 + f * 1.1);
        const r1 = r0 + p.r * (0.35 - f * 0.2);
        c.moveTo(p.x + Math.cos(ang) * r0, p.y + Math.sin(ang) * r0);
        c.lineTo(p.x + Math.cos(ang) * r1, p.y + Math.sin(ang) * r1);
      }
      c.stroke();
    }
    if (e.dt > 0) this.pops = this.pops.filter((p) => p.age < 18);
  }
}

/* ───────────────────────── 13. Warp Starfield ───────────────────────── */
class WarpStarfield implements Mode {
  additive = true;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private z = new Float32Array(0);
  private ci = new Uint8Array(0);
  reset(e: Env) {
    const n = Math.max(30, e.n * 2);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.z = new Float32Array(n);
    this.ci = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.spawn(i, true);
  }
  private spawn(i: number, initial: boolean) {
    this.x[i] = rnd(-1, 1);
    this.y[i] = rnd(-1, 1);
    this.z[i] = initial ? rnd(0.05, 1) : rnd(0.8, 1);
    this.ci[i] = Math.floor(rnd(0, 4));
  }
  draw(e: Env) {
    const c = e.ctx;
    const fov = Math.max(e.W, e.H) * 0.085;
    const v = 0.0035 + e.bass * 0.011 + e.kick * 0.008;
    c.lineCap = 'round';
    for (let i = 0; i < this.x.length; i++) {
      if (e.dt > 0) this.z[i] -= v * e.dt;
      const z = this.z[i];
      const sx = e.cx + (this.x[i] * fov) / Math.max(0.001, z);
      const sy = e.cy + (this.y[i] * fov) / Math.max(0.001, z);
      if (z < 0.012 || sx < -40 || sx > e.W + 40 || sy < -40 || sy > e.H + 40) {
        this.spawn(i, false);
        continue;
      }
      const z2 = Math.min(1, z + v * 4.5);
      const px = e.cx + (this.x[i] * fov) / z2;
      const py = e.cy + (this.y[i] * fov) / z2;
      const near = 1 - z;
      c.strokeStyle = col(e, this.ci[i], Math.pow(near, 0.8) * e.op);
      c.lineWidth = Math.max(0.6, e.s * 0.3 * near * 2.2 * e.follow);
      c.beginPath(); c.moveTo(px, py); c.lineTo(sx, sy); c.stroke();
    }
  }
}

/* ───────────────────────── 14. DNA Helix Dust ───────────────────────── */
class DnaHelixDust implements Mode {
  additive = true;
  private scroll = 0;
  private per = 20;
  reset(e: Env) {
    this.per = Math.max(10, Math.min(110, Math.round(e.n / 2)));
    this.scroll = 0;
  }
  draw(e: Env) {
    const c = e.ctx;
    const dx = (e.W * 1.1) / this.per;
    if (e.dt > 0) this.scroll = (this.scroll + 1.1 * e.sf * e.dt * (1 + e.mid * 0.8)) % (dx * this.per);
    const amp = e.H * 0.17 * (1 + e.bass * 0.3 + e.kick * 0.1);
    for (let k = 0; k < this.per; k++) {
      const x = ((k * dx + this.scroll) % (dx * this.per)) - e.W * 0.05;
      const phi = x * 0.0095 + e.tt * 0.5;
      const sA = Math.sin(phi);
      const sB = Math.sin(phi + Math.PI);
      const yA = e.cy + sA * amp;
      const yB = e.cy + sB * amp;
      if (k % 3 === 0) {
        const g = c.createLinearGradient(x, yA, x, yB);
        g.addColorStop(0, col(e, 0, 0.35 * e.op));
        g.addColorStop(1, col(e, 1, 0.35 * e.op));
        c.strokeStyle = g;
        c.lineWidth = Math.max(1, e.sf * 1.4);
        c.beginPath(); c.moveTo(x, yA); c.lineTo(x, yB); c.stroke();
      }
      const dA = (Math.cos(phi) + 1) / 2;
      const dB = (Math.cos(phi + Math.PI) + 1) / 2;
      glow(e, x, yA, e.s * (0.45 + dA * 0.7) * e.follow, 0, (0.4 + dA * 0.6) * e.op);
      glow(e, x, yB, e.s * (0.45 + dB * 0.7) * e.follow, 1, (0.4 + dB * 0.6) * e.op);
    }
  }
}

/* ───────────────────────── 15. Tornado Funnel ───────────────────────── */
class TornadoFunnel implements Mode {
  additive = false;
  private h = new Float32Array(0);
  private a = new Float32Array(0);
  private w = new Float32Array(0);
  private sz = new Float32Array(0);
  reset(e: Env) {
    const n = Math.max(40, e.n * 2);
    this.h = new Float32Array(n);
    this.a = new Float32Array(n);
    this.w = new Float32Array(n);
    this.sz = new Float32Array(n);
    for (let i = 0; i < n; i++) this.spawn(i, true);
  }
  private spawn(i: number, initial: boolean) {
    this.h[i] = initial ? Math.random() : 0;
    this.a[i] = rnd(0, TAU);
    this.w[i] = rnd(0.03, 0.07);
    this.sz[i] = rnd(0.5, 1.5);
  }
  draw(e: Env) {
    const c = e.ctx;
    const baseY = e.H * 0.92;
    const topY = e.H * 0.1;
    const rTop = e.W * 0.2 * (1 + e.bass * 0.18);
    const rBot = e.W * 0.015;
    for (let i = 0; i < this.h.length; i++) {
      if (e.dt > 0) {
        this.h[i] += 0.0018 * e.dt * (1 + e.bass * 1.6 + this.sz[i] * 0.3);
        this.a[i] += this.w[i] * e.dt * (1.6 - this.h[i] * 0.9);
        if (this.h[i] > 1) this.spawn(i, false);
      }
      const h = this.h[i];
      const radius = rBot + Math.pow(h, 1.6) * rTop;
      const sway = Math.sin(e.tt * 0.8 + h * 3.2) * e.W * 0.035 * (0.3 + h);
      const x = e.cx + sway + Math.cos(this.a[i]) * radius;
      const y = baseY - h * (baseY - topY) + Math.sin(this.a[i]) * radius * 0.22;
      const front = (Math.sin(this.a[i]) + 1) / 2;
      const r = Math.max(0.7, e.s * 0.5 * this.sz[i] * (0.6 + front * 0.7) * (0.6 + h * 0.8) * e.follow);
      const a = (0.25 + front * 0.6) * Math.sin(Math.min(1, h * 1.1) * Math.PI * 0.95 + 0.15) * e.op;
      c.fillStyle = col(e, h * e.pal.length, a);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
    // debu di dasar tornado
    c.fillStyle = col(e, 0, 0.12 * e.op);
    c.beginPath();
    c.ellipse(e.cx, baseY + 4 * e.sf, e.W * 0.07 * (1 + e.bass * 0.4), e.H * 0.012, 0, 0, TAU);
    c.fill();
  }
}

/* ───────────────────────── 16. Halftone Ripple Grid ───────────────────────── */
class HalftoneRippleGrid implements Mode {
  additive = true;
  private ripples: { x: number; y: number; age: number }[] = [];
  reset() {
    this.ripples = [];
  }
  draw(e: Env) {
    const c = e.ctx;
    const cell = Math.max(18 * e.sf, Math.sqrt((e.W * e.H) / (Math.max(10, e.n) * 4)));
    const cols = Math.ceil(e.W / cell) + 1;
    const rows = Math.ceil(e.H / cell) + 1;
    if (e.dt > 0) {
      if (e.beat) this.ripples.push({ x: rnd(e.W * 0.15, e.W * 0.85), y: rnd(e.H * 0.15, e.H * 0.85), age: 0 });
      for (const r of this.ripples) r.age += e.dt;
      this.ripples = this.ripples.filter((r) => r.age < 120).slice(-4);
    }
    const ox = e.cx + Math.sin(e.tt * 0.37) * e.W * 0.28;
    const oy = e.cy + Math.cos(e.tt * 0.51) * e.H * 0.26;
    const lam = 90 * e.sf;
    const drive = 0.3 + e.level * 1.1;
    const maxR = cell * 0.46;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = i * cell;
        const y = j * cell;
        const d = Math.hypot(x - ox, y - oy);
        let v = (0.5 + 0.5 * Math.sin(d / lam * TAU - e.tt * 2.6)) * drive;
        for (const r of this.ripples) {
          const dd = Math.hypot(x - r.x, y - r.y) - r.age * 7 * e.sf;
          v += Math.exp(-(dd * dd) / (2 * (55 * e.sf) ** 2)) * (1 - r.age / 120);
        }
        v = clamp(v);
        if (v < 0.04) continue;
        const rad = Math.max(0.5, cell * 0.05 + maxR * Math.pow(v, 1.25) * e.follow);
        c.fillStyle = col(e, v * e.pal.length * 0.999, (0.22 + v * 0.78) * e.op);
        c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
      }
    }
  }
}

/* ───────────────────────── 17. Prism Shards ───────────────────────── */
class PrismShards implements Mode {
  additive = true;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private rot = new Float32Array(0);
  private vr = new Float32Array(0);
  private flip = new Float32Array(0);
  private vf = new Float32Array(0);
  private sz = new Float32Array(0);
  reset(e: Env) {
    const n = Math.min(Math.max(10, e.n), 140);
    const mk = () => new Float32Array(n);
    this.x = mk(); this.y = mk(); this.vx = mk(); this.vy = mk();
    this.rot = mk(); this.vr = mk(); this.flip = mk(); this.vf = mk(); this.sz = mk();
    for (let i = 0; i < n; i++) {
      this.x[i] = rnd(0, e.W);
      this.y[i] = rnd(0, e.H);
      const a = rnd(0, TAU);
      const sp = rnd(0.15, 0.6) * e.sf;
      this.vx[i] = Math.cos(a) * sp;
      this.vy[i] = Math.sin(a) * sp;
      this.rot[i] = rnd(0, TAU);
      this.vr[i] = rnd(-0.015, 0.015);
      this.flip[i] = rnd(0, TAU);
      this.vf[i] = rnd(0.01, 0.035);
      this.sz[i] = rnd(1.2, 3.2);
    }
  }
  draw(e: Env) {
    const c = e.ctx;
    const m = 60 * e.sf;
    c.lineJoin = 'round';
    for (let i = 0; i < this.x.length; i++) {
      if (e.dt > 0) {
        this.x[i] += this.vx[i] * e.dt;
        this.y[i] += this.vy[i] * e.dt;
        this.rot[i] += this.vr[i] * e.dt * (1 + e.mid);
        this.flip[i] += this.vf[i] * e.dt;
        if (this.x[i] < -m) this.x[i] = e.W + m; else if (this.x[i] > e.W + m) this.x[i] = -m;
        if (this.y[i] < -m) this.y[i] = e.H + m; else if (this.y[i] > e.H + m) this.y[i] = -m;
      }
      const s = e.s * this.sz[i] * 1.6 * (1 + e.kick * 0.5) * e.follow;
      const fl = Math.cos(this.flip[i]);
      const ci = Math.floor(e.frame / 50) + i;
      c.save();
      c.translate(this.x[i], this.y[i]);
      c.rotate(this.rot[i]);
      c.scale(Math.max(0.12, Math.abs(fl)), 1);
      c.beginPath();
      c.moveTo(0, -s);
      c.lineTo(s * 0.88, s * 0.62);
      c.lineTo(-s * 0.88, s * 0.62);
      c.closePath();
      c.fillStyle = col(e, ci, (0.14 + Math.abs(fl) * 0.22) * e.op);
      c.fill();
      c.strokeStyle = col(e, ci + 1, (0.5 + Math.abs(fl) * 0.4) * e.op);
      c.lineWidth = Math.max(1, e.sf * 1.5);
      c.stroke();
      c.restore();
    }
  }
}

/* ───────────────────────── 18. Hex Glow Cells ───────────────────────── */
class HexGlowCells implements Mode {
  additive = true;
  private g = new Float32Array(0);
  private cols = 0;
  private rows = 0;
  private R = 30;
  reset(e: Env) {
    const area = e.W * e.H;
    this.R = Math.max(e.s * 4.5, Math.sqrt(area / (1500 * 2.6)), 20 * e.sf);
    const w = Math.sqrt(3) * this.R;
    this.cols = Math.ceil(e.W / w) + 2;
    this.rows = Math.ceil(e.H / (this.R * 1.5)) + 2;
    this.g = new Float32Array(this.cols * this.rows);
  }
  private pos(i: number, j: number): [number, number] {
    const w = Math.sqrt(3) * this.R;
    return [i * w + (j % 2) * (w / 2) - w, j * this.R * 1.5 - this.R];
  }
  private hex(c: Ctx, x: number, y: number, r: number) {
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 6 + (k * Math.PI) / 3;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
  }
  draw(e: Env) {
    const c = e.ctx;
    const { cols, rows, g } = this;
    if (e.dt > 0) {
      for (let i = 0; i < g.length; i++) g[i] *= Math.pow(0.93, e.dt);
      const ign = Math.floor(e.treble * 5 + e.level * 2 + Math.random() * 1.4);
      for (let k = 0; k < ign; k++) g[Math.floor(Math.random() * g.length)] = Math.max(0.55, Math.random());
      if (e.beat) {
        const ci = Math.floor(rnd(2, cols - 2));
        const cj = Math.floor(rnd(2, rows - 2));
        for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
          const d = Math.hypot(i + (j % 2) * 0.5, j * 0.87);
          if (d > 3.2) continue;
          const ii = ci + i, jj = cj + j;
          if (ii < 0 || jj < 0 || ii >= cols || jj >= rows) continue;
          g[jj * cols + ii] = Math.max(g[jj * cols + ii], 1 - d * 0.22);
        }
      }
    }
    const inner = this.R * 0.94;
    c.lineWidth = Math.max(1, e.sf);
    c.strokeStyle = col(e, 0, 0.06 * e.op);
    c.beginPath();
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const [x, y] = this.pos(i, j);
      this.hex(c, x, y, inner);
    }
    c.stroke();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const v = g[j * cols + i];
        if (v < 0.03) continue;
        const [x, y] = this.pos(i, j);
        const ci = (i + j) % e.pal.length;
        c.beginPath();
        this.hex(c, x, y, inner * (0.55 + v * 0.45) * (1 + e.kick * 0.06));
        c.fillStyle = col(e, ci, v * 0.5 * e.op);
        c.fill();
        c.strokeStyle = col(e, ci + 1, v * 0.95 * e.op);
        c.lineWidth = Math.max(1, e.sf * 1.6);
        c.stroke();
      }
    }
  }
}

/* ───────────────────────── registry ───────────────────────── */

interface Def {
  palette: string[];
  make: () => Mode;
}

const DEFS: Record<string, Def> = {
  'Orbit Satellites': { palette: ['#38bdf8', '#a78bfa', '#f472b6', '#fde047'], make: () => new OrbitSatellites() },
  'Black Hole Spiral': { palette: ['#f97316', '#fbbf24', '#ef4444', '#a855f7'], make: () => new BlackHoleSpiral() },
  'Firework Bloom': { palette: ['#f43f5e', '#fbbf24', '#22d3ee', '#a3e635', '#e879f9'], make: () => new FireworkBloom() },
  'Lissajous Fireflies': { palette: ['#bef264', '#fde047', '#4ade80', '#fef9c3'], make: () => new LissajousFireflies() },
  'Ribbon Comets': { palette: ['#22d3ee', '#818cf8', '#f0abfc', '#e0f2fe'], make: () => new RibbonComets() },
  'Matrix Glyph Rain': { palette: ['#22ff88', '#00c46a', '#a7f3d0'], make: () => new MatrixGlyphRain() },
  'Constellation Web': { palette: ['#93c5fd', '#c4b5fd', '#f1f5f9'], make: () => new ConstellationWeb() },
  'Spectrum Dust Columns': { palette: ['#06b6d4', '#8b5cf6', '#f472b6'], make: () => new SpectrumDustColumns() },
  'Flow Field Streams': { palette: ['#2dd4bf', '#60a5fa', '#c084fc', '#f472b6'], make: () => new FlowFieldStreams() },
  'Heart Ripple Pulse': { palette: ['#fb7185', '#f43f5e', '#fda4af', '#fecdd3'], make: () => new HeartRipplePulse() },
  'Pendulum Wave Balls': { palette: ['#fbbf24', '#f97316', '#f43f5e', '#a855f7', '#38bdf8'], make: () => new PendulumWaveBalls() },
  'Bubble Pop Burst': { palette: ['#7dd3fc', '#a5f3fc', '#e0f2fe', '#f0abfc'], make: () => new BubblePopBurst() },
  'Warp Starfield': { palette: ['#ffffff', '#bae6fd', '#c7d2fe', '#fde68a'], make: () => new WarpStarfield() },
  'DNA Helix Dust': { palette: ['#22d3ee', '#f472b6'], make: () => new DnaHelixDust() },
  'Tornado Funnel': { palette: ['#94a3b8', '#cbd5e1', '#fbbf24', '#e2e8f0'], make: () => new TornadoFunnel() },
  'Halftone Ripple Grid': { palette: ['#f472b6', '#fb923c', '#fde047'], make: () => new HalftoneRippleGrid() },
  'Prism Shards': { palette: ['#f43f5e', '#fb923c', '#fde047', '#4ade80', '#38bdf8', '#a78bfa'], make: () => new PrismShards() },
  'Hex Glow Cells': { palette: ['#22d3ee', '#34d399', '#facc15'], make: () => new HexGlowCells() },
};

export const UNIQUE_PARTICLE_PRESETS: string[] = Object.keys(DEFS);

export function isUniqueParticlePreset(preset: string): boolean {
  return Object.prototype.hasOwnProperty.call(DEFS, preset);
}

const toRgb = (hex: string): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '255,255,255';
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};

export class UniqueParticleEngine {
  private mode: Mode | null = null;
  private key = '';
  private frame = 0;
  private tt = 0;
  private bass = 0;
  private mid = 0;
  private treble = 0;
  private level = 0;
  private kick = 0;
  private bassAvg = 0;
  private cool = 0;
  private env: Env | null = null;

  render(ctx: Ctx, config: ParticleConfig, W: number, H: number, beatFactor: number, isMoving: boolean, audio?: Uint8Array) {
    const def = DEFS[config.preset];
    if (!def) return;
    const sf = Math.min(W / 1920, H / 1080);
    const user = config.color && config.color.toLowerCase() !== '#ffffff' ? config.color : '';
    const palKey = `${config.preset}|${user}`;
    const key = `${palKey}|${W}x${H}|${config.count}|${config.size}`;

    const pal = (user ? [user, ...def.palette] : def.palette).map(toRgb);
    const e: Env = this.env ?? ({} as Env);
    this.env = e;
    e.ctx = ctx; e.W = W; e.H = H; e.sf = sf; e.cx = W / 2; e.cy = H / 2;
    e.n = Math.max(1, Math.floor(config.count || 100));
    e.s = Math.max(1, (config.size || 6) * sf);
    e.pal = pal;
    e.audio = audio;
    e.moving = isMoving;
    e.op = config.opacity ?? 0.8;

    // pita audio: bass / mid / treble (attack cepat, release lebih lambat)
    let b = 0, m = 0, t = 0;
    if (audio && audio.length && isMoving) {
      const len = audio.length;
      const be = Math.max(1, Math.floor(len * 0.12));
      const ts = Math.floor(len * 0.68);
      for (let i = 0; i < be; i++) b += audio[i];
      for (let i = be; i < ts; i++) m += audio[i];
      for (let i = ts; i < len; i++) t += audio[i];
      b = b / be / 255;
      m = m / Math.max(1, ts - be) / 255;
      t = t / Math.max(1, len - ts) / 255;
    }
    const k = (cur: number, v: number) => (v > cur ? cur + (v - cur) * 0.6 : cur + (v - cur) * 0.15);
    this.bass = k(this.bass, b);
    this.mid = k(this.mid, m);
    this.treble = k(this.treble, t);
    this.level = (this.bass * 1.3 + this.mid + this.treble * 0.7) / 3;
    const bassS = config.bassSensitivity ?? 1;
    const trebS = config.trebleSensitivity ?? 1;
    e.bass = clamp(this.bass * bassS);
    e.mid = this.mid;
    e.treble = clamp(this.treble * trebS);
    e.level = this.level;

    // deteksi beat dari lonjakan bass
    let beat = false;
    if (isMoving) {
      this.cool = Math.max(0, this.cool - 1);
      if (this.cool === 0 && e.bass > this.bassAvg * 1.3 + 0.06 && e.bass > 0.18) {
        beat = true;
        this.cool = 14;
      }
      this.bassAvg += (e.bass - this.bassAvg) * 0.04;
      this.kick = beat ? 1 : this.kick * 0.9;
    }
    e.beat = beat;
    e.kick = this.kick;
    e.follow = config.followBeat ? 1 + (beatFactor - 1) * (config.beatSensitivity ?? 1) * 0.6 : 1;

    const spd = config.speed ?? 1;
    if (isMoving) {
      this.frame++;
      this.tt += spd / 60;
    }
    e.dt = isMoving ? spd : 0;
    e.tt = this.tt;
    e.frame = this.frame;

    if (!this.mode || key !== this.key) {
      this.key = key;
      this.mode = def.make();
      this.mode.reset(e);
    }

    ctx.save();
    if (config.rainbow) ctx.filter = `hue-rotate(${(this.frame * 2) % 360}deg)`;
    if (this.mode.additive) ctx.globalCompositeOperation = 'lighter';
    this.mode.draw(e);
    ctx.restore();
  }
}
