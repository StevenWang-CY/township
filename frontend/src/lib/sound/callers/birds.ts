/**
 * Robins in spring and summer, crows once the leaves are down, and sparrows
 * whenever there is a hedge and some daylight.
 *
 * A robin picks a tree, sings from it for a while and moves to another. How
 * long it rests between songs follows the hour: a couple of seconds before
 * sunrise, half a minute at noon.
 */
import { fnv1a, mulberry32 } from "../../hash.ts";
import { pick, range, type Rng } from "../dsp.ts";
import { PHRASES, song } from "../make/birds.ts";
import type { Pt } from "../place.ts";
import { LEAD, type Caller, type Turn } from "./turn.ts";

class Robin {
  private readonly rng: Rng;
  private readonly side: number;
  private tree?: Pt;
  private stay = 0;
  private due = -1;

  constructor(private readonly name: string) {
    this.rng = mulberry32(fnv1a(`${name}|day`));
    this.side = range(this.rng, -0.75, 0.75);
  }

  rest(): void { this.due = -1; }

  tick(turn: Turn, presence: number): void {
    const { rng } = this;
    // The first to speak is the first thing a visitor hears.
    if (this.due < 0) this.due = turn.now + range(rng, 0.3, 1.2 + 9 * (1 - presence));
    if (this.due >= turn.until) return;
    const ready = Array.from({ length: PHRASES }, (_, i) => turn.shelf.get(`${this.name}|${i}`));
    if (ready.filter(Boolean).length < 4) {
      this.due = turn.now + 0.2;
      return;
    }
    if (this.stay-- <= 0) {
      const { trees } = turn.scene.places ?? {};
      this.tree = trees && trees.length > 0 ? pick(rng, trees) : undefined;
      this.stay = Math.floor(range(rng, 2, 6));
    }
    const { x, near } = turn.where(this.tree, this.side, 0.5);
    let at = Math.max(this.due, turn.now + LEAD);
    for (const i of song(rng, PHRASES, Math.floor(range(rng, 4, 9)))) {
      const phrase = ready[i];
      if (!phrase) continue;
      turn.desk.play(phrase, turn.strips.robins, { at, gain: range(rng, 0.72, 1), x, near });
      at += phrase.duration + range(rng, 0.2, 0.46);
    }
    this.due = at + 1.6 * Math.pow(20, (1 - presence) / 0.8) * range(rng, 0.6, 1.5);
  }
}

export class Robins implements Caller {
  private readonly birds: Robin[];
  constructor(town: string) {
    this.birds = [0, 1, 2].map((i) => new Robin(`robin|${town}|${i}`));
  }

  tick(turn: Turn): void {
    const presence = turn.mix.robins;
    const singing = presence < 0.02 ? 0 : presence < 0.3 ? 1 : presence < 0.7 ? 2 : 3;
    this.birds.forEach((b, i) => (i < singing ? b.tick(turn, presence) : b.rest()));
  }
}

const CHEEPS = 8;

/** A few sparrows in one hedge, talking over each other, then not. */
export class Sparrows implements Caller {
  private readonly rng: Rng;
  private due = -1;

  constructor(town: string) { this.rng = mulberry32(fnv1a(`sparrows|${town}`)); }

  tick(turn: Turn): void {
    const presence = turn.mix.sparrows;
    const { rng } = this;
    if (presence < 0.02) { this.due = -1; return; }
    if (this.due < 0) this.due = turn.now + range(rng, 1, 7);
    if (this.due >= turn.until) return;
    const cheeps = Array.from({ length: CHEEPS }, (_, i) => turn.shelf.get(`cheep|${i}`));
    if (cheeps.some((c) => !c)) { this.due = turn.now + 0.2; return; }
    const trees = turn.scene.places?.trees ?? [];
    const { x, near } = turn.where(trees.length > 0 ? pick(rng, trees) : undefined, range(rng, -0.8, 0.8), 0.35);
    const start = Math.max(this.due, turn.now + LEAD);
    let end = start;
    for (let bird = Math.floor(range(rng, 1, 3.99)); bird > 0; bird--) {
      const word = pick(rng, cheeps) as AudioBuffer;
      const own = range(rng, 0.9, 1.1);
      const every = range(rng, 0.34, 0.8);
      let at = start + rng() * 1.2;
      for (let k = Math.floor(range(rng, 2, 9)); k > 0; k--) {
        turn.desk.play(word, turn.strips.sparrows, { at, gain: range(rng, 0.5, 1), x: x + (rng() - 0.5) * 0.1, near, speed: own * range(rng, 0.97, 1.03) });
        at += every * range(rng, 0.7, 1.6);
      }
      end = Math.max(end, at);
    }
    this.due = end + 3.5 * Math.pow(6, 1 - presence) * range(rng, 0.5, 1.8);
  }
}

const CAWS = 6;

export class Crows implements Caller {
  private readonly rng: Rng;
  private due = -1;

  constructor(town: string) { this.rng = mulberry32(fnv1a(`crows|${town}`)); }

  tick(turn: Turn): void {
    const presence = turn.mix.crows;
    const { rng } = this;
    if (presence < 0.02) { this.due = -1; return; }
    if (this.due < 0) this.due = turn.now + range(rng, 0.8, 6);
    if (this.due >= turn.until) return;
    const caws = Array.from({ length: CAWS }, (_, i) => turn.shelf.get(`caw|${i}`));
    if (caws.some((c) => !c)) { this.due = turn.now + 0.2; return; }
    // One bird, or near dusk a few that all have something to say.
    const birds = presence > 0.85 && rng() < 0.6 ? 3 : 1;
    let end = turn.now;
    for (let b = 0; b < birds; b++) {
      const from = pick(rng, turn.scene.places?.trees ?? []);
      const { x, near } = turn.where(from, range(rng, -0.8, 0.8), 0.45);
      const own = range(rng, 0.92, 1.08);
      let at = Math.max(this.due, turn.now + LEAD) + b * range(rng, 0.3, 1.4);
      for (let k = Math.floor(range(rng, 2, 6)); k > 0; k--) {
        const call = pick(rng, caws) as AudioBuffer;
        turn.desk.play(call, turn.strips.crows, { at, gain: range(rng, 0.6, 1), x, near: near * 0.8, speed: own * range(rng, 0.97, 1.03) });
        at += call.duration + range(rng, 0.16, 0.36);
      }
      end = Math.max(end, at);
    }
    this.due = end + 7 * Math.pow(5, 1 - presence) * range(rng, 0.6, 1.7);
  }
}
