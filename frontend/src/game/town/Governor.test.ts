import { describe, expect, it } from "vitest";
import { Governor } from "./Governor";

const run = (g: Governor, ms: number, seconds: number) => {
  const changes: string[] = [];
  for (let t = 0; t < seconds * 1000; t += ms) { const c = g.frame(ms); if (c) changes.push(c); }
  return changes;
};

describe("governor", () => {
  it("leaves a device that keeps up alone", () => {
    expect(run(new Governor(), 16.7, 60)).toEqual([]);
    expect(run(new Governor(), 8.3, 60)).toEqual([]);
  });

  it("steps down when frames keep coming late, and stops at the last tier", () => {
    expect(run(new Governor(), 33, 30)).toEqual(["balanced", "light"]);
  });

  it("forgives a stutter, an opening and a tab that was away", () => {
    const g = new Governor();
    expect(run(g, 50, 2.4)).toEqual([]);
    run(g, 16.7, 3);
    for (let i = 0; i < 40; i++) expect(g.frame(i % 10 === 0 ? 60 : 16.7)).toBeNull();
    expect(g.frame(5000)).toBeNull();
    expect(g.tier).toBe("full");
  });

  it("climbs back once after a long clean run, and does not see-saw", () => {
    const g = new Governor("light");
    expect(run(g, 16.7, 20)).toEqual(["balanced"]);
    expect(run(g, 33, 10)).toEqual(["light"]);
    expect(run(g, 16.7, 60)).toEqual([]);
  });
});
