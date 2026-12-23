/**
 * Sunday's bell, and the train.
 *
 * The bell strikes ten at ten o'clock on a Sunday, where there is a church to
 * strike it, once. The train belongs to towns with a station: mostly weight
 * going by, and every so often the horn for the crossing at the edge of town:
 * long, long, short, long.
 */
import { fnv1a, mulberry32 } from "../../hash.ts";
import { range, type Rng } from "../dsp.ts";
import { LEAD, type Caller, type Turn } from "./turn.ts";

export const STROKES = 10;

export class SundayBell implements Caller {
  private readonly rng: Rng;
  private rung = false;
  /** When the last stroke has died away. */
  until = -Infinity;

  constructor(town: string) { this.rng = mulberry32(fnv1a(`bell|${town}`)); }

  tick(turn: Turn): void {
    const { hour, weekday, places } = turn.scene;
    const due = weekday === "sunday" && hour >= 10 && hour < 10.4 && places?.church !== undefined;
    if (!due) { this.rung = false; return; }
    if (this.rung) return;
    const stroke = turn.shelf.get("bell");
    if (!stroke) return;
    this.rung = true;
    const { x, near } = turn.where(places?.church, 0, 0.45);
    let at = turn.now + 0.9;
    for (let k = 0; k < STROKES; k++) {
      // The rope is pulled by a person.
      turn.desk.play(stroke, turn.strips.bell, { at, gain: range(this.rng, 0.78, 1), x: x * 0.6, near: Math.min(0.9, near) });
      at += range(this.rng, 2.35, 2.65);
    }
    this.until = at + 5;
  }
}

/** Long, long, short, long: seconds held, seconds of quiet after. */
const CROSSING: ReadonlyArray<readonly [number, number]> = [[1.9, 0.75], [1.8, 0.7], [0.55, 0.6], [2.7, 0]];

export class Train implements Caller {
  private readonly rng: Rng;
  private readonly side: number;
  private due = -1;
  private count = 0;
  /** Trains seen so far, if this town shows them. */
  private seen?: number;

  constructor(town: string, private readonly bell: SundayBell) {
    this.rng = mulberry32(fnv1a(`train|${town}`));
    this.side = this.rng() < 0.5 ? -0.55 : 0.55;
  }

  tick(turn: Turn): void {
    const { scene, now } = turn;
    const { rng } = this;
    const running = (scene.station || scene.places?.station) && scene.hour >= 5.5 && scene.hour < 23.6;
    if (scene.trains !== undefined) {
      const moved = this.seen !== undefined && scene.trains !== this.seen;
      this.seen = scene.trains;
      // On its way as soon as it moves; ready long before that.
      if (moved) this.due = now;
      else if (this.due < 0 || this.due > now + 8) { this.due = Infinity; turn.shelf.get("rolling"); turn.shelf.get("horn"); return; }
    } else if (!running) { this.due = -1; return; }
    if (this.due < 0) this.due = now + range(rng, 24, 60);
    // Have it ready before it is needed; it is the largest thing we make.
    if (this.due > now + 8) return;
    const roll = turn.shelf.get("rolling");
    const note = turn.shelf.get("horn");
    if (this.due >= turn.until) return;
    if (!roll || !note || now < this.bell.until) { this.due = this.seen === undefined ? now + 3 : Infinity; return; }
    const at = Math.max(this.due, now + LEAD);
    const { x, near } = turn.where(scene.places?.station, this.side, 0.35);
    const far = Math.min(0.8, near);
    turn.desk.play(roll, turn.strips.train, { at, gain: 0.8, x, near: far, speed: range(rng, 0.94, 1.04) });
    // Every train passes; one in two is heard coming. It leaves without a word.
    if (this.seen === undefined ? this.count++ % 2 === 0 : this.seen % 4 === 0) {
      let t = at + range(rng, 1, 2.5);
      const pitch = range(rng, 0.985, 1.005);
      for (const [held, quiet] of CROSSING) {
        turn.desk.play(note, turn.strips.train, { at: t, gain: 0.7, x: x * 0.8, near: far * 0.8, speed: pitch, length: held });
        t += held + quiet;
      }
    }
    this.due = this.seen === undefined ? at + range(rng, 95, 210) : Infinity;
  }
}
