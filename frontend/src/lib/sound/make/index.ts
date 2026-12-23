/**
 * Every sound in town, by name.
 *
 * A name says everything about a sound: `murmur|3|1` is the fourth voice's
 * second sentence, `robin|dover|0|7` the eighth phrase of a certain bird. The
 * same name gives the same samples on every machine, so making can happen
 * anywhere: usually in a worker, where it cannot make the town stutter.
 */
import { fnv1a, mulberry32 } from "../../hash.ts";
import type { Rng } from "../dsp.ts";
import { breeze, drip, gust, hum, leaves, outdoors, rain, water } from "./beds.ts";
import { caw, cheep, repertoire, whistle } from "./birds.ts";
import { engine, tyres } from "./car.ts";
import { bell, horn, rolling } from "./far.ts";
import { foley, type Foley } from "./foley.ts";
import { chirp, peep } from "./night.ts";
import { bar } from "./notes.ts";
import { murmur, PITCHES } from "./voices.ts";

type Recipe = (rate: number, rng: Rng, args: readonly string[]) => Float32Array;

/** Enough for anything that lives below a few kilohertz. */
const LOW = 24000;
const MID = 32000;
const FULL = 48000;
/** An echo has to be made at the output's own rate, whatever that is. */
const OUTPUT = Infinity;

const RECIPES: Readonly<Record<string, readonly [rate: number, make: Recipe]>> = {
  outdoors: [OUTPUT, outdoors],
  breeze: [LOW, breeze],
  gust: [LOW, gust],
  hum: [LOW, hum],
  leaves: [MID, (rate, rng, [kind]) => leaves(rate, rng, kind === "dry")],
  rain: [MID, rain],
  drip: [FULL, drip],
  water: [LOW, water],
  robin: [FULL, (rate, rng, [town, bird, phrase]) => whistle(repertoire(seeded(`robin|${town}|${bird}`))[Number(phrase)], rate, rng)],
  cheep: [FULL, cheep],
  caw: [FULL, caw],
  peep: [FULL, peep],
  chirp: [FULL, chirp],
  murmur: [LOW, (rate, rng, [voice]) => murmur(rate, rng, PITCHES[Number(voice)])],
  bell: [LOW, bell],
  horn: [LOW, horn],
  rolling: [LOW, rolling],
  tyres: [LOW, tyres],
  engine: [LOW, engine],
  foley: [FULL, (rate, rng, [name]) => foley(name as Foley, rate, rng)],
  bar: [FULL, (rate, rng, [freq]) => bar(Number(freq), rate, rng)],
};

const seeded = (name: string): Rng => mulberry32(fnv1a(name));

export interface Tape { samples: Float32Array<ArrayBuffer>; rate: number }

/** Make the sound called `name`, for an output that runs at `output` Hz. */
export function tape(name: string, output = FULL): Tape {
  const [kind, ...args] = name.split("|");
  const recipe = RECIPES[kind];
  if (!recipe) throw new Error(`No recipe for ${name}`);
  const rate = Math.min(recipe[0], output);
  return { samples: recipe[1](rate, seeded(name), args) as Float32Array<ArrayBuffer>, rate };
}
