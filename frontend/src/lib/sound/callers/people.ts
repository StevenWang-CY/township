/**
 * People heard but not made out: on a porch across the street, or two who
 * stopped to talk while the story is somewhere else.
 *
 * They take turns, with the gaps people leave, and nobody says any words.
 */
import { fnv1a, mulberry32 } from "../../hash.ts";
import { pick, range, type Rng } from "../dsp.ts";
import { PITCHES } from "../make/voices.ts";
import type { Strip } from "../desk.ts";
import type { Heard, Pt } from "../place.ts";
import { LEAD, type Caller, type Turn } from "./turn.ts";

/** Sentences kept per voice. Speed and order hide that there are not more. */
const LINES = 3;

/** Two voices taking turns, for `turns` lines. */
export class Chat {
  private readonly voices: readonly [number, number];
  /** Context time the next line is due, or that the last one ended. */
  due: number;

  constructor(private readonly rng: Rng, from: number, public turns = Infinity) {
    const first = Math.floor(rng() * PITCHES.length);
    this.voices = [first, (first + 1 + Math.floor(rng() * (PITCHES.length - 1))) % PITCHES.length];
    this.due = from;
  }

  tick(turn: Turn, to: Strip, { x, near }: Heard): void {
    const { rng } = this;
    while (this.turns > 0 && this.due < turn.until) {
      const voice = this.voices[rng() < 0.12 ? 0 : this.turns % 2 === 0 ? 0 : 1];
      const take = Math.floor(rng() * LINES);
      const said = turn.shelf.get(`murmur|${voice}|${take}`);
      if (!said) { this.due = turn.now + 0.25; return; }
      const at = Math.max(this.due, turn.now + LEAD);
      const speed = range(rng, 0.95, 1.05);
      turn.desk.play(said, to, { at, gain: range(rng, 0.7, 1), x, near, speed });
      this.turns -= 1;
      // Most answers come at once; some people think first.
      this.due = at + said.duration / speed + (rng() < 0.25 ? range(rng, 0.7, 1.6) : range(rng, 0.08, 0.4));
    }
  }
}

export class Porch implements Caller {
  private readonly rng: Rng;
  private chat?: Chat;
  private home?: Pt;
  private side = 0;

  /** `shy`: how much of an evening it takes to bring this household out. */
  constructor(name: string, private readonly shy: number) { this.rng = mulberry32(fnv1a(`porch|${name}`)); }

  tick(turn: Turn): void {
    const { rng } = this;
    const presence = turn.mix.murmur - this.shy;
    if (presence < 0.05) { this.chat = undefined; return; }
    if (!this.chat || this.chat.turns <= 0) {
      const homes = turn.scene.places?.homes ?? [];
      const wait = this.chat ? range(rng, 5, 16) / Math.max(0.3, presence) : range(rng, 1, 8);
      this.home = homes.length > 0 ? pick(rng, homes) : undefined;
      this.side = range(rng, -0.7, 0.7);
      this.chat = new Chat(rng, Math.max(this.chat?.due ?? 0, turn.now) + wait, Math.floor(range(rng, 4, 10)));
    }
    this.chat.tick(turn, turn.strips.murmur, turn.where(this.home, this.side, 0.4));
  }
}
