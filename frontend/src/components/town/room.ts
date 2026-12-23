/**
 * room — where a card of words lies in the picture.
 *
 * It belongs over the head of whoever is talking. It gives way to the camera's
 * buttons, and to the faces of the people around: a step to the side, or a
 * little higher, as long as its tail still reaches the one who said it. Pure
 * module: boxes in CSS pixels.
 */

export interface Box { x: number; y: number; w: number; h: number }
export interface Step { dx: number; dy: number }

/** Between a card and a button, and between a card and a face. */
export const CLEAR = 8;
const OFF = 4;
/** What it is worth to uncover a whole face, in pixels gone out of the way.
 *  Height counts double: the tail does not grow with it. */
const FACE = 200;
const HEIGHT = 2;
/** The most a card goes up to clear a head. */
const REACH = 44;
/** The tail keeps this far from either end of its card. */
export const TAIL = 16;

export const meets = (a: Box, b: Box, gap: number): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Where a card begins so as not to lie under the buttons. */
export function beside(card: Box, buttons: readonly Box[], edge: number): number {
  return buttons.reduce((x, b) => (meets({ ...card, x }, b, CLEAR) ? Math.max(edge, b.x - CLEAR - card.w) : x), card.x);
}

/** How much of a face is under a card, 0..1. */
function covered(card: Box, face: Box): number {
  const w = Math.min(card.x + card.w, face.x + face.w) - Math.max(card.x, face.x);
  const h = Math.min(card.y + card.h, face.y + face.h) - Math.max(card.y, face.y);
  return w > 0 && h > 0 ? (w * h) / (face.w * face.h) : 0;
}

/** The step a card takes to lie over as few faces as it can. `lay` puts it
 *  where the picture allows, so that a step into the wall is worth nothing. In
 *  a picture too low for a card over or under whoever is talking, it lies over
 *  `own`, their face: then it may go all the way to their side. */
export function aside(home: Box, faces: readonly Box[], own?: Box, lay: (card: Box) => Box = (card) => card): Step {
  const here = lay(home);
  const reach = own && covered(here, own) > 0 ? home.w / 2 + own.w : home.w / 2 - TAIL;
  const steps: Step[] = faces.filter((f) => covered(here, f) > 0).flatMap((f) => [
    { dx: f.x + f.w + OFF - home.x, dy: 0 },
    { dx: f.x - OFF - home.w - home.x, dy: 0 },
    { dx: 0, dy: f.y - OFF - home.h - home.y },
  ]);
  const price = ({ dx, dy }: Step) => {
    const card = lay({ ...home, x: home.x + dx, y: home.y + dy });
    return Math.abs(dx) + HEIGHT * Math.abs(dy) + FACE * faces.reduce((sum, f) => sum + covered(card, f), 0);
  };
  return steps
    .filter(({ dx, dy }) => Math.abs(dx) <= reach && dy <= 0 && -dy <= REACH)
    .reduce((best, step) => (price(step) < price(best) ? step : best), { dx: 0, dy: 0 });
}
