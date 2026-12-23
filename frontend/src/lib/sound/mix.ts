/**
 * mix: what an hour sounds like, as numbers.
 *
 * Levels are loudness in LUFS, so the whole balance can be read here and
 * checked with a meter; what comes out is all of it nine louder (LIFT in
 * desk.ts). The bed as a whole sits near -41, and plays near -32: a town you
 * notice when it stops. `presence` runs from 0 to 1 and
 * follows the day; calls also come more often the more of it there is.
 * Pure module.
 */
import type { Season } from "../../game/seasonPalette";
import type { WeatherKind } from "../../types/messages";
import { clamp } from "./dsp.ts";

export type Layer =
  | "breeze" | "gust" | "leaves" | "hum" | "rain" | "water"
  | "robins" | "sparrows" | "crows" | "peepers" | "crickets" | "murmur" | "bell" | "train";
export type Mix = Record<Layer, number>;

/** Loudness at full presence: the average of a bed, or the loudest moment of
 *  one call from close by. */
export const LEVELS: Readonly<Record<Layer, number>> = {
  breeze: -47, gust: -43, leaves: -47, hum: -45, rain: -42, water: -42,
  robins: -38.5, sparrows: -39, crows: -36, peepers: -46.5, crickets: -45, murmur: -37, bell: -35, train: -40,
};

type Key = readonly [hour: number, presence: number];

const wrap = (h: number): number => ((h % 24) + 24) % 24;

/** Between keys everything eases. The day has no end: the last key runs on
 *  into the first, and a night may start before midnight and end after it. */
export function through(keys: readonly Key[], hour: number): number {
  let i = 0;
  for (let k = 1; k < keys.length; k++) if (wrap(hour - keys[k][0]) < wrap(hour - keys[i][0])) i = k;
  const [from, a] = keys[i];
  const [to, b] = keys[(i + 1) % keys.length];
  const u = wrap(hour - from) / (wrap(to - from) || 24);
  return a + (b - a) * u * u * (3 - 2 * u);
}

const NONE: readonly Key[] = [[0, 0]];
/** Up before the light, everywhere at once by six, a voice or two by lunch,
 *  and back for the last hour of sun. */
const SPRING_ROBINS: readonly Key[] = [[4.7, 0], [5.4, 0.7], [6, 1], [7.1, 0.86], [8.6, 0.56], [10.5, 0.36], [13, 0.24], [16.3, 0.34], [18, 0.62], [19.2, 0.66], [19.9, 0.2], [20.3, 0]];
const SUMMER_ROBINS: readonly Key[] = [[4.3, 0], [5, 0.8], [6.4, 0.7], [8, 0.36], [11, 0.12], [16, 0.14], [18.8, 0.46], [20.2, 0.5], [20.9, 0]];

const DAY: Readonly<Record<"breeze" | "leaves" | "hum" | "murmur" | "sparrows", readonly Key[]>> = {
  breeze: [[1, 0.62], [6, 0.66], [10, 0.86], [14, 1], [17, 0.92], [20, 0.68]],
  leaves: [[1, 0.4], [6, 0.45], [11, 0.9], [15, 1], [18, 0.8], [21, 0.45]],
  hum: [[3, 0.26], [5.5, 0.4], [7.6, 0.86], [10, 0.84], [12.5, 1], [15, 0.92], [17.5, 0.96], [19.5, 0.62], [22, 0.4]],
  // The hedge by the diner. Loudest over lunch, when there are crumbs.
  sparrows: [[5.9, 0], [7, 0.3], [9.5, 0.7], [12.5, 1], [15, 0.8], [17.5, 0.36], [18.7, 0]],
  murmur: [[1, 0], [7, 0], [8.5, 0.24], [12.3, 0.46], [14, 0.3], [17, 0.5], [18.4, 0.94], [20.2, 1], [21.6, 0.6], [23.2, 0.08]],
};

const YEAR: Readonly<Record<Season, { wind: number; leaves: number; murmur: number; robins: readonly Key[]; crows: readonly Key[]; peepers: readonly Key[]; crickets: readonly Key[] }>> = {
  spring: {
    wind: 1, leaves: 0.55, murmur: 1, robins: SPRING_ROBINS, crows: NONE, crickets: NONE,
    // The first few answer each other while there is still colour in the sky.
    peepers: [[18.4, 0], [19.1, 0.2], [19.9, 0.76], [21, 1], [23.5, 0.86], [2.5, 0.5], [4.8, 0.14], [5.6, 0]],
  },
  summer: {
    wind: 0.85, leaves: 1, murmur: 1, robins: SUMMER_ROBINS, crows: NONE, peepers: NONE,
    crickets: [[19.4, 0], [20.6, 0.8], [22, 1], [2, 0.8], [4.6, 0.3], [5.6, 0]],
  },
  autumn: {
    wind: 1.25, leaves: 1.4, murmur: 0.9, robins: NONE, peepers: NONE,
    // They pass over on the way to work and make a scene of coming home.
    crows: [[6.2, 0], [7.1, 0.8], [9, 0.5], [12.5, 0.36], [15.6, 0.5], [17.3, 1], [18.2, 0.5], [18.8, 0]],
    // The last one of the year, somewhere under a step.
    crickets: [[17.8, 0], [19, 0.2], [22, 0.2], [2, 0.1], [4, 0]],
  },
  winter: {
    wind: 1.15, leaves: 0.16, murmur: 0.45, robins: NONE, peepers: NONE, crickets: NONE,
    crows: [[6.8, 0], [7.8, 0.6], [12.5, 0.24], [16, 0.7], [17, 0.2], [17.5, 0]],
  },
};

interface Weather extends Partial<Record<"breeze" | "gust" | "leaves" | "hum" | "murmur" | "birds" | "night" | "rain", number>> {
  /** What the air lets through, Hz. */
  open: number;
}
const WEATHER: Readonly<Record<WeatherKind, Weather>> = {
  clear: { breeze: 0.86, gust: 0.7, open: 16000 },
  cloudy: { breeze: 1.1, gust: 1, birds: 0.86, night: 1.05, open: 14000 },
  rain: { breeze: 0.6, gust: 0.5, leaves: 0.3, hum: 0.4, murmur: 0.4, birds: 0.34, night: 0.9, rain: 1, open: 16000 },
  // Snow takes the top off everything, and most of the rest.
  snow: { breeze: 0.6, gust: 0.32, leaves: 0.2, hum: 0.5, murmur: 0.4, birds: 0.3, night: 0, open: 2100 },
  fog: { breeze: 0.42, gust: 0.12, leaves: 0.3, hum: 0.72, murmur: 0.8, birds: 0.7, night: 1, open: 3000 },
};

/** Everything that could be heard, and how much of it there is. Water, bell
 *  and train depend on the town as well; the callers see to that. */
export function mixFor(hour: number, season: Season, weather: WeatherKind): Mix {
  const year = YEAR[season] ?? YEAR.summer;
  const sky = WEATHER[weather] ?? WEATHER.clear;
  const birds = sky.birds ?? 1;
  const night = sky.night ?? 1;
  const wind = through(DAY.breeze, hour) * year.wind;
  return {
    breeze: wind * (sky.breeze ?? 1),
    gust: wind * (sky.gust ?? 1),
    leaves: through(DAY.leaves, hour) * year.leaves * (sky.leaves ?? 1),
    hum: through(DAY.hum, hour) * (sky.hum ?? 1),
    rain: sky.rain ?? 0,
    water: 1,
    robins: clamp(through(year.robins, hour) * birds),
    sparrows: through(DAY.sparrows, hour) * Math.sqrt(birds),
    crows: clamp(through(year.crows, hour) * birds),
    peepers: clamp(through(year.peepers, hour) * night),
    crickets: clamp(through(year.crickets, hour) * night),
    murmur: through(DAY.murmur, hour) * year.murmur * (sky.murmur ?? 1),
    bell: 1,
    train: 1,
  };
}

/** The low-pass the weather puts over the air, Hz. */
export const openness = (weather: WeatherKind): number => (WEATHER[weather] ?? WEATHER.clear).open;
/** Coming close to someone, the town steps back by this many dB. */
export const STEP_BACK = 3;
