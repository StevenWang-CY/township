/**
 * scout — where in a place to set a conversation.
 *
 * What a location scout does before anybody acts. The place itself should be
 * behind the people, so that a talk at the diner looks like one; nothing may
 * hang in front of their faces; the door stays free for whoever needs it. The
 * answer depends on the town alone, so a seek finds everybody in the same
 * spot. Pure module.
 */
import { fnv1a } from "../../lib/hash";
import type { Pt, Rect } from "../NavGrid";
import type { Hidden } from "./Sight";

export interface Site extends Pt {
  /** Higher is better. Only comparable within one place. */
  score: number;
}

export interface Place {
  /** The place as the scenario draws it on the map. */
  box: Rect;
  /** Where one goes in. Open ground has none. */
  door?: Pt;
  /** Middles of the spots the map's author marked for talking. */
  marked: readonly Pt[];
}

export interface Ground {
  /** May somebody stand here? */
  free(x: number, y: number): boolean;
  /** Is this a short walk on the pavement from there? */
  near(from: Pt, to: Pt): boolean;
  hidden(at: Pt): Hidden;
}

/** Sites this much apart in score are as good as each other. */
const AS_GOOD = 0.4;
/** Half the distance between two people talking, at its widest. */
const HALF = 17;
/** Two talks at one place keep this far apart. */
const APART = { x: 72, y: 44 };
const MOST = 6;
/** What it costs a site that somebody there cannot be seen. */
const FACE_COST = 5;
const BODY_COST = 1.4;

export function scout(place: Place, ground: Ground): Site[] {
  const { box, door, marked } = place;
  const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const found: Site[] = [];
  const consider = (x: number, y: number, liking: number) => {
    if (!ground.free(x, y) || !ground.free(x - HALF, y) || !ground.free(x + HALF, y)) return;
    const [west, east] = [ground.hidden({ x: x - HALF + 4, y }), ground.hidden({ x: x + HALF - 4, y })];
    found.push({
      x, y,
      score: liking - FACE_COST * Math.max(west.face, east.face) - BODY_COST * Math.max(west.body, east.body)
        + (marked.some((m) => Math.hypot(m.x - x, m.y - y) < 12) ? 0.25 : 0),
    });
  };

  if (door) {
    // Along the front, close enough that the front is what we see behind
    // them. A district has doors far from its own middle: there, the front
    // is whatever is round this one.
    const inside = door.x > box.x - 16 && door.x < box.x + box.w + 16;
    const [west, east] = inside ? [box.x - 8, box.x + box.w + 8] : [door.x - 48, door.x + 48];
    for (let dy = 0; dy <= 44; dy += 4) {
      for (let dx = -112; dx <= 112; dx += 8) {
        const x = door.x + dx;
        const beyond = Math.max(0, west - x, x - east);
        consider(x, door.y + dy, -Math.abs(dx) / 70 - dy / 36 - beyond / 60 - (Math.abs(dx) < 26 && dy < 16 ? 0.7 : 0));
      }
    }
  } else {
    for (let y = box.y - 24; y <= box.y + box.h + 24; y += 8) {
      for (let x = box.x - 16; x <= box.x + box.w + 16; x += 16) {
        consider(x, y, -Math.hypot((x - middle.x) / Math.max(120, box.w), (y - middle.y) / Math.max(120, box.h)));
      }
    }
  }
  const past = (at: number, from: number, size: number) => Math.max(0, from - at, at - from - size);
  for (const m of marked) consider(m.x, m.y, -Math.hypot(...(door ? [m.x - door.x, m.y - door.y] : [past(m.x, box.x, box.w), past(m.y, box.y, box.h)])) / 50 - (door ? 0 : 0.4));

  // Best first, each with elbow room, and none across the road from its door.
  const sites: Site[] = [];
  for (const s of found.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x)) {
    if (sites.length >= MOST) break;
    if (sites.some((o) => Math.abs(o.x - s.x) < APART.x && Math.abs(o.y - s.y) < APART.y)) continue;
    if (door && !ground.near(door, s)) continue;
    sites.push(s);
  }
  return sites;
}

/** The same people always meet at their own corner of a place, when there is
 *  more than one good one. `sites` best first. */
export function cornerFor(sites: readonly Site[], people: readonly string[]): Site[] {
  const good = sites.filter((s) => s.score >= sites[0].score - AS_GOOD);
  if (good.length < 2) return [...sites];
  const theirs = good[fnv1a([...people].sort().join("+")) % good.length];
  return [theirs, ...sites.filter((s) => s !== theirs)];
}
