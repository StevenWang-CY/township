/**
 * dsp: the few tools every sound in town is made with.
 *
 * A puff of filtered noise, something struck, a tone that slides, a loop with
 * no seam. All of it is arithmetic on samples, so a sound can be made and
 * measured without a browser. Pure module.
 */
export type Rng = () => number;

export const db = (v: number): number => Math.pow(10, v / 20);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
export const range = (rng: Rng, a: number, b: number): number => a + (b - a) * rng();
export const pick = <T>(rng: Rng, from: readonly T[]): T => from[Math.floor(rng() * from.length)];

export type Band = readonly [kind: "low" | "high" | "band", freq: number, q: number];

/** Second-order filter, in place. Coefficients from the RBJ cookbook; the
 *  band-pass has unit gain at its centre. */
export function filter(x: Float32Array, rate: number, [kind, freq, q]: Band): Float32Array {
  const w = 2 * Math.PI * Math.min(freq, rate * 0.46) / rate;
  const c = Math.cos(w);
  const a = Math.sin(w) / (2 * q);
  const n = 1 / (1 + a);
  const b1 = (kind === "low" ? 1 - c : kind === "high" ? -(1 + c) : 0) * n;
  const b0 = kind === "band" ? a * n : Math.abs(b1) / 2;
  const b2 = kind === "band" ? -b0 : b0;
  const a1 = -2 * c * n;
  const a2 = (1 - a) * n;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

export function white(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** Noise with equal power per octave (Kellet's filter), near unit variance. */
export function pink(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0;
  for (let i = -4000; i < n; i++) {
    const x = rng() * 2 - 1;
    a = 0.99886 * a + x * 0.0555179;
    b = 0.99332 * b + x * 0.0750759;
    c = 0.969 * c + x * 0.153852;
    d = 0.8665 * d + x * 0.3104856;
    e = 0.55 * e + x * 0.5329522;
    f = -0.7616 * f - x * 0.016898;
    if (i >= 0) out[i] = (a + b + c + d + e + f + g + x * 0.5362) * 0.4;
    g = x * 0.115926;
  }
  return out;
}

/** Fold the last `overlap` samples into the first, so the end runs into the
 *  beginning. Returns a shorter array. */
export function seamless(x: Float32Array, overlap: number): Float32Array {
  const n = x.length - overlap;
  const out = x.slice(0, n);
  for (let i = 0; i < overlap; i++) {
    const t = ((i + 0.5) / overlap) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(t) + x[n + i] * Math.cos(t);
  }
  return out;
}

/** A slow wandering line between 0 and 1, a new thought every `1/hz` s. */
export function wander(n: number, rate: number, hz: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  const step = Math.max(1, rate / hz);
  let from = rng(), to = rng(), at = 0;
  for (let i = 0; i < n; i++) {
    if (++at >= step) { at = 0; from = to; to = rng(); }
    const t = at / step;
    out[i] = from + (to - from) * t * t * (3 - 2 * t);
  }
  return out;
}

export interface Puff {
  /** Seconds. `decay` is the time to fall to a third. */
  at?: number;
  attack: number;
  decay: number;
  gain: number;
  bands: readonly Band[];
  /** Tear the sound this many times a second: paper, leaves, grit. */
  flutter?: number;
}

/** A puff of filtered noise, added to `out`. */
export function puff(out: Float32Array, rate: number, rng: Rng, p: Puff): void {
  const from = Math.round((p.at ?? 0) * rate);
  const rise = Math.max(1, p.attack * rate);
  const fall = p.decay * rate;
  const n = Math.min(out.length - from, Math.ceil(rise + fall * 6.5));
  if (n <= 0) return;
  const x = white(n, rng);
  for (const band of p.bands) filter(x, rate, band);
  const torn = p.flutter ? wander(n, rate, p.flutter, rng) : null;
  for (let i = 0; i < n; i++) {
    let env = i < rise ? Math.sin((i / rise) * Math.PI * 0.5) : Math.exp((rise - i) / fall);
    if (torn) env *= torn[i] * torn[i] * 2;
    out[from + i] += x[i] * env * p.gain;
  }
}

export interface Crackle {
  /** Seconds: where it begins, how long it holds, and the usual wait between
   *  one crack and the next. */
  at?: number;
  length: number;
  every: number;
  /** How long a crack lasts, shortest and longest. */
  ring: readonly [number, number];
  /** Loudness after the first crack, dB, and how unevenly it varies. */
  level: number;
  rough: number;
  /** dB lost per second once it lets go. */
  fall: number;
  gain?: number;
  /** Seconds each crack takes to arrive. Something soft lands slowly. */
  soft?: number;
}

/**
 * Something giving way under a load: a few loud cracks among many faint
 * ones, never in the same places twice. Every crack is raw noise; put the
 * whole buffer through one filter afterwards, because it is one piece of
 * ground (or one door, or one sheet of paper) that rings, not each crack.
 */
export function crackle(out: Float32Array, rate: number, rng: Rng, c: Crackle): void {
  const start = c.at ?? 0;
  const end = out.length / rate;
  const rise = Math.max(1, (c.soft ?? 0) * rate);
  const crack = (at: number, loud: number) => {
    const from = Math.round(at * rate);
    const ring = range(rng, c.ring[0], c.ring[1]) * rate;
    const n = Math.min(out.length - from, Math.round(rise + ring * 6));
    const gain = db(loud) * (c.gain ?? 1);
    for (let i = 0; i < n; i++) out[from + i] += (rng() * 2 - 1) * gain * (i < rise ? i / rise : Math.exp((rise - i) / ring));
  };
  // Four dice are as good as a bell curve.
  const uneven = () => (rng() + rng() + rng() + rng() - 2) * 1.73 * c.rough;
  crack(start, 0);
  for (let t = range(rng, 0.004, 0.014); t < c.length; t += c.every * range(rng, 0.3, 1.9)) crack(start + t, c.level + uneven());
  for (let t = c.length; start + t < end; t += c.every * range(rng, 0.8, 4)) {
    const level = c.level - 6 - (t - c.length) * c.fall;
    if (level < -60) return;
    crack(start + t, level + 1.2 * uneven());
  }
}

/** Frequency, time to fall to a third (s), loudness. */
export type Mode = readonly [freq: number, decay: number, gain: number];

/** Something solid struck once: each mode rings and dies on its own. */
export function strike(
  out: Float32Array, rate: number, at: number, gain: number, modes: readonly Mode[], attack = 0.0008,
): void {
  const from = Math.round(at * rate);
  const rise = Math.max(1, attack * rate);
  for (const [freq, decay, level] of modes) {
    if (freq > rate * 0.45) continue;
    const keep = Math.exp(-1 / (decay * rate));
    const w = 2 * Math.PI * freq / rate;
    const c = Math.cos(w) * keep;
    const s = Math.sin(w) * keep;
    const n = Math.min(out.length - from, Math.ceil(decay * rate * 7));
    let re = 1, im = 0;
    for (let i = 0; i < n; i++) {
      out[from + i] += im * gain * level * (i < rise ? i / rise : 1);
      const next = re * c - im * s;
      im = re * s + im * c;
      re = next;
    }
  }
}

/** Ease the last few milliseconds to nothing, so nothing ends with a click. */
export function release(x: Float32Array, rate: number, seconds: number): Float32Array {
  const n = Math.min(x.length, Math.round(seconds * rate));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= Math.sin((i / n) * Math.PI * 0.5);
  return x;
}

export function scale(x: Float32Array, gain: number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] *= gain;
  return x;
}
