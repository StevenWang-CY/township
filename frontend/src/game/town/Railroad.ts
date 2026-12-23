/**
 * Railroad — the train, in the towns where a line ends.
 *
 * It stands at the platform with its lights on, pulls out, and some while
 * later comes back the way it went, slowing the whole length of the platform
 * like something with weight. A few people get off and walk into town; whoever
 * was waiting for it is gone when it leaves. The last one of the night stays.
 *
 * The coaches are the map's own (`coach` props on the rails). Nothing here
 * knows a town: a map with coaches has trains, and a map without has none.
 */
import type Phaser from "phaser";
import { reducedMotion } from "../../lib/motion";
import { ensureLampTexture } from "../SceneAmbience";
import type { Pt, Rect } from "../NavGrid";
import { EDGE } from "./land";
import type { Light } from "./LightMap";
import type { Cast } from "./SunShadows";
import type { TownLight } from "./TownLight";

/** px/s². It gathers way more slowly than it brakes. */
const PULL = 18;
const BRAKE = 26;
/** Heard before it is seen: this long still beyond the edge of town. */
const APPROACH_MS = 3000;
/** How long it stands, and how long the line is empty, shortest and longest. */
const STAND_MS = [15_000, 25_000] as const;
const EMPTY_MS = [38_000, 72_000] as const;
/** Whoever is going with it is called this long before the doors close. */
const LAST_CALL_MS = 5200;
/** First train and last. */
const FIRST = 5.5;
const LAST = 23.6;
/** Doors along a coach, from its left end. */
const DOORS = [48, 112];

export interface Coach { image: Phaser.GameObjects.Image; stamp: string; x: number; y: number }

/** Gathering way: how far it has gone after `ms`. */
export const pulledOut = (ms: number): number => (PULL * (ms / 1000) ** 2) / 2;
export const pullOutMs = (run: number): number => 1000 * Math.sqrt((2 * run) / PULL);

/** Coming in from `run` px off at a steady pace, then braking evenly: how far
 *  it still is after `ms`. */
export function stillToCome(ms: number, run: number): number {
  const brake = Math.sqrt((2 * run) / BRAKE);
  const left = brake - (ms - APPROACH_MS) / 1000;
  return left >= brake ? run + BRAKE * brake * (left - brake) : left <= 0 ? 0 : (BRAKE * left ** 2) / 2;
}
export const pullInMs = (run: number): number => APPROACH_MS + 1000 * Math.sqrt((2 * run) / BRAKE);

/** How many come home on it. */
export function gettingOff(hour: number): number {
  if (hour >= 16 && hour < 20.5) return 3;
  return hour >= 9.5 && hour < 16 ? 2 : 1;
}

type State = "standing" | "leaving" | "away" | "coming";

interface Rig { coach: Coach; lamps: Phaser.GameObjects.Image | null; spill: Light }

export class Railroad {
  /** Trains that have pulled in or out: the ears go by it. */
  moves = 0;
  private state: State = "standing";
  private ms = 0;
  private lasts: number;
  private called = false;
  /** px from where it stands. */
  private off = 0;
  private lampLevel = 0;
  private readonly rigs: Rig[];
  private readonly clear: Array<() => void>;
  private readonly way: -1 | 1;
  private readonly run: number;

  constructor(
    scene: Phaser.Scene,
    private readonly light: TownLight,
    coaches: readonly Coach[],
    private readonly o: {
      land: number;
      rng: () => number;
      /** Ground to step out on, behind this door of the train. */
      footing: (at: Pt) => Pt | null;
      /** Nobody walks here until what this returns is called. */
      keepOff: (ground: Rect) => () => void;
      /** The doors are open: this many get off. */
      onIn: (doors: Pt[], people: number) => void;
      /** It is about to leave. */
      onCall: (doors: Pt[]) => void;
    },
  ) {
    const west = Math.min(...coaches.map((c) => c.x - c.image.width / 2));
    const east = Math.max(...coaches.map((c) => c.x + c.image.width / 2));
    this.way = west < o.land - east ? -1 : 1;
    // The country goes on for a while past the edge of town, and so does it.
    this.run = (this.way < 0 ? east : o.land - west) + EDGE;
    this.lasts = this.between(STAND_MS);
    // The platform runs on under the edge of their roofs. Feet do not.
    this.clear = coaches.map(({ x, y, image }) => o.keepOff({ x: x - image.width / 2, y: y - image.height, w: image.width, h: image.height }));
    this.rigs = coaches.map((coach, i) => {
      const { image } = coach;
      const key = ensureLampTexture(scene, coach.stamp);
      return {
        coach,
        lamps: key ? scene.add.image(coach.x, coach.y, key).setOrigin(0.5, 1).setDepth(image.depth + 0.1).setAlpha(0) : null,
        spill: light.map.add({ kind: "window", x: coach.x, y: coach.y - 30, rx: image.width * 0.62, ry: 38, color: 0xffa650, power: 0.5, on: 0, seed: 900 + i }),
      };
    });
    this.lay();
  }

  private between([least, most]: readonly [number, number]): number { return least + this.o.rng() * (most - least); }

  /** Where people get on and off, for doors that open on a platform. */
  doors(): Pt[] {
    return this.rigs.flatMap(({ coach: { x, y, image } }) => DOORS.map((d) => ({ x: x - image.width / 2 + d, y: y - image.height })))
      .map((at) => this.o.footing(at)).filter((p): p is Pt => p !== null);
  }

  update(ms: number, hour: number): void {
    if (ms <= 0 || reducedMotion()) return;
    this.ms += ms;
    const running = hour >= FIRST && hour < LAST;
    switch (this.state) {
      case "standing":
        if (!running) { this.ms = Math.min(this.ms, this.lasts - LAST_CALL_MS); return; }
        if (!this.called && this.ms >= this.lasts - LAST_CALL_MS) { this.called = true; this.o.onCall(this.doors()); }
        if (this.ms >= this.lasts) this.begin("leaving", pullOutMs(this.run));
        break;
      case "leaving":
        if (this.ms >= this.lasts) this.begin("away", this.between(EMPTY_MS));
        break;
      case "away":
        // Nobody waits on a cold platform all night: the last one comes in.
        if (this.ms >= this.lasts || !running) this.begin("coming", pullInMs(this.run));
        break;
      case "coming":
        if (this.ms < this.lasts) break;
        this.begin("standing", this.between(STAND_MS));
        this.o.onIn(this.doors(), gettingOff(hour));
        break;
    }
    const off = this.state === "standing" ? 0 : this.state === "leaving" ? pulledOut(this.ms) : this.state === "coming" ? stillToCome(this.ms, this.run) : Infinity;
    if (off === this.off) return;
    this.off = off;
    this.lay();
  }

  private begin(state: State, lasts: number): void {
    this.state = state;
    this.ms = 0;
    this.lasts = lasts;
    this.called = false;
    if (state === "leaving" || state === "coming") this.moves++;
  }

  private lay(): void {
    const here = this.off < this.run;
    for (const { coach, lamps, spill } of this.rigs) {
      const x = coach.x + (here ? this.off * this.way : 0);
      for (const part of [coach.image, lamps]) if (part) this.trim(part.setX(x));
      coach.image.setVisible(here);
      lamps?.setVisible(here && this.lampLevel > 0.02);
      spill.x = x;
      spill.on = here ? 1 : 0;
    }
    if (this.lampLevel > 0.02) this.light.map.touch();
  }

  /** Beyond the land there is only the page, and no train on it. */
  private trim(part: Phaser.GameObjects.Image): void {
    const from = Math.max(0, -EDGE - (part.x - part.width / 2));
    const to = Math.min(part.width, this.o.land + EDGE - (part.x - part.width / 2));
    if (from > 0 || to < part.width) part.setCrop(from, 0, Math.max(0, to - from), part.height);
    else if (part.isCropped) part.setCrop();
  }

  /** The lights inside come on with the street's. */
  setLamps(level: number): void {
    if (level === this.lampLevel) return;
    this.lampLevel = level;
    for (const { lamps } of this.rigs) lamps?.setAlpha(Math.min(1, level * 1.1));
    this.lay();
  }

  /** What it lays on the ground, and the light that falls on it. */
  shine(): Cast[] {
    if (this.off >= this.run) return [];
    return this.rigs.map(({ coach: { image, y } }) => {
      image.setTint(this.light.onBody(image.x, y).tint);
      return { image, x: image.x, y };
    });
  }

  destroy(): void {
    for (const { lamps, spill } of this.rigs) { lamps?.destroy(); this.light.map.remove(spill); }
    this.rigs.length = 0;
    for (const giveBack of this.clear) giveBack();
  }
}
