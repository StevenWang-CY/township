/**
 * What moves without anyone moving it: wind, leaves, rain, water, and the
 * traffic beyond the edge of the map.
 *
 * Nothing is looped. Each bed is one tape, played as overlapping pieces cut
 * from anywhere in it, a different cut for each ear, so there is no moment
 * at which it starts again. Wind arrives as gusts, each its own length and
 * height, crossing from one side of the street to the other, with the leaves
 * a little after.
 */
import { fnv1a, mulberry32 } from "../../hash.ts";
import { db, range, type Rng } from "../dsp.ts";
import { LEVELS, type Layer } from "../mix.ts";
import type { Strip } from "../desk.ts";
import { LEAD, type Caller, type Turn } from "./turn.ts";

/** Seconds of tape in a piece, and of overlap with the next. */
const PIECE = [3.2, 5.6] as const;
const OVERLAP = 0.9;
/** Pieces are long, so they are cut well before they are needed. */
const EARLY = 2.4;
/** What is left of a gusty bed between gusts. */
const LULL = 0.16;
const SIDE = Math.SQRT1_2;

/** A fade that keeps noise at one loudness through the overlap. */
const RISE = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * Math.PI * 0.5));
const FALL = Float32Array.from(RISE).reverse();

/** One ear's worth of a bed. */
class Side {
  readonly level: GainNode;
  private next = -1;

  constructor(private readonly ctx: BaseAudioContext, to: Strip, pan: number, level: number) {
    this.level = ctx.createGain();
    this.level.gain.value = level * SIDE;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    this.level.connect(panner).connect(to.input);
  }

  stop(): void { this.next = -1; }

  tick(now: number, tape: AudioBuffer, rng: Rng): void {
    // The first pieces of a bed do not start together, or they would end so.
    if (this.next < now) this.next = now + LEAD;
    while (this.next < now + EARLY) {
      const speed = range(rng, 0.94, 1.06);
      const seconds = Math.min(range(rng, PIECE[0], PIECE[1]), tape.duration / speed - 0.1);
      const source = this.ctx.createBufferSource();
      source.buffer = tape;
      source.playbackRate.value = speed;
      const fade = this.ctx.createGain();
      fade.gain.value = 0;
      fade.gain.setValueCurveAtTime(RISE, this.next, OVERLAP);
      fade.gain.setValueCurveAtTime(FALL, this.next + seconds - OVERLAP, OVERLAP);
      source.connect(fade).connect(this.level);
      source.onended = () => fade.disconnect();
      source.start(this.next, rng() * (tape.duration - seconds * speed), seconds * speed);
      this.next += seconds - OVERLAP;
    }
  }
}

class Bed {
  sides: readonly [Side, Side] | null = null;

  constructor(private readonly tape: string, private readonly layer: Layer, private readonly start = 1) {}

  /** Returns true while it sounds. */
  tick(turn: Turn, wanted: boolean, rng: Rng): boolean {
    const tape = wanted ? turn.shelf.get(this.tape) : null;
    if (!tape) {
      this.sides?.forEach((s) => s.stop());
      return false;
    }
    const { ctx } = turn.desk;
    this.sides ??= [new Side(ctx, turn.strips[this.layer], -0.8, this.start), new Side(ctx, turn.strips[this.layer], 0.8, this.start)];
    for (const side of this.sides) side.tick(turn.now, tape, rng);
    return true;
  }

  /** Lean the bed toward -1 left or 1 right. */
  aim(x: number, now: number): void {
    const turn = ((x + 1) * Math.PI) / 4;
    this.sides?.[0].level.gain.setTargetAtTime(Math.cos(turn), now, 0.3);
    this.sides?.[1].level.gain.setTargetAtTime(Math.sin(turn), now, 0.3);
  }
}

/** Loudness of one drip from the gutter, next to the rain it came with. */
const DRIP = db(-49 - LEVELS.rain);

export class WeatherCaller implements Caller {
  private readonly rng: Rng;
  private readonly breeze = new Bed("breeze", "breeze");
  private readonly gust = new Bed("gust", "gust", LULL);
  private readonly green = new Bed("leaves|green", "leaves", LULL);
  private readonly dry = new Bed("leaves|dry", "leaves", LULL);
  private readonly hum = new Bed("hum", "hum");
  private readonly rain = new Bed("rain", "rain");
  private readonly water = new Bed("water", "water");
  private nextGust = -1;
  private readonly gutters: Array<{ due: number; every: number; side: number }>;

  constructor(town: string) {
    this.rng = mulberry32(fnv1a(`weather|${town}`));
    this.gutters = [-0.55, 0.4].map((side) => ({ due: -1, every: range(this.rng, 0.9, 2.1), side }));
  }

  tick(turn: Turn): void {
    const { mix, scene } = turn;
    const { rng } = this;
    this.breeze.tick(turn, mix.breeze > 0, rng);
    this.hum.tick(turn, mix.hum > 0, rng);
    this.gust.tick(turn, mix.gust > 0, rng);
    this.green.tick(turn, mix.leaves > 0 && scene.season !== "autumn", rng);
    this.dry.tick(turn, mix.leaves > 0 && scene.season === "autumn", rng);
    if (this.nextGust < 0) this.nextGust = turn.now + range(rng, 2, 7);
    if (this.nextGust < turn.until) this.blow(turn);
    if (this.rain.tick(turn, mix.rain > 0, rng)) this.drips(turn);
    const places = scene.places?.water ?? [];
    if (this.water.tick(turn, places.length > 0, rng)) {
      const nearest = places.map((p) => turn.where(p, 0)).sort((a, b) => b.near - a.near)[0];
      this.water.aim(nearest.x, turn.now);
    }
  }

  private blow(turn: Turn): void {
    const { rng } = this;
    const at = Math.max(this.nextGust, turn.now + LEAD);
    const rise = range(rng, 1.1, 3);
    const hold = range(rng, 0.2, 1.5);
    const fall = range(rng, 2.4, 5.6);
    const height = range(rng, 0.34, 1);
    const cross = range(rng, 0.25, 0.95);
    const fromLeft = rng() < 0.5;
    for (const [bed, after, power] of [[this.gust, 0, 1], [this.green, 0.35, 1.5], [this.dry, 0.3, 1.5]] as const) {
      bed.sides?.forEach((side, i) => {
        const start = at + after + ((i === 0) === fromLeft ? 0 : cross);
        const top = (LULL + (1 - LULL) * Math.pow(height, power)) * SIDE;
        const g = side.level.gain;
        g.setValueAtTime(LULL * SIDE, start);
        g.linearRampToValueAtTime(top, start + rise);
        g.linearRampToValueAtTime(top * 0.86, start + rise + hold);
        g.linearRampToValueAtTime(top * 0.4 + LULL * SIDE * 0.6, start + rise + hold + fall * 0.45);
        g.linearRampToValueAtTime(LULL * SIDE, start + rise + hold + fall);
      });
    }
    this.nextGust = at + rise + hold + fall + cross + 0.5 + range(rng, 0.8, 8);
  }

  private drips(turn: Turn): void {
    const { rng } = this;
    const takes = [0, 1, 2, 3].map((i) => turn.shelf.get(`drip|${i}`));
    for (const g of this.gutters) {
      if (g.due < 0) g.due = turn.now + rng() * g.every;
      while (g.due < turn.until) {
        const at = Math.max(g.due, turn.now + LEAD);
        const take = takes[Math.floor(rng() * takes.length)];
        if (take) turn.desk.play(take, turn.strips.rain, { at, gain: DRIP * range(rng, 0.45, 1), x: g.side, near: 0.8, speed: range(rng, 0.9, 1.12) });
        g.due = at + g.every * (rng() < 0.12 ? 0.22 : range(rng, 0.8, 1.25));
      }
    }
  }
}

