/**
 * formation — where people stand when they talk, and what that says.
 *
 * Distance is the cheapest acting there is. Friends lean in to 18 px; people
 * at odds keep 34. A ring always opens toward the viewer, nobody stands
 * directly in front of anyone else, and the person whose mind this talk will
 * change is the one who faces us. Pure module: positions from facts, so a
 * seek always finds the same people standing the same way.
 */
import type { Facing } from "../people/gait";

export interface Pt { x: number; y: number }
export interface Place extends Pt { facing: Facing }

const NEAR = 18;
const FAR = 34;

export interface Bond {
  /** Same option, or both undecided. */
  agree: boolean;
  /** Both decided, for different options. */
  opposed: boolean;
  /** How often these two have talked before. */
  before?: number;
}

/** Affinity from what is on record, before a word is said. */
export function affinity(bond: Bond): number {
  return (bond.agree ? 0.5 : bond.opposed ? -0.4 : 0) + ((bond.before ?? 0) >= 3 ? 0.2 : 0);
}

/** Centre-to-centre distance for an affinity. */
export function gapFor(a: number): number {
  return Math.round(Math.max(NEAR, Math.min(FAR, 26 - 8 * a)));
}

/** A line shifts the air between two people a little. */
export function afterLine(a: number, tone: "positive" | "negative" | "neutral"): number {
  const next = a + (tone === "positive" ? 0.15 : tone === "negative" ? -0.25 : 0);
  return Math.max(-1, Math.min(1, next));
}

/** Offsets from the middle of the group, west to east. `turned` is the index
 *  of whoever should face the viewer, if anyone. */
export function ring(count: number, gap: number, opts: { contest?: boolean; turned?: number } = {}): Place[] {
  const half = gap / 2;
  if (count <= 1) return [{ x: 0, y: 0, facing: "down" }];
  if (count === 2) {
    if (opts.contest) return [{ x: -half, y: 0, facing: "right" }, { x: half, y: 0, facing: "left" }];
    // The friendly cheat: one in profile, the other open to us. Whoever is
    // turned stands a touch further back so both silhouettes stay whole.
    const turned = opts.turned === 0 ? 0 : 1;
    return [
      { x: -half, y: turned === 0 ? -2 : 0, facing: turned === 0 ? "down" : "right" },
      { x: half, y: turned === 1 ? -2 : 0, facing: turned === 1 ? "down" : "left" },
    ];
  }
  const wide = Math.max(1, gap / 22);
  const at = (x: number, y: number, facing: Facing): Place => ({ x: Math.round(x * wide), y, facing });
  if (count === 3) return [at(-18, 0, "right"), at(0, -14, "down"), at(18, 0, "left")];
  if (count === 4) return [at(-27, 0, "right"), at(-10, -15, "down"), at(11, -15, "down"), at(27, 0, "left")];
  return [
    at(-34, 0, "right"), at(-19, -16, "down"), at(0, -20, "down"), at(19, -16, "down"), at(34, 0, "left"),
    ...Array.from({ length: count - 5 }, (_, i) => at(i % 2 === 0 ? -50 - i * 8 : 50 + i * 8, -10, i % 2 === 0 ? "right" as const : "left" as const)),
  ];
}

/** Someone within earshot who has stopped pretending not to listen. */
export function earshot(side: -1 | 1, gap: number, index = 0): Place {
  return { x: side * (gap / 2 + 34 + index * 15), y: -10 - index * 4, facing: side < 0 ? "right" : "left" };
}

/** Pick a gap that keeps every place on legal ground, closing in if it must. */
export function fit(mid: Pt, places: Place[], ok: (x: number, y: number) => boolean): Place[] | null {
  for (const squeeze of [1, 0.85, 0.7]) {
    const out = places.map((p) => ({ x: Math.round(mid.x + p.x * squeeze), y: Math.round(mid.y + p.y * squeeze), facing: p.facing }));
    if (out.every((p) => ok(p.x, p.y))) return out;
  }
  return null;
}
