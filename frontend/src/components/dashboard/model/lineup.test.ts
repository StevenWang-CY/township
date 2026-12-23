import { describe, expect, it } from "vitest";
import type { Cause } from "../../../lib/attribution";
import type { MindChange } from "../../../lib/selectors";
import { lineupsOf, tiesOf } from "./lineup";

let next = 0;
const cause = (agentId: string | null, over: Partial<Cause> = {}): Cause =>
  ({ kind: "talk", agentId, talkId: null, headline: null, newsId: null, note: "", argued: null, weight: 0.5, way: "with", ...over });
const change = (agentId: string, town: string, causes: Cause[], derived = false): MindChange =>
  ({ id: next++, agentId, town, round: 1, day: 1, from: "undecided", to: "mejia", again: false, was: null, sure: 60, causes, place: null, said: null, unless: null, derived });

describe("tiesOf", () => {
  it("ties each change to whoever the record credits, the heaviest first", () => {
    const ties = tiesOf([change("tom", "dover", [cause("ana"), cause("ben"), cause("ana"), cause(null)])]);
    expect(ties.map((t) => [t.from, t.to, t.main])).toEqual([["ana", "tom", true], ["ben", "tom", false]]);
  });

  it("does not credit whoever argued the other way, or was merely near", () => {
    expect(tiesOf([change("tom", "dover", [cause("ana", { way: "against" })]), change("eli", "dover", [cause("ana")], true)])).toEqual([]);
  });
});

describe("lineupsOf", () => {
  const ties = tiesOf([
    change("a", "dover", [cause("z")]), change("b", "dover", [cause("z")]), change("c", "dover", [cause("y")]),
    change("m", "randolph", [cause("z")]),
  ]);

  it("lines up each town's people once, in the scenario's order, and leaves out quiet towns", () => {
    const lines = lineupsOf(ties, ["dover", "montclair", "randolph"]);
    expect(lines.map((l) => l.town)).toEqual(["dover", "randolph"]);
    expect([...lines[0].people].sort()).toEqual(["a", "b", "c", "y", "z"]);
    // Somebody who came over from another town stands with the people they moved.
    expect([...lines[1].people].sort()).toEqual(["m", "z"]);
  });

  it("stands people next to whoever moved them", () => {
    const { people } = lineupsOf(ties, ["dover"])[0];
    const apart = (p: string, q: string) => Math.abs(people.indexOf(p) - people.indexOf(q));
    expect(apart("a", "z") + apart("b", "z") + apart("c", "y")).toBe(3);
  });
});
