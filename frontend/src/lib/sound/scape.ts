/**
 * scape: the town, as heard. One audio context's worth of it.
 *
 * It is told what the town looks like and asked, a few times a second, what
 * comes next. It answers a second or so ahead, so a busy frame never leaves
 * a hole, and only ever from the hour, the weather and the seed: the same
 * town on the same morning wakes up the same way. It knows nothing about
 * tabs, clicks or storage; see index.ts for those.
 */
import { Crows, Robins, Sparrows } from "./callers/birds.ts";
import { SundayBell, Train } from "./callers/far.ts";
import { crickets, peepers } from "./callers/night.ts";
import { Porch } from "./callers/people.ts";
import type { Caller, Turn } from "./callers/turn.ts";
import { WeatherCaller } from "./callers/weather.ts";
import { Cues } from "./cues.ts";
import { Desk, type Strip } from "./desk.ts";
import { clamp, db } from "./dsp.ts";
import { BED_LUFS } from "./make/beds.ts";
import { CALL_LUFS } from "./make/birds.ts";
import { LEVELS, mixFor, openness, STEP_BACK, type Layer, type Mix } from "./mix.ts";
import { closenessOf, hear, type Heard, type Pt } from "./place.ts";
import { Shelf } from "./shelf.ts";
import { Tracks } from "./tracks.ts";
import type { CueName, CueOptions, Scene, TrackKind } from "./types.ts";

/** Seconds between turns, and how far ahead each one books. */
export const TURN = 0.2;
export const AHEAD = 0.9;
/** Seconds without a frame from the scene before the town is out of view. */
const AWAY = 2;
/** Seconds the town takes to follow the sky. When a night goes by in three,
 *  its frogs gather and thin out instead of being switched. */
const FOLLOW = 1.7;

/** How much of each layer comes back from the trees. */
const ECHO: Readonly<Record<Layer, number>> = {
  breeze: 0, gust: 0, leaves: 0, hum: 0, rain: 0.06, water: 0.1,
  robins: 0.6, sparrows: 0.35, crows: 0.3, peepers: 0.8, crickets: 0.3, murmur: 0.45, bell: 0.7, train: 0.76,
};
const BEDS: ReadonlySet<Layer> = new Set<Layer>(["breeze", "gust", "leaves", "hum", "rain", "water"]);
const LAYERS = Object.keys(LEVELS) as Layer[];

export class Scape {
  readonly desk: Desk;
  readonly shelf: Shelf;
  readonly cues: Cues;
  readonly tracks: Tracks;
  private readonly strips: Record<Layer, Strip>;
  private readonly now: Scene = { hour: 12, season: "spring", weather: "clear" };
  /** What is in the air now, on its way to what the hour asks for. */
  private air: Mix | null = null;
  private callers: Caller[] = [];
  private town: string | null = null;
  private fresh = false;
  private away = Infinity;
  private then = -1;

  /** `worker` makes sounds off the main thread; without one they are made here. */
  constructor(readonly ctx: BaseAudioContext, worker?: () => Worker) {
    this.desk = new Desk(ctx);
    this.shelf = new Shelf(ctx, worker);
    this.strips = Object.fromEntries(LAYERS.map((l) => [l, this.desk.strip("air", ECHO[l])])) as Record<Layer, Strip>;
    this.cues = new Cues(this.desk, this.shelf);
    this.tracks = new Tracks(this.desk);
  }

  /** Once a frame. Only remembers. */
  scene(s: Readonly<Scene>): void {
    const n = this.now;
    n.hour = s.hour;
    n.season = s.season;
    n.weather = s.weather;
    n.closeness = s.closeness;
    n.weekday = s.weekday;
    n.station = s.station;
    n.trains = s.trains;
    n.town = s.town;
    n.view = s.view;
    n.places = s.places;
    this.fresh = true;
  }

  cue(name: CueName, opts: CueOptions = {}): void {
    const { view } = this.now;
    const from: Heard = opts.at && view
      ? hear(view, opts.at)
      : { x: clamp(opts.x ?? 0, -1, 1) * 0.8, near: clamp(opts.near ?? 1) };
    this.cues.play(name, opts, from, this.now, this.ctx.currentTime);
  }

  track(kind: TrackKind, id: string, x: number, y: number): void { this.tracks.hold(kind, id, x, y); }

  /** A few times a second. Returns how soon the next one is wanted, seconds. */
  turn(): number {
    const now = this.ctx.currentTime;
    const passed = this.then < 0 ? 0 : now - this.then;
    this.then = now;
    this.away = this.fresh ? 0 : this.away + passed;
    this.fresh = false;
    const here = this.away < AWAY;
    if (here) this.populate(this.now.town ?? "");

    const { hour, season, weather } = this.now;
    const mix = this.drift(mixFor(hour, season, weather), here ? passed : 0);
    const close = this.now.closeness ?? (this.now.view ? closenessOf(this.now.view) : 0);
    this.balance(mix, close, now, here);
    this.desk.setOpen(openness(weather), now);

    const turn: Turn = {
      now, until: now + AHEAD, scene: this.now, mix, desk: this.desk, shelf: this.shelf, strips: this.strips,
      where: (at, side, floor = 0) => this.where(at, side, floor, close),
    };
    if (here) for (const c of this.callers) c.tick(turn);
    this.tracks.tick(turn, passed);
    this.cues.tick(now);
    if (!this.desk.hasEcho) this.letEcho();
    this.shelf.work();
    return this.shelf.busy ? TURN / 4 : TURN;
  }

  /** Ease what is in the air toward what the hour asks for. */
  private drift(goal: Mix, passed: number): Mix {
    if (!this.air) return (this.air = goal);
    const k = 1 - Math.exp(-passed / FOLLOW);
    for (const l of LAYERS) {
      const left = goal[l] - this.air[l];
      this.air[l] = Math.abs(left) < 0.004 ? goal[l] : this.air[l] + left * k;
    }
    return this.air;
  }

  private letEcho(): void {
    const [left, right] = [this.shelf.get("outdoors|left"), this.shelf.get("outdoors|right")];
    if (left && right) this.desk.setEcho(left, right);
  }

  private balance(mix: Mix, close: number, now: number, here: boolean): void {
    const back = here ? db(-STEP_BACK * clamp(close)) : 0;
    for (const layer of LAYERS) {
      const p = mix[layer];
      const level = BEDS.has(layer)
        ? db(LEVELS[layer] - BED_LUFS) * p
        // Fewer callers are also further off.
        : p < 0.02 ? 0 : db(LEVELS[layer] - CALL_LUFS - 8 * (1 - p));
      const water = layer === "water" ? this.shore() : 1;
      this.strips[layer].to(level * back * water, now, 1.5);
    }
  }

  /** The nearest water, 0 where there is none. */
  private shore(): number {
    const { view, places } = this.now;
    if (!view || !places) return 0;
    return places.water.reduce((best, p) => Math.max(best, hear(view, p).near), 0);
  }

  private where(at: Pt | undefined, side: number, floor: number, close: number): Heard {
    const { view } = this.now;
    if (at && view) {
      const { x, near } = hear(view, at);
      return { x, near: Math.max(floor, near) };
    }
    return { x: side, near: Math.max(floor, 0.3 + 0.35 * clamp(close)) };
  }

  /** Whoever lives here. A different town has different robins. */
  private populate(town: string): void {
    if (town === this.town) return;
    if (this.town !== null) this.shelf.drop("robin|");
    this.town = town;
    const bell = new SundayBell(town);
    this.callers = [
      new Robins(town), new Sparrows(town), new Crows(town), peepers(town), crickets(town),
      new WeatherCaller(town), new Porch(`${town}|0`, 0), new Porch(`${town}|1`, 0.45), bell, new Train(town, bell),
    ];
  }
}
