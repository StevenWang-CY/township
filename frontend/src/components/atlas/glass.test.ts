import { describe, expect, it } from "vitest";
import { findGlass, windowsOf } from "./glass";
import { lit } from "./lamps";

const [GRASS, GLASS, SKY, WATER, FOUNTAIN] = [0xa3b86d, 0x5f8d9a, 0x93bbbd, 0x649ab0, 0x8bbac1];

/** A little painting: grass, with rectangles of something else on it. */
function painting(width: number, height: number, marks: Array<[x: number, y: number, w: number, h: number, colour: number]>): Uint8ClampedArray {
  const px = new Uint8ClampedArray(width * height * 4);
  for (const [x, y, w, h, colour] of [[0, 0, width, height, GRASS] as const, ...marks]) {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) px.set([colour >> 16, (colour >> 8) & 255, colour & 255, 255], ((y + dy) * width + x + dx) * 4);
  }
  return px;
}

describe("finding the windows in a painting", () => {
  it("takes glass, whatever is reflected in it, and leaves water alone", () => {
    const px = painting(80, 60, [[4, 4, 4, 5, GLASS], [5, 5, 2, 1, SKY], [30, 10, 40, 40, WATER], [10, 40, 1, 9, FOUNTAIN], [20, 20, 2, 1, GLASS]]);
    const [pane, ...others] = findGlass(px, 80, 60);
    expect([pane.x, pane.y, pane.w, pane.h, pane.cells.length]).toEqual([4, 4, 4, 5, 20]);
    expect(others).toEqual([]);
  });

  it("knows each pixel's colour once the lamp is on", () => {
    const [{ cells, lit: colours }] = findGlass(painting(80, 60, [[4, 4, 4, 5, GLASS], [5, 5, 2, 1, SKY]]), 80, 60);
    expect(new Set(colours).size).toBe(2);
    expect(colours[cells.indexOf(5 * 80 + 5)]).not.toBe(colours[cells.indexOf(4 * 80 + 4)]);
  });

  it("looks only where it is told to, and never outside the picture", () => {
    const px = painting(80, 60, [[4, 4, 4, 5, GLASS], [60, 40, 4, 5, GLASS]]);
    expect(findGlass(px, 80, 60, [{ x: 50, y: 30, w: 90, h: 90 }]).map((p) => p.x)).toEqual([60]);
  });

  it("makes one window of the panes between glazing bars", () => {
    const px = painting(80, 60, [[4, 4, 4, 5, GLASS], [10, 4, 4, 5, GLASS], [40, 4, 4, 5, GLASS]]);
    const windows = windowsOf(findGlass(px, 80, 60));
    expect(windows.map((w) => [w.x, w.w, w.panes.length])).toEqual([[4, 10, 2], [40, 4, 1]]);
  });
});

describe("the lamps", () => {
  const street = Array.from({ length: 60 }, (_, i) => ({ x: i * 13, y: (i * 7) % 90 }));
  const on = (lamps: number) => street.filter((w) => lit(w, lamps) > 0).length;

  it("are off by day, come on one by one at dusk, and are all on at night", () => {
    expect(on(0)).toBe(0);
    expect(on(0.3)).toBeGreaterThan(5);
    expect(on(0.3)).toBeLessThan(50);
    expect(street.every((w) => lit(w, 1) === 1)).toBe(true);
  });
});
