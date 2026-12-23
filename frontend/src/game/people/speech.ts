/**
 * speech — who is saying what, on this stage, right now.
 *
 * The board holds the lines being spoken; it draws nothing. The DOM overlay
 * sets them in real type beside the speaker, and each sprite moves its mouth
 * for as long as its line is being said. A line can be several pages long:
 * whole sentences, one breath at a time.
 */
import Phaser from "phaser";

export type SpeechTone = "positive" | "negative" | "neutral";
/** `line` is staged dialogue, `remark` a passing comment, `thought` unspoken. */
export type SpeechKind = "line" | "remark" | "thought";

export interface SpeechCue {
  id: number;
  agentId: string;
  /** Pages of complete sentences, shown one after another. */
  pages: string[];
  /** English for each page, when it is in another language. */
  gloss?: string[];
  /** Milliseconds each page is held. */
  holds: number[];
  kind: SpeechKind;
  tone: SpeechTone;
  /** Scene time the first page appeared. */
  from: number;
  until: number;
}

/** Comfortable reading pace for a moving scene, characters per second. */
export const READING_CPS = 17;
/** How fast words are said: a little ahead of the reader. */
export const SPEAKING_CPS = 23;
/** Share of a page's time that may be spent saying it. */
const SAID_BY = 0.8;

/** How long a page must stay up to be read. */
export function readingTime(text: string): number {
  return Math.round(Math.max(1500, 650 + (text.length / READING_CPS) * 1000));
}

export class SpeechBoard {
  private cues: SpeechCue[] = [];
  private serial = 0;
  /** Changes whenever a cue is added or removed. */
  version = 0;

  static of(scene: Phaser.Scene): SpeechBoard {
    const known = scene.data?.get("speech-board") as SpeechBoard | undefined;
    if (known) return known;
    const board = new SpeechBoard();
    scene.data?.set("speech-board", board);
    return board;
  }

  say(
    agentId: string,
    pages: string[],
    now: number,
    opts: { kind?: SpeechKind; tone?: SpeechTone; holdMs?: number; gloss?: string[] } = {},
  ): SpeechCue | null {
    const clean = pages.map((p) => p.trim()).filter(Boolean);
    if (clean.length === 0) return null;
    const natural = clean.map(readingTime);
    const total = natural.reduce((a, b) => a + b, 0);
    // A caller that owns the pacing (the projector) stretches or trims the
    // pages together, so the turn ends exactly when the next one begins.
    const scale = opts.holdMs ? opts.holdMs / total : 1;
    const holds = natural.map((ms) => ms * scale);
    this.clear(agentId);
    const cue: SpeechCue = {
      id: ++this.serial,
      agentId,
      pages: clean,
      gloss: opts.gloss?.length === clean.length ? opts.gloss : undefined,
      holds,
      kind: opts.kind ?? "remark",
      tone: opts.tone ?? "neutral",
      from: now,
      until: now + holds.reduce((a, b) => a + b, 0),
    };
    this.cues.push(cue);
    this.version += 1;
    return cue;
  }

  /** Drop what has been said. Returns true when anything changed. */
  expire(now: number): boolean {
    const live = this.cues.filter((c) => c.until > now);
    if (live.length === this.cues.length) return false;
    this.cues = live;
    this.version += 1;
    return true;
  }

  clear(agentId?: string): void {
    const live = agentId === undefined ? [] : this.cues.filter((c) => c.agentId !== agentId);
    if (live.length === this.cues.length) return;
    this.cues = live;
    this.version += 1;
  }

  all(): readonly SpeechCue[] { return this.cues; }
  of(agentId: string): SpeechCue | undefined { return this.cues.find((c) => c.agentId === agentId); }

  /** Which page is up at `now`, and how much of it has been spoken (0..1). */
  static progress(cue: SpeechCue, now: number): { page: number; spoken: number } {
    let t = now - cue.from;
    for (let i = 0; i < cue.pages.length; i++) {
      if (t < cue.holds[i] || i === cue.pages.length - 1) {
        const say = Math.min(cue.holds[i] * SAID_BY, (cue.pages[i].length / SPEAKING_CPS) * 1000);
        return { page: i, spoken: say <= 0 ? 1 : Math.max(0, Math.min(1, t / say)) };
      }
      t -= cue.holds[i];
    }
    return { page: cue.pages.length - 1, spoken: 1 };
  }
}
