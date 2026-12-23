/**
 * route — the way from one town to the next, across the map.
 *
 * The painter's own roads and rails when the map records them. Otherwise the
 * line somebody would draw with a finger: out along the street, over, and in
 * along the street at the other end. Pure module.
 */
import type { TownId } from "../../types/messages";
import type { Rect } from "./glass";
import type { AtlasPoint, OverworldAtlas } from "./overworld";

interface Way {
  /** SVG path data, from the town left to the town reached. */
  d: string;
  kind: "rail" | "road";
  /** Everything the journey passes, the two painted towns included. */
  bounds: Rect;
}

/** Bends are rounded this far back from the corner, in map pixels. */
const BEND = 26;

/** A polyline with its corners turned instead of cut. */
export function rounded(points: readonly AtlasPoint[], bend = BEND): string {
  const [first, ...rest] = points;
  let d = `M${first[0]} ${first[1]}`;
  rest.forEach(([x, y], i) => {
    const next = rest[i + 1];
    if (!next) { d += `L${x} ${y}`; return; }
    const [px, py] = points[i];
    const back = (tx: number, ty: number) => {
      const away = Math.hypot(tx - x, ty - y) || 1;
      const k = Math.min(bend, away / 2) / away;
      return `${(x + (tx - x) * k).toFixed(1)} ${(y + (ty - y) * k).toFixed(1)}`;
    };
    d += `L${back(px, py)}Q${x} ${y} ${back(next[0], next[1])}`;
  });
  return d;
}

/** Where people set out from: the middle of the street at the town's foot. */
const street = ({ x, y, w, h }: Rect): AtlasPoint => [x + w / 2, y + h - 24];

function around(rects: readonly Rect[], points: readonly AtlasPoint[]): Rect {
  const xs = [...rects.flatMap((r) => [r.x, r.x + r.w]), ...points.map((p) => p[0])];
  const ys = [...rects.flatMap((r) => [r.y, r.y + r.h]), ...points.map((p) => p[1])];
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function wayBetween(atlas: OverworldAtlas, from: TownId, to: TownId): Way | null {
  const a = atlas.sites.find((s) => s.id === from)?.pad;
  const b = atlas.sites.find((s) => s.id === to)?.pad;
  if (!a || !b || from === to) return null;
  const drawn = atlas.routes.find(({ between }) => between.includes(from) && between.includes(to));
  if (drawn) {
    const line = drawn.between[0] === from ? drawn.line : [...drawn.line].reverse();
    return { d: rounded(line), kind: drawn.kind, bounds: around([a, b], line) };
  }
  const [x1, y1] = street(a);
  const [x2, y2] = street(b);
  // Mostly across: leave and arrive along the street. Mostly up and down:
  // swing out to one side, so the line never runs through the rooftops.
  const across = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
  const reach = across ? (x2 - x1) * 0.45 : Math.sign(x2 - x1 || 1) * Math.max(a.w, 120) * 0.75;
  const d = across
    ? `M${x1} ${y1}C${x1 + reach} ${y1} ${x2 - reach} ${y2} ${x2} ${y2}`
    : `M${x1} ${y1}C${x1 + reach} ${y1 + (y2 - y1) * 0.2} ${x2 + reach} ${y2 - (y2 - y1) * 0.2} ${x2} ${y2}`;
  return { d, kind: "road", bounds: around([a, b], [[x1 + reach, y1], [x2, y2]]) };
}

/** Which way a signpost in one town should point to reach another. */
export function pointsTo(atlas: OverworldAtlas, from: TownId, to: TownId): "left" | "right" {
  const a = atlas.sites.find((s) => s.id === from)?.pad;
  const b = atlas.sites.find((s) => s.id === to)?.pad;
  return a && b && b.x + b.w / 2 < a.x + a.w / 2 ? "left" : "right";
}
