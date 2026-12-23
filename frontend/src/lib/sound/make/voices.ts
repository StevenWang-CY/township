/**
 * voices: people talking where you cannot make out the words.
 *
 * On a porch across the street, or behind a lit window. A small vocal tract
 * says syllables that belong to no language: a consonant (a stop, a hiss, a
 * hum), then a vowel, some of them leaned on, with the pitch falling as the
 * breath runs out. The wall between us takes the rest. The voices are drawn
 * from a hat: they are nobody on screen and say nothing about anyone who is.
 */
import { clamp, filter, pick, range, release, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";
import { CALL_LUFS } from "./birds.ts";

/** Speaking pitches, Hz. Which one somebody gets is chance. */
export const PITCHES = [98, 111, 124, 139, 166, 187, 208];

/** First and second resonance of a handful of vowels, Hz. */
const VOWELS: ReadonlyArray<readonly [number, number]> = [
  [500, 1450], [720, 1180], [310, 2150], [370, 950], [500, 900], [580, 1750], [430, 1950], [650, 1500],
];

/** A moment of speech: how much throat, how much air, and where the mouth is. */
interface Moment { ms: number; voice: number; air: number; f1: number; f2: number; lift: number }

function consonant(rng: Rng, vowel: readonly [number, number]): Moment[] {
  const kind = rng();
  const [f1, f2] = [280, (vowel[1] + range(rng, 1000, 1900)) / 2];
  // A stop: the mouth closes, then lets go. A hiss. Or a hum that never stops.
  if (kind < 0.42) {
    const voiced = rng() < 0.5;
    return [{ ms: range(rng, 38, 72), voice: voiced ? 0.14 : 0, air: 0, f1, f2, lift: 0 }, { ms: range(rng, 10, voiced ? 14 : 34), voice: voiced ? 0.4 : 0.05, air: 0.42, f1: 400, f2, lift: 0 }];
  }
  if (kind < 0.66) return [{ ms: range(rng, 55, 105), voice: rng() < 0.3 ? 0.25 : 0, air: range(rng, 0.35, 0.7), f1, f2, lift: 0 }];
  return [{ ms: range(rng, 45, 80), voice: 0.42, air: 0.02, f1, f2: range(rng, 950, 1500), lift: 0 }];
}

function sentence(rng: Rng): Moment[] {
  const out: Moment[] = [];
  const beats = Math.floor(range(rng, 4, 13));
  for (let b = 0; b < beats; b++) {
    const stressed = rng() < 0.36;
    const vowel = stressed ? pick(rng, VOWELS) : ([range(rng, 420, 560), range(rng, 1250, 1650)] as const);
    if (rng() < 0.88) out.push(...consonant(rng, vowel));
    const glide = range(rng, 0.88, 1.12);
    const ms = stressed ? range(rng, 76, 140) : range(rng, 34, 70);
    const voice = stressed ? 1 : range(rng, 0.5, 0.78);
    const lift = stressed ? range(rng, 0.13, 0.48) : range(rng, -0.1, 0.08);
    out.push({ ms: ms / 2, voice, air: 0.04, f1: vowel[0], f2: vowel[1], lift }, { ms: ms / 2, voice: voice * 0.8, air: 0.04, f1: vowel[0] * 0.94, f2: vowel[1] * glide, lift: lift * 0.5 });
    // A breath, or a second thought.
    if (rng() < 0.09) out.push({ ms: range(rng, 110, 260), voice: 0, air: 0, f1: 500, f2: 1400, lift: 0 });
  }
  return out;
}

/** Two-pole resonance whose centre can move while it rings. */
class Ring {
  private a = 0;
  private b = 0;
  private c1 = 0;
  private c2 = 0;
  private g = 1;
  private readonly rate: number;
  private readonly width: number;
  constructor(rate: number, width: number) { this.rate = rate; this.width = width; }
  tune(freq: number): void {
    const r = Math.exp((-Math.PI * this.width) / this.rate);
    this.c1 = 2 * r * Math.cos((2 * Math.PI * freq) / this.rate);
    this.c2 = -r * r;
    this.g = 1 - this.c1 - this.c2;
  }
  step(x: number): number {
    const y = this.g * x + this.c1 * this.a + this.c2 * this.b;
    this.b = this.a;
    this.a = y;
    return y;
  }
}

/** A sentence's worth of murmur. */
export function murmur(rate: number, rng: Rng, pitch = pick(rng, PITCHES)): Float32Array {
  const moments = sentence(rng);
  const seconds = moments.reduce((s, m) => s + m.ms, 0) / 1000 + 0.06;
  const n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  const asks = rng() < 0.25;
  // A taller head rings lower.
  const size = clamp(0.92 + (pitch - 98) / 700, 0.9, 1.1);
  const mouth = [new Ring(rate, 90), new Ring(rate, 110), new Ring(rate, 170), new Ring(rate, 260)];
  const ease = (ms: number) => 1 - Math.exp(-1000 / (ms * rate));
  const [quick, slow, drawl] = [ease(7), ease(16), ease(45)];
  let k = 0, ends = moments[0].ms / 1000;
  let voice = 0, air = 0, f1 = 500, f2 = 1400, lift = 0;
  let phase = 0, open = 0, pushed = 0, wobble = 0, strength = 1, hiss = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    while (t >= ends && k < moments.length - 1) ends += moments[++k].ms / 1000;
    const m = moments[k];
    const over = t >= ends;
    voice += ((over ? 0 : m.voice) - voice) * quick;
    air += ((over ? 0 : m.air) - air) * quick;
    f1 += (m.f1 - f1) * slow;
    f2 += (m.f2 - f2) * slow;
    lift += (m.lift - lift) * drawl;
    if (i % 32 === 0) {
      mouth[0].tune(f1 * size);
      mouth[1].tune(f2 * size);
      mouth[2].tune((2450 + (f2 - 1400) * 0.25) * size);
      mouth[3].tune(3500 * size);
    }
    const along = t / seconds;
    const fall = 1.12 - 0.26 * along + (asks ? 0.4 * Math.pow(along, 7) : 0);
    phase += (pitch * fall * (1 + lift) * (1 + wobble)) / rate;
    if (phase >= 1) {
      phase -= 1;
      // No two openings of a throat are the same length or strength.
      wobble = (rng() - 0.5) * 0.06;
      strength = 0.75 + rng() * 0.5;
    }
    const flow = phase < 0.42 ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / 0.42) : phase < 0.62 ? Math.cos((Math.PI * (phase - 0.42)) / 0.4) : 0;
    // Out in the air a voice is brighter than it is in the throat.
    const puff = (flow - open) * strength * rate * 0.0011;
    const push = puff - 0.7 * pushed;
    pushed = puff;
    open = flow;
    const noise = rng() * 2 - 1;
    const breath = noise * (0.1 + 0.2 * flow) * voice;
    let x = push * voice + breath + noise * air * 0.35;
    for (const ring of mouth) x = ring.step(x);
    // Teeth do not go through the mouth's resonances.
    const edge = noise - hiss;
    hiss = noise;
    out[i] = x + edge * air * 0.035;
  }
  // The wall between us.
  filter(filter(out, rate, ["low", 2400, 0.5]), rate, ["high", 260, 0.6]);
  return levelled(release(out, rate, 0.04), rate, CALL_LUFS);
}
