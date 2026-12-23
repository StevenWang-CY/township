import { describe, expect, it, vi } from "vitest";
import { parseOverworldAtlas, type OverworldAtlas } from "./overworld";
import { pointsTo, rounded, wayBetween } from "./route";

// Asset addresses are worked out from the page's own, and there is no page.
vi.mock("../../lib/assetUrl", () => ({ appUrl: (path: string) => path }));

const TOWNS = ["west", "east", "south"];
const document = {
  image: { path: "overworld.png", path2x: "overworld@2x.png", width: 960, height: 608, tile: 16 },
  sites: [
    { id: "east", pad: { x: 40, y: 4, w: 12, h: 11 } },
    { id: "west", pad: { x: 4, y: 6, w: 12, h: 11 } },
    { id: "south", pad: { x: 6, y: 25, w: 12, h: 11 } },
    { id: "somewhere-else", pad: { x: 1, y: 1, w: 2, h: 2 } },
  ],
  routes: [
    { between: ["west", "east"], kind: "rail", line: [[160, 240], [400, 300], [736, 200]] },
    { between: ["west", "nowhere"], kind: "rail", line: [[0, 0], [1, 1]] },
    { between: ["west", "south"], kind: "road", line: [[1, 1]] },
  ],
};
const atlas = parseOverworldAtlas(document, "somewhere", TOWNS) as OverworldAtlas;

describe("the painter's notes", () => {
  it("places every town, in pixels, in the scenario's own order", () => {
    expect(atlas.sites.map((s) => s.id)).toEqual(TOWNS);
    expect(atlas.sites[0].pad).toEqual({ x: 64, y: 96, w: 192, h: 176 });
    expect(atlas.imageUrl).toBe("assets/maps/somewhere/overworld.png");
  });

  it("keeps the ways it can follow and drops the rest", () => {
    expect(atlas.routes.map((r) => r.between)).toEqual([["west", "east"]]);
    expect(parseOverworldAtlas({ ...document, routes: undefined }, "somewhere", TOWNS)?.routes).toEqual([]);
  });

  it("is no map at all without the painting or without one of the towns", () => {
    expect(parseOverworldAtlas(null, "somewhere", TOWNS)).toBeNull();
    expect(parseOverworldAtlas({ ...document, image: {} }, "somewhere", TOWNS)).toBeNull();
    expect(parseOverworldAtlas(document, "somewhere", [...TOWNS, "north"])).toBeNull();
    expect(parseOverworldAtlas({ ...document, sites: [{ id: "west", pad: { x: 1, y: 1, w: 0, h: 3 } }] }, "somewhere", ["west"])).toBeNull();
  });
});

describe("the way from town to town", () => {
  const ends = (d: string) => [/^M([\d.]+) ([\d.]+)/.exec(d), /([\d.]+) ([\d.]+)$/.exec(d)].map((m) => m && [Number(m[1]), Number(m[2])]);

  it("follows the railway in either direction", () => {
    const there = wayBetween(atlas, "west", "east");
    expect(there?.kind).toBe("rail");
    expect(ends(there?.d ?? "")).toEqual([[160, 240], [736, 200]]);
    expect(ends(wayBetween(atlas, "east", "west")?.d ?? "")).toEqual([[736, 200], [160, 240]]);
  });

  it("goes by road, street to street, where nothing is drawn", () => {
    const way = wayBetween(atlas, "west", "south");
    expect(way?.kind).toBe("road");
    expect(ends(way?.d ?? "")).toEqual([[160, 248], [192, 552]]);
  });

  it("has both towns in view the whole way", () => {
    const { bounds } = wayBetween(atlas, "west", "east") ?? { bounds: { x: 0, y: 0, w: 0, h: 0 } };
    for (const { pad } of atlas.sites.slice(0, 2)) {
      expect(pad.x).toBeGreaterThanOrEqual(bounds.x);
      expect(pad.x + pad.w).toBeLessThanOrEqual(bounds.x + bounds.w);
      expect(pad.y + pad.h).toBeLessThanOrEqual(bounds.y + bounds.h);
    }
  });

  it("goes nowhere from a town to itself, or to one that is not on the map", () => {
    expect(wayBetween(atlas, "west", "west")).toBeNull();
    expect(wayBetween(atlas, "west", "north")).toBeNull();
  });

  it("turns corners instead of cutting them", () => {
    expect(rounded([[0, 0], [100, 0], [100, 100]], 20)).toBe("M0 0L80.0 0.0Q100 0 100.0 20.0L100 100");
    expect(rounded([[0, 0], [9, 0]])).toBe("M0 0L9 0");
  });

  it("points a signpost the way the town lies", () => {
    expect([pointsTo(atlas, "west", "east"), pointsTo(atlas, "east", "west"), pointsTo(atlas, "west", "south")]).toEqual(["right", "left", "right"]);
  });
});
