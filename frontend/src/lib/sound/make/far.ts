/**
 * far: a church bell, and the train.
 *
 * Both are heard across town, so their edges are already worn off. Everything
 * in this town that holds a pitch shares one set of notes (see notes.ts); the
 * bell strikes its B and the horn's chord sits on the same one.
 */
import { crackle, filter, pink, puff, range, release, strike, wander, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";
import { CALL_LUFS } from "./birds.ts";

/** Strike note, B4. */
const B = 493.88;

/**
 * One stroke of a cast bell. Its partials are not a chord: an octave below,
 * a minor third, a fifth, and the octave the ear takes for the note. Each is
 * split in two by the casting, which is why a bell slowly beats.
 */
export function bell(rate: number, rng: Rng): Float32Array {
  const out = new Float32Array(Math.round(9 * rate));
  const partials: Array<[ratio: number, decay: number, gain: number, split: number]> = [
    [0.5, 2.1, 0.34, 0.18], [1, 1.25, 0.5, 0.35], [1.183, 1.15, 0.66, 0.6], [1.506, 0.8, 0.24, 0.8], [2, 1, 0.85, 1.1],
    [2.514, 0.62, 0.3, 1.3], [2.662, 0.55, 0.34, 1.5], [3.011, 0.52, 0.46, 1.7], [4.166, 0.36, 0.34, 2.1], [5.433, 0.24, 0.24, 2.6],
    [6.796, 0.16, 0.15, 3], [8.215, 0.11, 0.1, 3.4],
  ];
  for (const [ratio, decay, gain, split] of partials) {
    const f = B * ratio * range(rng, 0.999, 1.001);
    strike(out, rate, 0, gain, [[f, decay, 0.76], [f + split, decay * 0.92, 0.24]], 0.002);
  }
  puff(out, rate, rng, { attack: 0.001, decay: 0.014, gain: 0.5, bands: [["band", 2300, 0.6]] });
  return levelled(release(out, rate, 0.6), rate, CALL_LUFS);
}

/** Five chimes of an American commuter horn: a B with an added sixth, and
 *  none of them quite in tune. */
const CHIMES = [311.1, 370, 415.3, 493.9, 622.3];
/** How long the held note is; shorter blasts are cut from it. */
const HORN_SECONDS = 3;

/**
 * The horn, held. A diaphragm buzzes rather than sings, each chime wakes a
 * moment after the last and climbs to its pitch, and the air behind it is
 * never steady. Cleaner than that, and it is a church organ.
 */
export function horn(rate: number, rng: Rng): Float32Array {
  const n = Math.round(HORN_SECONDS * rate);
  const out = new Float32Array(n);
  for (const chime of CHIMES) {
    const late = range(rng, 0, 0.066);
    const gain = range(rng, 0.7, 1);
    const own = chime * range(rng, 0.988, 1.012);
    const flutter = wander(n, rate, 9.7, rng);
    const drift = wander(n, rate, 3, rng);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate - late;
      if (t < 0) continue;
      phase += (own * (1 - 0.026 * Math.exp(-t / 0.09)) * (1 + 0.004 * (drift[i] - 0.5))) / rate;
      if (phase >= 1) phase -= 1;
      const buzz = (2 * phase - 1) * 0.46 + (phase < 0.44 ? 0.49 : -0.38);
      out[i] += buzz * gain * (1 - Math.exp(-t / 0.05)) * (1 - 0.53 * flutter[i]);
    }
  }
  const air = pink(n, rng);
  for (let i = 0; i < n; i++) out[i] += air[i] * 0.29;
  filter(filter(out, rate, ["high", 418, 0.7]), rate, ["low", 2350, 0.6]);
  return levelled(release(out, rate, 0.2), rate, CALL_LUFS);
}

/** Seconds between wheels over a joint: two axles, the next truck, two more,
 *  and then the length of a car. */
const WHEELS = [0.15, 0.4, 0.15, 0.98];

/** The rest of the train: steel on steel, and every wheel over the joint. */
export function rolling(rate: number, rng: Rng): Float32Array {
  const seconds = 11;
  const n = Math.round(seconds * rate);
  const swell = (t: number) => Math.pow(Math.sin((Math.PI * t) / seconds), 2);
  const out = filter(filter(pink(n, rng), rate, ["high", 170, 0.6]), rate, ["low", 1500, 0.5]);
  const shake = wander(n, rate, 11, rng);
  for (let i = 0; i < n; i++) out[i] *= swell(i / rate) * (0.6 + 0.4 * shake[i]) * 0.5;
  const joints = new Float32Array(n);
  for (let at = 1.1, k = 0; at < seconds - 1.1; at += WHEELS[k++ % 4] * range(rng, 0.98, 1.02)) {
    crackle(joints, rate, rng, { at, length: 0.016, every: 0.004, ring: [0.006, 0.015], level: -8, rough: 4, fall: 160, gain: swell(at) * range(rng, 0.75, 1), soft: 0.002 });
  }
  filter(filter(joints, rate, ["high", 210, 0.8]), rate, ["low", 950, 1.4]);
  for (let i = 0; i < n; i++) out[i] += joints[i] * 2.2;
  return levelled(out, rate, CALL_LUFS);
}
