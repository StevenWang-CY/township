/**
 * faces — where the turning points put their portraits.
 *
 * A face goes on the crossing it belongs to. When two would touch, the one
 * that matters more keeps its place and the other steps aside, tied to its
 * crossing by a line; when there is no room at all it stays a bare crossing.
 */
import type { Crossing } from "./stream";

export interface PlacedFace {
  turn: Crossing;
  x: number;
  y: number;
  /** It had to step aside. */
  moved: boolean;
}

const STEPS_ASIDE = [
  [0, 0], [0, -0.5], [0, 0.5], [0, -1], [0, 1], [0, -1.5], [0, 1.5], [0, -2], [0, 2], [0, -3], [0, 3], [0.7, -1], [0.7, 1], [-0.7, -1], [-0.7, 1],
] as const;

export function placeFaces(turns: readonly Crossing[], opts: {
  size: number;
  width: number;
  depth: number;
  weigh: (t: Crossing) => number;
  most: number;
}): PlacedFace[] {
  const { size, width, depth, most } = opts;
  const half = size / 2;
  const placed: PlacedFace[] = [];
  const free = (x: number, y: number) =>
    x >= half && x <= width + half && y >= half && y <= depth - half
    && placed.every((p) => Math.abs(p.x - x) >= size || Math.abs(p.y - y) >= size);
  const order = [...turns].sort((a, b) => opts.weigh(b) - opts.weigh(a) || a.column - b.column || a.y - b.y);
  for (const turn of order) {
    if (placed.length >= most) break;
    // Up and down first: sideways would put someone on another day.
    for (const [dx, dy] of STEPS_ASIDE) {
      const x = turn.x + dx * size;
      const y = Math.max(half, Math.min(depth - half, turn.y + dy * size));
      if (!free(x, y)) continue;
      placed.push({ turn, x, y, moved: Math.hypot(x - turn.x, y - turn.y) > half });
      break;
    }
  }
  return placed;
}
