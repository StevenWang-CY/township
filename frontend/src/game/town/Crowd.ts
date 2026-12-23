/**
 * Crowd — the small courtesies of a shared pavement.
 *
 * Everybody keeps a little to the right, each by their own habit, and looks a
 * second and a half ahead. Whoever sees that they are about to brush past
 * somebody leans to the side that has the room, as far as it takes and no
 * further; the other one does the same, so two people meeting give half each.
 * Nobody cuts between two people who are talking, or walks in front of them
 * where there is another way: we are watching. Where leaning is not enough
 * somebody waits: people going the same way fall in behind one another, and
 * where two ways cross, whoever has the other on their right eases off until
 * it is clear. Someone standing square in the way is walked around, once;
 * someone left standing at a stranger's elbow soon takes a few steps to one
 * side. All of it sits on top of the planned routes, and a lean never leaves
 * the pavement either.
 */
import type { AgentSprite } from "../AgentSprite";
import type { Pt } from "../NavGrid";
import { fnv1a } from "../../lib/hash";

/** How far ahead people look, in seconds, and from how far off. */
const AHEAD_S = 1.5;
const NEAR = 110;
/** The furthest anyone leans off the line they are walking. */
const LEAN = 14;
/** Shoulder to shoulder; past somebody who is not going to move; and past the
 *  gap between two people talking. */
const ROOM = 15;
const ROOM_STANDING = 14;
/** Somebody who passes this far below whoever is talking, give or take the
 *  second figure, is in front of them as we see it. */
const BEFORE = 15;
const HIDES = 13;
/** Any closer than this is bumping into somebody. */
const BRUSH = 10;
/** What it takes to step off the kerb, and into a hedge. */
const DISLIKE = { good: 0, kerb: 9, none: 200 };
/** This much along the way or less, two people are level. */
const LEVEL = 12;
/** The step between two people walking in file. */
const IN_FILE = 25;
/** Whoever is behind takes it this much easier until there is one. */
const DROP_BACK = 0.55;
/** Nobody waits longer than this for somebody to cross. */
const WAIT_MS = 1600;
/** How much of the way to a better place on the pavement they go at once. The
 *  other one is making room as well. */
const SETTLE = 0.5;
/** Closer than this, two people standing are in each other's way. */
const ELBOW = 28;
const PATIENCE_MS = 400;

export interface CrowdHost {
  bodies(): AgentSprite[];
  player(): AgentSprite | null;
  /** Where they stand is where they belong (a seat, a talk, a queue). */
  anchored(who: AgentSprite): boolean;
  /** Give `from` some room. */
  stepAside(who: AgentSprite, from: AgentSprite): void;
  /** Is this somewhere to put a foot: yes, off the kerb for a moment, or no? */
  footing(x: number, y: number): "good" | "kerb" | "none";
  /** The middle of every conversation people are standing in. */
  talks(): Pt[];
  /** Whoever is standing in one. */
  talking(): Pt[];
}

/** Somebody, as the others see them coming. */
interface Seen { id: string; x: number; y: number; ux: number; uy: number; speed: number; lean: number }

/** How close `w` comes to `o` in the next moments, going at `pace` and leaning
 *  this far to the right, and when. */
function passing(w: Seen, lean: number, pace: number, o: Seen): { gap: number; in: number } {
  const rx = o.x - o.uy * o.lean - w.x + w.uy * lean;
  const ry = o.y + o.ux * o.lean - w.y - w.ux * lean;
  const vx = o.ux * o.speed - w.ux * pace;
  const vy = o.uy * o.speed - w.uy * pace;
  const vv = vx * vx + vy * vy;
  const t = vv < 1 ? 0 : Math.min(AHEAD_S, Math.max(0, -(rx * vx + ry * vy) / vv));
  return { gap: Math.hypot(rx + vx * t, ry + vy * t), in: t };
}

export class Crowd {
  private walkClock = 0;
  private spaceClock = 0;
  private readonly crowded = new Map<string, number>();
  private readonly leans = new Map<string, number>();
  private readonly waits = new Map<string, number>();

  constructor(private readonly host: CrowdHost) {}

  update(ms: number): void {
    this.walkClock += ms;
    this.spaceClock += ms;
    if (this.walkClock >= 100) { this.walkClock = 0; this.courtesy(); }
    if (this.spaceClock >= 200) { this.makeSpace(this.spaceClock); this.spaceClock = 0; }
  }

  private courtesy(): void {
    const player = this.host.player();
    const about = this.host.bodies().filter((b) => b.active && !b.isIndoors());
    const seen = new Map<AgentSprite, Seen>();
    const others: Seen[] = [];
    for (const b of about) {
      const way = b.isWalking() ? b.getWalkVector() : null;
      const one: Seen = {
        id: b.agentId, x: b.x, y: b.y, ux: way?.x ?? 0, uy: way?.y ?? 0,
        speed: way ? b.getPace().now : 0, lean: way ? this.leans.get(b.agentId) ?? 0 : 0,
      };
      if (!way) this.leans.delete(b.agentId);
      seen.set(b, one);
      others.push(one);
      const mate = b.getCompanionPoint();
      if (mate) others.push({ ...one, x: mate.x, y: mate.y, lean: 0 });
    }
    const talks = this.host.talks();
    const talking = this.host.talking();
    for (const b of about) {
      const w = seen.get(b) as Seen;
      if (b !== player && (w.ux !== 0 || w.uy !== 0)) this.mind(b, w, others, talks, talking);
    }
    for (const kept of [this.leans, this.waits]) {
      if (kept.size > about.length) for (const id of kept.keys()) if (!about.some((b) => b.agentId === id)) kept.delete(id);
    }
  }

  /** One walker looks up. */
  private mind(b: AgentSprite, w: Seen, others: readonly Seen[], talks: readonly Pt[], talking: readonly Pt[]): void {
    const { wanted, left } = b.getPace();
    const near = others.filter((o) => {
      if (o.id === w.id || Math.abs(o.x - w.x) > NEAR || Math.abs(o.y - w.y) > NEAR) return false;
      const along = (o.x - w.x) * w.ux + (o.y - w.y) * w.uy;
      // Whoever comes up from behind does the minding.
      return along > -LEVEL;
    });
    const midst = talks.filter((t) => Math.hypot(t.x - w.x, t.y - w.y) < NEAR)
      .map((t): Seen => ({ id: "", x: t.x, y: t.y, ux: 0, uy: 0, speed: 0, lean: 0 }));

    // Room at the end of the walk is for standing in: come off it straight.
    const most = Math.min(LEAN, 2 + left * 0.5);
    const habit = Math.min(most, 1 + (fnv1a(w.id) % 5));
    const strain = (lean: number): number => {
      let sum = 0.06 * (lean - habit) ** 2 + 0.03 * (lean - w.lean) ** 2 + (lean < 0 ? 1.5 : 0);
      const press = (o: Seen, room: number, weight: number) => {
        const p = passing(w, lean, wanted, o);
        const short = room - p.gap;
        if (short > 0) sum += weight * short * short * (1 - (0.5 * p.in) / AHEAD_S);
      };
      for (const o of near) press(o, o.ux === 0 && o.uy === 0 ? ROOM_STANDING : ROOM, 1);
      for (const t of midst) press(t, ROOM_STANDING, 0.8);
      // Look where the lean would put the next few steps.
      for (const k of [0, 10, 20]) if (k <= left) sum += DISLIKE[this.host.footing(w.x + w.ux * k - w.uy * lean, w.y + w.uy * k + w.ux * lean)];
      return sum;
    };
    let best = habit;
    let least = strain(habit);
    for (let lean = -Math.floor(most); lean <= most; lean += 2) {
      const s = strain(lean);
      if (s < least - 1e-6) { least = s; best = lean; }
    }

    let share = 1;
    let crossed = false;
    let blocked = false;
    for (const o of near) {
      const rx = o.x - w.x;
      const ry = o.y - w.y;
      const along = rx * w.ux + ry * w.uy;
      const p = passing(w, best, wanted, o);
      if (o.ux === 0 && o.uy === 0) {
        blocked ||= along > 4 && along < NEAR / 2 && p.gap < BRUSH;
        continue;
      }
      const same = o.ux * w.ux + o.uy * w.uy;
      if (same > 0.6) {
        const abreast = Math.abs(-rx * w.uy + ry * w.ux + o.lean - best);
        if (abreast < BRUSH + 1 && along < IN_FILE && (along > 3 || (along > -3 && fnv1a(w.id) > fnv1a(o.id)))) share = Math.min(share, DROP_BACK);
      } else if (same > -0.6 && p.in < 1.2 && p.gap < ROOM - 2 && -rx * w.uy + ry * w.ux > 0) crossed = true;
    }
    const waited = crossed ? (this.waits.get(w.id) ?? 0) + 100 : 0;
    this.waits.set(w.id, waited);
    if (crossed && waited < WAIT_MS) share = 0;
    if (!b.hasDetoured()) {
      // Round all of them at once, not round one into the next.
      const standing = near.filter((o) => o.ux === 0 && o.uy === 0).map(({ x, y }) => ({ x, y, r: 13 }));
      if (blocked && b.detour(standing)) return;
      const fronts = talking.map(({ x, y }): Seen => ({ id: "", x, y: y + BEFORE, ux: 0, uy: 0, speed: 0, lean: 0 }))
        .filter((t) => Math.hypot(t.x - w.x, t.y - w.y) < NEAR);
      const hides = fronts.some((t) => (t.x - w.x) * w.ux + (t.y - w.y) * w.uy > 4 && passing(w, best, wanted, t).gap < HIDES);
      if (hides && b.detour([...standing, ...fronts.map(({ x, y }) => ({ x, y, r: HIDES }))])) return;
    }
    w.lean += (best - w.lean) * SETTLE;
    this.leans.set(w.id, w.lean);
    b.easeOff(share);
    b.giveWay(-w.uy * w.lean, w.ux * w.lean);
  }

  private makeSpace(ms: number): void {
    const player = this.host.player();
    const standing = this.host.bodies().filter((b) => b !== player && b.active && !b.isIndoors() && !b.isWalking());
    const still = new Set<string>();
    for (let i = 0; i < standing.length; i++) {
      for (let j = i + 1; j < standing.length; j++) {
        const [a, b] = [standing[i], standing[j]];
        if (Math.hypot(a.x - b.x, a.y - b.y) >= ELBOW) continue;
        const goes = !this.host.anchored(b) ? b : !this.host.anchored(a) ? a : null;
        if (!goes || still.has(goes.agentId)) continue;
        still.add(goes.agentId);
        const waited = (this.crowded.get(goes.agentId) ?? 0) + ms;
        this.crowded.set(goes.agentId, waited);
        if (waited < PATIENCE_MS) continue;
        this.crowded.delete(goes.agentId);
        this.host.stepAside(goes, goes === a ? b : a);
      }
    }
    for (const id of this.crowded.keys()) if (!still.has(id)) this.crowded.delete(id);
  }
}
