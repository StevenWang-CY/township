/**
 * Township's mark, as numbers: two neighbors' houses that are also a closing
 * quotation mark. In one a window is lit, in the other the door stands open.
 * They come after the name, where a closing mark belongs, and on the cover the
 * smoke of two chimneys opens the quotation they close.
 *
 * The header draws it from here, and so does `scripts/brand/mark.mjs`, which
 * writes every other version of it.
 */
export interface Drawing {
  /** One house, its right wall running on into the tail. */
  house: string;
  /** The lit window of the first, and the open door of the second. */
  window: string;
  door: string;
  /** The same two a little larger: cut out of a pale wall, they keep the light
   *  apart from it. */
  windowFrame: string;
  doorFrame: string;
  /** From one house to the next. */
  next: number;
  w: number;
  h: number;
}

/** 32 wide. A roof at 45 degrees, its peak on the centre line; four panes; and
 *  a tail that keeps the weight and the slanted end of our typeface's own. */
export const MARK: Drawing = {
  house: "M0 39V16L16 0L32 16V34C32 47.5 24 56.4 7.4 59.4L5.8 56.2C14 52.8 18.4 47.2 18.6 39Z",
  window: "M11 18.5h4.3v4.3h-4.3zM16.7 18.5h4.3v4.3h-4.3zM11 24.2h4.3v4.3h-4.3zM16.7 24.2h4.3v4.3h-4.3z",
  door: "M7.5 39v-12h7v12z",
  windowFrame: "M9.4 16.9h13.2v13.2h-13.2z",
  doorFrame: "M6 39v-13.5h10v13.5z",
  next: 40,
  w: 72,
  h: 59.4,
};

/** Below about 24 pixels panes and frames are lost, so it is drawn again for
 *  that size, on a grid of 16. */
export const MARK_SMALL: Drawing = {
  house: "M0 7.4V3L3 0L6 3V6.3C6 8.9 4.6 10.6 1.4 11.2L1 10C2.6 9.4 3.4 8.6 3.5 7.4Z",
  window: "M2 3.4h2v2h-2z",
  door: "M1 7.4v-2.4h1.6v2.4z",
  windowFrame: "",
  doorFrame: "",
  next: 8,
  w: 14,
  h: 11.2,
};
