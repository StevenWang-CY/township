import { describe, expect, it } from "vitest";
import { BED_LUFS } from "./make/beds.ts";
import { LEVELS, mixFor, openness, through, type Layer } from "./mix.ts";
import { closenessOf, hear, placesFor } from "./place.ts";

const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
const SKIES = ["clear", "cloudy", "rain", "snow", "fog"] as const;
const BEDS: Layer[] = ["breeze", "gust", "leaves", "hum", "rain"];

describe("the day in numbers", () => {
  it("never jumps: any two minutes sound almost the same", () => {
    for (const season of SEASONS) for (const sky of SKIES) {
      let before = mixFor(0, season, sky);
      let jump = 0;
      let least = Infinity;
      for (let m = 1; m <= 24 * 60; m++) {
        const now = mixFor(m / 60, season, sky);
        for (const layer of Object.keys(now) as Layer[]) {
          jump = Math.max(jump, Math.abs(now[layer] - before[layer]));
          least = Math.min(least, now[layer]);
        }
        before = now;
      }
      expect(jump, `${season}, ${sky}`).toBeLessThan(0.05);
      expect(least).toBeGreaterThanOrEqual(0);
    }
  });

  it("follows keys across midnight", () => {
    const night = [[22, 1], [2, 0]] as const;
    expect(through(night, 22)).toBe(1);
    expect(through(night, 0)).toBeCloseTo(0.5, 6);
    expect(through(night, 2)).toBe(0);
    expect(through(night, 24)).toBe(through(night, 0));
    expect(through(night, -2)).toBe(through(night, 22));
  });

  it("gives each hour its own voice", () => {
    const at = (h: number, season: (typeof SEASONS)[number] = "spring", sky: (typeof SKIES)[number] = "clear") => mixFor(h, season, sky);
    expect(at(6).robins).toBeGreaterThan(at(8).robins);
    expect(at(8).robins).toBeGreaterThan(at(13).robins);
    expect(at(18.5).robins).toBeGreaterThan(at(13).robins);
    expect(at(12.5).hum).toBeGreaterThan(at(6).hum);
    expect(at(12.5).hum).toBeGreaterThan(at(22).hum);
    expect(at(19.5).murmur).toBeGreaterThan(at(12.5).murmur);
    expect(at(21).peepers).toBeGreaterThan(0.9);
    expect(at(17).peepers).toBe(0);
    expect(at(7.5, "autumn").robins + at(21, "autumn").peepers).toBe(0);
    expect(at(17.3, "autumn").crows).toBeGreaterThan(0.9);
    expect(at(12, "spring", "rain").rain).toBe(1);
    expect(at(12, "spring", "rain").robins).toBeLessThan(at(12).robins);
  });

  it("lets snow quiet everything", () => {
    const sum = (sky: (typeof SKIES)[number]) => BEDS.reduce((s, l) => s + Math.pow(10, LEVELS[l] / 10) * mixFor(12, "winter", sky)[l] ** 2, 0);
    expect(10 * Math.log10(sum("snow") / sum("clear"))).toBeLessThan(-3);
    expect(openness("snow")).toBeLessThan(openness("fog"));
    expect(openness("fog")).toBeLessThan(openness("clear"));
  });

  it("asks no bed to be louder than it was made", () => {
    for (const layer of BEDS) expect(LEVELS[layer]).toBeLessThan(BED_LUFS);
  });
});

describe("where things are", () => {
  const wide = { x: 0, y: 0, width: 1200, height: 800 };
  const close = { x: 480, y: 340, width: 240, height: 150 };

  it("reads closeness from how much of the town is in view", () => {
    expect(closenessOf(wide)).toBe(0);
    expect(closenessOf(close)).toBeCloseTo(1, 6);
    expect(closenessOf({ ...wide, width: 540 })).toBeGreaterThan(0.4);
  });

  it("brings people nearer as the camera does, and never puts them in one ear", () => {
    const who = { x: 600, y: 415 };
    expect(hear(close, who).near).toBeGreaterThan(0.9);
    expect(hear(wide, who).near).toBeLessThan(0.3);
    expect(hear(close, { x: 5000, y: 415 }).x).toBeLessThanOrEqual(0.8);
    expect(hear(wide, { x: 0, y: 400 }).x).toBeCloseTo(-0.8, 6);
    expect(hear(wide, { x: 600, y: 400 }).x).toBe(0);
  });

  it("finds a town's own sounds in its landmarks", () => {
    const at = { x: 0, y: 0, width: 100, height: 100 };
    const dover = placesFor([
      { name: "Dover Station", type: "transport", ...at }, { name: "St. Mary's Church", type: "church", ...at },
      { name: "La Finca Restaurant", type: "building", ...at }, { name: "Public Housing", type: "housing", ...at },
    ], [{ kind: "tree", x: 1, y: 2 }, { kind: "water-foam", x: 3, y: 4 }, { kind: "lamp", x: 5, y: 6 }]);
    expect(dover.station).toEqual({ x: 50, y: 50 });
    expect(dover.church).toEqual({ x: 50, y: 50 });
    expect(dover.homes).toHaveLength(2);
    expect(dover.trees).toEqual([{ x: 1, y: 2 }]);
    expect(dover.water).toEqual([{ x: 3, y: 4 }]);
    // A bus stop has no train, a bridge no station, and a temple no church bell.
    const parsippany = placesFor([
      { name: "NJ Transit Stop", type: "transport", ...at }, { name: "Main Street Bridge", type: "transport", ...at },
      { name: "Hindu Temple", type: "church", ...at }, { name: "Lake Parsippany", type: "park", ...at },
    ]);
    expect(parsippany.station).toBeUndefined();
    expect(parsippany.church).toBeUndefined();
    expect(parsippany.water).toHaveLength(1);
  });
});
