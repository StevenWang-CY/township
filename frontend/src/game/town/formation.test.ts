import { describe, expect, it } from "vitest";
import { affinity, afterLine, earshot, fit, gapFor, ring } from "./formation";

describe("formation", () => {
  it("reads agreement as closeness and quarrel as distance", () => {
    const friends = gapFor(affinity({ agree: true, opposed: false, before: 5 }));
    const strangers = gapFor(affinity({ agree: false, opposed: false }));
    const rivals = gapFor(affinity({ agree: false, opposed: true }));
    expect(friends).toBeLessThan(strangers);
    expect(strangers).toBeLessThan(rivals);
    expect(friends).toBeGreaterThanOrEqual(18);
    let a = affinity({ agree: false, opposed: true });
    for (let i = 0; i < 9; i++) a = afterLine(a, "negative");
    expect(gapFor(a)).toBe(34);
  });

  it("never puts one person directly in front of another", () => {
    for (let n = 2; n <= 6; n++) {
      const places = ring(n, 24);
      expect(places).toHaveLength(n);
      for (const p of places) for (const q of places) {
        if (p === q) continue;
        expect(Math.abs(p.x - q.x)).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it("turns whoever the talk will change toward the viewer, unless they are at odds", () => {
    expect(ring(2, 22, { turned: 0 }).map((p) => p.facing)).toEqual(["down", "left"]);
    expect(ring(2, 22, { turned: 1 }).map((p) => p.facing)).toEqual(["right", "down"]);
    expect(ring(2, 30, { contest: true, turned: 1 }).map((p) => p.facing)).toEqual(["right", "left"]);
  });

  it("keeps listeners at the edge of the talk, facing in", () => {
    expect(earshot(-1, 24)).toMatchObject({ x: -46, facing: "right" });
    expect(earshot(1, 24)).toMatchObject({ x: 46, facing: "left" });
  });

  it("closes ranks rather than standing in the road", () => {
    const places = ring(2, 34, { contest: true });
    const got = fit({ x: 100, y: 100 }, places, (x) => Math.abs(x - 100) <= 13);
    expect(got?.map((p) => p.x)).toEqual([88, 112]);
    expect(fit({ x: 100, y: 100 }, places, () => false)).toBeNull();
  });
});
