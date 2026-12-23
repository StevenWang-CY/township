import { describe, expect, it } from "vitest";
import { bedDepth, drawStream, drawThread, lanesFor, layOut, type Bed, type Thread } from "./stream";

const LANES = ["mejia", "undecided", "hathaway", "bond"];
const thread = (id: string, start: string, sure: number, ...moves: Array<[number, string]>): Thread =>
  ({ id, start, sure, moves: moves.map(([column, to]) => ({ column, to })) });

const TOWN: Thread[] = [
  thread("ana", "mejia", 80), thread("ben", "undecided", 10, [1, "mejia"]), thread("cam", "undecided", 20, [0, "hathaway"], [2, "undecided"]),
  thread("dee", "hathaway", 70, [1, "bond"]), thread("eli", "hathaway", 40), thread("fay", "undecided", 5),
];
const BED: Bed = { left: 0, top: 8, day: 40, thread: 4, gap: 12 };

describe("layOut", () => {
  it("keeps everybody in the river every day", () => {
    const s = layOut(TOWN, LANES, 2);
    expect(s.steps).toBe(4);
    for (const counts of s.counts) expect(counts.reduce((a, b) => a + b, 0)).toBe(TOWN.length);
    // Nobody shares a place with anybody.
    for (let step = 0; step < s.steps; step++) expect(new Set(s.place.map((p) => p[step])).size).toBe(TOWN.length);
  });

  it("counts who holds which answer at the end of each day", () => {
    expect(layOut(TOWN, LANES, 2).counts).toEqual([[1, 3, 2, 0], [1, 2, 3, 0], [2, 1, 2, 1], [2, 2, 1, 1]]);
  });

  it("draws the first days the same however far the run has got", () => {
    const [short, long] = [layOut(TOWN, LANES, 0), layOut(TOWN, LANES, 2)];
    expect(long.counts.slice(0, 2)).toEqual(short.counts);
    expect(long.place.map((p) => p.slice(0, 2))).toEqual(short.place);
  });

  it("holds a stance the scenario does not list, among the undecided", () => {
    expect(layOut([thread("gus", "nobody", 0)], LANES, -1).counts).toEqual([[0, 1, 0, 0]]);
  });
});

describe("drawing", () => {
  it("crosses once for every change of mind", () => {
    const s = layOut(TOWN, LANES, 2);
    const { turns, weave } = drawStream(s, BED, 120);
    expect(turns.map((t) => [t.id, t.column, t.from, t.to])).toEqual([
      ["ben", 1, "undecided", "mejia"], ["cam", 0, "undecided", "hathaway"], ["cam", 2, "hathaway", "undecided"], ["dee", 1, "hathaway", "bond"],
    ]);
    expect(weave.map((w) => w.stance)).toEqual(LANES);
    const depth = bedDepth(BED, TOWN.length, LANES.length);
    for (const t of turns) expect(t.y).toBeLessThan(depth);
  });

  it("follows one person through every answer they held", () => {
    const s = layOut(TOWN, LANES, 2);
    expect(drawThread(s, BED, 2, 120).runs.map((r) => r.stance)).toEqual(["undecided", "hathaway", "undecided"]);
  });
});

describe("lanesFor", () => {
  it("sets the undecided between the answers, and keeps the scenario's order", () => {
    expect(lanesFor(["a", "b", "c"], "undecided")).toEqual(["a", "undecided", "b", "c"]);
  });
});

