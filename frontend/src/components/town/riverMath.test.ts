import { describe, expect, it } from "vitest";
import { bandOrder, bandPath, bandsOf, datesUnder, thin } from "./riverMath";

const points = [
  { t: 0, counts: { a: 2, b: 2, undecided: 6 } },
  { t: 500, counts: { a: 4, b: 3, undecided: 3 } },
];

describe("the river", () => {
  it("runs between the banks, in the scenario's order", () => {
    expect(bandOrder(["a", "b", "never"], "undecided", points)).toEqual(["a", "undecided", "b"]);
    expect(bandOrder(["a"], "undecided", points)).toEqual(["a", "undecided"]);
  });

  it("fills its bed exactly and narrows as minds are made up", () => {
    const [a, water, b] = bandsOf(points, ["a", "undecided", "b"], 1000, 101);
    for (let i = 0; i < 101; i++) {
      expect(a.top[i]).toBe(0);
      expect(water.top[i]).toBeCloseTo(a.bottom[i], 9);
      expect(b.top[i]).toBeCloseTo(water.bottom[i], 9);
      expect(b.bottom[i]).toBe(1);
    }
    expect(water.bottom[0] - water.top[0]).toBeCloseTo(0.6);
    expect(water.bottom[100] - water.top[100]).toBeCloseTo(0.3);
    // The bank builds over a few samples; it does not jump.
    const steps = a.bottom.slice(1).map((v, i) => Math.abs(v - a.bottom[i]));
    expect(Math.max(...steps)).toBeLessThan(0.03);
  });

  it("draws a closed shape across the whole width", () => {
    const [a] = bandsOf(points, ["a", "undecided", "b"], 1000, 41);
    const d = bandPath(a, 200, 40);
    expect(d.startsWith("M0 0.0")).toBe(true);
    expect(d).toContain("L200.0 ");
    expect(d.endsWith("Z")).toBe(true);
  });

  it("never piles one mark on another", () => {
    expect(thin([{ x: 0 }, { x: 8 }, { x: 21 }, { x: 30 }], 20).map((m) => m.x)).toEqual([0, 21]);
  });
});

describe("the dates under it", () => {
  const day = (month: string, n: number, x: number, must = false) => ({ month, label: String(n), x, must });
  const labels = (marks: Parameters<typeof datesUnder>[0]) => datesUnder(marks).map((m) => m.label);

  it("name the month where a new one begins, even if its first day is not shown", () => {
    expect(labels([day("Mar", 27, 0, true), day("Mar", 28, 120), day("Mar", 31, 340), day("Apr", 1, 352), day("Apr", 2, 412), day("Apr", 7, 600, true), day("Apr", 16, 850, true)]))
      .toEqual(["Mar 27", "28", "31", "Apr 2", "7", "16"]);
  });

  it("give the month to the next one when the first has no room for it", () => {
    expect(labels([day("Mar", 27, 0, true), day("Mar", 30, 58), day("Apr", 2, 100), day("Apr", 7, 135, true), day("Apr", 10, 155), day("Apr", 16, 190, true)]))
      .toEqual(["Mar 27", "30", "Apr 7", "16"]);
  });

  it("leave the hours of a single day as they are", () => {
    expect(datesUnder([{ label: "7 AM", x: 0, must: true }, { label: "8 AM", x: 60, must: false }, { label: "9 AM", x: 64, must: false }]).map((m) => m.label)).toEqual(["7 AM", "8 AM"]);
  });
});
