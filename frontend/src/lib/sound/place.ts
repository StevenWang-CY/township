/**
 * place: where a sound is, for someone on a bench in the middle of the view.
 *
 * The map is in world pixels (16 to a metre). The bench stands back from the
 * picture by a little under half its width, so coming closer brings everyone
 * nearer, and a robin stays in its tree while the camera moves. Pure module.
 */
import { clamp } from "./dsp.ts";

export interface Pt { x: number; y: number }
export interface View { x: number; y: number; width: number; height: number }
export interface Heard {
  /** -1 left, 1 right. */
  x: number;
  /** 0 out of earshot, 1 right here. */
  near: number;
}

/** A town's own sounds, and where they stand. */
export interface Places {
  station?: Pt;
  church?: Pt;
  water: Pt[];
  /** Porches and tables: where people sit and talk of an evening. */
  homes: Pt[];
  trees: Pt[];
}

/** View widths, world px, of the whole town and of one face. */
const WIDE = 1200;
const CLOSE = 240;

/** 0 for the whole town, 1 as near as the camera comes. */
export const closenessOf = (view: View): number =>
  clamp(Math.log(WIDE / Math.max(1, view.width)) / Math.log(WIDE / CLOSE));

export function hear(view: View, at: Pt): Heard {
  const half = Math.max(1, view.width / 2);
  const dx = at.x - (view.x + half);
  const dy = at.y - (view.y + view.height / 2);
  return {
    // Nothing outdoors is ever only in one ear.
    x: clamp(dx / half, -1, 1) * 0.8,
    near: clamp(100 / Math.hypot(dx, dy, view.width * 0.42)),
  };
}

interface Landmark { name: string; type: string; x: number; y: number; width: number; height: number }
interface Anchor { kind: string; x: number; y: number }

const middle = (l: Landmark): Pt => ({ x: l.x + l.width / 2, y: l.y + l.height / 2 });

/** What can be heard in a town, from its landmarks and the anchors on its map. */
export function placesFor(landmarks: readonly Landmark[], anchors: readonly Anchor[] = []): Places {
  const first = (test: (l: Landmark) => boolean) => { const l = landmarks.find(test); return l && middle(l); };
  const all = (kind: string) => anchors.filter((a) => a.kind === kind).map(({ x, y }) => ({ x, y }));
  const foam = all("water-foam");
  return {
    // A bus stop is transport too, but no train calls there.
    station: first((l) => l.type === "transport" && /\b(station|depot|terminal)\b/i.test(l.name)),
    // Packages file every house of worship under `church`; only a church has this bell.
    church: first((l) => l.type === "church" && !/temple|mosque|masjid|synagogue|gurdwara|mandir/i.test(l.name)),
    water: foam.length > 0 ? foam : landmarks.filter((l) => l.type === "water" || /\b(lake|river|pond|creek|brook)\b/i.test(l.name)).map(middle),
    homes: landmarks.filter((l) => l.type === "housing" || /restaurant|diner|caf[eé]|tavern|pizz|slice/i.test(l.name)).map(middle),
    trees: all("tree"),
  };
}
