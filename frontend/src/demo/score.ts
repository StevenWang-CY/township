/**
 * score — when each event of a recording happens on screen.
 *
 * Playing a recording is a function from time to position: at `t`
 * milliseconds, the first `positionAt(t)` events have happened. A town's
 * story gives that function its shape (long enough to read, quiet where
 * nothing is said); a recording without one falls back to the fixed pace of
 * its events. Everything the screen shows can be derived from the position
 * alone, so a seek is just another place to stand. Pure module.
 */
import type { SimulationEvent } from "../types/messages";
import type { StoryLine, StoryStep, TownStory } from "../lib/story/types";
import { eventDelayMs } from "./pacing";

/** From this moment on, this many events have been applied. */
interface Cue {
  t: number;
  position: number;
  /** Do not go past this cue until the stage is ready (people still walking):
   *  a talk by its id, a ballot by `ballotGate`. */
  gate?: string;
}

export interface Placed {
  step: StoryStep;
  index: number;
  start: number;
  end: number;
}

/** What the narrator is saying, if anything. */
export interface Caption {
  id: string;
  text: string;
  kind: "narration" | "card";
  /** For a card: the line under the date. */
  line?: string;
  day?: number;
}

const HEARTBEAT = 16;

/** Shares of a turn: the cause, the change, and the quiet after it. */
export const TURN_AT = 0.42;
/** Share of a headline's time before somebody answers it. */
export const NEWS_SHARE = 0.46;
/** Share of a ballot's time in which the voter gets to the box. */
export const VOTE_AT = 0.4;

const BALLOT = "ballot:";
/** What the playhead waits for before a vote goes on: this voter, at the box. */
export const ballotGate = (agentId: string): string => BALLOT + agentId;
export const voterAt = (gate: string): string | null => (gate.startsWith(BALLOT) ? gate.slice(BALLOT.length) : null);

export class Score {
  readonly ms: number;
  readonly placed: Placed[] = [];
  private readonly cues: Cue[] = [{ t: 0, position: 0 }];

  private constructor(readonly events: number, readonly story: TownStory | null, steps: StoryStep[], fixed?: number[]) {
    if (fixed) {
      let t = 0;
      fixed.forEach((ms, i) => { this.cues.push({ t, position: i + 1 }); t += ms; });
      this.ms = t;
      return;
    }
    let t = 0;
    steps.forEach((step, index) => {
      const start = t;
      const end = t + step.ms;
      this.placed.push({ step, index, start, end });
      this.lay(step, start, end);
      t = end;
    });
    this.ms = t;
  }

  /** One town's cut. */
  static of(story: TownStory): Score { return new Score(story.events, story, story.steps); }

  /** Every event at its fixed pace: recordings without a cut. */
  static plain(events: SimulationEvent[]): Score {
    return new Score(events.length, null, [], events.map((e) => eventDelayMs(e.type, 1)));
  }

  /** Spread events [from, to) across [a, b). */
  private spread(from: number, to: number, a: number, b: number): void {
    const n = to - from;
    if (n <= 0) return;
    // Hundreds of events may pass in a breath: move in frames, not in ones.
    const beats = Math.max(1, Math.min(n, Math.floor((b - a) / HEARTBEAT)));
    for (let i = 1; i <= beats; i++) this.cues.push({ t: a + ((b - a) * (i - 1)) / beats, position: from + Math.round((n * i) / beats) });
  }

  private lay(step: StoryStep, start: number, end: number): void {
    const { from, to, ms } = step;
    switch (step.kind) {
      case "talk": {
        // The first event of the step seats people; the rest of what the
        // town does meanwhile goes by underneath the words.
        this.spread(from, Math.min(to, from + 1), start, start + 1);
        let at = from + 1;
        let t = start + step.lead;
        step.lines.forEach((line, i) => {
          this.spread(at, line.at, i === 0 ? start + 60 : t - 1, t);
          this.cues.push({ t, position: line.at + 1, gate: i === 0 ? step.id : undefined });
          at = Math.max(at, line.at + 1);
          t += line.ms;
        });
        this.spread(at, to, Math.min(t, end - 1), Math.min(t + 400, end));
        return;
      }
      case "turn": {
        const t = start + ms * TURN_AT;
        this.spread(from, step.at, start, start + ms * 0.2);
        this.cues.push({ t, position: step.at + 1 });
        this.spread(step.at + 1, to, start + ms * 0.8, end);
        return;
      }
      case "news": {
        this.spread(from, step.at, start, start + ms * 0.1);
        this.cues.push({ t: start + ms * 0.14, position: step.at + 1 });
        this.spread(step.at + 1, to, start + ms * 0.3, end);
        return;
      }
      case "vote": {
        const votes = step.eligible && !step.absent;
        // Their own ballot is the last event of it, and is cast when the paper
        // drops: whoever comes in before that finds them on their way.
        this.spread(from, votes ? to - 1 : to, start, start + ms * VOTE_AT * 0.9);
        if (votes) this.cues.push({ t: start + ms * VOTE_AT, position: to, gate: ballotGate(step.agentId) });
        return;
      }
      case "card":
        // The date is up before the light starts to move.
        this.spread(from, to, start + ms * 0.12, start + ms * 0.5);
        return;
      case "count":
        this.spread(from, to, start, start + ms * 0.12);
        return;
      default:
        this.spread(from, to, start, start + ms * 0.72);
    }
  }

  private cueAt(t: number): number {
    let lo = 0;
    let hi = this.cues.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cues[mid].t <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  positionAt(t: number): number { return this.cues[this.cueAt(t)].position; }

  /** The gate that stands between two moments, if one does. */
  gateBetween(a: number, b: number): { t: number; id: string } | null {
    for (let i = this.cueAt(a) + 1; i < this.cues.length && this.cues[i].t <= b; i++) {
      const { gate, t } = this.cues[i];
      if (gate) return { t, id: gate };
    }
    return null;
  }

  /** Earliest moment at which `position` events have happened. */
  timeAt(position: number): number {
    if (position <= 0) return 0;
    if (position >= this.events) return this.ms;
    let lo = 0;
    let hi = this.cues.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cues[mid].position >= position) hi = mid;
      else lo = mid + 1;
    }
    return this.cues[lo].t;
  }

  stepAt(t: number): Placed | null {
    let lo = 0;
    let hi = this.placed.length - 1;
    if (hi < 0) return null;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.placed[mid].start <= t) lo = mid;
      else hi = mid - 1;
    }
    return this.placed[lo];
  }

  /** The step that owns an event. */
  stepOf(position: number): Placed | null {
    return this.placed.find((p) => position >= p.step.from && position < p.step.to) ?? this.placed[this.placed.length - 1] ?? null;
  }

  captionAt(t: number): Caption | null {
    const p = this.stepAt(t);
    if (!p) return null;
    const { step } = p;
    const into = t - p.start;
    const say = (part: string, text: string | undefined): Caption | null =>
      (text ? { id: `${p.index}:${part}`, text, kind: "narration" } : null);
    switch (step.kind) {
      case "card":
        return { id: `${p.index}:card`, text: step.title, line: step.line, day: step.day, kind: "card" };
      case "talk": {
        const spoken = step.lead + step.lines.reduce((s, l) => s + l.ms, 0);
        if (into < step.lead - 250) return say("setup", step.setup);
        return into >= spoken + 250 ? say("after", step.after) : null;
      }
      case "turn":
        if (into < step.ms * TURN_AT - 200) return say("setup", step.setup);
        return into >= step.ms * (TURN_AT + 0.14) ? say("after", step.after) : null;
      case "news":
        return into > step.ms * 0.06 && (!step.reaction || into < step.ms * NEWS_SHARE) ? say("news", step.title) : null;
      case "vote":
      case "count":
        return into > 300 ? say(step.kind, step.title) : null;
      default:
        return null;
    }
  }

  /** The line being spoken at an event, if the cut keeps it. */
  lineAt(event: number): { line: StoryLine; talk: Extract<StoryStep, { kind: "talk" }>; last: boolean } | null {
    const p = this.stepOf(event);
    if (p?.step.kind !== "talk") return null;
    const talk = p.step;
    const i = talk.lines.findIndex((l) => l.at === event);
    return i < 0 ? null : { line: talk.lines[i], talk, last: Boolean(talk.lines[i].key) || i === talk.lines.length - 1 };
  }
}
