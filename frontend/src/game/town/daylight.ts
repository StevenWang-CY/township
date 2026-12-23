/**
 * daylight — the arc of a day, as numbers.
 *
 * Light is a colour per channel where 1 is plain daylight: night is about a
 * third of it and leans blue, golden hour is a little more than all of it.
 * `lamps` is how far the town's own lights have come up. The sun also casts:
 * shadows swing from west to east and lie long at both ends of the day.
 *
 * Pure module: the scene samples it, tests walk it hour by hour.
 */
import type { WeatherKind } from "../../types/messages";

export type Rgb = readonly [r: number, g: number, b: number];

export interface Daylight {
  /** Colour of the light on everything, 1 = daylight. */
  ambient: Rgb;
  /** 0 by day, 1 when every lamp and window is lit. */
  lamps: number;
  /** Darkness of cast shadows, 0..1. */
  shadow: number;
}

export interface SunCast {
  /** Horizontal reach of a shadow per px of height (negative is west). */
  skew: number;
  /** How far up the ground it lies per px of height. */
  length: number;
}

interface Key extends Daylight { at: number }

/** The town's day. Between keys everything eases, so no hour ever pops. */
const KEYS: readonly Key[] = [
  { at: 0, ambient: [0.36, 0.42, 0.65], lamps: 1, shadow: 0 },
  { at: 4.75, ambient: [0.38, 0.44, 0.66], lamps: 1, shadow: 0 },
  { at: 5.75, ambient: [0.6, 0.6, 0.78], lamps: 0.72, shadow: 0 },
  { at: 6.6, ambient: [0.92, 0.82, 0.84], lamps: 0.26, shadow: 0.1 },
  { at: 7.5, ambient: [1.06, 0.97, 0.88], lamps: 0, shadow: 0.22 },
  { at: 9.5, ambient: [1.02, 1.0, 0.96], lamps: 0, shadow: 0.25 },
  { at: 12.5, ambient: [1, 1, 1], lamps: 0, shadow: 0.25 },
  { at: 15.5, ambient: [1.03, 1.0, 0.95], lamps: 0, shadow: 0.26 },
  { at: 17.25, ambient: [1.09, 0.98, 0.86], lamps: 0.06, shadow: 0.28 },
  { at: 18.5, ambient: [1.08, 0.91, 0.79], lamps: 0.3, shadow: 0.24 },
  { at: 19.3, ambient: [0.88, 0.7, 0.78], lamps: 0.64, shadow: 0.08 },
  { at: 20.1, ambient: [0.62, 0.57, 0.77], lamps: 0.9, shadow: 0 },
  { at: 21.2, ambient: [0.41, 0.46, 0.67], lamps: 1, shadow: 0 },
  { at: 24, ambient: [0.36, 0.42, 0.65], lamps: 1, shadow: 0 },
];

/** What weather does to the light, and how much earlier the lamps come on. */
const WEATHER: Readonly<Record<WeatherKind, { tint: Rgb; lamps: number; shadow: number }>> = {
  clear: { tint: [1, 1, 1], lamps: 0, shadow: 1 },
  cloudy: { tint: [0.92, 0.95, 0.98], lamps: 0.04, shadow: 0.35 },
  rain: { tint: [0.76, 0.84, 0.94], lamps: 0.3, shadow: 0.08 },
  snow: { tint: [0.94, 0.98, 1.05], lamps: 0.16, shadow: 0.2 },
  fog: { tint: [0.92, 0.95, 0.97], lamps: 0.22, shadow: 0.1 },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (hour: number) => ((hour % 24) + 24) % 24;

export function daylightAt(hour: number, weather: WeatherKind = "clear"): Daylight {
  const h = wrap(hour);
  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1].at) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const u = (h - a.at) / (b.at - a.at);
  const t = u * u * (3 - 2 * u);
  const w = WEATHER[weather] ?? WEATHER.clear;
  // Overcast flattens colour only as far as there is daylight to flatten.
  const day = 1 - lerp(a.lamps, b.lamps, t);
  const ambient = [0, 1, 2].map((c) => {
    const light = lerp(a.ambient[c], b.ambient[c], t);
    return light * lerp(1, w.tint[c], 0.35 + 0.65 * day);
  }) as unknown as Rgb;
  return {
    ambient,
    lamps: Math.min(1, lerp(a.lamps, b.lamps, t) + w.lamps),
    shadow: lerp(a.shadow, b.shadow, t) * w.shadow,
  };
}

/**
 * The same light as it reaches a person. Nobody is left in the dark: faces
 * keep a little more than half of what the night takes from the street.
 */
export function onPeople(ambient: Rgb): Rgb {
  return ambient.map((v) => Math.min(1, 1 - (1 - v) * 0.56)) as unknown as Rgb;
}

/** Where shadows fall: long to the west at sunrise, long to the east at dusk. */
export function sunCast(hour: number): SunCast {
  const t = Math.max(0, Math.min(1, (wrap(hour) - 6.25) / 12.5));
  const swing = -Math.cos(Math.PI * t);
  return {
    skew: Math.sign(swing) * Math.pow(Math.abs(swing), 1.15) * 0.92,
    length: 0.3 + 0.14 * (1 - Math.abs(swing)),
  };
}

/** `#rrggbb` the page around the canvas takes on, so the room and the town
 *  share one light. Never far from paper: text sits on this. */
export function paperTint(light: Daylight): string {
  const paper = [240, 232, 216];
  const night = [58, 60, 84];
  const dim = light.lamps * 0.86;
  const out = paper.map((p, c) => {
    const lit = Math.min(255, p * lerp(1, light.ambient[c], 0.35));
    return Math.round(lerp(lit, night[c], dim));
  });
  return `#${out.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
}
