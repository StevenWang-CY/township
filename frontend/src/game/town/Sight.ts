/**
 * Sight — what stands in front of whom.
 *
 * Trees, flags, signs and roofs are drawn over whoever is behind them. For
 * every other pixel of town this remembers how far south the nearest of those
 * stands, and answers one question: if somebody stood here, how much of their
 * face would we see? Pure module; TownMap fills it in.
 */
import { WORLD_H, WORLD_W, type Pt } from "../NavGrid";

const STEP = 2;
const COLS = WORLD_W / STEP;
const ROWS = WORLD_H / STEP;
/** A person above the point they stand on: the face, and the rest of them. */
const HALF = 7;
const FACE = { top: 35, bottom: 20 };
const BODY = { top: 20, bottom: 5 };

export interface Hidden {
  /** 0 is all of it to be seen, 1 none. */
  face: number;
  body: number;
}

/** A cut-out: a number to a row, a bit to a texel, the lowest bit furthest
 *  west. At most 32 texels wide. */
export type Mask = ArrayLike<number>;

export class Sight {
  /** Depth of the front-most thing drawn over each sample; 0 is open air. */
  private readonly front = new Uint16Array(COLS * ROWS);

  /** Lay a cut-out over the town, `depth` deep, as the scene draws it. */
  cover(mask: Mask, width: number, left: number, top: number, depth: number, flip = false): void {
    const c0 = Math.max(0, Math.ceil(left / STEP));
    const c1 = Math.min(COLS - 1, Math.floor((left + width - 1) / STEP));
    const r0 = Math.max(0, Math.ceil(top / STEP));
    const r1 = Math.min(ROWS - 1, Math.floor((top + mask.length - 1) / STEP));
    for (let r = r0; r <= r1; r++) {
      const row = mask[Math.floor(r * STEP - top)];
      if (!row) continue;
      for (let c = c0; c <= c1; c++) {
        const u = Math.floor(c * STEP - left);
        if (((row >>> (flip ? width - 1 - u : u)) & 1) === 0) continue;
        const i = r * COLS + c;
        if (depth > this.front[i]) this.front[i] = depth;
      }
    }
  }

  /** How much of a person standing here is behind something. */
  hidden(at: Pt): Hidden {
    const depth = 100 + at.y;
    const share = (top: number, bottom: number) => {
      let over = 0;
      let all = 0;
      for (let r = Math.ceil((at.y - top) / STEP); r * STEP < at.y - bottom; r++) {
        for (let c = Math.ceil((at.x - HALF) / STEP); c * STEP <= at.x + HALF; c++) {
          all++;
          if (r >= 0 && r < ROWS && c >= 0 && c < COLS && this.front[r * COLS + c] > depth) over++;
        }
      }
      return all === 0 ? 0 : over / all;
    };
    return { face: share(FACE.top, FACE.bottom), body: share(BODY.top, BODY.bottom) };
  }

  /** Can we see who this is? Half of them behind a hedge is a picture. Their
   *  face behind a flag is not. */
  clear(at: Pt): boolean {
    const { face, body } = this.hidden(at);
    return face <= 0.12 && body <= 0.5;
  }
}
