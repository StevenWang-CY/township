/**
 * beds: what is always there. Air moving, traffic a mile off, leaves, rain,
 * a stream.
 *
 * Each is a tape of several seconds with nothing on it that would be missed
 * or recognised: it is played in pieces, cut anywhere. Every tape comes out at
 * BED_LUFS.
 */
import { filter, lerp, pink, range, release, scale, wander, white, type Rng } from "../dsp.ts";
import { levelled } from "../meter.ts";

/** Loudness every tape is made at. The mix takes it from there. */
export const BED_LUFS = -30;

const bed = (seconds: number, rate: number, make: (n: number) => Float32Array): Float32Array =>
  levelled(make(Math.round(seconds * rate)), rate, BED_LUFS, "whole");

/** Still air is never silent: a low breath, no hiss in it. */
export const breeze = (rate: number, rng: Rng): Float32Array => bed(8, rate, (n) => {
  const x = filter(filter(pink(n, rng), rate, ["low", 400, 0.55]), rate, ["high", 130, 0.6]);
  const sway = wander(n, rate, 0.7, rng);
  for (let i = 0; i < n; i++) x[i] *= 0.72 + 0.28 * sway[i];
  return x;
});

/** The same air in a hurry: brighter, and torn by corners and branches. */
export const gust = (rate: number, rng: Rng): Float32Array => bed(7.5, rate, (n) => {
  const x = filter(filter(pink(n, rng), rate, ["low", 880, 0.5]), rate, ["high", 170, 0.55]);
  const tear = wander(n, rate, 3.1, rng);
  for (let i = 0; i < n; i++) x[i] *= 0.55 + 0.45 * tear[i];
  return x;
});

/** A town at work, from a bench: engines a few streets away, and the tyres of
 *  the main road, which carry further. */
export const hum = (rate: number, rng: Rng): Float32Array => bed(8, rate, (n) => {
  const low = filter(filter(pink(n, rng), rate, ["low", 220, 0.6]), rate, ["high", 95, 0.65]);
  const road = filter(filter(pink(n, rng), rate, ["band", 620, 0.4]), rate, ["low", 1250, 0.55]);
  const pass = wander(n, rate, 0.4, rng);
  for (let i = 0; i < n; i++) low[i] += road[i] * (0.45 + 0.75 * pass[i] * pass[i]);
  return low;
});

/** One small damped ring added to a tape: a leaf, a drop, a bubble.
 *  `rise` bends it upward as it dies, the way a bubble does. */
function ping(out: Float32Array, rate: number, from: number, freq: number, decay: number, gain: number, rise = 0): void {
  const n = Math.min(out.length - from, Math.ceil(decay * rate * 6));
  const keep = Math.exp(-1 / (decay * rate));
  let phase = 0;
  let w = 2 * Math.PI * freq / rate;
  const bend = 1 + rise / (decay * rate);
  let env = gain;
  for (let i = 0; i < n; i++) {
    phase += w;
    w *= bend;
    out[from + i] += Math.sin(phase) * env * (i < 6 ? i / 6 : 1);
    env *= keep;
  }
}

/** Most things are small and a few are not. */
const rare = (rng: Rng, power: number): number => Math.pow(rng(), power);

/** Drops and dry leaves: short scraps of the same noise, dropped anywhere. */
function scatter(
  out: Float32Array, rate: number, rng: Rng, noise: Float32Array,
  s: { count: number; ring: readonly [number, number]; gain: number; power: number; where?: () => number },
): void {
  for (let k = 0; k < s.count; k++) {
    const at = Math.floor((s.where?.() ?? rng()) * out.length);
    const ring = s.ring[0] * Math.pow(s.ring[1] / s.ring[0], rng()) * rate;
    const n = Math.min(Math.ceil(ring * 5), out.length - at);
    const from = Math.floor(rng() * (noise.length - n));
    const gain = s.gain * rare(rng, s.power);
    const rise = Math.max(3, ring * 0.15);
    for (let i = 0; i < n; i++) out[at + i] += noise[from + i] * gain * (i < rise ? i / rise : Math.exp((rise - i) / ring));
  }
}

/** Two seconds of noise in one band, to cut scraps from. */
const scraps = (rate: number, rng: Rng, freq: number, q: number): Float32Array => filter(white(rate * 2, rng), rate, ["band", freq, q]);

/**
 * Leaves: a hush that is never still, torn at three speeds at once, slow as
 * the branch, quicker as the twig, quickest as the leaf. October's are drier,
 * and now and then one scurries along the kerb.
 */
export const leaves = (rate: number, rng: Rng, dry = false): Float32Array => {
  const seconds = 8;
  const n = Math.round(seconds * rate);
  const out = filter(filter(white(n, rng), rate, ["high", dry ? 1300 : 900, 0.5]), rate, ["low", dry ? 6000 : 5200, 0.5]);
  const [branch, twig, leaf] = [1.6, 7, dry ? 34 : 26].map((hz) => wander(n, rate, hz, rng));
  for (let i = 0; i < n; i++) out[i] *= (0.2 + 0.8 * branch[i]) * (0.35 + 0.65 * twig[i]) * (0.4 + 0.6 * leaf[i]);
  if (dry) {
    const crisp = scraps(rate, rng, 3000, 0.5);
    for (let k = 0; k < seconds * 1.6; k++) {
      const start = rng() * 0.94;
      const length = range(rng, 0.02, 0.06);
      const loud = range(rng, 0.4, 1.3);
      scatter(out, rate, rng, crisp, {
        count: Math.round(range(rng, 12, 40)), ring: [0.001, 0.006], gain: loud, power: 2.2, where: () => Math.min(0.999, start + rng() * length),
      });
    }
  }
  return levelled(out, rate, BED_LUFS, "whole");
};

/**
 * Rain, heard from under a roof: a soft field of it further off, a fine
 * patter everywhere, and the few big drops that land close.
 */
export const rain = (rate: number, rng: Rng): Float32Array => {
  const n = Math.round(9 * rate);
  const out = filter(filter(pink(n, rng), rate, ["high", 700, 0.5]), rate, ["low", 7000, 0.5]);
  for (let i = 0; i < n; i++) out[i] *= 0.3;
  scatter(out, rate, rng, scraps(rate, rng, 4000, 0.5), { count: 6300, ring: [0.0006, 0.003], gain: 0.5, power: 2 });
  scatter(out, rate, rng, scraps(rate, rng, 1700, 0.6), { count: 2500, ring: [0.001, 0.005], gain: 0.55, power: 2.4 });
  scatter(out, rate, rng, scraps(rate, rng, 520, 0.7), { count: 500, ring: [0.003, 0.012], gain: 1.2, power: 3 });
  return levelled(filter(out, rate, ["low", 8200, 0.5]), rate, BED_LUFS, "whole");
};

/** A drip from the gutter: one bubble closing. */
export const drip = (rate: number, rng: Rng): Float32Array => {
  const out = new Float32Array(Math.round(0.16 * rate));
  const f = range(rng, 720, 1250);
  ping(out, rate, 0, f * 2.4, 0.0012, 0.35);
  ping(out, rate, Math.round(rate * range(rng, 0.006, 0.014)), f, range(rng, 0.012, 0.022), 1, 0.16);
  return levelled(out, rate, -30);
};

/** Shallow water over stones: bubbles, large ones slow and small ones quick. */
export const water = (rate: number, rng: Rng): Float32Array => {
  const seconds = 9;
  const body = filter(pink(Math.round(seconds * rate), rng), rate, ["band", 620, 0.5]);
  const out = new Float32Array(body.length);
  const flow = wander(out.length, rate, 1.4, rng);
  for (let k = 0; k < seconds * 74; k++) {
    const u = Math.pow(rng(), 1.5);
    const at = Math.floor(rng() * out.length);
    const f = lerp(330, 1750, u);
    ping(out, rate, at, f, lerp(0.034, 0.008, u) * range(rng, 0.7, 1.3), (0.2 + 0.8 * flow[at]) * rare(rng, 2.4) * Math.pow(400 / f, 0.55), range(rng, 0.02, 0.2));
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i] * 0.4 + body[i] * 0.16;
  return levelled(filter(out, rate, ["low", 2600, 0.6]), rate, BED_LUFS, "whole");
};

/**
 * What the town gives back: trees and open air. No walls, so no slap: it
 * swells late, stays dark, and is gone in half a second. (A sharp early echo
 * makes everything outdoors sound like a firecracker.) Unit energy, so a send
 * is as loud as what is sent.
 */
export function outdoors(rate: number, rng: Rng): Float32Array {
  const out = white(Math.round(rate * 1), rng);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate - 0.02;
    out[i] *= t < 0 ? 0 : (1 - Math.exp(-t / 0.06)) * Math.exp(-t * 13.8);
  }
  filter(filter(out, rate, ["low", 2600, 0.5]), rate, ["high", 260, 0.6]);
  release(out, rate, 0.1);
  let energy = 0;
  for (let i = 0; i < out.length; i++) energy += out[i] * out[i];
  return scale(out, 1 / Math.sqrt(energy));
}
