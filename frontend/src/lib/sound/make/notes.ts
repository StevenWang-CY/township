/**
 * notes: the only two musical ideas in town.
 *
 * A mind changes: three soft notes on a wooden bar, out and back home. A day
 * turns: one quiet chord, rolled. Every pitch comes from B, C♯, E and F♯, so
 * nothing is ever major or minor: the sound never congratulates and never
 * mourns. The phrase is one constant with nowhere to put an option. Whoever
 * is chosen, and whoever is left, it is the same three notes.
 */
import { puff, release, strike, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";
import { CALL_LUFS } from "./birds.ts";

export interface Note { at: number; freq: number; gain: number }

const NOTE = { B2: 123.47, E3: 164.81, "F#3": 185, B3: 246.94, "C#4": 277.18, E4: 329.63, "F#4": 369.99, B4: 493.88, "C#5": 554.37 } as const;

/** Away, further, and home. The last one takes its time. */
export const MIND: readonly Note[] = [
  { at: 0, freq: NOTE["F#4"], gain: 0.78 },
  { at: 0.23, freq: NOTE["C#5"], gain: 0.86 },
  { at: 0.53, freq: NOTE.B4, gain: 0.8 },
];

/** Four ways to stack the same open chord, one a day in turn. */
const chord = (...freqs: number[]): readonly Note[] => freqs.map((freq, i) => ({ at: i * 0.082 + i * i * 0.006, freq, gain: 0.56 + 0.04 * i }));
export const DAYS: ReadonlyArray<readonly Note[]> = [
  chord(NOTE.B2, NOTE["F#3"], NOTE["C#4"], NOTE["F#4"]),
  chord(NOTE.E3, NOTE.B3, NOTE["C#4"], NOTE["F#4"]),
  chord(NOTE["F#3"], NOTE.B3, NOTE.E4, NOTE["F#4"]),
  chord(NOTE.B2, NOTE.E3, NOTE.B3, NOTE["C#4"]),
];

/** A rosewood bar over a tube, struck with something wrapped in yarn. */
export function bar(freq: number, rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.round(3 * rate));
  const long = 0.52 * Math.pow(370 / freq, 0.5);
  const low = freq < 220 ? 1.9 : 1;
  strike(out, rate, 0, 0.8, [[freq, long * 0.55, 1], [freq * 4, 0.1, 0.1 * low], [freq * 9.9, 0.018, 0.022]], 0.0045);
  strike(out, rate, 0, 0.36, [[freq * 1.0011, long * 1.15, 1]], 0.05);
  puff(out, rate, rng, { attack: 0.002, decay: 0.008, gain: 0.05, bands: [["low", 700, 0.6]] });
  return levelled(release(out, rate, 0.4), rate, CALL_LUFS);
}
