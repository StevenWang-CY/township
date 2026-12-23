/**
 * birds: who is awake.
 *
 * A robin sings whistled phrases of two to four slurred notes ("cheer up,
 * cheerily"), with a breath between them. Each bird has nine or ten of its
 * own and shuffles them, so a town keeps its robins and never hears a song
 * twice. Sparrows chat in a hedge all day. Crows have one word and mean
 * different things by it.
 */
import { lerp, pick, range, release, wander, filter, white, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";

/** Loudness of one phrase or call, close to. */
export const CALL_LUFS = -30;

/** One slurred whistle: pitch at its start, middle and end. */
export interface Slur { from: number; by: number; to: number; ms: number; rest: number; gain: number; burr: number }
export type Phrase = readonly Slur[];

/** The strokes a robin's phrases are built from, as ratios of its pitch.
 *  Quick and wide: slower or narrower, and it is a person whistling. */
const STROKES = {
  cheer: { shape: [1.32, 1.1, 0.71], ms: 90, gain: 1 },
  up: { shape: [0.73, 0.92, 1.34], ms: 81, gain: 0.95 },
  ri: { shape: [0.98, 1.12, 1.02], ms: 45, gain: 0.72 },
  ly: { shape: [0.88, 1.27, 0.92], ms: 85, gain: 0.9 },
  oh: { shape: [1.2, 0.78, 1.03], ms: 98, gain: 0.85 },
} as const;
type Stroke = keyof typeof STROKES;

const WORDS: ReadonlyArray<readonly Stroke[]> = [
  ["cheer", "up"], ["cheer", "ri", "ly"], ["cheer", "oh"], ["ri", "up"], ["ly", "ri", "up"],
  ["oh", "up"], ["cheer", "ri", "up"], ["ri", "cheer", "ly"], ["up", "oh"], ["cheer", "ri", "ri", "ly"],
];

export const PHRASES = WORDS.length;

/** One robin's phrases. The words are common; the pitches are its own. */
export function repertoire(rng: Rng): Phrase[] {
  const voice = range(rng, 2210, 2490);
  return WORDS.map((word) => {
    const pitch = voice * range(rng, 0.9, 1.1);
    const reach = range(rng, 0.75, 1.2);
    return word.map((stroke): Slur => {
      const { shape, ms, gain } = STROKES[stroke];
      const at = (r: number) => pitch * (1 + (r - 1) * reach) * range(rng, 0.975, 1.025);
      return {
        from: at(shape[0]), by: at(shape[1]), to: at(shape[2]),
        ms: ms * range(rng, 0.8, 1.2), rest: range(rng, 10, 34), gain: gain * range(rng, 0.7, 1),
        // One note in three is rolled a little, deep in the throat.
        burr: rng() < 0.35 ? 0.04 : 0,
      };
    });
  });
}

/** A phrase as samples: one breath, the pitch gliding, no edge anywhere. */
export function whistle(phrase: Phrase, rate: number, rng: Rng): Float32Array {
  const total = phrase.reduce((s, n) => s + n.ms + n.rest, 0) / 1000 + 0.02;
  const out = new Float32Array(Math.round(total * rate));
  let at = 0;
  let phase = 0;
  for (const s of phrase) {
    const n = Math.round((s.ms / 1000) * rate);
    // The middle pitch is touched, not aimed at, so the curve is exact there.
    const c = 2 * s.by - (s.from + s.to) / 2;
    const start = rng() * 6;
    for (let i = 0; i < n && at + i < out.length; i++) {
      const u = i / n;
      const f = (1 - u) * (1 - u) * s.from + 2 * u * (1 - u) * c + u * u * s.to;
      const roll = Math.sin((2 * Math.PI * 80 * i) / rate + start);
      phase += (2 * Math.PI * f * (1 + s.burr * roll)) / rate;
      const env = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 1.1) * (1 - s.burr * (2 + 2 * roll));
      out[at + i] = (Math.sin(phase) + 0.045 * Math.sin(2 * phase) + 0.09 * (rng() - 0.5)) * env * s.gain;
    }
    at += n + Math.round((s.rest / 1000) * rate);
  }
  return levelled(out, rate, CALL_LUFS);
}

/** The order of phrases in one song: pairs and returns, never three alike. */
export function song(rng: Rng, words: number, length: number): number[] {
  const out: number[] = [];
  const themes = Array.from({ length: 4 }, () => Math.floor(rng() * words));
  while (out.length < length) {
    const last = out[out.length - 1];
    const before = out[out.length - 2];
    const next = last !== undefined && rng() < 0.28 && last !== before ? last : before !== undefined && rng() < 0.45 ? before : pick(rng, themes);
    if (next === last && next === before) continue;
    out.push(next);
  }
  return out;
}

/** A house sparrow in a hedge: one short, bent, slightly husky cheep. */
export function cheep(rate: number, rng: Rng): Float32Array {
  const n = Math.round(range(rng, 0.055, 0.1) * rate);
  const out = new Float32Array(n);
  const husk = filter(white(n, rng), rate, ["low", 900, 0.6]);
  const top = range(rng, 3500, 4100);
  const dip = top * range(rng, 0.7, 0.82);
  const end = top * range(rng, 0.84, 0.98);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const f = u < 0.55 ? lerp(top, dip, Math.sin((u / 0.55) * Math.PI * 0.5)) : lerp(dip, end, (u - 0.55) / 0.45);
    phase += (2 * Math.PI * f * (1 + 0.05 * husk[i])) / rate;
    out[i] = (Math.sin(phase) + 0.1 * Math.sin(2 * phase)) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.4);
  }
  return levelled(out, rate, CALL_LUFS);
}

/** One caw: a rough, arched note, as much breath in it as voice. */
export function caw(rate: number, rng: Rng): Float32Array {
  const n = Math.round(range(rng, 0.27, 0.38) * rate);
  const pitch = range(rng, 565, 635);
  const breath = white(n, rng);
  const rough = wander(n, rate, 123, rng);
  const throat = new Float32Array(n);
  let phase = 0;
  let beat = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const arch = u < 0.25 ? lerp(0.73, 1.03, Math.sqrt(u / 0.25)) : lerp(1.03, 0.675, (u - 0.25) / 0.75);
    phase += (pitch * arch * (1 + 0.106 * (rough[i] - 0.5))) / rate;
    beat += (58 * (1 + 0.7 * (rough[i] - 0.5))) / rate;
    const saw = 2 * (phase - Math.floor(phase)) - 1;
    const catching = 1 - 0.3 * (0.5 + 0.5 * Math.sin(2 * Math.PI * beat));
    const env = Math.min(1, i / (0.012 * rate)) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.3 + 0.7 * u)), 0.8);
    throat[i] = (saw * catching * 0.49 + breath[i] * 0.51) * env;
  }
  // The bill shapes it; next to nothing of the voice itself gets out.
  const out = new Float32Array(n + Math.round(0.03 * rate));
  for (const [freq, q, gain] of [[1530, 2.4, 1], [2040, 2.9, 1.13], [3160, 3.6, 0.22]] as const) {
    const part = filter(Float32Array.from(throat), rate, ["band", freq * range(rng, 0.96, 1.04), q]);
    for (let i = 0; i < n; i++) out[i] += part[i] * gain;
  }
  filter(filter(out, rate, ["high", 600, 0.7]), rate, ["low", 4100, 0.6]);
  return levelled(release(out, rate, 0.04), rate, CALL_LUFS);
}
