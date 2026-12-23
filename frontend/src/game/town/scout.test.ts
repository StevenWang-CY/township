import { describe, expect, it } from "vitest";
import { Sight } from "./Sight";
import { cornerFor, scout, type Ground } from "./scout";

/** A cut-out with every texel of it painted. */
const slab = (width: number, height: number) => Array.from({ length: height }, () => 2 ** width - 1);

describe("what stands in front of whom", () => {
  it("hides a face behind something further south, never behind something further north", () => {
    const sight = new Sight();
    // A sign board across the heads of anybody standing at y = 300.
    sight.cover(slab(32, 20), 32, 184, 262, 100 + 310);
    expect(sight.hidden({ x: 200, y: 300 }).face).toBe(1);
    expect(sight.clear({ x: 200, y: 300 })).toBe(false);
    // In front of it, they are what we see.
    expect(sight.hidden({ x: 200, y: 312 }).face).toBe(0);
    expect(sight.hidden({ x: 240, y: 300 })).toEqual({ face: 0, body: 0 });
  });

  it("puts a roof over everybody, and lets them stand up to the waist in a hedge", () => {
    const sight = new Sight();
    sight.cover(slab(32, 32), 32, 100, 100, 5000);
    expect(sight.clear({ x: 116, y: 150 })).toBe(false);
    sight.cover(slab(32, 8), 32, 300, 294, 100 + 306);
    const { face, body } = sight.hidden({ x: 316, y: 304 });
    expect(face).toBe(0);
    expect(body).toBeGreaterThan(0.3);
    expect(sight.clear({ x: 316, y: 304 })).toBe(true);
  });

  it("sees a mirrored cut-out mirrored, and one that leaves the map as far as the edge", () => {
    const west = Array.from({ length: 40 }, () => 0b1111);
    const [plain, flipped] = [new Sight(), new Sight()];
    plain.cover(west, 16, 92, 262, 9000);
    flipped.cover(west, 16, 92, 262, 9000, true);
    expect(plain.hidden({ x: 94, y: 300 }).face).toBeGreaterThan(flipped.hidden({ x: 94, y: 300 }).face);
    expect(() => plain.cover(west, 16, -8, 780, 9000)).not.toThrow();
  });
});

describe("the location scout", () => {
  const box = { x: 100, y: 100, w: 120, h: 80 };
  const door = { x: 160, y: 190 };
  /** Pavement two metres deep before the building, then the road, then more pavement. */
  const street = (over: Partial<Ground> = {}): Ground => ({
    free: (_x, y) => (y >= 186 && y <= 226) || (y >= 262 && y <= 290),
    near: () => true,
    hidden: () => ({ face: 0, body: 0 }),
    ...over,
  });

  it("sets a talk before the front of the place, beside the door and not in it", () => {
    const [best] = scout({ box, door, marked: [{ x: 160, y: 270 }] }, street());
    expect(best.y - door.y).toBeLessThan(28);
    expect(best.x).toBeGreaterThan(box.x);
    expect(best.x).toBeLessThan(box.x + box.w);
    expect(Math.abs(best.x - door.x) >= 26 || best.y - door.y >= 16).toBe(true);
  });

  it("will not hang flags across anybody's face", () => {
    const flags = street({ hidden: ({ x }) => (x < 210 ? { face: 0.6, body: 0 } : { face: 0, body: 0 }) });
    const [best] = scout({ box, door, marked: [] }, flags);
    expect(best.x - 13).toBeGreaterThanOrEqual(210);
  });

  it("does not send people across the road to talk at a place", () => {
    const sites = scout({ box, door, marked: [{ x: 160, y: 270 }] }, street({ near: (_from, to) => to.y < 240 }));
    expect(sites.length).toBeGreaterThan(0);
    for (const s of sites) expect(s.y).toBeLessThan(240);
  });

  it("stays in the park, whatever is marked at the houses round it", () => {
    const park = { x: 100, y: 100, w: 160, h: 160 };
    const [best] = scout({ box: park, marked: [{ x: 180, y: 360 }] }, street({ free: () => true }));
    expect(best.y).toBeLessThan(park.y + park.h);
  });

  it("gives each talk room, the best place first, the same every time", () => {
    const find = () => scout({ box: { x: 200, y: 300, w: 200, h: 160 }, marked: [] }, street({ free: () => true }));
    const sites = find();
    expect(sites.length).toBeGreaterThan(2);
    for (const a of sites) for (const b of sites) if (a !== b) expect(Math.abs(a.x - b.x) >= 72 || Math.abs(a.y - b.y) >= 44).toBe(true);
    expect(sites.map((s) => s.score)).toEqual([...sites.map((s) => s.score)].sort((a, b) => b - a));
    expect(find()).toEqual(sites);
  });

  it("gives the same people the same corner, and never a worse one", () => {
    const sites = [0, -0.1, -0.3, -2].map((score, i) => ({ x: i * 80, y: 0, score }));
    const corners = new Set<number>();
    for (const pair of [["ana", "ben"], ["cy", "dee"], ["eli", "fay"], ["gus", "hal"], ["ivy", "jo"], ["kit", "lou"]]) {
      const [theirs] = cornerFor(sites, pair);
      expect(cornerFor(sites, [...pair].reverse())[0]).toBe(theirs);
      expect(theirs.score).toBeGreaterThan(-1);
      corners.add(theirs.x);
    }
    expect(corners.size).toBeGreaterThan(1);
    expect(cornerFor([], ["ana", "ben"])).toEqual([]);
  });
});
