/**
 * meter: how loud something sounds, in LUFS (ITU-R BS.1770-4).
 *
 * Every sound is brought to a stated loudness as it is made, by the same
 * scale broadcasters use, so the mix is written in one unit and holds when a
 * recipe changes. One channel in; equal-power panning keeps the figure.
 */
import { scale } from "./dsp.ts";

/** The ear's weighting: a gentle lift above 2 kHz, a cut below 60 Hz. */
export function weighted(x: Float32Array, rate: number): Float64Array {
  const y = new Float64Array(x.length);
  const k1 = Math.tan(Math.PI * 1681.974450955533 / rate);
  const q1 = 0.7071752369554196;
  const vh = Math.pow(10, 3.999843853973347 / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const n1 = 1 / (1 + k1 / q1 + k1 * k1);
  const b0 = (vh + (vb * k1) / q1 + k1 * k1) * n1;
  const b1 = 2 * (k1 * k1 - vh) * n1;
  const b2 = (vh - (vb * k1) / q1 + k1 * k1) * n1;
  const a1 = 2 * (k1 * k1 - 1) * n1;
  const a2 = (1 - k1 / q1 + k1 * k1) * n1;
  const k2 = Math.tan(Math.PI * 38.13547087602444 / rate);
  const q2 = 0.5003270373238773;
  const n2 = 1 / (1 + k2 / q2 + k2 * k2);
  const c1 = 2 * (k2 * k2 - 1) * n2;
  const c2 = (1 - k2 / q2 + k2 * k2) * n2;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const s = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    const z = s - 2 * y1 + y2 - c1 * z1 - c2 * z2;
    x2 = x1; x1 = v; y2 = y1; y1 = s; z2 = z1; z1 = z;
    y[i] = z;
  }
  return y;
}

const toLufs = (power: number): number => -0.691 + 10 * Math.log10(power + 1e-20);

/** Mean power of overlapping 400 ms blocks. A shorter sound is one block. */
export function blocks(x: Float32Array, rate: number): number[] {
  const y = weighted(x, rate);
  const size = Math.round(rate * 0.4);
  const hop = Math.round(rate * 0.1);
  const out: number[] = [];
  for (let at = 0; at === 0 || at + size <= y.length; at += hop) {
    let sum = 0;
    for (let i = at; i < Math.min(y.length, at + size); i++) sum += y[i] * y[i];
    out.push(sum / size);
  }
  return out;
}

/** The loudest 400 ms: how loud a single sound is at its loudest. */
export const momentary = (x: Float32Array, rate: number): number => toLufs(Math.max(...blocks(x, rate)));

/** Loudness over the whole length, quiet stretches left out (gated). */
export function integrated(x: Float32Array, rate: number): number {
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  const loud = blocks(x, rate).filter((p) => toLufs(p) > -70);
  if (loud.length === 0) return -Infinity;
  const gate = toLufs(mean(loud)) - 10;
  return toLufs(mean(loud.filter((p) => toLufs(p) > gate)));
}

/** Bring a sound to a loudness: its loudest moment, or a loop's average. */
export function levelled(x: Float32Array, rate: number, lufs: number, by: "moment" | "whole" = "moment"): Float32Array {
  const now = by === "moment" ? momentary(x, rate) : integrated(x, rate);
  return Number.isFinite(now) ? scale(x, Math.pow(10, (lufs - now) / 20)) : x;
}
