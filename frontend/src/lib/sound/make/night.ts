/**
 * night: the small voices after dark.
 *
 * In a New Jersey spring that is the peeper, a frog the size of a thumbnail:
 * one clear rising note, over and over, from every wet corner in town. In
 * summer it is crickets, and on a mild night in October the last of them.
 */
import { range, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";
import { CALL_LUFS } from "./birds.ts";

/** One peep near 2.8 kHz, rising a little. It is not a whistle: there is a
 *  purr in it and some breath, and without them it is a smoke alarm. */
export function peep(rate: number, rng: Rng): Float32Array {
  const n = Math.round(range(rng, 0.13, 0.175) * rate);
  const out = new Float32Array(n);
  const from = range(rng, 2710, 2790);
  const slide = range(rng, 70, 120);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    phase += (2 * Math.PI * (from + slide * u)) / rate;
    const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.95)), 0.88);
    const purr = 1 - 0.67 * (0.5 + 0.5 * Math.sin((2 * Math.PI * 139 * i) / rate));
    out[i] = (Math.sin(phase) + 0.055 * Math.sin(2 * phase) + 0.37 * (rng() - 0.5)) * env * purr;
  }
  return levelled(out, rate, CALL_LUFS);
}

/** One chirp: three or four strokes of a wing. */
export function chirp(rate: number, rng: Rng): Float32Array {
  const strokes = rng() < 0.6 ? 3 : 4;
  const beat = Math.round(0.031 * rate);
  const out = new Float32Array(strokes * beat + 64);
  const f = range(rng, 4250, 4550);
  for (let s = 0; s < strokes; s++) {
    const n = Math.round(0.018 * rate);
    for (let i = 0; i < n; i++) {
      const env = Math.sin(Math.PI * (i / n));
      out[s * beat + i] = Math.sin((2 * Math.PI * f * i) / rate) * env * env * (0.6 + 0.4 * (s / (strokes - 1)));
    }
  }
  return levelled(out, rate, CALL_LUFS);
}
