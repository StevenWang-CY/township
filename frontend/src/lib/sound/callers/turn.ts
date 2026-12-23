/** What a caller is told each time it is asked whether it has anything to add. */
import type { Desk, Strip } from "../desk.ts";
import type { Layer, Mix } from "../mix.ts";
import type { Heard, Pt } from "../place.ts";
import type { Shelf } from "../shelf.ts";
import type { Scene } from "../types.ts";

export interface Turn {
  /** Context time, and how far ahead to book. */
  now: number;
  until: number;
  scene: Readonly<Scene>;
  mix: Mix;
  desk: Desk;
  shelf: Shelf;
  strips: Readonly<Record<Layer, Strip>>;
  /** Where something is from here. Without a map: `side`, at a middling
   *  distance. `floor` keeps a voice from ever going quite out of earshot. */
  where(at: Pt | undefined, side: number, floor?: number): Heard;
}

export interface Caller {
  /** Book whatever is due before `until`; nothing in the past. */
  tick(turn: Turn): void;
}

/** Room to build a sound before it is due. */
export const LEAD = 0.03;
