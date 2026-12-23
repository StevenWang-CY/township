/**
 * TalkQueue — a town talks faster than anybody can listen.
 *
 * In a live town somebody may go straight from one conversation into the next
 * while the stage is still with the first. The second waits here with
 * everything said in it, until its people are free to have it. Only a couple
 * wait: a day is not a backlog.
 */
export interface Held<T, L> { talk: T; lines: L[]; ended: boolean; outcome?: string }

export class TalkQueue<T extends { id: string }, L> {
  private readonly held: Held<T, L>[] = [];

  constructor(private readonly most = 2) {}

  hold(talk: T): void {
    this.held.push({ talk, lines: [], ended: false });
    if (this.held.length > this.most) this.held.shift();
  }

  /** Something said in a talk that is waiting is kept with it. */
  line(id: string | null | undefined, line: L): boolean {
    const h = this.of(id);
    h?.lines.push(line);
    return h !== undefined;
  }

  end(id: string, outcome?: string): boolean {
    const h = this.of(id);
    if (h) { h.ended = true; h.outcome = outcome; }
    return h !== undefined;
  }

  /** Is there a talk here that somebody has yet to have? */
  awaits(inIt: (talk: T) => boolean): boolean { return this.held.some((h) => inIt(h.talk)); }

  next(): Held<T, L> | undefined { return this.held.shift(); }
  clear(): void { this.held.length = 0; }

  private of(id: string | null | undefined): Held<T, L> | undefined { return this.held.find((h) => h.talk.id === id); }
}
