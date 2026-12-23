/**
 * street — somewhere to try out what people do, without a picture of it.
 *
 * Walkers have legs and a pace, and time passes when a test says so. Enough
 * of a resident's body for the modules that send people about.
 */
interface Pt { x: number; y: number }
interface Timer { at: number; then: () => void }

/** Pixels a second: an unhurried walk. */
const PACE = 38;
/** One frame of a test. */
const FRAME_MS = 50;

export class Clock {
  now = 0;
  private timers: Timer[] = [];

  /** Phaser's own shape, as far as anybody here uses it. */
  readonly time = {
    delayedCall: (ms: number, then: () => void) => {
      const timer = { at: this.now + ms, then };
      this.timers.push(timer);
      return { remove: () => { this.timers = this.timers.filter((t) => t !== timer); }, hasDispatched: false };
    },
  };

  /** Let `ms` go by, a frame at a time. */
  run(ms: number, frame: (ms: number) => void = () => {}): void {
    for (const end = this.now + ms; this.now < end;) {
      this.now += FRAME_MS;
      const due = this.timers.filter((t) => t.at <= this.now);
      this.timers = this.timers.filter((t) => t.at > this.now);
      for (const t of due) t.then();
      frame(FRAME_MS);
    }
  }
}

export class Walker {
  active = true;
  visible = true;
  decided = false;
  activity = "idle";
  currentDirection = "down";
  goal: Pt | null = null;
  readonly stamps: string[] = [];
  private then?: () => void;

  constructor(readonly agentId: string, public x: number, public y: number, public optionId = "yes") {}

  moveToPosition(x: number, y: number, then?: () => void): void {
    if (Math.hypot(x - this.x, y - this.y) < 5) return then?.();
    this.goal = { x, y };
    this.then = then;
  }

  tick(ms: number): void {
    if (!this.goal) return;
    const [dx, dy] = [this.goal.x - this.x, this.goal.y - this.y];
    const left = Math.hypot(dx, dy);
    const step = (PACE * ms) / 1000;
    if (left > step) {
      this.x += (dx * step) / left;
      this.y += (dy * step) / left;
      return;
    }
    Object.assign(this, this.goal);
    this.goal = null;
    const { then } = this;
    this.then = undefined;
    then?.();
  }

  stopAt(x: number, y: number): void { Object.assign(this, { x, y }); this.goal = null; this.then = undefined; }
  setDecided(option: string | null, how = "silent"): void { this.decided = option !== null; if (option !== null) this.stamps.push(how); }
  setActivity(activity: string): void { this.activity = activity; }

  isWalking(): boolean { return this.goal !== null; }
  isDecided(): boolean { return this.decided; }
  isIndoors(): boolean { return false; }
  getActivity(): string { return this.activity; }
  getReservedTarget(): Pt | null { return this.goal; }
  getStance() { return { optionId: this.optionId, undecided: false, confidence: 60 }; }
  getPace() { return { now: PACE, wanted: PACE, left: this.goal ? Math.hypot(this.goal.x - this.x, this.goal.y - this.y) : 0 }; }

  setManner(): void {}
  hold(): void {}
  releaseHold(): void {}
  face(): void {}
  faceToward(): void {}
  playGesture(): void {}
  murmur(): void {}
  nudgeTo(): void {}
  nearlyThere(): void {}
  say(): null { return null; }
}
