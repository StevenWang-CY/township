/**
 * foley: what people do with their feet and hands.
 *
 * Each sound is built the way the real one is: a sole takes weight in a
 * dozen uneven cracks, a latch clicks and the door meets its frame, a ballot
 * slides through the slot and then drops. Nothing rings like an instrument.
 * Every recipe is asked for a few takes, so no two steps in a row are the
 * same step.
 */
import { crackle, db, filter, puff, range, release, wander, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";

export type Ground = "pavement" | "grass" | "wood" | "snow" | "leaves";
export type Foley =
  | `step-${Ground}` | "splash" | "door" | "page" | "pen" | "ballot" | "chair" | "news" | "card";

type Take = (out: Float32Array, rate: number, rng: Rng) => void;

/** What is struck decides the tone of everything that happens on it. */
const ground = (out: Float32Array, rate: number, low: number, high: number, ring: number): Float32Array =>
  filter(filter(out, rate, ["high", low, 0.7]), rate, ["low", high, ring]);

/** Make one part of a sound on its own tape, so it can have its own tone. */
const part = (out: Float32Array, gain: number, make: (tape: Float32Array) => Float32Array): void => {
  const tape = make(new Float32Array(out.length));
  for (let i = 0; i < out.length; i++) out[i] += tape[i] * gain;
};

/** Wood meeting wood: one clean blow with a little give after it. */
const knock = (tape: Float32Array, rate: number, rng: Rng, at: number, gain = 1): void =>
  crackle(tape, rate, rng, { at, length: 0.03, every: 0.004, ring: [0.006, 0.016], level: -12, rough: 3, fall: 130, gain });

/** Something light and soft coming to rest: it has no edge to it at all. */
const settle = (tape: Float32Array, rate: number, rng: Rng, at: number, gain = 1): void =>
  crackle(tape, rate, rng, { at, length: 0.05, every: 0.009, ring: [0.014, 0.028], level: -9, rough: 3, fall: 150, gain, soft: 0.011 });

/** A latch: two or three small bits of metal. */
const latch = (tape: Float32Array, rate: number, rng: Rng, at: number, gain = 1): void => {
  for (const [late, g] of [[0, 1], [range(rng, 0.012, 0.03), 0.6]]) crackle(tape, rate, rng, { at: at + late, length: 0.004, every: 0.003, ring: [0.0006, 0.0018], level: -6, rough: 5, fall: 500, gain: gain * g });
};

/** A sheet of paper moving: a hush whose loudness jumps from crease to
 *  crease, and here and there a corner snapping. */
const sheet = (tape: Float32Array, rate: number, rng: Rng, at: number, seconds: number, gain = 1): void => {
  const from = Math.round(at * rate);
  const n = Math.min(tape.length - from, Math.round(seconds * rate));
  const swing = wander(n, rate, 5.6, rng);
  const tear = wander(n, rate, 167, rng);
  let hold = 0;
  let crease = 1;
  for (let i = 0; i < n; i++) {
    if (--hold <= 0) {
      hold = Math.round(range(rng, 0.3, 1.8) * 0.0064 * rate);
      crease = db((rng() + rng() + rng() - 1.5) * 13);
    }
    const env = Math.pow(Math.sin((Math.PI * i) / n), 0.8);
    tape[from + i] += (rng() * 2 - 1) * env * crease * (0.3 + 0.7 * swing[i]) * (0.22 + 0.78 * tear[i]) * gain;
  }
  crackle(tape, rate, rng, { at, length: seconds * 0.8, every: 0.007, ring: [0.0005, 0.0022], level: -3, rough: 9, fall: 200, gain: 0.5 * gain });
};

/** Seconds of tape, loudness of the loudest moment (LUFS), and the take. */
const RECIPES: Record<Foley, readonly [seconds: number, lufs: number, take: Take]> = {
  "step-pavement": [0.55, -45, (out, rate, rng) => {
    crackle(out, rate, rng, { length: range(rng, 0.08, 0.12), every: 0.005, ring: [0.0034, 0.0055], level: -3.3, rough: 14, fall: 79 });
    ground(out, rate, 160, 1310 * range(rng, 0.88, 1.14), 1.67);
  }],
  "step-grass": [0.5, -47, (out, rate, rng) => {
    part(out, 1, (t) => {
      crackle(t, rate, rng, { length: range(rng, 0.11, 0.15), every: 0.00125, ring: [0.0028, 0.0036], level: -1, rough: 12, fall: 160 });
      return ground(t, rate, 360, 1220 * range(rng, 0.9, 1.1), 1.35);
    });
    part(out, 0.5, (t) => {
      settle(t, rate, rng, 0);
      return ground(t, rate, 60, 260, 1);
    });
  }],
  // Boards over a hollow: the same foot, a lower and rounder answer.
  "step-wood": [0.55, -45, (out, rate, rng) => {
    crackle(out, rate, rng, { length: range(rng, 0.08, 0.12), every: 0.007, ring: [0.005, 0.009], level: -6, rough: 12, fall: 95 });
    ground(out, rate, 105, 560 * range(rng, 0.88, 1.14), 2.6);
  }],
  // Snow gives way in a hundred small places at once, then holds.
  "step-snow": [0.5, -46, (out, rate, rng) => {
    part(out, 1, (t) => {
      crackle(t, rate, rng, { length: range(rng, 0.13, 0.18), every: 0.0019, ring: [0.002, 0.005], level: -6, rough: 13, fall: 125 });
      return ground(t, rate, 400, 2100 * range(rng, 0.9, 1.1), 0.9);
    });
    part(out, 1.4, (t) => {
      settle(t, rate, rng, 0);
      return ground(t, rate, 70, 280, 1);
    });
  }],
  "step-leaves": [0.6, -46, (out, rate, rng) => {
    const long = range(rng, 0.24, 0.34);
    part(out, 1, (t) => {
      sheet(t, rate, rng, 0, long);
      return ground(t, rate, 700, 4200 * range(rng, 0.9, 1.1), 0.7);
    });
    part(out, 0.6, (t) => {
      crackle(t, rate, rng, { length: long * 0.6, every: 0.004, ring: [0.0015, 0.005], level: -4, rough: 11, fall: 110 });
      return ground(t, rate, 380, 2400, 0.8);
    });
    part(out, 0.8, (t) => {
      settle(t, rate, rng, 0);
      return ground(t, rate, 70, 300, 1);
    });
  }],
  // Laid over a step when the street is wet.
  splash: [0.34, -50, (out, rate, rng) => {
    puff(out, rate, rng, { attack: 0.012, decay: 0.035, gain: 0.5, bands: [["band", 3000, 0.4], ["low", 6000, 0.5]], flutter: 140 });
    puff(out, rate, rng, { at: 0.1, attack: 0.02, decay: 0.045, gain: 0.4, bands: [["band", 2100, 0.45]], flutter: 110 });
  }],
  door: [0.95, -36, (out, rate, rng) => {
    const shut = range(rng, 0.42, 0.52);
    part(out, 1, (t) => {
      knock(t, rate, rng, shut);
      knock(t, rate, rng, shut + range(rng, 0.07, 0.11), 0.16);
      return ground(t, rate, 60, 420 * range(rng, 0.88, 1.12), 1.6);
    });
    part(out, 0.3, (t) => {
      latch(t, rate, rng, 0.01, 0.6);
      latch(t, rate, rng, shut + 0.02);
      return filter(filter(t, rate, ["band", 2100, 1.2]), rate, ["low", 5000, 0.6]);
    });
  }],
  page: [0.6, -40, (out, rate, rng) => {
    part(out, 1, (t) => {
      sheet(t, rate, rng, 0, range(rng, 0.3, 0.4));
      return ground(t, rate, 280, 9000, 0.6);
    });
    // It falls flat on the others.
    part(out, 0.5, (t) => {
      settle(t, rate, rng, range(rng, 0.3, 0.36));
      return ground(t, rate, 150, 700, 0.7);
    });
  }],
  // Quick strokes with hardly a lift between them; the paper is the sound.
  pen: [1.1, -43, (out, rate, rng) => {
    const tooth = wander(out.length, rate, 448, rng);
    for (let at = 0.01; at < 0.95;) {
      const long = 0.114 * range(rng, 0.5, 1.7);
      const gain = range(rng, 0.5, 1);
      const from = Math.round(at * rate);
      const n = Math.min(Math.round(long * rate), out.length - from);
      for (let i = 0; i < n; i++) {
        const env = Math.pow(Math.sin(Math.PI * Math.pow(i / n, 0.8)), 1.5);
        out[from + i] += (rng() * 2 - 1) * gain * env * (0.18 + 1.64 * tooth[from + i] * tooth[from + i]);
      }
      at += long + 0.019 * range(rng, 0.2, 2);
    }
    filter(out, rate, ["band", 3600, 1.1]);
  }],
  // The same for everyone who votes, whatever is written on it.
  ballot: [0.95, -36, (out, rate, rng) => {
    const drop = range(rng, 0.3, 0.36);
    part(out, 0.5, (t) => {
      sheet(t, rate, rng, 0, 0.22);
      return ground(t, rate, 400, 7000, 0.6);
    });
    // Paper landing on paper, in a box.
    part(out, 1, (t) => {
      settle(t, rate, rng, drop);
      return ground(t, rate, 85, 430 * range(rng, 0.92, 1.08), 1.8);
    });
    part(out, 0.3, (t) => {
      sheet(t, rate, rng, drop + 0.01, 0.1);
      return ground(t, rate, 400, 2600, 0.6);
    });
  }],
  chair: [0.7, -41, (out, rate, rng) => {
    // A leg sticks and slips across a floorboard, then finds its place.
    const rub = range(rng, 0.16, 0.26);
    part(out, 0.75, (t) => {
      crackle(t, rate, rng, { length: rub, every: 0.0085, ring: [0.0016, 0.005], level: -2, rough: 4, fall: 400 });
      return ground(t, rate, 190, 1300, 2.2);
    });
    part(out, 1, (t) => {
      knock(t, rate, rng, rub + 0.05);
      knock(t, rate, rng, rub + 0.05 + range(rng, 0.07, 0.11), 0.4);
      return ground(t, rate, 110, 620, 1.8);
    });
  }],
  // A paper lands on the step and is shaken open. No note in it: the news is
  // not good or bad until somebody reads it.
  news: [1.2, -37, (out, rate, rng) => {
    part(out, 1, (t) => {
      settle(t, rate, rng, 0);
      return ground(t, rate, 90, 620, 1);
    });
    part(out, 0.9, (t) => {
      sheet(t, rate, rng, 0.32, 0.2);
      sheet(t, rate, rng, range(rng, 0.54, 0.62), 0.34, 0.85);
      return ground(t, rate, 300, 8000, 0.6);
    });
  }],
  // A card laid on a table.
  card: [0.24, -47, (out, rate, rng) => {
    settle(out, rate, rng, 0);
    ground(out, rate, 170, 900, 0.7);
  }],
};

export const FOLEY = Object.keys(RECIPES) as Foley[];
/** Different recordings, so to speak, of each. */
export const TAKES = 5;

export function foley(name: Foley, rate: number, rng: Rng): Float32Array {
  const [seconds, lufs, take] = RECIPES[name];
  const out = new Float32Array(Math.round(seconds * rate));
  take(out, rate, rng);
  // Nothing here is ever crisp enough to turn a head.
  return levelled(release(filter(out, rate, ["low", 7000, 0.5]), rate, 0.03), rate, lufs);
}

