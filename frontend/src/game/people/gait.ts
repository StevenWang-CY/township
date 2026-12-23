/**
 * gait — how a body travels a route.
 *
 * The nav grid hands over straight legs and right-angle corners. People do
 * not walk like that: they lean into the first step, round the corner of a
 * hedge, and ease up as they arrive. A `Walk` turns a route into motion with
 * a speed that respects acceleration and braking, corners cut to a small
 * radius, and a facing that changes where a person would actually turn.
 *
 * Time is supplied by the caller, so a paused scene stands still, a held
 * walker simply is not advanced, and the same steps always give the same
 * path. Pure module: no Phaser.
 */
import type { Pt } from "../NavGrid";

export type Facing = "down" | "left" | "right" | "up";

/** World px per second at an unhurried town pace: 16 px is a metre here, so
 *  three easy steps a second on a 12 px step. Anything faster reads as rush. */
export const WALK_SPEED = 38;
/** The most a late resident hurries (they still never sprint). */
export const HURRY = 1.4;
/** Half a second to reach walking pace, a little less to come to rest. */
const ACCEL = 84;
const BRAKE = 100;
/** Corner radius. Small enough to stay inside the grid's body clearance. */
const CORNER = 7;

interface Leg {
  x: number;
  y: number;
  len: number;
  /** Distance from the start of the walk to the end of this leg. */
  end: number;
  ux: number;
  uy: number;
}

export function facingOf(dx: number, dy: number, keep: Facing = "down"): Facing {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 1e-4 && ay < 1e-4) return keep;
  // Near the diagonal a walker keeps the way they were already facing, so a
  // rounded corner turns once instead of flickering.
  if (Math.abs(ax - ay) < 0.18 * (ax + ay)) return keep;
  return ax > ay ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

/** Replace each corner with a short arc, keeping the first and last points. */
export function roundCorners(from: Pt, path: readonly Pt[], radius = CORNER): Pt[] {
  const pts = [from, ...path];
  if (pts.length < 3) return path.map((p) => ({ x: p.x, y: p.y }));
  const out: Pt[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const la = Math.hypot(b.x - a.x, b.y - a.y);
    const lc = Math.hypot(c.x - b.x, c.y - b.y);
    const cross = Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x));
    const r = Math.min(radius, la / 2, lc / 2);
    if (r < 1.5 || cross < 1e-3) {
      out.push({ x: b.x, y: b.y });
      continue;
    }
    const s = { x: b.x + ((a.x - b.x) / la) * r, y: b.y + ((a.y - b.y) / la) * r };
    const e = { x: b.x + ((c.x - b.x) / lc) * r, y: b.y + ((c.y - b.y) / lc) * r };
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const u = 1 - t;
      out.push({ x: u * u * s.x + 2 * u * t * b.x + t * t * e.x, y: u * u * s.y + 2 * u * t * b.y + t * t * e.y });
    }
  }
  const last = pts[pts.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

/** Longest single step of the integration: corners and braking stay true. */
const STRIDE_MS = 100;

export class Walk {
  readonly length: number;
  /** Where this walk ends. */
  readonly goal: Pt;
  /** Share of their pace they allow themselves just now. 0 is waiting for
   *  somebody to pass. */
  limit = 1;
  private readonly legs: Leg[] = [];
  private at = 0;
  private leg = 0;
  private speed: number;
  private x: number;
  private y: number;
  private face: Facing;

  constructor(
    from: Pt,
    path: readonly Pt[],
    /** Cruising speed, px per second. */
    readonly pace: number,
    opts: { facing?: Facing; speed?: number; corner?: number } = {},
  ) {
    this.x = from.x;
    this.y = from.y;
    this.face = opts.facing ?? "down";
    // A change of route mid-stride keeps the speed already gained.
    this.speed = Math.min(pace, Math.max(0, opts.speed ?? 0));
    let px = from.x;
    let py = from.y;
    let end = 0;
    for (const p of roundCorners(from, path, opts.corner)) {
      const dx = p.x - px;
      const dy = p.y - py;
      const len = Math.hypot(dx, dy);
      if (len < 0.05) continue;
      end += len;
      this.legs.push({ x: p.x, y: p.y, len, end, ux: dx / len, uy: dy / len });
      px = p.x;
      py = p.y;
    }
    this.length = end;
    const last = path[path.length - 1] ?? from;
    this.goal = { x: last.x, y: last.y };
    if (this.legs.length > 0) this.face = facingOf(this.legs[0].ux, this.legs[0].uy, this.face);
  }

  get done(): boolean { return this.leg >= this.legs.length; }
  get position(): Pt { return { x: this.x, y: this.y }; }
  get facing(): Facing { return this.face; }
  get currentSpeed(): number { return this.speed; }
  get remaining(): number { return Math.max(0, this.length - this.at); }
  /** Unit heading of the leg underfoot, or null once arrived. */
  get heading(): Pt | null {
    const l = this.legs[this.leg];
    return l ? { x: l.ux, y: l.uy } : null;
  }

  /** Advance by `ms`, however long that is: a slow device or a fast replay
   *  takes several strides at once and still arrives on time. Returns the
   *  ground covered. */
  step(ms: number): number {
    let covered = 0;
    for (let left = ms; left > 0 && !this.done; left -= STRIDE_MS) covered += this.stride(Math.min(STRIDE_MS, left) / 1000);
    return covered;
  }

  private stride(dt: number): number {
    // Never faster than can still be braked away before the goal.
    const brake = Math.sqrt(2 * BRAKE * this.remaining);
    const want = Math.min(this.pace * this.limit, Math.max(9, brake));
    this.speed = want > this.speed
      ? Math.min(want, this.speed + ACCEL * dt)
      : Math.max(want, this.speed - BRAKE * 1.5 * dt);
    let left = Math.min(this.remaining, this.speed * dt);
    const covered = left;
    while (left > 0 && !this.done) {
      const l = this.legs[this.leg];
      const room = l.end - this.at;
      if (left < room - 1e-6) {
        this.at += left;
        this.x += l.ux * left;
        this.y += l.uy * left;
        left = 0;
      } else {
        this.at = l.end;
        this.x = l.x;
        this.y = l.y;
        left -= room;
        this.leg += 1;
      }
    }
    if (this.remaining < 0.05) {
      this.leg = this.legs.length;
      this.x = this.goal.x;
      this.y = this.goal.y;
    }
    const h = this.heading;
    if (h) this.face = facingOf(h.x, h.y, this.face);
    return covered;
  }
}

/**
 * The pace that gets someone there in `budgetMs`, between their own stride
 * and a hurry. People who are late walk faster; nobody teleports.
 */
export function paceFor(distance: number, stride: number, budgetMs?: number): number {
  if (!budgetMs || budgetMs <= 0) return stride;
  const need = distance / Math.max(0.4, budgetMs / 1000 - 0.5);
  return Math.min(stride * HURRY, Math.max(stride, need));
}
