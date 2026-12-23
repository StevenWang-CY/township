/**
 * car: a sedan at walking-pace-plus. Tyres carry most of it; the engine is
 * only what is left when it waits at the light.
 */
import { filter, pink, seamless, wander, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";
import { CALL_LUFS } from "./birds.ts";

export function tyres(rate: number, rng: Rng): Float32Array {
  const overlap = Math.round(rate * 0.4);
  const n = Math.round(rate * 4.6) + overlap;
  const x = filter(filter(pink(n, rng), rate, ["band", 900, 0.35]), rate, ["low", 3400, 0.55]);
  const patch = wander(n, rate, 6, rng);
  for (let i = 0; i < n; i++) x[i] *= 0.8 + 0.2 * patch[i];
  return levelled(seamless(x, overlap), rate, CALL_LUFS, "whole");
}

/** A four-cylinder idle: soft uneven puffs, everything above them worn off. */
export function engine(rate: number, rng: Rng): Float32Array {
  const beat = 27;
  const beats = 76;
  const n = Math.round((beats / beat) * rate);
  const out = new Float32Array(n);
  const len = Math.round(rate * 0.045);
  for (let k = 0; k < beats; k++) {
    const start = Math.round(((k + (rng() - 0.5) * 0.22) / beat) * rate) + n;
    const gain = (k % 4 === 0 ? 1 : 0.7) * (0.7 + rng() * 0.6);
    for (let i = 0; i < len; i++) out[(start + i) % n] += gain * (rng() * 2 - 1) * Math.exp(-i / (0.009 * rate));
  }
  // Filtered twice round and the second round kept, so the seam has a past.
  const twice = new Float32Array(n * 2);
  twice.set(out);
  twice.set(out, n);
  filter(filter(twice, rate, ["low", 210, 0.9]), rate, ["high", 45, 0.7]);
  return levelled(twice.slice(n), rate, CALL_LUFS, "whole");
}
