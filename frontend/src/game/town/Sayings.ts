/**
 * Sayings — what the narrator says in a town nobody has cut.
 *
 * A recording's story knows when each caption belongs. A live town only has
 * what just happened, often several things at once. They are said one at a
 * time and in order, a new day before anything else, and whatever has stopped
 * being true by the time its turn comes is not said at all. Time is the
 * stage's own, so a paused town holds its breath. Pure module.
 */
export interface Saying {
  id: string;
  kind: "narration" | "card" | "paper";
  text: string;
  /** For a card: the line under the date. */
  line?: string;
}

export interface SayingOptions {
  /** How long it stays up. */
  ms: number;
  /** Still worth saying? Asked when its turn comes, and while it is up. */
  while?: () => boolean;
}

type Waiting = Saying & SayingOptions;

/** More than this waiting and the oldest is old news. */
const PATIENCE = 3;
/** Silence between one saying and the next. */
const BREATH_MS = 350;

export class Sayings {
  private readonly queue: Waiting[] = [];
  private now: Waiting | null = null;
  private left = 0;
  private count = 0;

  /** `tell` hears each saying as it goes up, and null as it comes down. */
  constructor(private readonly tell: (saying: Saying | null) => void) {}

  get current(): Saying | null { return this.now; }

  say(saying: Omit<Saying, "id">, opts: SayingOptions): void {
    const next: Waiting = { id: `live:${++this.count}`, ...saying, ...opts };
    if (saying.kind === "card") {
      // The page turns: what was left of yesterday is not carried over.
      this.queue.length = 0;
      this.queue.push(next);
      if (this.now) this.left = 0;
      return;
    }
    this.queue.push(next);
    const captions = this.queue.filter((s) => s.kind !== "card");
    if (captions.length > PATIENCE) this.queue.splice(this.queue.indexOf(captions[0]), 1);
  }

  update(ms: number): void {
    if (this.now && ms > 0) {
      this.left -= ms;
      if (this.left > 0 && (this.now.while?.() ?? true)) return;
      this.now = null;
      this.left = BREATH_MS;
      this.tell(null);
      return;
    }
    if (this.left > 0) this.left -= ms;
    if (this.now || this.left > 0) return;
    let next = this.queue.shift();
    while (next && !(next.while?.() ?? true)) next = this.queue.shift();
    if (!next) return;
    this.now = next;
    this.left = next.ms;
    this.tell(next);
  }

  clear(): void {
    this.queue.length = 0;
    this.left = 0;
    if (!this.now) return;
    this.now = null;
    this.tell(null);
  }
}
