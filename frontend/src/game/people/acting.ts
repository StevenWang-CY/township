/**
 * acting — which pose, which frame, right now.
 *
 * An `Actor` holds what a body is doing in three layers: a stance it settles
 * into (idle, arms folded, reading on a bench), whether it is speaking, and
 * one short gesture over the top. Every tick it answers with a single frame.
 * Walking frames follow the ground covered, not the clock, so a planted foot
 * stays planted at any speed.
 *
 * All timing comes from the resident's own seed: a crowd never breathes,
 * blinks or talks in unison, and a replay is the same twice. Pure module.
 */
import { fnv1a, mulberry32 } from "../../lib/hash.ts";
import { HANDS, type Hands } from "./hands.ts";
import { WALK_FRAMES, cycleLength, poseFrames, type PoseName, type View } from "./poses.ts";
import type { Facing } from "./gait.ts";

/** Poses a body can rest in. */
export type Stance =
  | "idle" | "fold" | "stern" | "think" | "worry" | "sit" | "read" | "phone" | "pray" | "slump"
  | "listen" | "glad" | "moved" | "ballot";
/** One-shot expressions, played over the stance. */
export type Gesture =
  | "nod" | "doubt" | "shake" | "shrug" | "point" | "laugh" | "wave" | "cheer" | "vote" | "stern" | "worry" | "think"
  | "glance" | "glad" | "moved";

export interface Frame {
  pose: PoseName;
  index: number;
  view: View;
  flip: boolean;
}

interface Beat { pose: PoseName; index: number; ms: number }

/** Frame-by-frame scripts; `ms` is how long each frame is held. */
const GESTURES: Record<Gesture, Beat[]> = {
  // One quick nod and a smaller echo: "yes, go on".
  nod: [
    { pose: "nod", index: 0, ms: 210 }, { pose: "nod", index: 1, ms: 150 },
    { pose: "nod", index: 0, ms: 130 }, { pose: "nod", index: 1, ms: 160 },
  ],
  // The same movement at half the speed says something else entirely.
  doubt: [{ pose: "nod", index: 0, ms: 520 }, { pose: "glance", index: 1, ms: 420 }],
  shake: [
    { pose: "shake", index: 0, ms: 130 }, { pose: "shake", index: 1, ms: 130 },
    { pose: "shake", index: 0, ms: 130 }, { pose: "shake", index: 1, ms: 170 },
  ],
  shrug: [{ pose: "shrug", index: 0, ms: 120 }, { pose: "shrug", index: 1, ms: 520 }, { pose: "shrug", index: 0, ms: 160 }],
  point: [{ pose: "point", index: 0, ms: 820 }],
  laugh: [
    { pose: "laugh", index: 0, ms: 120 }, { pose: "laugh", index: 1, ms: 120 },
    { pose: "laugh", index: 0, ms: 120 }, { pose: "laugh", index: 1, ms: 120 },
    { pose: "laugh", index: 0, ms: 140 }, { pose: "laugh", index: 1, ms: 200 },
  ],
  wave: [
    { pose: "wave", index: 0, ms: 150 }, { pose: "wave", index: 1, ms: 150 },
    { pose: "wave", index: 0, ms: 150 }, { pose: "wave", index: 1, ms: 150 },
    { pose: "wave", index: 0, ms: 200 },
  ],
  cheer: Array.from({ length: 10 }, (_, i): Beat => ({ pose: "cheer", index: i & 1, ms: i & 1 ? 190 : 150 })),
  vote: [{ pose: "ballot", index: 0, ms: 300 }, { pose: "vote", index: 0, ms: 280 }, { pose: "vote", index: 1, ms: 300 }, { pose: "nod", index: 0, ms: 180 }],
  stern: [{ pose: "stern", index: 0, ms: 700 }, { pose: "stern", index: 1, ms: 160 }, { pose: "stern", index: 0, ms: 700 }],
  worry: [{ pose: "worry", index: 0, ms: 900 }, { pose: "worry", index: 1, ms: 500 }],
  think: [{ pose: "think", index: 0, ms: 1100 }, { pose: "think", index: 1, ms: 700 }],
  glance: [{ pose: "glance", index: 0, ms: 720 }],
  glad: [{ pose: "glad", index: 0, ms: 520 }, { pose: "glad", index: 2, ms: 160 }, { pose: "glad", index: 0, ms: 520 }],
  moved: [{ pose: "moved", index: 0, ms: 1200 }, { pose: "moved", index: 1, ms: 600 }, { pose: "moved", index: 0, ms: 700 }],
};

export function gestureLength(g: Gesture): number {
  return GESTURES[g].reduce((sum, b) => sum + b.ms, 0);
}

export function viewOf(facing: Facing): { view: View; flip: boolean } {
  if (facing === "left") return { view: "side", flip: true };
  if (facing === "right") return { view: "side", flip: false };
  return { view: facing, flip: false };
}

const BLINK_MS = 110;
/** A hand on its way from one shape to another. */
const SHIFT_MS = 90;
const MUTTER: readonly Hands[] = ["open", "both", "beat", "rest"];

export class Actor {
  facing: Facing = "down";
  /** Reduced motion: hold the pose, skip breath, blink and flourish. */
  still = false;
  /** What the words want of the hands. Null when nobody can hear the words. */
  hands: Hands | null = null;
  private stance: Stance = "idle";
  private speaking = false;
  private queue: Beat[] = [];
  private beatLeft = 0;
  private walked = 0;
  private walking = false;
  private clock: number;
  private nextBlink: number;
  private talkFrame = 0;
  private talkLeft = 0;
  private shape: Hands = "rest";
  private shifting = 0;
  private readonly rng: () => number;
  private readonly cycle: number;
  private readonly breath: number;

  constructor(id: string, private readonly elder = false) {
    this.rng = mulberry32(fnv1a(`acting|${id}`));
    this.cycle = cycleLength(elder);
    this.breath = 2300 + this.rng() * 900;
    this.clock = this.rng() * this.breath;
    this.nextBlink = this.clock + 900 + this.rng() * 4200;
    // Nobody starts on the same foot.
    this.walked = this.rng() < 0.5 ? 0 : this.cycle / 2;
  }

  setStance(stance: Stance): void { this.stance = stance; }
  getStance(): Stance { return this.stance; }

  speak(on: boolean): void {
    if (on && !this.speaking) {
      this.talkLeft = 0;
      this.shape = "rest";
    }
    this.speaking = on;
  }
  isSpeaking(): boolean { return this.speaking; }

  gesture(kind: Gesture): void {
    if (this.still) return;
    this.queue = GESTURES[kind].map((b) => ({ ...b }));
    this.beatLeft = this.queue[0]?.ms ?? 0;
  }
  isGesturing(): boolean { return this.queue.length > 0; }

  /** Drop any gesture and speech at once (a seek, a departure). */
  reset(): void {
    this.queue = [];
    this.speaking = false;
    this.walking = false;
  }

  /** Advance by `ms`, having covered `ground` px of street this tick. */
  step(ms: number, ground: number, moving: boolean): Frame {
    this.clock += ms;
    const { view, flip } = viewOf(this.facing);
    if (moving) {
      this.walking = true;
      this.walked = (this.walked + ground) % this.cycle;
      // Gestures wait: nobody shrugs mid-stride.
      return { pose: "walk", index: Math.floor((this.walked / this.cycle) * WALK_FRAMES) % WALK_FRAMES, view, flip };
    }
    if (this.walking) {
      this.walking = false;
      // The next walk sets off on the other foot from a standing pose.
      this.walked = this.walked < this.cycle / 2 ? this.cycle / 2 : 0;
    }
    const beat = this.advanceGesture(ms);
    if (beat) return { pose: beat.pose, index: beat.index, view, flip };
    if (this.speaking) return { ...this.talk(ms), view, flip };
    return { ...this.rest(), view, flip };
  }

  private advanceGesture(ms: number): Beat | null {
    let left = ms;
    while (this.queue.length > 0) {
      if (this.beatLeft > left) {
        this.beatLeft -= left;
        return this.queue[0];
      }
      left -= this.beatLeft;
      this.queue.shift();
      this.beatLeft = this.queue[0]?.ms ?? 0;
    }
    return null;
  }

  /** Mouths move with syllables; hands move with phrases, and pass through
   *  the middle on their way from one shape to the next. */
  private talk(ms: number): { pose: PoseName; index: number } {
    this.talkLeft -= ms;
    if (this.talkLeft <= 0) {
      this.talkFrame += 1;
      this.talkLeft = 110 + this.rng() * 130;
    }
    if (this.still) return { pose: "speak", index: 0 };
    if (this.stance === "sit") return { pose: "sit", index: this.talkFrame & 1 ? 2 : 0 };
    // Out of earshot, about a second to a phrase, one in four of them with
    // the hands down.
    const phrase = Math.floor(this.talkFrame / 6);
    const want = this.hands ?? MUTTER[phrase % MUTTER.length];
    if (want !== this.shape) {
      this.shape = want;
      this.shifting = SHIFT_MS;
    }
    this.shifting -= ms;
    const shape = this.shifting > 0 ? "beat" : this.shape;
    return { pose: "talk", index: HANDS.indexOf(shape) * 2 + (this.talkFrame & 1) };
  }

  private rest(): { pose: PoseName; index: number } {
    if (this.still) return { pose: this.stance, index: 0 };
    if ((this.stance === "idle" || this.stance === "listen" || this.stance === "glad") && this.clock >= this.nextBlink) {
      if (this.clock < this.nextBlink + BLINK_MS) return { pose: this.stance, index: 2 };
      this.nextBlink = this.clock + 1800 + this.rng() * 4600;
    }
    // The breath: a longer rise than fall.
    const t = (this.clock % this.breath) / this.breath;
    const low = t > 0.6 ? 1 : 0;
    const frames = poseFrames(this.stance);
    // Pages turn and thumbs scroll far less often than lungs fill.
    if (this.stance === "read" || this.stance === "phone") {
      return { pose: this.stance, index: (this.clock % 3400) > 3000 ? 1 : 0 };
    }
    if (this.stance === "think" || this.stance === "worry") {
      return { pose: this.stance, index: (this.clock % 4200) > 2900 ? 1 : 0 };
    }
    return { pose: this.stance, index: Math.min(low, frames - 1) };
  }
}
